# 주식 양도세 취득가액 — 집행기준 97-163-9·97-163-10 대조 계획서

> 작성 2026-12-12. 상태: **엔진·UI 시니어 보고 반영 완료 — 사용자 결정(Q-1~Q-10) 대기, 구현 미착수**. 인용한 file:line·수치·법령 본문은 직접 대조한 것만 단정, 나머지는 「확인 필요」(V-n).
> 근거 자료: 양도소득세 집행기준 97-163-9 【법인의 분할로 취득한 주식의 취득가액】 · 97-163-10 【무상감자시 주식 취득가액】 (사용자 제공 본문).

## 0. 요약

| 건 | 성격 | 현황 | 방향 |
|---|---|---|---|
| 건 1 — 97-163-10 무상감자 | **결함 수정** | 엔진 방식은 집행기준과 같으나 부동소수 절사로 사례가 999주/50,050원으로 나온다 | 정수 연산으로 교체 + anchor |
| 건 2 — 97-163-9 분할 취득가액 | **신규 기능** | `merger_split`은 취득일 기산점만 처리 — 취득가액 산식 없음(사용자 직접 입력) | 산식 모듈 + 입력 보조 UI (범위는 Q-n 결정 후) |

## 1. 건 1 — 무상감자·무상증자 환산 주식수 부동소수 결함

### 1-1. 집행기준 97-163-10 사례

- 2000.1 A법인 주식 10,000주 취득(50,000천원) → 2004.1 9,000주 무상감자 → 2009.3 500주 양도.
- 정답: **1주당 취득가액 50,000원 (= 50,000천원 ÷ 1,000주)** — 감자 전 취득가액 전액이 남은 주식의 취득가액.

### 1-2. 실측 (throwaway probe, 2026-12-12)

- `adjustShareCountAndCost(10000, 50_000_000, [{type:"reduction_proportional", ratio:0.9}])` → **999주 / 단가 50,050원** (기대 1,000주 / 50,000원).
- 원인: `1 - 0.9 = 0.09999999999999998` → `10000 × … = 999.9999999999998` → `Math.floor` = 999.
- 같은 패턴 위치(grep 실측):
  - `lib/tax-engine/stock-transfer/stock-capital-adjustments.ts:92`(증자 `1 + ratio`)·`:97`(감자 `1 - ratio`) — 단건
  - `lib/tax-engine/stock-transfer/lot-capital-adjustments.ts:91`·`:99` — lot(분할 매수)
- 범위: 주식수 {100, 1,000, 10,000, 100,000, 5,000,000} × 비율 1~99%(1% 단위) → 정수식 `floor(n×(100±k)/100)`와 **113건 불일치** (예: 100주·증자 13% 112↔113, 감자 34% 65↔66).
- 입력 경로: UI `CapitalAdjustmentsBlock.tsx:163`(DecimalInput) → `lib/calc/stock-transfer-tax-api.ts:369` `parseFloat(a.ratio)` → Zod `capitalAdjustmentSchema.ratio z.number().positive()`(`lib/api/stock-transfer-tax-schema.ts:106`). 사용자는 0.9 같은 소수를 입력하므로 그대로 겪는다.
- 기존 테스트(`__tests__/tax-engine/stock-transfer/pr2-remaining.test.ts` CA-2~CA-3)는 0.2·0.5처럼 우연히 맞는 값만 사용 — 결함을 못 잡았다.
- ⚠️ **양도차익·세액 영향은 미실측 — 확인 필요**(엔진 시니어 probe 항목).

### 1-3. UI 점검 (UI 시니어 보고 + 직접 대조 2026-12-12)

- `ratio`의 의미: 감자 = **감소 주식수 ÷ 감자 전 주식수**(사례 9,000÷10,000 = 0.9), 무상증자 = 보유 1주당 배정 주식수. 화면 어디에도 이 의미가 적혀 있지 않다.
- 입력 칸 `CapitalAdjustmentsBlock.tsx:160-167`: 맨몸 `<label>` + `DecimalInput` + placeholder 「1주당 비율 (무상증자 배정·감자 비율)」. 숫자 예시는 없어 placeholder 규칙 위반은 아니나 「형식 설명은 FieldCard `hint`」 규칙은 어긋나고, 「1주당」은 감자에는 부정확하다. FieldCard가 아니라 hint·`data-field` 앵커도 없다.
- 변환 ④ `lib/calc/stock-transfer-tax-api.ts:363-371`: `parseFloat(a.ratio)`, `.filter(a => a.eventDate && a.ratio)`로 빈 ratio 행은 탈락 — ⑧이 막으므로 모순 없음. **UI에서 반올림해 보내는 우회는 하지 않는다**(엔진 단일 소스).
- ⑧↔⑫ 격자(실측 `validate-step2.ts:596-610` · `stock-transfer-tax-schema.ts:103-108`): ratio ≤ 0 양쪽 차단 / **감자 ratio ≥ 1은 ⑧만 차단, ⑫ 없음**(API 직호출 방어선 공백) / 무상증자 ratio > 10은 ⑧ warning만. 무상증자에 5(=5%의 의도)를 넣으면 조용히 6배 — hint가 필요한 지점.
- 결과 표시: 단건 `CapitalAdjustmentsTimelineCard.tsx`(비율 원시 숫자 `:63`), lot `LotCapitalAdjustmentsCard.tsx`(비율 열 없음 — echo에 ratio 없음, 엔진 요청 사항).
- ⚠️ 단건 모드의 자본조정은 **표시 전용**(`CapitalAdjustmentsBlock.tsx:85-87`, `stock-transfer-pr2-detail.ts:78-104` — baseShareCount가 양도 주식수). 집행기준 사례(감자 전 10,000주 → 후 1,000주, 1,000주 양도)에서 단건 `shareCount`에 감자 전/후 중 무엇을 넣을지 화면에 없다 → **Q-7**, 엔진 시니어 확인 필요.
- 엔진 수정 후 UI **필수 변경은 없다**. 권장: ① `ratio` 칸을 FieldCard+hint로(유형별 서술, 숫자 예시 없이) ② `data-field` 부여 ③ 결과 카드 비율에 유형 라벨 ④ (선택) 환산 미리보기 — 엔진 `adjustShareCountAndCost`를 `useMemo`로 import(단일 소스).
- 범위 밖(언급만): `CapitalAdjustmentsTimelineCard.tsx:77·84`의 `…원` 접미(memory `feedback_no_won_suffix`).

