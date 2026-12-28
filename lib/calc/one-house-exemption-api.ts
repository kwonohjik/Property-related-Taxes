/**
 * ④⑬ 판정 메뉴 폼 → `POST /api/calc/one-house-exemption` 본문 (P4-2b-1)
 *
 * 계획서 §20.8 · UI 설계 §10 ④⑬.
 *
 * ## 🔑 필드 매핑을 **두 벌로 쓰지 않는다**
 *
 * 계산기의 변환 층은 `callTransferTaxAPI` 하나인데 **22파일 6,517줄**이고 본문 조립과 fetch가
 * 붙어 있다(부담부증여·겸용·재개발·공유지분·컴패니언 번들 — 판정 메뉴에 입력 위젯이 없는 축이
 * 대부분). 통째로 부를 수 없다.
 *
 * ⇒ 이미 분리돼 있는 **leaf 빌더를 그대로 호출**한다. §155 특례·명부·권리·§154① 단서의
 *   FLAT→nested 규칙이 계산기와 **같은 함수**에서 나와야, 두 화면이 같은 사실에 같은 답을 낸다
 *   (D-1 「화면은 나누고 엔진은 하나」의 배관 판).
 *   §155의2·§155의3 블록도 **여기서 쓰지 않는다** — `one-house-extra-facts-payload.ts`가 정본이고
 *   계산기(`transfer-tax-api.ts`)가 넘겨받은 사실을 같은 함수로 편다(P5-a). 계산기 화면에 그
 *   **입력 위젯**이 없다는 것(D-4)과, 계산기가 그 사실을 **운반하지 않는다**는 것은 다른 말이다.
 *
 * ## 판정에 필요 없는 값은 **중립 placeholder**로 보낸다
 *
 * `propertySchema`는 계산기와 공용이라 `acquisitionPrice`·`expenses` 등을 요구한다. 판정 메뉴는
 * 이 값을 묻지 않으므로 0을 보낸다 — 세액을 계산하지 않는 route라 결과에 영향이 없다.
 * 다만 `transferPrice`는 **양수 필수**이고 고가주택(12억 초과) 판정에 **실제로 쓰이므로**
 * 사용자에게 받는다(③ 예상 양도가액).
 */
import { selfRebuiltHousePayload } from "./selling-house-origin-scope";
import { buildGiftHouseholdPayload, giftHouseholdFactErrors } from "@/lib/calc/gift-household-payload";
import { judgmentSaleAssetView } from "./judgment-sale-asset-view";
import { buildExemptionProvisoPayload } from "./exemption-proviso-payload";
import { judgmentMenuFlags } from "./judgment-menu-flags";
import { buildInheritanceGeneralHousePayload } from "@/lib/calc/inheritance-general-house-scope";
import {
  calcEffectiveWasRegulatedAtAcquisition,
  calcStoredRegulatedFlags,
  effectiveIsRegulatedAtTransfer,
  GIFT_HOUSEHOLD_SCOPE_PRIMARY,
} from "@/lib/calc/effective-regulated-at-acquisition";
import { parseAmount } from "@/lib/calc/number-parse";
import { clampResidenceToHousingPeriod } from "@/lib/stores/calc-wizard-asset-residence";
import { buildHousesPayload } from "./transfer-tax-api-houses";
import { rosterOriginQuestionOpen } from "./roster-origin-question";
import { buildPresaleRightsPayload } from "./presale-rights-payload";
import { buildHouseholdSpecialPayload, buildParentalCareMergeFact } from "./transfer-tax-api-body-blocks";
import { temporaryTwoHousePayloadOf } from "./transfer-tax-api-body-blocks";
import { marriageMergeFact } from "./transfer-tax-api-body-blocks";
import { judgmentContestedNewHouse } from "./one-house-judgment-new-house";
import { judgmentContestedGiftedNewHouse } from "./one-house-judgment-new-house";
import { toRentalHousingExceptionApi } from "./transfer-tax-api-rental-housing";
import { buildNonResidentPayload } from "./one-house-non-resident";
import { buildDemolishedPayload } from "./one-house-demolished";
import { buildNonHousingUsePayload } from "./one-house-non-housing-use";
import { buildUsageChangedPayload } from "./one-house-usage-changed";
import { buildOneHouseExtraFactsPayload } from "./one-house-extra-facts-payload";

