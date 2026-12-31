# 상속공제 남은 한계 5건(㊶~㊺) 설계

기준: 브랜치 `fix/inheritance-limits` (origin/master `c7d5c8230`). 사용자 결정은 「모두 a」.

## 0. 확인한 것

법령(korean-law 본문 조회)

| 조문 | 내용 | 버전 |
|---|---|---|
| 상증법 §18의2② | 중견기업 200% 초과 시 「해당 상속인이 받는 가업상속재산」에 공제 배제 | MST 276123 |
| 상증법 §18의2⑤⑧ | 추징 = 「공제받은 금액」(자산 처분은 처분 비율) 산입. 기업이 둘 이상일 때의 산입 범위는 적혀 있지 않음 | 〃 |
| 상증령 §15①②③⑪ | 규모·요건·미종사. ②3호는 3개 사업연도 평균 5천억 미만 | MST 290845 |
| 상증령 §15⑥⑦ | 가업외 = 받은 재산 − 채무 − 가업상속 재산가액. 비교 세액 = 가업상속공제를 안 받았을 때 | 〃 |
| 상증령 §15㉕ | 2024.2.29. 신설. ③2호라목·⑪1호 배제, 업종 변경 완화. 「둘 이상 … 개별 기업별로 적용 여부를 판단」 | MST 260891·290845 |
| 상증칙 §5 | 총한도 = 긴 기업 한도, 긴 기업부터 순차 공제 | MST 284609 |
| 구 상증령 §15①③ (2016.2.5.) | 2016년 중견 = 「규모의 확대 등」, 직전 매출 3천억 이상 제외 | MST 180919 |

- §15㉕ 적용 시기는 기존 상수 `OFZ_POSTMGMT_FROM = 2024-02-29`(제34267호 부칙 §2)를 쓴다. 이번에는 부칙 §2 원문을 다시 조회하지 못했다.
- 새 법령 상수·새 조문은 없다. manifest 등록 불필요.

현행 동작(throwaway 실측, 삭제함). 사망 2026-06-01, 자녀 1명, 주 가업 30년 100억 + 추가 12년 50억 + 현금 50억.

| 입력 | 공제 / 결정세액 |
|---|---|
| 정상 | 150억 / 1,733,875,000 |
| 추가 = 중견, 매출 6,000억 | 150억 (판정 없음) |
| 주 = 중소, 자산 6,000억 | 0 / 9,008,875,000 |
| 주만 특구, 2년 내 대표 아님 | 150억 (추가도 면제됨) |
| 추가만 특구(칸이 없어 무시), 대표 아님 | 0 |
| 주 = 중견, 200% 초과 | 0 |
| 추가만 중견이어야 할 때 200% 초과 | 150억 (판정 없음) |

## 1. ㊶·㊷ 입력 필드

`additionalFamilyBusinesses[]`에 추가(주 가업과 같은 이름). 모두 optional, 기본값 없음.

| 필드 | 타입 | 화면 | 요구 조건 |
|---|---|---|---|
| `enterpriseSize` (기존) | `"sme"\|"medium"` | RadioCardGroup, 2016년만 → 모든 시기 | 요구 |
| `totalAssets` | number | CurrencyInput | 중소 |
| `averageRevenue3Y` | number | CurrencyInput | 중견, 2017.1.1.~ |
| `priorYearRevenue` | number | CurrencyInput | 중견, ~2016.12.31. |
| `scaleUpFromSmeConfirmed` (기존) | boolean | ToggleCard | 2016년 중견 |
| `isInOpportunityDevelopmentZone` | boolean | ToggleCard(chip 아님) | 선택. 2024.2.29.~ 만 표시. 꺼짐 = 미충족 |
| `ofzWorkforceRatio50PlusMet` | boolean | ToggleCard | 〃 |

「요구」 술어는 한 곳(`familyBusinessInputIssues`): `familyBusiness` 객체 있음 && 직접 공제액 ≤ 0 && `isUsedAdditionalBusiness(b)`.

| 입력 방식 | 추가 가업 판정 |
|---|---|
| 요건 판정(가액 자동) | 함 |
| 요건 판정 + 가업상속재산가액 직접 입력 | 함 |
| 공제액 직접 입력 | 안 함. 「연수만 있는 추가 행 허용」 유지 |
| 종전 방식(객체 없음) | 추가 가업 자체가 없음 |
| 빈 행 | 안 함 |

