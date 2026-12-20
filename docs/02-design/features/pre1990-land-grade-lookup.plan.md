# 1990.8.30. 전 취득 토지 — 토지등급 자동 조회

> **상태**: 📋 계획 v0.3 (2026-12-20) — 엔진·UI 시니어 병렬 검토 반영(§10) · 사용자 결정 Q-1~Q-3 ✅ 추천안(2026-12-20) · P1·P2·P3 ✅ · 확인 필요 V-1~V-8 전부 ✅(§8) · v0.4 분할·합병 자동 경고 ✅(§12)
> **세목**: 양도소득세(상속·증여 화면의 부담부증여 양도분 포함) — 「소득세법 시행령」 §164④ · 「소득세법 시행규칙」 §80⑥⑦ · 「소득세법」 부칙(법률 제4803호) §8
> **계기**: 문제 풀이(서귀포시 호근동 628-2)에서 등급을 임의로 가정했다가 지적받음. VWorld 조회값(130·130·135)이 토지대장과 일치했고 교재(103·103·108)가 틀렸다(2026-12-20 사용자가 토지대장으로 확인).

---

## 1. 한 줄 요약

「1990.8.30. 이전 취득 토지 기준시가 환산」 카드에 **「토지등급 조회」 버튼**을 단다. VWorld 토지등급 이력을 받아 **세 칸(1990.8.30. 현재 · 직전 · 취득시 유효 등급)을 법령 규칙대로 골라 채우고**, 근거가 된 이력 표를 카드 안에 보여 준다. 엔진·저장 필드는 바꾸지 않는다.

## 2. 현행 (실측)

| 항목 | 현행 | 근거 |
|---|---|---|
| 등급 입력 | 세 칸 직접 입력 · 「등급번호(1~365)」/「등급가액 직접 입력」 모드 | `components/calc/inputs/Pre1990LandValuationInput.tsx:237-279` |
| 1990년 공시지가 | 「공시가격 조회」 버튼 있음(`/api/address/standard-price?year=1990`) | 같은 파일 `:137-181` |
| 등급 자동 조회 | **없음** | — |
| 사용처 | 14곳 — 모두 `jibun`·`acquisitionDate`를 이미 넘긴다 | `grep -rn '<Pre1990LandValuationInput' components` (§9 표) |
| 취득시점 라벨 | 취득일 < 1985.1.1.이면 「의제취득일(1985.1.1.)」 | `lib/calc/transfer-163-9-base-date.ts:111-133` (`isDeemedAcquisitionApplied` · `sec164AcqTimePointLabel`) |
| 등급가액표 | 1~365등급 정적 상수 | `lib/tax-engine/data/land-grade-values.ts` (`getGradeValue`) |

## 3. 법령 — 세 칸이 가리키는 시점 (KoreanLaw MCP 2026-12-20 조회)

| 칸 | 법문 | 고르는 규칙 |
|---|---|---|
| ① 1990.8.30. 현재 | 영 §164④ 「1990년 8월 30일 현재의 시가표준액」 | 변동일 ≤ 1990-08-30 인 마지막 이력. 1990-08-30자 행도 포함(V-2 ✅) |
| ② 직전 | 칙 §80⑦ 「1989년 12월 31일 현재의 시가표준액을 말한다. 다만, 1990년 1월 1일이후 1990년 8월 29일이전에 시가표준액이 수시조정된 경우에는 당해최종 수시조정일의 전일의 시가표준액」 | [1990-01-01, 1990-08-29]에 변동이 있으면 **그 마지막 변동일 전날** 유효 등급, 없으면 1989-12-31 유효 등급 |
| ③ 취득시 유효 | 영 §164④ 「취득당시의 시가표준액」 + 부칙§8(1984.12.31. 이전 취득 → 1985.1.1. 취득 의제) | 기준일 = max(취득일, 1985-01-01). 변동일 ≤ 기준일 인 마지막 이력. 기준일 당일 변동분도 포함(V-1 ✅) |

- 영 §164④ 후단: 「산식중 시가표준액은 법률 제4995호로 개정되기 전의 「지방세법」상 시가표준액」 — 토지대장 등급이 그것이다.
- ②의 단서에서 1990-01-01 정기조정을 「수시조정」에 넣든 빼든 결과가 같다(전일 = 1989-12-31). 그래서 범위를 1990-01-01부터 잡는다.
- 상한(칙 §80⑥ 분모 ≤ 현재 · 100% 초과분 없음)은 엔진 `calculatePre1990LandValuation`이 이미 처리한다 — 이 작업 범위 밖.

