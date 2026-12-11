# §45의3 일감몰아주기 — ⑭ 출자관계별 추가 과세제외 · ⑩ 잔여에 ⑭ · 외국인투자기업 제외 · 안내 문구 (엔진 계획서, Plan 단계)

> 작성: 2026-12-11 (엔진 시니어) · 브랜치 `feat/gift-45-3-per-path-exclusion` · 코드 수정 없음(프로브는 스크래치패드에서 실행 후 삭제).
> 짝 문서: `gift-related-corp-45-3-per-path-exclusion.ui-plan.md`(UI 시니어 — 건드리지 않았다). 이 문서 §11이 그 §12 요청(E-1~E-10)에 답한다.
> 근거 책자: 국세청 「2026년 일감몰아주기 증여세 신고안내」(스크래치패드 `nts-2026-booklet.md`). 직전 계획: `gift-related-corp-45-3-sec14-2-4.plan.md`(A안 → 이번에 **출자관계별로 전환**).
> 실측 기록: `/private/tmp/claude-501/s/946674189383/scratchpad/rcpp-results.txt`(프로브 출력) · `rcpp-existing-tests-changed.log`(기존 테스트 중 값이 바뀌는 호출 257건 원본).

---

## 0. 결론 요약

1. **출자관계 = 소유 그래프의 «경로 1개»**(직접 1 + 간접 경로마다 1). 영 §34의3②「각각의 간접출자관계」·⑬「출자관계별로 각각 구분하여 계산」과 이미 `splitOversBig`(⑬ 후단 작은 것부터 차감)·⑮2호 hop 묶음이 쓰는 단위다. 수증자 단위 `additionalExclusion` 하나였던 것을 **출자관계마다 E(과세제외 추가분)·과세매출비율·초과 거래비율·세후영업이익·이익을 따로** 계산한다.
2. **⑭ 각 호의 적용 범위**: 1호 = 매출처(⑱ 간접출자법인)가 **경로 사슬(`corpChain`)에 포함된** 경로에만 · 2호 = 지주회사가 사슬에 포함된 경로에만 · 4호 = 그 간접출자법인이 사슬에 포함된 경로에만 · 3호 = 직접 포함 모든 출자관계(보유비율은 수증자의 직·간접 합산 — 재산세제과-4). 2호·4호의 «경유» 술어는 현행 `evalSec14n2/n4`가 이미 쓰는 `path.corpChain.includes(via)`와 같다.
3. **⑩ 잔여**: ⑭ 금액의 기준 매출 = `매출액 − exclusionAmount(⑩)`. ⑩의 10개 호 중 **⑩3호만 잔여가 남으므로** 현행 `continue`(`related-corp.ts:336`)는 «⑩ 호가 전부 ⑩3호»일 때만 열고, 그 매출처의 ⑭1·2·3·4호를 잔여 매출에 적용한다(재산세제과-228). 전액 호가 하나라도 있으면 잔여 0 — 종전과 같다.
4. **외국인투자기업·외국법인**: 입력 `beneficiaryForeignExcluded?: boolean`(사실 선언, 차단 아님·OFF 기본) → ON이면 시기(`eraBlocked`) 다음 단계에서 `applied:false`·`exclusionReason`·`beneficiaryExcluded:true`로 즉시 반환. 법 조문상 근거는 **영 §34의3① 본문의 「지배주주」 정의 괄호**다(「수혜법인에서 제외」는 책자 표현). 시기 게이트는 **계산 게이트 불요 · 안내 3밴드만**(사업연도 개시 2019.2.12. 기준, §1.3).
5. **회귀는 «의도된 변화의 규칙화»**: 구 입력 격자 1,500건 중 311건은 era 차단(불변), **1,039건은 불변, 150건이 바뀐다** — 123건은 ⑭1호가 출자관계를 가르는 경우, 27건은 간접 경로 ≥2개에서 «경로별 floor»로 −1~−2원(Q-1). ⑭1호 매출처가 없고 ⑩3호 잔여도 없고 간접 경로가 ≤1개인 입력은 **byte 동일**이다.

핵심 수치(프로브 실측, 현행 → 신): 책자 사례2 **174,800,000 → 250,800,000** · 228 사례 **922,500,000 → 523,500,000** · 작성사례[2] **2,198,239,822 → 3,652,485,176**(관계별 2,593,513,863 / 664,650,713 / 394,320,600 = 책자 원 단위 일치) · 작성사례[1] 66,960,000 불변.

---

## 1. 조문·해석례 확인 (KoreanLaw MCP, 2026-12-11 실측)

### 1.1 현행 영 §34의3 (시행 2026.10.1., 본문 직접 확인)
- **⑭ 본문**: 「제13항에 따른 증여의제이익을 계산할 때 제10항 각 호의 어느 하나에 해당하지 아니하는 경우로서 **지배주주등의 출자관계별로** 다음 각 호의 어느 하나에 해당하는 금액을 과세제외매출액에 포함하여 계산한다. 이 경우 다음 각 호에 동시에 해당하는 경우에는 더 큰 금액으로 한다.」 — 1호 「수혜법인이 제18항에 따른 간접출자법인인 특수관계법인과 거래한 매출액」 / 2호 「…지주회사의 특수관계법인에 대한 주식보유비율을 곱한 금액. 다만, 지배주주등이 수혜법인 및 특수관계법인과 지주회사를 통하여 각각 간접출자관계에 있는 경우로 한정」 / 3호 「…지배주주등의 그 특수관계법인에 대한 주식보유비율을 곱한 금액」 / 4호 가·나·다목.
- **⑬**: 「출자관계(간접보유비율이 1천분의 1 미만인 경우의 해당 출자관계는 제외한다)별로 각각 구분하여 계산한 금액을 모두 합하여」 — 후단 「각각의 간접보유비율 중 작은 것에서부터 뺀다」. **법 §45의3②**: 「…각각 계산한 금액을 합산하여 계산한다」. → «관계별로 계산 후 합산»이 문언이다.
- **⑩ 본문**: 「…다음 각 호의 어느 하나에 해당하는 금액(과세제외매출액)…이 경우 동시에 해당하는 경우에는 더 큰 금액」, 3호 「…수혜법인의 주식보유비율을 곱한 금액」(그 밖 9개 호는 매출액 전액).
- **① 본문**(§1.3), **⑥**(중소·중견 정의: 조특법 §6① 중소기업 · 조특령 §9④ 기업 + 둘 다 「공시대상기업집단에 소속되지 아니하는 기업」), **① 1호**(직접보유비율 = 「발행주식총수등(자기주식과 자기출자지분은 제외한다)으로 나눈 비율」, 「이하 같다」) 확인.

### 1.2 해석례 본문 확인(전문 조회)
| 번호 | 확인한 요지 | 쓰는 곳 |
|---|---|---|
| 기획재정부 재산세제과-228 (2015.3.13.) | ⑭3호(당시 §34의2⑫3호) 과세제외매출액은 「매출액에서 **제8항 제3호(현 ⑩3호) 과세제외매출액을 차감한 후** 지배주주등의 특수관계법인에 대한 주식보유비율을 곱하여」 계산 | ⑩3호 잔여(§3.5). **⑭3호 사안만 명시** — ⑭1·2·4호로 확장은 V-2 |
| 기획재정부 재산세제과-4 (2016.1.4.) | ⑭3호(지배주주등)·⑭2호(지주회사)·⑩2·3호(수혜법인)의 특수관계법인에 대한 주식보유비율 = **직접+간접 합산** | 입력 정의 hint(§3.8). **⑭4호는 명시 없음**(V-8) |
| 상속증여세과-82 (2014.4.2.) | 추가 과세제외매출액은 「**지배주주등의 출자관계별로**」 세후영업이익(과세매출비율)·초과 거래비율에 포함, **과세요건 판단에는 제외** | 출자관계별 구조의 해석례 근거(책자 §제2장 인용과 일치). 과세요건 불변 anchor |
| 기획재정부 재산세제과-24 (2019.1.4.) | 외국법인 «거주자·내국법인 30% 이상 소유» 판단은 **직접 보유만**(당시 문언) | 외국인투자기업 시기 안내(§1.3) |
| 서면법규과-1487 (2012.12.14.) | ① 자기주식은 발행주식총수에서 제외 ③ 사업연도 중 특수관계가 성립해도 거래비율은 「증여시기인 수혜법인의 사업연도 종료일 현재 특수관계법인의 **전체 매출액**」 기준 | 안내 문구 2건. 구 영 §34의2 시기 회신이라 현행 §34의3과 같은 구조임을 V-7로 표시 |

