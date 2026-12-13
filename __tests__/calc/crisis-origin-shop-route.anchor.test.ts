/**
 * anchor(④⑫⑬⑭ route 관통) — 위기 취득 특례의 취득 경위 배제 중 **상가·토지 출자 원조합원**(집행기준 104-0-9)이 계산기 폼에서 route 응답까지 닿는다.
 *
 * 폼(양도 주택 취득 경위 `sellingHouseRebuildKind: "original_member_non_house"` + `sellingHouseApprovalDate`) → ④ 양도 행(`buildHousesPayload` selling)
 * → ⑫ Zod(`originalMemberNonHouse` · `originalMemberApprovalDate`) → ⑭ 명부 매핑 → 엔진 정밀 경로 `judgeCrisisAcquisitionOfHouse` → 응답 `crisisOriginBar` · `warnings`.
 * 하나라도 끊기면 엔진은 「사실 없음 = 현행 유지」로 읽어 특례가 조용히 남는다. 부정형 단언에는 긍정 짝을 둔다 — 같은 입력에서 칸만 바꿔 대조한다.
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
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";
import { buildHousesPayload } from "@/lib/calc/transfer-tax-api-houses";
import {
  sellingHouseOriginIssue,
  sellingHousePreviousDateOverride,
  sellingOriginalMemberHouseDate,
  sellingOriginalMemberNonHouseFacts,
} from "@/lib/calc/selling-house-origin-scope";
import { runSingle } from "./_helpers/single-multi-route-parity";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

/** 양도 주택 완공(취득일) 2011-06-01(창 안) → 2026-06-01 양도 · 조정대상지역 · 명부 2채(2003·2004 취득) = 3주택 */
function form(assetOver: Partial<AssetForm> = {}): TransferFormData {
  const f = createDefaultTransferFormData();
  f.assets[0] = {
    ...makeDefaultAsset(1), residenceInputMode: "direct", residencePeriods: [], assetKind: "housing",
    addressJibun: "서울특별시 강남구 역삼동 1-1", acquisitionCause: "purchase", acquisitionDate: "2011-06-01",
    fixedAcquisitionPrice: "300000000", ...assetOver,
  } as AssetForm;
  f.houses = [
    { ...createHouseEntry("a"), acquisitionDate: "2003-01-01", region: "capital" },
    { ...createHouseEntry("b"), acquisitionDate: "2004-01-01", region: "capital" },
  ];
  Object.assign(f, {
    transferDate: "2026-06-01", filingDate: "2026-08-31", contractTotalPrice: "900,000,000", householdHousingCount: "3",
    isOneHousehold: true, isRegulatedArea: true, householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, residencePeriodMonths: "0",
  });
  return f;
}

const sellingRow = (body: Record<string, unknown>) => (body.houses as Array<Record<string, unknown>>).find((h) => h.id === "selling");
/** 정밀 경로(명부 있음)의 안내는 엔진 판정 echo `multiHouseSurchargeEvaluation.warnings`에 실린다 — 명부 없는 fallback만 최상위 `warnings`다. */
const shopNotices = (r: { r: Record<string, unknown> }) => {
  const evaluation = r.r.multiHouseSurchargeEvaluation as { warnings?: string[] } | undefined;
  return [...(evaluation?.warnings ?? []), ...((r.r.warnings as string[]) ?? [])].filter((w) => w.includes("집행기준 104-0-9"));
};

