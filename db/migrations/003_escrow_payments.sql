-- 계좌이체·가상계좌(에스크로) 결제를 더합니다. 002를 먼저 실행해야 합니다.
-- 기존 주문과 결제 링크, 운영 중인 홈페이지에는 영향이 없고 여러 번 실행해도 됩니다.
begin;

alter table payment_requests add column if not exists vbank jsonb;
alter table payment_requests drop constraint if exists payment_requests_pay_method_check;
alter table payment_requests add constraint payment_requests_pay_method_check check (pay_method in ('card', 'transfer', 'vbank', 'bank'));

commit;
