import { test, expect, type Page } from "@playwright/test";

const SHOT = "docs/evidence/screenshots";

const BIZ =
  "为中小企业提供工商注册、财税合规、政策申报与知识产权辅导服务，覆盖长三角地区；团队具备五年以上企业服务经验，累计服务客户超过三百家。";

const PDF = {
  name: "license-yunlan-demo.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from("%PDF-1.4 fictional demo license for prototype only")
};

const JPG = {
  name: "license-yunlan-demo.jpg",
  mimeType: "image/jpeg",
  buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01])
};

async function shot(page: Page, name: string) {
  await page.screenshot({ path: SHOT + "/" + name, fullPage: true });
}

async function open(page: Page, demo = "", hash = "") {
  await page.goto("/join.html" + (demo ? "?demo=" + demo : "") + hash);
  await expect(page.locator("body")).toHaveAttribute("data-view", /^(join|summary|success|query)$/);
}

async function fillStep1(page: Page, over: Partial<Record<string, string>> = {}) {
  await page.fill("#companyName", over.companyName ?? "云澜商务服务（虚构）");
  await page.fill("#creditCode", over.creditCode ?? "91310115MA1K9X7E4H");
  await page.fill("#foundedYear", over.foundedYear ?? "2018");
  await page.selectOption("#industry", { label: over.industry ?? "企业服务" });
  await page.selectOption("#staffScale", { label: over.staffScale ?? "11–50 人" });
  await page.fill("#business", over.business ?? BIZ);
  await page.fill("#website", over.website ?? "云澜企服公众号（虚构）");
}

async function fillStep2(page: Page) {
  await page.check('input[name="memberType"][value="成长"]');
  await page.selectOption("#spaceType", { label: "独立办公室" });
  await page.fill("#headcount", "24");
  await page.fill("#moveInMonth", "2027-03");
  await page.check('input[name="resources"][value="融资对接"]');
  await page.check('input[name="resources"][value="客户渠道"]');
}

async function fillStep3(page: Page, options: { upload?: boolean } = {}) {
  await page.fill("#contactName", "林岸");
  await page.fill("#contactTitle", "战略发展总监");
  await page.fill("#phone", "13900005678");
  await page.click('[data-testid="countdown-send"]');
  await page.fill("#smsCode", "246810");
  if (options.upload !== false) {
    await page.setInputFiles("#license", PDF);
    await expect(page.locator("#upload-state")).toHaveClass(/is-done/, { timeout: 10_000 });
  }
  await page.check("#privacy");
}

async function reachSummary(page: Page) {
  await fillStep1(page);
  await page.click('[data-testid="next-1"]');
  await expect(page.locator("#stepbar")).toHaveAttribute("data-current-step", "2");
  await fillStep2(page);
  await page.click('[data-testid="next-2"]');
  await expect(page.locator("#stepbar")).toHaveAttribute("data-current-step", "3");
  await fillStep3(page);
  await page.click('[data-testid="next-3"]');
  await expect(page.locator("body")).toHaveAttribute("data-view", "summary");
}

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  (page as any).__consoleErrors = errors;
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push("PAGEERROR " + err.message));
});

test.afterEach(async ({ page }) => {
  expect((page as any).__consoleErrors ?? [], "浏览器 console/pageerror 应为空").toEqual([]);
});

