/** 회원권 기준시가 산식의 이름·조문·문장 — 화면·검증·결과·신고서 주석이 같은 말을 쓴다 */
import { STOCK_FACILITY_RIGHT } from "@/lib/tax-engine/legal-codes/stock-facility-right";
import { isAddendumMethod } from "@/lib/tax-engine/stock-transfer/stock-facility-std-price";
import type { FacilityStdPriceDetail } from "@/lib/tax-engine/stock-transfer/types/facility-std-price.types";
import type { FacilityStdPriceMethod } from "@/lib/tax-engine/stock-transfer/types/facility-std-price.types";

interface MethodText {
  /** 근거 조문 */
  law: string;
  /** 기준이 되는 금액 */
  amount: string;
  /** 그 금액의 날짜 — 없으면 "" */
  date: string;
  /** 그 달 */
  month: string;
  /** 금액이 비었을 때의 문구 */
  missing: string;
}

const RULE = STOCK_FACILITY_RIGHT.STANDARD_VALUE_SUBSTITUTE;
const ADDENDUM = STOCK_FACILITY_RIGHT.ADDENDUM_PRE_2009;

export const FACILITY_METHOD_TEXT: Record<FacilityStdPriceMethod, MethodText> = {
  first_notice: {
    law: `${RULE} 1호`,
    amount: "최초 고시 시가표준액",
    date: "시가표준액 최초 고시일",
    month: "최초 고시월",
    missing: "최초 고시 시가표준액을 입력하세요",
  },
  sale_price: { law: `${RULE} 2호`, amount: "분양가", date: "분양일", month: "분양월", missing: "분양가를 입력하세요" },
  nts_ratio: {
    law: `${ADDENDUM} 제1항`,
    amount: "2009.2.4. 당시 시가표준액",
    date: "",
    month: "",
    missing: "2009.2.4. 당시 시가표준액을 입력하세요",
  },
  non_golf_2009: {
    law: `${ADDENDUM} 제2항`,
    amount: "2009.2.4. 당시 시가표준액",
    date: "그 시가표준액의 고시일",
    month: "그 시가표준액의 고시월",
    missing: "2009.2.4. 당시 시가표준액을 입력하세요",
  },
  nts_first_notice: {
    law: `${ADDENDUM} 제3항`,
    amount: "국세청장 최초 고시 기준시가",
    date: "국세청장 최초 고시일",
    month: "국세청장 최초 고시월",
    missing: "국세청장이 최초로 고시한 기준시가를 입력하세요",
  },
};

/** 고시된 값은 「시가표준액」, 부칙 산식으로 구한 값은 「기준시가」다 */
export function stdPriceNameOf(detail: Pick<FacilityStdPriceDetail, "method"> | undefined): string {
  return isAddendumMethod(detail?.method) ? "기준시가" : "시가표준액";
}

export interface FacilityFormulaLine {
  /** 구한 값의 이름 */
  name: string;
  /** 기준 금액 */
  base: string;
  top: string;
  bottom: string;
  value: number;
}

const won = (v: number) => v.toLocaleString("ko-KR");
const ym = (key: string) => `${key.slice(0, 4)}.${Number(key.slice(5))}.`;

/** 산식을 분자·분모로 나눠 돌려준다 — 화면은 세로 분수로, 신고서 주석은 문장으로 쓴다 */
export function facilityFormulaLines(d: FacilityStdPriceDetail): FacilityFormulaLine[] {
  const text = FACILITY_METHOD_TEXT[d.method];
  const who = d.subject === "donor" ? "증여자 취득" : "취득";
  const base = `${text.amount} ${won(d.baseAmount)}`;
  const name = `${who} 당시 ${stdPriceNameOf(d)}`;
  if (d.method === "nts_ratio")
    return [
      {
        name,
        base,
        top: `${who} 당시 국세청장 고시가액 ${won(d.ntsAtAcquisition ?? 0)}`,
        bottom: `2009.2.4. 당시 국세청장 고시가액 ${won(d.ntsAt2009 ?? 0)}`,
        value: d.atAcquisition,
      },
    ];
  const index = (label: string, key: string | undefined, v: number | undefined) =>
    `${label}(${ym(key ?? "")}) 생산자물가지수 ${(v ?? 0).toFixed(2)}`;
  const bottom = index(text.month, d.baseMonth, d.indexBase);
  const lines = [{ name, base, top: index(`${who}월`, d.acquisitionMonth, d.indexAcquisition), bottom, value: d.atAcquisition }];
  if (d.atTransfer !== undefined)
    lines.push({
      name: "양도 당시 시가표준액",
      base,
      top: index("양도월", d.transferMonth, d.indexTransfer),
      bottom,
      value: d.atTransfer,
    });
  return lines;
}

/** 신고서 항목 주석용 한 문장 */
export function facilityFormulaNote(d: FacilityStdPriceDetail, line: FacilityFormulaLine): string {
  const manual = d.indexSource === "manual" ? ", 지수는 직접 입력값" : "";
  return `${line.base} × (${line.top} / ${line.bottom}) = ${won(line.value)} (${FACILITY_METHOD_TEXT[d.method].law}${manual})`;
}
