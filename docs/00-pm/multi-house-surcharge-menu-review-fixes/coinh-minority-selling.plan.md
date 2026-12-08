# 계획서 — 양도 주택이 공동상속주택 소수지분이면 §104⑦ 중과 비적용 (사용자 결정 「가」)

- 작성: 2026-12-08 · 상태: **Plan — 검토·정정 완료**(Do 전, §12) · 워크트리 `/Users/malugeum/workspace/Property-related-Taxes-coinh` (HEAD `af05ed554`)
- 원천: 엔진 시니어 계획 + UI 시니어 계획을 한 문서로 합쳤다. 두 계획이 충돌한 곳은 코드를 직접 다시 열어 하나로 정했고, 그 기록은 §3.1에 있다.
- 조사 방식: 읽기와 throwaway probe만 했다. 저장소 파일은 이 계획서 말고는 수정하지 않았다.
  - probe 위치(커밋 안 함): `/private/tmp/claude-501/-Users-malugeum-workspace-Property-related-Taxes/4e0e2ad2-b064-4f52-9b5b-2c865693c5c7/scratchpad/coinh/` (`probe1.ts` · `tax.probe.test.ts` · `diff.probe.test.ts` · `vitest.probe.config.mjs`)
  - 검토 단계 probe(같은 폴더, 커밋 안 함): `ecase.probe.test.ts`(엔진 E-case·표 ⑤ 행 판정) · `route2.probe.test.ts`·`route3.probe.test.ts`(계산기 route 전체 응답 diff) · `oh.probe.test.ts`(1주택 판정 route diff) · `patch/`(Step 4.6을 넣은 오케스트레이터 사본 `mhs-patched.ts` + 원본 모듈 해석을 사본으로 돌리는 vitest 설정 `vitest.patched.config.mjs` — 저장소 파일은 그대로 두고 「변경 뒤」를 실측한다)
- 선행 조사 기록: `docs/00-pm/multi-house-surcharge-menu-review-fixes/notes/p06-v3-ruling-search.md` §3·§5

---

## §1 목적·근거

### 1.1 목적

양도 주택이 공동상속주택의 소수지분(상속받은 지분, 영 §167의3②2호상 소유자로 보지 않는 상속인)이면, 다른 주택 구성과 관계없이 다주택 중과세율(법 §104⑦)을 적용하지 않도록 고친다.

### 1.2 근거 (배경 인용 그대로 — KoreanLaw MCP로 원문 대조 완료, 2026-12-08)

- 기획재정부 재산세제과-1188(2022.09.22.): 「영 §167의3②2호에 따라 공동상속주택을 소유한 것으로 보지 않는 사람이 상속지분을 양도하면 법 §104⑦에 따른 세율을 적용하지 않는다」(3주택 체계)
- 재산세제과-1035(2023.09.04.): 2주택 체계 제1안(중과 배제) 타당
- 사전-2021-법규재산-1175(2023.02.20.): 2·3주택 모두 배제
- 조심2020서0806(2020.06.01.): 경정청구 거부 취소
- 사전-2020-법규재산-0566(2022.09.28.): 상속 소수지분 2/9는 배제, 상속개시일 뒤 매입한 3/9는 중과
- 조심2008부0852(2008.07.21.): 지분이 같을 때 §155③ 순서상 소유자로 간주되는 상속인은 주택 수에 산입하고 중과
- 주택+권리 체계 준용: 영 §167의4④·§167의11③이 §167의3②를 준용한다. 재산세제과-1407(2022.11.09.)

### 1.3 조문 원문 확인 상태

| 조문 | 상태 |
|---|---|
| 영 §167의3②2호 | KoreanLaw MCP로 직접 읽음(2026-12-08 두 차례 — 엔진 시니어·검토, 공포 2026.12.1. · 시행 2026.12.3.): 「공동상속주택 : 상속지분이 가장 큰 상속인의 소유로 하여 주택수를 계산하되, 상속지분이 가장 큰 자가 2인 이상인 경우에는 제155조제3항 각호의 순서에 의한 자가 당해 공동상속주택을 소유한 것으로 본다.」(② 본문: 「제1항을 적용할 때 주택수의 계산은 다음 각 호의 방법에 따른다.」) |
| 영 §167의10② | 직접 읽음(같은 판): 「제1항을 적용할 때 제167조의3제2항부터 제8항까지 및 제10항을 준용한다.」 |
| 영 §167의4④ | 직접 읽음(같은 판): 「제2항 및 제3항을 적용할 때 제167조의3제2항부터 제8항까지 및 제10항을 준용한다.」 상수와 manifest 키워드가 이미 있다(`transfer-house.ts:99` `HOUSE_RIGHT_3PLUS_167_3_REFERENCE`, `additions-transfer-decree-surcharge.ts:191`) |
| 영 §167의11③ | 직접 읽음(검토 2026-12-08, 같은 판): 「제1항 및 제2항을 적용할 때 제167조의3제2항부터 제8항까지 및 제10항을 준용한다.」 — p06-v3 노트 §1(:12) 기록과 같다. 종전 V-1 해소 |

- 체계 대응(법 §104⑦ 각 호 ↔ 시행령): 1호 2주택 = §167의10 · 2호 주택·권리 각 1 = §167의11 · 3호 3주택 이상 = §167의3 · 4호 주택+권리 합 3 이상 = §167의4(각 조 제목·① 본문 실독).

---

## §2 현재 동작 실측

### 2.1 엔진 구조 (코드 확인)

- 소수지분 주택을 **주택 수에서만** 뺀다. 판정은 `lib/tax-engine/multi-house-surcharge-count.ts:535`(`isHeirInheritedHouse(house) && house.isCoInherited && house.isLargestCoInheritedShareholder !== true` → `co_inherited_minor_share`)다. 양도 주택(selling) 행이어도 같은 규칙이 적용된다.
- **양도 주택 자체를 중과에서 빼는 단계는 없다.** 그래서 A(양도·소수지분)+B는 유효 1채라서 우연히 중과가 나오지 않는다. 반면 A+B+C는 B·C 2채로 세어 중과한다.
- 미제공 규약: `isLargestCoInheritedShareholder` 값이 없으면 소수지분으로 본다(`count.ts:520-525` 주석).

### 2.2 엔진 직접 호출 (probe1 — 취득 2014 상속, 양도 2026-08-01, 유예 없음)

| 시료 | 유효 수 | surchargeType | applicable |
|---|---|---|---|
| A+B | 1 | none | false |
| A+B+C | 2 | multi_house_2 | true |
| A+B+C+D | 3 | multi_house_3plus | true |
| A+B+분양권1 (1+1) | 2 | multi_house_2 | true |
| A+B+분양권2 (합 3) | 3 | multi_house_3plus | true |
| A+분양권2 | 2 | multi_house_2 | true |
| V3d (1+1 · B 부득이 기준시가 미입력) | 2 | multi_house_2 | true (경고 2건) |

- 대조군은 변경 뒤에도 그대로다.
  - 최대지분(`isLargestCoInheritedShareholder: true`): 3주택 이상 중과
  - `isCoInherited: false`: 3주택 이상 중과
  - 수유자(`nonHeirBequest`): 3주택 이상 중과 + 경고 1건
- 상속 5년 이내 소수지분 A+B+C는 이미 `inherited_house_5years` 사유로 배제된다(유효 2, type none).

### 2.3 의뢰문 시료 (2010 상속 · isCoInherited true · isLargest false · 양도 2026-08-01 · 유예 없음)

- A+일반 B(2주택): 중과 아님(유효 1)
- A+B+분양권1(1+1): `surchargeType` multi_house_2
- A+B+C(3주택): `surchargeType` multi_house_2(유효 2)
- V3d: 중과
- **주의**: 취득일이 2009.3.16.~2012.12.31.이므로 `statutoryRateExcluded`(`multi-house-surcharge.ts:599`, 소득세법 부칙(2008.12.26.) 제14조①)가 **세율만** 배제한다. 그래서 `surchargeApplicable`은 false다. 하지만 `surchargeType`이 multi_house_2로 남아 **장기보유특별공제가 배제된다**. 이 시료에서는 이번 변경의 효과가 장기보유특별공제 복원이다(§8).

### 2.4 화면 경로

| 경로 | 현재 |
|---|---|
| 양도 주택 행 ④ | `lib/calc/transfer-tax-api-houses.ts:180-218`(`sellingHouse` 객체)에 `isCoInherited`가 **없다** |
| 명부 다른 주택 행 ④ | `:419-421`에서 싣는다 |
| 분양권 | presale-rights-payload가 싣는다 |
| 맞바꾸기 | `lib/calc/swap-selling-house.ts:120-121`에서 `CO_INHERITED` 고지 문자열로 처리한다. 행에서 양도 주택으로 옮길 때 값을 비우고 고지한다 |
| 주 자산 폼 | 공동상속 칸이 없다 |
| ⑫ Zod `houseSchema` | `lib/api/transfer-tax-schema-sub.ts:253-254`(분양권 :404-405)가 이미 받는다 |
| ⑭ route | `lib/api/transfer-route-multi-house.ts:93-94`가 이미 pass-through 한다 |

⇒ 엔진 변경은 지금 **API 직접 호출과 판정 메뉴 body 패치에서만** 닿는다. 화면에서 닿게 하려면 UI 배선(§5)이 필요하다.

### 2.5 같은 selling 행 사실을 읽는 다른 경로 (검토 단계 재실측 — `route2`·`route3`·`oh` probe)

- 종전 diff.probe는 시료가 2건(A+B뿐)이고 `warnings`·`echo` 경로를 걸러 냈다. 검토에서 거르지 않고 다시 쟀다.
- 방법: 화면 폼 → `callTransferTaxAPI` 본문 → selling 행에 `isInherited`만(현재 화면과 같음) / `isCoInherited: true`·`isLargestCoInheritedShareholder: false`까지 붙여 `POST /api/calc/transfer`(fallback 세율표) → 응답 전체 재귀 diff. `steps`는 단계 라벨 단위로 따로 봤다.
- 시료 9건(양도 2026-09-18 · 강남 · 20억/3억 · 2015 상속, 다른 주택 2018 강남 3억): A+B · A+B+C · A+B+C+D · 2010 취득 A+B+C · 2010 취득 A+B · 2024-06-01 양도 A+B+C · A+B(B 2025 취득 — 일시적 2주택 후보) · A+B(B도 소수지분 상속) · A+B+C 최대지분(대조).
- **현재 엔진**에서 달라지는 키(9건 합집합): `longTermHoldingDeduction`·`longTermHoldingRate`·`taxBase`·`appliedRate`·`calculatedTax`·`surchargeType`·`surchargeRate`·`rateClause`·`determinedTax`·`localIncomeTax`·`totalTax`·`lthdExclusionReason`·`rateSurchargeStatutoryExcluded`·`surchargeSuspensionClause`·`surchargeEcho.*`·`multiHouseSurchargeEvaluation`·`multiHouseSurchargeDetail`. steps는 장기보유특별공제·양도소득금액·과세표준·산출세액·결정세액·지방소득세·총 납부세액 7단계의 금액·산식뿐이다.
- **달라지지 않는 것**: `isExempt`(9건 모두 false로 같음)·§89②·비과세 주택 수·상속주택 제외·표1/표2 관련 키와 step. 「A+B(B 2025 취득)」에서도 비과세 쪽 diff는 0건이다.
- 1주택 판정 route(`POST /api/calc/one-house-exemption`, `oh` probe): 판정 메뉴 본문의 selling 행에 같은 두 키를 덧붙여도 A+B · A+B(B 2025) · A+B+C 3건 모두 **응답 전체 diff 0건**(isExempt false 동일). 화면 본문은 애초에 싣지 않는다(`one-house-exemption-api.ts:119-128` `se = undefined`).
- 코드 근거(엔진에서 `isCoInherited`를 읽는 곳 전수 grep — `lib/tax-engine`·`lib/api`·`app/api`):
  - `multi-house-surcharge-count.ts:528·535` — 중과 주택 수. **selling 행도 읽는다**(이번 변경의 대상 경로).
  - `transfer-inheritance-exclusion.ts:243` — `h.id !== sellingHouseId`로 selling 행을 뺀다(`isSecondClausePoolHouse`는 이 뒤 목록에만 쓰인다).
  - `transfer-tax-89-2-inherited-right.ts:128·150·182` — `h.id !== sellingId`. `:231`은 권리 행.
  - `one-house/contested-issues.ts:302`(`otherInheritedRows`) · `one-house/house-count.ts:244`(제외된 다른 행) · `one-house/unmet-inherited.ts:42`(`others`) — 다른 행만.
  - 클라이언트: `lib/calc/temp-two-house-candidate-exclusion.ts:65·207`이 같은 빌더 payload를 `resolveInheritedHouseExclusionFromInput`(selling 제외)·`resolvePopulationDecline71_2`(`isCoInherited`를 읽지 않음)에 넘긴다 → 영향 없음. 그 밖의 클라이언트 독자는 명부 행·분양권 편집기뿐이다(`grep -rln isCoInherited lib/calc lib/stores components app` 8파일).
- ⚠️ **화면 배선만으로도 결과가 바뀐다.** 현재 엔진에서도 count가 selling 행을 읽으므로, 화면이 selling 행에 공동상속을 싣기 시작하면(커밋 3) Step 4.6과 별개로 A+B가 1,141,178,500 → 582,598,500(−558,580,000), 2010 취득 A+B가 767,728,500 → 515,278,500(−252,450,000)으로 바뀐다(§8 「화면 현재」 열).

---

## §3 설계 결정 (D-n)

