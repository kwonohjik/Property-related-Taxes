/**
 * ⑧ 판정 메뉴 단계별 검증 (P4-2b-1)
 *
 * 계획서 UI 설계 §10 ⑧. 반환 형태는 `stock-transfer-tax-validate.ts`와 같다 —
 * 배열이고, 화면은 첫 `severity: "error"` 하나를 배너에 띄우며 `"warning"`은 진행을 막지 않는다.
 *
 * ## 🔑 ④(API 변환)와 **같은 fallback**을 쓴다 (3중 패턴)
 *
 * 어댑터가 `parseInt(x || "0")`으로 후퇴하는 필드를 여기서 「필수」로 막으면
 * 「UI는 통과인데 validate가 차단」 또는 그 반대의 모순이 생긴다
 * (`feedback_validation_sync_8th_point` · `feedback_mirror_pattern`).
 * ⇒ **어댑터가 전송을 포기하는 조건**(토글 OFF · 계약일 미입력)과 여기 차단 조건을 일치시킨다.
 *
 * ## 🔑 요건 충족 여부는 **판정하지 않는다**
 *
 * 60세·10년·18개월 같은 법령 요건은 **엔진이 판정한다**. validate가 그것을 막으면
 * 「요건 미달이라 계산조차 못 하는」 화면이 되어, 사용자가 왜 비과세가 아닌지 알 수 없다.
 * 여기서 막는 것은 **판정이 불가능한 입력**(필수값 부재·모순)뿐이다.
 */
import { selfRebuildIssue } from "./selling-house-origin-scope";
import { mergeRentalState } from "@/lib/calc/merge-rental-carveout-form";
import { newHouseOriginIssue } from "./new-house-origin-scope";
import type { JudgmentMenu } from "./judgment-menu-flags";
import { replacementResidenceMonthsCapMessage } from "./residence-interval-validate";
import { deriveResidencePeriodMonths } from "@/lib/stores/calc-wizard-asset-residence";
import { parentalCareAgeIssues } from "./parental-care-age-issue";
import { generalHouseRightAtInheritanceVisible } from "./inheritance-general-house-scope";
import { judgmentNonResidentPeriodVisible } from "./one-house-non-resident";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";

// ⑤·⑧ 공용 노출 술어 — 계산기와 **같은 것**을 쓴다(두 벌이 되면 한쪽만 개정 반영된다).
import { rightThreeYearExceptionCiteText, rightThreeYearExceptionRightKinds } from "./right-three-year-exception-scope";
import { rightDisposalYearsLabel } from "./one-house-era-labels";
import { memberOriginErrors } from "./right-member-origin-scope";
import { originalMemberFactErrors } from "./right-member-origin-scope";
import { rightApprovalOrderWarnings } from "./right-member-origin-scope";
import { inheritedPresaleRightFactErrors } from "./inherited-presale-right-facts";
import { coInheritedRightShareErrors } from "./inherited-presale-right-facts";
import {
  judgmentHouseCountExclusionReductions,
  judgmentLegacyCountExclusionCount,
  judgmentSpecialHouseExclusions,
  judgmentMergeInputVisible,
  judgmentMarriageRentalOriginVisible,
  judgmentProvisoMode,
  judgmentReplacementHouseVisible,
  judgmentTemporaryTwoHouseVisible,
} from "./one-house-judgment-section-scope";
import { judgmentDerivedNewHouse, judgmentTempTwoHouseVerdict } from "./one-house-judgment-temp-two-house";
import { judgmentContestedNewHouseRowIds } from "./one-house-judgment-new-house";
import { judgmentEraFactsNewHouse } from "./one-house-judgment-new-house";
import { sellingHouseOriginIssue } from "./selling-house-origin-scope";
import { legacyOutsideCapitalUndated } from "./legacy-outside-capital";
import { LEGACY_OUTSIDE_CAPITAL_MESSAGE } from "./legacy-outside-capital";
import { sellingOriginHouseRows } from "./card-rental-house-count";
import { rentalRosterCountIssue } from "./rental-roster-count-issue";
import { effectiveProvisoReason } from "./transfer-tax-api-helpers";
import { collectExemptionProvisoErrors } from "./exemption-proviso-validate";
import { collectFinalHouseRestartErrors, judgmentFinalHouseRestartInScope } from "./final-house-restart";
import { temporaryTwoHouseEraIssues } from "./temporary-two-house-era-facts";
import { eraFormWithOriginDates } from "./temporary-two-house-era-facts";
import { collectHouseCountExclusionReductionErrors } from "./house-count-exclusion-reduction-validate";
import { collectSpecialHouseExclusionRowErrors } from "./house-count-exclusion-reduction-validate";
import { mergeContextOf, mergeHouseSideOf } from "./merge-house-origin";
import {
  deriveJudgmentHouseCount,
  judgmentSaleIsHousing,
  withDerivedHouseCount,
  type OneHouseJudgmentFormData,
} from "@/lib/stores/one-house-judgment-form.types";
import { twoHouseExclusionStatusIssue } from "./two-house-exclusion-status";
import { houseRowFactIssues } from "./house-row-fact-issues";
import { declaredNewHouseOriginIssue } from "./declared-new-house-origin";
import { houseRentalTypeIssue } from "./house-row-required-issues";
import { houseUnavoidableIssue } from "./house-row-required-issues";
import { houseSpecialUseIssue } from "./house-row-required-issues";
import { houseUnavoidableOutsideCapitalIssue } from "./house-row-required-issues";
import { duplicateOwnedUnavoidableOutsideCapitalRows } from "./house-row-required-issues";
import { duplicateUnavoidableOutsideCapitalMessage } from "./house-row-required-issues";
import {
  err,
  warn,
  type Errors,
} from "./one-house-exemption-validate-shared";
import { validateStep3 } from "./one-house-exemption-validate-step3";

