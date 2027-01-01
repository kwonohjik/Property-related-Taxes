/**
 * 기타토지 «허가·사용승인 미이행 건축물»(「지방세법 시행령」 §101① 단서) — 화면 폼 → ⑧ → ④⑬ → 실제 route(⑫⑭) → 엔진.
 * 계획서: docs/00-pm/nbl-unapproved-building-and-pasture-area.plan.md §2 · 수치는 mock 세율표 실측값이다.
 *
 * 단서는 별도합산(법 §104의3①4호 나목)만 막는다 — 분리과세·비과세(가목·나목 후단)·다목(영 §168의11 호별)·공장 경로는 그대로다.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { migrateAsset } from "@/lib/stores/calc-wizard-asset-migrate";
import { buildStateHistoryPreview } from "@/lib/calc/nbl-other-state-history-preview";
import { NBL } from "@/lib/tax-engine/legal-codes";
import { NBL_COMPREHENSIVE_WITH_BUILDING_NOTICE } from "@/lib/tax-engine/nbl-confirm-notices";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);

const BUSINESS = 181_566_000;
const NON_BUSINESS = 234_091_000;
const TWO_PERCENT_PARTIAL = 191_039_112;

/** 600㎡ · 일반주거(4배) · 바닥 200㎡ · 건축물 시가표준액 = 토지의 10% · 2014-06-01 → 2024-06-03 · 4억 → 10억 */
const LAND = {
  assetKind: "land", landNature: "standalone", acquisitionArea: "600", transferArea: "600", addressJibun: "강원 홍천군 테스트리 1",
  acquisitionCause: "purchase", acquisitionDate: "2014-06-01", fixedAcquisitionPrice: "400000000", standardPriceAtTransfer: "500000000",
  isNonBusinessLand: true, nblUseDetailedJudgment: true, nblZoneType: "general_residential", nblLandType: "other_land",
  nblOtherStateHistoryMode: "unchanged", nblOtherHasBuilding: true, nblOtherBuildingFloorArea: "200",
  nblOtherBuildingValue: "50000000", nblOtherLandValue: "500000000",
} as Partial<AssetForm>;
const SEPARATE = { nblOtherPropertyTaxType: "separate" } as Partial<AssetForm>;
const COMPREHENSIVE = { nblOtherPropertyTaxType: "comprehensive" } as Partial<AssetForm>;
const UNDER_2 = { nblOtherBuildingValue: "5000000" } as Partial<AssetForm>;
const ON = { nblOtherUnapprovedBuilding: true } as Partial<AssetForm>;

const asset = (...parts: Array<Partial<AssetForm>>) => Object.assign({ ...makeDefaultAsset(1) }, LAND, ...parts) as AssetForm;
function form(a: AssetForm): TransferFormData {
  const f = createDefaultTransferFormData();
  f.transferDate = "2024-06-03";
  f.filingDate = "2024-08-31";
  f.contractTotalPrice = "1000000000";
  f.assets = [a];
  return f;
}

type Detail = { isNonBusinessLand: boolean; warnings: string[]; areaProportioning?: { nonBusinessRatio: number }; judgmentSteps?: unknown };
async function run(...parts: Array<Partial<AssetForm>>) {
  const f = form(asset(...parts));
  const cap: { body?: { nonBusinessLandRaw?: Record<string, unknown> } } = {};
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    cap.body = JSON.parse(String(init?.body));
    return { ok: true, json: async () => ({ data: { mode: "single", result: {} } }) } as unknown as Response;
  }));
  await callTransferTaxAPI(f);
  vi.unstubAllGlobals();
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cap.body),
  }));
  const json = (await res.json()) as { data?: { result?: { totalTax?: number; nonBusinessLandJudgmentDetail?: Detail } } };
  return {
    status: res.status,
    fields: [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f)).map((i) => i.field),
    raw: cap.body?.nonBusinessLandRaw,
    total: json.data?.result?.totalTax,
    nbl: json.data?.result?.nonBusinessLandJudgmentDetail,
    text: JSON.stringify(json.data?.result?.nonBusinessLandJudgmentDetail ?? {}),
  };
}

