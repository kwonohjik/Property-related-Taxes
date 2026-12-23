/**
 * 감면 조문 취득시 기준시가 환산의 §164⑦ 산식 괄호 단서(§164⑧ 준용) — ⑤ 안내·⑧ 차단의 단일 소스(8개 조문 공용).
 *
 * 전기 자료를 받지 않으므로 준용 대상이면 계산하지 않는다(사용자 결정 Q-3 (a)).
 * 합계 식은 `calcReductionAcquisitionStdPrice`와 같다. 최초공시일이 비었는데 두 합계가 같으면 판정할 수 없어 날짜를 요구한다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { parseDecimal } from "@/lib/calc/number-parse";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { multiplyByArea } from "@/lib/tax-engine/area-utils";
import { needsSec164_8 } from "@/lib/tax-engine/sec164-7-proviso";
import { sec164_8UnsupportedMessage } from "@/lib/tax-engine/sec164-7-proviso";
import { canCalcReductionPhd } from "@/lib/tax-engine/transfer-reductions";
import type { ReductionPhdInput } from "@/lib/tax-engine/transfer-reductions/phd-helper";

/** 감면 환산 위젯의 문자열 칸 → 환산 입력 */
export function reductionPhdInputOf(v: {
  firstDisclosurePrice?: string;
  landAreaSqm?: string;
  landPricePerSqmAtAcq?: string;
  landPricePerSqmAtFirst?: string;
  buildingStdAtAcq?: string;
  buildingStdAtFirst?: string;
}): ReductionPhdInput {
  return {
    firstDisclosurePrice: parseAmount(v.firstDisclosurePrice ?? "0"),
    landAreaSqm: parseDecimal(v.landAreaSqm ?? "0"),
    landPricePerSqmAtAcquisition: parseAmount(v.landPricePerSqmAtAcq ?? "0"),
    landPricePerSqmAtFirstDisclosure: parseAmount(v.landPricePerSqmAtFirst ?? "0"),
    buildingStdPriceAtAcquisition: parseAmount(v.buildingStdAtAcq ?? "0"),
    buildingStdPriceAtFirstDisclosure: parseAmount(v.buildingStdAtFirst ?? "0"),
  };
}

export interface ReductionPhdProvisoIssue {
  /** 입력칸 이동 앵커 이름(`reduction.{조문}.{prop}`) */
  prop: "phdFirstDisclosureDate" | "phdMode";
  message: string;
}

/** `acquisitionDate`는 화면 위젯이 받는 신축주택 취득일(재개발 조합원은 준공일). 날짜 입력 도중에도 부르므로 던지지 않는다. */
export function reductionPhdProvisoIssue(
  input: ReductionPhdInput,
  acquisitionDate: string | undefined,
  firstDisclosureDate: string | undefined,
): ReductionPhdProvisoIssue | null {
  if (!canCalcReductionPhd(input)) return null;
  const sumAtAcq = multiplyByArea(input.landPricePerSqmAtAcquisition, input.landAreaSqm) + (input.buildingStdPriceAtAcquisition ?? 0);
  const sumAtFirst =
    multiplyByArea(input.landPricePerSqmAtFirstDisclosure, input.landAreaSqm) + (input.buildingStdPriceAtFirstDisclosure ?? 0);
  const acq = toOptionalDate(acquisitionDate);
  if (sumAtAcq !== sumAtFirst || !acq) return null;
  const first = toOptionalDate(firstDisclosureDate);
  if (!first) {
    return {
      prop: "phdFirstDisclosureDate",
      message:
        "취득당시 기준시가 합계와 최초공시 당시 기준시가 합계가 같습니다 — 소득세법 시행령 §164⑦ 산식 괄호 단서(§164⑧ 준용) 대상인지 확인해야 하므로 최초공시일자를 입력하세요.",
    };
  }
  if (!needsSec164_8({ sumAtAcq, sumAtFirst, landArea: input.landAreaSqm, acquisitionDate: acq, firstDisclosureDate: first })) return null;
  return {
    prop: "phdMode",
    message: `${sec164_8UnsupportedMessage()}. 「최초공시 전 환산」을 끄고 취득시 기준시가 칸에 준용해 산정한 가액을 직접 입력하세요.`,
  };
}