### 1-4. 엔진 설계 · 세액 영향 (엔진 시니어 보고 + 직접 대조)

**동일 패턴 전수 grep**: 자본조정 주식수 식은 위 4줄(`stock-capital-adjustments.ts:92,97` · `lot-capital-adjustments.ts:91,99`)이 전부다. 소비처는 단건 `stock-transfer-pr2-detail.ts:78-83`, lot `stock-transfer-split-prepare.ts:46-47`, 클라이언트 미리보기 `lib/calc/stock-split-preview.ts:79` — 모두 같은 두 함수를 부르므로 **단일 소스 수정이면 미리보기와 엔진이 같이 고쳐진다**. 증여자 승계 단가 희석(`lot-capital-adjustments.ts:138-147`)은 정수÷정수라 별개(200만 건 무작위 probe 불일치 0).

**세액 영향 (엔진 시니어 probe p2·p6 — 계획서 단계의 실측 보고. 수정 PR의 anchor에서 재현해 고정한다)**

| 경로 | 결과 |
|---|---|
| 단건 | **세액 무영향** — 총취득원가 불변·`acquisitionPrice`는 `perShare × shareCount`(`stock-actual-acquisition.ts:34-37`), 환산 결과는 표시·경고 전용(`stock-transfer-tax.ts:258-262`). 감자 0.9 유무 모두 취득가 50,000,000 / 산출세액 5,500,000. 결과 카드에 999주·50,050원 + 경고 「환산 후 주식수(999) ≠ 입력 양도 주식수(10000)」만 뜬다 |
| lot | **세액 틀림** — lot 1건(10,000주·5,000원/주)·감자 0.9·양도가 80,000원/주: 500주 양도 시 엔진(999주@50,050) 취득가액 25,025,000 · 산출세액 **2,495,000**(정답 1,000주@50,000 → 25,000,000 · **2,500,000**), 1,000주 전량 양도 `specific`은 취득가액 0·세액 0으로 조용히 떨어짐(경고 문구만), `fifo`·`moving_avg`는 5,484,010 |

⇒ 건 1은 **lot(분할 매수) 경로에서 세액이 틀리는 결함**이다(V-1 해소). 단건은 표시 결함.

**수정안 (추천 = 안 A)**: `lib/tax-engine/tax-utils.ts`의 기존 `applyRatio`(`:131`, 십진 10자리 이하는 `decimalizeRatio`, 그 밖은 분모 ≤1000 분수 `rationalizeRatio`)를 재사용한다.
```ts
증자: count = count + applyRatio(count, adj.ratio);    // floor(n·(1+r)) = n + floor(n·r)
감자: count = count + applyRatio(-count, adj.ratio);   // floor(n·(1−r)) = n + floor(−n·r)
```
직접 실측(2026-12-12): 주식수 5종 × 1~99% × 증·감 = **990건 불일치 0**, 사례 10,000주·0.9 → **1,000주**. 엔진 시니어 실측: 소수 4자리 전수 79,992건 0건(옛 식 3,108건 불일치), 순환 `1/3`·`2/3`도 정확. 변경은 4줄 + import 1줄, **14지점·UI·Zod 변경 0**.

| 안 | 내용 | 평가 |
|---|---|---|
| **A (추천)** | `applyRatio` 재사용 | 신규 헬퍼·필드 없음 |
| B | 비율→십진 정수 분수 변환 후 BigInt | A와 결과 같고 새 헬퍼·변환 불가 정책이 필요 — 이득 없음 |
| C | 「감소·배정 주식수 / 보유 주식수」 정수쌍 입력 | 가장 정확(순환 비율 입력 단계 해소)하나 ④⑫⑧·UI·결과·이력 마이그레이션 — 별도 PR 규모 |

**한계(Q-10)**: 소수 11자리 이상이며 분모 1000 이하 분수도 아닌 비율(예: 0.33333333333333)은 `decimalizeRatio`가 null → 옛 float 식으로 떨어진다. 또 1/3 감자를 0.3333으로 입력하면 **입력 자체가 근사**(3,000,000주 → 2,000,100 vs 정확 2,000,000)라 엔진 수정으로는 해결되지 않는다 — hint 보완(1-3) 또는 안 C가 필요하다. 단주 처리(주식수 floor 자체)의 법령 근거는 엔진 주석에 없다 — 확인 필요(V-9).

**범위 밖 발견(언급만, 이번에 고치지 않는다)**: `lot-capital-adjustments.ts:77`의 `lot.shareCount * lot.perShareAcquisitionPrice`, `:140`의 `lot.shareCount * lot.donorAcquisitionPrice`는 `safeMultiply`가 아니다 — 곱이 9.007e15를 넘는 입력의 정밀도는 미검증(확인 필요). 세율 곱 `Math.floor(taxBase * bracket.rate)`(`stock-transfer-rate-calc.ts:57,64,274`·`lot-allocation.ts:173,179`)와 지방소득세 `Math.floor(x * 0.1)`(`stock-transfer-tax.ts:603`·`stock-transfer-finalize.ts:252`)가 `applyRate` 규약과 어긋나는지도 이번 범위 밖 — 확인 필요.

