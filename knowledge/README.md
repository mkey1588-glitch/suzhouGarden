# 苏州园林知识库（Suzhou Classical Gardens Knowledge Base）· v2

本目录是「苏州园林博览馆（SuzhouGardens）」项目的结构化文献、古籍图式与研究笔记知识库，为前端与三维引擎的核心模块——**博物总览（museum）**、**三维园林沉浸（immersion）**、**六层建筑拆解（anatomy）**、**DIY 造园工坊（workshop）**、**《园冶》营造百科图谱（compendium）**、**对照图志（dossier）**——提供可溯源、严守版权边界且**机器可检索**的园林知识底座。

**v2（2026-12-22）新增**：在 v1 人读文献（《园冶》全本、《园道》书目与笔记、reading-list）之上，建立四层架构——L0 原典层、L1 语料层（JSONL）、L2 知识层（索引/本体/来源/模块映射）、L3 应用层（零依赖构建/审计/查询 CLI），并入库**中国园林总论层**与**《园道》公开层逐节条目**。引擎位于 [`kb/`](./kb/README.md)，数据模式见 [`kb/schema/kb-schema.md`](./kb/schema/kb-schema.md)。

**v2.1 二期·开放知识扩容（2026-12-22）新增**：在既有四层架构上建立**开放典籍层**与**开放资源登记**——从维基文库（中文）抓取并解析 **8 部公有领域古籍全文（29 页 / 577 条 / 纯汉字 73857，三期 M2 后共 12 部 34 页 715 条 103446 字）**，结构化为 `WORK/CWZ/XQOJ/YLSP/GR` 命名空间；抓取 **Wikidata 九园实体**；建立 `open-sources.json` **19 项开放资源登记**（`OR-001`…`OR-019`：古籍文本 / 数据集 / 网站 / 开源仓库，四态 `ingested/queued/linked/evaluated-not-adopted` 与九值 `license_class`）。版本号 `KB_VERSION = 2.1.0-phase2`；`schema_version` 保持 `2.0.0`（向后兼容的新增）。详见 [`sources/open/README.md`](./sources/open/README.md)。

**v2.3 三期·融合与校核（2026-12-22/23）新增**：M1 建立引文核验登记 `citations.json`（47 条 compendium 引文型字段，`CIT-*`，逐条复算 verbatim / partial / adapted / editorial / unresolved）、园名别名表 `garden-aliases.json`（62 条别名 / 50 园 + 误配排除）与字面提及索引、导出层 `src/data/kb.generated.ts`（`kb:export`，`--check` 逐字节校验）；M2 增补开放典籍 4 部 138 条（《履園叢話》卷二十 LYCH 57 条 / 《浮生六記》卷二・卷四 FSLJ 59 条 / 《瓶史》PS 13 条 / 《瓶花譜》PH 9 条），修复 parse-open 将 `-{云}-` 整段删除的丢字 bug（回补 13 字），新增 7 条园名误配排除 + 3 条景点误配排除（园名排除 20 条 / 景点排除 6 条），并为未校勘原典（`Textquality 0%/25%`）增加 work/条目 `verification: B` 约定与审计项。版本号 `KB_VERSION = 2.3.0-phase3`；`schema_version` 保持 `2.0.0`（仅向后兼容新增）。详见 [`kb/README.md`](./kb/README.md) 与 [`kb/schema/kb-schema.md`](./kb/schema/kb-schema.md)。

**v2.4 三期 M3·收尾与视图映射（2026-12-25）新增**：修复 M2 提交损坏的 `kb-schema.md`（重复副本 12 次 → 单一文档，加 `schema:single-doc` 审计）；拓展书目对账 `backlog-progress.json`（6 条已入库：BK-001/002/006/009/010/013，build 回写 `corpus/backlog.books.jsonl`）；OR-003/004/005 对校快照 `sources/open/collation/`（5 页，独立于 34 页 wikisource 索引）+ `collations.json`（COL-001/002/003，只登记不替换主本，OR 转 `evaluated-not-adopted`）；古画元数据登记 `image-sources.json`（IMG-001..005 ↔ BK-033..037，不下载图像、v2.4 初版未联网复核；2026-12-26 已逐条联网复核，见下）；F3/F4 视图映射 `anatomy-map.json`（6 层/4 构件/31 形制/126 锚点）、`design-motifs.json`（漏窗 10/铺地 7/评语 2）、`poetic-quote-sources.json`（437 机位/386 条/逐字命中 0，`entries: []`）；二批源评估 `source-evaluations.md`（M3 当时 9 部均不入库）；第二导出层 `src/data/kb.views.generated.ts`（v2.4 时 76,420 B；2026-12-26 核验修订后 76,516 B）；修复 `LICENSES.md` 旧机器路径；审计 76 → **86 项**。版本号 `KB_VERSION = 2.4.0-phase3`；`schema_version` 保持 `2.0.0`。详见 [`kb/README.md`](./kb/README.md)。

**v2.5 全球化扩建（2026-12-25）新增**：开放典籍层由 12 部扩至 **26 部 / 1488 条 / 5 种语言（zh、ja、en、fr、de）**——维基文库（中文）新增 7 部 638 条（累计 19 部 1353 条 / 105 页），另增 7 部多语言公有领域全文（青空文庫《上海遊記》ja 21 条；Project Gutenberg 英文 3 部 26 条；Internet Archive OCR 法文 2 部 63 条、德文 1 部 25 条；共 135 条）；合计纯汉字 **476557** / 含标点字元 **956177**；新增 14 个命名空间（本体共 33）、`sources.json` 升至 45 条、`open-sources.json` 升至 22 项（OR-020 青空文庫 / OR-021 Project Gutenberg / OR-022 Internet Archive，`ingested` 5）；`tokenize()` 升级为 `cjk-bigram+kana-bigram+latin-word-v2`（新增假名二元组与 `foldLatin` 拉丁变音折叠）；新增 6 项审计（§6），审计 86 → **92 项**；其中《揚州畫舫錄》《武林舊事》《東京夢華錄》3 部为非苏州比较参照，不計入 108 園覆蓋，在 108 園字面提及／景点出处扫描中整部排除（全文仍入语料与检索）。核验层级统一为「仅 `Textquality 0%/25%` 与 OCR 未校勘标 B」：B 共 4 部 145 条（《履園叢話》卷二十 Textquality 0% 57 条；ATTR 60 / WATEL 3 / GOTH 25 OCR 未校勘），其余 22 部 1343 条为 A（《雲林石譜》50%、《中吳紀聞》50%、《陶庵夢憶》卷頁 50%〈湖心亭看雪〉75% 以 `quality_flag` / `quality_note` 注明未校勘）（2026-12-26 增補《遵生八牋》選卷 416 條後，B 仍 4 部 145 條、A 23 部 1759 條，見下條 v2.6）。版本号 `KB_VERSION = 2.5.0-phase3`；`schema_version` 保持 `2.0.0`。详见 [`kb/README.md`](./kb/README.md) 与 [`sources/open/README.md`](./sources/open/README.md)。 2026-12-26 内容核验修订（并入 `2.7.0-phase3` 前版本号仍 `2.5.0-phase3`）：古画 5 条逐条联网复核并新增 `verified_on`/`verified_status`；新增 `collations-review.json` 并合并入 `collations.json` 的 `manual_review`；CIT-028/035 改写为逐字《長物志》原文并同步改 `compendium.ts`（引文分布 1 verbatim / 11 partial / 1 adapted / 34 editorial / 0 unresolved）；`poetic-quote-sources.json` note 澄清两套机位口径（329/307 与 437/386）并重算 5 字滑窗；`manifest.inputs` 168 → 169（合併後 175）；详见 [`kb/README.md`](./kb/README.md)。

**v2.6 《遵生八牋》选卷增补（2026-12-26）新增**：开放典籍层由 26 部扩至 **27 部 / 1904 条 / 5 种语言**——维基文库（中文）新增《遵生八牋》选卷 5 卷 416 条（卷七 32 / 卷八 77 / 卷十四 30 / 卷十五 77 / 卷十六 200；纯汉字 91429 / 字元 113927；5 页，累计 20 部 1769 条 / 110 页；纯汉字 555722 / 字元 685160）；合计纯汉字 **567986** / 含标点字元 **1070104**；新增 `ZSBJ` 命名空间（本体 33 → 34，WORK 26 → 27），`sources.json` 升至 46 条（`ws-zunsheng-bajian`），OR-001 更新至 20 部 110 页；`{{PUA}}`/裸私有区字元 12 处（11 条）以 `〓` 占位并记码位；citations 复核：CIT-003 增列 `ZSBJ-07-010`（近逐字，仍判 adapted）并修订 5 条 mention；核验层级沿用「仅 Textquality 0%/25% 与 OCR 未校勘标 B」（ZSBJ 无 Textquality → A；B 仍 4 部 145 条，A 23 部 1759 条）；审计仍 **92 项**。版本号 `KB_VERSION = 2.6.0-phase3`；`schema_version` 保持 `2.0.0`。详见 [`kb/README.md`](./kb/README.md) 与 [`sources/open/README.md`](./sources/open/README.md)。

