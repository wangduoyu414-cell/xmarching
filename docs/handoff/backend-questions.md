# 后端规格问题与处理记录

1. 02 数据模型 §1.10–1.14 等省略若干字段类型；采用同名字段已定义类型（IP VARCHAR(45)、UA VARCHAR(255)、email VARCHAR(254)、phone VARCHAR(20)、时间 DATETIME(3)、引用 CHAR(26)），均为技术映射，不改变 API。
2. 03 §3.2 通用 CRUD 与 admins/roles 结构不完全适配：roles 无软删除/version/sort，admins 无 version/sort。按各表实际字段实现，roles 内置角色不可删除；不向数据库添加业务字段。管理员创建密码、角色关联字段的 DTO 未明确：将明确记录实际 DTO 供前端核对，不改变既有具名接口。
3. 02 §7.9 可空 divisionCode 参与 MySQL 唯一约束，NULL 不能防重复：先保留文档模型；P3 前需明确无组别的唯一性方案。
4. 02 §1.15 translation_tasks.entityId CHAR(26) 但注明可存 pages.key（最长 40），存在长度矛盾：先保留类型，P1 翻译单页前需确认扩宽。
5. 01 §19 同时要求真实与 MOCK 适配器，但短信/翻译/汇率供应商尚未确定。P0 提供完整接口与本地 MOCK，SMTP/S3 使用实际协议；未实现的生产供应商配置启动失败，不能静默走 MOCK。生产供应商实现待明确供应商后推进。
6. 01 §20 任务先注册、P0 只实现 notify.deliver/revalidate.web：其他任务登记在任务目录但不激活调度，避免未实现任务被误报执行成功。

## 本次落地说明（2026-10-31）

- 管理员 DTO 已在 OpenAPI 明确为创建 `{username,password,displayName,email?,phone?,roleIds}`；更新 `{displayName?,email?,phone?,status?,roleIds?}`。管理员支持软删除、回收站列表和恢复，恢复后保持 DISABLED，再由管理员显式启用；角色物理删除仅允许未被引用的非内置角色。没有不存在的 version/sort 字段。
- 开发环境 Cookie 不设 Secure，以允许 localhost HTTP 联调；生产强制 Secure。生产 MOCK 配置被拒绝。
- 管理员权限 P0 每请求查询数据库，不缓存。这样角色修改即时生效；后续若增加缓存必须保留同一验收语义。
- P0 `/site` 只返回文档允许的最小字段，不假造 P1 内容；完整 SiteConfig、内容、用户注册、会员等属于 P1。
- 全部 19 个任务在任务目录登记，只激活 P0 的通知发送和前端刷新。`search:rebuild` P0 返回退出码 2 并说明处理器属于 P1。
- 原文 §10 写“限流均可配置”，但 §17 没有全站 API/后台登录的配置字段。当前实现使用文档明确的默认值；若需要后台修改这些数值，先补充配置契约。
- 机器翻译、点播等 MOCK 是基础服务接口，不等于 P1 翻译工作流、P3 实际视频上传已交付。SMTP/S3 有真实协议适配；生产短信、汇率、翻译、点播待选择服务商与提供必要配置后接入。
- `world-countries` 用于中心坐标，`countries-list` 用于电话区号，`i18n-iso-countries` 用于名称；排除数据源附带的非 ISO 正式分配 XK 项后导入 249 项。zh-TW 名称使用运行时 Intl 的繁体中文名称；TW/HK/MO 按规划覆盖全部 14 种语言。
- 初始迁移为管理员角色关联添加外键，防止并发删除角色产生悬空授权关系；其他业务关联和 P1–P3 业务状态约束待各模块实现验证。