| ID | 결정 | 이유 |
|---|---|---|
| D-1 | 새 단계 **Step 4.6 「양도 주택 자체가 공동상속 소수지분」**을 `computeMultiHouseSurcharge`(`lib/tax-engine/multi-house-surcharge.ts`)의 Step 4.5(:374-399) 뒤, Step 5(:401) 앞에 둔다 | Step 3(유효 ≤1, :329)·Step 4(비조정, :356)는 지금도 reasons `[]`로 같은 결론이다. Step 3·4를 그대로 두어야 기존 narrative 단계(`one_house_or_less`·`not_regulated`)와 anchor가 흔들리지 않는다. Step 4.5(1호 자체)를 먼저 두는 이유는 사유가 바뀌는 범위를 줄이기 위해서다. Step 5(10호 유일)·Step 6(§155 의제 15호·한시 유예)보다 앞이어야 4주택에서도 같은 사유가 나온다. `statutoryRateExcluded`(:599)보다 앞이어야 type none이 되어 장특이 풀린다 |
| D-2 | 술어는 하나만 둔다. `isCoInheritedMinorShare(house)` = `isHeirInheritedHouse(h) && h.isCoInherited === true && h.isLargestCoInheritedShareholder !== true`이고, `count.ts:535`의 인라인 조건도 이 술어를 부르게 바꾼다(동작 불변) | 두 곳이 어긋나면 「주택 수에서는 빠졌는데 중과 배제는 안 됨」이 다시 생긴다(skill `single-source-engine-helper`). **단, `!== true`(미제공 = 소수지분)를 유지할지는 O-1 결과에 따른다** |
| D-3 | 새 `ExclusionReason.type` = `"co_inherited_minor_share_house"` | 주택 수 불산입 사유인 `ExcludedHouse.reason` `co_inherited_minor_share`(`types/multi-house-surcharge.types.ts:910`)와 이름이 겹치지 않게 한다. `inherited_house_5years`(:944)처럼 「양도 주택 자체」 사유의 이름 꼴을 따른다 |
| D-4 | 체계 4종(2주택 · 3주택 이상 · 주택·권리 각 1 · 주택+권리 합 3 이상)을 **한 단계**로 처리한다. 결론은 모두 배제이고 근거 문구만 다르다 | `selfExclusionBasis`(`surcharge-exclusion-basis.ts:66`)와 같은 꼴이다 |
| D-5 | 반환 형태는 기존 필드를 그대로 쓴다. `surchargeApplicable: false` · `surchargeType: "none"` · `isSurchargeSuspended: false` · `exclusionReasons: [{type, detail}]` · `warnings`, 그리고 `effectiveHouseCount`·`excludedHouses` 그대로 | 장특은 `surchargeType !== "none"`일 때만 배제되므로 별도 코드 없이 복원된다(probe 확인) |
| D-6 | 범위는 **주택 양도이면서 selling 행이 소수지분**인 경우뿐이다. 권리(입주권·분양권) 양도는 범위 밖이다 | 권리 양도의 대상은 `houses` 행이 아니다. `transfer-tax-89-2-inherited-right.ts:231`이 따로 다룬다. 재산세제과-1407은 권리를 **보유**한 사례다 |
| D-7 | 입력 칸은 `AssetForm`이 아니라 `form.sellingHouseExclusion`(양도 주택 중과배제 사실 묶음)에 둔다. 새 위젯 `SellingHouseCoInheritedSection`을 `HousesListSection.tsx` :495-496 `SellingHouseExclusionSection` **바로 앞**에 한 번 마운트한다 | 이 묶음에는 아래 장치가 이미 있다. 자산 칸으로 두면 이것들을 다시 만들어야 한다. 특히 `judgment-sale-asset-view.ts:12`의 `HOUSING_ONLY_KEY = /^(gift\|donor\|decedent)[A-Z]/`가 새 키를 잡지 못한다. 엔진 순서(배제 1.5가 배제 3보다 앞)와 화면 순서도 맞는다 |
| D-8 | 키 이름은 행과 같게 `isCoInherited`·`isLargestCoInheritedShareholder`로 한다 | 같은 이름이라 맞바꾸기에서 값을 그대로 옮길 수 있다. 단 `SAME_NAME_EXCLUSION_KEYS`(`swap-selling-house.ts:72`)에 넣으면 `pick`(:402·:441)이 **조건 없이** 복사하므로 상속 게이트를 걸 수 없다 → 그 목록에는 넣지 않고 게이트 있는 별도 spread로 옮긴다(§5.3) |
| D-9 | 노출·전송·검증은 술어 `sellingCoInheritedVisible(form)` 하나를 쓴다(`lib/calc/house-count-inputs-scope.ts`에 leaf 추가). 조건은 아래 5개 AND다. 노출 ≡ ④ 게이트 ≡ ⑧ 게이트 | 손으로 베낀 술어를 쓰면 숨은 값이 새거나 막다른 길이 생긴다 |
| D-10 | 상속 뒤 매입 지분(0566)은 새 엔진 필드를 만들지 않는다. 대신 이 단계가 **고정 확인 필요 문구 1건**을 `warnings`에 싣고, 위젯에는 정적 안내 1줄을 둔다. 칸 정의는 「양도하는 지분이 상속받은 지분」으로 정한다 | 엔진은 지분을 얻은 경위를 알 수 없다. 새 필드를 만들면 14지점 전체를 건드린다. O-3에서 사용자가 칸을 원하면 별도 PR로 한다 |
| D-11 | 지분이 같을 때의 순서(§155③)는 기존 `isLargestCoInheritedShareholder`의 의미를 그대로 쓴다. 새 판정을 만들지 않는다 | 행 칸 hint가 이미 「지분이 같으면 그 주택 거주자, 그다음 최연장자」다(`lib/one-house-ai/field-catalog-houses.ts:121`(항목 시작 :118), `components/calc/transfer/HouseEntryEditor.tsx:193`(토글 :188-194)). 조심2008부0852와도 맞는다. 위젯 라벨은 「소유자로 보는 상속인」으로 쓴다. 「본인이 최대지분 상속인」을 그대로 베끼면 지분이 같을 때를 말하지 못한다 |
| D-12 | 동일세대 상속(재산세제과-1035)에는 따로 게이트를 두지 않는다. 피상속인 증여·§155② 괄호 요건도 읽지 않는다 | 1035가 동일세대도 배제로 회신했다. count 술어도 동일세대 여부를 읽지 않는다 |
| D-13 | 수유자(`nonHeirBequest`)와 `isInherited:false + isCoInherited:true`는 적용하지 않는다 | 술어의 `isHeirInheritedHouse`가 걸러 낸다. 기존 경고(`count.ts:528-533`)와 가드 anchor(`co-inherited-count-167-3-2-2.anchor.test.ts`)가 있다 |
| D-14 | P-06-V3 유추 분기(dead 가능성)는 **이번 PR에서 삭제하지 않는다**. 문구는 leaf 직접 호출 anchor로 고정한다(§4.5) | Surgical Changes 원칙: 기존 dead code는 언급만 한다. 삭제 여부는 O-6 |
| D-15 | 근거 상수는 새 파일 `lib/tax-engine/legal-codes/surcharge-co-inherited-self.ts`에 두고, `transfer-house.ts`(750줄)에는 더하지 않는다 | 800줄 정책. `「법률 제N호」` 괄호 표기 금지(파서가 잘못 읽는다) |

`sellingCoInheritedVisible(form)`의 조건(D-9, 모두 AND):

1. 세대 기준 자산이 `housing`이다(O-5)
2. `acquisitionCause === "inheritance"`
3. D2(건물만 상속·증여 + 토지 매매)가 아니다. `effectiveBuildingCauseMix`를 쓰며 `transfer-tax-api-houses.ts:179`와 같은 술어다
4. `nonHeirBequest !== true`
5. `housingPlusRightsOfForm(form) >= 2`(`house-count-inputs-scope.ts:34`)

### 3.1 엔진·UI 섹션 충돌 해소 기록