**v2.7 《吳門表隱》试点增补（2026-12-26）新增**：开放典籍层由 27 部扩至 **28 部 / 2356 条 / 5 种语言**——维基文库（中文）新增《吳門表隱》试点 5 卷 452 条（卷一 95 / 卷二 92 / 卷三 115 / 卷四 80 / 卷五 70；纯汉字 27686 / 字元 34532；维基文库 1 页，累计 21 部 2221 条 / 111 页；纯汉字 583408 / 字元 719692）；合计纯汉字 **595672** / 含标点字元 **1104636**；新增 `WMBY` 命名空间（本体 34 → 35，WORK 27 → 28），`sources.json` 升至 47 条（`ws-wumen-biaoyin`），OR-001 更新至 21 部 111 页；`verification: B`（Textquality 25%、452 条），全库 B 5 部 597 条、A 23 部 1759 条；园名误配排除 24 → 30 条（WMBY 6 条），字面命中 23 园（正名 590 / 别名 13 / 误配排除 44）；审计仍 **92 项**。版本号 `KB_VERSION = 2.7.0-phase3`；`schema_version` 保持 `2.0.0`。详见 [`kb/README.md`](./kb/README.md) 与 [`sources/open/README.md`](./sources/open/README.md)。

---

## 一、知识库总索引（Master Index）

| 路径 | 内容概述 | 资料形态 | 版权状态 | 对应项目模块 |
| :--- | :--- | :--- | :--- | :--- |
| [`sources/yuanye/`](./sources/yuanye/) | 明·计成《园冶》（崇祯七年 1634 刊）原典全文（15 篇 170 段）、底本与版本源流、原创白话释义、要点、苏州实例对照、校记，以及术语表（`glossary.json` 101 条）与 235 幅原刊图式编目 | 公有领域古籍全文 + 原创释义与词表 | 原文可全文入库；释义/词表/形制描述为本库原创 | 全模块 |
| [`sources/yuanye/figures/`](./sources/yuanye/figures/) | 原刊营造图式 235 幅编目（屋宇 11、装折 62、栏杆 100、门窗 31、墙垣 16、铺地 15）、原创形制描述、合规扫描图（`images/`）与许可清单（`LICENSES.md`） | 图式编目 + 公有领域扫描图 | 原刊公有领域；扫描图逐件登记复用许可 | anatomy、workshop、compendium |
| [`sources/yuandao/`](./sources/yuandao/) | 居阅时《园道》（上海人民出版社 2012）之书目档案（`bibliographic.md`）、校订目录（`toc.md`）、原创研读笔记（`notes.md`，含逐章导览）与**逐节知识条目**（`sections.json`，52 条 `YD-xx-yy`） | 公开层：书目 + 目录 + 原创条目/笔记 | **受版权保护**：不收录全文或近似全文转述；逐节条目为原创摘要，全部标 `not-verified-against-book` | museum、immersion、dossier、workshop |
| [`sources/general/`](./sources/general/) | 中国园林总论层：`overview.md`（可读综述）与 `entries.json`（16 条 `CNG-001`–`CNG-016`：四类园林、地域流派、江南特征、苏州历史脉络、UNESCO 九园、108 园四批、造园要素、造园思想、借景、造景十二法、晚明典籍、香山帮、园主精神、花木、文献） | 原创汇编条目，逐条标 `verified`/`framework` 与来源 | 本库原创汇编 | museum、immersion、anatomy、workshop、compendium、dossier |
| [`sources/yuanye-chongqing/`](./sources/yuanye-chongqing/) | 重庆出版社出版《园冶》现代版本的版本核考、书目元数据、目录与原创笔记 | 现代译注本版本辨析与原创笔记 | **受版权保护**（仅书目、目录、自写笔记） | museum、workshop |
| [`sources/open/`](./sources/open/README.md) | **开放典籍层（二期 + 三期 M2 + 2026-12-25 全球化扩建 + 2026-12-26《遵生八牋》選卷、《吳門表隱》試點增補）**：**28 部 / 2356 条 / 5 种语言**。维基文库（中文）**21 部 2221 条 / 111 页 / 纯汉字 583408 / 字元 719692**——原 12 部（《長物志》277、《閑情偶寄》110、《雲林石譜》118、《洛陽名園記》23、《吳興園林記》36、蘇舜欽《滄浪亭記》4、歸有光《滄浪亭記》2、《梅花墅記》7、《履園叢話》卷二十 57、《浮生六記》卷二/卷四 59、《瓶史》13、《瓶花譜》9）＋2026-12-25 新增 7 部（《陶庵夢憶》TAMY 130、《揚州畫舫錄》YZHF 42、《武林舊事》WLJS 103、《東京夢華錄》DJHL 87、《范村梅譜》FCMP 14、《中吳紀聞》ZWJW 222、《洛陽伽藍記》LYQL 40）＋2026-12-26 新增《遵生八牋》選卷 5 卷 416 條（ZSBJ：卷七 32、卷八 77、卷十四 30、卷十五 77、卷十六 200）＋《吳門表隱》試點 5 卷 452 條（WMBY：卷一 95、卷二 92、卷三 115、卷四 80、卷五 70）；多语言 **7 部 135 条 / 字元 384944（汉字 12264）**——《上海遊記》SHYJ（ja，21）、《The Book of Tea》BOT（en，7）、《Fortune CHAP. XIII》FORT（en，3）、《An Explanatory Discourse》CHAM（en，16）、Attiret 书简 ATTR（fr，60）、Watelet〈LE JARDIN CHINOIS〉WATEL（fr，3）、Gothein 第十四章 GOTH（de，25）。原始快照 `wikisource/*.wikitext` + `index.json`（111 页，revid/sha256）+ `skchar-map.json`、多语言 `global/*.txt`（7 份）+ `global/index.json`、解析数据 `classics.json`、Wikidata 九园实体 `wikidata-gardens.json` | 公有领域古籍全文（维基文库转录 + 多语言原文快照）+ 抓取元数据 | 古籍原文公有领域；维基文库转录文本 CC BY-SA 4.0；多语言快照逐份 sha256 与许可；逐页记录 revid/oldid；5 部 597 条 `verification: B`（《履園叢話》卷二十 Textquality 0%；ATTR / WATEL / GOTH OCR 未校勘；《吳門表隱》Textquality 25% 試點 452 條），其余 23 部 1759 条 A（含 2026-12-26 新增 ZSBJ 5 卷 416 條，無 Textquality） | museum、immersion、anatomy、workshop、compendium、dossier |
| [`kb/`](./kb/README.md) | **知识库 v2 引擎（2.7.0-phase3）**：本体 `ontology.json`（35 命名空间）、来源 `sources.json`（47 条）、开放资源登记 `open-sources.json`（22 项 `OR-*`）、引文核验 `citations.json`（47 条 `CIT-*`）、园名别名 `garden-aliases.json`（62 条别名 + 30 条园名排除 + 12 条景点排除）、M3 对账/对校/古画/映射/评估 `backlog-progress.json` / `collations.json` / `collations-review.json` / `image-sources.json` / `anatomy-map.json` / `design-motifs.json` / `poetic-quote-sources.json` / `source-evaluations.md`、模块映射 `modules.json`、语料 `corpus/*.jsonl`（11 个）、索引 `index/*.json`（`search.json` 3144 文档 / 267977 词项）、生成物 `generated/`（6 个）、清单 `manifest.json`（输入 175 / 输出 21）、模式 `schema/kb-schema.md`、工具 `tools/{lib,fetch-open,parse-open,collate-open,build,audit,export,kb}.mjs` | 机器可读语料/索引 + 工具 + 两份前端导出层 | 语料按来源分层，见各记录 `copyright_status` / `copyright` | 全模块 |
| [`reading-list.md`](./reading-list.md) | 拓展书目与后续入库清单（41 条，S/A/B 分级，六大类 + 入库路线图） | 核验书目与路线图 | 本库原创书目评述 | 全模块规划；已结构化为 `kb/corpus/backlog.books.jsonl`（`BK-*`） |
| [`_private/`](./_private/README.md) | 本机私人研读区（可存放合法自有的纸书扫描/电子文献供本机研读与索引） | 本机私有资料（仓库仅留说明文档） | **不提交、不公开、不部署**（根 `.gitignore` 排除） | 本机研读辅助 |

---

## 二、v2 分层架构与目录树

| 层 | 负责 | 位置 |
| :--- | :--- | :--- |
| **L0 原典层** | 人读文献：原文、校记、释义、术语、图式、目录、笔记 | `knowledge/sources/` |
| **L1 语料层** | 可引用的最小知识单元（稳定 ID + 来源锚点 + 版权状态） | `knowledge/kb/corpus/*.jsonl` |
| **L2 知识层** | 本体、来源登记、模块映射、倒排索引、交叉引用、108 园索引 | `knowledge/kb/{ontology,sources,modules}.json`、`kb/index/*.json` |
| **L3 应用层** | 构建/审计/查询 CLI；模块升级钩子；统计与覆盖报告 | `knowledge/kb/tools/`、`kb/generated/`、`modules.json` |

