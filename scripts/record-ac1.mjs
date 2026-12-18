#!/usr/bin/env node
// AC1 录屏脚本：三步表单「任一步未通过校验时无法进入下一步」完整过程。
// 真实 Chromium + 真实鼠标/键盘输入：Playwright context.recordVideo 录屏，ffmpeg 转 H.264 High / yuv420p / 25fps / faststart 的 mp4。
// 录制时注入的红色指针、点击水波纹与底部字幕只是 DOM/CSS 视觉叠层（__rec_ 前缀），不改 app/ 任何业务代码与数据。
// 用法：npm run record:ac1
// 可选环境变量：FFMPEG_PATH / FFPROBE_PATH（未设置时从 PATH 查找 ffmpeg / ffprobe）。
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "recordings");
const OUT_VIDEO = path.join(OUT_DIR, "ac1-step-validation.mp4");
const EVIDENCE_FILE = path.join(ROOT, "docs", "evidence", "ac1-step-validation-recording.log");
const RAW_DIR = path.join(ROOT, ".cache", "recordings");
const REL_VIDEO = "docs/recordings/ac1-step-validation.mp4";
const REL_LOG = "docs/evidence/ac1-step-validation-recording.log";
const VIEWPORT = { width: 1440, height: 1200 };
const MAX_BYTES = 8 * 1024 * 1024;
const CRF = "24";
const PRESET = "slow";
const FPS = 25;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 全部为虚构演示数据，与 tests/e2e/join.spec.ts 的演示值一致。
const DEMO = {
  companyName: "云澜商务服务（虚构）",
  creditCode: "91310115MA1K9X7E4H",
  foundedYear: "2018",
  industry: "企业服务",
  staffScale: "11–50 人",
  business: "为中小企业提供工商注册、财税合规、政策申报与知识产权辅导服务，覆盖长三角地区；团队具备五年以上企业服务经验，累计服务客户超过三百家。",
  website: "云澜企服公众号（虚构）",
  memberType: "成长",
  spaceType: "独立办公室",
  headcount: "24",
  moveInMonth: "2027-03",
  resources: ["融资对接", "客户渠道"],
  contactName: "林岸",
  contactTitle: "战略发展总监",
  phone: "13900005678",
  smsCode: "246810",
  pdf: {
    name: "license-yunlan-demo.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 fictional demo license for prototype only")
  }
};

const checks = [];
const timeline = [];
let recordT0 = Date.now();

function pass(tag, detail) {
  const line = "[AC1-REC] PASS " + tag + " " + detail;
  checks.push(line);
  console.log(line);
}

function mark(name, extra) {
  const sec = (Date.now() - recordT0) / 1000;
  timeline.push({ sec, name, extra: extra || "" });
  console.log("[record] +" + sec.toFixed(2) + "s " + name + (extra ? " " + extra : ""));
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function startServer() {
  const port = await getFreePort();
  const child = spawn(process.execPath, [path.join(ROOT, "scripts", "serve.mjs")], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
    stdio: "ignore",
    windowsHide: true
  });
  const base = "http://127.0.0.1:" + port;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(base + "/join.html");
      if (res.ok) return { child, base };
    } catch (error) {
      // 服务尚未就绪，继续轮询
    }
    await sleep(150);
  }
  child.kill();
  throw new Error("静态服务启动超时");
}

// 录屏专用纯视觉叠层（不改原型业务逻辑、不改样式文件）：红色指针 + 点击水波纹 + 底部字幕。
async function installOverlay(page) {
  await page.evaluate(() => {
    const style = document.createElement("style");
    style.id = "__rec_style";
    style.textContent = [
      "#__rec_cursor{position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .12s ease;}",
      "#__rec_cursor .__dot{position:absolute;left:0;top:0;width:16px;height:16px;border-radius:50%;background:rgba(255,59,48,.95);border:2px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.5);transform:translate(-50%,-50%);transition:transform .1s ease;}",
      "#__rec_cursor.__pressed .__dot{transform:translate(-50%,-50%) scale(.78);}",
      "#__rec_cursor .__ring{position:absolute;left:0;top:0;width:46px;height:46px;border-radius:50%;border:2px solid rgba(255,59,48,.92);transform:translate(-50%,-50%) scale(.4);opacity:0;}",
      "#__rec_cursor.__pressed .__ring{animation:__rec_pulse .56s ease-out;}",
      "@keyframes __rec_pulse{from{opacity:.95;transform:translate(-50%,-50%) scale(.45);}to{opacity:0;transform:translate(-50%,-50%) scale(1.65);}}",
      "#__rec_caption{position:fixed;left:50%;bottom:12px;transform:translateX(-50%);max-width:94vw;padding:8px 22px;border-radius:22px;background:rgba(15,23,42,.93);color:#fff;font:500 16px/1.4 \"Microsoft YaHei\",\"PingFang SC\",\"Noto Sans SC\",sans-serif;letter-spacing:.2px;white-space:nowrap;box-shadow:0 8px 24px rgba(15,23,42,.28);z-index:2147483647;pointer-events:none;text-align:center;}"
    ].join("\n");
    document.head.appendChild(style);
    const cursor = document.createElement("div");
    cursor.id = "__rec_cursor";
    cursor.innerHTML = '<span class="__ring"></span><span class="__dot"></span>';
    const caption = document.createElement("div");
    caption.id = "__rec_caption";
    caption.textContent = "";
    document.body.append(cursor, caption);
    let pressTimer = 0;
    window.addEventListener("mousemove", (event) => {
      cursor.style.transform = "translate(" + event.clientX + "px, " + event.clientY + "px)";
      cursor.style.opacity = "1";
    }, true);
    window.addEventListener("mousedown", () => {
      if (pressTimer) { clearTimeout(pressTimer); pressTimer = 0; }
      cursor.classList.remove("__pressed");
      void cursor.offsetWidth;
      cursor.classList.add("__pressed");
    }, true);
    window.addEventListener("mouseup", () => {
      pressTimer = window.setTimeout(() => { cursor.classList.remove("__pressed"); pressTimer = 0; }, 560);
    }, true);
  });
}