### 1.3 외국인투자기업 괄호 — 현행 문언과 시기 (본문·부칙 실측)
- **현행(2025.10.1.본·2026.10.1.본) §34의3① 본문**: 「**지배주주**란 「법인세법」 제2조제1호에 따른 내국법인[「외국인투자 촉진법」 제2조제1항제6호에 따른 외국인투자기업으로서 같은 항 제1호에 따른 외국인이 해당 외국인투자기업의 의결권 있는 발행주식총수 또는 출자총액의 100분의 50 이상을 소유하는 법인은 제외한다. 이 경우 거주자 및 내국법인이 …100분의 30 이상을 소유(「조세특례제한법 시행령」 제116조의2제12항에 따라 계산한 간접으로 소유하는 부분을 포함한다)하는 외국법인은 외국인으로 보지 않는다]의 주식등을 직접 또는 간접으로 보유하고 있는 자로서…」. 2024.9.15.본은 같은 내용이 「해당 법인[내국법인{…}에 한정한다]」로 쓰여 있었다 — 구조만 달라지고 내용은 같다(2025.2.28. 개정 부칙 적용례는 미확인 — V-5).
- **계산 범위(2018.1.1.~) 안의 연혁**: ① 2018.1.1.본(구 §34의2①): 「수혜법인[… 내국법인(외국인투자기업 … 50% 이상 소유하는 법인은 제외. 이 경우 거주자 및 내국법인이 … 100분의 30 이상을 소유하는 외국법인은 외국인으로 보지 아니한다)에 한정…]」 — **직접 소유만**(재산세제과-24도 직접). ② **2019.2.12. 개정**(영 제29533호): 「조특령 §116의2⑫ 간접 소유 포함」 추가, **부칙 제5조: 「이 영 시행 이후 개시하는 사업연도분부터」**. ⇒ 사업연도 개시일 ≥ 2019.2.12.부터 간접 포함.
- **시기 게이트 판단**: 이 항목은 **사용자가 «외국인투자기업이다»라고 선언하는 사실**이다. 엔진은 30%·50% 비율을 계산하지 않으므로 계산 게이트는 필요 없다. 다만 토글 안내가 «간접 소유 포함 여부»를 시기별로 달리 말해야 한다 — 개시일을 입력받지 않으므로 종료일 3밴드(확실한 구간만 단정, 걸치는 구간은 고지 — `related-corp-era.ts` 헤더의 기존 규약): **종료일 < 2019-02-12 = 직접 소유만(개시일 ≤ 종료일이라 확실)** · **종료일 ≥ 2020-02-11 = 간접 포함(사업연도 ≤ 12개월이라 개시일 ≥ 종료일−1년+1일 ≥ 2019-02-12가 확실)** · 그 사이 = 「개시일에 따라 달라짐 — 확인 필요」. UI 계획 §5의 hint는 «간접 포함»을 시기 구분 없이 적었으므로 이 3밴드로 고쳐야 한다(§11).

---

## 2. 실측 (throwaway probe — 현행 엔진 재현 검증 + 신 로직 프로토타입)

프로토타입은 `calcRelatedCorpGift`의 수증자 루프를 새 규칙으로 다시 쓴 스크래치 코드이며, **현행 규칙 모드가 현행 엔진과 1,189건(격자 비-era) + 책자 3사례 + 신규 3사례에서 전부 일치**함을 먼저 확인한 뒤(신뢰도 근거) 새 규칙 값을 얻었다.

| 사례 | 현행 엔진 | 신 로직(프로토) | 기대(책자·해석례) |
|---|---|---|---|
| 책자 제2장 사례2(직접20%+A경유18%, A에 40억·B 25억) | 174,800,000 | **250,800,000**(직접 168,000,000 + A경유 82,800,000) | 책자 250,800,000 (일치) |
| 228(총매출 200억·특관 100억·⑩3호 30%·지배주주 30%/특관 40%·세후 100억) | 922,500,000 | **523,500,000** | 손계산 523,500,000(⑭3호 (100−30)×40%=28억) (일치) |
| 책자 작성사례[2] 합계 | 2,198,239,822 | **3,652,485,176** | 책자 3,652,485,176 (일치) |
| └ 직접(㉒−배당공제) | — | 2,876,958,000 − 283,444,137 = 2,593,513,863 | 책자 ㊲ 2,593,513,863 |
| └ 군산 경유 | — | 744,249,600 − 79,598,887 = 664,650,713 | 책자 ㊳ 664,650,713 |
| └ 남원 경유 | — | 394,320,600 | 책자 ㊳ 394,320,600 |
| 작성사례[1] 김일감+정배우 | 66,960,000 | 66,960,000(29,160,000 + 37,800,000) | 책자 동일 — **불변 확인** |

작성사례[2] 관계별 E: 직접 124,000M(공통 54,000+추가 70,000) → 과세매출비율 1−124/600 = **79.33%**, 거래비율 (380−124)/(600−124) = **53.78%** · 군산 184,000M → **69.33%** / **47.12%** · 남원 173,000M → **71.17%** / **48.48%**(책자 ⑬·⑮·⑯과 일치). 배당공제는 직접 ⑮1호·군산 ⑮2호(남원은 배당 없음).

**격자 1,500건(`buildLegacyGrid`) 대조**: era 차단 311 · 현행 규칙 프로토 = 엔진 1,189/1,189 · **신 규칙(경로 묶음 floor) 변화 123건 / 경로별 floor 변화 150건** · ⑭1호 판정 대상 매출처가 있는 입력 276건 중 123건이 변하고, **그 밖 913건은 변화 0**(묶음 floor) — 경로별 floor는 이 913건 중 27건이 −1~−2원(전부 음수 방향).

---

## 3. 설계

### 3.1 출자관계 단위와 «경유» 판정
- 관계 목록(수증자 r): `[직접(directOver), …간접 경로 전부(⑬ 1/1000 미만은 행으로 남기되 sec13Excluded·이익 0)]`. 경로는 `enumerateOwnershipPaths(r, nodes, "recipient", rulingGroupIds)`(⑱ 사슬 경로, 현행과 동일 — V-11 기본값 유지)의 `corpChain`을 그대로 쓴다. 초과 보유비율은 이미 `splitOversBig`가 경로별로 갖고 있다(⑮2호가 쓰는 값) — **비율 쪽 로직은 한 줄도 바꾸지 않는다**.
- **«경유»** = `path.corpChain.includes(partnerNodeIndex)`. 깊이-1(책자 사례)에서는 «그 간접출자법인 경로»와 같고, 다층에서 매출처가 사슬 중간 노드이면 그 노드를 지나는 모든 경로가 대상이다(예: 甲→A→B→수혜에서 A에 대한 매출은 [A]·[A,B] 경로 모두, B에 대한 매출은 [A,B]만). 2호·4호가 이미 같은 술어다(`related-corp-sec14.ts:83`, `:105`). 책자·해석례는 깊이-1뿐이라 **V-1(확인 필요 고지)**.
- 직접 출자관계에는 1·2·4호가 닿지 않는다(경로가 없다) — 3호만. 책자 [주의]: 「다른 출자관계에서는 제3호」.

