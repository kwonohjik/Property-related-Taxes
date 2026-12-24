/**
 * 회원권(시설물이용권)의 취득 당시 시가표준액이 없을 때 기준시가를 구하는 산식.
 *
 *   M1 소칙 §81③1호        최초 고시 시가표준액 × 취득월 지수 ÷ 최초 고시월 지수
 *   M2 소칙 §81③2호        분양가 × 취득월(양도월) 지수 ÷ 분양월 지수
 *   M3 영 부칙 §22①        2009.2.4. 시가표준액 × 취득 당시 국세청장 고시가액 ÷ 2009.2.4. 국세청장 고시가액
 *   M4 영 부칙 §22②        2009.2.4. 시가표준액 × 취득월 지수 ÷ 그 고시월 지수
 *   M5 영 부칙 §22③        국세청장 최초 고시 기준시가 × 취득월 지수 ÷ 그 고시월 지수
 *
 * 지수는 필요한 달을 **전부 표에서** 읽거나 **전부 직접 입력값**으로 쓴다. 섞으면 기준년이 다른 지수끼리 나눌 수 있다.
 * 화면 미리보기·④·⑧·⑫·엔진이 이 파일의 함수를 같이 쓴다. 계획서: docs/00-pm/facility-std-price-substitute.plan.md
 */
import { monthKey, mulDivFloor, ppiMonthlyX100 } from "../producer-price-ratio";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import { FACILITY_TRANSFER_MIN_DATE, isFacilityRight } from "./stock-facility-right";
import type { StockTransferInput } from "./types/stock-transfer.types";
import type { StockTransferResult } from "./types/stock-transfer.types";
import type {
  FacilityStdPriceDetail,
  FacilityStdPriceMethod,
  FacilityStdPriceSource,
} from "./types/facility-std-price.types";

/** 시가표준액 규정(영 §165⑧3호) 시행일 — 이 날 전 취득분은 영 부칙 §22, 이후 취득분은 소칙 §81③ */
const REGIME_DATE = new Date(FACILITY_TRANSFER_MIN_DATE);

export function isPreFacilityRegime(acquisitionDate: Date): boolean {
  return acquisitionDate < REGIME_DATE;
}

/** 부칙 §22(2009.2.4. 전 취득) 산식인가 — 그 결과는 고시된 「시가표준액」이 아니라 「기준시가」다 */
export function isAddendumMethod(method: FacilityStdPriceMethod | undefined): boolean {
  return method === "nts_ratio" || method === "non_golf_2009" || method === "nts_first_notice";
}

/** 취득일과 사실관계 답으로 산식을 정한다. 답이 모자라면 undefined(추정하지 않는다) */
export function facilityStdPriceMethod(facts: {
  acquisitionDate: Date | undefined;
  hasTransferStd?: boolean;
  isGolf?: boolean;
  hasNtsAtAcquisition?: boolean;
}): FacilityStdPriceMethod | undefined {
  if (!facts.acquisitionDate) return undefined;
  if (!isPreFacilityRegime(facts.acquisitionDate)) {
    if (facts.hasTransferStd === undefined) return undefined;
    return facts.hasTransferStd ? "first_notice" : "sale_price";
  }
  if (facts.isGolf === undefined) return undefined;
  if (!facts.isGolf) return "non_golf_2009";
  if (facts.hasNtsAtAcquisition === undefined) return undefined;
  return facts.hasNtsAtAcquisition ? "nts_ratio" : "nts_first_notice";
}

/** 회원권 계산에서 취득 당시 기준시가가 필요한 쪽 — 본인 추계(매매)와 증여자 추계(이월과세)는 함께 쓰이지 않는다 */
export function facilityStdPriceUse(x: {
  acquisitionCause?: unknown;
  acquisitionMode?: unknown;
  donorAcquisitionMethod?: unknown;
}): { subject: "self" | "donor"; needsTransfer: boolean } | undefined {
  if (x.acquisitionCause === "carryover_gift") {
    if (x.donorAcquisitionMethod !== "sale_case" && x.donorAcquisitionMethod !== "estimated") return undefined;
    return { subject: "donor", needsTransfer: x.donorAcquisitionMethod === "estimated" };
  }
  if (x.acquisitionMode !== "sale_case" && x.acquisitionMode !== "estimated") return undefined;
  return { subject: "self", needsTransfer: x.acquisitionMode === "estimated" };
}

interface Dates {
  acquisitionDate: Date;
  transferDate: Date | undefined;
  /** 양도 당시 기준시가도 필요한가(환산) — M2에서만 뜻이 있다 */
  needsTransfer: boolean;
}

/** 산식에 필요한 달. M3는 지수를 쓰지 않는다. 기준일이 아직 없으면 undefined */
export function requiredIndexMonths(
  source: Pick<FacilityStdPriceSource, "method" | "baseDate">,
  dates: Dates,
): { base: Date; acquisition: Date; transfer?: Date } | undefined {
  if (!source.method || source.method === "nts_ratio" || !source.baseDate) return undefined;
  const withTransfer = source.method === "sale_price" && dates.needsTransfer;
  if (withTransfer && !dates.transferDate) return undefined;
  return {
    base: source.baseDate,
    acquisition: dates.acquisitionDate,
    ...(withTransfer ? { transfer: dates.transferDate } : {}),
  };
}

