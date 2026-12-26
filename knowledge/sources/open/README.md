# 开放典籍层（knowledge/sources/open/）

本目录是知识库的 **L0 开放来源层**（二期建立，三期 M2 增补 4 部，2026-12-25 全球化扩建增补中文 7 部 + 多语言 7 部，2026-12-26 增补《遵生八牋》选卷 5 卷 5 页与《吳門表隱》试点 5 卷 1 页）：保存从开放来源抓取的**公有领域古籍原文快照**及其解析数据，供 `knowledge/kb/tools/parse-open.mjs` 与 `build.mjs` 离线编译为语料（`corpus/classics.works.jsonl`、`corpus/classics.entries.jsonl`、`corpus/open.resources.jsonl`）。

- 抓取日期：**2026-12-22**（二期 8 部 29 页）；**2026-12-23**（三期 M2 增补 4 部 5 页）；**2026-12-25**（全球化扩建：中文古籍 7 部 71 页 + 多语言 7 部 7 份快照）；**2026-12-26**（增补《遵生八牋》选卷 5 卷 5 页：卷七、八、十四–十六；及《吳門表隱》试点 5 卷 1 页：卷一至卷五）。
- 来源：**维基文库（中文） zh.wikisource.org**、**Wikidata**、**青空文庫 www.aozora.gr.jp**、**Project Gutenberg www.gutenberg.org**、**Internet Archive archive.org**。
- 规模：维基文库 **111 页 → 21 部作品 / 2221 条 / 纯汉字 583408 / 含标点字元 719692**；多语言快照 **7 份 → 7 部（ja 1 / en 3 / fr 2 / de 1）/ 135 条 / 字元 384944（其中汉字 12264）**；合计 **28 部 / 2356 条 / 纯汉字 595672 / 含标点字元 1104636 / 5 种语言（zh、ja、en、fr、de）**；Wikidata **9 个园林实体**。
- 另有对校快照 `collation/`（2026-12-25 M3，5 页，只供登记比对，不替换主本，见 `knowledge/kb/collations.json`；独立于维基文库 111 页出版索引）。
- 唯一联网脚本：`knowledge/kb/tools/fetch-open.mjs`；解析脚本：`knowledge/kb/tools/parse-open.mjs`（离线、确定性）；`build.mjs` / `audit.mjs` / `kb.mjs` 均不联网。
- 版本：`classics.json` `schema_version: 2.1.0`（2026-12-25 新增多语言字段）；知识库 `kb_version: 2.7.0-phase3`。

## 一、目录布局

```text
knowledge/sources/open/
├── README.md                # 本文件
├── classics.json            # 解析结果（parse-open.mjs 生成；build.mjs 读取）：28 部作品 + 2356 条 + 来源页投影（schema 2.1.0）
├── wikidata-gardens.json    # Wikidata 九园实体（9 项）
├── wikisource/
│   ├── index.json           # 111 页抓取索引（逐页 revid/timestamp/api_sha1/sha256/url/oldid_url/categories/license/work/volume/size/file）
│   ├── skchar-map.json      # Module:SKchar（rev 14097288）码表：本地页面实际用到的 41 码（code → char/desc/occurrences/pages）
│   └── <slug>.wikitext      # 111 个原始维基文本快照（抓取时的页面原文）
├── global/
│   ├── index.json           # 7 份多语言快照索引（schema 1.0.0：id/site/title/author/language/script/edition/url/raw/snapshot/extraction/license）
│   ├── aozora-51215-shanghai-yuki.txt
│   ├── gutenberg-769-book-of-tea.txt
│   ├── gutenberg-54720-chap13.txt
│   ├── gutenberg-39803-explanatory-discourse.txt
│   ├── internet-archive-lettres27-attiret-1743.txt
│   ├── internet-archive-watelet-jardin-chinois.txt
│   └── internet-archive-gothein-bd2-kap14.txt
└── collation/
    ├── index.json
    └── collation-*.txt      # 5 页对校快照（M3，2026-12-25）：雲林石譜四庫本 3 頁、洛陽名園記四庫本 1 頁、震川先生集卷十五 1 頁
```

`<slug>` 命名（维基文库）：
- 二期 / M2：`changwuzhi-01..12`、`xianqingouji-js-01..05`（居室部）、`xianqingouji-zz-01..05`（種植部）、`yunlinshipu`、`luoyang-mingyuanji`、`luoyang-mingyuanji-xu`、`wuxing-yuanlinji`、`canglangting-su`、`canglangting-gui`、`meihuasuo`、`lvyuan-conghua-20`、`fusheng-liuji-02`、`fusheng-liuji-04`、`pingshi`、`pinghuapu`（34 页）。
- 2026-12-25 新增（71 页）：`fancun-meipu`；`zhongwu-jiwen-00..06`；`taoan-mengyi-xu1`、`taoan-mengyi-xu2`、`taoan-mengyi-01..08`、`taoan-mengyi-bu`、`taoan-mengyi-ba`、`taoan-mengyi-huxinting`、`taoan-mengyi-ba-text`（共 14 页，含两个只做 `{{:…}}` 转写的卷页）；`yangzhou-huafanglu-xu-yuanmei`、`yangzhou-huafanglu-xu-ruanyuan`、`yangzhou-huafanglu-xu-zixu`、`yangzhou-huafanglu-01..18`；`dongjing-menghualu-00..10`；`wulin-jiushi-00..10`；`luoyang-qielanji-00..05`（71 页）。
- 2026-12-26 新增（6 页）：`zunsheng-bajian-07`、`zunsheng-bajian-08`、`zunsheng-bajian-14`、`zunsheng-bajian-15`、`zunsheng-bajian-16`；`wumen-biaoyin`（《吳門表隱》试点，单页 20 卷本）。

`wikisource/index.json` 页字段：

| 字段 | 说明 |
| :--- | :--- |
| `slug` / `title` / `requested_title` | 本地 slug / 规范化后页面标题 / 请求时的标题 |
| `work` / `volume` | 所属 work id / 卷次或部次（数字或字符串） |
| `revid` / `timestamp` / `pageid` | MediaWiki 修订号、时间戳、页面 ID |
| `api_sha1` / `sha256` / `size` | API 返回的 sha1、本地快照字节 sha256、字节数 |
| `url` / `oldid_url` / `file` | 页面 URL / 固定修订 oldid URL / 本地相对路径 |
| `categories` / `license` | 页面分类列表 / 许可标注（`public-domain (PD-old 原文) / CC BY-SA 4.0 (维基文库转录)`） |

`global/index.json` 字段：

| 字段 | 说明 |
| :--- | :--- |
| `id` / `site` / `title` / `author` | 来源 id（`aozora-51215`、`pg-769`、`ia-…`）、站点、篇名、作者 |
| `language` / `script` | 语言（ja/en/fr/de）与文字（Jpan/Latn） |
| `edition` / `url` / `card_url` / `gutenberg_id` / `ia_identifier` | 版本说明、下载 URL、作品卡 URL（青空文庫）、PG 编号、IA 标识符 |
| `raw` | 原始下载物元数据（bytes / sha256 / lines，青空文庫另有 `zip_bytes`/`zip_sha256`/`encoding`） |
| `snapshot` | 落盘快照：`file` / `bytes` / `chars` / `lines` / `sha256`（`audit:refs:global-snapshots` 逐份核对） |
| `extraction` / `retrieved` / `license` | 截取与清洗规则说明 / 抓取日期 / `public-domain` |

## 二、已入库作品（28 部 / 2356 条）

### 2.1 维基文库中文古籍（21 部 / 2221 条 / 583408 汉字）

