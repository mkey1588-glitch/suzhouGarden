# 知识库 v2 数据模式（kb-schema 2.0.0 · KB 2.7.0-phase3）

本文件说明 `knowledge/kb/` 下语料（JSONL）、索引与元数据的记录结构、ID 规范、核验层级与不变量。所有生成物由 `knowledge/kb/tools/build.mjs` 产出，**请勿手改生成物**；改数据源后重跑 `npm run kb:build && npm run kb:export && npm run kb:audit`。

> 二期（2026-12-22，`kb_version = 2.1.0-phase2`）为**向后兼容的新增**：`schema_version` 保持 `2.0.0`；新增 6 个命名空间（WORK/CWZ/XQOJ/YLSP/GR/OR）、4 条关系、3 个语料文件、2 个索引汇总字段与 5 个生成物/清单项（均在本文档登记）。
>
> 三期 M1（2026-12-22 晚，`kb_version = 2.2.0-phase3`）同为**向后兼容的新增**：`schema_version` 保持 `2.0.0`；新增 1 个命名空间（`CIT`，引文核验记录）、4 条关系（`citation_targets_compendium_item` / `citation_references_entry` / `alias_resolves_to_garden` / `literal_mention_of_garden`）；新增人工维护输入 `citations.json`（47 条）、`garden-aliases.json`（62 条别名 + 13 条误配排除）、`data/trad2simp.tsv`（3221 条单字繁→简）；新增输出 `index/citations.json`、`generated/citations.report.md`；`index/crossrefs.json` 与 `index/gardens.json` 增字面提及字段（不改既有字段语义）；新增导出层 `src/data/kb.generated.ts`（`src/types/kb.ts` 定义类型）。
>
> 三期 M2（2026-12-23，`kb_version = 2.3.0-phase3`）：开放典籍层增补 4 部 138 条——履園叢話卷二十 `lvyuan-conghua`（LYCH 57 条，Textquality 0% → work 与条目 `verification: B`）、浮生六記卷二/卷四 `fusheng-liuji`（FSLJ 59 条）、瓶史 `pingshi`（PS 13 条）、瓶花譜 `pinghuapu`（PH 9 条）；`ontology.namespaces` 增 4 个命名空间（LYCH/FSLJ/PS/PH）；`garden-aliases.json` 误配排除 13→20 条园名（新增 7 条）与 3→6 条景点（新增 3 条）；修復 `parse-open.mjs` 将 `-{云}-` 单字转换标记整段删除的 bug（回补 13 个「云」字）。`schema_version` 保持 `2.0.0`。
>
> 三期 M3（2026-12-25，`kb_version = 2.4.0-phase3`）：**向后兼容的新增**，`schema_version` 保持 `2.0.0`。① 修复 `schema/kb-schema.md` 重复副本损坏（M2 提交 9507684 中 H1/§1 标题被粘进表格行、文档 77,502 B 重复 12 次；已恢复为单一文档 1 个 H1 / 7 节，并补入 M3 字段说明后为 48,530 B），并新增 `schema:single-doc` 审计守卫；② 拓展书目对账：新增人工维护输入 `backlog-progress.json`（6 条已入库书目 BK-001/002/006/009/010/013 的 works/coverage/note/collation_refs），`build.mjs` 回写 `corpus/backlog.books.jsonl` 的 `status` / `ingested_works` / `ingested_coverage` / `ingested_note` / `collation_refs`，`manifest.counts` 增 `backlog_by_status` / `backlog_ingested`；③ 开放资源对校（OR-003/004/005）：`fetch-open.mjs --only=collation` 抓取 5 页四库本/别本快照到 `knowledge/sources/open/collation/`（独立于维基文库 34 页索引，`index.json` 记录 revid/sha256/categories/license），新增离线确定性工具 `tools/collate-open.mjs` 生成 `kb/collations.json`（COL-001/002/003，含对齐、dice/lcs、差异片段与结论），OR-003/004/005 转 `evaluated-not-adopted` 并挂 `collation_record`（不替换主本）；④ 新增人工维护输入 `image-sources.json`（古画元数据 IMG-001..005↔BK-033..037，均 `image_downloaded: false`，仅元数据未下载图像）、`anatomy-map.json`（拆解视图：6 层 / 4 构件 / 31 形制 → 126 条 KB 锚点，`direct`/`related`，石舫 `stone_boat` 无原典锚点未映射）、`design-motifs.json`（漏窗 10 / 铺地 7 → 49 条锚点 + 工坊《园冶》评语 2 条）、`poetic-quote-sources.json`（机位 poeticQuote 只读扫描记录 437 机位 / 386 条引文 / 唯一 381 / 逐字命中 0，`entries: []`）；⑤ 新增人工维护文档 `kb/source-evaluations.md`（二批 9 部开放典籍源评估：PD/可切分/主题相关各 0–2 分，门槛三项 ≥1 且总分 ≥4，本轮 9 部均不入库，给出 M4 排序）；⑥ 第二导出文件 `src/data/kb.views.generated.ts`（见 §5），`export.mjs --check` 双文件逐字节校验；⑦ 审计 76 → **86 项**（新增 §11 共 10 项：`schema:single-doc`、`backlog:reconciliation`、`backlog:status-summary`、`collation-snapshots:hash`、`collations:valid`、`image-sources:valid`、`anatomy-map:valid`、`design-motifs:valid`、`poetic-quote-sources:valid`、`manifest:m3-inputs`）。

> 全球化擴建（2026-12-25，`kb_version = 2.5.0-phase3`）：**向后兼容的新增**，`schema_version` 保持 `2.0.0`。① 开放典籍层新增 7 部中文古籍（维基文库快照，共 71 页）：范村梅譜 `fancun-meipu`（FCMP 14 条）、中吳紀聞 `zhongwu-jiwen`（ZWJW 222 条，卷页 Textquality 50%）、陶庵夢憶 `taoan-mengyi`（TAMY 130 条）、揚州畫舫錄 `yangzhou-huafanglu`（YZHF 42 条，含 PUA 私有区字符 28 处 → `pua_placeholders`）、東京夢華錄 `dongjing-menghualu`（DJHL 87 条）、武林舊事 `wulin-jiushi`（WLJS 103 条）、洛陽伽藍記 `luoyang-qielanji`（LYQL 40 条）——维基文库部分累计 19 部 1353 条 / 105 页；② 新增多语言公有领域全文 7 部（`source_kind: "global"`，快照在 `knowledge/sources/open/global/`，索引 `global/index.json` 记录逐份 sha256/bytes/chars/lines）：青空文庫《上海遊記》`shanghai-yuki`（SHYJ 21 条，ja）、Project Gutenberg 英文 3 部 `book-of-tea`（BOT 7）、`fortune-wanderings`（FORT 3）、`chambers-explanatory-discourse`（CHAM 16，已剔除 1978 年导论层）、Internet Archive OCR 法文 2 部 `attiret-lettres`（ATTR 60）、`watelet-jardin-chinois`（WATEL 3）与德文 1 部 `gothein-gartenkunst`（GOTH 25）——3 部 OCR 作品 `verification: "B"`、`quality_flag: "OCR 未校勘"`、不改 OCR 错字；③ 新增作品级字段 `language`（zh/ja/en/fr/de）、`script`（Hani/Jpan/Latn）、`source_kind`（wikisource/global）、`gaiji`（青空文庫外字统计）；多语言作品 `pages[]` 改为快照元数据形状（`site/url/card_url/edition/language/script/retrieved/file/sha256/snapshot_bytes/snapshot_chars/snapshot_lines/license`，无 revid）；条目新增可选 `pua_placeholders` / `gaiji_placeholders` / `gaiji_resolved`；④ `ontology.namespaces` 增 14 个命名空间（FCMP/ZWJW/TAMY/YZHF/DJHL/WLJS/LYQL/SHYJ/BOT/FORT/CHAM/ATTR/WATEL/GOTH；WORK 8→26，OR 19→22）；⑤ 分词器升级 `tokenize`（`cjk-bigram+kana-bigram+latin-word-v2`）：新增假名二元组与 `foldLatin`（小写 + 合字/变音折叠），`kb.mjs search` 同步折叠匹配；⑥ `manifest.counts` 增 `classic_by_language` / `classic_by_source_kind` / `classic_global_snapshots`；`crossrefs.classics` 增 `by_language` / `by_source_kind`；`sources.json` 增 14 条（7 `ws-*` + 7 多语言源），`open-sources.json` 增 OR-020（青空文庫）/ OR-021（Project Gutenberg）/ OR-022（Internet Archive），OR-001 更新至 19 部 105 页；⑦ 审计 86 → **92 项**（新增 §12 共 6 项：`classics:multilingual`、`refs:global-snapshots`、`content:classics-clean`、`content:global-gaiji`、`quality:classics-ocr`、`manifest:m4-inputs`）。
>
> 續補《遵生八牋》選卷（2026-12-26，`kb_version = 2.6.0-phase3`）：**向后兼容的新增**，`schema_version` 保持 `2.0.0`。① 开放典籍层新增《遵生八牋》選卷 5 卷（明·高濂；维基文库快照 `zunsheng-bajian-07/08/14/15/16`，共 5 页）：卷七、卷八《起居安樂箋》上／下卷与卷十四–卷十六《燕閑清賞箋》上／中／下卷，共 416 条（卷七 32、卷八 77、卷十四 30、卷十五 77、卷十六 200；含卷首小引 2 条 `heading_source: "editor"`）；维基文库部分累计 20 部 1769 条 / 110 页，开放典籍合计 27 部 1904 条（5 语言）；② 命名空间新增 `ZSBJ`（`^ZSBJ-(07|08|14|15|16)-\d{3}$`，416 条），`ontology.namespaces` 33 → 34，WORK 26 → 27；③ 卷七、卷十五原页无 `=` 标题，依原页独立行小題表（`ZSBJ_PLAIN_HEADINGS`）按原页顺序逐条切分；卷八／十四／十六另以同一表补独立行小題；`pua_placeholders` 12 处（{{PUA}} 模板 4 + 原始私有区字元 8，正文 `〓`）；④ `sources.json` 45 → 46 条（新增 `ws-zunsheng-bajian`），`open-sources.json` OR-001 更新至 20 部 110 页（`kb_refs.sources` / `works` 各增 1）；⑤ `citations.json` 復核：CIT-003 两段 `kb_refs` 增列 `ZSBJ-07-010`（次段与〈高子書齋說〉近逐字，最长重合 24/34 字；全句 33 字），status 维持 adapted、`attribution_note` 改写；CIT-002/012/025/031/032 的 mention 计数修订；其余 46 条无新增逐字命中；⑥ 审计仍 92 项（`counts:classics`、`coverage:classics`、`classics:multilingual`、`refs:wikisource-snapshots` 等阈值同步至 27 部 / 1904 条 / 20 部 / 110 页；`ids:classics-pattern` 增 `zunsheng-bajian`）。

