# 知识库 v2 引擎（knowledge/kb/）· KB 2.7.0-phase3

`knowledge/kb/` 是「中国园林·苏州园林知识库」的**机器可读层**：把 `knowledge/sources/` 下的人读文献（《园冶》原典、图式与术语；《园道》公开层条目；中国园林总论；开放典籍层维基文库公有领域古籍）与 `kb/open-sources.json` 的开放资源登记，编译成语料（JSONL）、索引（JSON）、统计与覆盖报告，并提供零依赖的构建 / 审计 / 查询 / 导出工具。

> 零依赖：构建/审计/查询/导出工具仅使用 Node.js 内置模块（`fs` / `path` / `crypto` / `child_process`），要求 Node ≥ 18（本机 v24.14.1）。`knowledge/kb/` 本身不参与 Vite 打包；被前端消费的是两份导出层：`src/data/kb.generated.ts`（由 `export.mjs` 生成，`src/types/kb.ts` 定义类型，compendium 视图 `CitationQuote.tsx`、档案 `KnowledgeCitation.tsx` 读取）与 `src/data/kb.views.generated.ts`（同由 `export.mjs` 生成，F3/F4 视图映射：拆解 / 纹样铺地与工坊评语 / 机位出处，`KbRefList.tsx`、`DeconstructPanel.tsx`、`PropertyInspector.tsx`、`ElementPalette.tsx`、`GardenExperienceView.tsx` 读取）。
>
> 版本：`ontology.kb.version = manifest.kb_version = "2.7.0-phase3"`；`schema_version` 仍为 `2.0.0`（二期、三期均为向后兼容的**新增**：新命名空间、新语料、新索引字段，未改既有字段语义）。三期 M1 增补：引文核验登记 `citations.json`（47 条）、园名别名表 `garden-aliases.json`（62 条）+ 字面提及索引、导出层 `kb:export`、compendium 引文双轨渲染。三期 M2（2026-12-23）增补：开放典籍 4 部 138 条（履園叢話卷二十 LYCH 57 条、浮生六記卷二/卷四 FSLJ 59 条、瓶史 PS 13 条、瓶花譜 PH 9 条），并修复 parse-open 将 `-{云}-` 单字转换标记整段删除的 bug（回补 13 个「云」字）。三期 M3（2026-12-25）增补：修复 `schema/kb-schema.md` 重复副本损坏并加 `schema:single-doc` 守卫、拓展书目对账 `backlog-progress.json`（6 条已入库）、OR-003/004/005 对校快照 `sources/open/collation/`（5 页）与 `collations.json`（COL-001/002/003，只登记不替换主本）、古画元数据登记 `image-sources.json`（5 条，不下载图像）、拆解映射 `anatomy-map.json`（126 锚点）、纹样铺地与评语 `design-motifs.json`（含漏窗 10 / 铺地 7 / 评语 2）、机位引文扫描 `poetic-quote-sources.json`（0 命中，`entries: []`）、二批源评估 `source-evaluations.md`、第二导出文件 `kb.views.generated.ts`；审计 76 → **86 项**。2026-12-25 全球化擴建（`2.5.0-phase3`）增补：新增 7 部中文古籍（维基文库 71 页，累计 19 部 1353 条 / 105 页）与 7 部多语言公有领域全文（青空文庫《上海遊記》日文 1 部、Project Gutenberg 英文 3 部、Internet Archive OCR 法文 2 部/德文 1 部，共 135 条；快照 `sources/open/global/` 7 份 + `index.json`）、14 个命名空间、`language`/`script`/`source_kind`/`gaiji` 与 `pua_placeholders`/`gaiji_placeholders`/`gaiji_resolved` 字段、`tokenize` 升级（假名二元组 + `foldLatin` 拉丁变音折叠）、OR-020..022、6 项审计（§12）；开放典籍合计 26 部 1488 条（5 种语言）、审计 86 → **92 项**。 2026-12-26《遵生八牋》選卷增補（`2.6.0-phase3`）：新增 1 部中文古籍 5 卷（維基文庫 5 頁，累計 20 部 1769 條 / 110 頁；多語言 7 部 135 條不變），開放典籍合計 **27 部 1904 條**（5 種語言、純漢字 567986 / 含標點字元 1070104），新增 `ZSBJ` 命名空間（本體 33 → 34）、`sources.json` 45 → 46 條（`ws-zunsheng-bajian`）、OR-001 更新至 20 部 110 頁；`PUA` 佔位 12 處（11 條）；citations 復核修訂（CIT-003 增列 `ZSBJ-07-010`，CIT-002/012/025/031/032 mention 更新，47 條重掃無新增逐字命中）；審計仍 **92 項**。 2026-12-26《吳門表隱》試點增補（`2.7.0-phase3`）：新增 1 部中文古籍 5 卷 452 條（維基文庫 1 頁，累計 21 部 2221 條 / 111 頁；多語言 7 部 135 條不變），開放典籍合計 **28 部 2356 條**（5 種語言、純漢字 595672 / 含標點字元 1104636），新增 `WMBY` 命名空間（本體 34 → 35）、`sources.json` 46 → 47 條（`ws-wumen-biaoyin`）、OR-001 更新至 21 部 111 頁；`verification: B`（Textquality 25%、452 條）；字面提及排除規則 24 → 30 條（WMBY 誤配 6 條排除）；審計仍 **92 項**。 2026-12-26 内容核验修订（无 schema 变更）：`image-sources.json` 5 条逐条联网复核并新增 `verified_on`/`verified_status`（IMG-004 confirmed、IMG-005 corrected、IMG-001/002/003 partially-verified）；新增 `collations-review.json`（3 条对校复算 + 人工抽检，合并入 `collations.json` 的 `manual_review`）；`citations.json` CIT-028/035 改写为逐字《長物志》原文（原 2 条 unresolved → partial，现 1 verbatim / 11 partial / 1 adapted / 34 editorial / 0 unresolved）并同步改 `compendium.ts` 两处；`poetic-quote-sources.json` note 澄清两套机位口径（329/307 与 437/386）并重算 5 字滑窗；`anatomy-map.json` YY-09-02 note 修正；`build.mjs` 修复 `kb-stats.md` 锚点计数（0 → 126）；合併後 `manifest.inputs` 169 → **175**（另含 2.6.0/2.7.0 新增 6 份維基文庫快照）；审计仍 **92 项**全 PASS。

## 四层架构

| 层 | 位置 | 内容 |
| :--- | :--- | :--- |
| L0 原典层 | `knowledge/sources/` | 人读文献：`yuanye/`（《园冶》全文+术语+图式）、`yuandao/`（《园道》公开层：书目/目录/逐节条目/研读笔记）、`general/`（中国园林总论）、`yuanye-chongqing/`（现代版《园冶》书目笔记）、**`open/`（开放典籍层：维基文库 111 页原始快照 + 多语言快照 7 份（`global/`）+ 索引 + SKchar 码表 + `classics.json` + Wikidata 九园数据 + `collation/` 对校快照 5 页 + index.json）** |
| L1 语料层 | `knowledge/kb/corpus/*.jsonl` | 可引用的最小知识单元（每行一条 JSON，带稳定 ID、来源锚点、版权状态）；共 11 个 JSONL |
| L2 知识层 | `knowledge/kb/{ontology,sources,open-sources,modules,citations,garden-aliases,backlog-progress,collations,image-sources,anatomy-map,design-motifs,poetic-quote-sources}.json`、`index/*.json` | 本体（35 个命名空间/20 条关系/核验层级）、来源登记（47 条）、开放资源登记（22 项）、引文核验登记（47 条）、园名别名表（62 条 + 30 条园名排除 + 12 条景点排除）、模块映射、检索引擎倒排、交叉引用、108 园索引、引文索引；M3 新增 backlog 对账、对校记录（COL×3）、古画元数据（IMG×5）、拆解映射、纹样铺地锚点、机位引文扫描记录 |
| L3 应用层 | `knowledge/kb/tools/*.mjs`、`generated/`、`src/data/kb.generated.ts`、`src/data/kb.views.generated.ts` | 抓取（唯一联网）/ 解析 / 构建 / 审计 / 查询 / 导出工具；`modules.json` 指向 `src/` 的消费点与升级钩子；两份导出层供前端只读消费 |

## 目录树

