/**
 * 사용할 수 없는 차량의 상속 취득세 비과세 — 「지방세법」 §9⑦ · 영 §12의3.
 *
 * - 1호(2017.1.1.~): 상속개시 전에 사용할 수 없게 된 자동차 — 영 §121② 4호(멸실·파손 인정)·5호(폐차 증명)·8호(차령 기준 이상 + 멸실 인정)
 * - 2호(2022.1.1.~): 상속개시일 현재 차령이 기준 이상인 자동차를 이전등록하지 않고 폐차해 기한 안에 말소등록
 *   · 기한 3개월(상속개시일부터) → 2025.1.1. 개정: 상속개시일이 속하는 달의 말일부터 6개월(외국 주소 상속인 9개월)
 *   · 2021.12.28. 개정 부칙 제3조: 시행 당시 3개월이 지나지 않은 차량(2021.10.1. 이후 상속)을 시행 이후 말소등록하면 적용
 *   · 2024.12.31. 개정 부칙 제2조: 시행 당시 6개월(9개월)이 지나지 않은 상속(2024.7.1. 이후, 외국 주소 상속인은 2024.4.1. 이후)에도 적용
 *   · 2026.12.31. 개정 부칙 제5조: 외국에 주소를 둔 「피상속인」도 9개월 (acquisition-overseas-inheritance.ts)
 * 기간은 지방세기본법 §23 → 민법으로 세고, 말일이 토요일·공휴일이면 다음 날까지다(민법 §161).
 *
 * 시행령이 「자동차」로 한정하므로 자동차가 아닌 차량은 대상이 아니다. 차령 기준(자동차등록령 §31②)에는 이륜자동차가 없다.
 */
import { deadlineEnd, monthEndPeriodEnd, periodEndFromMonths } from "./civil-period";
import { ACQUISITION_NON_REALTY as L } from "./legal-codes";
import { hasOverseasAddressForDeadline } from "./acquisition-overseas-inheritance";
import type { AcquisitionTaxInput } from "./types/acquisition.types";
import { format, parseISO } from "./utc-date";

export const INHERITED_VEHICLE_EXEMPTS = ["destroyed", "scrapped_before", "over_age_lost", "scrapped_after"] as const;
export type InheritedVehicleExempt = (typeof INHERITED_VEHICLE_EXEMPTS)[number];

export const INHERITED_VEHICLE_EXEMPT_LABEL: Record<InheritedVehicleExempt, string> = {
  destroyed: "상속개시 전에 천재지변·화재·교통사고 등으로 멸실·파손되어 사용할 수 없다고 시장·군수·구청장이 인정",
  scrapped_before: "상속개시 전에 자동차해체재활용업자에게 폐차되었음이 증명됨",
  over_age_lost: "상속개시 전에 차령이 기준 이상이고 시·도지사가 멸실된 것으로 인정",
  scrapped_after: "상속개시일 현재 차령이 기준 이상이어서 상속 이전등록 없이 폐차하고 말소등록",
};
/** 자동차등록령 §31② 각 호 */
export const VEHICLE_AGE_LIMIT_TEXT =
  "승용 11년 이상 · 승합 10년 이상 · 화물·특수(경형·소형) 10년 이상 · 화물·특수(중형·대형) 12년 이상";

const ITEM1_FROM = "2017-01-01";
const ITEM2_FROM = "2022-01-01";
const ITEM2_INHERITED_FROM = "2021-10-01";
const SIX_MONTHS_INHERITED_FROM = "2024-07-01";
const NINE_MONTHS_INHERITED_FROM = "2024-04-01";

/** 고를 수 있는 사유 — 자동차의 상속이 아니면 빈 배열 */
export function inheritedVehicleExemptOptions(p: { propertyType: string; acquisitionCause: string; nonRealtyKind?: string }): readonly InheritedVehicleExempt[] {
  if (p.propertyType !== "vehicle" || p.acquisitionCause !== "inheritance") return [];
  if (!p.nonRealtyKind || p.nonRealtyKind === "vehicle_non_car") return [];
  if (p.nonRealtyKind === "car_motorcycle_small") return ["destroyed", "scrapped_before"];
  return INHERITED_VEHICLE_EXEMPTS;
}

type ExemptInput = Pick<AcquisitionTaxInput, "propertyType" | "acquisitionCause"> &
  Partial<Pick<AcquisitionTaxInput, "nonRealtyKind" | "inheritedVehicleExempt" | "vehicleDeregistrationDate" | "hasOverseasHeir" | "hasOverseasDecedent" | "balancePaymentDate" | "contractDate">>;