/** MHS2612-MS-45 — 중과 메뉴 ② 이중 계상 경고에 덧붙이는 문장(시나리오 A, 또는 1세대 OFF의 시나리오 B). 문구 anchor: `surcharge-validate-card-duplicate.anchor.test.ts` */
const SURCHARGE_CARD_RENTAL_COUNT_NOTE =
  " 다주택 중과 판정은 카드의 임대주택도 판정 대상 주택에 넣습니다(가액기준 지역 · 양도 당시 기준시가 3억원 이하 주택처럼 주택 수에서 빠지는 호는 제외) — 명부에 「장기임대 등록주택」으로 표시한 행이 하나라도 있으면 " +
  "카드 대신 표시한 행만 셉니다(카드의 나머지 임대주택은 더하지 않습니다).";

export type { OneHouseJudgmentValidationError } from "./one-house-exemption-validate-shared";
export { validateStep3 } from "./one-house-exemption-validate-step3";

/** ① 세대 — 1세대 해당 선언(Q-3′ 자기선언). 합가일 정합성은 칸과 함께 ③(`validateStep2`)으로 옮겼다. */
export function validateStep1(form: OneHouseJudgmentFormData, menu: JudgmentMenu = "one_house"): Errors {
  const errors: Errors = [];

  /**
   * 🔑 「1세대 비해당」 선언은 **차단하지 않는다**. 그 경우에도 판정은 나온다 —
   *    「비과세 판정 대상이 아님」이 정당한 답이고 route anchor R-6이 그것을 고정한다.
   *    여기서 막으면 사용자가 자기 상황을 사실대로 적을 수 없다.
   */
  if (!form.isOneHousehold) {
    errors.push(
      warn("isOneHousehold", "1세대에 해당하지 않으면 1세대1주택 비과세 판정 대상이 아닙니다."),
    );
  }

  // 비거주자 사실은 판정 메뉴 전용이다 — 「이 결과로 세액 계산」으로 넘기면 계산기는 거주자 기준으로 다시 계산한다.
  if (form.transferorNonResident || judgmentNonResidentPeriodVisible(form)) {
    errors.push(
      warn(
        form.transferorNonResident ? "transferorNonResident" : "nonResidentPeriod",
        // MHS2612-MS-42 — 중과 메뉴는 3호 닫기에만 쓰고 나머지는 거주자와 같은 방법으로 판정한다. 「이 판정에만 반영」은 중과 메뉴에서 사실과 반대다(양도 주택 3호 닫기).
        form.transferorNonResident && menu === "surcharge"
          ? `비거주자 사실은 이 판정에서 양도 주택의 조특법 감면임대(${MULTI_HOUSE.TAX_INCENTIVE_RENTAL_3_BASIS}) 중과 배제를 적용하지 않는 데 쓰고, 다주택 중과와 나머지 배제는 거주자와 같은 방법으로 판정합니다(결론을 가르는 항목은 확인 필요로 표시). 양도세 계산기로 넘기면 거주자 기준(1세대1주택 비과세·장기보유특별공제·조특법 감면임대 중과 배제 포함)으로 다시 계산되니 세액은 따로 확인하세요.`
          : "비거주자 사실은 이 판정에만 반영됩니다 — 양도세 계산기로 넘기면 거주자 기준(1세대1주택 비과세·장기보유특별공제 포함)으로 다시 계산되니 세액은 따로 확인하세요.",
      ),
    );
  }

  // 보유 중 비거주 기간 — 칸과 같은 게이트. 거주자가 된 날이 있어야 보유기간을 다시 셀 수 있다.
  if (judgmentNonResidentPeriodVisible(form)) {
    if (!form.residentFromDate) {
      errors.push(err("residentFromDate", "거주자가 된 날을 입력하세요 — 보유기간은 그날부터(비거주 전 보유분은 통산) 셉니다."));
    } else {
      if (form.nonResidentStartDate && form.nonResidentStartDate >= form.residentFromDate) {
        errors.push(err("nonResidentStartDate", "비거주자가 된 날은 거주자가 된 날보다 앞이어야 합니다."));
      }
      if (form.transferDate && form.residentFromDate > form.transferDate) {
        errors.push(err("residentFromDate", "거주자가 된 날이 양도일보다 뒤입니다 — 양도일 현재 비거주자라면 위 「양도일 현재 비거주자입니다」를 켜세요."));
      }
    }
  }

  return errors;
}

/**
 * ② 보유 주택·권리 — 명부 자체의 정합성 + §155의2·§155의3 필수값.
 *
 * 🔑 명부가 **비어 있어도 막지 않는다** — 1주택 세대(명부 0행 = 양도 대상 1채)가
 *    이 화면의 가장 흔한 입력이다.
 */
