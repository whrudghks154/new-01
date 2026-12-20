/* 새 홈페이지(Redbean_Web_v6)를 이 폴더로 가져오고, 서버가 쓸 가격표(api/_lib/catalog.json)와 사이트맵을 만듭니다.
   가격이나 화면을 바꾼 뒤에는 꼭 다시 실행하세요.

   node tools/sync-site.js                      점검용: 주문 기능 꺼짐, 검색 노출 막음
   node tools/sync-site.js --open 2027-01-15    공개용: 주문 기능 켜짐, 검색 노출 허용, 약관·개인정보처리방침 시행일 적용
   다른 폴더에서 가져올 때는 --from 폴더 를 붙입니다. 원본(Redbean_Web_v6)은 바꾸지 않습니다. */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1] || ""; };
const from = path.resolve(arg("--from") || path.join(root, "..", "Redbean_Web_v6"));
const openDate = arg("--open");
if (openDate !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(openDate) || Number.isNaN(Date.parse(openDate)))) throw new Error("--open 뒤에 시행일을 2027-01-15처럼 적어 주세요.");
let html = fs.readFileSync(path.join(from, "index.html"), "utf8");
let config = fs.readFileSync(path.join(from, "site-config.js"), "utf8");

const end = "module.exports=RB_CATALOG;";
const a = html.indexOf("const RB_PRODUCTS = {");
const b = html.indexOf(end, a);
if (a < 0 || b < 0) throw new Error("index.html에서 상품 데이터를 찾지 못했습니다.");
const box = { module: { exports: {} } };
vm.runInNewContext(html.slice(a, b + end.length), box, { timeout: 5000 });
const C = box.module.exports;

const out = {};
for (const p of C.products) {
  if (C.minPrice(p) === null) continue;
  const name = p.displayName;
  if (p.optionType === "fixed" || p.optionType === "sides") out[p.id] = { name, options: C.options(p).map(({ label, price, word, max }) => ({ label, price, word, max })) };
  else if (p.optionType === "pages") out[p.id] = { name, unit: "쪽", price: p.pricePerPage, min: p.minPages, max: p.maxPages, step: p.pageStep };
  else if (p.optionType === "minutes") out[p.id] = { name, unit: "분", price: p.pricePerMinute, min: p.minMinutes, max: p.maxMinutes, step: 1 };
  const prices = out[p.id] ? (out[p.id].options ? out[p.id].options.map((o) => o.price) : [out[p.id].price]) : [];
  if (!prices.length || prices.some((n) => !Number.isSafeInteger(n) || n <= 0)) throw new Error(`가격을 확인해 주세요: ${name}`);
}
if (!Object.keys(out).length) throw new Error("가격이 있는 상품이 없습니다.");

fs.writeFileSync(path.join(root, "api/_lib/catalog.json"), JSON.stringify(out, null, 1) + "\n");

/* 공개용으로 바꿀 부분. 원본에 있어야 할 문구가 없으면 멈춥니다. */
const swap = (text, a, b) => { if (text.split(a).length !== 2) throw new Error(`바꿀 곳을 찾지 못했습니다: ${a.slice(0, 60)}`); return text.replace(a, () => b); };
if (openDate) {
  const [y, m, d] = openDate.split("-").map(Number);
  const day = `${y}년 ${m}월 ${d}일`;
  html = swap(html, '<meta name="robots" content="noindex,nofollow">', "");
  html = swap(html, '"terms":{"date":"2026년 1월 1일"', `"terms":{"date":"${day}"`);
  html = swap(html, '"privacy":{"date":"2026년 6월 8일"', `"privacy":{"date":"${day}"`);
  html = swap(html, "<strong>2026년 6월 8일</strong>부터 시행됩니다", `<strong>${day}</strong>부터 시행됩니다`);
  config = swap(config, "orderReady: false", "orderReady: true");
}
fs.writeFileSync(path.join(root, "index.html"), html);
fs.writeFileSync(path.join(root, "site-config.js"), config);
fs.copyFileSync(path.join(from, "product-content.js"), path.join(root, "product-content.js"));
for (const d of ["logo", "site", "mockups", "portfolio"]) fs.cpSync(path.join(from, "assets", d), path.join(root, "assets", d), { recursive: true });
fs.copyFileSync(path.join(from, "assets/site/favicon.ico"), path.join(root, "favicon.ico"));

const base = "https://redbeandesign.co.kr/";
const views = ["", "categories", "portfolio", "service", "payment", "guide", "printing", "about", "contact", "terms", "privacy"].map((v) => (v ? `?view=${v}` : ""));
const urls = [...views, ...C.groups.map((g) => `?view=catalog&amp;category=${encodeURIComponent(g.id)}`), ...C.products.map((p) => `?view=detail&amp;id=${encodeURIComponent(p.id)}`)];
fs.writeFileSync(path.join(root, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${base}${u}</loc></url>`).join("\n")}\n</urlset>\n`);
console.log(`완료 (${openDate ? "공개용, 시행일 " + openDate : "점검용, 주문 꺼짐"}): 가격이 있는 상품 ${Object.keys(out).length}개, 사이트맵 주소 ${urls.length}개`);
