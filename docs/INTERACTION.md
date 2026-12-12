# 交互与状态机说明（S1-PROTO-036）

## 1. 视图与路由

单页 4 个视图，靠 `body[data-view]` 与 `section.view[data-view]` 的 `hidden` 切换，地址栏用 hash 同步（`history.replaceState`，file:// 下静默失败）：

| hash | 视图 | 进入方式 |
| --- | --- | --- |
| `#join` | 三步表单 | 打开页面默认；`?demo=step2/step3/upload-fail` |
| `#summary` | 汇总确认 | 第三步「下一步：确认信息」；`?demo=duplicate/submit-fail#summary` |
| `#success` | 成功页 | 提交成功；`?demo=success` |
| `#query` | 进度查询 | 顶部「进度查询」、成功页「申请进度查询」、重复申请画板「查询进度」 |

站内跳转统一走 `setView(view, step?)`：重置当前步错误提示、写 hash、`render()`、滚回顶部。

## 2. 表单状态机

```
#join step=1 --next(校验通过)--> step=2 --next--> step=3 --next--> #summary --提交--> #success
        ^                            |                  |                    |
        +-------- prev --------------+------------------+--- 修改 -----------+
```

- 每步「下一步」先 `syncAll()` 收集输入，再 `validateStep(n)`；有错时停留本步、逐字段红字 + 顶部汇总提示（`#step-alert`），命中第一个错误字段。
- 用户继续编辑时清掉对应字段错误并收起顶部提示（`clearFieldError` / `hideStepAlert`）。
- 汇总页三段（企业信息 / 需求信息 / 联系人与资料）各带「修改」，返回对应步骤且已填内容保留；再次前进回到汇总页（`stats.summaryEdits` 计数）。
- 提交时对 1→2→3 再整体校验一遍（防止直接改过状态）；`state.submitting` 为真直接 return，按钮 `disabled + aria-busy`、文案变「提交中…」，保证幂等（连点两次只产生一次提交）。

## 3. 校验规则

| 字段 | 规则 | 错误文案要点 |
| --- | --- | --- |
| 企业名称 | 2–60 字符 | 必填 |
| 统一社会信用代码 | `^[0-9A-HJ-NPQRTUWXY]{18}$` | 18 位，不含 I/O/S/V/Z |
| 成立年份 | 1980–2026 四位数字 | 超出范围拦截 |
| 所属行业 / 人员规模 | 必选 | 下拉为空拦截 |
| 主营业务 | 50–500 字符（含实时字数） | 提示当前字数 |
| 官网/公众号 | 可空；http(s) 校验域名，否则 2–40 字 | 格式错误拦截 |
| 意向会员类型 | 基础 / 成长 / 核心 必选 | 单选 |
| 意向空间类型 | 必选 | 下拉 |
| 意向人数 | 1–500 整数 | 越界拦截 |
| 预计入驻时间 | 2026-12 至 2028-12 | 月份越界拦截 |
| 希望获得的资源 | 至少 1 项（复选） | 未选拦截 |
| 联系人 / 职务 | 2–20 字符 | 必填 |
| 手机号 | `^1[3-9]\\d{9}$` | 11 位 |
| 短信验证码 | 6 位数字 + 已发送 + 等于演示码 246810 | 未发送 / 位数 / 不正确分别提示 |
| 营业执照 | 仅 JPG/PDF，≤5MB | 格式或大小错误走上传失败态 |
| 隐私协议 | 必须勾选 | 未勾选拦截 |

## 4. 四个状态画板

1. **验证码倒计时**：点击「获取验证码」→ `CODE_TTL=60` 秒，按钮禁用并每秒刷新「N 秒后重发」，`data-countdown` 暴露剩余秒数供断言；手机号变化后需重新发送。
2. **上传失败**：`handleFile` 先校验类型/大小（不进入上传），模拟上传 700ms 后失败时进入 `is-failed`，文案 + 「重试上传」；`?demo=upload-fail` 让首次上传必失败，重试成功进入 `is-done`。
3. **提交失败**：`?demo=submit-fail#summary` 首次提交返回网络超时（`SUBMIT-502`），`submit-alert` 明示「全部内容已保留」，底部按钮变「重新提交」，重试即成功。
4. **查询无结果**：`#query` 需先发验证码（60 秒倒计时同规则），编号/手机号与演示数据不匹配时显示 `query-empty`「未查询到匹配的申请记录」+「重新查询」。

## 5. 重复申请（AC3）

提交前 `findDuplicate()` 用统一社会信用代码在当前时间前 30 天窗口内匹配（`MOCK_NOW=2026-12-12 10:00` + `EXISTING_APPLICATIONS`）。命中时不开新申请、不跳转成功页，弹出 `duplicate-board`：

- 展示已有申请编号、信用代码、提交时间与 30 天规则；
- 「查询进度」→ 关闭画板、把编号与手机号预填进查询表单并切到 `#query`；
- 「我知道了」→ 留在汇总页，可修改后再次提交（同一信用代码仍会再次命中）。

## 6. 离开页面提示

- 有未保存内容（`state.dirty && !state.submitted` 且在 join/summary）时挂 `beforeunload`，浏览器原生确认；
- 站内切到「进度查询」等导航先弹 `leave-board`：「继续填写」留在原页，「放弃并离开」清 dirty 后跳转；
- `window.__leaveGuardActive` / `__leaveGuardFired` 供自动化断言。

## 7. 埋点（只读统计，供证据使用）

`window.__prototypeStats` 记录 `stepAdvances / blockedSteps / summaryEdits / submitAttempts / submitFailures / duplicateHits / successes / uploadAttempts / uploadFailures / uploadRetries / codeSends / querySends / queryEmpty / queryHits / leavePrompts`，Playwright 用其校验幂等与各状态真实触发。
