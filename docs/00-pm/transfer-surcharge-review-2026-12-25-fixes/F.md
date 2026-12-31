# 수정 계획 — 묶음 F 「재개발 · 청산금 · 부담부증여 · 위기 취득 · 용도변경」

- 대상: `docs/review/transfer-surcharge-2026-12-25/` 보고서의 WP-6 · WP-10, 항목 26건.
- 기준: master `e2238e328`. 아래 file:line은 이 시점의 코드에서 다시 확인했다.
- 결정: `docs/review/transfer-surcharge-2026-12-25/decisions.md`의 Q-6 · 17 · 18 · 19 · 29 · 30 · 31 · 32 · 33 · 41 · 42 · 52.
- 실측: `probes/F/`의 probe와 관측 기록. 모두 **고치기 전 코드**의 값이다. 금액은 따로 적지 않으면 산출세액이고, 「총」은 지방소득세를 더한 총세액이다.
- 이미 해결된 항목은 없다. high · medium 항목은 모두 지금 코드에서 재현했고, low 항목은 해당 줄이 그대로 남아 있다.
- (교차 검토) 기준 커밋 뒤로 소스(`lib` · `app` · `components` · `__tests__`)는 바뀌지 않았다. probe 01 · 02 · 03 · 05 · 07을 다시 돌려 관측 기록과 글자까지 같은 값을 얻었다. 교차 검토가 새로 잰 값은 `probes/F/`의 `x1_rebuild` · `x2_usage` · `x3_bound` 관측 기록에 있고, 고친 줄에는 「(교차 검토)」를 붙였다. 정정 목록은 8절에 있다.

## 0. 요약

| PR | 내용 | 항목 | 세액 변화 |
|---|---|---|---|
| **F1** | 재개발 · 권리 결과, 청산금 | SR-33 · 34 · 37 · 38 · 39 · 89 · 90 · 91 · 95 · 138 (10건) | SR-33 · 34 |
| **F2** | 취득 경위 · 위기 취득 · 용도변경 | SR-08 · 35 · 51 · 52 · 53 · 54 · 55 · 56 · 92 · 94 · 119 · 144 (12건) | SR-08 · 35 · 52 · 53 · 54 · 55 · 56(판정) · 144 |
| **F3** | 부담부증여 · 증여세 마법사 | SR-36 · 88 · 93 · 96 (4건) | SR-36 · 93 |

- 순서는 F1 → F2 → F3이다. 세 PR이 `transfer-tax-surcharge-predicate.ts`를 함께 고친다. F1과 F2는 W3 문구와 `transfer-tax-redev-surcharge-notices.ts`를, F1과 F3은 `burdenedGiftSurchargeSuspendedNotice`를 함께 고친다.
- 묶음 B의 PR도 `transfer-tax.ts` · `transfer-tax-redevelopment.ts` · `transfer-tax-redevelopment-branch.ts` · `multi-house-surcharge.ts` · `MultiHouseSurchargeDetailCard.tsx`를 연다. 나중에 들어가는 쪽이 줄 번호와 줄 수를 다시 잰다.

## 1. 항목 표

| SR | 심각도 | 결정 | PR | 한 줄 |
|---|---|---|---|---|
| SR-08 | high | Q-6 | F2 | 2025.2.28. 이후 계약의 용도변경 특약 건물에 중과를 적용한다 |
| SR-33 | medium | Q-17 | F1 | 청산금 동시신고가 청산금 몫을 신축주택 양도일의 현황으로 판정한다 |
| SR-34 | medium | Q-18 | F1 | 토지만 출자한 조합원의 청산금에 주택 중과를 적용한다 |
| SR-35 | medium | — | F2 | 상속받은 토지 · 상가로 완공된 주택을 「상속받은 주택」으로 본다 |
| SR-36 | medium | Q-19 | F3 | 증여세 마법사에 조합원입주권 · 분양권 수 칸이 없다 |
| SR-37 | medium | — | F1 | 권리 양도 결과에 중과 유예 배너와 판정 상세가 나온다 |
| SR-38 | medium | — | F1 | 재개발 결과에 중과 판정의 확인 필요 경고와 세율 배제 표지가 없다 |
| SR-39 | medium | — | F1 | 승계조합원 카드의 「적용 세율」이 실제 세율과 다르다 |
| SR-51 | medium | Q-29 | F2 | 토지와 건물의 취득일이 위기 취득 창의 안팎으로 갈려도 고지가 없다 |
| SR-52 | medium | Q-30 | F2 | 원조합원 주택 행은 증여 · 상속 경위를 보지 않는다 |
| SR-53 | medium | — | F2 | 재개발 APT 증여에 증여 당시 세대를 묻지 않는다 |
| SR-54 | medium | Q-31 | F2 | 상속받은 토지를 출자한 완공 주택에 104-0-10 배제를 적용한다 |
| SR-55 | medium | Q-32 | F2 | 입주권을 증여 · 상속받은 승계조합원의 특례 적용이 경로마다 다르다 |
| SR-56 | medium | Q-33 | F2 | 「상가 · 토지 출자」 보유 행을 상가로 확정해 특례를 막는다 |
| SR-138 | medium | Q-18 | F1 | 토지 출자 청산금에 비사업용 토지 확인 고지가 없다 |
| SR-144 | medium | Q-52 | F2 | 자가 재건축 주택의 위기 취득을 완공일로 판정한다 |
| SR-88 | low | — | F3 | 증여세 마법사의 상속 5년 이내 주택에 7호 고지가 없다 |
| SR-89 | low | — | F1 | 특례세율 재개발 결과에 2028년 장기거주 소득공제 고지가 나온다 |
| SR-90 | low | — | F1 | 청산금 단독신고에 해소할 수 없는 준공일 고지가 나온다 |
| SR-91 | low | — | F1 | 부담부증여 재개발 결과에 한시 유예 근거 고지가 없다 |
| SR-92 | low(안전망) | — | F2 | 이월과세 주택의 위기 취득 판정일 주석 두 곳이 서로 맞지 않는다 |
| SR-93 | low | Q-41 | F3 | 부담부증여에 11호 · 나목 · 다목을 매매처럼 적용한다 |
| SR-94 | low | Q-42 | F2 | 원조합원 블록이 단기세율 기산일을 알리지 않는다 |
| SR-95 | low | — | F1 | 계산 단계에 내부 값 `multi_house_3plus`가 나온다 |
| SR-96 | low | — | F3 | 증여세 마법사 카드가 장기보유특별공제 배제 사유를 적지 않는다 |
| SR-119 | low | — | F2 | 근거에 직접 해석례가 빠져 있다 |

## 2. PR F1 — 재개발 · 권리 결과, 청산금

### 2.1 커밋 순서

1. **SR-38 · 89 · 90 · 95** — 재개발 결과의 경고 · 표지 · 계산 단계
2. **SR-37 · 39** — 권리 결과의 중과 표시, 승계조합원 카드의 세율
3. **SR-91** — 부담부증여 한시 유예 고지
4. **SR-34 · 138** — 토지 출자 청산금
5. **SR-33** — 청산금 동시신고 차단, 「따로 계산」 답, 고지, 묶음 형제

세액이 바뀌는 4번과 5번을 뒤에 둔다. 1~3번은 세액이 그대로인지로 확인한다.

### 2.2 고칠 곳

**SR-38**
- `lib/tax-engine/transfer-tax-redev-surcharge-notices.ts` — `result.warnings.filter(...)`가 W1 · W2 두 문장만 옮긴다. 나머지 경고도 옮긴다. 겸용이 이미 이렇게 한다(`transfer-tax-mixed-use.ts:242-249`).
- `CRISIS_HOUSE_CONTRIBUTED_NOTICE`는 옮기지 않는다. 같은 함수가 준공일로 다시 계산해 따로 싣는다. 이미 `warnings`에 있는 문장도 한 번만 싣는다.
- 취득 경위 배제 문장(`crisisOriginNotice`)은 재개발 경로 어디에서도 싣지 않는다. 위 변경으로 명부 있는 경로는 해소된다. 명부 없는 경로는 `transfer-tax-redevelopment-steps.ts:340`의 `resolveSurchargeApplication` 뒤에 더한다. 일반 주택은 `transfer-tax.ts:565-567`, 겸용은 `transfer-tax-mixed-use.ts:295-296`이 같은 일을 한다.
- 옮겨질 9호 경고(`multi-house-surcharge.ts:546` 「… 1억원 이하 중과배제(…) 해당 여부를 판정하지 못했습니다」)에는 정비구역 단서가 없다. 문장 끝에 「(정비구역 · 사업시행구역에 있는 주택은 제외)」를 더한다. 이 문장을 보는 테스트 3곳과 E2E 1곳은 모두 부분 일치라 그대로 통과할 것으로 읽었다(돌려서 확인한다). (교차 검토) 단서 문언은 영 §167의10①9호 단서 「정비구역 … 으로 지정ㆍ고시된 지역 또는 … 사업시행구역에 소재하는 주택은 제외한다」를 따른다. 양도 주택의 정비구역 답(`sellingHouseExclusion.redevelopmentZoneAnswer`)을 이미 받는 경로에서는 그 답으로 판정하므로 괄호가 답과 어긋나지 않는지 구현 때 확인한다.
- 최상위 결과에 `rateSurchargeStatutoryExcluded`를 싣는다(`transfer-tax-redevelopment.ts:551 · 565`). 일반 주택은 `transfer-tax-normal-return.ts:224-226`에서 싣는다.
- 묶음의 세율군은 바뀌지 않는다. 완공 APT 종전 2010-04-15 · 3주택 · 토지 묶음은 지금도 `progressive`이고 산출 400,035,000이다(probe 12).

**SR-89** — `transfer-amendment-2027.ts:92`가 `rateSurchargeStatutoryExcluded`를 읽는다. 위 표지를 실으면 함께 해소된다.

**SR-90** — 같은 함수에서 `redev.receiveOnlyMode === true`면 W3 · W3′를 만들지 않는다. 청산금은 종전주택의 분할양도라 준공일이 결론을 가르지 않는다.

**SR-95** — `transfer-tax-redevelopment-steps.ts:499-507`의 다주택 단계.
- `중과 유형 multi_house_3plus` → `중과 유형 1세대 3주택 이상`(2주택이면 `1세대 2주택`). 라벨은 기존 한국어 라벨 함수를 쓴다.
- (교차 검토) 인용을 원문대로 고친다. 법 §95②(시행 2026.7.1. 본문, 다시 읽음)의 괄호는 「(제104조제3항에 따른 미등기양도자산과 같은 조 제7항 각 호에 따른 자산은 제외한다)」이다. 「같은 조」만 떼어 적으면 어느 조인지 알 수 없으므로 괄호 전체를 적거나 「§104⑦ 각 호에 따른 자산」으로 풀어 쓴다. 같은 파일 `:323-324` 주석이 이미 괄호 전체를 적고 있다. 미등기 단계(`:491`)는 같은 괄호의 앞부분을 「…」로 줄여 적는다.
- 미등기 단계(`:489-497`)는 고치지 않는다.

**SR-37**
- `transfer-tax-surcharge-predicate.ts:309-316` `isSuspended`에 `isSubjectAsset &&`를 건다. 같은 함수의 다른 세 값은 이미 걸려 있다.
- `transfer-tax-finalize.ts:578-585` `multiHouseSurchargeDetail`과 `surchargeSuspension*`에도 자산 종류 조건을 건다.
- `multiHouseSurchargeEvaluation`은 그대로 둔다. 다건 재판정과 `transfer.route.ms04-grace-rights.anchor.test.ts`가 읽는다.
- `bundled-route.ts:515-520`이 `multiHouseSurchargeDetail.isRegulatedAtTransfer`를 읽는다. 양도 자산이 권리인 묶음에서 이 고지가 필요한지 구현 때 확인한다.

