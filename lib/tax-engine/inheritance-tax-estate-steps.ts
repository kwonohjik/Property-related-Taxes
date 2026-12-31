/**
 * 상속세 — **STEP 1~5**: 재산 평가 · 비과세 · §14 차감 · §15 추정상속재산 · §13 사전증여 합산 ·
 * 상속세 과세가액.
 *
 * `inheritance-tax.ts`의 `calcInheritanceTax`(772줄 단일 함수)에서 분리했다(800줄 정책).
 * 입력이 **누적 배열 3개 + `preGifts`** 뿐이라 이음매가 좁고, 호출부가 구조분해로 받으므로
 * **하류 참조가 하나도 바뀌지 않는다** — 무동작 리팩터임을 그 형태가 보장한다.
 *
 * ⚠️ `allBreakdown`·`allLaws`·`allWarnings`는 **호출부 컬렉션을 그대로 받아 push/add**한다
 *    (반환하지 않는다) — 종전 순서를 지키기 위함이다.
 */
import { INH } from "./legal-codes";
import { EXEMPTION } from "./legal-codes";
import type { InheritanceTaxInput, CalculationStep } from "./types/inheritance-gift.types";
import type { DebtItem } from "./types/inheritance-gift.types";
import { evaluateAllEstateItems } from "./property-valuation";
import { evaluateExemptions } from "./exemption-evaluator";
import { buildLegacyCulturalNonTaxable } from "./inheritance-legacy-cultural-nontaxable";
import { mergeLegacyCulturalIntoExemption } from "./inheritance-legacy-cultural-nontaxable";
import {
  aggregatePriorGiftsForInheritance,
  isWithin13Cutoff,
  calcFuneralExpenseDeduction,
  isFuneralBonganSeparateEra,
} from "./inheritance-gift-common";
import { evaluatePresumedInheritance } from "./presumed-inheritance";
import { deriveCollateralDebts, sumCollateralDebt, excludedLeaseCollateralTotal } from "./inheritance-collateral-debt";
import { toCollateralDebtItems } from "./inheritance-collateral-debt";
import { computeInheritanceTaxableValue } from "./inheritance-debt-excess";
import { isDebtExcessStatutoryEra } from "./inheritance-debt-excess";
import { debtExcessBasisNotice } from "./inheritance-debt-excess";

/**
 * 비거주자 §14② 차감 대상이 아닌 입력 채무인지 — 무담보 일반채무(financial·personal). 국내사업장 장부채무(§14②3호)로
 * 표시한 것은 뺀다(`isDomesticBusinessDebt`).
 * 공과금(tax, §14②1호)은 차감, 장례비(funeral)는 금액 단계에서 0으로 처리(§14②에 장례비 호 없음).
 * 담보채무(§14②2호)는 이 입력이 아니라 담보채무 자동공제(collateral)로 따로 들어온다.
 * STEP 3 과세가액 차감과 상속인별 배부(calcHeirAllocation)가 같은 기준을 쓰도록 단일 판정.
 */
export function isNonResidentExcludedDebt(di: DebtItem): boolean {
  return di.category !== "tax" && di.category !== "funeral" && !di.isDomesticBusinessDebt;
}

/** 상속인별로 나눌 채무 명세 — 비거주자의 무담보 채무를 빼고 담보채무 자동공제분을 더한다(배부표·§24 1호 공용) */
export function allocationDebtItems(
  input: Pick<InheritanceTaxInput, "debtItems" | "decedentType">,
  collateralDebts: ReturnType<typeof deriveCollateralDebts>,
): DebtItem[] {
  return [
    ...(input.debtItems ?? []).filter(
      (di) => !(input.decedentType === "non_resident" && isNonResidentExcludedDebt(di)),
    ),
    ...toCollateralDebtItems(collateralDebts),
  ];
}

