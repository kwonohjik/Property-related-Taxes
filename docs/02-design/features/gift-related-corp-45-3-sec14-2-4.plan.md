# §45의3 일감몰아주기 — 상증령 §34의3⑭ 2호·4호 + 다층(3단계 이상) 출자구조 엔진 통합 계획서 (Plan 단계, 엔진 측, **개정 2판**)

> 작성: 2026-12-11 · 상증·증여 엔진 시니어 · **Plan 단계 산출물 — 코드 수정·커밋 없음.**
> 개정 사유: 사용자 결정 2건 반영 — (1) Q-1=**A안**(2·4호 금액을 수증자의 모든 출자관계에 적용, B안·경로 그룹별 floor는 폐기) (2) 범위=**다층(3단계 이상) 출자구조까지 확장**(최소 범위안 기각).
> 짝 문서: `gift-related-corp-45-3-sec14-2-4.ui-plan.md`(UI 시니어, 1판 기준 — 다층 입력 위젯은 이 문서 §3.1 모델 확정 후 UI 측 개정 필요).
> 검증 기준: file:line은 워크트리 `rc-sec14`(master `85590b0c9`)에서 Read/grep으로 확인한 것만 적었다. 숫자는 (가) 현행 엔진 **probe 실측** / (나) **손계산(Python Fraction 포함)** 으로 표에서 구분했다. 못 찾은 근거는 V-n, 사용자 결정은 Q-n.

---

## 0. 결론 요약

**적용한 결정**
- **A안**: ⑭2호·4호 금액은 그 수증자의 **모든 출자관계**(직접·간접)의 과세제외매출액에 넣는다. 1·3호와 같은 수증자 단위 `additionalExclusion`(매출처 단위 max, 매출처 간 합산)이며 경로별 재구성은 없다. 결과에 「출자관계 적용 범위 해석례 미확보 — 확인 필요」 고지(`sec14ScopeInterpretationNotice`).
- **다층 확장**: 입력이 「법인이 법인을 보유」하는 구조를 표현한다. 영 §34의3②(각 단계 직접보유비율의 곱, 경로 여럿이면 합) · ⑱ 1·2·3호 판정 · ⑧ 수증자 판정 · ⑬ 1/1000 제외·우선차감 · ⑭1호 · ⑮2호 · §34의3① 표시용 지배주주 판정이 **하나의 소유 그래프**에서 나온다.
- 채택: 호별 독립 입력 · 선언 OFF=불성립+고지 · 4호 가목 (a)+(b) 명부 자동 불성립 · 4호 시기 게이트 · Q-8 별건.

**바뀐 입력 모델(요약, 상세 §3.1)**
```ts
// RcSalesPartner (gift-deemed-input-phase3.ts:525) — 2호·4호 (1판과 동일, A안이라 via는 「단서 판정용」으로만 쓴다)
sec14n2?: RcSec14Link<RcSec14n2Facts>;  sec14n4?: RcSec14Link<RcSec14n4Facts>;
// RcIntermediaryCorpItem (…:495) — 다층 확장은 optional 2필드 추가뿐
corpOwners?: { corpId: string; ratio: Frac }[];  // 이 법인을 보유한 «상위 법인»(= 다른 intermediaryCorps[].corpShareholderId)
name?: string;                                   // 수혜법인 직접 주주가 아닌 «상위 전용 법인» 표시명
```

**핵심 설계 3줄**
1. **소유 그래프 단일 소스** — `intermediaryCorps[]`를 노드(법인) 목록으로 일반화(`owners`=개인 보유자, `corpOwners`=법인 보유자, `stakeInBeneficiary`=수혜법인 직접 지분). 경로 열거(개인→법인…→수혜법인)·⑱ 분류(1호→2호→3호 고정점)·표시용(ruling)/수증자용(recipient) 두 모드를 새 파일 한 곳에 두고 §45의3 엔진·⑧/⑫ 검증·§45의5가 같은 함수를 쓴다(`single-source-engine-helper`).
2. **하위 호환 = 「구 입력은 깊이-1 그래프」** — `corpOwners` 없는 구 입력은 분류가 1호뿐이고 경로가 법인당 1개라 구 헬퍼와 **동일 경로·동일 BigInt 곱**이 된다. 노드 키는 배열 인덱스(중복 id 행의 경로 배가까지 보존), 헬퍼 export 이름·시그니처 유지(`specific-corp.ts` 무변경). 회귀 기준 = 기존 `related-corp*.test.ts` 13파일의 **금액·비율 단언 무변경 통과** + 구/신 엔진 **차분(differential) 스냅샷 byte 동일**.
3. **정밀도는 BigInt 분수로 끝까지** — 다층 곱은 4~5단계에서 분모가 1e16~1e20으로 `Number` 안전범위를 넘는다(Python 실측 §4 M-8). 경로 비율·초과비율·`applyTwoFractions` 입력은 `FracBig`로 유지하고 `Number`로 내리는 곳은 echo(표시 전용)뿐이다. 그래프 이상(순환·고아·합계>100%)은 ⑧/⑫가 같은 함수 `validateOwnershipGraph`로 차단하고 엔진은 순환 시 throw.

---

## 1. 조문·연혁 확인 (KoreanLaw MCP, 2026-12-11)

### 1.1 현행 본문 (상증령 시행 2026.10.1., MST 290845)
- ⑭ 2호·4호 verbatim은 지시서와 일치(2호 단서 「지배주주등이 수혜법인 및 특수관계법인과 지주회사를 통하여 각각 간접출자관계에 있는 경우로 한정한다」, 4호 가·나·다목).
- ②: 「간접출자관계」 = 「개인과 해당 법인 사이에 주식보유를 통하여 **한 개 이상의 법인**(간접출자법인)이 개재되어 있는 경우」, 간접보유비율 = 「각 단계의 직접보유비율을 모두 곱하여」, 둘 이상이면 「각각의 간접출자관계에서 산출한 비율을 모두 합하여」. → **⑱ 요건은 ②의 정의에 없다**(2호 단서는 ②의 용어를 쓴다 → §3.5).
- ⑧ 지배주주 친족: 「제18항 각 호의 어느 하나에 해당하는 간접출자법인을 통하여 수혜법인에 간접적으로 출자하는 경우의 간접보유비율」을 직접보유비율과 합산.
- ⑬: 증여의제이익은 「출자관계(간접보유비율이 1천분의 1 미만인 경우의 해당 출자관계는 제외한다)별로 각각」, 후단 「간접출자관계가 두 개 이상인 경우에는 각각의 간접보유비율 중 작은 것에서부터 뺀다」.
- **⑱** (법 §45의3②의 「대통령령으로 정하는 법인」): 1호 「지배주주등이 발행주식총수등의 100분의 30 이상을 출자하고 있는 법인」 · 2호 「지배주주등 및 제1호에 해당하는 법인이 발행주식총수등의 100분의 50 이상을 출자하고 있는 법인」 · 3호 「제1호 및 제2호의 법인과 수혜법인 사이에 주식등의 보유를 통하여 하나 이상의 법인이 개재되어 있는 경우에는 해당 법인」.
- **⑮2호**(이번 재확인, verbatim): 「간접출자법인으로부터 받은 배당소득: 배당소득 × 제13항에 따라 계산한 **간접 출자관계의 증여의제이익** ÷ ([**간접출자법인의 사업연도 말일 배당가능이익** + (수혜법인의 사업연도 말일 배당가능이익 × **간접출자법인의 수혜법인에 대한 주식보유비율**)] × **지배주주등의 간접출자법인에 대한 직접보유비율**)」.
- 상증법 §45의3①: 「주식보유비율」 = 「수혜법인의 발행주식총수 또는 출자총액에 대하여 직접 또는 간접으로 보유하는」 비율(이 조·§45의4·§45의5 공용 용어).
- 상증령 §2의2①6호·7호: 본인 등이 발행주식총수등의 100분의 30 이상(6호)·100분의 50 이상(7호) 출자한 법인 = 특수관계인 → 4호 가목 (b)의 근거.

### 1.2 ⑭2호·4호 연혁 (본문 직접 대조 — 1판과 동일, 변경 없음)

| 시행 | 공포 | MST | 당시 조·항 | 2호 | 4호 |
|---|---|---|---|---|---|
| 2014.2.21. | 영 제25195호 | — | §34의2⑫ 신설 | 신설 | 없음 |
| 2017.2.7. | 영 제27835호 | 191562 | §34의2⑫ | 동일 | 없음 |
| 2019.2.12. | 영 제29533호 | 207815 | §34의2⑫ (참조 정정) | 동일 | 없음 |
| **2020.2.11.** | 영 제30391호 | 214253 | **§34의3⑫** (조 번호 이동) | 동일 | **신설** |
| 2023.1.12.(시행본) | — | 247645 | §34의3⑫ | 동일 | 동일 |
| 2023.2.28. 이후 | — | 290845 | §34의3⑭ | 동일 | 동일 |