규모 검사는 `validateFamilyBusinessEnterpriseSize(b, deathDate)`를 추가 행에도 재사용한다(문구 앞에 기업명). 4단계 진행에도 추가 가업 규모 검사만 건다(⑧·⑫와 같은 함수. 기존 다른 검사의 게이트 범위는 바꾸지 않는다).

## 2. 기업별 판정 (엔진 단일 소스)

새 파일 `lib/tax-engine/deductions/family-business-per-business.ts`.
(구현 반영: `excluded?` 1개 대신 `reasons[]`. 뺀 가업의 순번은 `excludedBusinesses[]`가 아니라 `excludedBusinessKeys`에 담는다 —
기존 `{label, reason}` 모양을 유지한다. `scaleUpExclusion`은 `judgeFamilyBusinesses`로 대체해 삭제했다.
중소·중견 혼합에서 200%를 일부만 넘으면 별지 부표 1·이월과세 후보가 자산마다 받는 사람이 달라져
`heirShare.assets[].receiverIds`를 둔다. `substituteBusiness.businessKey`로 대신한 가업의 매출을 적는다.
구 상증령 「1명 전부」 판정은 대신할 가업이 없는 주 가업의 재산을 남겨 종전 사유 목록을 유지한다.)

`family-business.ts`(690줄)의 매출 임계·직전연도·특구 시기 헬퍼를 여기로 옮기고 re-export한다(순환 import 방지, ≤700 유지).

```ts
judgeFamilyBusinesses(resolvedFb, deathDate, assetIds): Array<{
  key: number;            // 0=주 가업, k=추가 k번째
  medium: boolean; ofzExempt: boolean;
  excluded?: "enterprise_size_exceeded" | "scale_up_from_sme_unconfirmed" | "heir_ceo_not_scheduled";
  assetIds: string[];
}>
```

- 규모: 주 가업과 같은 식(중소 = 자산 5천억 이상 제외, 중견 = 시기별 매출 임계 이상 제외).
- 대표이사(라목): `!ofzExempt && !spouseFulfills && !resolvedFb.heirCEOWithinTwoYears`. `ofzExempt` = 2024.2.29. 이후 && 그 기업의 두 토글.
- 취임 사실 입력은 지금처럼 하나(상속인 기준)이며 모든 기업에 같이 적용한다. 기업마다 다르게 취임하는 경우는 표현할 수 없다(한계).
- 업종·지분·피상속인 재직은 추가 가업에 판정하지 않는다(기존 전제 유지).

`calcFamilyBusinessDeductionPhase2` 변경:

1. 지금의 `scaleUp` 대체 규칙을 `judged`로 일반화한다. 주 가업 사유가 위 3종뿐이고 남는 추가 가업(10년 이상·used·미제외)이 있으면 주 가업만 빼고 그 추가 가업이 잇는다.
2. 제외 기업: 가액 0, 순차공제 units에서 빠짐(총한도는 남은 기업 중 최장), 연결 자산은 `excludedEstateItemIds`.
3. `excludedBusinesses[]`에 `businessKey`·`enterpriseSize`·실제 사유를 담는다.
4. `violatesSoleSuccessor`도 제외 자산을 뺀 몫으로 본다.

이 일반화로 「주 가업 규모 초과 + 추가 가업 통과」가 0원에서 추가 가업 공제로 바뀐다. 기업별 규모 판정의 직접 결과이므로 적용하고 보고에 적는다.

## 3. 200% — 중견 몫만

정의: `중견 몫(상속인) = Σ 남은 중견 기업의 그 상속인 가업상속 재산가액`.

```
판정 실행: 남은 기업 중 중견이 하나라도 있음 && 2019.1.1.~   (지금은 주 가업이 중견일 때만)
가업외 = 받은 재산 + 본인 증여 − 채무 − 남은 가업(중소+중견) 재산가액
한도   = 가업상속공제를 전혀 안 받았을 때의 부담 세액 × 2
초과한 상속인: 중견 기업은 ids=includedIds, 중소 기업은 ids=heirIds 로 가액 산정
```

