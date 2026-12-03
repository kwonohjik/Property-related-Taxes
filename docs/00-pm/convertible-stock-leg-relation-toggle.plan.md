# 전환주식(§39①3호) 시점별 특수관계 판정 — 계획서

- 작성일: 2026-12-03 · 상태: **Do 완료** — Q-1~Q-12 전건 권고안 승인(사용자 2026-12-03 「권고안대로」), 브랜치 `fix/cs-leg-relation-toggle`
- 기준 코드: 워크트리 `/Users/mynote/workspace/PRT-cs-low`, 브랜치 `fix/cs-low-danmok-required`, HEAD `9f79bbac9` (master `994d225cf` + 커밋 1건: 「전환주식 저가 나목 두 시점 입력 필수 · 특수관계인 칸 0 허용(공란만 차단)」). 이 문서의 file:line은 모두 이 HEAD에서 직접 읽어 확인했다.
- 실측: 이 문서의 금액은 모두 위 HEAD에서 `npx tsx`로 엔진을 직접 호출해 2026-12-03에 다시 실행한 값이다(probe: `/private/tmp/claude-501/-Users-mynote-workspace-Property-related-Taxes/a61d9fed-a2db-4573-af4d-520063e5f290/scratchpad/plan-probe/p.ts`, `p2.ts`). 아직 토글이 없으므로 「OFF」 금액은 **특수관계인 칸 0을 넣은 값**으로 쟀다. OFF의 기대 사유 문구는 새로 만드는 것이라 실측값이 없다.
- 입력 자료: 같은 날 수행한 읽기 전용 조사 3건(법령·엔진·UI)이다. 세 조사가 서로 다르게 판단한 곳은 §9에 모았다.

---

## 1. 배경과 사용자 결정

### 1.1 사용자 결정
> 특수관계를 시점마다 따로 판정하도록 구현

화면 모양은 다음과 같다(작업 지시에서 그대로 옮김).
- 전환 시점 카드와 발행 시점 카드에 각각 「이 시점에 특수관계 있음」 토글을 둔다. 기본값은 ON이다.
- OFF이면 그 시점의 특수관계 의존 이익을 0으로 계산한다.
- OFF이면 그 칸을 숨기고 필수에서 빼며, 엔진이 사유를 echo한다.

### 1.2 지금 이 결정이 필요한 이유 (실측)
- 엔진에는 「특수관계 있음/없음」 불리언이 없다. 특수관계는 수량 칸(`relatedAcquiredShares`·`ratioDenomShares`·`postIssueSubscriberRatio`)으로만 들어간다(`lib/tax-engine/gift-deemed/capital-increase.ts:217-222`, `:327-366`).
- HEAD 커밋 `9f79bbac9`는 「한 시점만 특수관계가 없는 경우」를 **특수관계인 칸 0**으로 표현하도록 0을 허용했다(`lib/calc/gift-deemed-validate.ts:430-436` 주석, `lib/validators/gift-deemed-input-required-refines.ts:69-79`).
- 그런데 0으로 표현하면 금액은 맞아도 **사유 문구가 틀린다**(§6 실측). 예를 들어 고가 나목의 발행 시점에 0을 넣으면 그 행 note는 「이익이 기준금액(증자후가 30%·3억) 미만」이 된다. 실제 원인은 특수관계 부재다.
- 또 0 표현은 동반 칸(분모·지분비율)이 없으면 깨진다(§6 A8·A9: 차감항이 오히려 부풀어 결과 0).

---

## 2. 법령 근거

원문은 법령 조사가 KoreanLaw MCP로 받은 본문을 그대로 옮긴 것이다(상증법 현행 MST 276123, 상증령 현행 MST 290845). 이 계획서를 쓰면서 MCP를 다시 부르지는 않았다. Do 단계에서 manifest에 키워드를 등록하고 `npm run verify:legal`을 돌리는 것으로 재확인한다(V-1).

### 2.1 「상증법」§39①3호
- 본문: 「제1호 및 제2호를 적용할 때 「상법」 제346조에 따른 종류주식(이하 이 호에서 "전환주식"이라 한다)을 발행한 경우: 발행 이후 다른 종류의 주식으로 전환함에 따라 얻은 다음 각 목의 구분에 따른 이익」
- 가목(저가): 「… 그 주식을 교부받은 자가 얻은 이익」
- 나목(고가): 「교부받았거나 교부받을 주식의 가액이 전환주식 발행 당시 전환주식의 가액보다 낮아짐으로써 **그 주식을 교부받은 자의 특수관계인이** 얻은 이익」

### 2.2 「상증령」§29②6호와 §29①2호
- §29②6호: 「법 제39조제1항제3호에 따른 이익: 가목에 따른 가액에서 나목에 따른 가액을 차감한 금액. 이 경우 그 금액이 영 이하인 경우에는 이익이 없는 것으로 본다.
  가. 전환주식을 다른 종류의 주식으로 전환함에 따라 교부받은 주식을 신주로 보아 제1호부터 제5호까지의 규정에 따라 계산한 이익
  나. 전환주식 발행 당시 제1호부터 제5호까지의 규정에 따라 계산한 이익」
- §29①2호: 「법 제39조제1항제3호에 해당하는 경우: 전환주식을 다른 종류의 주식으로 전환한 날」
- 엔진은 이 구조대로 두 시점을 각각 `calcCapitalIncreaseGift`로 계산하고 빼기만 한다(`lib/tax-engine/gift-deemed/convertible-stock.ts:77-99`).

### 2.3 시점별 산식에 들어 있는 특수관계 인자 (§29② 각 호 원문)
| 호 | 특수관계 인자 (원문) |
|---|---|
| 2호 다목 | 「신주인수자의 특수관계인의 실권주수」 |
| 3호 다목 | 「신주인수를 포기한 주주의 특수관계인이 인수한 실권주수」 |
| 4호 | 「신주인수를 포기한 주주의 특수관계인이 인수한 신주수」 |
| 5호 | 「신주를 배정받지 아니하거나 미달되게 배정받은 주주의 특수관계인이 인수한 신주수」 |

1호(저가 가·다·라목)에는 특수관계 인자가 없다.