> 續補《吳門表隱》試點（2026-12-26，`kb_version = 2.7.0-phase3`）：**向后兼容的新增**，`schema_version` 保持 `2.0.0`。① 开放典籍层新增《吳門表隱》試點 5 卷（清·顧震濤；維基文庫單頁 20 卷本快照 `wumen-biaoyin`，rev 8745193，547,003 B，`Category:25%` 等）：卷一至卷五，共 452 條（卷一 95、卷二 92、卷三 115、卷四 80、卷五 70；原頁無條目標題，全部 `heading: null`、`heading_source: null`、`kind: paragraph`；卷首〈吳門表隱詩〉與卷六至卷二十未入庫）；維基文庫部分累計 21 部 2221 條 / 111 頁，開放典籍合計 28 部 2356 條（5 語言）；② 命名空間新增 `WMBY`（`^WMBY-0[1-5]-\d{3}$`，452 條），`ontology.namespaces` 34 → 35，WORK 27 → 28；③ `Textquality 25%` → work 與 452 條條目 `verification: "B"`、`quality_flag: "Textquality 25%"`（B 作品 5 部 597 條、A 23 部 1759 條）；未挂 PD-old（依作者顧震濤清道光間人判定）；原頁 3 處花括號生僻字描述（`{大弓}`×2、`{處言}`×1）照錄未改；④ `sources.json` 46 → 47 條（新增 `ws-wumen-biaoyin`），`open-sources.json` OR-001 更新至 21 部 111 頁（`kb_refs.sources` / `works` 各增 1）；⑤ `garden-aliases.json` 誤配排除 24 → 30 條（新增 WMBY 6 條：南園 3、渔庄 1、读书台 2），排除誤配 38 → 44 處、字面命中 23 園（正名 590 / 別名 13）；⑥ `citations.json` 47 條復掃無新增 ≥6 字命中，僅 `kb_version` 改 `2.7.0-phase3`；⑦ 審計仍 92 項（`counts:classics`、`coverage:classics`、`classics:multilingual`、`refs:wikisource-snapshots`、`garden-aliases:exclusions` 等閾值同步至 28 部 / 2356 條 / 21 部 / 111 頁 / 30 條；`ids:classics-pattern` 增 `wumen-biaoyin`）。

## 1. 命名空间（`ontology.json`）

| 前缀 | 模式 | 记录类型 | 含义 | 版权状态 | 数量 |
| :--- | :--- | :--- | :--- | :--- | ---: |
| `YY` | `^YY-\d{2}-\d{2}$` | `yuanye.paragraph` | 《园冶》原文段：`YY-<篇 00–14>-<段 01–nn>`，篇内连续 | `public-domain` | 170 |
| `YYC` | `^YYC-\d{2}$` | `yuanye.chapter` | 《园冶》篇目：`YYC-00`…`YYC-14` | `public-domain`（篇首说明与校记为本库原创） | 15 |
| `YYG` | `^YYG-\d{3}$` | `yuanye.glossary` | 《园冶》术语（按 `glossary.json` 顺序；释义原创） | `original-cc` | 101 |
| `YYF` | `^YYF-[a-z]+-\d{3}$` | `yuanye.figure` | 《园冶》原刊图式，沿用 `figures/catalog.json` 主键 | `public-domain-scan` | 235 |
| `YD` | `^YD-\d{2}-\d{2}$` | `yuandao.section` | 《园道》章节条目：`YD-<章 00/01–09/10>-<节>` | `original-summary-of-copyrighted-work` | 52 |
| `CNG` | `^CNG-\d{3}$` | `general.entry` | 中国园林总论条目 | `original-compilation` | 16 |
| `BK` | `^BK-\d{3}$` | `backlog.book` | 拓展书目（来自 `reading-list.md`） | `metadata-only` | 41 |
| `G` | `^(unesco\|flagship\|registry)-` | `garden.record` | 108 园索引副本（`id` 为源数据 slug；检索文档 id 为 `G:<园名>`） | `project-data` | 108 |
| `WORK` | `^[a-z]+(-[a-z]+)*$` | `classic.work` | 开放典籍作品（以 work id 直接标识，检索文档 id = work id，不带前缀）：维基文库中文 21 部（`changwuzhi`、`xianqingouji`、`yunlinshipu`、`luoyang-mingyuanji`、`wuxing-yuanlinji`、`canglangting-su`、`canglangting-gui`、`meihuasuo`、`lvyuan-conghua`、`fusheng-liuji`、`pingshi`、`pinghuapu`、`fancun-meipu`、`zhongwu-jiwen`、`taoan-mengyi`、`yangzhou-huafanglu`、`dongjing-menghualu`、`wulin-jiushi`、`luoyang-qielanji`、`zunsheng-bajian`、`wumen-biaoyin`）＋多语言 7 部（`shanghai-yuki`、`book-of-tea`、`fortune-wanderings`、`chambers-explanatory-discourse`、`attiret-lettres`、`watelet-jardin-chinois`、`gothein-gartenkunst`） | `public-domain` | 28 |
| `CWZ` | `^CWZ-\d{2}-\d{3}$` | `classic.entry` | 《長物志》四庫全書本：`CWZ-<卷 01–12>-<000 卷首小引 / 001.. 门类>`（`{{SK anchor}}` 行级标题） | `public-domain` | 277 |
| `XQOJ` | `^XQOJ-(JS\|ZZ)-\d{2}-\d{3}$` | `classic.entry` | 《閑情偶寄》：`XQOJ-<JS 居室部 \| ZZ 種植部>-<篇 01–05>-<条 001..>`；居室部按 `○` 小题、種植部按 `=== 植物名 ===` 分条 | `public-domain` | 110 |
| `YLSP` | `^YLSP-\d{2}-\d{3}$` | `classic.entry` | 《雲林石譜》：`YLSP-<00 序 \| 01 卷上 \| 02 卷中 \| 03 卷下 \| 04 跋>-<条 001..>` | `public-domain` | 118 |
| `LYCH` | `^LYCH-\d{3}$` | `classic.entry` | 《履園叢話》卷二十〈園林〉：`LYCH-<001..057>`（56 处园林条目 + 卷末〈造園〉总论；Textquality 0%，`verification: B`） | `public-domain` | 57 |
| `FSLJ` | `^FSLJ-0[24]-\d{3}$` | `classic.entry` | 《浮生六記》卷二/卷四：`FSLJ-<02 卷二 閑情記趣 \| 04 卷四 浪遊記快>-<001..>`（原页无小标题，按空行分段，每段一条） | `public-domain` | 59 |
| `PS` | `^PS-\d{3}$` | `classic.entry` | 《瓶史》：`PS-001` 小序（拟题）+ `PS-002..013` 十二节（花目…監戒） | `public-domain` | 13 |
| `PH` | `^PH-\d{3}$` | `classic.entry` | 《瓶花譜》：`PH-001` 小引（拟题）+ `PH-002..009` 品瓶、品花（依文意析出拟题）、折枝、插貯、滋養、事宜、花忌、護瓶 | `public-domain` | 9 |
| `GR` | `^GR-[a-z]+-\d{3}$` | `classic.entry` | 園記五篇：`GR-<lymyj 洛陽名園記 \| wxylj 吳興園林記 \| cltsq 滄浪亭記·蘇舜欽 \| cltgy 滄浪亭記·歸有光 \| mhs 梅花墅記>-<条 001..>` | `public-domain` | 72 |
| `FCMP` | `^FCMP-\d{3}$` | `classic.entry` | 《范村梅譜》：`FCMP-001` 自序（拟题）+ `FCMP-002..013` 十二品 + `FCMP-014` 後序 | `public-domain` | 14 |
| `ZWJW` | `^ZWJW-0[0-6]-\d{3}$` | `classic.entry` | 《中吳紀聞》：`ZWJW-00-001` 自序；`ZWJW-01..06-<001..>` 卷一至卷六逐则（卷页 Textquality 50%） | `public-domain` | 222 |
| `TAMY` | `^TAMY-(0\d|10)-\d{3}$` | `classic.entry` | 《陶庵夢憶》：`TAMY-00-001` 夢憶序 / `00-002` 陶庵夢憶序 / `01..08` 卷一至卷八（卷三〈湖心亭看雪〉取独立页四段）/ `09-001..004` 補遺 / `10-001` 伍崇曜跋 | `public-domain` | 130 |
| `YZHF` | `^YZHF-(0\d|1[0-8])-\d{3}$` | `classic.entry` | 《揚州畫舫錄》：`YZHF-00-001..003` 袁枚序/阮元序/自序；`YZHF-01..18` 卷一至卷十八逐段（含 `{{PUA}}` 28 处 → `pua_placeholders`，正文 `〓`） | `public-domain` | 42 |
| `DJHL` | `^DJHL-(0\d|10)-\d{3}$` | `classic.entry` | 《東京夢華錄》：`DJHL-00-001` 序；`DJHL-01..10` 卷一至卷十逐节 | `public-domain` | 87 |
| `WLJS` | `^WLJS-(0\d|10)-\d{3}$` | `classic.entry` | 《武林舊事》：`WLJS-00-001` 序；`WLJS-01..10` 卷一至卷十逐节/逐条（卷五湖山勝概三级标题；卷九卷十逐行清单） | `public-domain` | 103 |
| `LYQL` | `^LYQL-0[0-5]-\d{3}$` | `classic.entry` | 《洛陽伽藍記》：`LYQL-00-001` 序；`LYQL-01..05` 卷一至卷五依行首粗体寺名切节（34 寺） | `public-domain` | 40 |
| `SHYJ` | `^SHYJ-(0[1-9]|1\d|2[01])-001$` | `classic.entry` | 《上海遊記》（日文，青空文庫 51215）：`SHYJ-01-001..21-001` 正文 21 节逐一成条；外字 16 处（2 处还原 / 14 处 `〓` 占位，`gaiji_placeholders` / `gaiji_resolved`） | `public-domain` | 21 |
| `BOT` | `^BOT-0[1-7]-001$` | `classic.entry` | The Book of Tea（英文，PG #769）：`BOT-01-001..07-001` 七章 | `public-domain` | 7 |
| `FORT` | `^FORT-013-00[0-2]$` | `classic.entry` | Three Years' Wanderings CHAP. XIII（英文，PG #54720）：`FORT-013-000` 章提要 / `FORT-013-001` 正文 / `FORT-013-002` 注 [1] | `public-domain` | 3 |
| `CHAM` | `^CHAM-(0[1-3]-001|04-\d{3})$` | `classic.entry` | An Explanatory Discourse（英文，PG #39803）：`CHAM-01-001` Preface / `CHAM-02-001` Introduction / `CHAM-03-001` Discourse, &c. / `CHAM-04-001..013` 脚注 [20]–[32] | `public-domain` | 16 |
| `ATTR` | `^ATTR-\d{3}$` | `classic.entry` | Attiret 北京书简（法文，IA OCR）：`ATTR-001..060` 逐段（OCR 未校勘，verification B） | `public-domain` | 60 |
| `WATEL` | `^WATEL-0[1-3]-001$` | `classic.entry` | Watelet〈LE JARDIN CHINOIS〉（法文，IA OCR）：`WATEL-01-001` 正文 / `WATEL-02-001` Note sur l’auteur / `WATEL-03-001` Remarques（verification B） | `public-domain` | 3 |
| `GOTH` | `^GOTH-14-\d{3}$` | `classic.entry` | Gothein《Geschichte der Gartenkunst》第十四章（德文，IA OCR）：`GOTH-14-001..025`（China 14 / Japan 11；heading 记页眉页码范围；verification B） | `public-domain` | 25 |
| `ZSBJ` | `^ZSBJ-(07\|08\|14\|15\|16)-\d{3}$` | `classic.entry` | 《遵生八牋》選卷（卷七、八、十四–十六）：`ZSBJ-<卷 07/08/14/15/16>-<条 001..>`（卷七、卷十五原页无 `=` 标题，依原页独立行小題表逐条切分；卷首小引 2 条 `heading_source: editor`；`pua_placeholders` 12 处，正文 `〓`） | `public-domain` | 416 |
| `WMBY` | `^WMBY-0[1-5]-\d{3}$` | `classic.entry` | 《吳門表隱》試點（卷一–卷五，清·顧震濤）：`WMBY-<卷 01–05>-<條 001..>`（原頁無標題，`heading: null`、`kind: paragraph`；`Textquality 25%` → `verification: B`；缺字「□」17 處、「虎邱」15 見照錄；原頁 3 處花括號生僻字描述 `{大弓}`×2、`{處言}`×1 照錄未改） | `public-domain` | 452 |
| `OR` | `^OR-\d{3}$` | `open.resource` | 开放资源登记（`kb/open-sources.json`：`classic-text` 8 / `dataset` 1 / `website` 10 / `repo` 3；`status` 四态；`OR-020` 青空文庫 / `OR-021` Project Gutenberg / `OR-022` Internet Archive） | `metadata-only` | 22 |
| `CIT` | `^CIT-\d{3}$` | `citation.record` | 引文核验记录（`kb/citations.json`）：compendium 47 条引文型字段的核验登记，逐段锚定 KB 条目 | `metadata-only` | 47 |