describe("계산기 단건 route — 상가 출자 원조합원(양도 행)", () => {
  it("[S-1] 대조군(일반 취득) — 양도 행에 표지가 없고 특례가 남는다", async () => {
    const r = await runSingle(form());
    expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
    expect(sellingRow(r.body)?.originalMemberNonHouse).toBeUndefined();
    expect(r.r.rateSurchargeStatutoryExcluded).toBe(true);
    expect(r.r.crisisOriginBar).toBeUndefined();
  });

  it("[S-2] 인가일 2008-05-01 → ④ 표지·인가일 · 엔진 배제 확정 · 안내 1건 · 세액이 늘어난다", async () => {
    const base = await runSingle(form());
    const r = await runSingle(form({ sellingHouseRebuildKind: "original_member_non_house", sellingHouseApprovalDate: "2008-05-01" }));
    expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
    expect(sellingRow(r.body)).toMatchObject({ originalMemberNonHouse: true, originalMemberApprovalDate: "2008-05-01" });
    expect(r.r.rateSurchargeStatutoryExcluded).toBeUndefined();
    expect(r.r.crisisOriginBar).toMatchObject({ kind: "original_member_shop", confirmed: true, date: "2011-06-01" });
    expect(shopNotices(r)).toHaveLength(1);
    expect(r.totalTax!).toBeGreaterThan(base.totalTax!);
  });

  it("[S-3] 인가일 비움 · 2010-01-01(2009.3.15. 뒤) → 모름 — 배제 + 확인 필요(confirmed false)", async () => {
    for (const approval of [undefined, "2010-01-01"]) {
      const r = await runSingle(form({ sellingHouseRebuildKind: "original_member_non_house", sellingHouseApprovalDate: approval }));
      expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
      expect(sellingRow(r.body)?.originalMemberNonHouse).toBe(true);
      expect(r.r.crisisOriginBar, String(approval)).toMatchObject({ kind: "original_member_shop", confirmed: false });
      expect(shopNotices(r)[0]).toContain("(모름)");
    }
  });

  it("[S-4] 갈래를 일반 취득으로 돌린 뒤 남은 인가일(stale)은 싣지 않는다", async () => {
    const r = await runSingle(form({ sellingHouseApprovalDate: "2008-05-01" }));
    expect(sellingRow(r.body)?.originalMemberNonHouse).toBeUndefined();
    expect(sellingRow(r.body)?.originalMemberApprovalDate).toBeUndefined();
    expect(r.r.crisisOriginBar).toBeUndefined();
  });

  it("[S-5] 기산일은 바꾸지 않는다 — 양도 행에 기존주택 취득일(원조합원 주택 갈래 사실)이 실리지 않는다", async () => {
    const r = await runSingle(form({ sellingHouseRebuildKind: "original_member_non_house", sellingHouseApprovalDate: "2008-05-01", sellingHouseExistingAcquisitionDate: "2005-01-01" }));
    expect(sellingRow(r.body)?.originalMemberHouseAcquisitionDate).toBeUndefined();
  });
});

describe("④ 게이트 — 질문이 닫혔거나 1주택 판정 메뉴면 싣지 않는다", () => {
  const f = form({ sellingHouseRebuildKind: "original_member_non_house", sellingHouseApprovalDate: "2008-05-01" });
  const primary = f.assets[0];

  it("[G-1] 긍정 짝 — 열린 질문 + 중과 메뉴/계산기는 싣는다", () => {
    const rows = buildHousesPayload(primary, f.houses, 0, undefined, f.transferDate) as Array<Record<string, unknown>>;
    expect(rows[0]).toMatchObject({ id: "selling", originalMemberNonHouse: true, originalMemberApprovalDate: "2008-05-01" });
  });

  it("[G-2] 1주택 판정 메뉴 본문(omitSurchargeOnlyRowFacts)은 싣지 않는다", () => {
    const rows = buildHousesPayload(primary, f.houses, 0, undefined, f.transferDate, { omitSurchargeOnlyRowFacts: true }) as Array<Record<string, unknown>>;
    expect(rows[0].originalMemberNonHouse).toBeUndefined();
  });

  it("[G-4] ⑧ — 상가 출자 갈래는 헐기 전 주택 취득일을 요구하지 않고(차단 없음) §155① 종전주택 취득일도 바꾸지 않는다(긍정 짝: 원조합원 주택 갈래는 요구한다)", () => {
    expect(sellingHouseOriginIssue(primary, 2)).toBeNull();
    expect(sellingHouseOriginIssue({ ...primary, sellingHouseRebuildKind: "original_member_house" }, 2)).not.toBeNull();
    const stale = { ...primary, sellingHouseExistingAcquisitionDate: "2005-01-01" };
    expect(sellingHousePreviousDateOverride(stale, 2)).toBeUndefined();
    expect(sellingHousePreviousDateOverride({ ...stale, sellingHouseRebuildKind: "original_member_house" }, 2)).toBe("2005-01-01");
    expect(sellingOriginalMemberHouseDate(stale, 2)).toBeUndefined();
  });

  it("[G-3] 명부가 비면(질문 닫힘) 옛 값은 읽지 않는다 · 주택 외 자산도 같다", () => {
    expect(sellingOriginalMemberNonHouseFacts(primary, 0)).toBeUndefined();
    expect(sellingOriginalMemberNonHouseFacts(primary, 2)).toEqual({ originalMemberNonHouse: true, originalMemberApprovalDate: "2008-05-01" });
    expect(sellingOriginalMemberNonHouseFacts({ ...primary, assetKind: "land" }, 2)).toBeUndefined();
  });
});
