# 后端部署与维护

北京验收站的官网和后台登录页可直接通过 HTTPS 打开。两站使用本项目独立的数据库、账号和邮件收件箱。实际部署、入口与恢复命令见[北京验收站](beijing-acceptance/README.md)，公开运营需要甲方办理的事项见[开通清单](../docs/handoff/client-launch-checklist.md)。

## 当前范围

本仓库提供单机Compose模板、Nginx配置和本地验证过的备份/隔离恢复工具；官网与后台的本地镜像也已交付，构建、启动和切回源码开发见[本地整站运行](LOCAL-FULLSTACK.md)。真实生产未部署；正式域名、证书、服务器配置和供应商账号仍需就位，不能直接发布含MOCK配置的本地前端镜像。已具备Frankfurter日更汇率、Turnstile、阿里云国际站翻译/短信/OSS/点播、SMTP，以及微信/QQ/Google/Apple登录适配；Azure翻译保留。真实云账号和平台浏览器验收尚未执行。真实支付受商户主体/结算币种约束、小红书网站登录缺适用的正式协议，仍待接入；本地MOCK流程不等于生产功能。生产拒绝MOCK，不能把NODE_ENV改为development后向公网开放。已选服务配置和验收边界见[后端接续](../docs/handoff/backend-production-progress.md)。

API、BullMQ worker和定时任务在同一后端进程；MySQL保存业务与通知待投递记录，Redis保存队列/限流/短期票据，Meilisearch可从数据库重建。生产文件使用阿里云OSS，亦保留S3兼容适配；两个bucket默认私有，仅通过审核的公共文件单独设为公开读。数据库、Redis、搜索不发布宿主端口，只有Nginx发布80/443。模板不提供主机故障高可用，也不承诺零停机升级。

## 配置与发布

1. 后端配置由server/.env.production.example复制到server/.env.production，权限600；Compose镜像/基础设施配置从deploy/.env.production.example复制到仓库外的私有文件（下文用/secure/xmarching-compose.env）。二者的应用数据库密码和搜索密钥须一致。根数据库密码仅放Compose配置，不能交给API容器。
2. 使用受审查提交构建一次后端镜像，记录完整Git SHA与镜像digest，后续环境使用同一镜像。Dockerfile有构建/运行阶段，最终使用node用户；为保留迁移和基础seed工具，运行镜像仍包含Prisma/tsx。构建上下文排除.env、.local、node_modules和生成目录。前端应用代码由Claude交付，可使用deploy/frontend.Dockerfile的web/admin目标构建，分别监听3001/3002；正式构建须提供实际站点地址和人机验证公开配置，不能使用仅本地验收的build-frontends.sh输出。
3. 替换Nginx中的www.example.com/admin.example.com；分别把完整证书链和私钥挂载到deploy/certs/www与admin。私钥不能进Git。实际反代地址必须和TRUST_PROXY一致；模板为固定172.30.88.10，只信任该地址。若子网与现有网络冲突，需要一起修改Compose和TRUST_PROXY。公网经过CDN/多级代理时，重新确认转发头的信任范围。
4. 先检查配置与镜像，再备份。Compose使用下列命令前缀：

```sh
docker compose --env-file /secure/xmarching-compose.env -f deploy/docker-compose.production.yml config --quiet
docker compose --env-file /secure/xmarching-compose.env -f deploy/docker-compose.production.yml pull
docker compose --env-file /secure/xmarching-compose.env -f deploy/docker-compose.production.yml up -d mysql redis meilisearch
docker compose --env-file /secure/xmarching-compose.env -f deploy/docker-compose.production.yml run --rm migrate
```

首次安装才运行`run --rm migrate pnpm db:seed`建立基础数据和初始管理员，SEED_DEMO保持false。后端服务重启不自动迁移/seed。确认迁移完成后启动server/web/admin，后端health就绪后用`run --rm nginx nginx -t`校验并启动nginx。真实供应商未配置时，server拒绝启动是预期的上线阻断。

5. 通过真实域名检查HTTP→HTTPS、证书链、/api/v1/health、管理员登录后再访问/auth/me、官网语言/内容/图片/上传、任务错误和页面刷新。核对当前容器镜像digest与批准候选。不能只以容器running或单次health为上线通过。

Nginx会覆盖客户端提供的X-Forwarded-*，阻止官网域访问后台API、Swagger和MOCK入口；后台域只把/api/admin/交给后端。证书续期由服务器已有的ACME工具负责，续期后先`nginx -t`再reload；本仓库没有代申请域名、安装生产证书或创建云账户。

## 备份与恢复

每日运行，命令需要在项目根目录执行；路径含空格时加引号：

