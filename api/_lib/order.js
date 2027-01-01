const crypto = require("crypto");
const { query, withTransaction } = require("./db");
const { priceOrder } = require("./pricing");
const { sendJson, parseBody, isLimited } = require("./http");
const { createTransport, ownerAddress } = require("./mail");
const { METHODS, methodLabel, isEnabled } = require("./methods");
const { attachUpload, checkUpload, uploadLines } = require("./uploads");
const site = require("../../site-config.js");

const LINK_TTL_HOURS = 24;
const CODE = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

const text = (value, max = 2000) => String(value == null ? "" : value).trim().slice(0, max);
const line = (value, max) => text(value, max).replace(/[\r\n]+/g, " ");
const won = (n) => Number(n).toLocaleString("ko-KR") + "원";
const bankReady = () => Boolean(site.bank && site.bank.bank && site.bank.account && site.bank.holder);

const siteBase = (req) => {
  const env = String(process.env.SITE_BASE_URL || "").replace(/\/+$/, "");
  return env || `${req.headers["x-forwarded-proto"] || "https"}://${req.headers.host}`;
};

const createOrderNo = () => {
  const day = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(2, 10).replace(/-/g, "");
  return `RB${day}-` + Array.from(crypto.randomBytes(8), (b) => CODE[b % 32]).join("");
};

const readForm = (body) => ({
  customerName: line(body.customerName, 80),
  phone: line(body.phone, 30),
  email: line(body.email, 120),
  companyName: line(body.companyName, 120),
  message: text(body.message),
  refUrl: line(body.refUrl, 500),
  deadline: line(body.deadline, 20),
  needTax: body.needTax === true,
  bizNumber: line(body.bizNumber, 12),
  tax: {
    name: line(body.bizName, 120),
    owner: line(body.bizOwner, 60),
    email: line(body.taxEmail, 120),
    address: line(body.bizAddress, 200),
    type: line(body.bizType, 60),
    item: line(body.bizItem, 60),
    memo: line(body.taxMemo, 300)
  },
  depositor: line(body.depositor, 60)
});

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:".]{2,}$/;

/* 사업자등록번호 검증 숫자 확인 */
const bizOk = (value) => {
  const d = value.replace(/\D/g, "").split("").map(Number);
  if (d.length !== 10) return false;
  const sum = [1, 3, 7, 1, 3, 7, 1, 3, 5].reduce((a, w, i) => a + w * d[i], 0) + Math.floor((d[8] * 5) / 10);
  return (10 - (sum % 10)) % 10 === d[9];
};

const taxLines = (f) => [
  `  ${f.bizNumber} / ${f.tax.name} / 대표 ${f.tax.owner}`,
  `  받을 이메일: ${f.tax.email}`,
  `  주소: ${f.tax.address || "-"}`,
  `  업태/종목: ${f.tax.type || "-"} / ${f.tax.item || "-"}`,
  `  요청사항: ${f.tax.memo || "-"}`
];