```text
knowledge/kb/
├── README.md                 # 本文件：用法与维护契约
├── ontology.json             # 本体：35 个命名空间（YY/YYC/YYG/YYF/YD/CNG/BK/G/WORK/CWZ/XQOJ/YLSP/GR/LYCH/FSLJ/PS/PH/FCMP/ZWJW/TAMY/YZHF/DJHL/WLJS/LYQL/SHYJ/BOT/FORT/CHAM/ATTR/WATEL/GOTH/ZSBJ/WMBY/OR/CIT）、20 条关系、模块码、核验层级 A–D/U
├── sources.json              # 47 个来源登记（作者、出版信息、URL、版权状态、核验层级）；一期 19 条 + 二期维基文库 ws-* 8 条 + 三期 M2 ws-* 4 条 + 2026-12-25 ws-* 7 条 + 多语言 aozora-*/pg-*/ia-* 7 条 + 2026-12-26 ws-* 2 条（ws-zunsheng-bajian、ws-wumen-biaoyin）
├── open-sources.json         # 开放资源登记：22 项（OR-001..OR-022：classic-text 8 / dataset 1 / website 10 / repo 3；status 四态；license_class 九值）
├── citations.json            # 引文核验登记：47 条 compendium 引文型字段（CIT-001..CIT-047；status + segments + kb_refs + attribution_note）
├── garden-aliases.json       # 园名别名表：62 条别名（50 园：历史名/别称/寺观机构名）+ 30 条园名误配排除 + 12 条景点误配排除（landmark_exclusions）
├── backlog-progress.json     # M3：拓展书目入库对账表（6 条：BK-001/002/006/009/010/013；build 回写 corpus/backlog.books.jsonl 的 status/ingested_* 字段）
├── collations.json           # M3：开放资源对校记录 COL-001..003（OR-003/004/005；由 tools/collate-open.mjs 离线确定性生成，只登记不替换主本）
├── image-sources.json        # M3：古画/图像元数据登记 IMG-001..005 ↔ BK-033..037（馆藏/版权/复用条款；image_downloaded 均 false，不下载图像）
├── anatomy-map.json          # M3：F3a 拆解映射（6 层 / 4 构件 / 31 形制 → 126 条 KB 锚点；stone_boat 未映射）
├── design-motifs.json        # M3：F4 纹样铺地锚点（漏窗 10 / 铺地 7 = 49 条）+ 工坊《园冶》评语 2 条
├── poetic-quote-sources.json # M3：F3b 机位 poeticQuote 只读扫描记录（437 机位 / 386 条 / 唯一 381 / 逐字命中 0；entries: []）
├── source-evaluations.md     # M3：二批开放典籍源评估（9 部候选，评分口径 + 元数据表 + 结论：本轮均不入库，M4 排序）
├── data/
│   └── trad2simp.tsv         # 繁→简单字归一表（3221 条，OpenCC TSCharacters 首候选，Apache-2.0；仅用于匹配归一化）
├── modules.json              # 6 个项目模块 ↔ KB 输入 / views / data_files / upgrade_hooks；compendium 7 数组行号；open_sources 摘要段
├── manifest.json             # 构建清单：计数、输入(175)/输出(21) sha256、warnings（无时间戳，可复现）
├── schema/
│   └── kb-schema.md          # 各 JSONL/JSON 记录字段说明、ID 规范、审计不变量（单一文档，kb-schema 2.0.0 · KB 2.7.0-phase3）
├── tools/
│   ├── lib.mjs               # 公共库：路径、读写、hash、Markdown 解析、繁简与园名规范化（normCjk/lcs/buildLiteralIndex/extractCompendiumQuotes）、CJK 计数
│   ├── fetch-open.mjs        # 【唯一联网】抓取开放来源快照：维基文库 111 页 + 多语言快照 7 份（sources/open/global/）+ Module:SKchar 码表 + Wikidata 九园实体 + --only=collation 对校快照 5 页（sources/open/collation/）
│   ├── parse-open.mjs        # 【离线·确定性】解析维基文本/多语言快照 → knowledge/sources/open/classics.json
│   ├── collate-open.mjs      # M3【离线·确定性】对校快照 ↔ 已入库主本 → knowledge/kb/collations.json（COL-001..003）
│   ├── build.mjs             # 构建：sources + classics.json + open-sources.json + citations.json + garden-aliases.json + M3 七个输入（含 collations-review.json） → corpus / index / generated / manifest
│   ├── audit.mjs             # 审计：92 项完整性 / 引用 / 版权 / 隔离 / 引文核验 / 别名 / M3 收尾 / 导出同步检查（exit 1 on FAIL）
│   ├── export.mjs            # 导出层：KB 已核验子集 → src/data/kb.generated.ts + src/data/kb.views.generated.ts（--check 双文件逐字节校验；被 audit import）
│   └── kb.mjs                # 查询 CLI（含 quote / list citations / list backlog / get OR-* / garden 字面提及）
├── corpus/                   # 生成物（勿手改）；11 个 JSONL
│   ├── yuanye.chapters.jsonl     # 15 篇
│   ├── yuanye.paragraphs.jsonl   # 170 段（原文+白话释义+要点）
│   ├── yuanye.glossary.jsonl     # 101 术语
│   ├── yuanye.figures.jsonl      # 235 图式编目
│   ├── yuandao.sections.jsonl    # 52 条《园道》章节条目（原创摘要，未收录原书正文）
│   ├── general.entries.jsonl     # 16 条总论条目
│   ├── backlog.books.jsonl       # 41 条 S/A/B 拓展书目
│   ├── gardens.jsonl             # 108 园索引副本（不改 src/data）
│   ├── classics.works.jsonl      # 28 部开放典籍作品（WORK：维基文库 21 / 多语言 7）
│   ├── classics.entries.jsonl    # 2356 条开放典籍条目（zh 2221 / ja 21 / en 26 / fr 63 / de 25）
│   └── open.resources.jsonl      # 22 项开放资源登记（OR-001..022）
├── index/                    # 生成物（勿手改）
│   ├── search.json               # 倒排索引（3144 文档 / 267977 词项；doc 类型 11 种）
│   ├── crossrefs.json            # 段↔节、段↔术语、节↔图式、园↔段/节、园名字面提及（正名/别名/排除）、classics 汇总、open_resources 汇总
│   ├── gardens.json              # 108 园 + unesco_nine（每园 kb_mentions 含编目 + literal/alias/excluded 子段）
│   └── citations.json            # 引文核验索引：47 条（by_status / by_array / segment_status / citations）
└── generated/                # 生成物（勿手改）
    ├── kb-stats.md               # 统计快照（按篇/按类/按作品/引文/别名/字面提及）
    ├── citations.report.md       # 引文核验报告：47 条状态分布、非 editorial 逐条说明、逐条核验说明
    ├── yuandao.coverage.md       # 《园道》逐节覆盖表（人读）
    ├── yuandao.coverage.json     # 《园道》覆盖汇总（机读）
    ├── classics.catalog.md       # 开放典籍 28 部 2356 条目录（按语言分列）
    └── open-registry.md          # 开放资源登记 22 项清单
```

> 导出层（写 `src/`，不在 `knowledge/kb/` 内）：`src/data/kb.generated.ts`（由 `tools/export.mjs` 生成，当前 126,573 B，勿手改）+ `src/data/kb.views.generated.ts`（M3 新增，76,516 B，勿手改）+ `src/types/kb.ts`（类型契约）。

## 快速开始

在仓库根目录（`SuzhouGardens_kb`）执行：

```bash
npm run kb:build     # = node knowledge/kb/tools/build.mjs
npm run kb:audit     # = node knowledge/kb/tools/audit.mjs（92 项，必须 PASS）
npm run kb:export    # = node knowledge/kb/tools/export.mjs（写 src/data/kb.generated.ts + src/data/kb.views.generated.ts）
npm run kb:export -- --check   # 校验两份生成物与 KB 重渲染逐字节一致（exit 0/1）
npm run kb:stats     # = node knowledge/kb/tools/kb.mjs stats

# 查询：一期语料
node knowledge/kb/tools/kb.mjs search 借景 --limit 5
node knowledge/kb/tools/kb.mjs search 花木 --type yuanye.paragraph
node knowledge/kb/tools/kb.mjs get YY-02-01
node knowledge/kb/tools/kb.mjs get YD-09-01
node knowledge/kb/tools/kb.mjs get CNG-009
node knowledge/kb/tools/kb.mjs related YY-13-06
node knowledge/kb/tools/kb.mjs garden 拙政园    # 编目 / 字面（正名+别名）/ 误配排除
node knowledge/kb/tools/kb.mjs module all
node knowledge/kb/tools/kb.mjs list general

# 查询：二期开放典籍层与开放资源
node knowledge/kb/tools/kb.mjs list classics                               # 28 部作品概览（含语言/来源类型）
node knowledge/kb/tools/kb.mjs list classic-entries --work luoyang-mingyuanji
node knowledge/kb/tools/kb.mjs list open                                   # 22 项开放资源
node knowledge/kb/tools/kb.mjs get CWZ-01-001                              # 《長物志》卷一「門」
node knowledge/kb/tools/kb.mjs get XQOJ-JS-02-006                          # 《閑情偶寄》「取景在借」
node knowledge/kb/tools/kb.mjs get YLSP-01-004                             # 《雲林石譜》「太湖石」
node knowledge/kb/tools/kb.mjs get GR-lymyj-001                            # 《洛陽名園記》序
node knowledge/kb/tools/kb.mjs get GR-cltsq-001                            # 蘇舜欽《滄浪亭記》
node knowledge/kb/tools/kb.mjs get changwuzhi                              # 作品概览（卷/条目数/SKchar/来源页）
node knowledge/kb/tools/kb.mjs get OR-001                                  # 开放资源登记项
node knowledge/kb/tools/kb.mjs related XQOJ-JS-02-006                      # → 作品 / 分卷 / 前条 / 后条 / 来源页
node knowledge/kb/tools/kb.mjs related changwuzhi                          # → 命名空间 / 来源 / 页面 / 条目数
node knowledge/kb/tools/kb.mjs related OR-002                              # → 类别 / 状态 / 许可 / kb_refs
node knowledge/kb/tools/kb.mjs search 借景 --type classic                  # 前缀匹配 classic.work / classic.entry
node knowledge/kb/tools/kb.mjs search 太湖石 --limit 6                     # 跨库检索（会同时命中 YLSP 与 YY-12-02）
node knowledge/kb/tools/kb.mjs list classics --json                        # 28 部作品（含 language / source_kind）
node knowledge/kb/tools/kb.mjs get shanghai-yuki                           # 日文作品概览（青空文庫 51215，外字统计）
node knowledge/kb/tools/kb.mjs get SHYJ-06-001                             # 日文条目（含湖心亭段落）
node knowledge/kb/tools/kb.mjs search 湖心亭 --limit 5                     # 中文/日文跨语言检索
node knowledge/kb/tools/kb.mjs search jardin --limit 5                     # 法文变音折叠检索（jardin 命中 WATEL/ATTR）
node knowledge/kb/tools/kb.mjs search Gartenkunst --limit 5                # 德文检索
node knowledge/kb/tools/kb.mjs search pekin --limit 5                      # Pékin → pekin 折叠命中
node knowledge/kb/tools/kb.mjs audit

# 查询：三期 M1（引文核验 / 别名 / 字面提及）
node knowledge/kb/tools/kb.mjs quote CIT-001                               # 按 CIT 编号查一条引文（状态/分段/条目引用/核验说明）
node knowledge/kb/tools/kb.mjs quote master-ge-yuliang                     # 也可用 compendium id 或名称查
node knowledge/kb/tools/kb.mjs list citations                              # 47 条一览
node knowledge/kb/tools/kb.mjs list citations --status unresolved          # 按状态/数组筛选（--array ARCHITECTURE_TYPOLOGIES 等）
node knowledge/kb/tools/kb.mjs garden 艺圃                                # 显示别名「药圃」命中 3 条 + 误配排除 2 条
```

`--json` 可加在任意查询命令后输出 JSON；`search` 支持 `--type T`（按类型或前缀过滤：`yuanye`、`yuanye.paragraph`、`yuandao`、`general`、`garden`、`classic`、`classic.work`、`classic.entry`、`open`、`open.resource`）与 `--limit N`（`--type T` 或 `--type=T` 均可）。

抓取与解析（通常无需重跑；仅在需要更新快照或重建 `classics.json` 时使用）：

```bash
node knowledge/kb/tools/fetch-open.mjs                    # 联网；已有快照自动跳过（--force 强制重抓）
node knowledge/kb/tools/fetch-open.mjs --only=wikisource  # 仅抓维基文库（另有 skchar / wikidata）
node knowledge/kb/tools/parse-open.mjs                    # 离线重生成 knowledge/sources/open/classics.json
node knowledge/kb/tools/parse-open.mjs --quiet
```

> `fetch-open.mjs` 是**唯一联网**的脚本：匿名调用维基文库 API 限流严格，按 ≤6 页/请求、间隔 ≥6.5s、失败指数退避（8s 起，上限 60s，5 次）。`build.mjs` / `audit.mjs` / `kb.mjs` 均不联网。

