-- 주문서(카드·무통장) 정보를 기존 payment_requests에 더합니다. 기존 데이터와 결제 링크는 그대로 동작합니다.
begin;

alter table payment_requests
  add column if not exists order_no text,
  add column if not exists pay_method text not null default 'card',
  add column if not exists customer_name text,
  add column if not exists phone text,
  add column if not exists phone_digits text,
  add column if not exists email text,
  add column if not exists message text,
  add column if not exists ref_url text,
  add column if not exists deadline text,
  add column if not exists need_tax boolean not null default false,
  add column if not exists biz_number text,
  add column if not exists tax_info jsonb,
  add column if not exists depositor_name text,
  add column if not exists deposit_due_at timestamptz,
  add column if not exists items jsonb,
  add column if not exists work_stage smallint not null default 1;

alter table payment_requests drop constraint if exists payment_requests_status_check;
alter table payment_requests add constraint payment_requests_status_check check (
  status in ('pending', 'processing', 'paid', 'closed', 'expired', 'cancelled', 'recovery_required', 'awaiting_deposit')
);
alter table payment_requests drop constraint if exists payment_requests_pay_method_check;
alter table payment_requests add constraint payment_requests_pay_method_check check (pay_method in ('card', 'bank'));
alter table payment_requests drop constraint if exists payment_requests_work_stage_check;
alter table payment_requests add constraint payment_requests_work_stage_check check (work_stage between 1 and 5);

create unique index if not exists payment_requests_order_no_uidx on payment_requests (order_no) where order_no is not null;

commit;
