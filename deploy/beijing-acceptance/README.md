# 北京验收站

官网使用 `xmarching.wangduoyu.online`，后台使用 `xmarching-admin.wangduoyu.online`。两条 A 记录指向北京主机 `49.232.229.239`。端口 80 仅处理证书验证和 HTTPS 跳转，官网和后台登录页可直接通过 HTTPS 打开。管理操作使用后台账号，个人中心使用官网账号。证书由该机现有 Certbot 定时任务续期。配置和业务数据均在 XMarching 自己的目录及 Compose 工程内。

## 当前发布与凭据

- 当前 API 为 `fba74e765ebdfb2b30eb954934d9fd8414e76586`；官网、学堂、后台为联合构建 `74b07b136ebd537e7a556941aa9ae19bda8f9beb`。current 指向 `/srv/xmarching/releases/fba74e765ebd`，源码清单 SHA-256 为 `a4112ee08f9d9d6afa4815f695509ec52a5c63153d87f29f44a796565e0381dd`。各组件 Linux amd64 摘要与来源见该目录 `RELEASE.json`，运行核验见 `RECEIPT.json`；使用 compose + upgrade，不叠加 backend-only。
- 2026-11-29 联合更新已含 Claude 的 `31a67c0` 作业重交与 `3b64cea` 档案页面，以及当前已完成的后端/后台。累计 69 项迁移，0 未完成；未运行 seed，原 5 篇文章、1 个用户保留，课程/课时仍为 0，19 个开关全关。部署不代表尚未接通的前台业务或真实外部服务已验收。
- 联合更新前备份 `xmarching-20261129T081149Z-4185170.sql.gz` 完成 SHA/gzip、隔离恢复与 43→69 升级演练，随后停旧 API/worker、迁移并更新四应用。最后两处链接修复前另备份 `xmarching-20261129T083125Z-56009.sql.gz` 并核对 SHA/gzip；仅替换 API，未重跑迁移或重建前台。临时库、账号、私有配置及传输隧道均已清理，见 `server/.local/full-plan/beijing-69-*`。
- 联合更新为分步行为升级（C）；历史迁移和新 worker 已越过旧 API 的回切边界，按前滚修复处理。最终小补丁仅改年鉴跳转、搜索故障回退首页，依赖/schema/前台不变。必要源码、最近 3 份数据库备份与仍需的镜像层保留；11 月 8 日的旧镜像压缩包已在 11 月 29 日支持维护中删除。
- `/srv/xmarching/shared/acceptance.env` 和 `access.txt` 仅 root 可读。前者是运行配置，后者只含验收人员需要的入口与账号。验收时已完成管理员首次改密，交接卡中为可登录的当前密码。前台验收账号使用测试邮箱，与注册协议及真实用户资料分开。交接卡只列官网测试账号和后台管理账号。
- 宿主 Nginx 的专属站点为 `/etc/nginx/sites-available/xmarching-acceptance`，共用片段为 `/etc/nginx/snippets/xmarching-acceptance.conf`。两个域名都关闭 HTTP Basic 验证。曾通过浏览器验证的访客再次打开页面时，响应会清除旧的 `xm_qa` Cookie。上传由应用发放签名，私有文件由对象存储验证访问权限。
- `init-credentials.py` 仅用于首次创建全套凭据，拒绝覆盖已有配置。`create-member.cjs` 在明确的北京验收环境内创建一个合成访客，只从标准输入读密码。密码卡、数据库导出和密钥保存在受限目录。
- 源码、依赖清单与操作配置各自校验。数据库、Redis、搜索和拦截邮件服务没有对外发布的监听端口。官网、后台、API、文件服务只经宿主回环地址接入 Nginx。这里的测试提供方仅用于验收。正式生产启动继续使用项目的生产校验和真实服务。

## 维护操作

官网/学堂联合更新时，使用同一提交构建 frontend.Dockerfile 的 web、learn、admin 三个目标；后端小补丁可沿用已核验的前台镜像，在发布目录的 compose 与 RELEASE.json 中明确固定各自版本。学堂进程 3081 只映射宿主回环 18314。新网关只将 `/learn` 与 `/learn/` 转给学堂，`/learning` 保留官网。联合更新不叠加 backend-only.override.yml；先确认四个应用健康，再执行 Nginx 配置检查/重载与 current 切换。当前网关已生效，实际版本以上方发布记录为准。

从 23 项迁移的旧 API 升级时，先完成备份与目标库核验，再停止旧 server（同进程含 worker），执行迁移并立即启动新 API。赛事收藏会搬到 follows 并收窄原字段，旧进程不能在此期间继续写入；迁移后按前滚修复处理，不直接回切旧 API。新增任务调度也不兼容旧 worker。课程 JSON null 由迁移 43 归一为空数组，已有技能数组保留。共享 Nginx 上限 210 MiB 为 200 MiB 作业上传预留 multipart 开销；实际文件用途、大小与私有访问仍由后端限制。

以下命令在北京主机的受限管理会话中运行，按实际发布目录设置版本，不要将读取到的密钥输出到终端日志。

```sh
release=fba74e765ebd
base=/srv/xmarching/releases/$release
dc() {
  sudo -n env RELEASE_ID="$release" docker compose \
    --env-file /srv/xmarching/shared/acceptance.env -f "$base/ops/compose.yml" -f "$base/ops/upgrade.override.yml" "$@"
}
dc ps -a
sudo -n sh -c 'cd "$1/source" && sha256sum --quiet -c SOURCE.sha256' sh "$base"
dc logs --tail 40 init
```

