# 北京验收站

官网使用 `xmarching.wangduoyu.online`，后台使用 `xmarching-admin.wangduoyu.online`。两条 A 记录指向北京主机 `49.232.229.239`。端口 80 仅处理证书验证和 HTTPS 跳转，官网和后台登录页可直接通过 HTTPS 打开。管理操作使用后台账号，个人中心使用官网账号。证书由该机现有 Certbot 定时任务续期。配置和业务数据均在 XMarching 自己的目录及 Compose 工程内。

## 当前发布与凭据

- 当前 API 与后台发布为 Git 提交 `4e54561ba73d32a7ec11a128b9a34141e00c19c3`，目录 `/srv/xmarching/releases/4e54561ba73d`。源码清单 SHA-256 为 `fc762923fbfea5aea2e9be363f69edf643d0fd81874da9939f7a7a0967177c79`。官网镜像继续使用 `57c4f1a90873`；三个 Compose 文件共同固定实际组合，`RELEASE.json` 分别记录镜像来源。详见 [地基发布证据](../../docs/handoff/backend-beijing-foundation-2026-11-28.md)。
- 包含完整草案接口、身份、分层策略、运营台与每日指标核心；这次执行五项增量迁移，累计 23 项。未运行安装 seed；原有 5 篇文章、1 个用户保留，19 个新功能开关全关。官网已部署的日场与 11 月页面保持在已提交版本，未带入 Claude 的工作区改动。
- 上一版本 `9c308d880f6a` 是历史源码清单标识，不是 Git 提交号。旧目录和镜像保留。新版本可能写入新增枚举值；回切旧 API 前须核对新报名、收藏、文件用途及投票数据的兼容性，否则保留新版 API，回切前端或前滚修复。
- `/srv/xmarching/shared/acceptance.env` 和 `access.txt` 仅 root 可读。前者是运行配置，后者只含验收人员需要的入口与账号。验收时已完成管理员首次改密，交接卡中为可登录的当前密码。前台验收账号使用测试邮箱，与注册协议及真实用户资料分开。交接卡只列官网测试账号和后台管理账号。
- 宿主 Nginx 的专属站点为 `/etc/nginx/sites-available/xmarching-acceptance`，共用片段为 `/etc/nginx/snippets/xmarching-acceptance.conf`。两个域名都关闭 HTTP Basic 验证。曾通过浏览器验证的访客再次打开页面时，响应会清除旧的 `xm_qa` Cookie。上传由应用发放签名，私有文件由对象存储验证访问权限。
- `init-credentials.py` 仅用于首次创建全套凭据，拒绝覆盖已有配置。`create-member.cjs` 在明确的北京验收环境内创建一个合成访客，只从标准输入读密码。密码卡、数据库导出和密钥保存在受限目录。
- 源码、依赖清单与操作配置各自校验。数据库、Redis、搜索和拦截邮件服务没有对外发布的监听端口。官网、后台、API、文件服务只经宿主回环地址接入 Nginx。这里的测试提供方仅用于验收。正式生产启动继续使用项目的生产校验和真实服务。

## 维护操作

官网/学堂联合更新时，使用同一提交构建 frontend.Dockerfile 的 web、learn、admin 三个目标；学堂进程 3081 只映射宿主回环 18314。新网关只将 `/learn` 与 `/learn/` 转给学堂，`/learning` 保留官网。联合更新不叠加 backend-only.override.yml；先确认四个应用健康，再执行 Nginx 配置检查/重载与 current 切换。新配置已入库不代表已在北京生效，实际版本以上方发布记录为准。

从 23 项迁移的旧 API 升级时，先完成备份与目标库核验，再停止旧 server（同进程含 worker），执行迁移并立即启动新 API。赛事收藏会搬到 follows 并收窄原字段，旧进程不能在此期间继续写入；迁移后按前滚修复处理，不直接回切旧 API。新增任务调度也不兼容旧 worker。课程 JSON null 由迁移 43 归一为空数组，已有技能数组保留。共享 Nginx 上限 210 MiB 为 200 MiB 作业上传预留 multipart 开销；实际文件用途、大小与私有访问仍由后端限制。

以下命令在北京主机的受限管理会话中运行，按实际发布目录设置版本，不要将读取到的密钥输出到终端日志。

```sh
release=4e54561ba73d
web_release=57c4f1a90873
base=/srv/xmarching/releases/$release
dc() {
  sudo -n env RELEASE_ID="$release" WEB_RELEASE_ID="$web_release" docker compose \
    --env-file /srv/xmarching/shared/acceptance.env -f "$base/ops/compose.yml" -f "$base/ops/upgrade.override.yml" \
    -f "$base/ops/backend-only.override.yml" "$@"
}
dc ps -a
sudo -n sh -c 'cd "$1/source" && sha256sum --quiet -c SOURCE.sha256' sh "$base"
dc logs --tail 40 init
```

