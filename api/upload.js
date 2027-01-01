const crypto = require("crypto");
const { query } = require("./_lib/db");
const { requireAdmin, requireAdminPostSecurity } = require("./_lib/admin-auth");
const { sendJson, parseBody, isLimited } = require("./_lib/http");
const { UPLOAD_TYPE, downloadUrl, isStorageReady } = require("./_lib/storage");
const { KEEP, TOTAL_BYTES, isUploadOpen, markExpired, purge, startUpload } = require("./_lib/uploads");

/* 고객 원고 파일. Vercel 무료 요금제는 api 파일을 12개까지만 받아 네 가지 일을 한 파일에서 처리합니다.
   - POST start            고객: 업로드 주소 받기
   - GET                   관리자: 파일 목록
   - POST download, delete 관리자: 내려받기 주소, 바로 삭제
   - GET + CRON_SECRET     Vercel 예약 작업: 보관 기간이 지난 파일 삭제 */
const isCron = (req) => {
  const secret = String(process.env.CRON_SECRET || "");
  const sent = Buffer.from(String(req.headers.authorization || ""));
  const expected = Buffer.from(`Bearer ${secret}`);
  return secret.length >= 16 && sent.length === expected.length && crypto.timingSafeEqual(sent, expected);
};

const list = async () => {
  const { rows } = await query(
    `select b.id, b.kind, b.label, b.attached_at, p.order_no, p.company_name,
            json_agg(json_build_object('id', f.id, 'name', f.name, 'size', f.size) order by f.created_at, f.name) as files
     from upload_batches b join upload_files f on f.batch_id = b.id left join payment_requests p on p.id = b.payment_request_id
     where b.kind is not null and b.purge_at is null
     group by b.id, p.order_no, p.company_name order by b.attached_at desc limit 200`
  );
  const used = await query("select coalesce(sum(size), 0)::text as bytes from upload_files");
  return { batches: rows, usedBytes: Number(used.rows[0].bytes), totalBytes: TOTAL_BYTES, keep: KEEP };
};

module.exports = async function handler(req, res) {
  try {
    if (req.method === "GET") {
      if (req.headers.authorization) {
        if (!isCron(req)) return sendJson(res, 401, { ok: false, code: "UNAUTHORIZED", message: "허용되지 않은 요청입니다." });
        if (!isStorageReady()) return sendJson(res, 200, { ok: true, skipped: true });
        await markExpired();
        const result = await purge();
        console.info("UPLOAD_CLEANUP", result);
        return sendJson(res, result.failed ? 500 : 200, { ok: !result.failed, ...result });
      }
      if (!requireAdmin(req, res)) return undefined;
      if (!isStorageReady()) return sendJson(res, 200, { ok: true, ready: false, batches: [] });
      return sendJson(res, 200, { ok: true, ready: true, ...(await list()) });
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED", message: "GET 또는 POST 요청만 가능합니다." });
    }

    const body = parseBody(req);
    if (body.action === "start") {
      if (!isUploadOpen()) return sendJson(res, 503, { ok: false, code: "UPLOAD_CLOSED", message: "지금은 파일을 받을 수 없습니다. 파일을 빼고 공유 링크를 적어 주세요." });
      if (isLimited("upload", req, 10)) return sendJson(res, 429, { ok: false, code: "RATE_LIMITED", message: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." });
      return sendJson(res, 200, { ok: true, type: UPLOAD_TYPE, ...(await startUpload(body.files)) });
    }

    if (!requireAdmin(req, res) || !requireAdminPostSecurity(req, res)) return undefined;
    const id = String(body.id || "");
    if (!["download", "delete"].includes(body.action) || !/^[0-9a-f-]{36}$/i.test(id)) return sendJson(res, 400, { ok: false, code: "INVALID_REQUEST", message: "요청 내용을 확인해 주세요." });
    const { rows } = body.action === "download"
      ? await query("select f.object_key, f.name from upload_files f join upload_batches b on b.id = f.batch_id where f.id = $1 and b.kind is not null and b.purge_at is null", [id])
      : await query("update upload_batches set purge_at = now() where id = $1 and kind is not null and purge_at is null returning id", [id]);
    if (!rows.length) return sendJson(res, 404, { ok: false, code: "FILE_NOT_FOUND", message: "이미 삭제된 파일입니다. 목록을 새로고침해 주세요." });
    console.info("ADMIN_UPLOAD", { id, action: body.action });
    if (body.action === "download") return sendJson(res, 200, { ok: true, url: downloadUrl(rows[0].object_key, rows[0].name) });
    const { failed } = await purge();
    return sendJson(res, 200, { ok: true, message: failed ? "목록에서 뺐습니다. 파일은 다음 자동 정리 때 지워집니다." : "파일을 삭제했습니다." });
  } catch (error) {
    if (!error.statusCode) console.error("UPLOAD_ERROR", { message: error.message });
    return sendJson(res, error.statusCode || 500, { ok: false, code: error.code && error.statusCode ? error.code : "UPLOAD_ERROR", message: error.statusCode ? error.message : "파일을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요." });
  }
};