更新时先生成不可变提交的源码清单和 Linux amd64 镜像，核对标签、平台、摘要和磁盘容量。先用仓库工具备份数据库并验证，自有文件桶和密钥环也进入受限备份；判断迁移是否要求停止旧写入进程。验收环境叠加 `upgrade.override.yml` 禁用默认 seed，显式执行 `dc run --rm --no-deps -T init pnpm db:migrate < /dev/null`，然后 `dc up -d --no-deps --pull never server web learn admin < /dev/null`。应用健康、Nginx 检查和公网验收通过后原子切换 `current`。仅复用旧官网的发布才使用 backend-only，不能用于本次联合版本。

```sh
sudo -n env RELEASE_ID="$release" bash "$base/source/deploy/backup-mysql.sh" \
  /srv/xmarching/shared/acceptance.env "$base/ops/compose.yml" /srv/xmarching/backups
```

**本轮 API 只支持前滚修复，不支持盲回切。** 除迁移收窄字段外，新增作业、年度回顾、学堂订单定时任务也不兼容旧 worker；旧镜像保留不等于回切验收通过。

2026-11-29 支持维护清理了 5 个无引用旧发布、旧应用镜像/压缩包和 5 份被新快照覆盖的数据库备份，释放约 663 MiB；根卷可用约 1.95 GiB（2,089,152,512 字节）。保留最近 3 份数据库备份和唯一媒体备份，SHA/gzip 与健康通过，见 `server/.local/full-plan/beijing-support-cleanup.log`。未动其他项目或数据卷。普通更新预留 0.5–1 GiB，依赖大改预留 1.5–2.5 GiB；建议系统盘扩 40 GiB 至 80 GiB、保持至少 5 GiB 空余，详见[账号与空间清单](../../docs/handoff/backend-accounts-checklist.md)。临时 registry 和回环 SSH 通道均已关闭。

邮件验证流转至隔离 Mailpit，管理员可经 SSH 查看验收收件箱；短信测试不向运营商发信。线上支付关闭，后台打开配置页即可核对当前状态。正式放开前的业务、资质与供应商验收见[甲方清单](../../docs/handoff/client-launch-checklist.md)。

## 当前访问实测

联合候选 42 项 HTTPS 检查通过，覆盖官网、学堂、后台及 JS/CSS、公开接口、开关和管理员登录后读取/退出；最终 API 补丁再核对 8 项健康、权限和登录读取检查。机构开关关闭时目录页 404、品类 API 403 为预期；不存在的节目/人物列表页未计作通过。浏览器确认官网首页、学堂入口及课程筹备空状态、后台登录表单，三页控制台无错误；后台首次导航超时后读取现有标签确认表单，未重提操作。证据为 `beijing-69-http.json`、`beijing-69-final-http.json` 和 `beijing-69-browser.log`。真实供应商、微信真机、媒体负载及尚未接通的前台业务仍待对应验收。

## 首次部署时的验收记录

首次部署使用过一层浏览器访问密码，下表记录的是当时的结果。北京时间 2026 年 11 月 9 日凌晨，`255f0e077691` 通过以下检查。官网、后台和 API 的 Linux amd64 镜像均带这次源码清单的版本标签。两个域名的证书 SAN 均已核对，本次证书有效期至 2027 年 2 月 6 日 UTC。

| 检查 | 实测结果 |
| --- | --- |
| 外网入口 | 两个域名的 A 记录均为北京 IP。HTTP 返回 308，HTTPS 匿名访问返回 401。持有入口密码后，两站首页、JS 和 CSS 从外网取回成功，页面带 noindex。官网拒绝管理 API，后台只放行管理接口及所需的公开配置和国家列表。不存在的官网页面返回 404。 |
| 内容 | 官网有两张轮播，三篇资讯和两篇学习资料。五篇中英文详情、图片、文章至赛事和基地的三条 CMS 关联及人物正文至名人堂的链接均可打开。“巡游”可以搜到当届报道。 |
| 账号和存储 | 合成访客可登录并读取概览、地址、通知、订单、报名、收藏和留言。管理账号已改掉初始密码并重新登录，可读取文章列表和上传一张独立测试图片。上传需验收会话及有效签名，文件由后端完成校验，匿名请求无法取回网站图片。 |
| 支付与服务 | 报名和订单接口均返回 `OFF` 且方式列表为空。邮件仅投递至项目内部 Mailpit；数据库、搜索、Redis 和邮箱管理界面均未发布宿主端口。 |
| 备份 | 数据库快照 `xmarching-20261108T182724Z-1390523.sql.gz` 已在独立库还原，核对 16 项成功迁移、68 张表、5 篇已发布文章、3 条启用关联和 1 个合成用户。媒体归档 `xmarching-media-20261108T182812Z.tar.gz` 中的 14 个对象逐一通过长度和 SHA-256 校验。当时两份归档均位于北京机 `/srv/xmarching/backups`；11 月 29 日旧数据库快照已由最近 3 份替代，媒体归档保留。异机容灾由正式运营方落实。 |

首次部署曾保留旧镜像压缩包 `1212720981e0-images.tar.gz`；它已于 2026-11-29 清理，不能再作为恢复来源。现有恢复资料和容量以上方维护记录为准。
