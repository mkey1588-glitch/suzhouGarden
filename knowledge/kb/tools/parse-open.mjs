#!/usr/bin/env node
// knowledge/kb/tools/parse-open.mjs — 离线解析开放来源维基文本快照 → knowledge/sources/open/classics.json
// 用法：node knowledge/kb/tools/parse-open.mjs [--quiet]
//
// 设计：
//   - 只读 knowledge/sources/open/wikisource/ 下的 *.wikitext 快照 + index.json + skchar-map.json（不联网）。
//   - 多語言作品（2026-12-25 起）：只读 knowledge/sources/open/global/ 下的 7 份 txt 快照 + index.json（不含 PG 頭尾/青空底本記/IA 頁眉圖注）。
//   - 输出 classics.json 是「开放典籍层」的数据源（类比 sources/yuandao/sections.json）；
//     build.mjs 只读 classics.json，保持构建离线、确定性。
//   - 每个条目（entry）是最小可引用单元：一条（長物志门类）、一小节（閑情偶寄 ○ / ===）、
//     一种石（雲林石譜 ===）、一园（洛陽名園記/吳興園林記 == / ===）、一段（滄浪亭記/梅花墅記）。
//   - 保留原文（不改字、不加标点）；模板/链接/注释等维基标记转为纯文本，规则见 toPlain()。

import fs from 'node:fs';
import path from 'node:path';
import {
  SOURCES_DIR, rel, readText, readJson, writeJson, countCjk, charLen,
} from './lib.mjs';

const QUIET = process.argv.includes('--quiet');
const log = (...a) => { if (!QUIET) console.log(...a); };

const OPEN_DIR = path.join(SOURCES_DIR, 'open');
const WS_DIR = path.join(OPEN_DIR, 'wikisource');
const OUT_FILE = path.join(OPEN_DIR, 'classics.json');

// ───────────────────────── 载入索引与码表 ─────────────────────────

const index = readJson(path.join(WS_DIR, 'index.json'));
const idxBySlug = new Map(index.pages.map((p) => [p.slug, p]));
const skcharDoc = readJson(path.join(WS_DIR, 'skchar-map.json'));
const GLOBAL_DIR = path.join(OPEN_DIR, 'global');
const globalIndex = readJson(path.join(GLOBAL_DIR, 'index.json'));
const globalById = new Map(globalIndex.sources.map((s) => [s.id, s]));

// ───────────────────────── 文本清洗（维基标记 → 纯文本） ─────────────────────────

const CJK_CHAR_RE = /^[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u{20000}-\u{2ebef}]$/u;

function newCtx() {
  return {
    skchar: skcharDoc.chars || {},
    skcharStats: { occurrences: 0, resolved: 0, substituted: 0, placeholder: 0 },
    skcharEvents: [],
    puaStats: { occurrences: 0 },
    puaEvents: [],
    gaijiStats: { occurrences: 0, resolved: 0, placeholder: 0 },
    gaijiEvents: [],
    warnings: [],
  };
}

/** PUA 私有区字符 → 「U+XXXX」码位标签（供条目 pua_placeholders 记录；正文以 〓 占位） */
function puaLabel(ch) {
  const s = Array.from(String(ch ?? ''));
  if (!s.length) return 'U+FFFD';
  return s.map((c) => {
    const n = c.codePointAt(0);
    return `U+${n.toString(16).toUpperCase().padStart(n > 0xffff ? 5 : 4, '0')}`;
  }).join('+');
}