- `familyBusinessValuesFor`를 두 번(`heirIds`, `includedIds`) 불러 기업 종류별로 골라 쓴다. 순차공제·한도는 그 뒤 그대로.
- 전원 초과: 중견 기업을 `excluded`(사유 `medium_other_estate_exceeds_200pct`)로 넣는다. 남는 중소 기업이 없으면 지금처럼 공제 0 + 그 사유. 있으면 중소만 공제(주 가업이 중견이면 대체 규칙).
- `FamilyBusinessMediumGuard.mediumValue?` 추가. 「뺄 몫 있음」 조건(`family-business-notices.ts`, breakdown)은 `mediumValue ?? familyBusinessValue`로 본다.
- `computeFamilyBusinessGuards`는 `judged`를 받아 제외 기업 재산을 가업외에 남긴다. 지금은 2016 미확인 기업 재산도 가업 가액으로 센다(같은 함수라 함께 고쳐진다).
- 라목 판정에 해석된 입력이 필요하므로 `inheritance-deductions.ts`의 `resolveFamilyBusinessRequirements` 호출부를 헬퍼로 빼서 200% 경로도 쓴다.
- 중소·중견 혼합이면 경고: 「확인 필요 — 200% 배제를 중견기업 가업재산에만 적용했고, 가업상속재산 외의 상속재산에서는 두 가업 재산을 모두 뺐습니다. 직접 다룬 해석례는 찾지 못했습니다.」
- `FbMediumGuardFields` 표시 조건: 주 또는 추가에 중견.

## 4. 사후관리 — 위반 기업의 공제분만

### 4.1 전달

- `MultipleFamilyBusinessResult.lineItems[]`에 `businessKey`·`ofzExempt` 추가.
- `FamilyBusinessPostMgmtMeta.businesses?: { key; operatingYears; deduction; ofzExempt }[]` — 영위 10년 이상 행이 2개 이상일 때만. Σdeduction = appliedDeduction.
- `detail.ofzExemptionActive` = 남은 기업 **전부** 특구일 때 true. 일부면 결과 카드의 순차공제 행에 표시. 기업이 하나 남으면 그 기업의 값.
- 링크: 기존 파라미터 유지 + `biz=key:years:deduction:ofz,…`(숫자만. 상호는 URL에 넣지 않는다). `biz`가 없거나 형식 오류거나 합계가 `originalDeduction`과 다르면 지금 방식(단일).

### 4.2 계산기

```ts
input.businesses?: { key; deduction; ofzExempt; totalBusinessAssetValue?; priorAssessedDisposalValue? }[]
ViolationEvent.businessKey?: number
```

- 엔진은 단일 모드를 「기업 1개」로 바꿔 같은 루프를 돈다.
- 산입액: `min(그 기업 요청액, 그 기업 공제분 − 그 기업 누계)`. 처분 비율·40%·종전 부과분은 기업별. 세액은 지금처럼 전체 누적 산입액의 증가분.
- 특구 면제(⑪1·2호)는 그 기업의 `ofzExempt`. 조세포탈(⑧2호)도 같은 방식으로 고른 기업분.
- `businesses` 2개 이상인데 `businessKey`가 없으면 입력 오류 「위반한 기업을 고르세요.」(자동 선택 없음).
- 결과에 `disposalByBusiness?`, `confirmationNeeded`에 「확인 필요 — 가업이 둘 이상이면 위반한 기업에서 공제받은 금액만 산입했습니다. 이를 정한 명문 규정은 찾지 못했습니다.」
- 화면: 공제액은 합계 읽기 전용, 기업 목록(「주 가업·30년·공제 100억」)과 기업별 특구 토글, 위반 행마다 RadioCardGroup 「위반 기업」, 처분 행이 있는 기업만 가업용자산 칸. 정규직·총급여 칸에는 「위반 기업의 수치」 안내. page 622줄이므로 `components/calc/inheritance/postmgmt/FamilyBusinessUnitsFields.tsx`로 분리.
- 공제액 직접 입력은 기업별 공제분이 없다 → 단일 모드 유지(사용자가 「공제받은 금액」을 고칠 수 있다).

## 5. 옛 이력

| 경우 | 처리 |
|---|---|
| 저장된 결과 그대로 보기 | 안 바뀜. meta에 `businesses`가 없어 링크는 종전 형식. 저장 결과에 `multipleBusinessDetail`이 있으면 「다시 계산하면 기업별로 고를 수 있습니다」 한 줄 |
| 다시 계산, 추가 가업에 규모·매출 없음 | ⑧·⑫·4단계 진행에서 입력 요구(0 간주 없음) |
| 다시 계산, 특구 칸 없음 | 꺼짐 = 특구 아님. 2년 내 대표 아님이면 그 기업은 제외 사유와 함께 빠짐 |
| 공제액 직접 입력 이력 | 변화 없음 |
| 옛 사후관리 링크 | 변화 없음 |

