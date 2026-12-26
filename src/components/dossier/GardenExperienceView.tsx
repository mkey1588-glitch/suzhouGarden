import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudFog,
  CloudRain,
  Compass,
  Eye,
  Footprints,
  Frame,
  Hammer,
  Heart,
  Layers,
  Map as MapIcon,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Ruler,
  Search,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Sunrise,
  Sunset,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { HERITAGE_NINE } from '../../data';
import { GardenViewport } from '../../engine/GardenViewport';
import { generateBlueprintForGarden } from '../../engine/blueprintGenerator';
import { ELEMENT_CATALOG_BY_KIND } from '../../engine/elementCatalog';
import {
  KB_VIEW_ENTRY_TITLES,
  POETIC_QUOTE_SOURCES,
} from '../../data/kb.views.generated';
import { gardenSoundscape } from '../../engine/soundscape';
import {
  useMuseumStore,
  type ExperienceMode,
} from '../../store/museumStore';
import type {
  CameraMode,
  GardenElement,
  Season,
  TimeOfDay,
  Weather,
} from '../../types/blueprint';
import type { GardenEra } from '../../types/garden';
import { DeconstructPanel } from './DeconstructPanel';
import { EncyclopediaDossier } from './EncyclopediaDossier';

const formatEra = (era: GardenEra) =>
  ['宋', '元', '明', '清'].includes(era) ? `${era}代` : era;

const SCALE_DISCLOSURE_TOOLTIP =
  '本场景为基于香山帮营造法式的程序化缩尺三维模型（非 1:1 实测点云），聚焦呈现核心池山格局与代表性亭台构筑。';

function computeModelScaleBadge(
  officialAreaSqm: number,
  gridSize: number,
  cellSize: number,
) {
  const modelAreaSqm = Math.round((gridSize * cellSize) ** 2);
  const safeOfficial = Math.max(1, officialAreaSqm);
  const isExpandedGrid = modelAreaSqm > safeOfficial;
  const scaleRatioPct = Math.min(
    100,
    Math.max(0.1, Math.round((modelAreaSqm / safeOfficial) * 1000) / 10),
  );
  const ratioSuffix = isExpandedGrid ? '1:1+ 展陈格网' : `${scaleRatioPct}%`;
  return {
    modelAreaSqm,
    isExpandedGrid,
    scaleRatioPct,
    fullText: `缩尺营造 · 模型 ${modelAreaSqm.toLocaleString()}㎡ / 实园 ${safeOfficial.toLocaleString()}㎡ (${ratioSuffix})`,
    shortText: `缩尺 ${modelAreaSqm.toLocaleString()}㎡ (${ratioSuffix})`,
  };
}

const CAMERA_MODES: Array<{
  id: CameraMode;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'first_person', label: '第一人称漫步 (WASD)', shortLabel: '第一人称', icon: Footprints },
  { id: 'orbit', label: '古画鸟瞰环视', shortLabel: '鸟瞰环视', icon: Compass },
  { id: 'viewpoint', label: '经典机位导览', shortLabel: '经典机位', icon: Eye },
  { id: 'framing', label: '漏窗框景视角', shortLabel: '漏窗框景', icon: Frame },
  { id: 'plan', label: '工程平立面', shortLabel: '平面图', icon: MapIcon },
  { id: 'isometric', label: '轴测剖视', shortLabel: '轴测剖视', icon: Box },
];

const SEASONS: Array<{ id: Season; label: string }> = [
  { id: 'spring', label: '春' },
  { id: 'summer', label: '夏' },
  { id: 'autumn', label: '秋' },
  { id: 'winter', label: '冬' },
];

const TIMES: Array<{
  id: TimeOfDay;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'morning', label: '晨', icon: Sunrise },
  { id: 'noon', label: '午', icon: Sun },
  { id: 'sunset', label: '夕', icon: Sunset },
  { id: 'night', label: '夜游', icon: Moon },
];

const WEATHERS: Array<{
  id: Weather;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'clear', label: '晴', icon: Sun },
  { id: 'mist', label: '烟岚', icon: CloudFog },
  { id: 'rain', label: '烟雨', icon: CloudRain },
  { id: 'snow', label: '微雪', icon: Snowflake },
];

function findBestMatchingElement(
  elements: GardenElement[],
  structureName: string,
): GardenElement | undefined {
  const q = structureName.trim();
  if (!q) return elements.find((el) => el.category === 'building');
  return (
    elements.find((el) => el.name === q || el.plaqueText === q) ??
    elements.find(
      (el) =>
        el.name.includes(q) ||
        q.includes(el.name) ||
        (el.plaqueText &&
          (el.plaqueText.includes(q) || q.includes(el.plaqueText))),
    ) ??
    elements.find((el) => el.category === 'building')
  );
}

