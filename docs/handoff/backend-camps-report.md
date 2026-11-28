# 学习营与挑战交付

2026-11-28，步骤 6；关联 WP1.9 / WP1.10 / WP2.11 / WP2.14。

- **代码完成**：Camp、CampEnrollment、Challenge 三表（第 37 项迁移）；后台草稿/开放/关闭、名额、期次、负责人、报名名单与结营。公开营列表/详情、我的报名、报名/退出；挑战按平台、乐团、声部或营授权读取。营负责人指派与换人同步 CAMP_HEAD，名单仅本人或管理者可见。
- **本地流程完成**：并发报名不超额，重复报名幂等；退营立即停止提交，旧负责人权限撤回。CAMP 作业、点评和提醒、营内打卡墙已接通；挑战独立打卡，出勤及印章仍按实际人数/天数去重。后台 `/learning/camps` 已实操名额编辑、名单与挑战页；负责人选择器只返回成年有效用户的昵称和 ID。演示 seed 重跑不改已编辑记录、撤销角色或取消报名；默认开关不变，本机原有六项联调开关保留。
- **验证证据**：`server/.local/full-plan/` 下 `camps-e2e-final.log` 为营与打卡共 8 项端到端通过；满员编辑兼容补充后 `camps-e2e-close.log` 再验证营内 4 项。`camps-unit.log` 2 规则 + 6 契约通过；OpenAPI 导出、类型检查、后台构建、ESLint、样式检查通过，见 `camps-export-close.log`、`camps-types-check-close.log`、`camps-admin-finish.log`、`camps-lint*.log`、`camps-style.log`。后台实操/临时账号清理见 `camps-browser.txt`、`camps-ui-cleanup.log`。
- **证据限制**：首轮一项用例误将参数错误预期为 422，改为既有契约 400 后通过；后台字段重名的编译错误已修正。测试库旧 `revalidate.web` 任务仍有重试失败日志，本模块不依赖该任务，也不把它记为验收通过。
- **外部平台实测**：无新增供应商；真实点播/微信设备沿用作业模块待办。学堂页面由 Claude 接入，北京尚未部署。`spaceId` 待社区分区模型接入，目前有值明确拒绝；频道随 IM 模块接入。云乐团挑战可组织营内录像提交，作品合成使用后续创作流程，不宣称已有自动视频合成。

接口：`GET /camps/:id`、`GET /me/camps`、`GET /camps/:id/enrollments`、`PATCH /camp-enrollments/:id`、`GET /challenges`；后台同名资源，另有 `GET /camp-heads`。原 11 项营/挑战草案已实现，新增 8 项操作。报名修改必须带 version；营 status=FULL 为容量推导状态，PATCH 回传 FULL 等价保留 OPEN。HomeworkQuery 支持 campId，与 teamId 互斥；CAMP 的 scopeId 是营 ID，无需额外 sectionCode。
