# 年度回顾与年鉴交付（WP0.5、WP5.3）

2026-11-28。代码完成；本地流程完成；官网接入与北京部署待对应前端，外部平台未实测。

- 新增 AnnualReview、Yearbook 两表，迁移累计 31 项。北京自然年归集公开赛事、成绩、节目；个人学习指标只使用服务端业务事件。个人/人物/机构回顾仅本人、所属管理者及有权后台可读；公开年鉴只收录公开乐团。
- 后台 `/ecosystem/yearbook` 提供生成、预览、封面/寄语、发布、撤下与 PDF；乐团认领管理者可编辑封面寄语。生成和编辑同步递增年鉴版本，旧预览发布返回 409；已发布寄语/封面在重新发布前保持原样，撤下或隐藏的档案即时过滤。
- 12 月定时生成，开关关闭时不执行。公开年鉴 PDF、私有回顾 PDF、无姓名/学校的 PNG 分享图按需导出，不生成公开私有下载地址。新增公开封面用途 YEARBOOK_COVER，完整解码校验图片；注销清理私有回顾和本人封面。
- 7 项草案实现，补充 11 项生成/编辑/导出等操作；计划 572 操作：282 实现、22 沿用、268 草案。OpenAPI 777 路径、1017 操作、1412 schema，api-types 同步。新增锁定依赖 pdf-lib 1.17.1，随 server 的 package.json/pnpm-lock.yaml 提交。

## 本地证据

日志与人工验收产物位于 `server/.local/full-plan/`（不入库）。

| 检查 | 命令与结果 | 证据 |
|---|---|---|
| MySQL 主流程/隔离 | `pnpm test:e2e --runTestsByPath test/annual-review-e2e.spec.ts`：2 通过；覆盖开关、跨用户隔离、八语言、发布冲突、隐藏过滤、图片校验、导出、注销 | yearbook-e2e-pass.log |
| 日期规则 | `pnpm test --runTestsByPath test/annual-review.spec.ts`：1 通过 | yearbook-unit.log |
| 契约 | `pnpm test --runTestsByPath test/plan-contract.spec.ts`：5 通过 | yearbook-contract.log |
| 构建/静态检查 | server tsc、变更文件 ESLint/Prettier、admin build/最后 typecheck、api-types 生成/typecheck、后台样式检查通过 | yearbook-build-final.log、yearbook-lint-final.log、yearbook-format.log、yearbook-admin-build.log、yearbook-admin-typecheck.log、yearbook-types-check.log、yearbook-style.log |
| 后台与演示 | 浏览器确认预览、编辑和对象选择，0 控制台错误；演示 seed 重跑无覆盖；临时账号清理后所有新功能仍关闭 | yearbook-browser.txt、yearbook-browser-cleanup.log |
| PDF/图片 | 4 页 PDF 经 Poppler 渲染目检；日期改为北京时间后再运行纯导出检查并目检，空成绩无 undefined、中文正常、无裁切；分享图无姓名学校 | yearbook-demo.pdf、yearbook-qa-*.png、yearbook-export-final.log、yearbook-export-final-*.png、annual-poster-final.png |

独立定向静态复核确认发布版本保护已修复（annual-reviews.ts SHA-256 `6ddafd7fb299658afe1499bd9f930570d5239851c381a0704db9a0ed18a97ad0`）；不作为部署门禁。早期测试的编译/损坏 PNG 夹具/错误状态码失败已修复，失败日志保留；最后导出排版改动以纯导出检查补验，不重复数据库流程。测试中既有 revalidate.web 任务因前端未运行失败，不影响断言，也不计为前端联调完成。

## 接入与限制

官网读取 `GET /yearbook/{year}` 和 `/teams/{id}/annual-reviews/{year}`；本人读取 `/me/annual-reviews/{year}`，可选 targetType/targetId 查看有权管理的回顾。二进制导出使用对应 `/pdf`，私有 `/poster` 为 PNG；响应 no-store。后台使用 ecosystem_claims 权限，用户入口受 yearbook 开关控制，公开年鉴还需 graph。

年鉴 PDF 是图片页，适合阅读/打印，文字不可选取；正式教研、真实内容和移动端页面由对应负责人验收。北京暂未更新本模块；无生产操作、无外部账号验收。