## 数据流与确定性

```text
sources/yuanye/*.md + glossary.json + figures/catalog.json ──────────────┐
sources/yuandao/sections.json + bibliographic/toc/notes ─────────────────┤
sources/general/entries.json ────────────────────────────────────────────┼─► build.mjs ─► corpus/ + index/ + generated/ + manifest.json
reading-list.md + src/data/gardens*.ts ──────────────────────────────────┤
knowledge/sources/open/classics.json ◄─ parse-open.mjs ◄─ wikisource/*.wikitext + index.json + global/*.txt + global/index.json
knowledge/kb/open-sources.json ──────────────────────────────────────────┤
kb/{ontology,sources,modules}.json ──────────────────────────────────────┤
kb/{citations,garden-aliases}.json + data/trad2simp.tsv ─────────────────┤
kb/{backlog-progress,collations,image-sources,anatomy-map,design-motifs,poetic-quote-sources}.json ─┘

[导出] export.mjs ─► src/data/kb.generated.ts（KB_META / KB_ENTRY_TITLES / KB_QUOTE_TEXT /
                    COMPENDIUM_CITATIONS / GARDEN_KB_LINKS / LANDMARK_KB_LINKS）
                  ─► src/data/kb.views.generated.ts（KB_VIEW_META / KB_VIEW_ENTRY_TITLES / KB_VIEW_TEXTS /
                    ANATOMY_KB_MAP / MOTIF_KB_MAP / STUDIO_QUOTES / POETIC_QUOTE_SOURCES；无时间戳，逐字节可复现）
```

开放层数据流（唯一联网点在 `fetch-open.mjs`）：

```text
[联网] fetch-open.mjs ─┬─► sources/open/wikisource/<slug>.wikitext ×111 + index.json（revid/timestamp/api_sha1/sha256/url/oldid_url/categories/license）
                       ├─► sources/open/wikisource/skchar-map.json（Module:SKchar rev 14097288，41 码）
                       ├─► sources/open/global/<7 份>.txt + index.json（多语言快照：aozora-51215 / pg-769 / pg-54720 / pg-39803 / ia-lettresdifiant27pari / ia-essaisurlesjardi00wate / ia-dbc.wroc.pl.008617）
                       ├─► sources/open/wikidata-gardens.json（9 实体）
                       └─► sources/open/collation/collation-*.txt ×5 + index.json（--only=collation，M3 OR-003/004/005 对校快照）

[离线] parse-open.mjs  ─► sources/open/classics.json（28 部 / 2356 条 / 纯汉字 595672；按语言 zh 21 部 / ja 1 / en 3 / fr 2 / de 1）

[离线] collate-open.mjs ─► kb/collations.json（COL-001..003：对校快照 ↔ 已入库主本；不替换主本）

[离线] build.mjs       ─► corpus/classics.works.jsonl + classics.entries.jsonl + open.resources.jsonl
                          + index/{search,crossrefs}.json + generated/{classics.catalog.md,open-registry.md} + manifest.json
```

- 构建是**确定性**的：无时间戳、键排序稳定；连续两次 `kb:build` 的 `manifest.json` 逐字节一致（2026-12-22 实测 `DETERMINISTIC_OK`；M3 收尾复测一致）。
- `manifest.json` 记录每个输出文件的 sha256（21 个输出）；`kb:audit` 会重算比对。`manifest.inputs`（175 个输入）同时纳入维基文库原始快照（111 wikitext + index.json + skchar-map.json）与多语言快照（7 txt + global/index.json）、Wikidata 数据、`kb/citations.json`、`kb/garden-aliases.json`、`kb/data/trad2simp.tsv` 与 M3 七个新输入 + 对校快照 5 页 + index，用于 sha256 溯源（`build.mjs` 不读维基文库原文等原始快照，`audit.mjs` 的 `refs:wikisource-snapshots` / `refs:classics-sources-pages` / `collation-snapshots:hash` 校验快照与索引一致）。
- 输入缺失时构建不失败但 `warnings` 计数非零；`kb:audit` 对关键项（如缺少 `general/entries.json` → `counts:general`）判 FAIL。
- 导出层同样确定性：`export.mjs` 无时间戳、遍历顺序固定；`npm run kb:export -- --check` 校验 `src/data/kb.generated.ts` 与 `src/data/kb.views.generated.ts` 两份生成物与 KB 重渲染逐字节一致（`kb:audit` 的 `export:in-sync` 复用同一检查）。改任何 KB 数据或 `src/data/compendium.ts` 后须重跑 `npm run kb:export`。

## 审计（92 项）

`node knowledge/kb/tools/audit.mjs`（或 `kb.mjs audit`）逐项输出 `✓/✗`，`--json` 输出结构化结果（`{ok, passed, total, checks:[{id, ok, detail}]}`），FAIL 时 exit 1。覆盖面：

1. **计数（8）**：`counts:yuanye`（15/170/101/235）、`counts:expected`、`counts:yuandao`（52 ≥ 47）、`counts:general`（16）、`counts:backlog`（41）、`counts:gardens`（108）、`counts:classics`（28 部 / 2356 条 / 595672 汉字）、`counts:open-resources`（22 项），均与 `manifest.counts` 一致。
2. **ID（14）**：段号篇内连续、术语顺序、图式篇内连续、《园道》`YD-xx-yy` 唯一、`CNG`/`BK`/`G` 唯一；二期新增 `ids:classics-unique`（2356 条 / 28 部 / 22 项全局唯一）、`ids:classics-pattern`（按 28 部作品正则全部匹配）、`ids:classics-sequence`（151 组前缀段号连续：CWZ 卷 000 起、FORT-013 000 起、FCMP/ATTR 及各卷组 001 起）、`ids:classics-seq-per-work`（28 部 seq 1..N 连续且与 entry_count 一致）。
3. **内容完整性（8）**：170/170 原文与白话释义、篇↔段链接、`sources/yuanye/README.md` 15 行统计表逐项一致（纯汉字 12189 / 含标点 15383）；二期新增 `content:classics-entries`（2356/2356 条均有正文）、`content:classics-counts`（纯汉字 595672 与逐条统计一致）、`content:classics-work-totals`（28 部作品条目数与字数合计一致）；`quality:classics-verification`（Textquality 0%/25% 与 OCR 未校勘作品 work 级 verification 必须为 B、其余为 A，且条目 verification 继承 work——当前 `lvyuan-conghua`、`attiret-lettres`、`watelet-jardin-chinois`、`gothein-gartenkunst`、`wumen-biaoyin` = B）；2026-12-25 新增 `content:classics-clean`、`content:global-gaiji`、`quality:classics-ocr`。
4. **引用可解析（8）**：术语→段、篇示例→段、校记→段、《园道》节→段/图式/术语/园林/来源、总论→段/术语/来源、模块代码在 ontology 中；二期新增 `refs:classics-sources-pages`（28 部作品：21 部 111 个维基文库来源页 revid/sha256 与 wikisource index 一致、7 部多语言 7 个快照 sha256/file 与 global index 一致）、`refs:wikisource-snapshots`（111 个 wikitext 快照 sha256 与 index 一致）；2026-12-25 新增 `refs:global-snapshots`（7 份多语言快照 sha256/bytes 与 `global/index.json` 一致并登记为输入）。
5. **开放层数据（5）**：`open:wikidata-gardens`（9 实体九园中文标签均在 108 园注册表内）、`open:registry-fields`（22 项字段完整、状态与许可匹配、`kb_refs.sources/works` 均可解析）、`open:ingested-links`（ingested 5 项：OR-001 维基文库 21 部、OR-002 dataset、OR-020 青空文庫、OR-021 Project Gutenberg、OR-022 Internet Archive，覆盖全部 28 部作品）、`index:crossrefs-classics`、`index:classics-search-docs`（classic.work 28 / classic.entry 2356 / open.resource 22）。
6. **图式与索引（4）**：`figures:images-exist`（235 图式在盘上全部存在、无孤儿）、`index:search-docs`（3144 docs / 267977 tokens）、`index:gardens`（108 与 unesco 9）、`index:crossrefs`。
7. **版权与隔离（11）**：`copyright:yuandao-*` 四项（`full_text_status` 标「未收录」、每条要点有有效 source、全部 `not-verified-against-book`、单节文本合计 < 2000 字符）；二期新增 `copyright:classics-public-domain`（28 部作品及来源均 `public-domain`）、`copyright:classics-license-recorded`（28 部均记录 PD-old/PD/公有领域许可）、`copyright:open-registry-no-unclear-ingest`（许可未核实/受版权保护/传染性许可的资源均未进入 ingested/queued）；`privacy:*` 四项（`_private/*` 命中 `.gitignore`、仅 README 入库、无《园道》电子版、manifest 输入/输出不含 `_private`）。
8. **manifest（2）**：`manifest:output-hashes`（21 个输出文件重算 sha256 一致）、`manifest:phase2-outputs`（5 个二期输出均在 `manifest.outputs`）。
9. **覆盖下限（3）**：`coverage:yuandao`（`public-source ≥ 8`、`outline-only ≥ 10`）、`coverage:yuandao-9-chapters`（第 1–9 章均有章节条目）、`coverage:classics`（28 部 / 2356 条 / 5 种语言）。
10. **信息项（1）**：`crossrefs:garden-unmatched-info`（6 个非 108 园/复合 token 未匹配，仅提示不影响校验）。
11. **引文核验 / 园名别名 / 字面提及 / 导出（12，三期 M1）**：
    - `citations:coverage`（47/47 条 `quote` 与 `src/data/compendium.ts` 逐字一致；target 的 array/ref/field/label/attribution_claim 与源码抽取一致，无漏登/重复）；
    - `citations:ids-unique`（`CIT-001..CIT-047` 连续唯一）；
    - `citations:targets-exist`（target 结构合法：`kind=compendium.item`、4 数组 × 3 字段，47 个全部可解析）；
    - `citations:kb-refs-resolve`（14 个条目 / 20 次段引用全部解析到语料）；
    - `citations:kb-refs-verification`（逐段复算：verbatim 归一后子串命中条目原文；adapted 无完整命中但 LCS ≥ 8 且非子串；editorial/unresolved 段 `kb_refs` 必须为空；分段按序完整覆盖正文 CJK；`kb_refs` = 分段并集；status 推导与 `verified` 标志一致；`attribution_note` 非空）；
    - `citations:status-distribution`（`index/citations.json` 与 `manifest.counts` 的 `citations_total/by_status/by_array/segment_status` 与 `citations.json` 一致）；
    - `garden-aliases:valid`（62 条 / 50 园；`garden_id/garden_name` 匹配；`normalized = normCjk(alias)` 且 ≥ 2 字；不与正名/他园别名冲突；`kind` ∈ 三值；`verification=A`；`evidence` 为 `src/data/gardens*.ts:<行>` 且该行确实出现该别名）；
    - `garden-aliases:exclusions`（30 条规则全部命中、条件合法、`entryId` 可解析；重算 `exclusion_usage` 与 `crossrefs.json` 一致）；`landmark-exclusions:valid`（12 条景点误配规则全部命中并剔除，误配不再进入 `LANDMARK_KB_LINKS.original`）；
    - `index:gardens-literal`（用 `buildLiteralRecords`+`buildLiteralIndex` 重算字面提及，比对 `crossrefs.garden_mentions_literal` / `garden_literal_counts` / `counts` / `manifest.counts` 与 108 园 `kb_mentions.literal/alias/excluded` 全部一致，且编目字段 `count = paragraphs + sections` 不被字面改动）；
    - `manifest:phase3-outputs`（3 个新输入 `citations.json` / `garden-aliases.json` / `data/trad2simp.tsv` 与 2 个新输出 `index/citations.json` / `generated/citations.report.md` 已登记；`kb_version = KB_VERSION`（当前 `2.7.0-phase3`）、`schema_version = 2.0.0`）；
    - `export:in-sync`（`src/data/kb.generated.ts` 126,573 B 与 `src/data/kb.views.generated.ts` 76,516 B 均与重渲染逐字节一致）。

