/**
 * 겸용주택 1세대1주택 비과세 — 판정 뒤 고지와 근거 문구. `transfer-tax-mixed-use-exemption.ts`에서 분리(800줄 정책).
 * 판정 값은 바꾸지 않는다.
 */

import { requiredOneHouseHoldingYears } from "./one-house/non-resident-holding";
import type { DeemedOneHouseBasis } from "./types/multi-house-surcharge.types";
import { meetsOneHouseHoldingResidence, resolveDeemedOneHouseBy155 } from "./transfer-tax-exemption";
import { resolveWasRegulatedAtAcquisition } from "./transfer-tax-exemption-holding";
import {
  giftHouseholdFactDecides,
  giftHouseholdNotice,
  giftPriorResidenceDecides,
  giftPriorResidenceNotice,
} from "./one-house/gift-household-notice";
import { mixedUseUnmetNotices } from "./transfer-tax-mixed-use-unmet-notices";
import { mixedUseRequirementReviewNotice } from "./transfer-tax-mixed-use-unmet-notices";
import { mixedUseResidenceYearsLabel } from "./transfer-tax-mixed-use-unmet-notices";
import { decisiveProvisoException } from "./one-house/decisive-proviso";
import { deemedPathProvisoNotices } from "./transfer-tax-one-house-warnings";
import { rental4hoUndeterminedNotice } from "./one-house/era-undetermined";
import { rental4hoFavorableProviso } from "./one-house/era-notice-relevance";
import { mixedUseExemptBasis } from "./transfer-tax-mixed-use-exempt-basis";
import { isOldSurchargeClauseEra } from "./data/surcharge-old-clauses-era";
import { article89Clause2Notices } from "./transfer-tax-89-2-consequences";
import type { MixedUseAssetInput } from "./types/transfer-mixed-use.types";
import type { OneHouseSpecialRulesData } from "./schemas/rate-table.schema";
import type { DeemedOneHouseReqInput } from "./one-house/merge-deeming";
import type { calculateHoldingPeriod } from "./tax-utils";
import type { resolveMixedUsageChange } from "./transfer-tax-mixed-use-usage-change";
import type { Article89Clause2Result } from "./transfer-tax-89-2-exclusion";
import type { MixedUseRentalResidence } from "./transfer-tax-mixed-use-rental-residence";


/** §155 의제 판정 결과 → 일반 경로 판정의 적용 특례 id(`one-house/deemed-verdict.ts`). 근거 고지 leaf가 이 id를 읽는다. */
export function deemedAppliedIds(basis: DeemedOneHouseBasis | undefined): string[] {
  const temp = "155-1-temporary-two-house";
  const marriage = "155-5-marriage-merge";
  const parental = "155-4-parental-care-merge";
  switch (basis) {
    case "temporary_two_house":
      return [temp];
    case "marriage_merge":
      return [marriage];
    case "parental_care_merge":
      return [parental];
    case "marriage_merge_overlap":
      return [marriage, temp];
    case "parental_care_merge_overlap":
      return [parental, temp];
    case "double_merge":
      return [marriage, parental];
    default:
      return [];
  }
}

interface MixedExemptionNoticeArgs {
  asset: MixedUseAssetInput;
  transferDate: Date;
  oneHouseSpecialRules: OneHouseSpecialRulesData;
  warnings: string[];
  exemptionReqInput: Parameters<typeof meetsOneHouseHoldingResidence>[0];
  exemptionHoldingStart: Date;
  exemptionHolding: ReturnType<typeof calculateHoldingPeriod>;
  usageChange: ReturnType<typeof resolveMixedUsageChange>;
  meetsOneHouseRequirements: boolean;
  isUnregistered: boolean;
  isOneHouseExempt: boolean;
  houseCountOk: boolean;
  houseCountOkWithoutSpecial155: boolean;
  special155Basis: string | undefined;
  overlapExcludedClause: string | undefined;
  isOneHouseholdForHouseCount: boolean;
  clause2Excluded: boolean;
  article89Clause2: Article89Clause2Result | undefined;
  exemptionDeemedInput: DeemedOneHouseReqInput;
  exemptionDeemed155: DeemedOneHouseBasis | undefined;
  rentalResidence: MixedUseRentalResidence | undefined;
  ruralOverlapDeemed: boolean;
  heritageOverlapDeemed: boolean;
  declared: MixedUseAssetInput["article155SpecialHouses"];
}

