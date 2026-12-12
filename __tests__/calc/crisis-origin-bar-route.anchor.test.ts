/**
 * anchor(④⑫⑬⑭ route 관통) — 위기 취득 특례의 취득 경위 배제(집행기준 104-0-10)가 계산기 폼에서 route 응답까지 닿는다.
 *
 * 폼(AssetForm 새 칸 `giftDonorHouseholdAtGift`) → ④ 본문(`buildCalcGiftHouseholdPayload` · 최상위 키) → ⑫ Zod(`giftDonorHouseholdAtGift`) → ⑭ `engine-input.ts` 최상위 매핑
 * → 엔진 fallback 술어 → 응답 `crisisOriginBar` · `warnings`. 하나라도 끊기면 엔진은 「키 없음 = 현행 유지」로 읽어 특례가 조용히 남는다.
 * 부정형 단언(`toBeUndefined`)에는 긍정 짝을 둔다 — 같은 입력에서 칸만 바꿔 대조한다.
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

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

/** 2000-01-01 증여자 취득 → 2010-06-01 증여(창 안) → 2026-06-01 양도 · 조정대상지역 2주택(명부 없음 → fallback) */
function form(assetOver: Partial<AssetForm> = {}): TransferFormData {
  const f = createDefaultTransferFormData();
  f.assets[0] = {
    ...makeDefaultAsset(1), residenceInputMode: "direct", residencePeriods: [], assetKind: "housing",
    addressJibun: "서울특별시 강남구 역삼동 1-1", acquisitionCause: "gift", acquisitionDate: "2010-06-01",
    fixedAcquisitionPrice: "300000000", donorAcquisitionDate: "2000-01-01", giftDonorRelation: "other",
    giftSameHousehold: "no", ...assetOver,
  } as AssetForm;
  Object.assign(f, {
    transferDate: "2026-06-01", filingDate: "2026-08-31", contractTotalPrice: "900,000,000", householdHousingCount: "2",
    isOneHousehold: true, isRegulatedArea: true, householdNoOtherHousesConfirmed: false, householdNoPresaleRightsConfirmed: true, residencePeriodMonths: "0",
  });
  return f;
}

describe("계산기 단건 route — 증여 당시 증여자 세대(fallback)", () => {
  it("[R-1] 대조군(미답) — 본문에 키가 없고 특례가 남는다", async () => {
    const r = await runSingle(form({ giftDonorHouseholdAtGift: "" }));
    expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
    expect(r.body.giftDonorHouseholdAtGift).toBeUndefined();
    expect(r.r.rateSurchargeStatutoryExcluded).toBe(true);
    expect(r.r.crisisOriginBar).toBeUndefined();
  });

  it("[R-2] same → ④ 본문 최상위 키 · ⑭ 매핑 · 엔진 배제 · 응답 echo + 안내(1건)", async () => {
    const base = await runSingle(form({ giftDonorHouseholdAtGift: "" }));
    const r = await runSingle(form({ giftDonorHouseholdAtGift: "same" }));
    expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
    expect(r.body.giftDonorHouseholdAtGift).toBe("same");
    expect(r.r.rateSurchargeStatutoryExcluded).toBeUndefined();
    expect(r.r.crisisOriginBar).toMatchObject({ kind: "same_household_gift", confirmed: true, date: "2010-06-01" });
    const notices = ((r.r.warnings as string[]) ?? []).filter((w) => w.includes("집행기준 104-0-10"));
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain("조심 2025서0110");
    expect(r.totalTax!).toBeGreaterThan(base.totalTax!); // 중과 세율이 걸려 세액이 늘어난다
  });

  it("[R-3] unknown → 모름 고지 · separate → 특례 유지(짝)", async () => {
    const unk = await runSingle(form({ giftDonorHouseholdAtGift: "unknown" }));
    expect(unk.r.crisisOriginBar).toMatchObject({ kind: "same_household_gift", confirmed: false });
    expect(((unk.r.warnings as string[]) ?? []).some((w) => w.includes("(모름)"))).toBe(true);
    const sep = await runSingle(form({ giftDonorHouseholdAtGift: "separate" }));
    expect(sep.body.giftDonorHouseholdAtGift).toBe("separate");
    expect(sep.r.crisisOriginBar).toBeUndefined();
    expect(sep.r.rateSurchargeStatutoryExcluded).toBe(true);
  });

  it("[R-4] 「계속 같은 세대 = 예」 — 새 칸 없이도 same(본문 giftSameHouseholdContinuous가 같은 사실을 싣는다)", async () => {
    const r = await runSingle(form({ giftSameHousehold: "yes", giftHouseholdHoldingStartDate: "2001-01-01" }));
    expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
    expect(r.body.giftSameHouseholdContinuous).toBe(true);
    expect(r.body.giftDonorHouseholdAtGift).toBeUndefined();
    expect(r.r.crisisOriginBar).toMatchObject({ kind: "same_household_gift", confirmed: true });
  });
});
