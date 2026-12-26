#!/usr/bin/env node
// knowledge/kb/tools/export.mjs — 把 KB 的已核验子集投影为前端可直接消费的 TS 模块（F0 导出层）
// 用法：
//   node knowledge/kb/tools/export.mjs            # 生成 src/data/kb.generated.ts + src/data/kb.views.generated.ts
//   node knowledge/kb/tools/export.mjs --check    # 只校验现有文件是否与重新渲染逐字节一致（exit 0/1）
// 特性：零依赖、确定性（无时间戳；遍历顺序固定；重复运行字节一致）；被 audit.mjs import 时无副作用。
// 两个产出文件：
//   1) kb.generated.ts        — 引文核验 / 园名·景点链接 / 原文与标题（F2 起）
//   2) kb.views.generated.ts  — F3/F4 视图层映射（拆解 anatomy / 纹样铺地 motifs / 工坊评语 / 机位出处）

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  REPO_ROOT, CORPUS_DIR, INDEX_DIR, KB_DIR,
  KB_VERSION, SCHEMA_VERSION,
  readText, readJson, readJsonl, normCjk, sha256, buildLiteralRecords,
} from './lib.mjs';

export const EXPORT_TS_PATH = path.join(REPO_ROOT, 'src/data/kb.generated.ts');
export const VIEWS_TS_PATH = path.join(REPO_ROOT, 'src/data/kb.views.generated.ts');

/** 条目 id → 展示标题（《园冶》段/图式/术语、《园道》、总论、开放典籍条目共用口径） */
function titleMapOf({ paragraphs, figures, glossary, yuandaoSections, generalEntries, classicEntries }) {
  const titleOf = new Map();
  for (const p of paragraphs) {
    const sub = p.subhead && p.subhead !== p.id ? `・${p.subhead}` : '';
    titleOf.set(p.id, `《园冶》${p.chapter}${sub}`);
  }
  for (const f of figures) titleOf.set(f.id, `《园冶》图式・${f.full_title}`);
  for (const t of glossary) titleOf.set(t.id, `《园冶》术语・${t.term}`);
  for (const s of yuandaoSections) titleOf.set(s.id, `《园道》${s.chapter ? s.chapter + '・' : ''}${s.title}`);
  for (const e of generalEntries) titleOf.set(e.id, `总论・${e.title}`);
  for (const e of classicEntries) {
    // 无小标题的条目：有分卷时用卷内段号（FSLJ-02-001 → 第 1 段），否则回退为条目 ID（如 GR-cltsq-001）
    const tail = e.heading || (e.division ? `第 ${Number(e.id.slice(-3))} 段` : e.id);
    titleOf.set(e.id, `《${e.work_title}》${e.division ? e.division + '・' : ''}${tail}`);
  }
  return titleOf;
}

function readCorpus() {
  return {
    paragraphs: readJsonl(path.join(CORPUS_DIR, 'yuanye.paragraphs.jsonl')),
    figures: readJsonl(path.join(CORPUS_DIR, 'yuanye.figures.jsonl')),
    glossary: readJsonl(path.join(CORPUS_DIR, 'yuanye.glossary.jsonl')),
    yuandaoSections: readJsonl(path.join(CORPUS_DIR, 'yuandao.sections.jsonl')),
    generalEntries: readJsonl(path.join(CORPUS_DIR, 'general.entries.jsonl')),
    classicEntries: readJsonl(path.join(CORPUS_DIR, 'classics.entries.jsonl')),
    gardens: readJsonl(path.join(CORPUS_DIR, 'gardens.jsonl')),
  };
}

/** 解析 src/data/officialLandmarks.ts 的 OFFICIAL_UNESCO9_LANDMARKS（不执行 TS，仅按格式逐行抽取） */
export function parseOfficialLandmarks() {
  const p = path.join(REPO_ROOT, 'src/data/officialLandmarks.ts');
  if (!fs.existsSync(p)) return [];
  const out = [];
  let inBlock = false;
  let gardenId = null;
  for (const line of readText(p).split('\n')) {
    if (/^export const OFFICIAL_UNESCO9_LANDMARKS/.test(line)) { inBlock = true; continue; }
    if (inBlock && /^export const /.test(line)) break;
    if (!inBlock) continue;
    let m = line.match(/^  ([A-Za-z0-9]+): \{$/);
    if (m) { gardenId = m[1]; continue; }
    m = line.match(/^      \{ name: '([^']+)'(?:, aliases: \[([^\]]*)\])?(?:, zone: '[^']*')? \},$/);
    if (m && gardenId) {
      const aliases = m[2] ? [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]) : [];
      out.push({ gardenId, name: m[1], aliases });
    }
  }
  return out;
}

