/**
 * deduction-besshi-data — 상속세 3개 서식(부표3·별지5호·별지1호) 데이터 어댑터
 *
 * 단일 게이트웨이: result(+debtItems·estateItems·familyBusinessInput)만 읽어 양식 칸 값 도출.
 * 자체 산식 0, 집계·분류·도출만. 화면·PDF가 본 결과만 소비(재계산 0, dual-truth 0).
 *
 * 계획: docs/00-pm/inheritance-deduction-besshi-forms.plan.md
 * 설계: docs/02-design/features/inheritance-deduction-besshi-forms.engine.design.md
 */

import { typedNetFinancialNote } from "@/lib/tax-engine/deductions/financial-deduction-notices";
import { deductFromFamilyBusinessAsset, linkedAssetIds } from "@/lib/tax-engine/deductions/family-business-value";
import { lacksScaleUpConfirmation } from "@/lib/tax-engine/deductions/family-business-scale-up";
import { resolveFamilyBusinessHeirId, resolveFamilyBusinessRequirements, usesPriorYearRevenue } from "@/lib/tax-engine/deductions/family-business";
import { enterpriseSizeBasis } from "@/lib/tax-engine/deductions/family-business";
import { ratePercent, safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import { round2 } from "@/lib/tax-engine/area-utils";
import type { FamilyBusinessDeductionDetail } from "@/lib/tax-engine/types/inheritance-family-business.types";
import type { FamilyBusinessExclusionReason } from "@/lib/tax-engine/deductions/family-business-per-business";
import type {
  InheritanceTaxResult,
  DebtItem,
  DebtCategory,
  EstateItem,
  AssetCategory,
  Heir,
  PublicChargeCode,
  PersonalDebtKind,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import {
  resolveFinancialEligibility,
  resolveFinancialDebt,
  resolveFormFinancialAssetValue,
} from "./financial-deduction-resolver";
import { extractShares } from "@/lib/calc/stock-valuation-tool";
import { sortHeirs } from "./heir-allocation-summary";
import { resolveActiveUnlistedValuation } from "./unlisted-valuation-mode";
import type {
  FamilyBusinessInheritanceInput,
  FamilyBusinessCategory,
} from "@/lib/tax-engine/types/inheritance-family-business.types";
import {
  capFuneralRowAmounts,
  calcFuneralExpenseDeduction,
  isFuneralBonganSeparateEra,
  FUNERAL_MIN,
} from "@/lib/tax-engine/inheritance-gift-common";
import { collateralDebtDisplayRows, type CollateralDebtDisplayRow } from "./collateral-debt-display";
import { isNonResidentExcludedDebt } from "@/lib/tax-engine/inheritance-tax-estate-steps";
import { familyBusinessIndustryText } from "@/lib/tax-engine/deductions/family-business-industry-era";
import { COLLATERAL_FINANCIAL_DEBT_ROW_LABEL } from "@/lib/tax-engine/inheritance-tax-financial-rows";
import type { LegacyFuneralDebtInput } from "./inheritance-legacy-funeral-debt";
import { familyBusinessRequirementCitation } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { INH } from "@/lib/tax-engine/legal-codes";

// ── 코드 매핑 (Record<EnumType,…> — enum 추가 시 컴파일러 누락 catch) ──
export const DEBT_CATEGORY_LABEL: Record<DebtCategory, string> = {
  financial: "금융채무",
  tax: "공과금",
  personal: "개인사채",
  funeral: "장례비",
};

/** 부표3 ① — 직접 입력한 사적채무의 종류. 채무 편집의 선택지와 ① 칸의 단일 출처 */
export const PERSONAL_DEBT_KIND_LABEL: Record<PersonalDebtKind, string> = {
  private_loan: "개인사채",
  shop_lease: "상가 임대보증금",
  house_lease: "주택 임대보증금",
  other: "기타(직접 입력)",
};

/** 직접 입력 채무의 ① 채무종류 — 금융채무는 구분이 곧 종류, 사적채무는 고른 값만(명칭·구분 이름으로 채우지 않는다) */
function enteredDebtKindLabel(d: DebtItem): string {
  if (d.category === "financial") return DEBT_CATEGORY_LABEL.financial;
  if (d.debtKind === "other") return d.debtKindText?.trim() ?? "";
  return d.debtKind ? PERSONAL_DEBT_KIND_LABEL[d.debtKind] : "";
}

export const FAMILY_BUSINESS_CATEGORY_LABEL: Record<FamilyBusinessCategory, string> = {
  business_real_estate: "가업용 부동산",
  business_equipment: "기계장치·설비",
  corporate_stock: "법인 주식",
  intangible_asset: "무형자산",
  inventory: "재고자산",
  other: "기타",
};

/** 부표3 나.공과금 종류코드 (뒤쪽 작성방법 3) — 채무·공과 편집의 선택지와 ⑧ 칸의 단일 출처 */
export const UTILITY_TYPE_CODE_LABEL = [
  { code: "01", label: "국세" },
  { code: "02", label: "지방세" },
  { code: "03", label: "공공요금" },
  { code: "04", label: "과태료/범칙금" },
  { code: "05", label: "회비" },
  { code: "06", label: "기타" },
] as const satisfies ReadonlyArray<{ code: PublicChargeCode; label: string }>;

/** financialDeductionDetail.rows 금융채무 라벨 단일출처 (inheritance-tax.ts:457). 엔진 label 변경 시 동기화 */
export const FINANCIAL_DEBT_ROW_LABEL = "금융채무";
function isDebtLabel(label: string): boolean {
  return label === FINANCIAL_DEBT_ROW_LABEL || label === COLLATERAL_FINANCIAL_DEBT_ROW_LABEL;
}

const sumAmount = (rows: { amount: number }[]): number =>
  rows.reduce((acc, r) => acc + r.amount, 0);

// ============================================================
// 서식 A — 별지 제9호서식 부표 3
// ============================================================

export interface Buppyo3DebtRow {
  kindLabel: string; // ① 채무의 종류 (담보채무는 「종류 (자산명)」)
  incurredDate?: string; // ② 발생연월일
  endDate?: string; // ② 종료(예정)연월일 — 미수집
  creditorName?: string; // ③ 직접 입력 채무의 「채권자 성명(상호)」 · 담보채무의 입력 채권자명
  creditorId?: string; // ④ 미수집
  creditorAddress?: string; // ⑤
  amount: number; // ⑥
}
export interface Buppyo3UtilityRow {
  code?: PublicChargeCode; // ⑧ 고르지 않으면 빈칸
  year?: string; // ⑨
  quarter?: string; // ⑩
  amount: number; // ⑪
}
export interface Buppyo3FuneralRow {
  payeeId?: string; // ⑬ 미수집
  payeeName?: string; // ⑭ 미수집
  detail: string; // ⑮
  amount: number; // ⑯
}
export interface Buppyo3DeductionValues {
  basic: number | null; // ⑱
  child: number | null; // ⑲ 자녀공제 (§20①1호) — itemized 모드만 (lump_sum은 갈음)
  minor: number | null; // ⑳ 미성년자공제 (§20①2호)
  elderly: number | null; // ㉑ 연로자공제 (§20①3호)
  disabled: number | null; // ㉒ 장애인공제 (§20①4호)
  lumpSum: number | null; // ㉓
  familyBusiness: number; // ㉔
  farming: number; // ㉕
  spouse: number; // ㉖
  financial: number; // ㉗
  disaster: number; // ㉘ §23 상속세 재해손실공제 (casualtyLossDeduction)
  cohabit: number; // ㉙
  ceiling: number | null; // ㉚
  total: number; // ㉛
}
export interface Buppyo3Data {
  debtRows: Buppyo3DebtRow[];
  debtTotal: number; // ⑦
  utilityRows: Buppyo3UtilityRow[];
  utilityTotal: number; // ⑫
  funeralRows: Buppyo3FuneralRow[];
  funeralTotal: number; // ⑰
  deduction: Buppyo3DeductionValues;
  selectedMethod: "lump_sum" | "itemized";
  /** 기본 입력 모드 「공과금+채무」를 가.채무에 「채무·공과금」 한 행으로 실었다 — 공과금 구분 수기 작성 안내 게이트 */
  combinedDebtUtilityRow: boolean;
}

export function buildBuppyo3Data(
  result: InheritanceTaxResult,
  debtItems: DebtItem[] | undefined,
  /** 기본 입력 모드(협의분할 OFF) 엔진 입력값 — 폼 ④와 같은 `buildLegacyFuneralDebtInput` 결과 */
  legacy?: LegacyFuneralDebtInput,
): Buppyo3Data {
  // §14 담보채무 자동도출분(result.collateralDebtDetail)을 「가. 채무」에 합산.
  // 표시 전용 행(저당·임대보증금 구분) — 금액 합은 엔진의 담보채무 합산과 같다.
  // 엔진은 담보채무를 debtItems/legacy 경로와 무관하게 더한다(estate-steps STEP 3) — legacy 판정은 수동 입력만 본다.
  const collateralItems = collateralDebtDisplayRows(result.collateralDebtDetail ?? []);
  const userItems = debtItems ?? [];
  const useLegacy = userItems.length === 0 && legacy != null;
  // §14② 비거주자: 장례비·무담보 일반채무(financial·personal)는 엔진이 빼지 않는다 — 공과금(tax)·담보채무·국내사업장 장부채무만 싣는다.
  //   부표3 금액은 공제액이므로 공제되지 않은 행은 적지 않는다. 채무 판정은 엔진 STEP 3·상속인별 배부와 같은
  //   isNonResidentExcludedDebt를 쓰고, 장례비는 엔진이 금액 단계에서 0으로 처리하므로 여기서 따로 뺀다.
  const isNonResident = result.decedentType === "non_resident";
  const deductibleUserItems = isNonResident
    ? userItems.filter((d) => !isNonResidentExcludedDebt(d) && d.category !== "funeral")
    : userItems;
  const items: CollateralDebtDisplayRow[] = [...deductibleUserItems, ...collateralItems];

  let debtRows: Buppyo3DebtRow[] = items
    .filter((d) => d.category === "financial" || d.category === "personal")
    .map((d) => {
      // 담보 자동도출 행은 name이 「종류 (자산명)」이고 채권자명을 따로 싣는다
      const derived = collateralItems.includes(d);
      return {
        kindLabel: derived ? d.name : enteredDebtKindLabel(d),
        incurredDate: d.incurredDate,
        creditorName: derived ? d.creditorName : d.name.trim() || undefined,
        creditorAddress: d.creditorAddress,
        amount: d.amount,
      };
    });
  const utilityRows: Buppyo3UtilityRow[] = items
    .filter((d) => d.category === "tax")
    .map((d) => ({ code: d.publicChargeCode, amount: d.amount }));
  // 장례비 §14③: 식대 1,000만 + 봉안 500만 한도 내 공제 인정액만 표시 (행별 한도 적용, 합계 = funeralDeduction)
  const funeralItems = items.filter((d) => d.category === "funeral");
  const cappedFuneralAmounts = capFuneralRowAmounts(
    funeralItems.map((d) => ({ amount: d.amount, isBongan: !!d.isBongan })),
    result.appliedLawDate,
  );
  let funeralRows: Buppyo3FuneralRow[] = funeralItems.map((d, i) => ({
    detail: (d.name.trim() || DEBT_CATEGORY_LABEL.funeral) + (d.isBongan ? " (봉안시설)" : ""),
    amount: cappedFuneralAmounts[i],
  }));
  // §9②1호 식대 최소 500만: 식대 행이 하나도 없으면(봉안만/채무만) capFuneralRowAmounts가
  // 보정할 행이 없으므로 합성 행 추가 → 별지서식 합계 = 엔진 funeralDeduction 정합. 비거주자는 장례비 공제 0.
  //   2001.12.31. 이전 개시분은 봉안 행도 최소 500만원을 받으므로 장례비 행이 하나라도 있으면 합성 행이 필요 없다.
  const minAbsorbed = isFuneralBonganSeparateEra(result.appliedLawDate)
    ? funeralItems.some((d) => !d.isBongan)
    : funeralItems.length > 0;
  if (!useLegacy && !isNonResident && !minAbsorbed) {
    funeralRows = [{ detail: "장례비", amount: FUNERAL_MIN }, ...funeralRows];
  }

  // legacy (기본 입력 모드 — 장례비·「공과금+채무」 단일 금액). 엔진 STEP 3 else 분기와 같은 헬퍼·분기.
  let combinedDebtUtilityRow = false;
  if (useLegacy) {
    const lg = legacy!;
    if (isNonResident) {
      // 비거주자 — 장례비·미분류 legacy 채무 모두 §14② 배제(엔진 0)
      funeralRows = [];
    } else if (lg.funeralBonganExpense !== undefined) {
      const fd = calcFuneralExpenseDeduction(lg.funeralExpense, lg.funeralBonganExpense, result.appliedLawDate);
      funeralRows = [
        { detail: "장례비", amount: fd.mealApplied },
        ...(fd.bonganApplied > 0 ? [{ detail: "봉안시설·자연장지", amount: fd.bonganApplied }] : []),
      ];
    } else {
      // 식대 최소 500만은 funeralExpense=0이어도 항상 적용 → 행 표시 (엔진 정합).
      const fd = calcFuneralExpenseDeduction(lg.funeralExpense, lg.funeralIncludesBongan, result.appliedLawDate);
      funeralRows = [
        { detail: "장례비" + (lg.funeralIncludesBongan ? " (봉안시설)" : ""), amount: fd.deduction },
      ];
    }
    // 「공과금+채무」는 한 금액이라 가.채무(⑦)·나.공과금(⑫)으로 나눌 수 없다 — 「채무·공과금」 한 행으로 ⑦에 싣고
    // 구분은 인쇄 후 수기 작성(화면·PDF 안내). 담보채무 자동도출 행은 그 뒤에 둔다.
    const legacyDebtRows: Buppyo3DebtRow[] =
      !isNonResident && lg.debts > 0 ? [{ kindLabel: "채무·공과금", amount: lg.debts }] : [];
    combinedDebtUtilityRow = legacyDebtRows.length > 0;
    debtRows = [...legacyDebtRows, ...debtRows];
  }

  const d = result.deductionDetail;
  const method: "lump_sum" | "itemized" =
    d.lumpSumComparisonDetail?.selectedMethod ?? d.chosenMethod;
  const lim = d.deductionLimitDetail;

  // ⑲~㉒ 기타 인적공제 — itemized 모드에서만 개별 표시(lump_sum은 일괄공제 5억으로 갈음).
  // 엔진 result.personalDeductionDetail 단일진실(재계산 0). H-50: 종전 null 하드코딩으로 소실.
  //   비거주자는 detail에 계산값이 남아도 §20 공제가 0이다(§18 기초공제만) — 칸을 비운다(N-83).
  const pd = d.personalDeductionDetail;
  const showPersonal = method === "itemized" && !isNonResident;
  const deduction: Buppyo3DeductionValues = {
    basic: method === "itemized" ? d.basicDeduction : null,
    child: showPersonal ? (pd?.childDeduction ?? 0) : null,
    minor: showPersonal ? (pd?.minorDeduction ?? 0) : null,
    elderly: showPersonal ? (pd?.elderDeduction ?? 0) : null,
    disabled: showPersonal ? (pd?.disabledDeduction ?? 0) : null,
    lumpSum: method === "lump_sum" ? d.lumpSumDeduction : null,
    familyBusiness: d.familyBusinessDeduction,
    farming: d.farmingDeduction,
    spouse: d.spouseDeduction,
    financial: d.financialDeduction,
    disaster: d.casualtyLossDeduction ?? 0, // ㉘ §23 상속세 재해손실공제 (§54 lim.disasterLossDeduction와 별개)
    cohabit: d.cohabitationDeduction,
    ceiling: lim?.ceiling ?? null,
    total: d.totalDeduction,
  };

  return {
    debtRows,
    debtTotal: sumAmount(debtRows),
    utilityRows,
    utilityTotal: sumAmount(utilityRows),
    funeralRows,
    funeralTotal: sumAmount(funeralRows),
    deduction,
    selectedMethod: method,
    combinedDebtUtilityRow,
  };
}

// ============================================================
// 서식 C — 별지 제5호서식 (금융재산 상속공제)
// ============================================================

export interface Besshi5AssetRow {
  kindLabel: string;
  account?: string;
  institution?: string;
  bizNo?: string;
  unitPrice?: number;
  amount: number;
}
export type Besshi5DebtRow = Besshi5AssetRow;
export interface Besshi5Data {
  /** 피상속인 성명 (Step1 입력) */
  decedentName?: string;
  /** 피상속인 주민등록번호 (Step1 입력) */
  decedentResidentNumber?: string;
  /** 신고인(대표 상속인) 성명 — sortHeirs 우선순위 1순위 */
  heirName?: string;
  /** 신고인(대표 상속인) 주민등록번호 */
  heirResidentNumber?: string;
  assetRows: Besshi5AssetRow[];
  assetTotal: number; // ①
  debtRows: Besshi5DebtRow[];
  debtTotal: number; // ②
  netFinancial: number; // ③
  capLimit: number; // ④
  deduction: number; // ⑤
  /** 신고서 항목 주석 — 서식 밖에 둔다 */
  notes?: string[];
}

/** 별지5 「종류」 칸의 자산 category별 라벨 — 이름은 「상호」 칸에 적는다 */
const FINANCIAL_ASSET_KIND_LABEL: Record<AssetCategory, string> = {
  real_estate_land: "토지",
  real_estate_building: "건물",
  real_estate_apartment: "아파트",
  listed_stock: "상장주식",
  unlisted_stock: "비상장주식",
  cash: "현금",
  financial: "예금·적금 등",
  deposit: "전세보증금",
  superficies: "지상권",
  intangible_ip: "무체재산권",
  receivable: "채권",
  convertible_bond: "전환사채등",
  trust_benefit: "신탁수익권",
  periodic_payment: "정기금받을권리",
  crypto_asset: "가상자산",
  other: "기타금융",
};

/** 별지5 「종류」 — 자산 명칭이 아니라 재산의 구분(금융재산 종류는 편집 화면 선택값, 미선택 = 예금·적금 등) */
function financialAssetKindLabel(item: EstateItem): string {
  if (item.deemedCategory === "insurance") return "보험금";
  if (item.deemedCategory === "trust") return item.trustType === "cash_trust" ? "금전신탁" : "신탁재산";
  if (item.deemedCategory === "retirement") return "퇴직금";
  if (item.category === "financial" && item.financialKind === "collective_investment") return "집합투자증권";
  return FINANCIAL_ASSET_KIND_LABEL[item.category] ?? "금융재산";
}

/** 별지5 「상호」 — 자산 명칭(주식은 회사명 우선: 정식평가 법인명 → 평가조서 ① 법인명) */
function financialAssetTradeName(item: EstateItem): string | undefined {
  const isStock = item.category === "listed_stock" || item.category === "unlisted_stock";
  // 간편평가에 남은 V2의 법인명은 걷고 읽는다
  const corpName = resolveActiveUnlistedValuation(item).unlistedStockValuationV2?.corpName?.trim();
  return (isStock ? corpName || item.companyName?.trim() : "") || item.name?.trim() || undefined;
}

/**
 * financialDeductionDetail 단일출처. 미적용 시 null (렌더 가드).
 *
 * estateItems·debtItems 제공 시: §22 적격 자산·금융채무를 **입력한 대로 항목별** 기재
 * (합계 1행 금지). 적격 판정은 financial-deduction-resolver 단일 진실, 평가액은 엔진 §60.
 * 미제공 시(legacy·테스트): fdd.rows(종류별 집계) fallback.
 */
export function buildBesshi5Data(
  result: InheritanceTaxResult,
  estateItems?: EstateItem[],
  debtItems?: DebtItem[],
  heirs?: Heir[],
  decedentName?: string,
  decedentResidentNumber?: string,
  /** 상속개시일 — 주식 평가액을 엔진 §22 rows와 같은 평가기준일로 (U-18) */
  deathDate?: string,
): Besshi5Data | null {
  const fdd = result.deductionDetail.financialDeductionDetail;
  const finalDeduction = result.deductionDetail.financialDeduction;
  // §22는 거주자 전용 — 비거주자는 detail에 금액이 남아도 신고서를 만들지 않는다(N-83)
  if (result.decedentType === "non_resident") return null;
  if (!fdd || (fdd.netFinancial <= 0 && finalDeduction <= 0)) return null;

  // 신고인(대표 상속인) — 별지 제9호서식과 동일 도출(sortHeirs 1순위)
  const representative = heirs && heirs.length > 0 ? sortHeirs(heirs)[0] : undefined;
  const heirName = representative?.name?.trim() || undefined;
  const heirResidentNumber = representative?.residentNumber?.trim() || undefined;

  let assetRows: Besshi5AssetRow[];
  let debtRows: Besshi5DebtRow[];

  if (estateItems !== undefined || debtItems !== undefined) {
    // 항목별 기재 (입력한 대로)
    assetRows = (estateItems ?? [])
      .filter(resolveFinancialEligibility)
      .map((item) => ({
        kindLabel: financialAssetKindLabel(item),
        institution: financialAssetTradeName(item),
        amount: resolveFormFinancialAssetValue(item, deathDate), // §22 base와 같은 가액 (IB-1)
      }))
      .filter((r) => r.amount > 0);
    debtRows = (debtItems ?? [])
      .filter(resolveFinancialDebt)
      .map((d) => ({
        kindLabel: DEBT_CATEGORY_LABEL.financial,
        institution: d.name.trim() || undefined, // 「채권자 성명(상호)」
        amount: d.amount,
      }));
    // §14 담보 금융저당분(§22 순금융 차감) — 엔진 fdd.rows에서 읽어 ② 채무에 반영(③ netFinancial과 정합).
    // estateItems 재계산 대신 fdd 사용 = §22② 최대주주 제외 적용 후 값 단일출처.
    const collateralRow = fdd.rows.find((r) => r.label === COLLATERAL_FINANCIAL_DEBT_ROW_LABEL);
    if (collateralRow && collateralRow.amount > 0)
      debtRows.push({ kindLabel: COLLATERAL_FINANCIAL_DEBT_ROW_LABEL, amount: collateralRow.amount });
  } else {
    // legacy fallback — fdd.rows(종류별 집계)
    assetRows = fdd.rows
      .filter((r) => !isDebtLabel(r.label))
      .map((r) => ({ kindLabel: r.label, amount: r.amount }));
    debtRows = fdd.rows
      .filter((r) => isDebtLabel(r.label))
      .map((r) => ({ kindLabel: r.label, amount: r.amount }));
  }

  return {
    decedentName: decedentName?.trim() || undefined,
    decedentResidentNumber: decedentResidentNumber?.trim() || undefined,
    heirName,
    heirResidentNumber,
    assetRows,
    assetTotal: sumAmount(assetRows),
    debtRows,
    debtTotal: sumAmount(debtRows),
    netFinancial: fdd.netFinancial,
    capLimit: fdd.cappedDeduction,
    deduction: finalDeduction,
    notes:
      fdd.itemizedNetFinancial === undefined
        ? undefined
        : [`③ ${typedNetFinancialNote(fdd.itemizedNetFinancial)} ① − ②와 다를 수 있습니다.`],
  };
}

// ============================================================
// 서식 B — 별지 제1호서식 (가업상속공제신고서)
// ============================================================

export interface Besshi1AssetRow {
  kindLabel: string;
  quantity?: string;
  unitPrice?: number;
  amount: number;
  note?: string;
}
export interface Besshi1Data {
  // 가. 가업현황 — 미수집(undefined)
  businessName?: string;
  representativeName?: string;
  openDate?: string;
  industry?: string;
  baseSalary?: number;
  baseHeadcount?: number;
  bizNo?: string;
  residentId?: string;
  // 나. 중소·중견·상장
  isSme?: boolean;
  isMedium?: boolean;
  isListed?: boolean;
  listingDate?: string;
  avgRevenue3Y?: number;
  // 다. 피상속인
  operatingYears: number;
  isMajorShareholder?: boolean;
  decedentName?: string;
  decedentResidentId?: string;
  ceoTenure?: string;
  shareRatio?: string;
  // 라. 가업상속인
  heirName?: string;
  heirResidentNumber?: string;
  heirEngagement?: string;
  officerAppointDate?: string;
  heirAddress?: string;
  // 마. 가업상속 재산가액
  assetRows: Besshi1AssetRow[];
  /** 「신고서 항목 주석」 — 서식 밖에 적는다 */
  notes?: string[];
  // 바. 신고액
  declaredAmount: number;
  appliedCap?: number;
}

/** 마. 수량(면적) — 주식: 주식수, 부동산: 면적 */
function familyBusinessQuantity(e: EstateItem): { quantityNum?: number; unit: "주" | "㎡" | "" } {
  // 비상장은 엔진이 평가한 모드(V1·V2)의 주식수 — 평가액과 같은 쪽을 읽는다 (U-05 후속, extractShares 단일 헬퍼)
  const shares = e.listedStockShares ?? (e.category === "unlisted_stock" ? extractShares(e) : undefined);
  if (shares != null && shares > 0) return { quantityNum: shares, unit: "주" };
  if (e.areaSqm != null && e.areaSqm > 0) return { quantityNum: e.areaSqm, unit: "㎡" };
  if (e.quantityCount != null && e.quantityCount > 0) return { quantityNum: e.quantityCount, unit: "" };
  return { unit: "" };
}

/** 받은 비율만큼의 수량 — 면적은 소수 둘째 자리 반올림, 주식·개수는 버림 */
function receivedQuantity(quantity: number, part: number, whole: number, unit: string): number {
  if (part >= whole) return quantity;
  return unit === "㎡" ? round2(quantity * (part / whole)) : safeMultiplyThenDivide(quantity, part, whole);
}

/**
 * 나. 상장여부 자동 판정 — 가업자산 종류(category)로 도출.
 * 주식 평가조서가 상장(listed_stock)·비상장(unlisted_stock)으로 이미 구분되므로 자동 체크.
 * 명시 입력(isListedOnExchange)이 있으면 사용자 override 우선. 주식 외(부동산 등)는 판정 불가(undefined).
 */
function deriveFamilyBusinessIsListed(
  familyAssets: EstateItem[],
  explicit: boolean | undefined,
): boolean | undefined {
  if (explicit != null) return explicit;
  if (familyAssets.some((e) => e.category === "listed_stock")) return true;
  if (familyAssets.some((e) => e.category === "unlisted_stock")) return false;
  return undefined;
}

/**
 * 가업상속인 식별 — ① 계산에 쓴 가업상속인(엔진 echo) → 지정한 사람(1명이면 자동) ② 요건을 입력하지 않은 방식이면 가업자산을
 * 가장 많이 받은 사람 → 대표 상속인. 요건을 입력했는데 정해지지 않았으면 비운다(추측한 이름을 적지 않는다 — N-73).
 */
function resolveFamilyBusinessHeirs(
  fbd: FamilyBusinessDeductionDetail,
  fbi: FamilyBusinessInheritanceInput | undefined,
  familyAssets: EstateItem[],
  heirs?: Heir[],
): Heir[] {
  if (!heirs || heirs.length === 0) return [];
  const designated = fbi ? resolveFamilyBusinessHeirId(heirs, fbi.heirId) : undefined;
  const ids = fbd.heirShare?.heirIds ?? (designated ? [designated] : []);
  const found = ids.map((id) => heirs.find((h) => h.id === id)).filter((h): h is Heir => h !== undefined);
  if (found.length > 0) return found;
  const largest = resolveFamilyBusinessHeir(familyAssets, heirs);
  return !fbi || familyAssets.some((a) => a.heirAllocations?.length) ? (largest ? [largest] : []) : [];
}

/** 가업자산 heirAllocations 최대 금액 수령자, 없으면 대표 상속인(별지 제9호 신고인과 동일) */
function resolveFamilyBusinessHeir(familyAssets: EstateItem[], heirs?: Heir[]): Heir | undefined {
  if (!heirs || heirs.length === 0) return undefined;
  const allocSum = new Map<string, number>();
  for (const asset of familyAssets) {
    for (const alloc of asset.heirAllocations ?? []) {
      allocSum.set(alloc.heirId, (allocSum.get(alloc.heirId) ?? 0) + alloc.amount);
    }
  }
  if (allocSum.size > 0) {
    let bestId = "";
    let bestAmt = -1;
    for (const [id, amt] of allocSum) {
      if (amt > bestAmt) {
        bestAmt = amt;
        bestId = id;
      }
    }
    const matched = heirs.find((h) => h.id === bestId);
    if (matched) return matched;
  }
  return sortHeirs(heirs)[0]; // C-3 fallback (별지 제9호 신고인과 동일)
}

/** 업종 사유는 시기별 문구(`familyBusinessIndustryText`) */
const excludedNoteText = (
  deathDate: string | undefined,
): Record<Exclude<FamilyBusinessExclusionReason, "industry_not_eligible" | "enterprise_size_exceeded">, string> => ({
  decedent_majority_share_failed: `피상속인 최대주주 지분 요건 미충족이라 빼고 적었습니다(${familyBusinessRequirementCitation("share", deathDate, true)}).`,
  decedent_ceo_requirement_failed: `피상속인 대표자 재직 요건 미충족이라 빼고 적었습니다(${familyBusinessRequirementCitation("ceo", deathDate, true)}).`,
  heir_engagement_short: `상속인 2년 가업 종사 요건 미충족이라 빼고 적었습니다(${familyBusinessRequirementCitation("heirEngagement", deathDate, true)}).`,
  heir_officer_not_appointed: `임원 취임 요건 미충족이라 빼고 적었습니다(${familyBusinessRequirementCitation("heirOfficer", deathDate, true)}).`,
  scale_up_from_sme_unconfirmed: `「규모의 확대 등으로 중소기업에 해당하지 아니하게 된 기업」 확인이 없어 빼고 적었습니다(${INH.FAMILY_BUSINESS_DEDUCTION_PRE2023}).`,
  heir_ceo_not_scheduled: `대표이사 취임 요건 미충족이라 빼고 적었습니다(${familyBusinessRequirementCitation("heirCeo", deathDate, true)}).`,
  medium_other_estate_exceeds_200pct: `중견기업 200% 한도를 넘어 빼고 적었습니다(${inheritanceDeductionArticles(deathDate).mediumGuard}).`,
});

/** 사유마다 뺀 가업 이름을 모아 적는다 */
function excludedBusinessNotes(excluded: FamilyBusinessDeductionDetail["excludedBusinesses"], deathDate: string | undefined): string[] {
  const note = (b: NonNullable<FamilyBusinessDeductionDetail["excludedBusinesses"]>[number]) => {
    const reason = b.reason as FamilyBusinessExclusionReason;
    if (reason === "industry_not_eligible") return familyBusinessIndustryText(deathDate).besshiNote;
    if (reason === "enterprise_size_exceeded")
      return `기업 규모 요건을 넘어 빼고 적었습니다(${enterpriseSizeBasis(deathDate, b.enterpriseSize ?? "sme")}).`;
    return excludedNoteText(deathDate)[reason];
  };
  // 같은 문장끼리 묶는다 — 규모 사유는 2017.2.6. 이전이면 중소·중견의 근거가 달라 문장이 갈린다
  const names = new Map<string, string[]>();
  for (const b of excluded ?? []) names.set(note(b), [...(names.get(note(b)) ?? []), b.label]);
  return [...names].map(([text, labels]) => `${labels.join(", ")} — ${text}`);
}

/**
 * familyBusinessDetail.deduction>0 시만 반환 (렌더 가드).
 * heirs·decedentName·decedentResidentNumber 전달 시 다(피상속인)·라(가업상속인) 인적사항 자동채움.
 * 식별정보·자산 수량/단가는 표시 전용(계산 미사용).
 */
export function buildBesshi1Data(
  result: InheritanceTaxResult,
  estateItems: EstateItem[] | undefined,
  familyBusinessInput?: FamilyBusinessInheritanceInput,
  heirs?: Heir[],
  decedentName?: string,
  decedentResidentNumber?: string,
  deathDate?: string,
): Besshi1Data | null {
  const fbd = result.deductionDetail.familyBusinessDetail;
  // 실제 공제액 기준 — 비거주자는 detail에 금액이 남아 있어도 공제는 0이다
  if (!fbd || (result.deductionDetail.familyBusinessDeduction ?? fbd.deduction) <= 0 || fbd.deduction <= 0) return null;

  const fbi = familyBusinessInput;
  const valuatedAmountOf = (id: string): number =>
    result.valuationResults.find((v) => v.estateItemId === id)?.valuatedAmount ?? 0;

  // 기업별 판정에서 뺀 가업의 재산은 적지 않는다
  const excludedIds = new Set(fbd.excludedEstateItemIds);
  const familyAssets = (estateItems ?? []).filter((e) => e.familyBusinessCategory != null && !excludedIds.has(e.id));
  const substitute = fbd.substituteBusiness;
  // 주 가업을 뺐으면 주 가업의 식별정보(가·다·라)는 다른 가업의 것이 아니다
  const mainInfo = substitute ? undefined : fbi;
  const substituteInfo = substitute?.businessKey ? fbi?.additionalFamilyBusinesses?.[substitute.businessKey - 1] : undefined;
  const excludedKeys = new Set(fbd.excludedBusinessKeys);

  // 마. 부표 1 작성방법 1·6 — 담보채무(개인)·사업무관자산(법인)을 뺀 금액. 가업상속인이 받은 몫만 적는다(상증령 §15⑤)
  const shareOf = new Map((fbd.heirShare?.assets ?? []).map((x) => [x.estateItemId, x]));
  const receivers = fbd.heirShare?.heirIds ?? [];
  let deducted = false;
  let partial = false;
  const assetRows: Besshi1AssetRow[] = familyAssets.flatMap((e) => {
    const valuated = valuatedAmountOf(e.id);
    const share = shareOf.get(e.id);
    const net = deductFromFamilyBusinessAsset(e, valuated, deathDate);
    const assetReceivers = share?.receiverIds ?? receivers;
    const part = share ? assetReceivers.reduce((sum, id) => sum + (share.weights[id] ?? 0), 0) : 1;
    const whole = share ? share.weightTotal : 1;
    if (share && part <= 0) return []; // 다른 상속인이 받은 자산
    const amount = share ? assetReceivers.reduce((sum, id) => sum + (share.byHeir[id] ?? 0), 0) : net;
    if (net !== valuated) deducted = true;
    if (part < whole) partial = true;
    const { quantityNum, unit } = familyBusinessQuantity(e);
    const received = quantityNum === undefined ? undefined : receivedQuantity(quantityNum, part, whole, unit);
    return [
      {
        kindLabel: FAMILY_BUSINESS_CATEGORY_LABEL[e.familyBusinessCategory!],
        quantity: received === undefined ? undefined : `${received.toLocaleString("ko-KR")}${unit}`,
        // 단가는 평가액 기준 — 가액은 차감한 금액이라 수량 × 단가와 다를 수 있다(항목 주석)
        unitPrice: quantityNum && quantityNum > 0 ? Math.floor(valuated / quantityNum) : undefined,
        amount,
        note: e.name?.trim() || undefined,
      },
    ];
  });
  // 공제액을 직접 입력하면 추가 가업을 읽지 않는다
  const classifiedIds = (estateItems ?? []).filter((e) => e.familyBusinessCategory != null).map((e) => ({ estateItemId: e.id }));
  const typedBusinesses = (fbd.usedDirectInput ? [] : (fbi?.additionalFamilyBusinesses ?? []).map((b, i) => ({ ...b, key: i + 1, name: b.label?.trim() || `추가 가업 ${i + 1}` }))).filter(
    (b) =>
      b.businessValue > 0 &&
      // 뺀 가업은 상호가 아니라 순번으로 거른다(상호가 같은 가업이 있을 수 있다)
      !excludedKeys.has(b.key) &&
      // 뺀 순번이 저장되지 않은 2016년 결과는 확인 칸으로 거른다
      !lacksScaleUpConfirmation(b, deathDate) &&
      linkedAssetIds(b, classifiedIds).length === 0,
  );
  const notes = [
    ...excludedBusinessNotes(fbd.excludedBusinesses, deathDate),
    ...(fbd.usedDirectInput ? [`바. 신고액 — 직접 입력한 공제액입니다. 마. 행은 가업으로 분류한 자산 전체입니다.`] : []),
    ...(deducted ? ["마. 가액 — 담보된 채무액·임대 부분 가액(개인가업)·사업무관자산 비율(법인가업)을 뺀 금액이라 수량 × 단가와 다릅니다(부표 1 작성방법 1·6)."] : []),
    ...(partial ? ["마. 수량·가액 — 가업상속인이 받은 몫입니다."] : []),
    ...((fbd.enterpriseSize ?? fbi?.enterpriseSize) === "medium" && !fbd.usedDirectInput && usesPriorYearRevenue(deathDate)
      ? ["2016.12.31. 이전 상속은 직전 사업연도 매출액으로 판정해 「직전 3개 사업연도 평균」 칸은 비웁니다."]
      : []),
    ...(fbd.manualValue !== undefined ? [`마. 가액 — 공제는 직접 입력한 가업상속재산가액 ${fbd.manualValue.toLocaleString("ko-KR")}원${fbd.manualValueAfterExclusion !== undefined ? `에서 200%를 넘은 가업상속인의 몫을 뺀 ${fbd.manualValueAfterExclusion.toLocaleString("ko-KR")}원` : ""}으로 계산했습니다.`] : []),
    ...typedBusinesses.map((b) => {
      // 순차공제에 0원으로 실린 가업 = 200%를 넘은 가업상속인의 몫(금액만 넣은 가업은 대표 가업상속인의 것)
      const dropped = fbd.multipleBusinessDetail?.lineItems.some((l) => l.businessKey === b.key && l.value === 0);
      return `마. 가액 — ${b.name} ${b.businessValue.toLocaleString("ko-KR")}원은 금액만 입력해 행이 없습니다. ${dropped ? `200%를 넘은 가업상속인의 몫이라 신고액에 넣지 않았습니다(${inheritanceDeductionArticles(deathDate).mediumGuard}).` : "신고액은 이 금액까지 넣어 한도 안에서 계산했습니다."}`;
    }),
  ];

  // 가. 상호(법인명) — 비상장 corpName ?? 상장 평가조서 ① 법인명(companyName) ?? 자산명
  const nameAsset = substitute ? familyAssets.find((e) => substitute.estateItemIds.includes(e.id)) : familyAssets[0];
  const businessName =
    nameAsset?.unlistedStockValuationV2?.corpName?.trim() ||
    nameAsset?.companyName?.trim() ||
    nameAsset?.name?.trim() ||
    substitute?.label?.trim() ||
    undefined;

  // 라. 가업상속인 (§4 식별)
  const fbHeirs = resolveFamilyBusinessHeirs(fbd, fbi, familyAssets, heirs);
  const fbHeir = fbHeirs[0];
  // 다. 최대주주 여부·지분율·재직기간 — 요건 판정에 쓴 값. 공제액 직접 입력은 요건을 판정하지 않는다
  const judged = mainInfo && mainInfo.businessType === "corporate" && !fbd.usedDirectInput;
  const majorShareholder =
    judged && deathDate
      ? resolveFamilyBusinessRequirements(mainInfo, undefined, deathDate).resolvedInput.decedentMajorShareholdingMet
      : mainInfo?.decedentMajorShareholdingMet;
  const ceoPeriods = (judged ? (mainInfo.decedentCEOPeriods ?? []) : []).filter((p) => p.startDate && p.endDate);

  return {
    // 가. 가업현황 — 상호는 자산명(Phase 2), 나머지 식별정보는 familyBusinessInput 표시 필드(Phase 3)
    businessName,
    bizNo: mainInfo?.businessRegistrationNumber?.trim() || undefined,
    representativeName: mainInfo?.representativeName?.trim() || undefined,
    residentId: mainInfo?.representativeResidentNumber?.trim() || undefined,
    openDate: mainInfo?.openingDate || undefined,
    industry: mainInfo?.industryName?.trim() || undefined,
    isSme: fbi ? (fbd.enterpriseSize ?? fbi.enterpriseSize) === "sme" : undefined,
    isMedium: fbi ? (fbd.enterpriseSize ?? fbi.enterpriseSize) === "medium" : undefined,
    isListed: deriveFamilyBusinessIsListed(familyAssets, mainInfo?.isListedOnExchange),
    avgRevenue3Y: usesPriorYearRevenue(deathDate) ? undefined : (substitute ? substituteInfo : fbi)?.averageRevenue3Y,
    operatingYears: fbd.operatingYears,
    isMajorShareholder: majorShareholder,
    decedentName: decedentName?.trim() || undefined,
    decedentResidentId: decedentResidentNumber?.trim() || undefined,
    ceoTenure: mainInfo?.decedentCeoTenure?.trim() || ceoPeriods.map((p) => `${p.startDate}~${p.endDate}`).join(", ") || undefined,
    shareRatio:
      mainInfo?.decedentShareRatio?.trim() ||
      (judged && mainInfo.decedentShareRatioNum != null ? `${ratePercent(mainInfo.decedentShareRatioNum)}%` : undefined),
    heirName: fbHeirs.map((h) => h.name?.trim()).filter(Boolean).join(", ") || undefined,
    heirResidentNumber: fbHeir?.residentNumber?.trim() || undefined,
    // 신규 구조화 필드(heirEngagementStartDate) 우선 — 미입력 시 legacy 텍스트(heirEngagementPeriod). (eligibility-autoderive)
    heirEngagement:
      (mainInfo?.heirEngagementStartDate ? `${mainInfo.heirEngagementStartDate}부터 종사` : undefined) ||
      mainInfo?.heirEngagementPeriod?.trim() ||
      undefined,
    officerAppointDate: mainInfo?.heirOfficerAppointDate || undefined,
    assetRows,
    notes,
    declaredAmount: fbd.deduction,
    appliedCap: fbd.appliedCap,
  };
}
