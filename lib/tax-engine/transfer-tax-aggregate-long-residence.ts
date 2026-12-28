/**
 * 다건 — 장기거주 1세대1주택 기본공제 초과분(「소득세법」 §103① 단서) 배분.
 *
 * 일반분(연 250만원)을 §103② 순서로 배분한 **뒤**, 남은 그 주택의 양도소득금액에서만 뺀다. 배분 축(§103② · 입력 순서 · 파트 세율순)과 무관하다.
 * 세액 계산은 초과분을 더한 배분을 쓰고, 감면세액 산식의 C(§90① 「제103조제2항에 따른 양도소득 기본공제」)는 일반분만 쓴다(계획서 Q-10).
 */
import { GENERAL_BASIC_DEDUCTION, allocateExcessToHousing, judgeLongResidence, longResidenceExcess } from "./long-residence-basic-deduction";
import { excludedGainIncome, longResidenceOutcome, scaledPart, type LongResidenceOutcome, type LongResidenceVerdict } from "./long-residence-basic-deduction";
import { excludedLandIncomeOf, housingIncomeOfPart, nonHousingIncomeOf, rawNonHousingIncome, splitPartBasicUnits } from "./transfer-tax-split-part-seeds";
import { appurtenantCardExemptExcluded } from "./transfer-tax-appurtenant-land";
import { aggregateSplitContextOf } from "./transfer-tax-aggregate-group-tax";
import { parseRatesFromMap } from "./transfer-tax-helpers";
import { aptIncomeBesideSettlement, settlementPartIncome } from "./transfer-tax-redevelopment-settlement";
import { toHouseVerdict } from "./transfer-tax-one-house-unit";
import { longResidenceNotices, mergeAmendment2027Notices, type Amendment2027Notice } from "./data/amendment-2027-notice";
import { labeledReliefNotices } from "./transfer-surcharge-relief";
import { aggregateFarmingLimitRemainderNotices, isExpropriationWithFarming } from "./farming-limit-remainder-notice";
import { aggregateReductions, type AggregateReductionArgs } from "./transfer-tax-aggregate-reduction-step";
import { reducibleAfterLossOf } from "./transfer-tax-aggregate-reducible-loss-share";
import { bucketsOfRecord } from "./transfer-tax-aggregate-reduction-per-clause";
import type { TransferTaxInput } from "./types/transfer.types";
import type { AssetRecord, LossOffsetOutput } from "./transfer-tax-aggregate-helpers";
import type { ReductionBreakdownEntry } from "./types/transfer-aggregate.types";

/**
 * 부수토지를 따로 입력한 물건의 주택 카드 판정 — 양도차익이 없는 카드는 결과에 판정이 없어 입력으로 본다(토지 카드에 소득이 남을 수 있다).
 * 카드에는 주택분 가액만 있으므로 30억원은 딸린 토지 카드까지 합쳐 본다.
 */
function unitHouseVerdict(records: readonly AssetRecord[]): LongResidenceVerdict | undefined {
  const house = records.find((r) => r.item.oneHouseUnitRole === "house" && !r.result.isExempt);
  if (!house) return undefined;
  const ownSalePrice = records.reduce((s, r) => s + (r.item.oneHouseUnitRole ? r.item.transferPrice : 0), 0);
  return house.result.longResidenceDeduction ?? judgeLongResidence({ ...(house.item as unknown as TransferTaxInput), ownSalePrice });
}

/** 입력으로 본 판정이 적용인 카드인가 — 겸용주택 지분 카드의 «판정하지 않음»(`unjudged`)은 그 지분만 보고 실은 것이라 빼고 본다. */
function isSameHouseByInput(r: AssetRecord): boolean {
  const item = r.item as unknown as TransferTaxInput;
  return judgeLongResidence(item.longResidenceCard ? { ...item, longResidenceCard: { ...item.longResidenceCard, unjudged: undefined } } : item)?.applied === true;
}

/**
 * 초과분을 받을 수 있는 자산인가 — 주택 카드와, 같은 신고에서 그 주택에 딸린 토지로 나눠 입력한 카드.
 * 겸용주택을 지분으로 나눠 신고하면 지분마다 물건 하나로 계산해, 주택분에 소득이 없는 지분은 판정하지 않는다(`unjudged`). 다른 지분이 판정된 신고에서는 그 지분도 같은 집이다 —
 * 빼놓으면 그 지분의 차손이 «그 주택의 소득»에서 빠지고, 주택분 소득이 0원을 지나는 순간 세액이 끊긴다.
 */