/**
 * 景点级字面命中：景点正名/别名在语料记录中的原文子串命中。
 * 按 garden-aliases.json 的 landmark_exclusions 排除误配（泛称/他园同名，如「曲廊」「山水間」「藏書樓」）。
 * 返回 { links, exclusion_usage, original_hits }；audit.mjs 复用同一函数复核。
 */
export function buildLandmarkLinks({ literalRecords, aliasDoc }) {
  const exclusions = (aliasDoc?.landmark_exclusions || []).map((x, i) => ({ ...x, rule_index: i }));
  const usage = exclusions.map(() => 0);
  const normRecs = literalRecords.map((r) => ({ ...r, norm: normCjk(r.text) }));
  const links = {};
  let originalHits = 0;
  for (const lm of parseOfficialLandmarks()) {
    const terms = [...new Set([lm.name, ...(lm.aliases || [])].map((t) => normCjk(t)).filter((t) => t.length >= 2))];
    if (!terms.length) continue;
    const original = new Set();
    const editorial = new Set();
    for (const r of normRecs) {
      let hit = false;
      for (const t of terms) {
        if (!r.norm.includes(t)) continue;
        const rule = exclusions.find((x) => x.garden_id === lm.gardenId && x.landmark === lm.name
          && (!x.term || normCjk(x.term) === t) && (!x.entryId || x.entryId === r.id));
        if (rule) { usage[rule.rule_index] += 1; continue; }
        hit = true;
      }
      if (!hit) continue;
      (r.tier === 'original' ? original : editorial).add(r.id);
    }
    for (const id of original) editorial.delete(id);
    if (!original.size && !editorial.size) continue;
    links[`${lm.gardenId}:${lm.name}`] = { original: [...original].sort(), editorial: [...editorial].sort() };
    originalHits += original.size;
  }
  return {
    links,
    original_hits: originalHits,
    exclusion_usage: exclusions.map((x, i) => ({
      index: i, garden_id: x.garden_id, landmark: x.landmark, term: x.term || null,
      entryId: x.entryId || null, hits: usage[i], reason: x.reason,
    })),
  };
}

function bucketOfHits(hits) {
  const original = new Set();
  const editorial = new Set();
  for (const h of hits || []) (h.tier === 'original' ? original : editorial).add(h.id);
  for (const id of original) editorial.delete(id);
  return { original: [...original].sort(), editorial: [...editorial].sort() };
}