```text
knowledge/
├── README.md                       # 本文件：总索引、v2 架构、编号规范、版权政策、维护契约
├── reading-list.md                 # 41 条 S/A/B 分级拓展书目（→ BK-001..041）
├── _private/
│   └── README.md                   # 本地私人研读区说明（目录内其余文件被 .gitignore 忽略）
├── kb/                             # ── 知识库 v2 引擎（2.7.0-phase3）──
│   ├── README.md                   # 引擎用法与维护契约
│   ├── ontology.json               # 35 个命名空间 / 20 条关系 / 模块码 / 核验层级
│   ├── sources.json                # 47 个来源登记（一期 19 + 二期维基文库 ws-* 8 + 三期 M2 ws-* 4 + 2026-12-25 ws-* 7 + 多语言 7 + 2026-12-26 ws-* 2）
│   ├── open-sources.json           # 22 项开放资源登记（OR-001..022，四态 + 九值 license_class；2026-12-25: ingested 5 / evaluated-not-adopted 6 / linked 11）
│   ├── citations.json              # 引文核验登记（47 条 CIT-*）
│   ├── garden-aliases.json         # 园名别名表（62 条别名 / 50 园 + 30 条园名排除 + 12 条景点排除）
│   ├── backlog-progress.json       # M3 拓展书目入库对账（6 条已入库）
│   ├── collations.json             # M3 对校记录 COL-001..003（OR-003/004/005，只登记不替换主本）
│   ├── image-sources.json          # M3 古画元数据登记 IMG-001..005 ↔ BK-033..037（2026-12-26 联网复核，不下载图像）
│   ├── anatomy-map.json            # M3 拆解映射（6 层 / 4 构件 / 31 形制 / 126 锚点）
│   ├── design-motifs.json          # M3 纹样铺地锚点（漏窗 10 / 铺地 7）+ 工坊评语 2 条
│   ├── poetic-quote-sources.json   # M3 机位 poeticQuote 只读扫描（437/386/381，逐字命中 0，entries: []）
│   ├── source-evaluations.md       # M3 二批开放典籍源评估（9 部；§五 M4 事后对账实际入库 4 部；§5.4 核验口径统一）
│   ├── modules.json                # 6 模块 ↔ KB 输入 / 视图 / 数据文件 / 升级钩子 + open_sources
│   ├── manifest.json               # 计数 + 输入(175)/输出(21) sha256（无时间戳，确定性）
│   ├── schema/kb-schema.md         # 数据模式（单一文档，kb-schema 2.0.0 · KB 2.7.0-phase3）
│   ├── tools/{lib,fetch-open,parse-open,collate-open,build,audit,export,kb}.mjs   # 零依赖 Node 工具（仅 fetch-open 联网）
│   ├── corpus/                     # 11 个 JSONL：yuanye.{chapters,paragraphs,glossary,figures}、
│   │                               #   yuandao.sections、general.entries、backlog.books、gardens、
│   │                               #   classics.{works,entries}、open.resources
│   ├── index/                      # search.json（3144 文档 / 267977 词项）、crossrefs.json、gardens.json、citations.json
│   └── generated/                  # kb-stats.md、yuandao.coverage.{md,json}、classics.catalog.md、open-registry.md、citations.report.md
└── sources/
    ├── yuanye/                     # 《园冶》全本（公有领域）
    │   ├── README.md               # 底本、对校本、校勘体例与 15 篇统计表（审计逐项核对）
    │   ├── 00-front-matter.md      # 卷首：冶敘、題詞、自序、三卷目录（17 段）
    │   ├── 01-xingzaolun.md … 14-zishi.md   # 卷一至卷三 13 篇 + 自识（两位序号-拼音.md）
    │   ├── glossary.md / glossary.json      # 101 术语
    │   └── figures/                # catalog.md / catalog.json（235 图式 YYF-*）/ LICENSES.md / images/（235 JPG）
    ├── yuandao/                    # 《园道》（受版权保护，公开层）
    │   ├── bibliographic.md        # 书目（2012 目标版 / 2006 初版 / 2025 新版待核）
    │   ├── toc.md                  # 校订目录（含 YD 编号、覆盖标记、「置→罩」校订）
    │   ├── notes.md                # 原创研读（核心观点、方法、逐章导览、覆盖边界）
    │   └── sections.json           # 52 条逐节条目数据源（→ corpus yuandao.sections.jsonl）
    ├── general/                    # 中国园林总论层
    │   ├── README.md               # 条目字段与核验口径
    │   ├── overview.md             # 可读综述
    │   └── entries.json            # 16 条 CNG 数据源
    ├── yuanye-chongqing/           # 重庆出版社现代版《园冶》（受版权保护：书目/目录/笔记）
    └── open/                       # 开放典籍层（二期 + 三期 M2 + 2026-12-25 全球化扩建 + 2026-12-26 增補 ZSBJ、WMBY 試點；详见 open/README.md）
        ├── README.md               # 数据布局、抓取/解析用法、许可规则、SKchar 约定、计数
        ├── classics.json           # 28 部 2356 条解析数据（5 种语言；parse-open.mjs 生成，build.mjs 读取）
        ├── wikidata-gardens.json   # Wikidata 九园实体（Q1076650 / Q6553852 / Q1193715 / Q6925405 / Q5600169 / Q6555424 / Q5522381 / Q3372384 / Q2459376）
        ├── wikisource/
        │   ├── index.json          # 111 页抓取索引（revid/timestamp/api_sha1/sha256/url/oldid_url/categories/license）
        │   ├── skchar-map.json     # Module:SKchar rev 14097288 抽取的 41 码映射
        │   └── <slug>.wikitext     # 111 个原始快照（原 34 页 + 2026-12-25 新增 71 页 + 2026-12-26 新增 6 页：taoan-mengyi-*、yangzhou-huafanglu-*、wulin-jiushi-*、dongjing-menghualu-*、fancun-meipu、zhongwu-jiwen-*、luoyang-qielanji-*、zunsheng-bajian-07/08/14/15/16、wumen-biaoyin；slug 清单见 index.json）
        └── global/                 # 多语言公有领域原文快照（2026-12-25）
            ├── index.json          # 7 份快照索引（file/bytes/sha256/license/url）
            ├── aozora-51215-shanghai-yuki.txt
            ├── gutenberg-769-book-of-tea.txt / gutenberg-54720-chap13.txt / gutenberg-39803-explanatory-discourse.txt
            └── internet-archive-lettres27-attiret-1743.txt / internet-archive-watelet-jardin-chinois.txt / internet-archive-gothein-bd2-kap14.txt
```

> **与前端工程的隔离原则**：`knowledge/` 是独立文献与知识资产目录，不参与 `src/` 编译打包，不影响 `npm run typecheck` / `npm run build`。前端消费 KB 时应通过显式导入脚本或受控构建读取 `kb/corpus`、`kb/index`，并在 UI 标注出处与核验层级。

---

## 三、快速上手（v2 工具）

在仓库根目录执行（Node ≥ 18，零依赖）：

```bash
npm run kb:build      # 构建：sources + classics.json + open-sources.json → corpus/index/generated/manifest
npm run kb:audit      # 审计：92 项，必须 PASS
npm run kb:stats      # 统计快照
npm run kb:search -- 借景   # 检索（或直接 node knowledge/kb/tools/kb.mjs search 借景）

node knowledge/kb/tools/kb.mjs search 花木 --type yuanye.paragraph --limit 5
node knowledge/kb/tools/kb.mjs get YY-02-01        # 《园冶》段：原文+释义
node knowledge/kb/tools/kb.mjs get YD-09-01        # 《园道》节条目（含 coverage/来源/限定语）
node knowledge/kb/tools/kb.mjs get CNG-009         # 中国园林总论条目
node knowledge/kb/tools/kb.mjs related YY-13-06    # 反向引用：节/术语/园
node knowledge/kb/tools/kb.mjs garden 拙政园        # 该园在本库的全部提及
node knowledge/kb/tools/kb.mjs module museum       # 模块的 KB 输入与升级钩子
node knowledge/kb/tools/kb.mjs list yuandao        # 列出某类记录
node knowledge/kb/tools/kb.mjs audit               # 审计

# 二期：开放典籍层与开放资源
node knowledge/kb/tools/kb.mjs list classics                       # 28 部作品
node knowledge/kb/tools/kb.mjs list classic-entries --work luoyang-mingyuanji
node knowledge/kb/tools/kb.mjs list open                           # 22 项开放资源
node knowledge/kb/tools/kb.mjs get CWZ-03-012                      # 《長物志》卷三「太湖石」
node knowledge/kb/tools/kb.mjs get XQOJ-JS-02-006                  # 《閑情偶寄》「取景在借」
node knowledge/kb/tools/kb.mjs get YLSP-01-004                     # 《雲林石譜》「太湖石」
node knowledge/kb/tools/kb.mjs get GR-cltsq-001                    # 蘇舜欽《滄浪亭記》
node knowledge/kb/tools/kb.mjs get changwuzhi                      # 作品概览
node knowledge/kb/tools/kb.mjs get OR-002                          # 开放资源登记项
node knowledge/kb/tools/kb.mjs search 借景 --type classic          # 检索开放典籍层（前缀匹配）
node knowledge/kb/tools/kb.mjs related XQOJ-JS-02-006              # 作品/分卷/前条/后条/来源页
```

`--json` 附于任意查询命令输出机器可读结果。维护流程：**改数据源 → `kb:build` → `kb:audit`**（详见 [`kb/README.md`](./kb/README.md)）。

