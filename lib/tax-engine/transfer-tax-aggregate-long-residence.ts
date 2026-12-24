/**
 * 다건 — 장기거주 1세대1주택 기본공제 초과분(「소득세법」 §103① 단서) 배분.
 *
 * 일반분(연 250만원)을 §103② 순서로 배분한 **뒤**, 남은 그 주택의 양도소득금액에서만 뺀다. 배분 축(§103② · 입력 순서 · 파트 세율순)과 무관하다.
 * 세액 계산은 초과분을 더한 배분을 쓰고, 감면세액 산식의 C(§90① 「제103조제2항에 따른 양도소득 기본공제」)는 일반분만 쓴다(계획서 Q-10).
 */
import { GENERAL_BASIC_DEDUCTION, allocateExcessToHousing, judgeLongResidence, longResidenceExcess } from "./long-residence-basic-deduction";
import { nonHousingIncomeOf, rawNonHousingIncome, splitPartBasicUnits } from "./transfer-tax-split-part-seeds";
import { aggregateSplitContextOf } from "./transfer-tax-aggregate-group-tax";
import { parseRatesFromMap } from "./transfer-tax-helpers";
import { bucketsOfRecord } from "./transfer-tax-aggregate-reduction-per-clause";
import type { TransferTaxInput } from "./types/transfer.types";
import type { AssetRecord } from "./transfer-tax-aggregate-helpers";

/** 초과분을 받을 수 있는 자산인가 — 주택 카드와, 같은 신고에서 그 주택에 딸린 토지로 나눠 입력한 카드 */
function eligibleFlags(records: readonly AssetRecord[]): boolean[] {
  const applied = (r: AssetRecord) => r.result.longResidenceDeduction?.applied === true;
  const unitApplied = records.some((r) => r.item.oneHouseUnitRole === "house" && applied(r));
  return records.map((r) => !r.result.isExempt && (applied(r) || (unitApplied && r.item.oneHouseUnitRole === "appurtenant_land")));
}

export interface AllocatedBasic {
  /** 자산별 기본공제(초과분 포함) */
  allocatedBasic: number[];
  /** split 자산의 파트별 기본공제(초과분 포함) */
  partBasic: (number[] | undefined)[];
  /** 자산별 초과분 */
  excess: number[];
  /** split 자산의 파트별 초과분(`partBasic`에 들어 있다) */
  partExcess: (number[] | undefined)[];
}

/** @param incomes 배분 기준 소득(자산별 — 통산 · 소득금액 차감 뒤) */
export function withLongResidenceExcess(
  records: AssetRecord[],
  incomes: readonly number[],
  general: { allocatedBasic: number[]; partBasic: (number[] | undefined)[] },
  annualUsed: number,
): AllocatedBasic {
  const eligible = eligibleFlags(records);
  const excess = records.map(() => 0);
  const partExcess: (number[] | undefined)[] = records.map(() => undefined);
  if (!eligible.includes(true)) return { ...general, excess, partExcess };
  const allocatedBasic = [...general.allocatedBasic];
  const partBasic = [...general.partBasic];
  let used = annualUsed;
  const order = records.map((_, i) => i).filter((i) => eligible[i]).sort((a, b) => records[a].item.transferDate.getTime() - records[b].item.transferDate.getTime() || a - b);
  // 초과분의 연 한도는 250만원을 넘긴 기사용액으로 센다 — 일반분을 다 쓰지 않은 신고에서도 초과분끼리만 센다.
  used = Math.max(used, GENERAL_BASIC_DEDUCTION);
  // «그 주택의 양도소득금액»은 주택과 딸린 토지를 합친 한 물건의 소득이다 — 나눠 계산한 카드 · 파트의 한쪽이 차손이면 먼저 합쳐 본다.
  // 그 차손이 통산에서 다른 자산으로 갔더라도 이익이 난 쪽만 보고 초과분을 더 빼지 않는다(단건과 같은 금액이 된다).
  // 차손 카드는 결과에 판정이 없어 입력으로 같은 집인지 본다.
  const sameHouse = records.map((_, i) => i).filter((i) => eligible[i] || (records[i].income < 0 && judgeLongResidence(records[i].item as unknown as TransferTaxInput)?.applied === true));
  let houseLeft = sameHouse.reduce((s, i) => s + records[i].income - rawNonHousingIncome(records[i].income, records[i].result.splitDetail, records[i].correctedSingleInput), 0);
  /** 이 자산의 일반분 중 주택 몫을 빼고 남은 한도 */
  const capAfterGeneral = (housingGeneral: number) => {
    houseLeft -= housingGeneral;
    return Math.max(0, houseLeft);
  };
  for (const i of order) {
    const r = records[i];
    const given = partBasic[i];
    const units = given ? splitPartBasicUnits(aggregateSplitContextOf(r, incomes[i], 0, parseRatesFromMap(r.rates))) : null;
    if (given && units?.length === given.length) {
      const parts = units.map((u, k) => ({ income: u.income - given[k], rate: u.rate, housing: u.kind !== "non_business_land" }));
      const cap = capAfterGeneral(given.reduce((s, v, k) => s + (parts[k].housing ? v : 0), 0));
      const amount = Math.min(cap, longResidenceExcess({ housingIncome: parts.reduce((s, p) => s + (p.housing ? Math.max(0, p.income) : 0), 0), nonHousingIncome: 0, general: 0, used }));
      const { amounts } = allocateExcessToHousing(parts, amount);
      partBasic[i] = given.map((v, k) => v + amounts[k]);
      partExcess[i] = amounts;
      excess[i] = amount;
    } else {
      const nonHousingIncome = nonHousingIncomeOf(incomes[i], r.result.splitDetail, r.correctedSingleInput);
      const cap = capAfterGeneral(Math.max(0, allocatedBasic[i] - nonHousingIncome));
      excess[i] = Math.min(cap, longResidenceExcess({ housingIncome: incomes[i] - nonHousingIncome, nonHousingIncome, general: allocatedBasic[i], used }));
    }
    allocatedBasic[i] += excess[i];
    houseLeft -= excess[i];
    used += excess[i];
  }
  return { allocatedBasic, partBasic, excess, partExcess };
}

/**
 * 감면세액 산식(§90①)의 C — 일반분만 쓰되, 감면세액이 «산출세액 × 감면율»을 넘지 않게 한다(계획서 Q-10).
 * 과세표준(D)에는 초과분이 빠져 있어 C를 일반분만으로 두면 (B − C) ÷ D가 1을 넘을 수 있다. 넘는 만큼만 초과분을 C로 본다.
 */
export function reductionBasicWithCap(
  records: AssetRecord[],
  incomes: readonly number[],
  general: number[],
  excess: readonly number[],
  taxBase: number,
): number[] {
  if (excess.every((e) => e === 0)) return general;
  const reducible = records.map((r) => bucketsOfRecord(r).reduce((s, b) => s + b.income, 0));
  const cOf = (i: number, basic: number) => Math.min(reducible[i], Math.max(0, basic - Math.max(0, incomes[i] - reducible[i])));
  let over = records.reduce((s, _, i) => s + reducible[i] - cOf(i, general[i]), 0) - taxBase;
  return general.map((g, i) => {
    if (over <= 0 || excess[i] === 0 || reducible[i] === 0) return g;
    const c = cOf(i, g);
    const add = Math.min(over, cOf(i, g + excess[i]) - c);
    if (add <= 0) return g;
    over -= add;
    return Math.max(0, incomes[i] - reducible[i]) + c + add;
  });
}
