# 1990.8.30. 전 매매 토지 — 「환산」 뒤 「실가·감정·매매사례」로 바꿔도 남는 토지등급 환산 래치(`pre1990Enabled`) · 수정 계획서

- 버전: v1.1 (2026-12-23 — v1.0 초안을 적대적으로 검토해 정정. 지적 16건을 probe·파일로 다시 확인해 반영했다. 반영·기각 내역은 §10)
  - v1.0(파일 안 표기 v0.1): 조사 3갈래(화면·계산·법령)의 실측 결과를 모은 초안
- 상태: **Q-1 ~ Q-8 모두 (a) — 사용자 결정 2026-12-23 「모두 추천안으로」** · 구현 §11
- 사용자 지시: 「잔재 별건도 수정 계획서 작성해」
- 관련 계획서
  - `docs/00-pm/multi-carryover-estimated.plan.md` — §9 별건 `:270`에서 이 결함을 처음 적었다. V-5(`:224`, 이월과세 토지 + 래치 잔재 400)도 이 계획서와 겹친다.
    - **정정**: `:270`의 「다건 ④는 … 실가로 계산한다」는 실측과 다르다. 다건도 실가로 계산하지 않는다(§1.3).
  - `docs/00-pm/phd-appraisal-dead-end.plan.md` §11(`:498-514`) — 같은 부류(숨은 환산 플래그 잔재)를 술어로 푼 선례다. 2026-10-24 사용자 결정.
  - `docs/00-pm/phd-auto-on-user-off.plan.md` — §164⑦ 자동 켜짐 1회 래치(`phdAutoOnApplied`) 결정. 관계는 §7 Q-1에 적었다.
- 인용 기준: 작업 트리 HEAD `b87f28333`(브랜치 `fix/multi-carryover-general-estimated`). `origin/master`는 `f4b3ab501`이다.
  - 둘의 차이 중 이 건과 닿는 파일은 `lib/calc/multi-transfer-property-payload.ts` 하나다. 커밋 `d40e7377a`가 다건 ④의 `useEstimatedAcquisition`(`:313`)·`standardPriceAtAcquisition`(`:324`)에 `hasPre1990` 갈래를 넣었다.
  - 실측 시점: 조사 A의 vitest probe는 `d40e7377a` 커밋 직전 작업 트리에서, Playwright는 직후에 돌았다. 조사 B는 HEAD `b87f28333`에서 돌았다. 조사 C의 probe c1은 미커밋 다건 수정이 있던 작업 트리에서 돌았다.
  - v1.1 재실측: HEAD `b87f28333`(소스·테스트 미수정 작업 트리)에서 조사 A·B·C 시료를 다시 돌려 §1.2·§1.3·§1.4 수치가 원 단위까지 같음을 확인했다(V-9 닫음 · §8).
  - 과제 문구의 `lib/calc/acq-std-price-branch.ts`는 없는 경로다. 실제 파일은 `components/calc/transfer/acq-std-price-branch.ts`다.
- 세액 영향: **있다.** 조용한 세액 차이(⑧ 통과 · 200)와 막다른 길(⑧이 화면에 없는 칸 요구) 두 갈래다.

## 0. 한 줄 요약

1990.8.30. 전에 매매로 취득한 토지에서 「환산취득가」를 누르면 토지등급 환산 래치 `pre1990Enabled`가 켜진다. 다시 「실거래가」·「감정가액」·「매매사례가액」으로 바꿔도 래치는 남는다. 술어 `hasPre1990LandEstimation`(`lib/calc/transfer-pre1990-land-gate.ts:57-70`)은 이 래치만 보고 사용자가 고른 취득가액 방식은 보지 않는다.
- 단건: 사용자가 고른 실가·감정·매매사례가 버려지고 등급 환산으로 계산된다.
- 다건: 등급 입력은 싣는데 환산 분모(양도시 기준시가)는 싣지 않는다. 엔진이 취득가액 0으로 계산한다.
- 화면: 1990 카드와 양도시 기준시가 칸은 실가 모드에서 숨는다. 래치를 끌 칸이 없다.
- 잔재가 생기는 경로는 둘이다(§1.0). 「환산 → 실가·감정·매매사례」와 「의제취득일 전 상속(래치 켬) → 취득원인 매매」.

## 1. 결함과 재현 (실측)

### 1.0 잔재가 생기는 경로

1. **환산 → 실가·감정·매매사례**(§1.1 Playwright 실측). 자동 켜짐 effect가 래치를 켜고, 방식 전환 핸들러는 래치를 건드리지 않는다(§2.1).
2. **의제취득일 전 상속(래치 켬 · useEst false) → 취득원인 매매**. 「환산」을 누른 적이 없어도 같은 잔재가 생긴다.
   - 상속 블록은 상속개시일을 `acquisitionDate`에 쓴다(`components/calc/transfer/CompanionAcqInheritanceBlock.tsx:82-88`).
   - 원인 전환 patch(`CompanionAcquisitionCauseSection.tsx:146-169`)에서 `giftEstimationClearPatch("purchase", …)`와 `sec164LandLatchClearPatch({…, acquisitionCause: "purchase"})`는 모두 `{}`를 돌려준다(함수 단위 probe: 상속 1980 · 래치 켬 → patch `{}` · 전환 뒤 래치 true · useEst false · 취득일 1980-01-01 · 술어 true).
   - 결과 상태(매매 · 1980 · 래치 · 실가)는 §1.2 L4와 같은 꼴이다. 브라우저에서 이 전환을 직접 재지는 않았다(확인 필요 · §6.4 E2E로 확인).

### 1.1 화면 재현 (조사 A · Playwright · 임시 spec 삭제함)

| 단계 | `useEstimatedAcquisition` | `pre1990Enabled` | 화면 |
|---|---|---|---|
| 시드 직후(매매 토지 · 취득 1985-06-01) | false | false | — |
| 「환산취득가」 클릭 | true | **true**(자동 켜짐) | 1990 토글 `aria-checked=true` |
| 「실거래가」 클릭 | false | **true로 남음** | `[data-field=pre1990Enabled]`·`pre1990Grade_current`·`standardPriceAtTransfer` 칸 **0개**. 취득가액 칸 100,000,000 |

- 계산 요청 본문: `acquisitionPrice` 0 · `expenses` 0 · `useEstimatedAcquisition` false · `acquisitionMethod` actual · `standardPriceAtTransfer` 300,000,000 · `pre1990Land`{areaSqm 330 · pricePerSqm_1990 200,000 · 등급 150/140/120}.
- 결과 화면(⑦): 취득가액 31,601,900 · 필요경비 568,834 · 양도차익 467,829,266 · **총 납부세액 114,457,413**. 「1990.8.30. 이전 취득 토지 기준시가 환산」 카드(기준시가 18,961,140)가 보인다.
- 사이드바(⑥, 계산 전): 취득가액 100,000,000 · 필요경비 5,000,000. 결과 화면과 다르다.

### 1.2 세액 표 — 조사 B 시료 (HEAD `b87f28333`)

시료: 매매 토지 · 취득 1985-06-01 · 양도 2026-03-01 · 양도가 5억 · 등급 100/95/80 · 1990 공시지가 ㎡당 50,000 · 100㎡ · 양도시 기준시가 8천만.

