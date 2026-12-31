/**
 * 금융재산공제(§22) 폼 판정 — 단계 진행·안내가 ⑧·④와 같은 순 금융재산(직접 입력 우선, 빈칸이면 자동값)을 본다.
 */
import { suggestFarmingAssetValue, suggestNetFinancialAssets } from "@/lib/calc/inheritance-deduction-suggest";
import { isManualItemActive, type ChecklistFormSlice } from "@/lib/calc/inheritance-deduction-checklist";
import { parseAmount } from "@/lib/calc/number-parse";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { section22ConflictIssues, section22QuestionReasons } from "@/lib/tax-engine/section22-major-shareholder-conflict";
import type {
  DebtItem,
  EstateItem,
  FamilyBusinessInheritanceInput,
  FarmingInheritanceInput,
  Heir,
} from "@/lib/tax-engine/types/inheritance-gift.types";

/** 자동값과 다른 순 금융재산을 직접 넣었는가 — 넣었으면 자동값의 안내는 계산과 상관없다 */
export const isTypedNetFinancialOther = (raw: string, auto: number) => raw !== "" && parseAmount(raw) !== auto;

type Section22FormSlice = ChecklistFormSlice & {
  estateItems: EstateItem[];
  stockItems: EstateItem[];
  heirs: Heir[];
  debtItems: DebtItem[] | undefined;
  netFinancialAssets: string;
  deathDate: string;
  decedentType: "resident" | "non_resident";
  farming?: FarmingInheritanceInput;
  farmingAssetValue: string;
  familyBusiness?: FamilyBusinessInheritanceInput;
  familyBusinessValue: string;
  familyBusinessDirectAmount: string;
};

/** 단계 진행 — 최대주주로 답했는데 금융재산공제에 들어 있는 주식(⑧ `section22ConflictIssues`와 같은 술어) */
export function section22FormIssues(form: Section22FormSlice): string[] {
  const items = [...form.estateItems, ...form.stockItems].map(resolveActiveUnlistedValuation);
  // 물을 주식이 없으면 자동값을 재지 않는다 — 단계 배지가 렌더마다 부른다
  if (!items.some((i) => i.isSection22NotMajorConfirmed !== true && section22QuestionReasons(i).length > 0)) return [];
  const deathDate = form.deathDate || undefined;
  const fbActive = isManualItemActive(form, "familyBusiness");
  return section22ConflictIssues({
    estateItems: items,
    decedentType: form.decedentType,
    deathDate,
    heirs: form.heirs,
    deductionInput: {
      netFinancialAssets:
        form.netFinancialAssets === ""
          ? suggestNetFinancialAssets(items, form.debtItems, deathDate).value
          : parseAmount(form.netFinancialAssets),
      farming: form.farming,
      // 빈칸이면 ④(buildInput)와 같이 자동값 — 영농 요건 없이 분류만 해도 공제가 적용된다
      farmingAssetValue:
        form.farmingAssetValue === ""
          ? suggestFarmingAssetValue(items, form.farming, form.deathDate, form.heirs).value
          : parseAmount(form.farmingAssetValue),
      familyBusiness: fbActive ? form.familyBusiness : undefined,
      familyBusinessValue: fbActive ? parseAmount(form.familyBusinessValue) : undefined,
      familyBusinessDirectAmount: fbActive ? parseAmount(form.familyBusinessDirectAmount) : undefined,
    },
  }).map((i) => i.message);
}