- 부칙(영 제30391호, MST 214253 직접 조회): 제6조 「제34조의3제8항 및 제12항의 개정규정은 이 영 시행 이후 신고하는 분부터 적용한다.」 → 4호는 신고일 기준. **2호는 시기 게이트 불필요**, **4호만** 필요.
- **V-4 일부 해소**: 법인세법 §60①(현행 시행 2026.7.1.) verbatim 「각 사업연도의 종료일이 속하는 달의 말일부터 3개월(성실신고확인서를 제출하는 경우에는 4개월) 이내」, ⑦ 「감사 미종결 시 1개월의 범위에서 연장」. 증여세 신고기한 = 법 §68① 단서 「법인세법 제60조제1항에 따른 과세표준의 신고기한이 속하는 달의 말일부터 3개월이 되는 날」. → **게이트는 연장 없는 일반 신고기한 기준**으로 정하고, 성실신고확인·감사연장은 신고기한이 1개월씩 늦어 경계(2019-07-31 종료분: 일반 2020-01-31 <2/11, 연장 시 2020-02-29 ≥2/11)가 달라지므로 밴드 고지(V-4 잔여: 2019~2020 시행 법인세법 문언 미대조).

### 1.3 해석례 조사 (1판 결론 유지)
- 상속증여세과-82(2014.4.2.): ⑫(현 ⑭) 추가 과세제외는 「지배주주등의 출자관계별로」 세후영업이익(과세매출비율)과 초과 거래비율 계산에 포함하되 **과세요건 판단에는 포함하지 않는다**(현 엔진 구조와 일치).
- 2호·4호의 출자관계 적용 범위·주식보유비율 직·간접·가목 「보유」 범위: 해석례·집행기준·책자 **미확보**(V-1~V-3). 사용자가 A안으로 결정(근거 없는 불리 적용 회피).
- ⑱ 2·3호·다층 경로의 적용에 관한 해석례도 이번 조사(nts 「일감몰아주기 간접출자법인」 1건: 서면-2023-상속증여-1235 — 합병 후 간접출자법인 ⑱1호 판단, 30% 미만은 1호 아님)에서 **직접 근거 없음**(V-11).

---

## 2. 쟁점별 답 (개정)

### 쟁점 1 — 「출자관계별로」의 범위 → **결정됨: A안**
수증자 단위 `additionalExclusion`에 2·4호 금액을 넣는다. 1·3호와 같은 구조라 변경이 작다. 2호 단서·4호 요건은 **수증자 단위 가부 판정**(§3.5)으로만 걸러낸다. 고지: 「출자관계 적용 범위 해석례 미확보 — 확인 필요」(V-1).

### 쟁점 2 — 「주식보유비율」 직·간접, 입력 vs 도출 → **단일 비율 입력 유지(도출 불가 — Q-1)**
- 법 §45의3① 정의어는 직·간접 모두(§1.1). 2·4호의 「그 지주회사의/간접출자법인의 특수관계법인에 대한 주식보유비율」도 정의어를 따른다고 보아 **직접+간접 합산값 입력**(hint 고지, V-2).
- **다층 모델에서 도출 가능한가 — 검토 결과**: 도출하려면 특수관계법인 B를 그래프 노드로 두고 B의 **보유자 명부(지주회사 H→B 지분, 상위 경로)** 를 입력받아야 한다. B는 수혜법인으로 이어지지 않는 노드라 「수혜법인까지 이어지지 않는 법인」 차단 규칙과 충돌하고(예외 필요), 입력은 비율 1개보다 **늘어난다**(B에 대한 경로 전부). 3호(`rulingShareholderStakes`)도 같은 사정이라 별도 모델이 필요하다 → **이번 범위에서는 입력 유지**, 후속으로 「B 노드 입력 시 도출」을 옵션화할 수 있다(Q-1).

### 쟁점 3 — 지주회사·손자회사·다층 구조 표현 → **가능(이번 확장의 본체, §3.1)**
- 자회사형(H→A), **손자회사형(H→C→A)**, 간접출자법인 X의 자법인형 모두 노드·`corpOwners`로 표현한다. H는 수혜법인 직접 주주가 아니어도 노드가 될 수 있다(`stakeInBeneficiary` = 0/1, `name` 지정).
- 2호 단서 「지주회사를 통하여 각각 간접출자관계」는 **그래프에서 판정**한다(§3.5).

### 쟁점 4 — 요건 판정: 입력 구조 vs 선언 (1판 유지 + 다층 반영)

| 요건 | 판정 주체 |
|---|---|
| 2호: 수증자 r이 지주회사 H를 통한 수혜법인 간접출자관계를 가짐(단서 전단) | **엔진(그래프)** — r→…→H→…→A 경로 존재(⑱ 불문, ② 정의 그대로) |
| 2호: r이 H를 통해 특수관계법인 B와 간접출자관계(단서 후단) | **선언**(`partnerIsOtherSubOrGrandchild`) + 비율 입력>0 — B 쪽 경로는 입력에 없음 |
| 2호: 지주회사 해당·수혜법인 자회사/손자회사·B가 다른 자회사/손자회사 | **선언**(facts 3개) |
| 4호: via X가 ⑱ 간접출자법인(1·2·3호) / r이 X 경유 경로를 가짐 | **엔진**(분류·경로) |
| 4호 가목 (a) 지배주주등(self/relative)의 수혜법인 직접 보유 | **엔진**(명부) — 직접 보유는 간접 포함 여부와 무관하게 「보유」 |
| 4호 가목 (b) X 외의 ⑱1·2호 법인(= 영 §2의2①6·7호 특수관계인)이 수혜법인 주식 직접 보유 | **엔진**(`stakeInBeneficiary>0` 노드) |
| 4호 자법인 관계·가목 잔여(B 주주)·나목·다목 | **선언**(facts 4개) |

선언 하나라도 false/누락 = 그 호 불성립 + `sec14UnconfirmedNotice`(차단 아님). 비율 ≤0은 금액 0(관문은 ⑧/⑫, 자동 안분 없음).

### 쟁점 5 — 행위시법 → §1.2 (2호 무게이트 / 4호 신고 시점 게이트, 연장 경계는 밴드 고지)
4호 게이트: 증여세 신고기한(일반 기한) < 2020-02-11 → 불성립+고지. 종료일 2019-08-01~2019-12-31 구간은 「신고일이 2020.2.11. 전이면 4호 미적용」 한 줄. **다층 확장 자체는 시기 게이트 없음** — ②·⑱ 본문은 2018-01-01 이후 현행과 동일(⑱ 1~3호 verbatim이 2018.2.13. 개정 표기 이후 동일: 현행 본문의 ⑱ 개정 표기 2013.2.15·2014.2.21·2018.2.13·2023.2.28 — 시행본 개별 대조는 V-5).

### 쟁점 6 — 법령 상수·매니페스트
- `GIFT.RELATED_CORP_SEC14_HOLDING: "상증령 §34의3⑭2호"`, `GIFT.RELATED_CORP_SEC14_SUBCORP: "상증령 §34의3⑭4호"`(괄호 법률번호 금지), `GIFT.RELATED_CORP_SEC18: "상증령 §34의3⑱"`.
- 커버리지 게이트는 조 단위 — `상증령 §34의3`은 `INH_DECREE.RELATED_CORP_GAIN`(`additions-inheritance-decree-gift-deemed.ts:196`)이 이미 덮는다. 항·호 감시는 키워드 verbatim 추가로 지킨다(ALL): 2호 「그 지주회사의 특수관계법인에 대한 주식보유비율을 곱한 금액」 · 2호 단서 · 4호 「그 간접출자법인의 특수관계법인에 대한 주식보유비율을 곱한 금액」 · 4호 가목 · ⑱2호 「지배주주등 및 제1호에 해당하는 법인이 발행주식총수등의 100분의 50 이상을 출자하고 있는 법인」 · ⑱3호 「제1호 및 제2호의 법인과 수혜법인 사이에 주식등의 보유를 통하여 하나 이상의 법인이 개재되어 있는 경우에는 해당 법인」. 등록 후 `npm run verify:legal`(미실행 — V-10).
- 4호 부칙(영 제30391호 제6조)은 상수화하지 않고 `related-corp-era.ts` 주석·고지에 인용.

---

## 3. 엔진 설계

### 3.1 소유 그래프 모델과 하위 호환

**노드 = `intermediaryCorps[]`의 한 행** (키 = 배열 인덱스).

