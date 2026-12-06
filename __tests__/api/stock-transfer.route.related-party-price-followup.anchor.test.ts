/**
 * 후속 PR-A 주식 route anchor — 특수관계 없는 법인(소득세법 §96③2호 나목 · 시행령 §161의3) · 취득측 특수관계법인 시가 선택 입력
 * 기준 시료는 주식 route anchor(related-party-price.anchor)와 같다 — 비상장 소액주주 20% · 양도 5억 · 취득 1억 · 양도 2026-06-01.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/stock-transfer/route";
import {
  RELATED_PARTY_REVERSE_DIRECTION_NOTICE,
  RELATED_PARTY_SALE_GIFT_TAX_NOTICE,
} from "@/lib/tax-engine/related-party-price-notices";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
async function post(body: unknown, url = "http://localhost/api/calc/stock-transfer"): Promise<{ status: number; json: J }> {
  const res = await POST(
    new NextRequest(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  return { status: res.status, json: await res.json() };
}
async function ok(body: unknown): Promise<J> {
  const r = await post(body);
  expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
  return r.json.result;
}
async function rejected(body: unknown, path: string, messagePart?: string): Promise<void> {
  const r = await post(body);
  expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(400);
  const issues = (r.json.issues ?? []) as { path: (string | number)[]; message: string }[];
  const hit = issues.find((i) => i.path.join(".") === path);
  expect(hit, `issues=${JSON.stringify(issues).slice(0, 400)}`).toBeDefined();
  if (messagePart) expect(hit!.message).toContain(messagePart);
}
/** 조정이 일어났을 때만 붙는 배지 마커 — «조정 입력 ≡ 손으로 넣은 값» 비교에서는 조정 echo처럼 뗀다(PR-6) */
const RP_MARKERS = ["§96③양도가액조정", "§163⑩취득가액가산"];
/** 조정 echo·그에 딸린 고지를 뗀 결과 */
function core(result: J): J {
  const { relatedPartyPriceAdjustment: echo, warnings, securitiesTransactionTax: stx, transferPrice, acquisitionPrice, ownTransferPrice, ownAcquisitionPrice, appliedRules, ...rest } = result;
  void echo; void warnings; void stx; void transferPrice; void acquisitionPrice; void ownTransferPrice; void ownAcquisitionPrice;
  return { ...rest, appliedRules: (appliedRules as string[]).filter((r) => !RP_MARKERS.includes(r)) };
}

/** PR-0 probe 가정 — 비상장 소액주주(20%) · 1,000주 · 양도 5억 · 취득 1억 · 취득 2020-01-01 · 양도 2026-06-01 */
const BASE = {
  marketType: "unlisted",
  isMajorShareholder: false,
  selfShareRatio: 0.001,
  selfMarketCap: 1e8,
  isLargestShareholderGroup: false,
  combinedShareRatio: 0,
  combinedMarketCap: 0,
  priorYearEndDate: "2025-12-31",
  isQualifyingBlockShareholder: false,
  isHeavyRealEstateForRate: false,
  isHeavyRealEstateForValuation: false,
  isSmallMediumEnterprise: false,
  isMidsizeEnterprise: false,
  isListedSmallShareholder: false,
  isVentureCompany: false,
  isKOTCTrading: false,
  acquisitionDate: "2020-01-01",
  transferDate: "2026-06-01",
  shareCount: 1000,
  totalIssuedShares: 1_000_000,
  acquisitionCause: "purchase",
  transferPriceMode: "actual",
  transferActualInputMode: "per_share",
  perShareTransferPrice: 500_000,
  acquisitionMode: "actual",
  perShareAcquisitionPrice: 100_000,
  acquiredBeforeListing: false,
  tradingHaltAtTransfer: false,
  bookLost: false,
  expenseMode: "actual",
  filingType: "preliminary",
  filingDate: "2026-08-31",
  isElectronicFiling: false,
  filingViolation: "none",
  isFraudulent: false,
  isInternationalTransaction: false,
  realEstateGroupBasicDeductionUsed: 0,
};
/** 취득측 케이스 — 양도가 8억 */
const ACQ_BASE = { ...BASE, perShareTransferPrice: 800_000 };