function tableX100(date: Date): number | undefined {
  const { year, month } = monthKey(date);
  return ppiMonthlyX100(year, month);
}

/** 필요한 달 중 하나라도 표에 없는가 — 참이면 필요한 달의 지수를 모두 직접 받는다 */
export function needsManualIndex(source: Pick<FacilityStdPriceSource, "method" | "baseDate">, dates: Dates): boolean {
  const months = requiredIndexMonths(source, dates);
  return months !== undefined && Object.values(months).some((m) => tableX100(m) === undefined);
}

/** 지수(소수 2자리) ×100 정수화 — `ppiMonthlyX100`과 같은 부동소수 표현 제거다(세액 반올림이 아니다) */
const manualX100 = (v: number | undefined) => (v !== undefined && v > 0 ? Math.round(v * 100) : undefined);

/** 산정. 필요한 값이 모자라면 undefined — 화면 미리보기는 비워 두고, 엔진은 오류로 바꾼다 */
export function computeFacilityStdPrice(
  source: FacilityStdPriceSource,
  subject: "self" | "donor",
  dates: Dates,
): FacilityStdPriceDetail | undefined {
  const { method, baseAmount } = source;
  if (!method || !baseAmount || baseAmount <= 0) return undefined;
  const common = { method, subject, baseAmount, acquisitionMonth: monthKey(dates.acquisitionDate).key };

  if (method === "nts_ratio") {
    const { ntsAtAcquisition, ntsAt2009 } = source;
    if (!ntsAtAcquisition || !ntsAt2009 || ntsAtAcquisition <= 0 || ntsAt2009 <= 0) return undefined;
    const atAcquisition = mulDivFloor(baseAmount, BigInt(ntsAtAcquisition), BigInt(ntsAt2009));
    return { ...common, ntsAtAcquisition, ntsAt2009, atAcquisition };
  }

  const months = requiredIndexMonths(source, dates);
  if (!months) return undefined;
  const manual = needsManualIndex(source, dates);
  const base = manual ? manualX100(source.manualIndexBase) : tableX100(months.base);
  const acquisition = manual ? manualX100(source.manualIndexAcquisition) : tableX100(months.acquisition);
  const transfer = !months.transfer
    ? undefined
    : manual
      ? manualX100(source.manualIndexTransfer)
      : tableX100(months.transfer);
  if (!base || !acquisition || (months.transfer && !transfer)) return undefined;
  return {
    ...common,
    baseMonth: monthKey(months.base).key,
    indexSource: manual ? "manual" : "table",
    indexBase: base / 100,
    indexAcquisition: acquisition / 100,
    atAcquisition: mulDivFloor(baseAmount, BigInt(acquisition), BigInt(base)),
    ...(months.transfer && transfer
      ? {
          transferMonth: monthKey(months.transfer).key,
          indexTransfer: transfer / 100,
          atTransfer: mulDivFloor(baseAmount, BigInt(transfer), BigInt(base)),
        }
      : {}),
  };
}

/**
 * 산식 입력이 있으면 기준시가를 구해 기존 필드에 채운다 — 뒤의 환산·개산공제·이월과세 비교는 직접 입력과 같은 길로 간다.
 * 단건·합산 **두 입구에서 이월과세 판정보다 먼저** 부른다(합산 엔진은 단건 입구를 거치지 않는다).
 */
export function withFacilityStdPrice(input: StockTransferInput): StockTransferInput {
  const source = input.facilityStdPriceSource;
  const use = facilityStdPriceUse(input);
  if (!source || !use || !isFacilityRight(input)) return input;
  const acquisitionDate = use.subject === "donor" ? input.donorAcquisitionDate : input.acquisitionDate;
  const detail =
    acquisitionDate &&
    computeFacilityStdPrice(source, use.subject, {
      acquisitionDate,
      transferDate: input.transferDate,
      needsTransfer: use.needsTransfer,
    });
  if (!detail || detail.atAcquisition <= 0)
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "회원권의 취득 당시 기준시가를 산식으로 구하는 데 필요한 값이 모자랍니다",
    );
  return {
    ...input,
    ...(use.subject === "donor"
      ? { donorAcquisitionStdPrice: detail.atAcquisition }
      : { facilityStdPriceAtAcquisition: detail.atAcquisition }),
    ...(detail.atTransfer !== undefined ? { facilityStdPriceAtTransfer: detail.atTransfer } : {}),
    facilityStdPriceDetail: detail,
  };
}

/** 결과로 옮기는 회원권 기준시가 내역 — 직접 입력한 경우에도 취득 당시 값의 이름을 정할 수 있게 취득 시기를 함께 남긴다 */
export function facilityStdPriceEcho(
  input: StockTransferInput,
): Pick<StockTransferResult, "facilityStdPriceDetail" | "facilityAcquiredBefore2009"> {
  if (!isFacilityRight(input)) return {};
  const holderDate = input.acquisitionCause === "carryover_gift" ? input.donorAcquisitionDate : input.acquisitionDate;
  return {
    ...(input.facilityStdPriceDetail ? { facilityStdPriceDetail: input.facilityStdPriceDetail } : {}),
    ...(holderDate && isPreFacilityRegime(holderDate) ? { facilityAcquiredBefore2009: true as const } : {}),
  };
}