**테스트 계획**: 신규 anchor ①단건 10,000주·0.9 → 1,000주/50,000원 ②lot 500주 양도 → 취득가액 25,000,000·산출세액 2,500,000 ③lot 1,000주 전량 `specific` 매칭 ④정수 % 1~99 × n 5종 × 증·감 격자 vs 정수식(수정 전 113건 불일치 → 수정 후 0) — `pr2-remaining.test.ts` CA 계열(0.2·0.5 등)은 불변이어야 한다. 실행: `npx vitest run __tests__/tax-engine/stock-transfer/ __tests__/calc/`.

## 2. 건 2 — 97-163-9 분할 취득 주식 취득가액

### 2-1. 집행기준 산식·사례

- 분할로 취득한 주식의 1주당 취득가액 = **분할 전 법인의 주식취득 비용**(분할 시 과세된 의제배당액 **가산**, 수령한 교부금 **차감**) ÷ **분할로 교부받은 주식 수**.
- 사례: 2000.1 A법인 5,000,000주·130억 취득 → 2002.1 A법인(분할존속) 인적분할로 B법인 설립(A주식 3,000,000주 감소, B주식 1,000,000주 취득) → 2009.3 B주식 양도.
  **1주당 7,800원 = (130억 × 3,000,000/5,000,000) ÷ 1,000,000**.
- 사례에서 분할 후에도 A법인 주식 2,000,000주가 남는다 — 그 단가(130억 × 2/5 ÷ 2,000,000 = 2,600원)는 집행기준 본문에 명시가 없다(산술상 도출일 뿐 — 법령 근거 **확인 필요**, Q-6).

### 2-2. 현황 (실측)

- `acquisitionCause: "merger_split"`: `lib/tax-engine/stock-transfer/types/stock-transfer.types.ts:177,833` · 기산점 `stock-transfer-helpers.ts:94` · lot `lot-allocation.ts:108`.
- UI는 「종전 주식 취득일」 칸 하나뿐: `components/calc/stock-transfer/AcquisitionInfoBlock.tsx:357-372`(단건) · `AcquisitionLotCard.tsx:279-286`(lot).
- 취득가액 산식·의제배당 가산·교부금 차감 입력은 **없음**. `stock-acquisition-basis.ts`에도 `merger_split` 분기 없음(grep 0건).

### 2-3. 법령 근거 (KoreanLaw MCP 직접 조회 2026-12-12, 현행 시행 2026.12.3.)

**소득세법 시행령 §163①5호** (verbatim 직접 확인):
> 「5. 제1호를 적용할 때 분할법인 또는 소멸한 분할합병의 상대방 법인의 주주가 분할신설법인 또는 분할합병의 상대방 법인으로부터 분할 또는 분할합병으로 인하여 취득하는 주식의 1주당 취득원가에 상당하는 가액은 분할 또는 분할합병 당시의 해당 주주가 보유하던 분할법인 또는 소멸한 분할합병의 상대방 법인의 주식을 취득하는 데 소요된 총금액(「법인세법」 제16조제1항제6호의 금액은 더하고 같은 호의 분할대가 중 금전이나 그 밖의 재산가액의 합계액은 뺀 금액으로 한다)을 분할로 인하여 취득하는 주식 수로 나누어 계산한 가액으로 한다.」

- 같은 항 **4호는 합병**(「법인세법」 제16조제1항제5호의 금액 가산·합병대가 중 금전 차감 ÷ 합병으로 교부받은 주식수) — 이번 범위 밖 후보(Q-2). 그리고 ①4·5호의 인용이 바로 lot 카드 hint의 「소령 §163①4·5호」(`AcquisitionLotCard.tsx:157-158`)다 — 합병·분할 공용 문구로는 맞다.
- **소득세법 §17②6호**(분할 의제배당): 분할대가가 「분할법인의 주식(분할법인이 존속하는 경우에는 **소각 등으로 감소된 주식에 한정**한다)을 취득하기 위하여 사용한 금액」을 초과하는 금액. 법인세법 §16①6호도 같은 괄호. ⇒ 존속분할의 **감소분 안분**(집행기준 사례 3,000,000/5,000,000)의 법령상 단서는 이 괄호다. §163①5호 본문 자체는 「보유하던 주식을 취득하는 데 소요된 총금액」이라고만 하며 안분을 말하지 않는다 — 안분을 어떻게 쓰는지는 집행기준 본문 확인이 필요하다(V-6).
- **소득세법 시행령 §27①1호 나목**(요지): §17②6호 주식이 법인세법 §46②1·2호 요건을 갖추면 취득가액을 분할법인 주식의 취득가액으로 하고, 금전 등을 함께 받고 시가가 더 작으면 시가로 한다 — 적격분할이면 의제배당이 없고 비적격이면 의제배당이 가산된다. **엔진은 분할 적격 여부를 판정하지 않는다**(Q-5: 의제배당액은 사용자 입력).
- **미확인**: 집행기준 97-163-9 본문(MCP `search_law("양도소득세 집행기준")` NOT_FOUND — 사용자 제공 본문만 있음), §163①5호 최초 신설 시기(2020.2.11. 시행본에는 있음 — MST 214261 확인), 분할합병(상대방 법인) 취득원가 처리·법인세법 §46 요건.
- 이 사례의 「① 분할 전 취득비용에 가산하는 의제배당액」은 **소령 §163⑩1호**(상증법 §45의3~5 증여의제이익 가감)와 다른 항목이다 — 혼동 금지.

