/**
 * 배우자 실제 상속액(상증법 §19①) 자동 계산 — 협의분할이 하나라도 있을 때.
 *
 *   실제 상속액 = max(0, 배우자에게 나눈 (재산 − 공과금·채무 − 비과세·불산입)
 *                      + 아직 나누지 않은 (재산 − 공과금·채무 − 비과세·불산입) × 배우자 법정상속분)
 *
 * - 뺄 항목은 집행기준 19-17-1: 추정상속재산·사전증여는 재산에 넣지 않고, 장례비는 빼지 않는다.
 * - 나누지 않은 금전채무를 법정상속분으로 보는 것: 대법원 97다8809 · 조심 2024서5679(2026.1.23. — 배우자 승계채무).
 * - 담보채무 자동공제분은 그 재산을 나눈 비율을 따른다(`deriveCollateralDebts` — 상속인별 배부표와 같다).
 * - 나누지 않은 몫은 순액으로 모아 한 번만 곱한다. 항목마다 곱하면 원 미만 처리로 분할이 없을 때의
 *   기본값(`computeDefaultSpouseActualAmount`)과 몇 원 달라진다. 배부표 배우자 몫과는 몇 원 다를 수 있다.
 * - 나눈 것이 하나도 없으면 undefined — 기본값 함수가 맡는다.
 *
 * 계획서: docs/00-pm/inheritance-spouse-actual-split.plan.md
 */
import type {
  DebtItem,
  DerivedCollateralDebt,
  EstateItem,
  ExemptionCheckedItem,
  Heir,
  HeirAllocation,
  InheritanceTaxInput,
} from "../types/inheritance-gift.types";
import type { SpouseActualAmountTable } from "../types/inheritance-deduction-detail.types";
import { computeLegalShares } from "../inheritance-legal-share";
import { computeBequestAmounts } from "./section24-bequest";
import { SPOUSE_MIN } from "./inheritance-deduction-items";
import { scaleMapToTotal } from "../inheritance-allocation-deductions";
import { aggregatePerHeirAmounts } from "../inheritance-per-heir-amounts";
import { unassignedDebtRule } from "../inheritance-unassigned-debt";
import { safeMultiplyThenDivide } from "../tax-utils";
import type { runEstateValuationSteps } from "../inheritance-tax-estate-steps";

export interface SpouseActualSplitArgs {
  heirs: Heir[];
  estateItems: EstateItem[];
  /** 자산 id → 평가액 (나누지 않은 자산에만 쓴다) */
  valuatedAmountById: Map<string, number>;
  /** 채무 명세 — 장례비는 여기서 거른다 */
  debtItems: DebtItem[] | undefined;
  /** 담보채무 자동공제분 (`deriveCollateralDebts`) */
  collateralDebts: DerivedCollateralDebt[];
  /** 공과금·채무 합계 칸 (채무 명세가 있으면 0 — 엔진 STEP 3과 같은 조건) */
  aggregateDebt: number;
  /** 비과세·불산입 항목 (구 §12 2호 문화재 포함) */
  exemptionItems: ExemptionCheckedItem[];
  /** ruleId → 인정 비과세액 (한도를 넘어 과세되는 금액 제외) */
  recognizedExemptByRuleId: Map<string, number>;
  /** 금액만 직접 넣은 유증 — §19① B에서 자산 배분으로 도출한 유증을 뺀 나머지(나누지 않은 재산에서 나간 것으로 본다) */
  legateeFromUndivided: number;
  /**
   * 법정상속인이 없는 신고(배우자도 상속포기)에서 배우자가 맡는 공과금·채무 — 부담할 사람을 정하지 않은 몫까지 배부표와 같은 금액.
   * 법정상속분이 0이라 아래 산식만으로는 정하지 않은 채무가 하나도 빠지지 않는다.
   */
  spouseDebtWithoutLegalHeirs?: number;
}

