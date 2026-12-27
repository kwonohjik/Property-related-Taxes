/**
 * 중과 판정 고지의 주택 이름에 화면 내부 id(`house_…`)가 나오지 않는다 — 명부 행은 「보유 주택(취득일 취득)」, 권리는 「조합원입주권(취득일 취득)」,
 * 양도 주택은 「양도 주택」, §155⑳ 카드 임대 호는 「임대주택 N호」. 화면의 「보유 주택 N」 번호는 ④가 행을 거르면 어긋날 수 있어 쓰지 않는다.
 * 문장·결론·세액은 그대로다.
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
import { TD, form, gen, rental, run, warnings } from "./_helpers/sr1225-c1-rental-forms";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import { defaultRules, mockRegulatedHistory, suspensionNone, makeHouse, makeInput } from "../tax-engine/_helpers/multi-house-mock";
import { houseLabel } from "@/lib/tax-engine/rental-cancellation-deeming";

const A = "house_1766800000001";
const B = "house_1766800000002";
const C = "house_1766800000003";

describe("houseLabel", () => {
  const h = (id: string) => ({ id, acquisitionDate: new Date("2003-03-01") });
  it("명부 행은 취득일 · 양도 주택 · 카드 임대 호는 그대로", () => {
    expect(houseLabel(h(A), undefined, [h(A)])).toBe("보유 주택(2003-03-01 취득)");
    expect(houseLabel(h("selling"), "selling", [])).toBe("양도 주택");
    expect(houseLabel(h("임대주택 1호"), undefined, [])).toBe("임대주택 1호");
  });
  it("같은 날 취득한 행이 둘 이상이면 명부 순서를 붙인다(양도 주택은 세지 않는다)", () => {
    const rows = [h("selling"), h(A), h(B)];
    expect(rows.slice(1).map((r) => houseLabel(r, "selling", rows))).toEqual([
      "보유 주택(2003-03-01 취득 · 같은 날 1번째)",
      "보유 주택(2003-03-01 취득 · 같은 날 2번째)",
    ]);
  });
});

describe("route — 말소 사유 미선택 고지", () => {
  it("house_ id 대신 취득일로 부른다", async () => {
    const row = rental(A, "A", "2018-03-01", { rentalCancelledDate: "2022-03-01", terminatedRegistrationType: "short_term", rentalStartOfficialPrice: "250000000", isApartment: false });
    const o = await run(form(TD, [row]));
    expect(o.status).toBe(200);
    const all = [...warnings(o), ...(o.r.multiHouseSurchargeEvaluation?.warnings ?? [])].join("\n");
    expect(all).toContain("보유 주택(2003-03-01 취득): 임대사업자 등록이 말소됐는데 말소 사유를 고르지 않아");
    expect(all).not.toContain("house_");
  });
});

describe("엔진 — 12호 고지", () => {
  const DECLINE = "5182011111";
  const DECLINE_2 = "5182022222";
  const second = makeHouse(B, { regionCode: DECLINE, region: "non_capital", populationAreaType: "decline", acquisitionDate: new Date("2026-03-01"), acquisitionOfficialPrice: 300_000_000 });
  const go = (houses: ReturnType<typeof makeHouse>[], over = {}) =>
    determineMultiHouseSurcharge(
      makeInput(houses, { sellingHouseId: houses[0].id, transferDate: new Date("2026-06-01"), ...over }),
      defaultRules, mockRegulatedHistory, suspensionNone, true,
    ).warnings.join("\n");

  it("취득 전 보유 · 같은 날 · 주소 없음 — 행 이름은 취득일, 비교 권리는 종류와 취득일", () => {
    const seller = makeHouse(A, { regionCode: "1168011111" });
    const prior = makeHouse(C, { regionCode: DECLINE_2, region: "non_capital", acquisitionDate: new Date("2024-01-01") });
    const sameDay = makeHouse(C, { regionCode: DECLINE_2, region: "non_capital", acquisitionDate: new Date("2026-03-01"), acquisitionOfficialPrice: 300_000_000 });
    expect(go([seller, second, prior])).toContain("보유 주택(2026-03-01 취득): 취득 전 보유한 동일 시·군·구");
    expect(go([seller, second, sameDay])).toContain("보유 주택(2026-03-01 취득 · 같은 날 1번째): 같은 날 취득한 같은 시·군·구");
    const right = { id: C, type: "redevelopment_right" as const, acquisitionDate: new Date("2024-01-01"), region: "non_capital" as const };
    const noAddr = go([seller, second], { presaleRights: [right] });
    expect(noAddr).toContain("소재지 법정동 코드가 없는 주택: 조합원입주권(2024-01-01 취득)");
    for (const w of [go([seller, second, prior]), go([seller, second, sameDay]), noAddr]) expect(w).not.toContain("house_");
  });

  it("같은 날 취득한 후보 두 채 — 고지가 한 줄로 합쳐지지 않는다", () => {
    const seller = makeHouse(A, { regionCode: "1168011111" });
    const twin = makeHouse(C, { regionCode: DECLINE, region: "non_capital", populationAreaType: "decline", acquisitionDate: new Date("2026-03-01"), acquisitionOfficialPrice: 300_000_000 });
    const w = go([seller, second, twin]);
    expect(w).toContain("보유 주택(2026-03-01 취득 · 같은 날 1번째): 같은 날 취득한");
    expect(w).toContain("보유 주택(2026-03-01 취득 · 같은 날 2번째): 같은 날 취득한");
  });

  it("소형 신축 면적 미입력 · 소재 유형 미확인", () => {
    const seller = makeHouse(A, { regionCode: "1168011111" });
    const small = makeHouse(B, { acquisitionDate: new Date("2024-05-01"), completionDate: new Date("2024-03-01"), region: "non_capital", acquisitionPrice: 200_000_000, isApartment: false });
    const unknownType = makeHouse(C, { regionCode: undefined, region: "non_capital", isPopulationDeclineArea: true, acquisitionDate: new Date("2026-03-01"), acquisitionOfficialPrice: 300_000_000 });
    const w = go([seller, small, unknownType]);
    expect(w).toContain("보유 주택(2024-05-01 취득): 전용면적이 없어");
    expect(w).toContain("보유 주택(2026-03-01 취득): 인구감소지역인지");
    expect(w).not.toContain("house_");
  });
});