### 2.4 부칙과 시기 게이트 (현행 엔진과 일치 — 이번 변경 대상 아님)
- 법률 제14388호 부칙 §5②: 「제39조제1항제3호의 개정규정은 이 법 시행 이후 신주를 발행하는 경우부터 적용한다.」 시행일은 2017.1.1.이다.
- 대통령령 제27835호 부칙 §2: 「이 영은 이 영 시행 이후 상속이 개시되거나 증여받는 분부터 적용한다.」 시행일은 2017.2.7.이다.
- 엔진 `convertibleStockEraExclusion`(`convertible-stock.ts:24-35`)이 이 두 날짜로 차단한다. 이 차단은 토글 분기보다 앞서므로 OFF여도 발행일·전환일 필수는 그대로다.

### 2.5 판정 기준시점 — 근거의 범위와 세 조사의 판단 차이
**문언에서 읽히는 것.** §29②6호 나목은 「전환주식 **발행 당시** 제1호부터 제5호까지의 규정에 따라 계산한 이익」이다. 그리고 2~5호 산식에는 위 표의 특수관계 인자가 들어 있다. 그래서 발행 시점 이익은 발행 당시의 사실(특수관계인이 인수한 주식수 포함)로 계산한다고 읽힌다. 가목도 「전환함에 따라 교부받은 주식을 신주로 보아」 계산하므로 전환 시점의 사실로 계산한다고 읽힌다.

**문언에 없는 것.** 「상증법」§2 10호, 「상증령」§2의2①, 「국세기본법 시행령」§1조의2는 관계의 **범위**만 정한다. 특수관계를 **어느 날 기준으로** 판정하는지는 원문에 없다(법령 조사 확인).

**세 조사의 판단이 다르다.**
| 조사 | 판단 |
|---|---|
| 법령 | 발행 시점은 발행 당시 특수관계로 계산한다고 문언상 읽을 수 있다. 다만 「확인 필요」로 둔다. |
| 엔진 | 시점별 판정은 조문이 명시한 규칙이 아니고 **사용자 결정**으로 구현한다. |
| UI | §29②6호 본문에 시점별 판정 문구는 없다. 이 기능은 **사용자 결정**에 근거한다. |

**문언이 한 가지로만 읽히지 않는 정황(법령 조사 기록).** 인접 조문 사건에서 판정 시점이 실제로 다투어졌다.
- 인천지방법원 2023구합55997(2024.7.5., 원고 승소, 1심): 「상증법」§40①2호 다목(전환사채)에서 「원고가 전환사채를 '인수할 당시'를 기준으로 … 인적 요건이 성립되어야」 한다고 판단했다. 과세관청은 전환권 행사 당시 기준을 주장했다. 이 결론은 §40 법문(「그 법인으로부터 전환사채 등을 인수·취득한 경우」)에 묶인 것이므로 §39①3호에 그대로 옮기지 않는다. 확정 여부는 확인하지 못했다(V-2).
- 서면-2022-상속증여-2863(2022.7.18.): 「조특법」§30의6의 최대주주 판정에서 「증여일 현재」로 판정했다. 다른 조문의 질문이다.
- §39①3호 심판례 조심2023서10122·조심2024서5765·조심2025중2797, 그리고 전주지법 2021구합2855는 특수관계 판정 시점을 쟁점으로 삼지 않았다(법령 조사가 요지·축약본을 확인).

**이 계획서의 정리.**
- 계산 규칙은 사용자 결정(시점별 판정)을 따른다. §29②6호 가·나목이 시점마다 1~5호 산식을 돌리라고 정하므로, 각 시점의 특수관계 인자를 그 시점 사실로 넣는 것과 충돌하지 않는다.
- 화면 고지 문구에는 메모리 정책 `feedback_clear_statute_needs_no_ruling`에 따라 「해석례를 찾지 못함」류 문장을 쓰지 않는다. 고지 문구를 둘지, 둔다면 어떤 수위로 쓸지는 Q-6이다.

---

## 3. 갈래별 토글 노출 표

`(direction, subType)`로 정해진다. 세 조사의 표가 일치한다.

| 방향 | 목 | §39① 원문(이익 귀속) | §29② | 특수관계 요건 | 토글 | OFF일 때 |
|---|---|---|---|---|---|---|
| 저가 | 가 실권주 재배정 | 1호 가목 「그 실권주를 배정받은 자가 … 얻은 이익」 | 1호 | 없음 | 숨김 | 해당 없음 |
| 저가 | 나 실권주 미배정 | 1호 나목 「그 신주 인수를 포기한 자의 **특수관계인이** 신주를 인수함으로써 얻은 이익」 | 2호 다목 | **있음** | 노출 | 그 시점 이익 0 |
| 저가 | 다 제3자 직접배정 | 1호 다목 「… 신주를 직접 배정 … 받음으로써 얻은 이익」 | 1호 | 없음 | 숨김 | 해당 없음 |
| 저가 | 라 초과배정 | 1호 라목 | 1호 | 없음 | 숨김 | 해당 없음 |
| 고가 | 가 | 2호 가목 「… **그의 특수관계인에 해당하는** 신주 인수 포기자가 얻은 이익」 | 3호 다목 | **있음** | 노출 | 0 |
| 고가 | 나 | 2호 나목 | 4호 | **있음** | 노출 | 0 |
| 고가 | 다 | 2호 다목 「… **그의 특수관계인인** 주주등이 얻은 이익」 | 5호 | **있음** | 노출 | 0 |
| 고가 | 라 | 2호 라목 | 5호 | **있음** | 노출 | 0 |

노출 술어는 `direction === "high" || (direction === "low" && subType === "no_realloc")`이다. 이 술어는 기존 코드의 다음 세 곳과 같은 값을 낸다(이 셋을 대조하는 테스트를 한 건 둔다, §7).
- `capitalRatioNeeds`(`lib/calc/gift-deemed-api.ts:71-74`)의 `needsRatio || needsLowDanmok`
- 폼(`components/calc/deemed-gift/convertible-stock-form.tsx:171-173`)의 `needsRatio || needsLowDanmok`
- cap-table의 `relationGateApplies = direction === "high" || hasForfeitProcessing`(`capital-increase-allocation.ts:108`, 법령 조사 인용 — 이 계획서에서 다시 읽지 않음)