| # | 충돌 | 직접 확인한 근거 | 결정 |
|---|---|---|---|
| C-1 | manifest 등록 파일: UI는 `additions-transfer.ts`, 엔진은 `additions-transfer-decree-surcharge.ts` | `additions-transfer-decree-surcharge.ts:2` 머리 주석이 「소득세법 **시행령** 다주택 중과(§167의3·§167의4·§167의10·§167의11)」다. 기존 §167의3 규칙(:32·:80·:93)도 이 파일에 있다. `additions-transfer.ts`에는 §167의3 항목이 없다(grep) | **엔진안**(`additions-transfer-decree-surcharge.ts`, 294줄) |
| C-2 | P-06-V3 시료 정합: UI(Q-UI-6)는 M1·C1을 「양도 주택이 §167의3①1호(지방 저가)·12호(소형 신축)로 불산입되는 1+1」로 옮기자고 했다. 엔진은 그 경로가 오케스트레이터에서 유추 분기에 닿지 않는다고 했다 | 1호: `multi-house-surcharge.ts:374-399` Step 4.5가 `low_price_local_house`로 먼저 반환한다. 12호 가·나목: `multi-house-surcharge-exclusion.ts:534` 자체 배제 블록(게이트 :448 `effectiveHouseCount >= 2 && sellingHouse`)이 2주택 블록(:563, 주석 :562)보다 먼저 반환한다. 세컨드홈: :545도 같다. 유추 분기 `analogy = countedRightCount > 0`(:602)은 2주택 블록 안에 있고 `effectiveHouseCount === 2`가 필요하다. 유추가 붙는 것은 **다른** 주택 경로(`h !== sellingHouse`)뿐인데, 양도 주택이 산입되면 「양도 주택 + 다른 산입 주택 + 권리 ≥1」은 유효 3이라 이 블록에 오지 못하고, 「양도 주택 + 권리 1」(유효 2)은 다른 산입 주택(`otherEffectiveHouses`, :565)이 없어 다른 주택 경로가 서지 않는다. 양도 주택이 주택 수에서 빠지는 사유는 count의 4종뿐이다(`count.ts:535` 소수지분 · :549 1호 · :569 12호 가·나 · :583 12호 다·라 — 배우자 차감은 `multi-house-surcharge-marriage-subtraction.ts:314`가 selling 행을 뺀다). 검토 probe(`patch/` 사본)로 「변경 뒤」를 재니 V3~V3d는 모두 새 사유 하나로 끝나 유추 문구·NOTICE가 나오지 않았다(§4.5) | **엔진안.** UI가 제안한 시료 이동은 채택하지 않는다. 유추 문구는 leaf(`determineSurchargeExclusion`) 직접 호출로 고정한다. 최종 확인은 뮤테이션 V-2 |
| C-3 | 「모름」 처리: 엔진(미제공 = 소수지분 단일 소스 유지 여부)과 UI(Q-UI-1 (a) 3지선다 + 모름 표지 / (b) boolean)가 같은 문제를 다른 각도에서 물었다 | 엔진 규약 `count.ts:520-525`(미제공 = 소수지분), 선례 `decedentHouseholdUnconfirmed`(`transfer-tax-schema-sub.ts:257-258` 「불성립 + 확인 필요(#42-2)」), 메모리 정책 「모름 = 혜택 불성립 + 확인 필요」 | 하나의 결정 **O-1**로 합쳤다(반드시 물을 것) |
| C-4 | 마운트 줄 번호: UI는 `HousesListSection.tsx:495` | import는 :42, 요소는 :496이다 | :495-496(게이트 줄과 요소)으로 적는다 |
| C-5 | 라벨 키 추가 커밋: 엔진은 엔진 단계 4번, UI는 ⑦ | `MultiHouseSurchargeDetailCard.tsx:62-92` `EXCLUSION_REASON_LABEL`이 `satisfies Record<ExclusionReason["type"], string>`(:92)이다. union에 값을 더하는 커밋에 키가 없으면 tsc가 실패한다 | **엔진 커밋에 포함**한다(§11) |

---

## §4 엔진 변경

### 4.1 파일별 변경

| 파일 | 변경 | 줄 수(현재 → 예상) |
|---|---|---|
| 신규 `lib/tax-engine/multi-house-surcharge-co-inherited-self.ts` | `isCoInheritedMinorShare(house)` 술어 · `coInheritedSelfBasis(hh)` 체계별 근거 · 고정 확인 필요 문구 | — → ~60 |
| `lib/tax-engine/multi-house-surcharge-count.ts:535` | 인라인 조건을 술어 호출로 바꾼다(동작 불변) | 601 → ~601 |
| `lib/tax-engine/multi-house-surcharge.ts` | Step 4.6 추가(Step 4.5 뒤, :401 앞) | 621 → ~650 |
| `lib/tax-engine/types/multi-house-surcharge.types.ts` (~:923 `ExclusionReason` union) | `"co_inherited_minor_share_house"` 1줄 | 타입 전용 |
| `components/calc/MultiHouseSurchargeDetailCard.tsx:62-92` | `EXCLUSION_REASON_LABEL`에 키 1개 추가. 예: 「양도 주택이 공동상속주택 소수지분 — 중과 세율 비적용」. 근거 문구는 라벨이 아니라 엔진 `detail`에 둔다(이 파일 주석 규약) | 242 → ~243 |
| 신규 `lib/tax-engine/legal-codes/surcharge-co-inherited-self.ts` + `lib/tax-engine/legal-codes.ts:23` 꼴 barrel `export *` | §4.3 | — → ~40 |
| `lib/legal-verification/coverage-collect.ts` | **새 legal-codes 파일을 수집 모듈로 등록**(`import * as` 1줄 + `MODULES` 배열 1줄 — `surchargeTransition`(:24·:51) 꼴). 상위 barrel(`legal-codes.ts`) 재수출만으로는 수집 대상이 아니다. 빠뜨리면 게이트 `__tests__/lib/legal-coverage-module-enumeration.anchor.test.ts` F-39 §1(「legal-codes 의 모든 모듈이 수집 대상이다」)이 실패한다. 대안인 `legal-codes/transfer.ts` 재수출은 같은 파일 F-39 「transfer 재수출 목록은 사실 고정」 단언과 `__tests__/lib/legal-codes-namespace-export.test.ts`의 transfer 심볼 표를 함께 고쳐야 하고 `transfer.ts`가 772줄이라 택하지 않는다 | 124 → ~126 |
| `lib/legal-verification/manifest/additions-transfer-decree-surcharge.ts` | 규칙 3개 추가(§4.3) | 294 → ~330 |
| (O-1 (a)안이면) `HouseInfo`에 모름 표지 필드 | §5 ⑫⑭와 짝 | — |

`multi-house-surcharge-exclusion.ts`(742줄)에는 더하지 않는다(≤700 착지 목표 정책).

### 4.2 체계별 근거 문구

| 세대 구성 | 판정 시 유효 수·권리 수 | 근거 |
|---|---|---|
| 2주택 (A+B+C) | 유효 2 · 권리 0 | 영 §167의3②2호 · §167의10② 준용 |
| 3주택 이상 (A+B+C+D) | 유효 ≥3 · 권리 0 | 영 §167의3②2호 직접 |
| 주택·권리 각 1 (A+B+분양권1) | 유효 2 · 권리 ≥1 | 영 §167의3②2호 · §167의11③ 준용 |
| 주택+권리 합 3 이상 | 유효 ≥3 · 권리 ≥1 | 영 §167의3②2호 · §167의4④ 준용 |
| (경계) 다른 주택 0 · 권리 2 (A+분양권2) | 유효 2 · 권리 2 | 축 공식(권리 수 × 유효 수)으로는 「각 1」 행(§167의11③)에 떨어진다. 형제 `lowPriceSelfBasis`(`surcharge-exclusion-basis.ts:45`)·`selfExclusionBasis`(:66)도 같은 규약이다. 다만 A를 빼면 세대는 주택 0 + 권리 2라 법 §104⑦2호(각 1)·4호(합 3 이상) 어디에도 해당하지 않는다 — 결론(배제)은 같고 근거 표기만 문제다 → V-12 |

- 유효 수(`effectiveHouseCount`)는 산입 권리를 포함한 값이다(`types/multi-house-surcharge.types.ts` :959 주석 「분양권 포함, 배제 주택 제외」 · E3 실측 유효 2 = B + 분양권). 판정은 Step 4.6 시점의 지역 변수 `countedRightCount`(:349)와 `effectiveHouseCount`를 쓴다.
- Step 4.5 반환처럼 결과에 `countedRightCount` echo(:617)는 싣지 않는다. 그 echo의 소비처(`transfer-tax-rate-clause.ts:215` 신고서 코드 · `transfer-tax-aggregate-group-tax.ts:419` 3·4호 겹침)는 중과가 선 결과만 읽는다(grep).

- detail 문구(제안): 「양도 주택이 공동상속주택의 소수지분(영 §167의3②2호상 소유자로 보지 않는 상속인) — 법 §104⑦ 세율 비적용 · 장기보유특별공제 적용 ({체계별 근거} · 기획재정부 재산세제과-1188 (2022.9.22.))」
- 「절세·유리」 같은 표현은 쓰지 않는다. 사실만 적는다.
- 고정 확인 필요 문구(D-10, 제안): 「양도하는 지분 가운데 상속개시일 뒤 매입한 지분이 있으면 그 지분은 중과 대상입니다(사전-2020-법규재산-0566) — 이 계산은 양도 지분 전부를 상속받은 지분으로 보았습니다(확인 필요)」

### 4.3 근거 상수·manifest

| 항목 | 현황(실측) | 계획 |
|---|---|---|
| 영 §167의3②2호 | 상수 있음: `transfer-house.ts:131` `MULTI_HOUSE.CO_INHERITED_COUNT_BASIS`. manifest에는 ②2호 키워드가 **없다**(grep. `additions-local-decree.ts`의 지방세법 시행령 것만 있다). 즉 기존 상수도 키워드 대조 밖에 있었다 | 상수는 재사용한다. manifest 규칙 ①을 추가한다. 키워드: 「상속지분이 가장 큰 상속인의 소유로 하여 주택수를 계산하되」 · 「제155조제3항 각호의 순서에 의한 자가 당해 공동상속주택을 소유한 것으로 본다」 |
| 영 §167의10② | 상수 없음(`TWO_HOUSE_167_3_REFERENCE_BASIS`는 ①2호 준용 근거) | 새 상수 + manifest 규칙 ②. 키워드: 「제1항을 적용할 때 제167조의3제2항부터 제8항까지 및 제10항을 준용한다」 |
| 영 §167의11③ | 상수 없음 | 새 상수 + manifest 규칙 ③. 키워드(검토 2026-12-08 실독, §1.3): 「제1항 및 제2항을 적용할 때 제167조의3제2항부터 제8항까지 및 제10항을 준용한다」. ⚠️ §167의4④(「제2항 및 제3항을 적용할 때 …」)와 뒤 절반이 같으므로 키워드는 앞머리 「제1항 및 제2항을」까지 포함한 전문으로 둔다 |
| 영 §167의4④ | 상수와 manifest 모두 있음(`transfer-house.ts:99`, manifest :191) | 재사용 |
| 해석례 출처 | 없음. 선례: `CRISIS_ACQ_SOURCES`(`legal-codes/surcharge-transition.ts:92`), `MARRIAGE_SUBTRACT_SPOUSE_HOUSEHOLD_RULING`(`transfer-house.ts:127`) | `CO_INHERITED_SELF_SOURCES`(재산세제과-1188 · 1035 · 1407 · 사전-2021-법규재산-1175 · 조심2020서0806 · 사전-2020-법규재산-0566). 평문이므로 `UNVERIFIABLE_LAW_NAMES` 추가는 필요 없다 |

- 등록 뒤 `npm run verify:legal`로 확인한다.
- 게이트 3개와 그 한계(실측·코드 확인):
  - `__tests__/lib/legal-verification-coverage-complete.test.ts` — **조(條) 단위**로 대조한다(`lib/legal-verification/coverage.ts:106` `articleKey` = 법령명 + 조번호). §167의3·§167의4·§167의10·§167의11은 이미 manifest에 있으므로 규칙 ①②③을 빼먹어도 이 게이트는 통과한다. 규칙 ①②③은 커버리지가 아니라 **개정 감지(키워드)**용이다.
  - `__tests__/lib/legal-coverage-module-enumeration.anchor.test.ts` F-39 §1 — 새 legal-codes 파일이 `coverage-collect.ts`에 없으면 실패한다(§4.1).
  - `__tests__/lib/legal-codes-namespace-export.test.ts` — 8개 모듈만 본다. 새 파일을 `coverage-collect.ts`로 직접 등록하면 고칠 필요 없다.

### 4.4 `ExclusionReason["type"]` 소비처 전수 (grep)

| 소비처 | 영향 |
|---|---|
| `MultiHouseSurchargeDetailCard.tsx:62-92` `EXCLUSION_REASON_LABEL`(satisfies) | 새 키가 **반드시** 있어야 한다(§4.1) |
| 같은 파일 :44-57 `EXCLUDED_REASON_LABEL` | 영향 없음 |
| `multi-house-surcharge-narrative.ts:63-71` `decisionStageOf` | 새 사유는 `excluded` 단계로 자동 분류된다. 코드 변경 없음. 「중과 배제」 단계 이름이 맞는지는 Check에서 확인한다 |
| `multi-house-surcharge-narrative-steps.ts:238` | `detail`을 그대로 문장으로 쓴다 |
| 표 ⑤ 행별 간이 판정 `judgeSurchargeRowSimplified`(`multi-house-surcharge-narrative.ts:121`) | 행 k를 `sellingHouseId`로 두고 같은 `determineMultiHouseSurcharge`를 부른다(:147) — 그래서 headline과 **같은 규칙**이다. 실측(`ecase` probe, `patch/` 사본): 양도 주택 + 서초 h2(2010 상속 소수지분) + 서초 h3, 2026-09-18 — h2 행이 현재 `surcharged`·multi_house_2·민감도 S1 → 변경 뒤 `excluded`·none·[`co_inherited_minor_share_house`]·민감도 없음. h3·headline은 그대로(multi_house_2). 종전 V-4 해소 |
| 같은 오케스트레이터를 부르는 다른 경로 | `transfer-tax-judgment-steps.ts:220`(headline) · `transfer-tax-mixed-use-surcharge-judge.ts:81`(겸용주택 주택 부분 — 양도 겸용주택이 소수지분이면 같이 배제된다) · `multi-house-surcharge-narrative.ts:227·255·342·355`(반사실 민감도) · `determineMultiHouseSurcharge` 래퍼의 반사실 재계산(`multi-house-surcharge.ts:200-226` — selling 행이 같아 반사실도 Step 4.6에서 끝난다). 코드 변경 없음 |
| `multi-house-surcharge-holding-start.ts:107` · `surcharge-non-resident.ts:90` · `transfer-tax-helpers.ts:554` · `types/transfer-result.types.ts:469` · `surcharge-judgment-payload.ts:211` · `MultiHouseSurchargeResultView.tsx:145` | 영향 없음 |
| `docs/02-design/features/transfer-multi-house-input.engine.design.md` | 타입 목록에 1줄 추가(문서) |

### 4.5 P-06-V3(#4105)와 맞추기

- 결론(§3.1 C-2): Step 4.6이 들어가면 유추 분기는 오케스트레이터 경로로는 닿지 않는다(코드 독해 + `patch/` 사본 실측 — 최종 확정은 뮤테이션 V-2).
  - 대상: `multi-house-surcharge-exclusion.ts:600-616`의 `analogy`(:602)·`basisFor`·`labelFor`·`otherHouseExcluded`, `multi-house-surcharge.ts:540-549`의 `otherAnalogy`, `:562`의 `DUTY_PERIOD_PENDING_WARNING_HOUSE_RIGHT_ONE_EACH` 선택(상수 정의는 `multi-house-surcharge-group-exclusion.ts:164`)
  - 이유: 양도 주택이 주택 수에서 빠지는 사유는 ① 소수지분 ② 1호 ③ 12호 가·나 ④ 12호 다·라(세컨드홈) 넷뿐이다(C-2). ②는 Step 4.5, ③④는 `determineSurchargeExclusion` 자체 배제 블록(:534·:545)이 먼저 반환하고(→ `isExcluded` true라 `otherAnalogy`의 `!isExcluded`도 거짓), ①은 새 단계가 막는다.
- 「변경 뒤」 실측(`patch/` 사본 — 저장소의 ms41·p06v3 테스트 파일을 그대로 돌림):
  - `ms41-house-right-exclusion-basis.anchor.test.ts` 25건 중 **V3·V3b·V3c·V3d 4건만 실패**, 나머지 21건(V3e·V3f 포함) 통과.
  - 네 시료 모두 `exclusionReasons` = [`co_inherited_minor_share_house`] 하나, `surchargeApplicable` false, 사본 기준 `warnings` 0건 — 유추 detail·NOTICE·부득이 기준시가 미입력 경고·V3c의 의무기간 경고가 **모두 사라진다**. 실제 구현에서는 D-10 고정 확인 필요 1건이 붙는다.
  - `p06v3-house-right-analogy-notice.ui.test.tsx` 4건 중 **M1·C1 실패, M2·C2 통과**.
  - 그 밖에 `isCoInherited`를 언급하는 테스트 전부 + `__tests__/tax-engine/multi-house-surcharge/` 전체(111파일 · 2868 통과)에서 추가 실패 없음.
- 정리 방법:
  1. `ms41-house-right-exclusion-basis.anchor.test.ts:203~255`의 V3·V3b·V3c·V3d(`sellCo()` = 2010 상속 소수지분 · 취득일 2015-01-01)를 「다른 주택이 소송·부득이·임대 등이어도 새 사유 하나로 배제」하는 anchor로 바꾼다. 단언: type none · reasons 정확히 1건(`co_inherited_minor_share_house`) · NOTICE 없음 · 소송·부득이·10호·의무기간 문구 없음 · warnings = [D-10 문구]. **V3d는 중과(applicable true)에서 배제로 바뀌고, 부득이 기준시가 미입력 경고도 사라진다.** describe 제목·머리 주석(:199-201 「결론은 유지」)도 함께 고친다.
  2. V3e·V3f·A·B·P 계열은 그대로 두고 회귀 대조군으로 쓴다.
  3. 유추 문구 고정은 **둘로 갈린다**:
     - `determineSurchargeExclusion`(:365, export) 안의 것(`analogy`·`basisFor`·`labelFor`·`otherHouseExcluded`의 NOTICE) — leaf를 직접 호출하는 anchor(L1)로 계속 고정한다. 호출 예: `determineSurchargeExclusion(input, 2, suspensionNone, null, new Set(["sell"]), false, 1, [분양권])`.
     - 오케스트레이터 안의 것(`multi-house-surcharge.ts:540-549` `otherAnalogy` 경고 · :562 의무기간 경고 선택) — leaf로는 닿지 않고 오케스트레이터로도 닿지 않는다. 고정할 수 있는 것은 상수 문자열(`DUTY_PERIOD_PENDING_WARNING_HOUSE_RIGHT_ONE_EACH`·`HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_NOTICE`) 자체뿐이다 → 이 두 분기는 **anchor 없는 도달 불가 코드**로 남는다(O-6).
  4. `__tests__/calc/p06v3-house-right-analogy-notice.ui.test.tsx`
     - M1·C1: 단언을 새 타입·NOTICE 없음으로 바꾼다(사유 라벨 = 새 `EXCLUSION_REASON_LABEL` 값).
     - M2·C2: 그대로 유지한다(실측 통과).
     - 머리 주석(:3-8 「화면 폼은 양도 주택 행에 공동상속 칸을 싣지 않는다」): UI 커밋에서 고친다.
     - `coInheritSelling()`(:57-63) body 패치: UI 커밋에서 폼 경로로 바꾼다.
  5. dead code는 삭제하지 않는다(D-14, O-6).
  6. `notes/p06-v3-ruling-search.md`: §4 도달성 문단에 「소수지분 양도 주택은 새 사유로 먼저 배제」를 덧붙이고, §5를 「해소됨 — #PR」로 고친다.

---

## §5 UI · 14개 동기화 지점

### 5.1 위젯 (D-7·D-9·D-11)

- 신규 `components/calc/transfer/SellingHouseCoInheritedSection.tsx`(~110줄). 형제 `SellingHouseExclusionSection.tsx`(147줄)와 같은 꼴로 `value: SellingExclusion | undefined`, `onChange`를 받는다.
- 마운트: `app/calc/transfer-tax/steps/step4-sections/HousesListSection.tsx`의 :495-496 앞에 `{!hideSellingHouseExclusion && sellingCoInheritedVisible(form) && (…)}`를 둔다.
  - 이 한 곳에서 계산기 Step4(단건·다건 편집)와 다주택 중과 판정 메뉴 Step2가 함께 열린다.
  - 1주택 판정 메뉴는 닫힌다: `lib/calc/judgment-menu-flags.ts:32-35`(`one_house` 블록의 `hideSellingHouseExclusion: true`), `app/calc/one-house-exemption/steps/Step2.tsx:222`(`flags.hideSellingHouseExclusion || !judgmentSaleIsHousing(form)` — 중과 메뉴에서도 입주권 양도면 닫힌다)
- 구성:
  - `ToggleCard variant="card" tone="amber"`: 「**양도 주택이** 공동상속주택입니다」 (testid `selling-co-inherited`)
  - 켜면 안쪽에 `RadioCardGroup`(tone amber, inline)을 보인다. 선택지는 O-1 결정에 따른다. 권고는 「소수지분 상속인 / 소유자로 보는 상속인 / 모름」이다.
  - 끄면 onChange 안에서 하위 값을 직접 비운다. **useEffect는 쓰지 않는다.**
  - hint는 FieldCard `hint`나 ToggleCard `description`에만 둔다. placeholder에 숫자 예시를 넣지 않는다.
  - 정적 안내 2줄
    - §155⑲ 협의분할 전 법정상속분 기준: 행 편집기 :161의 `house-entry-155-19-notice` 문구를 상수로 빼서 두 곳이 같이 쓴다.
    - 상속개시 뒤 매입 지분은 중과(사전-2020-법규재산-0566)
- 셀렉터 함정: 제목에 「양도 주택이」를 넣는다. 명부 행 문구 「공동상속주택」·「본인이 최대지분 상속인」(`e2e/transfer-155-3-coinherited.spec.ts:46-47` — `CO`·`LARGEST` 상수)과 완전히 같으면 안 된다. 같은 실수의 선례가 `__tests__/calc/selling-asset-155-2-proviso-toggle.test.tsx` 머리 주석에 있다.
- 「켜진 토글은 끌 화면을 남긴다」 규칙(`house-count-inputs-scope.ts:117-122`)은 적용하지 않는다. ⑧이 이 칸을 요구하지 않거나 같은 술어로 가두므로 숨은 값이 막다른 길을 만들지 않는다.

### 5.2 14개 동기화 지점

| # | 지점 | 위치 (file:line) | 할 일 |
|---|---|---|---|
| ① | 폼 상태 | `lib/stores/calc-wizard-form.types.ts:400` `sellingHouseExclusion?: {…}` | 두 필드(optional boolean)를 추가한다(+O-1 (a)안이면 모름 표지 1개). 판정 폼은 `TransferFormData` 상위 타입이라 자동으로 따라온다 |
| ② | initial | store·`createInitialOneHouseJudgmentForm`에 `sellingHouseExclusion` 키 없음(grep) | 변경 없음. 값이 없으면 「공동상속 아님」으로 현행 동작과 같다 |
| ③ | normalize·마이그레이션 | `calc-wizard-migration.ts`에 언급 없음(grep) | 변경 없음. optional 필드라 버전 범프가 필요 없다. 읽는 곳은 모두 `se?.`로 받는다 |
| ④ | API 변환 | `lib/calc/transfer-tax-api-houses.ts:180` `sellingHouse` 객체(:205 `isInherited` 부근) | `...sellingCoInheritedPayload(primary, se, d2)` 1줄. leaf는 신규 `lib/calc/selling-co-inherited.ts`(~60줄)에 두고 D-9 술어를 같이 쓴다. 다건(`multi-transfer-property-payload.ts:166`)·판정(`multi-house-surcharge-api.ts:37`)·단건(`transfer-tax-api.ts:154`)·`temp-two-house-candidate-exclusion.ts:65,207`은 같은 빌더를 부르므로 자동으로 반영된다. 1주택(`one-house-exemption-api.ts:119-128`)은 `se=undefined`라 바뀌지 않는다 |
| ⑤ | UI 위젯 | 신규 위젯 + `HousesListSection.tsx:495-496` | §5.1 |
| ⑥ | 사이드바 합계 | `computeTransferSummary`·`MultiHouseSurchargeSidebar.tsx`(상속 언급 grep 0건) | 변경 없음. 금액이 아닌 사실이라 합계 항목이 없다 |
| ⑦ | 결과 카드 | `MultiHouseSurchargeDetailCard.tsx:62-92` | 라벨 키는 엔진 커밋에서 넣는다(C-5). 표시되는 곳: `TransferTaxResultView.tsx:540`·`results/transfer/ValuationDetailCards.tsx:124`, 판정 `MultiHouseSurchargeResultView.tsx:126-136` `SurchargeSellingDetail`·`SurchargeHouseTable.tsx:13,169`. 확인 필요 문구는 엔진 `warnings` → 카드 ⚠️ 블록과 narrative `checks`(`narrative-steps.ts:9`)로 자동 노출된다. UI에서 직접 만든 문구는 두지 않는다 |
| ⑧ | validation | `lib/calc/transfer-tax-validate-surcharge-axis.ts:94` `collectSellingHouseSurchargeIssues`. 단건 `lib/calc/transfer-tax-validate-step1.ts:234`과 판정 `multi-house-surcharge-validate.ts:87`이 이 leaf를 함께 쓴다 | O-1 (a)안: 「공동상속 ON인데 지위 미답」을 이 leaf에서 차단하고, `sellingCoInheritedVisible`로 가둔다. (b)안: 차단 규칙 없음. 위젯에 `data-field`를 달아야 한다(게이트 `__tests__/lib/calc/transfer-validation-field-anchor-coverage.test.ts`) |
| ⑨ | Zod enum 메인 | — | 해당 없음(boolean) |
| ⑩ | Zod 컴패니언·`addPropertyRefines` | — | 해당 없음. 단 ⑧ 차단을 넣으면 `transfer-tax-schema-household-refines.ts:118-130` 패턴으로 짝 refine이 필요한지 점검한다 |
| ⑪ | 자산 `acquisitionDate` fallback | — | 해당 없음 |
| ⑫ | Zod 입력 객체 | `lib/api/transfer-tax-schema-sub.ts:218` `houseSchema`(:253-254에 두 필드 있음). `.strict()`가 아니라서 모르는 키는 **조용히 버려진다** | 기존 두 필드는 변경 없음. O-1 (a)안의 모름 표지는 :257-258 `decedentHouseholdUnconfirmed` 옆에 추가해야 한다. 빠뜨리면 조용히 사라진다 |
| ⑬ | body spread | `transfer-tax-api.ts:154`가 `housesPayload`를 통째로 싣는다 | 변경 없음. 점검: Network body의 `houses[id=selling].isCoInherited` |
| ⑭ | route 매핑 | `lib/api/transfer-route-multi-house.ts:93-94` `mapHousesToEngine` | 이미 pass-through 한다. 모름 표지를 만들면 :97 부근에 1줄 추가 |

- 3중 패턴: 이번 변경에는 UI 표시 fallback이 없다(값이 없으면 공동상속 아님). 그래서 점검할 것은 「노출 술어 ≡ ④ 게이트 ≡ ⑧ 게이트」뿐이다. useEffect 미러링과 자동 안분은 쓰지 않는다.
- 위젯 위치(D-7)를 고른 이유: 양도 주택 취득 카드(`components/calc/transfer/CompanionAcqInheritanceBlock.tsx` 계산기 / `components/calc/transfer/InheritedSameHouseholdField.tsx` 판정 — 마운트 `app/calc/one-house-exemption/steps/Step3.tsx:337`)에 두지 않는다.
  - 계산기와 메뉴가 서로 다른 위젯이라 두 곳을 고쳐야 한다.
  - 다건에서 비기준 자산 카드에 입력하면 죽은 칸이 된다(④는 `householdFactsAssetOf` 한 건만 싣는다, `multi-transfer-property-payload.ts:166`).
  - 화면 순서가 로직 순서와 어긋난다.

### 5.3 맞바꾸기·인계·이력·숨은 값

- **맞바꾸기 (MS-50)** — `lib/calc/swap-selling-house.ts`
  - 두 키는 `SAME_NAME_EXCLUSION_KEYS`(:72)에 **넣지 않는다**. 그 목록은 `exclusionFromRow`(:402)·`rowFromSelling`(:441)의 `pick`이 조건 없이 복사하므로, 넣으면 아래 게이트를 걸 수 없다(검토에서 종전 「넣는다 + 게이트를 건다」가 서로 모순이라 고쳤다).
  - 대신 게이트 있는 spread를 둔다.
    - 행 → 양도(`exclusionFromRow` :400-411): `row.isInherited && row.isCoInherited`일 때만 두 값을 `SellingExclusion`으로 옮긴다(행 → 자산은 `assetFromRow`가 `isInherited`이면 `acquisitionCause: "inheritance"`로 만든다, :339).
    - 양도 → 행(`rowFromSelling` :414-, 상속 분기 :429-440): `inherited && se?.isCoInherited`일 때만 옮긴다.
  - `SELLING_EXCLUSION_DISPOSITION`(:235)에 두 키를 `"carried"`로 등록한다(`satisfies` 컴파일 가드 · `"same"`은 SAME_NAME 목록이 옮긴다는 뜻이라 쓰지 않는다).
  - `ROW_FIELD_DISPOSITION` :120-121을 `"carried"`로 바꾼다. 이 변경으로 쓰는 곳이 없어지면 `CO_INHERITED` 상수(:87)를 삭제한다(내 변경이 만든 고아만).
- **판정 → 계산기 인계**: `one-house-judgment-handoff.ts:166`이 `sellingHouseExclusion`을 통째로 옮긴다. 새 코드는 없다.
- **입주권 양도**: `multi-house-surcharge-api.ts:37` `judgmentSaleIsHousing(form) ? se : undefined`가 이미 막는다. 계산기는 D-9 술어가 거짓이 된다.
- **이력**: record `inputData`에 폼이 그대로 들어 있다. `transfer-resume-entry.ts:171-177`이 reset 뒤 병합한다. 옛 record는 키가 없어 현행 동작과 같다(실제 복원 확인은 V-8).
- **숨은 값**: 취득원인 변경·수유자 전환·D2 ON 뒤에 남은 값은 ④가 같은 술어로 걸러 싣지 않는다. 사용자가 되돌리면 값이 돌아온다(`judgment-sale-asset-view.ts:4-5` 관례).

### 5.4 파일 크기 (800줄 정책)

| 파일 | 현재 | 변경 후(추정) |
|---|---|---|
| `multi-house-surcharge.ts` | 621 | ~650 |
| `multi-house-surcharge-count.ts` | 601 | ~601 |
| `HousesListSection.tsx` | 606 | ~620 |
| `swap-selling-house.ts` | 630 | ~638 |
| `transfer-tax-api-houses.ts` | 531 | ~535 |
| `house-count-inputs-scope.ts` | 156 | ~185 |
| `MultiHouseSurchargeDetailCard.tsx` | 242 | ~243 |
| `additions-transfer-decree-surcharge.ts` | 294 | ~330 |
| `lib/legal-verification/coverage-collect.ts` | 124 | ~126 |
| 신규 3~4개 | — | 각 ≤120 |

700줄을 넘는 파일은 없다. `multi-house-surcharge-exclusion.ts`(742)와 `transfer-house.ts`(750)는 건드리지 않는다.

---

## §6 경계·남은 한계

| 구분 | 처리 |
|---|---|
| 상속 뒤 매입 지분(0566) | 계산은 배제로 하고 확인 필요 문구를 고정으로 싣는다(D-10). 칸은 없다 → 남은 한계(O-3) |
| 지분 동일 시 §155③ 순서 | 기존 boolean 의미를 그대로 쓴다(D-11). 엔진이 순서를 자동 판정하지 않는다 |
| 미제공 `isLargestCoInheritedShareholder` | O-1 |
| 동일세대 상속 | 배제(D-12) |
| 수유자 · `isInherited:false` | 적용하지 않는다(D-13) |
| 상속 5년 이내 소수지분 | 결론은 같고 사유 이름만 `inherited_house_5years`에서 새 타입으로 바뀐다(`ecase` probe E9: 현재 [`inherited_house_5years`] → 사본 [`co_inherited_minor_share_house`]). Step 4.6이 7호 판정(`determineSurchargeExclusion`)보다 앞이라 생기는 표시 변화이고, 이 조합을 단언하는 기존 테스트는 없다(`patch/` 사본으로 관련 테스트 전부 실행 — 종전 V-5·O-8 해소) |
| 미제공 `isLargestCoInheritedShareholder`(API 직접 호출) | 현재 규약(`count.ts:525`)대로 소수지분으로 본다 → 변경 뒤 중과 배제까지 된다(`ecase` E16: 현재 multi_house_2 → 사본 none). O-1 |
| 다른 주택 0 · 권리 2(A+분양권2) | 현재 multi_house_2(유효 2) → 배제. 근거 표기는 V-12 |
| 겸용주택 양도 | 겸용 판정(`transfer-tax-mixed-use-surcharge-judge.ts:81`)도 같은 오케스트레이터라 양도 주택이 소수지분이면 함께 배제된다(코드 확인 · 실측 안 함 → 엔진 anchor에 1건 넣을지 Do에서 판단) |
| 한시 유예 창(2022.5.10.~2026.5.9.) 안 양도 | 새 단계가 유예보다 앞이라 `isSurchargeSuspended` true → false, type multi_house_2 → none이 된다. 세액은 같다(§8). 화면 표시는 「한시 유예」에서 「소수지분 양도 비적용」으로 바뀐다(O-4) |
| 2009.3.16.~2012.12.31. 취득(부칙 제14조①) | type이 none이 되어 `rateSurchargeStatutoryExcluded`가 사라지고 장특이 복원된다 |
| 양도 주택이 1호(지방 3억 이하)에도 해당 | Step 4.5 `low_price_local_house`가 먼저다(바뀌지 않음) |
| 비조정 · 유효 ≤1 | reasons `[]`(바뀌지 않음) |
| 권리 양도(입주권·분양권 소수지분) | 범위 밖(D-6) |
| 재개발 완공 APT(`redevelopment_apt`) 양도 | 이번 노출은 `housing`만이다 → O-5 |
| 다건 비기준 자산 | 세대 기준 자산 한 건의 selling 행만 중과 판정에 들어간다. 기존 한계다 |
| 1주택 판정 메뉴 | 칸을 열지 않고 본문에도 싣지 않는다. 비과세 엔진은 selling 행을 다른 상속주택 계산에서 뺀다(`transfer-inheritance-exclusion.ts:243`, §2.5 실측) |
| P-06-V3 유추 분기 | 오케스트레이터로 닿지 않는다(C-2 · §4.5 실측). 삭제하지 않는다(D-14, O-6). 오케스트레이터 쪽 두 분기는 anchor 없이 남는다 |
| 화면 배선만의 효과 | 커밋 3 뒤에는 Step 4.6이 없어도 화면 A+B가 중과에서 비중과로 바뀐다(현재 엔진의 count가 selling 행을 읽기 때문 — §2.5 · §8 「화면 현재」 열) |
| 운영 세율 | 세액 실측은 fallback 세율표 기준이다(V-6) |

---

## §7 케이스 매트릭스 · anchor · Pre-Do

### 7.1 엔진 anchor — 신규 `__tests__/tax-engine/multi-house-surcharge/co-inherited-self-minority-surcharge.anchor.test.ts`

헬퍼는 `__tests__/tax-engine/_helpers/multi-house-mock.ts`(`makeHouse`·`makeInput`·`suspensionActive`·`suspensionNone`·`mockRegulatedHistory`)를 쓴다.

| ID | 시료 | 양도일/유예 | 기대 |
|---|---|---|---|
| E1 | A(소수지분)+B+C, 2주택 | 2026-08-01 / 없음 | none · `co_inherited_minor_share_house` · 유효 2 · 근거 §167의10② |
| E2 | A+B+C+D, 3주택 이상 | 같음 | none · 근거 §167의3②2호 직접 |
| E3 | A+B+분양권1, 1+1 | 같음 | none · 근거 §167의11③ |
| E4 | A+B+분양권2, 합 3 | 같음 | none · 근거 §167의4④ |
| E5 | E1~E4의 최대지분 버전(`isLargest…: true`) | 같음 | **중과 유지**(multi_house_2/3plus) — 대조군 |
| E6 | E1 + 한시 유예 창 안 | 2024-06-01 / `suspensionActive` | none · `isSurchargeSuspended: false` |
| E7 | E1 + 창 밖 | 2026-08-01 | E1과 같음 |
| E8 | 비조정 | — | none · reasons `[]`(바뀌지 않음) |
| E9 | 소수지분 + 상속 5년 이내 | — | 새 타입(결론 같음) |
| E10 | A+B(유효 1) | — | none · reasons `[]`(바뀌지 않음) |
| E11 | 수유자 + 소수지분 | — | 중과 유지 + 기존 확인 필요 1건 |
| E12 | `isCoInherited:false` / `isInherited:false + isCoInherited:true` | — | 중과 유지 |
| E13 | 2010 취득 상속(부칙 제14조① 창) A+B+C | — | type none · `rateSurchargeStatutoryExcluded` 없음 |
| E14 | 양도 주택이 1호에도 해당 | — | `low_price_local_house` 우선(바뀌지 않음). ⚠️ 1호는 수도권·광역시 밖이라 조정대상지역과 겹치는 시료가 드물다 — `regionCode` 없이 `region: "non_capital"`(legacy 1호, `count.ts:549`) + `isRegulatedFallback` true로 만든다(시료 성립은 Do에서 확인 필요) |
| E15 | 고정 확인 필요(매입 지분) 문구 | — | warnings에 정확히 1건 |
| E16 | (O-1 결과에 따라) `isLargest` 미제공 / 모름 표지 | — | O-1 결정대로. 현재 실측: 미제공 A+B+C = multi_house_2(유효 2) → 사본 none |
| E17 | A+분양권2(다른 주택 0) | 2026-08-01 | none · 새 타입. 현재 multi_house_2(유효 2 · 권리 2) 실측. 근거 문구는 V-12 결론대로 |
| E18 | A+분양권1(유효 1) | 2026-08-01 | none · reasons `[]`(Step 3 — 바뀌지 않음, 실측) |
| L1 | leaf `determineSurchargeExclusion`(:365) 직접 호출(양도 주택 id를 `excludedHouseIds`에 넣음, 유효 2 · `countedRightCount` 1, 다른 주택 소송·부득이·의무기간 전 임대) | — | 유추 표기 + 반환 `warnings`의 `HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_NOTICE` 그대로. 오케스트레이터 쪽(`multi-house-surcharge.ts:540-549`·:562)은 leaf로 닿지 않으므로 상수 문자열 단언만 둔다(§4.5 ③) |

- `ecase` probe 실측(`patch/` 사본, 양도 2026-08-01 · 유예 없음 · selling 2015 취득·2010 상속): E1·E2·E3·E4·E6·E9·E13·E16·E17 → none · [`co_inherited_minor_share_house`]. E5·E11·E12a·E12b → 현재와 같음(3plus). E8(강릉 51150 비조정)·E10·E18 → reasons `[]` 그대로.

### 7.2 route anchor (계산기 `POST /api/calc/transfer`)

공통 조건: 양도 2026-09-18 · 양도가 20억 · 취득가 3억 · 강남 조정 · 2015-01-01 취득(11년)

| ID | 시료 | 기대 `totalTax` |
|---|---|---:|
| R1 | A(소수지분)+B+C = A+B | 582,598,500 |
| R2 | A+B+C+D | 582,598,500 |
| R3 | 2010 취득 A+B+C | 515,278,500 |
| R4 | 소수지분이 아닌 A+B+C(대조군) | 1,327,903,500 (바뀌지 않음) |

### 7.3 UI anchor (`.test.tsx`는 jsdom, `.test.ts`는 node)

| ID | 파일(신규) | 단언 |
|---|---|---|
| U1 | `selling-co-inherited-visible.anchor.test.ts` | leaf 격자. 열림: 주택+상속+상속인+합 2. 닫힘: 매매·증여·수유자·D2·입주권 양도·주택 수 1·one_house 플래그 |
| U2 | `selling-co-inherited-payload.anchor.test.ts` | 폼 → `buildHousesPayload` → selling 행에 두 키가 실림. 숨은 값은 실리지 않음. 1주택 본문에는 없음. 다건·`temp-two-house-candidate-exclusion` 경로가 같은 결과 |
| U3 | `selling-co-inherited-section.test.tsx` | 토글 OFF면 하위 칸 없음. ON이면 지위 칸이 보임. OFF로 바꿀 때 onChange 한 번에 하위 값을 비움. 제목이 명부 행 정규식과 일치하지 않음 |
| U4 | `housing-list-section-co-inherited-mount.test.tsx` | 계산기·surcharge 메뉴에서는 열리고, one_house·입주권 양도에서는 닫힘. 행 편집 모달이 같이 떠도 testid가 하나뿐 |
| U5 | `swap-selling-house-co-inherited.anchor.test.ts` | 행 ↔ 양도 양방향으로 값이 보존되고 고지가 사라짐. 상속이 아닌 행의 stale 값은 옮기지 않음 |
| U6 | `validate-co-inherited.anchor.test.ts` | 단건·판정의 ⑧ 결론이 같음. 숨은 값이 막지 않음 |
| U7 | `co-inherited-result-display.ui.test.tsx` | route → 화면. 새 라벨이 카드와 판정 결과에 나옴. 확인 필요 문구가 카드 경고와 narrative `checks` 양쪽에 나옴. 유추 NOTICE와 섞이지 않음 |
| U8 | E2E 1건(`e2e/multi-house-surcharge-flow.spec.ts` 확장 + 계산기) | 상속 양도 주택 + 명부 → 토글 → 결과 라벨. CI에서만 돈다 |

### 7.4 반전·점검할 기존 테스트

| 파일 | 변경 |
|---|---|
| `ms41-house-right-exclusion-basis.anchor.test.ts:203~255` V3~V3d | §4.5 ①로 바꿔 쓴다 |
| `__tests__/calc/p06v3-house-right-analogy-notice.ui.test.tsx` M1·C1 | 새 타입·NOTICE 없음 / 주석·헬퍼는 UI 커밋에서 고친다 |
| `__tests__/calc/swap-selling-house-p08.test.ts:219-223` [50-4] | 공동상속 행(최대지분 true)을 양도로 옮길 때 `cleared`에 「공동상속 지분(최대 지분 상속인 여부)」을 기대(:223) → 값 보존으로 반전. 「상속 주택 세부」 고지(:224)는 그대로 |
| `swap-selling-house-parity.anchor.test.ts` · `surcharge-swap-selling.anchor.test.tsx` · `swap-selling-house.test.ts` | 대응표 전수 단언 점검 |
| `__tests__/lib/calc/selling-house-inherited-surcharge.anchor.test.ts` | 점검 끝 — selling 행 전체를 `toEqual`로 단언하지 않는다(`toEqual`은 :237·:249·:255의 `reasons`뿐). 종전 V-7 해소 |
| `judgment-body-surcharge-row-facts-pr10.anchor.test.ts` · `multi-house-surcharge-validate.anchor.test.ts` · `one-house-exemption-api.anchor.test.ts` | 점검(1주택 본문은 바뀌지 않음) |
| `surcharge-row-judgment-p3b.anchor.test.ts` 등 판정 메뉴 anchor | 표 ⑤ 간이 판정 — 사본 실행에서 통과(소수지분 행 시료가 없다). 소수지분 명부 행이 「배제」로 바뀌는 실측(§4.4)을 U7 또는 엔진 anchor에 1건 추가한다 |
| 바뀌지 않는 것 | `co-inherited-count-167-3-2-2.anchor.test.ts`(소수지분이 **다른** 주택), `article-89-2-coinherited-minority-d42.anchor.test.ts`, `co-inherited-residence-154-12-notice.anchor.test.ts` |

### 7.5 Pre-Do (수정 전에 실패를 확인할 것)

1. **E1**(엔진 직접): 현재 `multi_house_2`·applicable true다(probe1 실측). 기대값 none·새 타입으로 **실패**해야 한다.
2. **R1**(route): 현재 A+B+C 1,141,178,500 ≠ 582,598,500이므로 **실패**해야 한다. 라이브러리 anchor만으로는 route 배선을 증명하지 못하므로 이 anchor가 필요하다.

### 7.6 뮤테이션 확인

- Step 4.6 술어를 항상 false로 바꾼다 → E1~E4·E6·E13·R1~R3이 실패하는지 본다.
- count 술어와 Step 4.6 술어를 일부러 어긋나게 만든다 → 실패하는지 본다.
- 유추 분기(`multi-house-surcharge-exclusion.ts:600-616`의 `analogy` 참 경로 · `multi-house-surcharge.ts:540-549`·:562 `countedRightCount > 0` 갈래)에 throw를 넣는다 → 오케스트레이터 경유 anchor·route 테스트 전부가 통과하고 **L1만** 실패하는지 본다(V-2). L1은 leaf를 직접 부르므로 exclusion 쪽 throw에서는 실패하는 것이 정상이다.

---

## §8 세액 영향 (route probe 실측 · fallback 세율표)

- 「화면 현재」 = 지금 화면이 만드는 본문(selling 행에 공동상속 없음). 「API 현재」 = 같은 본문의 selling 행에 `isCoInherited: true`·`isLargestCoInheritedShareholder: false`를 덧붙인 현재 엔진. 「변경 뒤」 = `patch/` 사본(Step 4.6)에 같은 본문 — **세 열 모두 route 실측**(`route2` probe, 검토 2026-12-08).

| 시료 | 화면 현재 | API 현재 (유형 / 장특) | 변경 뒤 | 화면 현재 → 변경 뒤 |
|---|---:|---|---:|---:|
| A(소수지분)+B (유효 1) | 1,141,178,500 | 582,598,500 (none / 374,000,000) | 582,598,500 | −558,580,000 |
| **A+B+C** | 1,327,903,500 | **1,141,178,500** (multi_house_2 / 0) | **582,598,500** | −745,305,000 |
| **A+B+C+D** | 1,327,903,500 | **1,327,903,500** (multi_house_3plus / 0) | **582,598,500** | −745,305,000 |
| A+B+C (최대지분 true, 대조군) | 1,327,903,500 | 1,327,903,500 (multi_house_3plus 유효 3 / 0) | 1,327,903,500 | 0 |
| 2010 취득 A+B+C | 767,728,500 | 767,728,500 (multi_house_2 · applicable false(부칙 제14조①) / 0 · 과세표준 1,697,500,000) | 515,278,500 (장특 510,000,000 · 과세표준 1,187,500,000) | −252,450,000 |
| 2010 취득 A+B | 767,728,500 | 515,278,500 (none / 510,000,000) | 515,278,500 | −252,450,000 |
| 한시 유예 창 안(2024-06-01) A+B+C | 616,258,500 | 616,258,500 (multi_house_2 + suspended / 306,000,000) | 616,258,500 | 0 (표시만 바뀜) |

- API 현재 → 변경 뒤 차이(Step 4.6 단독 효과): A+B+C −558,580,000 · A+B+C+D −745,305,000 · 2010 A+B+C −252,450,000 · 나머지 0.
- 종전 계획의 기대값(A+B 실측값·비조정 대조군으로 잡은 값)은 사본 route 실측과 모두 일치했다(R1 582,598,500 · R2 582,598,500 · R3 515,278,500 · R4 1,327,903,500).
- 차이의 원인은 중과 가산(+20%p·+30%p)과 장특 374,000,000원(과세표준 1,697.5백만 → 1,323.5백만)이 함께 풀린 것이다.
- `totalTax`에는 지방소득세가 들어 있다.
- 구현 뒤 R1~R4로 실제 출력을 다시 확인한다.

---

## §9 미검증 (V-n)

| ID | 내용 | 확인 방법·시점 |
|---|---|---|
| V-1 | ~~영 §167의11③ 원문 키워드~~ — **해소**(검토 2026-12-08 실독, §1.3). 등록 뒤 `npm run verify:legal`만 남는다 | 커밋 1 |
| V-2 | 「P-06-V3 유추 분기는 오케스트레이터로 닿지 않는다」 — 코드 독해(C-2) + `patch/` 사본으로 관련 테스트 111파일 실행(실패는 V3~V3d·M1·C1뿐)까지 했다. throw 뮤테이션은 아직 | Do 직후 throw 뮤테이션(§7.6) |
| V-3 | 해석례 6건의 요지·일자. 이번 계획·검토에서는 원문을 다시 읽지 않았고 배경 문구와 p06-v3 노트 §3 표(:39-56)를 따랐다(일자 표기는 노트와 대조해 맞춤: 1188 2022.09.22. · 1035 2023.09.04. · 1175 2023.02.20. · 0806 2020.06.01. · 0566 2022.09.28. · 1407 2022.11.09. · 0852 2008.07.21.) | 상수에 넣을 때 노트 표와 다시 대조한다 |
| V-4 | ~~표 ⑤ 간이 판정이 바뀌는지~~ — **해소**(§4.4 실측: 소수지분 명부 행 surcharged → excluded, headline과 같은 함수) | — |
| V-5 | ~~`inherited_house_5years` 단언 테스트~~ — **해소**(§6: 사본 실행에서 깨지는 테스트 없음) | — |
| V-6 | 세액이 Supabase 운영 세율에서도 같은지(fallback 세율표 기준 실측) | 필요하면 운영 세율 대조 |
| V-7 | ~~selling 행 `toEqual` 전수 단언~~ — **해소**(§7.4) | — |
| V-8 | 이력 불러오기 실제 복원(`transfer-resume-entry.ts:171-177`) · 다건 편집 화면이 `HousesListSection`을 마운트하는지(`multi-transfer-property-payload.ts:157-165` 주석으로만 확인) | 브라우저(Playwright) 수동 확인 |
| V-9 | ~~1주택 판정 결과 불변~~ — **해소**(§2.5 `oh` probe: 1주택 route 응답 전체 diff 0건 · 3시료) | — |
| V-10 | 브라우저 수동 확인(폼 → 계산 → 결과, Network body `houses[selling]`) | UI 커밋 뒤. 미수행이면 보고에 적는다 → **완료(2026-12-08, §16.4)** |
| V-11 | `npx tsc --noEmit`을 이 계획 단계에서는 실행하지 않음(vitest는 `patch/` 사본으로 관련 범위만 실행) | Do 단계 |
| V-12 | 다른 주택 0 · 권리 2(A+분양권2)의 근거 표기. 축 공식은 §167의11③(각 1)을 고르지만 세대는 주택 0 + 권리 2다. 형제 `lowPriceSelfBasis`·`selfExclusionBasis`도 같은 축 공식이다. 결론(배제)은 같다 — 확인 필요 | Do에서 형제 규약을 따를지, 이 경우만 「§167의3②2호(§167의11③·§167의4④ 준용)」로 적을지 엔진 anchor E17과 함께 정한다(세액 영향 없음) |

---

## §10 사용자 결정 (O-n)

> 🔴 = **반드시 물어야 한다**(답 없이 진행하면 안 됨) · 🟢 = 권고안(기본안)으로 진행할 수 있다(다른 답이면 알려 주면 반영)

| ID | 구분 | 질문 | 권고안 |
|---|---|---|---|
| O-1 | 🔴 | **소수지분 지위를 「모름」으로 답했거나 값이 없을 때.** 엔진 규약(`count.ts:525`)은 `isLargestCoInheritedShareholder` 미제공을 소수지분으로 본다. 이번 변경으로 그 해석이 주택 수 불산입을 넘어 **중과 비적용 혜택까지** 준다(실측 E16: 미제공 A+B+C multi_house_2 → none). 메모리 정책 「모름 = 혜택 불성립 + 확인 필요」와 충돌한다. 명부 행(`HouseEntryEditor.tsx:188-194`)은 boolean 칩이고 OFF가 소수지분이라 양도 주택만 3지선다로 하면 두 칸의 모양이 갈린다 | (a)안. 화면은 「소수지분 상속인 / 소유자로 보는 상속인 / 모름」 3지선다(RadioCardGroup)로 하고, 미답이면 ⑧이 차단한다. 「모름」은 모름 표지 필드를 새로 둔다(선례 `decedentHouseholdUnconfirmed` — ⑫ `transfer-tax-schema-sub.ts:258`·⑭ route :97 옆·`HouseInfo`). 엔진은 표지가 있는 selling 행을 **산입·중과**하고 확인 필요 1건을 싣는다. API 직접 호출에서 값이 없는 경우는 기존 계약(미제공 = 소수지분)을 유지해 count와 술어 하나를 지킨다. 대안 (b): 행과 같은 boolean 토글+칩(미응답 = 소수지분) — 칩을 켜지 않은 사용자가 조용히 배제를 받는다. 대안 (c): 3지선다는 두되 새 엔진 필드 없이 ④가 「모름」을 `isLargestCoInheritedShareholder: true`(소유자로 봄 = 불성립)로 보내고 위젯 정적 안내로 확인 필요를 알린다 — 14지점 변경이 가장 적지만 결과 화면에는 확인 필요가 나오지 않는다 |
| O-2 | 🟢 | 화면에 입력 칸을 열지, 어디에 둘지 | 연다. `sellingHouseExclusion` 묶음 + `HousesListSection` 한 번 마운트(D-7). 계산기와 중과 판정 메뉴에 함께 열리고 1주택 메뉴에는 열지 않는다 |
| O-3 | 🟢 | 상속개시일 뒤 매입한 지분(0566 — 중과)을 입력 칸으로 받을지 | 칸을 만들지 않는다. 위젯 정적 안내 1줄 + 엔진 고정 확인 필요 1건(D-10). 칸 정의는 「양도하는 지분이 상속받은 지분」이다. 칸이 필요하면 별도 PR(14지점 전체) |
| O-4 | 🟢 | 한시 유예 창(2022.5.10.~2026.5.9.) 안 양도의 표시가 「한시 유예」에서 「소수지분 양도 비적용」으로 바뀐다(세액 같음, 2024-06-01 실측 616,258,500) | 새 사유를 우선한다(D-1). 법적 근거가 있는 배제가 유예보다 정확한 설명이다 |
| O-5 | 🟢 | 노출·전송할 자산 종류: `housing`만인지, 재개발 완공 APT(`redevelopment_apt`)까지인지 | 이번에는 `housing`만 한다. 완공 APT 상속 소수지분은 남은 한계로 적는다. 입주권·분양권 양도는 범위 밖(D-6) |
| O-6 | 🟢 | P-06-V3 유추 분기(`HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_*`·`houseRightOtherHouseAnalogyBasis`·`DUTY_PERIOD_PENDING_WARNING_HOUSE_RIGHT_ONE_EACH`·`analogy`·`basisFor`·`otherAnalogy`)가 오케스트레이터로 닿지 않게 될 때 삭제할지. 직전 PR #4105가 사용자 결정 (가)로 넣은 코드다 | 이번 PR에서는 삭제하지 않는다. leaf 쪽은 L1로 문구를 고정하고, 오케스트레이터 쪽 두 분기(:540-549·:562)는 anchor 없이 남는다는 사실을 notes §4에 적는다. 뮤테이션(V-2)으로 dead를 확정한 뒤 따로 결정한다 → **사용자 결정 2026-12-08 「#4122로 실행되지 않게 된 기존 분기 지워」 — §16에서 삭제** |

- **사용자 결정 (2026-12-08): O-1 = (a)** — 3지선다 RadioCardGroup 「소수지분 상속인 / 소유자로 보는 상속인 / 모름」, 미답이면 ⑧ 차단. 「모름」은 새 모름 표지 필드(HouseInfo·⑫·⑭ — 선례 `decedentHouseholdUnconfirmed`)로 보내고 엔진은 그 주택을 산입·중과하면서 확인 필요 1건을 싣는다. API 직접 호출에서 값이 없으면 기존 계약(미제공 = 소수지분)을 유지한다. O-2~O-6은 권고안 확정. 마커 `MHS2612-COINH`.

- 검토에서 뺀 항목(사용자 결정이 아니라 「가」 결정의 귀결): 종전 O-7(P-06-V3 시료 정합 방식 — §4.5 실측으로 확정, UI가 제안한 1호·12호 시료 이동은 C-2대로 닿지 않음) · 종전 O-8(상속 5년 이내 사유 이름 변경 — 결론 같음, 깨지는 기존 테스트 없음 → §6으로 옮김).

---

## §11 커밋 순서 (엔진 → UI, 한 브랜치)

> O-1 답을 받은 뒤 시작한다. O-1이 (a)이면 모름 표지 필드를 커밋 2에 넣는다(엔진 타입·⑫·⑭).

1. **커밋 1 — 근거 상수·manifest (엔진)**
   - `legal-codes/surcharge-co-inherited-self.ts` + barrel(`legal-codes.ts`) + **`coverage-collect.ts` 수집 등록**(§4.1)
   - `additions-transfer-decree-surcharge.ts` 규칙 3개(§167의11③ 키워드는 §1.3 실독 문언)
   - verify: `npm run verify:legal` · `npx vitest run __tests__/lib/legal-verification-coverage-complete.test.ts __tests__/lib/legal-coverage-module-enumeration.anchor.test.ts __tests__/lib/legal-codes-namespace-export.test.ts`
2. **커밋 2 — Step 4.6 엔진 + anchor (엔진)**
   - Pre-Do: E1·R1 실패 확인(§7.5)
   - 술어 파일, `count.ts:535` 술어 교체, `types` union 1줄, 오케스트레이터 Step 4.6, `EXCLUSION_REASON_LABEL` 키 1개(C-5 — tsc 가드)
   - E1~E18·L1·R1~R4 · 표 ⑤ 소수지분 명부 행 1건(§7.4)
   - V3~V3d 바꿔 쓰기, p06v3 UI 테스트 M1·C1 단언 갱신
   - (O-1 (a)) 모름 표지 `HouseInfo`·⑫ `transfer-tax-schema-sub.ts`·⑭ `transfer-route-multi-house.ts`
   - 뮤테이션 3종(§7.6)
   - verify: `npx tsc --noEmit` · `npx vitest run __tests__/tax-engine/multi-house-surcharge __tests__/calc __tests__/api __tests__/lib/calc` · `npm run test:transfer`
3. **커밋 3 — 화면 입력 (UI ①④⑤⑧ + 맞바꾸기)**
   - ① 폼 타입
   - `house-count-inputs-scope.ts` 술어
   - `lib/calc/selling-co-inherited.ts` + ④ 1줄
   - 위젯 + `HousesListSection` 마운트
   - ⑧ leaf(O-1 (a))
   - `swap-selling-house.ts` 대응표·게이트
   - p06v3 UI 테스트 주석·`coInheritSelling` 헬퍼를 폼 경로로 교체, `swap-selling-house-p08.test.ts:219-223`([50-4]) 반전
   - ⚠️ 이 커밋만으로도 화면 A+B 결과가 바뀐다(§2.5 마지막 항목) — U2와 route anchor로 그 변화를 단언한다
   - U1~U7
   - verify: tsc · `npx vitest run __tests__/calc __tests__/lib/calc __tests__/components` · `ui-engine-sync-checker`(14지점)
4. **커밋 4 — E2E·문서**
   - U8 E2E
   - `notes/p06-v3-ruling-search.md` §4·§5 갱신
   - `transfer-multi-house-input.engine.design.md` 타입 목록 1줄
   - 브라우저 수동 확인(V-8·V-10): Network body `houses[selling].isCoInherited` 확인. 수행하지 못했으면 보고에 적는다.

---

## §12 검토·정정 기록 (2026-12-08)

방법: 계획서의 file:line 인용을 실제 파일로 전수 대조하고, 동작·수치 주장은 throwaway probe로 쟀다. 「변경 뒤」는 Step 4.6을 넣은 오케스트레이터 **사본**(`patch/mhs-patched.ts`)을 vitest 모듈 해석으로 끼워 넣어 저장소 테스트·route를 그대로 돌려 쟀다(저장소 파일 수정 없음). 법령은 KoreanLaw MCP로 영 §167의3·§167의4·§167의10·§167의11 현행(공포 2026.12.1. · 시행 2026.12.3.) 본문을 읽었다.

| # | 정정 | 위치 |
|---|---|---|
| 1 | 영 §167의11③·§167의4④ 원문을 실독해 적고 V-1 해소. §167의11③ 키워드는 §167의4④와 뒤 절반이 같아 앞머리까지 포함하도록 했다 | §1.3 · §4.3 · §9 |
| 2 | 새 legal-codes 파일은 상위 barrel만으로 수집되지 않는다 — `coverage-collect.ts` 등록 누락(F-39 게이트 실패 원인)을 추가했다. 커버리지 게이트가 조 단위라 manifest 규칙은 개정 감지용이라는 점도 적었다 | §4.1 · §4.3 · §5.4 · §11 |
| 3 | 다른 경로 영향을 9시료·필터 없이 다시 쟀다(1주택 route 포함). 비과세·§89② 변화 0건, 화면 배선만으로도 A+B 결과가 바뀐다는 사실을 추가했다 | §2.5 · §6 · §8 · §11 |
| 4 | 맞바꾸기: `SAME_NAME_EXCLUSION_KEYS`에 넣으면서 게이트를 건다는 모순을 고쳤다(목록에 넣지 않고 게이트 있는 spread · 처분 `"carried"`) | D-8 · §5.3 |
| 5 | P-06-V3 정합을 사본으로 실측했다(ms41 V3~V3d 4건 · p06v3 M1·C1만 실패, 경고 전부 사라짐). leaf L1로 고정할 수 없는 오케스트레이터 분기 2개를 명시했다 | C-2 · §4.5 · §7.1 · §7.6 · O-6 |
| 6 | 표 ⑤ 간이 판정(V-4)·상속 5년 사유 이름(V-5)·`toEqual` 전수(V-7)·1주택 route(V-9)를 실측·확인으로 해소했다 | §4.4 · §6 · §7.4 · §9 |
| 7 | 케이스 누락 추가: E17(A+분양권2 — 현재 중과 → 배제, 근거 표기 V-12) · E18(A+분양권1) · E16 현재값 · E14 시료 구성 주의 · 겸용주택 경로 | §4.2 · §6 · §7.1 · §9 |
| 8 | §10에서 사용자 결정이 아닌 O-7·O-8을 뺐다. O-1에 대안 (c)와 실측(E16)을 보탰다 | §10 |
| 9 | 인용 줄 번호 정정: `exclusion.ts` analogy :601→:602 · 2주택 블록 :563 · `EXCLUDED_REASON_LABEL` :44 · field-catalog hint :121 · HouseEntryEditor :193 · judgment-menu-flags :32-35 · validate-step1·Step2·Step3 전체 경로 · p08 [50-4] :219-223 · 조심2008부0852 일자 | 해당 절 |

## §13 Do 기록 — 엔진 단계 (2026-12-08 · MHS2612-COINH)

- 구현: 술어 `lib/tax-engine/multi-house-surcharge-co-inherited-self.ts`(`isCoInheritedMinorShare`·`isCoInheritedShareStatusUnconfirmed`·`coInheritedSelfBasis`), count 술어 교체, Step 4.6, `ExclusionReason` + `EXCLUSION_REASON_LABEL` 키, ⑫ Zod·⑭ route의 모름 표지 `coInheritedShareStatusUnconfirmed`(O-1 (a)).
- O-1 (a) 엔진 규약: 모름 표지는 `isLargestCoInheritedShareholder`가 비어 있을 때만 의미(답이 있으면 그 답이 우선 — `decedentHouseholdUnconfirmed` 선례). 표지가 있으면 count가 그 행을 산입하고 확인 필요 1건(`CO_INHERITED_SHARE_STATUS_UNCONFIRMED_NOTICE`), Step 4.6은 서지 않는다(중과 유지). 값이 모두 없으면 기존 계약(미제공 = 소수지분).
- V-12 결정: 다른 주택 0 · 권리 2(E17)는 형제 규약(`selfExclusionBasis`)대로 「주택·권리 각 1」(§167의11③) 근거로 적는다. 세액 영향 없음.
- V-2 실측(throw 뮤테이션): `determineSurchargeExclusion`의 유추 두 갈래(basisFor·otherHouseExcluded) → **L1만 실패**, 오케스트레이터 `otherAnalogy` 분기(:569~) throw → 실패 테스트 0건(도달 불가 코드 확정, O-6대로 삭제하지 않음).
- 뮤테이션: Step 4.6 끄기 → E1~E4·E6·E7·E9·E13·E15~E17·R1~R3 실패. count와 Step 4.6이 같은 술어라 어긋난 술어는 E16a만 잡는다.
- 정정: ms41 V3~V3d·p06v3 M1·C1은 새 사유 하나 + 매입 지분 확인 필요 1건으로 바꿨다(V3d는 중과에서 배제로, 미입력 경고 소멸 — 계획 §4.5 예측과 일치). R1~R4 세액은 계획 §8 수치와 원 단위로 일치했고, 피상속인 취득일은 상속개시일 하루 전(`decedentAcquisitionDate`)을 썼다.

## §14 Do 기록 — UI 단계 (2026-12-08 · MHS2612-COINH)

- 구현: ① `sellingHouseExclusion`에 `isCoInherited`·`coInheritedShareAnswer`("minor"|"owner"|"unknown") 2필드 · ④ `lib/calc/selling-co-inherited.ts`(`sellingCoInheritedFactScope`·`sellingCoInheritedVisible`·`sellingCoInheritedPayload`·`collectSellingCoInheritedIssues`) + `transfer-tax-api-houses.ts` 양도 행 spread 1줄 · ⑤ `SellingHouseCoInheritedSection`(ToggleCard + RadioCardGroup 3지선다 + 정적 안내 2줄)을 `HousesListSection`의 `SellingHouseExclusionSection` 바로 앞에 한 번 마운트 · ⑧ 계산기 `collectStep1Issues`·판정 `validateAllSurchargeSteps` 두 곳에서 같은 leaf 호출(판정은 `withDerivedHouseCount`) · 맞바꾸기 · §155⑲ 문구 상수화(`CO_INHERITED_155_19_NOTICE`, 행 편집기와 공유).
- ②③: `sellingHouseExclusion`은 optional 묶음이라 initial·normalize·마이그레이션 변경 없음(키가 없으면 「공동상속 아님」). ⑥ 사이드바 변경 없음. ⑦ 라벨·확인 필요는 엔진 커밋이 이미 넣었고 p06v3 UI 테스트 M1·C1이 판정·계산기 결과 컴포넌트 표시를 고정한다. ⑨⑩⑪ 해당 없음, ⑫⑭는 엔진 단계, ⑬ 본문 spread 변경 없음.
- 계획과 다르게 한 곳(정정 기록):
  1. **키 이름**(D-8): 양도 주택 칸은 행의 두 boolean이 아니라 `isCoInherited` + 3지선다 `coInheritedShareAnswer`다. 「모름」이 boolean 쌍으로 표현되지 않고(미답과 구분 불가) 사용자 결정 O-1 (a)가 3지선다이기 때문이다. ④가 변환한다(minor → `isLargest false` · owner → `true` · unknown → `coInheritedShareStatusUnconfirmed true`). 맞바꾸기는 `SAME_NAME_EXCLUSION_KEYS`에 넣지 않고(이름이 다르다) 게이트 있는 spread로 옮긴다 — 행 → 양도는 행 미답 최대지분을 소수지분(엔진 계약)으로, 양도 → 행은 「모름」만 비우고 고지한다.
  2. **술어 위치**(D-9): `house-count-inputs-scope.ts`가 아니라 새 leaf `lib/calc/selling-co-inherited.ts`에 둔다(그 파일을 import해 순환 없이 `housingPlusRightsOfForm` 재사용).
  3. **④ 범위**: 사실 범위(`sellingCoInheritedFactScope`)만 본다 — 주택+권리 수 ≥ 2는 ⑤·⑧만 더한다. 형제 `selling-house-12ho-9ho.ts`의 규약이고, 유효 주택 수 ≤ 1이면 엔진 Step 3이 먼저 끝내므로 주택 수가 줄어 칸이 숨은 뒤 남은 값은 세액에 닿지 않는다.
  4. **수유자 행 맞바꾸기**: 값은 그대로 옮긴다(왕복 보존 SW-1). ④가 수유자면 싣지 않고 엔진도 읽지 않는다.
- 남은 확인: 다건 편집 화면이 `HousesListSection`을 마운트하는지·이력 복원(V-8)·브라우저 수동 확인(V-10)은 이 단계에서 수행하지 못했다. → **정정(2026-12-08, §16.4)**: 브라우저 확인 완료(2026-12-08 Playwright — 이력 복원 단건 minor/unknown·다건, 판정 메뉴 노출/⑧ 차단/3답/계산기 인계 582,598,500/1주택 메뉴 미노출 — 결함 0, 미확인: 다건 「이력에서 불러오기」 모달 편입).

## §15 보완 기록 — 검증자 결함 7건 (2026-12-08 · MHS2612-COINH)

| # | 결함 | 재현 | 처리 |
|---|---|---|---|
| 1 | `npm run verify:legal` 라이브 판정 없음 | `--id`로 새 규칙 3건만 돌림 → 3건 모두 ERR 「법령 검색 실패」. 원인 probe(`searchLaw` 직접 호출): `ConnectTimeoutError` www.law.go.kr:443 · `curl https://www.law.go.kr/` 15초 타임아웃(같은 셸에서 npm 레지스트리는 200) → **법제처 API 접속 장애**(키워드 불일치 FAIL이 아님) | 코드 변경 없음. 키워드는 KoreanLaw MCP 원문 대조(§1.3)까지만 확인된 상태로 남는다 — 접속이 되는 환경에서 `npm run verify:legal -- --id TRANSFER_DECREE.CO_INHERITED_COUNT_167_3_2_2HO` · `-- --id 167_3_2_REFERENCE_167_1`(2건)을 다시 돌려야 한다 → **정정(2026-12-08, §16.4)**: verify:legal 새 규칙 3건 PASS(2026-12-08, 법제처 현행 MST 292131 원문) |
| 2 | 브라우저 확인·E2E 없음 | — | U8 E2E `e2e/transfer-selling-co-inherited-minority.spec.ts` 3건 추가 · 로컬 Playwright(headless, `E2E_PORT=3147`) 3건 통과: E1 단건 칸 → 「소수지분 상속인」 → 요청 본문 양도 행 `isCoInherited true`·`isLargestCoInheritedShareholder false` → totalTax 582,598,500 · 결과 라벨 표시 / E1+ 칸 끔 → 본문에 키 없음 · 1,327,903,500 / E2 **다건 편집 화면**에서 같은 칸 1개 노출 → 합산 본문 양도 행에 같은 키 · totalTax 582,598,500(V-8 다건 마운트 해소). 이력 복원(V-8 앞 절반)은 하지 않았다. 사람이 직접 한 수동 확인이 아니다 → **정정(2026-12-08, §16.4)**: 브라우저 확인 완료(2026-12-08 Playwright — 이력 복원 단건 minor/unknown·다건, 판정 메뉴 노출/⑧ 차단/3답/계산기 인계 582,598,500/1주택 메뉴 미노출 — 결함 0, 미확인: 다건 「이력에서 불러오기」 모달 편입) |
| 3 | 도달 불가 코드·미작성 anchor | 코드 확인 | O-6대로 삭제하지 않고 `multi-house-surcharge.ts`의 `otherAnalogy`·의무기간 경고 선택 두 곳에 「도달 불가 · 알려진 한계」 주석. E14(1호 겹침 — `region: "non_capital"` legacy + fallback 조정으로 시료 성립, Step 4.5 `low_price_local_house`가 먼저 · 매입 지분 확인 필요 없음) · T5(표 ⑤ 소수지분 명부 행 → 행 판정 none·새 사유 / h3 행·headline multi_house_2 · 최대지분 대조군 3plus) · MU(겸용주택 양도 소수지분 → 새 사유 · 대조군 3plus · 세액 감소) anchor 추가 |
| 4 | Step 4.6 detail 「장기보유특별공제 적용」 고정 | 코드 확인 — 보유기간과 무관한 고정 템플릿(§4.2 제안 문구 그대로) | 「법 §104⑦ 세율 비적용 · **중과에 따른 장기보유특별공제 배제 없음**」으로 바꿨다(공제액은 보유기간이 정한다 — 조건 없이 맞는 표현). §4.2 제안 문구는 이 문구로 대체한다. anchor E1′ |
| 5 | 3지선다에 지위 판정 기준 시점 없음 | 사전-2020-법규재산-0566 회신 원문 KoreanLaw MCP 재조회: 「공동상속주택의 소유자 판정은 상속개시일을 기준으로 하는 것」 확인 | 선택지 minor·owner 설명에 「상속개시일 현재 상속지분」, 정적 안내(`CO_INHERITED_PURCHASED_SHARE_NOTICE`)에 「상속개시일 현재 상속지분으로 판정 — 상속 뒤 매입으로 지금 지분이 가장 커졌어도 지위 판정에 넣지 않음」. 명부 행 「본인이 최대지분 상속인」은 이미 「최대지분 판정 기준일은 상속개시일」 문장이 있어(`HouseEntryEditor.tsx` 안내 문단 · `field-catalog-houses.ts` hint) 바꾸지 않았다. 세액 로직 변경 없음 |
| 6 | leaf 유추 문구(basis·label) 무방비 | 뮤테이션 재현 계획대로 | L1을 소송(detail 전문)·부득이·10호 3갈래로 넓히고 L1d에 오케스트레이터 쪽 상수 문자열을 고정. 뮤테이션: `labelFor` 유추 라벨 → 「2주택 중과배제」, `basisFor` 유추 갈래 → 일반 근거 — 둘 다 L1·L1b 실패(종전 0건). 10호 갈래는 `HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_LABEL`을 직접 써 L1c가 지킨다 |
| 7 | P5·U1의 D2 시료가 실제로는 토지 | 뮤테이션 재현(`!effectiveBuildingCauseMix(primary) &&` → `true &&`): 보완 전 통과 | P5·U1에 D2 시료(`hasSeperateLandAcquisitionDate` · `landCauseHost: "inheritance"` · `landAcquisitionCause: "purchase"`)를 넣고 토지 시료는 「주택 아님」 행으로 분리 · U1에 D2 불성립 대조군(토지도 상속 → 열림). 같은 뮤테이션에서 P5·U1 실패 확인 |

## §16 O-6 후속 — 도달 불가 분기 삭제 (사용자 결정 2026-12-08 · MHS2612-COINH)

사용자 결정: 「#4122로 실행되지 않게 된 기존 분기 지워」. P-06-V3(#4105)의 「주택·권리 각 1개 세대 다른 주택 경로 2주택 조문 유추」 분기를 삭제한다. 삭제 전에 갈래별로 도달 불가를 증명했다(코드 독해 + throw 뮤테이션 + 격자 probe).
**정정(16.5 검토 반영)**: (a) 오케스트레이터 `otherAnalogy`는 sellingHouseId가 houses에 없는 엔진 직접 호출에서 **도달 가능**이라 삭제하지 않았다(복원). 삭제는 (b)~(e) 중 (a)가 쓰지 않는 것만이다.

### 16.1 도달 불가 증명

**진입 조건(코드 독해 — 양도 주택이 houses에 있을 때만 성립. 없을 때는 16.5).** 유추 갈래는 모두 「산입 권리 수 `countedRightCount` > 0 · 유효 주택 수 = 2 · 양도 주택이 아닌 **다른 주택이 주택 수에 든 채**」를 요건으로 한다. 유효 주택 수 = (주택 수에 든 주택 수) + (산입 권리 수) − (혼인 차감분)이므로, 권리 ≥ 1이고 유효 2이면 주택 수에 든 주택은 많아야 1채다. 그 1채가 다른 주택이면 양도 주택은 주택 수에서 빠져 있어야 한다(양도 주택이 산입되면 다른 주택이 주택 수에 들 자리가 없다). 혼인 차감(`multi-house-surcharge-marriage-subtraction.ts:314`)은 `h.id !== sellingHouseId`만 골라 양도 주택을 빼지 못한다. 혼인 차감된 권리도 `countedRightCount`에서 빠진다(`multi-house-surcharge.ts:352`). 격자 probe에는 혼인 축이 없었고, 이 부분은 코드 독해 근거다. 양도 주택이 주택 수에서 빠지는 사유는 `countEffectiveHouses`(`multi-house-surcharge-count.ts:498~`)의 4종뿐이고, 사유마다 앞 단계가 먼저 반환한다.

| count 사유 | 먼저 반환하는 곳 |
|---|---|
| 공동상속 소수지분(`co_inherited_minor_share`) | Step 4.6(`multi-house-surcharge.ts` — #4122) |
| 1호 지방 저가(`low_price_local_*`) | Step 4.5(같은 술어 `resolveLowPriceLocalHouse`) · 비조정이면 Step 4가 먼저 |
| 12호 가·나목 소형 신축(`small_new_house`) | `determineSurchargeExclusion`의 양도 주택 자기 배제(`isSmallNewHouseSpecial`, `effectiveHouseCount >= 2 && sellingHouse` 블록) |
| 12호 다·라목 세컨드홈(`population_decline_second_home`) | 같은 블록(`resolvePopulationDeclineSecondHome(...)?.qualifies`) |

| 갈래 | 위치(삭제 전) | 결과 |
|---|---|---|
| (a) 오케스트레이터 `otherAnalogy` 참(부득이 기준시가 미입력 경고 근거 · NOTICE) | `multi-house-surcharge.ts` `otherAnalogy` | **도달 가능 — 삭제 안 함**(16.5). 양도 주택이 houses에 있으면 unreachable이지만, 이 블록은 sellingHouse를 요구하지 않는다 |
| (b) 오케스트레이터 의무기간 경고 `_HOUSE_RIGHT_ONE_EACH` 선택(`countedRightCount > 0`) | 같은 파일 `only_general_two_house` 경고 | unreachable — `only_general_two_house`는 `multi-house-surcharge-exclusion.ts`의 `effectiveHouseCount === 2 && sellingHouse` 블록에서만 만들어지므로 양도 주택이 houses에 없으면 애초에 닿지 않는다 |
| (c) `determineSurchargeExclusion`의 `analogy`(basisFor·labelFor·otherHouseExcluded·`only_general_two_house` detail) | `multi-house-surcharge-exclusion.ts` | unreachable — 호출자는 오케스트레이터뿐(lib·app·components grep). leaf를 직접 부르는 테스트 중 이 갈래에 닿는 것은 L1·L1b·L1c뿐이다(나머지 p04·e14ef·e14abc·g1-followups·155-15ho-count-e14는 `excludedHouseIds`가 빈 집합). throw 뮤테이션 범위에 `__tests__/tax-engine/transfer`는 없었고, 삭제 뒤 `npm run test:transfer` 통과로 갈음했다. 같은 `sellingHouse` 게이트 안이다 |
| (d) 그룹 배제의 `DUTY_PERIOD_PENDING_WARNING_HOUSE_RIGHT_ONE_EACH` 정의 | `multi-house-surcharge-group-exclusion.ts` | (b)(c)만 쓰던 상수 → 고아 |
| (e) 술어를 공유하는 곳 | `houseRightOtherHouseAnalogyBasis`·`HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_LABEL`·`_NOTICE`(`surcharge-exclusion-basis.ts`) · `MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_EXCLUSION_ITEMS` | `_LABEL`만 (c) 전용 → 고아·삭제. `houseRightOtherHouseAnalogyBasis`·`_NOTICE`·`HOUSE_RIGHT_ONE_EACH_EXCLUSION_ITEMS`는 (a)가 써서 **복원**(16.5). 화면 컴포넌트·판정 메뉴 narrative는 참조하지 않는다(components·app grep 0건) |

**throw 뮤테이션(실측).** (a)(b)(c) 진입 지점에 distinct 메시지로 throw를 넣고 `__tests__/tax-engine/multi-house-surcharge __tests__/calc __tests__/api __tests__/lib/calc`(2036 파일)를 돌렸다 → 실패 3건 모두 `co-inherited-self-minority-surcharge.anchor` L1·L1b·L1c(leaf 직접 호출 — 가짜 `excludedHouseIds`로 만든 상태)뿐이고 (a)(b) 실패 0건. 오케스트레이터 경유 테스트(ms41 V3~V3f · p06v3 UI M1~C2 포함)는 한 건도 닿지 않았다.

**격자 probe(실측).** 엔진 직접 호출 77,699건: 주택 1~3채 × 권리 0~2(주택+권리 ≥ 2) × 주택별 속성 14종(일반 · 소수지분 isLargest false/미지정/true · 「모름」 표지 · 1호 지방 저가 · 12호 가·나 소형 신축 · 12호 다·라 세컨드홈(가상 조정지역) · 부득이 기준시가 입력/미입력 · 소송 · 의무기간 미충족 임대 · 상속 5년 · 9호 1억 이하) × 양도 주택 위치(모든 행을 한 번씩 — 표 ⑤ 행 판정이 같은 함수에 행 k를 양도 주택으로 넣어 부르는 것과 같다) × 양도일 3종(2023-06-01·2024-06-01 — 둘 다 한시 유예 창 2022.5.10.~2026.5.9. **안** · 2026-08-01 — 창 밖. 종전 「창 안 2023-06-01 · 밖 2024-06-01」은 오기). 유예 적용 여부는 날짜가 아니라 넘긴 규칙 데이터(`__tests__/tax-engine/_helpers/multi-house-mock.ts`의 `suspensionNone`/`suspensionActive`)가 정한다. → **확인(2026-12-08 · 삭제 전 probe 원본을 작업 에이전트 기록에서 복원)**: 양도일과 데이터를 짝지어 넘겼다 — 2023-06-01 → `suspensionActive`(유예 켬 · `multi_house_2`·`multi_house_3plus` · 2026-05-09까지), 2024-06-01 → `suspensionNone`, 2026-08-01 → `suspensionNone`. 즉 유예가 켜진 시료는 2023-06-01 한 종이고, 2024-06-01은 창 안 날짜지만 유예 데이터를 끈 시료다(유예 켬·끔이 모두 격자에 있다). 그 밖 probe 조건: 규칙 `defaultRules` · 조정 이력 `mockRegulatedHistory` + 강릉(51150) 가상 지정(2025-01-01~) · 조정 fallback `true` · `gracePeriod` 없음. 네 실행(삭제 전 base · 삭제 후 · (a)(b)(c) throw 뮤테이션 · 양성 대조)은 같은 probe 파일로 돌렸고(그사이 수정 없음) 출력은 각각 77,699행이다. 같은 격자에 갈래 (a)(b)(c) throw를 넣어 돌렸더니 throw 0건. 양성 대조: 도달 가능한 `:449`(`DUTY_PERIOD_PENDING_WARNING_HOUSE_RIGHT` 선택)에 throw를 넣으면 같은 격자에서 2,232건 던졌다 — probe가 갈래에 닿는 시료를 포함한다.

### 16.2 삭제 내역

- `multi-house-surcharge.ts`: `_ONE_EACH` 선택 삭제 · import·재export 정리. (`otherAnalogy`·`excludedIds`·NOTICE 경고는 한 번 지웠다가 16.5로 **복원**.)
- `multi-house-surcharge-exclusion.ts`: `analogy`·`otherHouseExcluded` 삭제, `basisFor`·`labelFor`·`only_general_two_house` detail은 비유추 갈래만 남김 · `warnings?` 주석 정리 · import 4건 삭제.
- `multi-house-surcharge-group-exclusion.ts`: `DUTY_PERIOD_PENDING_WARNING_HOUSE_RIGHT_ONE_EACH`·import 삭제.
- `surcharge-exclusion-basis.ts`: `HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_LABEL` 삭제. `houseRightOtherHouseAnalogyBasis`·`_NOTICE`는 16.5로 복원(인자 없는 호출은 (b)(c)만 했으므로 `twoHouseClause`를 필수로 바꿨다 — (a) 출력 동일).
- `legal-codes/transfer-house.ts`: `MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_EXCLUSION_ITEMS`는 16.5로 복원(이 상수를 근거로 한 manifest 규칙은 없다 — 주석에만 언급).
- manifest `TRANSFER_DECREE.TWO_HOUSE_ONLY_GENERAL_10HO`는 **남긴다**: 상수 `TWO_HOUSE_ONLY_GENERAL`을 2주택 본래 배제 문구(`only_general_two_house`·`surcharge-tax-incentive-house-link.ts`)가 계속 쓴다. 주석만 정정.
- 테스트: L1·L1b·L1c·L1d(leaf 직접 호출 · 상수 문자열 고정) 삭제 — 모두 (b)(c) 갈래용이라 (a) 복원과 무관(종전에도 (a) anchor는 없었다). (a)는 ms41 [V3g]를 새로 둔다(16.5). ms41 V3~V3f · p06v3 UI M1~C2는 남기고 NOTICE 상수 단언을 「경고·상세·화면에 `유추` 문구 없음」 문자열 단언으로 바꿨다 — 형제 안전망(V3e 2주택 다른 주택 문구, V3f 1+1 양도 주택 자기 배제 §167의11 호, 새 사유 하나 + 매입 지분 확인 필요, 공동상속 Step 4.6 E-시리즈)은 그대로다.

### 16.3 행동 불변

삭제 전(HEAD 55eebe92b)·후 같은 격자(77,699건)에서 `determineMultiHouseSurcharge` 결과 객체 전체(surchargeApplicable · surchargeType · exclusionReasons type/detail · warnings · effectiveHouseCount · 그 밖 모든 필드)의 JSON 해시를 비교 → 차이 0건. **단 이 격자는 양도 주택이 늘 houses에 있었다** — sellingHouseId가 houses에 없는 입력에서는 (a) 삭제로 출력이 달라졌다(16.5). (a) 복원 뒤 최종 행동 대조는 16.5. 검증: tsc 0 · 바꾼 파일 eslint ✖ 0 · `npx vitest run __tests__/tax-engine/multi-house-surcharge __tests__/calc __tests__/api __tests__/lib` 2183 파일 통과 · `npm run test:transfer` 2219 파일 통과.

### 16.4 §13~§15 「미완」 기록 정정

- verify:legal: verify:legal 새 규칙 3건 PASS(2026-12-08, 법제처 현행 MST 292131 원문).
- 브라우저: 출처 — #4122 머지 뒤 같은 날 별도 세션 작업에서 로컬 dev 서버에 Playwright 스크립트로 확인(스크린샷은 세션 임시 폴더, 저장소 밖). 이 PR에서는 재실행하지 않았다. 브라우저 확인 완료(2026-12-08 Playwright — 이력 복원 단건 minor/unknown·다건, 판정 메뉴 노출/⑧ 차단/3답/계산기 인계 582,598,500/1주택 메뉴 미노출 — 결함 0, 미확인: 다건 「이력에서 불러오기」 모달 편입).

### 16.5 검토 반영 — (a) 도달 가능 반례 · 복원 (2026-12-08)

**반례(재현).** 엔진 직접 호출 `determineMultiHouseSurcharge`(regulated fallback true · 양도일 2026-08-01 · `suspensionNone`):
houses = [h2 — 서초(11650) · `isUnavoidableReason` · 취득 당시 기준시가 미입력] · presaleRights = [분양권 1개] · sellingHouseId = `rightX`(houses에 없음).

| 트리 | 결과 |
|---|---|
| base 55eebe92b | 유효 2 · `multi_house_2` · warnings 2건: 「…3억원 이하 중과배제(소득세법 시행령 §167의10①3호·소득세법 시행령 §167의10①10호 유추 — 소득세법 시행령 §167의11①에 대응 호 없음) 해당 여부를 판정하지 못했습니다」 + `HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_NOTICE` |
| 삭제 커밋 e03fe3550 | 같은 결론 · warnings 1건 「…(소득세법 시행령 §167의10①3호) 해당 여부를…」 — 근거 문구와 NOTICE가 달라졌다 |
| 이 보완(복원) | base와 같다 — anchor ms41 [V3g]이 warnings 배열 전체를 고정 |

**왜 닿는가(코드).** (a) 블록 진입은 `!isExcluded && effectiveHouseCount === 2`와 `undecidable`(부득이 + 취득 당시 기준시가 ≤ 0) 하나 이상뿐이고 sellingHouse를 요구하지 않는다. 양도 주택이 houses에 없으면 Step 2·4.5·4.6과 `determineSurchargeExclusion`의 자기 배제·2주택 블록(`effectiveHouseCount === 2 && sellingHouse`)이 모두 건너뛰어져 다른 주택 1채 + 권리 1로 유효 2가 된다. 16.1의 「양도 주택이 주택 수에서 빠져야 한다」 증명은 양도 주택이 houses에 있을 때만 맞다.

**(b)(c)는 그대로 도달 불가.** 둘 다 `effectiveHouseCount === 2 && sellingHouse` 블록 안(또는 그 블록만 만드는 `only_general_two_house`)이라 sellingHouseId 미존재 입력은 닿지 않는다. 실측: 같은 반례 꼴에서 다른 주택을 소송·부득이(기준시가 입력)·의무기간 전 임대로 바꾼 3시료 모두 base에서 배제 사유 없음 · 유추 문구 없음.

**처리.** 사용자 결정은 「#4122로 실행되지 않게 된 분기」 삭제다. (a)는 #4122 전후 모두 이 입력으로 닿으므로 대상이 아니다 → 복원(`otherAnalogy`·`excludedIds`·NOTICE 경고 · `houseRightOtherHouseAnalogyBasis` · `_NOTICE` · `HOUSE_RIGHT_ONE_EACH_EXCLUSION_ITEMS` · import). (b)~(e)의 나머지 삭제는 유지.

**route 도달성(독해 — 실측 아님).** (a)의 전제(부득이 행의 취득 당시 기준시가 미입력)는 Zod ⑫ `refineHouseExclusionInputs`(`lib/api/transfer-tax-schema-required-refines.ts:93-97`)가 400으로 막는다. 이 함수는 `refinePropertyRequiredInputs`(:569)가 부르고, 그것을 `transfer-tax-schema.ts:171`(`propertySchema` — 판정 메뉴 route `multi-house-surcharge-judgment/route.ts:18·:36`도 이 스키마)이 부른다. 서버에서 `isUnavoidableReason`을 엔진 행에 싣는 곳은 `lib/api/transfer-route-multi-house.ts:148`(Zod를 통과한 값을 옮기기만)뿐이다(app·lib grep). 따라서 route 수준에서 (a)는 **#4122 전부터** 닿지 않았고, #4122는 엔진 직접 호출 중 양도 주택이 houses에 있는 입력에서의 마지막 경로(소수지분 양도)를 닫았을 뿐이다. 같은 이유로 남은 부득이 미입력 경고 블록 전체(비유추 갈래 포함)도 route로는 닿지 않는 엔진 직접 호출 전용이다 — 언급만 하고 손대지 않는다(요청 범위 밖). 화면이 늘 selling 행과 sellingHouseId `selling`을 함께 보낸다는 점은 검토자 독해이고 이번에 다시 확인하지 않았다.

**최종 행동 대조(실측).** 엔진 직접 호출 격자 57,078건: 주택 1~3채 × 속성 9종(일반 · 부득이 미입력 · 부득이 입력 · 소송 · 의무기간 전 임대 · 소수지분 · 지방 저가(강릉 51150, 비수도권) · 상속 5년 · 9호 1억 이하) × 권리 0~2(주택+권리 ≥ 2) × sellingHouseId(각 행 + houses에 없는 `rightX`) × 양도일 3종(2023-06-01·2024-06-01·2026-08-01) × 유예 데이터 2종(`suspensionNone`·`suspensionActive`). 결과 객체 JSON 해시: base ↔ 이 보완 **차이 0건** · base ↔ 삭제 커밋 e03fe3550 차이 36건(전부 sellingHouseId `rightX` · 권리 1 · 부득이 미입력 행을 포함한 조합 — (a)뿐, (b)(c) 0건) · throw 0건. 세컨드홈(가상 조정지역 mock)은 이 격자에 넣지 않았다(12호 다·라 자기 배제는 양도 주택이 houses에 있어야 닿는다). 뮤테이션: `otherAnalogy`를 `false &&`로 끄면 [V3g] 실패.