const firstError = (f, method) => {
  if (f.customerName.length < 2) return ["customerName", "고객명을 2자 이상 입력해 주세요."];
  if (!/^[0-9\-+\s()]{8,}$/.test(f.phone) || f.phone.replace(/\D/g, "").length < 8) return ["phone", "연락처를 올바르게 입력해 주세요."];
  if (!EMAIL.test(f.email)) return ["email", "이메일을 올바르게 입력해 주세요."];
  if (!f.companyName) return ["companyName", "회사명을 입력해 주세요."];
  if (f.message.length < 5) return ["message", "요청사항을 5자 이상 입력해 주세요."];
  if (f.refUrl && !/^https?:\/\//i.test(f.refUrl)) return ["refUrl", "파일 링크는 http:// 또는 https://로 시작해야 합니다."];
  if (f.needTax) {
    if (method === "card") return ["needTax", "세금계산서는 계좌이체나 무통장 입금 주문에서 신청할 수 있습니다."];
    if (!bizOk(f.bizNumber)) return ["bizNumber", "사업자등록번호를 다시 확인해 주세요."];
    if (!f.tax.name) return ["bizName", "세금계산서에 적을 상호를 입력해 주세요."];
    if (!f.tax.owner) return ["bizOwner", "대표자명을 입력해 주세요."];
    if (!EMAIL.test(f.tax.email)) return ["taxEmail", "세금계산서를 받을 이메일을 확인해 주세요."];
  }
  if (method === "bank" && !f.depositor) return ["depositor", "입금자명을 입력해 주세요."];
  return null;
};

const sendMails = async ({ f, order, orderNo, method, paymentUrl, dueAt, upload }) => {
  const bank = method === "bank";
  const due = dueAt ? new Date(dueAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }) : "";
  const items = order.lines.map((x) => `  - ${x.name} / ${x.label} / ${won(x.amount)}${x.spec ? `\n    사양: ${x.spec}` : ""}`);
  const pay = bank
    ? ["▣ 입금 계좌", `  ${site.bank.bank} ${site.bank.account}`, `  예금주: ${site.bank.holder}`, `  입금자명: ${f.depositor}`, ...(due ? [`  입금 기한: ${due}`] : [])]
    : [`▣ ${methodLabel(method)} 결제 (24시간 유효)`, `  ${paymentUrl}`, ...(METHODS[method].escrow ? ["  NICEPAY 에스크로(구매안전서비스)로 결제합니다."] : [])];
  const head = [`주문번호: ${orderNo}`, `결제 방법: ${methodLabel(method)}`, `금액: ${won(order.amount)} (VAT 포함)`, "", "▣ 주문 상품", ...items, "", ...pay];
  const transporter = createTransport();
  const results = await Promise.allSettled([
    transporter.sendMail({
      from: `"레드빈디자인 주문시스템" <${process.env.SMTP_USER}>`,
      to: ownerAddress(),
      replyTo: f.email,
      subject: `[주문 ${orderNo}] ${f.companyName} ${order.productName} ${won(order.amount)}`,
      text: [...head, "", "▣ 고객", `  ${f.customerName} / ${f.companyName}`, `  ${f.phone} / ${f.email}`, "", "▣ 요청사항", f.message, "",
        `참고 링크: ${f.refUrl || "-"}`, `희망 납품일: ${f.deadline || "-"}`, ...uploadLines(upload), ...(f.needTax ? ["", "▣ 세금계산서 발행 요청", ...taxLines(f), `  공급가액 ${won(Math.round(order.amount / 1.1))} / 부가세 ${won(order.amount - Math.round(order.amount / 1.1))}`] : ["세금계산서: 불필요"])].join("\n")
    }),
    transporter.sendMail({
      from: `"레드빈디자인" <${process.env.SMTP_USER}>`,
      to: f.email,
      subject: `[레드빈디자인] 주문 접수 안내 ${orderNo}`,
      text: [`${f.customerName}님, 주문이 접수되었습니다.`, "", ...head, "", ...(f.needTax ? [`세금계산서는 결제 확인 후 ${f.tax.email}로 보내 드립니다.`] : []), bank ? "주문 후 입금이 확인되기 전까지는 작업을 시작하지 않습니다." : "이미 결제하셨다면 위 결제 링크는 사용하지 않으셔도 됩니다.",
        "주문 조회는 주문번호와 연락처로 할 수 있습니다.", "", "레드빈디자인 010-8945-7660"].join("\n")
    })
  ]);
  const failed = results.find((r) => r.status === "rejected");
  if (failed) throw failed.reason;
};

