/* 같은 창에서 주문한 고객에게 주문번호를 보여 줍니다. 결제가 끝나면 장바구니를 비웁니다. */
(function () {
  const $ = (id) => document.getElementById(id);
  let order = null;
  try { order = JSON.parse(sessionStorage.getItem("rb_done"))[0]; } catch { /* 저장된 주문 없음 */ }
  if (!order || order.pay === "bank" || !order.no) return;
  $("order-no").textContent = order.no;
  $("order-name").textContent = order.names + " (" + order.option + ")";
  $("order").hidden = false;
  if ($("order-tip")) {
    $("order-tip").hidden = false;
    if (order.cart) { try { localStorage.removeItem("rb_cart"); } catch { /* 저장소 사용 불가 */ } }
  }
  if ($("retry") && String(order.link).startsWith(location.origin + "/payment.html?")) {
    $("retry").href = order.link;
    $("retry").hidden = false;
  }
})();
