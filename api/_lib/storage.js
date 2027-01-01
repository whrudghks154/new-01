const crypto = require("crypto");

/* Cloudflare R2(S3 호환) 비공개 보관함. 파일은 서버를 거치지 않고, 서버가 서명한 짧은 주소로만 오갑니다. */
const env = (name) => String(process.env[name] || "").trim();
const isStorageReady = () => ["R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"].every(env);

const encode = (value) => encodeURIComponent(value).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
const hmac = (key, value) => crypto.createHmac("sha256", key).update(value).digest();
const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");

/* AWS Signature V4 서명 주소. headers에 넣은 값은 요청할 때 똑같이 보내야 합니다. */
const presign = ({ method, key, expires, headers = {}, query = {}, now = new Date() }) => {
  const { origin, host } = new URL(env("R2_ENDPOINT"));
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const scope = `${stamp.slice(0, 8)}/auto/s3/aws4_request`;
  const signed = Object.entries({ ...headers, host }).map(([k, v]) => [k.toLowerCase(), String(v).trim()]).sort(([a], [b]) => (a < b ? -1 : 1));
  const names = signed.map(([k]) => k).join(";");
  const params = Object.entries({
    ...query,
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${env("R2_ACCESS_KEY_ID")}/${scope}`,
    "X-Amz-Date": stamp,
    "X-Amz-Expires": String(expires),
    "X-Amz-SignedHeaders": names
  }).map(([k, v]) => [encode(k), encode(v)]).sort(([a], [b]) => (a < b ? -1 : 1)).map((x) => x.join("=")).join("&");
  const path = `/${encode(env("R2_BUCKET"))}/${key.split("/").map(encode).join("/")}`;
  const canonical = [method, path, params, ...signed.map((x) => x.join(":")), "", names, "UNSIGNED-PAYLOAD"].join("\n");
  const signingKey = scope.split("/").reduce(hmac, "AWS4" + env("R2_SECRET_ACCESS_KEY"));
  const signature = hmac(signingKey, ["AWS4-HMAC-SHA256", stamp, scope, sha256(canonical)].join("\n")).toString("hex");
  return `${origin}${path}?${params}&X-Amz-Signature=${signature}`;
};

const call = (method, key) => fetch(presign({ method, key, expires: 60 }), { method, signal: AbortSignal.timeout(10000) });

/* 올라온 파일의 크기. 없으면 null */
const objectSize = async (key) => {
  const res = await call("HEAD", key);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 HEAD ${res.status}`);
  return Number(res.headers.get("content-length"));
};

const removeObject = async (key) => {
  const res = await call("DELETE", key);
  if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE ${res.status}`);
};

const UPLOAD_TYPE = "application/octet-stream";
const uploadUrl = (key, size) => presign({ method: "PUT", key, expires: 3600, headers: { "content-type": UPLOAD_TYPE, "content-length": size } });
const downloadUrl = (key, name) => presign({
  method: "GET", key, expires: 300,
  query: { "response-content-disposition": `attachment; filename*=UTF-8''${encode(name)}`, "response-content-type": UPLOAD_TYPE }
});

module.exports = { UPLOAD_TYPE, isStorageReady, presign, objectSize, removeObject, uploadUrl, downloadUrl };
