/**
 * 금융재산공제 §22② 최대주주와 다른 칸의 최대주주 답이 어긋나는 주식 — ⑧·⑫·주식 카드·결과 고지 공용.
 *
 * 법 §22②는 「대통령령으로 정하는 최대주주 또는 최대출자자가 보유하고 있는 주식등」을 금융재산에서 뺀다. 가업(상증령 §15③)·
 * 영농(§16②2호나목)의 최대주주등은 그 정의(§19②)를 그대로 쓰고, 할증평가(§53④)의 최대주주도 그 집단 안의 1인이다.
 * 다만 할증 대상과 §22② 대상이 언제나 같은지는 조문만으로 확인되지 않아 자동으로 빼지 않고, 답을 고를 때까지
 * 막는다(사용자 결정 2026-12-25).
 */
import { farmingYearsAnswerHolds } from "./data/farming-deduction-limit";
import { suggestFarmingAssetValue } from "@/lib/calc/farming-asset-value-suggest";
import { resolveFamilyBusinessRequirements } from "./deductions/family-business-autoderive";
import { isFinancialAssetEligible } from "./inheritance-tax-financial-eligibility";
import { distinctNames } from "./distinct-names";
import { isFormalUnlistedV2 } from "./valuation/unlisted-display-mode";
import type { EstateItem, Heir, InheritanceDeductionInput } from "./types/inheritance-gift.types";

export type MajorShareholderDeclaration = "premium" | "family_business" | "farming";

export const MAJOR_SHAREHOLDER_DECLARATION_LABELS: Record<MajorShareholderDeclaration, string> = {
  premium: "최대주주 할증평가",
  family_business: "가업상속공제",
  farming: "영농상속공제",
};

const isStock = (item: EstateItem) => item.category === "listed_stock" || item.category === "unlisted_stock";

/** §63③ 할증 대상으로 답했는가 — 지금 쓰는 평가 방식의 칸만 읽는다(다른 방식에 남은 답은 계산에 쓰지 않는다) */
function declaredByPremium(item: EstateItem): boolean {
  return (isFormalUnlistedV2(item) ? item.unlistedStockValuationV2?.isMaxShareholder : item.isMaxShareholder) === true;
}

type DeclarationInput = Pick<
  InheritanceDeductionInput,
  "familyBusiness" | "familyBusinessValue" | "familyBusinessDirectAmount" | "farming" | "farmingAssetValue"
>;

/** 가업 법인 주식의 최대주주 요건을 충족으로 답했는가. 요건 없이 가액·공제액만 넣은 경우도 공제를 신청한 것이다 */
function familyBusinessDeclares(di: DeclarationInput, deathDate: string | undefined): boolean {
  if ((di.familyBusinessDirectAmount ?? 0) > 0) return true;
  const fb = di.familyBusiness;
  if (!fb) return (di.familyBusinessValue ?? 0) > 0;
  // 추가 가업은 기업별 확인 칸
  if (fb.additionalFamilyBusinesses?.some((b) => b.businessType === "corporate" && b.decedentMajorShareholdingMet === true))
    return true;
  return (
    fb.businessType === "corporate" &&
    !!deathDate &&
    resolveFamilyBusinessRequirements(fb, undefined, deathDate).resolvedInput.decedentMajorShareholdingMet === true
  );
}

/**
 * 영농 법인 주식을 영농상속재산으로 다루는가. 「개인」 유형의 자동 합계에는 법인 주식이 들지 않는다(§16⑤) —
 * 직접 입력한 금액이 그 합계를 넘을 때만 주식을 넣은 것으로 본다. ④는 자동 합계도 같은 칸에 싣는다.
 */
function farmingDeclares(
  di: DeclarationInput,
  estateItems: readonly EstateItem[],
  heirs: Heir[] | undefined,
  deathDate: string | undefined,
): boolean {
  if (!di.farming) return (di.farmingAssetValue ?? 0) > 0;
  if (di.farming.type === "corporate")
    return farmingYearsAnswerHolds(di.farming.decedentCorporateMet, di.farming.decedentCorporateAnsweredYears, deathDate);
  const typed = di.farmingAssetValue ?? 0;
  if (typed <= 0 || !estateItems.some((i) => isStock(i) && i.farmingCategory === "corporate_stock")) return false;
  return typed > suggestFarmingAssetValue([...estateItems], di.farming, deathDate, heirs).value;
}

