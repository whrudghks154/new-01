const { query } = require("./_lib/db");
const { methodLabel } = require("./_lib/methods");
const { sendJson, parseBody, isLimited } = require("./_lib/http");

const PAYMENT = {
  awaiting_deposit: "입금 확인 전", pending: "결제 전", processing: "결제 처리 중", paid: "결제 완료", closed: "종료",
  expired: "결제 기한 만료", cancelled: "취소", recovery_required: "결제 결과 확인 중"
};

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED", message: "POST 요청만 가능합니다." });
  }
  if (isLimited("lookup", req, 15)) return sendJson(res, 429, { ok: false, code: "RATE_LIMITED", message: "조회 횟수가 너무 많습니다. 잠시 후 다시 시도해 주세요." });
  const body = parseBody(req);
  const orderNo = String(body.orderNo || "").trim().toUpperCase().slice(0, 40);
  const phone = String(body.phone || "").replace(/\D/g, "").slice(0, 20);
  if (!orderNo || phone.length < 8) return sendJson(res, 400, { ok: false, code: "VALIDATION_FAILED", message: "주문번호와 연락처를 확인해 주세요." });
  try {
    const { rows } = await query(
      `select item_name, amount, work_stage, pay_method, vbank,
              case when status = 'pending' and expires_at <= now() then 'expired' else status end as status
       from payment_requests where order_no = $1 and phone_digits = $2 limit 1`,
      [orderNo, phone]
    );
    if (!rows.length) return sendJson(res, 404, { ok: false, code: "ORDER_NOT_FOUND", message: "일치하는 주문이 없습니다. 주문번호와 연락처를 확인해 주세요." });
    const row = rows[0];
    return sendJson(res, 200, {
      ok: true, productName: row.item_name, amount: row.amount,
      payment: `${methodLabel(row.pay_method)} · ${PAYMENT[row.status] || row.status}`,
      state: row.status === "paid" ? row.work_stage : 0,
      cancelled: ["cancelled", "closed", "expired"].includes(row.status),
      waitingDeposit: row.status === "awaiting_deposit",
      vbank: row.status === "awaiting_deposit" ? row.vbank : null
    });
  } catch (error) {
    console.error("ORDER_LOOKUP_ERROR", { message: error.message });
    return sendJson(res, 500, { ok: false, code: "LOOKUP_ERROR", message: "주문을 조회하지 못했습니다. 잠시 후 다시 시도해 주세요." });
  }
};
