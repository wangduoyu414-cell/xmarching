# 后端执行检查点

- 目标：完成05§1.2全部P1后端和§2.2 A1-1…40验收，写backend-P1.md后停下等确认。仍在开发，不能因单模块完成结束任务。
- 授权/边界：仅server/、deploy/后端、docs/handoff/、contracts/；不改apps/packages/其他docs，不push、不提交.env。Claude共享目录；每模块明确文件清单git add/commit --only。Docker本地验收已获授权，无生产操作。无待用户问题。
- Git：最新50c1d25用户模块，前6b7dfdb配置/字典、2faf8d5汇率、adee1df商品/搜索/seasonId关系；更早阶段见backend-P1-progress.md。用户已明确批准Article.seasonId可空，增量迁移完成；event_results.divisionCode非空留P3。
- 已交付模块：DTO/OpenAPI统一、账号/me/验证码/协议/注销、Site、文件、会员、文章/单页/翻译、营销/关于/专家/客服、赛事、商品/SKU库存、搜索、汇率、设置23项/语言币种国家、后台用户/统计/导出。模板以下尚未交付。

## 运行与验证

- API端口3000、前端允许3001/3002保持不变。Docker MySQL宿主3307；开发Redis0，测试独立xmarching_test/Redis15。Meili测试test_content_前缀。所有写DB/Redis/Meili测试仅root串行。
- 配置6b7dfdb：112原生+112Linux、62单元、类型/lint/OpenAPI258通过。
- 用户50c1d25：120原生、70单元、类型/lint/OpenAPI265全部通过。日志server/.local/p1-users-{types-5,lint-4,unit-2,e2e-5,openapi}.log，相应session2364/9397/91297/2621/4774均已退出0。
- 50c1d25 immutable git archive构建session24136退出0，compose更新session67746退出0，健康4项ok。该提交Linux120已全部通过，session11684退出0，日志p1-users-linux-e2e.log。
- 用户并发修复已验收：contactLocks原子目标锁后按ID锁owner+所有待清理未验证账号，覆盖注册/自助验证/改绑/后台改绑。旧竞态测试暂停点移到新首次用户加锁入口，保持原断言。只读auth_security_review确认锁环闭合，目前idle；无其他未解决review发现。

## 当前工作：通知模板待提交

- 模板6操作已完成，契约271操作；保存校验/HTML清洗/权限/事务审计、EMAIL本地化Logo页脚、SMS服务商模板码、INBOX跳过。详细前端约定见progress最新记录。
- 最终types-3空日志且进程已结束，lint-2成功，unit-2共72通过，e2e-2共4通过；此前受影响38项e2e-1通过，OpenAPI导出成功。最后一次工具输出被压缩截断session ID，但日志完整且ps无相应活动进程。
- 下一步明确文件清单提交模板→不可变提交构建更新容器→继续home/sitemap/dashboard。所有共享服务写验收仅root串行。

## 后续未完成

- Dashboard见03行810…824：users(total,newInRange)、memberships(pending,approved)、registrations/orders/revenue(P1无流程先0)、messages.pending、votes(validToday,flaggedPending)、sms(sentToday,dailyCap)、fx(updatedAt,stale,locked)、translations(locale,missing,outdated仅已发布)。TranslationStore.scan分批200、textFields/translationStatus可复用；PAGE用已发布版本而非草稿。
- Home：banners、未结束已发布赛事startAt升序3、NEWS置顶优先6、LEARNING最新3、featuredExperts6、stats、partners，P3 featuredWorks[]/currentVote null/topRanking[]。sitemap仅公开可见实体和Page发布快照，type/key/updatedAt/availableLocales。注意缓存与时间窗边界。
- retention.cleanup每天04:00，alerts.check每10分钟；清P1过期数据+FX引用保护，SMS阈值/FX过期/任务连续失败告警。revalidate.web最终失败只日志，不能触发邮件告警。
- 05§3.2 demo：SEED_DEMO=true且开发/测试时幂等导入；需从设计稿读取6商品价格、人名等。历史2026赛事按真实时钟展示，另造未来ONLINE用例，不改规则伪造“报名中”。P2/P3样本不做。
- 完整A1-1…40对照验收、最终backend-P1.md仍未完成。