**상수·manifest 등록 후보** (`lib/tax-engine/legal-codes/stock.ts:163` `EXEC_STANDARD_97_163_10` 형식을 따른다): `ENFORCEMENT_DECREE_163_1_5_SPLIT: "소득세법 시행령 §163①5호"` · `SECTION_17_2_6_SPLIT_DEEMED_DIVIDEND: "소득세법 §17②6호"` · `EXEC_STANDARD_97_163_9: "양도소득세 집행기준 97-163-9"`. `lib/legal-verification/manifest/additions-transfer-decree.ts`에 `소득세법 시행령 §163` 규칙이 이미 있다(`TRANSFER_DECREE.NECESSARY_EXPENSES`, `:370-376`, 키워드는 1호 문언뿐) — **5호 verbatim 키워드를 새 규칙 id로 추가**한다(예: 「분할 또는 분할합병으로 인하여 취득하는 주식의 1주당 취득원가에 상당하는 가액」). `STOCK.*`에 §17②6호·§163①5호는 현재 없음(grep 확인). 집행기준은 manifest 대상 아님(`97-163-10`도 없음). 등록 후 `npm run verify:legal`.

### 2-4. UI 설계 (UI 시니어 보고 — file:line 직접 대조 완료분만 단정)

**자리**: Step1 취득 카드가 아니라 **Step2 취득가액 블록(단건 `app/calc/stock-transfer-tax/steps/Step2.tsx`)과 `AcquisitionLotCard.tsx`(lot)** — 취득가액 입력이 Step2에 있어 계산 순서 = 표시 순서를 지킨다. 「단건+lot 한 컴포넌트」 선례는 `StockFamilyBusinessCard.tsx`(가업상속 §97의2④, Props 유니온). 이를 복제한 신규 카드 `SplitAcquisitionCostCard.tsx`.

**기존 갭(이번에 같이 정리)**: 단건 `Step2.tsx:110-119` `perShareAcqHint`에는 `merger_split` 분기가 없어 「실제 취득가액 (원)」으로 떨어지고, lot `AcquisitionLotCard.tsx:157-158`은 「1주당 가중평균 취득원가 (원) — 소령 §163①4·5호」다. 두 문구가 갈려 있다. 「소령 §163①4·5호」 인용이 분할 취득에 맞는지 **확인 필요**(V-2).

**취득원인 모델링**: `merger_split`은 합병·분할 공용 한 값(`stock-acquisition-cause.ts:51-53`). 폼 전용 원인을 분리하면 기존 저장값을 어느 쪽으로 보낼지 정할 수 없다(자동 분류 금지) → **토글 방식 권장**(「분할로 취득한 주식의 취득가액을 계산」 ToggleCard, OFF도 amber tone 유지).

**입력 칸 순서**(집행기준 산식 순서): ①토글 → ②분할 전 주식 취득비용(총액) → ③분할 전 보유 주식수 → ④분할로 감소한 주식수 → ⑤분할 시 과세된 의제배당액 → ⑥수령한 교부금 → ⑦분할로 교부받은 주식수 → ⑧읽기 전용 산출(한국어 풀어쓰기 산식 + 1주당 취득가액). 노출 조건 술어는 단일 leaf로 ⑤·④·⑧ 공유(국내 ∧ 실가 취득 ∧ `merger_split` ∧ 단건은 분할 양도 모드 아님).

**산출값과 기존 칸의 관계 — 3안**

| 안 | 동작 | 장점 | 단점 |
|---|---|---|---|
| **B (권장)** | 엔진이 구조화 입력 6필드를 받아 산출·echo. 기존 단가 칸은 「자동 산출」 읽기 전용 | 산식 숫자 echo·끝수 단일 소스·stale 없음 | ①~⑭ 전 지점 + lot 축, 엔진 선행 |
| A | 폼 보조계산 → 「적용」 버튼(onClick)으로 단가 칸에 기입 | 최소 변경(⑨~⑭·⑦ 0) | 입력 수정 시 stale, 결과 산식 검증 불가, 비정수 단가 floor 오차 |
| C | 별도 모달 계산기 | 폼 오염 없음 | A와 같은 한계 + 모달 신규 |

어느 안이든 `useEffect → store` 금지. 합계 직접 입력 모드는 역산 없이 총액을 그대로 보낸다(`stock-transfer-tax-api.ts:271-280`) — 분할 취득가액은 비정수 1주당 단가가 나올 수 있어 직접 관련(**Q-9**).

**존속법인(A) 주식**: 집행기준 본문에 없음. UI 시니어는 참고 읽기 행(「분할 전 취득비용 − 감소분 = 잔여」)을 제안했으나 근거 없는 산술 표시라 **계획서 추천은 안내 문구만**(Q-6). 존속주식 lot 자동 생성·자동 채움은 하지 않는다(`feedback_no_silent_apportion_fallback`) → **Q-6**.

### 2-5. 14개 동기화 지점 — 안 B 기준 (클라이언트 8 + API 6)

신규 필드 6종 + 토글 1종, **단건·lot 양 축** 각각.

