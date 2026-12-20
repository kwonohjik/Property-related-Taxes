# 1세대1주택 AI — API 키 대신 Claude 구독(`claude -p`)으로 호출

- 작성: 2026-12-20 · 초판. 전제는 §2의 실호출 probe로 확인했다. 아직 확인하지 않은 것은 §5 V-n에 「확인 필요」로 둔다.
- **구현 2026-12-20(§8)** — 사용자 결정 Q-1~Q-3 모두 권고안. 계획과 달라진 점 2가지는 §8에 적었다(고르는 위치 · PR 하나로).
- 앞선 작업: 비상장주식 PDF 자동 입력의 구독 실행부(PR #4523, `UNLISTED_STOCK_AI_RUNNER=cli`). 사례 K 점수는 API 실행과 같았다(93.0%).
- 목표: 1주택 AI 3기능을 API 키 없이 Claude 구독으로 돌린다. 3기능은 **사실 추출 · 참고 의견 · 원문 검증**이다. 판정 엔진은 원래 API를 쓰지 않으므로 바꾸지 않는다.
- 원칙: **화면·route 응답·인용 필터·조회 기록은 그대로 둔다.** 바꾸는 것은 모델을 부르는 실행부와 게이트뿐이다.
- 약관: 구독 로그인을 제3자 제품에 쓰는 것은 회색지대다. 이 기능은 개발 서버 전용·본인 사용이라는 전제를 유지한다(`checkOneHouseAiAccess` 그대로).

## 0. 사용자 결정 (2026-12-20 — 셋 다 권고안으로 확정)

| # | 질문 | 권고 |
|---|---|---|
| Q-1 | 켜는 환경변수 | **1주택 전용 `ONE_HOUSE_AI_RUNNER=cli`**(비상장주식과 같은 꼴). 기능마다 따로 켜고 끌 수 있다. 대안: 두 기능 공용 변수 하나 |
| Q-2 | 범위 | **3기능 모두**. PR을 둘로 나눈다(§6): 도구 없는 원문 검증 먼저, 도구 루프가 있는 추출·의견은 그다음 |
| Q-3 | 화면 비용 줄(「정가 기준 추정」) | **그대로 둔다** — 비상장주식도 바꾸지 않았다. 구독에서는 청구액이 아니고 사용 한도 소모의 눈금이다 |

## 1. 현행 (2026-12-20 master `cf0e154fa`, 코드 확인)

| 위치 | 내용 |
|---|---|
| `app/calc/one-house-exemption/page.tsx:21` | 버튼 노출 = `!!ANTHROPIC_API_KEY && checkOneHouseAiAccess().ok` |
| `app/api/one-house-ai/extract/route.ts:99` · `opinion/route.ts:90` · `verify/route.ts:44` | 키가 없으면 503 `AI_UNAVAILABLE` |
| `lib/one-house-ai/tool-run.ts:16` `runStructured` | 도구 없는 단발 구조화 호출. 원문 검증 2차 대조가 쓴다(`verify/verify-llm.ts:34`) |
| `lib/one-house-ai/tool-run.ts:49` `runWithTools` | SDK `toolRunner` 도구 루프 + 구조화 출력. 추출(`extract.ts:36` — 도구 `lookup_statute` 1개, 반복 4)과 의견(`opinion/opinion.ts:33` — 도구 3개, 반복 8)이 쓴다 |
| `lib/one-house-ai/law-tools.ts:71` `createLawTools` | 도구는 3개다: `lookup_statute` · `search_interpretations` · `read_interpretation`. 실행은 앱 내장 `lib/korean-law` 모듈이 한다(원격 MCP 아님 — live-law 계획 D-4). 요청 단위로 상한을 센다(검색 4 · 읽기 6 · 조문 10), 검색어 개인정보 거절(`assertSafeQuery`). 조회 기록 `lookups`와 읽은 문서 `readDocs`를 같은 객체에 쌓는다 |
| `opinion/route.ts` | 인용 가능 집합 = 보낸 카드 ∪ `run.readDocs`. 그 밖의 인용은 지운다. 응답에 `lawLookups`를 싣는다 |
| `lib/unlisted-stock-ai/cli-runner.ts` | 구독 실행부(PR #4523). `buildCliArgs:24` · `cliEnv:35`(API 키 삭제) · `parseCliOutput:64`(거절·출력 한도·스키마 불일치 오류) · `runStructuredViaCli:89`(사용자 콘텐츠 = 블록 배열만, cwd = 임시 폴더). 도구는 받지 않는다 |

## 2. 실측 사실 (2026-12-20 probe — CLI 2.1.353, 모델 sonnet으로 비용 절약)

| # | 사실 | 근거 |
|---|---|---|
| F-1 | `--tools ""` + `--strict-mcp-config` + `--mcp-config <json>`으로 붙인 stdio MCP 서버의 도구만 보인다. init의 tools = `StructuredOutput` + `mcp__law__*`뿐 · `apiKeySource: "none"` | probe |
| F-2 | **허용 없이는 도구가 막힌다**: `--allowedTools`가 없으면 도구 결과가 is_error 「…haven't granted it yet」, 결과 줄 `permission_denials`에 남는다. `--allowedTools "mcp__law__a,mcp__law__b"`(**값 하나에 쉼표**)로 열린다 | probe |
| F-3 | `--allowedTools`는 가변 인자다. 뒤에 프롬프트를 바로 쓰면 도구 이름으로 먹혀 exit 1 → **프롬프트는 `--` 뒤**(우리 실행부는 stdin stream-json이라 해당 없음. 인자 순서만 주의) | probe |
| F-4 | `--json-schema`와 MCP 도구를 함께 쓸 수 있다: 도구 1회 → `StructuredOutput` → 결과 줄 `structured_output`. stream에 `tool_use`·`tool_result` 블록이 그대로 나온다 | probe |
| F-5 | MCP 도구가 `isError: true`를 돌려주면 모델은 is_error 도구 결과로 받고 계속한다 — SDK 경로에서 도구가 던질 때와 같은 동작 | probe |
| F-6 | MCP `inputSchema`에 2020-12 `$schema`가 있어도 받는다(`--json-schema`와 달리 draft-7 변환 불필요) | probe |
| F-7 | `--max-turns N`이 있다(도움말에는 없음). 넘으면 결과 줄이 `subtype: "error_max_turns"` · `is_error: true` · `errors: ["Reached maximum number of turns (N)"]`. 도구 1회 + StructuredOutput 1회 실행이 `num_turns: 3`으로 셌다 | probe |
| F-8 | **앱의 `createLawTools`를 그대로 MCP 서버로 감쌀 수 있다**: `node_modules/.bin/tsx --tsconfig <저장소>/tsconfig.json <스크립트>`로 띄운 stdio 서버가 `@/lib/one-house-ai/law-tools`를 import하고, `tool.run(tool.parse(args))`로 실제 법제처 조회(§155⑳ 2024-05-01 시행본)에 성공했다. 조회 기록은 서버가 파일에 써서 넘겼다. 전체 6.5초 | probe |
| F-9 | MCP 서버는 CLI의 env를 물려받는다: `KOREAN_LAW_OC` 있음 · `ANTHROPIC_API_KEY` 없음(우리가 지운 env) | probe |
| F-10 | 실행 중 `claude`에 SIGTERM을 보내면 tsx·node 손자 프로세스도 3초 안에 없어졌다(고아 없음) | probe |

## 3. 설계

### 3.1 공용 실행부 이동 — `lib/claude-cli/runner.ts`

- `lib/unlisted-stock-ai/cli-runner.ts`를 옮긴다. 비상장주식 route·테스트의 import 2곳만 바꾸고 동작은 바꾸지 않는다. 이미 `one-house-ai/model`을 import하고 있어서 두 기능 공용 위치가 맞다.
- 바꾸는 점:
  - `buildCliArgs`에 선택 인자를 더한다: `mcpConfig`(JSON 문자열) · `allowedTools`(쉼표로 이은 값 하나 — F-2) · `maxTurns`.
  - 사용자 콘텐츠로 문자열도 받는다. 1주택 추출·의견·검증은 문자열이다.
  - 결과 줄 `error_max_turns`를 받으면 `ExtractionFailedError`를 던지되, 반복 상한 문구는 호출부가 넘긴다(현 SDK 경로 문구 「조회 반복 상한(N회)에 걸려 결론을 내지 못했습니다」를 그대로 쓴다).
- cwd는 기능별 임시 폴더로 둔다(`kortax-<기능>-ai-cli`).

### 3.2 법령 도구 MCP 서버 — `lib/one-house-ai/law-mcp-server.ts` (tsx로 실행)

- stdio JSON-RPC 서버를 직접 짠다. 메서드는 `initialize` · `tools/list` · `tools/call`뿐이다. MCP SDK는 직접 의존성이 아니다(shadcn의 하위 의존성일 뿐) → 새 의존성을 넣지 않는다.
- 요청 처리는 순수 함수 `handleRpc(law, msg)`로 떼어 vitest에서 프로세스 없이 시험한다.
- 받는 값은 env로 받는다:
  - 허용 도구 목록 `ONE_HOUSE_LAW_MCP_ALLOW`(쉼표) → `createLawTools({ allow })`
  - 기록 파일 경로 `ONE_HOUSE_LAW_MCP_RECORD`
- 서버 1개 = CLI 호출 1번 = 요청 1번이다. 상한 카운터와 `assertSafeQuery`는 기존 코드 그대로 요청 단위로 동작한다.
- `tools/call`이 끝날 때마다 `{ lookups, readDocs }`를 기록 파일에 덮어쓴다. 실패도 기록하고 `isError: true`로 돌려준다(F-5).

### 3.3 도구 루프 실행부 — `runWithTools`의 CLI 분기

- `runWithTools`에 `law`(= `createLawTools` 결과)를 넘기게 바꾼다. 지금은 `tools`만 받는다.
- CLI 분기는 다음 순서로 돈다.
  1. 요청 전용 임시 폴더를 만들고, MCP 설정 JSON(위 env 포함)을 만든다.
  2. `claude -p`를 돌린다. `--allowedTools`에 `mcp__law__<도구>`, `--max-turns`에 반복 상한(V-2)을 넣는다.
  3. 끝나면 기록 파일을 읽어 `law.lookups`·`law.readDocs`에 **같은 객체로** 채운다. 그러면 `extract.ts`·`opinion.ts`·`opinion/route.ts`(인용 필터·`lawLookups`)는 바꾸지 않아도 된다.
  4. 임시 폴더를 지운다.
- 분기 기준: `runWithTools`·`runStructured`는 `client` 인자를 받지 않았고 `ONE_HOUSE_AI_RUNNER=cli`일 때 CLI로 간다. 기존 테스트는 `client` 모의를 넘기므로 영향이 없다.
  - 비상장주식은 route가 runner를 넘겼다. 1주택은 호출 사슬이 route → `extractOneHouseFacts`·`generateOneHouseOpinion`·`compareWithSources` → 실행부로 3단이라, 인자를 3곳에 더 뚫는 대신 실행부에서 고른다.
- 중단: `signal` abort면 CLI를 kill한다. 손자 프로세스는 같이 정리된다(F-10).
- 모델·effort: `ONE_HOUSE_EXTRACTION_MODEL` · `--effort high`(현행과 같음).

### 3.4 게이트

- `lib/one-house-ai/access-guard.ts`에 `usesOneHouseCliRunner(env)`를 둔다.
- 노출 조건을 `(!!ANTHROPIC_API_KEY || usesOneHouseCliRunner()) && checkOneHouseAiAccess().ok`로 바꾼다. 이 조건은 `page.tsx:21`과 route 3곳의 503 검사에 쓴다.
- 개발 서버 전용·`ONE_HOUSE_AI_DEV=1` opt-in은 그대로 둔다.
- route 테스트 3개(`__tests__/api/one-house-ai-{extract,opinion,verify}-route.test.ts`)는 `access-guard`를 통째로 모의한다. 그 모의에 `usesOneHouseCliRunner`를 같이 넣는다. 비상장주식 PR에서는 이것을 빠뜨려 pre-push에서 5건이 실패했다.

### 3.5 API 경로와 달라지는 점 (받아들이는 차이)

| 항목 | API(현행) | CLI |
|---|---|---|
| 정책 거절 시 대체 모델 | `fallbacks: "default"`로 서버가 다시 돌린다 | 없다 → 거절은 422(`ExtractionFailedError`) |
| 출력 상한 | 추출 32,000 · 의견·검증 64,000 | CLI에 플래그가 없다 → V-3 |
| 반복 상한 | `max_iterations` = 모델 호출 수 | `--max-turns` — 세는 방식이 다르다(F-7) → V-2 |
| 비용 | 청구 | 구독 사용 한도(claude.ai와 공유) 소모 |

## 4. 하지 않는 것

- 판정 엔진·화면·route 응답 모양·인용 필터 변경.
- KoreanLaw 원격 MCP 연결(tax-board 방식). 그렇게 하면 요청 단위 상한·개인정보 거절·`readDocs` 기록이 빠진다(live-law 계획 D-4와도 어긋난다).
- 운영 배포에서 켜기.

## 5. 미검증 레지스터 (V-n)

| # | 질문 | 방법 | 결과가 바꾸는 것 | 상태 |
|---|---|---|---|---|
| V-1 | 품질이 API와 같은가 ✅ §8.2 | live-law §5.2 기준 사례로 API·CLI를 각 1회씩 돌려 비교한다(사례: 추출 E176·E089·E139 · 의견 A·B · 검증 A). 비교 항목: 넣은 칸 수 · 근거 원문 일치 · 인용 수 · 지운 인용 · 조회 수 · 소요 시간 | 차이가 크면 PR 보류 | 확인 필요 |
| V-2 | `--max-turns` 값 ✅ = `maxIterations`(§8.2) | 반복 상한 N에 `--max-turns`를 N+1·N+2로 놓고, 도구 N회 강제 프롬프트로 어디서 끊기는지 잰다 | 상수 하나 | 확인 필요 |
| V-3 | 긴 의견이 잘리지 않는가 — 이번 사례(출력 3,479)는 잘림 없음 · 더 긴 의견은 확인 필요 | 의견 A를 CLI로 돌려 `max_tokens` 종료가 없는지 본다. 잘리면 CLI 출력 상한 env를 쓴다(이름·동작은 문서로 확인 필요) | env 1줄 | 확인 필요 |
| V-4 | tsx 기동 시간 ✅ 의견 34초(API 26초) 안에 포함 — 별도 번들 불필요 | 같은 사례에서 MCP 연결까지 걸린 시간 | 길면 서버를 미리 번들 | 확인 필요 |
| V-5 | 동시 요청 2건이 서로의 기록 파일을 섞지 않는가 — 단위 테스트로 요청마다 다른 폴더 확인 · 동시 실호출은 안 함 | 요청마다 임시 폴더를 따로 만드는 단위 테스트 + 의견 2건 동시 실호출 | 없음(설계로 막힘) | 확인 필요 |

## 6. 작업 분할 (PR)

| PR | 내용 | 검증 |
|---|---|---|
| PR-1 | §3.1 공용 실행부 이동·문자열 콘텐츠 · §3.4 게이트 · `runStructured` CLI 분기 → **원문 검증**이 구독으로 돈다 | 비상장주식 테스트 무변경 통과 · route 테스트에 CLI 모드(키 없이 200) · 검증 A 실호출(V-1 일부) |
| PR-2 | §3.2 MCP 서버 · §3.3 `runWithTools` CLI 분기 → **추출·의견** | `handleRpc` 단위 테스트(도구 목록·호출·isError·기록 파일) · 기록 채움 테스트 · V-1~V-5 실호출 · Playwright로 화면 흐름 1회 |

## 7. 자가 점검

- [x] 인용한 file:line은 이 브랜치(`origin/master` `cf0e154fa`)에서 확인했다.
- [x] 설계의 핵심 전제(도구 허용·구조화 출력 동시 사용·앱 법령 모듈 재사용·env 상속·고아 프로세스)는 F-1~F-10에서 실측했다.
- [ ] Q-1~Q-3 사용자 결정.
- [ ] V-1~V-5는 각 PR 안에서 닫는다.

## 8. 구현 결과 (2026-12-20)

### 8.1 계획과 달라진 점

| 계획 | 실제 | 이유 |
|---|---|---|
| §3.3 CLI 분기를 `runWithTools`·`runStructured` **안**에 둔다 | 1주택 호출부용 `lib/one-house-ai/cli-tool-run.ts`의 `runWithLawTools`·`runStructuredOneHouse`가 고른다. 추출·의견·검증 3곳이 이것을 부른다 | `runStructured`는 비상장주식 파이프라인의 **기본 실행부**다(`lib/unlisted-stock-ai/pipeline.ts:59`). 안에서 1주택 env를 보면 `ONE_HOUSE_AI_RUNNER=cli`가 비상장주식까지 바꾼다 |
| §6 PR 둘(검증 먼저) | PR 하나 | 게이트(§3.4)를 열면 화면은 세 기능을 한꺼번에 보인다. 검증만 먼저 머지하면 cli 모드에서 추출·의견이 키 없이 502가 된다 |

- MCP 서버: 처리부 `lib/one-house-ai/law-mcp.ts`(`handleRpc` — 순수, 단위 테스트) · 진입점 `lib/one-house-ai/law-mcp-main.ts`(tsx).
- 공용 실행부: `lib/claude-cli/runner.ts`(옮김) — `mcp`·`maxTurns`·문자열 콘텐츠·`error_max_turns` 문구·`turns`를 더했다. 비상장주식 동작은 그대로다(테스트 무변경 통과).

### 8.2 실호출 (Playwright · 개발 서버 · 같은 입력으로 CLI 1회 / API 1회)

- 추출 입력 = E089 원문(앞 6,000자). 의견 입력 = 일시적 2주택 시드(종전 2015 취득 · 신규 2024-06-01 · 양도 2026-02-23).
- V-2: 도구를 순서대로 3번 부르게 하면 `--max-turns 3`에서 중단(`error_max_turns`), 4에서 통과했다. 따라서 `--max-turns` = SDK `max_iterations`(도구 회차 + 최종 답).

| 단계 | CLI(구독) | API |
|---|---|---|
| 추출 | 34초 · 칸 7(경로 7개 API와 같음) · 질문 8 · 메모 6 · 원문 대조 9 | 31초 · 같음 |
| 의견 | 34초 · 일치(consistent) · 쟁점 3 · 인용 3건(카드) · 지운 인용 0 · 조회 1(§155① 2026-02-23 시행본 — 기록이 화면까지 왔다) | 26초 · 일치 · 쟁점 2 · **같은 인용 3건** · 조회 1 |
| 검증 | 40초 · 3건 모두 원문 일치 | 19초 · 2건 일부 일치 |

- 검증 결과가 다른 것은 **검증 대상 의견이 서로 달라서**다(쟁점 수·문장이 다르다). 같은 의견을 두 경로로 검증해 비교하지는 않았다.
- CLI 실행 중 `claude -p` + tsx MCP 서버 프로세스를 확인했다. API 실행 중에는 없었다.
- 표본은 경로마다 1회다 — 모델 응답의 흔들림과 경로 차이를 가를 만큼은 아니다.