const createOrder = async (req, res, method) => {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED", message: "POST 요청만 가능합니다." });
  }
  if (isLimited("order", req, 8)) return sendJson(res, 429, { ok: false, code: "RATE_LIMITED", message: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." });
  const body = parseBody(req);
  if (text(body.website)) return sendJson(res, 400, { ok: false, code: "REJECTED", message: "주문을 접수하지 못했습니다." });

  if (!isEnabled(method)) return sendJson(res, 400, { ok: false, code: "METHOD_CLOSED", message: "지금은 쓸 수 없는 결제 방법입니다. 화면을 새로고침해 다시 골라 주세요." });
  const f = readForm(body);
  const bad = firstError(f, method);
  if (bad) return sendJson(res, 400, { ok: false, code: "VALIDATION_FAILED", field: bad[0], message: bad[1] });
  if (method === "bank" && !bankReady()) return sendJson(res, 503, { ok: false, code: "BANK_NOT_READY", message: "무통장 입금을 준비하고 있습니다. 카드 결제나 문의를 이용해 주세요." });

  let order;
  try {
    order = priceOrder(body.items);
  } catch (error) {
    return sendJson(res, error.statusCode || 500, { ok: false, code: error.code || "ORDER_ERROR", message: error.statusCode ? error.message : "주문을 처리하지 못했습니다." });
  }
  if (Number(body.amount) !== order.amount) {
    return sendJson(res, 409, { ok: false, code: "PRICE_CHANGED", amount: order.amount, message: `금액이 달라졌습니다. 화면을 새로고침해 확인해 주세요. (현재 금액 ${won(order.amount)})` });
  }

  let upload;
  try {
    upload = await checkUpload(body.uploadToken);
  } catch (error) {
    if (!error.statusCode) console.error("ORDER_UPLOAD_ERROR", { message: error.message });
    return sendJson(res, error.statusCode || 502, { ok: false, code: error.statusCode ? error.code : "UPLOAD_ERROR", message: error.statusCode ? error.message : "첨부 파일을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요." });
  }

  const token = crypto.randomBytes(32).toString("base64url");
  const orderNo = createOrderNo();
  const dueDays = method === "bank" ? Number(site.bank.dueDays) || 0 : 0;
  const dueAt = dueDays > 0 ? new Date(Date.now() + dueDays * 86400000).toISOString() : null;
  const expiresAt = method !== "bank" ? new Date(Date.now() + LINK_TTL_HOURS * 3600000).toISOString() : null;
  const save = async (run) => {
    const { rows } = await run(
      `insert into payment_requests
         (public_token, company_name, item_name, goods_name, amount, vat_included, memo, expires_at, status,
          order_no, pay_method, customer_name, phone, phone_digits, email, message, ref_url, deadline, need_tax, biz_number, depositor_name, deposit_due_at, items, tax_info)
       values ($1,$2,$3,$4,$5,true,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
       returning id`,
      [token, f.companyName, `${order.productName} (${order.optionLabel})`.slice(0, 300), order.productName, order.amount,
        `담당자:${f.customerName} / 연락처:${f.phone} / 요청:${f.message.slice(0, 150)}`, expiresAt, method === "bank" ? "awaiting_deposit" : "pending",
        orderNo, method, f.customerName, f.phone, f.phone.replace(/\D/g, ""), f.email, f.message, f.refUrl || null, f.deadline || null,
        f.needTax, f.needTax ? f.bizNumber : null, method === "bank" ? f.depositor : null, dueAt, JSON.stringify(order.lines), f.needTax ? JSON.stringify(f.tax) : null]
    );
    if (upload) await attachUpload(run, upload, { kind: "order", requestId: rows[0].id });
  };
  try {
    await (upload ? withTransaction((client) => save((sql, params) => client.query(sql, params))) : save(query));
  } catch (error) {
    if (error.statusCode) return sendJson(res, error.statusCode, { ok: false, code: error.code, message: error.message });
    console.error("ORDER_DB_ERROR", { message: error.message });
    return sendJson(res, 500, { ok: false, code: "DB_ERROR", message: "주문 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." });
  }

  const paymentUrl = method !== "bank" ? `${siteBase(req)}/payment.html?token=${encodeURIComponent(token)}` : null;
  /* 메일이 실패해도 주문은 저장되어 있으므로 계속 진행합니다. */
  await sendMails({ f, order, orderNo, method, paymentUrl, dueAt, upload }).catch((error) => console.error("ORDER_MAIL_ERROR", { orderNo, message: error.message }));
  return sendJson(res, 200, { ok: true, code: "ORDER_CREATED", orderNo, amount: order.amount, ...(paymentUrl ? { token, paymentUrl } : { depositDueAt: dueAt }) });
};

module.exports = { createOrder };
