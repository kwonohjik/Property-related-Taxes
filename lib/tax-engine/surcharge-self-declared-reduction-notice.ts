/**
 * 리뷰 US-19 — 양도 주택의 「조특법 감면주택(5호)」 자기 선언이 다주택 중과를 뺐는데, 같은 주택에 입력한 §98 계열 감면은 엔진이 부적격으로 판정한 경우의 고지.
 *
 * 소득세법 시행령 §167의3①5호는 「「조세특례제한법」 제77조, 제98조의2, 제98조의3, 제98조의5부터 제98조의8까지, 제99조, 제99조의2 및 제99조의3에 따라
 * 양도소득세가 감면되는 주택」이다 — 감면이 성립해야 해당한다. 그렇다고 선언을 엔진 판정으로 덮으면 다른 조문 근거(비수도권 §98의2 등)가 있는
 * 정당한 선언까지 막는다. §77(수용)은 전액 §77 보상이면 엔진이 자동으로 잇지만(SR1225-60 · `surcharge-expropriation-5ho.ts`) 혼합 보상은 선언이 유일한 경로다. 그래서 계산은 그대로 두고 알린다(사용자 결정 2026-11-07 「결과 고지」).
 *
 * SR1225-142 — §77도 같은 고지를 받는다: 입력한 §77 감면이 성립하지 않으면(`expropriation5ho === "ineligible"`) 부적격 조문에 넣고, 근거가 될 수 있는 다른 조문 예시에서 뺀다.
 *   혼합 보상(`"mixed"`)은 요건 미충족이 아니라 5호를 어떻게 적용하는지 확인하지 못한 경우라 그 고지를 낸다.
 * SR1225-128 — §77은 2021.2.17. 시행본에서 5호에 들어왔다. 그 전 양도인데 5호 선언이 배제 근거이면 결론은 두고(결정 Q-50 가) 시행 시점을 알린다.
 */
import { SURCHARGE_EXCLUDED_INCOME_DEDUCTION_IDS, exclusionArticleLabel } from "./transfer-reductions/income-deduction-router";
import type { SurchargeExclusionByReduction } from "./transfer-reductions/income-deduction-router";
import type { SurchargeExclusionId } from "./transfer-reductions/income-deduction-router";
import type { HouseInfo, MultiHouseSurchargeResult } from "./types/multi-house-surcharge.types";
import { MULTI_HOUSE } from "./legal-codes";
import { TRANSFER } from "./legal-codes";
import { MIXED_EXPROPRIATION_DECLARED_NOTICE } from "./surcharge-expropriation-5ho";
import { EXPROPRIATION_5HO_EFFECTIVE_DATE } from "./surcharge-expropriation-5ho";

/** 부적격 조문 말고 5호의 근거가 될 수 있는 조문 예시 — 앞에서 두 개를 든다. */
const OTHER_ARTICLE_EXAMPLES: readonly SurchargeExclusionId[] = ["public_expropriation", "unsold_98_2", "new_99"];

const EXPROPRIATION_BEFORE_EFFECTIVE_NOTICE =
  `양도 주택을 「조특법 감면주택」으로 선언해 다주택 중과에서 뺐습니다. ${TRANSFER.REDUCTION_PUBLIC_EXPROPRIATION}(공익사업용 토지 등)은 2021.2.17. 이후 양도분부터 ` +
  `${MULTI_HOUSE.TAX_INCENTIVE_HOUSE_5_BASIS}에 들어 있습니다 — §77을 이유로 선언했다면 이 양도일은 5호에 들어 있지 않은 때이므로 선언을 끄세요(확인 필요).`;

export function selfDeclaredReductionHouseNotices(
  /** 감면 표지 주입 **전** 명부 — 양도 주택 행의 선언이 사용자 것인지 본다 */
  houses: readonly HouseInfo[],
  sellingId: string,
  transferDate: Date,
  reductions: ReadonlyArray<{ type: string }> | undefined,
  exclusion: SurchargeExclusionByReduction,
  result: Pick<MultiHouseSurchargeResult, "exclusionReasons">,
): string[] {
  if (exclusion.excluded) return [];
  if (houses.find((h) => h.id === sellingId)?.isTaxSpecialExemption !== true) return [];
  if (!result.exclusionReasons.some((r) => r.type === "tax_special_exemption")) return [];
  if (exclusion.expropriation5ho === "mixed") return [MIXED_EXPROPRIATION_DECLARED_NOTICE];
  const beforeEffective = transferDate < EXPROPRIATION_5HO_EFFECTIVE_DATE;
  const notices = beforeEffective ? [EXPROPRIATION_BEFORE_EFFECTIVE_NOTICE] : [];
  const entered = (reductions ?? [])
    .map((r) => r.type)
    .filter(
      (t): t is SurchargeExclusionId =>
        (SURCHARGE_EXCLUDED_INCOME_DEDUCTION_IDS as readonly string[]).includes(t) || (t === "public_expropriation" && exclusion.expropriation5ho === "ineligible"),
    );
  if (entered.length === 0) return notices;
  const articles = [...new Set(entered.map(exclusionArticleLabel))].join("·");
  const others = OTHER_ARTICLE_EXAMPLES.filter((id) => !entered.includes(id) && !(beforeEffective && id === "public_expropriation"))
    .slice(0, 2)
    .map((id) => exclusionArticleLabel(id).replace("조특법 ", ""))
    .join("·");
  return [
    ...notices,
    `양도 주택을 「조특법 감면주택」으로 선언해 다주택 중과에서 뺐지만, 입력한 ${articles} 감면은 요건을 충족하지 않아 적용되지 않습니다. ` +
      `이 선언은 그 주택이 다른 조문(조세특례제한법 ${others} 등)에 따라 양도소득세가 감면되는 주택일 때만 유효합니다 ` +
      `(${MULTI_HOUSE.TAX_INCENTIVE_HOUSE_5_BASIS}) — 해당하지 않으면 선언을 끄세요(확인 필요).`,
  ];
}
