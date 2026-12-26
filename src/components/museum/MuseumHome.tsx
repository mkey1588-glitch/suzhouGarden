import React, { Suspense, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  Hammer,
  Layers,
  Map as MapIcon,
  Moon,
  RotateCcw,
  Sparkles,
  Star,
  Sun,
} from 'lucide-react';
import {
  HERITAGE_NINE,
  OFFICIAL_BATCH_COUNTS,
  TOTAL_OFFICIAL_GARDENS,
} from '../../data';
import { generateBlueprintForGarden } from '../../engine/blueprintGenerator';
import { useMuseumStore } from '../../store/museumStore';
import type { AtmosphereState, Season, TimeOfDay } from '../../types/blueprint';
import type { GardenBatch, GardenEra } from '../../types/garden';
import { DossierSlideOver } from '../dossier/EncyclopediaDossier';
import { GardenKbBadge } from '../dossier/KnowledgeCitation';

const loadGardenViewport = () =>
  import('../../engine/GardenViewport').then((m) => ({
    default: m.GardenViewport,
  }));

const BATCH_FALLBACK_SAMPLES: Record<GardenBatch, string[]> = {
  1: ['拙政园', '留园', '网师园', '沧浪亭'],
  2: ['退思园', '曾园', '赵园', '燕园'],
  3: ['静思园', '寒山别业', '师俭堂锄经园', '明轩实样'],
  4: ['苏州博物馆花园', '东山雕花楼', '全晋会馆', '忠王府'],
};

const HeroViewportPlaceholder: React.FC<{ gardenName?: string }> = ({
  gardenName,
}) => (
  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#181F26] via-[#212D35] to-[#12181E]">
    <div className="flex flex-col items-center gap-3 text-center text-[#F6F2E9]/70">
      <div className="h-10 w-10 animate-spin rounded-full border-2 border-[#E5B977]/20 border-t-[#E5B977]" />
      <span className="font-serif-sc text-xs tracking-[0.2em]">
        {gardenName ? `正在点亮「${gardenName}」程序化三维缩尺模型…` : '三维园林模型载入中…'}
      </span>
    </div>
  </div>
);

const formatEra = (era: GardenEra) =>
  ['宋', '元', '明', '清'].includes(era) ? `${era}代` : era;

const HERO_SEASONS: Array<{ id: Season; label: string }> = [
  { id: 'spring', label: '春樱玉兰' },
  { id: 'summer', label: '夏荷碧池' },
  { id: 'autumn', label: '秋枫金桂' },
  { id: 'winter', label: '冬雪腊梅' },
];

const HERO_TIMES: Array<{ id: TimeOfDay; label: string }> = [
  { id: 'morning', label: '晨岚' },
  { id: 'sunset', label: '夕照' },
  { id: 'night', label: '夜游灯影' },
];

class ViewportErrorBoundary extends React.Component<
  { children: React.ReactNode; fallbackTitle: string; onRetry?: () => void },
  { hasError: boolean }