import { buildFinalHouseRestartPayload, judgmentFinalHouseRestartInScope } from "./final-house-restart";
import { landHouseholdBuildingInScope } from "./redev-field-scope";
import {
  buildReplacementHousePayload,
  buildRightThreeYearExceptionPayload,
  buildMergedHouseholdFirstHousePayload,
  buildSameHouseholdInheritancePayload,
  toEngineReductions,
} from "./transfer-tax-api-helpers";
import {
  judgmentHouseCountExclusionReductions,
  judgmentSpecialHouseExclusions,
  judgmentMergeInputVisible,
  judgmentProvisoMode,
  judgmentReplacementHouseVisible,
  judgmentUsageConversionStart,
} from "./one-house-judgment-section-scope";
import {
  deriveJudgmentHouseCount,
  judgmentSaleIsHousing,
  type OneHouseJudgmentFormData,
} from "@/lib/stores/one-house-judgment-form.types";
import type { OneHouseExemptionResponse } from "@/app/api/calc/one-house-exemption/route";
import { usesRentalStartDate } from "@/lib/tax-engine/transfer-reductions/unsold-hybrid-p5";
import { newHousingKindFieldsOf } from "@/lib/tax-engine/transfer-reductions/special-house-exclusion-kind";
import { specialHouseInheritancePayload } from "./house-count-exclusion-rows";
import { formatJudgmentFieldErrors } from "./one-house-exemption-error-format";

/**
 * 판정 메뉴의 **거주 개월 정본** — ④ 본문과 ⑤ 일시적 2주택 요건 카드가 함께 쓴다(OH-56).
 *
 * 🔴 폼-전역 `residencePeriodMonths`를 직접 읽지 않는다 — 이 메뉴의 거주 위젯은 자산-수준
 *    필드에만 쓴다(아래 본문 주석). 카드가 폼-전역 값(기본 "0")을 읽어 §154① 단서 1·3호의
 *    거주연수 요건을 늘 미충족으로 보고 「요건 A 미충족」을 띄운 것이 OH-56이다.
 */
export function deriveJudgmentResidenceMonths(form: OneHouseJudgmentFormData): number {
  return judgmentResidence(form).months;
}

function judgmentResidence(form: OneHouseJudgmentFormData) {
  const primary = form.assets[0];
  if (!primary) return { months: 0, trimmed: 0 };
  return clampResidenceToHousingPeriod(
    primary,
    form.transferDate,
    form.residencePeriodMonths,
    judgmentUsageConversionStart(form),
  );
}