```ts
interface RcIntermediaryCorpItem {            // gift-deemed-input-phase3.ts:495 (기존 필드 전부 유지)
  corpShareholderId: string;                  // 노드 id. 수혜법인 직접 주주(법인)이면 shareholders 행 id, 상위 전용 법인이면 별도 id
  stakeInBeneficiary: Frac;                   // 수혜법인 직접보유비율. 상위 전용 법인은 {numer:0, denom:1}
  distributableProfit?: number;               // ⑮2호 분모
  owners: { individualId; ratio; dividendIncome? }[];   // 이 법인의 «개인» 보유자 (기존)
  // ── 신규(optional) ──
  corpOwners?: { corpId: string; ratio: Frac }[];       // 이 법인의 «법인» 보유자 — corpId = 다른 노드의 corpShareholderId
  name?: string;                                        // 상위 전용 법인의 표시명(내부 id 비노출)
}
```
- 엣지 방향: 「보유자 → 피보유 법인」. 개인 i가 노드 N을 보유 = `N.owners[i]`, 법인 M이 N을 보유 = `N.corpOwners[M]`, N이 수혜법인을 보유 = `N.stakeInBeneficiary`.
- 예: 갑→H 50%, H→C 100%, C→A 60% = `[{H: stake 0, name:"H", owners:[갑50%]}, {C: stake 60%, corpOwners:[{H,100%}]}]` + `shareholders`에 C(법인, 직접 60%).
- **shareholders 행**: 수혜법인 직접 주주(법인 포함)만. 상위 전용 법인은 shareholders에 없다(R-4 「직접지분 합계 100%」 불변).

**하위 호환(핵심)**

| 항목 | 방법 |
|---|---|
| 구 입력(2단계) 수용 | 새 필드 전부 optional. `corpOwners` 없음 = 깊이-1 그래프. **변환 불필요**(구 형태가 그대로 신 모델의 부분집합) |
| 경로 동일성 | 깊이-1에서 경로 = 「개인 → 법인 → 수혜법인」 법인당 1개, 비율 = `owner.ratio × stakeInBeneficiary`(구 `computeIndirectPaths`와 같은 BigInt 곱·같은 순회 순서). `IndirectPath`의 기존 필드(`corpShareholderId`·`numer`·`denom`)는 유지하고 `firstHopCorpId`·`corpChain` 추가 |
| ⑱ 분류 | 2호는 «1호 법인 보유자», 3호는 «상위 1·2호 법인»이 필요 → `corpOwners` 없는 입력은 둘 다 공집합 → 분류 = 1호뿐 = 구 `isIntermediarySec18` |
| 노드 키 | **배열 인덱스**. 같은 `corpShareholderId`가 두 행이어도 별개 노드(경로 배가 동작 보존 — ⑧/⑫가 막는 입력이지만 엔진 테스트가 그 동작을 볼 수 있다). `corpOwners.corpId`·`intermediaryCorpShareholderId`(⑭1호) 해소는 «첫 일치 행»(구 `find`와 동일) |
| 헬퍼 export | `computeIndirectRatio`·`computeIndirectRatioBig`·`isIntermediarySec18`·`isSec18SalesPartner`·`partitionSec13Paths`·`splitIndirectOverByPath`·`sumIndirectPaths` 이름 유지(새 그래프 모듈 re-export). `specific-corp.ts:294·511`(§45의5, `"ruling"` 모드) **무변경**. `isIntermediarySec18(corp, rulingGroupIds)`의 2인자 시그니처는 분류 맥락이 필요해 `classifySec18(nodes, rulingGroupIds)`로 바뀌고, 호출부는 `related-corp.ts`뿐(grep 확인) |
| 저장 이력 | 폼 상태는 문자열 optional 추가뿐 → 구 이력 복원 OK. 저장된 **결과**는 `sec18ScopeNotice?` 필드를 deprecated로 존치(신규 미생성)하고 UI는 값이 있으면 렌더(옛 결과 표시 보존) |
| 회귀 기준 | ① 기존 `__tests__/tax-engine/gift-deemed/related-corp*.test.ts` 13파일(+`specific-corp-indirect-holding.test.ts`·`__tests__/calc` rc 파이프라인)의 **금액·비율 단언 무변경 통과**. ② 문구 단언 2건만 의도 갱신: `related-corp-sec13-min-ratio.test.ts:142-159`(`sec18ScopeNotice`), `related-corp-exclusion-sales.test.ts:302-328`(`sec14ScopeNotice`). ③ **차분 스냅샷**: Do 1단계에서 현 master 엔진을 대표 입력(기존 테스트 입력 전수 + 2단계 무작위 수천 건, W10의 6,534건 방식)으로 돌려 JSON을 고정하고 신 엔진과 byte 비교 |

### 3.2 ⑱ 분류 (`classifySec18(nodes, rulingGroupIds)`) — 조문 verbatim 대응

```
R = 지배주주등(= rulingGroupIds, relation self/relative 개인)
c1 = { N : Σ_{i∈R} N.owners[i].ratio ≥ 30% }                       // ⑱1호 — 구 판정과 동일(직접 출자 합)
c2 = { M : Σ_{i∈R} M.owners[i].ratio + Σ_{N∈c1} M.corpOwners[N].ratio ≥ 50% }   // ⑱2호
c3 = { P : ∃ N∈(c1∪c2), N≠P, 노드 N이 …→ P →… 수혜법인으로 «주식 보유 사슬»로 이어짐 }  // ⑱3호 개재법인
sec18 = c1 ∪ c2 ∪ c3
```
- 「출자」는 직접 출자로 읽는다(1호 구 판정과 같은 읽기, 2호의 「제1호에 해당하는 법인」도 직접 보유 합산). 재귀(2호 법인이 다시 보유자)는 조문에 없다 → c2는 c1만 참조.
- 비교는 BigInt 분수(`acc×100 ≥ 30×den`, 구 `isIntermediarySec18` 방식).
- **경로 필터(수증자 모드)**: 경로상 **모든 법인이 sec18**일 때만 ⑧·이익에 산입한다. 근거는 3호의 존재 취지(1·2호 법인과 수혜법인 사이 법인을 ⑱로 끌어들여 사슬을 잇는다) — 사슬 중간에 ⑱가 아닌 법인이 끼면 끊긴다. 조문이 「통하여」만 쓰고 모든/일부를 가르지 않으므로 **세액이 낮은 쪽(모든 법인 ⑱)** 을 택하고 V-11로 등록(구 2단계 입력에서는 법인 1개라 두 읽기가 일치).
- 표시용(ruling) 모드는 ⑱ 필터 없이 **모든 간접출자관계**(②의 정의 그대로).

### 3.3 경로 열거와 비율 (`related-corp-ownership-graph.ts` 신규, ≈280줄)

- `enumeratePaths(personId, nodes, mode, rulingGroupIds)`: 개인 → `N.owners`에 있는 노드 → (`stakeInBeneficiary>0`이면 경로 완성) 및 `corpOwners`로 이어지는 하위 노드로 DFS. 단순 경로(노드 재방문 금지), 경로 수 상한(§3.7).
- 경로 비율 = 각 단계 직접보유비율의 곱(BigInt), 합산은 공통분모 약분 합(분모 곱 폭증 방지 — `sumFracsBig`는 LCM+gcd로 약분).
- `IndirectPath` = `{ corpShareholderId(=첫 법인 id, 구 필드), firstHopCorpId, corpChain, numer, denom }`.
- 경유 법인별 «수혜법인에 대한 주식보유비율»(⑮2호 분모): `holdingInBeneficiary(N)` = N→…→A 경로 곱의 합(직접+간접, 법 §45의3① 정의어). 깊이-1이면 `stakeInBeneficiary` 그대로.

### 3.4 확장이 닿는 축 — 전수

| 축 | 현행(file:line) | 다층 후 |
|---|---|---|
| §34의3① 지배주주 표시 판정 | `related-corp.ts:156-164` `computeIndirectRatio(.., "ruling")` | 같은 열거기 `ruling` 모드(⑱ 불문, ② 정의). **표시 전용**·세액 무관 불변 |
| ⑧ 수증자 판정 | `:266-274` `"recipient"` 모드, 합산 후 한계보유비율 초과 | `recipient` 모드(경로상 모든 법인 ⑱). 합산 분수는 BigInt 비교(`totalNumer×100 > totalDenom×marginal` 그대로, 분모만 커짐) |
| ⑬ 1/1000 제외 | `:331-333` `partitionSec13Paths` — «경로별» | 경로 단위(다층 곱이 1/1000 미만이면 해당 출자관계 제외, 정확히 1/1000은 유지) |
| ⑬ 간접 우선차감·작은 것부터 | `:335-339`, `splitIndirectOverByPath`(`helpers:361`) | 경로 단위 정렬·차감. 합 = 합산 `indirectOver`(S15-SPLIT 불변식 유지) |
| ⑭1호 | `:297` `isSec18SalesPartner` — 노드 1호 판정 | 매출처 노드 ∈ sec18(**1·2·3호**) — 상위 전용 법인(H)에 대한 매출도 1호 대상 |
| ⑮2호 | `:376-396` 경로(=법인)별 이익·`corp.stakeInBeneficiary` | **그룹 = 수증자가 직접 보유한 법인(첫 법인)** — 그 법인을 시작으로 하는 경로들의 `over`를 합한 이익 × 해당 법인의 `holdingInBeneficiary`(분모), `owners[r].ratio`(수증자의 해당 법인 직접보유비율), 해당 법인 `distributableProfit`. 조문의 「지배주주등의 간접출자법인에 대한 **직접**보유비율」이 첫 법인과 정확히 맞는다. 깊이-1에서는 그룹=경로 1개로 현행과 동일 |
| ⑩ 이외 §45의5 | `specific-corp.ts:294·511` `"ruling"` 모드 | **코드 무변경**. 새 열거기가 `corpOwners`를 받으면 자동으로 다층 수용(입력 UI·⑧·⑫는 §45의3만 — Q-2) |
| `sec18ScopeNotice` | `:458-465` | **삭제**(⑱2·3호를 이제 판정). 대신 `sec18Classification` echo(법인별 1/2/3호/미해당)로 어느 법인이 간접보유에서 빠졌는지 투명하게 보인다 |

