# 档案核心交付

2026-11-28，WP1.5 核心与 WP2.7 机构基础。本批未部署，未修改官网、学堂或其依赖。

- **代码完成（本批范围）**：人物/节目/曲目/署名/师承/机构/成员/品类及 ShowMusic 共 9 表，迁移 `20261128060000_graph_archives`；报名、作品、成绩关联，成员邀请/申请/退出/校友状态，公开隐私过滤、后台 CRUD/发布和站内通知。ORG 范围已接入身份与策略。
- **后台完成**：人物与节目档案、合作署名、师承、乐团成员、机构档案与成员、服务品类复用现有管理组件。成绩编辑支持节目。所有新写入使用幂等键，版本变更拒绝旧表单。
- **本地流程完成**：6 项领域单元检查、25 项端到端（本批 6 + 学校/报名/成绩回归 19）、5 项契约检查；OpenAPI 导出、api-types 类型检查、服务端 TypeScript/ESLint、后台构建通过。命令与证据见下方。
- **浏览器证据**：本地后台新建及发布临时人物成功，节目署名与机构成员可查看；无控制台错误。演示种子连续执行两次不改已有记录。临时账号和探针人物已删除，开发库保留显式演示档案；新功能仍 0 项开启。
- **外部平台实测**：本批没有新增外部调用；站内通知已验，服务号未验。不把本地检查写作北京部署或 Claude 页面联通。
- **接续范围**：WP1.6 核心已另批提交 `6790e00`，详见 backend-sharing-report；历史草稿见下方。WP1.13 文件补录/合并、WP1.14 说明/种子名单和搜索扩展继续实施。WP1.5 的实体合并验收随 WP1.13 收口；机构年费与对接属于步骤 8，仍未实现。

## 必要验证

- `pnpm -C server test --runTestsByPath test/ecosystem-graph.spec.ts test/ecosystem-schools.spec.ts`：6 项通过。
- `pnpm -C server test:e2e --runTestsByPath test/ecosystem-graph-e2e.spec.ts test/ecosystem-schools-e2e.spec.ts test/registrations-e2e.spec.ts test/results-e2e.spec.ts`：25 项通过。
- `pnpm -C server test --runTestsByPath test/plan-contract.spec.ts`：5 项通过。
- `pnpm -C server openapi:export`、`pnpm -C packages/api-types generate` / `typecheck`、`pnpm -C apps/admin build`、服务端本批路径 ESLint 与 `tsc --noEmit` 通过；前端规范检查 0 错误/警告。构建保留既有大包提示。
- 日志：`server/.local/full-plan/graph-{unit,regression,contract-test,lint-final,types-checked,openapi-final,api-check,admin-build-final}.log`。初次测试夹具漏字段与错误状态预期已修正，失败记录保留；开发网关 revalidate 测试任务仍有既有失败日志，不能据此认定前端重验证已验收。

## WP0.3 历史实体草稿（2026-11-28）

- **代码完成**：`server/scripts/history-drafts.ts` 默认只预览，`--apply` 仅允许本地开发/测试库。复用既有档案表与后台草稿管理；没有新增表、迁移或 HTTP 契约。转换 Expert/Partner/Base，按报名节目标题及队伍/赛季关联 Show/Work/EventResult；保留已有发布状态和人工关联，歧义只报出，不自动合并。
- **本地流程完成**：DEV 预览及实际转换一致：10 人物、11 机构、3 节目；关联 4 作品、3 成绩，0 报名、0 警告；报告 1 组疑似重名乐团。再次 apply 的创建/关联全部为 0。证据为 `.local/full-plan/history-{preview,applied,replayed}.json`。
- **必要检查**：`pnpm test --runTestsByPath test/history-drafts.spec.ts` 1 通过；`pnpm test:e2e --runTestsByPath test/history-drafts-e2e.spec.ts` 1 通过，真实 MySQL 覆盖预览无写入、转换、幂等、保留人工编辑、歧义不关联，夹具整笔回滚。TypeScript/ESLint 通过，日志 `history-unit.log`、`history-e2e.log`、`history-types-checked.log`、`history-lint-final.log`。
- **默认与限制**：专家年龄未核实，人物保持 PRIVATE/DRAFT/isMinor=true；机构地区放入禁用的 UNASSIGNED（待核实地区），须补齐有效地区才可发布。新功能开关不变。每种来源超过 5000 行中止，不截断处理；重名为最多 200 对名称候选，并非身份判断。
- **外部平台实测**：不涉及；未在北京库执行。WP1.13 文件导入、完整度与关联合并仍待完成，未把脚本转换算作它们已交付。
