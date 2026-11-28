# WP1.1 身份、范围角色与配置验收

更新：2026-11-28。属于 next-steps §4 的步骤 2；这里只说明身份模块，不代表全量 10 号计划完成。

## 代码完成

- 用户多身份、唯一主身份、切换、撤销、当前范围角色、发布身份快照和底栏读取已接通。用户行锁串行化主身份变化，写入带幂等键、版本检查和行为事件。
- 后台范围树（平台 → 地区 → 学校 → 乐团）、空位、负责人候选、指派、撤销、任期、地区层级、11 种底栏、赛季阶段和 19 个功能开关已接通。配置写入持锁、检查版本，并在同一事务写审计；角色变更写站内通知。新开关全部默认关。
- 角色撤销后不能通过改说明复活；重复当前/未来任期拒绝；到期和撤销立即从权限查询及审核负责人选择中排除。审核负责人按学校 → 所属地区及上级地区 → 平台兜底，停用用户不作为负责人。
- 增量迁移 `20261128000000_ecosystem_foundation` 和默认配置迁移 `20261128010000_identity_defaults` 已应用本地开发库及独立测试库。前者同时预建下一步策略、运营、指标，以及后续学校/监护人/队员的桥接表；这些表的存在不代表业务模块已完成。
- 后台页面：`/ecosystem/identity`、`/ecosystem/settings`。新增权限已纳入角色编辑及工作台导览。演示学校、草稿乐团、老师兼家长、学员、区域负责人和学校/乐团空位仅在显式 development/test + SEED_DEMO 下生成，不覆盖人工调整。
- OpenAPI、api-types、路由实现清单同步；其余草案仍明确 501。修正行为事件 DTO 与旧文章活动 DTO 同名导致的 schema 覆盖；新增 Team 内部关系列不进入既有后台响应。

## 本地流程完成及证据

执行目录均以仓库根为基准；详细日志位于忽略提交的 `server/.local/full-plan/`。

| 命令/场景 | 实际结果 | 证据 |
| --- | --- | --- |
| server：`pnpm test --runTestsByPath test/ecosystem-identity.spec.ts test/plan-contract.spec.ts` | 2 组、8 项通过；含职责范围、五格导航、到期边界、草案完整性、旧文章 schema 回归 | identity-unit-final.log |
| server：`pnpm test:e2e --runTestsByPath test/ecosystem-identity-e2e.spec.ts`；此前与 `test/plan-contract-e2e.spec.ts` 的联合检查 | 最后身份组 6 项通过；草案组 3 项通过。真实 HTTP/MySQL/Redis/会话，覆盖身份并发、幂等、越权、撤销/未来任期、空位兜底、审计通知、地区循环、阶段重叠、旧乐团响应及剩余草案路由 | identity-http-compat-final.log、identity-http-final.log |
| server：`pnpm exec tsc --noEmit`、本次文件 ESLint/Prettier、`pnpm openapi:export` | 通过 | identity-types-final.log、identity-lint-final.log、identity-format-final.log、identity-openapi-final.log |
| 根目录：`pnpm --filter @xmarching/admin typecheck`、`test`、`build` | 类型检查通过；4 文件 17 项测试通过；生产构建通过，有既存大分块提示 | identity-admin-types-final.log、identity-admin-tests-final.log、identity-admin-build-final.log |
| 演示数据连续执行两次 | 1 学校、1 草稿乐团、3 角色、3 身份；第二次行摘要完全相同；启用功能数 0 | identity-seed.log |
| CUA 浏览器：登录临时本地管理员，新增空位 → 编辑 → 撤销 | 成功；页面显示已撤销；19 开关均关闭；11 底栏配置可读；375px 页面及弹窗无整页横向溢出 | identity-browser-evidence.json、该轮 CUA 截图/记录 |
| frontend-taste 静态检查新增目录 | 3 文件、0 错误、0 警告 | identity-ui-style.log |

浏览器临时账号、会话和测试空位已清理，临时视口已恢复，测试页已关闭。角色撤销不可编辑的最后修正晚于浏览器交互检查，已由 HTTP 回归和后台类型/构建覆盖。

## 外部平台实测及未完成边界

- 本模块不使用外部供应商；站内通知为本地真实数据库记录，没有发送短信、邮件或微信。
- 未做学堂页面联调；由 Claude 接入。学校申请产生待办并自动上移的完整流程依赖 WP1.3 与 WP1.12，目前只验证负责人选择逻辑，不记作完整学校审核验收。
- 北京仍运行旧候选；首次更新正在单独准备。这里的本地结果不等于北京实测或正式上线。
- 独立只读 Review 找到“普通 PATCH 复活撤销角色”和“未来任期重复”两项问题，均已修正并加入真实 HTTP 回归；复核按最终文件哈希记录，不视为发布 gate。

最后补验曾发现测试及新演示乐团把 socials 设为对象，旧契约要求数组；修正为数组后 6 项身份 HTTP 全部通过。只修复本次演示记录的原始空对象，二次种子仍保持摘要不变。失败日志保留为 identity-http-invalid-socials-fixture.log。
