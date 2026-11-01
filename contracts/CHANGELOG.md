# 接口与数据规格变更记录

规则见协作文档 §4.3：任何字段变更先记在这里，再改 docs/03 和实现。最新的写在最上面。

## 2026-11-01 文件上传与素材库

- 按 03 文档增加 8 个文件操作，共 52 个操作；返回结构由 DTO 生成。
- 表单字段 key 内部使用 pending/ 暂存前缀，完成校验后发布至原定规范 objectKey。前端直接提交 uploadUrl/fields，不自行生成 key。此调整避免已用上传凭据再次改写公开文件；数据库字段与 FileView 契约不变。
- 本地存储初始化为暂存前缀增加一天生命周期，公共桶仅开放规定公开用途路径；现有其他生命周期规则保留。

## 2026-11-01 完整站点配置

- `/site` 返回完整 SiteConfig，名称类字段按 lang 本地化；生成 schema 名为 SiteConfigDto，替代 P0 的 SiteP0Dto。
- 新增 `/countries?lang=`（启用的国家/地区、已本地化名称、电话区号）。共 44 个操作，前端重新生成类型即可使用。

## 2026-11-01 P1 账号与通知可靠性

- 新增用户验证码、注册、登录、重置密码及 `/me` 资料、密码、联系方式、协议同意、注销接口，共 16 个操作。响应以 DTO 生成的 `openapi.json` 为准；原 P0 操作保持兼容。
- 实施已确认的 `translation_tasks.entityId` → VARCHAR(64) 增量迁移。
- `users.email`、`verified_email_key` 改为 `utf8mb4_bin`；应用仍统一小写。数据库默认排序规则会将不同重音邮箱判等，这一变更使身份匹配与实际接收验证码的地址一致。
- `notification_deliveries` 新增内部字段 `payloadCipher TEXT NULL`：事务内保存加密投递内容，支持注销清空个人信息前持久化通知，并恢复尚未入队的消息。发送成功或最终失败后清空；不在任何 API 响应中暴露。
- 原始规划由 Claude 维护；以上实现差异同步记录在 `docs/handoff/backend-P1-progress.md`，不改其余 docs。

## 2026-11-01 答复 P0 问题清单

来源：`docs/handoff/backend-questions.md`（GPT，P0）。负责人已同意按下列方式处理。

| # | 变更 | 原因 | 影响 |
|---|---|---|---|
| 1 | 02 文档 §1.15 `translation_tasks.entityId`：CHAR(26) → VARCHAR(64) | 字符串主键的表（pages）存的是 key，最长 40，CHAR(26) 放不下 | P1 增量迁移；接口不变 |
| 2 | 02 文档 §7.9 `event_results.divisionCode`：可空 → 不可空，默认 `''` | MySQL 唯一索引不把多个 NULL 视为重复，`(eventId, divisionCode, teamId)` 拦不住“不分组别”的重复成绩 | P3 增量迁移。接口输出时空字符串返回 `null`；写入时 `null` 或不传都存为 `''`；接口结构不变 |
| 3 | 03 文档 §3.3 `/admins`、`/roles`：写明创建、修改的字段和删除语义 | 两张表没有 `version`、`sort`，roles 没有软删除，§3.2 通用 CRUD 约定不完全适用 | 以 P0 已实现的为准，见 `contracts/openapi.json`；前端管理员、角色页面按此开发 |
| 4 | 01 文档 §10：除“发送验证码”外，限流数值先用固定默认值，不提供后台配置 | 原文写“均可配置”，但 §17 没有对应配置项 | 无接口变化 |
| 5 | README 新增 D15：生产环境的短信、机器翻译、汇率、视频点播服务商未定，先做接口和 MOCK | 负责人尚未选定服务商 | 生产环境缺少配置时启动失败，不得静默使用 MOCK |

以下事项确认维持 GPT 在 P0 的处理，规格不改：

- 文档省略类型的字段，按同名字段已定义的类型映射（IP VARCHAR(45)、UA VARCHAR(255)、邮箱 VARCHAR(254)、手机号 VARCHAR(20)、时间 DATETIME(3)、引用 CHAR(26)）。
- 01 文档 §20 的定时任务全部登记，各期只激活本期用到的任务。
- 开发环境 Cookie 不设 Secure，生产环境必须设置。
- 管理员权限每次请求都从数据库读取，角色修改立即生效。