| work id | 命名空间 | 书名 | 作者 | 底本（维基文库页面） | 来源页 | 条目 | 纯汉字 | 含标点 | 说明 |
| :--- | :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| `changwuzhi` | CWZ | 《長物志》 | 明·文震亨 | 欽定四庫全書本 卷01–12（繁體無標點） | 12 | 277 | 26508 | 26532 | 12 卷：室廬 18 / 花木 43 / 水石 19 / 禽魚 11 / 書畵 25 / 几榻 21 / 器具 59 / 位置 12 / 衣飾 11 / 舟車 5 / 蔬果 28 / 香茗 25（含各卷小引 1 条）；SKchar 85 处（本字 69 / 描述字代 11 / 占位 5） |
| `xianqingouji` | XQOJ | 《閑情偶寄》 | 清·李漁 | 居室部 5 篇（简体现代标点本）+ 種植部 5 篇（繁體標點本） | 10 | 110 | 27760 | 32986 | 仅居室部/種植部共 10 篇，非全书；JS 40 条 + ZZ 70 条；两部底本繁简不一 |
| `yunlinshipu` | YLSP | 《雲林石譜》 | 宋·杜綰（序孔傳、跋鮑廷博） | 維基文庫本（頁面標 `Textquality 50%`） | 1 | 118 | 11864 | 14110 | 序 1 + 卷上 45 + 卷中 30 + 卷下 41 + 跋 1；石种 116 与鲍廷博跋「其書彙載石品一百十六」相合；三期 M2 修复 `-{云}-` 丢字后回补 12 个「云」字 |
| `luoyang-mingyuanji` | GR | 《洛陽名園記》 | 宋·李格非 | 維基文庫本（1927 涵芬樓《說郛》本，附張琰序、邵博記、陳瑗跋） | 2 | 23 | 3980 | 4798 | 序 1 + 19 園 + 論曰 1 + 邵博記 + 陳瑗跋；序取自獨立頁《洛陽名園記序》 |
| `wuxing-yuanlinji` | GR | 《吳興園林記》 | 宋·周密 | 維基文庫本（《說郛》本） | 1 | 36 | 1927 | 2301 | 總述 1 + 分園 35（含同名「程氏園」二處，按原文順序分列） |
| `canglangting-su` | GR | 《滄浪亭記》 | 宋·蘇舜欽 | 維基文庫本（header from=全宋文） | 1 | 4 | 394 | 473 | 与归有光同名《滄浪亭記》为两篇不同作品 |
| `canglangting-gui` | GR | 《滄浪亭記》 | 明·歸有光 | 維基文庫本（header from=古文觀止 / 震川先生集卷十五） | 1 | 2 | 298 | 359 | 原文人名地名 `<u>` 标记已去，保留文字 |
| `meihuasuo` | GR | 《梅花墅記》 | 明·鍾惺 | 維基文庫本（header from=鍾惺集） | 1 | 7 | 1139 | 1368 | 正文 7 段；文末编者注「沈刻《隱秀軒集·文辰集·記二》止此」移至 `work.notes`；三期 M2 修复 `-{云}-` 丢字后回补 1 个「云」字 |
| `lvyuan-conghua` | LYCH | 《履園叢話（卷二十・園林）》 | 清·錢泳 | 維基文庫本（僅〈叢話二十・園林〉一卷；頁面標 `Textquality 0%`，rev 2536061） | 1 | 57 | 9466 | 11215 | 56 園（含同名「南園」二處）+〈造園〉總論 1；**未校勘 → work 與條目 `verification: B`**；`{{另|南|寧}}` → 「南（一作「寧」）」；`{{*|（以上京師）}}` 等 10 條地域小注照錄為該條末段 |
| `fusheng-liuji` | FSLJ | 《浮生六記（卷二・卷四）》 | 清·沈復 | 維基文庫本（卷二 rev 14197382、卷四 rev 2155592；頁面分類 `Category:PD-old`、`Category:沈復`） | 2 | 59 | 15719 | 19013 | 卷二〈閑情記趣〉17 段 + 卷四〈浪遊記快〉42 段，按原頁空行分段、無小標題（heading 為空）；卷四記獅子林、高義園（天平山白雲精舍）等 |
| `pingshi` | PS | 《瓶史》 | 明·袁宏道 | 維基文庫本（rev 1663283；頁面分類 `Category:明朝`、`Category:袁宏道`，未掛 PD-old） | 1 | 13 | 2854 | 3429 | 小序（擬題，`heading_source: editor`）+ 花目、品第、器具、擇水、宜稱、屏俗、花祟、洗沐、使令、好事、清賞、監戒 12 節；原文疑似錄入訛字照錄未改 |
| `pinghuapu` | PH | 《瓶花譜》 | 明·張謙德 | 維基文庫本（rev 2264132；頁面分類 `Category:張謙德`、`Category:明朝`，未掛 PD-old） | 1 | 9 | 1537 | 1920 | 小引（擬題，editor）+ 品瓶、品花、折枝、插貯、滋養、事宜、花忌、護瓶 8 節；維基文庫本漏「品花」節標題（「品花」二字黏在品瓶節末句「…插供亦得。品花」），本庫析出（`heading_source: editor`） |
| `fancun-meipu` | FCMP | 《范村梅譜》 | 宋·范成大 | 維基文庫本（rev 13501803；錄文據民國武進陶氏景宋刊左圭《百川學海》癸集；header 附《四庫全書總目》提要，不入正文） | 1 | 14 | 1541 | 1901 | 自序 1（擬題，editor）+ 江梅、早梅、官城梅、消梅花、古梅、重葉梅、緑蕚梅、百葉緗梅、紅梅、鴛鴦梅、杏梅、蠟梅 12 品（首句品名擬題，editor）+ 後序 1（source）；原頁 `{{另|…}}` → 「A（一作「B」）」；未掛 PD-old（僅 `Category:南宋` 等） |
| `zhongwu-jiwen` | ZWJW | 《中吳紀聞》 | 宋·龔明之 | 維基文庫本（自序頁 rev 1302129；卷一至卷六頁標 `Textquality 50%`，rev 1267480 / 1267501 / 1267521 / 1267539 / 1267558 / 8737143） | 7 | 222 | 39227 | 47918 | 自序 1 + 卷一至卷六 221 則（38 / 36 / 36 / 37 / 40 / 34），卷頁 `===篇名===` 逐則一條；卷題原頁「卷第一」…本庫 division 作「卷一」…；「==目錄==」與 校 / 檢索 輔助頁不取；未掛 PD-old |
| `taoan-mengyi` | TAMY | 《陶庵夢憶》 | 明末清初·張岱 | 維基文庫本（夢憶序 rev 1750089、陶庵夢憶序 rev 1750091、卷一至卷八 + 補遺 rev 2703811、伍崇曜跋 rev 1316994；卷三〈湖心亭看雪〉取 湖心亭看雪 頁 rev 14136662；`Textquality 50%`，湖心亭看雪頁 75%） | 14 | 130 | 34844 | 42654 | 二序 + 卷一至卷八 123 則 + 補遺 4 則 + 伍崇曜跋 1（heading 擬題，editor，attribution 伍崇曜）；卷三〈湖心亭看雪〉取自嵌入頁（TAMY-03-015，source_slug=`taoan-mengyi-huxinting`）；卷六 16 處 `{{gap}}` 留空已去不補字；未掛 PD-old |
| `yangzhou-huafanglu` | YZHF | 《揚州畫舫錄》 | 清·李斗 | 維基文庫本（袁枚序 / 阮元序 / 自序 + 卷一至卷十八，共 21 頁；含 `Category:包含Unicode私有区字符的条目`） | 21 | 42 | 175158 | 221778 | 三序 3 + 卷一至卷十八 39 條（多卷整卷 1 條；卷五 7 條：總述 + 元明國朝雜劇傳奇目；卷十八 16 條：總述 + 舫匾 15 節）；`{{PUA|…}}` 28 處 → `〓` 並在 `pua_placeholders` 記 U+XXXX 碼位；揚州園林（非蘇州），供比較參照，不計入 108 園覆蓋；未掛 Textquality / PD-old |
| `dongjing-menghualu` | DJHL | 《東京夢華錄》 | 宋·孟元老 | 維基文庫本（自序 rev 2503718；卷一至卷十 rev 854041 / 1503040 / 2313204 / 1488155 / 1488156 / 854156 / 1488146 / 1741975 / 1488148 / 854174） | 11 | 87 | 27041 | 32683 | 自序 1 + 卷一至卷十 86 節（==節名== 逐節一條）；卷五首節原頁含 BOM（「==﻿民俗==」）已去；北宋汴京，非蘇州，供比較參照，不計入 108 園覆蓋；未掛 Textquality / PD-old（`Category:南宋`、`Category:開封相關作品` 等） |
| `wulin-jiushi` | WLJS | 《武林舊事》 | 宋末元初·周密 | 維基文庫本（序 rev 867986；卷一至卷十 rev 2325629 / 2325630 / 2325628 / 2325631 / 1336122 / 2399668 / 2325633 / 2325634 / 8127642 / 2617374） | 11 | 103 | 53267 | 69524 | 自序 1 + 卷一至卷十 102 條；卷一 4 個原 `===` 篇題併入平級；卷四、卷六 `<pre>` 以行首「○」切節；卷五「湖山勝概」逐處志（h2/h3/h4，景點一行、說明一行）；卷十存宋代雜劇段數與張鎡四時賞心樂事；「（宋刻…）」版本校記照錄；南宋臨安（杭州），非蘇州，供比較參照，不計入 108 園覆蓋；未掛 Textquality / PD-old（頁面分類僅有 `Category:需要指定公元的紀年` 等） |
| `luoyang-qielanji` | LYQL | 《洛陽伽藍記》 | 北魏·楊衒之 | 維基文庫本（序 rev 2526008；卷一至卷五 rev 2526397 / 2526083 / 1497103 / 1497532 / 2526404） | 6 | 40 | 29769 | 36271 | 序 1 + 卷一至卷四 34 寺（行首粗體 `'''寺名'''` 切節，寺名保留首段；行內粗體不切）+ 卷五 5 條（禪虛寺、凝雲寺、《宋雲惠生使西域記》51 段 [editor]、衒之按 [source]、京師總記 [editor]）；卷五《宋雲惠生使西域記》原頁以 `{{quote|…}}` 引錄，析為 LYQL-05-003 並保留 51 段；未掛 Textquality / PD-old |
| `zunsheng-bajian` | ZSBJ | 《遵生八牋（卷七、八、十四–十六）》 | 明·高濂 | 維基文庫本（卷07 rev 853245 / 卷08 rev 1504965 / 卷14 rev 2609569 / 卷15 rev 2491395 / 卷16 rev 853254） | 5 | 416 | 91429 | 113927 | 選卷 5 卷：卷七 32（含卷首小引 1）/ 卷八 77 / 卷十四 30（含卷首小引 1）/ 卷十五 77 / 卷十六 200；卷七、卷十五原頁無 `=` 標題，以獨立行小題表切分；卷八/十四/十六以 `=` 標題為主並補獨立行小題；空容器標題只作 part/chapter 不生成條目；PUA 12 處（11 條）→ `〓` 並記 `pua_placeholders`；卷十六 `Category:植物` 剔除；無 Textquality、未掛 PD-old（依高濂明萬曆間人判定）→ `verification: A` |
| `wumen-biaoyin` | WMBY | 《吳門表隱（卷一–卷五）》 | 清·顧震濤 | 維基文庫本（單頁 20 卷本 rev 8745193；頁面標 `Textquality 25%`；本庫試點取卷一至卷五） | 1 | 452 | 27686 | 34532 | 試點 5 卷：卷一 95 / 卷二 92 / 卷三 115 / 卷四 80 / 卷五 70；原頁無條目標題，`heading: null`、`kind: paragraph`（空行分塊每塊 1 條）；缺字「□」17 處、「虎邱」15 見照錄未改；原頁 3 處花括號生僻字描述（`{大弓}`×2、`{處言}`×1）照錄未改；無 PUA/SKchar/外字；`Textquality 25%` 未校勘 → `verification: B`；卷六至卷二十與卷首〈吳門表隱詩〉未入庫 |

