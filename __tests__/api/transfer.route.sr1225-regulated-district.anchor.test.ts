/**
 * anchor — 동 안 일부 지구만 조정대상지역이던 동의 양도 주택(폼 → ④ → route).
 *
 * SR1225-111: 「지구 밖」 답을 중과 판정(명부의 양도 행)에 넘기는 줄(`transfer-tax-api-houses.ts`)이 빠지면 비조정 주택이 중과된다.
 * SR1225-07: 고양시 덕양구 다섯 동(신원 · 오금 · 대자 · 용두 · 도내)은 삼송택지개발지구 · 원흥 공공주택지구에 걸쳐 2019.11.8.~2020.6.18.에도
 *   지구 안은 조정대상지역이었다(국토교통부공고 제2019-1540호). 데이터에 없어 지구를 묻지 않고 미지정으로 계산됐다.
 * SR1225-107: 주소에 「전남광주통합특별시 해남군」을 직접 적으면 시·도를 알아보지 못해 조정대상지역으로 보고 중과했다.
 * SR1225-143: 2009.3.16.~2012.12.31. 취득 주택(법률 제9270호 부칙 §14①)은 세율 가산만 빠지고 장기보유특별공제 배제는 남는데, 지구 미선택·화성 열흘 고지가
 *   「중과가 적용됐을 때」만 나와 침묵했다.
 * 공통 시료: 2014-03-15 취득 3억 → 8억 · 서초구 1채를 더 보유한 2주택. 금액은 지방소득세 포함.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { redevAptForm } from "../calc/_helpers/redev-one-house-route";
import { otherHouse, regionForm, runRegion } from "./_helpers/sr1225-region-form";

const DEOGYANG = "경기도 고양시 덕양구";
const SAMSONG = "삼송택지개발지구";
const WONHEUNG = "원흥 공공주택지구";
/** 고치기 전에는 데이터에 없던 다섯 동 */
const NEW_DONGS: [name: string, code: string, district: string][] = [
  ["신원동", "4128110300", SAMSONG],
  ["오금동", "4128111000", SAMSONG],
  ["대자동", "4128111700", SAMSONG],
  ["용두동", "4128111300", `${SAMSONG}·${WONHEUNG}`],
  ["도내동", "4128110500", WONHEUNG],
];
const districtNotices = (notices: string[]) => notices.filter((w) => w.includes("지구 안인지 고르지 않아"));

describe("SR1225-111 지구 한정 동 — 「지구 안·밖」 답이 중과 판정에 닿는다", () => {
  it.each([
    ["미선택", undefined, 245_685_000],
    ["지구 안", true, 245_685_000],
    ["지구 밖", false, 173_360_000],
  ] as const)("수원 영통구 이의동(광교택지) 2019-03-05 양도 — %s", async (_n, inDistrict, total) => {
    const r = await runRegion(
      regionForm({
        asset: { regionCode: "4111710300", addressJibun: "경기도 수원시 영통구 이의동 1", regionInDesignatedDistrict: inDistrict },
        transferDate: "2019-03-05",
      }),
    );
    expect(r.body.houses?.find((h) => h.id === "selling")?.inDesignatedDistrict).toBe(inDistrict);
    expect(r.totalTax).toBe(total);
  });
});