---

## 四、统一编号约定（ID Conventions）

全库采用稳定、机器友好的 ID（详见 [`kb/schema/kb-schema.md`](./kb/schema/kb-schema.md)）：

| 前缀 | 模式 | 含义 | 数量 | 示例 |
| :--- | :--- | :--- | ---: | :--- |
| `YY` | `YY-<篇 00–14>-<段>` | 《园冶》原文段，篇内自 01 连续 | 170 | `YY-01-01`（兴造论首段）、`YY-13-06`（借景名句） |
| `YYC` | `YYC-<00–14>` | 《园冶》篇目 | 15 | `YYC-02`（园说） |
| `YYG` | `YYG-<001–101>` | 《园冶》术语（原创释义） | 101 | `YYG-010`（借景） |
| `YYF` | `YYF-<篇拼音>-<三位序>` | 《园冶》原刊图式 | 235 | `YYF-wuyu-001`；通配 `YYF-zhuangzhe-*` |
| `YD` | `YD-<章 00/01–09/10>-<节>` | 《园道》章节条目（原创摘要） | 52 | `YD-05-02`（罩）、`YD-09-01`（拙政园隐居思想） |
| `CNG` | `CNG-<三位序>` | 中国园林总论条目 | 16 | `CNG-009`（虽由人作/巧于因借） |
| `BK` | `BK-<三位序>` | 拓展书目 | 41 | `BK-001`（《长物志》） |
| `G` | 源 slug / `G:<园名>` | 108 园索引副本 | 108 | `zhuozhengyuan` |
| `WORK` | work id（小写连字符） | 开放典籍作品（检索文档 id = work id） | 28 | `changwuzhi`、`xianqingouji`、`yunlinshipu`、`luoyang-mingyuanji`、`wuxing-yuanlinji`、`canglangting-su`、`canglangting-gui`、`meihuasuo`、`lvyuan-conghua`、`fusheng-liuji`、`pingshi`、`pinghuapu`、`taoan-mengyi`、`yangzhou-huafanglu`、`wulin-jiushi`、`dongjing-menghualu`、`fancun-meipu`、`zhongwu-jiwen`、`luoyang-qielanji`、`shanghai-yuki`、`book-of-tea`、`fortune-wanderings`、`chambers-explanatory-discourse`、`attiret-lettres`、`watelet-jardin-chinois`、`gothein-gartenkunst`、`zunsheng-bajian`、`wumen-biaoyin` |
| `LYCH` | `LYCH-<000–057>` | 《履園叢話》卷二十〈園林〉条目（56 园 + 〈造園〉总论；未校勘，`verification: B`） | 57 | `LYCH-007`（獅子林）、`LYCH-057`（造園） |
| `FSLJ` | `FSLJ-<02\|04>-<000–042>` | 《浮生六記》卷二〈閑情記趣〉/ 卷四〈浪遊記快〉段（按原页空行分段） | 59 | `FSLJ-04-032`（獅子林）、`FSLJ-04-011`（高義園） |
| `PS` | `PS-<000–013>` | 《瓶史》条目（小序 + 12 節） | 13 | `PS-001`（小序）、`PS-006`（擇水） |
| `PH` | `PH-<000–009>` | 《瓶花譜》条目（小引 + 8 節） | 9 | `PH-001`（小引）、`PH-003`（品花） |
| `CWZ` | `CWZ-<卷 01–12>-<000/001..>` | 《長物志》条目（四庫全書本） | 277 | `CWZ-01-001`（門）、`CWZ-03-012`（太湖石） |
| `XQOJ` | `XQOJ-(JS\|ZZ)-<篇 01–05>-<001..>` | 《閑情偶寄》条目（JS 居室部 / ZZ 種植部） | 110 | `XQOJ-JS-02-006`（取景在借） |
| `YLSP` | `YLSP-<00–04>-<001..>` | 《雲林石譜》条目（00 序 / 01 卷上 / 02 卷中 / 03 卷下 / 04 跋） | 118 | `YLSP-01-004`（太湖石） |
| `GR` | `GR-<篇>-<001..>` | 園記五篇条目（lymyj / wxylj / cltsq / cltgy / mhs） | 72 | `GR-lymyj-001`（洛陽名園記序）、`GR-cltsq-001` |
| `FCMP` | `FCMP-<001–014>` | 《范村梅譜》条目（宋·范成大；序 + 12 品 + 跋） | 14 | `FCMP-001` |
| `ZWJW` | `ZWJW-<卷 00–06>-<001..>` | 《中吳紀聞》条目（宋·龔明之；`Textquality 50%`，注明未校勘） | 222 | `ZWJW-00-001` |
| `TAMY` | `TAMY-<卷 00–10>-<001..>` | 《陶庵夢憶》条目（明·張岱；`Textquality 50%`，〈湖心亭看雪〉頁 75%） | 130 | `TAMY-00-001` |
| `YZHF` | `YZHF-<卷 00–18>-<001..>` | 《揚州畫舫錄》条目（清·李斗；非蘇州，供比較參照，不計入 108 園覆蓋） | 42 | `YZHF-00-001` |
| `DJHL` | `DJHL-<卷 00–10>-<001..>` | 《東京夢華錄》条目（宋·孟元老；非蘇州，供比較參照，不計入 108 園覆蓋） | 87 | `DJHL-00-001` |
| `WLJS` | `WLJS-<卷 00–10>-<001..>` | 《武林舊事》条目（宋·周密；非蘇州，供比較參照，不計入 108 園覆蓋） | 103 | `WLJS-00-001` |
| `LYQL` | `LYQL-<卷 00–05>-<001..>` | 《洛陽伽藍記》条目（北魏·楊衒之） | 40 | `LYQL-00-001` |
| `SHYJ` | `SHYJ-<節 01–21>-<001>` | 《上海遊記》条目（ja，芥川龍之介；青空文庫，外字 16 = 还原 2 + `〓` 佔位 14） | 21 | `SHYJ-01-001` |
| `BOT` | `BOT-<章 01–07>-<001>` | 《The Book of Tea》条目（en；PG #769） | 7 | `BOT-01-001` |
| `FORT` | `FORT-013-<000–002>` | 《Three Years' Wanderings…》CHAP. XIII（en；PG #54720） | 3 | `FORT-013-000` |
| `CHAM` | `CHAM-<部 01–04>-<001..>` | 《An Explanatory Discourse…》（en；PG #39803，已剔除 1978 年導論層） | 16 | `CHAM-01-001` |
| `ATTR` | `ATTR-<001–060>` | 《Lettre du Frère Attiret》（fr；Internet Archive OCR 未校勘 → `verification: B`） | 60 | `ATTR-001` |
| `WATEL` | `WATEL-<01–03>-<001..>` | 《Essai sur les jardins — LE JARDIN CHINOIS》（fr；OCR 未校勘 → B） | 3 | `WATEL-01-001` |
| `GOTH` | `GOTH-<14>-<001–025>` | 《Geschichte der Gartenkunst》XIV. China und Japan（de；OCR 未校勘 → B） | 25 | `GOTH-14-001` |
| `ZSBJ` | `ZSBJ-(07\|08\|14\|15\|16)-<001..>` | 《遵生八牋》選卷（明·高濂；卷七、八、十四–十六；卷首小引 2 條 editorial，其餘 414 條 source） | 416 | `ZSBJ-07-010`（高子書齋說） |
| `WMBY` | `WMBY-0[1-5]-<001..>` | 《吳門表隱》試點（清·顧震濤；卷一至卷五；原頁無標題，`heading: null`、`kind: paragraph`，`Textquality 25%` → `verification: B`） | 452 | `WMBY-02-030`（拙政園） |
| `OR` | `OR-<三位序>` | 开放资源登记 | 22 | `OR-001`（維基文庫）、`OR-002`（Wikidata 九园）、`OR-020`（青空文庫）、`OR-021`（Project Gutenberg）、`OR-022`（Internet Archive） |

**《园道》覆盖层级**（`sections.json.coverage`）：`public-source` 19 条（公开资料支撑要点）｜`outline-only` 31 条（仅目录定位）｜`edition-note` 2 条（版次注记）。全部条目 `verification.content = not-verified-against-book`。

**核验层级**：`A` 原典公有领域文本｜`B` 本库原创释义/条目（三期 M2 起：维基文库 `Textquality 0%/25%` 未校勘原典的 work 与条目亦标 `B`；2026-12-25 起 OCR 未校勘的 ATTR / WATEL / GOTH 亦标 `B`；其余作品（含 `Textquality 50%/75%` 与未挂 `PD-old` 但作者逝世逾保护期者）标 `A`，后者在 `quality_note` / `sources.json` 注明 PD 判定依据与未校勘提示，不视作已校勘底本）｜`C` 公开资料二次信息｜`D` 主题映射/编者推断｜`U` 未核/待补。

**后续扩展预留前缀**：`PT-`（开放获取古画）。二期已将原预留的 `CWZ-`、`XQOJ-`、`YLSP-`、`GR-` 正式启用（见上表）。

---

## 五、学术分寸：如何准确理解《园冶》的历史地位

普及读物常称「《园冶》是中国第一部造园专著」，本库秉持严谨的建筑史与文献学立场，作三点说明：

