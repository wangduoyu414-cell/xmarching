# 后端执行检查点

更新：2026-11-29（纽约；北京 11-30）。后端支持模式，FR-20～47 已处理；本轮按 FR-48 → 50 → 49 → 52 → 51 → 53 逐项实现、同步契约、定向验证和本地提交，不部署北京。

- **范围**：server、contracts、deploy、apps/admin、packages/api-types、后端交接文档；官网/学堂归 Claude，不动其在途改动，不 push、不提交 .env。正式上线另行决定。
- **北京第 4 批完成**：四应用 `d295f38955100365a00cb637713fad6d77ec9855`，current `/srv/xmarching/releases/d295f3895510`；70 迁移、19 新开关全关、未 seed，5 文章/1 用户保留，含 FR-45～47。
- **备份与回退**：更新前 `xmarching-20261130T033423Z-3670755.sql.gz` SHA/gzip 通过，保留最近 3 份及唯一媒体备份。无迁移，沿用第 2 批隔离恢复证据；兼容更新 A，开关关闭时可直接回退保留的第 3 批 `a985a78`，未做在线回切演练。
- **验证**：53 项 HTTPS 入口/资源/API/后台会话通过。切换初期官网有两次 API 连接拒绝；03:37:37 UTC 健康就绪后四应用无新增 error/5xx，`beijing-batch4-{cutover,http,startup-window,runtime-ready,receipt}.log`。关闭业务、真实供应商和真机不算验收。
- **清理与空间**：负责人授权后清理 18 个旧应用镜像引用、4 个源码传输包、第 2 批源码及最旧快照，约 1.25 GiB；升级后余 1.81 GiB，未扩盘。别名自动删除引起一次“已不存在”，核实实际状态后只续删源码，`beijing-batch4-{cleanup,post-cleanup,cleanup-reconcile,cleanup-final}.log`。当前/第 3 批及数据均保留，临时 registry/SSH 已关闭。
- **本机商贸演示完成**：原创作者模拟收款、org 账号模拟执照认证（留前台开通创作者）、独立 ¥1,880 平台代收待付款成交 `01M8N9A7CMNSA6WXNGNNVN13N2`，需求 `00000000001A624E2349E7E91E`；原报价/只撮合成交保留。本机 MOCK、在线支付、平台代收设置已开启，北京未变。编译/lint、重跑及 10 项 HTTP 通过，`commerce-preview-{build-final,lint-final,apply-final,replay,http}.log`；首轮启动问题核对状态后已续跑，具体账号/用法见 frontend-requests 末尾。付款到评价仍由前台联调，未执行真实交易。
- **本轮支持完成**：FR-48 → 50 → 49 → 52 → 51 → 53 均完成并分别本地提交；OpenAPI/api-types 同步，定向流程、规则/契约、类型/lint 证据见 frontend-requests 各行。迁移 71～72 仅本机执行；12 组问答、2 个带封面节目、3 条机会、3 张知识卡已能从内容流读取，重跑不覆盖。学堂搜索的乐团/人物/机构/装备暂回落官网详情，待前台承接；本批未部署、未 push。
- **后续**：优先响应前台 FR；Claude 下一批完成后先查空间、备份再联合部署。真实支付/分账、安全、RTC/IM、模型、服务号、点播、微信设备仍待账号/真机，见账号清单。收到真实名单先本机导入演练；不再新增后端模块。