export function validateStep2(form: OneHouseJudgmentFormData, menu: JudgmentMenu = "one_house"): Errors {
  const errors: Errors = [];

  // 합가 칸은 ③ 이 화면에 있다 — 노출 게이트(`judgmentMergeInputVisible`)와 같은 조건에서만 경고한다.
  // D4 — 혼인·동거봉양 이중 합가(3주택)는 두 순서 모두 특례 입력이라 경고하지 않는다(2026-10-09 — 역순 인정).
  //   3주택이 아니면 두 합가는 각각 별개 특례다 — 순서와 무관하게 해당하는 쪽만 남기도록 경고한다.
  if (
    judgmentMergeInputVisible(form) &&
    form.marriageDate &&
    form.parentalCareMergeDate &&
    // N-12 — 주택 1채 + 권리 세대의 합가는 §156의2⑧⑨(§156의3⑥⑦) 축이라 §155④·⑤ 안내를 내지 않는다
    deriveJudgmentHouseCount(form) > 1 &&
    deriveJudgmentHouseCount(form) !== 3
  ) {
    errors.push(
      warn(
        "marriageDate",
        "혼인일과 동거봉양 합가일을 모두 입력했습니다 — 두 합가가 겹친 특례는 3주택일 때만 적용됩니다. 3주택이 아니면 §155④·⑤는 각각 별개 특례이므로 해당하는 쪽만 남기세요.",
      ),
    );
  }

  /**
   * Q-15 (2026-11 리뷰 D-03) — 3주택에 두 합가일이 다 있어도 두 쪽(먼저·나중에 합친 쪽) 보유 주택이 모두 있지 않으면 이중 합가(D4)가 아니라
   * 일시적 2주택과 겹친 **한 번의 합가**다. 엔진은 보유 주택의 합가 전 보유자로 어느 합가인지 고른다(`resolveTwoHouseMergeAxis`) — 비차단 안내.
   */
  const ctx3 =
    judgmentMergeInputVisible(form) && form.marriageDate && form.parentalCareMergeDate && deriveJudgmentHouseCount(form) === 3
      ? mergeContextOf(form)
      : undefined;
  if (ctx3) {
    const sides = new Set((form.houses ?? []).map((h) => mergeHouseSideOf(h, ctx3)));
    if (!(sides.has("counterpart_side") && sides.has("second_merge_side"))) {
      errors.push(
        warn(
          "marriageDate",
          "혼인일과 동거봉양 합가일을 모두 입력했습니다 — 먼저 합친 쪽과 나중에 합친 쪽의 주택이 모두 있지 않으면 두 합가가 겹친 특례가 아니라 일시적 2주택과 겹친 한 번의 합가로 보고, 보유 주택의 합가 전 보유자로 어느 합가인지 고릅니다(먼저 합친 쪽이면 앞선 합가, 나중에 합친 쪽이면 뒤의 합가).",
        ),
      );
    }
  }

  /**
   * §155④⑤ 합가 전 보유 쪽 — **차단한다**(2026-10-05 정책 변경).
   *
   * 종전에는 경고만 내고 미입력이면 엔진이 구성을 판정하지 않은 채 종전처럼 합가일·선양도만으로
   * 봤다(`resolveMergeComposition` → `unknown` → 비과세 쪽에 유리하게). 이제 그 「모름」은
   * 엔진에서 불성립 + 확인 필요로 바뀌었다(`merge-composition-unknown-unfavorable.plan.md` §3-1 ·
   * memory `feedback_unknown_fact_applies_unfavorably`). 사용자가 기존 저장 데이터를 모두
   * 삭제했으므로(2026-10-05) 「구 저장분이 한꺼번에 막힌다」는 우려는 더 이상 근거가 아니다.
   * 칸·배지와 같은 게이트·같은 분류를 쓴다.
   */
  const mergeCtx = judgmentMergeInputVisible(form) ? mergeContextOf(form) : undefined;
  if (mergeCtx) {
    form.houses?.forEach((h, i) => {
      if (mergeHouseSideOf(h, mergeCtx) === undefined) {
        errors.push(
          err(
            `houses.${i}.mergeOrigin`,
            `보유 주택 ${i + 1}: ${mergeCtx.kind === "marriage" ? "혼인" : "합가"} 전 보유자를 고르세요 — 고르지 않으면 합가 특례를 불성립으로 판정합니다(편집 → 보유자 선택).`,
          ),
        );
      }
    });
  }

  // 동거봉양 직계존속 연령(결정 #9) — 미선택 차단(하위 1 가) + §155② 단서 칩과의 어긋남 비차단 경고. 칸과 같은 게이트(`judgmentMergeInputVisible`).
  if (judgmentMergeInputVisible(form)) {
    for (const issue of parentalCareAgeIssues(form)) {
      errors.push(issue.severity === "error" ? err("parentalCareParentAge", issue.message) : warn("parentalCareParentAge", issue.message));
    }
  }

  // 혼인합가 1199 · 합가 상대 쪽 임대(0061) — 명부 밖 장기임대주택의 합가 전 보유자(칸과 같은 게이트). 고르지 않으면 엔진은 결론을 가를 때 불성립.
  if (judgmentMarriageRentalOriginVisible(form)) {
    if (mergeRentalState(form) === "unanswered") {
      errors.push(
        err(
          "rentalHousingException.counterpartHouseResidedTwoYears",
          "합가 상대 쪽 주택에 2년 이상 거주했는지 답하세요 — 「예」면 양도 주택에 거주 2년을 적용하지 않습니다(기준-2024-법규재산-0061).",
        ),
      );
    }
    form.assets[0].rentalHousingException!.rentalUnits.forEach((u, i) => {
      if (!u.mergeOrigin) {
        errors.push(
          err(
            `rentalUnits.${i}.mergeOrigin`,
            form.marriageDate
              ? `장기임대주택 ${i + 1}: 혼인 전 보유자를 고르세요 — 각각 2주택 이상인 사람끼리의 혼인이면 혼인합가 특례가 적용되지 않아(기획재정부 조세정책과-1199) 임대주택도 양쪽 주택 수에 셉니다.`
              : `장기임대주택 ${i + 1}: 합가 전 보유자를 고르세요 — 임대주택이 합가 상대 쪽이면 양도 주택에 거주 2년을 적용하지 않습니다(기준-2024-법규재산-0061).`,
          ),
        );
      }
    });
  }

  // §155① 신규 주택으로 도출된 행 — 그 행의 취득 경위를 답하게 한다(⑤ 노출·④ 전송과 같은 도출 `judgmentDerivedNewHouse`).
  const derivedNewHouse = judgmentDerivedNewHouse(form);
  const newHouseRowId = derivedNewHouse?.newHouseRowId;
  // D-79 안 A — 양론 반대 입장 짝의 신규 주택 행도 경위를 받는다. 엔진 입장에 짝이 없으면 위 행이 비어 반대 입장이 「경위 모름」으로 과세에 머문다.
  //   C1 반대 입장 짝(D-79 C1 변형)도 같다 — 엔진 입장 짝의 행과 같은 행은 위에서 이미 묻는다.
  const contestedNewHouseRowIds = judgmentContestedNewHouseRowIds(form);
  // 결정 #43-3 — 신규 주택 취득일을 직접 선언한 경로(명부 행 없음)의 경위 답이 앞뒤가 맞지 않으면 막는다. 미답은 막지 않는다(not_collected).
  //   게이트는 ⑤ 마운트(`Step2`: 섹션 노출 + `source === "declared"`)와 같다.
  if (derivedNewHouse?.source === "declared" && judgmentTemporaryTwoHouseVisible(form)) {
    const declaredIssue = declaredNewHouseOriginIssue(form, form.newHouseAcquisitionDate);
    if (declaredIssue) errors.push(err(declaredIssue.field, declaredIssue.message));
  }
  // 양도 주택이 기존주택의 연장이면 헐기 전 주택 취득일 필수 — ⑤ `HousesListSection`·④와 같은 leaf(결정 #43 하위 2).
  //   다주택 중과 판정 메뉴는 §155⑳ 카드의 임대 호도 센다(SR1225-10) — 1주택 메뉴는 명부 행과 분양권·입주권 행을 센다.
  const originRows = menu === "surcharge" ? sellingOriginHouseRows(withDerivedHouseCount(form)) : (form.houses?.length ?? 0) + (form.presaleRights?.length ?? 0);
  const sellingOrigin = sellingHouseOriginIssue(form.assets?.[0], originRows, menu !== "surcharge"); // 중과 메뉴는 행이 없으면 토글이 없다
  if (sellingOrigin) errors.push(err(sellingOrigin.field, sellingOrigin.message));
  const rebuild = selfRebuildIssue(form.assets?.[0]); // §154⑧1호
  if (rebuild) errors.push(err(rebuild.field, rebuild.message));
  const saleIsHousing = judgmentSaleIsHousing(form);
  // 옛 세대 단위 §155⑧ 값에 해소일이 없으면 ⑫가 400(계산기 ⑧과 같은 leaf) — 입주권 양도 본문은 이 값을 싣지 않는다(D-66).
  if (saleIsHousing && legacyOutsideCapitalUndated(form, form.assets?.[0]?.assetKind)) {
    errors.push(err("unavoidableOutsideCapitalSpecial", LEGACY_OUTSIDE_CAPITAL_MESSAGE));
  }
  form.houses?.forEach((h, i) => {
    if (!h.acquisitionDate) {
      errors.push(err(`houses.${i}.acquisitionDate`, `보유 주택 ${i + 1}: 취득일을 입력하세요.`));
    }
    // OH-12 — §155② 「상속개시 당시 보유한 주택」 판정 기준일. 계산기 ⑧(`transfer-tax-validate.ts`)과 같은 요구다.
    //   비우면 엔진이 판정할 수 없어 종전 동작(제외)으로 남는다 — 조용한 비과세를 막는다.
    if (h.isInherited && !h.inheritedDate) {
      errors.push(
        err(`houses.${i}.inheritedDate`, `보유 주택 ${i + 1}: 상속주택이면 상속개시일을 입력하세요.`),
      );
    }
    // 명부 행 사실 답 누락 — D7 §155⑦1호 동일세대 · §155⑦2·3호 재귀농 · §155⑦3호 귀농 ⑩3·4호·⑪ · §155① 신규 주택 취득 경위(결정 #43·#44).
    //   「모름」은 불리 — 답을 받는다. 계산기 ⑧과 같은 leaf(`houseRowFactIssues`)다.
    // D-66 — 입주권 양도면 행의 §155 특례 사실(⑤ 카드)을 묻지 않는다(일반주택 양도 특례 — ⑤·④ 같은 게이트). 신규 주택 취득 경위는 그대로.
    for (const issue of saleIsHousing ? houseRowFactIssues(h, newHouseRowId) : [newHouseOriginIssue(h, newHouseRowId)].filter((x) => x !== null)) {
      errors.push(err(`houses.${i}.${issue.field}`, `보유 주택 ${i + 1}: ${issue.message}`));
    }
    for (const contestedRowId of contestedNewHouseRowIds) {
      const contestedOriginIssue = newHouseOriginIssue(h, contestedRowId, true);
      if (contestedOriginIssue) errors.push(err(`houses.${i}.${contestedOriginIssue.field}`, `보유 주택 ${i + 1}: ${contestedOriginIssue.message}`));
    }
    // §167의10①3호·7호 기산 상태 — 명부 행 ④ 칸이 이 화면에도 열리고 ⑫가 같은 조건으로 400을 낸다(계산기 ⑧과 같은 leaf).
    const statusIssue = twoHouseExclusionStatusIssue(h);
    if (statusIssue) {
      errors.push(err(`houses.${i}.${statusIssue.field}`, `보유 주택 ${i + 1}: ${statusIssue.message}`));
    }
    // S09-1 — 장기임대 9유형 유형별 칸·부득이 사유 칸. 명부 편집기가 조건 없이 렌더하는데(`HouseEntryEditor`) ⑫ refine이 비면 400을
    //   낸다(`refineRentalRows`·`refineHouseExclusionInputs`). 계산기 ⑧과 **같은 leaf**로 ⑧이 먼저 잡는다(VD-1 규약).
    const rentalTypeIssue = houseRentalTypeIssue(h, { taxIncentiveSent: false }); // 1주택 본문은 3호 칸을 싣지 않는다(`omitSurchargeOnlyRowFacts`)
    if (rentalTypeIssue) {
      errors.push(err(`houses.${i}.${rentalTypeIssue.field}`, `보유 주택 ${i + 1}: ${rentalTypeIssue.message}`));
    }
    const unavoidableIssue = houseUnavoidableIssue(h);
    if (unavoidableIssue) {
      errors.push(err(`houses.${i}.${unavoidableIssue.field}`, `보유 주택 ${i + 1}: ${unavoidableIssue.message}`));
    }
    // D7 §167의3①4호·8호의2 — ④ 카드는 담긴 값이 있으면 이 화면에도 열리고 ⑫가 같은 조건으로 400을 낸다(계산기 ⑧과 같은 leaf).
    const specialUseIssue = houseSpecialUseIssue(h, form.transferDate);
    if (specialUseIssue) {
      errors.push(err(`houses.${i}.${specialUseIssue.field}`, `보유 주택 ${i + 1}: ${specialUseIssue.message}`));
    }
    // §155⑧ 사유 해소일 ↔ 「양도일 현재 미해소」 택일(#31) — 계산기 ⑧과 같은 leaf. 빈 값은 「모름」이라 ⑫가 400을 낸다.
    const uocIssue = saleIsHousing ? houseUnavoidableOutsideCapitalIssue(h, form.transferDate) : null;
    if (uocIssue) {
      errors.push(err(`houses.${i}.${uocIssue.field}`, `보유 주택 ${i + 1}: ${uocIssue.message}`));
    }
  });
  // §155⑧ 「각각 1개씩」 — 양도일 현재 보유 행 중 둘째 ⑧ 행부터 막는다(계산기 ⑧·⑫와 같은 leaf). 그 행의 ⑤ 토글을 끄면 풀린다.
  for (const d of saleIsHousing ? duplicateOwnedUnavoidableOutsideCapitalRows(form.houses, form.transferDate, form.assets?.[0]?.assetKind) : []) {
    errors.push(
      err(
        `houses.${d.index}.oneHouseUnavoidableOutsideCapital`,
        `보유 주택 ${d.index + 1}: ${duplicateUnavoidableOutsideCapitalMessage(`보유 주택 ${d.firstIndex + 1}`)}`,
      ),
    );
  }

  // ⑧ OH-12c — 증여분 선언이면 증여일 필수. 토글이 열리는 두 자리(② 명부 상속주택 · 상속 권리 카드) 중
  //    어느 하나라도 열려 있어야 요구한다(닫힌 칸을 요구하면 막다른 길).
  const giftToggleVisible =
    (form.houses ?? []).some((h) => h.isInherited) ||
    (form.presaleRights ?? []).some((r) => r.isInherited);
  if (giftToggleVisible && form.generalHouseGiftedFromDecedentWithin2yr && !form.generalHouseGiftDate) {
    errors.push(
      err(
        "generalHouseGiftDate",
        "피상속인으로부터 증여받은 날을 입력하세요. (2018.2.13. 이후 증여분만 상속주택 특례에서 제외됩니다)",
      ),
    );
  }
  // ⑧ OH-12 — 계산기 ⑧과 같은 술어.
  if (generalHouseRightAtInheritanceVisible(form) && !form.generalHouseRightAtInheritance) {
    errors.push(
      err(
        "generalHouseRightAtInheritance",
        "양도 주택을 상속개시 후 취득했습니다 — 상속개시 당시 보유한 조합원입주권·분양권으로 취득한 신축주택인지 선택하세요.",
      ),
    );
  }

  form.presaleRights?.forEach((r, i) => {
    if (!r.acquisitionDate) {
      errors.push(
        err(`presaleRights.${i}.acquisitionDate`, `분양권·입주권 ${i + 1}: 취득일을 입력하세요.`),
      );
    }
  });
  // 2026-11 리뷰 D-11 — 입주권 양도에서 양도하는 입주권을 목록에 다시 넣으면 「입주권 2개」로 과세된다(엔진은 목록 + 양도 대상 1 —
  //   「소득세법」 §89①4호 「조합원입주권을 1개 보유한 1세대」). 취득일·인가일이 양도 대상과 같은 입주권 행에 경고만 둔다
  //   (같은 날 입주권 둘을 상속받는 경우가 있어 막지 않는다).
  for (const i of rightRowsLikeSellingRight(form)) {
    errors.push({ field: `presaleRights.${i}.acquisitionDate`, severity: "warning", message: `분양권·입주권 ${i + 1}: 양도하는 입주권과 취득일 또는 관리처분계획 인가일이 같습니다. 양도하는 입주권은 목록에 넣지 마세요 — 판정이 자동으로 1개를 셉니다. 다른 입주권이면 그대로 두세요.` });
  }
  // 조합원입주권 취득 경위 — 주택 양도의 §89② 판정에서만 결론을 가른다(계산기와 같은 leaf).
  if (judgmentSaleIsHousing(form)) {
    for (const e of memberOriginErrors(form.presaleRights ?? [])) errors.push(err(e.field, e.message));
    for (const e of originalMemberFactErrors(form.presaleRights ?? [], form.transferDate)) errors.push(err(e.field, e.message));
    for (const w of rightApprovalOrderWarnings(form.presaleRights ?? [])) errors.push({ ...w, severity: "warning" });
  }
  // 상속 분양권 피상속인 취득일 — ④가 싣는 행이면 늘(§89②·§104⑦ 공용 날짜라 양도 자산 게이트가 없다).
  for (const e of inheritedPresaleRightFactErrors(form.presaleRights ?? [])) errors.push(err(e.field, e.message));
  // SR1225-06 — 공동상속 권리의 상속지분 지위 미선택(계산기와 같은 leaf · 다주택 중과 판정 메뉴도 이 검증을 탄다)
  for (const e of coInheritedRightShareErrors(form.presaleRights ?? [])) errors.push(err(e.field, e.message));

  /**
   * §89② 3년 초과 예외 — 필수 입력 (P6-a에서 계산기 ⑧에서 **이관**).
   *
   * 🔴 입력이 옮겨오면 **그 검증도 따라와야 한다.** 계산기에만 두면 판정 메뉴에서 종류만 고르고
   *    필수값을 비운 채 계산기로 넘길 수 있고, 계산기에는 이제 채울 칸이 없다.
   *
   * 🔑 게이트는 ⑤와 **같은 술어**(`rightThreeYearExceptionVisible`)다. 그것이 이 검증을 만든
   *    이유다 — 종전 계산기에서 술어 없이 `Kind`만 보고 막았다가, 권리를 지워 섹션이 사라진
   *    상태에서 **채울 칸도 해제할 컨트롤도 없는 영구 차단**이 났다
   *    (`transfer-tax-validate.ts`의 같은 블록 주석에 그 전례가 기록돼 있다).
   */
  const exceptionRightKinds = rightThreeYearExceptionRightKinds(form);
  if (exceptionRightKinds.length > 0) {
    // 조문은 카드를 연 권리의 종류(입주권 §156의2④ · 분양권 §156의3③), 연수는 양도일 연혁 — 카드와 같은 leaf를 읽는다(X2-2 · X2-4).
    const rightYears = rightDisposalYearsLabel(form.transferDate);
    if (form.rightThreeYearExceptionKind === "new_house" && !form.rightNewHouseCompletionDate) {
      errors.push(
        err(
          "rightNewHouseCompletionDate",
          `${rightYears} 초과 예외(시행령 ${rightThreeYearExceptionCiteText(exceptionRightKinds)}): 신축주택 완성일을 입력하세요.`,
        ),
      );
    }
    if (form.rightThreeYearExceptionKind === "delay" && !form.rightDisposalDelayReason) {
      errors.push(
        err(
          "rightDisposalDelayReason",
          `${rightYears} 초과 예외(시행규칙 §75①): ${rightYears}이 되는 날 현재의 사유를 선택하세요.`,
        ),
      );
    }
  }

  /**
   * 🔄 **§155의2 · §155의3 · §155⑳(error)의 필수값 검증은 `validateStep3`로 옮겼다**
   *    (2026-09-23 재배치 — 그 입력 3블록이 ② 양도 대상 화면으로 갔다).
   *    ⑤와 ⑧이 같은 화면에 있어야 한다는 3중 패턴 규약을 따른 것이다.
   */

  /**
   * §155⑳ **이중 입력 경고만** 여기에 남는다 — 조건이 `form.houses.length > 0`이라
   * **명부가 있는 이 화면**에서만 의미가 있다. ②(양도 대상)의 검증에 두면 사용자가 ②를
   * 지난 **뒤에** 명부를 채우므로 그 시점에 다시 평가되지 않는다.
   *
   * ✅ **표시 경로가 생겼다**(2026-09-25). 오케스트레이터가 현재 단계의 경고를 amber 카드로
   *    상시 렌더한다(`OneHouseJudgmentCalculator.tsx` · `ValidationWarnings.tsx`). 그러니
   *    위 배치 근거는 이제 **실제로 작동한다** — ③에 두었기에 명부를 채운 뒤 그 화면에서 뜬다.
   *    ②에 두었다면 사용자가 ②를 지난 **뒤에** 명부를 채우므로 영영 평가되지 않았다.
   *
   * 특례로 주택 수에서 빼는 임대주택을 명부에도 넣으면 주택 수가 부풀려져 판정이 과세로
   * 뒤집힌다. 차단하지는 않는다 — 둘이 정말 다른 주택일 수 있다.
   */
  const primary = form.assets[0];
  // 카드 호 수를 넘는 「장기임대」 행은 막는다(N-07 · 계산기 ⑧과 같은 leaf).
  const rentalCount = judgmentSaleIsHousing(form) ? rentalRosterCountIssue(form, primary) : null;
  if (rentalCount) errors.push(err(`houses.${rentalCount.rowIndex}`, rentalCount.message));
  if (
    judgmentSaleIsHousing(form) &&
    primary?.rentalHousingException?.applyException &&
    (primary.rentalHousingException.rentalUnits?.length ?? 0) > 0 &&
    (form.houses?.length ?? 0) > 0
  ) {
    errors.push(
      warn(
        "houses",
        "장기임대주택 특례로 선언한 임대주택은 위 「보유 주택」 명부에 다시 넣지 마세요. " +
          "특례가 주택 수에서 빼 주는 대상이라, 명부에도 있으면 주택 수가 이중 계상됩니다. " +
          // F-1 Q-3 — 불성립이면 임대주택은 일반 주택이다. 명부에 「장기임대 등록주택」으로 넣으면 판정이 그 주택을 세어 다른 특례를 본다.
          "다만 특례 요건을 갖추지 못한 경우 임대주택이 일시적 2주택의 신규 주택 등 다른 특례에 해당하는지 보려면, " +
          "명부에 취득일과 함께 넣고 「장기임대 등록주택」으로 표시하세요." +
          // MHS2612-MS-45 — 중과 메뉴는 이중 계상 설명만으로는 부족하다: 중과 판정은 요건 충족 여부와 관계없이 카드 호를 센다.
          //   시나리오 A, 또는 1세대 OFF(R5 — 시나리오를 보지 않는다 · O-41 A·B 모두). 1세대 ON·B는 성립 여부를 ⑧이 정적으로 몰라 문장을 내지 않는다(불성립 R1은 사용자 결정 대기).
          //   「전부 아니면 전무」는 엔진 술어 `rosterCountsRentalUnits`(`transfer-tax-rental-housing-judge.ts`)가 정한다 — 이 문장은 그 결과의 설명이다.
          (menu === "surcharge" && (primary.rentalHousingException.scenario === "A" || !form.isOneHousehold) ? SURCHARGE_CARD_RENTAL_COUNT_NOTE : ""),
      ),
    );
  }

  /**
   * ③ 대체주택(§156의2⑤) — 필수 입력 (P6-b에서 계산기 ⑧에서 **이관**).
   *
   * 🔴 입력이 옮겨오면 **그 검증도 따라와야 한다.** 계산기에는 이 칸이 없다
   *    (`TemporaryTwoHouseSection mode="calc"`는 합가만 그린다).
   *
   * 🔑 게이트는 ⑤·④와 **같은 술어**(`judgmentReplacementHouseVisible`)다(OH-05). 종전에는
   *    일시적 2주택 섹션 게이트(주택 2채 이상)를 빌려 써서, 법령 기본 사례인 「대체주택 1채 +
   *    조합원입주권 1개」에서 칸도 검증도 사라졌다. 계산기가 이 짝을 잃었다가 「화면엔 칸이
   *    없는데 ⑧이 요구」하는 영구 차단을 낸 전례가 `transfer-tax-validate.ts`에 남아 있다.
   *
   * 🔄 §155① 두 날짜의 필수 검증은 없앴다(2026-09-22) — 신규주택 취득일은 명부에서 도출되고
   *    화면에 입력란이 없다. 도출이 성립하지 않으면 §155①이 적용되지 않을 뿐 계산은 진행되고,
   *    그 사실은 판정 결과의 불성립 사유(`collectUnmetExceptions`)가 알린다.
   */
  if (judgmentReplacementHouseVisible(form) && form.replacementHouseSpecial) {
    if (!form.replBusinessApprovalDate) {
      errors.push(err("replBusinessApprovalDate", "대체주택 특례: 사업시행계획인가일을 입력하세요."));
    }
    // 완성 전 양도 갈래는 준공일을 요구하지 않는다(S15-4 · ④와 같은 `=== true` 읽기).
    if (form.replSoldBeforeCompletion !== true && !form.replCompletionDate) {
      errors.push(err("replCompletionDate", "대체주택 특례: 신축주택 준공일을 입력하세요(아직 완성되지 않았다면 「완성 전 양도」를 고르세요)."));
    }
    if (!form.replResidenceMonths || parseInt(form.replResidenceMonths, 10) <= 0) {
      errors.push(
        err("replResidenceMonths", "대체주택 특례: 대체주택 거주개월수를 1개월 이상 입력하세요."),
      );
    } else {
      // D-14 · 결정 Q-8 — 칸은 유지하되 보유기간 상한(엔진·⑫와 같은 기준)과, 양도 주택 거주 위젯과 다르면 경고(같은 주택의 거주기간이다).
      const replMonths = parseInt(form.replResidenceMonths, 10);
      const replPrimary = form.assets?.[0];
      const capMsg = replacementResidenceMonthsCapMessage(replMonths, replPrimary?.acquisitionDate, form.transferDate);
      if (capMsg) errors.push(err("replResidenceMonths", `대체주택 특례: ${capMsg}`));
      const widgetMonths = replPrimary ? deriveResidencePeriodMonths(replPrimary, form.transferDate, form.residencePeriodMonths) : undefined;
      if (!capMsg && widgetMonths !== undefined && widgetMonths !== replMonths) {
        errors.push(
          warn(
            "replResidenceMonths",
            `대체주택 특례: 대체주택 거주개월수(${replMonths}개월)와 양도 주택 거주기간(${widgetMonths}개월)이 다릅니다 — 양도하는 주택이 대체주택이면 같은 기간입니다. 특례 판정에는 대체주택 거주개월수를 씁니다.`,
          ),
        );
      }
    }
    if (!form.replWillResideNewHouse) {
      errors.push(
        err(
          "replWillResideNewHouse",
          "대체주택 특례: 신축주택 1년 이상 거주 예정에 동의해야 비과세를 적용할 수 있습니다.",
        ),
      );
    }
  }

  /**
   * §154① 단서 — **사유별 필수 입력** (OH-06 · OH-33). 계산기와 같은 leaf.
   *
   * 🔴 종전 주석은 「옮길 것이 없다」였다. 그 근거는 `temporary_two_house` 맥락만 따졌다 —
   *    그 맥락에서는 2호나·다목·5호가 화이트리스트 밖이라 ""로 정규화됐다(5호는 2026-10-26 F-2부터 그 맥락에서도 받아 여기서 막는다). 그러나 이 화면은
   *    `one_house` 맥락 카드도 그리고(`Step2.tsx`), 거기서는 7개 사유가 모두 선택된다.
   *    엔진은 5호의 「계약금 지급일 현재 무주택」을 **UI 검증에 맡긴 채** 거주요건을 면제하므로
   *    (`resolveExemptionProviso`) 여기서 막지 않으면 막는 층이 하나도 없다.
   *
   * 🔑 맥락은 ④와 **같은 함수**(`judgmentProvisoMode`)로 정한다 — ④가 사유를 보내지 않는
   *    맥락(카드 숨김)의 stale 사유는 막지 않는다(영구 차단 방지).
   */
  /**
   * 조특법 주택 수 제외(§99의4·§98의9·보유 감면주택) — 명부 행의 필수값 (OH-28). 계산기와 **같은 leaf**.
   * 🔑 게이트는 ④와 같은 `judgmentHouseCountExclusionReductions`·`judgmentSpecialHouseExclusions`
   *    (양도 대상 주택일 때만). 선언은 행 값(취득일·가액·면적)으로 채워져 오므로 그 칸이 비면
   *    행 기본 정보가 비어 있는 것이다 — 메시지에 행 번호를 붙여 어디를 고칠지 알린다.
   */
  const rowNo = (id: string | undefined) => (form.houses ?? []).findIndex((h) => h.id === id) + 1;
  for (const r of judgmentHouseCountExclusionReductions(form)) {
    for (const message of collectHouseCountExclusionReductionErrors(r, form.transferDate)) {
      errors.push(err("houses", `보유 주택 ${rowNo(r.houseId)}: ${message}`));
    }
  }
  for (const e of judgmentSpecialHouseExclusions(form)) {
    for (const message of collectSpecialHouseExclusionRowErrors(e)) {
      errors.push(err("houses", `보유 주택 ${rowNo(e.houseId)}: ${message}`));
    }
  }
  /**
   * 🔴 어느 주택인지 지정되지 않은 옛 선언 — 다시 판정하지 않는다(계획서 Q-2(a)).
   *    종전처럼 1채를 빼 주면 명부에 없는 주택을 빼는 과소과세(P6)가 그대로 남는다.
   *    해소 경로는 ③ 화면의 안내 카드(행에서 지정 → 기존 선언 삭제)다 — 입력 칸 없는 영구 차단이 아니다.
   */
  const legacyCount = judgmentLegacyCountExclusionCount(form);
  if (legacyCount > 0) {
    errors.push(
      err(
        "houses",
        `주택 수 제외(조특법) 선언 ${legacyCount}건이 어느 주택인지 지정되지 않았습니다. 보유 주택 목록에서 해당 주택의 「편집」 → 「주택 수 제외(조특법)」로 다시 지정한 뒤, 안내 카드에서 기존 선언을 삭제하세요.`,
      ),
    );
  }

  errors.push(...collectTempTwoHouseEraIssues(form));

  const provisoReason = effectiveProvisoReason(judgmentProvisoMode(form), form.provisoReason);
  for (const message of collectExemptionProvisoErrors({
    reason: provisoReason,
    departureDate: form.provisoDepartureDate,
    departureOnlyHouse: form.provisoDepartureOnlyHouse,
    transferDate: form.transferDate,
    expropriationDate: form.provisoExpropriationDate,
    rentalLeaseStartDate: form.provisoRentalLeaseStartDate,
    rentalLeaseResidenceMonths: form.provisoRentalLeaseResidenceMonths,
    preContractNoHouse: form.provisoPreContractNoHouse,
    rental4ho: form,
  })) {
    errors.push(err("provisoReason", message));
  }
  // OH-22 §154⑤ 단서 처분 이력 — ⑤·④와 같은 노출 술어(명부 파생 주택 수)
  for (const message of collectFinalHouseRestartErrors(form, judgmentFinalHouseRestartInScope(form))) {
    errors.push(err("finalHouseRestartHistory", message));
  }

  return errors;
}

