#!/usr/bin/env node
// knowledge/kb/tools/fetch-open.mjs — 抓取开放来源快照（维基文库 Wikisource 文本 + Wikidata 园林实体 + 对校快照 + 多语种开放文本）
// 用法：node knowledge/kb/tools/fetch-open.mjs [--only=wikisource|skchar|wikidata|collation|global] [--force]
//
// 说明：
//   - 本脚本是知识库唯一联网的抓取工具；build/audit 均离线读取本脚本产出的快照与索引。
//   - 所有页面均逐页记录 revid / timestamp / sha1 / 本地 sha256 / 页面 URL，便于复核与追溯。
//   - 维基文库对匿名 API 调用限流严格（短间隔会返回纯文本 "You are making too many requests to the API."），
//     因此按批（默认 6 页/请求）抓取并保持 ≥6s 间隔，失败时指数退避重试。
//   - 只抓取公有领域古籍（PD-old）的转录文本；维基文库转录部分以 CC BY-SA 4.0 授权，古籍原文本身属公有领域。
//   - 对校快照（--only=collation）与已入库语料快照分开存放于 knowledge/sources/open/collation/：
//     用 action=parse（oldid 固定修订版）取渲染后的纯文本，供 knowledge/kb/tools/collate-open.mjs 离线对校；
//     不进入 wikisource/index.json（那里是已入库 21 部作品的 111 页 wikitext 快照）。

import fs from 'node:fs';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import {
  SOURCES_DIR, rel, readText, readJson, writeJson, sha256, ensureDir,
} from './lib.mjs';

const UA = 'SuzhouGardensKB/2.4 (research; local)';
const OPEN_DIR = path.join(SOURCES_DIR, 'open');
const WS_DIR = path.join(OPEN_DIR, 'wikisource');
const WS_INDEX = path.join(WS_DIR, 'index.json');
const WD_FILE = path.join(OPEN_DIR, 'wikidata-gardens.json');
const FETCH_DATE = '2026-12-26';

// ───────────────────────── 抓取清单 ─────────────────────────