| # | 지점 | 위치 | 할 일 |
|---|---|---|---|
| ① | 폼 상태 | `lib/stores/calc-wizard-stock-form-types.ts`(703줄) · `calc-wizard-stock-types.ts:213` | 신규 `*.types.ts`로 분리 권장 |
| ② | initial | `calc-wizard-stock-form.ts` · `createEmptyAcquisitionLot` | 토글 `false`, 나머지 `""` |
| ③ | normalize | `calc-wizard-stock-normalize.ts`(719줄) · `normalizeAcquisitionLots` | 구 sessionStorage·이력 복원에 필수(저장 복원은 zustand persist에 버전·migrate 없음 — normalize 하나로 단건·`savedItems`·이력 모두 닫힘, 별도 마이그레이션 불요). 헬퍼 파일 분리 |
| ④ | API 변환 | `lib/calc/stock-transfer-tax-api.ts`(**749줄 — 인라인 금지**) · `stock-transfer-tax-api-acquisition-lot.ts:49-51` | 신규 `stock-transfer-tax-api-split-acq.ts` + 호출 1줄, 술어 통과 ∧ 토글 ON일 때만 전송 |
| ⑤ | UI 위젯 | `SplitAcquisitionCostCard.tsx`(신규) · `Step2.tsx`(739줄) · `AcquisitionLotCard.tsx:279-286` | 호스트는 import+렌더만, hint 분기 정리 |
| ⑥ | 사이드바 | `StockSidebar.tsx:316-347` · `previewSplitAllocation` | 토글 ON이면 엔진 leaf 값 사용(안 쓰면 「그럴듯한 오답」) |
| ⑦ | 결과 카드 | `StockTransferTaxResultView.tsx`(740줄) | 엔진 echo 확장 후 신규 카드 + 호스트 1줄. 선택 출력 레지스트리·신고서 취득가액 행(`StockFilingFormAssetCostRows.ts:232`) 등록 위치는 **확인 필요**(V-5) |
| ⑧ | validate | `stock-transfer-tax-validate-step1.ts:484-490` · step2 · `stock-transfer-required-inputs.ts:113,147` | 토글 ON → 필수 4종(취득비용·보유·감소·교부주식수) 빈칸 차단, 감소≤보유, 교부>0 |
| ⑨⑩ | Zod enum/refine | `stock-transfer-tax-refines.ts:42,50` | enum 불변, refine만 추가(⑧과 같은 leaf) |
| ⑪ | acquisitionDate fallback | — | 영향 없음(날짜 신설 없음) |
| ⑫ | Zod 입력 객체 | `stock-transfer-tax-schema.ts` 단건·lot | **누락 시 침묵 stripping** — 금액 int nonnegative, 주식수 int positive |
| ⑬ | body spread | ④와 동일 | 단건·lot 모두 확인 |
| ⑭ | Route 매핑 | `lib/api/stock-transfer-engine-input.ts:52` | 신규 필드 매핑 |

(여기서 UI 시니어의 안 A/B/C는 Q-3의 선택지) 안 A라면 ⑨~⑭·⑦은 변경 0, ①~③·⑤·⑧만 남는다. 3중 패턴: 토글 기본값 `false`를 ②·③·⑤·④·⑧이 동일하게. 의제배당·교부금 빈칸 = 「없음」은 귀속이 명확해 자동 안분이 아니다(판정 메뉴 미입력=없음 선례, Q-5 동의 필요). 필수 4종은 빈칸이면 ⑧이 차단(자동 0 금지).

**추가 점검**: `Step1.tsx:104-116`(단건→분할 이관)·`:156-170`(`applySingleMode`)에 신규 필드 복사를 넣지 않으면 전환 시 입력 소실(현재 `preMergerAcquisitionDate`·`decedentAcquisitionDate`만 복사, `donor*` 미복사는 기존 갭).

**800줄 정책**(실측 `wc -l`): `stock-transfer-tax-api.ts` 749 · `Step2.tsx` 739 · `StockTransferTaxResultView.tsx` 740 · `calc-wizard-stock-normalize.ts` 719 · `calc-wizard-stock-form-types.ts` 703 — 호스트에는 1~3줄만, 로직은 신규 파일.

**결과 산식 표시**(한국어 풀어쓰기, `원` 접미·`floor` 금지): 「분할 전 주식 취득비용 × (감소한 주식수 ÷ 분할 전 보유 주식수) + 과세된 의제배당액 − 수령한 교부금 ÷ 분할로 교부받은 주식수 = 1주당 취득가액」. 중간값 echo는 엔진 확장 필요(`echo-field-pattern`). 인쇄는 `print-only-css-toggle`.

**E2E 후보**(`e2e/stock-acquisition-total-input.spec.ts` 구조): ①사례 재현(단건) + Network body 신규 필드 확인(⑫⑬⑭) ②필수 누락 차단 ③lot 경로(일반 매매 lot 혼합) ④단건↔분할 전환 이관 ⑤새로고침 복원 ⑥건 1 감자 hint + 사례 0.9 환산 주식수. 단위 anchor: ④ 토글 OFF 미전송·⑧↔⑫ 격자·사이드바.

### 2-6. 엔진 설계 (엔진 시니어 보고 + 직접 대조)

**산식(집행기준 안분 해석 포함)**: `감소분 취득비용 = floorDiv(분할 전 취득비용 × 감소 주식수, 분할 전 보유 주식수)` → `총금액 = 감소분 취득비용 + 의제배당(법인세법 §16①6호 금액) − 분할대가 중 금전 등` → `1주당 = 총금액 ÷ 교부받은 주식수`. 소멸분할은 감소 주식수 = 보유 주식수로 입력.
- **오버플로 실재**: `13,000,000,000 × 3,000,000 = 3.9e16 > 2^53`(안전정수 아님). 반드시 `safeMultiplyThenDivide`(`tax-utils.ts:312`) 사용 — 직접 `*` 금지. 직접 실측: `safeMultiplyThenDivide(13_000_000_000, 3_000_000, 5_000_000) / 1_000_000 = 7,800`(집행기준 사례 일치).
- **끝수 규칙은 법령 근거 미확인**: 사례는 나누어떨어지는 값뿐. 소령 §163①5호는 「나누어 계산한 가액」만 말한다. 기존 관행(1주당 floor — `lot-capital-adjustments.ts:125`·`stock-actual-acquisition.ts:42`)을 승계하되 **「확인 필요」 표기**하고 정책은 사용자 결정(Q-9). 감소분 총금액 자체의 원 미만 절사(`floorDiv`)도 같다.