const CORP = { ...BASE, rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: 100_000_000, rpSaleJustifiableReason: "none" };

describe("양도측 — 특수관계 없는 법인", () => {
  it("2026.1.1. 이후 + 처분 없음 → 교재 B와 같다: 5억 → 4억 · 산출세액 79,500,000 → 59,500,000(개인 B와 같음)", async () => {
    const r = await ok({ ...CORP, rpSaleCorpDisposition: "no" });
    expect(r.transferPrice).toBe(400_000_000);
    expect(r.calculatedTax).toBe(59_500_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({ counterparty: "unrelated_corp", status: "applied", basis: "96_3_2_ga", giftAmount: 100_000_000 });
    const person = await ok({ ...BASE, rpSaleCounterparty: "unrelated", rpSaleMarketValue: 100_000_000, rpSaleJustifiableReason: "none" });
    expect(person.calculatedTax).toBe(r.calculatedTax);
  });
  it("처분 있음 → 400(rpSaleCorpDisposition) · 영 §161의3 안내", async () => {
    await rejected({ ...CORP, rpSaleCorpDisposition: "yes" }, "rpSaleCorpDisposition", "소득세법 시행령 §161의3");
  });
  it("처분 미선택 → 400(rpSaleCorpDisposition)", async () => {
    await rejected(CORP, "rpSaleCorpDisposition");
  });
  it("처분 모름 → 4억 계산 + 확인 필요 고지 한 번", async () => {
    const r = await ok({ ...CORP, rpSaleCorpDisposition: "unknown" });
    expect(r.transferPrice).toBe(400_000_000);
    expect((r.warnings as string[]).filter((w) => w.includes("배당·기타소득 처분 여부를 모름"))).toHaveLength(1);
  });
  it("2025-12-31 양도 → 질문 없이 4억 · 2026-01-01은 처분 필수", async () => {
    const r = await ok({ ...CORP, transferDate: "2025-12-31" });
    expect(r.transferPrice).toBe(400_000_000);
    await rejected({ ...CORP, transferDate: "2026-01-01" }, "rpSaleCorpDisposition");
  });
});

describe("취득측", () => {
  it("특수관계 없는 법인 → 교재 D와 같다: 취득 1억/시가 5억 → 2억 · 산출세액 119,500,000", async () => {
    const r = await ok({ ...ACQ_BASE, rpAcqCounterparty: "unrelated_corp", rpAcqWholeSold: "yes", rpAcqMarketValue: 500_000_000, rpAcqJustifiableReason: "none", rpAcqGiftTaxed: "yes" });
    expect(r.relatedPartyPriceAdjustment.purchase).toMatchObject({ counterparty: "unrelated_corp", adjustedPrice: 200_000_000 });
    expect(r.calculatedTax).toBe(119_500_000);
  });
  it("특수관계법인 시가 미입력 + 처분금액 2천만 → 취득가액 1억2천만(손으로 넣은 값과 같다) · 시가 키 미전송도 같다", async () => {
    const withZero = await ok({ ...ACQ_BASE, rpAcqCounterparty: "related_corp", rpAcqCorpDisposition: "yes", rpAcqCorpDispositionAmount: 20_000_000 });
    expect(withZero.relatedPartyPriceAdjustment.purchase).toMatchObject({ basis: "163_10_2", contractPrice: 100_000_000, adjustedPrice: 120_000_000 });
    const manual = await ok({ ...ACQ_BASE, perShareAcquisitionPrice: 120_000 });
    expect(withZero.transferIncome).toBe(manual.transferIncome);
    expect(withZero.calculatedTax).toBe(manual.calculatedTax);
  });
  it("시가 필수는 그대로 — 취득측 개인·비특수 법인은 시가 없으면 400", async () => {
    for (const cp of ["related_person", "unrelated_corp"]) {
      await rejected({ ...ACQ_BASE, rpAcqCounterparty: cp, rpAcqWholeSold: "yes", rpAcqJustifiableReason: "none", rpAcqGiftTaxed: "yes" }, "rpAcqMarketValue");
    }
  });
});
