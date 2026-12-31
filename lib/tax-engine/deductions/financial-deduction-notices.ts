/**
 * 금융재산 상속공제(§22) 고지 — 결과 「주의 사항」·PDF와 입력 화면이 같은 문구를 쓴다. 계산을 바꾸지 않는다.
 */
import { INH } from "../legal-codes";
import { isCorporateBondItem } from "../inheritance-tax-financial-eligibility";
import { section22DeclaredButIncluded, section22ReasonText } from "../section22-major-shareholder-conflict";
import type { EstateItem, ExemptionItemResult, InheritanceTaxInput } from "../types/inheritance-gift.types";
import type { FinancialDeductionDetail } from "../types/inheritance-deduction-detail.types";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

const HOW_TO_FIX = "그 금액을 뺀 순 금융재산을 「공제·세액공제」 단계에 직접 넣으세요.";

/** N-56 — 채무를 한 금액으로 넣으면 금융회사 채무를 가려낼 수 없다 */
export const aggregateDebtFinancialNotice = (debts: number) =>
  `「공과금 + 채무」 칸에 한 금액으로 넣은 ${won(debts)}은 순 금융재산에서 빼지 않았습니다. 금융재산공제는 입증된 금융회사 채무를 뺀 금액으로 계산하는데(${INH.FINANCIAL_ASSET_SCOPE_ENF}④), 이 칸으로는 금융회사 채무가 얼마인지 알 수 없습니다. 금융회사 채무가 들어 있으면 채무를 항목별로 입력하거나, ${HOW_TO_FIX}`;

/** 재산 종류를 가리지 않아 금융재산일 수 있는 비과세·불산입 항목 (금양임야·묘토·족보와 제구는 금융재산이 아니다) */
const POSSIBLY_FINANCIAL_EXEMPTIONS: ReadonlySet<string> = new Set([
  "inh_state_bequest",
  "inh_public_interest",
  "inh_public_trust",
  "inh_disaster_relief",
  "inh_political_party",
  "inh_welfare_fund_bequest",
  "inh_state_donation",
]);

/** N-55 — 과세가액에 들어가지 않는 금융재산. 확인된 해석은 공익법인 출연(§16) 사안이라 나머지는 단정하지 않는다 */
export function exemptFinancialNotice(items: { ruleId: string; amount: number }[]): string | undefined {
  const sum = (match: (id: string) => boolean) => items.reduce((s, i) => s + (match(i.ruleId) ? i.amount : 0), 0);
  const donated = sum((id) => id === "inh_public_interest");
  const others = sum((id) => POSSIBLY_FINANCIAL_EXEMPTIONS.has(id) && id !== "inh_public_interest");
  if (donated + others <= 0) return undefined;
  return [
    donated > 0 &&
      `공익법인에 출연해 과세가액에 넣지 않은 재산 ${won(donated)}에 금융재산이 들어 있으면 그 금융재산은 금융재산공제 대상이 아닙니다(서면4팀-3277, 조심2012서0122).`,
    others > 0 &&
      `그 밖의 비과세·과세가액 불산입 재산 ${won(others)}에 금융재산이 들어 있으면 금융재산공제 대상이 아닐 수 있습니다. 직접 답한 해석례는 찾지 못했습니다(확인 필요).`,
    `어느 재산인지 입력받지 않아 순 금융재산에서 빼지 않았습니다. 빼려면 ${HOW_TO_FIX}`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** N-57 — 거래소에서 거래되지 않는 회사채는 취급·발행 방식에 따라 갈려 기본으로 넣지 않는다 */
export function excludedBondNotice(items: readonly EstateItem[]): string | undefined {
  const names = items
    .filter((i) => isCorporateBondItem(i) && i.cbTradedOnExchange !== true && i.isFinancialAssetForDeduction === undefined)
    .map((i) => i.name?.trim() || "전환사채등");
  if (names.length === 0) return undefined;
  return `거래소에서 거래되지 않는 전환사채·신주인수권부사채(${names.join(", ")})는 금융재산공제에 넣지 않았습니다. 금융회사가 취급했거나 발행회사가 직접 모집·매출한 회사채(${INH.FINANCIAL_ASSET_SCOPE_RULE} 2호)이면 재산 카드의 「추가 옵션」에서 「§22 금융재산공제 대상」을 켜세요. 그 밖의 사모 회사채를 직접 다룬 해석례는 찾지 못했습니다(확인 필요).`;
}

export const typedNetFinancialNote = (itemized: number) =>
  `순금융재산가액은 직접 입력한 금액입니다. 재산·채무 카드로 구한 금액은 ${won(itemized)}입니다.`;

export function financialDeductionNotices(args: {
  deduction: number;
  detail: FinancialDeductionDetail | undefined;
  input: InheritanceTaxInput;
  exemptionItems: ExemptionItemResult[] | undefined;
}): string[] {
  const { deduction, detail, input, exemptionItems } = args;
  if (input.decedentType === "non_resident") return [];
  const out: (string | undefined)[] = [];
  // 순 금융재산을 직접 넣었으면 채무·출연재산·회사채를 이미 반영했을 수 있다 — 자동값을 쓴 때만 알린다
  if (detail?.itemizedNetFinancial === undefined) {
    if (deduction > 0) {
      if (!input.debtItems?.length && input.debts > 0) out.push(aggregateDebtFinancialNotice(input.debts));
      out.push(exemptFinancialNotice((exemptionItems ?? []).map((i) => ({ ruleId: i.ruleId, amount: i.exemptAmount }))));
    }
    out.push(excludedBondNotice(input.estateItems));
  } else if (detail.itemizedNetFinancial === 0 && deduction > 0) {
    // 카드로 구한 금액이 없는데 공제가 있다 — 카드를 지운 뒤 칸에 남은 값일 수 있다
    out.push(typedNetFinancialNote(0));
  }
  for (const { name, reasons } of section22DeclaredButIncluded(input)) {
    out.push(
      `주식 "${name}" — ${section22ReasonText(reasons)}에서 최대주주 주식으로 다루지만 ${INH.FINANCIAL_DEDUCTION}② 최대주주에는 「해당 안 함」으로 골라 금융재산공제에 넣었습니다. ` +
        (reasons.some((r) => r !== "premium")
          ? `가업·영농상속공제의 최대주주등은 ${INH.FINANCIAL_ASSET_SCOPE_ENF}②의 최대주주와 같은 정의입니다(확인 필요).`
          : `${INH.FINANCIAL_ASSET_SCOPE_ENF}②는 최대주주 1인과 그의 특수관계인 모두를 대상으로 합니다(확인 필요).`),
    );
  }
  return out.filter((n): n is string => n !== undefined);
}