/** ④ 판정 메뉴 폼 → API 본문. */
export function buildOneHouseExemptionApiBody(
  form: OneHouseJudgmentFormData,
): Record<string, unknown> {
  const primary = form.assets[0];
  if (!primary) throw new Error("양도 대상 주택이 없습니다.");

  /**
   * 🔴 **주택 수는 명부에서 파생한다**(G-1 · D-3). 판정 메뉴에는 선언 위젯이 없다.
   *
   * route도 본문의 `householdHousingCount`를 믿지 않고 독립적으로 도출하지만(P4-2a),
   * 여기서 같은 값을 실어야 하는 이유가 따로 있다 — **`provisoGate`가 이 값을 읽는다**
   * (지금은 `judgmentProvisoMode`가 같은 파생값으로 부른다).
   * 빈 문자열을 넘기면 `parseInt("") = NaN`으로 `visible:false`가 되어
   * **§154① 단서(해외이주·수용·부득이)가 조용히 사라진다**.
   */
  const houseCount = deriveJudgmentHouseCount(form);

  const housesPayload = buildHousesPayload(
    primary,
    form.houses,
    form.presaleRights.length,
    // §167의10 중과 축이라 판정 메뉴에는 입력 위젯이 없다 — 미전송(§3.2-C).
    undefined,
    form.transferDate,
    // D-13 — 중과 메뉴와 공유하는 명부 행의 중과 전용 사실(3호 칩 · ⑪ 연장)은 이 메뉴에 칸이 없고 route도 읽지 않는다 — 싣지 않는다.
    // D-66 — 입주권 양도면 행의 §155 사실(⑤가 닫는 칸)을 싣지 않는다.
    // SR1225-35 — 경위 질문이 열린 행만 「상가·토지 등 출자」 상속 사실(`inheritedAsNonHouse`)을 싣는다(⑤와 같은 술어 · 다른 행 사실은 위 옵션이 막는다).
    {
      omitSurchargeOnlyRowFacts: judgmentMenuFlags("one_house").hideSurchargeInputs,
      omitOneHouseFactRows: !judgmentSaleIsHousing(form),
      originQuestionOpen: (h) => rosterOriginQuestionOpen(form, h, true),
    },
  );
  const presaleRightsPayload = buildPresaleRightsPayload(primary.assetKind, form.presaleRights);

  return {
    propertyType: primary.assetKind,
    transferDate: form.transferDate,
    acquisitionDate: primary.acquisitionDate,
    /**
     * 예상 양도가액 — 고가주택(12억 초과) 판정에 **실제로 쓰인다**.
     *
     * 🔑 계산기와 **같은 필드**(`form.contractTotalPrice`)를 읽는다 — 자산-수준
     *    `actualSalePrice`가 아니다(`transfer-tax-api.ts:170` `totalContractPrice`와 동일 출처).
     *    판정 메뉴의 예상 양도가액은 **주택 전체**(공동명의면 타인 몫 포함 — §156①)라 안분(`applyRatio`)은 타지 않는다.
     *    공동명의 지분(결정 Q-24 — `JudgmentOwnershipShareField`)은 판정을 바꾸지 않는다. 계산기 넘기기(자산 통째)로 가고,
     *    ⑤ 세부담 시뮬레이션은 `judgmentSimulationOwnershipRatio`로 지분을 안분한다(MHS2612-MS-26).
     */
    transferPrice: parseAmount(form.contractTotalPrice),
    // ↓ 판정에 쓰이지 않는 세액 축 — 중립 placeholder.
    acquisitionPrice: 0,
    expenses: 0,
    useEstimatedAcquisition: false,
    /**
     * 🔴 `reductions`는 placeholder가 **아니다**(OH-28). route가 계산기와 같은 순서로 부르는
     *    `runHouseCountExclusionStep`이 여기서 조특법 §99의4·§98의9를 찾아 §89①3호 주택 수를
     *    1채씩 줄인다. 종전처럼 `[]`를 고정하면 두 조문이 판정 메뉴에 영원히 닿지 않는다.
     * 🔑 변환은 계산기와 **같은 leaf**(`toEngineReductions`) — 게이트는 ⑤·⑧과 같은 함수다.
     */
    reductions: toEngineReductions(
      judgmentHouseCountExclusionReductions(form),
      primary,
    ),
    annualBasicDeductionUsed: 0,
    isNonBusinessLand: false,

    isOneHousehold: form.isOneHousehold,
    isUnregistered: form.isUnregistered,
    // 결정 #5(G7-6) 하위 1 — 주소(법정동코드)가 있으면 저장된 토글이 아니라 주소 판정값을 싣는다(⑤가 토글을 숨기고 보이는 값과 같다).
    // 코드 없이 주소 문자열만 있으면 계산기 ④와 같은 leaf(`calcStoredRegulatedFlags`) — 안 만진 토글은 주소 판정값이다
    // (계획서 `judgment-menu-regulated-area-address.plan.md` Q-1 a). 저장값을 그대로 읽으면 핸드오프 뒤 계산기와 결론이 갈렸다.
    isRegulatedArea: effectiveIsRegulatedAtTransfer({
      regionCode: primary.regionCode,
      regionInDesignatedDistrict: primary.regionInDesignatedDistrict,
      transferDate: form.transferDate,
      stored: calcStoredRegulatedFlags(form).isRegulatedArea,
    }),
    // 결정 #38-10 — 증여받은 주택은 아래 `buildGiftHouseholdPayload`가 싣는 세대 사실과 같은 basis로 읽는다(⑤ 2-C·⑧과 한 값).
    // D-67 — 입주권 양도면 주택 전용 숨은 사실(동일세대 상속 개시일·증여 세대 사실·용도변경)을 읽지 않는다(⑤ 2-C와 같은 뷰).
    wasRegulatedAtAcquisition: calcEffectiveWasRegulatedAtAcquisition(
      judgmentSaleAssetView(form),
      calcStoredRegulatedFlags(form).wasRegulatedAtAcquisition,
      undefined,
      GIFT_HOUSEHOLD_SCOPE_PRIMARY,
    ),
    /**
     * ④ 양도 물건 법정동코드 — ② 화면의 소재지 검색(PNU 앞 10자리)이 세운다.
     *
     * 🔑 **제공 시 엔진이 boolean 토글을 무시한다** — `resolveWasRegulatedAtAcquisition`
     *    (`resolveWasRegulatedAtAcquisition` — `transfer-tax-exemption-holding.ts`)이 `regionCode`를 우선해
     *    `isRegulatedByBjdCode(취득일)`로 읍·면·동·택지지구 예외까지 정밀 판정한다.
     *    그래서 ⑤(2-C)가 주소가 있을 때 토글 대신 **자동 판정 결과를 읽기 전용으로** 보여준다.
     *    셋이 어긋나면 사용자가 켠 값이 조용히 버려진다(3중 패턴 — ⑤/④/⑧).
     *
     * 🔴 종전에는 이 한 줄이 없어, 명부 행(`buildHousesPayload`)에만 실리고 **거주요건 판정에는
     *    닿지 않았다**. ⑫ Zod(`transfer-tax-schema-base-shape.ts:116`)와
     *    ⑭ 매핑(`app/api/calc/transfer/engine-input.ts:68`)은 이미 있었다 —
     *    빠진 배관은 ④ 하나였다(`judgment-region-code-transport.anchor.test.ts`).
     */
    regionCode: primary.regionCode || undefined,
    // ④ 지정 지구 안인가 — 소재 동이 「동 안 일부 지구만 조정대상지역」일 때 코드 판정을 정한다.
    regionInDesignatedDistrict: primary.regionCode ? primary.regionInDesignatedDistrict : undefined,
    /**
     * 🔴 거주기간은 **폼-전역 값을 그대로 읽으면 안 된다**.
     *
     * `ResidencePeriodSection`(③에서 재사용)은 **자산-수준** `residencePeriods[]`(구간 입력)
     * 또는 `residencePeriodMonthsAsset`(직접 입력)에 쓴다. 폼-전역 `residencePeriodMonths`는
     * 그 위젯이 **건드리지 않는 옛 필드**다 — 그대로 읽으면 사용자가 「5년 거주」를 입력해도
     * 판정에는 **0개월**이 들어가 비과세가 탈락한다.
     *
     * ⇒ 계산기와 **같은 leaf**(`clampResidenceToHousingPeriod` → `deriveResidencePeriodMonths`)를
     *   쓴다. 폼-전역 값은 그 함수 안에서 **fallback**으로만 쓰인다
     *   (`transfer-tax-api.ts:242-247`과 인자까지 동일).
     *
     * ⚠️ 이 결함은 anchor가 **픽스처로 가렸다** — 폼-전역 값을 직접 넣어 두면 위젯을 붙이기
     *    전까지 드러나지 않는다(`feedback_fixture_default_masks_gate_defect`).
     */
    residencePeriodMonths: deriveJudgmentResidenceMonths(form),
    ...selfRebuiltHousePayload(primary), // ④⑬ §154⑧1호
    // ④ I-07 — 구간 모드면 구간을 함께 싣는다(용도변경 전 거주는 위 개월과 같이 잘라 낸다 — 합이 개월과 같아야 엔진이 쓴다).
    ...judgmentResidenceIntervalsPayload(form),
    householdHousingCount: houseCount,
    /**
     * §154⑤ 단서 비주택 → 주택 용도변경 — 계산기 ④(`transfer-tax-api.ts`)와 같은 모양. ⑫⑭·엔진은 이미 읽는다
     * (보유 기산 2024.2.29. 이후 양도분 · 거주요건 기준일). 종전에는 이 값을 거주 개월 상한에만 쓰고 싣지 않았다.
     */
    nonHousingToHousingConversion: (() => {
      const start = judgmentUsageConversionStart(form);
      return start
        ? { residentialUseStartDate: start, residenceMonthsTrimmed: judgmentResidence(form).trimmed }
        : undefined;
    })(),

    /**
     * §154⑧3호 동일세대 상속 통산 (OH-18) — 계산기와 **같은 leaf**.
     *
     * 🔑 게이트는 ⑤(`Step3.tsx`)·⑧(`validateStep3`)과 같은 `judgmentSaleIsHousing`이다. 조합원입주권
     *    양도에는 칸이 없으므로 남은 값을 보내지 않는다. 취득 원인은 상속일 때만 싣는다 —
     *    판정 메뉴에서 원인이 판정을 바꾸는 축은 이 통산뿐이다.
     */
    ...(judgmentSaleIsHousing(form) && primary.acquisitionCause === "inheritance"
      ? {
          acquisitionCause: "inheritance",
          // ⑫ refine이 상속에 피상속인 취득일을 요구한다(계산기와 같은 계약 — 없으면 400).
          decedentAcquisitionDate: primary.decedentAcquisitionDate || undefined,
          ...buildSameHouseholdInheritancePayload(primary),
        }
      : {}),

    /**
     * 증여받은 주택의 증여자와 계속 같은 세대 (결정 #38) — 상속과 같은 게이트·같은 방식이다. 보유 통산·「취득 당시」 기준일은
     * 엔진 한 leaf(`one-house/gift-household-basis.ts`)가 정한다. 계산기 이월과세 폼의 같은 사실과 같은 엔진 입력이 된다.
     */
    // 불완전·불일치 사실은 싣지 않는다 — 화면 basis(`calcGiftHouseholdBasis`)·계산기 ④(`buildCalcGiftHouseholdPayload`)와 같은 술어다(결정 #38-10). ⑧이 같은 규칙으로 막는다.
    ...(judgmentSaleIsHousing(form) && giftHouseholdFactErrors(primary).length === 0 ? buildGiftHouseholdPayload(primary) : {}),

    /**
     * ── 계산기와 **같은 leaf** ──────────────────────────────
     *
     * 🔑 폼을 **그대로** 넘긴다. 종전에 `householdHousingCount`를 파생값으로 덮어쓴 사본을
     *    만들어 넘겼는데, 뮤테이션(N3)이 그 사본을 지워도 단언이 하나도 깨지지 않아
     *    **네 leaf 중 누구도 그 필드를 읽지 않음**을 확인했다(전수 grep 0건).
     *    읽는 것은 아래 `provisoGate` 하나뿐이고 거기엔 파생값을 직접 넘긴다.
     *    쓰이지 않는 사본은 「언젠가 필요할 것」이라는 추측이므로 두지 않는다.
     */
    // D-66 — 입주권 양도면 명부에서 도출한 §155⑥1호·⑦·⑧ 세대 사실을 싣지 않는다(일반주택 양도 특례 — 서면-2015-부동산-1685 · ⑤·⑧ 같은 게이트).
    ...withoutOneHouseRowFacts(buildHouseholdSpecialPayload(form, primary), !judgmentSaleIsHousing(form)),
    // D-79 안 A — 양론 C2·C7 반대 입장 기준으로 다시 도출한 §155① 짝. 쟁점이 없으면 싣지 않고, 짝이 없으면 null(「다시 도출했는데 없다」).
    ...judgmentContestedTemporaryTwoHousePayload(form),
    /**
     * §156의2⑤ — ⑤·⑧과 **같은 게이트**(`judgmentReplacementHouseVisible`, OH-05).
     * 🔴 칸이 숨은 세대(입주권 없는 1주택)에서 남은 토글을 보내면 엔진 분기가 주택 수를 보지
     *    않으므로 보유기간과 무관하게 비과세가 된다.
     */
    ...(judgmentReplacementHouseVisible(form) ? buildReplacementHousePayload(form) : {}),
    ...buildRightThreeYearExceptionPayload(form),
    ...buildMergedHouseholdFirstHousePayload(form),
    ...(housesPayload ? { houses: housesPayload, sellingHouseId: "selling" } : {}),
    ...(presaleRightsPayload ? { presaleRights: presaleRightsPayload } : {}),
    // 합가 3필드 — ⑤·⑧과 **같은 게이트**. 칸이 사라진 뒤(명부를 1주택으로 줄임) 남은 값은 보내지 않는다.
    ...(judgmentMergeInputVisible(form) ? buildMergePayload(form) : {}),
    // 비거주자(판정 메뉴 전용) — ⑤·⑧과 같은 게이트(`judgmentNonResidentPeriodVisible`)
    ...buildNonResidentPayload(form),
    // 잔금 전 멸실 특약(판정 메뉴 전용, 결정 #46) — ⑤·⑧과 같은 게이트(`judgmentDemolishedDeclared`)
    ...buildDemolishedPayload(form),
    // 잔금 전 용도변경 특약(판정 메뉴 전용, 집행기준 89-154-3) — ⑤·⑧과 같은 게이트(`judgmentUsageChangedDeclared`)
    ...buildUsageChangedPayload(form),
    // 보유 중 주택 외 용도 사용 기간(판정 메뉴 전용, 집행기준 89-154-24) — ⑤·⑧과 같은 게이트(`judgmentNonHousingUseDeclared`)
    ...buildNonHousingUsePayload(form),
    ...(form.generalHouseGiftedFromDecedentWithin2yr
      ? { generalHouseGiftedFromDecedentWithin2yr: true }
      : {}),
    // OH-12c 증여일 · OH-12 신축주택 선언 — 계산기 ④와 같은 빌더
    ...buildInheritanceGeneralHousePayload(form),
    ...(form.inheritedRightChoiceWhenBothHeld
      ? { inheritedRightChoiceWhenBothHeld: form.inheritedRightChoiceWhenBothHeld }
      : {}),
    // 보유 감면주택 — 명부 행에서(행 id 포함). 옛 세대 단위 선언은 보내지 않는다(⑧이 막는다 — Q-2).
    specialHouseExclusions: judgmentSpecialHouseExclusions(form)
      .filter((e) => e.article)
      .map((e) => ({
        article: e.article,
        ...(e.houseId ? { houseId: e.houseId } : {}),
        houseAcquisitionDate: e.houseAcquisitionDate || undefined,
        houseContractDate: e.houseContractDate || undefined,
        isNationalHousing: e.isNationalHousing,
        // §97·§97의2 임대개시일 — ⑤·⑧과 같은 술어로 게이트(조문을 바꾼 뒤 남은 값은 보내지 않는다)
        ...(usesRentalStartDate(e.article) && e.houseRentalStartDate
          ? { houseRentalStartDate: e.houseRentalStartDate }
          : {}),
        // §99·§99의3 유형 · 종전(원시) §99의3 3-state (NH-23·NH-24)
        ...newHousingKindFieldsOf(e),
        requirementsConfirmed: e.requirementsConfirmed,
        ...specialHouseInheritancePayload(e),
      })),
    // §154① 단서 — 계산기와 같은 두 단계 정규화(게이트 → 유효 사유).
    // 🔑 맥락은 ⑧과 **같은 함수**로 정한다(`judgmentProvisoMode` — OH-06).
    //   2026-11 리뷰 I-16 — 계산기 단건·다건과 같은 빌더(`buildExemptionProvisoPayload`). 일시적 2주택 맥락의 미완 5호·4호는 빌더가 빼지만 판정 메뉴는 ⑧이 먼저 막는다.
    ...buildExemptionProvisoPayload(form, judgmentProvisoMode(form)),

    // ⑬ OH-22 §154⑤ 단서 처분 이력 — 계산기와 같은 빌더, 노출 술어는 명부 파생 주택 수(⑤·⑧ 공용)
    ...buildFinalHouseRestartPayload(form, judgmentFinalHouseRestartInScope(form)),

    // ── 판정 메뉴 고유 (P4-2b-0이 ⑫⑭를 열어 둔 축) ──────────
    // §155의2 장기저당담보·§155의3 상생임대 — ⑤가 입주권 양도에는 두 칸을 숨기므로 ④도 싣지 않는다(stale 선언 차단 · ⑧ 같은 게이트).
    ...buildOneHouseExtraFactsPayload(
      judgmentSaleIsHousing(form) ? form : { ...form, winWinRentalSpecial: false, longTermMortgageSpecial: false },
    ),

    /**
     * §155⑳ 장기임대주택 특례 (P4-3a) — 계산기의 leaf를 **그대로** 쓴다.
     *
     * 🔑 §161 안분 3필드까지 함께 실린다. 판정 route는 그것을 **읽지 않지만**
     *    (`checkEligibility` 인자에 없다), 여기서 골라 빼면 계산기와 다른 payload를 만드는
     *    두 번째 변환이 된다. leaf 하나를 그대로 쓰고 무엇을 읽을지는 엔진이 정한다.
     */
    // 입주권 양도에는 ⑤가 칸을 숨긴다(⑳은 주택 양도 특례 — G066) ⇒ 남은 선언을 싣지 않는다(⑧ 같은 게이트).
    ...(() => {
      if (!judgmentSaleIsHousing(form)) return {};
      const rhPayload = toRentalHousingExceptionApi(primary);
      return rhPayload ? { rentalHousingException: rhPayload } : {};
    })(),

    /**
     * §89①4호 1세대1입주권 **판정 사실** (P4-3b).
     *
     * 🔴 계산기의 `buildRedevelopmentPayload`를 쓰지 않는다 — 그 payload는 §166 3분할
     *    **산식 입력**(`rightsValue`·`settlementAmount`·`preApprovalExpenses` 등)을 Zod 필수로
     *    끌고 온다. 판정 하나를 받으려고 그 값들을 0으로 지어내면 **거짓 데이터**를 보내는 것이다.
     *    ⇒ 판정 사실만 담는 좁은 블록으로 보낸다(⑫ `oneRightExemptionFactsSchema`).
     *
     * 🔑 엔진 쪽 **규칙은 한 벌**이다 — `resolveOneRightExemptionClause`가 두 상자 어느 쪽에서
     *    오든 같은 두 사실을 받아 같은 판정을 낸다.
     */
    ...(primary.assetKind === "right_to_move_in"
      ? {
          oneRightExemptionFacts: {
            eligibleAtApproval: primary.redevExemptionEligibleAtApproval === "yes",
            // 빈 문자열은 **미입력**이다 — 엔진이 나목을 「판정 불가」로 두게 한다.
            otherHouseAcquisitionDate: primary.redevOtherHouseAcquisitionDate || undefined,
            // 나목 괄호 「대통령령으로 정하는 사유」(시행령 §155⑱) — 빈 값은 해당 없음/모름이라 보내지 않는다.
            otherHouseDisposalDelayReason: primary.redevOtherHouseDisposalDelayReason || undefined,
            // 그 사유의 「매각 등의 방법으로 양도」(D-06) — 계산기 ④와 같은 규칙(사유를 골랐을 때만).
            otherHouseDisposalDelayDisposedByThatMethod:
              primary.redevOtherHouseDisposalDelayReason && primary.redevOtherHouseDisposalDelayDisposedByThatMethod ? true : undefined,
            // E-3 후속 — 분양권 요건 연혁(인가일 < 2022-01-01이면 종전 규정). 계산기와 같은 필드다.
            approvalDate: primary.redevApprovalDate || undefined,
            // #13 — 출자 자산과 세대원 건물 소유 선언(§89①4호 본문). 계산기 ④(`transfer-tax-api-redev.ts`)와 같은 규칙:
            //       선언은 토지 출자일 때만 싣는다(주택으로 되돌린 뒤 남은 값이 엔진에 닿지 않게).
            originalAssetType: primary.redevOriginalAssetType || undefined,
            landHouseholdOwnedBuilding: !landHouseholdBuildingInScope(primary)
              ? undefined
              : primary.redevLandHouseholdOwnedBuilding === "yes"
                ? true
                : primary.redevLandHouseholdOwnedBuilding === "no"
                  ? false
                  : undefined,
          },
        }
      : {}),
  };
}

