# 后端执行检查点

- 目标：完成05§1.2全部P1后端、§2.2 A1-1…40验收，写backend-P1.md后停下等确认。P1尚未完成，不因一个模块完成而结束。
- 范围：只写server/、后端deploy/、docs/handoff/、contracts/；不改apps/packages/其他docs，不push、不提交.env。共享目录保留Claude改动，每模块明确路径add/commit --only。本地Docker验收已授权，无生产操作、无待用户问题。
- 用户已批准Article.seasonId可空，已在adee1df完成；event_results.divisionCode改动留P3。
- Git：HEAD cd187b9首页/sitemap；046e843通知模板；50c1d25后台用户；6b7dfdb配置字典；2faf8d5汇率；adee1df商品搜索。先前模块详见backend-P1-progress.md。
- 开发API3000已部署cd187b9，健康四项正常。前端允许3001/3002。MySQL3307，开发Redis0，测试xmarching_test/Redis15、Meili test_content_前缀。所有DB/Redis/Meili写验收由root串行。
- 已交付：P0 DTO迁移、账号/me/协议/注销、Site、文件、会员、内容/翻译、营销/关于/专家/客服、赛事、商品/库存/搜索、汇率、配置/字典、后台用户/统计/导出、通知模板、home/sitemap。
- 用户50c1d25原生120+Linux120及70单元通过；通知046e843受影响38原生+38Linux及72单元通过。聚合cd187b9新增3真实集成及72单元/类型/lint/OpenAPI273通过，最后types/lint会话99083退出0。首次聚合测试假定JSON键顺序错误已修正为集合断言。

## 当前：Dashboard未提交

- 新增dashboard DTO/service/controller；P1用户/会员/SMS/FX和已公开内容翻译统计，P2/P3字段0。日期按上海日界，显式datetime须有时区，dashboard:view权限。
- 第6迁移给page_versions增加内部translation_meta，发布快照保存，历史版本API明确排除此字段；仅内容仍匹配的当前版本回填旧元数据，无法可靠还原的旧快照不伪造outdated。
- 新增测试发现audit_logs.resource_id的CHAR(26)容不下合法page key/分类code（40/30）；第7迁移扩至VARCHAR(64)，保留完整审计，不截断。数据模型规格需交接Claude同步。
- 第6/7迁移仅已在测试库应用，开发容器cd187b9仍5迁移，提交Dashboard后更新。
- 最终类型/lint/export已通过（91164/50490/86829）；72unit通过（73210）。受影响dashboard/content/translation/aggregates共28 e2e第二次全部通过session7454退出0，日志p1-dashboard-e2e-2.log；首轮1失败27通过，原因audit资源键长度，已修复并留回归。
- 当前git改动只有本模块：schema、迁移006/007、pages.ts、AppModule、新dashboard文件、test/dashboard-e2e.spec.ts、contracts/openapi.json；checkpoint本记录。不要提交其他人的文件。
- 下一步收e2e→必要修复→progress和明确路径提交→不可变提交构建更新API。随后retention/alerts、demo、完整验收。

## 剩余

1. retention.cleanup每日04:00：P1过期verification/audit/notification数据、FX快照引用保护；P2交易/P3视频不做。
2. alerts.check每10分钟：SMS阈值（复用code-limit:SMS:global:业务日期及sms-alert:日期去重）、FX过期、连续任务失败。revalidate.web只日志，不能触发邮件。Jobs尚无失败计数；实施时增加有界按任务名计数/恢复清除，通知恢复tick不掩盖发送失败。
3. 开发/测试SEED_DEMO=true幂等种子（05§3.2）。设计文案可读apps/web/src/lib/mock.ts；当前仅含首页资讯/赛事/客服部分，需继续定位商品/领导/专家原始设计。价格规格明确6件199/899/79/359/129/499元；不可猜名字。2026历史赛事按真实时钟，另加未来ONLINE。
4. 完整A1-1…40验收+最终backend-P1.md，目前不能宣称完成。

## 操作参考

- pnpm --dir server exec tsc --noEmit；pnpm --dir server lint；pnpm --dir server test；pnpm --dir server test:e2e；pnpm --dir server openapi:export。
- Docker绝对目录/Applications/Docker.app/Contents/Resources/bin加入PATH；compose --env-file server/.env -f deploy/docker-compose.yml。
- build从git archive COMMIT:server管道到docker build，避免正在开发文件污染部署。健康/api/v1/health，文档/api/docs。首次启动空响应时先看API started日志，再重试。
- Linux e2e用容器环境DATABASE_URL改数据库名xmarching_test、REDIS_URL路径改15，STORAGE_PUBLIC_ENDPOINT=STORAGE_ENDPOINT，再require('./scripts/e2e.cjs')。进程参数可push --runTestsByPath和测试文件。一次只跑一套数据库命令。
- 现有auth_security_review为闲置只读复核代理，已复核用户并发和导出，无未解决发现；无新子代理。维护清理涉及数据保留风险可复用作独立只读建议复核，root负责实际验收。
