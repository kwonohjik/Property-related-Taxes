/**
 * 양도소득세 Zod 입력 스키마 (단건·다건 공유)
 *
 * propertySchema  — 단건 route에서 inputSchema로 재export
 * multiInputSchema — 다건 route 전용 (properties[] + 공통 필드)
 *
 * 서브스키마는 ./transfer-tax-schema-sub.ts 로 분리 (800줄 정책).
 */

import { refineBundleParcels } from "./transfer-tax-schema-parcel-refines";
import { priorReductionYearIssues } from "@/lib/calc/prior-reduction-year";
import { maxAnnualBasicDeductionUsed } from "@/lib/tax-engine/long-residence-basic-deduction";
import { refineMixedSaleSplitSingleOnly } from "./transfer-tax-schema-mixed-use";
import { refineMixedUsageChangeDate } from "./transfer-tax-schema-mixed-use";
import { z } from "zod";
import { familyBusinessShareMarketValueVanishes } from "@/lib/tax-engine/family-business-share";
import { FB_SHARE_MARKET_VALUE_ZERO_MESSAGE } from "@/lib/tax-engine/family-business-share";
import { refineBgOwnerSplit } from "./transfer-tax-schema-bg-owner-split";
import { refineBgGiftBuildingStd } from "./transfer-tax-schema-bg-gift-std";
import { newConstructionLandOnlyIssue } from "./transfer-tax-schema-household-refines";
import { landOnlyHouseholdIssue } from "./transfer-tax-schema-household-refines";
import { landOnlyBuildingSoldIssue } from "./transfer-tax-schema-household-refines";
import { landOnlyHouseholdMergeIssue } from "./transfer-tax-schema-household-refines";
import { residenceMonthsOverflowIssue } from "./transfer-tax-schema-household-refines";
import { refineResidenceDeclaration } from "./transfer-tax-schema-household-refines";
import { refineAppurtenantCardLandHolding } from "./transfer-tax-schema-household-refines";
import { isAppurtenantLandCard } from "./transfer-tax-schema-household-refines";
import {
  filingPenaltyDetailsSchema,
  delayedPaymentDetailsSchema,
  amendmentSchema,
  addPropertyRefines,
} from "./transfer-tax-schema-sub";
export {
  generalBuildingValuationSchema,
  commercialBuildingValuationSchema,
  commercialAppurtenantLandSchema,
} from "./transfer-tax-building-schemas";
export type { GeneralBuildingValuationSchemaInput } from "./transfer-tax-building-schemas";
import { refineSameHouseSharesWithOtherAsset } from "./transfer-tax-schema-companion-refines";
import { addCompanionAcquisitionCauseRefines } from "./transfer-tax-schema-companion-refines";
import { refineAppurtenantCardsZone } from "./transfer-tax-schema-companion-refines";
import { refineAppurtenantCardsFootprint } from "./transfer-tax-schema-companion-refines";
import { refineLandFirstHouseAppurtenant } from "./transfer-tax-schema-companion-refines";
import { refineMixedUseAppurtenantCard } from "./transfer-tax-schema-companion-refines";
import { refineSelfBuiltHousing, isSeparatedLike } from "./transfer-tax-schema-self-built-housing";
import { refineUnregisteredSelfFarming } from "./transfer-tax-schema-refines";
import { refineCompanionGbUnregisteredAxis } from "./transfer-tax-schema-refines";
import { refineRedevelopment166_3Inputs } from "./transfer-tax-schema-redev-166-3-refines";
import { refineRedevOriginalMemberOrder } from "./transfer-tax-schema-redev-order-refine";
import { refineRedevApprovalBeforeTransfer } from "./transfer-tax-schema-redev-order-refine";
import { refineCompanionRedevCompletion } from "./transfer-tax-schema-redev-order-refine";
import { refineReductionRequiredInputs, refineReductionTrack127_7 } from "./transfer-tax-schema-reduction-refines";
import { refineReductionAssetKindGate } from "./transfer-tax-schema-reduction-refines";
import { refinePropertyRequiredInputs, refineAmendmentInputs } from "./transfer-tax-schema-required-refines";
import { refinePresaleRightValues } from "./transfer-tax-schema-presale-right-refines";
import { refineCompanionPreDeemedAcquisitionSource } from "./transfer-tax-schema-required-refines-2a";
import { refineDeemedSuccessorRightPrimary } from "./transfer-tax-schema-successor-deemed";
import { refineDeemedSuccessorRightCompanion } from "./transfer-tax-schema-successor-deemed";
import { refineSuccessorRightNoSec164Inputs } from "./transfer-tax-schema-successor-deemed";
import { refineSuccessorAptRightNoSec164Inputs } from "./transfer-tax-schema-successor-deemed";
import { refineOriginalMemberDeemedPrimary } from "./transfer-tax-schema-original-member-deemed";
import { refineOriginalMemberDeemedCompanion } from "./transfer-tax-schema-original-member-deemed";
import { refineOriginalMemberSec164Channel } from "./transfer-tax-schema-original-member-deemed";
import { refineHouseFirstDisclosureDate, refineSplitPartCause } from "./transfer-tax-schema-required-refines-2a";
import { refineCommercialFirstDisclosureDate } from "./transfer-tax-schema-commercial-refines";
import { refineCommercialInheritanceFirstDisclosureDate } from "./transfer-tax-schema-commercial-refines";
import { refineApartNtsPrice } from "./transfer-tax-schema-required-refines-2a";
import { refineLandRebuild } from "./transfer-tax-schema-land-rebuild";
import { refineLandSameHousehold } from "./transfer-tax-schema-land-household";
import { refineSplitAcquisitionInputs } from "./transfer-tax-schema-required-refines-2a";
import { refineMultiUnsupported } from "./transfer-tax-schema-multi-refines";
import { refineRelatedPartyPrice } from "./transfer-tax-schema-related-party-price";
import { refineBuyerPaidTax } from "./transfer-tax-schema-buyer-paid-tax";
import { refineGbBurdenedGiftActualPath } from "./transfer-tax-schema-gb-bg-refines";
import { burdenedGiftBundleKind } from "@/lib/calc/burdened-gift-transfer-price-scope";
import { FRACTIONAL_RATIO_SUM_TOLERANCE } from "@/lib/calc/fractional-ratio-sum-tolerance";
import { receiveOnlyShareIssue } from "@/lib/calc/axis-b-receive-only";
import { bodyHousePlusRights } from "./transfer-tax-schema-redev-settlement-window";
import { refineRedevSettlementWindow } from "./transfer-tax-schema-redev-settlement-window";
import { bundleReceiveOnlyIssue } from "@/lib/calc/bundle-receive-only";
import { MIXED_BURDENED_GIFT_BUNDLE_MESSAGE } from "@/lib/calc/burdened-gift-transfer-price-scope";

