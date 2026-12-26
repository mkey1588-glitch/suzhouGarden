// src/types/kb.ts — 知识库导出层（src/data/kb.generated.ts）的类型契约
// 生成器：knowledge/kb/tools/export.mjs（数据源：knowledge/kb 的 corpus/index/citations/aliases）
// 说明：本文件只定义类型与纯函数，不含任何数据；数据全部来自 kb.generated.ts（勿手改）。

export type KbQuoteStatus = 'verbatim' | 'partial' | 'adapted' | 'editorial' | 'unresolved';
export type KbSegmentStatus = 'verbatim' | 'adapted' | 'editorial' | 'unresolved';
export type KbTier = 'original' | 'editorial';
export type KbLayer =
  | 'YY' | 'YYC' | 'YYF' | 'YYG' | 'YD' | 'CNG' | 'BK' | 'OR'
  | 'CWZ' | 'XQOJ' | 'YLSP' | 'GR'
  | 'LYCH' | 'FSLJ' | 'PS' | 'PH'
  | 'UNKNOWN';

/** 单条引用（entryId + 层 + 原文/编述层级） */
export interface KbRef {
  entryId: string;
  layer: KbLayer;
  tier: KbTier;
  /** 该引用由哪个园名/别名命中（仅别名命中时有） */
  term?: string;
}

/** 引文分段：verbatim=逐字原文；adapted=改写；editorial=编者语；unresolved=出处待核 */
export interface KbCitationSegment {
  status: KbSegmentStatus;
  text: string;
  entryIds: string[];
}

/** compendium 一条引文型字段的核验登记（对应 knowledge/kb/citations.json 的一条 CIT 记录） */
export interface KbCitation {
  id: string;                       // CIT-001
  status: KbQuoteStatus;
  entryIds: string[];               // = citations.kb_refs（锚定的 KB 条目）
  attributionClaim: string | null;  // 原署名（botany 条目为 null）
  note: string;                     // 核验说明 / 出处勘正
  segments: KbCitationSegment[];
}

/** 按层级拆分的 KB 条目引用：original = 原典原文层（YY 原文、典籍原文）；editorial = 编述层（今译/图式描述/园道/总论） */
export interface KbLinkBucket {
  original: string[];
  editorial: string[];
}

export interface KbGardenAliasLink extends KbLinkBucket {
  term: string;
}

export interface KbGardenLinks {
  gardenId: string;
  /** 编者编目关联（《园冶》实例对照表段落 + 《园道》garden_refs），均为编者层 */
  curated: string[];
  /** 正名字面提及 */
  literal: KbLinkBucket;
  /** 别名（历史名/别称）字面提及 */
  alias: KbGardenAliasLink[];
}

/** key = `${gardenId}:${landmarkName}` */
export type KbLandmarkLinks = Record<string, KbLinkBucket>;

export interface KbMeta {
  kbVersion: string;
  schemaVersion: string;
  generatedBy: string;
  deterministic: boolean;
  counts: {
    paragraphs: number;
    classicEntries: number;
    yuandaoSections: number;
    generalEntries: number;
    figures: number;
    citations: number;
    gardens: number;
    gardenLinks: number;
    landmarkLinks: number;
    entryTitles: number;
    quoteTexts: number;
  };
}

/* ===== M3 视图层契约（src/data/kb.views.generated.ts）===== */

/** direct = 原典/图式与该构件或纹样直接对应；related = 相关而非专述（UI 必须标「相关」并展示 note） */
export type KbRelation = 'direct' | 'related';

export interface KbAnchorRef {
  id: string;
  relation: KbRelation;
  note: string;
}

/** 拆解映射：层（terrain…flora）/ 构件（roof/timber/lattice/foundation）/ 形制（ElementKind）→ KB 锚点 */
export interface KbAnatomyMap {
  layers: Record<string, KbAnchorRef[]>;
  parts: Record<string, KbAnchorRef[]>;
  kinds: Record<string, KbAnchorRef[]>;
}

/** 纹样与铺地映射：id 同 compendium 的 LATTICE_MOTIFS / PAVING_PATTERNS */
export interface KbMotifMap {
  lattice: Record<string, KbAnchorRef[]>;
  paving: Record<string, KbAnchorRef[]>;
}

/** 工坊《园冶》评语卡条目（entryId 指向 kb 条目；note 为所引原文句） */
export interface KbStudioQuote {
  entryId: string;
  note: string;
}

/** 机位 poeticQuote → KB 出处（仅可核命中；key 为机位 poeticQuote 原文） */
export interface KbPoeticQuoteSource {
  entryId: string;
  note?: string;
}

export interface KbViewsMeta {
  kbVersion: string;
  schemaVersion: string;
  generatedBy: string;
  deterministic: boolean;
  counts: {
    entryTitles: number;
    texts: number;
    anatomyLayers: number;
    anatomyParts: number;
    anatomyKinds: number;
    motifLattice: number;
    motifPaving: number;
    studioQuotes: number;
    poeticQuoteSources: number;
  };
}

const KB_LAYER_PREFIXES: ReadonlyArray<[string, KbLayer]> = [
  ['YYF-', 'YYF'], ['YYG-', 'YYG'], ['YYC-', 'YYC'], ['YY-', 'YY'],
  ['YD-', 'YD'], ['CNG-', 'CNG'], ['CWZ-', 'CWZ'], ['XQOJ-', 'XQOJ'], ['YLSP-', 'YLSP'],
  ['GR-', 'GR'],
  ['LYCH-', 'LYCH'], ['FSLJ-', 'FSLJ'], ['PS-', 'PS'], ['PH-', 'PH'],
  ['BK-', 'BK'], ['OR-', 'OR'],
];

export function kbLayerOf(entryId: string): KbLayer {
  for (const [prefix, layer] of KB_LAYER_PREFIXES) {
    if (entryId.startsWith(prefix)) return layer;
  }
  return 'UNKNOWN';
}

/** 状态标签（中性措辞；权威判定见 citations.json / citations.report.md） */
export const KB_QUOTE_STATUS_LABEL: Record<KbQuoteStatus, string> = {
  verbatim: '原文可核',
  partial: '原文＋编者语',
  adapted: '据原文改写',
  editorial: '编者释义',
  unresolved: '出处待核',
};

export const KB_SEGMENT_STATUS_LABEL: Record<KbSegmentStatus, string> = {
  verbatim: '原文',
  adapted: '改写',
  editorial: '编者语',
  unresolved: '待核',
};
