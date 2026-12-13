/**
 * anchor(route 관통) — 함께 양도(일괄 §166⑥) 두 번째 이후 주택이 위기 취득 창(2009.3.16.~2012.12.31.) 안에 증여·상속으로 취득됐으면
 * 취득 경위(집행기준 104-0-10)를 묻지 못했다는 「확인 필요」 고지가 결과에 실린다. 세액은 고지 유무와 무관하다(고지만).
 *
 * 컴패니언 카드에는 증여자 세대 칸이 없어 특례 세율이 그대로 남는다(실측 2026-12-13 — 같은 사실이 첫 자산이면 배제). 그 한계를 알리는 것이 이 파일의 대상이다.
 * 부정형 단언에는 긍정 짝을 둔다 — 같은 입력에서 칸 하나만 바꿔 대조한다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";
import { runSingle } from "./_helpers/single-multi-route-parity";
import { bundledCrisisOriginNotices } from "@/app/api/calc/transfer/bundled-crisis-origin-notice";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const NOTICE_KEY = "취득 경위 배제를 판정하지 않고";

const base = (over: Partial<AssetForm> = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1), residenceInputMode: "direct", residencePeriods: [], assetKind: "housing",
    addressJibun: "서울특별시 강남구 역삼동 1-1", acquisitionCause: "purchase", acquisitionDate: "2015-03-01",
    fixedAcquisitionPrice: "400000000", standardPriceAtTransfer: "500000000", ...over,
  }) as AssetForm;

/** 주 자산 = 2015 매매 주택, 두 번째 자산 = 컴패니언 — 서울 조정대상지역 3주택(중과 후보) 일괄양도 */
function bundled(companion: Partial<AssetForm>): TransferFormData {
  const f = createDefaultTransferFormData();
  f.assets[0] = base({ assetId: "1" } as Partial<AssetForm>);
  f.assets[1] = base({ assetId: "2", assetLabel: "둘째 주택", ...companion } as Partial<AssetForm>);
  Object.assign(f, {
    transferDate: "2026-06-01", filingDate: "2026-08-31", contractTotalPrice: "1,800,000,000", bundledSaleMode: "apportioned",
    householdHousingCount: "3", isOneHousehold: true, isRegulatedArea: true, householdNoOtherHousesConfirmed: false,
    householdNoPresaleRightsConfirmed: true, residencePeriodMonths: "0",
  });
  return f;
}

const gift2010: Partial<AssetForm> = {
  acquisitionCause: "gift", acquisitionDate: "2010-06-01", donorAcquisitionDate: "2000-01-01", giftDonorRelation: "other", giftSameHousehold: "no",
};

type Run = Awaited<ReturnType<typeof runSingle>>;
// 일괄양도 응답은 data.aggregated에 실린다(단건의 data.result가 아니다).
const aggOf = (r: Run) => (r.json.data as { aggregated?: { warnings?: string[]; totalTax?: number; properties?: Array<Record<string, unknown>> } }).aggregated!;
const noticesOf = (r: Run) => (aggOf(r).warnings ?? []).filter((w) => w.includes(NOTICE_KEY));