对象关系（`ontology.json.relations`，20 条）：`paragraph_in_chapter`、`term_defined_by_paragraphs`、`figure_in_chapter`、`chapter_illustrated_by_figures`、`section_cites_paragraph`、`section_cites_figure`、`section_cites_term`、`section_mentions_garden`、`paragraph_mentions_garden`、`entry_cites_paragraph`、`book_planned_for_module`、`kb_item_maps_to_module`；二期新增 `entry_in_work`（classic.entry → classic.work）、`work_from_source`（classic.work → sources.json 的 ws-* / aozora-* / pg-* / ia-*）、`open_resource_ingested_as`（OR → WORK）、`open_resource_documents_source`（OR → source）；三期 M1 新增 `citation_targets_compendium_item`（CIT → compendium 条目字段）、`citation_references_entry`（CIT → 语料条目）、`alias_resolves_to_garden`（别名 → 108 园）、`literal_mention_of_garden`（语料 → 108 园，字面提及）。

模块代码（`module_codes`）：`museum`（博物总览与百园全录）、`immersion`（三维园林沉浸与机位导览）、`anatomy`（六层建筑拆解）、`workshop`（DIY 造园工坊）、`compendium`（《园冶》营造百科图谱）、`dossier`（对照图志与景点核验）。

## 2. 核验层级（`verification_levels`）

| 代码 | 含义 | 使用规则 |
| :--- | :--- | :--- |
| `A` | 原典公有领域文本（逐段校录，段号连续） | 可直接引用与展示原文 |
| `B` | 本库原创释义/条目（锚定原典或公开来源）；三期 M2 起：维基文库 Textquality 0%/25% 未校勘原典文本（work 与条目）亦标 B；2026-12-25 起：Internet Archive OCR 未校勘文本（`quality_flag: "OCR 未校勘"`，ATTR/WATEL/GOTH）同样标 B，不改 OCR 错字 | 可引用，标注为本库原创 / 未校勘底本 / OCR 未校勘 |
| `C` | 公开资料支撑的二次信息（目录、出版方简介、作者署名文章、书评） | 须标注来源；不得表述为原书正文 |
| `D` | 主题映射/编者推断（节↔段、模块↔条目） | 只作检索线索 |
| `U` | 未核/待补 | 必须显式标出，不得当作事实使用 |

## 3. 语料记录（`corpus/*.jsonl`）

JSONL：UTF-8，每行一个 JSON 对象，键按 `stableStringify` 排序，行末 `\n`。

### 3.1 `yuanye.chapters.jsonl` — `yuanye.chapter`

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | string | `YYC-00`…`YYC-14` |
| `work` | string | 固定 `yuanye` |
| `chapter_no` / `order` | number | 篇序号 0–14 |
| `title` / `title_full` | string | 篇名（繁体）/ 完整标题 |
| `volume` | string | 卷次（卷首/卷一/卷二/卷三/卷末） |
| `pages` | string | 底本页码 |
| `para_count` | number | 段数（与 `paragraphs` 长度一致） |
| `paragraphs` | string[] | 段 ID 列表 |
| `original_hanzi` / `original_chars` | number | 纯汉字数 / 含标点数（与 `sources/yuanye/README.md` 15 行表一致） |
| `key_points` | string[] | 要点（Markdown 片段） |
| `key_points_md` | string | 要点合并文本（检索用） |
| `examples` | object[] | `{ principle, examples, analysis, garden_tokens: string[], refs: string[] }` 苏州实例对照 |
| `collation_notes` | object[] | `{ text, refs: string[] }` 校记 |
| `source_file` | string | 来源 Markdown 相对路径 |
| `copyright` | string | `public-domain` |

### 3.2 `yuanye.paragraphs.jsonl` — `yuanye.paragraph`

| 字段 | 说明 |
| :--- | :--- |
| `id` | `YY-xx-yy` |
| `work` / `chapter_id` / `chapter` / `chapter_slug` / `chapter_order` / `order` | 归属与顺序 |
| `volume` / `subhead` | 卷次、小标题（如「冶敘（阮大鋮）」） |
| `original` | 原文（繁体，含底本标点） |
| `original_clean` | 原文纯文本（去 Markdown 标记，用于计数与检索） |
| `vernacular` | 白话释义（原创） |
| `vernacular_subhead` | 0 篇合并释义时为 `{ merged: true, range: "YY-00-15–YY-00-17", label: "..." }`，否则 `{}` |
| `collation` | 段落级校记数组（可为空） |
| `editorial_notes` | 编者注数组 |
| `verification` | `A` |
| `copyright` | `public-domain` |

不变量：170 条；每篇段号自 01 连续；`vernacular` 非空；`original_clean.length ≥ 2`。

### 3.3 `yuanye.glossary.jsonl` — `yuanye.glossary`

| 字段 | 说明 |
| :--- | :--- |
| `id` | `YYG-001`…`YYG-101`（顺序固定） |
| `work` | `yuanye` |
| `term` / `simplified` / `pinyin` / `category` | 术语（繁体）/ 简体 / 拼音 / 分类 |
| `definition` | 原创释义 |
| `paragraphs` | 锚定的原文段 ID 数组（必须全部可解析） |
| `verification` / `copyright` | `B` / `original-cc` |

### 3.4 `yuanye.figures.jsonl` — `yuanye.figure`

| 字段 | 说明 |
| :--- | :--- |
| `id` | `YYF-<篇拼音>-<三位序>`，如 `YYF-wuyu-001` |
| `work` / `chapter` / `chapter_slug` / `volume` | 归属 |
| `full_title` / `original_caption` / `series_title` / `category` | 图题、原图说明、系列、分类 |
| `original_notes` / `description` | 原注 / 原创形制描述 |
| `local_image` | 相对 `knowledge/` 的图片路径 |
| `image_downloaded` | boolean |
| `license_status` / `source` | 许可说明与来源对象 |
| `verification` / `copyright` | `public-domain-scan` |

不变量：235 条，按篇 `wuyu:11 zhuangzhe:62 langan:100 menchuang:31 qiangyuan:16 pudi:15`；盘上图片 235 张，无缺失无孤儿。

### 3.5 `yuandao.sections.jsonl` — `yuandao.section`

数据源 `knowledge/sources/yuandao/sections.json`（人工撰写），构建时补入固定字段。