/** 维基文库页面清单（title 为 zh.wikisource.org 上的精确页面标题） */
export const WIKISOURCE_PAGES = [
  // 《長物志》十二卷（明·文震亨；四庫全書本）
  ...Array.from({ length: 12 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0');
    return { slug: `changwuzhi-${n}`, work: 'changwuzhi', volume: i + 1, title: `長物志 (四庫全書本)/卷${n}` };
  }),
  // 《閑情偶寄》居室部（清·李漁）
  { slug: 'xianqingouji-js-01', work: 'xianqingouji', part: '居室部', order: 1, title: '閑情偶寄/居室部/房舍第一' },
  { slug: 'xianqingouji-js-02', work: 'xianqingouji', part: '居室部', order: 2, title: '閑情偶寄/居室部/窗欄第二' },
  { slug: 'xianqingouji-js-03', work: 'xianqingouji', part: '居室部', order: 3, title: '閑情偶寄/居室部/墻壁第三' },
  { slug: 'xianqingouji-js-04', work: 'xianqingouji', part: '居室部', order: 4, title: '閑情偶寄/居室部/聯匾第四' },
  { slug: 'xianqingouji-js-05', work: 'xianqingouji', part: '居室部', order: 5, title: '閑情偶寄/居室部/山石第五' },
  // 《閑情偶寄》種植部
  { slug: 'xianqingouji-zz-01', work: 'xianqingouji', part: '種植部', order: 6, title: '閑情偶寄/種植部/木本第一' },
  { slug: 'xianqingouji-zz-02', work: 'xianqingouji', part: '種植部', order: 7, title: '閑情偶寄/種植部/藤本第二' },
  { slug: 'xianqingouji-zz-03', work: 'xianqingouji', part: '種植部', order: 8, title: '閑情偶寄/種植部/草本第三' },
  { slug: 'xianqingouji-zz-04', work: 'xianqingouji', part: '種植部', order: 9, title: '閑情偶寄/種植部/眾卉第四' },
  { slug: 'xianqingouji-zz-05', work: 'xianqingouji', part: '種植部', order: 10, title: '閑情偶寄/種植部/竹木第五' },
  // 《洛陽名園記》（宋·李格非）—— 正文与序分属两页
  { slug: 'luoyang-mingyuanji', work: 'luoyang-mingyuanji', title: '洛陽名園記' },
  { slug: 'luoyang-mingyuanji-xu', work: 'luoyang-mingyuanji', title: '洛陽名園記序' },
  // 《吳興園林記》（宋·周密）
  { slug: 'wuxing-yuanlinji', work: 'wuxing-yuanlinji', title: '吳興園林記' },
  // 《滄浪亭記》两篇（蘇舜欽 / 歸有光）—— 同名，须用消歧义标题
  { slug: 'canglangting-su', work: 'canglangting-su', title: '滄浪亭記 (蘇舜欽)' },
  { slug: 'canglangting-gui', work: 'canglangting-gui', title: '滄浪亭記 (歸有光)' },
  // 《梅花墅記》（明·鍾惺）
  { slug: 'meihuasuo', work: 'meihuasuo', title: '梅花墅記' },
  // 《雲林石譜》（宋·杜綰）
  { slug: 'yunlinshipu', work: 'yunlinshipu', title: '雲林石譜' },
  // 《履園叢話》卷二十〈園林〉（清·錢泳）—— 二批首批（2026-12-23 增補），按 == 小標題 == 分條
  { slug: 'lvyuan-conghua-20', work: 'lvyuan-conghua', volume: 20, title: '履園叢話/20' },
  // 《浮生六記》卷二〈閑情記趣〉、卷四〈浪遊記快〉（清·沈復）—— 按段分條
  { slug: 'fusheng-liuji-02', work: 'fusheng-liuji', part: '卷二 閑情記趣', order: 2, title: '浮生六記/卷二 閑情記趣' },
  { slug: 'fusheng-liuji-04', work: 'fusheng-liuji', part: '卷四 浪遊記快', order: 4, title: '浮生六記/卷四 浪遊記快' },
  // 《瓶史》（明·袁宏道）—— 按 ==== 小題 ==== 分條
  { slug: 'pingshi', work: 'pingshi', title: '瓶史' },
  // 《瓶花譜》（明·張謙德）—— 按 ==== 小題 ==== 分條
  { slug: 'pinghuapu', work: 'pinghuapu', title: '瓶花譜' },
  // ── 三批（2026-12-25 增補）──
  // 《范村梅譜》（宋·范成大）—— 單頁全本
  { slug: 'fancun-meipu', work: 'fancun-meipu', title: '范村梅譜' },
  // 《中吳紀聞》（宋·龔明之）—— 序在索引頁，正文六卷
  { slug: 'zhongwu-jiwen-00', work: 'zhongwu-jiwen', part: '自序', order: 0, title: '中吳紀聞' },
  ...Array.from({ length: 6 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0');
    return { slug: `zhongwu-jiwen-${n}`, work: 'zhongwu-jiwen', volume: i + 1, title: `中吳紀聞/卷${n}` };
  }),
  // 《陶庵夢憶》（明·張岱）—— 兩序、八卷、補遺、伍跋
  { slug: 'taoan-mengyi-xu1', work: 'taoan-mengyi', part: '夢憶序', order: 0, title: '陶庵夢憶/夢憶序' },
  { slug: 'taoan-mengyi-xu2', work: 'taoan-mengyi', part: '陶庵夢憶序', order: 0, title: '陶庵夢憶/陶庵夢憶序' },
  ...Array.from({ length: 8 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0');
    return { slug: `taoan-mengyi-${n}`, work: 'taoan-mengyi', volume: i + 1, title: `陶庵夢憶/卷${n}` };
  }),
  { slug: 'taoan-mengyi-bu', work: 'taoan-mengyi', part: '陶庵夢憶補', order: 9, title: '陶庵夢憶/陶庵夢憶補' },
  { slug: 'taoan-mengyi-ba', work: 'taoan-mengyi', part: '伍跋', order: 10, title: '陶庵夢憶/伍跋' },
  // 卷三〈湖心亭看雪〉與〈伍跋〉在維基文庫以 {{:頁面}} 嵌入，須單獨抓取被嵌入頁
  { slug: 'taoan-mengyi-huxinting', work: 'taoan-mengyi', volume: 3, embedded_in: 'taoan-mengyi-03', title: '湖心亭看雪' },
  { slug: 'taoan-mengyi-ba-text', work: 'taoan-mengyi', part: '伍跋', order: 10, embedded_in: 'taoan-mengyi-ba', title: '陶庵夢憶跋' },
  // 《揚州畫舫錄》（清·李斗）—— 三序、十八卷
  { slug: 'yangzhou-huafanglu-xu-yuanmei', work: 'yangzhou-huafanglu', part: '袁枚序', order: 0, title: '揚州畫舫錄/袁枚序' },
  { slug: 'yangzhou-huafanglu-xu-ruanyuan', work: 'yangzhou-huafanglu', part: '阮元序', order: 0, title: '揚州畫舫錄/阮元序' },
  { slug: 'yangzhou-huafanglu-xu-zixu', work: 'yangzhou-huafanglu', part: '自序', order: 0, title: '揚州畫舫錄/自序' },
  ...Array.from({ length: 18 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0');
    return { slug: `yangzhou-huafanglu-${n}`, work: 'yangzhou-huafanglu', volume: i + 1, title: `揚州畫舫錄/${n}` };
  }),
  // 《東京夢華錄》（宋·孟元老）—— 序在索引頁，正文十卷
  { slug: 'dongjing-menghualu-00', work: 'dongjing-menghualu', part: '序', order: 0, title: '東京夢華錄' },
  ...Array.from({ length: 10 }, (_, i) => {
    const cn = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'][i];
    return { slug: `dongjing-menghualu-${String(i + 1).padStart(2, '0')}`, work: 'dongjing-menghualu', volume: i + 1, title: `東京夢華錄/卷${cn}` };
  }),
  // 《武林舊事》（宋·周密）—— 序、十卷
  { slug: 'wulin-jiushi-00', work: 'wulin-jiushi', part: '序', order: 0, title: '武林舊事/序' },
  ...Array.from({ length: 10 }, (_, i) => {
    const cn = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'][i];
    return { slug: `wulin-jiushi-${String(i + 1).padStart(2, '0')}`, work: 'wulin-jiushi', volume: i + 1, title: `武林舊事/卷${cn}` };
  }),
  // 《洛陽伽藍記》（北魏·楊衒之）—— 序、五卷
  { slug: 'luoyang-qielanji-00', work: 'luoyang-qielanji', part: '序', order: 0, title: '洛陽伽藍記/序' },
  ...Array.from({ length: 5 }, (_, i) => {
    const cn = ['一', '二', '三', '四', '五'][i];
    return { slug: `luoyang-qielanji-${String(i + 1).padStart(2, '0')}`, work: 'luoyang-qielanji', volume: i + 1, title: `洛陽伽藍記/卷${cn}` };
  }),
  // ── 四批（2026-12-26 增補）──
  // 《遵生八牋》選卷（明·高濂）—— 卷七、八（起居安樂箋 上/下卷）、卷十四–十六（燕閑清賞箋 上/中/下卷）
  ...[7, 8, 14, 15, 16].map((v) => {
    const n = String(v).padStart(2, '0');
    return { slug: `zunsheng-bajian-${n}`, work: 'zunsheng-bajian', volume: v, title: `遵生八牋/卷${n}` };
  }),
  // ── 五批（2026-12-26 續補）──
  // 《吳門表隱》（清·顧震濤）—— 單頁 20 卷本；試點入卷一至卷五（1 頁）
  { slug: 'wumen-biaoyin', work: 'wumen-biaoyin', title: '吳門表隱' },
];

/** Wikidata 园林实体（九园 QID；名称以抓取回的 zh 标签为准，与 108 园注册表对账） */
export const WIKIDATA_GARDENS = [
  { qid: 'Q1076650', expected: '拙政园' },
  { qid: 'Q6553852', expected: '留园' },
  { qid: 'Q1193715', expected: '网师园' },
  { qid: 'Q6925405', expected: '环秀山庄' },
  { qid: 'Q5600169', expected: '沧浪亭' },
  { qid: 'Q6555424', expected: '狮子林' },
  { qid: 'Q5522381', expected: '艺圃' },
  { qid: 'Q3372384', expected: '耦园' },
  { qid: 'Q2459376', expected: '退思园' },
];