12. **M3 收尾（10，三期 M3）**：
    - `schema:single-doc`（`schema/kb-schema.md` 单一文档：1 个 H1、无重复标题、≥7 节，同时含 `KB 2.7.0-phase3` 与 `kb-schema 2.0.0`）；
    - `backlog:reconciliation`（`backlog-progress.json` 6 条 ↔ `corpus/backlog.books.jsonl` 的 status/coverage/ingested_works/ingested_note/collation_refs 一致；未列入的 35 条不得带入库字段）；
    - `backlog:status-summary`（状态分布 `{ingested: 6, backlog: 35}` 与 manifest / `kb-stats.md` 一致）；
    - `collation-snapshots:hash`（`sources/open/collation/` 5 页快照 sha256/revid 与 `index.json` 一致，slug 不与 wikisource 111 页重复）；
    - `collations:valid`（COL-001..003：`replaced_main_text=false`、`matched = identical_after_norm + differing`、快照 revid/sha256 与 index 一致、OR 为 `evaluated-not-adopted` 且 `collation_record` 互指）；
    - `image-sources:valid`（IMG-001..005 ↔ BK-033..037，字段齐备、`image_downloaded=false`、逐条 `verified_on`/`verified_status`（confirmed/corrected/partially-verified/unverified）与复核说明（2026-12-26 联网复核，部分条目仍有未核实项））；
    - `anatomy-map:valid`（6 层 / 4 构件 / 31 形制、126 锚点可解析且组内不重复、related note 含「相关/非专述/批评」、`ARCHITECTURE_TYPOLOGIES` 11 形制未映射项仅 `stone_boat`、`kb-stats.md` 统计「锚点 126 条」一致）；
    - `design-motifs:valid`（漏窗 10 / 铺地 7 与 compendium id 一一对应、49 锚点可解析、评语 2 条为《园冶》原文段）；
    - `poetic-quote-sources:valid`（扫描口径 437/386/381/0 一致、0 命中时 `entries` 为空、登记项须逐字命中）；
    - `manifest:m3-inputs`（7 个新输入 + 对校快照 5 页 + index 已登记，`kb_version = KB_VERSION`）。
13. **全球化擴建（6，2026-12-25）**：
    - `classics:multilingual`（28 部 = 维基文库 21 + 多语言 7；语言 de/en/fr/ja/zh；多语言作品 pages = source_ids 且快照登记为输入；`manifest.counts.classic_by_language` / `crossrefs.classics.by_language` 与重算一致；`search.tokenizer = cjk-bigram+kana-bigram+latin-word-v2`）；
    - `refs:global-snapshots`（7 份多语言快照 sha256/bytes 与 `global/index.json` 一致、license public-domain、登记 manifest.inputs）；
    - `content:classics-clean`（2356 条无残馀 `［＃` / `底本：` / `入力：` / `校正：` / `*** START OF` / `Project Gutenberg` / `Transcriber` / `Quaintance` / `{{}}` / `[[]]`）；
    - `content:global-gaiji`（《上海遊記》外字 16 = 还原 2 + `〓` 占位 14，与条目字段及正文 `〓` 数一致）；
    - `quality:classics-ocr`（ATTR / WATEL / GOTH 3 部 OCR 未校勘作品 work 与 88 条目均 verification B）；
    - `manifest:m4-inputs`（`global/index.json` + 7 快照登记为输入，`kb_version = KB_VERSION`）。

## 版权与隐私边界

- 《园冶》属公有领域，全文入库；白话释义、术语释义、图式描述为本库原创。
- **开放典籍层（二期）**：仅收录维基文库（中文）上的**公有领域古籍**（作者均为宋、明、清人，逝世远超保护期；111 页中 15 页页面分类直接标 `Category:PD-old`——《長物志》12 卷 + 《滄浪亭記》(蘇舜欽) + 《浮生六記》卷二/卷四——其余为作者/朝代/作品分类，其中《履園叢話》卷二十标 `Category:0%`（Textquality 0%，**work 级 verification: B**，不作已校勘底本）、《瓶史》《瓶花譜》未挂 PD-old（仅作者/朝代分类，PD 性依作者逝世年代判定并在 `sources.json` 注明）；2026-12-26 新增《遵生八牋》選卷 5 页均未挂 PD-old（无 Textquality，PD 依作者高濂明万历间人判定）；《吳門表隱》1 页（2026-12-26 試點）未挂 PD-old、標 `Category:25%`（Textquality 25%，work verification B），PD 依作者顧震濤（清道光間人，書中記至道光二十一年）判定；《閑情偶寄》居室部 5 页无分类标签（总页 rev 1501662 为 `Category:PD-old`）、種植部 5 页为 `Category:植物`；分类逐页记录在 `index.json` 的 `categories` 字段）。维基文库转录文本以 CC BY-SA 4.0 授权、古籍原文本身属公有领域。每页记录 `revid / timestamp / api_sha1 / sha256 / url / oldid_url / categories / license`（`knowledge/sources/open/wikisource/index.json`），引用时建议注明「维基文库 revid/oldid」。原文照录不改字、不加标点；`{{SKchar}}` 生僻字按 Module:SKchar 映射，无法还原的 5 处構字式保留 `〓` 并在条目 `skchar_placeholders` 记录；维基文库脚注模板 `{{*|…}}` 转写为 `〔注：…〕`。
- **多语言公有领域全文（2026-12-25）**：仅收公有领域作品原文（作者逝世逾百年或出版逾百年）——青空文庫《上海遊記》（芥川龍之介 1927 年卒）、Project Gutenberg #769 / #54720 / #39803（1906 / 1847 / 1773 刊；已剔除 PG 头尾许可与 #39803 的 1978 年 Richard Quaintance 导论/注释/参考书目层）、Internet Archive OCR 3 部（1749 / 1774 / 1914 刊）；快照仅保留原文层，逐份 sha256 见 `sources/open/global/index.json`。OCR 3 部 `verification: B`、`quality_flag: "OCR 未校勘"`，不改 OCR 错字；原文照录（不统一繁简/不转写）。
- **开放资源登记（`open-sources.json`，OR-*）**：四态 `ingested`（已入库）/ `queued`（许可明确、尚未抓取）/ `linked`（仅登记入口，许可未核实或受版权保护，**不抓取正文**）/ `evaluated-not-adopted`（已评估不采用）。`license_class` 九值中**只有 `public-domain / cc0 / cc-by-sa-4.0 / cc-by-sa` 允许进入 `ingested` 或 `queued`**；`unclear / copyrighted / gpl-3.0` 一律 `linked` 或 `evaluated-not-adopted`。网站、开源仓库只登记元数据与许可，不复制正文或代码。
- **《园道》受版权保护**：公开层只含（a）书目信息、（b）事实性目录、（c）逐节**原创**主题定位与公开资料要点（每条带 source）、（d）原创研读笔记。`yuandao.sections.jsonl` 中所有条目 `copyright_status = "original-summary-not-book-text"`，**不含原书正文或近似全文转述**。
- `knowledge/_private/` 被根 `.gitignore` 排除，仅保留一份 `README.md` 入库；构建工具的输入/输出清单不包含该目录，`kb:audit` 的 `privacy:*` 检查确保这一点。
- 2025 年中国城市出版社《精神家园——苏州古典园林》登记为 `verification: U`（待核），不作为依据引用。

## 模块映射（如何支撑项目深度迭代）

`modules.json` 为 6 个项目模块分别列出 `views`（视图文件）、`data_files`、`kb_inputs`（可引用的 KB 条目范围）与 `upgrade_hooks`（升级用法），并给出 `compendium.ts` 七个数组的符号名与行号（基线 `main@1a69284`，改 `src/` 前先 `grep` 复核）。二期为每个模块的 `kb_inputs` 追加了经典层映射（museum 7 / immersion 6 / anatomy 7 / workshop 7 / compendium 5 / dossier 4 项），并新增 `open_sources` 摘要段与四阶段 `integration_paths`（一期已完成 / 二期本轮 / 下一期建议 / 后续）。

| 模块代码 | 名称 | 主要 KB 输入（含二期经典层） |
| :--- | :--- | :--- |
| `museum` | 博物总览与百园全录 | YYC-03/13、YD-01/02/08/09、CNG、gardens.jsonl；《長物志》十二卷（CWZ）、洛陽/吳興園記（GR-lymyj / GR-wxylj 作比较参照） |
| `immersion` | 三维园林沉浸与机位导览 | YY-03/13、YD-08/09、SEASONAL_BOTANY；《閑情偶寄》居室部（XQOJ-JS）、種植部（XQOJ-ZZ） |
| `anatomy` | 六层建筑拆解 | YY-05..12、YYF-*、YD-04/05/07；《長物志》室廬/水石/几榻/器具（CWZ）、《閑情偶寄》居室部、《雲林石譜》（YLSP）赏石 |
| `workshop` | DIY 造园工坊 | YY-01/02/05/08/10、YD-03/06、PAVING/LATTICE；《長物志》花木/水石/位置、《閑情偶寄》居室/種植 |
| `compendium` | 《园冶》营造百科图谱 | 全部 YY/YYG/YYF/YD 与 7 个数组；《長物志》器物/花木、《雲林石譜》石种、《滄浪亭記》等園記 |
| `dossier` | 对照图志与景点核验 | YD-09 景点个案、UNESCO 九园、gardens.jsonl；蘇舜欽/歸有光《滄浪亭記》（GR-cltsq / GR-cltgy）、《梅花墅記》（GR-mhs）、Wikidata 九园实体 |