**SR-39**
- `redevelopment-successor.ts:162-173`은 보유 개월 수만 보고 라벨을 정한다. 엔진의 `rateLabel`을 지우지 않고, 카드(`RedevelopmentDetailCard.tsx:285 · 301-303`)가 결과의 `appliedRate` · `rateClause` · `surchargeRate`로 적용 세율을 적게 한다.
- `rateLabel`을 읽는 곳은 이 카드와 case-48 테스트뿐이다. 카드가 읽지 않게 되면 필드와 계산을 함께 지운다. 남기면 틀린 값이 결과에 남는다.
- 중과가 채택되면 「§104⑦3호(기본세율 + 30%p)」처럼 조문으로 적는다. 카드의 「1년 미만 70%」 고정 설명은 `rateClause`가 `104-1-3`일 때만 보인다.

**SR-91**
- `burdened-gift-eligibility.ts:146-155` `burdenedGiftSurchargeSuspendedNotice`에 양도일과 유예 근거 목을 인자로 더한다.
  - 양도일이 2026.2.27. 전이면 목을 적지 않는다. 그 전에는 목이 없었다. (교차 검토) 날짜와 목 붙이기는 새로 짜지 않고 기존 `SURCHARGE_TRANSITION.ITEMS_FROM` · `transitionItemCitation`(`legal-codes/surcharge-transition.ts:29 · 56`)을 쓴다. 같은 규칙이 두 벌이 되지 않게 한다.
  - 근거가 나목 · 다목이면 「가목 … 2026년 5월 9일까지」 문장을 쓰지 않는다. 지금은 다목으로 유예된 2026-07-20 증여에도 가목 문장이 나온다(실측).
  - 권리를 포함한 세대의 조문은 `surchargeTransitionClause`(`legal-codes/surcharge-transition.ts`)로 정한다.
- 호출은 `transfer-tax.ts:578-580`과 `mixed-use-burdened-gift.ts:389-397`이다. 재개발은 `transfer-tax-redevelopment-branch.ts` 끝의 `return redevResult` 앞에 같은 호출을 더한다.

**SR-34 · 138**
- `transfer-tax-surcharge-predicate.ts:250` `isSubjectAsset`에서 「토지만 출자한 원조합원의 청산금 수령 단독신고」를 뺀다. 이 값 하나가 장기보유특별공제 배제와 세율 가산을 함께 닫는다.
- (교차 검토 · 정정) `transfer-tax-aggregate-helpers.ts`는 고치지 않는다. `classifyRateGroup`의 `isHousingLike`(`:68-71`)는 `housing` · `right_to_move_in` · `presale_right`뿐이라 재개발 APT(`propertyType === "redevelopment_apt"` — probe x3 L2에서 확인)는 `multiHouseByInput`(`:137-142`)에 들지 않는다. probe 12의 `multi_house_surcharge` 군은 결과의 `surchargeType`을 읽는 `multiHouseByResult`(`:127-128`)가 만든 것이다. `isSubjectAsset`을 닫으면 `surchargeType`이 실리지 않아 묶음의 세율군도 함께 `progressive`가 된다. F1-34-2 anchor가 이것을 고정한다.
- 술어는 `transfer-tax-redevelopment-settlement.ts`에 하나만 둔다(이름 안: `isLandContributedReceiveOnly`). (교차 검토) 「토지만 출자한 원조합원 완공 APT」 판정은 기존 `isLandContributedOriginalApt`(`one-house/redev-apt-judgment-input.ts:74`)를 그대로 쓰고 `receiveOnlyMode === true`만 더한다. SR-33의 차단 함수(`lib/calc`)도 같은 사실을 폼 값으로 읽으므로 두 쪽의 조건을 anchor 하나로 묶어 확인한다.
- 고지 두 문장을 단독신고 결과에 싣는다. 함수는 `transfer-tax-redevelopment-land-apt-notices.ts`(176줄)에 둔다.
  - 「토지만 출자한 조합원의 청산금은 종전 토지의 양도로 보아 다주택 중과를 적용하지 않았습니다. 이 경우를 정면으로 정한 해석은 찾지 못했습니다. 그 토지가 양도 당시 같은 세대 주택의 부수토지였다면 중과 대상일 수 있습니다 — 확인이 필요합니다.」 중과 요건(조정대상지역 · 주택과 권리의 합 2 이상)을 갖춘 세대에만 낸다. (교차 검토) 둘째 문장을 더했다. 근거가 문언 해석뿐이고 직접 해석이 0건이라는 사실을 고지가 함께 알려야 한다.
  - 「출자한 토지가 비사업용 토지이면 세율이 달라질 수 있습니다 — 확인이 필요합니다.」 주택 수와 무관하게 토지 출자 단독신고 전부에 낸다.
- 비사업용 토지 칸은 만들지 않는다(Q-18). `SpecialSituationSection.tsx:133-135`와 `transfer-tax-api.ts:561`이 이 자산에서 칸을 닫는 것도 그대로 둔다.
- 동시신고는 세율이 하나라 청산금 몫만 뺄 수 없다. SR-33의 차단 함수에 조건을 하나 더해 나눠 계산하게 한다(아래).

**SR-33**

새 파일 `lib/calc/redev-settlement-window.ts`에 판정 함수 하나를 두고 ⑧과 ⑫가 함께 읽는다. 공통 조건은 다음과 같다.
- 완공 APT · 청산금 수령 · 수령액 > 0 · 단독신고 아님 · 승계조합원 아님 · 두 양도일이 같은 해 · 「따로 계산」 답 없음
- 조정대상지역이고 세대의 주택과 권리의 합이 2 이상

공통 조건을 채우고 아래 중 하나면 막는다.

| 사유 | 조건 | 결정 |
|---|---|---|
| 유예 창 경계 | 청산금 양도일과 신축주택 양도일 중 하나만 `SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW`(2022-05-10~2026-05-09) 안 | Q-17 |
| 토지 출자 | 토지만 출자한 원조합원 ∧ 신축주택 양도일이 `MULTI_HOUSE_SURCHARGE_START_DATE` 이후이고 유예 창 밖 | Q-18 |

- 나목 · 다목 경과조치를 입력한 신축주택은 창 밖이어도 유예될 수 있다. 이때는 막지 않고 고지로 둔다.
- (교차 검토) 날짜만으로 결론이 갈리는 경계는 유예 창 말고 둘이 더 있다. 중과 시행일 2018.4.1.(`MULTI_HOUSE_SURCHARGE_START_DATE`)과 가산율이 10%p · 20%p에서 20%p · 30%p로 오른 2021.6.1.이다. 지금 코드의 실측(probe x3, 2주택 · 주택 출자):

  | 청산금 양도일 / 신축 양도일 | 동시신고 | 청산금 단독 + 신축분만 | 합산 신고 때 | 차이 |
  |---|---|---|---|---|
  | 2018-03-20 / 2018-04-10 | 639,300,000 | 12,846,666 + 581,522,220 | 595,668,886 | 43,631,114 |
  | 2021-05-20 / 2021-06-10 | 777,975,000 | 33,975,000 + 705,752,776 | 741,352,776 | 36,622,224 |

  「합산 신고 때」는 기본공제 250만원을 먼저 양도한 청산금에 한 번만 두고 신축분에 250만원 × 그 세율(52% · 65%)을 더한 손계산이다. Q-17의 확정 문언은 「유예 창 경계」만 막으라고 했으므로 이 계획의 기본안은 두 경계를 막지 않고 아래 고지 대상에 둔다. 두 경계까지 막을지는 6절 질문으로 올린다.
- 두 날이 다른 해면 지금도 청산금분을 뺀다(`isAptSettlementOtherYear`). 막지 않는다.
- ⑧ 위치: `transfer-tax-validate-redev.ts:268-275`(토지 출자 분기)와 `:444-451`(주택 분기)의 청산금 양도일 필수 검사 바로 뒤. 토지 분기는 일찍 반환하므로 두 곳 모두 필요하다.
- ⑫ 위치: `transfer-tax-schema-required-refines.ts:501-509` 뒤. 컴패니언은 `transfer-tax-schema-redev-order-refine.ts:63` `refineCompanionRedevCompletion`.
- 문구 안: 「청산금 양도일과 신축주택 양도일의 다주택 중과 결론이 다를 수 있어 한 번에 계산할 수 없습니다. 이 화면에서는 「청산금분을 빼고 신축주택분만 계산」을 고르고, 청산금분은 「청산금 수령 단독 신고」로 따로 계산하세요.」

막기만 하면 신축주택분을 계산할 방법이 없다. 묶음 양도로도 두 몫을 한 번에 계산할 수 없다. ⑧이 같은 날 양도한 주택 2채로 보아 막고, API로 보내도 청산금 카드를 묶음 양도일로 판정해 777,435,000이 나온다(probe 08). 그래서 「따로 계산」 답을 만든다.
- 엔진 `isAptSettlementOtherYear`(`transfer-tax-redevelopment-settlement.ts:49-65`)가 새 표지에도 참이 되게 한다. 신축주택분만 계산하는 경로(705,212,776)를 그대로 쓴다.
- `redevAptSettlementOtherYearNotice`(`-land-apt-notices.ts:168`)의 문구를 사유로 가른다. 같은 해면 「두 계산에 기본공제 250만원이 각각 들어갑니다. 같은 해 양도이니 신고할 때 합산하고 기본공제는 한 번만 적용하세요」를 적는다.
- (교차 검토 · 정정) `FilingFormTableColumns.ts:102-103`과 `RedevelopmentDetailCard.tsx:578-579`의 「다른 해」는 화면 문구가 아니라 주석이다. 두 곳은 결과의 `settlementOtherYearExcluded`만 읽어 청산금 열 · 블록을 감춘다. 엔진이 새 표지에서도 이 echo를 함께 싣게 하면 코드는 그대로 동작하고, 주석만 「다른 해이거나 따로 계산」으로 고친다. 사용자에게 보이는 문구는 엔진의 경고(`redevAptSettlementOtherYearNotice`) 하나다.
- (교차 검토) `isAptSettlementOtherYear`를 읽는 곳은 네 곳이고(`redevelopment-branches.ts:458` 청산금분 제외와 echo · `transfer-tax-redevelopment-steps.ts:300` 청산금분 1주택 미판정 경고 · `-land-apt-notices.ts:131` 단기세율 고지 · `:168` 제외 고지), 그 echo를 엔진 안에서 읽는 곳이 하나 더 있다(`-settlement.ts:131`). 함수 이름이 「다른 해」라 새 표지를 그 안에 넣으면 이름과 뜻이 어긋난다. 이름을 「청산금분을 이 계산에서 뺐는가」로 바꾸거나 감싸는 술어를 하나 두고 네 곳이 그것을 읽게 한다.