### 3.5 ⑭ 2호·4호 판정 (A안 — 수증자 단위, 단순)

```
for r in recipients; for p in 특수관계·⑩미해당 매출처:
  n1 = isSec18SalesPartner ? p.salesAmount : 0                       // 현행(⑱ 1·2·3호로 확장)
  n3 = rulingShareholderStakes[r] ? floor(p.salesAmount × stake) : 0 // 현행
  n2 = evalSec14n2(p, r)  // {applied, amount} | {applied:false, reason}
  n4 = evalSec14n4(p, r)
  additionalExclusion += max(n1, n2, n3, n4)                         // 매출처 단위 max, 매출처 간 합산 (현행 :293-304 구조 그대로)
```
- **`evalSec14n2(p, r)`**: ① facts 3개 true ② `via` 노드 H 존재 ③ **수증자 r이 H를 경유하는 간접출자관계를 가짐** = `enumeratePaths(r, ruling 모드)` 중 `corpChain ∋ H` 경로 ≥1 (⑱ 불요 — 2호 단서가 ②의 「간접출자관계」 용어를 쓰므로. V-12) ④ 금액 = `safeMultiplyThenDivide(p.salesAmount, stake)`. 단서의 「각각」 후단(r이 H를 통해 B와도 간접출자관계)은 B 쪽 경로 입력이 없어 선언+비율>0.
- **`evalSec14n4(p, r)`**: ① facts 4개 true ② `via` 노드 X ∈ sec18 ③ 수증자 r이 X를 경유하는 경로 ≥1(recipient 모드) ④ 시기 게이트 ⑤ 가목 (a)(b) 자동 ⑥ 금액.
- **사람 단위 판정의 귀결**: 같은 매출처라도 H를 경유하는 수증자에게만 2호가 적용되고 H를 거치지 않는 수증자(예: 수혜법인 직접 보유만 있는 친족)에게는 불성립 — 금액은 적용된 수증자의 **모든 출자관계**에 들어간다(A안). 케이스 C-3.
- 과세요건 판정은 `commonExclusion`(⑩)만 사용(상속증여세과-82) — 현행 `:195-202` 불변.

### 3.6 정밀도 (다층 곱 분모 폭증)

- Python 실측: 비율 5단계(각 99.99%)의 경로 비율 = 99950009999000049999 / 10^20 — 분자·분모 모두 `Number.MAX_SAFE_INTEGER`(9.007e15) 초과(4단계도 분모 10^16·분자 9.996e15). 구 `reduceFracBig`는 약분 후 `Number`로 내리는데 다층에서는 약분해도 안전범위 안에 든다는 보증이 없다(helpers 주석이 이미 경고).
- 방침: 경로 열거·합산·한계보유비율 차감(`fracMin`·`fracMaxZeroSub`)·`applyTwoFractions`의 f2 입력을 **`FracBig`** 로 확장(Number Frac는 BigInt로 승격해 같은 산식 — 깊이-1 결과 동일). `Math.round` 없음, floor는 BigInt 나눗셈 1회.
- echo(`directRatioRaw`·`indirectRatioRaw`·`*OwnershipOver`)는 표시 전용: 약분 후 안전범위면 그대로, 넘으면 분모 10^12 고정 floor 값(표시만 — 세액 경로에 쓰지 않는다).
- 합산: `sumIndirectPaths`의 분모 곱 누적(경로 수에 지수)을 **LCM 기반 약분 합**으로 교체(결과 분수 동일, 크기만 작아짐).

### 3.7 그래프 이상 입력 (`validateOwnershipGraph(nodes, shareholders) → string | null`, ⑧·⑫ 공용)

| # | 이상 | 처리 |
|---|---|---|
| G-1 | **순환 보유**(N1이 N2를, N2가 N1을 — 자기 참조 포함) | 위상정렬(Kahn)로 검출 → ⑧/⑫ 차단. 엔진은 throw(`TaxCalculationError`, 코드는 `tax-errors.ts` 기존 입력 오류 코드 중 적합한 것 확인 필요 — V-13) |
| G-2 | `corpOwners.corpId`가 노드 목록에 없음(고아) | 차단(RC-H와 같은 취지) |
| G-3 | 노드별 보유자 합계(개인 owners + corpOwners) > 100%(±0.01%p) | 차단 |
| G-4 | 수혜법인으로 이어지지 않는 노드(`stake=0`이고 하위 노드도 없음) | 차단(결과에 영향 없는 죽은 입력이 «화면에 없는 값»이 되는 것 방지) |
| G-5 | 보유자 없음(owners·corpOwners 모두 빈 노드) | 차단(구 R-5 「개인 소유주 추가」 확장) |
| G-6 | 직접 주주 노드(shareholders 행 있음)의 `stakeInBeneficiary` ≠ 행 직접지분 | 기존 RC-L 유지. 상위 전용 노드(행 없음)는 `stake==0`·`name` 필수 |
| G-7 | 경로 수 > 상한(기본 200) / 노드 수 > 상한(기본 20) | 차단(지수 폭발 방지). 엔진은 상한 초과 시 throw |
| G-8 | 같은 법인주주 id의 중복 행 합계(RC-3-f) | 기존 유지(직접 주주 행 기준) |
- 수혜법인이 자기 주주 법인의 주식을 보유하는 상호출자는 이 모델에 없다(4호 나목은 선언) — 입력 불가이므로 별도 처리 없음.

### 3.8 알림·echo (UI 계획 E-1 정합 + A안 반영)

- `RcRecipientBreakdown.sec14Items?: { partnerName; salesAmount; candidates: { clause 1|2|3|4; amount; viaCorpName?; stake?; notApplied?: 사유 }[] }[]` — 사유 열거: 「요건 미확인」「이 수증자 출자관계 아님(2호 단서)」「⑱ 간접출자법인 아님」「신고시기(영 제30391호 부칙 제6조)」「지배주주등이 수혜법인 주식 직접 보유(4호 가목)」「다른 ⑱ 법인이 수혜법인 주식 보유(4호 가목)」「보유비율 미입력」.
- 결과 최상위: `sec14ScopeNotice`(존치·좁힘 — 여지 = 노드가 1개 이상이고 2·4호 미입력 ⑩미해당 특수관계 매출처 존재), `sec14UnconfirmedNotice`, `sec14GroupNotApplied`, **`sec14ScopeInterpretationNotice`**(2·4호가 하나라도 적용되면 「출자관계 적용 범위 해석례 미확보 — 확인 필요」), `sec18Classification`.
- 타입은 새 파일 `related-corp-sec14-types.ts`(타입 전용 예외)에 두고 `types.ts`(702줄)는 import만.

---

## 4. 케이스 매트릭스

공통 베이스 S0: 수혜법인 A(`small`), 종료일 2025-12-31, 총매출 10,000,000,000, `baseAfterTax`=1,600,000,000(영업이익=소득금액=2,000,000,000, 법인세 400,000,000 → 상한 1), 한계보유비율 10%, 정상거래비율 50%. 매출처 B(특수관계, 7,000,000,000)·C(비특수, 3,000,000,000). 과세요건 70%>50% 충족, 초과거래비율 20%. 모든 금액 원 정수·BigInt floor 1회.
**「probe」= 현행 엔진으로 돌려 확인(구조 동치 인코딩 — 다층 경로의 곱을 깊이-1 `owners.ratio`로 접고 ⑱1호 충족용으로 을을 보조 소유주로 추가해 분류를 맞춘 것)** / **「손계산」= Do에서 anchor로 고정.** 다층 신 로직은 구 엔진으로 직접 돌릴 수 없어 «산술 동치 probe»가 상한이다.

### 4.1 ⑭2호·4호 (A안)

