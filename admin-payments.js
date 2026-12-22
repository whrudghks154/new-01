(function () {
  const form = document.querySelector("#payment-form");
  const formMessage = document.querySelector("#form-message");
  const listMessage = document.querySelector("#list-message");
  const requestsBody = document.querySelector("#requests-body");
  const createdLink = document.querySelector("#created-link");
  const createdUrl = document.querySelector("#created-url");
  const copyCreatedUrl = document.querySelector("#copy-created-url");
  const logoutButton = document.querySelector("#logout-button");

  const formatAmount = (amount) => `${Number(amount).toLocaleString("ko-KR")}원`;
  const formatDate = (value) => (value ? new Date(value).toLocaleString("ko-KR") : "-");
  const paymentUrl = (token) => `${window.location.origin}/payment.html?token=${encodeURIComponent(token)}`;

  const setMessage = (element, text, isError) => {
    element.textContent = text || "";
    element.classList.toggle("error", Boolean(isError));
  };

  const copyText = async (text) => {
    await navigator.clipboard.writeText(text);
  };

  const STATUS = {
    awaiting_deposit: "입금 대기", pending: "결제 전", processing: "결제 중", paid: "결제 완료",
    closed: "종료", expired: "만료", cancelled: "취소", recovery_required: "결과 확인 필요"
  };
  const STAGES = { 1: "결제 확인", 2: "원고 확인", 3: "디자인 작업", 4: "시안 확인·수정", 5: "납품 완료" };

  const statusText = (request) => {
    const late = request.status === "awaiting_deposit" && request.deposit_due_at && new Date(request.deposit_due_at) < new Date();
    const payer = request.pay_method === "bank" ? ` (입금자 ${request.depositor_name || "-"})`
      : request.pay_method === "vbank" ? " (가상계좌 · 에스크로)" : request.pay_method === "transfer" ? " (계좌이체 · 에스크로)" : "";
    return (STATUS[request.status] || request.status) + payer + (late ? " · 입금 기한 지남" : "");
  };

  const taxText = (request) => {
    const t = request.tax_info || {};
    const supply = Math.round(request.amount / 1.1);
    return [
      `발행 필요 (${request.biz_number})`,
      `  상호 ${t.name || "-"} / 대표 ${t.owner || "-"} / 받을 이메일 ${t.email || "-"}`,
      `  주소 ${t.address || "-"} / 업태 ${t.type || "-"} / 종목 ${t.item || "-"}`,
      `  공급가액 ${formatAmount(supply)} / 부가세 ${formatAmount(request.amount - supply)}`,
      `  요청사항 ${t.memo || "-"}`
    ].join("\n");
  };

  const orderDetails = (request) => {
    const box = document.createElement("details");
    const title = document.createElement("summary");
    const body = document.createElement("div");
    title.textContent = "주문 내용";
    body.style.whiteSpace = "pre-wrap";
    body.textContent = [
      `${request.customer_name} / ${request.phone} / ${request.email}`,
      ...(request.items || []).map((x) => `- ${x.name} ${x.label} ${formatAmount(x.amount)}${x.spec ? ` (${x.spec})` : ""}`),
      request.message,
      `참고 링크: ${request.ref_url || "-"}`,
      `희망 납품일: ${request.deadline || "-"}`,
      ...(request.vbank ? [`가상계좌: ${request.vbank.bank} ${request.vbank.number}`] : []),
      ...(["transfer", "vbank"].includes(request.pay_method) ? ["에스크로: 납품 후 나이스페이 관리자 > 결제정보 > 에스크로에서 배송정보를 등록해야 정산됩니다."] : []),
      `세금계산서: ${request.need_tax ? taxText(request) : "불필요"}`
    ].join("\n");
    box.append(title, body);
    return box;
  };

  const updateOrder = async (payload, done) => {
    try {
      const response = await fetch("/api/admin-order-update", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) { window.location.href = "/admin-login.html"; return; }
      if (!response.ok || !result.ok) throw new Error(result.message || "처리하지 못했습니다.");
      await loadRequests();
      setMessage(listMessage, done, false);
    } catch (error) {
      setMessage(listMessage, error.message, true);
    }
  };

  const addActions = (cell, request) => {
    if (request.pay_method === "vbank" && ["awaiting_deposit", "recovery_required", "expired"].includes(request.status)) {
      const button = document.createElement("button");
      button.className = "btn secondary";
      button.type = "button";
      button.textContent = "입금 조회";
      button.addEventListener("click", () => updateOrder({ id: request.id, action: "check-deposit" }, "나이스페이에서 확인해 주문에 반영했습니다."));
      cell.appendChild(button);
    } else if (request.status === "awaiting_deposit") {
      [["confirm-deposit", "입금 확인"], ["cancel-deposit", "주문 취소"]].forEach(([action, label]) => {
        const button = document.createElement("button");
        button.className = "btn secondary";
        button.type = "button";
        button.textContent = label;
        button.addEventListener("click", () => {
          if (window.confirm(`${request.order_no} ${formatAmount(request.amount)}\n${label} 처리할까요?`)) updateOrder({ id: request.id, action }, `${label} 처리했습니다.`);
        });
        cell.appendChild(button);
      });
    } else if (request.status === "paid") {
      const select = document.createElement("select");
      select.setAttribute("aria-label", "작업 단계");
      Object.entries(STAGES).forEach(([value, label]) => select.add(new Option(label, value, false, Number(value) === request.work_stage)));
      select.addEventListener("change", () => updateOrder({ id: request.id, action: "stage", stage: Number(select.value) }, "작업 단계를 바꿨습니다."));
      cell.appendChild(select);
    } else {
      cell.textContent = "-";
    }
  };

  const renderRequests = (requests) => {
    requestsBody.textContent = "";

    requests.forEach((request) => {
      const row = document.createElement("tr");
      const values = [
        request.order_no || "-",
        request.company_name,
        request.item_name,
        formatAmount(request.amount),
        statusText(request),
        formatDate(request.created_at),
        formatDate(request.expires_at)
      ];

      values.forEach((value) => {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
      });
      if (request.order_no) row.children[1].appendChild(orderDetails(request));

      const linkCell = document.createElement("td");
      if (request.pay_method === "bank" || request.status === "paid" || (request.pay_method === "vbank" && ["awaiting_deposit", "recovery_required", "expired"].includes(request.status))) {
        addActions(linkCell, request);
        row.appendChild(linkCell);
        requestsBody.appendChild(row);
        return;
      }
      const button = document.createElement("button");
      button.className = "btn secondary";
      button.type = "button";
      button.textContent = "복사";
      button.addEventListener("click", async () => {
        await copyText(paymentUrl(request.public_token));
        setMessage(listMessage, "링크를 복사했습니다.", false);
      });
      linkCell.appendChild(button);
      row.appendChild(linkCell);
      requestsBody.appendChild(row);
    });
  };

  const loadRequests = async () => {
    try {
      const response = await fetch("/api/admin-payment-requests", {
        headers: { Accept: "application/json" }
      });

      if (response.status === 401) {
        window.location.href = "/admin-login.html";
        return;
      }

      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        throw new Error(payload.message || "요청 목록을 불러오지 못했습니다.");
      }

      renderRequests(payload.requests);
    } catch (error) {
      setMessage(listMessage, error.message, true);
    }
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    setMessage(formMessage, "생성 중입니다.", false);

    const formData = new FormData(form);
    const payload = {
      companyName: formData.get("companyName"),
      itemName: formData.get("itemName"),
      amount: Number(formData.get("amount")),
      vatIncluded: formData.get("vatIncluded") === "on",
      memo: formData.get("memo"),
      expiresAt: formData.get("expiresAt") || null
    };

    try {
      const response = await fetch("/api/admin-payment-requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(payload)
      });
      const result = await response.json().catch(() => ({}));

      if (response.status === 401) {
        window.location.href = "/admin-login.html";
        return;
      }

      if (!response.ok || !result.ok) {
        throw new Error(result.message || "결제 링크를 생성하지 못했습니다.");
      }

      createdUrl.value = result.paymentUrl;
      createdLink.hidden = false;
      setMessage(formMessage, "결제 링크가 생성되었습니다.", false);
      form.reset();
      form.elements.vatIncluded.checked = true;
      await loadRequests();
    } catch (error) {
      setMessage(formMessage, error.message, true);
    }
  });

  copyCreatedUrl.addEventListener("click", async () => {
    await copyText(createdUrl.value);
    setMessage(formMessage, "링크를 복사했습니다.", false);
  });

  logoutButton.addEventListener("click", async () => {
    await fetch("/api/admin-logout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({})
    });
    window.location.href = "/admin-login.html";
  });

  loadRequests();
})();
