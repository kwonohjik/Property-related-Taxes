/**
 * 증여세 입력 Zod superRefine 본문 (⑩) — `property-valuation-input.ts` 800줄 정책으로 분리(2026-11-28).
 *
 * `giftTaxInputSchema = giftTaxInputObjectSchema.superRefine(refineGiftTaxInput)`.
 * `giftSubFormSchema`가 같은 스키마라 동시증여 추가 건에도 그대로 적용된다.
 * 각 검사는 ⑧ `components/calc/gift-tax-form-validate.ts`와 같은 술어·문구다.
 */
import { z } from "zod";
import { refineGiftRequiredInputs } from "./inheritance-gift-required-refines";
import type { giftTaxInputObjectSchema } from "./property-valuation-input";
// 특례 귀속 가능 재산 종류 — 엔진 단일 진실 (UI ⑤·validateStep ⑧과 동일 헬퍼)
import { ineligibleSpecialItemsMessage } from "@/lib/tax-engine/gift-special-stream";
import { giftDisasterLossIssue } from "@/lib/calc/gift-required-inputs";
import { giftAppraisalFeeDateIssue } from "@/lib/calc/gift-required-inputs";
import { unrealGiftDateMessage } from "@/lib/calc/gift-required-inputs";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import { findFamilyBusinessItemsMissingTotalAssets } from "@/lib/tax-engine/gift-family-business-asset-equivalent";
import { FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE } from "@/lib/tax-engine/gift-family-business-asset-equivalent";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
// 대납(代納) gross-up 차단 판정 — donorGroup=B 시 세대생략 할증 ↔ 대납 fold-back 미지원
import { getDonorGroup } from "@/lib/tax-engine/gift-prior-aggregation";
// 가산세·분납 서식(신고)별 산정 — 병존 시 서식별로 나눌 수 없는 입력 차단 (⑧ gift-penalty-stream-gate.ts와 같은 술어)
import { giftPenaltyStreamInputIssue } from "@/lib/tax-engine/gift-penalty-streams";
import type { GiftStreamGateFacts } from "@/lib/tax-engine/gift-penalty-streams";
import { giftReportedFilingIssue } from "@/lib/calc/gift-reported-filing";
import { isRealIsoDate } from "@/lib/tax-engine/utc-date";
import type { SpecialExclusionPrior } from "@/lib/tax-engine/gift-special-exclusion-gate";

type GiftTaxInputData = z.infer<typeof giftTaxInputObjectSchema>;

/**
 * @param exclusionPriors §30의5⑭·§30의6⑦ 중복 적용 배제 판정용 사전증여. 단건 스키마는 생략(그 건 목록) — 동시증여 요청 스키마는
 *   모든 건의 특례 행 합집합을 넘긴다(엔진 gift-simultaneous.ts·⑧과 같은 값).
 */