| # | 입력 | 기대 | 증여의제이익(원) | 근거 |
|---|---|---|---|---|
| C-0 | S0, H(지주회사, 자회사형): A roster 갑 0·을 0·H 60·병 40. H owners 갑 50·을 20. 2·4호 입력 없음 | 과세제외 ⑭ 0 | 갑 64,000,000 · 을 6,400,000 · **합 70,400,000** | probe(회귀 기준) |
| C-1 | C-0 + B `sec14n2`{H, H→B 40%, facts ✓}. 갑·을 모두 H 경유 | 갑·을 각각 7e9×40% = 2,800,000,000(모든 출자관계) | 갑 1.152e9×(1/12)×0.2 = **19,200,000** · 을 **1,920,000** · **합 21,120,000** | probe(3호 40% 프록시 = A안 산술) |
| C-2 | C-1에서 facts 하나 false | 가산 0 | **70,400,000** + `sec14UnconfirmedNotice` | 손계산 |
| **C-3** | **사람 단위 단서**: A roster 갑 0·**을 직접 12%**·H 48·병 40. H owners **갑 50만**. B 2호(H→B 40%) | **갑**: H 경유 간접출자관계 있음 → 2호 적용(2.8e9). **을**: H 경유 관계 없음(직접 12%뿐) → **2호 불성립**(사유 「이 수증자 출자관계 아님」) | 갑 간접 24%−10%=14%: 96,000,000×0.14 = **13,440,000** · 을 직접 (12−10)%=2%: 1.6e9×0.2×0.02 = **6,400,000** · **합 19,840,000**. (2호 없을 때: 갑 44,800,000·을 6,400,000 = 51,200,000) | probe(갑에만 3호 프록시 — 갑 13,440,000·을 6,400,000 일치) |
| C-4 | A roster 갑 직접 15%·H 60·병 25. H owners 갑 20·을 5(§⑱1호 미충족: 25%<30%). B 2호(H→B 40%) | 갑은 H를 경유하는 간접출자관계가 «있다»(② 정의, ⑱ 불요 — V-12) → 2호 적용, 가산은 **직접 출자관계에도** 들어감 | 갑 직접 5%: 1.152e9×(1/12)×0.05 = **4,800,000**(2호 없으면 16,000,000) | probe(3호 40% 프록시) |
| C-5 | S0 + 갑의 B 보유비율 45%(3호) + C-1의 2호(40%) | 갑: 3호 3.15e9 > 2호 2.8e9 → 3호 / 을: 2호 2.8e9 | 갑 **13,600,000** · 을 1,920,000 · 합 15,520,000 | 갑 값 probe(3호 45%) · 을 값 C-1 |
| C-6 | 갑 직접 10%·H 50·병 40; H owners 갑 50·을 30; C-1의 2호 | A안: 직접·간접 모두 2.8e9 | base(2호 없음) 96,000,000 → **28,800,000**(갑 직접 9,600,000+간접 14,400,000·을 4,800,000) | probe |
| C-7 | C-1 + 배당공제(갑이 H로부터 10,000,000, H 배당가능이익 1,000,000,000, 수혜법인 500,000,000) | ⑮2호 이익 = 그 수증자·그 법인 경로 이익(A안 단일 basis 19,200,000) | 공제 floor(10e6×19.2e6/((1e9+5e8×0.6)×0.5)) = **295,384** → 갑 **18,904,616** · 을 1,920,000 · 합 20,824,616 | probe |
| C-8 | 4호: A roster X 70·병 30·갑 0; X owners 갑 60; X→B 50%; facts ✓ | 7e9×50% = 3,500,000,000 | base 102,400,000 → 갑 **12,800,000** | probe(3호 50% 프록시) |
| C-9 | C-8 + 갑 수혜법인 직접 1% | 4호 가목(a) 위반 → 불성립 | **103,680,000** + `sec14GroupNotApplied` | probe |
| C-10 | C-8 + 종료일 2019-07-31 | 4호 시기 게이트 불성립 | 2호 없는 C-8 base(2019 사업연도 입력으로 anchor) | 손계산(미실행) |
| C-11 | C-8 + 종료일 2019-08-31 | 신고기한 2020-02-29 → 적용 + 밴드 고지 | 12,800,000 | 손계산 |
| C-12 | 과세요건 경계: B 5,200,000,000(52%>50%), 2호 40% → 가산 2.08e9 → 가산 후 거래비율 39.4% | 요건은 가산 전 52%로 충족 | `applied=false`·**0**(「과세요건은 충족하나 … 결과 0」). 가산 없이는 7,040,000 | probe |
| C-13 | B 행에 ⑩ 호 선택 + `sec14n2` | 평가 안 함(현행 게이트) | ⑩ 금액만 반영, ⑧/⑫가 조합 차단 | 손계산 |
| C-14 | 비율 0 / via가 노드에 없음 | 가산 0 | ⑧/⑫ 차단(엔진은 불성립) | 손계산 |
| **C-15** | **2호 + 손자회사형**: 갑→H 50%·을→H 20%, H→C 100%, **C→A 60%**(A roster C 60·병 40; H는 shareholders에 없음). B = H의 다른 자회사(H→B 40%) | 갑·을 모두 H 경유(경로 갑→H→C→A) → 2호 2.8e9 | 갑 **19,200,000** · 을 **1,920,000** · 합 **21,120,000** (C-1과 같은 수 — 경로곱이 같다) | probe(깊이-1 동치: H owners·stake 60%) |

### 4.2 다층 구조 (⑱ 2·3호·경로·⑬)

| # | 입력(수혜법인 A, S0) | 기대 | 증여의제이익(원) | 근거 |
|---|---|---|---|---|
| **M-1** | 손자회사형: 갑→H 50%·을→H 20%; H→C 100%; C→A 60%; A roster C 60·병 40. ⑱: H=1호(70%≥30), C=**2호**(H 100%≥50)·3호 | 경로 갑 0.5×1×0.6=30%, 을 12%. 모두 ⑱ 사슬 | 갑 64,000,000 · 을 6,400,000 · **합 70,400,000**(= C-0, 구 엔진은 이 입력 불가) | probe(C-0과 경로곱 동일) |
| **M-2** | **⑱3호**: 갑 직접 10%, 갑→H 40%(1호), H→P 30%(P는 2호 아님: 30%<50), P→A 50%. P는 H(1호)와 A 사이 **개재법인 = 3호**. 경로 0.4×0.3×0.5 = 6% | 사슬 H,P 모두 ⑱ → 경로 산입. 한계 10%: 간접 6% 먼저 차감, 잔여 4% → 직접 10%−4% = 6% 초과 | 갑 직접 1.6e9×0.2×0.06 = **19,200,000**(구 엔진은 P를 몰라 **0**) | probe(동치: K 소유주 갑 12%+을 18%, stake 50%) · 구 엔진 0 실측 |
| **M-3** | **⑱2호**: 갑→H 40%(1호), H→C 60%(C는 갑 0+H 60%≥50% → **2호**), C→A 70%. 경로 0.4×0.6×0.7 = 16.8% | 간접 16.8%−10% = 6.8% | **21,760,000** | probe(동치: K 소유주 갑 24%+을 6%, stake 70%) |
| **M-4** | **비⑱ 경로**: 갑 직접 15%; 갑→Z 20%(Z: 1호 아님, 보유 H도 없어 2·3호 아님), Z→A 60% | 경로 12%는 recipient 모드 제외(ruling 표시에는 포함) | 직접 5% = **16,000,000** | probe |
| **M-5** | **다경로 합산·작은 것부터 차감**: 갑→H 50%(1호); H→A 20%(경로1 10%), H→C 100%, C→A 5%(경로2 2.5%; C는 3호). 갑 직접 0. 합 12.5% | 작은 경로2부터 차감 2.5% → 잔여 7.5%를 경로1에서 차감 → 간접 초과 2.5% | 1.6e9×0.2×0.025 = **8,000,000** | probe(동치: 두 노드 각 갑 50%, stake 20%·5%) |
| **M-6** | **⑬ 1/1000**: 갑 직접 12%; 갑→H 40%→C 1%→A 20%: 경로 0.08% <0.1% | 해당 출자관계 제외(`sec13ExcludedCount=1`) — 수증자 판정은 합산(⑧)이라 직접 12%>10%로 수증자 | 직접 2%: **6,400,000**(제외 안 하면 +256,000) | probe(동치: K 소유주 갑 0.4%+을 29.6%, stake 20% → `sec13ExcludedCount` 1 일치) |
| **M-7** | **순환**: C가 D를, D가 C를 보유 | ⑧/⑫ 차단, 엔진 throw | — | 손계산(차단 사유) |
| **M-8** | **정밀도**: 5단계 사슬 갑→N1→N2→N3→N4→A, 각 단계 99.99%(9999/10000). 모두 ⑱(N1 1호, N2~N4 2호·3호). 경로 = 99950009999000049999/10^20 | 분자·분모가 `MAX_SAFE_INTEGER` 초과 → BigInt 필수 | 간접 초과 = 경로−0.1; **floor(1.6e9×0.2×초과) = 287,840,031**(실수 287,840,031.9968) | **Python Fraction 손계산**(구 엔진 입력 불가). 4단계 변형: 287,872,019. 경계 근접 케이스는 Do에서 탐색해 anchor 추가 |
| M-9 | 구 2단계 입력 전수(회귀) | 구 엔진 출력과 byte 동일 | 기존 테스트 값 불변 | 차분 스냅샷 |
| M-10 | 다층 + ⑮2호: 갑이 H(직접 보유 첫 법인)로부터 배당 → 분모 = (H 배당가능이익 + 수혜법인 배당가능이익×**H의 수혜법인 주식보유비율(H→A 경로합)**) × 갑의 H 직접보유비율 | 그룹 = 갑이 직접 보유한 H 시작 경로들(M-5이면 경로1+2) | Do에서 값 확정(조문 해석 V-14) | 손계산(미실행) |

