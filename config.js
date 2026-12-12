/**
 * 할머니 팔순잔치 QR 공유 앨범 전역 설정
 * 실제 배포 전 GAS 웹 앱 URL과 Google OAuth 클라이언트 ID를 입력하세요.
 * gasWebAppUrl이 비어 있거나 URL에 ?demo=1 이 있으면 자동으로 데모 모드로 동작합니다.
 */
window.ALBUM_CONFIG = {
  eventTitle: '사랑하는 할머니 팔순잔치 앨범',
  eventSubtitle: '소중한 순간의 사진과 영상을 함께 나누어 주세요',
  eventDateLabel: '2026년 12월 12일',
  gasWebAppUrl:
    'https://script.google.com/macros/s/AKfycbyL1lNe4U-UDqpWnd-BKE6KLueQiw9lUmdEWGN1P_9ZHhHuKFiDwEir7VWSJQJUR_GK/exec',
  googleClientId:
    '369154661818-r8dda35pn51lv6pp61ddftg3vek1er9a.apps.googleusercontent.com',
  maxPhotoMB: 20,
  maxVideoMB: 250,
  maxBase64FallbackMB: 15,
  forceDemoMode: false,
};