/**
 * ⑬ fetch.
 *
 * 🔴 **응답 envelope가 다른 계산 route와 다르다**(계획서 §20.2). 판정 route는
 *    성공 `{ data }` · 실패 `{ error: { code, message, fieldErrors? } }`이고,
 *    주식·양도세 route는 `{ result }` · `{ error: "문자열" }`이다.
 *    그쪽을 복사하면 화면에 **`[object Object]`** 가 뜬다.
 */
export async function callOneHouseExemptionAPI(
  form: OneHouseJudgmentFormData,
): Promise<OneHouseExemptionResponse> {
  const body = buildOneHouseExemptionApiBody(form);
  const res = await fetch("/api/calc/one-house-exemption", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const error = (json as { error?: { message?: string; fieldErrors?: Record<string, string[]> } } | null)?.error;
    const message = error?.message ?? `HTTP ${res.status}`;
    // ⑫가 어느 칸 때문에 400을 냈는지 사용자 문구로 낸다(S09-1) — 계산기 ⑬(`transfer-tax-api.ts`)과 같다.
    //   message만 던지면 「입력값이 올바르지 않습니다」만 남아 고칠 칸을 알 수 없다.
    if (error?.fieldErrors && Object.keys(error.fieldErrors).length > 0) {
      throw new Error(formatJudgmentFieldErrors(form, body, error.fieldErrors, message));
    }
    throw new Error(message);
  }
  return (json as { data: OneHouseExemptionResponse }).data;
}