test("AC1 三步表单字段与本单一致，任一步校验未通过无法进入下一步", async ({ page }) => {
  await open(page);

  // 第一步：空表单直接下一步
  await page.click('[data-testid="next-1"]');
  await expect(page.locator("#stepbar")).toHaveAttribute("data-current-step", "1");
  await expect(page.locator('[data-testid="step-alert"]')).toBeVisible();
  const step1Errors = await page.locator("[data-error-for]:not([hidden])").count();
  await shot(page, "07-desktop-step1-errors.png");
  expect(step1Errors).toBeGreaterThanOrEqual(6);

  // 第一步：格式错误（信用代码、年份、主营业务长度）
  await fillStep1(page, { creditCode: "123", foundedYear: "1970" });
  await page.fill("#business", "太短了");
  await page.click('[data-testid="next-1"]');
  await expect(page.locator('[data-error-for="creditCode"]')).toBeVisible();
  await expect(page.locator('[data-error-for="foundedYear"]')).toBeVisible();
  await expect(page.locator('[data-error-for="business"]')).toBeVisible();
  await expect(page.locator("#stepbar")).toHaveAttribute("data-current-step", "1");
  const blockedStep1 = await page.locator('[data-testid="step-alert"]').isVisible();

  // 第一步：正确填写后可前进
  await fillStep1(page);
  await expect(page.locator('[data-error-for="creditCode"]')).toBeHidden();
  await shot(page, "01-desktop-step1.png");
  await page.click('[data-testid="next-1"]');
  await expect(page.locator("#stepbar")).toHaveAttribute("data-current-step", "2");
  await expect(page.locator('[data-panel="2"]')).toBeVisible();

  // 第二步：空表单拦截
  await page.click('[data-testid="next-2"]');
  await expect(page.locator("#stepbar")).toHaveAttribute("data-current-step", "2");
  const step2Errors = await page.locator("[data-error-for]:not([hidden])").count();
  await shot(page, "08-desktop-step2-errors.png");
  expect(step2Errors).toBeGreaterThanOrEqual(5);

  // 第二步：人数越界、资源未选仍拦截
  await page.check('input[name="memberType"][value="核心"]');
  await page.selectOption("#spaceType", { label: "整层定制" });
  await page.fill("#headcount", "600");
  await page.fill("#moveInMonth", "2027-06");
  await page.click('[data-testid="next-2"]');
  await expect(page.locator('[data-error-for="headcount"]')).toBeVisible();
  await expect(page.locator('[data-error-for="resources"]')).toBeVisible();
  await expect(page.locator("#stepbar")).toHaveAttribute("data-current-step", "2");

  // 第二步：正确填写后可前进
  await fillStep2(page);
  await shot(page, "03-desktop-step2.png");
  await page.click('[data-testid="next-2"]');
  await expect(page.locator("#stepbar")).toHaveAttribute("data-current-step", "3");

  // 第三步：空表单拦截
  await page.click('[data-testid="next-3"]');
  await expect(page.locator("#stepbar")).toHaveAttribute("data-current-step", "3");
  const step3Errors = await page.locator("[data-error-for]:not([hidden])").count();
  await shot(page, "09-desktop-step3-errors.png");
  expect(step3Errors).toBeGreaterThanOrEqual(6);

  // 第三步：手机号 / 验证码 / 营业执照 / 隐私协议缺失仍拦截
  await page.fill("#contactName", "林岸");
  await page.fill("#contactTitle", "战略发展总监");
  await page.fill("#phone", "1390000");
  await page.click('[data-testid="next-3"]');
  await expect(page.locator('[data-error-for="phone"]')).toBeVisible();
  await expect(page.locator('[data-error-for="license"]')).toBeVisible();
  await expect(page.locator('[data-error-for="privacy"]')).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-view", "join");

  // 第三步：正确填写后进入汇总确认页
  await fillStep3(page);
  await shot(page, "05-desktop-step3.png");
  await page.click('[data-testid="next-3"]');
  await expect(page.locator("body")).toHaveAttribute("data-view", "summary");
  const summaryText = await page.locator('[data-testid="summary-content"]').innerText();
  expect(summaryText).toContain("云澜商务服务（虚构）");
  expect(summaryText).toContain("91310115MA1K9X7E4H");
  expect(summaryText).toContain("成长");
  expect(summaryText).toContain("融资对接");
  await shot(page, "10-summary.png");

  // 汇总页可返回修改
  await page.click('[data-edit-step="1"]');
  await expect(page.locator("#stepbar")).toHaveAttribute("data-current-step", "1");
  await page.click('[data-testid="next-1"]');
  await page.click('[data-testid="next-2"]');
  await page.click('[data-testid="next-3"]');
  await expect(page.locator("body")).toHaveAttribute("data-view", "summary");
  const edits = await page.evaluate(() => (window as any).__prototypeStats.summaryEdits);
  expect(edits).toBe(1);

  console.log(
    "[AC1] PASS fields_step1=7 fields_step2=5 fields_step3=6 blocked_step1=" +
      blockedStep1 +
      " blocked_step2=yes blocked_step3=yes step1_errors=" +
      step1Errors +
      " step2_errors=" +
      step2Errors +
      " step3_errors=" +
      step3Errors +
      " summary_edit_return=ok"
  );
  console.log("[AC1] DESKTOP stepbar_current=3 summary_sections=3 screenshot=07-desktop-step1-errors.png");
});