```sh
deploy/backup-mysql.sh /secure/xmarching-compose.env deploy/docker-compose.production.yml /secure/backups/xmarching
deploy/restore-mysql-isolated.sh /secure/xmarching-compose.env deploy/docker-compose.production.yml /secure/backups/xmarching/ARCHIVE.sql.gz xmarching_restore_20261101
```

备份使用事务一致性mysqldump，压缩后校验并生成SHA-256旁文件；输出权限由umask077限制。脚本不会自动删除旧备份。恢复只创建全新的`xmarching_restore_*`数据库，不接受业务库名，不覆盖已有库。root只负责创建库/授权及统计，导入SQL使用仅有该库权限的临时账号（通过本机openssl产生随机凭据，退出时删除）；即使SQL含USE或跨库表名也不能访问原业务库。导入失败保留隔离目标供排查；异常断电可能留下xm_restore_开头的临时账号，应确认无恢复进程后删除，不能不查状态就重复运行。

cron示例（服务器本地时区，每日02:15）：

```cron
15 2 * * * cd /srv/xmarching && /bin/bash deploy/backup-mysql.sh /secure/xmarching-compose.env deploy/docker-compose.production.yml /secure/backups/xmarching >> /secure/logs/xmarching-backup.log 2>&1
```

备份包含个人资料，压缩不是加密。生产须放在受限的加密磁盘，并复制到负责人批准的加密异地存储；保留周期和删除策略由运营负责人确定。数据库备份不包含OSS/S3文件、点播源文件、Redis队列和密钥：对象存储需开启版本/生命周期及备份，密钥单独安全备份。每次恢复演练核对迁移历史、基础字典、内容、交易和加密资料可读性；需要以应用访问时使用隔离的Redis DB、搜索前缀和测试邮件，不把恢复库接上生产队列。

灾难恢复时先暂停入口和worker，核对数据库/文件备份时间，再决定恢复；恢复旧数据后支付、短信、邮件可能已在外部发生，必须先对账和处理待投递记录，不能直接重播全部任务。不要把恢复数据库当作普通应用回滚。

2026-11-29 本地演练已恢复 69 迁移/218 表，9 张关键表计数一致，临时恢复账号和库已清理，备份保留在受限本地目录。证据为 `server/.local/full-plan/hardening-{backup,restore,restore-check,restore-cleanup}.log`；不代表生产恢复、异地容灾或主机故障切换通过。

## 回滚

每次保留上个镜像digest、配置版本和密钥环引用。没有结构/持久状态变化的补丁可在检查兼容性后切回旧镜像并重新验收；不要自动逆向执行SQL迁移。新增支付表本身兼容，但写入在线收款渠道、生成新任务或切换密钥后，回退到不理解它们的旧版本需先关闭相关入口并清理/暂停待处理任务，通常优先向前修复。P3成绩字段非空迁移不会删数据，但旧写法写NULL会失败。OAuth新增可空密文列与旧代码结构兼容，但开启真实Apple后必须保留令牌撤销、撤销时间和通知处理能力；不能回退到仅MOCK版本后继续接受解绑/注销。短信新版把发送结果不明置为终态，不得回退旧worker盲目重发。不能凭“上个镜像还在”就承诺可直接回滚。

## 日常维护

赛事负载：本地 200 个独立客户端地址同时入场、心跳及官网首页接口均通过，p95 为 5.94/5.83/1.40 秒；现有每 IP 每分钟 300 次限流仍生效。真实媒体、北京主机峰值和同一出口多人场景尚未验收。

- 直播在后台赛事播出设置切换已验证的 CDN 备用地址，或切 OFF 并填写提示。
- 海报每进程 2 个渲染、20 个等待，最多排队 15 秒；忙时返回 503/POSTER_BUSY、Retry-After:5。队列不持久化，成功时仍复核来源与隐私。
- 搜索故障共享熔断 30 秒，503/SEARCH_UNAVAILABLE、Retry-After:30；前台引导首页导航继续浏览，不执行全库扫描兜底。
- 任务告警去重、失败恢复和通知原子入库已在本地验证；外部健康、证书和备份年龄探针及异地备份仍需正式环境配置。

