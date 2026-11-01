# 后端执行检查点

- 目标：完成 05 §1.2 全部 P1 后端、§2.2 A1-1…40 验收，写 backend-P1.md 后停下等确认；当前仍在开发。
- 授权边界：仅 server/、deploy/ 后端、docs/handoff/、contracts/；每模块提交，不 push、不提交 .env、不改前端和原规格。Claude 共享目录，保留其改动。
- Git：Claude P0 4726db2、规格答复 f161e7c；我们 DTO e2ab8b9、账号4a66d3d、Site90fcd84、文件3fccfa7、会员5063d4b、内容b494dc2、翻译cd4d433、营销/专家fc23251、赛事主流程adfab03。各阶段证据见 backend-P1-progress.md。
- 最新工作：商品/库存/搜索与已批准的文章赛季关联已提交 adee1df。60 单元、101 原生集成、lint、类型检查、OpenAPI 导出通过，233 操作；logs 在 server/.local/p1-products-*。本轮真实 e2e 归根代理独占；read-only auth_security_review 的两项意见已修复，非发布门禁。
- 决策闭合：用户确认新增可空 Article.seasonId，已实现迁移20261101000400_article_season/文章关联与筛选/同赛季最新3篇NEWS/删除保护；真实测试通过。没有待用户决策。
- 运行：已用 git archive adee1df:server 构建并更新 API3000，健康四项正常，第5迁移随启动执行。容器内 pnpm search:rebuild 退出0（server/.local/p1-products-linux-cli.log），证明实际CLI可用。该不可变提交的101项Linux集成已通过，exec session99896退出0，日志server/.local/p1-products-linux-e2e.log。可继续根代理串行FX测试。
- 搜索：content_<locale>、测试test_content_<locale>；任务payload同步，排他DB行锁串行sync/rebuild，临时索引整批swap，失败恢复配置、转义高亮和503告警均有回归。TS维持CJS，类型paths映射SDK声明，search:rebuild改为先编译后node执行；真实CLI已在容器内验收通过。语言启停的全量重建/删除hook须随配置模块接入。
- 剩余：汇率拉取/手动/过期与保留；后台注册用户/状态/联系修改/强制下线/统计/导出；settings/locales/currencies/countries/通知模板/工作台；home/sitemap、SEED_DEMO演示数据、retention/alerts；全套验收对照与最终交接。
- 既有约定：translationMeta可选fields保留混合来源；Page翻译只写草稿；priceOverrides JSON迁移已完成；event_results.divisionCode NOT NULL DEFAULT ''留P3；供应商开发MOCK、生产待选；端口API3000、前端3001/3002不变。
- 环境：Docker授权运行；MySQL宿主3307，独立测试库xmarching_test/Redis15（禁止并行写测试）；Meili7700、MinIO9000/9001、Mailpit8025。无生产操作授权。

## 汇率模块待提交/容器复验

- 新增 src/domain/site/fx.ts、fx.dto.ts、api/fx.controller.ts，AppModule已接线；OpenAPI已导出，共238操作。
- 当前代码已通过最终类型/lint/62单元；105原生全套通过后补公开缓存（600秒、快照+过期状态键），受影响4项真实FX再通过。日志p1-fx-e2e-2/3、unit-3、lint-2、openapi；相关exec会话82644、49730等待收最终退出结果。
- FX只读复核2项已修复：告警失败隔离、SQL先NOT EXISTS排除引用再LIMIT500。真实用例含500个被引用快照+后续未引用快照、告警端故障仍返回旧值。拒绝不覆盖启用币种/非正/非字符串/换算溢出汇率，8位有效数字；后台锁定跳过刷新也记审计。
- 下一步明确文件清单提交FX，再git archive构建/更新3000容器、跑最终105项Linux集成。adee1df的CLI和101项Linux已完成。
- 下一模块设置/字典管理：配置保存fx.config须校验锁定已有手动快照并调用ExchangeRates.reschedule；locale启停/回落变化须Search.requestRebuild，新增启用it/nl要补Search.settings语言映射ita/nld；retention.cleanup须接ExchangeRates.cleanup、alerts.check须检查current/stale。
- 已只读核对23个默认设置：server/prisma/seed/defaults.ts与01§17；后台字典03§3.3：locales/currencies默认规则、countries种子维护不删。使用DTO+ApiProperty，按key校验设置结构，不改common/openapi手写业务schema。其他实现尚未开始。