### 3.2 관계별 계산 (수증자 루프 안)
```
rem(p)   = p.salesAmount − exclusionAmount(p)               // ⑩ 잔여. ⑩ 없음이면 salesAmount
후보 매출처 = isRcSec14Candidate(p)                          // isRelated && exclusionTypes ⊆ {sec10_3}   (E-1 단일 술어)
a(p, rel) = max( n1, n2, n3, n4 )                            // ⑭ 후단 «더 큰 금액» — 매출처 단위 max
  n1 = isSec18Partner(p) && rel이 경로 && chain∋node(p) ? rem(p) : 0
  n2 = ev2.applied && rel이 경로 && chain∋via2 ? floor(rem(p) × stake2) : 0
  n3 = stake3(r,p) ? floor(rem(p) × stake3) : 0            // 모든 관계(직접 포함)
  n4 = ev4.applied && rel이 경로 && chain∋via4 ? floor(rem(p) × stake4) : 0
E(rel)   = commonExclusion(⑩ 전체 합) + Σp a(p, rel)          // 매출처 사이는 합산(⑪)
pretax   = floor( baseAfterTax × (totalSales − E) / totalSales )          // 관계별 — 기존 `safeMultiplyThenDivide`
tradeOver= max(0, (relatedSales−E)·100 − (totalSales−E)·거래차감) / ((totalSales−E)·100)
gain(rel)= floor( pretax × tradeOver × over(rel) )           // 관계별 floor 1회 (Q-1 (a))
```
- 매출처 단위 max를 **관계 안에서** 취한다(같은 거래가 여러 호에 동시 해당할 때의 규칙). `ev2/ev4`(사실 선언·시기·⑱·가목)는 종전처럼 **수증자당 1회** 판정해 사유 코드를 모으고, 금액 `stakeAmount`는 `p.salesAmount` 대신 `rem(p)`로 계산하도록 인자화한다(`evalSec14n2(p, ctx, rulingPaths, base)`).
- **신규 사유 `via_relationship_not_calculated`**(2호·4호): 선언·비율·사슬 판정은 통과했는데 그 via를 지나는 «계산 대상 출자관계»가 없을 때(⑬ 1/1000 미만 제외, 또는 2호의 단서 판정은 `ruling` 경로(V-12)를 쓰지만 계산 경로는 `recipient`(⑱)라 via가 ⑱이 아님). 침묵하면 «적용됐다고 표시했는데 금액이 어디에도 안 들어가는» 거짓 신호가 된다. `Sec14NotAppliedReason`에 추가하고 `sec14NotAppliedText`의 exhaustive switch에 문구를 단다.
- **⑩ 잔여 + ⑭1호 이중 방어**: ⑩3호 금액 + ⑭1호(= rem 전액)의 합은 정확히 `p.salesAmount`다(제외액 ≤ 매출). `rem`을 쓰지 않으면 합이 매출을 넘는다 — 이것이 ⑭1호에 잔여를 적용하는 구조적 이유다(R-3 anchor).
- **과세요건 판정은 불변**: `commonExclusion`만 쓴다(상속증여세과-82 — anchor로 고정, 뮤테이션 M12).

### 3.3 floor 위치
- 관계마다 ① `pretax` floor(기존 단계5와 같은 함수) ② `gain` floor(`applyTwoFractionsBig`의 BigInt 몫) — **합산 후 1회 floor가 아니라 관계마다 1회**(Q-1 권장 (a)). 직접은 종전과 같고(`directGain`), 간접은 `indirectGain = Σ gain(경로)`.
- ⑮1호는 직접 이익, **⑮2호는 «수증자가 직접 보유한 법인(firstHop) 묶음»**(V-14 기존 결정 유지) — 묶음 이익 = 그 hop 경로들의 `gain` 합(각 `max(0, ·)`). `Math.min(deduction, 묶음 이익)` 클램프 그대로. 부등식 `Σ floor ≤ floor Σ`가 사라지므로 [S15-10]의 «공제 ≤ 총액» 증명이 **등식으로 더 단순**해진다(경로별 floor 합 = indirectBase).
- 영업손실 경로(`Math.max(0, gain)`)·BigInt 정밀도(경로 곱 분모 1e16~1e20)는 그대로(`FracBig`).

### 3.4 결과 echo — 기존 `RcRecipientBreakdown` 호환
- **기존 필드는 전부 유지**하고 의미를 «직접 출자관계 기준(직접보유 0이면 첫 간접 관계 값)»으로 못 박는다: `pretaxProfit`·`tradeRatioOver`·`additionalExclusion`·`totalExclusion`·`directOwnershipOver`. 불변 필드: `directGain`·`indirectGain`(= Σ경로 gain)·`subtotal`·`dividendDeduction`·`directRatioRaw`·`indirectRatioRaw`·`indirectOwnershipOver`·`sec13ExcludedCount`. 구 결과(IndexedDB)는 `relations`가 없어 구 렌더가 그대로 산다.
- **신규 `relations?: RcRelationRow[]`**(UI E-3 채택 + 구분용 `kind`): 순서 = 직접 → 간접(경로 열거 순서 = 노드 인덱스 순, 결정적).
```ts
interface RcRelationRow {
  kind: "direct" | "indirect";
  viaCorpNames: string[];            // 개인에 가까운 법인부터, 직접은 [] — 표시명만(내부 id 금지)
  ownershipRaw: Frac; ownershipOver: Frac; sec13Excluded?: true;
  commonExclusion: number; sec14Exclusion: number; totalExclusion: number;
  taxableSalesRatio: Frac;           // (총매출 − E) / 총매출   — 영 §34의3⑫3호
  tradeRatioForGain: Frac;           // (특수관계매출 − E) / (총매출 − E)
  tradeRatioOver: Frac; pretaxProfit: number;
  gain: number; dividendDeduction: number; net: number;   // Σ net === subtotal (엔진 테스트로 고정)
  sec14Items: Sec14Item[];           // 이 관계 기준 매출처별 호별 후보
}
```
  `dividendDeduction`: ⑮1호는 직접 행, ⑮2호는 그 hop **첫 경로 행에 귀속**(표시용 — 합계 불변, 깊이-1이면 모호성 없음. V-14와 같이 확인 필요).
- `Sec14Item`에 `commonExcludedAmount`·`remainderSales`·`commonClause?`(UI E-4 채택 — UI에서 빼기 금지). `Sec14Item.candidates[].viaCorpName`·`stake`는 유지.
- 타입 파일: `related-corp-sec14-types.ts`(110줄)에 `RcRelationRow` 추가 → `types.ts`(718줄)는 import 1줄 + 필드 3개(`relations`, `beneficiaryExcluded`, 새 notice)만(≈+8, 착지 ≈726).

### 3.5 ⑩ 잔여 (재산세제과-228)
- 현행 `related-corp.ts:336` `(p.exclusionTypes?.length ?? 0) > 0 → continue` → `!isRcSec14Candidate(p) → continue`. **단일 술어**를 `related-corp-helpers.ts`에 `export`(순수, 의존 없음): `isRcSec14Candidate(p) = p.isRelated && (p.exclusionTypes ?? []).every(t => t === "sec10_3")` + 상수 `RC_SEC10_PARTIAL_TYPES = ["sec10_3"]`. 소비처 전수: 엔진 `related-corp.ts:336`·`related-corp-sec14-notices.ts:80`, ⑫ `gift-deemed-input-rc-refines.ts:34`, ⑧ `gift-deemed-validate-phase3.ts:510`, ④ `gift-deemed-api-phase3.ts:401-433`(`:422`·`:424` 인라인 `rowTypes.length === 0` 포함), UI `gift-deemed-rc-graph-gate.ts:23-24`(`isRcSec14Visible`이 폼 행 → 이 술어 위임), ⑤ `related-corp-form.tsx`.
- 영향 범위가 정확히 **⑩3호만 선택된 매출처**로 한정됨을 실측으로 확인: 그 밖 ⑩ 호는 `exclusionAmount = salesAmount`라 `rem = 0` → 종전과 동일. ⑩3호 + 전액 호 동시(`max`)도 `rem=0`.
- 근거 범위: 228은 ⑭3호만 — 1·2·4호 확장은 **V-2**(이중제외 방지의 필연으로 일반 적용, 결과·화면에 각주).

