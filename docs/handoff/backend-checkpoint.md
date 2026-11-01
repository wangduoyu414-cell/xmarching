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

## 当前模块：配置和字典（准备提交）

- 汇率已提交2faf8d5；git archive构建/部署API3000成功，健康4项正常，不可变提交105项Linux集成通过（p1-fx-linux-e2e.log，session1103退出0）。
- 设置/字典新增20操作、OpenAPI258；功能与前端注意项已追加backend-P1-progress.md。自然code不可修改、默认语言原子镜像、停用/删除引用保护、嵌套DTO验证、缓存/搜索/汇率周期联动；新币种未锁定允许无汇率等待刷新。默认会员等级规范化并保护改名/禁用/删除。
- 最终检查：types-5 session86394退出0；lint-2 session39215退出0；62单元session84984退出0；完整112原生集成session17572退出0；openapi session48067退出0。日志server/.local/p1-settings-*。无仍在运行的DB测试。
- 只读auth_security_review已结束；其最后消息的会员等级canonical问题与最终消息交错，现已修复并在第7项真实集成中验证。其余所有已报告问题也已修复并验收。
- 下一步明确文件清单提交配置/字典，再git archive构建并更新3000容器，可并行只读准备后台用户（不要并行写DB/Redis/Meili验收）。之后后台用户、通知模板/dashboard、home/sitemap、retention/alerts、demo与全套验收。P1仍未完成。
- 下一模块已读：03§3.4 users七接口及AdminUserDetail/UserStats；04§1.7联系方式唯一性、§2.3人工改绑、§20导出13列；已有UserAuth.contactLocks/available/clearUnverified为private可小范围复用/提取，contact操作先联系方式排他锁再用户行锁，与原前台逻辑保持一致。强制下线用UserAuth.revoke。联系方式受user:view_contact控制，包括detail内membership的phone/email。export50001限额、xlsx中英头、业务时区；统计按注册日期，年龄以业务日期计算。