// ─── ⑫ 상업용건물·일반건물 환산취득가 Zod 스키마 → sibling 파일 분리 ──────
// 정의는 `./transfer-tax-building-schemas.ts` 참조.
// 본 파일은 import만 + barrel re-export (위 import 블록 참조).

// ─── ⑨ 장기임대주택 거주주택 비과세 특례 (소령 §155⑳) → leaf 분리 (800줄 정책) ──
// 하위호환: 기존 import 경로를 그대로 유지하기 위해 전량 re-export한다.
export {
  RentalScenarioEnum,
  RentalCategoryEnum,
  RentalAcqTypeEnum,
  RentalRegionEnum,
  rentalUnitSchema,
  // ⚠️ 자동 정리(eslint no-unused-vars)가 이 줄을 지웠다가 4곳에서 tsc 가 잡았다 —
  //    **재export 는 「미사용」으로 보인다**([[feedback_800line_split_playbook]]).
  //    소비처: transfer-tax-schema-sub.ts · app/api/calc/transfer/_rental-engine-input.ts
  rentalHousingExceptionSchema,
} from "./transfer-tax-schema-rental-exception";
// ─── 단건 기본 필드 객체 (단건·다건 공유) ───────────────────────


// 800줄 분리 — `propertyBaseShape`(429줄 객체)는 `transfer-tax-schema-base-shape.ts` 로 이동.
import { propertyBaseShape } from "./transfer-tax-schema-base-shape";
export { propertyBaseShape };

// ─── 단건 스키마 (기존 inputSchema와 동일) ─────────────────────

// P5 모드 2 (2026-06-12) — 보유 감면주택 주택수 제외 (§89①3호 의제, 7개 조문 ②·§98 령②·§99②)
const specialHouseExclusionItemsSchema = z.array(
  z.object({
    article: z.enum([
      "unsold_98", "unsold_98_2", "unsold_98_3", "unsold_98_5", "unsold_98_6",
      "unsold_98_7", "unsold_98_8", "unsold_99_2", "new_99", "new_99_3",
      "rental_97", "rental_97_2",
    ]),
    /** 판정 메뉴 명부 행 id — 「어느 주택인가」(⑫ — 누락 시 침묵 strip) */
    houseId: z.string().optional(),
    houseAcquisitionDate: z.string().date().optional(),
    houseContractDate: z.string().date().optional(),
    isNationalHousing: z.boolean().optional(),
    /** §97·§97의2 임대개시일 (⑫ — 누락 시 침묵 strip → 엔진은 「미입력」으로 불성립) */
    houseRentalStartDate: z.string().date().optional(),
    /** §99·§99의3 유형 · 종전(원시) §99의3 수도권 밖·국민주택 3-state (⑫ — 누락 시 침묵 strip → 엔진은 「유형 미선택」으로 불성립) — NH-23·NH-24 */
    housingKind: z.enum(["purchase", "self_built", "original_purchase", "original_self_built"]).optional(),
    originalOutsideMetropolitan: z.enum(["yes", "no", "unknown"]).optional(),
    originalNationalHousing: z.enum(["yes", "no", "unknown"]).optional(),
    requirementsConfirmed: z.boolean().default(false),
    /** US-06 — 명부 행이 상속주택(⑫ — 누락 시 침묵 strip → 상속 감면주택이 주택 수에서 빠진다) */
    isInherited: z.boolean().optional(),
    /** US-06 — 상속 당시 분양권 + 상속인 잔금 취득(§98의3·§98의5·§98의7만 읽는다) */
    inheritedPresaleCompletedByHeir: z.enum(["yes", "no", "unknown"]).optional(),
    /** US-06 후속 — 증여(이월과세 대상 증여 포함)로 취득한 감면주택(⑫ — 누락 시 침묵 strip → 주택 수에서 빠진다) */
    acquiredByGift: z.boolean().optional(),
  }),
);
const specialHouseExclusionSchema = specialHouseExclusionItemsSchema.default([]);
/** ⑭ 공용 leaf(`mapSpecialHouseExclusionsToEngine`)의 입력 — 단건·다건(건별·top-level)이 같은 모양이다. */
export type SpecialHouseExclusionInput = z.infer<typeof specialHouseExclusionItemsSchema>[number];

/**
 * 과거 감면 이력에 입력 가능한 조문 — **§133 한도군 전체를 담아야 한다**.
 *
 * 하나라도 빠지면 그 조문 이력을 넣을 경로가 없어 `priorGroupSum`이 과소 계상되고
 * 5년 누적 한도가 늦게 걸린다(= 감면 과다 인정 — 코드리뷰 D8-03·CA-04).
 * 포함관계는 anchor가 강제한다:
 * `__tests__/tax-engine/transfer/prior-reduction-usage-coverage.anchor.test.ts`
 */