export function buildExportData() {
  const { paragraphs, figures, glossary, yuandaoSections, generalEntries, classicEntries, gardens } = readCorpus();
  const crossrefs = readJson(path.join(INDEX_DIR, 'crossrefs.json'));
  const gardensIndex = readJson(path.join(INDEX_DIR, 'gardens.json'));
  const citationsIndex = readJson(path.join(INDEX_DIR, 'citations.json'));

  // 1) COMPENDIUM_CITATIONS：key = compendium item id
  const citations = {};
  for (const c of citationsIndex.citations || []) {
    citations[c.target.ref] = {
      id: c.id,
      status: c.status,
      entryIds: [...(c.kb_refs || [])],
      attributionClaim: c.attribution_claim ?? null,
      note: c.attribution_note || '',
      segments: (c.segments || []).map((s) => ({ status: s.status, text: s.text, entryIds: [...(s.kb_refs || [])] })),
    };
  }

  // 2) GARDEN_KB_LINKS：key = 园名（正名）；curated = 编目关联，literal = 正名字面命中，alias = 别名字面命中
  const curatedAll = crossrefs.garden_mentions || {};
  const literalAll = crossrefs.garden_mentions_literal || {};
  const gardenLinks = {};
  for (const g of gardensIndex.gardens || []) {
    const cur = curatedAll[g.name];
    const lit = literalAll[g.name];
    const curatedIds = cur ? [...new Set([...(cur.paragraphs || []), ...(cur.sections || [])])].sort() : [];
    const literal = lit ? bucketOfHits(lit.name?.hits) : { original: [], editorial: [] };
    const alias = (lit?.aliases || [])
      .filter((a) => a.count > 0)
      .map((a) => ({ term: a.alias, ...bucketOfHits(a.hits) }));
    if (!curatedIds.length && !literal.original.length && !literal.editorial.length && !alias.length) continue;
    gardenLinks[g.name] = { gardenId: g.id, curated: curatedIds, literal, alias };
  }

  // 3) LANDMARK_KB_LINKS：key = `${gardenId}:${landmarkName}`；景点名/别名（归一后 ≥2 字）在语料中字面命中
  //    按 garden-aliases.json 的 landmark_exclusions 排除误配（泛称/他园同名）
  const aliasDoc = readJson(path.join(KB_DIR, 'garden-aliases.json'));
  const literalRecords = buildLiteralRecords({ paragraphs, figures, glossary, yuandaoSections, generalEntries, classicEntries });
  const landmarkLinks = buildLandmarkLinks({ literalRecords, aliasDoc }).links;

  // 4) 标题与原文（仅导出被引用到的条目）
  const titleOf = titleMapOf({ paragraphs, figures, glossary, yuandaoSections, generalEntries, classicEntries });

  const refIds = new Set();
  for (const c of Object.values(citations)) for (const id of c.entryIds) refIds.add(id);
  for (const g of Object.values(gardenLinks)) {
    for (const id of g.curated) refIds.add(id);
    for (const id of [...g.literal.original, ...g.literal.editorial]) refIds.add(id);
    for (const a of g.alias) for (const id of [...a.original, ...a.editorial]) refIds.add(id);
  }
  for (const b of Object.values(landmarkLinks)) for (const id of [...b.original, ...b.editorial]) refIds.add(id);
  const entryTitles = {};
  for (const id of [...refIds].sort()) entryTitles[id] = titleOf.get(id) || id;

  const paraById = new Map(paragraphs.map((p) => [p.id, p]));
  const clsById = new Map(classicEntries.map((e) => [e.id, e]));
  const quoteText = {};
  const citRefIds = [...new Set(Object.values(citations).flatMap((c) => c.entryIds))].sort();
  for (const id of citRefIds) {
    const t = paraById.get(id)?.original_clean || (clsById.get(id)?.paragraphs || []).join('\n');
    if (t) quoteText[id] = t;
  }
  // 4b) 园名/景点「原典原文」直述条目的原文（仅 original 层；供档案·古典依据与景点古典出处展示）
  const originalRefIds = new Set();
  for (const g of Object.values(gardenLinks)) {
    for (const id of g.literal.original) originalRefIds.add(id);
    for (const a of g.alias) for (const id of a.original) originalRefIds.add(id);
  }
  for (const b of Object.values(landmarkLinks)) for (const id of b.original) originalRefIds.add(id);
  for (const id of [...originalRefIds].sort()) {
    if (quoteText[id]) continue;
    const t = paraById.get(id)?.original_clean || (clsById.get(id)?.paragraphs || []).join('\n');
    if (t) quoteText[id] = t;
  }

  const meta = {
    kbVersion: KB_VERSION,
    schemaVersion: SCHEMA_VERSION,
    generatedBy: 'knowledge/kb/tools/export.mjs',
    deterministic: true,
    counts: {
      paragraphs: paragraphs.length,
      classicEntries: classicEntries.length,
      yuandaoSections: yuandaoSections.length,
      generalEntries: generalEntries.length,
      figures: figures.length,
      citations: Object.keys(citations).length,
      gardens: gardens.length,
      gardenLinks: Object.keys(gardenLinks).length,
      landmarkLinks: Object.keys(landmarkLinks).length,
      entryTitles: Object.keys(entryTitles).length,
      quoteTexts: Object.keys(quoteText).length,
    },
  };
  return { meta, entryTitles, quoteText, citations, gardenLinks, landmarkLinks };
}