function splitTop(s, sep) {
  const out = [];
  let depth = 0;
  let link = 0;
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{' && s[i + 1] === '{') { depth++; cur += '{{'; i++; continue; }
    if (s[i] === '}' && s[i + 1] === '}' && depth > 0) { depth--; cur += '}}'; i++; continue; }
    if (s[i] === '[' && s[i + 1] === '[') { link++; cur += '[['; i++; continue; }
    if (s[i] === ']' && s[i + 1] === ']' && link > 0) { link--; cur += ']]'; i++; continue; }
    if (s[i] === sep && depth === 0 && link === 0) { out.push(cur); cur = ''; continue; }
    cur += s[i];
  }
  out.push(cur);
  return out;
}

// 无「本字」时，尝试从「描述字」提取可显示的单字：
//   ① 「A -- B」取破折号后的异体字 B；② 「X」引号内单字；③ 「X（…）」括号前的本字；④ 本身就是单字。
//   ⿰/⿱/⿴ 开头的构字式（如「⿰土厈」）无法直接显示，保留 〓 占位并记录码号。
function fallbackChar(desc) {
  if (!desc) return null;
  const alt = desc.match(/--\s*(\S+)\s*$/);
  if (alt && CJK_CHAR_RE.test(alt[1])) return alt[1];
  const quoted = desc.match(/^「(.+?)」/);
  if (quoted && CJK_CHAR_RE.test(quoted[1])) return quoted[1];
  const base = desc.match(/^([\u3400-\u9fff\uf900-\ufaff\u{20000}-\u{2ebef}])[（(]/u);
  if (base) return base[1];
  if (CJK_CHAR_RE.test(desc)) return desc;
  return null;
}

function resolveTemplate(nameRaw, args, ctx) {
  const name = nameRaw.trim();
  if (name === 'SKchar') {
    const code = String(args[0] ?? '').trim();
    const rec = ctx.skchar[code];
    ctx.skcharStats.occurrences++;
    if (rec && rec.char) { ctx.skcharStats.resolved++; return rec.char; }
    const fb = rec ? fallbackChar(rec.desc) : null;
    if (fb) {
      ctx.skcharStats.substituted++;
      ctx.skcharEvents.push({ code, used: fb, method: 'desc', desc: rec.desc });
      return fb;
    }
    ctx.skcharStats.placeholder++;
    ctx.skcharEvents.push({ code, used: '〓', method: 'placeholder', desc: rec?.desc || null });
    return '〓';
  }
  if (name === '*') {
    const note = args.join('|').trim();
    return note ? `〔注：${note}〕` : '';
  }
  if (name === '!') return String(args[0] ?? '').trim();       // {{!|字|描述}} → 字
  if (name === 'YL') return String(args[0] ?? '').trim();      // {{YL|紹聖乙亥}} → 紹聖乙亥
  if (name === '另') {                                         // {{另|南|寧}} → 南（一作「寧」）
    const a = String(args[0] ?? '').trim();
    const b = String(args[1] ?? '').trim();
    return b ? `${a}（一作「${b}」）` : a;
  }
  if (name === 'SK anchor') return String(args[0] ?? '').trim();
  // ── 2026-12-25 全球化扩建新增模板（旧 12 部作品未使用这些模板，无回归影响） ──
  if (name === 'ProperNoun') return String(args[0] ?? '').trim();   // 专名下划线 → 仅文字
  if (name === 'WavyBookMark') return String(args[0] ?? '').trim(); // 书名波浪线 → 仅文字
  if (name === '-') return String(args[0] ?? '').trim();           // {{-|X}} → Template:Small（显示 X）
  if (name === 'gap' || name === 'Gap') return '';                 // 空格占位
  if (name === '另2') {                                            // {{另2|蠅|常誤作「繩」}} → 蠅（常誤作「繩」）
    const a = String(args[0] ?? '').trim();
    const b = String(args[1] ?? '').trim();
    return b ? `${a}（${b}）` : a;
  }
  if (name === '校') {                                             // {{校|乙|己}} → 乙〔校：當作「己」〕
    const a = String(args[0] ?? '').trim();
    const b = String(args[1] ?? '').trim();
    return b ? `${a}〔校：當作「${b}」〕` : a;
  }
  if (name === '參' || name === '参') {                            // {{參|沆|現存各本均誤作「沅」…}} → 沆〔注：…〕；《吳門表隱》用簡體「参」
    const a = String(args[0] ?? '').trim();
    const b = String(args[1] ?? '').trim();
    return b ? `${a}〔注：${b}〕` : a;
  }
  if (name === 'PUA') {                                            // {{PUA|X}} 私有区字符：无法显示，记码位 + 〓 占位
    ctx.puaStats.occurrences++;
    const label = puaLabel(args[0]);
    ctx.puaEvents.push(label);
    return '〓';
  }
  if (name === 'quote') return args.join('|');                     // {{quote|…}} 引文块：保留内容
  // 其余一律丢弃：Header/header、SKQS header/footer、footer、PD-old、作品模板、Textquality、align、see also、{{:转写}}
  return '';
}

function processTemplates(text, ctx) {
  let out = text;
  let guard = 0;
  const re = /\{\{((?:(?!\{\{|\}\})[\s\S])*)\}\}/;
  while (guard++ < 20000) {
    const m = re.exec(out);
    if (!m) break;
    const parts = splitTop(m[1], '|');
    out = out.slice(0, m.index) + resolveTemplate(parts[0], parts.slice(1), ctx) + out.slice(m.index + m[0].length);
  }
  if (out.includes('{{')) ctx.warnings.push(`模板未完全解析：${out.slice(Math.max(0, out.indexOf('{{') - 20), out.indexOf('{{') + 40).replace(/\n/g, ' ')}`);
  return out;
}

function decodeEntities(s) {
  return s.replace(/&(nbsp|amp|lt|gt|quot|#\d+|#x[0-9a-fA-F]+);/g, (m0, e) => {
    switch (e) {
      case 'nbsp': return ' ';
      case 'amp': return '&';
      case 'lt': return '<';
      case 'gt': return '>';
      case 'quot': return '"';
      default: break;
    }
    return e.startsWith('#x') ? String.fromCodePoint(parseInt(e.slice(2), 16)) : String.fromCodePoint(parseInt(e.slice(1), 10));
  });
}

/** 维基文本 → 纯文本（不含结构标题；结构标题由各作品解析器在切分后单独处理） */
function toPlain(text, ctx) {
  let s = String(text).replace(/<!--[\s\S]*?-->/g, '');
  // 病句 {{{PUA|X}}Y}（揚州畫舫錄卷十一「合拍合{{{PUA|…}}個}」）：MediaWiki 渲染为「{|X|Y}」，照其形记为「{〓|Y}」
  s = s.replace(/\{\{\{PUA\|([^{}]*?)\}\}([^{}]*?)\}/g, (m0, ch, tail) => `{${resolveTemplate('PUA', [ch], ctx)}|${tail}}`);
  s = processTemplates(s, ctx);
  // 语言转换标记 -{zh-hans:X;zh-hant:Y}- / -{云}-
  // 注意：单字转换标记 -{云}- 必须保留文字（早期版本整段删除会丢「云」字，2026-12-23 修复）
  s = s.replace(/-\{zh(?:-[a-z]+)?:([^;{}]+);[^{}]*\}-/g, '$1');
  s = s.replace(/-\{([^{}|]+)\}-/g, '$1');
  // include 标签
  s = s.replace(/<\/?(?:onlyinclude|noinclude|includeonly)>/gi, '');
  // 换行标签
  s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/br>/gi, '\n');
  // 其余 HTML 标签（<u>、<span> 等）
  s = s.replace(/<[^>]+>/g, '');
  // 维基内链
  s = s.replace(/\[\[([^\[\]|]+)(?:\|([^\[\]]+))?\]\]/g, (m0, targetRaw, display) => {
    const t = targetRaw.trim();
    if (/^(?:Category|分类|分類):/i.test(t)) return '';
    if (/^(?:w|wikt|s|Wikisource|Author|作者|Author2):/i.test(t)) {
      if (display !== undefined) return display.trim();
      return t.replace(/^[^:]+:/, '');
    }
    if (t.startsWith('#')) return display !== undefined ? display.trim() : t.slice(1);
    return display !== undefined ? display.trim() : t;
  });
  // 外链
  s = s.replace(/\[https?:\/\/[^\s\]]+\s+([^\]]+)\]/g, '$1').replace(/\[https?:\/\/[^\]]*\]/g, '');
  // 粗体/斜体
  s = s.replace(/'''/g, '').replace(/''/g, '');
  // 魔术字
  s = s.replace(/__[A-Z]+__/g, '');
  s = decodeEntities(s);
  return s;
}

/** 记录本次清洗触发的 SKchar 事件，挂到条目上 */
function plainWithEvents(text, ctx) {
  const start = ctx.skcharEvents.length;
  const out = toPlain(text, ctx);
  return { text: out, events: ctx.skcharEvents.slice(start) };
}

function attachSkchar(entry, events) {
  for (const ev of events) {
    if (ev.method === 'desc') (entry.skchar_variants ||= []).push({ code: ev.code, char: ev.used });
    else (entry.skchar_placeholders ||= []).push({ code: ev.code, desc: ev.desc });
  }
}

function normText(s) {
  return String(s).replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
}

/** 合并块内折行：CJK 边界不加空格，其余加空格 */
function joinBlockLines(s) {
  const lines = String(s).split('\n').map((x) => x.trim()).filter(Boolean);
  let out = '';
  for (const l of lines) {
    if (!out) { out = l; continue; }
    const prev = Array.from(out).pop();
    const next = Array.from(l)[0];
    const cjk = (ch) => /[\u3000-\u303f\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch || '');
    out += cjk(prev) && cjk(next) ? l : ' ' + l;
  }
  return out;
}

function splitBlocks(text) {
  return String(text).split(/\n\s*\n/).map((b) => joinBlockLines(normText(b))).filter(Boolean);
}

function pageMeta(slug) {
  const p = idxBySlug.get(slug);
  if (!p) return { slug, missing: true };
  return { slug, title: p.title, pageid: p.pageid, revid: p.revid, timestamp: p.timestamp, url: p.url, oldid_url: p.oldid_url, sha256: p.sha256, categories: p.categories };
}

function mkEntry(work, fields) {
  const text = fields.paragraphs.join('\n');
  return {
    id: fields.id,
    work,
    seq: 0, // 由 finalizeWork 赋
    division_no: fields.division_no ?? null,
    division: fields.division ?? null,
    ...(fields.division_topic ? { division_topic: fields.division_topic } : {}),
    part: fields.part ?? null,
    chapter: fields.chapter ?? null,
    heading: fields.heading ?? null,
    heading_source: fields.heading_source ?? null,
    kind: fields.kind || 'section',
    paragraphs: fields.paragraphs,
    hanzi_count: countCjk(text),
    char_count: charLen(text),
    source_slug: fields.source_slug,
    ...(fields.skchar_variants ? { skchar_variants: fields.skchar_variants } : {}),
    ...(fields.skchar_placeholders ? { skchar_placeholders: fields.skchar_placeholders } : {}),
    ...(fields.pua_placeholders ? { pua_placeholders: fields.pua_placeholders } : {}),
  };
}

// ───────────────────────── 1. 《長物志》十二卷（四庫全書本） ─────────────────────────

const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八'];

function parseChangwuzhi() {
  const ctx = newCtx();
  const entries = [];
  const divisions = [];
  for (let v = 1; v <= 12; v++) {
    const nn = String(v).padStart(2, '0');
    const slug = `changwuzhi-${nn}`;
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const pm = raw.match(/<onlyinclude>\s*<poem>([\s\S]*?)<\/poem>\s*<\/onlyinclude>/);
    if (!pm) { ctx.warnings.push(`${slug}: 未找到 <onlyinclude><poem> 块`); continue; }
    const lines = pm[1].split('\n');
    let topic = null;
    let cur = null;
    let order = 0;
    const flush = () => {
      if (!cur || !cur.paragraphs.length) { cur = null; return; }
      const e = mkEntry('changwuzhi', { ...cur, source_slug: slug });
      if (cur.__variants) { e.skchar_variants = cur.__variants; }
      if (cur.__placeholders) { e.skchar_placeholders = cur.__placeholders; }
      entries.push(e);
      cur = null;
    };
    const ensure = (heading, headingSource, kind, ord) => {
      cur = { id: `CWZ-${nn}-${String(ord).padStart(3, '0')}`, division_no: v, division: `卷${CN_NUM[v - 1]}`, heading, heading_source: headingSource, kind, paragraphs: [] };
    };
    for (const rawLine of lines) {
      let line = rawLine.replace(/^\u3000+/, '').trim();
      if (!line) continue;
      if (line === '欽定四庫全書') continue;
      if (/^長物志卷[一二三四五六七八九十]+$/.test(line)) continue; // 卷末牌记行
      const tm = line.match(/^長物志卷[一二三四五六七八九十]+\s+.*?撰\s*(\S+)$/);
      if (tm && !cur && !topic) { topic = tm[1]; continue; }
      const am = line.match(/^\{\{\s*SK anchor\|([^}|]+)\}\}$/);
      if (am) {
        flush();
        order += 1;
        ensure(am[1].trim(), 'source', 'section', order);
        cur.division_topic = topic;
        continue;
      }
      if (!cur) {
        order = 0;
        ensure('卷首小引', 'editor', 'volume-preface', 0);
        cur.division_topic = topic;
      }
      const { text, events } = plainWithEvents(line, ctx);
      const plain = normText(text);
      if (!plain) continue;
      cur.paragraphs.push(plain);
      for (const ev of events) {
        if (ev.method === 'desc') (cur.__variants ||= []).push({ code: ev.code, char: ev.used, desc: ev.desc });
        else (cur.__placeholders ||= []).push({ code: ev.code, desc: ev.desc });
      }
    }
    flush();
    // 给本卷条目的 division 补上主题（如「卷一 室廬」）
    for (const e of entries) if (e.division_no === v) e.division_topic = topic;
    divisions.push({ no: v, label: `卷${CN_NUM[v - 1]}`, topic, entry_count: entries.filter((e) => e.division_no === v).length });
  }
  return { ctx, entries, divisions };
}

// ───────────────────────── 2. 《閑情偶寄》居室部 / 種植部 ─────────────────────────

const XQOJ_PARTS = [
  { key: 'js', part: '居室部', chapters: [['01', '房舍第一'], ['02', '窗欄第二'], ['03', '墻壁第三'], ['04', '聯匾第四'], ['05', '山石第五']] },
  { key: 'zz', part: '種植部', chapters: [['01', '木本第一'], ['02', '藤本第二'], ['03', '草本第三'], ['04', '眾卉第四'], ['05', '竹木第五']] },
];

function parseXqoj() {
  const ctx = newCtx();
  const entries = [];
  const divisions = [];
  for (const { key, part, chapters } of XQOJ_PARTS) {
    for (const [cn, chapter] of chapters) {
      const slug = `xianqingouji-${key}-${cn}`;
      const prefix = `XQOJ-${key.toUpperCase()}-${cn}`;
      const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
      const rawLines = raw.split('\n');
      const secs = []; // {heading, heading_source, kind, paragraphs, __variants/__placeholders}
      let cur = null;
      let buf = [];
      const flushPara = () => {
        const joined = buf.join('');
        buf = [];
        const { text, events } = plainWithEvents(joined, ctx);
        const plain = normText(text);
        if (!plain) return;
        if (!cur) {
          cur = { heading: '小序', heading_source: 'editor', kind: 'preface', paragraphs: [] };
          secs.push(cur);
        }
        cur.paragraphs.push(plain);
        for (const ev of events) {
          if (ev.method === 'desc') (cur.__variants ||= []).push({ code: ev.code, char: ev.used, desc: ev.desc });
          else (cur.__placeholders ||= []).push({ code: ev.code, desc: ev.desc });
        }
      };
      for (const rawLine of rawLines) {
        const line = rawLine.trim();
        if (!line) { flushPara(); continue; }
        if (key === 'js') {
          if (line === '小序') { flushPara(); cur = { heading: '小序', heading_source: 'source', kind: 'preface', paragraphs: [] }; secs.push(cur); continue; }
          if (/^○/.test(line)) { flushPara(); cur = { heading: line.replace(/^○+\s*/, '').trim(), heading_source: 'source', kind: 'section', paragraphs: [] }; secs.push(cur); continue; }
          buf.push(line);
        } else {
          const h3 = line.match(/^===\s*([^=].*?)\s*===$/);
          if (h3) { flushPara(); cur = { heading: h3[1].trim(), heading_source: 'source', kind: 'section', paragraphs: [] }; secs.push(cur); continue; }
          const h2 = line.match(/^==\s*([^=].*?)\s*==$/);
          if (h2) { flushPara(); continue; } // 篇题行（目录已有）
          if (/^\[\[(?:Category|分类|分類):/.test(line)) continue;
          buf.push(line);
        }
      }
      flushPara();
      let order = 0;
      const pageCountBefore = entries.length;
      for (const s of secs) {
        if (!s.paragraphs.length) continue;
        order += 1;
        const id = `${prefix}-${String(order).padStart(3, '0')}`;
        const e = mkEntry('xianqingouji', {
          id, division_no: Number(cn), division: `${part}·${chapter}`, part, chapter,
          heading: s.heading, heading_source: s.heading_source, kind: s.kind,
          paragraphs: s.paragraphs, source_slug: slug,
        });
        if (s.__variants) e.skchar_variants = s.__variants;
        if (s.__placeholders) e.skchar_placeholders = s.__placeholders;
        entries.push(e);
      }
      divisions.push({ key: `${key}-${cn}`, part, chapter, chapter_no: Number(cn), label: `${part}·${chapter}`, slug, entry_count: entries.length - pageCountBefore });
    }
  }
  return { ctx, entries, divisions };
}

// ───────────────────────── 3. 《雲林石譜》 ─────────────────────────

const YL_SPLIT = { 序: 0, 卷上: 1, 卷中: 2, 卷下: 3, 跋: 4 };

function parseYunlinshipu() {
  const ctx = newCtx();
  const slug = 'yunlinshipu';
  const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
  // 先去掉 <!-- --> 与 header/Textquality 模板（整行），保留 == / === 标题行
  const plain = toPlain(raw, ctx);
  const entries = [];
  const divisions = [];
  let curDiv = null; // {name, no}
  let curSec = null; // {heading, kind, heading_source, paragraphs}
  let buf = [];
  const allSecs = [];
  const flushPara = () => {
    const joined = joinBlockLines(normText(buf.join('\n')));
    buf = [];
    if (!joined) return;
    if (!curSec) {
      curSec = { div: curDiv, heading: curDiv?.name || '正文', kind: curDiv?.no === 0 ? 'preface' : curDiv?.no === 4 ? 'postscript' : 'section', heading_source: 'source', paragraphs: [] };
      allSecs.push(curSec);
    }
    curSec.paragraphs.push(joined);
  };
  for (const rawLine of plain.split('\n')) {
    const line = rawLine.trim();
    if (!line) { flushPara(); continue; }
    const h2 = line.match(/^==\s*([^=].*?)\s*==$/);
    if (h2) {
      flushPara();
      const name = h2[1].trim();
      if (!(name in YL_SPLIT)) ctx.warnings.push(`雲林石譜：未知的卷题「${name}」`);
      curDiv = { name, no: name in YL_SPLIT ? YL_SPLIT[name] : 9 };
      curSec = null;
      continue;
    }
    const h3 = line.match(/^===\s*([^=].*?)\s*===$/);
    if (h3) {
      flushPara();
      curSec = { div: curDiv, heading: h3[1].trim(), kind: 'section', heading_source: 'source', paragraphs: [] };
      allSecs.push(curSec);
      continue;
    }
    if (/^\[\[(?:Category|分类|分類):/.test(line)) continue;
    buf.push(line);
  }
  flushPara();
  // 生成条目：按 division 编号排序（序 0 → 跋 4），division 内按出现顺序
  const divOrder = (s) => s.div?.no ?? 9;
  allSecs.sort((a, b) => divOrder(a) - divOrder(b));
  const seenDiv = new Map();
  for (const s of allSecs) {
    if (!s.paragraphs.length) continue;
    const dv = s.div || { name: '正文', no: 9 };
    const ord = (seenDiv.get(dv.no) || 0) + 1;
    seenDiv.set(dv.no, ord);
    const e = mkEntry('yunlinshipu', {
      id: `YLSP-${String(dv.no).padStart(2, '0')}-${String(ord).padStart(3, '0')}`,
      division_no: dv.no, division: dv.name,
      heading: s.heading, heading_source: s.heading_source, kind: s.kind,
      paragraphs: s.paragraphs, source_slug: slug,
    });
    entries.push(e);
  }
  for (const [name, no] of Object.entries(YL_SPLIT)) {
    divisions.push({ no, label: name, entry_count: entries.filter((e) => e.division_no === no).length });
  }
  return { ctx, entries, divisions };
}

// ───────────────────────── 4. 《洛陽名園記》 ─────────────────────────

function parseLuoyang() {
  const ctx = newCtx();
  const entries = [];
  // 4a. 序（单独页面 洛陽名園記序，作者張琰）
  {
    const slug = 'luoyang-mingyuanji-xu';
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const body = (raw.match(/<onlyinclude>([\s\S]*?)<\/onlyinclude>/) || [])[1] ?? raw;
    const plain = toPlain(body, ctx);
    const paras = splitBlocks(plain);
    const e = mkEntry('luoyang-mingyuanji', {
      id: 'GR-lymyj-001', division_no: null, division: null,
      heading: '序', heading_source: 'source', kind: 'preface',
      paragraphs: paras, source_slug: slug,
    });
    e.attribution = '張琰（字德和，豳國人）';
    entries.push(e);
  }
  // 4b. 正文（19 园 + 论曰 + 邵博记 + 陈瑗跋）
  {
    const slug = 'luoyang-mingyuanji';
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const plain = toPlain(raw, ctx);
    const sections = [];
    let cur = null;
    let buf = [];
    const flushPara = () => {
      const t = joinBlockLines(normText(buf.join('\n')));
      buf = [];
      if (t && cur) cur.blocks.push(t);
    };
    for (const rawLine of plain.split('\n')) {
      const line = rawLine.trim();
      if (!line) { flushPara(); continue; }
      const h2 = line.match(/^==\s*([^=].*?)\s*==$/);
      if (h2) { flushPara(); cur = { heading: h2[1].trim(), blocks: [] }; sections.push(cur); continue; }
      if (/^\[\[(?:Category|分类|分類):/.test(line)) continue;
      if (!cur) { cur = { heading: null, blocks: [] }; sections.push(cur); }
      buf.push(line);
    }
    flushPara();
    let order = 1; // 001 已给序
    for (const sec of sections) {
      if (!sec.heading || sec.heading === '序') continue; // 转写占位，正文由序页提供
      if (!sec.blocks.length) continue;
      // 第一块 = 该园正文
      order += 1;
      entries.push(mkEntry('luoyang-mingyuanji', {
        id: `GR-lymyj-${String(order).padStart(3, '0')}`, division_no: null, division: null,
        heading: sec.heading, heading_source: 'source', kind: 'section',
        paragraphs: [sec.blocks[0]], source_slug: slug,
      }));
      // 附加块：论曰 / 邵博记 / 陈瑗跋
      for (const b of sec.blocks.slice(1)) {
        order += 1;
        let heading = '附记'; let kind = 'appendix'; let hs = 'editor'; let attribution = null;
        if (/^論曰/.test(b)) { heading = '論曰'; kind = 'conclusion'; hs = 'source'; attribution = '李格非'; }
        else if (/邵博記。?$/.test(b)) { heading = '邵博記'; kind = 'postscript'; hs = 'editor'; attribution = '宋·邵博'; }
        else if (/陳瑗伯玉書。?$/.test(b)) { heading = '陳瑗跋'; kind = 'postscript'; hs = 'editor'; attribution = '宋·陳瑗'; }
        else ctx.warnings.push(`洛陽名園記：${sec.heading} 节存在未分类附加段：${b.slice(0, 24)}`);
        const e = mkEntry('luoyang-mingyuanji', {
          id: `GR-lymyj-${String(order).padStart(3, '0')}`, division_no: null, division: null,
          heading, heading_source: hs, kind, paragraphs: [b], source_slug: slug,
        });
        if (attribution) e.attribution = attribution;
        entries.push(e);
      }
    }
  }
  return { ctx, entries, divisions: [] };
}

// ───────────────────────── 5. 《吳興園林記》 ─────────────────────────

function parseWuxing() {
  const ctx = newCtx();
  const slug = 'wuxing-yuanlinji';
  const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
  const plain = toPlain(raw, ctx);
  const sections = [];
  let cur = null;
  let buf = [];
  const flushPara = () => {
    const t = joinBlockLines(normText(buf.join('\n')));
    buf = [];
    if (!t) return;
    if (!cur) { cur = { heading: null, kind: 'intro', paragraphs: [] }; sections.push(cur); }
    cur.paragraphs.push(t);
  };
  for (const rawLine of plain.split('\n')) {
    const line = rawLine.trim();
    if (!line) { flushPara(); continue; }
    const h3 = line.match(/^===\s*([^=].*?)\s*===$/);
    if (h3) { flushPara(); cur = { heading: h3[1].trim(), kind: 'section', heading_source: 'source', paragraphs: [] }; sections.push(cur); continue; }
    const h2 = line.match(/^==\s*([^=].*?)\s*==$/);
    if (h2) { flushPara(); cur = { heading: h2[1].trim(), kind: 'intro', heading_source: 'source', paragraphs: [] }; sections.push(cur); continue; }
    if (/^\[\[(?:Category|分类|分類):/.test(line)) continue;
    if (!cur) { cur = { heading: null, kind: 'intro', paragraphs: [] }; sections.push(cur); }
    buf.push(line);
  }
  flushPara();
  const entries = [];
  let order = 0;
  for (const s of sections) {
    if (!s.paragraphs.length) continue;
    order += 1;
    entries.push(mkEntry('wuxing-yuanlinji', {
      id: `GR-wxylj-${String(order).padStart(3, '0')}`, division_no: null, division: null,
      heading: s.heading, heading_source: s.heading_source || 'editor', kind: s.kind,
      paragraphs: s.paragraphs, source_slug: slug,
    }));
  }
  return { ctx, entries, divisions: [] };
}

// ───────────────────────── 6. 園記短篇（滄浪亭記 ×2 / 梅花墅記） ─────────────────────────

function parseSingleEssay({ slug, workId, idPrefix }) {
  const ctx = newCtx();
  const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
  const body = (raw.match(/<onlyinclude>([\s\S]*?)<\/onlyinclude>/) || [])[1] ?? raw;
  const plain = toPlain(body, ctx);
  let blocks = splitBlocks(plain);
  // 梅花墅記末尾的 {{*|（沈刻…止此）}} → 〔注：…〕：属底本说明，不计入正文单元
  const notes = [];
  while (blocks.length && /^〔注：/.test(blocks[blocks.length - 1])) {
    notes.unshift(blocks.pop());
  }
  const entries = blocks.map((b, i) => mkEntry(workId, {
    id: `${idPrefix}-${String(i + 1).padStart(3, '0')}`, division_no: null, division: null,
    heading: null, heading_source: null, kind: 'section',
    paragraphs: [b], source_slug: slug,
  }));
  return { ctx, entries, divisions: [], notes };
}

// ───────────────────────── 9. 《履園叢話》卷二十・園林 ─────────────────────────

function parseLvyuanConghua() {
  const ctx = newCtx();
  const slug = 'lvyuan-conghua-20';
  const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
  const body = (raw.match(/<onlyinclude>([\s\S]*?)<\/onlyinclude>/) || [])[1] ?? raw;
  const plain = toPlain(body, ctx);
  const sections = [];
  let cur = null;
  let buf = [];
  const flush = () => {
    const blocks = splitBlocks(buf.join('\n'));
    buf = [];
    if (!blocks.length) return;
    if (!cur) { cur = { heading: null, blocks: [] }; sections.push(cur); }
    for (const b of blocks) cur.blocks.push(b);
  };
  for (const rawLine of plain.split('\n')) {
    const line = rawLine.trim();
    if (!line) { flush(); continue; }
    if (/^=([^=].*?)=$/.test(line)) { flush(); continue; }       // 一级章题「=叢話二十•園林=」
    const h2 = line.match(/^==\s*([^=].*?)\s*==$/);
    if (h2) { flush(); cur = { heading: h2[1].trim(), blocks: [] }; sections.push(cur); continue; }
    buf.push(line);
  }
  flush();
  const entries = [];
  for (const s of sections) {
    if (!s.blocks.length) continue;
    entries.push(mkEntry('lvyuan-conghua', {
      id: `LYCH-${String(entries.length + 1).padStart(3, '0')}`,
      division_no: null, division: null,
      heading: s.heading, heading_source: s.heading ? 'source' : null, kind: 'section',
      paragraphs: s.blocks, source_slug: slug,
    }));
  }
  return { ctx, entries, divisions: [] };
}

// ───────────────────────── 10. 《浮生六記》卷二・卷四 ─────────────────────────

function parseFushengLiuji() {
  const ctx = newCtx();
  const entries = [];
  const divisions = [];
  const parts = [
    { slug: 'fusheng-liuji-02', no: 2, label: '卷二 閑情記趣' },
    { slug: 'fusheng-liuji-04', no: 4, label: '卷四 浪遊記快' },
  ];
  for (const { slug, no, label } of parts) {
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const body = (raw.match(/<onlyinclude>([\s\S]*?)<\/onlyinclude>/) || [])[1] ?? raw;
    const plain = toPlain(body, ctx);
    const blocks = splitBlocks(plain);
    let order = 0;
    for (const b of blocks) {
      order += 1;
      entries.push(mkEntry('fusheng-liuji', {
        id: `FSLJ-${String(no).padStart(2, '0')}-${String(order).padStart(3, '0')}`,
        division_no: no, division: label, part: '浮生六記', chapter: label,
        heading: null, heading_source: null, kind: 'section',
        paragraphs: [b], source_slug: slug,
      }));
    }
    divisions.push({ no, label, slug, entry_count: order });
  }
  return { ctx, entries, divisions };
}

// ───────────────────────── 11. 《瓶史》 ─────────────────────────

function parsePingshi() {
  const ctx = newCtx();
  const slug = 'pingshi';
  const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
  const plain = toPlain(raw, ctx);
  const secs = [];
  let cur = { heading: '小序', heading_source: 'editor', kind: 'preface', paragraphs: [] };
  secs.push(cur);
  let buf = [];
  const flush = () => {
    const t = joinBlockLines(normText(buf.join('\n')));
    buf = [];
    if (!t) return;
    cur.paragraphs.push(t);
  };
  for (const rawLine of plain.split('\n')) {
    const line = rawLine.trim();
    if (!line) { flush(); continue; }
    const hm = line.match(/^=+\s*([^=].*?)\s*=+$/);
    if (hm) { flush(); cur = { heading: hm[1].trim(), heading_source: 'source', kind: 'section', paragraphs: [] }; secs.push(cur); continue; }
    buf.push(line);
  }
  flush();
  const entries = [];
  for (const s of secs) {
    if (!s.paragraphs.length) continue;
    entries.push(mkEntry('pingshi', {
      id: `PS-${String(entries.length + 1).padStart(3, '0')}`,
      division_no: null, division: null,
      heading: s.heading, heading_source: s.heading_source, kind: s.kind,
      paragraphs: s.paragraphs, source_slug: slug,
    }));
  }
  return { ctx, entries, divisions: [] };
}

// ───────────────────────── 12. 《瓶花譜》 ─────────────────────────

function parsePinghuapu() {
  const ctx = newCtx();
  const slug = 'pinghuapu';
  const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
  const plain = toPlain(raw, ctx);
  const secs = [];
  let cur = { heading: '小引', heading_source: 'editor', kind: 'preface', paragraphs: [] };
  secs.push(cur);
  for (const rawLine of plain.split('\n')) {
    let line = rawLine.trim();
    if (!line) continue;
    const hm = line.match(/^=+\s*([^=].*?)\s*=+$/);
    if (hm) { cur = { heading: hm[1].trim(), heading_source: 'source', kind: 'section', paragraphs: [] }; secs.push(cur); continue; }
    // 維基文庫本漏「==== 品花 ====」標題，「品花」二字黏在品瓶節末句「…插供亦得。品花」末尾
    if (cur.heading === '品瓶' && line.endsWith('亦得。品花')) {
      cur.paragraphs.push(line.slice(0, -2));
      cur = { heading: '品花', heading_source: 'editor', kind: 'section', paragraphs: [] };
      secs.push(cur);
      continue;
    }
    cur.paragraphs.push(line.replace(/^\*\s*/, ''));
  }
  const entries = [];
  for (const s of secs) {
    if (!s.paragraphs.length) continue;
    entries.push(mkEntry('pinghuapu', {
      id: `PH-${String(entries.length + 1).padStart(3, '0')}`,
      division_no: null, division: null,
      heading: s.heading, heading_source: s.heading_source, kind: s.kind,
      paragraphs: s.paragraphs, source_slug: slug,
    }));
  }
  return { ctx, entries, divisions: [] };
}

// ───────────────────────── 13-19. 2026-12-25 全球化擴建：中文古籍 7 部 ─────────────────────────
//
// 新增 7 部均為維基文庫快照（PD-old 原文）。照錄原文、不改字、不加標點；
// heading_source: 'source'（維基文庫原頁標題或底本行首標記）/ 'editor'（本庫據文意擬題）。

/** 標題清洗：<sub>X</sub> → （X）；{{*|X}}（toPlain 後為〔注：X〕）→ （X）；去 BOM / 多餘空白 */
function cleanHeading(rawHeading, ctx) {
  let s = String(rawHeading ?? '').replace(/<sub>\s*([^<]*?)\s*<\/sub>/gi, '（$1）');
  s = normText(toPlain(s, ctx));
  s = s.replace(/\s*〔注：([^〕]*)〕/g, (m0, x) => (/^[（(]/.test(x) ? x : `（${x}）`));
  return s.replace(/\ufeff/g, '').trim();
}

/** 按指定層級標題切分原始維基文本：返回 [{heading: 原始標題文本|null, body: 原始維基文本}] */
function splitRawByHeading(raw, level = 2) {
  const eq = '='.repeat(level);
  const re = new RegExp(`^${eq}\\s*([^=][\\s\\S]*?)\\s*${eq}\\s*$`);
  const out = [];
  let cur = { heading: null, body: [] };
  for (const line of String(raw).split('\n')) {
    const m = line.trim().match(re);
    if (m) { out.push({ heading: cur.heading, body: cur.body.join('\n') }); cur = { heading: m[1], body: [] }; }
    else cur.body.push(line);
  }
  out.push({ heading: cur.heading, body: cur.body.join('\n') });
  return out;
}

/** 維基文本 → 純文本段落（按空行分塊；塊內折行按 joinBlockLines 合併；perLine=true 逐行成段） */
function plainParagraphs(raw, ctx, { perLine = false } = {}) {
  const plain = toPlain(String(raw ?? ''), ctx);
  const out = [];
  if (perLine) {
    for (const l of plain.split('\n')) {
      const t = l.replace(/^\s*:+[ \t]*/, '').trim();
      if (t) out.push(t);
    }
    return out;
  }
  for (const b of plain.split(/\n\s*\n/)) {
    const lines = b.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!lines.length) continue;
    const joined = joinBlockLines(lines.map((l) => l.replace(/^::?\s*/, '')).join('\n'));
    if (joined) out.push(joined);
  }
  return out;
}

/** 取 <onlyinclude> 內文；無則返回全文 */
function onlyIncludeBody(raw) {
  const m = String(raw).match(/<onlyinclude>([\s\S]*?)<\/onlyinclude>/i);
  return m ? m[1] : String(raw);
}

// ── 13. 《范村梅譜》 ──

function parseFancunMeipu() {
  const ctx = newCtx();
  const slug = 'fancun-meipu';
  const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
  const body = onlyIncludeBody(raw);
  const entries = [];
  // 以 ===後序=== 切分（標題為底本原有）
  const parts = body.split(/^===+\s*([^=].*?)\s*===+\s*$/m);
  const textParas = (t) => {
    const out = [];
    for (const b of t.split(/\n\s*\n/)) {
      const p = joinBlockLines(normText(toPlain(b, ctx)));
      if (p) out.push(p);
    }
    return out;
  };
  const mainParas = textParas(parts[0] ?? '');
  let order = 0;
  for (let i = 0; i < mainParas.length; i++) {
    order += 1;
    let heading; let hs; let kind;
    if (i === 0) { heading = '自序'; hs = 'editor'; kind = 'preface'; }
    else {
      const m = mainParas[i].match(/^([^，。：；]{1,6})[，與]/);
      heading = m ? m[1] : `品第${i}`;
      hs = 'editor'; kind = 'section';
    }
    entries.push(mkEntry('fancun-meipu', {
      id: `FCMP-${String(order).padStart(3, '0')}`, division_no: null, division: null,
      heading, heading_source: hs, kind, paragraphs: [mainParas[i]], source_slug: slug,
    }));
  }
  if (parts.length >= 3) {
    const postHeading = cleanHeading(parts[1], ctx);
    for (const p of textParas(parts[2])) {
      order += 1;
      entries.push(mkEntry('fancun-meipu', {
        id: `FCMP-${String(order).padStart(3, '0')}`, division_no: null, division: null,
        heading: postHeading, heading_source: 'source', kind: 'postscript', paragraphs: [p], source_slug: slug,
      }));
    }
  }
  return { ctx, entries, divisions: [] };
}

// ── 14. 《中吳紀聞》 ──

function parseZhongwuJiwen() {
  const ctx = newCtx();
  const entries = [];
  const divisions = [];
  // 00 自序（取自 中吳紀聞/自序 頁；同頁「==目錄==」不取）
  {
    const slug = 'zhongwu-jiwen-00';
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const secs = splitRawByHeading(raw, 2);
    const xu = secs.find((s) => s.heading && cleanHeading(s.heading, ctx) === '自序');
    const paras = plainParagraphs(xu ? xu.body : '', ctx);
    entries.push(mkEntry('zhongwu-jiwen', {
      id: 'ZWJW-00-001', division_no: 0, division: '自序',
      heading: '自序', heading_source: 'source', kind: 'preface', paragraphs: paras, source_slug: slug,
    }));
    divisions.push({ no: 0, label: '自序', slug, entry_count: 1 });
  }
  // 卷一至卷六
  for (let v = 1; v <= 6; v++) {
    const nn = String(v).padStart(2, '0');
    const slug = `zhongwu-jiwen-${nn}`;
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const body = onlyIncludeBody(raw);
    const secs = [];
    let cur = null;
    let buf = [];
    const flush = () => {
      if (!buf.length) return;
      const paras = plainParagraphs(buf.join('\n'), ctx);
      buf = [];
      if (!paras.length) return;
      if (!cur) { cur = { heading: '卷首', heading_source: 'editor', kind: 'section', paragraphs: [] }; secs.push(cur); }
      cur.paragraphs.push(...paras);
    };
    for (const rawLine of body.split('\n')) {
      const t = rawLine.trim();
      if (!t) { flush(); continue; }
      const h2 = t.match(/^==\s*([^=].*?)\s*==$/);
      if (h2) { flush(); cur = null; continue; } // 卷題「卷第一」…「卷第六」
      const h3 = t.match(/^===\s*([^=].*?)\s*===$/);
      if (h3) { flush(); cur = { heading: cleanHeading(h3[1], ctx), heading_source: 'source', kind: 'section', paragraphs: [] }; secs.push(cur); continue; }
      buf.push(rawLine);
    }
    flush();
    let order = 0;
    for (const s of secs) {
      if (!s.paragraphs.length) continue;
      order += 1;
      entries.push(mkEntry('zhongwu-jiwen', {
        id: `ZWJW-${nn}-${String(order).padStart(3, '0')}`,
        division_no: v, division: `卷${CN_NUM[v - 1]}`,
        heading: s.heading, heading_source: s.heading_source, kind: s.kind,
        paragraphs: s.paragraphs, source_slug: slug,
      }));
    }
    divisions.push({ no: v, label: `卷${CN_NUM[v - 1]}`, slug, entry_count: order });
  }
  return { ctx, entries, divisions };
}

// ── 15. 《陶庵夢憶》 ──

function parseTaoanMengyi() {
  const ctx = newCtx();
  const entries = [];
  const divisions = [];
  // 序二篇：夢憶序（張岱自序）、陶庵夢憶序（他人序）
  const xus = [
    { slug: 'taoan-mengyi-xu1', heading: '夢憶序' },
    { slug: 'taoan-mengyi-xu2', heading: '陶庵夢憶序' },
  ];
  let xuOrder = 0;
  for (const x of xus) {
    xuOrder += 1;
    const raw = readText(path.join(WS_DIR, `${x.slug}.wikitext`));
    const paras = plainParagraphs(raw, ctx);
    entries.push(mkEntry('taoan-mengyi', {
      id: `TAMY-00-${String(xuOrder).padStart(3, '0')}`, division_no: 0, division: '序',
      heading: x.heading, heading_source: 'source', kind: 'preface', paragraphs: paras, source_slug: x.slug,
    }));
  }
  divisions.push({ no: 0, label: '序', entry_count: 2 });

  // 卷一至卷八
  for (let v = 1; v <= 8; v++) {
    const nn = String(v).padStart(2, '0');
    const slug = `taoan-mengyi-${nn}`;
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const secs = splitRawByHeading(raw, 2).filter((s) => s.heading !== null);
    let order = 0;
    for (const s of secs) {
      const heading = cleanHeading(s.heading, ctx);
      let paras = plainParagraphs(s.body, ctx);
      let usedSlug = slug;
      // 卷三〈湖心亭看雪〉原頁僅 {{:湖心亭看雪}} 轉寫，正文取自嵌入頁 湖心亭看雪（taoan-mengyi-huxinting）
      if (!paras.length && heading === '湖心亭看雪') {
        const subRaw = readText(path.join(WS_DIR, 'taoan-mengyi-huxinting.wikitext'));
        paras = plainParagraphs(onlyIncludeBody(subRaw), ctx);
        usedSlug = 'taoan-mengyi-huxinting';
      }
      if (!paras.length) { ctx.warnings.push(`陶庵夢憶 卷${CN_NUM[v - 1]}〈${heading}〉無正文`); continue; }
      order += 1;
      entries.push(mkEntry('taoan-mengyi', {
        id: `TAMY-${nn}-${String(order).padStart(3, '0')}`,
        division_no: v, division: `卷${CN_NUM[v - 1]}`,
        heading, heading_source: 'source', kind: 'section', paragraphs: paras, source_slug: usedSlug,
      }));
    }
    divisions.push({ no: v, label: `卷${CN_NUM[v - 1]}`, slug, entry_count: order });
  }

  // 補遺（陶庵夢憶補）
  {
    const slug = 'taoan-mengyi-bu';
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const secs = splitRawByHeading(raw, 2).filter((s) => s.heading !== null);
    let order = 0;
    for (const s of secs) {
      const paras = plainParagraphs(s.body, ctx);
      if (!paras.length) continue;
      order += 1;
      entries.push(mkEntry('taoan-mengyi', {
        id: `TAMY-09-${String(order).padStart(3, '0')}`, division_no: 9, division: '補遺',
        heading: cleanHeading(s.heading, ctx), heading_source: 'source', kind: 'section', paragraphs: paras, source_slug: slug,
      }));
    }
    divisions.push({ no: 9, label: '補遺', slug, entry_count: order });
  }

  // 跋（伍崇曜，1852）：「伍跋」頁僅轉寫 {{:陶庵夢憶跋}}，正文取自 陶庵夢憶跋 頁（taoan-mengyi-ba-text）
  {
    const slug = 'taoan-mengyi-ba-text';
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const paras = plainParagraphs(onlyIncludeBody(raw), ctx);
    const e = mkEntry('taoan-mengyi', {
      id: 'TAMY-10-001', division_no: 10, division: '跋',
      heading: '伍崇曜跋', heading_source: 'editor', kind: 'postscript', paragraphs: paras, source_slug: slug,
    });
    e.attribution = '伍崇曜';
    entries.push(e);
    divisions.push({ no: 10, label: '跋', slug, entry_count: 1 });
  }
  return { ctx, entries, divisions };
}

// ── 16. 《揚州畫舫錄》 ──

function parseYangzhouHuafanglu() {
  const ctx = newCtx();
  const entries = [];
  const divisions = [];
  // 三序：袁枚序、阮元序、自序（李斗）
  const xus = [
    { slug: 'yangzhou-huafanglu-xu-yuanmei', heading: '袁枚序', attribution: '袁枚' },
    { slug: 'yangzhou-huafanglu-xu-ruanyuan', heading: '阮元序', attribution: '阮元' },
    { slug: 'yangzhou-huafanglu-xu-zixu', heading: '自序', attribution: '李斗' },
  ];
  let xuOrder = 0;
  for (const x of xus) {
    const raw = readText(path.join(WS_DIR, `${x.slug}.wikitext`));
    const paras = plainParagraphs(onlyIncludeBody(raw), ctx);
    xuOrder += 1;
    const e = mkEntry('yangzhou-huafanglu', {
      id: `YZHF-00-${String(xuOrder).padStart(3, '0')}`, division_no: 0, division: '序',
      heading: x.heading, heading_source: 'source', kind: 'preface', paragraphs: paras, source_slug: x.slug,
    });
    e.attribution = x.attribution;
    entries.push(e);
  }
  divisions.push({ no: 0, label: '序', topic: '袁枚序・阮元序・自序', entry_count: 3 });

  // 卷一至卷十八
  for (let v = 1; v <= 18; v++) {
    const nn = String(v).padStart(2, '0');
    const slug = `yangzhou-huafanglu-${nn}`;
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const body = onlyIncludeBody(raw);
    const secs = [];
    let h2 = null;
    let h3 = null;
    let buf = [];
    const flush = () => {
      if (!buf.length) return;
      const pua0 = ctx.puaEvents.length;
      const paras = plainParagraphs(buf.join('\n'), ctx);
      const pua = ctx.puaEvents.slice(pua0);
      buf = [];
      if (!paras.length) return;
      secs.push({ h2, h3, paras, pua });
    };
    for (const rawLine of body.split('\n')) {
      const t = rawLine.trim();
      if (!t) { buf.push(''); continue; }
      const m2 = t.match(/^==\s*([^=].*?)\s*==$/);
      if (m2) { flush(); h2 = cleanHeading(m2[1], ctx); h3 = null; continue; }
      const m3 = t.match(/^===\s*([^=].*?)\s*===$/);
      if (m3) { flush(); h3 = cleanHeading(m3[1], ctx); continue; }
      buf.push(rawLine);
    }
    flush();
    let order = 0;
    let divTopic = '';
    for (const sec of secs) {
      order += 1;
      if (sec.h2 && !divTopic) divTopic = sec.h2;
      const e = mkEntry('yangzhou-huafanglu', {
        id: `YZHF-${nn}-${String(order).padStart(3, '0')}`,
        division_no: v, division: `卷${CN_NUM[v - 1]}`, division_topic: sec.h2 || null,
        part: sec.h3 ? sec.h2 : null,
        chapter: sec.h3 || null,
        heading: sec.h3 || sec.h2 || '正文',
        heading_source: 'source', kind: 'section',
        paragraphs: sec.paras, source_slug: slug,
      });
      if (sec.pua.length) e.pua_placeholders = sec.pua.slice();
      entries.push(e);
    }
    divisions.push({ no: v, label: `卷${CN_NUM[v - 1]}`, topic: divTopic, entry_count: order });
  }
  return { ctx, entries, divisions };
}

// ── 17. 《東京夢華錄》 ──

function parseDongjingMenghualu() {
  const ctx = newCtx();
  const entries = [];
  const divisions = [];
  // 00 序（同頁「==目錄==」不取）
  {
    const slug = 'dongjing-menghualu-00';
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const secs = splitRawByHeading(raw, 2);
    const xu = secs.find((s) => s.heading && cleanHeading(s.heading, ctx) === '序');
    const paras = plainParagraphs(xu ? xu.body : '', ctx);
    entries.push(mkEntry('dongjing-menghualu', {
      id: 'DJHL-00-001', division_no: 0, division: '序',
      heading: '序', heading_source: 'source', kind: 'preface', paragraphs: paras, source_slug: slug,
    }));
    divisions.push({ no: 0, label: '序', slug, entry_count: 1 });
  }
  // 卷一至卷十
  for (let v = 1; v <= 10; v++) {
    const nn = String(v).padStart(2, '0');
    const slug = `dongjing-menghualu-${nn}`;
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const body = onlyIncludeBody(raw);
    const secs = [];
    let cur = null;
    let buf = [];
    const flush = () => {
      if (!buf.length) return;
      const paras = plainParagraphs(buf.join('\n'), ctx);
      buf = [];
      if (!paras.length) return;
      if (!cur) { cur = { heading: '卷首', heading_source: 'editor', kind: 'section', paragraphs: [] }; secs.push(cur); }
      cur.paragraphs.push(...paras);
    };
    for (const rawLine of body.split('\n')) {
      const t = rawLine.trim();
      if (!t) { flush(); continue; }
      const h2 = t.match(/^==\s*([^=].*?)\s*==$/);
      if (h2) { flush(); cur = { heading: cleanHeading(h2[1], ctx), heading_source: 'source', kind: 'section', paragraphs: [] }; secs.push(cur); continue; }
      buf.push(rawLine);
    }
    flush();
    let order = 0;
    for (const s of secs) {
      if (!s.paragraphs.length) continue;
      order += 1;
      entries.push(mkEntry('dongjing-menghualu', {
        id: `DJHL-${nn}-${String(order).padStart(3, '0')}`,
        division_no: v, division: `卷${CN_NUM[v - 1]}`,
        heading: s.heading, heading_source: s.heading_source, kind: s.kind,
        paragraphs: s.paragraphs, source_slug: slug,
      }));
    }
    divisions.push({ no: v, label: `卷${CN_NUM[v - 1]}`, slug, entry_count: order });
  }
  return { ctx, entries, divisions };
}

// ── 18. 《武林舊事》 ──

const WLJS_PRE_END_PUNCT = /[。！？；：」』）)]$/;

/** 武林舊事 <pre> 折行合併：上一行 ≥28 字、不以句末標點結尾、下一行無空白 → 接續為同一段 */
function mergeWljsPreLines(lines) {
  const paras = [];
  let cur = null;
  for (const line of lines) {
    if (cur !== null && Array.from(cur).length >= 28 && !WLJS_PRE_END_PUNCT.test(cur) && !/\s/.test(line)) {
      cur += line;
      continue;
    }
    if (cur !== null) paras.push(cur);
    cur = line;
  }
  if (cur !== null) paras.push(cur);
  return paras;
}

/** 武林舊事普通行塊 → 段落：colonList 頁（卷二）整塊為「:」清單行時逐行成段，其餘按折行合併 */
function flushWljsNormalBlock(blockLines, ctx, colonList) {
  const nonEmpty = blockLines.map((x) => x.trim()).filter(Boolean);
  if (!nonEmpty.length) return [];
  if (colonList && nonEmpty.every((l) => /^:/.test(l))) {
    const out = [];
    for (const l of nonEmpty) {
      const t = normText(toPlain(l.replace(/^:\s*/, ''), ctx));
      if (t) out.push(t);
    }
    return out;
  }
  const t = joinBlockLines(normText(toPlain(nonEmpty.map((l) => l.replace(/^::?\s*/, '')).join('\n'), ctx)));
  return t ? [t] : [];
}

function parseWulinJiushi() {
  const ctx = newCtx();
  const entries = [];
  const divisions = [];
  // 00 序（頁面 header2 模板由 toPlain 丟棄；正文為一段序文）
  {
    const slug = 'wulin-jiushi-00';
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const paras = plainParagraphs(raw, ctx);
    entries.push(mkEntry('wulin-jiushi', {
      id: 'WLJS-00-001', division_no: 0, division: '序',
      heading: '序', heading_source: 'source', kind: 'preface', paragraphs: paras, source_slug: slug,
    }));
    divisions.push({ no: 0, label: '序', entry_count: 1 });
  }

  // 各卷模式：
  //   sections —— == / === / ==== 標題分節（01 的 === 為與 == 同級之篇題，flattenH3；02 的「:」清單行逐行成段）
  //   pre-o    —— 全文 <pre>，以行首○切節（04、06）
  //   gaishu   —— 湖山勝概：標題樹 h2→h3→h4，正文逐行成段（05）
  //   lines    —— <br> 逐行清單（09、10）
  const PAGE_MODES = {
    '01': { mode: 'sections', flattenH3: true },
    '02': { mode: 'sections', colonList: true },
    '03': { mode: 'sections' },
    '04': { mode: 'pre-o' },
    '05': { mode: 'gaishu' },
    '06': { mode: 'pre-o' },
    '07': { mode: 'sections' },
    '08': { mode: 'sections' },
    '09': { mode: 'lines' },
    '10': { mode: 'lines' },
  };

  for (const nn of ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10']) {
    const cfg = PAGE_MODES[nn];
    const slug = `wulin-jiushi-${nn}`;
    const v = Number(nn);
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    let src = raw.replace(/<onlyinclude\s*>/gi, '').replace(/<\/onlyinclude\s*>/gi, '');
    // 頁首/頁尾模板先整段去除（卷九、卷十為逐行解析，跨行模板若留到逐行 toPlain 會殘留片段）
    src = src.replace(/\{\{\s*(?:header2?|footer)\b[\s\S]*?\}\}/gi, '');
    src = src.replace(/<pre\s*>/gi, '\n<pre>\n').replace(/<\/pre\s*>/gi, '\n</pre>\n');
    const units = [];
    const stack = [];
    let cur = null;
    let blockBuf = [];
    let preBuf = null;
    const curUnit = () => {
      if (!cur) { cur = { level: 0, rawHeading: null, ancestors: [], paragraphs: [] }; units.push(cur); }
      return cur;
    };
    const flushBlock = () => {
      if (!blockBuf.length) return;
      const lines = blockBuf;
      blockBuf = [];
      const paras = cfg.mode === 'lines'
        ? lines.map((l) => normText(toPlain(l, ctx))).filter(Boolean)
        : flushWljsNormalBlock(lines, ctx, cfg.colonList);
      if (paras.length) curUnit().paragraphs.push(...paras);
    };
    const flushPre = () => {
      if (preBuf === null) return;
      const rawPre = preBuf.join('\n');
      preBuf = null;
      const plain = toPlain(rawPre, ctx);
      const lines = plain.split('\n').map((x) => x.trim()).filter(Boolean);
      if (cfg.mode === 'pre-o') {
        let sec = null;
        const secs = [];
        for (const l of lines) {
          if (/^○/.test(l)) { sec = { title: l.replace(/^○\s*/, ''), lines: [] }; secs.push(sec); }
          else if (sec) sec.lines.push(l);
        }
        for (const s of secs) {
          const paras = mergeWljsPreLines(s.lines);
          if (!paras.length) continue;
          units.push({ level: 0, rawHeading: s.title, ancestors: [], paragraphs: paras });
        }
        return;
      }
      if (lines.length) curUnit().paragraphs.push(...mergeWljsPreLines(lines));
    };

    for (const rawLine of src.split('\n')) {
      const t = rawLine.trim();
      if (preBuf !== null) {
        if (/^<\/pre>$/i.test(t)) { flushPre(); continue; }
        if (t) preBuf.push(t);
        continue;
      }
      if (/^<pre>$/i.test(t)) { flushBlock(); preBuf = []; continue; }
      if (!t) { flushBlock(); continue; }
      const hm = t.match(/^(={2,4})\s*(.+?)\s*\1$/);
      if (hm) {
        flushBlock();
        let level = hm[1].length;
        if (cfg.flattenH3 && level === 3) level = 2;
        while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
        const ancestors = stack.slice();
        stack.push({ level, rawText: hm[2] });
        cur = { level, rawHeading: hm[2], ancestors, paragraphs: [] };
        units.push(cur);
        continue;
      }
      blockBuf.push(rawLine);
    }
    flushBlock();
    flushPre();

    let order = 0;
    for (const u of units) {
      if (!u.paragraphs.length) continue;
      const heading = u.rawHeading ? cleanHeading(u.rawHeading, ctx) : null;
      const anc = (u.ancestors || []).map((a) => ({ level: a.level, text: cleanHeading(a.rawText, ctx) }));
      const a2 = anc.find((a) => a.level === 2);
      const a3 = anc.find((a) => a.level === 3);
      const part = a2 && a2.text && a2.text !== heading ? a2.text : null;
      const chapter = a2 && a3 && a3.text && a3.text !== heading ? a3.text : null;
      order += 1;
      entries.push(mkEntry('wulin-jiushi', {
        id: `WLJS-${nn}-${String(order).padStart(3, '0')}`,
        division_no: v, division: `卷${CN_NUM[v - 1]}`,
        part, chapter, heading, heading_source: heading ? 'source' : null,
        kind: 'section', paragraphs: u.paragraphs, source_slug: slug,
      }));
    }
    divisions.push({ no: v, label: `卷${CN_NUM[v - 1]}`, entry_count: order });
  }
  return { ctx, entries, divisions };
}

// ── 19. 《洛陽伽藍記》 ──

function parseLuoyangQielanji() {
  const ctx = newCtx();
  const entries = [];
  const divisions = [];
  const SECTION_TOPICS = ['城內', '城東', '城南', '城西', '城北'];

  // 00 序
  {
    const slug = 'luoyang-qielanji-00';
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const paras = plainParagraphs(onlyIncludeBody(raw), ctx);
    entries.push(mkEntry('luoyang-qielanji', {
      id: 'LYQL-00-001', division_no: 0, division: '序',
      heading: '序', heading_source: 'source', kind: 'preface', paragraphs: paras, source_slug: slug,
    }));
    divisions.push({ no: 0, label: '序', entry_count: 1 });
  }

  // 卷一至卷四：行首 '''寺名''' 切節
  for (let v = 1; v <= 4; v++) {
    const nn = String(v).padStart(2, '0');
    const slug = `luoyang-qielanji-${nn}`;
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const body = onlyIncludeBody(raw);
    const secs = [];
    let cur = null;
    for (const blockRaw of body.split(/\n\s*\n/)) {
      const block = blockRaw.trim();
      if (!block) continue;
      const bm = block.match(/^'''([^']+?)'''/);
      const plain = joinBlockLines(normText(toPlain(block, ctx)));
      if (!plain) continue;
      if (bm) {
        cur = { heading: cleanHeading(bm[1], ctx), heading_source: 'source', paragraphs: [] };
        secs.push(cur);
      } else if (!cur) {
        cur = { heading: '卷首', heading_source: 'editor', paragraphs: [] };
        secs.push(cur);
      }
      cur.paragraphs.push(plain);
    }
    let order = 0;
    for (const s of secs) {
      if (!s.paragraphs.length) continue;
      order += 1;
      entries.push(mkEntry('luoyang-qielanji', {
        id: `LYQL-${nn}-${String(order).padStart(3, '0')}`,
        division_no: v, division: `卷${CN_NUM[v - 1]}`, division_topic: SECTION_TOPICS[v - 1],
        heading: s.heading, heading_source: s.heading_source, kind: 'section',
        paragraphs: s.paragraphs, source_slug: slug,
      }));
    }
    divisions.push({ no: v, label: `卷${CN_NUM[v - 1]}`, topic: SECTION_TOPICS[v - 1], entry_count: order });
  }

  // 卷五：禪虛寺、凝雲寺（'''…'''）+ {{quote|…}} 宋雲惠生使西域記 + 衒之按 + 京師總記
  {
    const slug = 'luoyang-qielanji-05';
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const body = onlyIncludeBody(raw);
    // 定位 {{quote|…}} 區塊（多行、內含嵌套模板）：以原始文本配對 }} 深度
    const qs = body.indexOf('{{quote|');
    let before = body;
    let quoteInner = null;
    let after = '';
    if (qs >= 0) {
      let depth = 0;
      let end = -1;
      for (let i = qs; i < body.length; i++) {
        if (body[i] === '{' && body[i + 1] === '{') { depth++; i++; continue; }
        if (body[i] === '}' && body[i + 1] === '}') { depth--; i++; if (depth === 0) { end = i + 1; break; } continue; }
      }
      if (end > 0) {
        quoteInner = body.slice(qs + '{{quote|'.length, end - 2);
        before = body.slice(0, qs);
        after = body.slice(end);
      } else {
        ctx.warnings.push('洛陽伽藍記 卷五：{{quote|…}} 區塊括號未配對');
      }
    } else {
      ctx.warnings.push('洛陽伽藍記 卷五：未找到 {{quote|…}} 區塊');
    }
    const secs = [];
    let cur = null;
    const takeBlocks = (text, onBlock) => {
      for (const blockRaw of text.split(/\n\s*\n/)) {
        const block = blockRaw.trim();
        if (!block || /^<onlyinclude>|<\/onlyinclude>$/i.test(block)) continue;
        const plain = joinBlockLines(normText(toPlain(block, ctx)));
        if (plain) onBlock(block, plain);
      }
    };
    takeBlocks(before, (block, plain) => {
      const bm = block.match(/^'''([^']+?)'''/);
      if (bm) { cur = { heading: cleanHeading(bm[1], ctx), heading_source: 'source', paragraphs: [] }; secs.push(cur); }
      else if (!cur) { cur = { heading: '卷首', heading_source: 'editor', paragraphs: [] }; secs.push(cur); }
      cur.paragraphs.push(plain);
    });
    if (quoteInner !== null) {
      // 嵌入的《宋雲惠生使西域記》（原書以 {{quote|…}} 整塊引錄）
      secs.push({ heading: '宋雲惠生使西域記', heading_source: 'editor', paragraphs: plainParagraphs(quoteInner, ctx) });
    }
    takeBlocks(after, (block, plain) => {
      let heading = '附記'; let hs = 'editor';
      if (/^衒之按/.test(plain)) { heading = '衒之按'; hs = 'source'; }
      else if (/^京師東西/.test(plain)) { heading = '京師總記'; hs = 'editor'; }
      secs.push({ heading, heading_source: hs, paragraphs: [plain] });
    });
    let order = 0;
    for (const s of secs) {
      if (!s.paragraphs.length) continue;
      order += 1;
      entries.push(mkEntry('luoyang-qielanji', {
        id: `LYQL-05-${String(order).padStart(3, '0')}`,
        division_no: 5, division: '卷五', division_topic: SECTION_TOPICS[4],
        heading: s.heading, heading_source: s.heading_source, kind: 'section',
        paragraphs: s.paragraphs, source_slug: slug,
      }));
    }
    divisions.push({ no: 5, label: '卷五', topic: SECTION_TOPICS[4], entry_count: order });
  }
  return { ctx, entries, divisions };
}

