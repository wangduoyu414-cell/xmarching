# XMarching 部署与运维

**交付方负责开发、部署、账号权限、外部服务、监控、备份和故障恢复。** 甲方内容人员按核准范围自助编发。先落实[编辑分权](../docs/plan.md#p03)，不直接发放预置 CONTENT_EDITOR。未能隔离的字段由交付方代录。交付方提供按职责授权的账号，保管部署凭据，负责处理配置、权限和发布异常。

[项目说明](../docs/README.md) · [发布检查与批准](../docs/release.md) · [本机联调](LOCAL-FULLSTACK.md) · [北京验收站](beijing-acceptance/README.md) · [接口兼容](../contracts/CHANGELOG.md)

## 生产环境与发布前置

[生产 Compose](docker-compose.production.yml)是单机模板。Nginx 对外提供 HTTPS，API 与 BullMQ 任务在同一进程。MySQL 保存业务和投递记录，Redis 保存队列与短期状态，搜索可从数据库重建。数据库、缓存、搜索和应用内部端口不直接开放。升级要预留维护窗口。

**交付方在目标环境逐项核验下列配置。** 未完成时保持相应入口关闭。

| 检查项 | 落地要求 |
|---|---|
| 学堂路由 | [前端镜像](frontend.Dockerfile)和 Compose 通过内网服务名连接学堂。[生产网关](nginx/production.conf)把 `/learn` 与 `/learn/` 下的请求转发到 3081。实测学堂首页、分包、深链与会话，`/learning` 继续由官网处理 |
| 后台登录与编辑 | 后台域在管理 API 之外放行 `GET /api/v1/site` 和 `GET /api/v1/countries`。检查验证码、登录、语言和国家选项，同时检查其他用户接口及这两条路径的写请求被拒。官网域继续拒绝后台 API、Swagger 和模拟回调 |
| 页面刷新和上传 | 官网与 API 运行时须配置同一 `REVALIDATE_SECRET`，后端 `REVALIDATE_URL` 直达内网官网 `/api/revalidate`，公网请求应被拒。核实 `API_ORIGIN`、`SITE_ORIGIN`、对象存储 CORS、上传方式和代理请求体上限，实测公私文件和大媒体 |
| 试用范围 | [应用模板](../server/.env.production.example)采用 `USER_WRITE_MODE=READ_ONLY`、`COMMUNITY_READ_ONLY=true`。只对既有试用人写入时改为 `INVITED`，在 `USER_WRITE_IDS` 填逗号分隔的用户 ID。通过 `USER_WRITE_UNTIL` 选填 UTC 截止时间（如 `2027-01-10T12:00:00Z`），到期后持有旧会话也不能继续写入。开放注册需改为 `OPEN`，社区写入另行审批。变更后重建 API 容器，验证邀请内外两种身份和旧标签页。匿名注册、第三方登录在受限模式关闭，原账号密码登录、恢复及注销保留。后台权限与通道回调各自校验 |
| 停止新增收费 | 在 `ORDER_INTAKE_CLOSED` 填业务代码，以逗号分隔。可单独停止 `ORDER`、`MARKET_ORDER`、`LEARN_ORDER`、`REGISTRATION`、`ORG_SUBSCRIPTION`、`MATCHING_DEAL`、`DRIVE_ORDER`。保留原单查询、支付回调、退款、已获许可与免费活动。若同时限制所有用户写入，需由后台办理存量写操作 |

1. 使用批准的源码构建 [API](../server/Dockerfile) 和 `web`、`learn`、`admin` 目标。构建时提供实际公开地址、可达的 API 和公开验证配置。记录提交号、平台、镜像摘要、配置版本、迁移清单和兼容回退版本。本机 `local-` 镜像不用于发布。
2. 按[应用模板](../server/.env.production.example)准备 `server/.env.production`，按[部署模板](.env.production.example)准备仓库外的受限配置。示例路径为 `/secure/xmarching-compose.env`。两份配置中的业务库密码和搜索密钥须一致，数据库管理密码只交给基础设施。文件权限限定运维账号。严禁将密钥写进镜像、源码或验收记录。
3. 替换网关示例域名，在 `deploy/certs/www` 和 `deploy/certs/admin` 提供各自的 `fullchain.pem` 与 `privkey.pem`。`TRUST_PROXY` 只信任实际代理 IP 或网段。更换网络或增加 CDN 时重新验证来源和转发头。
4. 使用 `NODE_ENV=production` 与 HTTPS。按[配置校验](../server/src/config/env.ts)接入短信、SMTP、对象存储、点播、人机验证和翻译。[跨币种报价](../docs/plan.md#o19)默认关闭，旧环境仅配置 `FX_PROVIDER` 也不会启用。公私桶分离。关闭开发种子、固定验证码、Swagger 与模拟通道。新账号注册前检查对应语言的正式协议和监护人须知。

## 发布步骤

从已核验的发布目录根部用 Bash 分段执行。命令适用于上述模板，增加服务或覆盖文件后同步更新同一组 Compose 参数。先确认目标主机、项目名、卷和容量。每一步失败都停止后续切换。

```bash
ENV_FILE=/secure/xmarching-compose.env
COMPOSE_FILE=deploy/docker-compose.production.yml
BACKUP_DIR=/secure/backups/xmarching
production_stack() {
  docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
}
production_stack config --quiet
production_stack ps -a
production_stack pull
```

- **首次安装**使用 `production_stack up -d mysql redis meilisearch`，确认依赖可用。准备真实存储桶、权限和回调。核对目标为空库后执行迁移，随后仅首次运行 `production_stack run --rm --no-deps migrate pnpm db:seed` 创建基础数据及初始管理员。首次登录改密并启用多因素验证。
- **已有环境**先执行下节备份，核对备份与恢复条件。核对实际迁移状态、在途订单和待处理任务。涉及不兼容变更时先进入维护状态，处理完进行中的写入并执行 `production_stack stop server`，同步停止任务。禁止用展示或开发种子覆盖已有内容。

```bash
production_stack run --rm --no-deps migrate
production_stack run --rm --no-deps migrate pnpm exec prisma migrate status
```

核实迁移完整，再启动应用。下列整站命令要求已补齐前置配置，包括名为 `learn` 的服务。等待 API 健康、各前端可访问后再执行网关检查。

```bash
production_stack up -d --no-deps server web learn admin
production_stack ps -a
production_stack run --rm --no-deps nginx nginx -t
production_stack up -d --no-deps nginx
production_stack exec -T nginx nginx -t && production_stack exec -T nginx nginx -s reload
```

检查 HTTPS 跳转、证书链、`/api/v1/health`、官网与学堂登录、后台登录和受限账号拒绝越权。用授权样本完成草稿、预览、发布、缓存刷新和撤下。检查上传、私有下载、搜索、任务错误、通知、在途回调与实际镜像摘要。按[发布检查](../docs/release.md)记录结果，满足开放条件后再恢复流量。

## 数据保护、恢复和回退

每日及每次迁移前备份。使用上述变量，主机需具备 Bash、Docker Compose、gzip、shasum 和 OpenSSL。避免与 DDL 同时运行。

```bash
bash deploy/backup-mysql.sh "$ENV_FILE" "$COMPOSE_FILE" "$BACKUP_DIR"
```

[备份工具](backup-mysql.sh)生成事务一致的 `.sql.gz` 和同名 `.sha256`。确认两份文件完整并保存至受限加密存储及异地副本。另备份对象及其版本、点播源文件、配置和恢复所需的密钥环。单份 SQL 不含这些资源或 Redis 队列。按保留策略管理副本，核实可恢复性后再清理过期备份。

恢复演练时将 `ARCHIVE` 设为实际备份的完整路径。下列命令在同一 MySQL 实例上新建隔离库，先检查可用容量。生产实例资源不足时在独立恢复环境操作。

```bash
: "${ARCHIVE:?Set the verified SQL archive path}"
RESTORE_DB="xmarching_restore_$(date -u +%Y%m%d%H%M%S)"
bash deploy/restore-mysql-isolated.sh "$ENV_FILE" "$COMPOSE_FILE" "$ARCHIVE" "$RESTORE_DB"
```

[恢复工具](restore-mysql-isolated.sh)校验摘要并用临时受限账号导入，拒绝覆盖已有库，不切换业务流量。若中断，检查残留隔离库与 `xm_restore_` 临时账号，确认无恢复进程后再处理。对照迁移记录、关键表计数、内容、交易、密文可读性及媒体抽样。恢复库使用隔离队列、索引和禁止外发的测试通道。

- **应用回退**先暂停受影响入口。确认上一版本能读取现有结构、密文、业务状态和待处理任务，再切回已记录的镜像与配置，复跑健康和关键业务检查。没有兼容版本时保持隔离并向前修复。
- **数据恢复**先冻结写入及相关任务，核对数据库、媒体和外部渠道时间点。先在隔离库验证并评估切换造成的数据差异，按发布卡批准范围执行恢复。对账完成前不批量重播支付、短信或邮件。禁止用自动反向迁移或覆盖业务库代替回退。

回退前核对收件与到期计次的两条迁移 `20261212090000_homework_recording_withdrawal` 和 `20261212091000_homework_expired_consent`。禁止切回忽略 `recordingRevokedAt` 的旧程序。用已撤权样本验证原件、点评和新签名均被拒，重新授权只作用于新收件。

## 同步课堂集中入场

[入场队列](../server/src/domain/ecosystem/live-admissions.ts)按课堂分组，每批至多 24 个请求。每个进程按入场、普通心跳、进度与签到、单场详情、弹幕读取、外部审核前核权和弹幕写入分别排队，各最多 250 个请求等待，排队超时为 25 秒。[课堂入口](../server/src/domain/auth/classroom-sessions.ts)逐次验签，将同一轮到达的会话编号分组，每组最多 64 个，一次读取有效会话与账号状态。逐人检查编号归属、有效期、撤销和停用状态。查询发出后不再接收新请求，结果不缓存。后台和一般接口的认证流程不变。课堂事务内再逐人核对账号、会话、受众和课程权限。详情按授课权限分开，老师和发言人单独读取弹幕，其他学员只复用本批已通过审核且隐藏作者编号的部分。入场批次和课堂读取、心跳、学员发言共享 6 个并发处理名额。[提问和追问](../server/src/domain/ecosystem/live-messages.ts)按场次顺序分批写入。同批共用课堂、互动规则和在场查询。课堂策略在同一事务内复用已核验的地区、学校、乐团到课堂的层级关系，后续批次重新读取。会员课程按账号集合核对已审核且当前有效的会员，付费和团体课程保留个人权益检查。逐条保留作者、消息编号、独立审核结果和幂等回执。离场、被移出和超过 90 秒未上报的学员不能发言。同批其余合法消息一次写入，按消息编号回读并核对作者。数据库事务失败时本批写入回滚。先核对请求排队、数据库连接等待和课堂行锁耗时，再决定是否扩容。无答题和跟练变化的心跳按已过秒数合并更新，同一账号同时上报只累计一次。[进度上报和签到](../server/src/domain/ecosystem/live-progress.ts)按场次合并事务，逐人校验账号、会话、资格、出勤、时长和答案。进度与签到按账号固定分成三组，共用已有的 6 个并发名额。先取得配置读锁，再按编号顺序锁定用户和会话。在有效席位上使用课堂读锁。普通心跳发现已过期的席位，会在原事务结束后转入进度队列。进度批次发现过期席位时直接取得课堂写锁，一次核对余量并逐人分配名额。同批重复账号的后续写入、学习营首签、过期乐团首签和特殊乐团身份在批次结束后单独核验。等待课堂锁时才超过 90 秒的请求返回重新入场提示。启用学习打卡时按[当日范围和历史日期](../server/src/domain/courses/live-checkins.ts)生成打卡和印章。启用统计时只给新事件关联当时的乐团。出勤、学习打卡、印章与统计在同一事务内提交。不同用户可并行，同一用户重复提交不重复打卡。下课和成员管理继续使用配置写锁。达到排队上限或超时返回 429 和重试间隔。已有批次等待超时后，新到请求可继续排队。批量操作发生场次错误时，已判定的会话失效或无权限仍分别返回 401 或 403。满员返回 409，需等空位。按账号和场次去重，跨进程以数据库中锁定的课堂记录核对容量。

[限流](../server/src/common/security.ts)对已核验的会员分开统计课堂请求和学堂导航读取。每分钟课堂按每账号 120 次、同一出口 12,000 次控制，包括弹幕读取、审核、开课、下课、取消、课件控制和连麦。发言提交独立限额，每账号每分钟 12 次，同一出口每分钟 1,200 次。指定导航读取为每账号 60 次、同一出口 6,000 次。外部内容审核仅在通过发言资格检查后调用。每个进程限 6 个并发审核，最多 250 个等待，排队超时 25 秒。等待外部结果时不持有课堂事务，入库前再查账号、场次、发言规则和在线状态。登录、匿名请求及其他普通接口保留原规则。排查同校多人进入时，分别记录身份核验、课堂详情、入场、出勤和弹幕的响应码。用[集中入场测试](../server/test/peak-load-e2e.spec.ts)复核课件接口，商业媒体容量按[音视频验收](../docs/plan.md#s04)另测。

旧版学堂可忽略入场新增的出勤摘要。新版学堂连接旧服务会主动获取首次出勤。先升级 API，再升级学堂与后台。回退应用时保留原库、已有出勤和可补办任务。

## 日常巡检

- 本机工作区按需启用。后台和学堂镜像分别使用构建参数 `VITE_AGENT_WORKSPACE=true`、`NEXT_PUBLIC_AGENT_WORKSPACE=true`。网站设计另由后端进程的 `WEBSITE_DESIGN_ENABLED=true` 控制。三个开关默认关闭，可独立启用。变更构建参数需重建对应镜像。停用网站设计后确认各语言官网缓存已更新，已存版本与草稿保留。清单交换只使用操作人员指定的本机文件，部署端无需新端口。参见[站内操作说明](../docs/current.md#本机-agent-与工作人员分工)。
- [作品云盘](../docs/project-drive.md)的上传和销售初始关闭。先确认私有存储、容量和回退条件，再由有权人员单独配置。停收扩容订单时核对本人云盘的销售状态。排查超时订单时按订单号核对失败次数、下次重试时间和支付流水。遇到 `Drive order expiry retry could not be scheduled` 时先恢复数据库写入，再核对下一轮扫描。回退前检查 `drive.cleanup`、`drive.expire` 调度、在途上传和支付回调，有存量时保留兼容的任务与支付服务。
- 新闻助手默认停用。启用时按后台同源转发 `/.well-known/oauth-authorization-server`、`/.well-known/oauth-protected-resource/api/admin/v1/news-agent/mcp` 和后台 API。配置 `ADMIN_ORIGIN` 与 HTTPS 后台一致。设 `NEWS_AGENT_ENABLED=false` 并重建 API 可关闭接入。关闭前核对未完成授权，重新开放前撤销存量或等待原 30 分钟有效期结束。
- 核对 `article_dispatch` 按 `available_at` 排序的积压，`attempts >= 5` 时由发布岗进入日常内容编辑重新同步。入队后检查网页刷新与检索状态。核对 `registration_checklist_tasks` 中的 `PENDING` 和 `FAILED`，处理模板和原报名后从详情补办。回退旧版应用时暂停相关审批写入，旧程序不识别逐场清单选择和新展示配置。保留新增表、原媒体和历史版本。

| 项目 | 操作 |
|---|---|
| 健康和容量 | 监测 API、页面、队列积压、持续失败、证书到期、磁盘与备份年龄。用 `production_stack logs --tail 100 server` 在受限终端定位请求编号，分享前脱敏。证书续期后先执行网关检查再重载 |
| 搜索和汇率 | 搜索异常先查服务与索引，必要时在容器执行 `production_stack exec -T server node dist/scripts/search-rebuild.js`。仅显式启用汇率时检查供应商和人工锁定状态。关闭后重启后端并刷新官网缓存，确认定时任务已取消，保留历史订单报价 |
| 身份与外部服务 | 核对账号权限、登录审计、授权撤销、额度、失败告警和回调。单独验收 OAuth、微信、直播、即时通信、伴学和内容审核。未启用的能力保持关闭，模型生成的内容先由内容人员核对再发布 |
| 投递 | 运营摘要使用 `OPS_DIGEST_MODE` 和已验证的邮件或企业微信配置。发送状态不明时按记录号查渠道，避免重复外发。平台接收与用户已读分别记录 |

### 支付与对账

对照[渠道判断](../server/src/domain/payments/channels.ts)和[配置模板](../server/.env.production.example)。未获准收款时关闭线上支付。启用前核对商户主体、业务范围、结算币种、支付宝或微信签约方式、正式域名、回调验签与退款。网关使用 `PAYMENT_MODE=GATEWAY`，站点启用 `features.onlinePayment`，商城还需 `order.config.mode=ONLINE_PAYMENT`。市场和撮合另需平台能力。沙箱、模拟和真实商户凭据分开保管。

回调路径为 `/api/v1/payments/notify/alipay` 和 `/api/v1/payments/notify/wechat`。回跳只查询状态，成功以服务端验签和交易核对为准。每日核对渠道账单与支付流水。迟到款、退款异常和结果不明的交易保留原单号查证。暂停新收款时保留处理在途回调、退款和对账所需的商户配置。

### 密钥轮换

1. 备份数据库和密钥环，在 `ID_ENCRYPTION_KEYS` 中加入新编号的 32 字节密钥。先让所有实例持有新旧密钥，再切换 `ID_ENCRYPTION_ACTIVE_KEY`，确认旧写入进程已退出。
2. 运行 `production_stack exec -T server pnpm keys:reencrypt` 只读核验。[工具](../server/scripts/reencrypt.ts)覆盖会员与培训证件、管理员双因素认证、通知、身份令牌、认领与认证、作业源文件、兑换码和创作者结算资料。任何密文解密失败时保留旧钥并排查。
3. 在变更窗口执行 `production_stack exec -T server pnpm keys:reencrypt --apply`。复跑只读核验，若存在并发变更或 `outdated` 不为零，保留旧钥并处理剩余记录。
4. 核验缓存票据到期，尤其注意连续的 OAuth 绑定与注册票据。最后一个旧进程退出后至少保留旧钥 60 分钟，并按备份周期单独保管恢复密钥。`HASH_PEPPER` 与 JWT 签名密钥分别制定变更方案。