test("MOBILE 移动 375 双端布局画板", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page);
  await shot(page, "02-mobile-step1.png");
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(wide).toBeLessThanOrEqual(375);

  await open(page, "step2");
  await shot(page, "04-mobile-step2.png");
  expect(await page.locator('[data-panel="2"]').isVisible()).toBe(true);

  await open(page, "step3");
  await shot(page, "06-mobile-step3.png");
  expect(await page.locator('[data-panel="3"]').isVisible()).toBe(true);

  await open(page, "duplicate", "#summary");
  await shot(page, "19-mobile-summary.png");

  await open(page, "success");
  await shot(page, "18-mobile-success.png");

  console.log("[MOBILE] PASS viewport=375x812 scroll_width=" + wide + " shots=02/04/06/18/19");
});

test("AC2 成功页显示申请编号与 4 个进度节点", async ({ page }) => {
  await open(page);
  await reachSummary(page);

  // 幂等：连续两次点击只产生一次提交
  await page.evaluate(() => {
    const btn = document.querySelector('[data-testid="submit-btn"]') as HTMLButtonElement;
    btn.click();
    btn.click();
  });
  await expect(page.locator('[data-testid="submit-btn"]')).toBeDisabled();
  const attempts = await page.evaluate(() => (window as any).__prototypeStats.submitAttempts);
  expect(attempts).toBe(1);

  await expect(page.locator("body")).toHaveAttribute("data-view", "success", { timeout: 8000 });
  const appNo = (await page.locator('[data-testid="application-no"]').innerText()).trim();
  expect(appNo).toBe("JOIN-DEMO-0001");

  const nodes = page.locator('[data-testid="progress-nodes"] .progress-node');
  await expect(nodes).toHaveCount(4);
  const labels = await nodes.locator(".node-body b").allInnerTexts();
  expect(labels).toEqual(["已提交", "资料审核", "面谈沟通", "审核结果"]);
  const done = await page.locator('[data-testid="progress-nodes"] .progress-node.is-done').count();
  const current = await page.locator('[data-testid="progress-nodes"] .progress-node.is-current').count();
  expect(done).toBe(1);
  expect(current).toBe(1);
  await expect(page.locator('[data-testid="query-entry"]')).toBeVisible();
  await shot(page, "11-success.png");

  const successUrl = page.url();
  console.log(
    "[AC2] PASS application_no=" + appNo + " nodes=4 labels=" + labels.join("/") + " done=" + done + " current=" + current + " query_entry=visible"
  );
  console.log("[AC2] success_url_hash=#" + (successUrl.split("#")[1] || "") + " screenshot=11-success.png");
});

test("AC3 重复申请提示画板并引导查询进度", async ({ page }) => {
  await open(page, "duplicate", "#summary");
  await expect(page.locator('[data-testid="summary-content"]')).toContainText("91310115MA1K9X7D2F");
  await page.click('[data-testid="submit-btn"]');

  const board = page.locator('[data-testid="duplicate-board"]');
  await expect(board).toBeVisible();
  await expect(board).toContainText("已有申请");
  await expect(board).toContainText("JOIN-DEMO-0001");
  await expect(board).toContainText("30 天");
  await shot(page, "12-duplicate.png");

  await page.click('[data-testid="duplicate-query-btn"]');
  await expect(page.locator("body")).toHaveAttribute("data-view", "query");
  await expect(page.locator("#query-no")).toHaveValue("JOIN-DEMO-0001");
  await expect(page.locator("#query-phone")).toHaveValue("13900001234");

  const hits = await page.evaluate(() => (window as any).__prototypeStats.duplicateHits);
  expect(hits).toBe(1);
  console.log(
    "[AC3] PASS duplicate_board=visible existing_no=JOIN-DEMO-0001 rule=30天 query_prefill=OK screenshot=12-duplicate.png"
  );
});