/** 엔진 STEP 1~5 산출물 → 인자. 본 계산과 4단계 제안(`suggestSpouseActualAmount`)이 함께 쓴다 */
export function spouseSplitArgsFrom(
  input: Pick<InheritanceTaxInput, "heirs" | "estateItems" | "debtItems" | "exemptions" | "decedentType" | "presumedItems">,
  estate: ReturnType<typeof runEstateValuationSteps>,
  /** §19① B (직접 입력 우선) */
  legateeNonHeir: number,
): SpouseActualSplitArgs {
  const spouseDebt = spouseDebtWithoutLegalHeirs(input, estate);
  return {
    ...(spouseDebt !== undefined ? { spouseDebtWithoutLegalHeirs: spouseDebt } : {}),
    heirs: input.heirs,
    estateItems: input.estateItems,
    valuatedAmountById: new Map(estate.valuationResults.map((v) => [v.estateItemId, v.valuatedAmount])),
    debtItems: input.debtItems,
    collateralDebts: estate.collateralDebts,
    aggregateDebt: estate.legacyAggregateDebts,
    exemptionItems: [...(input.exemptions ?? []), ...estate.legacyCulturalNonTaxable.exemptionItems],
    recognizedExemptByRuleId: new Map(
      (estate.exemptionDetail?.itemResults ?? []).map((r) => [r.ruleId, r.exemptAmount]),
    ),
    legateeFromUndivided: Math.max(0, legateeNonHeir - computeBequestAmounts(input, estate).nonHeirForSpouse),
  };
}

function spouseDebtWithoutLegalHeirs(
  input: Parameters<typeof spouseSplitArgsFrom>[0],
  estate: ReturnType<typeof runEstateValuationSteps>,
): number | undefined {
  const spouse = input.heirs.find((h) => h.relation === "spouse");
  if (!spouse) return undefined;
  const rule = unassignedDebtRule(input.heirs, input.estateItems, estate.cutoffFilteredGifts);
  if (rule === "legal_share" || rule === "corporate_bequest") return undefined;
  const { debts } = aggregatePerHeirAmounts(input, estate);
  return [debts.debtPrincipalByHeir, debts.publicChargeByHeir, debts.aggregateDebtByHeir].reduce((s, m) => s + (m.get(spouse.id) ?? 0), 0);
}

type Allocs = HeirAllocation[] | undefined;
const isDivided = (allocs: Allocs): allocs is HeirAllocation[] => allocs !== undefined && allocs.length > 0;

