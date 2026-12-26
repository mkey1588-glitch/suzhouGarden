import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  Clock,
  Eye,
  Filter,
  Hammer,
  Heart,
  Layers,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  RotateCcw,
  Search,
  Star,
  Table as TableIcon,
} from 'lucide-react';
import { TOTAL_OFFICIAL_GARDENS, filterGardens } from '../../data';
import { useMuseumStore, type AtlasViewMode } from '../../store/museumStore';
import type {
  GardenBatch,
  GardenDistrict,
  GardenEra,
  GardenRecord,
  HeritageLevel,
  OpenStatus,
  SpatialArchetype,
} from '../../types/garden';
import { DossierSlideOver } from '../dossier/EncyclopediaDossier';
import { GardenKbBadge } from '../dossier/KnowledgeCitation';
import { GardenTimeline } from './GardenTimeline';
import { SuzhouGeoAtlas } from './SuzhouGeoAtlas';

const DISTRICTS: GardenDistrict[] = [
  '姑苏区',
  '吴中区',
  '吴江区',
  '虎丘区',
  '相城区',
  '工业园区',
  '常熟市',
  '太仓市',
  '昆山市',
  '张家港市',
];

const ERAS: GardenEra[] = ['三国', '南北朝', '宋', '元', '明', '清', '民国', '现代'];

const formatEra = (era: GardenEra) =>
  ['宋', '元', '明', '清'].includes(era) ? `${era}代` : era;

const HERITAGE_LEVELS: HeritageLevel[] = [
  '世界文化遗产',
  '全国重点文保',
  '江苏省文保',
  '苏州市文保',
  '名录保护',
];

const ARCHETYPES: SpatialArchetype[] = [
  '池山绕水',
  '廊院嵌套',
  '曲折幽深',
  '借景山林',
  '中轴宅园',
  '双园并置',
  '贴水精构',
];

const OPEN_STATUSES: OpenStatus[] = [
  '对外开放',
  '预约开放',
  '单位保护',
  '修缮维护',
];

const ERA_ORDER: Record<GardenEra, number> = {
  三国: 1,
  南北朝: 2,
  宋: 3,
  元: 4,
  明: 5,
  清: 6,
  民国: 7,
  现代: 8,
};

type MatrixSortKey =
  | 'name'
  | 'batch'
  | 'era'
  | 'areaSqm'
  | 'water'
  | 'architecture'
  | 'greenery'
  | 'rockery';

const VIEW_MODES: Array<{
  id: AtlasViewMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'grid', label: '典藏图卡', icon: LayoutGrid },
  { id: 'map', label: '姑苏地理舆图', icon: MapIcon },
  { id: 'timeline', label: '千年时空长卷', icon: Clock },
  { id: 'table', label: '建筑参数对比表', icon: TableIcon },
];

