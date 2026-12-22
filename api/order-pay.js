const { createOrder } = require("./_lib/order");
const { parseBody } = require("./_lib/http");

/* 나이스페이 결제창으로 받는 주문: 카드, 계좌이체, 무통장 입금(가상계좌) */
module.exports = (req, res) => {
  const pay = parseBody(req).pay;
  return createOrder(req, res, pay === "transfer" || pay === "vbank" ? pay : "card");
};