/** 对校快照页面清单（OR-003/OR-004/OR-005；四庫全書本 / 震川先生集卷十五） */
export const COLLATION_PAGES = [
  { slug: 'collation-yunlinshipu-siku-01', or_id: 'OR-003', group: 'yunlinshipu-siku', volume: '卷上', title: '雲林石譜 (四庫全書本)/卷上' },
  { slug: 'collation-yunlinshipu-siku-02', or_id: 'OR-003', group: 'yunlinshipu-siku', volume: '卷中', title: '雲林石譜 (四庫全書本)/卷中' },
  { slug: 'collation-yunlinshipu-siku-03', or_id: 'OR-003', group: 'yunlinshipu-siku', volume: '卷下', title: '雲林石譜 (四庫全書本)/卷下' },
  { slug: 'collation-luoyang-mingyuanji-siku', or_id: 'OR-004', group: 'luoyang-mingyuanji-siku', title: '洛陽名園記 (四庫全書本)' },
  { slug: 'collation-zhenchuan-15', or_id: 'OR-005', group: 'zhenchuan-15', title: '震川先生集/卷十五' },
];

const COLLATION_DIR = path.join(OPEN_DIR, 'collation');
const COLLATION_INDEX = path.join(COLLATION_DIR, 'index.json');
const COLLATION_DATE = '2026-12-25';

// ───────────────────────── 工具 ─────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url, { retries = 5, label = '' } = {}) {
  let wait = 8000;
  for (let i = 0; i < retries; i++) {
    let text = '';
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      text = await r.text();
      const j = JSON.parse(text);
      if (j && j.error) {
        // API 层错误（如 badtitle）不重试，直接抛出
        throw Object.assign(new Error(`API error (${j.error.code}): ${j.error.info}`), { fatal: true });
      }
      return j;
    } catch (e) {
      if (e.fatal) throw e;
      const snippet = String(text || e.message || '').replace(/\s+/g, ' ').slice(0, 100);
      console.error(`  ⚠ ${label} 第 ${i + 1} 次失败：${snippet}`);
      if (i === retries - 1) throw new Error(`${label} 重试 ${retries} 次仍失败：${snippet}`);
      await sleep(wait);
      wait = Math.min(wait * 2, 60000);
    }
  }
}

function pageUrl(title) {
  return `https://zh.wikisource.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

// ───────────────────────── Wikisource ─────────────────────────

async function fetchWikisource({ force = false, batchSize = 6, gapMs = 6500 } = {}) {
  ensureDir(WS_DIR);
  let index = { schema_version: '2.0.0', fetched: FETCH_DATE, source: 'zh.wikisource.org', pages: [] };
  if (fs.existsSync(WS_INDEX) && !force) {
    index = readJson(WS_INDEX);
  }
  const known = new Map((index.pages || []).map((p) => [p.slug, p]));
  const todo = WIKISOURCE_PAGES.filter((p) => {
    const k = known.get(p.slug);
    return force || !k || !fs.existsSync(path.join(WS_DIR, `${p.slug}.wikitext`));
  });
  console.log(`Wikisource：共 ${WIKISOURCE_PAGES.length} 页，已有 ${WIKISOURCE_PAGES.length - todo.length} 页，待抓 ${todo.length} 页`);

  for (let i = 0; i < todo.length; i += batchSize) {
    const batch = todo.slice(i, i + batchSize);
    const url = new URL('https://zh.wikisource.org/w/api.php');
    const params = {
      action: 'query',
      titles: batch.map((b) => b.title).join('|'),
      prop: 'revisions|categories|info',
      rvprop: 'content|ids|timestamp|sha1|size',
      rvslots: 'main',
      cllimit: 'max',
      inprop: 'url',
      redirects: '1',
      formatversion: '2',
      format: 'json',
    };
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    console.log(`  批次 ${Math.floor(i / batchSize) + 1}：${batch.map((b) => b.title).join(' / ')}`);
    const j = await fetchJson(url, { label: 'wikisource' });
    const pages = j.query?.pages || [];
    const byTitle = new Map();
    for (const p of pages) {
      if (p.missing) { console.error(`  ✗ 页面不存在：${p.title}`); continue; }
      byTitle.set(p.title, p);
    }
    // 处理重定向映射：normalized / redirects
    const remap = new Map();
    for (const n of j.query?.normalized || []) remap.set(n.from, n.to);
    for (const r of j.query?.redirects || []) remap.set(r.from, r.to);

    for (const spec of batch) {
      let t = spec.title;
      for (let hop = 0; hop < 3 && remap.has(t); hop++) t = remap.get(t);
      const p = byTitle.get(t) || byTitle.get(spec.title);
      if (!p) { console.error(`  ✗ 批次响应中找不到：${spec.title}`); continue; }
      const rev = p.revisions?.[0];
      if (!rev) { console.error(`  ✗ 无修订记录：${spec.title}`); continue; }
      const content = rev.slots?.main?.content ?? '';
      const file = path.join(WS_DIR, `${spec.slug}.wikitext`);
      fs.writeFileSync(file, content, 'utf8');
      const entry = {
        slug: spec.slug,
        work: spec.work,
        ...(spec.volume ? { volume: spec.volume } : {}),
        ...(spec.part ? { part: spec.part, order: spec.order } : {}),
        ...(spec.embedded_in ? { embedded_in: spec.embedded_in } : {}),
        title: p.title,
        requested_title: spec.title,
        pageid: p.pageid,
        revid: rev.revid,
        timestamp: rev.timestamp,
        api_sha1: rev.sha1 || null,
        size: rev.size ?? Buffer.byteLength(content, 'utf8'),
        sha256: sha256(Buffer.from(content, 'utf8')),
        file: `knowledge/sources/open/wikisource/${spec.slug}.wikitext`,
        url: p.fullurl || pageUrl(p.title),
        oldid_url: `https://zh.wikisource.org/w/index.php?oldid=${rev.revid}`,
        categories: (p.categories || []).map((c) => c.title).sort(),
        license: 'public-domain (PD-old 原文) / CC BY-SA 4.0 (维基文库转录)',
      };
      const existingIdx = index.pages.findIndex((x) => x.slug === spec.slug);
      if (existingIdx >= 0) index.pages[existingIdx] = entry; else index.pages.push(entry);
      console.log(`  ✓ ${spec.slug} rev ${rev.revid} ${entry.size}B → ${entry.file}`);
    }
    if (i + batchSize < todo.length) await sleep(gapMs);
  }

  // 按清单顺序排序，保持确定性
  const order = new Map(WIKISOURCE_PAGES.map((p, i) => [p.slug, i]));
  index.pages.sort((a, b) => (order.get(a.slug) ?? 999) - (order.get(b.slug) ?? 999));
  index.fetched = FETCH_DATE;
  index.page_count = index.pages.length;
  index.license_note = '维基文库文本页面的转录部分以 CC BY-SA 4.0 授权；所录古籍原文本身属公有领域（PD-old）。快照保存抓取时的页面维基文本（wikitext），逐页记录 revid / timestamp / api_sha1 / 本地 sha256。';
  writeJson(WS_INDEX, index);
  console.log(`Wikisource 索引写入 ${rel(WS_INDEX)}：${index.pages.length} 页`);
  return index;
}

