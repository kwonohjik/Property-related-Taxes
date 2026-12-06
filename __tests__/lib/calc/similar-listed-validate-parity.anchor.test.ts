/**
 * 유사상장법인 비교평가 계산기 — ⑧(validateUnlistedStockV2) ↔ ⑫(Zod) 격자 대조
 *
 * 계산기 ON이면 신청 평가액 0을 막지 않고 계산기 입력(양수)을 검증한다. OFF면 종전대로 신청 평가액 > 0.
 * 두 층이 같은 술어(`isSimilarListedActive`·`similarListedInputError`)를 쓰는지 격자로 고정한다.
 */

import { describe, it, expect } from "vitest";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { unlistedStockValuationV2Schema } from "@/lib/validators/unlisted-stock-valuation-v2.schema";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const fy = (offset: number) => ({
  fiscalYearLabel: String(2026 - offset),
  fiscalYearEndDate: new Date(2026 - offset, 11, 31),
  taxableIncome: 0,
});
const v2Base = {
  corpName: "테스트법인",
  businessStartDate: new Date(2010, 0, 1),
  evaluationDate: new Date(2026, 0, 1),
  faceValuePerShare: 5000,
  totalShares: 1000,
  ownedShares: 100,
  isRealEstateHeavy: false,
  fiscalYears: [fy(1), fy(2), fy(3)],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 0, assetValuationDelta: 0, corpTaxReservedAmount: 0,
    paidInCapitalIncrease: 0, otherEarnedRights: 0, prepaidExpenses: 0,
    preGiftRetainedEarnings: 0, bsTotalLiabilities: 0, corporateTaxPayable: 0,
    farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0,
    otherProvision: 0, reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.1,
  isMaxShareholder: false,
  companySize: "large",
};

const company = { name: "F", avgClosingPrice: 1_957, perShareOrdinaryIncome: 296, perShareNetAsset: 7_506 };
const sl = { targetPerShareOrdinaryIncome: 4_205, targetPerShareNetAsset: 28_832, companies: [company] };

const fe8 = (ec: unknown) =>
  validateUnlistedStockV2(
    { id: "s1", category: "unlisted_stock", name: "甲", unlistedStockValuationV2: { ...v2Base, evaluationCommittee: ec } } as unknown as EstateItem,
    { evaluationDateFallback: "2026-01-01" },
  );
const zodIssue = (ec: unknown) => {
  const r = unlistedStockValuationV2Schema.safeParse({ ...v2Base, evaluationCommittee: ec });
  return r.success ? null : r.error.issues.find((i) => i.path[0] === "evaluationCommittee")?.message ?? null;
};

const GRID: Array<[string, unknown, string | null]> = [
  ["계산기 ON · 입력 정상 · 신청 평가액 0", { method: "clm", taxpayerPerShareValuation: 0, similarListed: sl }, null],
  ["계산기 ON · 평가대상 경상이익 0", { method: "clm", taxpayerPerShareValuation: 0, similarListed: { ...sl, targetPerShareOrdinaryIncome: 0 } }, "1주당 경상이익·1주당 순자산가액을 양수로"],
  ["계산기 ON · 유사법인 0개", { method: "clm", taxpayerPerShareValuation: 0, similarListed: { ...sl, companies: [] } }, "1개 이상 4개 이하"],
  ["계산기 ON · 유사법인 5개", { method: "clm", taxpayerPerShareValuation: 0, similarListed: { ...sl, companies: [company, company, company, company, company] } }, "1개 이상 4개 이하"],
  ["계산기 ON · 유사법인 경상이익 음수", { method: "clm", taxpayerPerShareValuation: 0, similarListed: { ...sl, companies: [{ ...company, perShareOrdinaryIncome: -1 }] } }, "1번째 유사상장법인(F)"],
  ["계산기 입력 있으나 DCF → 신청 평가액 0 차단", { method: "dcf", taxpayerPerShareValuation: 0, similarListed: sl }, "평가심의위 신청 평가액"],
  ["계산기 OFF · 신청 평가액 0 차단", { method: "clm", taxpayerPerShareValuation: 0 }, "평가심의위 신청 평가액"],
  ["계산기 OFF · 신청 평가액 양수", { method: "clm", taxpayerPerShareValuation: 12_000 }, null],
];

describe("⑧ ↔ ⑫ 격자", () => {
  for (const [label, ec, expected] of GRID) {
    it(label, () => {
      const a = fe8(ec);
      const b = zodIssue(ec);
      if (expected === null) {
        expect(a ?? "").not.toMatch(/평가심의위 신청 평가액|유사상장법인 비교평가/);
        expect(b).toBeNull();
      } else {
        expect(a).toContain(expected);
        expect(b).toContain(expected);
      }
    });
  }
});
