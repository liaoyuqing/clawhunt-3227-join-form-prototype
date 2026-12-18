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
npx playwright test                  # 6 个用例，约 30 秒（实测 26.6–27.0 秒）
```

测试会自动执行 `node scripts/serve.mjs`（`playwright.config.ts` 的 webServer），无需手工起服务。

```bash
node verify/verify_static.mjs        # 静态自检，末行 SUMMARY ALL PASS checks=18
node scripts/hash-screenshots.mjs    # 重新生成截图 sha256 清单
npm run record:ac1                   # 重录 AC1 真实操作录屏（需 ffmpeg/ffprobe，见第 4 节）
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
| AC1 | 三步表单字段一致，任一步校验未通过不能进入下一步 | `app/join.html` 三个 `data-panel` + `app/app.js` 的 `validateStep(n)`/`attemptAdvance(n)` | **真实录屏** `docs/recordings/ac1-step-validation.mp4`（主证据，断言见 `docs/evidence/ac1-step-validation-recording.log`）；`docs/evidence/screenshots/01/03/05-desktop-step*.png`、`07/08/09-*-errors.png` 静态图仅作补充 |
| AC2 | 成功页显示申请编号与 4 个进度节点 | `#view-success` + `renderSuccess()`（已提交 / 资料审核 / 面谈沟通 / 审核结果） | `11-success.png`、`18-mobile-success.png` |
| AC3 | 重复申请提示画板并引导查询进度 | `findDuplicate()` 命中 30 天内同信用代码 → `duplicate-board` 弹窗 → `duplicate-query-btn` 预填查询 | `12-duplicate.png` |
| AC4 | 倒计时 / 上传失败 / 提交失败 / 查询无结果 各一帧 | `CODE_TTL=60` 倒计时、`is-failed` + 重试、`submit-alert` 保留输入、`query-empty` | `13/14/15/16-*.png` |

校验规则：企业名称 2–60 字；统一社会信用代码 18 位（不含 I/O/S/V/Z）；成立年份 1980–2026；主营业务 50–500 字；意向人数 1–500；入驻月份 2026-12 至 2028-12；资源至少 1 项；联系人/职务 2–20 字；手机号 11 位；验证码 6 位且等于演示码；营业执照仅 JPG/PDF 且 ≤5MB；隐私协议必勾。

## 4. AC1 录屏（真实操作主证据）

AC1 以真实浏览器录屏为主证据，静态截图仅作补充；录屏完整拍到「任一步未通过校验时无法进入下一步」。

| 项 | 实测值 |
| --- | --- |
| 文件 | `docs/recordings/ac1-step-validation.mp4`（已做 faststart，可边下边播） |
| 规格 | H.264 High / yuv420p，1440×1200，25 fps，时长 61.24 秒，无音轨 |
| 大小 | 1,704,842 字节（约 1.63 MB，≤ 8 MB） |
| SHA-256 | `3d2b738c83b1c8b99fce21e92023919a78a56159e5799230aca43cefaf55f58e` |
| 拍摄方式 | Playwright Chromium 无头真实渲染，`context.recordVideo` 录原始 webm；ffmpeg 以 libx264、preset slow、CRF 24、`-r 25`、`-profile:v high`、`-pix_fmt yuv420p`、`-movflags +faststart` 转码 |
| 数据与边界 | 全部为虚构演示数据；只操作到汇总确认页，未点击「确认提交」 |
| 断言日志 | `docs/evidence/ac1-step-validation-recording.log`（14 条 `[AC1-REC] PASS`，含逐条断言与录制时间线，末行 `SUMMARY ALL PASS checks=14`） |
| 录制脚本 | `scripts/record-ac1.mjs`，入口 `npm run record` / `npm run record:ac1` |

### 时间线（相对录屏起点，取自断言日志）

| 时间 | 画面与结果 |
| --- | --- |
| 0–2.7 秒 | 打开入会申请页，第一步「企业信息」空表单，指针移向「下一步：填写需求」 |
| 2.7–6 秒 | 点击「下一步」：**仍停在第一步**，顶部提示「无法进入下一步」+「本步有 6 项未通过校验：企业名称、统一社会信用代码、成立年份、所属行业、人员规模、主营业务」，6 个字段红字报错；`blocked_steps=1`、`step_advances=0` |
| 6–15.7 秒 | 键入企业名称、信用代码、成立年份，下拉选择行业与规模，填写主营业务（66/500）与公众号；错误提示逐项清除 |
| 15.7–18.4 秒 | 点击「下一步」：提示消失，**进入第二步「需求信息」**，步骤条第 1 步变为已完成、第 2 步高亮 |
| 21.4–22.4 秒 | 第二步空表单点击「下一步：联系人与资料」：**仍停在第二步**，提示「无法进入下一步」+「本步有 5 项未通过校验：意向会员类型、意向空间类型、意向人数、预计入驻时间、希望获得的资源」；`blocked_steps=2`、`step_advances=1` |
| 22.4–31.0 秒 | 点选成长会员、选择独立办公室、输入 24 人、填入 2027-03、勾选融资对接与客户渠道 |
| 31.0–33.8 秒 | 点击「下一步」：**进入第三步「联系人与资料」**，步骤条第 1、2 步已完成、第 3 步高亮 |
| 36.8–37.8 秒 | 第三步空表单点击「下一步：确认信息」：**仍停在第三步**，提示「无法进入下一步」+「本步有 6 项未通过校验：联系人姓名、职务、手机号、短信验证码、营业执照扫描件、隐私协议」；`blocked_steps=3`、`step_advances=2` |
| 37.8–45.7 秒 | 填写联系人、职务、手机号，点击「获取验证码」：按钮禁用并显示 60 秒倒计时，提示演示码 246810 |
| 45.7–53.1 秒 | 键入验证码 246810；通过文件选择器上传虚构 PDF，出现「✓ 已上传：license-yunlan-demo.pdf（1 KB）」；勾选隐私协议，全部错误清除 |
| 53.1–56.0 秒 | 点击「下一步」：校验通过，**进入汇总确认页**（`#summary`）：企业信息 / 需求信息 / 联系人与资料 3 个分区与 3 个「修改」按钮齐全，18 项关键内容回显正确，「确认提交」在视口内；`step_advances=3`、`blocked_steps=3`、`submit_attempts=0` |
| 56.0–61.2 秒 | 定格汇总确认页与结论字幕，录屏结束（未提交） |

