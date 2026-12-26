# 나중에 취득한 부수토지의 거주요건 · 함께 양도 겸용의 부수토지 비과세 — 설계서

작성 2026-12-26 · 브랜치 `fix/transfer-later-land-residence` (origin/master `5add2cb9a`) · 상태: 설계(미구현)

## 1. 범위

| 표시 | 내용 |
|---|---|
| (ㄱ) | 주택보다 나중에 취득한 부수토지는, 그 토지 취득 당시 조정대상지역이면 토지분에도 거주 2년이 필요하다. 거주는 토지 보유 중의 것만 센다. |
| (①) | 함께 양도에서 둘째 이후 겸용주택의 서브엔진이 첫 자산의 법정동코드·조정대상지역 값을 받는다. |
| (②) | 함께 양도 겸용의 토지 카드는 주택의 판정을 따라야 하는데 토지 카드 자기 날짜로 판정한다. |

(②)는 조사에서 확인한 방향(주택 미달인데 토지만 비과세)만이 아니라 **반대 방향(주택은 비과세인데 토지만 과세)** 도 있다(§4 A행, 실측).

성공 기준은 하나다. **같은 사실이면 함께 양도의 자산 결과 = 단건 결과.** 자산을 넣는 순서가 세액을 바꾸지 않는다.

### 비범위

- ③ 동일세대 증여 둘째 자산의 세대 질문
- 판정 메뉴(`lib/tax-engine/one-house/`의 메뉴 입력) — 토지 취득일 분리 입력이 없다. `__tests__/calc/one-house-rulings/cases/F250.json`은 `inexpressible` 그대로
- 부담부증여(G-3 게이트가 이미 제외)
- 증축으로 늘어난 부수토지(Q-4 a 유지), 재개발·재건축 증가 부수토지
- 기존 G-3 **보유요건**이 단서 1호·2호 나·다목·3호를 면제하지 않는 점(기존 쟁점 · 코드 읽기, 미실측)
- 토지 계약일 입력, 토지 조정대상지역 수동 토글

## 2. 규칙

등급: 명문 / 해석례 / 문언 / 유추 / 근거 없음. 「근거 없음」은 현행 동작을 유지한다.

| # | 규칙 | 등급 · 근거 |
|---|---|---|
| R1 | 나중 토지 + 토지 취득 당시 조정대상지역이면 토지분 거주 2년 | 해석례(재산세제과-1539, 국유지 불하 · 사전-2021-법규재산-1309가 적용). 일반 매매는 유추. 사용자 확정 |
| R2 | 거주는 토지 보유기간 중의 것만 | 해석례(재산22601-1802 · 부동산거래관리과-288) |
| R3 | 「취득 당시」는 그 토지의 취득시기(대금청산일·등기접수일·상속개시일·증여일) — 기존 `landAcquisitionDate` | 명문(법 §98·영 §162) |
| R4 | 토지 취득일이 2017.8.2. 이전이면 걸지 않는다. 주택이 그 전이어도 토지가 뒤이면 건다 | 앞은 유추(유리), 뒤는 해석례(1309) |
| R5 | 비조정 상태에서 나중에 산 토지에는 고유 거주요건이 없다 | 유추(1539 반대해석). 288의 문언은 지역을 가리지 않는 반대 신호(구법 사안) |
| R6 | 주택이 단서 1호·2호 나·다목·3호로 면제되면 토지도 면제 | 문언(「보유기간 및 거주기간의 제한을 받지 않는다」). 나중 토지 정면 회신 없음 |
| R7 | 2호 가목(수용)은 사업인정 고시일 전에 취득한 토지만 면제 | 명문 |
| R8 | 상생임대가 인정되면 토지분도 면제 | 간접 해석례(증가 부수토지). 따로 산 토지는 근거 없음 → 현행(면제) 유지 |
| R9 | 5호(계약금 지급일 무주택)는 나중 토지를 면제하지 않는다 | 유추(주택을 가진 뒤의 토지 계약은 무주택 요건 불성립 · 1309가 부칙 1호에 대해 같은 결론) |
| R10 | 삭제 전 4호·장기저당(§155의2) 거주 면제는 토지에도 그대로 | 근거 없음 → 현행 유지 |
| R11 | 상속·증여로 나중에 취득한 토지에도 적용, 기준일은 그 토지 취득일 | 유추(1539는 유상취득) → 확인 필요 고지. **동일세대로 확인되면 §9가 우선** |
| R12 | 직접 입력 개월: `min(거주, 토지 보유 개월)` · 충족 처리하면 확인 필요 고지 | 선례(4289 Q-5-1 b) |
| R13 | 제외된 토지분은 12억 안분 없이 전액 과세 · 915 산식 미적용 | 선례(G-3) |
| R14 | 토지분 세율·장기보유특별공제는 현행 규칙 그대로(표2 대상은 자산 단위, 거주분 연수는 토지 보유 중 거주) | 선례(G-3·4289). 새 결정 없음 |
| R15 | 주택이 거주요건 미달이면 딸린 토지도 과세 | 법문 해석(직접 회신 없음) |
| R16 | 토지를 먼저 취득했으면 거주요건·단서의 판정 기준은 주택 취득일 | 법문 해석(직접 회신 없음) |

### (ㄱ) 성립 조건 (전부 충족)