## 4. VWorld `ned/data/ladgrdList` 실측 (2026-12-20)

요청: `https://api.vworld.kr/ned/data/ladgrdList?key=…&pnu={19자리}&format=json&numOfRows=100&pageNo=1&domain=…` (국가중점데이터 「토지등급목록조회」, apiNum 127)

| 필지 | 결과 | 확인된 성질 |
|---|---|---|
| 서귀포 호근동 628-2 `5013010400106280002` | 9건: 1981-09-01 48 · 1984-07-01 112 · 1985-07-01 130 · **1990-01-01 135** · 1991… | 토지대장 등본과 **전부 일치**(사용자 확인). 1997년 분할 필지인데 1981년부터 이력이 있다 |
| 인천 제물포구 내동 6-20 현행 `2812514000100060020` | 26건 = 13건 × **2번씩 중복**(한쪽은 `liCodeNm` 빈 값) · **날짜순 아님** | 중복 제거·정렬 필요 |
| 같은 필지 옛 PNU `2811013300100060020` | `{"response":{"totalCount":"0"}}` | 공시가격과 반대로 **현행 PNU로만 나온다** — 옛 PNU 대체 조회 불필요(이 지역 한정, V-4) |
| 강남구 역삼동 737 `1168010100107370000` | 11건: 1989-01-01 230 · **1989-08-01 240** · 1990-01-01 251 | 1989년 중 수시조정 사례(②=240) |
| 잘못된 키 | `{"ladgrdVOList":{"error":"INVALID_KEY","message":"등록되지 않은 인증키입니다."}}` | 공시가격 API(`resultCode`)와 **오류 필드가 다르다** |

- 행 필드: `ladGradChangeDe`(YYYY-MM-DD) · `ladGrad`(문자열 숫자) · `ladGradSeCode`/`Nm`(본 3건 모두 `1` 「토지등급」) · `regstrSeCodeNm`(토지대장) · `pnu` · `liCodeNm`.
- **1984.7.1. 전 행은 구등급**(48·70·82 등 — 다른 등급표). ③ 기준일은 의제로 항상 1985.1.1. 이후라 쓰이지 않지만, 1984.7.1. 신등급이 없는 필지는 집행기준 99-164-8 환산이 필요하다 → 자동으로 채우지 않는다(§5.3).

## 5. 설계

### 5.1 순수 함수 — `lib/address/pre1990-land-grade-pick.ts` (신규)

```ts
export interface LandGradeRecord { changeDate: string; grade: number } // YYYY-MM-DD
export type PickedGrade =
  | { ok: true; grade: number; from: LandGradeRecord }
  | { ok: false; reason: "no_record" | "old_grade_only" | "out_of_range" };  // ambiguous_same_day는 V-1·V-2 확정(2026-12-20)으로 삭제
export function pickPre1990Grades(history: LandGradeRecord[], acquisitionDate: string): {
  current: PickedGrade; prev: PickedGrade; atAcq: PickedGrade; baseDate: string /* ③ 기준일 */;
};
```
- 입력은 정렬·중복 제거된 이력이라고 가정하지 않는다 — 함수 안에서 (날짜, 등급) 기준 중복 제거 후 정렬.
- ③ 기준일은 `DEEMED_ACQUISITION_DATE`(`transfer-163-9-base-date.ts:54`)를 그대로 쓴다 — 라벨과 같은 단일 소스.
- 날짜 연산(「전날」)은 `lib/tax-engine/utc-date` 사용(`new Date(x)` 직접 금지).
- 고른 행이 1984-07-01 전이면 `old_grade_only`, 1~365 밖이면 `out_of_range`, 이력이 없으면 `no_record`.
- ~~변동일 = 기준일인 행이 있으면 `ambiguous_same_day`~~ → V-1·V-2 확정(2026-12-20): 당일 변동분 = 새 등급.

### 5.2 API — `app/api/address/land-grade/route.ts` (신규)