function eligibleFlags(records: readonly AssetRecord[]): boolean[] {
  const applied = (r: AssetRecord) => r.result.longResidenceDeduction?.applied === true;
  const unitApplied = unitHouseVerdict(records)?.applied === true;
  const anyApplied = records.some(applied);
  const byUnit = (r: AssetRecord) =>
    (unitApplied && r.item.oneHouseUnitRole === "appurtenant_land") || (anyApplied && r.item.longResidenceCard?.unjudged === true && isSameHouseByInput(r));
  return records.map((r) => !r.result.isExempt && !isExcludedLandCard(r, records) && (applied(r) || byUnit(r)));
}

/** 비과세 보유요건을 채우지 못해 비과세에서 빠진 토지만 담은 카드인가 — 부수토지로 나눠 입력한 카드와 겸용주택 토지 카드. 소득 전부가 «그 주택의 소득»이 아니다. */
const isExcludedLandCard = (r: AssetRecord, records: readonly AssetRecord[]): boolean =>
  r.item.longResidenceCard?.excludedLand === true || appurtenantCardExemptExcluded(withHouseVerdict(r, records));

/** 지분 · 부담부증여가 섞여 한 물건으로 묶지 못한 신고(`resolveOneHouseUnit`)의 토지 카드에는 주택 카드의 판정이 실려 있지 않다 — 같은 함수로 만들어 취득일을 견준다. */
function withHouseVerdict(r: AssetRecord, records: readonly AssetRecord[]): TransferTaxInput {
  const item = r.item as unknown as TransferTaxInput;
  const house = item.oneHouseUnitRole === "appurtenant_land" && !item.appurtenantHouseVerdict ? records.find((x) => x.item.oneHouseUnitRole === "house") : undefined;
  return house ? { ...item, appurtenantHouseVerdict: toHouseVerdict(house.item, house.result) } : item;
}

/** 겸용주택 토지 카드 소득 중 증축으로 늘어난 토지의 몫 — 겸용 엔진이 카드에 실은 양도차익(`houseExtensionLandShare`)에서 구한다. 이 카드에는 `splitDetail`이 없다. */
const extensionShareOf = (r: AssetRecord, income: number): number =>
  scaledPart(excludedGainIncome(r.taxableGain, r.lthd, r.item.houseExtensionLandShare ?? 0), r.income, income);

/** 비과세 보유요건을 채우지 못한 토지의 소득 — 고지용 */
const excludedLandOf = (r: AssetRecord, income: number, records: readonly AssetRecord[]): number =>
  isExcludedLandCard(r, records) ? Math.max(0, income) : excludedLandIncomeOf(income, r.result.splitDetail, r.correctedSingleInput) + extensionShareOf(r, income);

/** 자산 소득 중 재개발 청산금 수령분의 몫 — 단건(`transfer-tax-redevelopment.ts`)과 같은 규칙이다. 재개발 자산에는 `splitDetail`이 없어 배율 초과 토지 몫과 겹치지 않는다. */
const settlementOf = (r: AssetRecord, income: number) => settlementPartIncome(r.item.redevelopment, r.result.redevelopmentDetail, income);
/** 배율 초과 토지 · 비과세에서 빠진 토지 밖에서 온 «그 주택의 소득»이 아닌 몫 */
const otherNonHousingOf = (r: AssetRecord, income: number) => settlementOf(r, income) + extensionShareOf(r, income);

/**
 * 초과분을 받을 카드가 없는 신고의 사유 — 주택 카드가 차손이거나 소득이 0이고 딸린 토지 카드에만 소득이 남은 물건이다. 한 장으로 입력한 주택과 같은 사유를 싣는다.
 * 겸용주택은 토지 카드의 판정을, 부수토지를 따로 입력한 물건은 주택 카드의 판정을 읽는다.
 */
function outcomeWithoutHouseIncome(records: readonly AssetRecord[], incomes: readonly number[], general: readonly number[], used: number): LongResidenceOutcome | undefined {
  const lands = records.map((_, i) => i).filter((i) => incomes[i] > 0 && (isExcludedLandCard(records[i], records) || records[i].item.oneHouseUnitRole === "appurtenant_land"));
  if (lands.length === 0) return undefined;
  const verdict = lands.map((i) => records[i].result.longResidenceDeduction).find((v) => v) ?? unitHouseVerdict(records);
  const excluded = lands.filter((i) => isExcludedLandCard(records[i], records));
  return verdict && longResidenceOutcome(verdict, { amount: 0, excludedLandIncome: excluded.reduce((s, i) => s + incomes[i], 0), general: excluded.reduce((s, i) => s + general[i], 0), used });
}

