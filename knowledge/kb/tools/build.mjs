#!/usr/bin/env node
// knowledge/kb/tools/build.mjs — 从 knowledge/sources 与 reading-list 生成机器可读语料、交叉索引、检索索引与 manifest
// 用法：node knowledge/kb/tools/build.mjs [--quiet]
// 特性：零依赖、确定性（同输入两次构建产物逐字节相同；键名递归排序；不含时间戳）

import fs from 'node:fs';
import path from 'node:path';
import {
  KB_DIR, KNOWLEDGE_DIR, REPO_ROOT, SOURCES_DIR, CORPUS_DIR, INDEX_DIR, GENERATED_DIR,
  KB_VERSION, SCHEMA_VERSION,
  readText, readJson, stableStringify, writeJson, writeJsonl, sha256, sha256File, rel,
  walkFiles, countCjk, charLen, tradToSimp, normalizeGardenToken, tokenize,
  parseYuanyeChapter, YUANYE_CHAPTER_FILES, extractRegistryGardens, parseReadingList,
  buildLiteralRecords, buildLiteralIndex, COMPENDIUM_ARRAY_LABELS as CIT_ARRAY_LABELS,
} from './lib.mjs';

const QUIET = process.argv.includes('--quiet');
const log = (...a) => { if (!QUIET) console.log(...a); };
const warnings = [];
const tally = (arr, fn) => arr.reduce((acc, x) => { const k = fn(x); acc[k] = (acc[k] || 0) + 1; return acc; }, {});

// ────────────────────────── 1. 《园冶》15 篇 / 170 段 ──────────────────────────

const yuanyeDir = path.join(SOURCES_DIR, 'yuanye');
const chapters = [];
const paragraphs = [];
for (const [file, no] of YUANYE_CHAPTER_FILES) {
  const mdPath = path.join(yuanyeDir, file);
  if (!fs.existsSync(mdPath)) { warnings.push(`缺文件 sources/yuanye/${file}`); continue; }
  const { chapter, paragraphs: paras } = parseYuanyeChapter(mdPath, no);
  warnings.push(...chapter.warnings);
  const chId = `YYC-${String(no).padStart(2, '0')}`;
  chapter.id = chId;
  chapter.work = 'yuanye';
  chapter.paragraphs = paras.map((p) => p.id);
  chapter.para_count = paras.length;
  chapter.original_hanzi = countCjk(paras.map((p) => p.original).join(''));
  chapter.original_chars = paras.reduce((s, p) => s + charLen(p.original), 0);
  chapter.copyright = 'public-domain';
  delete chapter.warnings;
  chapters.push(chapter);
  for (const p of paras) {
    paragraphs.push({
      id: p.id,
      work: 'yuanye',
      chapter_id: chId,
      chapter_slug: path.basename(file, '.md').replace(/^\d+-/, ''),
      chapter: chapter.title,
      volume: chapter.volume,
      chapter_order: p.chapter_no,
      order: Number(p.id.slice(6)),
      subhead: p.subhead,
      original: p.original,
      original_clean: p.original_clean,
      editorial_notes: p.editorial_notes,
      vernacular: p.vernacular,
      vernacular_subhead: p.vernacular_subhead,
      collation: p.collation,
      copyright: 'public-domain',
      verification: 'A',
    });
  }
}

// 完整性：段号篇内连续、唯一
const seenPara = new Set();
for (const p of paragraphs) {
  if (seenPara.has(p.id)) warnings.push(`重复段号 ${p.id}`);
  seenPara.add(p.id);
  if (!p.vernacular) warnings.push(`${p.id} 缺白话释义`);
}

// ────────────────────────── 2. 术语 / 图式 ──────────────────────────

const glossaryRaw = readJson(path.join(yuanyeDir, 'glossary.json'));
const glossary = glossaryRaw.terms.map((t, i) => ({
  id: `YYG-${String(i + 1).padStart(3, '0')}`,
  work: 'yuanye',
  term: t.term,
  simplified: t.simplified,
  pinyin: t.pinyin,
  category: t.category,
  paragraphs: t.paragraphs || [],
  definition: t.definition,
  copyright: 'original-definition-with-public-domain-refs',
  verification: 'B',
}));

const catalogRaw = readJson(path.join(yuanyeDir, 'figures', 'catalog.json'));
const figures = catalogRaw.figures.map((f) => ({
  id: f.id,
  work: 'yuanye',
  volume: f.volume,
  chapter: f.chapter,
  chapter_slug: f.chapter_slug,
  series_title: f.series_title,
  original_caption: f.original_caption,
  full_title: f.full_title,
  original_notes: f.original_notes,
  category: f.category,
  description: f.description,
  local_image: f.local_image ? `sources/yuanye/figures/${f.local_image}` : null,
  license_status: f.license_status,
  image_downloaded: f.image_downloaded,
  source: {
    repository: f.source?.repository,
    edition: f.source?.edition,
    call_number: f.source?.call_number,
    item_url: f.source?.item_url,
    viewer_url: f.source?.viewer_url,
  },
  copyright: 'public-domain-scan',
  verification: 'A',
}));

// 篇 → 图式（chapter_slug 映射）
const slugToChapterId = {};
for (const c of chapters) {
  const slug = c.source_file.split('/').pop().replace(/^\d+-/, '').replace(/\.md$/, '');
  slugToChapterId[slug] = c.id;
}
const chapterFigures = {};
for (const f of figures) {
  const cid = slugToChapterId[f.chapter_slug];
  if (!cid) { warnings.push(`图式 ${f.id} 未匹配到篇（slug=${f.chapter_slug}）`); continue; }
  (chapterFigures[cid] ||= []).push(f.id);
}

// ────────────────────────── 3. 《园道》逐节条目 ──────────────────────────

const yuandaoSectionsPath = path.join(SOURCES_DIR, 'yuandao', 'sections.json');
let yuandaoSections = [];
if (fs.existsSync(yuandaoSectionsPath)) {
  const raw = readJson(yuandaoSectionsPath);
  yuandaoSections = raw.sections.map((s) => ({
    id: s.id,
    work: 'yuandao',
    edition: s.edition || 'yuandao-2012',
    part: s.part,           // front | chapter | back | edition-2025
    chapter_no: s.chapter_no,
    chapter: s.chapter,
    section_no: s.section_no,
    title: s.title,
    title_variants: s.title_variants || [],
    topic: s.topic,
    points: s.points || [], // [{text, source, level}]
    garden_refs: s.garden_refs || [],
    yuanye_refs: s.yuanye_refs || [],
    figure_refs: s.figure_refs || [],
    glossary_refs: s.glossary_refs || [],
    module_refs: s.module_refs || [],
    compendium_refs: s.compendium_refs || [],
    coverage: s.coverage,     // "public-source" | "outline-only" | "edition-note"
    verification: {
      outline: s.outline_verification || 'verified-public-toc',
      content: 'not-verified-against-book',
    },
    sources: s.sources || [],
    notes: s.notes || '',
    copyright_status: 'original-summary-not-book-text',
  }));
} else {
  warnings.push('缺 sources/yuandao/sections.json');
}

// ────────────────────────── 4. 中国园林总论条目 ──────────────────────────

const generalPath = path.join(SOURCES_DIR, 'general', 'entries.json');
let generalEntries = [];
if (fs.existsSync(generalPath)) {
  generalEntries = readJson(generalPath).entries.map((e) => ({
    id: e.id,
    work: 'general',
    domain: e.domain,
    title: e.title,
    statement: e.statement,
    detail: e.detail,
    verification: e.verification, // "verified" | "framework"
    sources: e.sources || [],
    yuanye_refs: e.yuanye_refs || [],
    glossary_refs: e.glossary_refs || [],
    module_refs: e.module_refs || [],
    copyright_status: 'original-compilation',
  }));
} else {
  warnings.push('缺 sources/general/entries.json');
}

// ────────────────────────── 4b. 开放典籍层（sources/open/classics.json） ──────────────────────────

