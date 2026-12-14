/**
 * 겸용주택 × 다주택 중과 — 양도 주택의 «기준시가» 범위 (양도소득세 집행기준 104-167의10-6 · 소령 §154③).
 *
 * 영 §167의10①9호(2주택 — 양도 당시 기준시가 1억 이하)·§167의3①1호(지방 3억 이하)의 «주택 기준시가»를
 * 겸용주택에서 어디까지 보는가:
 *   · 주택 연면적 > 주택 외 연면적(§154③ 본문 — 건물 전부를 주택으로 본다) → **건물 전체(주택분 + 상가분) 기준시가**
 *     (집행기준 사례: 주택 89 + 상가 45 = 134백만원 → 소형주택 아님).
 *   · 그 밖(§154③ 단서 — 주택 외 부분은 주택이 아니다) → **주택분 기준시가**.
 *
 * 종전에는 겸용 양도 행이 기준시가 0(= 미입력)을 싣고 «기준시가 미입력» 경고와 함께 중과를 그대로 적용했다.
 * 전체가 1억 이하인 겸용주택도 9호 배제를 못 받았다(과다과세 — 판정 값이 없었다).
 *
 * 양도시 기준시가 4부분: 주택분 = 개별주택가격(토지 포함), 상가분 = 개별공시지가 × 상가부수토지 면적 + 상가건물 기준시가.
 * 면적은 override로 고정해 상가부수토지 150㎡ × 100,000원 = 15,000,000원이 정확히 나오게 한다.
 */
import { describe, it, expect } from "vitest";
import { calcMixedUseTransferTaxIdN as calc } from "../_helpers/mixed-use-identity-std";
import { makeMockRatesWithHouseEngine, makeHouseInfo } from "../_helpers/mock-rates";
import { mixedUseCase14 } from "../_helpers/mixed-use-fixture";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

const D = (s: string) => new Date(s);
/** 2주택 중과 한시배제(~2026-05-09) 종료 뒤 */
const TRANSFER = D("2026-06-01");
const PRICE = 3_000_000_000;

/**
 * 양도 행 officialPrice는 운영 경로와 같이 0(겸용 화면에 «양도 당시 기준시가» 칸이 없다).
 * 정비구역 답(9호 단서): `"no"`(아님) · `"yes"`(소재) · `"unanswered"` — 화면 질문은 1억 이하 구간에서만 열린다(`mixed-use-selling-redev-zone-question.anchor.test.ts`). 범위 밖·옛 이력은 미답이다.
 * 9호 판정 자체를 고정하는 K-1~K-6은 «아니오»를 명시한다(미답은 K-8·K-9가 따로 고정).
 */
type Zone = "no" | "yes" | "unanswered";
function twoHouses(zone: Zone = "no", sellingOver: Record<string, unknown> = {}) {
  const zoneFact = zone === "unanswered" ? {} : { isRedevelopmentZone: zone === "yes" };
  return {
    houses: [makeHouseInfo("selling", { officialPrice: 0, ...zoneFact, ...sellingOver } as never), makeHouseInfo("h2", { acquisitionDate: D("2015-03-01") })],
    sellingHouseId: "selling",
    presaleRights: [],
    isOneHousehold: true,
    isRegulatedArea: true,
  } as NonNullable<MixedUseAssetInput["multiHouse"]>;
}

function mixed(over: { res: number; non: number; housing: number; commercialBuilding: number; zone?: Zone; sellingOver?: Record<string, unknown> }) {
  return {
    ...mixedUseCase14(),
    isOneHouseExempt: false,
    residentialFloorArea: over.res,
    nonResidentialFloorArea: over.non,
    buildingFootprintArea: 100,
    totalLandArea: 380,
    residentialLandAreaOverride: 230,
    commercialLandAreaOverride: 150,
    transferStandardPrice: {
      housingPrice: over.housing,
      housingBuildingPrice: over.housing / 3,
      commercialBuildingPrice: over.commercialBuilding,
      landPricePerSqm: 100_000, // 상가분 토지 = 150㎡ × 100,000 = 15,000,000
    },
    multiHouse: twoHouses(over.zone, over.sellingOver),
  } as MixedUseAssetInput;
}

const run = (a: MixedUseAssetInput) => calc(PRICE, TRANSFER, a, makeMockRatesWithHouseEngine());
const reasons = (r: ReturnType<typeof run>) => r.multiHouseSurcharge?.exclusionReasons?.map((x) => x.type) ?? [];
const undecidableWarn = (r: ReturnType<typeof run>) =>
  (r.multiHouseSurcharge?.warnings ?? []).some((w) => w.includes("기준시가가 입력되지 않아"));

