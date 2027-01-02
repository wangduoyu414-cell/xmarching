# 本轮实现与复验

跨业务协作复验见[工作助手](staff-assistance.md)与[云盘试用](project-drive.md#验收站试用)。核对当前岗位、选中对象、已保存结果和原业务状态。

以下七项已在本地实现。保留卡号供复验和回退追踪。外验链接按实际开放范围使用，不代表已签收。

## P0　先防止越权、误受理和信息外泄

<a id="t01"></a>

### T01　验收站默认只读

[验收站初始化](../deploy/beijing-acceptance/init-credentials.py)显式设置只读并停社区写入。升级时预检[有效写入范围](../server/src/config/intake.ts)，缺值或非法值阻止切版，避免回落 OPEN。保留开发默认值和显式配置。

**验收**　[接口复验](../server/test/intake-http.spec.ts)覆盖匿名、有效邀请和过期会话。按[试用范围](project-drive.md#验收站试用)复核仅限个人文件的例外，未获准者从页面或直连接口均不能写。

[B07](catalog.md#b07) · [外验 X01](release.md#x01)

<a id="t11"></a>

### T11　按场次控制队伍公开范围

[排程](../server/src/domain/events/events-public.ts)和[公榜](../apps/web/src/components/review/ResultTeamLink.tsx)使用同一份[参赛公开许可](../server/src/domain/registrations/publication.ts)。服务端按场次裁剪字段。

**验收**　同一支有公开档案的队伍，在仅授权队名的场次不显示队标或链接。撤回后排程、公榜和搜索不再暴露该场关联，旧内容包不能借作品恢复关联。独立档案与原成绩保留。

[D03](catalog.md#d03) · [外验 X06](release.md#x06)

<a id="t15"></a>

### T15　赛事结束后停止受理

[赛事状态](../server/src/domain/events/event-state.ts)统一判断截止时间和人工开放。[报价](../server/src/domain/registrations/quotes.ts)、新报与重报重检，[赛事卡](../apps/web/src/components/season/EventTicket.tsx)与[详情](../apps/web/src/components/season/EventView.tsx)同步显示。

**验收**　固定结束前一秒、结束时和结束后。已结束且手工开放仍拒报，未结束的有效延期可用，咨询和回顾继续可见。

[A11](catalog.md#a11) · [D01](catalog.md#d01) · [外验 X06](release.md#x06)

<a id="t16"></a>

### T16　研学核款隐私与线下退款登记

在[研学报名服务](../server/src/domain/enrollments/enrollments.ts)按动作挑选可公开的原因，统一过滤历史日志与新记录，保留核款岗查账。已收款的正价报名取消后列为待退款，按原报价全额和唯一凭据记录线下退款。

**验收**　[用标记串复验](../server/test/learning-season-e2e.spec.ts)。报名人详情、时间线与通知均不含内部备注，公开的驳回和取消原因仍可读。只读岗不得看到核款备注、退款凭据和办理人。金额不符或凭据复用不得重复登记。

[D04](catalog.md#d04) · [外验 X06](release.md#x06)

## P1　交付前跑通官网编辑和日常教学

<a id="t04"></a>

### T04　按岗位合并日常入口，复核版本、语言与素材

[日常入口](button-map.md#daily)按四组组织，专业工作区保留原路由。角色授权以[服务端权限表](../server/src/domain/auth/permissions.ts)为准。核对资讯频道、协议齐备情况和展示资料允许写入的字段。直接更新与送审发布的边界见[复验步骤](plan.md#p03)。

在手机和电脑搜索「改稿回执」，核对编辑能直达文章，只有阅读权限时不展示改稿快捷结果。「学习营展示位置」和「重新同步」按发布权限单独核验。先保存一篇改稿，再预览同一篇，核对取自当前改稿，返回公开页检查原版本。

用[内容联测](../server/test/content-e2e.spec.ts)复验批量改稿、撤稿、并发和重复请求。对同一版本同时提交两次发布，应有一次成功、一次版本冲突，历史中仅新增一条发布记录。核对旧版完整编辑客户端省略版本时仍能发布，日常发布人员必须核对版本。先用十篇新闻预览，另一窗口更新一篇、撤下一篇，再确认并重复提交。核对八篇改稿、两条异常、正式版和回执。学习营展示位置核对初始、清空、过期、撤回补位和旧页面请求。检查停用素材及过期授权。用[后台接口定义](../apps/admin/src/management/desk-schema.ts)与[字段选择](../apps/admin/src/management/editor-fields.ts)核对展示和课程等表单，检查[必填项保留和额外字段排除](../apps/admin/src/management/editor-fields.test.ts)。

在[官网发布命令](../server/src/domain/site/website.ts)提交前重查[当前语言](../server/src/domain/site/configuration.ts)和[文件授权](../server/src/domain/files/files.ts)。按文件编号查位置引用，历史恢复也要重验。

**验收**　[旧窗口或直调](../server/test/restricted-content-e2e.spec.ts)不能发布已停用语言或失权图片。同图两处只撤一处，另一处、原图、刘新波老师资料与二维码保持原样。按官网十区检查桌面和手机入口。切账号后旧确认不能继续提交，并发修改时保留当前输入。

[B03](catalog.md#b03) · [B09](catalog.md#b09) · [外验 X02](release.md#x02)

<a id="t06"></a>

### T06　教学目标、课件发布与课堂入场

[新作业](../apps/learn/src/components/teach/HomeworkNew.tsx)和[新排课](../apps/learn/src/components/teach/LiveScheduleForm.tsx)复用[工作台目标解析](../apps/learn/src/lib/teach.ts)。明确目标无效或冲突时先重选。[课程工坊](../server/src/domain/courses/curriculum.ts)分开保存时间轴草稿和学员可见版本。[同步课堂](../server/src/domain/ecosystem/live.ts)分别判断课件与音视频入场条件。

**验收**　团营同传、重复参数、撤权和切账号均不能读错名单或提交到其他团。合法链接在三个入口指向同一范围。已发布课件改稿期间保持旧版可读，审核后切换。音视频关闭时可按授权进入课件课堂，明确申请音视频须提示不可用。用[同校集中入场测试](../server/test/peak-load-e2e.spec.ts)核对共用出口的身份读取、课件入场、弹幕读取、双场次和考勤。用两个账号核对教师结束课堂与学员同时入场或签到。按[课堂发布检查](release.md)核对学校直属场次 200 人集中签到、答题、重复提交、跨范围同日打卡和历史印章。另测乐团课、临界断线和满员。老师翻页核对 200 条入场记录、处理第 101 条待审弹幕，确认签到、跟练与错答率的分母和百分数。

[C06](catalog.md#c06) · [外验 X05](release.md#x05)

<a id="t07"></a>

### T07　按作业类型核对提交权限

操作复验同时覆盖[弱网与人工核对](current.md)、[视频替换](../server/src/domain/review/videos.ts)和[点评回执](../apps/learn/src/components/teach/review-comment.ts)。断线期间停止提交，恢复后先重新核对当前操作人和教学权限。

[提交与教师读取](../server/src/domain/courses/homework.ts)先核成员、期限与次数。仅录制类追加[录制授权](../server/src/domain/courses/homework-recording-access.ts)，[上传](../server/src/domain/files/files.ts)申请须绑定作业，完成和提交时重验。

**验收**　[禁录时打卡可交可批](../server/test/homework-e2e.spec.ts)，线下不扣次。用合成文件验证缺作业号、错用途或上传中撤权均不能收件。旧暂存文件不得转为公开。

[E07](catalog.md#e07) · [外验 X05](release.md#x05)

## 集中联调

- 新闻编辑登录后只授权两篇。分别在网站和指定助手预览与保存，换稿、撤权、过期、越界或交叉批次均不得覆盖原稿。撤稿后重试同步只按当前公开状态处理。关闭助手后保留单篇编辑和原回执。
- 在[新作业](../apps/learn/src/components/teach/HomeworkNew.tsx)回填、撤销再确认。切换任职、停用学校、变更名单和课时时，核对范围与输入保留。对比 1、10、50 个乐团的读取开销。
- 在[清单联测](../server/test/checklists-e2e.spec.ts)关闭逐场开关，通过一份报名，再开启开关。旧报名不补建。启用自动清单但无可用模板时，核对审核结果、待补办状态和启用模板后的刷新。破坏模板依赖后通过新报名，修复模板，核对补办、重复点击和截止日。对照[收退款联测](../server/test/orders-e2e.spec.ts)中的跨期原单、发生日流水和文件单元格。
- 用上次发布的接口契约执行 `node scripts/check-compatible-api.mjs <旧版提交>`。旧库副本只迁移、核对历史记录、旧程序回读和新程序读写。回退保留新增表，关闭自动清单和助手前先处理未完任务。

按序应用[同日新练习](../server/prisma/migrations/20261229090000_checkin_practice/migration.sql)与[作业目标生效时间](../server/prisma/migrations/20261229093000_homework_evidence/migration.sql)。新增时间列允许为空，旧记录沿用布置或出勤时间。服务端与两端编辑器同步更新[接口契约](../contracts/CHANGELOG.md)。

先在隔离库按顺序应用[作业绑定](../server/prisma/migrations/20261213140000_homework_media_binding/migration.sql)、[时间轴与退款](../server/prisma/migrations/20261213150000_timeline_draft_enrollment_refund/migration.sql)、[日常资料权限](../server/prisma/migrations/20261213160000_daily_catalog/migration.sql)迁移，再更新 API 和调用端。回退保留新增列和已有收件，参照[升级及回退步骤](../deploy/beijing-acceptance/README.md)。

只复跑改动涉及的[场景](plan.md)，同一结果跨页面复用。真机、素材和渠道按[发布清单](release.md#external)另签。单次撤回规则未定、[撤回和设备验证](plan.md#o08)未通过前，不收真人录制。收费、同步课堂等按需能力在选定开放范围后再评估。
