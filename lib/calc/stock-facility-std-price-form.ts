/**
 * 회원권 취득 당시 기준시가 산식 — 폼에서 파생하는 값. ④·⑤가 같은 값을 본다.
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { computeFacilityStdPrice } from "@/lib/tax-engine/stock-transfer/stock-facility-std-price";
import { facilityStdPriceMethod } from "@/lib/tax-engine/stock-transfer/stock-facility-std-price";
import { facilityStdPriceUse } from "@/lib/tax-engine/stock-transfer/stock-facility-std-price";
import { needsManualIndex } from "@/lib/tax-engine/stock-transfer/stock-facility-std-price";
import type { FacilityStdPriceDetail } from "@/lib/tax-engine/stock-transfer/types/facility-std-price.types";
import type { FacilityStdPriceMethod } from "@/lib/tax-engine/stock-transfer/types/facility-std-price.types";
import { facilityAcquisitionMode, facilityCause, facilityDonorMethod } from "./stock-facility-right-form";
import { parseIntOrUndef } from "./stock-transfer-tax-api-parse";

/** 요청 본문에 싣는 산식 입력 — 날짜는 문자열이다(⑭에서 Date로 바꾼다) */
export interface FacilityStdPriceSourceBody {
  method?: FacilityStdPriceMethod;
  baseAmount?: number;
  baseDate?: string;
  ntsAtAcquisition?: number;
  ntsAt2009?: number;
  manualIndexBase?: number;
  manualIndexAcquisition?: number;
  manualIndexTransfer?: number;
}

const answer = (v: "" | "yes" | "no") => (v === "" ? undefined : v === "yes");
const decimalOrUndef = (v: string) => {
  const n = Number(v.replaceAll(",", ""));
  return v.trim() !== "" && Number.isFinite(n) ? n : undefined;
};

/** 지금 폼에서 산식이 쓰는 취득일·필요 여부 — 이월과세면 증여자 기준이다. 시가표준액을 쓰지 않는 방식이면 undefined */
export function facilityStdPriceContext(form: StockTransferFormData) {
  const use = facilityStdPriceUse({
    acquisitionCause: facilityCause(form),
    acquisitionMode: facilityAcquisitionMode(form),
    donorAcquisitionMethod: facilityDonorMethod(form),
  });
  if (!use) return undefined;
  return {
    ...use,
    acquisitionDate: toOptionalDate(use.subject === "donor" ? form.donorAcquisitionDate : form.acquisitionDate),
    transferDate: toOptionalDate(form.transferDate),
  };
}

export function facilityFormMethod(form: StockTransferFormData): FacilityStdPriceMethod | undefined {
  return facilityStdPriceMethod({
    acquisitionDate: facilityStdPriceContext(form)?.acquisitionDate,
    hasTransferStd: answer(form.facilityHasTransferStd),
    isGolf: answer(form.facilityIsGolf),
    hasNtsAtAcquisition: answer(form.facilityHasNtsAtAcquisition),
  });
}

/** 산식마다 다른 폼 칸 — 화면과 ④가 같은 칸을 가리킨다 */
export const FACILITY_BASE_KEYS = {
  first_notice: { amount: "facilityFirstNoticePrice", date: "facilityFirstNoticeDate" },
  sale_price: { amount: "facilitySalePrice", date: "facilitySaleDate" },
  nts_ratio: { amount: "facilityStd2009Price", date: undefined },
  non_golf_2009: { amount: "facilityStd2009Price", date: "facilityStd2009NoticeDate" },
  nts_first_notice: { amount: "facilityNtsFirstNoticePrice", date: "facilityNtsFirstNoticeDate" },
} as const;

/** 지수를 직접 받아야 하는가(필요한 달 중 하나라도 표에 없음) */
export function facilityFormNeedsManualIndex(form: StockTransferFormData): boolean {
  const ctx = facilityStdPriceContext(form);
  const method = facilityFormMethod(form);
  if (!ctx?.acquisitionDate || !method) return false;
  const dateKey = FACILITY_BASE_KEYS[method].date;
  return needsManualIndex(
    { method, baseDate: dateKey && toOptionalDate(form[dateKey]) },
    { acquisitionDate: ctx.acquisitionDate, transferDate: ctx.transferDate, needsTransfer: ctx.needsTransfer },
  );
}

/** 산식을 골랐고 기준시가를 쓰는 방식일 때만 값이 있다 */
export function buildFacilityStdPriceSource(form: StockTransferFormData): FacilityStdPriceSourceBody | undefined {
  const ctx = facilityStdPriceContext(form);
  if (form.facilityStdPriceMode !== "formula" || !ctx) return undefined;
  const method = facilityFormMethod(form);
  if (!method) return {};
  const keys = FACILITY_BASE_KEYS[method];
  const out: FacilityStdPriceSourceBody = { method, baseAmount: parseIntOrUndef(form[keys.amount]) };
  if (keys.date && form[keys.date]) out.baseDate = form[keys.date];
  if (method === "nts_ratio") {
    out.ntsAtAcquisition = parseIntOrUndef(form.facilityNtsAtAcquisition);
    out.ntsAt2009 = parseIntOrUndef(form.facilityNtsAt2009);
  }
  if (facilityFormNeedsManualIndex(form)) {
    out.manualIndexBase = decimalOrUndef(form.facilityIndexBase);
    out.manualIndexAcquisition = decimalOrUndef(form.facilityIndexAcquisition);
    if (method === "sale_price" && ctx.needsTransfer) out.manualIndexTransfer = decimalOrUndef(form.facilityIndexTransfer);
  }
  return out;
}

/** 화면 미리보기 — 엔진과 같은 함수. 값이 모자라면 undefined */
export function previewFacilityStdPrice(form: StockTransferFormData): FacilityStdPriceDetail | undefined {
  const ctx = facilityStdPriceContext(form);
  const source = buildFacilityStdPriceSource(form);
  if (!ctx?.acquisitionDate || !source) return undefined;
  return computeFacilityStdPrice({ ...source, baseDate: toOptionalDate(source.baseDate) }, ctx.subject, {
    acquisitionDate: ctx.acquisitionDate,
    transferDate: ctx.transferDate,
    needsTransfer: ctx.needsTransfer,
  });
}

/** 직접 넣은 지수는 달이 바뀌면 다른 달의 값이 된다 */
export const CLEAR_FACILITY_INDEX = {
  facilityIndexBase: "",
  facilityIndexAcquisition: "",
  facilityIndexTransfer: "",
} as const satisfies Partial<StockTransferFormData>;

/**
 * 1단계에서 날짜·취득 원인이 바뀔 때 그 날짜에 딸린 값을 함께 비운다(onChange에서만 부른다).
 * 골프 여부와 최초 고시 금액·날짜는 회원권 자체의 사실이라 남긴다.
 */
export function withFacilityDateReset(
  form: StockTransferFormData,
  patch: Partial<StockTransferFormData>,
): Partial<StockTransferFormData> {
  const holderDate = (f: StockTransferFormData) =>
    facilityCause(f) === "carryover_gift" ? `donor:${f.donorAcquisitionDate ?? ""}` : `self:${f.acquisitionDate}`;
  const next = { ...form, ...patch };
  const holderChanged = holderDate(form) !== holderDate(next);
  if (!holderChanged && form.transferDate === next.transferDate) return patch;
  return {
    ...patch,
    ...CLEAR_FACILITY_INDEX,
    ...(holderChanged ? { facilityNtsAtAcquisition: "", facilityHasNtsAtAcquisition: "" as const } : {}),
  };
}
