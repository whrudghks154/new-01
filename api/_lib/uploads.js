const crypto = require("crypto");
const { query, withTransaction } = require("./db");
const { isStorageReady, objectSize, removeObject, uploadUrl } = require("./storage");
const site = require("../../site-config.js");

const MB = 1024 * 1024;
const LIMITS = site.upload;
/* 보관 기간(일). 바꾸면 개인정보처리방침도 함께 고쳐야 합니다. */
const KEEP = { unattachedHours: 24, inquiryDays: 90, orderDays: 180, finishedDays: 30 };
/* R2 무료 용량(10GB)을 넘어 요금이 나오지 않게, 이만큼 차면 업로드를 받지 않습니다. */
const TOTAL_BYTES = LIMITS.storageGB * 1e9;

const fail = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });
const hash = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");
const isUploadOpen = () => site.uploadReady === true && isStorageReady();
const extension = (name) => (/\.([a-z0-9]+)$/i.exec(name) || ["", ""])[1].toLowerCase();

const readFiles = (value) => {
  const files = (Array.isArray(value) ? value : []).slice(0, LIMITS.maxFiles + 1).map((x) => ({
    /* 제어 문자와 경로 기호, 글자 방향을 바꿔 확장자를 속이는 문자를 뺍니다. */
    name: String((x && x.name) || "").normalize("NFC").replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/[\\/]/g, "_").trim(),
    size: Number(x && x.size)
  }));
  if (!files.length) throw fail(400, "UPLOAD_INVALID", "올릴 파일을 골라 주세요.");
  if (files.length > LIMITS.maxFiles) throw fail(400, "UPLOAD_INVALID", `파일은 ${LIMITS.maxFiles}개까지 첨부할 수 있습니다.`);
  for (const f of files) {
    if (!f.name || f.name.length > 200) throw fail(400, "UPLOAD_INVALID", "파일 이름을 200자 안으로 줄여 주세요.");
    if (!LIMITS.types.includes(extension(f.name))) throw fail(400, "UPLOAD_INVALID", `${f.name}: 지원하지 않는 형식입니다.`);
    if (!Number.isSafeInteger(f.size) || f.size <= 0) throw fail(400, "UPLOAD_INVALID", `${f.name}: 빈 파일은 올릴 수 없습니다.`);
    if (f.size > LIMITS.fileMB * MB) throw fail(400, "UPLOAD_INVALID", `${f.name}: ${LIMITS.fileMB}MB를 넘습니다. 파일 링크로 보내 주세요.`);
  }
  if (files.reduce((a, f) => a + f.size, 0) > LIMITS.totalMB * MB) throw fail(400, "UPLOAD_INVALID", `파일을 모두 합해 ${LIMITS.totalMB}MB까지 첨부할 수 있습니다. 나머지는 파일 링크로 보내 주세요.`);
  return files;
};

/* 올릴 자리를 만들고 파일마다 1시간짜리 업로드 주소를 줍니다. */
const startUpload = async (value) => {
  const files = readFiles(value);
  const token = crypto.randomBytes(32).toString("base64url");
  const bytes = files.reduce((a, f) => a + f.size, 0);
  const keys = files.map((f) => `manuscripts/${crypto.randomUUID()}.${extension(f.name)}`);
  await withTransaction(async (client) => {
    await client.query("select pg_advisory_xact_lock(20270101)");
    const used = await client.query("select coalesce(sum(size), 0)::text as bytes from upload_files");
    if (Number(used.rows[0].bytes) + bytes > TOTAL_BYTES) throw fail(507, "UPLOAD_FULL", "지금은 파일을 더 받을 수 없습니다. 파일을 빼고 공유 링크를 적어 주세요.");
    const batch = await client.query("insert into upload_batches (token_hash) values ($1) returning id", [hash(token)]);
    for (const [i, f] of files.entries()) {
      await client.query("insert into upload_files (batch_id, object_key, name, size) values ($1, $2, $3, $4)", [batch.rows[0].id, keys[i], f.name, f.size]);
    }
  });
  return { token, urls: files.map((f, i) => uploadUrl(keys[i], f.size)) };
};

