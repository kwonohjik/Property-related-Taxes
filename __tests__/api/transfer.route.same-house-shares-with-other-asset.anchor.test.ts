/**
 * anchor — 한 주택을 지분 두 카드로 넣고 다른 자산을 함께 양도하면, 지분 분할(전 자산 지분)이 아니어서 카드마다 주택 한 채로 센다.
 * 1세대1주택 시료(0원이어야 함)가 117,810,000원이 됐고, 화면 안내는 다건을 권했으나 다건은 주택 지분 분할을 받지 않는다.
 * ⑧은 그 사실을 말하고 ⑫는 같은 조건을 400으로 거절한다(사용자 결정 — 계산 지원은 하지 않는다).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { SAME_HOUSE_SHARES_WITH_OTHER_ASSET_MESSAGE as MESSAGE } from "@/lib/calc/same-day-housing-bundle";
import { SAME_HOUSE_SHARES_AS_BUNDLE_MESSAGE as BUNDLE_ONLY } from "@/lib/calc/same-day-housing-bundle";
import { HOUSE, LAND, mkForm, run, shares, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const SALE = 1_100_000_000;
const house = (over: J = {}) => HOUSE({ actualSalePrice: String(SALE), ...over });
const form = (assets: J[], total: number, extra: J = {}) =>
  mkForm({ n: 0, form: { contractTotalPrice: String(total), ...extra }, assets: assets.map((a, i) => ({ ...a, assetId: `asset-${i + 1}` })) });
const messages = (f: ReturnType<typeof form>) => [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).map((i) => i.message));

describe("같은 주택의 지분 카드 + 토지", () => {
  it.each([
    ["지분 먼저", [...shares(house()), LAND()]],
    ["토지 먼저", [LAND(), ...shares(house())]],
  ])("%s — ⑧·⑫가 같은 문구로 막는다", async (_label, assets) => {
    const f = form(assets, SALE + 100_000_000);
    expect(messages(f)).toContain(MESSAGE);
    await expect(run(f)).rejects.toThrow("같은 주택을 지분으로 나눠 입력한 자산");
  }, 60_000);

  // 토지를 지워도 「함께 양도」 모드는 남는다 — 「다른 자산을 빼면」으로는 풀리지 않아 다시 넣는 경로를 말한다.
  it("토지를 지우고 지분 카드만 남은 함께 양도 — 지분별 취득으로 다시 넣으라고 말한다", () => {
    const f = form(shares(house()), SALE, { assetSplitMode: "companion" });
    expect(messages(f)).toContain(BUNDLE_ONLY);
    expect(messages(f)).not.toContain(MESSAGE);
  });

  it("대조 — 지분 분할(지분별 취득)이면 계산한다(1세대1주택 0원)", async () => {
    const f = form(shares(house()), SALE);
    expect(messages(f)).toEqual([]);
    expect((await run(f)).tax).toBe(0);
  }, 60_000);

  it("대조 — 소재지가 다른 주택 두 채의 지분은 종전 안내(주택 2채)", () => {
    const [a, b] = shares(house());
    const f = form([a, { ...b, addressJibun: "서울특별시 강남구 역삼동 2" }, LAND()], SALE + 100_000_000);
    expect(messages(f).some((m) => m.includes("주택이 2채 함께양도로"))).toBe(true);
    expect(messages(f)).not.toContain(MESSAGE);
  });

  it("대조 — 1세대도 조정대상지역도 아니면 종전대로 계산한다", async () => {
    const away = { regionCode: "4831010100", addressJibun: "경상남도 거제시 고현동 1" };
    const assets = [...shares(house(away)), LAND({ ...away, addressJibun: "경상남도 거제시 고현동 9" })];
    const f = form(assets, SALE + 100_000_000, { isOneHousehold: false, isRegulatedArea: false });
    expect(messages(f)).not.toContain(MESSAGE);
    expect((await run(f)).tax).toBeGreaterThanOrEqual(0);
  }, 60_000);
});