1. **准确界定——第一部系统的造园理论与实践专著**：明·吴江计成《园冶》（成书崇祯四年 1631，初刊崇祯七年 1634）是中国（乃至世界）现存**第一部系统总结造园理论、空间立意与具体营造技法**的专门著作。全书自《兴造论》《园说》立纲，继以《相地》《立基》《屋宇》《装折》《栏杆》《门窗》《墙垣》《铺地》《掇山》《选石》《借景》十一篇，附二百余幅细部图式（本库 235 幅），首次把「选址—构筑—装修—叠石—理水—因借」贯通为完整造园学体系。
2. **此前已有丰厚的先驱文献脉络**：《园冶》并非孤峰——历代园记（苏舜钦《沧浪亭记》、李格非《洛阳名园记》、周密《吴兴园林记》、文徵明《王氏拙政园记》、王世贞《弇山园记》等）、单项谱录（杜绾《云林石谱》、林有麟《素园石谱》）、官式工书（李诫《营造法式》）与晚明生活美学（文震亨《长物志》）均非以造园营建为单一对象的系统专论。
3. **地域与类型的历史边界**：《园冶》植根于明末江南（苏州吴中、扬州、金陵、润州一带）的**私家文人园林**实践，不涵盖皇家苑囿、寺观园林及北方、岭南、巴蜀等全部地域流派。故本库以《园冶》为理论原典，辅以《园道》（文化象征之道）、中国园林总论层与 reading-list 路线图（《营造法原》《长物志》、历代园记、现代测绘专著、各园地方志）多源互证。

---

## 六、版权与合规政策（Copyright Policy）

本知识库严格遵守《中华人民共和国著作权法》及国际通行的开放获取与学术引用规范，执行以下红线：

1. **公有领域文献：全文校录 + 原创阐释**
   - 作者逝世远超法定保护期且无版权争议的古籍原典（如《园冶》正文）可据可靠公有领域底本完整录入。
   - 所有白话释义、内容要点、术语定义、图式形制描述与苏州实例对照**必须完全原创**，严禁复制、改写或拼贴任何受版权保护的现代译注本（陈植《园冶注释》、张家骥《园冶全释》、重庆出版社现代版、Alison Hardie 英译本等）。
2. **受版权保护书籍：仅收书目、目录、原创条目与笔记**
   - 现当代专著、现代整理点校本、译注本及现代园志（如《园道》、重庆出版社版《园冶》、reading-list 中标明受版权保护的书目）**严禁全文收录或转述成近似全文**。
   - 《园道》公开层仅含：`bibliographic.md`（客观书目，未核实标「待核」，不编造 ISBN）、`toc.md`（事实性目录）、`notes.md`（原创笔记）、`sections.json`（逐节原创主题定位 + **公开资料要点**且逐条带 source + 原创研读）。`kb:audit` 以 `copyright:*` 五项守卫强制：`full_text_status` 标「未收录」、每条要点有有效 source、全部标 `not-verified-against-book`、单节文本合计 < 2000 字符。
   - 引用作者公开文章（如《文汇报》2019-02-22 署名文章）只作要点转述与短引，不整段转载，并注明出处；不得把该文表述为《园道》原书正文。
3. **古籍扫描图与古画图像：逐件核验再利用条款**
   - 仅当来源机构明确允许公有领域复用（CC0 / CC BY / 开放获取等）时方可下载入库，并在 `LICENSES.md` 登记来源馆藏、URL、页码与许可声明；条款不明者只编目不下载。严禁使用现代出版物的重绘图或摄影作品。
4. **本地私人研读区（`_private/`）：绝对隔离、不提交不部署**
   - 根 `.gitignore` 已忽略 `knowledge/_private/*` 并保留 `!knowledge/_private/README.md`。
   - 合法自有的扫描件/电子版仅可放 `knowledge/_private/` 供本机研读；构建工具输入/输出清单不含该目录，`kb:audit` 的 `privacy:*` 四项守卫确保不被提交、不被索引。
5. **开放典籍层与开放资源登记（二期）：只入公有领域或明确开放许可**
   - 开放典籍层仅收录维基文库（中文）上作者为宋、明、清人（逝世远超保护期）的古籍全文；111 页中 15 页页面分类直接标 `Category:PD-old`（《長物志》12 卷 + 《滄浪亭記》(蘇舜欽) + 《浮生六記》卷二/卷四 2 页），其余为作者/朝代/作品分类，《閑情偶寄》居室部 5 页无分类标签（总页 rev 1501662 为 `Category:PD-old`）、種植部 5 页为 `Category:植物`；2026-12-25 新增 7 部中文古籍（71 页）均未挂 `PD-old`，PD 性依作者卒年判定并记于 `sources.json` 与 `quality_note`；2026-12-26 新增《遵生八牋》選卷 5 页（ZSBJ）亦无 `PD-old`、无 Textquality，PD 依高濂明万历间人判定；《吳門表隱》1 页（2026-12-26 試點）亦无 `PD-old`、标 `Category:25%`（Textquality 25% → B），PD 依顧震濤（清道光間人）判定；逐页 `categories` 记录在 `wikisource/index.json`。逐页记录 `revid / timestamp / api_sha1 / sha256 / url / oldid_url / license`；原文照录不改字、不加标点。维基文库转录文本以 CC BY-SA 4.0 授权、古籍原文本身属公有领域，引用时注明「维基文库 revid/oldid」。
   - 多语言公有领域全文（7 部，`sources/open/global/`）仅收公有领域原文层：青空文庫《上海遊記》（芥川龍之介 1927 年卒）；Project Gutenberg #769 / #54720 / #39803（1906 / 1847 / 1773 刊；已剔除 PG 头尾许可与 #39803 的 1978 年 Richard Quaintance 导论/注释/参考书目层）；Internet Archive OCR 3 部（1749 / 1774 / 1914 刊）。快照逐份 sha256 见 `global/index.json`；原文照录、不统一繁简/不转写；OCR 3 部 `verification: B`、`quality_flag: "OCR 未校勘"`。
   - `open-sources.json` 的 `license_class` 九值中，**只有 `public-domain / cc0 / cc-by-sa-4.0 / cc-by-sa` 四类允许进入 `ingested` 或 `queued`**；`unclear`（条款未核实）、`copyrighted`、`gpl-3.0`、无 LICENSE 的仓库一律 `linked` 或 `evaluated-not-adopted`，**不抓取正文/代码**。`kb:audit` 的 `copyright:open-registry-no-unclear-ingest` 强制此规则。
   - 网站（ctext.org、书格、识典古籍、国图、苏州市园林局、UNESCO、中国非遗网、苏州非遗网、Commons、维基百科）与 GitHub 仓库（MIT 参考实现、Kanripo 两仓）仅登记入口/元数据/许可与理由，作为 link-only 参考，不复制内容。
6. **2025 年新版（待核）**：中国城市出版社《精神家园——苏州古典园林》登记为 `verification: U`，是否同一著作新版未确认，**仅登记不引用**。

---

## 七、模块映射（KB 如何支撑项目深度迭代）

[`kb/modules.json`](./kb/modules.json) 为 6 个模块列出视图文件、数据文件、KB 输入与升级钩子（含 `compendium.ts` 七数组行号，基线 `main@1a69284`）：

| 模块 | KB 输入要点 | 典型升级钩子 |
| :--- | :--- | :--- |
| **museum 博物总览** | 《园冶》相地/借景；《园道》第 1/2/8/9 章；CNG 总论；108 园索引；《長物志》十二卷（CWZ）；《洛陽名園記》《吳興園林記》（比较参照） | 为八维档案补「古典依据」；用 `kb garden <名>` 做文案抽查 |
| **immersion 三维沉浸** | 相地六类、借景五法、四时花木（SEASONAL_BOTANY 14）、YD-08/09；《閑情偶寄》居室部/種植部（XQOJ） | 机位导览词加原文+出处；植物象征标签 |
| **anatomy 建筑拆解** | YYC-05..12、235 图式 YYF-*、YD-04/05/07；《長物志》室廬/水石/几榻/器具、《閑情偶寄》居室部、《雲林石譜》赏石 | `kb related YY-05-20` 构件↔图式↔术语；纹样寓意标签 |
| **workshop 造园工坊** | YY-01/02/05/08/10、YD-03/06（迎祥·祈福·信仰·文人精神）；《長物志》花木/水石/位置、《閑情偶寄》居室/種植 | 评测评语库；铺地/漏窗文化寓意反馈 |
| **compendium 百科图谱** | 全部 YY/YYG/YYF/YD 与 7 个数组；《長物志》器物/花木、《雲林石譜》石种、《滄浪亭記》等園記 | `classicalQuote` 升级为「YY 段号 + 原文」双轨 |
| **dossier 对照图志** | YD-09 景点个案（待霜亭、留听阁、远香堂、与谁同坐轩、五峰仙馆、濠濮亭、静中观等）、UNESCO 九园；蘇舜欽/歸有光《滄浪亭記》、《梅花墅記》、Wikidata 九园实体；三期导出层 `kb.generated.ts`（26 园 / 88 景点）与视图导出层 `kb.views.generated.ts`；《履園叢話》《浮生六記》《瓶史》《瓶花譜》、2026-12-25 新增 14 部作品及 2026-12-26 新增《遵生八牋》選卷（ZSBJ）与《吳門表隱》試點（WMBY） | 景点「文化释义」抽屉；档案「古典依据」与景点「古典出处」（`GardenKnowledgeBasis` / `LandmarkCitationNote`） |