막지 않는 동시신고에는 고지를 낸다(Q-17의 나).
- 조건: 두 날이 다르고, 같은 해이고, 어느 한 날이라도 조정대상지역이고, 「따로 계산」이 아니다. 1주택 세대가 「청산금 양도일에도 1주택」이라고 답했으면(`oneHouseAtSettlementSale === true`) 내지 않는다.
- 문구 안: 「청산금 몫은 청산금 양도일의 주택 수 · 조정대상지역 지정 현황 · 그 날 시행 중인 중과 규정으로 판정해야 합니다. 두 날의 현황이나 규정이 다르면 청산금분을 단독 신고로 나눠 계산하세요 — 확인이 필요합니다.」 (교차 검토) 「그 날 시행 중인 중과 규정」을 더했다. 위 두 경계(2018.4.1. · 2021.6.1.)가 이 고지로 떨어지기 때문이다.
- 자리는 `transfer-tax-redevelopment-branch.ts:139-141`의 `warnings.push` 옆이다.

형제 결함(이번에 찾음): 청산금 단독신고 카드와 토지를 함께 양도하는 묶음은 청산금 카드를 묶음 양도일로 판정한다. ⑧에 막히지 않는다.

| 청산금 양도일 / 묶음 양도일(2026) | 2주택 | 3주택 | 청산금 양도일 현황 |
|---|---|---|---|
| 05-05 / 05-08 | 24,207,222 | 24,207,222 | 유예 — 맞다 |
| 05-05 / 05-20 | 48,736,111 | 59,597,222 | 유예 — 틀리다 |
| 05-20 / 05-08 | 24,207,222 | 24,207,222 | 중과 — 틀리다 |
| 05-20 / 05-20 | 48,736,111 | 59,597,222 | 중과 — 맞다 |

- `lib/calc/bundle-receive-only.ts` `bundleReceiveOnlyIssue`에 같은 창 경계 조건을 더한다. ⑧(`transfer-tax-validate.ts:551-563`)과 ⑫가 이미 함께 읽는다.
- 토지 출자 단독신고는 SR-34로 중과가 닫히므로 이 조건에서 뺀다.

### 2.3 새 입력 필드의 14지점 — `redevSettlementSeparate` → `redevelopment.settlementSeparate`

같은 자리를 지나는 기존 필드 `redevOneHouseAtSettlementSale`을 따라간다.

| 지점 | 위치 | 할 일 |
|---|---|---|
| ① 폼 타입 | `calc-wizard-asset-redev.ts:220-235` 옆 | `redevSettlementSeparate: "" \| "yes"` |
| ② 초기값 | `calc-wizard-asset-factory.ts:655` 옆 | `""` |
| ③ 옛 저장값 | `calc-wizard-asset-migrate.ts:518` 옆 | 없으면 `""` |
| ④ API 변환 | `transfer-tax-api-redev.ts:235-239` 옆 | 범위 술어가 참이고 `"yes"`일 때만 `true` |
| ⑤ 화면 | `RedevelopmentBlockCards.tsx:445-470` 옆 | `ToggleCard` 「청산금분을 빼고 신축주택분만 계산」 |
| ⑤ 범위 술어 | `redev-field-scope.ts:117-134 · 227-228` | 완공 APT · 청산금 수령 · 동시신고 · 두 날이 다르고 같은 해일 때 보인다. 닫히면 초기화 |
| ⑥ 사이드바 | — | 청산금분 표시가 새 표지에서도 빠지는지 확인 |
| ⑦ 결과 | 기존 `settlementOtherYearExcluded` echo(타입 `:729-732`) | 사유 구분용 echo `settlementSeparateExcluded?: true`를 더한다 |
| ⑧ 검증 | 위 차단 함수 | 답이 `"yes"`면 막지 않는다 |
| ⑨⑩ enum | — | 해당 없음(불리언) |
| ⑪ 취득일 fallback | — | 해당 없음 |
| ⑫ Zod | `transfer-tax-redevelopment-schema.ts:63` 옆 | `z.boolean().optional()` |
| ⑬ body | ④의 `redevelopment` 객체에 실린다 | 별도 작업 없음. 전송을 anchor로 확인 |
| ⑭ route | `app/api/calc/transfer/engine-input.ts:535 · 567-600`의 `redevelopment` 매핑 (교차 검토 — 위치를 적었다) | 불리언이라 변환 없음. 도달을 anchor로 확인 |
| ④⑫ 함께 양도 카드 | (교차 검토) 묶음의 컴패니언 카드도 재개발 자산일 수 있다(probe 08). ④는 같은 함수(`transfer-tax-api-redev.ts`), ⑫는 같은 스키마를 지나는지 확인한다 | 컴패니언 카드에서 표지가 실리는지 anchor로 확인. 범위 술어가 「동시신고」만 열므로 단독신고 카드에는 실리지 않아야 한다 |

### 2.4 새 anchor

기본 시료는 강남 역삼(`1168010600`) · 양도가 15억 · 종전주택 2005-03-01 · 인가 2017-06-01 · 권리가액 9억 · 종전 취득가 4억 · 다른 주택 기준시가 9억이다.

| 이름 | 입력 | 지금 | 기대 |
|---|---|---|---|
| F1-33-1 | 청산금 2억 2026-03-02, 신축 2026-07-01, 2주택 | 777,435,000, ⑧ 0건 | ⑧ 1건, route 400 |
| F1-33-2 | 청산금 2022-04-01, 신축 2022-06-01, 2주택 | 345,750,000 | ⑧ 1건, route 400 |
| F1-33-3 | F1-33-1 + 「따로 계산」 | 답이 없음 | 705,212,776 + 합산 신고 고지 |
| F1-33-4 | 청산금 단독신고 2026-03-02, 2주택 | 12,306,666 | 12,306,666 |
| F1-33-5 | 청산금 2026-06-01, 신축 2026-07-01, 2주택(주택 출자) | 777,435,000, 고지 0 | 777,435,000 + 고지 |
| F1-33-6 | 1주택, 청산금 2026-06-02, 신축 2026-08-04 | 71,914,444 | 71,914,444, 차단 없음 |
| F1-33-7 | 청산금 2025-03-02(다른 해) | 705,212,776 | 705,212,776, 차단 없음 |
| F1-33-8 | 묶음 05-05/05-20 · 05-20/05-08 | 위 표 | ⑧ 1건, route 400 |
| F1-33-9 | (교차 검토) 청산금 2018-03-20 / 신축 2018-04-10, 청산금 2021-05-20 / 신축 2021-06-10, 2주택 | 639,300,000 / 777,975,000, 고지 0 | 기본안: 세액 같음 + 고지(6절 질문의 답에 따라 ⑧ 1건으로 바뀐다) |
| F1-34-1 | 토지 출자 단독 2026-07-01, 1 · 2 · 3주택 | 12,306,666 / 44,296,111 / 55,157,222 | 셋 다 12,306,666 |
| F1-34-2 | 토지 출자 단독 + 토지 묶음, 2주택 | 48,736,111 | 24,207,222(1주택 대조값) |
| F1-34-3 | 토지 출자 동시신고, 두 날 모두 유예 창 밖, 2주택 | 777,435,000 | ⑧ 1건, route 400 |
| F1-34-5 | (교차 검토) 토지 출자 동시신고 2026-03-02 / 2026-04-01(둘 다 유예 창 안), 2주택 | 345,210,000, 유예 | 세액 같음, 차단 없음 |
| F1-34-4 | 주택 출자 단독 2026-07-01, 2주택(대조) | 44,296,111 | 44,296,111 |
| F1-138 | 토지 출자 단독 2.4억 · 권리가액 10억 · 2026-07-20 · 1주택 | 18,965,000, 고지 0 | 18,965,000 + 비사업용 토지 고지 |
| F1-37 | 원조합원 · 승계 입주권, 분양권 × 2026-03-04 · 07-04, 3주택 | 332,610,000 / 341,010,000 / 658,500,000 + 배너 또는 상세 카드 | 세액 같음, 배너와 카드 없음 |
| F1-38-1 | 완공 APT 2026-09-18, 2주택, 기준시가 미입력 | 582,510,000, `warnings`에 없음 | 세액 같음, `warnings`에 있음 |
| F1-38-2 | 완공 APT 종전 2010-04-15, 3주택 | 383,010,000, 표지 없음 | 세액 같음, `rateSurchargeStatutoryExcluded: true` |
| F1-89 | 토지 출자 준공 2010-06-01 · 주택 출자 종전 2010-04-15, 2028-03 양도 | 383,010,000 + `long_residence_deduction` | 세액 같음, 고지 없음 |
| F1-90 | 주택 출자 종전 2010 단독신고 2026-07-04, 2주택 | 22,573,889 + 준공일 문장 | 세액 같음, 문장 없음 |
| F1-39 | 승계 준공 2022-12-02 / 2026-01-05 / 2020-01-05(2020-08-10 양도), 3주택 | 실제 0.72 / 0.7 / 0.4, 카드는 기본누진 / 1년 미만 70% / 1년 미만 70% | 카드가 실제 세율을 적는다 |
| F1-91 | 부담부증여 완공 APT(주택 · 토지 출자, 승계) 2026-03-02 | 86,574,000 / 86,574,000 / 99,780,000, 고지 없음 | 세액 같음, 고지 있음 |
| F1-91-2 | 부담부증여 일반 주택 2025-06-02 / 다목 유예 2026-07-20 | 두 경우 모두 「가목」 | 목 표기 없음 / 가목 문장 없음 |
| F1-95 | 3주택 완공 APT | `multi_house_3plus` | 한국어 라벨, 원문 인용 |

F1-39 시료는 `redevSettlementAmount: "0"`과 빈 청산금 방향을 함께 준다. 남아 있으면 ⑧에 막힌다.

손계산으로 확인한 값:
- 나눠 계산한 합계 717,519,442 = 12,306,666 + 705,212,776
- 합산 신고 때 719,144,442. 차이 1,625,000 = 기본공제 2,500,000 × 65%
- 지금 값과의 차이 58,290,558 = 777,435,000 − 719,144,442

### 2.5 뒤집히는 기존 테스트

| 테스트 | 이유 |
|---|---|
| `__tests__/tax-engine/transfer-tax/redevelopment/case-48-successor-member.test.ts:133-137` | `rateLabel`을 단언한다. 카드가 보이는 적용 세율 단언으로 바꾼다 |

돌려서 확인할 테스트(아직 돌리지 않았다):
- `redev-apt-surcharge-holding-start.anchor.test.ts` — W1~W3′, 유예
- `right-to-move-in-surcharge-scope.anchor.test.ts` · `lthd-exclusion-display.anchor.test.ts`
- `bundle-receive-only` 계열 — 제주 · 비조정 시료라 그대로일 것으로 읽었다
- 조정대상지역에서 두 양도일이 다른 재개발 시료들 — `transfer.route.bg-redev-fractional-166-3-scale` · `redev-settlement-high-value-loss` · `bg-redev-fractional-win` · `redev-existing-building-netting` 등. 날짜가 2026-01~02라 차단에는 걸리지 않고, 새 고지가 붙을 수 있다
- (교차 검토) 토지 출자 단독 신고 시료가 든 기존 테스트 다섯 개를 읽었다: `apt-receive-settlement-other-year.anchor.test.ts:86-90` · `redev-sidebar-display-parity.anchor.test.ts` · `sidebar-redev-acq-label.anchor.test.ts` · `transfer.route.redev-receive-settlement-limit.anchor.test.ts` · `redev-apt-surcharge-holding-start.anchor.test.ts:241-298`. 조정대상지역 + 2주택 이상으로 중과를 단언하는 줄은 없어 SR-34로 뒤집히지 않는 것으로 읽었다(돌려서 확인한다)
- (교차 검토) `redevSettlementSaleDate`를 넣는 E2E는 네 파일이다: `e2e/redev-legacy-expense-message-lump.spec.ts` · `e2e/redev-receive-only-filing-total.spec.ts` · `e2e/sidebar-redev-acq-label.spec.ts` · `e2e/_helpers/validation-field-jump-cases-redev.ts`. 새 ⑧ 차단이나 고지 때문에 흐름이 바뀌는지 구현 때 각 시료의 주택 수 · 조정대상지역 · 두 날짜를 본다

