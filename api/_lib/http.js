const buckets = new Map();

const sendJson = (res, status, body) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
};

const parseBody = (req) => {
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
  return body && typeof body === "object" && !Array.isArray(body) ? body : {};
};

const clientIp = (req) => {
  const forwarded = req.headers["x-forwarded-for"];
  return typeof forwarded === "string" && forwarded ? forwarded.split(",")[0].trim() : (req.socket && req.socket.remoteAddress) || "unknown";
};

/* 서버 인스턴스별 제한입니다. 강한 제한이 필요하면 Vercel 방화벽 규칙을 함께 쓰세요. */
const isLimited = (name, req, max, windowMs = 10 * 60 * 1000) => {
  const now = Date.now();
  if (buckets.size > 5000) for (const [k, v] of buckets) if (v.reset <= now) buckets.delete(k);
  const key = `${name}|${clientIp(req)}`;
  const bucket = buckets.get(key);
  if (!bucket || bucket.reset <= now) { buckets.set(key, { n: 1, reset: now + windowMs }); return false; }
  bucket.n += 1;
  return bucket.n > max;
};

module.exports = { sendJson, parseBody, isLimited };
