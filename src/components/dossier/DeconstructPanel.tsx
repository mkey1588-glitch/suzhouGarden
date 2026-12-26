import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  EyeOff,
  Layers,
  RotateCcw,
  Route,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { ELEMENT_CATALOG_BY_KIND } from '../../engine/elementCatalog';
import { ANATOMY_KB_MAP } from '../../data/kb.views.generated';
import { ARCHITECTURAL_LAYER_META } from '../../store/museumStore';
import type {
  ArchitecturalLayer,
  BuildingDissection,
  DeconstructState,
  GardenBlueprint,
  GardenElement,
} from '../../types/blueprint';
import type { GardenRecord } from '../../types/garden';
import { KbAnchorDisclosure } from './KbRefList';

export interface DeconstructPanelProps {
  garden: GardenRecord;
  blueprint: GardenBlueprint;
  deconstruct: DeconstructState;
  onSetLayerExplosion: (val: number) => void;
  onToggleLayerVisibility: (layer: ArchitecturalLayer) => void;
  onSetLayerOpacity: (layer: ArchitecturalLayer, opacity: number) => void;
  onSelectElement: (elementId: string | null) => void;
  onToggleElementHidden: (elementId: string) => void;
  onShowAllElements: () => void;
  onUpdateBuildingDissection: (patch: Partial<BuildingDissection>) => void;
  onSetShowSightlines: (show: boolean) => void;
  onSetShowTourPath: (show: boolean) => void;
  onResetDeconstruct: () => void;
  onClose?: () => void;
}

const DISSECT_PARTS: Array<{
  key: keyof Pick<BuildingDissection, 'roof' | 'timber' | 'lattice' | 'foundation'>;
  label: string;
  en: string;
  specKey: 'roof' | 'timber' | 'lattice' | 'foundation';
  accent: string;
}> = [
  { key: 'roof', label: '屋顶瓦作', en: 'Roof & Eaves', specKey: 'roof', accent: '#3B464E' },
  { key: 'timber', label: '木构梁架', en: 'Timber Frame', specKey: 'timber', accent: '#8C5438' },
  { key: 'lattice', label: '格扇漏窗', en: 'Lattice & Walls', specKey: 'lattice', accent: '#B88B4A' },
  { key: 'foundation', label: '台基柱础', en: 'Stone Plinth', specKey: 'foundation', accent: '#6E787B' },
];

const IDEAL_YUANYE_RATIOS = [
  { key: 'water' as const, label: '水体理水', ideal: '25%–45%', min: 20, max: 50, color: '#5C7F84' },
  { key: 'architecture' as const, label: '建筑密度', ideal: '15%–28%', min: 12, max: 32, color: '#A9382C' },
  { key: 'greenery' as const, label: '花木绿化', ideal: '30%–50%', min: 25, max: 55, color: '#4D6E59' },
  { key: 'rockery' as const, label: '叠山置石', ideal: '10%–25%', min: 8, max: 28, color: '#B88B4A' },
];

