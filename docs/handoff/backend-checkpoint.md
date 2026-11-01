# 后端执行检查点

- 目标：完成 05 §1.2 全部 P1 后端、§2.2 A1-1…40 验收，写 backend-P1.md 后停下等确认；当前仍在开发。
- 授权边界：仅 server/、deploy/ 后端、docs/handoff/、contracts/；每模块提交，不 push、不提交 .env、不改前端和原规格。Claude 共享目录，保留其改动。
- Git：Claude P0 4726db2、规格答复 f161e7c；我们 DTO e2ab8b9、账号4a66d3d、Site90fcd84、文件3fccfa7、会员5063d4b、内容b494dc2、翻译cd4d433、营销/专家fc23251、赛事主流程adfab03。各阶段证据见 backend-P1-progress.md。
- 最新工作：商品/库存/搜索与已批准的文章赛季关联已提交 adee1df。60 单元、101 原生集成、lint、类型检查、OpenAPI 导出通过，233 操作；logs 在 server/.local/p1-products-*。本轮真实 e2e 归根代理独占；read-only auth_security_review 的两项意见已修复，非发布门禁。
- 决策闭合：用户确认新增可空 Article.seasonId，已实现迁移20261101000400_article_season/文章关联与筛选/同赛季最新3篇NEWS/删除保护；真实测试通过。没有待用户决策。
- 运行：已用 git archive adee1df:server 构建并更新 API3000，健康四项正常，第5迁移随启动执行。容器内 pnpm search:rebuild 退出0（server/.local/p1-products-linux-cli.log），证明实际CLI可用。该不可变提交的101项Linux集成已通过，exec session99896退出0，日志server/.local/p1-products-linux-e2e.log。可继续根代理串行FX测试。
- 搜索：content_<locale>、测试test_content_<locale>；任务payload同步，排他DB行锁串行sync/rebuild，临时索引整批swap，失败恢复配置、转义高亮和503告警均有回归。TS维持CJS，类型paths映射SDK声明，search:rebuild改为先编译后node执行；真实CLI已在容器内验收通过。语言启停的全量重建/删除hook须随配置模块接入。
- 剩余：后台注册用户/状态/联系修改/强制下线/统计/导出；settings/locales/currencies/countries/通知模板/工作台；home/sitemap、SEED_DEMO演示数据、retention/alerts；全套验收对照与最终交接。
- 既有约定：translationMeta可选fields保留混合来源；Page翻译只写草稿；priceOverrides JSON迁移已完成；event_results.divisionCode NOT NULL DEFAULT ''留P3；供应商开发MOCK、生产待选；端口API3000、前端3001/3002不变。
- 环境：Docker授权运行；MySQL宿主3307，独立测试库xmarching_test/Redis15（禁止并行写测试）；Meili7700、MinIO9000/9001、Mailpit8025。无生产操作授权。

## 当前模块：后台用户（准备提交）

- 配置/字典已提交6b7dfdb；部署3000/健康4项ok；112项Linux集成通过，session60406退出0，日志p1-settings-linux-e2e.log。
- 用户实现已完整：新增7操作/契约265；详情及嵌套会员联系按权限脱敏、状态与人工改绑/强退、SQL筛选统计、13列xlsx和真实50001上限。8集成+8单元已加，前端事项见progress。
- 最终全部通过：types-5 session2364、lint-4 session9397、70unit-2 session91297、完整120 e2e-5 session2621、openapi session4774均退出0；日志p1-users-*。没有任何仍在运行的DB测试。
- 修复了首次联系方式锁创建竞争及相互清未验证联系的用户行锁环；共享UserAuth.contactLocks原子目标锁后，owner+所有待清理用户按ID逐个锁。注册/自助验证/改绑/后台改绑统一。旧auth竞态测试改暂停点为更早的contactLocks，保持全部原断言；28项受影响真实用例通过后完整120通过。只读reviewer复核闭合，无未解决发现。
- 下一步用明确文件清单提交用户模块（含UserAuth/helper和auth竞态测试、contracts、handoff），git archive构建、compose更新3000并Linux120；再继续通知模板/dashboard、home/sitemap、retention/alerts、demo与A1-1…40交接。P1未完成。
- 下一模块只读已知：通知模板CRUD无version/无sort、物理删，GET过滤key/channel/locale，POST :id/test {to:string}发送测试；03未规定test响应，拟用200任务回执并明确handoff。04§19 P2前INBOX忽略，P1实际仅EMAIL/SMS。Notifications.send当前只生成站点名称+页脚，需补logo以满足04§19.4；测试应选指定模板而非语言回落到另一条。SMS供应商接口templateKey仍业务key（MOCK阶段），providerTemplateCode只是存储字段，生产待供应商。
- Home精确字段：banners、未结束已发布赛事startAt升序3、NEWS置顶优先6、LEARNING最新3、featuredExperts6、stats、partners，P3 featuredWorks[]/currentVote null/topRanking[]；sitemap仅已发布可见实体+Page已发布快照，type/key/updatedAt/availableLocales。
- Dashboard字段见03行810…824：users(total,newInRange)、memberships(pending,approved)、registrations/orders/revenue(P1无流程先0)、messages.pending、votes(validToday,flaggedPending)、sms(sentToday,dailyCap)、fx(updatedAt,stale,locked)、translations(locale,missing,outdated仅已发布)。TranslationStore.scan分批200，textFields/translationStatus可复用；PAGE需用当前已发布版本而非草稿。
- 维护任务01§20：retention.cleanup每日04:00，alerts.check10分钟检查SMS阈值/FX过期/任务连续失败；revalidate.web最终失败只日志勿邮件。Notification P1忽略INBOX。未来演示数据05§3.2，需读取设计稿精确6商品价格/人名，不改apps。日期2026历史赛事按真实phase，不为展示“报名中”绕过规则，另有未来ONLINE样本。
