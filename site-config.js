/* 레드빈디자인 사이트 설정. 화면과 서버가 함께 읽는 파일입니다.
   모든 방문자가 볼 수 있는 파일이므로 비밀번호나 나이스페이 시크릿 키를 넣지 마세요. */
const RB_SITE_CONFIG = {
  orderReady: true,   // 주문·결제·문의 서버를 연결하고 확인한 뒤 true
  memberReady: false,  // 회원 기능을 만든 뒤 true
  uploadReady: false,  // 원고 파일 업로드 기능을 만든 뒤 true
  escrowReady: false,  // 에스크로 계약이 끝나고 결제창에 에스크로 결제를 연결한 뒤 true (그 전에 켜면 안 됩니다)
  bank: {
    bank: 'IBK기업은행',
    account: '969-044653-04-015',
    holder: '조경환(레드빈디자인)'
  }
};
if (typeof module !== 'undefined') module.exports = RB_SITE_CONFIG;
