/**
 * SR1225-136 — 겸용주택 상가 → 주택 용도변경일의 필수 · 날짜 범위 규칙(⑧ `transfer-tax-validate-mixed-use-asset.ts` · ⑫ `transfer-tax-schema-mixed-use.ts` 공용).
 *
 * 「소득세법 시행령」 §154⑤ 단서는 주택이 아닌 건물을 주택으로 바꾼 경우 1세대1주택 비과세 보유기간을 주거용으로 사용한 날부터 센다 —
 * 엔진이 이 날로 비과세 · §155① 순서를 판정하므로 비우면 계산하지 않는다(자동 대체값 없음). 주택 → 상가 방향은 이 규칙을 걸지 않는다.
 * 날짜는 `YYYY-MM-DD` 문자열 그대로 비교한다(⑧ 폼 값 · ⑫ 본문 값 모두 같은 꼴).
 */
import { residenceIntervalMonths } from "@/lib/stores/calc-wizard-asset-residence";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** 거주 차단 문구의 이유 — 「소득세법 시행령」 §154⑤ 단서(2024.2.29. 개정) 전 양도분에도 걸리므로 그 단서를 근거로 들지 않는다. */
const NOT_HOUSE_BEFORE = "용도변경일 전에는 주택이 아니었고, 거주기간은 주택에 거주한 기간만 셉니다(「소득세법 시행령」 제154조 제1항).";

export function commercialToHouseChangeDateIssue(p: {
  direction: string | undefined;
  usageChangeDate: string | undefined;
  /** 건물 취득일(토지 · 건물 취득일이 다르면 건물) */
  acquisitionDate: string | undefined;
  transferDate: string | undefined;
}): string | null {
  if (p.direction !== "commercial_to_house") return null;
  if (!p.usageChangeDate) {
    return "상가를 주택으로 바꾼 날(용도변경일)을 입력하세요 — 1세대1주택 비과세 보유기간은 이 날부터 셉니다(「소득세법 시행령」 제154조 제5항 단서).";
  }
  if (!ISO_DAY.test(p.usageChangeDate)) return "용도변경일 형식이 잘못되었습니다.";
  if (p.acquisitionDate && ISO_DAY.test(p.acquisitionDate) && p.usageChangeDate <= p.acquisitionDate) {
    return `용도변경일은 건물 취득일(${p.acquisitionDate}) 뒤여야 합니다 — 취득 때부터 주택이었으면 용도변경이 아닙니다.`;
  }
  if (p.transferDate && ISO_DAY.test(p.transferDate) && p.usageChangeDate > p.transferDate) {
    return `용도변경일은 양도일(${p.transferDate}) 이전이어야 합니다.`;
  }
  return null;
}

/**
 * SR1225-136 — 취득 때 전부 상가였던 겸용(취득 때 주택 연면적 0 · 엔진 `resolveMixedUsageChange`의 `all_commercial`)의 거주기간 상한.
 * 주택이던 기간이 용도변경일~양도일뿐이라(영 §154⑤ 단서 보유기간 · 같은 조 ① 「그 보유기간 중 거주기간」) 그보다 긴 거주는 입력 오류로 막는다 —
 * 값을 자르지 않는다. 일부가 이미 주택이던 겸용은 당초 주택분이 취득일부터라 걸지 않는다.
 * 개월은 구간과 같은 §154⑥ 초일 산입 leaf(`residenceIntervalMonths`)로 센다. ⑧은 폼 개월, ⑫는 연수 × 12(실제 개월의 하한)를 넘겨 ⑧ 통과 ⇒ ⑫ 통과를 지킨다.
 */
/**
 * SR1225-136 — 같은 겸용(취득 때 전부 상가)의 구간 입력: 용도변경일 전에 입주한 구간을 구간마다 막는다(⑧ 전용 — ⑫는 연수만 받아 날짜가 없다).
 * 합계 상한(`commercialToHouseResidenceOverflowIssue`)만으로는 용도변경일 전 거주가 합계 안에 들어가면 지나간다. 걸친 구간도 자르지 않고 막는다
 * (취득일 전 입주를 막는 `collectResidenceIntervalErrors`와 같은 방식).
 * @returns 막을 구간 번호(0부터)와 문구
 */
export function commercialToHouseIntervalIssues(p: {
  direction: string | undefined;
  usageChangeDate: string | undefined;
  acqResidentialArea: number | undefined;
  periods: ReadonlyArray<{ moveInDate: string }>;
}): { index: number; message: string }[] {
  const from = p.usageChangeDate;
  if (p.direction !== "commercial_to_house" || (p.acqResidentialArea ?? 0) > 0 || !from || !ISO_DAY.test(from)) return [];
  return p.periods.flatMap((period, index) =>
    period.moveInDate && period.moveInDate < from
      ? [{
          index,
          message:
            `거주 구간 #${index + 1}: 입주일이 용도변경일(${from})보다 빠릅니다. 취득 때 전부 상가였던 건물은 ${NOT_HOUSE_BEFORE} ` +
            "용도변경일 전 거주는 빼고 입력하거나 용도변경일을 확인하세요.",
        }]
      : [],
  );
}

export function commercialToHouseResidenceOverflowIssue(p: {
  direction: string | undefined;
  usageChangeDate: string | undefined;
  /** 취득 때 주택 연면적(㎡) — 비었거나 0이면 전부 상가 */
  acqResidentialArea: number | undefined;
  transferDate: string | undefined;
  months: number | undefined;
}): string | null {
  if (p.direction !== "commercial_to_house" || (p.acqResidentialArea ?? 0) > 0 || p.months === undefined) return null;
  const { usageChangeDate: from, transferDate: to } = p;
  if (!from || !to || !ISO_DAY.test(from) || !ISO_DAY.test(to) || from > to) return null;
  const max = residenceIntervalMonths(from, to);
  if (p.months <= max) return null;
  return (
    `거주기간: ${p.months}개월이 용도변경일(${from})부터 양도일까지의 ${max}개월을 넘습니다. 취득 때 전부 상가였던 건물은 ${NOT_HOUSE_BEFORE} ` +
    `용도변경일 전 거주를 빼고 ${max}개월 이하로 입력하거나 용도변경일을 확인하세요.`
  );
}
