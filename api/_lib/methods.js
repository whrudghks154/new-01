const crypto = require("crypto");
const site = require("../../site-config.js");

/* nicepay: 결제창 method 값, escrow: 에스크로로 결제할지. bank는 우리 계좌로 직접 받는 방식이라 나이스페이를 거치지 않습니다. */
const METHODS = {
  card: { label: "카드", nicepay: "card", escrow: false },
  transfer: { label: "계좌이체", nicepay: "bank", escrow: true },
  vbank: { label: "무통장 입금(가상계좌)", nicepay: "vbank", escrow: true },
  bank: { label: "무통장 입금", nicepay: null, escrow: false }
};
const VBANK_HOURS = 72;

const methodLabel = (method) => (METHODS[method] || METHODS.card).label;
const isEnabled = (method) => ({
  card: true,
  transfer: site.transferReady === true,
  vbank: site.vbankReady === true,
  bank: site.vbankReady !== true
})[method] === true;

/* 나이스페이 항목은 바이트로 제한되어 한글이 잘리지 않게 자릅니다. */
const cutBytes = (value, max) => {
  let out = "";
  let size = 0;
  for (const ch of String(value || "")) {
    size += Buffer.byteLength(ch);
    if (size > max) break;
    out += ch;
  }
  return out;
};

const sameText = (a, b) => {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};

/* 승인·조회·웹훅 응답의 위변조 검증 */
const validSignature = (p, secretKey) => Boolean(p && p.signature && p.tid && p.ediDate && secretKey) &&
  sameText(crypto.createHash("sha256").update(`${p.tid}${p.amount}${p.ediDate}${secretKey}`).digest("hex"), p.signature);

module.exports = { METHODS, VBANK_HOURS, methodLabel, isEnabled, cutBytes, validSignature };