/**
 * 합가 3필드(§155④⑤) — 게이트는 호출부(`judgmentMergeInputVisible`)가 건다.
 *
 * 「먼저 양도」(`isFirstTransferredInMerge`)는 **그 토글이 화면에 있을 때만** 보낸다(X3-5): 합가일 칸 아래 토글(합가일이 있을 때)
 * 또는 §155의2② 칩 아래 토글(칩이 켜져 있을 때 — `Step3`). 둘 다 숨었는데 남은 값은 사용자가 볼 수 없는 선언이다.
 */
function buildMergePayload(form: OneHouseJudgmentFormData) {
  const firstTransferToggleVisible =
    !!(form.marriageDate || form.parentalCareMergeDate) ||
    (form.longTermMortgageSpecial && form.longTermMortgageParentalCareMerge);
  return {
    // MHS2612-MS-15 — 새 취득 응답·같은 날 먼저 양도 단서 날짜는 이 leaf가 싣는다
    ...marriageMergeFact({ ...form, primaryKind: form.assets[0]?.assetKind }),
    ...buildParentalCareMergeFact(form.parentalCareMergeDate, form.parentalCareParentAge),
    ...(form.isFirstTransferredInMerge && firstTransferToggleVisible ? { isFirstTransferredInMerge: true } : {}),
  };
}

