const catalog = require("./catalog.json");

const MAX_ITEMS = 20;

const invalid = (message) => Object.assign(new Error(message), { statusCode: 400, code: "INVALID_ITEMS" });

/* 화면의 금액은 쓰지 않고, 상품 ID와 옵션만으로 서버가 금액을 계산합니다. */
const priceItem = (item) => {
  const id = String((item && item.id) || "");
  const n = item && item.n;
  const product = Object.prototype.hasOwnProperty.call(catalog, id) ? catalog[id] : null;
  if (!product || !Number.isInteger(n)) throw invalid("상품 정보가 올바르지 않습니다. 장바구니를 다시 확인해 주세요.");

  let qty = 1;
  let label;
  let amount;
  if (product.options) {
    const option = n >= 0 ? product.options[n] : null;
    qty = item.q === undefined ? 1 : item.q;
    if (option && Number.isInteger(qty) && qty >= 1 && qty <= option.max) {
      label = option.label + (option.word ? ` ${qty}${option.word}` : "");
      amount = option.price * qty;
    }
  } else if (n >= product.min && n <= product.max && (n - product.min) % product.step === 0) {
    label = `${n}${product.unit}`;
    amount = n * product.price;
  }
  if (!Number.isSafeInteger(amount) || amount <= 0) throw invalid("선택한 옵션을 확인해 주세요.");
  return { id, n, q: qty, name: product.name, label, amount, spec: String(item.spec || "").trim().slice(0, 1000) };
};

const priceOrder = (items) => {
  if (!Array.isArray(items) || !items.length || items.length > MAX_ITEMS) throw invalid("주문할 상품을 확인해 주세요.");
  const lines = items.map(priceItem);
  const amount = lines.reduce((sum, line) => sum + line.amount, 0);
  const productName = lines[0].name + (lines.length > 1 ? ` 외 ${lines.length - 1}건` : "");
  const optionLabel = lines.map((x) => (lines.length > 1 ? `${x.name} ` : "") + x.label).join(", ");
  return { lines, amount, productName, optionLabel };
};

module.exports = { priceOrder };
