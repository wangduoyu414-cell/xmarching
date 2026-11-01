# 后端执行检查点

- 目标：完成05§1.2全部P1后端及§2.2 A1-1…40验收，写backend-P1.md后停下等确认。仍在最终验收，不提前宣布P1完成。
- 范围：只写server/、后端deploy/、docs/handoff/、contracts/；保留Claude改动，不写apps/packages/其他docs，不push、不提交.env。每模块明确路径add和commit --only。本地Docker已授权，无待用户批准。
- HEAD e9cc81d维护/告警；2cfda0a仪表盘；cd187b9聚合；046e843模板。其他模块与全部检查历史见backend-P1-progress.md。
- 开发API3000已运行e9cc81d，7迁移应用，健康4ok；前端3001/3002来源保持。测试用xmarching_test/Redis15/Meili test_content_，root串行执行服务写验收。
- 全部P1功能已实现，演示seed待最终提交。演示包含4赛事、8文章、3基地、8领导、9专家、6商品/12SKU、7合作方、2轮播、3用户与2会员；依据设计PDF裁图，明确开发占位。SEED_DEMO=true且显式development/test才允许，重复执行保留编辑。
- 演示文件最新补强：测试对象放demo/test/v1，开发放demo/v1，防止共享MinIO下测试清理删除开发素材。原生2项demo集成曾通过，隔离修改后需重跑；74单元已通过，类型/lint/export已通过一轮。
- 当前完整原生e2e会话89558，日志server/.local/p1-final-native-e2e-1.log；预期137项，未收最终退出。类型第2轮8933、lint第2轮47926。不要同时跑另一套服务写测试。原生套件运行期间只新增存储隔离与测试编号；最后需demo受影响复验和不可变提交Linux全套。
- A1-29补zh-CN中国台湾/香港/澳门断言；A1-37补实际MinIO过期300秒签名403（回溯签名时间，无需等5分钟）；补A1-9/29/38/39/40测试名编号。
- 下一步：收全部测试结果→demo复验/最终类型lint→明确路径提交demo及验收补强→git archive该提交构建并更新3000→Linux137全套→开发库演示seed及实际API/图片/搜索核验→最终交接单与进度→文档提交，停下等确认。
- 最终交接需40项验收映射、DTO274操作、7迁移及增量差异（Article.seasonId、PageVersion.translationMeta、审计resourceId64、priceOverrides JSON）；event_results.divisionCode留P3。MOCK供应商、法务占位、品牌素材不等于生产验收。
- 没有新子代理；现有auth_security_review已完成维护只读复核，三项发现修复闭合。最后维护真实43项通过，实际全套验证由root执行。

## 命令

- pnpm --dir server exec tsc --noEmit；pnpm --dir server lint；pnpm --dir server test；pnpm --dir server test:e2e；pnpm --dir server openapi:export。
- Docker路径/Applications/Docker.app/Contents/Resources/bin；compose --env-file server/.env -f deploy/docker-compose.yml。构建用git archive COMMIT:server，不用工作区以免混入并行修改。
- Linux测试：容器DATABASE_URL数据库改xmarching_test、REDIS_URL路径15、STORAGE_PUBLIC_ENDPOINT=STORAGE_ENDPOINT，再require('./scripts/e2e.cjs')。
- 运行演示：容器exec环境NODE_ENV=development、SEED_DEMO=true，pnpm db:seed。随后核验队列搜索重建及本地API。

## 最新进展

- 原生完整137项退出0；隔离修改后demo2项退出0；最终74单元、类型/lint均退出0。日志p1-final-native-e2e-1、demo-e2e-2、unit、types-3、lint-3。将提交演示模块后运行Linux全套。
