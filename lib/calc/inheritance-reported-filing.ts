/**
 * 상속세 과소신고 — 신고세액공제(상증법 §69)의 신고분 입력 (④ 변환 · ⑧·⑫ 검증 공용).
 *
 * 엔진은 정기신고 + 과소신고일 때만 읽는다(credits/inheritance-filing-credit.ts). 그 밖의 상태에서는 화면에서 사라진 값이라 보내지 않는다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { reportedFilingLawRef } from "@/lib/tax-engine/credits/inheritance-filing-credit";
import type { InheritanceGiftFilingStatus } from "@/lib/tax-engine/inheritance-gift-penalty";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

/** ④ 신고한 과세표준 — 빈칸은 보내지 않는다(「미입력」과 「0원 신고」는 다르다 · ⑧·⑫가 미입력을 막는다) */
export function reportedTaxBaseInput(
  status: InheritanceGiftFilingStatus,
  form: { isUnderReported: boolean; reportedTaxBase: string },
): { reportedTaxBase?: number } {
  if (status !== "on_time" || !form.isUnderReported || form.reportedTaxBase.trim() === "") return {};
  return { reportedTaxBase: parseAmount(form.reportedTaxBase) };
}

/** ④ 신고 때 빠뜨린 사전증여 표시(`filedGiftTaxBase`)를 과소신고가 아니면 뗀다 */
export function priorGiftsForFiling(
  status: InheritanceGiftFilingStatus,
  isUnderReported: boolean,
  gifts: PriorGift[],
): PriorGift[] {
  if (status === "on_time" && isUnderReported) return gifts;
  return gifts.map((g) => (g.filedGiftTaxBase === undefined ? g : { ...g, filedGiftTaxBase: undefined }));
}

/** ⑧·⑫ — 과소신고인데 신고한 과세표준이 없다. 비우면 결정된 세액 전체에 신고세액공제를 주게 된다 */
export function reportedTaxBaseIssue(
  input: Pick<InheritanceTaxInput, "filingPenalty" | "deathDate"> & { creditInput?: { reportedTaxBase?: number } },
): string | null {
  const fp = input.filingPenalty;
  if (fp?.filingStatus !== "on_time" || !fp.isUnderReported || input.creditInput?.reportedTaxBase !== undefined) return null;
  return `신고한 과세표준을 입력하세요. 과소신고이면 신고세액공제는 신고기한 안에 신고한 과세표준에 대한 산출세액에만 적용합니다. (${reportedFilingLawRef(input.deathDate)})`;
}