1. G-3과 같은 게이트: 주택 · 건물만 본인 아님 · `isSeparateAcquisition` · 부담부증여 아님, 그리고 `isOneHousehold`
2. 토지 취득일 > max(주택 취득일, `resolveResidenceJudgmentDate`)  — 같은 날 제외
3. 토지 취득일(`actualAcquisitionDates.land ?? landAcquisitionDate`) ≥ 2017-08-03
4. 토지 취득일 기준 조정대상지역 — `regionCode`가 있으면 코드, 없으면 `landWasRegulatedAtAcquisition`, 둘 다 없으면 걸지 않는다(현행)
5. 면제 사유 없음(R6~R10)
6. `landHoldingResidenceMonths ?? min(residencePeriodMonths, 토지 보유 개월)` < 24

보유요건 미달과 겹치면 사유는 **보유가 우선**(기존 문구·단언 불변).

## 3. 설계

### 3-1. (①) — 요청 변화 없음

`app/api/calc/transfer/mixed-use-part-cards.ts`의 서브엔진 입력(:666-667, :704)을 `companionEngine` 값으로 바꾼다.

- `regionCode: companionEngine.regionCode`, `regionInDesignatedDistrict: companionEngine.regionInDesignatedDistrict`
- `wasRegulatedAtAcquisition: companionEngine.wasRegulatedAtAcquisition`, `isRegulatedArea: companionEngine.isRegulatedArea`
- `MixedUseCompanionContext.globals`(`bundled-companion-types.ts:255`)와 `bundled-route.ts:188-189`에서 지역 두 키 제거

근거: 주 자산 겸용은 `engineInput` 파생이라 값이 같고, 컴패니언은 `bundled-split-helpers.ts:429-430`이 이미 `c.값 ?? 주 자산`을 넣는다. 겸용 엔진이 `regionCode`를 읽는 곳은 `transfer-tax-mixed-use-exemption.ts:182-184`(비과세 요건 입력)뿐이다.

### 3-2. (②) — 토지 카드는 주택의 판정을 따른다

- 내부 필드 `houseJudgmentAcquisitionDate`(폼·Zod 아님). 겸용 파트의 주택분 토지 카드에 건물 취득일을 싣는다. **판정**만 이 날짜를 쓰고, 보유연수·장특·세율 등 **계산**은 카드 `acquisitionDate` 그대로다.
- 반영 위치는 한 함수 `house-judgment-view.ts`의 `houseJudgmentView`다. 적용 지점: 1세대1주택 판정 단계 · 일반주택 취득일 해석 · 다주택 중과 선판정 · §155⑳ 요건 판정(판정 함수·세액 step). 판정에서 `acquisitionDate`를 읽는 곳이 30곳이 넘어 읽는 곳마다 고치지 않는다(종전 방식은 상생임대·동일세대 상속에서 샜다).
- 시험 패치와 다른 점: 조건부(토지 먼저 ∨ 주택 미달)가 아니라 **항상** 싣고, 나중 토지의 과세는 3-3의 카드 표시가 정한다. 판정 경로가 하나가 된다.
  - 항상 싣기만 하고 카드 표시를 빠뜨리면 수용 고시일 뒤 취득 토지·조정 토지가 비과세로 바뀐다. 3-2와 3-3 ③은 **한 PR**로 넣는다.

판정 뒤에 거두는 방식(플래그만)은 쓸 수 없다. A행(토지 먼저·조정, 주택 나중·해제)은 과세를 비과세로 **되돌려야** 한다.

### 3-3. (ㄱ) — 엔진

① 새 leaf `lib/tax-engine/later-land-residence.ts`
- `laterLandResidenceUnmet(facts)`(§2 조건 2~6)와 `houseWaivesLandResidence(input, landDate)`(R6~R10)
- 순환 import를 피하려 `expropriationProvisoLandCutoff`·`landCoveredByExpropriationProviso`를 여기로 옮기고 `transfer-tax-appurtenant-land.ts`에서 re-export
- 연수·기준일은 `ONE_HOUSE_RESIDENCE`(`legal-codes/transfer-one-house.ts:84`)

② `transfer-tax-appurtenant-land.ts`
- `laterLandExclusionCause(input): "holding" | "residence" | null` · `isLaterAcquiredLandExemptExcluded = cause !== null`(:180). 소비처(`transfer-tax.ts:260`, `split-carryover.ts:286`, `one-house-unit.ts:251`, `rental-housing-nbl-split.ts:139`, `normal-return.ts:77`, 다건)는 자동 반영. `transfer-tax.ts`(786줄)는 건드리지 않는 것이 목표
- `appurtenantCardExemptExcluded`(:314)에 거주 미달 추가. 수용 단서 술어(:304)의 게이트도 보유∨거주
- 사유 문구(:489)를 원인별로. 상속 고지(:354, 「보유요건 미만」)는 원인이 `holding`일 때만
- 새 고지(`laterLandExemptNotice` :338 안): 거주 사유 제외 시 「국유지 불하 회신의 유추 — 확인 필요」, 직접 입력으로 충족 시 「거주 시점을 알 수 없음 — 구간 입력 권장, 확인 필요」
- 결과 echo에 원인: `splitDetail.laterLandExemptCause`, `housingLandExemptExclusion`, 겸용 `hp.laterLandExclusionCause`