// ───────────────────────── 20-26. 2026-12-25 全球化擴建：多語言作品 7 部 ─────────────────────────
//
// 來源：knowledge/sources/open/global/（青空文庫 1、Project Gutenberg 3、Internet Archive 3）。
// 僅收公有領域原文層（見 global/index.json 的 extraction 欄）；非原文層（PG 頭尾與許可、青空文庫
// 記號說明與底本/入力情報、IA 掃描頁眉頁籤圖注）於解析時剔除。拉丁文硬折行合段、行末連字 '-' 直拼；
// OCR 作品（verification: B）僅做結構清洗，不改正 OCR 錯字。

/** 多語言來源頁 meta（slug = global source id） */
function globalPageMeta(id) {
  const s = globalById.get(id);
  if (!s) return { slug: id, missing: true };
  return {
    slug: id,
    title: s.title,
    site: s.site,
    url: s.url,
    card_url: s.card_url ?? null,
    edition: s.edition,
    language: s.language,
    script: s.script,
    retrieved: s.retrieved,
    file: s.snapshot?.file ?? null,
    sha256: s.snapshot?.sha256 ?? null,
    snapshot_bytes: s.snapshot?.bytes ?? null,
    snapshot_chars: s.snapshot?.chars ?? null,
    snapshot_lines: s.snapshot?.lines ?? null,
    license: s.license,
  };
}