/** 배우자가 없거나 나눈 것이 하나도 없으면 undefined */
export function computeSpouseActualBySplit(
  args: SpouseActualSplitArgs,
): SpouseActualAmountTable | undefined {
  const spouse = args.heirs.find((h) => h.relation === "spouse");
  if (!spouse) return undefined;

  const debts = [
    ...(args.debtItems ?? []).filter((d) => d.category !== "funeral"),
    ...args.collateralDebts,
  ];
  const exemptions = args.exemptionItems
    .map((ex) => ({ ...ex, recognized: args.recognizedExemptByRuleId.get(ex.ruleId) ?? 0 }))
    .filter((ex) => ex.recognized > 0);
  if (![...args.estateItems, ...debts, ...exemptions].some((x) => isDivided(x.heirAllocations))) {
    return undefined;
  }

  const spousePart = (allocs: HeirAllocation[]) =>
    allocs.reduce((s, a) => s + (a.heirId === spouse.id ? a.amount : 0), 0);

  let spouseEstateValue = 0;
  let undividedEstate = 0;
  for (const it of args.estateItems) {
    if (isDivided(it.heirAllocations)) spouseEstateValue += spousePart(it.heirAllocations);
    else undividedEstate += args.valuatedAmountById.get(it.id) ?? 0;
  }
  const legateeDeducted = Math.min(undividedEstate, args.legateeFromUndivided);

  let spouseDebtDeducted = 0;
  let undividedDebt = args.aggregateDebt;
  for (const d of debts) {
    if (isDivided(d.heirAllocations)) spouseDebtDeducted += spousePart(d.heirAllocations);
    else undividedDebt += d.amount;
  }
  if (args.spouseDebtWithoutLegalHeirs !== undefined) {
    spouseDebtDeducted = args.spouseDebtWithoutLegalHeirs;
    undividedDebt = 0;
  }

  let spouseExemptDeducted = 0;
  let undividedExempt = 0;
  for (const ex of exemptions) {
    if (isDivided(ex.heirAllocations)) {
      const claimed = new Map(ex.heirAllocations.map((a) => [a.heirId, a.amount]));
      spouseExemptDeducted += scaleMapToTotal(claimed, ex.recognized).get(spouse.id) ?? 0;
    } else {
      undividedExempt += ex.recognized;
    }
  }

  // 비율은 상속포기자를 뺀 실제 상속인 기준 — 포기 전 비율(§19①1호 D)은 한도에만 쓴다
  const legal = computeLegalShares(args.heirs);
  const numerator = legal.shares.find((s) => s.heirId === spouse.id)?.numerator ?? 0;
  const undividedNet = undividedEstate - legateeDeducted - undividedDebt - undividedExempt;
  const spouseShare =
    Math.sign(undividedNet) *
      safeMultiplyThenDivide(Math.abs(undividedNet), numerator, legal.denominator) || 0; // −0 → 0
  const hasUndivided = undividedEstate > 0 || undividedDebt > 0 || undividedExempt > 0;

  return {
    spouseEstateValue,
    spouseDebtDeducted,
    spouseExemptDeducted,
    ...(hasUndivided
      ? {
          undivided: {
            estateValue: undividedEstate,
            legateeDeducted,
            debt: undividedDebt,
            exempt: undividedExempt,
            spouseRatio: numerator / legal.denominator,
            spouseShare,
          },
        }
      : {}),
    actualAmount: Math.max(
      0,
      spouseEstateValue - spouseDebtDeducted - spouseExemptDeducted + spouseShare,
    ),
  };
}

/**
 * 배우자가 받을 수 있는 재산의 최대 — 배우자 몫(맡은 채무·비과세를 뺀) + 나누지 않은 재산.
 * 나누지 않은 채무·비과세와 담보채무 자동공제분은 누가 맡는지에 따라 달라져 빼지 않는다.
 */
export function spouseReceivableMax(args: SpouseActualSplitArgs, estateValue: number): number {
  // 상속을 포기한 배우자는 나누지 않은 재산을 받지 못한다 — 유증·보험금처럼 본인에게 배분된 것만
  const takesUndivided = isSharingSpouse(args.heirs);
  const table = computeSpouseActualBySplit({ ...args, collateralDebts: [], spouseDebtWithoutLegalHeirs: undefined });
  if (!table) return takesUndivided ? Math.max(0, estateValue - args.legateeFromUndivided) : 0;
  const u = takesUndivided ? table.undivided : undefined;
  return Math.max(
    0,
    table.spouseEstateValue - table.spouseDebtDeducted - table.spouseExemptDeducted +
      (u ? u.estateValue - u.legateeDeducted : 0),
  );
}

/** 배우자가 법정상속분을 가지는가 — 상속포기(`isHeir: false`)면 false */
function isSharingSpouse(heirs: Heir[]): boolean {
  const id = heirs.find((h) => h.relation === "spouse")?.id;
  return computeLegalShares(heirs).shares.some((s) => s.heirId === id && s.numerator > 0);
}

