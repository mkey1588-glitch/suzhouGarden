#!/usr/bin/env node
// knowledge/kb/tools/collate-open.mjs — 离线对校：已入库典籍主本 vs 对校快照（四庫全書本 / 震川先生集卷十五）
// 用法：node knowledge/kb/tools/collate-open.mjs
// 输出：knowledge/kb/collations.json（确定性：无时间戳；键名递归排序；重复运行字节一致）
//
// 口径：
//   - 只读取 sources/open/collation/index.json + 快照 txt 与 sources/open/classics.json（离线、零联网）；不修改 corpus 主本。
//   - 比对前经 normCjk（繁→简首候选 + 仅保留汉字）归一，忽略标点/空格/零宽字符；「相同」指归一后全文一致。
//   - 对齐方式（按优先级）：
//       1) 标题归一后精确相等（exact）
//       2) 一侧标题包含另一侧（contain，如「太湖石」⊂「平江府太湖石」）
//       3) 正文前 160 字二元组 Dice ≥ 0.45 且为当前最高分（content，启发式对齐，仅此类标注 inferred）
//     OR-004 / OR-005 依已知标题/段首句在归一文本中顺序定位（missing 则直接报错，不静默跳过）。
//   - 不替换主本：所有对校记录 replaced_main_text=false；OR-003/004/005 在 open-sources.json 登记为 evaluated-not-adopted。
//   - 人工抽检：读取 kb/collations-review.json（人工维护），按 COL id 合并为各记录的 manual_review 字段；缺失则由 audit 报错。

import fs from 'node:fs';
import path from 'node:path';
import {
  KB_DIR, REPO_ROOT, SOURCES_DIR, readText, readJson, writeJson, normCjk, lcsLength,
} from './lib.mjs';

const OUT_PATH = path.join(KB_DIR, 'collations.json');
const COLLATION_DIR = path.join(SOURCES_DIR, 'open', 'collation');
const COLLATION_INDEX = path.join(COLLATION_DIR, 'index.json');
const CLASSICS_PATH = path.join(SOURCES_DIR, 'open', 'classics.json');
const REVIEW_PATH = path.join(KB_DIR, 'collations-review.json');
const norm = (s) => normCjk(s);

function bigramCounts(s) {
  const m = new Map();
  for (let i = 0; i + 1 < s.length; i++) {
    const k = s.slice(i, i + 2);
    m.set(k, (m.get(k) || 0) + 1);
  }
  return m;
}
function dice(a, b) {
  const A = bigramCounts(a);
  const B = bigramCounts(b);
  let inter = 0; let na = 0; let nb = 0;
  for (const v of A.values()) na += v;
  for (const v of B.values()) nb += v;
  for (const [k, v] of A) if (B.has(k)) inter += Math.min(v, B.get(k));
  return na && nb ? (2 * inter) / (na + nb) : 0;
}
const r3 = (x) => Math.round(x * 1000) / 1000;

/** 基于 LCS 的逐字差异块（仅用于短文本示例；超长返回 null） */
function diffHunks(a, b, maxLen = 1400) {
  const A = Array.from(a); const B = Array.from(b);
  const n = A.length; const m = B.length;
  if (n > maxLen || m > maxLen) return null;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  let i = 0; let j = 0;
  const hunks = []; let cur = null;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { i++; j++; cur = null; continue; }
    if (!cur) { cur = { a: '', b: '' }; hunks.push(cur); }
    if (j < m && (i === n || dp[i][j + 1] >= dp[i + 1][j])) { cur.b += B[j]; j++; }
    else { cur.a += A[i]; i++; }
  }
  return hunks;
}

function trimHunk(h, max = 28) {
  const cut = (s) => (s.length > max ? `${s.slice(0, max)}…` : s);
  return { a: cut(h.a), b: cut(h.b) };
}

function comparePair(mainText, snapText) {
  const lcs = lcsLength(mainText, snapText);
  return {
    identical: mainText === snapText,
    lcs,
    ratio: r3(lcs / Math.max(1, Math.max(mainText.length, snapText.length))),
    dice: r3(dice(mainText, snapText)),
    main_len: mainText.length,
    snap_len: snapText.length,
    mainText,
    snapText,
  };
}

// ───────────────────────── COL-001 《雲林石譜》四庫全書本 ─────────────────────────

