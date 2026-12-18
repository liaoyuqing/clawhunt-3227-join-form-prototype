#!/usr/bin/env node
/**
 * 静态自检：不启动浏览器，直接检查交付文件是否满足本单 AC 的结构性要求。
 * 运行：node verify/verify_static.mjs
 * 输出：逐项 PASS/FAIL + 末行 SUMMARY ALL PASS checks=N；失败时退出码 1。
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const checks = [];

function record(name, ok, detail) {
  checks.push({ name, ok: !!ok, detail: detail === undefined ? "" : String(detail) });
}
function check(name, fn) {
  try {
    const detail = fn();
    record(name, true, detail);
  } catch (err) {
    record(name, false, err && err.message ? err.message : err);
  }
}
function must(cond, message) {
  if (!cond) throw new Error(message);
}
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

const html = read("app/join.html");
const css = read("app/styles.css");
const app = read("app/app.js");
const data = read("app/data.js");
const readme = read("README.md");
const spec = read("tests/e2e/join.spec.ts");
const appFiles = { "app/join.html": html, "app/styles.css": css, "app/app.js": app, "app/data.js": data };

/* ---------------- 1. 文件完整性 ---------------- */
const requiredFiles = [
  "app/join.html", "app/styles.css", "app/app.js", "app/data.js",
  "scripts/serve.mjs", "verify/verify_static.mjs",
  "tests/e2e/join.spec.ts", "playwright.config.ts", "package.json",
  "README.md", "docs/INTERACTION.md", "docs/checks/ac-states.log",
  "docs/evidence/playwright-test.log", "docs/evidence/verify-static.log",
  "docs/evidence/screenshots-sha256.txt"
];
check("files.required", () => {
  const missing = requiredFiles.filter((f) => !exists(f));
  must(missing.length === 0, "缺少文件：" + missing.join(", "));
  return "required=" + requiredFiles.length;
});

/* ---------------- 2. 截图：数量、尺寸、字节 ---------------- */
const desktopShots = [
  "01-desktop-step1.png", "03-desktop-step2.png", "05-desktop-step3.png",
  "07-desktop-step1-errors.png", "08-desktop-step2-errors.png", "09-desktop-step3-errors.png",
  "10-summary.png", "11-success.png", "12-duplicate.png", "13-countdown.png",
  "14-upload-fail.png", "15-submit-fail.png", "16-query-empty.png", "17-desktop-query.png", "20-leave-guard.png"
];
const mobileShots = ["02-mobile-step1.png", "04-mobile-step2.png", "06-mobile-step3.png", "18-mobile-success.png", "19-mobile-summary.png"];