class ExperienceViewportGuard extends React.Component<
  { children: React.ReactNode; gardenName: string },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; gardenName: string }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#181F26] p-8 text-center text-[#F6F2E9]">
          <div className="max-w-md space-y-2">
            <span className="seal-stamp px-2.5 py-0.5 text-xs">三维引擎提示</span>
            <h3 className="font-serif-sc text-xl font-bold">{this.props.gardenName}</h3>
            <p className="text-xs text-[#F6F2E9]/75">
              当前环境无法创建 WebGL 上下文。您仍可切换至「八维图志」查阅该园的详尽史料与建筑档案。
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const GardenExperienceView: React.FC = () => {
  const {
    allGardens,
    gardenById,
    catalogLoaded,
    catalogError,
    ensureCatalogLoaded,
    selectedGardenId,
    setSelectedGardenId,
    experienceMode,
    setExperienceMode,
    focusStructureName,
    clearFocusStructureName,
    dossierSection,
    cameraMode,
    setCameraMode,
    activeViewpointIndex,
    setActiveViewpointIndex,
    atmosphere,
    setSeason,
    setTimeOfDay,
    setWeather,
    highQuality,
    setHighQuality,
    deconstruct,
    setDeconstructEnabled,
    setLayerExplosion,
    toggleLayerVisibility,
    setLayerOpacity,
    toggleElementHidden,
    showAllElements,
    setSelectedElementId,
    updateBuildingDissection,
    setShowSightlines,
    setShowTourPath,
    resetDeconstruct,
    openGardenInStudio,
    toggleFavoriteGarden,
    isFavoriteGarden,
  } = useMuseumStore();

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switcherQuery, setSwitcherQuery] = useState('');
  const [splitDossierOpen, setSplitDossierOpen] = useState(false);
  const [mobileDeconstructOpen, setMobileDeconstructOpen] = useState(false);
  const [autoTourPlaying, setAutoTourPlaying] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return gardenSoundscape.isEnabled();
    } catch {
      return false;
    }
  });

  const switcherRef = useRef<HTMLDivElement | null>(null);
  const prevExperienceModeRef = useRef<ExperienceMode>(experienceMode);
  const activeViewpointIdxRef = useRef<number>(activeViewpointIndex);
  activeViewpointIdxRef.current = activeViewpointIndex;

  // Ensure full 108-garden catalog is hydrated on mount or when deep-linking
  useEffect(() => {
    if (!catalogLoaded || (selectedGardenId && !gardenById[selectedGardenId])) {
      void ensureCatalogLoaded().catch(() => {});
    }
  }, [catalogLoaded, selectedGardenId, gardenById, ensureCatalogLoaded]);

  // Automatically frame the 6-layer exploded stack in isometric view only when transitioning into deconstruct mode
  useEffect(() => {
    if (
      experienceMode === 'deconstruct' &&
      prevExperienceModeRef.current !== 'deconstruct' &&
      cameraMode !== 'isometric'
    ) {
      setCameraMode('isometric');
    }
    if (experienceMode !== 'deconstruct') {
      setMobileDeconstructOpen(false);
    }
    prevExperienceModeRef.current = experienceMode;
  }, [experienceMode, cameraMode, setCameraMode]);

  const waitingForTargetHydration = Boolean(
    selectedGardenId && !gardenById[selectedGardenId] && !catalogLoaded,
  );

  const garden = useMemo(() => {
    if (waitingForTargetHydration) return null;
    return (
      gardenById[selectedGardenId] ??
      HERITAGE_NINE[0] ??
      allGardens[0] ??
      null
    );
  }, [waitingForTargetHydration, gardenById, selectedGardenId, allGardens]);

  const blueprint = useMemo(
    () => (garden ? generateBlueprintForGarden(garden) : null),
    [garden],
  );

  // Consume deep-linked target structure name from DossierSlideOver / EncyclopediaDossier
  useEffect(() => {
    if (!focusStructureName || !blueprint) return;
    const matched = findBestMatchingElement(
      blueprint.elements,
      focusStructureName,
    );
    if (matched) {
      setSelectedElementId(matched.id);
      if (experienceMode === 'deconstruct') {
        updateBuildingDissection({ explode: 0.45 });
      }
    }
    clearFocusStructureName();
  }, [
    focusStructureName,
    blueprint,
    experienceMode,
    setSelectedElementId,
    updateBuildingDissection,
    clearFocusStructureName,
  ]);

  const viewpoints = useMemo(() => {
    if (blueprint && blueprint.viewpoints.length > 0) return blueprint.viewpoints;
    return garden?.scenicViewpoints ?? [];
  }, [blueprint, garden]);

  const activeViewpoint = viewpoints[activeViewpointIndex] ?? viewpoints[0] ?? null;

  // F3b：机位 poeticQuote → KB 出处（仅可核命中；未命中/未登记则 undefined，不显示出处行）
  const activeQuoteSource = activeViewpoint?.poeticQuote
    ? POETIC_QUOTE_SOURCES[activeViewpoint.poeticQuote]
    : undefined;

  const selectedElement: GardenElement | null = useMemo(() => {
    if (!blueprint || !deconstruct.selectedElementId) return null;
    return blueprint.elements.find((el) => el.id === deconstruct.selectedElementId) ?? null;
  }, [blueprint, deconstruct.selectedElementId]);

  const selectedCatalogItem = selectedElement
    ? ELEMENT_CATALOG_BY_KIND[selectedElement.kind]
    : null;

  const selectedSpecs =
    selectedElement?.structuralSpec ?? selectedCatalogItem?.structuralSpec ?? null;

  // Close garden switcher dropdown on outside click or Escape
  useEffect(() => {
    if (!switcherOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSwitcherOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [switcherOpen]);

  // Sync procedural Jiangnan soundscape atmosphere & clean up on unmount
  useEffect(() => {
    try {
      gardenSoundscape.setAtmosphere(atmosphere);
    } catch {
      // Ignore Web Audio unavailable environments
    }
  }, [atmosphere]);

  useEffect(() => {
    return () => {
      try {
        if (gardenSoundscape.isEnabled()) {
          gardenSoundscape.setEnabled(false);
        }
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  // Auto-tour viewpoint cycling (stable interval without recreating on each tick)
  useEffect(() => {
    if (!autoTourPlaying || viewpoints.length <= 1 || experienceMode !== 'tour') {
      return;
    }
    const timer = window.setInterval(() => {
      const nextIdx = (activeViewpointIdxRef.current + 1) % viewpoints.length;
      activeViewpointIdxRef.current = nextIdx;
      setActiveViewpointIndex(nextIdx);
    }, 6800);
    return () => window.clearInterval(timer);
  }, [autoTourPlaying, viewpoints.length, experienceMode, setActiveViewpointIndex]);

  const filteredSwitcherGardens = useMemo(() => {
    const q = switcherQuery.trim().toLowerCase();
    const list = q
      ? allGardens.filter(
          (g) =>
            g.name.toLowerCase().includes(q) ||
            g.pinyin.toLowerCase().includes(q) ||
            g.district.includes(q) ||
            (g.alias && g.alias.toLowerCase().includes(q)),
        )
      : allGardens;
    return [...list].sort(
      (a, b) =>
        Number(b.isWorldHeritage) - Number(a.isWorldHeritage) ||
        Number(b.isFlagship) - Number(a.isFlagship) ||
        a.batch - b.batch,
    );
  }, [allGardens, switcherQuery]);

  const handleSelectGarden = (gardenId: string) => {
    setSelectedGardenId(gardenId);
    setActiveViewpointIndex(0);
    setSelectedElementId(null);
    setAutoTourPlaying(false);
    setSwitcherOpen(false);
    setSwitcherQuery('');
  };

  const handleSwitchMode = (mode: ExperienceMode) => {
    setExperienceMode(mode);
    setAutoTourPlaying(false);
    if (mode === 'deconstruct') {
      setDeconstructEnabled(true);
      setSplitDossierOpen(false);
      setCameraMode('isometric');
    } else if (mode === 'tour') {
      setDeconstructEnabled(false);
    }
  };

  const handleSelectViewpoint = (idx: number) => {
    const vp = viewpoints[idx];
    setActiveViewpointIndex(idx);
    if (vp) {
      setCameraMode(vp.mode === 'framing' ? 'framing' : 'viewpoint');
    }
  };

  const handleToggleAutoTour = () => {
    if (!autoTourPlaying && viewpoints.length > 0) {
      const vp = viewpoints[activeViewpointIndex] ?? viewpoints[0];
      setCameraMode(vp.mode === 'framing' ? 'framing' : 'viewpoint');
    }
    setAutoTourPlaying((v) => !v);
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    try {
      gardenSoundscape.setAtmosphere(atmosphere);
      gardenSoundscape.setEnabled(next);
      setSoundEnabled(next);
    } catch {
      setSoundEnabled(false);
    }
  };

  const handleViewStructureIn3D = (
    structureName: string,
    openDeconstruct = false,
  ) => {
    if (blueprint) {
      const matched = findBestMatchingElement(blueprint.elements, structureName);
      if (matched) {
        setSelectedElementId(matched.id);
        if (openDeconstruct) {
          updateBuildingDissection({ explode: 0.45 });
        }
      }
    }
    if (openDeconstruct) {
      setExperienceMode('deconstruct');
      setDeconstructEnabled(true);
      setCameraMode('isometric');
    } else {
      setExperienceMode('tour');
      setDeconstructEnabled(false);
      setCameraMode('orbit');
    }
  };

  if (waitingForTargetHydration || !garden || !blueprint) {
    const failed = waitingForTargetHydration && Boolean(catalogError);
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#F6F2E9] p-8">
        <div className="xuan-card lattice-frame flex max-w-md flex-col items-center gap-3 rounded-2xl p-8 text-center animate-ink-in">
          {failed ? (
            <>
              <p className="font-serif-sc text-lg font-bold text-[#A9382C]">
                名录档案加载受阻
              </p>
              <p className="text-xs leading-6 text-[#6E787B]">
                {catalogError}
              </p>
              <div className="mt-1 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    void ensureCatalogLoaded().catch(() => {});
                  }}
                  className="rounded-lg bg-[#181F26] px-4 py-2 text-xs font-medium text-[#F6F2E9] transition-colors hover:bg-[#A9382C]"
                >
                  重新加载
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedGardenId('zhuozhengyuan')}
                  className="rounded-lg border border-[#2E3A42]/20 bg-[#FBF9F4] px-4 py-2 text-xs font-medium text-[#2E3A42] transition-colors hover:border-[#A9382C]"
                >
                  先览拙政园
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#A9382C]/20 border-t-[#A9382C]" />
              <p className="font-serif-sc text-lg font-bold text-[#181F26]">
                {waitingForTargetHydration
                  ? '名录 108 园同步中…'
                  : '正在加载园林三维数据……'}
              </p>
              <p className="text-xs leading-6 text-[#6E787B]">
                正在调取《苏州园林名录》档案与程序化三维缩尺蓝本，请稍候片刻。
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  const favorited = isFavoriteGarden(garden.id);
  const modelScale = computeModelScaleBadge(
    garden.areaSqm,
    blueprint.gridSize,
    blueprint.cellSize,
  );

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#F6F2E9]">
      {/* Sub-Header Bar: 108-Garden Instant Switcher + Mode Tabs + DIY CTA */}
      <div className="z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#2E3A42]/14 bg-[#FBF9F4]/95 px-3 py-2 backdrop-blur-md sm:gap-2.5 sm:px-5">
        {/* Left: Instant 108-Garden Switcher + Metadata + Scale Transparency Pill */}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div ref={switcherRef} className="relative">
            <button
              type="button"
              onClick={() => setSwitcherOpen((o) => !o)}
              aria-label={`切换园林，当前：${garden.name}`}
              aria-expanded={switcherOpen}
              aria-haspopup="dialog"
              title={`切换全部 108 座苏州园林（当前：${garden.name}）`}
              className="flex items-center gap-2 rounded-xl border border-[#2E3A42]/18 bg-[#F6F2E9] px-3 py-1.5 text-left transition-colors hover:border-[#A9382C]"
            >
              {garden.isWorldHeritage ? (
                <span className="seal-stamp px-1.5 py-0.5 text-[10px]">世遗</span>
              ) : (
                <span className="seal-stamp-outline px-1.5 py-0.5 text-[10px]">
                  第{garden.batch}批
                </span>
              )}
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-serif-sc text-sm font-bold text-[#181F26] sm:text-base">
                    {garden.name}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-[#6E787B] transition-transform ${
                      switcherOpen ? 'rotate-180' : ''
                    }`}
                  />
                </div>
              </div>
            </button>

            {/* Dropdown Searchable 108-Garden List */}
            {switcherOpen && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="切换苏州园林"
                className="absolute left-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-[#2E3A42]/18 bg-[#FBF9F4] shadow-2xl sm:w-96 animate-ink-in"
              >
                <div className="border-b border-[#2E3A42]/10 bg-[#F6F2E9] p-2.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E787B]" />
                    <input
                      id="immerse-garden-switcher-search"
                      name="immerse-garden-switcher-search"
                      type="text"
                      aria-label="搜索并切换全部 108 座苏州园林"
                      title="输入园名、拼音或区县快速切换园林"
                      value={switcherQuery}
                      onChange={(e) => setSwitcherQuery(e.target.value)}
                      placeholder="秒切全部 108 座苏州园林（园名/拼音/区县）……"
                      autoFocus
                      className="w-full rounded-lg border border-[#2E3A42]/16 bg-[#FBF9F4] py-1.5 pl-8 pr-3 text-xs text-[#181F26] outline-none focus:border-[#A9382C]"
                    />
                  </div>
                  {!catalogLoaded && !catalogError && (
                    <div className="mt-1.5 flex items-center gap-1.5 px-1 text-[10px] text-[#7D5925]">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#A9382C]" />
                      名录 108 园同步中…（当前已载入 {allGardens.length} 园）
                    </div>
                  )}
                  {!catalogLoaded && catalogError && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-md bg-[#A9382C]/10 px-2 py-1 text-[10px] text-[#A9382C]">
                      <span className="truncate">{catalogError}</span>
                      <button
                        type="button"
                        onClick={() => {
                          void ensureCatalogLoaded().catch(() => {});
                        }}
                        className="inline-flex min-h-6 shrink-0 items-center justify-center rounded bg-[#A9382C] px-2 py-0.5 font-semibold text-white hover:bg-[#8A2A20]"
                      >
                        重新加载
                      </button>
                    </div>
                  )}
                </div>
                <div className="museum-scroll max-h-80 overflow-y-auto p-1.5">
                  {filteredSwitcherGardens.map((g) => {
                    const active = g.id === garden.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => handleSelectGarden(g.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                          active
                            ? 'bg-[#181F26] text-[#F6F2E9]'
                            : 'text-[#181F26] hover:bg-[#EFE9DC]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-serif-sc font-semibold">
                              {g.name}
                            </span>
                            {g.isWorldHeritage && (
                              <Star className="h-3 w-3 fill-[#E5B977] text-[#E5B977]" />
                            )}
                          </div>
                          <div
                            className={`truncate text-[10px] ${
                              active ? 'text-[#F6F2E9]/70' : 'text-[#6E787B]'
                            }`}
                          >
                            {formatEra(g.era)} · {g.district} · {g.spatialArchetype}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${
                            active
                              ? 'bg-[#A9382C] text-white'
                              : 'bg-[#EFE9DC] text-[#6E787B]'
                          }`}
                        >
                          第{g.batch}批
                        </span>
                      </button>
                    );
                  })}
                  {filteredSwitcherGardens.length === 0 && (
                    <div className="p-4 text-center text-xs text-[#6E787B]">
                      未找到匹配的园林
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="hidden items-center gap-2 text-xs text-[#6E787B] xl:flex">
            <span>{formatEra(garden.era)}</span>
            <span>·</span>
            <span>{garden.district}</span>
          </div>

          {/* Model Scale & Fidelity Transparency Badge */}
          <span
            title={SCALE_DISCLOSURE_TOOLTIP}
            aria-label={`${modelScale.fullText}。${SCALE_DISCLOSURE_TOOLTIP}`}
            className="inline-flex max-w-full items-center gap-1 rounded-full border border-[#B88B4A]/35 bg-[#B88B4A]/10 px-2.5 py-1 text-[11px] font-medium text-[#7A5620]"
          >
            <Ruler className="h-3 w-3 shrink-0 text-[#B88B4A]" />
            <span className="hidden truncate 2xl:inline">{modelScale.fullText}</span>
            <span className="truncate 2xl:hidden">{modelScale.shortText}</span>
          </span>

          <button
            type="button"
            onClick={() => toggleFavoriteGarden(garden.id)}
            aria-label={favorited ? `取消收藏${garden.name}` : `收藏${garden.name}`}
            aria-pressed={favorited}
            className={`rounded-lg border p-1.5 transition-colors ${
              favorited
                ? 'border-[#A9382C] bg-[#A9382C]/10 text-[#A9382C]'
                : 'border-[#2E3A42]/15 bg-[#FBF9F4] text-[#6E787B] hover:text-[#A9382C]'
            }`}
            title={favorited ? '取消藏园' : '加入藏园'}
          >
            <Heart className={`h-3.5 w-3.5 ${favorited ? 'fill-[#A9382C]' : ''}`} />
          </button>
        </div>

        {/* Center: Seamless Experience Mode Tabs */}
        <div className="flex items-center gap-1 rounded-xl border border-[#2E3A42]/14 bg-[#EFE9DC]/85 p-1">
          {(
            [
              { id: 'tour', label: '沉浸游览', icon: Eye },
              { id: 'deconstruct', label: '建筑拆解', icon: Layers },
              { id: 'dossier', label: '八维图志', icon: BookOpen },
            ] as Array<{
              id: ExperienceMode;
              label: string;
              icon: React.ComponentType<{ className?: string }>;
            }>
          ).map((m) => {
            const Icon = m.icon;
            const active = experienceMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                title={`切换至${m.label}模式`}
                onClick={() => handleSwitchMode(m.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all sm:px-3 ${
                  active
                    ? 'bg-[#181F26] text-[#F6F2E9] shadow-xs'
                    : 'text-[#2E3A42] hover:bg-[#FBF9F4]'
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${
                    active ? 'text-[#E5B977]' : 'text-[#6E787B]'
                  }`}
                />
                <span className="font-serif-sc">{m.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right: Split-Reading Drawer Toggle + Clone into DIY Studio CTA */}
        <div className="flex items-center gap-2">
          {experienceMode !== 'dossier' && (
            <button
              type="button"
              onClick={() => setSplitDossierOpen((v) => !v)}
              aria-label={
                splitDossierOpen
                  ? '收起实景参考对照与园林八维图志'
                  : '展开实景参考对照与园林八维图志'
              }
              aria-pressed={splitDossierOpen}
              className={`hidden items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors md:inline-flex ${
                splitDossierOpen
                  ? 'border-[#181F26] bg-[#181F26] text-[#F6F2E9]'
                  : 'border-[#2E3A42]/18 bg-[#FBF9F4] text-[#2E3A42] hover:border-[#A9382C]'
              }`}
              title="展开实景参考对照与园林八维图志"
            >
              {splitDossierOpen ? (
                <PanelRightClose className="h-3.5 w-3.5 text-[#E5B977]" />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5 text-[#B88B4A]" />
              )}
              对照图志
            </button>
          )}

          <button
            type="button"
            onClick={() => openGardenInStudio(garden.id)}
            aria-label={`以${garden.name}为蓝本 DIY 改建`}
            title={`以${garden.name}缩尺蓝本进入造园工坊改建`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#4D6E59] px-3 py-1.5 text-xs font-semibold text-[#F6F2E9] shadow-xs transition-colors hover:bg-[#3A5745] sm:px-3.5"
          >
            <Hammer className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">以此园为蓝本 DIY 改建</span>
            <span className="sm:hidden">DIY改建</span>
          </button>
        </div>
      </div>

      {/* Main Content Stage */}
      {experienceMode === 'dossier' ? (
        /* Full Monograph Mode */
        <div className="museum-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <EncyclopediaDossier
            garden={garden}
            blueprint={blueprint}
            initialSection={dossierSection}
            onLaunchTour={() => handleSwitchMode('tour')}
            onLaunchDeconstruct={() => handleSwitchMode('deconstruct')}
            onLaunchStudio={() => openGardenInStudio(garden.id)}
            onViewStructureIn3D={handleViewStructureIn3D}
          />
        </div>
      ) : (
        /* 3D Tour OR 3D Architectural Deconstruct Lab */
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {/* Primary 3D Canvas Viewport */}
          <div className="relative min-w-0 flex-1 overflow-hidden bg-[#161D23]">
            <ExperienceViewportGuard gardenName={garden.name}>
              <GardenViewport
                blueprint={blueprint}
                cameraMode={cameraMode}
                activeViewpoint={activeViewpoint}
                atmosphere={atmosphere}
                deconstruct={deconstruct}
                interactiveMode={
                  experienceMode === 'deconstruct' ? 'deconstruct' : 'tour'
                }
                selectedElementId={deconstruct.selectedElementId}
                onSelectElement={(id) => setSelectedElementId(id)}
                highQuality={highQuality}
                className="h-full w-full"
              />
            </ExperienceViewportGuard>

            {/* TOP HUD ROW + NON-OVERLAPPING FLOATING INDICATORS */}
            <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-col gap-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                {/* Camera Perspective Switcher */}
                <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-2xl p-1.5 hud-ink-panel">
                  {CAMERA_MODES.map((cm) => {
                    const Icon = cm.icon;
                    const active = cameraMode === cm.id;
                    const compactHud =
                      experienceMode === 'deconstruct' || splitDossierOpen;
                    return (
                      <button
                        key={cm.id}
                        type="button"
                        aria-label={`视角：${cm.label}`}
                        aria-pressed={active}
                        onClick={() => {
                          setAutoTourPlaying(false);
                          setCameraMode(cm.id);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-[11px] font-medium transition-all sm:px-2.5 ${
                          active
                            ? 'bg-[#A9382C] text-[#F6F2E9] shadow-xs'
                            : 'text-[#F6F2E9]/82 hover:bg-[#F6F2E9]/12'
                        }`}
                        title={cm.label}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {compactHud ? (
                          <span>{cm.shortLabel}</span>
                        ) : (
                          <>
                            <span className="hidden 2xl:inline">{cm.label}</span>
                            <span className="2xl:hidden">{cm.shortLabel}</span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Atmosphere Bar (Season / Time / Weather / Soundscape) */}
                <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1.5 rounded-2xl p-1.5 hud-ink-panel">
                  {/* Season */}
                  <div className="flex items-center gap-0.5">
                    {SEASONS.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        aria-label={`季节：${s.label}`}
                        title={`切换季节：${s.label}`}
                        aria-pressed={atmosphere.season === s.id}
                        onClick={() => setSeason(s.id)}
                        className={`inline-flex min-h-6 min-w-6 items-center justify-center rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                          atmosphere.season === s.id
                            ? 'bg-[#4D6E59] text-[#F6F2E9]'
                            : 'text-[#F6F2E9]/75 hover:bg-[#F6F2E9]/12'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>

                  <span className="h-4 w-px bg-[#F6F2E9]/20" />

                  {/* Time of Day */}
                  <div className="flex items-center gap-0.5">
                    {TIMES.map((t) => {
                      const Icon = t.icon;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          aria-label={`时段：${t.label}`}
                          title={`切换时段：${t.label}`}
                          aria-pressed={atmosphere.timeOfDay === t.id}
                          onClick={() => setTimeOfDay(t.id)}
                          className={`inline-flex min-h-6 min-w-6 items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                            atmosphere.timeOfDay === t.id
                              ? 'bg-[#B88B4A] text-[#181F26]'
                              : 'text-[#F6F2E9]/75 hover:bg-[#F6F2E9]/12'
                          }`}
                        >
                          <Icon className="h-3 w-3" />
                          <span className="hidden sm:inline">{t.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <span className="h-4 w-px bg-[#F6F2E9]/20" />

                  {/* Weather */}
                  <div className="flex items-center gap-0.5">
                    {WEATHERS.map((w) => {
                      const Icon = w.icon;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          aria-label={`天气：${w.label}`}
                          title={`切换天气：${w.label}`}
                          aria-pressed={atmosphere.weather === w.id}
                          onClick={() => setWeather(w.id)}
                          className={`inline-flex min-h-6 min-w-6 items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                            atmosphere.weather === w.id
                              ? 'bg-[#5C7F84] text-[#F6F2E9]'
                              : 'text-[#F6F2E9]/75 hover:bg-[#F6F2E9]/12'
                          }`}
                        >
                          <Icon className="h-3 w-3" />
                          <span className="hidden sm:inline">{w.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <span className="h-4 w-px bg-[#F6F2E9]/20" />

                  {/* Procedural Jiangnan Soundscape Toggle */}
                  <button
                    type="button"
                    onClick={handleToggleSound}
                    aria-label={soundEnabled ? '关闭古琴水声声景' : '开启古琴水声声景'}
                    aria-pressed={soundEnabled}
                    className={`inline-flex min-h-6 min-w-6 items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      soundEnabled
                        ? 'bg-[#A9382C] text-[#F6F2E9]'
                        : 'text-[#F6F2E9]/80 hover:bg-[#F6F2E9]/12'
                    }`}
                    title="开启或静音程序化江南古琴与流水声景"
                  >
                    {soundEnabled ? (
                      <Volume2 className="h-3.5 w-3.5" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5" />
                    )}
                    <span className="hidden xl:inline">古琴水声</span>
                  </button>

                  <span className="h-4 w-px bg-[#F6F2E9]/20" />

                  {/* High-Quality Post-Processing Toggle */}
                  <button
                    type="button"
                    onClick={() => setHighQuality(!highQuality)}
                    aria-label={highQuality ? '关闭高画质后处理' : '开启高画质后处理'}
                    aria-pressed={highQuality}
                    title="高画质后处理（SSAO 接触阴影 + 夜景辉光）"
                    className={`inline-flex min-h-6 min-w-6 items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      highQuality
                        ? 'bg-[#E5B977] font-semibold text-[#181F26]'
                        : 'text-[#F6F2E9]/80 hover:bg-[#F6F2E9]/12'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>高画质</span>
                  </button>
                </div>
              </div>

              {/* First-Person WASD Contextual Helper Pill (flows cleanly below Top HUD) */}
              {cameraMode === 'first_person' && (
                <div className="pointer-events-none self-center max-w-full rounded-full px-4 py-1.5 text-center text-[11px] hud-ink-panel">
                  <span className="text-[#F1D59B]">第一人称漫步：</span>
                  使用 <kbd className="mx-0.5 rounded bg-white/15 px-1.5 py-0.5 font-mono">W A S D</kbd> 或方向键穿廊行走 · 鼠标拖拽环顾 · 点击园路瞬移
                </div>
              )}

              {/* Floating Selected Architectural Element Card (in Tour Mode, flows below Top HUD) */}
              {experienceMode === 'tour' && selectedElement && (
                <div className="museum-scroll pointer-events-auto max-h-[52vh] w-80 max-w-full overflow-y-auto rounded-2xl p-4 hud-xuan-panel animate-ink-in">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="seal-stamp px-1.5 py-0.5 text-[10px]">
                          {selectedCatalogItem?.name ?? selectedElement.category}
                        </span>
                        {selectedElement.plaqueText && (
                          <span className="rounded bg-[#181F26] px-2 py-0.5 font-serif-sc text-[10px] tracking-widest text-[#F1D59B]">
                            匾：{selectedElement.plaqueText}
                          </span>
                        )}
                      </div>
                      <h4 className="mt-1.5 font-serif-sc text-lg font-bold text-[#181F26]">
                        {selectedElement.name}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedElementId(null)}
                      className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-lg p-1 text-[#6E787B] hover:bg-[#181F26]/10 hover:text-[#181F26]"
                      aria-label="关闭构件卡片"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {selectedElement.architecturalNote && (
                    <p className="mt-2 text-xs leading-5 text-[#2E3A42]/90">
                      {selectedElement.architecturalNote}
                    </p>
                  )}

                  {selectedSpecs && (
                    <div className="mt-2.5 space-y-1 rounded-xl border border-[#2E3A42]/12 bg-[#F6F2E9]/90 p-2.5 text-[11px]">
                      <div>
                        <span className="font-semibold text-[#181F26]">屋顶瓦作：</span>
                        <span className="text-[#2E3A42]">{selectedSpecs.roof}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-[#181F26]">木构梁架：</span>
                        <span className="text-[#2E3A42]">{selectedSpecs.timber}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-[#181F26]">格扇漏窗：</span>
                        <span className="text-[#2E3A42]">{selectedSpecs.lattice}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-[#181F26]">台基柱础：</span>
                        <span className="text-[#2E3A42]">{selectedSpecs.foundation}</span>
                      </div>
                    </div>
                  )}

                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setExperienceMode('deconstruct');
                        setDeconstructEnabled(true);
                        updateBuildingDissection({ explode: 0.45 });
                        setCameraMode('isometric');
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#A9382C] py-1.5 text-xs font-medium text-[#F6F2E9] hover:bg-[#8A2A20]"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      拆解此构筑
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleElementHidden(selectedElement.id)}
                      className="rounded-lg border border-[#2E3A42]/20 bg-[#FBF9F4] px-3 py-1.5 text-xs text-[#2E3A42] hover:border-[#181F26]"
                    >
                      {deconstruct.hiddenElementIds.includes(selectedElement.id)
                        ? '恢复'
                        : '暂拆'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Toggle for Architectural Deconstruct Panel (<1024px) */}
            {experienceMode === 'deconstruct' && !mobileDeconstructOpen && (
              <button
                type="button"
                onClick={() => setMobileDeconstructOpen(true)}
                className="pointer-events-auto absolute bottom-3 right-3 z-20 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium shadow-lg hud-ink-panel lg:hidden"
              >
                <Layers className="h-3.5 w-3.5 text-[#E5B977]" />
                <span>拆解控制面板</span>
              </button>
            )}

            {/* BOTTOM HUD: Curated Poetic Guided Viewpoint Strip (Tour Mode) */}
            {experienceMode === 'tour' && viewpoints.length > 0 && (
              <div className="pointer-events-auto absolute bottom-3 left-3 right-3 z-20 mx-auto max-w-4xl rounded-2xl p-3 hud-ink-panel">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                  {/* Active Viewpoint Poetic Description */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="seal-stamp px-1.5 py-0.5 text-[10px]">
                        {activeViewpoint?.mode === 'framing' ? '框景机位' : '经典赏景'}
                      </span>
                      <span className="font-serif-sc text-sm font-bold text-[#F6F2E9]">
                        {activeViewpoint?.name}
                      </span>
                      <span className="text-xs text-[#E5B977]">
                        {activeViewpoint?.subtitle}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-1 text-xs text-[#F6F2E9]/78">
                      {activeViewpoint?.poeticQuote
                        ? `「${activeViewpoint.poeticQuote}」 — ${activeViewpoint.description}`
                        : activeViewpoint?.description}
                    </p>
                    {activeQuoteSource && (
                      <p className="mt-0.5 line-clamp-1 text-[10px] leading-4 text-[#E5B977]/90">
                        出处：
                        {KB_VIEW_ENTRY_TITLES[activeQuoteSource.entryId] ??
                          activeQuoteSource.entryId}
                        <span className="ml-1 font-mono">
                          {activeQuoteSource.entryId}
                        </span>
                        {activeQuoteSource.note ? ` · ${activeQuoteSource.note}` : ''}
                      </p>
                    )}
                  </div>

                  {/* Prev / Auto-Tour Play-Pause / Next */}
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectViewpoint(
                          (activeViewpointIndex - 1 + viewpoints.length) %
                            viewpoints.length,
                        )
                      }
                      className="rounded-lg bg-white/10 p-1.5 text-[#F6F2E9] hover:bg-white/20"
                      aria-label="上一个景位"
                      title="上一个景位"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleAutoTour}
                      aria-pressed={autoTourPlaying}
                      title={autoTourPlaying ? '暂停自动景位导览' : '开启自动景位导览'}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        autoTourPlaying
                          ? 'bg-[#A9382C] text-white'
                          : 'bg-[#F6F2E9] text-[#181F26] hover:bg-[#EFE9DC]'
                      }`}
                    >
                      {autoTourPlaying ? (
                        <>
                          <Pause className="h-3.5 w-3.5" />
                          暂停漫游
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          自动导览
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectViewpoint(
                          (activeViewpointIndex + 1) % viewpoints.length,
                        )
                      }
                      className="rounded-lg bg-white/10 p-1.5 text-[#F6F2E9] hover:bg-white/20"
                      aria-label="下一个景位"
                      title="下一个景位"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Viewpoint Pill Selector */}
                <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto border-t border-white/10 pt-2">
                  {viewpoints.map((vp, idx) => {
                    const active = idx === activeViewpointIndex;
                    return (
                      <button
                        key={vp.id}
                        type="button"
                        onClick={() => handleSelectViewpoint(idx)}
                        className={`inline-flex min-h-6 shrink-0 items-center rounded-full px-3 py-1 text-[11px] transition-all ${
                          active
                            ? 'bg-[#E5B977] font-semibold text-[#181F26]'
                            : 'bg-white/8 text-[#F6F2E9]/82 hover:bg-white/16'
                        }`}
                      >
                        {idx + 1}. {vp.name}
                      </button>
                    );
                  })}
                  <span className="ml-auto hidden shrink-0 items-center gap-1 text-[10px] text-[#F6F2E9]/60 lg:inline-flex">
                    <Sparkles className="h-3 w-3 text-[#E5B977]" />
                    点击场景内任意亭台山石可鉴赏构造
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT DOCK: Architectural Deconstruct Panel (Responsive: side dock on lg+, collapsible sheet on <lg) */}
          {experienceMode === 'deconstruct' && (
            <div
              className={`${
                mobileDeconstructOpen
                  ? 'fixed inset-x-0 bottom-0 z-40 h-[62vh] overflow-hidden rounded-t-2xl shadow-2xl'
                  : 'hidden'
              } lg:static lg:z-auto lg:block lg:h-full lg:w-[385px] lg:shrink-0 lg:rounded-none lg:shadow-none`}
            >
              <DeconstructPanel
                garden={garden}
                blueprint={blueprint}
                deconstruct={deconstruct}
                onSetLayerExplosion={setLayerExplosion}
                onToggleLayerVisibility={toggleLayerVisibility}
                onSetLayerOpacity={setLayerOpacity}
                onSelectElement={setSelectedElementId}
                onToggleElementHidden={toggleElementHidden}
                onShowAllElements={showAllElements}
                onUpdateBuildingDissection={updateBuildingDissection}
                onSetShowSightlines={setShowSightlines}
                onSetShowTourPath={setShowTourPath}
                onResetDeconstruct={resetDeconstruct}
                onClose={() => setMobileDeconstructOpen(false)}
              />
            </div>
          )}

          {/* OPTIONAL RIGHT SPLIT-READING DRAWER: Real-Photo Reference & Encyclopedic Notes alongside 3D */}
          {splitDossierOpen && (
            <div
              className={`museum-scroll absolute inset-y-0 right-0 z-40 h-full w-full max-w-[480px] shrink-0 overflow-y-auto border-l border-[#2E3A42]/16 bg-[#F6F2E9] p-4 shadow-xl animate-ink-in ${
                experienceMode === 'tour' ? 'lg:static lg:z-auto' : ''
              }`}
            >
              <div className="mb-3 flex items-center justify-between border-b border-[#2E3A42]/12 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="seal-stamp px-1.5 py-0.5 text-[10px]">
                    实景对照
                  </span>
                  <span className="font-serif-sc text-sm font-bold text-[#181F26]">
                    {garden.name} · 实景参考与八维图志
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSplitDossierOpen(false)}
                  aria-label="关闭实景参考对照与八维图志抽屉"
                  title="关闭实景参考对照与八维图志抽屉"
                  className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-lg p-1 text-[#6E787B] hover:bg-[#181F26]/10 hover:text-[#181F26]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <EncyclopediaDossier
                garden={garden}
                blueprint={blueprint}
                compact={true}
                initialSection={dossierSection}
                onViewStructureIn3D={handleViewStructureIn3D}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