### 2.2 多语言公有领域全文（7 部 / 135 条 / 384944 字元，其中汉字 12264）

| work id | 命名空间 | 篇名 | 作者 | 语言/文字 | 来源（快照） | 条目 | 字元 | 汉字 | 说明 |
| :--- | :--- | :--- | :--- | :--- | :--- | ---: | ---: | ---: | :--- |
| `shanghai-yuki` | SHYJ | 《上海遊記》 | 芥川龍之介（1892–1927） | ja / Jpan | 青空文庫 51215（`51215_ruby_56333.zip` → `shanhai_yuki.txt`，CP932→UTF-8；2015-04-06 作成；底本：講談社文芸文庫 2001） | 21 | 34171 | 12264 | 全 21 節一節一條（SHYJ-01-001 .. SHYJ-21-001）；青空文庫注記 `［＃…］` 去、ルビ `《…》`/`｜` 去只留親文字；外字 16 處：`U+8EC3`→軃（SHYJ-17-001）、`U+5A54`→婔（SHYJ-21-001）還原 2，`〓` 占位 14（含第二十節見出し「二十　徐家〓」，`gaiji_placeholders` 記原注構字說明）；`work.gaiji = {occurrences:16, resolved:2, placeholder:14}` |
| `book-of-tea` | BOT | The Book of Tea | Kakuzo Okakura（岡倉覚三，1862–1913） | en / Latn | Project Gutenberg #769（Release 1997-01-01，updated 2016-01-17；原書 New York: Fox, Duffield & Company, 1906） | 7 | 104589 | 0 | 全 7 章一章一條（BOT-01-001 .. BOT-07-001：The Cup of Humanity / The Schools of Tea / Taoism and Zennism / The Tea-Room / Art Appreciation / Flowers / Tea-Masters）；PG 頭尾與許可已去；詩行（10 空格縮排）逐行、其餘折行空白結合 |
| `fortune-wanderings` | FORT | Three Years' Wanderings in the Northern Provinces of China — CHAP. XIII | Robert Fortune（1812–1880） | en / Latn | Project Gutenberg #54720（Release 2017-05-14，updated 2024-10-23；原書 London: John Murray, 1847）選章 CHAP. XIII | 3 | 31699 | 0 | 章首提要 `summary`（FORT-013-000，全大寫提要 1 段）+ 正文 `chapter`（FORT-013-001）+ 脚注 [1] `note`（FORT-013-002）；含上海庭園花木與蘇州（Soo-chow-foo）訪問記述；其他章不取 |
| `chambers-explanatory-discourse` | CHAM | An Explanatory Discourse by Tan Chet-qua of Quang-chew-fu, Gent. | Sir William Chambers（1723–1796） | en / Latn | Project Gutenberg #39803（2012-05-26；底本 Augustan Reprint Society 1978 影印本；原書 1773 London: W. Griffin，附於 A Dissertation on Oriental Gardening 第 2 版） | 16 | 58213 | 0 | 仅取 1773 年原文：PREFACE 1（preface）+ Introduction 1（intro）+ Discourse, &c. 1（section）+ Footnotes [20]–[32] 13（note，逐注一條，[21] 含乾隆御製詩 24 行與英譯）；**1978 年 Richard Quaintance 导论/注释/参考书目层（PG 文本前段）与 PG 头尾/Transcriber's note 一律不取** |
| `attiret-lettres` | ATTR | Lettres édifiantes et curieuses, XXVIIe Recueil — Lettre du Frère Attiret (Pékin, 1er novembre 1743) | Jean-Denis Attiret（1702–1768） | fr / Latn | Internet Archive OCR `lettresdifiant27pari`（Fisher - University of Toronto 藏本；Lettres édifiantes …, XXVIIe Recueil, Paris: Le Clerc, 1749；IA 元数据 date 著录 1717 有误，据卷内出版许可作 1749） | 60 | 43534 | 0 | Fr. Attiret 1743-11-01 北京长信（乾隆朝圓明園記述）；OCR 全文 line 1317–3055 按段 1 段 1 條（ATTR-001..060，heading `null`、kind `paragraph`）；**OCR 未校勘 → `verification: B`、`quality_flag: "OCR 未校勘"`** |
| `watelet-jardin-chinois` | WATEL | Essai sur les jardins — LE JARDIN CHINOIS | Claude-Henri Watelet（1718–1786） | fr / Latn | Internet Archive OCR `essaisurlesjardi00wate`（Essai sur les jardins, A Paris: Chez Prault, Saillant & Nyon, Pissot, 1774） | 3 | 10448 | 0 | 〈LE JARDIN CHINOIS〉一章：本篇 `section`（WATEL-01-001，source）+ 作者註記 `note`（WATEL-02-001，拟题 editor）+ 評語 `commentary`（WATEL-03-001，拟题 editor）；**OCR 未校勘 → B** |
| `gothein-gartenkunst` | GOTH | Geschichte der Gartenkunst, Bd. 2 — XIV. Kapitel: China und Japan | Marie Luise Gothein（1863–1931） | de / Latn | Internet Archive OCR `dbc.wroc.pl.008617`（Biblioteka Główna Politechniki Wrocławskiej 藏本；Jena: Eugen Diederichs, 1914；第 14 章 China und Japan，S. 319–363） | 25 | 102290 | 0 | 第 14 章全章，按頁眉頁碼分 25 條（heading「S. 320–322」等，editor；part：China / Japan）；圖注（Abb. 550–579、Phot.、Ms. Brit. Museum 等）已去除；**OCR 未校勘 → B** |

合计：**维基文库 111 页 / 21 部 / 2221 条 / 纯汉字 583408 / 含标点字元 719692**；**多语言 7 快照 / 7 部 / 135 条 / 字元 384944（汉字 12264）**；**全部 28 部 / 2356 条 / 纯汉字 595672 / 含标点字元 1104636**（`manifest.counts` 与 `kb:audit` 的 `counts:classics`、`content:classics-entries`、`content:classics-counts`、`content:classics-work-totals`、`content:classics-clean`、`classics:multilingual`、`quality:classics-verification`、`quality:classics-ocr` 逐项校验）。

Wikidata：`wikidata-gardens.json` 含 **9 个实体**（拙政園 Q1076650、留園 Q6553852、網師園 Q1193715、環秀山莊 Q6925405、滄浪亭 Q5600169、獅子林 Q6555424、藝圃 Q5522381、耦園 Q3372384、退思園 Q2459376），字段：`qid`、`label_zh` / `label_en`、`description_zh` / `description_en`、`sitelinks`（zhwiki/enwiki）、`coordinates`（lat/lon）、`instance_of`、`heritage_designation`、`expected_garden`、`url`。`kb:audit` 的 `open:wikidata-gardens` 校验九园 `label_zh` 与 108 园注册表一致。

## 三、抓取（`fetch-open.mjs`，唯一联网）

