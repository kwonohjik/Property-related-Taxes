/**
 * anchor — 동 안 일부 지구만 조정대상지역이던 동의 양도 주택(폼 → ④ → route).
 *
 * SR1225-111: 「지구 밖」 답을 중과 판정(명부의 양도 행)에 넘기는 줄(`transfer-tax-api-houses.ts`)이 빠지면 비조정 주택이 중과된다.
 * SR1225-07: 고양시 덕양구 다섯 동(신원 · 오금 · 대자 · 용두 · 도내)은 삼송택지개발지구 · 원흥 공공주택지구에 걸쳐 2019.11.8.~2020.6.18.에도
 *   지구 안은 조정대상지역이었다(국토교통부공고 제2019-1540호). 데이터에 없어 지구를 묻지 않고 미지정으로 계산됐다.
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

import { regionForm, runRegion } from "./_helpers/sr1225-region-form";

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
});