> {
  constructor(props: {
    children: React.ReactNode;
    fallbackTitle: string;
    onRetry?: () => void;
  }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  handleRetry = () => {
    this.props.onRetry?.();
    this.setState({ hasError: false });
  };
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1C262E] via-[#27353D] to-[#161E24] p-8 text-center text-[#F6F2E9]">
          <div className="max-w-md space-y-3">
            <span className="seal-stamp px-2.5 py-1 text-xs">三维展厅</span>
            <p className="font-serif-sc text-xl font-bold">{this.props.fallbackTitle}</p>
            <p className="text-xs text-[#F6F2E9]/70">
              当前三维园林模型加载受阻或浏览器环境未启用 WebGL 硬件渲染，可重试载入或继续浏览百园百科与营造图谱。
            </p>
            {this.props.onRetry && (
              <button
                type="button"
                onClick={this.handleRetry}
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-[#F6F2E9]/25 bg-[#F6F2E9]/10 px-3.5 py-1.5 text-xs font-medium text-[#F6F2E9] transition-colors hover:bg-[#F6F2E9]/20"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>重新载入三维模型</span>
              </button>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const MuseumHome: React.FC = () => {
  const {
    allGardens,
    setActiveTab,
    openGardenInImmerse,
    openDossier,
    openGardenInStudio,
    openCompendiumSection,
    updateFilterCriteria,
    resetFilterCriteria,
  } = useMuseumStore();

  const [heroGardenId, setHeroGardenId] = useState<string>(
    () => HERITAGE_NINE[0]?.id ?? allGardens[0]?.id ?? 'zhuozhengyuan',
  );
  const [viewportRetryKey, setViewportRetryKey] = useState(0);
  const GardenViewport = useMemo(
    () => React.lazy(loadGardenViewport),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [viewportRetryKey],
  );
  const [heroAtmosphere, setHeroAtmosphere] = useState<AtmosphereState>({
    season: 'spring',
    timeOfDay: 'morning',
    weather: 'clear',
  });

  const heritageScrollRef = useRef<HTMLDivElement | null>(null);

  const heroGarden = useMemo(
    () =>
      HERITAGE_NINE.find((g) => g.id === heroGardenId) ??
      allGardens.find((g) => g.id === heroGardenId) ??
      HERITAGE_NINE[0] ??
      allGardens[0],
    [heroGardenId, allGardens],
  );

  const heroBlueprint = useMemo(
    () => (heroGarden ? generateBlueprintForGarden(heroGarden) : null),
    [heroGarden],
  );

  const batchSummaries = useMemo(() => {
    const defs: Array<{ batch: GardenBatch; year: string; highlight: string }> = [
      {
        batch: 1,
        year: '2015年公布',
        highlight: '囊括拙政园、留园、网师园、沧浪亭、狮子林等古城核心经典私园',
      },
      {
        batch: 2,
        year: '2016年公布',
        highlight: '延伸至同里退思园、常熟曾赵园与燕园、木渎严家花园、太仓南园',
      },
      {
        batch: 3,
        year: '2017年公布',
        highlight: '涵盖吴江静思园、东山古宅园林、常熟虞山胜景与昆山张家港名园',
      },
      {
        batch: 4,
        year: '2018年公布',
        highlight: '纳入苏州博物馆花园、东山雕花楼、全晋会馆、忠王府与陆巷明代古园',
      },
    ];
    return defs.map((d) => {
      const list = allGardens.filter((g) => g.batch === d.batch);
      const samples =
        list.length >= 4
          ? list.slice(0, 4).map((g) => g.name)
          : BATCH_FALLBACK_SAMPLES[d.batch];
      return {
        ...d,
        count: OFFICIAL_BATCH_COUNTS[d.batch],
        samples,
      };
    });
  }, [allGardens]);

  const handleJumpBatch = (batch: GardenBatch) => {
    resetFilterCriteria();
    updateFilterCriteria({ batch });
    setActiveTab('atlas');
  };

  const scrollHeritage = (dir: -1 | 1) => {
    if (!heritageScrollRef.current) return;
    heritageScrollRef.current.scrollBy({ left: dir * 360, behavior: 'smooth' });
  };

  return (
    <div className="pb-16">
      {/* 1. Dramatic Full-Bleed 3D Hero Pavilion */}
      <section className="relative min-h-[620px] w-full overflow-hidden bg-[#181F26] lg:h-[80vh] lg:max-h-[820px]">
        {/* Live Auto-Orbiting 3D Suzhou Garden Canvas */}
        <div className="absolute inset-0">
          {heroBlueprint && (
            <ViewportErrorBoundary
              fallbackTitle={heroGarden?.name ?? '苏州古典园林'}
              onRetry={() => setViewportRetryKey((k) => k + 1)}
            >
              <Suspense
                fallback={<HeroViewportPlaceholder gardenName={heroGarden?.name} />}
              >
                <GardenViewport
                  blueprint={heroBlueprint}
                  cameraMode="orbit"
                  atmosphere={heroAtmosphere}
                  interactiveMode="tour"
                  autoRotateDemo={true}
                  previewMode={true}
                  className="h-full w-full"
                />
              </Suspense>
            </ViewportErrorBoundary>
          )}
        </div>

        {/* Song-Ming Ink Vignette Overlay for Crisp Editorial Contrast */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#12181E]/88 via-[#12181E]/48 to-[#12181E]/20" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#12181E]/92 via-[#12181E]/45 to-transparent" />

        {/* Hero Foreground Editorial Content */}
        <div className="pointer-events-none relative z-10 mx-auto flex h-full max-w-[1520px] flex-col justify-between px-5 py-8 sm:px-8 lg:py-11">
          {/* Top Row: Museum Seal + Live 3D Atmosphere Switcher */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div
              className="pointer-events-auto inline-flex max-w-full flex-wrap items-center gap-2 rounded-2xl border border-[#F6F2E9]/20 bg-[#181F26]/70 px-3.5 py-1.5 backdrop-blur-md sm:rounded-full"
              title="基于香山帮营造法式的程序化缩尺三维模型（非 1:1 实测点云），聚焦呈现核心池山格局与代表性亭台构筑。"
            >
              <span className="seal-stamp px-2 py-0.5 text-[11px]">
                江南百园 · 世遗典藏
              </span>
              <span className="text-xs tracking-wider text-[#F6F2E9]/85">
                程序化三维缩尺营造 · 当前呈展：{heroGarden?.name}
              </span>
            </div>

            {/* Live Hero Season & Time Switcher */}
            <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1.5 rounded-2xl border border-[#F6F2E9]/18 bg-[#181F26]/72 p-1.5 backdrop-blur-md">
              {HERO_SEASONS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`切换序厅季节：${s.label}`}
                  title={`切换序厅季节：${s.label}`}
                  aria-pressed={heroAtmosphere.season === s.id}
                  onClick={() =>
                    setHeroAtmosphere((prev) => ({
                      ...prev,
                      season: s.id,
                      weather: s.id === 'winter' ? 'snow' : 'clear',
                    }))
                  }
                  className={`inline-flex min-h-6 min-w-6 items-center justify-center rounded-xl px-2.5 py-1 text-[11px] font-medium transition-all ${
                    heroAtmosphere.season === s.id
                      ? 'bg-[#A9382C] text-[#F6F2E9] shadow-xs'
                      : 'text-[#F6F2E9]/78 hover:bg-[#F6F2E9]/12'
                  }`}
                >
                  {s.label}
                </button>
              ))}
              <span className="mx-0.5 hidden h-4 w-px bg-[#F6F2E9]/20 sm:inline-block" />
              {HERO_TIMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-label={`切换序厅时段：${t.label}`}
                  title={`切换序厅时段：${t.label}`}
                  aria-pressed={heroAtmosphere.timeOfDay === t.id}
                  onClick={() =>
                    setHeroAtmosphere((prev) => ({ ...prev, timeOfDay: t.id }))
                  }
                  className={`inline-flex min-h-6 min-w-6 items-center justify-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-medium transition-all ${
                    heroAtmosphere.timeOfDay === t.id
                      ? 'bg-[#B88B4A] text-[#181F26]'
                      : 'text-[#F6F2E9]/78 hover:bg-[#F6F2E9]/12'
                  }`}
                >
                  {t.id === 'night' ? (
                    <Moon className="h-3 w-3" />
                  ) : (
                    <Sun className="h-3 w-3" />
                  )}
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Center-Left Editorial Calligraphy Headline + Primary CTAs */}
          <div className="my-auto max-w-2xl space-y-5">
            <div className="flex items-start gap-4">
              <div className="hidden rounded-lg border border-[#F1D59B]/35 bg-[#181F26]/65 px-2.5 py-3 text-[#F1D59B] backdrop-blur-sm sm:block">
                <span className="vertical-text font-serif-sc text-xs tracking-[0.26em]">
                  虽由人作 · 宛自天开
                </span>
              </div>

              <div className="space-y-3">
                <p className="text-xs font-medium tracking-[0.2em] text-[#E5B977]">
                  {TOTAL_OFFICIAL_GARDENS} 座官方名录园林 · 程序化三维缩尺营造与六层建筑拆解
                </p>
                <h1 className="font-serif-sc text-4xl font-bold tracking-[0.12em] text-[#F6F2E9] drop-shadow-sm sm:text-5xl lg:text-6xl">
                  苏州园林博览馆
                </h1>
                <p className="max-w-xl text-sm leading-7 text-[#F6F2E9]/88 sm:text-base">
                  收录四批《苏州园林名录》全部{' '}
                  <strong className="text-[#F1D59B]">{TOTAL_OFFICIAL_GARDENS} 座园林</strong>
                  与九大世界文化遗产——以香山帮营造法式构筑交互式三维缩尺园林空间（非 1:1 激光点云扫描），支持第一人称漫步、六层建筑拆解、以任意名园为蓝本 DIY 改建及从零造园。
                </p>
              </div>
            </div>

            {/* Key Museum Statistics Strip */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-[#F6F2E9]/18 py-2.5 text-xs text-[#F6F2E9]/90">
              <span>
                <strong className="font-serif-sc text-base text-[#F1D59B]">
                  {TOTAL_OFFICIAL_GARDENS}
                </strong>{' '}
                座名录园林
              </span>
              <span className="text-[#F6F2E9]/30">·</span>
              <span>
                <strong className="font-serif-sc text-base text-[#F1D59B]">
                  {HERITAGE_NINE.length}
                </strong>{' '}
                座世界文化遗产
              </span>
              <span className="text-[#F6F2E9]/30">·</span>
              <span>
                <strong className="font-serif-sc text-base text-[#F1D59B]">35+9</strong>{' '}
                类苏作与定制构件
              </span>
              <span className="text-[#F6F2E9]/30">·</span>
              <span>四时八维博物图志</span>
            </div>

            {/* 4 Primary CTAs */}
            <div className="pointer-events-auto flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setActiveTab('atlas')}
                className="inline-flex items-center gap-2 rounded-xl bg-[#A9382C] px-5 py-3 text-sm font-semibold text-[#F6F2E9] shadow-lg transition-all hover:bg-[#8A2A20]"
              >
                <MapIcon className="h-4 w-4" />
                畅游百园全录
              </button>
              <button
                type="button"
                onClick={() =>
                  heroGarden && openGardenInImmerse(heroGarden.id, false)
                }
                className="inline-flex items-center gap-2 rounded-xl border border-[#F6F2E9]/30 bg-[#F6F2E9] px-5 py-3 text-sm font-semibold text-[#181F26] shadow-md transition-all hover:bg-[#EFE9DC]"
              >
                <Eye className="h-4 w-4 text-[#4D6E59]" />
                沉浸步入名园
              </button>
              <button
                type="button"
                onClick={() =>
                  heroGarden && openGardenInImmerse(heroGarden.id, true)
                }
                className="inline-flex items-center gap-2 rounded-xl border border-[#F6F2E9]/28 bg-[#181F26]/72 px-4 py-3 text-sm font-medium text-[#F6F2E9] backdrop-blur-md transition-all hover:border-[#E5B977] hover:text-[#F1D59B]"
              >
                <Layers className="h-4 w-4 text-[#E5B977]" />
                拆解古建营造
              </button>
              <button
                type="button"
                onClick={() => openGardenInStudio(null)}
                className="inline-flex items-center gap-2 rounded-xl border border-[#4D6E59]/70 bg-[#4D6E59]/85 px-4 py-3 text-sm font-medium text-[#F6F2E9] backdrop-blur-md transition-all hover:bg-[#3B5946]"
              >
                <Hammer className="h-4 w-4" />
                从头造园工坊
              </button>
            </div>
          </div>

          {/* Bottom Row: Live Featured UNESCO Garden Switcher right on Hero */}
          <div className="pointer-events-auto mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-1">
              <span className="mr-1 shrink-0 text-[11px] text-[#F6F2E9]/70">
                切换序厅展园：
              </span>
              {HERITAGE_NINE.map((g) => {
                const active = heroGarden?.id === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setHeroGardenId(g.id)}
                    className={`inline-flex min-h-6 shrink-0 items-center justify-center rounded-full px-3 py-1 text-xs font-medium transition-all ${
                      active
                        ? 'bg-[#F6F2E9] text-[#181F26] shadow-sm'
                        : 'border border-[#F6F2E9]/20 bg-[#181F26]/60 text-[#F6F2E9]/85 backdrop-blur-sm hover:border-[#E5B977]'
                    }`}
                  >
                    {g.name}
                  </button>
                );
              })}
            </div>

            {heroGarden && (
              <div className="hidden items-center gap-2 text-xs text-[#F6F2E9]/80 xl:flex">
                <span className="font-serif-sc text-[#F1D59B]">
                  {heroGarden.tagline}
                </span>
                <button
                  type="button"
                  onClick={() => openDossier(heroGarden.id, 'history')}
                  className="inline-flex min-h-6 items-center underline decoration-[#E5B977]/60 underline-offset-4 hover:text-[#F1D59B]"
                >
                  阅其图志 →
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1520px] space-y-14 px-4 pt-12 sm:px-6 lg:px-8">
        {/* 2. 世界文化遗产九大名园 Curated Interactive Horizontal Showcase */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="seal-stamp px-2 py-0.5 text-xs">世遗典藏</span>
                <span className="text-xs tracking-[0.22em] text-[#6E787B]">
                  UNESCO WORLD HERITAGE · 1997 &amp; 2000
                </span>
              </div>
              <h2 className="font-serif-sc text-2xl font-bold text-[#181F26] sm:text-3xl">
                世界文化遗产 · 苏州九大名园
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollHeritage(-1)}
                className="rounded-full border border-[#2E3A42]/18 bg-[#FBF9F4] p-2 text-[#181F26] hover:border-[#A9382C] hover:text-[#A9382C]"
                aria-label="向左滑动世遗名园"
                title="向左滑动世遗名园"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollHeritage(1)}
                className="rounded-full border border-[#2E3A42]/18 bg-[#FBF9F4] p-2 text-[#181F26] hover:border-[#A9382C] hover:text-[#A9382C]"
                aria-label="向右滑动世遗名园"
                title="向右滑动世遗名园"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            ref={heritageScrollRef}
            className="museum-scroll flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3"
          >
            {HERITAGE_NINE.map((g, index) => (
              <article
                key={g.id}
                className="xuan-card lattice-frame flex w-[310px] shrink-0 snap-start flex-col justify-between rounded-2xl p-5 sm:w-[340px]"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="seal-stamp inline-flex items-center gap-1 px-2 py-0.5 text-[10px]">
                        <Star className="h-2.5 w-2.5 fill-[#F1D59B] text-[#F1D59B]" />
                        世遗名园 0{index + 1}
                      </span>
                      {/* F3c：知识库关联徽标（原典原文 + 编目关联 + 编述层，去重合计） */}
                      <GardenKbBadge gardenName={g.name} />
                    </div>
                    <span className="text-xs text-[#6E787B]">
                      {formatEra(g.era)} · {g.district}
                    </span>
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-serif-sc text-2xl font-bold text-[#181F26]">
                        {g.name}
                      </h3>
                      <span className="font-mono text-xs text-[#6E787B]">
                        {g.areaSqm.toLocaleString()} ㎡
                      </span>
                    </div>
                    <p className="mt-1 font-serif-sc text-xs font-medium text-[#A9382C]">
                      「{g.tagline}」
                    </p>
                  </div>

                  <p className="line-clamp-3 text-xs leading-6 text-[#2E3A42]/85">
                    {g.summary}
                  </p>

                  {/* Signature Key Structures */}
                  <div className="flex flex-wrap gap-1">
                    {g.dossier.architecture.keyStructures.slice(0, 3).map((st) => (
                      <span
                        key={st.name}
                        className="rounded border border-[#2E3A42]/12 bg-[#F6F2E9] px-2 py-0.5 text-[10px] text-[#2E3A42]"
                      >
                        {st.name}
                      </span>
                    ))}
                  </div>

                  {/* Spatial Ratio Strip */}
                  <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#2E3A42]/10">
                    <div style={{ width: `${g.ratios.water}%`, backgroundColor: '#5C7F84' }} />
                    <div style={{ width: `${g.ratios.architecture}%`, backgroundColor: '#A9382C' }} />
                    <div style={{ width: `${g.ratios.greenery}%`, backgroundColor: '#4D6E59' }} />
                    <div style={{ width: `${g.ratios.rockery}%`, backgroundColor: '#B88B4A' }} />
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-1.5 border-t border-[#2E3A42]/10 pt-3">
                  <button
                    type="button"
                    onClick={() => openGardenInImmerse(g.id, false)}
                    className="rounded-lg bg-[#181F26] py-2 text-[11px] font-medium text-[#F6F2E9] hover:bg-[#A9382C]"
                  >
                    3D 游览
                  </button>
                  <button
                    type="button"
                    onClick={() => openGardenInImmerse(g.id, true)}
                    className="rounded-lg border border-[#A9382C]/35 bg-[#A9382C]/8 py-2 text-[11px] font-medium text-[#A9382C] hover:bg-[#A9382C] hover:text-white"
                  >
                    建筑拆解
                  </button>
                  <button
                    type="button"
                    onClick={() => openDossier(g.id, 'history')}
                    className="rounded-lg border border-[#2E3A42]/18 bg-[#FBF9F4] py-2 text-[11px] font-medium text-[#181F26] hover:border-[#181F26]"
                  >
                    八维图志
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* 3. Four Museum Feature Pillars */}
        <section className="space-y-5">
          <div className="space-y-1">
            <span className="text-xs tracking-[0.22em] text-[#6E787B]">
              FOUR CURATORIAL EXPERIENCES
            </span>
            <h2 className="font-serif-sc text-2xl font-bold text-[#181F26] sm:text-3xl">
              四重交互式苏园博物体验
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {[
              {
                seal: '游',
                title: '多视角沉浸游览',
                desc: '第一人称 WASD 穿廊漫步、古画鸟瞰、漏窗框景、经典机位自动导览，搭配春夏秋冬、晨夕夜游、烟雨微雪与古琴流水声景。',
                accent: '#4D6E59',
                icon: Eye,
                cta: '步入三维名园',
                onClick: () =>
                  heroGarden && openGardenInImmerse(heroGarden.id, false),
              },
              {
                seal: '解',
                title: '六层建筑拆解剖析',
                desc: '竖向爆裂展开山水、叠石、粉墙、廊桥、亭台、花木六大营造层级；点选任意单栋厅堂即可拆解屋顶瓦作、木构梁架、格扇与台基。',
                accent: '#A9382C',
                icon: Layers,
                cta: '打开拆解实验室',
                onClick: () =>
                  heroGarden && openGardenInImmerse(heroGarden.id, true),
              },
              {
                seal: '造',
                title: 'DIY 改建与从头造园',
                desc: '可一键克隆全部 108 座苏州名园进行个性化改建，或从素墙空地挖池叠山、装配 35 类参数化构件与 9 类定制地标、题写匾额，实时获取《园冶》评分。',
                accent: '#B88B4A',
                icon: Hammer,
                cta: '进入造园工坊',
                onClick: () => openGardenInStudio(heroGarden?.id ?? null),
              },
              {
                seal: '典',
                title: '《园冶》营造百科',
                desc: '系统解读厅堂亭榭舫廊形制、可交互苏式漏窗透景画廊、花街铺地谱、湖石黄石叠山理法、四时花木轮、造景十八法与香山帮非遗。',
                accent: '#5C7F84',
                icon: BookOpen,
                cta: '翻阅园冶图谱',
                onClick: () => openCompendiumSection('architecture'),
              },
            ].map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="xuan-card group flex flex-col justify-between rounded-2xl p-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span
                        className="flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-xs"
                        style={{ backgroundColor: pillar.accent }}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="seal-stamp-outline h-7 w-7 text-xs">
                        {pillar.seal}
                      </span>
                    </div>
                    <h3 className="font-serif-sc text-lg font-bold text-[#181F26]">
                      {pillar.title}
                    </h3>
                    <p className="text-xs leading-6 text-[#2E3A42]/85">
                      {pillar.desc}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={pillar.onClick}
                    className="mt-5 inline-flex min-h-6 items-center gap-1.5 text-xs font-semibold text-[#181F26] transition-colors group-hover:text-[#A9382C]"
                  >
                    {pillar.cta}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4. Quick-Jump Batch Summary (第1–4批《苏州园林名录》全景概览) */}
        <section className="xuan-card lattice-frame rounded-2xl p-6 sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Compass className="h-4 w-4 text-[#A9382C]" />
                <span className="text-xs tracking-[0.2em] text-[#6E787B]">
                  OFFICIAL FOUR-BATCH DIRECTORY · 108 GARDENS
                </span>
              </div>
              <h2 className="font-serif-sc text-2xl font-bold text-[#181F26]">
                第 1–4 批《苏州园林名录》全景概览
              </h2>
            </div>

            <button
              type="button"
              onClick={() => {
                resetFilterCriteria();
                setActiveTab('atlas');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#181F26] px-4 py-2 text-xs font-medium text-[#F6F2E9] hover:bg-[#A9382C]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#E5B977]" />
              浏览全部 {TOTAL_OFFICIAL_GARDENS} 座名录园林
            </button>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {batchSummaries.map((b) => (
              <button
                key={b.batch}
                type="button"
                onClick={() => handleJumpBatch(b.batch)}
                className="group flex flex-col justify-between rounded-xl border border-[#2E3A42]/14 bg-[#F6F2E9]/75 p-4 text-left transition-all hover:border-[#A9382C] hover:bg-[#FBF9F4] hover:shadow-sm"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-serif-sc text-base font-bold text-[#181F26] group-hover:text-[#A9382C]">
                      第{b.batch}批名录
                    </span>
                    <span className="rounded-full bg-[#181F26] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#F1D59B]">
                      {b.count} 座
                    </span>
                  </div>
                  <div className="text-[11px] text-[#6E787B]">{b.year}</div>
                  <p className="text-xs leading-5 text-[#2E3A42]/88">
                    {b.highlight}
                  </p>
                </div>

                <div className="mt-3.5 flex flex-wrap gap-1 border-t border-[#2E3A42]/10 pt-2.5">
                  {b.samples.map((name) => (
                    <span
                      key={name}
                      className="rounded bg-[#EFE9DC] px-1.5 py-0.5 text-[10px] text-[#2E3A42]"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      <DossierSlideOver />
    </div>
  );
};
