# 동시증여 증여재산공제 안분 — 엔진 설계

> Plan: `docs/00-pm/gift-simultaneous-deduction-apportionment.plan.md`
> 법령: 상증법 §53·§53의2, 상증령 §46①2호, §47② (KoreanLaw 실측 검증)
> 범위: Phase 1 — §53 관계공제 안분(직계존속·직계비속). §53의2·기타친족·배우자는 Phase 2.

---

## 1. 케이스 인벤토리 (anchor 매핑)

| # | 케이스 | 현재 신고 V_cur(원) | simultaneousGifts | donorRelation | 잔여한도 | 기대 관계공제(원) |
|---|---|---|---|---|---|---|
| C1 | [이미지] 부모 신고 | 130,000,000 | `[{lineal_ascendant_adult, 70,000,000}]` | lineal_ascendant_adult | 50,000,000 | **32,500,000** |
| C2 | [이미지] 할아버지 신고 | 70,000,000 | `[{lineal_ascendant_adult, 130,000,000}]` | lineal_ascendant_adult | 50,000,000 | **17,500,000** |
| C3 | 직계비속 자녀A | 60,000,000 | `[{lineal_descendant, 40,000,000}]` | lineal_descendant | 50,000,000 | **30,000,000** |
| C4 | 직계비속 자녀B | 40,000,000 | `[{lineal_descendant, 60,000,000}]` | lineal_descendant | 50,000,000 | **20,000,000** |
| C5 | 미성년 부모 신고 | 130,000,000 | `[{lineal_ascendant_minor, 70,000,000}]` | lineal_ascendant_minor | 20,000,000 | **13,000,000** |
| C6 | 다른 한도그룹 비안분(부모+삼촌) | 부모 100,000,000 | `[{other_relative, 30,000,000}]` | lineal_ascendant_adult | 50,000,000 | **50,000,000** (삼촌은 donorRelation 불일치 → 분모 제외 → 안분 없음) |
| C7 | 한도 미구속(합<한도) | 20,000,000 | `[{lineal_ascendant_adult, 10,000,000}]` | lineal_ascendant_adult | 50,000,000 | **20,000,000** (안분액 50M×20/30=33.3M > V_cur → min 캡 → 전액) |
| C8 | 회귀(동시증여 없음) | 100,000,000 | `undefined` | lineal_ascendant_adult | 50,000,000 | **50,000,000** (기존 동작 불변) |
| C9 | 기사용공제 + 동시 — **확인필요** | 130,000,000 | `[{lineal_ascendant_adult, 70,000,000}]` | lineal_ascendant_adult | 50,000,000−priorUsed | (예규 검증 후 anchor 확정) |

> C1·C2 = Plan §2 트리거 동결. 원(KRW) 단위 `toBe()`.

---

## 2. 입력 타입 변경 (`types/inheritance-gift-deduction.types.ts:255`)

```ts
export interface GiftDeductionInput {
  donorRelation: DonorRelation;
  marriageExemption?: number;
  birthExemption?: number;
  priorUsedDeduction?: number;
  priorUsedMarriageBirthDeduction?: number;

  /**
   * §46①2호 동시증여 안분 — 같은 날 *다른 동일인 그룹*으로부터 받은 증여.
   * 각 항목 = 한 동일인 그룹의 합산 과세가액 + 그 그룹의 donorRelation.
   * 같은 동일인(부·모)은 현재 신고 grossGiftValue에 이미 합산 → 여기 넣지 않음.
   * 3-state: undefined=동시증여 없음 / []=ON 빈 / [...]=데이터.
   */
  simultaneousGifts?: Array<{ donorRelation: DonorRelation; taxableValue: number }>;
}
```

## 3. 결과 타입 변경 (`GiftDeductionResult` `:274`) — echo 필드

