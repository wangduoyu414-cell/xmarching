# 登录、部署与验收

本手册区分原北京验收站与客户独立生产环境。香港隔离验收站暂缓，恢复时按[香港站专用流程](hk-preview.md)部署。域名、备案、DNS、HTTPS、OSS 和回调规则见[阿里云部署与备案切换](aliyun.md)。所有仓库路径相对项目根目录。用 Bash 分段执行，检查上一步结果后再继续。登录、变更、切流分别核实授权，禁止整页复制执行。

## 接手与访问

1. 解包后确认根目录有 `.agents/skills/xmarching-ops/SKILL.md`、`deploy/`、`server/`、`apps/` 和两份锁文件。用 Codex 打开项目根目录，在技能列表查找 `xmarching-ops`。例句为“请用 $xmarching-ops 只读检查当前环境、待发布版本、域名和回退条件”。找不到时检查隐藏目录是否漏交，确认项目受信任后重新打开会话。[Codex 项目技能说明](https://developers.openai.com/codex/skills/)
2. 网站后台账号、阿里云控制台账号、Linux 运维账号和数据库账号各有不同用途。客户持有云资源和找回渠道，按职责给维护人独立授权。受控台账记录环境、地域、实例标识、连接方式、账号角色、主机指纹、密钥保管位置、授权期限和负责人。技能不保存密码、验证码、Cookie、私钥或带令牌的链接。
3. 客户云资源从[阿里云控制台](https://home.console.aliyun.com/)进入。核对企业身份、地域与实例公网地址，再进入[云服务器 ECS](https://ecs.console.aliyun.com/) → 实例 → 对应实例 → 远程连接。核查时客户目标在中国香港。优先选已开通并获授权的 Workbench 会话管理或现有登录方式。需系统用户时选择客户交接的账号与凭证，按界面完成验证。无可用授权通道时向客户申请限定权限，禁止擅自重置密码、安装插件、开通服务或放宽安全组。[阿里云连接方式](https://help.aliyun.com/zh/ecs/user-guide/connect-to-instance/)
4. 北京站由原运维方提供该环境的 SSH 或堡垒机授权。客户阿里云登录不能代替北京站账号。本地别名只在已完成交接的运维设备上使用。先从受控台账核验主机指纹和用户名，导入已核准的主机公钥记录。禁止跳过主机校验或复用其他机器的密钥。

已配置 SSH 的运维终端可用以下命令。先设 `XM_SSH_HOST` 为目标环境在受控 SSH 配置中的别名。别名应使用单独的主机、端口、账号、身份文件与跳板配置。

```bash
: "${XM_SSH_HOST:?请先选择已核验的目标主机别名}"
ssh -o StrictHostKeyChecking=yes -o ConnectTimeout=10 "$XM_SSH_HOST"
```

首次进入主机只读检查。核对输出和台账，原始日志、内部地址与其他业务信息仅在受控终端查看。命令无权限或工具未安装时记录缺口。

```bash
date -u
id -un
hostname
uname -m
cat /etc/os-release
uptime
free -h
df -h /
df -h /srv
df -i /
ss -lnt
docker version --format '{{.Server.Version}}'
docker compose version
docker compose ls
docker ps --format '{{.Names}}  {{.Image}}  {{.Ports}}'
docker system df
```

结合既有站点清单检查 80、443、共享代理、路由、主机防火墙和安全组。独立公网网关按需开放 TCP 80、443，运维通道仅对批准的来源开放，数据库、Redis、搜索及各应用端口不发布到公网。现有规则先查归属，单独批准后调整。[阿里云安全组配置示例](https://help.aliyun.com/zh/ecs/user-guide/security-groups-for-different-use-cases)

**共享主机停止条件**包括现有业务未确认、系统维护状态不满足要求、80/443 被占用、网段冲突、资源不足或无法恢复。现有代理应保留，由其按域名转发至仅绑定回环的独立服务，并重新核对证书、可信代理和转发头。完成专项配置与验证前禁止直接使用独占 80/443 的生产 Compose。优先使用干净的独立主机。

## A　现有北京站升级

严格按[北京站升级手册](../../../../deploy/beijing-acceptance/README.md)执行。其命令包含环境变量、Compose 函数、备份、迁移和 25 项入口检查。只处理该项目。禁止在已有环境执行 `init-credentials.py`、演示导入或安装种子。

1. 登录北京站，核实 `/srv/xmarching/current` 实际指向、运行镜像摘要、`xmarching-acceptance` 项目、迁移、任务、剩余空间和现有开关。保留共享配置 `/srv/xmarching/shared/acceptance.env`，不得打印值。环境不符即停。
2. 把已审核发布包及校验清单放入新的 `/srv/xmarching/releases/<发布编号>/source`，同级 `ops` 保存对应版本部署配置。核验 `SOURCE.sha256`、四个镜像及其架构和摘要。原发布目录留作回退。使用 `compose.yml` 叠加 `upgrade.override.yml`，保持卷和项目名不变。先 `config --quiet` 和 `init` 预检，再备份数据库、对象、配置和密钥环，隔离验证可恢复。
3. 有迁移时在批准窗口处理在途写入，停止 `server`，通过手册的 `acceptance_stack run` 执行迁移并核对状态。启动 `server web learn admin`。依次核对回环 18310 API、18311 官网、18312 后台、18313 对象存储、18314 学堂。比对现有主机网关与验收配置，必要时只更新对应站点文件，`nginx -t` 通过后重载。
4. 通过原域名复验官网、学堂、后台、上传、访问限制及回调。记录最终运行镜像、迁移、受限开关和入口结果，按原发布方式更新当前版本记录。存在图片或视频上传变更时核对验收代理的专用上传限制。回退沿用原项目、卷和共享环境配置，先验证旧版对当前数据兼容。

## B　客户独立主机首装或升级

### 制备发布包

- 从批准的源码清单在隔离构建环境生成产物，附源码校验清单、镜像摘要、配置版本、架构、迁移与上一版信息。客户首次接收源码时一并核对技能目录。构建上下文排除运行凭据、本机目录、客户素材原件和数据库。
- [服务端镜像](../../../../server/Dockerfile)构建上下文为 `server/`。[前端镜像](../../../../deploy/frontend.Dockerfile)上下文为仓库根，分别选 `web`、`learn`、`admin`。构建端的 `API_ORIGIN` 必须可达对应版本的构建用 API，运行端用内网服务名。核实目标架构、`SOURCE_REVISION`、官网与学堂 `SITE_ORIGIN`、后台 `VITE_WEB_ORIGIN`、验证码提供方和需要的点播参数。预览设置 `SITE_NOINDEX=true`，另加访问限制。
- 在客户批准的制品库使用不可变摘要交付，私有仓库权限按需分配。发布目录内放置经审核的生产 Compose、对应域名网关及脚本。真实配置和证书由受限部署流程注入，保留前版，禁止将运行目录回传为源码。

### 准备配置

| 文件 | 处理 |
|---|---|
| [部署模板](../../../../deploy/.env.production.example) | 在源码外生成受限 `/secure/xmarching-compose.env`，填写后端、三端和 Nginx 镜像摘要、`SITE_ORIGIN`、数据库、搜索和刷新密钥。 |
| [应用模板](../../../../server/.env.production.example) | 在发布环境注入 `server/.env.production`，核对来源、数据库业务账号、存储和正式通道。业务库密码、搜索与刷新密钥要与部署配置一致。数据库管理密码不提供给应用。 |
| [生产 Compose](../../../../deploy/docker-compose.production.yml) | 复核项目名、卷、磁盘路径、`172.30.88.0/24` 与代理地址 `172.30.88.10`，冲突时同步调整网络和 `TRUST_PROXY`。禁止直接套用本地联调或北京验收配置。 |
| 网关与证书 | 按[域名方案](aliyun.md)生成并审阅。受限部署目录的 `deploy/certs/www/` 和 `deploy/certs/admin/` 各放 `fullchain.pem` 与 `privkey.pem`，只读挂载。 |

### 分步执行

由已获准的运维人员在独立发布目录根执行下列准备。下文命令和[生产手册](../../../../deploy/OPERATIONS.md)配套使用，检查结果符合预期才继续。环境变量以目标台账为准。

```bash
ENV_FILE=/secure/xmarching-compose.env
COMPOSE_FILE=deploy/docker-compose.production.yml
BACKUP_DIR=/secure/backups/xmarching
production_stack() {
  docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
}
production_stack config --quiet
production_stack ps -a
```

1. 核对当前主机、批准版本与镜像摘要。在授权发布窗口执行 `production_stack pull`。新主机首装先用 `production_stack up -d mysql redis meilisearch` 准备依赖，检查健康及目标为空库。
2. 已有环境执行 `bash deploy/backup-mysql.sh "$ENV_FILE" "$COMPOSE_FILE" "$BACKUP_DIR"`，保存压缩包及校验文件。备份媒体、密钥和配置。按生产手册用 `deploy/restore-mysql-isolated.sh` 恢复至全新隔离库并比对迁移、关键记录、密文与附件。评估在途任务，必要时停止写入及 `server`。已有环境跳过首次建库和种子。
3. 核对待执行迁移。按需执行 `production_stack run --rm --no-deps migrate`，再用 `production_stack run --rm --no-deps migrate pnpm exec prisma migrate status` 确认。**仅首装空库**在迁移后运行一次 `production_stack run --rm --no-deps migrate pnpm db:seed`。首次登录按客户流程完成改密和多因素验证。
4. 使用 `production_stack up -d --no-deps server web learn admin` 启动应用。核对健康后执行 `production_stack run --rm --no-deps nginx nginx -t`，通过后 `production_stack up -d --no-deps nginx`。已有网关按生产手册验证运行配置并重载，再核对上游地址和实时镜像。
5. 初期保留 `USER_WRITE_MODE=READ_ONLY`、`COMMUNITY_READ_ONLY=true` 和 `PAYMENT_MODE=OFF`，核对订单模式及线下接单开关。已授权的现有环境保留其批准范围。对公转账单独核实企业账户、凭证和审核岗。微信和支付宝实收逐通道验签、对账、退款后再按批准范围开放。

## 切流前与切流后验收

已安装可信证书后，指定实际目标公网 IP 预验，保留真实主机名、SNI 和证书校验。以下为正式域名示例，香港独立联调用现有两个 wangduoyu.online 主机名并跳过根域。未获准对外的实例在受控网络内验收。

```bash
: "${XM_TARGET_IP:?先核实已批准的目标入口}"
curl --noproxy '*' --resolve "xmarching.com:443:$XM_TARGET_IP" -sSI 'https://xmarching.com/learn?check=1'
curl --noproxy '*' --resolve "www.xmarching.com:443:$XM_TARGET_IP" -fsS 'https://www.xmarching.com/api/v1/health'
curl --noproxy '*' --resolve "www.xmarching.com:443:$XM_TARGET_IP" -fsS -o /dev/null 'https://www.xmarching.com/zh-cn'
curl --noproxy '*' --resolve "www.xmarching.com:443:$XM_TARGET_IP" -fsS -o /dev/null 'https://www.xmarching.com/learn'
curl --noproxy '*' --resolve "admin.xmarching.com:443:$XM_TARGET_IP" -fsS -o /dev/null 'https://admin.xmarching.com/'
```

核对根域返回 308 并保留路径及参数。授权切换后核查 DNS，并移除 `--resolve` 复验 HTTPS。检查权威结果和独立网络，若调试代理返回合成 IP，改用独立公共解析回答。

```bash
dig +short NS xmarching.com
dig +short A xmarching.com
dig +short A www.xmarching.com
dig +short A admin.xmarching.com
dig +short MX xmarching.com
dig +short TXT xmarching.com
dig +short CNAME mail.xmarching.com
```

从浏览器复验登录、深链、后台发布与撤下、学堂、文件权限、缓存与通知。官网拒绝管理 API、Swagger、模拟接口与公网刷新。后台仅允许管理 API 及精确的站点和国家 GET 查询。遇到后台“买家可用的付款方式”异常，核对 `apps/admin/src/management/Operations.tsx` 实际请求。管理域拒绝公开的 `/api/v1/payment-options` 符合当前网关规则。应通过具备 `setting:read` 的管理接口复用服务端订单可用性计算，覆盖角色与通道开关测试，禁止放开全部用户接口。

记录可用入口、耗时、运行摘要、备份编号、未验项和复开条件。故障处理见[技能恢复步骤](../SKILL.md)及[域名撤回](aliyun.md)。应用回退、DNS 恢复、数据恢复分别核准，禁止用重新初始化替代回退。