⚠️ **두 시점의 `subType`이 다를 수 있다(실측).**
- Zod `convertibleStockSchema`(`lib/validators/gift-deemed-input.ts:367-386`)는 두 시점의 `direction` 혼합만 막는다. `subType` 혼합은 막지 않는다.
- 엔진 주석(`convertible-stock.ts:68-69`)도 「두 leg는 `direction`·`subType`이 서로 다를 수 있고」라고 적고 있다.
- probe에서 전환 시점은 고가 나목, 발행 시점은 고가 다목으로 직접 넣으면 2,667,000으로 그대로 계산됐다(MIX).
- 화면은 `csSubType` 한 칸이라 혼합을 만들 수 없다(`gift-deemed-api.ts:560-561`). 그러나 엔진·⑫의 술어는 **시점마다 그 시점의 `direction`·`subType`**으로 평가해야 한다.

---

## 4. 엔진 설계

### 4.1 두 설계안 — 엔진 조사와 UI 조사가 다르다 (Q-1)

| 항목 | 안 A (엔진 조사) | 안 B (UI 조사) |
|---|---|---|
| 와이어 필드 | `ConvertibleStockInput` 최상위 `relatedAtConversion?: boolean`, `relatedAtIssuance?: boolean` | 각 leg 안 `hasRelatedParty?: boolean` |
| 엔진 타입 | `gift-deemed-input-types.ts:425-430` `ConvertibleStockInput`에만 추가 | `CapitalIncreaseInput`(`:214-318`)에 추가 → 증자 단건 타입에도 생김 |
| Zod | `convertibleStockSchema`(`gift-deemed-input.ts:367-373`)에 optional boolean 둘 | 전환주식 전용 leg 스키마 `convertibleLegSchema = z.object({...capitalIncreaseShape, hasRelatedParty}).superRefine(refineCapitalIncrease)` 신설, `:371-372` 교체 |
| 0 처리 위치 | `convertible-stock.ts`: OFF이고 의존 갈래이면 그 leg의 `calcCapitalIncreaseGift` 호출을 **건너뛰고** 합성 결과(이익 0)를 쓴다 | `capital-increase.ts`: 저가 나목은 다목 주식수 0(`:243`), 고가는 가중값 0(`:333-339`, `:344-346`), 사유 교체 |
| 바뀌는 엔진 파일 | `convertible-stock.ts`(168줄)만 | `capital-increase.ts`(400줄, 증자 단건과 공유) |
| 증자 단건 영향 | 없음 | 타입에 필드가 생긴다. 단건 Zod는 strip하므로 API로는 도달하지 않는다 |

**사실관계로 본 차이**
1. **산출근거 손실 여부.** 안 A는 OFF leg를 계산하지 않아 그 leg의 하위 breakdown이 없다. 하지만 전환주식 결과는 원래 leg의 **금액과 `exclusionReason`만** 행으로 옮긴다(`convertible-stock.ts:113-124`). 하위 breakdown은 지금도 화면에 나가지 않는다. 그래서 안 A에서 사라지는 표시값은 없다.
2. **공모 제외와의 사유 우선순위.** 실측(p2.ts): 상장 + 전환 시점 `allocationMethod: "public_offering"`이면, 특수관계인 칸이 5,000이든 0이든 전환 행 note는 「주권상장법인의 유가증권 모집방법 배정 — §39① 적용 제외 …」다. `publicOfferingExcluded`가 `capital-increase.ts:293`·`:386`에서 산식 뒤에 결과를 덮기 때문이다.
   - 안 B(엔진 내부 처리)는 이 순서를 그대로 물려받는다. 사유는 공모 제외가 이긴다.
   - 안 A(호출 건너뜀)는 OFF가 먼저라 사유가 「특수관계 없음」이 된다.
   - 금액은 어느 쪽이든 0이다. 어느 사유를 우선할지는 Q-7이다.
3. **plumbing.** 안 B는 leg spread(`convertible-stock.ts:78`, `:93`)로 플래그가 하위 호출까지 자동 도달한다. 안 A는 최상위 필드라 spread와 무관하고, `convertible-stock.ts`에서 직접 읽는다.
4. **공용 shape 오염.** 두 조사 모두 `capitalIncreaseShape`(`gift-deemed-input.ts:207-251`, 증자 단건 `:313-315`와 전환주식 `:318` 공용)에는 넣지 말자고 한다. 이 점은 일치한다.

**권고(사용자 확정 전): 안 A.**
- 증자 단건과 공유하는 `capital-increase.ts`·`CapitalIncreaseInput`·`capitalIncreaseShape`를 건드리지 않는다.
- 위 1번 실측대로 표시 손실이 없다.
- 0을 수량 칸으로 흉내 내지 않으므로 A8·A9의 부풀림이 구조적으로 생기지 않는다.
- 단점: 공모 제외보다 「특수관계 없음」 사유가 먼저 나온다. Q-7에서 공모 제외를 우선하기로 하면, 합성 leg 분기 전에 `publicOfferingExcluded` 상당의 판정을 해야 한다. 이 함수는 `capital-increase.ts:103`의 비공개(non-export) 함수라 export가 필요하다(확인 사실).

### 4.2 단일 소스 술어 — 위치도 두 조사가 다르다 (Q-2)
- 엔진 조사: `capitalBranchNeedsRelatedParty(direction, subType)`를 `lib/tax-engine/gift-deemed/capital-helpers.ts`(144줄)에 둔다.
- UI 조사: `convertibleStockLegDependsOnRelatedParty(direction, subType)`를 `lib/validators/gift-deemed-required-gates.ts:52` 옆(54줄 파일)에 둔다.
- 권고:
  - 안 A이면 **엔진이 이 술어를 쓴다**. 그래서 엔진 쪽(`capital-helpers.ts`)에 두고 ④·⑤·⑧·⑫가 import한다(skill `single-source-engine-helper`, 엔진→validators 역의존 회피).
  - 기본값은 엔진과 같게 `direction ?? "low"`, `subType ?? "forfeited_realloc"`로 한다(`convertible-stock.ts:105`, `gift-deemed-input-required-refines.ts:69`와 같은 기본값).
