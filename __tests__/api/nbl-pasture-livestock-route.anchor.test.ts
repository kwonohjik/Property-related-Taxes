/**
 * 목장용지 기준면적(「소득세법 시행령」 §168의10③ · [별표 1의3]) — 필수 입력 · 여러 축종 합산 · 두수 산정 불가.
 * 화면 폼 → ⑧ → ④⑬ → 실제 route(⑫⑭) → 엔진. 계획서: docs/00-pm/nbl-unapproved-building-and-pasture-area.plan.md §3 · 수치는 mock 세율표 실측값이다.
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
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);

const BUSINESS = 181_566_000;
const NON_BUSINESS = 234_091_000;

/** 30,000㎡ · 농림지역 · 축산업 영위 · 2014-06-01 → 2024-06-03 · 4억 → 10억 */
const LAND = {
  assetKind: "land", landNature: "standalone", acquisitionArea: "30000", transferArea: "30000", addressJibun: "강원 홍천군 테스트리 1",
  acquisitionCause: "purchase", acquisitionDate: "2014-06-01", fixedAcquisitionPrice: "400000000", standardPriceAtTransfer: "500000000",
  isNonBusinessLand: true, nblUseDetailedJudgment: true, nblZoneType: "agriculture_forest", nblLandType: "pasture",
  nblPastureIsLivestockOperator: true,
} as Partial<AssetForm>;
const ALL = { nblPastureHasFacility: true, nblPastureHasGrassland: true, nblPastureHasFodder: true } as Partial<AssetForm>;
const COW4 = { ...ALL, nblPastureLivestockType: "hanwoo_breeding", nblPastureLivestockCount: "4" } as Partial<AssetForm>; // 30,050㎡
const PIG100 = { nblPastureLivestockType: "pig", nblPastureLivestockCount: "100", nblPastureHasFacility: true } as Partial<AssetForm>; // 1,260㎡
const row = (over: object = {}) => ({ id: "r1", livestockType: "hanwoo_breeding", livestockCount: "4", hasFacility: true, hasGrassland: true, hasFodder: true, ...over });
const extra = (...rows: object[]) => ({ nblPastureExtraLivestock: rows }) as unknown as Partial<AssetForm>;
const UNAVAILABLE = { nblPastureCountUnavailable: true } as Partial<AssetForm>;

const asset = (...parts: Array<Partial<AssetForm>>) => Object.assign({ ...makeDefaultAsset(1) }, LAND, ...parts) as AssetForm;
async function run(...parts: Array<Partial<AssetForm>>) {
  const f: TransferFormData = createDefaultTransferFormData();
  f.transferDate = "2024-06-03";
  f.filingDate = "2024-08-31";
  f.contractTotalPrice = "1000000000";
  f.assets = [asset(...parts)];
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
  const json = (await res.json()) as {
    error?: { fieldErrors?: Record<string, string[]> };
    data?: { result?: { totalTax?: number; nonBusinessLandJudgmentDetail?: { isNonBusinessLand: boolean; areaProportioning?: { nonBusinessArea: number } } } };
  };
  const nbl = json.data?.result?.nonBusinessLandJudgmentDetail;
  return {
    status: res.status,
    fields: [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f)).map((i) => i.field),
    apiFields: Object.keys(json.error?.fieldErrors ?? {}),
    raw: cap.body?.nonBusinessLandRaw,
    total: json.data?.result?.totalTax,
    nbl,
    text: JSON.stringify(nbl ?? {}),
  };
}