describe("SR1225-07 고양시 덕양구 다섯 동 — 2019.11.8.~2020.6.18. 지구 한정 지정", () => {
  const sale = (name: string, code: string, inDistrict: boolean | undefined) =>
    regionForm({
      asset: { regionCode: code, addressJibun: `${DEOGYANG} ${name} 1`, regionInDesignatedDistrict: inDistrict },
      transferDate: "2020-03-15",
    });

  const contractSale = (name: string, code: string, inDistrict: boolean | undefined, contractDate: string) =>
    regionForm({
      asset: { regionCode: code, addressJibun: `${DEOGYANG} ${name} 1`, regionInDesignatedDistrict: inDistrict },
      transferDate: "2020-09-01",
      exclusion: { saleDepositReceived: true, saleContractDate: contractDate },
    });

  it.each(NEW_DONGS)("SR07-1 %s · 2주택 · 지구 미선택 → 중과 + 지구 고지", async (name, code, district) => {
    const r = await runRegion(sale(name, code, undefined));
    expect(r.totalTax).toBe(245_685_000);
    expect(r.longTermHoldingDeduction).toBe(0);
    expect(districtNotices(r.notices)).toHaveLength(1);
    expect(districtNotices(r.notices)[0]).toContain(`「${district}」만`);
  });

  it.each(NEW_DONGS)("SR07-2 %s · 지구 안 → 중과 · 지구 밖 → 일반세율, 둘 다 고지 없음", async (name, code) => {
    const inside = await runRegion(sale(name, code, true));
    expect(inside.totalTax).toBe(245_685_000);
    expect(districtNotices(inside.notices)).toEqual([]);
    const outside = await runRegion(sale(name, code, false));
    expect(outside.totalTax).toBe(164_560_000);
    expect(districtNotices(outside.notices)).toEqual([]);
  });

  it.each([NEW_DONGS[0], NEW_DONGS[4]])("SR07-3 %s · 1주택 · 2020-01-10 취득 · 거주 0개월 → 거주요건 미충족 과세", async (name, code) => {
    const form = (inDistrict: boolean | undefined) =>
      regionForm({
        asset: { regionCode: code, addressJibun: `${DEOGYANG} ${name} 1`, acquisitionDate: "2020-01-10", regionInDesignatedDistrict: inDistrict },
        houses: [],
        transferDate: "2026-06-10",
      });
    const r = await runRegion(form(undefined));
    expect([r.isExempt, r.totalTax]).toEqual([false, 163_966_000]);
    expect(districtNotices(r.notices)).toHaveLength(1);
    const outside = await runRegion(form(false));
    expect([outside.isExempt, outside.totalTax]).toEqual([true, 0]);
  });

  it("SR07-4 (대조) 화정동은 지정 지구가 없는 동이라 미지정 그대로다", async () => {
    const r = await runRegion(sale("화정동", "4128112300", undefined));
    expect(r.totalTax).toBe(164_560_000);
    expect(districtNotices(r.notices)).toEqual([]);
  });

  /**
   * 2020-06-19부터는 동 전체가 지정이라 지구 고지가 나오지 않는다. 그런데 지구 안이면 연속 지정 구간의 시작이 2017-08-03이라
   * 「공고가 있은 날 이전」 매매계약(소득세법 시행령 §167의10①11호) 판정이 갈린다 — 갈릴 때만 한 줄 알린다.
   */
  it.each([
    ["미선택", undefined, 245_685_000, [], 1],
    ["지구 안", true, 245_685_000, [], 0],
    ["지구 밖", false, 164_560_000, ["pre_designation_contract"], 0],
  ] as const)("SR07-5 신원동 2020-09-01 양도 · 2020-06-10 계약 — %s", async (_n, inDistrict, total, exclusions, noticeCount) => {
    const r = await runRegion(contractSale("신원동", "4128110300", inDistrict, "2020-06-10"));
    expect(r.totalTax).toBe(total);
    expect(r.exclusions).toEqual(exclusions);
    const notices = r.notices.filter((w) => w.includes("지구 안으로 보고"));
    expect(notices).toHaveLength(noticeCount);
    for (const w of notices) {
      expect(w).toContain(`2020.6.18.까지 「${SAMSONG}」만 조정대상지역이었는데`);
      expect(w).toContain("소득세법 시행령 §167의10①11호");
      expect(w).toContain("확인 필요");
    }
  });

  it("SR07-6 지구 답이 11호 결론을 가르지 않으면 알리지 않는다 — 두 공고일 모두 뒤의 계약 · 지구가 없는 동", async () => {
    const late = await runRegion(contractSale("신원동", "4128110300", undefined, "2020-07-01"));
    expect([late.totalTax, late.notices.filter((w) => w.includes("지구 안으로 보고"))]).toEqual([245_685_000, []]);
    const plain = await runRegion(contractSale("화정동", "4128112300", undefined, "2020-06-10"));
    expect([plain.totalTax, plain.notices.filter((w) => w.includes("지구 안으로 보고"))]).toEqual([164_560_000, []]);
  });
});

describe("SR1225-107 직접 적은 「전남광주통합특별시 해남군」 — 옛 이름 「전라남도 해남군」과 같은 세액 · 구를 뺀 광주 주소는 확인 필요로 지정", () => {
  it.each(["전남광주통합특별시 해남군 해남읍 1", "전라남도 해남군 해남읍 1"])("%s · 2주택 5억 → 10억 · 2026-08-10 양도", async (addressJibun) => {
    const r = await runRegion(
      regionForm({
        asset: { addressJibun, acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "500000000", actualSalePrice: "1000000000" },
        transferDate: "2026-08-10",
      }),
    );
    expect(r.totalTax).toBe(137_566_000);
  });

  it.each(["전남광주통합특별시 치평동 1", "전남광주통합특별시 서구 치평동 1"])("%s · 1주택 · 2021-03-01 취득 · 거주 0개월 → 거주요건 미충족 과세", async (addressJibun) => {
    const r = await runRegion(regionForm({ asset: { addressJibun, acquisitionDate: "2021-03-01" }, houses: [], transferDate: "2026-08-10" }));
    expect([r.isExempt, r.totalTax]).toEqual([false, 168_366_000]);
  });
});