/**
 * §155①2호 조정대상지역 일시적 2주택 새 입력 (OH-01 A2b).
 *
 * 🔑 게이트는 ⑤(`TempTwoHouseRegulatedInputs`)와 **같은 판정 결과**(`judgmentTempTwoHouseVerdict`의
 *    `regulated.relevant`·`moveInRelevant`)다 — 칸이 없는 화면에서 막지 않는다.
 * 🔑 차단은 모순뿐이다(계약일 > 취득일 · 임차인 토글 ON인데 종료일 없음 · 종료일 ≤ 취득일).
 *    ④는 임차인 토글이 켜졌을 때만 종료일을 싣는다(`toTemporaryTwoHouseEraFacts`) — 같은 조건이다.
 * 🔑 미입력은 **경고**만 한다 — 엔진이 판정 보류로 고지하고(종전 대리 지표로 계산) 결론을 지어내지 않는다.
 */
function collectTempTwoHouseEraIssues(form: OneHouseJudgmentFormData): Errors {
  if (!judgmentTemporaryTwoHouseVisible(form)) return [];
  // ⑤와 같은 짝 — 엔진 입장 짝이 없으면 양론 반대 입장 짝(D-79). 연혁 칸은 그 짝의 신규 주택을 말한다.
  const derived = judgmentEraFactsNewHouse(form);
  const v = judgmentTempTwoHouseVerdict(form, derived ?? judgmentDerivedNewHouse(form));
  if (v.status === "pending" || !v.regulated.relevant) return [];
  // 규칙 본문은 증여세 부담부증여(E-1)와 공용 leaf다 — 두 벌로 두지 않는다.
  // 권리 유래 신규 주택은 그 행의 권리 취득일이 「권리 취득」 시점이다 — 숨겨진 폼 전역 계약일 칸의 낡은 값으로 막지 않는다(결정 #43 · ④·⑤와 같은 leaf).
  return temporaryTwoHouseEraIssues(eraFormWithOriginDates(form, derived?.newHouseOrigin), {
    newAcquisitionDate: derived?.newAcquisitionDate,
    determined: v.regulated.determined,
    moveInRelevant: v.regulated.moveInRelevant,
  });
}

