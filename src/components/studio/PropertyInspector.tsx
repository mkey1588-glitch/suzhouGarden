import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Compass,
  Copy,
  Eye,
  EyeOff,
  Info,
  Layers,
  ListTree,
  RotateCcw,
  ScrollText,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ELEMENT_CATALOG_BY_KIND } from '../../engine/elementCatalog';
import { LATTICE_MOTIFS } from '../../data/compendium';
import {
  ANATOMY_KB_MAP,
  KB_VIEW_ENTRY_TITLES,
  KB_VIEW_TEXTS,
  MOTIF_KB_MAP,
  STUDIO_QUOTES,
} from '../../data/kb.views.generated';
import type {
  GardenBlueprint,
  GardenDesignMetrics,
  GardenElement,
  LatticePattern,
  RoofStyle,
  TimberFinish,
} from '../../types/blueprint';
import { KbAnchorDisclosure } from '../dossier/KbRefList';

export type InspectorTab = 'inspector' | 'metrics';

const ROOF_OPTIONS: Array<{ value: RoofStyle; label: string; desc: string }> = [
  { value: 'xieshan', label: '歇山顶', desc: '九脊重翼·庄重典雅' },
  { value: 'yingshan', label: '硬山顶', desc: '双坡山墙·素朴明快' },
  { value: 'juanpeng', label: '卷棚顶', desc: '弧顶无脊·清柔雅致' },
  { value: 'zuanjian', label: '攒尖顶', desc: '聚于宝顶·亭阁绝配' },
];

const TIMBER_OPTIONS: Array<{
  value: TimberFinish;
  label: string;
  swatch: string;
}> = [
  { value: 'chestnut', label: '栗壳古木', swatch: '#4B3224' },
  { value: 'vermilion', label: '朱红漆柱', swatch: '#8E2920' },
  { value: 'nanmu', label: '楠木原色', swatch: '#9E7348' },
];

const LATTICE_OPTIONS: Array<{ value: LatticePattern; label: string }> = [
  { value: 'ice_crack', label: '冰裂纹' },
  { value: 'begonia', label: '海棠纹' },
  { value: 'swastika', label: '万字纹' },
  { value: 'rhombus', label: '菱花纹' },
  { value: 'octagonal', label: '八角纹' },
];

const PRESET_PLAQUES = [
  '清风阁',
  '听雨轩',
  '映月亭',
  '涵碧堂',
  '香雪居',
  '寻幽',
  '竹深处',
  '问水榭',
];

const QUICK_ROTATION_DEGS = [0, 45, 90, 180, 270];

const LAYER_LABELS: Record<string, string> = {
  terrain: '山水地形',
  rockery: '叠山置石',
  walls: '粉墙漏窗',
  corridors: '曲廊桥径',
  buildings: '厅堂亭榭',
  flora: '四时花木',
};

function normalizeDeg(deg: number): number {
  const rounded = Math.round(deg) % 360;
  return rounded < 0 ? rounded + 360 : rounded;
}

function getRankLabel(score: number): { title: string; color: string } {
  if (score >= 90) return { title: '巧夺天工', color: '#A9382C' };
  if (score >= 80) return { title: '宛自天开', color: '#4D6E59' };
  if (score >= 68) return { title: '颇具雅韵', color: '#B88B4A' };
  if (score >= 50) return { title: '初具雏形', color: '#5C7F84' };
  return { title: '方兴未艾', color: '#6E787B' };
}

export interface PropertyInspectorProps {
  blueprint: GardenBlueprint;
  selectedElement: GardenElement | null;
  metrics: GardenDesignMetrics;
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  onSelectElement: (id: string | null) => void;
  onUpdateElement: (id: string, patch: Partial<GardenElement>) => void;
  onDuplicateElement: (id: string) => void;
  onDeleteElement: (id: string) => void;
  showSightlinesOverlay: boolean;
  onToggleSightlinesOverlay: () => void;
  onClose?: () => void;
}