// ───────────────────────── SKchar 生僻字码表 ─────────────────────────

// 《長物志》四庫全書本用 {{SKchar|NNNN}} 表示字库外的生僻字；Module:SKchar 给出「本字」或「描述字」。
// 这里只抽取本地已抓页面实际用到的码，存为小体积码表（附模块 revid 以便复核）。
async function fetchSkcharMap({ force = false } = {}) {
  const outFile = path.join(WS_DIR, 'skchar-map.json');
  if (fs.existsSync(outFile) && !force) {
    console.log(`SKchar：已存在 ${rel(outFile)}，跳过（--force 重抓）`);
    return readJson(outFile);
  }
  const used = new Map(); // code -> [{slug, line}]
  for (const spec of WIKISOURCE_PAGES) {
    const f = path.join(WS_DIR, `${spec.slug}.wikitext`);
    if (!fs.existsSync(f)) continue;
    const text = readText(f);
    for (const m of text.matchAll(/\{\{SKchar\|(\d+)\}\}/g)) {
      if (!used.has(m[1])) used.set(m[1], []);
      used.get(m[1]).push(spec.slug);
    }
  }
  if (!used.size) { console.log('SKchar：本地页面未用到 SKchar，跳过'); return null; }
  const url = new URL('https://zh.wikisource.org/w/api.php');
  for (const [k, v] of Object.entries({ action: 'query', titles: 'Module:SKchar', prop: 'revisions', rvprop: 'content|ids|timestamp', rvslots: 'main', formatversion: '2', format: 'json' })) url.searchParams.set(k, v);
  const j = await fetchJson(url, { label: 'Module:SKchar' });
  const page = j.query?.pages?.[0];
  const rev = page?.revisions?.[0];
  if (!rev) throw new Error('Module:SKchar 无修订记录');
  const lua = rev.slots?.main?.content || '';
  const chars = {};
  let missing = [];
  for (const [code] of used) {
    const m = lua.match(new RegExp(`\\['${code}'\\]=\\{([^}]*)\\}`));
    if (!m) { missing.push(code); continue; }
    const mm = m[1].match(/^\s*(nil|"([^"]*)")\s*(?:,\s*(nil|"([^"]*)"))?\s*$/);
    if (!mm) { missing.push(code); continue; }
    chars[code] = { char: mm[1] === 'nil' ? null : mm[2], desc: mm[4] ?? null, occurrences: used.get(code).length, pages: [...new Set(used.get(code))] };
  }
  if (missing.length) console.warn(`  ⚠ 码表未匹配的码：${missing.join(', ')}`);
  const doc = {
    schema_version: '2.0.0',
    fetched: FETCH_DATE,
    source: 'zh.wikisource.org Module:SKchar',
    revid: rev.revid,
    timestamp: rev.timestamp,
    url: `https://zh.wikisource.org/w/index.php?oldid=${rev.revid}`,
    license: 'CC BY-SA 4.0（维基文库模块）；码表抽取仅作字符映射事实使用',
    note: 'char = 模块给出的「本字」（可直接显示）；char 为空时用 desc（描述字/异体字/构字式）。码表仅含本地已抓页面实际用到的码。',
    code_count: Object.keys(chars).length,
    chars,
  };
  writeJson(outFile, doc);
  console.log(`SKchar 码表写入 ${rel(outFile)}：${doc.code_count} 码（Module:SKchar rev ${rev.revid}）`);
  return doc;
}

// ───────────────────────── Wikidata ─────────────────────────

function claimValues(entity, prop) {
  const claims = entity.claims?.[prop] || [];
  return claims.map((c) => c.mainsnak?.datavalue?.value).filter((v) => v !== undefined);
}

async function fetchWikidata({ force = false } = {}) {
  ensureDir(OPEN_DIR);
  if (fs.existsSync(WD_FILE) && !force) {
    console.log(`Wikidata：已存在 ${rel(WD_FILE)}，跳过（--force 重抓）`);
    return readJson(WD_FILE);
  }
  const url = new URL('https://www.wikidata.org/w/api.php');
  const params = {
    action: 'wbgetentities',
    ids: WIKIDATA_GARDENS.map((g) => g.qid).join('|'),
    props: 'labels|descriptions|sitelinks|claims',
    languages: 'zh|zh-hans|zh-hant|en',
    sitefilter: 'zhwiki|enwiki',
    format: 'json',
  };
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const j = await fetchJson(url, { label: 'wikidata' });
  const out = [];
  for (const spec of WIKIDATA_GARDENS) {
    const e = j.entities?.[spec.qid];
    if (!e) { console.error(`  ✗ Wikidata 实体不存在：${spec.qid}`); continue; }
    const labelZh = e.labels?.zh?.value || e.labels?.['zh-hans']?.value || e.labels?.['zh-hant']?.value || null;
    const labelEn = e.labels?.en?.value || null;
    const descZh = e.descriptions?.zh?.value || null;
    const descEn = e.descriptions?.en?.value || null;
    const coord = claimValues(e, 'P625')[0] || null;
    out.push({
      qid: spec.qid,
      expected_garden: spec.expected,
      label_zh: labelZh,
      label_en: labelEn,
      description_zh: descZh,
      description_en: descEn,
      sitelinks: {
        zhwiki: e.sitelinks?.zhwiki?.title || null,
        enwiki: e.sitelinks?.enwiki?.title || null,
      },
      coordinates: coord ? { lat: coord.latitude, lon: coord.longitude } : null,
      instance_of: claimValues(e, 'P31').map((v) => v.id).filter(Boolean),
      heritage_designation: claimValues(e, 'P1435').map((v) => v.id).filter(Boolean),
      url: `https://www.wikidata.org/wiki/${spec.qid}`,
    });
    console.log(`  ✓ ${spec.qid} ${labelZh || '?'} / ${labelEn || '?'}`);
  }
  const doc = {
    schema_version: '2.0.0',
    fetched: FETCH_DATE,
    source: 'www.wikidata.org',
    license: 'CC0-1.0',
    note: '九园 Wikidata 实体：标签、描述、中英文维基百科站点链接、坐标与遗产身份声明。名称为 Wikidata 当前标签，须与 108 园注册表人工对账。',
    entities: out,
  };
  writeJson(WD_FILE, doc);
  console.log(`Wikidata 写入 ${rel(WD_FILE)}：${out.length} 个实体`);
  return doc;
}

