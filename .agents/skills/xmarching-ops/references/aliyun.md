# XMarching 阿里云部署与备案切换方案

本方案随源码交付。访问与命令见[登录、部署与验收](access-release.md)，维护变更见[开发与文档同步](change-control.md)。操作前重新核实目标和客户批准的开放范围。

## 选择入口

| 阶段 | 官网、学堂和后台 | 服务器与解析 |
|---|---|---|
| 当前公网 | [官网](https://xmarching.wangduoyu.online/zh-cn)、[学堂](https://xmarching.wangduoyu.online/learn)、[后台](https://xmarching-admin.wangduoyu.online/) | DNSPod 托管，核查时两个 A 记录均指向北京。先保留流量。 |
| 香港独立联调 | 与原站相同的两个主机名，测试设备指定香港入口 IP | 仅在受控环境验证，避免共享浏览器会话。核对后再按[香港验收站流程](hk-preview.md)切换。 |
| 备案后正式启用 | `www.xmarching.com`、同源 `/learn`、`admin.xmarching.com`。根域转官网 | 候选目标为客户香港 ECS。确认目标适合正式运行，再配置正式资源与证书。 |

阿里云中国香港节点托管网站无需办理中国内地 ICP 备案。使用中国内地节点前须先完成适用备案及接入核查。香港 ECS 本身无法作为内地备案服务器。未完成备案时，不把客户域名或其子域指向北京验收机，也不启用覆盖中国内地的 CDN。申请期间按备案页面关于网站可访问状态的要求操作。[阿里云备案服务器要求](https://help.aliyun.com/zh/icp-filing/basic-icp-service/user-guide/icp-filing-server-access-information-check)及[CDN 加速区域说明](https://help.aliyun.com/zh/cdn/user-guide/change-the-accelerated-region)。

**客户要求先用已有的 wangduoyu.online 地址，待 xmarching.com 备案通过后再启用新域名。** 备案时间和香港站可部署时间分开判断。保留原有四条邮箱记录，当前不增加客户域名的预览记录。

## 资源核查记录

2026-12-24 在客户阿里云控制台只读核对域名列表、云解析 DNS、备案查询、ECS 实例详情、安全组、存储与备份和 OSS Bucket 列表，并用阿里公共 DNS 交叉检查。以下信息用于识别资源，执行前重新读取。

| 项目 | 当时状态 | 上线前处理 |
|---|---|---|
| 注册与解析 | `xmarching.com` 注册正常，2033-12-04 到期。DNS 为 `dns31.hichina.com`、`dns32.hichina.com`，查询显示未备案。四条记录均用于邮箱。根域无 A/AAAA，www 和 admin 未创建 | 保留 NS 和所有邮件记录。核对自动续费、证书、备案主体及网站开放条件。 |
| 客户现有 ECS | 中国香港，运行中，4 vCPU、8 GiB、5 Mbps、CentOS 7.9、40 GiB 系统盘，实例到期日 2027-10-18。核查时公网 IPv4 为 `47.242.26.234` | 这个地址仅在复核仍属目标主机且准入通过后可用于香港方案。旧系统已停止维护，优先使用受支持的新系统并行迁移。不得直接重装现有机器。[CentOS 生命周期](https://help.aliyun.com/zh/ecs/user-guide/options-for-dealing-with-centos-linux-end-of-life) |
| 共享与备份 | 仅见一个系统盘、关联快照 0。入方向可见 80，未见 443，另有管理和其他应用规则 | [主机核查](hk-preview.md)发现 80 等端口已有监听，可用内存约 1.7 GiB，部署暂缓。共享主机需原维护方确认端口、容量和停机安排，保留原业务与规则。 |
| 对象存储 | 北京、杭州各有一个普通 Bucket，清单中未见香港桶 | 未核准前沿用原资源用途。正式站准备同一目标地域内相互独立的公开素材桶与私有附件桶，测试与生产分开。 |

重新选择主机时按实际负载评估容量，核实验收与正式环境的隔离、备份可恢复性与其他应用占用。以实测确定峰值内存、镜像保留与更新空间、数据库增长、日志、临时空间、恢复副本及安全余量。优先在构建机生成镜像。媒体经对象存储或点播分发，避免占用 5 Mbps 的应用出口。单机应用和数据服务存在共同故障点，正式扩容按压测与恢复目标决定。

## DNS 变更单

操作路径为阿里云控制台 → 云解析 DNS → 公网权威解析 → `xmarching.com` → 解析设置。变更前导出当时记录至受控位置，检查对应主机的 A、AAAA、CNAME、通配符、分线路、CAA 和证书校验记录。遇到同名记录先比对归属，避免新增第二条 A 造成轮询。无需修改域名注册商或 DNS 服务器。[解析记录说明](https://help.aliyun.com/zh/dns/pubz-add-parsing-record)和[记录冲突规则](https://help.aliyun.com/zh/dns/pubz-dns-record-conflict-rules)。

**保留的邮箱记录**均为默认线路，TTL 600 秒。

| 主机 | 类型 | 记录值 | 优先级 |
|---|---|---|---|
| @ | MX | `mxbiz1.qq.com` | 5 |
| @ | MX | `mxbiz2.qq.com` | 10 |
| @ | TXT | `v=spf1 include:spf.mail.qq.com ~all` | — |
| mail | CNAME | `exmail.qq.com` | — |

**候选网站记录**仅选本次批准的阶段。线路取默认，TTL 先用 600 秒。表中的“目标 IPv4”指本次核实并通过部署验收的公网入口，不能填内网地址、网址、端口或上次机器的地址。

| 阶段 | 主机 | 类型 | 记录值 | 应答目标 |
|---|---|---|---|---|
| 原北京验收站 | 无 | — | 保持现状 | 客户域名无变化 |
| 正式 | @ | A | 正式目标 IPv4 | HTTP 与 HTTPS 均 308 到 `https://www.xmarching.com$request_uri` |
| 正式 | www | A | 正式目标 IPv4 | 官网、学堂、用户 API、支付回调 |
| 正式 | admin | A | 正式目标 IPv4 | 后台与管理 API |
| 按需 | cdn、vod | CNAME | 各产品控制台分配的目标 | 服务绑定、证书、地域和权限验收后分别启用 |

根域使用 A 以保留邮件解析。当前无需额外添加 `api`、`learn`、通配符或未核验的 IPv6 地址。证书 DNS 校验仅按签发方给出的记录名和内容添加，保留续签所需记录。若以后接入负载均衡、WAF 或 CDN，按新入口重做指向、回源和可信代理核验。

## 备案通过后通过技能启用正式域名

调用示例为“请用 $xmarching-ops 检查备案结果、当前香港主机和正式证书，预演 xmarching.com 的解析，保留全部邮箱记录”。执行人先在阿里云核对域名、企业主体、备案结果、实例公网 IP 与目标归属，确认正式数据、登录回跳、跨域、域名证书及页面已按下文预验。备案进度由客户决定，此前只做预览。

用[正式域名工具](../scripts/official-dns.mjs)处理客户阿里云账号的 `xmarching.com`。工具不处理 DNSPod，也不读取浏览器会话。没有预先授权的阿里云 CLI 配置时，在已登录的阿里云控制台逐条操作并按同样规则复核。无需把密钥交给技能。操作名见[云解析 CLI 参考](https://help.aliyun.com/zh/cli/alidns-cli-reference)。

```bash
DNS_TOOL=.agents/skills/xmarching-ops/scripts/official-dns.mjs
: "${XM_TARGET_IP:?先核对当前正式入口公网 IPv4}"
node "$DNS_TOOL" preview "$XM_TARGET_IP"
: "${XM_ALI_PROFILE:?先核对客户授权的 CLI 配置名}"
node "$DNS_TOOL" plan "$XM_TARGET_IP" "$XM_ALI_PROFILE"
```

`preview` 仅生成三条候选记录。`plan` 调用只读查询。执行前导出完整旧记录，复核授权覆盖的主机名、目标公网 IPv4、TTL、时间和撤回方案。在确认备案、证书、正式站、恢复路径和客户实际变更授权后，才可执行下列命令。命令标志是操作人声明，工具自身无法判断备案和证书状态。

```bash
node "$DNS_TOOL" apply "$XM_TARGET_IP" "$XM_ALI_PROFILE" --approved-icp-tls-and-dns
```

按 www、admin、根域依次新增尚缺的 A 记录。已一致的记录跳过。工具遇到同名地址冲突、通配指向、查询不完整或无关记录改变时停止，保留已经写入的结果。凭输出的记录编号和旧快照逐条核查，不批量覆盖或自动删除。再查公网 DNS、网站和邮箱，按文末流程收尾。若已存在指向旧机的 A 记录，转入单独的迁机变更审批。

## 域名与应用配置

在源码根目录运行。工具从生产模板生成候选内容，只输出到标准输出。用 `official` 生成正式配置。`current` 参数仅用于以现有域名演练独立容器网关。香港站候选方案使用[独立验收配置](hk-preview.md)，北京站继续使用自身网关和环境文件。

```sh
TOOL=.agents/skills/xmarching-ops/scripts/prepare-domain.mjs
node "$TOOL" official origins
node "$TOOL" official nginx
```

将审阅过的输出用于**独立发布目录**，保留前版。禁止将重定向输出直接写回输入模板。第一个输出中 `SITE_ORIGIN` 写入 Compose 配置并用于官网和学堂构建，`VITE_WEB_ORIGIN` 用于后台构建，`WEB_ORIGIN`、`APP_BASE_URL` 和 `ADMIN_ORIGIN` 写入 API 配置。第二个输出作为该发布目录中的 `deploy/nginx/production.conf`。模板按独立容器网关设计，禁止覆盖共享主机现有 Nginx 主配置。

1. 证书提前用 DNS 校验。正式站 `www` 证书覆盖 `www.xmarching.com` 和 `xmarching.com`，后台证书覆盖 `admin.xmarching.com`。香港验收站按两个现有 wangduoyu.online 域名签发。核对完整链、私钥匹配、有效期及续签重载。[域名所有权验证](https://help.aliyun.com/zh/ssl-certificate/frequently-asked-questions-on-domain-ownership-verification)
2. 保持学堂与官网同源。浏览器走 `/api`，官网 `/learn`、`/learn/` 转学堂，`/learning` 留在官网。后端与前端的 `REVALIDATE_SECRET` 一致，内网 `REVALIDATE_URL=http://web:3001/api/revalidate`，公网同名路径拒绝访问。保持 `API_ORIGIN=http://server:3000`。网关地址和 `TRUST_PROXY` 对齐。
3. 逐项核对人机验证、微信授权、OAuth 与邮件链接、OSS CORS、点播域名、支付回调、二维码、站点地图和缓存刷新。正式微信和支付宝通知分别走官网 `/api/v1/payments/notify/wechat` 和 `/api/v1/payments/notify/alipay`。在途回调仍由原有效处理方接收，禁止用浏览器重定向代替服务端接收。
4. 备案通过后在后台“备案信息”配置 `site.icp` 中真实的备案号与链接，按实际取得的公安备案信息维护对应字段。核对官网页脚、链接、语言版本和缓存。未取得的编号留空。

## 媒体与外部依赖

- [OSS 适配器](../../../../server/src/infra/aliyun-oss.ts)使用阿里云 V4 表单签名及临时下载链接。两个桶的桶级 ACL 均需私有。当前实现对公开成品单独设置对象公开读，临时对象及学生视频保持私有。若阻止公共访问策略冲突，保留私有保护，先评估私有回源并调整适配器。禁止为兼容公开素材放开整个账号或私有桶。[阻止公共访问](https://help.aliyun.com/zh/oss/user-guide/block-public-access/)
- 例如香港同地域方案可用 `STORAGE_PROVIDER=OSS`、`STORAGE_REGION=cn-hongkong`，经网络验证后服务端用 `https://oss-cn-hongkong-internal.aliyuncs.com`，浏览器用 `https://oss-cn-hongkong.aliyuncs.com`。按实际地域替换，另配两桶名与 `CDN_BASE_URL`。CORS 仅允许实际官网、后台所需来源和请求。转内地时实测该账号默认公网域名是否受限。当前签名代码使用地域默认域名，遇到限制要先适配自定义域名并重验上传、签名下载，单改 CDN 地址无效。[OSS 公网访问限制](https://help.aliyun.com/zh/oss/publicendpointforbidden-error-when-upload-object)
- 学生自我提升视频直传私有桶，单文件上限 1 GiB，即 1024 × 1024 × 1024 = 1,073,741,824 字节。生产网关常规请求上限维持 10 MiB。验浏览器预检、直传、完成确认、文件归属、越权、链接过期、撤权、超限拒绝及教师作业图片。单独检查大文件上传耗时与签名过期。北京站的模拟存储转发规则仅适用验收。
- 生产还需核准短信、邮件、点播、人机验证、翻译。当前点播及阿里云翻译适配包含新加坡地域约束，使用真实学生数据或跨地域处理前确认授权和数据范围。按[生产通道清单](../../../../docs/release.md#channels)验收，保留未获准功能的关闭状态。

## 切换与撤回

1. 冻结目标版本。区分“验收换正式”和“已有生产迁机”。前者用独立正式库，仅导入获准内容。后者先备份和隔离演练，安排停写与任务交接，同步增量并校验数据、对象、密钥、队列和索引，保持唯一写入方。
2. 先用候选配置、证书和指定 IP 做[切流前验证](access-release.md)。保留旧站和旧解析快照。若已有记录需降 TTL，先等原 TTL 到期。校验通过后按批准的记录逐项变更，检查权威 DNS、独立公共解析和不同运营商的 HTTPS，复核原有四条邮箱记录。新记录还可能受此前不存在记录的缓存影响。
3. 从真实入口复核发布清单，监控错误、延迟、登录、队列、媒体与回调。旧站保留至缓存、回调和回退窗口均结束。跨域登录需重新验证会话，不将旧 Cookie 或密钥传给新域。
4. 异常时先暂停受影响写入。初次新增且原来无网站时，仅按批准撤销本次新增记录，恢复原验收入口。迁机时先确认旧机可接管、新写入已核对，再恢复原记录值、线路与 TTL。保留两侧可处理缓存流量的安全入口，禁止双写。数据恢复另行按[运维手册](../../../../deploy/OPERATIONS.md)执行。
