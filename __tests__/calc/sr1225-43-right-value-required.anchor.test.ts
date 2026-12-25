/**
 * SR1225-43 · SR1225-102 — 가액기준 지역 조합원입주권·분양권의 가액(소득세법 시행령 §167의4②1호 · §167의11②1호 「양도 당시 3억원을 초과하지 않는」)이
 * 비어 있거나 0원이면 「모름」이다. 주택 행처럼 ⑧ · ⑫가 막고(사용자 결정 Q-23 (나)), 엔진은 0원을 「3억 이하」로 읽지 않는다.
 *
 * 필수 범위(⑤ · ⑧ · ⑫ 같은 술어 `presaleRightValueRequired`): 주택 양도 · 양도일 2018-04-01 이후 · 가액기준 지역 권리 ·
 * 다른 사유로 이미 빠지지 않는 권리(2021.1.1. 전 분양권 · 공동상속 소수지분 제외) · 양도일 현재 보유(④가 싣는 행).
 * ⑧은 계산기와 다주택 중과 판정 메뉴에만 둔다 — 1주택 판정 메뉴는 묻지 않는다(주택 행도 그 메뉴에서는 기준시가를 요구하지 않는다).
 *
 * 시료: 강남 주택(2014-11-01 취득 · 3억 → 20억) · 2026-09-18 양도. 금액은 지방소득세를 포함한 총액이다.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { validateAllSteps } from "@/lib/calc/one-house-exemption-validate";
import { presaleRightCountReason } from "@/lib/tax-engine/multi-house-surcharge-count";
import { rentalUnitLowPriceFacts } from "@/lib/tax-engine/rental-card-surcharge-rows";
import { GUMI, calcErrors, menuErrors, mkCalc, mkMenu, right, runCalc, runMenu, type A2Args, type J } from "./_helpers/sr1225-a2-forms";
import { runMulti } from "./_helpers/single-multi-route-parity";

const T = { td: "2026-09-18", price: "2000000000", asset: { acquisitionDate: "2014-11-01", fixedAcquisitionPrice: "300000000" } };
const VAL = { region: "non_capital", regionCriteria: "VALUE", regionCode: GUMI };
const D = (s: string) => new Date(`${s}T00:00:00Z`);

const blocked = (o: A2Args) => ({
  calc: calcErrors(mkCalc({ ...T, ...o })).filter((x) => x.startsWith("presaleRights")),
  menu: menuErrors(mkMenu({ ...T, ...o })).filter((x) => x.startsWith("presaleRights")),
});

describe("SR1225-43 가액기준 지역 권리의 가액 — 필수", () => {
  it.each([
    ["RV-1 구미 입주권 · 가액 빈칸", { rights: [right("a", { ...VAL, rightValue: "" })] }],
    ["RV-2 「그 외 지방」 · 주소와 가액 빈칸", { rights: [right("a", { ...VAL, regionCode: "", rightValue: "" })] }],
    ["가액 0원(화면) — 0도 미입력", { rights: [right("a", { ...VAL, rightValue: "0" })] }],
  ] as const)("%s — 계산기 ⑧ · 중과 판정 메뉴 ⑧ · ⑫ 차단", async (_n, o) => {
    expect(blocked(o as A2Args)).toEqual({ calc: ["presaleRights.0.rightValue"], menu: ["presaleRights.0.rightValue"] });
    const c = await runCalc(mkCalc({ ...T, ...(o as A2Args) }));
    expect(c.status).toBe(400);
    expect(JSON.stringify(c.error)).toContain("presaleRights.0.rightValue");
    const m = await runMenu(mkMenu({ ...T, ...(o as A2Args) }));
    expect(m.status).toBe(400);
  });

  it("1주택 판정 메뉴는 권리 가액을 묻지 않는다", () => {
    const errs = validateAllSteps(mkMenu({ ...T, rights: [right("a", { ...VAL, rightValue: "" })] }) as J) as J[];
    expect(errs.filter((e) => e.severity === "error" && String(e.field).startsWith("presaleRights"))).toEqual([]);
  });

  it.each([
    ["지역기준(서초) 권리", { rights: [right("a", { rightValue: "" })] }],
    ["2021.1.1. 전 분양권 — 이미 주택 수에서 빠진다", { rights: [right("a", { ...VAL, type: "presale_right", memberOrigin: undefined, acquisitionDate: "2020-06-01", rightValue: "" })] }],
    [
      "공동상속 소수지분 — 이미 주택 수에서 빠진다",
      { rights: [right("a", { ...VAL, rightValue: "", isInherited: true, inheritedDate: "2017-01-10", acquisitionDate: "2017-01-10", decedentHouseholdSeparate: true, isCoInherited: true, coInheritedShareAnswer: "minor" })] },
    ],
    ["양도일 뒤 취득 — ④가 싣지 않는 행", { rights: [right("a", { ...VAL, acquisitionDate: "2026-10-01", rightValue: "" })] }],
    ["2018-04-01 전 양도 — 중과가 없다", { td: "2018-03-30", rights: [right("a", { ...VAL, acquisitionDate: "2017-06-01", rightValue: "" })] }],
  ] as const)("묻지 않는다 — %s", (_n, o) => {
    expect(blocked(o as A2Args)).toEqual({ calc: [], menu: [] });
  });

  it.each([
    ["RV-3 가액 3억", "300000000", 1, 582_598_500],
    ["RV-4 가액 3억 1원", "300000001", 2, 1_141_178_500],
  ] as const)("%s", async (_n, value, count, total) => {
    const o = { rights: [right("a", { ...VAL, rightValue: value })] };
    expect(blocked(o)).toEqual({ calc: [], menu: [] });
    const c = await runCalc(mkCalc({ ...T, ...o }));
    expect(c.status).toBe(200);
    expect(c.detail.effectiveHouseCount).toBe(count);
    expect(c.totalTax).toBe(total);
    expect((await runMenu(mkMenu({ ...T, ...o }))).result.effectiveHouseCount).toBe(count);
  });
});

describe("SR1225-102 권리 가액 0원 — 「3억 이하」로 읽지 않는다", () => {
  it("RV-5 가액 0을 직접 전송 — ⑫ 400(계산기 · 중과 판정 메뉴)", async () => {
    const o = { rights: [right("a", { ...VAL, rightValue: "300000001" })] };
    const zero = (b: J) => { b.presaleRights[0].rightValue = 0; };
    const c = await runCalc(mkCalc({ ...T, ...o }), zero);
    expect(c.status).toBe(400);
    expect(JSON.stringify(c.error)).toContain("presaleRights.0.rightValue");
    const m = await runMenu(mkMenu({ ...T, ...o }), (b) => { b.property.presaleRights[0].rightValue = 0; });
    expect(m.status).toBe(400);
  });

  it("엔진 — 가액 0원은 미입력과 같이 산입(지방 저가 불산입이 아니다)", () => {
    const base: J = { id: "a", type: "redevelopment_right", acquisitionDate: D("2018-06-01"), region: "non_capital", regionCriteria: "VALUE", regionCode: GUMI };
    const start = D("2021-01-01");
    expect(presaleRightCountReason({ ...base, rightValue: 0 }, start)).toBe("counted");
    expect(presaleRightCountReason({ ...base }, start)).toBe("counted");
    expect(presaleRightCountReason({ ...base, rightValue: 1 }, start)).toBe("low_value_local");
    expect(presaleRightCountReason({ ...base, rightValue: 300_000_000 }, start)).toBe("low_value_local");
    expect(presaleRightCountReason({ ...base, rightValue: 300_000_001 }, start)).toBe("counted");
  });

  it("§155⑳ 카드 임대 호 — 가액기준 지역 · 기준시가 0원은 「모름」(1호 판정 불가)", () => {
    expect(rentalUnitLowPriceFacts({ regionCode: GUMI, officialPriceAtTransfer: 0, region: "non_capital" } as J)).toEqual({ criteria: "REGION", price: 0, known: false });
    expect(rentalUnitLowPriceFacts({ regionCode: GUMI, officialPriceAtTransfer: 200_000_000, region: "non_capital" } as J)).toEqual({ criteria: "VALUE", price: 200_000_000, known: true });
  });
});

/**
 * A2-V3 — 다건(연간 합산) 항목(`propertyItemSchema`)에 건 refine. 이 블록이 없으면 그 호출을 지워도 이 파일이 모두 통과했다(뮤테이션 실측).
 * 두 번째 건(같은 해 3월 양도 · 권리 없음)은 첫 건의 오류 경로가 `properties.0`임을 가르기 위한 짝이다.
 */
describe("SR1225-43 다건(연간 합산) 항목 — 같은 술어로 막는다", () => {
  const other = mkCalc({ td: "2026-03-03", price: "900000000", asset: { addressJibun: "서울특별시 강남구 역삼동 2", acquisitionDate: "2014-11-01", fixedAcquisitionPrice: "300000000" } });
  const withRight = (value: string) => mkCalc({ ...T, rights: [right("a", { ...VAL, rightValue: value })] });

  it("구미 입주권 가액 빈칸 — 건별 ⑧ 차단 · 다건 route 400(properties.0.presaleRights.0.rightValue)", async () => {
    expect(calcErrors(withRight("")).filter((x) => x.startsWith("presaleRights"))).toEqual(["presaleRights.0.rightValue"]);
    const r = await runMulti([withRight(""), other]);
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain("properties.0.presaleRights.0.rightValue");
  });

  it("가액 3억 1원 입력 — 다건 route 200", async () => {
    const r = await runMulti([withRight("300000001"), other]);
    expect(r.status).toBe(200);
  });
});
