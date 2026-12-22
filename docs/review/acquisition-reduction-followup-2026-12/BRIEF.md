# 취득세 감면 후속 코드 리뷰 — 공통 지침 (2026-12-22, 기준 master d38e3df36)

작업 위치: 워크트리 `/Users/malugeum/workspace/Property-related-Taxes-acqrv2` (브랜치 review/acquisition-reduction-followup-2026-12). 이 폴더 밖은 건드리지 않는다.

## 대상 — 2026-12-19 감면 리뷰(기준 5fa2b1c14) 뒤에 들어온 9커밋

| 커밋 | 내용 |
|---|---|
| 62d824904 | refactor: acquisition-tax.ts 결과 조립부 → acquisition-tax-result.ts (동작 불변 주장) |
| c05797c08 · 1c0d02ed7 · e59580605 | 엔진: 인구감소지역 §75의5·미분양 §33의3④⑤·농어촌 주택개량 §16·빈집 §75의6 + Zod |
| 0988adec8 · eebd5d92a | 화면·API·⑧·PDF: 위 4건 (+ 주소 직접 입력 시·군·구) |
| 23de77d81 | 엔진: 지식산업센터 §58의2·창업중소기업 §58의3·공장 지방 이전 §80 + Zod |
| 557331bec · c91cbe1e2 | 화면·API·⑧·PDF: 위 3건 (+ 저장본 이상값 ⑧ 차단) |

변경 파일은 `git show --stat <커밋>`으로 본다. 계획서(결정 Q-n·확인 필요 V-n의 정본):
- `docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md` (지역 4건)
- `docs/00-pm/acquisition-business-58-2-58-3-80.plan.md` (사업용 3건)
- 이전 리뷰: `docs/review/acquisition-reduction-2026-12/report.md` (형식·이미 닫힌 항목)

## 목표
세액·감면 성립 판정·차단이 **조용히 틀리는 결함**을 찾는다. 스타일·리팩터 제안은 low로만, 개수 채우기 금지. 결함 0건이면 0건이라고 보고한다.

## 규칙 (어기면 보고가 무효)
1. **운영 코드 수정 금지.** 쓰기는 두 곳만:
   - probe: `__tests__/zz-probe-acqrv2/<축>/*.test.ts` (엔진·변환·validate 직접 호출 · 실행 `npx vitest run __tests__/zz-probe-acqrv2/<축>/`) — 화면 렌더가 필요하면 `.test.tsx`
   - 증거: probe 실행 출력은 `docs/review/acquisition-reduction-followup-2026-12/evidence/<축>/*.txt`
2. **추정 금지.** 세액 결함은 probe로 실제값을 재고, 법령상 기대값을 산식과 함께 적는다. probe를 못 돌린 항목은 「미실측」.
3. **법령 인용은 KoreanLaw MCP로 본문을 직접 조회**(ToolSearch로 `mcp__claude_ai_KoreanLaw__*` 로드)하고 verbatim 문구 인용. 시점이 중요하면 그 시행본·부칙(개정본 MST). 기억으로 인용 금지. MCP를 못 쓰면 「법령 미조회」로 표시.
4. **의도된 설계를 결함으로 올리지 말 것.** 보고 전에 계획서 결정(Q-n·D-n)·코드 주석·결과 warnings(「확인 필요」)를 확인. 이미 「확인 필요」로 고지된 불확실성은 결함 아님(고지 문구가 틀렸거나 계산이 고지와 다르면 결함).
5. **재제안 금지(사용자 확정)**:
   - 지역 4건: Q-1~Q-11 전부 권고안 확정 — Q-2 Step0 주소 PNU→regionCode, Q-3 교육세=법정 감면율 25%, Q-4 한도×지분율. 주소 직접 입력은 카드의 「소재지 시·군·구」(`regionCodeManual`)로 받고 주소 검색 코드 우선(12-21 사용자 결정).
   - 사업용 3건: Q-2 지식산업센터 소재지는 카드 안 SigunguSelect(`knowledgeCenterRegionCode`)로 따로 받고 Step0 주소는 읽지 않음 · Q-5 §80 규칙 §8② 요건은 날짜로 받아 엔진 판정 · 나머지 Q 권고안.
   - 이전 리뷰에서 확정된 것: 자경 다른 공동취득자 감면액 차감 방식 · 17호 종료일 2027-12-31 · §74 Q-1 · §73 Q-6 순차 적용 · §31의3 Q-1~3 · §6②④·§33② · §29①·§92 Q-1~8 · §73/§74/§92 3자 큰 1건 단계적 비교 한계.
   - **아직 구현하지 않은 감면 조문 자체**는 결함이 아님(단, 구현된 감면이 그 대상까지 잘못 감면하면 결함).
6. 전체 테스트(`npm test`) 금지. git commit/push 금지. 개발 서버·브라우저 띄우지 않는다(E2E는 읽기만).
7. 다른 리뷰어가 동시에 다른 축을 본다. 자기 축 밖 발견은 「축 밖 관찰」로 짧게만.

## 프로젝트 규칙 중 이번 리뷰에 직접 걸리는 것 (루트 CLAUDE.md)
- 금액 정수·`applyRate()`/`safeMultiply()`·세율×금액 직후 floor · `Math.round()` 금지 · 날짜는 `lib/tax-engine/utc-date`·`lib/api/date-coerce.ts` (`new Date(x)` 직접 금지)
- 감면 중복배제 §180: 후보 배열 max 패턴 · §177의2 최소납부 · 농특세 `computeReductionSurtax` else 분기 20% 함정
- 법령 상수는 `legal-codes/` + `lib/legal-verification/manifest/additions-*.ts` 등록
- 14지점 동기화(①폼 ②initial ③normalize ④API 변환 ⑤위젯 ⑥사이드바 ⑦결과 카드 ⑧validate ⑨⑩⑫ Zod ⑬body ⑭Route 매핑) · UI fallback ↔ API ↔ validate 3중 일치 · useEffect→store 미러링 금지 · 자동 안분 fallback 금지
- 결과 산식 한국어 풀어쓰기 · 납세자 유리/불리 표현 금지