const classicsPath = path.join(SOURCES_DIR, 'open', 'classics.json');
const sourcesRaw = readJson(path.join(KB_DIR, 'sources.json'));
const sourceIdSet = new Set(sourcesRaw.sources.map((x) => x.id));
const classicWorks = [];
const classicEntries = [];
const classicEntryIds = new Set();
if (fs.existsSync(classicsPath)) {
  const raw = readJson(classicsPath);
  for (const w of raw.works || []) {
    for (const sid of w.source_ids || []) {
      if (!sourceIdSet.has(sid)) warnings.push(`典籍 ${w.id} 引用不存在的来源 ${sid}`);
    }
    if (w.copyright !== 'public-domain') warnings.push(`典籍 ${w.id} 版权状态不是 public-domain（${w.copyright}）`);
    const pageSlugs = new Set((w.pages || []).map((pg) => pg.slug));
    classicWorks.push({
      id: w.id,
      work: 'classics',
      namespace: w.namespace,
      record_type: 'classic.work',
      title: w.title,
      author: w.author,
      author_name: w.author_name || null,
      times: w.times || null,
      language: w.language || 'zh',
      script: w.script || 'Hani',
      source_kind: w.source_kind || 'wikisource',
      edition: w.edition,
      genre: w.genre || null,
      source_ids: w.source_ids || [],
      copyright: w.copyright,
      license: w.license,
      verification: w.verification,
      description: w.description,
      scope_note: w.scope_note || null,
      quality_note: w.quality_note || null,
      quality_flag: w.quality_flag || null,
      notes: w.notes || [],
      divisions: w.divisions || [],
      pages: (w.pages || []).map((pg) => (w.source_kind === 'global' ? {
        slug: pg.slug, title: pg.title, site: pg.site, url: pg.url, card_url: pg.card_url ?? null,
        edition: pg.edition, language: pg.language, script: pg.script, retrieved: pg.retrieved,
        file: pg.file, sha256: pg.sha256, snapshot_bytes: pg.snapshot_bytes,
        snapshot_chars: pg.snapshot_chars, snapshot_lines: pg.snapshot_lines, license: pg.license,
      } : {
        slug: pg.slug, title: pg.title, pageid: pg.pageid, revid: pg.revid,
        timestamp: pg.timestamp, url: pg.url, oldid_url: pg.oldid_url, sha256: pg.sha256,
      })),
      entry_count: w.entry_count,
      hanzi_count: w.hanzi_count,
      char_count: w.char_count,
      ...(w.skchar ? { skchar: w.skchar } : {}),
      ...(w.gaiji ? { gaiji: w.gaiji } : {}),
    });
    let count = 0;
    for (const e of w.entries || []) {
      if (classicEntryIds.has(e.id)) warnings.push(`重复典籍条目 ID ${e.id}`);
      classicEntryIds.add(e.id);
      if (!pageSlugs.has(e.source_slug)) warnings.push(`典籍条目 ${e.id} 的 source_slug ${e.source_slug} 不在作品 pages 中`);
      count++;
      classicEntries.push({
        id: e.id,
        work: w.id,
        work_title: w.title,
        namespace: w.namespace,
        record_type: 'classic.entry',
        seq: e.seq,
        division_no: e.division_no ?? null,
        division: e.division ?? null,
        division_topic: e.division_topic ?? null,
        part: e.part ?? null,
        chapter: e.chapter ?? null,
        heading: e.heading ?? null,
        heading_source: e.heading_source ?? null,
        kind: e.kind || 'section',
        paragraphs: e.paragraphs || [],
        hanzi_count: e.hanzi_count,
        char_count: e.char_count,
        source_slug: e.source_slug,
        ...(e.attribution ? { attribution: e.attribution } : {}),
        ...(e.skchar_variants ? { skchar_variants: e.skchar_variants } : {}),
        ...(e.skchar_placeholders ? { skchar_placeholders: e.skchar_placeholders } : {}),
        ...(e.pua_placeholders ? { pua_placeholders: e.pua_placeholders } : {}),
        ...(e.gaiji_placeholders ? { gaiji_placeholders: e.gaiji_placeholders } : {}),
        ...(e.gaiji_resolved ? { gaiji_resolved: e.gaiji_resolved } : {}),
        copyright: 'public-domain',
        verification: w.verification || 'A',
      });
    }
    if (count !== w.entry_count) warnings.push(`典籍 ${w.id} entry_count ${w.entry_count} ≠ 实际条目 ${count}`);
  }
} else {
  warnings.push('缺 sources/open/classics.json');
}

// ────────────────────────── 4c. 开放资源登记（kb/open-sources.json） ──────────────────────────

const openRegistryPath = path.join(KB_DIR, 'open-sources.json');
const openResources = [];
if (fs.existsSync(openRegistryPath)) {
  for (const r of readJson(openRegistryPath).resources || []) {
    openResources.push({
      id: r.id,
      work: 'open-registry',
      record_type: 'open.resource',
      category: r.category,
      title: r.title,
      organization: r.organization || null,
      url: r.url,
      license: r.license,
      license_class: r.license_class,
      status: r.status,
      evidence: r.evidence,
      kb_refs: r.kb_refs || {},
      ...(r.repo_meta ? { repo_meta: r.repo_meta } : {}),
      ...(r.collation_record ? { collation_record: r.collation_record } : {}),
      notes: r.notes || '',
    });
  }
} else {
  warnings.push('缺 kb/open-sources.json');
}

// ────────────────────────── 4d. 引文核验登记 / 园名别名表（phase3 M1） ──────────────────────────

const citationsPath = path.join(KB_DIR, 'citations.json');
const aliasesPath = path.join(KB_DIR, 'garden-aliases.json');
const trad2simpPath = path.join(KB_DIR, 'data', 'trad2simp.tsv');
let citationsDoc = null;
let citations = [];
if (fs.existsSync(citationsPath)) {
  citationsDoc = readJson(citationsPath);
  citations = citationsDoc.citations || [];
} else {
  warnings.push('缺 kb/citations.json');
}
let aliasDoc = null;
if (fs.existsSync(aliasesPath)) {
  aliasDoc = readJson(aliasesPath);
} else {
  warnings.push('缺 kb/garden-aliases.json');
}
if (!fs.existsSync(trad2simpPath)) warnings.push('缺 kb/data/trad2simp.tsv（繁简归一表）');
const citationIdsSeen = new Set();
for (const c of citations) {
  if (citationIdsSeen.has(c.id)) warnings.push(`citations 重复 ID ${c.id}`);
  citationIdsSeen.add(c.id);
  for (const seg of c.segments || []) {
    if (!['verbatim', 'adapted', 'editorial', 'unresolved'].includes(seg.status)) warnings.push(`${c.id} segment 状态非法：${seg.status}`);
  }
}
const citationsByStatus = tally(citations, (c) => c.status);
const citationsByArray = tally(citations, (c) => c.target?.array || 'unknown');
const citationSegmentStatus = tally(citations.flatMap((c) => c.segments || []), (s) => s.status);

// ────────────────────────── 4e. M3 人工维护输入（对账 / 对校 / 图像 / 映射 / 机位出处） ──────────────────────────

const backlogProgressPath = path.join(KB_DIR, 'backlog-progress.json');
const collationsPath = path.join(KB_DIR, 'collations.json');
const collationsReviewPath = path.join(KB_DIR, 'collations-review.json');
const imageSourcesPath = path.join(KB_DIR, 'image-sources.json');
const anatomyMapPath = path.join(KB_DIR, 'anatomy-map.json');
const designMotifsPath = path.join(KB_DIR, 'design-motifs.json');
const poeticQuoteSourcesPath = path.join(KB_DIR, 'poetic-quote-sources.json');
const backlogProgressDoc = fs.existsSync(backlogProgressPath) ? readJson(backlogProgressPath) : null;
const collationsDoc = fs.existsSync(collationsPath) ? readJson(collationsPath) : null;
const collationsReviewDoc = fs.existsSync(collationsReviewPath) ? readJson(collationsReviewPath) : null;
const imageSourcesDoc = fs.existsSync(imageSourcesPath) ? readJson(imageSourcesPath) : null;
const anatomyMapDoc = fs.existsSync(anatomyMapPath) ? readJson(anatomyMapPath) : null;
const designMotifsDoc = fs.existsSync(designMotifsPath) ? readJson(designMotifsPath) : null;
const poeticQuoteSourcesDoc = fs.existsSync(poeticQuoteSourcesPath) ? readJson(poeticQuoteSourcesPath) : null;
for (const [p, doc, name] of [
  [backlogProgressPath, backlogProgressDoc, 'backlog-progress.json'],
  [collationsPath, collationsDoc, 'collations.json'],
  [collationsReviewPath, collationsReviewDoc, 'collations-review.json'],
  [imageSourcesPath, imageSourcesDoc, 'image-sources.json'],
  [anatomyMapPath, anatomyMapDoc, 'anatomy-map.json'],
  [designMotifsPath, designMotifsDoc, 'design-motifs.json'],
  [poeticQuoteSourcesPath, poeticQuoteSourcesDoc, 'poetic-quote-sources.json'],
]) {
  if (!doc) warnings.push(`缺 kb/${name}`);
}
const collationIdMap = new Map((collationsDoc?.collations || []).map((c) => [c.id, c]));
const openResourceIds = new Set(openResources.map((r) => r.id));
for (const r of openResources) {
  if (!r.collation_record) continue;
  const c = collationIdMap.get(r.collation_record);
  if (!c) warnings.push(`开放资源 ${r.id} collation_record ${r.collation_record} 不存在于 collations.json`);
  else if (c.or_id !== r.id) warnings.push(`开放资源 ${r.id} collation_record ${r.collation_record} 的 or_id=${c.or_id} 不符`);
}
// 供 build 校验 KB 条目锚点 id 的全集（原文段 / 图式 / 开放典籍条目）
const kbAnchorIdSet = new Set([...seenPara, ...figures.map((f) => f.id), ...classicEntryIds]);

// ────────────────────────── 5. 拓展书目（reading-list → backlog） ──────────────────────────