**입력·결과 타입(제안)**: `SplitAcquisitionInput { preSplitTotalCost, preSplitShares, reducedShares, deliveredShares, deemedDividendAmount? = 0, cashReceived? = 0 }` → `SplitAcquisitionResult { reducedPartCost, totalCost, perShareCost, appliedRules }`. 필드: `StockTransferInput.splitAcquisition?`(단건) · `AcquisitionLot.splitAcquisition?`(lot). `acquisitionCause === "merger_split"` ∧ `acquisitionMode === "actual"`에서만 유효 — 환산·매매사례·감정 모드에서는 입력이 남아도 **inert**(`stock-actual-acquisition.ts:17-24`의 AT-8 사고와 같은 이유). 결과 echo `StockTransferResult.splitAcquisitionDetail?`(optional, `echo-field-pattern`). 합병은 모델이 달라(안분 없음) 같은 필드에 섞지 않는다.

**모듈**: `lib/tax-engine/stock-transfer/stock-split-acquisition.ts` — 무의존 leaf 순수 함수 `resolveSplitAcquisition()`(≈150줄, `stock-actual-acquisition.ts`가 모범).

**통합 지점 비교**

| 안 | 내용 | 평가 |
|---|---|---|
| 단순안 | 클라이언트가 1주당을 계산해 `perShareAcquisitionPrice`에 채움, 엔진 무변경 | 엔진 echo·appliedRules·서버 재현 없음, `useEffect` 금지로 onChange 기입만 가능 → 입력 근거 소실 |
| **엔진 per-share 관리안 (추천)** | 엔진 사전 단계가 `splitAcquisition`을 풀어 `perShareAcquisitionPrice`로 치환 + detail echo | 근거·appliedRules·결과 카드·validate 한곳 정합, lot 동일 함수 재사용. 14지점 전부 필요 |
| 총액만 산출안 | `acquisitionTotalPrice`(total 모드)로 흘림 | **불가** — total 모드는 「양도 주식수 해당 합계」라 교부분 전체 총액을 넣으면 부분 양도에서 틀림(`stock-actual-acquisition.ts:6-7`) |

- 단건: `stock-transfer-tax.ts` 취득가액 결정 전(`resolveAcquisitionBasis` 호출 앞)에서 치환, `acquisitionActualInputMode`를 `per_share`로 고정. **`stock-actual-acquisition.ts` leaf 한 곳에서 처리**하면 소비처 3곳(`stock-acquisition-basis.ts`·`exempt-informational-acquisition.ts`·`stock-carryover.ts`)이 동시 반영된다.
- lot: `stock-transfer-split-prepare.ts:35-40` `prepareSplitLots` 맨 앞(`applyPreDeemedToLots` 이전)에서 lot별 치환. 순서 = **분할 취득가액 → 의제취득일 → 자본조정 → 매칭**(V-4 해소 방향, 구현 시 anchor로 확인). `stock-acquisition-basis.ts`·`lot-allocation.ts:108`(기산점)은 불변.
- 3중 패턴: 미입력 필수 4종은 ⑧ 차단(자동 0 금지), `deemedDividendAmount`·`cashReceived`만 빈칸 = 0(해당 없음이 명확, 의제배당 0은 법령상 유효). ⑧↔⑫ 동일 조건.

**엔진 측 14지점 담당**: ① 폼 타입 · ② initial · ③ normalize · ④ API 변환(`stock-transfer-tax-api.ts:148` 근처 + `-acquisition-lot.ts:49`) · ⑧ validate(`validate-step2.ts` + `required-inputs.ts:113,147`: 필수 4종·양수·`reducedShares ≤ preSplitShares`·`deliveredShares ≥ 1`) · ⑨⑩ refine(`refines.ts:423` 근처) · ⑫ `splitAcquisitionSchema` 신설(**TypeScript 미감지**) · ⑬ body spread(`stock-transfer-tax-api.ts:652`) · ⑭ Route 매핑(`stock-transfer-engine-input.ts:179` 근처, Date 없음이라 `coerceDates` 불필요). ⑤⑥⑦은 UI 시니어(2-4·2-5).

**사전 anchor**: 집행기준 사례 → 7,800원(직접 확인 완료). 가산·차감 사례(+1,200,000,000 / −300,000,000 → 8,700)는 산식 동작 확인용이며 **법령 정답값 아님**. 나누어떨어지지 않는 사례는 끝수 규칙(Q-9) 확정 전 anchor 만들지 않는다.

**위험**: ①`C×D` 오버플로(위) ②건 1 → 건 2 순서 권장 — lot에서 `merger_split` lot이 자본조정과 겹치면 per-share 산출 후 희석이 이어지므로 건 1 정수화가 먼저 들어가야 anchor가 안정 ③단건 `capitalAdjustments`는 표시 전용인데 `splitAcquisition`과 함께 쓰면 `shareCount`(양도 주식수 vs 교부 주식수) 의미가 겹쳐 혼동 — UI 안내 필요(Q-7).

## 3. 사용자 결정 질문 (Q-n)

엔진·UI 시니어 보고를 합쳐 확정한 번호. 추천은 계획서 작성자의 잠정안이며 사용자 결정 전에는 구현에 들어가지 않는다.