export const DeconstructPanel: React.FC<DeconstructPanelProps> = ({
  garden,
  blueprint,
  deconstruct,
  onSetLayerExplosion,
  onToggleLayerVisibility,
  onSetLayerOpacity,
  onSelectElement,
  onToggleElementHidden,
  onShowAllElements,
  onUpdateBuildingDissection,
  onSetShowSightlines,
  onSetShowTourPath,
  onResetDeconstruct,
  onClose,
}) => {
  const [showElementList, setShowElementList] = useState(false);

  const layerCounts = useMemo(() => {
    const counts: Record<ArchitecturalLayer, number> = {
      terrain: 1,
      rockery: 0,
      walls: 0,
      corridors: 0,
      buildings: 0,
      flora: 0,
    };
    for (const el of blueprint.elements) {
      counts[el.layer] = (counts[el.layer] ?? 0) + 1;
    }
    return counts;
  }, [blueprint.elements]);

  const dissectableBuildings = useMemo(() => {
    const rank: Record<string, number> = {
      building: 0,
      corridor: 1,
      bridge: 2,
      wall: 3,
    };
    return blueprint.elements
      .filter(
        (el) =>
          el.category === 'building' ||
          el.category === 'corridor' ||
          el.category === 'wall' ||
          el.category === 'bridge',
      )
      .sort((a, b) => (rank[a.category] ?? 9) - (rank[b.category] ?? 9));
  }, [blueprint.elements]);

  const selectedElement: GardenElement | null = useMemo(
    () =>
      deconstruct.selectedElementId
        ? blueprint.elements.find((e) => e.id === deconstruct.selectedElementId) ?? null
        : null,
    [blueprint.elements, deconstruct.selectedElementId],
  );

  const selectedCatalogItem = selectedElement
    ? ELEMENT_CATALOG_BY_KIND[selectedElement.kind]
    : null;

  const selectedSpecs =
    selectedElement?.structuralSpec ?? selectedCatalogItem?.structuralSpec ?? null;

  const isSelectedHidden = selectedElement
    ? deconstruct.hiddenElementIds.includes(selectedElement.id)
    : false;

  return (
    <aside className="museum-scroll flex h-full w-full flex-col overflow-y-auto border-l border-[#2E3A42]/16 bg-[#F6F2E9]/96 text-[#181F26] backdrop-blur-md">
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#2E3A42]/12 bg-[#F6F2E9]/95 px-4 py-3 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <span className="seal-stamp h-6 w-6 text-xs">解</span>
          <div>
            <h3 className="font-serif-sc text-sm font-bold text-[#181F26]">
              古建拆解实验室
            </h3>
            <p className="text-[10px] text-[#6E787B]">
              六层立体剖解 · 单栋构造剖析
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onResetDeconstruct}
            className="inline-flex min-h-6 items-center gap-1 rounded-lg border border-[#2E3A42]/16 bg-[#FBF9F4] px-2.5 py-1 text-[11px] font-medium text-[#2E3A42] hover:border-[#A9382C] hover:text-[#A9382C]"
            title="复位所有拆解状态"
          >
            <RotateCcw className="h-3 w-3" />
            复位
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-lg border border-[#2E3A42]/16 bg-[#FBF9F4] p-1 text-[#2E3A42] hover:bg-[#181F26] hover:text-white lg:hidden"
              aria-label="关闭拆解面板"
              title="关闭拆解面板"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="space-y-5 p-4">
        {/* 1. Six-Layer Vertical Explosion */}
        <section className="rounded-xl border border-[#2E3A42]/14 bg-[#FBF9F4] p-3.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="deconstruct-layer-explosion"
              className="flex items-center gap-1.5 font-serif-sc text-xs font-bold text-[#181F26]"
            >
              <Layers className="h-3.5 w-3.5 text-[#A9382C]" />
              六层空间竖向爆裂展开
            </label>
            <span className="rounded bg-[#A9382C]/10 px-2 py-0.5 font-mono text-xs font-semibold text-[#A9382C]">
              {Math.round(deconstruct.layerExplosion * 100)}%
            </span>
          </div>

          <input
            id="deconstruct-layer-explosion"
            name="deconstruct-layer-explosion"
            type="range"
            min={0}
            max={100}
            value={Math.round(deconstruct.layerExplosion * 100)}
            onChange={(e) => onSetLayerExplosion(Number(e.target.value) / 100)}
            className="garden-slider mt-3 w-full"
            aria-label="六层空间竖向爆裂展开程度"
            title="调节六层空间竖向爆裂展开程度"
          />

          <div className="mt-2.5 grid grid-cols-3 gap-1.5">
            {[
              { label: '整合原貌', val: 0 },
              { label: '轻度分层', val: 0.38 },
              { label: '全层悬展', val: 0.85 },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => onSetLayerExplosion(preset.val)}
                className={`inline-flex min-h-6 items-center justify-center rounded-md border px-2 py-1 text-[11px] transition-colors ${
                  Math.abs(deconstruct.layerExplosion - preset.val) < 0.05
                    ? 'border-[#181F26] bg-[#181F26] text-[#F6F2E9]'
                    : 'border-[#2E3A42]/14 bg-[#F6F2E9] text-[#2E3A42] hover:border-[#A9382C]/40'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </section>

        {/* 2. Per-Layer Visibility & Opacity */}
        <section className="rounded-xl border border-[#2E3A42]/14 bg-[#FBF9F4] p-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="font-serif-sc text-xs font-bold text-[#181F26]">
              园林六层营造系统
            </span>
            <span className="text-[10px] text-[#6E787B]">显隐 / 透明度</span>
          </div>

          <div className="space-y-2.5">
            {ARCHITECTURAL_LAYER_META.map((layer) => {
              const visible = deconstruct.visibleLayers[layer.id];
              const opacity = deconstruct.layerOpacity[layer.id] ?? 1;
              return (
                <div
                  key={layer.id}
                  className={`rounded-lg border p-2.5 transition-all ${
                    visible
                      ? 'border-[#2E3A42]/12 bg-[#F6F2E9]/70'
                      : 'border-dashed border-[#2E3A42]/15 bg-[#EFE9DC]/40 opacity-65'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: layer.color }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-serif-sc text-xs font-semibold text-[#181F26]">
                            {layer.label}
                          </span>
                          <span className="text-[10px] text-[#6E787B]">
                            ({layerCounts[layer.id] ?? 0})
                          </span>
                        </div>
                        <div className="truncate text-[10px] text-[#6E787B]">
                          {layer.subtitle}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleLayerVisibility(layer.id)}
                      aria-label={visible ? `隐藏${layer.label}图层` : `显示${layer.label}图层`}
                      aria-pressed={visible}
                      className={`inline-flex min-h-6 min-w-6 items-center justify-center rounded-md p-1.5 transition-colors ${
                        visible
                          ? 'bg-[#181F26] text-[#F6F2E9]'
                          : 'bg-[#2E3A42]/12 text-[#6E787B] hover:text-[#181F26]'
                      }`}
                      title={visible ? `隐藏${layer.label}` : `显示${layer.label}`}
                    >
                      {visible ? (
                        <Eye className="h-3.5 w-3.5" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {/* F3a：层 → 知识库原文 / 图式锚点 */}
                  <KbAnchorDisclosure
                    refs={ANATOMY_KB_MAP.layers[layer.id] ?? []}
                    label="古典依据（原文 / 图式）"
                    className="mt-2"
                  />

                  {visible && (
                    <div className="mt-2 flex items-center gap-2">
                      <label
                        htmlFor={`deconstruct-opacity-${layer.id}`}
                        className="text-[10px] text-[#6E787B]"
                      >
                        透明
                      </label>
                      <input
                        id={`deconstruct-opacity-${layer.id}`}
                        name={`deconstruct-opacity-${layer.id}`}
                        type="range"
                        min={15}
                        max={100}
                        value={Math.round(opacity * 100)}
                        onChange={(e) =>
                          onSetLayerOpacity(layer.id, Number(e.target.value) / 100)
                        }
                        className="garden-slider flex-1"
                        aria-label={`${layer.label}图层透明度`}
                        title={`调节${layer.label}图层透明度`}
                      />
                      <span className="w-8 text-right font-mono text-[10px] text-[#2E3A42]">
                        {Math.round(opacity * 100)}%
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 3. Single-Building Structural Dissection */}
        <section className="rounded-xl border border-[#A9382C]/25 bg-[#FBF9F4] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-serif-sc text-xs font-bold text-[#181F26]">
              <Wrench className="h-3.5 w-3.5 text-[#A9382C]" />
              单体建筑构造解剖
            </span>
            {selectedElement && (
              <button
                type="button"
                onClick={() => onSelectElement(null)}
                className="inline-flex min-h-6 items-center px-1 text-[10px] text-[#6E787B] hover:text-[#A9382C]"
              >
                取消选中
              </button>
            )}
          </div>

          <p className="mt-1 text-[11px] text-[#6E787B]">
            点击三维场景中任意厅堂/亭榭/长廊，或于下方点选，即可拆解其四大苏作构件：
          </p>

          {/* Building Quick Picker */}
          <div className="mt-2.5">
            <select
              id="deconstruct-building-select"
              name="deconstruct-building-select"
              aria-label="选择园内构筑进行单体解剖"
              title="选择园内构筑进行单体解剖"
              value={deconstruct.selectedElementId ?? ''}
              onChange={(e) => onSelectElement(e.target.value || null)}
              className="w-full rounded-lg border border-[#2E3A42]/18 bg-[#F6F2E9] px-2.5 py-2 text-xs text-[#181F26] outline-none focus:border-[#A9382C]"
            >
              <option value="">— 选择园内构筑进行单体解剖 ({dissectableBuildings.length}) —</option>
              {dissectableBuildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.plaqueText ? `${b.name}（匾：${b.plaqueText}）` : b.name}
                </option>
              ))}
            </select>
          </div>

          {selectedElement ? (
            <div className="mt-3 space-y-3 border-t border-[#2E3A42]/10 pt-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-serif-sc text-sm font-bold text-[#181F26]">
                    {selectedElement.name}
                  </div>
                  <div className="text-[11px] text-[#6E787B]">
                    {selectedCatalogItem?.name ?? selectedElement.kind}
                    {selectedElement.plaqueText
                      ? ` · 匾额「${selectedElement.plaqueText}」`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleElementHidden(selectedElement.id)}
                  className={`inline-flex min-h-6 items-center justify-center rounded-md border px-2 py-1 text-[11px] font-medium ${
                    isSelectedHidden
                      ? 'border-[#4D6E59] bg-[#4D6E59] text-white'
                      : 'border-[#A9382C]/35 bg-[#A9382C]/8 text-[#A9382C] hover:bg-[#A9382C] hover:text-white'
                  }`}
                >
                  {isSelectedHidden ? '恢复构件' : '临时拆除'}
                </button>
              </div>

              {/* F3a：形制（ElementKind）→ 知识库原文 / 图式锚点（未映射形制如石舫不显示） */}
              <KbAnchorDisclosure
                refs={ANATOMY_KB_MAP.kinds[selectedElement.kind] ?? []}
                label={`古典依据 · ${selectedCatalogItem?.name ?? selectedElement.kind}`}
                defaultOpen
              />

              {/* Single-Building Explode Slider */}
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <label
                    htmlFor="deconstruct-building-explode"
                    className="text-[#2E3A42]"
                  >
                    单体构件拉升分解
                  </label>
                  <span className="font-mono font-semibold text-[#A9382C]">
                    {Math.round(deconstruct.buildingDissection.explode * 100)}%
                  </span>
                </div>
                <input
                  id="deconstruct-building-explode"
                  name="deconstruct-building-explode"
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(deconstruct.buildingDissection.explode * 100)}
                  onChange={(e) =>
                    onUpdateBuildingDissection({
                      explode: Number(e.target.value) / 100,
                    })
                  }
                  className="garden-slider mt-1.5 w-full"
                  aria-label="单体建筑构件拉升分解程度"
                  title="调节单体建筑构件拉升分解程度"
                />
              </div>

              {/* 4 Structural Assemblies Toggle + Suzhou Carpentry Specs */}
              <div className="space-y-2">
                {DISSECT_PARTS.map((part) => {
                  const enabled = deconstruct.buildingDissection[part.key];
                  const specText = selectedSpecs?.[part.specKey];
                  return (
                    <div
                      key={part.key}
                      className={`rounded-lg border p-2.5 transition-all ${
                        enabled
                          ? 'border-[#2E3A42]/14 bg-[#F6F2E9]/85'
                          : 'border-dashed border-[#2E3A42]/15 bg-[#EFE9DC]/40 opacity-60'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-xs"
                            style={{ backgroundColor: part.accent }}
                          />
                          <span className="font-serif-sc text-xs font-semibold text-[#181F26]">
                            {part.label}
                          </span>
                          <span className="text-[10px] text-[#6E787B]">
                            {part.en}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateBuildingDissection({ [part.key]: !enabled })
                          }
                          className={`inline-flex min-h-6 items-center justify-center rounded px-2 py-0.5 text-[10px] font-medium ${
                            enabled
                              ? 'bg-[#181F26] text-[#F6F2E9]'
                              : 'bg-[#2E3A42]/15 text-[#2E3A42]'
                          }`}
                        >
                          {enabled ? '显示中' : '已拆离'}
                        </button>
                      </div>
                      {specText && (
                        <p className="mt-1.5 text-[11px] leading-5 text-[#2E3A42]/85">
                          {specText}
                        </p>
                      )}
                      {/* F3a：四大构件 → 知识库原文 / 图式锚点 */}
                      <KbAnchorDisclosure
                        refs={ANATOMY_KB_MAP.parts[part.key] ?? []}
                        label="相关原文（原文 / 图式）"
                        className="mt-1.5"
                      />
                    </div>
                  );
                })}
              </div>

              {selectedElement.architecturalNote && (
                <div className="rounded-lg border border-[#B88B4A]/35 bg-[#FBF9F4] p-2.5 text-[11px] leading-5 text-[#6E5225]">
                  <Sparkles className="mr-1 inline h-3 w-3 text-[#B88B4A]" />
                  {selectedElement.architecturalNote}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-3 rounded-lg border border-dashed border-[#2E3A42]/18 bg-[#F6F2E9]/50 p-3 text-center text-[11px] text-[#6E787B]">
              尚未选中构筑。直接在左侧三维模型中点选任一亭台楼阁即可拆解屋顶、木构、格扇与台基。
            </div>
          )}
        </section>

        {/* 4. Sightlines & Tour Path 3D Analysis */}
        <section className="rounded-xl border border-[#2E3A42]/14 bg-[#FBF9F4] p-3.5">
          <div className="mb-2.5 font-serif-sc text-xs font-bold text-[#181F26]">
            空间视线与游线透视
          </div>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => onSetShowSightlines(!deconstruct.showSightlines)}
              className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                deconstruct.showSightlines
                  ? 'border-[#B88B4A] bg-[#B88B4A]/12 text-[#181F26]'
                  : 'border-[#2E3A42]/14 bg-[#F6F2E9] text-[#2E3A42]'
              }`}
            >
              <span className="flex items-center gap-2 font-medium">
                <Compass className="h-3.5 w-3.5 text-[#B88B4A]" />
                框景 / 对景 / 借景视线轴
              </span>
              <span className="text-[10px]">
                {deconstruct.showSightlines
                  ? `已开启 (${blueprint.sightlines.length}条)`
                  : '关闭'}
              </span>
            </button>

            {deconstruct.showSightlines && blueprint.sightlines.length > 0 && (
              <div className="space-y-1.5 rounded-lg bg-[#F6F2E9]/80 p-2.5">
                {blueprint.sightlines.map((sl) => (
                  <div key={sl.id} className="text-[11px] leading-5">
                    <span className="mr-1.5 rounded bg-[#A9382C]/12 px-1.5 py-0.5 font-medium text-[#A9382C]">
                      {sl.technique}
                    </span>
                    <span className="font-medium text-[#181F26]">{sl.label}</span>
                    <span className="ml-1 text-[#6E787B]">— {sl.description}</span>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => onSetShowTourPath(!deconstruct.showTourPath)}
              className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                deconstruct.showTourPath
                  ? 'border-[#4D6E59] bg-[#4D6E59]/12 text-[#181F26]'
                  : 'border-[#2E3A42]/14 bg-[#F6F2E9] text-[#2E3A42]'
              }`}
            >
              <span className="flex items-center gap-2 font-medium">
                <Route className="h-3.5 w-3.5 text-[#4D6E59]" />
                古典游园动线脉络
              </span>
              <span className="text-[10px]">
                {deconstruct.showTourPath ? '已开启' : '关闭'}
              </span>
            </button>
          </div>
        </section>

        {/* 5. Dismantle / Restore Individual Elements */}
        <section className="rounded-xl border border-[#2E3A42]/14 bg-[#FBF9F4] p-3.5">
          <button
            type="button"
            onClick={() => setShowElementList((v) => !v)}
            className="flex min-h-6 w-full items-center justify-between text-left"
          >
            <div className="flex items-center gap-2">
              <span className="font-serif-sc text-xs font-bold text-[#181F26]">
                逐件拆除与恢复清单
              </span>
              <span className="rounded-full bg-[#EFE9DC] px-2 py-0.5 text-[10px] text-[#2E3A42]">
                共 {blueprint.elements.length} 件
              </span>
              {deconstruct.hiddenElementIds.length > 0 && (
                <span className="rounded-full bg-[#A9382C]/12 px-2 py-0.5 text-[10px] font-medium text-[#A9382C]">
                  已拆 {deconstruct.hiddenElementIds.length}
                </span>
              )}
            </div>
            {showElementList ? (
              <ChevronUp className="h-4 w-4 text-[#6E787B]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#6E787B]" />
            )}
          </button>

          {deconstruct.hiddenElementIds.length > 0 && (
            <button
              type="button"
              onClick={onShowAllElements}
              className="mt-2.5 w-full rounded-lg border border-[#4D6E59]/35 bg-[#4D6E59]/10 py-1.5 text-[11px] font-medium text-[#355542] hover:bg-[#4D6E59] hover:text-white"
            >
              一键恢复全部已拆构件 ({deconstruct.hiddenElementIds.length})
            </button>
          )}

          {showElementList && (
            <div className="museum-scroll mt-2.5 max-h-52 space-y-1 overflow-y-auto pr-1">
              {blueprint.elements.map((el) => {
                const hidden = deconstruct.hiddenElementIds.includes(el.id);
                const selected = deconstruct.selectedElementId === el.id;
                return (
                  <div
                    key={el.id}
                    className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px] ${
                      selected
                        ? 'bg-[#A9382C]/12 text-[#181F26]'
                        : 'bg-[#F6F2E9]/70 text-[#2E3A42]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectElement(el.id)}
                      className={`min-h-6 min-w-0 flex-1 truncate text-left ${
                        hidden ? 'line-through opacity-50' : 'font-medium'
                      }`}
                    >
                      {el.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleElementHidden(el.id)}
                      className="inline-flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded px-1.5 py-0.5 text-[10px] hover:bg-[#181F26] hover:text-white"
                    >
                      {hidden ? '恢复' : '拆除'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 6. Live Spatial Proportion vs 《园冶》 Ideal */}
        <section className="rounded-xl border border-[#2E3A42]/14 bg-[#FBF9F4] p-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="font-serif-sc text-xs font-bold text-[#181F26]">
              空间占比对照《园冶》法度
            </span>
            <span className="text-[10px] text-[#6E787B]">
              {garden.spatialArchetype}
            </span>
          </div>
          <div className="space-y-2.5">
            {IDEAL_YUANYE_RATIOS.map((row) => {
              const val = garden.ratios[row.key];
              const inIdeal = val >= row.min && val <= row.max;
              return (
                <div key={row.key} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#181F26]">
                      {row.label}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-[#6E787B]">
                        古法 {row.ideal}
                      </span>
                      <span
                        className={`font-mono font-semibold ${
                          inIdeal ? 'text-[#355542]' : 'text-[#B86A35]'
                        }`}
                      >
                        {val}%
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#2E3A42]/10">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, val)}%`,
                        backgroundColor: row.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
};
