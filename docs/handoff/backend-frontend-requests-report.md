# 前端联调补充

## FR-17、18、22（2026-11-28）

代码完成、本地流程完成；北京未部署，视频仅 MOCK，外部平台未实测。

- **FR-17**：`GET /me/team-members?lang=` 使用 `MyTeamMemberDto`，新增 `team: { id, slug, name }`；乐团已删除时为 null，成员历史仍保留。
- **FR-18**：`LearnLessonDto` 新增 `course: { slug, title }`、本地化 summary 和 tips/mistakes 字符串数组；未获课程访问权限时要领和错误数组为空。课程工坊“课时配置与要领”可编辑这三项，逗号保留在条目内。迁移 34 给旧课时回填空数组；演示种子补充示例。
- **FR-22**：人物、节目、机构公开 GET 改用 `*PublicDto`；文字按 lang 解析，含 locale/isFallback，图片为 avatar/cover/logo `ImageDto | null`。机构只返回两档 claimStatus 和 foundingPartner 布尔值，不公开结算、会员、合作条款或内部关联。后台 DTO 保留。
- 节目详情一次返回 team、season、credits（subject 含类型/id/slug/name）、music、works（含签名播放）、results；人物详情 items 含角色、对象 slug、年份和已有有效的署名核验码。无已发核验码的履历不伪造核验。草稿赛季、隐藏作品/成绩、未成年与未公开人物均过滤，公开响应 no-store。
- 路由数量不变；OpenAPI 790 路径、1031 操作、1452 schema，类型已重新生成。前端请使用新公开 DTO；`/people/{id}` 也接受 slug，节目暂以 id 作稳定路径。

证据在 `server/.local/full-plan/`：`test:e2e --runTestsByPath test/ecosystem-graph-e2e.spec.ts test/curriculum-e2e.spec.ts test/disclosures-e2e.spec.ts` 13 通过（frontend-views-e2e.log）；补齐实际视频/成绩/核验及草稿赛季用例后，档案 6 项再次通过（frontend-views-graph-final.log）。契约 6 通过；编译、变更 lint、api-types typecheck、admin build/样式通过（frontend-views-* 日志）。后台实际保存并重新读取简介、完整要领和错误，0 控制台错误；临时账号已删除、开关仍全关（frontend-views-browser.txt、frontend-views-ui-cleanup.log）。独立静态复核指出草稿赛季遗漏，已修正并通过上述回归；不等于发布门禁。

FR-19 随作业模块；FR-20 随官网/学堂联合部署；FR-21 将提供显式的本机演示入口，默认种子和北京仍保持关闭。FR-23–25 后续按所属模块处理。

## FR-13–16

2026-11-28。代码完成、本地流程完成；北京未修改，外部平台不涉及。

- FR-13：津宝新建种子为协办，主办方填津宝音乐嘉年华组委会；只修复原演示图片且仍为默认空主办方的旧演示记录。北京记录由运营后台修改。
- FR-14：8 个虚构区域理事标明“演示”，覆盖浙江、江苏、广东、四川、山东，保留稳定 ID。旧演示仅在 version=0 且原姓名/国籍/职务未改时转换；人工编辑不覆盖。
- FR-15：新增 `demo-online-training`，在线开放、逐人登记、每单 5 人、50 名额、首次生成起 14 天报名截止；入门 MOCK 课程见课程交付。重跑不移动截止日。
- FR-16：9 个报名请求字段和额外发现的 2 个年鉴请求字段明确为可空 string；OpenAPI/api-types 已同步，前端可移除对应对象类型断言。契约测试遍历全部请求 schema，禁止无定义的裸 object。

证据在 `server/.local/full-plan/`：`pnpm --dir server test --runTestsByPath test/plan-contract.spec.ts` 6 通过（frontend-requests-contract-final.log）；demo 边界 2 通过；`pnpm --dir server test:e2e --runTestsByPath test/demo-e2e.spec.ts -t 'seeds source-based'` 1 通过、2 个无关用例排除（frontend-requests-demo-e2e-final.log），含公开接口、种子重跑和人工省份保留。构建/导出、ESLint/Prettier、api-types 生成/typecheck 通过；开发库 seed 已执行（frontend-requests-dev-seed.log）。

第一次端到端遇到旧测试将所有演示用户总数固定为 3；改为核对该用例的 3 个明确账号及 3 个队伍，保留原断言目标并兼容新增模块演示。既有前端重验证任务在测试环境失败，未计为页面联调。
