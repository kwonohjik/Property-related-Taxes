/**
 * SR1225-136(사용자 결정 14) — 일부가 이미 주택이던 겸용주택에서 상가를 주택으로 바꾼 부분이 §154① 요건 미달로 과세되면, 당초 주택분이
 * 1세대1주택 의제(§155① · §155②)로 비과세되더라도 바꾼 부분은 「소득세법 시행령」 §167의10①15호의 「같은 항의 요건을 모두 충족하는 주택」이 아니다
 * → 바꾼 부분에만 다주택 중과(+20%p · 장특 배제). 한시 유예(같은 항 12의2)와 15호 밖 배제(9호 1억원 이하 등)는 그대로 본다.
 *
 * 시료: 강남 2014-03-15 환산취득, 2026-06-10 11억 양도, 양도 때 주거 200㎡ · 상가 100㎡(취득 때 주거 100㎡ · 상가 200㎡).
 * 단건 = 함께 양도(겸용 + 차익 0원 토지) · 지분 60/40은 카드 금액 절사로 1원 다를 수 있다(종전 대조와 같은 크기).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { getReductionDefault } from "@/components/calc/transfer/UnifiedReductionPanel-defaults";
import { LAND, MIX, count, mkForm, other, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const PART = { partialChangeAcqResidentialArea: "100", partialChangeAcqCommercialArea: "200", mixedAcqHousingPrice: "200000000" };
const C2H = (date: string, o: J = {}): J =>
  MIX({
    useEstimatedAcquisition: true, fixedAcquisitionPrice: "", hasPartialUsageChange: true, partialChangeDirection: "commercial_to_house",
    partialChangeDate: date, actualSalePrice: "1100000000", ...PART, ...o,
  });
/** §155① 일시적 2주택 — 신규주택 2025-02-01 */
const temp2 = (date: string, transferDate?: string, o: J = {}, form: J = {}) =>
  mkForm({ assets: [C2H(date, o)], houses: [other("n1", { acquisitionDate: "2025-02-01" })], transferDate, form });
/** §155② 상속주택(별도세대 · 상속개시 2020-05-01) + 일반주택 양도 */
const inherited = () =>
  mkForm({
    assets: [C2H("2026-01-10")],
    houses: [other("n1", { isInherited: true, inheritedDate: "2020-05-01", acquisitionDate: "2020-05-01", decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true })],
  });
const withLand = (f: ReturnType<typeof mkForm>) =>
  ({ ...f, assets: [...f.assets, LAND()], contractTotalPrice: String(Number(f.contractTotalPrice) + 100_000_000) }) as ReturnType<typeof mkForm>;
const split6040 = (f: ReturnType<typeof mkForm>) =>
  ({
    ...f,
    assets: [
      { ...f.assets[0], ownershipNumerator: "60", ownershipDenominator: "100" },
      { ...f.assets[0], ownershipNumerator: "40", ownershipDenominator: "100", assetId: "asset-2b" },
    ],
  }) as ReturnType<typeof mkForm>;

const NOTICE = "「같은 항의 요건을 모두 충족하는 주택」을 다주택 중과에서 빼는 규정";
/** 바꾼 부분 고지(비과세에서 뗐다)의 장특 구절 — 중과로 배제면 배제, 아니면 표1 */
const LTHD_EXCLUDED = "장기보유특별공제는 다주택 중과로 배제했습니다";
const LTHD_TABLE1 = "장기보유특별공제는 취득일부터 표1을 적용했습니다";
const SMALL = { mixedTransferHousingPrice: "50000000", mixedTransferCommercialBuildingPrice: "10000000", mixedTransferLandPricePerSqm: "100000" };