`GET /api/address/land-grade?pnu=…` 또는 `?jibun=…`
- PNU 구성은 `standard-price`와 같은 `getLegalDongCode`·`buildPnu` 재사용.
- `ladgrdList` 전 페이지 수집 → `ladGradSeCode === "1"`만 → 중복 제거·정렬.
- 응답: `{ pnu, history: LandGradeRecord[], otherKinds: string[] }` (`otherKinds`=코드 1 외 구분명 — V-3 확인용으로 화면에 표시만).
- 오류: 키 없음 500 `VWORLD_API_KEY_MISSING` · pnu·jibun 둘 다 없음 400 `MISSING_PNU` · 법정동코드 실패 404 `DONG_CODE_NOT_FOUND` · PNU 구성 실패 422 `PNU_BUILD_FAILED` · `ladgrdVOList.error` 있음 502 `VWORLD_API_ERROR`(원문 메시지 — 공시가격 API의 `resultCode`와 필드가 달라 파서를 따로 둔다) · HTTP/네트워크 실패 **또는 페이지 수집 중단** 502 `NED_FETCH_FAILED`(부분 이력을 정상으로 돌려주지 않는다) · 0건 404 `GRADE_NOT_FOUND`. (형제 `standard-price/route.ts`의 코드명·상태와 맞춘다.)
- 요청 헤더·파라미터는 형제와 같이 `Referer: VWORLD_DOMAIN` · `domain=VWORLD_DOMAIN_HOST`. 키는 `.trim()`(앞 공백 사고 — 메모리 `feedback_vworld_key_env_leading_space_not_expired`).
- 레이트 리밋: `app/api/address/*` 어디에도 없다(grep 0건) — 형제와 같이 두지 않는다.
- 고르기(5.1)는 **클라이언트**에서 한다 — 취득일은 화면마다 다르고(§9), 같은 이력으로 여러 카드가 계산할 수 있다.

### 5.3 화면 — `components/calc/inputs/Pre1990LandGradeLookup.tsx` (신규, 카드 안 하위 컴포넌트)

위치: 「토지등급 입력 방식」 라디오 **바로 위**(조회가 모드를 「등급번호」로 바꾸므로 영향 필드 직전 — CLAUDE.md UI 규칙).

0. **조회 기준일 = 그 카드의 게이트·라벨이 쓰는 날짜**여야 한다(§9). 날짜가 비었거나 1990-08-30 이후면 버튼 비활성.
1. 「토지등급 조회」 버튼 — 형제 「공시가격 조회」(`Pre1990LandValuationInput.tsx:213`)와 같은 native `<button>` 클래스(모달 런처가 아니므로 `modalLauncher` 아님). **지번 또는 취득일이 비면 비활성**(여러 사용처가 빈 취득일을 `|| undefined`로 넘긴다).
2. 성공 시 patch에 **세 칸 + 모드를 항상 함께** 담아 `onChange` 한 번으로 넣는다: `ok`인 칸은 조회 등급, `ok:false` 칸은 **`""`로 비운다**, 모드는 `"number"`. 비우지 않으면 「등급가액 직접 입력」 모드에서 넣은 값(예: 89300)이 번호 모드에서 등급번호로 다시 읽힌다 — 범위 안 값이면 조용히 틀린 등급이 된다(UI 검토 지적). 새 effect·store 미러링은 만들지 않는다. 기존 자동 환산 effect(`:102-135`)는 한 번의 갱신에 한 번 돈다.
3. 응답이 늦게 오는 동안 지번·취득일이 바뀌면 그 응답은 버린다(요청 id 가드). 채운 뒤 취득일이 바뀌면 「취득일이 바뀌었습니다 — 다시 조회하세요」를 띄운다(채운 시점 취득일을 컴포넌트 state로 기억).
4. `ok:false` 칸 사유 문구:
   - `no_record`·`old_grade_only` → 기존 「취득당시 토지등급이 없거나 신등급이 설정되지 않은 경우」 안내 카드를 펼치라는 문구.
   - ~~`ambiguous_same_day`~~ (V-1·V-2 확정으로 삭제).
   - 공통 고지(조회 성공 시 항상): 「취득 뒤 합병된 필지면 이 이력이 취득 당시 필지의 것이 아닐 수 있습니다」(V-5).
5. 이력 표(변동일·등급·등급가액)를 `CollapsibleHintCard`로 보여 주고, 세 칸에 쓰인 행에 「현재」「직전」「취득시」 표시. 문구: 「VWorld 토지대장 등급 이력 — 토지대장 등본과 대조하세요」.
6. 표 글자는 `text-xs`/`text-caption`, 금액 열은 `text-right font-mono tabular-nums`(`amount-column-align`) — 임의 px 금지.
7. Q-1(덮어쓰기)로 바뀌거나 비워진 칸은 「이전 값 → 새 값」으로 알린다.