### 3.6 외국인투자기업·외국법인 수혜법인 제외
- 입력(RelatedCorpInput) `beneficiaryForeignExcluded?: boolean` — **이름은 UI 계획 E-6 채택**. 엔진 위치: `resolveRcEraExclusion` 직후(era 차단이 우선 — 2018 이전은 계산 불가가 먼저). 신규 파일 `related-corp-foreign.ts`(≈45줄)가 `resolveRcForeignExclusion(input): DeemedGiftResult | undefined`를 돌려주고 `related-corp.ts`는 3줄만 늘린다.
- 반환: `applied:false` · `deemedGiftValue:0` · `breakdown:[]` · `recipientBreakdown:[]` · `baseAfterTaxProfit:0` · `aggregationExcluded:true`/`aggExclClass:"deemed_profit"`(기존 early-return과 동일) · `beneficiaryExcluded:true`(신규 echo — `eraBlocked`와 별개, UI는 둘 중 하나만 그림 · `RelatedCorpResultSection.tsx:41`이 같은 방식으로 분기) · `exclusionReason` = 「수혜법인이 내국법인이 아니거나, 외국인이 의결권 있는 발행주식총수 또는 출자총액의 100분의 50 이상을 소유한 외국인투자기업이라고 선언했습니다 — 상증령 §34의3① 본문의 지배주주 정의(내국법인…)에서 제외되어 §45의3 증여의제이익이 없습니다(선언 기준 · 해당 여부는 직접 판단)」 + 시기 밴드 문장(§1.3) · `appliedLawDate`.
- OFF/미전달 = 현행 계산(키가 없으면 byte 동일). 입력 필수 검증은 종전 그대로 요구(UI Q-1 (a) — 3중 패턴 부담이 없다). §45의4(사업기회)도 같은 지배주주 정의를 쓰지만 이번 범위 밖 — **Q-2**.
- 자동 안분·fallback 없음(선언 값만).

### 3.7 `sec14ScopeInterpretationNotice` 처리
책자가 1·3호의 출자관계별 적용을 명시하므로 «출자관계 적용 범위 해석례 미확보» 문구는 **생성 중단**(필드는 타입에 남김 — 구 결과 렌더). 2호·4호는 책자 사례가 없으므로 2호 또는 4호가 하나라도 적용됐을 때만 **신규 `sec14Clause24Notice`** 한 문장: 「⑭2호·4호는 해당 지주회사·간접출자법인을 경유하는 출자관계에만 적용해 계산했습니다(영 §34의3⑭ 2호 단서·4호 가목~다목 구조 — 국세청 신고안내의 사례는 ⑭1호·3호이므로 2호·4호 정면 사례는 확인 필요). ⑭4호의 보유비율은 재산세제과-4가 ⑭2·3호에 확인한 직접+간접 합산을 준용했습니다(확인 필요)」. UI 계획 E-8은 «생성 중단»만 적었으므로 이 신규 필드를 추가로 받아야 한다(§11).

### 3.8 안내 문구 4건 + hint 교체 (UI 실장 — 엔진은 근거 상수만)
- 근거 상수를 `GIFT_RULING`(신규, `legal-codes/inheritance-gift.ts`)에 모아 UI·결과·고지가 같은 문자열을 쓴다(`surcharge-transition.ts`의 `RULING` 선례): `RC_SEC14_ADDITIONAL = "상속증여세과-82 (2014.4.2.)"` · `RC_REMAINDER = "기획재정부 재산세제과-228 (2015.3.13.)"` · `RC_HOLDING_RATIO = "기획재정부 재산세제과-4 (2016.1.4.)"` · `RC_FOREIGN_DIRECT = "기획재정부 재산세제과-24 (2019.1.4.)"` · `RC_PARTIAL_YEAR = "서면법규과-1487 (2012.12.14.)"`.
- ① 직접보유비율 = 자기주식 제외(영 §34의3①1호 괄호 + 서면법규과-1487 1항) ② 사업연도 중 특수관계 성립 시 «사업연도 종료일 현재 특수관계법인이면 그 법인과의 사업연도 **전체** 매출»(서면법규과-1487 3항) ③ ⑩3호 보유비율 = 직접+간접 합산(재산세제과-4) ④ 중소·중견 정의(영 §34의3⑥ — 공시대상기업집단 소속 제외 문구 포함, 시기별 조문번호가 달라 «현행 기준» 표기) ⑤ ⑭2·3호 hint 「해석례 미확보」 → 재산세제과-4, ⑭4호 hint는 「2호·3호에 확인된 해석을 준용 — 확인 필요」.

---

## 4. 회귀 기준 — 바뀌는 것 / 불변인 것 (실측 규칙)

| 범주(구 입력 격자 1,500건 기준) | 건수 | 규칙 | 검증 |
|---|---|---|---|
| era 차단(사업연도 종료일 < 2018-01-01) | 311 | 불변 | 스냅샷 |
| ⑭1호 후보 매출처(⑩ 미해당·⑱ 간접출자법인) **없음**, 간접 경로 ≤1 | 886 | **byte 동일**(단 신규 echo `relations` 키는 `EXCLUDED_KEYS`에 추가) | 스냅샷 |
| ⑭1호 후보 매출처가 있는 276건 중 값이 바뀌는 입력 | 123 | 값이 바뀜(1호가 경유 관계에만 적용) | 규칙 테스트 |
| 간접 경로 ≥2(⑭1호 없음) | 27 | 경로별 floor로 −1 또는 −2원(**항상 감소 방향**) — **Q-1 (b)를 고르면 0건** | 규칙 테스트 |
| ⑭1호 후보 매출처는 있으나 값이 안 바뀌는 입력(모든 관계가 그 매출처를 경유하거나 3호가 더 큼 등) | 153 | 불변 | 스냅샷 |
| 나머지 합계 | 불변군 = 886 + 153 = **1,039** | 불변 | 스냅샷 |

- 측정 사실: ⑭1호 후보(⑩ 미해당·⑱ 간접출자법인) 매출처가 있는 입력은 비-era 1,189건 중 276건이고 그중 123건이 변한다. 후보가 없는 913건은 묶음 floor에서 변화 0, 경로별 floor에서 27건이 −1~−2원. (변하는 123건이 «경유하지 않는 관계가 있는 경우»라는 세부 술어는 측정하지 않았다 — 규칙 테스트는 「후보 있음」까지만 단정하고 세부는 값 비교로 본다.)
- **스냅샷 운용**: 구 스냅샷(`related-corp-legacy-grid.snapshot.json`)은 **불변군 판정용으로 보존**하고, 신 엔진 전체 스냅샷을 새 파일 `…snapshot.v2.json`으로 생성한다. 규칙 테스트: (i) 불변군(`predicate`: ⑭1호 후보 매출처 없음 ∧ 모든 수증자의 recipient 경로 수 ≤1)은 구 스냅샷과 digest 동일 (ii) 그 밖은 «⑭1호 후보 있음» 또는 «간접 경로 ≥2»일 때만 달라질 수 있고, 후자만 해당하면 `|Δ| ≤ 경로 수−1`·**항상 감소**(프로브 실측과 같은 술어). `UPDATE_LEGACY_GRID=1`은 이 설명 뒤에만.
- **의도적으로 값이 바뀌는 기존 테스트(실측 — spy로 호출 257건 중 비-스냅샷 11건)**:
  - `related-corp-sec14-2-4.test.ts`: **C-4**(:79, 4,800,000→16,000,000) · **C-13**(:203, 「⑩ 호가 선택된 매출처는 ⑭ 대상이 아니다」 — **전제 자체가 뒤집힘**, 프로토 값 33,440,000 → 0(2호 40%가 잔여 70%에 적용돼 이익이 0), 단언 전면 재작성) · ⑱3호 개재법인 P(:456, 4,800,000→19,200,000) · 상위 전용 법인 H(:464, 4,800,000→19,200,000). 그 밖 `additionalExclusion` 단언(:36·:94·:458·:466·:482)은 «직접 관계 기준» 의미로 재확인.
  - `related-corp-sec14-2-4.anchor.test.ts`: **C-6**(:30, A안 28,800,000 → B안 51,200,000, 제목의 «A안» 폐기).
  - `related-corp-exclusion-sales.test.ts`: **J1-0**(:223, 541,890,000→634,230,000) · **J1-1**(:231) · **J1-4**(:274) · **J2-0**(:300) · **J2-1**(:308, 0→84,240,000 — 직접 관계에 B 매출이 남아 과세) · **J2-2**(:320).
  - `__tests__/calc/gift-deemed-rc-*`·컴포넌트 테스트는 이번 spy에서 값 변화 0건(입력 형태가 달라 영향 없음). `e2e/gift-deemed-related-corp-multilayer-sec14.spec.ts`의 기대값은 관계별 재산출로 갱신(CI E2E — 로컬 미실행).
  - 불변 보증: `related-corp-textbook-p3/q12.anchor`·`related-corp.test.ts`·`sec15-dividend`·`sec13-min-ratio`·`indirect-precision`·`boundaries`·`era`·`clause-b2`·`ownership-graph` — spy 0건.

---

## 5. 케이스 매트릭스 (단순 → 복합, 모두 프로브 실측 · 괄호는 원 단위 손계산)

