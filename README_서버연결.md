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
- `api/upload`: 고객 원고 파일(지금은 꺼져 있음, 아래 참고). Vercel 무료 요금제는 `api` 바로 아래 파일을 12개까지만 받으므로 새 기능은 기존 파일에 합치거나 `api/_lib`에 둡니다.
- 카드 결제나 입금이 확인되면 사장님과 고객에게 메일을 보냅니다.
- 고객이 결제창을 닫거나 카드 인증에 실패하면 같은 주문을 다시 결제할 수 있습니다. 승인 결과를 알 수 없을 때만 `결과 확인 필요`로 잠기며, 나이스페이 관리자에서 확인해야 합니다.

## 아직 없는 기능
회원가입·로그인, 카드 취소·환불(나이스페이 관리자에서 처리)

## 원고 파일 업로드 켜기
파일은 Cloudflare R2의 비공개 보관함에 바로 올라가고, 관리자 화면의 **고객 원고 파일**에서만 내려받습니다. `uploadReady`가 false인 동안 고객은 지금처럼 링크와 이메일로 보냅니다.

- 제한: 파일당 300MB, 한 번에 10개·모두 합해 1,000MB, 보관함 전체 9GB. `site-config.js`의 `upload`에서 바꿉니다.
- 자동 삭제: 접수하지 않은 파일 24시간, 문의 90일, 주문은 납품 완료·취소·만료 30일 뒤(늦어도 접수 180일 뒤). `api/_lib/uploads.js`의 `KEEP`에서 바꾸며, 개인정보처리방침과 같아야 합니다. 매일 새벽 3시대(한국 시간)에 지웁니다.
- 바이러스 검사는 하지 않습니다. 내려받은 파일은 백신으로 확인한 뒤 여세요.

### 순서
1. Cloudflare에서 R2를 켭니다. 결제 수단을 등록해야 할 수 있습니다. 매달 10GB까지 무료이고 내려받기 요금은 없습니다.
2. 버킷을 만듭니다(위치: Asia-Pacific). 공개 주소(Public access, r2.dev)는 **켜지 않습니다**.
3. 버킷 설정 > CORS Policy에 넣습니다.
   ```json
   [{ "AllowedOrigins": ["https://redbeandesign.co.kr", "https://www.redbeandesign.co.kr"], "AllowedMethods": ["PUT"], "AllowedHeaders": ["Content-Type"], "MaxAgeSeconds": 3600 }]
   ```
4. 버킷 설정 > Object lifecycle rules에 `manuscripts/`로 시작하는 파일을 200일 뒤 삭제하는 규칙을 넣습니다(자동 삭제가 멈췄을 때를 위한 안전장치).
5. R2 API 토큰을 만듭니다. 권한은 Object Read & Write, 대상은 이 버킷 하나입니다.
6. Vercel 환경변수에 `R2_ENDPOINT`(S3 API 주소), `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `CRON_SECRET`(16자 이상의 임의 문자열)을 직접 넣습니다. 채팅이나 파일에는 적지 마세요.
7. 운영 DB를 백업하고 `db/migrations/004_uploads.sql`을 실행합니다. 새 표 두 개만 만듭니다.
8. 아래 내용으로 개인정보처리방침을 바꾸고, 제9조에 따라 **7일 이상 먼저 공지**합니다.
9. 시행일에 `uploadReady: true`로 바꿔 배포하고, 작은 파일로 문의를 한 번 보내 관리자 화면에서 내려받고 삭제해 봅니다. 문제가 있으면 false로 되돌리면 됩니다.

`tools/sync-site.js`는 원본 폴더(Redbean_Web_v6)의 `index.html`과 `site-config.js`로 이 저장소의 파일을 덮어씁니다. 원본에 같은 수정을 넣기 전에는 실행하지 마세요.

### 개인정보처리방침에 바꿀 내용(초안)
- 제1조 표: 문의 폼과 주문서의 선택 항목에 `첨부 파일(파일 이름과 내용)`을 더합니다. 표 아래에 "원고에 다른 사람의 개인정보가 들어 있으면 필요한 부분만 남기고 보내 주세요."를 더합니다.
- 제3조: "첨부 파일은 접수하지 않으면 24시간, 문의는 접수일부터 90일, 주문은 납품 완료·취소·결제 기한 만료 30일 뒤(늦어도 접수일부터 180일)에 삭제합니다. 자동 삭제는 하루에 한 번 실행합니다."
- 제5조 표: `Cloudflare, Inc. | 고객이 첨부한 원고 파일 보관`
- 제5조의2 표: `Cloudflare, Inc. | 미국, 아시아·태평양 지역 데이터센터 | 첨부 파일 | 원고 파일 보관과 전달`. 이전 시기는 파일을 첨부할 때, 보유 기간은 제3조와 같고, 거부하려면 첨부하지 않고 이메일이나 공유 링크로 보내면 됩니다. 실제 보관 국가는 버킷을 만든 뒤 Cloudflare에서 확인해 적습니다.
- 제8조의2: "첨부 파일은 공개되지 않는 보관함에 두며 관리자만 짧은 시간 동안 유효한 주소로 내려받습니다."
