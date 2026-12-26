// src/components/compendium/CitationQuote.tsx
// F1：compendium 引文双轨渲染（KB-P0-A / F0 消费端）
// - 数据：src/data/kb.generated.ts（COMPENDIUM_CITATIONS / KB_ENTRY_TITLES / KB_QUOTE_TEXT），勿手改生成物
// - 有登记（47 条）：按 citations.json 状态渲染，verbatim/partial/adapted 分段显示原文轨+编号徽标；
//   editorial/unresolved 用中性/警示外观，不冒充「古典原文」。
// - 无登记（未来新增条目）：回退为原来的纯字符串展示。

import React from 'react';
import {
  COMPENDIUM_CITATIONS,
  KB_ENTRY_TITLES,
  KB_QUOTE_TEXT,
} from '../../data/kb.generated';
import {
  KB_QUOTE_STATUS_LABEL,
  KB_SEGMENT_STATUS_LABEL,
  type KbCitation,
  type KbQuoteStatus,
  type KbSegmentStatus,
} from '../../types/kb';

export interface CitationQuoteProps {
  /** compendium 条目的 id（如 typo-hall-main / botany-banana） */
  itemId: string;
  /** compendium 原字段字符串（用于回退与编者释义正文） */
  raw: string;
  /** 外层附加类（间距等，如 mt-2） */
  className?: string;
  /** 无 citation 登记时的回退样式（保持各卡片原外观） */
  fallbackClassName?: string;
}

const DEFAULT_FALLBACK =
  'border-l-2 border-[#B88B4A] pl-2.5 font-serif-sc text-xs italic leading-6 text-[#6E5225]';

/** 只有 verbatim/partial/adapted 采用「古典引用」外观；editorial/unresolved 用中性或警示外观 */
const FRAME_BY_STATUS: Record<KbQuoteStatus, string> = {
  verbatim: 'border-l-2 border-[#A9382C] bg-[#FBF9F4]',
  partial: 'border-l-2 border-[#B88B4A] bg-[#FBF9F4]',
  adapted: 'border-l-2 border-[#B88B4A] bg-[#FBF9F4]',
  editorial: 'border-l-2 border-[#6E787B]/50 bg-[#F6F2E9]/70',
  unresolved: 'border-l-2 border-dashed border-[#A9382C]/70 bg-[#FBF2EE]',
};

const STATUS_PILL: Record<KbQuoteStatus, string> = {
  verbatim: 'border-[#A9382C]/35 bg-[#A9382C]/10 text-[#7A342B]',
  partial: 'border-[#B88B4A]/45 bg-[#B88B4A]/12 text-[#7A5722]',
  adapted: 'border-[#B88B4A]/45 bg-[#B88B4A]/12 text-[#7A5722]',
  editorial: 'border-[#2E3A42]/20 bg-[#2E3A42]/5 text-[#4B565E]',
  unresolved: 'border-[#A9382C]/45 bg-[#A9382C]/12 text-[#A9382C]',
};

const SEG_PILL: Record<KbSegmentStatus, string> = {
  verbatim: 'border-[#A9382C]/30 bg-[#A9382C]/8 text-[#7A342B]',
  adapted: 'border-[#B88B4A]/40 bg-[#B88B4A]/10 text-[#7A5722]',
  editorial: 'border-[#2E3A42]/18 bg-[#2E3A42]/5 text-[#4B565E]',
  unresolved: 'border-[#A9382C]/40 bg-[#A9382C]/10 text-[#A9382C]',
};

const VERIFIED_STATUSES: ReadonlyArray<KbQuoteStatus> = ['verbatim', 'partial', 'adapted'];

const EntryRef: React.FC<{ id: string }> = ({ id }) => {
  const title = KB_ENTRY_TITLES[id];
  return (
    <span
      className="inline-flex min-w-0 flex-wrap items-center gap-1 rounded border border-[#2E3A42]/15 bg-white/70 px-1.5 py-px font-mono text-[10px] leading-4 text-[#2E3A42]"
      title={title || id}
    >
      <span>{id}</span>
      {title && (
        <span className="font-sans text-[10px] leading-4 text-[#6E787B]">{title}</span>
      )}
    </span>
  );
};