const MODULE_NAME_MAP = [
  ['百科图志', 'museum'],
  ['三维营造', 'immersion'],
  ['建筑拆解', 'anatomy'],
  ['造园工坊', 'workshop'],
  ['营造百科图谱', 'compendium'],
  ['图志', 'dossier'],
];
function mapModules(raw) {
  const out = [];
  for (const [zh, code] of MODULE_NAME_MAP) {
    if (raw && raw.includes(zh) && !out.includes(code)) out.push(code);
  }
  return out;
}
const rl = parseReadingList(path.join(KNOWLEDGE_DIR, 'reading-list.md'));
const backlog = [];
for (const e of rl) {
  if (!e.grade) continue; // 仅收带 [S]/[A]/[B] 分级的书目条目
  const f = e.fields;
  const copyrightRaw = f.copyright_raw || '';
  const hasPublicDomain = /公有领域/.test(copyrightRaw);
  const hasCopyrighted = /受版权保护/.test(copyrightRaw);
  backlog.push({
    id: `BK-${String(backlog.length + 1).padStart(3, '0')}`,
    work: 'backlog',
    section: e.section,
    grade: e.grade,
    title: e.title_raw,
    author: f.author || null,
    edition: f.edition || null,
    date: f.date || null,
    value: f.value || null,
    modules_text: f.modules_raw || null,
    module_refs: mapModules(f.modules_raw || ''),
    copyright_raw: copyrightRaw,
    copyright_flags: { public_domain: hasPublicDomain, copyrighted: hasCopyrighted },
    open_sources: e.open_sources,
    status: 'backlog',
  });
}

// 5b. 入库状态对账（backlog-progress.json）：仅回写 status / ingested_* / collation_refs，不改书目原始字段
const backlogById = new Map(backlog.map((b) => [b.id, b]));
const backlogProgressUsed = new Set();
if (backlogProgressDoc) {
  const covValues = backlogProgressDoc.coverage_values || {};
  for (const e of backlogProgressDoc.entries || []) {
    const b = backlogById.get(e.bk);
    if (!b) { warnings.push(`backlog-progress 引用不存在的书目 ${e.bk}`); continue; }
    if (backlogProgressUsed.has(e.bk)) { warnings.push(`backlog-progress 重复条目 ${e.bk}`); continue; }
    backlogProgressUsed.add(e.bk);
    if (e.status !== 'ingested') { warnings.push(`backlog-progress ${e.bk} status 非 ingested（${e.status}）`); continue; }
    if (!(e.coverage in covValues)) warnings.push(`backlog-progress ${e.bk} coverage 非法：${e.coverage}`);
    for (const wid of e.works || []) {
      if (!classicWorks.some((w) => w.id === wid)) warnings.push(`backlog-progress ${e.bk} 引用不存在作品 ${wid}`);
    }
    for (const ref of e.collation_refs || []) {
      if (!openResourceIds.has(ref)) warnings.push(`backlog-progress ${e.bk} collation_refs 引用不存在开放资源 ${ref}`);
    }
    b.status = 'ingested';
    b.ingested_works = e.works || [];
    b.ingested_coverage = e.coverage;
    b.ingested_note = e.note || '';
    if ((e.collation_refs || []).length) b.collation_refs = e.collation_refs;
  }
}
const backlogByStatus = tally(backlog, (b) => b.status);
const backlogIngested = backlog.filter((b) => b.status === 'ingested').length;

// 5c. M3 输入轻校验（仅告警；完整不变量在 audit.mjs）
const checkAnchorRefs = (label, refs) => {
  if (!Array.isArray(refs) || !refs.length) { warnings.push(`${label} 空锚点列表`); return; }
  for (const r of refs) {
    if (!kbAnchorIdSet.has(r.id)) warnings.push(`${label} 引用不存在的条目 ${r.id}`);
    if (!['direct', 'related'].includes(r.relation)) warnings.push(`${label} relation 非法：${r.relation}`);
    if (!r.note) warnings.push(`${label} ${r.id} 缺 note`);
  }
};
if (anatomyMapDoc) {
  for (const [layer, refs] of Object.entries(anatomyMapDoc.layers || {})) checkAnchorRefs(`anatomy-map.layers.${layer}`, refs);
  for (const [part, refs] of Object.entries(anatomyMapDoc.parts || {})) checkAnchorRefs(`anatomy-map.parts.${part}`, refs);
  for (const [kind, refs] of Object.entries(anatomyMapDoc.kinds || {})) checkAnchorRefs(`anatomy-map.kinds.${kind}`, refs);
}
if (designMotifsDoc) {
  for (const [k, refs] of Object.entries(designMotifsDoc.lattice || {})) checkAnchorRefs(`design-motifs.lattice.${k}`, refs);
  for (const [k, refs] of Object.entries(designMotifsDoc.paving || {})) checkAnchorRefs(`design-motifs.paving.${k}`, refs);
  for (const q of designMotifsDoc.studio_quotes || []) {
    if (!kbAnchorIdSet.has(q.entry_id)) warnings.push(`design-motifs.studio_quotes 引用不存在的条目 ${q.entry_id}`);
  }
}
function countAnchorRefs(grouped) {
  return Object.values(grouped || {}).reduce((sum, refs) => sum + (Array.isArray(refs) ? refs.length : 0), 0);
}
const anatomyAnchorCount = countAnchorRefs(anatomyMapDoc?.layers) + countAnchorRefs(anatomyMapDoc?.parts) + countAnchorRefs(anatomyMapDoc?.kinds);
const motifAnchorCount = countAnchorRefs(designMotifsDoc?.lattice) + countAnchorRefs(designMotifsDoc?.paving);

// ────────────────────────── 6. 108 园注册表索引 ──────────────────────────

const rawGardens = extractRegistryGardens(REPO_ROOT);
const gardens = rawGardens.filter((g) => g && g.id && g.name).map((g) => ({
  id: g.id,
  name: g.name,
  pinyin: g.pinyin || null,
  tier: g.tier,                 // unesco | flagship | registry
  batch: g.batch ?? null,
  district: g.district || null,
  era: g.era || null,
  foundedYear: g.foundedYear || null,
  areaSqm: g.areaSqm ?? null,
  heritageLevel: g.heritageLevel || null,
  scale: g.scale || null,
  openStatus: g.openStatus || null,
  isWorldHeritage: g.tier === 'unesco',
  source_file: `src/data/${g.source_file.split('/').pop()}`,
}));
const gardenByName = new Map(gardens.map((g) => [g.name, g]));
const gardenNamesSorted = gardens.map((g) => g.name).sort((a, b) => b.length - a.length || a.localeCompare(b));

function matchGardens(token) {
  const norm = normalizeGardenToken(tradToSimp(stripNote(token)));
  if (!norm) return { matched: [], norm };
  if (gardenByName.has(norm)) return { matched: [norm], norm };
  const sub = gardenNamesSorted.filter((n) => n.length >= 2 && norm.includes(n));
  return { matched: sub, norm };
}
function stripNote(s) {
  return String(s).replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '');
}

// ────────────────────────── 7. 交叉引用 ──────────────────────────

const paraById = new Map(paragraphs.map((p) => [p.id, p]));
const termById = new Map(glossary.map((t) => [t.id, t]));
const figById = new Map(figures.map((f) => [f.id, f]));
const secById = new Map(yuandaoSections.map((s) => [s.id, s]));
const chapById = new Map(chapters.map((c) => [c.id, c]));

const paragraphTerms = {};
const termParagraphs = {};
for (const t of glossary) {
  for (const pid of t.paragraphs) {
    if (!paraById.has(pid)) { warnings.push(`术语 ${t.id} ${t.term} 引用不存在的段落 ${pid}`); continue; }
    (paragraphTerms[pid] ||= []).push(t.id);
    (termParagraphs[t.id] ||= []).push(pid);
  }
}
const chapterTerms = {};
for (const c of chapters) {
  const set = new Set();
  for (const pid of c.paragraphs) for (const tid of paragraphTerms[pid] || []) set.add(tid);
  chapterTerms[c.id] = [...set].sort();
}

// 园名提及
const gardenMentions = {};
function mention(name) {
  return (gardenMentions[name] ||= { paragraphs: [], chapters: [], sections: [], count: 0 });
}
const unmatchedGardenTokens = new Set();
for (const c of chapters) {
  for (const ex of c.examples) {
    for (const tok of ex.garden_tokens) {
      for (const piece of String(tok).split(/[／/、,，]/)) {
        const { matched, norm } = matchGardens(piece);
        if (!matched.length) { if (norm.length >= 2 && norm.length <= 12) unmatchedGardenTokens.add(`${norm}（${c.id}）`); continue; }
        for (const gname of matched) {
          const m = mention(gname);
          for (const pid of ex.refs) if (!m.paragraphs.includes(pid)) m.paragraphs.push(pid);
          if (!m.chapters.includes(c.id)) m.chapters.push(c.id);
        }
      }
    }
  }
}
for (const s of yuandaoSections) {
  for (const gname of s.garden_refs) {
    if (!gardenByName.has(gname)) { warnings.push(`《园道》${s.id} garden_refs 含非 108 园名称：${gname}`); continue; }
    const m = mention(gname);
    if (!m.sections.includes(s.id)) m.sections.push(s.id);
  }
}
for (const m of Object.values(gardenMentions)) {
  m.paragraphs.sort();
  m.chapters.sort();
  m.sections.sort();
  m.count = m.paragraphs.length + m.sections.length;
}