export const GardenCatalog: React.FC = () => {
  const {
    allGardens,
    catalogLoaded,
    catalogError,
    ensureCatalogLoaded,
    filterCriteria,
    updateFilterCriteria,
    resetFilterCriteria,
    atlasViewMode,
    setAtlasViewMode,
    openGardenInImmerse,
    openDossier,
    openGardenInStudio,
    toggleFavoriteGarden,
    isFavoriteGarden,
    favoriteGardenIds,
  } = useMuseumStore();

  useEffect(() => {
    void ensureCatalogLoaded().catch(() => {});
  }, [ensureCatalogLoaded]);

  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [matrixSortKey, setMatrixSortKey] = useState<MatrixSortKey>('areaSqm');
  const [matrixSortDir, setMatrixSortDir] = useState<'asc' | 'desc'>('desc');

  const batchCounts = useMemo(() => {
    const counts: Record<GardenBatch, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const g of allGardens) {
      counts[g.batch] = (counts[g.batch] ?? 0) + 1;
    }
    return counts;
  }, [allGardens]);

  const filteredGardens = useMemo(() => {
    const matched = filterGardens(allGardens, filterCriteria);
    if (!onlyFavorites) return matched;
    return matched.filter((g) => favoriteGardenIds.includes(g.id));
  }, [allGardens, filterCriteria, onlyFavorites, favoriteGardenIds]);

  const matrixSortedGardens = useMemo(() => {
    const arr = [...filteredGardens];
    const dir = matrixSortDir === 'asc' ? 1 : -1;
    arr.sort((a, b) => {
      switch (matrixSortKey) {
        case 'name':
          return a.name.localeCompare(b.name, 'zh-CN') * dir;
        case 'batch':
          return (a.batch - b.batch) * dir;
        case 'era':
          return (ERA_ORDER[a.era] - ERA_ORDER[b.era]) * dir;
        case 'areaSqm':
          return (a.areaSqm - b.areaSqm) * dir;
        case 'water':
          return (a.ratios.water - b.ratios.water) * dir;
        case 'architecture':
          return (a.ratios.architecture - b.ratios.architecture) * dir;
        case 'greenery':
          return (a.ratios.greenery - b.ratios.greenery) * dir;
        case 'rockery':
          return (a.ratios.rockery - b.ratios.rockery) * dir;
        default:
          return 0;
      }
    });
    return arr;
  }, [filteredGardens, matrixSortKey, matrixSortDir]);

  const handleMatrixSort = (key: MatrixSortKey) => {
    if (matrixSortKey === key) {
      setMatrixSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setMatrixSortKey(key);
      setMatrixSortDir('desc');
    }
  };

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (filterCriteria.query.trim()) n++;
    if (filterCriteria.batch !== 'all') n++;
    if (filterCriteria.district !== 'all') n++;
    if (filterCriteria.era !== 'all') n++;
    if (filterCriteria.heritageLevel !== 'all') n++;
    if (filterCriteria.archetype !== 'all') n++;
    if (filterCriteria.openStatus !== 'all') n++;
    if (filterCriteria.onlyWorldHeritage) n++;
    if (onlyFavorites) n++;
    return n;
  }, [filterCriteria, onlyFavorites]);

  const handleResetAll = () => {
    resetFilterCriteria();
    setOnlyFavorites(false);
  };

  const renderGardenCard = (garden: GardenRecord) => {
    const favorited = isFavoriteGarden(garden.id);
    return (
      <article
        key={garden.id}
        className="xuan-card group flex flex-col justify-between overflow-hidden rounded-2xl"
      >
        <div>
          {/* Subtle Jiangnan Ink Accent Rule */}
          <div
            className="h-1.5 w-full"
            style={{
              backgroundColor: garden.isWorldHeritage
                ? '#A9382C'
                : garden.colorAccent || '#4D6E59',
            }}
          />
          <div className="space-y-3 p-4 sm:p-5">
            {/* Top Seal Badges & Favorite */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {garden.isWorldHeritage ? (
                  <span className="seal-stamp inline-flex items-center gap-1 px-2 py-0.5 text-[10px]">
                    <Star className="h-2.5 w-2.5 fill-[#F1D59B] text-[#F1D59B]" />
                    世界文化遗产
                  </span>
                ) : (
                  <span className="seal-stamp-outline px-1.5 py-0.5 text-[10px]">
                    {garden.heritageLevel}
                  </span>
                )}
                <span className="rounded bg-[#EFE9DC] px-1.5 py-0.5 text-[10px] text-[#2E3A42]">
                  第{garden.batch}批
                </span>
                <span className="rounded bg-[#4D6E59]/10 px-1.5 py-0.5 text-[10px] text-[#355542]">
                  {garden.openStatus}
                </span>
                {/* F3c：知识库关联徽标（原典原文 + 编目关联 + 编述层，去重合计；悬停见细分） */}
                <GardenKbBadge gardenName={garden.name} />
              </div>

              <button
                type="button"
                onClick={() => toggleFavoriteGarden(garden.id)}
                className={`rounded-lg p-1.5 transition-colors ${
                  favorited
                    ? 'bg-[#A9382C]/10 text-[#A9382C]'
                    : 'text-[#6E787B] hover:bg-[#EFE9DC] hover:text-[#A9382C]'
                }`}
                title={favorited ? '取消藏园' : '收入藏园'}
                aria-label={favorited ? `取消收藏${garden.name}` : `收藏${garden.name}`}
              >
                <Heart className={`h-4 w-4 ${favorited ? 'fill-[#A9382C]' : ''}`} />
              </button>
            </div>

            {/* Garden Title & Location Meta */}
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-serif-sc text-xl font-bold text-[#181F26] transition-colors group-hover:text-[#A9382C]">
                  {garden.name}
                </h3>
                <span className="shrink-0 text-[11px] font-medium text-[#6E787B]">
                  {formatEra(garden.era)} · {garden.areaSqm.toLocaleString()} ㎡
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#6E787B]">
                <span className="inline-flex items-center gap-0.5">
                  <MapPin className="h-3 w-3 text-[#A9382C]" />
                  {garden.district}
                </span>
                <span>·</span>
                <span>{garden.spatialArchetype}</span>
                <span>·</span>
                <span>{garden.rockeryType}</span>
              </div>
            </div>

            {/* Poetic Tagline & Summary */}
            <p className="font-serif-sc text-xs font-medium text-[#A9382C]">
              「{garden.tagline}」
            </p>
            <p className="line-clamp-2 text-xs leading-5 text-[#2E3A42]/82">
              {garden.summary}
            </p>

            {/* Water / Architecture / Greenery / Rockery Ratio Bar */}
            <div className="space-y-1.5 pt-1">
              <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#2E3A42]/10">
                <div
                  style={{ width: `${garden.ratios.water}%`, backgroundColor: '#5C7F84' }}
                  title={`水体 ${garden.ratios.water}%`}
                />
                <div
                  style={{ width: `${garden.ratios.architecture}%`, backgroundColor: '#A9382C' }}
                  title={`建筑 ${garden.ratios.architecture}%`}
                />
                <div
                  style={{ width: `${garden.ratios.greenery}%`, backgroundColor: '#4D6E59' }}
                  title={`绿化 ${garden.ratios.greenery}%`}
                />
                <div
                  style={{ width: `${garden.ratios.rockery}%`, backgroundColor: '#B88B4A' }}
                  title={`叠山 ${garden.ratios.rockery}%`}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-[#6E787B]">
                <span>水 {garden.ratios.water}%</span>
                <span>建 {garden.ratios.architecture}%</span>
                <span>绿 {garden.ratios.greenery}%</span>
                <span>山 {garden.ratios.rockery}%</span>
              </div>
            </div>
          </div>
        </div>

        {/* 4 Quick Museum Actions */}
        <div className="grid grid-cols-4 gap-1 border-t border-[#2E3A42]/10 bg-[#F6F2E9]/65 p-2">
          <button
            type="button"
            onClick={() => openGardenInImmerse(garden.id, false)}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#181F26] py-1.5 text-[11px] font-medium text-[#F6F2E9] transition-colors hover:bg-[#A9382C]"
          >
            <Eye className="h-3 w-3" />
            3D游览
          </button>
          <button
            type="button"
            onClick={() => openGardenInImmerse(garden.id, true)}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#2E3A42]/15 bg-[#FBF9F4] py-1.5 text-[11px] font-medium text-[#2E3A42] transition-colors hover:border-[#A9382C] hover:text-[#A9382C]"
          >
            <Layers className="h-3 w-3" />
            拆解
          </button>
          <button
            type="button"
            onClick={() => openDossier(garden.id, 'history')}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#2E3A42]/15 bg-[#FBF9F4] py-1.5 text-[11px] font-medium text-[#2E3A42] transition-colors hover:border-[#181F26]"
          >
            <BookOpen className="h-3 w-3 text-[#B88B4A]" />
            图志
          </button>
          <button
            type="button"
            onClick={() => openGardenInStudio(garden.id)}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#4D6E59]/35 bg-[#4D6E59]/10 py-1.5 text-[11px] font-medium text-[#355542] transition-colors hover:bg-[#4D6E59] hover:text-white"
          >
            <Hammer className="h-3 w-3" />
            改建
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="mx-auto max-w-[1520px] px-4 py-7 sm:px-6 lg:px-8">
      {/* Header Banner */}
      <section className="xuan-card lattice-frame rounded-2xl p-5 sm:p-7">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="seal-stamp px-2.5 py-0.5 text-xs">百园全录</span>
              <span className="text-xs tracking-[0.2em] text-[#6E787B]">
                苏州市园林和绿化管理局 · 第1至第4批《苏州园林名录》全编
              </span>
              {!catalogLoaded && !catalogError && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B88B4A]/40 bg-[#B88B4A]/12 px-2.5 py-0.5 text-[11px] font-medium text-[#7D5925]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#A9382C]" />
                  名录 108 园同步中…
                </span>
              )}
              {!catalogLoaded && catalogError && (
                <span className="inline-flex items-center gap-2 rounded-full border border-[#A9382C]/35 bg-[#A9382C]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#A9382C]">
                  <span>完整名录加载受阻：{catalogError}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void ensureCatalogLoaded().catch(() => {});
                    }}
                    className="inline-flex min-h-6 items-center justify-center rounded bg-[#A9382C] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#8A2A20]"
                  >
                    重新加载
                  </button>
                </span>
              )}
            </div>
            <h2 className="font-serif-sc text-2xl font-bold text-[#181F26] sm:text-3xl">
              苏州园林百八全景名录与地理舆图
            </h2>
            <p className="max-w-2xl text-xs leading-6 text-[#2E3A42]/82 sm:text-sm">
              完整收录苏州十区县全部 <strong className="text-[#A9382C]">{TOTAL_OFFICIAL_GARDENS}</strong> 座官方保护名录园林（含9座世界文化遗产），支持按园名、拼音、匾额、厅堂、花木全域检索，并可在图卡、舆图、时空长卷与参数矩阵间一键切换。
            </p>
          </div>

          {/* Four Switchable Exploration Views */}
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#2E3A42]/14 bg-[#F6F2E9] p-1.5">
            {VIEW_MODES.map((m) => {
              const Icon = m.icon;
              const active = atlasViewMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAtlasViewMode(m.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-all ${
                    active
                      ? 'bg-[#181F26] text-[#F6F2E9] shadow-xs'
                      : 'text-[#2E3A42] hover:bg-[#EFE9DC]'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      active ? 'text-[#E5B977]' : 'text-[#6E787B]'
                    }`}
                  />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Search & Primary Batch Chips */}
        <div className="mt-5 space-y-3 border-t border-[#2E3A42]/10 pt-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            {/* Search Box */}
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E787B]" />
              <input
                id="catalog-search-query"
                name="catalog-search-query"
                type="text"
                aria-label="检索苏州 108 座名录园林"
                title="搜索园名、拼音、别名、区县、名匾、厅堂或花木"
                value={filterCriteria.query}
                onChange={(e) => updateFilterCriteria({ query: e.target.value })}
                placeholder="搜索园名、拼音、别名、区县、名匾（如：远香堂 / 冠云峰 / 紫藤 / 戈裕良）……"
                className="w-full rounded-xl border border-[#2E3A42]/18 bg-[#FBF9F4] py-2.5 pl-10 pr-4 text-sm text-[#181F26] placeholder:text-[#6E787B]/75 outline-none transition-colors focus:border-[#A9382C]"
              />
            </div>

            {/* Batch Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `全部 ${allGardens.length}` },
                  { id: 1, label: `第一批 ${batchCounts[1]}` },
                  { id: 2, label: `第二批 ${batchCounts[2]}` },
                  { id: 3, label: `第三批 ${batchCounts[3]}` },
                  { id: 4, label: `第四批 ${batchCounts[4]}` },
                ] as const
              ).map((b) => (
                <button
                  key={String(b.id)}
                  type="button"
                  onClick={() => updateFilterCriteria({ batch: b.id })}
                  className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                    filterCriteria.batch === b.id
                      ? 'bg-[#A9382C] text-[#F6F2E9]'
                      : 'border border-[#2E3A42]/14 bg-[#FBF9F4] text-[#2E3A42] hover:bg-[#EFE9DC]'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          {/* Secondary Quick Filters & Advanced Drawer Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  updateFilterCriteria({
                    onlyWorldHeritage: !filterCriteria.onlyWorldHeritage,
                  })
                }
                className={`inline-flex min-h-6 items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  filterCriteria.onlyWorldHeritage
                    ? 'border-[#A9382C] bg-[#A9382C] text-white'
                    : 'border-[#A9382C]/35 bg-[#A9382C]/6 text-[#A9382C] hover:bg-[#A9382C]/14'
                }`}
              >
                <Star className="h-3 w-3" />
                仅看世遗九园
              </button>

              <button
                type="button"
                onClick={() => setOnlyFavorites((v) => !v)}
                className={`inline-flex min-h-6 items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  onlyFavorites
                    ? 'border-[#181F26] bg-[#181F26] text-[#F6F2E9]'
                    : 'border-[#2E3A42]/16 bg-[#FBF9F4] text-[#2E3A42] hover:border-[#A9382C]'
                }`}
              >
                <Heart className="h-3 w-3 text-[#A9382C]" />
                我的藏园 ({favoriteGardenIds.length})
              </button>

              <button
                type="button"
                onClick={() => setShowAdvancedFilters((v) => !v)}
                className={`inline-flex min-h-6 items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  showAdvancedFilters
                    ? 'border-[#4D6E59] bg-[#4D6E59] text-white'
                    : 'border-[#2E3A42]/16 bg-[#FBF9F4] text-[#2E3A42] hover:bg-[#EFE9DC]'
                }`}
              >
                <Filter className="h-3 w-3" />
                多维精筛（区县 / 朝代 / 文保 / 格局）
              </button>

              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="inline-flex min-h-6 items-center gap-1 rounded-full px-2.5 py-1 text-xs text-[#A9382C] hover:underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  重置筛选 ({activeFilterCount})
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5 text-xs">
              <span className="text-[#6E787B]">
                共检索到{' '}
                <strong className="font-serif-sc text-sm text-[#181F26]">
                  {filteredGardens.length}
                </strong>{' '}
                / {allGardens.length} 座
              </span>

              <select
                id="catalog-sort-by"
                name="catalog-sort-by"
                value={filterCriteria.sortBy}
                onChange={(e) =>
                  updateFilterCriteria({
                    sortBy: e.target.value as typeof filterCriteria.sortBy,
                  })
                }
                className="rounded-lg border border-[#2E3A42]/16 bg-[#FBF9F4] px-2.5 py-1.5 text-xs text-[#181F26] outline-none"
                aria-label="排序方式"
                title="选择园林列表排序方式"
              >
                <option value="default">馆藏推荐序</option>
                <option value="area_desc">面积由大到小</option>
                <option value="area_asc">面积由小到大</option>
                <option value="era">按始建朝代</option>
                <option value="batch">按名录批次</option>
                <option value="name">按园林名称</option>
              </select>
            </div>
          </div>

          {/* Expandable Multi-Facet Filter Matrix */}
          {showAdvancedFilters && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#2E3A42]/12 bg-[#F6F2E9]/80 p-4 sm:grid-cols-2 lg:grid-cols-5 animate-ink-in">
              <label htmlFor="catalog-filter-district" className="space-y-1 text-xs">
                <span className="font-medium text-[#6E787B]">所属区县</span>
                <select
                  id="catalog-filter-district"
                  name="catalog-filter-district"
                  aria-label="按所属区县筛选"
                  value={filterCriteria.district}
                  onChange={(e) =>
                    updateFilterCriteria({
                      district: e.target.value as GardenDistrict | 'all',
                    })
                  }
                  className="w-full rounded-lg border border-[#2E3A42]/18 bg-[#FBF9F4] px-2.5 py-1.5 text-xs text-[#181F26]"
                >
                  <option value="all">全部十区县</option>
                  {DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>

              <label htmlFor="catalog-filter-era" className="space-y-1 text-xs">
                <span className="font-medium text-[#6E787B]">始建朝代</span>
                <select
                  id="catalog-filter-era"
                  name="catalog-filter-era"
                  aria-label="按始建朝代筛选"
                  value={filterCriteria.era}
                  onChange={(e) =>
                    updateFilterCriteria({
                      era: e.target.value as GardenEra | 'all',
                    })
                  }
                  className="w-full rounded-lg border border-[#2E3A42]/18 bg-[#FBF9F4] px-2.5 py-1.5 text-xs text-[#181F26]"
                >
                  <option value="all">全部朝代</option>
                  {ERAS.map((era) => (
                    <option key={era} value={era}>
                      {formatEra(era)}
                    </option>
                  ))}
                </select>
              </label>

              <label htmlFor="catalog-filter-heritage" className="space-y-1 text-xs">
                <span className="font-medium text-[#6E787B]">文保级别</span>
                <select
                  id="catalog-filter-heritage"
                  name="catalog-filter-heritage"
                  aria-label="按文保级别筛选"
                  value={filterCriteria.heritageLevel}
                  onChange={(e) =>
                    updateFilterCriteria({
                      heritageLevel: e.target.value as HeritageLevel | 'all',
                    })
                  }
                  className="w-full rounded-lg border border-[#2E3A42]/18 bg-[#FBF9F4] px-2.5 py-1.5 text-xs text-[#181F26]"
                >
                  <option value="all">全部级别</option>
                  {HERITAGE_LEVELS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>

              <label htmlFor="catalog-filter-archetype" className="space-y-1 text-xs">
                <span className="font-medium text-[#6E787B]">空间格局</span>
                <select
                  id="catalog-filter-archetype"
                  name="catalog-filter-archetype"
                  aria-label="按空间格局筛选"
                  value={filterCriteria.archetype}
                  onChange={(e) =>
                    updateFilterCriteria({
                      archetype: e.target.value as SpatialArchetype | 'all',
                    })
                  }
                  className="w-full rounded-lg border border-[#2E3A42]/18 bg-[#FBF9F4] px-2.5 py-1.5 text-xs text-[#181F26]"
                >
                  <option value="all">全部格局</option>
                  {ARCHETYPES.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>

              <label htmlFor="catalog-filter-open-status" className="space-y-1 text-xs">
                <span className="font-medium text-[#6E787B]">开放状态</span>
                <select
                  id="catalog-filter-open-status"
                  name="catalog-filter-open-status"
                  aria-label="按开放状态筛选"
                  value={filterCriteria.openStatus}
                  onChange={(e) =>
                    updateFilterCriteria({
                      openStatus: e.target.value as OpenStatus | 'all',
                    })
                  }
                  className="w-full rounded-lg border border-[#2E3A42]/18 bg-[#FBF9F4] px-2.5 py-1.5 text-xs text-[#181F26]"
                >
                  <option value="all">全部状态</option>
                  {OPEN_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
      </section>

      {/* Main View Content */}
      <div className="mt-6 animate-ink-in">
        {filteredGardens.length === 0 ? (
          <div className="xuan-card rounded-2xl p-12 text-center">
            <p className="font-serif-sc text-lg font-semibold text-[#181F26]">
              未检索到符合条件的苏州园林
            </p>
            <p className="mt-1.5 text-xs text-[#6E787B]">
              请尝试放宽区县、朝代或搜索关键词筛选条件。
            </p>
            <button
              type="button"
              onClick={handleResetAll}
              className="mt-4 rounded-xl bg-[#181F26] px-4 py-2 text-xs font-medium text-[#F6F2E9] hover:bg-[#A9382C]"
            >
              恢复展示全部 {allGardens.length} 座园林
            </button>
          </div>
        ) : atlasViewMode === 'grid' ? (
          /* 1. Museum Cards View */
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredGardens.map(renderGardenCard)}
          </div>
        ) : atlasViewMode === 'map' ? (
          /* 2. Interactive SVG Geo-Atlas View */
          <SuzhouGeoAtlas
            gardens={filteredGardens}
            allGardens={allGardens}
            selectedDistrict={filterCriteria.district}
            onSelectDistrict={(d) => updateFilterCriteria({ district: d })}
            onOpenTour={(id) => openGardenInImmerse(id, false)}
            onOpenDeconstruct={(id) => openGardenInImmerse(id, true)}
            onOpenDossier={(id) => openDossier(id, 'history')}
            onOpenStudio={(id) => openGardenInStudio(id)}
          />
        ) : atlasViewMode === 'timeline' ? (
          /* 3. Millennium Chronological Scroll View */
          <GardenTimeline
            gardens={filteredGardens}
            onOpenTour={(id) => openGardenInImmerse(id, false)}
            onOpenDeconstruct={(id) => openGardenInImmerse(id, true)}
            onOpenDossier={(id) => openDossier(id, 'history')}
            onOpenStudio={(id) => openGardenInStudio(id)}
          />
        ) : (
          /* 4. Architectural Matrix Sortable Comparative Table */
          <div className="xuan-card overflow-hidden rounded-2xl">
            <div className="museum-scroll overflow-x-auto">
              <table className="w-full min-w-[980px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#2E3A42]/14 bg-[#EFE9DC]/85 font-serif-sc text-[#181F26]">
                    {(
                      [
                        { key: 'name', label: '园林名称' },
                        { key: 'batch', label: '批次' },
                        { key: 'era', label: '朝代' },
                        { key: null, label: '区县 · 格局' },
                        { key: 'areaSqm', label: '占地面积 (㎡)' },
                        { key: 'water', label: '水体%' },
                        { key: 'architecture', label: '建筑%' },
                        { key: 'greenery', label: '绿化%' },
                        { key: 'rockery', label: '叠山%' },
                        { key: null, label: '叠石类型' },
                        { key: null, label: '快速交互' },
                      ] as Array<{ key: MatrixSortKey | null; label: string }>
                    ).map((col) => (
                      <th
                        key={col.label}
                        className="whitespace-nowrap px-3.5 py-3 font-semibold"
                      >
                        {col.key ? (
                          <button
                            type="button"
                            onClick={() => handleMatrixSort(col.key!)}
                            className={`inline-flex min-h-6 items-center gap-1 hover:text-[#A9382C] ${
                              matrixSortKey === col.key ? 'text-[#A9382C]' : ''
                            }`}
                          >
                            {col.label}
                            <ArrowUpDown className="h-3 w-3" />
                          </button>
                        ) : (
                          col.label
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2E3A42]/10">
                  {matrixSortedGardens.map((g) => (
                    <tr
                      key={g.id}
                      className="transition-colors hover:bg-[#F6F2E9]/90"
                    >
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-serif-sc text-sm font-bold text-[#181F26]">
                            {g.name}
                          </span>
                          {g.isWorldHeritage && (
                            <span className="seal-stamp px-1 py-0.5 text-[9px]">
                              世遗
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-[#6E787B]">
                        第{g.batch}批
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-medium text-[#2E3A42]">
                        {formatEra(g.era)}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-[#2E3A42]">
                        {g.district} ·{' '}
                        <span className="text-[#4D6E59]">{g.spatialArchetype}</span>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono font-semibold text-[#181F26]">
                        {g.areaSqm.toLocaleString()}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[#37595E]">
                        {g.ratios.water}%
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[#A9382C]">
                        {g.ratios.architecture}%
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[#355542]">
                        {g.ratios.greenery}%
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[#8C652D]">
                        {g.ratios.rockery}%
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-[#6E787B]">
                        {g.rockeryType}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openGardenInImmerse(g.id, false)}
                            className="inline-flex min-h-6 min-w-6 items-center justify-center rounded bg-[#181F26] px-2 py-1 text-[10px] font-medium text-white hover:bg-[#A9382C]"
                          >
                            3D
                          </button>
                          <button
                            type="button"
                            onClick={() => openGardenInImmerse(g.id, true)}
                            className="inline-flex min-h-6 min-w-6 items-center justify-center rounded border border-[#A9382C]/35 px-2 py-1 text-[10px] text-[#A9382C] hover:bg-[#A9382C] hover:text-white"
                          >
                            拆解
                          </button>
                          <button
                            type="button"
                            onClick={() => openDossier(g.id, 'history')}
                            className="inline-flex min-h-6 min-w-6 items-center justify-center rounded border border-[#2E3A42]/20 px-2 py-1 text-[10px] text-[#2E3A42] hover:border-[#181F26]"
                          >
                            图志
                          </button>
                          <button
                            type="button"
                            onClick={() => openGardenInStudio(g.id)}
                            className="inline-flex min-h-6 min-w-6 items-center justify-center rounded border border-[#4D6E59]/35 px-2 py-1 text-[10px] text-[#355542] hover:bg-[#4D6E59] hover:text-white"
                          >
                            改建
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Slide-Over Monograph Drawer */}
      <DossierSlideOver />
    </div>
  );
};
