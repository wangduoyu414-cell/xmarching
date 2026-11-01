# P1 后端逐模块进度

## 2026-11-01：接口契约基础（完成）

- P0 的 27 个操作保留原路径与返回行为，业务响应统一改为 `@ApiProperty` DTO；`src/common/openapi.ts` 仅负责通用包装、错误及认证元数据。
- 真实集成测试对 API 返回执行 OpenAPI 校验，覆盖登录分支、管理员/角色分页、空值、审计和错误返回；204 必须无正文。额外字段、缺失字段、错误类型都会导致测试失败。Swagger HTML 单独测试。
- 验证：`pnpm exec tsc --noEmit`、`pnpm lint`、35 项 `pnpm test`、12 项 `pnpm test:e2e`、`pnpm openapi:export` 通过。测试使用真实 MySQL/Redis/Meilisearch/MinIO/Mailpit。
- 前端：请从本次 `contracts/openapi.json` 重新生成类型。组件 schema 名称变为 DTO 类名；HTTP 返回结构未改变。`/site` 仍是 P0 字段集合，全量 SiteConfig 将随 P1 业务模块补齐。
- 运行：目前本地 3000 容器仍为 P0 镜像；新业务模块完成后会重建并核对健康状态。
- 范围说明：此条仅标记接口契约基础完成，P1 账号、文件、会员、内容等业务验收尚未完成。
