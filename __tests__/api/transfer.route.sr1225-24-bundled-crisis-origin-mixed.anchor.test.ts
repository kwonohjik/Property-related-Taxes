/**
 * SR1225-24 — 두 번째 이후 자산이 겸용주택이어도 위기 취득 특례의 취득 경위를 묻지 않았다는 확인 필요를 알린다(세액 불변).
 *
 * 종전에는 `assetKind === "housing"`이고 카드 id가 자산 id와 같을 때만 찾아, 파트 카드(`mu-house-land#…`)로 펼쳐지는 겸용은 고지가 없었다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { HOUSE, LAND, MIX, count, mkForm, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const NOTICE = "묻는 칸이 없어";
const second = (kind: "mixed" | "house", o: J = {}) =>
  (kind === "mixed" ? MIX : HOUSE)({
    assetId: "asset-2b", acquisitionCause: "gift", acquisitionDate: "2010-06-01", actualSalePrice: "1000000000",
    fixedAcquisitionPrice: "500000000", giftReportedValue: "500000000", inheritanceReportedValue: "500000000", ...o,
  });

describe("SR1225-24 함께 양도 — 두 번째 자산이 2010-06-01 증여받은 주택", () => {
  it("겸용주택 — 세액 110,148,524 그대로, 고지 1건", async () => {
    const r = await run(mkForm({ assets: [LAND({ assetId: "asset-l1" }), second("mixed")] }));
    expect(r.tax).toBe(110_148_524);
    expect(count(r.warnings, NOTICE)).toBe(1);
  });
  it("일반 주택 — 종전대로 1건", async () => {
    const r = await run(mkForm({ assets: [LAND({ assetId: "asset-l1" }), second("house")] }));
    expect(count(r.warnings, NOTICE)).toBe(1);
  });
  it("위기 취득 기간 밖이면 고지 없음", async () => {
    const r = await run(mkForm({ assets: [LAND({ assetId: "asset-l1" }), second("mixed", { acquisitionDate: "2014-03-15" })] }));
    expect(count(r.warnings, NOTICE)).toBe(0);
  });
});