③ 겸용
- `transfer-tax-mixed-use-exemption.ts:632` `laterLandExemptExcluded` = 보유 사유 ∨ 거주 leaf. 토지 거주는 `landHoldingResidencePeriodYears×12 ?? min(residencePeriodYears×12, 보유 개월)`
- 토지 카드에 새 내부 item 필드 `unitLandExemptExcluded`를 `hp.laterLandExemptExcluded`로 싣고, `transfer-tax-one-house-judgment-step.ts`에서 판정 뒤 `isExempt`·`isPartialExempt`를 거둔다(판정 입력 필드가 아니다)
- 서브엔진 `warnings`는 버려지므로 사유 문장을 route 경고로 돌려준다(`onNblNotices`와 같은 방식)

④ F-13 부수토지 카드
- `toHouseVerdict`(`transfer-tax-one-house-unit.ts:158`)에 짝 주택의 `regionCode`·`regionInDesignatedDistrict`·면제 여부(수용 제외)를 싣는다. 수용은 기존 `expropriationLandCutoff`
- `appurtenant-card-phrp.ts:59`의 보유 전용 검사를 `appurtenantCardExemptExcluded`로 교체

### 3-4. (ㄱ) — 배선

`landWasRegulatedAtAcquisition?: boolean` 하나를 자산 단위로 추가한다.

- ④: 새 leaf(`lib/calc/`)가 **그 자산의 소재지 + 토지(카드) 취득일**로 `judgeRegulatedArea`를 직접 부른다. `asset.acquisitionDate`를 바꿔 `calcResidenceJudgmentDate`에 태우지 않는다. 주택 쪽 토글·값으로 대신하지 않는다. 판정 불가면 싣지 않는다.
- 대상: 주 자산(`transfer-tax-api.ts`), 컴패니언 분리취득·겸용·부수토지 카드(`transfer-tax-api-bundled.ts`), 다건(`multi-transfer-property-payload.ts`)
- ⑫⑭: `landHoldingResidenceMonths`가 지나는 자리를 그대로 따른다 — `transfer-tax-schema-base-shape.ts`·`-companion.ts`·다건 스키마·`reverse-appurtenant-wire.ts` / `engine-input.ts`·`bundled-split-helpers.ts`(주 자산 값으로 fallback **금지**)·`multi/route-property-input.ts`·`mixed-use-asset-input.ts`(+`transfer-mixed-use.types.ts`)
- ⑧: 변화 없음(파생값, 소재지는 이미 필수)

### 3-5. 문구·화면

- 「보유요건」 고정 문구를 원인별로: `shared/LandExclusionExemptBasisCard.tsx` · `mixed-use/MixedUseOneHouseExemptRow.tsx` · `MixedUseCalculationSections.tsx` · `MixedUseUnitCarveRow.tsx` · `rental-housing-step-notices.ts` · `highValueExcessRulingNoticeText` · `data/amendment-2027-notice.ts`(파일별로 실제 문장을 확인한 뒤)
- 입력 안내 1줄: 나중 토지의 취득일 기준 조정대상지역이면 Step4 거주 안내 아래에 「토지분은 토지 보유 중 거주 2년 필요」(④와 같은 leaf, `useMemo`, store 미러링 금지). `ResidencePeriodSection` 직접 입력 힌트에 비과세 판정도 같이 적는다
- 함께·다건 카드의 제외 사유, PDF(`TransferSplitSection`)는 warnings를 싣지 않으므로 사유 한 줄 확인

## 4. 케이스 매트릭스

### 4-1. 기대 판정 (경로 무관)

| 토지 선후 | 토지일 조정 | 주택 거주 | 토지 보유 중 거주 | 건물 | 토지 |
|---|---|---|---|---|---|
| 먼저 | 무관 | 충족·요건 없음·면제 | 무관 | 비과세 | 비과세 |
| 먼저 | 무관 | 미달 | 무관 | 과세 | 과세 |
| 같은 날 | — | 무관 | — | 주택 판정 | 주택 판정 |
| 나중(보유 2년 미만) | 무관 | 충족 | 무관 | 비과세 | 과세(G-3, 불변) |
| 나중 | 무관 | 미달 | 무관 | 과세 | 과세 |
| 나중 | 조정 | 충족·요건 없음 | < 24 | 비과세 | **과세(ㄱ)** |
| 나중 | 조정 | 충족·요건 없음 | ≥ 24 | 비과세 | 비과세(직접 입력이면 고지) |
| 나중 | 조정 | 면제(R6~R8·R10) | 무관 | 비과세 | 비과세 |
| 나중 | 조정 | 면제(수용, 고시일 뒤 토지 · 5호) | < 24 | 비과세 | 과세 |
| 나중 | 비조정 · 2017.8.2. 이전 | 충족·요건 없음 | 무관 | 비과세 | 비과세 |

### 4-2. 현재 → 기대 (산출세액, 실측)

화면 경로(④→⑫⑭→엔진), 세율 `loadFallbackTransferRates`, 양도 2026-06-10, 9억, 1주택. 짝 토지는 양도차익 0.
A·B·D·E·M은 이 단계에서 다시 실측했다(겸용 `MIX`, 취득 토지 3억·건물 2억).

