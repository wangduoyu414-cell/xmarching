# 后端交接单：P0

- 日期：2026-10-31
- 对应代码版本：当前目录尚无 Git，未创建提交。文件哈希见 `backend-P0-evidence.json`。
- 状态：P0 基础功能及 A0-1 至 A0-12 本地验收通过；生产供应商适配、后续业务期次和上线未完成。

## 完成的内容

- `server/` NestJS 12 + TypeScript strict 工程、固定版本依赖、ESLint/Prettier、Jest/supertest、运行与检查脚本。
- 全部 61 张表、57 个枚举、文档声明的唯一约束和索引、初始 MySQL 迁移；Schema 与文档字段逐条覆盖检查通过。已在独立开发库和测试库实际迁移，核对开发库为 61 张业务表。
- 响应包装、完整错误码、嵌套校验、请求 ID、日志脱敏、分页/排序白名单、ULID、事务序列号、语言回落、decimal.js 金额换算、Redis 幂等/限流/标签缓存、乐观锁/软删除辅助函数、审计。
- 用户/管理员独立 JWT 与 Cookie、刷新轮换和重放检测、CSRF、权限装饰器；用户注册/登录仍属 P1。
- 管理员登录、失败锁定、TOTP、强制改密、me/refresh/logout；管理员与角色管理、密码/TOTP 重置、管理员回收站/恢复、审计查询。管理员与角色关键写入和审计同事务；权限每请求读取。
- P0 健康检查、站点最小接口；21 个路径、27 个操作的 OpenAPI，含实际响应包装与认证定义。
- 14 语言、13 币种、249 ISO 国家/地区、7 角色、23 配置项和初始管理员的幂等种子程序；真实数据库重复导入通过，已有配置修改得到保留。
- 第三方接口与 MOCK，SMTP/Mailpit、S3/MinIO 协议实现；BullMQ 任务目录、notify.deliver/revalidate.web 处理器。后续期次任务未激活。
- 本地 Compose、MinIO 公私桶初始化、Dockerfile、CI 示例、环境模板和启动说明。

## 未完成或部分完成

1. 本轮验收为本地开发环境。真实支付、短信、翻译、汇率、点播供应商调用及生产部署未验收。
2. CI 文件仍为示例，未发布到 GitHub 工作流；没有 Git 提交、推送、PR 或发布。
3. 生产短信、汇率、翻译、点播适配器未接入；MOCK 点播不等于真实上传/转码/播放。相关选择记录在问题清单。
4. 全站限流/后台登录阈值使用规格默认值，后台动态修改字段尚无契约。其他业务配置默认值已入种子。
5. P1–P3 业务模块尚未开发；P4 三方登录/在线支付需补资质和细则；P5 未部署。

## 与文档不一致或待明确的地方

见 `backend-questions.md`。主要是未写明类型的技术映射、管理员创建/角色关联 DTO、roles 的非内容表删除语义、开发 Cookie Secure、P0 最小 SiteConfig、权限直接查库、后续任务未启动、尚未指定的生产供应商。原始规划文件未修改。

## 验收用例结果

| 用例 | 状态与证据 |
|---|---|
| A0-1 | 通过：Compose 启动完成；实际健康接口 200，db/redis/search/storage 均 ok；存储缺失时也验证返回 503 |
| A0-2 | 通过：HTTP 404 标准错误结构 |
| A0-3 | 通过：HTTP 500 无内部详情；多行错误仅记录栈帧 |
| A0-4 | 通过：嵌套字段 contact.phone 校验错误路径 |
| A0-5 | 通过：真实 MySQL 下首次登录强制改密，改密后 me 返回全部权限；既有会话在角色变更后即时失去权限 |
| A0-6 | 通过：5 次密码失败锁定、正确密码也被锁定、真实 TOTP 启用和登录、票据只使用一次；安全回归保持通过 |
| A0-7 | 通过：6 个 USD 价格、JPY、KRW 四舍五入、固定价向量 |
| A0-8 | 通过：zh-HK、en-GB、pt-BR、非法语言、回落链与权重 |
| A0-9 | 通过：真实 Redis 下同 key 同 body 只执行一次，不同 body 冲突，并发处理中请求被拒绝 |
| A0-10 | 通过：实际容器 Swagger HTTP 200；OpenAPI 导出成功，21 路径、27 操作且引用校验通过 |
| A0-11 | 通过：真实数据库重复导入不重复，保留已编辑配置 |
| A0-12 | 通过：进程内 HTTP 校验缺失标识、恶意 Origin、允许 Origin；后台身份域不能被路径大小写绕过 |

