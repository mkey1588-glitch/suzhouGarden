// src/components/dossier/KnowledgeCitation.tsx
// F2：知识库「古典依据」展示层（消费 GARDEN_KB_LINKS / LANDMARK_KB_LINKS / KB_QUOTE_TEXT）
// - 数据全部来自 src/data/kb.generated.ts（AUTO-GENERATED，勿手改）
// - 原典原文（original 层）：与本园名/别名经繁简归一后逐字匹配到原文；可展开看 KB 原文
// - 编目关联/编述层：编者标注（《园冶》实例对照、《园道》garden_refs）与今译/图式/术语/总论，明确标注「非原文直述」

import React from 'react';
import { BookOpen, ScrollText } from 'lucide-react';
import {
  GARDEN_KB_LINKS,
  KB_ENTRY_TITLES,
  KB_META,
  KB_QUOTE_TEXT,
  LANDMARK_KB_LINKS,
} from '../../data/kb.generated';
import { kbLayerOf, type KbLayer } from '../../types/kb';

const LAYER_LABEL: Partial<Record<KbLayer, string>> = {
  YYC: '《园冶》篇',
  YY: '《园冶》原文',
  YYF: '《园冶》图式',
  YYG: '《园冶》术语',
  YD: '《园道》',
  CNG: '园林总论',
  CWZ: '《长物志》',
  XQOJ: '《闲情偶寄》',
  YLSP: '《云林石谱》',
  GR: '历代园记',
  LYCH: '《履园丛话》',
  FSLJ: '《浮生六记》',
  PS: '《瓶史》',
  PH: '《瓶花谱》',
};

const layerLabel = (id: string): string => LAYER_LABEL[kbLayerOf(id)] || '知识库条目';

const entryTitle = (id: string): string => {
  const t = KB_ENTRY_TITLES[id] || id;
  return t.includes(id) ? t.replace(id, '').replace(/[・\s]+$/, '').trim() || id : t;
};