export const PRIOR_REDUCTION_USAGE_TYPES = [
      // legacy (마이그레이션 후 deprecated)
      "self_farming", "long_term_rental", "new_housing", "unsold_housing", "public_expropriation",
      // §133 한도군에 있으나 종전 enum에서 빠져 있던 것들 — 이력 입력 경로가 없었다 (D8-03·CA-04)
      "gb_designated_land", "replacement_land_comp", "public_rental_land",
      "self_farming_inherited", "self_farming_incorp", "livestock", "fishing",
      "farmland_substitute_70", "self_cultivated_forest_69_4", "in_kind_contribution_66_68",
      // 장기임대 §97 시리즈 신규
      "rental_97_main", "rental_97_proviso", "rental_97_2", "rental_97_3", "rental_97_4", "rental_97_5",
      // 신축 §99 시리즈 신규
      "new_99", "new_99_3", "new_99_4_rural", "new_99_4_hometown",
      // 미분양 §98 시리즈 + §99의2 신규
      "unsold_98", "unsold_98_2", "unsold_98_3", "unsold_98_4", "unsold_98_5",
      "unsold_98_6", "unsold_98_7", "unsold_98_8", "unsold_98_9", "unsold_99_2",
] as const;

const priorReductionUsageSchema = z.array(
  z.object({
    year: z.number().int().min(1990), // 상한은 양도 연도에서 정한다 — 아래 `refinePriorReductionYears`
    // Phase 1 (2026-05-06): 23개 조문 ID + legacy 5개 (long_term_rental/new_housing/unsold_housing은 마이그레이션 후 deprecated 예정)
    type: z.enum(PRIOR_REDUCTION_USAGE_TYPES),
    amount: z.number().int().nonnegative(),
  }),
).default([]);

const refinePriorReductionYears = (rows: readonly { year: number }[], transferYear: number, ctx: z.RefinementCtx) => {
  for (const { index, message } of priorReductionYearIssues(rows, transferYear))
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["priorReductionUsage", index, "year"], message });
};

