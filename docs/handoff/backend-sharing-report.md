# WP1.6 关注、分享与核验

更新：2026-11-28。

- **代码完成范围**：Follow/VerifyCode/ShareCard 三表及迁移；旧赛事关注迁移且旧接口兼容；人物、乐团、节目、机构关注；档案/署名/参演卡海报；核验与撤销、后台列表/表单、公开内容选择器、演示关注和核验记录。新功能仍关。
- **本地流程完成**：PNG 上传 MinIO 私有桶，五分钟签名下载；二维码经 macOS Vision 实际解码匹配来源 URL；扫码进入既有 `/api/v1/go/:code`，记录 MarketingVisit、设归因 cookie，再跳到带 source 参数的核验页。重复到访去重，隐藏/撤销后不再公开；本人/管理员以外的后台访问被拒绝。
- **外部平台实测**：未做。微信服务号/真机、生产 OSS 上传、Linux 镜像字体及负载待账号与部署验收；Dockerfile 已加入 Noto CJK 字体。官网核验页由 Claude 接入，本模块未更新北京站。
- **依赖模块**：GEAR/SPACE/POST 关注及 GEAR/POST/ANNUAL_REVIEW/CERTIFICATE 海报随对应模块补齐，当前明确 501；周报投递待社区关注流。档案核验仅证明当前公开记录，参演卡依据已发布 EventResult，不将报名审核当作参演事实。

## 必要证据

日志在忽略目录 `server/.local/full-plan/`。

| 检查 | 结果 / 证据 |
| --- | --- |
| DEV 与专用 TEST 迁移 | 第 26 项；旧 EVENT 收藏真实迁移测试保留 INSTANT 和创建时间，移除旧行，share-test-migration-fixed.log |
| `pnpm test:e2e --runTestsByPath test/graph-sharing-e2e.spec.ts` | 4 通过，share-e2e-checked.log；HTTP 响应逐项匹配 OpenAPI |
| 原营销回归 `test/marketing-e2e.spec.ts` | 2 通过，share-e2e.log；同次运行的新分享用例失败另行修复，未将整次运行算通过 |
| `pnpm test --runTestsByPath test/graph-sharing.spec.ts test/plan-contract.spec.ts` | 6 通过，share-unit-fixed.log |
| 类型 / ESLint / 构建 | server、api-types、后台类型检查通过；后台构建通过，仅已有大 chunk 提示；share-lint.log 无错误 |
| 二维码 / 后台 | share-qr-decode.log；本机浏览器检查三个入口和创建表单，无 console error；中文海报目视正常。临时验收账号已移除 |
| 演示重跑 | 两次 seed 未改变已有档案和功能开关，全部新功能仍关闭 |

首轮失败为测试夹具缺协议同意、错误状态/响应路径断言及无依据的图像方差阈值；已按既有响应契约和实际图像检查修正。原失败日志保留。`revalidate.web` 测试后台任务缺官网网关，不计为前后端联调通过。