### 5.4 바꾸지 않는 것

- 엔진(`pre-1990-land-valuation.ts` — 날짜는 CAP-2·경고에만 씀, `:34-48·268-270`)·store 필드(`pre1990Grade_*`·`pre1990GradeMode`)·API 변환·validate — 칸에 들어가는 값의 종류가 같다. **14개 동기화 지점 변경 없음**(⑫⑬⑭ 포함, P3에서 grep으로 재확인).
- 「공시가격 조회」 버튼 동작(Q-2 결정에 따라 달라질 수 있음).

## 6. 단계

| 단계 | 내용 | 검증 |
|---|---|---|
| P1 | 5.1 순수 함수 + 단위 테스트 | 고정 자료(§4 실측 3필지 원문 JSON) — 628-2 취득 1988-12-03 → ①135·②130·③130 · 취득 1980 → ③=112(기준일 1985.1.1. 유효 = 1984-07-01 변동분) · 역삼동 → ②=240·①=251 · 1990.3.1. 수시조정 가상 사례 → ②=1990-02-28 유효 등급 · 1984.7.1. 전 행만 → `old_grade_only` · 중복 26건 → 13건 |
| P2 | 5.2 라우트 + 라우트 테스트(fetch 모킹) | 정상·중복·0건·`INVALID_KEY`·HTTP 실패·2쪽째 수집 실패 6종 + `__tests__/api/address-vworld-error-surfacing.anchor.test.ts`에 `ladgrdVOList.error` 케이스 |
| P3 | 5.3 화면 + 컴포넌트 테스트(jsdom: 「등급가액 직접 입력」 모드 값이 있을 때 조회 → `ok:false` 칸 비워짐 · 조회 후 취득일 변경 → 다시 조회 안내 · 상속(상속개시일) 맥락 1건 · 상속 화면 부담부증여(`BurdenedGiftTransferSection` — `set`이 patch를 펼침) 1건 · 「공시가격 조회」 버튼과 이름 충돌 없음) + E2E 1건(`page.route("**/api/address/land-grade**")` 모킹 — §4 실측 원문 fixture, `e2e/CLAUDE.md` 외부 API 실호출 금지) + 기존 `e2e/pre1990-land-card-dark-contrast.spec.ts`에 새 표 포함 | E2E: 호근동 628-2 조건 → 조회 → 세 칸 135·130·130 → 취득시 기준시가 **114,710,820원**(47,460원/㎡ × 2,417㎡ — 2026-12-20 앱 결과 화면 실측) · 브라우저 수동 확인 |

- 각 단계 1 PR, `scripts/ship.sh`로 CI 통과 후 머지.
- P3 체크리스트: 화면 문구에 칙 §80⑦을 새로 인용하면 `lib/tax-engine/legal-codes/transfer.ts` 상수 + `lib/legal-verification/manifest/additions-transfer.ts` 등록 + `npm run verify:legal`.
- anchor: 628-2 문제 풀이 결과(총 납부세액 25,335,235원 — 2026-12-20 앱 실측)를 E2E 끝에서 대조.

## 7. 사용자 결정 (Q)

| # | 질문 | 결정 (2026-12-20 사용자: 「모두 권장안으로 진행해」) |
|---|---|---|
| Q-1 | 이미 입력된 등급이 있을 때 조회하면 덮어쓰나? | **덮어쓴다** — 버튼을 누른 것이 의사 표시. 덮어쓴 칸은 「이전 값 N → 조회 값 M」으로 알린다 |
| Q-2 | 「공시가격 조회」와 버튼을 합치나? | **따로 둔다** — 실패 사유가 다르고(공시지가는 1990년분 없는 필지가 있다), 한쪽 실패가 다른 쪽을 막지 않게 |
| Q-3 | 이력 표를 기본으로 펼치나? | **접어 둔다** — 칸 옆 사유 문구가 있으면 표는 대조용 |

## 8. 확인 필요 (V)