export function runEstateValuationSteps(
  input: InheritanceTaxInput,
  allBreakdown: CalculationStep[],
  allLaws: Set<string>,
  allWarnings: string[],
  preGifts: NonNullable<InheritanceTaxInput["preGiftsWithin10Years"]>,
) {
  // ─────────────────────────────────────────────
  // STEP 1: 재산 평가
  // ─────────────────────────────────────────────
  const valuationResults = evaluateAllEstateItems(input.estateItems, input.deathDate);

  const grossEstateValue = valuationResults.reduce(
    (sum, v) => sum + v.valuatedAmount,
    0,
  );

  allBreakdown.push({
    label: "상속재산 평가액 합계",
    amount: grossEstateValue,
    lawRef: INH.TAXABLE_VALUE,
  });

  for (const vr of valuationResults) {
    allWarnings.push(...vr.warnings);
  }

  // ─────────────────────────────────────────────
  // STEP 2: 비과세 차감
  // ─────────────────────────────────────────────
  let exemptAmount = 0;
  let exemptionDetail: ReturnType<typeof evaluateExemptions> | undefined;
  if (input.exemptions && input.exemptions.length > 0) {
    const exemptResult = evaluateExemptions(input.exemptions, grossEstateValue, "inheritance", undefined, input);
    exemptAmount = exemptResult.totalExemptAmount;
    allBreakdown.push(...exemptResult.breakdown);
    exemptionDetail = exemptResult;
  }
  // 구 §12 2호 — 2022.12.31. 이전 상속개시분 국가·시도지정문화재(천연기념물 포함)는 §74 징수유예가 아니라 비과세
  //   (법률 제19195호 부칙 §6). 사용자 비과세 항목과 같은 exemptionDetail 경로로 합친다.
  const legacyCulturalNonTaxable = buildLegacyCulturalNonTaxable(
    input.estateItems,
    new Map(valuationResults.map((v) => [v.estateItemId, v.valuatedAmount])),
    input.deathDate,
  );
  if (legacyCulturalNonTaxable.total > 0) {
    exemptionDetail = mergeLegacyCulturalIntoExemption(exemptionDetail, legacyCulturalNonTaxable);
    exemptAmount += legacyCulturalNonTaxable.total;
    allBreakdown.push(...legacyCulturalNonTaxable.itemResults.flatMap((r) => r.breakdown));
    allLaws.add(EXEMPTION.INH_LEGACY_CULTURAL_NONTAXABLE);
  }

  // ─────────────────────────────────────────────
  // STEP 3: 장례비·공과금·채무 차감 (§14)
  //   debtItems 입력 시 우선 적용 (협의분할 가능). 미입력 시 legacy debts·funeralExpense 사용.
  // ─────────────────────────────────────────────
  let funeralDeduction = 0;
  let nonFuneralDebts = 0;
  // 합산 입력(legacy debts) 공과금·채무 — 상속인별 배부 엔진이 법정상속분으로 나눈다(inheritance-tax.ts STEP 13)
  let legacyAggregateDebts = 0;

  // H-33: 비거주자는 §14②에 따라 (1)해당재산 공과금·(2)국내재산 담보채무·(3)국내사업장 장부채무만 차감.
  //   장례비(§14①2호)·무담보 일반채무(financial·personal)는 §14②에 미열거 → 차감 불가.
  //   공과금(tax 카테고리 §14②1호)·담보채무(collateral §14②2호)는 유지.
  const isNonResident = input.decedentType === "non_resident";

  // 담보채무 §14 자동공제 (collateral-debt-auto-deduction) — opt-in ON 자산의 담보채권액을 derive
  const collateralDebts = deriveCollateralDebts(input.estateItems, input);
  const collateralTotal = sumCollateralDebt(collateralDebts);

  if (input.debtItems && input.debtItems.length > 0) {
    // 신규 debtItems 경로 — category별 합산 + 장례비 한도 적용
    let funeralMeal = 0; // 식대 한도 1천만
    let funeralBongan = 0; // 봉안 한도 5백만
    for (const di of input.debtItems) {
      if (di.category === "funeral") {
        if (di.isBongan) funeralBongan += di.amount;
        else funeralMeal += di.amount;
      } else if (isNonResident && isNonResidentExcludedDebt(di)) {
        // 비거주자 — 무담보 일반채무(financial·personal) §14② 배제. 공과금(tax)만 유지.
        continue;
      } else {
        nonFuneralDebts += di.amount;
      }
    }
    // 상증령 §9②: 식대 clamp[500만,1천만] + 봉안 min(실제,500만). 단일진실 헬퍼로 통일.
    //   비거주자는 §14②에 장례비 호 부재 → 차감 배제(0).
    funeralDeduction = isNonResident
      ? 0
      : calcFuneralExpenseDeduction(funeralMeal, funeralBongan, input.deathDate).deduction;
    const separate = isFuneralBonganSeparateEra(input.deathDate);
    allBreakdown.push({
      label: isNonResident
        ? "장례비 — 비거주자 §14② 배제"
        : separate
          ? "장례비 (식대 한도 500만~1천만 + 봉안 한도 5백만)"
          : "장례비 (봉안시설 비용 포함 500만~1천만 — 2001.12.31. 이전 상속개시)",
      amount: -funeralDeduction,
      lawRef: INH.DEBT_DEDUCTION,
      note: isNonResident
        ? "비거주자는 §14②에 장례비 호 부재 → 차감 불가"
        : !separate
          ? `식대 ${funeralMeal.toLocaleString("ko-KR")} + 봉안 ${funeralBongan.toLocaleString("ko-KR")} → ${funeralDeduction.toLocaleString("ko-KR")}`
          : `식대 ${funeralMeal.toLocaleString("ko-KR")} → ${Math.min(Math.max(funeralMeal, 5_000_000), 10_000_000).toLocaleString("ko-KR")}, 봉안 ${funeralBongan.toLocaleString("ko-KR")} → ${Math.min(funeralBongan, 5_000_000).toLocaleString("ko-KR")}`,
    });
    const hasBusinessDebt =
      isNonResident && input.debtItems.some((d) => d.isDomesticBusinessDebt && d.category !== "tax" && d.category !== "funeral");
    if (hasBusinessDebt) allLaws.add(INH.NONRESIDENT_BUSINESS_DEBT);
    allBreakdown.push({
      label: hasBusinessDebt
        ? "공과금·국내사업장 장부채무 차감 (비거주자 §14②1호·3호 — 그 밖의 무담보 채무 배제)"
        : isNonResident
          ? "공과금 차감 (비거주자 §14②1호 — 무담보 일반채무 배제)"
          : "공과금·채무 차감",
      amount: -nonFuneralDebts,
      lawRef: INH.DEBT_DEDUCTION,
    });
  } else {
    // Legacy/Simple 경로 — funeralExpense + funeralBonganExpense (or funeralIncludesBongan compat)
    // funeralBonganExpense 가 제공되면 §9②분리 적용, 없으면 legacy boolean 호환
    const fd =
      input.funeralBonganExpense !== undefined
        ? calcFuneralExpenseDeduction(input.funeralExpense, input.funeralBonganExpense, input.deathDate)
        : calcFuneralExpenseDeduction(input.funeralExpense, input.funeralIncludesBongan, input.deathDate);
    // 비거주자 — 장례비·무담보 일반채무(legacy debts는 미분류 → §14② 배제) 차감 불가
    funeralDeduction = isNonResident ? 0 : fd.deduction;
    if (!isNonResident) allBreakdown.push(...fd.breakdown);
    nonFuneralDebts = isNonResident ? 0 : input.debts;
    legacyAggregateDebts = nonFuneralDebts;
    if (isNonResident && input.debts > 0) {
      // 합계 금액은 §14② 각 호로 나눌 수 없다 — 빼지 않고 항목 입력을 안내한다 (N-21)
      allWarnings.push(
        `비거주자는 합계 칸의 공과금·채무 ${input.debts.toLocaleString("ko-KR")}원을 빼지 않습니다(${INH.DEBT_DEDUCTION}②). 「채무·공과·장례비 협의분할 입력」을 켜 해당 상속재산에 관한 공과금과 국내사업장 장부의 사업상 채무를 항목으로 입력하세요.`,
      );
    }
    allBreakdown.push({
      label: isNonResident ? "공과금·채무 — 비거주자 §14② 배제 (종전 입력의 미분류 채무)" : "공과금·채무 차감",
      amount: -nonFuneralDebts,
      lawRef: INH.DEBT_DEDUCTION,
    });
  }
  // 담보채무 §14 자동공제 합산 (debtItems/legacy 경로 무관 — 별개 출처)
  if (collateralTotal > 0) {
    nonFuneralDebts += collateralTotal;
    allBreakdown.push({
      label: "담보채무 §14 자동공제 (자산 평가 연동)",
      amount: -collateralTotal,
      lawRef: INH.DEBT_DEDUCTION,
      note: collateralDebts
        .map((d) => `${d.creditorName} ${d.amount.toLocaleString("ko-KR")}`)
        .join(", "),
    });
  }
  allLaws.add(INH.DEBT_DEDUCTION);
  const deductedBeforeAggregation = funeralDeduction + nonFuneralDebts;

  // ─────────────────────────────────────────────
  // STEP 3.5: 추정상속재산 §15 (Phase A)
  // ─────────────────────────────────────────────
  let presumedTotal = 0;
  let presumedDetail:
    | { items: ReturnType<typeof evaluatePresumedInheritance>["items"]; total: number }
    | undefined;
  if (input.presumedItems && input.presumedItems.length > 0) {
    const presumedResult = evaluatePresumedInheritance(input.presumedItems, input.deathDate);
    presumedTotal = presumedResult.total;
    presumedDetail = presumedResult;
    for (const ir of presumedResult.items) {
      allBreakdown.push(...ir.breakdown);
    }
    allBreakdown.push({
      label: "추정상속재산 §15 합계",
      amount: presumedTotal,
      lawRef: INH.PRESUMPTION,
    });
    allLaws.add(INH.PRESUMPTION);
  }

  // ─────────────────────────────────────────────
  // STEP 4: 사전증여재산 합산 (§13)
  // ─────────────────────────────────────────────
  const { totalAmount: priorGiftAggregated, breakdown: priorGiftBreakdown } =
    aggregatePriorGiftsForInheritance(
      preGifts,
      input.deathDate,
    );

  allBreakdown.push(...priorGiftBreakdown);

  // ─────────────────────────────────────────────
  // STEP 4.5: §13 cutoff 필터 끌어올림 (STEP 8.5·9·13 공유)
  //   cutoffFilteredGifts는 이하 세 STEP에서 동일 집합을 참조.
  //   (기존 STEP 13 내부에서 중복 계산하던 것을 단일 진실로 통일)
  // ─────────────────────────────────────────────
  const cutoffFilteredGifts = preGifts.filter(
    (g) => isWithin13Cutoff(g, input.deathDate),
  );

  // ─────────────────────────────────────────────
  // STEP 5: 상속세 과세가액 (추정상속재산 §15 포함)
  // ─────────────────────────────────────────────
  //   2000.1.1. 이후 개시분은 공과금·채무 등이 상속재산을 넘는 금액을 없는 것으로 본다(inheritance-debt-excess.ts).
  const { taxableEstateValue, debtExcessDisregarded } = computeInheritanceTaxableValue(
    grossEstateValue + presumedTotal - exemptAmount - deductedBeforeAggregation,
    priorGiftAggregated,
    input.deathDate,
  );

  if (debtExcessDisregarded > 0) {
    const statutory = isDebtExcessStatutoryEra(input.deathDate);
    allBreakdown.push({
      label: "장례·채무 등 중 상속재산가액을 넘는 금액 — 없는 것으로 봄",
      amount: debtExcessDisregarded,
      lawRef: statutory ? INH.TAXABLE_VALUE_DEBT_EXCESS : INH.TAXABLE_VALUE,
      note: statutory
        ? "넘는 금액은 사전증여재산에서 빼지 않습니다"
        : "2013.1.1. 전 개시분 — 상속재산에서 뺀 후 사전증여재산을 더하는 계산 순서(국심2001전2251·국심2004구1464)라 넘는 금액은 사전증여재산에서 빼지 않습니다",
    });
    if (statutory) allLaws.add(INH.TAXABLE_VALUE_DEBT_EXCESS);
  }
  const basisNotice = debtExcessBasisNotice(
    grossEstateValue + presumedTotal - exemptAmount - deductedBeforeAggregation,
    exemptAmount,
    priorGiftAggregated,
    input.deathDate,
  );
  if (basisNotice) allWarnings.push(basisNotice);
  const excludedLease = excludedLeaseCollateralTotal(input.estateItems, input);
  if (excludedLease > 0) {
    allWarnings.push(
      `비거주자 · 2003.12.31. 이전 상속개시: 임대보증금 ${excludedLease.toLocaleString("ko-KR")}원은 담보채무로 빼지 않았습니다 — ` +
        `당시 ${INH.DEBT_DEDUCTION}②2호는 유치권·질권·저당권으로 담보된 채무만 뺍니다(임차권은 2004.1.1. 이후 상속개시분부터).`,
    );
  }

  allBreakdown.push({
    label: "상속세 과세가액",
    amount: taxableEstateValue,
    lawRef: INH.TAXABLE_VALUE,
    note:
      debtExcessDisregarded > 0
        ? "= 평가액 + 추정상속재산 - 비과세 - 장례·채무 + 상속재산가액을 넘는 금액 + 사전증여"
        : "= 평가액 + 추정상속재산 - 비과세 - 장례·채무 + 사전증여",
  });

  // ─────────────────────────────────────────────
  return {
    collateralDebts,
    cutoffFilteredGifts,
    deductedBeforeAggregation,
    exemptAmount,
    exemptionDetail,
    legacyCulturalNonTaxable,
    funeralDeduction,
    grossEstateValue,
    nonFuneralDebts,
    legacyAggregateDebts,
    presumedDetail,
    presumedTotal,
    taxableEstateValue,
    debtExcessDisregarded,
    valuationResults,
    priorGiftAggregated,
  };
}