- 기존 `capitalRatioNeeds`(`gift-deemed-api.ts:71`)와 `convertibleStockNeedsRatioInputs`(`gift-deemed-required-gates.ts:52`)를 새 술어로 위임할지는 이번 범위 밖으로 둔다. `capitalRatioNeeds`는 증자 단건 경로도 쓰므로 위임하면 그 경로가 함께 움직인다. 일치는 대조 테스트로만 고정한다.

### 4.3 산식 (안 A 기준)
```
conversion = (relatedAtConversion === false && needsRelated(atConversion)) ? noRelatedPartyLeg("conversion", atConversion) : calcCapitalIncreaseGift({...현행})
issuance   = (relatedAtIssuance   === false && needsRelated(atIssuance))   ? noRelatedPartyLeg("issuance",   atIssuance)   : calcCapitalIncreaseGift({...현행})
raw = conversion.deemedGiftValue − issuance.deemedGiftValue   // 현행 :98-99 그대로
```
- 플래그 해석: `=== false`만 OFF이고, 미입력(`undefined`)은 ON이다. 기존 이력과 기존 API 호출이 그대로 동작한다.
- `noRelatedPartyLeg`는 `deemedGiftValue: 0`, `applied: false`, `exclusionReason: <시점> 시점 특수관계 없음 — 이 시점 이익 0 (<조문 상수>)`를 돌려준다.
- 비의존 갈래(저가 가·다·라목)에서 `false`가 와도 무시한다. 폼에 `false`가 남은 채 목을 바꾼 경우다. 400으로 막을지는 Q-5다.
- 영리법인(`:65-66`)과 §4의2④(`:73`) 게이트는 leg 입력·최상위 입력으로 판정하고 합성 여부와 무관하다. 시기 게이트(`:47`)가 먼저 적용되는 것도 바뀌지 않는다.
- 정수·절사·Date 규칙: 새 산식이 없다. 0을 대입하고 기존 뺄셈을 쓸 뿐이다.

### 4.4 echo
- 결과 타입은 늘리지 않는다. 시점 사유는 기존 breakdown 행 note로 나간다(`convertible-stock.ts:117`, `:123`이 leg `exclusionReason`을 note로 옮긴다).
- ⑦ `DeemedGiftResultView.tsx:103-107`은 note를 범용으로 그리고, `:627-632`는 최상위 `exclusionReason`을 「증여세 미적용: …」으로 그린다. 그래서 렌더 코드는 바꾸지 않는다.
- **최상위 사유.** 전환 시점이 OFF이면 지금 경로는 `:161`의 일반 문구 「전환후 이익이 발행당시 이익 이하 — 추가 이익 없음」을 낸다(실측 A3·E3). 엔진 조사와 UI 조사 모두 이 경우 「전환 시점 특수관계 없음」 사유를 우선하자고 권한다. 두 조사가 일치하지만 문구와 범위는 Q-4에서 확정한다.
- `thresholdEcho`에 `conversionRelatedOff`/`issuanceRelatedOff`를 얹을지(엔진 조사 §4.5)는 note만으로 충분한지에 달려 있다. 권고는 얹지 않는 것이다. 근거: ⑦이 이 값을 읽는 코드가 없다.

### 4.5 법령 상수와 manifest
- 사유 문구의 조문은 `lib/tax-engine/legal-codes/inheritance-gift.ts`(684줄)의 `GIFT.*` 상수로 넣는다(리터럴 금지). 후보는 두 가지다.
  - 저가 나목: 상증법 §39①1호 나목 · 상증령 §29②2호 다목
  - 고가: 상증법 §39①2호 · 상증령 §29②3호 다목·4호·5호
  - 이 파일은 684줄이라 +4~6줄로 700 이내에 머문다.
- 커버리지 게이트의 비교 단위는 **조**다(`additions-inheritance-decree.ts:103-105` 주석 「커버리지 비교 단위가 **조**라」). `상증법 §39`(`INH.GIFT_DEEMED_CAPITAL_INCREASE`, `additions-inheritance.ts:283`)와 `상증령 §29`(`INH_DECREE.CAPITAL_INCREASE_GAIN`, `additions-inheritance-decree.ts:101`)는 이미 등록돼 있다. 그래서 새 상수로 커버리지 게이트가 실패하지는 않을 것으로 보지만, Do에서 `__tests__/lib/legal-verification-coverage-complete.test.ts`를 실행해 확인한다(V-3).
- 감시 키워드를 추가한다.
  - 상증법 §39: 2호 가목 「그의 특수관계인에 해당하는 신주 인수 포기자가 얻은 이익」, 3호 나목 「그 주식을 교부받은 자의 특수관계인이 얻은 이익」. 현재는 1호 나목 문언만 등록돼 있다(`additions-inheritance.ts:295`).
  - 상증령 §29: 2호 다목·4호·5호 문구. 법령 조사에 따르면 4·5호 문구는 박스 표 안에서 줄바꿈으로 쪼개져 있어, verbatim 일치를 `npm run verify:legal`로 실측해야 한다(V-4).

---

## 5. 14개 동기화 지점 변경 표 (안 A 기준 · 안 B 차이는 비고)

필드 이름도 두 조사가 다르다. 폼은 `csConvHasRelated`(엔진 조사)와 `csConvHasRelatedParty`(UI 조사)로 갈렸다. 아래는 `csConvHasRelatedParty`/`csIssueHasRelatedParty`로 적고 Q-3에서 확정한다.