| # | 내용 | 확인 방법 |
|---|---|---|
| V-1 ✅ | 등급 변동일 = 취득 기준일이면 「취득당시」 등급은 새 등급인가 옛 등급인가 | **새 등급**(2026-12-20). 국세청 재산01254-1176(1988.4.25.) 「수정된 토지등급의 적용시기는 수정된 토지등급의 적용시행일부터」 · 재일46014-2348(1993.8.5.) 「취득시기 또는 양도시기 현재의 토지(임야)대장에 등재된 토지등급」 → `ambiguous_same_day` 삭제, ③ = 변동일 ≤ 기준일 |
| V-2 ✅ | 1990-08-30자 변동 행이 있으면 ①에 넣나 | **넣는다**(같은 근거). ②는 칙 §80⑦ 원문이 「1990년 1월 1일이후 1990년 8월 29일이전에 … 수시조정된 경우」라 8.30. 변동분은 ②에 영향 없음(현행 코드 그대로). 1997년 회신 재일46014-863(「'90.8.30 현재의 과세시가표준액의 결정일 전일」)은 §80⑦ 신설(1998.3.21.) 전 해석 |
| V-3 ✅ | `ladGradSeCode` 1 외 값이 있는 필지가 있나, 있으면 무엇을 써야 하나 | **있다 — 「기준수확량등급」**(강원 홍천 희망리 2·3·5 · 전남 나주 원곡리 100 · 인천 영종 운서동 1~3 · 검단 검암동 1·3 실측). 쓰지 않는 것이 맞다: 구 「지방세법 시행령」 §80①1호(1987.11.24. 시행본)가 토지의 과세시가표준액을 「토지등급가격」으로 정하고, 기준수확량등급은 농지세용(구 시행규칙 [별표 2] 「농지의 기준수확량등급표」). 화면 고지에 이유 한 줄 추가 |
| V-4 ✅ | 제물포구 외 개편 지역도 현행 PNU로만 나오나 | **그렇다**(2026-12-20). 현행 PNU로 이력이 나오고 옛 PNU는 모두 0건: 대구 군위 · 강원 홍천 · 전북 완주 · 전남 나주(12170) · 광주 광산(12330) · 경기 화성 분구(41591·41593) · 부천 분구(41192) · 인천 영종(28155)·검단(28275). `legacyPnuCandidates` 재시도 불필요 |
| V-5 ✅ | 1990.8.30. 뒤 합병·분할된 필지의 이력 | 토지이동연혁 `ned/data/getLandMoveAttr`로 호근동 합병 필지를 찾아 실측: **합병된 필지는 남은 필지 자기 이력만**(609-1 ← 608 합병 1993 — 608 이력은 안 붙음) · **말소된 필지도 옛 PNU로 이력 조회됨**(608: 1992·1993 2건) · **1990년 뒤 분할된 자식 필지는 분할 전 이력이 없다**(604-2, 1992.10.19. 분할: 1992-01-01 1건뿐 → ①②③ 모두 `no_record`로 비움 — 틀린 값은 안 채움). 정정: 「분할은 628-2로 확인됨」은 틀렸다 — 628-2는 1973년부터 있던 모필지(1997년 628-11을 떼어 냄). 화면 고지를 「합병·분할」로 넓혔다 |
| V-7 ✅ | 1984-07-01 이후 행은 모두 신등급인가 | **그렇다 — 날짜가 법정 경계**. 「지방세법 시행규칙」 부칙 <제414호, 1984.5.12.> §2 「토지등급조정에 관한 제42조 및 별표 1의 개정규정은 1984년 7월 1일부터 시행」. 개정 전 별표 1은 **평당** 1~96등급(1983.6.1. 시행본), 개정 후는 **제곱미터당** 1~365등급 |
| V-8 ✅ | §9 하단 4곳의 날짜 prop이 게이트와 같은가 | P2에서 실측 · P3에서 4곳 수정 |
| V-6 ✅ | 등급가액표(`land-grade-values.ts`)가 365등급 전부 원문과 맞는가 | **차이 0건**(2026-12-20). 법제처 원문 구 「지방세법 시행규칙」 [별표 1] 토지등급표 <개정 1984.5.12.>(1988.1.1. 시행본)과 1~365 전부 대조, 원문 값도 등급 따라 엄격히 증가. 파일 머리 출처 문구(「집행기준 97-176의2 부속」)를 이 별표로 정정 |

## 9. 사용처 (14곳 — 모두 `jibun`·`acquisitionDate` prop 전달 중)

`acquisitionDate` prop에 들어가는 값은 곳마다 다르다 — 상속개시일(`CommercialInheritanceStdPriceSection`·`HouseValuationSection`), 재개발 인가 전 취득일(`redevPreApprovalAcquisitionDate`), 일반건물 토지 취득일(`gbLandAcquisitionDate`), 토지 취득일(`landAcquisitionDate`), 부담부증여 취득일(`bgt.acquisitionDate`) 등. ③ 기준일은 이 prop에 부칙§8 의제만 적용한다 — 기존 라벨(`sec164AcqTimePointLabel`)과 같은 값이다. onChange는 11곳이 patch 직통, BG는 `{...bgt, ...patch}`로 펼친다(UI 검토 2026-12-20). BG 입력 타입에 `pre1990GradeMode`가 선언돼 있는지는 확인 필요(읽는 코드만 확인됨) — P3에서 tsc로 확인.

`RedevLandSec164Input` · `CommercialInheritanceStdPriceSection` · `GeneralBuildingAcquisitionCards` · `LandSec164Card` · `BgSec163_9ProvisoSection` · `CompanionAcqStdPriceSection` · `CommercialBuildingBlock` · `PreHousingDisclosureSection` · `GiftLandStdPriceSection` · `inheritance/HouseValuationSection` · `inheritance/PreDeemedInputs` · `inheritance/PostDeemedInputs` · `mixed-use/MixedUsePreHousingDisclosureSection` · `inheritance/estate-card/variants/BurdenedGiftTransferSection`

하위 컴포넌트를 카드 안에 넣으므로 12곳은 고치지 않는다. **2곳은 고친다(P3)**:

| 파일 | 게이트·라벨이 쓰는 날짜 | 카드에 넘기는 날짜(현행) | 조치 |
|---|---|---|---|
| `inheritance/PreDeemedInputs.tsx` | `inheritanceStartDate \|\| acquisitionDate` (`:61`) | `asset.acquisitionDate` (`:141`) | `deriveSec163_9BaseDate(asset)` 전달 |
| `inheritance/PostDeemedInputs.tsx` | 같음 (`:76`) | `asset.acquisitionDate` (`:432`) | 같음 |

두 값이 다르면 지금도 카드 라벨(「취득시」/「의제취득일」)이 다른 날짜로 판단된다 — 조회는 그 날짜로 ③을 고르게 되므로 함께 바로잡는다. 증여는 `deriveSec163_9BaseDate`가 `acquisitionDate`만 보므로 그대로다.

`LandSec164Card`(raw `landAcquisitionDate`) vs `GeneralBuildingAcquisitionCards`(`gbLandAcquisitionDate` — land||acquisitionDate), `BgSec163_9ProvisoSection`·`CommercialBuildingBlock`(`asset.acquisitionDate`)이 토지·건물 취득일이 다른 자산에서 어긋나는지는 확인 필요(V-8) — P3 착수 전 실측.

## 10. 검토 반영 (2026-12-20 — 엔진·UI 시니어 병렬 검토)

| 지적 | 반영 |
|---|---|
| UI·엔진 공통: 모드를 「등급번호」로 바꿀 때 「등급가액 직접 입력」 값이 남으면 등급번호로 잘못 읽힘 | §5.3-2 — 세 칸을 항상 patch에 담고 `ok:false` 칸은 `""` |
| 엔진 F-1: Pre/PostDeemedInputs가 게이트와 다른 날짜를 카드에 넘김(코드 확인함) | §9 — 2곳 수정, 나머지 4곳 V-8 |
| 엔진 F-3: §3 ①이 당일 포함(≤)인데 V-2를 미결로 둬 모순 | §3 — 당일자 행이 있으면 자동으로 안 채움으로 통일. 법문 「현재」·집행기준 99-164-8 「취득일(85.1.1.) 현재」는 당일 포함으로 읽히나 해석례 확인 전까지 차단 유지 |
| 엔진 F-4: 구등급 판정이 날짜뿐 · 합병 필지 | V-7 추가 · §5.3 합병 고지 |
| 엔진 기타: 화면에 칙 §80⑦을 인용하면 법령 상수·`additions-transfer.ts` 등록 필요(`legal-codes/transfer.ts`에는 ⑥만) | P3 체크리스트 |
| 엔진 기타: 부칙(법률 제4803호) §8 원문은 MCP로 못 찾음 | ✅ 2026-12-20 확보 — 「소득세법」 1996.1.1. 시행본(MST 58170) 부칙 <제4803호> §8 「제94조제1호에 규정하는 자산으로서 1984년 12월 31일이전에 취득한 것은 1985년 1월 1일에 취득한 것으로 보며…」 [전문개정 1995.12.29.] (법률 제5031호 부칙 §8③: 1997.1.1. 이후 양도분부터) — 구현(max(취득일, 1985-01-01))과 일치 |
| UI: 지번 외 취득일 빈 값도 비활성 · 요청 id 가드 · 취득일 변경 후 재조회 안내 | §5.3-0·1·3 |
| UI: 라우트 오류 코드 누락(400·404·422) · Referer/domain · 키 trim · 부분 수집 502 · 레이트 리밋 없음 명시 | §5.2 |
| UI: 테스트 누락(직접 입력 모드 후 조회 · BG·상속 맥락 · 버튼 이름 충돌 · 다크 대비 E2E · 오류 표면화 anchor) | §6 P2·P3 |

## 11. 진행 기록

- **P1 ✅ (2026-12-20)** — `lib/address/pre1990-land-grade-pick.ts` + `__tests__/address/pre1990-land-grade-pick.test.ts`(14건, 실측 원문 fixture `__tests__/fixtures/vworld-ladgrd/` 3필지). 「D의 전일 등급」은 「변동일 < D 인 마지막 등급」으로 구현해 날짜 계산을 없앴다. 같은 날짜에 등급이 둘 이상이면 `conflicting_records`(계획 §5.1에 없던 사유 추가). 뮤테이션 4종(② `<`→`<=` · 의제 제거 · 당일 차단 제거 · 구등급 게이트 제거) 모두 실패로 잡힘.
- **P2 ✅ (2026-12-20)** — `app/api/address/land-grade/route.ts` + 수집기 `lib/address/vworld-ladgrd.ts`(라우트 파일엔 핸들러만 두려고 분리) + `__tests__/api/address-land-grade.route.test.ts`(10건). 계획 §5.2에 더해: **형식이 틀린 행은 버리지 않고 502**(버리면 그 행이 가리던 등급이 조용히 바뀐다). `INVALID_KEY` 표면화는 이 라우트 테스트가 직접 잡으므로 `address-vworld-error-surfacing.anchor.test.ts`(Vworld 2.0 `status` 계열 3라우트용)에는 넣지 않았다. V-8 실측: `LandSec164Card`·`GeneralBuildingAcquisitionCards`는 게이트와 같은 날짜, **`BgSec163_9ProvisoSection`(게이트 `deriveSec163_9BaseDate`)·`CommercialBuildingBlock`(게이트 `commercialAcquisitionDate`)은 상속일 때 어긋남** → P3 수정 대상 4곳(§9 표 2곳 + 이 2곳).
- **P3 ✅ (2026-12-20)** — `components/calc/inputs/Pre1990LandGradeLookup.tsx`(카드 안 하위 컴포넌트, 「토지등급 입력 방식」 바로 위) + 컴포넌트 테스트 8건(`__tests__/components/pre1990-grade-lookup.test.tsx`) + E2E `e2e/pre1990-land-grade-lookup.spec.ts`(호근동 628-2 → 135·130·130 → 취득시 기준시가 114,710,820) + 다크 대비 E2E에 조회 결과·이력 표 포함.
  - **계획 변경**: 4곳(§9·V-8)의 `acquisitionDate`를 바꾸지 않고 **새 prop `gradeBaseDate`**를 넘겼다. `acquisitionDate`는 카드의 자동 환산(CAP-2 판정 `acquisitionDate ≥ 1990-01-01`)에도 쓰이고, 엔진은 `pre1990Land.acquisitionDate = primary.acquisitionDate`(`transfer-tax-api-helpers.ts:327`)로 재산출한다 — 바꾸면 화면 값과 엔진 값이 갈릴 수 있다. `gradeBaseDate`는 조회 기준일·셋째 칸 라벨·의제 안내에만 쓴다(계산 무변경).
  - 4곳: Pre/PostDeemedInputs·BgSec163_9ProvisoSection → `deriveSec163_9BaseDate(asset)` · CommercialBuildingBlock → `commercialAcquisitionDate(asset)`.
  - 응답 대기 중 지번·취득일 변경 → 응답 버림(「결과를 버렸습니다」). 뮤테이션 3종(못 고른 칸 안 비움 · 버림 가드 제거 · `gradeBaseDate` 무시) 모두 테스트 실패로 잡힘.
  - 새 화면 문구는 칙 §80⑦을 인용하지 않아(기존 카드 안내가 이미 인용) 법령 상수 추가 없음.
- **V 후속 ✅ (2026-12-20)** — V-1·V-2 확정에 따라 `ambiguous_same_day` 사유와 화면 문구를 지웠다(①·③ 당일 변동분 = 새 등급). 테스트: 8.30.자 변동 → ①130·②110 · 취득일 당일 → 새 등급(전날이면 옛 등급) · 의제취득일 1985-01-01 당일. 뮤테이션 2종(① `<=`→`<` · ③ `<=`→`<`) 모두 실패로 잡힘. 화면 고지 2곳 보강(V-3 이유 · V-5 합병·분할). `land-grade-values.ts` 출처 주석 정정(V-6).
- **v0.4 분할·합병 자동 경고 ✅ (2026-12-20)** — 사용자 지시 「1,2번 진행해」(2번 = 분할·합병 필지 자동 경고). §12.

## 12. 분할·합병 자동 경고 (v0.4, 2026-12-20)

**문제**: V-5 실측대로 분할로 생긴 필지는 분할 전 등급 이력이 없고, 합병한 필지는 남은 필지 이력만 나온다. 종전 화면은 조회 때마다 같은 일반 안내(「…토지대장 등본과 대조하세요」)만 냈다 — 어느 필지가 해당하는지 알 수 없었다.

**VWorld `ned/data/getLandMoveAttr` 실측 (2026-12-20, 서귀포 호근동)** — 응답 형식은 `lib/address/vworld-land-move.ts` 머리 주석.

| 코드 | 사유 원문(예) | 등급 이력에 미치는 영향 | 경고 |
|---|---|---|---|
| 21 | 「604번에서 분할」(604-2, 1992-10-19) | 분할 전 이력 없음 — 604-2 등급 이력 1건(1992-01-01)뿐 | ✅ |
| 30 | 「608 번과 합병」(609-1, 1993-04-13) | 남은 필지(609-1) 이력만 — 608 이력은 안 붙음 | ✅ |
| 20 | 「분할되어 본번에 -11을 부함」(628-2, 1997-12-19) | 일부를 떼어 냄 — 남은 필지 이력이 이어진다(628-2 이력 9건 = 토지대장 일치) | ✗ |
| 31 · 40 · 51 | 합병되어 말소 · 지목변경 · 행정관할구역변경 | 영향 없음(31은 말소 지번 — 현행 주소 검색으로 오지 않는다) | ✗ |

**규칙**: 21·30 사건 중 **③ 기준일(`acqBaseDate` = max(취득일, 1985-01-01)) 뒤**에 일어난 것만 경고한다(`parcelChangesAfter` — 같은 날은 뒤가 아니다). 그 전 사건이면 기준일의 필지가 지금 필지다. 1990.8.30. 전 취득만 이 화면을 쓰므로 ①②(1990년 등급)도 같은 판정에 들어간다.

**구현**
- 라우트: 등급 이력 조회가 성공하면 같은 PNU로 `getLandMoveAttr`를 불러 `parcelChanges`(21·30 사건 · 날짜순)를 싣는다. 그 조회가 실패하면 `parcelChanges: null` — 등급 이력은 그대로 200(경고 조회 실패가 등급 조회를 막지 않는다). 날짜 형식이 틀린 행은 실패로 올린다(경고를 조용히 빼지 않는다).
- 화면(3갈래, 종전 일반 안내 대체):
  - 사건 있음 → 주황 경고 「⚠ {기준일} 뒤에 이 필지가 분할·합병되어…」 + 사건별 날짜·사유 원문·확인할 토지대장.
  - 사건 없음 → 「토지이동 이력상 {기준일} 뒤 이 필지가 분할로 생기거나 다른 필지와 합병된 적이 없어…」.
  - 조회 실패 → 종전 일반 안내.
- 채운 등급은 바꾸지 않는다 — 21은 대개 `no_record`로 이미 비고, 30은 남은 필지를 취득했다면 맞는 값이다.

**검증**
- `__tests__/address/vworld-land-move.test.ts`(6건 — 실측 fixture 3필지 · 자료 없음 · 키/HTTP/형식 오류 · 기준일 필터) · 라우트 3건 · 화면 4건. 뮤테이션(`>` → `>=`) 1건 실패로 잡힘.
- 실서버(VWorld) 조회: 604-2 → 분할·합병 2건 · 609-1 → 합병 1건 · 628-2 → 0건. Playwright(3000번)로 604-2 경고·628-2 같은 필지 안내 화면 확인.