// 字面提及（正名 + 别名，原文子串；与加编目的 garden_mentions 并行，互不改写）
const literalRecords = buildLiteralRecords({
  paragraphs, figures, glossary, yuandaoSections, generalEntries, classicEntries,
});
const literalIndex = buildLiteralIndex({ records: literalRecords, gardens, aliasDoc });
if (aliasDoc) {
  for (const u of literalIndex.exclusion_usage) {
    if (!u.hits) warnings.push(`garden-aliases exclusion[${u.index}] 未命中任何误配（${u.garden_id} ${u.term || ''}）`);
  }
}

// 节 ↔ 段 反向索引
const paragraphSections = {};
const sectionRefs = {};
for (const s of yuandaoSections) {
  let ok = true;
  for (const pid of s.yuanye_refs) {
    if (!paraById.has(pid)) { warnings.push(`${s.id} 引用不存在的段落 ${pid}`); ok = false; continue; }
    (paragraphSections[pid] ||= []).push(s.id);
  }
  for (const fid of s.figure_refs) {
    if (fid.endsWith('*')) {
      const pre = fid.slice(0, -1);
      if (!figures.some((f) => f.id.startsWith(pre))) { warnings.push(`${s.id} 引用不存在的图式通配符 ${fid}`); ok = false; }
    } else if (!figById.has(fid)) {
      warnings.push(`${s.id} 引用不存在的图式 ${fid}`); ok = false;
    }
  }
  for (const tid of s.glossary_refs) if (!termById.has(tid)) { warnings.push(`${s.id} 引用不存在的术语 ${tid}`); ok = false; }
  sectionRefs[s.id] = {
    paragraphs: s.yuanye_refs,
    figures: s.figure_refs,
    terms: s.glossary_refs,
    gardens: s.garden_refs,
    modules: s.module_refs,
    compendium: s.compendium_refs,
    resolution_ok: ok,
  };
}
for (const k of Object.keys(paragraphSections)) paragraphSections[k].sort();

// 总论条目引用
for (const e of generalEntries) {
  for (const pid of e.yuanye_refs) if (!paraById.has(pid)) warnings.push(`总论 ${e.id} 引用不存在的段落 ${pid}`);
  for (const tid of e.glossary_refs) if (!termById.has(tid)) warnings.push(`总论 ${e.id} 引用不存在的术语 ${tid}`);
}

// ────────────────────────── 8. 写出语料 ──────────────────────────

writeJsonl(path.join(CORPUS_DIR, 'yuanye.chapters.jsonl'), chapters);
writeJsonl(path.join(CORPUS_DIR, 'yuanye.paragraphs.jsonl'), paragraphs);
writeJsonl(path.join(CORPUS_DIR, 'yuanye.glossary.jsonl'), glossary);
writeJsonl(path.join(CORPUS_DIR, 'yuanye.figures.jsonl'), figures);
writeJsonl(path.join(CORPUS_DIR, 'yuandao.sections.jsonl'), yuandaoSections);
writeJsonl(path.join(CORPUS_DIR, 'general.entries.jsonl'), generalEntries);
writeJsonl(path.join(CORPUS_DIR, 'backlog.books.jsonl'), backlog);
writeJsonl(path.join(CORPUS_DIR, 'gardens.jsonl'), gardens);
writeJsonl(path.join(CORPUS_DIR, 'classics.works.jsonl'), classicWorks);
writeJsonl(path.join(CORPUS_DIR, 'classics.entries.jsonl'), classicEntries);
writeJsonl(path.join(CORPUS_DIR, 'open.resources.jsonl'), openResources);

// ────────────────────────── 9. 索引 ──────────────────────────

const openStatusCounts = tally(openResources, (r) => r.status);
const openCategoryCounts = tally(openResources, (r) => r.category);
const classicKindCounts = tally(classicEntries, (e) => e.kind);
const LANG_LABEL = { zh: '中文', ja: '日本語', en: 'English', fr: 'Français', de: 'Deutsch' };
const classicByLanguage = {};
for (const w of classicWorks) {
  const k = w.language || 'zh';
  const a = (classicByLanguage[k] ||= { works: 0, entries: 0, hanzi_count: 0, char_count: 0 });
  a.works += 1; a.entries += w.entry_count; a.hanzi_count += w.hanzi_count; a.char_count += w.char_count;
}
const classicBySourceKind = tally(classicWorks, (w) => w.source_kind || 'wikisource');
const globalIndexPath = path.join(SOURCES_DIR, 'open', 'global', 'index.json');
const globalIndexDoc = fs.existsSync(globalIndexPath) ? readJson(globalIndexPath) : { sources: [] };

const crossrefs = {
  schema_version: SCHEMA_VERSION,
  counts: {
    paragraph_terms: Object.keys(paragraphTerms).length,
    paragraph_sections: Object.keys(paragraphSections).length,
    gardens_with_mentions: Object.keys(gardenMentions).length,
    gardens_with_literal_mentions: literalIndex.counts.gardens_with_any_hits,
    garden_literal_name_hits: literalIndex.counts.name_hits,
    garden_literal_alias_hits: literalIndex.counts.alias_hits,
    garden_literal_excluded_hits: literalIndex.counts.excluded_hits,
    classic_works: classicWorks.length,
    classic_entries: classicEntries.length,
    open_resources: openResources.length,
  },
  chapter_paragraphs: Object.fromEntries(chapters.map((c) => [c.id, c.paragraphs])),
  chapter_figures: chapterFigures,
  chapter_terms: chapterTerms,
  paragraph_terms: paragraphTerms,
  term_paragraphs: termParagraphs,
  paragraph_sections: paragraphSections,
  section_refs: sectionRefs,
  garden_mentions: gardenMentions,
  garden_mentions_literal: literalIndex.by_garden,
  garden_literal_counts: literalIndex.counts,
  garden_literal_exclusion_usage: literalIndex.exclusion_usage,
  unmatched_garden_tokens: [...unmatchedGardenTokens].sort(),
  classics: {
    works: classicWorks.length,
    entries: classicEntries.length,
    by_work: Object.fromEntries(classicWorks.map((w) => [w.id, w.entry_count])),
    by_kind: classicKindCounts,
    by_language: classicByLanguage,
    by_source_kind: classicBySourceKind,
    source_pages: classicWorks.reduce((sum, w) => sum + w.pages.length, 0),
  },
  open_resources: {
    total: openResources.length,
    by_status: openStatusCounts,
    by_category: openCategoryCounts,
  },
};
writeJson(path.join(INDEX_DIR, 'crossrefs.json'), crossrefs);

// 每园 kb_mentions 的字面/别名子段（原「编目」字段 paragraphs/chapters/sections/count 语义不变）
function literalMentionsFor(gardenName) {
  const lg = literalIndex.by_garden[gardenName];
  const aliasLayer = {};
  let aliasCount = 0;
  const terms = [];
  for (const a of lg?.aliases || []) {
    aliasCount += a.count;
    for (const [k, v] of Object.entries(a.by_layer)) aliasLayer[k] = (aliasLayer[k] || 0) + v;
    if (a.count > 0) terms.push({ alias: a.alias, count: a.count, by_layer: a.by_layer });
  }
  return {
    literal: { count: lg?.name.count || 0, by_layer: lg?.name.by_layer || {}, by_tier: lg?.name.by_tier || {} },
    alias: { count: aliasCount, by_layer: aliasLayer, terms },
    excluded: (lg?.excluded || []).length,
  };
}

const gardensIndex = {
  schema_version: SCHEMA_VERSION,
  total: gardens.length,
  by_tier: {
    unesco: gardens.filter((g) => g.tier === 'unesco').length,
    flagship: gardens.filter((g) => g.tier === 'flagship').length,
    registry: gardens.filter((g) => g.tier === 'registry').length,
  },
  by_batch: gardens.reduce((acc, g) => { const k = String(g.batch); acc[k] = (acc[k] || 0) + 1; return acc; }, {}),
  unesco_nine: gardens.filter((g) => g.tier === 'unesco').map((g) => g.name),
  gardens: gardens.map((g) => ({
    ...g,
    kb_mentions: {
      ...(gardenMentions[g.name] || { paragraphs: [], chapters: [], sections: [], count: 0 }),
      ...literalMentionsFor(g.name),
    },
  })),
};
writeJson(path.join(INDEX_DIR, 'gardens.json'), gardensIndex);