function parseSikuStoneSections(pages) {
  const sections = [];
  for (const pg of pages) {
    const lines = readText(path.join(REPO_ROOT, pg.file)).split('\n').map((s) => s.trim()).filter(Boolean);
    let cur = null;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (l.startsWith('此作品在全世界') || l.startsWith('Public domain')) break;
      if (l === '欽定四庫全書' || l.startsWith('雲林石譜') || l === '宋 杜綰 撰' || /^[←→]/.test(l)) continue;
      const isHeading = /^[\u3400-\u9fff]{1,10}$/.test(l) && i + 1 < lines.length && lines[i + 1].length >= 12;
      if (isHeading) { cur = { volume: pg.volume, heading: l, body: [] }; sections.push(cur); }
      else if (cur) cur.body.push(l);
    }
  }
  return sections.map((s) => ({ volume: s.volume, heading: s.heading, normHeading: norm(s.heading), normBody: norm(s.body.join('')) }));
}

function collateYunlinshipu(classics, index) {
  const work = classics.works.find((w) => w.id === 'yunlinshipu');
  const pages = index.pages.filter((p) => p.group === 'yunlinshipu-siku');
  const siku = parseSikuStoneSections(pages);
  const mains = work.entries.map((e) => ({
    id: e.id, heading: e.heading || '', normHeading: norm(e.heading || ''), normBody: norm(e.paragraphs.join('')),
  }));

  const used = new Set();
  const pairs = [];
  let rest = [];
  // 1) exact
  for (const m of mains) {
    const i = m.normHeading ? siku.findIndex((s, k) => !used.has(k) && s.normHeading === m.normHeading) : -1;
    if (i >= 0) { used.add(i); pairs.push({ m, s: siku[i], how: 'exact' }); } else rest.push(m);
  }
  // 2) containment
  let rest2 = [];
  for (const m of rest) {
    const i = m.normHeading.length >= 2
      ? siku.findIndex((s, k) => !used.has(k) && (s.normHeading.includes(m.normHeading) || m.normHeading.includes(s.normHeading)))
      : -1;
    if (i >= 0) { used.add(i); pairs.push({ m, s: siku[i], how: 'contain' }); } else rest2.push(m);
  }
  // 3) content similarity (heuristic)
  const rest3 = [];
  for (const m of rest2) {
    const cands = siku.map((s, k) => ({ k, s, d: dice(m.normBody.slice(0, 160), s.normBody.slice(0, 160)) }))
      .filter((c) => !used.has(c.k)).sort((a, b) => b.d - a.d);
    const best = cands[0]; const second = cands[1];
    if (best && best.d >= 0.45 && (!second || best.d - second.d >= 0.05)) {
      used.add(best.k);
      pairs.push({ m, s: best.s, how: 'content', align_dice: r3(best.d) });
    } else rest3.push(m);
  }
  const snapshotUnmatched = siku.filter((_, k) => !used.has(k)).map((s) => ({ volume: s.volume, heading: s.heading }));

  const rows = pairs.map((p) => ({ ...p, cmp: comparePair(p.m.normBody, p.s.normBody) }));
  const sortedByDice = [...rows].sort((a, b) => b.cmp.dice - a.cmp.dice || a.m.id.localeCompare(b.m.id));
  const nonIdentical = sortedByDice.filter((r) => !r.cmp.identical);
  const pick = [...new Set([
    ...nonIdentical.slice(0, 3), // 最相似
    ...nonIdentical.slice(-3), // 差异最大
    ...rows.filter((r) => r.how === 'contain').slice(0, 2),
    ...rows.filter((r) => r.cmp.identical).slice(0, 1),
  ])];
  const examples = pick.map((r) => {
    const h = diffHunks(r.cmp.mainText, r.cmp.snapText, 900);
    return {
      main_id: r.m.id,
      main_heading: r.m.heading,
      snapshot: `${r.s.volume}・${r.s.heading}`,
      match: r.how,
      ...(r.align_dice != null ? { align_dice: r.align_dice } : {}),
      identical: r.cmp.identical,
      dice: r.cmp.dice,
      lcs: r.cmp.lcs,
      lcs_ratio: r.cmp.ratio,
      main_len: r.cmp.main_len,
      snap_len: r.cmp.snap_len,
      hunks: h ? h.slice(0, 3).map((h) => trimHunk(h)) : null,
    };
  });

  const byHow = { exact: 0, contain: 0, content: 0 };
  for (const p of pairs) byHow[p.how] += 1;
  const identical = rows.filter((r) => r.cmp.identical).length;
  const differing = rows.length - identical;
  const avgDice = r3(rows.reduce((s, r) => s + r.cmp.dice, 0) / Math.max(1, rows.length));
  const avgRatio = r3(rows.reduce((s, r) => s + r.cmp.ratio, 0) / Math.max(1, rows.length));
  const stats = {
    main_entries: mains.length,
    snapshot_sections: siku.length,
    matched: rows.length,
    matched_exact: byHow.exact,
    matched_contain: byHow.contain,
    matched_content_similarity: byHow.content,
    identical_after_norm: identical,
    differing,
    main_unmatched: rest3.length,
    snapshot_unmatched: snapshotUnmatched.length,
    main_cjk_chars: mains.reduce((s, m) => s + m.normBody.length, 0),
    snapshot_cjk_chars: siku.reduce((s, x) => s + x.normBody.length, 0),
    avg_dice: avgDice,
    avg_lcs_ratio: avgRatio,
    identical_ids: rows.filter((r) => r.cmp.identical).map((r) => r.m.id),
  };
  // 全部有异条目的差异块规模统计（与 examples 同一 diffHunks 算法），供 conclusion 与人工抽检对照
  const blockStats = { total: 0, len1: 0, len2: 0, len3_4: 0, len5_8: 0, len9plus: 0, entries_ge5: 0 };
  for (const r of rows) {
    if (r.cmp.identical) continue;
    const hs = diffHunks(r.cmp.mainText, r.cmp.snapText) || [];
    let ge5 = false;
    for (const h of hs) {
      const len = Math.max(Array.from(h.a).length, Array.from(h.b).length);
      blockStats.total += 1;
      if (len === 1) blockStats.len1 += 1;
      else if (len === 2) blockStats.len2 += 1;
      else if (len <= 4) blockStats.len3_4 += 1;
      else if (len <= 8) blockStats.len5_8 += 1;
      else blockStats.len9plus += 1;
      if (len >= 5) ge5 = true;
    }
    if (ge5) blockStats.entries_ge5 += 1;
  }
  return {
    id: 'COL-001',
    or_id: 'OR-003',
    work_ids: ['yunlinshipu'],
    main_edition: '《雲林石譜》說郛系維基文庫本（已入庫主本，Textquality 50%，work: yunlinshipu）',
    collation_edition: '《雲林石譜 (四庫全書本)》卷上、卷中、卷下（維基文庫）',
    snapshots: pages.map((p) => ({ slug: p.slug, volume: p.volume, revid: p.revid, sha256: p.sha256 })),
    method: '条目对齐：标题归一后精确相等 → 一侧包含另一侧 → 正文前 160 字二元组 Dice ≥ 0.45 且领先次优 ≥ 0.05（content 为启发式对齐）；文本比对：normCjk 归一后用最长公共子串（lcs）与二元组 Dice 度量，另给差异块示例。',
    stats,
    main_unmatched: rest3.map((m) => ({ id: m.id, heading: m.heading })),
    snapshot_unmatched: snapshotUnmatched,
    examples,
    replaced_main_text: false,
    conclusion: `四庫全書本分卷上/中/下共 ${siku.length} 節（無序、跋、縐雲石記），與已入庫說郛系本 ${mains.length} 條對齊 ${rows.length} 條（精確標題 ${byHow.exact}、標題包含 ${byHow.contain}、正文相似度 ${byHow.content}）；歸一後僅 ${identical} 條逐字全同，其餘 ${differing} 條皆異（平均 Dice ${avgDice}、平均 LCS 比 ${avgRatio}），差異以四庫本異體/省筆字（如 靣、竒、産、髙、朩、礲）與個別字句為主，且兩本分卷、石名與條目拆分不同（說郛本多「又」子條、將鎮江石合黃山/峴山為一條）。另統計 ${differing} 條有異文本共 ${blockStats.total} 個差異塊（1 字 ${blockStats.len1}、2 字 ${blockStats.len2}、3–4 字 ${blockStats.len3_4}、5–8 字 ${blockStats.len5_8}、≥9 字 ${blockStats.len9plus}），其中 ${blockStats.entries_ge5} 條含 ≥5 字差異塊（如端石、松化石、林慮石、平泉石），含整句級出入。故不替換主本（說郛系本有現代標點），四庫本僅作對校參考登記。`,
  };
}

