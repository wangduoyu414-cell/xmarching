# P1 后端逐模块进度

## 2026-11-01：接口契约基础（完成）

- P0 的 27 个操作保留原路径与返回行为，业务响应统一改为 `@ApiProperty` DTO；`src/common/openapi.ts` 仅负责通用包装、错误及认证元数据。
- 真实集成测试对 API 返回执行 OpenAPI 校验，覆盖登录分支、管理员/角色分页、空值、审计和错误返回；204 必须无正文。额外字段、缺失字段、错误类型都会导致测试失败。Swagger HTML 单独测试。
- 验证：`pnpm exec tsc --noEmit`、`pnpm lint`、35 项 `pnpm test`、12 项 `pnpm test:e2e`、`pnpm openapi:export` 通过。测试使用真实 MySQL/Redis/Meilisearch/MinIO/Mailpit。
- 前端：请从本次 `contracts/openapi.json` 重新生成类型。组件 schema 名称变为 DTO 类名；HTTP 返回结构未改变。`/site` 仍是 P0 字段集合，全量 SiteConfig 将随 P1 业务模块补齐。
- 运行：目前本地 3000 容器仍为 P0 镜像；新业务模块完成后会重建并核对健康状态。
- 范围说明：此条仅标记接口契约基础完成，P1 账号、文件、会员、内容等业务验收尚未完成。

## 2026-11-01：用户账号（完成）

- 新增 `/auth/codes`、`/auth/login`、`/auth/register`、`/auth/password/reset`；`/me` GET/PATCH、密码修改、旧联系方式验证、手机/邮箱换绑、验证未验证联系方式、协议待同意/接受、注销状态/申请/取消。`/me/membership` 随会员模块提供。
- 验证码绑定渠道与用途，五次错误即失效、成功一次性消费；目标/IP/设备/全站限频，按业务日重置日额度，带 Retry-After，短信达到阈值通知管理员。密码登录只接受已验证联系方式，含验证码门槛和锁定。
- 注册支持验证码或 registerTicket，检查当前协议版本及未成年人监护声明；联系方式验证与清理其他未验证副本在同一事务内。换绑/找回密码撤销全部会话；改密码保留当前会话。所有普通账号写入在行锁内再次验证 ACTIVE 和会话有效性。
- 注销冷静期只允许规格内的有限操作；每小时处理到期请求，重查订单/报名阻断，清空个人资料，撤销会员、删除会话等；协议记录保留。完成通知在匿名化事务内持久化为加密待投递记录，通知处理器每分钟补入队列，成功或最终失败清除密文。
- 基础种子补齐 8 个单页（协议版本 1 明确标注“待法务审核”）和中英文通知模板；不覆盖已编辑内容。通知按用户语言回落，只使用已验证联系方式，验证码例外。
- 增量迁移：translation_tasks.entityId 扩为 VARCHAR(64)；邮箱字段改为精确排序，避免重音邮箱误匹配；notification_deliveries 增加内部 payloadCipher，用于可恢复投递。原始迁移未改。
- 验证：`pnpm exec tsc --noEmit`、`pnpm lint`、36 项 `pnpm test`、32 项 `pnpm test:e2e`、`pnpm openapi:export` 通过；43 个操作。真实 MySQL/Redis/MinIO/Meilisearch/Mailpit 验证覆盖 A1-1 至 A1-12 的账号行为、协议重新同意基础、验证码并发消费、重音邮箱隔离、换绑事务中状态变化、refresh/改密码并发、注销通知回滚和会员匿名化。A1-13 的实际会员接口联测将在会员模块完成。
- 独立建议复核：发现的邮箱排序、注销并发写入、换绑证明渠道和通知丢失四项均已修复并复核；额外用 READ COMMITTED + 行锁避免旧一致性快照。复核为本地建议审查，非生产发布门禁。
- 前端注意：写请求带 X-Requested-With: xmarching-web 与允许的 Origin；本地 captchaTicket 为 dev-pass，固定验证码由本地 DEV_FIXED_VERIFY_CODE 控制，不在响应返回。登录可能返回 needRegister 分支；手机号/邮箱换绑成功返回 Me 后必须跳回登录。CODE_SEND_TOO_FREQUENT 看 Retry-After；密码登录可能返回 CAPTCHA_REQUIRED；注册 201，其余状态见 OpenAPI。
- 限制：生产供应商仍按批准方案使用接口/MOCK 开发；法务占位文本不能作为正式上线协议。全量 SiteConfig、文件、会员及其他 P1 模块继续开发。
- 运行验证：Docker 构建成功；开发容器已更新，3000 端口健康检查四项依赖全部 ok，在线 OpenAPI 已包含 43 个操作。32 项集成测试在 Linux 容器内再次全部通过。首次容器测试暴露了测试在 worker 启动后清空 Redis 的初始化竞态，已改为先准备隔离测试库/缓存再启动 worker，复测无队列键丢失错误。当前容器的两份 e2e 文件已同步这一测试顺序修正；运行代码与构建镜像一致。

## 2026-11-01：完整 SiteConfig 与国家/地区（完成）

- `/site` 补齐 03 文档全部字段：Logo、favicon、联系方式、启用社交链接/二维码、备案、SEO、当前已发布赛季、协议语言、公开认证策略及三组协议版本。站点/币种/赛季/协议等名称按 lang 与回落链返回，未公开密码策略之外的内部配置。
- 新增 `/countries?lang=`，仅返回启用项，按 sort 再按本地化名称排序；TW/HK/MO 名称遵循已确认规则。
- 新版站点缓存使用新的结构版本，避免容器更新后继续返回 P0 缓存。OpenAPI 组件名更新为 SiteConfigDto，前端应重新生成类型。当前共 44 个操作。
- 验证：类型检查、lint、36 项单元测试、33 项真实集成测试和 OpenAPI 导出全部通过；测试校验完整字段集、协议版本及中英文/繁体国家名称。开发容器正在按本模块提交更新。
- 范围：本条仅涵盖 SiteConfig 与国家列表；首页聚合、客服、汇率、内容与文件等继续按后续模块实现。
