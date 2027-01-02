/**
 * 다주택 중과 가산율 완화(「소득세법」 §104⑧ · 2027~2028년 양도 · 부칙 §14② 2026.5.10.~12.31. 양도) 질문의 범위 — ⑤ 노출과 ④ 전송이 같은 술어를 쓴다.
 *
 * 폼으로는 중과가 확정되지 않는다(각 호 배제 · 위기취득 등은 엔진이 가린다). 그래서 «걸릴 수 있는» 주택에 묻고, 엔진은 가산율이 실제로 걸린
 * 주택에서만 답을 읽는다. 답하지 않으면 모름이다 — 원칙 가산율로 계산하고 완화 시 세액을 병기하므로 ⑧은 막지 않는다.
 */
import { amendment2027FormFacts } from "./amendment-2027-form-facts";
import { householdFactsKindOfForm } from "./household-facts-asset";
import { houseCountInputsVisible } from "./house-count-inputs-scope";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { isPublicRentalLandRetroPeriod } from "@/lib/tax-engine/public-rental-land-reduction";
import { extendedFilingDeadline, getFilingDeadline, isAllBurdenedGift } from "./filing-deadline";
import { localFiledFrom2027Text } from "./local-filed-from-2027-notice";
import { isRetroSurchargeReliefPeriod, isSurchargeReliefPeriod, type SurchargeReliefAnswer } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";

/**
 * 완화 대상인지 물어야 하는 자산 카드의 위치(`form.assets` 순서). 질문은 주택 수 입력 섹션 안에 있다 — 섹션이 그려지지 않는 폼
 * (분양권 첫 자산 · 주택 수 1 이하 · 목록 없음)에서는 묻지 않으므로 남은 답을 보내지도, 그 답으로 막지도 않는다.
 */
export function surchargeReliefAssetIndexes(form: TransferFormData): number[] {
  if (!houseCountInputsVisible(form, householdFactsKindOfForm(form))) return [];
  return amendment2027FormFacts(form).flatMap(({ facts, surchargePossible }, i) =>
    surchargePossible && !facts.isUnregistered && isSurchargeReliefPeriod(facts.transferDate) ? [i] : [],
  );
}

/** 질문 카드가 2026년 양도분(부칙 §14②)인가 — 신고 시기를 함께 묻는다. */
export function asksFiledFrom2027(form: TransferFormData): boolean {
  const transferDate = toOptionalDate(form.transferDate);
  return !!transferDate && isRetroSurchargeReliefPeriod(transferDate) && surchargeReliefAssetIndexes(form).length > 0;
}

/** ④ 자산별 전송 값 — 질문이 뜨지 않는 카드에 남은 답은 싣지 않는다. 신고 시기는 신고 단위라 자산마다 같은 값이다. */
export function surchargeReliefPayload(
  form: TransferFormData,
  index: number,
): { surchargeReliefHouse?: SurchargeReliefAnswer; filedFrom2027?: SurchargeReliefAnswer } {
  const asked = surchargeReliefAssetIndexes(form).includes(index);
  const house = asked ? form.assets[index]?.surchargeReliefHouse : undefined;
  // 축 B 일반건물은 지분이 최상위 body(0번) 안에 실린다 — 0번은 어느 자산의 §97의10이든 신고 시기를 싣는다.
  const filedForLand = asksFiledFrom2027ForLand(form, index) || (index === 0 && form.assets.some((_, i) => asksFiledFrom2027ForLand(form, i)));
  const filed = (asked && asksFiledFrom2027(form)) || filedForLand;
  return {
    ...(house ? { surchargeReliefHouse: house } : {}),
    ...(form.filedFrom2027 && filed ? { filedFrom2027: form.filedFrom2027 } : {}),
  };
}

/** 조특법 §97의10(부칙 §59②) — 2026.8.13.~12.31. 양도 토지에 감면을 골랐으면 같은 신고 시기 답을 쓴다. */
export function asksFiledFrom2027ForLand(form: TransferFormData, index: number): boolean {
  const transferDate = toOptionalDate(form.transferDate);
  return (
    !!transferDate &&
    isPublicRentalLandRetroPeriod(transferDate) &&
    (form.assets[index]?.reductions ?? []).some((r) => r.type === "public_rental_land" && r.prlQualified === "yes")
  );
}

/** 2026년 귀속 양도소득의 확정신고 기간(소득세법 §110①) */
const FINAL_RETURN_2026 = { from: "2027-05-01", until: "2027-05-31" };

/**
 * ⑧ «예»인데 신고일 칸이 **기한후신고**인 경우만 막는다 — 2027년 날짜인데 예정신고기한 안도, 확정신고 기간 안도 아닐 때.
 * - 2026년 신고일은 막지 않는다: 예정신고를 마친 사람이 2027년에 확정신고하는 경우다(Q-5). 신고일을 지우게 하면 다건의 기납부세액 자동 산정
 *   (`multi-prior-filed.ts`)이 0이 되고, 2027년 날짜로 고치게 하면 무신고 가산세가 켜진다(`derivePenaltyFields`).
 * - 무신고 가산세(`filingType`)로도 막지 않는다: 예정신고 없이 확정신고한 사람도 예정신고 무신고 가산세를 계산한다.
 * - 수정신고 · 경정청구는 당초 신고를 기준으로 답한다. 주택 답이 모두 «아님»이면 신고 시기가 세액을 바꾸지 않는다.
 */