```bash
node knowledge/kb/tools/fetch-open.mjs                    # 全部：wikisource → skchar → wikidata → collation → global（已有快照自动跳过）
node knowledge/kb/tools/fetch-open.mjs --only=wikisource  # 仅维基文库 111 页
node knowledge/kb/tools/fetch-open.mjs --only=skchar      # 仅 Module:SKchar 码表
node knowledge/kb/tools/fetch-open.mjs --only=wikidata    # 仅 Wikidata 九园
node knowledge/kb/tools/fetch-open.mjs --only=collation   # 仅对校快照（M3，5 页）
node knowledge/kb/tools/fetch-open.mjs --only=global      # 仅多语言 7 份快照（青空文庫 / Project Gutenberg / Internet Archive）
node knowledge/kb/tools/fetch-open.mjs --force            # 忽略已有文件，强制重抓
```

- `WIKISOURCE_PAGES`（脚本内导出常量）登记 111 页的 `{ slug, work, volume/part/order, title }`；新增页面在此追加。
- 维基文库批量查询：`action=query&titles=...&prop=revisions|categories|info&rvprop=content|ids|timestamp|sha1|size&rvslots=main&cllimit=max&inprop=url&redirects=1&formatversion=2&format=json`，每批 **≤6 页**，批次间隔 **≥6.5s**。
- 限流处理：匿名调用维基文库 API 短间隔会返回纯文本 `You are making too many requests to the API.`（非 JSON）→ 指数退避（8s 起，上限 60s，5 次）。UA：`SuzhouGardensKB/2.0 (research; local)`。
- 每页写出 `<slug>.wikitext`，并计算本地 `sha256`；`index.json` 记录 `revid/timestamp/api_sha1/sha256/url/oldid_url/categories/license` 等。
- `Module:SKchar`：从源码抽取 `{{SKchar|code}}` 相关映射，仅保留本地页面实际用到的 41 码（`skchar-map.json`：`revid: 14097288`、`timestamp`、`license: CC BY-SA 4.0`、`chars: { code: { char, desc, occurrences, pages } }`）。
- Wikidata：`action=wbgetentities&ids=Q1076650|…&props=labels|descriptions|sitelinks|claims&languages=zh|zh-hans|zh-hant|en&sitefilter=zhwiki|enwiki`；退思園 QID 由 `wbsearchentities`（zh）查得 Q2459376。
- 已知页面缺失/消歧陷阱（已处理，复抓时留意）：
  - `滄浪亭記` 为消歧义页；蘇舜欽本与歸有光本须用 `滄浪亭記 (蘇舜欽)` / `滄浪亭記 (歸有光)` 两个标题。
  - 《洛陽名園記》正文与序分属 `洛陽名園記`、`洛陽名園記序` 两页。
  - 《浮生六記》总页仅 924B（目录/消歧页），卷二/卷四须用精确标题 `浮生六記/卷二 閑情記趣`（用字「閑」，非「閒」）、`浮生六記/卷四 浪遊記快`（三期 M2 已入库）。
  - 《履園叢話》须用分卷标题 `履園叢話/20`（三期 M2 已入库）。
  - 《吳門表隱》为单页 20 卷本（标题 `吳門表隱`，rev 8745193，547,003 B；`Category:25%`）；本库试点只取卷一至卷五（遇 `==卷六==` 停止），卷首「==吳門表隱詩==」与卷六至卷二十不取。
  - 《中吳紀聞》自序在獨立頁 `中吳紀聞/自序`（同頁帶 `==目錄==`，不取目錄）；《東京夢華錄》自序在 `東京夢華錄/序`；《洛陽伽藍記》序在 `洛陽伽藍記/序`；《武林舊事》序在 `武林舊事/序`；《揚州畫舫錄》三序各一頁（袁枚序 / 阮元序 / 自序）。
  - 《陶庵夢憶》卷三〈湖心亭看雪〉在卷頁中僅為 `{{:湖心亭看雪}}` 轉寫（無正文），須另取 `湖心亭看雪` 頁（rev 14136662）；〈伍崇曜跋〉卷頁同為 `{{:陶庵夢憶跋}}` 轉寫，正文另取 `陶庵夢憶跋` 頁（rev 1316994，author=伍崇曜）。
  - 早前探测记录：裸标题 `園冶`、`長物志` 返回 MISSING（《長物志》实际以 `長物志 (四庫全書本)/卷NN` 存在，已入库）。最终清单以 `WIKISOURCE_PAGES` 111 页为准。
  - 前期未采用的外部探测（勿重复盲试）：ja.wikisource 无《作庭記》页；fr.wikisource 无 Attiret / Watelet 文本；Project Gutenberg 无 Attiret 书简 / Temple 相关独立书 / Gothein 德文本（Gothein 取自 IA OCR）；gutendex 接口 503；IA `sirwilliamtempl00cowlgoog` 500。
- 多语言（`GLOBAL_SPECS`，7 份；每份 `raw()` 重新从网上取原始字节，再按规则截取「原文层」写入 `global/<file>`，`index.json` 记录 `raw` 与 `snapshot` 两级 sha256/bytes/chars/lines）：
  - `aozora-51215`：下载 zip → 单条目解压 → CP932 解码为 UTF-8 → 全文落盘（含青空文庫冒頭記号説明/底本情報，解析时去除）；`raw` 另记 `zip_bytes`/`zip_sha256`/`encoding`。
  - `pg-769` / `pg-54720` / `pg-39803`：下载 PG 纯文本（CRLF→LF）→ `#769` 取 `*** START OF` 与 `*** END OF` 之间；`#54720` 取 `CHAP. XIII.` 标题行至 `CHAP. XIV.` 前；`#39803` 取 `PREFACE.` 至 `Transcriber's note` 前（**剔除 1978 年 Richard Quaintance 导论/注释/参考书目**与 PG 头尾）。
  - `ia-lettresdifiant27pari` / `ia-essaisurlesjardi00wate` / `ia-dbc.wroc.pl.008617`：下载 IA `_djvu.txt` OCR 全文（CRLF→LF）→ 按行界分别取 Attiret 1743 信（`A Pékin, le i. Novembre 1743` 至 `Jéfuite,`）、Watelet〈LE JARDIN CHINOIS.〉至〈LE JARDIN FRANÇOIS.〉前、Gothein `XIV. CHINA UND JAPAN` 至 `XV. DER ENGLISCHE LAND-` 前。
  - 复用规则：若 `global/<file>` 已存在且 sha256 与 `index.json` 一致则跳过联网（`--force` 强制重抓）；`global/index.json` 的 `license_note` 记录原文层剥离原则。

## 四、解析（`parse-open.mjs`，离线确定性）

```bash
node knowledge/kb/tools/parse-open.mjs           # 读 wikisource/*.wikitext + index.json + skchar-map.json + global/*.txt + global/index.json → 写 classics.json
node knowledge/kb/tools/parse-open.mjs --quiet   # 静默
```

### 4.1 中文（维基文库）清洗规则（`toPlain()`，摘要）

- 去 `<!-- 注释 -->`；整行去掉 `{{Header}}` / `{{SKQS header}}` / `{{SKQS footer}}` / `{{footer}}` / `{{PD-old}}` / 作品模板 / `{{Textquality|…}}` / `{{align|…}}` / `see also` / `{{:…}}` 等模板与魔术字（`__NOTOC__` 等）；去 `<u>` 等 HTML 标签。
- `{{SK anchor|X}}`：行级标题（門類名/植物名等），作为条目切分依据并去掉标记。
- `{{SKchar|N}}`：按 `skchar-map.json` 映射——有「本字」直接用本字（resolved）；无本字时从描述字（`desc`）提取可显示的异体字（`--` 后异体字 / 「」引号内字 / 括号前本字 / 本身单字）（substituted）；構字式（如 `⿰土厈`，码 2785）无法显示，保留 `〓` 占位（placeholder）并记入条目 `skchar_placeholders`；可还原的记入 `skchar_variants`。
- `{{*|X}}` → `〔注：X〕`（维基文库脚注模板转写）；`{{!|X|desc}}` → `X`；`{{YL|X}}` → `X`；`{{另|A|B}}` → `A（一作「B」）`；`-{云}-` → `云`。
- `[[链接|显示名]]` / `[[链接]]` → 显示名；去分类链接。
- 原文**不改字、不加标点**；标题行（`==` / `===`）与 `{{SK anchor}}` 用于切分条目。
- 2026-12-25 新增规则：`{{PUA|X}}`（揚州畫舫錄 28 處私有区字符）→ `〓` 并在条目 `pua_placeholders` 记码位（`U+XXXX`）；《中吳紀聞》《東京夢華錄》《武林舊事》《洛陽伽藍記》去 BOM、按 `==/===/====` 或行首粗體 `'''寺名'''` 或 `<pre>` 行首「○」切節；《陶庵夢憶》卷六 `{{gap}}` 留空直接去、`{{另2|A|desc}}` → `A（desc）`、`{{校|A|B}}` → `A〔校：當作「B」〕`；《揚州畫舫錄》卷題清理 `<sub>` 與 `{{*|下}}` → 「（下）」；《范村梅譜》空行分塊、首句品名擬題；《洛陽伽藍記》卷五行首粗體寺名保留在首段；2026-12-26 新增《遵生八牋》選卷規則：裸私有區字元先由 `wrapRawPua()` 包為 `{{PUA|c}}` 再統一轉 `〓` 並記 `pua_placeholders`（12 處 / 11 條）；標題依原頁 `=` 標題（卷八/十四/十六）或原頁順序獨立行小題表（卷七/十五，因原頁無 `=` 標題）切分，空容器標題不生成條目；2026-12-26 新增《吳門表隱》試點規則：`==卷一==`…`==卷五==` 卷題分卷（遇 `==卷六==` 停止），空行分塊每塊 1 條（`heading: null`、`heading_source: null`、`kind: paragraph`、`source_slug: wumen-biaoyin`）；`{{参|…}}` 簡體「参」與「參」同規則 → `X〔注：…〕`；`{{!|𨮁|金粵}}` → `𨮁`；`{{YL|…}}` → 年號文字；`-{云}-` → `云`；`[[w:華佗|元化先生]]` → `元化先生`。

