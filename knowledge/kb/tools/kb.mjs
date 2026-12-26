#!/usr/bin/env node
// knowledge/kb/tools/kb.mjs — 知识库查询 CLI（只读，零依赖）
// 用法：node knowledge/kb/tools/kb.mjs <command> [args]
//   stats
//   search <query> [--type T] [--limit N] [--json]
//   get <id> [--json]
//   related <id> [--json]
//   garden <名称|id> [--json]                      # 编目 / 字面（正名+别名）/ 误配排除
//   quote <CIT-xxx|compendium-id|名称> [--json]    # 引文核验登记（citations.json）
//   module <code|all> [--json]
//   list <chapters|paragraphs|glossary|figures|yuandao|general|backlog|gardens|classics|classic-entries|open|citations> [--work W] [--status S] [--array A] [--json]
//   audit [--json]

import fs from 'node:fs';
import path from 'node:path';
import {
  KB_DIR, CORPUS_DIR, INDEX_DIR, GENERATED_DIR, KNOWLEDGE_DIR,
  readJson, readJsonl, readText, tokenize, foldLatin,
} from './lib.mjs';

// 管道关闭（如 | head）时安静退出，避免 EPIPE 堆栈
process.stdout.on('error', (err) => { if (err.code === 'EPIPE') process.exit(0); });

const argv = process.argv.slice(2);
const cmd = argv[0];
// 参数解析：支持 --key=value 与 --key value（仅 type / limit / work / status / array 取值），其余 --flag 为布尔
const VALUE_FLAGS = new Set(['type', 'limit', 'work', 'status', 'array']);
const rest = [];
const flags = {};
{
  const a = argv.slice(1);
  for (let i = 0; i < a.length; i++) {
    const tok = a[i];
    if (!tok.startsWith('--')) { rest.push(tok); continue; }
    const eq = tok.indexOf('=');
    if (eq >= 0) { flags[tok.slice(2, eq)] = tok.slice(eq + 1); continue; }
    const key = tok.slice(2);
    const next = a[i + 1];
    if (VALUE_FLAGS.has(key) && next !== undefined && !next.startsWith('--')) { flags[key] = next; i++; }
    else flags[key] = true;
  }
}
const JSON_OUT = !!flags.json;

let cache = null;
function load() {
  if (cache) return cache;
  const yuandao = readJsonl(path.join(CORPUS_DIR, 'yuandao.sections.jsonl'));
  const chapters = readJsonl(path.join(CORPUS_DIR, 'yuanye.chapters.jsonl'));
  const paragraphs = readJsonl(path.join(CORPUS_DIR, 'yuanye.paragraphs.jsonl'));
  const glossary = readJsonl(path.join(CORPUS_DIR, 'yuanye.glossary.jsonl'));
  const figures = readJsonl(path.join(CORPUS_DIR, 'yuanye.figures.jsonl'));
  const general = readJsonl(path.join(CORPUS_DIR, 'general.entries.jsonl'));
  const backlog = readJsonl(path.join(CORPUS_DIR, 'backlog.books.jsonl'));
  const gardens = readJsonl(path.join(CORPUS_DIR, 'gardens.jsonl'));
  const classicWorks = readJsonl(path.join(CORPUS_DIR, 'classics.works.jsonl'));
  const classicEntries = readJsonl(path.join(CORPUS_DIR, 'classics.entries.jsonl'));
  const openResources = readJsonl(path.join(CORPUS_DIR, 'open.resources.jsonl'));
  cache = {
    manifest: readJson(path.join(KB_DIR, 'manifest.json')),
    ontology: readJson(path.join(KB_DIR, 'ontology.json')),
    sources: readJson(path.join(KB_DIR, 'sources.json')).sources,
    modules: readJson(path.join(KB_DIR, 'modules.json')),
    yuandao, chapters, paragraphs, glossary, figures, general, backlog, gardens,
    classicWorks, classicEntries, openResources,
    chaptersById: new Map(chapters.map((x) => [x.id, x])),
    paragraphsById: new Map(paragraphs.map((x) => [x.id, x])),
    glossaryById: new Map(glossary.map((x) => [x.id, x])),
    figuresById: new Map(figures.map((x) => [x.id, x])),
    yuandaoById: new Map(yuandao.map((x) => [x.id, x])),
    generalById: new Map(general.map((x) => [x.id, x])),
    backlogById: new Map(backlog.map((x) => [x.id, x])),
    gardensByName: new Map(gardens.map((x) => [x.name, x])),
    gardensById: new Map(gardens.map((x) => [x.id, x])),
    sourcesById: new Map(readJson(path.join(KB_DIR, 'sources.json')).sources.map((x) => [x.id, x])),
    classicWorksById: new Map(classicWorks.map((x) => [x.id, x])),
    classicEntriesById: new Map(classicEntries.map((x) => [x.id, x])),
    openById: new Map(openResources.map((x) => [x.id, x])),
    crossrefs: readJson(path.join(INDEX_DIR, 'crossrefs.json')),
    gardensIndex: readJson(path.join(INDEX_DIR, 'gardens.json')),
    search: readJson(path.join(INDEX_DIR, 'search.json')),
    citationsIndex: fs.existsSync(path.join(INDEX_DIR, 'citations.json'))
      ? readJson(path.join(INDEX_DIR, 'citations.json'))
      : readJson(path.join(KB_DIR, 'citations.json')),
    aliasDoc: fs.existsSync(path.join(KB_DIR, 'garden-aliases.json'))
      ? readJson(path.join(KB_DIR, 'garden-aliases.json'))
      : { aliases: [], mention_exclusions: [] },
  };
  return cache;
}

const out = (s = '') => process.stdout.write(s + '\n');
const trunc = (s, n = 90) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

