(async function () {
  const $ = (id) => document.getElementById(id);
  const token = new URLSearchParams(location.search).get("token") || "";
  try {
    const response = await fetch(`/api/payment-request?token=${encodeURIComponent(token)}`, { headers: { Accept: "application/json" } });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.message || "계좌 정보를 불러오지 못했습니다.");
    const order = result.request;
    if (order.status === "paid") { $("vbank-note").textContent = "입금이 확인되었습니다. 감사합니다."; return; }
    if (!order.vbank) throw new Error("입금할 수 있는 주문이 아닙니다. 주문 조회에서 상태를 확인해 주세요.");
    $("v-bank").textContent = order.vbank.bank;
    $("v-number").textContent = order.vbank.number;
    $("v-holder").textContent = order.vbank.holder;
    $("v-due").textContent = new Date(order.vbank.dueAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
    $("v-order").textContent = order.orderNo || "-";
    $("v-item").textContent = order.itemName;
    $("v-amount").textContent = Number(order.amount).toLocaleString("ko-KR") + "원";
    $("vbank-note").textContent = "아래 계좌로 입금해 주세요. 입금이 확인되면 메일로 알려 드리고 작업을 시작합니다.";
    $("vbank").hidden = false;
    $("v-copy").hidden = false;
    $("v-copy").onclick = async () => {
      try { await navigator.clipboard.writeText(order.vbank.number); $("v-message").textContent = "계좌번호를 복사했습니다."; }
      catch { $("v-message").textContent = "복사하지 못했습니다. 계좌번호를 직접 선택해 주세요."; }
    };
    try {
      const done = JSON.parse(sessionStorage.getItem("rb_done"))[0];
      if (done && done.no === order.orderNo && done.cart) localStorage.removeItem("rb_cart");
    } catch { /* 저장된 주문 없음 */ }
  } catch (error) {
    $("vbank-note").textContent = error.message;
  }
})();