> 三期 M2 修复：早期 `toPlain()` 用 `/ -\{[^{}|]+\}- /g` 把单字转换标记整段删除，导致《雲林石譜》12 处、《梅花墅記》1 处「云」字丢失（《洛陽名園記》2 处标记在 header 行不计）。2026-12-23 改为保留文字（回补 13 字：73857 → 73870）。

### 4.2 多语言（`global/`）清洗规则

- **只做结构层清洗，不改原文文字**（OCR 错字、合字、异体拼写一律照录）。
- 青空文庫《上海遊記》：
  - 去冒頭記号説明、底本情報、入力/校正者情報；去 `［＃…］` 注記（５字下げ、中見出し、傍点、斜体、横組み、ここから２字下げ）；ルビ `《…》` 与 `｜` 去，只留親文字；1 行 1 段落（會話文、俳句、歐文、罫「×」行各 1 段）；行頭全角空白去。
  - 外字注記 `※［＃…］` 16 處：含 Unicode 碼位者還原——`U+8EC3`→軃、`U+5A54`→婔（记入 `gaiji_resolved: [{char, codepoint, desc}]`）；其餘 14 處（含第二十節見出し「二十　徐家〓」）保留 `〓` 并在 `gaiji_placeholders` 记原注構字說明（如「さんずい＋（匚＜隹）」「言＋墟のつくり」）；青空文庫外字注記非 Unicode 私有區，故走 `gaiji_*` 不走 `pua_placeholders`。
- Project Gutenberg：
  - 去 PG 頭尾/許可/Transcriber 注記（抓取时已截，解析再清理）；`_italic_` 去下划线保留文字；章内硬折行空白結合為 1 段，縮排詩行（10 空格 / 4 空格）逐行保留；`FINIS.`、`....` 結尾符去除。
  - `#39803`（Chambers）：PREFACE 1 + Introduction 1 + Discourse, &c. 1 + Footnotes [20]–[32] 13（脚注 heading 为 `Footnote [NN]`，editor）；脚注 [21] 含御製詩 24 行（3 組）+ TRANSLATION；1978 年导论层不在快照内。
  - `#54720`（Fortune）：CHAP. XIII 章題行 + 章首全大寫提要 1 段 + 正文 + 脚注 [1]（heading `Note [1]`，editor）→ 3 條。
  - `#769`（Okakura）：7 章，羅馬數字分離為 `division`（Chapter I…），heading 為章題（去末尾句點）。
- Internet Archive OCR（3 部，**`verification: B`、`quality_flag: "OCR 未校勘"`**）：
  - 去頁眉、頁籤、catchword、館藏頁（正規表達式推定）：Attiret 頁眉「… Lettres de quelques」/「… Missionnaires de la C. de J.」（OCR 崩壞變體亦匹配）；Watelet 頁眉「DES JARDINS」+ 頁碼（正則限定全大寫、詞邊界 `\bD\s*E\s*S\s+J\s*A\s*R\s*D\s*I\s*N\s*S\b`，不匹配正文小寫 `des jardins`——修復 2026-12-25 前誤刪「du refte des jardins au midi」一句）、頁籤 `i iij` / `I iv` / `W`、catchword `tertre`、卷末亂碼行；Gothein 頁眉頁碼保留為 heading（`S. 320–322` 等），圖注（Abb. 550–579、Phot.、Ms. Brit. Museum、Aus Le Jardin Anglo-Chinois 等）去除，正文中 `(Abb. 5xx)` 保留。
  - 頁跨ぎ分段推定：僅當「前行以 `. ! ? » " ] )` 等句末標點結尾且次行大寫起首」才切段，其餘視為續段結合；行末連字（`re-` + `çû` → `reçû`）去連字符直拼。OCR 錯字（長 s→f：`eft`=est、`plaifir`=plaisir、`faifait`=faisait；`Millionnaires`=Missionnaires；`ONSIEUR`=Monsieur；`aâions`=actions；`bâtiffent`=bâtissent；`ß`→`B`/`daB`；`ä/ö/ü`→`á/ó/ô` 等）**一律照錄不改**。
  - Attiret 60 條（heading `null`、kind `paragraph`；日付行、`ONSIEUR,`、署名 `… Attiret, Jéfuite,` 均按原文段落收錄；頁脚注 `*` 按原書頁底位置留在正文中：ATTR-026、ATTR-041，ATTR-041 注末接續正文）；Watelet 3 條（本篇 `section` / 作者註記 `note` / 評語 `commentary`，後二 heading 擬題 editor）；Gothein 25 條（heading 頁碼範圍為頁眉推定，`part`：`JAPAN` 獨立行之後為 Japan，其餘 China）。

### 4.3 `classics.json` 结构（`schema_version: 2.1.0`，`generated_by: knowledge/kb/tools/parse-open.mjs`）

```jsonc
{
  "schema_version": "2.1.0",
  "generated_by": "knowledge/kb/tools/parse-open.mjs",
  "fetched": "2026-12-26",
  "global_fetched": "2026-12-25",
  "note": "开放典籍层：公有领域古籍全文（维基文库快照解析 21 部语言 zh；多语种开放文本 7 部 language ja/en/fr/de，快照在 knowledge/sources/open/global/）。…",
  "skchar_map": "knowledge/sources/open/wikisource/skchar-map.json",
  "source_index": "knowledge/sources/open/wikisource/index.json",
  "global_index": "knowledge/sources/open/global/index.json",
  "work_count": 28, "entry_count": 2356, "hanzi_count": 595672, "char_count": 1104636,
  "by_language": { "zh": { "works": 21, "entries": 2221, "hanzi_count": 583408, "char_count": 719692 },
                   "ja": { "works": 1, "entries": 21, "hanzi_count": 12264, "char_count": 34171 },
                   "en": { "works": 3, "entries": 26, "hanzi_count": 0, "char_count": 194501 },
                   "fr": { "works": 2, "entries": 63, "hanzi_count": 0, "char_count": 53982 },
                   "de": { "works": 1, "entries": 25, "hanzi_count": 0, "char_count": 102290 } },
  "works": [ { "id", "work", "namespace", "title", "author", "author_name", "times", "genre",
               "edition", "description", "scope_note", "quality_note", "quality_flag",
               "language": "zh|ja|en|fr|de", "script": "Hani|Jpan|Latn", "source_kind": "wikisource|global",
               "divisions": [...], "entry_count", "hanzi_count", "char_count",
               "pages": [...], "skchar": {...}|null, "gaiji": { "occurrences", "resolved", "placeholder" }|null,
               "notes": [...], "parse_warnings": [...],
               "license", "copyright", "verification", "source_ids": ["ws-…" | "aozora-…" | "pg-…" | "ia-…"],
               "entries": [ { "id", "seq", "kind", "heading", "heading_source",
                              "division", "division_no", "division_topic", "chapter", "part",
                              "paragraphs": [...], "hanzi_count", "char_count",
                              "attribution"?, "skchar_variants"?, "skchar_placeholders"?,
                              "pua_placeholders"?, "gaiji_placeholders"?, "gaiji_resolved"?,
                              "source_slug", "verification"?, "copyright" } ] } ]
}
```

