# 后端执行检查点

更新：2026-11-30（纽约）。负责人：GPT。目标是完成 09/10 号计划的后端与后台，并支持 Claude 前台联调；**尚未全部完成**。本次对照 10 号计划 57 个工作包、FR-1～57、Claude 会话尾部、当前源码与已有检查结果，没有重跑全套测试。`next-steps §5` 的“后端已全部交付”是旧接口阶段记录，不能用作完整功能验收结论。

## 范围与当前状态

- 只改 server、contracts、deploy、apps/admin、packages/api-types 和后端交接文档；不改官网/学堂或 Claude 在途内容；明确路径本地提交，不 push、不提交 .env。
- **清理完成**：本机未使用构建缓存已清空，移除 44 个未被任何容器引用的旧北京应用镜像；保留当前 `d295f38` / 上一版 `a985a78`、现有容器及全部 12 个数据卷。可用空间约 4→42 GiB。`server/.local/full-plan/cache-cleanup-{before,prune,images,after}.log`，volume before/after 相同；没有清理源码、凭据、演示库或证据日志。
- **本机 API 持续运行**：当前版本/PID/日志在 `server/.local/full-plan/api-runtime.json`；更新时短暂停旧编译进程后启动新版本并验证 DB/Redis/搜索/存储。未使用 e2e 进程占用 :3000。
- **数据保留**：本机 81 迁移，迁移 79/80/81 均先备份再应用；未重跑种子、重置 Claude 数据或修改业务开关，真实供应商保持 MOCK/OFF。原有演示赛事、清单和消息保留；具体接法见 [联调说明](backend-integration-batch5.md)。
- **北京空间阻塞，未更新**：四应用仍 `d295f3895510`，70 迁移、19 开关全关。清理第 3 批未使用镜像/源码后余 2.12 GiB；候选连同 600 MiB 余量需 2.51 GiB，还差约 398 MiB。已依指令停止发布，未拉镜像/迁移/切换/导入/扩盘，保留当前版及全部数据卷。`beijing-redesign-{space-gate.json,retention.log}`。

## 已完成的代码与本地流程

主要业务包括身份/权限/学校/家长、认证认领与档案补录、课程/打卡/作业退回与点评/营与挑战、教师学期汇报、云乐团分轨合成、社区问答/审核/商业位/赞助、机构装备/需求报价/只撮合成交/机会、赛季清单/问询、履历年鉴、知识卡/专题、看板及 P2 的评选/租赁/行业报告后端。**含外部服务的工作包只能按下表认定完成范围**，不把整个模块直接标成完成。

FR-48～57、本次 CARD 摘要去重及演示补齐已交付，分别见 FR 状态、进度表后端列的实际命令与日志。`a09e062` 实际 HTTP 和演示重放通过；`91f8054` 补容器系统 FFmpeg 路径，候选 `53f08d2` 的 Linux amd64 Prisma/tsx 与 FFmpeg 实际编码检查通过（`beijing-redesign-runtime-check-final.log`），未在北京运行。当前 OpenAPI 1408 操作；路由数量不是功能完成证明。盘点记录 `requirements-reconciliation.json`。

## 仍需 GPT 写代码

| 项目 | 已有部分 | 明确缺口与源码依据 |
|---|---|---|
| 平台代收与分账 | 订单/交付/争议和模拟账务 | 微信/支付宝真实收款开户、冻结/分账/退款对账与结算；`settlement-provider.ts` 只有 MOCK，`settlements.ts` 在真实支付模式拒绝入口。 |
| 创作者市场真实交易 | 商品/授权、家长确认、PDF 水印、模拟购买及月结 | 真实购买/退款/开户/打款仍未接通；`market-orders.ts`、`market.ts`、`market-royalties.ts` 明确限制 MOCK，不能借普通支付已适配宣称完成。 |
| 微信服务号周报/通知 | 站内通知/周报、OAuth/JS-SDK | 原生通知投递和消息事件仍未接入；`community-providers.ts` digest 返回 delivered=false。 |
| 看片会 AI 视频初评 | 投稿/专家时间点点评和草稿工作流 | `community-providers.ts` clinic 返回固定模拟提示，没有分析视频；需真实视频模型适配及专家核验。 |

## 已有真实适配但尚未真实验收

企微客服原生事件代码/本地流程完成：5 条协议/场景规则、1 条关键流程（验签、回调验证、空页游标、去重和响应未知）及编译/lint/后台类型通过，`wecom-{unit,e2e-accepted,openapi-final,lint-final,types-generated,admin,admin-lint}.log`。初次课程枚举夹具错误修正后通过；官网刷新任务仍失败，不算已验。迁移 81 先备份后本机应用，`wecom-local-{backup,migrate}.log`；真实通道 OFF、无真实消息、未部署。欢迎语资格/20 秒时效、客服端可见性与后台浏览器实操尚未验。

保密预览代码/本地流程完成：图片/PDF、真实 FFmpeg 音频与视频水印、绑定用户/时效 2 条规则和原权限关键流程通过，`im-preview-{unit,media-final,e2e-final,openapi,contract-types,lint}.log`。初次测试夹具误用不存在的用户状态，改为频道关闭/恢复验证撤权后通过；4 条无关 IM 流程未跑。无迁移、无新依赖；仅临时水印副本，不能保证防截屏/另存，真机查看器与长视频质量尚未验。

