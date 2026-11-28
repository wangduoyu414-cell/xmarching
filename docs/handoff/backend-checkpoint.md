# 后端执行检查点

> 当前接续已更新至 2026-11-28：[阶段 0 检查点](backend-phase0-checkpoint.md) 与 [本轮代码、实测和只读盘点报告](backend-phase0-report.md)。下方为 11-02 历史记录，不代表当前运行版本或本轮工作状态。

更新：2026-11-02。本轮后台日期范围与审计资源筛选修复已完成，并更新本地后端；前一轮会话核对、执行说明和三端交付继续有效。

- **本轮完成**：`a53c43d` 中会员列表/导出、文章、赛事与审计日志已复用 businessRange，纯日期覆盖业务时区整日；审计日志已修复时间戳字符串比较和 resourceId 仍限 26 位的问题（现与数据库一致为 64 位）。8 项真实 HTTP/数据库回归、类型、定向 lint/格式、OpenAPI 导出已通过；从提交快照构建并更新本地后端，后台同源代理上的筛选、登录退出和实时契约检查通过。接法见 contracts/CHANGELOG.md 和下述执行说明。

- **有效分工**：负责人再次确认 GPT 负责 `server/`、`deploy/`、`contracts/`、`docs/handoff/`；Claude 负责官网和管理后台页面。未修改或提交 Claude 的会员在途代码；不 push、不部署远端、不更改 `.env` 或真实凭据。
- **唯一接续入口**：[backend-execution.md](backend-execution.md) 按模块说明接口、代码、状态、权限、金额、文件、语言、必要验收与不做事项。已核对 Claude 实际最后记录和源码：`0ccea98` 已完成阅读计数等；会员页面尚未完成，后台会员审核未开始。不要把菜单旧期次标记当作后端缺失。
- **后端修复**：`3b2cbb8` 修复工作台未传 FX_PROVIDER、将日更汇率按分钟判过期的问题。汇率 5 项、工作台 3 项通过；类型、定向 lint/格式、OpenAPI 导出通过，契约没有变化。缺陷复现和测试脚本字段修正均保留日志，不计为首次全通过。
- **本地交付**：`922908f`、`cb8792a`、`2f54476` 完成两个前端镜像、同源代理及 Compose 接法。从 Git 提交快照构建，不带工作区未提交内容。入口和切回源码开发见 [LOCAL-FULLSTACK.md](../../deploy/LOCAL-FULLSTACK.md)。三个应用容器均 healthy：API 3000、官网 3001、后台 3002；数据库、缓存、搜索、存储、测试邮箱继续使用原数据卷。
- **当前运行候选**：后端源码 `a53c43d8b6842fb53c21d56bdf0246b97a7a9024`，镜像 `sha256:4c9bbffbcfd61755b385d4ca341144e6f09a6c7750dbdc41c352e519c5b51813`；官网/后台源码 `2f54476a0595a92d045c3d0719b5aecce9032583`，镜像分别 `sha256:103f2b53d108ed58c72777c41ad69e1e7d2f04ac33f013fd389d9a371d8eb92c`、`sha256:d360b8ef0a7b4852276a5cc0ea82b27590bdebf0d16c82b0a471443b28e36994`。没有新增迁移；后端依赖未变，复用旧 Linux 镜像依赖后从提交快照重新编译。
- **运行证据**：健康 db/redis/search/storage 全部 ok；实时 OpenAPI 的 paths/components 与契约一致（304 路径）。6 组 HTTP 检查通过：中英文首页与后台 HTML/JS、用户登录与 me、后台登录与工作台汇率一致、MinIO 直传/确认/公开读取、临时文章发布→修改→删除经真实队列刷新官网、两端退出后会话失效。容器内刷新正确密钥 200、错误密钥 401。浏览器另核对官网首页与后台登录页可见；没有据此宣称所有业务页面验收通过。
- **证据与副作用**：`server/.local/fullstack-build-final.log`、`fullstack-smoke.json`、`fullstack-smoke*.log`、`dashboard-fx-*.log`。初次依赖下载超时，调整参数后构建成功；HTTP 脚本先修正账号备注解析与缺失 SEO 子字段再通过，接口校验未放宽。只留下两张 68 字节测试 PNG 和一篇已软删除的测试文章，不修改已有业务内容；自身登录会话已退出。后台构建有大 chunk 提醒，未作为本轮阻断或扩展成前端重构。
- **本轮增量证据**：`server/.local/admin-dates-before.log`、`admin-resource-filter-before.log` 保留修复前失败；最终 `admin-filters-final.log` 为 8 项通过，`admin-filters-{build,up,runtime}.log` 与 runtime.json 记录构建及运行结果。筛选用例在专用测试库执行并清理业务夹具，运行核验仅查现有开发数据和创建/退出自身管理员会话。未重跑不相关业务套件。
- **下一步（Claude）**：从会员在途页面接续，完成会员登记→后台审核/等级→官网身份显示；随后按执行说明推进赛事报名、商城订单、回顾投票等页面。后端缺陷/契约问题写入 frontend-requests，由 GPT 复现修复。页面继续开发前按本地指南停止 web/admin 容器并启动源码开发，防止占用同一端口。
- **历史后端能力**：P0～P5 及阿里翻译/短信/SMTP/OSS/点播、微信/QQ/Google/Apple 登录适配已交付，分别见分期交接、[服务接法](backend-aliyun-services.md)、[OAuth 接法](backend-oauth.md)。本地 FX=FRANKFURTER，其余供应商为 MOCK/Mailpit；真实平台验收与已完成的本地工作区分记录。外部账号/支付商户等既有待办保留在对应服务交接，不拿它们替代当前页面开发清单。
- **回退范围**：本次筛选补丁属于 A 类兼容应用改动，可直接回退上一运行版本 `cb8792a`（镜像 `sha256:04eb7e77110075942e7432b98fbc54b3c7ebdbdcd60ebc6cc2a8bda76cfa48f1` 已保留）；没有持久格式、消息、密钥或迁移屏障。回退会恢复旧筛选缺陷。切回源码开发不删数据卷；未做远端写入或生产发布。
