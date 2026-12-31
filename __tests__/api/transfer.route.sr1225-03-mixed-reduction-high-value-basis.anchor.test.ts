/**
 * SR1225-03(결정 Q-2) — 겸용주택 × 조특법 §99의3의 고가주택 판정 가액은 1세대1주택 비과세가 적용될 때만 건물 전체이고, 그 밖에는 주택분이다.
 *
 * 종전에는 비과세가 아니어도(2주택) 주택 연면적이 더 크면 건물 전체 가액으로 판정해, 단건만 감면이 빠지고 같은 물건의 함께 양도·지분 경로는 감면됐다.
 * 근거: 서일46014-11115 · 서면4팀-1408 · 서면4팀-1412 · 양도소득세 집행기준 89-156-3.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { count, LAND, MIX, mkForm, run, shares, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const reduction = (contractDate: string): J => ({
  type: "new_99_3", contractDate993: contractDate, acquisitionType993: "from_builder", firstContract993: "yes", region993: "outside_speculation",
  standardPriceAtAcquisition993: "100000000", standardPriceAt5Years: "200000000", standardPriceAtTransfer993: "400000000", exclusiveAreaSqm993: "84",
  isRecontractExcluded993: false, recontractUnavoidableCause993: false, isRedevelopedNewHouse993: false, previousHouseStdPrice993: "",
  isResident993: true, isHousingConstructionBusiness993: false, hasOccupancyAtContract: false,
});
/** 수원 영통 — 2003-03-01 계약 · 2003-09-01 취득 */
const SUWON = (price: string, o: J = {}): J =>
  MIX({
    addressJibun: "경기도 수원시 영통구 매탄동 1", regionCode: "4111710100", acquisitionDate: "2003-09-01", actualSalePrice: price,
    reductions: [reduction("2003-03-01")], ...o,
  });
const SMALLER_HOUSE = { residentialFloorArea: "100", nonResidentialFloorArea: "200" };

describe("SR1225-03 겸용 × §99의3 고가주택 판정 가액", () => {
  it.each<[string, string, number, J, number, number]>([
    ["12억 — 2주택", "1200000000", 1, {}, 125_724_904, 125_724_904],
    ["12억 + 1원 — 2주택(전체로 보면 고가)", "1200000001", 1, {}, 125_724_904, 125_724_904],
    ["15억 — 2주택(주택분 983,606,557)", "1500000000", 1, {}, 192_229_461, 192_229_461],
    ["20억 — 2주택(주택분도 고가)", "2000000000", 1, {}, 692_794_218, 692_794_218],
    ["15억 — 1세대1주택 비과세면 건물 전체로 판정", "1500000000", 0, {}, 69_277_107, 69_277_107],
    ["15억 — 주택 연면적이 더 작으면 주택분", "1500000000", 1, SMALLER_HOUSE, 203_566_055, 203_566_056],
  ])("%s", async (_l, price, n, o, single, bundled) => {
    expect((await run(mkForm({ assets: [SUWON(price, o)], n }))).tax).toBe(single);
    expect((await run(mkForm({ assets: [SUWON(price, o), LAND()], n }))).tax).toBe(bundled);
  });

  // 이 갈래는 세액이 같고(주택분이 12억 이하면 비과세라 차감할 소득이 0원) 감면 판정만 갈린다 — 결과 단계 제목으로 고정한다.
  it.each([
    ["1세대1주택 비과세 12억 — 고가주택 아님", "1200000000", 0, "양도소득금액 차감"],
    ["1세대1주택 비과세 12억 + 1원 — 건물 전체가 고가(주택분은 12억 이하)", "1200000001", 0, "적용 불가"],
    ["1세대1주택 비과세 15억 — 건물 전체가 고가(주택분 983,606,557)", "1500000000", 0, "적용 불가"],
    ["2주택 15억 — 주택분으로 판정해 고가주택 아님", "1500000000", 1, "양도소득금액 차감"],
  ])("%s", async (_l, price, n, verdict) => {
    const { result } = await run(mkForm({ assets: [SUWON(price)], n }));
    const step = result.steps.find((s: J) => s.id === "income-deduction-new-housing");
    expect(step.title).toBe(`§99의3 신축주택 과세특례 — ${verdict} (주택분)`);
  });

  // D1-V8 — 주택 카드가 비과세로 끝나면 카드 엔진은 감면을 평가하지 않는다. 겸용 엔진의 «적용 불가» 사유를 결과 경고에 자산 이름과 함께 한 번 싣는다.
  it.each([
    ["12억 + 1원", "1200000001"],
    ["15억", "1500000000"],
  ])("함께 양도 — 1세대1주택 비과세 %s: 적용 불가 사유가 남는다", async (_l, price) => {
    const r = await run(mkForm({ assets: [SUWON(price), LAND()], n: 0 }));
    const reasons = r.warnings.filter((w) => w.includes("§99의3 신축주택 과세특례 — 적용 불가"));
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toMatch(/^\[.+\] 조세특례제한법|^\[.+\] §99의3/);
    expect(reasons[0]).toContain("고가주택");
  });

  it.each([
    ["1세대1주택 12억 — 고가주택 아님", "1200000000", 0],
    ["2주택 15억 — 차감 적용", "1500000000", 1],
  ])("함께 양도 대조 %s: 적용 불가 경고 없음", async (_l, price, n) => {
    const r = await run(mkForm({ assets: [SUWON(price), LAND()], n }));
    expect(count(r.warnings, "적용 불가")).toBe(0);
  });

  it("함께 양도 대조 25억 — 주택 카드가 스스로 사유를 내면 경고를 겹쳐 싣지 않는다", async () => {
    const r = await run(mkForm({ assets: [SUWON("2500000000"), LAND()], n: 0 }));
    expect(r.cards.some((c: J) => c.steps?.some((s: J) => String(s.label ?? "").includes("§99의3") && String(s.label ?? "").includes("적용 불가")))).toBe(true);
    expect(count(r.warnings, "§99의3 신축주택 과세특례 — 적용 불가")).toBe(0);
  });

  it("15억 — 지분 60/40도 같은 결론", async () => {
    const r = await run(mkForm({ assets: shares(SUWON("1500000000")), form: { contractTotalPrice: "1500000000" } }));
    expect(r.tax).toBe(192_229_462);
  });

  it("둘째 시료(용인 수지 180㎡/90㎡ · 14억 · 주택분 918,032,786) — 단건이 함께 양도와 같다", async () => {
    const a = MIX({
      addressJibun: "경기도 용인시 수지구 풍덕천동 1", regionCode: "4146510100", residentialFloorArea: "180", nonResidentialFloorArea: "90",
      acquisitionDate: "2004-02-10", actualSalePrice: "1400000000", reductions: [reduction("2003-05-10")],
    });
    expect((await run(mkForm({ assets: [a], transferDate: "2026-07-01" }))).tax).toBe(169_484_467);
  });
});
