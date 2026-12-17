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

// 자동 선정 방식 (운영규정 §19·§20)
const cand = (name: string, roe: string, extra: Record<string, unknown> = {}) => ({
  name, industryCode: "26110", roe, totalAssets: 1_000_000, sales: 1_000_000,
  perShareOrdinaryIncome: 296, perShareNetAsset: 7_506, avgClosingPrice: 1_957,
  generalCriteriaMet: true, excludedEntity: false, ...extra,
});
const selTarget = { industryCode: "26110", totalAssets: 1_000_000, sales: 1_000_000, netIncome: 60_000, fiscalMonths: 12 };
const selSl = (candidates: unknown[], companies: unknown[] = []) => ({
  targetPerShareOrdinaryIncome: 4_205, targetPerShareNetAsset: 28_832, companies,
  selection: { target: selTarget, candidates },
});
const clm = (similarListed: unknown) => ({ method: "clm", taxpayerPerShareValuation: 0, similarListed });

const GRID: Array<[string, unknown, string | null]> = [
  ["자동 선정 · 정상", clm(selSl([cand("A", "0.08"), cand("B", "0.05")])), null],
  ["자동 선정 · 직접 입력과 함께", clm(selSl([cand("A", "0.08"), cand("B", "0.05")], [company])), "함께 쓸 수 없습니다"],
  ["자동 선정 · 자격 후보 0", clm(selSl([cand("A", "0.08", { generalCriteriaMet: false })])), "자동 선정 불가"],
  ["자동 선정 · 동률(가)", clm(selSl([cand("A", "0.06"), cand("B", "0.05")])), "「직접 입력」으로"],
  ["자동 선정 · 동률(나)", clm(selSl([cand("A", "0.07"), cand("B", "0.08"), cand("C", "0.08")])), "「직접 입력」으로"],
  ["자동 선정 · 선정 법인 종가 0", clm(selSl([cand("A", "0.08", { avgClosingPrice: 0 }), cand("B", "0.05")])), "2개월 종가평균액을 양수"],
  ["자동 선정 · 자본이익률 형식 오류", clm(selSl([cand("A", "abc")])), "자본이익률"],
  ["자동 선정 입력 있으나 DCF → 신청 평가액 0 차단", { method: "dcf", taxpayerPerShareValuation: 0, similarListed: selSl([cand("A", "0.08")]) }, "평가심의위 신청 평가액"],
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

describe("⑫ strip 가드 — selection이 Zod를 통과해 살아남는다", () => {
  it("parse 결과에 evaluationCommittee.similarListed.selection 보존", () => {
    const r = unlistedStockValuationV2Schema.safeParse({ ...v2Base, evaluationCommittee: clm(selSl([cand("A", "0.08"), cand("B", "0.05")])) });
    expect(r.success).toBe(true);
    const sel = (r as { data: { evaluationCommittee?: { similarListed?: { selection?: { candidates: unknown[] } } } } }).data
      .evaluationCommittee?.similarListed?.selection;
    expect(sel?.candidates).toHaveLength(2);
  });
});
