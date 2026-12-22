/* 레드빈디자인 사이트 설정. 화면과 서버가 함께 읽는 파일입니다.
   모든 방문자가 볼 수 있는 파일이므로 비밀번호나 나이스페이 시크릿 키를 넣지 마세요. */
const RB_SITE_CONFIG = {
  orderReady: true,   // 주문·결제·문의 서버를 연결하고 확인한 뒤 true
  memberReady: false,  // 회원 기능을 만든 뒤 true
  uploadReady: false,  // 원고 파일 업로드 기능을 만든 뒤 true
  escrowReady: true,   // 에스크로 안내 표시. 아래 두 결제 중 하나라도 켜져 있을 때만 true로 둡니다
  transferReady: true, // 계좌이체(나이스페이 결제창, 에스크로)
  vbankReady: true,    // 무통장 입금(나이스페이 가상계좌, 에스크로). false면 아래 계좌로 직접 받는 방식으로 돌아갑니다
  bank: {
    bank: 'IBK기업은행',
    account: '969-044653-04-015',
    holder: '조경환(레드빈디자인)'
  }
};
if (typeof module !== 'undefined') module.exports = RB_SITE_CONFIG;