查询：`node knowledge/kb/tools/kb.mjs module museum`（或 `module all`）。

## 维护工作流

1. 改一期数据源：`knowledge/sources/yuanye/*.md` / `yuandao/sections.json` / `general/entries.json` / `reading-list.md` 或 `src/data/gardens*.ts`；
2. 改开放层：先 `fetch-open.mjs`（需要新快照时；`--force` 会重抓全部）→ 必要时调整 `parse-open.mjs` 解析规则 → `parse-open.mjs` 重生成 `classics.json`；增删开放资源改 `knowledge/kb/open-sources.json`（字段见 schema 3.11）；
3. 改引文核验 / 别名：编辑 `knowledge/kb/citations.json`（每条 `quote` 必须与 `src/data/compendium.ts` 对应字段逐字一致；分段规则见 schema 5.x）或 `knowledge/kb/garden-aliases.json`（别名须带 `evidence` 行号；误配排除规则须命中 ≥ 1 处，否则 build warning / audit FAIL）；
4. `npm run kb:build` → 看输出计数与 `warnings` 是否为 0；
5. `npm run kb:export` → 重生成 `src/data/kb.generated.ts` 与 `src/data/kb.views.generated.ts`（若改了 `src/data/compendium.ts` 文案、KB 索引、`anatomy-map.json`、`design-motifs.json` 或 `poetic-quote-sources.json`，必须重跑）；
6. `npm run kb:audit` → 必须 PASS（92/92），`npm run kb:export -- --check` 应 exit 0；
7. 需要时更新 `kb/sources.json`、`kb/ontology.json`、`kb/modules.json`、`kb/open-sources.json`（新增来源先登记再引用，否则 `refs:*` / `open:*` 报错）；
8. 不手改 `corpus/`、`index/`、`generated/`、`manifest.json`、`src/data/kb.generated.ts`、`src/data/kb.views.generated.ts`、`kb/collations.json`；也不手改 `knowledge/sources/open/classics.json`（由 `parse-open.mjs` 生成）与 `knowledge/sources/open/collation/`（由 `fetch-open.mjs --only=collation` 抓取）；
9. 不提交/部署 `knowledge/_private/` 下任何非 README 文件。

## 已知限制（截至 2026-12-26 核验修订，KB 2.7.0-phase3）

一期遗留：

- **《园道》全文未收录**：52 条中 19 条为公开资料支撑、31 条仅目录定位、2 条版次注记；所有条目均未核原书正文。若需逐节实证补全，须合法获取正版电子版/纸书并人工核对。
- **2025 新版关系待核**（ISBN 前缀存在两种转写，是否同一著作新版未确认）。
- **CNG 中 7 条为 `framework`**（CNG-001/002/007/008/011/012/015）：通行框架或编者归纳，未逐条锚定专著原典。
- **园名匹配**：`crossrefs:garden-unmatched-info` 仍列出 6 个未匹配 token（如「天平山庄」「扬州个园」为复合称法或不在 108 园注册表中的园林），仅作信息提示，不影响引用有效性。
- **前端构建**：一期时工作树未安装 `node_modules`；三期 M1 已在 `SuzhouGardens_kb` 工作树安装（`npm ci`）并跑通 `typecheck` / `build` / `audit:fidelity`（主树 `SuzhouGardens` r16 未触碰）。
- ~~`knowledge/sources/yuanye/figures/LICENSES.md` 含旧机器路径 `/Users/paulrock/...`~~ —— M3（2026-12-25）已改为仓库相对路径（`M3-7`）。

二期新增：

- **《長物志》底本与生僻字**：四庫全書本、繁體無標點，照錄不改字；`{{SKchar}}` 85 处中 69 处还原本字、11 处取描述字异体字、**5 处構字式「⿰土厈」（码 2785）无法显示，保留 `〓` 占位**（CWZ-02-016 / CWZ-02-028 / CWZ-03-001 ×2 / CWZ-07-047，记于 `skchar_placeholders`）。Module:SKchar 将 2025/2026/2029 映射为 `⿰/⿱/⿴`（如「玻璃管」渲染为「玻⿰管」），照录。维基文库页面带「请根据四库全书扫描版校对」提示、未标校对等级，本库未对扫描版校字。
- **《閑情偶寄》非全书、底本不一**：仅居室部 5 篇（40 条）+ 種植部 5 篇（70 条）共 10 篇 110 条，原书另有詞曲、演習、聲容、器玩、飲饌、頤養等部未入库。居室部为简体现代标点本、種植部为繁体标点本（两部底本不同），引用时须注明。居室部 5 页本身无分类标签（总页《閑情偶寄》rev 1501662 为 `Category:PD-old`），種植部 5 页分类为 `Category:植物`。
- **许可判定口径**：111 页中 15 页页面分类直接标 `Category:PD-old`（《長物志》12 卷 + 《滄浪亭記》(蘇舜欽) + 《浮生六記》卷二/卷四 2 页）；其余为作者/朝代/作品分类（如 `Category:宋朝`、`Category:明朝`、`Category:李格非`、`Category:古文觀止`、`Category:鍾惺集`、`Category:50%`、`Category:0%`、`Category:園林`、`Category:清朝` 等）。判定原文属公有领域的依据是作者年代（宋、明、清，逝世远超保护期）+ 页面分类，并非每页都有 PD-old 模板（2026-12-26 新增《遵生八牋》選卷 5 页即未挂 PD-old，依高濂明万历间人判定；《吳門表隱》1 页亦未挂 PD-old，标 `Category:25%`，依顧震濤清道光間人判定）；逐页分类见 `sources/open/wikisource/index.json`。
- **《雲林石譜》校对质量**：维基文库页面标 `Textquality 50%`（`quality_flag: "Textquality 50%"`），录文可能有讹字；未与四库本对校（四库本卷上中下见 OR-003，仅 `queued`）。石种 116 节与鲍廷博跋「其書彙載石品一百十六」相合。
- **《洛陽名園記》用《說郛》本**（1927 年涵芬樓本，序取自独立页面《洛陽名園記序》rev 2526580）；四库本（OR-004）需展开 `{{transclude pages}}`，本轮未抓。
- **同名两篇《滄浪亭記》分列**：蘇舜欽（GR-cltsq，4 条）与歸有光（GR-cltgy，2 条）为不同作品；《震川先生集》卷十五本（OR-005，文字略异）未入库。歸有光本原文人名地名 `<u>` 底线标记已去标记保留文字。
- **开放资源仅登记不抓取**：22 项中 11 项 `linked`（ctext.org、书格、识典古籍、国图、苏州市园林局、UNESCO、中国非遗网、苏州非遗网、Commons Category、维基百科、GitHub MIT 仓库），许可未核实或受版权保护，**均未抓取正文/代码**；0 项 `queued`；6 项 `evaluated-not-adopted`（OR-003/004/005 对校不采用、OR-006 營造法式四库本残缺、OR-018 Kanripo-data GPL-3.0、OR-019 kanripo 组织无 LICENSE）；5 项 `ingested`（OR-001 维基文库、OR-002 Wikidata、OR-020 青空文庫、OR-021 Project Gutenberg、OR-022 Internet Archive）。
- **条目均未人工对校扫描版**：开放典籍 2356 条（维基文库 21 部 2221 条 + 多语言 7 部 135 条）为自动解析结果（0 warnings），未经人工逐字对校原刊/扫描；3 部 OCR 作品不改 OCR 错字。
- **检索分词**：`tokenize()` 覆盖 CJK 与假名单字/双字 bigram 及折叠后的拉丁/数字词（`foldLatin`：小写 + ß/œ/æ 等展开 + NFD 去变音符）；扩展区（CJK Ext-B 等）生僻字未纳入倒排（`countCjk` 计数已覆盖），拉丁文本无词干/屈折归并。
- **《梅花墅記》文末维基文库编者注**（「沈刻《隱秀軒集·文辰集·記二》止此」）移至 `work.notes`，不计入正文单元。

三期 M1 新增（2026-12-22）：

