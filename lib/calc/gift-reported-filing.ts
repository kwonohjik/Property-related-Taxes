/**
 * 증여세 과소신고 — 신고세액공제(상증법 §69②)의 신고분 입력 (④ 변환 · ⑤ 노출 · ⑧·⑩ 검증 공용).
 *
 * 엔진은 정기신고 + 과소신고일 때만 읽는다(credits/gift-filing-credit.ts). 그 밖의 상태에서는 화면에서 사라진 값이라 보내지 않는다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { isPartlyOmittedPriors } from "@/lib/tax-engine/credits/gift-filing-credit";
import { isUnderReportedOnTime } from "@/lib/tax-engine/credits/gift-filing-credit";
import { reportedFilingLawRef } from "@/lib/tax-engine/credits/inheritance-filing-credit";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { excludedClassesReportedIssue } from "@/lib/tax-engine/gift-aggregation-excluded-stream";
import { detectGiftPenaltyStreamKeys } from "@/lib/tax-engine/gift-penalty-streams";
import type { GiftStreamGateFacts } from "@/lib/tax-engine/gift-penalty-streams";
import { priorRowsForCurrentRound } from "@/lib/tax-engine/gift-prior-round-rules";
import { priorRowsWithDoneeAge } from "@/lib/calc/gift-donee-minor";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 이번 증여와 합산되는(§47②) 앞 증여의 행 번호 — 판정용 행은 값을 채운 사본일 수 있어 번호로 돌려준다 */
function aggregatedRowIndexes(
  gifts: readonly PriorGift[],
  giftDate: string,
  donor: GiftDonorRelation | "" | undefined,
  currentItems: unknown,
): number[] {
  if (!giftDate || !donor) return [];
  const dated = gifts.map((_, i) => i).filter((i) => gifts[i].giftDate);
  if (dated.length === 0) return [];
  // 이번 증여가 §71 감면 농지면 앞 농지 전액 합산 — 엔진과 같은 행
  const rows = priorRowsForCurrentRound(dated.map((i) => gifts[i]), currentItems, giftDate);
  return aggregatePriorGiftsForGift(rows, giftDate, donor).matchedPriorGifts.map((m) => dated[rows.indexOf(m)]);
}

/** 이번 증여와 합산되는(§47②) 앞 증여 — 신고서에 합산했는지 묻는 대상. 폼에 저장된 행 그대로 돌려준다(화면이 그 행을 고친다) */
export function aggregatedPriorGifts(form: Pick<ReportedFilingForm, "priorGifts" | "giftDate" | "donor" | "giftItems" | "doneeResidentNumber" | "isMinorDonee">): PriorGift[] {
  const decided = priorRowsWithDoneeAge({ ...form, isMinorDonee: form.isMinorDonee === true });
  return aggregatedRowIndexes(decided, form.giftDate, form.donor, form.giftItems).map((i) => form.priorGifts[i]);
}

interface ReportedFilingForm {
  filingStatus: "on_time" | "late" | "none";
  isUnderReported: boolean;
  /** 옛 이력·동시증여 추가 건에는 없을 수 있다 */
  reportedTaxBase?: string;
  reportedPriorTaxCredit?: string;
  priorGifts: PriorGift[];
  giftItems?: unknown;
  giftDate: string;
  donor?: GiftDonorRelation | "";
  doneeResidentNumber?: string;
  isMinorDonee?: boolean;
}

/** ④ 신고한 과세표준·신고서에서 뺀 기납부세액 — 빈칸은 보내지 않는다(「미입력」과 「0원」은 다르다 · ⑧·⑩이 미입력을 막는다) */
export function giftReportedFilingInput(form: ReportedFilingForm): { reportedTaxBase?: number; reportedPriorTaxCredit?: number } {
  if (form.filingStatus !== "on_time" || !form.isUnderReported) return {};
  const base = form.reportedTaxBase?.trim() ?? "";
  const credit = form.reportedPriorTaxCredit?.trim() ?? "";
  const partly = isPartlyOmittedPriors(aggregatedPriorGifts(form));
  return {
    ...(base !== "" ? { reportedTaxBase: parseAmount(base) } : {}),
    ...(partly && credit !== "" ? { reportedPriorTaxCredit: parseAmount(credit) } : {}),
  };
}

/** ⑧·⑩ — 과소신고인데 신고분 입력이 없다. 비우면 결정된 세액 전체에 신고세액공제를 주게 된다. 신고세액공제가 없는 특례분만의 신고는 묻지 않는다 */
export function giftReportedFilingIssue(
  f: GiftStreamGateFacts,
): { field: "reportedTaxBase" | "reportedPriorTaxCredit"; message: string } | null {
  if (!isUnderReportedOnTime(f as Parameters<typeof isUnderReportedOnTime>[0])) return null;
  const keys = detectGiftPenaltyStreamKeys(f);
  if (!keys.some((k) => k !== "special")) return null;
  const ordinary = keys.includes("ordinary");
  const classIssue = ordinary ? null : excludedClassesReportedIssue(f.giftItems);
  if (classIssue) return { field: "reportedTaxBase", message: classIssue };
  if (f.creditInput?.reportedTaxBase === undefined) {
    return {
      field: "reportedTaxBase",
      message: `신고한 과세표준을 입력하세요. 과소신고이면 신고세액공제는 신고기한 안에 신고한 과세표준에 대한 산출세액에만 적용합니다. (${reportedFilingLawRef(f.giftDate)})`,
    };
  }
  // 합산배제분은 앞 증여와 합산하지 않는다(§47②)
  const priors = f.priorGiftsWithin10Years ?? [];
  const matched = ordinary ? aggregatedRowIndexes(priors, f.giftDate, f.donor, f.giftItems).map((i) => priors[i]) : [];
  if (isPartlyOmittedPriors(matched) && f.creditInput.reportedPriorTaxCredit === undefined) {
    return {
      field: "reportedPriorTaxCredit",
      message: `신고서에서 뺀 기납부세액을 입력하세요. 앞 증여 가운데 일부만 신고서에 합산하면 그 몫의 세액을 나눌 수 없습니다. (${GIFT.PRIOR_TAX_CREDIT})`,
    };
  }
  return null;
}
