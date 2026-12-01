/**
 * 건물 기준시가 폼 — §164⑧ 제1산식의 「취득전기 용도」 선택 이음매.
 *
 * 취득연도 용도가 연도 간 대응표(`PRIOR_USAGE_LINKS`)에서 **하나로 정해지지 않는** 행이면(전년이 여러 행인데 지수가 다르거나,
 * 전년에 대응 행이 없는 신설 용도) 전년 고시에서 그 건물이 어느 용도였는지는 건물의 실제 용도에 달렸다. 자동으로 고르지 않고
 * 사용자가 고른다 — 화면·⑧검증·④변환 세 층이 같은 술어를 같은 인자로 쓴다.
 *
 * ⚠️ 낡은 선택이 정해진 대응을 덮어쓰지 않게 한다: 용도·연도를 바꾸면 선택지가 달라지거나 사라지는데 폼 상태에는 이전에 고른
 *    값이 남는다. `effectivePrevUsageNo` 는 **현재 선택지 안에 있는 값만** 인정하므로 ④는 낡은 값을 엔진(`prevUsageNo` 는
 *    대응표보다 우선한다)에 보내지 않고, ⑧은 그것을 미선택으로 본다. `useEffect → store` 로 지우지 않는다(무한 루프·미러링 금지).
 *
 * 폼 상태 `f` 만 읽는다.
 */
import { getPriorUsageChoice, type PriorUsageChoice } from "@/lib/tax-engine/data/building-standard-price";
import { usesPriorStdPriceSubstitute } from "@/lib/tax-engine/same-adjustment-period-std-price";
import { isSec1648Applied } from "./building-std-price-sec1648";
import type { BuildingStdPriceFormState } from "./building-std-price-form";

type PriorUsageFields = Pick<
  BuildingStdPriceFormState,
  | "taxType"
  | "isMechanicalParking"
  | "apartmentConversionMode"
  | "compositeMode"
  | "secondPointFirstNotice"
  | "crossYearSameAdjust"
  | "acquisitionYear"
  | "transferYear"
  | "sameYearFormula"
  | "acqUsageNo"
  | "prevUsageNo"
>;

const intOf = (s: string | undefined): number | undefined => {
  const n = parseInt(s ?? "", 10);
  return Number.isNaN(n) ? undefined : n;
};

/**
 * 사용자가 취득전기 용도를 골라야 하면 그 선택지, 아니면 undefined.
 * §164⑧ 이 적용되고(`isSec1648Applied`) 제1산식이며 취득전기가 고시 이후(지수표를 쓰는 경로)일 때만.
 */
export function priorUsageChoiceOf(f: PriorUsageFields): PriorUsageChoice | undefined {
  if (!isSec1648Applied(f)) return undefined;
  if (f.sameYearFormula !== "prev") return undefined;
  const acqYear = intOf(f.acquisitionYear);
  const usageNo = intOf(f.acqUsageNo);
  if (acqYear === undefined || usageNo === undefined) return undefined;
  if (usesPriorStdPriceSubstitute(acqYear)) return undefined; // 지수표를 쓰지 않는 경로 — 용도 불요
  return getPriorUsageChoice(acqYear, usageNo);
}

/** 사용자가 고른 취득전기 용도번호 — **현재 선택지 안에 있는 값만** 유효. 아니면 undefined(미선택). */
export function effectivePrevUsageNo(f: PriorUsageFields): number | undefined {
  const choice = priorUsageChoiceOf(f);
  if (!choice) return undefined;
  const picked = intOf(f.prevUsageNo);
  return picked !== undefined && choice.nos.includes(picked) ? picked : undefined;
}