// 检索索引（CJK 二元组 + ASCII 词 → 文档 ID 列表）
const searchDocs = [];
function addDoc(id, type, title, text) {
  searchDocs.push({ id, type, title, text: String(text ?? '') });
}
for (const c of chapters) {
  addDoc(c.id, 'yuanye.chapter', `${c.volume}・${c.title}`, [
    c.title_full, c.key_points_md,
    ...c.examples.map((e) => `${e.principle} ${e.examples} ${e.analysis}`),
  ].join('\n'));
}
for (const p of paragraphs) {
  addDoc(p.id, 'yuanye.paragraph', `${p.chapter}・${p.subhead || p.id}`,
    `${p.chapter} ${p.subhead || ''}\n${p.original_clean}\n${p.vernacular || ''}`);
}
for (const t of glossary) addDoc(t.id, 'yuanye.glossary', t.term, `${t.term} ${t.simplified} ${t.pinyin} ${t.category}\n${t.definition}`);
for (const f of figures) addDoc(f.id, 'yuanye.figure', `${f.full_title}（${f.category}）`, `${f.full_title} ${f.original_caption} ${f.series_title} ${f.category} ${f.original_notes} ${f.description}`);
for (const s of yuandaoSections) addDoc(s.id, 'yuandao.section', `${s.chapter || ''}・${s.title}`, `${s.chapter || ''} ${s.title}\n${s.topic}\n${s.points.map((p) => p.text).join('\n')}\n${s.notes}`);
for (const e of generalEntries) addDoc(e.id, 'general.entry', e.title, `${e.title} ${e.domain}\n${e.statement}\n${e.detail}`);
for (const b of backlog) addDoc(b.id, 'backlog.book', b.title, `${b.title} ${b.author || ''} ${b.edition || ''} ${b.value || ''}`);
for (const g of gardens) addDoc(`G:${g.name}`, 'garden.record', g.name, `${g.name} ${g.pinyin || ''} ${g.district || ''} ${g.era || ''} ${g.heritageLevel || ''} ${g.tier}`);
for (const w of classicWorks) addDoc(w.id, 'classic.work', `${w.title}（${w.author}）`,
  `${w.title} ${w.author} ${w.times || ''} ${w.language || 'zh'} ${w.script || ''} ${w.edition} ${w.genre || ''}\n${w.description}\n${w.scope_note || ''}`);
for (const e of classicEntries) addDoc(e.id, 'classic.entry',
  `${e.work_title}・${e.division ? e.division + '・' : ''}${e.heading || e.id}`,
  `${e.work_title} ${e.division || ''} ${e.chapter || ''} ${e.heading || ''}\n${e.paragraphs.join('\n')}`);
for (const r of openResources) addDoc(r.id, 'open.resource', `${r.title}（${r.category}・${r.status}）`,
  `${r.title} ${r.organization || ''} ${r.category} ${r.status} ${r.license}\n${r.notes}`);

const postings = {};
searchDocs.forEach((d, idx) => {
  const toks = new Set(tokenize(`${d.title}\n${d.text}`));
  for (const t of toks) (postings[t] ||= []).push(idx);
});
const searchIndex = {
  schema_version: SCHEMA_VERSION,
  tokenizer: 'cjk-bigram+kana-bigram+latin-word-v2',
  doc_count: searchDocs.length,
  docs: searchDocs.map(({ id, type, title }) => ({ id, type, title })),
  postings,
};
writeJson(path.join(INDEX_DIR, 'search.json'), searchIndex, 0);

// 引文核验索引（index/citations.json）
const citationsIndex = {
  schema_version: citationsDoc?.schema_version || '1.0.0',
  kb_version: KB_VERSION,
  total: citations.length,
  by_status: citationsByStatus,
  by_array: citationsByArray,
  segment_status: citationSegmentStatus,
  citations,
};
writeJson(path.join(INDEX_DIR, 'citations.json'), citationsIndex);

// ────────────────────────── 10. 生成物（可读快照） ──────────────────────────

const byType = (arr, fn) => arr.reduce((acc, x) => { const k = fn(x); acc[k] = (acc[k] || 0) + 1; return acc; }, {});
const totalHanzi = chapters.reduce((s, c) => s + c.original_hanzi, 0);
const totalChars = chapters.reduce((s, c) => s + c.original_chars, 0);
const coverageCounts = byType(yuandaoSections, (s) => s.coverage);

// 园道覆盖表（可读版）
const ydLines = [];
ydLines.push('# 《园道：苏州园林的文化涵义》知识库覆盖表（自动生成）');
ydLines.push('');
ydLines.push('> 由 `knowledge/sources/yuandao/sections.json` 经 `knowledge/kb/tools/build.mjs` 生成，请勿手改；改数据源后重跑 `npm run kb:build`。');
ydLines.push(`> 生成口径：2012 上海人民出版社版目录（以公开目录交叉校订）；共 ${yuandaoSections.length} 条（章节条目），其中 public-source ${coverageCounts['public-source'] || 0} 条、outline-only ${coverageCounts['outline-only'] || 0} 条、edition-note ${coverageCounts['edition-note'] || 0} 条。`);
ydLines.push('> **版权说明**：本表为原创知识条目，不收录原书正文；`points` 仅来自公开可得的作者署名文章、出版方简介与目录，逐条标注来源；未核原书正文。');
ydLines.push('');
let curCh = null;
for (const s of yuandaoSections) {
  const chLabel = `${s.chapter_no === 0 ? '卷首' : s.chapter_no >= 10 ? '书末' : `第${'一二三四五六七八九'[s.chapter_no - 1] || s.chapter_no}章`} ${s.chapter || ''}`.trim();
  if (chLabel !== curCh) {
    curCh = chLabel;
    ydLines.push('');
    ydLines.push(`## ${chLabel}`);
    ydLines.push('');
  }
  const badge = s.coverage === 'public-source' ? '公开资料支撑' : s.coverage === 'edition-note' ? '新版注记' : '仅目录定位';
  ydLines.push(`- **\`${s.id}\` ${s.title}**（${badge}）— ${s.topic}`);
  if (s.yuanye_refs.length) ydLines.push(`  - 园冶对应段：${s.yuanye_refs.map((x) => '`' + x + '`').join('、')}`);
  if (s.garden_refs.length) ydLines.push(`  - 涉及园林：${s.garden_refs.join('、')}`);
  if (s.module_refs.length) ydLines.push(`  - 模块：${s.module_refs.join('、')}${s.compendium_refs.length ? `；图谱数组：${s.compendium_refs.join('、')}` : ''}`);
}
writeJson(path.join(GENERATED_DIR, 'yuandao.coverage.json'), {
  generated_from: 'knowledge/sources/yuandao/sections.json',
  total: yuandaoSections.length,
  coverage_counts: coverageCounts,
  sections: yuandaoSections.map((s) => ({
    id: s.id, chapter_no: s.chapter_no, chapter: s.chapter, title: s.title, coverage: s.coverage, verification: s.verification,
  })),
});
ensureText(path.join(GENERATED_DIR, 'yuandao.coverage.md'), ydLines.join('\n') + '\n');

// 开放典籍层目录（可读版）
const classicsHanzi = classicEntries.reduce((sum, e) => sum + e.hanzi_count, 0);
const classicsChars = classicEntries.reduce((sum, e) => sum + e.char_count, 0);
const lzhLike = (w) => w.language === 'zh' || w.language === 'ja';
const langSummary = Object.entries(classicByLanguage)
  .map(([k, v]) => `${LANG_LABEL[k] || k} ${v.works} 部 ${v.entries} 條`)
  .join(' / ');
