# 中国园林总论层（sources/general/）

本目录用以为「苏州园林博览馆」提供《园冶》（术）与《园道》（道）之外的**高位参照系**：中国园林的分类、地域流派、历史脉络、世界遗产、名录体系、造园要素与思想、典籍与技艺传承、文献路线图。

## 文件

| 文件 | 说明 |
| :--- | :--- |
| [`overview.md`](./overview.md) | 可读版总论综述，按九个主题串起 16 条总论条目 |
| [`entries.json`](./entries.json) | 结构化数据源（`CNG-001`–`CNG-016`），`kb:build` 由此生成 `knowledge/kb/corpus/general.entries.jsonl` 并写入检索索引 |

## 条目字段

| 字段 | 含义 |
| :--- | :--- |
| `id` | `CNG-<三位序号>`（China Garden 总论条目），顺序连续，审计校验 |
| `domain` | 主题域（园林谱系 / 地域流派 / 江南园林 / 历史脉络 / 世界遗产 / 名录体系 / 南北比较 / 造园要素 / 造园思想 / 借景 / 造景手法 / 典籍 / 技艺传承 / 园主精神 / 花木 / 文献） |
| `title` | 条目标题 |
| `statement` | 一句话结论 |
| `detail` | 展开说明与限定条件（含「未独立核实」「待核」「转引」等提示） |
| `verification` | `verified`＝核心陈述可追溯到所列来源；`framework`＝通行分类或编者归纳，尚未逐条锚定原典 |
| `sources` | 引用的 `sources.json` 来源 ID（`yuanye`、`whb-2019`、`unesco-813`、`garden-registry`、`reading-list` 等） |
| `yuanye_refs` | 可选，《园冶》段号（`YY-xx-yy`），供「由总论跳回原典」 |
| `glossary_refs` | 可选，《园冶》术语号（`YYG-xxx`） |
| `module_refs` | 可选，适用模块代码（`museum` / `immersion` / `anatomy` / `workshop` / `compendium` / `dossier`） |

## 核验口径（重要）

- `verified` 不等于「学界定论」：只表示本库能从所列来源直接核到该陈述。其中 `CNG-004` 的 271/130 处数字系作者转引同治《苏州府志》，**本库未独立核对原志**；`CNG-005` 的 UNESCO 页面在 2026-12-22 复核时被 Cloudflare 拦截，改以苏州市园林绿化管理局《园林概览》独立交叉印证 1997/2000 年 9 处园林列入名录；`CNG-013` 香山帮非遗年份据中国非物质文化遗产网与苏州非物质文化遗产信息网。
- `framework` 条目为通行框架或编者归纳（如三大地域风格、造景十二法之大部分），**只能用于导览与检索，不宜作学术引证**。
- 本目录全部条目为**本库原创汇编**，不摘录任何受版权保护著作正文；`whb-2019` 为作者署名文章，仅作要点转述，引用时须注明「据居阅时《文汇报》署名文章」。

## 维护

修改 `entries.json` 后在仓库根目录执行：

```bash
npm run kb:build   # 重建语料、索引与统计
npm run kb:audit   # 42 项审计，含 CNG 连续性/引用可解析/计数下限
node knowledge/kb/tools/kb.mjs list general   # 列出全部总论条目
node knowledge/kb/tools/kb.mjs get CNG-009    # 查看单条及其反向引用
```