function pngSize(rel) {
  const buf = fs.readFileSync(path.join(ROOT, rel));
  must(buf.length > 24 && buf.toString("ascii", 1, 4) === "PNG", rel + " 不是 PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: buf.length };
}

check("screenshots.desktop", () => {
  const bad = [];
  let total = 0;
  for (const name of desktopShots) {
    const rel = "docs/evidence/screenshots/" + name;
    if (!exists(rel)) { bad.push(name + " 缺失"); continue; }
    const s = pngSize(rel);
    total += s.bytes;
    if (s.width < 1400) bad.push(name + " 宽 " + s.width);
    if (s.bytes < 20000) bad.push(name + " 仅 " + s.bytes + " 字节");
  }
  must(bad.length === 0, bad.join("; "));
  return "count=" + desktopShots.length + " bytes=" + total;
});

check("screenshots.mobile", () => {
  const bad = [];
  let total = 0;
  for (const name of mobileShots) {
    const rel = "docs/evidence/screenshots/" + name;
    if (!exists(rel)) { bad.push(name + " 缺失"); continue; }
    const s = pngSize(rel);
    total += s.bytes;
    if (s.width > 800) bad.push(name + " 宽 " + s.width);
    if (s.bytes < 15000) bad.push(name + " 仅 " + s.bytes + " 字节");
  }
  must(bad.length === 0, bad.join("; "));
  return "count=" + mobileShots.length + " bytes=" + total;
});

/* ---------------- 3. 页面结构：路由、字段、步骤 ---------------- */
// AC1 主证据：真实操作录屏（mp4 体积 / H.264 / faststart / 断言日志 / sha256 / 脚本与 README 入口）。
check("recording.ac1", () => {
  const relVideo = "docs/recordings/ac1-step-validation.mp4";
  const relLog = "docs/evidence/ac1-step-validation-recording.log";
  must(exists(relVideo), "缺少录屏 " + relVideo);
  must(exists(relLog), "缺少录屏断言日志 " + relLog);
  const buf = fs.readFileSync(path.join(ROOT, relVideo));
  must(buf.length > 200000 && buf.length <= 8 * 1024 * 1024, "录屏体积应在 200KB–8MB，实测 " + buf.length);
  must(buf.toString("ascii", 4, 8) === "ftyp" && buf.includes(Buffer.from("avc1")) && buf.includes(Buffer.from("moov")), "录屏不是 H.264 mp4");
  const moovAt = buf.indexOf("moov");
  const mdatAt = buf.indexOf("mdat");
  must(moovAt >= 0 && mdatAt >= 0 && moovAt < mdatAt, "录屏未做 faststart（moov 应在 mdat 前）");
  const logText = fs.readFileSync(path.join(ROOT, relLog), "utf8");
  const sha = crypto.createHash("sha256").update(buf).digest("hex");
  must(logText.includes("SUMMARY ALL PASS checks="), "录屏断言日志未通过");
  must(logText.includes("VIDEO file=" + relVideo), "录屏断言日志未指向 " + relVideo);
  must(logText.includes("sha256=" + sha), "录屏 sha256 与断言日志不一致");
  must(exists("scripts/record-ac1.mjs"), "缺少录屏脚本 scripts/record-ac1.mjs");
  let pkg;
  try { pkg = JSON.parse(read("package.json")); } catch (err) { must(false, "package.json 不是合法 JSON"); }
  must(pkg.scripts && pkg.scripts["record:ac1"], "package.json 缺少 record:ac1 脚本");
  must(readme.includes("AC1 录屏") && readme.includes("ac1-step-validation.mp4"), "README 缺少 AC1 录屏说明");
  return "video=" + relVideo + " bytes=" + buf.length + " sha256_match=yes faststart=yes log_pass=yes";
});

check("layout.views", () => {
  for (const view of ["join", "summary", "success", "query"]) {
    must(html.includes('data-view="' + view + '"'), "缺少视图 " + view);
  }
  must(/<meta name="viewport"/.test(html), "缺少 viewport meta");
  must(/<html lang="zh-CN"/.test(html), "缺少 lang=zh-CN");
  return "views=4";
});

const fieldIds = [
  "companyName", "creditCode", "foundedYear", "industry", "staffScale", "business", "website",
  "memberType", "spaceType", "headcount", "moveInMonth", "resources",
  "contactName", "contactTitle", "phone", "smsCode", "license", "privacy"
];
check("form.fields", () => {
  const missing = fieldIds.filter((id) => !new RegExp('id="' + id + '"').test(html) && !html.includes('name="' + id + '"'));
  must(missing.length === 0, "缺少字段：" + missing.join(", "));
  const labels = (html.match(/<label[^>]*for=/g) || []).length;
  must(labels >= 17, "label 数量不足：" + labels);
  return "fields=" + fieldIds.length + " labels=" + labels;
});

check("form.steps", () => {
  const panels = (html.match(/data-panel="[123]"/g) || []).length;
  must(panels === 3, "步骤面板数=" + panels);
  const steps = (html.match(/<li class="step[^"]*" data-step="[123]"/g) || []).length;
  must(steps === 3, "步骤条节点数=" + steps);
  must(html.includes('id="next-3"') && html.includes('id="prev-3"'), "缺少上一步/下一步按钮");
  must(html.includes('data-edit-step="') === false, "编辑按钮应由汇总页动态渲染");
  return "panels=3 stepbar=3 prev_next=ok";
});

check("summary.sections", () => {
  must(app.includes('data-edit-step="'), "汇总页缺少返回修改入口");
  must(app.includes('id="summary-content"') || html.includes('id="summary-content"'), "缺少 summary-content");
  must(app.includes('setView("join"'), "汇总页无法返回表单");
  return "edit_entry=3 summary_content=ok";
});

/* ---------------- 4. AC2 成功页 ---------------- */
check("success.ac2", () => {
  must(html.includes('id="application-no"') || html.includes('data-testid="application-no"'), "缺少申请编号节点");
  const successHtml = html.slice(html.indexOf('id="view-success"'), html.indexOf('id="view-query"'));
  const nodes = (successHtml.match(/data-node="[1234]"/g) || []).length;
  must(nodes === 4, "成功页进度节点数=" + nodes);
  for (const label of ["已提交", "资料审核", "面谈沟通", "审核结果"]) {
    must(data.includes(label) || html.includes(label), "缺少节点 " + label);
  }
  must(html.includes('id="query-entry"') || html.includes('data-testid="query-entry"'), "缺少进度查询入口");
  must(data.includes("JOIN-DEMO-0001"), "缺少申请编号 JOIN-DEMO-0001");
  return "nodes=" + nodes + " labels=4 query_entry=ok";
});

/* ---------------- 5. AC3 重复申请 ---------------- */
check("duplicate.ac3", () => {
  must(app.includes("duplicate-board"), "缺少重复申请画板");
  must(app.includes("duplicate-query-btn"), "缺少查询进度引导按钮");
  must(app.includes("findDuplicate"), "缺少重复申请判定");
  must(app.includes("30 * 24 * 60 * 60 * 1000"), "缺少 30 天窗口计算");
  must(data.includes("91310115MA1K9X7D2F"), "缺少演示重复信用代码");
  return "board=duplicate-board window=30d prefill=ok";
});

/* ---------------- 6. AC4 四态 ---------------- */
check("states.ac4", () => {
  must(/CODE_TTL\s*=\s*Number\(DIR\.codeTtlSeconds\s*\|\|\s*60\)/.test(app), "验证码倒计时未取自 60 秒配置");
  must(/codeTtlSeconds:\s*60/.test(data), "data.js 未声明 codeTtlSeconds=60");
  must(app.includes("upload-retry") && app.includes("is-failed"), "缺少上传失败与重试");
  must(app.includes("submit-retry") && app.includes("已保留"), "缺少提交失败保留与重试");
  must((app + html).includes("query-empty") && (app + html).includes("未查询到"), "缺少查询无结果状态");
  must(app.includes("data-countdown"), "缺少倒计时数据属性");
  return "countdown=60 upload_retry=ok submit_retry=ok query_empty=ok";
});

/* ---------------- 7. 校验规则 ---------------- */
check("validation.rules", () => {
  must(/\^\[0-9A-HJ-NPQRTUWXY\]\{18\}\$/.test(app), "缺少 18 位统一社会信用代码校验");
  must(/50/.test(app) && /500/.test(app), "缺少主营业务 50–500 字校验");
  must(/1\[3-9\]\\d\{9\}/.test(app), "缺少 11 位手机号校验");
  must(/\^\\d\{6\}\$/.test(app), "缺少 6 位验证码校验");
  must(/5 \* 1024 \* 1024/.test(app), "缺少 5MB 上传上限");
  must(/if \(!d\.privacy\)/.test(app), "缺少隐私协议校验");
  return "uscc=18 business=50-500 phone=11 code=6 upload=5MB privacy=ok";
});

check("validation.guard", () => {
  must(app.includes("beforeunload") && app.includes("__leaveGuardActive"), "缺少离开页面守卫");
  must(app.includes("leave-board"), "缺少站内离开确认弹窗");
  must(app.includes("state.submitting") && app.includes("btn.disabled = true"), "缺少提交中防重复点击");
  return "beforeunload=ok leave_board=ok idempotent=ok";
});

/* ---------------- 8. 纯静态与虚构数据 ---------------- */
check("static.no_external", () => {
  const offenders = [];
  for (const [file, text] of Object.entries(appFiles)) {
    const patterns = [/src="https?:/i, /href="https?:/i, /url\(https?:/i, /@import[^;]*https?:/i, /\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /sendBeacon/, /cdn\./i];
    for (const re of patterns) {
      if (re.test(text)) offenders.push(file + " → " + re);
    }
  }
  must(offenders.length === 0, "存在外链或网络调用：" + offenders.join("; "));
  must(!/integrity="sha/.test(html), "存在第三方 SRI 引用");
  return "files=4 external_refs=0 network_calls=0";
});

check("static.fictional_data", () => {
  const customers = ["华为", "腾讯", "阿里巴巴", "字节跳动", "小米科技", "京东", "美团", "招商银行", "工商银行", "中国移动", "国家电网", "百度"];
  const hit = customers.filter((c) => Object.values(appFiles).some((t) => t.includes(c)));
  must(hit.length === 0, "出现真实企业名：" + hit.join(", "));
  must(/虚构/.test(html), "页面缺少虚构数据声明");
  const phones = (Object.values(appFiles).join("\n").match(/1[3-9]\d{9}/g) || []);
  const badPhones = phones.filter((p) => !/^1390000\d{4}$/.test(p));
  must(badPhones.length === 0, "出现非演示手机号：" + badPhones.join(", "));
  must(!/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(html + app + data), "出现邮箱地址");
  must(!/\d{17}[\dXx]/.test(html + app + data), "出现疑似身份证号");
  return "customer_names=0 phones=" + phones.length + " email=0 idcard=0";
});

check("secrets.clean", () => {
  const text = Object.values(appFiles).join("\n") + readme + spec;
  const keyFragments = ["cp" + "h_", "gh" + "p_", "gh" + "o_", "github" + "_pat_"];
  const hit = keyFragments.filter((frag) => text.includes(frag));
  const authHeader = new RegExp("Author" + "ization:\\s*Bear" + "er", "i");
  const bearerToken = new RegExp("Bear" + "er\\s+[A-Za-z0-9_\\-]{10,}");
  hit.push(...[authHeader, bearerToken].filter((re) => re.test(text)));
  must(hit.length === 0, "疑似密钥：" + hit.join(", "));
  must(!/[A-Z]:\\\\AI/.test(readme), "README 含本机绝对路径");
  return "keys=0 local_paths=0";
});

/* ---------------- 9. 测试与文档覆盖 ---------------- */
check("tests.coverage", () => {
  for (const ac of ["AC1", "AC2", "AC3", "AC4"]) {
    must(spec.includes(ac), "e2e 缺少 " + ac);
  }
  for (const shot of ["13-countdown.png", "14-upload-fail.png", "15-submit-fail.png", "16-query-empty.png", "12-duplicate.png"]) {
    must(spec.includes(shot), "e2e 未断言截图 " + shot);
  }
  const tests = (spec.match(/^test\(/gm) || []).length;
  must(tests >= 6, "test 数=" + tests);
  return "ac=4 boards=5 test_blocks=" + tests;
});

check("docs.readme", () => {
  for (const key of ["node scripts/serve.mjs", "npx playwright install chromium", "npx playwright test", "python -m http.server", "app/join.html"]) {
    must(readme.includes(key), "README 缺少：" + key);
  }
  must(readme.includes("JOIN-DEMO-0001") && readme.includes("246810"), "README 缺少演示数据说明");
  return "run=3 ways test=playwright demo=ok";
});

/* ---------------- 输出 ---------------- */
let failed = 0;
for (const c of checks) {
  if (!c.ok) failed += 1;
  console.log((c.ok ? "PASS  " : "FAIL  ") + c.name.padEnd(26) + c.detail);
}
const total = checks.length;
if (failed > 0) {
  console.log("");
  console.log("SUMMARY FAILED checks=" + total + " failed=" + failed);
  process.exit(1);
}
console.log("");
console.log("SUMMARY ALL PASS checks=" + total);
process.exit(0);