---

## 八、维护与审校工作流

1. 新增/修改数据源（`sources/yuanye/*.md`、`sources/yuandao/sections.json`、`sources/general/entries.json`、`reading-list.md`、`src/data/gardens*.ts`）；二期开放层：需要新快照时 `node knowledge/kb/tools/fetch-open.mjs`（唯一联网；`--only=wikisource|skchar|wikidata|collation|global`、`--force`）→ 调整 `parse-open.mjs` 解析规则（如有必要）→ `node knowledge/kb/tools/parse-open.mjs` 重生成 `sources/open/classics.json`；对校：`fetch-open.mjs --only=collation` → `node knowledge/kb/tools/collate-open.mjs` 重生成 `kb/collations.json`；开放资源增删改 `kb/open-sources.json`；
2. `npm run kb:build` → 确认计数与 `warnings: 0`；
3. `npm run kb:audit` → 必须 **PASS（92/92）**；新增来源先在 `kb/sources.json` 登记再引用，开放资源先登记 `kb/open-sources.json`；改 `citations.json` / `garden-aliases.json` / `backlog-progress.json` / `anatomy-map.json` / `design-motifs.json` / `poetic-quote-sources.json` / 语料后须 `npm run kb:export` 并确认 `npm run kb:export -- --check` 通过（双导出文件逐字节）；
4. 不手改 `kb/corpus`、`kb/index`、`kb/generated`、`kb/manifest.json`、`kb/collations.json`、`src/data/kb.views.generated.ts`，也不手改 `sources/open/classics.json`（由 `parse-open.mjs` 生成）与 `sources/open/collation/`（由 `fetch-open.mjs --only=collation` 抓取）；
5. 新增公有领域文本：写明底本/对校本、繁体原貌、段号连续、原创释义与实例对照；新增开放典籍页须核为公有领域（作者逝世远超保护期、页面无版权保留声明，逐页记录 `categories`）并在 `fetch-open.mjs` 的 `WIKISOURCE_PAGES` 增页、`sources.json` 增 `ws-*` 登记、`ontology.json` 命名空间计数同步；新增图像先登记 `LICENSES.md`；新增受版权书目仅建三件套；
6. 提交前 `git status` 确认改动范围且 `_private/` 无文件被追踪，并确认 `npm run build` 不受影响。

---

## 九、覆盖边界与已知限制（截至 2.7.0-phase3 2026-12-26）

**一期遗留**

- **《园道》全文未收录**（版权原因，且本机无合法电子版）：52 条条目中 19 条有公开资料要点、31 条仅目录定位、2 条版次注记；全部未核原书正文。获得合法电子版/扫描件后可放 `_private/yuandao/` 并建本机私有索引，但公开层仍只保留原创条目。
- **2025 年新版**关系与 ISBN 待核（公开转写有 `978-7-5074-3864-2` 与 `978-7-5043-3864-2` 两种）。
- **总论层 7/16 条为 `framework`**（通行框架或编者归纳）：CNG-001/002/007/008/011/012/015。
- **带限定语的已核事实**：同治《苏州府志》271/130 处系作者转引，本库未独立核对原志（CNG-004）；UNESCO 页面复核时被 Cloudflare 拦截，已用苏州市园林绿化管理局《园林概览》独立交叉印证（CNG-005）；香山帮非遗年份（2006 国家级、2009 UNESCO 项目）据中国非物质文化遗产网与苏州非遗信息网（CNG-013）。
- ~~**小瑕疵未修**：`sources/yuanye/figures/LICENSES.md` 含旧机器路径 `/Users/paulrock/Antigravity/...`~~ —— 三期 M3（2026-12-25）已改为仓库相对路径（M3-7）。
- **园名匹配信息项**：`crossrefs:garden-unmatched-info` 仍有 6 个 token 未匹配 108 园（天平山庄、扬州个园等复合或非名录园林），仅提示不影响校验。
- **前端构建**：一期 v2 工作树未装 `node_modules`；三期 M1 已在 `SuzhouGardens_kb` 工作树 `npm ci` 并跑通 `typecheck` / `build` / `audit:fidelity`（主树 `SuzhouGardens` r16 未触碰）。

**二期新增**

- **开放典籍均未经人工对校扫描版**：2356 条为维基文库转录文本（21 部 2221 条）与多语言快照（7 部 135 条）的自动解析结果（parse 0 warnings），未逐字对校原刊/四库/底本扫描。5 部 597 条 `verification: B`（《履園叢話》卷二十 `Textquality 0%` 57 条；ATTR 60 / WATEL 3 / GOTH 25 OCR 未校勘；《吳門表隱》`Textquality 25%` 試點 452 条），其余 23 部 1759 条为 A（含 2026-12-26 新增《遵生八牋》選卷 5 卷 416 条，无 Textquality；其中《雲林石譜》50%、《中吳紀聞》50%、《陶庵夢憶》卷頁 50%〈湖心亭看雪〉75% 已在 `quality_flag` / `quality_note` 注明未校勘）；引用生僻字、异体字时留意 `skchar_variants` / `skchar_placeholders` / `gaiji_placeholders` 记录；引用须注明「未校勘」。
- **许可判定口径**：111 页中 15 页页面分类直标 `Category:PD-old`（《長物志》12 卷 + 《滄浪亭記》(蘇舜欽) + 《浮生六記》卷二/卷四），其余为作者/朝代/作品分类，闲情偶寄居室部 5 页无分类（总页 rev 1501662 为 PD-old）；判定依作者年代（宋、明、清）+ 页面分类，非每页有 PD-old 模板。2026-12-25 新增 7 部中文古籍（71 页）均无 PD-old 页，作者卒年依据记于 `sources.json` / `quality_note`；2026-12-26 新增《遵生八牋》選卷 5 页亦无 PD-old，依作者高濂（明万历间人）判定；《吳門表隱》1 页（試點）亦无 PD-old、标 `Category:25%`，依顧震濤（清道光間人）判定；多语言 7 部依作者逝世逾百年或出版逾百年判定，快照许可见 `global/index.json`。逐页 `categories` 见 `sources/open/wikisource/index.json`。
- **《長物志》**：四库全书本、繁体无标点；`{{SKchar}}` 85 处中 69 处还原本字、11 处取描述字异体字、**5 处構字式「⿰土厈」（码 2785）保留 `〓` 占位**（CWZ-02-016、CWZ-02-028、CWZ-03-001 ×2、CWZ-07-047）；Module:SKchar 将 2025/2026/2029 映射为 `⿰/⿱/⿴` 照录；维基文库页面带「请根据四库全书扫描版校对」提示、未标校对等级。卷六末尾空锚点（页脚「長物志卷六」）不计条，故卷六 21 条。
- **《閑情偶寄》**：仅居室部 5 篇（40 条）+ 種植部 5 篇（70 条）共 10 篇，非全书；居室部为简体现代标点本、種植部为繁体标点本（底本不同）；居室部 5 页本身无分类标签（总页《閑情偶寄》rev 1501662 为 `Category:PD-old`）。
- **《雲林石譜》**：维基文库页面标 `Textquality 50%`，录文可能有讹字；M3 已与四库本对校（OR-003 / COL-001：对齐 115/118，归一后仅 1 条全同，平均 Dice 0.804），**只登记不替换主本**（OR-003 转 `evaluated-not-adopted`）；石种 116 节与鲍廷博跋「其書彙載石品一百十六」相合。
- **《洛陽名園記》**：用《說郛》本（1927 涵芬樓本），非四库本；M3 已与四库本对校（OR-004 / COL-002：23/23 对齐、均异，平均 Dice 0.908），**不替换主本**（OR-004 转 `evaluated-not-adopted`）。
- **《滄浪亭記》两篇同名不同作者**：蘇舜欽（GR-cltsq，4 条）与歸有光（GR-cltgy，2 条）分列；《震川先生集》卷十五本（OR-005）M3 已对校（COL-003：298 vs 303 字，Dice 0.965，6 处差异块），**不替换主本**（OR-005 转 `evaluated-not-adopted`）。
- **开放资源状态（截至 2.7.0-phase3）**：22 项 = `ingested` 5 + `evaluated-not-adopted` 6 + `linked` 11。5 项 ingested：OR-001 维基文库（21 部）、OR-002 Wikidata（九园）、OR-020 青空文庫（《上海遊記》）、OR-021 Project Gutenberg（3 部）、OR-022 Internet Archive（3 部 OCR），覆盖全部 28 部作品。11 项 link-only：ctext.org、书格、识典古籍、国图、苏州市园林局、UNESCO、中国非遗网、苏州非遗网、Commons Category、维基百科、GitHub MIT 仓库——许可未核实或受版权保护，均未抓取正文/代码；6 项 evaluated-not-adopted：營造法式四库本残缺、Kanripo-data GPL-3.0、kanripo 组织无 LICENSE + 对校后未采用主本的 OR-003/004/005；`queued` 0 项。
- **检索分词**：`tokenize()` 未覆盖 CJK 扩展区生僻字（不可检索；`countCjk` 计数已覆盖）。
- **《梅花墅記》文末编者注**已移至 `work.notes`，不计入正文单元。

