// knowledge/kb/tools/lib.mjs — 零依赖公共库（Node >= 18，ESM）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const KB_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KNOWLEDGE_DIR = path.resolve(KB_DIR, '..');
export const REPO_ROOT = path.resolve(KNOWLEDGE_DIR, '..');
export const SOURCES_DIR = path.join(KNOWLEDGE_DIR, 'sources');
export const CORPUS_DIR = path.join(KB_DIR, 'corpus');
export const INDEX_DIR = path.join(KB_DIR, 'index');
export const GENERATED_DIR = path.join(KB_DIR, 'generated');

export const KB_VERSION = '2.7.0-phase3';
export const SCHEMA_VERSION = '2.0.0';

// ───────────────────────── 基础 IO ─────────────────────────

export function readText(p) {
  return fs.readFileSync(p, 'utf8');
}

export function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

export function readJsonl(p) {
  return fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

export function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

export function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = sortKeys(v[k]);
    return out;
  }
  return v;
}

export function stableStringify(v, space) {
  return JSON.stringify(sortKeys(v), null, space);
}

export function writeJson(p, obj, space = 2) {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, stableStringify(obj, space) + '\n', 'utf8');
}

export function writeJsonl(p, records) {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, records.map((r) => JSON.stringify(sortKeys(r))).join('\n') + '\n', 'utf8');
}

export function sha256(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function sha256File(p) {
  return sha256(fs.readFileSync(p));
}

export function rel(p, base = REPO_ROOT) {
  return path.relative(base, p).split(path.sep).join('/');
}

export function walkFiles(dir, filter = () => true) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(full, filter));
    else if (filter(full)) out.push(full);
  }
  return out;
}