function docText(d, D) {
  switch (d.type) {
    case 'yuanye.chapter': { const c = D.chaptersById.get(d.id); return `${c.title_full}\n${c.key_points_md}\n${c.examples.map((e) => `${e.principle} ${e.examples} ${e.analysis}`).join('\n')}`; }
    case 'yuanye.paragraph': { const p = D.paragraphsById.get(d.id); return `${p.chapter} ${p.subhead || ''}\n${p.original_clean}\n${p.vernacular || ''}`; }
    case 'yuanye.glossary': { const t = D.glossaryById.get(d.id); return `${t.term} ${t.simplified} ${t.pinyin} ${t.category}\n${t.definition}`; }
    case 'yuanye.figure': { const f = D.figuresById.get(d.id); return `${f.full_title} ${f.original_caption} ${f.series_title} ${f.category} ${f.original_notes} ${f.description}`; }
    case 'yuandao.section': { const s = D.yuandaoById.get(d.id); return `${s.chapter || ''} ${s.title}\n${s.topic}\n${s.points.map((p) => p.text).join('\n')}\n${s.notes || ''}`; }
    case 'general.entry': { const e = D.generalById.get(d.id); return `${e.title} ${e.domain}\n${e.statement}\n${e.detail}`; }
    case 'backlog.book': { const b = D.backlogById.get(d.id); return `${b.title} ${b.author || ''} ${b.edition || ''} ${b.value || ''}`; }
    case 'garden.record': {
      const name = d.id.replace(/^G:/, ''); const g = D.gardensByName.get(name);
      return `${g.name} ${g.pinyin || ''} ${g.district || ''} ${g.era || ''} ${g.heritageLevel || ''} ${g.tier}`;
    }
    case 'classic.work': { const w = D.classicWorksById.get(d.id); return `${w.title} ${w.author} ${w.edition}\n${w.description}\n${w.scope_note || ''}`; }
    case 'classic.entry': { const e = D.classicEntriesById.get(d.id); return `${e.work_title} ${e.division || ''} ${e.chapter || ''} ${e.heading || ''}\n${e.paragraphs.join('\n')}`; }
    case 'open.resource': { const r = D.openById.get(d.id); return `${r.title} ${r.category} ${r.status} ${r.license}\n${r.notes || ''}`; }
    default: return d.title;
  }
}

function cmdStats() {
  const D = load();
  if (JSON_OUT) { console.log(JSON.stringify({ manifest: D.manifest.counts, yuanye_totals: D.manifest.yuanye_totals, warnings: D.manifest.warnings }, null, 2)); return; }
  out(readText(path.join(GENERATED_DIR, 'kb-stats.md')).trim());
  if (D.manifest.warnings?.length) {
    out('\n## 构建告警');
    D.manifest.warnings.forEach((w) => out(`- ${w}`));
  }
}

function cmdSearch() {
  const D = load();
  const q = rest.join(' ').trim();
  if (!q) { out('用法：kb.mjs search <query> [--type T] [--limit N] [--json]'); process.exit(2); }
  const limit = Number(flags.limit || 10);
  const typeFilter = flags.type || null;
  const qTokens = [...new Set(tokenize(q))];
  const docs = D.search.docs;
  let cand = new Set();
  for (const t of qTokens) for (const i of D.search.postings[t] || []) cand.add(i);
  // 整串子串回退（拉丁文本按 foldLatin 折叠后比对；漢字/假名原樣）
  const ql = foldLatin(q);
  if (cand.size === 0) {
    docs.forEach((d, i) => { if (foldLatin(docText(d, D)).includes(ql) || foldLatin(d.title).includes(ql)) cand.add(i); });
  }
  const scored = [];
  for (const i of cand) {
    const d = docs[i];
    if (typeFilter && !d.type.startsWith(typeFilter) && d.type !== typeFilter) continue;
    const text = docText(d, D);
    const tl = foldLatin(text);
    const titleL = foldLatin(d.title);
    let matched = 0;
    for (const t of qTokens) {
      if (tl.includes(t)) matched++;
    }
    // 整串命中加分
    const phraseHit = tl.includes(ql) ? 8 : 0;
    const titleHit = (titleL.includes(ql) ? 6 : 0) + qTokens.filter((t) => titleL.includes(t)).length * 2;
    const firstPos = tl.indexOf(ql) >= 0 ? tl.indexOf(ql) : (tl.indexOf(qTokens[0] || q) >= 0 ? tl.indexOf(qTokens[0] || q) : 0);
    const score = matched * 3 + phraseHit + titleHit;
    if (score <= 0) continue;
    const start = Math.max(0, firstPos - 22);
    const snippet = (start > 0 ? '…' : '') + text.slice(start, start + 84).replace(/\s+/g, ' ').trim() + '…';
    scored.push({ id: d.id, type: d.type, title: d.title, score, snippet });
  }
  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const top = scored.slice(0, limit);
  if (JSON_OUT) { console.log(JSON.stringify({ query: q, tokens: qTokens, total: scored.length, results: top }, null, 2)); return; }
  out(`搜索「${q}」：命中 ${scored.length} 条，显示前 ${top.length} 条`);
  top.forEach((r, k) => {
    out(`${String(k + 1).padStart(2)}. [${r.type}] ${r.id} — ${r.title}  (score ${r.score})`);
    out(`    ${r.snippet}`);
  });
}

function renderPara(id, D) {
  const p = D.paragraphsById.get(id);
  out(`原文[${p.id}]（${p.volume}・${p.chapter}${p.subhead ? '・' + p.subhead : ''}）`);
  out(p.original_clean);
  if (p.collation?.length) { out('校记：'); p.collation.forEach((c) => out('  - ' + c)); }
  out('白话（本库原创）：' + (p.vernacular || '（无）'));
}