공통 표기: `E` = 그 출자관계의 ⑭ 추가분(⑩ 공통은 별도), 일반기업(large), 단위 원.

| # | 입력 요약 | 직접 | 간접 | 합계(현행→신) | 손계산 |
|---|---|---|---|---|---|
| **S-1** | 총매출 1,000억·세후 100억. 甲 직접 20%, A 경유 10%(甲→A 50%·A→수혜 20%). A 200억(⑱·甲의 A 보유 50%=3호), B 300억 특관, 비특관 500억 | 710,000,000 (E_d=100억) | 260,000,000 (E_A=200억) | 780,000,000 → **970,000,000** | 직접: 90억×(400/900−5%)×20% = 710,000,000 · 간접: 80억×(300/800−5%)×10% = 260,000,000 |
| **S-2** | **책자 사례2** (총매출 80억·세후 16억) | 168,000,000 | 82,800,000 | 174,800,000 → **250,800,000** | 직접 12억×70%×20% · 간접 8억×57.5%×18% |
| **S-3** | **228** (§0) | 523,500,000 | — | 922,500,000 → **523,500,000** | 71억×(42/142−5%)×30% |
| **S-4** | S-2에서 A가 ⑩3호(수혜법인의 A 보유 30%) + ⑭1호·3호 | 145,200,000 (E_d=⑩12억+3호14억) | 82,800,000 (⑩12억+1호 28억=40억=매출) | 376,960,000 → **228,000,000** | 직접: 세후 16억×(54/80)=10.8억 × (39/54−5%) × 20% · 간접은 S-2와 같음(제외액 합=매출액 → 이중 제외 방어, 뮤테이션 M4) |
| **S-5** | ⑩3호 + ⑩5호 동시(rem=0) | — | — | 현행과 동일 | `exclusionAmount=max=전액` |
| **M-1** | 다층(총매출 1,000억·세후 100억): 甲 직접10%, A(甲 50%·수혜 10%), B(A가 50% 보유·수혜 60% — 수혜법인의 직접 주주 행), 매출 B 300억(⑱3호 간접출자법인)·C 200억 특관·비특관 500억 | 450,000,000 | [A]5%: 225,000,000 · [A,B]15%: 247,500,000(E=300억) | 495,000,000 → **922,500,000** | [A,B]: 70억×(200/700−5%)×15% |
| **M-2** | M-1에서 매출처가 A(경로 중간) | 450,000,000 | [A]·[A,B] 모두 E=300억 → 330,000,000 | 495,000,000 → **780,000,000** | V-1(사슬 포함 해석) |
| **B-1** | **작성사례[2]** (일반, 총매출 6,000억, 세무조정후 영업손익 256억·소득 240억·법인세 43.6억, 배당가능이익 145억) | 2,876,958,000 −⑮1호 283,444,137 | 군산 744,249,600 − ⑮2호 79,598,887 · 남원 394,320,600 | 2,198,239,822 → **3,652,485,176** | 증여세 산출 3,652,485,176×50%−4.6억 = **1,366,242,588**(책자 일치) |
| **B-2** | **작성사례[1]** (중소) | 김일감 29,160,000 · 정배우 27,000,000 | 정배우 10,800,000 | 66,960,000 불변(김일감 29,160,000 + 정배우 37,800,000) | 책자 일치(⑩1호·5호가 전액이라 rem=0) |
| **F-1** | 외국 토글 ON(어느 입력이든) | — | — | 0·`beneficiaryExcluded` | `applied:false` |
| **F-2** | 토글 ON + 사업연도 종료일 2018-12-31 / 2019-06-30 / 2020-12-31 | — | — | 사유 문장의 밴드: 직접만 / 확인 필요 / 간접 포함 | §1.3 |
| **F-3** | 토글 ON + 종료일 2017-12-31 | — | — | `eraBlocked`(토글 무관) | era 우선 |
| **X-1** | 2호: 지주회사 H 경유 관계에만 `floor(rem×stake)` · 직접·다른 경로 0 | | | 신규 anchor | C-6 재산출 |
| **X-2** | 2호/4호 via가 ⑱ 아님 또는 경로가 1/1000 미만 → `via_relationship_not_calculated` | | | 금액 0 + 사유 | 신규 |
| **X-3** | ⑭1호 매출처에 수증자가 경유 관계 없음(그 법인 보유 0) → 1호 효과 없음, 3호만 | | | 신규 | |
| **X-4** | 과세요건 판정은 추가 제외 불포함(상속증여세과-82) — 같은 입력에서 `taxRequirementMet` 불변 | | | 신규 | |
| **X-5** | 간접 경로 2개(같은 E)·3개: 경로별 floor 합 ≤ 묶음 floor(−1~−2원) — Q-1 선택 값 고정 | | | 격자 27건 중 대표 | |

**Pre-Do 빨간 anchor(구현 전에 먼저 작성 → 현행 엔진에서 red 확인)**: **PA-1** S-2 250,800,000(현행 174,800,000) · **PA-2** S-3 523,500,000(현행 922,500,000) · **PA-3** B-1 3,652,485,176 + 관계별 3값 + 배당공제 2값 + 과세매출비율·거래비율 6값(현행 2,198,239,822) · **PA-4** F-1 토글(현행: Zod가 키를 strip → 계산됨 = red) · **초록 고정** B-2 66,960,000. 위 red 값은 §2 프로브가 «현행 엔진 ≠ 책자/손계산»을 이미 실측한 것이다.

---

## 6. 변경 지점 (file:line — 확인한 것만) · 14지점 중 엔진 담당 ①②③④⑧⑨⑫⑭

### 6.1 엔진(Layer 2)
| 파일(현재 줄) | 변경 | 착지 |
|---|---|---|
| `related-corp.ts`(575) | `:321-514` 수증자 루프의 ⑭·단계5~9를 `related-corp-relations.ts` 호출로 대체(`:336` 게이트 → 단일 술어), `:128-147` 직후 외국 토글 3줄 | ≈ 470 |
| `related-corp-relations.ts` **신규** | 관계 목록 구성·E·gain·⑮1·2호 배분·`RcRelationRow`·`Sec14Item` 조립 | ≈ 300 |
| `related-corp-foreign.ts` **신규** | `resolveRcForeignExclusion` | ≈ 45 |
| `related-corp-sec14.ts`(162) | `evalSec14n2/n4`에 `base`(rem) 인자, `via_relationship_not_calculated` 문구(`:124` switch) | ≈ 190 |
| `related-corp-sec14-notices.ts`(101) | `:80` `open` 술어 교체, `:97` 해석례 문구 → `sec14Clause24Notice`, `sec14ScopeNotice` 문구에서 «수증자 모든 출자관계» 서술 제거 | ≈ 105 |
| `related-corp-helpers.ts`(384) | `isRcSec14Candidate`·`RC_SEC10_PARTIAL_TYPES` export(`:236` `exclusionAmount` 인접) | ≈ 395 |
| `related-corp-era.ts`(133) | `resolveRcForeignTestBand(fiscalYearEndDate)` 3밴드(utc-date `parseISO`·`isBefore`, `new Date(x)` 금지) | ≈ 165 |
| `related-corp-sec14-types.ts`(110) | `RcRelationRow`·`Sec14Item` 보강·`Sec14NotAppliedReason` +1 | ≈ 160 |
| `types.ts`(718) · `gift-deemed-input-phase3.ts`(714) | import +1·필드(`relations`·`beneficiaryExcluded`·`sec14Clause24Notice`) / `RelatedCorpInput`에 `beneficiaryForeignExcluded?`(`:595-612`) | ≈ 726 / ≈ 722 |
| `legal-codes/inheritance-gift.ts`(`:479-499` 인접) | `RELATED_CORP_SEC1`=`상증령 §34의3①`·`RELATED_CORP_SEC10`·`RELATED_CORP_SEC14`·`GIFT_RULING` 5종(§3.8) | +20 |