// ───────────────────────── 多语种开放文本（Project Gutenberg / 青空文庫 / Internet Archive） ─────────────────────────
//
// 全球化扩建（2026-12-25）：除中文维基文库外，纳入公有领域的日文（青空文庫）、
// 英文（Project Gutenberg）、法文与德文（Internet Archive OCR）材料。
// 每份快照只保留「原文层」：PG 头尾/许可、青空文庫 底本/入力说明、IA 扫描馆藏页等非原文层
// 已在抓取时剔除或由 parse-open.mjs 过滤；PG #39803 的 1978 年导论/注释层不取。

const GLOBAL_DIR = path.join(OPEN_DIR, 'global');
const GLOBAL_INDEX = path.join(GLOBAL_DIR, 'index.json');
const GLOBAL_DATE = '2026-12-25';

async function fetchBuffer(url, { retries = 5, label = '' } = {}) {
  let wait = 8000;
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      console.error(`  ⚠ ${label} 第 ${i + 1} 次失败：${String(e.message || e).slice(0, 120)}`);
      if (i === retries - 1) throw new Error(`${label} 重试 ${retries} 次仍失败：${e.message}`);
      await sleep(wait);
      wait = Math.min(wait * 2, 60000);
    }
  }
}

/** 单条目 zip 解压（Aozora 的 *.zip 只含一个 txt；支持 stored / deflate） */
function unzipSingle(buf) {
  let i = 0;
  while (i + 30 < buf.length && buf.readUInt32LE(i) !== 0x04034b50) i++;
  if (i + 30 >= buf.length) throw new Error('zip: 找不到 local file header');
  const method = buf.readUInt16LE(i + 8);
  const compSize = buf.readUInt32LE(i + 18);
  const nameLen = buf.readUInt16LE(i + 26);
  const extraLen = buf.readUInt16LE(i + 28);
  const name = buf.subarray(i + 30, i + 30 + nameLen).toString('utf8');
  const data = buf.subarray(i + 30 + nameLen + extraLen, i + 30 + nameLen + extraLen + compSize);
  return { name, data: method === 0 ? data : inflateRawSync(data) };
}

const eolLf = (s) => s.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
const sha256Of = (x) => sha256(Buffer.isBuffer(x) ? x : Buffer.from(String(x), 'utf8'));

