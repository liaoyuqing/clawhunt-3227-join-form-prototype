(function () {
  "use strict";

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var DIR = window.MOCK_DIRECTORY || {};
  var EXISTING = window.EXISTING_APPLICATIONS || [];
  var SUCCESS_APP = window.SUCCESS_APPLICATION || {};
  var DEMO_CODE = window.DEMO_CODE || "246810";
  var CODE_TTL = Number(DIR.codeTtlSeconds || 60);
  var MAX_BYTES = Number(DIR.licenseMaxBytes || 5 * 1024 * 1024);
  var MOCK_NOW = new Date(window.MOCK_NOW_ISO || "2026-12-12T10:00:00+08:00");

  var STEP_FIELDS = {
    1: ["companyName", "creditCode", "foundedYear", "industry", "staffScale", "business", "website"],
    2: ["memberType", "spaceType", "headcount", "moveInMonth", "resources"],
    3: ["contactName", "contactTitle", "phone", "smsCode", "license", "privacy"]
  };
  var FIELD_LABELS = {
    companyName: "企业名称",
    creditCode: "统一社会信用代码",
    foundedYear: "成立年份",
    industry: "所属行业",
    staffScale: "人员规模",
    business: "主营业务",
    website: "官网或公众号",
    memberType: "意向会员类型",
    spaceType: "意向空间类型",
    headcount: "意向人数",
    moveInMonth: "预计入驻时间",
    resources: "希望获得的资源",
    contactName: "联系人姓名",
    contactTitle: "职务",
    phone: "手机号",
    smsCode: "短信验证码",
    license: "营业执照扫描件",
    privacy: "隐私协议",
    queryNo: "申请编号",
    queryPhone: "手机号",
    queryCode: "短信验证码"
  };

  function emptyData() {
    return {
      companyName: "", creditCode: "", foundedYear: "", industry: "", staffScale: "", business: "", website: "",
      memberType: "", spaceType: "", headcount: "", moveInMonth: "", resources: [],
      contactName: "", contactTitle: "", phone: "", smsCode: "", privacy: false
    };
  }

  var state = {
    view: "join",
    step: 1,
    demo: "",
    data: emptyData(),
    errors: {},
    upload: { status: "idle", fileName: "", size: 0, error: "", retryable: false },
    code: { sent: false, deadline: 0, phone: "" },
    queryCode: { sent: false, deadline: 0, phone: "" },
    submitting: false,
    submitFailedOnce: false,
    uploadFailedOnce: false,
    submitted: null,
    dirty: false,
    query: { no: "", phone: "" },
    queryResult: null,
    queryAttempted: false,
    pendingNav: null
  };

  var stats = {
    stepAdvances: 0, blockedSteps: 0, summaryEdits: 0, submitAttempts: 0, submitFailures: 0,
    duplicateHits: 0, successes: 0, uploadAttempts: 0, uploadFailures: 0, uploadRetries: 0,
    codeSends: 0, querySends: 0, queryEmpty: 0, queryHits: 0, leavePrompts: 0
  };
  window.__prototypeStats = stats;
  window.__leaveGuardActive = false;
  window.__leaveGuardFired = 0;

  var guardAttached = false;
  var timers = {};

  function chars(v) { return Array.from(String(v == null ? "" : v).trim()).length; }
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function sizeText(bytes) {
    if (!bytes) return "0 KB";
    if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + " MB";
    return Math.max(1, Math.round(bytes / 1024)) + " KB";
  }
  function maskPhone(phone) {
    var p = String(phone || "");
    return p.length >= 7 ? p.slice(0, 3) + "****" + p.slice(-4) : p;
  }
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  /* ---------------- 数据与演示态 ---------------- */

  function demoData(over) {
    var base = {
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
      privacy: true
    };
    if (over) { Object.keys(over).forEach(function (k) { base[k] = over[k]; }); }
    return base;
  }

  function clearContact(d) {
    d.contactName = ""; d.contactTitle = ""; d.phone = ""; d.smsCode = ""; d.privacy = false;
    return d;
  }

  function applyDemo() {
    var params = new URLSearchParams(window.location.search);
    var demo = params.get("demo") || "";
    state.demo = demo;
    var stepParam = Number(params.get("step") || 0);
    var seed = EXISTING[0] || { no: "JOIN-DEMO-0001", phone: "13900001234", creditCode: "91310115MA1K9X7D2F", company: "云澜商务服务（虚构）", submittedAt: "2026-12-10 14:20" };

    if (demo === "success") {
      state.data = demoData();
      state.upload = { status: "done", fileName: "营业执照-云澜（虚构）.pdf", size: 812345, error: "", retryable: false };
      state.code = { sent: true, deadline: Date.now() + CODE_TTL * 1000, phone: state.data.phone };
      state.submitted = buildApplication();
      state.view = "success";
      state.dirty = false;
    } else if (demo === "duplicate") {
      state.data = demoData({ companyName: seed.company, creditCode: seed.creditCode, phone: seed.phone });
      state.upload = { status: "done", fileName: "营业执照-云澜（虚构）.pdf", size: 812345, error: "", retryable: false };
      state.code = { sent: true, deadline: Date.now() + CODE_TTL * 1000, phone: seed.phone };
      state.view = "summary";
      state.dirty = true;
    } else if (demo === "submit-fail") {
      state.data = demoData();
      state.upload = { status: "done", fileName: "营业执照-云澜（虚构）.pdf", size: 812345, error: "", retryable: false };
      state.code = { sent: true, deadline: Date.now() + CODE_TTL * 1000, phone: state.data.phone };
      state.submitFailedOnce = true;
      state.view = "summary";
      state.dirty = true;
    } else if (demo === "upload-fail") {
      state.data = demoData();
      state.uploadFailedOnce = true;
      state.step = 3;
      state.view = "join";
      state.dirty = true;
    } else if (demo === "step3") {
      state.data = clearContact(demoData());
      state.step = 3;
      state.view = "join";
      state.dirty = true;
    } else if (demo === "step2") {
      state.data = clearContact(demoData());
      state.data.memberType = ""; state.data.spaceType = ""; state.data.headcount = ""; state.data.moveInMonth = ""; state.data.resources = [];
      state.step = 2;
      state.view = "join";
      state.dirty = true;
    } else if (stepParam >= 1 && stepParam <= 3) {
      state.step = stepParam;
    }

    var hash = (window.location.hash || "").replace(/^#\/?/, "");
    if (hash === "join" || hash === "summary" || hash === "success" || hash === "query") {
      state.view = hash;
    }
    if (state.view === "success" && !state.submitted) { state.submitted = buildApplication(); }
  }

  /* ---------------- 渲染 ---------------- */

  function render() {
    $$(".view[data-view]").forEach(function (el) { el.hidden = el.getAttribute("data-view") !== state.view; });
    document.body.setAttribute("data-view", state.view);
    renderStepBar();
    if (state.view === "join") { renderPanel(); }
    if (state.view === "summary") { renderSummary(); }
    if (state.view === "success") { renderSuccess(); }
    if (state.view === "query") { renderQuery(); }
    renderUpload();
    updateLeaveGuard();
  }

  function renderStepBar() {
    $$("#stepbar .step").forEach(function (el) {
      var n = Number(el.getAttribute("data-step"));
      var current = state.view === "join" && n === state.step;
      var done = n < state.step || state.view === "summary" || state.view === "success";
      el.classList.toggle("is-current", current);
      el.classList.toggle("is-done", done && !current);
      if (current) { el.setAttribute("aria-current", "step"); } else { el.removeAttribute("aria-current"); }
    });
    $("#stepbar").setAttribute("data-current-step", String(state.step));
  }

  function renderPanel() {
    $$(".step-panel").forEach(function (el) { el.hidden = Number(el.getAttribute("data-panel")) !== state.step; });
    $("#join-form").setAttribute("data-step", String(state.step));
  }

  function clearFieldError(field) {
    var el = $('[data-field="' + field + '"]');
    if (el) {
      var box = el.closest(".field") || el;
      box.classList.remove("has-error");
    }
    var err = $('[data-error-for="' + field + '"]');
    if (err) { err.textContent = ""; err.hidden = true; }
  }

  function setFieldError(field, message) {
    var el = $('[data-field="' + field + '"]');
    if (el) {
      var box = el.closest(".field") || el;
      box.classList.add("has-error");
    }
    var err = $('[data-error-for="' + field + '"]');
    if (err) { err.textContent = message; err.hidden = false; }
  }

  function clearErrors(fields) {
    (fields || []).forEach(clearFieldError);
  }

  function hideStepAlert() {
    var box = $("#step-alert");
    box.hidden = true;
    $("#step-alert-text").textContent = "";
  }

  function showStepAlert(errors) {
    var fields = Object.keys(errors);
    var box = $("#step-alert");
    box.hidden = false;
    $("#step-alert-title").textContent = "无法进入下一步";
    $("#step-alert-text").textContent = "本步有 " + fields.length + " 项未通过校验：" +
      fields.map(function (f) { return FIELD_LABELS[f] || f; }).join("、") + "。请修改后再继续。";
    box.focus();
    var first = fields[0];
    var target = first === "memberType" || first === "resources" ? $('[data-field="' + first + '"] input') : $('[data-field="' + first + '"]');
    if (target && target.focus) { target.focus(); }
  }

  function updateCounter() {
    var el = $("#business");
    var box = $("#business-count");
    if (el && box) { box.textContent = chars(el.value) + " / 500"; }
  }

  function renderUpload() {
    var box = $("#upload-state");
    if (!box) return;
    var u = state.upload;
    box.className = "upload-state";
    if (u.status === "idle") { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    if (u.status === "uploading") {
      box.classList.add("is-uploading");
      box.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>正在上传 ' + esc(u.fileName) + "（" + sizeText(u.size) + "）…</span>";
    } else if (u.status === "failed") {
      box.classList.add("is-failed");
      box.innerHTML = "<span>⚠ " + esc(u.error) + "</span>" +
        (u.retryable ? '<button type="button" class="btn btn-sm btn-outline" id="upload-retry" data-testid="upload-retry">重试上传</button>' : "");
    } else if (u.status === "done") {
      box.classList.add("is-done");
      box.innerHTML = "<span>✓ 已上传：" + esc(u.fileName) + "（" + sizeText(u.size) + "）</span>" +
        '<button type="button" class="btn btn-sm btn-ghost" id="upload-remove" data-testid="upload-remove">移除</button>';
    }
  }

  function renderSummary() {
    var d = state.data;
    var sections = [
      {
        step: 1, title: "企业信息", rows: [
          ["企业名称", d.companyName],
          ["统一社会信用代码", d.creditCode],
          ["成立年份", d.foundedYear + " 年"],
          ["所属行业", d.industry],
          ["人员规模", d.staffScale],
          ["主营业务", d.business, true],
          ["官网或公众号", d.website || "未填写"]
        ]
      },
      {
        step: 2, title: "需求信息", rows: [
          ["意向会员类型", d.memberType],
          ["意向空间类型", d.spaceType],
          ["意向人数", d.headcount + " 人"],
          ["预计入驻时间", d.moveInMonth],
          ["希望获得的资源", d.resources.join("、")]
        ]
      },
      {
        step: 3, title: "联系人与资料", rows: [
          ["联系人姓名", d.contactName],
          ["职务", d.contactTitle],
          ["手机号", maskPhone(d.phone)],
          ["短信验证码", "已通过校验"],
          ["营业执照", state.upload.fileName + "（" + sizeText(state.upload.size) + "）"],
          ["隐私协议", "已勾选"]
        ]
      }
    ];
    var html = sections.map(function (sec) {
      return '<section class="summary-section" data-section="' + sec.step + '">' +
        '<div class="summary-head"><h2><span class="section-no">' + sec.step + "</span>" + esc(sec.title) + "</h2>" +
        '<button type="button" class="btn btn-ghost btn-sm" data-edit-step="' + sec.step + '">修改</button></div>' +
        '<dl class="summary-grid">' +
        sec.rows.map(function (row) {
          return '<div class="summary-item' + (row[2] ? " is-wide" : "") + '"><dt>' + esc(row[0]) + '</dt><dd class="v">' + esc(row[1]) + "</dd></div>";
        }).join("") +
        "</dl></section>";
    }).join("");
    $("#summary-content").innerHTML = html;
  }

  function renderSuccess() {
    var app = state.submitted || buildApplication();
    $("#application-no").textContent = app.no;
    $("#success-time").textContent = app.submittedAt;
    $("#success-phone").textContent = maskPhone(app.phone);
    $$("#success-progress .progress-node").forEach(function (el) {
      var n = Number(el.getAttribute("data-node"));
      var node = app.nodes[n - 1];
      if (!node) return;
      el.classList.toggle("is-done", node.state === "done");
      el.classList.toggle("is-current", node.state === "current");
      var small = el.querySelector(".node-body small");
      var stateEl = el.querySelector(".node-state");
      if (small) small.textContent = node.note;
      if (stateEl) stateEl.textContent = node.state === "done" ? "已完成" : node.state === "current" ? "进行中" : "待开始";
    });
    $("#current-node-pill").textContent = "进行中 · 资料审核";
  }

  function renderQuery() {
    if ($("#query-no") && document.activeElement !== $("#query-no")) { $("#query-no").value = state.query.no; }
    if ($("#query-phone") && document.activeElement !== $("#query-phone")) { $("#query-phone").value = state.query.phone; }
    var result = $("#query-result");
    var empty = $("#query-empty");
    if (state.queryResult) {
      empty.hidden = true;
      result.hidden = false;
      $("#result-no").textContent = state.queryResult.no;
      $("#result-time").textContent = state.queryResult.submittedAt;
    } else if (state.queryAttempted) {
      result.hidden = true;
      empty.hidden = false;
    } else {
      result.hidden = true;
      empty.hidden = true;
    }
  }

  function buildApplication() {
    return {
      no: (SUCCESS_APP && SUCCESS_APP.no) || "JOIN-DEMO-0001",
      company: state.data.companyName,
      creditCode: state.data.creditCode,
      phone: state.data.phone || (EXISTING[0] && EXISTING[0].phone) || "",
      submittedAt: (SUCCESS_APP && SUCCESS_APP.submittedAt) || "2026-12-12 10:00",
      nodes: JSON.parse(JSON.stringify((SUCCESS_APP && SUCCESS_APP.nodes) || []))
    };
  }

  /* ---------------- 表单同步与校验 ---------------- */

  function syncAll() {
    ["companyName", "creditCode", "foundedYear", "industry", "staffScale", "business", "website",
      "spaceType", "headcount", "moveInMonth", "contactName", "contactTitle", "phone", "smsCode"].forEach(function (f) {
      var el = $('[data-field="' + f + '"]');
      if (el) { state.data[f] = el.value; }
    });
    var mt = $('input[name="memberType"]:checked');
    state.data.memberType = mt ? mt.value : "";
    state.data.resources = $$('input[name="resources"]:checked').map(function (i) { return i.value; });
    state.data.privacy = !!($("#privacy") && $("#privacy").checked);
  }

  function hydrate() {
    Object.keys(state.data).forEach(function (k) {
      if (k === "resources" || k === "privacy" || k === "memberType") return;
      var el = $('[data-field="' + k + '"]');
      if (el) { el.value = state.data[k]; }
    });
    $$('input[name="memberType"]').forEach(function (i) { i.checked = i.value === state.data.memberType; });
    $$('input[name="resources"]').forEach(function (i) { i.checked = state.data.resources.indexOf(i.value) >= 0; });
    if ($("#privacy")) { $("#privacy").checked = !!state.data.privacy; }
    if ($("#query-no")) { $("#query-no").value = state.query.no; $("#query-phone").value = state.query.phone; }
    updateCounter();
  }

  function validateStep(n) {
    var d = state.data;
    var e = {};
    if (n === 1) {
      var name = String(d.companyName).trim();
      if (!name) { e.companyName = "请填写企业名称"; }
      else if (chars(name) < 2 || chars(name) > 60) { e.companyName = "企业名称须为 2–60 个字符（当前 " + chars(name) + " 个）"; }

      var code = String(d.creditCode).trim().toUpperCase();
      if (!code) { e.creditCode = "请填写统一社会信用代码"; }
      else if (!/^[0-9A-HJ-NPQRTUWXY]{18}$/.test(code)) { e.creditCode = "统一社会信用代码须为 18 位，仅含数字或大写字母（不含 I、O、S、V、Z）"; }

      var year = String(d.foundedYear).trim();
      if (!year) { e.foundedYear = "请填写成立年份"; }
      else if (!/^\d{4}$/.test(year) || Number(year) < 1980 || Number(year) > 2026) { e.foundedYear = "成立年份须为 1980–2026 的四位数字"; }

      if (!d.industry) { e.industry = "请选择所属行业"; }
      if (!d.staffScale) { e.staffScale = "请选择人员规模"; }

      var biz = String(d.business).trim();
      if (!biz) { e.business = "请填写主营业务"; }
      else if (chars(biz) < 50 || chars(biz) > 500) { e.business = "主营业务须为 50–500 个字符（当前 " + chars(biz) + " 个）"; }

      var site = String(d.website).trim();
      if (site) {
        if (/^https?:\/\//i.test(site)) {
          try {
            var u = new URL(site);
            if (!/^https?:$/.test(u.protocol) || !u.hostname) { e.website = "官网链接格式不正确，请填写完整的 http(s) 地址"; }
          } catch (err) {
            e.website = "官网链接格式不正确，请填写完整的 http(s) 地址";
          }
        } else if (chars(site) < 2 || chars(site) > 40) {
          e.website = "公众号名称须为 2–40 个字符，或填写完整的官网链接";
        }
      }
    } else if (n === 2) {
      if (["基础", "成长", "核心"].indexOf(d.memberType) < 0) { e.memberType = "请选择意向会员类型"; }
      if (!d.spaceType) { e.spaceType = "请选择意向空间类型"; }
      var hc = String(d.headcount).trim();
      if (!hc) { e.headcount = "请填写意向人数"; }
      else if (!/^\d+$/.test(hc) || Number(hc) < 1 || Number(hc) > 500) { e.headcount = "意向人数须为 1–500 的整数"; }
      var m = String(d.moveInMonth).trim();
      if (!m) { e.moveInMonth = "请选择预计入驻时间"; }
      else if (!/^\d{4}-\d{2}$/.test(m)) { e.moveInMonth = "预计入驻时间格式须为 YYYY-MM"; }
      else if (m < "2026-12" || m > "2028-12") { e.moveInMonth = "预计入驻时间须在 2026-12 至 2028-12 之间"; }
      if (!d.resources.length) { e.resources = "请至少选择一项希望获得的资源"; }
    } else {
      var cn = String(d.contactName).trim();
      if (!cn) { e.contactName = "请填写联系人姓名"; }
      else if (chars(cn) < 2 || chars(cn) > 20) { e.contactName = "联系人姓名须为 2–20 个字符"; }
      var ct = String(d.contactTitle).trim();
      if (!ct) { e.contactTitle = "请填写职务"; }
      else if (chars(ct) < 2 || chars(ct) > 20) { e.contactTitle = "职务须为 2–20 个字符"; }
      var phone = String(d.phone).trim();
      if (!phone) { e.phone = "请填写手机号"; }
      else if (!/^1[3-9]\d{9}$/.test(phone)) { e.phone = "手机号须为 11 位，且以 1 开头"; }
      var sms = String(d.smsCode).trim();
      if (!sms) { e.smsCode = "请填写短信验证码"; }
      else if (!/^\d{6}$/.test(sms)) { e.smsCode = "短信验证码须为 6 位数字"; }
      else if (!state.code.sent) { e.smsCode = "请先点击「获取验证码」发送短信验证码"; }
      else if (sms !== DEMO_CODE) { e.smsCode = "验证码不正确，请核对短信或使用演示码 246810"; }
      if (state.upload.status === "uploading") { e.license = "营业执照正在上传，请等待上传完成"; }
      else if (state.upload.status !== "done") { e.license = "请上传营业执照扫描件（JPG 或 PDF，不超过 5MB）"; }
      if (!d.privacy) { e.privacy = "请阅读并勾选隐私协议后再提交"; }
    }
    return e;
  }

  function attemptAdvance(from) {
    syncAll();
    var errors = validateStep(from);
    clearErrors(STEP_FIELDS[from]);
    Object.keys(errors).forEach(function (f) { setFieldError(f, errors[f]); });
    if (Object.keys(errors).length) {
      stats.blockedSteps += 1;
      state.errors = errors;
      showStepAlert(errors);
      return false;
    }
    hideStepAlert();
    state.errors = {};
    return true;
  }

  /* ---------------- 页面切换与离开提示 ---------------- */

  function setView(view, step) {
    state.view = view;
    if (step) { state.step = step; }
    state.errors = {};
    hideStepAlert();
    try { window.history.replaceState(null, "", "#" + view); } catch (err) { /* file:// 下忽略 */ }
    render();
    window.scrollTo(0, 0);
  }

  function onBeforeUnload(ev) {
    window.__leaveGuardFired += 1;
    ev.preventDefault();
    ev.returnValue = "";
    return "";
  }

  function updateLeaveGuard() {
    var active = !!state.dirty && !state.submitted && (state.view === "join" || state.view === "summary");
    window.__leaveGuardActive = active;
    if (active && !guardAttached) {
      window.addEventListener("beforeunload", onBeforeUnload);
      guardAttached = true;
    } else if (!active && guardAttached) {
      window.removeEventListener("beforeunload", onBeforeUnload);
      guardAttached = false;
    }
  }

  function requestLeave(target) {
    if (state.dirty && !state.submitted) {
      stats.leavePrompts += 1;
      state.pendingNav = target;
      openLeaveModal();
      return;
    }
    setView(target);
  }

  /* ---------------- 弹窗 ---------------- */

  function openModal(opts) {
    var backdrop = $("#modal-backdrop");
    var box = $("#modal");
    box.setAttribute("data-testid", opts.testid || "modal");
    $("#modal-title").textContent = opts.title;
    $("#modal-body").innerHTML = opts.bodyHtml;
    var actions = $("#modal-actions");
    actions.innerHTML = "";
    (opts.actions || []).forEach(function (a) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn " + (a.variant || "btn-ghost");
      btn.textContent = a.label;
      if (a.testid) { btn.setAttribute("data-testid", a.testid); }
      btn.addEventListener("click", function () { a.onClick(); });
      actions.appendChild(btn);
    });
    backdrop.hidden = false;
    box.focus();
    state.modalOpen = opts.testid || "modal";
  }

  function closeModal() {
    $("#modal-backdrop").hidden = true;
    $("#modal-body").innerHTML = "";
    $("#modal-actions").innerHTML = "";
    state.modalOpen = null;
  }

  function openLeaveModal() {
    openModal({
      testid: "leave-board",
      title: "有未保存的申请内容",
      bodyHtml: "<p>你填写的内容尚未提交，离开后本次填写会丢失。确定离开吗？</p>",
      actions: [
        { label: "继续填写", variant: "btn-ghost", testid: "leave-stay", onClick: closeModal },
        {
          label: "放弃并离开", variant: "btn-outline", testid: "leave-discard",
          onClick: function () {
            var target = state.pendingNav || "join";
            state.pendingNav = null;
            state.dirty = false;
            updateLeaveGuard();
            closeModal();
            setView(target);
          }
        }
      ]
    });
  }

  function openDuplicateModal(dup) {
    openModal({
      testid: "duplicate-board",
      title: "该企业已有申请，无法重复提交",
      bodyHtml: "<p>同一统一社会信用代码在 30 天内只能提交一次。系统检测到该企业已有申请，你可以直接查询进度。</p>" +
        '<dl class="kv"><dt>统一社会信用代码</dt><dd>' + esc(dup.creditCode) + "</dd>" +
        "<dt>已有申请编号</dt><dd><b>" + esc(dup.no) + "</b></dd>" +
        "<dt>提交时间</dt><dd>" + esc(dup.submittedAt) + "</dd></dl>" +
        "<p>如需补充资料或变更信息，请在查询进度后联系审核团队。</p>",
      actions: [
        {
          label: "查询进度", variant: "btn-primary", testid: "duplicate-query-btn",
          onClick: function () {
            closeModal();
            state.query.no = dup.no;
            state.query.phone = dup.phone;
            setView("query");
          }
        },
        { label: "我知道了", variant: "btn-ghost", testid: "duplicate-close", onClick: closeModal }
      ]
    });
  }

  function openPrivacyModal() {
    openModal({
      testid: "privacy-board",
      title: "入会申请隐私协议（演示）",
      bodyHtml: "<p>本原型仅用于展示入会申请交互，不收集、不存储、不上传任何信息。页面内全部企业、联系人与申请数据均为虚构。</p><p>正式协议将说明信息用途、保存期限、共享范围与用户权利；提交前需由法务审核。</p>",
      actions: [{ label: "我知道了", variant: "btn-primary", testid: "privacy-close", onClick: closeModal }]
    });
  }

  /* ---------------- 验证码倒计时 ---------------- */

  function tickCode(which) {
    var c = which === "query" ? state.queryCode : state.code;
    var btn = which === "query" ? $("#query-send") : $("#send-code");
    if (!btn) return;
    var left = Math.max(0, Math.ceil((c.deadline - Date.now()) / 1000));
    if (left > 0) {
      btn.disabled = true;
      btn.textContent = left + " 秒后重发";
      btn.setAttribute("data-countdown", String(left));
      timers[which] = window.setTimeout(function () { tickCode(which); }, 200);
    } else {
      btn.disabled = false;
      btn.textContent = "重新发送";
      btn.removeAttribute("data-countdown");
      timers[which] = null;
    }
  }

  function startCountdown(which, phone) {
    var c = which === "query" ? state.queryCode : state.code;
    c.sent = true;
    c.phone = phone;
    c.deadline = Date.now() + CODE_TTL * 1000;
    stats.codeSends += 1;
    if (timers[which]) { window.clearTimeout(timers[which]); }
    tickCode(which);
    var hint = which === "query" ? $("#query-code-hint") : $("#code-hint");
    if (hint) {
      hint.textContent = "验证码已发送至 " + maskPhone(phone) + "（虚构），演示码 246810，" + CODE_TTL + " 秒内可重发。";
    }
  }

  /* ---------------- 上传 ---------------- */

  function handleFile(file) {
    if (!file) return;
    stats.uploadAttempts += 1;
    var name = file.name || "license";
    var typeOk = /\.(jpe?g|pdf)$/i.test(name) && (!file.type || /^(image\/jpeg|application\/pdf)$/i.test(file.type));
    if (!typeOk) {
      state.upload = { status: "failed", fileName: name, size: file.size, error: "格式不支持：仅接受 JPG 或 PDF 文件，请重新选择。", retryable: false };
      renderUpload();
      clearFieldError("license");
      return;
    }
    if (file.size > MAX_BYTES) {
      state.upload = { status: "failed", fileName: name, size: file.size, error: "文件大小 " + sizeText(file.size) + "，超过 5MB 上限，请压缩后重新选择。", retryable: false };
      stats.uploadFailures += 1;
      renderUpload();
      clearFieldError("license");
      return;
    }
    clearFieldError("license");
    state.upload = { status: "uploading", fileName: name, size: file.size, error: "", retryable: false };
    renderUpload();
    var shouldFail = state.uploadFailedOnce;
    window.setTimeout(function () {
      if (shouldFail) {
        state.uploadFailedOnce = false;
        stats.uploadFailures += 1;
        state.upload = { status: "failed", fileName: name, size: file.size, error: "上传失败：网络异常（演示错误码 UPLOAD-503）。文件已保留，可重试。", retryable: true };
      } else {
        state.upload = { status: "done", fileName: name, size: file.size, error: "", retryable: false };
      }
      renderUpload();
    }, 520);
  }

  function retryUpload() {
    if (!state.upload.fileName) return;
    stats.uploadRetries += 1;
    var u = state.upload;
    state.upload = { status: "uploading", fileName: u.fileName, size: u.size, error: "", retryable: false };
    renderUpload();
    window.setTimeout(function () {
      state.upload = { status: "done", fileName: u.fileName, size: u.size, error: "", retryable: false };
      renderUpload();
    }, 420);
  }

  /* ---------------- 提交 ---------------- */

  function findDuplicate() {
    var code = String(state.data.creditCode).trim().toUpperCase();
    var cutoff = new Date(MOCK_NOW.getTime() - 30 * 24 * 60 * 60 * 1000);
    var list = EXISTING.slice();
    if (state.submitted) {
      list.push({ no: state.submitted.no, creditCode: state.submitted.creditCode, phone: state.submitted.phone, submittedAt: state.submitted.submittedAt, submittedAtISO: window.MOCK_NOW_ISO });
    }
    for (var i = 0; i < list.length; i += 1) {
      var item = list[i];
      if (String(item.creditCode || "").toUpperCase() !== code) continue;
      var at = item.submittedAtISO ? new Date(item.submittedAtISO) : new Date();
      if (at >= cutoff) { return item; }
    }
    return null;
  }

  async function submitApplication() {
    syncAll();
    if (state.submitting) return;
    for (var n = 1; n <= 3; n += 1) {
      var errs = validateStep(n);
      if (Object.keys(errs).length) {
        stats.blockedSteps += 1;
        state.step = n;
        state.view = "join";
        setView("join", n);
        clearErrors(STEP_FIELDS[n]);
        Object.keys(errs).forEach(function (f) { setFieldError(f, errs[f]); });
        showStepAlert(errs);
        return;
      }
    }
    stats.submitAttempts += 1;
    state.submitting = true;
    var btn = $("#submit-btn");
    var alertBox = $("#submit-alert");
    alertBox.hidden = true;
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    btn.textContent = "提交中…";
    await sleep(700);
    var dup = findDuplicate();
    if (dup) {
      stats.duplicateHits += 1;
      state.submitting = false;
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      btn.textContent = "确认提交";
      openDuplicateModal(dup);
      return;
    }
    if (state.submitFailedOnce) {
      state.submitFailedOnce = false;
      stats.submitFailures += 1;
      state.submitting = false;
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      btn.textContent = "重新提交";
      $("#submit-alert-text").textContent = "提交失败：网络超时（演示错误码 SUBMIT-502）。你填写的全部内容已保留，请点击「重新提交」重试。";
      alertBox.hidden = false;
      alertBox.scrollIntoView({ block: "center" });
      return;
    }
    state.submitting = false;
    btn.disabled = false;
    btn.removeAttribute("aria-busy");
    btn.textContent = "确认提交";
    state.submitted = buildApplication();
    state.dirty = false;
    stats.successes += 1;
    updateLeaveGuard();
    setView("success");
  }

  /* ---------------- 查询 ---------------- */

  function matchApplication(no, phone) {
    var list = EXISTING.slice();
    if (state.submitted) {
      list.push({ no: state.submitted.no, company: state.submitted.company, phone: state.submitted.phone, submittedAt: state.submitted.submittedAt, nodes: state.submitted.nodes });
    }
    for (var i = 0; i < list.length; i += 1) {
      if (String(list[i].no).toUpperCase() === no.toUpperCase() && String(list[i].phone) === phone) { return list[i]; }
    }
    return null;
  }

  function queryErrors() {
    var e = {};
    var no = String(state.query.no).trim();
    var phone = String(state.query.phone).trim();
    var code = String($("#query-code") ? $("#query-code").value : "").trim();
    if (!no) { e.queryNo = "请填写申请编号"; }
    else if (!/^JOIN-DEMO-\d{4}$/i.test(no)) { e.queryNo = "申请编号格式如 JOIN-DEMO-0001"; }
    if (!phone) { e.queryPhone = "请填写申请时使用的手机号"; }
    else if (!/^1[3-9]\d{9}$/.test(phone)) { e.queryPhone = "手机号须为 11 位"; }
    if (!code) { e.queryCode = "请填写短信验证码"; }
    else if (!/^\d{6}$/.test(code)) { e.queryCode = "验证码须为 6 位数字"; }
    else if (!state.queryCode.sent) { e.queryCode = "请先点击「获取验证码」发送短信验证码"; }
    else if (code !== DEMO_CODE) { e.queryCode = "验证码不正确，演示码为 246810"; }
    return e;
  }

  function submitQuery(ev) {
    if (ev) { ev.preventDefault(); }
    syncQuery();
    var errors = queryErrors();
    clearErrors(["queryNo", "queryPhone", "queryCode"]);
    Object.keys(errors).forEach(function (f) { setFieldError(f, errors[f]); });
    if (Object.keys(errors).length) {
      state.queryResult = null;
      state.queryAttempted = false;
      renderQuery();
      return;
    }
    stats.querySends += 1;
    state.queryResult = matchApplication(String(state.query.no).trim(), String(state.query.phone).trim());
    state.queryAttempted = true;
    if (state.queryResult) { stats.queryHits += 1; } else { stats.queryEmpty += 1; }
    renderQuery();
    var target = state.queryResult ? $("#query-result") : $("#query-empty");
    if (target) { target.scrollIntoView({ block: "center" }); }
  }

  function syncQuery() {
    var no = $("#query-no");
    var phone = $("#query-phone");
    if (no) { state.query.no = no.value; }
    if (phone) { state.query.phone = phone.value; }
  }

  /* ---------------- 初始化与事件 ---------------- */

  function resetAll() {
    state.data = emptyData();
    state.upload = { status: "idle", fileName: "", size: 0, error: "", retryable: false };
    state.code = { sent: false, deadline: 0, phone: "" };
    state.queryCode = { sent: false, deadline: 0, phone: "" };
    state.submitted = null;
    state.dirty = false;
    state.submitting = false;
    state.submitFailedOnce = false;
    state.uploadFailedOnce = false;
    state.query = { no: "", phone: "" };
    state.queryResult = null;
    state.queryAttempted = false;
    state.step = 1;
    if (timers.code) { window.clearTimeout(timers.code); }
    if (timers.query) { window.clearTimeout(timers.query); }
    ["#send-code", "#query-send"].forEach(function (sel) {
      var b = $(sel);
      if (b) { b.disabled = false; b.textContent = "获取验证码"; b.removeAttribute("data-countdown"); }
    });
    var hint = $("#code-hint");
    if (hint) { hint.textContent = "演示验证码为 246810（虚构），发送后 60 秒内可重发。"; }
    var qhint = $("#query-code-hint");
    if (qhint) { qhint.textContent = "演示验证码为 246810（虚构）。"; }
    if ($("#query-code")) { $("#query-code").value = ""; }
    hydrate();
    renderUpload();
    setView("join", 1);
  }

  function bindEvents() {
    var form = $("#join-form");
    var onEdit = function (ev) {
      syncAll();
      state.dirty = true;
      updateCounter();
      updateLeaveGuard();
      var t = ev.target;
      var field = t ? t.name || t.id : "";
      if (field && field !== "resources") { clearFieldError(field); }
      if (field === "resources" && t.checked) { clearFieldError("resources"); }
      if (field === "privacy") { clearFieldError("privacy"); }
      hideStepAlert();
    };
    form.addEventListener("input", onEdit);
    form.addEventListener("change", onEdit);

    $("#license").addEventListener("change", function (ev) {
      handleFile(ev.target.files && ev.target.files[0]);
      ev.target.value = "";
      state.dirty = true;
      updateLeaveGuard();
    });

    $("#upload-state").addEventListener("click", function (ev) {
      var retry = ev.target.closest("#upload-retry");
      if (retry) { retryUpload(); return; }
      var remove = ev.target.closest("#upload-remove");
      if (remove) {
        state.upload = { status: "idle", fileName: "", size: 0, error: "", retryable: false };
        renderUpload();
        state.dirty = true;
        updateLeaveGuard();
      }
    });

    $("#next-1").addEventListener("click", function () {
      if (!attemptAdvance(1)) return;
      stats.stepAdvances += 1;
      state.step = 2;
      render();
      window.scrollTo(0, 0);
    });
    $("#prev-2").addEventListener("click", function () { state.step = 1; hideStepAlert(); render(); window.scrollTo(0, 0); });
    $("#next-2").addEventListener("click", function () {
      if (!attemptAdvance(2)) return;
      stats.stepAdvances += 1;
      state.step = 3;
      render();
      window.scrollTo(0, 0);
    });
    $("#prev-3").addEventListener("click", function () { state.step = 2; hideStepAlert(); render(); window.scrollTo(0, 0); });
    $("#next-3").addEventListener("click", function () {
      if (!attemptAdvance(3)) return;
      stats.stepAdvances += 1;
      setView("summary");
    });
    $("#summary-back").addEventListener("click", function () { setView("join", 3); });
    $("#summary-content").addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-edit-step]");
      if (!btn) return;
      stats.summaryEdits += 1;
      setView("join", Number(btn.getAttribute("data-edit-step")));
    });
    $("#submit-btn").addEventListener("click", function () { submitApplication(); });
    $("#submit-retry").addEventListener("click", function () { submitApplication(); });

    $("#send-code").addEventListener("click", function () {
      syncAll();
      var phone = String(state.data.phone).trim();
      clearFieldError("phone");
      if (!/^1[3-9]\d{9}$/.test(phone)) {
        setFieldError("phone", "请先填写正确的 11 位手机号");
        var el = $("#phone");
        if (el) { el.focus(); }
        return;
      }
      startCountdown("code", phone);
    });

    $("#query-send").addEventListener("click", function () {
      syncQuery();
      var phone = String(state.query.phone).trim();
      clearFieldError("queryPhone");
      if (!/^1[3-9]\d{9}$/.test(phone)) {
        setFieldError("queryPhone", "请先填写正确的 11 位手机号");
        $("#query-phone").focus();
        return;
      }
      startCountdown("query", phone);
    });

    $("#query-form").addEventListener("submit", submitQuery);
    $("#query-again").addEventListener("click", function () {
      state.queryResult = null;
      state.queryAttempted = false;
      renderQuery();
      if ($("#query-code")) { $("#query-code").value = ""; }
      $("#query-no").focus();
    });
    $("#query-back").addEventListener("click", function () {
      state.queryResult = null;
      state.queryAttempted = false;
      renderQuery();
    });
    $("#query-form").addEventListener("input", function (ev) {
      syncQuery();
      var t = ev.target;
      if (t && t.name) { clearFieldError(t.name); }
    });

    $("#privacy-link").addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      openPrivacyModal();
    });
    $("#privacy-link").addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); ev.stopPropagation(); openPrivacyModal(); }
    });

    $("#copy-appno").addEventListener("click", function () {
      var text = $("#application-no").textContent;
      var done = function () { $("#copy-appno").textContent = "已复制"; window.setTimeout(function () { $("#copy-appno").textContent = "复制编号"; }, 1600); };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, done);
        } else {
          done();
        }
      } catch (err) { done(); }
    });

    $("#restart").addEventListener("click", resetAll);

    document.addEventListener("click", function (ev) {
      var a = ev.target.closest("[data-action]");
      if (!a) return;
      var action = a.getAttribute("data-action");
      var href = a.getAttribute("href");
      if (href && href.charAt(0) === "#") { ev.preventDefault(); }
      if (action === "home") { requestLeave("join"); }
      else if (action === "query") {
        if (state.submitted) { setView("query"); } else { requestLeave("query"); }
      }
    });

    $("#modal-backdrop").addEventListener("click", function (ev) {
      if (ev.target === $("#modal-backdrop")) { closeModal(); }
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && state.modalOpen) { closeModal(); }
    });
  }

  function init() {
    applyDemo();
    hydrate();
    bindEvents();
    render();
    if (state.view === "query" && state.query.no) { syncQuery(); }
  }

  init();
})();
