import React, { useMemo, useState } from 'react';
import {
  Compass,
  Eraser,
  Flower2,
  Grid3X3,
  Landmark,
  Layers,
  Magnet,
  MousePointer2,
  Mountain,
  Paintbrush,
  RotateCw,
  Search,
  Sparkles,
  Trees,
  Waves,
  X,
} from 'lucide-react';
import { ELEMENT_CATALOG, ELEMENT_CATALOG_BY_KIND } from '../../engine/elementCatalog';
import { PAVING_PATTERNS } from '../../data/compendium';
import { ANATOMY_KB_MAP, MOTIF_KB_MAP } from '../../data/kb.views.generated';
import type {
  ElementCatalogItem,
  ElementKind,
  StudioTool,
  TerrainCellType,
} from '../../types/blueprint';
import { KbAnchorDisclosure } from '../dossier/KbRefList';

export type PaletteGroupId =
  | 'buildings'
  | 'passages'
  | 'rockery'
  | 'flora'
  | 'ornaments';

interface TerrainBrushMeta {
  type: TerrainCellType;
  label: string;
  hint: string;
  swatch: string;
  pattern: string;
}

export const TERRAIN_BRUSHES: TerrainBrushMeta[] = [
  {
    type: 'water',
    label: '挖池理水',
    hint: '碧波曲池',
    swatch: '#4D7880',
    pattern:
      'radial-gradient(circle at 30% 30%, rgba(255,255,255,0.28), transparent 60%)',
  },
  {
    type: 'paving',
    label: '花街铺地',
    hint: '卵石碎拼',
    swatch: '#B4AA99',
    pattern:
      'repeating-linear-gradient(45deg, rgba(46,58,66,0.14) 0 2px, transparent 2px 6px)',
  },
  {
    type: 'path',
    label: '青石小径',
    hint: '曲径石板',
    swatch: '#7E888C',
    pattern:
      'linear-gradient(90deg, rgba(255,255,255,0.18) 1px, transparent 1px)',
  },
  {
    type: 'moss',
    label: '苔藓草地',
    hint: '苍苔绿茵',
    swatch: '#5A7B56',
    pattern:
      'radial-gradient(circle at 70% 60%, rgba(169,205,152,0.3), transparent 55%)',
  },
  {
    type: 'mound',
    label: '堆山筑丘',
    hint: '微丘缓坡',
    swatch: '#9B8968',
    pattern:
      'linear-gradient(135deg, rgba(255,255,255,0.25) 0%, rgba(24,31,38,0.16) 100%)',
  },
  {
    type: 'ground',
    label: '还原素地',
    hint: '平地夯土',
    swatch: '#DDD4C2',
    pattern: 'none',
  },
];

export const BRUSH_RADIUS_OPTIONS: Array<{
  radius: number;
  label: string;
  tag: string;
}> = [
  { radius: 1, label: '1×1', tag: '精修' },
  { radius: 2, label: '3×3', tag: '常规' },
  { radius: 3, label: '5×5', tag: '广绘' },
];

const PALETTE_GROUPS: Array<{
  id: PaletteGroupId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  match: (item: ElementCatalogItem) => boolean;
}> = [
  {
    id: 'buildings',
    label: '厅堂亭榭',
    shortLabel: '厅榭',
    icon: Landmark,
    match: (item) => item.category === 'building',
  },
  {
    id: 'passages',
    label: '廊桥门墙',
    shortLabel: '廊墙',
    icon: Layers,
    match: (item) =>
      item.category === 'corridor' ||
      item.category === 'bridge' ||
      item.category === 'wall',
  },
  {
    id: 'rockery',
    label: '叠山置石',
    shortLabel: '山石',
    icon: Mountain,
    match: (item) => item.category === 'rockery',
  },
  {
    id: 'flora',
    label: '四时花木',
    shortLabel: '花木',
    icon: Trees,
    match: (item) => item.category === 'flora',
  },
  {
    id: 'ornaments',
    label: '园林小品',
    shortLabel: '小品',
    icon: Sparkles,
    match: (item) => item.category === 'ornament',
  },
];

const ROOF_BADGE_MAP: Record<string, string> = {
  xieshan: '歇山顶',
  yingshan: '硬山顶',
  juanpeng: '卷棚顶',
  zuanjian: '攒尖顶',
};