const CitationHeader: React.FC<{ citation: KbCitation }> = ({ citation }) => {
  const verified = VERIFIED_STATUSES.includes(citation.status);
  return (
    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
      <span className="rounded border border-[#2E3A42]/20 bg-white/70 px-1.5 py-px font-mono text-[10px] leading-4 text-[#6E787B]">
        {citation.id}
      </span>
      <span
        className={`rounded border px-1.5 py-px text-[10px] font-medium leading-4 ${STATUS_PILL[citation.status]}`}
      >
        {KB_QUOTE_STATUS_LABEL[citation.status]}
      </span>
      {verified && citation.attributionClaim && (
        <span className="text-[10px] leading-4 text-[#6E787B]">
          原署名：{citation.attributionClaim}
        </span>
      )}
    </div>
  );
};

/** 原文轨：逐段标注 [原文]/[改写]/[编者语]/[待核]，verbatim 与 adapted 段挂 KB 条目编号徽标 */
const VerifiedBody: React.FC<{ citation: KbCitation }> = ({ citation }) => (
  <div className="space-y-1.5">
    {citation.segments.map((seg, i) => {
      const classical = seg.status === 'verbatim' || seg.status === 'adapted';
      return (
        <div key={i} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span
            className={`shrink-0 rounded border px-1 py-px text-[10px] leading-4 ${SEG_PILL[seg.status]}`}
          >
            {KB_SEGMENT_STATUS_LABEL[seg.status]}
          </span>
          <span
            className={
              classical
                ? 'font-serif-sc text-xs italic leading-5 text-[#2E3A42]'
                : 'text-xs leading-5 text-[#4B565E]'
            }
          >
            {seg.text}
          </span>
          {seg.entryIds.map((id) => (
            <EntryRef key={id} id={id} />
          ))}
        </div>
      );
    })}
  </div>
);

/** 编者层轨：整段按原字符串展示（非斜体、非古典引用外观），不做伪原文分段 */
const EditorialBody: React.FC<{ raw: string }> = ({ raw }) => (
  <p className="text-xs leading-5 text-[#2E3A42]">{raw}</p>
);

const KbDetails: React.FC<{ citation: KbCitation }> = ({ citation }) => {
  const ids = citation.entryIds.filter((id) => KB_QUOTE_TEXT[id]);
  return (
    <details className="mt-1.5">
      <summary className="cursor-pointer select-none text-[10px] leading-4 text-[#6E787B] hover:text-[#A9382C]">
        核验说明{ids.length ? `与 KB 原文（${ids.length} 条）` : ''}
      </summary>
      <div className="mt-1.5 space-y-1.5 rounded-lg border border-[#2E3A42]/10 bg-white/60 p-2 text-[11px] leading-5 text-[#2E3A42]">
        <p>{citation.note}</p>
        {ids.map((id) => (
          <div key={id} className="border-t border-[#2E3A42]/10 pt-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <EntryRef id={id} />
              <span className="text-[10px] text-[#6E787B]">
                KB 原文（库内录入原样，未统一繁简）
              </span>
            </div>
            <p className="mt-1 whitespace-pre-wrap font-serif-sc text-xs leading-5 text-[#181F26]">
              {KB_QUOTE_TEXT[id]}
            </p>
          </div>
        ))}
      </div>
    </details>
  );
};

export const CitationQuote: React.FC<CitationQuoteProps> = ({
  itemId,
  raw,
  className = '',
  fallbackClassName,
}) => {
  const citation = COMPENDIUM_CITATIONS[itemId];
  if (!citation) {
    return (
      <blockquote className={`${fallbackClassName || DEFAULT_FALLBACK} ${className}`}>
        {raw}
      </blockquote>
    );
  }
  const verified = VERIFIED_STATUSES.includes(citation.status);
  return (
    <blockquote className={`${FRAME_BY_STATUS[citation.status]} px-2.5 py-2 ${className}`}>
      <CitationHeader citation={citation} />
      {verified ? <VerifiedBody citation={citation} /> : <EditorialBody raw={raw} />}
      {citation.status === 'unresolved' && (
        <p className="mt-1.5 rounded-md border border-[#A9382C]/25 bg-white/70 px-2 py-1 text-[11px] leading-5 text-[#7A342B]">
          ⚠ 出处待核：原署名所称典籍在本库已入库版本中未检得对应原文，此处按编者转述展示，不作为古典原文引用。
        </p>
      )}
      <KbDetails citation={citation} />
    </blockquote>
  );
};
