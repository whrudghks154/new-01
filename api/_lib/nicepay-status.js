const { query } = require("./db");
const { notifyPaid } = require("./mail");
const { validSignature } = require("./methods");

/* 서명을 확인한 나이스페이 거래 정보를 주문에 반영합니다(웹훅과 관리자 입금 조회가 함께 씁니다).
   같은 알림이 여러 번 와도 한 번만 반영됩니다. */
const applyPayment = async (p) => {
  const { rows } = await query(
    `select pr.id, pr.status, pr.pay_method, pr.amount, pa.tid
     from payment_attempts pa join payment_requests pr on pr.id = pa.payment_request_id
     where pa.order_id = $1 limit 1`,
    [String(p.orderId || "")]
  );
  const order = rows[0];
  if (!order || !order.tid || order.tid !== p.tid || Number(p.amount) !== order.amount) return "ignored";

  if (p.payMethod === "vbank" && p.status === "paid" && order.pay_method === "vbank") {
    const paid = await query(
      `update payment_requests set status = 'paid', paid_at = now(), processing_expires_at = null
       where id = $1 and status in ('awaiting_deposit', 'processing', 'recovery_required', 'expired') returning id`,
      [order.id]
    );
    if (paid.rowCount) {
      await query("update payment_attempts set status = 'approved' where order_id = $1", [p.orderId]);
      await notifyPaid(order.id);
      return "paid";
    }
    return order.status === "paid" ? "already" : "ignored";
  }
  if (p.status === "cancelled" && Number(p.balanceAmt) === 0) {
    const cancelled = await query(
      "update payment_requests set status = 'cancelled', closed_at = now() where id = $1 and status in ('paid', 'awaiting_deposit') returning id",
      [order.id]
    );
    if (cancelled.rowCount) {
      await query("update payment_attempts set status = 'cancelled' where order_id = $1", [p.orderId]);
      return "cancelled";
    }
  }
  return "ignored";
};

/* 웹훅을 못 받았을 때 관리자가 나이스페이에 직접 물어봅니다. */
const checkPayment = async (tid) => {
  const base = String(process.env.NICEPAY_API_BASE_URL || "").replace(/\/+$/, "");
  const auth = Buffer.from(`${process.env.NICEPAY_CLIENT_ID}:${process.env.NICEPAY_SECRET_KEY}`).toString("base64");
  const response = await fetch(`${base}/v1/payments/${encodeURIComponent(tid)}`, { headers: { Authorization: `Basic ${auth}` } });
  const payload = await response.json();
  if (!response.ok || payload.resultCode !== "0000" || !validSignature(payload, process.env.NICEPAY_SECRET_KEY)) throw new Error("나이스페이 거래 조회 실패");
  return { payment: payload, result: await applyPayment(payload) };
};

module.exports = { applyPayment, checkPayment };