export const propertySchema = z
  .object({
    ...propertyBaseShape,
    annualBasicDeductionUsed: z.number().int().nonnegative().default(0),
    priorReductionUsage: priorReductionUsageSchema,
    specialHouseExclusions: specialHouseExclusionSchema,
    filingPenaltyDetails: filingPenaltyDetailsSchema.optional(),
    delayedPaymentDetails: delayedPaymentDetailsSchema.optional(),
    amendment: amendmentSchema.optional(),
  })
  .superRefine((data, ctx) => {
    addPropertyRefines(data, ctx);
    refinePriorReductionYears(data.priorReductionUsage, Number(data.transferDate.slice(0, 4)), ctx);
    refinePropertyRequiredInputs(data, ctx);
    refineRedevSettlementWindow(data, ctx); // SR1225-33 — 청산금 동시신고의 두 양도일 사이 중과 결론(주 자산·컴패니언)
    // 특수관계인 등 고가양도·저가양수 가격 조정(법 §96③·영 §163⑩) — 범위·필수 입력. ⑧·route 치환과 같은 `evaluateRelatedPartyPrice`(단건 전용 — 다건은 거부 규칙)
    refineRelatedPartyPrice(data, ctx);
    refineBuyerPaidTax(data, ctx); // 매수자 부담 양도소득세 합산 — 범위·필수 입력(⑧·route와 같은 술어)
    // 상속·증여 승계 입주권 — §163⑨ 평가액 채널 필수(단건 전용 · 다건 ④는 acquisitionPrice가 평가액이다)
    refineDeemedSuccessorRightPrimary(data, ctx);
    // 승계 입주권 — §163⑨ 단서 ②(§164④~⑦) 운반 키 거부(단서는 토지·건물만)
    refineSuccessorRightNoSec164Inputs(data, data.propertyType === "right_to_move_in", ctx);
    refineSuccessorAptRightNoSec164Inputs(data, data.propertyType === "redevelopment_apt", ctx);
    // 원조합원 종전자산 상속·증여 — §163⑨ 평가액(또는 ②) 필수(「종전 부동산 실거래가」 fallback 차단)
    refineOriginalMemberDeemedPrimary(data, ctx);
    refineOriginalMemberSec164Channel(data, ctx);
    refineAmendmentInputs(data.amendment, ctx);
    // 일반건물 × 부담부증여 — 환산·증축 payload 가 §159를 침묵 무시하는 것을 400 으로 (PR-1 · 안전망)
    refineGbBurdenedGiftActualPath(data, ctx);

    // 수정신고 ↔ 무신고/과소신고 가산세 상호배타 (동시 전송 금지)
    if (data.amendment && (data.filingPenaltyDetails || data.delayedPaymentDetails)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["amendment"],
        message: "수정신고와 무신고/과소신고 가산세는 동시에 적용할 수 없습니다",
      });
    }

    // 소유자 분리 유효성 — 토지 취득일 요구는 `addPropertyRefines`, 주택·건물 외 자산
    // 거부는 `refinePropertyRequiredInputs`(M2 — 단건·다건 공용 `transfer-tax-schema-household-refines.ts`).

    // 일괄양도 유효성 (소득세법 시행령 §166 ⑥)
    // 겸용 계약서 구분가액 합 = 양도가액 — 엔진이 던지면 500이 된다(동기화 점검 L-4). 양도가액이 최상위라 서브객체 refine에서는 못 본다.
    const mu = data.mixedUse;
    if (mu && mu.landTransferPrice !== undefined && mu.buildingTransferPrice !== undefined && mu.landTransferPrice + mu.buildingTransferPrice !== data.transferPrice) {
      ctx.addIssue({
        code: "custom",
        path: ["mixedUse", "landTransferPrice"],
        message: `겸용주택 계약서 구분가액 합(${(mu.landTransferPrice + mu.buildingTransferPrice).toLocaleString("ko-KR")})이 양도가액(${data.transferPrice.toLocaleString("ko-KR")})과 같아야 합니다 (소득세법 §100②)`,
      });
    }
    // E-5 지분 × 가업상속 — 지분율을 곱한 평가액 0원(⑧ V8-3과 같은 엔진 술어 · 주 자산·컴패니언 모두)
    if (data.familyBusinessInheritance && familyBusinessShareMarketValueVanishes(data.familyBusinessInheritance, data.ownershipRatio))
      ctx.addIssue({ code: "custom", path: ["familyBusinessInheritance", "inheritanceMarketValue"], message: FB_SHARE_MARKET_VALUE_ZERO_MESSAGE });
    (data.companionAssets ?? []).forEach((c, i) => {
      if (c.familyBusinessInheritance && familyBusinessShareMarketValueVanishes(c.familyBusinessInheritance, c.ownershipRatio))
        ctx.addIssue({ code: "custom", path: ["companionAssets", i, "familyBusinessInheritance", "inheritanceMarketValue"], message: FB_SHARE_MARKET_VALUE_ZERO_MESSAGE });
    });
    const companions = data.companionAssets ?? [];
    // 겸용 안분 기준·감가상각·건물 귀속 양도비는 단건 겸용 전용(Q-2) — 주 자산 겸용에 컴패니언이 붙으면 막는다.
    if (companions.length > 0) refineMixedSaleSplitSingleOnly(data.mixedUse ?? undefined, ctx, ["mixedUse"]);
    refineMixedUsageChangeDate(data.mixedUse, data.transferDate, ctx, ["mixedUse"], data.isOneHousehold); // SR1225-136
    refineBundleParcels(data, companions, ctx);
    // 축 B(같은 물건 지분 분할)인가 — 명시 플래그(⑬ — 사용자의 선택)가 있으면 그것, 없으면(종전 클라이언트) 본문 모양 추론. 함께 양도 묶음의 전 자산이 지분이면
    // 모양만으로는 축 B와 구분되지 않는다(2026-10-18 — 계획서 `transfer-companion-all-fractional-distinct-assets.plan.md`).
    const primaryIsFractional = data.totalPropertyTransferPrice !== undefined;
    const fullFractionalBundle =
      data.fractionalSplitBundle ??
      (primaryIsFractional && companions.every((c) => c.totalPropertyTransferPrice !== undefined));
    refineSameHouseSharesWithOtherAsset(data, companions, fullFractionalBundle, ctx);
    companions.forEach((c, i) => {
      refineMixedSaleSplitSingleOnly(c.mixedUse ?? undefined, ctx, ["companionAssets", i, "mixedUse"]);
      refineMixedUsageChangeDate(c.mixedUse, data.transferDate, ctx, ["companionAssets", i, "mixedUse"], data.isOneHousehold); // SR1225-136
      refineUnregisteredSelfFarming(c.isUnregistered, c.reductions, ctx, ["companionAssets", i, "reductions"]);
      refineReductionAssetKindGate(c.reductions, c.assetKind, ctx, ["companionAssets", i, "reductions"], {
        isSuccessorRightToMoveIn: c.isSuccessorRightToMoveIn,
        redevelopment: c.redevelopment as { isSuccessorMember?: boolean; originalAssetType?: string; approvalDate?: string } | null | undefined,
      });
      refineReductionTrack127_7(c.reductions, c.acquisitionDate, data.transferDate, ctx, ["companionAssets", i, "reductions"]);
      refineReductionRequiredInputs(c.reductions, c.assetContractDate, ctx, ["companionAssets", i, "reductions"], c.redevelopment, c.acquisitionCause);
      refineCompanionGbUnregisteredAxis(c, ctx, ["companionAssets", i, "isUnregistered"]);
      // 가업상속공제 §97의2④ — 겸용주택·일반건물 컴패니언은 범위 밖(⑧ `allowsFamilyBusinessInheritance`·`sendsFamilyBusinessInheritance`와 같은 범위 · 파트 카드로 펼쳐지면 카드마다 의제 취득가액이 덮인다)
      if (c.familyBusinessInheritance && (c.assetKind === "mixed_use_house" || c.assetKind === "general_building"))
        ctx.addIssue({ code: "custom", path: ["companionAssets", i, "familyBusinessInheritance"], message: "겸용주택·일반건물은 가업상속공제 의제취득가액(소득세법 §97조의2 ④)을 지원하지 않습니다" });
      // PD-1 — 의제 전 상속·증여 취득가액 원천(주 자산과 같은 규칙 · CP-3로 열린 운반 경로)
      refineCompanionPreDeemedAcquisitionSource(c, ctx, ["companionAssets", i]);
      // 상속 승계 입주권 — 상속개시일 평가액 필수(구 계약 fixedAcquisitionPrice는 승계취득가액 축)
      refineDeemedSuccessorRightCompanion(c, ctx, ["companionAssets", i]);
      refineSuccessorRightNoSec164Inputs(c, c.assetKind === "right_to_move_in", ctx, ["companionAssets", i]);
      refineSuccessorAptRightNoSec164Inputs(c, c.assetKind === "redevelopment_apt", ctx, ["companionAssets", i]);
      refineOriginalMemberDeemedCompanion(c, ctx, ["companionAssets", i]);
      // 재개발·재건축 §166③ 환산 입력 — 주 자산과 같은 규칙(종전에는 컴패니언에 없어 분모 비움이 엔진 throw 500)
      refineRedevelopment166_3Inputs(c, ctx, ["companionAssets", i]);
      // 재개발 원조합원 날짜 순서 — 종전 부동산 취득이 인가일 뒤인데 승계조합원 모드 OFF (⑧과 같은 술어 · 주 자산과 같은 leaf)
      refineRedevOriginalMemberOrder(c, ctx, ["companionAssets", i]);
      refineRedevApprovalBeforeTransfer(c, ctx, ["companionAssets", i], data.transferDate);
      // MHS2612-MS-20 (O3X-S06) — 컴패니언 토지 출자·승계 완공APT 준공일 필수(주 자산 refine은 컴패니언에 닿지 않는다)
      refineCompanionRedevCompletion(c, ctx, ["companionAssets", i], data.isOneHousehold === true, data.transferDate);
      // D0 — 토지 파트 취득원인(이월과세 미지원·상속·증여 추계 불가·피상속인 취득일) — 주 자산과 같은 leaf
      // 주택 부수토지 카드의 구간 거주 개월은 아래 전용 refine이 받는다(분리취득 leaf는 주택·건물 모양만 — 값을 넘기면 게이트가 stray로 막는다).
      if (isAppurtenantLandCard(c)) refineAppurtenantCardLandHolding(c, data, ctx, ["companionAssets", i]);
      refineSplitPartCause(isAppurtenantLandCard(c) ? { ...c, landHoldingResidenceMonths: undefined } : c, c.assetKind === "housing" || c.assetKind === "building", c.assetKind === "housing", ctx, ["companionAssets", i], {
        supported: false, // 컴패니언은 파트 이월과세를 받지 않는다(leaf S0) — 키는 받아서 명시 거부한다
        hasCompanions: false,
      });
      // 구주택 멸실·신축 통산 — 컴패니언은 받지 않는다(키는 받아서 명시 거부 — strip하면 통산 없이 계산한다)
      refineLandRebuild(c, c.assetKind === "housing", ctx, ["companionAssets", i], { supported: false });
      refineLandSameHousehold(c, ctx, ["companionAssets", i]);
      // 주택별 개별주택가격 최초공시일 범위(주 자산과 같은 규칙)
      refineHouseFirstDisclosureDate(c.houseFirstDisclosureDate, data.transferDate, ctx, ["companionAssets", i]);
      // 상가·오피스텔 자산별 최초고시일(G-12 (b)) — 주 자산과 같은 함수(범위 · 취득일 < 날짜 · 상속 서브객체 범위)
      refineCommercialFirstDisclosureDate(c.commercialBuildingValuation, c.acquisitionDate ?? data.acquisitionDate, data.transferDate, ctx, ["companionAssets", i]);
      refineCommercialInheritanceFirstDisclosureDate(c.commercialInheritanceValuation, data.transferDate, ctx, ["companionAssets", i]);
      // 공동주택 국세청 고시 가액 유무(영 §163⑨ 단서 2호 — 주 자산과 같은 규칙)
      refineApartNtsPrice(c.inheritedAcquisition, !!c.inheritedHouseValuation, data.transferDate, ctx, ["companionAssets", i]);
      // 소유자 분리·별개 취득 입력 완결(V1~V8) — 종전엔 주 자산에만 걸려 컴패니언은 3종이 비면 엔진이 분리를 조용히 포기하고
      // **비소유 파트까지 과세**했다(⑧ `validateSplitDirectInputs`는 컴패니언도 차단 — ⑧≡⑫). 양도시 파트 기준시가(V7)도 ⑧이 요구하고,
      // 빠지면 엔진이 칸 없는 400을 내던 것을 정확한 칸으로 짚는다.
      refineSplitAcquisitionInputs(
        { ...c, propertyType: c.assetKind, acquisitionDate: c.acquisitionDate ?? "", transferDate: data.transferDate, useEstimatedAcquisition: c.useEstimatedAcquisition ?? false },
        ctx,
        ["companionAssets", i],
      );
      // 신축 · 토지만 본인 — 주 자산(`refineHouseholdRequiredInputs`)과 같은 규칙(⑧은 컴패니언도 막는다 — ⑧≡⑫)
      const ncMsg = newConstructionLandOnlyIssue(c);
      if (ncMsg) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["companionAssets", i, "selfOwns"], message: ncMsg });
      refineBgOwnerSplit({ ...c, propertyType: c.assetKind }, ctx, ["companionAssets", i], { bundled: true });
      refineBgGiftBuildingStd({ ...c, propertyType: c.assetKind }, ctx, ["companionAssets", i]);
      const lohMsg = landOnlyHouseholdIssue({ ...c, propertyType: c.assetKind });
      if (lohMsg) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["companionAssets", i, "buildingOwnerSameHousehold"], message: lohMsg });
      const soldMsg = landOnlyBuildingSoldIssue({ ...c, propertyType: c.assetKind }); // SR1225-140
      if (soldMsg) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["companionAssets", i, "landOnlyBuildingSoldTogether"], message: soldMsg });
      const mergeIssue = landOnlyHouseholdMergeIssue({ ...c, propertyType: c.assetKind, transferDate: data.transferDate });
      if (mergeIssue) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["companionAssets", i, mergeIssue.field], message: mergeIssue.message });
      // 거주 개월 일반 상한 — 주 자산(`refineHouseholdRequiredInputs`)·단건 겸용과 같은 leaf. 겸용 컴패니언은 연수(× 12)로 받는다.
      //   화면은 컴패니언 거주를 받지 않아(거주 위젯은 주 자산만 · 변환이 컴패니언 주택의 거주를 싣지 않음) API 직접 호출만 닿는다 — ⑧ 짝 불필요(계획서 `companion-residence-cap-api.plan.md`).
      const isMixedCompanion = c.assetKind === "mixed_use_house";
      const residenceMsg = residenceMonthsOverflowIssue({ ...c, propertyType: isMixedCompanion ? "mixed-use-house" : c.assetKind, transferDate: data.transferDate }, { isShare: fullFractionalBundle });
      if (residenceMsg) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["companionAssets", i, ...(isMixedCompanion ? ["mixedUse", "residencePeriodYears"] : ["residencePeriodMonths"])],
          message: residenceMsg,
        });
      }
    });
    // NBL2611-V4-HS02 — 부수토지 카드 합계가 정착면적 × 3을 넘는데 소재지 구분이 없으면 거부(⑧ `appurtenantCardsZoneError`와 같은 술어)
    refineAppurtenantCardsFootprint(data, companions, ctx); // SR1225-05 — 정착면적 필수(⑧ `appurtenantCardsFootprintError`)
    refineMixedUseAppurtenantCard(data, companions, ctx); // SR1225-28 — 겸용 + 따로 넣은 부수토지(⑧ `mixedUseAppurtenantCardBundle`)
    refineLandFirstHouseAppurtenant(data, companions, ctx); // SR1225-05 결정 7 — 토지 첫 자산 + 주택 + 부수토지(⑧ `landFirstHouseAppurtenantBundle`)
    refineAppurtenantCardsZone(data, companions, ctx);
    if (companions.length > 0) {
      // 총 양도가액 필수
      if (data.totalSalePrice === undefined || data.totalSalePrice <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["totalSalePrice"],
          message: "일괄양도 시 총 양도가액(totalSalePrice)이 필수입니다",
        });
      }

      // ── 양도가액 모드 단일 결정 검증 (계약서 단위) ──
      // 축 B(같은 물건 지분 분할 — 전 자산이 totalPropertyTransferPrice를 가진다)만 양도가액이 「총양도가 × 지분율」로
      // 자동 계산되므로 검증 면제. 함께양도 묶음에 지분 자산이 섞인 경우는 면제하지 않는다 — 그 자산도 계약서 가액·안분 키를
      // 가져야 하고(④가 100% 입력 × 지분율로 싣는다), 면제하면 route 안분이 500(actual)·양도가액 0(apportioned)이 된다
      // (2026-10-10 실측). route `isFullFractionalBundle`과 같은 판정.
      /**
       * 부담부증여 자산은 양도가액을 §159가 정한다 — 계약서 가액·안분 키를 요구하지 않는다(⑧과 같은 술어 · `burdenedGiftBundleKind` JSDoc).
       * 컴패니언은 `burdenedGiftInfo` 존재로 판정한다(`transfer-tax-schema-companion-refines.ts`와 같은 규율).
       */
      const primaryBg = data.transferType === "burdened_gift";
      const companionBg = companions.map((c) => c.burdenedGiftInfo !== undefined);
      const bgKind = burdenedGiftBundleKind([primaryBg, ...companionBg]);
      // 축 B 가액 합 가드 — 서버 흡수 블록(`bundled-apportionment.ts`)은 마지막 확정 자산에 `총액 − 나머지 합`을 몰아주므로, 그 편차가
      // ⑧의 지분율 합 허용 대역(`FRACTIONAL_RATIO_SUM_TOLERANCE`) 밖이면 합 90%·210% 같은 입력이 음수 양도가액까지 200으로 통과했다(⑧은 클라이언트 전용).
      // 서버 축 B는 지분율이 아니라 자산별 확정 양도가액을 쓰므로 기준도 가액이다. 흡수가 일어나지 않는 조건(확정 가액 하나라도 없음 ·
      // 전 자산 부담부증여 — 양도가액을 §159가 정한다)은 면제. 허용오차의 `+ 컴패니언 수 + 1`은 ⑧ 통과 입력(허용 대역 끝 합 등)의 floor 절사 슬랙이다.
      if (
        fullFractionalBundle &&
        bgKind === "none" &&
        data.totalSalePrice !== undefined &&
        data.totalSalePrice > 0 &&
        data.primaryActualSalePrice !== undefined &&
        companions.every((c) => c.fixedSalePrice !== undefined)
      ) {
        const sumShares = data.primaryActualSalePrice + companions.reduce((s, c) => s + (c.fixedSalePrice ?? 0), 0);
        const tolerance = Math.ceil(data.totalSalePrice * FRACTIONAL_RATIO_SUM_TOLERANCE) + companions.length + 1;
        if (Math.abs(data.totalSalePrice - sumShares) > tolerance) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["totalSalePrice"],
            message: `지분 분할 취득: 자산별 양도가액 합(${sumShares.toLocaleString("ko-KR")})이 총 양도가액(${data.totalSalePrice.toLocaleString("ko-KR")})과 허용오차(${tolerance.toLocaleString("ko-KR")}원)를 넘게 다릅니다 — 지분율 합계가 100%가 되어야 합니다`,
          });
        }
      }

      if (fullFractionalBundle) {
        const receiveOnlyIssue = receiveOnlyShareIssue(
          [data.redevelopment, ...companions.map((c) => c.redevelopment)].map((rd) => ({
            receiveOnly: rd?.receiveOnlyMode === true,
            saleDate: rd?.settlementSaleDate,
          })),
        );
        if (receiveOnlyIssue) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["companionAssets"], message: receiveOnlyIssue });
        }
      }

      if (!fullFractionalBundle && bgKind === "none") {
        const bundleReceiveOnly = bundleReceiveOnlyIssue({
          transferDate: data.transferDate,
          apportioned: data.bundledSaleMode === "apportioned",
          housePlusRights: bodyHousePlusRights(data),
          assets: [
            { redevelopment: data.redevelopment, salePrice: data.primaryActualSalePrice, isRegulatedArea: data.isRegulatedArea },
            ...companions.map((c) => ({ redevelopment: c.redevelopment, salePrice: c.fixedSalePrice, isRegulatedArea: c.isRegulatedArea ?? data.isRegulatedArea })),
          ].map(({ redevelopment: rd, salePrice, isRegulatedArea }) => ({
            receiveOnly: rd?.receiveOnlyMode === true,
            saleDate: rd?.settlementSaleDate,
            salePrice,
            settlementAmount: rd?.settlementAmount,
            landContributed: rd?.originalAssetType === "land",
            isRegulatedArea,
          })),
        });
        if (bundleReceiveOnly) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["companionAssets"], message: bundleReceiveOnly });
        }
      }

      if (!fullFractionalBundle && bgKind === "mixed") {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["companionAssets"], message: MIXED_BURDENED_GIFT_BUNDLE_MESSAGE });
      }

      if (data.bundledSaleMode === "actual") {
        // 주 자산 actual 가액 필수 (단, 축 B면 자동 계산되므로 면제)
        if (!fullFractionalBundle && !primaryBg && (!data.primaryActualSalePrice || data.primaryActualSalePrice <= 0)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["primaryActualSalePrice"],
            message: "actual 모드: 주 자산의 계약서상 양도가액 필수",
          });
        }
        // 컴패니언도 축 B면 면제
        for (let i = 0; i < companions.length; i++) {
          const c = companions[i];
          if (!fullFractionalBundle && !companionBg[i] && (!c.fixedSalePrice || c.fixedSalePrice! <= 0)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["companionAssets", i, "fixedSalePrice"],
              message: "actual 모드: 모든 자산의 계약서상 양도가액 필수",
            });
          }
        }
        // 합계 = totalSalePrice 검증 — 축 B는 ratio 합산 검증(⑧)으로 대체되므로 생략. 혼합 묶음의 지분 자산은 지분 반영 가액으로 더한다.
        if (!fullFractionalBundle && bgKind !== "all" && data.totalSalePrice && data.primaryActualSalePrice) {
          const sumFixed =
            data.primaryActualSalePrice +
            companions.reduce((s, c) => s + (c.fixedSalePrice ?? 0), 0);
          if (sumFixed !== data.totalSalePrice) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["primaryActualSalePrice"],
              message: `구분 기재된 양도가액 합(${sumFixed.toLocaleString("ko-KR")})이 총 양도가액(${data.totalSalePrice.toLocaleString("ko-KR")})과 일치하지 않습니다`,
            });
          }
        }
      } else {
        // apportioned: 주 자산 양도시점 기준시가 필수 (안분 키)
        // 단, 축 B이면 ratio×total로 자동 결정 → 면제
        if (
          !fullFractionalBundle &&
          !primaryBg &&
          (data.standardPriceAtTransferForApportion === undefined ||
            data.standardPriceAtTransferForApportion <= 0)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["standardPriceAtTransferForApportion"],
            message: "apportioned 모드: 주 자산의 양도시점 기준시가 필수",
          });
        }
        // 컴패니언도 축 B면 안분 키 면제
        for (let i = 0; i < companions.length; i++) {
          const c = companions[i];
          /**
           * §166⑥ 안분 키 — **실제로 안분에 쓰이는 값**을 그대로 본다
           * (`bundled-split-helpers.ts` `prepareBundledApportionment`의 키 선택식과 동일).
           *
           * 🔑 전용 키(`standardPriceAtTransferForApportion`)를 우선한다. 이월과세 general
           *    환산 컴패니언에서 `standardPriceAtTransfer`는 ④가 **증여자** 기준시가로
           *    덮어쓰는 칸이라 사용자 입력 여부를 대변하지 못한다(D-5·V-10).
           *    구필드 fallback은 전용 키를 모르는 직접 호출자 하위호환이다.
           */
          const apportionKey =
            c.standardPriceAtTransferForApportion ?? c.standardPriceAtTransfer;
          if (!fullFractionalBundle && !companionBg[i] && (!apportionKey || apportionKey <= 0)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["companionAssets", i, "standardPriceAtTransferForApportion"],
              message: "apportioned 모드: 양도시 기준시가 필수",
            });
          }
        }
      }

      // ── 컴패니언별 acquisitionCause 검증 — 별도 파일로 분리 (800줄 정책, F16) ──
      addCompanionAcquisitionCauseRefines(companions, data.transferDate, ctx, fullFractionalBundle);
      // ── 일체 주택 본인 신축 × 건물분 가산세 입력(Q-12) — 닿을 수 없는 컴패니언 조합은 400 (단건·다건은 `addPropertyRefines`) ──
      companions.forEach((c, i) =>
        refineSelfBuiltHousing(
          c.selfBuiltHousing !== undefined,
          {
            isHousing: c.assetKind === "housing",
            isBuilding: c.assetKind === "building" && c.burdenedGiftInfo === undefined,
            isSelfBuilt: c.isSelfBuilt,
            acquisitionCause: c.acquisitionCause,
            mixedUse: c.mixedUse !== undefined || c.assetKind === "mixed_use_house",
            buildingType: c.buildingType,
            separated: isSeparatedLike(c),
            preHousingDisclosure: false,
          },
          ctx,
          ["companionAssets", i, "selfBuiltHousing"],
        ),
      );

      // assetId 중복 금지
      const ids = companions.map((a) => a.assetId);
      const seen = new Set<string>();
      for (let i = 0; i < ids.length; i++) {
        if (ids[i] === "primary") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["companionAssets", i, "assetId"],
            message: `"primary"는 주 자산 예약 식별자입니다`,
          });
        }
        if (seen.has(ids[i])) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["companionAssets", i, "assetId"],
            message: `assetId "${ids[i]}"가 중복됩니다`,
          });
        }
        seen.add(ids[i]);
      }
      /**
       * ⑩ 겸용주택 컴패니언 — `mixedUse` 서브객체 **필수**.
       *
       * 🔴 없으면 ⑭의 겸용 분기(`bundled-split-helpers.ts`)가 **안 타고**, 그 자산이 주택·상가
       *    분리 없이 평범한 주택으로 계산된다 — 침묵 오산이다. 「전용 서브객체가 있어야만
       *    전용 경로가 성립한다」는 규약을 여기서 강제한다(일반건물·§166이 같은 규약).
       */
      for (let i = 0; i < companions.length; i++) {
        if (companions[i].assetKind === "mixed_use_house" && !companions[i].mixedUse) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["companionAssets", i, "mixedUse"],
            message: "겸용주택은 주택·상가 면적과 기준시가 정보가 필요합니다",
          });
        }
      }
      // inheritanceValuation 사용 시 landAreaM2 일관성
      for (let i = 0; i < companions.length; i++) {
        const v = companions[i].inheritanceValuation;
        if (v?.assetKind === "land" && (!v.landAreaM2 || v.landAreaM2 <= 0)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["companionAssets", i, "inheritanceValuation", "landAreaM2"],
            message: "토지 상속평가액 산정 시 면적(㎡)이 필수입니다",
          });
        }
      }
    }
  });