export function stripMarkdown(s) {
  return String(s ?? '')
    .replace(/`/g, '')
    .replace(/\*\*/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .trim();
}

export function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ───────────────────────── 文本统计 ─────────────────────────

// 含扩展 A/B–F 区（四库全书本《长物志》等含扩展 B 生僻字）
const CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u{20000}-\u{2ebef}]/gu;

export function countCjk(s) {
  const m = String(s ?? '').match(CJK_RE);
  return m ? m.length : 0;
}

export function charLen(s) {
  return Array.from(String(s ?? '')).length;
}

// ───────────────────────── 繁简/园名规范化 ─────────────────────────

// 仅覆盖园林名称中出现的繁简差异（不追求通用繁简转换）
const TRAD2SIMP = {
  園: '园', 網: '网', 莊: '庄', 藝: '艺', 滄: '沧', 環: '环', 殘: '残', 暢: '畅',
  樸: '朴', 鶴: '鹤', 聽: '听', 楓: '枫', 織: '织', 舊: '旧', 獅: '狮', 樓: '楼',
  橋: '桥', 門: '门', 臺: '台', 館: '馆', 軒: '轩', 閣: '阁', 鋪: '铺', 牆: '墙',
  欄: '栏', 嶼: '屿', 揚: '扬', 個: '个', 蘇: '苏', 幫: '帮', 傳: '传', 統: '统',
  築: '筑', 營: '营', 貝: '贝', 嶺: '岭', 南: '南',
  師: '师', 灣: '湾', 澤: '泽', 瀆: '渎', 涇: '泾', 吳: '吴', 縣: '县', 鄉: '乡',
};

export function tradToSimp(s) {
  return Array.from(String(s ?? '')).map((c) => TRAD2SIMP[c] ?? c).join('');
}

// ───────────────────────── 引文级繁简归一（全表，citation / 字面匹配用） ─────────────────────────
// data/trad2simp.tsv：单字 繁→简 映射（OpenCC TSCharacters 首候选，Apache-2.0；见文件头注释）。
// 注意：与上面的 `tradToSimp`（仅 ~38 个园名用字，供 108 园 token 归并，保持既有行为不变）是两套口径。

const TRAD2SIMP_TSV = path.join(KB_DIR, 'data', 'trad2simp.tsv');
let _fullT2S = null;

export function loadTrad2Simp() {
  if (_fullT2S) return _fullT2S;
  const map = new Map();
  if (fs.existsSync(TRAD2SIMP_TSV)) {
    for (const line of readText(TRAD2SIMP_TSV).split('\n')) {
      if (!line || line.startsWith('#')) continue;
      const [t, s] = line.split('\t');
      if (t && s) map.set(t, s);
    }
  }
  _fullT2S = map;
  return map;
}

export function toSimpFull(s) {
  const map = loadTrad2Simp();
  return Array.from(String(s ?? '')).map((c) => map.get(c) ?? c).join('');
}

// 仅保留 CJK 表意文字（含扩展 A/B–F、兼容区），去标点/空白/拉丁数字
export function normCjk(s) {
  return (toSimpFull(s).match(CJK_RE) || []).join('');
}

// 最长公共子串长度（按码点，DP；用于 adapted 判定与报告展示）
export function lcsLength(a, b) {
  const A = Array.from(String(a ?? ''));
  const B = Array.from(String(b ?? ''));
  if (!A.length || !B.length) return 0;
  let prev = new Array(B.length + 1).fill(0);
  let best = 0;
  for (let i = 1; i <= A.length; i++) {
    const cur = new Array(B.length + 1).fill(0);
    for (let j = 1; j <= B.length; j++) {
      if (A[i - 1] === B[j - 1]) {
        cur[j] = prev[j - 1] + 1;
        if (cur[j] > best) best = cur[j];
      }
    }
    prev = cur;
  }
  return best;
}

// 最长公共子串（返回字符串本身；空则 ''）
export function lcsString(a, b) {
  const A = Array.from(String(a ?? ''));
  const B = Array.from(String(b ?? ''));
  if (!A.length || !B.length) return '';
  let prev = new Array(B.length + 1).fill(0);
  let best = 0; let endA = -1;
  for (let i = 1; i <= A.length; i++) {
    const cur = new Array(B.length + 1).fill(0);
    for (let j = 1; j <= B.length; j++) {
      if (A[i - 1] === B[j - 1]) {
        cur[j] = prev[j - 1] + 1;
        if (cur[j] > best) { best = cur[j]; endA = i; }
      }
    }
    prev = cur;
  }
  return best ? A.slice(endA - best, endA).join('') : '';
}

// ───────────────────────── 字面提及扫描（正名/别名 → 语料条目） ─────────────────────────

const CJK_CHAR_RE = /^[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u{20000}-\u{2ebef}]$/u;

// 归一化并保留「归一化字符下标 → 原文 UTF-16 区间」映射，用于回取上下文
function normCjkWithMap(s) {
  const map = loadTrad2Simp();
  let norm = '';
  const span = [];
  let off = 0;
  for (const ch of String(s ?? '')) {
    const simp = map.get(ch) ?? ch;
    if (CJK_CHAR_RE.test(simp)) {
      norm += simp;
      span.push([off, off + ch.length]);
    }
    off += ch.length;
  }
  return { norm, span };
}

/**
 * 在若干文本记录中查找某个词（繁简归一、仅比 CJK）的字面出现。
 * records: [{ id, layer, tier, text }]
 * 返回：每命中一条记录一项（同一记录内多次出现只记首次），带 ±ctxRadius 原文上下文。
 */
export function scanLiteralTerm(records, term, { ctxRadius = 10 } = {}) {
  const normTerm = normCjk(term);
  if (normTerm.length < 2) return [];
  const hits = [];
  for (const r of records) {
    const text = String(r.text ?? '');
    if (!text) continue;
    const { norm, span } = normCjkWithMap(text);
    const idx = norm.indexOf(normTerm);
    if (idx < 0) continue;
    const startOrig = span[idx][0];
    const endOrig = span[idx + normTerm.length - 1][1];
    const ctx = text
      .slice(Math.max(0, startOrig - ctxRadius), Math.min(text.length, endOrig + ctxRadius))
      .replace(/\s+/g, ' ')
      .trim();
    hits.push({ id: r.id, layer: r.layer, tier: r.tier, ctx });
  }
  return hits;
}

/**
 * 108 园覆盖口径：非苏州对照作品（2026-12-25 用户接受）
 * 「揚州畫舫錄 / 武林舊事 / 東京夢華錄」為比較參照，不計入 108 園覆蓋。
 * 其全文仍入語料、檢索與目錄；但不參與 108 園字面提及（garden_mentions_literal → GARDEN_KB_LINKS）
 * 與景點出處（LANDMARK_KB_LINKS）掃描，避免同名景點/人物別號誤配及虛增 108 園關聯。
 */
export const GARDEN_SCAN_EXCLUDED_WORKS = new Set(['yangzhou-huafanglu', 'wulin-jiushi', 'dongjing-menghualu']);

/** 从语料构造字面提及扫描记录（build 与 audit 共用同一口径；对照作品不参与 108 园扫描） */
export function buildLiteralRecords({ paragraphs, figures, glossary, yuandaoSections, generalEntries, classicEntries }) {
  const records = [];
  const join = (...xs) => xs.filter(Boolean).join('｜');
  for (const p of paragraphs) {
    if (p.original_clean) records.push({ id: p.id, layer: 'YY', tier: 'original', text: p.original_clean });
    if (p.vernacular) records.push({ id: p.id, layer: 'YY', tier: 'editorial', text: p.vernacular });
  }
  for (const f of figures) {
    records.push({ id: f.id, layer: 'YYF', tier: 'editorial', text: join(f.full_title, f.original_caption, f.original_notes, f.description) });
  }
  for (const t of glossary) {
    records.push({ id: t.id, layer: 'YYG', tier: 'editorial', text: join(t.term, t.simplified, t.definition) });
  }
  for (const s of yuandaoSections) {
    records.push({
      id: s.id, layer: 'YD', tier: 'editorial',
      text: join(s.title, ...(s.title_variants || []), s.topic, ...(s.points || []).map((p) => p.text), s.notes),
    });
  }
  for (const e of generalEntries) {
    records.push({ id: e.id, layer: 'CNG', tier: 'editorial', text: join(e.title, e.statement, e.detail) });
  }
  for (const e of classicEntries) {
    if (GARDEN_SCAN_EXCLUDED_WORKS.has(e.work)) continue;
    records.push({ id: e.id, layer: e.namespace || 'GR', tier: 'original', text: (e.paragraphs || []).join('\n') });
  }
  return records;
}

/**
 * 字面提及索引：正名 + 别名（garden-aliases.json）在语料记录中的原文子串命中，
 * 按 mention_exclusions 排除误配；同一 entryId 只记一次（original 层优先于 editorial）。
 */
export function buildLiteralIndex({ records, gardens, aliasDoc, ctxRadius = 10 }) {
  const exclusions = (aliasDoc?.mention_exclusions || []).map((x, i) => ({ ...x, rule_index: i }));
  const aliasesAll = aliasDoc?.aliases || [];
  const recs = records.map((r) => ({ ...r, norm: normCjkWithMap(r.text).norm }));

  const scan = (gardenId, term) => {
    const normTerm = normCjk(term);
    const hitMap = new Map();
    const excMap = new Map();
    if (normTerm.length < 2) return { hits: [], excluded: [] };
    for (const r of recs) {
      const idx = r.norm.indexOf(normTerm);
      if (idx < 0) continue;
      const { span } = normCjkWithMap(r.text);
      const startOrig = span[idx][0];
      const endOrig = span[idx + normTerm.length - 1][1];
      const ctx = r.text.slice(Math.max(0, startOrig - ctxRadius), Math.min(r.text.length, endOrig + ctxRadius)).replace(/\s+/g, ' ').trim();
      const rule = exclusions.find((x) => x.garden_id === gardenId && (!x.term || x.term === term)
        && (!x.entryId || x.entryId === r.id)
        && (!x.ifContains || r.norm.includes(normCjk(x.ifContains))));
      if (rule) {
        const prev = excMap.get(r.id);
        if (!prev || (prev.tier === 'editorial' && r.tier === 'original')) {
          excMap.set(r.id, { entryId: r.id, layer: r.layer, tier: r.tier, ctx, reason: rule.reason, rule_index: rule.rule_index });
        }
        continue;
      }
      const prev = hitMap.get(r.id);
      if (!prev || (prev.tier === 'editorial' && r.tier === 'original')) {
        hitMap.set(r.id, { id: r.id, layer: r.layer, tier: r.tier, ctx });
      }
    }
    const byIdAsc = (a, b) => a.id.localeCompare(b.id);
    const byEntryAsc = (a, b) => a.entryId.localeCompare(b.entryId);
    return { hits: [...hitMap.values()].sort(byIdAsc), excluded: [...excMap.values()].sort(byEntryAsc) };
  };

  const tally = (hits, key) => hits.reduce((acc, h) => { acc[h[key]] = (acc[h[key]] || 0) + 1; return acc; }, {});
  const usage = exclusions.map(() => 0);
  const byGarden = {};
  const tot = { name: 0, alias: 0, excluded: 0, nameLayer: {}, nameTier: {}, aliasLayer: {}, aliasTier: {} };
  const addTally = (dst, src) => { for (const [k, v] of Object.entries(src)) dst[k] = (dst[k] || 0) + v; };

  for (const g of gardens) {
    const nameRes = scan(g.id, g.name);
    const aliasRes = aliasesAll.filter((a) => a.garden_id === g.id).map((a) => {
      const res = scan(g.id, a.alias);
      if (res.hits.length || res.excluded.length) {
        return {
          alias: a.alias, normalized: a.normalized, kind: a.kind,
          count: res.hits.length, by_layer: tally(res.hits, 'layer'), by_tier: tally(res.hits, 'tier'),
          hits: res.hits, excluded: res.excluded,
        };
      }
      return null;
    }).filter(Boolean);
    const excluded = [...nameRes.excluded, ...aliasRes.flatMap((a) => a.excluded)];
    for (const e of excluded) usage[e.rule_index] += 1;
    if (!nameRes.hits.length && !aliasRes.some((a) => a.count) && !excluded.length) continue;
    const aliasHits = aliasRes.reduce((s, a) => s + a.count, 0);
    byGarden[g.name] = {
      garden_id: g.id,
      name: { term: g.name, count: nameRes.hits.length, by_layer: tally(nameRes.hits, 'layer'), by_tier: tally(nameRes.hits, 'tier'), hits: nameRes.hits },
      aliases: aliasRes,
      excluded,
    };
    tot.name += nameRes.hits.length;
    tot.alias += aliasHits;
    tot.excluded += excluded.length;
    addTally(tot.nameLayer, tally(nameRes.hits, 'layer'));
    addTally(tot.nameTier, tally(nameRes.hits, 'tier'));
    for (const a of aliasRes) { addTally(tot.aliasLayer, a.by_layer); addTally(tot.aliasTier, a.by_tier); }
  }

  const withName = Object.values(byGarden).filter((x) => x.name.count > 0).length;
  const withAlias = Object.values(byGarden).filter((x) => x.aliases.some((a) => a.count > 0)).length;
  return {
    counts: {
      records_scanned: records.length,
      gardens_with_name_hits: withName,
      gardens_with_alias_hits: withAlias,
      gardens_with_any_hits: Object.values(byGarden).filter((x) => x.name.count > 0 || x.aliases.some((a) => a.count > 0)).length,
      name_hits: tot.name,
      alias_hits: tot.alias,
      excluded_hits: tot.excluded,
      name_hits_by_layer: tot.nameLayer,
      name_hits_by_tier: tot.nameTier,
      alias_hits_by_layer: tot.aliasLayer,
      alias_hits_by_tier: tot.aliasTier,
    },
    exclusion_usage: exclusions.map((x, i) => ({
      index: i, garden_id: x.garden_id, term: x.term || null, entryId: x.entryId || null,
      ifContains: x.ifContains || null, hits: usage[i], reason: x.reason,
    })),
    by_garden: byGarden,
  };
}

export function normalizeGardenToken(raw) {
  return stripMarkdown(String(raw ?? ''))
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[「」『』〈〉《》\s]/g, '')
    .trim();
}

// ───────────────────────── 《园冶》Markdown 解析 ─────────────────────────

const YY_ID_RE = /\*\*`(YY-\d{2}-\d{2})`\*\*/g;

export function splitH2Sections(md) {
  const lines = md.split('\n');
  const heads = [];
  lines.forEach((l, i) => {
    if (/^## /.test(l)) heads.push({ i, title: l.replace(/^## /, '').trim() });
  });
  const sections = {};
  heads.forEach((h, k) => {
    const end = k + 1 < heads.length ? heads[k + 1].i : lines.length;
    sections[h.title] = lines.slice(h.i + 1, end).join('\n');
  });
  return { lines, sections, heads };
}

function findSection(sections, prefix) {
  const key = Object.keys(sections).find((k) => k.startsWith(prefix));
  return key ? sections[key] : null;
}

/**
 * 解析单篇《园冶》Markdown。
 * 约定：`## 一、原文…` / `## 二、白話釋義` / `## 三、核心要點` / `## 四、與蘇州園林實例對應`
 */
export function parseYuanyeChapter(mdPath, chapterNo) {
  const md = readText(mdPath);
  const warnings = [];
  const titleFull = (md.match(/^# (.+)$/m) || [])[1]?.trim() ?? path.basename(mdPath, '.md');
  const volumeMatch = titleFull.match(/《園冶》(卷[一二三]|卷首|卷末)/);
  const volume = volumeMatch ? volumeMatch[1] : '';
  const title = titleFull.replace(/^《園冶》[^・]*・?/, '').trim();

  const { sections } = splitH2Sections(md);
  const rawOriginal = findSection(sections, '一、原文');
  const rawVern = findSection(sections, '二、白話');
  const rawPoints = findSection(sections, '三、核心');
  const rawExamples = findSection(sections, '四、');
  if (rawOriginal == null) warnings.push(`${path.basename(mdPath)}: 未找到「一、原文」节`);

  // ── 原文 + 校记 ──
  const paragraphs = [];
  const collationNotes = [];
  let subhead = null;
  let inCollation = false;
  for (const line of (rawOriginal || '').split('\n')) {
    const h3 = line.match(/^### (.+)$/);
    if (h3) {
      subhead = h3[1].trim();
      continue;
    }
    if (/^>\s*\*\*校記\*\*/.test(line)) {
      inCollation = true;
      continue;
    }
    if (inCollation) {
      const m = line.match(/^>\s*[-*]\s*(.+)$/);
      if (m) {
        const text = m[1].trim();
        const refs = [...text.matchAll(/`(YY-\d{2}-\d{2})`/g)].map((x) => x[1]);
        collationNotes.push({ refs, text });
      } else if (line.trim() && !/^>/.test(line)) {
        inCollation = false;
      }
      continue;
    }
    const p = line.match(/^\*\*`(YY-\d{2}-\d{2})`\*\*\s*(.+)$/);
    if (p) {
      const id = p[1];
      const original = p[2].trim();
      // 拆出编者按语（底本 P.xx 图内标注等），保留在 original 原文中，同时提供去按语的 original_clean
      const editorial = [];
      const clean = original.replace(/（底本[^（）]*）/g, (m0) => {
        editorial.push(m0.replace(/^（|）$/g, ''));
        return '';
      });
      const remaining = (clean.match(/（底本/g) || []).length;
      if (remaining > 0) warnings.push(`${id}: 存在未配对的「（底本」按语`);
      paragraphs.push({
        id,
        chapter_no: chapterNo,
        volume,
        subhead,
        original,
        original_clean: clean.trim(),
        editorial_notes: editorial,
      });
    }
  }

  // 校记挂载到具体段落（含范围引用）
  const collationByPara = {};
  for (const c of collationNotes) {
    const expanded = new Set();
    for (const r of c.refs) expanded.add(r);
    // 处理 `YY-00-11`–`YY-00-14` 这类区间写法
    const range = c.text.match(/`(YY-\d{2})-(\d{2})`\s*[–\-—~至]\s*`(YY-\d{2})-(\d{2})`/);
    if (range && range[1] === range[3]) {
      for (let n = Number(range[2]); n <= Number(range[4]); n++) {
        expanded.add(`${range[1]}-${String(n).padStart(2, '0')}`);
      }
    }
    c.refs = [...expanded];
    for (const id of expanded) {
      (collationByPara[id] ||= []).push(c.text);
    }
  }
  // 没有提段号的校记（如「序跋次序」）保持 refs: []
  for (const p of paragraphs) {
    p.collation = collationByPara[p.id] || [];
  }

  // ── 白话释义 ──
  const vernacular = {};
  const vernNonBullet = [];
  for (const line of (rawVern || '').split('\n')) {
    // 合并写法：`- **`YY-00-15`–`YY-00-17`**：…`（仅首段号带反引号）
    const g = line.match(/^- \*\*`(YY-\d{2}-\d{2})`\s*[–\-—~]\s*`?(YY-\d{2}-\d{2})`?\*\*[：:]\s*(.+)$/);
    if (g && g[1].slice(0, 5) === g[2].slice(0, 5)) {
      const pre = g[1].slice(0, 6);
      const a = Number(g[1].slice(6));
      const b = Number(g[2].slice(6));
      for (let n = a; n <= b; n++) {
        const id = `${pre}${String(n).padStart(2, '0')}`;
        vernacular[id] = { text: g[3].trim(), note: `合并释义 ${g[1]}–${g[2]}` };
      }
      continue;
    }
    const m = line.match(/^- \*\*`(YY-\d{2}-\d{2})`([^*]*)\*\*[：:]\s*(.+)$/);
    if (m) {
      const note = m[2].trim().replace(/^（|）$/g, '') || null;
      vernacular[m[1]] = { text: m[3].trim(), note };
    } else if (/^- /.test(line)) {
      vernNonBullet.push(line.slice(0, 60));
    }
  }
  const missingVern = paragraphs.filter((p) => !vernacular[p.id]).map((p) => p.id);
  if (missingVern.length) warnings.push(`${path.basename(mdPath)}: 缺白话释义的段落 ${missingVern.join(',')}`);
  if (vernNonBullet.length) warnings.push(`${path.basename(mdPath)}: 白话节存在非标准行 ${vernNonBullet.length} 条`);
  for (const p of paragraphs) {
    const v = vernacular[p.id];
    p.vernacular = v ? v.text : null;
    p.vernacular_subhead = v ? v.note : null;
  }

  // ── 核心要点（保留 Markdown 原文） ──
  const keyPointsMd = (rawPoints || '').replace(/\n---+\s*$/m, '').trim();
  const keyPoints = [];
  {
    let cur = null;
    for (const line of keyPointsMd.split('\n')) {
      if (/^- /.test(line)) {
        if (cur != null) keyPoints.push(cur.trim());
        cur = line.replace(/^- /, '');
      } else if (cur != null && line.trim()) {
        cur += '\n' + line;
      }
    }
    if (cur != null) keyPoints.push(cur.trim());
  }

  // ── 苏州实例对照表 ──
  const examples = [];
  for (const line of (rawExamples || '').split('\n')) {
    if (!line.startsWith('|')) continue;
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    if (cells.length < 4) continue;
    if (/^-+$/.test(cells[0].replace(/[:\s-]/g, '-'))) continue;
    if (cells[0] === '園冶原則／技法') continue;
    const refs = [...cells[1].matchAll(/`(YY-\d{2}-\d{2})`/g)].map((x) => x[1]);
    const gardenRaw = [...cells[2].matchAll(/\*\*([^*]+)\*\*/g)].map((x) => x[1]);
    examples.push({
      principle: cells[0],
      refs,
      examples: cells[2],
      analysis: cells.slice(3).join(' | '),
      garden_tokens: gardenRaw,
    });
  }

  // ── 页码 ──
  const pageMeta = (md.match(/\*\*底本頁碼\*\*[：:]\s*([^｜|\n]+)/) || [])[1]?.trim() || null;

  return {
    chapter: {
      chapter_no: chapterNo,
      volume,
      title,
      title_full: titleFull,
      pages: pageMeta,
      source_file: rel(mdPath),
      key_points_md: keyPointsMd,
      key_points: keyPoints,
      examples,
      collation_notes: collationNotes,
      warnings,
    },
    paragraphs,
  };
}

// ───────────────────────── 《园冶》目录辅助 ─────────────────────────

export const YUANYE_CHAPTER_FILES = [
  ['00-front-matter.md', 0],
  ['01-xingzaolun.md', 1],
  ['02-yuanshuo.md', 2],
  ['03-xiangdi.md', 3],
  ['04-liji.md', 4],
  ['05-wuyu.md', 5],
  ['06-zhuangzhe.md', 6],
  ['07-langan.md', 7],
  ['08-menchuang.md', 8],
  ['09-qiangyuan.md', 9],
  ['10-pudi.md', 10],
  ['11-duoshan.md', 11],
  ['12-xuanshi.md', 12],
  ['13-jiejing.md', 13],
  ['14-zishi.md', 14],
];

// ───────────────────────── 108 园注册表抽取 ─────────────────────────

export const GARDEN_DATA_FILES = [
  { file: 'src/data/gardensUnesco.ts', tier: 'unesco', batchHint: 1 },
  { file: 'src/data/gardensFlagshipClassic.ts', tier: 'flagship' },
  { file: 'src/data/gardensRegistryBatch12.ts', tier: 'registry' },
  { file: 'src/data/gardensRegistryBatch34.ts', tier: 'registry' },
];

export function extractRegistryGardens(repoRoot = REPO_ROOT) {
  const gardens = [];
  for (const spec of GARDEN_DATA_FILES) {
    const p = path.join(repoRoot, spec.file);
    if (!fs.existsSync(p)) continue;
    const lines = readText(p).split('\n');
    let cur = null;
    for (const line of lines) {
      const idM = line.match(/^    id: '([^']+)',\s*$/);
      if (idM) {
        if (cur) gardens.push(cur);
        cur = { id: idM[1], tier: spec.tier, source_file: spec.file };
        continue;
      }
      if (!cur) continue;
      const f = line.match(/^    (name|pinyin|batch|district|era|areaSqm|heritageLevel|foundedYear|scale|openStatus):\s*(.+?),?\s*$/);
      if (f) {
        let val = f[2].trim().replace(/,$/, '');
        if (/^'.*'$/.test(val)) val = val.slice(1, -1);
        else if (/^\d+$/.test(val)) val = Number(val);
        cur[f[1]] = val;
      }
      if (/^  \},?\s*$/.test(line)) {
        gardens.push(cur);
        cur = null;
      }
    }
    if (cur) gardens.push(cur);
  }
  return gardens;
}

// ───────────────────────── compendium 引文型字段抽取 ─────────────────────────

export const COMPENDIUM_ARRAY_LABELS = {
  ARCHITECTURE_TYPOLOGIES: '建筑形制',
  ROCKERY_PRINCIPLES: '叠山理水',
  SEASONAL_BOTANY: '四时花木',
  SCENERY_TECHNIQUES: '造景手法',
};
const COMPENDIUM_QUOTE_FIELDS = new Set(['classicalQuote', 'classicalPrinciple', 'literaryReference']);

/**
 * 从 src/data/compendium.ts 抽取 4 个数组的引文型字段（共 47 条）。
 * 返回 [{ array, array_label, ref, label, field, raw }]，按文件出现顺序。
 */
export function extractCompendiumQuotes(repoRoot = REPO_ROOT) {
  const p = path.join(repoRoot, 'src/data/compendium.ts');
  if (!fs.existsSync(p)) return [];
  const lines = readText(p).split('\n');
  const out = [];
  let arr = null;
  let id = null;
  let label = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m = l.match(/^export const (\w+):/);
    if (m) { arr = m[1]; id = null; label = null; }
    if (!COMPENDIUM_ARRAY_LABELS[arr]) continue;
    m = l.match(/^    id: '([^']+)',/);
    if (m) { id = m[1]; label = null; }
    m = l.match(/^    (name|title): '([^']+)',/);
    if (m && label === null) label = m[2];
    m = l.match(/^    (\w+):/);
    if (m && COMPENDIUM_QUOTE_FIELDS.has(m[1])) {
      let val = l.slice(l.indexOf(':') + 1).trim();
      if (!val) val = lines[++i].trim();
      while (!/^'.*',?$/.test(val)) val += '\n' + lines[++i].trim();
      if (val.startsWith("'")) val = val.slice(1);
      if (val.endsWith(',')) val = val.slice(0, -1);
      if (val.endsWith("'")) val = val.slice(0, -1);
      out.push({ array: arr, array_label: COMPENDIUM_ARRAY_LABELS[arr], ref: id, label, field: m[1], raw: val });
    }
  }
  return out;
}

