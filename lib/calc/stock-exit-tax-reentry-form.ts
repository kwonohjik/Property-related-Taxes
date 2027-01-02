/**
 * 주식 양도세 폼 — 국외전출세를 납부한 주식의 취득가액(소득세법 §118의17⑤)의 폼 측 단일 소스.
 *
 * ⑤ 카드 노출·비활성 사유 · ④ 전송 · ⑥ 사이드바 · ⑧ 검증이 모두 이 파일을 거친다 — 카드가 숨거나 비활성인 동안 남은 값은 보내지도 검사하지도 않는다.
 * 범위·값·요건 판정 자체는 엔진 leaf(`stock-exit-tax-reentry.ts`)를 그대로 쓴다(재정의 금지).
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form-types";
import {
  EXIT_TAX_REENTRY_START,
  exitTaxReentryIssue,
  exitTaxReentryScopeMessage,
  isExitTaxReentryStudyAsked,
  judgeExitTaxReentry,
  type ExitTaxReentryDetail,
} from "@/lib/tax-engine/stock-transfer/stock-exit-tax-reentry";
import { isFacilityRight } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { effectiveSingleAcquisitionCause, toEngineAcquisitionCause } from "./stock-acquisition-cause";
import { isStockFbDomesticMarket, isStockFbOn } from "./stock-family-business";
import { isLotsModeForm } from "./stock-transfer-section94-4-form";
import { parseIntOrUndef } from "./stock-transfer-tax-api-parse";

type Form = StockTransferFormData;

/** 폼 칸 이름 — 엔진 판정의 path를 ⑧ 오류 위치로 잇는다 */
const FIELD_OF = {
  departureDate: "exitTaxReentryDepartureDate",
  reentryDate: "exitTaxReentryEntryDate",
  departurePricePerShare: "exitTaxReentryPricePerShare",
  studyAbroad: "exitTaxReentryStudyAbroad",
} as const;

/** ⑤ 카드를 띄우는가 — 국내·기타자산 주식 ∧ 2027.1.1. 이후 양도(재입국이 그날 이후여야 하므로 그 전 양도는 해당할 수 없다) */
export function isExitTaxReentryCardVisible(form: Form): boolean {
  if (!isStockFbDomesticMarket(form.marketType) || isFacilityRight(form)) return false;
  const transferDate = toOptionalDate(form.transferDate || undefined);
  return transferDate !== undefined && transferDate.getTime() >= EXIT_TAX_REENTRY_START;
}

/** 카드는 보이지만 받을 수 없는 입력 구조일 때의 사유 — 받을 수 있으면 null */
export function exitTaxReentryBlockedReason(form: Form): string | null {
  return exitTaxReentryScopeMessage({
    acquisitionCause: toEngineAcquisitionCause(effectiveSingleAcquisitionCause(form)),
    hasLots: isLotsModeForm(form),
    hasFamilyBusiness: isStockFbOn(form),
    isFacilityRight: isFacilityRight(form),
  });
}

/** 카드가 보이고 켜져 있는가 — 범위 밖이면 ⑧이 사유를 말한다(④는 싣지 않는다) */
function isOn(form: Form): boolean {
  return form.exitTaxReentryOn === true && isExitTaxReentryCardVisible(form);
}

/** 유학 여부를 묻는 칸을 보이는가 — 답이 결과를 바꾸는 구간에서만 */
export function isReentryStudyFieldVisible(form: Form): boolean {
  return isExitTaxReentryStudyAsked({
    departureDate: toOptionalDate(form.exitTaxReentryDepartureDate || undefined),
    reentryDate: toOptionalDate(form.exitTaxReentryEntryDate || undefined),
  });
}

/** 묻는 구간의 답만 읽는다 — 구간 밖에 남은 답은 쓰지 않고, 답이 없으면 undefined(⑧이 막는다) */
function studyAbroadOf(form: Form): { studyAbroad?: boolean } {
  return form.exitTaxReentryStudyAbroad && isReentryStudyFieldVisible(form)
    ? { studyAbroad: form.exitTaxReentryStudyAbroad === "yes" }
    : {};
}

function facts(form: Form) {
  return {
    ...studyAbroadOf(form),
    departureDate: toOptionalDate(form.exitTaxReentryDepartureDate || undefined),
    reentryDate: toOptionalDate(form.exitTaxReentryEntryDate || undefined),
    departurePricePerShare: parseIntOrUndef(form.exitTaxReentryPricePerShare),
  };
}

/** ⑧ — 켜져 있을 때만 엔진과 같은 판정 */
export function exitTaxReentryFormIssue(form: Form): { field: string; message: string } | null {
  if (!isOn(form)) return null;
  const blocked = exitTaxReentryBlockedReason(form);
  if (blocked) return { field: "exitTaxReentryOn", message: `국외전출세를 납부한 주식 — ${blocked}` };
  const issue = exitTaxReentryIssue(facts(form), {
    acquisitionDate: toOptionalDate(form.acquisitionDate || undefined),
    transferDate: toOptionalDate(form.transferDate || undefined),
  });
  return issue ? { field: FIELD_OF[issue.path], message: issue.message } : null;
}

/** ④⑬ — 켜져 있고 범위 안일 때만 객체 하나로 싣는다 */
export function appendExitTaxReentryBody(body: Record<string, unknown>, form: Form): void {
  if (!isOn(form) || exitTaxReentryBlockedReason(form)) return;
  body.exitTaxReentry = {
    departureDate: form.exitTaxReentryDepartureDate,
    reentryDate: form.exitTaxReentryEntryDate,
    departurePricePerShare: parseIntOrUndef(form.exitTaxReentryPricePerShare),
    ...studyAbroadOf(form),
  };
}

function actualTransferPrice(form: Form, shareCount: number): number | undefined {
  if ((form.transferPriceMode || "actual") === "exchange") {
    const sum = [form.exchangePropertyValue, form.exchangeDebtRelief, form.exchangeCash].reduce((s, v) => s + (parseIntOrUndef(v) ?? 0), 0);
    return sum > 0 ? sum : undefined;
  }
  if ((form.transferActualInputMode || "total") === "total") return parseIntOrUndef(form.transferTotalPrice);
  const perShare = parseIntOrUndef(form.perShareTransferPrice);
  return perShare === undefined ? undefined : perShare * shareCount;
}

/** ⑤⑥ 미리보기 — 입력이 갖춰졌으면 엔진과 같은 판정, 아니면 null */
export function previewExitTaxReentry(form: Form): ExitTaxReentryDetail | null {
  if (!isOn(form) || exitTaxReentryFormIssue(form)) return null;
  const f = facts(form);
  const shareCount = parseIntOrUndef(form.shareCount);
  const price = shareCount ? actualTransferPrice(form, shareCount) : undefined;
  if (!shareCount || !price) return null;
  return judgeExitTaxReentry(
    { ...studyAbroadOf(form), departureDate: f.departureDate!, reentryDate: f.reentryDate!, departurePricePerShare: f.departurePricePerShare! },
    shareCount,
    price,
  );
}