describe("기타토지 허가·사용승인 미이행 건축물 — 세액", () => {
  it.each([
    ["A 별도합산 · 배율 이내", [SEPARATE], BUSINESS],
    ["C 종합합산 · 2% 미달", [COMPREHENSIVE, UNDER_2], TWO_PERCENT_PARTIAL],
    ["C2 별도합산 · 2% 미달", [SEPARATE, UNDER_2], TWO_PERCENT_PARTIAL],
    ["D 별도합산 · 배율 초과", [SEPARATE, { nblOtherBuildingFloorArea: "100" }], BUSINESS],
    ["B 종합합산 · 2% 이상", [COMPREHENSIVE], NON_BUSINESS],
  ] as Array<[string, Array<Partial<AssetForm>>, number]>)("%s: 꺼짐 = 종전 세액 · 켜짐 = 전량 비사업용", async (_n, parts, offTotal) => {
    const off = await run(...parts);
    expect(off.status).toBe(200);
    expect(off.total).toBe(offTotal);
    expect(off.text).not.toContain(NBL.BUILDING_SITE_SEPARATE_AGG_PROVISO);

    const on = await run(...parts, ON);
    expect(on.status).toBe(200);
    expect(on.fields).toEqual([]);
    expect(on.raw?.nblOtherUnapprovedBuilding).toBe(true); // ④⑬
    expect(on.nbl?.isNonBusinessLand).toBe(true);
    expect(on.nbl?.areaProportioning).toBeUndefined(); // 전량 — 바닥면적·배율 이내분을 남기지 않는다
    expect(on.total).toBe(NON_BUSINESS);
    expect(on.text).toContain(NBL.BUILDING_SITE_SEPARATE_AGG_PROVISO);
    expect(on.nbl?.warnings.some((w) => w.includes("허가") && w.includes("확인 필요"))).toBe(true);
  });

  it("E 다목(7호 하치장 한도 이내)은 단서가 막지 않는다 — 사업용 유지", async () => {
    const on = await run(SEPARATE, { nblOtherRelatedBusinessType: "hatchang", nblOtherMaxAnnualArea: "500" } as Partial<AssetForm>, ON);
    expect(on.nbl?.isNonBusinessLand).toBe(false);
    expect(on.total).toBe(BUSINESS);
  });

  it.each([
    ["분리과세", { nblOtherPropertyTaxType: "special_sum", nblOtherPropertyTaxBasis: "separate_taxation" }],
    ["비과세", { nblOtherPropertyTaxType: "exempt", nblOtherPropertyTaxBasis: "statutory_exempt" }],
  ] as Array<[string, Partial<AssetForm>]>)("G %s 선언에는 걸리지 않는다 — 남은 토글 값도 전송하지 않는다", async (_n, over) => {
    const on = await run(over, ON);
    expect(on.raw?.nblOtherUnapprovedBuilding).toBe(false);
    expect(on.total).toBe(BUSINESS);
  });

  it("건축물 없음으로 바꾼 뒤 남은 토글 값은 전송하지 않는다", async () => {
    const on = await run(COMPREHENSIVE, { nblOtherHasBuilding: false }, ON);
    expect(on.raw?.nblOtherUnapprovedBuilding).toBe(false);
  });
});

