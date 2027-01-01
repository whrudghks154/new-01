const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { start, root } = require("./harness");

const catalog = require("../api/_lib/catalog.json");
const { priceOrder } = require("../api/_lib/pricing");
const item = Object.entries(catalog.products || catalog).filter(([, p]) => p.options).map(([id]) => ({ id, n: 0, q: 1, spec: "" }))[0];
const order = (extra = {}) => ({
  customerName: "홍길동", phone: "010-1234-5678", email: "a@example.com", companyName: "시험", message: "시험 주문입니다.",
  pay: "card", items: [item], amount: priceOrder([item]).amount, ...extra
});
const inquiry = (extra = {}) => ({ name: "김문의", phone: "010-1111-2222", email: "b@example.com", service: "책자", message: "문의 내용을 열 자 이상 적습니다.", ...extra });

test("원고 파일 업로드", async (t) => {
  const h = await start();
  t.after(h.stop);
  h.site.uploadReady = true;
  const begin = (files) => h.api("upload", { body: { action: "start", files } });
  const put = (url, data, type = "application/octet-stream") => fetch(url, { method: "PUT", body: data, headers: { "Content-Type": type } });
  const send = async (name = "원고 (최종).pdf", data = "%PDF-1.7 test") => {
    const r = await begin([{ name, size: Buffer.byteLength(data) }]);
    assert.equal(r.status, 200);
    assert.equal((await put(r.body.urls[0], data)).status, 200);
    return r.body.token;
  };
  const cron = () => h.api("upload", { method: "GET", headers: { authorization: "Bearer test-cron-secret-1234" } });

  await t.test("형식, 크기, 개수 제한", async () => {
    const MB = 1048576;
    for (const files of [[], [{ name: "a.exe", size: 1 }], [{ name: "pdf", size: 1 }], [{ name: "a.pdf", size: 0 }], [{ name: "a.pdf", size: 1.5 }], [{ name: "a.pdf", size: 300 * MB + 1 }],
      Array(11).fill({ name: "a.pdf", size: 1 }), Array(4).fill({ name: "a.pdf", size: 300 * MB }), [{ name: "a\u202efdp.exe", size: 1 }], [null], "x"]) {
      assert.equal((await begin(files)).status, 400, JSON.stringify(files).slice(0, 80));
    }
    assert.equal((await h.query("select 1 from upload_files")).rows.length, 0);
  });

  await t.test("알려 준 크기와 형식대로만 올릴 수 있음", async () => {
    const { body } = await begin([{ name: "a.pdf", size: 4 }]);
    assert.equal((await put(body.urls[0], "12345")).status, 403);
    assert.equal((await put(body.urls[0], "1234", "text/html")).status, 403);
    assert.equal((await put(body.urls[0], "1234")).status, 200);
  });

  await t.test("서명하지 않은 주소로는 읽을 수 없음", async () => {
    const { body } = await begin([{ name: "a.pdf", size: 4 }]);
    await put(body.urls[0], "1234");
    assert.equal((await fetch(body.urls[0].split("?")[0])).status, 403);
    assert.equal((await fetch(body.urls[0])).status, 403);
  });

  await t.test("주문에 첨부하고 관리자만 내려받기", async () => {
    const token = await send();
    const r = await h.api("order-pay", { body: order({ uploadToken: token }) });
    assert.equal(r.status, 200);
    assert.ok(h.mails.some((m) => m.subject.includes(r.body.orderNo) && m.text.includes("첨부 파일 1개") && m.text.includes("원고 (최종).pdf")));
    assert.equal((await h.api("order-pay", { body: order({ uploadToken: token }) })).body.code, "UPLOAD_EXPIRED");

    assert.equal((await h.api("upload", { method: "GET" })).status, 401);
    const admin = await h.login();
    const { body } = await h.api("upload", { method: "GET", headers: admin });
    const batch = body.batches.find((b) => b.order_no === r.body.orderNo);
    const file = batch.files[0];
    assert.equal((await h.api("upload", { body: { action: "download", id: file.id } })).status, 401);
    assert.equal((await h.api("upload", { body: { action: "download", id: file.id }, headers: { ...admin, origin: "https://evil.example" } })).status, 403);
    const link = await h.api("upload", { body: { action: "download", id: file.id }, headers: admin });
    const got = await fetch(link.body.url);
    assert.equal(await got.text(), "%PDF-1.7 test");
    assert.equal(got.headers.get("content-disposition"), `attachment; filename*=UTF-8''${encodeURIComponent("원고 (최종).pdf").replace(/[()]/g, (c) => "%" + c.charCodeAt(0).toString(16))}`);

    const before = h.objects.size;
    assert.equal((await h.api("upload", { body: { action: "delete", id: batch.id }, headers: admin })).status, 200);
    assert.equal(h.objects.size, before - 1);
  });

  await t.test("파일이 다 올라오지 않으면 주문을 저장하지 않음", async () => {
    const count = async () => (await h.query("select count(*)::int as n from payment_requests")).rows[0].n;
    const before = await count();
    const { body } = await begin([{ name: "a.pdf", size: 4 }]);
    assert.equal((await h.api("order-pay", { body: order({ uploadToken: body.token }) })).body.code, "UPLOAD_INCOMPLETE");
    assert.equal((await h.api("order-pay", { body: order({ uploadToken: "wrong" }) })).body.code, "UPLOAD_EXPIRED");
    assert.equal(await count(), before);
  });

  await t.test("문의 메일이 실패하면 같은 파일로 다시 보낼 수 있음", async () => {
    const uploadToken = await send("자료.zip");
    h.mail.fail = true;
    assert.equal((await h.api("contact", { body: inquiry({ uploadToken }) })).status, 502);
    h.mail.fail = false;
    assert.equal((await h.api("contact", { body: inquiry({ uploadToken }) })).status, 200);
    assert.match(h.mails.at(-1).text, /자료\.zip/);
  });

  await t.test("보관 기간이 지난 파일만 자동 삭제", async () => {
    await h.query("delete from upload_batches");
    h.objects.clear();
    assert.equal((await h.api("upload", { method: "GET", headers: { authorization: "Bearer wrong" } })).status, 401);
    const cases = {
      fresh: [true, ""],
      abandoned: [false, "update upload_batches set created_at = now() - interval '25 hours' where id = $1"],
      inquiryNew: [true, "update upload_batches set kind = 'inquiry', attached_at = now() - interval '89 days' where id = $1"],
      inquiryOld: [false, "update upload_batches set kind = 'inquiry', attached_at = now() - interval '91 days' where id = $1"],
      orderOld: [false, "update upload_batches set kind = 'order', attached_at = now() - interval '181 days' where id = $1"]
    };
    const addOrder = async (name, keep, set, days) => {
      const o = await h.api("order-pay", { body: order() });
      await h.query("alter table payment_requests disable trigger payment_requests_updated_at");
      const { rows } = await h.query(`update payment_requests set ${set}, updated_at = now() - $2::int * interval '1 day' where order_no = $1 returning id`, [o.body.orderNo, days]);
      await h.query("alter table payment_requests enable trigger payment_requests_updated_at");
      cases[name] = [keep, `update upload_batches set kind = 'order', attached_at = now() - interval '60 days', payment_request_id = '${rows[0].id}' where id = $1`];
    };
    await addOrder("working", true, "status = 'paid', work_stage = 3", 40);
    await addOrder("justDelivered", true, "status = 'paid', work_stage = 5", 29);
    await addOrder("delivered", false, "status = 'paid', work_stage = 5", 31);
    await addOrder("cancelled", false, "status = 'cancelled'", 31);
    const ids = {};
    for (const [name, [, sql]] of Object.entries(cases)) {
      await send(`${name}.pdf`);
      ids[name] = (await h.query("select batch_id from upload_files where name = $1", [`${name}.pdf`])).rows[0].batch_id;
      if (sql) await h.query(sql, [ids[name]]);
    }
    const r = await cron();
    assert.equal(r.status, 200);
    const left = new Set((await h.query("select id from upload_batches")).rows.map((x) => x.id));
    for (const [name, [keep]] of Object.entries(cases)) assert.equal(left.has(ids[name]), keep, name);
    assert.equal(h.objects.size, left.size);
  });

  await t.test("삭제가 실패하면 남겨 두었다가 다시 지움", async () => {
    await h.query("update upload_batches set created_at = now() - interval '25 hours', kind = null");
    const original = global.fetch;
    global.fetch = async () => new Response(null, { status: 500 });
    assert.equal((await cron()).status, 500);
    global.fetch = original;
    assert.ok((await h.query("select 1 from upload_batches")).rows.length > 0);
    assert.equal((await cron()).status, 200);
    assert.equal((await h.query("select 1 from upload_batches")).rows.length, 0);
    assert.equal(h.objects.size, 0);
  });

  await t.test("보관함이 차면 받지 않음", async () => {
    const b = await h.query("insert into upload_batches (token_hash) values ('full') returning id");
    await h.query("insert into upload_files (batch_id, object_key, name, size) values ($1, 'k', 'a.pdf', 8999999999)", [b.rows[0].id]);
    assert.equal((await begin([{ name: "a.pdf", size: 1 }])).status, 200);
    assert.equal((await begin([{ name: "a.pdf", size: 1 }])).body.code, "UPLOAD_FULL");
  });
});