function cmdGet() {
  const D = load();
  let id = rest[0];
  if (!id) { out('用法：kb.mjs get <id>'); process.exit(2); }
  if (id.startsWith('YY-') && id.length === 8 && D.gardensByName.has(id)) { return cmdGarden(); }
  if (/^YY-\d{2}$/.test(id)) id = id.replace('YY-', 'YYC-');

  if (D.paragraphsById.has(id)) {
    const p = D.paragraphsById.get(id);
    if (JSON_OUT) {
      const terms = (D.crossrefs.paragraph_terms[id] || []).map((t) => D.glossaryById.get(t));
      const sections = (D.crossrefs.paragraph_sections[id] || []).map((s) => D.yuandaoById.get(s));
      const gm = Object.entries(D.crossrefs.garden_mentions).filter(([, m]) => m.paragraphs.includes(id)).map(([n]) => n);
      console.log(JSON.stringify({ ...p, terms, sections, gardens: gm }, null, 2)); return;
    }
    out(`■ ${p.id} ｜ ${p.volume}・${p.chapter}${p.subhead ? '・' + p.subhead : ''}`);
    out('');
    out('【原文】');
    out(p.original);
    if (p.collation?.length) { out('\n【校记】'); p.collation.forEach((c) => out('  - ' + c)); }
    out('\n【白话释义（本库原创）】');
    out(p.vernacular || '（无）');
    const terms = (D.crossrefs.paragraph_terms[id] || []).map((t) => D.glossaryById.get(t));
    if (terms.length) { out('\n【相关术语】'); terms.forEach((t) => out(`  - ${t.id} ${t.term}：${trunc(t.definition, 60)}`)); }
    const sections = (D.crossrefs.paragraph_sections[id] || []).map((s) => D.yuandaoById.get(s));
    if (sections.length) { out('\n【相关《园道》节条目】'); sections.forEach((s) => out(`  - ${s.id} ${s.chapter}・${s.title}（${s.coverage}）`)); }
    const chFigs = D.crossrefs.chapter_figures[p.chapter_id] || [];
    if (chFigs.length) out(`\n【同篇图式】${chFigs[0]} … ${chFigs[chFigs.length - 1]}（共 ${chFigs.length} 幅）`);
    return;
  }
  if (D.chaptersById.has(id)) {
    const c = D.chaptersById.get(id);
    if (JSON_OUT) { console.log(JSON.stringify({ ...c, figures: D.crossrefs.chapter_figures[id] || [], terms: D.crossrefs.chapter_terms[id] || [] }, null, 2)); return; }
    out(`■ ${c.id} ｜《園冶》${c.volume}・${c.title}（${c.pages || '页码待核'}）`);
    out(`段数 ${c.para_count}（${c.paragraphs[0]} … ${c.paragraphs[c.paragraphs.length - 1]}）｜原文纯汉字 ${c.original_hanzi}｜含标点字元 ${c.original_chars}｜实例 ${c.examples.length} 行｜校记 ${c.collation_notes.length} 条｜图式 ${(D.crossrefs.chapter_figures[id] || []).length} 幅`);
    out('\n【核心要点】\n' + c.key_points_md);
    if (c.examples.length) {
      out('\n【苏州园林实例对照】');
      c.examples.forEach((e, i) => out(`${i + 1}. ${e.examples} — 对应 ${e.refs.join('、')}\n   ${trunc(e.analysis, 150)}`));
    }
    if (c.collation_notes.length) { out('\n【校记】'); c.collation_notes.forEach((n) => out('  - ' + n.text)); }
    const figs = D.crossrefs.chapter_figures[id] || [];
    if (figs.length) out(`\n【图式】${figs[0]} … ${figs[figs.length - 1]}（共 ${figs.length} 幅；kb list figures --json 可查全部）`);
    return;
  }
  if (D.glossaryById.has(id)) {
    const t = D.glossaryById.get(id);
    if (JSON_OUT) { console.log(JSON.stringify(t, null, 2)); return; }
    out(`■ ${t.id} ｜${t.term}${t.simplified && t.simplified !== t.term ? '（' + t.simplified + '）' : ''} ｜ ${t.pinyin} ｜ ${t.category}`);
    out('\n【原创释义】\n' + t.definition);
    out('\n【原典出处】');
    t.paragraphs.forEach((pid) => { const p = D.paragraphsById.get(pid); out(`  - ${pid}（${p ? p.chapter : '?'}）：${p ? trunc(p.original_clean, 46) : ''}`); });
    return;
  }
  if (D.figuresById.has(id)) {
    const f = D.figuresById.get(id);
    if (JSON_OUT) { console.log(JSON.stringify(f, null, 2)); return; }
    out(`■ ${f.id} ｜${f.full_title}（${f.category}）`);
    out(`卷次/篇：${f.volume}・${f.chapter} ｜ 系列：${f.series_title}`);
    if (f.original_caption) out(`原刊题名：${f.original_caption}`);
    if (f.original_notes) out(`原刊题记：${f.original_notes}`);
    out('\n【形制描述（本库原创）】\n' + f.description);
    out(`\n图像：knowledge/${f.local_image}`);
    out(`许可：${f.license_status}`);
    return;
  }
  if (D.yuandaoById.has(id)) {
    const s = D.yuandaoById.get(id);
    if (JSON_OUT) { console.log(JSON.stringify(s, null, 2)); return; }
    out(`■ ${s.id} ｜${s.chapter_no === 0 ? '卷首' : s.chapter_no >= 10 ? '书末' : '第' + s.chapter_no + '章'}・${s.title}`);
    out(`覆盖层级：${s.coverage} ｜ 目录核验：${s.verification.outline} ｜ 内容核验：${s.verification.content}`);
    if (s.title_variants?.length) out(`题名异文：${s.title_variants.join('；')}`);
    out('\n【定位】\n' + s.topic);
    if (s.points?.length) {
      out('\n【公开资料支撑的要点（非原书正文）】');
      s.points.forEach((p) => out(`  - [${p.source}${p.level ? '·' + p.level : ''}] ${p.text}`));
    }
    const refs = [];
    if (s.yuanye_refs.length) refs.push('园冶段：' + s.yuanye_refs.join('、'));
    if (s.figure_refs.length) refs.push('图式：' + s.figure_refs.join('、'));
    if (s.glossary_refs.length) refs.push('术语：' + s.glossary_refs.map((t) => `${t} ${D.glossaryById.get(t)?.term || ''}`).join('、'));
    if (s.garden_refs.length) refs.push('园林：' + s.garden_refs.join('、'));
    if (s.module_refs.length) refs.push('模块：' + s.module_refs.join('、'));
    if (s.compendium_refs.length) refs.push('图谱数组：' + s.compendium_refs.join('、'));
    if (refs.length) out('\n【主题映射（编者建立，非原书引用）】\n  ' + refs.join('\n  '));
    if (s.notes) out('\n【说明】\n' + s.notes);
    out('\n【来源】' + s.sources.map((x) => `${x}（${D.sourcesById.get(x)?.title || ''}）`).join('；'));
    return;
  }
  if (D.generalById.has(id)) {
    const e = D.generalById.get(id);
    if (JSON_OUT) { console.log(JSON.stringify(e, null, 2)); return; }
    out(`■ ${e.id} ｜${e.domain}・${e.title}（verification: ${e.verification}）`);
    out('\n【表述】\n' + e.statement);
    out('\n【展开】\n' + e.detail);
    if (e.yuanye_refs.length) out('\n【引用原典段】' + e.yuanye_refs.join('、'));
    out('\n【来源】' + e.sources.join('、'));
    return;
  }
  if (D.backlogById.has(id)) {
    const b = D.backlogById.get(id);
    if (JSON_OUT) { console.log(JSON.stringify(b, null, 2)); return; }
    out(`■ ${b.id} ｜[${b.grade}] ${b.title}（${b.section}）`);
    out(`作者：${b.author || '—'}｜版本：${b.edition || '—'}｜年代：${b.date || '—'}`);
    out(`版权：${b.copyright_raw}`);
    out(`模块：${b.module_refs.join('、') || b.modules_text || '—'}`);
    out(`价值：${b.value || '—'}`);
    if (b.open_sources.length) { out('公开来源：'); b.open_sources.forEach((x) => out('  - ' + x)); }
    return;
  }
  if (D.classicEntriesById.has(id)) {
    const e = D.classicEntriesById.get(id);
    const w = D.classicWorksById.get(e.work);
    if (JSON_OUT) { console.log(JSON.stringify({ ...e, work_record: { id: w.id, title: w.title, namespace: w.namespace, edition: w.edition, license: w.license } }, null, 2)); return; }
    const divLabel = e.division ? `${e.division}${e.division_topic ? '·' + e.division_topic : ''}` : null;
    const loc = [e.work_title, divLabel, e.heading].filter(Boolean).join('・');
    out(`■ ${e.id} ｜${loc}（${e.kind}${e.attribution ? '；' + e.attribution : ''}）`);
    const pg = w.pages.find((p) => p.slug === e.source_slug);
    const pgLabel = pg
      ? (w.source_kind === 'global' ? `${pg.title}（${pg.site}，sha256 ${String(pg.sha256).slice(0, 12)}…）` : `${pg.title} rev ${pg.revid}`)
      : e.source_slug;
    out(`來源：${w.language === 'zh' ? `《${w.title}》` : w.title} ${w.edition} ｜ 頁 ${pgLabel} ｜ ${w.license}`);
    out(`字數：${w.language === 'zh' ? `${e.hanzi_count} 漢字（含標點 ${e.char_count} 字元）` : w.language === 'ja' ? `${e.hanzi_count} 漢字 / ${e.char_count} 字元` : `${e.char_count} 字元`}`);
    if (e.skchar_variants && e.skchar_variants.length) out(`SKchar 描述字代錄：${e.skchar_variants.map((v) => `${v.code}→${v.char}`).join('、')}`);
    if (e.skchar_placeholders && e.skchar_placeholders.length) out(`SKchar 缺字佔位 〓：${e.skchar_placeholders.map((v) => `${v.code}（${v.desc}）`).join('、')}`);
    if (e.pua_placeholders && e.pua_placeholders.length) out(`PUA 私有區佔位 〓：${e.pua_placeholders.map((v) => (typeof v === 'string' ? v : `${v.code || ''}${v.desc ? '（' + v.desc + '）' : ''}`)).join('、')}`);
    if (e.gaiji_placeholders && e.gaiji_placeholders.length) out(`青空文庫外字佔位 〓：${e.gaiji_placeholders.join('、')}`);
    if (e.gaiji_resolved && e.gaiji_resolved.length) out(`青空文庫外字還原：${e.gaiji_resolved.map((v) => `${v.desc}→${v.char}（U+${String(v.codepoint).replace(/^U\+/i, '')}）`).join('、')}`);
    out(`\n【原文（${w.source_kind === 'global' ? '多語言快照照錄' : '維基文庫快照照錄'}）】`);
    e.paragraphs.forEach((p) => out(p));
    return;
  }
  if (D.classicWorksById.has(id)) {
    const w = D.classicWorksById.get(id);
    const entries = D.classicEntries.filter((e) => e.work === id);
    if (JSON_OUT) { console.log(JSON.stringify({ ...w, entries: entries.map((e) => ({ id: e.id, heading: e.heading, kind: e.kind, hanzi_count: e.hanzi_count })) }, null, 2)); return; }
    out(`■ ${w.namespace} ｜${w.language === 'zh' ? `《${w.title}》` : w.title}｜ ${w.author}（${w.times || ''}）`);
    out(`語言：${w.language}（${w.script}）｜ 來源類型：${w.source_kind}`);
    out(`版本：${w.edition}`);
    out(`條目 ${w.entry_count} ｜ 純漢字 ${w.hanzi_count} ｜ 含標點字元 ${w.char_count} ｜ 來源 ${w.pages.length} 頁`);
    out(`許可：${w.license} ｜ 核驗 ${w.verification} ｜ 版權 ${w.copyright}${w.quality_flag ? ` ｜ 質量標記：${w.quality_flag}` : ''}`);
    if (w.description) out('\n【內容】\n' + w.description);
    if (w.scope_note) out('\n【收錄範圍】\n' + w.scope_note);
    if (w.quality_note) out('\n【質量說明】\n' + w.quality_note);
    if (w.skchar) out(`\n【SKchar 生僻字】${w.skchar.occurrences} 處（本字 ${w.skchar.resolved} / 描述字代 ${w.skchar.substituted} / 〓 佔位 ${w.skchar.placeholder}）`);
    if (w.gaiji) out(`\n【青空文庫外字】${w.gaiji.occurrences} 處（碼位還原 ${w.gaiji.resolved} / 〓 佔位 ${w.gaiji.placeholder}）`);
    if (w.divisions && w.divisions.length) {
      out('\n【卷/部門】');
      w.divisions.forEach((d) => out(`  - ${d.label}${d.topic || d.chapter ? ' ' + (d.topic || d.chapter) : ''}：${d.entry_count} 條`));
    }
    if (entries.length) out(`\n【條目】${entries[0].id} … ${entries[entries.length - 1].id}（共 ${entries.length} 條；kb list classic-entries --work ${w.id} 查全部，kb get <ID> 取原文）`);
    if (w.notes && w.notes.length) { out('\n【註】'); w.notes.forEach((n) => out('  - ' + n)); }
    out('\n【來源頁】');
    w.pages.forEach((pg) => out(w.source_kind === 'global'
      ? `  - ${pg.slug} ｜ ${pg.title} ｜ ${pg.site} ｜ sha256 ${String(pg.sha256).slice(0, 12)}… ｜ ${pg.url}`
      : `  - ${pg.slug} ｜ ${pg.title} ｜ rev ${pg.revid} ｜ ${pg.oldid_url}`));
    return;
  }
  if (D.openById.has(id)) {
    const r = D.openById.get(id);
    if (JSON_OUT) { console.log(JSON.stringify(r, null, 2)); return; }
    out(`■ ${r.id} ｜${r.title}（${r.category} / ${r.status}）`);
    out(`許可：${r.license}（license_class: ${r.license_class}）`);
    out(`URL：${r.url}`);
    out(`\n【依據】\n${r.evidence}`);
    if (r.notes) out(`\n【說明】\n${r.notes}`);
    if (r.collation_record) out(`\n【對校記錄】${r.collation_record}（見 knowledge/kb/collations.json）`);
    if ((r.kb_refs && r.kb_refs.sources && r.kb_refs.sources.length) || (r.kb_refs && r.kb_refs.works && r.kb_refs.works.length)) out(`\n【關聯】${[...(r.kb_refs.sources || []), ...(r.kb_refs.works || [])].join('、')}`);
    return;
  }
  out(`未找到 ID：${id}（提示：段 YY-05-01；篇 YYC-05 或 YY-05；术语 YYG-001；图式 YYF-wuyu-001；园道 YD-05-02；总论 CNG-001；书目 BK-001；典籍条目 CWZ-01-001 / XQOJ-JS-02-006 / YLSP-01-004 / GR-lymyj-002；典籍作品 changwuzhi 等；开放资源 OR-001；园林用 garden 命令）`);
  process.exit(1);
}