// ───────────────────────── COL-002 《洛陽名園記》四庫全書本 ─────────────────────────

function collateLuoyang(classics, index) {
  const work = classics.works.find((w) => w.id === 'luoyang-mingyuanji');
  const page = index.pages.find((p) => p.group === 'luoyang-mingyuanji-siku');
  const lines = readText(path.join(COLLATION_DIR, `${page.slug}.txt`)).split('\n').map((s) => s.trim())
    .filter((l) => l && !l.startsWith('此作品在全世界') && !l.startsWith('Public domain') && l !== '洛陽名園記');
  const fullNorm = norm(lines.join('\n'));
  const mains = work.entries.map((e) => ({ id: e.id, heading: e.heading || '', normHeading: norm(e.heading || ''), normBody: norm(e.paragraphs.join('')) }));
  if (mains.length !== 23) throw new Error(`洛陽名園記主本条目数异常：${mains.length}`);

  // 顺序定位：序（原序首句）→ 19 园（标题）→ 論曰（首二字）→ 邵博記（首句）→ 陳瑗跋（首句）
  const anchors = [];
  const starts = [];
  {
    const a = { id: mains[0].id, start: fullNorm.indexOf(norm('山東李文叔記洛陽名園凡十有九處')) };
    anchors.push(a);
  }
  let cursor = anchors[0].start >= 0 ? anchors[0].start + 2 : 0;
  for (const m of mains.slice(1, 20)) {
    const start = fullNorm.indexOf(m.normHeading, cursor);
    if (start < 0) throw new Error(`四庫本快照定位失败：${m.id} ${m.heading}`);
    anchors.push({ id: m.id, start });
    cursor = start + m.normHeading.length;
  }
  {
    const start = fullNorm.indexOf('论曰', cursor);
    if (start < 0) throw new Error('四庫本快照定位失败：論曰');
    anchors.push({ id: mains[20].id, start });
    cursor = start + 2;
  }
  for (const [i, needle] of [[21, '洛陽名公卿園林為天下第一'], [22, '晉王右軍聞成都有漢時講堂']]) {
    const start = fullNorm.indexOf(norm(needle), cursor);
    if (start < 0) throw new Error(`四庫本快照定位失败：${mains[i].id}`);
    anchors.push({ id: mains[i].id, start });
    cursor = start + 2;
  }
  if (anchors.length !== mains.length) throw new Error('锚点数与主本条目数不一致');

  const rows = [];
  for (let i = 0; i < anchors.length; i++) {
    const start = anchors[i].start;
    const end = i + 1 < anchors.length ? anchors[i + 1].start : fullNorm.length;
    const m = mains[i];
    let snap = fullNorm.slice(start, end);
    if (i > 0 && m.normHeading && snap.startsWith(m.normHeading)) snap = snap.slice(m.normHeading.length);
    rows.push({ m, snap: snap.trim(), cmp: comparePair(m.normBody, snap.trim()) });
  }
  const sorted = [...rows].sort((a, b) => b.cmp.dice - a.cmp.dice || a.m.id.localeCompare(b.m.id));
  const nonIdentical = sorted.filter((r) => !r.cmp.identical);
  const pick = [...new Set([...nonIdentical.slice(0, 2), ...nonIdentical.slice(-2), rows.find((r) => r.m.id === 'GR-lymyj-021'), rows.find((r) => r.m.id === 'GR-lymyj-023')])];
  const examples = pick.map((r) => {
    const h = diffHunks(r.cmp.mainText, r.cmp.snapText, 1200);
    return {
      main_id: r.m.id,
      main_heading: r.m.heading,
      match: 'anchor',
      identical: r.cmp.identical,
      dice: r.cmp.dice,
      lcs: r.cmp.lcs,
      lcs_ratio: r.cmp.ratio,
      main_len: r.cmp.main_len,
      snap_len: r.cmp.snap_len,
      hunks: h ? h.slice(0, 4).map((h) => trimHunk(h)) : null,
    };
  });
  const identical = rows.filter((r) => r.cmp.identical).length;
  const dies = rows.map((r) => r.cmp.dice);
  const minD = Math.min(...dies); const maxD = Math.max(...dies);
  const avgDice = r3(dies.reduce((s, x) => s + x, 0) / rows.length);
  const stats = {
    main_entries: mains.length,
    snapshot_segments: rows.length,
    matched: rows.length,
    matched_exact: 0,
    matched_contain: 0,
    matched_content_similarity: 0,
    identical_after_norm: identical,
    differing: rows.length - identical,
    main_unmatched: 0,
    snapshot_unmatched: 0,
    main_cjk_chars: mains.reduce((s, m) => s + m.normBody.length, 0),
    snapshot_cjk_chars: rows.reduce((s, r) => s + r.cmp.snap_len, 0),
    avg_dice: avgDice,
    dice_min: minD,
    dice_max: maxD,
    identical_ids: rows.filter((r) => r.cmp.identical).map((r) => r.m.id),
  };
  return {
    id: 'COL-002',
    or_id: 'OR-004',
    work_ids: ['luoyang-mingyuanji'],
    main_edition: '《洛陽名園記》說郛系維基文庫本（正文 + 獨立頁《洛陽名園記序》，已入庫主本，work: luoyang-mingyuanji）',
    collation_edition: '《洛陽名園記 (四庫全書本)》（維基文庫，含四庫提要、原序、正文、邵博記、陳瑗書）',
    snapshots: [{ slug: page.slug, revid: page.revid, sha256: page.sha256 }],
    method: '按已知标题/段首句（原序、19 园名、論曰、邵博記首句、陳瑗跋首句）在四庫本归一文本中顺序定位切段；段内文本用 normCjk 归一后与主本对应条目比较（lcs / 二元组 Dice）。',
    stats,
    main_unmatched: [],
    snapshot_unmatched: [],
    examples,
    replaced_main_text: false,
    conclusion: `四庫全書本一卷（提要 + 原序 + 19 園 + 論曰 + 邵博記 + 陳瑗書）與《說郛》系主本 ${mains.length} 條逐條對齊；歸一後 ${identical} 條逐字全同，${rows.length - identical} 條有異文（Dice ${minD}–${maxD}，均值 ${avgDice}），差異為異體/省筆字（朩、髙、逺、宻等）與個別詞句（論曰「予故嘗曰／予故曰」先後互易、「千有餘所／千有餘邸」；陳瑗跋「集為一編／為一編」「奉祠／奉祀」「猶邇封／猶爾封」），四庫本另含四庫提要。故不替換主本，四庫本作對校參考登記。`,
  };
}