- **47 条引文只有 1 条全逐字（verbatim）**：1 verbatim / 11 partial / 1 adapted / 34 editorial / 0 unresolved（分段：verbatim 15 / adapted 6 / editorial 48 / unresolved 0，共 69 段；2026-12-26 修订后）。`editorial` 不等于伪造，而是「当前 28 部语料无法逐字回链」——含编者释义/归纳/泛称署名，也含库外作品（林逋、苏轼、文徵明、宋之问、周敦颐、李商隐、常建、石涛、张南垣、《桃花源记》等，均未入库）。逐条说明见 `generated/citations.report.md`。
- **原 2 条 unresolved 已于 2026-12-26 改写为逐字原文（partial）**：CIT-028（芭蕉，原署名「《长物志》亦赞其『最宜粉墙阴角，蕉石相映』」）与 CIT-035（腊梅，原署名「《长物志》称腊梅『色如蜜蜡、香最清烈、冬日园斋不可无』」）——四库本《長物志》CWZ 全 277 条检得 0 命中（意近见 CWZ-02-000 / CWZ-02-008 / CWZ-02-032 但措辞不同）。现改写为「逐字引《長物志》原文（verbatim 段）+ 编者按语」：CIT-028 引 CWZ-02-032（「緑牕分映但取短者為佳」）；CIT-035 引 CWZ-02-000（「蠟梅冬月最不可少」）与 CWZ-02-008（「蠟梅磬口為上，荷花次之，九英最下，寒月庭際亦不可無」）；并同步修改 `src/data/compendium.ts` 两处 `literaryReference`，CIT-028/035 状态由 unresolved 改为 partial。另更正 CIT-008 `attribution_note`：「旱船」在库内 3 见（WLJS-04-001 ×2 御舟品目/德寿宫北地分、YZHF-17-001 ×1 运石器具），旧注「0 命中」已不成立（三处均非园林建筑石舫，不新增锚点）。
- **《长物志》改写条的真实出处**：CIT-003（书斋）实为《長物志》卷一「山齋」CWZ-01-007 的改写（adapted，两段 LCS 10 / 9 字）——三期报告 §5.2 初筛「《长物志·室庐》未检出」有误，已在报告中勘误。
- **字面提及 ≠ 覆盖提升**：`garden_mentions_literal` 只扫描当前语料（2868 条记录：YY 原文/白话、YYF、YYG、YD、CNG、典籍 2124 条；3 部非苏州对照作品 YZHF/WLJS/DJHL 共 232 条按口径不参与 108 园扫描，见 `lib.mjs` `GARDEN_SCAN_EXCLUDED_WORKS`），108 园中 23 园有正名/别名命中（正名 590 / 别名 13 / 误配排除 44）；《园冶》篇首实例对照（YYC）与 `poetry` 等未扫描。**不得**把 `kb_mentions.literal` 当作「KB 已覆盖该园」宣传。
- **高义园别名「天平山庄」仍 0 命中**：`garden-aliases.json` 收录了该历史名（档案 alias），当前语料中只出现在 `YYC-03` / `YYC-13` 篇首实例（不在字面扫描记录内）。M2 新增《浮生六記》卷四写「天平支硎」「高義園」而未出现「天平山庄」四字，故别名仍 0 命中；正名「高义园」在 FSLJ-04-011 / FSLJ-04-029 命中 2 处。
- **繁简归一 ≠ UI 转写**：`data/trad2simp.tsv`（OpenCC TSCharacters 首候选，3221 条，Apache-2.0）只用于匹配归一化（`normCjk`）；`CitationQuote` 的 KB 原文轨展示 `KB_QUOTE_TEXT` 库内原样（YY/CWZ 繁体、XQOJ 简体），不做自动繁转简。
- **`kb.generated.ts` 体积**：126,573 B（123.6 KB；2026-12-26 增補 WMBY 後為 123,995 B，再并入内容核验修订（CIT-028/035 修订后 `kb_refs` 新增 3 条《長物志》条目原文〔CWZ-02-000 / CWZ-02-008 / CWZ-02-032〕）後增至 126,573 B（+2,578 B）——导出只含被引用到的条目原文，3 部对照作品不参与 108 园链接，故不导出其长条目；此前 742,063 B 系对照作品被字面链接带入导出所致）；`GARDEN_KB_LINKS` 26 园（有编目或字面命中的园）、`LANDMARK_KB_LINKS` 88 个景点（按景点名+别名归一后 ≥2 字字面命中）、`COMPENDIUM_CITATIONS` 47 条、`KB_QUOTE_TEXT` 51 条、`KB_ENTRY_TITLES` 437。
- **compendium 文案（F1 阶段未改；2026-12-26 已改 2 处）**：F1 只做展示层双轨（状态徽标 / 分段原文轨 / 编号徽标 / 编者语中性样式 / unresolved 警示 / 核验说明折叠），`src/types/compendium.ts` 未改；`src/data/compendium.ts` 仅 2026-12-26 修订 CIT-028/035 时改了两处 `literaryReference`（芭蕉、腊梅，改为逐字引《長物志》原文）。

三期 M2 新增（2026-12-23）：

- **新入库 4 部 138 条均未校勘**：《履園叢話》卷二十（LYCH 57 条，维基文库 `Textquality 0%` → work 与条目 `verification: B`）、《浮生六記》卷二/卷四（FSLJ 59 条，按原页空行分段、无小标题）、《瓶史》（PS 13 条）、《瓶花譜》（PH 9 条）。四部均照录不改字；履園叢話與瓶史/瓶花譜存在疑似錄入訛字，引用须注明「未校勘」。
- **拟题/析题 4 处（heading_source: editor）**：《瓶史》小序、《瓶花譜》小引原页无标题，本库拟题；《瓶花譜》维基文库本漏「品花」節标题（「品花」二字黏在品瓶节末句「…插供亦得。品花」末尾），本库析出为「品花」節（正文止于「…插供亦得。」），品花 9 品 `*` 列表去标记逐行成段。
- **`-{云}-` 丢字 bug 修复**：早期 `toPlain()` 用 `/ -\{[^{}|]+\}- /g` 整段删除单字转换标记，导致《雲林石譜》12 处、《梅花墅記》1 处「云」字丢失（《洛陽名園記》2 处标记位于 header 行不计）；2026-12-23 改为保留文字，回补 13 个汉字（73857 → 73870，另加新源 29576 = 103446）。未影响已登记 47 条引文（无引用受影响的条目）。
- **同名异园/误配排除 30 条园名 + 12 条景点**：M2 新增园名规则 7 条（五峰园←LYCH-054「二十五峰園」嘉善；南园←FSLJ-02-017「蘇城南園」、FSLJ-04-029「南園老人」、LYCH-053 嘉興王店南園；渔庄←LYCH-042「三泖漁莊」青浦；耦园别名涉园←LYCH-039「日涉園」上海；西园←LYCH-029「西園曲水」揚州）；新增景点规则 3 条（拙政园小飞虹←LYCH-007 狮子林诸胜；沧浪亭看山楼←LYCH-023 扬州小玲珑山馆；狮子林湖心亭←FSLJ-04-003 西湖）。M4 新增园名规则 4 条（南园←TAMY-03-012 杭州雷峰塔下南園、ZWJW-03-004 蘇州南園之側、ZWJW-03-032 蘇州南園「廣陵王舊圃」；耦园别名涉园←ZWJW-02-036「日涉園廬」用陶淵明典）；新增景点规则 6 条（狮子林湖心亭←TAMY-03-015〈湖心亭看雪〉/ TAMY-05-006 湘湖 / TAMY-07-001 西湖香市 / SHYJ-06-001 上海城内湖心亭茶館；网师园冷泉亭←TAMY-02-014 杭州靈隱冷泉亭；留园可亭←TAMY-08-013「山頂可亭」泛語）。3 部非苏州对照作品（YZHF/WLJS/DJHL）在 108 园扫描中整部排除（`GARDEN_SCAN_EXCLUDED_WORKS`），不逐条登记。2026-12-26 再入《吳門表隱》試點後新增園名規則 6 條（南园←WMBY-03-036/03-078/04-059 蘇州舊南園；渔庄←WMBY-03-114 滸墅漁莊；读书台←WMBY-02-067/068 光福、穹窿山朱買臣讀書台；均非 108 园同名园林），規則總數 24 → 30。
- **边界案例（未排除）**：燕园（常熟）命中的是其别名「燕谷园」——原文「名曰燕谷。園甚小」（LYCH-021）经 `normCjk` 去标点后跨句拼出「燕谷園」；归属对象正确（燕谷即常熟燕园），但属标点归一后的跨句匹配，已在报告记录。LYCH-032（仪征朴园）「較吳閶之獅子林尤有過之」为比较式提及，按字面保留给狮子林。
- **新源带来的原典述及园**：19 园有字面命中（M1 为 15 园）；新增 塔影园（LYCH-035）、燕园（LYCH-021，别名）、高义园（FSLJ-04-011/029）等；拙政园 +3 条（LYCH-007/008/009）、狮子林 +3 条（FSLJ-04-032、LYCH-007/032）、留园 别名寒碧山莊 1 条（LYCH-017）、网师园 1 条（LYCH-013）、耦园 别名涉园/小郁林 2 条（LYCH-014）、南园 1 条（LYCH-043）。
- **导出层**：`kb.generated.ts` 110,351 B（107.8 KB）；`GARDEN_KB_LINKS` 22 园、`LANDMARK_KB_LINKS` 87 个景点（其中 original 命中 6 个：沧浪亭·沧浪亭 GR-cltgy-001；狮子林·指柏轩/太湖石假山群/卧云室/问梅阁/立雪堂 LYCH-007）、`entryTitles` 413、`KB_QUOTE_TEXT` 27 条。

三期 M3 新增（2026-12-25）：

- **`kb-schema.md` 重复副本损坏已修**：M2 提交 9507684 的 `schema/kb-schema.md` 为 77,502 B、H1 出现 12 次、`## 1. 命名空间` 出现 12 次（H1 被粘进表格行），内容重复 12 遍；已恢复为单一文档（1 个 H1、7 节；补入 M3 字段说明后 48,530 B），去重完整、未新增未证实内容，并新增 `schema:single-doc` 审计守卫。损坏版证据留存于本轮 verifier 证据目录。
- **OR-003/004/005 只对校不替换主本**：`fetch-open.mjs --only=collation` 抓取维基文库四库本/别本 5 页快照（`yunlinshipu` 卷上/中/下 rev 626783/626787/626791、`luoyang-mingyuanji` 四库本 rev 14234065、`zhenchuan-15` 卷十五 rev 1524111），`collate-open.mjs` 生成 COL-001/002/003：COL-001 对齐 115/118（exact 85 / contain 3 / content 27，归一后仅 1 条全同，平均 Dice 0.804；114 条有异文本共 1026 个差异块：1 字 796 / 2 字 143 / 3–4 字 48 / 5–8 字 24 / ≥9 字 15，其中 23 条含 ≥5 字差异块，含整句级出入〔端石、松化石、林慮石、平泉石等〕）、COL-002 对齐 23/23（均异，平均 Dice 0.908）、COL-003 对齐 1 组 298 vs 303 字（Dice 0.965，6 处差异块）。三者 `replaced_main_text: false`，OR 状态转 `evaluated-not-adopted` 并挂 `collation_record`。对校为启发式文本比对（`normCjk` 后 LCS / bigram Dice），不是人工校勘定本；2026-12-26 只读复算 + 人工抽检写入 `collations-review.json` 并由 `collate-open.mjs` 合并为 `manual_review`（3 条 verdict 均 pass；COL-001 的 27 条 content 对齐逐条确认为同石跨版本；复核者为 AI 助手，非人类校勘专家），残余风险为仍非全文逐字人工校勘。
- **二批源评估 9 部均不入库**：见 `source-evaluations.md`（元数据为 2026-12-25 维基文库 API 复核，仅元数据未逐页抓正文）。M4 候选排序：① 陶庵夢憶 6/6 ② 遵生八牋选卷七/八/十四–十六 4/6 ③ 吳門表隱试点 4/6 ④ 吳郡志精选卷、廣羣芳譜选卷 4/6 ⑤ 武林舊事/揚州畫舫錄/東京夢華錄/帝京景物略 主题 0 不入库。
- **古画登记 2026-12-26 已联网复核（仍未下载图像）**：`image-sources.json` 5 条（BK-033..037）逐条加 `verified_on: "2026-12-26"` 与 `verified_status`：IMG-004 confirmed（Cleveland Open Access API 1978.67，CC0）；IMG-005 corrected（辽宁文旅厅 2026-03-03：原名《盛世滋生图》、乾隆二十四年〔1759〕、**纸本设色**纵 36.5 × 横 1241 cm，旧记「绢本设色」有误）；IMG-001/002/003 partially-verified（Met API 39654、台北故宫故畫001123N000000000（经搜索引擎返回页全文，直抓被拒）、LACMA 73290 等已核项与未证实项分列）。未证实项：IMG-001 旧记「苏州博物馆藏 1533 年三十一景全本」未获馆方证实（Cahill 1995 讲义称 1533 本下落不明）；IMG-003 旧记馆藏号 M.81.176.1、AC1995.166.1–.4 未能独立核实。`image_downloaded` 均 `false`。
- **M3-2 机位引文 0 命中（2026-12-26 口径澄清）**：本库有两套 `poeticQuote` 数据并存，非新旧替代：① `garden.scenicViewpoints`（`GardenExperienceView` 实际读取）329 机位 / 307 条（唯一 307），与 2026-12-22 调研报告一致；② 蓝图机位（`generateBlueprintForGarden`）437 机位 / 386 条（唯一 381）——即 `scan_record` 口径。两套交集 263（garden 独有 44、blueprint 独有 118）。两套 `normCjk` 逐字子串命中均 0 条；5 字滑窗 2026-12-26 重算：blueprint 集 3 条 / 4 窗口、garden 集 6 条 / 9 窗口、并集 425 条 7 条 / 11 窗口（均未达逐字命中）。`poetic-quote-sources.json` 的 `entries: []`，F3b 仅落代码钩子，前端无可见变化。（旧表述「329/307 已过时」不准确，已更正；旧注「5 字窗口 9 条」与本次重算 garden 集 9 个窗口数值吻合但未写明集合。）
- **`anatomy-map.json` / `design-motifs.json` 锚点口径**：`related` 锚点为「相关非专述」，UI 必须标「相关」并展示 note（含原文批评，如漏窗万字纹《园冶·栏杆》「一概屏去」、铺地鹤鹿《园冶·铺地》「犹类狗者可笑」）；`stone_boat`（石舫）无原典锚点未映射，前端不显示锚点区。图式 YYF 条目为编者编目（`KB_VIEW_TEXTS` 取 `description`），UI 标注「图式编目（编者）」，非原典文字。2026-12-26 人工抽检（anatomy 42/126=33.3%、motif 22/51=43.1%）通过；「石舫」语料 0 命中，「旱船」3 见（WLJS-04-001 ×2、YZHF-17-001 ×1）均非园林石舫，仍不映射、不新增锚点。
- **`kb.views.generated.ts` 体积**：76,516 B（74.7 KB）；`KB_VIEW_ENTRY_TITLES` / `KB_VIEW_TEXTS` 各 99 条、`ANATOMY_KB_MAP` 6 层/4 构件/31 形制（126 锚点）、`MOTIF_KB_MAP` 10 漏窗/7 铺地（49 锚点）、`STUDIO_QUOTES` 2 条、`POETIC_QUOTE_SOURCES` 0 条。两份导出合计 203,089 B（= 126,573 + 76,516）。


