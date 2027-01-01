/* 시험용: 실제 Postgres(pglite)와 가짜 R2로 api 파일을 그대로 실행합니다. 운영 DB, 메일, R2에는 닿지 않습니다. */
const fs = require("fs");
const http = require("http");
const path = require("path");
const { PGlite } = require("@electric-sql/pglite");
const { pgcrypto } = require("@electric-sql/pglite/contrib/pgcrypto");

const root = path.join(__dirname, "..");
const fake = (file, exports) => { const id = require.resolve(file); require.cache[id] = { id, filename: id, loaded: true, exports }; };

const start = async ({ migrations = ["001", "002", "003", "004"] } = {}) => {
  const pg = new PGlite({ extensions: { pgcrypto } });
  const dir = path.join(root, "db/migrations");
  for (const f of fs.readdirSync(dir).sort()) if (migrations.includes(f.slice(0, 3))) await pg.exec(fs.readFileSync(path.join(dir, f), "utf8"));
  const wrap = (c) => async (sql, params) => { const r = await c.query(sql, params); return { rows: r.rows, rowCount: r.rows.length || r.affectedRows || 0 }; };
  const query = wrap(pg);
  fake("../api/_lib/db.js", { query, withTransaction: (fn) => pg.transaction((tx) => fn({ query: wrap(tx) })) });

  const mails = [];
  const mail = { fail: false };
  fake("nodemailer", { createTransport: () => ({ sendMail: async (m) => { if (mail.fail) throw new Error("smtp"); mails.push(m); } }) });

  const site = require("../site-config.js");
  const { presign } = require("../api/_lib/storage.js");
  const objects = new Map();
  const r2 = http.createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "PUT");
    res.setHeader("Access-Control-Allow-Headers", "content-type");
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    /* 받은 요청의 헤더로 서명을 다시 계산합니다. 크기나 형식이 다르면 R2처럼 거절합니다. */
    const url = new URL(req.url, process.env.R2_ENDPOINT);
    const q = Object.fromEntries(url.searchParams);
    const key = decodeURIComponent(url.pathname).split("/").slice(2).join("/");
    const t = (q["X-Amz-Date"] || "").replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, "$1-$2-$3T$4:$5:$6Z");
    const headers = Object.fromEntries((q["X-Amz-SignedHeaders"] || "").split(";").filter((h) => h && h !== "host").map((h) => [h, req.headers[h]]));
    const extra = Object.fromEntries(Object.entries(q).filter(([k]) => !k.startsWith("X-Amz-")));
    const ok = t && new URL(presign({ method: req.method, key, expires: q["X-Amz-Expires"], headers, query: extra, now: new Date(t) })).searchParams.get("X-Amz-Signature") === q["X-Amz-Signature"];
    const chunks = [];
    req.on("data", (c) => chunks.push(c)).on("end", () => {
      if (!ok) return res.writeHead(403).end();
      if (req.method === "PUT") { objects.set(key, Buffer.concat(chunks)); return res.writeHead(200).end(); }
      if (req.method === "DELETE") { objects.delete(key); return res.writeHead(204).end(); }
      if (!objects.has(key)) return res.writeHead(404).end();
      res.writeHead(200, { "Content-Length": objects.get(key).length, "Content-Type": q["response-content-type"] || "", "Content-Disposition": q["response-content-disposition"] || "" });
      return res.end(req.method === "HEAD" ? undefined : objects.get(key));
    });
  });
  await new Promise((ok) => r2.listen(0, "127.0.0.1", ok));

  const crypto = require("crypto");
  Object.assign(process.env, {
    R2_ENDPOINT: `http://127.0.0.1:${r2.address().port}/redbean`, R2_BUCKET: "redbean", R2_ACCESS_KEY_ID: "test", R2_SECRET_ACCESS_KEY: "test",
    CRON_SECRET: "test-cron-secret-1234", ADMIN_SESSION_SECRET: "test", SITE_BASE_URL: "http://localhost:3000",
    ADMIN_PASSWORD_HASH: `pbkdf2$1000$salt$${crypto.pbkdf2Sync("pw", "salt", 1000, 32, "sha256").toString("base64url")}`,
    SMTP_HOST: "x", SMTP_PORT: "465", SMTP_USER: "a@example.com", SMTP_PASS: "x"
  });

  const api = async (name, { method = "POST", body, query: params = {}, headers = {} } = {}) => {
    const out = { status: 200, headers: {} };
    const res = { setHeader: (k, v) => { out.headers[k.toLowerCase()] = v; }, status(s) { out.status = s; return res; }, json(b) { out.body = b; return res; } };
    await require(`../api/${name}.js`)({ method, body, query: params, headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": String(Math.random()), ...headers }, socket: {} }, res);
    return out;
  };
  const login = async () => ({ cookie: (await api("admin-login", { body: { password: "pw" } })).headers["set-cookie"].split(";")[0] });
  return { api, login, mail, mails, objects, query, site, stop: async () => { r2.close(); r2.closeAllConnections(); await pg.close(); } };
};

module.exports = { start, root };