test("병합 직후: 새 표와 R2 설정이 없어도 주문, 문의, 관리자 화면이 그대로 동작", async (t) => {
  const h = await start({ migrations: ["001", "002", "003"] });
  t.after(h.stop);
  for (const k of Object.keys(require.cache)) if (k.includes(`${path.sep}api${path.sep}`) && !k.endsWith("db.js")) delete require.cache[k];
  for (const k of ["R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "CRON_SECRET"]) delete process.env[k];
  h.site.uploadReady = false;
  assert.equal((await h.api("order-pay", { body: order() })).status, 200);
  assert.equal((await h.api("contact", { body: inquiry() })).status, 200);
  const admin = await h.login();
  assert.equal((await h.api("admin-payment-requests", { method: "GET", headers: admin })).body.requests.length, 1);
  assert.deepEqual((await h.api("upload", { method: "GET", headers: admin })).body, { ok: true, ready: false, batches: [] });
  assert.equal((await h.api("upload", { body: { action: "start", files: [{ name: "a.pdf", size: 1 }] } })).body.code, "UPLOAD_CLOSED");
  assert.equal((await h.api("upload", { method: "GET", headers: { authorization: "Bearer " } })).status, 401);
  const out = await h.api("admin-login", { body: { action: "logout" }, headers: admin });
  assert.match(out.headers["set-cookie"], /Max-Age=0/);
});

test("배포 제한과 기본 설정", () => {
  /* Vercel 무료 요금제는 api 파일이 12개를 넘으면 배포가 실패합니다. */
  assert.ok(fs.readdirSync(path.join(root, "api")).filter((f) => f.endsWith(".js")).length <= 12);
  assert.match(fs.readFileSync(path.join(root, "site-config.js"), "utf8"), /uploadReady: (true|false),/);
});

test("서명이 AWS 공식 라이브러리(botocore) 결과와 같음", () => {
  Object.assign(process.env, { R2_ENDPOINT: "https://acc.r2.cloudflarestorage.com/redbean", R2_BUCKET: "redbean", R2_ACCESS_KEY_ID: "AKIDEXAMPLE", R2_SECRET_ACCESS_KEY: "SECRETEXAMPLE" });
  const { presign } = require("../api/_lib/storage");
  const url = presign({ method: "PUT", key: "manuscripts/a b.pdf", expires: 3600, now: new Date("2027-01-02T03:04:05Z"), headers: { "content-type": "application/octet-stream", "content-length": 123 } });
  assert.equal(new URL(url).searchParams.get("X-Amz-Signature"), "6a6ce6e8c5eb841da8a07ff68d2f56759c28d1adc23e522378732ac358a61791");
});