| 행 | 입력 | 단건 | 다건 | 래치 지운 단건 | 래치 지운 다건 | ⑧ |
|---|---|---|---|---|---|---|
| (i) | 래치 + 실가 1억 · `directExpenses` 5백만 | **116,430,780** | **124,328,092** | 92,598,000 | 92,598,000 | 단건·다건 통과 |
| (i-capex) | 래치 + 실가 1억 · `capitalExpenditure` 5백만 | 116,430,780 | 122,826,000 | 92,598,000 | 92,598,000 | 통과 |
| (i-0) | 래치 + 실가 1억 · 경비 없음 | 116,430,780 | 124,328,092 | 94,061,000 | 94,061,000 | 통과 |
| (i') | 래치 + 양도시 기준시가 칸 비움 | route 강행 124,328,092 | 124,328,092 | 92,598,000 | — | **「양도 당시 기준시가를 입력하세요」**(숨은 칸) |
| (ii) | 지분 1/2(나머지 타인 소유) · 래치 + 실가 1억 · **경비 없음** | 46,401,770 | 50,152,994 | 35,953,500 | 35,953,500 | 통과 |
| (ii-d) | 지분 1/2(나머지 타인 소유) · 래치 + 실가 1억 · `directExpenses` 5백만 | 46,401,770 | 50,152,994 | **35,279,750** | 35,279,750 | 통과 |
| (iii) | 래치 + 취득가 비움 | 116,430,780 | 124,328,092 | ⑧ 「취득가액을 입력하세요」 | — | **통과**(실가 모드인데 취득가 공란) |
| (iv) 대조군 | 래치 없음 + 실가 | 92,598,000 | 92,598,000 | — | — | — |
| (v) 대조군 | 환산 + 래치 | 116,430,780 | 116,430,780 | 49,819,880(일반 환산) | — | — |
| PD1 | 의제취득일 전 매수(칸 1985-01-01 · 원 취득 1983) · 실가 1억 | 116,430,780 | 124,328,092 | 93,808,657 | — | — |
| L4 | 매매 1983(취득일 칸 직접) · 실가 | 116,430,780 | 124,328,092 | 94,061,000 | — | — |
| L5a | 매매 1985 · 감정가액 1억 + 래치 · 취득시 기준시가 40,000,000 | 116,430,780 | 124,328,092 | 93,709,880 | — | — |
| L5b | 매매 1985 · 매매사례 1억 + 래치 · 취득시 기준시가 40,000,000 | 116,430,780 | 124,328,092 | 93,709,880 | — | — |

- 다건 (i) 엔진 결과: 취득가액 0 · 양도차익 499,876,925.
- (ii)·(ii-d): 래치 켬 쪽 값은 경비와 무관하게 같다(단건 본문 `expenses` 0). 래치 지운 값만 경비에 따라 갈린다. 기대값을 옮길 때는 경비 입력을 함께 적는다.
- L5a·L5b의 취득시 기준시가 40,000,000은 조사 B probe 소스의 입력값이다(이번 v1.1에서 L5a·L5b 자체는 다시 돌리지 않았다). 래치를 지운 값은 이 칸 값에 따라 달라진다(§1.4 감정 행 · Q-8).
- 과제 문구의 다른 시료 「단건 121,800,952 vs 다건 124,328,092」는 이번 조사에서 다시 재지 않았다.

### 1.3 세액 표 — 조사 A 시료 (vitest probe)

시료: 매매 토지 · 취득 1985-06-01 · 330㎡ · 양도 500,000,000 · 실가 100,000,000 · 필요경비 5,000,000 · 등급 150/140/120 · 1990 단가 200,000 · 양도시 기준시가 300,000,000 · 양도일 2024-06-01.

| 시료 | ⑧ | 단건 | 다건 |
|---|---|---|---|
| A 래치 + 실가 | 통과 | **114,457,413** | **124,190,798** |
| B 래치 없음 + 실가 | 통과 | 92,598,000 | 92,598,000 |
| C 래치 + 환산 | 통과 | 114,457,413 | 114,457,413 |
| D1 래치 + 실가 + 등급 3칸만 빈칸 | **「1990.8.30. 현재 토지등급을 입력하세요」**(화면에 없는 칸) | 강행 시 124,366,000(취득가 0) | 92,598,000 |
| D2 래치 + 실가 + 등급·1990 공시지가 빈칸 | **「1990.1.1. 기준 개별공시지가(1990.8.30. 고시)를 입력하세요」**(화면에 없는 칸) | 강행 시 124,366,000 | 92,598,000 |
| E 래치 + 감정가액 | 통과 | 114,457,413 | 124,190,798 |
| F 래치 + 매매사례(90,000,000) | 통과 | 114,457,413 | 124,190,798 |

- 다건 A 본문: `acquisitionPrice` 100,000,000 · `expenses` 5,000,000 · `acquisitionMethod` actual · `pre1990Land` 있음 · `standardPriceAtTransfer` 없음.
- 다건 A 엔진 결과: 취득가액 0 · 필요경비 568,834 · 양도차익 499,431,166.
- 그러므로 **다건도 실가로 계산하지 않는다.** 실가(92,598,000)도 단건(114,457,413)도 아닌 세 번째 값이다.
- D1·D2 ⑧ 문구 순서: `transfer-tax-validate-acquisition.ts:547-548`(1990 공시지가)이 `:557`(현재 등급)보다 앞이다.

### 1.4 조사 C 시료 (단건 route · mock 세율)

시료: 매매 토지 · 취득 1985-06-01 · 양도 2024-05-01 · 양도가 9억 · 실가 1억 · 필요경비 500만 · 등급 218×3 · 1990 ㎡당 50만 · 100㎡ · 양도시 기준시가 1.5억.

| 모드 | 래치 ON(양도차익 · 결정세액 · 총) | 래치 OFF | ⑧ |
|---|---|---|---|
| 실가 | 598,500,000 · 140,640,000 · 154,704,000 | 795,000,000 · 196,740,000 · 216,414,000 | 둘 다 0건 |
| 감정(1억 · 취득시 기준시가 5천만) | 598,500,000 · 140,640,000 | 798,500,000 · 197,769,000 | 둘 다 0건 |
| 감정(1억 · 취득시 기준시가 **빈칸**) | 총 154,704,000 | 총 218,031,000(강행) | 래치 ON 0건 · 래치 OFF **「취득 당시 기준시가를 입력하세요」**(감정 모드에 보이는 칸) |
| 의제취득일 전 매수(칸 1985-01-01 · 원 취득 1984-06-01) · 실가 | 598,500,000 · 140,640,000 · `preDeemedPurchaseDetail` 없음 | 793,588,426 · 196,324,997 · ② 비교 적용(PPI 1.01411575) | 둘 다 0건 |

- 결정세액 차이(수정하면 올라가는 폭): 실가 +56,100,000 · 감정 +57,129,000 · 의제 전 매수 +55,684,997.
- 의제취득일 전 매수: 래치가 있으면 「실가 × 물가상승률」 ② 비교가 아예 돌지 않는다.
- 래치 ON + 감정: 단건 `acquisitionMethod` "actual", 다건 "appraisal". 둘 다 `pre1990Land`를 싣는다.
- 다건(v1.1 실측): 래치 ON이면 실가·감정(기준시가 5천만·빈칸) 모두 **총 249,885,900**(단건 154,704,000과 다름). 래치 OFF면 단건과 같다(실가 216,414,000 · 감정 5천만 217,545,900 · 감정 빈칸 218,031,000).

### 1.4.1 취득원인 「신축(자가건축)」 토지 (v1.1 실측 · 조사 C 시료 + 사용승인일 1985-06-01)

경로(코드 판독): 매매 환산(래치 자동 켜짐) → 취득원인 「신축(자가건축)」.
- 선택지 `ACQUISITION_CAUSE_OPTIONS`(`CompanionAcquisitionCauseSection.tsx:54-60`)에는 자산 종류 필터가 없다.
- 전환 patch에서 `sec164LandLatchClearPatch`는 신축을 지우지 않는다(`sec164LandFieldsAlwaysOpen` `transfer-163-9-base-date.ts:226-231`은 신축에 false). `giftEstimationClearPatch`는 gift·inheritance가 아니면 `{}`다(`transfer-tax-split-acq-mode.ts:147`).
- 매매 블록은 `:237` `acquisitionCause === "purchase" || d2On || buildingCarryoverOn`일 때만 그려진다. 그래서 1990 카드·토글·산정 방식 라디오가 모두 숨는다. 신축에서 보이는 것은 사용승인일 블록(`:173-` — 사용승인일이 `acquisitionDate`를 함께 쓴다)과 취득가액 칸 하나(`:230-235`)다. `useEstimatedAcquisition`도 끌 수 없는 잔재가 된다.

| useEst | 래치 | 술어 | ⑧ | 단건 | 다건 |
|---|---|---|---|---|---|
| false | ON | true | 0건 | 154,704,000(본문 취득가 0 · `pre1990Land` 동봉) | **249,885,900** |
| false | OFF | false | 0건 | 216,414,000 | 216,414,000 |
| true(잔재) | ON | true | 0건 | 154,704,000 | 154,704,000 |
| true(잔재) | OFF | false | **0건** | **⑫ 400** 「환산취득가 사용 시 취득시 기준시가 필수」 | ⑫ 400 |

- 마지막 행: 래치가 「⑧ 통과 · ⑫ 400」 막다른 길을 가리고 있다. 신축 토지에서 술어를 false로 좁히면 이 400이 드러난다.
- 사용승인일을 비우면 ⑧이 토지 자산에도 「신축 주택의 사용승인일을 입력하세요」를 요구한다(`transfer-tax-validate-acquisition.ts:394`). 이 건과 무관한 관찰이다(§9).

### 1.5 결함이 아닌 위치 (회귀 대상)

| 경로 | 실측 | 근거 |
|---|---|---|
| 컴패니언(함께 양도 2번째) 매매 토지 · 래치 잔재 · **실가** 1억 | 래치 on/off 총 184,426,000 동일 | `lib/calc/transfer-tax-api-companion-payload-blocks.ts:108-110` — `pre1990Land`를 §163⑨ 원인(상속·증여)에서만 싣는다. **감정 컴패니언은 결함이다(아래 §1.6)** |
| 의제취득일 전 상속 토지(useEst=false) | L1a 116,430,780 · L1b 115,126,000 · L1d · L1h — 단건 on/off·다건 on 모두 같음. v1.1: 상속 1980 · 피상속인 취득 1970 · 취득가 1억이면 경비 없음·`directExpenses` 5백만·`capitalExpenditure` 5백만 모두 단건·다건 × 래치 on/off **116,430,780 ×4** | 래치와 무관하게 `pre1990Land`가 실린다(§2.4) |
| 의제취득일 후 상속 1987 | 115,126,000 ×3 | 래치 켬은 화면에서 도달 불가(§2.4) |
| 1985 전 증여 1980(신고 3천만) | 115,126,000 ×3 | 래치 켬은 화면에서 도달 불가(§2.4) |
| 부담부증여 토지 1985 actual / converted(useEst false·true) | 25,173,500 ×3 / 11,395,296 ×3 / 11,395,296 ×3 | L6a는 ⑧이 다른 사유로 막는다 |

### 1.6 컴패니언 감정가액 토지 — 래치가 세액을 바꾼다 (v1.1 실측)

시료: 주 자산 주택(2015 매매 · 실가 3억 · 양도 6억) + 컴패니언 매매 토지(1985-06-01 · 독립 나대지 · 감정 1억 · `directExpenses` 5백만 · 양도 9억 · 등급 218×3 · 1990 ㎡당 50만 · 100㎡) · 함께 양도 실가 거래 · 양도 2024-05-01.

| 취득시 기준시가 | 래치 | ⑧ | 컴패니언 본문 `acquisitionMethod` | 결정세액(합산) |
|---|---|---|---|---|
| 20,000,000 | ON | 0건 | 없음(실가 취급) | 300,060,000 |
| 20,000,000 | OFF | 0건 | "appraisal" | 301,353,600 |
| 빈칸 | ON | 0건 | 없음 | 300,060,000 |
| 빈칸 | OFF | **「자산 2: 취득 당시 기준시가를 입력하세요」** | "appraisal" | 301,530,000(강행) |

- 원인: `transfer-tax-api-companion-payload.ts:267` `!hasPre1990LandEstimation(asset)`. 래치가 켜져 있으면 감정 컴패니언이 감정으로 실리지 않아, 감정가액에 실제 경비(`directExpenses`)를 더하는 실가 계산이 된다.
- 법령 방향: 소득세법 §97②2호 — 취득가액이 §97①1호나목(감정가액 등)이면 필요경비는 「제1항제1호나목…의 금액에 자산별로 대통령령으로 정하는 금액을 더한 금액」이다(단서는 환산취득가액에만 해당). 그 「대통령령으로 정하는 금액」이 영 §163⑥(개산공제)이다. 그러므로 래치를 무시하고 감정 + 개산공제로 계산하는 쪽(OFF 행)이 이 조문과 맞는다.

### 1.7 부담부증여 토지 — 숨은 `useEstimatedAcquisition` 잔재 (v1.1 실측)

시료: 조사 B 토지 · 부담부증여 · 매매 1985-06-01 · 시가 평가 · 시가 5억 · 채무 2억 · 실지 1억(토지 칸 1억). 부담부증여 화면에는 자산 단위 산정 방식 라디오가 없다(`lib/calc/bg-asset-acq-mode-scope.ts:5-9` 주석). 그래서 매매 때 고른 `useEstimatedAcquisition`·감정·매매사례 플래그가 숨은 잔재로 남을 수 있다.

| 잔재 | 래치 ON | 래치 OFF |
|---|---|---|
| 없음 | 200 · 25,173,500 | 200 · 25,173,500 |
| useEst | 200 · 25,173,500 | ⑧ 「취득 당시 기준시가를 입력하세요」 + **⑫ 400** 「환산취득가 사용 시 취득시 기준시가 필수」 |
| useEst + 감정 | 200 · 25,173,500 | ⑧ 같음 + ⑫ 400 |
| useEst + 매매사례 | 200 · 25,173,500 | ⑧ 같음 + ⑫ 400 |

- 단건 ④는 부담부증여에서 감정·매매사례 플래그를 무시하고 `isEstimated`를 만든다(`transfer-tax-api-primary-context.ts:78` `bgHidesAcqMode` → `:84` `isEstimated`). ⑧도 같다(`transfer-tax-validate-acquisition.ts:426-429`).
- 술어 축을 원시 플래그(「감정·매매사례 플래그가 꺼져 있고 useEst true」)로 정의하면 「useEst + 감정/매매사례」 잔재에서 술어가 false가 되고 ④는 환산으로 보낸다 → 래치 OFF 열과 같은 400이 새로 생긴다. ④와 같은 leaf로 정의하면 이 행들은 술어 true로 남아 현행과 같다(§4 (a) 축 정의).
- 「useEst + 감정」 이중 잔재가 화면에서 생기는지는 V-10(확인 필요)이다.

## 2. 원인 (file:line — HEAD `b87f28333`에서 열어 확인)

### 2.1 쓰는 쪽 — 래치가 켜지고 꺼지지 않는다

- 자동 켜짐: `components/calc/transfer/CompanionAcqPurchaseBlock.tsx:207-220` `useEffect`. 조건은 `props.useEstimatedAcquisition && isLand && acqDatePre1990 && props.onPre1990Change && !props.pre1990Form?.pre1990Enabled`(`:209-213`)이고, `:215`에서 `{ pre1990Enabled: true }`를 쓴다. 의존성은 `[useEstimatedAcquisition, isLand, acqDatePre1990]` 세 개다. 주석 `:202-206`은 이 effect를 「useEffect → store 미러링 금지」의 의도적 예외로 둔다.
- 방식 전환 핸들러: 같은 파일 `:122-145` `handleAcqBasisChange`. `actual`·`appraisal`·`sales_case` 갈래는 `onUseEstimatedChange(false)`와 감정·매매사례 플래그만 바꾸고 `pre1990Enabled`는 건드리지 않는다.
  - 연결: `components/calc/transfer/CompanionAcquisitionCauseSection.tsx:256` `onUseEstimatedChange={(v) => onChange({ useEstimatedAcquisition: v })}`. 매매 토지에서 이 블록이 그려지는 조건은 `:237` `acquisitionCause === "purchase" || d2On || buildingCarryoverOn`이다.
- 래치를 `false`로 쓰는 경로(조사 A·B grep): `sec164LandLatchClearPatch`(`lib/calc/transfer-163-9-base-date.ts:238-240`) 하나와 기본값 2곳(`lib/stores/calc-wizard-store.ts:72` · `lib/stores/calc-wizard-asset-factory.ts:311`)뿐이다.
  - `sec164LandLatchClearPatch`는 `sec164LandFieldsAlwaysOpen`(`:226-231`)이 참일 때만 끈다. 그 맥락은 증여 토지 · 의제취득일 후 상속 토지 · 원조합원 토지다. **매매 토지는 해당하지 않는다.**
  - 호출처: `CompanionAcquisitionCauseSection.tsx:168`(취득원인 전환) · `CompanionAcqInheritanceBlock.tsx:88`(상속개시일 변경) · `lib/stores/calc-wizard-asset-migrate.ts:672`(복원).
  - 그래서 의제취득일 전 상속 → 매매, 매매 → 신축 전환은 래치를 지우지 않는다(§1.0 · §1.4.1).
- 저장된 잔재: legacy 이전 `lib/stores/calc-wizard-migration.ts:110-112`는 `legacy.pre1990Enabled`를 `useEstimatedAcquisition`(`:92`)과 따로 `assets[0]`에 복사한다. `migrateAsset`(`calc-wizard-asset-migrate.ts:672`)은 alwaysOpen 맥락의 래치만 끈다. 그래서 sessionStorage·이력에서 복원한 매매 토지 「실가 + 래치」 폼은 다시 계산해도 같은 결과가 나온다. 실제 이력에 이런 레코드가 몇 건인지는 조회하지 않았다(V-7).

### 2.2 화면 — 끌 칸이 숨는다

- `components/calc/transfer/acq-std-price-branch.ts:37` `if (!(a.useEstimatedAcquisition || a.isSplit)) return "hidden"`. 토지는 `isSplit`이 아니다(조사 A: `CompanionAcqPurchaseBlock.tsx:250-252` `isSplitable`이 housing·building뿐).
- `components/calc/transfer/CompanionAcqStdPriceSection.tsx:130` `branch !== "hidden"` 래퍼 안에 1990 카드(`:305` `showPre1990` → `Pre1990LandValuationInput`)가 있다.
- 양도시 기준시가 칸은 같은 파일 `:319` `props.useEstimatedAcquisition &&`로 숨는다(`:317-318`은 주석).
- 사용자가 직접 래치를 끄는 토글은 `components/calc/inputs/Pre1990LandValuationInput.tsx:350`(조사 A 확인). 실가 모드에서는 이 토글이 렌더되지 않는다.

### 2.3 읽는 쪽 — 술어가 방식을 보지 않는다

- 술어 `lib/calc/transfer-pre1990-land-gate.ts:57-70`: `pre1990Enabled`(`:58`) · `assetKind === "land"`(`:59`) · 기준일 < 1990-08-30(`:62`) · 1985년 이후 증여 제외(`:65`)만 본다. `useEstimatedAcquisition`·`isAppraisalAcquisition`·`isSalesCaseAcquisition`은 보지 않는다.
- 소비처(정의 제외 12곳 · `grep -rn "hasPre1990LandEstimation(" lib components app`):

| 지점 | 위치 |
|---|---|
| ④ 단건 | `lib/calc/transfer-tax-api-primary-context.ts:93` |
| ④ 단건 양도시 기준시가 | `lib/calc/engine-std-price-at-transfer.ts:92`(컴패니언 판정) |
| ④ 다건 | `lib/calc/multi-transfer-property-payload.ts:122` |
| ④ 컴패니언 | `lib/calc/transfer-tax-api-companion-payload.ts:267` |
| ⑧ | `lib/calc/transfer-tax-validate-acquisition.ts:431` · `lib/calc/transfer-tax-validate-sec164.ts:57` · `lib/calc/transfer-tax-validate-clause-a.ts:340` · `lib/calc/transfer-lump-sum-base-gate.ts:74` |
| ⑥ | `lib/stores/transfer-per-asset-summary-helpers.ts:89` |
| 그 밖 | `lib/calc/housing-excess-split.ts:95`(주택 전용 — 토지 술어라 항상 false) · `lib/calc/reverse-appurtenant-swap.ts:44` · `lib/calc/carryover-gift-assumed-debt.ts:68` |
| 간접(grep 외 · 위 12곳에 넣지 않음) | `lib/calc/engine-std-price-at-transfer.ts:49` — `primaryAcquisitionModeFlags`(`transfer-tax-api-primary-context.ts:43`, 술어 호출 `:93`)의 `hasPre1990`을 받아 칸 값을 그대로 싣는다 |

- 다건 ④ 주석 `multi-transfer-property-payload.ts:118`의 「pre1990은 useEstimatedAcquisition=true를 선행 조건으로 하므로」는 현행 술어와 어긋난다.

### 2.4 정당 사용처 — 화면에서 토글이 모드 신호인 경로 (v1.1 정정)

- 의제취득일 전 상속 토지: 상속으로 바꿀 때 `giftEstimationClearPatch`(`lib/calc/transfer-tax-split-acq-mode.ts:147-149`)가 `useEstimatedAcquisition`을 false로 만든다. 1990 카드는 `components/calc/transfer/inheritance/PreDeemedInputs.tsx`에서 `alwaysOpen={sec164LandFieldsAlwaysOpen(asset)}`(false)인 토글로 그려진다. 화면과 anchor 라벨에서는 이 토글이 환산 모드 신호다.
  - anchor `__tests__/calc/sec164-land-fields-always-open-b3.anchor.test.ts:79-81` 「의제취득일 前 상속의 켜짐은 사용자의 환산 선택이다」.
  - `e2e/transfer-dead-end-defects.spec.ts:781` 「의제취득일 前 안에서 날짜만 바꾸면 켜짐이 유지된다 (토글이 환산 모드를 정한다)」.
- **그러나 세액 차원에서는 래치가 등급 환산을 정하지 않는다.** 1990.8.30. 전 상속이면 단건 ④가 `pre1990Land`를 래치와 무관한 `hasPre1990ForSec164`로 싣는다(`transfer-tax-api.ts:744` `(hasPre1990 || hasPre1990ForSec164) && …` · `transfer-tax-api-primary-context.ts:108`). 다건도 같다(`multi-transfer-property-payload.ts:502`). 엔진 결과에도 `pre1990LandValuationDetail`이 남는다.
  - v1.1 probe(조사 B 토지 + 상속개시 1980-01-01 · 피상속인 취득 1970-01-01 · 취득가 1억 · useEst false): 래치 켬/끔 × 단건/다건이 **116,430,780 ×4**다. 경비 없음·`directExpenses` 5백만·`capitalExpenditure` 5백만 세 경우 모두 같다.
  - 래치가 바꾸는 것은 단건 본문의 `acquisitionPrice`(0 ↔ 1억) · `expenses`(0 ↔ `directExpenses` 값) · `standardPriceAtTransfer`(8천만 ↔ 없음)뿐이다. 엔진 STEP 0.4(`transfer-tax-precalc.ts:118-129`)가 앞의 둘을 덮는다.
  - **예외 — 이전 입력 형식 `directExpenses`에 상증법 평가액이 있는 시료.** v1.1에서 재현했다(조사 B 토지 + 상속개시 1980-03-01 · 피상속인 취득 1970-01-01 · useEst false · `directExpenses` 5백만).
    - L1g(평가액 3천만): 래치 켬 단건 115,126,000 / 다건 113,586,000 · 래치 끔 단건 113,586,000 / 다건 113,586,000.
    - L1i(평가액 4억): 래치 켬 단건 11,484,000 / 다건 10,560,000 · 래치 끔 10,560,000 ×2.
    - 같은 시료를 현행 칸 `capitalExpenditure` 5백만으로 넣으면 래치와 무관하게 113,586,000 / 10,560,000이다.
    - 즉 래치가 바꾸는 세액은 「단건이 `directExpenses`를 0으로 보내는가」 하나다. 래치를 끄면 단건이 다건과 같아진다. 어느 쪽이 법령상 맞는지는 Q-5다.
  - ⑧: 위 시료에서 래치 켬/끔 모두 0건이었다. 다른 시료(1990 칸 일부 빈칸 등)에서 ⑧ 차이가 있는지는 재지 않았다(확인 필요).
- **1985 전 증여 토지 · 의제취득일 후 상속 토지는 「래치 켬」 상태가 화면에서 도달 불가다.** 두 맥락은 `sec164LandFieldsAlwaysOpen`이 true다(`transfer-163-9-base-date.ts:226-231` — 토지 + gift면 무조건 true, 상속은 의제취득일 후면 true). 그래서 토글이 화면에 없고, 래치는 원인 전환(`CompanionAcquisitionCauseSection.tsx:168`)·상속개시일 변경(`CompanionAcqInheritanceBlock.tsx:88`)·복원(`calc-wizard-asset-migrate.ts:672`)에서 꺼진다.
  - v1.1 probe: 증여 1980 + 래치 → alwaysOpen true · 원시 술어 true · `migrateAsset` 뒤 래치 false. 대조로 의제 전 상속 1980 → alwaysOpen false · 복원 뒤에도 래치 true.
  - 이 맥락의 「래치 켬」 anchor는 「도달 불가 상태의 방어 동작」으로만 의미가 있다(§6.1).
- 그러므로 (c)「`useEstimatedAcquisition`이 꺼지면 무조건 false」로 술어를 좁혀도 의제 전 상속의 등급 환산 자체는 꺼지지 않는다. v1.0의 「이 경로가 깨진다」는 틀렸다. (c)가 실제로 바꾸는 것은 두 가지다. ① `directExpenses` 시료의 단건 세액(L1g 115,126,000 → 113,586,000 · L1i 11,484,000 → 10,560,000 — Q-5 판단을 앞당긴다). ② 화면에 보이는 토글이 ④에 아무 효과가 없게 된다(⑤ 토글 ↔ ④ 의미 어긋남).

### 2.5 단건 ④ — 래치가 사용자의 방식을 덮는다 (`lib/calc/transfer-tax-api.ts`)

| 키 | 줄 | 값(hasPre1990일 때) |
|---|---|---|
| `acquisitionPrice` | `:357` | 0 |
| `expenses` | `:378` | 0 |
| `useEstimatedAcquisition` | `:413` | false |
| `standardPriceAtAcquisition` | `:422` | undefined |
| `acquisitionMethod` | `:454` | "actual"(매매사례·감정 판정보다 앞) |
| `pre1990Land` | `:744` | `(hasPre1990 \|\| hasPre1990ForSec164) && …` 동봉 |
| `standardPriceAtTransfer` | `engine-std-price-at-transfer.ts:49` | 숨은 칸 값 그대로 |

### 2.6 다건 ④ — 등급은 싣고 분모는 싣지 않는다 (`lib/calc/multi-transfer-property-payload.ts`)

| 키 | 줄 | 갈래 |
|---|---|---|
| `acquisitionPrice` | `:281` | `isEstimated \|\| isAppraisal \|\| isSalesCase`만 0 → **실가 값** |
| `expenses` | `:295` | 같은 갈래 → **`directExpenses` 값** |
| `useEstimatedAcquisition` | `:313` | `hasPre1990`이면 false(커밋 `d40e7377a`) |
| `standardPriceAtAcquisition` | `:324` | `hasPre1990 \|\| usesPhd`면 undefined(커밋 `d40e7377a`) |
| `standardPriceAtTransfer` | `:335-337` | 이월과세 일반 환산 아니면 `isEstimated`일 때만 → **없음** |
| `acquisitionMethod` | `:352` | `hasPre1990` 갈래 없음 → actual/appraisal/salesCase |
| `pre1990Land` | `:502` | `hasPre1990 \|\| hasPre1990ForSec164`면 동봉 |

### 2.7 엔진 — 무조건 환산으로 덮는다

- `lib/tax-engine/transfer-tax-precalc.ts:118-129`: `rawInput.pre1990Land`가 있으면 `acquisitionPrice: 0` · `useEstimatedAcquisition: true` · `standardPriceAtAcquisition`(등급 환산값) · `acquisitionMethod: "estimated"`로 덮는다. `standardPriceAtTransfer`는 `rawInput` 값을 그대로 쓴다(주석 `:124-126`).
- 다건처럼 `standardPriceAtTransfer`가 없으면 오류 없이 취득가액 0으로 계산된다(다건 (i) 양도차익 499,876,925 · route 200). 엔진 안에서 0이 되는 분기 위치는 열어 보지 않았다(V-4).

### 2.8 결과 화면 ⑦

- `components/calc/results/TransferTaxResultView.tsx:582-583`: `result.pre1990LandValuationDetail`이 있으면 「1990.8.30. 이전 취득 토지 기준시가 환산」 카드를 그린다. 그래서 실가 모드인데 이 카드가 뜬다(Playwright 실측). 이력 화면 렌더는 재지 않았다(V-8).

## 3. 법령 근거 (조사 C가 KoreanLaw MCP로 조회한 본문 · verbatim)

- **소득세법 §97①1호**(시행 2026-07-01본): 「1. 취득가액(…). 다만, 가목의 실지거래가액을 확인할 수 없는 경우에 한정하여 나목의 금액을 적용한다. 가. 제94조제1항 각 호의 자산 취득에 든 실지거래가액 나. 대통령령으로 정하는 매매사례가액, 감정가액 또는 환산취득가액을 순차적으로 적용한 금액」
- **소득세법 시행령 §163⑫**: 「법 제97조제1항제1호나목에서 "대통령령으로 정하는 매매사례가액, 감정가액 또는 환산취득가액"이란 제176조의2제2항부터 제4항까지의 규정에 따른 가액을 말한다.」
- **소득세법 §114⑦**: 「…대통령령으로 정하는 사유로 장부나 그 밖의 증명서류에 의하여 해당 자산의 양도 당시 또는 취득 당시의 실지거래가액을 인정 또는 확인할 수 없는 경우에는 대통령령으로 정하는 바에 따라 양도가액 또는 취득가액을 매매사례가액, 감정가액, 환산취득가액 또는 기준시가 등에 따라 추계조사하여 결정 또는 경정할 수 있다.」
- **소득세법 시행령 §176의2①**(시행 2026-12-03본): 「1. 양도 또는 취득당시의 실지거래가액의 확인을 위하여 필요한 장부ㆍ매매계약서ㆍ영수증 기타 증빙서류가 없거나 그 중요한 부분이 미비된 경우 2. 장부ㆍ매매계약서ㆍ영수증 기타 증빙서류의 내용이 매매사례가액, …감정가액 등에 비추어 거짓임이 명백한 경우」. ③은 매매사례 → 감정 → 환산(②) → 기준시가를 순서대로 적용한다.
- **소득세법 시행령 §164④**: 「「부동산 가격공시에 관한 법률」에 따라 1990년 8월 30일 개별공시지가가 고시되기 전에 취득한 토지의 취득당시의 기준시가는 다음 산식에 의하여 계산한 가액으로 한다.」 이 조항은 「취득당시의 기준시가」를 정할 뿐이다. 그 값이 취득가액이 되는 경로는 환산(나목)이다.

정리:
- 실가(가목)가 확인되면 §164④ 기준시가로 만든 환산취득가액(나목)은 취득가액이 될 수 없다. 사용자가 「실거래가」를 고른 상태를 등급 환산으로 덮는 현행 단건 동작은 법 §97①1호 단서와 맞지 않는다.
- 감정가액·매매사례가액도 나목 안에서 환산보다 앞 순서다(§176의2③). 사용자가 고른 감정·매매사례를 환산으로 덮는 것도 같은 문제다.
- 실가 모드에서도 §164④ 값이 법령상 쓰이는 경우(조사 C):
  1. 영 §163⑨1호 「1990년 8월 30일 개별공시지가가 고시되기 전에 상속 또는 증여받은 토지의 경우에는 …평가한 가액과 제164조제4항의 규정에 의한 가액중 많은 금액」. 저장소는 이 경로를 래치와 무관한 `hasPre1990ForSec164`로 처리한다(`lib/calc/transfer-tax-api-primary-context.ts:108` 「`pre1990Enabled` 래치를 조건에 넣지 않는다」).
  2. 영 §163⑥1호 개산공제 base 「토지　취득당시의 법 제99조제1항제1호 가목의 규정에 의한 개별공시지가×3／100」(2026-12-03 시행본). 법 §97②2호(실가가 아닌 경우)에만 적용되므로 감정·매매사례에는 필요하고 실가에는 필요 없다.
     - **1990.8.30. 전 취득 토지에서 이 base에 §164④ 값을 쓰는 것은 해석이다(확인 필요).** §163⑥1호의 문언은 「개별공시지가」다. 개별공시지가가 없던 때의 취득 당시 기준시가는 위임 체인 법 §99③2호(「…개별공시지가…가 공시 또는 고시되기 전에 취득한 토지 및 주택의 취득 당시의 기준시가」 산정에 필요한 사항을 대통령령에 위임 · 2026-07-01 시행본) → 영 §164④(「…1990년 8월 30일 개별공시지가가 고시되기 전에 취득한 토지의 취득당시의 기준시가는 다음 산식에 의하여 계산한 가액으로 한다」)가 정한다. 이 §164④ 값이 §163⑥1호의 「개별공시지가」 자리에 들어간다는 해석례·집행기준은 확보하지 않았다.
- 법 §100②(토지·건물 일괄취득 실가 안분)는 토지·건물을 함께 취득한 경우만이다. 술어는 `assetKind === "land"`(`:59`) 단독 토지만 보므로 관계없다.
- 감면 산식(조특령 §66 등)에서 1990 전 토지 §164④ 값이 실가 모드에도 필요한지는 조회하지 않았다(V-1).

## 4. 수정 방향 — 후보와 추천

| 후보 | 내용 | 저장된 잔재 | 의제 전 상속(토글이 화면 모드 신호) | 단건·다건 정합 |
|---|---|---|---|---|
| **(a) 추천 — 읽는 쪽 술어** | `hasPre1990LandEstimation`에 방식 축을 넣는다: **`acquisitionCause === "purchase"`이면 ④와 같은 leaf의 `isEstimated`(아래 「술어에 쓸 축」)일 때만 성립** | 코드 경로만으로 무해해진다(sessionStorage·IndexedDB 이력·다건 저장 폼·§104⑤ 크로스 재계산) | 건드리지 않는다(매매로 한정) | 12개 소비처 + 간접 1곳이 함께 바뀐다 |
| (b) 쓰는 쪽 | `handleAcqBasisChange` 실가·감정·매매사례 갈래에서 `pre1990Enabled: false` + `migrateAsset`에 정리 patch | 화면 전환은 고치지만, 복원 patch가 없으면 저장 잔재는 남는다. 복원 patch를 넣으면 anchor `sec164-land-fields-always-open-b3.anchor.test.ts:87-89` 「매매 토지의 켜짐은 그대로」와 충돌한다 | 토지·매매로 한정해야 한다. 비토지 브리지(`transfer-pre1990-commercial-bridge.ts:57` · `transfer-pre1990-phd-bridge.ts:80` · `transfer-pre1990-gb-bridge.ts:71`, 조사 B 인용)도 래치를 읽는다 | 화면·이전·⑧ 세 곳이 같은 판단을 따로 갖는다(dual-truth). **의제 전 상속 → 매매 전환 경로(§1.0-2)는 방식 버튼을 누르지 않으므로 막지 못한다** |
| (c) ⑧ 차단 | 「래치 + 비환산」이면 ⑧이 막는다 | 저장 이력이 일괄 차단된다 | 범위를 좁히지 않으면 부담부증여 converted(L6b, 세액 동일)까지 막는다 | 막다른 길에 가깝다 — 토글이 실가 모드에서 숨어서 「환산 → 토글 끄기 → 실가」를 거쳐야 풀린다 |

(a) 추천 근거:
- 실측: 매매 행 모두 「래치 지운」 열과 같아진다 — (i) 92,598,000 · (ii) 35,953,500(경비 없음) / (ii-d) 35,279,750(`directExpenses` 5백만) · L4 94,061,000 · PD1 93,808,657 · L5a·L5b 93,709,880(취득시 기준시가 4천만)(조사 B의 b2 시뮬레이션. 매매 한정과 b2(비-§163⑨ 원인)는 매매 행에서 같다).
- (iii)은 ⑧ `transfer-tax-validate-acquisition.ts:610` `!isEstimated && !hasPre1990` 갈래가 살아나 「취득가액을 입력하세요」로 막는다. 이 칸은 실가 모드에서 화면에 있다.
- 의제 전 상속 → 매매 전환 잔재(§1.0-2)도 매매가 되는 순간 술어가 방식을 보므로 함께 덮는다.
- 선례: PHD 비환산 잔재를 술어 `phdFlagEffective`에 방식 축을 넣어 풀었다(`phd-appraisal-dead-end.plan.md:500` Q-2·Q-8). pre1990 게이트의 이전 수정 3건(PR#731 1985 이후 증여 · A09 기간 요건 · 단일 술어화 — `transfer-pre1990-land-gate.ts:2-4`(A09 · 단일 술어)·`:51-52`(PR#731)·`transfer-tax-api-primary-context.ts:86-92`)도 모두 이 술어 안에서 처리했다.
- 자동 켜짐 effect(`CompanionAcqPurchaseBlock.tsx:207-220`)는 그대로 둔다. 환산으로 돌아오면 래치가 이미 켜져 있어 다시 환산된다. 쓰는 쪽으로 지우면 effect가 다시 켜서 PHD Q-8의 「자동 ON 핑퐁」 기각 사유가 그대로 생긴다.
- 술어에 쓸 축(v1.1 정정): **④가 쓰는 유효 플래그와 같은 leaf**여야 한다. 원시 플래그(「감정·매매사례 플래그가 꺼져 있고 `useEstimatedAcquisition === true`」)로 정의하면 안 된다.
  - 단건 ④의 `isEstimated`(`transfer-tax-api-primary-context.ts:84`)는 부담부증여에서 감정·매매사례 플래그를 무시하고(`:78` `bgHidesAcqMode`), D2 혼합(`d2Mix`)·승계 APT 실가 전용·부담부증여 승계 입주권도 걸러 만든다. ⑧(`transfer-tax-validate-acquisition.ts:426-429`)도 부담부증여 갈래는 같다.
  - 원시 플래그로 정의하면 부담부증여 「useEst + 감정/매매사례」 이중 잔재에서 술어는 false, ④는 환산 → ⑧ 「취득 당시 기준시가」 + ⑫ 400이 새로 생긴다(§1.7 실측). 유효 플래그로 정의하면 그 행들은 현행과 같다(200 · 25,173,500).
  - 구현 주의: 술어가 `primaryAcquisitionModeFlags`(`transfer-tax-api-primary-context.ts:43`)를 직접 부르면 그 함수가 `:93`에서 술어를 다시 부른다(순환). `isEstimated` leaf만 공용 helper로 뽑아 ④·⑧·술어가 함께 쓴다. 토지 자산에서 `d2Mix` 등 나머지 필터가 실제로 갈리는지는 확인 필요.
  - ⑤ 카드 노출(`components/calc/transfer/acq-std-price-branch.ts:37` `useEstimatedAcquisition || isSplit`)은 원시 플래그다. 3중 패턴을 맞추려면 같은 leaf를 쓸지 판단이 필요하다(부담부증여 화면에서 이 branch가 쓰이는지 확인 필요 · V-16).

(a)로 바뀌는 다른 판정(잔재 해소 방향):
- `transfer-lump-sum-base-gate.ts:74`: 감정·매매사례 + 래치 잔재면 취득시 기준시가(개산공제 base)를 새로 요구한다. 그 칸은 감정 모드 화면에 있다(`CompanionAcqAmountSection.tsx:215-221` `data-field="standardPriceAtAcq"`). 단건 실측은 §1.4 감정 빈칸 행(⑧ 「취득 당시 기준시가를 입력하세요」).
- `transfer-tax-api-companion-payload.ts:267`: **감정 컴패니언의 세액이 바뀌고 ⑧ 요구가 새로 생긴다**(§1.6 실측 — 300,060,000 → 301,353,600 · 기준시가 빈칸이면 ⑧ 「자산 2: 취득 당시 기준시가를 입력하세요」). 방향은 §97②2호와 맞다(§1.6).
- `reverse-appurtenant-swap.ts:44` · `carryover-gift-assumed-debt.ts:68` — 세액 probe 안 함(V-3).

다건 ④ 정렬(Q-3): (a) 뒤에도 `hasPre1990`이 참인 경로는 「매매 + 환산 + 래치」와 의제 전 상속(그리고 화면에서 도달 불가인 1985 전 증여 · 의제 후 상속 래치), (a)가 손대지 않는 신축·이월과세 래치 잔재(Q-2)다.
- 매매 + 환산 + 래치: 다건 `isEstimated`가 참이라 `acquisitionPrice`·`expenses` 0 · `standardPriceAtTransfer` 전송은 이미 맞다. `acquisitionMethod`만 "estimated"(다건) vs "actual"(단건)이다. 엔진 STEP 0.4가 덮으므로 세액은 같다(조사 B (v) 116,430,780 ×2 · 조사 A C 114,457,413 ×2).
- 의제 전 상속(useEst=false): 다건은 실가·`directExpenses`를 싣고 `standardPriceAtTransfer`는 싣지 않는다. 측정 세액은 L1a·L1b·L1d·L1h·상속 1980(116,430,780)에서 단건과 같고, **L1g·L1i(`directExpenses` 이전 입력 형식)에서만 다르다**(v1.1 재현 §2.4 · F2 · Q-5). 다건이 분모 없이 같은 세액을 내는 경로는 확인하지 않았다(V-5).
- 단건 본문의 `acquisitionPrice`(0 ↔ 1억)는 의제 전 상속에서 세액에 닿지 않는다(§2.4 — 래치 켬/끔 116,430,780 같음). 그래서 Q-3 3키 정렬은 측정 시료에서 세액 중립이고, 세액 행으로는 잡히지 않는다. 본문 anchor로 고정한다(§6.2).
- 그래서 다건 4키(`acquisitionPrice`·`expenses`·`acquisitionMethod`·`standardPriceAtTransfer`)를 단건과 같은 `hasPre1990` 갈래로 맞추는 일은 **(a) 결정 뒤에** 해야 한다. 먼저 하면 「실가를 버리는 단건」에 다건을 맞추게 된다.

## 5. 14지점 영향표 ((a) + Q-3 (a) 기준)

| # | 지점 | 영향 | 위치 |
|---|---|---|---|
| ①② | 폼 타입·initial | 없음 | — |
| ③ | normalize | (a)는 없음 · (b)를 고르면 `calc-wizard-asset-migrate.ts:672` 부근 patch 추가 | — |
| ④ | API 변환 단건 | 술어 경유로 자동 — 매매 비환산이면 `pre1990Land` 미동봉 · 실가·경비·방식 유지 | `transfer-tax-api-primary-context.ts:93` → `transfer-tax-api.ts:357·378·413·422·454·744` · `engine-std-price-at-transfer.ts:49` |
| ④ | API 변환 다건 | 술어 자동 + Q-3 4키 정렬 | `multi-transfer-property-payload.ts:281·295·335-337·352` |
| ④ | 컴패니언 | 술어 자동. **실가 컴패니언은 세액 변화 없음(§1.5 · 184,426,000)**. **감정·매매사례 컴패니언은 세액이 바뀌고 ⑧ 개산공제 base 요구가 새로 생긴다**(§1.6 — 감정 300,060,000 → 301,353,600 · 기준시가 빈칸이면 ⑧ 「자산 2: 취득 당시 기준시가를 입력하세요」). 매매사례 컴패니언은 재지 않았다(V-3) | `transfer-tax-api-companion-payload.ts:267` · `engine-std-price-at-transfer.ts:92` |
| ⑤ | UI 위젯 | (a)는 없음(Q-6 안내를 고르면 `<ToneCard>` 1줄) · (b)를 고르면 `CompanionAcqPurchaseBlock.tsx:122-145` | — |
| ⑥ | 사이드바 | 술어 자동 — 계산 전 행(1억·5백만)과 엔진 결과가 일치하게 된다 | `transfer-per-asset-summary-helpers.ts:89` |
| ⑦ | 결과 카드 | 코드 변경 없음 — 엔진이 `pre1990LandValuationDetail`을 내지 않아 1990 카드가 사라진다 | `TransferTaxResultView.tsx:582-583` |
| ⑧ | validation | 술어 자동 — `:544` 블록(숨은 칸 요구)이 꺼지고 `:610`이 살아난다(실가면 취득가액, 감정이면 감정가액 + `lumpSumBaseRequired`면 취득시 기준시가). `:574`(`isEstimated && !hasPre1990 && !usesPhd`)는 변화 없다 — 비환산이면 `isEstimated`가 원래 false이고, 환산이면 (a) 뒤에도 `hasPre1990`이 true다 · `validate-sec164.ts:57`(매매는 `sec164LandStatus`가 null — V-14) · `validate-clause-a.ts:340` · `transfer-lump-sum-base-gate.ts:74` | `transfer-tax-validate-acquisition.ts:431` |
| ⑨⑩⑪ | Zod enum·컴패니언·fallback | 없음 | — |
| ⑫ | Zod 입력 객체 | 없음(Q-4 (b)를 고르면 refine 추가) | — |
| ⑬ | body spread | 없음(같은 키) | — |
| ⑭ | Route 매핑 | 없음 | — |
| 엔진 | STEP 0.4 | 없음(Q-4 (c)를 고르면 가드) | `transfer-tax-precalc.ts:118-129` |

## 6. 검증 계획

### 6.1 수정 전 실패를 먼저 확인하는 anchor (Pre-Do)

1. 술어 단위 anchor (`__tests__/calc/` 신규):
   - 매매 토지 · 1985-06-01 · 래치 · `useEstimatedAcquisition` false → `false` 기대(현행 `true` → 빨강)
   - 같은 시료 · 감정 플래그 · 매매사례 플래그 → `false`
   - 같은 시료 · 환산 → `true`(긍정 짝)
   - 의제취득일 전 상속 1980 · 래치 · useEst false → `true`(경계 — 토글이 화면 모드 신호)
   - 의제취득일 전 매수(칸 1985-01-01) · 환산 · 래치 → `true`(경계 — 아래 4의 이력 시료 `jangseung-24-topyeong-216-land.json`과 같은 꼴)
   - 부담부증여 · 매매 토지 1985 · 래치 · useEst 잔재 ± 감정 잔재 ± 매매사례 잔재 → `true`(④ 유효 플래그 leaf — §1.7)
   - **도달 불가 상태의 방어 동작**(라벨 명시): 1985 전 증여 1980 · 래치 → `true`. 화면에서는 alwaysOpen 맥락이라 래치가 꺼진다(§2.4).
2. route 세액 anchor(입력을 행마다 명시 · 수정 전에 돌려 빨강을 확인한다):
   - 조사 B (i) 실가 1억 · `directExpenses` 5백만: 단건 116,430,780 → **92,598,000** · 다건 124,328,092 → **92,598,000**.
   - (ii) 지분 1/2 · 실가 1억 · 경비 없음: 단건 46,401,770 / 다건 50,152,994 → **35,953,500** ×2. (ii-d) 같은 시료 + `directExpenses` 5백만 → **35,279,750** ×2.
   - L5a 감정 1억 / L5b 매매사례 1억 · 취득시 기준시가 40,000,000 → 93,709,880(v1.1에서 다시 돌리지 않음 — anchor 작성 때 실측 확인).
   - 조사 C 감정 1억: 취득시 기준시가 50,000,000(환산 카드 자동값이 남은 경우를 본뜸) → 총 217,545,900 · ⑧ 0건 / 빈칸 → ⑧ 「취득 당시 기준시가를 입력하세요」(강행 218,031,000). 두 행으로 나눈다.
   - PD1 → 93,808,657.
   - 컴패니언 감정(§1.6 시료): 기준시가 20,000,000 → 결정세액 300,060,000 → **301,353,600** · 컴패니언 본문 `acquisitionMethod` "appraisal". 빈칸 → ⑧ 「자산 2: 취득 당시 기준시가를 입력하세요」.
3. ⑧ anchor: (iii) 래치 + 취득가 비움 → 현행 null → 수정 후 「취득가액을 입력하세요」. (i') 숨은 칸 요구 문구가 사라지는지.
4. 회귀 고정(초록 유지):
   - 조사 B 의제 전 상속 L1a 116,430,780 · L1b 115,126,000 · 상속 1980 래치 켬 단건·다건 116,430,780 · L6b 11,395,296 · 컴패니언 실가 184,426,000 · (v) 환산 + 래치 116,430,780.
   - 도달 불가 상태의 방어 동작(라벨 명시): L2 115,126,000 · L3 115,126,000.
   - 부담부증여 §1.7 래치 켬 4행 200 · 25,173,500.
   - **실제 문제 풀이 이력 재계산**(메인 트리 `data/history-inbox/done/` 62건 가운데 래치가 켜진 매매 토지 4건 — 모두 환산(useEst true)이라 (a) 뒤에도 결과가 같아야 한다): `jangseung-24-topyeong-216-land.json`(1985-01-01) · `farmland-hogeun-628-2-grade130.json`(1988-12-03) · `unlisted-case-k-daehanminguk.json`(1985-01-01) · `jangseung-topyeong-multi-aggregate.json`(다건). 수정 전 값을 먼저 재서 기대값으로 고정한다.

### 6.2 뮤테이션

- 술어에 넣은 방식 축을 지우면 6.1-1·6.1-2가 빨강이 되는지.
- 축을 원인 무관으로 넓히면(`purchase` 한정 제거) 의제 전 상속 술어 경계 행(6.1-1)이 빨강이 되는지. 세액 행은 잡지 못한다(§2.4 — 래치 켬/끔 116,430,780 같음). `directExpenses` 시료 L1g 단건(115,126,000 → 113,586,000)은 잡는다.
- 축을 ④ 유효 플래그가 아닌 원시 플래그로 바꾸면 부담부증여 「useEst + 감정 잔재 · 래치」 행(6.1-1 · 6.1-4)이 빨강(⑫ 400)이 되는지.
- 컴패니언 `transfer-tax-api-companion-payload.ts:267`의 술어 호출을 원래 래치만 보는 식으로 되돌리면 컴패니언 감정 행(6.1-2 · 301,353,600)이 빨강이 되는지.
- Q-3: 정렬 뒤 다건 `standardPriceAtTransfer`의 `hasPre1990` 갈래를 지우면 **다건 본문 anchor**(의제 전 상속 1980 · 래치 · useEst false → 다건 본문 `standardPriceAtTransfer` 80,000,000 · `acquisitionPrice` 0 · `acquisitionMethod` "actual")가 빨강이 된다. 세액 행은 이 뮤테이션을 잡지 못한다(측정 시료에서 세액 중립 · V-5).

### 6.3 기존 테스트 갱신

- `__tests__/api/transfer.route.engine-std-price-at-transfer.anchor.test.ts:206` 행 「주 자산 1990 전 토지 환산 — 실가 플래그여도 양도시 칸을 싣는다」는 결함 동작을 기대값으로 고정한다(매매 토지 1985-06-01 · `pre1990Enabled: true` · 헬퍼 기본 `useEstimatedAcquisition: false`(`:60`)). 시료를 `useEstimatedAcquisition: true`로 바꾸고 라벨 의도(⑧↔④ 같은 leaf)는 유지한다. **같은 행을 실가 시료로 남겨 `undefined` 기대로 바꾼 짝 행을 추가**한다.
- `sec164-land-fields-always-open-b3.anchor.test.ts:87-89` 「매매 토지의 켜짐은 그대로」는 (a)에서 바뀌지 않는다(저장값은 지우지 않는다 — 읽는 쪽 파생).
- 파일 단위 grep 집계는 쓰지 않는다(v1.1 정정). `pre1990Enabled: true`가 있는 파일 59개 중 `useEstimatedAcquisition: true`가 없는 파일은 32개다. 그러나 이 방법은 두 키가 한 파일에 섞인 테스트를 놓친다. 위 `:206` 행이 들어 있는 파일도 `:95`·`:131`·`:187`에 useEst true가 있어 집계에서 빠진다. 반대로 32개 중 26개는 상속·증여·이월과세·부담부증여 원인 문자열이 있는 파일이다. 나머지 6개는 `phd-pre1990-land-grade.anchor.test.ts`·`transfer-pre1990-phd-bridge.test.ts`·`transfer-step-migration.test.ts`·컴포넌트 테스트 3개다.
- **V-2는 실측으로 닫는다**: (a) 패치를 임시로 넣고 `npm run test:transfer`와 술어 소비처를 import하는 테스트를 돌려 빨간 테스트를 전수 나열한다. 아래 표에 행마다 「결함 고정이었는지 / 정당 동작인지」를 판정해 적는다.

| 테스트 파일:행 | 시료(원인·방식·래치) | 수정 전 기대 | 수정 후 | 판정(결함 고정 / 정당) |
|---|---|---|---|---|
| (Do 직전 실측으로 채운다) | | | | |

### 6.4 E2E (Playwright)

- §1.1 재현 시나리오: 환산 → 실가 전환 → 계산 → 요청 본문 `acquisitionPrice` 100,000,000 · `pre1990Land` 없음 · 결과 화면에 1990 카드 없음 · 총 납부세액이 래치 없는 실가 계산과 같음.
- 실가 → 환산 복귀: 래치가 켜진 채 등급 칸이 다시 보이고 등급 환산으로 계산되는지(자동 켜짐 effect와 핑퐁 없음).
- 환산 → 감정 → 계산: 환산 카드가 자동으로 채운 취득시 기준시가가 감정 모드 칸에 남아 있는지, 그 값으로 개산공제가 계산되는지(요청 본문 `acquisitionMethod` "appraisal" · `standardPriceAtAcquisition` 값 · `pre1990Land` 없음).
- 의제취득일 전 상속(1990 토글 켬) → 취득원인 매매 → 실가 입력 → 계산: 요청 본문 `pre1990Land` 없음 · `acquisitionPrice` 입력값(§1.0-2 — 브라우저 미실측 경로를 여기서 확인).
- 의제취득일 전 상속 토글 경로(`e2e/transfer-dead-end-defects.spec.ts:781` 기존 spec) 초록 유지.

### 6.5 회귀 범위

- `npm run test:transfer` · 술어 소비처를 import하는 테스트(pre-push 자동 범위) · `npx tsc --noEmit`.
- 다건: `__tests__/lib/calc/multi-transfer-pre1990-support.test.ts`(multi-carryover-estimated 계획서 `:265`가 인용) 초록 유지.

## 7. 사용자 결정

| Q | 질문 | 선택지 | 추천 | 근거·수치 |
|---|---|---|---|---|
| **Q-1** | **실가로 바꿀 때 래치를 지울지 · ⑧로 막을지 · 술어를 좁힐지** | **(a) 술어를 좁힌다**(읽는 쪽 · 저장값은 두고 방식이 환산일 때만 성립) / (b) 실가·감정·매매사례 전환 때 래치를 지운다(쓰는 쪽 + `migrateAsset` patch) / (c) ⑧로 「래치 + 비환산」을 막는다 | **(a)** | (a) 단일 소스 · 저장 잔재 자동 해소 · 의제 전 상속 → 매매 전환 잔재(§1.0-2)도 덮음 · PHD Q-2·Q-8 선례와 같은 방향. (b) 저장 잔재를 고치려면 복원 patch가 필요하고 b3 anchor `:87-89`와 충돌 · 환산 복귀 시 자동 켜짐과 핑퐁(PHD Q-8 기각 사유) · **의제 전 상속 → 매매 전환 경로는 방식 버튼을 누르지 않아 못 막는다**. (c) 실가 모드에서 토글이 숨어 막다른 길 · 저장 이력 일괄 차단 |
| **Q-2** | 방식 축의 범위 | **(a) 매매(`purchase`)만 — 신축·이월과세 래치 잔재는 F3·F4 별건** / (b) 허용 목록: 1990 카드가 그려지는 원인(매매 블록)에서는 환산일 때만 · 의제 전 상속은 토글이 모드 · 카드가 없는 원인(신축·이월과세)은 술어 false — 신축 `useEstimatedAcquisition` 잔재의 ⑫ 400(§1.4.1 마지막 행)을 ④·⑧에서 함께 처리 / (c) 원인 무관(`useEst`가 꺼지면 false) | **(a)** | (a) 재현·법령·화면 경로를 모두 확인한 범위다. 남는 것: 신축 토지 래치 잔재(§1.4.1 — 단건 154,704,000 / 다건 249,885,900 vs 래치 끔 216,414,000 · ⑧ 0건)는 조용한 세액 차이를 계속 낸다(F4). (b) 신축에는 산정 방식 라디오가 없어 `useEstimatedAcquisition` 자체가 잔재다. 래치만 끄면 「⑧ 0건 · ⑫ 400」이 드러나므로 ④·⑧이 신축 토지의 useEst를 읽지 않게 하는 leaf가 함께 필요하다(설계·실측 안 함). 이월과세는 `carryover.useEstimatedAcquisition`을 쓰므로 축을 그대로 걸 수 없다(L7b 단건 53,933,000 · 래치 off 91,135,000 · 다건 121,286,000 · ⑧ 통과 · V-11). (c) 의제 전 상속의 등급 환산은 꺼지지 않는다(§2.4 — `hasPre1990ForSec164`). 바뀌는 것은 `directExpenses` 시료 단건 세액(L1g 115,126,000 → 113,586,000 · L1i 11,484,000 → 10,560,000 — 다건과 같아지는 방향)과 화면 토글의 의미다. **(a)를 고른 근거는 세액 회귀 방지가 아니라 Q-5(법령 판단) 분리와 ⑤ 토글 ↔ ④ 의미 정합이다** |
| **Q-3** | 다건 ④를 단건과 맞추기(`acquisitionPrice`·`expenses`·`acquisitionMethod`·`standardPriceAtTransfer`) | **(a) (a) 술어 수정과 같은 PR에서 `acquisitionPrice`·`acquisitionMethod`·`standardPriceAtTransfer` 3키를 단건 `hasPre1990` 갈래와 같게 · `expenses`는 Q-5 결정을 따른다** / (b) 4키 모두 단건 식 그대로 / (c) 이번에는 술어만 고치고 다건 정렬은 하지 않는다 | **(a)** | 술어 수정 뒤 남는 차이는 의제 전 상속 경로(+ Q-2 (a)면 신축·이월과세 잔재)뿐이다. 3키 정렬은 측정 시료에서 세액 중립이다(§4 · 본문 anchor로 고정 §6.2). `expenses`를 단건 식(0)으로 맞추면 의제 전 상속 L1g 다건이 113,586,000 → 115,126,000으로 바뀔 것으로 계산되나 재지 않았다 — 어느 쪽이 법령상 맞는지가 Q-5다. (c)는 「매매 + 환산 + 래치」 `acquisitionMethod` 차이(세액 같음)와 의제 전 상속 분모 누락(V-5)이 남는다 |
| **Q-4** | 엔진·⑫가 `pre1990Land`만 있고 `standardPriceAtTransfer`가 없는 입력을 200 · 취득가액 0으로 계산하는 것(F1) | **(a) 이번 범위 밖 — 별건으로 두고 V-4·V-5 확인 뒤 결정** / (b) ⑫ refine으로 400 / (c) 엔진 STEP 0.4에서 throw | **(a)** | 다건 정당 경로(의제 전 상속)가 지금 이 조합을 보내는지 확인하지 않았다(V-5). 보낸다면 (b)·(c)가 「⑧ 통과 · ⑫ 400」 막다른 길을 새로 만든다. PHD Q-5(⑫ 방어선 안 함) 선례 |
| **Q-5** | 의제 전 상속·1985 전 증여 + 래치 + 이전 형식 `directExpenses`: 단건 ④가 ① 평가액이 채택돼도 필요경비를 0으로 보내 단건 ≠ 다건(F2) | **(a) 별건 — 법령 판단(①이 채택될 때 필요경비 인정 범위)을 확인한 뒤** / (b) 이번에 단건을 다건에 맞춘다 / (c) 이번에 다건을 단건에 맞춘다 | **(a)** | L1g 단건 115,126,000 vs 다건 113,586,000 · L1i 11,484,000 vs 10,560,000(v1.1 재현 · 입력 §2.4). 래치를 끄면 단건이 다건 값과 같아진다. 현행 칸(`capitalExpenditure`)이면 차이 없다. 법령 근거를 조회하지 않았다 |
| **Q-6** | 화면 안내 | **(a) 안내 없음** / (b) 실가 라디오 또는 `<ToneCard>`에 한 줄(예: 「실지거래가액을 입력하면 1990.8.30. 이전 취득 토지 기준시가 환산은 적용하지 않습니다. 입력한 등급 값은 보관됩니다」) | **(a)** | PHD Q-8 선례. 수정 뒤에는 숨은 카드와 계산 결과가 일치한다 |
| **Q-7** | 이미 저장된 이력(래치 잔재로 등급 환산 세액이 저장된 건) 고지 | **(a) 고지 없음** / (b) 이력 카드 고지 | **(a)** | PHD Q-9 선례(열기만 하면 재계산 없음 · 「다시 계산」 때만 바뀜). 저장된 틀린 세액은 남는다 — 사용자 판단 |
| **Q-8** | 감정·매매사례 모드 1990 전 매매 토지의 개산공제 base(영 §163⑥1호 「개별공시지가」 자리에 법 §99③2호 → 영 §164④ 값을 쓴다는 **해석** — 해석례 미확보 · 확인 필요 · §3) 입력 경로 | **(a) 별건** / (b) 이번에 「§164④ 환산 계산」 버튼 추가(PHD Q-4 (b)·건물 토지분 §164④ 버튼 선례 — **선례 제약: 등급은 모달 로컬 상태만 · 자산 `pre1990*` 필드에 쓰지 않는다**(`LandSec164PerSqmButton.tsx:13` · 사용자 결정 Q-1 a). 이 제약 없이 만들면 래치·등급 필드를 다시 써 같은 잔재를 만든다) | **(a)** | 전제(v1.1 정정): 환산 → 감정으로 온 **잔재 사용자는 환산 카드가 자동으로 쓴 §164④ 값이 `standardPriceAtAcq`에 남아 있다**(`CompanionAcqStdPriceSection.tsx:306-314` `onCalculatedPrice` → `Pre1990LandValuationInput.tsx:111-` 자동 입력 effect). 감정 모드는 같은 칸을 화면에 보인다(`CompanionAcqAmountSection.tsx:215-221`). 그래서 (a) 뒤 결과가 이 값 유무로 갈린다 — 조사 C 감정: 값 5천만 → 217,545,900 · ⑧ 통과 / 빈칸 → ⑧ 「취득 당시 기준시가를 입력하세요」. 채울 경로가 없는 것은 **처음부터 감정을 고른 사용자**뿐이다 |

### 7.1 기존 사용자 결정과의 관계

- **§164⑦ 자동 켜짐 1회 래치(`phdAutoOnApplied` · 재제안 금지)**: 다른 플래그(`usePreHousingDisclosure`)와 다른 질문(자동 켜짐이 사용자가 끈 값을 되살리는가)에 관한 결정이다. 이 계획서는 그 래치를 건드리지 않는다. Q-1 (b)를 고르면 `pre1990Enabled` 자동 켜짐 effect와 같은 핑퐁 논리가 생긴다 — (a) 추천 이유의 하나다.
- **PHD 비환산 잔재(2026-10-24 · Q-2 술어 자체 · Q-7 자동 ON 유지 · Q-8 안내 없음 + 읽는 쪽 파생 · Q-9 고지 없음)**: Q-1·Q-6·Q-7의 (a)는 이 결정과 같은 방향이다.
- **B3 래치 정리(`sec164LandLatchClearPatch` · alwaysOpen 맥락만 끔 · 「매매 토지 켜짐 그대로」 anchor)**: (a)는 저장값을 지우지 않으므로 충돌하지 않는다. (b)의 복원 patch는 충돌한다.
- **cap2 (a) 읽기 · 의제 전 상속 3자 max C · 기준시가 조회 연도 칸 · 1990 전 토지분 §164④ 모달 버튼**: 등급 산식·상속·증여 경로·건물 토지분 버튼에 관한 결정이다. 매매 한정 축은 이 경로에 닿지 않는다(조사 C 판독).
- **「useEffect 미러링 금지」 예외 기록**(자동 켜짐 effect 유지 · 「깔끔한 제거는 hasPre1990 의미를 API 7곳·validate 3곳에서 재파생해야 해 회귀 위험」 — `CompanionAcqPurchaseBlock.tsx:202-206` 주석): (a)는 effect를 없애지 않고 단일 술어에 축만 더하므로 이 우려와 충돌하지 않는다.

## 8. 확인 필요 (미검증)

- **V-1** 감면 산식(조특령 §66 등 기준시가 안분)에서 1990 전 토지 §164④ 값이 실가 모드에도 필요한지 — 법령 미조회.
- **V-2** (a)로 빨강이 되는 기존 테스트 전수 — 파일 단위 grep으로는 셀 수 없다(§6.3). (a) 패치를 임시로 넣고 `npm run test:transfer` + 소비처 import 범위를 돌려 §6.3 표를 채워 닫는다(미실측).
- **V-3** (좁힘) 감정 컴패니언 세액·⑧ 변화와 감정 모드 취득시 기준시가 칸 존재는 확인했다(§1.6 · `CompanionAcqAmountSection.tsx:215-221`). 남은 것: 매매사례 컴패니언 · `reverse-appurtenant-swap.ts:44` · `carryover-gift-assumed-debt.ts:68` 판정 변화의 세액 — probe 미실측. 감정 칸이 실제 브라우저에서 보이는지도 미실측.
- **V-4** 엔진이 STEP 0.4 강제 환산에서 `standardPriceAtTransfer`가 없을 때 throw하지 않고 취득가액 0으로 가는 분기 위치 — 엔진 안 미확인(결과값으로만 확인).
- **V-5** 다건 의제 전 상속 + 래치(useEst=false): 다건이 `standardPriceAtTransfer`를 싣지 않는데 단건과 같은 세액(L1a 116,430,780 등)이 나오는 경로 — 미확인.
- ~~**V-6**~~ **닫음(v1.1)** 조사 C 시료 다건 래치 ON + 감정가액 = 총 249,885,900(취득시 기준시가 5천만·빈칸 모두 · 실가도 같음 · §1.4).
- **V-7** (좁힘) 메인 트리 문제 풀이 이력 `data/history-inbox/done/` 62건: 래치가 켜진 매매 토지는 4건이고 모두 환산이다. 「매매 + 비환산 + 래치」 레코드는 0건이다(§6.1-4에 재계산 anchor). **사용자 브라우저 IndexedDB·sessionStorage는 여전히 조회 안 함.**
- **V-8** 이력 결과뷰(저장된 결과 재표시)에서 1990 카드가 보이는지 — Playwright 미실측.
- ~~**V-9**~~ **닫음(v1.1)** HEAD `b87f28333`(소스·테스트 미수정)에서 다시 재어 조사 A·B 수치가 같음을 확인했다.
  - 조사 A: 래치 + 실가 단건 114,457,413 / 다건 124,190,798 · 래치 없음 92,598,000 ×2 · 환산 + 래치 114,457,413 ×2 · 감정 + 래치, 매매사례 9천만 + 래치 단건 114,457,413 / 다건 124,190,798 · D1·D2 단건 124,366,000 / 다건 92,598,000.
  - 조사 B: (i) 116,430,780 / 124,328,092 · 래치 끔 92,598,000 · (i-capex) 다건 122,826,000 · (i') 124,328,092 ×2 + ⑧ 「양도 당시 기준시가를 입력하세요」 · (ii)·(ii-d).
  - 조사 C: 실가 래치 ON 154,704,000 / OFF 216,414,000 · 감정(5천만) OFF 217,545,900.
  - 이번에 다시 돌리지 않은 시료: PD1 · L4 · L5a · L5b · L7b · (iii) · (v) · 조사 C 의제 전 매수.
- **V-10** 감정·매매사례 플래그가 켜진 채 `useEstimatedAcquisition` 잔재가 true인 조합이 화면에서 생기는지. 부담부증여에서 이 조합이면 원시 플래그 축은 ⑫ 400을 새로 만든다(§1.7 실측). 축을 ④ 유효 플래그 leaf로 정의하면 이 V의 답과 무관해진다.
- **V-11** 이월과세 토지 화면에 1990 토글이 렌더되는지 · 이월과세 토지에서 래치가 정당 사용처인지 · 매매 → 이월과세 전환 때 래치·`acquisitionDate`가 남는 경로(`CompanionAcquisitionCauseSection.tsx:150-168`에 지우는 patch 없음 — 코드 판독만). multi-carryover-estimated V-5(400)와 조사 B L7b(200 · ⑧ 통과)가 다른 결과를 낸 시료 차이도 미정리.
- **V-12** §104⑤ 크로스 재계산(`lib/calc/cross-104-5-recalc.ts:140`·`:163` — 단건 이력도 다건 ④ `callMultiTransferTaxAPI`로 돌린다)에서 래치 잔재 단건 이력이 다건 값(124,328,092)으로 재계산되는지 — 재계산 함수 직접 미실측(다건 probe 값으로부터의 추론).
- **V-13** (i')·(iii) 화면 상태(실가 모드에서 양도시 기준시가 칸이 정말 없는지)는 조사 B가 정적 판독만 했다. 조사 A Playwright는 「실가 전환 뒤 `standardPriceAtTransfer` 칸 0개」를 실측했으나 (i')·(iii) 시료 자체로는 돌리지 않았다.
- ~~**V-14**~~ **닫음(v1.1 · 해당 없음)** `sec164LandStatus`는 `!isSec163_9Cause(asset.acquisitionCause)`면 null이다(`lib/calc/sec164-required-fields.ts:190`). 그래서 매매 토지에서 `transfer-tax-validate-sec164.ts:57` 아래 부분 입력 검사는 늘 no-op이다.
- **V-15** 「단건 121,800,952 vs 다건 124,328,092」(과제 문구의 다른 시료) — 이번 조사에서 재현하지 않았다.
- **V-16** ⑤ 카드 노출 `acq-std-price-branch.ts:37`(원시 `useEstimatedAcquisition || isSplit`)을 술어와 같은 유효 플래그 leaf로 바꿔야 하는지 — 부담부증여·D2 화면에서 이 branch가 쓰이는지 미확인.
- **V-17** 의제 전 상속에서 래치 켬/끔이 ⑧을 바꾸는 시료가 있는지(§2.4 시료에서는 둘 다 0건) · 의제 전 상속 → 매매 전환(§1.0-2)의 브라우저 재현 — 미실측.

## 9. 범위 밖

- F1 — 엔진·⑫의 분모 누락 가드(Q-4 (a)면 별건).
- F2 — 의제 전 상속·1985 전 증여 + 래치 + `directExpenses`의 단건/다건 차이(Q-5 (a)면 별건).
- F3 — 이월과세 토지 래치 잔재(Q-2 (a)면 별건 · V-11).
- F4 — 신축(자가건축) 토지 래치 잔재(Q-2 (a)면 별건 · §1.4.1). 단건 154,704,000 / 다건 249,885,900 vs 래치 끔 216,414,000 · ⑧ 0건. 래치만 끄면 `useEstimatedAcquisition` 잔재가 있을 때 「⑧ 0건 · ⑫ 400 「환산취득가 사용 시 취득시 기준시가 필수」」가 드러난다 — 고칠 때 ④·⑧이 신축 토지의 useEst를 읽지 않는 leaf를 함께 넣어야 한다.
- 감정·매매사례 1990 전 매매 토지의 §164④ 개산공제 base 입력 경로(Q-8 — 처음부터 감정을 고른 사용자).
- 신축 토지에서 사용승인일이 비면 ⑧이 「신축 주택의 사용승인일을 입력하세요」를 요구한다(`transfer-tax-validate-acquisition.ts:394` — 자산 종류 무관). 이 건과 무관한 관찰이다.
- 자동 켜짐 effect가 환산 모드에서 사용자가 끈 토글을 다시 마운트할 때 되살리는지(PHD P2와 같은 부류 — 조사 C 코드 판독만).
- 겸용주택 `MixedUsePreHousingDisclosureSection.tsx:97-101` 자동 켜짐 — `assetKind`가 housing이라 이 술어와 무관하다.

## 10. v1.1 검토 반영 기록

v1.0 초안에 대한 적대적 검토 지적 16건을 파일을 열고 probe(`__tests__/calc/_probe-pl-v11.test.ts` — 실행 뒤 삭제)로 다시 재서 판정했다.

| # | 지적 | 판정 | 반영 위치 |
|---|---|---|---|
| 1 | §2.4 「래치가 유일한 모드 신호 · (c)면 깨진다」 | **반영(일부 정정)** — 상속 1980 시료 116,430,780 ×4(경비 3종 모두) 재현. 단 「L1g·L1i도 재현하지 못했다」는 틀렸다: 평가액 + `directExpenses` 입력으로 재현했다(L1g 단건 115,126,000 vs 다건·래치 끔 113,586,000 · L1i 11,484,000 vs 10,560,000) | §1.5 · §2.4 · §4 · Q-2 · Q-5 |
| 2 | ⑧ 행 「:574 살아남」 | 반영 | §5 ⑧ |
| 3 | (ii) 경비 미기재 | 반영 — 경비 없음 35,953,500 · `directExpenses` 5백만 35,279,750 실측 | §1.2 · §4 · §6.1-2 |
| 4 | 조사 A D 행 문구 | 반영 — D1(등급만)·D2(등급 + 1990 공시지가) 두 행 | §1.3 |
| 5 | 줄번호 :318·:50·:75 · grep 12곳 | 반영 — :319 · :49 · :80 · 간접 행 분리 | §2.2 · §2.3 · §2.5 · §4 · §5 |
| 6 | 자동 켜짐 조건에 `onPre1990Change` 누락 | 반영 | §2.1 |
| 7 | §163⑥1호 = §164④ 등식 단정 | 반영 — 위임 체인(법 §99③2호 → 영 §164④) 본문 KoreanLaw MCP 확인 · 해석 · 확인 필요 | §3 · Q-8 |
| 8 | V-9 닫기 | 반영 — 조사 A·B·C 수치 재실측 일치 · 미재실측 시료 명시 | §8 V-9 · 머리말 |
| 9 | 신축 토지 미측정 | 반영 — 실측 행 추가(단건 154,704,000 / 다건 249,885,900 · useEst 잔재 + 래치 끔 ⑫ 400). 단 지적의 「⑧ 0건」은 사용승인일을 넣었을 때만 성립한다(비우면 ⑧이 사용승인일을 요구) | §1.4.1 · Q-2 · §9 F4 |
| 10 | 컴패니언 감정 세액 변화 | 반영 — 300,060,000 → 301,353,600 · 빈칸 ⑧ 새 요구 · §97②2호 본문 확인 | §1.6 · §4 · §5 · §6.1-2 · §6.2 |
| 11 | Q-8 전제 · L5a/L5b 기준시가 미기재 | 반영 — 조사 C 감정 5천만 217,545,900 / 빈칸 ⑧ + 218,031,000 실측. L5a·L5b 기준시가 4천만은 조사 B probe 소스에서 확인(재실행 안 함) | §1.2 · §1.4 · Q-8 · §6.1-2 · §6.4 |
| 12 | 1985 전 증여 = 정당 사용처 | 반영 — 도달 불가 상태(증여·의제 후 상속 모두 alwaysOpen) · 방어 동작 라벨 | §1.5 · §2.4 · §6.1 |
| 13 | 축을 원시 플래그로 정의 · 부담부증여 | **반영(일부 기각)** — 유효 플래그 leaf 정의 · 부담부증여 실측 행 추가. 기각: 「Q-1 (b) 기각 사유에 부담부증여 useEst 잔재 400 추가」 — (b)는 방식 버튼에서만 래치를 지우고 부담부증여 화면에는 그 버튼이 없어 useEst 잔재와 래치가 함께 남는다(실측 200 · 25,173,500). 400은 「래치만 꺼지고 useEst 잔재」 상태에서 나는데 (b)는 그 상태를 만들지 않는다(코드 판독) | §1.7 · §4 · §6.1 · §6.2 · V-10 · V-16 |
| 14 | V-2 파일 단위 grep | 반영 — 실측으로 닫는 절차와 판정 표. 지적이 든 파일 목록은 재현되지 않아 직접 잰 목록(32개 중 26개가 §163⑨ 원인 문자열 포함 · 나머지 6개)으로 적었다 | §6.3 · V-2 |
| 15 | 이력 회귀 · 뮤테이션 빈칸 | 반영 — 이력 시료는 3건이 아니라 **4건**(`unlisted-case-k-daehanminguk.json` 추가)이다. 「매매 + 비환산 + 래치」 0건은 같다 | §6.1-4 · §6.2 · V-7 |
| 16 | 두 번째 진입 경로 · Q-8 (b) 선례 제약 · V-14 | 반영 — 전환 patch `{}` 함수 단위 probe 확인(브라우저 미실측) | §1.0 · §4 · Q-1 · Q-8 · §6.4 · V-14 |

## 11. 구현 (2026-12-24)

- `lib/calc/transfer-pre1990-land-gate.ts` — 요건 5: `acquisitionCause === "purchase"`이면 `acqEstimatedLeaf(asset).isEstimated`일 때만 성립(Q-1 a · Q-2 a). 저장된 래치 값은 지우지 않는다.
- `lib/calc/acq-estimated-leaf.ts`(신규) — `primaryAcquisitionModeFlags`의 방식 leaf(D2 혼합·승계 APT·부담부증여 감정/매매사례 무시·부담부증여 승계 입주권·R-12 게이트)를 그대로 옮겼다. ④는 같은 함수를 부른다(무동작 · 순환 회피).
- `lib/calc/multi-transfer-property-payload.ts` — `acquisitionPrice`(hasPre1990 → 0) · `standardPriceAtTransfer`(hasPre1990 → 단건 leaf `primaryEngineStdPriceAtTransfer`) · `acquisitionMethod`(hasPre1990 → "actual")를 단건과 같게(Q-3 a). `expenses`는 Q-5(별건)를 따라 그대로 두었다.
- 화면(⑤)·안내(Q-6)·이력 고지(Q-7)·개산공제 base 버튼(Q-8)은 바꾸지 않았다.

검증:
- `__tests__/calc/pre1990-latch-residue.anchor.test.ts` 23건 — P1 술어(매매 실가·감정·매매사례·이중 잔재 false · 환산·의제 전 매수 true · 의제 전 상속 경계 · 부담부증여 leaf · 1985 전 증여 방어) · P2 route((i) 92,598,000 · (ii) 35,953,500 · (ii-d) 35,279,750 · L5a·L5b 93,709,880 — 단건 = 다건 = 래치 지운 값) · P3 감정 217,545,900·⑧(취득시 기준시가 / 취득가액 / 숨은 양도시 칸 요구 사라짐) · P4 컴패니언 감정 301,353,600·⑧ · P5 회귀(매매 환산 116,430,780 · 의제 전 상속 116,430,780 · 부담부증여 잔재 25,173,500) · P6 다건 본문 3키. **수정 전 16건 실패**(나머지 7건은 긍정 짝·회귀 행).
- E2E `e2e/pre1990-latch-residue.spec.ts` PLR-1(환산→실가 · 본문 실가 · 1990 카드 없음 · 총 납부세액 = `pre1990Land` 뺀 계산) · PLR-2(실가→환산 복귀 · 래치 유지 · 등급 환산) · PLR-3(환산→감정 · 자동 채움 기준시가가 개산공제 base) · PLR-4(의제 전 상속 1990 토글 → 매매 → 실가 · §1.0-2 브라우저 확인). **수정 전 PLR-1·3·4 실패**.
- 뮤테이션 6종 모두 catch — 축 삭제(12건 빨강) · 원인 무관(3) · 원시 플래그(2 — 부담부증여 이중 잔재) · 다건 3키 각각(1).
- V-2 실측(§6.3 표): (a) 패치로 빨강이 된 기존 테스트는 3건이고 모두 「매매 + 래치 + 비환산」 결함 동작 고정이었다.

| 테스트 | 시료 | 수정 전 기대 | 수정 후 | 판정 |
|---|---|---|---|---|
| `__tests__/api/transfer.route.engine-std-price-at-transfer.anchor.test.ts` 「주 자산 1990 전 토지 환산」 | 매매 1985 · 래치 · 헬퍼 기본 useEst false | 양도시 칸 5억 전송 | 환산 시료로 바꿔 5억 유지 + 실가 짝 행 `undefined` 추가 | 결함 고정 |
| `__tests__/calc/transfer-land-part-cause.d1-4.predo.test.ts` B1′ | 매매 1984 · 래치 · useEst 없음 | `pre1990Land` 전송 | `useEstimatedAcquisition: true` 명시 | 결함 고정(의도는 「환산 래치」) |
| `__tests__/calc/g1-reverse-appurtenant-swap.anchor.test.ts` 「확정 취득가 + pre1990Enabled」 | 매매 1985 · 래치 · 확정 취득가 | 위치에 따라 총세액이 다르다 · 가드가 교환을 막는다 | 어느 위치든 래치 없는 계산과 같다 · 가드 대상 아님 | 결함 고정 |

- vitest calc·components·api·lib·stores·tax-engine 5,832 파일 통과 · tsc 0건.
- 적대적 검토 workflow(leaf 추출 무동작·소비처 12곳 · 정당 사용처·실제 이력 4건 · 테스트 구별력): 코드 결함 0건. 실제 이력 4건은 모두 환산(useEst true)이라 술어 영향이 없다(다건 이력 1건은 본문 `acquisitionMethod`가 "estimated" → "actual" — 엔진 STEP 0.4가 덮는 값). 테스트 누락 2건(E2E PLR-3·4 · 감정·매매사례 route 행)은 반영했다. PD1·L1b·L6b·컴패니언 실가 행은 넣지 않았다(PD1은 계획서에 입력이 명시되지 않아 재현값이 다르다 — 확인 필요).

