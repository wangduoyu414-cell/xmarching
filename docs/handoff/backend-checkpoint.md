# 后端执行检查点

更新：2026-11-30（纽约）。负责人：GPT。目标：完成 09/10 号计划后端与后台，并优先支持新前端 FR。**此前登记的供应商适配代码缺口已补齐；整站和外部平台验收尚未全部完成。**不以接口数量、MOCK 或旧计划的“全部交付”代替验收。

## 范围与当前状态

- 只改 server、contracts、deploy、apps/admin、packages/api-types 和后端交接文档；进度表只改后端列/顶部后端备注。保留前端未提交内容，明确路径本地提交，不 push、不提交 .env/.local/资源 ZIP。
- 本机 API 最新代码为 `478ae62`（服务号 `0e3e39c`、平台/创作者交易 `9fd62b7`、看片会视频初评 `478ae62`）。PID/实际版本/日志以 `server/.local/full-plan/api-runtime.json` 为准；:3000 常驻，DB/Redis/搜索/存储健康。
- 本机 **83 迁移**。82/83 应用前备份并核验 gzip/SHA256；账号、课时、报名、清单及条目、成员、消息、策略共 8 组计数/哈希迁移前后一致。未重跑种子、重置演示或改业务开关；本机支付/视频/IM 保持 MOCK，新增真实通道 OFF。
- 北京暂停发布：四应用仍 `d295f3895510`，70 迁移、19 开关全关。上次清理后余 2.12 GiB，旧候选含 600 MiB 余量需 2.51 GiB；负责人确认扩盘前不发布、不扩盘、不删当前版/数据卷或降低余量。
- 最新核对 frontend-requests 仍止于 FR-57，无 FR-58+；新请求优先插队，影响契约时同步 OpenAPI/api-types/CHANGELOG 和本机 API。前端阶段 1 已提交 `c44f63a`，阶段 2 在途；其文件和进度列归前端窗口。

## 已收口的适配

业务功能与每个工作包证据只维护在 [进度表后端列](build-tracker.md)，前台接法见 [联调说明](backend-integration-batch5.md)。本轮三项均代码完成、本地关键流程完成，**外部平台实测未完成**：

| 模块 | 本地证据与实际边界 |
|---|---|
| 服务号通知/周报 | 一次订阅、原生签名事件、拒收、免打扰、未知结果不重发、后台与注销清理。4 条规则 + 1 条关键流程：`mp-unit.log`、`mp-e2e-fixed.log`。ACCEPTED 只是接口受理，原生回执不按时间猜关联；真实模板资格/终端到达待账号。 |
| 平台及创作者交易 | 获批收付通/直付通进件状态、冻结收款、实际手续费、分账/退款对账、逐原交易月结和后台。最终 9 条原生规则、5 条网关协议、1 条关键流程：`finance-{unit-final,checkout-unit,e2e-refund-fixed}.log`；先前基础 15 项亦通过。SUCCEEDED/PAID 是分佣与卖方余额释放，不是银行卡到账。 |
| 看片会视频初评 | 国内 Qwen-VL、短期 MP4、结构化时间点及专家核验，未知结果不重复付费。5 条规则/协议、6 条 VOD 回归、2 条关键流程：`clinic-live-unit.log`、`clinic-live-vod-regression.log`、`mp-clinic-e2e.log` 中 clinic 两项；模型限制补验 `clinic-model-rule.log`。不评音准/音色，真实视频质量待账号。 |

TRTC 控场/录制/私有转存、腾讯 IM 与真实水印预览、企微进入会话事件、普通支付、点播/加密、内容安全、百炼文本/新闻、运营 SMTP/企微摘要适配也已代码和本地流程收口；具体证据在对应格，未调用真实付费服务。点播现有区域适配限新加坡，国内区域需取得实际配置后调整验证。

**统一验证**：完整源码/测试/脚本 `pnpm --dir server exec tsc`、5 项 OpenAPI 契约 + 7 项运营规则、契约导出及 api-types 类型、后台构建、变更文件 lint/格式通过。日志为 `backend-final-{tsc-fixed,contract,openapi,types-generated,api-typecheck,admin-build,lint,style-fixed,admin-lint,admin-style}.log`。构建仅有既有大包提示；未做全量重复回归。迁移/保护证据：`backend-final-{local-backup,backup-check,local-migrate}.log`、`backend-final-preserve-{before,after}.json`；运行证据：`backend-final-{health,http}.json`、`backend-final-modes.log`。

**失败不计通过**：首轮统一编译发现三个测试夹具类型/签名问题，已修复后通过。服务号首轮发现新入队时钟采样导致多等一轮，修正后定向通过；金融首轮夹具长度、nullable DTO、退款替身状态错误已修。合并测试日志中社区旧长流程超时并导致后续夹具不齐，未宣称通过、未无关重跑。临时 isolated 转译用 Nest 已安装 Express 路径，最终完整 tsc 覆盖类型；不改共享测试配置/断言/超时。

## 仍需完成，不能误报

1. **真实账号/设备验收**：按 [账号清单](backend-accounts-checklist.md) 申请与交付字段，再逐项验收。包含支付/退款/分账/银行到账，点播与录制质量、IM SDK/撤权、服务号到达、企微坐席场景、内容安全与模型质量；本地协议替身不替代平台结果。
2. **联调与真机**：iOS 微信 MOV/M4A、播放器/3D/摄像头/录音算法/弱网，200 人真实媒体与前台峰值，部分新后台浏览器实操、公开页刷新和扫码。现有 revalidate.web 失败未算缓存刷新通过。GLB 仅授权元数据，不能冒充 PDF 式可见水印；真实 7/30 天留存没有运营样本。
3. **财务产品边界**：原生月结非零 taxWithheld 明确拒绝，须财务/渠道确定税款产品；MOCK/LIVE 混合月账单拒绝混结，启用前隔离模拟账务。缺真实手续费账单等待对账，不估算净实收；已授权默认税额 0 的流程本地已通。
4. **真实资料**：负责人提供学校/乐团/人物/成绩名单及授权内容后，先用已有补录工具本机演练再导入；未收到，不捏造正式资料。
5. **北京部署**：须负责人确认空间条件后，选最新四应用候选、重新测空间、备份、隔离恢复/迁移、联合发布与入口/资源/API/后台验收。新开关继续关，不导入本机演示。正式上线另行决定。

当前没有已登记且可独立继续的后端功能编码缺口；下一动作是处理新增 FR，或在账号/设备/发布条件到位后完成上述验收。完整 App、小程序产品、外供赛事系统及依赖安全升级仍是另行确定的范围，不写成已完成产品。

## 恢复北京发布必读

旧候选 `53f08d2fd4b06a94ea822bc5b308491026ce87b2` 已完成四应用构建和 Linux amd64 Prisma/tsx/FFmpeg 工具检查，**不是当前最新代码**；记录在 `beijing-redesign-candidate.json`、`beijing-redesign-space-gate.json`。不得沿用旧空间预算直接发布新候选。

上次数据库备份 `/srv/xmarching/backups/xmarching-20261130T080028Z-317756.sql.gz` 及同时间媒体/配置已校验，35 个媒体逐一核验；`beijing-redesign-{backup-final,media-backup}.log`。旧候选 70→78 隔离恢复尚未做，更不能代表当前 70→83；恢复时先重备份、按实际新迁移演练。回退属受限 C 类：新 cloud-band/content-safety 调度上线后，退回旧 API 前须停新工作进程并隔离新任务；当前北京未跨该屏障。
