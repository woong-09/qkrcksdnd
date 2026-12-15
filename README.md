# RRD · 교내 프로그램 통합

HTML, CSS, Vanilla JavaScript로 만든 PC·모바일 반응형 웹앱입니다. GitHub Pages에서 정적 파일을 제공하고 Supabase PostgreSQL에 프로그램 정보를 공유 저장합니다. 외부 JS 라이브러리는 사용하지 않습니다.

## 기능

- 프로그램명, 활동 일정, 신청 기간과 마감 시간 조회
- 외부 신청 페이지 열기
- 로그인 없는 프로그램 등록과 수정
- 요청 중 중복 저장 방지, 입력 검증, 저장 실패 시 입력 유지

## Supabase 연결

1. Supabase 프로젝트의 SQL Editor에서 `schema.sql`을 실행합니다.
2. `config.js`의 `supabaseUrl`에 Project URL, `supabaseKey`에 공개용 Publishable key 또는 legacy anon key를 입력합니다. **secret/service_role 키는 절대 사용하지 않습니다.** 이 파일은 방문자 모두에게 공개됩니다.
3. 개발용 예시가 필요하면 `seed.sql`을 선택적으로 실행합니다. 신청 링크는 실제 링크로 변경하세요. 운영 데이터가 필요하면 예시를 넣지 않아도 됩니다.
4. 서로 다른 브라우저에서 등록·수정한 후 새로고침해 같은 정보가 나오는지 확인합니다.

설정이 비어 있으면 예시 3개를 미리보기로만 표시합니다. 저장 성공을 표시하거나 localStorage로 대체하지 않습니다. Supabase 연결 실패 시 예시 데이터로 바꾸지 않고 오류를 표시합니다.

### 데이터와 권한

`programs` 테이블의 데이터 필드는 `id`, `title`, `activity_date`, `application_start`, `application_deadline`, `application_url`입니다. 마감 시간은 입력한 현지 시각을 그대로 보존하며 시간대 변환을 하지 않습니다.

RRD 요구사항대로 모든 방문자는 조회·등록·수정할 수 있습니다. RLS를 켜고 해당 작업만 허용하며 방문자의 삭제와 id 변경은 허용하지 않습니다. 공개 키 자체로 쓰기 권한이 보호되는 것은 아닙니다. 공개 편집 정책이므로 URL을 아는 누구든 기존 정보를 수정할 수 있습니다. 개인정보나 비공개 정보를 등록하지 마세요.

## GitHub Pages 배포

저장소 **Settings → Pages → Build and deployment → Source → GitHub Actions**를 선택합니다. `.github/workflows/pages.yml`이 `main`의 변경 사항을 자동 배포합니다. 배포 URL은 Actions의 `github-pages` 환경에서 확인할 수 있습니다.

정적 사이트 파일은 저장소 루트의 `index.html`, `style.css`, `script.js`, `config.js`입니다. 모든 자산은 상대 경로를 사용하므로 프로젝트 Pages 주소 아래에서도 동작합니다. 워크플로는 이 네 파일만 업로드하므로 SQL, 문서, 테스트 파일은 배포 산출물에 포함되지 않습니다.

## 검증

`node --test tests/api.test.cjs`로 Supabase 요청 방식, 공유 데이터 재조회, 입력 검증, 오류 처리와 공개 키 헤더를 검증합니다. `node --check script.js`로 구문을 검사합니다. 실제 Supabase 연결과 기기 간 공유 검증에는 프로젝트 설정이 필요합니다.

공식 문서: [Supabase REST API](https://supabase.com/docs/guides/api), [공개 키와 보안](https://supabase.com/docs/guides/getting-started/api-keys), [GitHub Pages 워크플로](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