| id | 사실 | 단건 | 함께 겸용 첫째 | 함께 겸용 둘째 | 기대 |
|---|---|---|---|---|---|
| B | 강남 · 건 2019-03-01 · 토 2005-01-04 · 거주 0 | 87,266,722 | 47,125,738 | 47,125,738 | 셋 다 87,266,722 |
| A | 마포 · 토 2019-03-15(조정) · 건 2023-06-01(해제) · 거주 0 | 0 | 64,292,295 | 0 | 셋 다 0 |
| E | 마포 · 건 2019-03-15(조정) · 토 2023-06-01(해제) · 거주 0 | 111,932,131 | 57,134,918 | 111,932,131 | 셋 다 111,932,131 |
| D0 | 마포 · 건 2015-03-15 · 토 2019-03-15(조정) · 거주 0 | 0 | 64,292,295 | 0 | 셋 다 토지분 과세(기준 64,292,295) |
| D36 | D0 + 직접 36개월 | 0 | 0 | 0 | 0 + 확인 필요 고지 |
| M | 춘천 · 같은 날 2019-03-15 · 거주 0 · 첫 자산 마포 나대지 | 0 | (첫째 0 · 조사 실측) | 23,542,430 | 0 |

D0의 「기준 64,292,295」는 첫째 자산 카드 합산값이다. 단건 서브엔진의 값이 1원 단위까지 같은지는 구현 때 확인한다.

### 4-3. 그 밖의 경로 (조사 실측 · 이 단계에서 재실행 안 함)

| 경로 | 시료 | 현재 | 기대 |
|---|---|---|---|
| 단건 분리취득 주택 | 건 2015-03-15 · 토 2019-03-15 · 거주 0 · 강남 | 0 | 49,138,571(술어만 넓힌 시험값) |
| 함께 분리주택 첫째 + 나대지 | 같음 | 0 | 49,138,571(시험값) |
| 함께 나대지 첫째 + 분리주택 | 같음 | 0 | 49,138,571(④⑫⑭ 배선 필요) |
| 주택 + 부수토지 카드(F-13) | 같음 | 0 | 토지분 과세 — 값 미측정 |
| F-13 · 토지 먼저 · 주택 미달 | 주택 2019-03-01 · 카드 2005 | 97,860,000 | 불변 |
| §155⑳ A · 파트 이월과세 · 다건 | — | 거주 미적용 | 공통 술어 반영 — 값 미측정 |
| 거주 구간이 전부 토지 취득 전 | 분리·겸용·카드 | 비과세 | 토지분 과세 |

## 4-4. 구현하며 설계에서 바꾼 것 (2026-12-26 · 엔진·⑫⑭·카드 조립)

| # | 설계 | 구현 | 근거(실측) |
|---|---|---|---|
| D1 | §154③ 본문 상가 토지도 주택 카드 + `unitLandExemptExcluded` | 제외되면 **상가 토지 카드(`land`)**로 만든다. 판정 날짜 필드는 실리지 않는다 | 주택 카드로 두면 주택 거주로 표2가 붙어 단건과 갈린다(T6 시료: 함께 45,420,820 vs 단건 56,264,098). 단건 서브엔진은 상가 토지 공제율(표1) |
| D2 | (언급 없음) | `exemptCommercialPartAsHouse`의 제외 토지분에 **상가 토지 장특 공제율**을 적용(종전 0) | 종전 0은 보유요건 미달(3년 미만)에서만 맞다. 거주 사유는 3년 이상일 수 있다 |
| D3 | F-13은 `toHouseVerdict` + `checkExemption` | 위에 더해 판정 step이 전체 입력으로 다시 확인해 거둔다 | 판정 입력(`OneHouseJudgeInput`)에 토지 거주 개월·토지 조정 여부가 없다. 그대로면 고지는 「제외」인데 세액은 비과세였다(구간 입력 36개월) |
| D4 | §155⑳ A는 공통 술어로 자동 반영 | `splitLaterAcquiredLand`의 장특을 거주 사유 × A × 표2 대상이면 표2(거주 = 토지 보유 중)로 | 표1 고정이라 특례 on 6,105,000 / off 4,845,000으로 갈렸다(R14) |
| D5 | 수용 단서 술어(:304) 게이트를 보유∨거주로 | 그 술어는 보유 전용(5A 고지가 「보유요건」) 그대로, 거주의 수용 면제는 새 leaf의 `waived` 안에서 | 결과 동치 |
| D6 | 카드 표시는 `isExempt`·`isPartialExempt`만 거둔다 | 겸용 카드는 `exemptReason`·`appliedExceptions` 등 비과세 근거 echo도 지운다(§155 의제는 남김). F-13은 의제도 지운다(`checkExemption` 제외 분기와 같다) | 과세 카드에 비과세 사유가 남지 않게 |
| D7 | ④ `landWasRegulatedAtAcquisition` 판정 소재지(언급 없음) | 부수토지 카드는 **짝 주택의 소재지**(없으면 카드), 축 B 지분은 첫 카드. 토지 취득일이 주택 취득일보다 뒤일 때만 싣는다 | 엔진이 코드 판정에 짝 주택의 법정동코드를 쓰는 것과 같은 쪽. 앞선·같은 날 토지는 요건이 없다 |
| D8 | 3-5 PDF 사유 한 줄 | 추가 없음 — 분리취득 단건은 `r.steps`의 「부수토지 비과세 제외」 단계가 인쇄에 실린다. 겸용 결과에는 PDF 섹션 자체가 없다(`MixedUseResultCard` 주석 「pdf 채널 0」) | 코드 확인 |