全球化擴建（KB 2.5.0-phase3，2026-12-25）新增：

- **新增 7 部中文古籍（维基文库，71 页）**：范村梅譜（FCMP 14 条，1541 汉字）、中吳紀聞（ZWJW 222 条，39227；卷页 Textquality 50%）、陶庵夢憶（TAMY 130 条，34844；卷三〈湖心亭看雪〉取独立页四段）、揚州畫舫錄（YZHF 42 条，175158；`{{PUA}}` 28 处 → `pua_placeholders`）、東京夢華錄（DJHL 87 条，27041）、武林舊事（WLJS 103 条，53267）、洛陽伽藍記（LYQL 40 条，29769）。维基文库部分累计 19 部 1353 条 / 105 页（2026-12-25 新增 71 页）。
- **新增 7 部多语言公有领域全文（`source_kind: "global"`，`sources/open/global/`）**：日文 1 部 21 条（青空文庫 51215《上海遊記》，34,171 字元；漢字 12,264；外字 16 处：U+8EC3→軃、U+5A54→婔 还原 2，`〓` 占位 14 含第二十節見出し）、英文 3 部 26 条（The Book of Tea 7 章 104,589；Fortune CHAP. XIII 提要+正文+注 3 条 31,699；Chambers An Explanatory Discourse 16 条 58,213，已剔除 1978 年导论层）、法文 2 部 63 条（Attiret 1743 年北京书简 60 条 43,534；Watelet〈LE JARDIN CHINOIS〉3 条 10,448）、德文 1 部 25 条（Gothein《Geschichte der Gartenkunst》第十四章 102,290）。共 135 条 384,944 字元。法语/德语/法语 OCR 3 部 `verification: B`、`quality_flag: "OCR 未校勘"`，不改 OCR 错字。
- **多语言快照只取原文层**：青空文庫去冒頭の記号説明・底本情報与 ［＃…］ 注記/ルビ；Project Gutenberg 去头尾与许可文本；#39803 仅取 1773 年原文层（PREFACE / Introduction / Discourse / FOOTNOTES [20]–[32]），1978 年 Richard Quaintance 导论/注释/参考书目一律不取；Internet Archive OCR 仅裁取目标章（Attiret 信 1743-11-01 / Watelet〈LE JARDIN CHINOIS〉/ Gothein 第 14 章 S. 319–363），页眉/页签/catchword/图注以正则剔除，正文 OCR 错字照录不改。
- **已知 OCR/解析粗糙处（未校勘）**：Attiret 页脚注（`*` 行）位于原页底位置，正文中保留（ATTR-025 结束于「des corps de」、ATTR-041 页脚注末尾接续下文「logis, en un mot dans le total;…」、ATTR-026 为「* Ce font les titres des femmes…」）；窄栏逐行段已合并但个别段落边界由启发式判定。Gothein 的 `heading` 为页眉页码范围（`S. N` / `S. N–M`，由页眉 OCR 推定，缺页眉页由前后范围覆盖），`part` 分 China（GOTH-14-001..014）/ Japan（GOTH-14-015..025）。Watelet 仅 3 条（正文 14 段 / 作者注 / Remarques）。引用这些 OCR 文本须标注「OCR 未校勘，verification B」。
- **字段与索引**：work 新增 `language`/`script`/`source_kind`/`gaiji`；多语言 `pages[]` 为快照元数据（slug = 来源 id，含 file/sha256/snapshot_bytes/snapshot_chars/snapshot_lines/site/url/retrieved/license，无 revid）；条目新增 `pua_placeholders`/`gaiji_placeholders`/`gaiji_resolved`。`manifest.counts` 增 `classic_by_language`（zh/ja/en/fr/de）/ `classic_by_source_kind` / `classic_global_snapshots: 7`；`crossrefs.classics` 增 `by_language` / `by_source_kind`；`manifest.inputs` 175（2026-12-25 新增 7 份多语言快照 + `global/index.json`；2026-12-26 新增 6 份維基文庫快照与 `collations-review.json`）。
- **对照口径（2026-12-25 用户接受）**：揚州畫舫錄（YZHF）、武林舊事（WLJS）、東京夢華錄（DJHL）为非苏州比较参照，不計入 108 園覆蓋；全文仍入语料、检索与目录（2026-12-25 時 26 部 / 1488 條不變；2026-12-26 增補後 28 部 / 2356 條），但在 108 园字面提及（garden_mentions_literal → GARDEN_KB_LINKS）与景点出处（LANDMARK_KB_LINKS）扫描中整部排除（`lib.mjs` 的 `GARDEN_SCAN_EXCLUDED_WORKS`）。
- **检索**：`tokenize` 升级为 `cjk-bigram+kana-bigram+latin-word-v2`，新增 `foldLatin`（小写 + ß→ss、œ→oe、æ→ae、ø→o、ł→l、đ→d、þ→th，再 NFD 去组合变音符）；`kb.mjs search` 的整串子串回退与打分同步折叠（`Pékin` 可被 `pekin` 命中）。词项 94,039 → 233,588，文档 1,484 → 2,274。
- **来源与登记**：`sources.json` 27 → 45 条（新增 7 `ws-*` + `aozora-51215` / `pg-769` / `pg-54720` / `pg-39803` / `ia-lettresdifiant27pari` / `ia-essaisurlesjardi00wate` / `ia-dbc.wroc.pl.008617`）；`open-sources.json` 19 → 22 项（OR-001 更新至 19 部 105 页；新增 OR-020 青空文庫、OR-021 Project Gutenberg、OR-022 Internet Archive，均 `ingested` / `public-domain`）；`ontology.json` namespaces 19 → 33（新增 FCMP/ZWJW/TAMY/YZHF/DJHL/WLJS/LYQL/SHYJ/BOT/FORT/CHAM/ATTR/WATEL/GOTH），WORK 26、OR 22、`verification_levels.B` 说明补 OCR 未校勘。
- **字面提及（排除 3 部对照作品后）**：扫描记录 1,459 → 2,000 条（不含 YZHF/WLJS/DJHL 232 条），19 园有字面命中（正名 577 / 别名 9 / 误配排除 38）；《浮生六記》《履園叢話》等既有引文核验 47 条不受影响（全 PASS）；`GARDEN_KB_LINKS` 26 园、`LANDMARK_KB_LINKS` 88 景点、`KB_ENTRY_TITLES` 437、`KB_QUOTE_TEXT` 51、`kb.generated.ts` 126,573 B；`kb.views.generated.ts` 76,516 B（99 标题/99 原文，YY-09-02 note 修正后 +96 B；2026-12-25 时为 22 园 / 87 景点 / 416 / 30 / 111,789 B / 76,420 B）。
- **与 M3 二批评估的关系**：`source-evaluations.md` 原结论「M3 本轮 9 部均不入库」为当时口径；M4 按用户「覆盖更多古籍 + 全球其他语言有价值材料」指令，入其 4（陶庵夢憶、揚州畫舫錄、武林舊事、東京夢華錄）＋另 3 部中文（范村梅譜、中吳紀聞、洛陽伽藍記），遵生八牋、吳郡志、吳門表隱、帝京景物略、廣羣芳譜 仍未入库（已在该文档末尾追加状态更新；2026-12-26 再入《遵生八牋》選卷與《吳門表隱》試點後，未入庫者為吳郡志、帝京景物略、廣羣芳譜 3 部，見本節末增補）。
- **未做/未验证**：未对 OCR 3 部人工校勘（只做结构与页眉/页签/catchword 清洗）；未人工逐字对校维基文库 71 页转录；日文/法文/德文文本仅自动解析，未人工复核；未对多语言条目做独立引文核验；未 commit/push（回写工作树，由用户决定提交）。

《遵生八牋》選卷增補（KB 2.6.0-phase3，2026-12-26）新增：