// ─── 다건 개별 자산 스키마 (propertyId·propertyLabel 추가) ──────

export const propertyItemSchema = z
  .object({
    propertyId: z.string().min(1),
    propertyLabel: z.string().min(1),
    ...propertyBaseShape,
    // 자산별 가산세 — 단건 엔진이 자산별 결정세액 기준으로 계산.
    filingPenaltyDetails: filingPenaltyDetailsSchema.optional(),
    delayedPaymentDetails: delayedPaymentDetailsSchema.optional(),
    /**
     * ⑫ 보유 감면주택 주택수 제외 — **건별**(명부가 건마다 따로라 `houseId`도 그 건의 명부를 가리킨다).
     * 건별 선언이 비어 있으면 ⑭가 top-level(종전 계약)로 후퇴한다. 여기에 없으면 ⑬이 실어도
     * 조용히 strip된다(Q4 — 단건 102,086,600 / 다건 1,327,903,500).
     */
    specialHouseExclusions: specialHouseExclusionItemsSchema.optional(),
  })
  .superRefine((data, ctx) => {
    addPropertyRefines(data, ctx);
    refinePropertyRequiredInputs(data, ctx);
    refinePresaleRightValues(data, ctx); // SR1225-43 — 가액기준 지역 권리의 가액(계산기 단건 route와 같은 refine)
    refineResidenceDeclaration(data, ctx); // PR-12 — 2028+ 주택의 거주기간 확인(단건 route와 같은 refine)
    // F-5 · F-12 — 다건 ⑭가 옮기지 않는 서브객체 모드는 200 + 다른 세액 대신 400으로 거부한다.
    refineMultiUnsupported(data, ctx);
  });