- `pages[]` 两种形状：`source_kind: "wikisource"` 为维基文库页投影（`slug/title/revid/timestamp/sha256/size/url/oldid_url/categories/license` 等）；`source_kind: "global"` 为快照元数据（`slug/title/site/url/card_url/edition/language/script/retrieved/file/sha256/snapshot_bytes/snapshot_chars/snapshot_lines/license`，无 revid）。
- `kind` 取值（全 28 部 2356 条）：`volume-preface` 14、`section` 1772、`preface` 25、`postscript` 5、`conclusion` 1、`intro` 2、`chapter` 8（BOT 7 + FORT 1）、`summary` 1（FORT）、`note` 15（FORT 1 + CHAM 13 + WATEL 1）、`paragraph` 512（ATTR 60 + WMBY 452）、`commentary` 1（WATEL）。
- `heading_source`：`source` 1689、`editor` 83、`null` 584（`canglangting-su` 4 + `canglangting-gui` 2 + `meihuasuo` 7 + `fusheng-liuji` 59 + `attiret-lettres` 60 + `wumen-biaoyin` 452）。
- `verification`：`B` 5 部 597 条（LYCH 57 + ATTR 60 + WATEL 3 + GOTH 25 + WMBY 452），其余 23 部 1759 条 `A`（含 2026-12-26 新增 `zunsheng-bajian` 5 卷 416 条，无 Textquality → A；条目上不重复存 `verification`，由 `build.mjs` 继承 work 值）。
- `parse_warnings` 全空（0 warnings）。

### 4.4 构建侧

`build.mjs` 只读 `classics.json` 与 `kb/open-sources.json`（不读 wikitext / global 快照正文），产出 `corpus/classics.works.jsonl`（28）、`corpus/classics.entries.jsonl`（2356）、`corpus/open.resources.jsonl`（22）、`generated/classics.catalog.md`、`generated/open-registry.md`，并把 **111 个维基文库快照 + wikisource index + skchar-map + 7 份多语言快照 + global index + classics.json + wikidata-gardens.json**（另含 5 页 collation 快照）记入 `manifest.inputs`（sha256 溯源）。`manifest.counts` 增 `classic_by_language`、`classic_by_source_kind`（`{wikisource:21, global:7}`）、`classic_global_snapshots: 7`。

`audit.mjs` 校验：条目 ID 模式/连续/唯一、正文非空、字数合计（595672 / 1104636 / by_language）、`source_slug` 与对应索引（wikisource index 或 global index）相符、`pages[].revid/sha256` 或 `pages[].sha256` 一致、111 份 wikitext 与 7 份 global 快照 sha256 与索引一致、28 部均 `public-domain` 且记载许可、5 部低质/OCR 作品 work 与 597 条 `verification: B`、`content:classics-clean`（无 `［＃`/`底本：`/`入力：`/`校正：`/`*** START OF`/`*** END OF`/`Project Gutenberg`/`Transcriber`/`Quaintance`/`{{}}`/`[[]]` 残留）、`content:global-gaiji`（`〓` 数 = `gaiji_placeholder`、统计一致）、`classics:multilingual`（28 部 5 语言 + 分词器版本）、`manifest:m4-inputs`（global index + 7 快照登记为输入）。

## 五、许可与版权规则

- **中文古籍**：原文属**公有领域**（作者均为北魏至明清人，逝世远超保护期）；维基文库文本页面的转录部分以 **CC BY-SA 4.0** 授权。本目录保留转录快照与逐页 `revid` / `oldid_url`，引用原文时建议注明「维基文库（中文）《书名》revid/oldid」。
- **多语言**：
  - 青空文庫《上海遊記》：作者芥川龍之介 1927 年卒（保護期間満了）；青空文庫公開テキスト；底本 講談社文芸文庫 2001（親本 岩波書店 1996）。引用宜注「青空文庫 作品カード 51215」。
  - Project Gutenberg #769/#54720/#39803：原作分别 1906 / 1847 / 1773 年出版，作者 1913 / 1880 / 1796 年卒，均公有领域；电子文本依 Project Gutenberg License。**#39803 的 1978 年 Augustan Reprint Society 版导论/注释/参考书目（Richard Quaintance）已全部剔除**，仅取 1773 年原文。
  - Internet Archive 3 部 OCR：原刊本 1749 / 1774 / 1914 年，作者卒年 1768 / 1786 / 1931，均公有领域；OCR 文本未校勘，`verification: B`。
- **逐页分类事实（不是每页都标 PD-old）**：`wikisource/index.json` 的 `categories` 记录各页真实分类——**15 页直接标 `Category:PD-old`**（《長物志》12 卷 + 《滄浪亭記》(蘇舜欽) + 《浮生六記》卷二/卷四 2 页）；**2026-12-25 新增 71 页均未挂 PD-old**（仅朝代/作者/作品/质量分类，如 `Category:南宋`、`Category:陶庵夢憶`、`Category:50%`、`Category:包含Unicode私有区字符的条目`，部分页面分类为空如《武林舊事》各卷），其 PD 性依作者逝世年代判定（范成大 1126–1193、龔明之 1091?–1182、張岱 1597–1689、李斗 1750?–1817?、孟元老約 1090?–1150?、周密 1232–1298、楊衒之約 6 世紀）；2026-12-26 新增《遵生八牋》選卷 5 页（ZSBJ）亦未挂 PD-old（卷七、卷十四无分类，卷八、卷十五含私有区分类，卷十六含植物分类），无 Textquality，PD 性依高濂（明万历间人，万历辛卯 1591 自序）判定；2026-12-26 新增《吳門表隱》1 頁（WMBY，單頁 20 卷本）未挂 PD-old，分類含 `Category:25%`、`Category:清朝`、`Category:顧震濤`，Textquality 25% → B，PD 性依顧震濤（清道光間人，書中記至道光二十一年 1841）判定；其余页面分类如 `Category:宋朝`、`Category:明朝`、`Category:清朝`、`Category:園林`、`Category:李格非`、`Category:古文觀止`、`Category:鍾惺集`、`Category:50%`、`Category:0%` 等；**《閑情偶寄》居室部 5 页无任何分类标签**（总页《閑情偶寄》rev 1501662 为 `Category:PD-old`），種植部 5 页为 `Category:植物`；《履園叢話》卷二十标 `Category:0%`（Textquality 0%）；《瓶史》《瓶花譜》未掛 PD-old（依作者袁宏道 1568–1610、張謙德 1577–1643 逝世年代判定）。新增页面须先核作者年代与页面分类/无版权保留声明，再入 `WIKISOURCE_PAGES`；无法确认的不入库。
- **未校勘/低质作品的核验层级**：`Textquality 0%/25%` 的页面与 **3 部 IA OCR 未校勘作品** 其 work 与条目 `verification: B`，**不视作已校勘底本**：当前 B 作品 5 部 597 条（《履園叢話》卷二十 57 条 + Attiret 60 条 + Watelet 3 条 + Gothein 25 条 + 《吳門表隱》試點 452 条）。`Textquality 50%/75%` 页（《雲林石譜》50%、《中吳紀聞》6 卷 50%、《陶庵夢憶》50% 含〈湖心亭看雪〉75%）仍记 `A`，但 `work.quality_flag` 标 `Textquality 50%`（陶庵夢憶另有 75% 说明）并在 `quality_note` 注明未与刻本对校；引用须注明「未校勘」。「未校勘」不再等于只有 0%/25% 一档。2026-12-26 新增 ZSBJ 5 卷无 Textquality → A（PD 依高濂判定）；《吳門表隱》`Textquality 25%` → B（試點 452 条，PD 依顧震濤判定）。`build.mjs` 让条目继承 work 的 verification，`audit.mjs` 以 `quality:classics-verification`、`quality:classics-ocr` 强制。
- 开放资源登记（`knowledge/kb/open-sources.json`，22 项）`license_class` 九值中只有 `public-domain / cc0 / cc-by-sa-4.0 / cc-by-sa` 允许 `ingested` 或 `queued`；网站与仓库只登记元数据与许可，不复制正文/代码（`audit.mjs` 的 `copyright:open-registry-no-unclear-ingest` 强制）。多语种 3 源登记为 **OR-020（青空文庫）、OR-021（Project Gutenberg）、OR-022（Internet Archive）**，均 `public-domain`、`status: ingested`。

## 六、已知限制与约定

