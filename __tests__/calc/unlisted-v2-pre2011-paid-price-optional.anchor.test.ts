/**
 * 2011.7.25. 전 평가기준일 — 유상증자·유상감자 1주당 납입·지급금액은 필수 아님 (⑧ ↔ ⑫ 격자).
 *
 * 1주당 금액은 상증령 §56⑤ 순손익액 가산·차감에만 쓰인다. §56⑤는 대통령령 제23040호(2011.7.25.)로 신설되어
 * 부칙 제5조에 따라 그 시행 후 상속·증여분부터 적용된다 — 그 전 평가는 엔진이 금액을 읽지 않는다(#3980).
 * 화면(CapitalChangeTable paidPriceRequired)·⑧ validateUnlistedStockV2·⑫ unlistedStockValuationV2Schema가
 * 같은 hasSection56PaidInRule로 필수 여부를 정한다.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { unlistedStockValuationV2Schema } from "@/lib/validators/unlisted-stock-valuation-v2.schema";
import { toDate } from "@/lib/api/date-coerce";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { UnlistedCapitalChange } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const d = (s: string) => toDate(s, "anchor");

function v2(evaluationDate: Date | undefined, change: UnlistedCapitalChange): UnlistedStockValuationInput {
  return {
    corpName: "㈜비상장",
    businessStartDate: d("1990-01-01"),
    evaluationDate: evaluationDate as Date,
    faceValuePerShare: 5_000,
    totalShares: 200_000,
    ownedShares: 1_000,
    isRealEstateHeavy: false,
    fiscalYears: [
      { fiscalYearLabel: "2010", fiscalYearEndDate: d("2010-12-31"), taxableIncome: 100_000_000 },
      { fiscalYearLabel: "2009", fiscalYearEndDate: d("2009-12-31"), taxableIncome: 200_000_000 },
      { fiscalYearLabel: "2008", fiscalYearEndDate: d("2008-12-31"), taxableIncome: 300_000_000 },
    ],
    capitalChanges: [change],
    netAssetValueRaw: {
      bsTotalAssets: 4_000_000_000, assetValuationDelta: 0,
      corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
      prepaidExpenses: 0, preGiftRetainedEarnings: 0,
      bsTotalLiabilities: 0, corporateTaxPayable: 0,
      farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
      retirementProvision: 0, otherProvision: 0,
      reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
    },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "large",
  };
}

const item = (input: UnlistedStockValuationInput): EstateItem =>
  ({
    id: "u", category: "unlisted_stock", name: "비상장", unlistedValuationMode: "formal",
    unlistedStockValuationV2: input,
  }) as unknown as EstateItem;

const PAID: UnlistedCapitalChange = { changeType: "paid_in", changeDate: d("2010-06-30"), sharesIssued: 100_000, pricePerShare: 0 };
const REDUCTION: UnlistedCapitalChange = { changeType: "capital_reduction", changeDate: d("2010-06-30"), sharesIssued: 10_000, pricePerShare: 0 };

const zodPriceIssue = (input: UnlistedStockValuationInput) => {
  const r = unlistedStockValuationV2Schema.safeParse(input);
  return r.success ? null : r.error.issues.find((x) => x.path.join(".") === "capitalChanges.0.pricePerShare")?.message ?? null;
};

describe("1주당 금액 미입력 — 평가기준일 2011.7.24. 통과 / 2011.7.25. 차단 (⑧·⑫ 같은 결론)", () => {
  it.each([
    ["유상증자", PAID, "유상증자(1번째)는 1주당 납입금액을 입력해야 합니다. (§56⑤)", "유상증자는 1주당 납입금액을 입력해야 합니다. (§56⑤)"],
    ["유상감자", REDUCTION, "유상감자(1번째)는 1주당 지급금액을 입력해야 합니다. (§56⑤)", "유상감자는 1주당 지급금액을 입력해야 합니다. (§56⑤)"],
  ])("%s", (_label, change, msg8, msg12) => {
    const before = v2(d("2011-07-24"), change);
    expect(validateUnlistedStockV2(item(before))).toBeNull();
    expect(zodPriceIssue(before)).toBeNull();

    const after = v2(d("2011-07-25"), change);
    expect(validateUnlistedStockV2(item(after))).toBe(`비상장주식 "비상장" — ${msg8}`);
    expect(zodPriceIssue(after)).toBe(msg12);
  });

  it("평가기준일 칸이 비면 ⑧은 상속개시일·증여일(fallback)로 판단 — 2011.7.24.이면 통과", () => {
    const blank = v2(undefined, PAID);
    expect(validateUnlistedStockV2(item(blank), { evaluationDateFallback: "2011-07-24" })).toBeNull();
    expect(validateUnlistedStockV2(item(blank), { evaluationDateFallback: "2011-07-25" })).toBe(
      `비상장주식 "비상장" — 유상증자(1번째)는 1주당 납입금액을 입력해야 합니다. (§56⑤)`,
    );
  });
});
