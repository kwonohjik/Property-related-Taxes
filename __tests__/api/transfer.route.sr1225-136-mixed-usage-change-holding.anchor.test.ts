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
import { LAND, MIX, blockedFields, count, mkForm, other, run, type J } from "./_helpers/sr1225-mixed-forms";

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

const DAEGU = { regionCode: "2726010100", addressJibun: "대구광역시 수성구 범어동 1", acquisitionDate: "2015-09-01", actualSalePrice: "950000000" };
const gangnam = (date: string, newHouse: string, o: J = {}, transferDate?: string) =>
  mkForm({ assets: [C2H(date, o)], houses: [other("n1", { acquisitionDate: newHouse })], transferDate });
const HOLDING_NOTICE = "1세대1주택 비과세 보유기간을 상가를 주택으로 바꾼 날부터 셌습니다";
const PRE_CUTOFF_NOTICE = "용도변경일을 보유기간에 반영하지 않았습니다 — 확인 필요";

describe("SR1225-136 커밋 2 — 전부 상가였던 건물은 용도변경일부터 보유 · 거주 · §155① 순서를 본다", () => {
  it.each<[string, () => ReturnType<typeof mkForm>, number]>([
    // 「1세대 아님」 대조값과 같다(주택분 차익 448,030,603 · 공제 107,527,344 · 과세표준 298,546,736)
    ["부산 1주택 · 용도변경 2026-01-10 — 보유 0년 5개월이라 과세", () => busan("2026-01-10"), 93_507_759],
    ["부산 1주택 · 용도변경 2023-01-10 — 2년이 지나 비과세(회귀)", () => busan("2023-01-10"), 0],
    ["대구 수성 1주택 · 용도변경 2026-03-02 · 2026-09-15 양도 9.5억 — 과세", () => mkForm({ assets: [C2H("2026-03-02", DAEGU)], n: 0, form: NOT_REGULATED, transferDate: "2026-09-15" }), 80_054_521],
    ["대구 수성 1주택 · 용도변경 2023-03-02 — 비과세(회귀)", () => mkForm({ assets: [C2H("2023-03-02", DAEGU)], n: 0, form: NOT_REGULATED, transferDate: "2026-09-15" }), 0],
    // 「의제 아님」(신규주택 2012-02-01) 대조값과 같다 — 2주택 +20%p
    ["강남 신규주택 2025-02-01 · 용도변경 2026-01-10 — §155① 불성립 → 중과", () => gangnam("2026-01-10", "2025-02-01"), 217_704_448],
    // 거주 30개월 — 용도변경일(조정대상지역) 기준 거주요건을 채워 §155① 순서만 이 행의 결론을 가른다(D2-V3)
    ["강남 신규주택 2023-06-20 · 용도변경 2023-07-10 · 거주 30개월 — 신규주택이 먼저라 §155① 불성립(보유 2년은 채움)", () => gangnam("2023-07-10", "2023-06-20", { residencePeriodMonthsAsset: "30" }), 217_704_448],
    ["강남 용도변경 2023-07-10 · 신규주택 2024-03-01 — 종전주택 취득 1년 안의 신규 취득이라 §155① 불성립", () => gangnam("2023-07-10", "2024-03-01", { residencePeriodMonthsAsset: "30" }), 217_704_448],
    ["강남 용도변경 2022-01-10 · 거주 30개월 · 신규주택 2024-06-01 — §155①이 계속 선다(회귀)", () => gangnam("2022-01-10", "2024-06-01", { residencePeriodMonthsAsset: "30" }), 0],
    // 영 §167의10①12의2호는 법 §95④의 보유기간(취득일부터)을 본다 — 유예 안 양도는 기본세율(검증자 정정 1)
    ["강남 2026-05-09 양도(유예 안) — 비과세 불성립 + 기본세율", () => gangnam("2026-01-10", "2025-02-01", {}, "2026-05-09"), 93_507_759],
    // 용도변경일(2023-01-10)에 강남은 조정대상지역이다 — 취득(2014) 당시가 아니라 이 날로 거주요건을 본다
    ["강남 1주택 · 용도변경 2023-01-10 · 거주 12개월 — 거주 2년 미달로 과세", () => mkForm({ assets: [C2H("2023-01-10", { residencePeriodMonthsAsset: "12" })], n: 0 }), 93_507_759],
  ])("%s", async (_l, f, tax) => {
    expect((await run(f())).tax).toBe(tax);
  });

  it("고지 — 보유 기산일과 기간, 2024.2.29. 전 양도는 취득일부터 센 사실", async () => {
    const after = await run(busan("2026-01-10"));
    expect(count(after.warnings, `${HOLDING_NOTICE}(2026.1.10.부터 0년 5개월`)).toBe(1);
    expect(count(after.warnings, "상가를 주택으로 바꾼 날부터 보유기간 0년 5개월")).toBe(1);
    // 정본 게이트(2024.2.29. 이후 양도분) 전 — 지금 값(취득일부터)을 두고 확인 필요
    const before = await run(mkForm({ assets: [C2H("2023-01-10", BUSAN)], n: 0, form: NOT_REGULATED, transferDate: "2024-02-28" }));
    expect(before.tax).toBe(0);
    expect(count(before.warnings, PRE_CUTOFF_NOTICE)).toBe(1);
    expect(count(before.warnings, HOLDING_NOTICE)).toBe(0);
  });
});