/** 讀 global 快照文本（路徑取 index.json 的 snapshot.file，只取檔名，錨定在 global/ 下） */
function readGlobal(id) {
  const s = globalById.get(id);
  if (!s || !s.snapshot?.file) throw new Error(`global index 缺 ${id}`);
  return readText(path.join(GLOBAL_DIR, path.basename(s.snapshot.file)));
}

/** 拉丁文行內 _italic_ 去除（可跨折行） */
function stripMdItalics(s) {
  return String(s).replace(/_([^_]+)_/g, '$1');
}

// ── 20. 芥川龍之介《上海遊記》（青空文庫 51215） ──

function parseShanghaiYuki() {
  const ctx = newCtx();
  const id = 'aozora-51215';
  const work = 'shanghai-yuki';
  const lines = readGlobal(id).split('\n');
  const start = lines.findIndex((l) => /^［＃.*中見出し/.test(l));
  let end = lines.findIndex((l, i) => i > start && /^底本：/.test(l));
  if (start < 0) { ctx.warnings.push('aozora-51215：未找到「中見出し」起始行'); return { ctx, entries: [] }; }
  if (end < 0) { end = lines.length; ctx.warnings.push('aozora-51215：未找到「底本：」行，正文取至檔尾'); }
  const clean = (raw) => {
    let s = String(raw);
    // 外字注記：※［＃「…」、U+XXXX、…］ → 該碼位字；※［＃「…」、第N水準…］ → 〓（記原注描述）
    s = s.replace(/※［＃([^］]*)］/g, (m0, note) => {
      ctx.gaijiStats.occurrences++;
      const cp = note.match(/U\+([0-9A-Fa-f]{4,6})/);
      const desc = (note.match(/「([^」]+)」/) || [, note])[1];
      if (cp) {
        const ch = String.fromCodePoint(parseInt(cp[1], 16));
        ctx.gaijiStats.resolved++;
        ctx.gaijiEvents.push({ desc, char: ch, codepoint: `U+${cp[1].toUpperCase()}` });
        return ch;
      }
      ctx.gaijiStats.placeholder++;
      ctx.gaijiEvents.push({ desc });
      return '〓';
    });
    // 入力者注記 ［＃…］（字下げ・中見出し・傍点・斜体・横組み等）は除去
    s = s.replace(/［＃[^］]*］/g, '');
    // ルビ 《…》 と ｜ を除去して親文字のみ残す
    s = s.replace(/《[^》]*》/g, '').replace(/｜/g, '');
    return s.replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
  };
  const entries = [];
  let cur = null;
  let order = 0;
  const flush = () => {
    if (!cur) return;
    const evs = ctx.gaijiEvents.slice(cur.__evStart);
    if (!cur.paragraphs.length) ctx.warnings.push(`${cur.id}：無正文`);
    else {
      const e = mkEntry(work, cur);
      const gph = evs.filter((x) => !x.char).map((x) => x.desc);
      const grs = evs.filter((x) => x.char).map((x) => ({ desc: x.desc, char: x.char, codepoint: x.codepoint }));
      if (gph.length) e.gaiji_placeholders = gph;
      if (grs.length) e.gaiji_resolved = grs;
      entries.push(e);
    }
    cur = null;
  };
  for (let i = start; i < end; i++) {
    const raw = lines[i];
    if (/^［＃.*中見出し/.test(raw)) {
      flush();
      order += 1;
      const evStart = ctx.gaijiEvents.length;
      const heading = clean(raw);
      cur = {
        id: `SHYJ-${String(order).padStart(2, '0')}-001`,
        division_no: null, division: null, part: null, chapter: null,
        heading, heading_source: 'source', kind: 'section', paragraphs: [], source_slug: id, __evStart: evStart,
      };
      continue;
    }
    if (!cur) continue;
    const t = clean(raw);
    if (t) cur.paragraphs.push(t);
  }
  flush();
  return { ctx, entries };
}

// ── 21. 岡倉覚三《The Book of Tea》（Project Gutenberg 769） ──

const ROMAN_CH = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7 };

function parseBookOfTea() {
  const ctx = newCtx();
  const id = 'pg-769';
  const work = 'book-of-tea';
  const lines = readGlobal(id).split('\n');
  const CH_RE = /^(I|II|III|IV|V|VI|VII)\.\s+(.+?)[.]?$/;
  const entries = [];
  let cur = null;
  let block = [];
  const flushBlock = () => {
    if (!block.length || !cur) { block = []; return; }
    const indented = block.some((x) => /^\s{2,}\S/.test(x));
    if (indented) {
      for (const l of block) { const t = l.replace(/\s+/g, ' ').trim(); if (t) cur.paragraphs.push(t); }
    } else {
      const joined = block.map((x) => x.trim()).join(' ').replace(/\s+/g, ' ').trim();
      if (joined) cur.paragraphs.push(joined);
    }
    block = [];
  };
  const flushChapter = () => {
    flushBlock();
    if (!cur) return;
    if (!cur.paragraphs.length) ctx.warnings.push(`${cur.id}：無正文`);
    else entries.push(mkEntry(work, cur));
    cur = null;
  };
  for (const line of lines) {
    const hm = line.trim().match(CH_RE);
    if (hm && !block.length) {
      flushChapter();
      const n = ROMAN_CH[hm[1]];
      cur = {
        id: `BOT-${String(n).padStart(2, '0')}-001`,
        division_no: n, division: `Chapter ${hm[1]}`, part: null, chapter: null,
        heading: hm[2].trim(), heading_source: 'source', kind: 'chapter', paragraphs: [], source_slug: id,
      };
      continue;
    }
    if (!cur) continue;
    if (!line.trim()) { flushBlock(); continue; }
    block.push(line);
  }
  flushChapter();
  return { ctx, entries };
}

// ── 22. Robert Fortune《Three Years' Wanderings…》CHAP. XIII（Project Gutenberg 54720） ──

function parseFortune() {
  const ctx = newCtx();
  const id = 'pg-54720';
  const work = 'fortune-wanderings';
  const lines = readGlobal(id).split('\n');
  const blocks = [];
  let buf = [];
  const flushBlk = () => {
    if (!buf.length) return;
    blocks.push(buf.map((x) => x.trim()).join(' ').replace(/\s+/g, ' ').trim());
    buf = [];
  };
  for (const line of lines) {
    if (!line.trim()) { flushBlk(); continue; }
    buf.push(line);
  }
  flushBlk();
  let abstract = null;
  let note = null;
  const body = [];
  for (const b of blocks) {
    if (/^CHAP\.\s+XIII\.?$/.test(b)) continue;                       // 章題行（另由 editor 組 heading）
    if (!abstract && /^SHANGHAE IN 1844\.--/.test(b)) { abstract = stripMdItalics(b); continue; }
    if (/^\[1\]/.test(b)) { note = stripMdItalics(b); continue; }
    body.push(stripMdItalics(b));
  }
  const entries = [];
  const base = { division_no: 13, division: 'CHAP. XIII', part: null, chapter: null, source_slug: id };
  if (abstract) entries.push(mkEntry(work, { ...base, id: 'FORT-013-000', heading: 'Chapter summary', heading_source: 'editor', kind: 'summary', paragraphs: [abstract] }));
  if (body.length) entries.push(mkEntry(work, { ...base, id: 'FORT-013-001', heading: 'CHAP. XIII. Shanghae in 1844', heading_source: 'editor', kind: 'chapter', paragraphs: body }));
  if (note) entries.push(mkEntry(work, { ...base, id: 'FORT-013-002', heading: 'Note [1]', heading_source: 'editor', kind: 'note', paragraphs: [note] }));
  if (!body.length) ctx.warnings.push('pg-54720：未解析出正文');
  return { ctx, entries };
}

// ── 23. Sir William Chambers《An Explanatory Discourse…》（Project Gutenberg 39803） ──

function parseChambers() {
  const ctx = newCtx();
  const id = 'pg-39803';
  const work = 'chambers-explanatory-discourse';
  const lines = readGlobal(id).split('\n');
  const blocks = [];
  let cur = [];
  for (const line of lines) {
    if (!line.trim()) { if (cur.length) { blocks.push(cur); cur = []; } continue; }
    cur.push(line);
  }
  if (cur.length) blocks.push(cur);
  const parasOf = (blk) => {
    const indented = blk.some((x) => /^\s{2,}\S/.test(x));
    if (indented) {
      return stripMdItalics(blk.join('\n')).split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
    }
    const s = stripMdItalics(blk.map((x) => x.trim()).join(' ')).replace(/\s+/g, ' ').trim();
    return s ? [s] : [];
  };
  const first = (blk) => blk[0].trim();
  const idxPre = blocks.findIndex((b) => /^PREFACE\.$/.test(first(b)));
  const idxIntro = blocks.findIndex((b) => /^_Introduction\._$/.test(first(b)));
  const idxDisc = blocks.findIndex((b) => /^DISCOURSE,\s*_&c\._$/.test(first(b)));
  const idxFinis = blocks.findIndex((b) => /^FINIS\.$/.test(first(b)));
  const idxFn = blocks.findIndex((b) => /^FOOTNOTES:$/.test(first(b)));
  if ([idxPre, idxIntro, idxDisc, idxFinis, idxFn].some((x) => x < 0)) {
    ctx.warnings.push('pg-39803：章節標記不完整（PREFACE/Introduction/DISCOURSE/FINIS/FOOTNOTES）');
    return { ctx, entries: [] };
  }
  const entries = [];
  const addPart = (idn, no, division, heading, kind, from, to) => {
    const paras = [];
    for (let i = from; i < to; i++) paras.push(...parasOf(blocks[i]));
    if (!paras.length) { ctx.warnings.push(`${idn}：無正文`); return; }
    entries.push(mkEntry(work, { id: idn, division_no: no, division, part: null, chapter: null, heading, heading_source: 'source', kind, paragraphs: paras, source_slug: id }));
  };
  addPart('CHAM-01-001', 1, 'Preface', 'Preface', 'preface', idxPre + 1, idxIntro);
  addPart('CHAM-02-001', 2, 'Introduction', 'Introduction', 'intro', idxIntro + 1, idxDisc);
  addPart('CHAM-03-001', 3, 'Discourse, &c.', 'Discourse, &c.', 'section', idxDisc + 1, idxFinis);
  // 腳注 [20]–[32]：每注一條；[21] 含御製詩轉寫（indented）與 TRANSLATION 段
  let fnNo = 0;
  let fnCur = null;
  const flushFn = () => {
    if (!fnCur) return;
    if (!fnCur.paragraphs.length) ctx.warnings.push(`${fnCur.id}：無正文`);
    else entries.push(mkEntry(work, fnCur));
    fnCur = null;
  };
  for (let i = idxFn + 1; i < blocks.length; i++) {
    const b = blocks[i];
    const f0 = first(b);
    const m = f0.match(/^\[(\d+)\]\s/);
    if (m) {
      flushFn();
      fnNo += 1;
      fnCur = {
        id: `CHAM-04-${String(fnNo).padStart(3, '0')}`, division_no: 4, division: 'Footnotes', part: null, chapter: null,
        heading: `Footnote [${m[1]}]`, heading_source: 'editor', kind: 'note', paragraphs: [], source_slug: id, footnote_no: Number(m[1]),
      };
    }
    if (!fnCur) continue;
    if (/^\.+$/.test(f0)) continue; // 末尾「....」結尾符
    fnCur.paragraphs.push(...parasOf(b));
  }
  flushFn();
  return { ctx, entries };
}

// ── 共通：法文 OCR 頁面清洗（Attiret / Watelet） ──

function frNormLine(s) {
  return String(s).replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim();
}

/** 法文 OCR 行序重建段落：
 *  - 頁眉/頁籤/垃圾行（isArtifact）與 catchword（行末短詞、次一內容行以同詞起首）去除；
 *  - 空行分段；跨頁（中間夾頁眉/頁籤）時，僅當上一行以句末標點 [.!?»"”]) 等 結尾且次行以大寫起首才分段；
 *  - 行末連字 '-' 去連字直拼；結尾整理：多空格合併、標點前空格去除。 */
function buildFrParagraphs(rawLines, isArtifact) {
  const lines = rawLines.map(frNormLine);
  const isContent = (t) => !!t && !isArtifact(t);
  // 先找 catchword
  const cw = new Set();
  const contentIdx = [];
  for (let i = 0; i < lines.length; i++) if (isContent(lines[i])) contentIdx.push(i);
  for (let k = 0; k < contentIdx.length - 1; k++) {
    const i = contentIdx[k];
    const t = lines[i];
    if (t.length > 26) continue;
    if (!/^[A-Za-zÀ-ÿ\u0152\u0153'’\-]+(?:\s+[A-Za-zÀ-ÿ\u0152\u0153'’\-]+)?$/.test(t)) continue;
    const next = lines[contentIdx[k + 1]];
    const w = t.replace(/\s+/g, ' ');
    if (next.toLowerCase().startsWith(w.toLowerCase() + ' ') || next.toLowerCase() === w.toLowerCase()) cw.add(i);
  }
  const ENDS_SENT = /[.!?»"”\]\)]$/;
  const STARTS_CAP = /^[A-ZÀ-ÝŒ«"“]/;
  const out = [];
  let buf = [];
  let pendingArt = 0;
  let pendingBlank = false;
  let prevLine = '';
  const flush = () => {
    if (buf.length) {
      let s = buf.join(' ').replace(/\s+/g, ' ').trim();
      s = s.replace(/\s+([,.;:!?])/g, '$1');
      if (s) out.push(s);
    }
    buf = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i];
    if (!t) { pendingBlank = true; continue; }
    if (!isContent(t) || cw.has(i)) { pendingArt++; pendingBlank = false; continue; }
    if (buf.length) {
      if (pendingArt > 0) {
        // 跨頁：句末 + 大寫起首 → 分段；否則續段
        if (ENDS_SENT.test(prevLine) && STARTS_CAP.test(t)) flush();
      } else if (pendingBlank) {
        // 空行分段；但下一行小寫起首或前行連字（= 續段／插圖旁窄欄逐行）時合併
        const startsLower = /^[a-zà-öø-ÿœ]/.test(t);
        if (!startsLower && !/-$/.test(prevLine)) flush();
      }
    }
    if (buf.length && /-$/.test(buf[buf.length - 1])) buf[buf.length - 1] = buf[buf.length - 1].replace(/-$/, '') + t;
    else buf.push(t);
    prevLine = t;
    pendingArt = 0;
    pendingBlank = false;
  }
  flush();
  return out;
}

// ── 24. Jean-Denis Attiret 北京書簡（Internet Archive OCR，verification B） ──

function parseAttiret() {
  const ctx = newCtx();
  const id = 'ia-lettresdifiant27pari';
  const work = 'attiret-lettres';
  const isArtifact = (t) => {
    if (/Lettres\s*de\s*quelqu/i.test(t)) return true;              // 頁眉（左頁）
    if (/de\s*la\s*C\.?\s*de\s*[J/]/i.test(t)) return true;          // 頁眉（右頁）Missonnaires de la C. de J.
    if (/^XX[A-Za-z0-9ïîlh]{1,5}\s+Rec\.?\s*[A-Z]?$/i.test(t)) return true; // 卷次頁籤 XXVIL Rec. A
    if (/^[A-H]\s*[ijvVxXyYl\]\.]{0,6}$/.test(t)) return true;       // 頁籤 Aij / A iij / Bvj …
    if (/^[-–—•·\s]+$/.test(t)) return true;                         // 僅標點行
    return false;
  };
  const paras = buildFrParagraphs(readGlobal(id).split('\n'), isArtifact);
  const entries = paras.map((p, i) => mkEntry(work, {
    id: `ATTR-${String(i + 1).padStart(3, '0')}`,
    division_no: null, division: null, part: null, chapter: null,
    heading: null, heading_source: null, kind: 'paragraph', paragraphs: [p], source_slug: id,
  }));
  return { ctx, entries };
}

// ── 25. Claude-Henri Watelet《Essai sur les jardins — LE JARDIN CHINOIS》（Internet Archive OCR，verification B） ──

function parseWatelet() {
  const ctx = newCtx();
  const id = 'ia-essaisurlesjardi00wate';
  const work = 'watelet-jardin-chinois';
  const isArtifact = (t) => {
    if (/\bD\s*E\s*S\s+J\s*A\s*R\s*D\s*I\s*N\s*S\b/.test(t)) return true; // 頁眉 DES JARDINS（全大寫、含字母疏排；不匹配正文小寫 des jardins）
    if (/^LE\s+JARDIN\s+CHINOIS\.?$/i.test(t)) return true;              // 章題行
    if (/^[iIl1]\s*[ijvVxX\]\.]{0,6}$/.test(t)) return true;            // 頁籤 i iij / I iv
    if (/^[W•·\-\s]+$/.test(t)) return true;                            // 頁籤 W 等
    if (/^nameMBaoaMH$/i.test(t)) return true;                          // 卷末 OCR 亂碼行
    return false;
  };
  const paras = buildFrParagraphs(readGlobal(id).split('\n'), isArtifact);
  const idxNote = paras.findIndex((p) => /^Cette pièce eft du célèbre/i.test(p));
  const idxComm = paras.findIndex((p) => /^On voit par les détails/i.test(p));
  if (idxNote < 0 || idxComm < 0 || idxComm < idxNote) {
    ctx.warnings.push('ia-essaisurlesjardi00wate：未找到註記/評語分段錨點，全文合為一條');
    const e = mkEntry(work, { id: 'WATEL-01-001', division_no: 1, division: 'Le Jardin Chinois', part: null, chapter: null, heading: 'Le Jardin Chinois', heading_source: 'source', kind: 'section', paragraphs: paras, source_slug: id });
    return { ctx, entries: [e] };
  }
  const entries = [
    mkEntry(work, { id: 'WATEL-01-001', division_no: 1, division: 'Le Jardin Chinois', part: null, chapter: null, heading: 'Le Jardin Chinois', heading_source: 'source', kind: 'section', paragraphs: paras.slice(0, idxNote), source_slug: id }),
    mkEntry(work, { id: 'WATEL-02-001', division_no: 2, division: 'Note', part: null, chapter: null, heading: 'Note sur l’auteur', heading_source: 'editor', kind: 'note', paragraphs: paras.slice(idxNote, idxComm), source_slug: id }),
    mkEntry(work, { id: 'WATEL-03-001', division_no: 3, division: 'Remarques', part: null, chapter: null, heading: 'Remarques', heading_source: 'editor', kind: 'commentary', paragraphs: paras.slice(idxComm), source_slug: id }),
  ];
  return { ctx, entries };
}

// ── 26. Marie Luise Gothein《Geschichte der Gartenkunst》Bd. 2, Kap. XIV China und Japan（Internet Archive OCR，verification B） ──