- 健康：外部定时检查/api/v1/health、证书剩余有效期和备份最后成功时间；任务连续失败、短信额度、汇率过期由现有alerts.check处理。后台设置告警接收邮箱；SENTRY_DSN接错误聚合（默认不发送个人资料），没有真实DSN时不会向外发送。本轮没有替负责人创建告警账户。
- 日志：Compose各服务采用json-file，单文件10MB、最多5份；通过docker compose logs查看。Nginx访问日志不记录query/Cookie，避免OAuth或播放票据进入日志。另管理备份cron日志与审计保留期，定期检查磁盘空间；不要直接截断Docker日志文件。
- 支付：每日03:30比较模拟平台账本，后台payments/reconciliation查看差异。真实平台接入后需替换平台账单来源。迟到付款、金额差异先核实再处理，不直接改业务表。
- 搜索：生产后端容器内运行`node dist/scripts/search-rebuild.js`，直接使用镜像中已编译的脚本，适用于只读文件系统；本地源码开发可用`pnpm search:rebuild`先编译再运行。从数据库重建临时索引后交换。测试前缀test_content_与开发/生产索引分开。
- 汇率：后台手工写入完整汇率后锁定fx.config.locked；锁定时使用最新人工快照，报价订单保留提交时的汇率。恢复自动刷新前确认供应商可用，解除锁定并刷新；不得直接改历史订单金额。
- 免费汇率：`FX_PROVIDER=FRANKFURTER`无需key，`fx.config.refreshMinutes`建议1440（实际间隔最低1440），`staleAfterCycles=3`表示3天。保存源数据日期，周末不伪造新行情；失败保留旧快照并按过期状态告警。
- Turnstile：在Cloudflare添加官网/后台域名，站点key给前端，secret仅存后端。前端按`/site.captcha`和交接中的action渲染组件后再切换`CAPTCHA_PROVIDER=TURNSTILE`；正式域名实际完成一次挑战、登录及失败重试。更换sitekey需同时更新前后端配置。
- 阿里云：短信签名/模板与区域、DirectMail域名认证、OSS私有桶及CORS、点播转码模板/回调/Type A鉴权，按[服务交接](../docs/handoff/backend-aliyun-services.md)逐项配置并小量实测。阿里云翻译为当前首选，按[翻译交接](../docs/handoff/backend-aliyun.md)配置；免费额度用完可能产生费用，控制台预算告警需负责人设置。
- 第三方登录：配置与前端回调接法见[OAuth交接](../docs/handoff/backend-oauth.md)。生产用LIVE；应用密钥仅留服务端。Apple撤销失败时凭据保留、解绑返回503、最终注销保持待处理；核对任务错误及平台连通性后重试，不能直接清空身份表。
- Azure备选：创建F0资源，配置key与资源region；首次用一篇小文章验证真实翻译、术语、富文本和人工译文保护。查看月用量，超过F0额度会停止，不自动改收费套餐。任务失败的鉴权/额度/频率原因见交接；修正配置后由后台重新提交任务。
- 内容：先保存草稿、检查翻译和预览，再发布；协议使用版本发布，需重新同意时明确勾选。定时发布和页面缓存刷新由worker处理。
- 账号：初始管理员首次登录改密，启用TOTP；按角色分配权限。停用管理员、重置密码或解绑身份会撤销相应会话。证件查看按权限审计，不把测试凭据写进交接或Git。

## 加密密钥轮换

ID_ENCRYPTION_KEYS同时用于会员证件、管理员TOTP、待投递通知和Apple刷新令牌。不要只迁移会员后删除旧钥匙。

1. 在受限配置里加入新编号的32字节密钥，先让所有进程持有新旧钥匙；暂时仍以旧编号写入。备份密钥环和数据库，验证恢复所需的旧密钥保留。
2. 更新ID_ENCRYPTION_ACTIVE_KEY为新编号并重建全部后端/worker实例。保留旧钥匙，等待旧进程退出，避免继续写旧版本。
3. 运行`pnpm keys:reencrypt`只读验证所有密文可解并统计旧版本，再显式运行`pnpm keys:reencrypt --apply`分批改写。工具仅输出计数，使用原密文比对更新，避免覆盖并发编辑或已发送通知。遇错保留旧钥匙，排查后可以从现状继续。
4. 再次只读检查outdated为0；确认Redis中尚未完成的TOTP设置及OAuth绑定/注册票据已过期（最后一个旧密钥进程退出后至少60分钟，覆盖绑定后再注册的两级票据），备份保留期内仍需保存恢复旧备份所需的密钥。换密文会使未完成的管理员MFA票据失效，重新登录即可。

HASH_PEPPER用于证件/身份哈希，不等于加密密钥，不能随上述过程直接替换。JWT密钥更换会使已有登录失效，安排明确窗口再做。本轮只交付工具和测试，没有轮换本地现有密钥。

## 参考

代理配置依据[NGINX proxy模块](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)与[Express可信代理说明](https://expressjs.com/en/guide/behind-proxies/)，日志参数依据[Docker json-file日志说明](https://docs.docker.com/engine/logging/drivers/json-file/)。恢复导入采用[MySQL binary-mode](https://dev.mysql.com/doc/refman/8.0/en/mysql-command-options.html)禁用批处理中的客户端命令，并关闭LOCAL INFILE。部署时选择已修复安全问题的具体镜像并固定digest；本地模板验证用NGINX 1.30.6，验证不能替代正式服务器环境检查。
