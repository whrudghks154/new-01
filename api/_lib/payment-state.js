/* 결제 시간이 지난 요청을 정리합니다.
   승인 요청은 우리 서버만 보내고, 보내기 직전에 시도 상태를 created → authenticated로 바꿉니다.
   그래서 created로 남은 시도는 돈이 빠져나가지 않은 것이 확실하므로 다시 결제할 수 있게 풀어 줍니다.
   authenticated로 남은 시도만 나이스페이 관리자에서 결과를 확인해야 합니다(recovery_required). */
const settleExpired = async (run, token = null) => {
  await run(
    `update payment_attempts pa
     set status = 'failed',
         result_code = coalesce(result_code, 'ABANDONED'),
         result_message = coalesce(result_message, '고객이 결제를 끝내지 않음')
     from payment_requests pr
     where pa.payment_request_id = pr.id and pa.status = 'created'
       and pr.status = 'processing' and pr.processing_expires_at < now()
       and ($1::text is null or pr.public_token = $1)`,
    [token]
  );
  await run(
    `update payment_attempts pa
     set status = 'recovery_required',
         result_code = coalesce(result_code, 'PROCESSING_TIMEOUT'),
         result_message = coalesce(result_message, 'processing 만료로 운영 확인 필요')
     from payment_requests pr
     where pa.payment_request_id = pr.id and pa.status = 'authenticated'
       and pr.status = 'processing' and pr.processing_expires_at < now()
       and ($1::text is null or pr.public_token = $1)`,
    [token]
  );
  await run(
    `update payment_requests pr
     set status = case when exists (
           select 1 from payment_attempts pa
           where pa.payment_request_id = pr.id and pa.status in ('authenticated', 'approved', 'recovery_required')
         ) then 'recovery_required' else 'pending' end,
         processing_expires_at = null
     where pr.status = 'processing' and pr.processing_expires_at < now()
       and ($1::text is null or pr.public_token = $1)`,
    [token]
  );
  await run(
    `update payment_requests
     set status = 'expired'
     where status = 'pending' and expires_at is not null and expires_at <= now()
       and ($1::text is null or public_token = $1)`,
    [token]
  );
  /* 가상계좌 입금 기한이 지난 주문. 입금 알림이 늦을 수 있어 하루 더 기다립니다. */
  await run(
    `update payment_requests
     set status = 'expired'
     where status = 'awaiting_deposit' and pay_method = 'vbank' and deposit_due_at < now() - interval '1 day'
       and ($1::text is null or public_token = $1)`,
    [token]
  );
};

module.exports = { settleExpired };