export function renderKbGenerated() {
  const { meta, entryTitles, quoteText, citations, gardenLinks, landmarkLinks } = buildExportData();
  const j = (v) => JSON.stringify(v);
  const lines = [];
  lines.push(`// AUTO-GENERATED by knowledge/kb/tools/export.mjs from knowledge/kb (KB v${KB_VERSION}, schema v${SCHEMA_VERSION})`);
  lines.push('// DO NOT EDIT. Run `npm run kb:export` to regenerate; `npm run kb:export -- --check` verifies byte-exact sync.');
  lines.push('// 口径：citations 状态见 knowledge/kb/generated/citations.report.md；类型契约见 src/types/kb.ts。');
  lines.push('');
  lines.push('import type {');
  lines.push('  KbMeta,');
  lines.push('  KbCitation,');
  lines.push('  KbGardenLinks,');
  lines.push('  KbLandmarkLinks,');
  lines.push("} from '../types/kb';");
  lines.push('');
  lines.push(`export const KB_META: KbMeta = ${j(meta)};`);
  lines.push('');
  lines.push('export const KB_ENTRY_TITLES: Record<string, string> = {');
  for (const [k, v] of Object.entries(entryTitles)) lines.push(`  ${j(k)}: ${j(v)},`);
  lines.push('};');
  lines.push('');
  lines.push('export const KB_QUOTE_TEXT: Record<string, string> = {');
  for (const [k, v] of Object.entries(quoteText)) lines.push(`  ${j(k)}: ${j(v)},`);
  lines.push('};');
  lines.push('');
  lines.push('export const COMPENDIUM_CITATIONS: Record<string, KbCitation> = {');
  for (const [k, v] of Object.entries(citations)) lines.push(`  ${j(k)}: ${j(v)},`);
  lines.push('};');
  lines.push('');
  lines.push('export const GARDEN_KB_LINKS: Record<string, KbGardenLinks> = {');
  for (const [k, v] of Object.entries(gardenLinks)) lines.push(`  ${j(k)}: ${j(v)},`);
  lines.push('};');
  lines.push('');
  lines.push('export const LANDMARK_KB_LINKS: KbLandmarkLinks = {');
  for (const [k, v] of Object.entries(landmarkLinks)) lines.push(`  ${j(k)}: ${j(v)},`);
  lines.push('};');
  lines.push('');
  return lines.join('\n');
}

// ───────────────────────── F3/F4 视图层导出（kb.views.generated.ts） ─────────────────────────

/** 视图层数据：拆解映射 anatomy-map / 纹样铺地 design-motifs / 工坊评语 / 机位出处（仅导出被引用条目的标题与原文） */
export function buildViewsExportData() {
  const { paragraphs, figures, glossary, yuandaoSections, generalEntries, classicEntries } = readCorpus();
  const anatomy = readJson(path.join(KB_DIR, 'anatomy-map.json'));
  const motifs = readJson(path.join(KB_DIR, 'design-motifs.json'));
  const poetic = readJson(path.join(KB_DIR, 'poetic-quote-sources.json'));

  const refIds = new Set();
  const addRefs = (grouped) => { for (const refs of Object.values(grouped || {})) for (const r of refs || []) refIds.add(r.id); };
  addRefs(anatomy.layers); addRefs(anatomy.parts); addRefs(anatomy.kinds);
  addRefs(motifs.lattice); addRefs(motifs.paving);
  for (const q of motifs.studio_quotes || []) refIds.add(q.entry_id);
  for (const e of poetic.entries || []) refIds.add(e.entry_id);

  const titleOf = titleMapOf({ paragraphs, figures, glossary, yuandaoSections, generalEntries, classicEntries });
  const paraById = new Map(paragraphs.map((p) => [p.id, p]));
  const figById = new Map(figures.map((f) => [f.id, f]));
  const clsById = new Map(classicEntries.map((e) => [e.id, e]));
  const glsById = new Map(glossary.map((t) => [t.id, t]));
  const ydById = new Map(yuandaoSections.map((s) => [s.id, s]));
  const genById = new Map(generalEntries.map((e) => [e.id, e]));

  const entryTitles = {};
  const texts = {};
  for (const id of [...refIds].sort()) {
    entryTitles[id] = titleOf.get(id) || id;
    let text = '';
    if (paraById.has(id)) text = paraById.get(id).original_clean || '';
    else if (figById.has(id)) text = figById.get(id).description || figById.get(id).full_title || '';
    else if (clsById.has(id)) text = (clsById.get(id).paragraphs || []).join('\n');
    else if (glsById.has(id)) text = glsById.get(id).definition || '';
    else if (ydById.has(id)) text = ydById.get(id).topic || '';
    else if (genById.has(id)) text = genById.get(id).statement || '';
    if (text) texts[id] = text;
  }

  const mapRefs = (grouped) => {
    const out = {};
    for (const [k, refs] of Object.entries(grouped || {})) {
      out[k] = (refs || []).map((r) => ({ id: r.id, relation: r.relation, note: r.note || '' }));
    }
    return out;
  };
  const anatomyMap = { layers: mapRefs(anatomy.layers), parts: mapRefs(anatomy.parts), kinds: mapRefs(anatomy.kinds) };
  const motifMap = { lattice: mapRefs(motifs.lattice), paving: mapRefs(motifs.paving) };
  const studioQuotes = (motifs.studio_quotes || []).map((q) => ({ entryId: q.entry_id, note: q.note || '' }));
  const poeticSources = {};
  for (const e of poetic.entries || []) {
    poeticSources[e.quote] = { entryId: e.entry_id, ...(e.note ? { note: e.note } : {}) };
  }
  const meta = {
    kbVersion: KB_VERSION,
    schemaVersion: SCHEMA_VERSION,
    generatedBy: 'knowledge/kb/tools/export.mjs',
    deterministic: true,
    counts: {
      entryTitles: Object.keys(entryTitles).length,
      texts: Object.keys(texts).length,
      anatomyLayers: Object.keys(anatomyMap.layers).length,
      anatomyParts: Object.keys(anatomyMap.parts).length,
      anatomyKinds: Object.keys(anatomyMap.kinds).length,
      motifLattice: Object.keys(motifMap.lattice).length,
      motifPaving: Object.keys(motifMap.paving).length,
      studioQuotes: studioQuotes.length,
      poeticQuoteSources: Object.keys(poeticSources).length,
    },
  };
  return { meta, entryTitles, texts, anatomyMap, motifMap, studioQuotes, poeticSources };
}