/**
 * 화면 인덱스 → 그 단계의 검증 (**매핑 정본 1벌**).
 *
 * 🔑 **함수명 ≠ 화면 번호다.** 인덱스 매핑은 0=①세대 · 1=②양도 대상(`validateStep3`) ·
 *    2=③보유 주택(`validateStep2`) · 3=④결과(검증 없음). 순서를 뒤집은 이유는
 *    `OneHouseJudgmentCalculator.tsx`의 `STEPS` 주석에 있다(데이터 의존 방향).
 *
 * 종전에는 이 삼항이 **두 벌**이었다(여기 + 오케스트레이터 `validateCurrent`). 경고 배너가
 * 「현재 단계의 전체 배열」을 필요로 하면서 세 벌째가 될 참이라 한 벌로 합쳤다 —
 * 매핑이 갈리면 배지·차단·경고가 서로 다른 단계를 가리킨다.
 */
export function validateStepByIndex(form: OneHouseJudgmentFormData, step: number, menu: JudgmentMenu = "one_house"): Errors {
  switch (step) {
    case 0:
      return validateStep1(form, menu);
    case 1:
      return validateStep3(form, menu);
    case 2:
      return validateStep2(form, menu);
    default:
      return [];
  }
}

/** 사이드바·단계 배지용 — 단계별 error 개수(경고는 세지 않는다 — 진행을 막지 않으므로). */
export function getStepErrorCount(form: OneHouseJudgmentFormData, step: number): number {
  return validateStepByIndex(form, step).filter((e) => e.severity === "error").length;
}