const byLayerCount = (ids: string[]): Array<[KbLayer, number]> => {
  const m = new Map<KbLayer, number>();
  for (const id of ids) {
    const l = kbLayerOf(id);
    m.set(l, (m.get(l) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

const layerSummary = (ids: string[]): string =>
  byLayerCount(ids)
    .map(([l, n]) => `${LAYER_LABEL[l] || '知识库条目'} ${n}`)
    .join(' · ');

const EntryChip: React.FC<{ id: string; className?: string }> = ({ id, className = '' }) => (
  <span
    className={`inline-flex max-w-full min-w-0 items-center gap-1 rounded border border-[#2E3A42]/15 bg-white/70 px-1.5 py-px text-[10px] leading-4 text-[#2E3A42] ${className}`}
    title={`${id} · ${KB_ENTRY_TITLES[id] || id}`}
  >
    <span className="font-mono text-[10px] text-[#6E787B]">{id}</span>
    <span className="truncate font-sans text-[10px] text-[#2E3A42]">{entryTitle(id)}</span>
  </span>
);

interface OriginalRef {
  id: string;
  term: string | null;
}

/** 原典原文直述条目（正名 + 别名字面命中，original 层）：每条可展开阅读 KB 原文 */
export const OriginalCitationList: React.FC<{ refs: OriginalRef[]; compact?: boolean }> = ({
  refs,
  compact = false,
}) => (
  <div className="space-y-1.5">
    {refs.map(({ id, term }) => {
      const text = KB_QUOTE_TEXT[id];
      const title = entryTitle(id);
      return (
        <details
          key={`${id}-${term || ''}`}
          className="group rounded-lg border border-[#B88B4A]/30 bg-[#FBF9F4] open:bg-white/70"
        >
          <summary className="flex min-h-6 cursor-pointer select-none flex-wrap items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] leading-5 hover:bg-[#F6F2E9]">
            <span className="shrink-0 rounded border border-[#B88B4A]/45 bg-[#B88B4A]/12 px-1.5 py-px text-[10px] font-medium leading-4 text-[#7A5722]">
              {layerLabel(id)}
            </span>
            <span className="min-w-0 flex-1 truncate font-serif-sc text-xs font-semibold text-[#181F26]">
              {title}
            </span>
            {term && (
              <span className="shrink-0 rounded bg-[#4D6E59]/12 px-1.5 py-px text-[10px] leading-4 text-[#355542]">
                别名「{term}」
              </span>
            )}
            <span className="shrink-0 font-mono text-[10px] text-[#6E787B]">{id}</span>
          </summary>
          <div className="border-t border-[#B88B4A]/20 px-3 py-2">
            {text ? (
              <>
                <p
                  className={`whitespace-pre-wrap font-serif-sc leading-6 text-[#181F26] ${
                    compact ? 'text-xs' : 'text-[13px]'
                  }`}
                >
                  {text}
                </p>
                <p className="mt-1.5 text-[10px] leading-4 text-[#6E787B]">
                  KB 原文（库内录入原样，繁体；未作校勘转写）
                </p>
              </>
            ) : (
              <p className="text-[11px] leading-5 text-[#6E787B]">
                该条目已收入知识库（原文见 knowledge/kb 语料），本页未内嵌全文。
              </p>
            )}
          </div>
        </details>
      );
    })}
  </div>
);

/** 景点级古典出处（仅 original 层；供官方景点清单标注与说明） */
export function getLandmarkOriginalRefs(gardenId: string, landmarkName: string): string[] {
  return LANDMARK_KB_LINKS[`${gardenId}:${landmarkName}`]?.original ?? [];
}

export const LandmarkCitationNote: React.FC<{
  gardenId: string;
  landmarks: Array<{ name: string }>;
}> = ({ gardenId, landmarks }) => {
  const rows = landmarks
    .map((lm) => ({ name: lm.name, ids: getLandmarkOriginalRefs(gardenId, lm.name) }))
    .filter((r) => r.ids.length > 0);
  if (!rows.length) return null;
  return (
    <div className="rounded-lg border border-[#B88B4A]/35 bg-[#FBF9F4] px-2.5 py-2">
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
        <BookOpen className="h-3.5 w-3.5 text-[#A9382C]" />
        <span className="text-[11px] font-medium text-[#181F26]">古典出处（知识库原典原文）</span>
        <span className="rounded bg-[#A9382C]/10 px-1.5 py-px font-mono text-[10px] leading-4 text-[#7A342B]">
          {KB_META.kbVersion}
        </span>
      </div>
      <div className="space-y-1.5">
        {rows.map((r) => (
          <div key={r.name} className="space-y-1">
            {r.ids.map((id) => {
              const text = KB_QUOTE_TEXT[id];
              return (
                <details key={`${r.name}-${id}`} className="rounded-md border border-[#B88B4A]/25 bg-white/70">
                  <summary className="flex min-h-6 cursor-pointer select-none flex-wrap items-center gap-1.5 px-2 py-1 text-[11px] leading-5">
                    <span className="rounded bg-[#A9382C]/10 px-1.5 py-px text-[10px] font-medium leading-4 text-[#7A342B]">
                      景点 · {r.name}
                    </span>
                    <span className="font-serif-sc text-xs font-semibold text-[#181F26]">
                      {entryTitle(id)}
                    </span>
                    <span className="font-mono text-[10px] text-[#6E787B]">{id}</span>
                  </summary>
                  {text && (
                    <div className="border-t border-[#B88B4A]/20 px-2.5 py-2">
                      <p className="whitespace-pre-wrap font-serif-sc text-xs leading-6 text-[#181F26]">
                        {text}
                      </p>
                      <p className="mt-1 text-[10px] leading-4 text-[#6E787B]">
                        KB 原文（库内录入原样，繁体）；经繁简归一后与本景点正名逐字匹配
                      </p>
                    </div>
                  )}
                </details>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};

/** F3c：园林卡片徽标计数（与 GardenKnowledgeBasis 同口径：正名 + 别名，按条目 id 去重） */
export interface GardenKbCounts {
  /** 原典原文述及（original 层）去重条目数 */
  original: number;
  /** 编目关联（编者标注）去重条目数 */
  curated: number;
  /** 编述层提及（editorial 层）去重条目数 */
  editorial: number;
  /** 三层去重合并后的总条目数 */
  total: number;
  kbVersion: string;
}

export function getGardenKbCounts(gardenName: string): GardenKbCounts | null {
  const links = GARDEN_KB_LINKS[gardenName];
  if (!links) return null;
  const original = new Set([
    ...links.literal.original,
    ...links.alias.flatMap((a) => a.original),
  ]);
  const editorial = new Set([
    ...links.literal.editorial,
    ...links.alias.flatMap((a) => a.editorial),
  ]);
  const curated = new Set(links.curated);
  const total = new Set<string>([...original, ...editorial, ...curated]);
  return {
    original: original.size,
    curated: curated.size,
    editorial: editorial.size,
    total: total.size,
    kbVersion: KB_META.kbVersion,
  };
}

/** F3c：园林卡片「古典依据 N 条」徽标（仅知识库有记录且 N>0 时渲染；点击无动作，悬停见细分） */
export const GardenKbBadge: React.FC<{ gardenName: string; className?: string }> = ({
  gardenName,
  className = '',
}) => {
  const counts = getGardenKbCounts(gardenName);
  if (!counts || counts.total === 0) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border border-[#B88B4A]/35 bg-[#FBF9F4] px-1.5 py-0.5 text-[10px] leading-4 text-[#7A5722] ${className}`}
      title={`知识库关联（去重合计 ${counts.total} 条）：原典原文述及 ${counts.original} 条 · 编目关联 ${counts.curated} 条 · 编述层提及 ${counts.editorial} 条（KB ${counts.kbVersion}）。原典原文经繁简归一后与园名/别名逐字匹配；编目关联与编述层为编者标注或今译，非原典直述。`}
    >
      <BookOpen className="h-2.5 w-2.5" />
      古典依据 {counts.total} 条
    </span>
  );
};

/** 档案 · 古典依据卡片：仅对 GARDEN_KB_LINKS 有记录的园林渲染（无记录返回 null） */
export const GardenKnowledgeBasis: React.FC<{
  gardenName: string;
  compact?: boolean;
  className?: string;
}> = ({ gardenName, compact = false, className = '' }) => {
  const links = GARDEN_KB_LINKS[gardenName];
  if (!links) return null;

  const aliasOriginal = links.alias.filter((a) => a.original.length > 0);
  // 正名与别名字面命中可能指向同一条目：按条目 id 去重（保留首次出现的「别名」标注）
  const originalRefs: OriginalRef[] = [];
  const seenOriginal = new Set<string>();
  for (const ref of [
    ...links.literal.original.map((id) => ({ id, term: null as string | null })),
    ...aliasOriginal.flatMap((a) => a.original.map((id) => ({ id, term: a.term as string | null }))),
  ]) {
    if (seenOriginal.has(ref.id)) continue;
    seenOriginal.add(ref.id);
    originalRefs.push(ref);
  }
  const aliasEditorial = links.alias.flatMap((a) => a.editorial);
  const editorialAll = [...new Set([...links.literal.editorial, ...aliasEditorial])];
  const curated = [...new Set(links.curated)];
  const editorialCount = editorialAll.length;
  const curatedPreview = curated.slice(0, 24);
  const editorialPreview = editorialAll.slice(0, 16);

  return (
    <section
      aria-label="古典依据（园林知识库）"
      className={`xuan-card lattice-frame overflow-hidden rounded-2xl p-4 sm:p-5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E3A42]/10 pb-3">
        <div className="flex items-center gap-2">
          <span className="seal-stamp px-2 py-0.5 text-[11px]">古典依据</span>
          <h3 className="font-serif-sc text-base font-bold text-[#181F26]">
            古典依据 · 园林知识库
          </h3>
        </div>
        <span className="rounded-full border border-[#B88B4A]/35 bg-[#B88B4A]/10 px-2.5 py-0.5 font-mono text-[10px] text-[#7A5620]">
          KB {KB_META.kbVersion}
        </span>
      </div>

      <div className={`${compact ? 'mt-2.5 space-y-2' : 'mt-3 space-y-2.5'} text-xs leading-5 text-[#2E3A42]`}>
        {originalRefs.length > 0 ? (
          <div>
            <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6E787B]">
              <ScrollText className="h-3.5 w-3.5 text-[#A9382C]" />
              <span className="font-medium text-[#181F26]">原典原文述及本园</span>
              <span className="rounded bg-[#A9382C]/10 px-1.5 py-px text-[10px] leading-4 text-[#7A342B]">
                {originalRefs.length} 条 · 可展开读原文
              </span>
            </div>
            <OriginalCitationList refs={originalRefs} compact={compact} />
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-[#2E3A42]/20 bg-[#F6F2E9]/70 px-2.5 py-2 text-[11px] leading-5 text-[#4B565E]">
            知识库当前已入库典籍中<strong className="font-medium text-[#181F26]">暂无原典原文直接述及本园</strong>
            ；以下为编者编目关联与编述层提及。
          </p>
        )}

        <details className="rounded-lg border border-[#2E3A42]/12 bg-white/60 open:bg-white/80">
          <summary className="flex min-h-6 cursor-pointer select-none flex-wrap items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] leading-5 hover:bg-[#F6F2E9]">
            <span className="font-medium text-[#181F26]">知识库关联明细</span>
            <span className="rounded border border-[#2E3A42]/15 bg-[#F6F2E9] px-1.5 py-px text-[10px] leading-4 text-[#2E3A42]">
              编目关联 {curated.length} 条
            </span>
            <span className="rounded border border-[#2E3A42]/15 bg-[#F6F2E9] px-1.5 py-px text-[10px] leading-4 text-[#2E3A42]">
              编述层提及 {editorialCount} 条
            </span>
          </summary>
          <div className="space-y-3 border-t border-[#2E3A42]/10 px-2.5 py-2.5">
            {curated.length > 0 && (
              <div>
                <div className="mb-1 text-[11px] leading-5 text-[#4B565E]">
                  <span className="font-medium text-[#181F26]">编目关联</span>（编者依《园冶》各章「实例」与《园道》garden_refs 建立；非原文直述本园）
                  <span className="ml-1 text-[10px] text-[#6E787B]">{layerSummary(curated)}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {curatedPreview.map((id) => (
                    <EntryChip key={id} id={id} />
                  ))}
                  {curated.length > curatedPreview.length && (
                    <span className="px-1 py-px text-[10px] text-[#6E787B]">
                      … 共 {curated.length} 条（全部条目可用知识库 CLI 检索）
                    </span>
                  )}
                </div>
              </div>
            )}
            {editorialCount > 0 && (
              <div>
                <div className="mb-1 text-[11px] leading-5 text-[#4B565E]">
                  <span className="font-medium text-[#181F26]">编述层提及</span>（今译、图式描述、术语、总论、《园道》等编者编述文本）
                  <span className="ml-1 text-[10px] text-[#6E787B]">{layerSummary(editorialAll)}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {editorialPreview.map((id) => (
                    <EntryChip key={id} id={id} />
                  ))}
                  {editorialCount > editorialPreview.length && (
                    <span className="px-1 py-px text-[10px] text-[#6E787B]">
                      … 共 {editorialCount} 条
                    </span>
                  )}
                </div>
              </div>
            )}
            {curated.length === 0 && editorialCount === 0 && (
              <p className="text-[11px] leading-5 text-[#6E787B]">仅原典原文述及条目。</p>
            )}
          </div>
        </details>

        <p className="text-[10px] leading-4 text-[#6E787B]">
          口径：原典原文 = 已入库公有领域典籍原文（繁体照录）经繁简归一后与本园名/别名逐字匹配；编目关联与编述层为编者标注或今译，
          不构成原典直述。核验与数据源见 knowledge/kb（审计 {KB_META.deterministic ? '确定性构建' : '构建'}）。
        </p>
      </div>
    </section>
  );
};
