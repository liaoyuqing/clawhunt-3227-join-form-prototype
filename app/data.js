// 3227 入会申请原型 · 虚构演示数据（无外部请求，无真实企业/个人信息）
(function () {
  "use strict";

  // 固定演示时钟，保证截图与断言可复现
  window.MOCK_NOW_ISO = "2026-12-12T10:00:00+08:00";
  // 演示短信验证码（虚构，仅用于原型交互）
  window.DEMO_CODE = "246810";

  window.MOCK_DIRECTORY = {
    industries: ["企业服务", "数字经济", "先进制造", "生命健康", "文化创意", "现代物流", "新能源", "其他"],
    staffScales: ["1–10 人", "11–50 人", "51–200 人", "201–500 人", "500 人以上"],
    memberTypes: [
      { value: "基础", label: "基础会员", desc: "空间使用 + 基础会员活动" },
      { value: "成长", label: "成长会员", desc: "空间使用 + 资源对接 + 活动" },
      { value: "核心", label: "核心会员", desc: "专属顾问 + 优先资源对接" }
    ],
    spaceTypes: ["开放工位", "独立办公室", "整层定制", "仅线上会员"],
    resources: ["融资对接", "客户渠道", "人才招聘", "政策申报", "行业交流"],
    minMoveInMonth: "2026-12",
    maxMoveInMonth: "2028-12",
    codeTtlSeconds: 60,
    licenseMaxBytes: 5 * 1024 * 1024
  };

  // 30 天内已存在的申请（虚构）：用于重复申请提示与进度查询演示
  window.EXISTING_APPLICATIONS = [
    {
      no: "JOIN-DEMO-0001",
      company: "云澜商务服务（虚构）",
      creditCode: "91310115MA1K9X7D2F",
      phone: "13900001234",
      submittedAt: "2026-12-10 14:20",
      submittedAtISO: "2026-12-10T14:20:00+08:00"
    }
  ];

  // 成功页固定展示内容（虚构）
  window.SUCCESS_APPLICATION = {
    no: "JOIN-DEMO-0001",
    submittedAt: "2026-12-12 10:00",
    nodes: [
      { key: "submitted", label: "已提交", state: "done", note: "2026-12-12 10:00" },
      { key: "review", label: "资料审核", state: "current", note: "预计 1–2 个工作日" },
      { key: "interview", label: "面谈沟通", state: "pending", note: "审核通过后安排" },
      { key: "result", label: "审核结果", state: "pending", note: "面谈后 3 个工作日" }
    ]
  };
})();