1. **均未人工对校扫描版**：2356 条为开放来源文本的自动解析结果（`parse_warnings` 全空），中文 2221 条未逐字对校原刊/四库扫描；多语言 47 条（青空文庫 21 + Project Gutenberg 26 的电子文本）亦未对原书扫描对校；IA 3 部 88 条为**未校勘 OCR**（`verification: B`），错字照录。`coverage:classics` / `content:classics-clean` 只证明结构完整与无模板残留，不代表文本校勘质量。
2. **《長物志》生僻字**：`{{SKchar}}` 85 处中 69 处还原本字、11 处取描述字异体字、**5 处「⿰土厈」（码 2785）无法显示保留 `〓`**（CWZ-02-016、CWZ-02-028、CWZ-03-001 ×2、CWZ-07-047，见条目 `skchar_placeholders`）。Module:SKchar 将 2025/2026/2029 映射为 `⿰/⿱/⿴`（如「玻璃管」渲染为「玻⿰管」），照录未改。维基文库页面带「请根据四库全书扫描版校对」提示、未标校对等级。
3. **《長物志》卷六条数**：卷六末尾另有页脚空锚点 `{{SK anchor|長物志卷六}}`（后接四库分类行），不计入正文，故卷六 21 条（小引 1 + 门类 20）。
4. **《閑情偶寄》**：仅居室部 5 篇 + 種植部 5 篇共 10 篇，非全书；居室部（js-01..05）为简体现代标点本、種植部（zz-01..05）为繁體標點本，两部底本不同；居室部 5 页本身无分类标签（总页《閑情偶寄》rev 1501662 为 `Category:PD-old`）。
5. **《雲林石譜》**：页面标 `Textquality 50%`（`quality_flag: "Textquality 50%"`），录文可能有讹字；未与四库本对校（四库本卷上/中/下 rev 626783/626787/626791，见 `kb/open-sources.json` OR-003 对校快照，`evaluated-not-adopted` 不替换主本）。
6. **《洛陽名園記》**：用《說郛》本（1927 涵芬樓本）而非四库本；四库本 OR-004 已抓对校快照（`collations.json` COL-002），未替换主本。
7. **《滄浪亭記》两篇**：蘇舜欽（GR-cltsq）与歸有光（GR-cltgy）分列；《震川先生集》卷十五本（OR-005，首句「治南園於子城之西南」与《古文觀止》本「治園於子城之西南」略异）仅作对校快照（COL-003），未入库。
8. **《梅花墅記》**：文末维基文库编者注已移至 `work.notes`，不计正文。
9. **《履園叢話》卷二十（LYCH）**：仅收〈叢話二十・園林〉一卷，非全书；**`Textquality 0%` 未校勘 → work 与 57 条条目 `verification: B`**，录文可能有讹字脱字，引用须注明「未校勘」；各条含京师、扬州、杭州等非苏州园林，供比较参照，不可全当苏州园林；10 条「（以上某地）」地域小注照录为该条末段；卷末〈造園〉（LYCH-057）为通论非记一园；原文 `{{另|南|寧}}` 转写为「南（一作「寧」）」保留用字。
10. **《浮生六記》卷二/卷四（FSLJ）**：仅收卷二〈閑情記趣〉17 段、卷四〈浪遊記快〉42 段（现存四卷中的两卷；卷一/卷三未收，后两卷伪续不收）；原页无小标题，本库按空行分段、每段一条（heading 为空，`entryTitle` 导出为「卷四 浪遊記快・第 N 段」）；卷二页面标题作「閑情記趣」（本库分卷名从页面标题用字「閑」）；卷二「蘇城有南園、北園」之「南園」与卷四「南園老人」已列入园名误配排除。
11. **《瓶史》（PS）**：小序原页无标题，本库拟题（`heading_source: editor`）；原文用字照录（如「鐘於山水花竹」「遷徒無常」「餘於諸花」等疑似维基文库录入讹字），未校勘，引用须注明。
12. **《瓶花譜》（PH）**：维基文库本漏「品花」節標題（「品花」二字黏在品瓶節末句「…插供亦得。品花」），本库析出「品花」節（`heading_source: editor`，该句正文止于「…插供亦得。」）；品花 9 品列表 `*` 标记已去、逐行成段；原页录文有疑似讹字（如「可兔破裂之患」「侯既冷」），照录未改。
13. **检索**：`tokenize()` v2（`cjk-bigram+kana-bigram+latin-word-v2`）：CJK 扩展区生僻字仍不可检索（`countCjk` 已覆盖）；日文假名增加双字组（`\u3040-\u309f\u30a0-\u30ff`）；拉丁文先经 `foldLatin()` 折叠（NFD 去变音 + 合字/特殊字：`ß→ss`、`œ→oe`、`æ→ae`、`ø→o`、`ł→l`、`đ→d`、`þ→th`、`ð→d`、`ı→i` + 小写）再切 `[a-z0-9][a-z0-9_-]{1,}`；`kb.mjs search` 对查询/文本/标题同步 `foldLatin`（snippet 仍取原文）。检索流程：候选 = 查询 token 的 postings 并集（`foldLatin` 后精确 token；无候选时整串回退为全文/标题折叠子串匹配）；评分对候选用 `foldLatin(text).includes(token)` 子串计数（因此单数 `jardin` 可在候选中命中含 `jardins` 的文本，但仅含 `jardins` 的文档不会凭 token `jardin` 进入候选——实测 `jardin` 8 条、`jardins` 11 条）。无词干归并、无停用词、无短语匹配；`pekin` 与 `Pékin` 折叠后同为 `pekin`，命中 61 条。
14. **《范村梅譜》（FCMP）**：14 条 = 自序 1（拟题 editor）+ 12 品（原页空行分塊、首句即品名，品名取首句拟题 editor）+ 後序 1（source）；原页 header 模板内《四庫全書總目》提要文字不属正文已丢弃；`{{ProperNoun|…}}`/`{{WavyBookMark|…}}` 只保留文字；`{{另|脾|臘}}`→「脾（一作「臘」）」、`{{另|蠟|臘}}`→「蠟（一作「臘」）」；`-{…}-` 保留单字（如 `-{余}-`→余）；未挂 PD-old。
15. **《中吳紀聞》（ZWJW）**：自序 1（取自 `中吳紀聞/自序`，同頁「==目錄==」不取）+ 卷一至卷六 221 則（38/36/36/37/40/34，含卷六末〈翟超〉照收）；卷页 **`Textquality 50%`**、未挂 PD-old；卷題原頁「卷第一」…「卷第六」，本库 division 作「卷一」…「卷六」；縮進行（行首「:」）去冒號後仍作獨立段落；`{{*|…}}`→「〔注：…〕」；目錄中的 校 / 檢索 等輔助頁未入庫。
16. **《陶庵夢憶》（TAMY）**：130 条 = 夢憶序 + 陶庵夢憶序 + 卷一至卷八 123 則 + 補遺 4 則（魯王、蘇州白兔、草妖、祁世培）+ 伍崇曜跋（1852，heading 擬題 editor、attribution 伍崇曜）；**`Textquality 50%`**（〈湖心亭看雪〉頁 75%）、未挂 PD-old；卷三〈湖心亭看雪〉（TAMY-03-015）在卷頁中僅為 `{{:湖心亭看雪}}` 轉寫，本庫取嵌入頁 `湖心亭看雪` 的四段正文（`source_slug: taoan-mengyi-huxinting`，與卷頁轉寫文字略異，照錄該頁），「霧凇{{參|沆|現存各本均誤作「沅」…}}碭」照錄為「霧凇沆〔注：現存各本均誤作「沅」，據文意改〕碭」；卷六 16 處 `{{gap}}` 留空已去不補字；`{{另2|蠅|常誤作「繩」}}`→「蠅（常誤作「繩」）」、`{{校|乙|己}}`→「乙〔校：當作「己」〕」。
17. **《揚州畫舫錄》（YZHF）**：全書 18 卷 + 三序共 42 條（多卷整卷 1 條；卷五 7 條；卷十八 16 條）；`{{PUA|…}}` 28 處 → `〓`，`pua_placeholders` 記 `U+XXXX`（如 YZHF-02-001 `U+E3AB`），卷十一「合拍合{〓|個}」照 MediaWiki 渲染形；`{{*|…}}`→「〔注：…〕」；揚州園林（平山堂、蜀岡、虹橋、瘦西湖一帶）與〈工段營造錄〉造園工藝為比較參照，**非蘇州園林**，不計入 108 園覆蓋（不參與 108 園字面提及與景點出處掃描，見 `lib.mjs` `GARDEN_SCAN_EXCLUDED_WORKS`）；未掛 Textquality / PD-old（`Category:清朝`、`Category:包含Unicode私有区字符的条目`），依作者李斗（1750?–1817?）卒年判定 PD。
18. **《東京夢華錄》（DJHL）**：87 條 = 自序 1（取自 `東京夢華錄/序`，目錄不取）+ 卷一至卷十 86 節（==節名== 逐節一條）；卷五首節原頁含 BOM（「==﻿民俗==」）已去 BOM；未掛 Textquality / PD-old（`Category:南宋`、`Category:地理`、`Category:孟元老`、`Category:開封相關作品`），依作者孟元老（約 1090?–1150?）生平判定；北宋汴京，非蘇州，供比較參照，不計入 108 園覆蓋（不參與 108 園字面提及與景點出處掃描）。
19. **《武林舊事》（WLJS）**：103 條 = 自序 1 + 卷一至卷十 102 條；卷一原頁將「大禮／登門肆赦／恭謝／聖節」標為 `===` 但實與「慶壽冊寶」「四孟駕出」同為篇題，本庫併為平級；卷四、卷六原頁全文 `<pre>`，以行首「○」切節（行內「○」如「（宋刻…○…）」不切），`<pre>` 硬折行按「上行 ≥28 字且不以句末標點結尾、下行無空白」合併；卷五「湖山勝概」h2→h3→h4 層級、逐行成段（`{{-|…}}` Template:Small 310 處保留文字）；卷九/卷十為 `<br>` 逐行清單；卷內「（宋刻…）」「○宋刻…」版本校記照錄不改；未掛 Textquality / PD-old（頁面分類僅有 `Category:需要指定公元的紀年` 等），依作者周密（1232–1298）卒年判定；南宋臨安（杭州），非蘇州，供比較參照，不計入 108 園覆蓋（不參與 108 園字面提及與景點出處掃描）。
20. **《洛陽伽藍記》（LYQL）**：40 條 = 序 1 + 卷一至卷四 34 寺（行首粗體 `'''寺名'''` 切節，寺名保留在首段原文內，行內粗體不切）+ 卷五 5 條；卷五《宋雲惠生使西域記》原頁 `{{quote|…}}` 引錄 51 段，析為 LYQL-05-003（heading 擬題 editor）並保留 51 段，LYQL-05-004〈衒之按〉（source）、LYQL-05-005〈京師總記〉（heading 擬題 editor）；`{{!|𥗇|〈石輦〉}}` 保留首字𥗇；`{{*|…}}`→「〔注：…〕」；未掛 Textquality / PD-old，依作者楊衒之（約 6 世紀，547 年後卒）生平判定。
21. **日文《上海遊記》（SHYJ）**：外字 16 處中僅 2 處按注記碼位還原（軃、婔），**其餘 14 處為 `〓` 占位**（含第二十節見出し「二十　徐家〓」），`gaiji_placeholders` 只記原注構字說明，無合法 Unicode 碼位可還原；青空文庫注記 `［＃…］`、ルビ `《…》` 均已去除（只留親文字）；原文為新字新仮名（底本 講談社文芸文庫 2001）；`hanzi_count` 只統計漢字（12264），假名不計，字數口径以 `char_count`（34171）為準。
22. **英文 3 部（BOT / FORT / CHAM）**：BOT 7 章（PG #769，1906）無插圖無小節；FORT 僅選 CHAP. XIII（3 條，含腳注 [1]），其餘章節不取；CHAM 16 條為 1773 年原文（PREFACE / Introduction / Discourse / Footnotes [20]–[32]），**1978 年 Richard Quaintance 導論、注釋、參考書目層已全部剔除**（PG #39803 前段），`Discourse, &c.` 的 `_&c._` 斜體標記已去；`_italic_` 去下劃線保留文字；詩行縮排逐行保留。
23. **OCR 3 部（ATTR / WATEL / GOTH）**：均 **`verification: B`、`quality_flag: "OCR 未校勘"`**，保留 OCR 錯字不修（長 s→f、`ß`→`B`/`daB`、`ä/ö/ü`→`á/ó/ô`、`Millionnaires`、`ONSIEUR`、`bâtiffent` 等），引用須註明「OCR 未校勘」。ATTR 60 條 heading 為 `null`、kind `paragraph`，頁眉/頁籤/catchword/館藏頁已去，段界為推定（頁跨ぎ僅在句末標點 + 次行大寫起首時分段），頁脚注 `*` 按原書位置留在正文（ATTR-026、ATTR-041，後者注末接正文）；WATEL 3 條（本篇 + 作者註記 + 評語，後二 heading 擬題）；GOTH 25 條按頁眉頁碼分條（heading `S. 320–322` 等為推定，缺頁眉的頁 332–333、343–344 等併入相鄰範圍），圖注（Abb. 550–579 等）已去，圖版周邊（S. 332–333 等）OCR 斷片可能缺文，`part` 以 `JAPAN` 獨立行分 China / Japan。GOTH 第 14 章跨 `part` 共用起頁：`GOTH-14-014`（`[China] S. 345`）與 `GOTH-14-015`（`[Japan] S. 345–347`）起頁重疊，係因 `JAPAN` 標記落在第 345 頁 chunk 內（頁眉 345 後跳過 343 / 344 頁眉），正文不重複、非重複頁眉 bug。
24. **未新增 linked/queued 条目**：多語言仅登记 3 个已入库源（OR-020/021/022）；早年探测未找到或不可用的材料（ja.wikisource《作庭記》、fr.wikisource Attiret/Watelet、Gutenberg 的 Attiret/Temple/Gothein、IA `sirwilliamtempl00cowlgoog` 500）未登记为资源，避免编造未核实地址。开放资源总表仍为 22 项（5 ingested / 11 linked / 6 evaluated-not-adopted / 0 queued）。
25. **孤兒頁 `taoan-mengyi-ba`**：111 頁維基文庫索引中僅此頁未被任何條目直接引用——`taoan-mengyi-ba`（頁題「陶庵夢憶/伍跋」，rev 1316995，內容僅 `{{:陶庵夢憶跋}}` 轉寫 + header/footer）與正文頁 `taoan-mengyi-ba-text`（頁題「陶庵夢憶跋」，rev 1316994）並存；`TAMY-10-001` 的 `source_slug` 為 `taoan-mengyi-ba-text`。保留該頁於 111 頁索引，不刪除、不改索引與計數。
26. **《遵生八牋》選卷（ZSBJ）**：416 條 = 卷七 32（卷首小引 1 + 小題 31）+ 卷八 77 + 卷十四 30（卷首小引 1 + 小題 29）+ 卷十五 77 + 卷十六 200；卷七、卷十五原頁無 `=` 標題，依原頁順序的獨立行小題表切分（卷七 34 條小題含 3 個空容器、卷十五 78 條含 1 個空容器；空容器標題不生成條目，只作 part/chapter）；卷八/十四/十六以原頁 `==`/`===` 標題（eqLevels：08 `{1:0,2:1,3:2}`、14/16 `{2:0,3:1}`）為主，並按 `ZSBJ_PLAIN_HEADINGS`（08 3 / 14 7 / 16 195 條）補切獨立行小題；卷十五層級人工修正（9 個長題 level 0、〈焚香七要〉/〈香方〉 level 1 及其子目 level 2、其餘直接子題 level 1）；卷七、卷十四卷首無標題正文為「卷首小引」（`heading_source: editor`、`kind: volume-preface`），其餘 414 條 `heading_source: source`、`kind: section`；PUA 12 處（11 條）以 `〓` 佔位並記 `pua_placeholders`（卷七 1、卷八 1、卷十五 3、卷十六 7；碼位 U+E7FD、U+E38F ×2、U+E3F1、U+E00C、U+E5D8、U+E3B5、U+E697 ×5）；卷十六 `Category:植物` 分類連結剔除；5 頁均無 Textquality、未掛 PD-old（卷七/卷十四無分類，卷八/卷十五含私有區分類，卷十六含植物分類），PD 依作者高濂（明萬曆間人，萬曆辛卯 1591 自序）判定；`verification: A`；`parse_warnings` 0。
27. **《吳門表隱》试点（WMBY）**：452 条 = 卷一 95 + 卷二 92 + 卷三 115 + 卷四 80 + 卷五 70；原页为单页 20 卷本（`==卷一==`…`==卷二十==`），本库只取卷一至卷五（遇 `==卷六==` 停止），卷首「==吳門表隱詩==」题咏与卷六至卷二十（含坊表、吳郡名賢補遺、附錄、人物等 `===` 标题）未入库；每卷按空行分块、每块 1 条，原页无条目标题 → 全部 `heading: null`、`heading_source: null`、`kind: paragraph`、`source_slug: wumen-biaoyin`；`divisions` 5 卷、`pages` 仅 1 页（rev 8745193，pageid 106914，547,003 B）；模板 `{{*|…}}`→`〔注：…〕`、`{{参|…}}`（简体「参」）→`X〔注：…〕`、`{{!|…}}`→首字、`{{YL|…}}`→年号文字、`-{云}-`→云、`[[w:…|…]]`→显示名；缺字「□」17 处、「虎邱」15 见照录未改；原页另有 3 处以花括号标记的生僻字描述（WMBY-04-019「吳{大弓}昧墓」「六直{大弓}陵山」、WMBY-04-044「徐{處言}」），係原页编者所记字形部件、非模板残留，照录未改；PUA 0、无 SKchar/外字；`Textquality 25%`、未挂 PD-old（依顧震濤清道光間人判定）→ `verification: B`；未与清道光刻本对校；`parse_warnings` 0。

## 七、复验

```bash
# 1) 校验快照与索引（离线）
npm run kb:audit      # 92 项 PASS（含 refs:wikisource-snapshots 111 页 / refs:global-snapshots 7 快照 / refs:classics-sources-pages / counts:classics / coverage:classics / content:classics-clean / content:global-gaiji / quality:classics-verification / quality:classics-ocr / classics:multilingual / manifest:m4-inputs）

# 2) 重生成 classics.json（离线确定性；应与现有文件逐字节一致）
node knowledge/kb/tools/parse-open.mjs --quiet

# 3) 重建并确认 warnings 0、manifest 稳定
npm run kb:build
npm run kb:audit

# 4) 导出层一致性
node knowledge/kb/tools/export.mjs --check
```

说明：`privacy:private-ignored` 与 `privacy:private-only-readme-tracked` 依赖 git，需在仓库工作树（主仓库）运行方为 PASS；在无 `.git` 的临时副本运行会显示 90/92。