export function refineGiftTaxInput(
  data: GiftTaxInputData,
  ctx: z.RefinementCtx,
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior> = data.priorGiftsWithin10Years,
): void {
  // 증여일이 달력에 없거나 형식이 아니면 여기서 끝낸다 — 아래 검사는 모두 증여일로 시기를 정하고, 읽지 못하는 날짜에는 예외를 던진다.
  // ⑧ validateStep과 같은 술어·문구(형식 오류는 스키마 regex가 이미 알렸다).
  const unrealGiftDate = unrealGiftDateMessage(data.giftDate);
  if (unrealGiftDate) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["giftDate"], message: unrealGiftDate });
  if (!isRealIsoDate(data.giftDate)) return;

  // 사전증여(§47② 합산)·외국납부세액 필수 입력 — ⑧ `gift-tax-form-validate.ts`와 같은 술어(2026-09-30).
  // 비우면 증여자 없는 회차는 합산에서 빠지고 동일 그룹 회차는 §58 한도가 0이 됐다(동일인 회차는 존재만 요구).
  refineGiftRequiredInputs(data, ctx, exclusionPriors);

  // 감정평가수수료 옛 한도의 신청일·감정일 — ⑧과 같은 술어·문구(동시증여 추가 건에도 적용)
  const feeDateIssue = giftAppraisalFeeDateIssue(data.giftDate, data.appraisalFee);
  if (feeDateIssue) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["appraisalFee", feeDateIssue.field], message: feeDateIssue.message });
  }

  // §54 재해손실공제(재산별) — ⑧ `gift-tax-form-validate.ts`와 같은 술어(`giftDisasterLossIssue`). 재산 평가액 상한은 엔진과 같은
  //   평가(`evaluateAllEstateItems`)로 건다 — 손실 입력이 있는 요청에서만 평가하고, 평가가 던지면(엔진도 던질 입력) 상한 검사만 건너뛴다.
  //   경로의 인덱스는 ④가 일반 재산·주식을 한 배열(giftItems)로 합쳐 보내므로 화면 칸과 1:1이 아니다 — 메시지에 재산 이름을 싣는다.
  if (data.giftItems.some((item) => item.giftDisasterLoss !== undefined)) {
    let valuated: number[] | undefined;
    try {
      valuated = evaluateAllEstateItems(data.giftItems as EstateItem[], data.giftDate).map((v) => v.valuatedAmount);
    } catch {
      valuated = undefined;
    }
    data.giftItems.forEach((item, i) => {
      const issue = giftDisasterLossIssue(item, data.giftDate, valuated?.[i]);
      if (issue) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["giftItems", i, "giftDisasterLoss", issue.field], message: issue.message });
    });
  }

  // 일반분 + 합산배제·명의신탁·특례분 병존 — 가산세·분납은 서식(신고)별. 서식별로 나눌 수 없는 입력은 안분하지 않고 거부한다.
  //   ⑧ `gift-tax-form-validate.ts`(giftPenaltyStreamFormIssue)·엔진과 같은 술어 — UI 통과 ↔ API 거부 모순 금지.
  const streamFacts: GiftStreamGateFacts = {
    giftDate: data.giftDate,
    giftItems: data.giftItems,
    specialTreatment: data.creditInput?.specialTreatment,
    // 특례 단건이 일반 스트림으로 새는지(사업무관자산 비율분·한도 초과) — 엔진과 같은 평가·한도 계산에 필요
    // 특례 한도 판정은 prior의 specialTreatmentType·giftAmount만 읽는다 — Zod 출력의 optional(isHeir 등)은 영향 없음
    priorGiftsWithin10Years: data.priorGiftsWithin10Years as GiftStreamGateFacts["priorGiftsWithin10Years"],
    creditInput: data.creditInput,
    // 특례 증여자 요건(§30의5①·§30의6①) — 엔진과 같은 사실로 특례 적격(스트림 존재)을 정한다
    donor: data.donor,
    isSubstituteGift: data.isSubstituteGift,
    specialExclusionPriors: exclusionPriors,
    filingPenalty: data.filingPenalty,
    applyInstallmentSplit: data.applyInstallmentSplit,
    requestedSplitAmount: data.requestedSplitAmount,
  };
  const streamIssue = giftPenaltyStreamInputIssue(streamFacts);
  if (streamIssue) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["filingPenalty"], message: streamIssue });
  }
  // §69② 과소신고의 신고분 입력 — ⑧ giftPenaltyStreamFormIssue와 같은 술어
  const reportedIssue = streamIssue ? null : giftReportedFilingIssue(streamFacts);
  if (reportedIssue) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["creditInput", reportedIssue.field], message: reportedIssue.message });
  }

  // T-12 (동기화 지점 ⑩): 조특법 특례 2-스트림 — 혼합 자산 귀속 미설정 차단
  // §30의5⑪: 창업자금 외 자산은 특례 스트림 과세가액에 §47② 합산 금지.
  // 혼합 증여(N≥2 자산)에서 특례 선택 시 isSpecialTreatmentAsset 명시 필수.
  const specialTreatment = data.creditInput?.specialTreatment;
  if (specialTreatment && data.giftItems.length >= 2) {
    const unassigned = data.giftItems.filter(
      (item) => item.isSpecialTreatmentAsset === undefined,
    );
    if (unassigned.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["giftItems"],
        message:
          `조특법 특례(${specialTreatment === "startup" ? "창업자금 §30의5" : "가업승계 §30의6"}) 선택 시 ` +
          `혼합 자산 ${data.giftItems.length}개 중 미귀속 자산 ${unassigned.length}개에 ` +
          `특례 귀속(isSpecialTreatmentAsset)을 명시해야 합니다 (§30의5⑪).`,
      });
    }
  }

  // 특례 귀속 자산 재산 종류 제약 (동기화 지점 ⑩ — R3 잔여 해소):
  //   startup — 소득세법 §94① 재산(부동산·주식) 제외 (조특령 §27의5①) · 특정법인 이익 제외 (조특령 §27의5②)
  //   family_business — 주식·출자지분만 (§30의6①)
  // 명시 태깅(true) + 단일 자산 자동 귀속(엔진 partition이 1개면 자동 특례) 모두 검사.
  // (주식 부담부증여 채무 입력이 생긴 뒤로 「특례 자산 + assumedDebtForGift」 조합은 가능하다 — 엔진이
  //  특례 자산 채무를 특례 과세가액에서 차감한다. 이 검사는 재산 종류만 막는다.)
  if (specialTreatment) {
    const ineligible = ineligibleSpecialItemsMessage(data.giftItems as EstateItem[], specialTreatment);
    if (ineligible) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["giftItems"], message: ineligible });
  }

  // U-17 (⑩): 가업자산상당액(조특령 §27의6⑩) — 특례 주식의 법인 총자산 미입력 차단(자동 fallback 금지).
  //   ⑧ validateStep과 같은 엔진 술어·문구. giftSubFormSchema = giftTaxInputSchema라 동시증여 추가 건에도 적용된다.
  //   (Zod 출력은 날짜 필드가 string | Date라 EstateItem과 다르다 — 술어는 귀속·합산배제·총자산 필드만 읽는다)
  const fbDonor = { donor: data.donor, isSubstituteGift: data.isSubstituteGift };
  if (
    findFamilyBusinessItemsMissingTotalAssets(data.giftItems as EstateItem[], data.creditInput, data.giftDate, fbDonor, exclusionPriors)
      .length > 0
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["giftItems"],
      message: FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE,
    });
  }

  // ──────────────────────────────────────────────────────────────
  // 대납(代納) gross-up 차단 조합 ⑫ (Zod superRefine)
  // ⑧ validateStep과 동일 메시지로 동기화
  // ──────────────────────────────────────────────────────────────
  if (data.donorPaysGiftTax === true) {
    // ⓐ 동시증여 + 대납 — 상증령 §46①2호 안분 ↔ 대납 fold-back 미지원
    if (data.deductionInput?.simultaneousGifts && data.deductionInput.simultaneousGifts.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["donorPaysGiftTax"],
        message: "동시증여와 대납(代納)은 현재 함께 계산할 수 없습니다.",
      });
    }
    // ⓑ 2-스트림 특례 + 대납 — aggregatedOrdinaryValue 주입 미지원
    if (data.creditInput?.specialTreatment) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["donorPaysGiftTax"],
        message: "가업·창업 특례(2-스트림)와 대납(代納)은 현재 함께 계산할 수 없습니다.",
      });
    }
    // ⓒ 세대생략(donorGroup=B) + 대납 — §57 grossGiftValue 조정 미구현
    if (getDonorGroup(data.donor) === "B") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["donorPaysGiftTax"],
        message: "세대생략 할증 대상 증여와 대납(代納)은 현재 함께 계산할 수 없습니다.",
      });
    }
  }
}

/** 건 배열 안의 한 건을 부모 superRefine에서 검사할 때 — 이슈 경로 앞에 그 건의 위치를 붙인다(건 스키마 superRefine과 같은 경로) */
export function prefixedRefinementCtx(ctx: z.RefinementCtx, prefix: (string | number)[]): z.RefinementCtx {
  return {
    ...ctx,
    addIssue: (issue) =>
      ctx.addIssue(
        typeof issue === "string"
          ? { code: "custom", message: issue, path: prefix }
          : { ...issue, path: [...prefix, ...(issue.path ?? [])] },
      ),
  };
}
