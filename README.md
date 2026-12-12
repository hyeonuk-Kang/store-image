# 할머니 팔순잔치 QR 공유 앨범

QR 코드나 링크로 누구나 사진·영상을 시간대별로 모아보고, 구글 아이디로 로그인해 업로드 및 **본인이 올린 사진·영상만 삭제**할 수 있는 서버리스(비용 0원) 공유 앨범입니다.

## 주요 기능

- **로그인 없는 간편 열람**: QR/링크 접속 시 누구나 사진·영상을 KST 1시간 단위로 구분해 감상
- **구글 로그인 기반 본인 삭제 제한**: 업로드·삭제 시 Google Identity Services(ID Token)로 본인 확인, 타인이 올린 항목은 서버(`Code.gs`)와 UI 모두에서 삭제 차단
- **대용량 동영상 업로드 지원**: Google Drive Resumable Direct Upload로 최대 250MB 동영상 실시간 진행률 업로드(네트워크/CORS 제한 시 15MB 이하 Base64 자동 대체)
- **데모 모드 내장**: `config.js`에 `gasWebAppUrl`이 비어 있거나 `?demo=1` 접속 시 별도 서버 없이 즉시 체험 가능
- **현장 비치용 QR 안내문 (`qr.html`)**: 인쇄 및 이미지 저장 지원

## 폴더 구성

- `index.html`, `styles/main.css`, `src/app.js` — 모바일 우선 갤러리, 멀티 업로드, 라이트박스 뷰어
- `src/auth.js`, `src/api.js`, `src/demo-api.js`, `src/utils.js` — Google 로그인, Drive/GAS 연동, KST 시간대 그룹핑 유틸
- `config.js` — 행사 제목, GAS URL, Google OAuth 클라이언트 ID 설정
- `qr.html` — 팔순잔치 행사장 테이블 비치용 QR 안내문 생성기
- `gas/Code.gs`, `gas/appsscript.json` — Google Apps Script 백엔드 (Drive + 비공개 메타데이터 시트)
- `tests/` — KST 시간대 유틸 및 GAS 백엔드 권한·삭제 로직 단위 테스트
- `SETUP_GUIDE.md` — Google Drive, OAuth, GAS, 무료 호스팅 단계별 배포 매뉴얼

## 로컬 미리보기 & 테스트 실행

```bash
# 1. 로컬 정적 서버 실행 (자동 데모 모드)
python3 -m http.server 8765
# 브라우저에서 http://localhost:8765/index.html 및 http://localhost:8765/qr.html 접속

# 2. 문법 검사
node --check config.js src/utils.js src/auth.js src/demo-api.js src/api.js src/app.js

# 3. 단위 및 GAS 백엔드 권한 테스트 실행
node --test tests/*.test.mjs
```

실제 Google Drive 및 무료 호스팅 배포 방법은 [SETUP_GUIDE.md](./SETUP_GUIDE.md)를 참고하세요.