/** 한 주택을 나눠 취득해 모두 양도한 지분 중 본인 거주만으로는 10년이 되지 않는 카드인가 */
const isShortResidenceShare = (r: AssetRecord): boolean =>
  r.item.soleSplitAcquisition === true && r.result.longResidenceDeduction?.reasons.includes("residence_period") === true;

/** 이 신고의 감면 계산 입력과 통산 결과 — 감면만 바꿔 다시 계산할 때 쓴다 */
type FilingReductionArgs = Omit<AggregateReductionArgs, "assetRecords" | "steps" | "warnings"> & Pick<LossOffsetOutput, "incomeAfterOffset" | "partIncomeAfterOffset">;

/** 두 감면의 요건을 채워 §77을 적용한 자산에 자경농지 감면을 대신 적용했을 때의 유형별 감면 */
function breakdownWithFarming(records: readonly AssetRecord[], args: FilingReductionArgs): ReductionBreakdownEntry[] {
  const swapped = records.map((r): AssetRecord => {
    if (!isExpropriationWithFarming(r.result)) return r;
    const { reducibleIncome } = r.result.selfFarmingReductionDetail!;
    return { ...r, result: { ...r.result, reductionTypeApplied: "self_farming", reducibleIncome, reducibleIncomeBuckets: undefined, aggregateReductionRate: undefined } };
  });
  const afterLoss = reducibleAfterLossOf(swapped, args);
  const assetRecords = swapped.map((r, i) => ({ ...r, reducibleAfterLoss: afterLoss[i] }));
  return aggregateReductions({ ...args, assetRecords, steps: [], warnings: [] }).reductionBreakdown;
}

/**
 * 신고 전체의 개정 고지 — 자산별 고지에 장기거주 기본공제의 결론을 더한다. 다른 지분에서 초과분을 뺐으면 그 결론의 고지가 빼지 않은 지분도 함께 적으므로
 * 그 지분의 «250만원으로 계산했다» 고지는 싣지 않는다. 다른 주택의 사유는 남긴다.
 */
