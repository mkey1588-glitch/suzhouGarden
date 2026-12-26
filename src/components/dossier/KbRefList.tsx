// src/components/dossier/KbRefList.tsx
// F3a / F4：知识库锚点列表（消费 src/data/kb.views.generated.ts 的 ANATOMY_KB_MAP / MOTIF_KB_MAP 等）
// 口径：
// - relation='direct'：原典直述或编者图式编目与所选构件/纹样直接对应
// - relation='related'：相关但非专述 —— 必须在 UI 标「相关」，并展示 note（含原文的批评/保留）
// - YYF 层为《园冶》图式编目（编者整理），非原典文字，标注「图式编目（编者）」
// - 原文取 KB_VIEW_TEXTS（库内录入原样，繁体）；缺失时明确提示未内嵌，不编造

import React from 'react';
import { BookOpen } from 'lucide-react';
import { KB_ENTRY_TITLES, KB_QUOTE_TEXT } from '../../data/kb.generated';
import { KB_VIEW_ENTRY_TITLES, KB_VIEW_TEXTS } from '../../data/kb.views.generated';
import { kbLayerOf, type KbAnchorRef, type KbLayer } from '../../types/kb';

const LAYER_LABEL: Partial<Record<KbLayer, string>> = {
  YYC: '《园冶》篇',
  YY: '《园冶》原文',
  YYF: '图式编目（编者）',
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

export const kbAnchorLayerLabel = (id: string): string =>
  LAYER_LABEL[kbLayerOf(id)] || '知识库条目';

/** YYF = 《园冶》图式（编者编目条目，非原典文字） */
export const isFigureEntry = (id: string): boolean => kbLayerOf(id) === 'YYF';

export function kbAnchorTitle(id: string): string {
  const t = KB_VIEW_ENTRY_TITLES[id] || KB_ENTRY_TITLES[id] || id;
  return t.includes(id)
    ? t.replace(id, '').replace(/[・\s]+$/, '').trim() || id
    : t;
}

export const kbAnchorText = (id: string): string =>
  KB_VIEW_TEXTS[id] || KB_QUOTE_TEXT[id] || '';

export interface KbRefListProps {
  refs: KbAnchorRef[];
  compact?: boolean;
  className?: string;
}

/** 锚点列表：每条可展开看 note 与 KB 原文；related 项常显「相关」徽标与说明 */
export const KbRefList: React.FC<KbRefListProps> = ({
  refs,
  compact = true,
  className = '',
}) => {
  if (!refs.length) return null;
  return (
    <ul className={`space-y-1 ${className}`}>
      {refs.map((ref) => {
        const text = kbAnchorText(ref.id);
        const fig = isFigureEntry(ref.id);
        const related = ref.relation === 'related';
        return (
          <li key={ref.id}>
            <details className="group rounded-md border border-[#B88B4A]/25 bg-white/65 open:bg-[#FBF9F4]">
              <summary className="flex min-h-6 cursor-pointer select-none flex-wrap items-center gap-1 rounded-md px-1.5 py-1 text-[10px] leading-4 hover:bg-[#F6F2E9]">
                <span className="shrink-0 rounded border border-[#B88B4A]/45 bg-[#B88B4A]/12 px-1 py-px text-[9px] font-medium leading-4 text-[#7A5722]">
                  {kbAnchorLayerLabel(ref.id)}
                </span>
                {related && (
                  <span className="shrink-0 rounded border border-[#2E3A42]/25 bg-[#2E3A42]/8 px-1 py-px text-[9px] font-medium leading-4 text-[#2E3A42]">
                    相关
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate font-serif-sc text-[11px] font-semibold text-[#181F26]">
                  {kbAnchorTitle(ref.id)}
                </span>
                <span className="shrink-0 font-mono text-[9px] text-[#6E787B]">{ref.id}</span>
              </summary>
              <div className="space-y-1 border-t border-[#B88B4A]/20 px-2 py-1.5">
                {ref.note && (
                  <p
                    className={`leading-4 text-[#2E3A42] ${
                      compact ? 'text-[10px]' : 'text-[11px]'
                    }`}
                  >
                    {ref.note}
                  </p>
                )}
                {text ? (
                  <>
                    <p className="whitespace-pre-wrap font-serif-sc text-[11px] leading-5 text-[#181F26]">
                      {text}
                    </p>
                    <p className="text-[9px] leading-3.5 text-[#6E787B]">
                      {fig
                        ? '《园冶》图式编目（编者整理条目，非原典文字）；库内录入原样'
                        : 'KB 原文（库内录入原样，繁体；未作校勘转写）'}
                    </p>
                  </>
                ) : (
                  <p className="text-[10px] leading-4 text-[#6E787B]">
                    该条目已收入知识库，本页未内嵌全文。
                  </p>
                )}
              </div>
            </details>
            {related && ref.note && (
              <p className="px-1.5 pt-0.5 text-[9px] leading-3.5 text-[#6E787B]">
                相关说明：{ref.note}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export interface KbAnchorDisclosureProps {
  refs: KbAnchorRef[];
  label?: string;
  compact?: boolean;
  defaultOpen?: boolean;
  className?: string;
}

/** 可折叠锚点入口：摘要行显示条数 / 图式数 / 相关数，展开即 KbRefList；无锚点返回 null */
export const KbAnchorDisclosure: React.FC<KbAnchorDisclosureProps> = ({
  refs,
  label = '典籍原文锚点',
  compact = true,
  defaultOpen = false,
  className = '',
}) => {
  if (!refs.length) return null;
  const figCount = refs.filter((r) => isFigureEntry(r.id)).length;
  const relatedCount = refs.filter((r) => r.relation === 'related').length;
  return (
    <details
      open={defaultOpen}
      className={`rounded-lg border border-[#B88B4A]/30 bg-[#FBF9F4] ${className}`}
    >
      <summary className="flex min-h-6 cursor-pointer select-none flex-wrap items-center gap-1.5 rounded-lg px-2 py-1.5 text-[10px] leading-4 hover:bg-[#F6F2E9]">
        <BookOpen className="h-3 w-3 shrink-0 text-[#A9382C]" />
        <span className="font-medium text-[#181F26]">{label}</span>
        <span className="rounded bg-[#B88B4A]/12 px-1 py-px text-[9px] leading-4 text-[#7A5722]">
          {refs.length} 条
        </span>
        {figCount > 0 && (
          <span className="rounded bg-[#2E3A42]/8 px-1 py-px text-[9px] leading-4 text-[#2E3A42]">
            含图式 {figCount}
          </span>
        )}
        {relatedCount > 0 && (
          <span className="rounded border border-[#2E3A42]/20 px-1 py-px text-[9px] leading-4 text-[#2E3A42]">
            相关 {relatedCount}
          </span>
        )}
      </summary>
      <div className="border-t border-[#B88B4A]/20 p-1.5">
        <KbRefList refs={refs} compact={compact} />
      </div>
    </details>
  );
};