const ccLines = [];
ccLines.push('# 開放典籍層目錄（自動生成）');
ccLines.push('');
ccLines.push('> 由 knowledge/sources/open/classics.json 經 knowledge/kb/tools/build.mjs 生成，請勿手改；改數據源後重跑 npm run kb:build。');
ccLines.push(`> 口徑：公有領域全文（維基文庫快照 ${classicWorks.filter((w) => w.source_kind === 'wikisource').length} 部，逐頁 revid 見 sources/open/wikisource/index.json；多語言快照 7 部，出處與 sha256 見 sources/open/global/index.json）；共 ${classicWorks.length} 部 ${classicEntries.length} 條（${langSummary}），純漢字 ${classicsHanzi}（僅計 CJK 漢字，拉丁文本為 0），含標點字元 ${classicsChars}。原文照錄不改字、不加標點；維基文庫腳註模板 {{*|…}} 轉寫為〔注：…〕，無法還原的生僻字以 〓 佔位（見條目 skchar_placeholders / pua_placeholders）；青空文庫外字以 〓 佔位（見條目 gaiji_placeholders / gaiji_resolved）；三種 OCR 文本（ATTR / WATEL / GOTH）verification B，不改 OCR 錯字。`);
ccLines.push('');
ccLines.push('## 按語言統計');
ccLines.push('');
ccLines.push('| 語言 | 代碼 | 作品 | 條目 | 純漢字 | 含標點字元 |');
ccLines.push('| :--- | :--- | ---: | ---: | ---: | ---: |');
for (const [k, v] of Object.entries(classicByLanguage)) ccLines.push(`| ${LANG_LABEL[k] || k} | ${k} | ${v.works} | ${v.entries} | ${v.hanzi_count} | ${v.char_count} |`);
ccLines.push(`| 合計 | | ${classicWorks.length} | ${classicEntries.length} | ${classicsHanzi} | ${classicsChars} |`);
ccLines.push('');
ccLines.push('## 作品一覽');
ccLines.push('');
ccLines.push('| 命名空間 | 語言 | 作品 | 作者 | 條目 | 純漢字 | 含標點字元 | 來源 |');
ccLines.push('| :--- | :--- | :--- | :--- | ---: | ---: | ---: | :--- |');
for (const w of classicWorks) ccLines.push(`| ${w.namespace} | ${w.language || 'zh'} | ${w.title} | ${w.author} | ${w.entry_count} | ${w.hanzi_count} | ${w.char_count} | ${w.source_kind === 'global' ? 'global' : 'wikisource'} ${w.pages.length} |`);
ccLines.push(`| 合計 | | ${classicWorks.length} 部 | | ${classicEntries.length} | ${classicsHanzi} | ${classicsChars} | ${classicWorks.reduce((sum, w) => sum + w.pages.length, 0)} |`);
ccLines.push('');
for (const w of classicWorks) {
  const titleDisp = lzhLike(w) ? `《${w.title}》` : `“${w.title}”`;
  ccLines.push(`## ${w.namespace} ｜${titleDisp}｜ ${w.author}（${w.times || ''}）`);
  ccLines.push('');
  ccLines.push(`- 語言：${LANG_LABEL[w.language] || w.language}（${w.language} / ${w.script}）｜ 來源類型：${w.source_kind === 'global' ? '多語言快照（global）' : '維基文庫（wikisource）'}`);
  ccLines.push(`- 版本：${w.edition}`);
  const pageList = w.pages.map((pg) => (w.source_kind === 'global'
    ? `${pg.slug}（${pg.site}，sha256 ${String(pg.sha256).slice(0, 12)}…）`
    : `${pg.slug} rev ${pg.revid}`)).join('、');
  ccLines.push(`- 條目 ${w.entry_count} ｜ 純漢字 ${w.hanzi_count} ｜ 含標點字元 ${w.char_count} ｜ 來源 ${w.pages.length} 頁：${pageList}`);
  ccLines.push(`- 核驗層級：${w.verification} ｜ 版權：${w.copyright} ｜ 許可：${w.license}`);
  if (w.scope_note) ccLines.push(`- 收錄範圍：${w.scope_note}`);
  if (w.quality_note) ccLines.push(`- 質量說明：${w.quality_note}`);
  if (w.quality_flag) ccLines.push(`- 質量標記：${w.quality_flag}`);
  if (w.skchar) ccLines.push(`- SKchar 生僻字：${w.skchar.occurrences} 處（本字 ${w.skchar.resolved} / 描述字代 ${w.skchar.substituted} / 〓 佔位 ${w.skchar.placeholder}；碼表 ${w.skchar.code_count} 碼）`);
  if (w.gaiji) ccLines.push(`- 青空文庫外字：${w.gaiji.occurrences} 處（碼位還原 ${w.gaiji.resolved} / 〓 佔位 ${w.gaiji.placeholder}）`);
  for (const n of w.notes || []) ccLines.push(`- 註：${n}`);
  if ((w.divisions || []).length) {
    ccLines.push('');
    ccLines.push('| 卷/部門 | 主題 | 條目數 |');
    ccLines.push('| :--- | :--- | ---: |');
    for (const d of w.divisions) ccLines.push(`| ${d.label} | ${d.topic || d.chapter || '—'} | ${d.entry_count} |`);
  }
  ccLines.push('');
  const list = classicEntries.filter((e) => e.work === w.id);
  ccLines.push(`<details><summary>條目清單（${list.length} 條，點擊展開）</summary>`);
  ccLines.push('');
  for (const e of list) {
    const head = e.heading || (e.kind === 'section' ? '（無題）' : `[${e.kind}]`);
    const div = e.division ? `${e.division}・` : '';
    const size = w.language === 'zh' ? `${e.hanzi_count} 字` : w.language === 'ja' ? `${e.hanzi_count} 漢字・${e.char_count} 字元` : `${e.char_count} 字元`;
    ccLines.push(`- ${e.id} ${div}${head}（${size}）`);
  }
  ccLines.push('');
  ccLines.push('</details>');
  ccLines.push('');
}
ensureText(path.join(GENERATED_DIR, 'classics.catalog.md'), ccLines.join('\n') + '\n');

// 开放资源登记表（可读版）
const orLines = [];
orLines.push('# 開放資源登記表（自動生成）');
orLines.push('');
orLines.push('> 由 knowledge/kb/open-sources.json 經 knowledge/kb/tools/build.mjs 生成，請勿手改。');
orLines.push(`> 共 ${openResources.length} 項：${Object.entries(openStatusCounts).map(([k, v]) => `${k} ${v}`).join(' / ')}；類別：${Object.entries(openCategoryCounts).map(([k, v]) => `${k} ${v}`).join(' / ')}。`);
orLines.push('> status 四態：ingested 已入庫 / queued 候選入庫（許可開放、待抓取）/ linked 僅登記鏈接（許可未核實或受版權保護）/ evaluated-not-adopted 已評估不採用。');
orLines.push('');
orLines.push('| ID | 類別 | 狀態 | 名稱 | 許可（license_class） | URL |');
orLines.push('| :--- | :--- | :--- | :--- | :--- | :--- |');
for (const r of openResources) orLines.push(`| ${r.id} | ${r.category} | ${r.status} | ${r.title} | ${r.license}（${r.license_class}） | ${r.url} |`);
orLines.push('');
orLines.push('## 逐項說明');
orLines.push('');
for (const r of openResources) {
  orLines.push(`- **${r.id} ${r.title}**（${r.category} / ${r.status}）`);
  orLines.push(`  - 許可：${r.license} ｜ class: ${r.license_class}`);
  orLines.push(`  - 依據：${r.evidence}`);
  if (r.notes) orLines.push(`  - 說明：${r.notes}`);
  if (r.collation_record) orLines.push(`  - 對校記錄：${r.collation_record}（見 knowledge/kb/collations.json）`);
  if (r.kb_refs && (r.kb_refs.sources?.length || r.kb_refs.works?.length)) {
    orLines.push(`  - 關聯：${[...(r.kb_refs.sources || []), ...(r.kb_refs.works || [])].join('、')}`);
  }
}
ensureText(path.join(GENERATED_DIR, 'open-registry.md'), orLines.join('\n') + '\n');

// 引文核验报告（可读版）
const crLines = [];
crLines.push('# compendium 引文核验报告（自动生成）');
crLines.push('');
crLines.push('> 由 `knowledge/kb/citations.json` 经 `knowledge/kb/tools/build.mjs` 生成，请勿手改；改登记表后重跑 `npm run kb:build`。');
crLines.push(`> 共 ${citations.length} 条（compendium 的引文型字段）；状态分布：${Object.entries(citationsByStatus).map(([k, v]) => `${k} ${v}`).join(' / ')}；分段合计 ${Object.entries(citationSegmentStatus).map(([k, v]) => `${k} ${v}`).join(' / ')}。`);
if (citationsDoc?.method) crLines.push(`> 判定口径：${citationsDoc.method}`);
crLines.push('');
crLines.push('## 状态定义');
crLines.push('');
for (const [k, v] of Object.entries(citationsDoc?.status_definitions || {})) crLines.push(`- **${k}**：${v}`);
crLines.push('');
crLines.push('## 分布（按数组）');
crLines.push('');
const CIT_STATUS_COLS = ['verbatim', 'partial', 'adapted', 'editorial', 'unresolved'];
crLines.push(`| 数组 | 条数 | ${CIT_STATUS_COLS.join(' | ')} |`);
crLines.push(`| :--- | ---: | ${CIT_STATUS_COLS.map(() => '---:').join(' | ')} |`);
for (const [arr, label] of Object.entries(CIT_ARRAY_LABELS)) {
  const sub = citations.filter((c) => c.target?.array === arr);
  const t = tally(sub, (c) => c.status);
  crLines.push(`| ${label}（${arr}） | ${sub.length} | ${CIT_STATUS_COLS.map((s) => t[s] || 0).join(' | ')} |`);
}
crLines.push(`| **合计** | **${citations.length}** | ${CIT_STATUS_COLS.map((s) => citationsByStatus[s] || 0).join(' | ')} |`);
crLines.push('');
crLines.push('## 逐条登记');
crLines.push('');
crLines.push('| 编号 | 数组·条目 | 字段 | 状态 | KB 锚点 | 原署名 |');
crLines.push('| :--- | :--- | :--- | :--- | :--- | :--- |');
for (const c of citations) {
  const refs = (c.kb_refs || []).map((x) => '`' + x + '`').join('、') || '—';
  crLines.push(`| ${c.id} | ${c.target.array_label}·${c.target.label}（\`${c.target.ref}\`） | ${c.target.field} | ${c.status} | ${refs} | ${c.attribution_claim || '—'} |`);
}
crLines.push('');
crLines.push('## 分段与原文对照（含逐字/改写段的条目）');
crLines.push('');
for (const c of citations.filter((x) => (x.segments || []).some((s) => s.status !== 'editorial'))) {
  crLines.push(`### ${c.id} ${c.target.array_label}·${c.target.label}（${c.status}）`);
  crLines.push('');
  crLines.push(`- 引文：${c.quote}`);
  for (const s of c.segments) {
    crLines.push(`  - [${s.status}] ${s.text}${s.kb_refs?.length ? ' → ' + s.kb_refs.map((x) => '`' + x + '`').join('、') : ''}`);
  }
  crLines.push(`- 说明：${c.attribution_note}`);
  crLines.push('');
}
crLines.push(`## 逐条核验说明（全部 ${citations.length} 条）`);
crLines.push('');
for (const c of citations) {
  crLines.push(`- **${c.id}** ｜${c.target.array_label}·${c.target.label}｜${c.status}｜锚点 ${(c.kb_refs || []).join('、') || '—'}`);
  crLines.push(`  - ${c.attribution_note}`);
}
crLines.push('');
if ((citationsDoc?.revision_notes || []).length) {
  crLines.push('## 与初筛口径的差异说明');
  crLines.push('');
  for (const n of citationsDoc.revision_notes) crLines.push(`- ${n}`);
  crLines.push('');
}
ensureText(path.join(GENERATED_DIR, 'citations.report.md'), crLines.join('\n') + '\n');