/** 多语种来源清单：id → 抓取与截取规则（返回 { snapshotText, extraction, rawInfo }） */
const GLOBAL_SPECS = [
  {
    id: 'aozora-51215', site: 'www.aozora.gr.jp', title: '上海遊記', author: '芥川龍之介', language: 'ja', script: 'Jpan',
    url: 'https://www.aozora.gr.jp/cards/000879/files/51215_ruby_56333.zip',
    card_url: 'https://www.aozora.gr.jp/cards/000879/card51215.html',
    edition: '青空文庫 作品カード 51215（ファイル 51215_ruby_56333.zip、2015-04-06 作成；底本：講談社文芸文庫『上海游記・江南游記』2001、親本：岩波書店『芥川龍之介全集 第八巻』1996）',
    file: 'aozora-51215-shanghai-yuki.txt',
    raw: async () => {
      const zip = await fetchBuffer('https://www.aozora.gr.jp/cards/000879/files/51215_ruby_56333.zip', { label: 'aozora-51215' });
      const ent = unzipSingle(zip);
      const decoded = new TextDecoder('shift_jis').decode(ent.data);
      return {
        text: eolLf(decoded),
        rawInfo: { file_name: ent.name, bytes: ent.data.length, sha256: sha256Of(ent.data), zip_bytes: zip.length, zip_sha256: sha256Of(zip), encoding: 'CP932' },
        extraction: '解压 zip 内 shanhai_yuki.txt → CP932 解码为 UTF-8，全文落盘（含青空文庫冒頭の記号説明・底本情報，解析時に除去）；换行统一为 LF。',
      };
    },
  },
  {
    id: 'pg-769', site: 'www.gutenberg.org', title: 'The Book of Tea', author: 'Kakuzo Okakura (岡倉覚三, 1862–1913)', language: 'en', script: 'Latn',
    url: 'https://www.gutenberg.org/cache/epub/769/pg769.txt', gutenberg_id: 769,
    edition: 'Project Gutenberg eBook #769（Release 1997-01-01，updated 2016-01-17；原书 New York: Fox, Duffield & Company, 1906）',
    file: 'gutenberg-769-book-of-tea.txt',
    raw: async () => {
      const t = eolLf((await fetchBuffer('https://www.gutenberg.org/cache/epub/769/pg769.txt', { label: 'pg-769' })).toString('utf8'));
      const lines = t.split('\n');
      const s = lines.findIndex((l) => l.startsWith('*** START OF'));
      const e = lines.findIndex((l) => l.startsWith('*** END OF'));
      if (s < 0 || e < 0 || e <= s) throw new Error('pg-769: 找不到 START/END 标记');
      const inner = lines.slice(s + 1, e).join('\n').replace(/^\n+/, '').replace(/\n+$/, '') + '\n';
      return { text: inner, rawInfo: { bytes: Buffer.byteLength(t), sha256: sha256Of(t), lines: lines.length }, extraction: '取 *** START OF *** 与 *** END OF *** 之间正文（去 Project Gutenberg 头尾与许可文本）；原始换行 CRLF 统一为 LF。' };
    },
  },
  {
    id: 'pg-54720', site: 'www.gutenberg.org', title: "Three Years' Wanderings in the Northern Provinces of China — CHAP. XIII", author: 'Robert Fortune (1812–1880)', language: 'en', script: 'Latn',
    url: 'https://www.gutenberg.org/cache/epub/54720/pg54720.txt', gutenberg_id: 54720,
    edition: "Project Gutenberg eBook #54720（Release 2017-05-14，updated 2024-10-23；原书 London: John Murray, 1847）选章 CHAP. XIII（Shanghae 1844 / Soo-chow-foo）",
    file: 'gutenberg-54720-chap13.txt',
    raw: async () => {
      const t = eolLf((await fetchBuffer('https://www.gutenberg.org/cache/epub/54720/pg54720.txt', { label: 'pg-54720' })).toString('utf8'));
      const lines = t.split('\n');
      const s = lines.findIndex((l) => /^\s+CHAP\. XIII\.\s*$/.test(l));
      let e = -1;
      for (let i = s + 1; i < lines.length; i++) if (/^\s+CHAP\. XIV\.\s*$/.test(lines[i])) { e = i; break; }
      if (s < 0 || e <= s) throw new Error('pg-54720: 找不到 CHAP. XIII / XIV 边界');
      const inner = lines.slice(s, e).join('\n').replace(/\n+$/, '') + '\n';
      return { text: inner, rawInfo: { bytes: Buffer.byteLength(t), sha256: sha256Of(t), lines: lines.length }, extraction: '取 CHAP. XIII. 标题行至 CHAP. XIV. 标题行之前（含 CHAP. XIII 章题与注释 [1]）；不含其余章节与 PG 头尾。' };
    },
  },
  {
    id: 'pg-39803', site: 'www.gutenberg.org', title: 'An Explanatory Discourse by Tan Chet-qua of Quang-chew-fu, Gent.', author: 'Sir William Chambers (1723–1796)', language: 'en', script: 'Latn',
    url: 'https://www.gutenberg.org/cache/epub/39803/pg39803.txt', gutenberg_id: 39803,
    edition: 'Project Gutenberg eBook #39803（2012-05-26；底本为 Augustan Reprint Society 1978 影印本，含 1978 年导论；原书 1773 London: W. Griffin，附于 A Dissertation on Oriental Gardening 第 2 版）',
    file: 'gutenberg-39803-explanatory-discourse.txt',
    raw: async () => {
      const t = eolLf((await fetchBuffer('https://www.gutenberg.org/cache/epub/39803/pg39803.txt', { label: 'pg-39803' })).toString('utf8'));
      const lines = t.split('\n');
      const s = lines.findIndex((l) => l === 'PREFACE.');
      const e = lines.findIndex((l) => l.startsWith("Transcriber's note"));
      if (s < 0 || e <= s) throw new Error('pg-39803: 找不到 PREFACE. / Transcriber\'s note 边界');
      const inner = lines.slice(s, e).join('\n').replace(/\n+$/, '') + '\n';
      return { text: inner, rawInfo: { bytes: Buffer.byteLength(t), sha256: sha256Of(t), lines: lines.length }, extraction: "仅取 1773 年原文（自 PREFACE. 起至 Transcriber's note 前，含 Introduction、Discourse 与 FOOTNOTES 注 [20]–[32]）；1978 年 Richard Quaintance 导论/注释/参考书目（PG 文本前段）与 PG 头尾一律不取。" };
    },
  },
  {
    id: 'ia-lettresdifiant27pari', site: 'archive.org', title: 'Lettres édifiantes et curieuses, XXVIIe Recueil — Lettre du Frère Attiret (Pékin, 1er novembre 1743)', author: 'Jean-Denis Attiret (1702–1768)', language: 'fr', script: 'Latn',
    url: 'https://archive.org/download/lettresdifiant27pari/lettresdifiant27pari_djvu.txt', ia_identifier: 'lettresdifiant27pari',
    edition: 'Internet Archive 扫描本（Fisher - University of Toronto 藏本）OCR：Lettres édifiantes et curieuses, XXVIIe Recueil, Paris: Le Clerc, 1749；本快照取 Fr. Attiret 1743-11-01 北京长信（书目页 lines 1317–3055）。（IA 元数据 date 著录 1717 有误，据卷内出版许可作 1749。）',
    file: 'internet-archive-lettres27-attiret-1743.txt',
    raw: async () => {
      const t = eolLf((await fetchBuffer('https://archive.org/download/lettresdifiant27pari/lettresdifiant27pari_djvu.txt', { label: 'ia-lettres' })).toString('utf8'));
      const lines = t.split('\n');
      const s = lines.findIndex((l) => /A\s+Pékin,\s+le\s+i\.\s+Novembre\s+1743/.test(l));
      let e = -1;
      for (let i = s + 1; i < lines.length; i++) if (/^\s*Jéfuite,?\s*$/.test(lines[i])) { e = i; break; }
      if (s < 0 || e <= s) throw new Error('ia-lettres: 找不到 Attiret 信起止');
      const inner = lines.slice(s, e + 1).join('\n') + '\n';
      return { text: inner, rawInfo: { bytes: Buffer.byteLength(t), sha256: sha256Of(t), lines: lines.length }, extraction: '取 OCR 全文 line 1317（A Pékin, le i. Novembre 1743）至 line 3055（Jéfuite,）止，含日期行、称呼 ONSIEUR 与署名；书前他篇与下一封 P. Margat 信不取。原始换行 CRLF → LF。' };
    },
  },
  {
    id: 'ia-essaisurlesjardi00wate', site: 'archive.org', title: 'Essai sur les jardins — LE JARDIN CHINOIS', author: 'Claude-Henri Watelet (1718–1786)', language: 'fr', script: 'Latn',
    url: 'https://archive.org/download/essaisurlesjardi00wate/essaisurlesjardi00wate_djvu.txt', ia_identifier: 'essaisurlesjardi00wate',
    edition: 'Internet Archive 扫描本 OCR：Essai sur les jardins, A Paris: Chez Prault, Saillant & Nyon, Pissot, 1774；取其中〈LE JARDIN CHINOIS〉一章（含书页眉 DES JARDINS 页码）',
    file: 'internet-archive-watelet-jardin-chinois.txt',
    raw: async () => {
      const t = eolLf((await fetchBuffer('https://archive.org/download/essaisurlesjardi00wate/essaisurlesjardi00wate_djvu.txt', { label: 'ia-watelet' })).toString('utf8'));
      const lines = t.split('\n');
      const s = lines.findIndex((l) => /^LE\s+JARDIN\s+CHINOIS\.\s*$/.test(l));
      let e = -1;
      for (let i = s + 1; i < lines.length; i++) if (/^LE\s+JARDIN\s+FRANÇOIS\.\s*$/.test(lines[i])) { e = i; break; }
      if (s < 0 || e <= s) throw new Error('ia-watelet: 找不到 LE JARDIN CHINOIS / FRANÇOIS 边界');
      const inner = lines.slice(s, e).join('\n').replace(/\n+$/, '') + '\n';
      return { text: inner, rawInfo: { bytes: Buffer.byteLength(t), sha256: sha256Of(t), lines: lines.length }, extraction: '取 OCR 全文「LE JARDIN CHINOIS.」行至「LE JARDIN FRANÇOIS.」行之前；其余章节不取。原始换行 CRLF → LF。' };
    },
  },
  {
    id: 'ia-dbc.wroc.pl.008617', site: 'archive.org', title: 'Geschichte der Gartenkunst, Bd. 2 — XIV. Kapitel: China und Japan', author: 'Marie Luise Gothein (1863–1931)', language: 'de', script: 'Latn',
    url: 'https://archive.org/download/dbc.wroc.pl.008617/008617_djvu.txt', ia_identifier: 'dbc.wroc.pl.008617',
    edition: 'Internet Archive 扫描本（Biblioteka Główna Politechniki Wrocławskiej 藏本）OCR：Geschichte der Gartenkunst, Bd. 2, Jena: Eugen Diederichs, 1914；取第十四章 China und Japan（S. 319–363）',
    file: 'internet-archive-gothein-bd2-kap14.txt',
    raw: async () => {
      const t = eolLf((await fetchBuffer('https://archive.org/download/dbc.wroc.pl.008617/008617_djvu.txt', { label: 'ia-gothein' })).toString('utf8'));
      const lines = t.split('\n');
      const s = lines.findIndex((l) => /^XIV\.\s+CHINA UND JAPAN\s*$/.test(l));
      let e = -1;
      for (let i = s + 1; i < lines.length; i++) if (/^XV\.\s+DER ENGLISCHE LAND-\s*$/.test(lines[i])) { e = i; break; }
      if (s < 0 || e <= s) throw new Error('ia-gothein: 找不到 XIV / XV 边界');
      const inner = lines.slice(s, e).join('\n').replace(/\n+$/, '') + '\n';
      return { text: inner, rawInfo: { bytes: Buffer.byteLength(t), sha256: sha256Of(t), lines: lines.length }, extraction: '取 OCR 全文 line 13823「XIV. CHINA UND JAPAN」至 line 15956（次章「XV. DER ENGLISCHE LAND-」前一行）；含页眉页码与图注 OCR。原始换行 CRLF → LF。' };
    },
  },
];

