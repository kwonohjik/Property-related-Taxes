# 3차 증여(재차증여 체인) — §58 가산재산 marginal 산출세액·과표 + §57 한도 보정 계획서

> 산식 출처: **재재산-610(2007.5.23)** 3차 증여 계산사례 (조부→손자 세대생략). 구법 사례(3천만 공제·10% 신고공제·5년 cutoff)라 절대숫자 재현 아님 — **구조 메커니즘**을 현행법(10년·5천만·3%)으로 구현.
> 작성일: 2026-06-26 · 엔진: `gift-prior-aggregation.ts` + `gift-tax.ts` · 단일 PR
> 사용자 framing 확정: "구조 메커니즘(현행법)".

---

## 0. 문제 — 직전회차가 "그 자신의 사전증여"를 합산했던 재차증여 체인

현재 엔진은 §58 ⑭(가산재산 산출세액)·⑮ 분자(가산재산 과표)·§57 ⑩에 **`matched[0]`(직전회차)의 전체 합산값**(`computedTax`·`giftTaxBase`)을 사용한다.

- **2차 사례(사례 2)**: 직전=1차(단일·체인 없음) → `matched[0].computedTax`(231,000)=가산재산 산출세액, `matched[0].giftTaxBase`(970,000)=가산재산 과표. **정확**.
- **3차 사례(재재산-610)**: 직전=2차가 *그 자신의 사전증여(1차)*를 합산한 회차. 금번(3차) cutoff에서 1차가 탈락하면:
  - ⑭ = 2차⑦ − 1차⑦ = 348,000 − 231,000 = **117,000** (≠ 2차⑦ 348,000)
  - ⑤_prior 가산재산 과표 = 300,000 − 공제×300,000/400,000 = **277,500** (≠ 2차⑤ 1,270,000)
  - ⑨ 기할증 = 2차⑫ = 35,100 (탈락한 1차⑫ 미포함 — `Σ matched ⑫`가 이미 정확)

→ **현행 10년법에서도 발생**: 직전회차 사전증여가 *직전의 10년 내 · 금번의 10년 밖*일 때 (예: 1차 2013·2차 2020·3차 2024 → 1차 2013은 3차 2024의 10년 밖, 2차 2020의 10년 내).

## 1. 구조 메커니즘 (법개정 무관 — 재재산-610 산식)

```
가산재산 산출세액 ⑭   = matched[0].computedTax − Q.computedTax     (Q=금번 탈락한 직전회차의 직전 사전증여)
가산재산 과표 ⑤_prior = ⑤ × totalAmount / (totalAmount + netCurrent)  (= 가산재산 − 공제 안분) ※정정
한도 ⑮(§58)          = ⑦ × ⑤_prior / ⑤
한도 ⑩(§57)          = ⑦ × ⑤_prior / ⑤ × 할증율
⑯ = min(⑭, ⑮)  /  ⑨ = Σ matched ⑫ (현행 유지)
```

- `totalAmount` = Σ matched giftAmount = 가산재산(③) = 2차 현재가액(2차 giftAmount, 1차 미포함 — 1차 탈락).
- `netCurrent` = 금번 순증여가액.
- drop-out 없으면(2차 사례): ⑭=matched[0].computedTax, ⑤_prior=matched[0].giftTaxBase — **현행 100% 보존**.