```ts
export interface GiftDeductionResult {
  relationDeduction: number;
  marriageBirthDeduction: number;
  totalDeduction: number;
  breakdown: CalculationStep[];
  appliedLaws: string[];

  /** §46②2호 안분 산출근거 — 동시증여 없을 땐 undefined(회귀 보존, echo-field-pattern) */
  apportionment?: {
    denominator: number;   // V_i + Σ(같은 donorRelation 동시 건의 합산 후 과세가액)  (H-1 번복 2026-12-01)
    currentTaxableValue: number; // V_i = 합산 후 증여세과세가액
    priorDeduction: number;      // D_i = min(P_i, 한도 − 기사용) — 합산 사전증여 때 받은 공제
    remainingLimit: number;      // R_i = max(0, 한도 − 기사용 − D_i)
    apportionedAmount: number;   // floor(R_i × V_i / denominator)
    binding: boolean;            // D_i + 안분액 < V_i → 안분 실효(true), 아니면 각자 전액(false)
  };
}
```

> **H-1 번복 (2026-12-01, 교재 방식)**: 종전 H-1은 안분 분자·분모를 금번 순 과세가액(`currentNetGiftValue`)으로 하고 `remaining = 한도 − 기사용` 전체를 안분했다(C9-fix anchor 25,000,000). 교재 해답(거주자 갑 — 모친·조모 동시증여 2026.3.1.)과 어긋나 규칙을 바꾼다.
>
> - 근거 법문: 상증령 §46①1호 「2이상의 증여가 그 증여시기를 달리하는 경우에는 2이상의 증여중 최초의 증여세과세가액에서부터 순차로 공제하는 방법」, 2호 「2이상의 증여가 동시에 있는 경우에는 각각의 증여세과세가액에 대하여 안분하여 공제하는 방법」(KoreanLaw MCP, 현행 MST 290845). 상증법 §47②(동일인 합산)·§53(10년 통산 한도).
> - 규칙: 건 i의 공제 = D_i + floor(R_i × V_i / ΣV), 캡 ≤ V_i. V_i = 합산 후 증여세과세가액(`grossGiftValue`), D_i = 이 건에 합산되는 사전증여 때 받은 공제 = min(P_i, max(0, 한도 − U_i)), P_i = `gross − currentNet`, U_i = `priorUsedDeduction`(이 건에 합산되지 않는 증여에서 받은 공제), R_i = max(0, 한도 − U_i − D_i).
> - 새 입력 필드 없음 — D_i는 기존 입력(합산 사전증여 금액·`priorUsedDeduction`)에서 도출. 14지점 동기화 불요. 단건 경로(`sameGroup.length === 0`)는 불변(교재 `D + min(R, V_cur)` ≡ 엔진 `min(한도 − U, V_합산)`).
> - 오케스트레이터(`gift-simultaneous.ts`): 피어 `taxableValue` = 피어의 `aggregatedGiftValue`(netCurrent > 0일 때만 — netCurrent를 echo하지 않는 2-스트림 특례 건은 종전처럼 안분 제외). §53의2 안분 분모용으로 `currentTaxableValue`(피어 금번 순 과세가액)를 함께 싣는다 — §53의2는 현행 유지(Q-1: 교재에 혼인·출산 동시증여 사례 없음, **확인 필요**).
> - U 입력은 사용자 책임: 같은 풀 건들의 R_i가 서로 다르면 `warnings`에 경고만 하고 값은 보정하지 않는다(자동 안분 fallback 금지, Q-2).
> - 교재 anchor: `__tests__/tax-engine/gift/simultaneous-textbook-prior-deduction.test.ts` — 모친 공제 31,250,000/과표 33,750,000/산출 3,375,000, 조모 공제 18,750,000/과표 16,250,000/결정 2,112,500(= 16,250,000 × 10% × 1.3).
> - 한계 ①: D_i는 도출값(min(P_i, 한도 − U_i)) — 사전증여 당시 수증자가 미성년이어서 한도가 2천만원이었던 경우처럼 당시 실제 공제와 다르면 **미지원(정확 입력 경로 없음)**. D_i + R_i는 늘 한도 − U_i라 어떤 U를 넣어도 정확한 값이 나오지 않는다. 정확히 지원하려면 D_i 직접 입력 필드가 있어야 한다.
> - **캡 초과분 재배분 (2026-12-01 사용자 결정)**: 캡(공제 ≤ V_i)에 걸려 남는 안분 몫은 같은 풀(같은 관계 한도를 공유하는 동시증여) 상대 건으로 재배분한다. 근거: §53 한도는 수증자 기준 10년 합계 — 한도를 다 쓰지 못하는 일을 막는다. **해석 근거는 확인 필요** — 상증령 §46①2호는 「안분」만 규정하고 캡 초과분의 재배분은 규정하지 않는다(breakdown 행 note에도 같은 표시).
>   - 정의(water-filling): 풀 구성원 i = (V_i, D_i, R_i), 여유 e_i = V_i − D_i. ① 활성 집합 A = 전원, 사용분 used = 0. ② 라운드마다 A의 각 건 몫 s_i = floor(max(0, R_i − used) × V_i / Σ_{A}V). ③ s_i > e_i인 건은 캡 — 몫 s_i를 그 라운드 값으로 확정하고 A에서 빼며 used += e_i(캡 건은 여유만큼만 실제로 쓴다). 같은 라운드의 캡 건은 동시에 확정(순서 무관). ④ 캡 건이 없으면 A의 몫을 확정하고 종료. 공제 = min(V_i, D_i + 확정 몫).
>   - R_i가 건마다 다를 때: 각 건 자기 R_i 기준으로 ②를 계산한다(used는 풀 공통). 이 경우 재배분은 U 입력 불일치 위에서의 값이라 정확성을 보장하지 않으며 `warnInconsistentRemainingLimit` 경고만 한다. 다만 풀 공통 used 때문에 후속 라운드 몫이 1차 몫보다 작아질 수 있어, 확정 몫은 **1차 몫 이상**으로 하한을 둔다(재배분액 ≥ 0 — 재배분 행은 늘 양수, 어떤 입력에서도 종전보다 공제가 줄지 않음). 반대 방향(상대 U 누락 → 한도 초과 사용)은 종전과 같이 경고만 한다.
>   - 입력: 피어의 D_j·R_j를 도출하려면 피어의 금번 순 과세가액(`currentTaxableValue`)과 기사용 공제 U_j(`simultaneousGifts[].priorUsedDeduction`, 오케스트레이터가 주입)가 둘 다 있어야 한다. 하나라도 없는 피어가 있으면 그 건은 재배분 없이 1차 안분만(종전 동작) — 직접 호출 단위 테스트 호환. API 입력 필드 아님(14지점 불요).
>   - 결과: `apportionment.apportionedAmount` = 1차 몫(종전 의미 유지), `apportionment.redistributedAmount` = 확정 몫 − 1차 몫(≠ 0일 때만), `binding` = D + 확정 몫 < V. breakdown 행: 순차 D + 동시증여 안분(1차) + **캡 초과분 재배분(양수)** + 과세가액 한도 적용(음수) = 증여재산공제 적용액.
>   - 예(한도 50M): 모친 금번 10M + 사전(부친) 20M (V=30M, U=0, D=20M, R=30M, 여유 10M) / 조모 10M (V=10M, U=20M, D=0, R=30M, 여유 10M). 1차 ΣV=40M — 모친 floor(30M×30/40)=22.5M > 10M 캡(초과 12.5M), 조모 7.5M. 모친 확정(used=10M) → 조모 R'=20M, 분모 10M → 20M > 10M 캡 → 조모 공제 10M·과표 0(종전 7.5M·과표 2.5M·산출 250,000+할증 75,000). 3건 연쇄 예(A·B·C, R=30M)는 `simultaneous-cap-redistribute.test.ts`.
>   - 불변: 캡이 안 걸리는 풀(교재 모친 31,250,000/조모 18,750,000 등)은 1차 안분 그대로. §53의2 혼인·출산 안분은 범위 밖 — 변경 없음.
>   - 남은 한계: 풀 구성원 판정(같은 donorRelation, 금번 순 과세가액 > 0)은 종전과 같다 — netCurrent를 echo하지 않는 2-스트림 특례 건은 풀에서 빠진다.
  - **남은 한계 ② — 혼인·출산공제(§53의2)와 합계 캡 (2026-12-02 사용자 결정: 현행 유지)**: 혼인·출산공제가 함께 있으면 건 i의 총공제는 합계 캡 min(관계공제 + 혼인·출산공제, 과세가액)으로 제한된다. 이 합계 캡에 걸려 줄어든 **관계공제(§53) 몫은 상대 건으로 재배분하지 않는다**(위 「캡 초과분 재배분」은 관계공제 단독 캡만 대상). 근거 확인 필요 — §53과 §53의2의 **적용 순서**(어느 공제를 먼저 쓰는지)에 대한 법령 확인이 끝나지 않았다. 현행 유지가 사용자 결정이며 구현 변경 없음.
    - 실측 예(2026-12-02 `calcSimultaneousGifts` probe): 모친 30M(혼인공제 1억 요청) · 조모 30M(U 0, 세대생략) 동시증여 → 모친 공제 30M(합계 캡)·과세표준 0, 조모 공제 25M·**과세표준 5M·산출세액 500,000 + 세대생략 할증 150,000**. 모친 건의 합계 캡에 걸려 쓰이지 못한 관계공제 한도는 조모 건으로 넘어가지 않는다(조모는 안분 몫 25M만 공제).