async function fetchGlobal({ force = false } = {}) {
  ensureDir(GLOBAL_DIR);
  let prev = null;
  if (fs.existsSync(GLOBAL_INDEX) && !force) prev = readJson(GLOBAL_INDEX);
  const prevBySlug = new Map((prev?.sources || []).map((s) => [s.id, s]));
  const sources = [];
  for (const spec of GLOBAL_SPECS) {
    const snapPath = path.join(GLOBAL_DIR, spec.file);
    const old = prevBySlug.get(spec.id);
    // 复用已抓快照：仅当文件存在且 sha256 与 index 一致时跳过联网
    if (!force && old && fs.existsSync(snapPath)) {
      const buf = fs.readFileSync(snapPath);
      if (sha256Of(buf) === old.snapshot?.sha256) { sources.push(old); console.log(`  ・${spec.id} 已抓（sha256 一致），跳过`); continue; }
    }
    console.log(`  ↓ ${spec.id} ← ${spec.url}`);
    const { text, rawInfo, extraction } = await spec.raw();
    const buf = Buffer.from(text, 'utf8');
    fs.writeFileSync(snapPath, buf);
    const entry = {
      id: spec.id,
      site: spec.site,
      title: spec.title,
      author: spec.author,
      language: spec.language,
      script: spec.script,
      ...(spec.gutenberg_id ? { gutenberg_id: spec.gutenberg_id } : {}),
      ...(spec.ia_identifier ? { ia_identifier: spec.ia_identifier } : {}),
      ...(spec.card_url ? { card_url: spec.card_url } : {}),
      url: spec.url,
      edition: spec.edition,
      retrieved: GLOBAL_DATE,
      license: 'public-domain',
      raw: rawInfo,
      snapshot: {
        file: `knowledge/sources/open/global/${spec.file}`,
        bytes: buf.length,
        chars: Array.from(text).length,
        lines: text.split('\n').length,
        sha256: sha256Of(buf),
      },
      extraction,
    };
    sources.push(entry);
    console.log(`    ✓ ${spec.file} ${entry.snapshot.bytes}B ${entry.snapshot.chars} chars`);
  }
  const doc = {
    schema_version: '1.0.0',
    fetched: GLOBAL_DATE,
    source: 'projectgutenberg.org / aozora.gr.jp / archive.org',
    license_note: '全部为公有领域作品原文（作者逝世逾百年或出版已逾百年）。快照仅保留原文层：Project Gutenberg 头尾与许可、青空文庫 底本/入力说明、Internet Archive 扫描馆藏页与 OCR 页眉页码等非原文内容，或已剔除或在 parse-open.mjs 解析时过滤；PG #39803 的 1978 年导论/注释层不取。',
    snapshot_count: sources.length,
    sources,
  };
  writeJson(GLOBAL_INDEX, doc);
  console.log(`多语种快照索引写入 ${rel(GLOBAL_INDEX)}：${sources.length} 份`);
  return doc;
}

// ───────────────────────── 对校快照（action=parse 渲染纯文本） ─────────────────────────

/** HTML → 纯文本：SK anchor 标题转独立行；<br>/块级闭合转换行；去 style/script/零宽字符；逐行 trim 去空行 */
export function htmlToPlainText(html) {
  let s = String(html || '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  // 四庫全書本用 {{SK anchor|X}} 标记小标题，渲染为 <span id="X"><a href="#X">X</a></span> → 独立行
  s = s.replace(/<span id="([^"]+)"><a href="#[^"]+">([^<]+)<\/a><\/span>/g, '\n$2\n');
  s = s.replace(/<h([1-6])[^>]*>/gi, '\n');
  s = s.replace(/<\/h[1-6]>/gi, '\n');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(p|div|li|tr|blockquote|poem|dd|dt)>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  s = s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  s = s.replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; } });
  s = s.replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(Number(d)); } catch { return ''; } });
  s = s.replace(/[\u200b-\u200f\u2028\u2029\ufeff]/g, '');
  return s.split('\n').map((l) => l.replace(/[ \t\u3000]+/g, ' ').trim()).filter((l) => l.length > 0).join('\n') + '\n';
}

