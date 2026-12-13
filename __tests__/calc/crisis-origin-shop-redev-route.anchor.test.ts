/**
 * anchor(④⑫⑬⑭ route 관통) — 위기 취득 특례의 취득 경위 배제 중 **상가·토지 출자 원조합원**(집행기준 104-0-9)이 「재개발/재건축 APT」 자산 종류에서도 route 응답까지 닿는다.
 *
 * 대상 = 토지만 출자한 원조합원 완공APT(`landContributedOriginalApt`). 위기 취득 판정일은 엔진이 준공일로 읽는다(`redevSurchargeDates` — O-37).
 * 값은 주택 갈래와 같은 필드(`sellingHouseRebuildKind: "original_member_non_house"`)에 두고 인가일은 재개발 카드의 `redevApprovalDate`를 그대로 쓴다 — 칸을 새로 만들지 않는다.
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
import { buildHousesPayload } from "@/lib/calc/transfer-tax-api-houses";
import { sellingOriginalMemberNonHouseFacts } from "@/lib/calc/selling-house-origin-scope";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";
import { houseRow, redevAptForm } from "./_helpers/redev-one-house-route";
import { runSingle } from "./_helpers/single-multi-route-parity";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

/** 토지만 출자한 원조합원 완공APT — 준공 2011-06-01(창 안) · 인가 2008-05-01 → 2026-06-01 양도 · 조정대상지역 · 명부 2채 */
function form(assetOver: Record<string, unknown> = {}): TransferFormData {
  return redevAptForm({
    houses: [houseRow("a", "2003-01-01"), houseRow("b", "2004-01-01")],
    count: "3",
    price: "900000000",
    assetOver: {
      addressJibun: "서울특별시 강남구 역삼동 1-1",
      acquisitionDate: "2005-01-01",
      redevOriginalAssetType: "land",
      redevApprovalDate: "2008-05-01",
      redevCompletionDate: "2011-06-01",
      redevSettlementDirection: "pay",
      ...assetOver,
    },
    formOver: { transferDate: "2026-06-01", filingDate: "2026-08-31", isRegulatedArea: true },
  });
}

const sellingRow = (body: Record<string, unknown>) => (body.houses as Array<Record<string, unknown>> | undefined)?.find((h) => h.id === "selling");
/** 재개발 완공APT 경로는 최상위 echo(`crisisOriginBar`·`rateSurchargeStatutoryExcluded`)를 싣지 않는다(표지가 없는 대조군도 같다) — 판정 echo `multiHouseSurchargeEvaluation`만 읽는다. */
type Evaluation = { warnings?: string[]; crisisOriginBar?: { kind: string; confirmed: boolean; date: string }; crisisAcquisition?: { excluded: boolean } };
const evaluationOf = (r: { r: Record<string, unknown> }) => r.r.multiHouseSurchargeEvaluation as Evaluation | undefined;
const shopNotices = (r: { r: Record<string, unknown> }) => (evaluationOf(r)?.warnings ?? []).filter((w) => w.includes("집행기준 104-0-9"));

describe("계산기 route — 토지 출자 원조합원 완공APT의 상가 출자 표지", () => {
  it("[R-1] 대조군(표지 없음) — 양도 행에 표지가 없고 위기 취득 특례가 남는다", async () => {
    const r = await runSingle(form());
    expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
    expect(sellingRow(r.body)?.originalMemberNonHouse).toBeUndefined();
    expect(evaluationOf(r)?.crisisOriginBar).toBeUndefined();
    expect(evaluationOf(r)?.crisisAcquisition?.excluded).toBe(true);
  });

  it("[R-2] 표지 + 인가일 2008-05-01(2009.3.15. 이전) → 양도 행 표지·인가일 · 배제 확정 · 안내 1건 · 세액이 늘어난다", async () => {
    const base = await runSingle(form());
    const r = await runSingle(form({ sellingHouseRebuildKind: "original_member_non_house" }));
    expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
    expect(sellingRow(r.body)).toMatchObject({ originalMemberNonHouse: true, originalMemberApprovalDate: "2008-05-01" });
    expect(evaluationOf(r)?.crisisOriginBar).toMatchObject({ kind: "original_member_shop", confirmed: true, date: "2011-06-01" });
    expect(shopNotices(r)).toHaveLength(1);
    expect(r.totalTax!).toBeGreaterThan(base.totalTax!);
  });

  it("[R-3] 인가일이 2009.3.15. 뒤(2010-01-01) → 모름 — 배제 + 확인 필요(confirmed false)", async () => {
    const r = await runSingle(form({ sellingHouseRebuildKind: "original_member_non_house", redevApprovalDate: "2010-01-01" }));
    expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
    expect(evaluationOf(r)?.crisisOriginBar).toMatchObject({ kind: "original_member_shop", confirmed: false });
    expect(shopNotices(r)[0]).toContain("(모름)");
  });
});

describe("④ 게이트 — 토지 출자 원조합원 완공APT에서만 싣는다", () => {
  const f = form({ sellingHouseRebuildKind: "original_member_non_house" });
  const primary = f.assets[0];

  it("[RG-1] 긍정 짝 — 열린 질문 + 계산기/중과 메뉴는 싣는다 · 1주택 본문(omitSurchargeOnlyRowFacts)은 싣지 않는다", () => {
    const rows = buildHousesPayload(primary, f.houses, 0, undefined, f.transferDate) as Array<Record<string, unknown>>;
    expect(rows[0]).toMatchObject({ id: "selling", originalMemberNonHouse: true, originalMemberApprovalDate: "2008-05-01" });
    const omitted = buildHousesPayload(primary, f.houses, 0, undefined, f.transferDate, { omitSurchargeOnlyRowFacts: true }) as Array<Record<string, unknown>>;
    expect(omitted[0].originalMemberNonHouse).toBeUndefined();
  });

  it("[RG-2] 승계조합원·주택 출자 원조합원·입주권 양도·명부 없음이면 옛 값(stale)을 읽지 않는다", () => {
    expect(sellingOriginalMemberNonHouseFacts(primary, 2)).toEqual({ originalMemberNonHouse: true, originalMemberApprovalDate: "2008-05-01" });
    expect(sellingOriginalMemberNonHouseFacts({ ...primary, redevIsSuccessorMember: "yes" }, 2)).toBeUndefined();
    expect(sellingOriginalMemberNonHouseFacts({ ...primary, redevOriginalAssetType: "housing" }, 2)).toBeUndefined();
    expect(sellingOriginalMemberNonHouseFacts({ ...primary, redevSubject: "right" }, 2)).toBeUndefined();
    expect(sellingOriginalMemberNonHouseFacts(primary, 0)).toBeUndefined();
  });

  it("[RG-3] 인가일이 비면 인가일 없이 표지만 싣는다(모름)", () => {
    expect(sellingOriginalMemberNonHouseFacts({ ...primary, redevApprovalDate: "" }, 2)).toEqual({ originalMemberNonHouse: true });
  });
});
