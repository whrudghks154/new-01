# 새 홈페이지 서버 (homepage-new-live 복사본)

운영 중인 `homepage-new-live`는 바꾸지 않았습니다. 이 폴더는 아직 배포하지 않았고 Vercel 프로젝트에도 연결되어 있지 않습니다.

## 공개 전에 정할 것
- 공개일(약관·개인정보처리방침 시행일). 처리방침 제9조에 따라 바뀐 내용을 **7일 이상 먼저 공지**해야 합니다.
- 에스크로: 계좌이체와 무통장 입금(나이스페이 가상계좌)에 적용합니다. 신용카드는 일반 결제입니다.
  - `site-config.js`의 `transferReady`, `vbankReady`, `escrowReady`로 켜고 끕니다. `vbankReady`를 false로 하면 IBK 계좌로 직접 받는 예전 방식으로 돌아가며, 이 방식에는 에스크로가 적용되지 않습니다.
  - **먼저 `db/migrations/003_escrow_payments.sql`을 운영 DB에 실행한 뒤** 이 코드를 `renewal-2027`에 합칩니다. 순서가 바뀌면 주문 조회와 관리자 화면이 멈춥니다.
  - 공개 직후 나이스페이 관리자 > 개발정보 > 웹훅에 `https://redbeandesign.co.kr/api/nicepay-webhook`을 가상계좌용으로 등록합니다. 웹훅이 없으면 입금이 자동으로 확인되지 않아 관리자 화면의 **입금 조회**를 눌러야 합니다.
  - 납품한 뒤 나이스페이 관리자 > 결제정보 > 에스크로에서 배송정보를 등록해야 정산됩니다.
  - 에스크로 거래는 부분취소가 안 됩니다(나이스페이 규격).
- 가격: `레드빈_가격표_단위포함.xlsx` 입력 → `가격적용.bat`

## 공개 순서
1. 운영 DB를 백업하고 `db/migrations/002_orders.sql`을 실행합니다. 기존 결제 요청과 링크는 그대로 유지됩니다(로컬 시험 완료).
2. Vercel 환경변수를 확인합니다. 이름은 `.env.example`과 같고 값은 Vercel에만 넣습니다. `NICEPAY_RETURN_URL`은 `https://redbeandesign.co.kr/api/nicepay-return`, `SITE_BASE_URL`은 `https://redbeandesign.co.kr`입니다.
   - 메일은 Gmail로 보냅니다: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER`와 `CONTACT_TO`는 red@redbeandesign.co.kr (Google Workspace), `SMTP_PASS`는 red@redbeandesign.co.kr 계정의 2단계 인증을 켠 뒤 만든 앱 비밀번호(16자리). 앱 비밀번호는 사장님이 Vercel에 직접 넣고 채팅이나 파일에 적지 마세요.
3. `node tools/sync-site.js --open 2027-01-15`처럼 공개일을 넣어 공개용 화면을 만듭니다. 주문 기능이 켜지고, 검색 차단이 풀리고, 시행일이 바뀝니다. 원본은 그대로입니다.
4. 미리보기 배포에서 주문 조회, 문의 메일, 무통장 주문을 확인합니다. 운영 DB와 분리된 DB를 쓰는 것이 안전합니다.
5. 공개한 뒤 사장님이 직접 소액 상품으로 카드 결제와 취소를 한 번 확인합니다.
6. 네이버 서치어드바이저와 구글 서치콘솔에 `sitemap.xml`을 다시 제출합니다.

문제가 생기면 Vercel의 이전 배포로 되돌리면 됩니다. 추가한 DB 항목은 예전 홈페이지에 영향을 주지 않습니다.

가격이나 화면을 바꿀 때마다 3번을 다시 실행해야 화면과 서버 가격이 같아집니다. `--open` 없이 실행하면 주문이 꺼진 점검용이 만들어지니 공개 중에는 쓰지 마세요.

## 기능
- `api/order-pay`: 카드·계좌이체·가상계좌 주문. 금액을 서버 가격표로 다시 계산합니다.
- `api/nicepay-webhook`: 가상계좌 입금과 취소 알림을 받아 주문에 반영합니다.
- `api/order-bank`: 우리 계좌로 직접 받는 무통장 주문(`vbankReady`가 false일 때만). 입금 대기 상태로 저장하고 계좌를 메일로 안내합니다.
- `api/order-lookup`: 주문번호와 연락처로 조회합니다.
- `api/admin-order-update`, `admin-payments.html`: 입금 확인, 주문 취소, 작업 단계 변경
- 카드 결제나 입금이 확인되면 사장님과 고객에게 메일을 보냅니다.
- 고객이 결제창을 닫거나 카드 인증에 실패하면 같은 주문을 다시 결제할 수 있습니다. 승인 결과를 알 수 없을 때만 `결과 확인 필요`로 잠기며, 나이스페이 관리자에서 확인해야 합니다.

## 아직 없는 기능
회원가입·로그인, 원고 파일 업로드(링크·이메일로 받음), 카드 취소·환불(나이스페이 관리자에서 처리)