§4-2 D0 실측: 단건·첫째·둘째 모두 64,292,295(1원 일치). §4-3 F-13(별도 시료): 44,470,000. 단건 분리주택(별도 시료): 6,105,000 × 세 경로.
§7 첫 행의 새 총액: **152,463,143**(자산 순서를 바꿔도 같고, 토지·건물 카드의 차익·장특이 단건 `housingPart`와 같다).
D 시료(거주 36개월이 전부 토지 취득 전)는 **56,264,098** — D0와의 차 8,028,197은 주택 거주 3년이라 주택 토지분이 표2 보유 28%(R14)이기 때문이다.

### 4-4-1. 리뷰 반영 (2026-12-26 · 화면·결과) — 표시만, 세액 불변

| # | 결함 | 처리 |
|---|---|---|
| S1 | 신고서 토지/건물 2열이 균일 과세비율로 토지 900만 · 건물 5,100만(거주가 토지 취득 전이면 토지 양도소득금액 -780만) | 부수토지 제외 결과(`laterLandExemptExcluded` · `extensionLandPart`)는 엔진 파트 값 `taxableGainAfterProration`을 읽는다. 채우기 코드는 `FilingFormTableSplitFill.ts`로 분리 |
| S2 | 겸용 상세명세서 「상가분 … 보유 11년 14%」(14%는 토지 7년) | echo `commercialPart.taxedLandHoldingYears` 추가 · 「상가 토지분 … 보유 7년」 |
| S3 | 겸용 신고서 4열 「보유 기간분 장특」이 전액 비과세 상가 건물에 2,735,411 (합계 1원 부족) | 주택으로 본 상가 부분의 장특은 토지 열(「장기보유특별공제」 행과 같은 열) |
| S4 | 「상가 부분까지 1세대1주택 비과세」가 나중 토지를 과세한 결과에도 표시 | 원인(보유·거주)을 붙여 「상가 건물분까지 … 토지분은 과세」. OH-17 배율·1동 고지 공통 |
| S5 | 부수토지 카드의 STEP 4 산식·거주 기간분이 주택 거주연수(「거주 3년×4%」)를 씀 | `lthd-card-residence.ts` — 공제율과 산식이 같은 거주연수를 읽는다(L-1b · 겸용 토지 파트 카드) |
| S6 | T8 역방향 anchor가 짝 주택을 만들지 못해 새 규칙에 닿지 않음 | 정착면적을 본문에 넣어 짝을 성립시키고 비조정 대조(0 · 0) 추가. 없이 보낸 춘천 요청은 일반 토지 44,470,000이라 종전 단언은 규칙과 무관하게 통과했다 |