/** 취득 때 주거 100㎡ · 상가 200㎡ — 상가 100㎡를 주택으로 바꿨다(양도 때 주거 200㎡ · 상가 100㎡) */
const PART = { partialChangeAcqResidentialArea: "100", partialChangeAcqCommercialArea: "200", mixedAcqHousingPrice: "200000000" };
const CARVE_NOTICE = "그 부분과 남은 상가를 과세했습니다(부동산거래관리과-1405)";
const DOMINANT_NOTICE = "비과세에서 떼지 않았습니다 — 부동산거래관리과-1405는 취득 때 주택이 더 작았던 사안이어서";
const HIGH_VALUE_NOTICE = "12억원 초과분 안분은 당초 주택분에만 했습니다";

describe("SR1225-136 커밋 3 — 일부가 이미 주택이던 건물은 바꾼 부분만 용도변경일부터 판정해 떼어 과세한다", () => {
  it("부산 1주택 · 용도변경 2026-01-10 — 바꾼 부분(100/200)과 남은 상가를 과세 68,867,097(손계산과 같다)", async () => {
    const r = await run(busan("2026-01-10", PART));
    // 바꾼 부분: 주택 토지 246,416,832 · 건물 201,613,771의 1/2 = 123,208,416 + 100,806,885, 공제 24%(표1 · 취득일부터 12년) 뒤 170,251,630
    // 상가분 소득 65,951,258 · 합 236,202,888 − 2,500,000 = 233,702,888 × 38% − 19,940,000
    expect(r.tax).toBe(68_867_097);
    expect(r.result.housingPart.usageChangePart).toEqual({
      changedArea: 100, residentialFloorArea: 200, landGain: 123_208_416, buildingGain: 100_806_885,
      // D2-V9 — 바꾼 부분 표1 공제율 · 공제액 echo(장특 보유 기간분에만 더한다)
      landRate: 0.24, buildingRate: 0.24, landDeduction: 29_570_019, buildingDeduction: 24_193_652,
    });
    expect(r.result.housingPart.longTermDeductionAmount).toBe(29_570_019 + 24_193_652);
    expect(r.result.commercialPart.incomeAmount).toBe(65_951_258);
    expect(count(r.warnings, CARVE_NOTICE)).toBe(1);
    expect(count(r.warnings, "건물 전부를 주택으로 봅니다")).toBe(0);
  });

  it.each<[string, () => ReturnType<typeof mkForm>, number]>([
    ["부산 · 용도변경 2023-01-10 — 바꾼 부분도 2년을 채워 종전대로 건물 전부 비과세(회귀)", () => busan("2023-01-10", PART), 0],
    // 추가 결정 6 — 일부가 이미 주택이던 건물은 2024.2.29. 전 양도도 바꾼 부분을 과세한다(1405는 2010.11.23. 회신)
    ["부산 · 2024-02-28 양도 · 용도변경 2023-01-10 — 정본 게이트 전이어도 바꾼 부분 과세", () => mkForm({ assets: [C2H("2023-01-10", { ...BUSAN, ...PART })], n: 0, form: NOT_REGULATED, transferDate: "2024-02-28" }), 75_953_183],
    // 용도변경일(2023-01-10) 강남은 조정대상지역 — 바꾼 부분만 거주 2년 요건을 못 채운다(당초 주택분은 2014 취득 · 거주요건 없음)
    ["강남 1주택 · 용도변경 2023-01-10 · 거주 12개월 — 바꾼 부분만 거주요건 미달로 과세", () => mkForm({ assets: [C2H("2023-01-10", { ...PART, residencePeriodMonthsAsset: "12" })], n: 0 }), 68_867_097],
  ])("%s", async (_l, f, tax) => {
    expect((await run(f())).tax).toBe(tax);
  });

  it.each<[string, string, number, boolean]>([
    // 양도 때 주택분 1,180,327,868(건물 전체 18억) — 건물 전부를 주택으로 보지 않으므로 주택분으로 판정해 당초 주택분은 비과세
    ["18억 — 주택분 12억원 이하", "1800000000", 130_335_178, true],
    // 양도 때 주택분 1,311,475,409 — 당초 주택분(그 절반)만 보면 12억원 이하지만 주택 전체로 판정해 고가주택, 안분은 당초 주택분에만
    ["20억 — 주택분 12억원 초과", "2000000000", 158_893_998, false],
  ])("%s — 12억원 판정은 양도 때 주택으로 쓰는 부분 전체, 안분은 당초 주택분에만(추가 결정 5)", async (_l, price, _t, exempt) => {
    const r = await run(busan("2026-01-10", { ...PART, actualSalePrice: price }));
    expect(r.result.housingPart.isExempt).toBe(exempt);
    expect(count(r.warnings, HIGH_VALUE_NOTICE)).toBe(exempt ? 0 : 1);
    expect(r.tax).toBe(_t);
  });

  it("취득 때도 주택이 더 컸던 건물(주거 200 · 상가 100 → 양도 때 250 · 50) — 바꾼 부분을 떼지 않고 확인 필요(추가 결정 4)", async () => {
    const r = await run(
      busan("2026-01-10", {
        residentialFloorArea: "250", nonResidentialFloorArea: "50", partialChangeAcqResidentialArea: "200", partialChangeAcqCommercialArea: "100", mixedAcqHousingPrice: "350000000",
      }),
    );
    expect(r.tax).toBe(0);
    expect(r.result.housingPart.usageChangePart).toBeUndefined();
    expect(count(r.warnings, DOMINANT_NOTICE)).toBe(1);
  });
});