- **新增 1 部中文古籍 5 卷 416 條（維基文庫 5 頁）**：`zunsheng-bajian`（ZSBJ，明·高濂）——卷七 32 條、卷八 77 條、卷十四 30 條、卷十五 77 條、卷十六 200 條；純漢字 91,429 / 含標點字元 113,927；卷首小引 2 條（卷七、卷十四，`heading_source: editor`、`kind: volume-preface`），其餘 414 條 `heading_source: source`、`kind: section`。維基文庫累計 20 部 1769 條 / 110 頁；全庫 27 部 1904 條（5 種語言）/ 純漢字 567,986 / 含標點字元 1,070,104；搜索索引 2691 文檔 / 259,183 詞項。
- **抓取**：`fetch-open.mjs` 更新 `FETCH_DATE='2026-12-26'`，`WIKISOURCE_PAGES` 增 `zunsheng-bajian-{07,08,14,15,16}`（rev 853245 / 1504965 / 2609569 / 2491395 / 853254；5 頁均無 Textquality、無 PD-old；卷八、卷十五分類含 `Category:包含Unicode私有区字符的条目`，卷十六含 `Category:植物`）；wikisource 索引 105 → 110 頁；`sources.json` 45 → 46（新增 `ws-zunsheng-bajian`），`open-sources.json` OR-001 更新至 20 部 110 頁。
- **切分口徑（編輯整理）**：卷八、卷十四、卷十六以原頁 `=` 標題為主，並按原頁獨立行小題表補切；卷七、卷十五原頁**無** `=` 標題，依原頁順序的獨立行小題表切分（curator 小題表：卷七 34 條、卷十五 78 條；卷十五層級經人工修正：9 個長題 level 0、〈焚香七要〉/〈香方〉 level 1 與其子目 level 2、其餘直接子題 level 1）；空容器標題 16 個（卷七 3、卷八 6、卷十五 1、卷十六 6）不生成條目，只作 `part` / `chapter` 容器；卷七、卷十四卷首無標題正文作「卷首小引」（`heading_source: editor`）。
- **PUA 佔位**：`wrapRawPua()` 將裸私有區字元包為 `{{PUA|c}}`，統一經 `resolveTemplate('PUA')` → `〓` 並記 `pua_placeholders`（12 處 / 11 條：卷七 1、卷八 1、卷十五 3、卷十六 7）；卷十六 `Category:植物` 分類連結剔除；無殘留 `{{` / `}}` / 標題行。
- **核驗與 PD**：5 卷均無 `Textquality` → `verification: A`；未掛 `PD-old`，依作者高濂（明萬曆間人，萬曆辛卯 1591 自序）逝世年代判定，記於 `sources.json` / `quality_note`；全庫 B 仍 4 部 145 條、A 23 部 1759 條。
- **citations 復核**：CIT-003（書齋）增列 `ZSBJ-07-010`（首段與 CWZ-01-007 LCS 10 字 / 與 ZSBJ 12 字；次段與 CWZ 9 字 / 與 ZSBJ 24/34 字，僅「翠芸草」與「翠雲草」一字之差；全句與 ZSBJ 最長重合 33 字，仍判 adapted）並改寫 `attribution_note`；CIT-002/012/025/031/032 的 mention 註記補 ZSBJ 書證；其餘 46 條重掃無新增逐字命中；`kb_refs` 14 個條目 / 20 次段引用；`src/data/compendium.ts` 未改。
- **輸出與審計**：`kb.generated.ts` 116,665 B（`KB_ENTRY_TITLES` 417、`KB_QUOTE_TEXT` 31、`GARDEN_KB_LINKS` 22 園、`LANDMARK_KB_LINKS` 87 景點）；`kb.views.generated.ts` 76,420 B（映射內容未變，僅 `kbVersion` 串由 2.5.0-phase3 更新為 2.6.0-phase3）；兩份合計 193,085 B；字面掃描記錄 2000 → 2416 條，命中仍 19 園（正名 577 / 別名 9 / 誤配排除 38）；`manifest` 輸入 173 / 輸出 21；`kb:audit` 92/92 PASS。
- **未做/限制**：未人工逐字對校明萬曆刻本；卷七/卷十五標題與卷十五層級屬編者依原頁小題表整理，非原書/原頁 wikitext 標記；PUA 12 處僅 `〓` 佔位、未還原；空容器標題不生成條目（其正文確為空）；未 commit/push。

《吳門表隱》試點增補（KB 2.7.0-phase3，2026-12-26）新增：

- **新增 1 部中文古籍 5 卷 452 條（維基文庫 1 頁）**：`wumen-biaoyin`（WMBY，清·顧震濤）——卷一 95 條、卷二 92 條、卷三 115 條、卷四 80 條、卷五 70 條；純漢字 27,686 / 含標點字元 34,532；維基文庫累計 21 部 2221 條 / 111 頁；全庫 28 部 2356 條（5 種語言）/ 純漢字 595,672 / 含標點字元 1,104,636；搜索索引 3144 文檔 / 267,977 詞項。
- **抓取**：`fetch-open.mjs` 的 `WIKISOURCE_PAGES` 增 `wumen-biaoyin`（單頁 20 卷本，rev 8745193，pageid 106914，547,003 B，timestamp 2026-08-31T16:38:25Z；分類含 `Category:25%`、`Category:清朝`、`Category:顧震濤` 等，未挂 PD-old）；wikisource 索引 110 → 111 頁；`sources.json` 46 → 47（新增 `ws-wumen-biaoyin`），`open-sources.json` OR-001 更新至 21 部 111 頁。
- **切分口徑（試點）**：只取卷一至卷五（原頁 `==卷一==`…`==卷五==` 卷題分卷，遇 `==卷六==` 停止）；卷首「==吳門表隱詩==」題詠、卷六至卷二十（含坊表、吳郡名賢補遺、附錄、人物等）**未入庫**。每卷由空行分隔的單行條目組成，每塊 1 條（WMBY-01-001…WMBY-05-070）；原頁無條目標題，所有條目 `heading: null`、`heading_source: null`、`kind: paragraph`；`divisions` 5 卷（卷一–卷五），`pages` 僅 1 頁。原文照錄不改字、不加標點；缺字「□」17 處照錄未補；「虎邱」15 見照錄未改「虎丘」；原頁另有 3 處以花括號標記的生僻字描述（WMBY-04-019「吳{大弓}昧墓」「六直{大弓}陵山」2 處、WMBY-04-044「徐{處言}」1 處），係原頁編者所記字形部件、非模板殘留，照錄未改；無 PUA、無 SKchar、無外字（`pua_placeholders` 0）。
- **模板**：`{{*|…}}` → `〔注：…〕`；`{{参|篱|推测的缺字}}`（簡體「参」）→ `篱〔注：推测的缺字〕`；`{{!|𨮁|金粵}}` → `𨮁`；`{{YL|…}}` → 年號文字；`-{云}-` → `云`；`[[w:華佗|元化先生]]` → `元化先生`。
- **核驗與 PD**：`Textquality 25%` → work 與 452 條條目 `verification: B`、`quality_flag: "Textquality 25%"`；未挂 `PD-old`，依作者顧震濤（清道光間人，書中記至道光二十一年 1841）逝世年代判定，記於 `sources.json` / `quality_note`；未與清道光刻本對校。全庫 B 5 部 597 條（145 + 452）、A 23 部 1759 條。
- **字面提及與誤配排除**：WMBY 452 條全數參與 108 園字面掃描，命中 12 園（正名 13 / 別名 4）：拙政園 1、滄浪亭 1、獅子林 1、留園別名寒碧山莊 1、耦園別名涉園/小郁林 2、遂園別名慕家花園 1、西園 3、寒山寺 2、北寺塔 2、保聖寺 1、石佛寺 1、五峰園 1；其中新進榜 4 園（五峰園、保聖寺、石佛寺、遂園）。排除誤配 6 條（南園 3：WMBY-03-036/03-078/04-059 為蘇州舊南園非太倉南園；渔庄 1：WMBY-03-114「滸墅漁莊」非石湖 1932 年余覺漁莊；读书台 2：WMBY-02-067/068 光福拈花寺與穹窿山朱買臣讀書台非虞山昭明太子讀書台），`mention_exclusions` 24 → 30 條，排除誤配 38 → 44 處；掃描記錄 2416 → 2868 條，23 園有命中（正名 590 / 別名 13 / 誤配排除 44）。
- **citations**：47 條引文各段與 WMBY 452 條最長公共子串（`normCjk` 後）均 < 6 字，無新增逐字/改寫命中；`citations.json` 該增補僅改 `kb_version: "2.7.0-phase3"`（合併後另含 2026-12-26 內容核驗修訂，見上「原 2 條 unresolved 已改寫」）。
- **輸出與審計**：`kb.generated.ts` 123,995 B（`KB_ENTRY_TITLES` 434、`KB_QUOTE_TEXT` 48、`GARDEN_KB_LINKS` 26 園、`LANDMARK_KB_LINKS` 88 景點）；`kb.views.generated.ts` 76,420 B（映射內容未變，僅 `kbVersion` 串由 2.6.0-phase3 更新為 2.7.0-phase3）；兩份合計 200,415 B；`manifest` 輸入 174 / 輸出 21；`kb:audit` 92/92 PASS。
- **未做/限制**：未人工逐字對校清道光刻本（含底本訛字與闕文）；僅卷一至卷五為試點，卷六至卷二十與卷首詩未入庫；原頁無條目標題故 `heading` 全 null，導出標題由 entryId 呈現；未與他本對校；未 push。

2026-12-26 合併（KB 2.7.0-phase3 + 內容核驗修訂，r21/kb-m5-integrated）新增：

- **合併狀態**：`r20/kb-m5-verify`（252123e，KB 2.5.0 + M5 內容核驗）與 `r19/kb-m5`（5920515，KB 2.6.0 遵生八牋 + KB 2.7.0 吳門表隱）合併，`kb_version` 取 `2.7.0-phase3`、`schema_version` 2.0.0 不變；8 個衝突文件（3 份文檔 + `citations.json` + 4 個生成物）解決後重跑 `collate-open` / `build` / `export` 重生成。
- **計數**：開放典籍 28 部 2356 條（維基文庫 21 部 2221 條 / 111 頁 + 多語言 7 部 135 條）、純漢字 595,672 / 含標點字元 1,104,636；citations 1 verbatim / 11 partial / 1 adapted / 34 editorial / 0 unresolved（分段 verbatim 15 / adapted 6 / editorial 48 / unresolved 0，共 69 段）；字面掃描 2868 條、23 園（正名 590 / 別名 13 / 誤配排除 44）；`manifest` 輸入 175 / 輸出 21；審計 92/92 PASS。
- **導出層**：`kb.generated.ts` 126,573 B（`KB_ENTRY_TITLES` 437、`KB_QUOTE_TEXT` 51、`GARDEN_KB_LINKS` 26 園、`LANDMARK_KB_LINKS` 88 景點、`COMPENDIUM_CITATIONS` 47）；`kb.views.generated.ts` 76,516 B（YY-09-02 note 修正 +96 B）；兩份合計 203,089 B。