/** D-66 — 명부 행에서 도출한 §155⑥1호·⑦·⑧ 세대 사실 키. 입주권 양도 본문에서 뺀다. */
const ONE_HOUSE_ROW_FACT_KEYS = ["culturalHeritageHouse", "culturalHeritageHouseId", "ruralHouse", "unavoidableOutsideCapitalHouse"] as const;
function withoutOneHouseRowFacts(payload: object, omit: boolean): object {
  if (!omit) return payload;
  const out: Record<string, unknown> = { ...payload };
  for (const k of ONE_HOUSE_ROW_FACT_KEYS) delete out[k];
  return out;
}

/**
 * D-79 안 A — 본문 `contestedTemporaryTwoHouse`. 모양은 엔진 입장 `temporaryTwoHouse`와 같은 빌더(`temporaryTwoHousePayloadOf`)다.
 * 엔진은 양론 반대 입장 재판정 입력에만 이 값을 쓴다(`detectContestedIssues`) — 판정 결론·계산기 세액은 보지 않는다.
 */
function judgmentContestedTemporaryTwoHousePayload(
  form: OneHouseJudgmentFormData,
): { contestedTemporaryTwoHouse?: object | null; contestedGiftedInheritedTemporaryTwoHouse?: object | null } {
  const pair = judgmentContestedNewHouse(form);
  const out: { contestedTemporaryTwoHouse?: object | null; contestedGiftedInheritedTemporaryTwoHouse?: object | null } =
    pair === undefined ? {} : { contestedTemporaryTwoHouse: pair === null ? null : temporaryTwoHousePayloadOf(form, pair) };
  // D-79 C1 변형 — 양론 C1 반대 입장 짝. 같은 빌더 · 같은 null 규약.
  const gifted = judgmentContestedGiftedNewHouse(form);
  if (gifted !== undefined) out.contestedGiftedInheritedTemporaryTwoHouse = gifted === null ? null : temporaryTwoHousePayloadOf(form, gifted);
  return out;
}

/**
 * I-07 — 판정 메뉴 거주 구간 → 본문 `residenceIntervals`. 전입·전출이 모두 있는 구간만, 주거용 사용 개시일(용도변경) 전은 잘라 낸다
 * (`clampResidenceToHousingPeriod`와 같은 규칙). 직접 입력 모드·구간 없음은 싣지 않는다.
 */
function judgmentResidenceIntervalsPayload(form: OneHouseJudgmentFormData): { residenceIntervals?: { start: string; end: string }[] } {
  const primary = form.assets[0];
  if (!primary || primary.residenceInputMode !== "interval") return {};
  const from = judgmentUsageConversionStart(form);
  const intervals = primary.residencePeriods
    .filter((p) => p.moveInDate && p.moveOutDate)
    .map((p) => ({ start: from && p.moveInDate < from ? from : p.moveInDate, end: p.moveOutDate }))
    .filter((iv) => iv.start <= iv.end);
  return intervals.length > 0 ? { residenceIntervals: intervals } : {};
}