/* 주문이나 문의를 저장하기 전에 파일이 빠짐없이 올라왔는지 R2에서 직접 확인합니다. */
const checkUpload = async (token) => {
  if (!token) return null;
  if (!isUploadOpen()) throw fail(503, "UPLOAD_CLOSED", "지금은 파일을 받을 수 없습니다. 파일을 빼고 공유 링크를 적어 주세요.");
  const { rows } = await query(
    `select b.id, f.name, f.size::text as size, f.object_key from upload_batches b join upload_files f on f.batch_id = b.id
     where b.token_hash = $1 and b.kind is null and b.purge_at is null order by f.created_at, f.name`,
    [hash(token)]
  );
  if (!rows.length) throw fail(409, "UPLOAD_EXPIRED", "첨부한 파일을 다시 올려야 합니다. 버튼을 한 번 더 눌러 주세요.");
  const sizes = await Promise.all(rows.map((r) => objectSize(r.object_key)));
  if (rows.some((r, i) => sizes[i] !== Number(r.size))) throw fail(409, "UPLOAD_INCOMPLETE", "파일이 다 올라오지 않았습니다. 버튼을 한 번 더 눌러 주세요.");
  return { id: rows[0].id, names: rows.map((r) => r.name) };
};

const attachUpload = async (run, batch, { kind, requestId = null, label = null }) => {
  const { rows } = await run(
    `update upload_batches set kind = $2, payment_request_id = $3, label = $4, attached_at = now()
     where id = $1 and kind is null and purge_at is null returning id`,
    [batch.id, kind, requestId, label]
  );
  if (!rows.length) throw fail(409, "UPLOAD_EXPIRED", "첨부한 파일을 다시 올려야 합니다. 버튼을 한 번 더 눌러 주세요.");
};

/* 문의 메일이 실패하면 고객이 같은 파일로 다시 보낼 수 있게 풀어 줍니다. */
const releaseUpload = (batch) => query("update upload_batches set kind = null, label = null, attached_at = null where id = $1 and kind = 'inquiry'", [batch.id]);

const uploadLines = (batch) => (batch ? ["", `▣ 첨부 파일 ${batch.names.length}개 (관리자 화면 > 고객 원고 파일에서 내려받기)`, ...batch.names.map((n) => `  - ${n}`)] : []);

/* 삭제하기로 정한 묶음을 R2에서 지운 뒤 목록에서도 지웁니다. 실패한 것은 남겨 두고 다음 실행 때 다시 지웁니다. */
const purge = async () => {
  const { rows } = await query(
    `select b.id, array_remove(array_agg(f.object_key), null) as keys from upload_batches b left join upload_files f on f.batch_id = b.id
     where b.purge_at is not null group by b.id, b.purge_at order by b.purge_at limit 100`
  );
  let removed = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      await Promise.all(row.keys.map(removeObject));
      await query("delete from upload_batches where id = $1 and purge_at is not null", [row.id]);
      removed += 1;
    } catch (error) {
      failed += 1;
      console.error("UPLOAD_PURGE_ERROR", { batch: row.id, message: error.message });
    }
  }
  return { removed, failed };
};

const markExpired = () => query(
  `update upload_batches b set purge_at = now()
   where b.purge_at is null and (
     (b.kind is null and b.created_at < now() - $1::int * interval '1 hour')
     or (b.kind = 'inquiry' and b.attached_at < now() - $2::int * interval '1 day')
     or (b.kind = 'order' and (b.attached_at < now() - $3::int * interval '1 day' or exists (
       select 1 from payment_requests p where p.id = b.payment_request_id
         and (p.status in ('cancelled', 'closed', 'expired') or (p.status = 'paid' and p.work_stage = 5))
         and p.updated_at < now() - $4::int * interval '1 day'
     )))
   )`,
  [KEEP.unattachedHours, KEEP.inquiryDays, KEEP.orderDays, KEEP.finishedDays]
);

module.exports = { KEEP, TOTAL_BYTES, attachUpload, checkUpload, isUploadOpen, markExpired, purge, releaseUpload, startUpload, uploadLines };