function cmdRelated() {
  const D = load();
  const id = rest[0];
  if (!id) { out('用法：kb.mjs related <id>'); process.exit(2); }
  const res = { id };
  if (D.paragraphsById.has(id)) {
    res.terms = (D.crossrefs.paragraph_terms[id] || []).map((t) => ({ id: t, term: D.glossaryById.get(t)?.term }));
    res.sections = (D.crossrefs.paragraph_sections[id] || []).map((s) => ({ id: s, title: D.yuandaoById.get(s)?.title }));
    res.gardens = Object.entries(D.crossrefs.garden_mentions).filter(([, m]) => m.paragraphs.includes(id)).map(([n]) => n);
    res.chapter = D.paragraphsById.get(id).chapter_id;
    res.figures = D.crossrefs.chapter_figures[res.chapter] || [];
  } else if (D.yuandaoById.has(id)) {
    const s = D.yuandaoById.get(id);
    res.paragraphs = s.yuanye_refs.map((p) => ({ id: p, chapter: D.paragraphsById.get(p)?.chapter, text: trunc(D.paragraphsById.get(p)?.original_clean, 40) }));
    res.figures = s.figure_refs.map((f) => ({ id: f, title: D.figuresById.get(f)?.full_title }));
    res.terms = s.glossary_refs.map((t) => ({ id: t, term: D.glossaryById.get(t)?.term }));
    res.gardens = s.garden_refs;
    res.modules = s.module_refs;
  } else if (D.glossaryById.has(id)) {
    res.paragraphs = D.crossrefs.term_paragraphs[id] || [];
    res.sections = D.yuandao.filter((s) => s.glossary_refs.includes(id)).map((s) => s.id);
  } else if (D.figuresById.has(id)) {
    res.chapter = Object.entries(D.crossrefs.chapter_figures).find(([, v]) => v.includes(id))?.[0];
    res.sections = D.yuandao.filter((s) => s.figure_refs.includes(id) || (s.figure_refs.some((r) => r.endsWith('*')) && r.startsWith(id.slice(0, 9)))).map((s) => s.id);
  } else if (D.classicEntriesById.has(id)) {
    const e = D.classicEntriesById.get(id);
    const w = D.classicWorksById.get(e.work);
    const prev = D.classicEntries.find((x) => x.work === e.work && x.seq === e.seq - 1);
    const next = D.classicEntries.find((x) => x.work === e.work && x.seq === e.seq + 1);
    res.work = `${w.namespace} 《${w.title}》`;
    res.division = e.division || null;
    res.prev = prev ? [{ id: prev.id, title: prev.heading || prev.id }] : [];
    res.next = next ? [{ id: next.id, title: next.heading || next.id }] : [];
    res.source = e.source_slug;
  } else if (D.classicWorksById.has(id)) {
    const w = D.classicWorksById.get(id);
    res.namespace = w.namespace;
    res.source_ids = w.source_ids;
    res.pages = w.pages.map((p) => p.slug);
    res.entry_count = w.entry_count;
  } else if (D.openById.has(id)) {
    const r = D.openById.get(id);
    res.category = r.category;
    res.status = r.status;
    res.license_class = r.license_class;
    res.url = r.url;
    res.kb_refs = r.kb_refs;
  } else { out(`未找到 ID：${id}`); process.exit(1); }
  if (JSON_OUT) { console.log(JSON.stringify(res, null, 2)); return; }
  out(`■ ${id} 关联`);
  for (const [k, v] of Object.entries(res)) {
    if (k === 'id') continue;
    if (Array.isArray(v)) {
      out(`  ${k} (${v.length}): ` + v.map((x) => (typeof x === 'string' ? x : x.id + (x.term ? `(${x.term})` : x.title ? `(${x.title})` : x.text ? `(${x.text})` : ''))).join('  '));
    } else out(`  ${k}: ${typeof v === 'object' && v !== null ? JSON.stringify(v) : v}`);
  }
}