| # | 지점 | 파일:현행 라인 (HEAD 확인) | 변경 |
|---|---|---|---|
| ① | 폼 상태 | `components/calc/deemed-gift/deemed-form-state.ts:255-287` (전환 `:257-268`, 발행 `:269-281`) | `csConvHasRelatedParty: boolean`, `csIssueHasRelatedParty: boolean` 추가 |
| ② | initial | 같은 파일 `:464-493` | 둘 다 `true` |
| ③ | normalize | 별도 함수 없음. `DeemedGiftCalculator.tsx:36-47`의 이력 재개가 `setForm({ ...INITIAL_DEEMED, ...parsed })`(`:45`) | 코드 변경 0. 구 이력(키 없음)에는 initial의 `true`가 채워진다. 이 동작은 anchor로 고정한다(§7 T-8). ※ 법령 조사는 ③ 위치를 「찾지 못함」으로 남겼으나, 이 계획서에서 `:45`를 직접 확인했다 |
| ④ | API 변환 | `lib/calc/gift-deemed-api.ts:554-600` (`side()` `:558-587`, 반환 `:588-598`) | 반환 객체 최상위에 `relatedAtConversion`/`relatedAtIssuance`를 싣는다. 의존 갈래이고 플래그가 `false`일 때만 `false`, 그 밖은 생략. OFF leg는 `relatedAcquiredShares`(`:569`)·`ratioDenomShares`(`:570`)·`equalIssueShares`(`:571-572`)·`postIssueSubscriberRatio`(`:573-576`)를 `undefined`로 보낸다. 이유: 숨겨진 stale 값이 ⑫ `refineCapitalIncrease`의 분자≤분모(`gift-deemed-input.ts:274-280`)·나목 하한(`:284-297`)에 걸려 400이 날 수 있다. (안 B: leg 안에 `hasRelatedParty: false`) |
| ⑤ | UI 위젯 | `components/calc/deemed-gift/convertible-stock-form.tsx` — `CsKeys` `:20-35`, 특수관계 칸 `:151-164`, 시점 카드 호출 `:203-266`(전환 `CsNumericSection` tone sky, 발행 tone amber) | `CsKeys`에 `hasRelatedParty` 추가. `:151-164`의 `needsRatio`·`needsLowDanmok` 두 블록을 `ToggleCard`의 children으로 감싼다. ToggleCard는 `checked`일 때만 children을 펼치므로 OFF에서 숨김과 tone 유지가 한 번에 된다(상장 토글 `:126-150`과 같은 패턴). 비의존 갈래에서는 토글을 렌더하지 않는다(안내 문구는 Q-8). 숨긴 값은 지우지 않는다(useEffect→store 미러링 없음, 핸들러에서 `set()` 한 번). 333줄 → 약 370줄 |
| ⑥ | 사이드바 | `DeemedGiftCalculator.tsx:143-165` `deemed-summary-card` | **해당 없음.** 요약 카드는 유형 라벨·법조·증여일만 보여 주고 합계가 없다(직접 확인). ※ 엔진 조사는 「확인 필요」로 남겼고, 이 계획서에서 확인했다 |
| ⑦ | 결과 카드 | `components/calc/results/DeemedGiftResultView.tsx:103-107`(note), `:627-632`(최상위 사유) | 렌더 코드 변경 0. 문구는 엔진이 낸다. anchor·E2E로 표시를 확인한다 |
| ⑧ | validate | `lib/calc/gift-deemed-validate.ts:421-446`(고가 블록), `:448-456`(저가 나목 루프) | 고가 블록을 시점별 조건으로 나눈다. OFF 시점은 분모 >0, 분자 공란, 분자≤분모, 고가 나목 하한(`:439-444`)을 모두 건너뛴다. 기존 메시지와 순서는 유지한다(D-1~D-9 문구 회귀 방지). 저가 나목 루프는 `[leg, k, has]`로 바꾸고 OFF면 `lowDanmokInputError`를 건너뛴다. 조건은 §4.2 단일 술어 && 플래그다. 510줄 → 약 535줄 |
| ⑨ | Zod enum 메인 | — | 해당 없음(enum 변경 없음) |
| ⑩ | Zod enum 컴패니언 | — | 해당 없음 |
| ⑪ | acquisitionDate fallback | — | 해당 없음(양도세 전용) |
| ⑫ | Zod 입력 객체 | `lib/validators/gift-deemed-input.ts:367-373` `convertibleStockSchema` · 필수 refine `lib/validators/gift-deemed-input-required-refines.ts:60-81` | `relatedAtConversion`/`relatedAtIssuance: z.boolean().optional()` 추가(안 B는 전용 leg 스키마). 빠뜨리면 기본 strip으로 조용히 사라진다. 필수 refine의 leg 루프(`:63-80`)에서 그 시점이 OFF이고 의존 갈래이면 저가 나목 3축(`:69-74`)과 고가 분모·분자(`:75-79`)를 건너뛴다. `forfeitedShares` 필수(`:67`)와 `preIssueShares`·`issuedShares`의 `.positive()`(`gift-deemed-input.ts:218`, `:223`)는 그대로다(Q-9 범위 (가) 기준). 683줄 → 약 686줄 |
| ⑬ | body | `DeemedGiftCalculator.tsx:76-80` — `JSON.stringify(buildDeemedGiftInput(form))` | 코드 변경 0. ④ 결과가 그대로 body다. Network 탭에서 `relatedAtIssuance:false` 등을 확인한다 |
| ⑭ | Route 매핑 | `app/api/calc/gift-deemed/route.ts:60-67` — `parsed.data`를 `calcDeemedGift`로 그대로 넘김 · `lib/tax-engine/gift-deemed/router.ts:101` | 코드 변경 0. 필드 단위 매핑이 없고, 새 필드는 Date가 아니다 |
| 엔진 | 타입·산식 | `gift-deemed-input-types.ts:425-430` · `convertible-stock.ts:77-97`, `:161` · `capital-helpers.ts` | §4.1~§4.4 |
| 법령 | 상수·manifest | `legal-codes/inheritance-gift.ts`, `manifest/additions-inheritance.ts:283-`, `manifest/additions-inheritance-decree.ts:101-` | §4.5 |

**3중 패턴 표** (skill `mirror-pattern` — 기본값 ON이 모든 층에서 같아야 한다)
| 층 | 표현 |
|---|---|
| ⑤ 표시 | `checked={form[keys.hasRelatedParty] !== false}` |
| ④ API | `needsRelated && flag === false ? false : undefined` |
| ⑧ validate | `!(needsRelated && flag === false)`일 때만 특수관계 칸을 요구 |
| ⑫ Zod | `!(needsRelated(leg) && 최상위플래그 === false)`일 때만 요구 |
| 엔진 | `flag === false && needsRelated(leg)`일 때만 합성 leg |

---

## 6. Pre-Do anchor 후보 (기대값 실측 근거)