| 字段 | 说明 |
| :--- | :--- |
| `id` | `YD-<章>-<节>`，52 条唯一 |
| `work` | `yuandao` |
| `part` | `front`（卷首）/ `chapter`（正文）/ `back`（书末）/ `edition-2025`（新版注记） |
| `chapter_no` / `chapter` / `section_no` | 章号、章题、节号 |
| `edition` | 仅 `YD-10-03` 为 `yuandao-2025` |
| `title` / `title_variants` | 节题（校订后）/ 异文数组（如 `YD-05-02` 的「置」） |
| `topic` | 原创主题定位（1–3 句） |
| `points` | `{ text, source }[]`：**仅限公开资料明确支撑的要点**，`source` 必须在 `sources.json` 中 |
| `coverage` | `public-source`（有公开要点，19 条）/ `outline-only`（仅目录定位，31 条）/ `edition-note`（版次注记，2 条） |
| `sources` | 该节引用的来源 ID 数组 |
| `garden_refs` | 涉及园林名（须在 108 园名中） |
| `yuanye_refs` | 主题对应的《园冶》段 ID（主题映射，非原书引用页码；须可解析） |
| `figure_refs` | `YYF-…` 精确 ID 或 `YYF-<篇>-*` 通配（须至少匹配 1 条图式） |
| `glossary_refs` | `YYG-…`（须可解析） |
| `module_refs` | 模块代码 |
| `compendium_refs` | `src/data/compendium.ts` 数组符号名（如 `SCENERY_TECHNIQUES`） |
| `notes` | 限定语（「未核原书正文」等） |
| `verification` | `{ content: "not-verified-against-book", outline: "verified-public-toc" }` |
| `copyright_status` | 固定 `original-summary-not-book-text` |

版权不变量：每条 `points[].source` 有效；单节 `topic + notes + points[].text` 合计 < 2000 字符；无原书正文。

### 3.6 `general.entries.jsonl` — `general.entry`

数据源 `knowledge/sources/general/entries.json`。

| 字段 | 说明 |
| :--- | :--- |
| `id` | `CNG-001`…（顺序连续，≥10） |
| `work` | `general` |
| `domain` / `title` / `statement` / `detail` | 主题域、标题、一句话结论、展开说明（含限定语） |
| `verification` | `verified`（可追溯到所列来源）或 `framework`（通行框架/编者归纳） |
| `sources` | 来源 ID 数组（须有效） |
| `yuanye_refs` / `glossary_refs` | 可选，《园冶》段号/术语号（须可解析） |
| `module_refs` | 模块代码 |
| `copyright_status` | `original-compilation` |

### 3.7 `backlog.books.jsonl` — `backlog.book`

由 `reading-list.md` 中带 `[S]`/`[A]`/`[B]` 的 41 条解析而来。

| 字段 | 说明 |
| :--- | :--- |
| `id` | `BK-001`…`BK-041` |
| `work` | `backlog` |
| `title` / `author` / `edition` / `date` / `value` | 书目字段（来自清单原文） |
| `grade` | `S` / `A` / `B` |
| `section` | 清单分类名（如「一、古代造园与营造典籍」） |
| `status` | 入库状态（如 `planned`） |
| `modules_text` / `module_refs` | 适用模块原文 / 映射后的模块代码 |
| `copyright_raw` / `copyright_flags` | 版权状态原文 / 结构化标记 |
| `open_sources` | 公开可得来源 URL 数组 |

### 3.8 `gardens.jsonl` — `garden.record`

从 `src/data/gardens*.ts` 抽取的只读副本（不改源数据），字段：`id`（源 slug）、`name`、`pinyin`、`district`、`era`、`foundedYear`、`areaSqm`、`heritageLevel`、`openStatus`、`scale`、`batch`、`isWorldHeritage`、`tier`（`unesco`/`flagship`/`registry`）、`source_file`。共 108 条，`name` 与 `id` 唯一。

### 3.9 `classics.works.jsonl` — `classic.work`（二期）

数据源 `knowledge/sources/open/classics.json`（由 `parse-open.mjs` 从维基文库快照与 `sources/open/global/` 多语言快照离线解析生成），`build.mjs` 只读该文件、不读原始快照。共 28 部（维基文库中文 21 部 + 多语言 7 部）。

| 字段 | 说明 |
| :--- | :--- |
| `id` / `work` | work id（如 `changwuzhi`）；两字段相同 |
| `record_type` | `classic.work` |
| `namespace` | `CWZ` / `XQOJ` / `YLSP` / `GR` / `LYCH` / `FSLJ` / `PS` / `PH` / `FCMP` / `ZWJW` / `TAMY` / `YZHF` / `DJHL` / `WLJS` / `LYQL` / `SHYJ` / `BOT` / `FORT` / `CHAM` / `ATTR` / `WATEL` / `GOTH` / `ZSBJ` / `WMBY`（作品对应条目命名空间） |
| `language` / `script` / `source_kind` | 2026-12-25 新增：语言代码（`zh`/`ja`/`en`/`fr`/`de`，默认 `zh`）/ 文字（`Hani`/`Jpan`/`Latn`，默认 `Hani`）/ 来源类型（`wikisource`｜`global`，默认 `wikisource`） |
| `title` / `author` / `author_name` / `times` / `genre` | 书名、作者、作者名、朝代、门类（如「清玩生活美學」「石譜・賞石」「園記・園林志」） |
| `edition` | 底本说明（如「欽定四庫全書本（維基文庫轉錄，繁體、無標點）」「維基文庫本（頁面標記 Textquality 50%）」） |
| `description` / `scope_note` / `quality_note` | 内容范围、收录边界（是否全书、条数口径）、校对质量说明；可为 `null` |
| `quality_flag` | 质量标记（维基文库页面：《雲林石譜》`"Textquality 50%"`（verification A）；《履園叢話》卷二十 `"Textquality 0%"`（verification B）；《吳門表隱》`"Textquality 25%"`（verification B）；《中吳紀聞》`"Textquality 50%"`；《陶庵夢憶》`"Textquality 50%（湖心亭看雪頁 75%）"`；Internet Archive OCR 3 部（ATTR/WATEL/GOTH）`"OCR 未校勘"`（verification B）；其余 `null`） |
| `divisions` | 分卷/分部数组：CWZ 为 `{ no, label, topic, entry_count }`；XQOJ 为 `{ key, part, chapter_no, chapter, label, slug, entry_count }`；YLSP 为 `{ no, label, entry_count }`；短篇作品为 `[]` |
| `entry_count` / `hanzi_count` / `char_count` | 条目数 / 纯汉字数 / 含标点与标记字元数（与 `classics.entries` 逐条合计一致） |
| `pages` | 来源页数组。维基文库作品：`{ slug, title, pageid, revid, timestamp, sha256, url, oldid_url }`（由 `wikisource/index.json` 投影）；多语言作品（`source_kind: "global"`）：`{ slug, title, site, url, card_url, edition, language, script, retrieved, file, sha256, snapshot_bytes, snapshot_chars, snapshot_lines, license }`（slug = 来源 id，由 `global/index.json` 投影） |
| `skchar` | 仅《長物志》：`{ code_count, occurrences, resolved, substituted, placeholder }`；其余作品 `null` |
| `gaiji` | 2026-12-25 新增，仅《上海遊記》：`{ occurrences: 16, resolved: 2, placeholder: 14 }`（青空文庫外字注記统计）；其余作品 `null` |
| `notes` | 作品级说明数组（如《梅花墅記》编者注移入；《長物志》卷六页脚锚点说明与 SKchar 处理） |
| `license` / `copyright` / `verification` | 许可说明 / `public-domain` / `A`（Textquality 0%/25% 作品与 OCR 未校勘作品标 `B`：《履園叢話》卷二十、《吳門表隱》試點、ATTR / WATEL / GOTH；条目 verification 继承 work） |
| `source_ids` | 对应 `sources.json` 的来源 ID（维基文库 `ws-*`；多语言 `aozora-*` / `pg-*` / `ia-*`；每部 1 条） |

不变量：28 部（`wikisource` 21 / `global` 7；语言 `de/en/fr/ja/zh` 5 种）；`id` 唯一；`entry_count` = 对应条目数；`hanzi_count` / `char_count` 与条目合计一致（拉丁文本 `hanzi_count = 0`）；维基文库作品 `pages[].revid` / `sha256` 与 `wikisource/index.json`（111 页）一致，多语言作品 `pages[].sha256` / `file` 与 `global/index.json`（7 份）一致；`source_ids` 在 `sources.json` 中存在且 `copyright = public-domain`。

### 3.10 `classics.entries.jsonl` — `classic.entry`（二期）

最小可引用单元：一条（《長物志》门类 / 卷首小引）、一小节（《閑情偶寄》`○` 小题或 `===` 植物名）、《雲林石譜》一种石、园记一园或一段；M2 新增：履園叢話一园/一篇一条、浮生六記按空行一段一条、《瓶史》《瓶花譜》一节一条（小序/小引拟题、品花析题）；2026-12-25 新增：7 部中文古籍按卷/则/段/节成条（FCMP 14、ZWJW 222、TAMY 130、YZHF 42、DJHL 87、WLJS 103、LYQL 40）与 7 部多语言作品按节/章/段/脚注成条（SHYJ 21、BOT 7、FORT 3、CHAM 16、ATTR 60、WATEL 3、GOTH 25）；2026-12-26 新增：《遵生八牋》選卷 5 卷 416 条（ZSBJ 卷七 32、卷八 77、卷十四 30、卷十五 77、卷十六 200；卷七、卷十五原页无 = 标题，依原页独立行小題表逐条切分）与《吳門表隱》試點 5 卷 452 条（WMBY 卷一 95、卷二 92、卷三 115、卷四 80、卷五 70；原頁無標題、每空行塊 1 條，`heading: null`、`kind: paragraph`）。共 2356 条。