const FLORA_SEASON_TAG: Partial<Record<ElementKind, string>> = {
  tree_magnolia: '春 · 玉兰',
  tree_willow: '春夏 · 垂柳',
  lotus_pond: '夏 · 风荷',
  plant_banana: '夏 · 听雨',
  tree_maple: '秋 · 红枫',
  tree_osmanthus: '秋 · 金桂',
  tree_plum: '冬春 · 红梅',
  tree_pine: '四季 · 苍松',
  bamboo_grove: '四季 · 翠竹',
};

function getModuleTag(item: ElementCatalogItem): string {
  if (item.defaultRoofStyle && ROOF_BADGE_MAP[item.defaultRoofStyle]) {
    return ROOF_BADGE_MAP[item.defaultRoofStyle];
  }
  if (item.defaultRockeryType) {
    return item.defaultRockeryType;
  }
  const floraTag = FLORA_SEASON_TAG[item.kind];
  if (floraTag) return floraTag;
  if (item.category === 'bridge') return '水桥渡径';
  if (item.category === 'corridor') return '曲廊连景';
  if (item.category === 'wall') return '粉墙框景';
  return '苏式雅玩';
}

function getCategoryAccent(item: ElementCatalogItem): string {
  switch (item.category) {
    case 'building':
      return '#A9382C';
    case 'corridor':
      return '#8C6245';
    case 'bridge':
      return '#5C7F84';
    case 'wall':
      return '#B88B4A';
    case 'rockery':
      return '#6E787B';
    case 'flora':
      return '#4D6E59';
    case 'ornament':
      return '#7A6855';
    default:
      return '#2E3A42';
  }
}

export interface ElementPaletteProps {
  activeTool: StudioTool;
  onChangeTool: (tool: StudioTool) => void;
  terrainBrush: TerrainCellType;
  onChangeTerrainBrush: (brush: TerrainCellType) => void;
  brushRadius: number;
  onChangeBrushRadius: (radius: number) => void;
  placeKind: ElementKind;
  onSelectPlaceKind: (kind: ElementKind) => void;
  placeRotationDeg: number;
  onRotatePlace: () => void;
  onResetPlaceRotation: () => void;
  gridSnap: boolean;
  onToggleGridSnap: () => void;
  showGrid: boolean;
  onToggleShowGrid: () => void;
  onClose?: () => void;
}