### 2.6 줄 수

| 파일 | 지금 | 예상 |
|---|---|---|
| `transfer-tax-redevelopment.ts` | 627 | 약 630 |
| `transfer-tax-redevelopment-branch.ts` | 168 | 약 180 |
| `transfer-tax-redevelopment-steps.ts` | 606 | 약 612 |
| `multi-house-surcharge.ts` | 660 | 661 |
| `transfer-tax-redevelopment-land-apt-notices.ts` | 176 | 약 225 |
| `transfer-tax-redevelopment-settlement.ts` | 219 | 약 235 |
| `transfer-tax-surcharge-predicate.ts` | 442 | 약 450 |
| `transfer-tax-finalize.ts` | 749 | 약 753 |
| `transfer-tax-validate-redev.ts` | 682 | 약 694 |
| `transfer-tax-schema-required-refines.ts` | 664 | 약 676 |
| `RedevelopmentBlockCards.tsx` | 681 | 약 700 |
| `RedevelopmentDetailCard.tsx` | 699 | 약 705 |
| `calc-wizard-asset-migrate.ts` | 776 | 777 |
| `lib/calc/redev-settlement-window.ts` | — | 약 70(새 파일) |

800줄을 넘는 파일은 없다.

## 3. PR F2 — 취득 경위 · 위기 취득 · 용도변경

### 3.1 커밋 순서

1. **SR-52 · 54 · 55** — 취득 경위 판정 규칙(엔진 한 파일)
2. **SR-53** — 재개발 APT의 증여 당시 세대 질문
3. **SR-144** — 자가 재건축 판정일
4. **SR-56** — 보유 행의 「상가 · 토지 출자」 표지와 표 문장
5. **SR-35** — 주택이 아닌 자산을 상속받아 출자한 주택
6. **SR-51 · 94** — 날짜 고지
7. **SR-08** — 용도변경 특약
8. **SR-92 · 119** — 주석과 근거 해석례

### 3.2 고칠 곳

**SR-52 · 54 · 55** — `multi-house-surcharge-crisis-origin.ts:86-103`

지금은 `share`와 `original_member_house`만 경위를 보지 않는다. 판정일의 종류별로 규칙을 다시 정한다.

| 판정일 종류 | 상속 · 증여 경위 | 상가 출자 경위 |
|---|---|---|
| 행 취득일 | 본다(지금과 같다) | 본다(지금과 같다) |
| 지분 취득일 | 보지 않는다(지금과 같다) | 보지 않는다(지금과 같다) |
| 원조합원 종전주택 | 판정일이 증여일 또는 상속개시일과 **같은 날일 때만** 본다(Q-30) | 보지 않는다 |
| 자가 재건축 종전주택 (교차 검토 · 정정) | 날짜가 달라도 **본다**(지금과 같다) | 보지 않는다 |
| 토지 출자 준공일 | 보지 않는다(Q-31) | 본다(지금과 같다) |
| 승계조합원 준공일 | 배제하지 않고 확인 필요 고지를 단다(Q-32) | 해당 없음 |

- 같은 날로 한정하는 이유: Q-30의 질문이 「판정일이 곧 증여일 · 상속개시일인 경우」다. 두 날이 다른 기존 테스트 K-2(행 취득일 2024-01-15, 종전주택 2010-06-01)는 그대로 둔다.
- (교차 검토) 「증여일」은 행 취득일(`acquisitionDate`), 「상속개시일」은 `inheritedDate`(없으면 행 취득일)로 읽는다. 엔진 행에는 증여일 칸이 따로 없다.
- (교차 검토 · 정정) 자가 재건축 행에는 「같은 날」 한정을 걸지 않는다. 이 행은 지금 행 취득일로 판정하면서 경위를 본다. Q-52는 판정일만 종전주택 취득일로 옮겼다. 같은 날로 한정하면 취득일 칸에 완공일을 넣은 행의 배제가 사라진다. 지금 코드의 실측(probe x1, 2주택 · 2026-06-01 · 같은 세대 증여 「예」, ⑧ 0건):

  | 행 취득일 / 종전주택 취득일 | 지금 | 같은 날 한정을 걸면 | 정정한 규칙 |
  |---|---|---|---|
  | 2011-09-01 / 2010-02-01 | 총 367,961,000(배제) | 총 236,511,000 | 총 367,961,000(배제) |
  | 2014-03-10 / 2010-05-01 | 총 367,961,000(창 밖) | 총 236,511,000 | 총 367,961,000(배제) |
  | 2011-09-01 / 2004-02-01 | 총 367,961,000(배제) | 총 367,961,000(창 밖) | 총 367,961,000(창 밖) |

  236,511,000은 같은 시료를 매매로 바꾼 값이다(x1 「SR purchase」). 헐고 다시 지은 사람이 종전주택을 같은 세대원에게서 받았다면 그 증여 · 상속이 곧 종전주택의 취득이므로 104-0-10의 대상이다. 원조합원 행은 날짜가 다르면 지금처럼 배제하지 않는다(K-2, 이전 결정). 두 행의 규칙이 다르다는 사실은 6절에 적는다.
- 명부 없는 경로도 같은 규칙을 쓴다. `judgeCrisisAcquisitionOfInput`에 `redevDates?.crisis.kind`를 넘긴다(`transfer-tax-surcharge-predicate.ts:299`).
- 승계 고지 문구 안: 「같은 세대원에게서 조합원입주권을 받아 완공된 주택입니다. 같은 세대원에게서 「주택」을 받은 경우 특례를 적용하지 않는다는 집행기준은 있으나 입주권을 받은 경우를 정한 해석은 찾지 못했습니다. 특례를 적용했습니다 — 확인이 필요합니다(조심 2024서2629 참고).」 심판원 근거는 `CRISIS_ACQ_SOURCES.TRIBUNAL_INHERITANCE`를 쓴다.
- 「주택」을 받은 경우의 배제는 바꾸지 않는다.
- 고지 자리: 정밀 경로 `multi-house-surcharge.ts:233`, 명부 없는 일반 주택 `transfer-tax.ts:565-567`, 명부 없는 재개발 `transfer-tax-redevelopment-steps.ts`(F1에서 만든 자리), 겸용 `transfer-tax-mixed-use.ts:295-296`.
- 머리 주석 `:13`(원조합원 행은 경위를 보지 않는다)을 새 규칙으로 고친다.

**SR-53** — `gift-household-payload.ts:133`
- `asset.assetKind !== "housing"`을 기존 술어 `!giftHouseholdFactVisible(asset)`(`:100`)로 바꾼다. 이 술어는 주택과 주택 출자 원조합원의 완공 APT에만 참이다. ⑤ `GiftedSameHouseholdField.tsx:215`와 ⑧ `giftCrisisOriginErrors`가 함께 따라간다.
- 토지 출자와 승계는 묻지 않는다. 위 표에서 증여 경위가 결론을 바꾸지 않는다.
- 인자 타입 `GiftCrisisOriginFields`에 그 술어가 읽는 재개발 필드를 더한다.
- 질문 문구에 「취득일(종전주택을 증여받은 날)」을 밝힌다. 주석 `:129`의 「그 갈래는 묻지 않는다」를 고친다.

**SR-144**
- 새 필드 `HouseInfo.selfRebuildHouseAcquisitionDate`. 기존 `predecessorHouseAcquisitionDate`는 쓰지 않는다. 그 필드는 §155① 선후 판정용이고 경위 질문이 닫혀도 실린다.
- `resolveSurchargeCrisisAcquisition`(`multi-house-surcharge-holding-start.ts:57`)에 종류 `self_rebuild_house`를 더한다. 원조합원 다음, 지분 앞이다.
- 한시 유예의 보유기간(`resolveSurchargeHoldingStart`)은 완공일 그대로다. 12의2 괄호는 정비사업조합의 조합원이 받은 신축주택만 정한다(영 §167의3①12의2, 직접 읽음).
- `crisisAcquisitionEcho`(`:148-165`)와 echo 타입(`types/multi-house-surcharge.types.ts:1073-1079`)에 종류를 더한다. 화면은 `MultiHouseSurchargeDetailCard.tsx:126-128`과 `multi-house-surcharge-narrative-steps.ts:307-309`가 읽는다.
- 확인 필요 고지: 완공일로 바꿔 계산한 결론이 다를 때 낸다(`redevHoldingNotices:220-231`과 같은 방식). 문구 안: 「헐기 전 종전주택 취득일로 위기 취득 특례를 판정했습니다(재산세제과-910 · 부동산거래관리과-0561 · 부동산거래관리과-366). 서울행정법원 2025구단52314와 서울고등법원 2025누8680은 신축주택 취득일로 판단했고, 확정 여부는 확인하지 못했습니다 — 확인이 필요합니다.」 그 판결의 종전 건물은 일부만 주택이므로 「주택을 헐고 지은 사안」이라고 적지 않는다.
- `CRISIS_HOUSE_CONTRIBUTED_NOTICE`(`:173`)의 「이 특례에 대한 직접 해석은 없어」를 지운다. (교차 검토) 대신 적는 근거는 본문을 읽은 것만 쓴다: 서울행정법원 2023구단73451(주택 출자 원조합원 — 「취득일은 종전주택의 취득일」, 판결문 일부만 확인 · 확정 여부 미확인)과 서면-2026-부동산-1543(재개발 지분 취득). 「확정 여부는 확인하지 못했습니다」를 함께 적는다. 이전 묶음의 결정 O-50(원조합원 = 종전주택 취득일)의 결론은 그대로이고 근거 문장만 바뀐다.
- 입력 안내 두 곳: `SellingHouseOriginBlock.tsx:35-36` `SELF_REBUILD_HINT`, `HouseEntryNewHouseOriginBlock.tsx`의 `self_rebuild` 안내. 「한시 유예 보유기간은 완공일부터 셉니다(확인 필요)」는 남기고 「위기 취득 특례는 종전주택 취득일로 판정합니다」를 더한다.
- (교차 검토) ⑤⑧ 빠진 곳: 증여 당시 세대 질문(`giftCrisisOriginAsked`, `gift-household-payload.ts:131-137`)과 상속 토글은 **행 취득일**이 창 안일 때만 열린다. 판정일이 종전주택 취득일로 바뀌면 이 술어도 판정일을 봐야 한다. 지금 코드의 실측(probe x1, 「계속 같은 세대」 = 아니오 · 증여 당시 세대 미답):

  | 행 취득일 / 종전주택 취득일 | ⑧ | 지금 |
  |---|---|---|
  | 2011-09-01 / 2010-02-01 | 「증여받을 당시 증여자와 같은 세대였는지 선택하세요」 1건 | 총 236,511,000 |
  | 2014-03-10 / 2010-05-01 | 0건(질문이 열리지 않는다) | 총 367,961,000 |

  둘째 줄은 고친 뒤 판정일이 창 안이 되는데 질문이 닫혀 있어, 그대로 두면 묻지 않은 채 특례가 적용된다. 자가 재건축 행의 질문 · 토글 · ⑧ 필수 검사를 종전주택 취득일(`sellingHouseExistingAcquisitionDate`) 기준으로 바꾼다. 판정 메뉴의 같은 술어도 함께 본다.
