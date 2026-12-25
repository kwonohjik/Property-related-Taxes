/**
 * SR1225-136(결정 Q-54 · 추가 결정 4·5·6) — 겸용주택에서 상가를 주택으로 바꾼 날을 1세대1주택 비과세 판정에 쓴다.
 *
 * - 「소득세법 시행령」 §154⑤ 단서: 주택이 아닌 건물을 주택으로 바꾸면 보유기간은 주거용으로 사용한 날(분명하지 않으면 공부상 용도변경일)부터 센다.
 *   전부 상가였던 건물은 정본(`resolveBaseHoldingStartDate`)과 같이 2024.2.29. 이후 양도분부터 이 날로 센다.
 * - §155① 종전·신규 순서도 용도변경일로 본다(서면-2024-법규재산-0823 질의3).
 * - 일부가 이미 주택이던 건물은 바꾼 부분만 용도변경일부터 판정해, 보유요건에 못 미치면 그 부분과 남은 상가를 과세한다(부동산거래관리과-1405).
 *   양도일과 무관하다(추가 결정 6).
 * - 장기보유특별공제는 취득일부터 그대로 센다(Q-54 (4)).
 *
 * 시료: 2014-03-15 환산취득, 2026-06-10 11억 양도, 양도 때 주거 200㎡ · 상가 100㎡.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { LAND, MIX, blockedFields, mkForm, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const BUSAN = { regionCode: "2638010100", addressJibun: "부산광역시 사하구 괴정동 1" };
const NOT_REGULATED = { isRegulatedArea: false };
/** 상가 → 주택 용도변경 겸용(환산취득) */
const C2H = (date: string, o: J = {}): J =>
  MIX({
    useEstimatedAcquisition: true, fixedAcquisitionPrice: "", hasPartialUsageChange: true, partialChangeDirection: "commercial_to_house",
    partialChangeDate: date, mixedAcqHousingPrice: "", actualSalePrice: "1100000000", ...o,
  });
const busan = (date: string, o: J = {}, form: J = {}) => mkForm({ assets: [C2H(date, { ...BUSAN, ...o })], n: 0, form: { ...NOT_REGULATED, ...form } });

const status = async (form: ReturnType<typeof mkForm>, patch: (b: J) => void): Promise<string> => {
  try {
    await run(form, patch);
    return "200";
  } catch (e) {
    return String(e).replace(/^Error: /, "").slice(0, 3);
  }
};
const dropDate = (mu: J) => {
  delete mu.partialUsageChange.usageChangeDate;
};

describe("SR1225-136 커밋 1 — 상가 → 주택 용도변경일 필수(⑧ · ⑫)", () => {
  it.each<[string, string, boolean]>([
    ["빈칸", "", true],
    ["건물 취득일과 같은 날", "2014-03-15", true],
    ["양도일 뒤", "2026-06-11", true],
    ["취득일 다음 날", "2014-03-16", false],
    ["양도일 당일", "2026-06-10", false],
  ])("⑧ %s → 차단 %s", (_l, date, blocked) => {
    expect(blockedFields(busan(date)).includes("partialChangeDate")).toBe(blocked);
  });

  it("⑧ 주택 → 상가는 그대로 — 날짜가 비어도 막지 않는다", () => {
    const f = busan("", { partialChangeDirection: "house_to_commercial", useEstimatedAcquisition: false, fixedAcquisitionPrice: "500000000", mixedAcqHousingPrice: "400000000" });
    expect(blockedFields(f)).not.toContain("partialChangeDate");
  });

  it("⑫ 단건 · 함께 양도(주 자산 · 컴패니언) — 날짜를 빼면 400", async () => {
    expect(await status(busan("2023-01-10"), (b) => dropDate(b.mixedUse))).toBe("400");
    const bundled = mkForm({ assets: [C2H("2023-01-10", BUSAN), LAND()], n: 0, form: NOT_REGULATED });
    expect(await status(bundled, (b) => dropDate(b.mixedUse))).toBe("400");
    const landFirst = mkForm({ assets: [{ ...LAND(), assetId: "asset-land1" }, C2H("2023-01-10", { ...BUSAN, assetId: "asset-mix2" })], n: 0, form: NOT_REGULATED });
    expect(await status(landFirst, (b) => dropDate(b.companionAssets.find((c: J) => c.mixedUse).mixedUse))).toBe("400");
    // 양도일 뒤 날짜도 400
    expect(await status(busan("2023-01-10"), (b) => (b.mixedUse.partialUsageChange.usageChangeDate = "2026-06-11"))).toBe("400");
    expect(await status(busan("2023-01-10"), () => {})).toBe("200");
  });
});