store migration 불필요(undefined = 미입력).

## 6. 동기화 지점

| 지점 | 작업 |
|---|---|
| ① 타입 | `inheritance-family-business.types.ts`, `…-postmgmt.types.ts`, `AdditionalFamilyBusiness`(UI) |
| ②③ | 빈 행 초기값 그대로. normalize 변경 없음(㊹의 새 칸만 `shared.ts`) |
| ④⑬ | `familyBusiness` 통째 전달(변경 없음). ㊹ 칸은 `InheritanceTaxForm.tsx`에 추가 |
| ⑤ | `FbAdditionalBusinessesSection`(370줄), 부모 `FamilyBusinessEligibilitySection`(720줄 — 800 넘지 않게 미리보기 계산을 `lib/calc/family-business-form-values.ts`로) |
| ⑥ | 해당 없음(`InheritanceReviewSummary`는 입력 여부만 봄) |
| ⑦ | `FamilyBusinessDetailCard`(제외 사유의 규모 문맥·특구 행), `deduction-besshi-data.ts`(제외 기업의 금액 행을 `businessKey`로 거름, 제외 주석을 사유별로, 대체 기업의 매출 사용), breakdown의 2016 전용 문구를 사유별로, 사후관리 링크 |
| ⑧ | `family-business-input-issues.ts` |
| ⑨⑩⑪ | 해당 없음 |
| ⑫ | `family-business-inheritance-schema.ts`에 추가 행 5필드. 검사는 `familyBusinessInputIssues` 재사용 |
| ⑭ | route는 `deductionInput` spread(변경 없음) — ⑫ anchor로 도달 확인 |
| 미리보기 | 순차공제 미리보기가 `judged`를 받아 제외 기업을 뺀다. 「실제 공제액은 0원 (상증령 §15④)」의 조문 인용 삭제 |

## 7. 케이스 매트릭스와 anchor

§0의 기본 입력. `[공제, 결정세액]`.

| # | 조건 | 기대 |
|---|---|---|
| A0 | 둘 다 중소 통과 | [150억, 1,733,875,000] 불변 |
| A1 | 추가 중견 매출 6,000억 | [100억, 4,158,875,000] |
| A2 | 주 중소 자산 6,000억 | [50억, 6,583,875,000] |
| A3 | 둘 다 초과 | [0, 9,008,875,000] |
| B1 | 주만 특구, 대표 아님 | [100억, 4,158,875,000] |
| B2 | 추가만 특구, 대표 아님 | [50억, 6,583,875,000] |
| B3 | 둘 다 특구, 대표 아님 | 150억 |
| B4 | B1을 2024.2.28. 상속으로 | 0 |
| B5 | 대표 취임, 주만 특구 | 150억, meta ofz = [true,false], `ofzExemptionActive=false` |
| C1 | 주 중견 + 추가 중소, `heirOtherEstateValue` 1조 | [50억, 6,583,875,000] |
| C2 | 주 중소 + 추가 중견, 〃 | [100억, 4,158,875,000] |
| C3 | 둘 다 중견, 〃 | [0, 9,008,875,000] |
| C4 | 공동 상속인 1명만 초과 | 초과자의 중견 몫만 감소, 중소 몫 유지 |
| D1 | 공제액 직접 입력 + 연수만 있는 행 | ⑧·⑫ 통과, 금액 불변 |
| D2 | 추가 행 규모 미선택 / 중견 매출 빈칸 | ⑧·⑫·4단계 같은 문구 |
| D3 | 2016-06-01, 추가 중견 | `priorYearRevenue` 요구 + 확인 토글 |

사후관리(A0 결과의 당초 신고: 과세가액 19,995,000,000 · 공제합계 155억 · 한도 19,995,000,000, 사망 2026-06-01, 신고기한 2026-12-31, 위반 2028-06-30, 연 3.1%). `[산입, 추징, 이자]`.