공통 날짜: 전환일(증여일) 2025-03-15, 발행일 2017-03-02. 「현재(rel=0)」 열은 HEAD에서 특수관계인 칸에 0을 넣어 잰 값이다. 「OFF 기대」 금액은 그 값과 같아야 하고, 사유는 새 문구여야 한다.

입력 묶음
- **고가 나목 hn**: 증자 전 1주당 평가액 10,000, 증자 전 주식수 100,000, 증자 주식수 50,000, 실권주 10,000, 분모 60,000. 인수가는 전환 20,000·발행 16,000이고, 분자는 6,000/6,000이다.
- **저가 나목 ln**: 평가액 20,000, 증자 전 주식수 100,000, 증자 주식수·실권주·균등증자 주식수 각 100,000, 지분비율 1/2. 인수가는 전환 10,000·발행 10,500이고, 분자는 1,000/1,000이다.
- **고가 가목 hg**: hn과 같되 분모 50,000. 인수가는 전환 14,000·발행 12,000이고, 분자는 5,000/5,000이다.
- **저가 가목 lg**: ln에서 균등증자 주식수와 지분비율을 뺐다. 인수가는 전환 10,000·발행 15,000이다.
- **고가 다목 ht**(UI 조사 E 시나리오): hg와 같되 인수가는 전환 30,000·발행 25,000이다.

| ID | 케이스 | 실측 (HEAD) | OFF 기대 |
|---|---|---|---|
| A1 | hn 두 시점 ON | **2,667,000** (전환 6,667,000 − 발행 4,000,000) | 플래그 미입력 = `true` 명시, deepEqual (하위호환) |
| A2 | hn 발행 OFF | rel=0: **6,667,000**, 발행 행 note 「이익이 기준금액(증자후가 30%·3억) 미만」 | 6,667,000, 발행 행 note = 발행 시점 특수관계 없음 사유 |
| A3 | hn 전환 OFF | rel=0: **0**, 최상위 「전환후 이익이 발행당시 이익 이하 — 추가 이익 없음」, 전환 행 note 「…기준금액… 미만」 | 0, 전환 행 note와 최상위 사유 = 전환 시점 특수관계 없음 (Q-4) |
| A4 | ln ON/ON · 발행 OFF · 전환 OFF | **125,000** (2,500,000 − 2,375,000) / rel=0: **2,500,000** / rel=0: **0** | 125,000 / 2,500,000 / 0 |
| A5 | hg ON/ON · 발행 OFF · 전환 OFF | **1,333,000** (2,667,000 − 1,334,000) / rel=0: **2,667,000**(발행 note 「인수가가 증자후가 이하 — 이익 없음」) / rel=0: **0** | 1,333,000 / 2,667,000 / 0 |
| A6 | lg (비의존 갈래) 두 시점 OFF | **250,000,000** (500,000,000 − 250,000,000). 발행 rel=0도 250,000,000 | 250,000,000 불변 — OFF 무시 |
| A7 | hn 두 시점 OFF | (조합 미실측) | 0, 두 행 모두 사유 note |
| A8 | ln 발행 OFF, 지분비율 미입력(직접 API) | rel=0 + 비율 없음: **0** — 발행 행이 **475,000,000**으로 부풀어 전체 0 (`danmokShares` fallback `capital-increase.ts:220`) | 2,500,000 — 플래그 방식은 이 부풀림이 없음을 고정 |
| A9 | hg 발행 OFF, 분모 미입력(직접 API) | rel=0 + 분모 없음: **0** — 발행 행 **13,340,000**(가중 1.0, `:333-336`) | 2,667,000 |
| A10 | ht ON/ON · 발행 OFF · 전환 OFF | **3,334,000** (13,334,000 − 10,000,000) / rel=0: **13,334,000**(발행 note 「특수관계인 인수 이익 없음」) / rel=0: **0** | 3,334,000 / 13,334,000 / 0 |
| A11 | 상장 + 전환 시점 공모 배정 + 전환 OFF | rel=5,000·0 모두 **0**, 전환 note 「주권상장법인의 유가증권 모집방법 배정 — §39① 적용 제외 …」 | 0 · 사유는 Q-7 결정에 따름 |
| A12 | 영리법인 수증자 + 발행 OFF | (미실측) | `excluded()` 경로(`convertible-stock.ts:144-149`). `thresholdEcho.gain`은 발행 0 반영값 |
| A13 | subType 혼합(직접 API: 전환 고가 나목·발행 고가 다목) | **2,667,000** (Zod가 막지 않음) | 시점별 술어가 각 leg의 subType으로 판정됨을 고정 |
| H1 | 술어 8조합 | — | §3 표. `capitalRatioNeeds`·폼 술어와 일치 대조 |

A1~A6·A8~A11·A13은 이 계획서 작성 중에 실측했다. 엔진·UI 조사의 probe 값과 모두 일치한다. A7·A12는 Do의 Pre-Do anchor 단계에서 처음 잰다(V-5).

**Pre-Do 순서**: A2·A3(고가 나목)과 A8(플래그가 rel=0 fallback 함정을 피하는지)을 먼저 써서 빨강을 확인하고, 그 뒤 엔진 구현에 들어간다(skill `pre-do-anchor-verification`).

---

## 7. 테스트·E2E

### 7.1 단위·anchor
- **엔진**: A1~A13을 새 파일 `__tests__/tax-engine/gift-deemed/convertible-stock-leg-relation.anchor.test.ts`에 둔다. 기존 `convertible-stock-anchor.test.ts`·`convertible-stock-era-14388.anchor.test.ts`·`convertible-stock-underwriter-price.anchor.test.tsx`는 수정 없이 통과해야 한다(플래그 미입력 = ON).
- **⑧**: `__tests__/lib/calc/ig-ui-g3-validate.anchor.test.ts`의 D-1~D-9 기존 단언을 유지하고 OFF 케이스를 추가한다. OFF 시점은 분자·분모 공란이어도 통과하고, ON 시점은 현행대로 차단돼야 한다.
- **⑫**: `__tests__/api/gift-deemed.route.required-inputs.anchor.test.ts`(HEAD 브랜치가 `:326-337`에 0 허용 케이스를 넣음)에 OFF 케이스를 추가한다. OFF 시점의 특수관계 칸이 없어도 200이고, ON이면 400이어야 한다. strip 회귀 가드도 둔다. `relatedAtIssuance:false`를 보냈을 때 결과가 rel=0과 같은 금액·새 사유로 나와야 하며, 그렇지 않으면 ⑫ 누락이다.
- **⑧↔⑫ 격자**: 직전 커밋 방식을 그대로 쓴다. 축은 `direction`(2) × `subType`(4) × 시점 플래그(true/false/미지정)² × 분자·분모·다목 칸 공란/0/양수다. 합격 기준은 다음과 같다.
  1. ⑧이 통과하면 ⑫도 통과한다.
  2. OFF에서 ⑧이 요구하지 않는 칸은 ⑫도 요구하지 않는다.
  3. 비의존 갈래의 stale `false`는 요구를 풀지 않는다.
