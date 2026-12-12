# 会员空间平台 · 官网入会申请原型（S1-PROTO-036）

纯静态、可点击的官网入会申请原型：三步表单 + 资料上传 + 汇总确认 + 成功页 + 进度查询，覆盖桌面 1440 与移动 375 两套布局。所有企业、联系人、申请编号均为虚构数据，页面不发起任何网络请求，也不引用第三方 SDK。

## 1. 快速开始

### 方式一：直接双击（看界面）
双击 `app/join.html`，浏览器以 `file://` 打开即可点击体验。此方式下 `history.replaceState` 的地址同步会被忽略（代码已 try/catch），页面功能不受影响。

### 方式二：本地 HTTP（带参数演示态）
需要查看 `?demo=` 演示态（成功页、重复申请、上传失败、提交失败、倒计时）时使用 HTTP：

```bash
# Node ≥ 18（推荐，端口 4327，/ 与 /join 都映射到入会申请）
node scripts/serve.mjs

# 或 Python 3（端口 4912）
python -m http.server 4912 -d app
```

打开：

| 地址 | 内容 |
| --- | --- |
| http://127.0.0.1:4327/join.html | 三步表单（默认） |
| http://127.0.0.1:4327/join.html?demo=success | 成功页（申请编号 + 4 个进度节点） |
| http://127.0.0.1:4327/join.html?demo=duplicate#summary | 汇总页，提交时命中「重复申请」画板 |
| http://127.0.0.1:4327/join.html?demo=submit-fail#summary | 汇总页，提交失败并保留全部输入 |
| http://127.0.0.1:4327/join.html?demo=upload-fail | 第三步，首次上传失败、可重试 |
| http://127.0.0.1:4327/join.html?demo=step2 / ?demo=step3 | 直达第二 / 第三步（联系人与资料留空） |

路由用 hash 表示：`#join` 三步表单、`#summary` 汇总确认、`#success` 成功页、`#query` 进度查询；页面内切换不会刷新。

### 方式三：自动化测试

```bash
npm install                          # 仅 @playwright/test 1.65.2
npx playwright install chromium      # 一次性安装浏览器
npx playwright test                  # 6 个用例，约 50 秒
```

测试会自动执行 `node scripts/serve.mjs`（`playwright.config.ts` 的 webServer），无需手工起服务。

```bash
node verify/verify_static.mjs        # 静态自检，末行 SUMMARY ALL PASS checks=17
node scripts/hash-screenshots.mjs    # 重新生成截图 sha256 清单
```

## 2. 演示数据（全部虚构）

| 字段 | 演示值 |
| --- | --- |
| 演示时间 | 2026-12-12 10:00（固定，用于 30 天重复申请判定） |
| 短信验证码 | `246810`（不发送真实短信，页面内提示） |
| 成功页申请编号 | `JOIN-DEMO-0001` |
| 查询命中示例 | 编号 `JOIN-DEMO-0001` + 手机 `13900001234` + 验证码 `246810` |
| 重复申请示例 | 统一社会信用代码 `91310115MA1K9X7D2F`（30 天内已有申请，提交时弹出提示画板） |

## 3. AC 与实现位置

| AC | 要求 | 实现 | 证据 |
| --- | --- | --- | --- |
| AC1 | 三步表单字段一致，任一步校验未通过不能进入下一步 | `app/join.html` 三个 `data-panel` + `app/app.js` 的 `validateStep(n)`/`attemptAdvance(n)` | `docs/evidence/screenshots/01/03/05-desktop-step*.png`、`07/08/09-*-errors.png` |
| AC2 | 成功页显示申请编号与 4 个进度节点 | `#view-success` + `renderSuccess()`（已提交 / 资料审核 / 面谈沟通 / 审核结果） | `11-success.png`、`18-mobile-success.png` |
| AC3 | 重复申请提示画板并引导查询进度 | `findDuplicate()` 命中 30 天内同信用代码 → `duplicate-board` 弹窗 → `duplicate-query-btn` 预填查询 | `12-duplicate.png` |
| AC4 | 倒计时 / 上传失败 / 提交失败 / 查询无结果 各一帧 | `CODE_TTL=60` 倒计时、`is-failed` + 重试、`submit-alert` 保留输入、`query-empty` | `13/14/15/16-*.png` |

校验规则：企业名称 2–60 字；统一社会信用代码 18 位（不含 I/O/S/V/Z）；成立年份 1980–2026；主营业务 50–500 字；意向人数 1–500；入驻月份 2026-12 至 2028-12；资源至少 1 项；联系人/职务 2–20 字；手机号 11 位；验证码 6 位且等于演示码；营业执照仅 JPG/PDF 且 ≤5MB；隐私协议必勾。

## 4. 目录结构

```
app/                    页面（纯静态，file:// 可用）
  join.html             4 个视图：join / summary / success / query
  styles.css            响应式样式（960px 断点，1440 与 375 两套布局）
  app.js                状态机、校验、上传、倒计时、查询、弹窗、离开守卫
  data.js               演示数据（申请编号、4 节点、已有申请、演示码）
scripts/serve.mjs       零依赖静态服务（端口 4327）
scripts/hash-screenshots.mjs  截图 sha256 清单
tests/e2e/join.spec.ts  Playwright：AC1 / AC2 / AC3 / AC4 / 移动布局 / 规则边界
verify/verify_static.mjs      静态自检（字段、区块、无外链、无客户名、截图尺寸）
docs/INTERACTION.md     交互与状态机说明
docs/checks/ac-states.log     机器可读 AC 状态证据（AC/状态项/期望/实测/证据）
docs/evidence/          测试日志、静态自检日志、截图与 sha256
```

## 5. 已知边界

- 纯前端原型：无后端、无数据库；提交、上传、短信均为前端模拟（上传文件不离开浏览器，不产生真实网络请求）。
- 30 天重复申请、4 个进度节点、审核时间为写死的演示逻辑，演示「当前时间」固定为 2026-12-12 10:00，刷新页面即重置。
- 验证码固定 `246810`；页面明确标注演示码，避免误以为是真实短信。
- 自动化只覆盖 Chromium（Playwright 1.65.2，桌面 1440x1200 @1.5x 与移动 375x812）；未覆盖 Firefox/Safari。
- `beforeunload` 的原生弹窗文案由浏览器决定，Playwright 中以 `__leaveGuardActive` / 默认行为是否被阻止断言；站内跳转用自定义「放弃并离开」弹窗兜底。
- `file://` 下地址栏 hash 同步被忽略（已 try/catch），其余交互（校验、上传、倒计时、查询、弹窗）均可用。
