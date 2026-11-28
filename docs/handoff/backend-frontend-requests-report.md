# 前端联调补充 FR-13–16

2026-11-28。代码完成、本地流程完成；北京未修改，外部平台不涉及。

- FR-13：津宝新建种子为协办，主办方填津宝音乐嘉年华组委会；只修复原演示图片且仍为默认空主办方的旧演示记录。北京记录由运营后台修改。
- FR-14：8 个虚构区域理事标明“演示”，覆盖浙江、江苏、广东、四川、山东，保留稳定 ID。旧演示仅在 version=0 且原姓名/国籍/职务未改时转换；人工编辑不覆盖。
- FR-15：新增 `demo-online-training`，在线开放、逐人登记、每单 5 人、50 名额、首次生成起 14 天报名截止；入门 MOCK 课程见课程交付。重跑不移动截止日。
- FR-16：9 个报名请求字段和额外发现的 2 个年鉴请求字段明确为可空 string；OpenAPI/api-types 已同步，前端可移除对应对象类型断言。契约测试遍历全部请求 schema，禁止无定义的裸 object。

证据在 `server/.local/full-plan/`：`pnpm --dir server test --runTestsByPath test/plan-contract.spec.ts` 6 通过（frontend-requests-contract-final.log）；demo 边界 2 通过；`pnpm --dir server test:e2e --runTestsByPath test/demo-e2e.spec.ts -t 'seeds source-based'` 1 通过、2 个无关用例排除（frontend-requests-demo-e2e-final.log），含公开接口、种子重跑和人工省份保留。构建/导出、ESLint/Prettier、api-types 生成/typecheck 通过；开发库 seed 已执行（frontend-requests-dev-seed.log）。

第一次端到端遇到旧测试将所有演示用户总数固定为 3；改为核对该用例的 3 个明确账号及 3 个队伍，保留原断言目标并兼容新增模块演示。既有前端重验证任务在测试环境失败，未计为页面联调。
