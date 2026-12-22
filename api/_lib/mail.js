const nodemailer = require("nodemailer");
const { query } = require("./db");
const { METHODS, methodLabel } = require("./methods");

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
    const method = methodLabel(r.pay_method);
    const escrow = (METHODS[r.pay_method] || METHODS.card).escrow;
    const word = r.pay_method === "bank" || r.pay_method === "vbank" ? "입금" : "결제";
    const info = [`주문번호: ${r.order_no || "-"}`, `상품: ${r.item_name}`, `금액: ${won(r.amount)}`, `결제 방법: ${method}`];
    const transport = createTransport();
    const jobs = [transport.sendMail({
      from: `"레드빈디자인 주문시스템" <${process.env.SMTP_USER}>`,
      to: ownerAddress(),
      subject: `[결제 확인${r.order_no ? " " + r.order_no : ""}] ${r.company_name} ${won(r.amount)}`.replace(/[\r\n]+/g, " "),
      text: [...info, "", `고객: ${r.customer_name || "-"} / ${r.company_name}`, `연락처: ${r.phone || "-"} / ${r.email || "-"}`,
        ...(escrow ? ["", "에스크로 주문입니다. 납품한 뒤 나이스페이 관리자 > 결제정보 > 에스크로에서 배송정보를 등록해야 정산됩니다."] : [])].join("\n")
    })];
    if (r.email) jobs.push(transport.sendMail({
      from: `"레드빈디자인" <${process.env.SMTP_USER}>`,
      to: r.email,
      subject: `[레드빈디자인] ${word} 확인 안내 ${r.order_no || ""}`.trim(),
      text: [`${r.customer_name || r.company_name}님, ${word === "입금" ? "입금이" : "결제가"} 확인되었습니다.`, "", ...info, "",
        "보내주신 원고와 자료를 확인한 뒤 일정과 진행 방법을 안내드리겠습니다.", "",
        ...(escrow ? ["NICEPAY 에스크로로 결제한 주문입니다. 결과물을 받은 뒤 NICEPAY가 보내는 메일에서 구매 확인을 해 주세요.", ""] : []), "레드빈디자인 010-8945-7660"].join("\n")
    }));
    const failed = (await Promise.allSettled(jobs)).find((x) => x.status === "rejected");
    if (failed) throw failed.reason;
  } catch (error) {
    console.error("PAID_MAIL_ERROR", { requestId, message: error.message });
  }
};

/* 가상계좌가 발급되면 고객에게 입금할 계좌를 보냅니다. */
const notifyVbank = async (requestId) => {
  try {
    const { rows } = await query("select order_no, item_name, amount, customer_name, company_name, email, vbank from payment_requests where id = $1", [requestId]);
    const r = rows[0];
    if (!r || !r.email || !r.vbank) return;
    await createTransport().sendMail({
      from: `"레드빈디자인" <${process.env.SMTP_USER}>`,
      to: r.email,
      subject: `[레드빈디자인] 입금 계좌 안내 ${r.order_no || ""}`.trim(),
      text: [`${r.customer_name || r.company_name}님, 아래 계좌로 입금해 주세요.`, "", `은행: ${r.vbank.bank}`, `계좌번호: ${r.vbank.number}`, `예금주: ${r.vbank.holder}`,
        `입금 금액: ${won(r.amount)}`, `입금 기한: ${new Date(r.vbank.dueAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}`, "",
        `주문번호: ${r.order_no || "-"}`, `상품: ${r.item_name}`, "", "이 주문에만 쓰는 계좌입니다. 금액이 다르면 입금되지 않습니다.", "입금이 확인되면 작업을 시작합니다.", "", "레드빈디자인 010-8945-7660"].join("\n")
    });
  } catch (error) {
    console.error("VBANK_MAIL_ERROR", { requestId, message: error.message });
  }
};

module.exports = { createTransport, notifyPaid, notifyVbank, ownerAddress };
