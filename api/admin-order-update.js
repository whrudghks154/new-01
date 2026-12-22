const { query } = require("./_lib/db");
const { requireAdmin, requireAdminPostSecurity } = require("./_lib/admin-auth");
const { sendJson, parseBody } = require("./_lib/http");
const { notifyPaid } = require("./_lib/mail");
const { checkPayment } = require("./_lib/nicepay-status");

/* 관리자: 입금 확인, 무통장 주문 취소, 작업 단계 변경. 현재 상태가 맞을 때만 바뀝니다. */
const ACTIONS = {
  "confirm-deposit": ["update payment_requests set status = 'paid', paid_at = now() where id = $1 and pay_method = 'bank' and status = 'awaiting_deposit' returning status, work_stage"],
  "cancel-deposit": ["update payment_requests set status = 'cancelled', closed_at = now() where id = $1 and pay_method = 'bank' and status = 'awaiting_deposit' returning status, work_stage"],
  stage: ["update payment_requests set work_stage = $2 where id = $1 and status = 'paid' returning status, work_stage", true]
};

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED", message: "POST 요청만 가능합니다." });
  }
  try {
    if (!requireAdmin(req, res) || !requireAdminPostSecurity(req, res)) return undefined;
    const body = parseBody(req);
    const id = String(body.id || "");
    if (body.action === "check-deposit" && /^[0-9a-f-]{36}$/i.test(id)) {
      const found = await query(
        `select pa.tid from payment_requests pr join payment_attempts pa on pa.payment_request_id = pr.id
         where pr.id = $1 and pr.pay_method = 'vbank' and pr.status in ('awaiting_deposit', 'recovery_required', 'expired') and pa.tid is not null
         order by pa.created_at desc limit 1`,
        [id]
      );
      if (!found.rows.length) return sendJson(res, 409, { ok: false, code: "STATE_CHANGED", message: "이미 처리되었거나 조회할 수 없는 주문입니다. 목록을 새로고침해 주세요." });
      const { result } = await checkPayment(found.rows[0].tid);
      if (result === "ignored") return sendJson(res, 409, { ok: false, code: "NOT_DEPOSITED", message: "아직 입금되지 않았습니다." });
      return sendJson(res, 200, { ok: true, status: result });
    }
    const action = Object.prototype.hasOwnProperty.call(ACTIONS, body.action) ? ACTIONS[body.action] : null;
    const stage = Number(body.stage);
    if (!action || !/^[0-9a-f-]{36}$/i.test(id) || (action[1] && !(Number.isInteger(stage) && stage >= 1 && stage <= 5))) {
      return sendJson(res, 400, { ok: false, code: "INVALID_REQUEST", message: "요청 내용을 확인해 주세요." });
    }
    const { rows } = await query(action[0], action[1] ? [id, stage] : [id]);
    if (!rows.length) return sendJson(res, 409, { ok: false, code: "STATE_CHANGED", message: "이미 처리되었거나 바꿀 수 없는 주문입니다. 목록을 새로고침해 주세요." });
    console.info("ADMIN_ORDER_UPDATE", { id, action: body.action, status: rows[0].status, stage: rows[0].work_stage });
    if (body.action === "confirm-deposit") await notifyPaid(id);
    return sendJson(res, 200, { ok: true, status: rows[0].status, workStage: rows[0].work_stage });
  } catch (error) {
    console.error("ADMIN_ORDER_UPDATE_ERROR", { message: error.message });
    return sendJson(res, 500, { ok: false, code: "ORDER_UPDATE_ERROR", message: "처리하지 못했습니다." });
  }
};