// 统计快照
const statLines = [];
statLines.push('# 知识库统计快照（自动生成）');
statLines.push('');
statLines.push('| 语料 | 记录数 | 说明 |');
statLines.push('| :--- | ---: | :--- |');
statLines.push(`| 《园冶》篇目 | ${chapters.length} | 卷首序跋至卷末自识 |`);
statLines.push(`| 《园冶》原文段 | ${paragraphs.length} | 纯汉字 ${totalHanzi}，含标点与图题按语 ${totalChars} |`);
statLines.push(`| 《园冶》术语 | ${glossary.length} | 原创释义，锚定原典段号 |`);
statLines.push(`| 《园冶》原刊图式 | ${figures.length} | 6 篇图式篇：${Object.entries(chapterFigures).map(([k, v]) => `${k}:${v.length}`).join(' ')} |`);
statLines.push(`| 《园道》章节条目 | ${yuandaoSections.length} | public-source ${coverageCounts['public-source'] || 0} / outline-only ${coverageCounts['outline-only'] || 0} / edition-note ${coverageCounts['edition-note'] || 0} |`);
statLines.push(`| 中国园林总论条目 | ${generalEntries.length} | 通论框架，逐条标注核验层级 |`);
statLines.push(`| 拓展书目 backlog | ${backlog.length} | 来自 reading-list.md 的 [S]/[A]/[B] 条目；状态：${Object.entries(backlogByStatus).map(([k, v]) => `${k} ${v}`).join(' / ')}（对照 backlog-progress.json） |`);
statLines.push(`| 108 园注册表索引 | ${gardens.length} | unesco ${gardensIndex.by_tier.unesco} / flagship ${gardensIndex.by_tier.flagship} / registry ${gardensIndex.by_tier.registry}；批次 ${JSON.stringify(gardensIndex.by_batch)} |`);
statLines.push(`| 开放典籍（公有领域全文） | ${classicEntries.length} | ${classicWorks.length} 部：${classicWorks.map((w) => `${w.id} ${w.entry_count}`).join(' / ')}；纯汉字 ${classicsHanzi}（仅 CJK） |`);
statLines.push(`| 开放典籍按语言 | ${Object.keys(classicByLanguage).length} 种语言 | ${Object.entries(classicByLanguage).map(([k, v]) => `${LANG_LABEL[k] || k}（${k}）${v.works} 部 ${v.entries} 条 纯汉字 ${v.hanzi_count} / 字元 ${v.char_count}`).join('；')}；来源类型：${Object.entries(classicBySourceKind).map(([k, v]) => `${k} ${v}`).join(' / ')} |`);
statLines.push(`| 开放资源登记 | ${openResources.length} | ${Object.entries(openStatusCounts).map(([k, v]) => `${k} ${v}`).join(' / ')}；${Object.entries(openCategoryCounts).map(([k, v]) => `${k} ${v}`).join(' / ')} |`);
statLines.push(`| 开放资源对校 collations | ${(collationsDoc?.collations || []).length} | ${(collationsDoc?.collations || []).map((c) => `${c.id}（${c.or_id} ${c.work_ids.join('+')}：对齐 ${c.stats.matched} / 全同 ${c.stats.identical_after_norm} / 有异 ${c.stats.differing}；不替换主本）`).join('；')} |`);
statLines.push(`| 古画图像登记 image-sources | ${(imageSourcesDoc?.entries || []).length} | BK-033～BK-037 元数据登记（作品/馆藏/版权/数字复用条款）；image_downloaded=false，未下载任何图像 |`);
statLines.push(`| F3a 拆解映射 anatomy-map | ${Object.keys(anatomyMapDoc?.layers || {}).length} 层 / ${Object.keys(anatomyMapDoc?.parts || {}).length} 构件 / ${Object.keys(anatomyMapDoc?.kinds || {}).length} 形制 | 锚点 ${anatomyAnchorCount} 条；stone_boat（石舫）无原典锚点未映射 |`);
statLines.push(`| F4 纹样铺地锚点 design-motifs | ${Object.keys(designMotifsDoc?.lattice || {}).length} 漏窗 / ${Object.keys(designMotifsDoc?.paving || {}).length} 铺地 | 锚点 ${countAnchorRefs(designMotifsDoc?.lattice || {}) + countAnchorRefs(designMotifsDoc?.paving || {})} 条；工坊《园冶》评语 ${(designMotifsDoc?.studio_quotes || []).length} 条 |`);
statLines.push(`| 机位引文出处 poetic-quote-sources | ${(poeticQuoteSourcesDoc?.entries || []).length} | 扫描 ${poeticQuoteSourcesDoc?.scan_record?.quotes_scanned ?? '?'} 条 poeticQuote（${poeticQuoteSourcesDoc?.scan_record?.viewpoints_total ?? '?'} 机位），逐字子串命中 ${poeticQuoteSourcesDoc?.scan_record?.exact_substring_hits ?? '?'} 条 |`);
statLines.push(`| 引文核验登记 citations | ${citations.length} | ${CIT_STATUS_COLS.map((s) => `${s} ${citationsByStatus[s] || 0}`).join(' / ')}；分段 ${Object.entries(citationSegmentStatus).map(([k, v]) => `${k} ${v}`).join(' / ')} |`);
statLines.push(`| 园名别名 garden-aliases | ${aliasDoc?.aliases?.length || 0} | ${new Set((aliasDoc?.aliases || []).map((a) => a.garden_id)).size} 园有别名；误配排除规则 ${aliasDoc?.mention_exclusions?.length || 0} 条（命中 ${literalIndex.counts.excluded_hits} 处） |`);
statLines.push(`| 园名字面提及（正名+别名） | ${literalIndex.counts.name_hits + literalIndex.counts.alias_hits} | 正名 ${literalIndex.counts.name_hits} / 别名 ${literalIndex.counts.alias_hits}；${literalIndex.counts.gardens_with_any_hits} 园命中；已排除误配 ${literalIndex.counts.excluded_hits} 处；扫描记录 ${literalIndex.counts.records_scanned} 条 |`);
statLines.push(`| 检索索引文档数 | ${searchDocs.length} | 词项数 ${Object.keys(postings).length} |`);
statLines.push('');
statLines.push('## 《园冶》分篇统计');
statLines.push('');
statLines.push('| 篇 | 卷次 | 篇名 | 段数 | 原文纯汉字 | 含标点字元 | 实例行 | 校记条 | 图式 |');
statLines.push('| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |');
for (const c of chapters) {
  statLines.push(`| ${c.id} | ${c.volume} | ${c.title} | ${c.para_count} | ${c.original_hanzi} | ${c.original_chars} | ${c.examples.length} | ${c.collation_notes.length} | ${(chapterFigures[c.id] || []).length} |`);
}
statLines.push(`| 合计 | | | ${paragraphs.length} | ${totalHanzi} | ${totalChars} | ${chapters.reduce((s, c) => s + c.examples.length, 0)} | ${chapters.reduce((s, c) => s + c.collation_notes.length, 0)} | ${figures.length} |`);
statLines.push('');
ensureText(path.join(GENERATED_DIR, 'kb-stats.md'), statLines.join('\n'));

// ────────────────────────── 11. manifest ──────────────────────────