- **③ 이력 복원** (T-8): 필드가 없는 구 폼을 `{...INITIAL_DEEMED, ...parsed}`로 복원하면 두 플래그가 `true`여야 한다.
- **H1 술어 대조**: 새 술어 = `capitalRatioNeeds`의 `needsRatio || needsLowDanmok`(8조합).
- **뮤테이션**: 플래그를 읽는 다섯 곳(⑤·④·⑧·⑫·엔진)의 `=== false`를 `!flag`나 무조건으로 바꿔 anchor가 잡는지 본다. 엔진의 합성 분기를 제거했을 때 A2·A8이 빨개지는지도 본다.

### 7.2 E2E (`e2e/gift-deemed-convertible-related-party-per-leg.spec.ts` · 패턴은 `e2e/gift-deemed-convertible-underwriter-price.spec.ts`)
입력은 A10(고가 다목)을 쓴다. 금액은 엔진 실측이며, Do에서 화면 경로로 한 번 더 확정한다.

| # | 시나리오 | 기대 |
|---|---|---|
| E1 | 두 시점 ON(기본) | 3,334,000. 두 토글이 켜진 채 시작 |
| E2 | 발행 OFF | 발행 카드의 분자·분모 칸이 숨겨지고, 비워도 계산된다. 13,334,000, 발행 행 note에 사유 |
| E3 | 전환 OFF | 0원. 결과 사유에 전환 시점 특수관계 없음(Q-4) |
| E4 | ON에서 분자 공란 | 현행 차단 메시지. OFF로 바꾸면 통과 |
| E5 | 저가 가목 | 토글 없음(Q-8 안내 여부) |
| E6 | 저가 나목 | 토글이 보이고, OFF면 네 칸 숨김 |
| E7 | OFF → ON | 이전 입력값이 보존됨 |
| E8 | Network body | OFF 시점은 `relatedAt…:false`만 싣고 그 시점의 특수관계 칸은 보내지 않는다. ON이면 키가 없다 |

브라우저 수동 확인(Playwright)은 Do 완료 보고의 필수 항목이다. 이 Plan 단계에서는 하지 않았다.

### 7.3 실행 범위
- 반복 검증: `npx vitest run __tests__/tax-engine/gift-deemed/ __tests__/calc/`, 그리고 위 ⑧·⑫ anchor 파일
- 세목 회귀: `npm run test:gift`
- `npx tsc --noEmit`, `npm run verify:legal`(§4.5)

---

## 8. 파일 줄 수 (현행 → 예상)
| 파일 | 현행 | 예상 |
|---|---|---|
| `lib/tax-engine/gift-deemed/convertible-stock.ts` | 168 | ~200 |
| `lib/tax-engine/gift-deemed/capital-helpers.ts` | 144 | ~155 |
| `lib/calc/gift-deemed-api.ts` | 607 | ~620 |
| `lib/calc/gift-deemed-validate.ts` | 510 | ~535 |
| `lib/validators/gift-deemed-input.ts` | 683 | ~686 (안 B면 ~695) |
| `lib/validators/gift-deemed-input-required-refines.ts` | 286 | ~292 |
| `components/calc/deemed-gift/convertible-stock-form.tsx` | 333 | ~370 |
| `components/calc/deemed-gift/deemed-form-state.ts` | 498 | ~502 |
| `lib/tax-engine/legal-codes/inheritance-gift.ts` | 684 | ~690 |

모두 800줄 트리거 아래다. `gift-deemed-input.ts`·`inheritance-gift.ts`는 700에 가까우므로 증가분을 최소로 한다.

---

## 9. 세 조사의 충돌·차이 (드러내기)

| # | 쟁점 | 법령 | 엔진 | UI | 이 계획서 |
|---|---|---|---|---|---|
| C-1 | 플래그 위치와 0 처리 위치 | (a) 전용 플래그 / (b) rel=0 + 문구 수정을 열린 질문으로 | 최상위 필드 + `convertible-stock.ts` 합성 leg | leg 필드 + 전용 leg Zod + `capital-increase.ts` 내부 0 | 안 A 권고 · Q-1 |
| C-2 | 술어 위치·이름 | — | `capital-helpers.ts` `capitalBranchNeedsRelatedParty` | `gift-deemed-required-gates.ts` `convertibleStockLegDependsOnRelatedParty` | 엔진 쪽 권고 · Q-2 |
| C-3 | 폼 필드 이름 | — | `csConvHasRelated` | `csConvHasRelatedParty` | Q-3 |
| C-4 | ③ normalize | 위치 확인 필요 | `DeemedGiftCalculator.tsx:45` spread | 같음 | 직접 확인 — 코드 변경 0 |
| C-5 | ⑥ 사이드바 | 위치 확인 필요 | 확인 필요 | 합계 없음(`:139-165`) | 직접 확인 — 해당 없음 |
| C-6 | 시점별 판정의 법적 지위 | 문언상 읽힘 + 확인 필요 | 사용자 결정 | 사용자 결정 | §2.5 — 사용자 결정 + 문언과 충돌 없음 · 고지 Q-6 |
| C-7 | 두 시점 `subType` 동일 여부 | — | 폼·Zod가 공유·막는다고 기술 | 폼 공유 | **Zod는 direction만 막는다**(실측 A13) — 시점별 술어로 판정 |
| C-8 | OFF 시 사유 우선(공모 제외 vs 특수관계) | — | (합성 leg → 특수관계 먼저) | (엔진 내부 → 공모 먼저) | 실측 A11 · Q-7 |
| C-9 | 의존 브랜치 상태 | — | — | 「PR 머지 대기 → 머지 후 착수」 | `gh pr list --head fix/cs-low-danmok-required --state all` = **0건**(2026-12-03). PR이 아직 열리지 않았다 · Q-12 |