> **※정정 각주 (2026-12-31, 사용자 결정 「교재 방식으로 수정해」 — 아래 2026-12-11 각주의 ⑤_prior 산식을 대체)**: 서일46014-10913(2003.7.11.)이
> 두 경우를 나눈다. ① 가산 행에 공제가 **적용됐으면** 그 공제를 뺀다(법규과-2208 · 재산세과-449 · 776). 적용된 공제 = max(직전 회차 공제 − 탈락 행
> 가액 합, 직전 회차 공제 − 탈락 회차 당시 공제). ② **적용되지 않았으면** `가산 가액 − min(직전 회차 공제, 금번 공제 × 가산/(가산 + 금번))`
> (교재 재재산-610 277,500 · 교재 사례4 · 재산세과-421 · 상속증여세과-366의 한도 포함). 네 자료와 2208·449·776 값이 모두 맞는다.
> 한도 인상으로 공제가 늘어난 사실관계(774·775)는 회신에 금액이 없어 확인 필요. 상속 쪽 산식은 바꾸지 않았다.
>
> **※정정 각주 (2026-12-11, RO2612 남은 별건 1 · 사용자 결정 K1)**: ⑤_prior 안분 산식은 법규과-2208(2026.8.25.) 을설로 바뀌었다 —
> `⑤_prior = min(⑤, max(0, matched[0].giftTaxBase − max(0, 탈락 행 가액 합 − 직전 회차 공제)))`,
> `직전 회차 공제 = (탈락 행 + 가산 행) 가액 합 − matched[0].giftTaxBase`(음수면 ⑧·⑫ 차단). 직전 회차 공제를 상증령 §46①1호대로
> 탈락 행부터 순차 배분하고 가산 행에 실제 적용된 몫만 뺀다(공제를 못 받은 가산 행은 가액 그대로). 위 교재 사례 A 277,500은
> 300,000으로, ⑩·⑮도 함께 바뀐다(`generation-skip-minor-40-aggregation.anchor.test.ts`). 재재산-610 원문은 KoreanLaw MCP에서
> 찾지 못했다(원문 미대조). 근거·해석례 대조: `lib/tax-engine/gift-prior-aggregation.ts` `resolveEffectivePriorAggregation` 헤더,
> 사례 anchor: `__tests__/calc/gift-58-2-dropout-2208.anchor.test.ts`. 사망 합산제외 분기(서일46014-11750)는 종전 안분 그대로.
> 탈락 행은 `collectDroppedSubPriors`로 전부 모은다(⑭는 가장 최근 1건 `findDroppedSubPrior` 그대로) — 산식은 대수적으로 min(직전 ⑤, 가산 가액 합)과 같아 탈락 행 가액은 공제 부호 판정에만 쓰인다(일부가 빠져도
> 공제가 0 이상이면 값은 같고, 음수가 되면 ⑧·⑫가 막는다). 증여 모드 이력 불러오기 카드 안내(`droppedSubPriorDates`)도 탈락 회차 전부를 알린다(별건 1 단계 2).
> 증여·상속 조합표(규칙 R1 = 공제 미적용 가산 행에 금번 공제 안분(10913 계열) · R2 = 공제 미적용 가산 행은 가액 그대로(2208) ×
> 「받은 공제」 정의 a = 직전 회차 신고 공제를 탈락 행부터 순차 배분 · s = 엔진 법정 한도 순차 재계산 · f = 입력된 회차별 신고 ⑤ 차이):
> 증여 §58② `resolveEffectivePriorAggregation` = R2 × a(이번 변경) · 상속 자동 도출 `derivePriorGiftTaxBase` = R2 × s ·
> 상속 기납부 자동값 `prior-gift-auto-tax.ts` = R1 × s · 상속 이력 불러오기 행 과세표준 `prior-gift-round-tax.ts` = R2 × f.
> 상속 쪽 셋은 상속세 §28②(서면4팀-916) 별도 조문이라 이번에 바꾸지 않았다(k12 probe 실측표: followupK1b).

## 2. drop-out 감지 (gift-prior-aggregation.ts)

`matched` 확정 후, priorGifts 중 다음을 만족하는 **가장 최근** prior Q를 탐색:
1. 금번 cutoff 탈락: `isBefore(Q.giftDate, boundary47)` (이미 matched 제외됨)
2. matched[0]의 10년 내: `!isBefore(Q.giftDate, subYears(matched[0].giftDate, 10))`
3. matched[0]보다 이전: `Q.giftDate < matched[0].giftDate`
4. 동일 donor 그룹 (matched와 동일 기준)

Q 존재 → `priorRoundHadDropout=true`, `marginalPriorComputedTax = matched[0].computedTax − Q.computedTax`.
Q 부재 → false, marginal=totalComputedTax (현행).

> **Phase 1 범위**: 3차(drop-out 1건). 4차+ 다중 drop-out은 "가장 최근 Q"로 근사 — 후속. SCOPE_OUT 명시.

## 3. PriorAggregationResult 확장 (신규 2필드)

```ts
/** 직전회차가 그 자신의 사전증여(금번 cutoff 탈락)를 합산했던 재차증여 체인 (재재산-610) */
priorRoundHadDropout: boolean;
/** drop-out 시 가산재산 산출세액 ⑭ = matched[0].computedTax − Q.computedTax. 아니면 totalComputedTax */
marginalPriorComputedTax: number;
```

