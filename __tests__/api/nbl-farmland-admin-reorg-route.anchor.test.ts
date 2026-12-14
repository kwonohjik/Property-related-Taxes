/**
 * 농지 재촌 — 경작개시 당시 연접(행정구역 개편 전) 인정의 **서버 경로** anchor.
 * 폼(AssetForm) → ⑧ 검증 → ④ 요청 본문 → 실제 route POST(⑫⑭) → 엔진 → 응답 `nonBusinessLandJudgmentDetail.residenceMatch`.
 *
 * 신규 입력 칸이 없으므로 요청 본문에 새 키가 없다 — 「UI가 보낸 칸만으로 route가 같은 결론을 낸다」를 고정한다(⑫ 침묵 strip 없음).
 * 계획서: docs/00-pm/nbl-farmland-admin-reorg-adjacency.plan.md §4.3
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { allIssues, captureBody, postTransfer } from "../calc/_helpers/redev-one-house-route";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
});

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** 김포시 농지 · 2015 취득 · 자경 2015~2026-06-30 · 거주 = 인천 서해구(현행 매트릭스로는 김포시와 연접하지 않는다). */
function form(over: Partial<AssetForm> = {}): TransferFormData {
  const f = createDefaultTransferFormData();
  f.transferDate = "2026-12-14";
  f.filingDate = "2027-02-28";
  f.contractTotalPrice = "1000000000";
  f.assets = [
    Object.assign({ ...makeDefaultAsset(1) }, {
      assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", acquisitionArea: "500", transferArea: "500",
      addressJibun: "경기 김포시 테스트동 1", fixedAcquisitionPrice: "300000000", actualSalePrice: "1000000000", isNonBusinessLand: true,
      nblUseDetailedJudgment: true, nblLandType: "farmland", nblZoneType: "agriculture_forest", nblLandSigunguCode: "41570",
      nblFarmingSelf: true,
      nblBusinessUsePeriods: [{ startDate: "2015-01-01", endDate: "2026-06-30", usageType: "자경" }],
      nblResidenceHistories: [
        { sigunguCode: "28275", sigunguName: "인천 서해구", startDate: "2015-01-01", endDate: "2026-06-30", hasResidentRegistration: true },
      ],
    }, over) as AssetForm,
  ];
  return f;
}

async function run(f: TransferFormData) {
  const body = await captureBody(f);
  const r = await postTransfer(body);
  return { ...r, body, nbl: r.result?.nonBusinessLandJudgmentDetail as Loose | undefined, issues: allIssues(f) };
}

describe("[REORG-ROUTE] 폼 → ⑧ → ④ → route → 엔진", () => {
  it("RT-1 개편 전 경작 농지 — ⑧ 통과 · 200 · 연접(byReorg) 인정", async () => {
    const r = await run(form());
    expect(r.issues).toEqual([]);
    expect(r.status).toBe(200);
    expect(r.nbl?.residenceMatch?.matchType).toBe("adjacent");
    expect(r.nbl?.residenceMatch?.byReorg).toBe(true);
  });

  it("RT-2 대조: 경작개시가 시행일 이후면 같은 거주 이력이 재촌으로 인정되지 않는다(현행 판정)", async () => {
    const r = await run(form({
      nblBusinessUsePeriods: [{ startDate: "2026-07-01", endDate: "2026-12-14", usageType: "자경" }],
      nblResidenceHistories: [
        { sigunguCode: "28275", sigunguName: "인천 서해구", startDate: "2026-07-01", endDate: "2026-12-14", hasResidentRegistration: true },
      ],
    }));
    expect(r.status).toBe(200);
    expect(r.nbl).toBeDefined();
    expect(r.nbl?.residenceMatch).toBeUndefined();
  });

  it("RT-3 임야는 같은 입력이어도 적용하지 않는다(보류 결정)", async () => {
    const r = await run(form({ nblLandType: "forest" }));
    expect(r.nbl).toBeDefined();
    expect(r.nbl?.residenceMatch?.byReorg).toBeUndefined();
  });
});

describe("[REORG-ROUTE-BJDONG] 법정동 — 폼 → ④ → route(⑫ strip 없음) → 엔진", () => {
  const MANSEOK = "2812510100"; // 제물포구 만석동 — 옛 동구
  const SINHEUNG3 = "2812513500"; // 제물포구 신흥동3가 — 옛 중구
  const base = (landBjdong: string, rowBjdong?: string): Partial<AssetForm> => ({
    addressJibun: "인천 제물포구 테스트동 1",
    nblLandSigunguCode: "28125",
    nblLandBjdongCode: landBjdong,
    nblResidenceHistories: [
      { sigunguCode: "28290", sigunguName: "인천 검단구", startDate: "2015-01-01", endDate: "2026-06-30", hasResidentRegistration: true, ...(rowBjdong ? { bjdongCode: rowBjdong } : {}) },
    ],
  } as unknown as Partial<AssetForm>);

  it("RT-B1 요청 본문에 토지 법정동이 실리고 · 옛 동구 몫이면 연접(byReorg)", async () => {
    const r = await run(form(base(MANSEOK)));
    expect(r.issues).toEqual([]);
    expect(r.status).toBe(200);
    expect((r.body as Loose).nonBusinessLandRaw?.nblLandBjdongCode).toBe(MANSEOK);
    expect(r.nbl?.residenceMatch?.matchType).toBe("adjacent");
    expect(r.nbl?.residenceMatch?.byReorg).toBe(true);
  });

  it("RT-B2 옛 중구 몫이면 연접으로 보지 않는다 · 법정동을 모르면 확장하지 않는다", async () => {
    expect((await run(form(base(SINHEUNG3)))).nbl?.residenceMatch).toBeUndefined();
    expect((await run(form(base("")))).nbl?.residenceMatch).toBeUndefined();
  });

  it("RT-B3 시·군·구를 직접 바꿔 법정동과 어긋나면 확장하지 않는다(판정 함수가 무시)", async () => {
    const r = await run(form({ ...base(MANSEOK), nblLandSigunguCode: "41570" }));
    expect(r.nbl?.residenceMatch?.byReorg).not.toBe(true);
  });

  it("RT-B4 거주 행 법정동(⑫ 행 스키마)이 strip되지 않는다 — 검단구 토지 / 제물포구 거주(옛 동구)", async () => {
    const r = await run(form({
      addressJibun: "인천 검단구 테스트동 1",
      nblLandSigunguCode: "28290",
      nblLandBjdongCode: "",
      nblResidenceHistories: [
        { sigunguCode: "28125", sigunguName: "인천 제물포구", startDate: "2015-01-01", endDate: "2026-06-30", hasResidentRegistration: true, bjdongCode: MANSEOK },
      ],
    } as unknown as Partial<AssetForm>));
    expect(r.status).toBe(200);
    expect(r.nbl?.residenceMatch?.byReorg).toBe(true);
  });
});