// ───────────────────────── COL-003 《滄浪亭記》（歸有光）震川先生集卷十五 ─────────────────────────

function collateZhenchuan(classics, index) {
  const work = classics.works.find((w) => w.id === 'canglangting-gui');
  const page = index.pages.find((p) => p.group === 'zhenchuan-15');
  const lines = readText(path.join(COLLATION_DIR, `${page.slug}.txt`)).split('\n').map((s) => s.trim()).filter(Boolean);
  const hi = lines.findIndex((l) => l === '滄浪亭記');
  if (hi < 0) throw new Error('震川先生集卷十五快照未找到「滄浪亭記」标题行');
  let next = lines.findIndex((l, i) => i > hi && /^[\u3400-\u9fff]{2,10}$/.test(l));
  if (next < 0) next = lines.length;
  const snapRaw = lines.slice(hi + 1, next).join('');
  const mainRaw = work.entries.map((e) => e.paragraphs.join('')).join('');
  const mainNorm = norm(mainRaw); const snapNorm = norm(snapRaw);
  const cmp = comparePair(mainNorm, snapNorm);
  const hunks = diffHunks(mainNorm, snapNorm, 1400) || [];
  const stats = {
    main_entries: work.entries.length,
    snapshot_segments: 1,
    matched: 1,
    matched_exact: 0,
    matched_contain: 0,
    matched_content_similarity: 0,
    identical_after_norm: cmp.identical ? 1 : 0,
    differing: cmp.identical ? 0 : 1,
    main_unmatched: 0,
    snapshot_unmatched: 0,
    main_cjk_chars: mainNorm.length,
    snapshot_cjk_chars: snapNorm.length,
    avg_dice: cmp.dice,
    lcs: cmp.lcs,
    lcs_ratio: cmp.ratio,
    diff_hunk_count: hunks.length,
    identical_ids: [],
  };
  return {
    id: 'COL-003',
    or_id: 'OR-005',
    work_ids: ['canglangting-gui'],
    main_edition: '歸有光《滄浪亭記》古文觀止本（已入庫主本 2 條，合併比對；work: canglangting-gui）',
    collation_edition: '《震川先生集》卷十五（維基文庫，含 inline《滄浪亭記》全篇與其餘 30 篇 transclusion）',
    snapshots: [{ slug: page.slug, revid: page.revid, sha256: page.sha256 }],
    method: '在卷十五归一文本中取「滄浪亭記」独立标题行至下一短标题行之間的正文，與主本 2 條合併文本在 normCjk 歸一後逐字比較（LCS diff 得差異塊）。',
    stats,
    main_unmatched: [],
    snapshot_unmatched: [],
    snapshots_scope_note: '快照為整卷（含 30 篇 transclusion），對校僅取〈滄浪亭記〉一節；其餘篇目不參與比對。',
    diff_hunks: hunks.map((h) => trimHunk(h)),
    examples: [{
      main_id: work.entries.map((e) => e.id).join('+'),
      main_heading: null,
      match: 'anchor',
      identical: cmp.identical,
      dice: cmp.dice,
      lcs: cmp.lcs,
      lcs_ratio: cmp.ratio,
      main_len: cmp.main_len,
      snap_len: cmp.snap_len,
      hunks: hunks.map((h) => trimHunk(h)),
    }],
    replaced_main_text: false,
    conclusion: `《震川先生集》卷十五本與已入庫《古文觀止》本（2 條合併 ${mainNorm.length} 字）對校：卷十五本 ${snapNorm.length} 字，Dice ${cmp.dice}，LCS ${cmp.lcs}，逐字差異 ${hunks.length} 處（${hunks.map((h) => `「${h.a || '∅'}／${h.b || '∅'}」`).join('、')}）；其中「治園於子城之西南」卷十五本作「治南園於子城之西南」。主本（有標點、分 2 條）保留不替換，差異登記備查。`,
  };
}