### 复录与断言

```bash
npm install && npx playwright install chromium   # 首次
# 方式 A：PATH 中已有 ffmpeg / ffprobe（需含 libx264）
npm run record:ac1
# 方式 B：用环境变量指定可执行文件（PowerShell 写成 $env:FFMPEG_PATH='...'; $env:FFPROBE_PATH='...'）
FFMPEG_PATH=/path/to/ffmpeg FFPROBE_PATH=/path/to/ffprobe npm run record:ac1
```

- 脚本自行在空闲端口启动 `scripts/serve.mjs`，以 1440×1200、`deviceScaleFactor=1` 录制；原始 webm 只缓存在 `.cache/recordings/`（已忽略，不入库），每次重录会重新生成 mp4 与断言日志。
- 录屏中的红色指针、点击水波纹和底部字幕是录制脚本在页面内注入的**纯视觉叠层**（`__rec_` 前缀 DOM/CSS 与 mousemove/mousedown/mouseup 监听），不修改 `app/` 任何文件，也不改变业务逻辑；录制与最终 mp4 均无音轨。
- 每次点击「下一步」后脚本逐项断言：视图仍为 `join`、步骤条当前步不变、仅当前面板可见、顶部提示可见且在视口内、红字字段集合精确匹配、`blockedSteps` 递增而 `stepAdvances` 不增、`submitAttempts=0`；放行、倒计时、上传与汇总页回显同样断言后才记 PASS。

## 5. 目录结构

```
app/                    页面（纯静态，file:// 可用）
  join.html             4 个视图：join / summary / success / query
  styles.css            响应式样式（960px 断点，1440 与 375 两套布局）
  app.js                状态机、校验、上传、倒计时、查询、弹窗、离开守卫
  data.js               演示数据（申请编号、4 节点、已有申请、演示码）
scripts/serve.mjs       零依赖静态服务（端口 4327）
scripts/record-ac1.mjs  AC1 真实操作录屏（Playwright recordVideo + ffmpeg 转码 + 断言日志）
scripts/hash-screenshots.mjs  截图 sha256 清单
tests/e2e/join.spec.ts  Playwright：AC1 / AC2 / AC3 / AC4 / 移动布局 / 规则边界
verify/verify_static.mjs      静态自检（字段、区块、无外链、无客户名、截图尺寸、录屏规格与 sha256）
docs/INTERACTION.md     交互与状态机说明
docs/checks/ac-states.log     机器可读 AC 状态证据（AC/状态项/期望/实测/证据）
docs/recordings/        AC1 录屏 ac1-step-validation.mp4
docs/evidence/          测试日志、静态自检日志、录屏断言日志、截图与 sha256
```

## 6. 已知边界

- 纯前端原型：无后端、无数据库；提交、上传、短信均为前端模拟（上传文件不离开浏览器，不产生真实网络请求）。
- 30 天重复申请、4 个进度节点、审核时间为写死的演示逻辑，演示「当前时间」固定为 2026-12-12 10:00，刷新页面即重置。
- 验证码固定 `246810`；页面明确标注演示码，避免误以为是真实短信。
- 自动化只覆盖 Chromium（Playwright 1.65.2，桌面 1440x1200 @1.5x 与移动 375x812）；未覆盖 Firefox/Safari。
- 录屏仅覆盖 Chromium 桌面 1440×1200 @1x、无音轨，只拍 AC1 的「三步拦截 → 逐步放行 → 汇总确认页」，不含提交、成功页、进度查询、异常演示态与移动端（这些仍由 e2e 与静态截图覆盖）；红色指针、水波纹、底部字幕为录制脚本注入的视觉叠层，不是原型自带 UI。
- `beforeunload` 的原生弹窗文案由浏览器决定，Playwright 中以 `__leaveGuardActive` / 默认行为是否被阻止断言；站内跳转用自定义「放弃并离开」弹窗兜底。
- `file://` 下地址栏 hash 同步被忽略（已 try/catch），其余交互（校验、上传、倒计时、查询、弹窗）均可用。