## 4. gift-tax.ts 연결 (STEP 6.5 신규 — surcharge·credit 직전)

```ts
const effectivePriorAgg = priorAggregation.priorRoundHadDropout
  ? { ...priorAggregation,
      totalComputedTax: priorAggregation.marginalPriorComputedTax,
      priorAddedTaxBase: safeMultiplyThenDivide(taxBase, priorAggregation.totalAmount, priorAggregation.totalAmount + netCurrentGiftValue) }
  : priorAggregation;
```
- STEP 7 surcharge: `effectivePriorAgg` 전달 (⑩ marginal).
- STEP 8 credit: `priorGiftComputedTax: effectivePriorAgg.totalComputedTax`, `priorGiftAddedTaxBase: effectivePriorAgg.priorAddedTaxBase`.
- `priorGiftCreditDetail`(STEP 10)도 effectivePriorAgg 기준으로 echo (자기일관 — memory `feedback_engine_result_display_drift`).

> 2-스트림 경로(`gift-tax-two-stream.ts`)는 동일 패턴 미적용 — 특례 prior는 별개 스트림. SCOPE_OUT.

## 5. 14 동기화 지점

엔진 input/result **신규 필드 없음** — `PriorGift`의 기존 필드(`computedTax`·`giftTaxBase`·`giftDate`·`additionalGenerationSkipSurcharge`)만 사용. UI/Zod/API/validate **무변경**.
- ① ~ ⑭: 변경 없음 (기존 prior 입력 필드 재사용).
- ⑦ 결과 카드: `priorGiftCreditDetail`이 marginal 값 echo → `GenerationSkipSurchargeBreakdownCard`·`TaxCreditBreakdownCard` 자동 반영 (산식 표시 정합 확인만).
- **순수 엔진-내부 보정** → 동기화 부담 최소. PostToolUse ui-sync hook은 무시 (신규 필드 0).

## 6. Pre-Do anchor (현행법 합성 — 재재산-610 구조)

`__tests__/tax-engine/gift/three-round-prior-chain.test.ts`:
- 입력: 조부→손자, 1차(2013-01-01, 10억), 2차(2020-01-01, 3억), 3차(2024-01-01, 1억).
  - 1차·2차의 `computedTax`·`giftTaxBase`·`additionalGenerationSkipSurcharge`는 **probe로 현행 엔진 산출**(1차 standalone·2차 with 1차 prior — 기존 정확 경로) 후 priorGift 입력으로 동결.
- 3차 cutoff(2014)에서 1차(2013) 탈락 → drop-out 발동.
- **구조 anchor**(toBe):
  - `priorRoundHadDropout === true`
  - `marginalPriorComputedTax === 2차computedTax − 1차computedTax`
  - `priorGiftCreditDetail.priorComputedTax === marginal` (⑭)
  - `priorGiftCreditDetail.priorAddedTaxBase === ⑤ × 가산/(가산+순현재)` (⑤_prior 안분)
  - ⑯ = min(⑭, ⑮) / ⑨ = 2차⑫
- **무회귀 anchor**: 2차 사례(drop-out 없음) — 기존 값 불변(`priorRoundHadDropout===false`, ⑭=2차⑦).
- 실행 → **실패 캡처**(현행 엔진은 2차 전체값 사용).

## 7. 검증 (DoD)
- [ ] 3차 구조 anchor toBe (probe 동결값) + 2차 무회귀
- [ ] `npx tsc --noEmit` 0 / gift 전체 회귀 0 / 상속 회귀 0 (priorAggregation 공유)
- [ ] code-analyzer High/Medium 0
- [ ] 800줄 — gift-prior-aggregation.ts(189) 여유, gift-tax.ts(441) 여유

## 8. SCOPE_OUT
1. 4차+ 다중 drop-out (가장 최근 Q 근사).
2. 2-스트림(특례) 경로 marginal.
3. 구법 절대숫자 재현(3천만·10%·5년) — 현행 계산기 불필요.
4. 직전회차가 비-세대생략(donorGroup≠B)인 혼합 체인 — §58만, §57 무관(자동 처리).