// ───────────────────────── main ─────────────────────────

export function buildCollations() {
  const classics = readJson(CLASSICS_PATH);
  const index = readJson(COLLATION_INDEX);
  const reviewDoc = fs.existsSync(REVIEW_PATH) ? readJson(REVIEW_PATH) : null;
  const reviews = reviewDoc?.reviews || {};
  const collations = [
    collateYunlinshipu(classics, index),
    collateLuoyang(classics, index),
    collateZhenchuan(classics, index),
  ];
  for (const c of collations) {
    const rv = reviews[c.id];
    if (rv) c.manual_review = { reviewed_on: reviewDoc.reviewed_on, reviewer: reviewDoc.reviewer, ...rv };
  }
  return {
    schema_version: '1.0.0',
    description: '开放资源 OR-003/OR-004/OR-005 对校记录（由 knowledge/kb/tools/collate-open.mjs 离线生成，确定性）。仅登记版本比对结果；不进入 corpus，不替换已入库主本（replaced_main_text=false）。manual_review 来自人工维护输入 knowledge/kb/collations-review.json 的抽检审读。',
    generated_by: 'knowledge/kb/tools/collate-open.mjs',
    inputs: ['knowledge/sources/open/collation/index.json', ...index.pages.map((p) => p.file), 'knowledge/sources/open/classics.json', 'knowledge/kb/collations-review.json'],
    collations,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const doc = buildCollations();
  writeJson(OUT_PATH, doc);
  console.log(`✓ 已生成 knowledge/kb/collations.json：${doc.collations.length} 条对校记录`);
  for (const c of doc.collations) {
    const s = c.stats;
    console.log(`  ${c.id}（${c.or_id}）${c.work_ids.join('+')}：对齐 ${s.matched} ｜ 全同 ${s.identical_after_norm} ｜ 有异 ${s.differing} ｜ 平均 Dice ${s.avg_dice}`);
  }
}