describe("기준면적 필수 입력 — 엔진이 읽을 때만", () => {
  it.each([
    ["축종 미선택", {}, "nblPastureLivestockType"],
    ["두수 빈칸", { nblPastureLivestockType: "hanwoo_breeding" }, "nblPastureLivestockCount"],
    ["두수 0", { nblPastureLivestockType: "hanwoo_breeding", nblPastureLivestockCount: "0" }, "nblPastureLivestockCount"],
    ["추가 행 축종 미선택", { ...COW4, ...extra(row({ livestockType: "" })) }, "nblPastureExtraLivestock.0.livestockType"],
    ["추가 행 두수 빈칸", { ...COW4, ...extra(row(), row({ id: "r2", livestockCount: "" })) }, "nblPastureExtraLivestock.1.livestockCount"],
  ] as Array<[string, Partial<AssetForm>, string]>)("%s: ⑧이 그 칸을 짚고 ⑫도 400", async (_n, over, field) => {
    const r = await run(over);
    expect(r.fields).toContain(field);
    expect(r.status).toBe(400);
    expect(r.apiFields).toContain(`nonBusinessLandRaw.${field}`);
  });

  it.each([
    ["축산업 미영위", { nblPastureIsLivestockOperator: false }, NON_BUSINESS],
    ["사회복지법인등 직접 사용(지역·면적 면제)", { nblPastureIsSpecialOrgUse: true }, BUSINESS],
  ] as Array<[string, Partial<AssetForm>, number]>)("%s: 축종을 요구하지 않는다", async (_n, over, total) => {
    const r = await run(over);
    expect(r.fields).toEqual([]);
    expect(r.status).toBe(200);
    expect(r.total).toBe(total);
  });
});

describe("여러 축종 — 기준면적 합산", () => {
  it("한 축종은 종전 세액 그대로", async () => {
    expect((await run(COW4)).total).toBe(BUSINESS);
    const pig = await run(PIG100);
    expect(pig.nbl?.areaProportioning?.nonBusinessArea).toBe(28_740);
    expect(pig.total).toBe(224_943_400);
    expect(pig.text).not.toContain("두 축종 이상");
  });

  it("돼지 100두 + 한우 4두 = 31,310㎡ → 한도 이내(사업용) + 확인 필요", async () => {
    const r = await run(PIG100, extra(row()));
    expect(r.fields).toEqual([]);
    expect(r.raw?.nblPastureExtraLivestock).toHaveLength(1); // ④⑬
    expect(r.nbl?.isNonBusinessLand).toBe(false);
    expect(r.total).toBe(BUSINESS);
    expect(r.text).toContain("31310㎡");
    expect(r.text).toContain("두 축종 이상");
  });

  it("시설은 축종마다 따로 본다 — 한우에 초지가 없으면 1,260 + 10,050 = 11,310㎡", async () => {
    const r = await run(PIG100, extra(row({ hasGrassland: false })));
    expect(r.nbl?.areaProportioning?.nonBusinessArea).toBe(18_690);
  });
});

describe("두수 산정 불가 · 전송 · 복원", () => {
  it("산정 불가: 축종 없이 계산되고 면적기준을 적용하지 않으며 확인 필요를 알린다", async () => {
    const r = await run(UNAVAILABLE);
    expect(r.fields).toEqual([]);
    expect(r.total).toBe(BUSINESS);
    expect(r.text).toContain("가축두수를 산정할 수 없");
    expect(r.text).toContain("확인 필요");
  });

  it("산정 불가를 켜면 남은 축종 값은 판정에 쓰이지 않는다", async () => {
    const r = await run(PIG100, extra(row({ livestockCount: "" })), UNAVAILABLE);
    expect(r.raw?.nblPastureExtraLivestock).toEqual([]);
    expect(r.status).toBe(200);
    expect(r.nbl?.isNonBusinessLand).toBe(false);
  });

  it("지목이 목장이 아니면 남은 값을 보내지 않는다", async () => {
    const r = await run(extra(row({ livestockType: "" })), UNAVAILABLE, { nblLandType: "farmland" } as Partial<AssetForm>);
    expect(r.raw?.nblPastureExtraLivestock).toEqual([]);
    expect(r.raw?.nblPastureCountUnavailable).toBe(false);
  });

  it("고지가 없는 입력칸(기준면적 직접 입력)을 안내하지 않는다", async () => {
    for (const r of [await run(PIG100), await run(UNAVAILABLE)]) {
      expect(r.text).not.toContain("직접 입력");
      expect(r.text).not.toContain("기준면적 미입력");
    }
  });

  it("칸이 없던 이력 복원: 추가 축종 없음 · 꺼짐", () => {
    const old = { ...asset(COW4) } as unknown as Record<string, unknown>;
    delete old.nblPastureExtraLivestock;
    delete old.nblPastureCountUnavailable;
    const m = migrateAsset(old as unknown as AssetForm) as AssetForm;
    expect(m.nblPastureExtraLivestock).toEqual([]);
    expect(m.nblPastureCountUnavailable).toBe(false);
  });
});