**三期新增（2026-12-23）**

- **47 条引文只有 1 条全逐字**：1 verbatim / 11 partial / 1 adapted / 34 editorial / 0 unresolved（分段：verbatim 15 / adapted 6 / editorial 48 / unresolved 0，共 69 段）；`editorial` 表示当前 28 部语料无法逐字回链，不等于伪造；原 2 条 `unresolved`（CIT-028 芭蕉、CIT-035 腊梅，署《长物志》而四库本 277 条中 0 命中）已于 2026-12-26 改写为「逐字引《長物志》原文 + 编者按语」（CIT-028→CWZ-02-032；CIT-035→CWZ-02-000 + CWZ-02-008），并同步改 `src/data/compendium.ts` 两处 `literaryReference`，状态改判 partial。逐条见 `kb/generated/citations.report.md`。
- **字面提及 ≠ 覆盖提升**：字面扫描覆盖 2868 条记录（28 部典籍中 3 部非苏州对照作品 YZHF/WLJS/DJHL 共 232 条不参与 108 园扫描，余典籍 2124 条 + 其它层 744 条），108 园中 23 园有正名/别名命中（正名 590 / 别名 13 / 误配排除 44）；高义园正名 2 处命中（均 FSLJ 层），别名「天平山庄」仍 0 命中（只在 `YYC-03`/`YYC-13` 篇首实例，不在扫描记录内）；`kb_mentions.literal` 不得当作「KB 已覆盖该园」宣传。
- **M2 新入库 4 部未校勘**：《履園叢話》卷二十（LYCH 57，`Textquality 0%` → `verification: B`）、《浮生六記》卷二/卷四（FSLJ 59，按原页空行分段、无小标题）、《瓶史》（PS 13）、《瓶花譜》（PH 9）；《瓶花譜》「品花」節题由「…插供亦得。品花」析出（`heading_source: editor`），《瓶史》小序、《瓶花譜》小引为拟题。
- **同名异园/景点误配排除**：园名排除 30 条（M2 新增 7 条、M4 新增 4 条、2026-12-26 WMBY 試點新增 6 条）+ 景点排除 12 条（M2 新增 3 条、M4 新增 6 条），均在 `garden-aliases.json` 登记并带 reason，由 `kb:audit` 校验全部命中；3 部非苏州对照作品另在 108 园扫描中整部排除（`lib.mjs` `GARDEN_SCAN_EXCLUDED_WORKS`）。
- **导出层**：`src/data/kb.generated.ts` 126,573 B（2026-12-26 增補 WMBY 試點及内容核验修订后重渲染；3 部對照作品仍排除；`GARDEN_KB_LINKS` 26 园 / `LANDMARK_KB_LINKS` 88 景点 / `COMPENDIUM_CITATIONS` 47 / `KB_QUOTE_TEXT` 51 / `KB_ENTRY_TITLES` 437），另 `src/data/kb.views.generated.ts` 76,516 B；前端档案「古典依据」与景点「古典出处」只读消费该导出层。

**三期 M3 新增（2026-12-25）**

- **KB 收尾**：`schema/kb-schema.md` 修复 M2 提交的重复副本损坏（77,502 B → 48,530 B，1 个 H1 / 7 节；加 `schema:single-doc` 审计）；`backlog-progress.json` 对账 6 条已入库（BK-001/002/006/009/010/013），`corpus/backlog.books.jsonl` 回写 `status`/`ingested_*`（状态分布 ingested 6 / backlog 35）；`LICENSES.md` 旧机器路径已改为仓库相对路径；OR-003/004/005 对校只登记不替换主本（见上；2026-12-26 只读复算 + 人工抽检写入 `kb/collations-review.json` 并合并入 `kb/collations.json` 的 `manual_review`，verdict 均 pass）；古画元数据登记 5 条（IMG-001..005 ↔ BK-033..037，`image_downloaded` 均 false，2026-12-26 已逐条联网复核并新增 `verified_on`/`verified_status`：IMG-004 confirmed、IMG-005 corrected、IMG-001/002/003 partially-verified，未核实项见 `image-sources.json` `verification_note`）；机位引文只读扫描：`scan_record` 口径（蓝图机位）437 机位 / 386 条 `poeticQuote`（唯一 381），另一套 `garden.scenicViewpoints` 329 机位 / 307 条（唯一 307）；两套 `normCjk` 逐字命中均 0，5 字滑窗 2026-12-26 重算 blueprint 3 条 / 4 窗口、garden 6 条 / 9 窗口、并集 7 条 / 11 窗口，`entries: []`（不硬凑）；二批 9 部源评估写入 `kb/source-evaluations.md`，**本轮 9 部均不入库**（元数据为 2026-12-25 API 复核，未逐页抓正文）。（M4 实际执行见 `kb/source-evaluations.md` §五：其中 4 部已入库〔陶庵夢憶、揚州畫舫錄、武林舊事、東京夢華錄〕，2026-12-26 再入库《遵生八牋》选卷与《吳門表隱》试点，现 6 部已入库、3 部仍未入库〔吳郡志、帝京景物略、廣羣芳譜〕；§5.4 已统一核验层级口径，§5.6、§5.7 为 2026-12-26 對帳。）
- **视图映射与前端 F3/F4**：新增第二导出层 `src/data/kb.views.generated.ts`（76,516 B，99 条标题/原文 + 拆解映射 6 层/4 构件/31 形制 126 锚点 + 纹样铺地 10/7 49 锚点 + 评语 2 条 + 机位出处 0 条）；前端 `KbRefList.tsx`（`KbRefList` / `KbAnchorDisclosure`，`related` 标「相关」并常显说明，YYF 标「图式编目（编者）」）、`DeconstructPanel.tsx`（层/构件/形制锚点入口）、`PropertyInspector.tsx`（当前漏窗寓意 + 锚点、构件锚点、《园冶》评语卡，不改评分）、`ElementPalette.tsx`（花街铺地 7 式寓意 + 锚点、当前构件锚点）、`GardenExperienceView.tsx`（`POETIC_QUOTE_SOURCES` 命中时显示出处；当前空映射无可见变化）、`KnowledgeCitation.tsx`（新增 `getGardenKbCounts` / `GardenKbBadge`，`MuseumHome` 与 `GardenCatalog` 卡片「古典依据 N 条」徽标，按条目去重，仅 >0 显示；`GardenKnowledgeBasis` 正名/别名/编目条目同步按 id 去重）。
- **M3 已知限制**：对校为启发式文本比对（`normCjk` 后 LCS / bigram Dice；COL-001 的 content 相似度对齐 27 条为启发式，2026-12-26 已逐条审读确认属同石跨版本，仍非全文逐字人工校勘，校改引文前仍须人工核对）；`anatomy-map.json` 中 `related` 锚点为「相关非专述」，含原文批评（万字纹漏窗《园冶·栏杆》「一概屏去」、鹤鹿铺地《园冶·铺地》「犹类狗者可笑」）；`stone_boat`（石舫）无原典锚点未映射；图式 YYF 条目为编者编目（`KB_VIEW_TEXTS` 取 `description`），非原典文字；两份导出层合计 203,089 B（= 126,573 + 76,516）；2026-12-26 对校人工抽检见 `kb/collations-review.json`（3 条 pass，复核者为 AI 助手，非人类校勘专家）。

**全球化扩建新增（2026-12-25）**