## 4. 알고리즘 (`calcRelationDeduction` 분기 — `gift-deductions.ts:58`)

```
입력: input(GiftDeductionInput), grossGiftValue(=V_i 합산 후), currentNetGiftValue
1. limit   = GIFT_DEDUCTION_LIMIT[input.donorRelation]
2. priorUsed = input.priorUsedDeduction ?? 0
3. remaining L' = max(0, limit − priorUsed)                 // 기존 동작
4. 안분 분기 (H-1 번복 2026-12-01 — 교재 방식):
   sameGroup = (input.simultaneousGifts ?? []).filter(g => g.donorRelation === input.donorRelation)
   if sameGroup.length === 0:
       relationDeduction = min(L', V_i)                      // ← C8 회귀 경로 (기존과 동일)
       apportionment = undefined
   else:
       P_i = max(0, V_i − currentNet);  D_i = min(P_i, L')    // §46①1호 순차 — 합산 사전증여 때 받은 공제
       R_i = L' − D_i                                         // 동시증여분에 안분할 잔여 한도
       denominator = V_i + Σ sameGroup.taxableValue           // taxableValue = 피어의 합산 후 과세가액
       apportioned = bigintFloorDiv(R_i * V_i, denominator)   // 정수 분수 연산, Math.round 금지, BigInt 경유
       relationDeduction = min(D_i + apportioned, V_i)        // 과세가액 캡(C7)
       binding = D_i + apportioned < V_i
       apportionment = { denominator, currentTaxableValue: V_i, priorDeduction: D_i, remainingLimit: R_i, apportionedAmount: apportioned, binding }
5. breakdown: 기존 4 step + (안분 시) "동시증여 안분(§46②2호)" step 추가 (lawRef: `legal-codes/inheritance-gift.ts`에 `GIFT.SIMULTANEOUS_APPORTIONMENT="상증령 §46①2호"` 신규 상수 — 문자열 리터럴 금지)
```