| Q | 질문 | 추천 |
|---|---|---|
| Q-1 | 건 1과 건 2를 한 PR로 묶을지 | 건 1(결함 수정) **단독 PR 먼저**, 건 2는 후속 — lot 경로에서 `merger_split` lot이 자본조정과 겹치므로 건 1 정수화가 먼저 들어가야 건 2 anchor가 안정된다 |
| Q-2 | 범위: 인적분할(분할신설·분할합병 상대방 법인 주주)만 할지, 물적분할(분할법인이 신주를 받는 경우 — 주주 취득이 아니라 §163①5호 대상 여부 **확인 필요**)·합병(§163①4호, 안분 없는 다른 모델)을 넣을지. `merger_split`이 합병·분할 공용 한 값이라 합병 사용자가 토글을 켜도 막을 근거가 없다 | 분할(§163①5호)만 + 「합병·물적분할은 이 계산 대상이 아닙니다」 안내 문구. 합병은 후속 |
| Q-3 | 산출 위치: **엔진 per-share 관리안**(UI 안 B와 동일 — 엔진이 구조화 입력 6필드를 받아 산출·echo) vs 폼 보조계산 후 단가 칸 기입(안 A) vs 모달(안 C) | 엔진 관리안 — 결과 산식 검증·단일 소스·stale 없음. 대신 14지점 + lot 축 전부 필요(작업량 큼) |
| Q-4 | 소멸분할(분할법인 소멸)을 별도 모드로 둘지 | 별도 모드 없이 「감소 주식수 = 분할 전 보유 주식수」로 입력 |
| Q-5 | 의제배당액(법인세법 §16①6호 금액): 엔진이 분할대가·적격 여부로 **계산**할지 vs 사용자가 입력한 가산액만 받을지. 칸 노출 방식·빈칸 = 없음 동의 | **입력 가산액 + 차감 금전만**(계산하려면 분할대가·소령 §27①1호 나목·법인세법 §46 적격 판정까지 필요해 범위 폭증). 두 칸은 항상 노출, 빈칸 = 0(「해당 없음」이 명확). 필수 4종(취득비용·보유·감소·교부주식수)은 빈칸 차단 |
| Q-6 | 존속법인(A) 잔존 주식 단가(사례 2,000,000주 — 산술상 2,600원) | **수치 표시 안 함 — 안내 문구만.** §163①5호는 「분할로 취득하는 주식」만 규정하고 존속분 처리는 집행기준 본문·법령 어디서도 확인하지 못했다(UI 시니어는 참고 읽기 행을 제안했으나 근거 없는 산술 표시는 검증 기준 위반). 존속주식 lot 자동 생성도 하지 않는다(`feedback_no_silent_apportion_fallback`) |
| Q-7 | 건 1 UI: `ratio` 칸 FieldCard+hint(+`data-field`)만 vs 환산 미리보기·「감소 주식수 → 비율」 도우미까지. 그리고 **단건 모드** `shareCount`가 양도 주식수라 감자 전/후 중 무엇을 넣을지 화면에 없는 점(엔진은 `shareCount × (1±ratio)`를 표시·경고용으로만 계산) | hint + `data-field`만(미리보기·도우미는 별건). 단건 의미는 hint에 「표시 전용 — 세액에 영향 없음」을 명시 |
| Q-8 | 취득원인 모델링: 토글(「분할로 취득한 주식의 취득가액 계산」) vs 폼 전용 원인 `split` 분리 | 토글 — 기존 `merger_split` 저장값을 어느 쪽으로 보낼지 자동 분류할 수 없다 |
| Q-9 | **끝수·부분 양도**: 소령 §163①5호는 「나누어 계산한 가액」만 말해 절사/반올림 근거가 없다. 1주당 비정수가 나올 때 (가) 기존 관행대로 1주당 floor 후 양도 주식수 곱(최대 교부주식수 − 1원 오차, total 모드는 부분 양도에서 쓸 수 없음 — `stock-actual-acquisition.ts:6-7`) vs (나) 총액을 분수로 보존해 양도 주식수만큼 안분. 감소분 총금액(`floorDiv(C×D, B)`)의 원 미만 절사도 같은 문제 | (가) 기존 관행 승계 + 결과에 「끝수 처리」 확인 필요 표기. 나누어떨어지지 않는 anchor는 이 결정 전에 만들지 않음 |
| Q-10 | 건 1 `ratio` 한계: ⑧⑫에서 소수 자릿수를 10자리 이하로 제한할지(11자리 이상·비순환은 옛 float로 떨어짐), 감자 `ratio ≥ 1`을 ⑫(Zod)에도 둘지(현재 ⑧만 차단 — API 직호출 공백), 「감소·배정 주식수/보유 주식수」 정수쌍 입력(안 C)은 별도 PR로 미룰지 | 자릿수 제한 + ⑫ 감자 상한 보강은 건 1 PR에 포함, 정수쌍 입력은 별건 |

## 4. 작업 순서·검증 기준

**PR-1 — 건 1 (결함 수정)** · 예상 변경: 엔진 4줄 + import 1줄, 테스트, (Q-7 결정 시) UI hint
1. anchor 작성: 단건 10,000주·0.9 → 1,000주/50,000원, lot 500주 양도 → 취득가액 25,000,000·산출세액 2,500,000, lot 1,000주 전량 `specific`, 정수 % 격자(수정 전 113건 불일치) → **verify: 수정 전 실패 재현**
2. `stock-capital-adjustments.ts:92,97` · `lot-capital-adjustments.ts:91,99`를 `applyRatio`로 교체 → **verify: anchor 통과 + CA-1~CA-4 불변**
3. (Q-7·Q-10 결정 시) `CapitalAdjustmentsBlock` FieldCard hint·`data-field`, ⑧↔⑫ 보강 → verify: `npx vitest run __tests__/tax-engine/stock-transfer/ __tests__/calc/` + 브라우저 확인(Playwright)

