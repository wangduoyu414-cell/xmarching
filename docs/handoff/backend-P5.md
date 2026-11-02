# P5 部署与维护交接

> 本文保留初次交付证据。后续本地官网/后台镜像与启动接法见 [LOCAL-FULLSTACK.md](../../deploy/LOCAL-FULLSTACK.md)，最新实际运行状态见 [backend-checkpoint.md](backend-checkpoint.md)。前端页面开发仍由 Claude 负责。

已完成本轮后端可交付的部署模板、维护工具与本地验收；没有部署生产，没有改变正式账号、密钥或证书信任。完整操作步骤见deploy/OPERATIONS.md。

## 交付

- 保留已有多阶段Docker构建、node用户运行；新增生产Compose示例（不可变镜像、依赖私网、显式迁移、就绪检查、日志轮转、只读应用容器）。前端镜像由Claude交付，模板没有修改apps/或packages/。
- Nginx：www的/api转后端，其余到3001；admin的/api/admin转后端，其余到3002。配置HTTPS/HSTS/gzip，覆盖不可信转发头，隔离后台API与MOCK/Swagger入口。后端TRUST_PROXY只接受显式IP/CIDR或loopback，默认不信任代理。
- server/.env.production.example与deploy/.env.production.example分开应用与基础设施权限，不含凭据。生产启动拒绝HTTP公共来源、演示种子与MOCK。真实供应商未适配时模板故意不能启动，不能切development绕开上线门槛。
- 每日备份脚本与全新隔离库恢复脚本，校验压缩完整性与SHA-256；拒绝业务库名与已有恢复库。SQL导入只使用拥有新库权限的临时账号，禁用mysql客户端命令和LOCAL INFILE；退出时删除账号。输出权限受umask077限制，不自动删除备份。
- 加密轮换工具默认只读，--apply才改写会员证件、TOTP和待投递通知；兼容会员版本独立存列、其他字段版本包含在密文内的不同存法，分页及原密文/版本比对避免覆盖并发写入。未轮换本地现有密钥。
- 运维手册包含发布/回滚、备份与恢复、对象存储/队列对账、日志/Sentry/告警、搜索重建、手工汇率锁定及密钥保留。

## 执行证据

- P5代理/环境/密钥轮换与基础HTTP/配置测试：3套30项通过（p5-unit-1.log）；会员存储格式修正后针对性单元3项通过（p5-unit-rotation-fixed.log），真实MySQL三种密文轮换回归1项通过（p5-rotation-e2e.log，合成数据在测试库事务内最终回滚）。类型、全后端lint/格式、OpenAPI导出、契约5项通过。未改开发数据库密钥。
- Compose `config --no-env-resolution --quiet`通过，生产.env实际文件尚未提供，未假称完整生产预检。
- Nginx 1.30.6（digest `sha256:0e52bd054126cdc040b1276c0af347aeb02a41b9cfe305d6094767ac30e97949`）配置检查及实际TLS请求通过。使用仅存.local的临时自签证书，通过curl --cacert和正确SNI校验，没有-k或安装系统信任。验证308跳转、HSTS、gzip、真实后端health、管理员未登录401、跨域入口404，以及伪造转发头被覆盖。前端路由用两个临时HTTP占位服务验证，不代表前端页面验收。临时容器已清理；正式3000/3001/3002端口未改变。
- 从本地开发库实际mysqldump到server/.local/backups，并恢复到全新xmarching_restore_p5nov1：64表、10个成功迁移、14种语言、23配置、4演示作品读取正常。原开发库未覆盖。向业务库恢复被拒绝（exit2），重复覆盖已有隔离库被拒绝（exit1），原恢复数据仍在；p5-backup.log、p5-restore.log、p5-restore-guards.json记录结果。
- 备份与恢复库留在本机供复核；备份没有上传外部，没有修改实际定时任务或生产存储。生产备份加密/异地保存、域名证书续期、Sentry/告警账号和服务器故障演练需要正式环境授权与资源。

## 复核修正

自查修正会员密文版本存列差异，并加入真实存储回归。独立限定复核发现仅限制目标库名不能阻止SQL内部USE切库，已改为新库权限的临时导入账号；具体边界复验见p5-restore-final-results.json。脚本/模板属于本地交付，没有在正式数据库运行。

修正后正常备份恢复到xmarching_restore_p5safe成功（64表/10次迁移）；无破坏的USE xmarching探针收到权限拒绝，客户端命令探针被禁用，两次失败均清理临时账号，原业务库迁移记录保持10条。最后核对临时账号数量为0。独立静态复核确认原发现关闭，脚本SHA-256为d01fba75d44d53f9e22516035a233778301cb8903ecf016042b3114cb8013984。

## 最终本地运行版本

- 代码提交：`2466441518ddc253d759f24c65cdb90274a3193f`。只从该提交的server归档构建，没有包含工作区前端改动；后续交接记录提交不改变此运行候选。
- 镜像：`xmarching-backend:2466441`，本地镜像ID `sha256:82381dd3346291fe722a7b1d9a67943d0f51cb394d50d3f432663fb280b8a3b6`；容器revision标签与完整提交号一致。
- 3000端口已更新，容器healthy；db/redis/search/storage均ok。实时Swagger的paths/components与该提交contracts/openapi.json一致：301路径、395操作、646 schema。首页4作品、当前投票、4条榜单数据正常。证据：p5-image-build.log、p5-local-update.log、p5-final-live.json。
- 当前容器内`pnpm keys:reencrypt`只读执行exit0：会员密文检查2条、outdated0、updated0；管理员TOTP及待投递密文当前均0条。未改变密钥或数据；p5-key-dry-run.log。合成三类数据的实际改写已由隔离测试事务验证。

## 仍需上线负责人完成

真实供应商适配与账号、域名/服务器、企业资质、协议法务文本、前端完整联调、生产凭据/证书与备份目标。后端的本地MOCK交付不等于网站已经可对公众收费运营。