> M-2·M-3·M-5·M-6은 «구 엔진이 표현 못하던 구조»를 산술이 같은 깊이-1 입력으로 접어 probe한 값이다. 분류 로직(c2·c3·비⑱ 제외)은 구 엔진이 증명하지 못하므로 **Do에서 신 엔진 단위 테스트로 별도 고정**한다.

---

## 5. 변경 지점 (file:line — 확인한 것만)

### 5.1 엔진(Layer 2)

| 파일 | 현재 | 변경 | 착지 |
|---|---|---|---|
| `related-corp-ownership-graph.ts` | 신규 | 노드·분류(`classifySec18`)·열거기·`FracBig`·`holdingInBeneficiary`·`validateOwnershipGraph` | ≈ 300 |
| `related-corp-helpers.ts` | 394 | 경로 함수군(`computeIndirectPaths` 등 `:117-214`, `splitIndirectOverByPath` `:361`)을 새 모듈로 이동·re-export, `FracBig` 연산(`applyTwoFractions` 확장 `:67`), `computeSec15Clause2` 분모 stake를 `FracBig`로 | ≈ 400 |
| `related-corp-sec14.ts` | 신규 | `evalSec14n2/n4`·판정 사유 | ≈ 130 |
| `related-corp-sec14-types.ts` | 신규 | `RcSec14Link`·facts·echo·`sec18Classification` | ≈ 70 |
| `related-corp.ts` | 525 | `:156-164` 표시 판정 · `:266-274` ⑧ · `:293-305` additionalExclusion(2·4호 후보 추가) · `:331-343` ⑬·이익(FracBig) · `:376-396` ⑮2호(그룹·holdingInBeneficiary) · `:442-472` 알림 교체(sec18 삭제·sec14 좁힘·신설 3종) | ≈ 620 |
| `related-corp-era.ts` | 84 | 4호 게이트 `resolveRcSec14n4Era`(`utc-date`의 `addMonths`/`endOfMonth`/`parseISO`, `new Date(x)` 금지) | ≈ 125 |
| `gift-deemed-input-phase3.ts` | 693 | `RcIntermediaryCorpItem`(`:495`)에 `corpOwners?`·`name?`, `RcSalesPartner`(`:525`)에 `sec14n2?`·`sec14n4?` — 타입 정의는 새 types 파일, 여기는 필드 4줄+import | ≈ 705 |
| `types.ts` | 702 | `:188~` echo·알림 import만(+≈15) | ≈ 717 |
| `legal-codes/inheritance-gift.ts` · manifest `additions-inheritance-decree-gift-deemed.ts:196` | — | 상수 3 + 키워드 6 | +12 |

### 5.2 14지점 중 엔진 담당 ①②③④⑧⑨⑫⑭

| 지점 | 파일(확인) | 이번 작업 |
|---|---|---|
| ① 폼 상태 | `components/calc/deemed-gift/deemed-form-rows.ts` `RcIntermediaryRow` `:189`·`RcSalesRow` `:219-236` | 노드 행에 `corpOwners`(상위 법인 보유자 행)·`name`, 매출처 행에 `sec14n2/n4` — optional |
| ② initial | `makeRcIntermediaryRow` `:243`·`makeRcSalesRow` `:247`, `deemed-form-phase3.ts:171`·`:398` | optional이라 팩토리 변경 불요(UI가 신규 행 생성 시 기본값) |
| ③ normalize | **해당 없음**(grep `rcShareholders`/`rcIntermediaryCorps` → `lib/stores`·`lib/storage` 0건) | 구 이력 호환 = optional |
| ④ API 변환 | `lib/calc/gift-deemed-api-phase3.ts` `intermediaryCorps` `:391-402`, `salesPartners` `:403-433`, `parseRatio` `:368` | `corpOwners`·`name`·`sec14n2/n4` 변환 — ⑤ 렌더 게이트와 **같은 술어**(`isRelated && rowTypes.length===0`) |
| ⑧ validate | `lib/calc/gift-deemed-validate-phase3.ts` R-5 `:371-434`·R-6 `:436-490` | R-5를 `validateOwnershipGraph` 호출로 확장(G-1~G-8, 구 RC-H·RC-L·RC-3-f 유지), R-6에 2·4호(비율>0·≤100%·via 존재·자기참조·facts 형식) — facts OFF는 차단 안 함 |
| ⑨⑩⑪ | 해당 없음(감면 enum·취득일 fallback 없음) | — |
| ⑫ Zod | `lib/validators/gift-deemed-input-phase3.ts` `intermediaryCorps` `:299-314`, `salesPartners` `:315-352` (§45의5용은 별도 `specificCorpIntermediarySchema` `:250` — 이번 변경 대상 아님) | `corpOwners`·`name`·`sec14n2/n4` 스키마(`ratioSchema` 재사용). **z.object는 미정의 키를 strip → 빠지면 엔진 미도달** |
| ⑫ refine | `lib/validators/gift-deemed-input.ts`(718줄, ⑩ refine `:615-650`·RC-3-f `:668`)·`gift-deemed-input-required-refines.ts`(429줄, `case "related_corp"` `:126`) | `validateOwnershipGraph`를 import해 호출(단일 소스). **718줄+추가 → 750 위험** → 신규 `gift-deemed-input-rc-refines.ts`로 분리 |
| ⑬ | `components/calc/deemed-gift/DeemedGiftCalculator.tsx:80` `JSON.stringify(input)` | 화이트리스트 없음 — 변경 불요(확인) |
| ⑭ Route | `app/api/calc/gift-deemed/route.ts:63-66` | Date 변환 없음, 변경 불요(Zod 통과가 전제) |
| ⑤⑥⑦ | `related-corp-form.tsx`(675)·`RelatedCorpResultSection.tsx`(303) | UI 시니어 — **다층 노드 편집기(상위 법인 보유자 추가)·결과 echo**(UI 계획서 개정 필요) |

### 5.3 테스트 영향(grep 확인)
`sec18ScopeNotice` 단언은 `related-corp-sec13-min-ratio.test.ts:142-145,152,159`뿐, `sec14ScopeNotice`는 `related-corp-exclusion-sales.test.ts:302-305,317,328`. `RelatedCorpResultSection.tsx:64-71`이 `sec18ScopeNotice`를 렌더(옛 저장 결과 때문에 렌더 유지).

---

## 6. 테스트·anchor 계획

**Pre-Do anchor**
- **PA-1 (이 개정 작성 중 실행·일치)** 현행 엔진 probe 값(§4 probe 표기분)을 anchor 파일 `related-corp-sec14-2-4.anchor.test.ts`로 승격 — 70,400,000 / 21,120,000 / 19,840,000 / 4,800,000 / 28,800,000 / 18,904,616 / 12,800,000 / 19,200,000(M-2 동치) / 21,760,000 / 8,000,000 / 6,400,000.
- **PA-2 (빨간 anchor 선작성)** 신 로직으로만 나오는 값: **M-2 구 엔진 0 → 신 엔진 19,200,000**, **M-8 287,840,031**(5단계 BigInt), **C-3 사람 단위 단서(을 2호 불성립, 합 19,840,000)**. 구현 전 빨강 → 구현 후 초록.
- **PA-3 (회귀 차분)** Do 1단계에서 구 엔진 JSON 스냅샷 고정(§3.1 ③) — 신 엔진 도입 전에 만든다.

**파일**: `related-corp-ownership-graph.test.ts`(분류 c1/c2/c3 경계 30%·50%·정확히 일치, 경로 열거, 모드별 필터, 1/1000 경계, 순환·고아·합계>100%·경로상한), `related-corp-sec14-2-4.test.ts`(C-0~C-15), `related-corp-sec14-era.test.ts`(4호 경계 2019-07-31/08-01/08-31, 2호 무게이트), `related-corp-multilayer-precision.test.ts`(M-8 + 경계 탐색), `__tests__/calc/gift-deemed-rc-sec14-pipeline.test.ts`(④→⑫→엔진, 격자: 특수관계 on/off × ⑩ 유무 × 호 선택 × 그래프 이상 × 구 이력 형태).
**뮤테이션 probe(Do)**: ① c3 판정 제거(→ M-2) ② 경로 필터를 «하나라도 ⑱»로 완화(→ M-4) ③ 합산을 분모 곱으로 되돌림(정밀도) ④ `Number` 내림 복원(→ M-8) ⑤ 단서의 H 경유 검사 제거(→ C-3) ⑥ 과세요건에 `totalExclusion` 사용(→ C-12) ⑦ 4호 시기 게이트 제거(→ C-10).
**검증 명령**: `npx vitest run __tests__/tax-engine/gift-deemed/ __tests__/calc/` · `npx tsc --noEmit` · `npm run verify:legal`.