// ─── 다건 입력 스키마 ────────────────────────────────────────────

export const multiInputSchema = z
  .object({
    taxYear: z.number().int().min(2000).max(2100),
    properties: z.array(propertyItemSchema).min(1).max(20),
    annualBasicDeductionUsed: z.number().int().nonnegative().default(0),
    priorReductionUsage: priorReductionUsageSchema,
    specialHouseExclusions: specialHouseExclusionSchema,
    /**
     * ⑫ 🔴 **크로스 §102② 외부 행** (부동산 ↔ 기타자산 합산 화면 전용).
     * 여기에 없으면 body에 실어도 **조용히 strip**되어 통산이 세액에 반영되지 않는다.
     * `income`은 음수(양도차손) 허용 — 그것이 이 배열의 존재 이유다.
     */
    crossLossOffsetExternal: z
      .array(
        z.object({
          id: z.string().min(1),
          income: z.number(),
          rateKey: z.string().min(1),
          exempt: z.boolean(),
        }),
      )
      .optional(),
    basicDeductionAllocation: z
      // ⛔ `"MAX_BENEFIT"`은 폐지됐다 — §103② 법정 순서가 아니었다(2026-09-16).
      //    구 세션·구 이력이 그 값을 보내면 **legacy로 받아 기본값으로 접는다**
      //    (엄격히 거절하면 예전 신고서를 다시 못 연다). `PARTS_HIGHEST_RATE`는
      //    일반건물 내부 경로 전용이라 **외부 입력으로 받지 않는다**.
      .enum(["MAX_BENEFIT", "FIRST", "EARLIEST_TRANSFER"])
      .default("EARLIEST_TRANSFER")
      .transform((v) => (v === "MAX_BENEFIT" ? ("EARLIEST_TRANSFER" as const) : v)),
    // 확정신고 기납부세액 정산 (§111③) — filing-level. 음수 차단.
    priorPaidTax: z.number().int().nonnegative().default(0),
    priorPaidLocalTax: z.number().int().nonnegative().default(0),
    // 가산세는 자산별로 입력 (propertyItemSchema.filingPenaltyDetails / delayedPaymentDetails).
    // [B4] 신고서 단위 수정신고·경정청구 (국세기본법 §45·§45의2) — 단건 amendmentSchema 재사용.
    amendment: amendmentSchema.optional(),
  })
  .superRefine((data, ctx) => {
    // taxYear 일관성 — 모든 양도일이 taxYear 내에 있어야 함
    for (let i = 0; i < data.properties.length; i++) {
      const year = new Date(data.properties[i].transferDate).getUTCFullYear();
      if (year !== data.taxYear) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["properties", i, "transferDate"],
          message: `양도일(${data.properties[i].transferDate})이 과세연도(${data.taxYear})와 다릅니다`,
        });
      }
    }
    // propertyId 중복 금지
    const ids = data.properties.map((p) => p.propertyId);
    const seen = new Set<string>();
    for (let i = 0; i < ids.length; i++) {
      if (seen.has(ids[i])) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["properties", i, "propertyId"],
          message: `propertyId "${ids[i]}"가 중복됩니다`,
        });
      }
      seen.add(ids[i]);
    }
    /**
     * 🔴 G-28: 수정신고 ↔ 무신고·과소신고 가산세 **상호배타** (동시 전송 금지).
     *
     * 단건 스키마는 :536 에서 이미 막는다. 다건에는 클라이언트·Zod 양쪽 다 없어,
     * 같은 과소신고 1건에 대해 `amendmentDetail`의 신고불성실가산세와 자산별
     * §47의2~§47의4 가산세가 **동시에** 산출됐다(`transfer-tax-aggregate.ts`의
     * `computeAmendment`와 `perAssetFilingDelayedPenalty`가 배타 검사 없이 나란히 돈다).
     *
     * 단건 화면에서 같은 조합은 400 으로 거부되는데 다건만 통과했다.
     */
    if (
      data.amendment &&
      data.properties.some((p) => p.filingPenaltyDetails || p.delayedPaymentDetails)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["amendment"],
        message: "수정신고와 무신고/과소신고 가산세는 동시에 적용할 수 없습니다",
      });
    }
    refinePriorReductionYears(data.priorReductionUsage, data.taxYear, ctx);
    // annualBasicDeductionUsed 한도 검증
    const usedCap = maxAnnualBasicDeductionUsed(data.taxYear);
    if (data.annualBasicDeductionUsed > usedCap) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["annualBasicDeductionUsed"],
        message: `연간 기본공제 한도(${usedCap.toLocaleString("ko-KR")})를 초과할 수 없습니다`,
      });
    }
  });

export type PropertySchemaInput = z.infer<typeof propertySchema>;
export type PropertyItemSchemaInput = z.infer<typeof propertyItemSchema>;
export type MultiInputSchemaInput = z.infer<typeof multiInputSchema>;