### 6.2 14지점 (엔진 측)
| 지점 | 파일:줄 | 이번 작업 |
|---|---|---|
| ① 폼 상태 | `components/calc/deemed-gift/deemed-form-phase3.ts:160`(`rcEnterpriseSize` 인접) | `rcBeneficiaryForeign: boolean` (UI 시니어 구현) |
| ② initial | 같은 파일 `:389` | `false` |
| ③ normalize | **해당 없음** — `rc*` 폼은 `lib/stores`·`lib/storage`에 마이그레이션 코드가 없다(직전 계획 §5.2 grep 확인) → 키 누락 = OFF | (재확인: Do에서 `git grep rcBeneficiaryForeign`) |
| ④ API 변환 | `lib/calc/gift-deemed-api-phase3.ts:437-447`(return) + `:401-433`(`isRcSec14Visible` 4줄 통일: `:414`·`:422`·`:424`·`:430`) | `...(form.rcBeneficiaryForeign ? { beneficiaryForeignExcluded: true } : {})` · ⑭ 전송 게이트를 `isRcSec14Visible`(= 단일 술어)로 |
| ⑧ validate | `lib/calc/gift-deemed-validate-phase3.ts:510` | 게이트 술어 교체. 토글 ON이어도 R-1~R-6 그대로 요구(UI Q-1 (a)) — API/UI fallback 신규 도입 없음 → fallback 동기화 이슈 없음 |
| ⑨⑩⑪ | 해당 없음(감면 enum 없음) | — |
| ⑫ Zod | `lib/validators/gift-deemed-input-phase3.ts:283-291`(object 정의) | `beneficiaryForeignExcluded: z.boolean().optional()` — **strip 방지**(빠지면 엔진 미도달) |
| ⑫ refine | `lib/validators/gift-deemed-input-rc-refines.ts:34` | `(p.exclusionTypes ?? []).length > 0` → `!isRcSec14Candidate(p)`로 완화(문구 「⑩ 전액 호를 고른 매출처」). `gift-deemed-input.ts`(718줄)는 **손대지 않는다**(≥750 위험구간 회피) |
| ⑬ body spread | `DeemedGiftCalculator.tsx:80` `JSON.stringify(input)` 화이트리스트 없음(직전 계획에서 확인) | 변경 불요 — Do에서 Network body 확인 |
| ⑭ Route | `app/api/calc/gift-deemed/route.ts:63-66` — Zod `parsed.data`를 그대로 `calcDeemedGift`에 전달, Date 변환 없음 | 변경 불요 |
| ⑤⑥⑦ | UI 계획서 | 사이드바 합계는 ⑩3호 잔여·관계별 값 비반영(결과 후 표시) |

**3중 패턴 점검**: 게이트 술어 단일 소스(`isRcSec14Candidate`) → 엔진·⑫·⑧·④·⑤ 모두 같은 함수. `useEffect→store` 미러링 없음(토글은 onChange). 자동 안분 fallback 없음(비율 미입력 = 0원 제외 + 사유, ⑧이 차단). 외국 토글은 선언값만.

---

## 7. 법령 상수·매니페스트 (`verify:legal`)
- 상수 추가(§6.1): 문자열 리터럴 인용 금지. 해석례는 `GIFT_RULING` 객체.
- **매니페스트**: `lib/legal-verification/manifest/additions-inheritance-decree-gift-deemed.ts:196-226`의 `INH_DECREE.RELATED_CORP_GAIN`(ALL 모드)에 verbatim 키워드 추가 — ① 「외국인투자기업으로서 같은 항 제1호에 따른 외국인이 해당 외국인투자기업의 의결권 있는 발행주식총수 또는 출자총액의 100분의 50 이상을 소유하는 법인은 제외한다」 ② 「거주자 및 내국법인이 의결권 있는 발행주식총수 또는 출자총액의 100분의 30 이상을 소유」 ③ 「발행주식총수등(자기주식과 자기출자지분은 제외한다)으로 나눈 비율」 ④ 「지배주주등의 출자관계별로 다음 각 호의 어느 하나에 해당하는 금액을 과세제외매출액에 포함하여 계산한다」 ⑤ 「공시대상기업집단에 소속되지 아니하는 기업」. (키워드는 위 §1.1·§1.3에서 본문 verbatim 확인한 표현이다. 등록 후 `npm run verify:legal` — 이번 Plan에서는 미실행, Do에서 실행.)
- 부칙(2019.2.12. 제5조)·해석례 번호는 verify 대상이 아니므로 코드 주석에 «KoreanLaw MCP 2026-12-11 실측»을 남긴다.

## 8. 800줄 정책
`related-corp.ts` 575 → 약 470(분리로 오히려 줄어듦) · `related-corp-relations.ts` ≈300 · `types.ts` 726(≥750 위험구간 미만 — 타입 본문은 새 파일에) · `gift-deemed-input.ts` 718 **불변** · `gift-deemed-input-phase3.ts` 722 · `gift-deemed-validate-phase3.ts` 602(+3) · `gift-deemed-api-phase3.ts` 519(+≈10) · `deemed-form-phase3.ts` 442(+2). 신규 anchor 테스트는 파일당 ≤500줄로 분할.

## 9. 테스트·뮤테이션
- **신규**: `related-corp-per-relation.anchor.test.ts`(S-1~S-5·M-1·M-2·B-1·B-2·X-1~X-5, Σnet=subtotal, 관계별 비율 6값) · `related-corp-foreign.test.ts`(F-1~F-3·밴드 경계 2019-02-11/12·2020-02-10/11) · `related-corp-legacy-grid.rule.test.ts`(§4 규칙) · `__tests__/calc/gift-deemed-rc-sec10-3-sec14-pipeline.test.ts`(④→⑫→엔진, ⑧↔⑫ 격자 {⑩ 조합 5종}×{⑭ 입력 4종}=20칸) · 외국 토글 ④→⑫→엔진 body(T-f1).
- **갱신**: §4의 기존 11개 테스트 + 스냅샷 v2 + e2e 기대값.
- **뮤테이션 probe(Do에서 실행)**: M1 ⑭1호를 전 관계에 적용(현행 복귀)→PA-1 red · M2 3호를 간접에서 제외→PA-3 red · M3 `rem` 제거(⑩ 호 매출처 통째 제외 복귀)→PA-2 red · M4 1호에서만 `rem`→gross→S-4 red(제외액>매출) · M5 관계별 pretax→수증자 공통→B-1 red · M6 `chain.includes`→첫 법인만→M-2 red · M7 경로별 floor→묶음 floor→X-5 red(Q-1 (a) 선택 시) · M8 2·4호 경유 제한 제거→X-1 red · M9 외국 early-return 제거→F-1 red · M10 ⑮2호 hop 합 floor→경로 합 아님→(hop당 경로 ≥2 anchor 추가 필요) · M11 `relations` Σnet≠subtotal · M12 과세요건에 추가 제외 포함→X-4 red · M13 ④만 게이트 완화·⑫ 유지→파이프라인 red.
- 검증 명령: `npx vitest run __tests__/tax-engine/gift-deemed/ __tests__/calc/` · `npx tsc --noEmit` · `npm run verify:legal` · 브라우저 수동(폼→계산→결과, Network body에 `beneficiaryForeignExcluded`·⑩3호 매출처의 ⑭ 키 확인).

---

## 10. Q-n / V-n

### Q-n (사용자 결정 필요 — 2건)
| # | 질문 | 선택지 | 권장 |
|---|---|---|---|
| **Q-1** | **원 단위 floor 위치**: 관계별 이익을 **경로마다 floor해 합산**할지, **E가 같은 간접 경로는 비율을 합해 1회 floor**할지 | (a) 경로별 floor — 법 §45의3②「각각 계산한 금액을 합산」·영 ⑬「출자관계별로 각각 구분하여 계산한 금액을 모두 합하여」 문언 · 책자는 관계별 부표5 별도 작성 · UI `Σ relations.net = subtotal` 단순 · ⑮2호 hop 합과 일관. **구 격자 150건 변동**(27건은 간접 경로 ≥2의 −1~−2원) (b) E 같은 경로 묶음 1회 floor — 구 입력 913건 byte 동일 유지, 변동 123건(전부 ⑭1호 사유), 단 UI의 경로별 행에서 묶음 행 합산이 필요 | **(a)**. 차이는 ≤(경로 수−1)원이고 항상 감소 방향이라 납세자 불리 적용이 아니며, 기존 결정 「축 B 카드별 floor 합 ±수 원 = 법령상 올바름」과 같은 결을 따른다. 책자 [2]·사례2는 E가 모두 달라 (a)(b) 값이 같다 |
| **Q-2** | 영 §34의3① 지배주주 정의(외국인투자기업 제외)는 §45의4(사업기회)에도 같이 걸린다 — 같은 토글을 `business_opportunity`에도 달지 | (a) 이번엔 §45의3만, §45의4는 별건 (b) 같이 | **(a)**. 사용자 지시 범위 밖이고 §45의4는 폼·엔진이 별개 — 후속으로 같은 선언 필드(`beneficiaryForeignExcluded`)를 재사용하면 된다 |

