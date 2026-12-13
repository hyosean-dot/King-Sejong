# 세종대왕의 서재 (King Sejong Voice Portrait)

저장소: `https://github.com/hyosean-dot/King-Sejong.git`

## 포함된 전체 파일 (별도 수동 정리 없이 바로 업로드 가능)
### 루트 및 서버/빌드 설정
- `worker.mjs`: Cloudflare Worker API 라우터 및 Gemini Live 세션 토큰 발급 (24시간 세션 유지, `Fenrir` 보이스 적용)
- `legacy.mjs`: 일반 텍스트/음성 대화(`/api/chat`) 백엔드 핸들러
- `wrangler.jsonc`: Cloudflare Workers & Static Assets 배포 설정
- `package.json`: `@google/genai` 및 `@mediapipe/face_mesh` 의존성 정의
- `prepare-camera.mjs`: 빌드 시 `node_modules/@mediapipe/face_mesh` 파일을 `public/vendor/mesh`로 복사하는 스크립트

### 프론트엔드 웹앱 (`public/` 폴더에 배치하거나 루트 정적 파일로 사용)
- `index.html`: 단일 **'대화시작'** 버튼, 실시간 음성 대화, 카메라 눈맞춤, 텍스트 입력 UI
- `app.js`: 세종대왕 아바타 립싱크, 문장·단어·분위기 기반 감정 및 동작 연출 엔진, 인자한 할아버지 톤 TTS 설정
- `live.js`: Gemini Live 양방향 실시간 음성 대화 (5분 시간 제한 해제 · 무제한 대화)
- `eyes.js`: MediaPipe FaceMesh 기반 사용자 눈맞춤 추적
- `portrait.jpg`: 정면 세종대왕 초상화 (`1024x1024` 최적화 완료)
- `sejong-sheet.jpg`: 세종대왕 감정·동작·립싱크 메인 시트
- `sejong-expressions.jpg`, `sejong-gestures.jpg`, `sejong-sheet-alt.jpg`: 표정·회전·제스처 보조 시트
- `eye-poses.webp` (및 `eye-poses.jpg`): 17x9 시선 추적 아틀라스 (`5117x513`)

## GitHub 업로드 및 Cloudflare 배포 방법
`wrangler.jsonc`의 `"assets": { "directory": "./public" }` 구조에 맞춰 **루트 파일**과 **`public/` 폴더 내 정적 파일**이 이미 정리되어 있습니다.
압축을 푼 폴더에서 그대로 GitHub에 푸시하면 됩니다:

```bash
git init
git add .
git commit -m "세종대왕 화상대화형 AI 웹앱 전체 파일 업로드"
git branch -M main
git remote add origin https://github.com/hyosean-dot/King-Sejong.git
git push -u origin main
```