async function caption(page, text) {
  await page.evaluate((value) => {
    const node = document.getElementById("__rec_caption");
    if (node) { node.textContent = value; node.style.display = "block"; }
  }, text);
}

async function centerOf(locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error("目标元素不可见，无法点击");
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

// 真实鼠标移动 + 按下/抬起（不使用 locator.click / element.click）。
async function humanClick(page, locator, steps = 18) {
  const point = await centerOf(locator);
  await page.mouse.move(point.x, point.y, { steps });
  await sleep(180);
  await page.mouse.down();
  await sleep(80);
  await page.mouse.up();
  return point;
}

async function moveTo(page, locator, steps = 14) {
  const point = await centerOf(locator);
  await page.mouse.move(point.x, point.y, { steps });
  await sleep(180);
  return point;
}

async function typeInto(page, selector, text, delay) {
  const locator = page.locator(selector);
  await humanClick(page, locator, 14);
  await sleep(110);
  await page.keyboard.type(text, { delay });
  await sleep(150);
}

async function chooseOption(page, selector, label) {
  await moveTo(page, page.locator(selector), 14);
  await sleep(120);
  await page.locator(selector).selectOption({ label });
  await sleep(260);
}

async function snapshot(page) {
  return page.evaluate(() => {
    const alert = document.querySelector("#step-alert");
    const r = alert.getBoundingClientRect();
    const errorNodes = Array.from(document.querySelectorAll("[data-error-for]")).filter((el) => !el.hidden && el.offsetParent !== null && el.textContent.trim());
    const visiblePanels = Array.from(document.querySelectorAll(".step-panel")).filter((el) => !el.hidden).map((el) => el.getAttribute("data-panel"));
    const steps = Array.from(document.querySelectorAll("#stepbar .step")).map((el) => ({
      step: el.getAttribute("data-step"),
      current: el.classList.contains("is-current"),
      done: el.classList.contains("is-done"),
      aria: el.getAttribute("aria-current")
    }));
    const st = window.__prototypeStats;
    return {
      view: document.body.getAttribute("data-view"),
      currentStep: document.querySelector("#stepbar").getAttribute("data-current-step"),
      visiblePanels,
      steps,
      alertVisible: !alert.hidden && getComputedStyle(alert).display !== "none" && r.width > 0 && r.height > 0,
      alertInViewport: r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight,
      alertTitle: document.querySelector("#step-alert-title").textContent.trim(),
      alertText: document.querySelector("#step-alert-text").textContent.trim(),
      alertRect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      errors: errorNodes.map((el) => el.getAttribute("data-error-for")),
      stats: {
        blockedSteps: st.blockedSteps,
        stepAdvances: st.stepAdvances,
        submitAttempts: st.submitAttempts,
        summaryEdits: st.summaryEdits,
        uploadAttempts: st.uploadAttempts,
        codeSends: st.codeSends
      },
      scrollY: Math.round(window.scrollY)
    };
  });
}

function assertBlocked(snap, step, fields, expectedBlocked, expectedAdvances) {
  assert.equal(snap.view, "join", "被拦截后应仍在入会申请视图");
  assert.equal(snap.currentStep, String(step), "被拦截后步骤条应停在当前步");
  assert.deepEqual(snap.visiblePanels, [String(step)], "只应显示当前步骤面板");
  const current = snap.steps.filter((s) => s.current);
  assert.equal(current.length, 1, "步骤条只能有一个当前步");
  assert.equal(current[0].step, String(step));
  assert.equal(snap.alertVisible, true, "应出现步骤拦截提示");
  assert.equal(snap.alertInViewport, true, "拦截提示应在视口内可见");
  assert.equal(snap.alertTitle, "无法进入下一步");
  assert.ok(snap.alertText.includes("本步有 " + fields.length + " 项未通过校验"), "提示应汇总未通过项数");
  assert.deepEqual(snap.errors, fields, "逐字段红字错误应与该步未填项一致");
  assert.equal(snap.stats.blockedSteps, expectedBlocked, "blockedSteps 应递增");
  assert.equal(snap.stats.stepAdvances, expectedAdvances, "被拦截时 stepAdvances 不应变化");
  assert.equal(snap.stats.submitAttempts, 0, "AC1 录屏不触发提交");
}

function assertFilledIdle(snap, step, blocked, advances) {
  assert.equal(snap.view, "join");
  assert.equal(snap.currentStep, String(step));
  assert.deepEqual(snap.visiblePanels, [String(step)]);
  assert.equal(snap.alertVisible, false, "填好后顶部拦截提示应收起");
  assert.equal(snap.errors.length, 0, "填好后不应残留字段错误");
  assert.equal(snap.stats.blockedSteps, blocked);
  assert.equal(snap.stats.stepAdvances, advances);
  assert.equal(snap.stats.submitAttempts, 0);
}

function findTool(envKey, name) {
  const candidates = [];
  if (process.env[envKey]) candidates.push(process.env[envKey]);
  candidates.push(name);
  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ["-version"], { stdio: "ignore" });
    if (probe.status === 0) return candidate;
  }
  throw new Error("未找到 " + name + "；请安装并加入 PATH，或通过环境变量 " + envKey + " 指向可执行文件");
}

