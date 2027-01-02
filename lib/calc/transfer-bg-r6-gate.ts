/**
 * 양도세 부담부증여 — 수증자 증여세의 §58 R-6 차단(⑧·⑫ 단일 소스, 2026-12-22 사용자 결정 「1번으로 구현해」).
 *
 * 이 화면의 증여세는 증여세 마법사를 거치지 않고 따로 계산된다(엔진 `buildBurdenedGiftGiftTax` → `calcGiftTax`). 차단이 없으면
 * 겹쳐 쌓이지 않는 합산·빠진 더 이른 증여가 ⑭를 조용히 0까지 떨어뜨렸다(법규과-2208 5차 실측: 결정세액 339,829,412 — 증여세
 * 마법사 333,442,059). 증여세 마법사와 같은 판정 함수를 엔진과 같은 행 매핑(`burdenedGiftPriorGifts`)으로 부른다:
 *   - `giftDropoutPriorDeductionIssue` — 직전 회차 공제 역산·감면 농지·재산세과-602 「그 회차 납부세액공제」·더 이른 증여 입력·
 *     「그 회차 증여세 과세가액」
 *   - `giftPriorTimeBarredIssue` — §58① 단서(만료 표시는 화면 칸이 없어 API 직접 호출에서만 생긴다)
 * 인수채무가 증여가액 이상이면 증여세 계산이 없어 ④·⑧이 행을 먼저 뺀다(`transfer-bg-prior-not-used.ts`).
 */
import { burdenedGiftDonor } from "@/lib/tax-engine/burdened-gift-gift-tax";
import { burdenedGiftPriorGifts } from "@/lib/tax-engine/burdened-gift-gift-tax";
import { giftDropoutPriorDeductionIssue } from "@/lib/calc/gift-required-inputs";
import { giftPriorTimeBarredIssue } from "@/lib/calc/gift-required-inputs";
import { r6PriorInputDates } from "@/lib/calc/gift-r6-prior-input-dates";
import type { R6PriorInputDates } from "@/lib/calc/gift-r6-prior-input-dates";
import type { BurdenedGiftInfo } from "@/lib/tax-engine/types/transfer-burdened-gift.types";
import { bgPriorRowContext } from "@/lib/calc/transfer-bg-prior-gifts";
import { bgR6InfoFromAsset } from "@/lib/calc/transfer-bg-prior-gifts";
import { isOtherDonorRow } from "@/lib/calc/transfer-bg-prior-gifts";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

type BgR6Info = Pick<BurdenedGiftInfo, "donorRelation" | "isGenerationSkip" | "priorGiftsWithin10Years">;

/** 증여일(= 양도일) 기준 R-6 차단 문구 — 없으면 undefined */
export function bgR6PriorGiftIssue(transferDate: string | undefined, info: BgR6Info | null | undefined): string | undefined {
  if (!transferDate || !info?.priorGiftsWithin10Years?.length) return undefined;
  const donor = burdenedGiftDonor(info);
  const rows = burdenedGiftPriorGifts(info);
  return giftDropoutPriorDeductionIssue(transferDate, donor, rows) ?? giftPriorTimeBarredIssue(transferDate, donor, rows);
}

/**
 * ⑧(`validateBurdenedGiftAsset`) — 폼 자산 기준 R-6 차단과 이동할 칸. 칸 = 「그 회차 납부세액공제」(합산 회차 첫 행) ›
 * 「그 회차 증여세 과세가액」(탈락 회차 행) › 첫 행 과세표준 순.
 */
export function bgR6PriorGiftFieldIssue(
  transferDate: string | undefined,
  asset: Pick<AssetForm, "bgDonorRelation" | "bgIsGenerationSkip" | "bgPriorGifts">,
): { field: `${string}.${string}`; message: string } | undefined {
  const info = bgR6InfoFromAsset(asset);
  const message = bgR6PriorGiftIssue(transferDate, info);
  if (!message) return undefined;
  // 다른 사람의 증여 행에는 이 칸들이 없다 — 같은 날이어도 그 행으로 보내지 않게 날짜를 비운다(행 번호는 유지)
  const ctx = bgPriorRowContext(asset);
  const rows = (asset.bgPriorGifts ?? []).map((r) => (isOtherDonorRow(r, ctx) ? { ...r, giftDate: "" } : r));
  const dates = bgR6PriorInputDates(transferDate, info);
  // 과세가액 요구·모순 문구면 그 회차 칸으로(같은 날 행 중 빈 칸 먼저)
  const onUnresolved = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.giftDate === dates.unresolvedValueDate);
  const unresolved = onUnresolved.find(({ r }) => (r.roundGiftTaxableValue ?? "").trim() === "") ?? onUnresolved[0];
  if (unresolved) return { field: `bgPriorGifts.${unresolved.i}.roundGiftTaxableValue`, message };
  // 게이트 순서와 같게 — 값이 빈 「그 회차 증여세 과세가액」 칸(가장 최근 회차 임계 요구가 첫 문구) › 「그 회차 납부세액공제」 › 과세가액 첫 칸
  const blankValueIdx = rows.findIndex(
    (r) => dates.taxableValueDates.includes(r.giftDate) && (r.roundGiftTaxableValue ?? "").trim() === "",
  );
  if (blankValueIdx >= 0) return { field: `bgPriorGifts.${blankValueIdx}.roundGiftTaxableValue`, message };
  const creditIdx = rows.findIndex((r) => dates.roundCreditDates.includes(r.giftDate));
  if (creditIdx >= 0) return { field: `bgPriorGifts.${creditIdx}.roundPriorTaxCredit`, message };
  const valueIdx = dates.taxableValueDates[0] ? rows.findIndex((r) => r.giftDate === dates.taxableValueDates[0]) : -1;
  if (valueIdx >= 0) return { field: `bgPriorGifts.${valueIdx}.roundGiftTaxableValue`, message };
  return { field: `bgPriorGifts.${Math.max(0, rows.findIndex((r) => r.giftDate))}.giftTaxBase`, message };
}

/** 화면 칸 노출 — 증여세 마법사와 같은 판정(`r6PriorInputDates`) */
export function bgR6PriorInputDates(transferDate: string | undefined, info: BgR6Info | null | undefined): R6PriorInputDates {
  if (!info) return { roundCreditDates: [], taxableValueDates: [] };
  return r6PriorInputDates(transferDate, burdenedGiftDonor(info), burdenedGiftPriorGifts(info));
}