export const PropertyInspector: React.FC<PropertyInspectorProps> = ({
  blueprint,
  selectedElement,
  metrics,
  activeTab,
  onChangeTab,
  onSelectElement,
  onUpdateElement,
  onDuplicateElement,
  onDeleteElement,
  showSightlinesOverlay,
  onToggleSightlinesOverlay,
  onClose,
}) => {
  const [outlinerFilter, setOutlinerFilter] = useState<string>('all');

  const halfExtent = (blueprint.gridSize * blueprint.cellSize) / 2;
  const catalogMeta = selectedElement
    ? ELEMENT_CATALOG_BY_KIND[selectedElement.kind]
    : null;

  const supportsPlaque =
    selectedElement &&
    (selectedElement.category === 'building' ||
      selectedElement.category === 'corridor' ||
      selectedElement.kind === 'gate_moon' ||
      selectedElement.kind === 'gate_begonia');

  const supportsRoof =
    selectedElement &&
    (selectedElement.category === 'building' ||
      selectedElement.category === 'corridor');

  const supportsTimber =
    selectedElement &&
    (selectedElement.category === 'building' ||
      selectedElement.category === 'corridor' ||
      selectedElement.category === 'bridge');

  const supportsLattice =
    selectedElement &&
    (selectedElement.category === 'building' ||
      selectedElement.category === 'corridor' ||
      selectedElement.category === 'wall');

  const rank = getRankLabel(metrics.overallScore);

  const filteredOutlinerElements = useMemo(() => {
    if (outlinerFilter === 'all') return blueprint.elements;
    return blueprint.elements.filter((el) => el.layer === outlinerFilter);
  }, [blueprint.elements, outlinerFilter]);

  const rotationDeg = selectedElement
    ? normalizeDeg(selectedElement.rotation)
    : 0;

  return (
    <aside className="flex h-full w-80 max-w-[85vw] shrink-0 flex-col border-l border-[#2E3A42]/14 bg-[#FBF9F4]/96 text-[#181F26] backdrop-blur-md">
      {/* Top Tab Bar */}
      <div className="flex items-center gap-1 border-b border-[#2E3A42]/12 bg-[#F6F2E9] p-1.5">
        <div className="grid flex-1 grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => onChangeTab('inspector')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-all ${
              activeTab === 'inspector'
                ? 'bg-[#181F26] text-[#F6F2E9] shadow-xs'
                : 'text-[#2E3A42] hover:bg-[#EFE9DC]'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            <span className="font-serif-sc">构件属性</span>
            {selectedElement && (
              <span className="h-1.5 w-1.5 rounded-full bg-[#E5B977]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('metrics')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-all ${
              activeTab === 'metrics'
                ? 'bg-[#181F26] text-[#F6F2E9] shadow-xs'
                : 'text-[#2E3A42] hover:bg-[#EFE9DC]'
            }`}
          >
            <Award className="h-3.5 w-3.5" />
            <span className="font-serif-sc">《园冶》评析</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                activeTab === 'metrics'
                  ? 'bg-[#A9382C] text-[#F6F2E9]'
                  : 'bg-[#A9382C]/14 text-[#A9382C]'
              }`}
            >
              {metrics.overallScore}
            </span>
          </button>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-lg p-1.5 text-[#6E787B] hover:bg-[#EFE9DC] hover:text-[#181F26] lg:hidden"
            aria-label="关闭属性面板"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* PANEL A: Selected Element Architectural Inspector or Scene Outliner */}
      {activeTab === 'inspector' ? (
        selectedElement ? (
          <div className="museum-scroll flex-1 space-y-4 overflow-y-auto p-3.5">
            {/* Element Header & Quick Actions */}
            <div className="rounded-xl border border-[#2E3A42]/14 bg-[#F6F2E9] p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    <span className="seal-stamp px-1.5 py-0.5 text-[10px]">
                      {LAYER_LABELS[selectedElement.layer] ??
                        selectedElement.layer}
                    </span>
                    <span className="text-[10px] text-[#6E787B]">
                      {catalogMeta?.name ?? selectedElement.kind}
                    </span>
                  </div>
                  <h3 className="truncate font-serif-sc text-sm font-bold text-[#181F26]">
                    {selectedElement.plaqueText
                      ? `「${selectedElement.plaqueText}」· ${selectedElement.name}`
                      : selectedElement.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectElement(null)}
                  className="inline-flex min-h-6 items-center rounded-md px-2 py-1 text-[10px] text-[#6E787B] hover:bg-[#EFE9DC] hover:text-[#181F26]"
                >
                  取消选中
                </button>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onDuplicateElement(selectedElement.id)}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[#2E3A42]/16 bg-[#FBF9F4] py-1.5 text-xs font-medium text-[#181F26] transition-colors hover:border-[#4D6E59] hover:text-[#355240]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>复制构件</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteElement(selectedElement.id)}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[#A9382C]/30 bg-[#A9382C]/8 py-1.5 text-xs font-medium text-[#A9382C] transition-colors hover:bg-[#A9382C] hover:text-[#F6F2E9]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>拆除构件</span>
                </button>
              </div>
            </div>

            {/* Name & Custom Calligraphy Plaque */}
            <section className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#2E3A42]">
                <ScrollText className="h-3.5 w-3.5 text-[#A9382C]" />
                <span>名称与匾额题字</span>
              </div>

              <div>
                <label
                  htmlFor="studio-inspector-element-name"
                  className="mb-1 block text-[11px] text-[#6E787B]"
                >
                  构件称谓
                </label>
                <input
                  id="studio-inspector-element-name"
                  name="studio-inspector-element-name"
                  type="text"
                  aria-label="构件称谓"
                  title="编辑选中构件称谓"
                  value={selectedElement.name}
                  maxLength={24}
                  onChange={(e) =>
                    onUpdateElement(selectedElement.id, {
                      name: e.target.value,
                      label: e.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-[#2E3A42]/16 bg-[#FBF9F4] px-2.5 py-1.5 text-xs text-[#181F26] focus:border-[#A9382C] focus:outline-none"
                />
              </div>

              {supportsPlaque && (
                <div className="rounded-lg border border-[#B88B4A]/35 bg-[#B88B4A]/7 p-2.5">
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="studio-inspector-plaque-text"
                      className="font-serif-sc text-[11px] font-semibold text-[#7A5620]"
                    >
                      自定义檐下匾额题字
                    </label>
                    <span className="text-[9px] text-[#8C652D]">
                      实时渲染于三维屋檐
                    </span>
                  </div>
                  <input
                    id="studio-inspector-plaque-text"
                    name="studio-inspector-plaque-text"
                    type="text"
                    aria-label="自定义檐下匾额题字"
                    title="输入或选择建筑檐下匾额题字"
                    value={selectedElement.plaqueText ?? ''}
                    maxLength={8}
                    placeholder="如：远香堂、听雨轩、月到风来…"
                    onChange={(e) =>
                      onUpdateElement(selectedElement.id, {
                        plaqueText: e.target.value,
                      })
                    }
                    className="w-full rounded-md border border-[#B88B4A]/45 bg-[#FBF9F4] px-2.5 py-1.5 font-serif-sc text-sm font-semibold tracking-[0.2em] text-[#181F26] placeholder:font-sans placeholder:text-xs placeholder:font-normal placeholder:tracking-normal placeholder:text-[#6E787B]/70 focus:border-[#A9382C] focus:outline-none"
                  />
                  <div className="mt-2 flex flex-wrap gap-1">
                    {PRESET_PLAQUES.map((text) => (
                      <button
                        key={text}
                        type="button"
                        onClick={() =>
                          onUpdateElement(selectedElement.id, {
                            plaqueText: text,
                          })
                        }
                        className="inline-flex min-h-6 min-w-6 items-center justify-center rounded border border-[#B88B4A]/30 bg-[#FBF9F4] px-1.5 py-0.5 font-serif-sc text-[10px] text-[#5C4422] transition-colors hover:border-[#A9382C] hover:text-[#A9382C]"
                      >
                        {text}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <div className="lattice-divider" />

            {/* Precision Spatial Transform */}
            <section className="space-y-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#2E3A42]">
                <Compass className="h-3.5 w-3.5 text-[#5C7F84]" />
                <span>精确定位与尺度</span>
              </div>

              {/* X / Z Coordinates */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="mb-1 flex items-center justify-between text-[10px] text-[#6E787B]">
                    <label htmlFor="studio-inspector-pos-x">东西坐标 X</label>
                    <span className="font-mono text-[#181F26]">
                      {selectedElement.x.toFixed(1)}m
                    </span>
                  </div>
                  <input
                    id="studio-inspector-pos-x"
                    name="studio-inspector-pos-x"
                    type="range"
                    aria-label="东西坐标 X"
                    title="调节构件东西坐标 X"
                    min={-halfExtent}
                    max={halfExtent}
                    step={0.5}
                    value={selectedElement.x}
                    onChange={(e) =>
                      onUpdateElement(selectedElement.id, {
                        x: parseFloat(e.target.value),
                      })
                    }
                    className="garden-slider w-full"
                  />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between text-[10px] text-[#6E787B]">
                    <label htmlFor="studio-inspector-pos-z">南北坐标 Z</label>
                    <span className="font-mono text-[#181F26]">
                      {selectedElement.z.toFixed(1)}m
                    </span>
                  </div>
                  <input
                    id="studio-inspector-pos-z"
                    name="studio-inspector-pos-z"
                    type="range"
                    aria-label="南北坐标 Z"
                    title="调节构件南北坐标 Z"
                    min={-halfExtent}
                    max={halfExtent}
                    step={0.5}
                    value={selectedElement.z}
                    onChange={(e) =>
                      onUpdateElement(selectedElement.id, {
                        z: parseFloat(e.target.value),
                      })
                    }
                    className="garden-slider w-full"
                  />
                </div>
              </div>

              {/* Elevation Y */}
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] text-[#6E787B]">
                  <label htmlFor="studio-inspector-pos-y">高程偏移 Y（山地/临水调节）</label>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[#181F26]">
                      {(selectedElement.yOffset ?? 0).toFixed(2)}m
                    </span>
                    {(selectedElement.yOffset ?? 0) !== 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateElement(selectedElement.id, { yOffset: 0 })
                        }
                        className="inline-flex min-h-6 min-w-6 items-center justify-center px-1 text-[10px] text-[#A9382C] hover:underline"
                      >
                        归零
                      </button>
                    )}
                  </div>
                </div>
                <input
                  id="studio-inspector-pos-y"
                  name="studio-inspector-pos-y"
                  type="range"
                  aria-label="高程偏移 Y（山地/临水调节）"
                  title="调节构件高程偏移 Y"
                  min={-1.2}
                  max={5.5}
                  step={0.1}
                  value={selectedElement.yOffset ?? 0}
                  onChange={(e) =>
                    onUpdateElement(selectedElement.id, {
                      yOffset: parseFloat(e.target.value),
                    })
                  }
                  className="garden-slider w-full"
                />
              </div>

              {/* Rotation */}
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] text-[#6E787B]">
                  <label htmlFor="studio-inspector-rotation">朝向角度</label>
                  <span className="font-mono font-semibold text-[#181F26]">
                    {rotationDeg}°
                  </span>
                </div>
                <input
                  id="studio-inspector-rotation"
                  name="studio-inspector-rotation"
                  type="range"
                  aria-label="朝向角度"
                  title="调节构件朝向角度"
                  min={0}
                  max={355}
                  step={5}
                  value={rotationDeg}
                  onChange={(e) =>
                    onUpdateElement(selectedElement.id, {
                      rotation: parseFloat(e.target.value),
                    })
                  }
                  className="garden-slider w-full"
                />
                <div className="mt-1.5 grid grid-cols-5 gap-1">
                  {QUICK_ROTATION_DEGS.map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      onClick={() =>
                        onUpdateElement(selectedElement.id, {
                          rotation: deg,
                        })
                      }
                      className={`inline-flex min-h-6 min-w-6 items-center justify-center rounded py-1 text-[10px] font-mono transition-colors ${
                        Math.abs(rotationDeg - deg) <= 2
                          ? 'bg-[#181F26] text-[#F6F2E9]'
                          : 'bg-[#EFE9DC] text-[#2E3A42] hover:bg-[#E2D8C4]'
                      }`}
                    >
                      {deg}°
                    </button>
                  ))}
                </div>
              </div>

              {/* Scale */}
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] text-[#6E787B]">
                  <label htmlFor="studio-inspector-scale">体量缩放比例</label>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-semibold text-[#181F26]">
                      {selectedElement.scale.toFixed(2)}×
                    </span>
                    {Math.abs(selectedElement.scale - 1) > 0.02 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateElement(selectedElement.id, { scale: 1 })
                        }
                        className="inline-flex min-h-6 min-w-6 items-center justify-center gap-0.5 px-1 text-[10px] text-[#A9382C] hover:underline"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        <span>1.0×</span>
                      </button>
                    )}
                  </div>
                </div>
                <input
                  id="studio-inspector-scale"
                  name="studio-inspector-scale"
                  type="range"
                  aria-label="体量缩放比例"
                  title="调节构件体量缩放比例"
                  min={0.45}
                  max={2.1}
                  step={0.05}
                  value={selectedElement.scale}
                  onChange={(e) =>
                    onUpdateElement(selectedElement.id, {
                      scale: parseFloat(e.target.value),
                    })
                  }
                  className="garden-slider w-full"
                />
              </div>
            </section>

            {/* Suzhou Architectural Styling Controls */}
            {(supportsRoof || supportsTimber || supportsLattice) && (
              <>
                <div className="lattice-divider" />
                <section className="space-y-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#2E3A42]">
                    <Sparkles className="h-3.5 w-3.5 text-[#B88B4A]" />
                    <span>苏作形制定制</span>
                  </div>

                  {supportsRoof && (
                    <div>
                      <span className="mb-1.5 block text-[11px] text-[#6E787B]">
                        屋顶瓦作形制
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {ROOF_OPTIONS.map((opt) => {
                          const current =
                            selectedElement.roofStyle ??
                            catalogMeta?.defaultRoofStyle ??
                            'xieshan';
                          const active = current === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() =>
                                onUpdateElement(selectedElement.id, {
                                  roofStyle: opt.value,
                                })
                              }
                              className={`rounded-lg border px-2 py-1.5 text-left transition-all ${
                                active
                                  ? 'border-[#A9382C] bg-[#A9382C]/8 text-[#181F26]'
                                  : 'border-[#2E3A42]/12 bg-[#FBF9F4] text-[#2E3A42] hover:border-[#2E3A42]/30'
                              }`}
                            >
                              <div className="font-serif-sc text-xs font-semibold">
                                {opt.label}
                              </div>
                              <div className="text-[9px] text-[#6E787B]">
                                {opt.desc}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {supportsTimber && (
                    <div>
                      <span className="mb-1.5 block text-[11px] text-[#6E787B]">
                        木构梁柱漆色
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {TIMBER_OPTIONS.map((opt) => {
                          const current =
                            selectedElement.timberFinish ??
                            catalogMeta?.defaultTimberFinish ??
                            'chestnut';
                          const active = current === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() =>
                                onUpdateElement(selectedElement.id, {
                                  timberFinish: opt.value,
                                })
                              }
                              className={`flex flex-col items-center gap-1 rounded-lg border py-1.5 text-[11px] transition-all ${
                                active
                                  ? 'border-[#A9382C] bg-[#A9382C]/8 font-semibold text-[#181F26]'
                                  : 'border-[#2E3A42]/12 bg-[#FBF9F4] text-[#2E3A42] hover:border-[#2E3A42]/30'
                              }`}
                            >
                              <span
                                className="h-3.5 w-3.5 rounded-full border border-black/20"
                                style={{ backgroundColor: opt.swatch }}
                              />
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {supportsLattice && (
                    <div>
                      <span className="mb-1.5 block text-[11px] text-[#6E787B]">
                        格扇花窗纹样
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {LATTICE_OPTIONS.map((opt) => {
                          const current =
                            selectedElement.latticePattern ??
                            catalogMeta?.defaultLatticePattern ??
                            'ice_crack';
                          const active = current === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() =>
                                onUpdateElement(selectedElement.id, {
                                  latticePattern: opt.value,
                                })
                              }
                              className={`inline-flex min-h-6 items-center justify-center rounded-md border px-2 py-1 text-[11px] transition-all ${
                                active
                                  ? 'border-[#4D6E59] bg-[#4D6E59] font-medium text-[#F6F2E9]'
                                  : 'border-[#2E3A42]/14 bg-[#F6F2E9] text-[#2E3A42] hover:border-[#4D6E59]/50'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                      {/* F4：当前漏窗纹样的寓意（本库编述）与知识库原文 / 图式锚点 */}
                      {(() => {
                        const currentKey =
                          selectedElement.latticePattern ??
                          catalogMeta?.defaultLatticePattern ??
                          'ice_crack';
                        const motifId = `lattice-${currentKey.replace(/_/g, '-')}`;
                        const motif = LATTICE_MOTIFS.find((m) => m.id === motifId);
                        if (!motif) return null;
                        const anchors = MOTIF_KB_MAP.lattice[motifId] ?? [];
                        return (
                          <div className="mt-2 rounded-lg border border-[#2E3A42]/12 bg-[#FBF9F4] p-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-serif-sc text-[11px] font-semibold text-[#181F26]">
                                {motif.name}
                              </span>
                              <span className="rounded bg-[#4D6E59]/12 px-1 py-px text-[9px] leading-4 text-[#355542]">
                                {motif.category}
                              </span>
                              <span className="text-[9px] leading-4 text-[#6E787B]">
                                寓意（本库编述）
                              </span>
                            </div>
                            <p className="mt-1 text-[10px] leading-4 text-[#2E3A42]/90">
                              {motif.symbolism}
                            </p>
                            {anchors.length > 0 ? (
                              <KbAnchorDisclosure
                                refs={anchors}
                                label="原文 / 图式锚点"
                                className="mt-1.5"
                              />
                            ) : (
                              <p className="mt-1.5 text-[10px] leading-4 text-[#6E787B]">
                                知识库暂无对应原文锚点（寓意为本库编述）
                              </p>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </section>
              </>
            )}

            {/* Structural Spec / Craft Note */}
            {(selectedElement.structuralSpec || catalogMeta?.structuralSpec) && (
              <>
                <div className="lattice-divider" />
                <section className="rounded-lg border border-[#2E3A42]/12 bg-[#F6F2E9]/70 p-2.5 text-[11px]">
                  <div className="mb-1.5 flex items-center gap-1.5 font-serif-sc font-semibold text-[#2E3A42]">
                    <Info className="h-3.5 w-3.5 text-[#4D6E59]" />
                    <span>香山帮营造法式注解</span>
                  </div>
                  {(() => {
                    const spec =
                      selectedElement.structuralSpec ??
                      catalogMeta?.structuralSpec;
                    if (!spec) return null;
                    return (
                      <dl className="space-y-1 text-[10px] leading-4 text-[#2E3A42]/85">
                        <div>
                          <dt className="inline font-semibold text-[#181F26]">
                            屋顶瓦作：
                          </dt>
                          <dd className="inline">{spec.roof}</dd>
                        </div>
                        <div>
                          <dt className="inline font-semibold text-[#181F26]">
                            木构梁架：
                          </dt>
                          <dd className="inline">{spec.timber}</dd>
                        </div>
                        <div>
                          <dt className="inline font-semibold text-[#181F26]">
                            格扇花窗：
                          </dt>
                          <dd className="inline">{spec.lattice}</dd>
                        </div>
                        <div>
                          <dt className="inline font-semibold text-[#181F26]">
                            台基柱础：
                          </dt>
                          <dd className="inline">{spec.foundation}</dd>
                        </div>
                      </dl>
                    );
                  })()}
                  {/* F4：所选构件的知识库原文 / 图式锚点（未映射形制如石舫不显示） */}
                  <KbAnchorDisclosure
                    refs={ANATOMY_KB_MAP.kinds[selectedElement.kind] ?? []}
                    label={`构件古典依据 · ${catalogMeta?.name ?? selectedElement.kind}`}
                    className="mt-2"
                  />
                </section>
              </>
            )}
          </div>
        ) : (
          /* Scene Outliner when no element selected */
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="border-b border-[#2E3A42]/10 bg-[#F6F2E9]/60 p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-serif-sc text-xs font-semibold text-[#181F26]">
                  <ListTree className="h-3.5 w-3.5 text-[#4D6E59]" />
                  <span>园中构件清单</span>
                </span>
                <span className="text-[10px] text-[#6E787B]">
                  共 {blueprint.elements.length} 件
                </span>
              </div>
              <p className="text-[10px] leading-4 text-[#6E787B]">
                点击三维场景中的建筑、山石或下方清单条目，即可微调定位、屋顶形制、花窗纹样与檐下匾额题字。
              </p>

              {/* Layer Filter Pills */}
              <div className="mt-2 flex flex-wrap gap-1">
                {[
                  { id: 'all', label: '全部' },
                  { id: 'buildings', label: '厅榭' },
                  { id: 'corridors', label: '廊桥' },
                  { id: 'walls', label: '粉墙' },
                  { id: 'rockery', label: '山石' },
                  { id: 'flora', label: '花木' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setOutlinerFilter(f.id)}
                    className={`inline-flex min-h-6 items-center justify-center rounded px-2 py-0.5 text-[10px] transition-colors ${
                      outlinerFilter === f.id
                        ? 'bg-[#181F26] text-[#F6F2E9]'
                        : 'bg-[#EFE9DC] text-[#2E3A42] hover:bg-[#E2D8C4]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="museum-scroll flex-1 space-y-1 overflow-y-auto p-2.5">
              {filteredOutlinerElements.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#2E3A42]/20 p-6 text-center text-xs text-[#6E787B]">
                  当前分类暂无构件，可从左侧苏作构件库点选置入。
                </div>
              ) : (
                filteredOutlinerElements.map((el) => (
                  <button
                    key={el.id}
                    type="button"
                    onClick={() => onSelectElement(el.id)}
                    className="flex w-full items-center justify-between rounded-lg border border-[#2E3A42]/10 bg-[#FBF9F4] px-2.5 py-2 text-left transition-colors hover:border-[#A9382C]/45 hover:bg-[#F6F2E9]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-serif-sc text-xs font-medium text-[#181F26]">
                        {el.name}
                        {el.plaqueText && (
                          <span className="ml-1.5 rounded bg-[#B88B4A]/15 px-1 py-0.5 text-[10px] text-[#7A5620]">
                            「{el.plaqueText}」
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#6E787B]">
                        {LAYER_LABELS[el.layer] ?? el.layer} · ({el.x.toFixed(0)},{' '}
                        {el.z.toFixed(0)})
                      </div>
                    </div>
                    <Layers className="h-3.5 w-3.5 shrink-0 text-[#6E787B]/60" />
                  </button>
                ))
              )}
            </div>

            <div className="border-t border-[#2E3A42]/10 bg-[#F6F2E9] px-3 py-2 text-[10px] text-[#6E787B]">
              快捷键：<kbd className="rounded bg-[#EFE9DC] px-1">R</kbd> 旋转45° ·{' '}
              <kbd className="rounded bg-[#EFE9DC] px-1">Del</kbd> 拆除 ·{' '}
              <kbd className="rounded bg-[#EFE9DC] px-1">⌘Z</kbd> 撤销
            </div>
          </div>
        )
      ) : (
        /* PANEL B: Live 《园冶》 Design Metrics & Poetic Critiques */
        <div className="museum-scroll flex-1 space-y-4 overflow-y-auto p-3.5">
          {/* Overall Score Seal Card */}
          <div className="lattice-frame rounded-xl bg-[#F6F2E9] p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] tracking-[0.18em] text-[#6E787B]">
                  计成《园冶》营造评定
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span
                    className="font-serif-sc text-3xl font-bold leading-none"
                    style={{ color: rank.color }}
                  >
                    {metrics.overallScore}
                  </span>
                  <span className="text-xs text-[#6E787B]">/ 100</span>
                </div>
              </div>
              <div className="text-right">
                <span
                  className="inline-block rounded border px-2 py-1 font-serif-sc text-xs font-bold tracking-widest"
                  style={{
                    color: rank.color,
                    borderColor: `${rank.color}55`,
                    backgroundColor: `${rank.color}10`,
                  }}
                >
                  {rank.title}
                </span>
                <div className="mt-1 text-[10px] text-[#6E787B]">
                  构件 {metrics.elementCount} 件 · 视线 {blueprint.sightlines.length} 组
                </div>
              </div>
            </div>

            {/* Key Ratio Mini Strip */}
            <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-lg bg-[#FBF9F4] py-1.5 border border-[#2E3A42]/10">
                <div className="font-mono text-xs font-bold text-[#4D7880]">
                  {metrics.waterRatio}%
                </div>
                <div className="text-[10px] text-[#6E787B]">水体占比</div>
              </div>
              <div className="rounded-lg bg-[#FBF9F4] py-1.5 border border-[#2E3A42]/10">
                <div className="font-mono text-xs font-bold text-[#A9382C]">
                  {metrics.buildingRatio}%
                </div>
                <div className="text-[10px] text-[#6E787B]">建筑密度</div>
              </div>
              <div className="rounded-lg bg-[#FBF9F4] py-1.5 border border-[#2E3A42]/10">
                <div className="font-mono text-xs font-bold text-[#4D6E59]">
                  {metrics.greeneryRatio}%
                </div>
                <div className="text-[10px] text-[#6E787B]">绿化覆被</div>
              </div>
            </div>
          </div>

          {/* 6 Grade Dimension Bars */}
          <section className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#2E3A42]">
              <span>六维营造指标</span>
              <span className="text-[10px] font-normal text-[#6E787B]">
                实时随改建刷新
              </span>
            </div>
            <div className="space-y-2">
              {metrics.grades.map((g) => {
                const badgeColor =
                  g.status === 'optimal'
                    ? 'bg-[#4D6E59]/14 text-[#355240] border-[#4D6E59]/30'
                    : g.status === 'good'
                      ? 'bg-[#B88B4A]/15 text-[#7A5620] border-[#B88B4A]/35'
                      : 'bg-[#A9382C]/12 text-[#A9382C] border-[#A9382C]/30';
                const statusText =
                  g.status === 'optimal'
                    ? '佳'
                    : g.status === 'good'
                      ? '宜'
                      : '待修';
                const barColor =
                  g.status === 'optimal'
                    ? '#4D6E59'
                    : g.status === 'good'
                      ? '#B88B4A'
                      : '#A9382C';

                return (
                  <div
                    key={g.label}
                    className="rounded-lg border border-[#2E3A42]/10 bg-[#FBF9F4] p-2.5"
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="font-serif-sc text-xs font-semibold text-[#181F26]">
                          {g.label}
                        </span>
                        <span
                          className={`rounded border px-1 py-0.2 text-[9px] font-semibold ${badgeColor}`}
                        >
                          {statusText}
                        </span>
                      </div>
                      <span className="font-mono text-xs font-bold text-[#181F26]">
                        {g.score}分
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFE9DC]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(4, Math.min(100, g.score))}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </div>
                    <div className="mt-1 text-[10px] text-[#6E787B]">
                      古法宜度：{g.ideal}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="lattice-divider" />

          {/* Auto-inferred Sightlines Preview */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-serif-sc text-xs font-semibold text-[#181F26]">
                动态识别视线（{blueprint.sightlines.length}）
              </span>
              <button
                type="button"
                onClick={onToggleSightlinesOverlay}
                className={`inline-flex min-h-6 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                  showSightlinesOverlay
                    ? 'border-[#A9382C] bg-[#A9382C] text-[#F6F2E9]'
                    : 'border-[#2E3A42]/18 bg-[#F6F2E9] text-[#2E3A42] hover:border-[#A9382C]/50'
                }`}
              >
                {showSightlinesOverlay ? (
                  <Eye className="h-3 w-3" />
                ) : (
                  <EyeOff className="h-3 w-3" />
                )}
                <span>{showSightlinesOverlay ? '三维显示中' : '显示视线'}</span>
              </button>
            </div>
            {blueprint.sightlines.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#2E3A42]/20 p-2.5 text-[10px] leading-4 text-[#6E787B]">
                放置「月洞门」「花格漏窗」或亭台假山后，系统将自动演算园内框景、漏景与隔水对景视线。
              </p>
            ) : (
              <div className="space-y-1.5">
                {blueprint.sightlines.map((sl) => (
                  <div
                    key={sl.id}
                    className="rounded-lg border border-[#2E3A42]/10 bg-[#F6F2E9]/80 px-2.5 py-2"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-[#181F26] px-1.5 py-0.5 font-serif-sc text-[9px] text-[#E5B977]">
                        {sl.technique}
                      </span>
                      <span className="truncate font-serif-sc text-[11px] font-semibold text-[#181F26]">
                        {sl.label}
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] leading-4 text-[#6E787B]">
                      {sl.description}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="lattice-divider" />

          {/* Poetic 《园冶》 Critiques */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 font-serif-sc text-xs font-semibold text-[#181F26]">
              <ScrollText className="h-3.5 w-3.5 text-[#A9382C]" />
              <span>《园冶》营造评语与建议</span>
            </div>
            <div className="space-y-2">
              {metrics.critique.map((line, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded-lg border border-[#B88B4A]/25 bg-[#F6F2E9] p-2.5 text-[11px] leading-5 text-[#2E3A42]"
                >
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B88B4A]" />
                  <span>{line}</span>
                </div>
              ))}
            </div>
          </section>

          <div className="lattice-divider" />

          {/* F4：《园冶》评语卡 —— 经典原文对照（仅展示，不改动六维评分与上方评语） */}
          <section className="space-y-2" aria-label="《园冶》评语卡">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-serif-sc text-xs font-semibold text-[#181F26]">
                <ScrollText className="h-3.5 w-3.5 text-[#B88B4A]" />
                <span>《园冶》评语卡</span>
              </div>
              <span className="text-[10px] text-[#6E787B]">原文对照 · 不改动评分</span>
            </div>
            <div className="space-y-2">
              {STUDIO_QUOTES.map((q) => {
                const title = KB_VIEW_ENTRY_TITLES[q.entryId] ?? q.entryId;
                const text = KB_VIEW_TEXTS[q.entryId] ?? '';
                return (
                  <details
                    key={q.entryId}
                    className="rounded-lg border border-[#B88B4A]/30 bg-[#FBF9F4] open:bg-white/70"
                  >
                    <summary className="flex min-h-6 cursor-pointer select-none flex-wrap items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] leading-5 hover:bg-[#F6F2E9]">
                      <span className="shrink-0 rounded border border-[#B88B4A]/45 bg-[#B88B4A]/12 px-1.5 py-px text-[10px] font-medium leading-4 text-[#7A5722]">
                        《园冶》原文
                      </span>
                      <span className="min-w-0 flex-1 font-serif-sc text-xs font-semibold text-[#181F26]">
                        {q.note}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[#6E787B]">
                        {q.entryId}
                      </span>
                    </summary>
                    <div className="border-t border-[#B88B4A]/20 px-2.5 py-2">
                      <p className="text-[10px] leading-4 text-[#6E787B]">{title}</p>
                      {text ? (
                        <>
                          <p className="mt-1 whitespace-pre-wrap font-serif-sc text-xs leading-6 text-[#181F26]">
                            {text}
                          </p>
                          <p className="mt-1 text-[10px] leading-4 text-[#6E787B]">
                            KB 原文（库内录入原样，繁体；未作校勘转写）
                          </p>
                        </>
                      ) : (
                        <p className="mt-1 text-[11px] leading-5 text-[#6E787B]">
                          该条目已收入知识库，本页未内嵌全文。
                        </p>
                      )}
                    </div>
                  </details>
                );
              })}
            </div>
            <p className="text-[10px] leading-4 text-[#6E787B]">
              评语卡仅作经典原文对照，不参与上方六维评分与评语生成。
            </p>
          </section>
        </div>
      )}
    </aside>
  );
};