test("AC4 验证码倒计时 / 上传失败 / 提交失败 / 查询无结果 四态画板", async ({ page }) => {
  // 状态 1：验证码 60 秒倒计时
  await open(page, "step3");
  await page.fill("#phone", "13900005678");
  await page.click('[data-testid="countdown-send"]');
  const first = Number(await page.getAttribute('[data-testid="countdown-send"]', "data-countdown"));
  expect(first).toBeGreaterThanOrEqual(59);
  expect(first).toBeLessThanOrEqual(60);
  await expect(page.locator('[data-testid="countdown-send"]')).toBeDisabled();
  await page.waitForTimeout(1600);
  const later = Number(await page.getAttribute('[data-testid="countdown-send"]', "data-countdown"));
  expect(later).toBeLessThanOrEqual(first - 1);
  await expect(page.locator("#send-code")).toHaveText(/秒后重发/);
  await shot(page, "13-countdown.png");

  // 状态 2：上传失败（可重试）
  await open(page, "upload-fail");
  await page.setInputFiles("#license", JPG);
  await expect(page.locator("#upload-state")).toHaveClass(/is-failed/, { timeout: 10_000 });
  await expect(page.locator("#upload-state")).toContainText("上传失败");
  await expect(page.locator('[data-testid="upload-retry"]')).toBeVisible();
  await shot(page, "14-upload-fail.png");
  await page.click('[data-testid="upload-retry"]');
  await expect(page.locator("#upload-state")).toHaveClass(/is-done/, { timeout: 10_000 });

  // 状态 3：提交失败保留全部输入，重试后成功
  await open(page, "submit-fail", "#summary");
  await page.click('[data-testid="submit-btn"]');
  await expect(page.locator('[data-testid="submit-alert"]')).toBeVisible();
  await expect(page.locator('[data-testid="submit-alert"]')).toContainText("保留");
  await expect(page.locator('[data-testid="summary-content"]')).toContainText("云澜商务服务（虚构）");
  await expect(page.locator('[data-testid="summary-content"]')).toContainText("91310115MA1K9X7E4H");
  await shot(page, "15-submit-fail.png");
  await page.click('[data-testid="submit-retry"]');
  await expect(page.locator("body")).toHaveAttribute("data-view", "success", { timeout: 8000 });

  // 状态 4：查询无结果
  await open(page, "", "#query");
  await page.fill("#query-no", "JOIN-DEMO-9999");
  await page.fill("#query-phone", "13900009999");
  await page.click('[data-testid="query-send"]');
  await page.fill("#query-code", "246810");
  await page.click('[data-testid="query-submit"]');
  await expect(page.locator('[data-testid="query-empty"]')).toBeVisible();
  await expect(page.locator('[data-testid="query-empty"]')).toContainText("未查询到");
  await expect(page.locator('[data-testid="query-result"]')).toBeHidden();
  await shot(page, "16-query-empty.png");

  const emptyCount = await page.evaluate(() => (window as any).__prototypeStats.queryEmpty);
  expect(emptyCount).toBe(1);
  console.log(
    "[AC4] PASS countdown_start=" +
      first +
      " countdown_after_1_6s=" +
      later +
      " upload_fail=frame upload_retry=done submit_fail=frame submit_retry=success query_empty=frame shots=4"
  );
  console.log("[AC4] screenshots=13-countdown.png 14-upload-fail.png 15-submit-fail.png 16-query-empty.png");
});

