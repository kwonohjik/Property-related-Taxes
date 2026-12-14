/**
 * anchor(④⑧ 읽는 쪽 + route 관통) — 토지 자산에 남은 「토지·건물 취득일 다름」 잔재는 읽지 않는다.
 *
 * 복원분·옛 저장분은 종류 전환 patch(`splitAcquisitionResetPatchForAssetKind`)를 거치지 않는다. 그 잔재가 ④로 가면 엔진이 토지 취득일(창 안)로
 * 비사업용 토지의 위기 취득 배제를 판정하고, 세율 보유기간은 행 취득일로 센다 — 같은 입력에서 칸 하나만 바꿔 대조한다.
 * 실측(수정 전): 양도차익 31억 · 행 2014-01 · 양도 2017-06 — 잔재 없음 1,319,350,000(104-1-8) ↔ 잔재 있음 1,049,600,000(104-1-1 · crisis_acquisition).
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
import { normalizeBuildingCauseInputs } from "@/lib/calc/transfer-land-part-cause";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";
import { runSingle } from "./_helpers/single-multi-route-parity";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const SPLIT = { hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2010-06-01" } as const;

function form(assetOver: Partial<AssetForm>): TransferFormData {
  const f = createDefaultTransferFormData();
  f.assets[0] = {
    ...makeDefaultAsset(1), assetKind: "land", addressJibun: "경기도 이천시 부발읍 1-1", acquisitionCause: "purchase",
    acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "100000000", standardPriceAtTransfer: "500000000", isNonBusinessLand: true, ...assetOver,
  } as AssetForm;
  Object.assign(f, {
    transferDate: "2017-06-01", filingDate: "2017-08-31", contractTotalPrice: "3100000000", isOneHousehold: false,
    householdHousingCount: "0", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
  });
  return f;
}

describe("토지 자산 — 주택·건물 분리취득 잔재", () => {
  it("[R-1] 잔재가 있어도 본문에 토지 취득일이 실리지 않고 세액이 잔재 없는 경우와 같다(위기 취득 배제 없음)", async () => {
    const clean = await runSingle(form({}));
    const stale = await runSingle(form(SPLIT));
    expect(clean.status, JSON.stringify(clean.json).slice(0, 300)).toBe(200);
    expect(stale.status, JSON.stringify(stale.json).slice(0, 300)).toBe(200);
    expect((stale.body as Record<string, unknown>).landAcquisitionDate).toBeUndefined();
    expect(stale.r.calculatedTax).toBe(clean.r.calculatedTax);
    expect(stale.r.rateClause).toBe("104-1-8");
    expect(stale.r.nblSurchargeExcludedBy).toBeUndefined();
    expect(stale.totalTax).toBe(clean.totalTax);
  });

  it("[R-2] 짝 — 주택 자산은 같은 칸을 그대로 싣는다(범위 밖이 아니다)", async () => {
    const housing = await runSingle(form({ assetKind: "housing", isNonBusinessLand: false, ...SPLIT }));
    expect((housing.body as Record<string, unknown>).landAcquisitionDate).toBe("2010-06-01");
  });
});

describe("normalizeBuildingCauseInputs — 읽는 쪽 사본", () => {
  const asset = (over: Partial<AssetForm>) => ({ ...makeDefaultAsset(1), ...over }) as AssetForm;

  it("[N-1] 토지는 분리 플래그·토지 취득일을 비운 사본, 저장값은 그대로", () => {
    const raw = asset({ assetKind: "land", ...SPLIT });
    const n = normalizeBuildingCauseInputs(raw);
    expect(n.hasSeperateLandAcquisitionDate).toBe(false);
    expect(n.landAcquisitionDate).toBe("");
    expect(raw.hasSeperateLandAcquisitionDate).toBe(true);
  });

  it("[N-2] 짝 — 주택·건물은 그대로(같은 객체)", () => {
    const h = asset({ assetKind: "housing", ...SPLIT });
    expect(normalizeBuildingCauseInputs(h).landAcquisitionDate).toBe("2010-06-01");
    const b = asset({ assetKind: "building", ...SPLIT });
    expect(normalizeBuildingCauseInputs(b).hasSeperateLandAcquisitionDate).toBe(true);
  });
});
