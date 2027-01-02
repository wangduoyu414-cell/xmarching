# 工作助手清单

在用户指定的批次目录运行 `node scripts/desk.mjs serve "/指定批次目录/workspace.json"`，通过标准输入输出使用 MCP。连接后先查 `tools/list`。文件夹模式只处理该批，下载模式也可用 `read`、`propose`。不要向网站发送 API 请求或读取浏览器凭据。

## 处理方式

工具以前缀区分用途。以 `registration` 为例，`registration_summary` 汇总本批条数、行号和业务事实，`registration_read` 返回本批清单，`registration_propose` 只交付建议。输入 `batch` 和 `changes`，每项保留原行号与版本，只改 `value`。每行使用不超过 600 字的非空单行纯文本，去掉尖括号和控制字符。省略无须修改的行。整批无变化时说明结果并结束。

| 前缀 | 工作内容 |
|---|---|
| `article`、`event` | 以现有中文摘要为基础，核对标题、事实与已有改稿 |
| `new_article`、`new_course`、`new_event` | 按标题和简述整理首段文案，保留已知事实，未提供的日期、名额、费用和承诺留给工作人员确认 |
| `schedule`、`registration`、`result` | 提示赛期和转场、人数与材料、同分和公示状态的复核事项，不自动判定资格或更改名次 |
| `course`、`camp`、`enrollment` | 整理资料缺项、在营人数、剩余名额与记录状态 |
| `homework`、`review`、`live`、`attendance` | 按截止时间、提交次数、排期和签到记录提出复核建议，不能单凭在场时间判定学习结果 |
| `feedback` | 只润色教师输入的练习要点，保留节拍、速度、乐段和练习次数，不推断分数 |
| `membership`、`product`、`message` | 按有效期、资料完整性或回复进度列出下一步核对事项 |
| `order`、`drive`、`finance` | 结合履约、重试与回执状态列出异常，不执行到账、扩容、关单、退款 |
| `report` | 标注日期和指标范围，按清单中的实际数字写摘要，避免将待审存量计作当日新增 |

回到原页逐条核对。新闻和赛事改稿、新建草稿、教师回填、个人意见有不同的保存位置。无需索取后台权限。网站保留发布、审批、发放权益、通知学员及资金操作。