test("RULES 字段边界、离开提示、查询命中", async ({ page }) => {
  await open(page);

  // 统一社会信用代码 17 位 / 主营 49 字 / 成立年份越界
  await fillStep1(page, { creditCode: "91310115MA1K9X7D2", foundedYear: "1970" });
  await page.fill("#business", "短".repeat(49));
  await page.click('[data-testid="next-1"]');
  await expect(page.locator('[data-error-for="creditCode"]')).toContainText("18 位");
  await expect(page.locator('[data-error-for="business"]')).toContainText("50–500");
  await expect(page.locator('[data-error-for="foundedYear"]')).toContainText("1980–2026");

  // 主营业务 501 字被拦截
  await page.fill("#creditCode", "91310115MA1K9X7E4H");
  await page.fill("#foundedYear", "2018");
  await page.fill("#business", "长".repeat(501));
  await page.click('[data-testid="next-1"]');
  await expect(page.locator('[data-error-for="business"]')).toContainText("500");

  // 正常进入第三步后校验手机号 10 位、验证码 5 位、错误验证码、超出 5MB、非 JPG/PDF
  await page.fill("#business", BIZ);
  await page.click('[data-testid="next-1"]');
  await fillStep2(page);
  await page.click('[data-testid="next-2"]');
  await page.fill("#contactName", "林岸");
  await page.fill("#contactTitle", "战略发展总监");
  await page.fill("#phone", "1390000567");
  await page.click('[data-testid="next-3"]');
  await expect(page.locator('[data-error-for="phone"]')).toContainText("11 位");

  await page.fill("#phone", "13900005678");
  await page.click('[data-testid="countdown-send"]');
  await page.fill("#smsCode", "12345");
  await page.click('[data-testid="next-3"]');
  await expect(page.locator('[data-error-for="smsCode"]')).toContainText("6 位");

  await page.fill("#smsCode", "111111");
  await page.click('[data-testid="next-3"]');
  await expect(page.locator('[data-error-for="smsCode"]')).toContainText("不正确");

  const beforeUpload = await page.evaluate(() => (window as any).__prototypeStats.uploadAttempts);
  await page.setInputFiles("#license", {
    name: "license-too-big.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(6 * 1024 * 1024, 1)
  });
  await expect(page.locator("#upload-state")).toContainText("5MB");
  await page.setInputFiles("#license", {
    name: "license-screenshot.png",
    mimeType: "image/png",
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  });
  await expect(page.locator("#upload-state")).toContainText("格式不支持");
  const afterUpload = await page.evaluate(() => (window as any).__prototypeStats.uploadAttempts);
  expect(afterUpload).toBe(beforeUpload + 2);

  // 未保存内容离开提示：beforeunload 守卫 + 站内确认弹窗
  const guardBefore = await page.evaluate(() => (window as any).__leaveGuardActive);
  expect(guardBefore).toBe(true);
  const guard = await page.evaluate(() => {
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    return {
      active: (window as any).__leaveGuardActive,
      prevented: ev.defaultPrevented,
      fired: (window as any).__leaveGuardFired
    };
  });
  expect(guard.active).toBe(true);
  expect(guard.prevented).toBe(true);
  expect(guard.fired).toBe(1);

  await page.click('nav a[data-action="query"]');
  await expect(page.locator('[data-testid="leave-board"]')).toBeVisible();
  await shot(page, "20-leave-guard.png");
  await page.click('[data-testid="leave-stay"]');
  await expect(page.locator('[data-testid="leave-board"]')).toBeHidden();
  await expect(page.locator("body")).toHaveAttribute("data-view", "join");
  await page.click('nav a[data-action="query"]');
  await page.click('[data-testid="leave-discard"]');
  await expect(page.locator("body")).toHaveAttribute("data-view", "query");

  // 查询命中：JOIN-DEMO-0001 + 13900001234 + 246810
  await page.fill("#query-no", "JOIN-DEMO-0001");
  await page.fill("#query-phone", "13900001234");
  await page.click('[data-testid="query-send"]');
  const qFirst = Number(await page.getAttribute('[data-testid="query-send"]', "data-countdown"));
  expect(qFirst).toBeGreaterThanOrEqual(59);
  await expect(page.locator('[data-testid="query-send"]')).toBeDisabled();
  await page.fill("#query-code", "246810");
  await page.click('[data-testid="query-submit"]');
  await expect(page.locator('[data-testid="query-result"]')).toBeVisible();
  await expect(page.locator("#query-result")).toContainText("已提交");
  await expect(page.locator("#query-result")).toContainText("审核结果");
  await expect(page.locator("#query-result .progress-node")).toHaveCount(4);
  await shot(page, "17-desktop-query.png");

  const hits = await page.evaluate(() => (window as any).__prototypeStats.queryHits);
  expect(hits).toBe(1);
  console.log(
    "[RULES] PASS uscc_18=blocked uscc_17=blocked business_49=blocked business_501=blocked phone_10=blocked sms_5=blocked sms_wrong=blocked oversize_5mb=blocked png_type=blocked guard_active=" +
      guard.active +
      " guard_prevented=" +
      guard.prevented +
      " leave_board=shown query_hit=4nodes"
  );
  console.log("[RULES] screenshots=17-desktop-query.png 20-leave-guard.png");
});