### 4-1. Phase 1 스코프 가드 (§53의2 미안분 — 침묵 과다공제 차단) — ⚠️ Phase 2(§9)에서 안분으로 대체됨
Phase 1은 §53 관계공제만 안분하고 **§53의2(혼인·출산공제 1억)는 미안분**이다. 직계존속 동시증여 + 혼인/출산공제가 동시에 걸리면 1억이 안분 없이 전액 공제되어 **법정(§46①) 위반 과다공제**가 침묵 발생한다. 2층 방어:
- **⑧ validation(차단 책임)**: `simultaneousGifts?.length` && (`marriageExemption||birthExemption`) 동시 충족 시 **입력 차단**. 순수 엔진은 throw하지 않음.
- **엔진(방어적)**: 위 조합 도달 시 `calcMarriageBirthDeduction`을 **미적용**(0)하고 `apportionment`에 `marriageBirthSkipped: true` 플래그 노출 → UI가 "혼인·출산공제는 동시증여 안분 미반영(Phase 2)" 표기.

Phase 2에서 `calcMarriageBirthDeduction` 동일 비율 안분으로 해소.

- **정수 연산**: `Math.floor(L' * V_cur / denominator)` — `L'·V_cur` 최대 5e7 × ~1e12 = 5e19 > `Number.MAX_SAFE_INTEGER`(9.007e15) 가능. **현실 한도(L' ≤ 6억) × 과세가액**이 안전범위 초과하면 BigInt(`safeMultiply`/`bigint-round-half-up`) 경유. Phase 1 직계 5천만 × 수십억은 5e7×1e10=5e17 > MAX_SAFE → **BigInt floor 필수**. (memory `feedback_safemul_decimal_apportion_precision`·`feedback_applyrate_fractional_rate_one_won_error`)
- **floor 잔액**: 신고별 독립 계산 → 흡수 불필요.
- **caller 무변경**: `calcGiftDeductions`(`:200`)는 `calcRelationDeduction`/`calcMarriageBirthDeduction` 반환을 조립만 — 시그니처 유지, `apportionment`는 result에 pass-through.

## 5. 산식 자기일관 anchor

- C1: floor(50,000,000 × 130,000,000 / 200,000,000) = floor(32,500,000) = 32,500,000.
- C2: floor(50,000,000 × 70,000,000 / 200,000,000) = floor(17,500,000) = 17,500,000.
- **C1 + C2 합 = 50,000,000 = 한도** (안분 합 = 한도, 정수 우연 일치). 일반 케이스는 floor로 합 ≤ 한도(각 납세자 독립).

## 6. 동기화 지점 (엔진측 + 14지점 연결)

| 지점 | 파일:위치 | 작업 |
|---|---|---|
| 엔진 input | `types/inheritance-gift-deduction.types.ts:255` | `simultaneousGifts?` 추가 |
| 엔진 result | `types/inheritance-gift-deduction.types.ts:274` | `apportionment?` echo 추가 |
| 산식 | `gift-deductions.ts:58` `calcRelationDeduction` | 안분 분기 + breakdown step |
| ④ API 변환 | `lib/calc/gift-api.ts:46` | `deductionInput.simultaneousGifts` 조립 |
| ⑫ Zod | `lib/validators/gift-aux-schemas.ts:13` | `simultaneousGifts` array schema (**유일 게이트** — Route 직접 캐스트) |
| ⑭ Route | `app/api/calc/gift/route.ts:64` | 직접 캐스트 — 변경 없음(Zod 통과분 자동) |
| ⑦ 결과 | 증여 결과 공제 카드 | `apportionment` 표시 |

## 7. 테스트 파일

- `__tests__/tax-engine/gift/simultaneous-apportionment.test.ts` (신규) — C1~C8 `toBe()`. C9는 예규 검증 후.
- 회귀: 기존 `__tests__/tax-engine/gift/*` 전체 — `simultaneousGifts` undefined 경로 불변(C8) 보장.

## 8. 미해결 / Do 결정 환류

1. **C9 순차(priorUsed)×동시 안분** — 잔여한도 안분 해석 예규 검증. H-1은 2026-12-01 교재 방식(§46①1호 순차 + 2호 안분)으로 번복 — 위 H-1 번복 절 참조(C9-fix anchor 기대값 25,000,000 → 50,000,000).
2. **R1 해소(Do 실측)**: 폼 `donor`는 단일 값(father/mother 택1) — 부+모 native 합산 입력 경로 없음. 그러나 `deriveDonorRelation("father")=deriveDonorRelation("mother")=lineal_ascendant_adult`이므로 **사용자가 한 부모 donor로 합산 과세가액(130,000,000)을 입력**하면 C1 성립. §47② 동일인 합산은 사용자가 값 합산으로 수행 — 현 폼 단일 donor 모델과 정합. **블로커 아님 → Phase 1 native 멀티입력 불요.**
3. **BigInt 경계** — `calcRelationDeduction`에서 `BigInt(L') * BigInt(V_cur) / BigInt(denominator)` 채택(양수 truncate=floor). `safeMultiply` 미사용(직접 BigInt). 확정.
4. **§53의2 가드(Phase 1) → 안분(Phase 2 §9)**: Phase 1의 가드(skipMarriageBirth·validation 차단·`marriageBirthSkipped` echo)는 **Phase 2에서 전부 제거**. `calcMarriageBirthDeduction`이 잔여 1억을 §53과 동일 비율 안분, echo는 `marriageBirthApportionedLimit`로 교체. anchor P2-1~P2-5 동결.

---

## 9. Phase 2 — §53의2 혼인·출산공제 안분 (가드 → 안분)

### 9-1. 법령 검증 (KoreanLaw 실측)
- **상증령 §46①** 본문: "법 제53조 **및 제53조의2**를 적용할 때 … 2이상의 증여가 동시에 있는 경우에는 각각의 증여세과세가액에 대하여 안분" → §53의2도 **§53과 동일 과세가액 비율 안분** (법문 직접 근거, 추정 아님).
- **상증법 §53의2①②**: "**직계존속으로부터** 혼인일/출생일 전후 2년 이내" → 직계존속 only. ③ 통산 1억.
- **window 자격 결론**: 동시증여 = **같은 날** → 혼인/출산 2년 window 자격이 모든 직계존속 동시증여에 동일 → **분모 = §53과 동일**(직계존속 동시 과세가액 합). **신규 입력 flag 불요.**
- **예규**: 국세청 해석 2건(2017 "감면분·과세분 동시증여 증여재산공제 적용방법") — 동시증여 안분 방법론 실무 확립. §53의2 특정 예규는 신설(2024) 후 부재 → 법문 직접 적용.

### 9-2. 산식 (`calcMarriageBirthDeduction` 안분 분기)
```
잔여 1억 한도 RemMB = max(0, 1억 − 통산기공제 priorUsedMB)
denominator = currentNet + Σ(같은 donorRelation 동시 과세가액)   // §53과 동일 분모
안분 RemMB' = floor( RemMB × currentNet / denominator )           // BigInt floor
combinedMax = min( 혼인+출산 declared, 안분 RemMB' )
deduction = min( combinedMax, grossGiftValue )                    // 과세가액 캡(합산)
```
- 동시증여(같은 그룹) 없으면 RemMB' = RemMB (회귀 — 기존 동작 보존).
- 직계존속 게이트(`isMarriageBirthEligibleRelation`) 그대로 — 안분도 직계존속만.

### 9-3. 변경
- `calcMarriageBirthDeduction`에 `simultaneousGifts`·`currentNetGiftValue` 인자 추가(끝 optional, 기본 grossGiftValue → 기존 positional 테스트 호환).
- `calcGiftDeductions`: **§53의2 가드(skipMarriageBirth) 제거** → MB에 안분 인자 전달. `apportionment.marriageBirthSkipped` 폐기, `marriageBirthApportionedLimit?` echo 추가.
- ⑧ validation: §53의2 차단 블록 **제거**.
- ⑦ 결과뷰: `marriageBirthSkipped` 문구 → 혼인공제 안분 표시.

### 9-4. anchor 매트릭스 (Phase 2)
| # | 케이스 | currentNet | 동시 | 혼인공제 | 기대 |
|---|---|---|---|---|---|
| P2-1 | 부모+조부모 동시, 혼인 1억 | 130M | 70M | 100M | §53 32.5M + §53의2 **65M** = total 97.5M |
| P2-2 | 조부모 신고 | 70M | 130M | 100M | §53 17.5M + §53의2 **35M** = 52.5M |
| P2-3 | 통산 차감: priorUsedMB 4천만 | 130M | 70M | 100M | RemMB 60M → 안분 floor(60M×130/200)=39M |
| P2-4 | 회귀(동시 없음) | 300M | — | 100M | §53의2 100M 전액(기존 불변) |
| P2-5 | 과세가액 캡 | 30M | 70M | 100M | min(안분, 30M) 캡 확인 |
| C-guard(개정) | Phase 1 [C-guard] | 130M | 70M | 100M | **MB 0→65M, skipped 폐기** |