- **新增 14 部未人工对校**：7 部中文维基文库古籍（71 页）与 7 部多语言公有领域全文（7 份快照）均为自动解析结果（parse 0 warnings），未逐字对校原刊/底本；其中 3 部 OCR 作品（ATTR 60 / WATEL 3 / GOTH 25）标 `verification: B`，不改 OCR 错字。
- **核验口径**：仅 `Textquality 0%/25%` 与 OCR 未校勘标 B（**5 部 597 条**：《履園叢話》卷二十 57 条、《吳門表隱》452 条、ATTR 60 条、WATEL 3 条、GOTH 25 条），其余 23 部 1759 条为 A；**21 部**维基文库作品中 **18 部**未挂 `PD-old`（**16 部 A + `lvyuan-conghua` 因 Textquality 0% 为 B + 《吳門表隱》因 Textquality 25% 为 B**；新增 ZSBJ 5 卷无 Textquality → A、WMBY 1 页无 PD-old 模板），PD 依据依作者卒年判定并记于 `sources.json` / `quality_note`，不因未挂模板降为 B。口径说明见 `kb/source-evaluations.md` §5.4。
- **对照口径（2026-12-25 用户接受）**：《揚州畫舫錄》（YZHF 42 条）、《武林舊事》（WLJS 103 条）、《東京夢華錄》（DJHL 87 条）为非苏州比较参照，**不計入 108 園覆蓋**；全文仍入语料、检索与目录（2026-12-25 时 26 部 / 1488 条；2026-12-26 增補後 28 部 / 2356 条），但 3 部在 108 园字面提及（`garden_mentions_literal` → `GARDEN_KB_LINKS`）与景点出处（`LANDMARK_KB_LINKS`）扫描中整部排除（`lib.mjs` `GARDEN_SCAN_EXCLUDED_WORKS`）。口径与标注见 `classics.json`（description/scope_note）、`generated/classics.catalog.md`、`sources/open/README.md`、`kb/source-evaluations.md` §5.5。
- **多语言层只取原文层**：PG #39803 已剔除 1978 年 Quaintance 导论/注释/参考书目层；PG 头尾许可、青空文庫底本/入力/校正注记、IA 扫描页眉/页签/catchword 均由解析规则过滤；不统一繁简、不转写、不改 OCR 错字。
- **孤儿页 `taoan-mengyi-ba`**：《陶庵夢憶跋》页（`taoan-mengyi-ba.wikitext`）在 111 页索引中但未被任何条目直接引用（`TAMY-10-001` 的 `source_slug` 是 `taoan-mengyi-ba-text`）；保留该页于索引，不删除（2026-12-26 增補 WMBY 後索引 110 → 111 頁，孤兒頁仍僅此 1 頁）。
- **GOTH 跨 part 共用起页**：`GOTH-14-014`（`[China] S. 345`）与 `GOTH-14-015`（`[Japan] S. 345–347`）因 `JAPAN` 标记落在第 345 页 chunk 内，出现起页重叠；正文不重复、非重复页眉 bug。
- **观察项（未改）**：导出层 `kb.generated.ts` / `kb.views.generated.ts` 只导出标题、原文、引文与映射，不含 `language` / `quality_flag` / `verification` 字段；`sources.json` 中 11 条既有来源（一期/二期）缺 `copyright` 字段；`kb.mjs get` 对 GOTH 条目会重复显示章名；`fetch-open.mjs` 的 User-Agent 仍写 `SuzhouGardensKB/2.4`。

**《遵生八牋》选卷增补（2026-12-26）**

- **新增 1 部 5 卷 416 条**：`zunsheng-bajian`（ZSBJ，明·高濂，维基文库 5 页：卷七 32 / 卷八 77 / 卷十四 30 / 卷十五 77 / 卷十六 200；纯汉字 91,429 / 字元 113,927），列为「原文照录、未经人工校勘」；开放典籍累计 27 部 1904 条（维基文库 20 部 1769 条 / 110 页 + 多语言 7 部 135 条）、纯汉字 567,986 / 字元 1,070,104，搜索索引 2691 文档 / 259,183 词项。
- **切分与整理**：卷八、卷十四、卷十六以原页 `=` 标题为主并补独立行小标题；卷七、卷十五原页无 `=` 标题，改以原页顺序的独立行小标题表切分（卷七 34 条、卷十五 78 条；卷十五层级经人工修正，9 个长题 level 0、〈焚香七要〉/〈香方〉 level 1 及子目 level 2、其余直接子题 level 1）；空容器标题 16 个不生成条目，只作 `part` / `chapter`；卷七、卷十四卷首正文作「卷首小引」（`heading_source: editor`、`kind: volume-preface`），其余 414 条 `heading_source: source`。
- **PUA 与 PD**：裸私有区字元由 `wrapRawPua()` 包为 `{{PUA|c}}` 后统一转 `〓` 并记 `pua_placeholders`（12 处 / 11 条），卷十六 `Category:植物` 分类剔除；5 卷均无 `Textquality` → `verification: A`；未挂 `PD-old`，依高濂（明万历间人，万历辛卯 1591 自序）判定；全库 B 仍 4 部 145 条、A 23 部 1759 条。
- **citations 复核**：CIT-003 增列 `ZSBJ-07-010`（首段 LCS 与 CWZ 10 / 与 ZSBJ 12 字；次段与 CWZ 9 / 与 ZSBJ 24/34 字；全句 33 字；仍 adapted），CIT-002/012/025/031/032 mention 补 ZSBJ 书证，其余 46 条重扫无新增逐字命中；`kb_refs` 14 个条目 / 20 次段引用；`src/data/compendium.ts` 未改。
- **未做/未验证**：未人工逐字对校明万历刻本；卷七/卷十五小题与层级为编者依原页整理，非原书标记；PUA 12 处仅占位未还原；空容器标题不生成条目（原页确无正文）；未 commit/push。


**《吳門表隱》试点增补（2026-12-26，KB 2.7.0-phase3）**

- **新增 1 部 5 卷 452 条（试点）**：`wumen-biaoyin`（WMBY，清·顧震濤，维基文库单页 20 卷本 rev 8745193，547,003 B；页面标 `Textquality 25%`），本库试点取卷一至卷五（卷一 95 / 卷二 92 / 卷三 115 / 卷四 80 / 卷五 70），纯汉字 27,686 / 字元 34,532；卷首〈吳門表隱詩〉与卷六至卷二十未入库；所有条目 `heading: null`、`kind: paragraph`（原页无条目标题，每空行块 1 条）；模板 `{{*|…}}`→`〔注：…〕`、`{{参|…}}`（简体「参」）按既有规则、`{{!|…}}`、`{{YL|…}}`、`-{云}-`、`[[w:…|…]]` 照既有规则；缺字「□」17 处、「虎邱」15 见照录未改；原页另有 3 处以花括号标记的生僻字描述（WMBY-04-019「吳{大弓}昧墓」「六直{大弓}陵山」、WMBY-04-044「徐{處言}」），係原页编者所记字形部件、非模板残留，照录未改；无 PUA / SKchar / 外字；未与清道光刻本对校。
- **计数与核验**：开放典籍累计 **28 部 2356 条**（维基文库 21 部 2221 条 / 111 页 + 多语言 7 部 135 条）、纯汉字 **595,672** / 字元 **1,104,636**，搜索索引 3144 文档 / 267,977 词项；WMBY `verification: B`（Textquality 25%），全库 B 5 部 597 条、A 23 部 1759 条；`sources.json` 46 → 47（`ws-wumen-biaoyin`），`ontology.namespaces` 34 → 35（WMBY），OR-001 更新至 21 部 111 页。
- **字面提及与误配排除**：WMBY 参与 108 园字面扫描，命中 12 园（正名 13 / 别名 4）——拙政园、沧浪亭、狮子林、留园（寒碧山庄）、耦园（涉园/小郁林）、遂园（慕家花园）、西园、寒山寺、北寺塔、保圣寺、石佛寺、五峰园；新增误配排除 6 条（南园←WMBY-03-036/03-078/04-059 苏州旧南园；渔庄←WMBY-03-114 浒墅渔庄；读书台←WMBY-02-067/068 光福/穹窿山朱买臣读书台），园名排除 24 → 30 条；扫描记录 2416 → 2868 条，108 园中 23 园有字面命中（正名 590 / 别名 13 / 误配排除 44）；新增 4 园（五峰园、保圣寺、石佛寺、遂园）。引文 47 条重扫无新增 ≥6 字命中，`citations.json` 该增补仅改 `kb_version`（合并后另含 2026-12-26 内容核验修订，见上「47 条引文只有 1 条全逐字」）。
- **导出与审计**：`kb.generated.ts` 123,995 B（`GARDEN_KB_LINKS` 26 园 / `LANDMARK_KB_LINKS` 88 景点 / `KB_QUOTE_TEXT` 48 / `KB_ENTRY_TITLES` 434），`kb.views.generated.ts` 76,420 B（仅 `kbVersion` 更新为 2.7.0-phase3），合计 200,415 B；`manifest` 输入 174 / 输出 21；`kb:audit` 92/92 PASS。
- **未做/未验证**：未人工逐字对校清道光刻本；仅卷一至卷五试点，卷六至卷二十与卷首诗未入库；原页无条目标题（`heading` 全 null）；未与他本对校；未 push。

**整合（2026-12-26，KB 2.7.0-phase3 + 2026-12-26 内容核验修订）**

- **合并状态**：`r20/kb-m5-verify`（252123e，KB 2.5.0 + M5 内容核验）与 `r19/kb-m5`（5920515，KB 2.6.0 遵生八牋 + KB 2.7.0 吳門表隱）合并；`kb_version` 取 `2.7.0-phase3`，`schema_version` 2.0.0 不变；8 个冲突文件（3 份文档 + `citations.json` + 4 个生成物）解决后重跑 `collate-open` / `build` / `export` 重生成。
- **当前计数**：开放典籍 28 部 2356 条（维基文库 21 部 2221 条 / 111 页 + 多语言 7 部 135 条）、纯汉字 595,672 / 含标点字元 1,104,636；引文 1 verbatim / 11 partial / 1 adapted / 34 editorial / 0 unresolved（分段 verbatim 15 / adapted 6 / editorial 48 / unresolved 0，共 69 段）；字面扫描 2868 条、23 园（正名 590 / 别名 13 / 误配排除 44）；`manifest` 输入 175 / 输出 21；`kb:audit` 92/92 PASS。
- **导出层**：`kb.generated.ts` 126,573 B（`KB_ENTRY_TITLES` 437 / `KB_QUOTE_TEXT` 51 / `GARDEN_KB_LINKS` 26 园 / `LANDMARK_KB_LINKS` 88 景点 / `COMPENDIUM_CITATIONS` 47），`kb.views.generated.ts` 76,516 B（YY-09-02 note 修正 +96 B），合计 203,089 B。
