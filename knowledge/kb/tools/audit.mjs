#!/usr/bin/env node
// knowledge/kb/tools/audit.mjs — 知识库完整性与合规审计（只读）
// 用法：node knowledge/kb/tools/audit.mjs [--json]
// 退出码：0 = 全部通过；1 = 存在 FAIL

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import {
  KB_DIR, KNOWLEDGE_DIR, REPO_ROOT, SOURCES_DIR, CORPUS_DIR, INDEX_DIR, GENERATED_DIR,
  readText, readJson, readJsonl, rel, countCjk, charLen,
  KB_VERSION, SCHEMA_VERSION, normCjk, lcsLength, stableStringify,
  buildLiteralRecords, buildLiteralIndex, extractCompendiumQuotes, quoteBodyOf, quoteAttributionOf,
} from './lib.mjs';
import { checkExport, EXPORT_TS_PATH, buildLandmarkLinks, parseOfficialLandmarks } from './export.mjs';

export function runAudit() {
  const checks = [];
  const add = (id, ok, detail = '') => checks.push({ id, ok: !!ok, detail });

  // ── 载入 ──
  const manifest = readJson(path.join(KB_DIR, 'manifest.json'));
  const ontology = readJson(path.join(KB_DIR, 'ontology.json'));
  const sources = readJson(path.join(KB_DIR, 'sources.json')).sources;
  const sourceIds = new Set(sources.map((s) => s.id));
  const chapters = readJsonl(path.join(CORPUS_DIR, 'yuanye.chapters.jsonl'));
  const paragraphs = readJsonl(path.join(CORPUS_DIR, 'yuanye.paragraphs.jsonl'));
  const glossary = readJsonl(path.join(CORPUS_DIR, 'yuanye.glossary.jsonl'));
  const figures = readJsonl(path.join(CORPUS_DIR, 'yuanye.figures.jsonl'));
  const ydSections = readJsonl(path.join(CORPUS_DIR, 'yuandao.sections.jsonl'));
  const general = readJsonl(path.join(CORPUS_DIR, 'general.entries.jsonl'));
  const backlog = readJsonl(path.join(CORPUS_DIR, 'backlog.books.jsonl'));
  const gardens = readJsonl(path.join(CORPUS_DIR, 'gardens.jsonl'));
  const classicWorks = readJsonl(path.join(CORPUS_DIR, 'classics.works.jsonl'));
  const classicEntries = readJsonl(path.join(CORPUS_DIR, 'classics.entries.jsonl'));
  const openResources = readJsonl(path.join(CORPUS_DIR, 'open.resources.jsonl'));
  const classicsRaw = readJson(path.join(SOURCES_DIR, 'open', 'classics.json'));
  const openRegistry = readJson(path.join(KB_DIR, 'open-sources.json'));
  const wsIndex = readJson(path.join(SOURCES_DIR, 'open', 'wikisource', 'index.json'));
  const globalIdx = readJson(path.join(SOURCES_DIR, 'open', 'global', 'index.json'));
  const wikidataGardens = readJson(path.join(SOURCES_DIR, 'open', 'wikidata-gardens.json'));
  const crossrefs = readJson(path.join(INDEX_DIR, 'crossrefs.json'));
  const search = readJson(path.join(INDEX_DIR, 'search.json'));
  const gardensIndex = readJson(path.join(INDEX_DIR, 'gardens.json'));

  // ── 1. 计数与 manifest 一致 ──
  const c = manifest.counts;
  add('counts:yuanye',
    c.yuanye_chapters === chapters.length && c.yuanye_paragraphs === paragraphs.length && c.yuanye_glossary === glossary.length && c.yuanye_figures === figures.length,
    `chapters ${chapters.length}, paragraphs ${paragraphs.length}, glossary ${glossary.length}, figures ${figures.length}`);
  add('counts:expected',
    chapters.length === 15 && paragraphs.length === 170 && glossary.length === 101 && figures.length === 235,
    'expected 15 / 170 / 101 / 235');
  add('counts:yuandao', c.yuandao_sections === ydSections.length && ydSections.length >= 47, `sections ${ydSections.length} (>=47)`);
  add('counts:general', general.length >= 10, `general entries ${general.length}`);
  add('counts:backlog', backlog.length >= 30, `backlog ${backlog.length}`);
  add('counts:gardens', gardens.length === 108 && gardensIndex.total === 108, `gardens ${gardens.length}`);
  add('counts:classics',
    c.classic_works === classicWorks.length && classicWorks.length === 28
    && c.classic_entries === classicEntries.length && classicEntries.length === classicsRaw.entry_count
    && classicWorks.every((w) => w.entry_count === classicEntries.filter((e) => e.work === w.id).length)
    && classicWorks.filter((w) => w.source_kind === 'wikisource').length === 21
    && classicWorks.filter((w) => w.source_kind === 'global').length === 7,
    `works ${classicWorks.length}（wikisource 21 / global 7）, entries ${classicEntries.length}, hanzi ${c.classic_hanzi}`);
  add('counts:open-resources',
    c.open_resources === openResources.length && openResources.length === openRegistry.resources.length && openResources.length >= 15,
    `${openResources.length} 项 ｜ ${JSON.stringify(c.open_resources_by_status)}`);

  // ── 2. ID 唯一与连续 ──
  const dupCheck = (ids) => ids.length === new Set(ids).size;
  add('ids:paragraphs-unique', dupCheck(paragraphs.map((p) => p.id)));
  const paraByCh = {};
  for (const p of paragraphs) (paraByCh[p.id.slice(0, 5)] ||= []).push(Number(p.id.slice(6)));
  const badSeq = Object.entries(paraByCh).filter(([, arr]) => arr.join(',') !== arr.map((_, i) => i + 1).join(','));
  add('ids:paragraphs-continuous', badSeq.length === 0, badSeq.length ? JSON.stringify(badSeq.map(([k]) => k)) : '15 篇段号均自 01 连续');
  add('ids:chapters', chapters.map((x) => x.id).join(',') === Array.from({ length: 15 }, (_, i) => `YYC-${String(i).padStart(2, '0')}`).join(','));
  add('ids:glossary', glossary.every((t, i) => t.id === `YYG-${String(i + 1).padStart(3, '0')}`), `${glossary.length} 条`);
  add('ids:figures-unique', dupCheck(figures.map((f) => f.id)));
  const figGroup = {};
  for (const f of figures) (figGroup[f.chapter_slug] ||= []).push(Number(f.id.split('-').pop()));
  const badFigSeq = Object.entries(figGroup).filter(([, arr]) => arr.join(',') !== arr.map((_, i) => i + 1).join(','));
  add('ids:figures-continuous', badFigSeq.length === 0, badFigSeq.length ? JSON.stringify(badFigSeq.map(([k]) => k)) : Object.entries(figGroup).map(([k, v]) => `${k}:${v.length}`).join(' '));
  add('ids:yuandao-unique', dupCheck(ydSections.map((s) => s.id)) && ydSections.every((s) => /^YD-\d{2}-\d{2}$/.test(s.id)));
  add('ids:general', general.every((e, i) => e.id === `CNG-${String(i + 1).padStart(3, '0')}`), `${general.length} 条`);
  add('ids:backlog', backlog.every((b, i) => b.id === `BK-${String(i + 1).padStart(3, '0')}`), `${backlog.length} 条`);
  add('ids:gardens-unique', dupCheck(gardens.map((g) => g.id)) && dupCheck(gardens.map((g) => g.name)));
  add('ids:classics-unique', dupCheck(classicEntries.map((e) => e.id)) && dupCheck(classicWorks.map((w) => w.id)) && dupCheck(openResources.map((r) => r.id)), `${classicEntries.length} 条 / ${classicWorks.length} 部 / ${openResources.length} 项`);
  const CLASSIC_ID_PATTERNS = {
    changwuzhi: /^CWZ-(0[1-9]|1[0-2])-\d{3}$/,
    xianqingouji: /^XQOJ-(JS|ZZ)-0[1-5]-\d{3}$/,
    yunlinshipu: /^YLSP-0[0-4]-\d{3}$/,
    'luoyang-mingyuanji': /^GR-lymyj-\d{3}$/,
    'wuxing-yuanlinji': /^GR-wxylj-\d{3}$/,
    'canglangting-su': /^GR-cltsq-\d{3}$/,
    'canglangting-gui': /^GR-cltgy-\d{3}$/,
    meihuasuo: /^GR-mhs-\d{3}$/,
    'lvyuan-conghua': /^LYCH-\d{3}$/,
    'fusheng-liuji': /^FSLJ-0[24]-\d{3}$/,
    pingshi: /^PS-\d{3}$/,
    pinghuapu: /^PH-\d{3}$/,
    'fancun-meipu': /^FCMP-\d{3}$/,
    'zhongwu-jiwen': /^ZWJW-0[0-6]-\d{3}$/,
    'taoan-mengyi': /^TAMY-(0\d|10)-\d{3}$/,
    'yangzhou-huafanglu': /^YZHF-(0\d|1[0-8])-\d{3}$/,
    'dongjing-menghualu': /^DJHL-(0\d|10)-\d{3}$/,
    'wulin-jiushi': /^WLJS-(0\d|10)-\d{3}$/,
    'luoyang-qielanji': /^LYQL-0[0-5]-\d{3}$/,
    'shanghai-yuki': /^SHYJ-(0[1-9]|1\d|2[01])-001$/,
    'book-of-tea': /^BOT-0[1-7]-001$/,
    'fortune-wanderings': /^FORT-013-00[0-2]$/,
    'chambers-explanatory-discourse': /^CHAM-(0[1-3]-001|04-\d{3})$/,
    'attiret-lettres': /^ATTR-\d{3}$/,
    'watelet-jardin-chinois': /^WATEL-0[1-3]-001$/,
    'gothein-gartenkunst': /^GOTH-14-\d{3}$/,
    'zunsheng-bajian': /^ZSBJ-(07|08|14|15|16)-\d{3}$/,
    'wumen-biaoyin': /^WMBY-0[1-5]-\d{3}$/,
  };
  const badClsId = classicEntries.filter((e) => !(CLASSIC_ID_PATTERNS[e.work] || /^GR-[a-z]+-\d{3}$/).test(e.id));
  add('ids:classics-pattern', badClsId.length === 0, badClsId.slice(0, 5).map((e) => e.id).join(',') || '按命名空间模式全部匹配');
  const seqGroups = {};
  for (const e of classicEntries) {
    const flat = ['changwuzhi', 'xianqingouji', 'yunlinshipu', 'lvyuan-conghua', 'pingshi', 'pinghuapu', 'fancun-meipu', 'attiret-lettres'].includes(e.work);
    const g = flat ? e.id.replace(/-\d+$/, '') : e.id.split('-').slice(0, 2).join('-');
    (seqGroups[g] ||= []).push(Number(e.id.slice(-3)));
  }
  const badSeqGroups = [];
  for (const [g, nums] of Object.entries(seqGroups)) {
    nums.sort((a, b) => a - b);
    const start = nums[0];
    if (start !== 0 && start !== 1) { badSeqGroups.push(`${g}: start=${start}`); continue; }
    if (nums.join(',') !== Array.from({ length: nums.length }, (_, i) => start + i).join(',')) badSeqGroups.push(`${g}: ${nums.join(',')}`);
  }
  add('ids:classics-sequence', badSeqGroups.length === 0, badSeqGroups.slice(0, 5).join('; ') || `${Object.keys(seqGroups).length} 组前缀段号连续（CWZ 卷 000 起，FORT-013 000 起，FCMP/ATTR 及各卷组 001 起）`);
  const seqByWork = {};
  for (const e of classicEntries) (seqByWork[e.work] ||= []).push(e.seq);
  const badWorkSeq = Object.entries(seqByWork).filter(([wid, arr]) => arr.join(',') !== arr.map((_, i) => i + 1).join(',') || arr.length !== classicWorks.find((w) => w.id === wid)?.entry_count);
  add('ids:classics-seq-per-work', badWorkSeq.length === 0 && Object.keys(seqByWork).length === classicWorks.length, badWorkSeq.length ? JSON.stringify(badWorkSeq.map(([k]) => k)) : `${classicWorks.length} 部作品 seq 1..N 连续且与 entry_count 一致`);

  // ── 3. 段落内容完整性 ──
  const noOriginal = paragraphs.filter((p) => !p.original_clean || p.original_clean.length < 2);
  const noVern = paragraphs.filter((p) => !p.vernacular || p.vernacular.length < 5);
  add('content:paragraphs-original', noOriginal.length === 0, noOriginal.length ? noOriginal.map((p) => p.id).join(',') : '170/170');
  add('content:paragraphs-vernacular', noVern.length === 0, noVern.length ? noVern.map((p) => p.id).join(',') : '170/170（含 00 篇合并释义）');
  const badSlug = chapters.filter((ch) => !ch.paragraphs.every((id) => paragraphs.find((p) => p.id === id)?.chapter_id === ch.id));
  add('content:chapter-paragraph-links', badSlug.length === 0);

  // 开放典籍层内容完整性
  const emptyCls = classicEntries.filter((e) => !Array.isArray(e.paragraphs) || e.paragraphs.length === 0 || e.paragraphs.some((p) => !p || !p.trim()));
  add('content:classics-entries', emptyCls.length === 0, emptyCls.slice(0, 5).map((e) => e.id).join(',') || `${classicEntries.length}/${classicEntries.length} 条均有正文`);
  const badHanzi = classicEntries.filter((e) => e.hanzi_count !== countCjk(e.paragraphs.join('\n')) || e.char_count !== charLen(e.paragraphs.join('\n')));
  add('content:classics-counts', badHanzi.length === 0 && classicEntries.reduce((s, e) => s + e.hanzi_count, 0) === manifest.counts.classic_hanzi, badHanzi.length ? badHanzi.slice(0, 4).map((e) => e.id).join(',') : `纯汉字 ${manifest.counts.classic_hanzi} 与逐条统计一致`);
  const badWorkTotals = classicWorks.filter((w) => {
    const es = classicEntries.filter((e) => e.work === w.id);
    return w.entry_count !== es.length || w.hanzi_count !== es.reduce((s, e) => s + e.hanzi_count, 0) || w.char_count !== es.reduce((s, e) => s + e.char_count, 0);
  });
  add('content:classics-work-totals', badWorkTotals.length === 0, badWorkTotals.map((w) => w.id).join(',') || `${classicWorks.length} 部作品条目数与字数合计一致`);

  // 质量层级守卫：维基文库 Textquality 0%/25% 未校勘文本与 OCR 未校勘文本标 B；其余作品必须标 A；条目 verification 继承 work
  const isLowQuality = (w) => /Textquality\s*(0|25)%/.test(w.quality_flag || '') || /OCR 未校勘/.test(w.quality_flag || '');
  const badVerification = [];
  for (const w of classicWorks) {
    if (isLowQuality(w) && w.verification !== 'B') badVerification.push(`${w.id}: work=${w.verification}（应为 B）`);
    if (!isLowQuality(w) && w.verification !== 'A') badVerification.push(`${w.id}: work=${w.verification}（非低质作品应为 A）`);
    for (const e of classicEntries.filter((x) => x.work === w.id)) {
      if (e.verification !== w.verification) { badVerification.push(`${e.id}: entry=${e.verification}≠work=${w.verification}`); break; }
    }
  }
  const lowQualityWorks = classicWorks.filter(isLowQuality);
  add('quality:classics-verification', badVerification.length === 0,
    badVerification.slice(0, 5).join('; ') || `低质量底本作品 ${lowQualityWorks.length} 部（${lowQualityWorks.map((w) => `${w.id}=${w.verification}`).join('、') || '无'}；含 Textquality 0%/25% 与 OCR 未校勘）标 B，其余 ${classicWorks.length - lowQualityWorks.length} 部标 A，全部条目 verification 与 work 一致`);

  // README 声明核对
  const readme = readText(path.join(KNOWLEDGE_DIR, 'sources', 'yuanye', 'README.md'));
  let readmeRows = 0; const mismatches = [];
  for (const line of readme.split('\n')) {
    if (!line.startsWith('| `YY-')) continue;
    const cells = line.split('|').map((x) => x.trim());
    // ['', '`YY-00`', '[file](...)', '卷首・序跋與原書目錄', 'P.30–P.55', '17', '1,766', '2,185', '备注', '']
    const id = cells[1].replace(/`/g, '');
    const ch = chapters.find((x) => x.id === id.replace('YY-', 'YYC-'));
    if (!ch) { mismatches.push(`${id}: missing chapter`); continue; }
    const num = (s) => Number(String(s).replace(/,/g, ''));
    const [expPara, expHanzi, expChars] = [num(cells[5]), num(cells[6]), num(cells[7])];
    readmeRows++;
    if (ch.para_count !== expPara) mismatches.push(`${id} 段数 ${ch.para_count}≠README ${expPara}`);
    if (ch.original_hanzi !== expHanzi) mismatches.push(`${id} 汉字 ${ch.original_hanzi}≠README ${expHanzi}`);
    if (ch.original_chars !== expChars) mismatches.push(`${id} 字元 ${ch.original_chars}≠README ${expChars}`);
  }
  add('content:readme-chapter-table', readmeRows === 15 && mismatches.length === 0, mismatches.length ? mismatches.slice(0, 6).join('; ') : `15 行逐项一致（纯汉字 ${chapters.reduce((s, x) => s + x.original_hanzi, 0)}，含标点 ${chapters.reduce((s, x) => s + x.original_chars, 0)}）`);

  // ── 4. 交叉引用可解析 ──
  const paraIds = new Set(paragraphs.map((p) => p.id));
  const termIds = new Set(glossary.map((t) => t.id));
  const figIds = new Set(figures.map((f) => f.id));
  const gardenNames = new Set(gardens.map((g) => g.name));
  const badTermRefs = glossary.flatMap((t) => t.paragraphs.filter((p) => !paraIds.has(p)).map((p) => `${t.id}→${p}`));
  add('refs:glossary-paragraphs', badTermRefs.length === 0, badTermRefs.slice(0, 5).join(',') || `${glossary.reduce((s, t) => s + t.paragraphs.length, 0)} 条引用全部解析`);
  const badChRefs = [];
  for (const ch of chapters) for (const ex of ch.examples) for (const r of ex.refs) if (!paraIds.has(r)) badChRefs.push(`${ch.id}→${r}`);
  add('refs:examples-paragraphs', badChRefs.length === 0, badChRefs.slice(0, 5).join(',') || `${chapters.reduce((s, ch) => s + ch.examples.reduce((a, e) => a + e.refs.length, 0), 0)} 条引用全部解析`);
  const badColl = [];
  for (const ch of chapters) for (const cn of ch.collation_notes) for (const r of cn.refs) if (!paraIds.has(r)) badColl.push(`${ch.id}→${r}`);
  add('refs:collation-paragraphs', badColl.length === 0, badColl.slice(0, 5).join(',') || `${chapters.reduce((s, ch) => s + ch.collation_notes.length, 0)} 条校记全部解析`);

  const badYd = [];
  for (const s of ydSections) {
    for (const r of s.yuanye_refs) if (!paraIds.has(r)) badYd.push(`${s.id}→${r}`);
    for (const r of s.figure_refs) {
      if (r.endsWith('*')) { const pre = r.slice(0, -1); if (!figures.some((f) => f.id.startsWith(pre))) badYd.push(`${s.id}→${r}`); }
      else if (!figIds.has(r)) badYd.push(`${s.id}→${r}`);
    }
    for (const r of s.glossary_refs) if (!termIds.has(r)) badYd.push(`${s.id}→${r}`);
    for (const g of s.garden_refs) if (!gardenNames.has(g)) badYd.push(`${s.id}→garden:${g}`);
    for (const src of s.sources) if (!sourceIds.has(src)) badYd.push(`${s.id}→source:${src}`);
  }
  add('refs:yuandao', badYd.length === 0, badYd.slice(0, 6).join(',') || `${ydSections.length} 节全部引用可解析`);

  const badGen = [];
  for (const e of general) {
    for (const r of e.yuanye_refs) if (!paraIds.has(r)) badGen.push(`${e.id}→${r}`);
    for (const r of e.glossary_refs) if (!termIds.has(r)) badGen.push(`${e.id}→${r}`);
    for (const src of e.sources) if (!sourceIds.has(src)) badGen.push(`${e.id}→source:${src}`);
  }
  add('refs:general', badGen.length === 0, badGen.slice(0, 6).join(',') || `${general.length} 条全部引用可解析`);

  const moduleCodes = new Set(ontology.module_codes.map((m) => m.code));
  const badMod = [...ydSections, ...general].flatMap((x) => (x.module_refs || []).filter((m) => !moduleCodes.has(m)).map((m) => `${x.id}→${m}`));
  add('refs:module-codes', badMod.length === 0, badMod.slice(0, 5).join(',') || '全部模块代码在 ontology 中定义');

  // 开放典籍层引用与快照
  const badClsRefs = [];
  let wsPageTotal = 0; let globalPageTotal = 0;
  for (const w of classicWorks) {
    for (const sid of w.source_ids) if (!sourceIds.has(sid)) badClsRefs.push(`${w.id}→source:${sid}`);
    if (w.source_kind === 'global') {
      globalPageTotal += w.pages.length;
      for (const pg of w.pages) {
        const gs = (globalIdx.sources || []).find((x) => x.id === pg.slug);
        if (!gs) { badClsRefs.push(`${w.id}→global:${pg.slug}`); continue; }
        if (gs.snapshot.sha256 !== pg.sha256) badClsRefs.push(`${w.id}→${pg.slug}: sha256 与 global index 不一致`);
        if (gs.snapshot.file !== pg.file) badClsRefs.push(`${w.id}→${pg.slug}: file 与 global index 不一致`);
      }
    } else {
      wsPageTotal += w.pages.length;
      for (const pg of w.pages) {
        const ip = wsIndex.pages.find((x) => x.slug === pg.slug);
        if (!ip) { badClsRefs.push(`${w.id}→page:${pg.slug}`); continue; }
        if (ip.revid !== pg.revid) badClsRefs.push(`${w.id}→${pg.slug}: revid ${pg.revid}≠index ${ip.revid}`);
        if (ip.sha256 !== pg.sha256) badClsRefs.push(`${w.id}→${pg.slug}: sha256 不一致`);
      }
    }
    const slugs = new Set(w.pages.map((pg) => pg.slug));
    for (const e of classicEntries.filter((x) => x.work === w.id)) if (!slugs.has(e.source_slug)) badClsRefs.push(`${e.id}→slug:${e.source_slug}`);
  }
  add('refs:classics-sources-pages', badClsRefs.length === 0, badClsRefs.slice(0, 6).join(', ') || `${classicWorks.length} 部作品、${wsPageTotal} 个维基文库来源页 revid/sha256 与 wikisource index 一致、${globalPageTotal} 个多语言快照 sha256/file 与 global index 一致`);
  const badSnap = wsIndex.pages.filter((p) => {
    const f = path.join(REPO_ROOT, p.file);
    return !fs.existsSync(f) || crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') !== p.sha256;
  });
  add('refs:wikisource-snapshots', badSnap.length === 0 && wsIndex.pages.length === 111, badSnap.length ? badSnap.slice(0, 4).map((p) => p.slug).join(',') : `${wsIndex.pages.length} 个 wikitext 快照 sha256 与 index 一致`);
  const gardenNameSet = new Set(gardens.map((g) => g.name));
  const missingWd = (wikidataGardens.entities || []).filter((e) => !gardenNameSet.has(e.label_zh));
  add('open:wikidata-gardens', (wikidataGardens.entities || []).length === 9 && missingWd.length === 0, missingWd.length ? `未对账: ${missingWd.map((e) => e.qid).join(',')}` : `9 实体：${(wikidataGardens.entities || []).map((e) => e.label_zh).join('、')}`);

  // ── 5. 图式文件 ──
  const imgDir = path.join(KNOWLEDGE_DIR, 'sources', 'yuanye', 'figures', 'images');
  const diskImgs = fs.readdirSync(imgDir).filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f));
  const missingImgs = figures.filter((f) => !f.local_image || !fs.existsSync(path.join(KNOWLEDGE_DIR, f.local_image))).map((f) => f.id);
  const referenced = new Set(figures.map((f) => path.basename(f.local_image || '')));
  const orphanImgs = diskImgs.filter((f) => !referenced.has(f));
  add('figures:images-exist', missingImgs.length === 0 && diskImgs.length === 235 && orphanImgs.length === 0, `disk ${diskImgs.length}, missing ${missingImgs.length}, orphan ${orphanImgs.length}`);

  // ── 6. 索引一致性 ──
  add('index:search-docs', search.doc_count === search.docs.length && search.doc_count === manifest.counts.search_docs, `${search.doc_count} docs, ${Object.keys(search.postings).length} tokens`);
  add('index:gardens', gardensIndex.total === 108 && gardensIndex.unesco_nine.length === 9, `unesco: ${gardensIndex.unesco_nine.join('、')}`);
  add('index:crossrefs', crossrefs.counts.paragraph_terms === Object.keys(crossrefs.paragraph_terms).length && Object.keys(crossrefs.section_refs).length === ydSections.length, JSON.stringify(crossrefs.counts));
  add('index:crossrefs-classics',
    crossrefs.counts.classic_works === classicWorks.length && crossrefs.counts.classic_entries === classicEntries.length && crossrefs.counts.open_resources === openResources.length
    && crossrefs.classics?.entries === classicEntries.length && crossrefs.open_resources?.total === openResources.length
    && (crossrefs.classics?.by_work?.changwuzhi === 277),
    JSON.stringify(crossrefs.classics?.by_work || {}));
  const clsDocs = search.docs.filter((d) => d.type === 'classic.entry').length;
  const clsWorkDocs = search.docs.filter((d) => d.type === 'classic.work').length;
  const orDocs = search.docs.filter((d) => d.type === 'open.resource').length;
  add('index:classics-search-docs', clsDocs === classicEntries.length && clsWorkDocs === classicWorks.length && orDocs === openResources.length, `classic.work ${clsWorkDocs} / classic.entry ${clsDocs} / open.resource ${orDocs}`);

  // ── 7. 版权与隔离守卫 ──
  const ydSource = sources.find((s) => s.id === 'yuandao-2012');
  add('copyright:yuandao-not-fulltext', /未收录/.test(ydSource?.full_text_status || '') && ydSource?.copyright === 'copyrighted', 'sources.json 登记《园道》未收录全文');
  const leaked = ydSections.filter((s) => s.copyright_status !== 'original-summary-not-book-text' || (s.points || []).some((p) => !p.source || !sourceIds.has(p.source)));
  add('copyright:yuandao-points-sourced', leaked.length === 0, leaked.slice(0, 4).map((s) => s.id).join(',') || '每条公开资料要点均标注有效 source');
  add('copyright:yuandao-unverified-flag', ydSections.every((s) => s.verification?.content === 'not-verified-against-book'), '全部节条目标记 content=not-verified-against-book');
  const maxYdLen = Math.max(...ydSections.map((s) => s.notes.length + s.topic.length + s.points.reduce((a, p) => a + p.text.length, 0)));
  add('copyright:yuandao-no-book-verbatim', maxYdLen < 2000, `单节最长文本字段合计 ${maxYdLen} 字符（原创摘要体量）`);

  // 开放典籍层：许可与版权守卫
  const badClsCopyright = classicWorks.filter((w) => w.copyright !== 'public-domain' || w.source_ids.some((sid) => sources.find((s) => s.id === sid)?.copyright !== 'public-domain'));
  add('copyright:classics-public-domain', badClsCopyright.length === 0, badClsCopyright.map((w) => w.id).join(',') || `${classicWorks.length} 部作品及其 sources.json 来源均为 public-domain`);
  const badClsLicense = classicWorks.filter((w) => !/PD-old|PD(?![a-z])|公有領域|公有领域|public-domain/i.test(w.license || ''));
  add('copyright:classics-license-recorded', badClsLicense.length === 0, badClsLicense.map((w) => w.id).join(',') || `${classicWorks.length} 部作品均记录 PD-old/PD/公有领域许可`);
  const OPEN_CLASSES = new Set(['public-domain', 'cc0', 'cc-by-sa-4.0', 'cc-by-sa']);
  const STATUSES = ['ingested', 'queued', 'linked', 'evaluated-not-adopted'];
  const CATS = ['classic-text', 'dataset', 'website', 'repo'];
  const badReg = [];
  for (const r of openResources) {
    if (!/^OR-\d{3}$/.test(r.id)) badReg.push(`${r.id}: id`);
    if (!r.title || !r.url || !/^https?:\/\//.test(r.url)) badReg.push(`${r.id}: title/url`);
    if (!r.license || !r.license_class) badReg.push(`${r.id}: license`);
    if (!STATUSES.includes(r.status)) badReg.push(`${r.id}: status ${r.status}`);
    if (!CATS.includes(r.category)) badReg.push(`${r.id}: category ${r.category}`);
    if (!r.evidence || r.evidence.length < 8) badReg.push(`${r.id}: evidence`);
    if ((r.status === 'ingested' || r.status === 'queued') && !OPEN_CLASSES.has(r.license_class)) badReg.push(`${r.id}: ${r.status} 但许可 ${r.license_class} 非开放`);
    for (const sid of r.kb_refs?.sources || []) if (!sourceIds.has(sid)) badReg.push(`${r.id}: source ${sid}`);
    for (const wid of r.kb_refs?.works || []) if (!classicWorks.some((w) => w.id === wid)) badReg.push(`${r.id}: work ${wid}`);
  }
  add('open:registry-fields', badReg.length === 0, badReg.slice(0, 6).join('; ') || `${openResources.length} 项字段完整、状态与许可匹配`);
  const ingestedOpen = openResources.filter((r) => r.status === 'ingested');
  const ingestedWorks = new Set(ingestedOpen.flatMap((r) => r.kb_refs?.works || []));
  const missingIngestedWorks = classicWorks.filter((w) => !ingestedWorks.has(w.id)).map((w) => w.id);
  add('open:ingested-links', ingestedOpen.length >= 4 && missingIngestedWorks.length === 0 && ingestedOpen.some((r) => r.category === 'dataset'), missingIngestedWorks.length ? `ingested 未覆盖：${missingIngestedWorks.join(', ')}` : `${ingestedOpen.length} 项 ingested（${ingestedOpen.map((r) => r.id).join(', ')}）覆盖全部 ${classicWorks.length} 部开放典籍作品`);
  const unclearIngested = openResources.filter((r) => ['unclear', 'copyrighted', 'varies-free', 'gpl-3.0'].includes(r.license_class) && ['ingested', 'queued'].includes(r.status));
  add('copyright:open-registry-no-unclear-ingest', unclearIngested.length === 0, unclearIngested.map((r) => r.id).join(',') || '许可未核实/受版权保护/传染性许可的资源均未进入 ingested/queued');

  // _private 隔离
  let ignoreOk = false; let trackedPrivate = [];
  try {
    execFileSync('git', ['check-ignore', '-q', 'knowledge/_private/__probe__.pdf'], { cwd: REPO_ROOT });
    ignoreOk = true;
  } catch { ignoreOk = false; }
  try {
    trackedPrivate = execFileSync('git', ['ls-files', 'knowledge/_private'], { cwd: REPO_ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  } catch { trackedPrivate = ['<git ls-files failed>']; }
  add('privacy:private-ignored', ignoreOk, 'knowledge/_private/* 命中 .gitignore');
  add('privacy:private-only-readme-tracked', trackedPrivate.length <= 1 && trackedPrivate.every((f) => f === 'knowledge/_private/README.md'), trackedPrivate.join(',') || '(none)');

  // 私有资料若存在，只做提示（不参与公开层）
  const privDir = path.join(KNOWLEDGE_DIR, '_private', 'yuandao');
  let privFiles = [];
  try { privFiles = fs.readdirSync(privDir).filter((f) => !f.startsWith('.')); } catch { privFiles = []; }
  add('privacy:private-yuandao-scan', privFiles.length === 0 || true, privFiles.length ? `检测到私有文件 ${privFiles.length} 个（不进公开层）: ${privFiles.slice(0, 5).join(', ')}` : '未检测到《园道》私有电子版');
  // 确认构建输入不包含 _private
  const usesPrivate = manifest.inputs.some((i) => i.path.includes('_private/')) || manifest.outputs.some((o) => o.path.includes('_private/'));
  add('privacy:build-excludes-private', !usesPrivate, 'manifest 输入/输出均不含 _private');

  // ── 8. manifest 哈希复核 ──
  const stale = manifest.outputs.filter((o) => {
    const p = path.join(REPO_ROOT, o.path);
    return !fs.existsSync(p) || crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') !== o.sha256;
  });
  add('manifest:output-hashes', stale.length === 0, stale.length ? `stale: ${stale.slice(0, 4).map((o) => o.path).join(', ')}（请重跑 build）` : `${manifest.outputs.length} 个输出文件哈希一致`);
  const needOutputs = [
    'knowledge/kb/corpus/classics.works.jsonl',
    'knowledge/kb/corpus/classics.entries.jsonl',
    'knowledge/kb/corpus/open.resources.jsonl',
    'knowledge/kb/generated/classics.catalog.md',
    'knowledge/kb/generated/open-registry.md',
  ];
  const outPaths = new Set(manifest.outputs.map((o) => o.path));
  add('manifest:phase2-outputs', needOutputs.every((p) => outPaths.has(p)), needOutputs.filter((p) => !outPaths.has(p)).join(',') || '5 个二期输出均在 manifest.outputs');

  // ── 9. 语义覆盖下限 ──
  const cov = manifest.counts.yuandao_coverage || {};
  add('coverage:yuandao', (cov['public-source'] || 0) >= 8 && (cov['outline-only'] || 0) >= 10, JSON.stringify(cov));
  const chaptersCovered = new Set(ydSections.filter((s) => s.part === 'chapter').map((s) => s.chapter_no));
  add('coverage:yuandao-9-chapters', [1, 2, 3, 4, 5, 6, 7, 8, 9].every((n) => chaptersCovered.has(n)), `covered chapters: ${[...chaptersCovered].join(',')}`);
  add('coverage:classics', classicWorks.length === 28 && classicEntries.length >= 1800 && classicWorks.every((w) => w.entry_count >= 2)
    && new Set(classicWorks.map((w) => w.language)).size === 5, `${classicWorks.length} 部 / ${classicEntries.length} 条 / ${new Set(classicWorks.map((w) => w.language)).size} 种语言`);
  const unmatched = crossrefs.unmatched_garden_tokens || [];
  add('crossrefs:garden-unmatched-info', true, `${unmatched.length} 个非 108 园/复合 token 未匹配：${unmatched.slice(0, 8).join('、')}`);

  // ── 10. 引文核验 / 园名别名 / 字面提及 / 前端导出（phase3 M1）──
  const citationsDoc = readJson(path.join(KB_DIR, 'citations.json'));
  const citationsList = citationsDoc.citations || [];
  const citationsIndex = readJson(path.join(INDEX_DIR, 'citations.json'));
  const aliasDoc = readJson(path.join(KB_DIR, 'garden-aliases.json'));
  const compendiumQuotes = extractCompendiumQuotes();
  const CIT_STATUSES = ['verbatim', 'partial', 'adapted', 'editorial', 'unresolved'];
  const SEG_STATUSES = ['verbatim', 'adapted', 'editorial', 'unresolved'];
  const COMPENDIUM_ARRAYS = new Set(['ARCHITECTURE_TYPOLOGIES', 'ROCKERY_PRINCIPLES', 'SEASONAL_BOTANY', 'SCENERY_TECHNIQUES']);
  const COMPENDIUM_FIELDS = new Set(['classicalQuote', 'classicalPrinciple', 'literaryReference']);

  // 全语料文本表（供引文引用解析与逐字复算）
  const corpusTextById = new Map();
  for (const p of paragraphs) corpusTextById.set(p.id, p.original_clean || '');
  for (const f of figures) corpusTextById.set(f.id, [f.full_title, f.original_caption, f.original_notes, f.description].filter(Boolean).join('｜'));
  for (const t of glossary) corpusTextById.set(t.id, [t.term, t.simplified, t.definition].filter(Boolean).join('｜'));
  for (const s of ydSections) corpusTextById.set(s.id, [s.title, ...(s.title_variants || []), s.topic, ...(s.points || []).map((p) => p.text), s.notes].filter(Boolean).join('｜'));
  for (const e of general) corpusTextById.set(e.id, [e.title, e.statement, e.detail].filter(Boolean).join('｜'));
  for (const e of classicEntries) corpusTextById.set(e.id, (e.paragraphs || []).join('\n'));
  const allCorpusIds = new Set(corpusTextById.keys());
  const tallyBy = (arr, fn) => arr.reduce((acc, x) => { const k = fn(x); acc[k] = (acc[k] || 0) + 1; return acc; }, {});

  // 10.1 citations：47 条与 src/data/compendium.ts 逐字一致
  const quoteKeyOf = (x) => `${x.array}:${x.ref}:${x.field}`;
  const extractedByKey = new Map(compendiumQuotes.map((q) => [quoteKeyOf(q), q]));
  const covProblems = [];
  if (citationsList.length !== compendiumQuotes.length) covProblems.push(`条数 ${citationsList.length}≠源码抽取 ${compendiumQuotes.length}`);
  const citTargetSeen = new Set();
  for (const c of citationsList) {
    const k = `${c.target?.array}:${c.target?.ref}:${c.target?.field}`;
    const q = extractedByKey.get(k);
    if (citTargetSeen.has(k)) { covProblems.push(`${c.id} 重复 target ${k}`); continue; }
    citTargetSeen.add(k);
    if (!q) { covProblems.push(`${c.id} target 在源码中不存在 ${k}`); continue; }
    if (c.quote !== q.raw) covProblems.push(`${c.id} quote 与源码不一致`);
    if (c.target.array_label !== q.array_label || c.target.label !== q.label) covProblems.push(`${c.id} target label 不一致`);
    if (c.attribution_claim !== quoteAttributionOf(q.raw)) covProblems.push(`${c.id} attribution_claim 不一致`);
  }
  for (const k of extractedByKey.keys()) if (!citTargetSeen.has(k)) covProblems.push(`未登记 target ${k}`);
  const citArrayCounts = tallyBy(citationsList, (c) => c.target?.array);
  add('citations:coverage', covProblems.length === 0 && citationsList.length === 47,
    covProblems.slice(0, 5).join('; ') || `${citationsList.length}/${compendiumQuotes.length} 条与 src/data/compendium.ts 逐字一致（${Object.entries(citArrayCounts).map(([k, v]) => `${k} ${v}`).join(' / ')}）`);

  // 10.2 citations：ID 唯一且 CIT-001..N 连续
  const citIds = citationsList.map((c) => c.id);
  const citIdSeqOk = citIds.length === 47 && new Set(citIds).size === 47
    && citationsList.every((c, i) => c.id === `CIT-${String(i + 1).padStart(3, '0')}`);
  add('citations:ids-unique', citIdSeqOk, citIdSeqOk ? `CIT-001..CIT-${String(citationsList.length).padStart(3, '0')} 连续唯一` : `ID 异常：${citIds.filter((x, i) => x !== `CIT-${String(i + 1).padStart(3, '0')}`).slice(0, 5).join(',')}`);

  // 10.3 citations：target 结构合法
  const badTargets = [];
  for (const c of citationsList) {
    const t = c.target || {};
    if (t.kind !== 'compendium.item') badTargets.push(`${c.id} kind=${t.kind}`);
    if (!COMPENDIUM_ARRAYS.has(t.array)) badTargets.push(`${c.id} array=${t.array}`);
    if (!COMPENDIUM_FIELDS.has(t.field)) badTargets.push(`${c.id} field=${t.field}`);
    if (!t.ref || !t.label) badTargets.push(`${c.id} 缺 ref/label`);
  }
  add('citations:targets-exist', badTargets.length === 0 && citTargetSeen.size === compendiumQuotes.length,
    badTargets.slice(0, 5).join('; ') || `${citTargetSeen.size} 个 target（4 数组 × 3 字段）全部可解析`);

  // 10.4 citations：kb_refs 可解析
  const unresolvedCitRefs = [];
  const citRefsAll = new Set();
  let citSegRefCount = 0;
  for (const c of citationsList) {
    for (const r of c.kb_refs || []) { citRefsAll.add(r); if (!allCorpusIds.has(r)) unresolvedCitRefs.push(`${c.id}→${r}`); }
    for (const s of c.segments || []) {
      for (const r of s.kb_refs || []) {
        citSegRefCount++;
        citRefsAll.add(r);
        if (!allCorpusIds.has(r)) unresolvedCitRefs.push(`${c.id}→${r}`);
      }
    }
  }
  add('citations:kb-refs-resolve', unresolvedCitRefs.length === 0,
    unresolvedCitRefs.slice(0, 5).join(', ') || `${citRefsAll.size} 个条目（${citSegRefCount} 次段引用）全部解析到语料`);

  // 10.5 citations：逐段复算（verbatim 子串 / adapted LCS≥8 且非子串 / 分段按序覆盖 / status 推导 / verified / note）
  const citProblems = [];
  for (const c of citationsList) {
    if (!CIT_STATUSES.includes(c.status)) citProblems.push(`${c.id} status 非法 ${c.status}`);
    if (c.verified !== (c.status === 'verbatim')) citProblems.push(`${c.id} verified 标志与 status 不符`);
    if (!c.attribution_note || c.attribution_note.trim().length < 8) citProblems.push(`${c.id} 缺 attribution_note`);
    const segs = c.segments || [];
    if (!segs.length) { citProblems.push(`${c.id} 无 segments`); continue; }
    const body = normCjk(quoteBodyOf(c.quote));
    const covered = segs.map((s) => normCjk(s.text)).join('');
    if (covered !== body) citProblems.push(`${c.id} 分段未按序完整覆盖正文（${covered.length}/${body.length}）`);
    const refUnion = new Set();
    let segBad = false;
    for (const s of segs) {
      if (!SEG_STATUSES.includes(s.status)) { citProblems.push(`${c.id} 段状态非法 ${s.status}`); segBad = true; continue; }
      const refs = s.kb_refs || [];
      const ns = normCjk(s.text);
      if (!ns) { citProblems.push(`${c.id} 存在空段`); segBad = true; continue; }
      if (s.status === 'verbatim') {
        if (!refs.length) { citProblems.push(`${c.id} verbatim 段无 kb_refs`); segBad = true; continue; }
        const hit = refs.some((r) => allCorpusIds.has(r) && normCjk(corpusTextById.get(r)).includes(ns));
        if (!hit) citProblems.push(`${c.id} verbatim 未命中：${s.text.slice(0, 16)}`);
      } else if (s.status === 'adapted') {
        if (!refs.length) { citProblems.push(`${c.id} adapted 段无 kb_refs`); segBad = true; continue; }
        const best = Math.max(...refs.map((r) => (allCorpusIds.has(r) ? lcsLength(ns, normCjk(corpusTextById.get(r))) : 0)));
        const isSub = refs.some((r) => allCorpusIds.has(r) && normCjk(corpusTextById.get(r)).includes(ns));
        if (best < 8 || isSub) citProblems.push(`${c.id} adapted LCS=${best} 子串=${isSub}：${s.text.slice(0, 16)}`);
      } else if (refs.length) {
        citProblems.push(`${c.id} ${s.status} 段不应带 kb_refs`);
      }
      for (const r of refs) refUnion.add(r);
    }
    if (!segBad) {
      const expectRefs = [...refUnion].sort();
      if (JSON.stringify(expectRefs) !== JSON.stringify([...(c.kb_refs || [])].sort())) citProblems.push(`${c.id} kb_refs 非分段并集`);
      const sts = segs.map((s) => s.status);
      const derived = sts.every((x) => x === 'verbatim') ? 'verbatim'
        : sts.includes('verbatim') ? 'partial'
          : sts.includes('adapted') ? 'adapted'
            : sts.includes('unresolved') ? 'unresolved' : 'editorial';
      if (derived !== c.status) citProblems.push(`${c.id} status 应为 ${derived}（实为 ${c.status}）`);
    }
  }
  const segStatusCounts = tallyBy(citationsList.flatMap((c) => c.segments || []), (s) => s.status);
  add('citations:kb-refs-verification', citProblems.length === 0 && citationsList.length === 47,
    citProblems.slice(0, 5).join('; ') || `${citationsList.length} 条逐段复算通过（verbatim 子串 / adapted LCS≥8 非子串 / 按序覆盖 / 推导一致）；分段 ${JSON.stringify(segStatusCounts)}`);

  // 10.6 citations：状态分布与 index / manifest 一致
  const citByStatus = tallyBy(citationsList, (c) => c.status);
  const citByArray = tallyBy(citationsList, (c) => c.target?.array);
  const distOk = citationsIndex.total === citationsList.length
    && citationsIndex.total === manifest.counts.citations_total
    && citationsIndex.kb_version === KB_VERSION
    && stableStringify(citationsIndex.by_status) === stableStringify(citByStatus)
    && stableStringify(manifest.counts.citations_by_status) === stableStringify(citByStatus)
    && stableStringify(citationsIndex.by_array) === stableStringify(citByArray)
    && stableStringify(manifest.counts.citations_by_array) === stableStringify(citByArray)
    && stableStringify(citationsIndex.segment_status) === stableStringify(segStatusCounts)
    && stableStringify(manifest.counts.citation_segment_status) === stableStringify(segStatusCounts)
    && stableStringify(citationsIndex.citations) === stableStringify(citationsList);
  add('citations:status-distribution', distOk,
    distOk ? `status ${JSON.stringify(citByStatus)} ｜ 分段 ${JSON.stringify(segStatusCounts)} ｜ index 与 manifest 一致` : 'index/citations.json 或 manifest.counts 与 citations.json 不一致（请重跑 build）');

  // 10.7 garden-aliases：字段、正名冲突、唯一性、evidence 行有效
  const gAliases = aliasDoc.aliases || [];
  const gardenIdSet = new Set(gardens.map((g) => g.id));
  const gardenNameById = new Map(gardens.map((g) => [g.id, g.name]));
  const aliasProblems = [];
  const aliasNormSeen = new Map();
  const aliasGardenIds = new Set();
  const evCache = new Map();
  for (const a of gAliases) {
    const tag = `${a.garden_name || '?'}/${a.alias || '?'}`;
    if (!gardenIdSet.has(a.garden_id)) aliasProblems.push(`${tag} garden_id 不存在`);
    else if (gardenNameById.get(a.garden_id) !== a.garden_name) aliasProblems.push(`${tag} garden_name 不符`);
    if (!a.alias || !a.normalized) { aliasProblems.push(`${tag} 空别名`); continue; }
    if (normCjk(a.alias) !== a.normalized) aliasProblems.push(`${tag} normalized≠normCjk(alias)`);
    if (a.normalized.length < 2) aliasProblems.push(`${tag} 归一后不足 2 字`);
    if (a.alias === a.garden_name) aliasProblems.push(`${tag} 别名与正名相同`);
    if (gardenNames.has(a.alias)) aliasProblems.push(`${tag} 别名与其他园正名冲突`);
    if (aliasNormSeen.has(a.normalized)) aliasProblems.push(`${tag} 与 ${aliasNormSeen.get(a.normalized)} 重复`);
    aliasNormSeen.set(a.normalized, tag);
    if (!['historical-name', 'alternate-name', 'institution-name'].includes(a.kind)) aliasProblems.push(`${tag} kind=${a.kind}`);
    if (a.verification !== 'A') aliasProblems.push(`${tag} verification=${a.verification}`);
    if (!a.note || a.note.trim().length < 4) aliasProblems.push(`${tag} 缺 note`);
    const em = /^(src\/data\/gardens[\w-]*\.ts):(\d+)$/.exec(a.evidence || '');
    if (!em) aliasProblems.push(`${tag} evidence 格式 ${a.evidence}`);
    else {
      const fp = path.join(REPO_ROOT, em[1]);
      if (!evCache.has(fp)) {
        try { evCache.set(fp, fs.readFileSync(fp, 'utf8').split('\n')); } catch { evCache.set(fp, null); }
      }
      const lines = evCache.get(fp);
      const ln = Number(em[2]);
      if (!lines) aliasProblems.push(`${tag} evidence 文件不存在 ${em[1]}`);
      else if (ln < 1 || ln > lines.length) aliasProblems.push(`${tag} evidence 行号越界 ${em[1]}:${ln}`);
      else if (!lines[ln - 1].includes(a.alias)) aliasProblems.push(`${tag} evidence 行未出现该别名 ${em[1]}:${ln}`);
    }
    aliasGardenIds.add(a.garden_id);
  }
  const aliasCountOk = gAliases.length === 62 && aliasGardenIds.size === 50
    && aliasDoc.counts?.aliases === 62 && aliasDoc.counts?.gardens_with_alias === 50
    && manifest.counts.garden_aliases === 62 && manifest.counts.garden_alias_gardens === 50;
  add('garden-aliases:valid', aliasProblems.length === 0 && aliasCountOk,
    aliasProblems.slice(0, 5).join('; ') || `${gAliases.length} 条别名（${aliasGardenIds.size} 园），无正名冲突/重复，evidence 行均含该别名`);

  // 10.8 garden-aliases：exclusions 规则与重新计算的命中一致
  const exclusions = aliasDoc.mention_exclusions || [];
  const exclProblems = [];
  for (const [i, x] of exclusions.entries()) {
    if (!gardenIdSet.has(x.garden_id)) exclProblems.push(`exclusion[${i}] garden_id=${x.garden_id}`);
    if (!x.reason || x.reason.trim().length < 4) exclProblems.push(`exclusion[${i}] 缺 reason`);
    if (!x.term && !x.entryId && !x.ifContains) exclProblems.push(`exclusion[${i}] 空条件`);
    if (x.entryId && !allCorpusIds.has(x.entryId)) exclProblems.push(`exclusion[${i}] entryId=${x.entryId} 不存在`);
  }
  const literalRecords = buildLiteralRecords({ paragraphs, figures, glossary, yuandaoSections: ydSections, generalEntries: general, classicEntries });
  const literalIndex = buildLiteralIndex({ records: literalRecords, gardens, aliasDoc });
  const usageMatches = stableStringify(literalIndex.exclusion_usage) === stableStringify(crossrefs.garden_literal_exclusion_usage);
  const unusedRules = literalIndex.exclusion_usage.filter((u) => !u.hits);
  add('garden-aliases:exclusions',
    exclProblems.length === 0 && usageMatches && unusedRules.length === 0
    && exclusions.length === 30 && manifest.counts.garden_alias_exclusions === 30,
    exclProblems.concat(usageMatches ? [] : ['crossrefs.garden_literal_exclusion_usage 与重算不一致'], unusedRules.map((u) => `规则[${u.index}] 0 命中`)).slice(0, 5).join('; ')
      || `${exclusions.length} 条规则全部命中（共排除误配 ${literalIndex.counts.excluded_hits} 处），与重算一致`);

  // 10.8b 景点级字面提及：landmark_exclusions 规则有效且全部命中；误配不再进入 LANDMARK_KB_LINKS.original
  const lmExclusions = aliasDoc.landmark_exclusions || [];
  const lmProblems = [];
  const officialLm = parseOfficialLandmarks();
  const lmKeySet = new Set(officialLm.map((x) => `${x.gardenId}:${x.name}`));
  for (const [i, x] of lmExclusions.entries()) {
    if (!gardenIdSet.has(x.garden_id)) lmProblems.push(`lmExclusion[${i}] garden_id=${x.garden_id}`);
    if (!x.landmark || !lmKeySet.has(`${x.garden_id}:${x.landmark}`)) lmProblems.push(`lmExclusion[${i}] 景点不存在 ${x.garden_id}:${x.landmark}`);
    if (!x.reason || x.reason.trim().length < 4) lmProblems.push(`lmExclusion[${i}] 缺 reason`);
    if (!x.term && !x.entryId) lmProblems.push(`lmExclusion[${i}] 空条件`);
    if (x.entryId && !allCorpusIds.has(x.entryId)) lmProblems.push(`lmExclusion[${i}] entryId=${x.entryId} 不存在`);
  }
  const lmBuilt = buildLandmarkLinks({ literalRecords, aliasDoc });
  const lmUnused = lmBuilt.exclusion_usage.filter((u) => !u.hits);
  const lmStill = [];
  for (const u of lmBuilt.exclusion_usage) {
    const key = `${u.garden_id}:${u.landmark}`;
    const link = lmBuilt.links[key];
    if (!link) continue;
    if (u.entryId && link.original.includes(u.entryId)) lmStill.push(`${key} 仍含 ${u.entryId}`);
  }
  const lmOrig = Object.entries(lmBuilt.links).filter(([, v]) => v.original.length).map(([k, v]) => `${k}=${v.original.join('+')}`);
  add('landmark-exclusions:valid',
    lmProblems.length === 0 && lmUnused.length === 0 && lmStill.length === 0
    && aliasDoc.counts?.landmark_exclusions === lmExclusions.length,
    lmProblems.concat(lmStill, lmUnused.map((u) => `规则[${u.index}] 0 命中`)).slice(0, 5).join('; ')
      || `${lmExclusions.length} 条景点误配规则全部命中并剔除（余 original 命中：${lmOrig.join('；') || '无'}）`);

  // 10.9 字面提及索引：重算比对 crossrefs / gardens.json / manifest
  const litProblems = [];
  if (aliasDoc.counts?.exclusions !== exclusions.length) litProblems.push('aliasDoc.counts.exclusions≠规则数');
  if (stableStringify(literalIndex.by_garden) !== stableStringify(crossrefs.garden_mentions_literal)) litProblems.push('garden_mentions_literal 与重算不一致');
  if (stableStringify(literalIndex.counts) !== stableStringify(crossrefs.garden_literal_counts)) litProblems.push('garden_literal_counts 与重算不一致');
  const cc = crossrefs.counts;
  if (cc.garden_literal_name_hits !== literalIndex.counts.name_hits || cc.garden_literal_alias_hits !== literalIndex.counts.alias_hits
    || cc.garden_literal_excluded_hits !== literalIndex.counts.excluded_hits || cc.gardens_with_literal_mentions !== literalIndex.counts.gardens_with_any_hits) litProblems.push('crossrefs.counts 字面字段与重算不一致');
  const mc = manifest.counts;
  if (mc.garden_literal_name_hits !== literalIndex.counts.name_hits || mc.garden_literal_alias_hits !== literalIndex.counts.alias_hits
    || mc.garden_literal_excluded_hits !== literalIndex.counts.excluded_hits || mc.gardens_with_literal_mentions !== literalIndex.counts.gardens_with_any_hits) litProblems.push('manifest.counts 字面字段与重算不一致');
  const gidx = gardensIndex.gardens || [];
  if (gidx.length !== gardens.length) litProblems.push(`gardens.json 条数 ${gidx.length}≠${gardens.length}`);
  for (const g of gidx) {
    const lg = literalIndex.by_garden[g.name];
    const km = g.kb_mentions || {};
    const expectAliasLayer = {};
    let expectAliasCount = 0;
    const expectTerms = [];
    for (const a of lg?.aliases || []) {
      expectAliasCount += a.count;
      for (const [k, v] of Object.entries(a.by_layer)) expectAliasLayer[k] = (expectAliasLayer[k] || 0) + v;
      if (a.count > 0) expectTerms.push({ alias: a.alias, count: a.count, by_layer: a.by_layer });
    }
    const expectLiteral = { count: lg?.name.count || 0, by_layer: lg?.name.by_layer || {}, by_tier: lg?.name.by_tier || {} };
    const expectAlias = { count: expectAliasCount, by_layer: expectAliasLayer, terms: expectTerms };
    if (stableStringify(km.literal) !== stableStringify(expectLiteral)) litProblems.push(`${g.name} literal`);
    if (stableStringify(km.alias) !== stableStringify(expectAlias)) litProblems.push(`${g.name} alias`);
    if (km.excluded !== (lg?.excluded || []).length) litProblems.push(`${g.name} excluded`);
    if (km.count !== (km.paragraphs || []).length + (km.sections || []).length) litProblems.push(`${g.name} 编目 count 被字面改动`);
  }
  add('index:gardens-literal', litProblems.length === 0,
    litProblems.slice(0, 5).join('; ') || `重算一致：正名 ${literalIndex.counts.name_hits} / 别名 ${literalIndex.counts.alias_hits} / 排除 ${literalIndex.counts.excluded_hits}（扫描 ${literalIndex.counts.records_scanned} 条记录，${literalIndex.counts.gardens_with_any_hits} 园有字面命中）；108 园编目字段不变`);

  // 10.10 manifest：phase3 输入/输出登记
  const needInputs3 = ['knowledge/kb/citations.json', 'knowledge/kb/garden-aliases.json', 'knowledge/kb/data/trad2simp.tsv'];
  const needOutputs3 = ['knowledge/kb/index/citations.json', 'knowledge/kb/generated/citations.report.md'];
  const inputPathSet = new Set(manifest.inputs.map((i) => i.path));
  const miss3 = [...needInputs3.filter((p) => !inputPathSet.has(p)), ...needOutputs3.filter((p) => !outPaths.has(p))];
  add('manifest:phase3-outputs', miss3.length === 0 && manifest.kb_version === KB_VERSION && manifest.schema_version === '2.0.0',
    miss3.length ? `缺：${miss3.join(', ')}` : `3 个新输入 + 2 个新输出已登记（kb_version ${manifest.kb_version}）`);

  // 10.11 导出层：src/data/kb.generated.ts + kb.views.generated.ts 与 KB 重渲染逐字节一致
  const expRes = checkExport();
  const expFiles = expRes.files || [];
  add('export:in-sync', expRes.ok,
    expRes.ok
      ? `${expFiles.map((f) => `${f.relPath}（${f.bytes} B，sha256 ${f.sha256.slice(0, 12)}…）`).join(' + ')} 与 KB 重渲染逐字节一致`
      : expFiles.filter((f) => !f.ok).map((f) => `${f.relPath} ${f.exists ? '内容不一致' : '缺失'}（请运行 npm run kb:export）`).join('; '));

  // ── 11. M3 收尾：schema 单一文档 / backlog 对账 / 对校 / 图像登记 / 映射表 / 机位出处 ──
  const schemaDoc = readText(path.join(KB_DIR, 'schema', 'kb-schema.md'));
  const schemaH1 = schemaDoc.split('\n').filter((l) => l.startsWith('# ')).length;
  const schemaTitleHits = (schemaDoc.match(/# 知识库 v2 数据模式/g) || []).length;
  const schemaSec1Hits = (schemaDoc.match(/^## 1\. 命名空间/gm) || []).length;
  const schemaSecCount = (schemaDoc.match(/^## \d+\. /gm) || []).length;
  const schemaOk = schemaH1 === 1 && schemaTitleHits === 1 && schemaSec1Hits === 1 && schemaSecCount >= 7
    && schemaDoc.includes(`KB ${KB_VERSION}`) && schemaDoc.includes(`kb-schema ${SCHEMA_VERSION}`);
  add('schema:single-doc', schemaOk,
    schemaOk ? `kb-schema.md 单一文档（1 个 H1、${schemaSecCount} 节、版本 KB ${KB_VERSION} / kb-schema ${SCHEMA_VERSION}，无重复副本）`
      : `异常：H1=${schemaH1} 标题出现=${schemaTitleHits} 第1节标题=${schemaSec1Hits} 节数=${schemaSecCount} 版本串=${schemaDoc.includes(`KB ${KB_VERSION}`)}`);

  // 11.1 backlog 对账（backlog-progress.json ↔ corpus/backlog.books.jsonl ↔ manifest）
  const backlogProgress = readJson(path.join(KB_DIR, 'backlog-progress.json'));
  const backlogById = new Map(backlog.map((b) => [b.id, b]));
  const bpProblems = [];
  const bpIds = new Set();
  const covValues = backlogProgress.coverage_values || {};
  for (const e of backlogProgress.entries || []) {
    if (bpIds.has(e.bk)) bpProblems.push(`${e.bk} 重复`);
    bpIds.add(e.bk);
    const b = backlogById.get(e.bk);
    if (!b) { bpProblems.push(`${e.bk} 不存在于 backlog`); continue; }
    if (e.status !== 'ingested' || b.status !== 'ingested') bpProblems.push(`${e.bk} status 不一致（progress=${e.status} corpus=${b.status}）`);
    if (!(e.coverage in covValues) || b.ingested_coverage !== e.coverage) bpProblems.push(`${e.bk} coverage 不一致`);
    if (stableStringify(b.ingested_works || []) !== stableStringify(e.works || [])) bpProblems.push(`${e.bk} ingested_works 不一致`);
    if ((b.ingested_note || '') !== (e.note || '')) bpProblems.push(`${e.bk} ingested_note 不一致`);
    if (stableStringify(b.collation_refs || []) !== stableStringify(e.collation_refs || [])) bpProblems.push(`${e.bk} collation_refs 不一致`);
    for (const wid of e.works || []) if (!classicWorks.some((w) => w.id === wid)) bpProblems.push(`${e.bk} work ${wid} 不存在`);
  }
  for (const b of backlog) {
    if (bpIds.has(b.id)) continue;
    if (b.status !== 'backlog' || b.ingested_works || b.ingested_coverage || b.ingested_note) bpProblems.push(`${b.id} 未列入 progress 但被写入入库字段`);
  }
  add('backlog:reconciliation', bpProblems.length === 0 && (backlogProgress.entries || []).length === 6 && bpIds.size === 6,
    bpProblems.slice(0, 5).join('; ') || `${(backlogProgress.entries || []).length} 条已入库书目（${[...bpIds].join('、')}）与 corpus/backlog.books.jsonl 字段一致；其余 ${backlog.length - bpIds.size} 条保持 backlog`);

  // 11.2 backlog 状态分布（corpus ↔ manifest ↔ kb-stats.md）
  const blByStatus = tallyBy(backlog, (b) => b.status);
  const statsMd = readText(path.join(GENERATED_DIR, 'kb-stats.md'));
  const blStatusOk = backlog.every((b) => ['backlog', 'ingested'].includes(b.status))
    && (blByStatus.ingested || 0) === 6
    && stableStringify(manifest.counts.backlog_by_status) === stableStringify(blByStatus)
    && manifest.counts.backlog_ingested === (blByStatus.ingested || 0)
    && statsMd.includes(`ingested ${blByStatus.ingested || 0}`);
  add('backlog:status-summary', blStatusOk, `状态分布 ${JSON.stringify(blByStatus)}（manifest 与 kb-stats.md 一致）`);

  // 11.3 对校快照哈希（sources/open/collation，独立于 wikisource 34 页索引）
  const collationIndex = readJson(path.join(SOURCES_DIR, 'open', 'collation', 'index.json'));
  const colPages = collationIndex.pages || [];
  const colProblems = [];
  for (const p of colPages) {
    const f = path.join(REPO_ROOT, p.file);
    if (!fs.existsSync(f)) { colProblems.push(`${p.slug} 文件缺失`); continue; }
    if (crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') !== p.sha256) colProblems.push(`${p.slug} sha256 不一致`);
    if (!p.revid || !p.oldid_url) colProblems.push(`${p.slug} 缺 revid/oldid_url`);
  }
  const colHashOk = colPages.length === 5 && colProblems.length === 0
    && wsIndex.pages.every((p) => !colPages.some((c) => c.slug === p.slug))
    && inputPathSet.has('knowledge/sources/open/collation/index.json');
  add('collation-snapshots:hash', colHashOk,
    colProblems.slice(0, 4).join('; ') || `${colPages.length} 个对校快照 sha256 与 index 一致（revid ${colPages.map((p) => p.revid).join('/')}），独立于 wikisource ${wsIndex.pages.length} 页索引`);

  // 11.4 对校记录（collations.json ↔ open-sources.json ↔ collation index）
  const collationsDoc = readJson(path.join(KB_DIR, 'collations.json'));
  const collationsList = collationsDoc.collations || [];
  const colCheck = [];
  const colIdsExpected = ['COL-001', 'COL-002', 'COL-003'];
  if (stableStringify(collationsList.map((c) => c.id)) !== stableStringify(colIdsExpected)) colCheck.push(`collations 应为 COL-001..003（实为 ${collationsList.map((c) => c.id).join(',')}）`);
  const openById = new Map(openResources.map((r) => [r.id, r]));
  for (const c of collationsList) {
    const s = c.stats || {};
    if (c.replaced_main_text !== false) colCheck.push(`${c.id} replaced_main_text 非 false`);
    if (!(c.work_ids || []).length || (c.work_ids || []).some((w) => !classicWorks.some((x) => x.id === w))) colCheck.push(`${c.id} work_ids 非法`);
    if (s.matched !== (s.identical_after_norm || 0) + (s.differing || 0)) colCheck.push(`${c.id} matched≠全同+有异`);
    if (!(s.matched > 0)) colCheck.push(`${c.id} 无对齐条目`);
    if (!c.conclusion || c.conclusion.length < 20) colCheck.push(`${c.id} 缺 conclusion`);
    const mr = c.manual_review || {};
    if (!mr.reviewed_on || !mr.reviewer || !Array.isArray(mr.checks) || !mr.checks.length || !Array.isArray(mr.findings) || !['pass', 'pass_with_caveats', 'fail'].includes(mr.verdict)) colCheck.push(`${c.id} 缺 manual_review 抽检记录（reviewed_on/reviewer/verdict/checks/findings）`);
    if (!(c.snapshots || []).length) colCheck.push(`${c.id} 缺 snapshots`);
    for (const sn of c.snapshots || []) {
      const ip = colPages.find((p) => p.slug === sn.slug);
      if (!ip) colCheck.push(`${c.id} 快照 ${sn.slug} 不在 collation index`);
      else if (ip.revid !== sn.revid || ip.sha256 !== sn.sha256) colCheck.push(`${c.id} 快照 ${sn.slug} revid/sha256 与 index 不符`);
    }
    const or = openById.get(c.or_id);
    if (!or) colCheck.push(`${c.id} or_id ${c.or_id} 不在开放资源登记`);
    else {
      if (or.collation_record !== c.id) colCheck.push(`${or.id} collation_record≠${c.id}`);
      if (or.status !== 'evaluated-not-adopted') colCheck.push(`${or.id} status=${or.status}（应为 evaluated-not-adopted）`);
    }
  }
  for (const r of openResources) {
    if (r.collation_record && !collationsList.some((c) => c.id === r.collation_record && c.or_id === r.id)) colCheck.push(`${r.id} collation_record ${r.collation_record} 无效`);
  }
  add('collations:valid', colCheck.length === 0 && manifest.counts.collations_total === collationsList.length,
    colCheck.slice(0, 5).join('; ') || `${collationsList.length} 条对校（${collationsList.map((c) => `${c.id}:${c.or_id}:${c.stats.matched}对齐/${c.stats.differing}有异`).join('；')}），不替换主本；OR 状态 evaluated-not-adopted；均含 manual_review 抽检记录（${[...new Set(collationsList.map((c) => c.manual_review?.reviewed_on))].join('/')}）`);

  // 11.5 古画图像元数据登记（image-sources.json）
  const imageSourcesDoc = readJson(path.join(KB_DIR, 'image-sources.json'));
  const imgEntries = imageSourcesDoc.entries || [];
  const imgProblems = [];
  const expImgIds = ['IMG-001', 'IMG-002', 'IMG-003', 'IMG-004', 'IMG-005'];
  if (stableStringify(imgEntries.map((e) => e.id)) !== stableStringify(expImgIds)) imgProblems.push('IMG id 应为 IMG-001..005');
  const backlogIds = new Set(backlog.map((b) => b.id));
  for (const [i, e] of imgEntries.entries()) {
    const expBk = `BK-0${33 + i}`;
    if (e.bk !== expBk) imgProblems.push(`${e.id} bk=${e.bk}（应 ${expBk}）`);
    if (!backlogIds.has(e.bk)) imgProblems.push(`${e.id} bk=${e.bk} 不在 backlog`);
    for (const f of ['title', 'artist', 'date', 'medium', 'original_copyright', 'digital_reuse', 'verified_on', 'verified_status']) {
      if (!e[f] || String(e[f]).trim().length < 2) imgProblems.push(`${e.id} 缺 ${f}`);
    }
    if (e.verified_status && !['confirmed', 'corrected', 'partially-verified', 'unverified'].includes(e.verified_status)) imgProblems.push(`${e.id} verified_status=${e.verified_status}`);
    if (!Array.isArray(e.holdings) || !e.holdings.length || e.holdings.some((h) => !h.institution || !h.collection)) imgProblems.push(`${e.id} holdings 不完整`);
    if (!Array.isArray(e.urls) || !e.urls.length || e.urls.some((u) => !/^https:\/\//.test(u))) imgProblems.push(`${e.id} urls 非法`);
    if (e.image_downloaded !== false) imgProblems.push(`${e.id} image_downloaded 应为 false`);
  }
  const imgOk = imgProblems.length === 0 && imgEntries.length === 5
    && typeof imageSourcesDoc.verification_note === 'string' && imageSourcesDoc.verification_note.length > 10
    && manifest.counts.image_sources_total === imgEntries.length;
  add('image-sources:valid', imgOk, imgProblems.slice(0, 5).join('; ') || `${imgEntries.length} 条古画元数据登记（BK-033～BK-037），均 image_downloaded=false、逐条 verified_on/verified_status 与复核说明（2026-12-26 联网复核，部分条目仍有未核实项）`);

  // 11.6 拆解映射表（anatomy-map.json）：6 层 / 4 构件 / 形制（ElementKind）
  const ANATOMY_LAYERS = ['terrain', 'rockery', 'walls', 'corridors', 'buildings', 'flora'];
  const ANATOMY_PARTS = ['roof', 'timber', 'lattice', 'foundation'];
  const ELEMENT_KINDS = ['hall_main', 'hall_mandarin', 'study', 'pavilion_hex', 'pavilion_square', 'pavilion_fan', 'pavilion_half', 'tower', 'waterside_lounge', 'stone_boat',
    'corridor_straight', 'corridor_corner', 'corridor_water', 'bridge_zigzag', 'bridge_arch', 'stepping_stones', 'wall_white', 'gate_moon', 'gate_begonia', 'wall_lattice',
    'rock_taihu_peak', 'rock_yellow_hill', 'rock_cave', 'rock_scatter', 'tree_pine', 'tree_willow', 'tree_maple', 'bamboo_grove', 'tree_plum', 'tree_magnolia',
    'tree_osmanthus', 'plant_banana', 'lotus_pond', 'lantern_stone', 'stone_table'];
  const TYPOLOGY_KINDS = ['hall_main', 'hall_mandarin', 'study', 'pavilion_hex', 'pavilion_fan', 'tower', 'waterside_lounge', 'stone_boat', 'corridor_water', 'bridge_zigzag', 'gate_moon'];
  const RELATIONS = ['direct', 'related'];
  const anatomyMapDoc = readJson(path.join(KB_DIR, 'anatomy-map.json'));
  const anProblems = [];
  let anAnchorCount = 0;
  const checkRefGroup = (label, grouped, allowedKeys) => {
    for (const [k, refs] of Object.entries(grouped || {})) {
      if (allowedKeys && !allowedKeys.includes(k)) anProblems.push(`${label} 非法键 ${k}`);
      if (!Array.isArray(refs) || !refs.length) { anProblems.push(`${label}.${k} 空`); continue; }
      const seen = new Set();
      for (const r of refs) {
        anAnchorCount += 1;
        if (!allCorpusIds.has(r.id)) anProblems.push(`${label}.${k}→${r.id} 不存在`);
        if (seen.has(r.id)) anProblems.push(`${label}.${k} 重复 ${r.id}`);
        seen.add(r.id);
        if (!RELATIONS.includes(r.relation)) anProblems.push(`${label}.${k}→${r.id} relation=${r.relation}`);
        if (!r.note || r.note.trim().length < 4) anProblems.push(`${label}.${k}→${r.id} 缺 note`);
        if (r.relation === 'related' && !/相关|非专述|批评/.test(r.note)) anProblems.push(`${label}.${k}→${r.id} related 缺「相关」说明`);
      }
    }
  };
  checkRefGroup('layers', anatomyMapDoc.layers, ANATOMY_LAYERS);
  checkRefGroup('parts', anatomyMapDoc.parts, ANATOMY_PARTS);
  checkRefGroup('kinds', anatomyMapDoc.kinds, ELEMENT_KINDS);
  if (stableStringify(Object.keys(anatomyMapDoc.layers || {}).sort()) !== stableStringify([...ANATOMY_LAYERS].sort())) anProblems.push('layers 未覆盖 6 层');
  if (stableStringify(Object.keys(anatomyMapDoc.parts || {}).sort()) !== stableStringify([...ANATOMY_PARTS].sort())) anProblems.push('parts 未覆盖 4 构件');
  const mappedKinds = Object.keys(anatomyMapDoc.kinds || {});
  if (mappedKinds.length < 30) anProblems.push(`kinds 仅映射 ${mappedKinds.length} 个（应 ≥30）`);
  const typoMissing = TYPOLOGY_KINDS.filter((k) => !mappedKinds.includes(k));
  if (typoMissing.join(',') !== 'stone_boat') anProblems.push(`ARCHITECTURE_TYPOLOGIES 未映射项应仅 stone_boat（实为 ${typoMissing.join(',') || '无'}）`);
  const anCountsOk = manifest.counts.anatomy_map_layers === Object.keys(anatomyMapDoc.layers || {}).length
    && manifest.counts.anatomy_map_parts === Object.keys(anatomyMapDoc.parts || {}).length
    && manifest.counts.anatomy_map_kinds === mappedKinds.length
    && manifest.counts.anatomy_map_anchors === anAnchorCount;
  if (!statsMd.includes(`锚点 ${anAnchorCount} 条`)) anProblems.push(`kb-stats.md 未显示解剖锚点数 ${anAnchorCount}`);
  add('anatomy-map:valid', anProblems.length === 0 && anCountsOk,
    anProblems.slice(0, 5).join('; ') || `6 层 / 4 构件 / ${mappedKinds.length} 形制，锚点 ${anAnchorCount} 条全部可解析；11 形制中 10 个有锚点（stone_boat 石舫无原典锚点未映射）`);

  // 11.7 纹样铺地锚点（design-motifs.json ↔ LATTICE_MOTIFS / PAVING_PATTERNS）
  const LATTICE_IDS = ['lattice-ice-crack', 'lattice-begonia', 'lattice-swastika', 'lattice-octagonal', 'lattice-rhombus', 'lattice-ruyi', 'lattice-plum', 'lattice-fan', 'lattice-vase', 'lattice-bamboo'];
  const PAVING_IDS = ['paving-ice-crack', 'paving-crane-deer', 'paving-begonia', 'paving-bubujin', 'paving-coins', 'paving-mat-weave', 'paving-herringbone'];
  const designMotifsDoc = readJson(path.join(KB_DIR, 'design-motifs.json'));
  const dmProblems = [];
  const dmCheck = (label, grouped, expectedIds) => {
    if (stableStringify(Object.keys(grouped || {}).sort()) !== stableStringify([...expectedIds].sort())) dmProblems.push(`${label} 键与 compendium 不一致`);
    for (const [k, refs] of Object.entries(grouped || {})) {
      if (!expectedIds.includes(k)) continue;
      if (!Array.isArray(refs) || !refs.length) { dmProblems.push(`${label}.${k} 空`); continue; }
      for (const r of refs) {
        if (!allCorpusIds.has(r.id)) dmProblems.push(`${label}.${k}→${r.id} 不存在`);
        if (!RELATIONS.includes(r.relation)) dmProblems.push(`${label}.${k}→${r.id} relation=${r.relation}`);
        if (!r.note || r.note.trim().length < 4) dmProblems.push(`${label}.${k}→${r.id} 缺 note`);
        if (r.relation === 'related' && !/相关|非专述|批评/.test(r.note)) dmProblems.push(`${label}.${k}→${r.id} related 缺「相关」说明`);
      }
    }
  };
  dmCheck('lattice', designMotifsDoc.lattice, LATTICE_IDS);
  dmCheck('paving', designMotifsDoc.paving, PAVING_IDS);
  const sq = designMotifsDoc.studio_quotes || [];
  if (sq.length !== 2) dmProblems.push(`studio_quotes 应为 2 条（实为 ${sq.length}）`);
  for (const q of sq) {
    if (!allCorpusIds.has(q.entry_id)) dmProblems.push(`studio_quotes→${q.entry_id} 不存在`);
    else if (!paraIds.has(q.entry_id)) dmProblems.push(`studio_quotes→${q.entry_id} 非《园冶》原文段`);
    if (!q.note || q.note.trim().length < 4) dmProblems.push(`studio_quotes ${q.entry_id} 缺 note`);
  }
  const dmCountsOk = manifest.counts.design_motif_lattice === Object.keys(designMotifsDoc.lattice || {}).length
    && manifest.counts.design_motif_paving === Object.keys(designMotifsDoc.paving || {}).length
    && manifest.counts.design_motif_studio_quotes === sq.length;
  add('design-motifs:valid', dmProblems.length === 0 && dmCountsOk,
    dmProblems.slice(0, 5).join('; ') || `${Object.keys(designMotifsDoc.lattice || {}).length} 漏窗 / ${Object.keys(designMotifsDoc.paving || {}).length} 铺地锚点全部可解析（related 均带「相关」说明）；工坊评语 ${sq.length} 条引已核《园冶》原文段`);

  // 11.8 机位引文出处（poetic-quote-sources.json）：扫描记录一致，且仅可核命中者方可登记
  const poeticQuoteSourcesDoc = readJson(path.join(KB_DIR, 'poetic-quote-sources.json'));
  const pqEntries = poeticQuoteSourcesDoc.entries || [];
  const pqScan = poeticQuoteSourcesDoc.scan_record || {};
  const pqProblems = [];
  for (const [k, exp] of [['viewpoints_total', 437], ['quotes_with_poeticQuote', 386], ['unique_quotes', 381], ['quotes_scanned', 386], ['exact_substring_hits', 0], ['longest_common_substring_min_chars', 0]]) {
    if (pqScan[k] !== exp) pqProblems.push(`scan_record.${k}=${pqScan[k]}（应 ${exp}）`);
  }
  if (pqScan.quotes_scanned !== pqScan.quotes_with_poeticQuote) pqProblems.push('quotes_scanned 与 quotes_with_poeticQuote 不一致');
  if (pqScan.exact_substring_hits === 0 && pqEntries.length !== 0) pqProblems.push('0 命中但 entries 非空');
  for (const e of pqEntries) {
    if (!e.quote || !e.entry_id) { pqProblems.push('entry 缺 quote/entry_id'); continue; }
    if (!allCorpusIds.has(e.entry_id)) { pqProblems.push(`entry→${e.entry_id} 不存在`); continue; }
    const nq = normCjk(e.quote);
    if (nq.length < 2) pqProblems.push(`quote 不足 2 字：${e.quote}`);
    else if (!normCjk(corpusTextById.get(e.entry_id) || '').includes(nq)) pqProblems.push(`quote 未逐字命中 ${e.entry_id}：${e.quote}`);
  }
  const pqOk = pqProblems.length === 0 && manifest.counts.poetic_quote_sources_entries === pqEntries.length;
  add('poetic-quote-sources:valid', pqOk,
    pqProblems.slice(0, 5).join('; ') || `scan_record 一致（${pqScan.viewpoints_total} 机位 / ${pqScan.quotes_scanned} 条引文 / 唯一 ${pqScan.unique_quotes} / 逐字命中 ${pqScan.exact_substring_hits}）；登记 ${pqEntries.length} 条（仅可核命中者可登记）`);

  // 11.9 manifest：M3 输入/快照登记
  const needInputsM3 = [
    'knowledge/kb/backlog-progress.json', 'knowledge/kb/collations.json', 'knowledge/kb/collations-review.json', 'knowledge/kb/image-sources.json',
    'knowledge/kb/anatomy-map.json', 'knowledge/kb/design-motifs.json', 'knowledge/kb/poetic-quote-sources.json',
    'knowledge/sources/open/collation/index.json',
  ];
  const needOutputsM3 = ['knowledge/kb/corpus/backlog.books.jsonl', 'knowledge/kb/generated/kb-stats.md', 'knowledge/kb/generated/open-registry.md'];
  const missM3 = [...needInputsM3.filter((p) => !inputPathSet.has(p)), ...needOutputsM3.filter((p) => !outPaths.has(p))];
  const collTxtInManifest = colPages.every((p) => inputPathSet.has(p.file));
  add('manifest:m3-inputs', missM3.length === 0 && collTxtInManifest && manifest.kb_version === KB_VERSION,
    missM3.length ? `缺：${missM3.join(', ')}` : `7 个新输入 + collation 快照 ${colPages.length} 页已登记（kb_version ${manifest.kb_version}）`);

  // ── 12. 全球化擴建（KB 2.5.0+）：多語言作品 / 多語言快照 / 文本潔淨 / 外字統計 ──
  const gWorks = classicWorks.filter((w) => w.source_kind === 'global');
  const wsWorks = classicWorks.filter((w) => w.source_kind === 'wikisource');
  const langSet = [...new Set(classicWorks.map((w) => w.language))].sort();
  const mlProblems = [];
  if (classicWorks.length !== 28 || wsWorks.length !== 21 || gWorks.length !== 7) mlProblems.push(`works ${classicWorks.length}（ws ${wsWorks.length} / global ${gWorks.length}）`);
  if (langSet.join(',') !== 'de,en,fr,ja,zh') mlProblems.push(`languages=${langSet.join(',')}`);
  for (const w of gWorks) {
    if (!w.source_ids?.length) mlProblems.push(`${w.id} 缺 source_ids`);
    if (w.pages.length !== w.source_ids.length || w.pages.some((pg, i) => pg.slug !== w.source_ids[i])) mlProblems.push(`${w.id} pages≠source_ids`);
    if (!w.language || !w.script || !w.edition) mlProblems.push(`${w.id} 缺 language/script/edition`);
    for (const pg of w.pages) {
      if (!pg.sha256 || !pg.file || !pg.retrieved || !pg.site) { mlProblems.push(`${w.id} page 字段缺`); break; }
      if (!inputPathSet.has(pg.file)) mlProblems.push(`${w.id} 快照未登记输入 ${pg.file}`);
    }
  }
  for (const w of wsWorks) {
    if (!w.pages.every((pg) => pg.revid && pg.oldid_url && pg.pageid)) mlProblems.push(`${w.id} 维基文库页缺 revid/oldid_url`);
  }
  const byLangRe = {};
  for (const w of classicWorks) {
    const k = w.language;
    const a = (byLangRe[k] ||= { works: 0, entries: 0, hanzi_count: 0, char_count: 0 });
    a.works += 1; a.entries += w.entry_count; a.hanzi_count += w.hanzi_count; a.char_count += w.char_count;
  }
  if (stableStringify(manifest.counts.classic_by_language) !== stableStringify(byLangRe)) mlProblems.push('manifest.counts.classic_by_language 与重算不一致');
  if (stableStringify(crossrefs.classics?.by_language) !== stableStringify(byLangRe)) mlProblems.push('crossrefs.classics.by_language 与重算不一致');
  if (!/kana-bigram/.test(search.tokenizer || '') || !/latin-word/.test(search.tokenizer || '')) mlProblems.push(`search.tokenizer=${search.tokenizer}`);
  add('classics:multilingual', mlProblems.length === 0, mlProblems.slice(0, 5).join('; ') || `${classicWorks.length} 部（维基文库 ${wsWorks.length} / 多语言 ${gWorks.length}；语言 ${langSet.join('/')}）：${Object.entries(byLangRe).map(([k, v]) => `${k} ${v.works} 部 ${v.entries} 条`).join('、')}；tokenizer ${search.tokenizer}`);

  const gSnapProbs = [];
  for (const s of globalIdx.sources || []) {
    const f = path.join(REPO_ROOT, s.snapshot.file);
    if (!fs.existsSync(f)) { gSnapProbs.push(`${s.id} 文件缺失`); continue; }
    const buf = fs.readFileSync(f);
    if (crypto.createHash('sha256').update(buf).digest('hex') !== s.snapshot.sha256) gSnapProbs.push(`${s.id} sha256 不一致`);
    if (buf.length !== s.snapshot.bytes) gSnapProbs.push(`${s.id} bytes 不一致`);
    if (!inputPathSet.has(s.snapshot.file)) gSnapProbs.push(`${s.id} 未登记 manifest.inputs`);
    if (!/public-domain/.test(s.license || '')) gSnapProbs.push(`${s.id} license=${s.license}`);
  }
  const gSnapOk = (globalIdx.sources || []).length === 7 && gSnapProbs.length === 0
    && manifest.counts.classic_global_snapshots === 7
    && inputPathSet.has('knowledge/sources/open/global/index.json');
  add('refs:global-snapshots', gSnapOk, gSnapProbs.slice(0, 4).join('; ') || `${(globalIdx.sources || []).length} 个多语言快照 sha256/bytes 与 global/index.json 一致并登记为输入（${(globalIdx.sources || []).map((s) => s.id).join('、')}）`);

  const FORBIDDEN = [/［＃/, /底本：/, /入力：/, /校正：/, /\*\*\* START OF/, /\*\*\* END OF/, /Project Gutenberg/, /Transcriber/i, /Quaintance/, /\{\{|\}\}/, /\[\[|\]\]/];
  const dirtyEntries = [];
  for (const e of classicEntries) {
    const t = (e.heading || '') + '\n' + (e.paragraphs || []).join('\n');
    for (const re of FORBIDDEN) if (re.test(t)) { dirtyEntries.push(`${e.id}:${re.source}`); break; }
  }
  add('content:classics-clean', dirtyEntries.length === 0, dirtyEntries.slice(0, 4).join(', ') || `${classicEntries.length} 条无残馀标记（无青空文庫 ［＃ 注记 / PG 头尾与许可 / 1978 导论 / {{}} / [[]]）`);

  const gaijiWorks = classicWorks.filter((w) => w.gaiji);
  const gaijiProblems = [];
  for (const w of gaijiWorks) {
    const es = classicEntries.filter((e) => e.work === w.id);
    const ph = es.reduce((n, e) => n + (e.gaiji_placeholders || []).length, 0);
    const rs = es.reduce((n, e) => n + (e.gaiji_resolved || []).length, 0);
    let marks = 0;
    for (const e of es) {
      const t = (e.heading || '') + '\n' + e.paragraphs.join('\n');
      marks += (t.match(/〓/g) || []).length;
    }
    if (ph !== w.gaiji.placeholder || rs !== w.gaiji.resolved || ph + rs !== w.gaiji.occurrences || marks !== ph) gaijiProblems.push(`${w.id}: 〓${marks} 占位${ph} 还原${rs} vs work ${JSON.stringify(w.gaiji)}`);
  }
  add('content:global-gaiji', gaijiProblems.length === 0 && gaijiWorks.length >= 1, gaijiProblems.slice(0, 3).join('; ') || `外字统计一致：${gaijiWorks.map((w) => `${w.id} ${w.gaiji.occurrences} 处（还原 ${w.gaiji.resolved} / 〓 占位 ${w.gaiji.placeholder}）`).join('、')}`);

  const ocrWorks = classicWorks.filter((w) => /OCR 未校勘/.test(w.quality_flag || ''));
  const ocrProblems = [];
  let ocrEntries = 0;
  for (const w of ocrWorks) {
    const es = classicEntries.filter((e) => e.work === w.id);
    ocrEntries += es.length;
    if (w.verification !== 'B') ocrProblems.push(`${w.id} work=${w.verification}`);
    if (es.some((e) => e.verification !== 'B')) ocrProblems.push(`${w.id} 条目 verification≠B`);
  }
  add('quality:classics-ocr', ocrProblems.length === 0 && ocrWorks.length === 3, ocrProblems.slice(0, 4).join('; ') || `${ocrWorks.length} 部 OCR 未校勘作品（${ocrWorks.map((w) => w.id).join('、')}）work 与 ${ocrEntries} 条目均 verification B，quality_flag 标注且未改 OCR 错字`);

  const needInputsM4 = ['knowledge/sources/open/global/index.json', ...(globalIdx.sources || []).map((s) => s.snapshot.file)];
  const missM4 = needInputsM4.filter((p) => !inputPathSet.has(p));
  const outM4 = ['knowledge/kb/corpus/classics.works.jsonl', 'knowledge/kb/corpus/classics.entries.jsonl', 'knowledge/kb/generated/classics.catalog.md', 'knowledge/kb/generated/kb-stats.md', 'knowledge/kb/index/search.json'];
  const missOutM4 = outM4.filter((p) => !outPaths.has(p));
  add('manifest:m4-inputs', missM4.length === 0 && missOutM4.length === 0 && manifest.kb_version === KB_VERSION, missM4.concat(missOutM4).join(', ') || `多语言快照 ${(globalIdx.sources || []).length} 件 + global/index.json 已登记为输入（kb_version ${manifest.kb_version}）`);

  const failed = checks.filter((x) => !x.ok);
  return { ok: failed.length === 0, passed: checks.length - failed.length, total: checks.length, checks };
}

// ── CLI ──
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const res = runAudit();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.log(`KB Audit — ${res.ok ? 'PASS' : 'FAIL'}（${res.passed}/${res.total}）`);
    for (const c of res.checks) {
      console.log(`${c.ok ? '  ✓' : '  ✗'} ${c.id}${c.detail ? ' — ' + c.detail : ''}`);
    }
  }
  process.exit(res.ok ? 0 : 1);
}