腾讯 IM 投递代码/本地流程完成：3 条协议规则、2 条关键流程、5 条契约、导出/后台类型/lint 通过，`im-live-{unit-final,e2e,contract-final,openapi,admin,admin-style,lint}.log`。初次 Jest 泛型和契约文件名错误修正，失败日志保留；3 条未受影响 IM 流程未跑。迁移 80 先备份再应用本机，`im-live-local-{backup,migrate}.log`；未重置数据、未启用真实账号。真实 SDK、控制台回调策略、离群时效仍待实测。

TRTC 控场代码/本地流程完成：5 条签名/协议、1 条关键端到端（下麦、移出、重进、退团撤权及原生签名回调）、OpenAPI 导出/契约、后台类型/样式与 lint 通过，`trtc-control-{unit,e2e-final,contract,openapi,admin,admin-style,lint}.log`。首次新增用例误把既有 INVALID_STATE_TRANSITION 的 422 写成 409，改正预期后通过；官网刷新目标仍不可用，相关后台队列失败不算刷新已验。无迁移、真实账号调用或北京更新。

TRTC 录制/回调/COS 私有转存代码和本地流程完成：迁移 79，12 条协议/规则、5 条契约、原直播流程和新增多段回放/未知结果恢复流程通过；`trtc-recording-{unit,e2e,e2e-accepted-v2,contract,openapi,build-final,admin,style-final}.log`。首轮录制 HTTP 替身顺序、VOD 信息夹具遗漏修正后仅补跑新增流程；失败日志保留，未把它们记为通过。仅使用无效测试凭据/协议替身，未开通付费服务；真实录制质量、长视频、回调送达与 200 人媒体仍待账号。永久丢失事件/无法查询的未知结果需人工核对，不自动重发付费请求。

新增收口：八语百炼新闻（9 条规则/协议、1 条端到端，`news-live-{unit-final,e2e,build-final,lint-final}.log`）；运营 SMTP/企微摘要（4 条协议、3 条关键流程，`digest-live-{unit,e2e-final,build,lint}.log`）。均已编译/lint、本地验证，独立生产开关默认 OFF、未真实调用；摘要初次定向测试因依赖其他用例开启开关而失败，补齐夹具后通过，7 个无关用例未跑。企微同群每天一次，未知结果不重发，人工用记录号核对群/SMTP 日志；真实投递与八语文案质量待账号。新闻测试期间官网刷新目标不可用，缓存刷新未验。

普通微信/支付宝支付及退款、阿里云点播与私有加密、阿里云内容安全、百炼文本伴学/引用问答与知识卡草稿、微信 OAuth/JS-SDK 已有代码；真实账号、回调域名配置及业务验收仍待完成。点播当前适配限新加坡，若使用国内区域需要调整验证。详细字段、提供人和实测步骤只维护 [账号清单](backend-accounts-checklist.md)。

其余验收缺口：iOS 微信 MOV/M4A 上传、真实播放器/摄像头/录音算法/3D/弱网降级；200 人真实音视频及官网/学堂高峰；北京 Linux FFmpeg、部分新后台页面浏览器实操、公开页刷新/扫码；真实学校/人物/成绩和课程内容导入。GLB 目前只嵌授权元数据，不能把 PDF 可见买方水印的通过套到 GLB。真实 7/30 天留存效果没有运营样本，不用演示统计代替。

前端由 Claude 负责：第 2 批收尾、第 5 批直播/AI/3D/设备评测、第 6 批共用与真机仍未全部交付；Claude 的学堂 live 页面已在工作区开发，尚未据提交和实测核定完成；companion、教师学期汇报/云乐团等新增前台接入亦需核对。完整 App、小程序产品和外供赛事系统属于阶段 6 方向，不把“已做小程序评估”写成产品完成。依赖安全升级、正式上线另行决定。

## 恢复发布与下一步

1. 北京已授权候选 `53f08d2fd4b06a94ea822bc5b308491026ce87b2` 四应用构建和运行工具检查通过；`97f1d8d` 精简运行依赖，`53f08d2` 修正 pnpm 不得在运行时重装。源码清单、镜像摘要和归档由 `server/.local/full-plan/beijing-redesign-candidate.json` 定位；最终预算见 `beijing-redesign-space-gate.json`。当前仅空间阻塞，不通过删除当前版、其他项目或降低余量绕过，不自行扩盘；继续后端本地适配，新 FR 优先。
2. 新数据库备份 `/srv/xmarching/backups/xmarching-20261130T080028Z-317756.sql.gz`、同时间媒体/配置备份均验 SHA/gzip，媒体 35 个文件逐一校验；`beijing-redesign-{backup-final,media-backup}.log`。此次候选的 **70→78 隔离恢复/迁移尚未执行**；恢复发布时重新核对备份时效并完成。旧候选隔离恢复不替代本候选迁移证据。
3. 新候选回退属 C 类/受限：新 cloud-band/content-safety 调度任务上线后，回退旧 API 前须停新工作进程、隔离对应新任务；当前未跨该屏障。新开关继续全关，不导入本机演示。
4. 无真实账号/设备/名单时先补适配、保留 MOCK；不自行付费调用或正式上线。收到名单先在本机演练导入。