describe("SR1225-136 — 장기보유특별공제는 취득일부터(Q-54 (4)) · 법 §95⑤ 혼합 공제율 미적용 고지", () => {
  const LTHD_NOTICE = "제95조 제5항의 혼합 공제율";
  it.each<[string, J]>([
    ["전부 상가였던 건물", {}],
    ["일부가 이미 주택이던 건물(바꾼 부분도 2년을 채움)", PART],
  ])("%s · 20억 · 거주 36개월 — 표2를 취득일부터 적용하고 확인 필요를 단다", async (_l, o) => {
    const r = await run(busan("2022-01-10", { ...o, actualSalePrice: "2000000000", residencePeriodMonthsAsset: "36" }));
    expect(r.result.housingPart.isExempt).toBe(false);
    expect(r.result.housingPart.longTermDeductionTable).toBe(2);
    expect(count(r.warnings, LTHD_NOTICE)).toBe(1);
  });
});

/** 함께 양도(겸용 + 차익 0원 토지)와 지분 60/40으로 나눈 같은 물건 — 파트 카드 경로 */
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

describe("SR1225-136 커밋 4 — 함께 양도 · 지분 카드가 단건과 같은 결론을 낸다", () => {
  it.each<[string, () => ReturnType<typeof mkForm>, number, number]>([
    // [시료, 폼, 단건 = 함께 양도, 지분 60/40(카드 금액 절사로 단건과 1~2원 다를 수 있다 — 종전 「1세대 아님」 대조도 같은 크기)]
    ["부산 전부 상가 · 용도변경 2026-01-10", () => busan("2026-01-10"), 93_507_759, 93_507_760],
    ["부산 전부 상가 · 용도변경 2023-01-10(회귀)", () => busan("2023-01-10"), 0, 0],
    ["강남 신규주택 2025-02-01 — §155① 불성립 → 중과", () => gangnam("2026-01-10", "2025-02-01"), 217_704_448, 217_704_448],
    ["강남 신규주택 2023-06-20 · 용도변경 2023-07-10 · 거주 30개월", () => gangnam("2023-07-10", "2023-06-20", { residencePeriodMonthsAsset: "30" }), 217_704_448, 217_704_448],
    ["강남 용도변경 2022-01-10 · 신규주택 2024-06-01(회귀)", () => gangnam("2022-01-10", "2024-06-01", { residencePeriodMonthsAsset: "30" }), 0, 0],
    ["강남 1주택 · 용도변경일 조정 · 거주 12개월", () => mkForm({ assets: [C2H("2023-01-10", { residencePeriodMonthsAsset: "12" })], n: 0 }), 93_507_759, 93_507_760],
    ["대구 수성 · 용도변경 2026-03-02", () => mkForm({ assets: [C2H("2026-03-02", DAEGU)], n: 0, form: NOT_REGULATED, transferDate: "2026-09-15" }), 80_054_521, 80_054_522],
    ["부산 일부 주택 · 용도변경 2026-01-10 — 바꾼 부분 카드", () => busan("2026-01-10", PART), 68_867_097, 68_867_098],
    ["부산 일부 주택 · 2024-02-28 양도", () => mkForm({ assets: [C2H("2023-01-10", { ...BUSAN, ...PART })], n: 0, form: NOT_REGULATED, transferDate: "2024-02-28" }), 75_953_183, 75_953_185],
    ["강남 일부 주택 · 용도변경일 조정 · 거주 12개월", () => mkForm({ assets: [C2H("2023-01-10", { ...PART, residencePeriodMonthsAsset: "12" })], n: 0 }), 68_867_097, 68_867_098],
    ["부산 일부 주택 18억 — 당초 주택분 12억원 이하", () => busan("2026-01-10", { ...PART, actualSalePrice: "1800000000" }), 130_335_178, 130_335_180],
    // SR1225-136(사용자 결정 14) — 당초 주택분이 §155① 일시적 2주택으로 비과세(유예 끝난 뒤 양도)여도 바꾼 부분은 §154① 요건 미충족이라 영 §167의10①15호에서
    //   빼지 않는다 → 단건 · 카드 모두 바꾼 부분 +20%p · 장특 0(종전 D2-V1은 카드를 단건의 «중과 없음»에 맞춰 68,867,097이었다)
    ["강남 일부 주택 · 신규주택 2025-02-01 · 용도변경 2026-01-10 — 바꾼 부분 중과", () => gangnam("2026-01-10", "2025-02-01", PART), 118_607_175, 118_607_176],
    ["강남 일부 주택 · 신규주택 2025-02-01 · 용도변경 2023-01-10 · 거주 0개월 — 같은 결론", () => gangnam("2023-01-10", "2025-02-01", PART), 118_607_175, 118_607_176],
  ])("%s", async (_l, f, tax, shareTax) => {
    const form = f();
    expect((await run(form)).tax).toBe(tax);
    expect((await run(withLand(form))).tax).toBe(tax);
    expect((await run(split6040(form))).tax).toBe(shareTax);
  });

  // 표지(`mixedPartUsageConversion`)를 빼면 카드가 §95⑤(상가 7년 표1 14% + 주택 4년 표2 16% + 거주 12% = 42%)로 계산해 52,935,453이 된다(실측)
  it("2025.1.1. 이후 양도 · 30억 · 거주 36개월 — 카드도 §95⑤ 혼합 공제율을 걸지 않고 취득일부터 표2 52%(단건과 같다)", async () => {
    const form = busan("2022-01-10", { actualSalePrice: "3000000000", residencePeriodMonthsAsset: "36" });
    const single = await run(form);
    expect(single.result.housingPart.longTermDeductionRate).toBe(0.52);
    expect(single.tax).toBe(34_795_690);
    expect((await run(withLand(form))).tax).toBe(34_795_690);
  });

  it("함께 양도 결과에도 보유 기산 · 바꾼 부분 고지가 한 번씩 실린다", async () => {
    expect(count((await run(withLand(busan("2026-01-10")))).warnings, HOLDING_NOTICE)).toBe(1);
    expect(count((await run(withLand(busan("2026-01-10", PART)))).warnings, CARVE_NOTICE)).toBe(1);
  });
});
