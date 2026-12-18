# 안드로이드 APK

> 2026-12-18 CLAUDE.md 에서 글자 그대로 옮김(사용자 요청: 'CLAUDE.md 가 너무 길어 — 분야별 문서로 나누고 색인만'). 예약 작업이 'CLAUDE.md ‘…’ N번' 이라고 가리키면 이 절의 같은 번호.

## 안드로이드 APK
- `android/`: 웹앱 주소를 전체 화면 WebView로 여는 앱(패키지 `io.github.oneedong.kbgis.meetingnote`). DB 갱신과 무관.
  웹앱이 부르는 다리 `window.KBApp`(version·savePdf): 리서치 PDF 를 다운로드 폴더에 저장(API 29+ MediaStore, 그 아래는 인쇄 화면의 'PDF로 저장').
  자바를 고치면 여기서 컴파일 점검 가능: Maven 의 `org.robolectric:android-all`(API 34) jar 를 받아 `javac --release 11 -classpath <jar>`.
- 이 세션 컨테이너에서는 Android SDK(dl.google.com)를 받을 수 없어 로컬 빌드 불가. `android/**`를 push하면
  GitHub Actions가 빌드해 Release `android`에 올린다. 실패 시 로그는 `gh release view android-build-log`의 본문.
- 러너는 `ubuntu-24.04` 고정(`ubuntu-latest`=26.04 는 Playwright 1.56 미지원).
- 서명 키: 저장소 Secret `APK_SIGNING_PASSWORD`(사용자가 GitHub 설정에서 직접 넣음, Claude 는 값을 모름)가 있으면 고정 키.
  첫 빌드 때 키를 만들어 그 값으로 암호화해 사전 릴리스 `android-signing`에 보관 → 이후 새 APK 가 기존 앱 위에 설치된다.
  Secret 이 없으면 임시 키(기존 앱 삭제 후 설치). 키가 보관된 뒤 Secret 이 없거나 다르면 빌드가 멈춘다. `android-signing` 릴리스는 지우지 않는다.
  워크플로 파일만 고칠 때는 커밋 메시지에 `[skip ci]`(빌드 없이). 다시 빌드: `gh workflow run android.yml`. 앱 소스는 꼭 필요할 때만 바꾼다.
- 아이콘: `node scripts/gen-icons.mjs note android/res --android`.