const CIT_STATUS_LABEL = {
  verbatim: '原文逐字可核',
  partial: '原文＋编者语',
  adapted: '据原文改写',
  editorial: '编者释义',
  unresolved: '出处待核',
};
const SEG_STATUS_LABEL = { verbatim: '原文', adapted: '改写', editorial: '编者语', unresolved: '待核' };

function corpusTitleOf(id, D) {
  if (D.paragraphsById.has(id)) {
    const p = D.paragraphsById.get(id);
    return `《园冶》${p.chapter}${p.subhead && p.subhead !== p.id ? '・' + p.subhead : ''}`;
  }
  if (D.figuresById.has(id)) { const f = D.figuresById.get(id); return `《园冶》图式・${f.full_title}`; }
  if (D.glossaryById.has(id)) { const t = D.glossaryById.get(id); return `《园冶》术语・${t.term}`; }
  if (D.yuandaoById.has(id)) { const s = D.yuandaoById.get(id); return `《园道》${s.chapter ? s.chapter + '・' : ''}${s.title}`; }
  if (D.generalById.has(id)) { const e = D.generalById.get(id); return `总论・${e.title}`; }
  if (D.classicEntriesById.has(id)) { const e = D.classicEntriesById.get(id); return `《${e.work_title}》${e.division ? e.division + '・' : ''}${e.heading || id}`; }
  return id;
}

