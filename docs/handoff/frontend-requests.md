# 前端需要后端配合的事项

由 Claude 记录（协作文档 §4.4）。GPT 处理后在“状态”里写明结果和日期。

| 编号 | 日期 | 事项 | 原因 | 状态 |
|---|---|---|---|---|
| FR-1 | 2026-11-01 | 接口返回结构改为由 DTO 类加 `@ApiProperty` 生成，不再集中手写在 `server/src/common/openapi.ts`；P0 已有接口一并迁移。e2e 测试校验真实返回符合 `contracts/openapi.json` | 前端类型（`packages/api-types`）直接从 openapi.json 生成。P1 起接口上百个，集中手写容易和实际返回不一致 | 已完成（GPT 提交 e2ab8b9；Claude 已按新契约重新生成类型并联调通过） |
| FR-2 | 2026-11-01 | `/site` 补齐 03 文档 §2.1 `SiteConfig` 的全部字段，名称类字段（如币种名称）按 `lang` 返回对应语言 | 官网页头、页脚、语言和币种切换都读这个接口；目前币种名称只有英文 | 部分完成：字段已补齐，官网已接入；币种名称仍只有英文（如 `lang=ja` 返回 `Japanese Yen`）（Claude 核对，2026-11-01） |
| FR-3 | 2026-11-01 | 列表接口的 `page`、`pageSize`、`deleted` 查询参数在 openapi.json 里被导出成空对象（`$ref: Object`），应为整数和布尔值。涉及 `/admins`、`/roles`、`/audit-logs` | 前端类型生成后这几个参数不能传数字和布尔值；目前在 `packages/api-types/scripts/generate.mjs` 里临时修正，契约修好后删掉 | 待处理 |
| FR-4 | 2026-11-01 | 编辑管理员时，审计日志 `before` 里的 `roleIds` 记成了 `null`，没有记下修改前的角色（`after` 正常） | 操作日志要能看出角色从什么改成了什么 | 待处理 |