describe("SR1225-143 위기 취득 주택 — 장기보유특별공제만 배제될 때의 조정대상지역 고지", () => {
  const regionNotices = (r: { notices: string[] }) => r.notices.filter((n) => /지구 안인지 고르지 않아|화성시 지정/.test(n));
  const samsong = (over: Record<string, unknown> = {}) =>
    runRegion(
      regionForm({
        asset: {
          regionCode: "4128111100", addressJibun: `${DEOGYANG} 삼송동 1`, acquisitionDate: "2010-10-15", fixedAcquisitionPrice: "410000000", actualSalePrice: "920000000",
          standardPriceAtTransfer: "560000000", ...over,
        },
        transferDate: "2019-11-20",
      }),
    );

  it("SR143-1 삼송동 · 지구 미선택 — 세액은 그대로, 장기보유특별공제 문구 1건", async () => {
    const r = await samsong();
    expect([r.totalTax, r.longTermHoldingDeduction]).toEqual([195_525_000, 0]);
    expect(regionNotices(r)).toHaveLength(1);
    expect(regionNotices(r)[0]).toContain("조정대상지역으로 보고 장기보유특별공제를 적용하지 않았습니다(확인 필요)");
    expect(regionNotices(r)[0]).not.toContain("다주택 중과를 적용했습니다");
  });

  it("SR143-2 지구 안·밖을 고르면 고지가 없다", async () => {
    const inside = await samsong({ regionInDesignatedDistrict: true });
    const outside = await samsong({ regionInDesignatedDistrict: false });
    expect([inside.totalTax, regionNotices(inside)]).toEqual([195_525_000, []]);
    expect([outside.totalTax, regionNotices(outside)]).toEqual([154_968_000, []]);
  });

  it("SR143-3 (대조) 위기 취득이 아니면 중과 문구 그대로", async () => {
    const r = await samsong({ acquisitionDate: "2014-10-15" });
    expect(r.totalTax).toBe(251_350_000);
    expect(regionNotices(r)).toHaveLength(1);
    expect(regionNotices(r)[0]).toContain("조정대상지역으로 보고 다주택 중과를 적용했습니다");
  });

  it("SR143-4 화성 진안동 — 지정 시작 열흘 안의 양도만 1건", async () => {
    const jinan = (transferDate: string) =>
      runRegion(regionForm({ asset: { regionCode: "4159510100", addressJibun: "경기도 화성시 병점구 진안동 1", acquisitionDate: "2010-10-15" }, transferDate }));
    const inWindow = regionNotices(await jinan("2020-06-24"));
    expect(inWindow).toHaveLength(1);
    expect(inWindow[0]).toContain("장기보유특별공제를 적용하지 않았습니다");
    expect(inWindow[0]).toContain("조정대상지역이 아니면 장기보유특별공제 배제가 없습니다");
    expect(inWindow[0]).not.toContain("다주택 중과를 적용했습니다");
    expect(regionNotices(await jinan("2020-06-29"))).toEqual([]);
  });

  it.each([
    ["미선택", undefined, 155_760_000, 0, 1],
    ["지구 안", true, 155_760_000, 0, 0],
    ["지구 밖", false, 121_862_400, 77_040_000, 0],
  ] as const)("SR143-5 삼송동 재개발 완공 아파트(원조합원 · 종전주택 2010-10-15 취득) — %s", async (_n, inDistrict, total, lthd, noticeCount) => {
    const r = await runRegion(
      redevAptForm({
        price: "920000000",
        count: "2",
        houses: [otherHouse("h1") as unknown as HouseEntry],
        assetOver: {
          acquisitionDate: "2010-10-15", redevApprovalDate: "2013-06-01", regionCode: "4128111100", addressJibun: `${DEOGYANG} 삼송동 1`,
          regionInDesignatedDistrict: inDistrict, standardPriceAtTransfer: "560000000", residenceInputMode: "direct", residencePeriods: [],
        },
        formOver: { transferDate: "2019-11-20", filingDate: "" },
      }),
    );
    expect([r.totalTax, r.longTermHoldingDeduction]).toEqual([total, lthd]);
    expect(regionNotices(r)).toHaveLength(noticeCount);
    for (const n of regionNotices(r)) expect(n).toContain("장기보유특별공제를 적용하지 않았습니다(확인 필요)");
  });
});