const outputs = [
  ...walkFiles(CORPUS_DIR, (f) => f.endsWith('.jsonl')),
  ...walkFiles(INDEX_DIR, (f) => f.endsWith('.json')),
  ...walkFiles(GENERATED_DIR),
];
const inputs = [
  ...walkFiles(path.join(SOURCES_DIR, 'yuanye'), (f) => f.endsWith('.md') || f.endsWith('.json')),
  path.join(SOURCES_DIR, 'yuandao', 'toc.md'),
  path.join(SOURCES_DIR, 'yuandao', 'bibliographic.md'),
  path.join(SOURCES_DIR, 'yuandao', 'notes.md'),
  ...(fs.existsSync(yuandaoSectionsPath) ? [yuandaoSectionsPath] : []),
  ...(fs.existsSync(generalPath) ? [generalPath, path.join(SOURCES_DIR, 'general', 'overview.md')] : []),
  path.join(KNOWLEDGE_DIR, 'reading-list.md'),
  ...(fs.existsSync(classicsPath) ? [classicsPath] : []),
  ...(fs.existsSync(openRegistryPath) ? [openRegistryPath] : []),
  ...(fs.existsSync(citationsPath) ? [citationsPath] : []),
  ...(fs.existsSync(aliasesPath) ? [aliasesPath] : []),
  ...(fs.existsSync(trad2simpPath) ? [trad2simpPath] : []),
  ...(fs.existsSync(backlogProgressPath) ? [backlogProgressPath] : []),
  ...(fs.existsSync(collationsPath) ? [collationsPath] : []),
  ...(fs.existsSync(collationsReviewPath) ? [collationsReviewPath] : []),
  ...(fs.existsSync(imageSourcesPath) ? [imageSourcesPath] : []),
  ...(fs.existsSync(anatomyMapPath) ? [anatomyMapPath] : []),
  ...(fs.existsSync(designMotifsPath) ? [designMotifsPath] : []),
  ...(fs.existsSync(poeticQuoteSourcesPath) ? [poeticQuoteSourcesPath] : []),
  ...(fs.existsSync(path.join(SOURCES_DIR, 'open', 'wikidata-gardens.json')) ? [path.join(SOURCES_DIR, 'open', 'wikidata-gardens.json')] : []),
  ...walkFiles(path.join(SOURCES_DIR, 'open', 'wikisource'), (f) => f.endsWith('.wikitext') || f.endsWith('.json')),
  ...walkFiles(path.join(SOURCES_DIR, 'open', 'global'), (f) => f.endsWith('.txt') || f.endsWith('.json')),
  ...walkFiles(path.join(SOURCES_DIR, 'open', 'collation'), (f) => f.endsWith('.txt') || f.endsWith('.json')),
  path.join(KB_DIR, 'ontology.json'),
  path.join(KB_DIR, 'sources.json'),
  path.join(KB_DIR, 'modules.json'),
  ...['src/data/gardensUnesco.ts', 'src/data/gardensFlagshipClassic.ts', 'src/data/gardensRegistryBatch12.ts', 'src/data/gardensRegistryBatch34.ts']
    .map((f) => path.join(REPO_ROOT, f)).filter((f) => fs.existsSync(f)),
];
const fileEntry = (abs) => ({ path: rel(abs), bytes: fs.statSync(abs).size, sha256: sha256File(abs) });

const manifest = {
  kb_version: KB_VERSION,
  schema_version: SCHEMA_VERSION,
  generated_by: 'knowledge/kb/tools/build.mjs',
  deterministic: true,
  counts: {
    yuanye_chapters: chapters.length,
    yuanye_paragraphs: paragraphs.length,
    yuanye_glossary: glossary.length,
    yuanye_figures: figures.length,
    yuandao_sections: yuandaoSections.length,
    yuandao_coverage: coverageCounts,
    general_entries: generalEntries.length,
    backlog_books: backlog.length,
    gardens: gardens.length,
    classic_works: classicWorks.length,
    classic_entries: classicEntries.length,
    classic_hanzi: classicsHanzi,
    classic_by_work: Object.fromEntries(classicWorks.map((w) => [w.id, w.entry_count])),
    classic_by_kind: classicKindCounts,
    classic_by_language: classicByLanguage,
    classic_by_source_kind: classicBySourceKind,
    classic_global_snapshots: (globalIndexDoc.sources || []).length,
    open_resources: openResources.length,
    open_resources_by_status: openStatusCounts,
    open_resources_by_category: openCategoryCounts,
    citations_total: citations.length,
    citations_by_status: citationsByStatus,
    citations_by_array: citationsByArray,
    citation_segment_status: citationSegmentStatus,
    garden_aliases: aliasDoc?.aliases?.length || 0,
    garden_alias_gardens: new Set((aliasDoc?.aliases || []).map((a) => a.garden_id)).size,
    garden_alias_exclusions: aliasDoc?.mention_exclusions?.length || 0,
    garden_literal_name_hits: literalIndex.counts.name_hits,
    garden_literal_alias_hits: literalIndex.counts.alias_hits,
    garden_literal_excluded_hits: literalIndex.counts.excluded_hits,
    gardens_with_literal_mentions: literalIndex.counts.gardens_with_any_hits,
    backlog_by_status: backlogByStatus,
    backlog_ingested: backlogIngested,
    collations_total: (collationsDoc?.collations || []).length,
    collation_snapshots: fs.existsSync(path.join(SOURCES_DIR, 'open', 'collation', 'index.json'))
      ? readJson(path.join(SOURCES_DIR, 'open', 'collation', 'index.json')).pages?.length || 0 : 0,
    image_sources_total: (imageSourcesDoc?.entries || []).length,
    anatomy_map_layers: Object.keys(anatomyMapDoc?.layers || {}).length,
    anatomy_map_parts: Object.keys(anatomyMapDoc?.parts || {}).length,
    anatomy_map_kinds: Object.keys(anatomyMapDoc?.kinds || {}).length,
    anatomy_map_anchors: anatomyAnchorCount,
    design_motif_lattice: Object.keys(designMotifsDoc?.lattice || {}).length,
    design_motif_paving: Object.keys(designMotifsDoc?.paving || {}).length,
    design_motif_anchors: motifAnchorCount,
    design_motif_studio_quotes: (designMotifsDoc?.studio_quotes || []).length,
    poetic_quote_sources_entries: (poeticQuoteSourcesDoc?.entries || []).length,
    search_docs: searchDocs.length,
    search_tokens: Object.keys(postings).length,
  },
  yuanye_totals: { original_hanzi: totalHanzi, original_chars: totalChars },
  warnings,
  inputs: inputs.filter((f) => fs.existsSync(f)).map(fileEntry),
  outputs: outputs.map(fileEntry),
};
writeJson(path.join(KB_DIR, 'manifest.json'), manifest);

// ────────────────────────── 12. 控制台摘要 ──────────────────────────

log(`✓ KB build 完成：`);
log(`  《园冶》 篇 ${chapters.length} / 段 ${paragraphs.length} / 术语 ${glossary.length} / 图式 ${figures.length} ｜ 原文纯汉字 ${totalHanzi}，含标点 ${totalChars}`);
log(`  《园道》 章节条目 ${yuandaoSections.length} ｜ ${JSON.stringify(coverageCounts)}`);
log(`  总论 ${generalEntries.length} ｜ 拓展书目 ${backlog.length}（${Object.entries(backlogByStatus).map(([k, v]) => `${k} ${v}`).join(' / ')}）｜ 108 园索引 ${gardens.length} ｜ 检索文档 ${searchDocs.length}（词项 ${Object.keys(postings).length}）`);
log(`  开放典籍 ${classicWorks.length} 部 / ${classicEntries.length} 条（纯汉字 ${classicsHanzi}；${Object.entries(classicByLanguage).map(([k, v]) => `${k} ${v.works} 部 ${v.entries} 条`).join(' / ')}）｜ 开放资源 ${openResources.length}（${Object.entries(openStatusCounts).map(([k, v]) => `${k} ${v}`).join(' / ')}）`);
log(`  对校 ${(collationsDoc?.collations || []).length} 条（${(collationsDoc?.collations || []).map((c) => `${c.id}:${c.stats.matched}对齐`).join(' / ')}）｜ 古画登记 ${(imageSourcesDoc?.entries || []).length} ｜ 拆解映射锚点 ${anatomyAnchorCount}（${Object.keys(anatomyMapDoc?.kinds || {}).length} 形制）｜ 纹样铺地锚点 ${motifAnchorCount} ｜ 机位出处 ${(poeticQuoteSourcesDoc?.entries || []).length}`);
log(`  引文核验 ${citations.length}（${CIT_STATUS_COLS.map((s) => `${s} ${citationsByStatus[s] || 0}`).join(' / ')}）｜ 园名别名 ${aliasDoc?.aliases?.length || 0}（${new Set((aliasDoc?.aliases || []).map((a) => a.garden_id)).size} 园）｜ 字面提及 正名 ${literalIndex.counts.name_hits} / 别名 ${literalIndex.counts.alias_hits}（${literalIndex.counts.gardens_with_any_hits} 园命中；排除误配 ${literalIndex.counts.excluded_hits} 处）`);
const claimed = { hanzi: 12189, chars: 15383 };
if (totalHanzi !== claimed.hanzi || totalChars !== claimed.chars) {
  warnings.push(`《园冶》统计与 README 声明不一致：实测 ${totalHanzi}/${totalChars}，README 称 ${claimed.hanzi}/${claimed.chars}`);
  log(`  ⚠ 与 README 声明不一致：实测 ${totalHanzi}/${totalChars} vs README ${claimed.hanzi}/${claimed.chars}`);
}
if (warnings.length) {
  log(`  ⚠ warnings (${warnings.length}):`);
  for (const w of warnings.slice(0, 30)) log(`    - ${w}`);
  if (warnings.length > 30) log(`    … 其余见 manifest.json`);
} else {
  log('  warnings: 0');
}

// 回写 warnings 到 manifest（若在摘要阶段新增，如统计不一致）
if (warnings.length && manifest.warnings.length !== warnings.length) {
  manifest.warnings = warnings;
  writeJson(path.join(KB_DIR, 'manifest.json'), manifest);
}

function ensureText(p, text) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text, 'utf8');
}