describe("SR1225-136 결정 14 — 바꾼 부분은 15호에서 빼지 않는다", () => {
  it.each<[string, () => ReturnType<typeof mkForm>, number, number]>([
    ["§155① · 용도변경 2026-01-10", () => temp2("2026-01-10"), 118_607_175, 118_607_176],
    ["§155① · 용도변경 2023-01-10 · 거주 0개월", () => temp2("2023-01-10"), 118_607_175, 118_607_176],
  ])("%s — 단건 = 함께 양도 = 지분", async (_l, f, tax, shareTax) => {
    const form = f();
    const single = await run(form);
    expect(single.tax).toBe(tax);
    expect(single.result.housingPart.isExempt).toBe(true);
    expect(single.result.usageChangeSurcharge).toMatchObject({ applied: true, lthdExcluded: true, surchargeAddon: 0.2 });
    expect(single.result.housingPart.usageChangePart).toMatchObject({ landDeduction: 0, buildingDeduction: 0, surchargeLthdExcluded: true });
    // 바꾼 부분만 §104⑦1호 세율 — 당초 주택분 · 상가는 기본세율
    expect(single.result.total.partRateClauses.map((p: J) => `${p.kind}:${p.rateClause}`)).toEqual([
      "housing:104-1-1", "housing_usage_change:104-7-1", "commercial_land:104-1-1", "commercial_building:104-1-1",
    ]);
    expect(count(single.warnings, NOTICE)).toBe(1);
    expect([count(single.warnings, LTHD_EXCLUDED), count(single.warnings, LTHD_TABLE1)]).toEqual([1, 0]);
    const bundled = await run(withLand(form));
    expect(bundled.tax).toBe(tax);
    expect(count(bundled.warnings, NOTICE)).toBe(1);
    expect([count(bundled.warnings, LTHD_EXCLUDED), count(bundled.warnings, LTHD_TABLE1)]).toEqual([1, 0]);
    expect((await run(split6040(form))).tax).toBe(shareTax);
  });

  it("고지 — 당초 주택분이 빠진 배제 사유(§155① · 15호)를 인용하고 확인 필요를 단다", async () => {
    const r = await run(temp2("2026-01-10"));
    const notice = r.warnings.find((w) => w.includes(NOTICE))!;
    expect(notice).toContain("§167의10①15호·§155①");
    expect(notice).toContain("가산세율 20%p");
    expect(notice).toContain("장기보유특별공제는 표1 대신 배제");
    expect(notice).toContain("확인 필요");
  });

  it("§155② 상속주택 보유 일반주택 — 단건도 바꾼 부분 중과(15호 · §155② 인용)", async () => {
    const r = await run(inherited());
    expect(r.tax).toBe(118_607_175);
    expect(r.warnings.find((w) => w.includes(NOTICE))).toContain("§155②");
  });

  /**
   * D2-R1 — 묶음 경로의 겸용 서브엔진이 카드와 같은 세대 사실(§155② · §155⑥1호·⑦·⑧)로 판정해야 바꾼 부분을 비과세에서 뗀다.
   * 종전(83284eb97 이후 D2 커밋까지)에는 서브엔진에 그 사실이 없어 바꾼 부분이 카드에서 통째로 비과세됐다(함께 양도 · 토지 주 자산 · 지분 모두 9,468,301~2).
   */
  const landFirst = (f: ReturnType<typeof mkForm>) => {
    const b = withLand(f);
    return { ...b, assets: [b.assets[1], b.assets[0]] } as ReturnType<typeof mkForm>;
  };
  const inh = (d: string) =>
    other("n1", { isInherited: true, inheritedDate: d, acquisitionDate: d, decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true });
  const nonCapital = { region: "non_capital", regionCode: "2614010100", acquisitionDate: "2018-01-01" };
  const RURAL = other("hr", { ...nonCapital, officialPrice: "100000000", isApartment: false, oneHouseRuralHouse: true, ruralHouseKind: "farm_exit", ruralOwnerResidenceYears: "6", ruralOutsideCapitalEupMyeon: true, ruralReturnedToFarmExitHouse: false });
  const HERITAGE = other("hh", { ...nonCapital, officialPrice: "400000000", isApartment: false, oneHouseCulturalHeritage: true });
  const UNAVOIDABLE = other("hu", { ...nonCapital, officialPrice: "400000000", isApartment: true, oneHouseUnavoidableOutsideCapital: true, unavoidableOutsideCapitalReason: "work", unavoidableOutsideCapitalResolvedDate: "2025-06-01" });
  it.each<[string, J[], number, number]>([
    ["§155② 상속주택(2020 상속)", [inh("2020-05-01")], 118_607_175, 118_607_176],
    ["§155② + §155① 3주택(+30%p)", [inh("2020-05-01"), other("n2", { acquisitionDate: "2025-02-01" })], 140_758_705, 140_758_706],
    ["§155② 상속 5년 이내 — 중과 주택 수에서 빠져 중과 없음", [inh("2023-05-01")], 68_867_097, 68_867_098],
    // D2-S3 — 축 B 둘째 지분 카드가 §155⑥1호 · ⑦ 선언을 받지 않아 갈렸다(`SHARE_HOUSE_FACT_KEYS` — 지분 170,801,154 · 94,781,416)
    ["§155⑦ 이농주택", [RURAL], 118_607_175, 118_607_176],
    ["§155⑥1호 국가유산주택(10호 배제)", [HERITAGE], 68_867_097, 68_867_098],
    ["§155⑧ 수도권 밖 부득이 주택(4호 배제)", [UNAVOIDABLE], 68_867_097, 68_867_098],
  ])("D2-R1 %s — 단건 = 함께 양도 = 토지 주 자산 묶음 = 지분", async (_l, houses, tax, shareTax) => {
    const form = mkForm({ assets: [C2H("2026-01-10")], houses });
    expect((await run(form)).tax).toBe(tax);
    expect((await run(withLand(form))).tax).toBe(tax);
    expect((await run(landFirst(form))).tax).toBe(tax);
    expect((await run(split6040(form))).tax).toBe(shareTax);
  });

  /**
   * D2-S1 — §155⑦ 농어촌주택 세대: 15호는 「제155조 … 에 따라」 의제라 ⑦도 받는다. 종전 겸용 단건은 중과 ① 요소에 ⑦을 넘기지 않아(`ruralHouse: undefined`)
   * 당초 주택분 12억 초과분에도 중과를 걸었고 결정 14 고지가 없었다(20억 단건 268,630,995 ↔ 함께 양도 257,034,547 · 용도변경 없는 20억 92,685,172 ↔ 87,694,918).
   */
  it.each<[string, boolean, number, number, number]>([
    ["1100000000", true, 118_607_175, 118_607_176, 1],
    ["2000000000", true, 257_034_547, 257_034_548, 1],
    ["2000000000", false, 87_694_918, 87_694_918, 0],
  ])("D2-S1 §155⑦ 이농주택 %s · 용도변경 %s — 당초 주택분은 15호 배제(단건 = 함께 양도 = 지분)", async (price, change, tax, shareTax, notices) => {
    const asset = change ? C2H("2026-01-10", { actualSalePrice: price }) : MIX({ useEstimatedAcquisition: true, fixedAcquisitionPrice: "", actualSalePrice: price });
    const form = mkForm({ assets: [asset], houses: [RURAL] });
    const single = await run(form);
    expect(single.tax).toBe(tax);
    expect(single.result.multiHouseSurcharge.exclusionReasons.map((r: J) => r.type)).toEqual(["rural_house"]);
    expect(single.result.total.partRateClauses.find((p: J) => p.kind === "housing").rateClause).toBe("104-1-1");
    expect(count(single.warnings, NOTICE)).toBe(notices);
    if (notices > 0) expect(single.warnings.find((w) => w.includes(NOTICE))).toContain("§155⑦");
    // 바꾼 부분 고지의 장특 구절도 배제로 적는다(종전 「취득일부터 표1을 적용했습니다」 — 장특 0과 어긋남)
    expect(count(single.warnings, LTHD_EXCLUDED)).toBe(change ? 1 : 0);
    expect(count(single.warnings, LTHD_TABLE1)).toBe(0);
    const bundled = await run(withLand(form));
    expect(bundled.tax).toBe(tax);
    expect(count(bundled.warnings, NOTICE)).toBe(notices);
    expect(count(bundled.warnings, LTHD_EXCLUDED)).toBe(change ? 1 : 0);
    expect(count(bundled.warnings, LTHD_TABLE1)).toBe(0);
    expect((await run(landFirst(form))).tax).toBe(tax);
    expect((await run(split6040(form))).tax).toBe(shareTax);
  });

  /**
   * D2-T1 — D3(§155⑦ 이농주택 + 2025-02-01 신규주택 3주택의 §155①): 겸용 단건 비과세 축이 ⑦ 선언을 받지 않아 주택분을 전액 과세하면서
   * 중과 축(D2-S1)은 §155① 의제로 중과를 뺐다 — 한 결과 안에서 근거가 어긋났고 함께 양도(일반 엔진 카드)와도 갈렸다.
   * 종전 단건 → 함께 양도: 11억 131,864,617 → 29,896,613 · 15억 192,548,291 → 48,220,314 · 용도변경 11억 135,641,806 → 9,468,301 ·
   * 용도변경 20억 278,146,599 → 47,071,006. 지금은 비과세 축도 D3로 서서 바꾼 부분을 떼고(1405) 그 부분에 결정 14 중과(3주택 +30%p)를 건다.
   */
  const D3 = [RURAL, other("n2", { acquisitionDate: "2025-02-01" })];
  it.each<[string, boolean, number, number, number]>([
    ["1100000000", false, 0, 0, 0],
    ["1500000000", false, 48_220_314, 48_220_314, 0],
    ["1100000000", true, 140_758_705, 140_758_706, 1],
    ["2000000000", true, 297_874_602, 297_874_602, 1],
  ])("D2-T1 D3 §155⑦ + §155① 3주택 %s · 용도변경 %s — 비과세 · 중과 축이 같은 의제(단건 = 함께 양도 = 지분)", async (price, change, tax, shareTax, notices) => {
    const asset = change ? C2H("2026-01-10", { actualSalePrice: price }) : MIX({ useEstimatedAcquisition: true, fixedAcquisitionPrice: "", actualSalePrice: price });
    const form = mkForm({ assets: [asset], houses: D3 });
    const single = await run(form);
    expect(single.tax).toBe(tax);
    expect(single.result.housingPart.exemptBasis).toBe("일시적 2주택 (§155①) · 농어촌주택 제외 (§155⑦2호 이농)");
    expect(count(single.warnings, "「소득세법 시행령 §155⑦ 농어촌주택을 뺀 §155①」에 따라 1세대1주택으로 보아")).toBe(1);
    expect(single.result.multiHouseSurcharge.exclusionReasons.map((r: J) => r.type)).toEqual(["temporary_two_house"]);
    // 전액 비과세(11억 · 용도변경 없음)면 세율 행이 없다
    if (tax > 0) expect(single.result.total.partRateClauses.find((p: J) => p.kind === "housing").rateClause).toBe("104-1-1");
    expect(count(single.warnings, NOTICE)).toBe(notices);
    if (change) {
      expect(single.result.usageChangeSurcharge).toMatchObject({ applied: true, lthdExcluded: true, surchargeAddon: 0.3 });
      expect(single.result.total.partRateClauses.find((p: J) => p.kind === "housing_usage_change").rateClause).toBe("104-7-3");
    }
    const bundled = await run(withLand(form));
    expect(bundled.tax).toBe(tax);
    expect(count(bundled.warnings, NOTICE)).toBe(notices);
    expect((await run(landFirst(form))).tax).toBe(tax);
    expect((await run(split6040(form))).tax).toBe(shareTax);
  });

  /**
   * D2-U1 — 같은 D3의 ⑥ 쪽(§155⑥1호 국가유산주택 + 2025-02-01 신규주택 3주택). 일반 엔진은 ⑥·⑦을 한 술어
   * (`specialHouseTemporaryTwoHouseOverlapCountHolds`)로 받는데 겸용 단건은 ⑥ 선언을 싣지 않아 갈렸다.
   * 종전 단건 ↔ 함께 양도: 11억 247,140,629 ↔ 29,896,613 · 15억 357,342,608 ↔ 48,220,314 ·
   * 용도변경 11억 295,999,722 ↔ 9,468,301 · 용도변경 20억 582,531,528 ↔ 47,071,006.
   */
  const D3H = [HERITAGE, other("n2", { acquisitionDate: "2025-02-01" })];
  it.each<[string, boolean, number, number, number]>([
    ["1100000000", false, 0, 0, 0],
    ["1500000000", false, 48_220_314, 48_220_314, 0],
    ["1100000000", true, 140_758_705, 140_758_706, 1],
    ["2000000000", true, 297_874_602, 297_874_602, 1],
  ])("D2-U1 D3 §155⑥1호 + §155① 3주택 %s · 용도변경 %s — 비과세 · 중과 축이 같은 의제(단건 = 함께 양도 = 지분)", async (price, change, tax, shareTax, notices) => {
    const asset = change ? C2H("2026-01-10", { actualSalePrice: price }) : MIX({ useEstimatedAcquisition: true, fixedAcquisitionPrice: "", actualSalePrice: price });
    const form = mkForm({ assets: [asset], houses: D3H });
    const single = await run(form);
    expect(single.tax).toBe(tax);
    expect(single.result.housingPart.exemptBasis).toBe("일시적 2주택 (§155①) · 문화유산 주택 제외 (§155⑥1호)");
    expect(count(single.warnings, "「소득세법 시행령 §155⑥1호 문화유산 주택을 뺀 §155①」에 따라 1세대1주택으로 보아")).toBe(1);
    expect(single.result.multiHouseSurcharge.exclusionReasons.map((r: J) => r.type)).toEqual(["temporary_two_house"]);
    if (tax > 0) expect(single.result.total.partRateClauses.find((p: J) => p.kind === "housing").rateClause).toBe("104-1-1");
    expect(count(single.warnings, NOTICE)).toBe(notices);
    if (change) {
      expect(single.result.usageChangeSurcharge).toMatchObject({ applied: true, lthdExcluded: true, surchargeAddon: 0.3 });
      expect(single.result.total.partRateClauses.find((p: J) => p.kind === "housing_usage_change").rateClause).toBe("104-7-3");
    }
    const bundled = await run(withLand(form));
    expect(bundled.tax).toBe(tax);
    expect(count(bundled.warnings, NOTICE)).toBe(notices);
    expect((await run(landFirst(form))).tax).toBe(tax);
    expect((await run(split6040(form))).tax).toBe(shareTax);
  });

  /**
   * D2-S2 — D2-R1 정정은 용도변경이 없는 겸용 묶음도 바꾼다: 묶음 서브엔진이 §155② · §155⑥⑦⑧로 주택분 비과세를 보아 §154③ 본문(상가 카드의 주택 취급)이
   * 단건과 같아졌다. 종전(65b881ae0의 `mixed-use-companion-items.ts`) 함께 양도 · 토지 주 자산 29,896,613(§155②), 지분 29,896,614 — 단건은 0.
   */
  it.each<[string, J[]]>([
    ["§155② 상속주택", [inh("2020-05-01")]],
    ["§155⑥1호 국가유산주택", [HERITAGE]],
    ["§155⑦ 이농주택", [RURAL]],
    ["§155⑧ 수도권 밖 부득이 주택", [UNAVOIDABLE]],
  ])("D2-S2 용도변경 없는 11억 겸용 × %s — 단건 = 함께 양도 = 토지 주 자산 = 지분 = 0", async (_l, houses) => {
    const form = mkForm({ assets: [MIX({ useEstimatedAcquisition: true, fixedAcquisitionPrice: "", actualSalePrice: "1100000000" })], houses });
    const single = await run(form);
    expect(single.tax).toBe(0);
    expect(single.result.housingPart.isExempt).toBe(true);
    expect((await run(withLand(form))).tax).toBe(0);
    expect((await run(landFirst(form))).tax).toBe(0);
    expect((await run(split6040(form))).tax).toBe(0);
  });

  /**
   * D2-R5 — 바꾼 부분이 다주택 중과로 장특 배제여도, 고른 조특법 §97의3 특례가 그 부분에 붙지 않았다는 결정 15 고지를 낸다(문구는 «배제»).
   * 종전: 장특 배제 중과면 고지 0건. 당초 주택분 특례 공제(20억 21,770,878)는 그대로다.
   */
  const F973 = {
    ...getReductionDefault("rental_97_3"), registrationDate: "2014-04-01", rentalStartDate: "2014-04-01", isTaxRegistered: true, taxRegistrationDate: "2014-04-01",
    rentIncreaseViolationMode: "none", hasVacancyOverGrace: false, isNationalHousingScale: true, region: "capital", officialPriceAtStart: "350000000",
    isPrivateConstructionRental: true, rentalContinuesToTransfer: true, stdPriceAtAcquisition: "300000000", stdPriceAtTransfer: "600000000",
  };
  const SPECIAL = "조특법 §97의3① 장기보유특별공제 특례는 상가에서 주택으로 바꾼 부분(취득 때 상가였던 면적)에 적용하지 않고 그 부분은 다주택 중과로 장기보유특별공제를 배제했습니다";
  it.each<[string, number, number]>([
    ["2000000000", 252_279_552, 21_770_878],
    ["1100000000", 118_607_175, 0],
  ])("D2-R5 §155① + §97의3 %s — 특례 미적용 고지(배제 문구) · 단건 = 함께 양도", async (price, tax, lthd) => {
    const form = temp2("2026-01-10", undefined, { actualSalePrice: price, reductions: [F973] });
    const single = await run(form);
    expect(single.tax).toBe(tax);
    expect(single.result.housingPart.longTermDeductionAmount).toBe(lthd);
    expect(single.result.housingPart.usageChangePart).toMatchObject({ landDeduction: 0, buildingDeduction: 0, surchargeLthdExcluded: true });
    expect(count(single.warnings, SPECIAL)).toBe(1);
    expect(count(single.warnings, "취득일부터 표1을 적용했습니다(특례는 당초 주택분에만)")).toBe(0);
    const bundled = await run(withLand(form));
    expect(bundled.tax).toBe(tax);
    expect(count(bundled.warnings, SPECIAL)).toBe(1);
  });

  /**
   * D2-R4 — 단건이 바꾼 부분에 중과를 걸지 않았는데 카드 명부 판정만으로는 걸리는 시료: 조특법 §98의2 미분양주택(2009 계약 · 2010 취득).
   * 단건은 감면 주택이라 중과에서 뺀다(`reductionExclusion`). «바꾼 부분» 카드는 결정 15로 §98의2를 싣지 않아 카드가 다시 판정하면 중과가 걸린다 —
   * `usageChangeCardSurcharge`의 `forceNoMultiHouseSurcharge`가 닫는다. 그 분기를 `{}`로 바꾸면 함께 양도 193,037,591 · 87,318,754(실측).
   */
  const R982 = { type: "unsold_98_2", isResident982: true, contractDate982: "2009-06-01", isNonCapitalUnsold982: true, isFirstOrFcfsContract982: true, occupiedAtContract982: "no" };
  it.each<[string, number]>([
    ["2000000000", 142_825_831],
    ["1100000000", 61_781_010],
  ])("D2-R4 §155① + §98의2 %s — 단건이 바꾼 부분 중과 없음 → 카드도 닫는다(단건 = 함께 양도)", async (price, tax) => {
    const form = temp2("2026-01-10", undefined, { actualSalePrice: price, acquisitionDate: "2010-01-01", reductions: [R982] });
    const single = await run(form);
    expect(single.tax).toBe(tax);
    expect(single.result.usageChangeSurcharge?.applied).toBe(false);
    expect(single.result.housingPart.usageChangePart).toMatchObject({ landRate: 0.3, buildingRate: 0.3 });
    expect([count(single.warnings, LTHD_EXCLUDED), count(single.warnings, LTHD_TABLE1)]).toEqual([0, 1]);
    const bundled = await run(withLand(form));
    expect(bundled.tax).toBe(tax);
    expect(bundled.cards.filter((c: J) => c.propertyId.includes("-chg#"))).toHaveLength(2);
  });

  it.each<[string, () => ReturnType<typeof mkForm>, number, number]>([
    // 같은 항 12의2 가목 — 2026.5.9.까지 양도(보유 2년 이상)는 중과 자체가 없다 · 바꾼 부분 표1 22%
    ["한시 유예 — 2026-03-10 양도 · 용도변경 2025-06-10", () => temp2("2025-06-10", "2026-03-10"), 71_229_126, 71_229_127],
    // 9호 — 건물 전체 기준시가 7,600만원(1억원 이하) · 차손이라 세액 0
    ["9호 1억원 이하", () => temp2("2026-01-10", undefined, SMALL, { sellingHouseExclusion: { redevelopmentZoneAnswer: "no" } }), 0, 0],
    ["다른 주택 없음 — 중과 대상 아님", () => mkForm({ assets: [C2H("2026-01-10")], n: 0 }), 68_867_097, 68_867_098],
  ])("%s — 바꾼 부분도 중과 없음(단건 = 함께 양도 = 지분)", async (_l, f, tax, shareTax) => {
    const form = f();
    const single = await run(form);
    expect(single.tax).toBe(tax);
    expect(single.result.usageChangeSurcharge?.applied).toBe(false);
    expect(single.result.total.partRateClauses?.some((p: J) => p.kind === "housing_usage_change") ?? false).toBe(false);
    expect(count(single.warnings, NOTICE)).toBe(0);
    expect((await run(withLand(form))).tax).toBe(tax);
    expect((await run(split6040(form))).tax).toBe(shareTax);
  });
});
