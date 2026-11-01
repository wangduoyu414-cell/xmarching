# 后端执行检查点

- 目标：完成05§1.2全部P1后端、§2.2 A1-1…40验收，写backend-P1.md后停下等确认。P1尚未完成，不因一个模块完成而结束。
- 范围：只写server/、后端deploy/、docs/handoff/、contracts/；不改apps/packages/其他docs，不push、不提交.env。共享目录保留Claude改动，每模块明确路径add/commit --only。本地Docker验收已授权，无生产操作、无待用户问题。
- 用户已批准Article.seasonId可空，已在adee1df完成；event_results.divisionCode改动留P3。
- Git：HEAD cd187b9首页/sitemap；046e843通知模板；50c1d25后台用户；6b7dfdb配置字典；2faf8d5汇率；adee1df商品搜索。先前模块详见backend-P1-progress.md。
- 开发API3000已部署cd187b9，健康四项正常。前端允许3001/3002。MySQL3307，开发Redis0，测试xmarching_test/Redis15、Meili test_content_前缀。所有DB/Redis/Meili写验收由root串行。
- 已交付：P0 DTO迁移、账号/me/协议/注销、Site、文件、会员、内容/翻译、营销/关于/专家/客服、赛事、商品/库存/搜索、汇率、配置/字典、后台用户/统计/导出、通知模板、home/sitemap。
- 用户50c1d25原生120+Linux120及70单元通过；通知046e843受影响38原生+38Linux及72单元通过。聚合cd187b9新增3真实集成及72单元/类型/lint/OpenAPI273通过，最后types/lint会话99083退出0。首次聚合测试假定JSON键顺序错误已修正为集合断言。

## 当前：维护告警待提交

- HEAD2cfda0a Dashboard已部署，7迁移应用、健康4ok。Dashboard28受影响e2e+72unit/type/lint/OpenAPI274通过。
- 未提交maintenance.ts/Jobs失败统计、Notifications严格告警事务outbox/alertOnce、Verification和FX共用去重、AppModule、jobs.spec和maintenance-e2e。43真实e2e最终全通过（13905退出0）、类型/lint/export最终链42169退出0，72unit通过（87567）。独立只读复核三项问题已闭合。
- 演示seed资产和demo-assets.ts已开始但未校验，必须排除在维护提交之外；仅后续demo模块提交。
- 下一步明确路径提交维护→不可变构建更新→演示seed+验证→全P1验收。
- 设计PDF已找到并按PDF技能渲染阅读五页：/Users/zj/Library/Containers/com.tencent.xinWeChat/Data/Documents/xwechat_files/wxid_4o1u6ibnjhtn12_ee32/temp/drag/网站页面展示图.pdf。渲染server/.local/tmp/pdfs/design-1…5.png，源无文本层。顺序关于/名人堂/首页/商品/赛季。
- server/prisma/seed/assets已有28张开发资产（来源裁图、代码灰色合作方占位和中性头像），联系表已目视通过；assets/README写来源和仅开发用途。demo-assets.ts还未format/类型检查；下一步编写demo.ts和接入seed/index.ts。
- 设计人员/商品/须知信息在本轮图像和源PDF；如压缩后需要再看png。不要猜来源未给出的细节；专家城市/文章正文/库存等注明测试填充即可。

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