async function fetchCollation({ force = false, gapMs = 6500 } = {}) {
  ensureDir(COLLATION_DIR);
  let index = {
    schema_version: '1.0.0', fetched: COLLATION_DATE, source: 'zh.wikisource.org', pages: [],
  };
  if (fs.existsSync(COLLATION_INDEX) && !force) index = readJson(COLLATION_INDEX);
  const known = new Map((index.pages || []).map((p) => [p.slug, p]));
  const todo = COLLATION_PAGES.filter((p) => {
    const k = known.get(p.slug);
    return force || !k || !fs.existsSync(path.join(COLLATION_DIR, `${p.slug}.txt`));
  });
  console.log(`对校快照：共 ${COLLATION_PAGES.length} 页，已有 ${COLLATION_PAGES.length - todo.length} 页，待抓 ${todo.length} 页`);
  if (!todo.length) return index;

  // 1) 一次批量查询取 revid / timestamp / pageid / categories（用于 pin oldid）
  const metaUrl = new URL('https://zh.wikisource.org/w/api.php');
  const metaParams = {
    action: 'query',
    titles: todo.map((p) => p.title).join('|'),
    prop: 'revisions|categories|info',
    rvprop: 'ids|timestamp|sha1|size',
    cllimit: 'max',
    inprop: 'url',
    redirects: '1',
    formatversion: '2',
    format: 'json',
  };
  for (const [k, v] of Object.entries(metaParams)) metaUrl.searchParams.set(k, v);
  const meta = await fetchJson(metaUrl, { label: '对校元数据' });
  const byTitle = new Map();
  for (const p of meta.query?.pages || []) byTitle.set(p.title, p);
  const remap = new Map();
  for (const n of meta.query?.normalized || []) remap.set(n.from, n.to);
  for (const r of meta.query?.redirects || []) remap.set(r.from, r.to);

  for (let i = 0; i < todo.length; i++) {
    const spec = todo[i];
    let t = spec.title;
    for (let hop = 0; hop < 3 && remap.has(t); hop++) t = remap.get(t);
    const p = byTitle.get(t) || byTitle.get(spec.title);
    const rev = p?.revisions?.[0];
    if (!p || !rev) { console.error(`  ✗ 找不到页面或修订记录：${spec.title}`); continue; }
    if (i > 0) await sleep(gapMs);
    // 2) action=parse 以 oldid 固定修订，取渲染后的 HTML 再转纯文本
    const parseUrl = new URL('https://zh.wikisource.org/w/api.php');
    for (const [k, v] of Object.entries({
      action: 'parse', oldid: String(rev.revid), prop: 'text', disablelimitreport: '1', disableeditsection: '1', formatversion: '2', format: 'json',
    })) parseUrl.searchParams.set(k, v);
    const parsed = await fetchJson(parseUrl, { label: `parse ${spec.slug}` });
    const rawText = parsed.parse?.text;
    const html = typeof rawText === 'string' ? rawText : (rawText?.['*'] || '');
    if (!html) { console.error(`  ✗ ${spec.slug}：parse 无 text`); continue; }
    const text = htmlToPlainText(html);
    const file = path.join(COLLATION_DIR, `${spec.slug}.txt`);
    fs.writeFileSync(file, text, 'utf8');
    const entry = {
      slug: spec.slug,
      or_id: spec.or_id,
      group: spec.group,
      ...(spec.volume ? { volume: spec.volume } : {}),
      title: p.title,
      requested_title: spec.title,
      pageid: p.pageid,
      revid: rev.revid,
      timestamp: rev.timestamp,
      rendered_chars: text.length,
      rendered_bytes: Buffer.byteLength(text, 'utf8'),
      sha256: sha256(Buffer.from(text, 'utf8')),
      file: `knowledge/sources/open/collation/${spec.slug}.txt`,
      url: p.fullurl || pageUrl(p.title),
      oldid_url: `https://zh.wikisource.org/w/index.php?oldid=${rev.revid}`,
      extract: 'action=parse&prop=text&oldid 渲染后经 htmlToPlainText() 转纯文本（SK anchor 标题为独立行；<br>/块级转行；去零宽字符）',
      categories: (p.categories || []).map((c) => c.title).sort(),
      license: 'public-domain (PD-old 原文) / CC BY-SA 4.0 (维基文库转录)',
    };
    const idx = index.pages.findIndex((x) => x.slug === spec.slug);
    if (idx >= 0) index.pages[idx] = entry; else index.pages.push(entry);
    console.log(`  ✓ ${spec.slug} rev ${rev.revid} → ${entry.rendered_chars} 字 / ${entry.rendered_bytes}B`);
  }

  const order = new Map(COLLATION_PAGES.map((p, i) => [p.slug, i]));
  index.pages.sort((a, b) => (order.get(a.slug) ?? 999) - (order.get(b.slug) ?? 999));
  index.fetched = COLLATION_DATE;
  index.page_count = index.pages.length;
  index.note = 'OR-003/OR-004/OR-005 對校快照（四庫全書本 / 震川先生集卷十五）：非已入庫語料快照，獨立存放，供 collate-open.mjs 離線對校；不替換主本。';
  index.license_note = '维基文库文本页面的转录部分以 CC BY-SA 4.0 授权；所录古籍原文本身属公有领域（PD-old）。快照为 action=parse 以 oldid 固定修订后的渲染纯文本，逐页记录 revid / timestamp / 本地 sha256。';
  writeJson(COLLATION_INDEX, index);
  console.log(`对校快照索引写入 ${rel(COLLATION_INDEX)}：${index.pages.length} 页`);
  return index;
}

// ───────────────────────── CLI ─────────────────────────

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const only = onlyArg ? onlyArg.split('=')[1] : null;
  const force = process.argv.includes('--force');
  if (!only || only === 'wikisource') await fetchWikisource({ force });
  if (!only || only === 'skchar') await fetchSkcharMap({ force });
  if (!only || only === 'wikidata') await fetchWikidata({ force });
  if (!only || only === 'collation') await fetchCollation({ force });
  if (!only || only === 'global') await fetchGlobal({ force });
}
