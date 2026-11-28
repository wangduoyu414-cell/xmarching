# WP1.15：行为事件与每日指标

2026-11-28。本批对应 next-steps §4 步骤 2；搜索扩展在步骤 4，其他领域的事件生产者随所属模块接入。

## 交付状态

- **代码完成（本批）**：受限公开事件接口、注册/播放/完成事件、成员行为归属快照、乐团档案更新事实、每日指标、后台查询/重算和页面、迁移、演示数据及生成契约。`analytics` 默认关闭。
- **本地流程完成**：真实 HTTP/MySQL/Redis、并发撤销边界、后台浏览器操作与窄屏验证通过。开发库和专用测试库已应用 `20261128040000_activity_metrics`。本批提交前未更新北京；北京状态另记发布报告。
- **外部平台实测**：本批无新增外部平台。点播签名使用既有 MOCK；不代表真实点播加密验收。尚未实现的图谱、社区、打卡、对接等不能仅凭事件目录算作完成。WP1.15 的搜索和后续事件接入仍未收口。

## 行为与口径

- 浏览器需登录，必须指定真实目标，只能报 `lesson_started`、`digest_opened`、`notification_clicked`。通知只认本人记录，摘要另验通知类别；课程开始必须有当前获准的播放会话。拒绝匿名 ID、用户 ID、任意文本/隐私字段及业务结果伪造；context 仅 surface/entry 枚举。每账号每分钟 60 次，使用 UUID v4 幂等请求头。
- 注册在成功事务中写 signup；播放发放与完成在用户锁内重新检查账号、会话、课程和会员权限。Redis 播放状态绑定课节，旧纯字符串状态需重新播放，不允许拿另一个课节的令牌写进度。完成须有服务端视频时长，重复完成不重复计数；前端报时长仍可沿用原进度展示，但不据此补造统计事实。
- 成员归属在业务发生时记录，要求 CONFIRMED、未毕业、创建时间和起止年份有效；回放相同事件不追加后来入团的归属。注销事务删除该账号的行为事件并级联删除归属关联，既有聚合快照保留。
- 北极星只计未删除的公开乐团，同时满足本赛季有节目/成员/装备/署名/动态更新事实，以及最近 30 天成员的服务端学习/社区/对接行为。通用 updatedAt、客户端点击或待确认/过期成员都不能凑数。档案变更写入点随步骤 3–4 的业务实现接通，历史不可证明的变更不伪造回填。
- 每日北京时间 00:15 计算前一天，46 个 PLATFORM 指标：7 项北极星/学习、11 类身份各 3 项周活跃、6 项账号赛季同期群。注册赛季同期群不是乐团续办率；身份可含自声明身份，不等于认证人数。后续分范围和治理指标属于 WP3.11。
- 优先按 SeasonPhase；没有配置才使用上年 12 月至当年 12 月的默认赛季。已有配置却处于赛季边界外，返回 422/SEASON_CALENDAR_GAP；不能静默把休赛期算入旧赛季。按配置结束时刻截断计算，人工重算会把同一天同批指标重新归入修正后的赛季并审计，不保留重复旧赛季快照。
- 查询支持 year/from/to，纯日期按北京日理解，最多 366 个日期。没有快照时 available=false、metrics/series 为空且无 computedAt，避免假零。关闭开关仍可读已有快照；重算需开启且具备当前运营写权限。历史重算依赖仍保留的业务事实及当前账号/身份有效状态，不声称还原已删除或撤销前的完整身份历史。

## 验证证据

日志均在 `server/.local/full-plan/`。

| 命令或流程 | 结果 | 日志 |
|---|---|---|
| server `pnpm test:e2e --runTestsByPath test/ecosystem-analytics-e2e.spec.ts` | 8/8，通过真实数据库验证 AND、重复归属、权限、令牌串课、会员撤销交错、赛季空档与快照重归属 | analytics-http-ready.log |
| server `pnpm test:e2e --runTestsByPath test/learning-season-e2e.spec.ts test/auth-e2e.spec.ts test/plan-contract-e2e.spec.ts` | 29/29；注册事件/注销删除、原课程流程及所有剩余 501 草案契约回归通过 | analytics-regressions-ready.log |
| server `pnpm test --runTestsByPath test/ecosystem-analytics.spec.ts test/plan-contract.spec.ts` | 11/11 | analytics-unit-ready.log |
| server `pnpm openapi:export`；api-types generate/typecheck/test | 导出与生成成功，类型检查通过，5/5 | analytics-openapi-final.log、analytics-api-types-final.log、analytics-types-ready.log、analytics-types-tests.log |
| admin build/test；修改文件 ESLint；frontend-taste 检查 | 构建通过，17/17；lint 无错误，样式检查无错误/警告 | analytics-admin-build-ready.log、analytics-admin-tests.log、analytics-lint-ready.log、analytics-style-ready.log |
| 本地演示种子连续导入两次及主身份/注销不变量 | 2 用户、3 身份、2 乐团、2 成员、2 更新事实、2 行为、2 归属；19 个开关均关闭，数据摘要两次相同 | analytics-seed.log |
| 真实浏览器 localhost:3002 | 空快照→重算 46 项→北极星 1/档案更新 2/成员活跃 1→身份周活跃与同期群→赛季筛选；375px 页面宽度=内容宽度=375，北京计算时间正确 | 本会话 CUA 记录 |

独立只读咨询审查发现并修复了课程授权交错、种子主身份及注销交错、客户端默认赛季和已配置赛季空档；最终源码未见新增阻断。其最后读取的旧测试日志仍有夹具长度错误，随后 `analytics-http-ready.log` 已实际执行并通过新增交错断言；咨询结论不代替该测试，也不作为发布门禁。

首次测试夹具漏协议同意、发布时间，后续修正了 Page.currentVersion 非空类型与会员等级 code 长度；保留 analytics-http-first/fixed/regression/races 原失败日志，没有放宽生产校验。浏览器首次发现日期框横向溢出，已改为响应式列；临时账号已删除、原开关和原快照已恢复，见 analytics-browser-cleanup.log。

## 保留事项

- 开发浏览器记录到 1 条 rc-util `There may be circular references` 开发告警；未观察到页面异常或数据错误。管理后台仍有既有大包构建提示，工程告警和包拆分在 WP4.2 继续处理，不能宣称控制台零告警。
- 演示事实固定在 2026-11-26，只在显式 development/test + SEED_DEMO=true 导入。不会修改开关，不覆盖已编辑字段或已有主身份，不复活已停用/注销账号；未自动生成或覆盖运营快照。
- 后续业务在成功事务内调用 activity-facts，先持有用户锁并验证真实业务授权；档案变更调用 recordTeamChange。不得由浏览器直接生成服务端业务事件，也不得用演示事件替代真实业务接通。
