const { parseBody } = require("./_lib/http");
const { validSignature } = require("./_lib/methods");
const { applyPayment } = require("./_lib/nicepay-status");

/* 나이스페이 웹훅: 가상계좌 입금과 취소를 받습니다. 본문에 OK가 없으면 나이스페이는 실패로 봅니다.
   서명이 틀린 요청에도 OK를 답하지만(관리자 화면의 TEST 호출용) 주문은 바꾸지 않습니다. */
module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).send("METHOD_NOT_ALLOWED");
  }
  res.setHeader("Content-Type", "text/html;charset=utf-8");
  const body = parseBody(req);
  if (body.resultCode !== "0000" || !validSignature(body, process.env.NICEPAY_SECRET_KEY)) {
    console.warn("NICEPAY_WEBHOOK_REJECTED", { orderId: String(body.orderId || "").slice(0, 64), status: String(body.status || "").slice(0, 20) });
    return res.status(200).send("OK");
  }
  try {
    const result = await applyPayment(body);
    console.info("NICEPAY_WEBHOOK", { orderId: body.orderId, status: body.status, result });
    return res.status(200).send("OK");
  } catch (error) {
    console.error("NICEPAY_WEBHOOK_ERROR", { orderId: body.orderId, message: error.message });
    return res.status(500).send("RETRY");
  }
};