- 명부가 없으면 취득 경위 질문이 열리지 않아 이 판정은 정밀 경로에만 생긴다. 보유 행의 종전주택 취득일이 비면 지금처럼 완공일로 판정한다. 원조합원 행과 같다.

**SR-56**
- 보유 행 `original_member_non_house`의 선택지는 「상가 · 토지 등 출자」다. 토지일 수도 있으므로 상가로 확정하지 않는다.
- `transfer-tax-api-houses.ts:346`이 보유 행에 `originalMemberContributionUnspecified: true`를 함께 싣는다. 양도 행의 `sellingOriginalMemberNonHouseFacts`는 상가만 고르는 칸이라 싣지 않는다.
- `crisisOriginFactsOfHouse`(`:55-64`)는 이 표지가 있으면 상가 사실을 만들지 않는다. 특례를 유지하고 「상가를 출자한 재건축이면 특례가 적용되지 않습니다 — 양도 예정 주택으로 바꿔 판정하세요(확인 필요)」를 낸다.
- 표 `SurchargeHouseTable.tsx:212-222`는 `HOLDING_START_NOTICES`에 든 문장만 그린다. 취득 경위 문장, W3, 새 고지를 이 목록에 더한다. 같은 세대 상속 행도 지금 사유가 표에 나오지 않는다(실측).

**SR-35**
- 근거: 영 §155②는 「상속받은 주택[조합원입주권 또는 분양권을 상속받아 사업시행 완료 후 취득한 신축주택을 포함하며 …]」만 정한다. 7호는 「제155조제2항에 해당하는 상속받은 주택(상속받은 날부터 5년이 경과하지 아니한 경우에 한정한다)」이다(둘 다 시행 2026.12.3. 본문을 직접 읽었다). 토지 · 상가를 상속받아 출자한 주택은 이 문언에 없다.
- 새 필드 `HouseInfo.inheritedAsNonHouse?: "yes" | "unknown"`. ④가 정한다.

| 행 | 출자 자산 | 인가일 칸 |
|---|---|---|
| 재개발 APT 양도 행 | `redevOriginalAssetType === "land"` | `redevApprovalDate` |
| 「주택」 양도 행 | `original_member_non_house` | `sellingHouseApprovalDate` |
| 보유 행 | `original_member_non_house` | `rightAcquisitionDate` |

- 상속개시일 < 인가일이면 `"yes"`, 상속개시일 ≥ 인가일이면 싣지 않는다(입주권 상속이라 괄호에 든다). 인가일이 비면 `"unknown"`이다.
- `"yes"`와 `"unknown"` 모두 상속주택 특례를 적용하지 않는다. `"unknown"`에는 「관리처분계획 인가일을 입력하면 상속받은 것이 토지 · 상가인지 조합원입주권인지 판정합니다」를 단다.
- `isHeirInheritedHouse`(`transfer-inheritance-exclusion.ts:48-50`)가 이 필드를 읽는다. (교차 검토 · 정정) 읽는 곳은 `lib` 안 12곳이다(grep). 7호 배제(`isSurchargeExemptInherited`, `multi-house-surcharge-count.ts:455`)도 이 술어를 읽으므로 F2-35-1 · 35-4 · 35-5의 중과 결론이 함께 바뀐다. 술어 머리 주석의 「다주택 중과 · 조특법 §71의2는 `isInherited`를 그대로 읽는다」는 지금 코드와 맞지 않으니 함께 고친다. 부정형으로 읽는 세 곳(`one-house/unmet-inherited.ts:43` · `one-house/replacement-house.ts:56` · `multi-house-surcharge-narrative.ts:309`)은 「상속주택이 아니다」의 뜻이 달라지므로 하나씩 확인한다. `selling-co-inherited.ts:36`의 전제 주석도 고친다.
- `one-house/unmet-inherited.ts:43`은 「상속인이 아닌 사람」을 `!isHeirInheritedHouse`로 센다. 그대로 두면 상속인에게 수유자 사유가 나온다. `h.nonHeirBequest === true`로 바꾸고 새 사유를 따로 둔다.
- 1주택 판정 본문에도 싣는다. 비과세 결론이 함께 바뀌므로 `omitSurchargeOnlyRowFacts`로 막지 않는다.
- 보유기간 기산(`holding-start.ts:39`)은 `isInherited`를 읽으므로 그대로다.
- 고지: 「상속받은 토지 위에 주택이 있었거나 주택 · 조합원입주권을 상속받았다면 출자한 자산을 주택으로 입력하세요 — 확인이 필요합니다.」
- `NON_HOUSE_HINT`는 토지만 출자했으면 「일반 취득」을 고르라고 안내한다. 그러면 이 사실이 엔진에 닿지 않는다. 상속받은 토지를 출자했으면 재개발/재건축 APT로 입력하라고 고친다.

**SR-51 · 94** — 새 파일 `lib/tax-engine/transfer-tax-surcharge-date-notices.ts`
- `transfer-tax.ts`가 773줄이라 이 파일에는 호출 한 줄만 더한다.
- SR-51: 토지와 건물의 취득일이 다르고, 하나만 2009.3.16.~2012.12.31. 안이고, 중과 대상이고, 유예가 아니면 고지한다. 세액은 그대로다(Q-29).
  - 문구 안: 「토지와 건물의 취득일 중 하나만 위기 취득 기간(2009.3.16.~2012.12.31.)에 있습니다. 특례를 건물 취득일로 주택 전체에 적용할지, 자산별로 나눌지 정한 해석을 찾지 못해 지금 기준으로 계산했습니다 — 확인이 필요합니다.」
  - 부르는 곳: 일반 주택 `transfer-tax.ts`, 겸용 `transfer-tax-mixed-use.ts:242-300`, 배율 초과분 `transfer-tax-mixed-use-nbl-rate.ts:53`.
- SR-94: 양도 자산이 `housing`이고 양도 행의 `originalMemberHouseAcquisitionDate`가 취득일보다 앞서면 고지한다. 문구 안: 「단기세율과 장기보유특별공제는 취득일 칸의 날짜로 셉니다. 재개발 · 재건축으로 받은 신축주택이면 자산 종류를 「재개발/재건축 APT」로 입력하세요.」 칸 안내는 `SellingHouseOriginBlock.tsx:39-40` `ORIGINAL_MEMBER_HINT_CALC`에 단기세율을 더한다. 판정 메뉴용 안내는 바꾸지 않는다.

**SR-08**
- `data/usage-changed-before-balance-era.ts`에 중과 전용 술어 `isUsageChangedNonHouseSaleForSurcharge`를 더한다. 2022-10-21 이후 계약이면 상한 없이 참이다.
- 바꿀 곳
  - `app/api/calc/multi-house-surcharge-judgment/surcharge-judgment-payload.ts:411`
  - 같은 폴더 `surcharge-simulation.ts:90`
  - `lib/calc/one-house-usage-changed.ts:38`은 메뉴별로 가른다. `usageChangedFieldIssues(form, menu)`가 이미 메뉴를 받는다
- 1세대 1주택 판정은 바꾸지 않는다. 2025.2.28. 이후 계약의 매매계약일 기준은 영 §154① · §159의4의 규정이고 §104⑦에는 그런 규정이 없다.
- 2025.2.28. 이후 계약이면 「정면으로 정한 해석례를 찾지 못했습니다 — 확인이 필요합니다」를 함께 낸다.
- (교차 검토) 계산기 안내를 계약 시기로 가른다. 지금 안내는 「양도세 계산기에서 양도 대상을 「상업용건물 · 오피스텔」로 입력해 확인하세요」다(`one-house-usage-changed.ts:48 · 79-91`, `surcharge-simulation-input.ts:51-52`). 2022.10.21.~2025.2.27. 계약은 비과세 · 장기보유특별공제 · 중과를 모두 양도일 현황으로 보므로 맞다. 2025.2.28. 이후 계약은 1세대 1주택 비과세와 장기보유특별공제 표2를 매매계약일 현황(주택)으로 판정한다(영 §154① 괄호 · §159의4 「주택의 매매계약을 체결한 후 해당 계약에 따라 주택을 주택 외의 용도로 용도변경하여 양도하는 경우에는 해당 주택의 매매계약일」 — §159의4는 시행 2026.12.3. 본문을 직접 읽었다). 상업용건물로 넣으면 그 둘이 빠지고, 주택으로 넣으면 중과가 붙는다. 이 구간의 안내는 「이 계산기 한 번으로는 두 기준을 함께 계산할 수 없습니다 — 1세대 1주택 비과세와 장기보유특별공제 표2는 매매계약일 현황으로, 다주택 중과는 양도일 현황으로 판정했습니다. 확인이 필요합니다」로 바꾼다. 조문은 기존 상수(`TRANSFER.LONG_TERM_DEDUCTION_TABLE2_DECREE` 등)를 쓰고, 새 상수를 만들면 `lib/legal-verification/manifest/additions-transfer-decree.ts`(시행령 조문)에 올린다.
- 문구에서 「2025.2.27.까지」를 고칠 곳: `MultiHouseSurchargeResultView.tsx:41`, `surcharge-simulation-input.ts:51-52`, `one-house-usage-changed.ts:79-86`, `Step3.tsx:251-262`(공용 설명이라 메뉴별로 가른다), `lib/one-house-ai/field-catalog-top.ts:83-95`, 주석 `surcharge-judgment-payload.ts:76-77`.
- 단건 계산기에는 이 입력이 없다. 판정 메뉴만 바뀐다.

**SR-92** — 주석만 고친다.
- `multi-house-surcharge-crisis-origin.ts:14`는 「증여자 취득일인 기존 동작」이라 적고, `multi-house-surcharge-holding-start.ts:55`는 「바뀐 본문 취득일」이라 적는다. 명부 있는 경로는 증여받은 날, 명부 없는 경로는 증여자 취득일로 판정한다는 사실과, 명부 없는 경로는 화면에서 닿지 않는다는 것을 두 곳에 같은 문장으로 적는다.
- 명부 없는 경로의 값은 바꾸지 않는다.

**SR-119**
- `CRISIS_ACQ_SOURCES`(`legal-codes/surcharge-transition.ts:88-108`)에 부동산거래관리과-236(2010.02.11.)을 더하고 `crisisOriginSources`에 싣는다. (교차 검토) 236은 본문을 읽었다: 「「소득세법」(법률 제9270호, 2008.12.26) 부칙 제14조(양도소득세의 세율 등에 관한 특례)(2009.5.21. 개정)를 적용함에 있어 동일세대원으로부터 상속 또는 증여받은 주택은 당해 규정이 적용되지 아니합니다.」 2010.12.27. 부칙 개정 전 회신이므로 상수에 일자를 적는다.
- (교차 검토 · 정정) 부동산거래관리과-331(2010.03.03.)은 이번에도 목록과 본문을 확인하지 못했다(앞선 리뷰의 법령검토도 목록에서 찾지 못했다). 본문을 읽기 전에는 상수에 넣지 않는다 — 확인 필요.
- `legal-codes/transfer-inventory-house.ts` 머리 주석에 재재산-261(2004.02.26.)을 더한다. (교차 검토) 본문을 읽었다: 「소득세법시행령 167조의 3(2003.12.30. 대통령령 제18173호로 개정된 것)의 규정에 의한 1세대 3주택 이상에 해당하는 주택의 범위를 판정함에 있어 주택신축판매업자의 재고자산인 주택은 포함하지 아니합니다.」 같은 번호의 다른 문서(2004.02.25.)가 있어 일자와 제목을 함께 적고, 구 영 §167의3 아래 회신임을 밝힌다. 집행기준 번호를 화면에 내지 않는 기존 결정은 그대로다.
- 심판원 3건과의 충돌 고지는 남긴다.
- 해석례 상수라 조문 검증 목록(`lib/legal-verification/manifest/`)에는 올리지 않는다. 새 법령 조문 인용은 F1~F3에 없다. 구현 중 새 조문을 더하면 등록한다.