// 지분율만 넣고 10년 보유 요건이 모자란 가업은 요건 미충족이라 선언으로 보지 않는다(공제도 적용되지 않는다)
/** 이 주식을 최대주주 주식이라고 답한 곳 */
function declarationsOf(item: EstateItem, by: { familyBusiness: boolean; farming: boolean }): MajorShareholderDeclaration[] {
  if (!isStock(item)) return [];
  const out: MajorShareholderDeclaration[] = [];
  if (declaredByPremium(item)) out.push("premium");
  if (item.familyBusinessCategory === "corporate_stock" && by.familyBusiness) out.push("family_business");
  if (item.farmingCategory === "corporate_stock" && by.farming) out.push("farming");
  return out;
}

/**
 * 주식 카드의 질문 노출 — 카드는 가업·영농 요건 답을 모르므로 분류만 본다(막는 조건보다 넓다 — 막혔는데 고를 칸이 없는 일이 없다).
 * 이미 금융재산공제에서 빠진 주식에는 묻지 않는다.
 */
export function section22QuestionReasons(item: EstateItem): MajorShareholderDeclaration[] {
  return isFinancialAssetEligible(item) ? declarationsOf(item, { familyBusiness: true, farming: true }) : [];
}

export interface Section22Declaration {
  item: EstateItem;
  index: number;
  /** 화면에 부를 이름 — 이름이 같거나 없는 주식은 순번으로 가른다 */
  name: string;
  reasons: MajorShareholderDeclaration[];
}

/** 최대주주로 답했는데 금융재산공제에 들어가 있는 주식 (공제가 0이면 결과가 같으므로 묻지 않는다) */
export function section22DeclaredButIncluded(input: {
  estateItems: readonly EstateItem[];
  deductionInput: DeclarationInput & Pick<InheritanceDeductionInput, "netFinancialAssets">;
  decedentType?: string;
  deathDate?: string;
  /** 영농 자동 합계의 상속인·법정상속분 (④와 같은 목록) */
  heirs?: Heir[];
}): Section22Declaration[] {
  if (input.decedentType === "non_resident" || !((input.deductionInput.netFinancialAssets ?? 0) > 0)) return [];
  const by = {
    familyBusiness: familyBusinessDeclares(input.deductionInput, input.deathDate),
    farming: farmingDeclares(input.deductionInput, input.estateItems, input.heirs, input.deathDate),
  };
  const names = distinctNames(
    input.estateItems.map((i) => i.name?.trim() || (i.category === "listed_stock" ? "상장주식" : "비상장주식")),
  );
  return input.estateItems.flatMap((item, index) => {
    const reasons = isFinancialAssetEligible(item) ? declarationsOf(item, by) : [];
    return reasons.length > 0 ? [{ item, index, name: names[index], reasons }] : [];
  });
}

export const section22ReasonText = (reasons: MajorShareholderDeclaration[]) =>
  reasons.map((r) => MAJOR_SHAREHOLDER_DECLARATION_LABELS[r]).join("·");

/** ⑧·⑫·단계 진행 공용 — 답을 고르지 않은 주식 */
export function section22ConflictIssues(
  input: Parameters<typeof section22DeclaredButIncluded>[0],
): { path: (string | number)[]; message: string }[] {
  return section22DeclaredButIncluded(input)
    .filter(({ item }) => item.isSection22NotMajorConfirmed !== true)
    .map(({ index, name, reasons }) => ({
      path: ["estateItems", index, "isSection22MajorShareholder"],
      message: `주식 "${name}" — ${section22ReasonText(reasons)}에서 최대주주 주식으로 다루는데 금융재산공제에도 들어 있습니다. 주식 카드에서 금융재산공제의 최대주주 「해당」·「해당 안 함」을 고르세요 (상증법 §22②).`,
    }));
}
