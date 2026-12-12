# 할머니 팔순잔치 QR 공유 앨범 구축 가이드 (비용 0원)

Google Drive를 원본 저장소로, Google Apps Script(GAS)를 무료 백엔드로, GitHub Pages(또는 Cloudflare Pages)를 정적 웹 호스팅으로 연결하는 전체 설정 매뉴얼입니다.

---

## 1단계. Google Drive 앨범 폴더 준비 (5분)

1. Google Drive(https://drive.google.com)에 접속해 새 폴더를 만듭니다. (예: `할머니 팔순잔치 사진첩`)
2. 폴더에서 **우클릭 → 공유 → 공유**를 누릅니다.
3. **일반 액세스**를 **링크가 있는 모든 사용자**로 바꾸고, 권한은 반드시 **뷰어(보기 전용)**로 설정합니다.
   - 주의: 편집자로 열면 아무나 파일을 지울 수 있으므로 반드시 **뷰어**로 두어야 합니다.
4. 폴더 주소창에서 `https://drive.google.com/drive/folders/여기가_폴더_ID` 부분의 **폴더 ID**를 복사해 둡니다.
5. 여유 저장 용량이 최소 5~10GB 이상 남아 있는지 확인합니다.

---

## 2단계. Google 로그인용 OAuth 웹 클라이언트 ID 발급 (10분)

누가 올렸는지 구분하고 **본인이 올린 사진·영상만 삭제**하도록 하려면 Google 로그인(ID Token)이 필요합니다.
> 이 웹페이지는 Google Drive 접근 권한을 방문자에게 요구하지 않고 **구글 로그인(이름·고유 ID 확인)만** 사용하므로, Google OAuth 앱 검수 없이 바로 누구나 로그인할 수 있습니다.

1. Google Cloud Console(https://console.cloud.google.com)에 접속해 새 프로젝트를 만듭니다. (예: `grandma-80th-album`)
2. 왼쪽 메뉴 **API 및 서비스 → OAuth 동의 화면**으로 이동합니다.
   - User Type: **외부** 선택 → 만들기
   - 앱 이름(`할머니 팔순잔치 앨범`), 사용자 지원 이메일, 개발자 연락처 정보 입력 후 저장
   - 범위(Scopes) 화면은 추가하지 않고 그대로 **저장 후 계속** 클릭
   - **게시 상태**에서 **앱 게시(Publish App)**를 눌러 프로덕션 상태로 전환합니다. (기본 프로필/이메일만 사용하므로 별도 심사 없이 즉시 게시됩니다.)
3. **API 및 서비스 → 사용자 인증 정보 → + 사용자 인증 정보 만들기 → OAuth 클라이언트 ID**를 선택합니다.
   - 애플리케이션 유형: **웹 애플리케이션**
   - 이름: `팔순잔치 공유 앨범 웹`
   - **승인된 자바스크립트 원본(Authorized JavaScript origins)**에 배포할 웹 주소를 추가합니다:
     - GitHub Pages 예시: `https://내아이디.github.io`
     - Cloudflare Pages 예시: `https://내프로젝트.pages.dev`
     - 로컬 테스트용(선택): `http://localhost:8765`
4. 생성 후 표시되는 **클라이언트 ID**(`xxxx.apps.googleusercontent.com`)를 복사해 둡니다.

---

## 3단계. Google Apps Script(GAS) 백엔드 배포 (15분)

1. Google Apps Script(https://script.google.com)에서 **새 프로젝트**를 만듭니다.
2. 왼쪽 **프로젝트 설정(톱니바퀴)** → **편집기에서 "appsscript.json" 매니페스트 파일 표시**를 체크합니다.
3. 이 저장소의 `gas/appsscript.json` 내용을 GAS의 `appsscript.json`에 그대로 붙여넣고 저장합니다.
4. 이 저장소의 `gas/Code.gs` 내용을 GAS의 `Code.gs`에 그대로 붙여넣고 저장합니다.
5. 다시 **프로젝트 설정 → 스크립트 속성(Script Properties) → 스크립트 속성 추가**에서 아래 항목을 등록합니다:
   - `DRIVE_FOLDER_ID` (필수): 1단계에서 복사한 Google Drive 폴더 ID
   - `GOOGLE_CLIENT_ID` (필수): 2단계에서 복사한 OAuth 클라이언트 ID
   - `ACCESS_KEY` (선택): 초대 링크/QR에만 넣을 비밀 키 (예: `party2026`). 설정하지 않으면 키 없이 접속 가능
   - `ADMIN_EMAILS` (선택): 전체 사진·영상을 삭제할 수 있는 관리자 구글 이메일(쉼표로 여러 개 가능, 예: `son@gmail.com,daughter@gmail.com`)
   - `ALLOWED_ORIGINS` (선택): 프론트엔드 주소를 엄격히 제한하고 싶을 때 입력 (예: `https://내아이디.github.io`)
6. 상단 실행 대상 함수 드롭다운에서 **`setupCheck`**를 선택하고 **실행**을 누릅니다.
   - 처음 실행 시 Google 계정 권한 승인 팝업이 뜹니다. (`고급 → ...로 이동` → 허용)
   - 실행 로그에 `"ok": true`가 나오고, 내 드라이브 루트에 `_팔순잔치앨범_메타데이터` 시트가 자동 생성되었는지 확인합니다.
7. 오른쪽 위 **배포 → 새 배포** 클릭:
   - 유형: **웹 앱**
   - 다음 사용자 권한으로 실행: **나 (본인 계정)**
   - 액세스 권한이 있는 사용자: **모든 사용자**
   - **배포** 후 발급된 **웹 앱 URL**(`https://script.google.com/macros/s/.../exec`)을 복사합니다.

> **참고**: `Code.gs`를 수정한 경우에는 반드시 **배포 → 배포 관리 → 연필 아이콘 → 버전: 새 버전**으로 다시 배포해야 변경 사항이 반영됩니다.

---

## 4단계. 프론트엔드 설정 및 무료 호스팅 배포 (10분)

1. 이 저장소의 `config.js` 파일을 열어 아래 항목을 채웁니다:
   ```js
   window.ALBUM_CONFIG = {
     eventTitle: '사랑하는 할머니 팔순잔치 앨범',
     eventSubtitle: '소중한 순간의 사진과 영상을 함께 나누어 주세요',
     eventDateLabel: '2026년 12월 12일',
     gasWebAppUrl: '여기에_GAS_웹앱_URL_붙여넣기',
     googleClientId: '여기에_OAuth_클라이언트_ID_붙여넣기',
     maxPhotoMB: 20,
     maxVideoMB: 250,
     maxBase64FallbackMB: 15,
     forceDemoMode: false,
   };
   ```
2. GitHub 저장소에 올린 뒤 무료 호스팅으로 배포합니다:
   - **GitHub Pages**: 저장소 `Settings → Pages → Build and deployment`에서 `Deploy from a branch` (`main` / `/ (root)`) 선택
   - **Cloudflare Pages**: Cloudflare 대시보드에서 GitHub 저장소 연결, 빌드 명령 없이 루트 디렉토리 그대로 배포

---

## 5단계. QR 안내문 제작 및 당일 운영 체크리스트

1. 배포된 웹 주소의 `/qr.html` (예: `https://내아이디.github.io/store-image/qr.html`)로 이동합니다.
2. 앨범 URL과(`ACCESS_KEY`를 설정했다면) 초대 키를 입력한 뒤 **안내문 인쇄하기** 또는 **QR 이미지 저장**을 눌러 테이블/입구 안내판을 준비합니다.
3. **행사 전 실기기 테스트**:
   - 와이파이(Wi-Fi)를 끈 모바일 데이터(LTE/5G) 상태에서 QR 스캔 → 로그인 없이 갤러리 보기 확인
   - 가족 A 계정으로 구글 로그인 → 사진 1장, 짧은 동영상 1개 업로드 → 시간대별 섹션 반영 확인
   - 가족 B 계정으로 로그인 → 가족 A가 올린 사진에 삭제 버튼이 안 보이고 삭제가 차단되는지 확인
   - 가족 A 계정으로 다시 로그인 → 본인이 올린 사진 삭제 확인
4. **행사 중/종료 후 관리**:
   - 부적절하거나 중복된 사진이 올라오면 관리자 계정으로 웹에서 바로 삭제하거나, 스마트폰 Google Drive 앱에서 해당 폴더의 파일을 휴지통으로 이동하면 갤러리에서 즉시 사라집니다.
   - 행사 종료 후 업로드를 마감하려면 GAS에서 **배포 관리 → 보관처리**를 누르거나, Google Drive 폴더의 파일들을 선택해 ZIP으로 한꺼번에 다운로드해 백업하세요.
