# 打卡、印章与请假（WP1.10）

2026-11-28。**代码完成；本地流程完成；外部平台未实测。** 学堂页面待 Claude 接入，北京未部署。

- 新增打卡、印章定义/奖励和请假四表，迁移累计 33 项；公开/教师/后台接口及 `/learning/attendance` 齐备。按北京时间、成员有效期统计；已批准请假扣除应出勤，实际打卡优先。
- 同人同日同范围打卡去重，印章按不同练习日期只授予一次。普通成员只看自己的明细；未成年默认圆点，公开榜仅乐团汇总。请假原因限本人和有权老师/后台读取，通知不带原因，注销清理私有记录。
- 课程进度以服务端时长验证，不使用客户端时长或历史完成标记；失效乐团不阻断正常课程学习。修复手工解锁对成员状态的旧判断。CAMP/challenge 和 LIVE 打卡分别随学习营、直播模块接通。
- `learning.attendance` 默认 80% 完成、7 天补卡、工作日训练，可按平台/乐团配置；新增 `leave_result` 通知。新功能仍默认关闭。演示 seed 复用已有成员、不覆盖人工修改。
- 实现 11 项草案并补充 7 项操作：计划 586 操作（324 实现、22 沿用、240 草案）；OpenAPI 790 路径、1031 操作、1431 schema，api-types 同步。请假列表含授权范围内的乐团和申请人名称。

## 必要验证

证据目录：`server/.local/full-plan/`。

| 命令/检查 | 结果与证据 |
|---|---|
| `pnpm --dir server test:e2e --runTestsByPath test/checkins-e2e.spec.ts` | 4 通过：幂等、补卡/范围配置、请假/运营台、隐私/注销；checkins-e2e-close.log |
| `pnpm --dir server test:e2e --runTestsByPath test/curriculum-e2e.spec.ts` | 4 通过：阈值、失效范围、客户端时长拒绝、旧课程回归；checkins-proof-regression.log |
| `pnpm --dir server test --runTestsByPath test/checkins.spec.ts test/ecosystem-policies.spec.ts test/plan-contract.spec.ts`（分别执行） | 1 规则、5 策略、6 契约通过；checkins-unit.log、checkins-policy-unit-final.log、checkins-contract-close.log |
| server 编译、变更 lint、admin build、api-types 生成/typecheck、后台样式 | 通过；checkins-contract-export-final.log、checkins-lint-close.log、checkins-admin-close.log、checkins-types-close.log、checkins-style-close.log |
| 后台与演示 | 乐团选择/汇总、请假名单与表单、印章保存；浏览器 0 错误，数据库确认 stamp.update 审计；seed 重跑不改人工值、无重复成员；临时账号已删除，开关仍全关。checkins-browser.txt、checkins-ui-state.log、checkins-seed-reconcile.log、checkins-ui-cleanup.log |

单独筛选请假测试漏掉同文件前置打卡而失败，改为执行完整模块后通过；早期夹具、目录和目录计数错误的日志保留。既有前端 revalidate 服务未运行，不计前端联调。独立定向静态复核已确认课程时长与失效范围两处修复，不是发布验收。

接入：`POST /check-ins`，`GET /me/check-ins`、`/check-in-walls`、`/me/stamps`；请假用 `/leave-requests`、`/me/leave-requests`（老师传 scopeId）、`/leave-requests/{id}/review`；周统计 `/teams/{id}/attendance`，公开集体榜 `/learning/team-rankings`。