// 引文正文（去掉外层「」与「——署名」）
export function quoteBodyOf(raw) {
  if (raw.startsWith('「')) {
    const j = raw.indexOf('」——');
    if (j > 0) return raw.slice(1, j);
    if (raw.endsWith('」')) return raw.slice(1, -1);
  }
  return raw;
}

export function quoteAttributionOf(raw) {
  const j = raw.indexOf('」——');
  if (raw.startsWith('「') && j > 0) return raw.slice(j + 3).trim();
  return null;
}

// ───────────────────────── reading-list 解析 ─────────────────────────

const RL_FIELD_MAP = {
  '作者': 'author',
  '编者': 'author',
  '编报 / 评估机构': 'author',
  '发布机构': 'author',
  '版本推荐': 'edition',
  '版本 / 藏地': 'edition',
  '成书 / 出版年': 'date',
  '出版年份': 'date',
  '创作年份': 'date',
  '发布年份': 'date',
  '发布 / 出版年份': 'date',
  '对苏式园林的价值': 'value',
  '适用模块': 'modules_raw',
  '版权状态': 'copyright_raw',
  '公开可得的全文或扫描来源': 'open_sources_raw',
};

export function parseReadingList(mdPath) {
  const md = readText(mdPath);
  const lines = md.split('\n');
  const entries = [];
  let section = null;
  let cur = null;
  let curField = null;

  const flush = () => {
    if (cur) entries.push(cur);
    cur = null;
  };

  for (const line of lines) {
    const h2 = line.match(/^## (.+)$/);
    if (h2) {
      flush();
      section = h2[1].trim();
      curField = null;
      continue;
    }
    const h3 = line.match(/^### (.+)$/);
    if (h3) {
      flush();
      const raw = h3[1].trim();
      const gradeM = raw.match(/`\[([SAB])\]`/);
      const title = raw.replace(/^\d+\.\s*/, '').replace(/\s*`\[[SAB]\]`\s*$/, '').trim();
      cur = { section, grade: gradeM ? gradeM[1] : null, title_raw: title, fields: {}, open_sources: [] };
      curField = null;
      continue;
    }
    if (!cur) continue;
    const field = line.match(/^- \*\*([^*]+)\*\*[：:]\s*(.*)$/);
    if (field) {
      const label = field[1].trim();
      const key = RL_FIELD_MAP[label] || label;
      cur.fields[key] = field[2].trim();
      curField = key;
      continue;
    }
    const sub = line.match(/^\s{2,}- (.+)$/);
    if (sub && curField) {
      if (curField === 'open_sources_raw') cur.open_sources.push(sub[1].trim());
      else cur.fields[curField] = (cur.fields[curField] || '') + ' ' + sub[1].trim();
      continue;
    }
    const cont = line.match(/^\s{2,}(\S.*)$/);
    if (cont && curField && curField !== 'open_sources_raw') {
      cur.fields[curField] = (cur.fields[curField] || '') + ' ' + cont[1].trim();
    }
  }
  flush();
  return entries;
}

// ───────────────────────── 分词（CJK/假名二元组 + 折叠拉丁词） ─────────────────────────
// 2026-12-25 多語言擴建：tokenize 由 cjk-bigram+ascii-word-v1 升為 cjk-bigram+kana-bigram+latin-word-v2。
// 拉丁文本先做 foldLatin（小寫 + 合字展開 + 去組合變音符），因此沈音符文本（français / Gartenkunst / Pékin）
// 可用無音符 ASCII 查詢命中；假名按二元組切分（單字成詞時保留單字），與漢字二元組規則一致。
const LATIN_SPECIAL = {
  'ß': 'ss', 'ẞ': 'ss', 'œ': 'oe', 'Œ': 'oe', 'æ': 'ae', 'Æ': 'ae',
  'ø': 'o', 'Ø': 'o', 'ł': 'l', 'Ł': 'l', 'đ': 'd', 'Đ': 'd',
  'þ': 'th', 'Þ': 'th', 'ð': 'd', 'Ð': 'd', 'ı': 'i', 'İ': 'i',
};

export function foldLatin(s) {
  return String(s ?? '')
    .replace(/[\u00c0-\u024f\u1e00-\u1eff]+/g, (run) => run.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
    .replace(/[ßẞœŒæÆøØłŁđĐþÞðÐıİ]/g, (c) => LATIN_SPECIAL[c] || c)
    .toLowerCase();
}

export function tokenize(text) {
  const tokens = [];
  const s = String(text ?? '').toLowerCase();
  const cjkRuns = s.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g) || [];
  for (const run of cjkRuns) {
    const chars = Array.from(run);
    if (chars.length === 1) tokens.push(chars[0]);
    for (let i = 0; i + 1 < chars.length; i++) tokens.push(chars[i] + chars[i + 1]);
  }
  const kanaRuns = s.match(/[\u3040-\u309f\u30a0-\u30ff]+/g) || [];
  for (const run of kanaRuns) {
    const chars = Array.from(run);
    if (chars.length === 1) tokens.push(chars[0]);
    for (let i = 0; i + 1 < chars.length; i++) tokens.push(chars[i] + chars[i + 1]);
  }
  const latin = foldLatin(s).match(/[a-z0-9][a-z0-9_-]{1,}/g) || [];
  for (const w of latin) tokens.push(w);
  return tokens;
}