export function aggregateLawChangeNotices(
  records: readonly AssetRecord[],
  outcome: LongResidenceOutcome | undefined,
  hasTaxCreditReduction: boolean,
  reductionBreakdown: readonly ReductionBreakdownEntry[],
  reductionArgs: FilingReductionArgs,
): Amendment2027Notice[] | undefined {
  const own = labeledReliefNotices(records);
  const farming = aggregateFarmingLimitRemainderNotices(
    records, reductionBreakdown, () => breakdownWithFarming(records, reductionArgs), reductionArgs.taxYear, reductionArgs.priorReductionUsage,
  );
  if (!outcome) return mergeAmendment2027Notices([...own, farming]);
  const kept = outcome.shortResidenceShares ? own.map((list, i) => (isShortResidenceShare(records[i]) ? list?.filter((n) => n.id !== "basic_deduction") : list)) : own;
  return mergeAmendment2027Notices([...kept, farming, longResidenceNotices(outcome, hasTaxCreditReduction)]);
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
  /** 신고 전체의 판정 — 요건을 모두 갖춘 주택이 있거나, 그 사유를 실을 카드가 없을 때만 */
  outcome?: LongResidenceOutcome;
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
  if (!eligible.includes(true)) return { ...general, excess, partExcess, outcome: outcomeWithoutHouseIncome(records, incomes, general.allocatedBasic, annualUsed) };
  const allocatedBasic = [...general.allocatedBasic];
  const partBasic = [...general.partBasic];
  let used = annualUsed;
  const order = records.map((_, i) => i).filter((i) => eligible[i]).sort((a, b) => records[a].item.transferDate.getTime() - records[b].item.transferDate.getTime() || a - b);
  // 초과분의 연 한도는 250만원을 넘긴 기사용액으로 센다 — 일반분을 다 쓰지 않은 신고에서도 초과분끼리만 센다.
  used = Math.max(used, GENERAL_BASIC_DEDUCTION);
  // «그 주택의 양도소득금액»은 주택과 딸린 토지를 합친 한 물건의 소득이다 — 나눠 계산한 카드 · 파트의 한쪽이 차손이면 먼저 합쳐 본다.
  // 그 차손이 통산에서 다른 자산으로 갔더라도 이익이 난 쪽만 보고 초과분을 더 빼지 않는다(단건과 같은 금액이 된다).
  // 차손 카드는 결과에 판정이 없어 입력으로 같은 집인지 본다.
  const sameHouse = records.map((_, i) => i).filter((i) => eligible[i] || (records[i].income < 0 && isSameHouseByInput(records[i])));
  const houseIncomeOf = (r: AssetRecord): number =>
    aptIncomeBesideSettlement(r.item.redevelopment, r.result.redevelopmentDetail) ??
    r.income - rawNonHousingIncome(r.income, r.result.splitDetail, r.correctedSingleInput) - extensionShareOf(r, r.income);
  let houseLeft = sameHouse.reduce((s, i) => s + houseIncomeOf(records[i]), 0);
  /** 이 자산의 일반분 중 주택 몫을 빼고 남은 한도 */
  const capAfterGeneral = (housingGeneral: number) => {
    houseLeft -= housingGeneral;
    return Math.max(0, houseLeft);
  };
  for (const i of order) {
    const r = records[i];
    const given = partBasic[i];
    const units = splitPartBasicUnits(aggregateSplitContextOf(r, incomes[i], 0, parseRatesFromMap(r.rates)));
    // 단건(`transfer-tax-income-steps.ts`)이 쓰는, 자산 안 파트 통산 **전**의 주택 아닌 몫. 주택 몫 한도(`houseLeft`)는 건물 차손을 이미 뺀 값이라
    // 통산 뒤 파트 소득으로만 일반분의 자리를 정하면 같은 차손을 두 번 뺀다 — 한도에서 빼는 일반분은 두 자 중 작은 쪽이다.
    const nettedNonHousing = nonHousingIncomeOf(incomes[i], r.result.splitDetail, r.correctedSingleInput) + otherNonHousingOf(r, incomes[i]);
    if (given && units?.length === given.length) {
      // 파트가 받은 일반분은 그 파트의 주택이 아닌 소득에서 먼저 빠진 것으로 본다.
      const parts = units.map((u, k) => {
        const housing = housingIncomeOfPart(u, r.result.splitDetail);
        const general = Math.min(housing, Math.max(0, given[k] - (u.income - housing)));
        return { housing: housing - general, general, rate: u.rate };
      });
      const cap = capAfterGeneral(Math.min(parts.reduce((s, p) => s + p.general, 0), Math.max(0, allocatedBasic[i] - nettedNonHousing)));
      const amount = Math.min(cap, longResidenceExcess({ housingIncome: parts.reduce((s, p) => s + p.housing, 0), nonHousingIncome: 0, general: 0, used }));
      const { amounts } = allocateExcessToHousing(parts, amount);
      partBasic[i] = given.map((v, k) => v + amounts[k]);
      partExcess[i] = amounts;
      excess[i] = amount;
    } else {
      // 일반분을 자산 한 행으로 배분했어도 차손은 같은 세율 파트부터 통산돼 있다(영 §167의2①) — 파트가 있으면 통산 뒤 파트 소득으로 센다.
      const nonHousingIncome = units
        ? incomes[i] - units.reduce((s, u) => s + housingIncomeOfPart(u, r.result.splitDetail), 0)
        : nettedNonHousing;
      const cap = capAfterGeneral(Math.max(0, allocatedBasic[i] - Math.max(nonHousingIncome, nettedNonHousing)));
      excess[i] = Math.min(cap, longResidenceExcess({ housingIncome: incomes[i] - nonHousingIncome, nonHousingIncome, general: allocatedBasic[i], used }));
    }
    allocatedBasic[i] += excess[i];
    houseLeft -= excess[i];
    used += excess[i];
  }
  const excluded = records.map((r, i) => ({ r, i })).filter(({ r, i }) => sameHouse.includes(i) || isExcludedLandCard(r, records));
  const outcome = longResidenceOutcome(
    { applied: true, reasons: [] },
    {
      amount: excess.reduce((s, v) => s + v, 0),
      excludedLandIncome: excluded.reduce((s, { r, i }) => s + excludedLandOf(r, incomes[i], records), 0),
      general: excluded.reduce((s, { i }) => s + general.allocatedBasic[i], 0),
      used: annualUsed,
    },
  );
  const shortShares = records.filter(isShortResidenceShare).map((r) => r.item.propertyLabel ?? "");
  return { allocatedBasic, partBasic, excess, partExcess, outcome: outcome.amount && shortShares.length > 0 ? { ...outcome, shortResidenceShares: [...new Set(shortShares)] } : outcome };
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
