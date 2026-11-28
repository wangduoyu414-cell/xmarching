# 北京验收站：地基模块更新

2026-11-28。**代码完成**：身份/范围角色、分层策略、运营台和事件/每日指标核心已提交。**本地流程完成**：模块报告所列测试与后台浏览器检查通过。**北京运行验证完成**：本报告所列迁移、健康、接口与页面检查通过。**外部平台实测**：本轮仍为 MOCK，不代表内容安全、微信、支付、TRTC 等供应商已验收。学校、其他领域事件与搜索扩展另行推进，不据此把整个计划标为完成。

## 发布候选与隔离

- API、后台：`4e54561ba73d32a7ec11a128b9a34141e00c19c3`，Linux amd64；源码来自该 Git 提交的 archive，1400 个受跟踪文件。未打包 Claude 工作区改动、`.env` 或本地凭据。
- 官网：复用 `57c4f1a9087370b360f883d9b7465bcb013dab9f` 已验收镜像，未重建或重启。
- 当前目录：`/srv/xmarching/releases/4e54561ba73d`；`SOURCE.sha256` 摘要 `fc762923fbfea5aea2e9be363f69edf643d0fd81874da9939f7a7a0967177c79`。运行组合由 `ops/compose.yml`、`upgrade.override.yml`、`backend-only.override.yml` 固定。
- 源码采用旧版只读文件硬链接加增量覆盖，覆盖时先解除目标链接；更新后两版完整源码校验均通过。旧目录和镜像保留。
- 两个新镜像平台摘要分别为 API `sha256:5454e0e6168281e83b255fede10a67b2f529687e2e714f94ffd657fa7fda938a`、后台 `sha256:112758b994545734031598b22f5d36ffbeca70ddfce07f10efd073138125ed3e`。官网仍为 `sha256:dd62ed11ef762e26e7f48e3a67e7ca6a902ef1ef34935347c3c2eba427c232a1`。
- 北京使用 containerd snapshotter，运行 image ID 是平台 manifest 摘要。第一次校验错误地与 config 摘要比较，脚本在迁移前停下；确认 Docker 存储驱动和 RepoDigests 后修正，未重复产生发布副作用。索引、平台、配置三种摘要各自保存在 `RELEASE.json`。

## 备份、迁移和数据

先执行仓库备份脚本，产物 `/srv/xmarching/backups/xmarching-20261128T115322Z-352667.sql.gz`，gzip 与 SHA-256 均通过。该轮快照未另做恢复演练；上一轮独立恢复记录不能替代这轮快照恢复证据，后续加固阶段补验。

显式执行 `dc run --rm --no-deps -T init pnpm db:migrate < /dev/null`，五项迁移均成功：`ecosystem_foundation`、`identity_defaults`、`policy_audit_locks`、`operations_center`、`activity_metrics`。累计完成 23 项，未完成 0 项。没有执行 seed。迁移前后均为文章 5、用户 1，报名/订单/乐团/课程/课时均 0。新功能 19 项全关，没有制造真实业务指标。

只切换 `server admin`，官网保持原容器。健康检查确认 MySQL、Redis、搜索和对象存储均正常；新版后台 JS/CSS 返回 200。公网验证后再原子切换 `current`。没有修改其他主机项目、运行凭据或正式环境。

## 验收证据

| 检查 | 结果 |
| --- | --- |
| 官网首页、学习介绍页、旧课程列表、健康接口 | HTTP 200；日场官网与后台登录页在实际浏览器打开 |
| 个人中心、身份快照、后台会话及指标未登录访问 | HTTP 401 |
| 功能目录 | 19 项，enabled 全为 false |
| 原有管理员登录与退出 | 200 / 204；未改密码、角色或账号 |
| 登录后功能目录、策略键、运营摘要 | 200 |
| 北极星、角色、同期群指标 | 200；available=false，明确为空数据 |
| 容器镜像、平台、提交标签 | 与冻结候选一致 |

HTTP 检查首次登录因探针遗漏 `X-Requested-With` 被 CSRF 拒绝 403；补齐项目要求的请求头后整套通过，没有放宽服务端校验。浏览器首次导航超时后重新读取实际标签页，已正确显示登录页；不是重复提交。临时验收标签页已关闭。

可复核本地日志位于 `server/.local/full-plan/`：`beijing-4e-{api,admin}-build.log`、`beijing-4e-backup-verified-root.log`、`beijing-4e-pull-resume.log`、`beijing-4e-migrate.log`、`beijing-4e-up.log`、`beijing-4e-http.json`、`beijing-4e-finalize.log`、`beijing-4e-cleanup.log`。首次失败保留在 `beijing-4e-pull.log`、`beijing-4e-http.log`。这些本地产物忽略提交；提交内保存本报告和维护步骤。

## 回切与后续限制

独立审查绑定提交 `4e54561ba73d32a7ec11a128b9a34141e00c19c3` 对比 `57c4f1a9087370b360f883d9b7465bcb013dab9f`：五项迁移只添加模型/字段/默认配置，467 个旧 OpenAPI 操作未删除或改变；无源代码阻断。运行层仍有两项回切限制：播放 Redis 凭据由裸 token 改为结构化记录，旧会话需重新播放；新版本注册 `ops.dailyDigest`、`analytics.daily` 定时任务，旧 worker 不认识这些任务。**不能直接盲回切旧 API**；优先保留新 API、回切后台或前滚修复。

根卷剩余约 512 MiB；本轮按缺失镜像层和源码增量计算空间，未上传全量镜像包，未删除其他项目数据。后续每次发布都需重新计算空间并先备份。临时 registry 仅监听本机回环，传输经 SSH 反向回环端口，结束后关闭并检查。正式上线、真实供应商和完整灾备验收仍单独记录。