更新时先生成下一版本的完整源码清单和 Linux amd64 镜像，核对镜像标签、平台与摘要后载入北京。用仓库备份工具另存数据库，自有文件桶和密钥环也要进入受限备份。确认新版本迁移与回切兼容后，使用新的 `release` 与对应 Compose 文件，先 `dc run --rm --no-deps -T init pnpm db:migrate < /dev/null`，本轮只执行 `dc up -d --no-deps --pull never server admin < /dev/null`；只有官网新版本已提交并完成联调时才更换官网镜像。已有验收环境必须叠加 `upgrade.override.yml`，以关闭安装 init 的默认 seed；复用官网时还必须叠加 `backend-only.override.yml` 固定官网镜像。迁移只在备份校验后显式执行。应用健康且公网检查通过后原子切换 `current`。更新后应检查两个页面能匿名打开，未登录访问管理数据和个人中心 API 应返回 401。旧版本的目录和镜像可用于回切，涉及不兼容迁移时应使用已核验的独立恢复数据与对应密钥。

```sh
sudo -n env RELEASE_ID="$release" bash "$base/source/deploy/backup-mysql.sh" \
  /srv/xmarching/shared/acceptance.env "$base/ops/compose.yml" /srv/xmarching/backups
```

**本轮 API 不支持直接盲回切到 57 版。** 播放凭据的 Redis 格式已变更，旧播放会话需重新播放；新注册的 `ops.dailyDigest`、`analytics.daily` 定时任务，即使功能关闭也可能被旧 worker 取走。优先保留新 API、回切后台或前滚修复；确需回切 API，先核对播放缓存和任务调度兼容，再执行。旧镜像和旧目录保留不等于回切验收通过。

本轮北京根卷只余约 512 MiB；后续发布前重新计算新增镜像层、源码及备份空间，不删除其他项目的文件、镜像或卷。临时镜像 registry 仅通过回环 SSH 通道传输，结束后关闭。

邮件验证流转至隔离 Mailpit，管理员可经 SSH 查看验收收件箱；短信测试不向运营商发信。线上支付关闭，后台打开配置页即可核对当前状态。正式放开前的业务、资质与供应商验收见[甲方清单](../../docs/handoff/client-launch-checklist.md)。

## 当前访问实测

独立公网请求在没有 Cookie 或浏览器凭据时访问官网、首页照片和后台登录页，均返回 HTTP 200。管理员文章列表、后台身份接口与个人中心接口对未登录请求返回应用的 401，响应没有浏览器密码挑战。官网账号和管理账号分别完成登录、读取会话和退出。旧的浏览器 Cookie 会在下次请求时过期；私有对象仍拒绝匿名读取。

## 首次部署时的验收记录

首次部署使用过一层浏览器访问密码，下表记录的是当时的结果。北京时间 2026 年 11 月 9 日凌晨，`255f0e077691` 通过以下检查。官网、后台和 API 的 Linux amd64 镜像均带这次源码清单的版本标签。两个域名的证书 SAN 均已核对，本次证书有效期至 2027 年 2 月 6 日 UTC。

| 检查 | 实测结果 |
| --- | --- |
| 外网入口 | 两个域名的 A 记录均为北京 IP。HTTP 返回 308，HTTPS 匿名访问返回 401。持有入口密码后，两站首页、JS 和 CSS 从外网取回成功，页面带 noindex。官网拒绝管理 API，后台只放行管理接口及所需的公开配置和国家列表。不存在的官网页面返回 404。 |
| 内容 | 官网有两张轮播，三篇资讯和两篇学习资料。五篇中英文详情、图片、文章至赛事和基地的三条 CMS 关联及人物正文至名人堂的链接均可打开。“巡游”可以搜到当届报道。 |
| 账号和存储 | 合成访客可登录并读取概览、地址、通知、订单、报名、收藏和留言。管理账号已改掉初始密码并重新登录，可读取文章列表和上传一张独立测试图片。上传需验收会话及有效签名，文件由后端完成校验，匿名请求无法取回网站图片。 |
| 支付与服务 | 报名和订单接口均返回 `OFF` 且方式列表为空。邮件仅投递至项目内部 Mailpit；数据库、搜索、Redis 和邮箱管理界面均未发布宿主端口。 |
| 备份 | 数据库快照 `xmarching-20261108T182724Z-1390523.sql.gz` 已在独立库还原，核对 16 项成功迁移、68 张表、5 篇已发布文章、3 条启用关联和 1 个合成用户。媒体归档 `xmarching-media-20261108T182812Z.tar.gz` 中的 14 个对象逐一通过长度和 SHA-256 校验。两份归档都位于北京机 `/srv/xmarching/backups`，异机容灾由正式运营方落实。 |

服务器存有上一个验收构建的三个应用镜像压缩包，路径为 `/srv/xmarching/rollback/1212720981e0-images.tar.gz`，同目录附 SHA-256。归档后北京机根卷可用空间约 4.9 GiB。正式承载视频或增加备份保留期前，需要确认外部存储及扩容预算。
