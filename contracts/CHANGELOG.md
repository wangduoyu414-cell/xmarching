# 接口与数据规格变更记录

规则见协作文档 §4.3：任何字段变更先记在这里，再改 docs/03 和实现。最新的写在最上面。

## 2026-11-01 机器翻译、术语表与翻译元数据

- 新增翻译发起/任务查询/校对/工作清单及术语表 CRUD 共 9 个操作，当前共 105 个；返回仍由 DTO 生成。
- 01 §3.6 要求可翻译内容记录持久化 translationMeta，但 02 明细与 P0 schema 的 article_categories、expert_specialties、currencies、countries 漏列此字段。P1 增量增加 nullable JSON translation_meta，用于机器/人工校对与过期状态；不加 version、不改变自然主键。表数仍为 61。
- translationMeta[locale] 保留 source/reviewed/outdated/updatedAt 四个聚合字段，并增加可选 fields 字典，按具体字段路径保存相同四项元数据。混合人工和机器内容时，补译摘要不能撤销标题的人工保护，局部刷新也不能清除其他字段的过期状态。
- 对应后台 DTO 将返回 translationMeta/translationStatus；缺少作者字段的字典表仍不新增作者字段。原始规格由 Claude 维护，本记录用于同步实现补齐。

## 2026-11-01 文章、单页与预览

- 新增 27 个操作，共 96 个。所有返回由领域 DTO 生成，包括公开内容与后台全字段、分页、版本记录和预览。
- 预览暂支持 article/page，其他资源随模块扩展；未发布草稿 publishedAt 可为 null，公开文章/PageView 的发布时间仍必填。
- 修复 page/pageSize/deleted 查询参数的空 Object 类型；前端可以移除相应临时生成补丁。币种种子补齐全部 14 种语言名称，保留人工值。
- LText 键允许已停用但存在的语言，按 01 §3.5 执行；富文本清洗和内容发布/回收站/预览按现有规格实现。

## 2026-11-01 会员模块

- 按规格增加 17 个会员/等级操作，当前共 69 个操作；新增 xlsx 二进制成功响应及 DTO。后台审核支持可选 Idempotency-Key。
- 4–5 位短证件脱敏时缩短末尾保留位数，至少隐藏一位原始字符，避免“前 2 后 3”重叠暴露全部内容。常规护照及身份证脱敏不变。
- 内部幂等 requestHash 使用带用途前缀的 HMAC-SHA256，避免含短证件的请求被离线枚举；不改变 HTTP 契约。加密密钥版本限正整数，与已有数据库字段一致。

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

## 2026-11-01 内容阶段 3

- 新增轮播、合作方、统计、基地、领导、专家、专业分类和客服后台，以及对应公开展示/专家地图/关于聚合，69 个操作，累计 174 个。
- 预览 type 扩展 base、expert；base 签发权限为 about:read，expert 为 expert:read。
- Banner 输入 imagePc/imageMobile 为语言到 fileId 的映射，后台输出展开 FileRef；省略语言使用默认图，空 fileId 拒绝。基地 gallery 输入 ID 数组，后台输出 FileRef 数组，公开输出 Image 数组。
- 专业分类使用自然键 code，无 version/软删除；被专家引用时不能删除或改 code，含回收站专家。专家 specialties 和筛选 specialty 使用大写规范代码。
- 写入对象各字段、可空性、返回包装由 DTO 生成；真实集成测试逐响应校验 OpenAPI。分页、布尔及版本仍沿用既有公共契约。

## 2026-11-01 赛季与赛事主流程

- 新增 32 个操作，累计 206 个；赛季/赛事后台、日程/媒体子资源及对应公开展示，预览扩展 event。
- events.priceOverrides 和 product_skus.priceOverrides 按既有 Price 规格增量改为 JSON 币种金额表；非零旧整数会阻止迁移，需要明确原币种后再处理。
- 日程/媒体后台列表为数组，子表没有 version；写入后父赛事 version 递增。媒体 fileId 输入 ID、后台展开 FileRef。事件发布要求赛季已发布。
- year/quarter 查询依据赛事当地时区；归档赛事仍有详情，不进入列表。首次赛季自动设为当前；切换当前会更新相关赛季 version。
- relatedArticles 的同赛季关联仍待负责人答复：02 的文章模型没有关联字段，当前响应为空占位，不代表该项完成。详见 docs/handoff/backend-questions.md；后续决议将补充契约和验收。