describe("기타토지 허가·사용승인 미이행 건축물 — 이력·검증·복원", () => {
  const changed = (date: string) => ({
    nblOtherStateHistoryMode: "changed",
    nblOtherStateEvents: [{ kind: "tax_type_changed", date, propertyTaxTypeBefore: "separate" }],
  }) as unknown as Partial<AssetForm>;

  it.each([["2021-06-01", BUSINESS], ["2016-06-01", NON_BUSINESS]] as const)(
    "이력 %s 변경: 토글 + 별도합산 = 종합합산 선언과 같은 기간 판정", async (date, total) => {
      const byToggle = await run(SEPARATE, changed(date), ON);
      const byDeclared = await run(COMPREHENSIVE, changed(date));
      expect(byDeclared.total).toBe(total);
      expect(byToggle.fields).toEqual([]);
      expect(byToggle.total).toBe(total);
    });

  it("이력 + 2% 미달: 전량 배제라 부분 면적으로 이력을 접지 않는다", async () => {
    const r = await run(SEPARATE, UNDER_2, changed("2021-06-01"), ON);
    expect(r.total).toBe(BUSINESS);
  });

  it("미리보기 마지막 구간의 재산세 구분도 종합합산이다", () => {
    const rows = buildStateHistoryPreview(asset(SEPARATE, changed("2021-06-01"), ON), "2024-06-03");
    expect(rows?.rows.at(-1)?.propertyTaxType).toBe("comprehensive");
    const off = buildStateHistoryPreview(asset(SEPARATE, changed("2021-06-01")), "2024-06-03");
    expect(off?.rows.at(-1)?.propertyTaxType).toBe("separate");
  });

  it("켜면 바닥면적 없이 계산되고, 끄면 바닥면적이 필수다", async () => {
    const noFloor = { nblOtherBuildingFloorArea: "", nblOtherBuildingValue: "", nblOtherLandValue: "" } as Partial<AssetForm>;
    const on = await run(SEPARATE, noFloor, ON);
    expect(on.fields).toEqual([]);
    expect(on.total).toBe(NON_BUSINESS);
    expect((await run(SEPARATE, noFloor)).fields).toContain("nblOtherBuildingFloorArea");
  });

  it("칸이 없던 이력은 꺼짐으로 복원된다", () => {
    const { nblOtherUnapprovedBuilding: _drop, ...old } = asset(SEPARATE) as AssetForm & { nblOtherUnapprovedBuilding?: boolean };
    void _drop;
    expect((migrateAsset(old as AssetForm) as AssetForm).nblOtherUnapprovedBuilding).toBe(false);
  });
});

describe("기타토지 종합합산 선언 + 건축물 있음 — 확인 고지(세액 불변)", () => {
  const noticeCount = (r: Awaited<ReturnType<typeof run>>) => (r.nbl?.warnings ?? []).filter((w) => w === NBL_COMPREHENSIVE_WITH_BUILDING_NOTICE).length;
  const history = {
    nblOtherStateHistoryMode: "changed",
    nblOtherStateEvents: [{ kind: "tax_type_changed", date: "2016-06-01", propertyTaxTypeBefore: "separate" }],
  } as unknown as Partial<AssetForm>;

  it.each([
    ["2% 이상", [COMPREHENSIVE], NON_BUSINESS],
    ["시가표준액 미입력", [COMPREHENSIVE, { nblOtherBuildingValue: "", nblOtherLandValue: "" }], NON_BUSINESS],
    ["이력 경로", [COMPREHENSIVE, history], NON_BUSINESS],
  ] as Array<[string, Array<Partial<AssetForm>>, number]>)("%s: 고지 1건 · 세액 종전 그대로", async (_n, parts, total) => {
    const r = await run(...parts);
    expect(r.total).toBe(total);
    expect(noticeCount(r)).toBe(1);
  });

  it.each([
    ["별도합산 선언(배율 초과)", [SEPARATE, { nblOtherBuildingFloorArea: "100" }]],
    ["2% 미달 — 바닥면적분을 이미 나눈다", [COMPREHENSIVE, UNDER_2]],
    ["§101① 단서 토글", [COMPREHENSIVE, ON]],
    ["건축물 없음", [COMPREHENSIVE, { nblOtherHasBuilding: false }]],
    ["다목으로 전량 사업용", [COMPREHENSIVE, { nblOtherRelatedBusinessType: "hatchang", nblOtherMaxAnnualArea: "500" }]],
  ] as Array<[string, Array<Partial<AssetForm>>]>)("%s: 고지 없음", async (_n, parts) => {
    expect(noticeCount(await run(...parts))).toBe(0);
  });

  it("고지가 안내하는 대로 「별도합산」으로 바꾸면 배율 초과분만 비사업용이다 — 부동산납세과-68 사실관계(200.7㎡ · 바닥 36㎡ · 4배)", async () => {
    const r = await run(SEPARATE, { acquisitionArea: "200.7", transferArea: "200.7", nblOtherBuildingFloorArea: "36" });
    expect(r.nbl?.areaProportioning).toMatchObject({ businessArea: 144, nonBusinessArea: 56.7 });
  });
});