### V-n (미검증 — 추정 금지, 확인 필요)
| # | 내용 | 처리 |
|---|---|---|
| V-1 | 다층에서 ⑭1호의 «그 간접출자법인을 경유» = 사슬 포함으로 읽음(2·4호 기존 술어와 동일). 책자·해석례는 깊이-1뿐 — 매출처가 사슬 중간 노드인 경우 M-2(780,000,000)와 «말단 노드만» 읽기가 다르다 | 기본값 = 사슬 포함 + `sec14Clause24Notice` 계열 고지(1호는 다층일 때만). 뒤집으려면 알려 주세요 — **2026-12-11 해소**: 상속증여세과-577 [병설](갑→A→B 관계에서 A·B 매출 모두 조정) · 법령해석과-3700(⑭1호는 간접출자관계에서만). 결과 카드 설명·미적용 사유에 인용 |
| V-2 | ⑩3호 잔여에 ⑭1·2·4호도 적용 — 228은 ⑭3호만. ⑭1호는 «제외액 합 ≤ 매출» 필연으로 일반 적용 | 결과에 amber 각주(UI Q-2 (a)와 정합) — **2026-12-11 일부 해소**: ⑭1호는 상속증여세과-517(⑩3호 차감 후 출자관계별 ⑭1호)로 근거 확보 → 각주는 ⑭2·4호 채택 시만. ⑩5호 일부 해당 사안은 법령해석과-3220(입력 화면에 행 분리 안내) |
| V-3 | 2호 단서 판정은 `ruling` 경로(⑱ 불요, V-12)이나 계산 관계는 `recipient`(⑱) 경로 — 지주회사가 ⑱이 아니면 적용 대상 관계가 없음 → `via_relationship_not_calculated` | 신규 사유로 고지 |
| V-4 | 관계별 세후영업이익(`pretaxProfit`)에 그 관계의 E를 쓴다 — 책자 작성사례[2]·사례2 원 단위 일치(실측)로 확인. 법 §45의3①2호 문언은 수혜법인 단위라 조문 직접 근거는 영 §34의3⑫3호 + 상속증여세과-82 | 확인 완료(근거 출처 명시) |
| V-5 | 2025.2.28. 개정(지배주주 정의 안으로 괄호 이동)의 부칙 적용례·2025.12.30.·2026.10.1. 반영본의 경과조치 — 본문 내용은 2024.9.15.본과 동일함만 확인 | 확인 필요. 토글은 선언이라 계산 영향 없음 — **2026-12-11 해소**: 신구대조(제35351호) 괄호 위치 이동·내용 동일, 부칙에 §34의3 적용례 없음 |
| V-6 | 외국 토글 시기 밴드: 부칙 제5조 「시행 이후 개시하는 사업연도분」 — 개시일 미입력이라 종료일 [2019-02-12, 2020-02-11) 구간은 단정 못 함 | 밴드 고지 — 2026-12-11 부칙 제29533호 제5조 원문 재확인. 개시일 입력이 없는 한계라 조회로 해소 불가(고지 유지) |
| V-7 | 서면법규과-1487은 구 영 §34의2 시기 회신(2012). 현행 §34의3도 거래비율의 기준일이 같은 구조임은 본문 대조했으나 개정 연혁 간 정합은 미대조 | 확인 필요 표기 |
| V-8 | ⑭4호 «간접출자법인의 특수관계법인에 대한 주식보유비율»의 직접+간접 합산: 재산세제과-4는 ⑭2·3호·⑩2·3호만 명시 | hint에 「준용 — 확인 필요」 |
| V-9 | 책자 부표5의 관계별 이익이 원 단위 절사인지 — 사례 값이 나누어떨어져 판별 불가 | Q-1 근거는 법 문언 |
| V-10 | ⑮2호 «출자관계» = 수증자가 직접 보유한 법인(firstHop) 묶음(직전 V-14)을 경로별 행에 귀속할 때 첫 행 귀속은 표시용 | 깊이-1에서는 모호성 없음 |
| V-11 | 영 §34의3⑥의 중소·중견 정의 조문번호(조특법 §5①→§6①, 공정거래법 §14→§31)는 시기별로 다름 — hint는 현행 기준 | hint 문구 «현행» 표기 |
| V-12 | `exclusionTypes ⊆ {sec10_3}` 게이트: ⑩3호 + 빈 슬롯은 열림. ⑩3호 + 전액 호는 닫힘(rem=0) — 엔진은 금액 기준, UI는 유형 기준이라 동치임을 anchor(S-5)로 고정 | Do에서 확인 |

---

## 11. UI 계획서(E-1~E-10) 합의·수정 요청
- **채택**: E-1(단일 술어 — 엔진이 `isRcSec14Candidate` export, UI 게이트는 위임) · E-2(경로 1개 + `viaCorpNames`) · E-3(`relations?: RcRelationRow[]`, 필드명·순서 E-9) · E-4(`commonExcludedAmount`·`remainderSales`·`commonClause`) · E-5(⑩3호 매출처에 ⑭ 입력 허용 — ⑫ refine 완화) · E-6(`beneficiaryForeignExcluded` 입력 / `beneficiaryExcluded` 결과 / era와 별개 필드, era 우선) · E-7(⑦ 집계도 E-1 술어) · E-10(anchor 같은 숫자 — §5 B-1).
- **수정 요청 3건**: ① **E-3 `RcRelationRow.kind`** 필드 추가(직접/간접 구분용) · ② **E-8**: `sec14ScopeInterpretationNotice` 생성 중단은 동의하되 2·4호 적용 시 **신규 `sec14Clause24Notice`** 가 나온다(§3.7) — 렌더 필요 · ③ **UI §5 hint**: 외국법인 30% 판정 문구를 «간접 소유 포함»으로 단정하지 말고 **종료일 3밴드**로 분기(`resolveRcForeignTestBand` 결과를 hint·고지에 사용: 종료일 < 2019-02-12 직접만 / ≥ 2020-02-11 간접 포함 / 사이 = 확인 필요).
- 확인 사항(UI Q-1 (a), Q-2 (a)): 엔진 의견 일치. 「Σ relations.net = subtotal」은 엔진 테스트로 고정(§9).

## 12. 작업량(추정 — 줄 수·파일 수 기반, 실측 아님)과 Do 순서
엔진: 신규 2파일 ≈350줄 + 기존 8파일 소폭(+≈120줄) · 테스트: 신규 5파일 ≈1,100줄 + 기존 11건 갱신 + 스냅샷 v2 · ④⑧⑫ 3지점 각 ≤12줄. **엔진 ≈ 1.5~2일, UI(UI 계획서 기준) 별도**.

**Do 순서(시퀀셜, 엔진 선행)**: ① Pre-Do red anchor PA-1~4 작성·red 확인 + 구 스냅샷 보존·`GIFT_RULING`·상수·매니페스트 키워드(`verify:legal`) → ② `isRcSec14Candidate` + 타입(`RcRelationRow` 등) → ③ `related-corp-relations.ts`로 루프 이관(**동작 불변 단계**: 관계별 E 동일 규칙으로 먼저 이관해 구 스냅샷 전건 byte 동일 확인) → ④ 관계별 1·2·4호 경유 적용 + ⑩ 잔여 + Q-1 floor → anchor green·기존 11건 재작성 → ⑤ 외국 토글(엔진·era 밴드) → ⑥ ④⑧⑫ 게이트 통일·Zod 필드(3중 패턴, 격자 20칸) → ⑦ UI(UI 시니어) → Check(`ui-engine-sync-checker`·`bkit:gap-detector`·뮤테이션 M1~M13).