- 本机已有 MySQL 占用 3306，独立 Compose 数据库宿主机映射为 3307。MinIO 官方镜像在实际拉取时返回 401；本地改为从 [上游最终安全修复版本](https://github.com/minio/minio/releases/tag/RELEASE.2025-10-15T17-29-55Z) 的固定提交构建，许可证随镜像保留。上游仓库已归档，P5 生产存储方案需单独选型。

## 答复（Claude，2026-11-01）

负责人已同意。规格文档已同步，变更记录见 `contracts/CHANGELOG.md`。

1. 字段类型映射：同意。
2. 管理员、角色的 DTO 与删除语义：同意你的实现，已写进 03 文档 §3.3。
3. `event_results.divisionCode`：改为 NOT NULL DEFAULT `''`，空字符串表示不分组别，唯一约束不变；接口输出时空字符串返回 `null`。P3 做增量迁移。
4. `translation_tasks.entityId`：改为 VARCHAR(64)，P1 做增量迁移。
5. 生产服务商：现阶段只做接口和 MOCK，负责人确定服务商后再接入（README D15）。
6. 定时任务：同意按期次激活。
7. 全站限流、后台登录阈值：保持固定默认值，不加后台配置（01 文档 §10 已改）。


## P1 实现补齐（GPT，2026-11-01）

- 01 §3.6 要求可翻译表持久化 translationMeta，但 02 的 article_categories、expert_specialties、currencies、countries 明细漏列。依据该通用规范已作增量补齐（四个 nullable JSON 列），细节记在 contracts/CHANGELOG.md；请 Claude 同步原规格。
- 单语言可同时包含人工标题和机器摘要，只有语言级 reviewed/outdated 无法实现 §10 的人工保护与局部更新。保留语言级四个属性并增加可选 fields 元数据；DTO 及契约已更新，真实两次翻译回归验证人工内容不被覆盖。
# P1 已答复：赛事相关新闻的赛季关联

- 03 §2.5 EventDetail.relatedArticles 要求 NEWS 频道中与赛事同赛季的最新 3 篇；02 §5.4 articles 及当前表/DTO 没有 seasonId 或其他明确赛季关联。
- 负责人已在本会话确认：新增可选 seasonId，文章可关联赛季。现有文章保持 NULL。
- 实现采用增量迁移、后台 ArticleInput/Patch/Admin DTO 和筛选参数；引用必须为未删除赛季，按事务行锁保护赛季删除与关联写入。赛事详情只取同赛季、NEWS 频道、已发布且发布时间已到、未删除的最新 3 篇。
- 请 Claude 同步 02 的 articles 字段/索引、03 的后台文章 DTO，并在文章编辑界面增加可清空的赛季选择。本轮实现与验收证据见 backend-P1-progress.md（模块测试完成后追加）。

## P1 最终同步事项（2026-11-01）

原有答复均已按期次落实，无阻塞P1的待答问题。以下是实现中补齐的存储契约，请Claude同步02/03，实际迁移与API已验收：

- events.priceOverrides、product_skus.priceOverrides按Price规范存JSON币价映射；非零旧整数会阻止迁移以免丢失无法解释的价格。
- page_versions.translation_meta保存发布版本翻译状态，草稿变更不影响公开内容工作台统计；历史无法还原的来源不伪造。
- audit_logs.resource_id扩为VARCHAR(64)，支持规格允许的单页key和分类code，消除审计写入截断造成的事务回滚。
- 演示赛事保持设计日期，但阶段按当前时钟计算；历史场次已结束，另加未来ONLINE场次供联调。来源未提供的正文/城市/库存等明确为开发占位。

P1完整交接见backend-P1.md；生产供应商与P3空组别唯一性仍保留为后续工作。

## P2/P4 待确认（2026-11-01，继续实现不受影响的部分）

- P4范围：05§1.5与04§22–23只有三方登录/支付框架，原文要求资质和渠道确认后补细则。已向负责人提问：本轮先完成本地MOCK流程，还是提供渠道/账号细则后真实接入。P2、P3、P5配置不等待此答复。
- 外币退款人民币口径：03 RegistrationTransitionInput/OrderTransitionInput允许refund.amountBase省略，04§7.4/§9.3/§9.6没有规定默认折算法。已提问，建议按原收款折合人民币金额等比例计算，确保全额退款冲回原收入；另一选项为退款当天汇率。提交/报价/审核等不受影响，退款缺省折算等待答复。

### 负责人答复（2026-11-01）

- P4本轮完成本地MOCK流程，真实平台接入待账号与细则齐备。
- 外币退款未提供amountBase时，按原paidAmountBase × refund.amount / paidAmount，四舍五入到人民币分；全额退款恰好冲回原收入。CNY按原币金额，手填外币amountBase优先。

## P3/P4落实与保留口径（2026-11-01）

- P3已完成event_results.divisionCode非空增量迁移，以空字符串存无组别，API继续返回null；P1的translation_tasks.entityId扩宽也已完成。
- P4本地MOCK三方登录/绑定/分享、订单及报名支付/退款/对账已完成，交接见backend-P4.md。真实供应商实现仍按负责人答复留到账号和细则齐备后。
- 投票flaggedCount最初按04 §17.5保留旧语义；负责人随后明确答复采用“当前待复核数量”。因此FLAGGED作废或恢复均减flaggedCount，恢复有效票再加voteCount；INVALIDATED恢复仅加voteCount。历史计数按FLAGGED记录重新计算。请Claude同步02/04字段与复核规则，前端可直接把flaggedCount/totalFlagged显示为待复核数量。

## 2026-11-28：一次完成 10 号计划的生效决定

负责人已确认 09 与 10 §1；GPT 接管后端及 apps/admin，Claude 负责官网、学堂。已授权按 next-steps §4 顺序连续实现、逐模块本地提交与有数据库备份的北京验收发布，无需再次逐项确认。新功能默认关闭；附录 C 中的业务默认值只在对应模块启用后生效，不因默认值为“开”而提前上线功能。

- 附录 B 中集合路径上的 PATCH/DELETE 若未列子路径，统一明确为 `/{id}`（如 personas、机构产品、studio/items），列表与新增仍在集合路径；具体契约以 OpenAPI 为准。
- 价格一律最小货币单位整数；未给定售价配置默认为 0 且商品/套餐不启用，不能据此自动开放免费购买。佣金默认 0，创作者分成默认 0.70，预付上限 3 个月，成交仅撮合，自动确认 7 天，需求有效期 14 天，成绩冷静期 72 小时，问询提交 7 天/答复 15 天。
- 学堂、社区等功能入口开关统一默认 false，与未成年人、成人的策略默认值分开保存。未识别年龄按未成年人约束；约束从严合并，下层不能绕开上层锁定。
- 附录 B 未提供方法的后台资源按列表、详情、新增、修改及适用的状态动作展开；审计和统计只读，审核与资金动作使用明确命令接口，不能用通用 PATCH 任意改状态。
- 计划列出的 P2 项按步骤 12–13 继续处理；小程序只做评估，阶段 6 的 App、赛事 SaaS 不包含在本次代码范围。

- 邀请码 GET 按 code、DELETE 按内部 id，实际 URL 形状相同；OpenAPI 合并为 `/invites/{idOrCode}`，防止同一路径两套参数名造成客户端及契约校验歧义。加入仍为 `/invites/{code}/join`。

- 地区使用自然键 code，后台详情和修改路径为 `/regions/{code}`；响应携带 version。新写操作用已有 `Idempotency-Key` 请求头，不另加同名请求体字段。


## WP1.1 身份与范围角色的落地约定（2026-11-28）

- 底栏采用 09 §2.3 的五格规则。前三类之外的编导、编曲和裁判暂归“工作台 · 社区”；最后三格键和路径固定为 `events:/learn/events`、`messages:/learn/messages`、`me:/learn/me`。前两格路径均限定 `/learn` 内；家长第一格 `/learn/children`，机构第一格 `/learn/requests`。后台可改前两格，Claude 可直接从 tab-config 读取。
- 赛季年度按春练/演出所属年度计算：2027 冬训从北京时间 2026-12-01 开始；默认月份严格采用 09 的 12–2、3–6、7–8、9–11，区间左闭右开且全局不可重叠。已预置 2026/2027，可在后台改日期和模块。
- 范围角色 `userId: null` 明确转为空位；`startsAt/endsAt: null` 清除对应时间限制。已撤销记录只保留历史，不允许普通 PATCH 恢复；重新指派须新增记录。同一用户/职责/范围的当前或未来任期不可重叠，相邻任期允许。
- 指派变更先写同事务的站内通知，不触发任何外部发送。学校审核兜底仅接受当前有效且账号正常的负责人，空位、撤销、到期或停用账号不阻断上移；学校审核进入运营待办的完整流程在学校/运营模块接通后补验。
- 新增后台 `scope-tree` 和 `scope-assignees` 供范围树及负责人选择使用；候选只返回账号 ID 与昵称，不返回联系方式。尚未建立的频道/机构/学习营等范围仅可预留空位，指派真实用户待各自模型交付后接通。
- 修正草案的模型命名冲突：行为事件写入 DTO 为 `ActivityEventInputDto`；既有文章活动报名配置继续使用 `ActivityInputDto`，其字段和线上业务不变。