export const ElementPalette: React.FC<ElementPaletteProps> = ({
  activeTool,
  onChangeTool,
  terrainBrush,
  onChangeTerrainBrush,
  brushRadius,
  onChangeBrushRadius,
  placeKind,
  onSelectPlaceKind,
  placeRotationDeg,
  onRotatePlace,
  onResetPlaceRotation,
  gridSnap,
  onToggleGridSnap,
  showGrid,
  onToggleShowGrid,
  onClose,
}) => {
  const [activeGroup, setActiveGroup] = useState<PaletteGroupId>('buildings');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const groupCounts = useMemo(() => {
    const counts: Record<PaletteGroupId, number> = {
      buildings: 0,
      passages: 0,
      rockery: 0,
      flora: 0,
      ornaments: 0,
    };
    for (const item of ELEMENT_CATALOG) {
      for (const grp of PALETTE_GROUPS) {
        if (grp.match(item)) {
          counts[grp.id]++;
          break;
        }
      }
    }
    return counts;
  }, []);

  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return ELEMENT_CATALOG.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q) ||
          item.kind.toLowerCase().includes(q) ||
          getModuleTag(item).toLowerCase().includes(q),
      );
    }
    const groupDef =
      PALETTE_GROUPS.find((g) => g.id === activeGroup) ?? PALETTE_GROUPS[0];
    return ELEMENT_CATALOG.filter(groupDef.match);
  }, [activeGroup, searchQuery]);

  const toolItems: Array<{
    id: StudioTool;
    label: string;
    shortcut: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'select', label: '选取移动', shortcut: '1', icon: MousePointer2 },
    { id: 'paint_terrain', label: '理水筑地', shortcut: '2', icon: Paintbrush },
    { id: 'place_element', label: '营建构件', shortcut: '3', icon: Landmark },
    { id: 'erase', label: '拆除构件', shortcut: '4', icon: Eraser },
  ];

  return (
    <aside className="flex h-full w-72 max-w-[85vw] shrink-0 flex-col border-r border-[#2E3A42]/14 bg-[#FBF9F4]/96 text-[#181F26] backdrop-blur-md">
      {/* Studio Primary Mode Tools */}
      <div className="border-b border-[#2E3A42]/10 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-serif-sc text-xs font-semibold tracking-[0.14em] text-[#2E3A42]">
            营造工具箱
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#6E787B]">快捷键 1–4</span>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-md p-1 text-[#6E787B] hover:bg-[#EFE9DC] hover:text-[#181F26] lg:hidden"
                aria-label="关闭构件库"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {toolItems.map((tool) => {
            const Icon = tool.icon;
            const isActive = activeTool === tool.id;
            const isDanger = tool.id === 'erase';
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onChangeTool(tool.id)}
                className={`group flex items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-all ${
                  isActive
                    ? isDanger
                      ? 'border-[#A9382C] bg-[#A9382C] text-[#F6F2E9] shadow-sm'
                      : 'border-[#181F26] bg-[#181F26] text-[#F6F2E9] shadow-sm'
                    : 'border-[#2E3A42]/14 bg-[#F6F2E9] text-[#2E3A42] hover:border-[#A9382C]/40 hover:bg-[#EFE9DC]'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      isActive
                        ? isDanger
                          ? 'text-[#F6F2E9]'
                          : 'text-[#E5B977]'
                        : 'text-[#6E787B] group-hover:text-[#A9382C]'
                    }`}
                  />
                  <span>{tool.label}</span>
                </span>
                <span
                  className={`rounded px-1 py-0.5 text-[9px] leading-none ${
                    isActive
                      ? 'bg-white/15 text-[#F6F2E9]/90'
                      : 'bg-[#2E3A42]/8 text-[#6E787B]'
                  }`}
                >
                  {tool.shortcut}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Terrain Brush Drawer (Expanded in paint_terrain, compact quick-strip otherwise) */}
      <div className="border-b border-[#2E3A42]/10 bg-[#F6F2E9]/65 px-3 py-2.5">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Waves className="h-3.5 w-3.5 text-[#5C7F84]" />
            <span className="font-serif-sc text-xs font-semibold text-[#181F26]">
              理水筑地笔刷
            </span>
          </div>
          {activeTool === 'paint_terrain' && (
            <div className="flex items-center gap-1">
              {BRUSH_RADIUS_OPTIONS.map((opt) => (
                <button
                  key={opt.radius}
                  type="button"
                  onClick={() => onChangeBrushRadius(opt.radius)}
                  title={`笔刷范围 ${opt.label}（${opt.tag}）`}
                  className={`inline-flex min-h-6 min-w-6 items-center justify-center rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                    brushRadius === opt.radius
                      ? 'bg-[#A9382C] text-[#F6F2E9]'
                      : 'bg-[#EFE9DC] text-[#2E3A42] hover:bg-[#E2D9C6]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {TERRAIN_BRUSHES.map((brush) => {
            const isSelected =
              activeTool === 'paint_terrain' && terrainBrush === brush.type;
            return (
              <button
                key={brush.type}
                type="button"
                onClick={() => {
                  onChangeTerrainBrush(brush.type);
                  onChangeTool('paint_terrain');
                }}
                className={`flex flex-col items-start rounded-lg border px-2 py-1.5 text-left transition-all ${
                  isSelected
                    ? 'border-[#A9382C] bg-[#FBF9F4] ring-1 ring-[#A9382C]/40 shadow-xs'
                    : 'border-[#2E3A42]/12 bg-[#FBF9F4]/80 hover:border-[#2E3A42]/30 hover:bg-[#FBF9F4]'
                }`}
              >
                <div className="mb-1 flex w-full items-center justify-between">
                  <span
                    className="h-3.5 w-6 rounded-sm border border-black/15"
                    style={{
                      backgroundColor: brush.swatch,
                      backgroundImage: brush.pattern,
                    }}
                  />
                  {isSelected && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#A9382C]" />
                  )}
                </div>
                <span className="text-[11px] font-medium leading-tight text-[#181F26]">
                  {brush.label}
                </span>
                {activeTool === 'paint_terrain' && (
                  <span className="mt-0.5 text-[9px] text-[#6E787B]">
                    {brush.hint}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeTool === 'paint_terrain' && (
          <p className="mt-2 text-[10px] leading-relaxed text-[#6E787B]">
            在三维地面按住左键拖曳即可实时理水堆丘，绘制结果自动参与《园冶》营造评析。
          </p>
        )}
      </div>

      {/* F4：花街铺地寓意与知识库锚点（选择「花街铺地」笔刷时展示 7 式） */}
      {terrainBrush === 'paving' && (
        <div className="border-b border-[#2E3A42]/10 bg-[#F6F2E9]/45 px-3 py-2.5">
          <details
            open={activeTool === 'paint_terrain'}
            className="rounded-lg border border-[#B88B4A]/30 bg-[#FBF9F4]"
          >
            <summary className="flex min-h-6 cursor-pointer select-none flex-wrap items-center gap-1.5 rounded-lg px-2 py-1.5 text-[10px] leading-4 hover:bg-[#F6F2E9]">
              <span className="font-serif-sc text-[11px] font-semibold text-[#181F26]">
                花街铺地寓意与出处
              </span>
              <span className="rounded bg-[#B88B4A]/12 px-1 py-px text-[9px] leading-4 text-[#7A5722]">
                {PAVING_PATTERNS.length} 式
              </span>
            </summary>
            <div className="museum-scroll max-h-64 space-y-1.5 overflow-y-auto border-t border-[#B88B4A]/20 p-2">
              {PAVING_PATTERNS.map((p) => {
                const anchors = MOTIF_KB_MAP.paving[p.id] ?? [];
                return (
                  <div
                    key={p.id}
                    className="rounded-md border border-[#2E3A42]/10 bg-white/70 p-2"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-serif-sc text-[11px] font-semibold text-[#181F26]">
                        {p.name}
                      </span>
                      <span className="text-[9px] leading-4 text-[#6E787B]">
                        寓意（本库编述）
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] leading-4 text-[#2E3A42]/90">
                      {p.symbolism}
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
              })}
            </div>
          </details>
        </div>
      )}

      {/* Classical 35-Module Palette */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-[#2E3A42]/10 px-3 pt-2.5 pb-2">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-serif-sc text-xs font-semibold text-[#181F26]">
              苏作构件库
            </span>
            <span className="rounded bg-[#4D6E59]/12 px-1.5 py-0.5 text-[10px] font-medium text-[#375542]">
              全套 {ELEMENT_CATALOG.length} 式
            </span>
          </div>

          {/* Search box */}
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6E787B]" />
            <input
              id="studio-palette-search"
              name="studio-palette-search"
              type="text"
              aria-label="搜索苏作构件库"
              title="搜亭台、月洞门、太湖石、花木"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜亭台、月洞门、太湖石、花木…"
              className="w-full rounded-lg border border-[#2E3A42]/15 bg-[#F6F2E9] py-1.5 pr-7 pl-8 text-xs text-[#181F26] placeholder:text-[#6E787B]/75 focus:border-[#A9382C]/60 focus:bg-[#FBF9F4] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute top-1/2 right-1 inline-flex min-h-6 min-w-6 -translate-y-1/2 items-center justify-center rounded text-[#6E787B] hover:text-[#181F26]"
                aria-label="清空搜索"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* 5 Category Tabs */}
          {!searchQuery && (
            <div className="grid grid-cols-5 gap-1">
              {PALETTE_GROUPS.map((grp) => {
                const Icon = grp.icon;
                const isActive = activeGroup === grp.id;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => setActiveGroup(grp.id)}
                    title={`${grp.label}（${groupCounts[grp.id]}项）`}
                    className={`flex flex-col items-center gap-0.5 rounded-md py-1.5 text-[10px] font-medium transition-all ${
                      isActive
                        ? 'bg-[#181F26] text-[#F6F2E9] shadow-xs'
                        : 'bg-[#EFE9DC]/70 text-[#2E3A42] hover:bg-[#EFE9DC]'
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 ${
                        isActive ? 'text-[#E5B977]' : 'text-[#6E787B]'
                      }`}
                    />
                    <span>{grp.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Scrollable Module Cards */}
        <div className="museum-scroll flex-1 space-y-1.5 overflow-y-auto p-2.5">
          {filteredModules.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#2E3A42]/20 p-6 text-center text-xs text-[#6E787B]">
              未找到匹配的苏作构件
            </div>
          ) : (
            filteredModules.map((item) => {
              const isSelected =
                activeTool === 'place_element' && placeKind === item.kind;
              const accent = getCategoryAccent(item);
              const tag = getModuleTag(item);
              return (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => {
                    onSelectPlaceKind(item.kind);
                    onChangeTool('place_element');
                  }}
                  className={`group flex w-full items-start gap-2.5 rounded-lg border p-2 text-left transition-all ${
                    isSelected
                      ? 'border-[#A9382C] bg-[#A9382C]/7 ring-1 ring-[#A9382C]/30'
                      : 'border-[#2E3A42]/10 bg-[#FBF9F4] hover:border-[#B88B4A]/50 hover:bg-[#F6F2E9]'
                  }`}
                >
                  <div
                    className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border text-[11px] font-serif-sc font-semibold"
                    style={{
                      backgroundColor: isSelected
                        ? '#A9382C'
                        : `${accent}14`,
                      borderColor: isSelected ? '#A9382C' : `${accent}38`,
                      color: isSelected ? '#F6F2E9' : accent,
                    }}
                  >
                    {item.category === 'flora' ? (
                      <Flower2 className="h-4 w-4" />
                    ) : item.category === 'rockery' ? (
                      <Mountain className="h-4 w-4" />
                    ) : (
                      item.name.slice(0, 1)
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate font-serif-sc text-xs font-semibold text-[#181F26]">
                        {item.name}
                      </span>
                      <span className="shrink-0 rounded bg-[#EFE9DC] px-1.5 py-0.5 text-[9px] font-medium text-[#2E3A42]/80">
                        {tag}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[10px] leading-4 text-[#6E787B]">
                      {item.summary}
                    </p>
                  </div>
                </button>
              );
            })
          )}

          {/* F4：当前选中构件（营建构件工具）的寓意与知识库锚点 */}
          {activeTool === 'place_element' &&
            (() => {
              const meta = ELEMENT_CATALOG_BY_KIND[placeKind];
              if (!meta) return null;
              const anchors = ANATOMY_KB_MAP.kinds[placeKind] ?? [];
              return (
                <div className="mt-2 rounded-lg border border-[#B88B4A]/30 bg-[#FBF9F4] p-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-serif-sc text-[11px] font-semibold text-[#181F26]">
                      {meta.name}
                    </span>
                    <span className="text-[9px] leading-4 text-[#6E787B]">
                      构件寓意（本库编述）
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] leading-4 text-[#2E3A42]/90">
                    {meta.summary}
                  </p>
                  {anchors.length > 0 ? (
                    <KbAnchorDisclosure
                      refs={anchors}
                      label="古典依据（原文 / 图式）"
                      className="mt-1.5"
                    />
                  ) : (
                    <p className="mt-1.5 text-[10px] leading-4 text-[#6E787B]">
                      该构件知识库暂无对应原文锚点（寓意与说明为本库编述）
                    </p>
                  )}
                </div>
              );
            })()}
        </div>
      </div>

      {/* Placement Controls Footer */}
      <div className="border-t border-[#2E3A42]/12 bg-[#F6F2E9] p-2.5">
        <div className="mb-2 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[#2E3A42]">
            <Compass className="h-3.5 w-3.5 text-[#B88B4A]" />
            <span>朝向</span>
            <span className="font-mono font-semibold text-[#181F26]">
              {placeRotationDeg}°
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onRotatePlace}
              title="旋转预置构件 +45°（快捷键 R）"
              className="flex min-h-6 items-center gap-1 rounded-md border border-[#2E3A42]/18 bg-[#FBF9F4] px-2 py-1 text-[10px] font-medium text-[#181F26] transition-colors hover:border-[#A9382C]/50 hover:text-[#A9382C]"
            >
              <RotateCw className="h-3 w-3" />
              <span>+45° (R)</span>
            </button>
            {placeRotationDeg !== 0 && (
              <button
                type="button"
                onClick={onResetPlaceRotation}
                className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-md border border-[#2E3A42]/14 bg-[#EFE9DC] px-1.5 py-1 text-[10px] text-[#6E787B] hover:text-[#181F26]"
                title="朝向归零"
              >
                0°
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onToggleGridSnap}
            className={`flex items-center justify-center gap-1.5 rounded-md border py-1.5 text-[11px] font-medium transition-colors ${
              gridSnap
                ? 'border-[#4D6E59]/50 bg-[#4D6E59]/12 text-[#355240]'
                : 'border-[#2E3A42]/14 bg-[#FBF9F4] text-[#6E787B] hover:text-[#181F26]'
            }`}
          >
            <Magnet className="h-3.5 w-3.5" />
            <span>网格吸附</span>
          </button>
          <button
            type="button"
            onClick={onToggleShowGrid}
            className={`flex items-center justify-center gap-1.5 rounded-md border py-1.5 text-[11px] font-medium transition-colors ${
              showGrid
                ? 'border-[#B88B4A]/60 bg-[#B88B4A]/14 text-[#7D5A24]'
                : 'border-[#2E3A42]/14 bg-[#FBF9F4] text-[#6E787B] hover:text-[#181F26]'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            <span>显示网格</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