function cmdGarden() {
  const D = load();
  const q = rest.join(' ').trim();
  if (!q) { out('用法：kb.mjs garden <园名|id> [--json]'); process.exit(2); }
  const gi = D.gardensIndex.gardens.find((g) => g.name === q || g.id === q) || D.gardensIndex.gardens.find((g) => g.name.includes(q) || q.includes(g.name));
  if (!gi) { out(`未在 108 园注册表中找到：${q}`); process.exit(1); }
  const lit = D.crossrefs.garden_mentions_literal?.[gi.name] || null;
  const archiveAliases = (D.aliasDoc.aliases || []).filter((a) => a.garden_id === gi.id);
  const exclusionRules = (D.aliasDoc.mention_exclusions || []).filter((x) => x.garden_id === gi.id);
  if (JSON_OUT) {
    console.log(JSON.stringify({
      ...gi,
      literal_mentions: lit,
      archive_aliases: archiveAliases,
      exclusion_rules: exclusionRules,
    }, null, 2));
    return;
  }
  const km = gi.kb_mentions;
  out(`■ ${gi.name}（${gi.id}）｜${gi.tier}｜第 ${gi.batch} 批｜${gi.district}｜${gi.era}｜${gi.heritageLevel}｜${gi.areaSqm} ㎡`);
  out(`知识库编目引用：${km.count}（园冶段 ${km.paragraphs.length}，园道节 ${km.sections.length}）`);
  const lc = km.literal || { count: 0, by_layer: {}, by_tier: {} };
  const ac = km.alias || { count: 0, by_layer: {}, terms: [] };
  const fmtCounts = (o) => Object.entries(o || {}).map(([k, v]) => `${k} ${v}`).join('、') || '—';
  out(`字面提及（原文子串命中，正名+别名）：正名 ${lc.count} ｜ 别名 ${ac.count} ｜ 已排除误配 ${km.excluded || 0}`);
  out(`  正名按层：${fmtCounts(lc.by_layer)} ｜ 按记录层：${fmtCounts(lc.by_tier)}`);
  if (ac.count) out(`  别名按层：${fmtCounts(ac.by_layer)}`);
  if (archiveAliases.length) {
    out(`  档案别名（garden-aliases.json）：${archiveAliases.map((a) => `${a.alias}${a.kind === 'historical-name' ? '·历史名' : a.kind === 'institution-name' ? '·寺观/机构名' : '·别称'}`).join('、')}`);
  }
  if (km.paragraphs.length) {
    out('\n【编目关联｜《园冶》苏州实例对照】');
    km.paragraphs.forEach((pid) => { const p = D.paragraphsById.get(pid); out(`  - ${pid}（${p?.chapter}・${p?.subhead || ''}）${trunc(p?.original_clean, 40)}`); });
  }
  if (km.sections.length) {
    out('\n【编目关联｜《园道》节条目】');
    km.sections.forEach((sid) => { const s = D.yuandaoById.get(sid); out(`  - ${sid} ${s?.chapter}・${s?.title}（${s?.coverage}）`); });
  }
  if (lit?.name?.hits?.length) {
    out(`\n【字面提及｜正名「${gi.name}」】${lit.name.count} 条`);
    lit.name.hits.forEach((h) => out(`  - ${h.id}（${h.layer}/${h.tier}）…${h.ctx}…`));
  }
  const aliasWithHits = (lit?.aliases || []).filter((a) => a.count > 0);
  if (aliasWithHits.length) {
    out('\n【字面提及｜别名】');
    aliasWithHits.forEach((a) => {
      out(`  ◆ ${a.alias}（${a.kind}）：${a.count} 条`);
      (a.hits || []).forEach((h) => out(`    - ${h.id}（${h.layer}/${h.tier}）…${h.ctx}…`));
    });
  }
  if (lit?.excluded?.length) {
    out(`\n【字面提及｜已排除误配】${lit.excluded.length} 条`);
    lit.excluded.forEach((e) => out(`  - ${e.entryId}（${e.layer}/${e.tier}）…${e.ctx}… — ${e.reason}`));
  }
  if (!lit || (!lit.name?.count && !aliasWithHits.length && !lit.excluded?.length)) {
    out('\n【字面提及】当前已入库典籍中无正名/别名原文命中');
  }
  if (exclusionRules.length) {
    out(`\n【误配排除规则（本条生效 ${exclusionRules.length} 条）】`);
    exclusionRules.forEach((x) => out(`  - ${[x.term, x.entryId, x.ifContains ? `含「${x.ifContains}」` : ''].filter(Boolean).join(' / ')}：${x.reason}`));
  }
}