---

## 7. 800줄 정책

| 파일 | 현재 | 착지 예상 | 비고 |
|---|---|---|---|
| `related-corp.ts` | 525 | ≈ 620 | ≤700. 다층 경로 계산은 전부 새 모듈로 위임 |
| `related-corp-ownership-graph.ts` | 신규 | ≈ 300 | 새 헬퍼 파일(요청된 착지안) |
| `related-corp-helpers.ts` | 394 | ≈ 400 | 경로 함수 이동·re-export |
| `gift-deemed-input-phase3.ts` | 693 | ≈ 705 | 타입 새 파일 |
| `types.ts` | 702 | ≈ 717 | |
| `gift-deemed-input.ts` | 718 | ≥ 750 위험 → refine 신규 파일로 분리 | 기회주의적 분리 |
| `gift-deemed-validate-phase3.ts` | 554 | ≈ 640 | 그래프 검증은 엔진 공용 함수 호출로 +≈60 |
| `gift-deemed-api-phase3.ts` | 521 | ≈ 580 | |
| `related-corp-form.tsx` | 675 | UI 계획이 추출 | 다층 편집기는 신규 컴포넌트 |

---

## 8. Q-n — 사용자에게 다시 묻는 것 (2건만)

| # | 질문 | 선택지 | 권장 |
|---|---|---|---|
| **Q-1** | 특수관계법인 B에 대한 지주회사·간접출자법인 보유비율(2호·4호 곱셈 비율)을 **계속 직접 입력**할지, B를 그래프 노드로 입력받아 **경로로 도출**할지 | (a) 입력 유지(직·간접 합산 비율 1칸) (b) B 노드·B 보유자 경로 입력 → 도출 (c) 둘 다(노드 입력 시 도출, 아니면 직접 입력) | (a). 도출하려면 B의 보유자 명부가 필요해 입력이 늘고(수혜법인으로 안 이어지는 노드 예외 규칙 필요), 3호도 같은 구조라 별도 모델이 필요하다. 필요하면 후속으로 (c) |
| **Q-2** | §45의5(특정법인) 화면에도 다층 입력을 열지 | (a) 이번엔 §45의3만 — §45의5 엔진은 같은 열거기를 쓰므로 `corpOwners`가 오면 자동 계산되나 UI·⑧·⑫는 미노출 (b) 같이 확장 | (a). §45의5는 `intermediaryCorps`를 다른 폼(주식수 기반)에서 받아 UI 영향이 별도다. 엔진 공용 변경이 §45의5 결과를 바꾸지 않음은 `specific-corp-indirect-holding.test.ts`로 보호 |

> 1판의 Q-2~Q-9 중 결정·채택된 것(범위·게이트·선언 OFF·입력 모델·가목 자동·Q-8 별건 등)은 Q에서 제거했다. «경로 필터=모든 법인 ⑱»·«2호 단서에 ⑱ 불요»는 세액이 낮은 읽기를 택한 **기본값**이라 Q로 올리지 않고 V-11·V-12에 등록했다(뒤집으려면 알려 주세요).

---

## 9. V-n — 미검증(추정 금지)

- **V-1** 「출자관계별」 적용 범위: 해석례·집행기준·책자 미확보. A안은 사용자 결정(낮은 세액·근거 없는 불리 회피). 결과에 확인 필요 고지.
- **V-2** 2·4호 「주식보유비율」 직·간접(법 §45의3① 정의어 적용 여부) 해석례 없음. 가목 «보유» 직·간접(V-3)도 없음.
- **V-4(잔여)** 신고기한 산식은 법인세법 §60① 현행·법 §68① 단서 본문까지 확인. 2019~2020 시행 법인세법 문언, 성실신고·감사연장 시 경계, 기한후·수정신고의 「신고하는 분」은 미확인.
- **V-5** ⑭·⑱ 개정 표기 기준으로만 확인한 시행본: 2018.2.13.·2021.2.17.·2021.12.28.·2022.2.15.(⑭), ⑱ 1~3호의 과거 시행본(⑱은 현행 + 2017.2.7.·2019.2.12.·2020.2.11.·2023.1.12. 시행본 본문에서 항 번호(§14/§16/§18)만 다르고 1~3호 문언이 동일함을 확인 — 나머지 시행본은 개정 표기만).
- **V-6** 합산 1회 floor는 단일 basis(A안)라 경로 floor 분리 문제는 폐기됨(1판 V-6 소멸). 다층에서 BigInt/Number 경로 차이는 차분 스냅샷으로 검증 — **미실행**.
- **V-8** ⑩과 ⑭ 결합 단위(재산세제과-228 등 vs 행 단위 배제): 별건(Q-8 채택).
- **V-9** `e2e/gift-deemed-related-corp.spec.ts:95-96`은 UI 계획서 인용으로만 확인.
- **V-10** 새 verbatim 키워드 6건 `npm run verify:legal` 미실행.
- **V-11** ⑱ 경로 필터 «경로상 모든 법인 ⑱» vs «하나라도 ⑱» — 조문이 「통하여」만 쓴다. 3호 취지로 전자를 택했다(낮은 세액). 해석례 없음.
- **V-12** 2호 단서 「간접출자관계」가 ⑱ 간접출자법인을 요구하는지: ②의 용어 정의에는 ⑱가 없어 요구하지 않는 것으로 읽었다(C-4에서 세액 차 11,200,000원). 해석례 없음.
- **V-13** 순환 입력 throw에 쓸 `tax-errors.ts` 코드 — 기존 코드 중 적합한 것 확인 필요.
- **V-14** ⑮2호의 다층 해석: 「간접출자법인」=수증자가 **직접 보유한 법인**, 분모의 「간접출자법인의 수혜법인에 대한 주식보유비율」=그 법인의 직·간접 경로합, 「해당 출자관계」=그 법인을 시작으로 하는 경로 묶음 — 조문이 단일 단계를 전제로 쓰였고 다층 해석례는 없다(추정). 깊이-1 결과는 현행과 동일.
- **V-15** 경로·노드 상한(200/20)은 설계 기본값 — 실무 구조 규모는 실측하지 않았다.
- **V-16** ⑱1·2호 «출자»를 직접 출자로 읽은 것(간접 포함 가능성) — 1호는 구 판정과 같은 읽기라 회귀 안전하나 2호·다층에서는 해석례 없음.

---

## 10. 작업량(추정 — 줄 수·파일 수 기반, 실측 아님)과 Do 순서

| 영역 | 규모 | 추정(엔지니어 1인) |
|---|---|---|
| 엔진: 그래프 모듈·헬퍼 이동·`FracBig`·`related-corp.ts`·sec14·era·타입 | 신규 ≈ 500줄 + 수정 ≈ 250줄(8파일) | 3~4일 |
| 검증·API: `validateOwnershipGraph`·⑧·⑫(+신규 refine 파일)·④ | ≈ 220줄 | 1~2일 |
| 테스트: anchor·그래프 단위(≈35)·sec14(≈20)·정밀도·차분 스냅샷·파이프라인 | ≈ 1,000줄 | 2~3일 |
| UI(별도 계획): 다층 노드 편집기·2·4호 블록·결과 echo·`sec18ScopeNotice` 소거 | 신규 컴포넌트 2~3개 | 3~5일 |
| 합계 | | **≈ 9~14일** (UI 개정 계획·Check 단계 별도) |

**Do 순서(시퀀셜)**: ① 차분 스냅샷 고정(PA-3) + 상수·매니페스트 → ② 그래프 모듈 + 헬퍼 이동(구 입력 byte 동일 확인) → ③ `FracBig` 정밀도 + M-8 → ④ ⑱ 분류 + ⑧·⑬·⑭1호·⑮2호 다층 연결(M-1~M-6) → ⑤ sec14 판정(C-0~C-15) + 시기 게이트·알림 → ⑥ ⑫/⑧/④ 그래프 검증(3중 패턴 동일 술어) → ⑦ UI → Check(`ui-engine-sync-checker`·`bkit:gap-detector`).

자가 점검: useEffect→store 미러링 없음 · 자동 안분 fallback 없음(비율 미입력=차단, 선언 OFF=불성립) · ⑧ 동기화(④·⑫·⑧가 `validateOwnershipGraph`와 같은 술어를 공유) 반영.

---

## 11. UI 합의(E-3~E-7) — 엔진 계약 확정 (Do 단계, 2026-12-11)

UI 계획서 2판(`...ui-plan.md` §5.1·§6·§10)의 요청 E-3~E-7을 아래처럼 확정한다. **이 절이 §3.7·§3.8의 초안을 덮는다.**