---

## 10. 남은 결정 (Q-n)

- **Q-1 플래그 위치와 0 처리 위치.** (A) `ConvertibleStockInput` 최상위 `relatedAtConversion`/`relatedAtIssuance` + `convertible-stock.ts` 합성 leg [권고], (B) leg `hasRelatedParty` + 전환주식 전용 leg Zod 스키마 + `capital-increase.ts` 내부 0 처리.
- **Q-2 단일 술어 위치.** 엔진 `capital-helpers.ts`[권고, 안 A이면 엔진이 사용] vs `lib/validators/gift-deemed-required-gates.ts`.
- **Q-3 필드 이름.** 폼은 `csConvHasRelatedParty`/`csIssueHasRelatedParty` vs `csConvHasRelated`/`csIssueHasRelated`. 와이어 이름은 Q-1 결과를 따른다.
- **Q-4 전환 시점 OFF일 때 최상위 사유.** `convertible-stock.ts:161`의 일반 문구 대신 「전환 시점 특수관계 없음 — 전환 시점 이익 0」을 우선할지. 엔진·UI 조사 모두 우선을 권함. 발행만 OFF이면 결과가 양수라 최상위 사유는 없고 발행 행 note만 남는다.
- **Q-5 비의존 갈래(저가 가·다·라목)에 `false`가 온 경우.** 무시[권고, 엔진·UI 조사 일치 — 폼에 남은 값과 충돌하지 않게] vs ⑫ 400.
- **Q-6 시점별 판정 고지.** 결과 화면에 고지를 둘지, 둔다면 어떤 문구로 쓸지. 후보: 「§29②6호 가목·나목은 각 시점을 제1호부터 제5호까지에 따라 계산합니다. 각 시점의 특수관계 여부는 입력하신 대로 적용했습니다」. 「해석례 없음·못 찾음」류 표현은 쓰지 않는다(메모리 정책).
- **Q-7 공모 제외와 특수관계 OFF가 겹칠 때 사유.** 금액은 둘 다 0(A11 실측)이다. 공모 제외 우선(현행 순서 유지 — 안 A면 `publicOfferingExcluded` export와 선판정 필요) vs 특수관계 OFF 우선.
- **Q-8 저가 가·다·라목 화면.** 토글 대신 「이 목은 특수관계 요건이 없어 시점별 판정이 없습니다」 안내 한 줄을 둘지[UI 조사 권고], 아무것도 두지 않을지.
- **Q-9 OFF가 풀어 주는 범위.** (가) 특수관계 전용 칸만(고가는 분자·분모, 저가 나목은 균등증자·특수관계인 실권주수·증자 후 보유·총수 4칸) [엔진·UI 조사 권고] vs (나) 그 시점 산식 칸 전부. (나)는 `capitalIncreaseShape`의 `preIssueShares`·`issuedShares` `.positive()`(`gift-deemed-input.ts:218`, `:223`)와 `forfeitedShares` 필수(`required-refines.ts:67`)를 OFF 시점에서 면제해야 한다. 임의값을 넣으면 자동 안분 fallback 금지 정책에 걸린다. 참고로 저가 나목의 균등증자 주식수는 증자 후 1주당 가액에도 쓰이지만(`capital-increase.ts:233-235`), OFF면 그 시점 이익이 0이라 결과에는 닿지 않는다.
- **Q-10 ON 상태의 0 허용 유지.** HEAD 커밋(`9f79bbac9`)의 「특수관계인 칸 0 허용」을 토글 도입 뒤에도 둘지[UI 조사 권고 — 구 이력의 0 입력본 호환], 다시 >0을 요구해 OFF로 유도할지. 유지하면 ON+0의 사유 문구(「기준금액 미만」 등) 오도 문제는 남는다.
- **Q-11 발행 시점 OFF 경고.** 발행만 OFF이면 차감액이 0이 되어 증여재산가액이 커진다(A10: 3,334,000 → 13,334,000). 카드 안에 「발행 시점을 없음으로 하면 차감할 이익이 0이 되어 전환 시점 이익이 그대로 증여재산가액이 됩니다」 ToneCard 경고를 둘지[UI 조사 권고].
- **Q-12 착수 시점.** `fix/cs-low-danmok-required`는 PR이 아직 열리지 않았다(C-9). 그 브랜치를 먼저 PR·CI·머지한 뒤 master 기준으로 착수할지[UI 조사 권고], 그 브랜치 위에 쌓을지.

## 11. 미검증 (V-n)

- **V-1** §2의 법령 원문은 법령 조사의 MCP 조회본을 옮긴 것이다. 이 계획서 작성 중 재조회하지 않았다 → Do에서 manifest 키워드 등록 후 `npm run verify:legal`로 확인한다.
- **V-2** 인천지방법원 2023구합55997의 확정 여부와 상급심 결과는 확인하지 못했다. 이 계획서의 계산 규칙은 이 판결에 기대지 않는다(§2.5). 고지 문구(Q-6)에 인용하지 않는 한 착수 조건은 아니다.
- **V-3** 새 `GIFT.*` 상수가 커버리지 게이트를 통과하는지 → `__tests__/lib/legal-verification-coverage-complete.test.ts`를 실행한다(조 단위 비교라 통과할 것으로 보이나 실행 전이다).
- **V-4** 상증령 §29②4·5호 문구가 박스 표 줄바꿈 때문에 verbatim 키워드로 일치하는지 → `npm run verify:legal`로 실측한다.
- **V-5** A7(두 시점 모두 OFF)·A12(영리법인 + 발행 OFF)는 미실측이다 → Pre-Do anchor에서 처음 잰다.
- **V-6** `capital-increase-allocation.ts:108` `relationGateApplies`는 법령 조사 인용이며, 이 계획서에서 다시 읽지 않았다(H1 대조 대상은 아님).
- **V-7** E1~E8의 화면 경로 금액은 엔진 직접 호출 실측만 있다 → Do에서 Playwright로 확정한다.