**PR-2 — 건 2 (신규 기능)** · Q-1~Q-9 결정 후 착수
1. 법령 상수 3종 + `additions-transfer-decree.ts`에 §163①5호 verbatim 키워드 등록 → **verify: `npm run verify:legal`** (+ `legal-verification-coverage-complete` 게이트)
2. Pre-Do anchor: 집행기준 사례 7,800원(직접 확인 완료) → 설계 환류
3. 엔진: `stock-split-acquisition.ts` leaf → 단건(`stock-actual-acquisition.ts` 치환)·lot(`prepareSplitLots` 맨 앞) 통합 → verify: 엔진 단위 + 통합 anchor
4. 14지점(엔진 ①②③④⑧⑨⑩⑫⑬⑭ → UI ⑤⑥⑦) — ⑫⑬⑭ grep 자가 점검, ⑧↔⑫ 격자 정합 → verify: `ui-engine-sync-checker`
5. E2E(사례 재현 + Network body 신규 필드 · 필수 누락 차단 · lot 혼합 · 단건↔분할 전환 · 새로고침 복원) → 브라우저 수동 확인
6. 완료 점검: `bkit:gap-detector`(matchRate), `npm run check:pre-pr`

800줄 정책: `stock-transfer-tax-api.ts` 749 · `Step2.tsx` 739 · `StockTransferTaxResultView.tsx` 740 · `calc-wizard-stock-normalize.ts` 719 · `calc-wizard-stock-form-types.ts` 703 — 호스트에는 1~3줄만, 로직은 신규 파일.

## 5. 미검증 항목 (V-n)

| V | 항목 | 상태 |
|---|---|---|
| V-1 | 건 1이 세액에 미치는 영향 | **해소(엔진 시니어 probe)**: 단건 무영향·표시만, lot 세액 틀림(500주 2,495,000 vs 2,500,000 · 전량 `specific` 0원). PR-1 anchor에서 직접 재현해 고정 |
| V-2 | 97-163-9의 법령 근거 | **해소**: 소령 §163①5호 verbatim 직접 확인(§2-3). 집행기준 본문 자체는 MCP 미조회 — 사용자 제공본만 |
| V-3 | 분할 취득가액 끝수(절사/반올림) 근거 | 확인 필요 → Q-9 |
| V-4 | 단건·lot 통합 지점 | 해소 방향 제시(§2-6: `prepareSplitLots` 맨 앞 → 의제취득일 → 자본조정 → 매칭). 구현 anchor로 확인 |
| V-5 | 선택 출력 레지스트리·신고서 PDF 취득가액 행(`StockFilingFormAssetCostRows.ts:232`)에 신규 카드 등록 위치 | 확인 필요 |
| V-6 | 집행기준의 「감소 주식수 / 분할 전 보유 주식수」 안분 근거(법령상 단서는 §17②6호·법인세법 §16①6호 괄호 「소각 등으로 감소된 주식에 한정」), 존속주식 처리 | 확인 필요 |
| V-7 | 단건 자본조정 `shareCount` 의미 | 해소: 양도 주식수, 표시 전용(`stock-transfer-pr2-detail.ts:78-104`) → Q-7 |
| V-8 | `e2e/stock-transfer-split-capital.spec.ts`의 ratio 입력 방식 | 확인 필요 |
| V-9 | 단주 처리(주식수 floor 자체)의 법령 근거 | 확인 필요(엔진 주석에 없음) |
| V-10 | 분할합병(상대방 법인)·법인세법 §46 적격 요건, §163①5호 최초 신설 시기 | 확인 필요 |
| V-11 | `merger_split`의 의제취득일(1985.12.31. 이전) 판정이 신주 취득일/종전 취득일 중 무엇을 쓰는지(`stock-deemed-acquisition-date.ts`·`stock-pre-deemed-acquisition.ts`에 `merger` 참조 없음) | 확인 필요 |
| V-12 | 범위 밖 발견: `lot-capital-adjustments.ts:77,140`의 곱셈이 `safeMultiply` 아님(9.007e15 초과 입력), 세율 곱·지방소득세 `Math.floor(x * rate)`의 `applyRate` 규약 | 확인 필요(이번에 고치지 않음) |

## 6. 건 2 결정·구현 결과 (2026-12-12)

**사용자 결정**: Q-2~Q-9 전부 계획서 추천안대로(분할만·엔진 관리안·소멸분할은 감소=보유 입력·의제배당/교부금 입력·존속주식은 안내만·토글·끝수 1주당 floor + 확인 필요 표기). Q-10은 이번 범위 밖(미결정).

**구현 중 확정한 사항**
- lot의 「교부받은 주식수」는 lot 주식수 이상이면 된다(일부 양도 후 잔량 lot 허용). 교부분보다 많이 보유하는 경우만 ⑧·⑫·엔진이 막는다. 1주당 단가는 교부 전체 기준이다.
- 분할 취득은 실가 모드(`acquisitionMode === "actual"`)에서만 유효 — 단건·lot 엔진과 ⑫가 같은 게이트를 쓴다.
- V-5: 결과 카드는 기존 `calculation` 선택 출력 섹션 안이라 레지스트리 등록 불요. V-8: 감자 spec 셀렉터 유지(실행 통과).
- §17②6호 괄호 verbatim을 `TRANSFER.DIVIDEND_INCOME` 키워드로 등록(`verify:legal` 654건 통과).

**알려진 한계 (확인 필요)**
- 끝수 처리(감소분 취득비용·1주당 floor)의 법령 근거 미확인 — 끝수가 남으면 화면에 「확인 필요」 표기. 나누어떨어지지 않는 anchor는 없다.
- 집행기준 97-163-9 본문은 법제처 MCP로 조회되지 않음(사용자 제공본 + 소령 §163①5호 verbatim만 근거).
- 다종목 합산에서는 마지막 종목의 분할 취득 결과 카드만 표시(과세 증여재산 카드와 같은 한계, 화면에 「마지막 종목 기준」 안내 있음).
- 단건에서 양도 주식수가 교부받은 주식수를 넘어도 막지 않는다(카드 hint 「달라도 됩니다」, 법령 근거 확인 필요).
- 합병(§163①4호)·물적분할·존속법인 잔존 주식은 계산 대상 아님.
