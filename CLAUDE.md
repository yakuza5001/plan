# 할 일 관리 앱

요구사항은 docs/PRD.md를 따른다.

## 규칙
- HTML, CSS, 순수 JavaScript(ES6+)만 사용한다. 프레임워크, 라이브러리, CDN, 빌드 도구, npm을 쓰지 않는다.
- 앱은 루트(모바일용)와 web_version/(데스크톱용) 두 벌이고, 각각 index.html, style.css, app.js 3개 파일로 구성한다. web_version/app.js는 루트 app.js의 복사본(CALENDAR_CHIP_LIMIT만 3)이므로 app.js를 고치면 두 곳 모두 반영한다.
- ES 모듈(import/export)을 쓰지 않는다. index.html을 더블클릭(file://)해도 동작해야 한다.
- 사용자 입력은 textContent로 출력한다. 입력값을 innerHTML에 넣지 않는다.
- 상태는 todos 배열 하나에 두고, 변경 → saveTodos() → render() 순서로 처리한다.
- 요청된 단계의 범위만 구현한다. 다음 단계 기능을 미리 만들지 않는다.
- 함수에는 짧은 한국어 주석을 단다.
- 작업이 끝나면 변경한 파일, 브라우저에서 확인할 방법, 남은 이슈를 요약한다.