export function renderKbViewsGenerated() {
  const { meta, entryTitles, texts, anatomyMap, motifMap, studioQuotes, poeticSources } = buildViewsExportData();
  const j = (v) => JSON.stringify(v);
  const lines = [];
  lines.push(`// AUTO-GENERATED by knowledge/kb/tools/export.mjs from knowledge/kb (KB v${KB_VERSION}, schema v${SCHEMA_VERSION})`);
  lines.push('// DO NOT EDIT. Run `npm run kb:export` to regenerate; `npm run kb:export -- --check` verifies byte-exact sync.');
  lines.push('// 口径：F3/F4 视图层映射（拆解 / 纹样铺地与工坊评语 / 机位出处）；relation=related 须在 UI 标注「相关」；类型契约见 src/types/kb.ts。');
  lines.push('');
  lines.push('import type {');
  lines.push('  KbViewsMeta,');
  lines.push('  KbAnatomyMap,');
  lines.push('  KbMotifMap,');
  lines.push('  KbStudioQuote,');
  lines.push('  KbPoeticQuoteSource,');
  lines.push("} from '../types/kb';");
  lines.push('');
  lines.push(`export const KB_VIEW_META: KbViewsMeta = ${j(meta)};`);
  lines.push('');
  lines.push('export const KB_VIEW_ENTRY_TITLES: Record<string, string> = {');
  for (const [k, v] of Object.entries(entryTitles)) lines.push(`  ${j(k)}: ${j(v)},`);
  lines.push('};');
  lines.push('');
  lines.push('export const KB_VIEW_TEXTS: Record<string, string> = {');
  for (const [k, v] of Object.entries(texts)) lines.push(`  ${j(k)}: ${j(v)},`);
  lines.push('};');
  lines.push('');
  lines.push('export const ANATOMY_KB_MAP: KbAnatomyMap = {');
  lines.push('  layers: {');
  for (const [k, v] of Object.entries(anatomyMap.layers)) lines.push(`    ${j(k)}: ${j(v)},`);
  lines.push('  },');
  lines.push('  parts: {');
  for (const [k, v] of Object.entries(anatomyMap.parts)) lines.push(`    ${j(k)}: ${j(v)},`);
  lines.push('  },');
  lines.push('  kinds: {');
  for (const [k, v] of Object.entries(anatomyMap.kinds)) lines.push(`    ${j(k)}: ${j(v)},`);
  lines.push('  },');
  lines.push('};');
  lines.push('');
  lines.push('export const MOTIF_KB_MAP: KbMotifMap = {');
  lines.push('  lattice: {');
  for (const [k, v] of Object.entries(motifMap.lattice)) lines.push(`    ${j(k)}: ${j(v)},`);
  lines.push('  },');
  lines.push('  paving: {');
  for (const [k, v] of Object.entries(motifMap.paving)) lines.push(`    ${j(k)}: ${j(v)},`);
  lines.push('  },');
  lines.push('};');
  lines.push('');
  lines.push('export const STUDIO_QUOTES: KbStudioQuote[] = [');
  for (const q of studioQuotes) lines.push(`  ${j(q)},`);
  lines.push('];');
  lines.push('');
  lines.push('export const POETIC_QUOTE_SOURCES: Record<string, KbPoeticQuoteSource> = {');
  for (const [k, v] of Object.entries(poeticSources)) lines.push(`  ${j(k)}: ${j(v)},`);
  lines.push('};');
  lines.push('');
  return lines.join('\n');
}

