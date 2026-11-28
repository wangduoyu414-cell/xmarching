# WP1.15 档案搜索扩展

2026-11-28。

- **代码完成**：搜索增加 TEAM/SHOW/PERSON/ORG；新增 CommunityTerm 表和第 29 项迁移，5 项词表后台接口及页面；沿用现有搜索引擎、任务和翻译词条。
- **本地流程完成**：DEV/TEST 迁移、DEV 索引重建；2 项真实 MySQL/Meilisearch/HTTP 流程、9 项单元与契约通过。服务端构建、API 类型生成/检查、后台构建、ESLint 与样式检查通过；浏览器核对两条演示词、编辑表单和中文标签，无控制台错误。临时账号已删除，新功能仍全关。
- **外部平台实测**：无新增供应商。官网搜索分组待 Claude 接入，未部署北京；本机结果不等于负载验收。日志中的旧 revalidate.web 任务失败不属于本模块流程通过，也未视为前端联调通过。

## 使用与边界

- 公开 `/api/v1/search` 的 type 新增四值，返回格式沿用；响应 no-store。人物须已发布、PUBLIC、年龄核实为成年，关联账号及履历策略也须允许公开。节目依赖公开乐团，合并来源排除。查询时在引擎中限制当前可见 ID，避免旧索引的结果数/分组计数泄露隐藏档案；返回内容再次核对。
- 新类型受 graph 开关控制，ORG 还需 organizations；旧四类不变。档案编辑/发布/合并排队同步，开关和履历策略变化排队重建；保留每日重建及后台“刷新搜索”。首次部署迁移后须重建索引，使新增筛选字段与同义词生效。
- 词表权限 ecosystem_community:read/write，刷新索引权限 search:manage。字段为术语、同义词、上位词、下位词、领域、可选翻译词条；只把同义词和已启用译文用于搜索扩展，上下位关系不作同义词。重名拒绝、编辑查版本，关联翻译词条删除时清引用并递增版本。
- 演示词“多音鼓 / Tenor / Quads”“旗队 / Color Guard”，重跑保留人工编辑。无新增依赖或独立搜索系统；按当前数据规模实时查可见 ID，后续负载实测再决定是否优化。

证据：`server/.local/full-plan/search-{migrate-dev,dev-rebuild,e2e-pass,privacy-final,unit,build-final,lint,admin-build,style,browser-fixture,browser-cleanup}.log`。首次测试中的枚举、分页和 204 预期错误均已修正；后台保留既有构建警告。