/** 협의분할이 있을 때 배우자가 받을 수 있는 재산에서 공과금·채무·비과세를 모두 뺀 금액 */
export function spouseReceivableNet(table: SpouseActualAmountTable): number {
  const u = table.undivided && table.undivided.spouseRatio > 0 ? table.undivided : undefined;
  return Math.max(
    0,
    table.spouseEstateValue - table.spouseDebtDeducted - table.spouseExemptDeducted +
      (u ? u.estateValue - u.legateeDeducted - u.debt - u.exempt : 0),
  );
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

const UNDIVIDED_DEBT_NOTE =
  "나누지 않은 금전채무를 법정상속분으로 본 결정례(조심 2024서5679, 2026.1.23.)가 있지만, 공과금과 임대보증금은 실제로 맡은 사람에 따라 달라질 수 있습니다(확인 필요).";
const HOW_TO_CORRECT = "실제와 다르면 받은 사람을 고르거나 「배우자 실제 상속액」을 직접 입력하세요.";

/** 자동값이 가정으로 정한 부분 — 4단계 안내와 결과 「주의 사항」이 같은 문장을 쓴다 */
export function spouseActualAssumptionNotices(
  table: SpouseActualAmountTable,
  args: Pick<SpouseActualSplitArgs, "estateItems" | "collateralDebts">,
): string[] {
  const notices: string[] = [];
  const u = table.undivided;
  if (u) {
    const parts = [
      ...(u.estateValue > 0
        ? [`재산 ${won(u.estateValue)}${u.legateeDeducted > 0 ? `(상속인 외 유증 ${won(u.legateeDeducted)}을 뺀 금액을 나눔)` : ""}`]
        : []),
      ...(u.debt > 0 ? [`공과금·채무 ${won(u.debt)}`] : []),
      ...(u.exempt > 0 ? [`비과세·불산입 재산 ${won(u.exempt)}`] : []),
    ];
    const deemed = args.estateItems.some((i) => i.deemedCategory && !isDivided(i.heirAllocations));
    notices.push(
      [
        `받은 사람을 고르지 않은 ${parts.join(", ")}은 법정상속분으로 나눈 것으로 계산했습니다.`,
        HOW_TO_CORRECT,
        ...(deemed ? ["보험금·퇴직금·신탁은 수익자를 받은 사람으로 고르세요."] : []),
        ...(u.debt > 0 ? [UNDIVIDED_DEBT_NOTE] : []),
      ].join(" "),
    );
  }
  if (args.collateralDebts.some((d) => isDivided(d.heirAllocations))) {
    notices.push(
      "담보채무 자동공제분은 그 재산을 받은 사람이 맡은 것으로 계산했습니다. 자녀가 받은 부동산의 담보채무를 배우자의 법정상속분만큼 배우자 채무로 본 결정례(조심 2024서5679, 2026.1.23.)가 있으므로, 그렇게 계산하려면 「배우자 실제 상속액」을 직접 입력하세요(확인 필요).",
    );
  }
  return notices;
}

/** 나눈 것이 하나도 없을 때(기본값) — 공과금·채무가 있으면 같은 「확인 필요」를 알린다 */
export function spouseDefaultDebtNotices(debt: number): string[] {
  if (debt <= 0) return [];
  return [
    `공과금·채무 ${won(debt)}은 법정상속분으로 나눈 것으로 계산했습니다. ${HOW_TO_CORRECT} ${UNDIVIDED_DEBT_NOTE}`,
  ];
}

/** 직접 입력이 공과금·채무·비과세를 뺀 금액(과 §19④ 5억)보다 크면 알린다 — 값은 깎지 않는다 */
export function spouseTypedOverNetNotice(typed: number, net: number): string[] {
  if (typed <= Math.max(net, SPOUSE_MIN)) return [];
  return [
    `직접 입력한 ${won(typed)}이 배우자가 받은 재산과 나누지 않은 재산에서 공과금·채무·비과세를 뺀 금액 ${won(net)}보다 큽니다. 채무·비과세 재산을 실제로 다른 상속인이 맡거나 받았다면 그 항목에서 받은 사람을 고르세요(담보채무 자동공제분은 그 재산을 받은 사람 몫으로 계산합니다).`,
  ];
}
