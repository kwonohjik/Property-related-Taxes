/**
 * SR1225-73(결정 Q-38) · SR1225-74 — 겸용주택 기준시가 고지.
 *
 * 73: 주택분만 보면 지방 저가주택(영 §167의3①1호 · 3억원 이하)인데 건물 전체(집행기준 104-167의10-6)는 넘어 배제하지 않은 사실을 알린다.
 *     종전에는 2주택 소형주택(1억원)만 알렸다. 1호에 이 집행기준을 쓰는 것은 유추라 「확인 필요」를 붙이고, 9호에는 붙이지 않는다.
 * 74: 「…원로 판정」 → 「…원으로 판정」.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { LAND, MIX, count, mkForm, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const JEONJU = (housing: string): J =>
  MIX({
    regionCode: "5211113600", addressJibun: "전북특별자치도 전주시 완산구 효자동1가 1",
    mixedTransferHousingPrice: housing, mixedTransferCommercialBuildingPrice: "44000000", mixedTransferLandPricePerSqm: "100000",
  });
const EXCEEDS = "가액기준 지역 · 양도 당시 기준시가 3억원 이하 주택 중과배제를 적용하지 않았습니다"; // SR1225-133 — 「지방」 표기를 고쳤다
const ANALOGY = "소형주택 판정 기준(양도소득세 집행기준 104-167의10-6)을 유추했습니다 — 확인 필요";

describe("SR1225-73 전주(조정대상지역) · 2022-03-01 양도 — 주택분 2.9억, 건물 전체 3억 초과", () => {
  it.each([
    [1, 833_494_630],
    [2, 966_700_851], // 3주택에도 1호가 있다 — 주택 수 조건을 두지 않는다
  ])("다른 주택 %i채 — 세액 그대로, 고지 1건", async (n, want) => {
    const r = await run(mkForm({ assets: [JEONJU("290000000")], n, transferDate: "2022-03-01" }));
    expect(r.tax).toBe(want);
    expect(count(r.warnings, EXCEEDS)).toBe(1);
    expect(r.warnings.find((w) => w.includes(EXCEEDS))).toContain(ANALOGY);
  });

  it("함께 양도도 자산당 한 번", async () => {
    const r = await run(mkForm({ assets: [JEONJU("290000000"), LAND()], transferDate: "2022-03-01" }));
    expect(count(r.warnings, EXCEEDS)).toBe(1);
  });

  it.each([
    [1, "양도 주택을 중과 판정 주택 수에서 뺐습니다"], // 남은 주택이 1채라 배제 사유가 없다
    [2, "다주택 중과 배제 —"],
  ])("짝 — 다른 주택 %i채, 건물 전체도 3억 이하이면 배제되고 근거에 유추 문장이 붙는다", async (n, head) => {
    const r = await run(mkForm({ assets: [JEONJU("240000000")], n, transferDate: "2022-03-01" }));
    expect(r.tax).toBe(510_628_548);
    expect(r.warnings.find((w) => w.includes(ANALOGY))).toContain(head);
    expect(count(r.warnings, EXCEEDS)).toBe(0);
    expect(count(r.warnings, ANALOGY)).toBe(1);
  });

  it("짝 — 주택분만으로도 3억을 넘으면 알리지 않는다", async () => {
    const r = await run(mkForm({ assets: [JEONJU("310000000")], transferDate: "2022-03-01" }));
    expect(count(r.warnings, EXCEEDS)).toBe(0);
  });
});

describe("SR1225-74 서울 — 9호(1억원) 고지", () => {
  it("건물 전체 150,000,000원으로 판정했다고 적고, 지역기준이라 1호 고지·유추 문장은 없다", async () => {
    const r = await run(
      mkForm({ assets: [MIX({ mixedTransferHousingPrice: "90000000", mixedTransferCommercialBuildingPrice: "44000000", mixedTransferLandPricePerSqm: "100000" })] }),
    );
    const notice = r.warnings.find((w) => w.includes("소형주택 중과배제를 적용하지 않았습니다"));
    expect(notice).toContain("150,000,000원으로 판정하므로");
    expect(notice).not.toContain("확인 필요");
    expect(count(r.warnings, EXCEEDS)).toBe(0);
  });
});