export function filedFrom2027Issue(form: TransferFormData): { field: "filedFrom2027"; message: string } | undefined {
  if (form.filedFrom2027 !== "yes" || form.amendmentMode || !form.filingDate || form.filingDate < "2027-01-01" || !asksFiledFrom2027(form)) return undefined;
  if (surchargeReliefAssetIndexes(form).every((i) => form.assets[i].surchargeReliefHouse === "no")) return undefined;
  return lateFilingIssue(form, "완화 가산율");
}

/** ⑧ 같은 모순을 §97의10 토지에서 — 질문이 감면 단계에 있어 그 단계 검증이 부른다. */
export function publicRentalLandFiledIssue(form: TransferFormData, index: number): { field: "filedFrom2027"; message: string } | undefined {
  if (form.filedFrom2027 !== "yes" || form.amendmentMode || !form.filingDate || form.filingDate < "2027-01-01" || !asksFiledFrom2027ForLand(form, index)) return undefined;
  // 종전 규정(10%)을 골랐으면 신고 시기가 세액을 바꾸지 않는다.
  if (form.assets[index].reductions?.some((r) => r.type === "public_rental_land" && r.prlRule === "prior")) return undefined;
  return lateFilingIssue(form, "개정규정 감면율(15%)");
}

/** 신고일이 예정신고기한 안이거나 2026년 귀속 확정신고 기간 안인가(기한이 공휴일이면 다음 날까지) */
function isOnTimeFiling(form: TransferFormData): boolean {
  const preliminary = getFilingDeadline(form.transferDate, isAllBurdenedGift(form.assets));
  return (
    (!!preliminary && form.filingDate <= extendedFilingDeadline(preliminary)) ||
    (form.filingDate >= FINAL_RETURN_2026.from && form.filingDate <= extendedFilingDeadline(FINAL_RETURN_2026.until))
  );
}

/**
 * SR1225-120(사용자 결정 Q-47) — 「아니오」인데 신고일이 2027.1.1. 이후 기한 안이면 결과에 확인 필요를 알린다(세액은 답을 따른다 · ⑧은 막지 않는다).
 * 주택 답이 모두 「아니오」이면 신고 시기가 세액을 바꾸지 않는다. §97의10 토지는 종전 규정(10%)을 고른 경우를 뺀다.
 */
export function filedFrom2027NoAnswerNotice(form: TransferFormData): string | undefined {
  if (form.filedFrom2027 !== "no" || form.amendmentMode || !form.filingDate || form.filingDate < "2027-01-01" || !isOnTimeFiling(form)) return undefined;
  const house = asksFiledFrom2027(form) && !surchargeReliefAssetIndexes(form).every((i) => form.assets[i].surchargeReliefHouse === "no");
  const land = form.assets.some(
    (a, i) => asksFiledFrom2027ForLand(form, i) && !a.reductions?.some((r) => r.type === "public_rental_land" && r.prlRule === "prior"),
  );
  if (!house && !land) return undefined;
  return (
    `신고 시기를 「아니오」로 답했는데 신고일(${form.filingDate})은 2027.1.1. 이후이고 신고 기한 안입니다. ` +
    "2027.1.1. 이후 예정신고 또는 확정신고를 하는 것이면 「예」로 답해야 합니다 — 확인 필요."
  );
}

/**
 * A-6 — 국세 「아니오」인데 지방소득세 예정신고기한이 2027년이면 알린다(세액 불변 · ⑧은 막지 않는다). 주택 답이 모두 「아니오」면 해당 없다.
 * 부담부증여 자산이 있으면 3개월 기한(2026.8.1.부터 해당)을 쓴다.
 */
export function localFiledFrom2027Notice(form: TransferFormData): string | undefined {
  if (form.filedFrom2027 !== "no" || form.amendmentMode || !asksFiledFrom2027(form)) return undefined;
  if (surchargeReliefAssetIndexes(form).every((i) => form.assets[i].surchargeReliefHouse === "no")) return undefined;
  return localFiledFrom2027Text(form.transferDate, form.assets.some((a) => a.transferType === "burdened_gift"));
}

/** 결과 화면 줄 · PDF가 싣는 신고 시기 안내. 국세 답을 「예」로 바꾸라는 안내가 있으면 지방 안내는 따로 싣지 않는다. */
export function filedFrom2027ResultNotice(form: TransferFormData): string | undefined {
  return filedFrom2027NoAnswerNotice(form) ?? localFiledFrom2027Notice(form);
}

export const FILED_FROM_2027_ANSWER_TITLE = "신고 시기 답 — 확인 필요";

/** PDF에 싣는 위 고지 — 건(다건은 건마다 label)별. 줄이 없는 건은 뺀다. */
export type FiledFrom2027PdfNoteLine = { label?: string; text: string };
export function filedFrom2027PdfNotes(items: { form: TransferFormData | null | undefined; label?: string }[]): FiledFrom2027PdfNoteLine[] {
  return items.flatMap(({ form, label }) => {
    const text = form ? filedFrom2027ResultNotice(form) : undefined;
    return text ? [{ label, text }] : [];
  });
}

function lateFilingIssue(form: TransferFormData, what: string): { field: "filedFrom2027"; message: string } | undefined {
  if (isOnTimeFiling(form)) return undefined;
  return {
    field: "filedFrom2027",
    message:
      `신고일(${form.filingDate})은 예정신고기한이 지났고 확정신고 기간(2027.5.1.~5.31.)도 아니어서 기한후신고입니다. 기한후신고에는 ${what}을 적용하지 않습니다 — ` +
      "확정신고를 할 예정이면 그 날짜를 넣거나 신고일을 비우고, 아니면 「아니오」로 답하세요. 수정신고·경정청구를 계산하는 중이면 당초 신고일을 넣거나 비우세요.",
  };
}
