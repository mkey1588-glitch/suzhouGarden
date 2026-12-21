import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {
  ArchitecturalLayer,
  AtmosphereState,
  CameraMode,
  DeconstructState,
  ElementKind,
  GardenBlueprint,
  GardenElement,
  SightlineTechnique,
  StudioTool,
  TerrainCellType,
  Weather,
} from '../types/blueprint';
import type { ScenicViewpoint } from '../types/garden';
import {
  animateFloraWind,
  applyAtmosphereToElementGroup,
  buildGardenElementMesh,
  disposeElementGroup,
  getInteriorGlowTargetIntensity,
  setArchitectureInteriorGlow,
  setArchitectureRainWetness,
} from './architectureModels';
import {
  DEFAULT_DECONSTRUCT_STATE,
  gridToWorld,
  sampleTerrainElevation,
  worldToGrid,
} from './blueprintGenerator';
import { ELEMENT_CATALOG_BY_KIND } from './elementCatalog';
import { getQingStoneTextureSet, getTaihuStoneTextureSet } from './proceduralTextures';
import {
  createGardenFoliageEnhancementPack,
  createShorelineGroundcoverPack,
  type GardenFoliageEnhancementPack,
} from './realisticFlora';
import { getVolumetricShorelineBoulderGeometry } from './volumetricRockery';

export interface SceneCallbacks {
  onSelectElement?: (elementId: string | null) => void;
  onPlaceElement?: (x: number, z: number) => void;
  onMoveElement?: (elementId: string, x: number, z: number) => void;
  onEraseElement?: (elementId: string) => void;
  onPaintTerrain?: (cells: Array<{ row: number; col: number }>) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export interface GardenSceneOptions {
  previewMode?: boolean;
}

export interface StudioInteractionConfig {
  interactiveMode: 'tour' | 'deconstruct' | 'studio';
  studioTool: StudioTool;
  studioTerrainBrush: TerrainCellType;
  studioBrushRadius: number;
  studioPlaceKind: ElementKind | null;
  studioPlaceRotation: number;
  studioGridSnap: boolean;
  showGrid: boolean;
  selectedElementId: string | null;
  autoRotateDemo: boolean;
}

const LAYER_ORDER: ArchitecturalLayer[] = [
  'terrain',
  'rockery',
  'walls',
  'corridors',
  'buildings',
  'flora',
];

const LAYER_EXPLODE_STEP = 4.8;

const LAYER_DATUM_META: Record<
  ArchitecturalLayer,
  { color: number; css: string; label: string }
> = {
  terrain: { color: 0x4d6e59, css: '#4D6E59', label: '01 山水地形' },
  rockery: { color: 0x6e787b, css: '#6E787B', label: '02 叠山理石' },
  walls: { color: 0xb88b4a, css: '#B88B4A', label: '03 粉墙漏窗' },
  corridors: { color: 0x7b5b44, css: '#7B5B44', label: '04 曲廊桥径' },
  buildings: { color: 0xa9382c, css: '#A9382C', label: '05 亭台楼阁' },
  flora: { color: 0x3d7a56, css: '#3D7A56', label: '06 四时花木' },
};

interface LayerDatumVisual {
  group: THREE.Group;
  outlineMat: THREE.LineBasicMaterial;
  planeMat: THREE.MeshBasicMaterial | null;
  badgeMat: THREE.SpriteMaterial;
}

const SIGHTLINE_COLORS: Record<SightlineTechnique, number> = {
  框景: 0xc94232,
  对景: 0xd9a13b,
  借景: 0x3e9b70,
  漏景: 0x3d8fa8,
  夹景: 0xd17432,
};

const BRUSH_RING_COLORS: Record<TerrainCellType, number> = {
  water: 0x2f8596,
  paving: 0xc2b89f,
  path: 0x809099,
  moss: 0x55844d,
  mound: 0x99794f,
  ground: 0xbda98a,
};

// Elements that first-person visitors can freely walk through or under
const PASSABLE_KINDS = new Set<ElementKind>([
  'gate_moon',
  'gate_begonia',
  'corridor_straight',
  'corridor_corner',
  'corridor_water',
  'bridge_zigzag',
  'bridge_arch',
  'stepping_stones',
  'pavilion_hex',
  'pavilion_square',
  'pavilion_fan',
  'pavilion_half',
  'waterside_lounge',
  'lotus_pond',
]);

// Elements that allow walking across water cells
const WATER_WALKWAY_KINDS = new Set<ElementKind>([
  'bridge_zigzag',
  'bridge_arch',
  'corridor_water',
  'corridor_straight',
  'corridor_corner',
  'waterside_lounge',
  'stepping_stones',
  'pavilion_hex',
  'pavilion_square',
  'pavilion_fan',
  'pavilion_half',
]);

// Oriented half-extents (hx, hz) for solid wall/building collision
const SOLID_BOX_EXTENTS: Partial<Record<ElementKind, [number, number]>> = {
  wall_white: [2.15, 0.34],
  wall_lattice: [2.15, 0.34],
  hall_main: [3.2, 2.2],
  hall_mandarin: [3.4, 2.3],
  study: [2.25, 1.75],
  tower: [2.35, 2.05],
  stone_boat: [3.35, 1.25],
};

// Circular collision radii for rockeries, trunks, and stone ornaments
const SOLID_RADIUS: Partial<Record<ElementKind, number>> = {
  rock_taihu_peak: 0.95,
  rock_yellow_hill: 1.75,
  rock_cave: 1.45,
  rock_scatter: 0.78,
  tree_pine: 0.42,
  tree_willow: 0.42,
  tree_maple: 0.4,
  bamboo_grove: 0.55,
  tree_plum: 0.38,
  tree_magnolia: 0.38,
  tree_osmanthus: 0.38,
  plant_banana: 0.45,
  lantern_stone: 0.36,
  stone_table: 0.65,
};

interface ElementEntry {
  element: GardenElement;
  signature: string;
  group: THREE.Group;
  partCurrentY: Record<'roof' | 'timber' | 'lattice' | 'foundation', number>;
}

interface MistWisp {
  sprite: THREE.Sprite;
  baseX: number;
  baseY: number;
  baseZ: number;
  speedX: number;
  phase: number;
}

// ============================================================================
// Procedural Sky Dome & IBL Environment Shaders
// ============================================================================

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_CORE = /* glsl */ `
  varying vec3 vWorldDir;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunGlowColor;
  uniform float uSunGlowStrength;
  uniform float uMistFactor;
  uniform float uNightClear;
  uniform vec3 uMoonDir;
  uniform float uTime;

  float skyHash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  vec2 skyHash22(vec2 p) {
    float n = skyHash21(p);
    return vec2(n, skyHash21(p + n * 17.3));
  }

  float starLayer(vec2 uv, float scale, float threshold, float timeSec) {
    vec2 gv = fract(uv * scale) - 0.5;
    vec2 id = floor(uv * scale);
    vec2 rnd = skyHash22(id);
    if (rnd.x < threshold) return 0.0;
    vec2 offset = (rnd - 0.5) * 0.62;
    float d = length(gv - offset);
    float core = smoothstep(0.11, 0.015, d);
    float twinkle = 0.68 + 0.32 * sin(timeSec * (1.8 + rnd.y * 3.4) + rnd.x * 42.0);
    return core * twinkle * (0.55 + 0.45 * fract(rnd.x * 13.7));
  }

  vec3 computeSkyRadiance() {
    vec3 dir = normalize(vWorldDir);
    float h = dir.y;
    vec3 skyCol;
    if (h >= 0.0) {
      float t = pow(clamp(h, 0.0, 1.0), 0.50);
      skyCol = mix(uHorizonColor, uZenithColor, t);
    } else {
      float t = pow(clamp(-h * 3.0, 0.0, 1.0), 0.75);
      skyCol = mix(uHorizonColor, uGroundColor, t);
    }
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float halo = pow(sunDot, 10.0) * 0.28 + pow(sunDot, 96.0) * 0.62;
    skyCol += uSunGlowColor * (halo * uSunGlowStrength);

    if (uNightClear > 0.001 && h > 0.02) {
      float upperMask = smoothstep(0.05, 0.24, h) * uNightClear;
      vec2 starUv = dir.xz / (h + 0.35);
      float s1 = starLayer(starUv, 52.0, 0.90, uTime);
      float s2 = starLayer(starUv + vec2(7.3, 11.9), 112.0, 0.93, uTime * 1.15);
      vec3 starCol = vec3(0.86, 0.92, 1.0) * s1 + vec3(1.0, 0.94, 0.80) * (s2 * 0.72);
      skyCol += starCol * upperMask * 1.15;

      vec3 mDir = normalize(uMoonDir);
      float moonDot = max(dot(dir, mDir), 0.0);
      float moonMask = smoothstep(0.03, 0.14, h) * uNightClear;
      float moonDisc = smoothstep(0.9985, 0.99915, moonDot);
      float maria = 0.88 + 0.12 * sin(dir.x * 145.0 + dir.y * 95.0) * cos(dir.z * 130.0);
      float moonHalo = pow(moonDot, 14.0) * 0.22 + pow(moonDot, 110.0) * 0.58;
      skyCol += vec3(0.92, 0.96, 1.0) * (moonDisc * maria * 1.65 * moonMask);
      skyCol += vec3(0.54, 0.70, 0.94) * (moonHalo * moonMask);
    }

    float horizonMist = exp(-abs(h) * 7.8) * uMistFactor;
    skyCol = mix(skyCol, uHorizonColor * 1.03, clamp(horizonMist, 0.0, 0.72));
    return skyCol;
  }
`;

const SKY_DOME_FRAGMENT_SHADER = /* glsl */ `
  ${SKY_FRAGMENT_CORE}
  void main() {
    gl_FragColor = vec4(computeSkyRadiance(), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const ENV_IBL_FRAGMENT_SHADER = /* glsl */ `
  ${SKY_FRAGMENT_CORE}
  void main() {
    vec3 dir = normalize(vWorldDir);
    vec3 rad = computeSkyRadiance();
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    rad += uSunGlowColor * pow(sunDot, 42.0) * (1.85 * uSunGlowStrength);
    gl_FragColor = vec4(rad, 1.0);
  }
`;

// ============================================================================
// Animated Jiangnan Water Shimmer + Planar Reflection + Depth Shader
// ============================================================================

const WATER_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec4 vReflectUv;
  uniform float uTime;
  uniform mat4 uReflectMatrix;
  void main() {
    vUv = uv;
    vec3 p = position;
    float wave = sin(p.x * 1.4 + uTime * 1.05) * 0.0055 + cos(p.z * 1.6 - uTime * 0.85) * 0.005;
    p.y += wave;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    vReflectUv = uReflectMatrix * wp;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec4 vReflectUv;
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyColor;
  uniform vec3 uSunColor;
  uniform float uRain;
  uniform float uOpacity;
  uniform float uHasReflection;
  uniform sampler2D tReflect;
  uniform sampler2D tShoreDepth;
  uniform vec3 uNightLightPositions[6];
  uniform float uNightLightStrength;

  float waterHash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec2 waterHash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  void evalRippleLayer(
    vec2 p,
    float scale,
    float speed,
    float weight,
    inout float ringSum,
    inout vec2 gradSum
  ) {
    vec2 q = p * scale;
    vec2 fl = floor(q);
    vec2 fr = fract(q) - 0.5;
    vec2 jitter = (waterHash22(fl) - 0.5) * 0.56;
    vec2 dVec = fr - jitter;
    float dist = length(dVec);
    float age = fract(uTime * speed + waterHash12(fl));
    float radius = age * 0.44;
    float delta = dist - radius;
    float band = smoothstep(0.056, 0.0, abs(delta)) * (1.0 - age) * smoothstep(0.0, 0.05, age);
    ringSum += band * weight;
    vec2 dir = dist > 0.001 ? dVec / dist : vec2(0.0);
    float slope = clamp(-delta * 26.0, -1.0, 1.0) * band * weight;
    gradSum += dir * slope;
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float shoreDepth = texture2D(tShoreDepth, clamp(vUv, 0.001, 0.999)).r;

    // Fine natural Jiangnan pond wind micro-shimmer (calm glassy surface in clear weather)
    float w1 = sin(p.x * 3.4 + uTime * 1.15 + sin(p.y * 2.2 - uTime * 0.55));
    float w2 = cos(p.y * 3.9 - uTime * 0.95 + cos(p.x * 2.7 + uTime * 0.65));
    float w3 = sin((p.x - p.y) * 6.4 + uTime * 1.55) * 0.32;
    float ripple = (w1 + w2 + w3) * 0.35;

    // Concentric Voronoi raindrop ripple rings strictly during active rain (zero calm-weather rings!)
    float ringAccum = 0.0;
    vec2 rippleGrad = vec2(0.0);
    if (uRain > 0.01) {
      evalRippleLayer(p, 0.56, 0.92, 1.0, ringAccum, rippleGrad);
      evalRippleLayer(p + vec2(3.7, 7.1), 0.88, 1.16, 0.78, ringAccum, rippleGrad);
      evalRippleLayer(p + vec2(11.3, 4.9), 1.24, 1.42, 0.56, ringAccum, rippleGrad);
      ringAccum *= uRain * 0.56;
      rippleGrad *= uRain * 0.14;
    }

    // Deep emerald-ink Jiangnan pond tint (shallow jade shoreline -> dark mirror pool)
    vec3 baseCol = mix(uShallowColor, uDeepColor, clamp(shoreDepth * 0.90 + ripple * 0.06, 0.0, 1.0));

    // Perturbed water surface normal & crisp Schlick-like Fresnel
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float nAmp = 0.016 + uRain * 0.045;
    vec3 normal = normalize(vec3((w1 + w3) * nAmp + rippleGrad.x, 1.0, (w2 - w3) * nAmp + rippleGrad.y));
    float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 2.35);

    vec3 reflCol = uSkyColor;
    if (uHasReflection > 0.5 && vReflectUv.w > 0.001) {
      vec2 rUv = vReflectUv.xy / vReflectUv.w;
      rUv += vec2(w1 + w3 * 0.5, w2 - w3 * 0.5) * (0.0024 + uRain * 0.0085) + rippleGrad * 0.075;
      rUv = clamp(rUv, vec2(0.003), vec2(0.997));
      vec3 planar = texture2D(tReflect, rUv).rgb;
      float edgeFade = smoothstep(0.0, 0.07, rUv.x) * smoothstep(1.0, 0.93, rUv.x) *
                       smoothstep(0.0, 0.07, rUv.y) * smoothstep(1.0, 0.93, rUv.y);
      reflCol = mix(uSkyColor, planar, edgeFade);
    } else {
      // Rich emerald-sky Fresnel reflection fallback (previewMode / exploded deconstruct)
      vec3 reflDir = reflect(-viewDir, normal);
      float skyGrad = clamp(reflDir.y * 1.35 + 0.28, 0.0, 1.0);
      reflCol = mix(uShallowColor * 1.18, uSkyColor * 0.96, skyGrad);
    }

    // Subtle deep-jade pond absorption on reflected scene so inverted roofs, walls & bridges gleam darkly
    reflCol *= mix(vec3(0.86, 0.93, 0.90), vec3(0.95, 0.98, 0.96), fresnel);

    float uReflectMix = clamp(0.36 + fresnel * 0.52, 0.0, 0.88) * (1.0 - uRain * 0.16);
    vec3 col = mix(baseCol, reflCol, uReflectMix);

    // Subtle dark-jade shoreline stone contact damping (natural wet stone edge without milky halo)
    float edgeMask = smoothstep(0.24, 0.02, shoreDepth);
    col = mix(col, uShallowColor * 0.92, edgeMask * 0.22);

    // Restrained fine wind shimmer + raindrop ring glints
    float spec = pow(max(0.0, ripple * 0.5 + 0.5), 18.0) * (0.085 - uRain * 0.04);
    col += uSunColor * (max(0.0, spec) + ringAccum);

    // Night & dusk waterfront lantern warm amber bounce & specular glints
    if (uNightLightStrength > 0.01) {
      vec3 reflView = reflect(-viewDir, normal);
      float lanternAccum = 0.0;
      for (int i = 0; i < 6; i++) {
        vec3 toLight = uNightLightPositions[i] - vWorldPos;
        float distSq = dot(toLight, toLight);
        float atten = 1.0 / (1.0 + distSq * 0.042);
        vec3 L = normalize(toLight);
        vec3 H = normalize(L + viewDir);
        float glint = pow(max(dot(normal, H), 0.0), 42.0) * 0.85 +
                      pow(max(dot(reflView, L), 0.0), 16.0) * 0.42;
        float ringCatch = ringAccum * 0.55;
        lanternAccum += (glint * atten + atten * 0.11 + ringCatch * atten) * uNightLightStrength;
      }
      col += vec3(1.0, 0.62, 0.24) * lanternAccum;
    }

    // Rich deep emerald mirror opacity while preserving subtle bank-edge translucency & deconstruct fade
    float depthAlpha = mix(0.84, 0.96, clamp(fresnel + shoreDepth * 0.22, 0.0, 1.0));
    float alpha = clamp(uOpacity * depthAlpha, 0.0, 0.96);

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// ============================================================================
// Rain Eaves Dripping Curtain Shaders (Zero Per-Frame Geometry Allocations)
// ============================================================================

const EAVES_DRIP_VERTEX_SHADER = /* glsl */ `
  attribute vec4 aDropSpan;
  attribute float aEndpoint;
  uniform float uTime;
  varying float vAlpha;

  void main() {
    float eaveY = aDropSpan.x;
    float groundY = aDropSpan.y;
    float phase = aDropSpan.z;
    float speed = aDropSpan.w;

    float fallRange = max(0.35, eaveY - groundY);
    float dropLen = 0.38;
    float cycle = fract(uTime * speed + phase);
    float headY = eaveY - cycle * (fallRange + dropLen);
    float y = clamp(headY + aEndpoint * dropLen, groundY, eaveY);

    float fadeBot = smoothstep(groundY, groundY + 0.3, y);
    float fadeTop = smoothstep(eaveY + 0.04, eaveY - 0.14, y);
    vAlpha = fadeBot * fadeTop;

    vec4 mvPos = modelViewMatrix * vec4(position.x, y, position.z, 1.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const EAVES_DRIP_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.01) discard;
    gl_FragColor = vec4(0.78, 0.88, 0.95, vAlpha * 0.48);
  }
`;

// Module-level refcounted ShaderChunk snapshot for safe multi-instance CSM lifecycle
let activeCsmInstances = 0;
let originalLightsFragmentBegin: string | null = null;
let originalLightsParsBegin: string | null = null;

function acquireCsmShaderChunks() {
  if (activeCsmInstances === 0) {
    originalLightsFragmentBegin = THREE.ShaderChunk.lights_fragment_begin;
    originalLightsParsBegin = THREE.ShaderChunk.lights_pars_begin;
  }
  activeCsmInstances += 1;
}

function releaseCsmShaderChunks() {
  activeCsmInstances = Math.max(0, activeCsmInstances - 1);
  if (
    activeCsmInstances === 0 &&
    originalLightsFragmentBegin !== null &&
    originalLightsParsBegin !== null
  ) {
    THREE.ShaderChunk.lights_fragment_begin = originalLightsFragmentBegin;
    THREE.ShaderChunk.lights_pars_begin = originalLightsParsBegin;
  }
}

// Deterministic hash & fast continuous FBM noise helpers for photographic terrain
function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function fastHashInt(ix: number, iy: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = fastHashInt(ix, iy);
  const n10 = fastHashInt(ix + 1, iy);
  const n01 = fastHashInt(ix, iy + 1);
  const n11 = fastHashInt(ix + 1, iy + 1);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbm2D(x: number, y: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = x;
  let fy = y;
  for (let i = 0; i < octaves; i++) {
    sum += smoothNoise2D(fx, fy) * amp;
    norm += amp;
    amp *= 0.5;
    fx = fx * 2.03 + 17.3;
    fy = fy * 2.01 - 11.7;
  }
  return sum / norm;
}

function mergeStaticGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (geos.length === 0) {
    const empty = new THREE.BufferGeometry();
    empty.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    empty.setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
    return empty;
  }
  const prepared: THREE.BufferGeometry[] = [];
  for (const raw of geos) {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.hasAttribute('normal')) g.computeVertexNormals();
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal') {
        g.deleteAttribute(key);
      }
    }
    raw.dispose();
    prepared.push(g);
  }
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) {
    const fallback = new THREE.BufferGeometry();
    fallback.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    fallback.setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
    return fallback;
  }
  return merged;
}

// ============================================================================
// Main Three.js Garden Scene Engine
// ============================================================================

export class GardenSceneEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  // Sky Dome & Procedural IBL
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private skyDome: THREE.Mesh;
  private skyUniforms: {
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uGroundColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunGlowColor: { value: THREE.Color };
    uSunGlowStrength: { value: number };
    uMistFactor: { value: number };
    uNightClear: { value: number };
    uMoonDir: { value: THREE.Vector3 };
    uTime: { value: number };
  };

  // Lighting, Cascaded Shadow Maps & Atmosphere
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private csm: CSM | null = null;
  private nightLights: THREE.PointLight[] = [];
  private distantHillsGroup: THREE.Group;
  private distantHillMats: THREE.MeshStandardMaterial[] = [];
  private outerGroundMat: THREE.MeshStandardMaterial | null = null;
  private outerApronMesh: THREE.Mesh | null = null;
  private outerApronSpan = 0;
  private borrowedSceneryGroup: THREE.Group;
  private borrowedSceneryMats: Array<{
    mat: THREE.MeshStandardMaterial;
    role: 'pagoda' | 'gallery' | 'spire' | 'wall' | 'roof' | 'hill' | 'modern' | 'water';
  }> = [];
  private urbanBackdropMats: Array<{
    mat: THREE.MeshStandardMaterial;
    role: 'wall' | 'roof' | 'timber' | 'window';
  }> = [];

  // Optional High-Quality Post-Processing (Half-Res SSAO + Selective Bloom + OutputPass)
  private previewMode = false;
  private highQuality = false;
  private paused = false;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private ssaoPass: SSAOPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private ssaoHiddenStates = new Map<THREE.Object3D, boolean>();
  private ssaoDirty = true;
  private hasBakedSsao = false;
  private deferSsaoBakeThisFrame = false;
  private lastSsaoCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  private lastSsaoCamDir = new THREE.Vector3(0, 0, -1);
  private lastSsaoFov = 0;

  // Architectural Layer Root Groups (6-layer vertical explosion) + Cross-Element Static Batches
  private layerGroups: Record<ArchitecturalLayer, THREE.Group>;
  private layerBatchGroups: Record<ArchitecturalLayer, THREE.Group>;
  private batchedSourceMeshes: Array<{ mesh: THREE.Mesh; origVisible: boolean }> = [];
  private batchingActive = false;
  private batchConfigKey = '';
  private elementLayerBounds = new Map<string, THREE.Box3>();
  private tmpPickBox = new THREE.Box3();
  private layerCurrentY: Record<ArchitecturalLayer, number> = {
    terrain: 0,
    rockery: 0,
    walls: 0,
    corridors: 0,
    buildings: 0,
    flora: 0,
  };

  // Terrain, Shoreline Coping & Offscreen Planar Water Reflector
  private terrainMesh: THREE.Mesh | null = null;
  private terrainTexture: THREE.CanvasTexture | null = null;
  private terrainBumpTex: THREE.CanvasTexture | null = null;
  private terrainRoughnessTex: THREE.CanvasTexture | null = null;
  private shoreDepthTex: THREE.DataTexture | null = null;
  private shorelineGroup: THREE.Group;
  private groundcoverPack: ReturnType<typeof createShorelineGroundcoverPack> | null = null;
  private foliageEnhancementPack: GardenFoliageEnhancementPack | null = null;
  private backdropForestGroup: THREE.Group;
  private understoryShrubsGroup: THREE.Group;
  private understorySignature = '';
  private waterMesh: THREE.Mesh | null = null;
  private reflector: Reflector | null = null;
  private reflectorGeo: THREE.PlaneGeometry | null = null;
  private reflectorInvWorld = new THREE.Matrix4();
  private reflectWorldMatrix = new THREE.Matrix4();
  private isReflectionPass = false;
  private reflectorDirty = true;
  private reflectorFrameSkip = 0;
  private lastReflectCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  private lastReflectCamDir = new THREE.Vector3(0, 0, -1);

  // Shadow-Map Idle Caching (1-cascade-per-frame staggered CSM.update() so shadows never slide or spike)
  private shadowsDirty = true;
  private hasBakedInitialShadow = false;
  private pendingShadowCascades: number[] = [];
  private savedCsmLightPos: THREE.Vector3[] = [];
  private savedCsmLightTarget: THREE.Vector3[] = [];
  private lastShadowCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  private lastShadowCamDir = new THREE.Vector3(0, 0, -1);
  private prevFrameCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  private prevFrameCamDir = new THREE.Vector3(0, 0, -1);
  private camDirScratch = new THREE.Vector3();
  private shadowMotionActive = false;
  private shadowSettleFrames = 0;
  private waterUniforms: {
    uTime: { value: number };
    uDeepColor: { value: THREE.Color };
    uShallowColor: { value: THREE.Color };
    uSkyColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uRain: { value: number };
    uOpacity: { value: number };
    uHasReflection: { value: number };
    uReflectMatrix: { value: THREE.Matrix4 };
    tReflect: { value: THREE.Texture | null };
    tShoreDepth: { value: THREE.Texture | null };
    uNightLightPositions: { value: THREE.Vector3[] };
    uNightLightStrength: { value: number };
  };
  private terrainSignature = '';

  // Elements registry
  private elementEntries = new Map<string, ElementEntry>();

  // Overlays
  private selectionGroup: THREE.Group;
  private sightlinesGroup: THREE.Group;
  private tourPathGroup: THREE.Group;
  private tourBeacons: Array<{ mesh: THREE.Mesh; offset: number }> = [];
  private tourCurve: THREE.CatmullRomCurve3 | null = null;
  private gridHelper: THREE.GridHelper | null = null;
  private layerDatums: Partial<Record<ArchitecturalLayer, LayerDatumVisual>> = {};
  private elevationRailsGroup: THREE.Group;
  private cornerRailLines: THREE.Line[] = [];
  private cornerRailMat: THREE.LineBasicMaterial;
  private cornerTickGroups: Partial<Record<ArchitecturalLayer, { group: THREE.Group; mat: THREE.LineBasicMaterial }>> = {};
  private datumFadeCurrent = 0;

  private ghostGroup: THREE.Group | null = null;
  private ghostKind: ElementKind | null = null;
  private brushRing: THREE.Mesh;

  // Weather & seasonal particle / mist / eaves drip systems
  private rainLines: THREE.LineSegments | null = null;
  private eavesDripLines: THREE.LineSegments | null = null;
  private eavesDripUniforms = { uTime: { value: 0 } };
  private snowPoints: THREE.Points | null = null;
  private snowTex: THREE.CanvasTexture;
  private seasonalParticles: THREE.Points | null = null;
  private seasonalTex: THREE.CanvasTexture | null = null;
  private seasonalPhases = new Float32Array(180);
  private seasonalSpeeds = new Float32Array(180);
  private seasonalMode: 'none' | 'spring' | 'autumn' | 'firefly' = 'none';
  private seasonalColorScratch = new THREE.Color();
  private mistGroup: THREE.Group;
  private mistTex: THREE.CanvasTexture;
  private mistWisps: MistWisp[] = [];

  // State
  private blueprint: GardenBlueprint | null = null;
  private atmosphere: AtmosphereState = { season: 'spring', timeOfDay: 'noon', weather: 'clear' };
  private currentWetness = 0;
  private targetWetness = 0;
  private currentInteriorGlow = 0.14;
  private targetInteriorGlow = 0.14;
  private baseFogDensity = 0.003;
  private appliedCamStackExp = 0;
  private deconstruct: DeconstructState = { ...DEFAULT_DECONSTRUCT_STATE };
  private cameraMode: CameraMode = 'orbit';
  private activeViewpoint: ScenicViewpoint | null = null;
  private studioCfg: StudioInteractionConfig = {
    interactiveMode: 'tour',
    studioTool: 'select',
    studioTerrainBrush: 'water',
    studioBrushRadius: 1,
    studioPlaceKind: null,
    studioPlaceRotation: 0,
    studioGridSnap: true,
    showGrid: false,
    selectedElementId: null,
    autoRotateDemo: false,
  };
  private callbacks: SceneCallbacks = {};

  // Camera Animation (Cubic Fly-Through)
  private camAnim: {
    active: boolean;
    elapsed: number;
    duration: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    fromFov: number;
    toFov: number;
  } = {
    active: false,
    elapsed: 0,
    duration: 0.9,
    fromPos: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(),
    toTarget: new THREE.Vector3(),
    fromFov: 48,
    toFov: 48,
  };

  // First-person strolling state
  private fpYaw = 0;
  private fpPitch = -0.06;
  private fpWalkPhase = 0;
  private fpTargetPos: THREE.Vector3 | null = null;
  private keysDown = new Set<string>();
  private isFpDragging = false;
  private fpLastX = 0;
  private fpLastY = 0;

  // Pointer & Raycasting state
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private pointerDownPos = { x: 0, y: 0 };
  private isDraggingElement = false;
  private draggingElementId: string | null = null;
  private dragOriginPos: { x: number; z: number; y: number } | null = null;
  private isPaintingTerrain = false;
  private paintedCellsThisStroke = new Set<string>();

  // Animation loop, ResizeObserver & WebGL context state
  private rafId: number | null = null;
  private lastFrameTime = performance.now();
  private elapsedTotal = 0;
  private resizeObserver: ResizeObserver;
  private contextLost = false;
  private disposed = false;

  constructor(
    container: HTMLElement,
    callbacks: SceneCallbacks = {},
    options: GardenSceneOptions = {},
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.previewMode = options.previewMode === true;

    const initW = Math.max(1, container.clientWidth);
    const initH = Math.max(1, container.clientHeight);

    // 1. Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.renderer.setSize(initW, initH);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.90;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Fog & Gradient Sky Dome
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xe4ecf2);
    this.scene.fog = new THREE.FogExp2(0xe4ecf2, 0.003);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();

    this.skyUniforms = {
      uZenithColor: { value: new THREE.Color(0x88b4cc) },
      uHorizonColor: { value: new THREE.Color(0xdce8ec) },
      uGroundColor: { value: new THREE.Color(0x8e998e) },
      uSunDir: { value: new THREE.Vector3(26, 36, 20).normalize() },
      uSunGlowColor: { value: new THREE.Color(0xfff0cc) },
      uSunGlowStrength: { value: 0.55 },
      uMistFactor: { value: 0.2 },
      uNightClear: { value: 0 },
      uMoonDir: { value: new THREE.Vector3(-22, 32, -18).normalize() },
      uTime: { value: 0 },
    };
    const skyGeo = new THREE.SphereGeometry(360, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_DOME_FRAGMENT_SHADER,
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.name = 'jiangnan_sky_dome';
    this.skyDome.renderOrder = -10;
    this.scene.add(this.skyDome);

    // 3. Camera & Controls
    const aspect = initW / initH;
    this.camera = new THREE.PerspectiveCamera(46, aspect, 0.15, 800);
    this.camera.position.set(-22, 18, 26);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.maxPolarAngle = Math.PI * 0.488;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 210;
    this.controls.target.set(0, 1.2, 0);

    // 4. Lighting & Cascaded Shadow Maps (CSM)
    this.hemiLight = new THREE.HemisphereLight(0xeef6f9, 0x7b7868, 0.82);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e2, 0);
    this.sunLight.position.set(28, 36, 22);
    this.sunLight.castShadow = false;
    this.sunLight.visible = false;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight(0xbcd5e5, 0.38);
    this.fillLight.position.set(-24, 16, -20);
    this.scene.add(this.fillLight);

    this.initCsm();

    // Warm night-tour point lights (re-anchored per blueprint)
    const nightOffsets: [number, number, number][] = [
      [0, 3.6, 8],
      [-9, 3.6, 0],
      [9, 3.6, 0],
      [0, 3.6, -8],
      [-10, 3.6, -10],
      [10, 3.6, 10],
    ];
    for (const [nx, ny, nz] of nightOffsets) {
      const pl = new THREE.PointLight(0xffa94d, 0, 17, 1.55);
      pl.position.set(nx, ny, nz);
      this.scene.add(pl);
      this.nightLights.push(pl);
    }

    // 5. Distant Jiangnan Ink-Wash Hills & Real-World Geographic Borrowed Scenery (远山借景 / 远借)
    this.distantHillsGroup = this.buildDistantJiangnanHills();
    this.scene.add(this.distantHillsGroup);
    this.setupMaterialForCsm(this.distantHillsGroup);

    this.borrowedSceneryGroup = new THREE.Group();
    this.borrowedSceneryGroup.name = 'distant_borrowed_scenery';
    this.scene.add(this.borrowedSceneryGroup);

    this.backdropForestGroup = new THREE.Group();
    this.backdropForestGroup.name = 'perimeter_backdrop_forest';
    this.scene.add(this.backdropForestGroup);

    // 6. Architectural Layer Groups + Per-Layer Cross-Element Static Batch Groups
    this.layerGroups = {
      terrain: new THREE.Group(),
      rockery: new THREE.Group(),
      walls: new THREE.Group(),
      corridors: new THREE.Group(),
      buildings: new THREE.Group(),
      flora: new THREE.Group(),
    };
    this.layerBatchGroups = {
      terrain: new THREE.Group(),
      rockery: new THREE.Group(),
      walls: new THREE.Group(),
      corridors: new THREE.Group(),
      buildings: new THREE.Group(),
      flora: new THREE.Group(),
    };
    for (const layer of LAYER_ORDER) {
      this.layerGroups[layer].name = `layer_${layer}`;
      this.layerBatchGroups[layer].name = `layer_batch_${layer}`;
      this.layerGroups[layer].add(this.layerBatchGroups[layer]);
      this.scene.add(this.layerGroups[layer]);
    }

    this.shorelineGroup = new THREE.Group();
    this.shorelineGroup.name = 'granite_shoreline_coping';
    this.layerGroups.terrain.add(this.shorelineGroup);

    this.understoryShrubsGroup = new THREE.Group();
    this.understoryShrubsGroup.name = 'lush_understory_shrubs';
    this.layerGroups.flora.add(this.understoryShrubsGroup);

    // 7. Offscreen Planar Water Reflector (adaptive 768 default / 1024 HQ; skipped in previewMode!)
    const reflSize = this.getTargetReflectorSize();
    if (reflSize > 0) {
      this.reflectorGeo = new THREE.PlaneGeometry(120, 120);
      this.reflector = this.createReflector(this.reflectorGeo, reflSize, reflSize);
    }

    this.waterUniforms = {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color(0x13221a) },
      uShallowColor: { value: new THREE.Color(0x253e31) },
      uSkyColor: { value: new THREE.Color(0xc5dce8) },
      uSunColor: { value: new THREE.Color(0xfff3de) },
      uRain: { value: 0 },
      uOpacity: { value: 0.9 },
      uHasReflection: { value: 0 },
      uReflectMatrix: { value: new THREE.Matrix4() },
      tReflect: { value: this.reflector ? this.reflector.getRenderTarget().texture : null },
      tShoreDepth: { value: null },
      uNightLightPositions: {
        value: Array.from({ length: 6 }, () => new THREE.Vector3(0, 3.6, 0)),
      },
      uNightLightStrength: { value: 0 },
    };

    // 8. Overlays
    this.selectionGroup = new THREE.Group();
    this.selectionGroup.visible = false;
    this.scene.add(this.selectionGroup);

    this.sightlinesGroup = new THREE.Group();
    this.sightlinesGroup.visible = false;
    this.scene.add(this.sightlinesGroup);

    this.tourPathGroup = new THREE.Group();
    this.tourPathGroup.visible = false;
    this.scene.add(this.tourPathGroup);

    this.elevationRailsGroup = new THREE.Group();
    this.elevationRailsGroup.visible = false;
    this.scene.add(this.elevationRailsGroup);
    this.cornerRailMat = new THREE.LineBasicMaterial({
      color: 0x2e3a42,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    this.brushRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.0, 36),
      new THREE.MeshBasicMaterial({
        color: 0x2f8596,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      }),
    );
    this.brushRing.rotation.x = -Math.PI / 2;
    this.brushRing.position.y = 0.1;
    this.brushRing.visible = false;
    this.scene.add(this.brushRing);

    this.snowTex = this.createSnowflakeTexture();
    this.seasonalTex = this.createSeasonalParticleTexture();
    this.mistTex = this.createMistTexture();
    this.mistGroup = new THREE.Group();
    this.mistGroup.name = 'jiangnan_mist_wisps';
    this.mistGroup.visible = false;
    this.scene.add(this.mistGroup);
    this.initWeatherParticles();
    this.initSeasonalParticles();
    this.initMistWisps();

    // 9. Events & Resize
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.applyAtmosphereVisuals();
    this.startLoop();
  }

  // ==========================================================================
  // Public Synchronization API (Called by GardenViewport.tsx)
  // ==========================================================================

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else if (!this.disposed) {
      this.lastFrameTime = performance.now();
      this.markShadowsDirty();
      this.reflectorDirty = true;
      this.startLoop();
    }
  }

  setCallbacks(callbacks: SceneCallbacks) {
    this.callbacks = callbacks;
  }

  setBlueprint(next: GardenBlueprint) {
    const prevId = this.blueprint?.id;
    const prevGridSize = this.blueprint?.gridSize;
    this.blueprint = next;
    // Snap wetness & warm interior glow cleanly when loading a new garden
    this.targetWetness = this.atmosphere.weather === 'rain' ? 1.0 : 0.0;
    this.currentWetness = this.targetWetness;
    this.targetInteriorGlow = getInteriorGlowTargetIntensity(this.atmosphere.timeOfDay);
    this.currentInteriorGlow = this.targetInteriorGlow;

    // Release any existing cross-element static batches before mutating/unmounting elements
    this.clearLayerBatches(this.contextLost);

    // 1. Update Terrain if grid changed or cell contents changed
    const tSig = `${next.gridSize}_${next.cellSize}_${next.terrain.map((r) => r.join('')).join('|')}`;
    if (tSig !== this.terrainSignature) {
      this.terrainSignature = tSig;
      this.rebuildTerrain(next);
    }

    // 2. Dynamic shadow frustum & anchored night lantern lights
    this.updateShadowFrustum(next);
    this.updateNightLightAnchors(next);

    // 3. Incremental Element Diff Sync (60fps Studio Editing)
    const incomingIds = new Set<string>();
    for (const el of next.elements) {
      incomingIds.add(el.id);
      const sig = this.getElementBuildSignature(el);
      const existing = this.elementEntries.get(el.id);

      if (!existing) {
        this.mountElement(el, sig);
      } else if (existing.signature !== sig) {
        this.unmountElement(el.id);
        this.mountElement(el, sig);
      } else {
        existing.element = { ...el };
        existing.group.position.set(el.x, el.yOffset ?? 0, el.z);
        existing.group.rotation.y = (el.rotation * Math.PI) / 180;
        existing.group.scale.setScalar(el.scale || 1);
        existing.group.userData.baseY = el.yOffset ?? 0;
      }
    }

    for (const existingId of Array.from(this.elementEntries.keys())) {
      if (!incomingIds.has(existingId)) {
        this.unmountElement(existingId);
      }
    }

    // 4. Rebuild Sightlines, Tour Path, Rain Eaves, Geographic Borrowed Scenery (远借),
    //    Towering Perimeter Backdrop Forest (园外借绿) & Lush Understory Shrubs
    this.rebuildSightlines(next);
    this.rebuildTourPath(next);
    this.rebuildRainEaves(next);
    this.rebuildBorrowedScenery(next);
    if (prevId !== next.id || prevGridSize !== next.gridSize || this.backdropForestGroup.children.length === 0) {
      this.rebuildBackdropForest(next);
    }
    if (!this.previewMode) {
      const uSig = `${tSig}#${next.elements.map((e) => `${e.id}:${e.kind}:${e.x.toFixed(1)},${e.z.toFixed(1)},${e.scale}`).join(';')}`;
      if (uSig !== this.understorySignature || this.understoryShrubsGroup.children.length === 0) {
        this.understorySignature = uSig;
        this.rebuildUnderstoryShrubs(next);
      }
    }

    // 5. Rebuild Grid helper & Exploded Layer Datum Frames if grid size changed
    if (prevGridSize !== next.gridSize || !this.gridHelper) {
      this.rebuildGridHelper(next);
      this.rebuildLayerDatums(next);
    }

    // 6. Re-apply current atmosphere, cross-element layer batching & deconstruction visibility
    this.syncLayerBatching(true);
    this.applyDeconstructImmediate();
    this.syncSeasonalParticles(prevId !== next.id || prevGridSize !== next.gridSize);
    this.updateSelectionBracket();
    this.markShadowsDirty();
    this.hasBakedInitialShadow = false;
    this.reflectorDirty = true;

    // 7. Frame camera smoothly when switching to a new garden
    if (prevId !== next.id) {
      this.hasBakedSsao = false;
      this.ssaoDirty = true;
      this.frameCameraForMode(this.cameraMode, false);
    }
  }

  setAtmosphere(next: AtmosphereState) {
    const prev = this.atmosphere;
    const changed =
      prev.season !== next.season ||
      prev.timeOfDay !== next.timeOfDay ||
      prev.weather !== next.weather;
    if (!changed) return;

    const prevSnow = prev.weather === 'snow';
    const nextSnow = next.weather === 'snow';
    const needsTerrainRebuild = prev.season !== next.season || prevSnow !== nextSnow;

    this.atmosphere = { ...next };
    this.targetWetness = next.weather === 'rain' ? 1.0 : 0.0;
    this.targetInteriorGlow = getInteriorGlowTargetIntensity(next.timeOfDay);

    this.applyAtmosphereVisuals();

    for (const entry of this.elementEntries.values()) {
      applyAtmosphereToElementGroup(entry.group, this.atmosphere, {
        skipWetness: true,
        skipInteriorGlow: true,
      });
    }
    if (this.batchingActive) {
      // Keep batched source meshes hidden after applyAtmosphereToElementGroup updated their state
      for (const rec of this.batchedSourceMeshes) {
        rec.origVisible = rec.mesh.visible;
        rec.mesh.visible = false;
      }
      for (const layer of LAYER_ORDER) {
        applyAtmosphereToElementGroup(this.layerBatchGroups[layer], this.atmosphere, {
          skipWetness: true,
          skipInteriorGlow: true,
        });
      }
    }

    // Gate terrain rebuild strictly on season or snow changes (never on timeOfDay, rain, or mist)
    if (needsTerrainRebuild && this.blueprint) {
      this.rebuildTerrain(this.blueprint);
    }

    // Snap immediately when paused or in static preview mode; otherwise smoothly lerp in tick()
    if (this.paused || this.previewMode) {
      this.currentWetness = this.targetWetness;
      this.currentInteriorGlow = this.targetInteriorGlow;
    }
    this.applyDynamicSurfaceWetness(this.currentWetness);
    this.applyDynamicInteriorGlow(this.currentInteriorGlow);

    this.markShadowsDirty();
    this.hasBakedInitialShadow = false;
    this.hasBakedSsao = false;
    this.reflectorDirty = true;
  }

  private applyDynamicSurfaceWetness(wetness: number) {
    const w = Math.max(0, Math.min(1, wetness));
    for (const entry of this.elementEntries.values()) {
      setArchitectureRainWetness(entry.group, w);
    }
    if (this.batchingActive) {
      for (const layer of LAYER_ORDER) {
        setArchitectureRainWetness(this.layerBatchGroups[layer], w);
      }
    }
    setArchitectureRainWetness(this.shorelineGroup, w);

    if (this.terrainMesh) {
      const tMat = this.terrainMesh.material as THREE.MeshStandardMaterial;
      if (w <= 0.0001) {
        tMat.roughness = 0.9;
        tMat.color.setHex(0xffffff);
      } else {
        // Paving/stone roughnessMap (~0.64-0.68) * 0.36 -> ~0.23-0.25 glistening wet sheen + 0.88x wet tone
        tMat.roughness = 0.9 + (0.36 - 0.9) * w;
        tMat.color.setHex(0xffffff).multiplyScalar(1 - 0.12 * w);
      }
    }
    if (this.outerGroundMat) {
      this.outerGroundMat.roughness = w <= 0.0001 ? 0.96 : 0.96 + (0.62 - 0.96) * w;
    }
  }

  private applyDynamicInteriorGlow(intensity: number) {
    for (const entry of this.elementEntries.values()) {
      setArchitectureInteriorGlow(entry.group, intensity);
    }
    if (this.batchingActive) {
      for (const layer of LAYER_ORDER) {
        setArchitectureInteriorGlow(this.layerBatchGroups[layer], intensity);
      }
    }
  }

  setDeconstruct(next?: DeconstructState) {
    this.deconstruct = next ? { ...next } : { ...DEFAULT_DECONSTRUCT_STATE };
    this.syncLayerBatching(false);
    this.applyDeconstructImmediate();
    this.updateSelectionBracket();
    this.markShadowsDirty();
    this.hasBakedInitialShadow = false;
    this.hasBakedSsao = false;
    this.reflectorDirty = true;
  }

  setHighQuality(enabled: boolean) {
    const effective = this.previewMode ? false : enabled;
    if (this.highQuality === effective) return;
    this.highQuality = effective;
    if (this.disposed || this.contextLost) return;

    // Update adaptive DPR, CSM cascade count/res, planar reflector resolution & post-FX composer
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h);

    if (this.reflector) {
      const reflSize = this.getTargetReflectorSize();
      const rt = this.reflector.getRenderTarget();
      if (reflSize > 0 && (rt.width !== reflSize || rt.height !== reflSize)) {
        rt.setSize(reflSize, reflSize);
      }
    }

    this.rebuildCsmForQualityChange();

    if (effective) {
      this.initComposer();
      this.syncComposerAtmosphere();
    } else {
      this.disposeComposer(false);
    }
    this.markShadowsDirty();
    this.hasBakedInitialShadow = false;
    this.hasBakedSsao = false;
    this.reflectorDirty = true;
  }

  setCameraMode(mode: CameraMode, activeViewpoint?: ScenicViewpoint | null) {
    const modeChanged = this.cameraMode !== mode;
    const vpChanged = activeViewpoint?.id !== this.activeViewpoint?.id;
    this.cameraMode = mode;
    this.activeViewpoint = activeViewpoint ?? null;
    this.controls.maxPolarAngle =
      mode === 'viewpoint' || mode === 'framing' ? Math.PI * 0.65 : Math.PI * 0.488;

    if (modeChanged && this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = this.getEffectiveFogDensity();
    }

    if (modeChanged || (mode === 'viewpoint' && vpChanged) || (mode === 'framing' && vpChanged)) {
      this.frameCameraForMode(mode, true);
    }
  }

  setStudioConfig(next: StudioInteractionConfig) {
    const prevKind = this.studioCfg.studioPlaceKind;
    const prevSelected = this.studioCfg.selectedElementId;
    const prevTool = this.studioCfg.studioTool;
    const prevMode = this.studioCfg.interactiveMode;
    this.studioCfg = { ...next };

    if (this.gridHelper) {
      this.gridHelper.visible = next.showGrid;
    }

    this.controls.autoRotate = next.autoRotateDemo && this.cameraMode === 'orbit';
    this.controls.autoRotateSpeed = 0.72;

    const paintingActive =
      next.interactiveMode === 'studio' && next.studioTool === 'paint_terrain';
    this.controls.mouseButtons.LEFT = paintingActive
      ? (null as unknown as THREE.MOUSE)
      : THREE.MOUSE.ROTATE;

    if (
      next.interactiveMode === 'studio' &&
      next.studioTool === 'place_element' &&
      next.studioPlaceKind
    ) {
      if (prevKind !== next.studioPlaceKind || !this.ghostGroup) {
        this.rebuildGhostMesh(next.studioPlaceKind);
      }
      if (this.ghostGroup) {
        this.ghostGroup.rotation.y = (next.studioPlaceRotation * Math.PI) / 180;
      }
    } else if (this.ghostGroup) {
      this.ghostGroup.visible = false;
    }

    if (!paintingActive) {
      this.brushRing.visible = false;
    } else {
      const mat = this.brushRing.material as THREE.MeshBasicMaterial;
      mat.color.setHex(BRUSH_RING_COLORS[next.studioTerrainBrush] ?? 0x2f8596);
      const cell = this.blueprint?.cellSize ?? 1.5;
      const rad = Math.max(0.75, (next.studioBrushRadius - 0.35) * cell);
      this.brushRing.scale.set(rad, rad, 1);
    }

    if (prevSelected !== next.selectedElementId || prevTool !== next.studioTool || prevMode !== next.interactiveMode) {
      if (prevMode !== next.interactiveMode || (this.deconstruct.enabled && prevSelected !== next.selectedElementId)) {
        this.syncLayerBatching(false);
        this.applyDeconstructImmediate();
      }
      this.updateSelectionBracket();
      this.markShadowsDirty();
      this.reflectorDirty = true;
    }
  }

  dispose() {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    this.unbindEvents();
    this.controls.dispose();

    // Dispose merged static batch geometries BEFORE unmounting elements (which own shared materials)
    this.clearLayerBatches(this.contextLost);
    this.elementLayerBounds.clear();

    for (const id of Array.from(this.elementEntries.keys())) {
      this.unmountElement(id);
    }

    this.disposeTerrainResources();
    if (this.groundcoverPack) {
      this.groundcoverPack.dispose();
      this.groundcoverPack = null;
    }

    this.disposeBackdropAndUnderstory(true);
    this.scene.remove(this.backdropForestGroup);
    this.layerGroups.flora.remove(this.understoryShrubsGroup);
    if (this.foliageEnhancementPack) {
      this.foliageEnhancementPack.dispose();
      this.foliageEnhancementPack = null;
    }

    if (this.gridHelper) {
      this.scene.remove(this.gridHelper);
      this.gridHelper.dispose();
      this.gridHelper = null;
    }

    this.scene.remove(this.brushRing);
    this.brushRing.geometry.dispose();
    (this.brushRing.material as THREE.Material).dispose();

    this.disposeOuterApron();
    this.scene.remove(this.distantHillsGroup);
    this.releaseMaterialFromCsm(this.distantHillsGroup);
    this.clearOverlayGroup(this.distantHillsGroup);
    this.distantHillMats = [];
    if (this.outerGroundMat) {
      if (!this.contextLost) {
        this.outerGroundMat.dispose();
      }
      this.outerGroundMat = null;
    }

    this.scene.remove(this.borrowedSceneryGroup);
    this.disposeBorrowedScenery();

    this.scene.remove(this.skyDome);
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();

    this.scene.remove(this.mistGroup);
    this.clearOverlayGroup(this.mistGroup);
    this.mistWisps = [];
    this.mistTex.dispose();

    if (this.rainLines) {
      this.scene.remove(this.rainLines);
      this.rainLines.geometry.dispose();
      (this.rainLines.material as THREE.Material).dispose();
      this.rainLines = null;
    }
    this.disposeRainEaves();
    if (this.snowPoints) {
      this.scene.remove(this.snowPoints);
      this.snowPoints.geometry.dispose();
      (this.snowPoints.material as THREE.Material).dispose();
      this.snowPoints = null;
    }
    if (this.seasonalParticles) {
      this.scene.remove(this.seasonalParticles);
      this.seasonalParticles.geometry.dispose();
      (this.seasonalParticles.material as THREE.Material).dispose();
      this.seasonalParticles = null;
    }
    if (this.ghostGroup) {
      this.scene.remove(this.ghostGroup);
      this.releaseMaterialFromCsm(this.ghostGroup);
      disposeElementGroup(this.ghostGroup);
      this.ghostGroup = null;
    }

    this.clearOverlayGroup(this.sightlinesGroup);
    this.clearOverlayGroup(this.tourPathGroup);
    this.clearOverlayGroup(this.selectionGroup);
    this.disposeLayerDatums();
    this.cornerRailMat.dispose();
    this.snowTex.dispose();
    if (this.seasonalTex) {
      this.seasonalTex.dispose();
      this.seasonalTex = null;
    }

    this.waterUniforms.tReflect.value = null;
    if (!this.contextLost) {
      this.reflectorGeo?.dispose();
      this.reflector?.dispose();
    }
    this.reflectorGeo = null;
    this.reflector = null;

    this.scene.environment = null;
    if (this.envTarget) {
      if (!this.contextLost) {
        this.envTarget.dispose();
      }
      this.envTarget = null;
    }
    if (this.pmremGenerator) {
      if (!this.contextLost) {
        this.pmremGenerator.dispose();
      }
      this.pmremGenerator = null;
    }
    this.disposeCsm(this.contextLost);
    this.disposeComposer(this.contextLost);

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  // ==========================================================================
  // Element Mounting & Incremental Diffing
  // ==========================================================================

  private getElementBuildSignature(el: GardenElement): string {
    return [
      el.kind,
      el.visualVariant ?? '',
      el.roofStyle ?? '',
      el.timberFinish ?? '',
      el.latticePattern ?? '',
      el.plaqueText ?? '',
      el.label ?? '',
      el.rockeryType ?? '',
      el.coupletUpper ?? '',
      el.coupletLower ?? '',
      String(el.hasDougong ?? ''),
    ].join('|');
  }

  private mountElement(el: GardenElement, sig: string) {
    const group = buildGardenElementMesh(el);
    applyAtmosphereToElementGroup(group, this.atmosphere, {
      skipWetness: true,
      skipInteriorGlow: true,
    });
    setArchitectureRainWetness(group, this.currentWetness);
    setArchitectureInteriorGlow(group, this.currentInteriorGlow);
    this.setupMaterialForCsm(group);
    this.layerGroups[el.layer].add(group);
    this.elementEntries.set(el.id, {
      element: { ...el },
      signature: sig,
      group,
      partCurrentY: { foundation: 0, lattice: 0, timber: 0, roof: 0 },
    });
  }

  private unmountElement(id: string) {
    const entry = this.elementEntries.get(id);
    if (!entry) return;
    entry.group.parent?.remove(entry.group);
    this.releaseMaterialFromCsm(entry.group);
    disposeElementGroup(entry.group);
    this.elementEntries.delete(id);
  }

  // ==========================================================================
  // Quality Tiers, Cross-Element Layer Batching & Shadow Caching Helpers
  // ==========================================================================

  private getTargetPixelRatio(): number {
    if (this.previewMode) return 1;
    const raw = window.devicePixelRatio || 1;
    return this.highQuality ? Math.min(raw, 2) : Math.min(raw, 1.5);
  }

  private getTargetCsmConfig(): { cascades: number; shadowMapSize: number } {
    if (this.previewMode) return { cascades: 1, shadowMapSize: 1024 };
    if (this.highQuality) return { cascades: 3, shadowMapSize: 2048 };
    return { cascades: 2, shadowMapSize: 1536 };
  }

  private getTargetReflectorSize(): number {
    if (this.previewMode) return 0;
    return this.highQuality ? 1024 : 768;
  }

  private markShadowsDirty() {
    this.shadowsDirty = true;
    this.ssaoDirty = true;
  }

  private getUnbatchedSelectedId(): string | null {
    // Keep the currently selected element unbatched in Deconstruct mode so 4-part building dissection
    // animates smoothly at 60fps without triggering mid-slider re-batches.
    if (!this.deconstruct.enabled) return null;
    return this.getActiveSelectedElementId();
  }

  private getBatchMaterialKey(m: THREE.MeshStandardMaterial): string {
    const qRough = (Math.round(m.roughness * 20) / 20).toFixed(2);
    const qMetal = (Math.round(m.metalness * 20) / 20).toFixed(2);
    const qAlpha = (Math.round(m.alphaTest * 20) / 20).toFixed(2);
    return [
      m.color.getHexString(),
      m.emissive.getHexString(),
      m.emissiveIntensity.toFixed(2),
      qRough,
      qMetal,
      m.opacity.toFixed(2),
      m.transparent ? 'T' : 'O',
      qAlpha,
      m.side,
      m.vertexColors ? 'V' : 'N',
      m.flatShading ? 'F' : 'S',
      m.map ? m.map.uuid : '',
      m.normalMap ? m.normalMap.uuid : '',
      m.roughnessMap ? m.roughnessMap.uuid : '',
      m.bumpMap ? m.bumpMap.uuid : '',
      m.alphaMap ? m.alphaMap.uuid : '',
      m.normalScale ? `${m.normalScale.x.toFixed(2)},${m.normalScale.y.toFixed(2)}` : '',
      m.userData.nightGlow ? 'NG' : '',
      m.userData.windowGlow ? 'WG' : '',
      m.userData.interiorGlow ? 'IG' : '',
      m.userData.interiorScroll ? 'IS' : '',
      m.userData.wettable ? `W${m.userData.wetRoughness ?? ''}_${m.userData.wetDarken ?? ''}` : '',
      m.userData.alwaysTransparent ? 'AT' : '',
    ].join('|');
  }

  private clearLayerBatches(skipGpuDispose = false) {
    for (const layer of LAYER_ORDER) {
      const batchGroup = this.layerBatchGroups[layer];
      batchGroup.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const mesh = obj as THREE.Mesh;
        if (skipGpuDispose) {
          this.stripDisposeListener(mesh.geometry);
        } else {
          mesh.geometry.dispose();
        }
        // NOTE: mesh.material is borrowed from elementEntries; NEVER dispose it here!
      });
      batchGroup.clear();
    }

    for (const rec of this.batchedSourceMeshes) {
      rec.mesh.visible = rec.origVisible;
      delete rec.mesh.userData._batchedHidden;
    }
    this.batchedSourceMeshes = [];
    this.batchingActive = false;
    this.batchConfigKey = '';
  }

  private syncLayerBatching(forceRebuild: boolean) {
    const shouldBatch =
      !this.contextLost &&
      !this.disposed &&
      this.studioCfg.interactiveMode !== 'studio' &&
      this.elementEntries.size > 0;

    if (!shouldBatch) {
      if (this.batchingActive) {
        this.clearLayerBatches(this.contextLost);
      }
      return;
    }

    const activeHidden = this.deconstruct.enabled
      ? [...this.deconstruct.hiddenElementIds].sort().join(',')
      : '';
    const excludedId = this.getUnbatchedSelectedId() ?? '';
    const nextKey = `${excludedId}#${activeHidden}`;

    if (!forceRebuild && this.batchingActive && this.batchConfigKey === nextKey) {
      return;
    }

    this.rebuildLayerBatches(excludedId, activeHidden ? new Set(this.deconstruct.hiddenElementIds) : null);
    this.batchConfigKey = nextKey;
  }

  private rebuildLayerBatches(excludedId: string, hiddenSet: Set<string> | null) {
    this.clearLayerBatches(this.contextLost);
    this.elementLayerBounds.clear();

    interface BatchBucket {
      layer: ArchitecturalLayer;
      material: THREE.MeshStandardMaterial;
      castShadow: boolean;
      receiveShadow: boolean;
      winterSnow: boolean;
      skipReflect: boolean;
      skipSsao: boolean;
      foliageRole: string;
      needsUv: boolean;
      needsColor: boolean;
      geometries: THREE.BufferGeometry[];
      sources: Array<{ mesh: THREE.Mesh; origVisible: boolean }>;
    }

    // Ensure non-selected elements have no stale 4-part building dissection Y-offsets before baking
    for (const [id, entry] of this.elementEntries.entries()) {
      if (id === excludedId) continue;
      const py = entry.partCurrentY;
      if (py.foundation !== 0 || py.lattice !== 0 || py.timber !== 0 || py.roof !== 0) {
        py.foundation = 0;
        py.lattice = 0;
        py.timber = 0;
        py.roof = 0;
        for (const child of entry.group.children) {
          if (child.userData.structuralPart) {
            child.position.y = 0;
          }
        }
      }
    }

    const buckets = new Map<string, BatchBucket>();
    const layerInvMats: Record<ArchitecturalLayer, THREE.Matrix4> = {
      terrain: new THREE.Matrix4(),
      rockery: new THREE.Matrix4(),
      walls: new THREE.Matrix4(),
      corridors: new THREE.Matrix4(),
      buildings: new THREE.Matrix4(),
      flora: new THREE.Matrix4(),
    };
    for (const layer of LAYER_ORDER) {
      this.layerGroups[layer].updateMatrixWorld(true);
      layerInvMats[layer].copy(this.layerGroups[layer].matrixWorld).invert();
    }

    const relMat = new THREE.Matrix4();
    const tmpBox = new THREE.Box3();

    // Pre-collect water cell centers once so far rear-courtyard elements (>10m from water)
    // can skip the planar pond reflection pass while all waterfront & hero buildings reflect crisply.
    const waterPts: Array<[number, number]> = [];
    if (this.blueprint) {
      const bp = this.blueprint;
      for (let r = 0; r < bp.gridSize; r++) {
        for (let c = 0; c < bp.gridSize; c++) {
          if (bp.terrain[r]?.[c] === 'water') {
            const p = gridToWorld(r, c, bp.gridSize, bp.cellSize);
            waterPts.push([p.x, p.z]);
          }
        }
      }
    }
    const isNearWater = (wx: number, wz: number, maxDist: number): boolean => {
      if (waterPts.length === 0) return false;
      const maxSq = maxDist * maxDist;
      for (let i = 0; i < waterPts.length; i++) {
        const dx = waterPts[i][0] - wx;
        const dz = waterPts[i][1] - wz;
        if (dx * dx + dz * dz <= maxSq) return true;
      }
      return false;
    };

    for (const [id, entry] of this.elementEntries.entries()) {
      const layer = entry.element.layer;
      const layerInv = layerInvMats[layer];
      const elBounds = new THREE.Box3();
      const skipElementBatch = id === excludedId || (hiddenSet !== null && hiddenSet.has(id));
      const isTinyOrnament =
        entry.element.kind === 'lantern_stone' ||
        entry.element.kind === 'stone_table' ||
        entry.element.kind === 'stepping_stones';
      const isMicroDetail =
        isTinyOrnament ||
        entry.element.kind === 'rock_scatter' ||
        entry.element.kind === 'lotus_pond';
      const isHeroWaterfront =
        layer === 'buildings' ||
        entry.element.kind === 'bridge_arch' ||
        entry.element.kind === 'bridge_zigzag' ||
        entry.element.kind === 'corridor_water';
      const elNearWater = isHeroWaterfront
        ? isNearWater(entry.element.x, entry.element.z, 7.5)
        : isNearWater(entry.element.x, entry.element.z, 3.5);

      const walk = (
        obj: THREE.Object3D,
        ancestorAnimated: boolean,
        ancestorFoliageRole: string,
        ancestorWinterSnow: boolean,
        ancestorPart: string,
      ) => {
        const isAnimated =
          ancestorAnimated ||
          Boolean(obj.userData.koiSwim) ||
          (!this.previewMode && Boolean(obj.userData.windSway));
        const curFoliageRole =
          (obj.userData.foliageRole as string | undefined) || ancestorFoliageRole;
        const curWinterSnow = ancestorWinterSnow || Boolean(obj.userData.winterSnow);
        const curPart = (obj.userData.structuralPart as string | undefined) || ancestorPart;

        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          const rawGeo = mesh.geometry;
          if (rawGeo && rawGeo.attributes.position) {
            relMat.multiplyMatrices(layerInv, mesh.matrixWorld);
            if (!rawGeo.boundingBox) rawGeo.computeBoundingBox();
            if (rawGeo.boundingBox) {
              tmpBox.copy(rawGeo.boundingBox).applyMatrix4(relMat);
              elBounds.union(tmpBox);
            }

            const isSignboard = Boolean(mesh.userData.isSignboard);
            const mat = mesh.material;
            const isSingleStdMat =
              !Array.isArray(mat) && mat instanceof THREE.MeshStandardMaterial;

            if (
              !skipElementBatch &&
              !isAnimated &&
              !isSignboard &&
              isSingleStdMat &&
              relMat.determinant() > 0
            ) {
              const stdMat = mat as THREE.MeshStandardMaterial;
              const winterSnow = curWinterSnow;
              const foliageRole = curFoliageRole;
              const isInteriorOrTrim =
                curPart === 'lattice' ||
                Boolean(stdMat.userData.interiorGlow) ||
                Boolean(stdMat.userData.interiorScroll);
              const skipReflect =
                !this.previewMode &&
                (isMicroDetail || isInteriorOrTrim || curPart === 'foundation' || !elNearWater);
              // Skip roof tile ribs/rafters in half-res SSAO (sky-facing curved roofs have CSM shadows
              // & normal maps; contact AO belongs on foundations, walls, timber columns, corridors & ground!)
              const skipSsao =
                !this.previewMode && (isMicroDetail || isInteriorOrTrim || curPart === 'roof');
              // Note: alpha-tested foliage canopies already skip shadows; skipping bare twig/stem stems
              // & ground foundations/interior trim keeps single-cascade CSM bakes fast & artifact-free.
              const castShadow =
                layer !== 'flora' &&
                !isMicroDetail &&
                !isInteriorOrTrim &&
                curPart !== 'foundation' &&
                !winterSnow &&
                !stdMat.transparent &&
                stdMat.alphaTest === 0 &&
                mesh.castShadow;
              const receiveShadow = mesh.receiveShadow;

              const bKey = `${layer}#${castShadow ? 1 : 0}${receiveShadow ? 1 : 0}#${winterSnow ? 1 : 0}#${skipReflect ? 1 : 0}${skipSsao ? 1 : 0}#${foliageRole}#${this.getBatchMaterialKey(stdMat)}`;
              let bucket = buckets.get(bKey);
              if (!bucket) {
                bucket = {
                  layer,
                  material: stdMat,
                  castShadow,
                  receiveShadow,
                  winterSnow,
                  skipReflect,
                  skipSsao,
                  foliageRole,
                  needsUv: Boolean(
                    rawGeo.hasAttribute('uv') ||
                      stdMat.map ||
                      stdMat.normalMap ||
                      stdMat.roughnessMap ||
                      stdMat.bumpMap ||
                      stdMat.alphaMap,
                  ),
                  needsColor: Boolean(stdMat.vertexColors),
                  geometries: [],
                  sources: [],
                };
                buckets.set(bKey, bucket);
              } else if (!bucket.needsUv && rawGeo.hasAttribute('uv')) {
                bucket.needsUv = true;
              }

              const cloned = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
              cloned.applyMatrix4(relMat);
              if (!cloned.hasAttribute('normal')) cloned.computeVertexNormals();
              bucket.geometries.push(cloned);
              bucket.sources.push({ mesh, origVisible: mesh.visible });
            }
          }
        }

        for (const ch of obj.children) {
          walk(ch, isAnimated, curFoliageRole, curWinterSnow, curPart);
        }
      };

      walk(entry.group, false, '', false, '');
      if (!elBounds.isEmpty()) {
        this.elementLayerBounds.set(id, elBounds);
      }
    }

    for (const bucket of buckets.values()) {
      if (bucket.geometries.length === 0) continue;

      for (const g of bucket.geometries) {
        const count = g.attributes.position.count;
        if (bucket.needsUv && !g.hasAttribute('uv')) {
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
        }
        if (bucket.needsColor && !g.hasAttribute('color')) {
          const cols = new Float32Array(count * 3);
          cols.fill(1);
          g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        }
        for (const attr of Object.keys(g.attributes)) {
          if (
            attr !== 'position' &&
            attr !== 'normal' &&
            !(bucket.needsUv && attr === 'uv') &&
            !(bucket.needsColor && attr === 'color')
          ) {
            g.deleteAttribute(attr);
          }
        }
      }

      const merged = mergeGeometries(bucket.geometries, false);
      for (const g of bucket.geometries) g.dispose();
      if (!merged) continue;

      for (const rec of bucket.sources) {
        this.batchedSourceMeshes.push(rec);
        rec.mesh.userData._batchedHidden = true;
        rec.mesh.visible = false;
      }

      merged.computeBoundingBox();
      merged.computeBoundingSphere();

      const batchMesh = new THREE.Mesh(merged, bucket.material);
      batchMesh.castShadow = bucket.castShadow;
      batchMesh.receiveShadow = bucket.receiveShadow;
      if (bucket.winterSnow) {
        batchMesh.userData.winterSnow = true;
        batchMesh.visible = this.atmosphere.weather === 'snow';
      }
      if (bucket.skipReflect) {
        batchMesh.userData.skipReflect = true;
      }
      if (bucket.skipSsao) {
        batchMesh.userData.skipSsao = true;
      }
      if (bucket.foliageRole) {
        batchMesh.userData.foliageRole = bucket.foliageRole;
      }
      this.layerBatchGroups[bucket.layer].add(batchMesh);
    }

    for (const layer of LAYER_ORDER) {
      applyAtmosphereToElementGroup(this.layerBatchGroups[layer], this.atmosphere, {
        skipWetness: true,
        skipInteriorGlow: true,
      });
      setArchitectureRainWetness(this.layerBatchGroups[layer], this.currentWetness);
      setArchitectureInteriorGlow(this.layerBatchGroups[layer], this.currentInteriorGlow);
    }

    this.batchingActive = true;
  }

  private rebuildCsmForQualityChange() {
    if (!this.csm) return;
    this.disposeCsm(this.contextLost);
    this.initCsm();
    if (this.blueprint) {
      this.updateShadowFrustum(this.blueprint);
    }
    this.setupMaterialForCsm(this.distantHillsGroup);
    this.setupMaterialForCsm(this.borrowedSceneryGroup);
    this.setupMaterialForCsm(this.backdropForestGroup);
    for (const layer of LAYER_ORDER) {
      this.setupMaterialForCsm(this.layerGroups[layer]);
    }
    if (this.ghostGroup) {
      this.setupMaterialForCsm(this.ghostGroup);
    }
    this.applyAtmosphereVisuals();
  }

  // ==========================================================================
  // Cascaded Shadow Maps (CSM), Shadow Frustum & Night Lantern Lights
  // ==========================================================================

  private initCsm() {
    if (this.csm) return;
    acquireCsmShaderChunks();
    const span = this.blueprint ? this.blueprint.gridSize * this.blueprint.cellSize : 42;
    const sunDir = this.skyUniforms.uSunDir.value.clone().normalize().negate();
    const { cascades, shadowMapSize } = this.getTargetCsmConfig();
    this.csm = new CSM({
      maxFar: Math.max(150, span * 2.8),
      cascades,
      mode: 'practical',
      parent: this.scene,
      shadowMapSize,
      lightNear: 1,
      lightFar: 500,
      lightMargin: 50,
      lightDirection: sunDir,
      camera: this.camera,
      lightIntensity: 1.55,
    });
    this.csm.fade = cascades > 1;
    for (const light of this.csm.lights) {
      light.shadow.bias = -0.00022;
      light.shadow.normalBias = 0.014;
      light.shadow.autoUpdate = false;
      light.shadow.needsUpdate = false;
    }
    this.pendingShadowCascades = [];
    this.savedCsmLightPos = this.csm.lights.map(() => new THREE.Vector3());
    this.savedCsmLightTarget = this.csm.lights.map(() => new THREE.Vector3());
    this.csm.updateFrustums();
    this.markShadowsDirty();
  }

  private disposeCsm(skipGpuDispose: boolean) {
    this.pendingShadowCascades = [];
    this.savedCsmLightPos = [];
    this.savedCsmLightTarget = [];
    if (!this.csm) return;
    if (!skipGpuDispose) {
      for (const light of this.csm.lights) {
        light.shadow.map?.dispose();
        light.shadow.map = null;
      }
    }
    this.csm.remove();
    this.csm.dispose();
    this.csm = null;
    releaseCsmShaderChunks();
  }

  private setupMaterialForCsm(root: THREE.Object3D) {
    const csm = this.csm;
    if (!csm) return;
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial && !csm.shaders.has(m)) {
          csm.setupMaterial(m);
          m.needsUpdate = true;
        }
      }
    });
  }

  private releaseMaterialFromCsm(root: THREE.Object3D) {
    const csm = this.csm;
    if (!csm) return;
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          csm.shaders.delete(m);
        }
      }
    });
  }

  private updateShadowFrustum(bp: GardenBlueprint) {
    if (!this.csm) return;
    const span = bp.gridSize * bp.cellSize;
    // Concentrate 3 CSM cascades cleanly across foreground bridges/pavilions + perimeter forest
    this.csm.maxFar = Math.min(185, Math.max(135, span * 2.8));
    this.csm.updateFrustums();
  }

  private updateNightLightAnchors(bp: GardenBlueprint) {
    const candidates: Array<{ x: number; y: number; z: number; priority: number }> = [];
    for (const el of bp.elements) {
      const baseY = el.yOffset ?? 0;
      if (el.kind === 'lantern_stone') {
        candidates.push({ x: el.x, y: baseY + 1.85, z: el.z, priority: 3 });
      } else if (
        el.kind === 'hall_main' ||
        el.kind === 'hall_mandarin' ||
        el.kind === 'waterside_lounge' ||
        el.kind === 'tower' ||
        el.kind === 'study'
      ) {
        candidates.push({ x: el.x, y: baseY + 3.4, z: el.z, priority: 2 });
      } else if (
        el.kind === 'pavilion_hex' ||
        el.kind === 'pavilion_square' ||
        el.kind === 'pavilion_fan' ||
        el.kind === 'pavilion_half' ||
        el.kind === 'stone_boat'
      ) {
        candidates.push({ x: el.x, y: baseY + 2.9, z: el.z, priority: 1 });
      }
    }

    candidates.sort((a, b) => b.priority - a.priority);

    const chosen: Array<[number, number, number]> = [];
    const minSepSq = 32; // ~5.6m minimum spacing for broad warm wash
    for (const c of candidates) {
      if (chosen.length >= this.nightLights.length) break;
      const tooClose = chosen.some(([cx, , cz]) => {
        const dx = cx - c.x;
        const dz = cz - c.z;
        return dx * dx + dz * dz < minSepSq;
      });
      if (!tooClose) {
        chosen.push([c.x, c.y, c.z]);
      }
    }

    const half = (bp.gridSize * bp.cellSize) / 2;
    const fallbacks: Array<[number, number, number]> = [
      [0, 3.6, half * 0.45],
      [-half * 0.45, 3.6, 0],
      [half * 0.45, 3.6, 0],
      [0, 3.6, -half * 0.45],
      [-half * 0.48, 3.6, -half * 0.48],
      [half * 0.48, 3.6, half * 0.48],
    ];
    let fbIdx = 0;
    while (chosen.length < this.nightLights.length && fbIdx < fallbacks.length) {
      chosen.push(fallbacks[fbIdx++]);
    }

    for (let i = 0; i < this.nightLights.length; i++) {
      const [nx, ny, nz] = chosen[i] ?? [0, 3.6, 0];
      this.nightLights[i].position.set(nx, ny, nz);
      this.waterUniforms.uNightLightPositions.value[i].set(nx, ny, nz);
    }
  }

  // ==========================================================================
  // Sculpted Terrain, Bump/Roughness Maps, Shoreline Coping & Water
  // ==========================================================================

  private getTerrainHeightAt(x: number, z: number): number {
    if (!this.blueprint) return 0;
    const bp = this.blueprint;
    const h = sampleTerrainElevation(bp.terrain, bp.gridSize, bp.cellSize, x, z);
    const { row, col } = worldToGrid(x, z, bp.gridSize, bp.cellSize);
    const cell = bp.terrain[row]?.[col];
    if (cell === 'water') {
      return this.isOnWaterWalkway(x, z) ? 0.14 : Math.max(0.05, h);
    }
    return h;
  }

  private createReflector(
    geo: THREE.PlaneGeometry,
    rtW: number,
    rtH: number,
  ): Reflector {
    const reflector = new Reflector(geo, {
      clipBias: 0.003,
      textureWidth: rtW,
      textureHeight: rtH,
      color: 0xffffff,
      multisample: 0,
    });
    const rt = reflector.getRenderTarget();
    rt.texture.minFilter = THREE.LinearFilter;
    rt.texture.magFilter = THREE.LinearFilter;
    rt.texture.generateMipmaps = false;
    reflector.position.set(0, -0.09, 0);
    reflector.rotation.x = -Math.PI / 2;
    reflector.updateMatrixWorld(true);
    this.reflectorInvWorld.copy(reflector.matrixWorld).invert();
    return reflector;
  }

  private disposeMeshTree(root: THREE.Object3D) {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if ((obj as THREE.InstancedMesh).isInstancedMesh) {
        (obj as THREE.InstancedMesh).dispose();
      }
      if (
        mesh.geometry &&
        !mesh.geometry.userData?.sharedGeometry &&
        !disposedGeos.has(mesh.geometry)
      ) {
        disposedGeos.add(mesh.geometry);
        mesh.geometry.dispose();
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && !m.userData?.sharedMaterial && !disposedMats.has(m)) {
          disposedMats.add(m);
          m.dispose();
        }
      }
    });
  }

  private disposeTerrainResources() {
    const terrainLayer = this.layerGroups.terrain;
    if (this.contextLost) {
      if (this.terrainMesh) {
        terrainLayer.remove(this.terrainMesh);
        this.terrainMesh = null;
      }
      this.shorelineGroup.clear();
      this.terrainTexture = null;
      this.terrainBumpTex = null;
      this.terrainRoughnessTex = null;
      this.shoreDepthTex = null;
      this.waterUniforms.tShoreDepth.value = null;
      if (this.waterMesh) {
        terrainLayer.remove(this.waterMesh);
        this.waterMesh = null;
      }
      return;
    }

    if (this.terrainMesh) {
      terrainLayer.remove(this.terrainMesh);
      this.releaseMaterialFromCsm(this.terrainMesh);
      this.disposeMeshTree(this.terrainMesh);
      this.terrainMesh = null;
    }
    this.releaseMaterialFromCsm(this.shorelineGroup);
    this.clearOverlayGroup(this.shorelineGroup);

    this.terrainTexture?.dispose();
    this.terrainTexture = null;
    this.terrainBumpTex?.dispose();
    this.terrainBumpTex = null;
    this.terrainRoughnessTex?.dispose();
    this.terrainRoughnessTex = null;
    this.shoreDepthTex?.dispose();
    this.shoreDepthTex = null;
    this.waterUniforms.tShoreDepth.value = null;

    if (this.waterMesh) {
      terrainLayer.remove(this.waterMesh);
      this.waterMesh.geometry.dispose();
      (this.waterMesh.material as THREE.Material).dispose();
      this.waterMesh = null;
    }
  }

  private rebuildTerrain(bp: GardenBlueprint) {
    const terrainLayer = this.layerGroups.terrain;
    this.disposeTerrainResources();
    if (this.contextLost) {
      this.terrainSignature = '';
      return;
    }

    const totalSpan = bp.gridSize * bp.cellSize;
    const half = totalSpan / 2;
    // 3x cell subdivision keeps courtyard paving & pond-curb quays razor-level while
    // isolating mound/water transitions strictly to non-paved cells (zero diagonal tile warp!)
    const segs = bp.gridSize * 2;
    const geo = new THREE.PlaneGeometry(totalSpan, totalSpan, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const gSize = bp.gridSize;
    const cellSz = bp.cellSize;
    const isPavedCell = (r: number, c: number): boolean => {
      const t = bp.terrain[r]?.[c];
      return t === 'paving' || t === 'path';
    };
    const getPavedTerraceY = (r: number, c: number): number => {
      const t = bp.terrain[r]?.[c];
      const base = t === 'path' ? 0.03 : 0.02;
      let moundNeighbors = 0;
      if (r > 0 && bp.terrain[r - 1][c] === 'mound') moundNeighbors++;
      if (r < gSize - 1 && bp.terrain[r + 1][c] === 'mound') moundNeighbors++;
      if (c > 0 && bp.terrain[r][c - 1] === 'mound') moundNeighbors++;
      if (c < gSize - 1 && bp.terrain[r][c + 1] === 'mound') moundNeighbors++;
      // Keep courtyard/lakeside paving strictly flat; gently step isolated hillside-enclosed paths
      if (moundNeighbors >= 3) {
        return base + (moundNeighbors === 4 ? 0.58 : 0.28);
      }
      return base;
    };

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const u = (x + half) / cellSz;
      const v = (z + half) / cellSz;
      const cRaw = Math.floor(u);
      const rRaw = Math.floor(v);
      const fx = u - cRaw;
      const fz = v - rRaw;

      const eps = 0.025;
      const cols = fx < eps ? [cRaw - 1, cRaw] : fx > 1 - eps ? [cRaw, cRaw + 1] : [cRaw];
      const rows = fz < eps ? [rRaw - 1, rRaw] : fz > 1 - eps ? [rRaw, rRaw + 1] : [rRaw];

      let pavedCount = 0;
      let pavedYSum = 0;
      let hasMound = false;
      for (const rr of rows) {
        const cr = Math.max(0, Math.min(gSize - 1, rr));
        for (const cc of cols) {
          const cl = Math.max(0, Math.min(gSize - 1, cc));
          const cellT = bp.terrain[cr]?.[cl];
          if (isPavedCell(cr, cl)) {
            pavedCount++;
            pavedYSum += getPavedTerraceY(cr, cl);
          } else if (cellT === 'mound') {
            hasMound = true;
          }
        }
      }

      let vy: number;
      if (pavedCount > 0) {
        const avgPavedY = pavedYSum / pavedCount;
        // Interior paving stays flat; mound edge gets a tiny 4cm curb bevel instead of a 40° tile tear
        vy = hasMound ? avgPavedY + 0.04 : avgPavedY;
      } else {
        vy = sampleTerrainElevation(bp.terrain, gSize, cellSz, x, z);
      }
      pos.setY(i, vy);
    }
    geo.computeVertexNormals();

    // 1. Compute smooth water-depth field for water shader & shoreline blending
    const subRes = bp.gridSize * 4;
    let depthField = new Float32Array(subRes * subRes);
    for (let sr = 0; sr < subRes; sr++) {
      const gr = Math.min(bp.gridSize - 1, Math.floor(sr / 4));
      for (let sc = 0; sc < subRes; sc++) {
        const gc = Math.min(bp.gridSize - 1, Math.floor(sc / 4));
        depthField[sr * subRes + sc] = bp.terrain[gr][gc] === 'water' ? 1.0 : 0.0;
      }
    }
    // 4-pass separable smoothing for natural shoreline depth gradient
    const tempField = new Float32Array(subRes * subRes);
    for (let pass = 0; pass < 4; pass++) {
      for (let r = 0; r < subRes; r++) {
        for (let c = 0; c < subRes; c++) {
          const l = depthField[r * subRes + Math.max(0, c - 1)];
          const m = depthField[r * subRes + c];
          const ri = depthField[r * subRes + Math.min(subRes - 1, c + 1)];
          tempField[r * subRes + c] = (l + m * 2 + ri) * 0.25;
        }
      }
      for (let r = 0; r < subRes; r++) {
        const u = Math.max(0, r - 1);
        const d = Math.min(subRes - 1, r + 1);
        for (let c = 0; c < subRes; c++) {
          depthField[r * subRes + c] =
            (tempField[u * subRes + c] + tempField[r * subRes + c] * 2 + tempField[d * subRes + c]) * 0.25;
        }
      }
    }

    const depthPixels = new Uint8Array(subRes * subRes * 4);
    for (let sr = 0; sr < subRes; sr++) {
      // Flip vertically so DataTexture flipY=false or flipY=true aligns with row=0 at z=-half
      const srcRow = subRes - 1 - sr;
      for (let sc = 0; sc < subRes; sc++) {
        const v = Math.round(Math.max(0, Math.min(1, depthField[srcRow * subRes + sc])) * 255);
        const idx = (sr * subRes + sc) * 4;
        depthPixels[idx] = v;
        depthPixels[idx + 1] = v;
        depthPixels[idx + 2] = v;
        depthPixels[idx + 3] = 255;
      }
    }
    const shoreTex = new THREE.DataTexture(depthPixels, subRes, subRes, THREE.RGBAFormat);
    shoreTex.minFilter = THREE.LinearFilter;
    shoreTex.magFilter = THREE.LinearFilter;
    shoreTex.wrapS = THREE.ClampToEdgeWrapping;
    shoreTex.wrapT = THREE.ClampToEdgeWrapping;
    shoreTex.needsUpdate = true;
    this.shoreDepthTex = shoreTex;
    this.waterUniforms.tShoreDepth.value = shoreTex;

    // 2. High-res photographic Jiangnan terrain diffuse + bump + roughness canvases
    const texSize = Math.min(2048, Math.max(1024, bp.gridSize * 40));
    const step = texSize / bp.gridSize;
    const hasSnow = this.atmosphere.weather === 'snow';
    const isAutumn = this.atmosphere.season === 'autumn';
    const isSpring = this.atmosphere.season === 'spring';
    const isWinter = this.atmosphere.season === 'winter';

    const diffuseCanvas = document.createElement('canvas');
    diffuseCanvas.width = texSize;
    diffuseCanvas.height = texSize;
    const ctx = diffuseCanvas.getContext('2d');

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = texSize;
    bumpCanvas.height = texSize;
    const bCtx = bumpCanvas.getContext('2d');

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = texSize;
    roughCanvas.height = texSize;
    const rCtx = roughCanvas.getContext('2d');

    if (ctx && bCtx && rCtx) {
      // Pass 1: Continuous per-pixel domain-warped FBM organic soil/moss/mound/waterbed
      // (Zero repeating grid circles or polka-dot artifacts!)
      const fbmRes = 512;
      const baseDiff = document.createElement('canvas');
      baseDiff.width = fbmRes;
      baseDiff.height = fbmRes;
      const bdCtx = baseDiff.getContext('2d');

      const baseBump = document.createElement('canvas');
      baseBump.width = fbmRes;
      baseBump.height = fbmRes;
      const bbCtx = baseBump.getContext('2d');

      const baseRough = document.createElement('canvas');
      baseRough.width = fbmRes;
      baseRough.height = fbmRes;
      const brCtx = baseRough.getContext('2d');

      if (bdCtx && bbCtx && brCtx) {
        const dImg = bdCtx.createImageData(fbmRes, fbmRes);
        const bImg = bbCtx.createImageData(fbmRes, fbmRes);
        const rImg = brCtx.createImageData(fbmRes, fbmRes);
        const dData = dImg.data;
        const bData = bImg.data;
        const rData = rImg.data;

        const gSize = bp.gridSize;
        const cellSz = bp.cellSize;

        // Desaturated photographic Jiangnan seasonal botanical greens (RGB)
        const mossDeep = isAutumn
          ? [86, 90, 56]
          : isWinter
            ? [76, 84, 62]
            : isSpring
              ? [68, 88, 54]
              : [58, 78, 49];
        const mossSun = isAutumn
          ? [122, 114, 72]
          : isWinter
            ? [106, 104, 79]
            : isSpring
              ? [102, 119, 77]
              : [88, 108, 69];
        const humus = [66, 61, 46];
        const groundLoam = isAutumn ? [174, 162, 138] : [182, 173, 152];
        const groundDark = isAutumn ? [146, 135, 114] : [154, 146, 128];
        const pondDeep = [15, 29, 24];
        const pondSilt = [30, 46, 39];

        // Pre-encode terrain grid into flat numeric codes for fast bilinear FBM sampling
        // 0=ground, 1=water, 2=moss, 3=mound (paving/path overlaid crisply in Pass 2)
        const cellCode = new Uint8Array(gSize * gSize);
        for (let r = 0; r < gSize; r++) {
          for (let c = 0; c < gSize; c++) {
            const t = bp.terrain[r][c];
            cellCode[r * gSize + c] =
              t === 'water' ? 1 : t === 'moss' ? 2 : t === 'mound' ? 3 : 0;
          }
        }

        for (let py = 0; py < fbmRes; py++) {
          const v = (py + 0.5) / fbmRes;
          const wz = (v - 0.5) * totalSpan;
          for (let px = 0; px < fbmRes; px++) {
            const u = (px + 0.5) / fbmRes;
            const wx = (u - 0.5) * totalSpan;

            // Multi-scale domain warp to organically meander grass/moss/soil transitions
            const warpX = (fbm2D(wx * 0.14 + 3.1, wz * 0.14 - 5.4, 2) - 0.5) * 1.45;
            const warpZ = (fbm2D(wx * 0.14 - 8.2, wz * 0.14 + 4.7, 2) - 0.5) * 1.45;
            const gu = Math.max(0, Math.min(gSize - 1.001, (wx + warpX + half) / cellSz - 0.5));
            const gv = Math.max(0, Math.min(gSize - 1.001, (wz + warpZ + half) / cellSz - 0.5));

            const c0 = Math.floor(gu);
            const r0 = Math.floor(gv);
            const c1 = Math.min(gSize - 1, c0 + 1);
            const r1 = Math.min(gSize - 1, r0 + 1);
            const tx = gu - c0;
            const tz = gv - r0;

            const k00 = cellCode[r0 * gSize + c0];
            const k10 = cellCode[r0 * gSize + c1];
            const k01 = cellCode[r1 * gSize + c0];
            const k11 = cellCode[r1 * gSize + c1];

            const w00 = (1 - tx) * (1 - tz);
            const w10 = tx * (1 - tz);
            const w01 = (1 - tx) * tz;
            const w11 = tx * tz;

            let waterW = 0;
            let mossW = 0;
            let moundW = 0;
            let groundW = 0;
            const addW = (k: number, w: number) => {
              if (k === 1) waterW += w;
              else if (k === 2) mossW += w;
              else if (k === 3) moundW += w;
              else groundW += w;
            };
            addW(k00, w00);
            addW(k10, w10);
            addW(k01, w01);
            addW(k11, w11);

            // Multi-scale continuous organic noise fields
            const macro = fbm2D(wx * 0.085 + 11.2, wz * 0.085 + 2.7, 3);
            const mid = fbm2D(wx * 0.34 - 4.5, wz * 0.34 + 9.1, 3);
            const fine = smoothNoise2D(wx * 1.75 + 19.3, wz * 1.75 - 7.4);

            // Organic mossy meadow color
            const grassMix = Math.max(0, Math.min(1, macro * 0.65 + mid * 0.35));
            let mR = mossDeep[0] + (mossSun[0] - mossDeep[0]) * grassMix;
            let mG = mossDeep[1] + (mossSun[1] - mossDeep[1]) * grassMix;
            let mB = mossDeep[2] + (mossSun[2] - mossDeep[2]) * grassMix;

            // Blend subtle rich damp humus earth patches into shaded/mound slopes
            const earthPatch = Math.max(0, Math.min(1, (0.38 - mid) * 2.1 + moundW * 0.24));
            mR = mR + (humus[0] - mR) * earthPatch * 0.52;
            mG = mG + (humus[1] - mG) * earthPatch * 0.52;
            mB = mB + (humus[2] - mB) * earthPatch * 0.52;

            // Subtle autumn fallen leaves on mossy ground
            if (isAutumn && fine > 0.74 && mid > 0.42) {
              const leafT = (fine - 0.74) / 0.26;
              mR = mR + (164 - mR) * leafT * 0.48;
              mG = mG + (96 - mG) * leafT * 0.48;
              mB = mB + (48 - mB) * leafT * 0.48;
            }

            // Ground courtyard loam
            const gMix = macro * 0.55 + fine * 0.45;
            const gR = groundDark[0] + (groundLoam[0] - groundDark[0]) * gMix;
            const gG = groundDark[1] + (groundLoam[1] - groundDark[1]) * gMix;
            const gB = groundDark[2] + (groundLoam[2] - groundDark[2]) * gMix;

            // Pond bed mineral silt & submerged pebbles
            const pMix = mid * 0.65 + fine * 0.35;
            const pR = pondDeep[0] + (pondSilt[0] - pondDeep[0]) * pMix;
            const pG = pondDeep[1] + (pondSilt[1] - pondDeep[1]) * pMix;
            const pB = pondDeep[2] + (pondSilt[2] - pondDeep[2]) * pMix;

            const vegW = mossW + moundW;
            const landW = Math.max(0.0001, vegW + groundW);
            let rCol = (mR * vegW + gR * groundW) / landW;
            let gCol = (mG * vegW + gG * groundW) / landW;
            let bCol = (mB * vegW + gB * groundW) / landW;

            // Micro blade/soil contrast
            const grain = (fine - 0.5) * 16;
            rCol += grain;
            gCol += grain;
            bCol += grain * 0.8;

            // Capillary damp shoreline darkening around water margins
            const shoreDamp =
              waterW > 0.03 && waterW < 0.72
                ? Math.sin(Math.min(1, waterW / 0.72) * Math.PI) * 0.34
                : 0;
            rCol *= 1 - shoreDamp;
            gCol *= 1 - shoreDamp * 0.92;
            bCol *= 1 - shoreDamp * 0.84;

            // Blend into deep water bed
            const wBlend = Math.max(0, Math.min(1, (waterW - 0.32) * 2.4));
            rCol = rCol + (pR - rCol) * wBlend;
            gCol = gCol + (pG - gCol) * wBlend;
            bCol = bCol + (pB - bCol) * wBlend;

            let bumpVal = 124 + (mid - 0.5) * 46 + (fine - 0.5) * 34;
            let roughVal =
              wBlend > 0.5
                ? 86
                : Math.round(218 - shoreDamp * 95 + (fine - 0.5) * 24 - groundW * 12);

            // Continuous wind-swept FBM snow drifts ONLY when weather === 'snow'
            if (hasSnow && wBlend < 0.55) {
              const snowField = fbm2D(wx * 0.16 + 5.7, wz * 0.16 - 3.3, 3);
              const snowCov = Math.max(0, Math.min(1, (0.76 + (snowField - 0.5) * 0.55) * (1 - wBlend * 1.4)));
              const sR = 236 + (snowField - 0.5) * 18;
              const sG = 241 + (snowField - 0.5) * 14;
              const sB = 247 + (snowField - 0.5) * 10;
              rCol = rCol + (sR - rCol) * snowCov;
              gCol = gCol + (sG - gCol) * snowCov;
              bCol = bCol + (sB - bCol) * snowCov;
              bumpVal = bumpVal + (192 - bumpVal) * snowCov * 0.65;
              roughVal = roughVal + (226 - roughVal) * snowCov;
            }

            const idx = (py * fbmRes + px) * 4;
            dData[idx] = Math.max(0, Math.min(255, Math.round(rCol)));
            dData[idx + 1] = Math.max(0, Math.min(255, Math.round(gCol)));
            dData[idx + 2] = Math.max(0, Math.min(255, Math.round(bCol)));
            dData[idx + 3] = 255;

            const bv = Math.max(0, Math.min(255, Math.round(bumpVal)));
            bData[idx] = bv;
            bData[idx + 1] = bv;
            bData[idx + 2] = bv;
            bData[idx + 3] = 255;

            const rv = Math.max(40, Math.min(250, Math.round(roughVal)));
            rData[idx] = rv;
            rData[idx + 1] = rv;
            rData[idx + 2] = rv;
            rData[idx + 3] = 255;
          }
        }

        bdCtx.putImageData(dImg, 0, 0);
        bbCtx.putImageData(bImg, 0, 0);
        brCtx.putImageData(rImg, 0, 0);

        ctx.imageSmoothingEnabled = true;
        bCtx.imageSmoothingEnabled = true;
        rCtx.imageSmoothingEnabled = true;
        ctx.drawImage(baseDiff, 0, 0, texSize, texSize);
        bCtx.drawImage(baseBump, 0, 0, texSize, texSize);
        rCtx.drawImage(baseRough, 0, 0, texSize, texSize);
      }

      // Pass 2: Crisp traditional Suzhou stone paving (花街铺地) & damp weathered Qing-stone paths (青石板路)
      for (let r = 0; r < bp.gridSize; r++) {
        for (let c = 0; c < bp.gridSize; c++) {
          const cell = bp.terrain[r][c];
          const px = c * step;
          const py = r * step;

          if (cell === 'paving') {
            const tone = Math.round((hash2(c * 3, r * 5) - 0.5) * 14);
            // Warm weathered Xuan-mortar bed
            ctx.fillStyle = `rgb(${168 + tone}, ${161 + tone}, ${147 + tone})`;
            ctx.fillRect(px - 0.5, py - 0.5, step + 1, step + 1);

            // Traditional dark grey clay tile strips (青瓦立嵌花街边界)
            ctx.strokeStyle = 'rgba(62, 62, 58, 0.52)';
            ctx.lineWidth = Math.max(1.4, step * 0.048);
            ctx.strokeRect(px + step * 0.05, py + step * 0.05, step * 0.9, step * 0.9);

            // Alternating classic Suzhou Huajie motifs: diamond-begonia & ice-crack tile mosaic
            if ((r + c) % 2 === 0) {
              ctx.beginPath();
              ctx.moveTo(px + step * 0.5, py + step * 0.08);
              ctx.lineTo(px + step * 0.92, py + step * 0.5);
              ctx.lineTo(px + step * 0.5, py + step * 0.92);
              ctx.lineTo(px + step * 0.08, py + step * 0.5);
              ctx.closePath();
              ctx.fillStyle = `rgba(${150 + tone}, ${145 + tone}, ${135 + tone}, 0.58)`;
              ctx.fill();
              ctx.stroke();

              // Hand-set oval river pebbles (卵石拼花)
              const pebbles: Array<[number, number, number, string]> = [
                [0.5, 0.34, 0, '#78756e'],
                [0.66, 0.5, Math.PI / 2, '#91897c'],
                [0.5, 0.66, 0, '#6e6d68'],
                [0.34, 0.5, Math.PI / 2, '#8b8377'],
                [0.5, 0.5, 0.4, '#b8ae9c'],
              ];
              for (const [ox, oy, ang, col] of pebbles) {
                ctx.fillStyle = col;
                ctx.beginPath();
                ctx.ellipse(px + ox * step, py + oy * step, step * 0.075, step * 0.052, ang, 0, Math.PI * 2);
                ctx.fill();
              }
            } else {
              // Subtle ice-crack stone-and-pebble paving (冰裂纹花街)
              ctx.beginPath();
              ctx.moveTo(px + step * 0.05, py + step * 0.38);
              ctx.lineTo(px + step * 0.48, py + step * 0.54);
              ctx.lineTo(px + step * 0.95, py + step * 0.28);
              ctx.moveTo(px + step * 0.48, py + step * 0.54);
              ctx.lineTo(px + step * 0.62, py + step * 0.95);
              ctx.moveTo(px + step * 0.48, py + step * 0.54);
              ctx.lineTo(px + step * 0.24, py + step * 0.95);
              ctx.stroke();

              // Scattered fine pebbles tucked into mortar pockets
              for (let p = 0; p < 6; p++) {
                const ox = 0.16 + hash2(c * 13 + p, r * 17) * 0.68;
                const oy = 0.16 + hash2(r * 19, c * 11 + p) * 0.68;
                ctx.fillStyle = p % 2 === 0 ? 'rgba(104, 100, 92, 0.52)' : 'rgba(134, 128, 118, 0.46)';
                ctx.beginPath();
                ctx.ellipse(px + ox * step, py + oy * step, step * 0.055, step * 0.038, p * 0.8, 0, Math.PI * 2);
                ctx.fill();
              }
            }

            // Subtle mossy weathering along paving joints
            ctx.fillStyle = 'rgba(66, 86, 54, 0.2)';
            ctx.fillRect(px + step * 0.04, py + step * 0.04, step * 0.92, step * 0.06);

            bCtx.fillStyle = '#c0c0c0';
            bCtx.fillRect(px, py, step, step);
            bCtx.strokeStyle = '#383838';
            bCtx.lineWidth = Math.max(1.6, step * 0.058);
            bCtx.strokeRect(px + step * 0.05, py + step * 0.05, step * 0.9, step * 0.9);

            // Worn satin pebble/paving centers (~0.66) vs matte clay tile mortar joints (~0.91)
            rCtx.fillStyle = '#a8a8a8';
            rCtx.fillRect(px, py, step, step);
            rCtx.strokeStyle = '#e8e8e8';
            rCtx.lineWidth = Math.max(1.6, step * 0.06);
            rCtx.strokeRect(px + step * 0.05, py + step * 0.05, step * 0.9, step * 0.9);

            if (hasSnow) {
              const sA = 0.36 + hash2(c * 7, r * 9) * 0.22;
              ctx.fillStyle = `rgba(238, 244, 250, ${sA})`;
              ctx.fillRect(px, py, step, step);
            }
          } else if (cell === 'path') {
            // Damp weathered Jinshan Qing-stone flagstones (青石板路) with mossy stone crevices
            ctx.fillStyle = '#4e5a54';
            ctx.fillRect(px - 0.5, py - 0.5, step + 1, step + 1);

            const slabs: Array<[number, number, number, number]> =
              (r + c) % 2 === 0
                ? [
                    [0.04, 0.04, 0.56, 0.43],
                    [0.64, 0.04, 0.32, 0.43],
                    [0.04, 0.51, 0.36, 0.44],
                    [0.44, 0.51, 0.52, 0.44],
                  ]
                : [
                    [0.04, 0.04, 0.44, 0.44],
                    [0.52, 0.04, 0.44, 0.44],
                    [0.04, 0.52, 0.6, 0.43],
                    [0.68, 0.52, 0.28, 0.43],
                  ];

            slabs.forEach(([sx, sy, sw, sh], idx) => {
              const j = Math.round((hash2(c * 11 + idx, r * 7) - 0.5) * 18);
              ctx.fillStyle = `rgb(${120 + j}, ${129 + j}, ${133 + j})`;
              ctx.fillRect(px + sx * step, py + sy * step, sw * step, sh * step);

              // Subtle worn sheen / stone patina inside each flagstone
              ctx.fillStyle =
                idx % 2 === 0 ? 'rgba(205, 212, 214, 0.14)' : 'rgba(58, 66, 62, 0.15)';
              ctx.fillRect(
                px + (sx + 0.06) * step,
                py + (sy + 0.06) * step,
                Math.max(1, (sw - 0.12) * step),
                Math.max(1, (sh - 0.12) * step),
              );

              ctx.strokeStyle = 'rgba(44, 58, 44, 0.68)';
              ctx.lineWidth = Math.max(1.2, step * 0.046);
              ctx.strokeRect(px + sx * step, py + sy * step, sw * step, sh * step);

              // Subtle natural crevice moss/lichen fleck tucked into stone corners
              if (hash2(c * 23 + idx, r * 19) > 0.56) {
                ctx.fillStyle = 'rgba(68, 92, 54, 0.28)';
                ctx.fillRect(px + sx * step, py + sy * step, Math.max(1, sw * step * 0.26), Math.max(1, step * 0.05));
              }

              bCtx.fillStyle = '#c2c2c2';
              bCtx.fillRect(px + sx * step, py + sy * step, sw * step, sh * step);
              bCtx.strokeStyle = '#303030';
              bCtx.lineWidth = Math.max(1.4, step * 0.052);
              bCtx.strokeRect(px + sx * step, py + sy * step, sw * step, sh * step);

              // Worn foot-traffic flagstone centers (smoother satin ~0.64-0.69) vs matte mortar seams (~0.92)
              const rTone = 160 + ((c * 7 + r * 5 + idx * 13) % 20);
              rCtx.fillStyle = `rgb(${rTone}, ${rTone}, ${rTone})`;
              rCtx.fillRect(px + sx * step, py + sy * step, sw * step, sh * step);
              rCtx.strokeStyle = '#eaeaea';
              rCtx.lineWidth = Math.max(1.4, step * 0.052);
              rCtx.strokeRect(px + sx * step, py + sy * step, sw * step, sh * step);
            });

            if (hasSnow) {
              const sA = 0.28 + hash2(c * 5, r * 11) * 0.2;
              ctx.fillStyle = `rgba(236, 242, 248, ${sA})`;
              ctx.fillRect(px, py, step, step);
            }
          }
        }
      }
    }

    const tex = new THREE.CanvasTexture(diffuseCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.terrainTexture = tex;

    const bumpTex = new THREE.CanvasTexture(bumpCanvas);
    bumpTex.colorSpace = THREE.NoColorSpace;
    bumpTex.anisotropy = 4;
    this.terrainBumpTex = bumpTex;

    const roughTex = new THREE.CanvasTexture(roughCanvas);
    roughTex.colorSpace = THREE.NoColorSpace;
    roughTex.anisotropy = 4;
    this.terrainRoughnessTex = roughTex;

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      bumpMap: bumpTex,
      bumpScale: 0.052,
      roughnessMap: roughTex,
      roughness: this.currentWetness <= 0.0001 ? 0.9 : 0.9 + (0.36 - 0.9) * this.currentWetness,
      color: new THREE.Color(0xffffff).multiplyScalar(1 - 0.12 * this.currentWetness),
      metalness: 0.02,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'garden_terrain_surface';
    terrainLayer.add(mesh);
    this.terrainMesh = mesh;

    // 3. 3D Granite Shoreline Curb Stones along water/land borders (青石驳岸)
    this.buildShorelineCoping(bp, hasSnow);

    // 4. Animated Shimmering Water Plane with Offscreen Planar Reflection
    const waterGeo = new THREE.PlaneGeometry(totalSpan - 0.15, totalSpan - 0.15, 36, 36);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      uniforms: this.waterUniforms,
      transparent: true,
      depthWrite: false,
    });
    const wMesh = new THREE.Mesh(waterGeo, waterMat);
    wMesh.position.y = -0.09;
    wMesh.name = 'garden_water_surface';
    terrainLayer.add(wMesh);
    this.waterMesh = wMesh;

    // 5. Architectural plinth border around the garden plot (shared geometries/material for clean disposal)
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x3b3833, roughness: 0.85 });
    const rimH = 0.8;
    const rimThickness = 0.35;
    const nsGeo = new THREE.BoxGeometry(totalSpan + rimThickness * 2, rimH, rimThickness);
    const ewGeo = new THREE.BoxGeometry(rimThickness, rimH, totalSpan);
    const rimGroup = new THREE.Group();
    rimGroup.name = 'garden_plinth_rim';

    const northRim = new THREE.Mesh(nsGeo, rimMat);
    northRim.position.set(0, -rimH / 2 - 0.02, -half - rimThickness / 2);
    const southRim = new THREE.Mesh(nsGeo, rimMat);
    southRim.position.set(0, -rimH / 2 - 0.02, half + rimThickness / 2);
    const westRim = new THREE.Mesh(ewGeo, rimMat);
    westRim.position.set(-half - rimThickness / 2, -rimH / 2 - 0.02, 0);
    const eastRim = new THREE.Mesh(ewGeo, rimMat);
    eastRim.position.set(half + rimThickness / 2, -rimH / 2 - 0.02, 0);

    rimGroup.add(northRim, southRim, westRim, eastRim);
    mesh.add(rimGroup);

    // 6. Flush outer ground apron tucked cleanly beneath perimeter walls (zero pond clip, zero light leak)
    this.ensureOuterGroundApron(bp);

    this.setupMaterialForCsm(mesh);
    this.setupMaterialForCsm(this.shorelineGroup);
  }

  private ensureGroundcoverPack(): ReturnType<typeof createShorelineGroundcoverPack> {
    if (!this.groundcoverPack) {
      const pack = createShorelineGroundcoverPack();
      pack.reedMaterial.userData.sharedMaterial = true;
      pack.fernMaterial.userData.sharedMaterial = true;
      pack.shrubMaterial.userData.sharedMaterial = true;
      this.groundcoverPack = pack;
    }
    return this.groundcoverPack;
  }

  private buildShorelineCoping(bp: GardenBlueprint, hasSnow: boolean) {
    interface CopingTransform {
      x: number;
      y: number;
      z: number;
      rx: number;
      ry: number;
      rz: number;
      sx: number;
      sy: number;
      sz: number;
    }

    const blocks: CopingTransform[] = [];
    const boulderBuckets: CopingTransform[][] = Array.from({ length: 6 }, () => []);
    const reeds: CopingTransform[] = [];
    const ferns: CopingTransform[] = [];
    const shrubs: CopingTransform[] = [];

    const cell = bp.cellSize;
    const isRain = this.atmosphere.weather === 'rain';

    // 1. Walk pond/land boundary cells for dressed granite curbs, volumetric boulders & pondside reeds
    for (let r = 0; r < bp.gridSize; r++) {
      for (let c = 0; c < bp.gridSize; c++) {
        const cur = bp.terrain[r][c];
        if (cur === 'water') continue;
        const center = gridToWorld(r, c, bp.gridSize, cell);
        const dirs: Array<{ dr: number; dc: number; ry: number }> = [
          { dr: -1, dc: 0, ry: 0 },
          { dr: 1, dc: 0, ry: 0 },
          { dr: 0, dc: -1, ry: Math.PI / 2 },
          { dr: 0, dc: 1, ry: Math.PI / 2 },
        ];

        for (const d of dirs) {
          const nr = r + d.dr;
          const nc = c + d.dc;
          if (nr < 0 || nr >= bp.gridSize || nc < 0 || nc >= bp.gridSize) continue;
          if (bp.terrain[nr][nc] !== 'water') continue;

          const edgeX = center.x + d.dc * (cell * 0.45);
          const edgeZ = center.z + d.dr * (cell * 0.45);
          const h0 = hash2(r * 13 + d.dr * 3, c * 17 + d.dc * 5);
          const jitter = (h0 - 0.5) * 0.08;

          if (cur === 'paving' || cur === 'path') {
            // Dressed Jinshan Qing-stone embankment slabs (青石条石驳岸)
            blocks.push({
              x: edgeX,
              y: -0.02,
              z: edgeZ,
              rx: 0,
              ry: d.ry + jitter * 0.4,
              rz: 0,
              sx: cell * 0.94,
              sy: 0.24,
              sz: 0.28,
            });
          } else {
            // Organic lakeside volumetric stone revetment (湖石自然驳岸 — varied clusters & open reedy banks!)
            const h1 = hash2(r * 29 + d.dc * 7, c * 31 + d.dr * 11);
            const h2 = hash2(r * 41 - d.dr, c * 43 + d.dc);

            // Leave ~22% of natural grassy edges soft/un-bouldered so reeds wade straight into water
            if (h0 > 0.22) {
              const tang = (h1 - 0.5) * cell * 0.42;
              const normShift = (h2 - 0.42) * 0.26;
              const bx = edgeX + (d.dc === 0 ? tang : d.dc * normShift);
              const bz = edgeZ + (d.dr === 0 ? tang : d.dr * normShift);
              const sc = 0.44 + h1 * 0.36;
              const variantIdx = Math.floor(hash2(bx * 3.1, bz * 4.7) * 6) % 6;
              boulderBuckets[variantIdx].push({
                x: bx,
                y: -0.1 + (sc - 0.55) * 0.14,
                z: bz,
                rx: (h0 - 0.5) * 0.26,
                ry: h2 * Math.PI * 2,
                rz: (h1 - 0.5) * 0.24,
                sx: sc * (0.95 + h0 * 0.45),
                sy: sc * (0.58 + h2 * 0.34),
                sz: sc * (0.82 + h1 * 0.42),
              });

              // Secondary half-submerged flank rock nestled beside larger bank stone
              if (h1 > 0.46) {
                const subTang = tang + (h2 > 0.5 ? 1 : -1) * (0.34 + h0 * 0.26);
                const sx2 = edgeX + (d.dc === 0 ? subTang : d.dc * 0.24);
                const sz2 = edgeZ + (d.dr === 0 ? subTang : d.dr * 0.24);
                const sc2 = 0.28 + h2 * 0.24;
                const v2 = (variantIdx + 2) % 6;
                boulderBuckets[v2].push({
                  x: sx2,
                  y: -0.14 + (sc2 - 0.35) * 0.1,
                  z: sz2,
                  rx: (h2 - 0.5) * 0.3,
                  ry: h0 * Math.PI * 2,
                  rz: (h0 - 0.5) * 0.28,
                  sx: sc2 * 1.12,
                  sy: sc2 * 0.52,
                  sz: sc2 * 0.92,
                });
              }
            }

            // Pondside sweet-flag & reed tussocks (菖蒲/芦苇) growing naturally along water banks!
            if (h2 > 0.44 && reeds.length < 160) {
              const clumpCount = h1 > 0.72 ? 2 : 1;
              for (let k = 0; k < clumpCount; k++) {
                const rt = (hash2(r * 19 + k * 7, c * 23) - 0.5) * cell * 0.76;
                const rn = 0.12 + hash2(c * 11 + k, r * 37) * 0.22;
                const rxPos = edgeX + (d.dc === 0 ? rt : d.dc * rn);
                const rzPos = edgeZ + (d.dr === 0 ? rt : d.dr * rn);
                const rScale = 0.68 + hash2(rxPos * 5.3, rzPos * 6.1) * 0.52;
                reeds.push({
                  x: rxPos,
                  y: -0.1,
                  z: rzPos,
                  rx: (h0 - 0.5) * 0.12,
                  ry: hash2(rxPos, rzPos) * Math.PI * 2,
                  rz: (h1 - 0.5) * 0.12,
                  sx: rScale,
                  sy: rScale * (0.85 + h2 * 0.35),
                  sz: rScale,
                });
              }
            }
          }
        }

        // Occasional mossy mound woodland ferns & low groundcover shrubs
        if (cur === 'mound' && shrubs.length < 110) {
          const hm = hash2(r * 53 + 3, c * 59 + 7);
          if (hm > 0.78) {
            const jx = center.x + (hm - 0.5) * cell * 0.6;
            const jz = center.z + (hash2(c * 61, r * 67) - 0.5) * cell * 0.6;
            const gy = sampleTerrainElevation(bp.terrain, bp.gridSize, cell, jx, jz);
            const sc = 0.72 + hm * 0.45;
            shrubs.push({
              x: jx,
              y: gy - 0.03,
              z: jz,
              rx: 0,
              ry: hm * Math.PI * 2,
              rz: 0,
              sx: sc * 1.1,
              sy: sc * 0.85,
              sz: sc,
            });
          }
        }
      }
    }

    // 2. Scatter ferns, reeds & soft groundcover around rockeries, tree bases, and bridge abutments
    const isSoftLand = (wx: number, wz: number): boolean => {
      const { row, col } = worldToGrid(wx, wz, bp.gridSize, cell);
      const t = bp.terrain[row]?.[col];
      return t === 'moss' || t === 'mound' || t === 'ground';
    };

    for (const el of bp.elements) {
      const baseSeed = el.x * 3.7 + el.z * 5.3;

      if (
        el.kind === 'rock_taihu_peak' ||
        el.kind === 'rock_yellow_hill' ||
        el.kind === 'rock_cave' ||
        el.kind === 'rock_scatter'
      ) {
        const ringRad =
          el.kind === 'rock_yellow_hill'
            ? 2.1 * el.scale
            : el.kind === 'rock_cave'
              ? 1.9 * el.scale
              : 1.25 * el.scale;
        const count = el.kind === 'rock_scatter' ? 3 : 5;
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2 + hash2(baseSeed, i * 11) * 0.9;
          const dist = ringRad * (0.78 + hash2(i * 7, baseSeed) * 0.34);
          const fx = el.x + Math.cos(ang) * dist;
          const fz = el.z + Math.sin(ang) * dist;
          if (!isSoftLand(fx, fz)) continue;
          const gy = sampleTerrainElevation(bp.terrain, bp.gridSize, cell, fx, fz);
          const sc = 0.68 + hash2(fx, fz) * 0.52;
          if (i % 2 === 0 && ferns.length < 180) {
            ferns.push({
              x: fx,
              y: gy - 0.02,
              z: fz,
              rx: 0,
              ry: ang + 1.1,
              rz: 0,
              sx: sc,
              sy: sc * 0.9,
              sz: sc,
            });
          } else if (shrubs.length < 140) {
            shrubs.push({
              x: fx,
              y: gy - 0.03,
              z: fz,
              rx: 0,
              ry: ang,
              rz: 0,
              sx: sc * 1.05,
              sy: sc * 0.82,
              sz: sc * 1.05,
            });
          }
        }
      } else if (
        el.kind === 'tree_pine' ||
        el.kind === 'tree_willow' ||
        el.kind === 'tree_maple' ||
        el.kind === 'tree_osmanthus' ||
        el.kind === 'tree_plum' ||
        el.kind === 'bamboo_grove'
      ) {
        for (let i = 0; i < 2; i++) {
          const ang = i * 2.9 + hash2(baseSeed, i * 17) * 1.4;
          const dist = 0.65 + hash2(i * 13, baseSeed) * 0.55;
          const fx = el.x + Math.cos(ang) * dist;
          const fz = el.z + Math.sin(ang) * dist;
          if (!isSoftLand(fx, fz)) continue;
          const gy = sampleTerrainElevation(bp.terrain, bp.gridSize, cell, fx, fz);
          const sc = 0.62 + hash2(fx * 2, fz * 2) * 0.45;
          if (i === 0 && ferns.length < 180) {
            ferns.push({
              x: fx,
              y: gy - 0.02,
              z: fz,
              rx: 0,
              ry: ang,
              rz: 0,
              sx: sc,
              sy: sc * 0.85,
              sz: sc,
            });
          } else if (shrubs.length < 140) {
            shrubs.push({
              x: fx,
              y: gy - 0.03,
              z: fz,
              rx: 0,
              ry: ang + 0.7,
              rz: 0,
              sx: sc * 0.95,
              sy: sc * 0.78,
              sz: sc * 0.95,
            });
          }
        }
      } else if (
        (el.kind === 'bridge_arch' ||
          el.kind === 'bridge_zigzag' ||
          el.kind === 'waterside_lounge') &&
        reeds.length < 180
      ) {
        // Tuck subtle reeds at bridge & waterside lounge abutments
        const rad = (el.rotation * Math.PI) / 180;
        for (const side of [-1, 1]) {
          const rxPos = el.x + Math.cos(rad) * 2.3 * side + Math.sin(rad) * 0.95 * side;
          const rzPos = el.z - Math.sin(rad) * 2.3 * side + Math.cos(rad) * 0.95 * side;
          const sc = 0.78 + hash2(rxPos, rzPos) * 0.36;
          reeds.push({
            x: rxPos,
            y: -0.1,
            z: rzPos,
            rx: 0,
            ry: hash2(rxPos * 3, rzPos * 3) * Math.PI * 2,
            rz: 0,
            sx: sc,
            sy: sc,
            sz: sc,
          });
        }
      }
    }

    const dummy = new THREE.Object3D();

    // Dressed Qing-stone courtyard curbs (wettable for smooth dynamic rain sheen!)
    if (blocks.length > 0) {
      const qingTex = getQingStoneTextureSet();
      const slabGeo = new THREE.BoxGeometry(1, 1, 1);
      const baseSlabHex = hasSnow ? 0xc8d0d6 : 0xb2b8ba;
      const slabMat = new THREE.MeshStandardMaterial({
        map: qingTex.map,
        normalMap: qingTex.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: qingTex.roughnessMap,
        ...(qingTex.aoMap ? { aoMap: qingTex.aoMap, aoMapIntensity: 0.45 } : {}),
        color: baseSlabHex,
        roughness: 0.82,
        metalness: 0.03,
      });
      slabMat.userData.wettable = true;
      slabMat.userData.baseRoughness = 0.82;
      slabMat.userData.wetRoughness = 0.24;
      slabMat.userData.baseColorHex = baseSlabHex;
      slabMat.userData.wetDarken = 0.12;
      const inst = new THREE.InstancedMesh(slabGeo, slabMat, blocks.length);
      inst.castShadow = false;
      inst.receiveShadow = true;
      blocks.forEach((b, i) => {
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(b.rx, b.ry, b.rz);
        dummy.scale.set(b.sx, b.sy, b.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      this.shorelineGroup.add(inst);
    }

    // 6 Volumetric Water-Eroded Shoreline Boulder Variants (zero egg-spheres!)
    const totalBoulders = boulderBuckets.reduce((acc, arr) => acc + arr.length, 0);
    if (totalBoulders > 0) {
      const taihuTex = getTaihuStoneTextureSet();
      const baseRockHex = hasSnow ? 0xdde5ec : 0xe4e6e2;
      const rockMat = new THREE.MeshStandardMaterial({
        map: taihuTex.map,
        normalMap: taihuTex.normalMap,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: taihuTex.roughnessMap,
        ...(taihuTex.aoMap ? { aoMap: taihuTex.aoMap, aoMapIntensity: 0.42 } : {}),
        vertexColors: true,
        color: baseRockHex,
        roughness: 0.86,
        metalness: 0.02,
      });
      rockMat.userData.wettable = true;
      rockMat.userData.baseRoughness = 0.86;
      rockMat.userData.wetRoughness = 0.26;
      rockMat.userData.baseColorHex = baseRockHex;
      rockMat.userData.wetDarken = 0.12;

      boulderBuckets.forEach((bucket, variantIdx) => {
        if (bucket.length === 0) return;
        const boulderGeo = getVolumetricShorelineBoulderGeometry(variantIdx);
        const inst = new THREE.InstancedMesh(boulderGeo, rockMat, bucket.length);
        inst.castShadow = false;
        inst.receiveShadow = true;
        bucket.forEach((b, i) => {
          dummy.position.set(b.x, b.y, b.z);
          dummy.rotation.set(b.rx, b.ry, b.rz);
          dummy.scale.set(b.sx, b.sy, b.sz);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        this.shorelineGroup.add(inst);
      });
    }

    setArchitectureRainWetness(this.shorelineGroup, this.currentWetness);

    // Instanced Botanical Shoreline Reeds, Rock-Crevice Ferns & Mossy Groundcover Shrubs
    const pack = this.ensureGroundcoverPack();
    const mountGroundcoverInst = (
      geo: THREE.BufferGeometry,
      mat: THREE.MeshStandardMaterial,
      items: CopingTransform[],
      castShadow: boolean,
    ) => {
      if (items.length === 0) return;
      const inst = new THREE.InstancedMesh(geo, mat, items.length);
      inst.castShadow = castShadow;
      inst.receiveShadow = true;
      items.forEach((b, i) => {
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(b.rx, b.ry, b.rz);
        dummy.scale.set(b.sx, b.sy, b.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      this.shorelineGroup.add(inst);
    };

    mountGroundcoverInst(pack.reedGeometry, pack.reedMaterial, reeds, false);
    mountGroundcoverInst(pack.fernGeometry, pack.fernMaterial, ferns, false);
    mountGroundcoverInst(pack.shrubGeometry, pack.shrubMaterial, shrubs, false);
    this.syncGroundcoverAtmosphere();
  }

  private syncGroundcoverAtmosphere() {
    if (!this.groundcoverPack) return;
    const { season, weather } = this.atmosphere;
    const isRain = weather === 'rain';
    const isSnow = weather === 'snow';
    const { reedMaterial, fernMaterial, shrubMaterial } = this.groundcoverPack;

    if (season === 'spring') {
      reedMaterial.color.setHex(0xdfe8cc);
      fernMaterial.color.setHex(0xd6e6c8);
      shrubMaterial.color.setHex(0xd4e2c6);
    } else if (season === 'summer') {
      reedMaterial.color.setHex(0xc8dcc0);
      fernMaterial.color.setHex(0xc2d8ba);
      shrubMaterial.color.setHex(0xbfd4b8);
    } else if (season === 'autumn') {
      reedMaterial.color.setHex(0xd8c28a);
      fernMaterial.color.setHex(0xc4b47c);
      shrubMaterial.color.setHex(0xc8ba8c);
    } else {
      // Winter (clear or snow)
      reedMaterial.color.setHex(isSnow ? 0xc2c6be : 0xa89b7c);
      fernMaterial.color.setHex(isSnow ? 0xacb6aa : 0x8e967c);
      shrubMaterial.color.setHex(isSnow ? 0xb4c0b8 : 0x8a9c84);
    }

    const wetRough = isRain ? 0.42 : 0.76;
    reedMaterial.roughness = wetRough;
    fernMaterial.roughness = isRain ? 0.38 : 0.72;
    shrubMaterial.roughness = isRain ? 0.44 : 0.78;
  }

  // ==========================================================================
  // Multi-Layered Misty Ink-Wash Distant Hills (远山借景)
  // ==========================================================================

  private buildRidgeRingGeometry(
    radius: number,
    baseHeight: number,
    amp1: number,
    amp2: number,
    phase: number,
    segments = 128,
  ): THREE.BufferGeometry {
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    const baseCol = new THREE.Color(0x9cb0b3);
    const peakCol = new THREE.Color(0x5f747c);

    for (let i = 0; i <= segments; i++) {
      const t = (i / segments) * Math.PI * 2;
      const x = Math.cos(t) * radius;
      const z = Math.sin(t) * radius;

      // Smooth undulating Jiangnan ridge silhouette
      const hWave =
        Math.sin(t * 3 + phase) * amp1 +
        Math.sin(t * 7 + phase * 1.7) * amp2 +
        Math.cos(t * 11 - phase * 0.9) * (amp2 * 0.45);
      const peakY = Math.max(2.0, baseHeight + hWave);
      const heightRatio = Math.min(1, peakY / (baseHeight + amp1 + amp2));

      // Bottom vertex anchored below ground horizon
      positions.push(x * 1.04, -1.6, z * 1.04);
      colors.push(baseCol.r, baseCol.g, baseCol.b);

      // Top ridge crest vertex
      positions.push(x, peakY - 1.2, z);
      const crest = baseCol.clone().lerp(peakCol, heightRatio);
      colors.push(crest.r, crest.g, crest.b);
    }

    for (let i = 0; i < segments; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private buildDistantJiangnanHills(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'distant_jiangnan_hills';
    this.distantHillMats = [];

    // Outer ground apron extending smoothly into Jiangnan fog
    const outerMat = new THREE.MeshStandardMaterial({
      color: 0x6f8062,
      roughness: 0.96,
      metalness: 0.0,
    });
    outerMat.userData.sharedMaterial = true;
    this.outerGroundMat = outerMat;
    // Deep sub-basin fallback floor below the sunken pond (-0.82m)
    const outerGround = new THREE.Mesh(new THREE.CircleGeometry(220, 64), outerMat);
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.82;
    outerGround.receiveShadow = true;
    outerGround.name = 'outer_ground_subfloor';
    group.add(outerGround);

    // Three concentric ink-wash Suzhou mountain ridge rings (灵岩 / 天平 / 虎丘远黛)
    const layers = [
      { radius: 74, baseH: 7.5, amp1: 3.4, amp2: 1.8, phase: 0.3, color: 0x8ea3a6, opacity: 0.94 },
      { radius: 108, baseH: 13.5, amp1: 5.2, amp2: 2.6, phase: 1.7, color: 0xa4b7ba, opacity: 0.88 },
      { radius: 148, baseH: 20.5, amp1: 7.5, amp2: 3.4, phase: 3.1, color: 0xbacacc, opacity: 0.8 },
    ];

    for (const l of layers) {
      const geo = this.buildRidgeRingGeometry(l.radius, l.baseH, l.amp1, l.amp2, l.phase);
      const mat = new THREE.MeshStandardMaterial({
        color: l.color,
        vertexColors: true,
        roughness: 1.0,
        metalness: 0.0,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: l.opacity,
      });
      this.distantHillMats.push(mat);
      const ridge = new THREE.Mesh(geo, mat);
      group.add(ridge);
    }

    return group;
  }

  private disposeOuterApron() {
    if (!this.outerApronMesh) return;
    this.distantHillsGroup.remove(this.outerApronMesh);
    if (!this.contextLost) {
      this.outerApronMesh.geometry.dispose();
    }
    this.outerApronMesh = null;
    this.outerApronSpan = 0;
  }

  /**
   * Builds a flush outer ground skirt at y = -0.025 with a crisp rectangular cutout
   * matching the garden perimeter plinth so perimeter walls & urban houses anchor
   * flush with zero light leaks while never intersecting sunken garden ponds.
   */
  private ensureOuterGroundApron(bp: GardenBlueprint) {
    if (this.contextLost || !this.outerGroundMat) return;
    const totalSpan = bp.gridSize * bp.cellSize;
    if (this.outerApronMesh && Math.abs(this.outerApronSpan - totalSpan) < 0.01) {
      return;
    }
    this.disposeOuterApron();

    const holeHalf = totalSpan * 0.5 + 0.06;
    const outerR = 220;
    const shape = new THREE.Shape();
    shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);

    // Clockwise inner cutout matching the garden perimeter plot
    const hole = new THREE.Path();
    hole.moveTo(-holeHalf, -holeHalf);
    hole.lineTo(-holeHalf, holeHalf);
    hole.lineTo(holeHalf, holeHalf);
    hole.lineTo(holeHalf, -holeHalf);
    hole.closePath();
    shape.holes.push(hole);

    const apronGeo = new THREE.ShapeGeometry(shape, 48);
    apronGeo.rotateX(-Math.PI / 2);
    const apron = new THREE.Mesh(apronGeo, this.outerGroundMat);
    apron.position.y = -0.025;
    apron.receiveShadow = true;
    apron.name = 'outer_ground_flush_apron';
    this.distantHillsGroup.add(apron);
    this.outerApronMesh = apron;
    this.outerApronSpan = totalSpan;
    this.setupMaterialForCsm(apron);
    this.syncBackdropForestVisibility();
  }

  private updateDistantHillsAtmosphere() {
    const { timeOfDay, season, weather } = this.atmosphere;
    const hasSnow = weather === 'snow';
    const isRain = weather === 'rain';
    const isMist = weather === 'mist';
    const isNight = timeOfDay === 'night';
    const isSunset = timeOfDay === 'sunset';
    const isMorning = timeOfDay === 'morning';

    // Layered Jiangnan shanshui ink-wash ridges (near celadon-slate -> mid silver-jade -> far horizon mist)
    let groundHex = 0x6f8260;
    let ringHexes = [0x92aab6, 0xb2c8d2, 0xd0dfe8];

    if (season === 'spring') {
      groundHex = 0x748862;
      ringHexes = [0x94b0b4, 0xb6ced2, 0xd6e6e8];
    } else if (season === 'summer') {
      groundHex = 0x607a5a;
      ringHexes = [0x86a2b4, 0xa8c2d2, 0xc8dce8];
    } else if (season === 'autumn') {
      groundHex = 0x867e60;
      ringHexes = [0xa2a8a4, 0xc0c2bc, 0xdcd8ce];
    } else {
      groundHex = 0x70786c;
      ringHexes = [0x98aebc, 0xb4c6d4, 0xd0dde8];
    }

    if (hasSnow) {
      groundHex = 0xdbe3ea;
      ringHexes = [0xbcccd8, 0xd1dde6, 0xe2eaf1];
    } else if (isMist) {
      groundHex = isMorning ? 0xa6a89c : 0x9aa8a0;
      ringHexes = isMorning
        ? [0xb6b8b6, 0xcfcac4, 0xe6dcd4]
        : [0xa6babf, 0xc0d2d6, 0xd6e6ec];
    } else if (isRain) {
      groundHex = isMorning ? 0x60665c : 0x526460;
      ringHexes = isMorning
        ? [0x76787a, 0x908c8c, 0xaaa2a0]
        : [0x647882, 0x7c909c, 0x92a8b6];
    }

    if (isSunset) {
      if (isRain) {
        groundHex = 0x42474c;
        ringHexes = [0x48515c, 0x545e6a, 0x606a78];
      } else if (isMist) {
        groundHex = 0x887c74;
        ringHexes = [0xa29694, 0xbeb0aa, 0xd8c6bc];
      } else {
        groundHex = hasSnow ? 0xcfc1c2 : season === 'autumn' ? 0x826c56 : 0x7a6b5c;
        ringHexes = hasSnow
          ? [0xc0b4c0, 0xd2c4cc, 0xe2d3d4]
          : [0x94828a, 0xb29ca0, 0xd2b7ab];
      }
    } else if (isNight) {
      if (season === 'spring') {
        groundHex = 0x18262b;
        ringHexes = [0x1c2f3f, 0x243a4e, 0x2c465e];
      } else if (season === 'summer') {
        groundHex = 0x152030;
        ringHexes = [0x192842, 0x203454, 0x284066];
      } else if (season === 'autumn') {
        groundHex = 0x222328;
        ringHexes = [0x262b3a, 0x2f3446, 0x383e52];
      } else {
        groundHex = 0x1a2634;
        ringHexes = [0x1e3046, 0x273c56, 0x304968];
      }
    } else if (isMorning && !isMist && !isRain) {
      ringHexes = hasSnow
        ? [0xc8ccd6, 0xdcd8dc, 0xede4de]
        : [0xa6b4ba, 0xc8cdc8, 0xe8ddd2];
    }

    this.outerGroundMat?.color.setHex(groundHex);
    this.distantHillMats.forEach((mat, idx) => {
      mat.color.setHex(ringHexes[idx] ?? ringHexes[0]);
    });

    for (const entry of this.borrowedSceneryMats) {
      if (entry.role === 'pagoda') {
        // Weathered sunlit warm-white brick pagoda shaft (北寺塔 / 虎丘塔 / 瑞光塔)
        entry.mat.color.setHex(
          hasSnow
            ? 0xe0e6ec
            : isNight
              ? 0x34465c
              : isSunset && isRain
                ? 0x7a7e84
                : isSunset
                  ? 0xd6b7a0
                  : isRain
                    ? 0x9aa4a8
                    : 0xdcd7cd,
        );
        entry.mat.emissive.setHex(isNight ? 0x3a2815 : isSunset ? 0x1e1108 : 0x000000);
        entry.mat.emissiveIntensity = isNight ? 0.32 : isSunset ? 0.12 : 0;
      } else if (entry.role === 'gallery') {
        // Dark chestnut-timber pagoda gallery belts, railings & recessed arched portals
        entry.mat.color.setHex(
          hasSnow ? 0x5c646c : isNight ? 0x243040 : isSunset ? 0x4d372e : isRain ? 0x3b3532 : 0x483b33,
        );
        entry.mat.emissive.setHex(isNight ? 0x8a541f : isSunset ? 0x3a200d : 0x000000);
        entry.mat.emissiveIntensity = isNight ? 0.58 : isSunset ? 0.2 : 0;
      } else if (entry.role === 'spire') {
        // Slender bronze-gold Xianglun pagoda finial spire (相轮塔刹)
        entry.mat.color.setHex(
          hasSnow ? 0x9aa09a : isNight ? 0x564d3a : isSunset ? 0xd4a45c : isRain ? 0x76684c : 0xa68b56,
        );
        entry.mat.emissive.setHex(isNight ? 0x423014 : isSunset ? 0x3d240b : 0x000000);
        entry.mat.emissiveIntensity = isNight ? 0.35 : isSunset ? 0.24 : 0;
      } else if (entry.role === 'wall') {
        entry.mat.color.setHex(
          hasSnow
            ? 0xe2e8ee
            : isNight
              ? 0x34465c
              : isSunset && isRain
                ? 0x7c8288
                : isSunset
                  ? 0xd4b9a8
                  : isRain
                    ? 0xa3aeb2
                    : 0xe4e0d8,
        );
        entry.mat.emissive.setHex(isNight ? 0x3b2c1a : 0x000000);
        entry.mat.emissiveIntensity = isNight ? 0.22 : 0;
      } else if (entry.role === 'roof') {
        entry.mat.color.setHex(
          hasSnow ? 0xd4dfe8 : isNight ? 0x1c2938 : isSunset ? 0x4f4448 : isRain ? 0x343d44 : 0x3e4952,
        );
        entry.mat.emissive.setHex(0x000000);
        entry.mat.emissiveIntensity = 0;
      } else if (entry.role === 'water') {
        entry.mat.color.setHex(isNight ? 0x142636 : isSunset ? 0x586670 : 0x264742);
      } else if (entry.role === 'modern') {
        entry.mat.color.setHex(
          hasSnow ? 0xc4d3df : isNight ? 0x2c425e : isSunset ? 0x9c929c : 0x94acb9,
        );
        entry.mat.emissive.setHex(isNight ? 0x4b74a8 : isSunset ? 0x362a33 : 0x000000);
        entry.mat.emissiveIntensity = isNight ? 0.68 : isSunset ? 0.16 : 0;
      } else {
        // Wooded distant hills (虎丘山 / 灵岩山 / 天平山) in muted ink-wash forest green, never bright white
        const hillHex = hasSnow
          ? 0xc2cfd6
          : isNight
            ? 0x1e2e3d
            : isSunset && isRain
              ? 0x444c54
              : isSunset
                ? 0x6b6463
                : isRain
                  ? 0x4b5e56
                  : isMist
                    ? 0x7c928c
                    : season === 'autumn'
                      ? 0x6c7258
                      : season === 'winter'
                        ? 0x5b675f
                        : 0x567060;
        entry.mat.color.setHex(hillHex);
        entry.mat.emissive.setHex(0x000000);
        entry.mat.emissiveIntensity = 0;
      }
    }
    this.syncUrbanBackdropAtmosphere();
  }

  // ==========================================================================
  // Real-World Geographic Bearing Distant Borrowed Scenery (远借)
  // ==========================================================================

  private disposeBorrowedScenery() {
    if (!this.contextLost) {
      this.releaseMaterialFromCsm(this.borrowedSceneryGroup);
    }
    this.clearOverlayGroup(this.borrowedSceneryGroup);
    this.borrowedSceneryMats = [];
  }

  private addBorrowedMat(
    color: number,
    role: 'pagoda' | 'gallery' | 'spire' | 'wall' | 'roof' | 'hill' | 'modern' | 'water',
    opacity = 0.96,
  ): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness:
        role === 'water'
          ? 0.22
          : role === 'spire'
            ? 0.36
            : role === 'modern'
              ? 0.42
              : role === 'roof'
                ? 0.78
                : 0.9,
      metalness: role === 'spire' ? 0.52 : role === 'modern' ? 0.25 : 0.0,
      transparent: opacity < 0.999,
      opacity,
    });
    this.borrowedSceneryMats.push({ mat, role });
    return mat;
  }

  /**
   * Builds a crisp, museum-grade octagonal Suzhou classical pagoda (北寺塔 / 虎丘云岩寺塔 /
   * 罗汉院双塔 / 瑞光塔) with 2-tier Xumizuo stone podium, whitewashed brick shaft, dark
   * timber gallery balconies & arched portals, concave upturned flying eaves with corner
   * hip flares, and multi-ring bronze-gold Xianglun spire — merged into just 4 draw calls.
   */
  private buildPagodaSilhouette(
    stories: number,
    totalHeight: number,
    baseRadius: number,
    bodyMat: THREE.MeshStandardMaterial,
    eaveMat: THREE.MeshStandardMaterial,
    galleryMat: THREE.MeshStandardMaterial,
    spireMat: THREE.MeshStandardMaterial,
    leanRad = 0,
  ): THREE.Group {
    const root = new THREE.Group();
    const tower = new THREE.Group();
    tower.rotation.z = leanRad;
    root.add(tower);

    const shaftGeos: THREE.BufferGeometry[] = [];
    const galleryGeos: THREE.BufferGeometry[] = [];
    const eaveGeos: THREE.BufferGeometry[] = [];
    const spireGeos: THREE.BufferGeometry[] = [];

    const pushGeo = (
      bucket: THREE.BufferGeometry[],
      geo: THREE.BufferGeometry,
      x = 0,
      y = 0,
      z = 0,
      rx = 0,
      ry = 0,
      rz = 0,
    ) => {
      if (rx) geo.rotateX(rx);
      if (ry) geo.rotateY(ry);
      if (rz) geo.rotateZ(rz);
      if (x || y || z) geo.translate(x, y, z);
      bucket.push(geo);
    };

    // 1. Two-tier stepped octagonal stone Xumizuo podium (须弥座台基)
    const podiumH = Math.max(1.3, totalHeight * 0.085);
    pushGeo(
      shaftGeos,
      new THREE.CylinderGeometry(baseRadius * 1.32, baseRadius * 1.44, podiumH * 0.52, 8),
      0,
      podiumH * 0.26,
      0,
    );
    pushGeo(
      galleryGeos,
      new THREE.CylinderGeometry(baseRadius * 1.24, baseRadius * 1.26, podiumH * 0.22, 8),
      0,
      podiumH * 0.62,
      0,
    );
    pushGeo(
      shaftGeos,
      new THREE.CylinderGeometry(baseRadius * 1.30, baseRadius * 1.26, podiumH * 0.28, 8),
      0,
      podiumH * 0.86,
      0,
    );

    // 2. Multi-story octagonal brick shaft + dark timber gallery bands + upturned flying eaves
    let y = podiumH;
    const shaftTotal = totalHeight * 0.72;
    const storyH = shaftTotal / stories;
    for (let i = 0; i < stories; i++) {
      const taper = 1 - Math.pow(i / Math.max(1, stories), 0.92) * 0.42;
      const rBot = baseRadius * taper;
      const rTop = baseRadius * (taper - 0.032);
      const h = storyH * (1 - i * 0.022);

      // Whitewashed octagonal brick story shaft
      pushGeo(shaftGeos, new THREE.CylinderGeometry(rTop, rBot, h * 0.9, 8), 0, y + h * 0.45, 0);

      // Dark-timber gallery balcony floor & railing ring (平座木构腰檐)
      pushGeo(
        galleryGeos,
        new THREE.CylinderGeometry(rBot * 1.18, rBot * 1.13, Math.max(0.14, h * 0.11), 8),
        0,
        y + h * 0.06,
        0,
      );
      pushGeo(
        galleryGeos,
        new THREE.CylinderGeometry(rBot * 1.14, rBot * 1.14, Math.max(0.14, h * 0.13), 8, 1, true),
        0,
        y + h * 0.20,
        0,
      );

      // Upper dougong shadow bracket collar directly beneath the curved eave
      pushGeo(
        galleryGeos,
        new THREE.CylinderGeometry(rTop * 1.12, rTop * 1.05, Math.max(0.15, h * 0.14), 8),
        0,
        y + h * 0.76,
        0,
      );

      // 4 dark recessed arched doorway/window portals on alternating octagonal faces
      const portalW = Math.max(0.24, rBot * 0.34);
      const portalH = h * 0.46;
      const faceDist = ((rBot + rTop) * 0.5) * Math.cos(Math.PI / 8) + 0.02;
      const rotOffset = (i % 2) * (Math.PI / 4);
      for (let f = 0; f < 4; f++) {
        const ang = rotOffset + (f * Math.PI) / 2 + Math.PI / 8;
        pushGeo(
          galleryGeos,
          new THREE.BoxGeometry(portalW, portalH, 0.10),
          Math.sin(ang) * faceDist,
          y + h * 0.44,
          Math.cos(ang) * faceDist,
          0,
          ang,
          0,
        );
      }

      // Concave upturned octagonal flying eave roof (八角飞檐翘角)
      // Ordered bottom-to-top so LatheGeometry winds outward/upward front-faces cleanly!
      const eaveTopY = y + h * 1.06;
      const eaveDrop = Math.max(0.36, h * 0.38);
      const eaveUpturn = Math.max(0.08, h * 0.09);
      const rOut = rBot * 1.48;
      const profile = [
        new THREE.Vector2(rTop * 0.98, eaveTopY - eaveDrop * 0.68),
        new THREE.Vector2(rOut * 0.97, eaveTopY - eaveDrop - 0.05),
        new THREE.Vector2(rOut, eaveTopY - eaveDrop * 0.92 + eaveUpturn),
        new THREE.Vector2(rBot * 1.30, eaveTopY - eaveDrop * 0.88),
        new THREE.Vector2(rBot * 1.09, eaveTopY - eaveDrop * 0.52),
        new THREE.Vector2(Math.max(0.08, rTop * 0.94), eaveTopY),
      ];
      pushGeo(eaveGeos, new THREE.LatheGeometry(profile, 8));

      // 8 subtle upturned corner hip-ridge ornaments (角脊翘尾) at the 8 octagonal vertices
      const tipY = eaveTopY - eaveDrop * 0.90 + eaveUpturn * 1.35;
      const finLen = Math.max(0.22, rBot * 0.24);
      const finThick = Math.max(0.07, rBot * 0.075);
      for (let k = 0; k < 8; k++) {
        const phi = (k * Math.PI) / 4;
        const rxPos = Math.sin(phi) * (rOut * 0.96);
        const rzPos = Math.cos(phi) * (rOut * 0.96);
        const fin = new THREE.BoxGeometry(finThick, finThick * 1.1, finLen);
        fin.rotateX(-0.34);
        fin.rotateY(phi);
        fin.translate(rxPos, tipY, rzPos);
        eaveGeos.push(fin);
      }

      y += h * 0.91;
    }

    // Top pyramid cap roof sealing the final story into the spire base
    const topR = baseRadius * 0.56;
    const capH = Math.max(0.85, storyH * 0.55);
    pushGeo(eaveGeos, new THREE.ConeGeometry(topR * 1.15, capH, 8), 0, y + capH * 0.45, 0);
    y += capH * 0.85;

    // 3. Slender multi-ring bronze-gold Xianglun Spire (覆钵 + 相轮 + 宝珠塔刹)
    const spireH = Math.max(2.6, totalHeight * 0.20);
    // Inverted lotus bowl (覆钵)
    pushGeo(
      spireGeos,
      new THREE.CylinderGeometry(topR * 0.24, topR * 0.44, spireH * 0.14, 8),
      0,
      y + spireH * 0.07,
      0,
    );
    // Central slender bronze finial mast
    pushGeo(
      spireGeos,
      new THREE.CylinderGeometry(baseRadius * 0.028, baseRadius * 0.085, spireH * 0.92, 8),
      0,
      y + spireH * 0.50,
      0,
    );
    // 6 tapering stacked circular Xianglun wheel discs (相轮)
    for (let r = 0; r < 6; r++) {
      const f = r / 5;
      const discR = topR * (0.34 - f * 0.16);
      const discY = y + spireH * (0.20 + f * 0.46);
      pushGeo(
        spireGeos,
        new THREE.CylinderGeometry(discR, discR * 1.04, Math.max(0.08, spireH * 0.032), 10),
        0,
        discY,
        0,
      );
    }
    // Crowning canopy & lotus pearl finial (宝盖 + 宝珠)
    pushGeo(
      spireGeos,
      new THREE.CylinderGeometry(topR * 0.06, topR * 0.24, spireH * 0.08, 8),
      0,
      y + spireH * 0.74,
      0,
    );
    pushGeo(
      spireGeos,
      new THREE.OctahedronGeometry(Math.max(0.14, topR * 0.16), 1),
      0,
      y + spireH * 0.86,
      0,
    );

    const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.MeshStandardMaterial, name: string) => {
      if (geos.length === 0) return;
      const mesh = new THREE.Mesh(mergeStaticGeos(geos), mat);
      mesh.name = name;
      tower.add(mesh);
    };

    addMerged(shaftGeos, bodyMat, 'pagoda_shaft');
    addMerged(galleryGeos, galleryMat, 'pagoda_gallery');
    addMerged(eaveGeos, eaveMat, 'pagoda_eaves');
    addMerged(spireGeos, spireMat, 'pagoda_spire');

    return root;
  }

  /**
   * Appends one traditional Suzhou Gusu townhouse (青石勒脚 + 粉墙 + 三叠马头墙 +
   * 凹曲双坡小青瓦屋面 + 正脊 + 木檐枋 + 上层木格窗) into shared merge buckets.
   */
  private appendSuzhouTownhouseGeos(
    buckets: {
      wall: THREE.BufferGeometry[];
      roof: THREE.BufferGeometry[];
      timber: THREE.BufferGeometry[];
      window: THREE.BufferGeometry[];
    },
    cx: number,
    cy: number,
    cz: number,
    rotY: number,
    w: number,
    d: number,
    eaveH: number,
    ridgeH: number,
  ) {
    const pushPart = (
      list: THREE.BufferGeometry[],
      geo: THREE.BufferGeometry,
      lx: number,
      ly: number,
      lz: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ) => {
      if (rx) geo.rotateX(rx);
      if (ry) geo.rotateY(ry);
      if (rz) geo.rotateZ(rz);
      geo.translate(lx, ly, lz);
      if (rotY) geo.rotateY(rotY);
      geo.translate(cx, cy, cz);
      list.push(geo);
    };

    // 1. Qing-stone grounded plinth (青石勒脚)
    pushPart(buckets.timber, new THREE.BoxGeometry(w + 0.16, 0.44, d + 0.16), 0, 0.19, 0);

    // 2. Whitewashed lime-plaster body (粉墙)
    const bodyH = Math.max(2.2, eaveH - 0.34);
    pushPart(buckets.wall, new THREE.BoxGeometry(w, bodyH, d), 0, 0.34 + bodyH * 0.5, 0);

    // 3. Stepped 3-tier Horse-Head Firewall Gables (三叠式马头墙) on both ends (±w/2)
    const oh = 0.44;
    const halfRun = d * 0.5 + oh;
    for (const sx of [-1, 1]) {
      const gx = sx * (w * 0.5 + 0.04);
      const t1Top = eaveH + 0.28;
      const t2Top = eaveH + ridgeH * 0.66 + 0.26;
      const t3Top = eaveH + ridgeH + 0.60;

      // Full-depth lower firewall tier
      pushPart(buckets.wall, new THREE.BoxGeometry(0.32, t1Top, d + 0.72), gx, t1Top * 0.5, 0);
      // Mid stepped shoulder tier
      const midH = Math.max(0.4, t2Top - (eaveH - 0.1));
      pushPart(buckets.wall, new THREE.BoxGeometry(0.32, midH, d * 0.68), gx, eaveH - 0.1 + midH * 0.5, 0);
      // Central ridge peak step
      const peakH = Math.max(0.4, t3Top - (eaveH + ridgeH * 0.52));
      pushPart(
        buckets.wall,
        new THREE.BoxGeometry(0.32, peakH, d * 0.34),
        gx,
        eaveH + ridgeH * 0.52 + peakH * 0.5,
        0,
      );

      // Charcoal tile coping caps crowning each horse-head step (马头墙压顶小青瓦)
      for (const sz of [-1, 1]) {
        pushPart(
          buckets.roof,
          new THREE.BoxGeometry(0.50, 0.13, d * 0.22),
          gx,
          t1Top + 0.04,
          sz * (d * 0.43),
        );
        pushPart(
          buckets.roof,
          new THREE.BoxGeometry(0.52, 0.14, d * 0.22),
          gx,
          t2Top + 0.04,
          sz * (d * 0.25),
        );
      }
      pushPart(buckets.roof, new THREE.BoxGeometry(0.54, 0.15, d * 0.40), gx, t3Top + 0.05, 0);
    }

    // 4. Concave-swept dual-slope Suzhou dark-tile roof (双坡凹曲小青瓦屋面 + 正脊)
    const roofLen = Math.max(1.2, w - 0.04);
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-halfRun, eaveH - 0.08);
    roofShape.lineTo(-halfRun * 0.52, eaveH + ridgeH * 0.38);
    roofShape.lineTo(0, eaveH + ridgeH);
    roofShape.lineTo(halfRun * 0.52, eaveH + ridgeH * 0.38);
    roofShape.lineTo(halfRun, eaveH - 0.08);
    roofShape.lineTo(halfRun, eaveH - 0.24);
    roofShape.lineTo(halfRun * 0.52, eaveH + ridgeH * 0.22);
    roofShape.lineTo(0, eaveH + ridgeH - 0.18);
    roofShape.lineTo(-halfRun * 0.52, eaveH + ridgeH * 0.22);
    roofShape.lineTo(-halfRun, eaveH - 0.24);
    roofShape.closePath();

    // three@0.175.0 requires bevelEnabled: true with tiny bevel to emit front/back cap faces cleanly
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
      depth: roofLen,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 1,
      curveSegments: 1,
    });
    roofGeo.rotateY(Math.PI / 2);
    roofGeo.translate(-roofLen * 0.5, 0, 0);
    if (rotY) roofGeo.rotateY(rotY);
    roofGeo.translate(cx, cy, cz);
    buckets.roof.push(roofGeo);

    // Raised crisp central roof ridge beam (正脊)
    pushPart(buckets.roof, new THREE.BoxGeometry(roofLen, 0.22, 0.24), 0, eaveH + ridgeH + 0.08, 0);

    // 5. Dark chestnut eave fascia & traditional framed upper windows (檐枋 + 花格木窗)
    const nWin = w >= 7.6 ? 3 : 2;
    const winY = eaveH >= 4.0 ? eaveH - 1.12 : eaveH - 1.24;
    for (const sz of [-1, 1]) {
      const fz = sz * (d * 0.5 + 0.03);
      pushPart(buckets.timber, new THREE.BoxGeometry(w - 0.16, 0.22, 0.14), 0, eaveH - 0.14, fz);

      for (let wi = 0; wi < nWin; wi++) {
        const wx = ((wi + 0.5) / nWin - 0.5) * (w - 1.8);
        pushPart(buckets.timber, new THREE.BoxGeometry(1.16, 1.06, 0.08), wx, winY, fz);
        pushPart(
          buckets.window,
          new THREE.BoxGeometry(0.94, 0.84, 0.10),
          wx,
          winY,
          fz + sz * 0.015,
        );
        pushPart(
          buckets.timber,
          new THREE.BoxGeometry(1.26, 0.10, 0.18),
          wx,
          winY - 0.55,
          fz + sz * 0.03,
        );
      }
    }
  }

  private isMountainGarden(bp: GardenBlueprint): boolean {
    const combined = `${bp.gardenId ?? ''} ${bp.name ?? ''} ${bp.geoContext?.district ?? ''}`;
    if (
      /tianping|huqiu|yongcui|lingyan|dongshan|xishan|qionglong|guangfu|shihu|yushan|天平|虎丘|拥翠|灵岩|东山|西山|太湖|穹窿|光福|石湖|山庄/i.test(
        combined,
      )
    ) {
      if (/huanxiu|环秀/i.test(combined)) return false;
      return true;
    }
    const dist = bp.geoContext?.district ?? '';
    if (!dist) return false;
    return !/姑苏|常熟|吴江|太仓|昆山|张家港|木渎/i.test(dist);
  }

  private syncUrbanBackdropAtmosphere() {
    if (this.urbanBackdropMats.length === 0) return;
    const { timeOfDay, weather } = this.atmosphere;
    const hasSnow = weather === 'snow';
    const isRain = weather === 'rain';
    const isNight = timeOfDay === 'night';
    const isSunset = timeOfDay === 'sunset';

    for (const entry of this.urbanBackdropMats) {
      if (entry.role === 'wall') {
        entry.mat.color.setHex(
          hasSnow
            ? 0xe5eaee
            : isNight
              ? 0x324459
              : isSunset && isRain
                ? 0x7a8189
                : isSunset
                  ? 0xdec8b5
                  : isRain
                    ? 0xb4bcbd
                    : 0xe9e5dc,
        );
        entry.mat.roughness = isRain ? 0.62 : 0.9;
      } else if (entry.role === 'roof') {
        entry.mat.color.setHex(
          hasSnow ? 0xd5dfe8 : isNight ? 0x1d2b3b : isSunset ? 0x4b4146 : isRain ? 0x2f383f : 0x3b444c,
        );
        entry.mat.roughness = isRain ? 0.36 : 0.78;
      } else if (entry.role === 'timber') {
        entry.mat.color.setHex(
          hasSnow ? 0x5c5854 : isNight ? 0x242c36 : isSunset ? 0x4c372d : isRain ? 0x342a23 : 0x47382e,
        );
        entry.mat.roughness = isRain ? 0.45 : 0.85;
      } else {
        entry.mat.color.setHex(isNight ? 0x3a2d20 : isSunset ? 0x4a392d : 0x2a3136);
        entry.mat.emissive.setHex(isNight ? 0xffa64d : isSunset ? 0xd98a3c : 0x000000);
        entry.mat.emissiveIntensity = isNight ? 0.72 : isSunset ? 0.32 : 0;
      }
    }
  }

  private rebuildBorrowedScenery(bp: GardenBlueprint) {
    this.disposeBorrowedScenery();
    if (this.contextLost || !bp.geoContext) return;

    const { lat, lng, district } = bp.geoContext;
    const cosLat = Math.cos((lat * Math.PI) / 180);
    const gardenRadius = (bp.gridSize * bp.cellSize) * 0.5;

    const computeBearing = (targetLat: number, targetLng: number) => {
      const dNorth = 111320 * (targetLat - lat);
      const dEast = 111320 * cosLat * (targetLng - lng);
      const distM = Math.hypot(dEast, dNorth);
      const dirX = distM > 1e-4 ? dEast / distM : 1;
      const dirZ = distM > 1e-4 ? -dNorth / distM : 0;
      return { distM, dirX, dirZ };
    };

    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

    const pagodaMat = this.addBorrowedMat(0xdcd7cd, 'pagoda', 0.98);
    const pagodaGalleryMat = this.addBorrowedMat(0x483b33, 'gallery', 0.98);
    const pagodaEaveMat = this.addBorrowedMat(0x3e4952, 'roof', 0.98);
    const pagodaSpireMat = this.addBorrowedMat(0xa68b56, 'spire', 0.99);
    const wallMat = this.addBorrowedMat(0xe4e0d8, 'wall', 0.96);
    const roofMat = this.addBorrowedMat(0x3e4952, 'roof', 0.97);
    const hillMat = this.addBorrowedMat(0x8fa4a8, 'hill', 0.92);
    const canalMat = this.addBorrowedMat(0x264742, 'water', 0.90);
    const cbdMat = this.addBorrowedMat(0x8fa7b6, 'modern', 0.72);

    const inGardenPagodaCount = bp.elements.filter((e) => e.visualVariant === 'pagoda').length;

    // 1. 北寺塔 (Bao'en Temple 9-Story Pagoda, 31.3242, 120.6206) — clear in front of 74m ridge ring
    //    Skip for 双塔影园 & 塔影园 so distant 北寺塔 never turns Twin Pagodas into 3 pagodas!
    if (
      bp.gardenId !== 'beisi-ta' &&
      bp.gardenId !== 'shuangtaying-yuan' &&
      bp.gardenId !== 'taying-yuan'
    ) {
      const { distM, dirX, dirZ } = computeBearing(31.3242, 120.6206);
      if (distM >= 150 && distM <= 4000) {
        const placeR = clamp(56 + distM * 0.0038, 56, 67);
        const h = distM < 950 ? 23.5 : 19.8;
        const pagoda = this.buildPagodaSilhouette(
          9,
          h,
          2.05,
          pagodaMat,
          pagodaEaveMat,
          pagodaGalleryMat,
          pagodaSpireMat,
        );
        pagoda.name = 'borrowed_beisi_pagoda';
        pagoda.position.set(dirX * placeR, -0.04, dirZ * placeR);
        this.borrowedSceneryGroup.add(pagoda);
      }
    }

    // 2. 虎丘云岩寺塔 (Tiger Hill Leaning Pagoda on rounded wooded hill, 31.3396, 120.5762)
    //    Capped at 3.8km so 留园/西园/山塘 frame Tiger Hill authentically without 5.3km photobombing 拙政园's 北寺塔
    if (bp.gardenId !== 'yongcui-shanzhuang') {
      const { distM, dirX, dirZ } = computeBearing(31.3396, 120.5762);
      if (distM >= 150 && distM <= 3800) {
        const placeR = clamp(58 + distM * 0.0045, 58, 80);
        const moundH = placeR > 70 ? 8.2 : 5.4;
        const moundR = placeR > 70 ? 20 : 15;
        const pagodaH = placeR > 70 ? 21.5 : 19.2;
        const hillGroup = new THREE.Group();
        hillGroup.name = 'borrowed_tiger_hill_pagoda';
        hillGroup.position.set(dirX * placeR, -0.08, dirZ * placeR);

        // Soft rounded wooded dome + flanking low shoulder ridge (authentic lush Tiger Hill profile)
        const domeGeo = new THREE.SphereGeometry(moundR, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
        const mound = new THREE.Mesh(domeGeo, hillMat);
        mound.scale.set(1.38, moundH / moundR, 1.05);
        hillGroup.add(mound);

        const shoulderGeo = new THREE.SphereGeometry(moundR * 0.78, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
        const shoulder = new THREE.Mesh(shoulderGeo, hillMat);
        shoulder.scale.set(1.25, (moundH * 0.68) / (moundR * 0.78), 1.0);
        shoulder.position.set(-dirZ * (moundR * 0.75), 0, dirX * (moundR * 0.75));
        hillGroup.add(shoulder);

        const pagoda = this.buildPagodaSilhouette(
          7,
          pagodaH,
          1.78,
          pagodaMat,
          pagodaEaveMat,
          pagodaGalleryMat,
          pagodaSpireMat,
          0.044,
        );
        pagoda.position.y = moundH * 0.92;
        hillGroup.add(pagoda);
        this.borrowedSceneryGroup.add(hillGroup);
      }
    }

    // 3. 罗汉院双塔 (Twin Song Brick Pagodas, 31.3065, 120.6296)
    //    Deduplicate if garden already builds 2+ in-garden pagodas so 双塔影园 ALWAYS shows exact Twin Pagodas!
    if (inGardenPagodaCount < 2) {
      const { distM, dirX, dirZ } = computeBearing(31.3065, 120.6296);
      if (distM >= 40 && distM <= 2200) {
        const placeR = clamp(53 + distM * 0.0058, 53, 66);
        const h = distM < 450 ? 21.2 : 18.2;
        const perpX = -dirZ;
        const perpZ = dirX;
        const twinGroup = new THREE.Group();
        twinGroup.name = 'borrowed_twin_pagodas';

        for (const side of [-1, 1]) {
          const p = this.buildPagodaSilhouette(
            7,
            h,
            1.38,
            pagodaMat,
            pagodaEaveMat,
            pagodaGalleryMat,
            pagodaSpireMat,
          );
          p.position.set(dirX * placeR + perpX * side * 3.2, -0.04, dirZ * placeR + perpZ * side * 3.2);
          twinGroup.add(p);
        }
        this.borrowedSceneryGroup.add(twinGroup);
      }
    }

    // 4. 盘门瑞光塔 (Ruiguang Pagoda, 31.2904, 120.6164)
    if (bp.gardenId !== 'shuangtaying-yuan' && bp.gardenId !== 'panmen') {
      const { distM, dirX, dirZ } = computeBearing(31.2904, 120.6164);
      if (distM >= 150 && distM <= 2500) {
        const placeR = clamp(55 + distM * 0.0048, 55, 67);
        const pagoda = this.buildPagodaSilhouette(
          7,
          21.2,
          1.88,
          pagodaMat,
          pagodaEaveMat,
          pagodaGalleryMat,
          pagodaSpireMat,
        );
        pagoda.name = 'borrowed_ruiguang_pagoda';
        pagoda.position.set(dirX * placeR, -0.04, dirZ * placeR);
        this.borrowedSceneryGroup.add(pagoda);
      }
    }

    // 5. 寒山寺普明宝塔 & 枫桥廊桥剪影 (31.3108, 120.5678)
    if (bp.gardenId !== 'hanshan-si') {
      const { distM, dirX, dirZ } = computeBearing(31.3108, 120.5678);
      if (distM >= 150 && distM <= 2800) {
        const placeR = clamp(55 + distM * 0.0048, 55, 67);
        const perpX = -dirZ;
        const perpZ = dirX;
        const hanshan = new THREE.Group();
        hanshan.name = 'borrowed_hanshan_pagoda_bridge';
        hanshan.position.set(dirX * placeR, -0.04, dirZ * placeR);

        const pagoda = this.buildPagodaSilhouette(
          5,
          19.2,
          1.72,
          pagodaMat,
          pagodaEaveMat,
          pagodaGalleryMat,
          pagodaSpireMat,
        );
        hanshan.add(pagoda);

        // Maple Bridge silhouette beside pagoda
        const bridge = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.3, 2.2), wallMat);
        bridge.position.set(perpX * 7.8, 1.2, perpZ * 7.8);
        bridge.rotation.y = Math.atan2(dirX, dirZ);
        hanshan.add(bridge);
        const bridgeRoof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 1.4, 4), roofMat);
        bridgeRoof.scale.set(1.6, 1, 0.55);
        bridgeRoof.position.set(perpX * 7.8, 2.45, perpZ * 7.8);
        bridgeRoof.rotation.y = Math.atan2(dirX, dirZ) + Math.PI / 4;
        hanshan.add(bridgeRoof);

        this.borrowedSceneryGroup.add(hanshan);
      }
    }

    // 6. 外河江南水巷街景剪影 (Outer river waterfront streetscape + authentic semicircular stone arch bridge)
    const waterfrontAngles: Record<string, number[]> = {
      canglangting: [-Math.PI / 2],
      ouyuan: [-Math.PI / 4, 0],
      tuisiyuan: [Math.PI * 0.2],
      'taying-yuan': [Math.PI * 0.72],
    };
    const angles = bp.gardenId ? waterfrontAngles[bp.gardenId] : undefined;
    if (angles) {
      const streetRadius = clamp(gardenRadius + 16, 38, 50);
      for (let idx = 0; idx < angles.length; idx++) {
        const ang = angles[idx];
        const street = new THREE.Group();
        street.name = `borrowed_waterfront_streetscape_${idx}`;
        street.position.set(Math.cos(ang) * streetRadius, -0.02, Math.sin(ang) * streetRadius);
        street.rotation.y = -ang + Math.PI / 2;

        // Outer moat ribbon sitting cleanly on outer apron
        const moat = new THREE.Mesh(new THREE.PlaneGeometry(36, 7.6), canalMat);
        moat.rotation.x = -Math.PI / 2;
        moat.position.set(0, 0.02, -4.5);
        street.add(moat);

        // Authentic Jiangnan canal-side stepped Matouqiang townhouses
        const wfBuckets = {
          wall: [] as THREE.BufferGeometry[],
          roof: [] as THREE.BufferGeometry[],
          timber: [] as THREE.BufferGeometry[],
          window: [] as THREE.BufferGeometry[],
        };
        const houses = [
          { x: -11.5, w: 6.4, h: 3.8, d: 4.3, rh: 1.25 },
          { x: -4.2, w: 6.9, h: 4.6, d: 4.6, rh: 1.42 },
          { x: 4.0, w: 7.4, h: 4.9, d: 4.7, rh: 1.50 },
          { x: 11.8, w: 6.0, h: 3.7, d: 4.1, rh: 1.22 },
        ];
        for (const hs of houses) {
          this.appendSuzhouTownhouseGeos(wfBuckets, hs.x, 0, 1.8, 0, hs.w, hs.d, hs.h, hs.rh);
        }

        // True non-intersecting semicircular stone canal arch bridge
        const archShape = new THREE.Shape();
        archShape.moveTo(-4.4, -0.1);
        archShape.lineTo(-4.4, 0.35);
        archShape.quadraticCurveTo(0, 2.55, 4.4, 0.35);
        archShape.lineTo(4.4, -0.1);
        archShape.lineTo(2.4, -0.1);
        for (let s = 0; s <= 20; s++) {
          const theta = (s / 20) * Math.PI;
          archShape.lineTo(Math.cos(theta) * 2.4, -0.1 + Math.sin(theta) * 1.15);
        }
        archShape.closePath();
        const archGeo = new THREE.ExtrudeGeometry(archShape, {
          depth: 2.2,
          bevelEnabled: true,
          bevelThickness: 0.002,
          bevelSize: 0.002,
          bevelSegments: 1,
          curveSegments: 16,
        });
        archGeo.translate(0, 0, -5.6);
        wfBuckets.wall.push(archGeo);

        if (wfBuckets.wall.length) {
          street.add(new THREE.Mesh(mergeStaticGeos(wfBuckets.wall), wallMat));
        }
        if (wfBuckets.roof.length) {
          street.add(new THREE.Mesh(mergeStaticGeos(wfBuckets.roof), roofMat));
        }
        if (wfBuckets.timber.length) {
          street.add(new THREE.Mesh(mergeStaticGeos(wfBuckets.timber), pagodaGalleryMat));
        }
        if (wfBuckets.window.length) {
          street.add(new THREE.Mesh(mergeStaticGeos(wfBuckets.window), pagodaGalleryMat));
        }

        this.borrowedSceneryGroup.add(street);
      }
    }

    // 7. 灵岩山 / 天平山峰峦塔影 (31.2648, 120.4998) — Mudu / Wuzhong western ridge silhouette
    if (bp.gardenId !== 'lingyanshansi-huayuan') {
      const { distM, dirX, dirZ } = computeBearing(31.2648, 120.4998);
      const isMuduArea =
        distM <= 8800 ||
        Boolean(district && (district.includes('木渎') || district.includes('吴中')));
      if (isMuduArea && distM >= 150) {
        const placeR = 92;
        const ridge = new THREE.Group();
        ridge.name = 'borrowed_lingyan_tianping_ridge';
        ridge.position.set(dirX * placeR, -0.82, dirZ * placeR);

        const mainPeak = new THREE.Mesh(
          new THREE.SphereGeometry(28, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
          hillMat,
        );
        mainPeak.scale.set(1.45, 25 / 28, 0.92);
        ridge.add(mainPeak);

        const perpX = -dirZ;
        const perpZ = dirX;
        const shoulderPeak = new THREE.Mesh(
          new THREE.SphereGeometry(22, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
          hillMat,
        );
        shoulderPeak.scale.set(1.3, 19 / 22, 0.85);
        shoulderPeak.position.set(perpX * 19, 0, perpZ * 19);
        ridge.add(shoulderPeak);

        const summitPagoda = this.buildPagodaSilhouette(
          7,
          12.2,
          1.05,
          pagodaMat,
          pagodaEaveMat,
          pagodaGalleryMat,
          pagodaSpireMat,
        );
        summitPagoda.position.y = 24.4;
        ridge.add(summitPagoda);

        this.borrowedSceneryGroup.add(ridge);
      }
    }

    // 8. 东方之门 / 金鸡湖现代天际线 (Gate of the Orient, 31.3186, 120.6746)
    //    Strictly limited to genuine urban Gusu / SIP sightlines within 10km — NEVER shown behind
    //    Wujiang, Tongli, Changshu, Taicang, Kunshan, Zhangjiagang, Zhouzhuang, Luzhi, Dongshan, Xishan, or Mudu!
    const nonSipDistrictOrTown =
      /吴江|同里|常熟|太仓|昆山|张家港|周庄|甪直|木渎|东山|西山|吴中|相城|虎丘|高新|震泽|黎里|盛泽|锦溪|千灯/i;
    const gardenLocText = `${bp.gardenId ?? ''} ${bp.name ?? ''} ${district ?? ''}`;
    const showEastSkyline =
      !nonSipDistrictOrTown.test(gardenLocText) &&
      Boolean(district && /姑苏|工业园区/.test(district)) &&
      (lng >= 120.61 || (district ?? '').includes('工业园区'));
    if (showEastSkyline) {
      const { distM, dirX, dirZ } = computeBearing(31.3186, 120.6746);
      if (distM >= 200 && distM <= 10000) {
        const placeR = 126;
        const perpX = -dirZ;
        const perpZ = dirX;
        const skyline = new THREE.Group();
        skyline.name = 'borrowed_gate_of_the_orient_skyline';
        skyline.position.set(dirX * placeR, -0.82, dirZ * placeR);
        skyline.rotation.y = Math.atan2(dirX, dirZ);

        // Twin tapered legs + upper sky-arch bridge of Gate of the Orient (rising 36m above 12.7m hill ridge)
        for (const side of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(3.8, 36, 4.4), cbdMat);
          leg.position.set(side * 3.8, 17.5, 0);
          leg.rotation.z = side * 0.055;
          skyline.add(leg);
        }
        const crown = new THREE.Mesh(new THREE.BoxGeometry(10.6, 7.2, 4.6), cbdMat);
        crown.position.set(0, 32.8, 0);
        skyline.add(crown);

        // Flanking Jinji Lake CBD silhouette towers
        const flanks = [
          { x: -16, h: 27, w: 4.2 },
          { x: -10, h: 23, w: 3.6 },
          { x: 11.5, h: 29, w: 4.0 },
          { x: 18, h: 24, w: 4.4 },
        ];
        for (const fl of flanks) {
          const t = new THREE.Mesh(new THREE.BoxGeometry(fl.w, fl.h, 3.8), cbdMat);
          t.position.set(fl.x, fl.h * 0.5, -2.5);
          skyline.add(t);
        }
        void perpX;
        void perpZ;
        this.borrowedSceneryGroup.add(skyline);
      }
    }

    this.setupMaterialForCsm(this.borrowedSceneryGroup);
    this.updateDistantHillsAtmosphere();
  }

  // ==========================================================================
  // Towering Perimeter Backdrop Forest (园外借绿林冠) & Lush Understory Shrubs
  // ==========================================================================

  private ensureFoliageEnhancementPack(): GardenFoliageEnhancementPack {
    if (!this.foliageEnhancementPack) {
      this.foliageEnhancementPack = createGardenFoliageEnhancementPack();
    }
    return this.foliageEnhancementPack;
  }

  private disposeBackdropAndUnderstory(releaseCsm = false) {
    if (this.contextLost) {
      this.backdropForestGroup.clear();
      this.understoryShrubsGroup.clear();
      this.urbanBackdropMats = [];
      return;
    }
    if (releaseCsm) {
      this.releaseMaterialFromCsm(this.backdropForestGroup);
      this.releaseMaterialFromCsm(this.understoryShrubsGroup);
    } else if (this.csm) {
      for (const entry of this.urbanBackdropMats) {
        this.csm.shaders.delete(entry.mat);
      }
    }
    this.urbanBackdropMats = [];
    this.clearOverlayGroup(this.backdropForestGroup);
    this.clearOverlayGroup(this.understoryShrubsGroup);
  }

  private syncBackdropForestVisibility() {
    const exploded = this.deconstruct.enabled && this.deconstruct.layerExplosion > 0.08;
    const floraHidden = this.deconstruct.enabled && !this.deconstruct.visibleLayers.flora;
    this.backdropForestGroup.visible = !exploded && !floraHidden;
    this.borrowedSceneryGroup.visible = !exploded;
    if (this.outerApronMesh) {
      this.outerApronMesh.visible = !exploded;
    }
  }

  private rebuildBackdropForest(bp: GardenBlueprint) {
    if (this.contextLost) {
      this.backdropForestGroup.clear();
      this.urbanBackdropMats = [];
      return;
    }
    if (this.csm) {
      for (const entry of this.urbanBackdropMats) {
        this.csm.shaders.delete(entry.mat);
      }
    }
    this.urbanBackdropMats = [];
    this.clearOverlayGroup(this.backdropForestGroup);

    const totalSpan = bp.gridSize * bp.cellSize;
    const half = totalSpan / 2;

    // Preserve narrow ±9.2° framing corridor ONLY for primary nearby pagodas (北寺塔 / 虎丘塔 / 瑞光塔)
    // so secondary distant skylines never carve bald green voids in perimeter panoramas!
    const primaryPagodaAzimuths: number[] = [];
    const waterfrontAzimuths: number[] = [];
    for (const ch of this.borrowedSceneryGroup.children) {
      const az = Math.atan2(ch.position.z, ch.position.x);
      if (/beisi_pagoda|tiger_hill_pagoda|ruiguang_pagoda/i.test(ch.name)) {
        primaryPagodaAzimuths.push(az);
      } else if (/waterfront/i.test(ch.name)) {
        waterfrontAzimuths.push(az);
      }
    }
    const isInAzimuthCorridor = (wx: number, wz: number, list: number[], halfWidthRad: number): boolean => {
      if (list.length === 0) return false;
      const a = Math.atan2(wz, wx);
      for (const b of list) {
        let diff = Math.abs(a - b);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        if (diff < halfWidthRad) return true;
      }
      return false;
    };

    let seedNum = bp.gridSize * 13.7;
    for (let i = 0; i < bp.id.length; i++) {
      seedNum += bp.id.charCodeAt(i) * (i + 1.3);
    }

    // 0. Authentic Suzhou Ancient-City Rooflines (姑苏粉墙黛瓦民居屋脊剪影)
    //    Nestled 7.2–14.2m outside urban perimeter walls (mountain gardens keep pure wooded ridges!)
    interface HouseFootprint {
      cx: number;
      cz: number;
      hx: number;
      hz: number;
    }
    const houseFootprints: HouseFootprint[] = [];

    if (!this.isMountainGarden(bp)) {
      const urbanBuckets = {
        wall: [] as THREE.BufferGeometry[],
        roof: [] as THREE.BufferGeometry[],
        timber: [] as THREE.BufferGeometry[],
        window: [] as THREE.BufferGeometry[],
      };

      const isSuboMuseum = bp.gardenId === 'suzhou-museum-garden';
      const slotsPerSide = Math.max(4, Math.min(7, Math.round(totalSpan / 7.8)));

      for (let side = 0; side < 4; side++) {
        // Keep I.M. Pei's northern Suzhou Museum canvas wall serene (pure emerald trees behind north wall)
        if (isSuboMuseum && side === 0) continue;

        const rotY = side === 0 ? 0 : side === 1 ? Math.PI : side === 2 ? Math.PI / 2 : -Math.PI / 2;
        const alongX = side === 0 || side === 1;

        for (let i = 0; i < slotsPerSide; i++) {
          const h0 = hash2(seedNum + side * 67.3, i * 29.7 + 3.1);
          const h1 = hash2(i * 41.1 + side * 19, seedNum + 11.3);
          const h2 = hash2(seedNum * 0.7 + i * 17.3, side * 53.9 + 5.7);

          // Leave ~10% organic courtyard garden breaks between Gusu townhouse blocks
          if (h0 < 0.10) continue;

          const frac = (i + 0.5) / slotsPerSide;
          const jitterAlong = (h1 - 0.5) * (totalSpan / slotsPerSide) * 0.24;
          const along = -half + 1.5 + frac * (totalSpan - 3.0) + jitterAlong;
          const out = half + 7.6 + h2 * 5.2;

          const wx = alongX ? along : side === 2 ? -out : out;
          const wz = side === 0 ? -out : side === 1 ? out : along;

          // Low 3.3–5.2m Gusu townhouses sit cleanly below 20m+ distant pagodas/skylines,
          // so keep all 4 urban sides continuous (skipping only dedicated outer canal waterfronts!)
          if (isInAzimuthCorridor(wx, wz, waterfrontAzimuths, 0.34)) continue;

          const hw = 5.6 + h1 * 3.4;
          const hd = 4.2 + h2 * 1.4;
          const isTwoStory = h0 > 0.44;
          const eaveH = isTwoStory ? 4.35 + h2 * 0.95 : 3.25 + h1 * 0.55;
          const ridgeH = 1.2 + h1 * 0.48;

          this.appendSuzhouTownhouseGeos(urbanBuckets, wx, -0.025, wz, rotY, hw, hd, eaveH, ridgeH);

          // Record axis-aligned world clearance footprint so trees never pierce house roofs
          houseFootprints.push({
            cx: wx,
            cz: wz,
            hx: (alongX ? hw : hd) * 0.5 + 1.65,
            hz: (alongX ? hd : hw) * 0.5 + 1.65,
          });

          // Second staggered distant lane tier for wide panoramic vistas (zero bare outer apron strips!)
          if (i % 2 === 0 && h1 > 0.22) {
            const out2 = half + 15.8 + h0 * 4.4;
            const along2 = along + (h2 - 0.5) * 4.5;
            const wx2 = alongX ? along2 : side === 2 ? -out2 : out2;
            const wz2 = side === 0 ? -out2 : side === 1 ? out2 : along2;
            if (!isInAzimuthCorridor(wx2, wz2, waterfrontAzimuths, 0.34)) {
              const hw2 = 6.0 + h2 * 3.2;
              const hd2 = 4.4 + h0 * 1.2;
              const eaveH2 = 3.6 + h1 * 1.1;
              this.appendSuzhouTownhouseGeos(urbanBuckets, wx2, -0.025, wz2, rotY, hw2, hd2, eaveH2, 1.32);
              houseFootprints.push({
                cx: wx2,
                cz: wz2,
                hx: (alongX ? hw2 : hd2) * 0.5 + 1.5,
                hz: (alongX ? hd2 : hw2) * 0.5 + 1.5,
              });
            }
          }

          // Occasional whitewashed courtyard lane connecting wall (里弄粉墙) beside townhouse
          if (h2 > 0.42) {
            const wallLen = 3.2 + h0 * 2.2;
            const sideDir = h1 > 0.5 ? 1 : -1;
            const lw = new THREE.BoxGeometry(wallLen, 2.55, 0.32);
            const lc = new THREE.BoxGeometry(wallLen + 0.12, 0.14, 0.50);
            const offsetLocal = sideDir * (hw * 0.5 + wallLen * 0.5 - 0.1);
            const zLocal = hd * 0.28;
            lw.translate(offsetLocal, 1.275, zLocal);
            lc.translate(offsetLocal, 2.60, zLocal);
            if (rotY) {
              lw.rotateY(rotY);
              lc.rotateY(rotY);
            }
            lw.translate(wx, -0.025, wz);
            lc.translate(wx, -0.025, wz);
            urbanBuckets.wall.push(lw);
            urbanBuckets.roof.push(lc);
          }
        }
      }

      if (urbanBuckets.wall.length > 0) {
        const uWallMat = new THREE.MeshStandardMaterial({ color: 0xe9e5dc, roughness: 0.9, metalness: 0 });
        const uRoofMat = new THREE.MeshStandardMaterial({ color: 0x3b444c, roughness: 0.78, metalness: 0 });
        const uTimberMat = new THREE.MeshStandardMaterial({ color: 0x47382e, roughness: 0.85, metalness: 0 });
        const uWinMat = new THREE.MeshStandardMaterial({ color: 0x2a3136, roughness: 0.45, metalness: 0.08 });

        this.urbanBackdropMats.push(
          { mat: uWallMat, role: 'wall' },
          { mat: uRoofMat, role: 'roof' },
          { mat: uTimberMat, role: 'timber' },
          { mat: uWinMat, role: 'window' },
        );

        const addUrbanMesh = (
          geos: THREE.BufferGeometry[],
          mat: THREE.MeshStandardMaterial,
          name: string,
          castShadow: boolean,
        ) => {
          if (geos.length === 0) return;
          const m = new THREE.Mesh(mergeStaticGeos(geos), mat);
          m.name = name;
          m.castShadow = castShadow;
          m.receiveShadow = true;
          this.backdropForestGroup.add(m);
        };

        addUrbanMesh(urbanBuckets.wall, uWallMat, 'urban_suzhou_walls', false);
        addUrbanMesh(urbanBuckets.roof, uRoofMat, 'urban_suzhou_roofs', false);
        addUrbanMesh(urbanBuckets.timber, uTimberMat, 'urban_suzhou_timber', false);
        addUrbanMesh(urbanBuckets.window, uWinMat, 'urban_suzhou_windows', false);
      }
    }

    const insideAnyHouse = (wx: number, wz: number): boolean => {
      for (const f of houseFootprints) {
        if (Math.abs(wx - f.cx) < f.hx && Math.abs(wz - f.cz) < f.hz) return true;
      }
      return false;
    };

    interface TreePlacement {
      x: number;
      y: number;
      z: number;
      ry: number;
      rx: number;
      rz: number;
      sx: number;
      sy: number;
      sz: number;
      accent: boolean;
      toneSeed: number;
    }

    const placements: TreePlacement[] = [];
    const innerPerSide = Math.max(5, Math.min(9, Math.round(totalSpan / 6.2)));
    const outerPerSide = innerPerSide + 1;

    const pushCandidate = (
      x: number,
      z: number,
      isOuter: boolean,
      idxSeed: number,
    ) => {
      if (placements.length >= 96) return;
      // Keep a crisp ±9.2° framing window strictly for primary nearby pagodas (only skip outer taller trees inside window)
      if (isOuter && isInAzimuthCorridor(x, z, primaryPagodaAzimuths, 0.16)) return;
      if (!isOuter && isInAzimuthCorridor(x, z, primaryPagodaAzimuths, 0.12)) return;
      if (insideAnyHouse(x, z)) return;
      // Avoid tight overlap with existing backdrop trunks
      for (const p of placements) {
        const dx = p.x - x;
        const dz = p.z - z;
        if (dx * dx + dz * dz < 8.0) return;
      }
      const r0 = hash2(seedNum + idxSeed * 7.13, x * 0.37 + z * 0.51);
      const r1 = hash2(z * 0.43 - seedNum, idxSeed * 11.7 + x * 0.29);
      const r2 = hash2(x * 0.61 + idxSeed * 3.1, z * 0.59 + seedNum * 0.5);

      const baseScale = isOuter ? 1.02 + r0 * 0.30 : 0.84 + r0 * 0.30;
      const sx = baseScale * (0.94 + r1 * 0.16);
      const sy = baseScale * (isOuter ? 1.0 + r2 * 0.18 : 0.90 + r2 * 0.22);
      const sz = baseScale * (0.94 + r2 * 0.16);

      placements.push({
        x,
        y: -0.04,
        z,
        ry: r1 * Math.PI * 2,
        rx: (r0 - 0.5) * 0.06,
        rz: (r2 - 0.5) * 0.06,
        sx,
        sy,
        sz,
        accent: r2 > 0.67,
        toneSeed: r0,
      });
    };

    // Staggered dual forest ring outside all 4 perimeter walls (N, S, W, E)
    for (let side = 0; side < 4; side++) {
      // Inner lush row hugging just beyond the garden perimeter wall (4.35..6.3m)
      for (let i = 0; i < innerPerSide; i++) {
        const frac = (i + 0.5) / innerPerSide;
        const jitterAlong = (hash2(seedNum + side * 31, i * 19.3) - 0.5) * (totalSpan / innerPerSide) * 0.42;
        const along = -half + frac * totalSpan + jitterAlong;
        const out = half + 4.35 + hash2(i * 23.7 + side, seedNum + 4.1) * 1.95;

        const wx = side === 0 || side === 1 ? along : side === 2 ? -out : out;
        const wz = side === 0 ? -out : side === 1 ? out : along;
        pushCandidate(wx, wz, false, side * 100 + i);
      }

      // Outer towering crown tier (12.6..16.8m behind townhouses or 7.1..10.4m in mountain/gaps)
      const hasUrbanRow = houseFootprints.length > 0 && !(bp.gardenId === 'suzhou-museum-garden' && side === 0);
      for (let i = 0; i < outerPerSide; i++) {
        const frac = (i + 0.15) / outerPerSide;
        const jitterAlong = (hash2(seedNum + side * 53 + 7, i * 29.1) - 0.5) * (totalSpan / outerPerSide) * 0.38;
        const along = -half - 2.2 + frac * (totalSpan + 4.4) + jitterAlong;
        const out = hasUrbanRow
          ? half + 11.4 + hash2(i * 37.3 + side * 5, seedNum + 13.7) * 5.2
          : half + 7.1 + hash2(i * 37.3 + side * 5, seedNum + 13.7) * 3.3;

        const wx = side === 0 || side === 1 ? along : side === 2 ? -out : out;
        const wz = side === 0 ? -out : side === 1 ? out : along;
        pushCandidate(wx, wz, true, 500 + side * 100 + i);
      }
    }

    // 4 Corner anchor clusters + outer diagonal wooded pockets closing panoramic skyline gaps
    const cornerSigns: Array<[number, number]> = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];
    cornerSigns.forEach(([sxSign, szSign], idx) => {
      const h = hash2(seedNum + idx * 41.3, 17.9);
      const cx = sxSign * (half + 4.6 + h * 1.9);
      const cz = szSign * (half + 4.6 + hash2(idx * 29.7, seedNum) * 1.9);
      pushCandidate(cx, cz, true, 900 + idx);
      pushCandidate(sxSign * (half + 10.2 + h * 2.5), szSign * (half + 9.8 + (1 - h) * 2.4), true, 920 + idx);
    });

    if (placements.length === 0) {
      this.setupMaterialForCsm(this.backdropForestGroup);
      this.syncUrbanBackdropAtmosphere();
      this.syncBackdropForestVisibility();
      return;
    }

    const pack = this.ensureFoliageEnhancementPack();
    const dummy = new THREE.Object3D();
    const tone = new THREE.Color();

    // 1. All backdrop trunks in 1 instanced draw call
    const trunkInst = new THREE.InstancedMesh(
      pack.backdropTrunkGeometry,
      pack.backdropTrunkMaterial,
      placements.length,
    );
    trunkInst.name = 'backdrop_forest_trunks';
    trunkInst.castShadow = false;
    trunkInst.receiveShadow = true;

    const mainTrees: TreePlacement[] = [];
    const accentTrees: TreePlacement[] = [];
    placements.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(t.rx, t.ry, t.rz);
      dummy.scale.set(t.sx, t.sy, t.sz);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      const bShade = 0.84 + t.toneSeed * 0.28;
      tone.setRGB(bShade, bShade * 0.98, bShade * 0.94);
      trunkInst.setColorAt(i, tone);
      if (t.accent) accentTrees.push(t);
      else mainTrees.push(t);
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    if (trunkInst.instanceColor) trunkInst.instanceColor.needsUpdate = true;
    this.backdropForestGroup.add(trunkInst);

    // 2. Evergreen ancient camphor canopies in 1 instanced draw call
    if (mainTrees.length > 0) {
      const mainInst = new THREE.InstancedMesh(
        pack.backdropCanopyGeometry,
        pack.backdropCanopyMaterial,
        mainTrees.length,
      );
      mainInst.name = 'backdrop_forest_camphor';
      mainInst.castShadow = false;
      mainInst.receiveShadow = true;
      mainTrees.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(t.rx, t.ry, t.rz);
        dummy.scale.set(t.sx, t.sy, t.sz);
        dummy.updateMatrix();
        mainInst.setMatrixAt(i, dummy.matrix);
        const lum = 0.82 + t.toneSeed * 0.30;
        const warm = hash2(t.x, t.z) * 0.12 - 0.05;
        tone.setRGB(lum + warm, lum * 1.03, lum - warm * 0.6);
        mainInst.setColorAt(i, tone);
      });
      mainInst.instanceMatrix.needsUpdate = true;
      if (mainInst.instanceColor) mainInst.instanceColor.needsUpdate = true;
      this.backdropForestGroup.add(mainInst);
    }

    // 3. Deciduous accent maple/ginkgo canopies in 1 instanced draw call
    if (accentTrees.length > 0) {
      const accentInst = new THREE.InstancedMesh(
        pack.backdropAccentCanopyGeometry,
        pack.backdropAccentCanopyMaterial,
        accentTrees.length,
      );
      accentInst.name = 'backdrop_forest_accent';
      accentInst.castShadow = false;
      accentInst.receiveShadow = true;
      accentTrees.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(t.rx, t.ry, t.rz);
        dummy.scale.set(t.sx, t.sy, t.sz);
        dummy.updateMatrix();
        accentInst.setMatrixAt(i, dummy.matrix);
        const lum = 0.86 + t.toneSeed * 0.26;
        const shift = hash2(t.z, t.x);
        tone.setRGB(lum * (0.96 + shift * 0.14), lum * (1.02 - shift * 0.08), lum * 0.88);
        accentInst.setColorAt(i, tone);
      });
      accentInst.instanceMatrix.needsUpdate = true;
      if (accentInst.instanceColor) accentInst.instanceColor.needsUpdate = true;
      this.backdropForestGroup.add(accentInst);
    }

    this.setupMaterialForCsm(this.backdropForestGroup);
    this.syncFoliageEnhancementAtmosphere();
    this.syncUrbanBackdropAtmosphere();
    this.syncBackdropForestVisibility();
  }

  private rebuildUnderstoryShrubs(bp: GardenBlueprint) {
    if (this.contextLost) {
      this.understoryShrubsGroup.clear();
      return;
    }
    this.clearOverlayGroup(this.understoryShrubsGroup);

    const cell = bp.cellSize;
    const totalSpan = bp.gridSize * cell;
    const half = totalSpan / 2;
    const maxCount = bp.gridSize <= 20 ? 44 : bp.gridSize <= 30 ? 58 : 66;

    // Precompute strict exclusion zones (moon gates, lattice windows, viewpoints, buildings, walkways)
    const apertureCenters: Array<{ x: number; z: number; rSq: number }> = [];
    const walkwayCenters: Array<{ x: number; z: number; rSq: number }> = [];
    const solidBoxes: Array<{ x: number; z: number; cos: number; sin: number; hx: number; hz: number }> = [];

    for (const el of bp.elements) {
      if (el.kind === 'gate_moon' || el.kind === 'gate_begonia' || el.kind === 'wall_lattice') {
        apertureCenters.push({ x: el.x, z: el.z, rSq: 2.35 * 2.35 });
      }
      if (
        el.kind === 'bridge_arch' ||
        el.kind === 'bridge_zigzag' ||
        el.kind === 'corridor_straight' ||
        el.kind === 'corridor_corner' ||
        el.kind === 'corridor_water' ||
        el.kind === 'stepping_stones'
      ) {
        walkwayCenters.push({ x: el.x, z: el.z, rSq: 1.75 * 1.75 });
      }
      const ext = SOLID_BOX_EXTENTS[el.kind];
      if (ext) {
        const sc = el.scale || 1;
        const rad = -(el.rotation * Math.PI) / 180;
        const isWall = el.kind === 'wall_white' || el.kind === 'wall_lattice';
        solidBoxes.push({
          x: el.x,
          z: el.z,
          cos: Math.cos(rad),
          sin: Math.sin(rad),
          hx: ext[0] * sc + (isWall ? 0.38 : 0.56),
          hz: ext[1] * sc + (isWall ? 0.78 : 0.56),
        });
      }
    }

    // Viewpoint camera lens & near-foreground sightline guard
    const vpGuards = bp.viewpoints.map((vp) => {
      const [px, , pz] = vp.cameraPos;
      const [tx, , tz] = vp.lookAt;
      const dx = tx - px;
      const dz = tz - pz;
      const len = Math.hypot(dx, dz) || 1;
      return { px, pz, dirX: dx / len, dirZ: dz / len };
    });

    interface ShrubPlacement {
      x: number;
      y: number;
      z: number;
      ry: number;
      sx: number;
      sy: number;
      sz: number;
      accent: boolean;
      toneSeed: number;
    }

    const placed: ShrubPlacement[] = [];

    const tryAddShrub = (wx: number, wz: number, preferAccent: boolean, sizeBias = 1.0) => {
      if (placed.length >= maxCount) return;
      if (Math.abs(wx) > half - 0.75 || Math.abs(wz) > half - 0.75) return;

      const { row, col } = worldToGrid(wx, wz, bp.gridSize, cell);
      const centerType = bp.terrain[row]?.[col];
      if (centerType !== 'moss' && centerType !== 'mound' && centerType !== 'ground') return;

      // Never spill onto paved paths or float over open water
      let waterNeighbors = 0;
      const checkOffsets: Array<[number, number]> = [
        [0.48, 0],
        [-0.48, 0],
        [0, 0.48],
        [0, -0.48],
      ];
      for (const [ox, oz] of checkOffsets) {
        const g = worldToGrid(wx + ox, wz + oz, bp.gridSize, cell);
        const t = bp.terrain[g.row]?.[g.col];
        if (t === 'paving' || t === 'path') return;
        if (t === 'water') waterNeighbors++;
      }
      if (waterNeighbors >= 2) return;

      for (const a of apertureCenters) {
        const dx = wx - a.x;
        const dz = wz - a.z;
        if (dx * dx + dz * dz < a.rSq) return;
      }
      for (const w of walkwayCenters) {
        const dx = wx - w.x;
        const dz = wz - w.z;
        if (dx * dx + dz * dz < w.rSq) return;
      }
      for (const b of solidBoxes) {
        const dx = wx - b.x;
        const dz = wz - b.z;
        const lx = dx * b.cos - dz * b.sin;
        const lz = dx * b.sin + dz * b.cos;
        if (Math.abs(lx) < b.hx && Math.abs(lz) < b.hz) return;
      }
      for (const vp of vpGuards) {
        const dx = wx - vp.px;
        const dz = wz - vp.pz;
        const distSq = dx * dx + dz * dz;
        if (distSq < 2.6 * 2.6) return;
        const proj = dx * vp.dirX + dz * vp.dirZ;
        if (proj > 0.3 && proj < 3.6) {
          const perpSq = distSq - proj * proj;
          if (perpSq < 1.25 * 1.25) return;
        }
      }
      for (const p of placed) {
        const dx = wx - p.x;
        const dz = wz - p.z;
        if (dx * dx + dz * dz < 1.3 * 1.3) return;
      }

      const gy = sampleTerrainElevation(bp.terrain, bp.gridSize, cell, wx, wz);
      const h0 = hash2(wx * 4.3 + 1.7, wz * 5.1 - 2.3);
      const h1 = hash2(wz * 3.7 + 8.9, wx * 6.3 + 0.5);
      const baseSc = (0.64 + h0 * 0.38) * sizeBias;
      const accent = preferAccent ? h1 > 0.25 : h1 > 0.62;

      placed.push({
        x: wx,
        y: gy - 0.03,
        z: wz,
        ry: h1 * Math.PI * 2,
        sx: baseSc * (0.94 + h1 * 0.16),
        sy: baseSc * (accent ? 0.92 + h0 * 0.32 : 0.96 + h0 * 0.36),
        sz: baseSc * (0.94 + (1 - h1) * 0.16),
        accent,
        toneSeed: h0,
      });
    };

    // Priority 1: Lush shrubs hugging rockery bases & skirts (叠山衬绿)
    for (const el of bp.elements) {
      if (
        el.kind === 'rock_taihu_peak' ||
        el.kind === 'rock_yellow_hill' ||
        el.kind === 'rock_cave' ||
        el.kind === 'rock_scatter'
      ) {
        const sc = el.scale || 1;
        const baseRad =
          el.kind === 'rock_yellow_hill'
            ? 2.25 * sc
            : el.kind === 'rock_cave'
              ? 2.0 * sc
              : el.kind === 'rock_taihu_peak'
                ? 1.45 * sc
                : 1.25 * sc;
        const count = el.kind === 'rock_scatter' ? 2 : 3;
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2 + hash2(el.x, el.z + i * 7) * 1.1;
          const dist = baseRad * (0.86 + hash2(i * 11, el.x * 2) * 0.26);
          tryAddShrub(el.x + Math.cos(ang) * dist, el.z + Math.sin(ang) * dist, i % 2 === 1, 1.04);
        }
      }
    }

    // Priority 2: Courtyard white-wall skirts & corners (粉墙映翠丛)
    for (const el of bp.elements) {
      if (el.kind === 'wall_white') {
        const rad = (el.rotation * Math.PI) / 180;
        const nx = -Math.sin(rad);
        const nz = Math.cos(rad);
        const tx = Math.cos(rad);
        const tz = Math.sin(rad);
        const side = hash2(el.x * 2.1, el.z * 3.3) > 0.5 ? 1 : -1;
        const along = (hash2(el.z * 1.7, el.x * 4.1) - 0.5) * 2.1;
        tryAddShrub(el.x + tx * along + nx * side * 1.24, el.z + tz * along + nz * side * 1.24, false, 1.04);
      } else if (
        el.kind === 'bridge_arch' ||
        el.kind === 'bridge_zigzag' ||
        el.kind === 'waterside_lounge' ||
        el.kind === 'pavilion_hex' ||
        el.kind === 'pavilion_square'
      ) {
        const rad = (el.rotation * Math.PI) / 180;
        for (const side of [-1, 1]) {
          const sxPos = el.x + Math.cos(rad) * 2.35 * side - Math.sin(rad) * 1.55;
          const szPos = el.z - Math.sin(rad) * 2.35 * side + Math.cos(rad) * 1.55;
          tryAddShrub(sxPos, szPos, true, 0.96);
        }
      }
    }

    // Priority 3: Soft natural pond-bank pockets & tree-base understory drifts
    for (let r = 1; r < bp.gridSize - 1 && placed.length < maxCount; r++) {
      for (let c = 1; c < bp.gridSize - 1 && placed.length < maxCount; c++) {
        const cur = bp.terrain[r][c];
        if (cur !== 'moss' && cur !== 'mound' && cur !== 'ground') continue;
        const touchesWater =
          bp.terrain[r - 1][c] === 'water' ||
          bp.terrain[r + 1][c] === 'water' ||
          bp.terrain[r][c - 1] === 'water' ||
          bp.terrain[r][c + 1] === 'water';
        if (!touchesWater) continue;
        const h = hash2(r * 37.3 + 5.1, c * 43.7 - 3.9);
        if (h < 0.62) continue;
        const wpos = gridToWorld(r, c, bp.gridSize, cell);
        tryAddShrub(
          wpos.x + (h - 0.78) * cell * 0.7,
          wpos.z + (hash2(c * 17, r * 29) - 0.5) * cell * 0.55,
          h > 0.80,
          0.95,
        );
      }
    }

    // Priority 4: Multi-layered understory tucked beneath specimen garden trees
    for (const el of bp.elements) {
      if (placed.length >= maxCount) break;
      if (
        el.kind === 'tree_pine' ||
        el.kind === 'tree_willow' ||
        el.kind === 'tree_maple' ||
        el.kind === 'tree_osmanthus' ||
        el.kind === 'tree_plum' ||
        el.kind === 'bamboo_grove'
      ) {
        const ang = hash2(el.x * 5.7, el.z * 7.1) * Math.PI * 2;
        const dist = 1.05 + hash2(el.z * 3.1, el.x * 2.9) * 0.55;
        tryAddShrub(el.x + Math.cos(ang) * dist, el.z + Math.sin(ang) * dist, true, 0.92);
      }
    }

    if (placed.length === 0) return;

    const pack = this.ensureFoliageEnhancementPack();
    const dummy = new THREE.Object3D();
    const tone = new THREE.Color();

    const mainShrubs = placed.filter((s) => !s.accent);
    const accentShrubs = placed.filter((s) => s.accent);

    if (mainShrubs.length > 0) {
      const mainInst = new THREE.InstancedMesh(
        pack.lushShrubGeometry,
        pack.lushShrubMaterial,
        mainShrubs.length,
      );
      mainInst.name = 'understory_shrubs_boxwood';
      mainInst.castShadow = false;
      mainInst.receiveShadow = true;
      mainShrubs.forEach((s, i) => {
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, s.ry, 0);
        dummy.scale.set(s.sx, s.sy, s.sz);
        dummy.updateMatrix();
        mainInst.setMatrixAt(i, dummy.matrix);
        const lum = 0.84 + s.toneSeed * 0.28;
        tone.setRGB(lum * 0.96, lum * 1.04, lum * 0.92);
        mainInst.setColorAt(i, tone);
      });
      mainInst.instanceMatrix.needsUpdate = true;
      if (mainInst.instanceColor) mainInst.instanceColor.needsUpdate = true;
      this.understoryShrubsGroup.add(mainInst);
    }

    if (accentShrubs.length > 0) {
      const accentInst = new THREE.InstancedMesh(
        pack.lushShrubAccentGeometry,
        pack.lushShrubAccentMaterial,
        accentShrubs.length,
      );
      accentInst.name = 'understory_shrubs_accent';
      accentInst.castShadow = false;
      accentInst.receiveShadow = true;
      accentShrubs.forEach((s, i) => {
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, s.ry, 0);
        dummy.scale.set(s.sx, s.sy, s.sz);
        dummy.updateMatrix();
        accentInst.setMatrixAt(i, dummy.matrix);
        const lum = 0.88 + s.toneSeed * 0.24;
        tone.setRGB(lum * 1.02, lum * 1.04, lum * 0.94);
        accentInst.setColorAt(i, tone);
      });
      accentInst.instanceMatrix.needsUpdate = true;
      if (accentInst.instanceColor) accentInst.instanceColor.needsUpdate = true;
      this.understoryShrubsGroup.add(accentInst);
    }

    this.setupMaterialForCsm(this.understoryShrubsGroup);
    this.syncFoliageEnhancementAtmosphere();
  }

  private syncFoliageEnhancementAtmosphere() {
    if (!this.foliageEnhancementPack) return;
    const { season, weather } = this.atmosphere;
    const isRain = weather === 'rain';
    const isSnow = weather === 'snow';
    const {
      backdropTrunkMaterial,
      backdropCanopyMaterial,
      backdropAccentCanopyMaterial,
      lushShrubMaterial,
      lushShrubAccentMaterial,
    } = this.foliageEnhancementPack;

    backdropTrunkMaterial.color.setHex(isSnow ? 0x5c5852 : isRain ? 0x352c24 : 0x4b3f34);
    backdropTrunkMaterial.roughness = isRain ? 0.56 : 0.92;

    if (season === 'spring') {
      backdropCanopyMaterial.color.setHex(0x426c34);
      backdropAccentCanopyMaterial.color.setHex(0x6f9944);
      lushShrubMaterial.color.setHex(0x3f6932);
      lushShrubAccentMaterial.color.setHex(0xe8f2d4);
    } else if (season === 'summer') {
      backdropCanopyMaterial.color.setHex(0x2f5427);
      backdropAccentCanopyMaterial.color.setHex(0x487236);
      lushShrubMaterial.color.setHex(0x305528);
      lushShrubAccentMaterial.color.setHex(0xd2e4c4);
    } else if (season === 'autumn') {
      backdropCanopyMaterial.color.setHex(0x456232);
      backdropAccentCanopyMaterial.color.setHex(0xc65c34);
      lushShrubMaterial.color.setHex(0x4c6230);
      lushShrubAccentMaterial.color.setHex(0xe2c48c);
    } else {
      backdropCanopyMaterial.color.setHex(isSnow ? 0x62736b : 0x374c34);
      backdropAccentCanopyMaterial.color.setHex(isSnow ? 0x9aa6a8 : 0x7b6a55);
      lushShrubMaterial.color.setHex(isSnow ? 0x67786e : 0x3a4f34);
      lushShrubAccentMaterial.color.setHex(isSnow ? 0xc2cec8 : 0xa6b298);
    }

    const leafRough = isRain ? 0.42 : 0.76;
    backdropCanopyMaterial.roughness = leafRough;
    backdropAccentCanopyMaterial.roughness = isRain ? 0.40 : 0.74;
    lushShrubMaterial.roughness = leafRough;
    lushShrubAccentMaterial.roughness = isRain ? 0.40 : 0.74;
  }

  // ==========================================================================
  // Procedural IBL & Atmosphere: TimeOfDay + Season + Weather
  // ==========================================================================

  private updateEnvironmentIBL(envIntensity: number) {
    if (this.contextLost || !this.pmremGenerator) return;
    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(12, 20, 14);
    const envMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: ENV_IBL_FRAGMENT_SHADER,
      uniforms: {
        uZenithColor: { value: this.skyUniforms.uZenithColor.value },
        uHorizonColor: { value: this.skyUniforms.uHorizonColor.value },
        uGroundColor: { value: this.skyUniforms.uGroundColor.value },
        uSunDir: { value: this.skyUniforms.uSunDir.value },
        uSunGlowColor: { value: this.skyUniforms.uSunGlowColor.value },
        uSunGlowStrength: { value: this.skyUniforms.uSunGlowStrength.value },
        uMistFactor: { value: this.skyUniforms.uMistFactor.value },
        uNightClear: { value: this.skyUniforms.uNightClear.value },
        uMoonDir: { value: this.skyUniforms.uMoonDir.value },
        uTime: { value: this.skyUniforms.uTime.value },
      },
      side: THREE.BackSide,
    });
    const envMesh = new THREE.Mesh(envGeo, envMat);
    envScene.add(envMesh);

    const nextTarget = this.pmremGenerator.fromScene(envScene, 0.04);

    // Immediately dispose temporary env-scene geometry & material
    envGeo.dispose();
    envMat.dispose();

    // Dispose previous envTarget before replacing
    if (this.envTarget) {
      this.envTarget.dispose();
    }
    this.envTarget = nextTarget;
    this.scene.environment = nextTarget.texture;
    this.scene.environmentIntensity = envIntensity;
  }

  private applyAtmosphereVisuals() {
    const { timeOfDay, season, weather } = this.atmosphere;
    const hasSnow = weather === 'snow';
    const isRain = weather === 'rain';
    const isMist = weather === 'mist';
    const isNight = timeOfDay === 'night';
    const isMorning = timeOfDay === 'morning';
    const isSunset = timeOfDay === 'sunset';

    const blendColorA = new THREE.Color();
    const blendColorB = new THREE.Color();
    const blendHex = (baseHex: number, targetHex: number, alpha: number): number =>
      blendColorA.setHex(baseHex).lerp(blendColorB.setHex(targetHex), alpha).getHex();

    // 1. Base Time-of-Day Physical Lighting (crisp overhead bright noon > warm rose-gold low-angle
    // dawn > golden-amber dusk > readable moonlit night with opposite-side sky rim fill!)
    let zenithHex = 0x5490d4;
    let horizonHex = 0xdbeaf6;
    let groundHex = 0x6a8066;
    let fogDensity = 0.0026;
    let sunHex = 0xfffef8;
    let sunGlowHex = 0xfffef2;
    let sunGlowStrength = 0.6;
    let sunIntensity = 3.38;
    let sunPos: [number, number, number] = [20, 48, 16];
    let hemiSky = 0xdbf0fc;
    let hemiGround = 0x465848;
    let hemiInt = 0.63;
    let fillHex = 0xb2d4f4;
    let fillInt = 0.27;
    let fillPos: [number, number, number] = [-24, 18, -20];
    let nightLightInt = 0;
    let exposure = 0.94;
    let envIntensity = 0.57;
    let mistFactor = 0.14;

    if (isMorning) {
      zenithHex = 0x7a92b4;
      horizonHex = 0xf0d9c3;
      groundHex = 0x746b56;
      fogDensity = 0.0038;
      sunHex = 0xffc482;
      sunGlowHex = 0xffce90;
      sunGlowStrength = 0.98;
      sunIntensity = 2.58;
      sunPos = [44, 15, 22];
      hemiSky = 0xf0d9c4;
      hemiGround = 0x5a4f40;
      hemiInt = 0.54;
      fillHex = 0xd8cab8;
      fillInt = 0.23;
      fillPos = [-30, 18, -18];
      exposure = 0.86;
      envIntensity = 0.5;
      mistFactor = 0.25;
    } else if (isSunset) {
      zenithHex = 0x4b6288;
      horizonHex = 0xe3af8d;
      groundHex = 0x4d3f39;
      fogDensity = 0.0042;
      sunHex = 0xff9a58;
      sunGlowHex = 0xffa668;
      sunGlowStrength = 1.12;
      sunIntensity = 2.6;
      sunPos = [-36, 15, 18];
      hemiSky = 0xe8bc9e;
      hemiGround = 0x443934;
      hemiInt = 0.55;
      fillHex = 0x8ea0c0;
      fillInt = 0.24;
      fillPos = [28, 18, -18];
      nightLightInt = 2.4;
      exposure = 0.92;
      envIntensity = 0.53;
      mistFactor = 0.25;
    } else if (isNight) {
      zenithHex = 0x152846;
      horizonHex = 0x2c486e;
      groundHex = 0x25374e;
      fogDensity = 0.0046;
      sunHex = 0xa2ccf6;
      sunGlowHex = 0xb2d8fa;
      sunGlowStrength = 0.46;
      sunIntensity = 1.02;
      sunPos = [-22, 32, -18];
      hemiSky = 0x446794;
      hemiGround = 0x39536e;
      hemiInt = 0.79;
      fillHex = 0x628ec0;
      fillInt = 0.44;
      // Place fill light opposite moonlight so back-lit framing walls & lattices stay readable!
      fillPos = [24, 18, 20];
      nightLightInt = 3.6;
      exposure = 1.18;
      envIntensity = 0.58;
      mistFactor = 0.24;
    }

    // 2. Time-of-Day-Aware Weather Modifiers:
    // Preserves physical ordering snow > mist > clear > rain AND noon > morning > sunset > night
    // while keeping every night & night-rain state readable (luma >= 20) without mist/snow overexposure.
    if (isRain) {
      if (isNight) {
        zenithHex = 0x142440;
        horizonHex = 0x2a4568;
        groundHex = 0x243750;
        fogDensity += 0.0034;
        // r16 A1: night rain must stay darker than clear night (state-level 晴>雨 at every VP·season);
        // the R15 ambient/exposure boost made night rain brighter than night clear. The fog/sky veil is
        // brighter than the moonlit scene, so its colour, density, moonlight and exposure are pulled
        // down; the shallow ambient cut keeps dark courtyards above luma 25 (r16 A3).
        sunIntensity = Math.max(0.78, sunIntensity * 0.82);
        sunGlowStrength *= 0.24;
        hemiInt = Math.max(0.74, hemiInt * 0.95);
        fillInt = Math.max(0.41, fillInt * 0.95);
        envIntensity = Math.max(0.5, envIntensity * 0.95);
        mistFactor = 0.39;
        exposure = 1.09;
      } else if (isSunset) {
        zenithHex = 0x354254;
        horizonHex = 0x5e6876;
        groundHex = 0x30363b;
        sunHex = 0xcaa692;
        sunGlowHex = 0xb89684;
        hemiSky = 0x747e8a;
        hemiGround = 0x2f343a;
        fillHex = 0x5e6a7a;
        fogDensity += 0.0054;
        sunIntensity *= 0.42;
        sunGlowStrength *= 0.16;
        hemiInt *= 0.8;
        fillInt *= 0.82;
        envIntensity *= 0.66;
        mistFactor = 0.54;
        exposure = 0.85;
      } else if (isMorning) {
        zenithHex = 0x6a676c;
        horizonHex = 0xa4948a;
        groundHex = 0x48433e;
        sunHex = 0xe8ceb8;
        sunGlowHex = 0xd8c0ae;
        hemiSky = 0xb2a094;
        hemiGround = 0x463f38;
        fillHex = 0x9c8e86;
        fogDensity += 0.0056;
        sunIntensity *= 0.43;
        sunGlowStrength *= 0.18;
        hemiInt *= 0.8;
        fillInt *= 0.82;
        envIntensity *= 0.62;
        mistFactor = 0.54;
        exposure = 0.79;
      } else {
        zenithHex = 0x62798a;
        horizonHex = 0x9eb5c6;
        groundHex = 0x4c5a5e;
        sunHex = 0xdcecf8;
        sunGlowHex = 0xd0e2f0;
        hemiSky = 0xa8becc;
        hemiGround = 0x445156;
        fillHex = 0x8ba4b8;
        fogDensity += 0.0054;
        sunIntensity *= 0.48;
        sunGlowStrength *= 0.2;
        hemiInt *= 0.86;
        fillInt *= 0.88;
        envIntensity *= 0.68;
        mistFactor = 0.54;
        exposure = 0.88;
      }
    } else if (isMist) {
      // Soft luminous Jiangnan mist scatter: reliable lift (+5..+16 over clear on every close-up wall)
      // while staying cleanly below snow across vistas and never blowing out white plaster.
      if (isNight) {
        zenithHex = 0x1b3048;
        horizonHex = 0x35536b;
        groundHex = 0x283c4e;
        hemiSky = 0x527894;
        hemiGround = 0x405b6e;
        fillHex = 0x6e98b8;
        fogDensity += 0.0052;
        // r16 A2: lift night mist so 晴→烟岚 stays distinguishable at night (wMin >= 2.0);
        // moonlight-lit plaster walls (松梅小圃/v1) barely responded to ambient alone, so the direct
        // moonlight term is kept near the clear-night value instead of being cut by 12%.
        sunIntensity *= 0.97;
        sunGlowStrength *= 0.44;
        hemiInt *= 1.34;
        fillInt *= 1.4;
        envIntensity *= 1.15;
        mistFactor = 0.62;
        exposure = 1.26;
      } else if (isSunset) {
        zenithHex = 0x9098a6;
        horizonHex = 0xd0bab0;
        groundHex = 0x82766e;
        hemiSky = 0xdac6ba;
        hemiGround = 0x8a7e76;
        fillHex = 0xceb9ad;
        fogDensity += 0.0038;
        sunIntensity *= 0.8;
        sunGlowStrength *= 0.42;
        hemiInt *= 1.34;
        fillInt *= 1.42;
        envIntensity *= 1.05;
        mistFactor = 0.6;
        exposure = 0.93;
      } else if (isMorning) {
        zenithHex = 0xb6aaa4;
        horizonHex = 0xe0cebe;
        groundHex = 0x8a8278;
        sunHex = 0xfad09e;
        sunGlowHex = 0xf6d3a8;
        hemiSky = 0xe8d6c8;
        hemiGround = 0x8e867c;
        fillHex = 0xdcccbd;
        fogDensity += 0.0038;
        sunIntensity *= 0.8;
        sunGlowStrength *= 0.42;
        hemiInt *= 1.34;
        fillInt *= 1.42;
        envIntensity *= 1.05;
        mistFactor = 0.6;
        exposure = 0.88;
      } else {
        zenithHex = 0x98b4c8;
        horizonHex = 0xc6dee8;
        groundHex = 0x849498;
        hemiSky = 0xd8eaf2;
        hemiGround = 0x8c9aa0;
        fillHex = 0xc8deea;
        fogDensity += 0.0038;
        sunIntensity *= 0.82;
        sunGlowStrength *= 0.44;
        hemiInt *= 1.32;
        fillInt *= 1.4;
        envIntensity *= 1.05;
        mistFactor = 0.6;
        exposure = 0.94;
      }
    } else if (hasSnow) {
      // Bright snow-blanket albedo bounce + crisp winter sky reflection (brightest weather across vistas, < 160 cap!)
      if (isNight) {
        zenithHex = 0x1a2d4c;
        horizonHex = 0x355076;
        groundHex = 0x354860;
        hemiSky = 0x5275a2;
        hemiGround = 0x465d78;
        fillHex = 0x7499ca;
        fogDensity += 0.0054;
        sunIntensity *= 1.08;
        // r16 A2: keep snow clearly above the lifted night mist (聚沙园/v1 snow>mist margin)
        hemiInt *= 1.47;
        fillInt *= 1.54;
        envIntensity *= 1.3;
        mistFactor = 0.42;
        exposure = 1.27;
      } else if (isSunset) {
        zenithHex = 0x9698ae;
        horizonHex = 0xe8d0c4;
        groundHex = 0xd4ccd0;
        hemiSky = 0xeee0d6;
        hemiGround = 0xc2b8be;
        fillHex = 0xdaccd8;
        fogDensity += 0.0066;
        sunIntensity *= 0.88;
        sunGlowStrength *= 0.62;
        hemiInt *= 1.44;
        fillInt *= 1.5;
        envIntensity *= 1.08;
        mistFactor = 0.46;
        exposure = 0.96;
      } else if (isMorning) {
        zenithHex = 0xb2b6c8;
        horizonHex = 0xf4e4d6;
        groundHex = 0xd4ccc8;
        sunHex = 0xffce94;
        sunGlowHex = 0xffd6a2;
        hemiSky = 0xf4e4d6;
        hemiGround = 0xc6beb6;
        fillHex = 0xe2d4c8;
        fogDensity += 0.0066;
        sunIntensity *= 0.84;
        sunGlowStrength *= 0.6;
        hemiInt *= 1.4;
        fillInt *= 1.46;
        envIntensity *= 1.05;
        mistFactor = 0.46;
        exposure = 0.88;
      } else {
        zenithHex = 0xa2bce0;
        horizonHex = 0xe4f0fa;
        groundHex = 0xccdae4;
        hemiSky = 0xe6f2fc;
        hemiGround = 0xc4d0dc;
        fillHex = 0xd0e2f2;
        fogDensity += 0.0066;
        sunIntensity *= 0.85;
        sunGlowStrength *= 0.58;
        hemiInt *= 1.38;
        fillInt *= 1.44;
        envIntensity *= 1.06;
        mistFactor = 0.46;
        exposure = 0.93;
      }
    }

    // 3. Authentic Physical Seasonal Solar, Sky, Bounce & Moonlight Calibration
    // Applied across ALL 4 times of day & ALL 4 weathers so close-up walls, corridors & evergreen
    // courts reflect genuine Suzhou seasonal solar elevation, sky color temperature & moonlight hue.
    if (isNight) {
      const nightScale = isRain ? 0.88 : isMist ? 0.82 : hasSnow ? 0.86 : 0.92;
      if (season === 'spring') {
        sunPos = [-20, 32, -16];
        sunHex = blendHex(sunHex, 0x94f2ce, nightScale);
        sunGlowHex = blendHex(sunGlowHex, 0xaef8dc, nightScale);
        hemiSky = blendHex(hemiSky, 0x3e7a68, nightScale);
        hemiGround = blendHex(hemiGround, 0x32624e, nightScale);
        fillHex = blendHex(fillHex, 0x5cb29a, nightScale);
        zenithHex = blendHex(zenithHex, 0x153442, nightScale * 0.82);
        horizonHex = blendHex(horizonHex, 0x2c5a60, nightScale * 0.82);
      } else if (season === 'summer') {
        sunPos = [-16, 39, -14];
        sunHex = blendHex(sunHex, 0x8eb8ff, nightScale);
        sunGlowHex = blendHex(sunGlowHex, 0xa4c8ff, nightScale);
        hemiSky = blendHex(hemiSky, 0x3454aa, nightScale);
        hemiGround = blendHex(hemiGround, 0x2a427e, nightScale);
        fillHex = blendHex(fillHex, 0x527cdc, nightScale);
        zenithHex = blendHex(zenithHex, 0x13265a, nightScale * 0.82);
        horizonHex = blendHex(horizonHex, 0x284688, nightScale * 0.82);
      } else if (season === 'autumn') {
        sunPos = [-28, 26, -18];
        sunHex = blendHex(sunHex, 0xded4a8, nightScale);
        sunGlowHex = blendHex(sunGlowHex, 0xece2b6, nightScale);
        hemiSky = blendHex(hemiSky, 0x54556a, nightScale);
        hemiGround = blendHex(hemiGround, 0x3f392f, nightScale);
        fillHex = blendHex(fillHex, 0x847a68, nightScale);
        zenithHex = blendHex(zenithHex, 0x1f263c, nightScale * 0.8);
        horizonHex = blendHex(horizonHex, 0x394158, nightScale * 0.8);
      } else {
        sunPos = [-26, 23, -22];
        sunHex = blendHex(sunHex, 0xbcdcff, nightScale);
        sunGlowHex = blendHex(sunGlowHex, 0xcce7ff, nightScale);
        hemiSky = blendHex(hemiSky, 0x49688d, nightScale);
        hemiGround = blendHex(hemiGround, 0x374a62, nightScale);
        fillHex = blendHex(fillHex, 0x7298c6, nightScale);
        zenithHex = blendHex(zenithHex, 0x192e4c, nightScale * 0.8);
        horizonHex = blendHex(horizonHex, 0x334f71, nightScale * 0.8);
        exposure *= 1.09;
      }
      // r16 A3: summer/autumn moonlit nights were the darkest family (min 22.8, luma<25 x10);
      // their deep-blue moon/hemi tint reads much darker in luma than spring/winter, so lift exposure
      // plus ambient for those two seasons; spring and winter get a smaller exposure lift so the
      // darkest night-rain states (e.g. 尚志堂吴宅/v1 春·秋, 怀古堂/v1 冬) clear luma 25.
      if (season === 'spring') {
        exposure *= 1.06;
      } else if (season === 'summer') {
        hemiInt *= 1.22;
        fillInt *= 1.22;
        envIntensity *= 1.12;
        exposure *= 1.3;
      } else if (season === 'autumn') {
        hemiInt *= 1.13;
        fillInt *= 1.13;
        envIntensity *= 1.08;
        exposure *= 1.18;
      }
      if (isRain) {
        sunIntensity = Math.max(0.78, sunIntensity);
        hemiInt = Math.max(0.74, hemiInt);
        fillInt = Math.max(0.41, fillInt);
        envIntensity = Math.max(0.5, envIntensity);
      }
    } else {
      const wScale = isRain ? 0.8 : isMist ? 0.82 : hasSnow ? 0.88 : 1.0;
      if (season === 'spring') {
        sunPos = [sunPos[0] + 2, Math.max(10, sunPos[1]), sunPos[2] + 2];
        sunHex = blendHex(sunHex, 0xffebd2, 0.36 * wScale);
        sunGlowHex = blendHex(sunGlowHex, 0xffeed6, 0.32 * wScale);
        zenithHex = blendHex(zenithHex, 0x6eaad6, 0.24 * wScale);
        horizonHex = blendHex(horizonHex, 0xf2ece2, 0.24 * wScale);
        hemiSky = blendHex(hemiSky, 0xecf0e6, 0.28 * wScale);
        hemiGround = blendHex(hemiGround, 0x5c724c, 0.36 * wScale);
        fillHex = blendHex(fillHex, 0xd4eadc, 0.28 * wScale);
        exposure *= 1.015;
      } else if (season === 'summer') {
        sunPos = [sunPos[0] - 4, sunPos[1] + 8, sunPos[2] - 2];
        sunHex = blendHex(sunHex, 0xfffce6, 0.42 * wScale);
        sunGlowHex = blendHex(sunGlowHex, 0xfffce8, 0.36 * wScale);
        zenithHex = blendHex(zenithHex, 0x3b7fd0, 0.3 * wScale);
        horizonHex = blendHex(horizonHex, 0xd8eef4, 0.28 * wScale);
        hemiSky = blendHex(hemiSky, 0xd0eef6, 0.32 * wScale);
        hemiGround = blendHex(hemiGround, 0x2f6c34, 0.42 * wScale);
        fillHex = blendHex(fillHex, 0x9edac8, 0.34 * wScale);
        sunIntensity *= 1.05;
      } else if (season === 'autumn') {
        sunPos = [sunPos[0] + 4, Math.max(9, sunPos[1] - 6), sunPos[2] + 5];
        sunHex = blendHex(sunHex, 0xffda9e, 0.44 * wScale);
        sunGlowHex = blendHex(sunGlowHex, 0xffdeaa, 0.4 * wScale);
        zenithHex = blendHex(zenithHex, 0x648ab4, 0.24 * wScale);
        horizonHex = blendHex(horizonHex, 0xf2dfc4, 0.3 * wScale);
        hemiSky = blendHex(hemiSky, 0xf4dfc4, 0.32 * wScale);
        hemiGround = blendHex(hemiGround, 0x7a5c38, 0.4 * wScale);
        fillHex = blendHex(fillHex, 0xe4ceb0, 0.3 * wScale);
      } else {
        sunPos = [sunPos[0] - 3, Math.max(8, sunPos[1] - 9), sunPos[2] + 7];
        sunHex = blendHex(sunHex, 0xc8deff, 0.46 * wScale);
        sunGlowHex = blendHex(sunGlowHex, 0xd0e4ff, 0.4 * wScale);
        zenithHex = blendHex(zenithHex, 0x6a84b0, 0.3 * wScale);
        horizonHex = blendHex(horizonHex, 0xcfdcf2, 0.32 * wScale);
        hemiSky = blendHex(hemiSky, 0xb8cef4, 0.34 * wScale);
        hemiGround = blendHex(hemiGround, 0x4c5270, 0.42 * wScale);
        fillHex = blendHex(fillHex, 0x98ace2, 0.36 * wScale);
        sunIntensity *= 0.96;
      }
    }

    this.baseFogDensity = fogDensity;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(horizonHex);
    } else {
      this.scene.background = new THREE.Color(horizonHex);
    }
    const targetFogDensity = this.getEffectiveFogDensity();
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(horizonHex);
      this.scene.fog.density = targetFogDensity;
    } else {
      this.scene.fog = new THREE.FogExp2(horizonHex, targetFogDensity);
    }

    this.skyUniforms.uZenithColor.value.setHex(zenithHex);
    this.skyUniforms.uHorizonColor.value.setHex(horizonHex);
    this.skyUniforms.uGroundColor.value.setHex(groundHex);
    this.skyUniforms.uSunDir.value.set(...sunPos).normalize();
    if (isNight) {
      this.skyUniforms.uMoonDir.value.set(...sunPos).normalize();
    }
    this.skyUniforms.uSunGlowColor.value.setHex(sunGlowHex);
    this.skyUniforms.uSunGlowStrength.value = sunGlowStrength;
    this.skyUniforms.uMistFactor.value = mistFactor;
    this.skyUniforms.uNightClear.value =
      !isNight
        ? 0.0
        : weather === 'clear'
          ? 1.0
          : weather === 'mist'
            ? 0.22
            : 0.0;

    this.sunLight.color.setHex(sunHex);
    this.sunLight.intensity = 0;
    this.sunLight.position.set(...sunPos);
    if (this.csm) {
      this.csm.lightDirection.set(...sunPos).normalize().negate();
      this.csm.lightIntensity = sunIntensity;
      for (const light of this.csm.lights) {
        light.intensity = sunIntensity;
        light.color.setHex(sunHex);
        light.castShadow = true;
      }
    }
    this.hemiLight.color.setHex(hemiSky);
    this.hemiLight.groundColor.setHex(hemiGround);
    this.hemiLight.intensity = hemiInt;
    this.fillLight.color.setHex(fillHex);
    this.fillLight.intensity = fillInt;
    this.fillLight.position.set(...fillPos);
    this.renderer.toneMappingExposure = exposure;

    for (const pl of this.nightLights) {
      pl.intensity = nightLightInt;
    }

    // Update procedural IBL & distant mountain tints
    this.updateEnvironmentIBL(envIntensity);
    this.updateDistantHillsAtmosphere();

    // Update deep emerald-ink Jiangnan mirror water palette with seasonal hue nuance
    this.waterUniforms.uSkyColor.value
      .setHex(horizonHex)
      .lerp(this.skyUniforms.uZenithColor.value, 0.35);
    this.waterUniforms.uSunColor.value.setHex(sunHex);
    this.waterUniforms.uRain.value = isRain ? 1.0 : 0.0;
    this.waterUniforms.uNightLightStrength.value =
      isNight ? 0.92 : isSunset ? 0.34 : 0.0;
    if (isNight) {
      if (season === 'autumn') {
        this.waterUniforms.uDeepColor.value.setHex(0x162128);
        this.waterUniforms.uShallowColor.value.setHex(0x283b42);
      } else if (season === 'winter') {
        this.waterUniforms.uDeepColor.value.setHex(0x122234);
        this.waterUniforms.uShallowColor.value.setHex(0x243f56);
      } else if (season === 'spring') {
        this.waterUniforms.uDeepColor.value.setHex(0x10222a);
        this.waterUniforms.uShallowColor.value.setHex(0x20404a);
      } else {
        this.waterUniforms.uDeepColor.value.setHex(0x102036);
        this.waterUniforms.uShallowColor.value.setHex(0x1e3a56);
      }
    } else if (hasSnow) {
      this.waterUniforms.uDeepColor.value.setHex(0x182831);
      this.waterUniforms.uShallowColor.value.setHex(0x2d4550);
    } else if (season === 'spring') {
      this.waterUniforms.uDeepColor.value.setHex(0x13251d);
      this.waterUniforms.uShallowColor.value.setHex(0x274536);
    } else if (season === 'summer') {
      this.waterUniforms.uDeepColor.value.setHex(0x0f211c);
      this.waterUniforms.uShallowColor.value.setHex(0x203b32);
    } else if (season === 'autumn') {
      this.waterUniforms.uDeepColor.value.setHex(0x18241b);
      this.waterUniforms.uShallowColor.value.setHex(0x2e4132);
    } else {
      this.waterUniforms.uDeepColor.value.setHex(0x14222c);
      this.waterUniforms.uShallowColor.value.setHex(0x273e4c);
    }

    // Toggle weather particles & drifting mist wisps tinted cleanly to current horizon palette
    if (this.rainLines) this.rainLines.visible = isRain;
    if (this.snowPoints) this.snowPoints.visible = hasSnow;
    this.mistGroup.visible = isMist;
    const mistWispHex = isNight
      ? blendHex(horizonHex, 0x7690aa, 0.34)
      : blendHex(horizonHex, 0xe8eff2, 0.2);
    for (const w of this.mistWisps) {
      w.sprite.material.color.setHex(mistWispHex);
    }
    this.syncSeasonalParticles(false);
    this.syncRainEavesVisibility();
    this.syncGroundcoverAtmosphere();
    this.syncFoliageEnhancementAtmosphere();
    this.syncComposerAtmosphere();
  }

  private disposeRainEaves() {
    if (!this.eavesDripLines) return;
    this.scene.remove(this.eavesDripLines);
    if (!this.contextLost) {
      this.eavesDripLines.geometry.dispose();
      (this.eavesDripLines.material as THREE.Material).dispose();
    }
    this.eavesDripLines = null;
  }

  private syncRainEavesVisibility() {
    if (!this.eavesDripLines) return;
    const buildingsVisible = !this.deconstruct.enabled || this.deconstruct.visibleLayers.buildings;
    this.eavesDripLines.visible =
      this.atmosphere.weather === 'rain' &&
      !(this.deconstruct.enabled && this.deconstruct.layerExplosion > 0.05) &&
      buildingsVisible;
  }

  private rebuildRainEaves(bp: GardenBlueprint) {
    this.disposeRainEaves();
    if (this.contextLost) return;

    const positions: number[] = [];
    const dropSpans: number[] = [];
    const endpoints: number[] = [];
    const MAX_STREAKS = 2200;
    let streakCount = 0;

    const emitSegment = (
      x0: number,
      z0: number,
      x1: number,
      z1: number,
      eaveY: number,
      seedBase: number,
    ) => {
      if (streakCount >= MAX_STREAKS) return;
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.max(2, Math.floor(segLen / 0.56));
      for (let i = 0; i <= steps; i++) {
        if (streakCount >= MAX_STREAKS) break;
        const t = steps === 0 ? 0.5 : i / steps;
        const wx = x0 + (x1 - x0) * t;
        const wz = z0 + (z1 - z0) * t;
        const groundY = Math.max(
          0.05,
          sampleTerrainElevation(bp.terrain, bp.gridSize, bp.cellSize, wx, wz) + 0.03,
        );
        if (eaveY - groundY < 0.55) continue;

        const phase = hash2(seedBase + i * 3.1, wx * 1.7 + wz * 2.3);
        const speed = 1.45 + hash2(wz * 2.1, seedBase + i * 5.7) * 0.75;

        positions.push(wx, eaveY, wz, wx, eaveY, wz);
        dropSpans.push(eaveY, groundY, phase, speed, eaveY, groundY, phase, speed);
        endpoints.push(0.0, 1.0);
        streakCount++;
      }
    };

    const emitLocalPerimeter = (
      el: GardenElement,
      pts: Array<[number, number]>,
      eaveLocalY: number,
      seedBase: number,
      closed = true,
    ) => {
      const s = el.scale || 1;
      const rad = ((el.rotation || 0) * Math.PI) / 180;
      const cosR = Math.cos(rad);
      const sinR = Math.sin(rad);
      const baseY = el.yOffset ?? 0;
      const worldEaveY = baseY + eaveLocalY * s;

      const worldPts = pts.map(([lx, lz]) => {
        const sx = lx * s;
        const sz = lz * s;
        return [
          el.x + sx * cosR + sz * sinR,
          el.z - sx * sinR + sz * cosR,
        ] as [number, number];
      });

      const edgeCount = closed ? worldPts.length : worldPts.length - 1;
      for (let e = 0; e < edgeCount; e++) {
        const [x0, z0] = worldPts[e];
        const [x1, z1] = worldPts[(e + 1) % worldPts.length];
        emitSegment(x0, z0, x1, z1, worldEaveY, seedBase + e * 17.3);
      }
    };

    for (let idx = 0; idx < bp.elements.length; idx++) {
      const el = bp.elements[idx];
      if (streakCount >= MAX_STREAKS) break;
      const isGrand = el.visualVariant === 'courtyard_hall';
      const gw = isGrand ? 1.18 : 1.0;
      const gd = isGrand ? 1.12 : 1.0;

      switch (el.kind) {
        case 'hall_main': {
          const hw = (6.4 * gw + 1.6) / 2;
          const hd = (4.0 * gd + 1.6) / 2;
          const ey = isGrand ? 6.2 : 3.47;
          emitLocalPerimeter(el, [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]], ey, idx * 31);
          break;
        }
        case 'hall_mandarin': {
          const hw = (7.2 * gw + 1.6) / 2;
          const hd = (4.6 * gd + 1.6) / 2;
          const ey = isGrand ? 6.4 : 3.57;
          emitLocalPerimeter(el, [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]], ey, idx * 31);
          break;
        }
        case 'study': {
          const hw = (4.6 * gw + 1.6) / 2;
          const hd = (3.2 * gd + 1.6) / 2;
          emitLocalPerimeter(el, [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]], 2.95, idx * 31);
          break;
        }
        case 'tower': {
          if (el.visualVariant === 'pagoda') {
            const r = 2.75;
            const poly: Array<[number, number]> = [];
            for (let s = 0; s < 8; s++) {
              const a = (s / 8) * Math.PI * 2 + Math.PI / 8;
              poly.push([Math.cos(a) * r, Math.sin(a) * r]);
            }
            emitLocalPerimeter(el, poly, 2.45, idx * 31);
          } else {
            const hw = (5.4 * 0.86 + 1.65) / 2;
            const hd = (3.8 * 0.84 + 1.65) / 2;
            emitLocalPerimeter(el, [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]], 5.55, idx * 31);
          }
          break;
        }
        case 'waterside_lounge': {
          const hw = (4.8 + 1.6) / 2;
          const hd = (3.3 + 1.6) / 2;
          emitLocalPerimeter(el, [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]], 3.14, idx * 31);
          break;
        }
        case 'pavilion_hex':
        case 'pavilion_square': {
          const sides = el.kind === 'pavilion_hex' ? 6 : 4;
          const r = (el.kind === 'pavilion_hex' ? 1.85 : 1.75) + 0.86;
          const poly: Array<[number, number]> = [];
          for (let s = 0; s < sides; s++) {
            const a = (s / sides) * Math.PI * 2 + Math.PI / sides;
            poly.push([Math.cos(a) * r, Math.sin(a) * r]);
          }
          emitLocalPerimeter(el, poly, 2.82, idx * 31);
          break;
        }
        case 'pavilion_fan': {
          const rOut = 3.4;
          const arcHalf = Math.PI * 0.34;
          const arcPts: Array<[number, number]> = [];
          for (let s = 0; s <= 6; s++) {
            const a = -arcHalf + (s / 6) * arcHalf * 2;
            arcPts.push([Math.sin(a) * rOut, Math.cos(a) * rOut - 1.65]);
          }
          emitLocalPerimeter(el, arcPts, 2.75, idx * 31, false);
          break;
        }
        case 'pavilion_half': {
          const hw = (3.0 + 1.2) / 2;
          const hd = (1.65 + 1.1) / 2;
          emitLocalPerimeter(el, [[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]], 2.7, idx * 31);
          break;
        }
        case 'corridor_straight': {
          const hw = 4.8 / 2;
          const hd = (1.95 + 0.72) / 2;
          emitLocalPerimeter(el, [[-hw, hd], [hw, hd], [-hw, -hd], [hw, -hd]], 2.52, idx * 31, false);
          break;
        }
        case 'corridor_water': {
          const hw = 6.2 / 2;
          const hd = (1.95 + 0.72) / 2;
          emitLocalPerimeter(el, [[-hw, hd], [hw, hd]], 2.92, idx * 31, false);
          emitLocalPerimeter(el, [[-hw, -hd], [hw, -hd]], 2.92, idx * 31 + 9, false);
          break;
        }
        case 'corridor_corner': {
          emitLocalPerimeter(el, [[-0.95, -1.3], [3.1, -1.3]], 2.52, idx * 31, false);
          emitLocalPerimeter(el, [[-1.3, -0.95], [-1.3, 3.1]], 2.52, idx * 31 + 11, false);
          break;
        }
        case 'stone_boat': {
          emitLocalPerimeter(el, [[-3.3, -1.45], [2.25, -1.45], [2.25, 1.45], [-3.3, 1.45]], 2.75, idx * 31);
          break;
        }
        default:
          break;
      }
    }

    if (streakCount === 0) return;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('aDropSpan', new THREE.Float32BufferAttribute(dropSpans, 4));
    geo.setAttribute('aEndpoint', new THREE.Float32BufferAttribute(endpoints, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: EAVES_DRIP_VERTEX_SHADER,
      fragmentShader: EAVES_DRIP_FRAGMENT_SHADER,
      uniforms: this.eavesDripUniforms,
      transparent: true,
      depthWrite: false,
    });

    this.eavesDripLines = new THREE.LineSegments(geo, mat);
    this.eavesDripLines.name = 'rain_eaves_dripping_curtains';
    this.eavesDripLines.frustumCulled = false;
    this.scene.add(this.eavesDripLines);
    this.syncRainEavesVisibility();
  }

  private getEffectiveFogDensity(): number {
    const scale =
      this.cameraMode === 'isometric' || this.cameraMode === 'plan' ? 0.22 : 1.0;
    return this.baseFogDensity * scale;
  }

  private createSnowflakeTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 14);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.55, 'rgba(240,248,255,0.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 32, 32);
    }
    const t = new THREE.CanvasTexture(c);
    t.needsUpdate = true;
    return t;
  }

  private createSeasonalParticleTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 48;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.translate(24, 24);
      ctx.rotate(-0.35);
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 19);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
      grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.78)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 17, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }

  private initSeasonalParticles() {
    const count = 180;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const rx = hash2(i, 13.7) - 0.5;
      const ry = hash2(i, 29.1);
      const rz = hash2(i, 47.3) - 0.5;
      positions[i * 3] = rx * 42;
      positions[i * 3 + 1] = 0.4 + ry * 11.5;
      positions[i * 3 + 2] = rz * 42;

      colors[i * 3] = 1;
      colors[i * 3 + 1] = 1;
      colors[i * 3 + 2] = 1;

      this.seasonalPhases[i] = hash2(i, 71.9) * Math.PI * 2;
      this.seasonalSpeeds[i] = 0.72 + hash2(i, 93.3) * 0.68;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 6, 0), 75);

    const mat = new THREE.PointsMaterial({
      map: this.seasonalTex,
      size: 0.3,
      vertexColors: true,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
    this.seasonalParticles = new THREE.Points(geo, mat);
    this.seasonalParticles.name = 'seasonal_floating_particles';
    this.seasonalParticles.visible = false;
    this.seasonalParticles.frustumCulled = false;
    this.scene.add(this.seasonalParticles);
  }

  private syncSeasonalParticles(reseedPositions: boolean) {
    if (!this.seasonalParticles) return;

    const dec = this.deconstruct;
    const deconstructHidden =
      dec.enabled && (dec.layerExplosion > 0.05 || !dec.visibleLayers.flora);

    const { season, timeOfDay, weather } = this.atmosphere;
    let nextMode: 'none' | 'spring' | 'autumn' | 'firefly' = 'none';
    if (!deconstructHidden) {
      if (season === 'spring' && weather !== 'snow') {
        nextMode = 'spring';
      } else if (season === 'autumn' && weather !== 'snow') {
        nextMode = 'autumn';
      } else if (season === 'summer' && timeOfDay === 'night' && weather === 'clear') {
        nextMode = 'firefly';
      }
    }

    if (nextMode === 'none') {
      this.seasonalParticles.visible = false;
      this.seasonalMode = 'none';
      return;
    }

    const modeChanged = this.seasonalMode !== nextMode;
    this.seasonalMode = nextMode;
    this.seasonalParticles.visible = true;

    const geo = this.seasonalParticles.geometry;
    const mat = this.seasonalParticles.material as THREE.PointsMaterial;

    if (modeChanged || reseedPositions) {
      const half = this.blueprint
        ? Math.max(10, (this.blueprint.gridSize * this.blueprint.cellSize) * 0.48)
        : 21;
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const posArr = posAttr.array as Float32Array;
      const count = this.seasonalPhases.length;

      for (let i = 0; i < count; i++) {
        const idx3 = i * 3;
        if (reseedPositions || Math.abs(posArr[idx3]) > half || Math.abs(posArr[idx3 + 2]) > half) {
          posArr[idx3] = (hash2(i, 13.7) - 0.5) * 2 * half;
          posArr[idx3 + 2] = (hash2(i, 47.3) - 0.5) * 2 * half;
        }
        if (modeChanged || reseedPositions) {
          const ry = hash2(i, 29.1);
          posArr[idx3 + 1] =
            nextMode === 'firefly' ? 0.35 + ry * 2.55 : 0.4 + ry * 11.6;
        }
      }
      posAttr.needsUpdate = true;
    }

    if (modeChanged) {
      const colAttr = geo.attributes.color as THREE.BufferAttribute;
      const colArr = colAttr.array as Float32Array;
      const palette =
        nextMode === 'spring'
          ? [0xf6c5cf, 0xfae6eb, 0xf2aebc]
          : nextMode === 'autumn'
            ? [0xb83828, 0xd67c2e, 0xe3b838]
            : [0xf7da72, 0xfae48e, 0xf2c94c];

      for (let i = 0; i < this.seasonalPhases.length; i++) {
        this.seasonalColorScratch.setHex(palette[i % palette.length]);
        const idx3 = i * 3;
        colArr[idx3] = this.seasonalColorScratch.r;
        colArr[idx3 + 1] = this.seasonalColorScratch.g;
        colArr[idx3 + 2] = this.seasonalColorScratch.b;
      }
      colAttr.needsUpdate = true;

      if (nextMode === 'spring') {
        mat.size = 0.28;
        mat.opacity = 0.84;
      } else if (nextMode === 'autumn') {
        mat.size = 0.36;
        mat.opacity = 0.9;
      } else {
        mat.size = 0.26;
        mat.opacity = 0.88;
      }
    }
  }

  private createMistTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
      g.addColorStop(0, 'rgba(245, 250, 252, 0.34)');
      g.addColorStop(0.45, 'rgba(232, 240, 244, 0.16)');
      g.addColorStop(1, 'rgba(232, 240, 244, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }

  private initMistWisps() {
    this.clearOverlayGroup(this.mistGroup);
    this.mistWisps = [];
    const count = 22;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.mistTex,
        transparent: true,
        opacity: 0.13 + (i % 3) * 0.04,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      const bx = (hash2(i, 11) - 0.5) * 42;
      const by = 0.85 + (i % 4) * 0.55;
      const bz = (hash2(19, i) - 0.5) * 42;
      const wScale = 11 + (i % 5) * 3.2;
      sp.scale.set(wScale * 1.45, wScale * 0.42, 1);
      sp.position.set(bx, by, bz);
      this.mistGroup.add(sp);
      this.mistWisps.push({
        sprite: sp,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        speedX: 0.32 + (i % 4) * 0.14,
        phase: i * 0.7,
      });
    }
  }

  private initWeatherParticles() {
    // 1. Rain streaks (LineSegments)
    const rainCount = 1200;
    const rainPos = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const x = (Math.random() - 0.5) * 72;
      const y = Math.random() * 28;
      const z = (Math.random() - 0.5) * 72;
      rainPos[i * 6] = x;
      rainPos[i * 6 + 1] = y;
      rainPos[i * 6 + 2] = z;
      rainPos[i * 6 + 3] = x - 0.14;
      rainPos[i * 6 + 4] = y - 0.85;
      rainPos[i * 6 + 5] = z;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xcbe0eb,
      transparent: true,
      opacity: 0.48,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);

    // 2. Drifting Snowflakes
    const snowCount = 1100;
    const snowPos = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 74;
      snowPos[i * 3 + 1] = Math.random() * 26;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 74;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    const snowMat = new THREE.PointsMaterial({
      map: this.snowTex,
      size: 0.42,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(snowGeo, snowMat);
    this.snowPoints.visible = false;
    this.scene.add(this.snowPoints);
  }

  private animateWeather(dt: number) {
    if (this.rainLines?.visible) {
      const attr = this.rainLines.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const dropSpeed = 24 * dt;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= dropSpeed;
        arr[i + 4] -= dropSpeed;
        arr[i] -= 2.2 * dt;
        arr[i + 3] -= 2.2 * dt;
        if (arr[i + 1] < 0) {
          const x = (Math.random() - 0.5) * 72;
          const y = 24 + Math.random() * 6;
          const z = (Math.random() - 0.5) * 72;
          arr[i] = x;
          arr[i + 1] = y;
          arr[i + 2] = z;
          arr[i + 3] = x - 0.14;
          arr[i + 4] = y - 0.85;
          arr[i + 5] = z;
        }
      }
      attr.needsUpdate = true;
    }

    if (this.snowPoints?.visible) {
      const attr = this.snowPoints.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] += Math.sin(this.elapsedTotal * 0.9 + i) * 0.45 * dt;
        arr[i + 1] -= 1.85 * dt;
        arr[i + 2] += Math.cos(this.elapsedTotal * 0.7 + i) * 0.35 * dt;
        if (arr[i + 1] < 0) {
          arr[i] = (Math.random() - 0.5) * 74;
          arr[i + 1] = 24 + Math.random() * 4;
          arr[i + 2] = (Math.random() - 0.5) * 74;
        }
      }
      attr.needsUpdate = true;
    }

    if (this.mistGroup.visible) {
      for (const w of this.mistWisps) {
        const drift = ((this.elapsedTotal * w.speedX + w.phase * 3.0) % 48) - 24;
        w.sprite.position.x = w.baseX * 0.4 + drift;
        w.sprite.position.y = w.baseY + Math.sin(this.elapsedTotal * 0.45 + w.phase) * 0.18;
        w.sprite.position.z = w.baseZ + Math.cos(this.elapsedTotal * 0.32 + w.phase) * 1.4;
      }
    }

    if (this.seasonalParticles?.visible && this.seasonalMode !== 'none') {
      const attr = this.seasonalParticles.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const half = this.blueprint
        ? Math.max(10, (this.blueprint.gridSize * this.blueprint.cellSize) * 0.48)
        : 21;
      const t = this.elapsedTotal;
      const count = this.seasonalPhases.length;

      if (this.seasonalMode === 'spring') {
        for (let i = 0; i < count; i++) {
          const idx = i * 3;
          const phase = this.seasonalPhases[i];
          const spd = this.seasonalSpeeds[i];
          arr[idx] += (0.42 + Math.sin(t * 1.1 + phase) * 0.36) * dt;
          arr[idx + 1] -= 0.72 * spd * dt;
          arr[idx + 2] += Math.cos(t * 0.85 + phase) * 0.28 * dt;

          if (arr[idx + 1] < 0.08) {
            arr[idx + 1] = 10.5 + (phase % 2.5);
            arr[idx] = (hash2(i + Math.floor(t), 3.1) - 0.5) * 2 * half;
            arr[idx + 2] = (hash2(i + Math.floor(t), 7.7) - 0.5) * 2 * half;
          } else {
            if (arr[idx] > half) arr[idx] -= half * 2;
            else if (arr[idx] < -half) arr[idx] += half * 2;
            if (arr[idx + 2] > half) arr[idx + 2] -= half * 2;
            else if (arr[idx + 2] < -half) arr[idx + 2] += half * 2;
          }
        }
      } else if (this.seasonalMode === 'autumn') {
        for (let i = 0; i < count; i++) {
          const idx = i * 3;
          const phase = this.seasonalPhases[i];
          const spd = this.seasonalSpeeds[i];
          arr[idx] += Math.sin(t * 1.65 + phase) * 0.88 * dt;
          arr[idx + 1] -= 1.05 * spd * dt;
          arr[idx + 2] += Math.cos(t * 1.35 + phase * 1.3) * 0.62 * dt;

          if (arr[idx + 1] < 0.08) {
            arr[idx + 1] = 10.8 + (phase % 2.4);
            arr[idx] = (hash2(i + Math.floor(t), 5.3) - 0.5) * 2 * half;
            arr[idx + 2] = (hash2(i + Math.floor(t), 9.1) - 0.5) * 2 * half;
          } else {
            if (arr[idx] > half) arr[idx] -= half * 2;
            else if (arr[idx] < -half) arr[idx] += half * 2;
            if (arr[idx + 2] > half) arr[idx + 2] -= half * 2;
            else if (arr[idx + 2] < -half) arr[idx + 2] += half * 2;
          }
        }
      } else if (this.seasonalMode === 'firefly') {
        for (let i = 0; i < count; i++) {
          const idx = i * 3;
          const phase = this.seasonalPhases[i];
          const spd = this.seasonalSpeeds[i];
          arr[idx] += Math.sin(t * 0.85 * spd + phase) * 0.42 * dt;
          arr[idx + 1] += Math.sin(t * 1.45 * spd + phase * 1.7) * 0.24 * dt;
          arr[idx + 2] += Math.cos(t * 0.78 * spd + phase * 0.9) * 0.42 * dt;

          if (arr[idx + 1] < 0.3) arr[idx + 1] = 0.3;
          else if (arr[idx + 1] > 3.1) arr[idx + 1] = 3.1;
          if (arr[idx] > half) arr[idx] -= half * 2;
          else if (arr[idx] < -half) arr[idx] += half * 2;
          if (arr[idx + 2] > half) arr[idx + 2] -= half * 2;
          else if (arr[idx + 2] < -half) arr[idx + 2] += half * 2;
        }
        const mat = this.seasonalParticles.material as THREE.PointsMaterial;
        mat.opacity = 0.65 + Math.sin(t * 2.6) * 0.23;
      }

      attr.needsUpdate = true;
    }
  }

  // ==========================================================================
  // Architectural Deconstruction (6 Layers + Single-Building 4-Part Dissection)
  // ==========================================================================

  private applyDeconstructImmediate() {
    const dec = this.deconstruct;
    const active = dec.enabled;
    const hiddenSet = new Set(active ? dec.hiddenElementIds : []);

    for (const layer of LAYER_ORDER) {
      const grp = this.layerGroups[layer];
      grp.visible = active ? dec.visibleLayers[layer] : true;

      const opacity = active ? dec.layerOpacity[layer] : 1;
      grp.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const mesh = obj as THREE.Mesh;
        if (mesh === this.waterMesh) {
          this.waterUniforms.uOpacity.value = 0.9 * opacity;
          return;
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!(m instanceof THREE.MeshStandardMaterial)) continue;
          const baseOpacity =
            typeof m.userData.baseOpacity === 'number' ? m.userData.baseOpacity : 1;
          const effectiveOpacity = baseOpacity * opacity;
          if (m.alphaTest > 0) {
            m.opacity = effectiveOpacity;
            continue;
          }
          const needsTrans = Boolean(m.userData.alwaysTransparent) || effectiveOpacity < 0.99;
          if (m.transparent !== needsTrans) {
            m.transparent = needsTrans;
            m.needsUpdate = true;
          }
          m.opacity = effectiveOpacity;
        }
      });
    }

    const activeSelectedId = this.getActiveSelectedElementId();

    for (const [id, entry] of this.elementEntries.entries()) {
      entry.group.visible = !hiddenSet.has(id);

      const isDissected = active && activeSelectedId === id;
      entry.group.children.forEach((child) => {
        const part = child.userData.structuralPart as
          | 'roof'
          | 'timber'
          | 'lattice'
          | 'foundation'
          | undefined;
        if (!part) return;
        child.visible = isDissected ? dec.buildingDissection[part] : true;
      });
    }

    this.sightlinesGroup.visible = dec.showSightlines;
    this.tourPathGroup.visible = dec.showTourPath;
    this.syncSeasonalParticles(false);
    this.syncRainEavesVisibility();
    this.syncBackdropForestVisibility();
  }

  private animateDeconstructLerp(dt: number) {
    const dec = this.deconstruct;
    const active = dec.enabled;
    const exp = active ? dec.layerExplosion : 0;
    const factor = 1 - Math.exp(-8.5 * dt);

    let anyLayerMoved = false;
    let maxVisibleLayerY = 0;
    LAYER_ORDER.forEach((layer, idx) => {
      const targetY = idx * LAYER_EXPLODE_STEP * exp;
      const deltaY = (targetY - this.layerCurrentY[layer]) * factor;
      if (Math.abs(deltaY) > 0.002) anyLayerMoved = true;
      this.layerCurrentY[layer] += deltaY;
      this.layerGroups[layer].position.y = this.layerCurrentY[layer];
      if (!active || dec.visibleLayers[layer]) {
        maxVisibleLayerY = Math.max(maxVisibleLayerY, this.layerCurrentY[layer]);
      }
    });

    const targetDatumFade = active && exp > 0.04 ? Math.min(1, (exp - 0.04) / 0.16) : 0;
    this.datumFadeCurrent += (targetDatumFade - this.datumFadeCurrent) * factor;
    this.updateExplodedDatumVisuals(maxVisibleLayerY);
    this.syncBackdropForestVisibility();

    if (!this.camAnim.active && (this.cameraMode === 'isometric' || this.cameraMode === 'orbit')) {
      const desiredCamExp = active ? dec.layerExplosion : 0;
      const deltaExp = (desiredCamExp - this.appliedCamStackExp) * factor;
      if (Math.abs(deltaExp) > 1e-5) {
        const half = this.blueprint ? (this.blueprint.gridSize * this.blueprint.cellSize) / 2 : 18;
        const yShift = deltaExp * 10.5;
        this.controls.target.y += yShift;
        this.camera.position.y += yShift;

        const ray = this.camera.position.clone().sub(this.controls.target);
        const curLen = ray.length();
        const nextLen = Math.max(8, Math.min(205, curLen + deltaExp * (half * 0.55 + 22.0)));
        if (curLen > 0.001) {
          ray.multiplyScalar(nextLen / curLen);
          this.camera.position.copy(this.controls.target).add(ray);
        }
        this.appliedCamStackExp += deltaExp;
      }
    }

    const activeSelectedId = this.getActiveSelectedElementId();
    const partOffsets: Record<'foundation' | 'lattice' | 'timber' | 'roof', number> = {
      foundation: 0,
      lattice: 1.75,
      timber: 3.45,
      roof: 5.5,
    };

    for (const [id, entry] of this.elementEntries.entries()) {
      const isDissected = active && activeSelectedId === id;
      const bExp = isDissected ? dec.buildingDissection.explode : 0;
      entry.group.children.forEach((child) => {
        const part = child.userData.structuralPart as
          | 'roof'
          | 'timber'
          | 'lattice'
          | 'foundation'
          | undefined;
        if (!part) return;
        const target = partOffsets[part] * bExp;
        const pDelta = (target - entry.partCurrentY[part]) * factor;
        if (Math.abs(pDelta) > 0.002) anyLayerMoved = true;
        entry.partCurrentY[part] += pDelta;
        child.position.y = entry.partCurrentY[part];
      });
    }

    if (anyLayerMoved) {
      this.markShadowsDirty();
      this.reflectorDirty = true;
    }

    if (this.selectionGroup.visible && activeSelectedId) {
      const entry = this.elementEntries.get(activeSelectedId);
      if (entry) {
        this.selectionGroup.position.set(
          entry.element.x,
          (entry.element.yOffset ?? 0) + this.layerCurrentY[entry.element.layer],
          entry.element.z,
        );
      }
    }
  }

  private getActiveSelectedElementId(): string | null {
    return this.studioCfg.selectedElementId ?? this.deconstruct.selectedElementId ?? null;
  }

  // ==========================================================================
  // Selection Bracket, Sightline Beams & Animated Tour Path Ribbon
  // ==========================================================================

  private updateSelectionBracket() {
    while (this.selectionGroup.children.length) {
      const ch = this.selectionGroup.children[0];
      this.selectionGroup.remove(ch);
      if ((ch as THREE.Mesh).isMesh) {
        (ch as THREE.Mesh).geometry.dispose();
        ((ch as THREE.Mesh).material as THREE.Material).dispose();
      }
    }

    const selId = this.getActiveSelectedElementId();
    if (!selId) {
      this.selectionGroup.visible = false;
      return;
    }
    const entry = this.elementEntries.get(selId);
    if (!entry) {
      this.selectionGroup.visible = false;
      return;
    }

    const box = new THREE.Box3().setFromObject(entry.group);
    const size = new THREE.Vector3();
    box.getSize(size);
    const rx = Math.max(1.1, size.x * 0.56);
    const rz = Math.max(1.1, size.z * 0.56);

    const cinnabarMat = new THREE.MeshBasicMaterial({ color: 0xb8382c });
    const goldMat = new THREE.MeshBasicMaterial({
      color: 0xd4a24c,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
    });

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(Math.max(rx, rz) * 0.95, Math.max(rx, rz) * 1.06, 40),
      goldMat,
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    this.selectionGroup.add(ring);

    const arm = 0.55;
    const thick = 0.09;
    const corners: [number, number][] = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];
    for (const [sx, sz] of corners) {
      const barX = new THREE.Mesh(new THREE.BoxGeometry(arm, thick, thick), cinnabarMat);
      barX.position.set(sx * rx - sx * arm * 0.5, 0.14, sz * rz);
      const barZ = new THREE.Mesh(new THREE.BoxGeometry(thick, thick, arm), cinnabarMat);
      barZ.position.set(sx * rx, 0.14, sz * rz - sz * arm * 0.5);
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(thick, 0.42, thick), cinnabarMat);
      pillar.position.set(sx * rx, 0.25, sz * rz);
      this.selectionGroup.add(barX, barZ, pillar);
    }

    this.selectionGroup.position.set(
      entry.element.x,
      (entry.element.yOffset ?? 0) + this.layerCurrentY[entry.element.layer],
      entry.element.z,
    );
    this.selectionGroup.visible = true;
  }

  private createTagSprite(text: string, bgHex: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 84;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(20, 26, 32, 0.88)';
      ctx.beginPath();
      ctx.roundRect(6, 8, 348, 68, 14);
      ctx.fill();
      ctx.strokeStyle = bgHex;
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.fillStyle = '#f6f2e9';
      ctx.font = '600 28px "Noto Serif SC", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text.slice(0, 14), 180, 44);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(4.8, 1.12, 1);
    sp.renderOrder = 20;
    return sp;
  }

  private clearOverlayGroup(group: THREE.Group) {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    while (group.children.length) {
      const ch = group.children[0];
      group.remove(ch);
      ch.traverse((obj) => {
        if ((obj as THREE.Sprite).isSprite) {
          const sp = obj as THREE.Sprite;
          sp.material.map?.dispose();
          if (!disposedMats.has(sp.material)) {
            disposedMats.add(sp.material);
            sp.material.dispose();
          }
        } else if ((obj as THREE.Line).isLine) {
          const ln = obj as THREE.Line;
          if (ln.geometry && !disposedGeos.has(ln.geometry)) {
            disposedGeos.add(ln.geometry);
            ln.geometry.dispose();
          }
          const mats = Array.isArray(ln.material) ? ln.material : [ln.material];
          mats.forEach((m) => {
            if (m && !disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          });
        } else if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if ((obj as THREE.InstancedMesh).isInstancedMesh) {
            (obj as THREE.InstancedMesh).dispose();
          }
          if (
            mesh.geometry &&
            !mesh.geometry.userData?.sharedGeometry &&
            !disposedGeos.has(mesh.geometry)
          ) {
            disposedGeos.add(mesh.geometry);
            mesh.geometry.dispose();
          }
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => {
            if (m && !m.userData?.sharedMaterial && !disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          });
        }
      });
    }
  }

  private rebuildSightlines(bp: GardenBlueprint) {
    this.clearOverlayGroup(this.sightlinesGroup);

    for (const sl of bp.sightlines) {
      const colorHex = SIGHTLINE_COLORS[sl.technique] ?? 0xd9a13b;
      const from = new THREE.Vector3(...sl.from);
      const to = new THREE.Vector3(...sl.to);
      const mid = from.clone().lerp(to, 0.5);
      mid.y += 1.45;

      const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, 0.075, 8, false),
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 }),
      );
      this.sightlinesGroup.add(tube);

      const originOrb = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 12, 10),
        new THREE.MeshBasicMaterial({ color: colorHex }),
      );
      originOrb.position.copy(from);
      this.sightlinesGroup.add(originOrb);

      const dir = to.clone().sub(mid).normalize();
      const arrow = new THREE.Mesh(
        new THREE.ConeGeometry(0.26, 0.72, 10),
        new THREE.MeshBasicMaterial({ color: colorHex }),
      );
      arrow.position.copy(to);
      arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      this.sightlinesGroup.add(arrow);

      const cssColor = `#${colorHex.toString(16).padStart(6, '0')}`;
      const badge = this.createTagSprite(`【${sl.technique}】${sl.label}`, cssColor);
      badge.position.copy(mid).add(new THREE.Vector3(0, 0.85, 0));
      this.sightlinesGroup.add(badge);
    }
  }

  private rebuildTourPath(bp: GardenBlueprint) {
    while (this.tourPathGroup.children.length) {
      const ch = this.tourPathGroup.children[0];
      this.tourPathGroup.remove(ch);
      disposeElementGroup(ch);
    }
    this.tourBeacons = [];
    this.tourCurve = null;

    if (!bp.tourPath || bp.tourPath.length < 2) return;

    const pts = bp.tourPath.map(([x, z]) => new THREE.Vector3(x, this.getTerrainHeightAt(x, z) + 0.38, z));
    const curve = new THREE.CatmullRomCurve3(pts);
    this.tourCurve = curve;

    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.max(36, pts.length * 12), 0.12, 8, false),
      new THREE.MeshBasicMaterial({ color: 0x4ca87a, transparent: true, opacity: 0.78 }),
    );
    this.tourPathGroup.add(tube);

    for (const p of pts) {
      const pin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12),
        new THREE.MeshBasicMaterial({ color: 0xe6b450 }),
      );
      pin.position.copy(p);
      this.tourPathGroup.add(pin);
    }

    for (let i = 0; i < 4; i++) {
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffe49e }),
      );
      this.tourPathGroup.add(orb);
      this.tourBeacons.push({ mesh: orb, offset: i * 0.25 });
    }
  }

  private rebuildGridHelper(bp: GardenBlueprint) {
    if (this.gridHelper) {
      this.scene.remove(this.gridHelper);
      this.gridHelper.dispose();
      this.gridHelper = null;
    }
    const size = bp.gridSize * bp.cellSize;
    const helper = new THREE.GridHelper(size, bp.gridSize, 0x8f4335, 0x627078);
    helper.position.y = 0.055;
    const mats = Array.isArray(helper.material) ? helper.material : [helper.material];
    mats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.32;
    });
    helper.visible = this.studioCfg.showGrid;
    this.scene.add(helper);
    this.gridHelper = helper;
  }

  private createDatumBadgeSprite(text: string, accentCss: string): {
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
  } {
    const canvas = document.createElement('canvas');
    canvas.width = 280;
    canvas.height = 68;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(24, 31, 38, 0.84)';
      ctx.beginPath();
      ctx.roundRect(4, 6, 272, 56, 12);
      ctx.fill();
      ctx.strokeStyle = accentCss;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = accentCss;
      ctx.beginPath();
      ctx.arc(28, 34, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#F6F2E9';
      ctx.font = '600 24px "Noto Serif SC", "PingFang SC", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 48, 35);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      depthTest: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(5.6, 1.36, 1);
    sprite.renderOrder = 15;
    return { sprite, mat };
  }

  private disposeLayerDatums() {
    for (const layer of LAYER_ORDER) {
      const vis = this.layerDatums[layer];
      if (vis) {
        this.layerGroups[layer].remove(vis.group);
        this.clearOverlayGroup(vis.group);
      }
    }
    this.layerDatums = {};

    while (this.elevationRailsGroup.children.length) {
      const ch = this.elevationRailsGroup.children[0];
      this.elevationRailsGroup.remove(ch);
      ch.traverse((obj) => {
        if ((obj as THREE.Line).isLine) {
          const ln = obj as THREE.Line;
          ln.geometry?.dispose();
          if (ln.material !== this.cornerRailMat) {
            const mats = Array.isArray(ln.material) ? ln.material : [ln.material];
            mats.forEach((m) => m?.dispose());
          }
        }
      });
    }
    this.cornerRailLines = [];
    this.cornerTickGroups = {};
  }

  private rebuildLayerDatums(bp: GardenBlueprint) {
    this.disposeLayerDatums();

    const totalSpan = bp.gridSize * bp.cellSize;
    const half = totalSpan / 2;
    const cornerArm = Math.min(3.2, totalSpan * 0.08);
    const corners: [number, number][] = [
      [-half, -half],
      [half, -half],
      [half, half],
      [-half, half],
    ];

    for (const layer of LAYER_ORDER) {
      const meta = LAYER_DATUM_META[layer];
      const group = new THREE.Group();
      group.name = `datum_${layer}`;
      group.visible = false;

      const outlineMat = new THREE.LineBasicMaterial({
        color: meta.color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });

      const perimPts = [
        new THREE.Vector3(-half, 0.04, -half),
        new THREE.Vector3(half, 0.04, -half),
        new THREE.Vector3(half, 0.04, half),
        new THREE.Vector3(-half, 0.04, half),
      ];
      const loopGeo = new THREE.BufferGeometry().setFromPoints(perimPts);
      const loop = new THREE.LineLoop(loopGeo, outlineMat);
      loop.renderOrder = 5;
      group.add(loop);

      if (layer !== 'terrain') {
        const tickPts: THREE.Vector3[] = [];
        for (const [cx, cz] of corners) {
          const sx = Math.sign(cx);
          const sz = Math.sign(cz);
          tickPts.push(
            new THREE.Vector3(cx, 0.06, cz),
            new THREE.Vector3(cx - sx * cornerArm, 0.06, cz),
            new THREE.Vector3(cx, 0.06, cz),
            new THREE.Vector3(cx, 0.06, cz - sz * cornerArm),
          );
        }
        const cornerSegs = new THREE.LineSegments(
          new THREE.BufferGeometry().setFromPoints(tickPts),
          outlineMat,
        );
        cornerSegs.renderOrder = 6;
        group.add(cornerSegs);
      }

      let planeMat: THREE.MeshBasicMaterial | null = null;
      if (layer !== 'terrain') {
        planeMat = new THREE.MeshBasicMaterial({
          color: meta.color,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const planeGeo = new THREE.PlaneGeometry(totalSpan, totalSpan);
        planeGeo.rotateX(-Math.PI / 2);
        const plane = new THREE.Mesh(planeGeo, planeMat);
        plane.position.y = 0.02;
        plane.renderOrder = 1;
        group.add(plane);
      }

      const { sprite, mat: badgeMat } = this.createDatumBadgeSprite(meta.label, meta.css);
      sprite.position.set(-half - 3.6, 0.25, half + 0.8);
      group.add(sprite);

      this.layerGroups[layer].add(group);
      this.layerDatums[layer] = { group, outlineMat, planeMat, badgeMat };
    }

    for (const [cx, cz] of corners) {
      const railGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(cx, 0, cz),
        new THREE.Vector3(cx, 1, cz),
      ]);
      const rail = new THREE.Line(railGeo, this.cornerRailMat);
      rail.renderOrder = 4;
      this.elevationRailsGroup.add(rail);
      this.cornerRailLines.push(rail);
    }

    const tickLen = 1.05;
    for (const layer of LAYER_ORDER) {
      const meta = LAYER_DATUM_META[layer];
      const mat = new THREE.LineBasicMaterial({
        color: meta.color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const pts: THREE.Vector3[] = [];
      for (const [cx, cz] of corners) {
        const sx = Math.sign(cx);
        const sz = Math.sign(cz);
        pts.push(
          new THREE.Vector3(cx, 0, cz),
          new THREE.Vector3(cx + sx * tickLen, 0, cz),
          new THREE.Vector3(cx, 0, cz),
          new THREE.Vector3(cx, 0, cz + sz * tickLen),
        );
      }
      const tickGroup = new THREE.Group();
      const segs = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), mat);
      segs.renderOrder = 7;
      tickGroup.add(segs);
      this.elevationRailsGroup.add(tickGroup);
      this.cornerTickGroups[layer] = { group: tickGroup, mat };
    }
  }

  private updateExplodedDatumVisuals(maxVisibleLayerY: number) {
    const fade = this.datumFadeCurrent;
    const show = fade > 0.01 && maxVisibleLayerY > 0.15;
    const dec = this.deconstruct;

    this.elevationRailsGroup.visible = show;
    if (show) {
      const isNight = this.atmosphere.timeOfDay === 'night';
      this.cornerRailMat.color.setHex(isNight ? 0xc8b48a : 0x2e3a42);
      this.cornerRailMat.opacity = 0.44 * fade;

      const railTop = maxVisibleLayerY + 0.55;
      for (const rail of this.cornerRailLines) {
        const pos = rail.geometry.attributes.position as THREE.BufferAttribute;
        pos.setY(1, railTop);
        pos.needsUpdate = true;
      }
    }

    for (const layer of LAYER_ORDER) {
      const layerVisible = !dec.enabled || dec.visibleLayers[layer];
      const vis = this.layerDatums[layer];
      if (vis) {
        vis.group.visible = show && layerVisible;
        if (vis.group.visible) {
          vis.outlineMat.opacity = 0.52 * fade;
          if (vis.planeMat) {
            vis.planeMat.opacity = 0.048 * fade;
          }
          vis.badgeMat.opacity = 0.92 * fade;
        }
      }

      const tick = this.cornerTickGroups[layer];
      if (tick) {
        tick.group.visible = show && layerVisible;
        if (tick.group.visible) {
          tick.group.position.y = this.layerCurrentY[layer] + 0.04;
          tick.mat.opacity = 0.78 * fade;
        }
      }
    }
  }

  // ==========================================================================
  // All 6 Camera Modes & First-Person Collision Detection
  // ==========================================================================

  private isElementActiveInScene(entry: ElementEntry): boolean {
    if (!entry.group.visible) return false;
    if (this.deconstruct.enabled) {
      if (!this.deconstruct.visibleLayers[entry.element.layer]) return false;
      if (this.deconstruct.hiddenElementIds.includes(entry.element.id)) return false;
    }
    return true;
  }

  private isPointInOrientedElement(
    px: number,
    pz: number,
    el: GardenElement,
    hx: number,
    hz: number,
    padding: number,
  ): boolean {
    const dx = px - el.x;
    const dz = pz - el.z;
    const rad = ((el.rotation || 0) * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    // Rotate world offset into element's local frame
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    const sc = el.scale || 1;
    return Math.abs(lx) <= hx * sc + padding && Math.abs(lz) <= hz * sc + padding;
  }

  private isOnWaterWalkway(x: number, z: number): boolean {
    const padding = 0.35;
    for (const entry of this.elementEntries.values()) {
      if (!this.isElementActiveInScene(entry)) continue;
      const el = entry.element;
      if (!WATER_WALKWAY_KINDS.has(el.kind)) continue;

      if (el.kind === 'corridor_corner') {
        const dx = x - el.x;
        const dz = z - el.z;
        const rad = ((el.rotation || 0) * Math.PI) / 180;
        const c = Math.cos(rad);
        const s = Math.sin(rad);
        const lx = dx * c - dz * s;
        const lz = dx * s + dz * c;
        const sc = el.scale || 1;
        const inArmX =
          lx >= -0.98 * sc - padding &&
          lx <= 2.85 * sc + padding &&
          Math.abs(lz) <= 0.98 * sc + padding;
        const inArmZ =
          Math.abs(lx) <= 0.98 * sc + padding &&
          lz >= -0.98 * sc - padding &&
          lz <= 2.85 * sc + padding;
        if (inArmX || inArmZ) return true;
        continue;
      }

      let hx = 1.65;
      let hz = 1.65;
      if (el.kind === 'bridge_zigzag') {
        hx = 3.1;
        hz = 1.65;
      } else if (el.kind === 'bridge_arch') {
        hx = 2.8;
        hz = 1.1;
      } else if (el.kind === 'corridor_water') {
        hx = 3.1;
        hz = 1.05;
      } else if (el.kind === 'corridor_straight') {
        hx = 2.4;
        hz = 1.05;
      } else if (el.kind === 'waterside_lounge') {
        hx = 2.55;
        hz = 1.95;
      } else if (el.kind === 'stepping_stones') {
        hx = 2.6;
        hz = 1.1;
      }
      if (this.isPointInOrientedElement(x, z, el, hx, hz, padding)) {
        return true;
      }
    }
    return false;
  }

  private isNearPassableGate(x: number, z: number): boolean {
    for (const entry of this.elementEntries.values()) {
      if (!this.isElementActiveInScene(entry)) continue;
      const el = entry.element;
      if (el.kind !== 'gate_moon' && el.kind !== 'gate_begonia') continue;
      const sc = el.scale || 1;
      const dx = x - el.x;
      const dz = z - el.z;
      if (dx * dx + dz * dz <= (1.2 * sc) * (1.2 * sc)) {
        return true;
      }
    }
    return false;
  }

  private isWalkablePosition(x: number, z: number): boolean {
    const bp = this.blueprint;
    if (!bp) return true;
    const maxBound = (bp.gridSize * bp.cellSize) / 2 + 2.2;
    if (Math.abs(x) > maxBound || Math.abs(z) > maxBound) return false;

    const playerRadius = 0.36;

    // 1. Water check (allow crossing only when standing on a bridge, water corridor, lounge, or stepping stones)
    const { row, col } = worldToGrid(x, z, bp.gridSize, bp.cellSize);
    const cell = bp.terrain[row]?.[col];
    if (cell === 'water' && !this.isOnWaterWalkway(x, z)) {
      return false;
    }

    const nearGate = this.isNearPassableGate(x, z);

    // 2. Solid building / wall / rockery / trunk collision
    for (const entry of this.elementEntries.values()) {
      if (!this.isElementActiveInScene(entry)) continue;
      const el = entry.element;
      if (PASSABLE_KINDS.has(el.kind)) continue;

      const boxExt = SOLID_BOX_EXTENTS[el.kind];
      if (boxExt) {
        if ((el.kind === 'wall_white' || el.kind === 'wall_lattice') && nearGate) {
          continue;
        }
        if (this.isPointInOrientedElement(x, z, el, boxExt[0], boxExt[1], playerRadius)) {
          return false;
        }
        continue;
      }

      const rad = SOLID_RADIUS[el.kind];
      if (rad !== undefined) {
        const effRad = rad * (el.scale || 1) + playerRadius;
        const dx = x - el.x;
        const dz = z - el.z;
        if (dx * dx + dz * dz <= effRad * effRad) {
          return false;
        }
      }
    }

    return true;
  }

  private animateCameraTo(
    pos: THREE.Vector3,
    target: THREE.Vector3,
    fov = 46,
    duration = 0.9,
  ) {
    if (duration <= 0.01) {
      this.camera.position.copy(pos);
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
      this.csm?.updateFrustums();
      this.controls.target.copy(target);
      this.controls.update();
      this.camAnim.active = false;
      return;
    }
    this.camAnim = {
      active: true,
      elapsed: 0,
      duration,
      fromPos: this.camera.position.clone(),
      toPos: pos.clone(),
      fromTarget: this.controls.target.clone(),
      toTarget: target.clone(),
      fromFov: this.camera.fov,
      toFov: fov,
    };
  }

  private frameCameraForMode(mode: CameraMode, smooth: boolean) {
    const bp = this.blueprint;
    const half = bp ? (bp.gridSize * bp.cellSize) / 2 : 18;
    const dur = smooth ? 0.92 : 0;

    this.fpTargetPos = null;
    this.appliedCamStackExp = 0;

    if (mode === 'first_person') {
      this.controls.enabled = false;
      const startXZ = bp?.tourPath?.[0] ?? [0, half * 0.65];
      const groundY = this.getTerrainHeightAt(startXZ[0], startXZ[1]);
      const startPos = new THREE.Vector3(startXZ[0], groundY + 1.65, startXZ[1]);
      const lookCenter = new THREE.Vector3(0, 1.9, 0);
      const dir = lookCenter.clone().sub(startPos).normalize();
      this.fpYaw = Math.atan2(-dir.x, -dir.z);
      this.fpPitch = Math.asin(Math.max(-0.5, Math.min(0.5, dir.y)));
      this.animateCameraTo(startPos, lookCenter, 56, dur);
      return;
    }

    this.controls.enabled = true;
    this.controls.maxPolarAngle =
      mode === 'viewpoint' || mode === 'framing' ? Math.PI * 0.65 : Math.PI * 0.488;

    if (mode === 'plan') {
      const dist = half * 4.2;
      this.animateCameraTo(
        new THREE.Vector3(0, dist, 0.01),
        new THREE.Vector3(0, 0, 0),
        28,
        dur,
      );
      return;
    }

    if (mode === 'isometric') {
      const exp = this.deconstruct.enabled ? this.deconstruct.layerExplosion : 0;
      const targetY = 1.5 + exp * 10.5;
      const d = half * 2.35 + exp * (half * 0.35 + 15.5);
      this.appliedCamStackExp = exp;
      this.animateCameraTo(
        new THREE.Vector3(d, targetY + d * 0.58, d),
        new THREE.Vector3(0, targetY, 0),
        30,
        dur,
      );
      return;
    }

    if (mode === 'viewpoint' && this.activeViewpoint) {
      this.animateCameraTo(
        new THREE.Vector3(...this.activeViewpoint.cameraPos),
        new THREE.Vector3(...this.activeViewpoint.lookAt),
        46,
        dur,
      );
      return;
    }

    if (mode === 'framing') {
      const framingVp =
        (this.activeViewpoint?.mode === 'framing' ? this.activeViewpoint : null) ??
        bp?.viewpoints.find((v) => v.mode === 'framing');
      if (framingVp) {
        this.animateCameraTo(
          new THREE.Vector3(...framingVp.cameraPos),
          new THREE.Vector3(...framingVp.lookAt),
          44,
          dur,
        );
        return;
      }
      const aperture = bp?.elements.find(
        (e) => e.kind === 'gate_moon' || e.kind === 'gate_begonia' || e.kind === 'wall_lattice',
      );
      if (aperture) {
        const center = new THREE.Vector3(0, 1.75, 0);
        const gatePos = new THREE.Vector3(aperture.x, 1.65, aperture.z);
        const outDir = gatePos.clone().sub(center);
        outDir.y = 0;
        if (outDir.lengthSq() < 0.01) outDir.set(0, 0, 1);
        outDir.normalize();
        const camPos = gatePos.clone().addScaledVector(outDir, 3.6);
        camPos.y = 1.65;
        this.animateCameraTo(camPos, center, 44, dur);
        return;
      }
    }

    const exp = this.deconstruct.enabled ? this.deconstruct.layerExplosion : 0;
    const orbitTargetY = 1.2 + exp * 10.5;
    const orbitScale = 1 + exp * 0.45;
    this.appliedCamStackExp = exp;
    this.animateCameraTo(
      new THREE.Vector3(
        -half * 0.95 * orbitScale,
        orbitTargetY + half * 0.68 * orbitScale,
        half * 1.12 * orbitScale,
      ),
      new THREE.Vector3(0, orbitTargetY, 0),
      46,
      dur,
    );
  }

  private tryMoveFirstPerson(dx: number, dz: number): boolean {
    const curX = this.camera.position.x;
    const curZ = this.camera.position.z;

    if (this.isWalkablePosition(curX + dx, curZ + dz)) {
      this.camera.position.x = curX + dx;
      this.camera.position.z = curZ + dz;
      return true;
    }
    // Axis-separated sliding along walls & shorelines
    let moved = false;
    if (Math.abs(dx) > 1e-4 && this.isWalkablePosition(curX + dx, curZ)) {
      this.camera.position.x = curX + dx;
      moved = true;
    }
    if (Math.abs(dz) > 1e-4 && this.isWalkablePosition(this.camera.position.x, curZ + dz)) {
      this.camera.position.z = curZ + dz;
      moved = true;
    }
    return moved;
  }

  private updateFirstPerson(dt: number) {
    if (this.cameraMode !== 'first_person' || this.camAnim.active) return;

    const speed = 5.2 * dt;
    const forward = new THREE.Vector3(-Math.sin(this.fpYaw), 0, -Math.cos(this.fpYaw));
    const right = new THREE.Vector3(Math.cos(this.fpYaw), 0, -Math.sin(this.fpYaw));
    const move = new THREE.Vector3();

    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) move.add(forward);
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) move.sub(forward);
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) move.add(right);
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) move.sub(right);

    let moving = false;
    if (move.lengthSq() > 0.001) {
      this.fpTargetPos = null;
      move.normalize().multiplyScalar(speed);
      moving = this.tryMoveFirstPerson(move.x, move.z);
    } else if (this.fpTargetPos) {
      const toDest = new THREE.Vector3(
        this.fpTargetPos.x - this.camera.position.x,
        0,
        this.fpTargetPos.z - this.camera.position.z,
      );
      const dist = toDest.length();
      if (dist < 0.3) {
        this.fpTargetPos = null;
      } else {
        toDest.normalize().multiplyScalar(Math.min(dist, speed));
        moving = this.tryMoveFirstPerson(toDest.x, toDest.z);
        if (!moving) {
          this.fpTargetPos = null;
        }
      }
    }

    const maxBound = this.blueprint ? (this.blueprint.gridSize * this.blueprint.cellSize) / 2 + 2.2 : 22;
    this.camera.position.x = Math.max(-maxBound, Math.min(maxBound, this.camera.position.x));
    this.camera.position.z = Math.max(-maxBound, Math.min(maxBound, this.camera.position.z));

    const groundY = this.getTerrainHeightAt(this.camera.position.x, this.camera.position.z);
    if (moving) {
      this.fpWalkPhase += dt * 7.8;
    } else {
      this.fpWalkPhase *= 0.85;
    }
    const bob = moving ? Math.sin(this.fpWalkPhase) * 0.045 : 0;
    const targetEyeY = groundY + 1.65 + bob;
    this.camera.position.y += (targetEyeY - this.camera.position.y) * Math.min(1, dt * 10);

    const lookDir = new THREE.Vector3(
      -Math.sin(this.fpYaw) * Math.cos(this.fpPitch),
      Math.sin(this.fpPitch),
      -Math.cos(this.fpYaw) * Math.cos(this.fpPitch),
    );
    const lookTarget = this.camera.position.clone().add(lookDir);
    this.camera.lookAt(lookTarget);
    this.controls.target.copy(lookTarget);
  }

  // ==========================================================================
  // Studio Ghost Preview & Pointer Raycasting Interactions
  // ==========================================================================

  private rebuildGhostMesh(kind: ElementKind) {
    if (this.ghostGroup) {
      this.scene.remove(this.ghostGroup);
      this.releaseMaterialFromCsm(this.ghostGroup);
      disposeElementGroup(this.ghostGroup);
      this.ghostGroup = null;
    }
    this.ghostKind = kind;
    const cat = ELEMENT_CATALOG_BY_KIND[kind];
    const dummyEl: GardenElement = {
      id: '__ghost__',
      kind,
      category: cat.category,
      layer: cat.layer,
      name: cat.name,
      x: 0,
      z: 0,
      rotation: this.studioCfg.studioPlaceRotation,
      scale: cat.defaultScale,
      roofStyle: cat.defaultRoofStyle,
      timberFinish: cat.defaultTimberFinish,
      latticePattern: cat.defaultLatticePattern,
      rockeryType: cat.defaultRockeryType,
      visualVariant: cat.visualVariant,
    };
    const g = buildGardenElementMesh(dummyEl);
    const ghostMat = new THREE.MeshStandardMaterial({
      color: 0x4d9e77,
      emissive: 0x1d4d38,
      transparent: true,
      opacity: 0.55,
      roughness: 0.6,
    });
    const disposedOldMats = new Set<THREE.Material>();
    g.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        const oldMats = Array.isArray(m.material) ? m.material : [m.material];
        for (const old of oldMats) {
          if (old && !disposedOldMats.has(old)) {
            disposedOldMats.add(old);
            old.dispose();
          }
        }
        m.castShadow = false;
        m.receiveShadow = false;
        m.material = ghostMat;
      }
    });
    g.visible = false;
    this.scene.add(g);
    this.setupMaterialForCsm(g);
    this.ghostGroup = g;
  }

  private updatePointerNdc(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private raycastGround(): THREE.Vector3 | null {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null;
    if (this.blueprint) {
      const half = (this.blueprint.gridSize * this.blueprint.cellSize) / 2;
      if (Math.abs(hit.x) > half || Math.abs(hit.z) > half) return null;
    }
    return hit;
  }

  private snapPosition(pt: THREE.Vector3): { x: number; z: number } {
    if (!this.studioCfg.studioGridSnap || !this.blueprint) {
      return { x: Math.round(pt.x * 100) / 100, z: Math.round(pt.z * 100) / 100 };
    }
    const { row, col } = worldToGrid(pt.x, pt.z, this.blueprint.gridSize, this.blueprint.cellSize);
    const w = gridToWorld(row, col, this.blueprint.gridSize, this.blueprint.cellSize);
    return { x: Math.round(w.x * 100) / 100, z: Math.round(w.z * 100) / 100 };
  }

  private raycastElementId(): string | null {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const groups: THREE.Object3D[] = [];
    const useBoundsBroadphase = this.batchingActive && this.elementLayerBounds.size > 0;
    const ray = this.raycaster.ray;

    for (const [id, entry] of this.elementEntries.entries()) {
      if (!entry.group.visible || !this.layerGroups[entry.element.layer].visible) continue;
      if (useBoundsBroadphase) {
        const localBox = this.elementLayerBounds.get(id);
        if (localBox) {
          this.tmpPickBox.copy(localBox);
          const ly = this.layerCurrentY[entry.element.layer];
          if (ly !== 0) {
            this.tmpPickBox.min.y += ly;
            this.tmpPickBox.max.y += ly;
          }
          if (!ray.intersectsBox(this.tmpPickBox)) continue;
        }
      }
      groups.push(entry.group);
    }

    const hits = this.raycaster.intersectObjects(groups, true);
    for (const h of hits) {
      if (h.object.userData?.winterSnow && this.atmosphere.weather !== 'snow') continue;
      let cur: THREE.Object3D | null = h.object;
      let hiddenPart = false;
      while (cur) {
        if (cur.userData?.structuralPart && !cur.visible) {
          hiddenPart = true;
          break;
        }
        if (cur.userData?.elementId) {
          return cur.userData.elementId as string;
        }
        cur = cur.parent;
      }
      if (hiddenPart) continue;
    }
    return null;
  }

  private emitTerrainPaintAt(pt: THREE.Vector3) {
    if (!this.blueprint || !this.callbacks.onPaintTerrain) return;
    const { row, col } = worldToGrid(pt.x, pt.z, this.blueprint.gridSize, this.blueprint.cellSize);
    const rad = Math.max(0, this.studioCfg.studioBrushRadius - 1);
    const cells: Array<{ row: number; col: number }> = [];
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        if (rad > 0 && dr * dr + dc * dc > rad * rad + 0.5) continue;
        const r = row + dr;
        const c = col + dc;
        if (r < 0 || r >= this.blueprint.gridSize || c < 0 || c >= this.blueprint.gridSize) continue;
        const key = `${r},${c}`;
        if (!this.paintedCellsThisStroke.has(key)) {
          this.paintedCellsThisStroke.add(key);
          cells.push({ row: r, col: c });
        }
      }
    }
    if (cells.length > 0) {
      this.callbacks.onPaintTerrain(cells);
    }
  }

  // ==========================================================================
  // DOM & WebGL Context Event Listeners
  // ==========================================================================

  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.updatePointerNdc(e);

    if (this.cameraMode === 'first_person') {
      this.isFpDragging = true;
      this.fpLastX = e.clientX;
      this.fpLastY = e.clientY;
      return;
    }

    if (this.studioCfg.interactiveMode === 'studio') {
      if (this.studioCfg.studioTool === 'paint_terrain') {
        const pt = this.raycastGround();
        if (pt) {
          this.isPaintingTerrain = true;
          this.paintedCellsThisStroke.clear();
          this.emitTerrainPaintAt(pt);
        }
        return;
      }
      if (this.studioCfg.studioTool === 'select') {
        const hitId = this.raycastElementId();
        if (hitId && hitId === this.getActiveSelectedElementId()) {
          const entry = this.elementEntries.get(hitId);
          if (entry) {
            this.isDraggingElement = true;
            this.draggingElementId = hitId;
            this.dragOriginPos = {
              x: entry.element.x,
              z: entry.element.z,
              y: entry.element.yOffset ?? 0,
            };
            this.controls.enabled = false;
          }
        }
      }
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    this.updatePointerNdc(e);

    if (this.cameraMode === 'first_person') {
      if (this.isFpDragging) {
        const dx = e.clientX - this.fpLastX;
        const dy = e.clientY - this.fpLastY;
        this.fpLastX = e.clientX;
        this.fpLastY = e.clientY;
        this.fpYaw -= dx * 0.0042;
        this.fpPitch = Math.max(-0.55, Math.min(0.55, this.fpPitch - dy * 0.0035));
      }
      return;
    }

    if (this.studioCfg.interactiveMode !== 'studio') return;

    const pt = this.raycastGround();

    if (this.isDraggingElement && this.draggingElementId && pt) {
      const snapped = this.snapPosition(pt);
      const entry = this.elementEntries.get(this.draggingElementId);
      if (entry) {
        const previewY = this.getTerrainHeightAt(snapped.x, snapped.z);
        entry.group.position.set(snapped.x, previewY, snapped.z);
        entry.element.x = snapped.x;
        entry.element.z = snapped.z;
        this.selectionGroup.position.set(
          snapped.x,
          previewY + this.layerCurrentY[entry.element.layer],
          snapped.z,
        );
        this.markShadowsDirty();
        this.reflectorDirty = true;
      }
      return;
    }

    if (this.studioCfg.studioTool === 'paint_terrain') {
      if (pt) {
        this.brushRing.visible = true;
        this.brushRing.position.set(pt.x, this.getTerrainHeightAt(pt.x, pt.z) + 0.12, pt.z);
        if (this.isPaintingTerrain) {
          this.emitTerrainPaintAt(pt);
        }
      } else {
        this.brushRing.visible = false;
      }
      return;
    }

    if (this.studioCfg.studioTool === 'place_element' && this.ghostGroup && this.ghostKind) {
      if (pt) {
        const snapped = this.snapPosition(pt);
        this.ghostGroup.visible = true;
        this.ghostGroup.position.set(snapped.x, this.getTerrainHeightAt(snapped.x, snapped.z), snapped.z);
        this.ghostGroup.rotation.y = (this.studioCfg.studioPlaceRotation * Math.PI) / 180;
      } else {
        this.ghostGroup.visible = false;
      }
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.updatePointerNdc(e);

    const movedDist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y,
    );

    if (this.isDraggingElement && this.draggingElementId) {
      const entry = this.elementEntries.get(this.draggingElementId);
      const pt = this.raycastGround();
      if (pt && movedDist > 4) {
        const snapped = this.snapPosition(pt);
        this.callbacks.onMoveElement?.(this.draggingElementId, snapped.x, snapped.z);
      } else if (entry && this.dragOriginPos) {
        // Restore pre-drag transform when drag was canceled or below threshold
        entry.element.x = this.dragOriginPos.x;
        entry.element.z = this.dragOriginPos.z;
        entry.group.position.set(this.dragOriginPos.x, this.dragOriginPos.y, this.dragOriginPos.z);
        this.selectionGroup.position.set(
          this.dragOriginPos.x,
          this.dragOriginPos.y + this.layerCurrentY[entry.element.layer],
          this.dragOriginPos.z,
        );
      }
      this.isDraggingElement = false;
      this.draggingElementId = null;
      this.dragOriginPos = null;
      this.controls.enabled = true;
      return;
    }

    if (this.isPaintingTerrain) {
      this.isPaintingTerrain = false;
      this.paintedCellsThisStroke.clear();
      return;
    }

    if (this.cameraMode === 'first_person') {
      this.isFpDragging = false;
      if (movedDist < 6) {
        const pt = this.raycastGround();
        if (pt && this.isWalkablePosition(pt.x, pt.z)) {
          this.fpTargetPos = pt.clone();
        }
      }
      return;
    }

    if (movedDist > 6) return;

    if (this.studioCfg.interactiveMode === 'studio') {
      if (this.studioCfg.studioTool === 'place_element' && this.studioCfg.studioPlaceKind) {
        const pt = this.raycastGround();
        if (pt) {
          const snapped = this.snapPosition(pt);
          this.callbacks.onPlaceElement?.(snapped.x, snapped.z);
        }
        return;
      }
      if (this.studioCfg.studioTool === 'erase') {
        const hitId = this.raycastElementId();
        if (hitId) {
          this.callbacks.onEraseElement?.(hitId);
        }
        return;
      }
    }

    const hitId = this.raycastElementId();
    this.callbacks.onSelectElement?.(hitId);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (
      document.activeElement?.tagName === 'INPUT' ||
      document.activeElement?.tagName === 'TEXTAREA'
    ) {
      return;
    }
    this.keysDown.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysDown.delete(e.code);
  };

  private cancelActiveInteractions() {
    this.keysDown.clear();
    this.isFpDragging = false;

    if (this.isDraggingElement && this.draggingElementId) {
      const entry = this.elementEntries.get(this.draggingElementId);
      if (entry && this.dragOriginPos) {
        entry.element.x = this.dragOriginPos.x;
        entry.element.z = this.dragOriginPos.z;
        entry.group.position.set(this.dragOriginPos.x, this.dragOriginPos.y, this.dragOriginPos.z);
        this.selectionGroup.position.set(
          this.dragOriginPos.x,
          this.dragOriginPos.y + this.layerCurrentY[entry.element.layer],
          this.dragOriginPos.z,
        );
      }
      this.isDraggingElement = false;
      this.draggingElementId = null;
      this.dragOriginPos = null;
      this.controls.enabled = this.cameraMode !== 'first_person';
    }

    if (this.isPaintingTerrain) {
      this.isPaintingTerrain = false;
      this.paintedCellsThisStroke.clear();
    }
  }

  private onWindowBlur = () => {
    this.cancelActiveInteractions();
  };

  private stripDisposeListener(target: unknown) {
    if (!target || typeof target !== 'object') return;
    const listeners = (target as { _listeners?: Record<string, unknown[]> })._listeners;
    if (listeners && 'dispose' in listeners) {
      delete listeners.dispose;
    }
  }

  private stripStaleDisposeListeners(root: THREE.Object3D | null) {
    if (!root) return;
    const texKeys = [
      'map',
      'normalMap',
      'roughnessMap',
      'aoMap',
      'bumpMap',
      'alphaMap',
      'envMap',
      'emissiveMap',
      'metalnessMap',
      'lightMap',
      'displacementMap',
      'specularMap',
    ] as const;

    root.traverse((obj) => {
      // Strip Object3D-level 'dispose' listeners (e.g. WebGLObjects onInstancedMeshDispose)
      this.stripDisposeListener(obj);

      const anyObj = obj as unknown as {
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material | THREE.Material[];
      };
      if (anyObj.geometry) {
        this.stripDisposeListener(anyObj.geometry);
      }
      if (anyObj.material) {
        const mats = Array.isArray(anyObj.material) ? anyObj.material : [anyObj.material];
        for (const m of mats) {
          if (!m) continue;
          this.stripDisposeListener(m);
          const rec = m as unknown as Record<string, unknown>;
          for (const k of texKeys) {
            if (rec[k]) {
              this.stripDisposeListener(rec[k]);
            }
          }
          if (m instanceof THREE.ShaderMaterial && m.uniforms) {
            for (const u of Object.values(m.uniforms)) {
              if (u && (u.value as THREE.Texture | undefined)?.isTexture) {
                this.stripDisposeListener(u.value);
              }
            }
          }
        }
      }
    });
  }

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.cancelActiveInteractions();

    // Strip stale pre-loss 'dispose' listeners from all surviving Three.js objects so
    // garden switching, terrain rebuilds, or dispose() after restoreContext() never
    // invoke old-context WebGLGeometries/WebGLMaterials/WebGLTextures/InstancedMesh handlers.
    this.stripStaleDisposeListeners(this.scene);
    this.stripStaleDisposeListeners(this.ghostGroup);
    if (this.reflector) {
      this.stripStaleDisposeListeners(this.reflector);
      this.stripDisposeListener(this.reflector.getRenderTarget());
    }
    this.stripDisposeListener(this.reflectorGeo);
    this.clearLayerBatches(true);
    this.stripDisposeListener(this.envTarget);
    this.stripDisposeListener(this.envTarget?.texture);
    this.stripDisposeListener(this.terrainTexture);
    this.stripDisposeListener(this.terrainBumpTex);
    this.stripDisposeListener(this.terrainRoughnessTex);
    this.stripDisposeListener(this.shoreDepthTex);
    this.stripDisposeListener(this.snowTex);
    this.stripDisposeListener(this.mistTex);
    this.stripDisposeListener(this.seasonalTex);
    if (this.groundcoverPack) {
      this.stripDisposeListener(this.groundcoverPack.reedGeometry);
      this.stripDisposeListener(this.groundcoverPack.reedMaterial);
      this.stripDisposeListener(this.groundcoverPack.fernGeometry);
      this.stripDisposeListener(this.groundcoverPack.fernMaterial);
      this.stripDisposeListener(this.groundcoverPack.shrubGeometry);
      this.stripDisposeListener(this.groundcoverPack.shrubMaterial);
      this.groundcoverPack = null;
    }
    if (this.foliageEnhancementPack) {
      this.stripDisposeListener(this.foliageEnhancementPack.backdropTrunkGeometry);
      this.stripDisposeListener(this.foliageEnhancementPack.backdropTrunkMaterial);
      this.stripDisposeListener(this.foliageEnhancementPack.backdropCanopyGeometry);
      this.stripDisposeListener(this.foliageEnhancementPack.backdropCanopyMaterial);
      this.stripDisposeListener(this.foliageEnhancementPack.backdropAccentCanopyGeometry);
      this.stripDisposeListener(this.foliageEnhancementPack.backdropAccentCanopyMaterial);
      this.stripDisposeListener(this.foliageEnhancementPack.lushShrubGeometry);
      this.stripDisposeListener(this.foliageEnhancementPack.lushShrubMaterial);
      this.stripDisposeListener(this.foliageEnhancementPack.lushShrubAccentGeometry);
      this.stripDisposeListener(this.foliageEnhancementPack.lushShrubAccentMaterial);
      this.foliageEnhancementPack = null;
    }
    this.understorySignature = '';
    this.urbanBackdropMats = [];
    this.outerApronSpan = 0;
    if (this.csm) {
      for (const light of this.csm.lights) {
        this.stripDisposeListener(light.shadow.map);
        this.stripDisposeListener(light.shadow.map?.texture);
      }
    }

    // Clear GPU-only handles from the lost context without invoking .dispose() on dead GL handles
    this.scene.environment = null;
    this.envTarget = null;
    this.pmremGenerator = null;
    this.seasonalTex = null;
    if (this.seasonalParticles) {
      this.scene.remove(this.seasonalParticles);
      this.seasonalParticles = null;
    }
    this.waterUniforms.tReflect.value = null;
    this.waterUniforms.uHasReflection.value = 0.0;
    if (this.eavesDripLines) {
      this.scene.remove(this.eavesDripLines);
      this.eavesDripLines = null;
    }
    this.disposeCsm(true);
    this.disposeComposer(true);

    this.callbacks.onContextLost?.();
  };

  private onContextRestored = () => {
    if (this.disposed) return;
    this.contextLost = false;

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();

    this.initCsm();
    if (this.blueprint) {
      this.updateShadowFrustum(this.blueprint);
    }
    this.setupMaterialForCsm(this.distantHillsGroup);
    for (const layer of LAYER_ORDER) {
      this.setupMaterialForCsm(this.layerGroups[layer]);
    }
    if (this.ghostGroup) {
      this.setupMaterialForCsm(this.ghostGroup);
    }

    const reflSize = this.getTargetReflectorSize();
    if (reflSize > 0) {
      this.reflectorGeo = new THREE.PlaneGeometry(120, 120);
      this.reflector = this.createReflector(this.reflectorGeo, reflSize, reflSize);
      this.waterUniforms.tReflect.value = this.reflector.getRenderTarget().texture;
    } else {
      this.reflectorGeo = null;
      this.reflector = null;
      this.waterUniforms.tReflect.value = null;
    }

    if (this.terrainTexture) this.terrainTexture.needsUpdate = true;
    if (this.terrainBumpTex) this.terrainBumpTex.needsUpdate = true;
    if (this.terrainRoughnessTex) this.terrainRoughnessTex.needsUpdate = true;
    if (this.shoreDepthTex) this.shoreDepthTex.needsUpdate = true;
    this.snowTex.needsUpdate = true;
    this.mistTex.needsUpdate = true;

    this.seasonalTex = this.createSeasonalParticleTexture();
    this.seasonalMode = 'none';
    this.initSeasonalParticles();

    if (this.blueprint && !this.terrainMesh) {
      this.terrainSignature = `${this.blueprint.gridSize}_${this.blueprint.cellSize}_${this.blueprint.terrain.map((r) => r.join('')).join('|')}`;
      this.rebuildTerrain(this.blueprint);
    }
    if (this.blueprint) {
      this.rebuildRainEaves(this.blueprint);
      this.rebuildBorrowedScenery(this.blueprint);
      this.rebuildBackdropForest(this.blueprint);
      if (!this.previewMode) {
        this.rebuildUnderstoryShrubs(this.blueprint);
      }
    }

    this.syncLayerBatching(true);
    this.applyDeconstructImmediate();
    this.applyAtmosphereVisuals();
    this.syncSeasonalParticles(true);
    this.markShadowsDirty();
    this.hasBakedInitialShadow = false;
    this.reflectorDirty = true;
    if (this.highQuality) {
      this.initComposer();
      this.syncComposerAtmosphere();
    }
    this.callbacks.onContextRestored?.();
  };

  private initComposer() {
    if (this.composer || this.contextLost || this.disposed) return;

    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const ssaoW = Math.max(128, Math.floor(w * 0.5));
    const ssaoH = Math.max(128, Math.floor(h * 0.5));

    const composer = new EffectComposer(this.renderer);
    composer.setPixelRatio(this.renderer.getPixelRatio());
    composer.setSize(w, h);

    const renderPass = new RenderPass(this.scene, this.camera);
    composer.addPass(renderPass);

    const ssaoPass = new SSAOPass(this.scene, this.camera, ssaoW, ssaoH, 12);
    ssaoPass.kernelRadius = 1.35;
    ssaoPass.minDistance = 0.002;
    ssaoPass.maxDistance = 0.065;
    ssaoPass.output = SSAOPass.OUTPUT.Default;
    composer.addPass(ssaoPass);
    // CRITICAL (Three 0.175.0): composer.addPass overwrites ssaoPass to full resolution!
    ssaoPass.setSize(ssaoW, ssaoH);

    const origSsaoRender = ssaoPass.render.bind(ssaoPass);
    const ssaoInternal = ssaoPass as unknown as {
      copyMaterial?: THREE.ShaderMaterial;
      blurRenderTarget?: THREE.WebGLRenderTarget;
      _renderPass?: (
        renderer: THREE.WebGLRenderer,
        passMaterial: THREE.Material,
        renderTarget: THREE.WebGLRenderTarget | null,
      ) => void;
    };
    this.hasBakedSsao = false;
    this.ssaoDirty = true;

    ssaoPass.render = (
      renderer: THREE.WebGLRenderer,
      writeBuffer: THREE.WebGLRenderTarget,
      readBuffer: THREE.WebGLRenderTarget,
      deltaTime: number,
      maskActive: boolean,
    ) => {
      const camChangedForSsao =
        this.camera.position.distanceToSquared(this.lastSsaoCamPos) > 1e-6 ||
        this.camDirScratch.dot(this.lastSsaoCamDir) < 0.999999 ||
        Math.abs(this.camera.fov - this.lastSsaoFov) > 0.01;
      if (camChangedForSsao) {
        this.ssaoDirty = true;
      }

      // Reuse cached half-res SSAO blur buffer when idle; during rapid camera drag or on heavy
      // shadow/reflector frames defer normal-buffer re-bake so HQ @2x stays strictly < 880K tris
      // while baking pixel-exact architectural AO immediately on settle!
      if (
        this.hasBakedSsao &&
        !this.ssaoDirty &&
        ssaoPass.output === SSAOPass.OUTPUT.Default &&
        ssaoInternal.copyMaterial &&
        ssaoInternal.blurRenderTarget &&
        ssaoInternal._renderPass
      ) {
        ssaoInternal.copyMaterial.uniforms['tDiffuse'].value =
          ssaoInternal.blurRenderTarget.texture;
        ssaoInternal.copyMaterial.blending = THREE.CustomBlending;
        ssaoInternal._renderPass(
          renderer,
          ssaoInternal.copyMaterial,
          ssaoPass.renderToScreen ? null : readBuffer,
        );
        return;
      }

      if (this.deferSsaoBakeThisFrame) {
        // Defer SSAO normal-buffer bake on shadow-cascade/planar-reflection frames (including initial HQ warmup)
        // and during rapid camera drag so HQ @2x single-frame tris never stack above S9.4 (< 1M); fresh AO bakes on settle.
        return;
      }

      const hidden = this.ssaoHiddenStates;
      hidden.clear();
      const hideNode = (obj: THREE.Object3D | null | undefined) => {
        if (!obj || !obj.visible || hidden.has(obj)) return;
        hidden.set(obj, true);
        obj.visible = false;
      };

      // Architectural SSAO only: skip sky, water, distant backdrop, shoreline micro-boulders/reeds,
      // rockeries (already carry baked 3D volumetric vertex AO), flora twigs/foliage, lattice trim,
      // micro-ornaments, particles & overlays for cleaner AO & huge tri savings.
      hideNode(this.skyDome);
      hideNode(this.waterMesh);
      hideNode(this.mistGroup);
      hideNode(this.distantHillsGroup);
      hideNode(this.borrowedSceneryGroup);
      hideNode(this.backdropForestGroup);
      hideNode(this.shorelineGroup);
      hideNode(this.layerGroups.rockery);
      hideNode(this.layerGroups.flora);
      hideNode(this.eavesDripLines);
      hideNode(this.rainLines);
      hideNode(this.snowPoints);
      hideNode(this.seasonalParticles);
      hideNode(this.gridHelper);
      hideNode(this.brushRing);
      hideNode(this.ghostGroup);
      hideNode(this.elevationRailsGroup);
      hideNode(this.selectionGroup);
      hideNode(this.sightlinesGroup);
      hideNode(this.tourPathGroup);

      const walkForSsao = (obj: THREE.Object3D) => {
        if (!obj.visible || hidden.has(obj)) return;
        if (obj.userData?.deconstructDatum || obj.name.startsWith('datum_')) {
          hideNode(obj);
          return;
        }
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (mesh.userData?.foliageRole || mesh.userData?.microDetail || mesh.userData?.skipSsao) {
            hideNode(mesh);
            return;
          }
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            if (mat && (mat.alphaTest > 0 || mat.transparent)) {
              hideNode(mesh);
              return;
            }
          }
        }
        const children = obj.children;
        for (let i = 0; i < children.length; i++) {
          walkForSsao(children[i]);
        }
      };
      walkForSsao(this.scene);

      try {
        origSsaoRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
        this.hasBakedSsao = true;
        this.ssaoDirty = false;
        this.lastSsaoCamPos.copy(this.camera.position);
        this.lastSsaoCamDir.copy(this.camDirScratch);
        this.lastSsaoFov = this.camera.fov;
      } finally {
        for (const [obj, prev] of hidden) {
          obj.visible = prev;
        }
        hidden.clear();
      }
    };

    const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.16, 0.35, 1.08);
    composer.addPass(bloomPass);

    const outputPass = new OutputPass();
    composer.addPass(outputPass);

    this.composer = composer;
    this.renderPass = renderPass;
    this.ssaoPass = ssaoPass;
    this.bloomPass = bloomPass;
    this.outputPass = outputPass;
  }

  private syncComposerAtmosphere() {
    if (!this.bloomPass) return;
    if (this.atmosphere.timeOfDay === 'night') {
      this.bloomPass.threshold = 0.72;
      this.bloomPass.strength = 0.44;
      this.bloomPass.radius = 0.55;
    } else {
      this.bloomPass.threshold = 1.08;
      this.bloomPass.strength = 0.16;
      this.bloomPass.radius = 0.35;
    }
  }

  private disposeComposer(skipGpuDispose = false) {
    if (!this.composer && !this.ssaoPass && !this.bloomPass && !this.outputPass && !this.renderPass) {
      return;
    }

    type QuadLike = { _mesh?: { geometry?: THREE.BufferGeometry; material?: THREE.Material } };
    type PassWithQuad = {
      _fsQuad?: QuadLike;
      fsQuad?: QuadLike;
    };

    const stripPassQuad = (passObj: PassWithQuad | null | undefined) => {
      if (!passObj) return;
      for (const q of [passObj._fsQuad, passObj.fsQuad]) {
        if (!q?._mesh) continue;
        this.stripDisposeListener(q._mesh.geometry);
        this.stripDisposeListener(q._mesh.material);
      }
    };

    const ssaoAny = this.ssaoPass as unknown as (PassWithQuad & {
      noiseTexture?: THREE.DataTexture;
      ssaoMaterial?: THREE.ShaderMaterial;
      normalMaterial?: THREE.Material;
      depthRenderMaterial?: THREE.Material;
      blurMaterial?: THREE.Material;
      copyMaterial?: THREE.Material;
      beautyRenderTarget?: THREE.WebGLRenderTarget;
      normalRenderTarget?: THREE.WebGLRenderTarget & { depthTexture?: THREE.DepthTexture };
      ssaoRenderTarget?: THREE.WebGLRenderTarget;
      blurRenderTarget?: THREE.WebGLRenderTarget;
    }) | null;

    const bloomAny = this.bloomPass as unknown as (PassWithQuad & {
      materialHighPassFilter?: THREE.Material;
      compositeMaterial?: THREE.Material;
      blendMaterial?: THREE.Material;
      _basic?: THREE.Material;
      basic?: THREE.Material;
      separableBlurMaterials?: THREE.Material[];
      renderTargetBright?: THREE.WebGLRenderTarget;
      renderTargetsHorizontal?: THREE.WebGLRenderTarget[];
      renderTargetsVertical?: THREE.WebGLRenderTarget[];
    }) | null;

    const outputAny = this.outputPass as unknown as (PassWithQuad & {
      material?: THREE.Material;
    }) | null;

    const composerAny = this.composer as unknown as {
      renderTarget1?: THREE.WebGLRenderTarget;
      renderTarget2?: THREE.WebGLRenderTarget;
      copyPass?: PassWithQuad & { material?: THREE.Material };
    } | null;

    if (skipGpuDispose) {
      stripPassQuad(this.renderPass as unknown as PassWithQuad);
      stripPassQuad(ssaoAny);
      stripPassQuad(bloomAny);
      stripPassQuad(outputAny);
      stripPassQuad(composerAny?.copyPass);

      if (ssaoAny) {
        this.stripDisposeListener(ssaoAny.noiseTexture);
        this.stripDisposeListener(ssaoAny.ssaoMaterial);
        this.stripDisposeListener(ssaoAny.normalMaterial);
        this.stripDisposeListener(ssaoAny.depthRenderMaterial);
        this.stripDisposeListener(ssaoAny.blurMaterial);
        this.stripDisposeListener(ssaoAny.copyMaterial);
        this.stripDisposeListener(ssaoAny.beautyRenderTarget);
        this.stripDisposeListener(ssaoAny.beautyRenderTarget?.texture);
        this.stripDisposeListener(ssaoAny.normalRenderTarget);
        this.stripDisposeListener(ssaoAny.normalRenderTarget?.texture);
        this.stripDisposeListener(ssaoAny.normalRenderTarget?.depthTexture);
        this.stripDisposeListener(ssaoAny.ssaoRenderTarget);
        this.stripDisposeListener(ssaoAny.ssaoRenderTarget?.texture);
        this.stripDisposeListener(ssaoAny.blurRenderTarget);
        this.stripDisposeListener(ssaoAny.blurRenderTarget?.texture);
      }
      if (bloomAny) {
        this.stripDisposeListener(bloomAny.materialHighPassFilter);
        this.stripDisposeListener(bloomAny.compositeMaterial);
        this.stripDisposeListener(bloomAny.blendMaterial);
        this.stripDisposeListener(bloomAny._basic);
        this.stripDisposeListener(bloomAny.basic);
        for (const m of bloomAny.separableBlurMaterials ?? []) {
          this.stripDisposeListener(m);
        }
        this.stripDisposeListener(bloomAny.renderTargetBright);
        this.stripDisposeListener(bloomAny.renderTargetBright?.texture);
        for (const rt of bloomAny.renderTargetsHorizontal ?? []) {
          this.stripDisposeListener(rt);
          this.stripDisposeListener(rt?.texture);
        }
        for (const rt of bloomAny.renderTargetsVertical ?? []) {
          this.stripDisposeListener(rt);
          this.stripDisposeListener(rt?.texture);
        }
      }
      if (outputAny) {
        this.stripDisposeListener(outputAny.material);
      }
      if (composerAny) {
        this.stripDisposeListener(composerAny.renderTarget1);
        this.stripDisposeListener(composerAny.renderTarget1?.texture);
        this.stripDisposeListener(composerAny.renderTarget2);
        this.stripDisposeListener(composerAny.renderTarget2?.texture);
        this.stripDisposeListener(composerAny.copyPass?.material);
      }
    } else {
      // Three 0.175.0 leak fix: SSAOPass.dispose() omits noiseTexture & ssaoMaterial,
      // and UnrealBloomPass.dispose() omits materialHighPassFilter.
      ssaoAny?.noiseTexture?.dispose();
      ssaoAny?.ssaoMaterial?.dispose();
      ssaoAny?.normalRenderTarget?.depthTexture?.dispose();
      this.ssaoPass?.dispose();
      bloomAny?.materialHighPassFilter?.dispose();
      this.bloomPass?.dispose();
      this.outputPass?.dispose();
      this.renderPass?.dispose();
      this.composer?.dispose();
    }

    this.renderPass = null;
    this.ssaoPass = null;
    this.bloomPass = null;
    this.outputPass = null;
    this.composer = null;
    this.hasBakedSsao = false;
    this.ssaoDirty = true;
  }

  private bindEvents() {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
  }

  private unbindEvents() {
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
  }

  private handleResize() {
    if (this.disposed || this.contextLost) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.csm?.updateFrustums();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
      if (this.ssaoPass) {
        const ssaoW = Math.max(128, Math.floor(w * 0.5));
        const ssaoH = Math.max(128, Math.floor(h * 0.5));
        this.ssaoPass.setSize(ssaoW, ssaoH);
      }
    }

    // Preserve adaptive planar pond mirror RT across viewport resizes (768 default / 1024 HQ)
    if (this.reflector) {
      const reflSize = this.getTargetReflectorSize();
      const rt = this.reflector.getRenderTarget();
      if (reflSize > 0 && (rt.width !== reflSize || rt.height !== reflSize)) {
        rt.setSize(reflSize, reflSize);
      }
    }
    this.markShadowsDirty();
    this.hasBakedInitialShadow = false;
    this.hasBakedSsao = false;
    this.reflectorDirty = true;
  }

  // ==========================================================================
  // Main 60FPS Render Loop (with Culled Offscreen Planar Water Reflection)
  // ==========================================================================

  private renderWaterReflectionPass(cameraMoved: boolean): boolean {
    const canReflect =
      !this.previewMode &&
      this.reflector !== null &&
      this.reflectorGeo !== null &&
      !this.contextLost &&
      !this.isReflectionPass &&
      this.waterMesh !== null &&
      this.waterMesh.visible &&
      this.layerGroups.terrain.visible &&
      !(this.deconstruct.enabled && this.deconstruct.layerExplosion > 0.05) &&
      this.cameraMode !== 'plan' &&
      this.camera.position.y > -0.04;

    if (!canReflect || !this.waterMesh || !this.reflector || !this.reflectorGeo) {
      this.waterUniforms.uHasReflection.value = 0.0;
      return false;
    }

    // Reuse cached planar reflection texture when idle; during rapid drag update every 3rd frame
    // and immediately on settle/atmosphere/deconstruct change.
    const camChangedForReflect =
      cameraMoved ||
      this.camera.position.distanceToSquared(this.lastReflectCamPos) > 1e-5 ||
      this.camDirScratch.dot(this.lastReflectCamDir) < 0.99998;

    if (cameraMoved) {
      if (!camChangedForReflect && !this.reflectorDirty && this.waterUniforms.uHasReflection.value > 0.5) {
        return false;
      }
      if (this.waterUniforms.uHasReflection.value > 0.5) {
        this.reflectorFrameSkip = (this.reflectorFrameSkip + 1) % 3;
        if (this.reflectorFrameSkip !== 0) return false;
      }
    } else if (!this.reflectorDirty && !camChangedForReflect && this.waterUniforms.uHasReflection.value > 0.5) {
      return false;
    }

    this.isReflectionPass = true;
    const prevShadowNeedsUpdate = this.renderer.shadowMap.needsUpdate;
    this.renderer.shadowMap.needsUpdate = false;

    const hiddenForReflect: Array<{ obj: THREE.Object3D; prev: boolean }> = [];
    const hideTmp = (obj: THREE.Object3D | null | undefined) => {
      if (!obj || !obj.visible) return;
      hiddenForReflect.push({ obj, prev: obj.visible });
      obj.visible = false;
    };

    try {
      // Hide water mesh (prevents WebGL RT feedback loop), terrain subfloor, overlays, particles,
      // low shoreline boulders/reeds/ferns, distant hills, outer townhouses, understory shrubs & micro detail!
      hideTmp(this.waterMesh);
      hideTmp(this.terrainMesh);
      hideTmp(this.brushRing);
      hideTmp(this.selectionGroup);
      hideTmp(this.gridHelper);
      hideTmp(this.ghostGroup);
      hideTmp(this.distantHillsGroup);
      hideTmp(this.shorelineGroup);
      hideTmp(this.understoryShrubsGroup);
      hideTmp(this.rainLines);
      hideTmp(this.snowPoints);
      hideTmp(this.seasonalParticles);
      hideTmp(this.mistGroup);
      hideTmp(this.eavesDripLines);
      hideTmp(this.sightlinesGroup);
      hideTmp(this.tourPathGroup);
      hideTmp(this.elevationRailsGroup);

      // Skip far outer Suzhou townhouses & trunks in planar pond reflection (blocked by garden walls)
      for (const ch of this.backdropForestGroup.children) {
        if (
          ch.name === 'backdrop_forest_trunks' ||
          ch.name === 'urban_suzhou_walls' ||
          ch.name === 'urban_suzhou_roofs' ||
          ch.name === 'urban_suzhou_timber' ||
          ch.name === 'urban_suzhou_windows'
        ) {
          hideTmp(ch);
        }
      }

      // Keep iconic Suzhou borrowed pagodas reflected in ponds while skipping far horizontal ridges/streets
      for (const ch of this.borrowedSceneryGroup.children) {
        if (
          ch.name.startsWith('borrowed_waterfront_streetscape_') ||
          ch.name === 'borrowed_lingyan_tianping_ridge' ||
          ch.name === 'borrowed_gate_of_the_orient_skyline'
        ) {
          hideTmp(ch);
        }
      }

      // Skip batched & unbatched micro details, interior trim, and far rear-courtyard meshes (>10m from water)
      for (const layer of LAYER_ORDER) {
        for (const ch of this.layerBatchGroups[layer].children) {
          if (ch.userData.microDetail || ch.userData.skipReflect) {
            hideTmp(ch);
          }
        }
      }
      for (const entry of this.elementEntries.values()) {
        const k = entry.element.kind;
        if (
          k === 'lotus_pond' ||
          k === 'rock_scatter' ||
          k === 'lantern_stone' ||
          k === 'stone_table' ||
          k === 'stepping_stones'
        ) {
          hideTmp(entry.group);
        }
      }

      this.camera.updateMatrixWorld();
      this.reflector.updateMatrixWorld(true);
      this.reflector.forceUpdate = true;
      this.reflector.onBeforeRender(
        this.renderer,
        this.scene,
        this.camera,
        this.reflectorGeo,
        this.reflector.material as THREE.Material,
        this.layerGroups.terrain,
      );

      const refMat = this.reflector.material as THREE.ShaderMaterial;
      const texMat = refMat.uniforms['textureMatrix']?.value as THREE.Matrix4 | undefined;
      if (texMat) {
        this.reflectWorldMatrix.copy(texMat).multiply(this.reflectorInvWorld);
        this.waterUniforms.uReflectMatrix.value.copy(this.reflectWorldMatrix);
        this.waterUniforms.tReflect.value = this.reflector.getRenderTarget().texture;
        this.waterUniforms.uHasReflection.value = 1.0;
      } else {
        this.waterUniforms.uHasReflection.value = 0.0;
      }
      this.reflectorDirty = false;
      this.lastReflectCamPos.copy(this.camera.position);
      this.lastReflectCamDir.copy(this.camDirScratch);
      return true;
    } finally {
      for (const rec of hiddenForReflect) {
        rec.obj.visible = rec.prev;
      }
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = prevShadowNeedsUpdate;
      this.isReflectionPass = false;
    }
  }

  private tick = (now: number) => {
    if (this.disposed || this.paused) {
      this.rafId = null;
      return;
    }
    this.rafId = requestAnimationFrame(this.tick);

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.elapsedTotal += dt;

    // 1. Water, sky & rain eaves shader animations + smooth fog, rain-wetness & hall interior glow coupling
    this.waterUniforms.uTime.value = this.elapsedTotal;
    this.skyUniforms.uTime.value = this.elapsedTotal;
    this.eavesDripUniforms.uTime.value = this.elapsedTotal;
    if (this.scene.fog instanceof THREE.FogExp2) {
      const targetFog = this.getEffectiveFogDensity();
      this.scene.fog.density += (targetFog - this.scene.fog.density) * Math.min(1, dt * 8);
    }
    const atmosLerp = 1 - Math.exp(-12 * dt);
    if (Math.abs(this.targetWetness - this.currentWetness) > 0.0005) {
      this.currentWetness += (this.targetWetness - this.currentWetness) * atmosLerp;
      if (Math.abs(this.targetWetness - this.currentWetness) <= 0.003) {
        this.currentWetness = this.targetWetness;
        this.reflectorDirty = true;
      }
      this.applyDynamicSurfaceWetness(this.currentWetness);
    }
    if (Math.abs(this.targetInteriorGlow - this.currentInteriorGlow) > 0.0005) {
      this.currentInteriorGlow += (this.targetInteriorGlow - this.currentInteriorGlow) * atmosLerp;
      if (Math.abs(this.targetInteriorGlow - this.currentInteriorGlow) <= 0.003) {
        this.currentInteriorGlow = this.targetInteriorGlow;
        this.reflectorDirty = true;
      }
      this.applyDynamicInteriorGlow(this.currentInteriorGlow);
    }

    // 2. Smooth Cubic Camera Fly-Through (with D2 lookAt fix in first_person!)
    if (this.camAnim.active) {
      this.camAnim.elapsed += dt;
      const rawT = Math.min(1, this.camAnim.elapsed / this.camAnim.duration);
      const ease = 1 - Math.pow(1 - rawT, 3);
      this.camera.position.lerpVectors(this.camAnim.fromPos, this.camAnim.toPos, ease);
      this.controls.target.lerpVectors(this.camAnim.fromTarget, this.camAnim.toTarget, ease);
      const nextFov = this.camAnim.fromFov + (this.camAnim.toFov - this.camAnim.fromFov) * ease;
      const fovChanged = Math.abs(nextFov - this.camera.fov) > 0.01;
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
      if (fovChanged) {
        this.csm?.updateFrustums();
        this.markShadowsDirty();
      }
      if (this.cameraMode === 'first_person') {
        this.camera.lookAt(this.controls.target);
      }
      if (rawT >= 1) {
        this.camAnim.active = false;
        this.csm?.updateFrustums();
        this.markShadowsDirty();
        this.reflectorDirty = true;
      }
    }

    // 3. First-person strolling or OrbitControls update (with ground floor clamp in upward-pitch viewpoint/framing modes)
    if (this.cameraMode === 'first_person') {
      this.updateFirstPerson(dt);
    } else {
      this.controls.update();
      if (this.cameraMode === 'viewpoint' || this.cameraMode === 'framing') {
        const groundY = Math.max(
          0,
          this.getTerrainHeightAt(this.camera.position.x, this.camera.position.z),
        );
        const minCamY = groundY + 0.45;
        if (this.camera.position.y < minCamY) {
          this.camera.position.y = minCamY;
          this.camera.lookAt(this.controls.target);
        }
      }
    }

    // 4. Animate 6-layer & single-building architectural dissection
    this.animateDeconstructLerp(dt);

    // 5. Animate Koi fish swimming in lotus ponds + gentle flora wind sway
    const weather: Weather = this.atmosphere.weather;
    const animateWind = !(this.previewMode && this.batchingActive);
    for (const entry of this.elementEntries.values()) {
      if (animateWind && entry.element.layer === 'flora') {
        animateFloraWind(entry.group, this.elapsedTotal, weather);
      }
      if (entry.element.kind !== 'lotus_pond') continue;
      entry.group.traverse((obj) => {
        const koi = obj.userData.koiSwim as
          | { radius: number; speed: number; phase: number }
          | undefined;
        if (!koi) return;
        const ang = this.elapsedTotal * koi.speed + koi.phase;
        obj.position.x = Math.cos(ang) * koi.radius;
        obj.position.z = Math.sin(ang) * koi.radius;
        obj.rotation.y = -ang + Math.sin(this.elapsedTotal * 7.2 + koi.phase) * 0.12;
      });
    }

    // 6. Animate Tour Path beacons
    if (this.tourPathGroup.visible && this.tourCurve) {
      for (const b of this.tourBeacons) {
        const t = (this.elapsedTotal * 0.08 + b.offset) % 1;
        this.tourCurve.getPointAt(t, b.mesh.position);
        b.mesh.position.y += 0.12;
      }
    }

    // 7. Weather particles (Rain, Snow & Drifting Mist)
    this.animateWeather(dt);

    // 8. Shadow-Map Idle Caching (synced strictly with CSM.update()), culled planar water reflection & main render
    if (!this.contextLost) {
      this.camera.updateMatrixWorld();
      this.camera.getWorldDirection(this.camDirScratch);
      const cameraMoved =
        this.camera.position.distanceToSquared(this.prevFrameCamPos) > 1e-6 ||
        this.camDirScratch.dot(this.prevFrameCamDir) < 0.999999;
      this.prevFrameCamPos.copy(this.camera.position);
      this.prevFrameCamDir.copy(this.camDirScratch);

      if (cameraMoved) {
        this.shadowMotionActive = true;
        this.shadowSettleFrames = 0;
      } else if (this.shadowMotionActive) {
        this.shadowSettleFrames += 1;
        if (this.shadowSettleFrames >= 2) {
          this.shadowMotionActive = false;
          this.shadowsDirty = true;
        }
      }

      const shadowPosThresholdSq = this.previewMode ? 9.0 : this.highQuality ? 144.0 : 25.0;
      const shadowDirThreshold = this.previewMode ? 0.98 : this.highQuality ? 0.88 : 0.96;
      const crossedShadowThreshold =
        this.camera.position.distanceToSquared(this.lastShadowCamPos) > shadowPosThresholdSq ||
        this.camDirScratch.dot(this.lastShadowCamDir) < shadowDirThreshold;

      if (this.shadowsDirty || crossedShadowThreshold) {
        const cascadeCount = this.csm ? this.csm.lights.length : 0;
        this.pendingShadowCascades.length = 0;
        for (let i = 0; i < cascadeCount; i++) {
          this.pendingShadowCascades.push(i);
        }
        this.shadowsDirty = false;
        this.lastShadowCamPos.copy(this.camera.position);
        this.lastShadowCamDir.copy(this.camDirScratch);
        this.reflectorDirty = true;
      }

      // Stagger CSM cascade bakes (1 cascade/frame), planar reflection frames & SSAO re-bakes
      // so peak single-frame tris never spike above S9 budget even in HQ @2x!
      let didHeavyAuxPass = false;
      if (this.pendingShadowCascades.length > 0 && this.csm) {
        didHeavyAuxPass = true;
        const cascadeIdx = this.pendingShadowCascades.shift()!;
        const lights = this.csm.lights;
        for (let i = 0; i < lights.length; i++) {
          if (i !== cascadeIdx) {
            this.savedCsmLightPos[i].copy(lights[i].position);
            this.savedCsmLightTarget[i].copy(lights[i].target.position);
          }
        }
        this.csm.update();
        for (let i = 0; i < lights.length; i++) {
          if (i !== cascadeIdx) {
            lights[i].position.copy(this.savedCsmLightPos[i]);
            lights[i].target.position.copy(this.savedCsmLightTarget[i]);
            lights[i].shadow.needsUpdate = false;
          } else {
            lights[i].shadow.needsUpdate = true;
          }
        }
        this.renderer.shadowMap.needsUpdate = true;
        if (!this.hasBakedInitialShadow && this.pendingShadowCascades.length === 0) {
          this.hasBakedInitialShadow = true;
        }
      } else {
        this.renderer.shadowMap.needsUpdate = false;
        didHeavyAuxPass = this.renderWaterReflectionPass(cameraMoved);
      }

      if (this.highQuality && this.composer) {
        this.deferSsaoBakeThisFrame = didHeavyAuxPass || cameraMoved;
        if (this.ssaoPass) {
          const ssaoUniforms = this.ssaoPass.ssaoMaterial.uniforms;
          ssaoUniforms['cameraProjectionMatrix']?.value.copy(this.camera.projectionMatrix);
          ssaoUniforms['cameraInverseProjectionMatrix']?.value.copy(
            this.camera.projectionMatrixInverse,
          );
          if (ssaoUniforms['cameraNear']) ssaoUniforms['cameraNear'].value = this.camera.near;
          if (ssaoUniforms['cameraFar']) ssaoUniforms['cameraFar'].value = this.camera.far;
        }
        this.composer.render();
        this.deferSsaoBakeThisFrame = false;
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }
  };

  private startLoop() {
    if (this.rafId === null && !this.disposed && !this.paused) {
      this.lastFrameTime = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    }
  }
}
