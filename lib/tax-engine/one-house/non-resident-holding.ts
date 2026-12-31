/**
 * 1세대1주택 보유기간 — **비거주자였던 기간은 통산하지 않는다** (판정 메뉴 입력 `nonResidentHoldingPeriod`)
 *
 * 1세대1주택은 거주자의 1세대가 대상이라(시행령 §154①), 보유기간도 거주자로서 보유한 기간만 센다 —
 * 부동산납세과-615(2014 — 영주귀국자는 국내에 주소를 둔 날부터 거주자, 보유기간은 거주자 신분 기간만 통산) ·
 * 서면인터넷방문상담4팀-1424(거주자 기간 + 귀국 후 기간 통산). 예외 — 시행령 §154⑧2호(2008.2.22. 시행본부터 실독):
 * 「비거주자가 해당 주택을 3년 이상 계속 보유하고 그 주택에서 거주한 상태로 거주자로 전환된 경우」는 통산한다.
 *
 * 통산은 기산일을 비거주 기간만큼 뒤로 미는 것으로 계산한다(취득~출국 + 귀국~양도). 취득 당시부터 비거주자였으면
 * 거주자가 된 날이 기산일이다.
 *
 * ⚠️ `transfer-tax-exemption-holding.ts`가 이 파일을 import한다 — 이 파일은 그쪽을 import하지 않는다(순환 금지).
 */
import { calculateHoldingPeriod } from "../tax-utils";
import { resolveOneHouseMinHoldingYears } from "../data/one-house-holding-residence-era";
import type { TransferTaxInput } from "../types/transfer.types";

/** §154⑧2호 「3년 이상 계속 보유」 */
const SECTION_154_8_2_HOLDING_YEARS = 3;

/**
 * I-31 · 결정 Q-23 — ⑧2호 「3년 이상 계속 보유」를 취득일부터 셌을 때(현행)만 통산이 서고, 비거주 기간만으로 세면 3년이 안 되는 입력인가.
 * 두 독법이 갈리는 좁은 경우에만 본체 반사실을 한 번 돌려 결론이 갈리면 확인 필요를 낸다(`era-undetermined.ts`).
 */
export function nonResidentThreeYearReadingsDiverge(
  input: Pick<TransferTaxInput, "nonResidentHoldingPeriod" | "acquisitionDate">,
): boolean {
  const p = input.nonResidentHoldingPeriod;
  if (!p || p.residedAtConversion !== true) return false;
  if (calculateHoldingPeriod(input.acquisitionDate, p.endDate).years < SECTION_154_8_2_HOLDING_YEARS) return false;
  const from = p.startDate && p.startDate > input.acquisitionDate ? p.startDate : input.acquisitionDate;
  return calculateHoldingPeriod(from, p.endDate).years < SECTION_154_8_2_HOLDING_YEARS;
}

/** §154⑧2호로 비거주 기간을 통산받는 주택인가 — 통산(기산일)과 보유요건 3년(§154① 괄호)이 같은 술어를 쓴다. */
function isNonResidentPeriodAggregated(input: Pick<TransferTaxInput, "nonResidentHoldingPeriod" | "acquisitionDate">): boolean {
  const p = input.nonResidentHoldingPeriod;
  return p?.residedAtConversion === true && calculateHoldingPeriod(input.acquisitionDate, p.endDate).years >= SECTION_154_8_2_HOLDING_YEARS;
}

export type HoldingYearsInput = Pick<TransferTaxInput, "nonResidentHoldingPeriod" | "acquisitionDate" | "transferDate">;

/**
 * §154① 보유요건 연수 — 「2년(제8항제2호에 해당하는 거주자의 주택인 경우는 3년)」. 양도일 연혁 위에 ⑧2호 3년을 얹는다.
 * 통산이 서면 총보유는 3년 이상이지만, 주택 외 용도 기간 제외·재기산을 거치면 3년에 못 미칠 수 있다.
 */
export function requiredOneHouseHoldingYears(input: HoldingYearsInput, ruleYears: number): number {
  const years = resolveOneHouseMinHoldingYears(input.transferDate, ruleYears);
  return isNonResidentPeriodAggregated(input) ? Math.max(SECTION_154_8_2_HOLDING_YEARS, years) : years;
}

export function excludeNonResidentHoldingPeriod(
  input: Pick<TransferTaxInput, "nonResidentHoldingPeriod" | "acquisitionDate">,
  baseStart: Date,
): Date {
  const p = input.nonResidentHoldingPeriod;
  if (!p) return baseStart;
  if (isNonResidentPeriodAggregated(input)) return baseStart;
  const from = p.startDate && p.startDate > baseStart ? p.startDate : baseStart;
  if (p.endDate <= from) return baseStart;
  return new Date(baseStart.getTime() + (p.endDate.getTime() - from.getTime()));
}