| 字段 | 说明 |
| :--- | :--- |
| `id` | 按命名空间模式：`CWZ-xx-yyy` / `XQOJ-(JS\|ZZ)-xx-yyy` / `YLSP-xx-yyy` / `GR-<篇>-yyy` |
| `work` / `work_title` | 所属作品 id / 书名 |
| `namespace` | 作品对应命名空间（见 §1；二期 4 个 + M2 4 个 + 2026-12-25 14 个 + 2026-12-26 2 个 ZSBJ、WMBY） |
| `record_type` | `classic.entry` |
| `seq` | 作品内顺序（1..N，连续，与 `work.entry_count` 一致） |
| `kind` | `volume-preface`（CWZ 卷首小引 12 + ZSBJ 2）/ `preface`（序 25）/ `section`（正文 1772）/ `intro`（總述 2）/ `conclusion`（論曰 1）/ `postscript`（跋/後記 5）/ 2026-12-25 新增：`chapter`（BOT 7 + GOTH 1）/ `summary`（FORT 提要 1）/ `note`（FORT 注 [1] 1 + CHAM 脚注 13 + WATEL Note sur l’auteur 1）/ `paragraph`（ATTR 60 + WMBY 452）/ `commentary`（WATEL Remarques 1） |
| `heading` / `heading_source` | 条目标题（门类名/小题/石名/园名等）/ `source`（原文标题）或 `editor`（编者补，如「卷首小引」）；可为 `null` |
| `division` / `division_no` / `division_topic` | 分卷/分部（如「卷一」「居室部·窗欄第二」「卷上」）、序号、主题（如「室廬」）；无则 `null` |
| `chapter` / `part` | 篇章名 / 部名（可为 `null`） |
| `paragraphs` | 正文段落数组（原文照录，繁体/简体依底本，不改字不加标点；维基文库脚注 `{{*|…}}` 转写为 `〔注：…〕`） |
| `hanzi_count` / `char_count` | 纯汉字数 / 含标点字元数 |
| `attribution` | 可选：署名（如《洛陽名園記》序「張琰（字德和，豳國人）」、論曰「李格非」、邵博記、陳瑗跋） |
| `skchar_variants` | 可选数组：`{ code, char, desc }`，`{{SKchar}}` 生僻字还原记录（本字或描述字代录） |
| `skchar_placeholders` | 可选数组：`{ code, desc }`，无法还原的構字式（目前 4 条 5 处，码 2785 `⿰土厈`，正文保留 `〓`） |
| `pua_placeholders` | 可选数组（2026-12-25）：维基文库 `{{PUA|X}}` 私有区字符的 `U+XXXX` 码位记录（《揚州畫舫錄》28 处、《遵生八牋》12 处，正文 `〓` 占位） |
| `gaiji_placeholders` | 可选数组（2026-12-25）：青空文庫外字注記的構字説明（《上海遊記》14 处，正文 `〓` 占位；含第二十節見出し `二十　徐家〓`） |
| `gaiji_resolved` | 可选数组（2026-12-25）：`{ desc, char, codepoint }`，依外字注記码位还原的字（《上海遊記》2 处：`U+8EC3`→軃、`U+5A54`→婔） |
| `source_slug` | 来源页 slug（维基文库作品对应 `wikisource/index.json` 的 `pages[].slug` 与 `<slug>.wikitext`；多语言作品为来源 id，对应 `global/index.json` 的 `sources[].id`） |
| `verification` / `copyright` | `A`（OCR 未校勘作品 ATTR/WATEL/GOTH、Textquality 0%/25% 作品 LYCH/WMBY 与条目为 `B`，继承 work）/ `public-domain` |

不变量：2356 条；每部 `seq` 自 1 连续；`paragraphs` 至少 1 段且每段非空；`source_slug` 均存在于对应 index（维基文库 111 页 / 多语言 7 份）；ID 全局唯一且匹配命名空间正则；`content:classics-counts` 校验纯汉字合计 595672（仅 CJK，拉丁文本 0）；`quality:classics-verification` 校验 Textquality 0%/25% 与 OCR 未校勘作品 verification=B 且条目 verification 继承 work；`content:classics-clean` 校验无残留标记（`［＃` / PG 头尾 / `Project Gutenberg` / `Quaintance` / `{{}}` / `[[]]`）；`content:global-gaiji` 校验外字统计与 `〓` 数一致。

### 3.11 `open.resources.jsonl` — `open.resource`（二期）

数据源 `knowledge/kb/open-sources.json`（人工维护），`build.mjs` 原样投影并加 `record_type` / `work: "open-registry"`。共 22 项（`OR-001`…`OR-022`）。

| 字段 | 说明 |
| :--- | :--- |
| `id` | `OR-001`…`OR-022` |
| `work` / `record_type` | 固定 `open-registry` / `open.resource` |
| `category` | `classic-text`（古籍文本 8）/ `dataset`（数据集 1）/ `website`（网站 10）/ `repo`（开源仓库 3） |
| `title` / `organization` / `url` | 名称、机构、入口 URL |
| `license` / `license_class` | 许可说明原文 / 枚举九值：`public-domain`、`cc0`、`cc-by-sa-4.0`、`cc-by-sa`、`mit`、`gpl-3.0`、`varies-free`、`unclear`、`copyrighted` |
| `status` | `ingested`（已入库）/ `queued`（许可明确、尚未抓取）/ `linked`（仅登记链接，不抓正文）/ `evaluated-not-adopted`（已评估不采用） |
| `evidence` | 本轮核实证据（抓取/HTTP 状态/API 元数据/已作 CNG 来源等） |
| `kb_refs` | 可选：`{ sources?: string[], works?: string[], files?: string[] }`，指向 `sources.json` 来源、work id、本库文件 |
| `repo_meta` | 可选（仅 repo）：`{ stars, forks, pushed_at, created_at, default_branch }` |
| `notes` | 说明与使用限制 |

不变量：22 项；字段完整（`id/category/title/organization/url/license/license_class/status/evidence/notes`）；**只有 `public-domain / cc0 / cc-by-sa-4.0 / cc-by-sa` 四类许可可进入 `ingested` 或 `queued`**（`copyright:open-registry-no-unclear-ingest`）；所有 `kb_refs.sources` / `works` 必须可解析（`open:registry-fields`）；`open:ingested-links` 校验 `ingested` ≥ 4 且 5 项 ingested（OR-001 维基文库 21 部、OR-002 dataset、OR-020 青空文庫、OR-021 Project Gutenberg、OR-022 Internet Archive）覆盖全部 28 部开放典籍作品。

## 4. 索引（`index/*.json`）

| 文件 | 结构 |
| :--- | :--- |
| `search.json` | `{ schema_version, tokenizer: "cjk-bigram+kana-bigram+latin-word-v2", doc_count, docs: [{ id, type, title }], postings: { token: number[] } }`。文档类型（11 种，合计 **3144**，词项 **267977**）：`yuanye.chapter`（15）、`yuanye.paragraph`（170）、`yuanye.glossary`（101）、`yuanye.figure`（235）、`yuandao.section`（52）、`general.entry`（16）、`backlog.book`（41）、`garden.record`（108）、二期新增 `classic.work`（28，id = work id）、`classic.entry`（2356）、`open.resource`（22）。分词（2026-12-25 升级）：中文单字 + 双字 bigram、日文假名单字 + 双字 bigram、拉丁/数字词（先 `foldLatin`：小写 + ß/œ/æ/ø/ł/đ/þ 等展开 + NFD 去组合变音符）；扩展区（CJK Ext-B 等）生僻字暂未纳入倒排。 |
| `crossrefs.json` | `chapter_paragraphs`、`chapter_figures`、`chapter_terms`、`paragraph_terms`、`paragraph_sections`（段→引用它的《园道》节）、`term_paragraphs`、`section_refs`（节→段/图式/术语/园林/模块/图谱数组/解析状态）、`garden_mentions`（园→节/章/段）、`unmatched_garden_tokens`、`counts`；二期新增 `classics`（`{ works: 28, entries: 2356, by_work: {...}, by_kind: {...}, by_language: {zh/ja/en/fr/de: {works, entries, hanzi_count, char_count}}, by_source_kind: {wikisource: 21, global: 7}, source_pages: 118 }`）与 `open_resources`（`{ total: 22, by_status: {...}, by_category: {...} }`），`counts` 增 `classic_works` / `classic_entries` / `open_resources`；三期 M1 新增 `garden_mentions_literal`（园→`{ garden_id, name: { term, count, by_layer, by_tier, hits:[{id,layer,tier,ctx}] }, aliases:[{ alias, normalized, kind, count, by_layer, by_tier, hits, excluded }], excluded:[{ entryId, layer, tier, ctx, reason, rule_index }] }`，只记录有命中或有排除的园）、`garden_literal_counts`（`records_scanned` / `gardens_with_name_hits` / `gardens_with_alias_hits` / `gardens_with_any_hits` / `name_hits` / `alias_hits` / `excluded_hits` / `name_hits_by_layer` / `name_hits_by_tier` / `alias_hits_by_layer` / `alias_hits_by_tier`）、`garden_literal_exclusion_usage`（`[{ index, garden_id, term, entryId, ifContains, hits, reason }]`），`counts` 增 `gardens_with_literal_mentions` / `garden_literal_name_hits` / `garden_literal_alias_hits` / `garden_literal_excluded_hits`。 |
| `gardens.json` | `{ schema_version, total: 108, unesco_nine: string[9], by_batch, by_tier, gardens: [...] }`，每园附 `kb_mentions: { chapters, sections, paragraphs, count, literal: { count, by_layer, by_tier }, alias: { count, by_layer, terms: [{ alias, count, by_layer }] }, excluded }`（编目字段 `paragraphs`/`sections`/`count` 语义与二期一致；`literal`/`alias`/`excluded` 为三期 M1 新增字面子段）。 |
| `citations.json` | `{ schema_version: "1.0.0", kb_version, total: 47, by_status: {...}, by_array: {...}, segment_status: {...}, citations: [citation.record × 47] }`（由 `kb/citations.json` 投影 + 统计；字段见 §5 元数据文件）。 |

## 5. 元数据文件