function cmdQuote() {
  const D = load();
  const q = rest.join(' ').trim();
  if (!q) { out('用法：kb.mjs quote <CIT-xxx|compendium-id|名称> [--json]'); process.exit(2); }
  const list = D.citationsIndex.citations || [];
  const ql = q.toLowerCase();
  let matches = list.filter((c) => c.id.toLowerCase() === ql || c.target?.ref === q || c.target?.label === q);
  if (!matches.length) matches = list.filter((c) => (c.target?.label || '').includes(q) || (c.quote || '').includes(q));
  if (!matches.length) {
    out(`未找到引文：${q}（可用：kb.mjs list citations）`);
    process.exit(1);
  }
  if (JSON_OUT) { console.log(JSON.stringify(matches.length === 1 ? matches[0] : matches, null, 2)); return; }
  for (const c of matches) {
    const t = c.target || {};
    out(`■ ${c.id} ｜ ${c.status}（${CIT_STATUS_LABEL[c.status] || c.status}）${c.verified ? '｜ verified ✓' : ''}`);
    out(`  位置：${t.array_label}（${t.array}）・${t.label} [${t.ref}.${t.field}]`);
    out(`  引文：${c.quote}`);
    out(`  署名声明：${c.attribution_claim || '（无）'}`);
    out(`  分段（${(c.segments || []).length}）：`);
    (c.segments || []).forEach((s, i) => {
      const refs = (s.kb_refs || []).length
        ? s.kb_refs.map((r) => `${r} ${corpusTitleOf(r, D)}`).join('；')
        : '—';
      out(`    ${i + 1}. [${SEG_STATUS_LABEL[s.status] || s.status}｜${s.status}] ${s.text}`);
      out(`       → ${refs}`);
    });
    out(`  kb_refs：${(c.kb_refs || []).join(', ') || '（无）'}`);
    out(`  核验说明：${c.attribution_note}`);
    out('');
  }
}

function cmdModule() {
  const D = load();
  const code = rest[0] || 'all';
  if (code === 'all') {
    D.modules.modules.forEach((m) => out(`- ${m.code} ｜ ${m.name} ｜ kb_inputs ${m.kb_inputs.length} 条 ｜ views ${m.views.length}`));
    return;
  }
  const m = D.modules.modules.find((x) => x.code === code);
  if (!m) { out(`未知模块：${code}（可用：${D.modules.modules.map((x) => x.code).join(', ')}）`); process.exit(1); }
  const sections = D.yuandao.filter((s) => s.module_refs.includes(code));
  const entries = D.general.filter((e) => e.module_refs.includes(code));
  const arrays = D.modules.compendium_arrays.filter((a) => (a.kb_refs || []).length && (m.compendium_refs ? true : true));
  if (JSON_OUT) { console.log(JSON.stringify({ module: m, yuandao_sections: sections.map((s) => s.id), general_entries: entries.map((e) => e.id), compendium_arrays: arrays.map((a) => a.symbol) }, null, 2)); return; }
  out(`■ 模块 ${m.code} ｜${m.name}`);
  out(`视图：${m.views.join('、')}`);
  if (m.data_files?.length) out(`数据：${m.data_files.join('、')}`);
  out('\n【知识库输入】'); m.kb_inputs.forEach((x) => out('  - ' + x));
  if (sections.length) { out('\n【《园道》节条目（module_refs 含本模块）】'); sections.forEach((s) => out(`  - ${s.id} ${s.title}（${s.coverage}）`)); }
  if (entries.length) { out('\n【总论条目】'); entries.forEach((e) => out(`  - ${e.id} ${e.title}`)); }
  out('\n【升级挂接点】'); (m.upgrade_hooks || []).forEach((x) => out('  - ' + x));
}