describe("일괄양도 두 번째 이후 주택 — 창 안 증여·상속 취득 고지(집행기준 104-0-10 미판정)", () => {
  it("[B-1] 컴패니언 증여(창 안) → 고지 1건(자산 이름 포함) · 특례 세율은 그대로", async () => {
    const r = await runSingle(bundled(gift2010));
    expect(r.status, JSON.stringify(r.json).slice(0, 500)).toBe(200);
    const n = noticesOf(r as never);
    expect(n).toHaveLength(1);
    expect(n[0]).toContain("[둘째 주택]");
    expect(n[0]).toContain("집행기준 104-0-10");
    expect(n[0]).toContain("조심 2025서0110");
  });

  it("[B-2] 대조군 — 같은 날짜의 매매·창 밖 증여는 고지가 없다", async () => {
    const purchase = await runSingle(bundled({ acquisitionDate: "2010-06-01" }));
    expect(purchase.status, JSON.stringify(purchase.json).slice(0, 500)).toBe(200);
    expect(noticesOf(purchase as never)).toHaveLength(0);
    const outside = await runSingle(bundled({ ...gift2010, acquisitionDate: "2015-06-01" }));
    expect(outside.status, JSON.stringify(outside.json).slice(0, 500)).toBe(200);
    expect(noticesOf(outside as never)).toHaveLength(0);
  });

  it("[B-3] 고지는 세액을 바꾸지 않는다 — 컴패니언 증여(창 안)와 같은 사실의 매매는 총세액이 같다(특례가 둘 다 남음)", async () => {
    const gift = await runSingle(bundled(gift2010));
    const purchase = await runSingle(bundled({ acquisitionDate: "2010-06-01" }));
    expect(noticesOf(gift as never)).toHaveLength(1);
    expect(noticesOf(purchase as never)).toHaveLength(0);
    // 고지는 세액 경로 밖이다 — 같은 날짜·취득가의 두 카드는 같은 세율 호(특례 = 기본세율)로 같은 총세액이다.
    expect(aggOf(gift).totalTax).toBe(aggOf(purchase).totalTax);
    const rate = (r: Run) => aggOf(r).properties!.find((p) => p.propertyId === "2")!.appliedRate;
    expect(rate(gift)).toBe(rate(purchase));
    expect(aggOf(gift).properties!.find((p) => p.propertyId === "2")!.rateSurchargeStatutoryExcluded).toBe(true);
  });
});

describe("고지 leaf — 조건 단위", () => {
  const agg = (excluded: boolean) =>
    ({ properties: [{ propertyId: "c1", rateSurchargeStatutoryExcluded: excluded }] }) as never;
  const card = (over = {}) => ({ assetId: "c1", assetLabel: "둘째", assetKind: "housing", acquisitionCause: "gift", acquisitionDate: "2010-06-01", ...over });

  it("[L-1] 주택 · 증여/상속 · 창 안 · 엔진이 배제를 적용함 → 고지", () => {
    expect(bundledCrisisOriginNotices([card()], agg(true))).toHaveLength(1);
    expect(bundledCrisisOriginNotices([card({ acquisitionCause: "inheritance" })], agg(true))).toHaveLength(1);
  });

  it("[L-2] 한 조건씩 어긋나면 고지 없음(짝)", () => {
    expect(bundledCrisisOriginNotices([card()], agg(false))).toHaveLength(0); // 엔진이 배제를 안 적용(조정지역 아님 등)
    expect(bundledCrisisOriginNotices([card({ acquisitionCause: "purchase" })], agg(true))).toHaveLength(0);
    expect(bundledCrisisOriginNotices([card({ assetKind: "land" })], agg(true))).toHaveLength(0);
    expect(bundledCrisisOriginNotices([card({ acquisitionDate: "2013-01-01" })], agg(true))).toHaveLength(0);
    expect(bundledCrisisOriginNotices([card({ acquisitionDate: "2009-03-15" })], agg(true))).toHaveLength(0);
    expect(bundledCrisisOriginNotices([card({ acquisitionDate: undefined })], agg(true))).toHaveLength(0);
    expect(bundledCrisisOriginNotices([card({ assetId: "다른" })], agg(true))).toHaveLength(0); // 다른 카드의 배제는 이 카드의 것이 아니다
  });

  it("[L-3] 창 경계 — 2009-03-16 · 2012-12-31 포함", () => {
    expect(bundledCrisisOriginNotices([card({ acquisitionDate: "2009-03-16" })], agg(true))).toHaveLength(1);
    expect(bundledCrisisOriginNotices([card({ acquisitionDate: "2012-12-31" })], agg(true))).toHaveLength(1);
  });
});
