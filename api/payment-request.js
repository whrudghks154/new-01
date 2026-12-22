const { query } = require("./_lib/db");
const { settleExpired } = require("./_lib/payment-state");

const sendJson = (res, statusCode, payload) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  return res.status(statusCode).json(payload);
};

/* 결제창만 열고 승인 요청 전에 닫은 경우에는 다시 결제할 수 있습니다. */
const getPublicStatus = (row) => (row.status === "processing" && !row.approving ? "pending" : row.status);

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return sendJson(res, 405, {
      ok: false,
      code: "METHOD_NOT_ALLOWED",
      message: "GET 요청만 가능합니다."
    });
  }

  const token = String(req.query.token || "").trim();
  if (!token) {
    return sendJson(res, 400, {
      ok: false,
      code: "TOKEN_REQUIRED",
      message: "결제 링크 토큰이 필요합니다."
    });
  }

  try {
    await settleExpired(query, token);

    const result = await query(
      `select company_name, item_name, amount, vat_included, status, expires_at, pay_method, order_no, vbank,
              exists (select 1 from payment_attempts pa where pa.payment_request_id = payment_requests.id and pa.status <> 'created' and pa.status <> 'failed') as approving
       from payment_requests
       where public_token = $1
       limit 1`,
      [token]
    );

    if (result.rowCount === 0) {
      return sendJson(res, 404, {
        ok: false,
        code: "PAYMENT_REQUEST_NOT_FOUND",
        message: "결제 요청을 찾을 수 없습니다."
      });
    }

    const row = result.rows[0];
    return sendJson(res, 200, {
      ok: true,
      request: {
        companyName: row.company_name,
        itemName: row.item_name,
        amount: row.amount,
        vatIncluded: row.vat_included,
        status: getPublicStatus(row),
        expiresAt: row.expires_at,
        payMethod: row.pay_method,
        orderNo: row.order_no,
        vbank: row.status === "awaiting_deposit" ? row.vbank : null
      }
    });
  } catch (error) {
    console.error("PUBLIC_PAYMENT_REQUEST_ERROR", { message: error.message });
    return sendJson(res, 500, {
      ok: false,
      code: "PAYMENT_REQUEST_ERROR",
      message: "결제 요청을 불러오지 못했습니다."
    });
  }
};