- **`manifest.json`**：`schema_version`、`kb_version`（`2.7.0-phase3`）、`generated_by`、`deterministic: true`、`inputs`（175 个文件+sha256，含维基文库原始快照 111 wikitext + 多语言快照 7 txt + index.json + skchar-map.json、classics.json、wikidata-gardens.json、open-sources.json、citations.json、garden-aliases.json、data/trad2simp.tsv；三期 M3 新增 7 个输入 `backlog-progress.json` / `collations.json` / `collations-review.json` / `image-sources.json` / `anatomy-map.json` / `design-motifs.json` / `poetic-quote-sources.json` + `sources/open/collation/` 5 页快照 + `index.json`）、`outputs`（21 个：路径+字节数+sha256；三期 M1 新增 `index/citations.json`、`generated/citations.report.md`）、`counts`（一期计数 + 二期 `classic_works: 28`、`classic_entries: 2356`、`classic_hanzi: 595672`、`classic_by_work`、`classic_by_kind`、`classic_by_language`、`classic_by_source_kind`、`classic_global_snapshots: 7`、`open_resources: 22`、`open_resources_by_status`、`open_resources_by_category` + 三期 M1 `citations_total: 47`、`citations_by_status`、`citations_by_array`、`citation_segment_status`、`garden_aliases: 62`、`garden_alias_gardens: 50`、`garden_alias_exclusions: 30`、`garden_literal_name_hits: 590`、`garden_literal_alias_hits: 13`、`garden_literal_excluded_hits: 44`、`gardens_with_literal_mentions: 23` + 三期 M3 `backlog_by_status: {backlog: 35, ingested: 6}`、`backlog_ingested: 6`、`collations_total: 3`、`collation_snapshots: 5`、`image_sources_total: 5`、`anatomy_map_layers: 6`、`anatomy_map_parts: 4`、`anatomy_map_kinds: 31`、`anatomy_map_anchors: 126`、`design_motif_lattice: 10`、`design_motif_paving: 7`、`design_motif_anchors: 49`、`design_motif_studio_quotes: 2`、`poetic_quote_sources_entries: 0`）、`yuanye_totals`（`original_hanzi: 12189`、`original_chars: 15383`）、`warnings`（数组，正常为 0）。无时间戳。
- **`citations.json`**（三期 M1，人工维护）：`{ schema_version: "1.0.0", kb_version: "2.7.0-phase3", scope, method, status_definitions: {verbatim, partial, adapted, editorial, unresolved}, segment_status_values: ["verbatim","adapted","editorial","unresolved"], revision_notes: string[], citations: [citation.record × 47] }`。每条 `citation.record`：`{ id: "CIT-001".."CIT-047", target: { kind: "compendium.item", array, array_label, ref, label, field }, quote, attribution_claim: string|null, status, verified: boolean, segments: [{ text, status, kb_refs: string[] }], kb_refs: string[], attribution_note }`。不变量：`quote` 与 `src/data/compendium.ts` 对应字段逐字一致；`segments` 按序完整覆盖 `quote` 正文 CJK（`normCjk`）；verbatim 段在 `kb_refs` 条目原文归一后子串命中；adapted 段无完整子串但最长连续重合 ≥ 8 字且 `kb_refs` 非空；editorial/unresolved 段 `kb_refs` 为空；`kb_refs` = 分段并集；`status` 推导（全 verbatim→verbatim；含 verbatim→partial；含 adapted→adapted；含 unresolved→unresolved；否则 editorial）；`verified = (status === "verbatim")`；`attribution_note` 非空。当前分布：verbatim 1 / partial 11 / adapted 1 / editorial 34 / unresolved 0（分段 verbatim 15 / adapted 6 / editorial 48 / unresolved 0，共 69 段；2026-12-26 修订：CIT-028、CIT-035 改写为逐字引《长物志》原文，原 2 条 unresolved 改判 partial）。
- **`garden-aliases.json`**（三期 M1，人工维护）：`{ schema_version: "1.0.0", kb_version, description, kinds: ["historical-name","alternate-name","institution-name"], counts: { aliases: 62, gardens_with_alias: 50, exclusions: 30, landmark_exclusions: 12 }, aliases: [{ garden_id, garden_name, alias, normalized, kind, evidence: "src/data/gardens*.ts:<line>", note, verification: "A" }], mention_exclusions: [{ garden_id, garden_name, term?, entryId?, ifContains?, reason }] }`。不变量：`normalized = normCjk(alias)` 且 ≥ 2 字；别名不与任何 108 园正名相同、不与其他园别名重复；`evidence` 行存在且该行包含该别名；每条排除规则至少命中 1 处（否则 `kb:build` warning / `kb:audit` FAIL），`entryId` 若存在须可解析到语料。另：3 部非苏州对照作品（`yangzhou-huafanglu` / `wulin-jiushi` / `dongjing-menghualu`）按口径（2026-12-25 用户接受，非苏州、供比较参照、不計入 108 園覆蓋）由 `lib.mjs` 的 `GARDEN_SCAN_EXCLUDED_WORKS` 在 `buildLiteralRecords` 中整部排除，不进入 108 园字面提及（`garden_mentions_literal` / `GARDEN_KB_LINKS`）与景点出处（`LANDMARK_KB_LINKS`）扫描；其语料条目、检索与目录仍全量保留。
- **`data/trad2simp.tsv`**（三期 M1）：3 行 `#` 注释头 + 3221 行 `繁<TAB>简`（OpenCC TSCharacters 首候选，Apache-2.0），仅用于 `normCjk` / `toSimpFull` 匹配归一化，不用于 UI 转写。
- **导出层 `src/data/kb.generated.ts`**（三期 M1 F0，生成物，勿手改）：由 `tools/export.mjs` 生成（126,573 B；`--check` 逐字节校验），类型契约在 `src/types/kb.ts`。导出常量：`KB_META`（`{ kbVersion, schemaVersion, generatedBy, deterministic, counts }`）、`KB_ENTRY_TITLES`（437 个条目 id → 编号+标题）、`KB_QUOTE_TEXT`（51 个条目原文，YY 取 `original_clean`、典籍取 `paragraphs.join("\n")`）、`COMPENDIUM_CITATIONS`（47 条，key = compendium item id → `{ id, status, entryIds, attributionClaim, note, segments: [{ status, text, entryIds }] }`）、`GARDEN_KB_LINKS`（26 园，key = 园名 → `{ gardenId, curated: string[], literal: { original, editorial }, alias: [{ term, original, editorial }] }`）、`LANDMARK_KB_LINKS`（88 个景点，key = `${gardenId}:${landmarkName}` → `{ original, editorial }`）。无时间戳，重复运行字节一致。
- **视图导出层 `src/data/kb.views.generated.ts`**（三期 M3 F3/F4，生成物，勿手改）：由 `tools/export.mjs` 同时生成（76,516 B；`--check` 对两份导出逐字节校验），类型契约 `KbViewsMeta` / `KbAnatomyMap` / `KbMotifMap` / `KbStudioQuote` / `KbPoeticQuoteSource` 在 `src/types/kb.ts`。导出常量：`KB_VIEW_META`（`counts`：`entryTitles: 99`、`texts: 99`、`anatomyLayers: 6`、`anatomyParts: 4`、`anatomyKinds: 31`、`motifLattice: 10`、`motifPaving: 7`、`studioQuotes: 2`、`poeticQuoteSources: 0`）、`KB_VIEW_ENTRY_TITLES`（99 个被锚定条目 id → 标题）、`KB_VIEW_TEXTS`（99 条 KB 原文/图式描述；YY 取 `original_clean`、典籍取 `paragraphs.join("\n")`、图式 YYF 取 `description`（编者编目，非原典文字））、`ANATOMY_KB_MAP`（`{ layers, parts, kinds }`，值均为 `KbAnchorRef[] = [{ id, relation: 'direct'|'related', note }]`，126 条锚点）、`MOTIF_KB_MAP`（`{ lattice, paving }`，49 条锚点）、`STUDIO_QUOTES`（`[{ entryId, note }]`，2 条已核《园冶》原文句）、`POETIC_QUOTE_SOURCES`（key = 机位 `poeticQuote` 原文 → `{ entryId, note? }`，仅登记逐字可核命中；M3 扫描 0 命中，故为空对象 `{}`）。口径：`relation: 'related'` 的 `note` 须含「相关/非专述/批评」，UI 必须在摘要行标「相关」并展示说明；`direct` 方可作为直接依据展示。
- **`sources.json`**：`{ schema_version: "2.0.0", accessed, note, sources: [{ id, kind, title, author?, publisher?, date?, url?, isbn?, copyright, in_kb, verification, pages?, price?, notes?, full_text_status?, edition?, license? }] }`，共 **47** 条（一期 19 条 + 二期维基文库 `ws-*` 8 条 + 三期 M2 `ws-*` 4 条 + 2026-12-25 新增 7 条 `ws-*` + 7 条多语言 `aozora-*` / `pg-*` / `ia-*` + 2026-12-26 新增 2 条 `ws-*`（`ws-zunsheng-bajian`、`ws-wumen-biaoyin`），`kind: "open-classic-text"`，`copyright: "public-domain"`，`verification: "A"` 或 `"B"`（OCR 未校勘 3 条），`edition` / `license` / `in_kb` 记录底本与快照位置）。`yuandao-2012.full_text_status` 必须含「未收录」。
- **`open-sources.json`**（二期，人工维护）：`{ schema_version: "2.0.0", updated, note, status_definitions: { ingested, queued, linked, evaluated-not-adopted }, license_classes: { public-domain, cc0, cc-by-sa-4.0, cc-by-sa, mit, gpl-3.0, varies-free, unclear, copyrighted }, resources: [{ id, category, title, organization, url, license, license_class, status, evidence, kb_refs?, repo_meta?, notes }] }`，共 22 项。
- **`modules.json`**：`{ schema_version, updated, project, note, modules: [{ code, name, views[], data_files[]?, kb_inputs[], upgrade_hooks[] }], compendium_arrays: [{ symbol, file, line, count, kb_sources? }], garden_crosswalk, integration_paths, open_sources }`。`kb_inputs` 二期追加经典层映射；`integration_paths` 为四阶段数组（一期已完成 / 二期本轮 / 下一期建议 / 后续）；`open_sources` 为 `{ registry, corpus, classics_works, classics_entries, desc }`。行号基线 `main@1a69284`。
- **`ontology.json`**：`{ schema_version, kb: { name, slug, version: "2.7.0-phase3", scope, layers[] }, namespaces[]（35：M1 新增 CIT；M2 新增 LYCH/FSLJ/PS/PH；2026-12-25 新增 FCMP/ZWJW/TAMY/YZHF/DJHL/WLJS/LYQL/SHYJ/BOT/FORT/CHAM/ATTR/WATEL/GOTH；2026-12-26 新增 ZSBJ、WMBY）, relations[]（20：新增 4 条引文/别名关系）, module_codes[], verification_levels[] }`。
- **`backlog-progress.json`**（三期 M3，人工维护）：`{ schema_version: "1.0.0", description, coverage_values: { full, partial }, entries: [{ bk, status: "ingested", works: string[], coverage, note, collation_refs?: string[] }] }`，6 条（BK-001《長物志》277 条、BK-002《閑情偶寄》居室部/種植部 110 条、BK-006《雲林石譜》118 条 + collation_refs OR-003、BK-009《洛陽名園記》23 条 + OR-004、BK-010《滄浪亭記》蘇舜欽 4 条 + 歸有光 2 条 + OR-005、BK-013《吳興園林記》36 条）。不变量：`bk` 唯一且存在于 `corpus/backlog.books.jsonl`；`status` 必须为 `ingested` 且与 corpus 一致；`coverage ∈ coverage_values`；`works` 均存在于 `corpus/classics.works.jsonl` 且与 corpus `ingested_works` 完全一致；`note` 与 corpus `ingested_note`、`collation_refs` 与 corpus `collation_refs` 完全一致；未列入的 35 条不得带入库字段。
- **`collations.json`**（三期 M3，由 `tools/collate-open.mjs` 离线确定性生成，勿手改）：`{ schema_version: "1.0.0", description, generated_by, inputs[8], collations: [collation.record × 3] }（第 8 个输入为人工复核 `knowledge/kb/collations-review.json`）`。每条 `collation.record`：`{ id: "COL-001".."COL-003", or_id: "OR-003"|"OR-004"|"OR-005", work_ids: string[], main_edition, collation_edition, method, snapshots: [{ slug, volume, revid, sha256 }], stats: { main_entries, snapshot_sections, matched, matched_exact, matched_contain, matched_content_similarity, identical_after_norm, identical_ids, differing, main_unmatched, snapshot_unmatched, main_cjk_chars, snapshot_cjk_chars, avg_dice, avg_lcs_ratio }, examples[9], main_unmatched: [{ id, heading }], snapshot_unmatched: [{ heading, volume }], conclusion, replaced_main_text: false, manual_review: { reviewed_on, reviewer, col_id, verdict, scope, recomputed, checks, findings, residual_risk } }`。快照本体在 `knowledge/sources/open/collation/`（5 个 `.txt` + `index.json`，独立于维基文库 111 页索引）。不变量：快照 sha256/revid 与 index 一致；`or_id` 存在于 `open-sources.json` 且 `status: "evaluated-not-adopted"`、`collation_record` 互相指向；`work_ids` 均存在；`matched = identical_after_norm + differing` 且 `matched > 0`；`conclusion` 非空；`replaced_main_text: false`（对校只登记不替换主本）；每条含 `manual_review`（由 `collations-review.json` 合并，`reviewed_on` / `reviewer` / `verdict` ∈ `pass`|`pass_with_caveats`|`fail` / `checks` / `findings`）；2026-12-26 复核 3 条 verdict 均 `pass`，复核者为 AI 助手只读复算 + 逐条人工审读（非人类校勘专家）。
- **`image-sources.json`**（三期 M3，人工维护）：`{ schema_version: "1.0.0", description, registration_date, metadata_source, verification_note, entries: [{ id: "IMG-001".."IMG-005", bk: "BK-033".."BK-037", title, artist, date, medium, holdings: [{ institution, collection, accession_no }], original_copyright, digital_reuse, urls: string[], image_downloaded: false, verified_on, verified_status, notes }] }`。不变量：`id` 为 IMG-001..005 且 `bk` 依次对应 BK-033..037（存在于 backlog）；字段齐备、`holdings` 完整、`urls` 为 https；`image_downloaded` 必须为 `false`；每条须含 `verified_on` 与 `verified_status`（`confirmed` / `corrected` / `partially-verified` / `unverified`）；`verification_note` 须说明逐条核验程度与未核实项（2026-12-26 联网复核：IMG-004 confirmed、IMG-005 corrected、IMG-001/002/003 partially-verified）；不下载古画大图（`image_downloaded: false`）。
- **`anatomy-map.json`**（三期 M3，人工维护）：`{ schema_version: "1.0.0", description, relation_definitions: { direct, related }, layers: { terrain..flora: anchor[] }, parts: { roof|timber|lattice|foundation: anchor[] }, kinds: { <ElementKind>: anchor[] } }`，anchor = `{ id, relation: "direct"|"related", note }`。6 层 / 4 构件 / 31 形制，共 126 条锚点；`stone_boat`（石舫）无原典锚点未映射。不变量：键集合合法（layers 覆盖 6 层、parts 覆盖 4 构件、kinds 为 35 个 ElementKind 之一且映射数 ≥30）；锚点 `id` 均可解析到语料且同组不重复；`note` 非空；`relation: "related"` 的 `note` 须含「相关/非专述/批评」；`ARCHITECTURE_TYPOLOGIES` 11 个代表形制中未映射项仅允许 `stone_boat`；manifest 计数（6/4/31/126）一致。
- **`design-motifs.json`**（三期 M3，人工维护）：`{ schema_version: "1.0.0", description, relation_definitions, lattice: { <LATTICE_MOTIFS id>: anchor[] }, paving: { <PAVING_PATTERNS id>: anchor[] }, studio_quotes: [{ entry_id, note }] }`，漏窗 10 式 + 铺地 7 式共 49 条锚点，评语 2 条（`YY-01-03` 興造論、`YY-02-01` 園說，须为《园冶》原文段且逐字可核）。不变量：key 与 `src/data/compendium.ts` 的 `LATTICE_MOTIFS` / `PAVING_PATTERNS` id 一一对应；锚点 `id` 可解析；`note` 非空；related 时含「相关/非专述/批评」；manifest 计数（10/7/2）一致。
- **`poetic-quote-sources.json`**（三期 M3，人工维护）：`{ schema_version: "1.0.0", description, match_rule, scan_record: { scanned_on, source, viewpoints_total: 437, quotes_with_poeticQuote: 386, unique_quotes: 381, quotes_scanned: 386, exact_substring_hits: 0, longest_common_substring_min_chars: 0, note }, entries: [{ quote, entry_id, note? }] }`。本轮只读扫描全部机位 `poeticQuote`：`scan_record` 为蓝图机位口径（`generateBlueprintForGarden`，437 机位 / 386 条 / 唯一 381）；另一套为 `garden.scenicViewpoints`（`GardenExperienceView` 实际读取，329 机位 / 307 条 / 唯一 307，与 2026-12-22 调研报告一致），两套并存、非新旧替代（交集 263、garden 独有 44、blueprint 独有 118）。两套 `normCjk` 逐字命中均为 0 条，`entries: []`；5 字滑窗（2026-12-26 重算）blueprint 集 3 条 / 4 窗口、garden 集 6 条 / 9 窗口、并集 425 条中 7 条 / 11 窗口（均未达逐字命中）。仅逐字可核命中者可登记，不硬凑。不变量：`scan_record` 口径与代码复算一致；0 命中时 `entries` 必须为空；`entries` 存在时 `normCjk(quote)` 须为 `entry_id` 原文归一化文本的子串且 `entry_id` 可解析。
- **`source-evaluations.md`**（三期 M3，人工维护，非 JSON）：二批开放典籍源评估文档——评分口径（PD/可切分/主题相关 各 0–2 分，门槛三项 ≥1 且总分 ≥4，主题 0 一律不入库）、9 部候选源（陶庵夢憶、遵生八牋、揚州畫舫錄、武林舊事、吳郡志、吳門表隱、東京夢華錄、帝京景物略、廣羣芳譜）的维基文库元数据表（revid / root 字节 / 子页数 / 子页字节 / Textquality / categories，来自 2026-12-25 API 元数据复核，未逐页抓正文）、逐部评估与 M4 排序结论；本轮 9 部均不入库（不改 corpus 与 open-sources.json）。§五为 2026-12-25 事后对账：M4 实际入库其中 4 部（陶庵夢憶、揚州畫舫錄、武林舊事、東京夢華錄；其中 3 部偏離 M3 门槛/建议），5 部仍未入库；§5.4 统一核验层级口径（仅 Textquality 0%/25% 与 OCR 未校勘标 B，其余 A）；§5.6（2026-12-26）补记《遵生八牋》选卷 5 卷已入库（ZSBJ 416 条），§5.7（2026-12-26）补记《吳門表隱》試點 5 卷已入库（WMBY 452 条），仍未入库者 3 部（吳郡志、帝京景物略、廣羣芳譜）。

