# WP1.13 历史补录与合并

2026-11-28。后端和管理后台；官网旧页面入口由 Claude 接入。

- **代码完成**：2 张补录表、Team 合并指针，第 27 项迁移；5 类 Excel 模板与导入、预览查重、草稿提交、范围提示、完整度列表；乐团/人物/机构/节目/曲目合并及后台。装备合并随装备实体接入，仍返回 501。
- **本地流程完成**：DEV/TEST 迁移通过；3 项 MySQL/私有存储端到端，覆盖 5 类模板、重复/错误/过期预览、重试、关联迁移、身份冲突、私密保护、权限撤回和 308；2 项单元及 5 项契约通过。OpenAPI 导出、类型、ESLint、后台构建通过。浏览器核对补录入口、设置、缺项列表和合并表单，页面无控制台错误；实际写入由端到端验证。
- **外部平台实测**：未涉及新供应商；存储使用本地 MinIO。官网对接、真实资料与北京验收站未验收，未更新北京。测试环境的官网重验证任务报连接失败，不能据本地 API 结果认定官网缓存已联通。

## 行为与契约

- 文件复用私有 RESULT_IMPORT（5 MiB），只读本人上传的 READY 文件，最多 500 行。下载 `/api/admin/v1/backfill-templates/{kind}`，上传后创建 batch，先 preview 再 commit；错误行不提交。提交时重算预览，数据变化须重新预览。已有记录与文件内重复跳过，不覆盖人工内容；节目、赛事、乐团为草稿，成绩不发布，署名待确认。
- 合并保留目标介绍/图片，移动现有关联、关注、核验码及范围权限；旧档案留存，TEAM 不可恢复为第二个有效档案。账号、成绩/投票等唯一记录、学校/地区、权限配置冲突整笔回滚；隐私采用更严格值。已发布的每日平台指标保留历史快照，下次计算使用归并后的关联。
- 公开档案先做可见性判断，再对旧入口返回 308 和 Location；私密目标不会通过重定向暴露。前端页面应以规范档案 ID/slug 更新地址。
- `GET /api/v1/backfill-settings` 为往届列表提供年份、赛事范围和提示，服从 graph 开关；默认关。完整度每个列出的资料字段等权，缺项列表就是补全依据，不作为排名或发布门槛。
- 契约现有 557 操作：230 implemented、22 existing、305 draft；OpenAPI 763 路径/1002 操作/1406 schema，api-types 同步。

## 复现

证据在忽略目录 `server/.local/full-plan/backfill-*.log`：`dev-migration`、`e2e-final`、`unit`、`openapi`、`api-typecheck`、`lint`、`admin-build-final`、`browser-cleanup`。后台构建只有既有大包警告。

```sh
cd server
pnpm exec tsx scripts/backfill-example.ts
pnpm test --runTestsByPath test/backfill.spec.ts test/plan-contract.spec.ts
pnpm test:e2e --runTestsByPath test/backfill-e2e.spec.ts
```

演示文件生成于 `.local/backfill/teams-example.xlsx`，含一个新草稿和一行重复；生成脚本不写数据库、不改变开关。