执行命令与结果：

- `pnpm exec prisma validate`：通过。`prisma format`、`prisma generate`、迁移 SQL 生成及真实 `pnpm db:migrate` 均通过。
- `pnpm exec tsc --noEmit`：通过，包含测试源码。
- `pnpm lint`：通过。
- `pnpm test`：6 个测试套件、34 项通过，0 项跳过；不包含真实依赖 e2e。
- `pnpm build`：通过；Linux ARM64 Docker 镜像中的同一构建也通过。
- `pnpm openapi:export`：通过，写入 `contracts/openapi.json`。
- 原生 argon2id 哈希/验证与 HS256 JWT 签发/验证：通过，未输出测试密钥。
- `docker compose --env-file server/.env -f deploy/docker-compose.yml up -d --wait --wait-timeout 180`：通过，公私桶初始化完成，服务健康。
- `pnpm test:e2e`：宿主机 12/12 通过；Linux ARM64 容器内独立执行同一套测试也为 12/12，均无跳过。
- MinIO 实测签名上传、对象信息、范围读取、下载、删除；公开对象匿名 200、私有对象匿名 403。
- BullMQ 经 Redis 实际投递到 Mailpit，数据库记录 SENT，并核对邮箱收到测试邮件；前端刷新回调携带共享密钥且标签去重。

首次依赖构建授权配置、Jest 的 ESM/VM 运行方式和类型检查失败已修正；最后成功命令的范围如上，未把早期失败计为通过。

## 本轮环境与修复

- 用户明确授权安装 Docker Desktop 并本地验收。已安装 Docker Desktop 4.97.0，Engine 29.9.2、Compose 5.6.1；未连接 Docker 账号。所有服务只绑定本机回环地址。
- 本机原有 MySQL 占用 3306，项目使用独立容器和宿主机 3307，未操作原实例。开发库 `xmarching` 与验收库 `xmarching_test` 分离。
- 修复初始化密码生成长度超过 64 字符，以及管理员回收站查询忽略 `deleted=true`；实际删除、失效会话、回收站和恢复为禁用状态均通过。
- 原 MinIO 官方镜像实际返回 401，改为从 [上游安全修复版本](https://github.com/minio/minio/releases/tag/RELEASE.2025-10-15T17-29-55Z) 的固定提交构建；仅用于本地开发，保留许可证。
- 后端首次镜像构建出现下载超时，已降低并发、延长单次超时并添加 pnpm 缓存后构建成功。Docker Hub 临时 EOF 在确认认证接口恢复后拉取成功。
- Prisma 自动安全检查拒绝 `migrate reset --force`，未执行重置。验收已改为 `migrate deploy` 和每轮唯一测试账号/角色；第二轮在保留上一轮数据的情况下成功。专用 Redis DB 15 会清空，MySQL 测试数据保留。
- Linux 可选 `msgpackr-extract` 原生加速安装有警告；纯 JS 路径的真实 BullMQ 邮件及回调验收通过，未以安装系统编译工具作为前提。

## 独立建议审查

按 AGENTS.md 第 13 条，进行了只读安全建议审查。发现并修复：后台身份域受路径大小写影响、旧凭据 MFA 票据可用、MFA 绕过后续锁定、多行异常日志泄密、关键写入与审计不原子。复核在限定五项范围内无遗留实质问题，并执行两套九项回归通过。复核使用替身数据库/进程内 HTTP，不是实际 MySQL 行锁与并发证明，也不是上线门禁。

## 前端需要知道的事

- 启动和 DTO 见 `server/README.md`；接口依据是 `contracts/openapi.json` 与原接口规格。
- 已生成本机 `server/.env`（权限 0600）和初始管理员。用户名、随机密码在该文件中；首次登录必须改密。不要发送或提交 `.env`。
- MOCK 人机验证票据 `dev-pass`；14 种语言中启用前 8 种。
- `/site` 的功能开关来自规划默认值，不代表 P1–P3 接口已经实现；前端暂时继续使用这些业务模块的 Mock。
- 联调入口：`http://localhost:3000/api/docs/`；健康检查 `http://localhost:3000/api/v1/health`；测试邮箱 `http://localhost:8025`。
- 未改动前端、原始规划；未提交、推送、创建 PR、连接新账号或发布到远程。开发容器保持运行。

## 下一步

下一期为 P1：用户账号、多语言内容与翻译、会员、商品展示、搜索。生产服务商选择和适配仍见问题清单，不以本地 MOCK 成功替代。
