const nodemailer = require("nodemailer");
const { query } = require("./db");

const won = (n) => Number(n).toLocaleString("ko-KR") + "원";
const ownerAddress = () => process.env.CONTACT_TO || "red@redbeandesign.co.kr";

const createTransport = () => {
  if (["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS"].some((k) => !process.env[k])) throw new Error("SMTP 설정 없음");
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: String(process.env.SMTP_SECURE || "true") === "true",
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
};

/* 결제나 입금이 확인되면 사장님과 고객에게 알립니다. 메일이 실패해도 결제 상태에는 영향이 없습니다. */
const notifyPaid = async (requestId) => {
  try {
    const { rows } = await query(
      "select order_no, company_name, item_name, amount, pay_method, customer_name, phone, email from payment_requests where id = $1 and status = 'paid'",
      [requestId]
    );
    if (!rows.length) return;
    const r = rows[0];
    const method = r.pay_method === "bank" ? "무통장 입금" : "카드";
    const info = [`주문번호: ${r.order_no || "-"}`, `상품: ${r.item_name}`, `금액: ${won(r.amount)}`, `결제 방법: ${method}`];
    const transport = createTransport();
    const jobs = [transport.sendMail({
      from: `"레드빈디자인 주문시스템" <${process.env.SMTP_USER}>`,
      to: ownerAddress(),
      subject: `[결제 확인${r.order_no ? " " + r.order_no : ""}] ${r.company_name} ${won(r.amount)}`.replace(/[\r\n]+/g, " "),
      text: [...info, "", `고객: ${r.customer_name || "-"} / ${r.company_name}`, `연락처: ${r.phone || "-"} / ${r.email || "-"}`].join("\n")
    })];
    if (r.email) jobs.push(transport.sendMail({
      from: `"레드빈디자인" <${process.env.SMTP_USER}>`,
      to: r.email,
      subject: `[레드빈디자인] ${r.pay_method === "bank" ? "입금" : "결제"} 확인 안내 ${r.order_no || ""}`.trim(),
      text: [`${r.customer_name || r.company_name}님, ${r.pay_method === "bank" ? "입금이" : "결제가"} 확인되었습니다.`, "", ...info, "",
        "보내주신 원고와 자료를 확인한 뒤 일정과 진행 방법을 안내드리겠습니다.", "", "레드빈디자인 010-8945-7660"].join("\n")
    }));
    const failed = (await Promise.allSettled(jobs)).find((x) => x.status === "rejected");
    if (failed) throw failed.reason;
  } catch (error) {
    console.error("PAID_MAIL_ERROR", { requestId, message: error.message });
  }
};

module.exports = { createTransport, notifyPaid, ownerAddress };