### 3.3 새 필드의 14지점

세 필드 모두 폼 값은 이미 있다. ①②③⑥은 바꾸지 않는다.

| 지점 | `selfRebuildHouseAcquisitionDate` | `originalMemberContributionUnspecified` | `inheritedAsNonHouse` |
|---|---|---|---|
| 폼 값 | `sellingHouseExistingAcquisitionDate` · 행 `rightAcquisitionDate` | 행 `acquisitionOrigin` | 출자 자산 · 인가일 · 상속개시일 |
| ④ 양도 행 | `transfer-tax-api-houses.ts:228` 옆, `sellingOriginalMemberHouseDate`의 짝 함수 | 싣지 않는다 | 같은 파일 양도 행 |
| ④ 보유 행 | `originalMemberRowFacts:342-348` | 같은 함수 `:346` | 보유 행 상속 필드 옆 |
| ⑤ 화면 | 안내 문구만 | — | `NON_HOUSE_HINT` 문구 |
| ⑦ 결과 | 기존 `crisisAcquisition` echo에 종류 추가 | 표 문장 | 경고 문장 |
| ⑧ 검증 | 기존 `sellingHouseOriginIssue`가 날짜를 요구한다 | — | 인가일은 선택 유지 |
| ⑫ Zod | `transfer-tax-schema-sub.ts:247` 뒤 | 같은 곳 | 같은 곳, `z.enum(["yes","unknown"])` |
| ⑬ body | `houses[]`에 실린다 | 같다 | 같다 |
| ⑭ route | `transfer-route-multi-house.ts:72` 뒤, `toOptionalDate` | 같은 곳 | 같은 곳 |
| 1주택 본문 | 싣지 않는다 | 싣지 않는다 | **싣는다** |

⑫⑭를 빠뜨리면 오류 없이 값만 사라진다. 세 필드 모두 폼 → route → 엔진 도달을 anchor로 확인한다. 단건, 다건, 판정 메뉴 두 개가 같은 변환 함수를 지난다.

### 3.4 새 anchor

| 이름 | 입력 | 지금 | 기대 |
|---|---|---|---|
| F2-52-1 | 같은 세대 증여 2010-02-01 + 원조합원 블록(종전 같은 날짜), 2주택, 2026-06-01 | 총 236,511,000 | 총 367,961,000 |
| F2-52-2 | 같은 세대 상속, 나머지 같음 | 총 236,511,000 | 총 367,961,000 |
| F2-52-3 | 매매 2010 · 완공 2019(두 날 다름) | 총 236,511,000 | 총 236,511,000 |
| F2-54 | 토지 출자, 같은 세대 상속 2005, 명부 있음 · 없음 | 총 277,541,000 | 총 146,366,000 |
| F2-55-1 | 승계, 같은 세대 상속 2008-08 · 2010-02, 명부 있음 · 없음 | 총 354,541,000 | 총 190,366,000 + 고지 |
| F2-55-2 | 승계, 같은 세대 증여 2010-02, 명부 있음 / 없음 | 총 190,366,000 / 354,541,000 | 둘 다 총 190,366,000 + 고지 |
| F2-53 | 주택 출자 완공 APT 증여 2010-02-01, 세대 미답 / 「예」 | 총 146,366,000, ⑧ 0건 | ⑧ 1건 / 총 277,541,000 |
| F2-144-1 | 자가 재건축 종전 2004-02-01 · 완공 2011-09-01, 3주택, 2026-08-19 | 173,060,000(총 190,366,000) | 322,310,000(총 354,541,000) + 고지 |
| F2-144-2 | 종전 2010-05-01 · 완공 2014-03-10 | 322,310,000(총 354,541,000) | 173,060,000(총 190,366,000) + 고지 |
| F2-144-3 | 보유 행 종전 2004-02-01 · 완공 2011-06-01 / 2010-05-01 · 2014-03-10 | 가산 없음 / 가산 | 가산 / 가산 없음(원조합원 행과 같다) |
| F2-144-4 | 같은 세대 증여 + 자가 재건축(행 취득일 = 종전주택 취득일 2010-02-01) | 총 367,961,000 | 총 367,961,000 |
| F2-144-5 | (교차 검토) 같은 세대 증여 + 자가 재건축, 행 취득일 2011-09-01 · 2014-03-10 / 종전 2010-02-01 · 2010-05-01 | 둘 다 총 367,961,000 | 둘 다 총 367,961,000(배제 + 고지) |
| F2-144-6 | (교차 검토) 자가 재건축 증여, 행 취득일 2014-03-10 / 종전 2010-05-01, 증여 당시 세대 미답 | ⑧ 0건, 총 367,961,000 | ⑧ 1건(질문이 열린다) |
| F2-56 | 보유 행 「상가 · 토지 출자」 완공 2011-06-01, 인가 2008-05-01 · 빈칸 · 2010-05-01 | 셋 다 「2주택 중과 (간이)」 | 셋 다 「세율 가산 없음」 + 확인 필요 |
| F2-56-2 | 보유 행 같은 세대 상속 2011 | 사유 없음 | 결론 같음, 사유가 표에 나온다 |
| F2-35-1 | 토지 출자 상속 2021-08-02 · 인가 2022-03-02 · 준공 2023-12-01 · 2026-07-20 | 272,130,000(총 299,343,000) | 458,510,000(총 504,361,000) |
| F2-35-2 | 보유 행 상속 2022-08-02 · 인가 2023-01-02 · 완공 2025-06-01 | 0(비과세) | 396,510,000(총 436,161,000) |
| F2-35-3 | 같은 행, 상속개시 2024-02-01(인가 뒤) | 0(비과세) | 0(비과세) |
| F2-35-4 | 「주택」 상가 원조합원, 상속 2022-08-02 · 인가 2023-01-02 | 318,330,000(총 350,163,000) | 520,510,000(총 572,561,000) |
| F2-35-5 | F2-35-4에서 인가일 빈칸 | 318,330,000(총 350,163,000) | 520,510,000 + 인가일 안내 |
| F2-51-1 | 토지 2010-05-01 · 건물 2005-01-01, 2 · 3주택, 2026-06-01 | 272,560,000 / 322,310,000, 고지 0 | 세액 같음 + 고지 |
| F2-51-2 | 토지 2014-05-01 · 건물 2010-05-01, 2 · 3주택 | 173,060,000, 고지 0 | 세액 같음 + 고지 |
| F2-51-3 | 토지 2005 · 건물 2014(둘 다 창 밖) | 고지 없음 | 고지 없음 |
| F2-94 | 원조합원 블록 종전 2005-02-01 · 취득일 2025-10-01, 2주택 | 348,250,000, 고지 없음 | 348,250,000 + 고지 |
| F2-08-1 | 용도변경 계약 2025-02-28 · 2026-06-01, 2주택 / 3주택 | (교차 검토 — 총세액이다) 총 640,761,000 / 총 750,486,000(산출 582,510,000 / 682,260,000). 중과 없으면 총 319,671,000(산출 290,610,000) | 중과 판정 범위 밖 + 확인 필요 + 계약 시기에 맞는 계산기 안내 |
| F2-08-2 | 계약 2022-10-20 / 2022-10-21 / 2025-02-27 | 중과 / 범위 밖 / 범위 밖 | 그대로 |
| F2-08-3 | 1주택 판정 메뉴, 계약 2026-06-01 | 매매계약일 기준 | 그대로 |

기대값의 근거는 경위를 끈 같은 시료, 매매로 바꾼 시료, 상속 5년이 지난 시료, 원조합원 행 시료의 실측값이다. F2-53의 「예」는 같은 세대로 답한 대조 시료의 값이다.

### 3.5 뒤집히는 기존 테스트

| 테스트 | 이유 |
|---|---|
| `__tests__/calc/usage-changed-before-balance.anchor.test.ts:188-192` UC-14 | 2026-06-01 계약이 `multi_house_2`라고 단언한다. 범위 밖 + 확인 필요로 바꾼다(Q-6) |
| `__tests__/calc/multi-house-surcharge-holding-start.anchor.test.ts:288-294` [M37-3] (교차 검토 — 빠져 있었다) | 자가 재건축 보유 행(완공 2024-01-15 · 종전 2010-05-01)이 「위기 취득 불변」이라며 `surchargeApplicable === true` · `rateSurchargeStatutoryExcluded` 없음 · `crisisAcquisition` 없음 · W3 0줄을 단언한다. Q-52로 넷 가운데 앞의 셋이 뒤집힌다(SR-144) |

바뀔 수 있어 함께 볼 것:
- `crisis-origin-bar-wiring.anchor.test.ts` B-5 · B-6 — 보유 행이 표지만 싣는다는 단언. 새 표지를 더하므로 객체 전체를 비교하면 깨진다. 인가일은 보유 행에 싣지 않는다.
- `selling-house-origin-block.anchor.test.tsx:61` · `house-entry-holding-start-hints.anchor.test.tsx:57` — 「완공일부터 셉니다(확인 필요)」. 이 문구를 남기므로 유지된다.
- `selling-house-origin-block.anchor.test.tsx:55` — 「한시 유예 보유기간 기산에만 쓰입니다」. 원조합원 안내를 고칠 때 이 구절을 남긴다.

그대로여야 하는 것: 취득 경위 K-1 · K-2 · S · I · P 계열, `crisis-origin-shop-route` · `crisis-origin-shop-redev-route`, 한시 유예 기산 L6, 용도변경 UC-7~UC-13. `CRISIS_HOUSE_CONTRIBUTED_*` 문구를 직접 단언하는 테스트는 찾지 못했다.

### 3.6 줄 수

| 파일 | 지금 | 예상 |
|---|---|---|
| `multi-house-surcharge-crisis-origin.ts` | 145 | 약 185 |
| `multi-house-surcharge-holding-start.ts` | 234 | 약 265 |
| `transfer-inheritance-exclusion.ts` | 488 | 약 495 |
| `transfer-tax-api-houses.ts` | 550 | 약 585 |
| `transfer-tax-schema-sub.ts` | 583 | 약 590 |
| `transfer-route-multi-house.ts` | 326 | 약 332 |
| `transfer-tax-mixed-use.ts` | 741 | 약 745 |
| `transfer-tax.ts` | 773 | 약 776(묶음 B 뒤 다시 잰다) |
| `Step3.tsx`(1주택 판정) | 717 | 약 722 |
| `transfer-tax-surcharge-date-notices.ts` | — | 약 70(새 파일) |

`transfer-tax.ts`는 여러 묶음이 몇 줄씩 더한다. F2를 시작할 때 795줄을 넘어 있으면 경고 조립 부분을 먼저 분리한다.

## 4. PR F3 — 부담부증여 · 증여세 마법사

### 4.1 커밋 순서

1. **SR-93** — 11호 칸 닫기, 나목 · 다목 확인 필요
2. **SR-36** — 권리 수 칸
3. **SR-88 · 96** — 고지와 카드

### 4.2 고칠 곳