export function checkExport() {
  const specs = [
    { path: EXPORT_TS_PATH, render: renderKbGenerated },
    { path: VIEWS_TS_PATH, render: renderKbViewsGenerated },
  ];
  const files = specs.map(({ path: p, render }) => {
    const expected = render();
    const exists = fs.existsSync(p);
    const actual = exists ? fs.readFileSync(p, 'utf8') : null;
    return {
      path: p,
      relPath: path.relative(REPO_ROOT, p),
      ok: exists && actual === expected,
      exists,
      bytes: Buffer.byteLength(expected),
      sha256: sha256(expected),
      actualSha256: actual == null ? null : sha256(actual),
    };
  });
  // 兼容旧调用：顶层保留第一个文件的 bytes/sha256/exists
  return { ok: files.every((f) => f.ok), files, ...files[0] };
}

function main() {
  const check = process.argv.includes('--check');
  if (check) {
    const res = checkExport();
    if (res.ok) {
      for (const f of res.files) {
        console.log(`✓ kb:export --check PASS：${f.relPath} 与 KB 重渲染逐字节一致（${f.bytes} B，sha256 ${f.sha256.slice(0, 12)}…）`);
      }
      process.exit(0);
    }
    for (const f of res.files.filter((x) => !x.ok)) {
      console.error(`✗ kb:export --check FAIL：${f.relPath} ${f.exists ? '与 KB 重渲染不一致（请运行 npm run kb:export）' : '不存在（请运行 npm run kb:export）'}（期望 ${f.bytes} B ${f.sha256.slice(0, 12)}… / 实际 ${f.actualSha256 ? f.actualSha256.slice(0, 12) + '…' : '缺失'}）`);
    }
    process.exit(1);
  }
  const text = renderKbGenerated();
  fs.mkdirSync(path.dirname(EXPORT_TS_PATH), { recursive: true });
  fs.writeFileSync(EXPORT_TS_PATH, text, 'utf8');
  const bytes = Buffer.byteLength(text);
  const data = buildExportData();
  console.log(`✓ 已生成 ${path.relative(REPO_ROOT, EXPORT_TS_PATH)}：${bytes} B（${(bytes / 1024).toFixed(1)} KB），sha256 ${sha256(text).slice(0, 12)}…`);
  console.log(`  引文 ${data.meta.counts.citations} ｜ 园名链接 ${data.meta.counts.gardenLinks} ｜ 景点链接 ${data.meta.counts.landmarkLinks} ｜ 标题 ${data.meta.counts.entryTitles} ｜ 原文 ${data.meta.counts.quoteTexts}`);
  const viewsText = renderKbViewsGenerated();
  fs.writeFileSync(VIEWS_TS_PATH, viewsText, 'utf8');
  const vbytes = Buffer.byteLength(viewsText);
  const vdata = buildViewsExportData();
  console.log(`✓ 已生成 ${path.relative(REPO_ROOT, VIEWS_TS_PATH)}：${vbytes} B（${(vbytes / 1024).toFixed(1)} KB），sha256 ${sha256(viewsText).slice(0, 12)}…`);
  console.log(`  标题 ${vdata.meta.counts.entryTitles} ｜ 原文 ${vdata.meta.counts.texts} ｜ 拆解 ${vdata.meta.counts.anatomyLayers} 层/${vdata.meta.counts.anatomyParts} 构件/${vdata.meta.counts.anatomyKinds} 形制 ｜ 纹样 ${vdata.meta.counts.motifLattice} 铺地 ${vdata.meta.counts.motifPaving} ｜ 评语 ${vdata.meta.counts.studioQuotes} ｜ 机位出处 ${vdata.meta.counts.poeticQuoteSources}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