### 자가 점검 (보고 전)
- useEffect→store 미러링: 없음 · 자동 안분 fallback: 없음(비율 미입력 = 0원 + 사유, 외국 토글은 선언만) · ⑧ 동기화: 게이트 술어 단일 소스로 ④·⑧·⑫·엔진·⑤ 일치(토글 ON도 종전 검증 유지라 신규 fallback 없음) · 문자열 리터럴 금지: 상수·`GIFT_RULING`로 · `Math.round` 없음(floor·BigInt) · 법령·해석례는 MCP 본문 확인(미확인은 V에 표시) · 프로브 코드는 repo에 없음(스크래치패드 결과 2파일만 남김).

---

## 13. Do 단계 확정 (2026-12-11) — 사용자 결정 + 엔진·UI 계약

### 13.1 사용자 결정
- **Q-1 = (a)** 출자관계(경로)마다 floor — 격자 27건 −1~−2원 변동 수용. **Q-2** 외국인투자기업 토글은 §45의3만(§45의4 별건).
- 권장안 채택: ⑩3호 잔여를 ⑭1·2·4호에 적용하면 결과 각주(V-2) · 토글 ON이어도 나머지 입력 검증 유지(UI Q-1 (a)) · ⑭1호 «경유» = 사슬 포함(V-1 «확인 필요» 유지).

### 13.2 UI 계획서 §12 E-1~E-10 ↔ 엔진 — 확정 계약(UI 시니어는 이 이름 그대로 소비)
| E | 확정 |
|---|---|
| E-1 | `lib/tax-engine/gift-deemed/related-corp-helpers.ts`에 `isRcSec14Candidate(p: { isRelated: boolean; exclusionTypes?: readonly string[] })`·`RC_SEC10_PARTIAL_TYPES = ["sec10_3"]` export. UI `gift-deemed-rc-graph-gate.ts`의 `isRcSec14Visible(row)`는 `isRcSec14Candidate({ isRelated: row.isRelated, exclusionTypes: row.exclusionTypes.filter(t => t !== "") })`로 **위임**(별도 정의 금지). 엔진·④·⑧·⑫·`related-corp-sec14-notices.ts` 전부 같은 함수 |
| E-2 | 관계 = 경로 1개. `RcRelationRow.viaCorpNames: string[]`(개인에 가까운 법인부터, 직접은 `[]`, 표시명만) |
| E-3 | `RcRecipientBreakdown.relations?: RcRelationRow[]` — **`kind: "direct" \| "indirect"` 추가**. 필드: `viaCorpNames`·`ownershipRaw`·`ownershipOver`·`sec13Excluded?`·`commonExclusion`·`sec14Exclusion`·`totalExclusion`·`taxableSalesRatio`·`tradeRatioForGain`·`tradeRatioOver`·`pretaxProfit`·`gain`·`dividendDeduction`·`net`·`sec14Items`. 불변식 `Σ net === subtotal`. 기존 필드는 «직접 출자관계 기준(직접보유 0이면 첫 간접 관계)»으로 존치 |
| E-4 | `Sec14Item`에 `commonExcludedAmount`·`remainderSales`·`commonClause?`(채택된 ⑩ 호 라벨 `"sec10_3"` 등 값 그대로) |
| E-5 | `RcSalesPartner.sec14n2/n4`·`intermediaryCorpShareholderId`·`rulingShareholderStakes`를 ⑩3호 매출처에도 허용 — ⑫ refine은 `isRcSec14Candidate`로 판정 |
| E-6 | 입력 `RelatedCorpInput.beneficiaryForeignExcluded?: boolean`(⑫ Zod optional boolean) · 결과 `beneficiaryExcluded?: true`(`eraBlocked`와 별개, era 우선) |
| E-7 | `sec14ScopeNotice`·`sec14UnconfirmedNotice` 집계도 E-1 술어 |
| E-8 | `sec14ScopeInterpretationNotice` 생성 중단(타입에 남김, 구 결과 렌더) + 2·4호가 하나라도 적용되면 신규 `sec14Clause24Notice?: string` |
| E-9 | `relations` 순서 = 직접 → 간접(노드 인덱스 순 경로 열거). ⑬ 1/1000 미만 경로도 행으로 남기되 `sec13Excluded: true`·`gain 0` |
| E-10 | anchor = `related-corp-per-relation.anchor.test.ts`(책자 [2] 3,652,485,176 · 관계별 3값 · 비율 6값) |
| 외국법인 hint | `resolveRcForeignTestBand(fiscalYearEndDate): "direct_only" \| "indirect_included" \| "check_needed" \| undefined`(종료일 < 2019-02-12 / ≥ 2020-02-11 / 사이)를 `related-corp-era.ts`에서 export. UI hint는 이 함수로 분기 |
| 폼 필드명 | ① `rcBeneficiaryForeign: boolean`(초기 `false`, 키 누락 = OFF) → ④가 `beneficiaryForeignExcluded: true`만 전송(OFF는 키 없음) |
| 근거 상수 | `GIFT_RULING`(`lib/tax-engine/legal-codes/inheritance-gift.ts`) — UI·결과·고지가 같은 해석례 문자열을 쓴다 |

### 13.3 Do 실측 정정 (구현 후)
- 격자 1,500건의 **digest 변동은 294건**이다(era 311건 포함 불변 1,206). 계획서 §4의 «150건»은 **값(`deemedGiftValue`)이 바뀌는 입력 수**였고 정확하다. 분류 — A) ⑭1호 관계 분리 **248**(값 변동 123 + 값은 같고 수증자 행의 «대표값» `additionalExclusion`·`totalExclusion`·`pretaxProfit`·`tradeRatioOver`만 달라진 125) · B) 경로별 floor **46**(값 변동 27 — 항상 감소, 수증자당 ≤ 경로수−1원 + 영업손실이라 subtotal 0 그대로이고 음수 간접이익 «표시 raw»만 ±1원 달라진 19). 테스트 `related-corp-legacy-grid.snapshot.test.ts`가 이 분류를 단언한다(구 값은 `…values.json`, 신 전체 고정은 `…snapshot.v2.json`).
- `Sec14Item.commonExcludedAmount`·`remainderSales`는 옛 저장 결과 호환을 위해 optional로 두었다(신 결과에는 항상 있다).
- 뮤테이션 12종 실측(관계 구분 제거·잔여 제거·게이트 구술어 복귀·경유 규칙 변경·토글 early-return 제거·클램프 제거·⑮ 귀속 변경): 11종이 빨갛고, M15(⑬ 제외 관계에 `kept` 가드)는 `over`가 이미 0이라 **동치 뮤턴트**여서 가드를 코드에서 제거했다.

### 13.4 Act 단계 정정 (점검 반영)
- **V-2 각주 기준**: `sec14RemainderNotice`는 ⑩3호 잔여에서 나온 금액이 **⑭1·2·4호로 채택**(해당 호 금액 > 같은 매출처 ⑭3호 금액)됐을 때만 붙는다. ⑭3호가 이기거나 같은 금액이면 각주 없음(재산세제과-228이 명시한 사안).
- **⑭1호 후보 `viaCorpName`**: 엔진이 간접출자법인 표시명을 채운다(경유하지 않는 관계의 미적용 후보 포함). UI의 `?? 매출처명` 대체는 폴백으로만 남는다.
- **⑩3호 보유비율 ⑫**: `refineRelatedCorpGraph`가 `beneficiaryStakeInPartner` 누락·0·50% 이상을 ⑧과 같은 술어(④ 변환 반올림 결과 — `numer ≤ 0` / `numer×2 ≥ denom`)로 막는다. ⑧도 문자열 `parseDecimal`이 아니라 `rcParseRatio`로 판정하도록 맞췄다(0.004%·49.996% 경계).
- **외국법인 토글 ON 결과 톤**: `beneficiaryExcluded`이면 `DeemedGiftResultView`의 붉은 「증여세 미적용」 문단을 내지 않고, 수혜법인 제외 박스가 사유와 시기 안내(`rcForeignTestBandText`)를 전한다. 다른 유형의 미적용 렌더는 불변.
- **근거 표기**: 해석례는 `GIFT_RULING` 상수에서만(UI hint 5곳·era 문구). 신고안내 «⑭4호» hint는 「재산세제과-4는 ⑭2호·3호만 명시, 4호는 같은 해석 준용(확인 필요)」.
- `snapshot.v2.json`은 위 두 echo 변경(`candidates[].viaCorpName`·각주 기준)으로 재생성 — 값·분류 단언(`snapshot.test.ts` 규칙 테스트)은 불변.