**SR-93**
- 11호 칸(결정 필요 없음)
  - `pre-designation-contract-scope.ts:23-40`에 양도 유형을 더해 부담부증여면 닫는다. ⑤ `HousesListSection.tsx:571`, ⑧ `collectPreDesignationContractErrors`, ④ `transfer-tax-api-houses.ts:314-321`이 이 술어를 함께 읽으므로 옛 저장값도 실리지 않는다.
  - 근거: 서면-2021-법규재산-1989(2023.06.26.) — 부담부증여 채무액 부분은 「제167조의10제1항제11호에 해당하지 않는 것입니다」. (교차 검토) 본문을 다시 받아 대조했다: 「… 조정대상지역 공고일 이전에 부담부증여계약을 체결하였으나 조정대상지역의 공고가 있은 날 후에 증여등기접수한 경우에는 증여가액 중 ｢소득세법｣ 제88조제1항 후단의 규정에 의해 양도로 보는 부담부증여의 채무액에 해당하는 부분은 ｢소득세법 시행령｣제167조의10제1항제11호에 해당하지 않는 것입니다.」 11호 문언(「양도하기 위하여 매매계약을 체결하고 계약금을 지급받은 사실」)도 시행 2026.12.3. 본문과 같다. 상수로 둔다. 회신은 2주택 사안이다. 3주택(영 §167의3①11호)과 주택 · 권리 세대에는 같은 문언이라 똑같이 적용한다.
  - 엔진 `resolvePreDesignationContractExclusion`(`multi-house-surcharge-exclusion.ts:284 · 414`)도 부담부증여면 배제하지 않게 한다. API를 직접 부르면 ④를 지나지 않는다. 엔진에 유형 인자를 넘기기 어려우면 ⑫에서 400으로 막는다. 둘 중 하나는 반드시 한다.
- 나목 · 다목 칸(Q-41)
  - 칸은 두고 세액도 그대로 둔다. `GracePeriodSection.tsx`와 결과에 「부담부증여의 채무액 부분에 나목 · 다목이 적용되는지 정한 해석을 찾지 못했습니다 — 확인이 필요합니다」를 단다.
  - 결과 문장은 F1에서 만든 `burdenedGiftSurchargeSuspendedNotice`의 나목 · 다목 갈래에 넣는다.

**SR-36**
- `BurdenedGiftHousingFieldSet.tsx:228-243`의 주택 수 칸 아래에 「세대의 조합원입주권 · 분양권 수」를 더한다. 정수만 받는다.
- 안내: 「조합원입주권은 모두, 분양권은 2021.1.1. 이후 취득한 것만 셉니다. 없으면 비워 두세요. 지방의 3억원 이하 권리는 주택 수에서 빠질 수 있습니다 — 양도소득세 계산기에서 확인하세요.」
- 빈칸은 「없음」이다. 필수 확인 칸을 만들지 않는다. 다른 화면의 권리 목록과 같은 규칙이다.
- (교차 검토) 명부(`houses[]`)나 권리 목록(`presaleRights[]`)과 함께 온 `undatedRightCount`는 ⑫에서 400으로 막는다. 정밀 판정이 있으면 fallback 권리 수를 읽지 않으므로(`transfer-tax-surcharge-predicate.ts:284`) 그대로 두면 값이 오류 없이 버려진다. 권리 목록과 함께 오면 같은 권리를 두 번 센다.
- `presaleRights[]` 행으로 보내지 않는다. 그 스키마는 취득일과 지역이 필수라(`transfer-tax-schema-sub.ts:380`) 개수만으로 행을 만들면 날짜를 지어내게 된다. 새 숫자 필드 `undatedRightCount`를 둔다.
- 엔진이 읽을 곳
  - `noRosterCountedRightCount`(`transfer-tax-surcharge-predicate.ts:115-119`)의 결과에 더한다. 주택 수, 중과 유형, 고지 문안(`:406-412`)이 함께 따라간다.
  - `transfer-tax-precalc.ts:409-410`.
  - §89② `resolveArticle89Clause2Core`(`transfer-tax-89-2-exclusion.ts:292-305`). 권리 행이 없으면 `not_applicable`로 돌아간다. 권리 수만 있으면 `excluded`로 하고 「권리 취득일을 알 수 없어 예외를 적용하지 않았습니다. 양도소득세 계산기(부담부증여)에서 권리 목록을 입력하세요 — 확인이 필요합니다」를 단다. 모르는 사실로 혜택을 주지 않는다는 저장소 원칙이다.
  - 권리 0건을 1주택으로 읽는 두 곳: `transfer-amendment-2027.ts:86`, `long-residence-basic-deduction.ts:68-71`.
- 클라이언트
  - `giftBurdenedSurchargeReliefInScope`(`gift-burdened-one-house.ts:160-170`)의 「주택 수 2 이상」을 「주택과 권리의 합 2 이상」으로 바꾼다. 법 §104⑦2호가 주택과 권리를 1개씩 가진 세대를 정한다.
  - 같은 파일 `:182 · 387 · 406 · 430`, `gift-burdened-temp-two-house.ts:60 · 121 · 154`, `gift-burdened-household-notice.ts:30`은 주택 수를 묻는 자리다. 하나씩 확인해 권리가 있으면 결론이 바뀌는 곳만 고친다.

| 지점 | 위치 |
|---|---|
| ① 타입 | `BurdenedGiftTransferTaxInput`(`types/inheritance-gift-estate.types.ts:1365` 옆) `householdRightCount?: number` |
| ② 초기값 · ③ 옛 저장값 | 선택 필드라 `undefined` = 없음 |
| ④ | `gift-burdened-transfer-api.ts:382` 옆, 1 이상일 때만 `undatedRightCount` |
| ⑤ | `BurdenedGiftHousingFieldSet.tsx` |
| ⑥ | 해당 없음(금액이 아니다) |
| ⑦ | 기존 fallback 고지에 권리 수가 나온다 |
| ⑧ | 음수와 소수를 막는다 |
| ⑨⑩⑪ | 해당 없음 |
| ⑫ | `transfer-tax-schema-base-shape.ts:170` 옆, `z.number().int().min(0).optional()` |
| ⑬ | ④의 body |
| ⑭ | `engine-input.ts:84` 옆. 다건 `route-property-input.ts`는 이 화면이 보내지 않지만 스키마를 공유하므로 매핑하거나 거부한다 |

**SR-88** — `noRosterSurchargeFallbackNotice`(`transfer-tax-surcharge-predicate.ts:397-442`)
- `rosterInputUnavailable`이고, 증여 주택의 취득 원인이 상속이고, 상속개시일부터 5년이 지나지 않았으면 7호를 짚는 문장을 더한다. 상속 사실은 이미 온다(`gift-burdened-one-house.ts:279`가 `acquisitionCause: "inheritance"`를 싣고 취득일이 상속개시일이다).
- 문구 안: 「증여하는 주택은 상속받은 날부터 5년이 지나지 않았습니다. 영 §167의3①7호의 상속받은 주택이면 중과 대상이 아닙니다 — 양도소득세 계산기(부담부증여)에서 확인하세요.」
- (교차 검토) 조문은 세대의 주택 · 권리 수로 갈린다. 2주택은 영 §167의10①2호가 7호를 끌어 쓰고, 권리가 있는 세대는 §167의11①2호 · §167의4③2호다. 문자열로 적지 않고 정밀 경로가 쓰는 `MULTI_HOUSE.INHERITED_5Y_EXCLUSION_BASIS`와 호 선택 함수(`multi-house-surcharge-exclusion.ts:445-450`의 `selfBasis`)를 그대로 쓴다. 7호는 「제155조제2항에 해당하는 상속받은 주택」이라 같은 세대 상속 등은 빠지므로 「~이면」 조건문을 유지한다.
- 세액은 바꾸지 않는다. 피상속인의 주택 수 등 판정에 필요한 사실을 이 화면에서 받지 않는다.

**SR-96** — `BurdenedTransferTaxResultCard.tsx`
- `:216`과 `:400-404`의 「해당 없음」을 배제 사유가 있을 때 `LTHD_EXCLUSION_LABEL`(`legal-codes/transfer-house.ts:745`)로 바꾼다.
- `:124` 세율에 `surchargeRate`가 있으면 「(중과 20%p 포함)」을 붙인다.
- 2028.1.1. 이후 증여는 공제 배제의 근거가 달라진다. 이미 있는 연혁 라벨 함수가 있으면 그것을 쓴다.

### 4.3 새 anchor

| 이름 | 입력 | 지금 | 기대 |
|---|---|---|---|
| F3-93-1 | 부담부증여 구리 2026-07-20, 11호 계약 2026-06-20, 2주택 | 36,885,000(총 40,573,500) | 94,610,000(총 104,071,000) |
| F3-93-2 | 같은 것, 3주택 · 주택 1 + 권리 1 | 36,885,000 | 중과 유지 |
| F3-93-3 | 매매 구리 11호(대조) | 125,060,000 | 125,060,000 |
| F3-93-4 | 부담부증여 강남, 다목 계약 2026-04-20 | 36,885,000 + 가목 문장 | 36,885,000 + 확인 필요 |
| F3-93-5 | API로 11호 필드를 직접 보냄 | 배제 | 중과 또는 400 |
| F3-36-1 | 증여세 9억 · 채무 4억 · 취득 2005 · 2026-07-01, 주택 1 + 권리 1 | 칸 없음, 0(비과세) | 157,626,667 + 고지 |
| F3-36-2 | 주택 2 + 권리 1 | 칸 없음, 157,626,667 | 188,221,111 |
| F3-36-3 | 주택 1 · 2 · 3, 권리 칸 빈칸 | 0 / 157,626,667 / 188,221,111 | 같음 |
| F3-88 | 상속 2023-01-01, 2주택 | 157,626,667(총 173,389,333), 7호 문장 없음 | 세액 같음 + 7호 문장 |
| F3-96 | 2주택 중과 결과 카드 | 「해당 없음」 | 배제 사유와 「중과 20%p 포함」 |

- F3-36의 기대값은 요청 본문에 `presaleRights`를 직접 넣어 잰 값이다. 취득일 2022-01-10인 권리로 쟀다.
- 분양권의 취득일이 결론을 가를 수 있다. 주택 1채에 2025-06-01 취득 분양권이면 지금 엔진은 비과세 0이다. 이 화면은 취득일을 받지 않으므로 과세로 계산하고 고지한다.

### 4.4 뒤집히는 기존 테스트

찾지 못했다. `gift-burdened-result-card-g1-8.route.anchor.test.tsx:116`이 「장기보유특별공제: 과세 양도차익 ×」를 단언하지만 공제가 있는 결과라 유지될 것으로 읽었다. 돌려서 확인한다.

### 4.5 줄 수

| 파일 | 지금 | 예상 |
|---|---|---|
| `BurdenedGiftHousingFieldSet.tsx` | 522 | 약 545 |
| `gift-burdened-transfer-api.ts` | 511 | 약 515 |
| `gift-burdened-one-house.ts` | 493 | 약 498 |
| `transfer-tax-schema-base-shape.ts` | 765 | 약 767 |
| `transfer-tax-89-2-exclusion.ts` | 609 | 약 625 |
| `transfer-tax-surcharge-predicate.ts` | 450(F2 뒤 약 455) | 약 475 |
| `BurdenedTransferTaxResultCard.tsx` | 449 | 약 460 |

## 5. 결정이 정한 것과 결정이 필요 없는 것

| 구분 | 항목 |
|---|---|
| 결정이 정했다 | SR-08(Q-6) · 33(Q-17) · 34 · 138(Q-18) · 36(Q-19) · 51(Q-29) · 52(Q-30) · 54(Q-31) · 55(Q-32) · 56(Q-33) · 93의 나목 · 다목(Q-41) · 94(Q-42) · 144(Q-52) |
| 법령 문언이나 직접 해석이 정한다 | SR-35(영 §155② · §167의3①7호) · 93의 11호(서면-2021-법규재산-1989) |
| 표시 · 배선 · 주석이라 결정이 필요 없다 | SR-37 · 38 · 39 · 53 · 88 · 89 · 90 · 91 · 92 · 95 · 96 · 119 |