## 6. 审计不变量摘要（92 项，见 `tools/audit.mjs`）

- **计数（8）**：`counts:{yuanye,expected,yuandao,general,backlog,gardens,classics,open-resources}`；`yuanye = 15/170/101/235`、`yuandao ≥ 47`、`general ≥ 10`、`backlog ≥ 30`、`gardens = 108`、`classics = 28 部（wikisource 21 / global 7）/ 2356 条 / 595672 汉字`、`open-resources = 22`。
- **ID（14）**：`ids:{paragraphs-unique,paragraphs-continuous,chapters,glossary,figures-unique,figures-continuous,yuandao-unique,general,backlog,gardens-unique}`；二期 `ids:{classics-unique,classics-pattern,classics-sequence,classics-seq-per-work}`（28 部 ID 模式，FLAT 列表含 FCMP/ATTR）。
- **内容（8）**：`content:{paragraphs-original,paragraphs-vernacular,chapter-paragraph-links,readme-chapter-table}`；二期 `content:{classics-entries,classics-counts,classics-work-totals}`；三期 M2 `quality:classics-verification`（Textquality 0%/25% 与 OCR 未校勘作品 work/条目 verification=B，其余 A）；2026-12-25 `content:classics-clean`、`content:global-gaiji`、`quality:classics-ocr`。
- **引用（8）**：`refs:{glossary-paragraphs,examples-paragraphs,collation-paragraphs,yuandao,general,module-codes}`；二期 `refs:{classics-sources-pages,wikisource-snapshots}`（21 部维基文库作品 111 页 revid/sha256 与 index 一致；111 快照 sha256 与 index 一致）；2026-12-25 `refs:global-snapshots`（7 份多语言快照 sha256/bytes 与 `global/index.json` 一致并登记为输入）。
- **开放层（5）**：`open:{wikidata-gardens,registry-fields,ingested-links}`（3 项；`ingested-links` 要求 5 项 ingested 覆盖全部 28 部作品）与 `index:{crossrefs-classics,classics-search-docs}`（2 项）。
- **图式/索引（4）**：`figures:images-exist`、`index:{search-docs,gardens,crossrefs}`。
- **版权/隔离（11）**：`copyright:{yuandao-not-fulltext,yuandao-points-sourced,yuandao-unverified-flag,yuandao-no-book-verbatim}`、`copyright:{classics-public-domain,classics-license-recorded,open-registry-no-unclear-ingest}`、`privacy:{private-ignored,private-only-readme-tracked,private-yuandao-scan,build-excludes-private}`。
- **manifest（2）**：`manifest:output-hashes`（21 个输出）、`manifest:phase2-outputs`（5 个二期输出）。
- **覆盖（3）**：`coverage:{yuandao,yuandao-9-chapters}`（`public-source ≥ 8`、`outline-only ≥ 10`，第 1–9 章均有 `part === "chapter"` 条目）、`coverage:classics`（28 部 / 2356 条 / 5 种语言）。
- **信息项（1）**：`crossrefs:garden-unmatched-info`（6 个非 108 园/复合 token）。
- **三期 M1（12）**：
  - `citations:{coverage,ids-unique,targets-exist,kb-refs-resolve,kb-refs-verification,status-distribution}`（47 条；逐条与 `src/data/compendium.ts` 比对、分段复算 verbatim 子串 / adapted LCS≥8 非子串 / 按序覆盖 / status 推导 / `verified` / note；`index/citations.json` 与 `manifest.counts` 三处一致）；
  - `garden-aliases:{valid,exclusions}`（62 条 / 50 园 / 30 规则；正名冲突与重复检查、`evidence` 行号与内容校验；排除规则全部命中且重算一致，共排除 44 处）；`landmark-exclusions:valid`（12 条景点误配规则全部命中并剔除）；
  - `index:gardens-literal`（重算 `buildLiteralIndex` 与 `crossrefs.json` / `gardens.json` / `manifest.counts` 一致：正名 590 / 别名 13 / 44 排除 / 23 园命中 / 扫描 2868 条记录〔3 部对照作品 232 条按口径不参与〕；108 园编目 `count = paragraphs + sections` 不受影响）；
  - `manifest:phase3-outputs`（3 个新输入 + 2 个新输出已登记；`kb_version = KB_VERSION`（当前 `2.7.0-phase3`））；
  - `export:in-sync`（`src/data/kb.generated.ts` 与 `renderKbGenerated()` 逐字节一致）。