- S1은 같은 코드라 **보유 사유**(#2141)와 **증축 늘어난 부수토지** 결과의 2열도 함께 바뀐다. S2는 증축·1동 한도 초과의 상가 토지 문장도 함께 바뀐다.
- `MixedUseCalculationSections.tsx` 792 → 680줄(`MixedUseHousingTaxableRow.tsx` 분리, 동작 불변).
- anchor: `__tests__/calc/later-land-residence-result-display.screen-path.test.ts`(수정 전 11건 실패 · 제외 없음 대조 1건 통과).
- 남은 것: 증축 늘어난 부수토지를 과세한 겸용에서도 「상가 부분까지 비과세」 문구가 남는다(이 브랜치 이전부터 · 범위 밖).

## 5. 변경 순서

| 순서 | 내용 | 동작 |
|---|---|---|
| 0 | `mixed-use-part-cards.ts`(748줄)의 카드 후처리(:505-596)를 새 파일로 분리 | 불변 |
| 1 | (①) 3-1 + anchor M | M |
| 2 | 엔진: 새 leaf · 술어 원인 분리 · 판정 날짜 필드 · 판정 step의 카드 표시 · F-13 · 겸용 판정 · 고지·echo | 엔진 anchor |
| 3 | route ⑫⑭ + 카드 조립(3-2·3-3 ③) | A·B·E·M |
| 4 | ④ 배선(3-4) | D0·함께·F-13·다건 |
| 5 | 화면·결과·PDF 문구(3-5), 브라우저 확인, `verify:legal`(새 인용을 넣으면 manifest 등록) | — |

2~4는 **한 PR**(중간 상태는 3-2의 비과세 확대 위험이 있다). 0·1은 먼저 따로 낼 수 있다.

## 6. anchor 목록

새 테스트는 `__tests__/api/`(화면 경로, `_helpers/sr1225-mixed-forms.ts`)와 `__tests__/tax-engine/transfer/`.

| # | 내용 | 실패해야 할 현재값 |
|---|---|---|
| T1 | B: 함께 첫째·둘째 = 87,266,722 | 47,125,738 |
| T2 | A: 함께 첫째 = 0 | 64,292,295 |
| T3 | E: 함께 첫째 = 111,932,131 | 57,134,918 |
| T4 | M: 둘째 = 0 | 23,542,430 |
| T5 | D0: 단건·둘째 토지분 과세, 첫째와 같은 값 | 0 |
| T6 | D: 거주 36개월이 전부 토지 취득 전(구간) → 첫째 토지분 과세 | 0 |
| T7 | 단건 분리취득(§4-3 1행) + 함께 두 순서 | 0 |
| T8 | F-13 나중 토지(+ 역방향 첫 자산 토지) | 0 |
| T9 | D36 직접 입력 → 0 + 확인 필요 고지 | 고지 없음 |
| T10 | 유지 가드: 비조정 나중 토지 · 토지 2017.8.2. · 수용(고시 전/후) · 상생임대 · 5호(과세) · 3호(면제) · 부담부증여 | 해당 행만 |
| T11 | 엔진: `laterLandExclusionCause` 경계(거주 23/24개월 · 2017-08-02/03 · 같은 날 · 보유 우선) | — |
| T12 | §155⑳ A · 파트 이월과세 · 다건 각 1건 | 현재값을 먼저 실측 |

### 4-5. 리뷰 반영 (2026-12-26 · 엔진·④)

| # | 결함 | 처리 |
|---|---|---|
| E1·E2 | 상생임대 · 동일세대 상속 겸용의 함께 양도에서 토지 카드만 과세 | `houseJudgmentView` 한 지점으로 판정 |
| E3 | §155⑳ × 겸용 첫째에 거주요건 미적용 | `splitLaterAcquiredLandCard` · 거주 사유 F-13 카드는 표2 1주택 축 유지 · 주택분 비과세 겸용의 상가 차손 카드(`unitHouseExemptLoss`) |
| E4 | 이월과세 카드의 빈 취득일 | ④·겹침·조정 판정 세 곳에 `primaryAcquisitionDateOf` |
| E5 | 장기저당 거주 면제가 일시적 2주택의 토지에 미침 | 주택 경로와 같은 게이트 |
| E6 | 비과세가 아닌 주택에 거주 사유 단계 | 거주 사유는 주택이 비과세(전부·일부)일 때만 |

범위 밖(수정 전 트리에서도 같음): 겸용 단건 경로의 장기저당 거주 면제 미반영 · §155⑳ 겸용을 함께 양도 둘째로 넣은 경우 · §155⑳ 겸용 토지 먼저 취득 20억의 첫째(92,743,882) ≠ 단건(94,908,933).

## 7. 뒤집히는 기존 단언

| 파일 | 내용 | 확인 |
|---|---|---|
| `__tests__/api/transfer.route.companion-mixed-use-one-house-land-exemption.anchor.test.ts:191-198` | 토지 2015·건물 2021-09(거주 0): 주택 토지 카드 비과세 → 과세, `totalTax 136_356_000` 변경 | rt1 시험 패치에서 실패 확인 · 새 총액 미측정 |
| `__tests__/api/transfer.route.land-only-later-land-holding.anchor.test.ts` D-1 둘째 | 토지만 본인 · 강남 토지 2020-06-01 · 거주 0: 비과세 0 → 117,060,000 (④ 배선 뒤 `test:transfer`에서 발견) | 거주 31개월을 넣어 원래 확인(보유 2년 비과세 · 합가일 고지 없음)을 유지하고 거주 0 시험을 더함 |
| `__tests__/calc/appurtenant-card-holding-residence.screen-path.test.ts` 겹침 0 | 조정 소재지라 카드가 과세(장특 24,000,000)돼 `겹침 < 직접` 대소가 뒤집힘 | 대소 비교는 비조정 소재지로, 조정 값은 새 시험 |
| `__tests__/calc/axis-b-share-land-holding-residence.screen-path.test.ts` 첫 시험 | 총세액 95,733,000 → 150,766,000(토지 보유 중 거주 0) | 과세표준 281,500,000 → 407,500,000 수기 일치 |

rt1 시험 패치((②)만) 전 테스트: 59,027 통과 · 위 3건 실패. (ㄱ) 술어·겸용 서브엔진·F-13만 넓힌 시험(배선 없음): 토지·겸용 관련 1009파일 실패 0. **배선까지 넣은 상태는 미실측.**

문구를 원인별로 갈라 보유 사유 문장을 그대로 두면 「보유요건」 문자열 단언은 영향이 없어야 한다.

## 8. 남는 한계 (확인 필요)

- 1539의 일반 매매·무상취득 적용은 유추
- 직접 개월 입력은 시점을 알 수 없어 납세자에게 유리하게 통과할 수 있다(총 거주 ≥ 24이면 토지 보유 24개월 이상에서 항상 충족) → 고지
- 비조정 나중 토지에 요건을 걸지 않는 것(R5)은 직접 회신 없음
- 동일세대 상속·증여로 나중에 취득한 토지: §9 규칙. 화면이 아직 답을 보내지 않으므로(§9-6) 화면에서는 토지 취득일 기준 그대로다
- 소재지 문자열로만 판정하는 자산은 판정 신뢰도에 의존. 주택 쪽 수동 토글은 토지 판정에 쓰지 않는다. `regionCode`·boolean이 모두 없는 직접 API 호출은 현행(미적용)
- 구주택 취득 뒤 산 토지를 멸실·신축한 경우(신축일 기준으로는 토지가 먼저) — 근거 없음, 대상 밖
- 파트·자산 이월과세 A안의 **거주요건**은 별도세대면 증여일 기준이다(§9-4). 보유요건(G-3)은 시나리오 취득일 그대로(정면 근거 없음)
- F-13에서 부수토지가 첫 자산인 순서의 ⑧ `landNature` 차단 원인 미조사
- 판정 메뉴는 (ㄱ)을 다루지 못한다
- 기획재정부·국세청 회신 원문은 조사 단계의 조회 결과에 의존한다. 1539를 바꾼 자료는 검색 범위에서 못 찾았다(부존재 증명 아님)

## 9. 증여·상속으로 받은 나중 부수토지 — 동일세대 (2026-12-26)

구현 범위: **엔진 · ⑫ · ⑭ · 화면(①②④⑤⑦⑧)**(§9-6). ③은 `fillMissingFromFactory`, ⑥은 대상 없음. 브라우저 확인·E2E는 미실행.

### 9-1. 결정표 (사용자 확정 「같은 세대 증여는 증여자 취득일로 다시 판정하고, 상속도 같은 세대인지 나눠줘」)

| 토지 취득원인 | 세대 | 토지분 거주요건 |
|---|---|---|
| 매매 등 | — | (ㄱ) 그대로 |
| 증여 · 이월과세 | 동일세대(증여일~양도일 계속) | 증여자의 토지 취득일로 **다시 판정** |
| 증여 · 이월과세 | 별도세대 | (ㄱ) — 지정 여부는 **증여일** |
| 상속 | 별도세대 | (ㄱ) |
| 상속 | 동일세대(상속개시 당시 — 영 §154⑧3호 문언) | **요건 없음 + 확인 필요**(기본값) |
| 증여·상속 | 미응답 | 화면은 ⑧ 필수 선택(미구현) · 값 없는 직접 API는 (ㄱ) |

동일세대 상속은 `lib/tax-engine/later-land-residence.ts`의 `SAME_HOUSEHOLD_INHERITANCE_RULE` 상수 하나를 `"rejudge_from_decedent"`로 바꾸면 증여와 같은 구조(피상속인 취득일)로 판정한다.
두 안이 갈리는 사례: 피상속인 2019-03-15 조정 취득 → 2021-03-15 상속 → 거주 0 → 요건 없음 0 / 재판정 6,600,000.

### 9-2. 동일세대 증여의 재판정

요건은 **증여일 기준과 증여자 취득일 기준이 둘 다** 미달일 때만 걸린다(재판정은 완화만).

- 증여자 취득일 ≤ max(주택 취득일, 거주요건 판정 기준일) → 주택 판정을 따른다
- 증여자 취득일 < 2017-08-03, 또는 그날 비조정 → 요건 없음
- 그 밖에는 거주 개월을 증여자 취득일부터 세어 24 미만이면 과세(직접 입력은 `min(거주, 보유 개월)`)
- 법정동코드도 `wasRegulatedAtBasisDate`도 없으면 지정 여부를 모르므로 거두지 않는다

「증여일의 지정」을 함께 요구하는 근거: 주택 쪽 결정 #38(`one-house/gift-household-basis.ts` — 둘 다 지정 중일 때만), 증여자 취득일만 보면 동일세대가 별도세대보다 불리해지는 거울상이 생김, 반대 방향은 서면-2022-부동산-1182(주택 지분 사안 — 토지에는 유추).

바뀌지 않는 것: 보유요건(G-3, 증여일부터 2년) · 장기보유특별공제 · 세율 기산 · 감면 · 배율 초과분. 겸용(mixed-use 서브엔진)·자산 전체 상속·증여 주택·부담부증여에는 배선하지 않는다.

### 9-3. 와이어·엔진 필드

```ts
landSameHousehold?: {
  cause: "gift" | "inheritance";      // 질문한 원인(이월과세 A/B가 acquisitionCause를 바꾸므로 따로 싣는다)
  basisDate: string | Date;           // 증여자·피상속인의 토지 취득일
  residenceMonths?: number;           // [basisDate, 양도일] 거주 겹침 — 구간 입력일 때만
  wasRegulatedAtBasisDate?: boolean;  // 법정동코드가 없을 때만 읽는다
};
```

- `residenceMonths`를 `landHoldingResidenceMonths`와 따로 둔다 — 기존 값은 토지분 표2 거주 연수에도 쓰여 증여일 기산이어야 한다. 파트 이월과세에서도 ④가 `landHoldingResidenceMonths`를 싣되, 해결자 `buildScenarioInput`이 **거주요건 전용** `landRequirementResidenceMonths`로 옮겨 장기보유특별공제율에는 쓰지 않는다.
- ⑫ `lib/api/transfer-tax-schema-land-household.ts`: 원인 일치(`landAcquisitionCause ?? acquisitionCause`), `basisDate` < 토지 취득일. 다건·단건 shape(`transfer-tax-schema-base-split-shape.ts`)와 컴패니언 shape(`transfer-tax-schema-split.ts`).
- ⑭: `engine-input.ts` · `bundled-split-helpers.ts`(주 자산 값으로 대신하지 않는다) · `multi/route-property-input.ts`. 판정 입력 왕복(`one-house/types.ts`·`judge.ts`)에도 통과 — 빠지면 부수토지 카드가 먼저 거둔 비과세를 되살리지 못한다.

### 9-4. 별도세대 이월과세 A의 기준일 (결정)

A(적용)의 거주요건은 **증여일**의 지정 여부로 본다(사전-2023-법규재산-0444 — 주택 쪽 `transfer-tax-split-carryover.ts`와 같은 규칙, `landResidenceAcquisitionDate`). 증여 2023-03-15(해제)·증여자 2019-03-15·값 없음 → 0.

### 9-5. 실측 (`__tests__/api/transfer.route.later-land-same-household.anchor.test.ts`, 산출세액, 양도 2026-06-10)

| 시료 | 답 없음·별도 | 동일세대 |
|---|---|---|
| 증여 2019 · 증여자 2016 (단건·첫째·둘째) | 6,105,000 | 0 |
| 〃 20억 | 274,650,000 | 166,660,000 |
| 증여 2021 · 증여자 2019 · 거주 0 | 6,600,000 | 6,600,000 |
| 증여 2021 · 증여자 2016 (20억) | 283,050,000 | 169,860,000 |
| 상속 2019 · 피상속인 2005 (단건·첫째·둘째) | 6,105,000 | 0 |
| 상속 2021 · 피상속인 2019 · 거주 0 | 6,600,000 | 0 |
| 부수토지 카드: 증여 2021·증여자 2016 / 상속 2019 | 5,115,000 / 4,815,000 | 0 / 0 |
| 통째 이월과세(증여자 토지·건물 취득일 다름): 마포 증여 2023 · 증여자 토지 2019 | 226,857,360(별도) | 226,857,360 |
| 강남 증여 2023 · 증여자 토지 2019 / 2017-01 / 2016 | 동일세대 「예」+답 없음 504,021,000 / 471,747,000 / 471,747,000 | 504,021,000 / 218,511,120 / 214,808,400 |

### 9-6. 화면 (2026-12-26 구현)

| 항목 | 내용 |
|---|---|
| 술어(⑤·④·⑧ 공용) | `lib/calc/transfer-later-land-household.ts` `landHouseholdQuestion` — 1세대1주택 ∧ (D1(주택·건물만 본인 아님·토지 원인 상속/증여/이월과세) 또는 부수토지 카드) ∧ 부담부 아님 ∧ 이월과세 `donorDeceased` 아님 ∧ 수유자 상속 카드 아님 ∧ 토지일 > 주택일 ∧ 토지일 ≥ 2017-08-03 ∧ **토지일 조정**. 설계 때의 「(이월과세 ∧ 증여자 취득일 조정)」 항은 §9-4(A의 기준일 = 증여일) 때문에 넣지 않았다 |
| 폼 필드(①②) | `landGiftSameHousehold` · `landDecedentSameHousehold` (`""\|"yes"\|"no"`) |
| 날짜 | D1 증여만 `landDonorAcquisitionDate` 칸을 「예」일 때 신설. 그 밖은 기존 칸(카드 증여 `donorAcquisitionDate`는 「예」면 필수 안내) |
| ④ | `landHouseholdPayload` — 「예」∧ 기준일 < 토지일일 때만. 호출처 3곳(단건 · 함께(분리취득·카드) · 다건). 거주 칸의 자산(카드·축 B 지분 = 주 자산)의 구간 입력만 `residenceMonths`를 센다 |
| ④ 통째 이월과세 C | 증여자의 토지·건물 취득일을 나눠 입력한 첫 자산은 `landWasRegulatedAtAcquisition`(증여일 기준)을 싣고, 주택 질문 `carryover.donorSameHousehold === "yes"`면 `{cause:"gift", basisDate: landCarryover.donorAcquisitionDate}`를 함께 싣는다(토지·건물 선후는 엔진이 가른다) |
| ⑧ | `landHouseholdIssue` — 미응답 · 「예」인데 기준일 없음 · 기준일 ≥ 토지일 |
| ⑤ | `components/calc/transfer/LandHouseholdField.tsx` — 매매 호스트(`CompanionAcqDateSection`) · 신축 호스트(`LandPartCauseBlock`) · 부수토지 카드(`CompanionAcquisitionCauseSection`). Step4 안내는 `lib/calc/transfer-later-land-guide.ts` |
| ⑦ | echo `housingLandExemptExclusion.laterLandRejudgedFrom` → `LandExclusionExemptBasisCard` |

### 9-7. 확인 필요 · 한계

- 통째 이월과세 × 동일세대의 「증여 전 같은 세대 거주 개월」(`giftHouseholdBasis`)은 토지분에도 센다. 거주 시점을 알 수 없어 [토지 기산일, 증여일] 개월 한도 안에서 토지 보유 중의 것으로 보고, 그 개월이 없으면 2년이 안 될 때 확인 필요를 고지한다(직접 입력 규칙 R12와 같은 방식)
- 「토지만 증여·상속 + 거주요건」을 직접 다룬 해석례는 조사 범위에서 찾지 못했다(부존재 증명 아님)
- 같은 세대가 되기 전에 증여자·피상속인이 산 토지도 **그 취득일**을 쓴다(사용자 문언). 주택 쪽처럼 「세대 보유 시작일」을 쓰려면 날짜 칸 1개가 더 필요하다 — 혼인·합가 전 토지는 현 설계가 유리한 쪽
- 연쇄 증여·상속은 한 단계만 본다 · 증여자 사망·이혼은 「아니오」
- 주택도 증여받은 카드는 증여자의 토지 취득일을 양도자의 주택 취득일(증여일)과 견준다
- `isOneHousehold` 기본값이 true라 1세대가 아닌 사용자도 「보유 상황」에서 끄기 전까지 자산 단계에서 답을 요구받는다
- 이전에 저장한 입력은 새 필드가 비어 있어 해당 조합이면 ⑧이 답을 요구한다(값을 추정하지 않는다)