function cmdList() {
  const D = load();
  const type = rest[0];
  const asJson = !!flags.json;
  const j = (v) => console.log(JSON.stringify(v, null, 2));
  if (type === 'chapters') {
    if (asJson) return j(D.chapters.map((c) => ({ id: c.id, title: c.title, volume: c.volume, para_count: c.para_count })));
    D.chapters.forEach((c) => out(`${c.id} ${c.volume}・${c.title}（${c.para_count} 段，${c.original_hanzi} 汉字）`));
  } else if (type === 'paragraphs') {
    if (asJson) return j(D.paragraphs.map((x) => x.id));
    D.paragraphs.forEach((x) => out(`${x.id} ${trunc(x.original_clean, 60)}`));
  } else if (type === 'glossary') {
    if (asJson) return j(D.glossary.map((t) => ({ id: t.id, term: t.term, category: t.category })));
    D.glossary.forEach((t) => out(`${t.id} ${t.term} [${t.category}]`));
  } else if (type === 'figures') {
    if (asJson) return j(D.figures.map((f) => ({ id: f.id, full_title: f.full_title, category: f.category })));
    D.figures.forEach((f) => out(`${f.id} ${f.full_title}（${f.category}）`));
  } else if (type === 'yuandao') {
    if (asJson) return j(D.yuandao.map((s) => ({ id: s.id, chapter: s.chapter, title: s.title, coverage: s.coverage })));
    D.yuandao.forEach((s) => out(`${s.id} ${s.chapter || '—'}・${s.title} [${s.coverage}]`));
  } else if (type === 'general') {
    if (asJson) return j(D.general.map((e) => ({ id: e.id, domain: e.domain, title: e.title, verification: e.verification })));
    D.general.forEach((e) => out(`${e.id} ${e.domain}・${e.title} [${e.verification}]`));
  } else if (type === 'backlog') {
    if (asJson) return j(D.backlog.map((b) => ({ id: b.id, grade: b.grade, status: b.status, title: b.title, ...(b.ingested_works ? { ingested_works: b.ingested_works, ingested_coverage: b.ingested_coverage } : {}) })));
    D.backlog.forEach((b) => out(`${b.id} [${b.grade}/${b.status}] ${b.title}（${b.section}）${b.ingested_works ? ` → ${b.ingested_works.join('+')}（${b.ingested_coverage}）` : ''}`));
  } else if (type === 'gardens') {
    if (asJson) return j(D.gardens.map((g) => ({ id: g.id, name: g.name, tier: g.tier })));
    D.gardens.forEach((g) => out(`${g.id} ${g.name} [${g.tier}]`));
  } else if (type === 'classics') {
    if (asJson) return j(D.classicWorks.map((w) => ({ id: w.id, namespace: w.namespace, language: w.language, source_kind: w.source_kind, title: w.title, author: w.author, entry_count: w.entry_count, hanzi_count: w.hanzi_count, char_count: w.char_count })));
    D.classicWorks.forEach((w) => out(`${w.namespace} ${w.id} [${w.language || 'zh'}] ${w.language === 'zh' ? `《${w.title}》` : w.title} ${w.author}（${w.entry_count} 条 / ${w.language === 'zh' ? w.hanzi_count + ' 汉字' : w.char_count + ' 字元'}）`));
  } else if (type === 'classic-entries') {
    const wf = flags.work || null;
    const list = wf ? D.classicEntries.filter((e) => e.work === wf) : D.classicEntries;
    if (asJson) return j(list.map((e) => ({ id: e.id, work: e.work, division: e.division, heading: e.heading, kind: e.kind })));
    list.forEach((e) => out(`${e.id} ${e.division ? e.division + '・' : ''}${e.heading || '（無題）'} [${e.kind}]`));
  } else if (type === 'open') {
    if (asJson) return j(D.openResources.map((r) => ({ id: r.id, category: r.category, status: r.status, title: r.title, license_class: r.license_class, url: r.url })));
    D.openResources.forEach((r) => out(`${r.id} [${r.category}/${r.status}] ${r.title} — ${r.license_class}`));
  } else if (type === 'citations') {
    const list = (D.citationsIndex.citations || []).filter((c) => (!flags.status || c.status === flags.status) && (!flags.array || c.target?.array === flags.array));
    if (asJson) return j(list.map((c) => ({ id: c.id, status: c.status, array: c.target?.array, ref: c.target?.ref, label: c.target?.label, field: c.target?.field, quote: c.quote, kb_refs: c.kb_refs })));
    list.forEach((c) => out(`${c.id} [${c.status}] ${c.target?.array_label}・${c.target?.label}（${c.target?.ref}.${c.target?.field}）${trunc(c.quote, 56)}`));
  } else {
    out('用法：kb.mjs list <chapters|paragraphs|glossary|figures|yuandao|general|backlog|gardens|classics|classic-entries|open|citations> [--work W] [--status S] [--array A] [--json]');
    process.exit(2);
  }
}

const { runAudit } = await import('./audit.mjs');

switch (cmd) {
  case 'stats': cmdStats(); break;
  case 'search': cmdSearch(); break;
  case 'get': cmdGet(); break;
  case 'related': cmdRelated(); break;
  case 'garden': cmdGarden(); break;
  case 'quote': cmdQuote(); break;
  case 'module': cmdModule(); break;
  case 'list': cmdList(); break;
  case 'audit': { const r = runAudit(); console.log(JSON_OUT ? JSON.stringify(r, null, 2) : `KB Audit — ${r.ok ? 'PASS' : 'FAIL'}（${r.passed}/${r.total}）`); process.exit(r.ok ? 0 : 1); break; }
  default:
    out('中国园林·苏州园林知识库 CLI（knowledge/kb）');
    out('命令：stats | search <q> [--type T] | get <id> | related <id> | garden <名> | quote <CIT-xxx|ref> | module <code|all> | list <type> | audit');
    if (cmd) process.exit(2);
}