/**
 * 판정이 끝난 뒤의 고지(증여 세대 사실 · §155 의제 · §89② · 단서 · 미충족 사유)를 `warnings`에 싣고 비과세 근거 문구를 돌려준다.
 */
export function pushMixedExemptionNotices(p: MixedExemptionNoticeArgs): string | undefined {
  const {
    asset,
    transferDate,
    oneHouseSpecialRules,
    warnings,
    exemptionReqInput,
    exemptionHoldingStart,
    exemptionHolding,
    usageChange,
    meetsOneHouseRequirements,
    isUnregistered,
    isOneHouseExempt,
    houseCountOk,
    houseCountOkWithoutSpecial155,
    special155Basis,
    overlapExcludedClause,
    isOneHouseholdForHouseCount,
    clause2Excluded,
    article89Clause2,
    exemptionDeemedInput,
    exemptionDeemed155,
    rentalResidence,
    ruralOverlapDeemed,
    heritageOverlapDeemed,
    declared,
  } = p;
  /**
   * 결정 #38 후속 — 증여받은 겸용주택의 세대 사실 확인 필요 고지. 단건(`collectEraUndetermined`)과 **같은 문구·같은 반사실 규칙**
   * (`gift-household-notice.ts`)이고, 겸용 결과에는 판정 보류 칸이 없어 경고로 싣는다. 세대 사실만 바꾼 §154① 판정이 결론을 가를 때만
   * 낸다 — 주택 수·미등기·§89② 배제로 이미 과세면 말하지 않는다(단건 게이트와 같은 방향).
   */
  const giftBasis = asset.giftHouseholdBasis;
  const giftNotice = giftHouseholdNotice(giftBasis, "gift");
  if (
    giftBasis &&
    giftNotice &&
    isOneHouseholdForHouseCount &&
    houseCountOk &&
    !isUnregistered &&
    !clause2Excluded &&
    giftHouseholdFactDecides(giftBasis, String(meetsOneHouseRequirements), (b) =>
      String(meetsOneHouseHoldingResidence({ ...exemptionReqInput, giftHouseholdBasis: b }, oneHouseSpecialRules.one_house_exemption)),
    )
  ) {
    warnings.push(giftNotice.reason);
  }
  // 결정 #38-7 — 증여 전 동일세대 거주 개월 고지. 같은 문구·같은 반사실 규칙(`gift-household-notice.ts`). 개월을 바꾼 §154① 판정이 결론을 가를 때만.
  const giftPriorNotice = giftPriorResidenceNotice(giftBasis);
  if (
    giftBasis &&
    giftPriorNotice &&
    isOneHouseholdForHouseCount &&
    houseCountOk &&
    !isUnregistered &&
    !clause2Excluded &&
    giftPriorResidenceDecides(giftBasis, String(meetsOneHouseRequirements), (b) =>
      String(meetsOneHouseHoldingResidence({ ...exemptionReqInput, giftHouseholdBasis: b }, oneHouseSpecialRules.one_house_exemption)),
    )
  ) {
    warnings.push(giftPriorNotice.reason);
  }
  // §155⑥⑦⑧ 의제가 비과세를 연 경우 — 겸용주택에 이 특례를 적용한 정면 해석례가 없어 사실대로 알린다(S08-3).
  //   D2-T1 · D2-U1 — ⑥·⑦을 뺀 3주택의 §155①(D3)도 겸용주택을 그 항의 「일반주택」으로 본 것이라 같은 고지를 낸다.
  if (((!houseCountOkWithoutSpecial155 && special155Basis !== undefined) || overlapExcludedClause) && isOneHouseExempt) {
    warnings.push(
      `겸용주택의 주택 부분을 「${overlapExcludedClause ? `${overlapExcludedClause}을 뺀 §155①` : special155Basis}」에 따라 1세대1주택으로 보아 영 §154①을 적용했습니다 — ` +
        "같은 영 §154③이 겸용주택을 주택으로 보고 §155⑥·⑦·⑧의 「일반주택」에서 겸용주택을 빼는 문언은 없으나, " +
        "겸용주택 양도에 이 특례를 정면으로 적용한 해석례는 확인하지 못했습니다 — 확인 필요",
    );
  }
  warnings.push(
    ...article89Clause2Notices(article89Clause2, isOneHouseExempt, transferDate, {
      // 미선언·확인 필요 고지는 선언이 비과세를 바꿀 때만(G5-8). 겸용 경로는 중과 적용 여부가 이 시점에 없어 구 §167의11①1호 시대 양도는 그대로 둔다.
      coreWouldPass: houseCountOk && meetsOneHouseRequirements && !isUnregistered,
      surchargeDeclarationMatters: isOldSurchargeClauseEra(transferDate),
    }),
  );
  // 4호 미충족 · §155① 취득 선후 — 일반 경로와 같은 문장·같은 게이트(1세대 · 비과세 아님 · 핵심 판정 불성립 — 단건 `coreWouldPass`).
  if (exemptionDeemedInput.isOneHousehold && !isOneHouseExempt && !(houseCountOk && meetsOneHouseRequirements && !isUnregistered)) {
    warnings.push(
      ...mixedUseUnmetNotices(exemptionDeemedInput, oneHouseSpecialRules, {
        transferDate,
        oneHouseExemptionProviso: asset.oneHouseExemptionProviso,
      }),
    );
  }
  // 삭제 전 §154①4호 미선택 안내 — 일반 경로와 같은 함수·같은 조건. 1주택은 그대로 내고(Q-3 a), 일시적 2주택·합가는
  //   4호가 성립한다고 채운 반사실 판정이 비과세일 때만 낸다(일반 경로 `rental4hoDecides`와 같은 반사실 입력 · G-5).
  //   미등기는 일반 경로도 내지 않는다.
  if (exemptionDeemedInput.isOneHousehold && !isUnregistered) {
    const rental4hoNotice = rental4hoUndeterminedNotice(exemptionDeemedInput, oneHouseSpecialRules, isOneHouseExempt, {
      rental4hoDecides: () => {
        if (clause2Excluded) return false;
        const proviso = rental4hoFavorableProviso(transferDate);
        const deemedWith4ho = resolveDeemedOneHouseBy155({ ...exemptionDeemedInput, oneHouseExemptionProviso: proviso }, oneHouseSpecialRules);
        return (
          (houseCountOk || deemedWith4ho !== undefined) &&
          meetsOneHouseHoldingResidence({ ...exemptionReqInput, oneHouseExemptionProviso: proviso }, oneHouseSpecialRules.one_house_exemption)
        );
      },
    });
    if (rental4hoNotice) warnings.push(rental4hoNotice.reason);
  }
  // 일시적 2주택 · 합가 의제가 깨져 주택 수 축이 서지 않으면 아래 자체 §154① 문장이 나가지 않는다 — 정본 요건 검토표의
  //   미충족 행을 일반 계산기와 같은 문장으로 알린다(`mixed-use-unmet-reason-calc.plan.md` Q-1 a). 위 고지와 같은 사유는 뺀다.
  //   주택 수 축이 서지 않으면 비과세(`isOneHouseExempt`)도 아니다 — 따로 묻지 않는다.
  if (exemptionDeemedInput.isOneHousehold && !houseCountOk) {
    const reviewNotice = mixedUseRequirementReviewNotice(exemptionDeemedInput, oneHouseSpecialRules, {
      isUnregistered,
      article89Clause2,
    }, warnings);
    if (reviewNotice) warnings.push(reviewNotice);
  }
  // §155 의제 경로의 §154① 단서(5호 · 삭제 전 4호) 회신 근거·확인 필요 — 일반 경로와 같은 문장을 경고로 싣는다(근거 이름은 아래 「근거:」 줄).
  const decisiveProviso = isOneHouseExempt
    ? decisiveProvisoException(exemptionReqInput, oneHouseSpecialRules.one_house_exemption)
    : undefined;
  // 비과세 근거 — 일반 경로 `exemptReason`에 해당하는 문구를 결과 「근거:」 줄로 싣는다(`mixed-use-exempt-basis-row.plan.md` Q-1 a).
  //   1주택 단서 근거는 종전 경고 문장(#3380)에서 이 줄로 옮겼다(Q-2 a). §155 의제 경로의 회신 고지(아래)는 경고에 남긴다.
  const exemptBasis = isOneHouseExempt
    ? mixedUseExemptBasis({
        deemedOneHouseBy155: exemptionDeemed155,
        mergeFacts: exemptionDeemedInput,
        rentalResidenceDeemed: rentalResidence?.deemed === true,
        ruralOverlap: ruralOverlapDeemed,
        ruralKind: declared?.ruralHouse?.kind,
        heritageOverlap: heritageOverlapDeemed,
        special155Basis: houseCountOkWithoutSpecial155 ? undefined : special155Basis,
        decisiveProviso,
      })
    : undefined;
  if (decisiveProviso) {
    warnings.push(
      ...deemedPathProvisoNotices([
        decisiveProviso.id,
        ...deemedAppliedIds(exemptionDeemed155),
        ...(special155Basis !== undefined ? ["155-6-special-house"] : []),
      ]),
    );
  }
  // 배제 확정 — 단건은 판정 결과(`article89Clause2`)를 결과 카드가 보여 주지만 겸용 결과뷰에는 그 칸이 없다 ⇒ 경고로 사유를 싣는다.
  if (clause2Excluded && houseCountOk && meetsOneHouseRequirements && !isUnregistered) {
    warnings.push(
      "세대가 주택과 조합원입주권·분양권을 함께 보유한 상태에서 겸용주택을 양도해 「소득세법」 §89②에 따라 " +
        "1세대1주택 비과세(§89①3호)를 적용하지 않았습니다 — 시행령 §156의2·§156의3의 예외를 적용하지 않았습니다(해당 여부는 판정 메뉴에서 확인 필요). 주택분도 과세됩니다.",
    );
  }
  if (houseCountOk && !meetsOneHouseRequirements) {
    // 어느 요건이 걸렸는지 사용자가 판별할 수 있도록 세 축을 모두 싣는다(침묵 과세 방지).
    const r = oneHouseSpecialRules.one_house_exemption;
    const holdingLabel =
      exemptionHoldingStart.getTime() === asset.buildingAcquisitionDate.getTime()
        ? "건물 보유기간"
        : usageChange && exemptionHoldingStart.getTime() === usageChange.date.getTime()
          ? "상가를 주택으로 바꾼 날부터 보유기간" // SR1225-136
          : "세대 통산 보유기간";
    warnings.push(
      `${holdingLabel} ` +
        `${exemptionHolding.years}년 ${exemptionHolding.months}개월 · ` +
        `거주기간 ${mixedUseResidenceYearsLabel(exemptionReqInput.residencePeriodMonths)} · ` +
        // 판정(`meetsOneHouseResidenceRequirement`)과 같은 술어 — 법정동 코드 · 통산 기산일(§154⑧3호 · 증여 세대 통산) 기준.
        //   종전 입력 플래그를 그대로 써서 직접 API에서 판정과 반대 문구가 나왔다(V-3 · 2026-11-11 실측).
        `취득 당시 조정대상지역 ${resolveWasRegulatedAtAcquisition(exemptionReqInput) ? "해당" : "미해당"} — ` +
        `1세대1주택 비과세 요건(보유 ${requiredOneHouseHoldingYears(exemptionReqInput, r.minHoldingYears)}년, 조정대상지역 취득 시 거주 ` +
        `${r.regulatedAreaMinResidenceYears}년, 소득세법 시행령 §154①) 미충족으로 주택분도 과세됩니다.`,
    );
  }

  return exemptBasis;
}
