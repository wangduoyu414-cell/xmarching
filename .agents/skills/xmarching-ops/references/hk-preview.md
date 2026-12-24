# 香港隔离验收站

## 本次目标与基线

香港部署暂缓。后续在通过准入检查的中国香港 ECS 做目标机验证，沿用 [官网](https://xmarching.wangduoyu.online/zh-cn)、[学堂](https://xmarching.wangduoyu.online/learn)和[后台](https://xmarching-admin.wangduoyu.online/)。切换前公网仍由北京站提供。先核对本机、指定目标 IP 验收和公网切换这三个阶段的实际结果，禁止把候选配置记为已上线。

| 项目 | 2026-12-24 核查结果 |
|---|---|
| 当前域名 | DNSPod 托管 `wangduoyu.online`，NS 为 `jazz.dnspod.net`、`pianist.dnspod.net`。主机记录 `xmarching`、`xmarching-admin` 的 A 均为 `49.232.229.239`，公共解析 TTL 600 秒。 |
| 目标主机 | 客户香港 ECS，当时公网 IPv4 为 `47.242.26.234`。域名换机前必须重新确认实际 IP、实例与主机状态。 |
| 原站发布组合 | 官网、学堂 `23df729160ae`，API `3757c8731d41`，后台 `566b25bfc9b7`。按检查到的运行镜像和[完整摘要清单](../assets/hk-preview/images.txt)核对。原站 Git HEAD 不能单独确定运行版本。 |
| 目标隔离 | Compose 项目 `xmarching-hk-preview`，独立数据库、Redis、索引、MinIO、测试邮箱和配置。容器内部端口不向公网发布。默认候选子网 `172.30.99.0/24`，可信代理 `172.30.99.1`，主机回环端口 19310 至 19314。 |

## 1　登录和主机准入

阿里云控制台 → 云服务器 ECS → 中国香港 → 核对实例地址 → 远程连接 → 通过 Workbench 远程连接 → 立即登录。本次核查已在客户授权下确认创建 `AliyunServiceRoleForECSWorkbench` 的提示，通过免密方式登录并退出。该角色使用 `AliyunServiceRolePolicyForECSWorkbench`，允许 Workbench 访问 ECS、ECI 和云助手。不同账号首次使用若出现授权提示，核实权限范围并取得授权。已获准的 SSH 或堡垒机也可使用。登录前后按[登录与主机检查](access-release.md)核实系统身份、指纹、依赖与资源。

**2026-12-24 主机核查结果。** 当前实例未通过部署前检查。系统为 CentOS 7.9（x86_64），`free -h` 显示共 7.4 GiB、可用约 1.7 GiB，未配置交换空间。`df -h / /srv` 显示共用 40 GiB 系统盘，剩余约 31 GiB。`ss -lnt` 显示 80 及多个应用端口已有监听，443 未监听。当前命令路径未找到 Docker、Nginx、Certbot。保留旧业务，未添加临时 SSH 公钥、未放行 443、未上传应用或切换 DNS。下述步骤供后续复核通过后使用。

若需要迁移旧业务，先与原维护方确认应用、数据目录、运行时、授权、计划任务、端口、证书与外部依赖。经授权后做磁盘快照、数据库一致性备份和异机文件备份，再在独立环境重建服务并核对数据、定时任务和真实入口。可选用 [Docker 支持的 Ubuntu 24.04 LTS](https://docs.docker.com/engine/install/ubuntu/)。确认恢复可用、最终增量同步、切换窗口与回退方案后，再决定是否复用旧机。[更换系统盘](https://help.aliyun.com/zh/ecs/user-guide/replace-the-operating-system-of-an-instance)需重新部署系统盘上的软件，单独核准后执行。未验证恢复前保留原机和原数据。

1. 检查主机现有容器及服务，核实监听地址、默认虚拟主机、站点配置加载目录、磁盘与内存、备份恢复、Docker Compose 版本、路由和网段。保留原站 nginx 配置及校验值。主机有旧业务时先取得维护窗口。旧系统的正式运行计划须包括迁移到受支持系统。
2. 确认回环端口 19310 API、19311 官网、19312 后台、19313 对象存储、19314 学堂未占用。网段与现有 VPC、容器网络或 VPN 冲突时同步调整 Compose、初始化参数及实际受信代理，重验真实源地址。
3. 确认端口 80、443 归属及安全组影响范围。仅在获准后放行网站需要的 443。已有主机代理时只新增两个明确主机名的配置，保持其他路由不变。无可用运行时或代理时单列安装和变更范围，不在客户旧主机盲装。需临时传输授权时独立限定来源、用途和时限，完成后只撤销本次临时授权。

## 2　准备版本与独立环境

把[验收配置目录](../assets/hk-preview/compose.yml)中的部署文件及版本校验清单复制到目标独立目录 `/srv/xmarching-hk-preview/releases/<发布编号>/ops/`。从持有已批准镜像的环境导出对应镜像，只传输程序与部署配置。核实镜像架构、传输包校验值和加载后的镜像摘要。禁止将原站运行容器、数据库、账号、私钥、日志、对象原件或环境文件打包。

- 当前清单固定原站已发布版本，用于基线复验。标签中保留来源标识。合并版发布前用新清单替换此次发布副本中的镜像引用和摘要，保留旧版。官网和学堂构建时 `SITE_ORIGIN`、后台 `VITE_WEB_ORIGIN` 使用 `https://xmarching.wangduoyu.online`，前端启用禁止索引，后端单独配置后台来源。按[维护与合并规则](change-control.md)验收。升级新功能前检查对应订单、作业和打卡迁移及权限。
- 先确认独立目录和卷均为空。**仅首装**在目标受限目录使用 [初始化工具](../assets/hk-preview/init-credentials.py)生成独立配置，运行前核实路径和写入范围。凭据只保存在目标机受限 `shared/` 目录，通过客户约定的受控渠道交接。配置默认用户只读、社区只读、支付关闭、演示种子关闭。测试邮件和对象存储均在本项目内。
- 在目标发布的 `ops/` 下执行以下检查。仅有配置文件时不会自带镜像，先在受控环境确认已加载并核对清单，避免拉取同名陌生镜像。镜像摘要按原导出环境记录，旧 Docker 的配置 ID 和清单摘要需分别核对。

```bash
ENV_FILE=/srv/xmarching-hk-preview/shared/acceptance.env
hk_stack() {
  docker compose --env-file "$ENV_FILE" -f compose.yml "$@"
}
hk_upgrade() {
  docker compose --env-file "$ENV_FILE" -f compose.yml -f upgrade.override.yml "$@"
}
hk_stack config --quiet
hk_stack ps -a
hk_stack config --images
```

首装获准后依次执行 `hk_stack up -d --pull never mysql redis meilisearch minio mailpit`、`hk_stack run --rm --no-deps init`。检查迁移和种子成功后运行 `hk_stack up -d --no-deps --pull never server web learn admin`。确认服务健康。基础 Compose 的 init 会建桶、迁移、写基础数据，后续禁止对全栈直接执行 up。

已有环境先按[生产手册的备份与恢复步骤](../../../../deploy/OPERATIONS.md)处理对应独立环境和卷，另备对象、配置和密钥。使用[升级覆盖文件](../assets/hk-preview/upgrade.override.yml)，执行 `hk_upgrade config --quiet` 与 `hk_upgrade run --rm --no-deps init` 只读预检。处理写入与在途作业后按需停 API 和任务，运行 `hk_upgrade run --rm --no-deps init pnpm db:migrate`，核对 `hk_upgrade run --rm --no-deps init pnpm exec prisma migrate status`。再用 `hk_upgrade up -d --no-deps --pull never server web learn admin` 启动。逐步确认结果，失败即停。

## 3　HTTPS 和指定 IP 联调

合并版的学堂视频通过官网域名下的 `/xmarching-private/` 签名上传。仅此表单入口允许 1025 MiB 请求并关闭代理请求缓冲，预留 1 MiB 给表单字段。文件大小仍由签名策略和服务端限制为 1 GiB。复测私有表单、公开表单和后台的边界，检查大文件直传、本人回看、越权拒绝和超限提示。使用正式对象存储时另核对桶、签名地址及跨域配置。

两个主机名位于 DNSPod。使用客户批准的证书签发渠道，优先通过 DNS 校验在切换前取得覆盖两个主机名的证书。仅按审批添加所需的验证记录，保留原站解析。配置中的证书路径是 `/etc/letsencrypt/live/xmarching-hk-preview/`，按实际证书目录核对。安装[香港站独立站点配置](../assets/hk-preview/nginx.conf)前核对 Nginx 版本、模块、原虚拟主机及续签重载方式，先 `nginx -t` 通过再重载。测试与正式域名的 Cookie、缓存及回调需要分开验证。

核实目标 IP 后使用以下命令。通过 `--resolve` 只影响单次请求，证书必须匹配域名。对照北京站原记录，核实响应来自香港站。不要把真实用户浏览器 Cookie 复制到新环境。

```bash
: "${XM_TARGET_IP:?请填入已确认的香港公网 IPv4}"
for path in /zh-cn /learn /learning /api/v1/health /api/v1/site; do
  curl --noproxy '*' --max-time 15 --resolve "xmarching.wangduoyu.online:443:$XM_TARGET_IP" -sS -o /dev/null -w "%{http_code} $path\n" "https://xmarching.wangduoyu.online$path"
done
for path in / /api/v1/site /api/v1/countries /api/v1/payment-options /api/admin/v1/payments/order-options; do
  curl --noproxy '*' --max-time 15 --resolve "xmarching-admin.wangduoyu.online:443:$XM_TARGET_IP" -sS -o /dev/null -w "%{http_code} $path\n" "https://xmarching-admin.wangduoyu.online$path"
done
```

官网、学堂与后台页面检查正文、脚本、登录和跳转。后台域公开支付接口预期 404。合并版管理查询无登录时应返回 401，具备 `setting:read` 的后台用户返回 200。原站基线没有合并版的新管理接口。检查模拟收款关闭、图片与私有附件、缓存刷新、禁止索引与权限拒绝，按[验收检查](../../../../deploy/beijing-acceptance/README.md)逐项留证。

## 4　公网切换及回退

仅切换现有两个地址时，在 DNSPod 的 `wangduoyu.online` 区域复核 `xmarching` 和 `xmarching-admin` 两条 A 的原值、线路和 TTL。测试通过并明确切换授权、数据迁移范围、维护窗口与回退版本后，改为已核实的香港入口。原站有客户编辑内容时先确认数据衔接，禁止新空库直接接替业务。新旧两站至多保留一个写入方。核对实际 DNS、TLS、首页、学堂、后台和旧业务。异常时暂停受影响写入，核对增量数据，按原值恢复 DNS 和站点配置，保留故障记录。

启用客户正式域名时，改用[正式配置与阿里云解析流程](aliyun.md)。当前域名可继续保留为独立验收环境。采用独立正式数据、权限和外部服务，正式运行禁止沿用验收的模拟通道。
