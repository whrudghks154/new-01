-- 고객 원고 파일 목록을 더합니다. 파일 자체는 Cloudflare R2에 있고 여기에는 이름과 크기만 저장합니다.
-- 새 표만 만들기 때문에 기존 주문과 결제에는 영향이 없고 여러 번 실행해도 됩니다.
begin;

create table if not exists upload_batches (
  id uuid primary key default gen_random_uuid(),
  token_hash text unique not null,
  kind text check (kind in ('order', 'inquiry')),        -- 주문이나 문의에 연결되기 전에는 null
  payment_request_id uuid references payment_requests(id),
  label text,                                            -- 문의한 사람 표시용
  created_at timestamptz not null default now(),
  attached_at timestamptz,
  purge_at timestamptz                                   -- 삭제하기로 정한 시각. 파일이 지워지면 줄도 지웁니다
);

create table if not exists upload_files (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references upload_batches(id) on delete cascade,
  object_key text unique not null,
  name text not null,
  size bigint not null check (size > 0),
  created_at timestamptz not null default now()
);

create index if not exists upload_files_batch_id_idx on upload_files (batch_id);
create index if not exists upload_batches_payment_request_id_idx on upload_batches (payment_request_id);

commit;