describe("겸용주택 — 9호(1억 이하) 기준시가 범위 (집행기준 104-167의10-6)", () => {
  it("K-1 사례형: 주택 201 > 상가 146 · 주택 89 + 상가 45 = 134백만 → 소형주택 아님 → 중과 유지 · 미입력 경고 없음", () => {
    // 상가 = 토지 15,000,000 + 건물 30,000,000 = 45,000,000
    const r = run(mixed({ res: 201, non: 146, housing: 89_000_000, commercialBuilding: 30_000_000 }));
    expect(r.multiHouseSurcharge?.surchargeApplicable).toBe(true);
    expect(reasons(r)).not.toContain("low_price_two_house");
    // 값이 있어 판정했다 — 「입력되지 않아 판정하지 못했습니다」 경고가 사라진다(종전엔 0 = 미입력 경고).
    expect(undecidableWarn(r)).toBe(false);
    // 집행기준 사례 그대로 — 주택분(89백만)만 보면 1억 이하이나 건물 전체 134백만이라 배제하지 않았다는 고지.
    const notice = (r.multiHouseSurcharge?.warnings ?? []).find((w) => w.includes("건물 전체(주택분 + 상가분) 기준시가"));
    expect(notice).toContain("89,000,000원");
    expect(notice).toContain("134,000,000원");
    expect(notice).toContain("집행기준 104-167의10-6");
    // 겸용 결과 화면은 판정 echo의 warnings를 그리지 않는다 — 화면이 그리는 `breakdown.warnings`에도 실려야 한다.
    expect(r.warnings.some((w) => w.includes("소형주택 중과배제를 적용하지 않았습니다"))).toBe(true);
  });

  it("K-2 주택 > 상가 · 건물 전체가 1억 이하(55 + 15 + 20 = 90백만) → 9호 배제 (종전: 값이 없어 중과 = 과다과세)", () => {
    const r = run(mixed({ res: 201, non: 146, housing: 55_000_000, commercialBuilding: 20_000_000 }));
    expect(reasons(r)).toContain("low_price_two_house");
    expect(r.multiHouseSurcharge?.surchargeApplicable).toBe(false);
    expect(r.multiHouseSurcharge?.exclusionReasons?.find((x) => x.type === "low_price_two_house")?.detail).toContain("90,000,000");
    expect(r.multiHouseSurcharge?.exclusionReasons?.find((x) => x.type === "low_price_two_house")?.detail).toContain("건물 전체");
    expect(r.warnings.some((w) => w.startsWith("다주택 중과 배제 —") && w.includes("건물 전체"))).toBe(true);
    // 배제됐으면 «전체가 초과해 배제하지 않았다»는 고지는 없다.
    expect((r.multiHouseSurcharge?.warnings ?? []).some((w) => w.includes("소형주택 중과배제를 적용하지 않았습니다"))).toBe(false);
  });

  it("K-3 경계: 건물 전체가 정확히 1억 → 배제 (「1억원 이하」) · 1원 초과 → 중과", () => {
    // 주택 65,000,000 + 상가 토지 15,000,000 + 건물 20,000,000 = 100,000,000
    const at = run(mixed({ res: 201, non: 146, housing: 65_000_000, commercialBuilding: 20_000_000 }));
    expect(reasons(at)).toContain("low_price_two_house");
    const over = run(mixed({ res: 201, non: 146, housing: 65_000_001, commercialBuilding: 20_000_000 }));
    expect(reasons(over)).not.toContain("low_price_two_house");
    expect(over.multiHouseSurcharge?.surchargeApplicable).toBe(true);
  });

  it("K-4 주택 ≤ 상가(§154③ 단서): 상가는 주택이 아니다 → 주택분만 본다 — 주택분 89백만(전체 134백만이어도) 9호 배제", () => {
    const r = run(mixed({ res: 146, non: 201, housing: 89_000_000, commercialBuilding: 30_000_000 }));
    expect(reasons(r)).toContain("low_price_two_house");
    expect(r.multiHouseSurcharge?.surchargeApplicable).toBe(false);
    expect(r.multiHouseSurcharge?.exclusionReasons?.find((x) => x.type === "low_price_two_house")?.detail).toContain("주택분 기준시가");
    expect(r.warnings.some((w) => w.startsWith("다주택 중과 배제 —") && w.includes("주택분 기준시가"))).toBe(true);
  });

  it("K-5 연면적이 같으면(주택 = 상가) §154③ 단서 — 주택분만", () => {
    const r = run(mixed({ res: 146, non: 146, housing: 89_000_000, commercialBuilding: 30_000_000 }));
    expect(reasons(r)).toContain("low_price_two_house");
  });

  it("K-6 K-1과 K-4는 면적 대소만 다르다 — 같은 가격표가 반대 결론(면적 분기가 결론을 가른다)", () => {
    const body = run(mixed({ res: 201, non: 146, housing: 89_000_000, commercialBuilding: 30_000_000 }));
    const proviso = run(mixed({ res: 146, non: 201, housing: 89_000_000, commercialBuilding: 30_000_000 }));
    expect(body.multiHouseSurcharge?.surchargeApplicable).toBe(true);
    expect(proviso.multiHouseSurcharge?.surchargeApplicable).toBe(false);
  });

  it("K-8 운영 경로(정비구역 미답): 건물 전체가 1억 이하여도 9호 배제를 적용하지 않고 «확인 필요»를 화면 경고에 싣는다 (모름 = 혜택 불성립)", () => {
    const r = run(mixed({ res: 201, non: 146, housing: 55_000_000, commercialBuilding: 20_000_000, zone: "unanswered" }));
    expect(reasons(r)).not.toContain("low_price_two_house");
    expect(r.multiHouseSurcharge?.surchargeApplicable).toBe(true);
    // 겸용 결과 화면은 echo(`multiHouseSurcharge.warnings`)가 아니라 `r.warnings`를 그린다.
    expect(r.warnings.some((w) => w.includes("정비구역·사업시행구역에 소재하는지 확인되지 않아") && w.includes("확인 필요"))).toBe(true);
  });

  it("K-9 정비구역 «예»(단서) → 1억 이하여도 배제하지 않는다 · 확인 필요 고지는 없다(답이 있다)", () => {
    const r = run(mixed({ res: 201, non: 146, housing: 55_000_000, commercialBuilding: 20_000_000, zone: "yes" }));
    expect(reasons(r)).not.toContain("low_price_two_house");
    expect(r.multiHouseSurcharge?.surchargeApplicable).toBe(true);
    expect(r.warnings.some((w) => w.includes("소재하는지 확인되지 않아"))).toBe(false);
  });

  it("K-10 정밀(명부) 경로의 판정 고지가 화면 경고(`r.warnings`)에 합류한다 — 위기취득 경위 고지(집행기준 104-0-10)가 echo에만 있던 소실 회귀 · 중복 없음", () => {
    // 2009.3.16.~2012.12.31. 취득 + 같은 세대원(증여자) 증여 → 위기취득 특례 세율 배제(= 중과). 겸용 화면은 echo를 그리지 않아 종전엔 이 고지가 사라졌다.
    const r = run(mixed({
      res: 201, non: 146, housing: 89_000_000, commercialBuilding: 30_000_000,
      sellingOver: { acquisitionDate: D("2010-06-01"), giftDonorHouseholdAtGift: "same" },
    }));
    const inEcho = (r.multiHouseSurcharge?.warnings ?? []).filter((w) => w.includes("집행기준 104-0-10"));
    expect(inEcho).toHaveLength(1);
    const shown = r.warnings.filter((w) => w.includes("집행기준 104-0-10"));
    expect(shown).toEqual(inEcho); // 한 번만, 같은 문장
  });

  it("K-11 주소(법정동코드) 없이 직접 선택한 조정대상지역으로 판정한 고지가 화면 경고에 개발자 식별자 없이 실린다 (regionCode·isRegulatedArea 금지)", () => {
    // `twoHouses`의 양도 행은 regionCode가 없다 — 엔진이 `isRegulatedArea` 플래그로 판정했다는 고지를 낸다. 합류로 겸용 화면에 보이게 된 문구라 사용자 말이어야 한다.
    const r = run(mixed({ res: 201, non: 146, housing: 89_000_000, commercialBuilding: 30_000_000 }));
    const shown = r.warnings.filter((w) => w.includes("주소(법정동코드)가 입력되지 않아"));
    expect(shown).toHaveLength(1); // 구별력: 엔진은 실제로 이 고지를 냈다
    expect(shown[0]).toContain("조정대상지역 여부");
    expect(r.warnings.filter((w) => /regionCode|isRegulatedArea/.test(w))).toEqual([]);
  });

  it("K-7 회귀: 판정(multiHouse) 미주입이면 중과 판정 자체가 없다", () => {
    const a = { ...mixed({ res: 201, non: 146, housing: 55_000_000, commercialBuilding: 20_000_000 }), multiHouse: undefined };
    expect(run(a as MixedUseAssetInput).multiHouseSurcharge).toBeUndefined();
  });
});
