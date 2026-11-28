# WP1.2 开关中心 v1 交付

2026-11-28。本模块承接 WP1.1 的真实身份与范围，新增功能仍默认关闭。

- **代码完成**：53 个策略键的类型与字段规则、从严合并、未成年人保护、范围权限、上下级锁定、乐观版本、请求幂等、缓存失效及同事务审计；11 个草案操作转为实现，另增后台解析与单项读取 2 个操作。全部计划现为 483 个操作，其中 42 implemented、22 existing、419 draft。管理后台 `/ecosystem/policies` 支持范围树、默认值、编辑、来源说明、锁定及审计。
- **本地流程完成**：策略与契约单元 2 套共 10 项、真实 MySQL/Redis HTTP 2 套共 10 项通过；HTTP 覆盖默认关闭、权限、学校锁、监护关系撤销、年龄未知、独立团队和多学校分支、版本冲突、幂等、缓存更新、免打扰区间及剩余 419 个草案。OpenAPI 导出、api-types 重新生成/类型检查/5 项测试、后台类型检查/17 项测试/构建、定向 ESLint、样式检查通过。后台构建仍有既有包体积提示。
- **后台实际操作**：在 `http://localhost:3002` 登录隔离验收账号，选临时区域，将学生私聊改为 OFF 并锁定，保存后确认版本 1、来源及审计中的前后值/锁定/操作者/原因。375 像素视口无横向溢出，最终控制台无错误。临时账号、角色、区域、策略、审计及会话已清理。首次访问遇到开发 API 未启动的 502；恢复服务后使用未配置的 127.0.0.1 Origin 遇到 CSRF 403，切换正确 localhost Origin 后完成，未放宽安全校验。
- **数据与演示**：基础 policy_settings/policy_audits 表沿用基础迁移，新增 `20261128020000_policy_audit_locks` 保存锁定前后状态，开发库和测试库已应用。演示导入连续两次保持相同指纹，得到 2 条策略、1 条学校关系、1 条队员关系、1 条监护关系；19 个功能开关仍全部关闭。seed 只在显式启用的 development/test 环境运行，已有记录不覆盖。
- **外部平台实测**：不涉及外部供应商调用；本模块未部署北京站。北京当前仍为 `57c4f1a`，官网/学堂对接后按备份发布流程更新。

当前真实范围为 PLATFORM、REGION、SCHOOL、TEAM、EVENT、PARENT、USER。SECTION、PROJECT、CHANNEL、SPACE、ORG、CAMP、CATEGORY、LIVE 尚依赖后续模块模型；传入这些上下文返回 422，不接收虚构范围。各模块交付时必须补齐真实归属链和端到端检查，不能把本模块完成当作那些流程完成。

免打扰解析值的 `windows` 是只读的、左闭右开分钟区间合集，覆盖跨午夜或不连续区间；消费方应按 windows 判断，start/end 只作展示提示。保存仍提交 start/end/timezone，不得回传 windows。明确业务假设见 backend-questions 的 WP1.2 条目。

独立定向复核曾发现学校状态常量和独立范围默认值合并问题，均已修复；修正后的整批 HTTP 检查通过。复核属于本地咨询性检查，不是发布许可或尚未实施模块的验收。

证据位于 `server/.local/full-plan/policy-{unit,http}-final.log`、`policy-openapi-final.log`、`policy-api-types-final.log`、`policy-types-{tests,check}.log`、`policy-admin-{types,tests,build}.log`、`policy-seed.log`。演示重放指纹为 `2847a1305253c40ea65d10bf7e1f09b688c3528f697c06e060c29cd84d192bd8`。