| # | 위반 | 기대 |
|---|---|---|
| P0 | `biz` 없음, 1년 휴업 | [150억, 75억, 348,431,506] 불변 |
| P1 | 추가 가업 휴업 | [50억, 25억, 116,143,835] |
| P2 | 주 가업 휴업 | [100억, 50억, 232,287,671] |
| P3 | 추가 가업 자산 40억 중 20억 처분 | [25억, 12.5억, 58,071,917] |
| P4 | 추가 가업 30% 처분 | 0(40% 미만, 다른 기업과 합산 안 함) |
| P5 | 특구 기업 대표 미종사 / 비특구 기업 | 0 / 산입 |
| P6 | 기업 미선택 | 입력 오류 |
| P7 | 링크 왕복: meta → `biz` → 폼. 형식 오류·합계 불일치 | 단일 모드 |

테스트 파일(수정 전 실패 확인 후):
`__tests__/tax-engine/inheritance/family-business-per-business.anchor.test.ts`, `…/family-business-postmgmt-per-business.anchor.test.ts`, `__tests__/calc/inheritance-additional-family-business-parity.anchor.test.ts`(⑧·⑫ 확장), `__tests__/components/inheritance-25-2-postmgmt-link.anchor.test.tsx`(링크 확장).
회귀: `npx vitest run __tests__/tax-engine/inheritance/ __tests__/calc/ __tests__/components/`, `npx tsc --noEmit`.
기존 `family-business-2016-scale-up` anchor는 추가 행에 매출·자산이 없으면 ⑧ 단언이 바뀔 수 있다. 픽스처에 값을 채운다(단언 완화 금지).

## 8. ㊸~㊺ 구현 위치

### ㊸ 같은 사람 중복
- `lib/calc/cohabitant-duplicate-heir-rule.ts`에 상속인끼리·동거가족끼리 검사 추가. 같은 사람 = 기존 기준(생년월일 같음 + 성명 같음 또는 한쪽 빈칸, 주민번호는 `withResidentNumberIdentity`).
- 상속인은 법인을 뺀 모든 카드. 둘 중 하나가 대습 카드(`substituteGroupId`)면 차단 대신 경고.
- 호출: `inheritance-validate.ts`(234), `InheritanceTaxFormErrors.ts`(263), `inheritance-gift-required-refines.ts`. 경고는 엔진 `warnings`(`inheritance-tax.ts` 또는 deduction step)와 1단계 ToneCard.

### ㊹ 2016.1.1.~2.4. 영농 직접 입력
- 새 칸 `deductionInput.farmingWholeReceivedConfirmed?: boolean`.
- 술어(`farming-asset-eligibility.ts`): `farmingRequiresWholeTransfer` && 영농 분류 자산 0건 && 직접 입력값 > 0 && 미확인.
- 3a 방식대로 차단하지 않고 영농공제 0 + 사유: `inheritance-farming-deduction.ts`.
- ①②③ `shared.ts`, ④ `InheritanceTaxForm.tsx`, ⑤ Step4Deductions 영농 칸 아래 ToggleCard(713줄 — 작은 컴포넌트로), ⑫ `property-valuation-input.ts`(431 근처).
- 옛 이력은 다시 계산하면 0 + 사유. 테스트로 고정.

### ㊺ 손자녀·4촌·대습의 상속포기 안내
- `HeirEditor.tsx`(713줄): `canRenounce`가 false인 손자녀 수유자·4촌·대습 카드에 안내(작은 컴포넌트). 「카드를 지우지 말고, 재산·채무·장례비는 다른 상속인에게 배분. 채무·장례비는 항목으로 입력.」
- `prior-gift/GiftRowManualDoneeBlock.tsx`(121)의 「아직 계산할 수 없습니다」를 같은 방법 안내로 고친다. 구현 때 jsdom으로 「카드 유지 + 배분 0」에서 증여 합산이 10년인지 확인한다.

## 9. 순서와 남는 것

1. anchor A·B·C(실패 확인) → 타입·per-business·엔진 → ⑧⑫·진행 → UI·미리보기·결과·별지 → 사후관리 → ㊸~㊺.

고치지 않고 보고할 것:
- 추가 가업의 업종 판정 없음(㊷ 범위는 규모·매출).
- 대표이사 취임 등 상속인 요건을 기업마다 따로 입력할 수 없음.
- 공제액 직접 입력은 기업별 공제분을 알 수 없음.
- 중소 자산 5천억 식을 2016년 등 모든 시기에 같이 적용하는 현행 방식을 추가 가업에도 따른다. 시기별 근거는 확인 필요.
- 영농 분류를 일부만 한 경우의 안내 없음(㊹ 범위 밖).