function parseGothein() {
  const ctx = newCtx();
  const id = 'ia-dbc.wroc.pl.008617';
  const work = 'gothein-gartenkunst';
  const rawLines = readGlobal(id).split('\n');
  // 保留拉丁/德文/法文常用字元與標點，剔除非拉丁文字與亂碼符號
  const cleanLine = (raw) => String(raw).replace(/\u00a0/g, ' ')
    .replace(/[^\x20-\x7E\u00A0-\u00FF\u0152\u0153\u2010-\u2015\u2018-\u201F\u2026\u2022\u00AB\u00BB]/g, '')
    .replace(/[ \t]+/g, ' ').trim();
  const isHeaderLine = (t) => (/\bKAP\b|KA\s*P/i.test(t) && t.length < 90);
  const headerPage = (t) => { const m = t.match(/\b(3[0-6]\d)\b/); return m ? Number(m[1]) : null; };
  const lines = rawLines.map((l, i) => ({ i, t: cleanLine(l) }));
  // 頁碼 chunk：頁眉自 "322 Marco Polo…" 起為各頁之始；頁眉 319（第 13 章末頁）丟棄；無頁碼的殘頁眉（"14. KA P."）不切新頁
  const chunks = [];
  let ci = -1;
  for (const r of lines) {
    if (isHeaderLine(r.t)) {
      r.header = true;
      const pg = headerPage(r.t);
      if (pg != null && pg >= 320) { chunks.push({ no: chunks.length, page: pg, startLine: r.i }); ci = chunks.length - 1; }
      continue;
    }
    r.chunk = ci;
  }
  // 空白行分塊
  const blocks = [];
  let cur = [];
  for (const r of lines) {
    if (!r.t) { if (cur.length) { blocks.push(cur); cur = []; } continue; }
    cur.push(r);
  }
  if (cur.length) blocks.push(cur);
  // 塊內遇頁眉即切（頁眉常與正文黏在同一塊）
  const bodyBlocks = [];
  for (const b of blocks) {
    let part = [];
    for (const r of b) {
      if (r.header) { if (part.length) { bodyBlocks.push(part); part = []; } continue; }
      part.push(r);
    }
    if (part.length) bodyBlocks.push(part);
  }
  // 過濾圖注/碎片/亂碼塊；記 JAPAN 分篇標記
  const CAPTION_RE = /^(?:Abb[\.\s:]|Phot\.|Ms\.|Museum|Stich|Aus Le Jardin|Nach |Nachahmung|Verlag|Druck|Taf\.)/;
  const items = [];
  for (const b of bodyBlocks) {
    const texts = b.map((r) => r.t);
    const joined = texts.join(' ');
    if (/^XIV\.\s+CHINA UND JAPAN$/.test(joined)) continue;   // 章題
    if (/^JAPAN$/.test(joined)) { items.push({ kind: 'marker', line: b[0].i }); continue; }
    const kept = texts.filter((t) => !(t.length < 40 && CAPTION_RE.test(t)));
    if (!kept.length) continue;
    if (Math.max(...kept.map((t) => t.length)) < 30) continue;   // 短行塊＝圖注/窄欄碎片/亂碼
    items.push({ kind: 'text', line: b[0].i, chunk: b[0].chunk, lines: kept });
  }
  // 合段：行末連字 '-' 直拼；塊尾以句末標點收束才成一條 paragraph，否則與下一塊併
  const TERMINAL = /[.!?:;"„“”*')]$/;
  const seq = [];
  let buf = null;
  const flushP = () => { if (buf && buf.text) seq.push(buf); buf = null; };
  for (const it of items) {
    if (it.kind === 'marker') { flushP(); seq.push({ marker: true, line: it.line }); continue; }
    let text = '';
    for (const l of it.lines) {
      if (!text) text = l;
      else if (/-$/.test(text)) text = text.replace(/-$/, '') + l;
      else text += ' ' + l;
    }
    if (!buf) buf = { line: it.line, chunk: it.chunk, text };
    else buf.text = /-$/.test(buf.text) ? buf.text.replace(/-$/, '') + text : buf.text + ' ' + text;
    if (TERMINAL.test(buf.text)) flushP();
  }
  flushP();
  // 分 China / Japan，連續同 (chunk, part) 的段落歸為一條
  let part = 'China';
  const groups = [];
  for (const p of seq) {
    if (p.marker) { part = 'Japan'; continue; }
    const last = groups[groups.length - 1];
    if (last && last.chunk === p.chunk && last.part === part) last.paragraphs.push(p.text);
    else groups.push({ chunk: p.chunk, part, paragraphs: [p.text] });
  }
  const LAST_PAGE = 363; // 章末（S. 319–363）
  groups.forEach((g) => { g.startPage = g.chunk === -1 ? 320 : chunks[g.chunk].page; });
  const entries = groups.map((g, gi) => {
    const nextStart = gi + 1 < groups.length ? groups[gi + 1].startPage : LAST_PAGE + 1;
    const endPage = Math.max(g.startPage, nextStart - 1);
    const heading = endPage > g.startPage ? `S. ${g.startPage}–${endPage}` : `S. ${g.startPage}`;
    return mkEntry(work, {
      id: `GOTH-14-${String(gi + 1).padStart(3, '0')}`,
      division_no: 14, division: 'XIV. China und Japan', part: g.part, chapter: null,
      heading, heading_source: 'editor', kind: 'section', paragraphs: g.paragraphs, source_slug: id,
    });
  });
  if (!entries.length) ctx.warnings.push('ia-dbc.wroc.pl.008617：未解析出正文');
  return { ctx, entries };
}

// ───────────────────────── 27. 《遵生八牋》選卷（2026-12-26 增補） ─────────────────────────
//
// 明・高濂《遵生八牋》選卷：卷七、卷八（起居安樂箋 上／下卷）、卷十四–卷十六（燕閑清賞箋 上／中／下卷）。
// 維基文庫快照（PD-old 原文），照錄原文、不改字、不加標點。
// 卷七、卷十五原頁無 = 標題標記；依 ZSBJ_PLAIN_HEADINGS 小題表（原頁獨立行小題，照錄原文）按原頁順序逐條切分。
// 卷八（=條=/==節=/===目=）、卷十四與卷十六（==篇==/===節===）以原頁標題為主，另以同一小題表補獨立行小題。
// 標題層級：0 起（層級 ≥2 時 stack[0] 為 part、stack[1..-2] 為 chapter，以「・」連接）。

/** 原始 PUA 字元（未包 {{PUA|…}} 模板）包成 {{PUA|c}}，統一由 toPlain → resolveTemplate('PUA') 記碼位並以 〓 佔位 */
function wrapRawPua(text) {
  return String(text).replace(
    /\{\{PUA\|[^{}]*\}\}|[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/gu,
    (m0) => (m0.startsWith('{{PUA|') ? m0 : `{{PUA|${m0}}}`),
  );
}

const ZSBJ_VOLUMES = [
  { no: 7, label: '卷七', topic: '起居安樂箋 上卷', slug: 'zunsheng-bajian-07', eqLevels: null },
  { no: 8, label: '卷八', topic: '起居安樂箋 下卷', slug: 'zunsheng-bajian-08', eqLevels: { 1: 0, 2: 1, 3: 2 } },
  { no: 14, label: '卷十四', topic: '燕閑清賞箋 上卷', slug: 'zunsheng-bajian-14', eqLevels: { 2: 0, 3: 1 } },
  { no: 15, label: '卷十五', topic: '燕閑清賞箋 中卷', slug: 'zunsheng-bajian-15', eqLevels: null },
  { no: 16, label: '卷十六', topic: '燕閑清賞箋 下卷', slug: 'zunsheng-bajian-16', eqLevels: { 2: 0, 3: 1 } },
];

// 原頁無 = 標題標記之卷（卷七、卷十五）及標記卷中的獨立行小題（卷八 3 條、卷十四 7 條）：
// 由 curator 依原頁獨立行小題逐條核對編成，格式 [level, 原頁行文字（照錄不改字）]；level 0 起。
const ZSBJ_PLAIN_HEADINGS = {
  '07': [[0, "恬逸自足條"], [1, "序古名論"], [1, "高子漫談"], [1, "高子自足論"], [0, "居室安處條"], [1, "序古名論"], [1, "居室建置"], [2, "熅閣"], [2, "清秘閣、雲林堂"], [2, "觀雪庵"], [2, "松軒"], [2, "高子書齋說"], [2, "茅亭"], [2, "檜柏亭"], [2, "圜室"], [2, "九徑"], [2, "茶寮"], [2, "藥室"], [1, "高子花榭詮評"], [1, "高子草花三品說"], [1, "高子盆景說"], [1, "高子擬花榮辱評"], [1, "家居種樹宜忌"], [1, "選擇黃曆台曆二說"], [1, "居處生旺凶吉宜忌"], [1, "逐月生死二氣所主方位"], [1, "逐月土氣所沖方位"], [1, "天道吉方 【 此法人多不知，故表出於此。】"], [1, "人道吉方"], [1, "利道吉方"], [1, "月天道方"], [1, "月人道方"], [1, "月生氣方"], [1, "起造工匠魘鎮解法"]],
  '08': [[1, "高子怡養立成"], [1, "高子游說"], [1, "高子交友論"]],
  '14': [[0, "敘古鑒賞"], [0, "敘古寶玩諸品"], [1, "論諸品窯器〔龍泉窯\u3000章窯\u3000古磁\u3000吉州窯\u3000建窯\u3000均州窯\u3000大食窯\u3000玻璃窯〕"], [2, "吳碑帖"], [2, "晉碑帖"], [2, "宋齊梁陳碑帖"], [2, "魏齊周碑帖"]],
  '15': [[0, "論畫"], [1, "畫家鑒賞真偽雜說"], [1, "賞鑒收藏畫幅"], [0, "論硯"], [1, "滌藏硯法"], [1, "奇硯圖"], [1, "高似孫硯箋諸式"], [1, "續硯式"], [0, "論墨"], [1, "附朱墨法"], [0, "論紙"], [1, "造葵箋法"], [1, "染宋箋色法"], [1, "染紙作畫不用膠法"], [1, "造捶白紙法"], [1, "造金銀印花箋法"], [1, "造松花箋法"], [0, "論筆"], [0, "論文房器具"], [1, "文具匣"], [1, "硯匣"], [1, "筆格"], [1, "筆床"], [1, "筆屏"], [1, "水注"], [1, "筆洗"], [1, "水中丞"], [1, "硯山 【 附二圖】"], [1, "印色池"], [1, "印色方"], [1, "雅尚齋印色方"], [1, "糊斗"], [1, "法糊方"], [1, "鎮紙"], [1, "壓尺"], [1, "圖書匣"], [1, "秘閣"], [1, "貝光"], [1, "裁刀"], [1, "書燈"], [1, "筆覘"], [1, "墨匣"], [1, "臘斗"], [1, "筆船"], [1, "琴劍"], [1, "香几"], [1, "書齋清供花草六種入格"], [0, "論香"], [1, "焚香七要"], [2, "香爐"], [2, "香盒"], [2, "爐灰"], [2, "香炭墼"], [2, "隔火砂片"], [2, "靈灰"], [2, "匙箸"], [1, "香方"], [2, "玉華香方"], [2, "聚仙香方"], [2, "沉速香方"], [2, "黃香餅方"], [2, "印香方"], [2, "萬春香方"], [2, "撒馥蘭香方"], [2, "芙蓉香方"], [2, "龍樓香方"], [2, "黑香餅方"], [2, "炒香"], [2, "日用諸品香目"], [2, "金猊玉兔香方"], [2, "香都總匣"], [0, "論琴"], [1, "臞仙琴壇十友"], [1, "五音十二律應弦合調立成"], [1, "古琴新琴之辨"], [1, "琴譜取正"], [1, "琴窗雜記〔計十五條〕"], [0, "養鶴要略"]],
  '16': [[1, "甌蘭花 【 三種】"], [1, "玉蘭花"], [1, "迎春花"], [1, "杏花"], [1, "桃花 【 十種】"], [1, "山礬花"], [1, "笑靨花"], [1, "蝴蝶花"], [1, "金莖花 【 一云即黃蝴蝶花。】"], [1, "紫荊花"], [1, "李花"], [1, "映山紅"], [1, "鹿蔥花"], [1, "萵苣花"], [1, "金雀花"], [1, "粉團花 【 二種】"], [1, "薔薇花 【 同類七種。】"], [1, "寶相花"], [1, "十姊妹"], [1, "金沙羅"], [1, "黃薔薇"], [1, "金缽盂"], [1, "間間紅"], [1, "羊躑躅"], [1, "梨花 【 二種】"], [1, "鬱李花 【 二種】"], [1, "玫瑰花 【 二種】"], [1, "麗春花"], [1, "錦帶花"], [1, "木香花 【 三種】"], [1, "棠棣花"], [1, "辛夷花"], [1, "紫丁香花"], [1, "野薔薇花 【 二種】"], [1, "荼（艹縻）花 【 二種】"], [1, "金絲桃花"], [1, "海棠花 【 七種】"], [1, "繅絲花"], [1, "結香花"], [1, "枳殼花 【 藥花頗有可觀者，若萎蕤、綠豆之類，不能悉載。】"], [1, "橙花"], [1, "紅蕉花 【 二種\u3000上盆短蕉，即芭蕉新出者，掘起根蒲，上用油簪腳橫刺二眼，即不長高，可玩。】"], [1, "海桐花"], [1, "金錢花 【 俗名夜落金錢。】"], [1, "史君子花"], [1, "杜鵑花 【 三種】"], [1, "茉莉花 【 二種】"], [1, "凌霄花"], [1, "吉祥草花"], [1, "真珠蘭花"], [1, "月季花 【 二種】"], [1, "秋牡丹花"], [1, "朱蘭蕙蘭 【 二種】"], [1, "練樹花"], [1, "掛蘭 【 二種】"], [1, "淡竹花"], [1, "紫薇花 【 五種】"], [1, "石榴花 【 八種】"], [1, "蓮花 【 六種】"], [1, "佛桑花 【 四種】"], [1, "罌粟花 【 三種】"], [1, "夾竹桃花"], [1, "玉簪花 【 二種】"], [1, "盆種荷花"], [1, "指甲花"], [1, "梔子花 【 三種】"], [1, "火石榴花 【 三種】"], [1, "慈菰花"], [1, "鼓子花"], [1, "孩兒菊花"], [1, "紫花兒"], [1, "夜合花 【 二種】"], [1, "番山丹花"], [1, "石竹花 【 二種】"], [1, "紅豆花"], [1, "戎葵 【 即蜀葵。】"], [1, "紅麥"], [1, "錢葵 【 即錦茄花。】"], [1, "萱花 【 三種\u3000俗名鵝腳花。】"], [1, "山丹花 【 三種】"], [1, "雙鸞菊"], [1, "芙蓉花 【 四種】"], [1, "蓼花"], [1, "金鳳花 【 六種】"], [1, "十樣錦 【 四種】"], [1, "雞冠花 【 四種】"], [1, "金銀蓮花 【 二種】"], [1, "纏枝牡丹花"], [1, "木樨花 【 四種】"], [1, "槿花 【 二種】"], [1, "水木樨花"], [1, "秋葵花"], [1, "白菱花"], [1, "茗花"], [1, "茶梅花"], [1, "梅花 【 七種】"], [1, "臘梅花 【 三種】"], [1, "山茶花 【 六種\u3000別名甚多，以可觀玩，世所廣者錄之。】"], [1, "番椒"], [1, "水仙花 【 二種】"], [1, "瑞香花 【 四種】"], [1, "結子可觀盆種樹木 【 二十二種】"], [2, "虎茨"], [2, "枸杞子"], [2, "地珊瑚"], [2, "茅藤果"], [2, "雪下紅"], [2, "野葡萄"], [2, "山梔子"], [2, "金燈籠"], [2, "無花果"], [2, "羊婆奶"], [2, "闌天竹"], [2, "金豆橘"], [2, "牛奶橘"], [2, "金彈橘"], [2, "天茄兒"], [2, "平地木"], [2, "霸王樹"], [2, "錦荔枝"], [2, "盆種小葫蘆"], [2, "青珊瑚"], [2, "鐵樹"], [2, "大葫蘆"], [2, "種牡丹子法"], [2, "牡丹所宜"], [2, "種植法"], [2, "分花法"], [2, "接花法"], [2, "灌花法"], [2, "培養法"], [2, "治療法"], [2, "牡丹花忌"], [2, "古亳牡丹花品目"], [3, "黃類"], [3, "桃紅類"], [3, "粉紅類"], [3, "紫類"], [3, "白類"], [2, "種法"], [2, "培法"], [2, "修法"], [2, "芍藥名考"], [2, "分苗法"], [2, "和土法"], [2, "澆灌法"], [2, "摘苗法"], [2, "刪蕊法"], [2, "捕蟲法"], [2, "扶植法"], [2, "雨暘法"], [2, "接菊法"], [2, "菊之名品"], [2, "敘蘭容質第一"], [3, "品外之奇"], [3, "白蘭甲"], [2, "品蘭高下第二"], [2, "天下養愛第三"], [2, "堅性封植第四"], [2, "灌溉得宜第五"], [3, "紫花"], [3, "白花"], [2, "種蘭奧訣"], [3, "分鐘法"], [3, "栽花法"], [3, "安頓澆灌法"], [3, "澆水法"], [3, "種花肥泥法"], [3, "去除蟣虱法"], [3, "雜法"], [2, "培蘭四戒"], [2, "雅尚齋重訂逐月護蘭詩訣"], [2, "蘄竹"], [2, "斑竹 【 湘妃竹】"], [2, "方竹"], [2, "孝竹"], [2, "黃金間碧玉竹"], [2, "碧玉間黃金竹"], [2, "雪竹"], [2, "鈸竹"], [2, "棕竹"], [2, "桃竹 【 俗名桃絲竹也。】"], [2, "紫竹"], [2, "異竹十一種"], [3, "涕竹"], [3, "棘竹"], [3, "（上竹下思）簩竹"], [3, "筨（上竹下隋）竹"], [3, "慈竹"], [3, "筋竹"], [3, "百葉竹"], [3, "桃枝竹"], [3, "癭竹"], [3, "羅浮竹"], [3, "童子寺竹"]],
};

function parseZunshengBajian() {
  const ctx = newCtx();
  const entries = [];
  const divisions = [];

  for (const vol of ZSBJ_VOLUMES) {
    const nn = String(vol.no).padStart(2, '0');
    const slug = vol.slug;
    const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
    const body = wrapRawPua(onlyIncludeBody(raw));
    const plainSpec = ZSBJ_PLAIN_HEADINGS[nn] || [];
    let qi = 0;
    let order = 0;
    let titleSeen = false;
    const stack = [];
    let buf = [];

    const flush = () => {
      const hasContent = buf.some((l) => l.trim());
      if (!hasContent) { buf = []; return; }
      const pua0 = ctx.puaEvents.length;
      const paras = plainParagraphs(buf.join('\n'), ctx);
      const pua = ctx.puaEvents.slice(pua0);
      buf = [];
      if (!paras.length) return;
      order += 1;
      const id = `ZSBJ-${nn}-${String(order).padStart(3, '0')}`;
      let e;
      if (!stack.length) {
        // 卷首小引：原頁卷題下、首個小題前的引文（原頁無標題，本庫擬題）
        e = mkEntry('zunsheng-bajian', {
          id, division_no: vol.no, division: vol.label, division_topic: vol.topic,
          part: null, chapter: null, heading: '卷首小引', heading_source: 'editor', kind: 'volume-preface',
          paragraphs: paras, source_slug: slug,
        });
      } else {
        const part = stack.length >= 2 ? stack[0] : null;
        const chapter = stack.length >= 3 ? stack.slice(1, -1).join('・') : null;
        e = mkEntry('zunsheng-bajian', {
          id, division_no: vol.no, division: vol.label, division_topic: vol.topic,
          part, chapter, heading: stack[stack.length - 1], heading_source: 'source', kind: 'section',
          paragraphs: paras, source_slug: slug,
        });
      }
      if (pua.length) e.pua_placeholders = pua.slice();
      entries.push(e);
    };

    const pushHeading = (level, text) => {
      if (level > stack.length) {
        ctx.warnings.push(`${slug}: 標題層級跳躍（原層級 ${level}，現有 ${stack.length}）「${text}」`);
        level = stack.length; // 夾至下一個可用層級，避免 stack 出現空洞
      }
      stack.length = level;
      stack.push(text);
    };

    for (const rawLine of body.split('\n')) {
      const t = rawLine.trim();
      if (!t) { buf.push(''); continue; }
      if (!titleSeen) {
        // 卷題行：卷七／八／十五／十六為純文字、卷十四為 ==…==；原頁以兩個全角空格分隔箋名與卷次
        const stripped = t.replace(/^=+/, '').replace(/=+$/, '').trim();
        if (stripped === vol.topic || stripped.replace(/\u3000+/g, ' ') === vol.topic) { titleSeen = true; continue; }
      }
      const em = t.match(/^(={1,3})\s*([^=\n][\s\S]*?)\s*\1$/);
      if (em && vol.eqLevels && vol.eqLevels[em[1].length] !== undefined) {
        flush();
        pushHeading(vol.eqLevels[em[1].length], cleanHeading(em[2], ctx));
        continue;
      }
      if (qi < plainSpec.length && t === plainSpec[qi][1]) {
        flush();
        const [level, text] = plainSpec[qi];
        qi += 1;
        pushHeading(level, cleanHeading(text, ctx));
        continue;
      }
      buf.push(rawLine);
    }
    flush();
    if (!titleSeen) ctx.warnings.push(`${slug}: 未找到卷題行「${vol.topic}」`);
    if (qi !== plainSpec.length) ctx.warnings.push(`${slug}: 小題表未全部匹配（${qi}/${plainSpec.length}，下一條「${plainSpec[qi]?.[1] ?? '—'}」）`);
    divisions.push({ no: vol.no, label: vol.label, topic: vol.topic, slug, entry_count: order });
  }
  return { ctx, entries, divisions };
}

// ───────────────────────── 28. 《吳門表隱》選卷（卷一–卷五） ─────────────────────────
// 維基文庫單頁 20 卷本（Textquality 25%，未校勘轉錄）；本庫試點取卷一至卷五。
// 原頁無條目標題、無 = 標題標記（僅 ==卷一== … ==卷二十== 卷題），每卷由空行分隔的單行條目組成：
// 逐條（每塊）生成 1 條，heading 為 null（原頁無題），kind: paragraph；不改字、不加標點。

const WMBY_VOLUMES = [
  { no: 1, label: '卷一' },
  { no: 2, label: '卷二' },
  { no: 3, label: '卷三' },
  { no: 4, label: '卷四' },
  { no: 5, label: '卷五' },
];
const WMBY_BY_LABEL = new Map(WMBY_VOLUMES.map((v) => [v.label, v]));

function parseWumenBiaoyin() {
  const ctx = newCtx();
  const entries = [];
  const divisions = [];
  const slug = 'wumen-biaoyin';
  const raw = readText(path.join(WS_DIR, `${slug}.wikitext`));
  const lines = raw.split('\n');
  const start = lines.findIndex((l) => l.trim() === '==卷一==');
  if (start < 0) {
    ctx.warnings.push('吳門表隱：未找到 ==卷一== 卷題');
    return { ctx, entries, divisions };
  }
  let curVol = null;
  let order = 0;
  let buf = [];
  const flush = () => {
    if (!buf.length) return;
    const text = buf.join('\n');
    buf = [];
    if (!text.trim()) return;
    const pua0 = ctx.puaEvents.length;
    const paras = plainParagraphs(text, ctx);
    const pua = ctx.puaEvents.slice(pua0);
    if (!paras.length) return;
    if (!curVol) { ctx.warnings.push('吳門表隱：條目不在所選卷內'); return; }
    order += 1;
    const e = mkEntry('wumen-biaoyin', {
      id: `WMBY-${String(curVol.no).padStart(2, '0')}-${String(order).padStart(3, '0')}`,
      division_no: curVol.no, division: curVol.label,
      heading: null, heading_source: null, kind: 'paragraph',
      paragraphs: paras, source_slug: slug,
    });
    if (pua.length) e.pua_placeholders = pua.slice();
    entries.push(e);
  };
  for (let i = start; i < lines.length; i++) {
    const t = lines[i].trim();
    const hm = t.match(/^==\s*(卷[一二三四五六七八九十]+)\s*==$/);
    if (hm) {
      flush();
      const v = WMBY_BY_LABEL.get(hm[1]);
      if (!v) {
        // 第一個不在所選範圍的卷題（卷六）即停止；不解析卷六–卷二十
        break;
      }
      if (curVol && curVol.no !== v.no) divisions.push({ no: curVol.no, label: curVol.label, slug, entry_count: order });
      curVol = v;
      order = 0;
      continue;
    }
    if (!curVol) continue;
    if (!t) { flush(); continue; }
    buf.push(lines[i]);
  }
  flush();
  if (curVol) divisions.push({ no: curVol.no, label: curVol.label, slug, entry_count: order });
  for (const v of WMBY_VOLUMES) {
    if (!divisions.some((d) => d.no === v.no)) ctx.warnings.push(`吳門表隱：未找到 ${v.label} 卷題`);
  }
  return { ctx, entries, divisions };
}

// ───────────────────────── 作品元数据 ─────────────────────────

function pagesFor(base) {
  if (base.source_kind === 'global') return (base.source_ids || []).map(globalPageMeta);
  return index.pages.filter((p) => p.work === base.id).map((p) => pageMeta(p.slug));
}

function finalizeWork(base, parsed) {
  const b = { language: 'zh', script: 'Hani', source_kind: 'wikisource', ...base };
  const entries = parsed.entries.map((e, i) => ({ ...e, seq: i + 1 }));
  const hanzi = entries.reduce((s, e) => s + e.hanzi_count, 0);
  const chars = entries.reduce((s, e) => s + e.char_count, 0);
  const work = {
    ...b,
    pages: pagesFor(b),
    entry_count: entries.length,
    hanzi_count: hanzi,
    char_count: chars,
    ...(parsed.divisions?.length ? { divisions: parsed.divisions } : {}),
    ...(parsed.notes?.length ? { notes: parsed.notes } : {}),
    ...(b.skchar ? { skchar: { ...parsed.ctx.skcharStats, code_count: Object.keys(parsed.ctx.skchar).length } } : {}),
    ...(parsed.ctx.gaijiStats?.occurrences ? { gaiji: { ...parsed.ctx.gaijiStats } } : {}),
    parse_warnings: parsed.ctx.warnings,
    entries,
  };
  return work;
}

const WORKS = [];

// 1) 長物志
{
  const p = parseChangwuzhi();
  WORKS.push(finalizeWork({
    id: 'changwuzhi', namespace: 'CWZ', title: '長物志', author: '明·文震亨', author_name: '文震亨', times: '明',
    edition: '欽定四庫全書本（維基文庫轉錄，繁體、無標點）',
    genre: '清玩生活美學',
    source_ids: ['ws-changwuzhi'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '十二卷：室廬、花木、水石、禽魚、書畫、几榻、器具、衣飾、舟車、位置、蔬果、香茗。逐卷按門類（{{SK anchor}}）編排，每門一條。',
    scope_note: '僅收四庫全書本十二卷正文（含各卷小引）；四庫本無標點、多異體字，本庫照錄不改字。',
    quality_note: '維基文庫頁面帶「請根據四庫全書掃描版校對本頁」提示，未標校對等級；生僻字以 {{SKchar}} 轉錄，已按 Module:SKchar 映射還原。',
    notes: [
      '底本為四庫全書本，繁體無標點，本庫照錄不改字、不加標點。',
      '卷六末尾另有一個 {{SK anchor|長物志卷六}} 頁腳錨點（後接四庫分類行「子部,雜家類,雜品之屬,長物志」），不計入正文條目，故卷六條目數為 21（小引 1 + 門類 20），其餘各卷為 小引 1 + 門類數。',
      '生僻字 {{SKchar}} 依 Module:SKchar 映射：有「本字」者直接用本字；無本字者從「描述字」提取可顯示異體字（如 3232→澀、3500→絃、3637→蟹、3248→𣾰、2938→廢、3614→舊、3787→鉉、3645→𧚌）；構字式「⿰土厈」（碼 2785）無法顯示，保留 〓 占位並在條目 skchar_placeholders 記錄。',
      'Module:SKchar 將 2025/2026/2029 映射為構字式符號 ⿰/⿱/⿴（如「玻璃管」在維基文庫渲染為「玻⿰管」），本庫照錄未改。',
    ],
    skchar: true,
  }, p));
}

// 2) 閑情偶寄
{
  const p = parseXqoj();
  WORKS.push(finalizeWork({
    id: 'xianqingouji', namespace: 'XQOJ', title: '閑情偶寄（居室部・種植部）', author: '清·李漁', author_name: '李漁', times: '清',
    edition: '維基文庫本：居室部為簡體現代標點本，種植部為繁體標點本（兩部底本不同）',
    genre: '生活美學・園居',
    source_ids: ['ws-xianqingouji'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '居室部五篇：房舍第一、窗欄第二、墻壁第三、聯匾第四、山石第五；種植部五篇：木本第一、藤本第二、草本第三、眾卉第四、竹木第五。逐節按 ○ 小題（居室部）或 === 植物名 ===（種植部）編排。',
    scope_note: '僅收居室部、種植部共 10 篇，不是《閑情偶寄》全書（原書另有詞曲、演習、聲容、器玩、飲饌、頤養等部，未入庫）。',
    quality_note: '居室部頁面無校對模板、為簡體標點轉錄；種植部頁面為繁體標點轉錄。兩部文字繁簡與標點風格不一致，引用時請注明。',
  }, p));
}

// 3) 雲林石譜
{
  const p = parseYunlinshipu();
  WORKS.push(finalizeWork({
    id: 'yunlinshipu', namespace: 'YLSP', title: '雲林石譜', author: '宋·杜綰', author_name: '杜綰', times: '宋',
    edition: '維基文庫本（三卷，附孔傳序、鮑廷博跋；頁面標記 Textquality 50%）',
    genre: '石譜・賞石',
    source_ids: ['ws-yunlinshipu'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    quality_flag: 'Textquality 50%',
    description: '三卷石譜：序（宋紹興癸丑孔傳題）、卷上 45 種、卷中 30 種、卷下 41 種（卷下附《縐雲石記》）、跋（清嘉慶十九年鮑廷博識）。',
    scope_note: '所收石種共 116 節（卷上 45 + 卷中 30 + 卷下 41），與鮑廷博跋「其書彙載石品一百十六」相合；正文依維基文庫本轉錄，未與四庫全書本對校。',
    quality_note: '維基文庫頁面標注{{Textquality|50%}}（校對質量 50%），錄文可能有訛字；另有《雲林石譜 (四庫全書本)》卷上中下可作對校（本庫未抓取）。',
  }, p));
}

// 4) 洛陽名園記
{
  const p = parseLuoyang();
  WORKS.push(finalizeWork({
    id: 'luoyang-mingyuanji', namespace: 'GR', title: '洛陽名園記', author: '宋·李格非', author_name: '李格非', times: '北宋',
    edition: '維基文庫本（據 1927 年涵芬樓本《說郛》卷十九；附張琰序、邵博記、陳瑗跋）',
    genre: '園記・園林志',
    source_ids: ['ws-luoyang-mingyuanji'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '記洛陽十九園（富鄭公園至呂文穆園），末附「論曰」；另收張琰《洛陽名園記序》、邵博記、陳瑗跋。',
    scope_note: '正文 19 園 + 論曰 1 篇（李格非）+ 序 1（張琰）+ 後人題記 2（邵博、陳瑗），共 23 條。序取自獨立頁面《洛陽名園記序》。',
    quality_note: '《說郛》本系統，與《四庫全書》本文字略有異同（維基文庫另有《洛陽名園記 (四庫全書本)》，本庫未抓取）。',
  }, p));
}

// 5) 吳興園林記
{
  const p = parseWuxing();
  WORKS.push(finalizeWork({
    id: 'wuxing-yuanlinji', namespace: 'GR', title: '吳興園林記', author: '宋·周密', author_name: '周密', times: '宋',
    edition: '維基文庫本（《說郛》本）',
    genre: '園記・園林志',
    source_ids: ['ws-wuxing-yuanlinji'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '記吳興（湖州）城內外園林 35 處，前有總述；各園一則，多記園主、位置、池石堂亭。',
    scope_note: '總述 1 條 + 分園 35 條（另有同名「程氏園」二處，按原文順序分列）。',
  }, p));
}

// 6) 滄浪亭記（蘇舜欽）
{
  const p = parseSingleEssay({ slug: 'canglangting-su', workId: 'canglangting-su', idPrefix: 'GR-cltsq' });
  WORKS.push(finalizeWork({
    id: 'canglangting-su', namespace: 'GR', title: '滄浪亭記', author: '宋·蘇舜欽', author_name: '蘇舜欽', times: '北宋',
    edition: '維基文庫本（頁面 header：from=全宋文；Category:PD-old）',
    genre: '園記・亭記',
    source_ids: ['ws-canglangting-su'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '蘇舜欽記其罷官後買地構滄浪亭之始末與心境，四段。',
    scope_note: '蘇州滄浪亭的奠基文本；與歸有光同名《滄浪亭記》為兩篇不同作品，分列不同 work id。',
  }, p));
}

// 7) 滄浪亭記（歸有光）
{
  const p = parseSingleEssay({ slug: 'canglangting-gui', workId: 'canglangting-gui', idPrefix: 'GR-cltgy' });
  WORKS.push(finalizeWork({
    id: 'canglangting-gui', namespace: 'GR', title: '滄浪亭記', author: '明·歸有光', author_name: '歸有光', times: '明',
    edition: '維基文庫本（頁面 header：from=古文觀止 / 震川先生集卷十五）',
    genre: '園記・亭記',
    source_ids: ['ws-canglangting-gui'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '歸有光應滄浪亭僧人（浮圖文瑛）之請作記，述滄浪亭沿革與「士之欲垂名於千載」之思，二段。',
    scope_note: '與蘇舜欽同名《滄浪亭記》為兩篇不同作品；維基文庫原文中的人名、地名帶 <u> 底線標記，已去標記保留文字。',
  }, p));
}

// 8) 梅花墅記
{
  const p = parseSingleEssay({ slug: 'meihuasuo', workId: 'meihuasuo', idPrefix: 'GR-mhs' });
  WORKS.push(finalizeWork({
    id: 'meihuasuo', namespace: 'GR', title: '梅花墅記', author: '明·鍾惺', author_name: '鍾惺', times: '明',
    edition: '維基文庫本（頁面 header：from=鍾惺集；文末注沈刻《隱秀軒集·文辰集·記二》止此）',
    genre: '園記・墅記',
    source_ids: ['ws-meihuasuo'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '鍾惺記友人許玄祐（許自昌）甫里梅花墅，文中並及姑蘇徐氏拙政、范氏天平、趙氏寒山諸園，七段。',
    scope_note: '正文 7 段；文末「沈刻《隱秀軒集·文辰集·記二》止此」為維基文庫編者注，已移至 work.notes，不計入正文單元。',
  }, p));
}

// 9) 履園叢話（卷二十・園林）
{
  const p = parseLvyuanConghua();
  WORKS.push(finalizeWork({
    id: 'lvyuan-conghua', namespace: 'LYCH', title: '履園叢話（卷二十・園林）', author: '清·錢泳', author_name: '錢泳', times: '清',
    edition: '維基文庫本（僅〈叢話二十・園林〉一卷；頁面標記 Textquality 0%，rev 2536061）',
    genre: '筆記・園林',
    source_ids: ['ws-lvyuan-conghua'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'B',
    quality_flag: 'Textquality 0%',
    description: '清錢泳《履園叢話》卷二十〈園林〉：記京師、江寧、蘇州、常熟、揚州、松江、上海、太倉、杭州、嘉興、紹興等地園林園墅 56 處（含同名「南園」二處），末附〈造園〉總論一篇，共 57 條。',
    scope_note: '僅收卷二十〈園林〉一卷（57 條），非《履園叢話》全書；各條含非蘇州園林（京師、揚州、杭州等地），供比較參照，不可全部當作蘇州園林。',
    quality_note: '維基文庫頁面分類標 Category:0%（Textquality 0%，未經校對），錄文可能有訛字脫字；本庫照錄不改字，未與刻本對校，work 級標 verification: B（不視為已校勘底本），引用須注明。頁面未掛 Category:PD-old（僅 Category:清朝、Category:園林 等），原文 PD 性依作者錢泳（1759–1844）逝世年代判定。',
    notes: [
      '底本為維基文庫 2026-12-23 快照（rev 2536061）。維基標記轉寫：{{YL|…}} 保留年號文字；{{*|…}} 轉為「〔注：…〕」（各組末的「以上京師」「以上蘇州」等 10 條地域小注照錄為該條末段）；{{另|南|寧}} 轉為「南（一作「寧」）」並保留正文用字。',
      '卷末〈造園〉（LYCH-057）為通論性文字，非記某一園。',
      'Textquality 0%：本卷未經維基文庫校對，本庫未與刻本對校，條目引用時應注明「未校勘」。',
    ],
  }, p));
}

// 10) 浮生六記（卷二・卷四）
{
  const p = parseFushengLiuji();
  WORKS.push(finalizeWork({
    id: 'fusheng-liuji', namespace: 'FSLJ', title: '浮生六記（卷二・卷四）', author: '清·沈復', author_name: '沈復', times: '清',
    edition: '維基文庫本（卷二 rev 14197382、卷四 rev 2155592；頁面分類 Category:PD-old、Category:沈復）',
    genre: '自傳・記趣',
    source_ids: ['ws-fusheng-liuji'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '清沈復《浮生六記》卷二〈閑情記趣〉17 段、卷四〈浪遊記快〉42 段，共 59 段；原文照錄，按原頁空行分段，每段一條（原頁無小標題）。',
    scope_note: '僅收卷二、卷四（《浮生六記》現存四卷中的兩卷；卷一〈閨房記樂〉、卷三〈坎坷記愁〉未收；卷五、卷六為後人偽續，不收）。',
    quality_note: '維基文庫《浮生六記》卷二、卷四為現代標點整理本，頁面掛 Category:PD-old；本庫照錄不改字、不加標點。',
    notes: [
      '底本為維基文庫 2026-12-23 快照；原頁 <onlyinclude> 內無小標題，按空行分段（卷二 17 段、卷四 42 段），每段一條，heading 為空；段首全角空格已去除。',
      '卷二頁面標題作「卷二 閑情記趣」（頁內 header 作「閒情記趣」），本庫分卷名從頁面標題用字「閑」。',
      '卷二「蘇城有南園、北園」之「南園」為蘇城南園、卷四「南園老人」亦非太倉南園，均已在 garden-aliases.json 排除；卷四記獅子林、高義園（范文正公墓／天平山白雲精舍）等蘇州園林。',
    ],
  }, p));
}

// 11) 瓶史
{
  const p = parsePingshi();
  WORKS.push(finalizeWork({
    id: 'pingshi', namespace: 'PS', title: '瓶史', author: '明·袁宏道', author_name: '袁宏道', times: '明',
    edition: '維基文庫本（rev 1663283；頁面分類 Category:明朝、Category:袁宏道，未掛 PD-old）',
    genre: '瓶花譜錄・清玩',
    source_ids: ['ws-pingshi'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '明袁宏道《瓶史》：小序 1 篇 + 花目、品第、器具、擇水、宜稱、屏俗、花祟、洗沐、使令、好事、清賞、監戒 12 節，共 13 條。',
    scope_note: '全書（小序 + 12 節）；小序原頁無標題，本庫擬題「小序」（heading_source: editor）。',
    quality_note: '頁面未掛 Category:PD-old，僅 Category:明朝、Category:袁宏道（另有維護分類 Category:有跨維基鏈接需要清理）；原文 PD 性依作者袁宏道（1568–1610）逝世年代判定。',
    notes: [
      '底本為維基文庫 2026-12-23 快照（rev 1663283）；原頁第 1 行為 {{Header}} 模板（已去），第 2 行小序無標題，本庫擬題「小序」（heading_source: editor）。',
      '原文用字照錄未改（如「鐘於山水花竹」「遷徒無常」「餘於諸花」等，「餘」當作「余」、疑為維基文庫錄入訛字），本庫未校勘，引用須注明。',
    ],
  }, p));
}

// 12) 瓶花譜
{
  const p = parsePinghuapu();
  WORKS.push(finalizeWork({
    id: 'pinghuapu', namespace: 'PH', title: '瓶花譜', author: '明·張謙德', author_name: '張謙德', times: '明',
    edition: '維基文庫本（rev 2264132；頁面分類 Category:張謙德、Category:明朝，未掛 PD-old）',
    genre: '瓶花譜錄・清玩',
    source_ids: ['ws-pinghuapu'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '明張謙德《瓶花譜》：小引 + 品瓶、品花、折枝、插貯、滋養、事宜、花忌、護瓶 8 節，共 9 條。',
    scope_note: '全書（小引 + 8 節）。維基文庫本漏「品花」節標題（「品花」二字黏在品瓶節末句「…插供亦得。品花」末尾），本庫依文意析出「品花」一節（heading_source: editor）；品花節九品列表逐行成段並去「*」標記。',
    quality_note: '頁面未掛 Category:PD-old，僅 Category:張謙德、Category:明朝；原文 PD 性依作者張謙德（1577–1643）逝世年代判定。',
    notes: [
      '底本為維基文庫 2026-12-23 快照（rev 2264132）；原頁無空行、每行自成一段。',
      '品瓶節末行「…斫大枝梅花插供亦得。品花」中「品花」為下節標題（維基文庫本漏標題），本庫將此二字析出為節題「品花」（heading_source: editor），該行正文止於「…插供亦得。」。',
      '「《花經九命升降》…片楮矣今譜瓶花…」原文「矣今」之間無標點，照錄。',
      '原頁錄文有疑似訛字（如「可兔破裂之患」「侯既冷」），本庫未校勘、照錄不改字。',
    ],
  }, p));
}

// 13) 范村梅譜
{
  const p = parseFancunMeipu();
  WORKS.push(finalizeWork({
    id: 'fancun-meipu', namespace: 'FCMP', title: '范村梅譜', author: '宋·范成大', author_name: '范成大', times: '南宋',
    edition: '維基文庫本（rev 13501803；錄文據民國武進陶氏景宋刊左圭《百川學海》癸集；頁面 header 附《四庫全書總目》提要）',
    genre: '譜錄・花木',
    source_ids: ['ws-fancun-meipu'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '宋范成大記所居范村之梅：自序 1 篇 + 江梅、早梅、官城梅、消梅花、古梅、重葉梅、緑蕚梅、百葉緗梅、紅梅、鴛鴦梅、杏梅、蠟梅 12 品 + 後序 1 篇，共 14 條。',
    scope_note: '全書（自序 + 12 品 + 後序）。頁面 header 模板內的四庫全書提要文字不屬正文，已隨 header 丟棄，不入條目。',
    quality_note: '頁面未掛 Category:PD-old（僅 Category:南宋、Category:梅花、Category:草木禽魚），原文 PD 性依作者范成大（1126–1193）逝世年代判定。',
    notes: [
      '底本為維基文庫 2026-12-25 快照（rev 13501803）。原頁 <onlyinclude> 內空行分塊：首塊為自序（原頁無「自序」標題，本庫擬題，heading_source: editor），其後 12 塊各記一品（首句即品名，取首句品名為 heading，heading_source: editor），末為「===後序===」（heading_source: source）。',
      '{{ProperNoun|…}}、{{WavyBookMark|…}} 僅保留文字；{{另|脾|臘}} → 「脾（一作「臘」）」、{{另|蠟|臘}} → 「蠟（一作「臘」）」；-{…}- 語言轉換標記保留單字（如 -{余}- → 余）。',
    ],
  }, p));
}

// 14) 中吳紀聞
{
  const p = parseZhongwuJiwen();
  WORKS.push(finalizeWork({
    id: 'zhongwu-jiwen', namespace: 'ZWJW', title: '中吳紀聞', author: '宋·龔明之', author_name: '龔明之', times: '南宋',
    edition: '維基文庫本（自序頁 rev 1302129；卷一至卷六頁標記 Textquality 50%，rev 1267480 / 1267501 / 1267521 / 1267539 / 1267558 / 8737143）',
    genre: '筆記・吳中風土',
    source_ids: ['ws-zhongwu-jiwen'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    quality_flag: 'Textquality 50%',
    description: '宋龔明之記吳中故老嘉言懿行與風土人文：自序 1 篇 + 卷一至卷六 221 則（38 / 36 / 36 / 37 / 40 / 34），共 222 條。',
    scope_note: '全書：自序（取自 中吳紀聞/自序 頁，同頁「==目錄==」不取）+ 卷一至卷六全部條目（===篇名===）。卷六末〈翟超〉一條依原頁照收。',
    quality_note: '卷一至卷六各頁標 {{Textquality|50%}}（校對質量 50%），錄文可能有訛字；本庫未與刻本對校。頁面未掛 Category:PD-old（僅 Category:南宋、Category:龔明之 等），原文 PD 性依作者龔明之（1091?–1182）逝世年代判定（頁面分類有 Category:1182年 (提及)）。',
    notes: [
      '底本為維基文庫 2026-12-25 快照；卷頁 <onlyinclude> 內以 ==卷第一== … ==卷第六== 為卷題、===篇名=== 為則名，逐則一條（ZWJW-<卷 01..06>-<序號 001..>）；自序為 ZWJW-00-001。',
      '卷頁原題「卷第一」…「卷第六」，本庫 division 作「卷一」…「卷六」；目錄中的 校 / 檢索 等輔助頁未入庫。',
      '{{YL|…}} 保留年號文字；{{*|…}} → 「〔注：…〕」；縮進行（行首「:」）去冒號後仍作獨立段落（如卷一〈許洞〉、〈丁晉公〉）。',
    ],
  }, p));
}

// 15) 陶庵夢憶
{
  const p = parseTaoanMengyi();
  WORKS.push(finalizeWork({
    id: 'taoan-mengyi', namespace: 'TAMY', title: '陶庵夢憶', author: '明末清初·張岱', author_name: '張岱', times: '明末清初',
    edition: '維基文庫本（夢憶序 rev 1750089／陶庵夢憶序 rev 1750091／卷一至卷八 rev 2703861 等／補遺 rev 2703811／伍崇曜跋 rev 1316994；卷三〈湖心亭看雪〉取自 湖心亭看雪 頁 rev 14136662）',
    genre: '筆記・小品・園林遊記',
    source_ids: ['ws-taoan-mengyi'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    quality_flag: 'Textquality 50%（湖心亭看雪頁 75%）',
    description: '明末清初張岱《陶庵夢憶》：夢憶序、陶庵夢憶序 + 卷一至卷八 123 則 + 補遺 4 則 + 伍崇曜跋，共 130 條；多篇記蘇州園林（葑門荷宕、於園、梅花書屋、不二齋、范長白、天平山諸勝等）與江南風物。',
    scope_note: '全書：二序（取自 陶庵夢憶/夢憶序、陶庵夢憶/陶庵夢憶序 頁）+ 卷一至卷八 + 補遺（陶庵夢憶補）+ 伍崇曜跋（1852）。',
    quality_note: '各頁多標 {{Textquality|50%}}；卷三〈湖心亭看雪〉正文取自 湖心亭看雪 頁（Textquality 75%，與卷三正文同一篇而文字略異，本庫照錄該頁）。頁面分類含 Category:明末清初、Category:張岱、Category:陶庵夢憶（未掛 PD-old），原文 PD 性依作者張岱（1597–1689）逝世年代判定。',
    notes: [
      '底本為維基文庫 2026-12-25 快照。卷頁以 ==篇名== 分則，逐則一條：TAMY-00-001（夢憶序）、TAMY-00-002（陶庵夢憶序）、TAMY-01..08-<序號>（卷一至卷八）、TAMY-09-001..004（補遺：魯王、蘇州白兔、草妖、祁世培）、TAMY-10-001（伍崇曜跋）。',
      '卷三〈湖心亭看雪〉在卷頁中僅為 {{:湖心亭看雪}} 轉寫（無正文），本庫取嵌入頁 湖心亭看雪（taoan-mengyi-huxinting）的四段正文，條目 source_slug 記為 taoan-mengyi-huxinting；該頁「霧凇{{參|沆|現存各本均誤作「沅」…}}碭」照錄為「霧凇沆〔注：現存各本均誤作「沅」，據文意改〕碭」。',
      '「伍跋」頁僅為 {{:陶庵夢憶跋}} 轉寫，本庫取嵌入頁 陶庵夢憶跋（taoan-mengyi-ba-text，author=伍崇曜）為 TAMY-10-001，heading「伍崇曜跋」為本庫擬題（heading_source: editor），attribution 記伍崇曜。',
      '卷六 16 處 {{gap}} 為留空佔位（已去，不補字）；{{另2|蠅|常誤作「繩」}} → 「蠅（常誤作「繩」）」；{{校|乙|己}} → 「乙〔校：當作「己」〕」；{{YL|崇禎…卯|1639年}} 保留年號文字。',
    ],
  }, p));
}

// 16) 揚州畫舫錄
{
  const p = parseYangzhouHuafanglu();
  WORKS.push(finalizeWork({
    id: 'yangzhou-huafanglu', namespace: 'YZHF', title: '揚州畫舫錄', author: '清·李斗', author_name: '李斗', times: '清',
    edition: '維基文庫本（三序 rev 2330957 / 2330956 / 2330955；卷一至卷十八 rev 2330954 / 1376025 / 2607610 / … / 845340，逐頁見 pages）',
    genre: '筆記・園林風土',
    source_ids: ['ws-yangzhou-huafanglu'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '清李斗《揚州畫舫錄》：袁枚序、阮元序、自序 + 卷一至卷十八（草河錄、新城北錄、城北錄、城南錄、城西錄、小秦淮錄、虹橋錄、橋東錄、橋西錄、岡東錄、岡西錄、蜀岡錄、工段營造錄、舫匾錄），共 42 條；卷五附元明國朝雜劇傳奇目、卷十八附各門舫匾，為揚州園林（平山堂、蜀岡、虹橋、瘦西湖一帶）與造園工藝（工段營造錄）的第一手記載。所記為揚州園林與工藝，非蘇州，供比較參照，不計入 108 園覆蓋。',
    scope_note: '【對照口徑】非蘇州（揚州），供比較參照，不計入 108 園覆蓋（不參與 108 園字面提及與景點出處掃描）。全書 18 卷（含三序）：卷前總述與各節按原頁 ==卷名== / ===節名=== 分段，逐段一條。卷一至卷十八共 39 條 + 三序 3 條 = 42 條（卷五 7 條：總述 1 + 雜劇/傳奇六目；卷十八 16 條：總述 1 + 舫匾 15 節；其餘 16 卷各 1 條較長）。',
    quality_note: '頁面未掛 Textquality 模板（無校對等級標注），分類有 Category:清朝、Category:包含Unicode私有区字符的条目；本庫未與刻本對校。原文 PD 性依作者李斗（1750?–1817?）逝世年代判定。',
    notes: [
      '底本為維基文庫 2026-12-25 快照。卷頁 <onlyinclude> 內以 ==卷名== 為卷題（如「草河錄<sub>上</sub>」→「草河錄（上）」、「草河錄　{{*|下}}」→「草河錄（下）」、「元人傳奇二種{{*|（附一種）}}」→「元人傳奇二種（附一種）」），空行分段，逐段一條：YZHF-00-001..003（袁枚序、阮元序、自序）、YZHF-01..18-<序號>。',
      '{{PUA|X}} 私有區字符（卷頁共 28 處，見條目 pua_placeholders 的 U+XXXX 碼位記錄）：維基文庫頁面屬 Category:包含Unicode私有区字符的条目，該字符無法以 Unicode 還原，本庫以「〓」佔位並記碼位（如卷十一「合拍合{{{PUA|…}}個}」病句照 MediaWiki 渲染形記為「{〓|個}」）。',
      '{{*|…}} → 「〔注：…〕」（卷五 315 處多為劇目作者小注、卷十八 45 處為舫匾小注）；{{!|…}} → 保留首參數文字；{{YL|…}} 保留年號文字。',
    ],
  }, p));
}

// 17) 東京夢華錄
{
  const p = parseDongjingMenghualu();
  WORKS.push(finalizeWork({
    id: 'dongjing-menghualu', namespace: 'DJHL', title: '東京夢華錄', author: '宋·孟元老', author_name: '孟元老', times: '南宋',
    edition: '維基文庫本（自序頁 rev 2503718；卷一至卷十 rev 854041 / 1503040 / 2313204 / 1488155 / 1488156 / 854156 / 1488146 / 1741975 / 1488148 / 854174）',
    genre: '筆記・都城風土',
    source_ids: ['ws-dongjing-menghualu'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '宋孟元老追憶北宋汴京（開封）繁盛：自序 1 篇 + 卷一至卷十 86 節（東都外城、河道、大內、御街、州橋夜市、相國寺內萬姓交易、民俗、京瓦伎藝、娶婦、育子、冬至、除夕等），共 87 條。所記為北宋汴京（開封），非蘇州，供比較參照，不計入 108 園覆蓋。',
    scope_note: '【對照口徑】非蘇州（開封），供比較參照，不計入 108 園覆蓋（不參與 108 園字面提及與景點出處掃描）。全書：自序（取自 東京夢華錄/序 頁，同頁「==目錄==」不取）+ 卷一至卷十全部小節（==節名==）。',
    quality_note: '頁面未標 Textquality 模板；分類有 Category:南宋、Category:地理、Category:孟元老、Category:開封相關作品（未掛 PD-old），原文 PD 性依作者孟元老（約 1090?–1150?）生平判定。',
    notes: [
      '底本為維基文庫 2026-12-25 快照。卷頁 <onlyinclude> 內以 ==節名== 分節，逐節一條：DJHL-00-001（序）、DJHL-01..10-<序號>。卷五首節標題原頁含 BOM（「==﻿民俗==」），已去 BOM 作「民俗」。',
      '{{YL|…}} 保留年號文字；{{另|繡|棱}} → 「繡（一作「棱」）」；{{!|…}} 保留文字。',
    ],
  }, p));
}

// 18) 武林舊事
{
  const p = parseWulinJiushi();
  WORKS.push(finalizeWork({
    id: 'wulin-jiushi', namespace: 'WLJS', title: '武林舊事', author: '宋·周密', author_name: '周密', times: '宋末元初',
    edition: '維基文庫本（序 rev 867986；卷一至卷十 rev 2325629 / 2325630 / 2325628 / 2325631 / 1336122 / 2399668 / 2325633 / 2325634 / 8127642 / 2617374）',
    genre: '筆記・都城風土・宮廷儀注',
    source_ids: ['ws-wulin-jiushi'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '宋末元初周密追記南宋臨安（杭州）朝廷典禮、歲時風俗、湖山勝概：自序 1 篇 + 卷一（慶壽冊寶、四孟駕出、大禮、登門肆赦、恭謝、聖節）至卷十（官本雜劇段數、張約齋賞心樂事、約齋桂隱百課）共 102 條，合 103 條；卷五「湖山勝概」為杭州湖山寺觀園亭的逐處志（9 節），卷十保存宋代雜劇段數與張鎡四時賞心樂事。所記為南宋臨安（杭州），非蘇州，供比較參照，不計入 108 園覆蓋。',
    scope_note: '【對照口徑】非蘇州（臨安/杭州），供比較參照，不計入 108 園覆蓋（不參與 108 園字面提及與景點出處掃描）。全書：自序 + 卷一至卷十。歸併說明：卷一原頁將「大禮」「登門肆赦」「恭謝」「聖節」標為 ===（三級）但實際與「慶壽冊寶」「四孟駕出」同為篇題，本庫按篇題（平級）處理；卷四、卷六原頁全文 <pre>，以行首「○」切節（卷二、卷六、卷十的「○」若在行內（如「（宋刻…○…）」）不切）。',
    quality_note: '各頁未標 Textquality 模板；頁面分類僅有 Category:需要指定公元的紀年 等（未掛 PD-old），原文 PD 性依作者周密（1232–1298）逝世年代判定。卷內含大量「（宋刻…）」「○宋刻…」等版本校記，照錄不改。',
    notes: [
      '底本為維基文庫 2026-12-25 快照。ID：WLJS-00-001（序）、WLJS-01..10-<序號>；division_no 1..10 對應卷一次第（元為主卷）。卷一至卷三、卷七至卷十以 ==/===/==== 標題分節，卷二「:」清單行逐行成段；卷四、卷六以 <pre> 行首「○」切節；卷五「湖山勝概」用 h2（湖山勝概）→ h3（南山路等 6 路）→ h4（方家峪、小麥嶺、大麥嶺）層級，正文逐行成段（景點名一行、說明一行，原頁 ::{{-|…}} 去 :: 後為說明）；卷九、卷十為 <br> 逐行清單。',
      '卷五 {{-|…}}（Template:Small，310 處）保留文字；卷四、卷六、卷八、卷九、卷十 {{*|…}} → 「〔注：…〕」；{{YL|…}} 保留年號文字。',
      '卷四、卷六 <pre> 內的硬折行按「上一行 ≥28 字且不以句末標點結尾、下一行無空白」合併為一段（其餘逐行保留，如清單行）。',
    ],
  }, p));
}

// 19) 洛陽伽藍記
{
  const p = parseLuoyangQielanji();
  WORKS.push(finalizeWork({
    id: 'luoyang-qielanji', namespace: 'LYQL', title: '洛陽伽藍記', author: '北魏·楊衒之', author_name: '楊衒之', times: '北魏（東魏）',
    edition: '維基文庫本（序 rev 2526008；卷一至卷五 rev 2526397 / 2526083 / 1497103 / 1497532 / 2526404）',
    genre: '地志・寺廟記',
    source_ids: ['ws-luoyang-qielanji'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '北魏楊衒之記洛陽城伽藍寺院與都城形勝：序 1 篇 + 卷一城內 9 寺、卷二城東 9 寺、卷三城南 7 寺、卷四城西 9 寺、卷五城北（禪虛寺、凝雲寺、宋雲惠生使西域記、衒之按、京師總記）5 條，共 40 條。',
    scope_note: '全書五卷 + 序。卷五原頁以 {{quote|…}} 引錄《宋雲惠生使西域記》（51 段），本庫析為 LYQL-05-003（heading_source: editor）並保留其 51 段；其後「衒之按」與末段「京師東西二十里…」分列 LYQL-05-004（heading_source: source）、LYQL-05-005（heading 京師總記，heading_source: editor）。',
    quality_note: '各頁未標 Textquality 模板；頁面僅有 Category:…年 (提及) 等分類（未掛 PD-old），原文 PD 性依作者楊衒之（約 6 世紀，547 年後卒）生平判定。頁內 {{*|…}} 小注（多為考異）照錄為「〔注：…〕」。',
    notes: [
      '底本為維基文庫 2026-12-25 快照。卷一至卷四以原始行首粗體「\'\'\'寺名\'\'\'」切節（共 34 寺：9+9+7+9；行內粗體如「…有\'\'\'招福寺\'\'\'」不切）；行首粗體寺名保留在該節首段原文內（原文為「\'\'\'永寧寺\'\'\'，熙平元年…」，heading 取寺名）。',
      '{{YL|…}} 保留年號文字；{{*|…}} → 「〔注：…〕」；{{另|…}} → 「A（一作「B」）」；{{!|𥗇|〈石輦〉}} 保留首字𥗇；-{云}- 保留文字；[[w:…|…]] 取顯示文字。',
      '卷三、卷四的偈頌、條記與卷五《宋雲惠生使西域記》各段依原頁空行分為獨立段落（paragraphs）。',
    ],
  }, p));
}

// 20) 芥川龍之介《上海遊記》（青空文庫 51215）
{
  const p = parseShanghaiYuki();
  WORKS.push(finalizeWork({
    id: 'shanghai-yuki', namespace: 'SHYJ', title: '上海遊記', author: '芥川龍之介（1892–1927）', author_name: '芥川龍之介', times: '大正期（1921 年上海訪問；〈二十一 最後の一瞥〉冒頭に「中華民国十年」）',
    language: 'ja', script: 'Jpan', source_kind: 'global',
    edition: '青空文庫 作品カード 51215（ファイル 51215_ruby_56333.zip，2015-04-06 作成）；底本：講談社文芸文庫『上海游記・江南游記』2001（親本：岩波書店『芥川龍之介全集 第八巻』1996）',
    genre: '紀行・随筆',
    source_ids: ['aozora-51215'],
    copyright: 'public-domain',
    license: 'PD（作者 1927 年卒，保護期間満了）/ 青空文庫公開テキスト',
    verification: 'A',
    description: '芥川龍之介の上海紀行。全 21 節（一 海上 〜 二十一 最後の一瞥）を 1 節 1 條（SHYJ-01-001 〜 SHYJ-21-001）に収録。各節は段落ごとに paragraphs へ。',
    scope_note: '青空文庫 51215 の本文のみ（冒頭の記号説明・底本情報・入力校訂記録を除く）。外字 16 處のうち U+8EC3（軃）・U+5A54（婔）は注記のコードポイントから還原し、残り 14 處は「〓」占位（条目の gaiji_placeholders に原注の構字説明を記録）。',
    quality_note: '青空文庫 2015-04-06 作成ファイル（入力：門田裕志、校正：岡山勝美）。底本は講談社文芸文庫（新字新仮名）。ルビ・傍点・斜体・横組み・字下げの注記は除去し、本文文字のみを残した。',
    notes: [
      '底本為青空文庫 51215（CP932 → UTF-8、全文スナップショットは knowledge/sources/open/global/aozora-51215-shanghai-yuki.txt、sha256 は global/index.json）。',
      '青空文庫注記 ［＃…］ は除去（５字下げ・中見出し・傍点・斜体・横組み・ここから２字下げ）；ルビは 《…》 と ｜ を除去して親文字のみ残した。',
      '外字注記 ※［＃…］ 16 處：U+8EC3「身＋單」→ 軃（SHYJ-17-001 西廂記引詩「釵軃玉斜横」）、U+5A54「女＋非」→ 婔（SHYJ-21-001）の 2 處は注記のコードポイントで還原；残り 14 處は「〓」占位（第二十節見出し「二十　徐家〓」の「さんずい＋（匚＜隹）」を含む）。青空文庫の外字注記は JIS X 0213 面区点による説明で Unicode 私有区ではないため、pua_placeholders ではなく gaiji_placeholders に原注の構字説明（例「さんずい＋（匚＜隹）」「言＋墟のつくり」）を記録した。',
      '節内は 1 行 1 段落（會話文・俳句・歐文・罫「×」行もそれぞれ 1 段落）。原文の行頭全角空格は除去した。',
    ],
  }, p));
}

// 21) 岡倉覚三《The Book of Tea》（Project Gutenberg 769）
{
  const p = parseBookOfTea();
  WORKS.push(finalizeWork({
    id: 'book-of-tea', namespace: 'BOT', title: 'The Book of Tea', author: 'Kakuzo Okakura（岡倉覚三，1862–1913）', author_name: '岡倉覚三', times: '1906（New York: Fox, Duffield & Company）',
    language: 'en', script: 'Latn', source_kind: 'global',
    edition: 'Project Gutenberg eBook #769（Release 1997-01-01，updated 2016-01-17；原書 New York: Fox, Duffield & Company, 1906）',
    genre: 'essay（茶道・東洋美学）',
    source_ids: ['pg-769'],
    copyright: 'public-domain',
    license: 'PD（原書 1906 年出版；作者 1913 年卒）/ Project Gutenberg License（電子テキスト）',
    verification: 'A',
    description: '岡倉覚三（天心）の英文による茶の美学論。全 7 章（I The Cup of Humanity / II The Schools of Tea / III Taoism and Zennism / IV The Tea-Room / V Art Appreciation / VI Flowers / VII Tea-Masters）を 1 章 1 條（BOT-01-001 〜 BOT-07-001）に収録。',
    scope_note: 'Project Gutenberg #769 の *** START OF *** と *** END OF *** の間の本文のみ（PG ヘッダ・ライセンス・クレジット行を除く）。章題行は source、章内はハードラップを空白結合して段落化、インデントされた詩行は行単位で保持。',
    quality_note: 'PG 電子テキスト #769（Release 1997-01-01、updated 2016-01-17）。章内の小見出しは原書になく（章題のみ）、全 7 章。イタリック等の修飾は元テキストに含まれないプレーンテキスト。',
    notes: [
      '底本為 Project Gutenberg #769（snapshot は knowledge/sources/open/global/gutenberg-769-book-of-tea.txt、sha256 は global/index.json）。',
      '章題は原文の "I. The Cup of Humanity" 等からローマ数字を division（Chapter I…）に分離し、heading は章題のみ（末尾のピリオドは除去）。',
      'インデント（10 空格）の詩行は原行ごとに 1 段落とし、それ以外の折り返し行は空白結合して 1 段落とした。',
    ],
  }, p));
}

// 22) Robert Fortune《Three Years\u2019 Wanderings in the Northern Provinces of China》CHAP. XIII（Project Gutenberg 54720）
{
  const p = parseFortune();
  WORKS.push(finalizeWork({
    id: 'fortune-wanderings', namespace: 'FORT', title: "Three Years' Wanderings in the Northern Provinces of China — CHAP. XIII", author: 'Robert Fortune（1812–1880）', author_name: 'Robert Fortune', times: '1847（London: John Murray）',
    language: 'en', script: 'Latn', source_kind: 'global',
    edition: 'Project Gutenberg eBook #54720（Release 2017-05-14，updated 2024-10-23；原書 London: John Murray, 1847）選章 CHAP. XIII（Shanghae in 1844 / Soo-chow-foo）',
    genre: 'travelogue（植物採集紀行）',
    source_ids: ['pg-54720'],
    copyright: 'public-domain',
    license: 'PD（原書 1847 年出版；作者 1880 年卒）/ Project Gutenberg License（電子テキスト）',
    verification: 'A',
    description: "ロバート・フォーチュンの中国北部紀行（1847）のうち、CHAP. XIII「SHANGHAE IN 1844.—ITS GARDENS AND PLANTS … THE FAR-FAMED CITY OF SOO-CHOW-FOO VISITED」1 章のみを収録。章首提要（FORT-013-000）・本文（FORT-013-001）・脚注 [1]（FORT-013-002）の 3 條。上海の庭園・花木と蘇州（Soo-chow-foo）訪問の記述を含む。",
    scope_note: 'PG #54720 のうち CHAP. XIII のみ（CHAP. XIV 章頭及び他章は收録しない）。CHAP. XIII の章題行・章首全大文字提要・本文・脚注 [1] を保持。',
    quality_note: 'PG 電子テキスト #54720（Release 2017-05-14、updated 2024-10-23）。段落は空行区切り、章内ハードラップは空白結合。行内 _italic_ は下線記号を除去して語を残した。脚注 [1] は原文どおり章末に別條として收録。',
    notes: [
      '底本為 Project Gutenberg #54720（snapshot は knowledge/sources/open/global/gutenberg-54720-chap13.txt、sha256 は global/index.json）。',
      '本文中の脚注参照 [1] は原文どおり残し、脚注本文は FORT-013-002（heading「Note [1]」、heading_source: editor）。',
      'heading「CHAP. XIII. Shanghae in 1844」は章題行と提要冒頭の "SHANGHAE IN 1844" を本庫が結合したもの（heading_source: editor）。提要は原文の全大文字要約（"--" 区切り）を 1 段落としてそのまま収録。',
      '原文の _italic_ 表記は除去（例「_Tree Pæonies_」→「Tree Pæonies」、「4-1/2_d_」→「4-1/2d」）。æ 合字は原テキストのまま。',
    ],
  }, p));
}

// 23) Sir William Chambers《An Explanatory Discourse by Tan Chet-qua of Quang-chew-fu, Gent.》（Project Gutenberg 39803）
{
  const p = parseChambers();
  WORKS.push(finalizeWork({
    id: 'chambers-explanatory-discourse', namespace: 'CHAM', title: 'An Explanatory Discourse by Tan Chet-qua of Quang-chew-fu, Gent.', author: 'Sir William Chambers（1723–1796）', author_name: 'William Chambers', times: '1773（London: W. Griffin；A Dissertation on Oriental Gardening 第 2 版附録）',
    language: 'en', script: 'Latn', source_kind: 'global',
    edition: 'Project Gutenberg eBook #39803（2012-05-26；底本 Augustan Reprint Society 1978 影印本，原書 1773 London: W. Griffin）',
    genre: 'treatise（中国庭園論）',
    source_ids: ['pg-39803'],
    copyright: 'public-domain',
    license: 'PD（原書 1773 年出版；作者 1796 年卒）/ Project Gutenberg License（電子テキスト）',
    verification: 'A',
    description: 'チェンバーズが 1773 年の第 2 版に付した「中国庭園論」の続編。PREFACE（1 條）・Introduction（1 條）・Discourse, &c.（1 條）・Footnotes [20]–[32]（13 條）の 4 部 16 條。Discourse は唐・チェックワ（Tan Chet-qua）の口を借りて中国庭園の構成原理を説く。',
    scope_note: 'PG #39803 のうち 1773 年原文のみ（PREFACE. 〜 FOOTNOTES [32]）。1978 年 Richard Quaintance の導論・注釈・参考文献（PG テキスト前段）と PG ヘッダ・ライセンス・Transcriber 注記は收録しない。脚注 [20]–[32] は各注 1 條（[21] は乾隆帝御製詩の転写と TRANSLATION を同一條内に保持）。',
    quality_note: 'PG 電子テキスト #39803。イタリック _…_ は下線記号を除去、インド風のある詩行（4 空格インデント）は行単位で保持（Discourse 冒頭の 4 行、文中の 2 行句、脚注 [21] の御製詩 24 行）。イタリックが複数行に跨る詩行は行単位で _ を除去。章内のハードラップは空白結合。',
    notes: [
      '底本為 Project Gutenberg #39803（snapshot は knowledge/sources/open/global/gutenberg-39803-explanatory-discourse.txt、sha256 は global/index.json）。',
      'PREFACE は第二版序（1773）；Introduction は Chet-qua の人物紹介と Discourse の場面設定；Discourse 本文は `_&c._` を除いた "Discourse, &c." を heading とする。',
      '脚注は [20]–[32] の 13 條（heading「Footnote [20]」… は heading_source: editor）。[21] は本文 1 段落＋御製詩 24 行（3 組）＋TRANSLATION＋譯文 4 段落。',
      '文末の "FINIS." と脚注末尾の "...." は原文の結尾符として段落から除外した。',
    ],
  }, p));
}

// 24) Jean-Denis Attiret 北京書簡（Internet Archive OCR）
{
  const p = parseAttiret();
  WORKS.push(finalizeWork({
    id: 'attiret-lettres', namespace: 'ATTR', title: 'Lettres édifiantes et curieuses, XXVIIe Recueil — Lettre du Frère Attiret (Pékin, 1er novembre 1743)', author: 'Jean-Denis Attiret（1702–1768）', author_name: 'Jean-Denis Attiret', times: '1743-11-01（書簡）；刊本 Paris: Le Clerc, 1749',
    language: 'fr', script: 'Latn', source_kind: 'global',
    edition: 'Internet Archive 掃描本（Fisher - University of Toronto 藏本）OCR：Lettres édifiantes et curieuses, XXVIIe Recueil, Paris: Le Clerc, 1749（IA 元數據 date 著錄 1717 有誤，據卷內出版許可作 1749）',
    genre: 'letter（イエズス会士書簡）',
    source_ids: ['ia-lettresdifiant27pari'],
    copyright: 'public-domain',
    license: 'PD（1743 年書簡，1749 年刊本；作者 1768 年卒）',
    verification: 'B',
    quality_flag: 'OCR 未校勘',
    description: 'イエズス会士ジャン＝ドニ・アティレ神父が北京から本国へ送った 1743 年 11 月 1 日付書簡。乾隆帝の円明園（Yuen-ming-yuen）と歐洲風宮殿・水法・庭園の詳細な記述で知られる。OCR 全文を段落ごとに 1 條、全 60 條。',
    scope_note: 'IA OCR（lettresdifiant27pari_djvu.txt）のうち、A Pékin, le i. Novembre 1743 の行から署名 Jéfuite, の行までの本文のみ。書前他篇・次封 P. Margat 信は收録しない。頁眉（Lettres de quelques / Missionnaires de la C. de J.）・頁籤（Aij, A iij, XXVIL Rec. A 等）・僅標點行・catchword を除去し、行末連字 '-' は去連字直拼、多重空格と標點前空格を整理。OCR 誤読は改めていない。',
    quality_note: 'Internet Archive OCR（未校正）：長 s→f（eft=est, plaifir=plaisir, faifait）、Millionnaires=Missionnaires、ONSIEUR=Monsieur（装飾頭文字 M の脱落）、aâions=actions 等の誤読が多い。頁跨ぎの段落分割は「前行が . ! ? » " ] ) 等で終わり且つ次行が大文字起首」のときのみ行う推定（それ以外は續段として結合）。verification: B。',
    notes: [
      '底本為 Internet Archive OCR（識別子 lettresdifiant27pari；snapshot は knowledge/sources/open/global/internet-archive-lettres27-attiret-1743.txt、sha256 は global/index.json）。',
      '頁眉・頁籤・catchword の判定は正規表現による推定。頁眉は左頁 "… Lettres de quelques"、右頁 "… Missionnaires de la C. de J."（OCR 崩れ多く、Mijfiormaires 等多様な綴りを含む）を除去。',
      '本文は 1 段落 1 條（ATTR-001 〜 ATTR-060）。見出しは原書になく heading は null（kind: paragraph）。冒頭の日付行・「ONSIEUR,」（Monsieur の OCR）・結尾の署名「Vostre très-humble & très-obéissant serviteur Attiret, Jéfuite,」も原文どおり段落として収録。',
      'OCR の頁跨ぎ續段（例 "re-" + "çû" → "reçû"）は行末連字を除いて直拼した。',
      '頁脚注（* 印）は原書の頁底位置のまま本文中に挿入されている（ATTR-026「* Ce font les titres des femmes…」、ATTR-041「* Une Ouane vaut dix mille Taè\'Is…」）。ATTR-041 は脚注末尾に本文の續き（「logis, en un mot dans le total;…」）が接続している。',
    ],
  }, p));
}

// 25) Claude-Henri Watelet《Essai sur les jardins — LE JARDIN CHINOIS》（Internet Archive OCR）
{
  const p = parseWatelet();
  WORKS.push(finalizeWork({
    id: 'watelet-jardin-chinois', namespace: 'WATEL', title: 'Essai sur les jardins — LE JARDIN CHINOIS', author: 'Claude-Henri Watelet（1718–1786）', author_name: 'Claude-Henri Watelet', times: '1774（A Paris: Chez Prault, Saillant & Nyon, Pissot）',
    language: 'fr', script: 'Latn', source_kind: 'global',
    edition: 'Internet Archive 掃描本 OCR：Essai sur les jardins, A Paris: Chez Prault, Saillant & Nyon, Pissot, 1774；〈LE JARDIN CHINOIS〉一章',
    genre: 'essay（庭園論・中国趣味）',
    source_ids: ['ia-essaisurlesjardi00wate'],
    copyright: 'public-domain',
    license: 'PD（1774 年刊本；作者 1786 年卒）',
    verification: 'B',
    quality_flag: 'OCR 未校勘',
    description: 'ヴァトゥレ『庭園論』所収〈LE JARDIN CHINOIS〉。中国の文人庭園を幻想的に描く本篇（WATEL-01-001）・筆者についての註記（WATEL-02-001）・後続する図版への評語（WATEL-03-001）の 3 條。',
    scope_note: 'IA OCR（essaisurlesjardi00wate_djvu.txt）のうち「LE JARDIN CHINOIS.」の行から「LE JARDIN FRANÇOIS.」前までの一章。頁眉（DES JARDINS＋頁碼）・頁籤（i iij / I iv / W 等）・catchword（tertre）・卷末 OCR 亂碼行（nameMBaoaMH）を除去。原書の章題・段落構成に従い、本篇／作者註記／評語の 3 部に分けた（註記・評語の heading は heading_source: editor）。',
    quality_note: 'Internet Archive OCR（未校正）：bâtiffent=bâtissent、fage=sage、c\'eft=c\'est 等の長 s 問題、^/3/9/> 等の記號誤読が多い。頁跨ぎの分段は Attiret と同じ推定法。verification: B。',
    notes: [
      '底本為 Internet Archive OCR（識別子 essaisurlesjardi00wate；snapshot は knowledge/sources/open/global/internet-archive-watelet-jardin-chinois.txt、sha256 は global/index.json）。',
      '本篇冒頭「Que d\'autres bâtiffent des palais…」〜「…leurs atteintes.」は Sée-raa-Kouag なる中国の文人の作として訳出されたもの（原文「Cette pièce eft du célèbre Sée-raa-Kouag…」）。',
      'WATEL-02-001 は「Cette pièce eft du célèbre Sée -raaKouag…」の 1 段落、WATEL-03-001 は「On voit par les détails…」以降の 2 段落。',
    ],
  }, p));
}

// 26) Marie Luise Gothein《Geschichte der Gartenkunst》Bd. 2, Kap. XIV China und Japan（Internet Archive OCR）
{
  const p = parseGothein();
  WORKS.push(finalizeWork({
    id: 'gothein-gartenkunst', namespace: 'GOTH', title: 'Geschichte der Gartenkunst, Bd. 2 — XIV. Kapitel: China und Japan', author: 'Marie Luise Gothein（1863–1931）', author_name: 'Marie Luise Gothein', times: '1914（Jena: Eugen Diederichs）',
    language: 'de', script: 'Latn', source_kind: 'global',
    edition: 'Internet Archive 掃描本（Biblioteka Główna Politechniki Wrocławskiej 藏本）OCR：Geschichte der Gartenkunst, Bd. 2, Jena: Eugen Diederichs, 1914；第 14 章 China und Japan（S. 319–363）',
    genre: 'Gartenkunstgeschichte（二次文献・通史）',
    source_ids: ['ia-dbc.wroc.pl.008617'],
    copyright: 'public-domain',
    license: 'PD（1914 年刊本；作者 1931 年卒）',
    verification: 'B',
    quality_flag: 'OCR 未校勘',
    description: 'ゴータイン『庭園芸術史』第 2 巻第 14 章「China und Japan」全章。周辺の頁眉頁碼（S. 320–363）を單位とする 25 條（part: China / Japan）。19 世紀末〜20 世紀初の西洋式中國庭園論（圓明園、Hsi-ma-kuang、Tong-shui、Hearn の東京庭園描述など）を扱う。',
    scope_note: 'IA OCR（008617_djvu.txt）のうち「XIV. CHINA UND JAPAN」から次章「XV. …」前までの第 14 章。頁眉（N.NNN … 14. KAP.）・頁碼 319（第 13 章末頁の頁眉）は除去。段組み邊の圖注・寫真クレジット（Abb. … / Phot. / Ms. Brit. Museum 等）と非拉丁文字の OCR 亂碼は行・塊單位で除去。本文は行末連字 '-' 直拼、空行／句末標點で合段。heading は OCR 頁眉頁碼から推定した頁範圍（「S. 322」「S. 331–333」等、heading_source: editor）。',
    quality_note: 'Internet Archive OCR（未校正）：ß→B 或 daB、ä/ö/ü→á/ó/ô（Bibliothek 等）、長 s 誤読、頁跨ぎ・圖版周りの窄欄で行順や字形が崩れている箇所がある。図版周辺（S. 332–333 等）は OCR が斷片化し、一部文が欠落・混雜する。ページ範圍は頁眉の有無に基づく推定で、頁眉を失った頁の實際の頁割れとはずれる可能性がある。verification: B。',
    notes: [
      '底本為 Internet Archive OCR（識別子 dbc.wroc.pl.008617；snapshot は knowledge/sources/open/global/internet-archive-gothein-bd2-kap14.txt、sha256 は global/index.json）。',
      '章題「XIV. CHINA UND JAPAN」は heading ではなく章の範囲標示（entry の division は "XIV. China und Japan"）。本文中の「JAPAN」獨立行以降を part: Japan とした。',
      '頁眉の番號：322, 323, …, 331, 334, …, 342, 345, …, 362。間に頁眉なしの頁（332–333, 343–344 等）は前後の範囲に含めて heading に表記した（推定）。',
      '段落（paragraphs）は OCR の空行塊を基本に、句末標點で終わらない塊は次塊と結合したもの。OCR が段落境界を失った區間は 1 段落が長い。',
      '圖注（Abb. 550–579、Phot.、Ms. Brit. Museum、Aus Le Jardin Anglo-Chinois 等）は本文ではないため除去。本文中の "(Abb. 5xx)" 引用はそのまま保持。',
      '章末は "…verkümmern zu lassen." まで。',
    ],
  }, p));
}

// 27) 《遵生八牋》選卷（卷七、八、十四–十六）
{
  const p = parseZunshengBajian();
  WORKS.push(finalizeWork({
    id: 'zunsheng-bajian', namespace: 'ZSBJ', title: '遵生八牋（卷七、八、十四–十六）', author: '明·高濂', author_name: '高濂', times: '明',
    edition: '維基文庫本（卷07 rev 853245／卷08 rev 1504965／卷14 rev 2609569／卷15 rev 2491395／卷16 rev 853254）',
    genre: '養生・清賞生活美學',
    source_ids: ['ws-zunsheng-bajian'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'A',
    description: '明高濂《遵生八牋》選卷：卷七、卷八《起居安樂箋》上／下卷（恬逸自足條、居室安處條、晨昏怡養條、溪山逸遊條、三才避忌條、賓朋交接條等），卷十四–卷十六《燕閑清賞箋》上／中／下卷（論銅瓷窯器、論藏書碑帖、論玉器漆器、論畫硯墨紙筆、論文房器具、論香、論琴、養鶴、瓶花三說、四時花紀、花竹五譜），共 416 條（卷七 32、卷八 77、卷十四 30、卷十五 77、卷十六 200）；記明代文人書齋陳設、器物鑑賞、瓶花盆景與四時生活清賞。',
    scope_note: '僅收卷七、八、十四–十六 5 卷（維基文庫《遵生八牋》18 卷本之卷07、08、14、15、16；其餘 13 卷為清修妙論、四時調攝、延年卻病、飲饌服食、靈秘丹藥、塵外遐舉等養生醫藥內容，與園學無關，未入庫）。卷七、卷八為起居安樂箋上／下卷；卷十四–十六為燕閑清賞箋上／中／下卷。',
    quality_note: '5 卷頁面均未標 Textquality 模板（無校對等級標注）；卷08、卷15 分類有 Category:包含Unicode私有区字符的条目，卷16 分類有 Category:植物。頁面未掛 Category:PD-old（卷07、卷14 無分類），原文 PD 性依作者高濂（明萬曆間人，萬曆辛卯 1591 自序）逝世年代判定。原文照錄，本庫未與明萬曆刻本對校。',
    notes: [
      '底本為維基文庫 2026-12-26 快照（卷07 rev 853245、卷08 rev 1504965、卷14 rev 2609569、卷15 rev 2491395、卷16 rev 853254）。卷頁 <onlyinclude> 內以卷題行（如「起居安樂箋　　上卷」「==燕閑清賞箋　　上卷==」）起，逐條切分：ZSBJ-07/08/14/15/16-<序號>。',
      '卷七、卷十五原頁無 = 標題標記；依原頁獨立行小題逐條切分（ZSBJ_PLAIN_HEADINGS，照錄原頁行文字不改字，按原頁順序匹配）。卷八（=條=/==節=/===目=）、卷十四與卷十六（==篇==/===節===）以原頁標題為主，另以同一小題表補獨立行小題（卷八 3 條節級小題：高子怡養立成、高子游說、高子交友論；卷十四 7 條：敘古鑒賞、敘古寶玩諸品、論諸品窯器〔龍泉窯　章窯　古磁　吉州窯　建窯　均州窯　大食窯　玻璃窯〕、吳碑帖、晉碑帖、宋齊梁陳碑帖、魏齊周碑帖）。',
      '卷首引文（卷七「高子曰：吾生起居…」、卷十四「高子曰：心無馳獵之勞…」）原頁無標題，本庫擬題「卷首小引」（heading_source: editor，kind: volume-preface）；其餘 heading_source 為 source。',
      '層級：第 0 層為 part、第 1 層為 chapter（再深一層以「・」連接，如「牡丹花譜・古亳牡丹花品目」「蘭譜・種蘭奧訣」）；不足兩層時 part/chapter 為 null。卷十五「論畫／論硯／論墨／論紙／論筆／論文房器具／論香／論琴／養鶴要略」為第 0 層，「焚香七要」「香方」為第 1 層，其子目（香爐、香盒、香方等）為第 2 層；其餘論畫等子目直接為第 1 層。',
      '私有區字元共 12 處：{{PUA|…}} 模板 4 處（卷08 1、卷15 3），原頁原始私有區字元 8 處（卷07 1、卷16 7），均轉為佔位並記碼位——正文作「〓」，條目 pua_placeholders 記 U+XXXX（卷07 U+E7FD；卷08 U+E38F；卷15 U+E3F1、U+E00C、U+E38F；卷16 U+E5D8、U+E3B5、U+E697×5）。',
      '卷十六末尾 [[Category:植物]] 分類連結已隨 toPlain 剔除，不入正文。卷七「天道吉方 【 此法人多不知，故表出於此。】」等【…】夾注照錄原文。',
      '卷七、卷八、卷十四、卷十五、卷十六各卷原頁卷次與本庫 division（卷七／卷八／卷十四／卷十五／卷十六）一致；維基文庫全書共 18 卷，其餘 13 卷未收。',
    ],
  }, p));
}

// 28) 《吳門表隱》選卷（卷一–卷五）
{
  const p = parseWumenBiaoyin();
  WORKS.push(finalizeWork({
    id: 'wumen-biaoyin', namespace: 'WMBY', title: '吳門表隱（卷一–卷五）', author: '清·顧震濤', author_name: '顧震濤', times: '清',
    edition: '維基文庫本（單頁 20 卷本；頁面標記 Textquality 25%；rev 8745193；本庫試點取卷一至卷五）',
    genre: '蘇州掌故・方志',
    source_ids: ['ws-wumen-biaoyin'],
    copyright: 'public-domain',
    license: 'PD-old（原文，公有領域）/ CC BY-SA 4.0（維基文庫轉錄）',
    verification: 'B',
    quality_flag: 'Textquality 25%',
    description: '清顧震濤《吳門表隱》二十卷，雜記蘇州城坊、橋梁、祠廟、寺塔、園林第宅、古蹟、碑刻、人物、節孝等故實。本庫試點取卷一至卷五，共 452 條（卷一 95、卷二 92、卷三 115、卷四 80、卷五 70）；原頁以空行分隔的單行條目為單位，原頁無條目標題（heading: null，kind: paragraph）。',
    scope_note: '僅收卷一至卷五（試點抽取），卷六至卷二十（含 ===坊表===／===吳郡名賢補遺===／===附錄===／===人物=== 等）與卷首「吳門表隱詩」未入庫；全書為單頁 547,003 B、20 卷，本庫未全量收錄。',
    quality_note: '維基文庫頁面標註 Textquality 25%（Category:25%），未校勘轉錄，可能存在訛字、誤斷；按現行核驗口徑 verification: B（與《履園叢話》卷二十同級）。頁面未掛 Category:PD-old（分類含 Category:25%、Category:清朝、Category:顧震濤 等），原文 PD 性依作者顧震濤（清道光間人，書中記至道光二十一年）逝世年代判定。本庫未與清道光刻本對校。',
    notes: [
      '底本為維基文庫 2026-12-26 快照（單頁〈吳門表隱〉rev 8745193，pageid 106914，547,003 B；頁首為 {{Textquality|25%}}{{header|…}} 與「==吳門表隱詩==」題詠，本庫不取）。',
      '取卷一至卷五：原頁以「==卷一==」…「==卷五==」卷題分卷（至「==卷六==」前止），每卷由空行分隔的單行條目組成，逐條（每塊）生成 1 條：WMBY-01-001 … WMBY-05-070。',
      '原頁無條目標題，所有條目 heading / heading_source 為 null、kind: paragraph（與多語言 ATTR 等無標題段落一致）；正文照錄原文不改字、不加標點。',
      '模板：{{*|…}} → 〔注：…〕；{{YL|…}} → 年號文字；{{参|篱|推测的缺字}} → 篱〔注：推测的缺字〕（簡體「参」與繁體「參」同規則）；{{!|𨮁|金粵}} → 𨮁；-{云}- → 云；[[w:華佗|元化先生]] → 元化先生。',
      '卷一至卷五無私有區字元（PUA 0）；無 SKchar、無外字。',
      '原文缺字「□」17 處照錄（未補）；「虎邱」15 見照錄，未改作「虎丘」。',
      '原頁另有 3 處以花括號標記的生僻字描述（WMBY-04-019「吳{大弓}昧墓」「六直{大弓}陵山」2 處、WMBY-04-044「徐{處言}」1 處），係原頁編者所記字形部件、非模板殘留，本庫照錄未改（不視作解析殘留）。',
      '試點範圍說明：卷一至卷五覆蓋城坊、橋梁、寺塔、祠廟、園林第宅、古蹟、碑刻、節孝等；卷六至卷二十（含坊表、吳郡名賢補遺、附錄、人物等 4 個 === 標題及其餘卷）未入庫。',
    ],
  }, p));
}

// ───────────────────────── 汇总与写出 ─────────────────────────

const allEntries = WORKS.flatMap((w) => w.entries);
const byLanguage = {};
for (const w of WORKS) {
  const l = w.language || 'zh';
  const st = (byLanguage[l] ||= { works: 0, entries: 0, hanzi_count: 0, char_count: 0 });
  st.works += 1; st.entries += w.entry_count; st.hanzi_count += w.hanzi_count; st.char_count += w.char_count;
}
const doc = {
  schema_version: '2.1.0',
  generated_by: 'knowledge/kb/tools/parse-open.mjs',
  source_index: 'knowledge/sources/open/wikisource/index.json',
  skchar_map: 'knowledge/sources/open/wikisource/skchar-map.json',
  global_index: 'knowledge/sources/open/global/index.json',
  fetched: index.fetched,
  global_fetched: globalIndex.fetched,
  note: '开放典籍层：公有领域古籍全文（维基文库快照解析 21 部语言 zh；多语种开放文本 7 部 language ja/en/fr/de，快照在 knowledge/sources/open/global/）。每条 entry 为最小可引用单元；原文照录不改字（中文）／照录不清洗 OCR 错字（多语种）；〔注：…〕为维基文库脚注模板 {{*|…}} 的转写；〓 为无法还原的生僻字/外字占位。hanzi_count 只统计 CJK 汉字（拉丁文本为 0；日文本仅计汉字，假名不计），字数按语言分列见 by_language。',
  work_count: WORKS.length,
  entry_count: allEntries.length,
  hanzi_count: allEntries.reduce((s, e) => s + e.hanzi_count, 0),
  char_count: allEntries.reduce((s, e) => s + e.char_count, 0),
  by_language: byLanguage,
  works: WORKS,
};
writeJson(OUT_FILE, doc);

log(`✓ classics.json 写出：${rel(OUT_FILE)}`);
log(`  作品 ${doc.work_count} ｜ 条目 ${doc.entry_count} ｜ 纯汉字 ${doc.hanzi_count} ｜ 含标点/标记字元 ${doc.char_count}`);
log(`  按语言：${Object.entries(byLanguage).map(([l, st]) => `${l} ${st.works} 部/${st.entries} 条/${st.char_count} 字元`).join(' ｜ ')}`);
for (const w of WORKS) {
  const warn = w.parse_warnings.length ? `  ⚠ warnings ${w.parse_warnings.length}` : '';
  const sk = w.skchar ? ` ｜ SKchar ${w.skchar.occurrences}（本字 ${w.skchar.resolved} / 描述字代 ${w.skchar.substituted} / 占位 ${w.skchar.placeholder}）` : '';
  const lang = w.language && w.language !== 'zh' ? ` [${w.language}]` : '';
  log(`  ${w.namespace} ${w.id} 《${w.title}》${lang} 条目 ${w.entry_count} ｜ 汉字 ${w.hanzi_count} ｜ 字元 ${w.char_count}${sk}${warn}`);
  for (const wn of w.parse_warnings.slice(0, 6)) log(`      - ${wn}`);
}
