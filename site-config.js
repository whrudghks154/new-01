/* 레드빈디자인 사이트 설정. 화면과 서버가 함께 읽는 파일입니다.
   모든 방문자가 볼 수 있는 파일이므로 비밀번호나 나이스페이 시크릿 키를 넣지 마세요. */
const RB_SITE_CONFIG = {
  orderReady: true,   // 주문·결제·문의 서버를 연결하고 확인한 뒤 true
  memberReady: false,  // 회원 기능을 만든 뒤 true
  uploadReady: false,  // 원고 파일 업로드. README의 '원고 파일 업로드 켜기'를 모두 마친 뒤 true
  upload: {            // 업로드 제한. 화면과 서버에 함께 적용됩니다
    maxFiles: 10,      // 한 번에 올리는 파일 수
    fileMB: 300,       // 파일 하나의 최대 크기
    totalMB: 1000,     // 한 번에 올리는 파일을 모두 합한 크기
    storageGB: 9,      // 보관함 전체가 이만큼 차면 받지 않습니다(R2 무료 용량 10GB)
    types: ['ai', 'pdf', 'psd', 'indd', 'idml', 'eps', 'svg', 'jpg', 'jpeg', 'png', 'tif', 'tiff', 'zip', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'hwp', 'hwpx', 'txt']
  },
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