- **三期 M3（10）**：
  - `schema:single-doc`（`kb-schema.md` 单一文档：1 个 H1、无重复标题、≥7 节、同时含 `KB 2.7.0-phase3` 与 `kb-schema 2.0.0`）；
  - `backlog:reconciliation`（`backlog-progress.json` 6 条 ↔ `corpus/backlog.books.jsonl` 的 status / coverage / ingested_works / ingested_note / collation_refs 一致；未列入条目不写入库字段）；
  - `backlog:status-summary`（状态分布 `{ingested: 6, backlog: 35}` 与 manifest / `kb-stats.md` 一致）；
  - `collation-snapshots:hash`（`sources/open/collation/` 5 页快照 sha256 与 `index.json` 一致，独立于 wikisource 111 页索引）；
  - `collations:valid`（3 条对校记录字段完整、对齐数自洽、`replaced_main_text: false`、OR 状态与 `collation_record` 互指、每条含 `manual_review`（`reviewed_on` / `reviewer` / `verdict` / `checks` / `findings`，verdict ∈ pass|pass_with_caveats|fail））；
  - `image-sources:valid`（5 条古画元数据登记，BK 引用可解析、`image_downloaded: false`、逐条 `verified_on` / `verified_status` 与复核说明（2026-12-26 联网复核，部分条目仍有未核实项））；
  - `anatomy-map:valid`（6 层 / 4 构件 / 31 形制锚点全部可解析且同组不重复、`related` note 含「相关/非专述/批评」、`ARCHITECTURE_TYPOLOGIES` 11 形制中未映射项仅 `stone_boat`、`kb-stats.md` 统计「锚点 126 条」一致）；
  - `design-motifs:valid`（漏窗 10 / 铺地 7 与 compendium id 一一对应、锚点可解析、related note 合规、评语 2 条 entry 存在）；
  - `poetic-quote-sources:valid`（扫描记录口径 437/386/381/0 与 `entries` 自洽，登记 0 条）；
  - `manifest:m3-inputs`（7 个新输入 + collation 快照 5 页 + index 已登记，`kb_version = KB_VERSION`）。
  - `export:in-sync` 在 M3 起同时校验 `kb.generated.ts` 与 `kb.views.generated.ts` 两份导出。
- **全球化擴建（2026-12-25，新增 6 项）**：
  - `classics:multilingual`（28 部 = wikisource 21 + global 7；语言 de/en/fr/ja/zh；多语言作品 pages = source_ids 且快照均已登记；`manifest.counts.classic_by_language` 与 `crossrefs.classics.by_language` 与重算一致；`search.tokenizer` 含 kana-bigram / latin-word）；
  - `refs:global-snapshots`（7 份多语言快照 sha256/bytes 与 `global/index.json` 一致、`license: public-domain`、已登记 manifest.inputs）；
  - `content:classics-clean`（2356 条均无残留 `［＃` / `底本：` / `入力：` / `校正：` / `*** START OF` / `Project Gutenberg` / `Transcriber` / `Quaintance` / `{{}}` / `[[]]`）；
  - `content:global-gaiji`（《上海遊記》外字 16 = 还原 2 + `〓` 占位 14，与条目 `gaiji_placeholders` / `gaiji_resolved` 及正文 `〓` 数一致）；
  - `quality:classics-ocr`（3 部 OCR 未校勘作品 ATTR / WATEL / GOTH 的 work 与全部条目均 verification B）；
  - `manifest:m4-inputs`（`global/index.json` + 7 快照登记为输入，`kb_version = KB_VERSION`）。

## 7. 版本演进约定

- `schema_version` 主版本号变更才允许破坏性改字段；新增字段须在 `build.mjs` 中给默认值并更新本文件。
- 新增命名空间须先登记 `ontology.json.namespaces`，再在 `build.mjs` 输出并在 `audit.mjs` 增加计数/ID/引用校验。
- 二期（`2.1.0-phase2`）按此约定执行：`schema_version` 保持 `2.0.0`，只做新增（6 命名空间、4 关系、3 语料、2 索引汇总、5 输出清单项）；`KB_VERSION` 与 `ontology.kb.version` 同步为 `2.1.0-phase2`。
- 三期 M1（`2.2.0-phase3`）按同约定执行：`schema_version` 保持 `2.0.0`，只做新增（1 命名空间 CIT、4 关系、`citations.json` / `garden-aliases.json` / `trad2simp.tsv` 输入、`index/citations.json` / `generated/citations.report.md` 输出、crossrefs/gardens 新字段、导出层 `src/data/kb.generated.ts`）；`KB_VERSION` 与 `ontology.kb.version` 同步为 `2.2.0-phase3`（M2 升至 `2.3.0-phase3`，M3 升至 `2.4.0-phase3`）。后续修订引文文案前须先改 `citations.json` 的 `quote` 与分段，再 `kb:build` → `kb:export` → `kb:audit`。
- 三期 M3（`2.4.0-phase3`）同为向后兼容新增：`schema_version` 保持 `2.0.0`；新增 6 个人工维护输入（`backlog-progress.json` / `image-sources.json` / `anatomy-map.json` / `design-motifs.json` / `poetic-quote-sources.json` + 生成物 `collations.json`）、对校快照目录 `sources/open/collation/`、第二导出层 `src/data/kb.views.generated.ts`、10 项审计（§6）；`KB_VERSION`、`ontology.kb.version`、`citations.json` / `garden-aliases.json` 的 `kb_version` 同步为 `2.4.0-phase3`。
- 全球化擴建（`2.5.0-phase3`，2026-12-25）同为向后兼容新增：`schema_version` 保持 `2.0.0`；新增 7 部中文古籍（维基文库 71 页）与 7 部多语言公有领域作品（`sources/open/global/` 7 份快照 + `index.json`）、14 个命名空间、`language`/`script`/`source_kind`/`gaiji` 字段与 `pua_placeholders`/`gaiji_placeholders`/`gaiji_resolved`、`foldLatin` 分词升级、OR-020..022、6 项审计（§6）；`KB_VERSION`、`ontology.kb.version`、`citations.json` / `garden-aliases.json` 的 `kb_version` 同步为 `2.5.0-phase3`。
- 續補《遵生八牋》選卷（`2.6.0-phase3`，2026-12-26）同为向后兼容新增：`schema_version` 保持 `2.0.0`；新增 5 页维基文库快照与 1 部中文古籍（ZSBJ 416 条）、命名空间 ZSBJ（33 → 34）、`ws-zunsheng-bajian` 来源（45 → 46）、OR-001 更新、CIT-003 復核修訂（`ZSBJ-07-010`）；`KB_VERSION`、`ontology.kb.version`、`citations.json` / `garden-aliases.json` 的 `kb_version` 同步为 `2.6.0-phase3`。
- 續補《吳門表隱》試點（`2.7.0-phase3`，2026-12-26）同为向后兼容新增：`schema_version` 保持 `2.0.0`；新增 1 页维基文库快照（`wumen-biaoyin`，单页 20 卷本取卷一至卷五）与 1 部中文古籍（WMBY 452 条，`Textquality 25%` → B）、命名空间 WMBY（34 → 35）、`ws-wumen-biaoyin` 来源（46 → 47）、OR-001 更新至 21 部 111 页、`garden-aliases.json` 园名排除 24 → 30 条（WMBY 6 条）；`KB_VERSION`、`ontology.kb.version`、`citations.json` / `garden-aliases.json` 的 `kb_version` 同步为 `2.7.0-phase3`。
- 开放资源对校（M3 已执行 OR-003/004/005）：`node knowledge/kb/tools/fetch-open.mjs --only=collation` 抓 5 页 → `node knowledge/kb/tools/collate-open.mjs` 重生成 `kb/collations.json` → 更新 `open-sources.json`（`status: evaluated-not-adopted` + `collation_record`）→ `kb:build` → `kb:audit`。对校只登记差异，不替换主本；新版本如要替换主本须另立评估并改 `replaced_main_text` 校验。
- 升级《园道》条目为「已核原书」需另立 `verification.content = "verified-against-book"` 并同步修改 `audit.mjs` 的 `copyright:yuandao-unverified-flag`（仅在合法取得原书并人工核对后）。
- 开放典籍层后续扩展（`queued` 的 OR-003 四庫本《雲林石譜》對校、OR-004《洛陽名園記》四庫本、OR-005《震川先生集》卷十五）：在 `fetch-open.mjs` 的 `WIKISOURCE_PAGES` 增页 → `parse-open.mjs` 支持新作品/对校 → `sources.json` / `open-sources.json` / `ontology.json` 登记 → `build.mjs` / `audit.mjs` 增校验。