function sha256File(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

async function main() {
  fs.rmSync(RAW_DIR, { recursive: true, force: true });
  fs.mkdirSync(RAW_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(EVIDENCE_FILE), { recursive: true });

  const { child: server, base } = await startServer();
  let browser;
  let context;
  let rawVideoPath = null;
  const pageErrors = [];
  const requests = [];
  try {
    browser = await chromium.launch({ headless: true });
    context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
      locale: "zh-CN",
      timezoneId: "Asia/Shanghai",
      recordVideo: { dir: RAW_DIR, size: VIEWPORT }
    });
    recordT0 = Date.now();
    const page = await context.newPage();
    const video = page.video();
    page.on("pageerror", (error) => pageErrors.push("pageerror: " + String(error)));
    page.on("console", (message) => { if (message.type() === "error") pageErrors.push("console: " + message.text()); });
    page.on("request", (request) => requests.push(request.url()));

    await page.goto(base + "/join.html", { waitUntil: "load" });
    await sleep(420);
    await installOverlay(page);
    await caption(page, "① 第一步空表单：点击「下一步：填写需求」");
    await sleep(250);
    const before = await snapshot(page);
    assert.equal(before.view, "join");
    assert.equal(before.currentStep, "1");
    assert.deepEqual(before.visiblePanels, ["1"]);
    assert.equal(before.alertVisible, false);
    assert.equal(before.errors.length, 0);
    assert.equal(before.stats.blockedSteps, 0);
    assert.equal(before.stats.stepAdvances, 0);
    assert.equal(before.stats.submitAttempts, 0);
    pass("open.default", "view=join current_step=1 panel_visible=1 alert_hidden=yes field_errors=0 blocked_steps=0 step_advances=0");
    await sleep(1150);
    mark("step1_empty_ready", "caption=第一步空表单，准备点击下一步");

    // ① 第一步空表单点「下一步」→ 停在第一步并出现「无法进入下一步」
    await humanClick(page, page.locator('[data-testid="next-1"]'));
    await sleep(360);
    const block1 = await snapshot(page);
    const step1Fields = ["companyName", "creditCode", "foundedYear", "industry", "staffScale", "business"];
    assertBlocked(block1, 1, step1Fields, 1, 0);
    assert.ok(block1.alertText.includes("企业名称、统一社会信用代码、成立年份、所属行业、人员规模、主营业务"));
    pass("step1.empty_next_blocked", "view=join current_step=1 panel_visible=1 alert_visible=yes alert_in_viewport=yes alert_title=无法进入下一步 alert_y=" + block1.alertRect.y + "px field_errors=6 fields=" + block1.errors.join(",") + " blocked_steps=1 step_advances=0");
    await caption(page, "① 被拦截：仍停在第一步 · 顶部提示「无法进入下一步」· 6 项错误");
    mark("step1_blocked", "alert_y=" + block1.alertRect.y + "px");
    await sleep(2300);

    // ② 填写第一步（真实点击字段 + 键盘输入；下拉框悬停指针后选择）
    await caption(page, "② 填写第一步（虚构演示数据）：企业名称、信用代码、年份、行业、规模、主营业务、公众号");
    await sleep(450);
    await typeInto(page, "#companyName", DEMO.companyName, 30);
    await typeInto(page, "#creditCode", DEMO.creditCode, 28);
    await typeInto(page, "#foundedYear", DEMO.foundedYear, 35);
    await chooseOption(page, "#industry", DEMO.industry);
    await chooseOption(page, "#staffScale", DEMO.staffScale);
    await typeInto(page, "#business", DEMO.business, 12);
    await typeInto(page, "#website", DEMO.website, 28);
    await sleep(300);
    assert.equal(await page.inputValue("#companyName"), DEMO.companyName);
    assert.equal(await page.inputValue("#creditCode"), DEMO.creditCode);
    assert.equal(await page.inputValue("#foundedYear"), DEMO.foundedYear);
    assert.equal(await page.inputValue("#industry"), DEMO.industry);
    assert.equal(await page.inputValue("#staffScale"), DEMO.staffScale);
    assert.equal(await page.inputValue("#business"), DEMO.business);
    assert.equal(await page.inputValue("#website"), DEMO.website);
    assert.equal(await page.locator("#business-count").innerText(), String(DEMO.business.length) + " / 500");
    const afterFill1 = await snapshot(page);
    assertFilledIdle(afterFill1, 1, 1, 0);
    pass("step1.filled_errors_cleared", "fields_filled=7 values_ok=yes business_counter=" + DEMO.business.length + "/500 alert_hidden=yes field_errors=0 current_step=1 blocked_steps=1 step_advances=0");
    mark("step1_filled", "caption=第一步填写完成");
    await sleep(450);

    // ③ 填好第一步点「下一步」→ 进入第二步
    await caption(page, "② 第一步填写完成：点击「下一步：填写需求」");
    await sleep(1150);
    mark("step1_next_click");
    await humanClick(page, page.locator('[data-testid="next-1"]'));
    await page.waitForFunction((step) => document.querySelector("#stepbar").getAttribute("data-current-step") === String(step), 2, { timeout: 5000 });
    await sleep(430);
    const post1 = await snapshot(page);
    assert.equal(post1.view, "join");
    assert.equal(post1.currentStep, "2");
    assert.deepEqual(post1.visiblePanels, ["2"]);
    assert.equal(post1.alertVisible, false);
    assert.equal(post1.errors.length, 0);
    const st1 = post1.steps.find((s) => s.step === "1");
    const st2 = post1.steps.find((s) => s.step === "2");
    assert.equal(st1.done, true);
    assert.equal(st1.current, false);
    assert.equal(st2.current, true);
    assert.equal(st2.aria, "step");
    assert.equal(st2.done, false);
    assert.equal(post1.stats.stepAdvances, 1);
    assert.equal(post1.stats.blockedSteps, 1);
    assert.equal(post1.stats.submitAttempts, 0);
    pass("step1.next_advanced", "from_step=1 to_step=2 view=join panel_visible=2 panel1_hidden=yes panel3_hidden=yes alert_hidden=yes step1_done=yes step2_current=yes step_advances=1 blocked_steps=1");
    await caption(page, "③ 已进入第二步「需求信息」· 步骤条当前为第 2 步");
    mark("step2_entered", "caption=已进入第二步，步骤条当前第 2 步");
    await sleep(1650);

    // ④ 第二步空表单点「下一步」→ 停在第二步并出现「无法进入下一步」
    await caption(page, "③ 第二步空表单：点击「下一步：联系人与资料」");
    await sleep(1300);
    mark("step2_empty_click");
    await humanClick(page, page.locator('[data-testid="next-2"]'));
    await sleep(360);
    const block2 = await snapshot(page);
    const step2Fields = ["memberType", "spaceType", "headcount", "moveInMonth", "resources"];
    assertBlocked(block2, 2, step2Fields, 2, 1);
    assert.ok(block2.alertText.includes("意向会员类型、意向空间类型、意向人数、预计入驻时间、希望获得的资源"));
    pass("step2.empty_next_blocked", "view=join current_step=2 panel_visible=2 alert_visible=yes alert_in_viewport=yes alert_title=无法进入下一步 alert_y=" + block2.alertRect.y + "px field_errors=5 fields=" + block2.errors.join(",") + " blocked_steps=2 step_advances=1");
    await caption(page, "③ 被拦截：仍停在第二步 · 顶部提示「无法进入下一步」· 5 项错误");
    mark("step2_blocked", "alert_y=" + block2.alertRect.y + "px");
    await sleep(2300);

    // ⑤ 填写第二步（单选卡片/复选标签真实点击，下拉悬停选择，人数键入、月份填入）
    await caption(page, "④ 填写第二步：成长会员 / 独立办公室 / 24 人 / 2027-03 / 融资对接、客户渠道");
    await sleep(450);
    await humanClick(page, page.locator('label.radio-card:has(input[name="memberType"][value="成长"])'), 14);
    await sleep(280);
    await chooseOption(page, "#spaceType", DEMO.spaceType);
    await typeInto(page, "#headcount", DEMO.headcount, 90);
    await moveTo(page, page.locator("#moveInMonth"), 14);
    await sleep(150);
    await page.locator("#moveInMonth").fill(DEMO.moveInMonth);
    await sleep(300);
    for (const res of DEMO.resources) {
      await humanClick(page, page.locator('label.check:has(input[value="' + res + '"])'), 12);
      await sleep(300);
    }
    await sleep(350);
    assert.equal(await page.locator('input[name="memberType"][value="成长"]').isChecked(), true);
    assert.equal(await page.inputValue("#spaceType"), DEMO.spaceType);
    assert.equal(await page.inputValue("#headcount"), DEMO.headcount);
    assert.equal(await page.inputValue("#moveInMonth"), DEMO.moveInMonth);
    for (const res of DEMO.resources) assert.equal(await page.locator('input[name="resources"][value="' + res + '"]').isChecked(), true);
    assert.equal(await page.locator('input[name="resources"]:checked').count(), DEMO.resources.length);
    const afterFill2 = await snapshot(page);
    assertFilledIdle(afterFill2, 2, 2, 1);
    pass("step2.filled_errors_cleared", "memberType=成长 spaceType=独立办公室 headcount=24 moveInMonth=2027-03 resources=融资对接+客户渠道 alert_hidden=yes field_errors=0 current_step=2 blocked_steps=2 step_advances=1");
    mark("step2_filled", "caption=第二步填写完成");
    await sleep(450);

    // ⑥ 填好第二步点「下一步」→ 进入第三步
    await caption(page, "④ 第二步填写完成：点击「下一步：联系人与资料」");
    await sleep(1200);
    mark("step2_next_click");
    await humanClick(page, page.locator('[data-testid="next-2"]'));
    await page.waitForFunction((step) => document.querySelector("#stepbar").getAttribute("data-current-step") === String(step), 3, { timeout: 5000 });
    await sleep(430);
    const post2 = await snapshot(page);
    assert.equal(post2.view, "join");
    assert.equal(post2.currentStep, "3");
    assert.deepEqual(post2.visiblePanels, ["3"]);
    assert.equal(post2.alertVisible, false);
    assert.equal(post2.errors.length, 0);
    const s1 = post2.steps.find((s) => s.step === "1");
    const s2 = post2.steps.find((s) => s.step === "2");
    const s3 = post2.steps.find((s) => s.step === "3");
    assert.equal(s1.done, true);
    assert.equal(s2.done, true);
    assert.equal(s2.current, false);
    assert.equal(s3.current, true);
    assert.equal(s3.aria, "step");
    assert.equal(s3.done, false);
    assert.equal(post2.stats.stepAdvances, 2);
    assert.equal(post2.stats.blockedSteps, 2);
    assert.equal(post2.stats.submitAttempts, 0);
    pass("step2.next_advanced", "from_step=2 to_step=3 view=join panel_visible=3 panel1_hidden=yes panel2_hidden=yes alert_hidden=yes step1_done=yes step2_done=yes step3_current=yes step_advances=2 blocked_steps=2");
    await caption(page, "⑤ 已进入第三步「联系人与资料」· 步骤条当前为第 3 步");
    mark("step3_entered", "caption=已进入第三步，步骤条当前第 3 步");
    await sleep(1650);

    // ⑦ 第三步空表单点「下一步」→ 停在第三步并出现「无法进入下一步」
    await caption(page, "⑤ 第三步空表单：点击「下一步：确认信息」");
    await sleep(1300);
    mark("step3_empty_click");
    await humanClick(page, page.locator('[data-testid="next-3"]'));
    await sleep(360);
    const block3 = await snapshot(page);
    const step3Fields = ["contactName", "contactTitle", "phone", "smsCode", "license", "privacy"];
    assertBlocked(block3, 3, step3Fields, 3, 2);
    assert.ok(block3.alertText.includes("联系人姓名、职务、手机号、短信验证码、营业执照扫描件、隐私协议"));
    pass("step3.empty_next_blocked", "view=join current_step=3 panel_visible=3 alert_visible=yes alert_in_viewport=yes alert_title=无法进入下一步 alert_y=" + block3.alertRect.y + "px field_errors=6 fields=" + block3.errors.join(",") + " blocked_steps=3 step_advances=2");
    await caption(page, "⑤ 被拦截：仍停在第三步 · 顶部提示「无法进入下一步」· 6 项错误");
    mark("step3_blocked", "alert_y=" + block3.alertRect.y + "px");
    await sleep(2300);

    // ⑧ 填写第三步：联系人 / 职务 / 手机号 → 获取验证码（60 秒倒计时）→ 演示码 → 上传虚构 PDF → 隐私勾选
    await caption(page, "⑥ 填写联系人、职务、手机号 → 点击「获取验证码」出现 60 秒倒计时");
    await sleep(500);
    await typeInto(page, "#contactName", DEMO.contactName, 110);
    await typeInto(page, "#contactTitle", DEMO.contactTitle, 55);
    await typeInto(page, "#phone", DEMO.phone, 45);
    await sleep(200);
    assert.equal(await page.inputValue("#contactName"), DEMO.contactName);
    assert.equal(await page.inputValue("#contactTitle"), DEMO.contactTitle);
    assert.equal(await page.inputValue("#phone"), DEMO.phone);
    await humanClick(page, page.locator('[data-testid="countdown-send"]'), 14);
    await sleep(380);
    const code = await page.evaluate(() => {
      const b = document.querySelector("#send-code");
      return {
        disabled: b.disabled,
        countdown: Number(b.getAttribute("data-countdown") || 0),
        text: b.textContent.trim(),
        hint: document.querySelector("#code-hint").textContent.trim()
      };
    });
    assert.equal(code.disabled, true);
    assert.ok(code.countdown >= 55 && code.countdown <= 60, "倒计时应从 60 秒开始，实测 " + code.countdown);
    assert.ok(/秒后重发$/.test(code.text), "按钮应显示重发倒计时");
    assert.ok(code.hint.includes("验证码已发送至 139****5678"));
    assert.ok(code.hint.includes("演示码 246810"));
    pass("step3.code_countdown_started", "button_disabled=yes data_countdown=" + code.countdown + " button_text=" + code.text + " hint_ok=yes code_sends=1");
    mark("code_sent", "countdown=" + code.countdown + "s");
    await sleep(1200);

    await caption(page, "⑥ 输入演示验证码 246810 · 点击「选择文件」上传虚构营业执照 PDF");
    await sleep(350);
    await typeInto(page, "#smsCode", DEMO.smsCode, 90);
    assert.equal(await page.inputValue("#smsCode"), DEMO.smsCode);
    pass("step3.sms_code_typed", "digits=6 demo_code=246810 value_ok=yes");
    await sleep(150);

    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 5000 }),
      humanClick(page, page.locator(".upload-trigger"), 12)
    ]);
    await chooser.setFiles(DEMO.pdf);
    await page.locator("#upload-state.is-uploading").waitFor({ state: "visible", timeout: 3000 });
    await page.locator("#upload-state.is-done").waitFor({ state: "visible", timeout: 5000 });
    await sleep(250);
    const upload = await page.evaluate(() => ({
      cls: document.querySelector("#upload-state").className,
      text: document.querySelector("#upload-state").innerText.replace(/\s+/g, " ").trim(),
      attempts: window.__prototypeStats.uploadAttempts,
      failures: window.__prototypeStats.uploadFailures
    }));
    assert.ok(upload.cls.includes("is-done"));
    assert.ok(upload.text.includes("已上传"));
    assert.ok(upload.text.includes(DEMO.pdf.name));
    assert.equal(upload.attempts, 1);
    assert.equal(upload.failures, 0);
    pass("step3.license_uploaded", "state=is-done filename=" + DEMO.pdf.name + " text_ok=yes upload_attempts=1 upload_failures=0");
    mark("upload_done", "upload_state=is-done");
    await sleep(1350);

    await caption(page, "⑥ 勾选隐私协议「我已阅读并同意…」");
    await sleep(350);
    await humanClick(page, page.locator("#privacy"), 12);
    await sleep(300);
    assert.equal(await page.locator("#privacy").isChecked(), true);
    const afterFill3 = await snapshot(page);
    assertFilledIdle(afterFill3, 3, 3, 2);
    const codeState = await page.evaluate(() => ({ sends: window.__prototypeStats.codeSends, disabled: document.querySelector("#send-code").disabled, text: document.querySelector("#send-code").textContent.trim() }));
    assert.equal(codeState.sends, 1);
    assert.equal(codeState.disabled, true);
    assert.ok(/秒后重发$/.test(codeState.text));
    pass("step3.filled_errors_cleared", "contactName=林岸 contactTitle=战略发展总监 phone=139****5678 sms=246810 license=is-done privacy_checked=yes countdown_running=yes alert_hidden=yes field_errors=0 current_step=3 blocked_steps=3 step_advances=2");
    mark("step3_filled", "caption=隐私协议已勾选");
    await sleep(450);

    // ⑨ 填好第三步点「下一步」→ 进入汇总确认页（不点击提交）
    await caption(page, "⑥ 隐私协议已勾选：点击「下一步：确认信息」");
    await sleep(1300);
    mark("step3_next_click");
    await humanClick(page, page.locator('[data-testid="next-3"]'));
    await page.waitForFunction(() => document.body.getAttribute("data-view") === "summary", null, { timeout: 5000 });
    await sleep(480);
    const summary = await page.evaluate(() => {
      const content = document.querySelector("#summary-content");
      const sections = Array.from(content.querySelectorAll(".summary-section"));
      const edits = content.querySelectorAll("[data-edit-step]");
      const submit = document.querySelector("#submit-btn");
      const sb = submit.getBoundingClientRect();
      return {
        view: document.body.getAttribute("data-view"),
        joinHidden: document.querySelector("#view-join").hidden,
        summaryVisible: !document.querySelector("#view-summary").hidden,
        summaryText: content.innerText.replace(/\s+/g, " ").trim(),
        sections: sections.length,
        edits: edits.length,
        editSteps: Array.from(edits).map((b) => b.getAttribute("data-edit-step")),
        alertHidden: document.querySelector("#step-alert").hidden,
        submitText: submit.textContent.trim(),
        submitEnabled: !submit.disabled,
        submitInViewport: sb.top >= 0 && sb.bottom <= window.innerHeight,
        submitAttempts: window.__prototypeStats.submitAttempts,
        stepAdvances: window.__prototypeStats.stepAdvances,
        blockedSteps: window.__prototypeStats.blockedSteps,
        hash: window.location.hash
      };
    });
    assert.equal(summary.view, "summary");
    assert.equal(summary.joinHidden, true);
    assert.equal(summary.summaryVisible, true);
    assert.equal(summary.sections, 3);
    assert.equal(summary.edits, 3);
    assert.deepEqual(summary.editSteps, ["1", "2", "3"]);
    assert.equal(summary.alertHidden, true);
    assert.equal(summary.submitText, "确认提交");
    assert.equal(summary.submitEnabled, true);
    assert.equal(summary.submitInViewport, true);
    assert.equal(summary.submitAttempts, 0);
    assert.equal(summary.stepAdvances, 3);
    assert.equal(summary.blockedSteps, 3);
    assert.equal(summary.hash, "#summary");
    const summaryNeedles = [
      DEMO.companyName, DEMO.creditCode, DEMO.foundedYear + " 年", DEMO.industry, DEMO.staffScale, DEMO.business, DEMO.website,
      DEMO.memberType, DEMO.spaceType, DEMO.headcount + " 人", DEMO.moveInMonth, DEMO.resources.join("、"),
      DEMO.contactName, DEMO.contactTitle, "139****5678", "已通过校验", DEMO.pdf.name, "已勾选"
    ];
    for (const needle of summaryNeedles) assert.ok(summary.summaryText.includes(needle), "汇总页缺少：" + needle);
    pass("step3.next_reached_summary", "view=summary join_hidden=yes summary_visible=yes from_step=3 alert_hidden=yes summary_sections=3 edit_buttons=3 edit_steps=1,2,3 summary_fields_checked=" + summaryNeedles.length + " values_ok=yes submit_btn_enabled=yes submit_in_viewport=yes submit_attempts=0 step_advances=3 blocked_steps=3");
    await caption(page, "✓ 校验通过：进入汇总确认页（企业信息 / 需求信息 / 联系人与资料 三段可修改）");
    mark("summary_entered", "caption=进入汇总确认页");
    await sleep(2000);
    await caption(page, "✓ 结论：三步空表单均被拦截停留；正确填写后依次进入第一步→第二步→第三步→汇总确认页");
    await sleep(2200);
    mark("record_end", "caption=录屏结论");

    assert.deepEqual(pageErrors, [], "浏览器 console/pageerror 应为空");
    const external = requests.filter((u) => !u.startsWith(base + "/"));
    assert.deepEqual(external, [], "录屏期间不应出现本地服务以外的请求");
    pass("runtime.clean", "page_errors=0 console_errors=0 requests=" + requests.length + " external_requests=0");

    mark("close_context");
    await context.close();
    context = null;
    rawVideoPath = await video.path();
    await browser.close();
    browser = null;
  } finally {
    if (context) { try { await context.close(); } catch (error) { /* 已关闭 */ } }
    if (browser) { try { await browser.close(); } catch (error) { /* 已关闭 */ } }
    try { server.kill(); } catch (error) { /* 已退出 */ }
  }

  assert.ok(rawVideoPath && fs.existsSync(rawVideoPath), "未取得 Playwright 原始录屏文件");
  const rawWebmBytes = fs.statSync(rawVideoPath).size;
  const ffmpeg = findTool("FFMPEG_PATH", "ffmpeg");
  let ffprobe = process.env.FFPROBE_PATH;
  if (!ffprobe) {
    const sibling = path.join(path.dirname(ffmpeg), process.platform === "win32" ? "ffprobe.exe" : "ffprobe");
    ffprobe = fs.existsSync(sibling) ? sibling : "ffprobe";
  }
  const tmpMp4 = path.join(RAW_DIR, "ac1-step-validation.tmp.mp4");
  fs.rmSync(tmpMp4, { force: true });
  const convert = spawnSync(ffmpeg, [
    "-y", "-hide_banner", "-loglevel", "error", "-i", rawVideoPath,
    "-an", "-map_metadata", "-1", "-c:v", "libx264", "-preset", PRESET, "-crf", CRF,
    "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", String(FPS), "-movflags", "+faststart", tmpMp4
  ], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  if (convert.status !== 0) throw new Error("ffmpeg 转码失败: " + (convert.stderr || "").trim());
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.rmSync(OUT_VIDEO, { force: true });
  fs.renameSync(tmpMp4, OUT_VIDEO);

  const probe = spawnSync(ffprobe, [
    "-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=codec_name,profile,width,height,pix_fmt,r_frame_rate,avg_frame_rate",
    "-show_entries", "format=duration,size,bit_rate,format_name",
    "-of", "json", OUT_VIDEO
  ], { encoding: "utf8" });
  if (probe.status !== 0) throw new Error("ffprobe 读取失败: " + (probe.stderr || "").trim());
  const info = JSON.parse(probe.stdout);
  const stream = info.streams[0];
  const duration = Number(info.format.duration);
  const bytes = fs.statSync(OUT_VIDEO).size;
  const sha256 = sha256File(OUT_VIDEO);
  assert.equal(stream.codec_name, "h264");
  assert.equal(stream.profile, "High");
  assert.equal(stream.width, VIEWPORT.width);
  assert.equal(stream.height, VIEWPORT.height);
  assert.equal(stream.pix_fmt, "yuv420p");
  assert.equal(stream.r_frame_rate, "25/1");
  assert.ok(duration >= 30 && duration <= 90, "录屏时长应在 30–90 秒，实测 " + duration);
  assert.ok(bytes <= MAX_BYTES, "录屏应不超过 8MB，实测 " + bytes + " 字节");
  const mp4 = fs.readFileSync(OUT_VIDEO);
  const moovAt = mp4.indexOf("moov");
  const mdatAt = mp4.indexOf("mdat");
  assert.ok(moovAt >= 0 && mdatAt >= 0 && moovAt < mdatAt, "faststart 校验失败：moov 应在 mdat 之前");

  const lines = [
    "# AC1 录屏实拍断言（机器可读；由 npm run record:ac1 生成）",
    "# 录屏内容：三步表单空表单各点一次「下一步」均被拦截停留，逐步正确填写后依次进入第二步、第三步、汇总确认页（未点击提交）。",
    "# 数据说明：全部为虚构演示数据；红色指针、点击水波纹与底部字幕为录制脚本在浏览器内注入的纯视觉叠层，不修改 app/ 业务代码。",
    ...checks,
    ...timeline.map((t) => "[AC1-REC] TIME +" + t.sec.toFixed(2) + "s " + t.name + (t.extra ? " " + t.extra : "")),
    "[AC1-REC] VIDEO file=" + REL_VIDEO + " container=mp4 codec=" + stream.codec_name + " profile=" + stream.profile + " width=" + stream.width + " height=" + stream.height + " pix_fmt=" + stream.pix_fmt + " fps=" + stream.r_frame_rate + " duration_s=" + duration.toFixed(2) + " bytes=" + bytes + " bit_rate=" + info.format.bit_rate + " faststart=yes encoder=libx264-preset" + PRESET + "-crf" + CRF + " sha256=" + sha256,
    "[AC1-REC] NOTE raw_webm_bytes=" + rawWebmBytes + " cached_in=.cache/recordings (gitignored, not committed)",
    "[AC1-REC] SUMMARY ALL PASS checks=" + checks.length + " blocked_steps=3 step_advances=3 summary_sections=3 video_bytes=" + bytes + " duration_s=" + duration.toFixed(2)
  ];
  fs.writeFileSync(EVIDENCE_FILE, lines.join("\n") + "\n", "utf8");
  console.log("[record] ok " + REL_VIDEO + " codec=h264 profile=" + stream.profile + " " + stream.width + "x" + stream.height + " duration_s=" + duration.toFixed(2) + " bytes=" + bytes);
  console.log("[record] sha256=" + sha256);
  console.log("[record] raw webm bytes=" + rawWebmBytes + " (cached in .cache/recordings, not committed)");
  console.log("[record] evidence=" + REL_LOG);
}

main().catch((error) => {
  console.error("[record] FAILED: " + (error && error.stack ? error.stack : error));
  process.exitCode = 1;
});