const chosen = (i: ExemptInput) =>
  inheritedVehicleExemptOptions(i).find((o) => o === i.inheritedVehicleExempt);
/** 취득 시기 판정과 같은 상속개시일 칸 */
const inheritedOn = (i: ExemptInput) => (i.balancePaymentDate || i.contractDate || undefined)?.slice(0, 10);

/** ⑧⑫ 공용 — 말소등록 기한을 판정할 두 날짜 */
export function inheritedVehicleExemptIssue(i: ExemptInput): string | null {
  if (chosen(i) !== "scrapped_after") return null;
  const from = inheritedOn(i);
  if (!from) return "말소등록 기한은 상속개시일부터 셉니다 — 상속개시일을 입력하세요.";
  if (!i.vehicleDeregistrationDate) return "말소등록일을 입력하세요 — 기한 안에 말소등록한 차량만 비과세합니다.";
  if (i.vehicleDeregistrationDate.slice(0, 10) < from) {
    return "말소등록일이 상속개시일보다 빠릅니다 — 상속개시 전에 폐차했다면 「상속개시 전에 폐차」 사유를 고르세요.";
  }
  return null;
}

/** 2호 말소등록 기한. 적용 전 상속이면 null */
export function inheritedVehicleDeregistrationDeadline(from: string, overseas: boolean): { end: string; rule: string } | null {
  const date = parseISO(from);
  const toText = (d: Date) => format(deadlineEnd(d).end, "yyyy-MM-dd");
  if (from >= (overseas ? NINE_MONTHS_INHERITED_FROM : SIX_MONTHS_INHERITED_FROM)) {
    const months = overseas ? 9 : 6;
    return { end: toText(monthEndPeriodEnd(date, months)), rule: `상속개시일이 속하는 달의 말일부터 ${months}개월` };
  }
  if (from >= ITEM2_INHERITED_FROM) return { end: toText(periodEndFromMonths(date, 3)), rule: "상속개시일부터 3개월" };
  return null;
}

/** 비과세 판정. 사유를 고르지 않았으면 undefined */
export function judgeInheritedVehicleExempt(i: ExemptInput, today: string): { isExempt: boolean; warnings: string[] } | undefined {
  const reason = chosen(i);
  if (!reason) return undefined;
  const from = inheritedOn(i) ?? today;
  const taxed = (why: string) => ({ isExempt: false, warnings: [`${why} 취득세를 비과세하지 않고 계산했습니다(${L.NON_TAXABLE_INHERITED_VEHICLE}).`] });
  const exempt = (why: string) => ({
    isExempt: true,
    warnings: [why, `비과세를 받으려면 사유를 증명하는 서류를 갖추어 시장·군수·구청장에게 신청해야 합니다(${L.INHERITED_VEHICLE_SCOPE}).`],
  });

  if (reason !== "scrapped_after") {
    if (from < ITEM1_FROM) return taxed("사용할 수 없는 차량의 상속 비과세는 2017.1.1. 이후 상속부터 적용됩니다 —");
    const result = exempt(`${INHERITED_VEHICLE_EXEMPT_LABEL[reason]} — 상속에 따른 취득세를 부과하지 않습니다.`);
    if (!inheritedOn(i)) result.warnings.push("상속개시일을 입력하지 않아 2017.1.1. 이후 상속으로 보았습니다. 그 전의 상속은 비과세 대상이 아닙니다.");
    return result;
  }

  const deadline = inheritedVehicleDeregistrationDeadline(from, hasOverseasAddressForDeadline(i, from));
  const done = i.vehicleDeregistrationDate?.slice(0, 10);
  if (!deadline || (done !== undefined && done < ITEM2_FROM)) {
    return taxed("상속 뒤 폐차한 차량의 비과세는 2021.10.1. 이후 상속되어 2022.1.1. 이후 말소등록한 차량부터 적용됩니다 —");
  }
  if (!done || done < from) return taxed("상속개시일 이후의 말소등록일을 확인할 수 없어");
  if (done > deadline.end) return taxed(`말소등록일(${done})이 기한(${deadline.rule} — ${deadline.end})을 지나`);
  return exempt(`말소등록일(${done})이 기한(${deadline.rule} — ${deadline.end}) 안이어서 상속에 따른 취득세를 부과하지 않습니다.`);
}
