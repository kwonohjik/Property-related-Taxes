/**
 * 특수관계인 등 고가양도·저가양수 가격 조정 — 주식 양도세 route anchor (소득세법 §96③ · 시행령 §163⑩)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §6 PR-3 · §7.3
 * 교재 문제 03(X·Y·B·C·D) — 양도가액 3억 / 6.5억 / 4억, 취득가액 3.5억 / 2억 — 이 route 입력(⑫→⑭→엔진)으로 닿아 세액까지 나오는지 본다.
 *
 * 🔑 핵심 검증은 **「조정 입력 route ≡ 조정값을 손으로 넣은 route」** — STEP 2.5 훅이 환산 분자·기본공제·세율 구간에 조정값을 한 번만 전달한다는 증거.
 *    세액 기대값은 PR-0 probe 실측(계획서 「PR-0 probe 실측」 주식 표)이며, 취득가·보유기간 등 교재가 주지 않은 값은 그 표의 가정값이다
 *    (양도측: 취득가 1억·취득 2020-01-01 / 취득측: 양도가 8억). 비상장 소액주주 20% 단일세율.
 * 🔴 증권거래세는 조정 전 거래대가 기준이다(증권거래세법 §7 — 실제 양도가액이 과세표준).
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

/** 조정 입력만 — 다른 기준 입력(상장·환산·K-OTC 등)에 덧입힐 때 쓴다 */
const RP_X = { rpSaleCounterparty: "related_corp", rpSaleMarketValue: 300_000_000, rpSaleCorpDisposition: "yes" };
const RP_Y = { rpSaleCounterparty: "related_person", rpSaleMarketValue: 500_000_000 };
const RP_C = { rpAcqCounterparty: "related_person", rpAcqWholeSold: "yes", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes" };
const X = { ...BASE, ...RP_X };
const Y = { ...BASE, perShareTransferPrice: 1_000_000, ...RP_Y };
const B = { ...BASE, rpSaleCounterparty: "unrelated", rpSaleMarketValue: 100_000_000, rpSaleJustifiableReason: "none" };
const C = { ...ACQ_BASE, ...RP_C };
const D = { ...ACQ_BASE, rpAcqCounterparty: "unrelated", rpAcqWholeSold: "yes", rpAcqMarketValue: 500_000_000, rpAcqJustifiableReason: "none", rpAcqGiftTaxed: "yes" };

describe("교재 문제 03 — 주식 route층 A-S1~A-S5 (세액은 PR-0 probe 실측)", () => {
  it("A-S1 X 특수관계법인(소득처분 있음): 양도가액 5억 → 시가 3억 · 산출세액 79,500,000 → 39,500,000", async () => {
    expect((await ok(BASE)).calculatedTax).toBe(79_500_000);
    const r = await ok(X);
    expect(r.transferPrice).toBe(300_000_000);
    expect(r.transferIncome).toBe(200_000_000);
    expect(r.calculatedTax).toBe(39_500_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({
      status: "applied", basis: "96_3_1", contractPrice: 500_000_000, adjustedPrice: 300_000_000, giftAmount: 0, disposalAdjustment: 200_000_000,
    });
    expect(r.relatedPartyPriceAdjustment.purchase).toBeUndefined();
  });
  it("A-S2 Y 부친(특수관계인): 10억 → 6.5억 · 증여재산가액 3.5억 · 산출세액 179,500,000 → 109,500,000", async () => {
    expect((await ok({ ...BASE, perShareTransferPrice: 1_000_000 })).calculatedTax).toBe(179_500_000);
    const r = await ok(Y);
    expect(r.transferPrice).toBe(650_000_000);
    expect(r.calculatedTax).toBe(109_500_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({
      status: "applied", basis: "96_3_2_ga", contractPrice: 1_000_000_000, adjustedPrice: 650_000_000, giftAmount: 350_000_000, priceDifference: 500_000_000, deduction: 150_000_000,
    });
    expect(r.warnings).toContain(RELATED_PARTY_SALE_GIFT_TAX_NOTICE);
  });
  it("A-S3 B 비특수(정당한 사유 없음): 5억 → 4억 · 증여재산가액 1억 · 산출세액 79,500,000 → 59,500,000", async () => {
    const r = await ok(B);
    expect(r.transferPrice).toBe(400_000_000);
    expect(r.calculatedTax).toBe(59_500_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({ status: "applied", basis: "96_3_2_ga", giftAmount: 100_000_000, deduction: 300_000_000 });
  });
  it("A-S4 C 조부(특수관계인) 저가양수: 취득가액 1억 → 3.5억 · 증여재산가액 2.5억 · 산출세액 139,500,000 → 89,500,000", async () => {
    expect((await ok(ACQ_BASE)).calculatedTax).toBe(139_500_000);
    const r = await ok(C);
    expect(r.acquisitionPrice).toBe(350_000_000);
    expect(r.transferPrice).toBe(800_000_000);
    expect(r.calculatedTax).toBe(89_500_000);
    expect(r.relatedPartyPriceAdjustment.purchase).toMatchObject({
      status: "applied", basis: "163_10_1", contractPrice: 100_000_000, adjustedPrice: 350_000_000, giftAmount: 250_000_000,
    });
    expect(r.relatedPartyPriceAdjustment.sale).toBeUndefined();
  });
  it("A-S5 D 친구(비특수) 저가양수: 취득가액 1억 → 2억 · 증여재산가액 1억 · 산출세액 139,500,000 → 119,500,000", async () => {
    const r = await ok(D);
    expect(r.acquisitionPrice).toBe(200_000_000);
    expect(r.calculatedTax).toBe(119_500_000);
    expect(r.relatedPartyPriceAdjustment.purchase).toMatchObject({ status: "applied", basis: "163_10_1", giftAmount: 100_000_000 });
  });
  it("조정이 없으면(해당 없음·미전송) echo 키도 고지도 없다", async () => {
    const r = await ok({ ...BASE, rpSaleCounterparty: "none", rpAcqCounterparty: "none" });
    expect(r.relatedPartyPriceAdjustment).toBeUndefined();
    expect(r.warnings).toEqual([]);
    expect((await ok(BASE)).relatedPartyPriceAdjustment).toBeUndefined();
  });
});

describe("조정 입력 route ≡ 조정값을 손으로 넣은 route (STEP 2.5 훅이 이후 단계에 한 번만 전달)", () => {
  it("양도측 X·Y·B — 조정 echo·고지·증권거래세·양도가액 표시를 뗀 나머지가 같다", async () => {
    for (const [body, perShare] of [[X, 300_000], [Y, 650_000], [B, 400_000]] as const) {
      const viaRp = await ok(body);
      const byHand = await ok({ ...BASE, perShareTransferPrice: perShare });
      expect(core(viaRp)).toEqual(core(byHand));
      expect(viaRp.transferPrice).toBe(byHand.transferPrice);
    }
  });
  it("취득측 C·D — 가산한 취득가액으로 손으로 넣은 route와 같다", async () => {
    for (const [body, perShare] of [[C, 350_000], [D, 200_000]] as const) {
      const viaRp = await ok(body);
      const byHand = await ok({ ...ACQ_BASE, perShareAcquisitionPrice: perShare });
      // 1주당 평가 echo(`valuationDetail.finalPerShareValue`)는 입력한 1주당 실가 그대로 둔다 — 가산분을 주식 수로 나눠 단가에 얹지 않는다(자동 안분 금지)
      const { valuationDetail: vRp, ...restRp } = core(viaRp);
      const { valuationDetail: vHand, ...restHand } = core(byHand);
      expect(restRp).toEqual(restHand);
      expect(vRp.finalPerShareValue).toBe(100_000);
      expect(vHand.finalPerShareValue).toBe(perShare);
      expect(viaRp.acquisitionPrice).toBe(byHand.acquisitionPrice);
    }
  });
  it("A-S10 환산취득가 분자 — 조정된 양도가액으로 환산한다(환산취득가·개산공제 연동), 증권거래세는 조정 전", async () => {
    const est = {
      ...BASE,
      acquisitionMode: "estimated",
      expenseMode: "estimated",
      perShareAcquisitionPrice: undefined,
      transferYearNetIncomePerShare: 20_000,
      transferYearNetAssetPerShare: 15_000,
      acquisitionYearNetIncomePerShare: 10_000,
      acquisitionYearNetAssetPerShare: 8_000,
    };
    const viaRp = await ok({ ...est, perShareTransferPrice: 1_000_000, ...RP_Y });
    const byHand = await ok({ ...est, perShareTransferPrice: 650_000 });
    const unadjusted = await ok({ ...est, perShareTransferPrice: 1_000_000 });
    expect(viaRp.usedEstimatedAcquisition).toBe(true);
    expect(viaRp.acquisitionPrice).toBe(byHand.acquisitionPrice);
    expect(viaRp.estimatedDeduction).toBe(byHand.estimatedDeduction);
    expect(viaRp.acquisitionPrice).not.toBe(unadjusted.acquisitionPrice);
    expect(core(viaRp)).toEqual(core(byHand));
    expect(viaRp.securitiesTransactionTax.securitiesTransactionTax).toBe(unadjusted.securitiesTransactionTax.securitiesTransactionTax);
  });
  it("A-S11 대주주 — 기본공제·과세표준·세율 구간이 조정 후 양도소득금액으로 계산된다", async () => {
    const major = { ...BASE, isMajorShareholder: true, selfShareRatio: 0.6, selfMarketCap: 2e9, isSmallMediumEnterprise: true };
    const viaRp = await ok({ ...major, perShareTransferPrice: 1_000_000, ...RP_Y });
    const byHand = await ok({ ...major, perShareTransferPrice: 650_000 });
    expect(core(viaRp)).toEqual(core(byHand));
    expect(viaRp.taxBase).toBe(byHand.taxBase);
    expect(viaRp.appliedRate).toBe(byHand.appliedRate);
  });
});

describe("증권거래세는 조정 전 거래대가 기준", () => {
  it("X: 양도소득세 양도가액은 3억, 증권거래세는 5억 × 0.35% = 1,750,000 / Y: 10억 × 0.35% = 3,500,000", async () => {
    const x = await ok(X);
    expect(x.transferPrice).toBe(300_000_000);
    expect(x.securitiesTransactionTax.securitiesTransactionTax).toBe(1_750_000);
    const y = await ok(Y);
    expect(y.transferPrice).toBe(650_000_000);
    expect(y.securitiesTransactionTax.securitiesTransactionTax).toBe(3_500_000);
  });
});

describe("A-S12 입력 방식 — 총액이든 1주당이든 총액에서 증여재산가액을 뺀다(주당 단가 안분 없음)", () => {
  it("양도가액 합계 직접 입력도 같은 조정값", async () => {
    const total = { ...BASE, transferActualInputMode: "total", transferTotalPrice: 1_000_000_000, perShareTransferPrice: undefined };
    const r = await ok({ ...total, rpSaleCounterparty: "related_person", rpSaleMarketValue: 500_000_000 });
    expect(r.transferPrice).toBe(650_000_000);
    expect(r.calculatedTax).toBe(109_500_000);
  });
  it("취득가액 합계 직접 입력도 가산", async () => {
    const total = { ...ACQ_BASE, acquisitionActualInputMode: "total", acquisitionTotalPrice: 100_000_000, perShareAcquisitionPrice: undefined };
    const r = await ok({ ...total, rpAcqCounterparty: "related_person", rpAcqWholeSold: "yes", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes" });
    expect(r.acquisitionPrice).toBe(350_000_000);
  });
  it("1주당 단가가 총액을 나누어 떨어지지 않아도 총액에서 뺀다 — 3주 · 1주당 333,333,333(총 999,999,999) · 시가 5억 → 양도가액 649,999,999", async () => {
    const r = await ok({ ...BASE, shareCount: 3, perShareTransferPrice: 333_333_333, rpSaleCounterparty: "related_person", rpSaleMarketValue: 500_000_000 });
    expect(r.relatedPartyPriceAdjustment.sale.contractPrice).toBe(999_999_999);
    expect(r.relatedPartyPriceAdjustment.sale.giftAmount).toBe(349_999_999);
    expect(r.transferPrice).toBe(650_000_000);
  });
});

describe("A-S6 · 확인 필요 · 반대 방향", () => {
  it("정당한 사유 있음 → 조정 없음(양도가액 5억 그대로) · 한 줄 사유", async () => {
    const r = await ok({ ...B, rpSaleJustifiableReason: "exists" });
    expect(r.transferPrice).toBe(500_000_000);
    expect(r.calculatedTax).toBe(79_500_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({ status: "not_applied", notAppliedCode: "justifiable_reason_exists", needsConfirmation: false });
  });
  it("정당한 사유 모름 → 조정하지 않고 [양도측] 확인 필요 고지", async () => {
    const r = await ok({ ...B, rpSaleJustifiableReason: "unknown" });
    expect(r.transferPrice).toBe(500_000_000);
    expect(r.relatedPartyPriceAdjustment.sale.needsConfirmation).toBe(true);
    expect(r.warnings.some((w: string) => w.startsWith("[양도측]"))).toBe(true);
  });
  it("소득처분 모름 → 조정 없음 + 확인 필요", async () => {
    const r = await ok({ ...X, rpSaleCorpDisposition: "unknown" });
    expect(r.transferPrice).toBe(500_000_000);
    expect(r.warnings.some((w: string) => w.startsWith("[양도측]"))).toBe(true);
  });
  it("증여세 과세 여부 모름(취득측) → 가산하지 않고 [취득측] 확인 필요", async () => {
    const r = await ok({ ...C, rpAcqGiftTaxed: "unknown" });
    expect(r.acquisitionPrice).toBe(100_000_000);
    expect(r.warnings.some((w: string) => w.startsWith("[취득측]"))).toBe(true);
  });
  it("특수관계인에게 저가양도(대가 < 시가) → 조정 없음 + §101① 고지(세액 불변)", async () => {
    const r = await ok({ ...BASE, rpSaleCounterparty: "related_person", rpSaleMarketValue: 900_000_000 });
    expect(r.transferPrice).toBe(500_000_000);
    expect(r.calculatedTax).toBe(79_500_000);
    expect(r.warnings).toContain(RELATED_PARTY_REVERSE_DIRECTION_NOTICE);
  });
});

describe("연혁 게이트 — 양도측 2017.1.1. · 취득측 2016.1.1.", () => {
  it("양도일 2016-12-31 → 400 / 2017-01-01 → 허용", async () => {
    await rejected({ ...Y, transferDate: "2016-12-31", acquisitionDate: "2010-01-01" }, "rpSaleCounterparty");
    const r = await ok({ ...Y, transferDate: "2017-01-01", acquisitionDate: "2010-01-01" });
    expect(r.transferPrice).toBe(650_000_000);
  });
  it("취득일 2015-12-31 → 400 / 2016-01-01 → 허용", async () => {
    await rejected({ ...C, acquisitionDate: "2015-12-31" }, "rpAcqCounterparty");
    const r = await ok({ ...C, acquisitionDate: "2016-01-01" });
    expect(r.acquisitionPrice).toBe(350_000_000);
  });
});

describe("⑫ 필수 입력 — 자동 채움 없음", () => {
  it("상대방을 골랐는데 시가 없음 → 400", async () => {
    await rejected({ ...BASE, rpSaleCounterparty: "related_person" }, "rpSaleMarketValue");
    await rejected({ ...ACQ_BASE, rpAcqCounterparty: "related_person", rpAcqWholeSold: "yes", rpAcqGiftTaxed: "yes" }, "rpAcqMarketValue");
  });
  it("비특수관계인인데 정당한 사유 미선택 → 400 / 특수관계법인인데 소득처분 미선택 → 400 / 취득측 증여세 과세 여부 미선택 → 400", async () => {
    await rejected({ ...BASE, rpSaleCounterparty: "unrelated", rpSaleMarketValue: 100_000_000 }, "rpSaleJustifiableReason");
    await rejected({ ...BASE, rpSaleCounterparty: "related_corp", rpSaleMarketValue: 300_000_000 }, "rpSaleCorpDisposition");
    await rejected({ ...ACQ_BASE, rpAcqCounterparty: "related_person", rpAcqWholeSold: "yes", rpAcqMarketValue: 500_000_000 }, "rpAcqGiftTaxed");
  });
  it("특수관계법인에 시가 이하로 양도 → 400(§101①)", async () => {
    await rejected({ ...BASE, rpSaleCounterparty: "related_corp", rpSaleMarketValue: 600_000_000, rpSaleCorpDisposition: "yes" }, "rpSaleCounterparty");
  });
  it("특수관계법인 취득 + 소득처분 있음 + 금액 없음 → 400 / 금액 있으면 취득가액에 더한다(영 §163⑩2호)", async () => {
    const corp = { ...ACQ_BASE, rpAcqCounterparty: "related_corp", rpAcqMarketValue: 500_000_000, rpAcqCorpDisposition: "yes" };
    await rejected(corp, "rpAcqCorpDispositionAmount");
    const r = await ok({ ...corp, rpAcqCorpDispositionAmount: 150_000_000 });
    expect(r.acquisitionPrice).toBe(250_000_000);
    expect(r.relatedPartyPriceAdjustment.purchase).toMatchObject({ basis: "163_10_2", disposalAdjustment: 150_000_000 });
  });
});

describe("A-S7~A-S9 · 구조 차단 — 조용히 무시하지 않는다(⑫ 400)", () => {
  const LISTED = { ...BASE, marketType: "kospi", isMajorShareholder: true, selfShareRatio: 0.05, selfMarketCap: 2e10, isOnMarketTransaction: true };
  it("A-S7 상장주식 장내 양도 → 양도측 400(양도 거래 장소) · 취득측은 양도 장소와 무관하게 취득 거래 장소로 판정", async () => {
    await rejected({ ...LISTED, perShareTransferPrice: 1_000_000, ...RP_Y }, "rpSaleCounterparty", "§26①2호");
    // 취득 거래 장소 미선택 → 400(자동 채움 없음)
    await rejected({ ...LISTED, ...RP_C }, "rpAcqVenue", "취득 거래 장소");
    // 정규장·다자간매매체결회사 → 400 · 시간외시장·장외 → 허용(양도는 장내여도)
    await rejected({ ...LISTED, ...RP_C, rpAcqVenue: "regular" }, "rpAcqVenue", "정규장");
    await rejected({ ...LISTED, ...RP_C, acquisitionDate: "2026-03-02", rpAcqVenue: "ats" }, "rpAcqVenue", "다자간매매체결회사");
    // 나목은 2026.2.27. 시행(상증령 부칙 제36131호 제6조 — 시행 이후 양수부터) — 그 전 취득은 장외와 같이 허용
    const pre = await ok({ ...LISTED, ...RP_C, acquisitionDate: "2026-02-26", rpAcqVenue: "ats" });
    expect(pre.acquisitionPrice).toBe(350_000_000);
    expect(pre.relatedPartyPriceAdjustment.acqVenue).toBe("ats");
    for (const v of ["after_hours", "otc"] as const) {
      const r = await ok({ ...LISTED, ...RP_C, rpAcqVenue: v });
      expect(r.acquisitionPrice).toBe(350_000_000); // 교재 C — 1억 + 증여재산가액 2.5억
      expect(r.relatedPartyPriceAdjustment.acqVenue).toBe(v);
    }
  });
  it("A-S7b 장외 양도 + 정규장 취득 → 취득측만 400(양도측은 장외 양도라 허용) · 모르는 장소 값 → 400", async () => {
    const off = { ...LISTED, isOnMarketTransaction: false };
    await rejected({ ...off, ...RP_C, rpAcqVenue: "regular" }, "rpAcqVenue", "정규장");
    const sale = await ok({ ...off, perShareTransferPrice: 1_000_000, ...RP_Y });
    expect(sale.transferPrice).toBe(650_000_000);
    await rejected({ ...off, ...RP_C, rpAcqVenue: "kospi_main" }, "rpAcqVenue");
  });
  it("A-S7c 비상장 — 취득 거래 장소는 묻지 않는다(미전송 허용 · 값이 와도 무시) · 상대방 없음이면 장소도 무시", async () => {
    const r = await ok({ ...C });
    expect(r.acquisitionPrice).toBe(350_000_000);
    expect(r.relatedPartyPriceAdjustment.acqVenue).toBeUndefined();
    const withVenue = await ok({ ...C, rpAcqVenue: "regular" });
    expect(withVenue.acquisitionPrice).toBe(350_000_000);
    await ok({ ...LISTED, rpAcqVenue: "regular" }); // 취득 상대방 없음 — 장소만 와도 조정을 평가하지 않는다
  });
  it("A-S7d 특수관계법인 취득(영 §163⑩2호) — 상장 정규장·장소 미선택이어도 200: 취득가액 = 대가 1억 + 소득처분 2천만 = 120,000,000 · 같은 조건 개인은 400(rpAcqVenue)", async () => {
    const corp = { ...LISTED, ...RP_C, rpAcqCounterparty: "related_corp", rpAcqMarketValue: undefined, rpAcqGiftTaxed: undefined, rpAcqCorpDisposition: "yes", rpAcqCorpDispositionAmount: 20_000_000 };
    for (const venue of [undefined, "regular", "otc"] as const) {
      const r = await ok({ ...corp, rpAcqVenue: venue });
      expect(r.acquisitionPrice).toBe(120_000_000);
      expect(r.relatedPartyPriceAdjustment.purchase).toMatchObject({ basis: "163_10_2", disposalAdjustment: 20_000_000 });
      expect(r.relatedPartyPriceAdjustment.acqVenue).toBeUndefined();
    }
    await rejected({ ...LISTED, ...RP_C, rpAcqVenue: "regular" }, "rpAcqVenue", "정규장");
    await rejected({ ...LISTED, ...RP_C, rpAcqCounterparty: "unrelated_corp", rpAcqWholeSold: "yes", rpAcqJustifiableReason: "none", rpAcqVenue: "regular" }, "rpAcqVenue", "정규장");
  });
  it("A-S7e 특수관계법인 양도(법 §96③1호) — 상장 정규장 양도여도 200: 대가 5억·시가 3억·소득처분 있음 → 양도가액 3억(교재 X) · 같은 조건 개인 특수관계는 400 유지", async () => {
    const r = await ok({ ...LISTED, ...RP_X });
    expect(r.transferPrice).toBe(300_000_000);
    expect(r.relatedPartyPriceAdjustment.sale).toMatchObject({ applied: true, basis: "96_3_1", contractPrice: 500_000_000, adjustedPrice: 300_000_000 });
    // 같은 입력에서 상대방만 개인 특수관계로 → §26①2호 근거로 400(rpSaleCounterparty)
    await rejected({ ...LISTED, ...RP_Y, perShareTransferPrice: 500_000 }, "rpSaleCounterparty", "§26①2호");
    await rejected({ ...LISTED, rpSaleCounterparty: "unrelated", rpSaleMarketValue: 100_000_000, rpSaleJustifiableReason: "none" }, "rpSaleCounterparty", "§26①2호");
    await rejected({ ...LISTED, rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: 100_000_000, rpSaleCorpDisposition: "no" }, "rpSaleCounterparty", "§26①2호");
    // 소득처분 «없음» — 시가로 대체하지 않고 대가 그대로(1호는 처분이 있어야 한다)
    const none = await ok({ ...LISTED, ...RP_X, rpSaleCorpDisposition: "no" });
    expect(none.transferPrice).toBe(500_000_000);
  });
  it("A-S7 상장주식 장외 양도(isOnMarketTransaction=false)는 §35 대상 — 허용", async () => {
    const r = await ok({ ...LISTED, isOnMarketTransaction: false, perShareTransferPrice: 1_000_000, ...RP_Y });
    expect(r.transferPrice).toBe(650_000_000);
  });
  it("A-S8 취득측: 취득원인이 매매가 아니면 400 / 양도측은 취득원인과 무관하게 허용", async () => {
    const inh = { acquisitionCause: "inheritance", decedentAcquisitionDate: "2015-01-01" };
    await rejected({ ...C, ...inh }, "rpAcqCounterparty", "취득원인이 매매");
    const r = await ok({ ...Y, ...inh });
    expect(r.transferPrice).toBe(650_000_000);
  });
  it("A-S9 취득측: 환산취득가·매매사례 모드 → 400", async () => {
    await rejected({ ...C, acquisitionMode: "estimated", perShareAcquisitionPrice: undefined, expenseMode: "estimated" }, "rpAcqCounterparty", "실지거래가액");
  });
  it("교환 양도 → 양도측 400", async () => {
    await rejected(
      { ...Y, transferPriceMode: "exchange", perShareTransferPrice: undefined, exchangePropertyValue: 1_000_000_000, exchangeDebtRelief: 0, exchangeCash: 0 },
      "rpSaleCounterparty",
      "교환",
    );
  });
  it("분할·다건 lot → 400", async () => {
    await rejected(
      {
        ...Y,
        acquisitionLots: [{ id: "a", acquisitionDate: "2020-01-01", shareCount: 1000, perShareAcquisitionPrice: 100_000, acquisitionCause: "purchase" }],
        transferLots: [{ id: "t", transferDate: "2026-06-01", shareCount: 1000, perShareTransferPrice: 1_000_000 }],
        costAllocationMethod: "fifo",
      },
      "rpSaleCounterparty",
      "lot",
    );
  });
  it("다종목 합산(items) → 400 / 국외주식 · 국외전출세 → 400", async () => {
    const r = await post({ items: [BASE, Y] });
    expect(r.status).toBe(400);
    expect(r.json.issues[0].path).toEqual(["items", 1, "rpSaleCounterparty"]);
    const f = await post({ marketType: "foreign_stock", rpSaleCounterparty: "related_person", rpSaleMarketValue: 1 });
    expect(f.status).toBe(400);
    expect(f.json.issues[0].path).toEqual(["rpSaleCounterparty"]);
    const e = await post({ marketType: "exit_tax", rpAcqCounterparty: "unrelated" });
    expect(e.status).toBe(400);
    expect(e.json.issues[0].path).toEqual(["rpAcqCounterparty"]);
  });
  it("다종목 합산 items에 상대방 none만 실린 건 통과 대상 — 거부하지 않는다", async () => {
    const r = await post({ items: [{ ...BASE, rpSaleCounterparty: "none" }] });
    expect(r.status).toBe(200);
  });
});

describe("비과세 K-OTC — 입력을 조용히 버리지 않는다", () => {
  it("K-OTC 중소 소액주주 비과세 + 조정 입력 → 세액 0 · 반영하지 않았다는 고지", async () => {
    const kotc = { ...BASE, isKOTCTrading: true, isSmallMediumEnterprise: true, isListedSmallShareholder: true, ...RP_Y };
    const r = await ok(kotc);
    expect(r.isExempt).toBe(true);
    expect(r.warnings.some((w: string) => w.includes("비과세 대상이라 특수관계인 가격 조정"))).toBe(true);
  });
});