**E-3 `validateOwnershipGraph` 구조화 반환** — `related-corp-ownership-graph.ts`
```ts
type RcGraphErrorCode = "G-1" | "G-2" | "G-3" | "G-4" | "G-5" | "G-6" | "G-7";
interface RcGraphError {
  code: RcGraphErrorCode;
  nodeIndexes: number[];                       // intermediaryCorps 배열 인덱스(= ⑧ 폼 행 인덱스)
  detail?: { ownerIndex?: number; sumPct?: number; individualPct?: number; corpPct?: number; count?: number; limit?: number };
}
validateOwnershipGraph(nodes, shareholders: {id; isCorporate}[]): RcGraphError | null   // 첫 오류만, 코드 순서 G-5→G-6→G-2→G-3→G-1→G-4→G-7
formatGraphError(err, labelOf: (nodeIndex: number) => string): string               // related-corp-graph-errors.ts — ⑧·⑫ 공용 문구
```
G-6은 «수혜법인 직접 주주 행이 없는 노드(상위 전용)는 `stakeInBeneficiary.numer==0`·`name` 필수»만 맡는다(직접 주주 노드의 지분 일치 RC-L과 같은 법인 중복 행 합계 RC-3-f/G-8은 기존 ⑧·⑫ 코드 그대로).

**E-4 `sec18Classification`** — `DeemedGiftResult.sec18Classification?: { corpName: string; clause: 1 | 2 | 3 | null; clauses: (1|2|3)[]; basisPct?: string; reason: string; counted: boolean }[]` (표시명만 — 직접 주주 노드는 shareholders 행 이름, 상위 전용은 `name`, 비면 「(이름 없음)」). `clause` = 해당하는 가장 낮은 호, `clauses` = 해당하는 호 전부, `counted` = ⑱ 간접출자법인(경로상 산입 가능) 여부.

**E-5 `sec14GroupNotApplied`** — 문자열이 아니라 구조: `{ partnerName: string; clause: 2 | 4; viaCorpName?: string; recipientName?: string; reason: Sec14NotAppliedReason; text: string }[]`. `Sec14NotAppliedReason` = `"unconfirmed" | "recipient_not_through_via" | "via_not_sec18" | "era_before_filing" | "ruling_holds_beneficiary" | "other_sec18_holds_beneficiary" | "stake_missing"`. `text`는 UI 계획 §6.3의 한 줄 안내 문구 그대로(표시명만).

**E-6 `RcSec14Link`** — `{ viaCorpShareholderId: string; stakeInPartner: {numer; denom}; facts }`. 2호 facts: `holdingCompany`·`beneficiaryIsSubOrGrandchild`·`partnerIsOtherSubOrGrandchild`(boolean). 4호 facts: `childCorpRelation`·`noRulingHolding`·`noCrossHolding`·`noInterveningHolding`(boolean). 필드명 `sec14n2`/`sec14n4`. UI 폼 `facts` 키는 이 이름과 1:1.

**E-7** `sec14Items`·`sec18Classification`·`sec14GroupNotApplied`·알림 문자열에는 표시명만 쓴다(내부 id 금지).

**④ 변환이 기대하는 폼 필드(UI 계획 §3.1·§4 ④)**: `RcIntermediaryRow.upperOnly?`·`name?`·`corpOwners?: {upperRowId, ratioPctStr}[]`(참조 키 = 폼 `row.id`, ④가 대상 행의 `corpShareholderId`로 번역), 상위 전용 행은 `corpShareholderId = row.id`·`stakeInBeneficiaryPctStr = ""`(④가 `{0,1}` 전송). `RcSalesRow.sec14n2?`·`sec14n4?: { viaRowId; stakePctStr; facts }`. 렌더 게이트 술어(3중 패턴)는 `lib/calc/gift-deemed-rc-graph-gate.ts`의 `isRcGraphVisible(form)`(= `form.rcShareholders.some(isCorporate)`)과 `isRcSec14Visible(row)`(= `row.isRelated && 호 없음`) — UI의 `related-corp-node-ops.ts`는 이를 re-export해 쓴다.

---

## 12. 구현 기록(Do 단계, 엔진 담당 ①②③④⑧⑨⑫⑭) — 계획서와의 차이

- **`Sec14NotAppliedReason`에 `"via_missing"` 추가**(E-5 열거에 없던 값): 선택한 via가 노드 목록에 없을 때(⑧/⑫가 막지만 엔진은 불성립으로 방어).
- **facts 키는 optional boolean**(`holdingCompany?: boolean` …): 「모름」=불성립이라 키 누락도 미확인으로 본다. Zod도 optional.
- **`RcGraphError` 코드**는 G-1~G-7(G-8 중복 행 합계는 기존 RC-3-f가 그대로 맡는다).
- **게이트 술어**는 `lib/calc/gift-deemed-rc-graph-gate.ts`(`isRcGraphVisible`·`isRcSec14Visible`·`buildRcIntermediaryCorps`·`rcNodeLabel`·`rcParseRatio`) — ④·⑧이 같은 함수를 쓴다. UI `related-corp-node-ops.ts`는 re-export해 렌더 게이트로 쓴다. ⑭2호·4호는 **섹션 3이 열려 있을 때만**(`isRcGraphVisible`) 전송·검증한다(노드가 없으면 via를 고를 수 없으므로).
- **구 헬퍼 API 보존**: `computeIndirectPaths`·`computeIndirectRatio(Big)`·`sumIndirectPaths`·`splitIndirectOverByPath`·`partitionSec13Paths`·`fracMin`·`fracMaxZeroSub`·`reduceFracBig`·`isIntermediarySec18`은 시그니처·반환 타입 불변(기존 테스트가 직접 호출). 엔진 본체만 BigInt 변형(`splitOversBig`·`fracMinBig`·`fracMaxZeroSubBig`·`applyTwoFractionsBig`·`sumFracsBig`)을 쓴다.
- **`sec18ScopeNotice` 소거**: 필드는 deprecated로 남기고(옛 저장 결과) 새 결과에는 만들지 않는다. 대체 = `sec18Classification`. 의도 갱신 테스트 = `related-corp-sec13-min-ratio.test.ts`의 S18-0~2(문구 → 분류 echo).
- **차분 스냅샷**: `__tests__/tax-engine/gift-deemed/_fixtures/related-corp-legacy-grid.snapshot.json`(1,500건, 구 엔진 master `85590b0c9`에서 생성) — 신 엔진 출력과 byte 동일. 투영에서 제외한 필드는 이번에 의도적으로 바뀌는 알림·echo 7종뿐(`related-corp-legacy-grid.ts` `EXCLUDED_KEYS`).

### 12-2. Act 단계에서 기록하는 미기록 차이 (점검 반영)
- **엔진 방어 상한 `ENGINE_PATH_CAP`=10,000**(`related-corp-ownership-graph.ts`): ⑧/⑫의 경로 상한 200(`RC_GRAPH_MAX_PATHS`)과 **별개**다. ⑧/⑫를 거치지 않은 입력이 지수 폭발을 일으키지 않게 하는 안전 상한이며 초과 시 `TaxCalculationError(INVALID_INPUT, code G-7)`를 던진다. **엔진에는 노드 수 상한이 없다**(노드 20개 상한은 ⑧/⑫ 입력 검증만 — 구 입력의 무제한 동작을 보존).
- **`related-corp-sec14-notices.ts` 분리**: ⑱ 분류 echo(`buildSec18Classification`)·⑭ 고지 4종(`buildSec14Notices`)·수증자 루프 수집기를 `related-corp.ts`(≤700줄) 밖으로 뺐다(계획서 §5.1에는 없던 파일). `isSec18Partner`(⑭1호 매출처 판정)는 `related-corp-sec14.ts`에 있다.
- **비율 «>0» 판정 = 변환의 반올림 결과**: ⑧의 새 비율 칸(⑭2·4호 보유비율·상위 법인 보유자·개인 보유자·수혜법인 직접지분) 입력 검사는 `rcParseRatio(...).numer <= 0`이다 — `0.004%`는 `Math.round(0.4)=0`으로 numer 0이 돼 ⑫가 거부하는데 ⑧만 `parseDecimal<=0`으로 통과하던 틈을 막았다(ML-12e).
- **M-2 «구 엔진 0»**: 차분 스냅샷은 구 입력(corpOwners 없음)의 불변만 증명하므로 신 기능의 효과를 증명하지 못한다. 구 엔진 0은 probe 실측(계획서 §4)이고, anchor 파일에는 «연결 정보가 없는 구 입력 형태는 0»이라는 구조 단언(M-2 대조)을 넣어 설명으로 남겼다 — 별도 구 엔진 스냅샷은 만들지 않는다.
- **M-10 확정값**: 갑 H 배당 10,000,000 · 이익 8,000,000 · H 주식보유비율 25%(직접 20% + 100%×5%) → 공제 142,222 · 갑 7,857,778(V-14 해석은 확인 필요 — 현재 구현 값을 고정).