결정 안에서 이 계획이 정한 것:
- **SR-33의 「따로 계산」 답.** Q-17은 「단독신고로 나눠 입력하게 한다」까지 정했다. 신축주택분만 계산할 방법이 없어 새 답을 만든다.
- **SR-34의 동시신고.** Q-18 문언은 단독신고와 동시신고를 가르지 않는다. 둘 다 적용되는 것으로 읽고 SR-33과 같은 방식으로 막는다. 6절의 질문을 본다.
- **SR-52의 「같은 날」.** Q-30의 질문이 그 경우로 한정돼 있다.
- **SR-36의 모르는 취득일.** 「모름은 혜택 불성립 + 확인 필요」 원칙을 따른다.
- **SR-35의 빈 인가일.** 같은 원칙을 따른다.

이전 묶음의 결정과의 관계: `docs/00-pm/multi-house-surcharge-menu-review-fixes/`의 O-37 · O-48 · O-49 · O-50의 결론은 바뀌지 않는다. O-50의 「직접 해석이 없다」는 근거 문장만 Q-52로 고친다. 자가 재건축은 그때 다루지 않았다.

## 6. 남은 확인

**사용자에게 물을 것**
- 토지만 출자한 조합원의 청산금을 신축주택과 **동시에** 신고할 때도 Q-18을 적용하는가. 이 계획은 적용해 막고 나눠 계산하게 한다. 고지만 하고 지금처럼 합산하면 실측 시료에서 777,435,000으로, 나눠 계산한 뒤 합산 신고한 719,144,442보다 58,290,558 크다.

- (교차 검토) 청산금 동시신고에서 두 양도일 사이에 **중과 시행일(2018.4.1.)이나 가산율 인상일(2021.6.1.)**이 끼는 경우도 유예 창 경계처럼 ⑧ · ⑫에서 막는가. Q-17의 확정 문언은 「유예 창 경계」만 적었고 권고 이유는 「날짜만으로 알 수 있는 갈림」이다. 이 계획의 기본안은 문언대로 막지 않고 고지한다. 실측 시료에서 동시신고는 나눠 계산해 합산 신고한 값보다 43,631,114(2018) · 36,622,224(2021) 크다(2.2절 표).

**확인하지 못한 것**
- 서울행정법원 2025구단52314 · 서울고등법원 2025누8680의 확정 여부.
- 종전주택을 창 안에 취득하고 창 뒤에 완공한 자가 재건축(F2-144-2)의 근거는 부동산거래관리과-366 한 건이다. 위 판결은 이 방향을 다루지 않았다.
- 서면-2021-법규재산-1989는 2주택 사안이다. 3주택과 주택 · 권리 세대는 문언이 같아 유추한 것이다.
- 토지와 건물의 취득일이 갈릴 때 위기 취득 특례의 판정 단위를 정한 해석(Q-29로 보류).
- 상속받은 토지 위에 당시 주택이 있었던 경우의 상속주택 해당 여부. 고지로만 다룬다.
- 토지 출자 조합원의 청산금 중과를 정면으로 다룬 해석. 검색 결과가 없었다.
- 부칙(2008.12.26.) 제14조①의 문언은 앞선 리뷰가 읽은 인용이다. 이번에 원문을 다시 열지 않았다.
- (교차 검토 · 정정) 종전주택을 증여받고 완공일을 취득일 칸에 넣은 **원조합원** 행. 두 날이 달라 같은 날 규칙에 들지 않고 지금 결론(특례 적용, K-2)을 유지한다. 증여일을 받는 칸이 따로 없다. **자가 재건축** 행은 날짜가 달라도 경위를 보도록 정정했으므로(3.2절) 두 행의 결론이 갈린다 — 같은 사실(행 취득일 2019-06-01 · 종전 2010-02-01 · 같은 세대 증여)의 원조합원 행은 총 236,511,000이다(probe x1 「OM gift」). 원조합원 행의 날짜가 다른 경우를 어떻게 볼지는 이전 결정(K-2)의 범위라 이번에 바꾸지 않는다.
- (교차 검토) 부동산거래관리과-331(2010.03.03.)의 존재와 본문.
- (교차 검토) F3-93-2의 「중과 유지」는 숫자를 재지 않았다. 3주택과 주택 1 + 권리 1의 11호 없는 대조값을 구현 때 잰다.
- 겸용주택의 토지 · 건물 취득일 시료(505,169,577 · 463,172,572)와 명부 없는 시료(208,420,000 · 238,420,000)는 앞선 리뷰의 관측값이다. 이번에 다시 돌리지 않았다.
- 2.5 · 3.5 · 4.4의 「확인할 테스트」는 돌리지 않았다. 전체 테스트, typecheck, 브라우저 확인도 하지 않았다.

**구현 때 확인할 것**
- E2E 시드 가운데 조정대상지역에서 청산금을 동시에 신고하는 시료가 새 차단에 걸리는지.
- 명부가 있는 토지 출자 단독신고에서 다건 집계가 `multi_house_surcharge`로 되돌아가지 않는지(F1-34-2).

## 7. probe 목록

`probes/F/`에 있다. 실행하려면 이름 끝의 `.txt`를 떼어 `__tests__/`에 두고 `<scratchpad>`를 출력 폴더로 바꾼다. `.obs.txt`는 관측 기록이다.

| probe | 관측 기록 | 다룬 항목 |
|---|---|---|
| `__probe_planF_lib.ts.txt` · `__probe_planF_e1h.ts.txt` | — | 공용 폼과 실행 함수 |
| `__probe_planF_01_redev.test.ts.txt` | `01_redev.obs.txt` | SR-33 · 34 · 37 · 38 · 39 · 89 · 90 · 95 |
| `__probe_planF_02_origin.test.ts.txt` | `02_origin.obs.txt` | SR-52 · 53 · 54 · 55 |
| `__probe_planF_03_usage.test.ts.txt` | `03_usage.obs.txt` | SR-08 |
| `__probe_planF_04_overlap.test.ts.txt` | `04_overlap.obs.txt` | SR-52 · 54 · 55, 단건과 다건 대조 |
| `__probe_planF_05_mix.test.ts.txt` | `05_mix.obs.txt` | SR-35 · 36 · 51 · 88 · 94 · 144 |
| `__probe_planF_06_rest.test.tsx.txt` | `06_rest.obs.txt` | SR-37 화면 · 51 · 56 · 89 · 138 |
| `__probe_planF_07_bg_multi.test.ts.txt` | `07_bg_multi.obs.txt` | SR-91 · 93, 재개발 다건 거부 |
| `__probe_planF_08_bundle.test.ts.txt` | `08_bundle.obs.txt` | SR-33 신축분 + 청산금 묶음 |
| `__probe_planF_09_bundle2.test.ts.txt` · `10_window` | `09_bundle2.obs.txt` · `10_window.obs.txt` | SR-33 청산금 + 토지 묶음의 유예 창 |
| `__probe_planF_11_rebuild.test.ts.txt` | `11_rebuild.obs.txt` | SR-144 보유 행 |
| `__probe_planF_12_bundle3.test.ts.txt` | `12_bundle3.obs.txt` | SR-34 · 38 묶음 |
| `__probe_planF_13_blank.test.ts.txt` | `13_blank.obs.txt` | SR-35 인가일 빈칸 · SR-34 대조 |

| `__probe_planF_x1_rebuild.test.ts.txt` (교차 검토) | `x1_rebuild.obs.txt` | SR-52 · 144 — 자가 재건축 · 원조합원 행에서 증여 · 상속일과 종전주택 취득일이 다른 경우, 증여 당시 세대 미답 |
| `__probe_planF_03_usage.test.ts.txt` 재실행 (교차 검토) | `x2_usage.obs.txt` | SR-08 — 산출세액과 총세액을 함께 적었다 |
| `__probe_planF_x3_bound.test.ts.txt` (교차 검토) | `x3_bound.obs.txt` | SR-33 — 2018.4.1. · 2021.6.1. 경계, SR-34 — 유예 창 안의 토지 출자 동시신고, 재개발 APT의 `propertyType` |

`06`의 자가 재건축 행 시료는 폼 키를 잘못 넣은 것이다. 보유 행의 값은 `11`을 본다.

## 8. 교차 검토 기록 (교차 검토)

독립 검토자가 반박과 법령 두 관점으로 이 계획을 다시 봤다. 본문에서 고친 줄에는 「(교차 검토)」를 붙였다.

**세액 · 결론이 바뀌는 정정**

| 항목 | 고치기 전 계획 | 고친 내용 | 근거 |
|---|---|---|---|
| SR-52 · SR-144 | 자가 재건축 종전주택의 취득 경위를 「같은 날일 때만」 본다 | 자가 재건축 행은 날짜가 달라도 본다. 원조합원 행만 같은 날 한정 | probe x1 — 같은 날 한정이면 총 367,961,000이 총 236,511,000으로 바뀐다 |
| SR-144 | ⑤⑧ 질문 게이트를 다루지 않았다 | 증여 당시 세대 질문 · 상속 토글 · ⑧을 종전주택 취득일 기준으로 | probe x1 — 행 취득일 2014-03-10 · 종전 2010-05-01 · 미답이 ⑧ 0건 |
| SR-34 | 묶음의 `multiHouseByInput`에도 술어를 건다 | `transfer-tax-aggregate-helpers.ts`는 고치지 않는다 | `:68-71` `isHousingLike`에 `redevelopment_apt`가 없다 |
| SR-08 | 금액에 총세액 표기가 없고 계산기 안내를 그대로 둔다 | 총세액 표기, 2025.2.28. 이후 계약의 계산기 안내를 따로 쓴다 | probe x2, 영 §154① 괄호 · §159의4 |
| SR-144 | 뒤집히는 테스트 2건 | [M37-3] 추가 | `multi-house-surcharge-holding-start.anchor.test.ts:288-294` |

**근거 · 문구 정정**: SR-95(법 §95② 괄호 전체), SR-119(236 · 재재산-261 본문 확인, 331은 보류), SR-91(기존 `transitionItemCitation` 재사용), SR-35(읽는 곳 12곳 · 부정형 3곳), SR-33(주석 두 곳 · 술어 이름 · 날짜 경계 둘), SR-34(고지에 직접 해석 없음 명시), SR-36(⑫ 거부), SR-88(조문 상수 재사용), SR-93(해석 본문 대조).

**법령 원문을 다시 읽어 계획과 같음을 확인한 것**: 영 §167의3① 본문(매매계약일 괄호 없음) · 7호 · 11호 · 12호의2와 가 · 나 · 다목, 영 §155②(입주권 · 분양권을 상속받아 취득한 신축주택 포함), 영 §159의4, 법 §95②, 서면-2021-법규재산-1989.

**다시 열지 못한 것**: 소득세법 부칙(2008.12.26.) 제14조① 원문(코드 주석의 실독 기록에 기댄다), 서울행정법원 2025구단52314 · 서울고등법원 2025누8680의 확정 여부, 부동산거래관리과-331.

**다시 재지 않은 항목**: SR-51 · 53~56 · 89 · 90 · 92 · 94 · 96 · 138은 코드 위치와 계획자 관측 기록을 대조하는 데 그쳤다.