/**
 * ⑥ 사이드바 경고 표식용 — `getStepErrorCount`의 **심각도 짝**.
 *
 * 🔑 배너(`ValidationWarnings`)는 **현재 단계**의 경고만 띄운다. 다른 단계의 경고는
 *    결과 화면에 가야 모이므로, 그 전까지 알려 주는 것은 사이드바 표식뿐이다.
 */
export function getStepWarningCount(form: OneHouseJudgmentFormData, step: number): number {
  return validateStepByIndex(form, step).filter((e) => e.severity === "warning").length;
}

/** 결과 단계 진입 전 전 단계 일괄 검증. */
export function validateAllSteps(form: OneHouseJudgmentFormData): Errors {
  return [...validateStep1(form), ...validateStep2(form), ...validateStep3(form)];
}

export { computeOneHouseJudgmentSummary } from "./one-house-judgment-summary";

/** D-11 — 입주권 양도일 때 취득일 또는 인가일이 양도 대상 입주권과 같은 입주권 행의 순번. */
function rightRowsLikeSellingRight(form: OneHouseJudgmentFormData): number[] {
  const p = form.assets[0];
  if (!p || judgmentSaleIsHousing(form)) return [];
  const out: number[] = [];
  (form.presaleRights ?? []).forEach((r, i) => {
    if (r.type !== "redevelopment_right") return;
    const sameAcq = !!r.acquisitionDate && r.acquisitionDate === p.acquisitionDate;
    const sameApproval = !!r.managementDisposalApprovalDate && r.managementDisposalApprovalDate === p.redevApprovalDate;
    if (sameAcq || sameApproval) out.push(i);
  });
  return out;
}

