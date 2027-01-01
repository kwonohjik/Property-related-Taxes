# 주식 양도소득세 리뷰 (2027-01-01) — 리뷰어 공통 지침

- 작업 폴더: `<작업 폴더>` (브랜치 `review/stock-transfer-2027-01`, 기준 커밋 `60685ebee`). 메인 트리와 다른 워크트리는 건드리지 않는다.
- **읽기 전용 리뷰**다. 소스·기존 테스트를 고치지 않는다. git 상태를 바꾸는 명령(commit·checkout·stash·reset)도 쓰지 않는다. 쓸 수 있는 곳은 아래 셋뿐이다.
  - probe: `__tests__/zz-probe-stock/<축ID>/*.test.ts(x)` — 실행은 `npx vitest run __tests__/zz-probe-stock/<축ID>/`. 전체 테스트는 돌리지 않는다.
  - 결과: `docs/review/stock-transfer-2027-01/findings/<축ID>.json`(검증 단계는 `verdicts/`)
  - 세션 scratchpad
- 오늘은 2027-01-01이다. 2027년 1월 1일 시행 개정이 이미 시행 중이고, 2026년 양도분의 신고도 진행 중이다. 둘 다 본다.

## 무엇을 결함으로 보나
1. 세액·차익·세율·기한이 법과 다르다(가장 중요).
2. 화면에서 입력한 값이 엔진에 닿지 않거나(침묵 stripping), 숨은 옛 입력이 세액을 바꾼다.
3. 화면에서 나갈 길이 없는 차단, ⑧(클라이언트 검증)과 ⑫(Zod)가 어긋나는 것.
4. 결과 화면·신고서·인쇄가 엔진 값과 다르거나, 산식이 표시 값과 맞지 않는다.
5. 조문 인용·문구가 틀렸다.
6. 안전망 공백(뮤테이션을 해도 테스트가 전부 초록) — 세액에 닿는 것만.
취향·리팩터·「더 유연하게」는 보고하지 않는다. 800줄 이하 파일의 크기도 보고하지 않는다.

## 증명 기준 (추정 금지)
- 세액 결함은 **화면이 실제로 만드는 경로**로 재현한다: 폼 상태 → normalize → `lib/calc/stock-transfer-tax-api.ts` 변환 → ⑧ 검증 통과 → Zod(⑫) → route 핸들러. 엔진 직접 호출만으로 재현되고 ⑧·⑫가 막는 입력은 `reachable: "엔진 직접 호출만"`으로 적고 심각도를 낮춘다.
- 기대값은 손으로 계산해 산식을 적는다. 관측값은 probe 출력 그대로 적는다.
- 법 근거는 KoreanLaw MCP(`ToolSearch "select:mcp__claude_ai_KoreanLaw__search_law,mcp__claude_ai_KoreanLaw__get_law_text,mcp__claude_ai_KoreanLaw__legal_analysis,mcp__claude_ai_KoreanLaw__search_decisions,mcp__claude_ai_KoreanLaw__get_decision_text"`)로 본문을 직접 읽고 verbatim으로 인용한다. 과거 양도분은 그 시점 시행본과 부칙을 본다. 조회가 실패하면 「확인 필요」라고 적는다 — 기억으로 쓰지 않는다. 계산식 상자가 본문에 안 나오는 조문이 있다.
- 법문이 명확하면 해석례가 없다는 이유로 미결로 두지 않는다. 반대로 근거 없이 납세자에게 불리하게 적용하자고도 하지 않는다. 「유리·불리·절감」 표현은 쓰지 않는다.
- 결함처럼 보이는 의도된 설계가 많다. 보고 전에 그 줄의 주석, `git log -L`/`git blame`, `docs/00-pm`·`docs/02-design/features`의 `stock-*`·`foreign-stock-*` 계획서, 기존 anchor 테스트를 확인한다.

## 이미 끝난 것 — 보고 금지
메모리 폴더 `<메모리>/`에서 자기 축과 관련된 `project_stock_*`·`project_foreign_stock_*`·`project_exit_tax_*`·`project_kiwoom_*`·`project_unlisted_stock_*`·`archive_other_taxes_completed.md`를 먼저 읽는다(읽기만 — 메모리를 고치지 않는다). 아래는 사용자가 이미 결정했거나 닫은 것이다.
- K-OTC: 가드 추가·union 제거 안 함.
- §104① 세율: 「같은 호면 세율이 달라도 합산」 안 함. §104⑤은 주식(§94①3호)에 적용하지 않는다.
- 국외주식 §118의6 B를 통산 전 값으로 읽지 않음, 종목 세액 clamp 안 함, 안분 단위=신고 단위.
- 80% 하한(PL-FLOOR) 제거 안 함. §81④ 전전연도도 하한.
- 대주주 3억 구간: 종목 행은 단독 산출 유지, 합계에서 보정. 정산 기납부 자동 연동·종전 규정 구현·수정신고 계산·확정신고 무신고가산세 기준(V-15′) 재론 안 함.
- 기신고 모달 excludeIds·조문별 자동배제 안 함. 이력 「합산 계산」 저장값 경로에 통산이 없는 것과 기본공제 2안 근사는 알려진 한계.
- §165④3 사유는 거래 당시 시점별(사용자 확인).
- §163⑩1호, 가업상속, 회원권 2009.2.4. 전 취득 표기 등 2026-12 머지분은 계획서의 결정을 따른다.
- 2026-06 R1 리뷰의 정합 판정(누진공제값·임계 역순·증권거래세 5구간·단기 365 경계·의제취득일 포함 등)은 **새 증거가 있을 때만** 다시 연다.

## 결과 JSON 항목
`id`(축ID-01…), `title`(한국어 한 문장), `kind`(결함|개선|안전망|결정필요), `severity`(high=화면 경로로 세액이 틀림 · medium=표시/차단/드문 경로 세액 · low=문구 등), `locations`(["경로:줄"]), `scenario`, `expected`(산식 포함), `observed`(probe 출력), `reachable`("route 도달 실측"|"화면 실측"|"엔진 직접 호출만"|"정적 확인"), `law`(조문+verbatim, 없으면 ""), `prior_check`(이미 닫힌 것이 아니라는 확인 방법), `fix`(한두 문장), `probe`(파일 경로 또는 "").
또 `coverage`에 끝까지 읽은 파일과 못 본 것을, `verified_ok`에 확인해서 맞았던 것을 짧게 적는다. 모두 한국어로 쓴다.
