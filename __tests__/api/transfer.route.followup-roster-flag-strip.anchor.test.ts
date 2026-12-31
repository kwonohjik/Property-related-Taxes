/**
 * anchor — 다주택 중과 리뷰 후속(테스트만): 엔진 내부 값 `rosterOnPrimaryAsset`(SR1225-79)을 요청 본문에 넣어도 route가 받지 않는다.
 *
 * 값은 함께 양도 route가 주 자산 명부에서 파생한다. 본문 주입이 통하면 「목록이 입력되지 않아」 고지가 「목록은 첫 자산에만 적용되어」로 바뀐다.
 * 파생 방향(명부 있음 → 「첫 자산에만」)은 `__tests__/calc/companion-house-regulated-own-address.anchor.test.ts` E1-79c가 본다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { captureBody, postTransfer } from "../calc/_helpers/redev-one-house-route";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const house = (n: number) => ({
  ...makeDefaultAsset(n),
  assetKind: "housing" as const,
  acquisitionCause: "purchase" as const,
  acquisitionDate: "2018-06-01",
  fixedAcquisitionPrice: "300000000",
  actualSalePrice: "900000000",
  standardPriceAtTransfer: "500000000",
  addressJibun: "서울특별시 마포구 테스트동 1-1",
  regionCode: "",
  residenceInputMode: "direct" as const,
  residencePeriodMonthsAsset: "0",
});

/** 명부 없이 「세대 보유 주택 수」 2채만 적은 본문(⑧ 밖 직접 호출). */
async function bodyWithoutRoster(assets: ReturnType<typeof house>[]) {
  const f = createDefaultTransferFormData();
  Object.assign(f, {
    transferDate: "2026-06-01", contractTotalPrice: String(900_000_000 * assets.length), isOneHousehold: false, householdHousingCount: "2",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, residencePeriodMonths: "0", assets,
  });
  const body = await captureBody(f);
  expect(body.houses).toBeUndefined();
  return body;
}

const notices = (json: unknown): string[] => {
  const d = (json as { data?: { result?: { warnings?: string[] }; aggregated?: { warnings?: string[] } } }).data;
  return [...(d?.result?.warnings ?? []), ...(d?.aggregated?.warnings ?? [])].filter((w) => w.includes("중과를 적용했습니다"));
};

describe("rosterOnPrimaryAsset 본문 주입은 버려진다", () => {
  it.each([
    ["단건", 1],
    ["함께 양도", 2],
  ] as const)("%s — 「목록이 입력되지 않아」 고지가 그대로이고 세액도 같다", async (_l, n) => {
    const body = await bodyWithoutRoster(Array.from({ length: n }, (_, i) => house(i + 1)));
    const companions = body.companionAssets as Record<string, unknown>[] | undefined;
    const injected = {
      ...body,
      rosterOnPrimaryAsset: true,
      ...(companions ? { companionAssets: companions.map((c) => ({ ...c, rosterOnPrimaryAsset: true })) } : {}),
    };
    const a = await postTransfer(body);
    const b = await postTransfer(injected);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(notices(a.json).length).toBeGreaterThan(0);
    for (const w of notices(b.json)) {
      expect(w).toContain("다른 보유 주택 목록이 입력되지 않아");
      expect(w).not.toContain("첫 자산에만 적용되어");
    }
    expect(b.json.data).toEqual(a.json.data);
  });
});
