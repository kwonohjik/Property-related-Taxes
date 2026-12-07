/**
 * anchor — P-04-b 구 §167의11①6·7호 합가 전 보유 구성 · 배우자 차감 가드(MHS2612-MS-09).
 * 다주택 중과 판정 메뉴 route(폼 → ④ → ⑫ → ⑭ → 엔진 · headline·simulation·표 ⑤ 행) + 계산기 단건 route(⑭ 배선).
 * 엔진 직접 관측은 `__tests__/tax-engine/transfer/surcharge-old-clauses-p04.anchor.test.ts` · e14ef 반전은 e14ef anchor 두 파일.
 *
 * 시료 B: 강남 주택 2015-01-01(양도) + 광명 입주권 2015-01-01 · 혼인 2019-06-01 · 양도 2021-06-01 · 양도가 9억 · 취득가 3억.
 * 세액은 `simulation.withSurcharge.totalTax`(중과를 적용했을 때의 세액)와 headline 결론을 함께 본다. fallback 세율.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { POST as MENU } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { toDate } from "@/lib/api/date-coerce";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes";
import { buildCaseForm } from "./one-house-rulings/harness";
import type { RulingCase } from "./one-house-rulings/harness";

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const GWANGMYEONG = "4121010100";
const JEONJU = "4511110100"; // 수도권 밖 — 양도 주택을 1호 불산입(저가)으로 만드는 RW 시료용

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async (_t: unknown, d: unknown) =>
      loadFallbackTransferRates(d instanceof Date ? d : toDate("2021-06-01", "transferDate")) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});

type Kind = "" | "house_only" | "none" | "right_only" | "succeeded_right" | "presale_right" | "initial_right";
type Over = {
  kind?: Kind;
  transferDate?: string;
  marriageDate?: string;
  parental?: { date: string; age: "over_60" };
  houseAcq?: string;
  rightAcq?: string;
  /** MS-15 — 혼인 뒤 새 취득 응답(배우자 차감 시료) */
  marriageNew?: "" | "no";
  /** 계획 §5 시료 B는 「먼저 양도」 미선언 — 기본은 미선언, 09-4·09-10 양성 대조에서만 true */
  firstTransferred?: boolean;
  houses?: Record<string, unknown>[];
  asset?: Record<string, unknown>;
  rights?: Record<string, unknown>[];
};
const RIGHT = (acq: string, id = "rt", extra: Record<string, unknown> = {}) => ({
  id, type: "redevelopment_right", memberOrigin: "successor", acquisitionDate: acq, region: "capital", regionCode: GWANGMYEONG, ...extra,
});
const menuCase = (o: Over): RulingCase =>
  ({
    id: "P04b-menu", docNo: "", docDate: "", basis: "current", today: "2026-10-11", summary: "probe", bucket: "match",
    form: {
      isOneHousehold: true,
      transferDate: o.transferDate ?? "2021-06-01",
      contractTotalPrice: "900000000",
      ...(o.marriageDate === "" ? {} : { marriageDate: o.marriageDate ?? "2019-06-01" }),
      ...(o.parental ? { parentalCareMergeDate: o.parental.date, parentalCareParentAge: o.parental.age } : {}),
      ...(o.firstTransferred ? { isFirstTransferredInMerge: true } : {}),
      mergedHouseholdFirstHouseKind: o.kind ?? "",
      ...(o.marriageNew ? { marriageNewAcquisition: o.marriageNew } : {}),
      presaleRights: o.rights ?? [RIGHT(o.rightAcq ?? "2015-01-01")],
      asset: { assetKind: "housing", acquisitionDate: o.houseAcq ?? "2015-01-01", regionCode: GANGNAM, residencePeriodMonthsAsset: "0", ...(o.asset ?? {}) },
      ...(o.houses ? { houses: o.houses } : {}),
    } as never,
  }) as RulingCase;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Menu = any;
async function menu(o: Over): Promise<Menu> {
  const res = await MENU(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify({ ...buildMultiHouseSurchargeApiBody(buildCaseForm(menuCase(o))), simulation: { acquisitionPrice: 300_000_000, expenses: 0 } }),
    }),
  );
  const json = (await res.json()) as Menu;
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data;
}
const tax = (d: Menu) => {
  if (d.simulation?.status !== "computed") throw new Error(JSON.stringify(d.simulation));
  return d.simulation.withSurcharge.totalTax as number;
};
const reasons = (d: Menu) => (d.headline.result.exclusionReasons as { type: string }[]).map((e) => e.type);
const NOTICE = "보유 구성을 선택하지 않아";
const notices = (d: Menu) => (d.headline.narrative.checks as string[]).filter((w) => w.includes(NOTICE));

describe("MHS2612-MS-09 판정 메뉴 — 시료 B(강남 주택 + 광명 입주권 · 혼인)", () => {
  it("09-1 B0 합가일 없음(대조) — 2주택 중과 · 고지 없음", async () => {
    const d = await menu({ marriageDate: "", kind: "" });
    expect(d.headline.result.surchargeType).toBe("multi_house_2");
    expect(notices(d)).toEqual([]);
    expect(tax(d)).toBe(368_555_000);
  });
  it("09-2 B 미선택 — 구 7호 배제 없음 · 2주택 중과 · 고지 1건(채널 중립: 판정 메뉴 공용 입력 · 「보유 주택·권리」 단계)", async () => {
    const d = await menu({ kind: "" });
    expect(d.headline.result.surchargeType).toBe("multi_house_2");
    expect(reasons(d)).not.toContain("marriage_merge");
    expect(notices(d)).toHaveLength(1);
    expect(notices(d)[0]).toContain("판정 메뉴(1세대1주택 비과세·다주택 중과 공용 입력)");
    expect(notices(d)[0]).toContain("「보유 주택·권리」 단계");
    expect(notices(d)[0]).toContain(MULTI_HOUSE.HOUSE_RIGHT_MARRIAGE_MERGE_BASIS_OLD);
    // 표 ⑤는 양도 주택 행 하나(headline)뿐이라 narrative 배선은 이 시료로 잡을 수 없다(RW-*)
    expect(d.rows.houses.map((r: { basis: string }) => r.basis)).toEqual(["headline"]);
    expect(tax(d)).toBe(368_555_000);
    expect(tax(d)).toBe(tax(await menu({ marriageDate: "", kind: "" }))); // 중과 세액 = 합가 없는 대조와 같다
  });
  it("09-3 none · 입주권 갈래 · right_only — 사실 불성립 · 중과 · 고지 없음", async () => {
    const base = tax(await menu({ marriageDate: "", kind: "" }));
    for (const kind of ["none", "succeeded_right", "presale_right", "right_only", "initial_right"] as const) {
      const d = await menu({ kind });
      expect(d.headline.result.surchargeType, kind).toBe("multi_house_2");
      expect(reasons(d), kind).not.toContain("marriage_merge");
      expect(notices(d), kind).toEqual([]);
      expect(tax(d), kind).toBe(base);
    }
  });
  it("09-4 house_only — 구 7호 배제(양성 · 7호 · 203,841,000) · 고지 없음", async () => {
    const d = await menu({ kind: "house_only" });
    expect(d.headline.result.surchargeType).toBe("none");
    expect(reasons(d)).toContain("marriage_merge");
    expect(notices(d)).toEqual([]);
    expect(tax(d)).toBe(203_841_000);
  });
  it("09-4f 「먼저 양도」 선언을 더하면 §89② 합가 예외로 비과세(0원) — 7호 배제는 같다(선언 유무로 두 축이 갈린다)", async () => {
    const d = await menu({ kind: "house_only", firstTransferred: true });
    expect(d.headline.result.surchargeType).toBe("none");
    expect(reasons(d)).toContain("marriage_merge");
    expect(tax(d)).toBe(0);
  });
  it("09-5 동거봉양(6호) 미선택 → 중과 + 고지 · house_only → 6호 배제", async () => {
    const pc = { marriageDate: "", parental: { date: "2015-06-01", age: "over_60" as const } };
    const blank = await menu({ ...pc, kind: "" });
    expect(blank.headline.result.surchargeType).toBe("multi_house_2");
    expect(notices(blank)).toHaveLength(1);
    expect(notices(blank)[0]).toContain(MULTI_HOUSE.HOUSE_RIGHT_PARENTAL_CARE_MERGE_BASIS_OLD);
    const ho = await menu({ ...pc, kind: "house_only" });
    expect(reasons(ho)).toContain("parental_care_merge");
  });
  it("09-7 양도 2020-06-01 미선택 → 중과 · house_only → 7호 배제 / 09-9 2023-03-01 시기 경계 — house_only여도 구 호 없음", async () => {
    const blank7 = await menu({ transferDate: "2020-06-01", kind: "" });
    expect(blank7.headline.result.surchargeType).toBe("multi_house_2");
    expect(tax(blank7)).toBe(302_830_000);
    expect(reasons(await menu({ transferDate: "2020-06-01", kind: "house_only" }))).toContain("marriage_merge");
    const late = await menu({ transferDate: "2023-03-01", kind: "house_only" });
    expect(reasons(late)).not.toContain("marriage_merge");
    expect(notices(late)).toEqual([]);
  });
  it("09-8 양도 2022-06-01(보유 2년 이상) 미선택 — 한시 유예 true · 고지 없음(유예 = 결론 같음)", async () => {
    const d = await menu({ transferDate: "2022-06-01", kind: "" });
    expect(d.headline.result.isSurchargeSuspended).toBe(true);
    expect(tax(d)).toBe(198_297_000);
    expect(notices(d)).toEqual([]);
  });
});

/**
 * A2 — 시료 B + 배우자 주택(서초 2016-01-01 · 양도일 현재 보유 「예」 · counterpart_side) + MS-15 「아니오」(혼인 뒤 새 취득 없음).
 * 차감(3→2)이 실제로 일어나야 가드가 돈다 — MS-15 「아니오」를 빼면 차감하지 않아 중과 주택 수 3이 되고 구 호 판정이 `effectiveHouseCount !== 2`로 바로 빠진다(빈 anchor).
 */
describe("MHS2612-MS-09 09-10·09-11 A2 — 배우자 차감 가드", () => {
  const SPOUSE = { id: "sp", region: "capital", regionCode: SEOCHO, acquisitionDate: "2016-01-01", officialPrice: "300000000", isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes" };
  const a2 = (kind: Kind, marriageNew: "" | "no" = "no") => menu({ kind, marriageNew, houses: [SPOUSE] });
  // 「먼저 양도」 미선언(계획 시료 B). 선언하면 §89② 합가 예외로 simulation이 0원 — 판정(surchargeType)은 같다

  it("09-10 house_only · 차감 발생 단언(effectiveHouseCount 2 · 배우자 차감 행) → 7호 가드 c: 구 7호 배제 없음 · 중과 · 고지 없음", async () => {
    const d = await a2("house_only");
    const r = d.headline.result;
    expect(r.excludedHouses.map((e: { houseId: string }) => e.houseId)).toContain("sp");
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeType).toBe("multi_house_2");
    expect(reasons(d)).not.toContain("marriage_merge");
    expect(notices(d)).toEqual([]);
  });
  it("09-11 미선택 · 차감 발생 — 구성·가드 둘 다 막아 중과 · 혼인 축 고지 없음", async () => {
    const d = await a2("");
    expect(d.headline.result.excludedHouses.map((e: { houseId: string }) => e.houseId)).toContain("sp");
    expect(d.headline.result.effectiveHouseCount).toBe(2);
    expect(d.headline.result.surchargeType).toBe("multi_house_2");
    expect(notices(d)).toEqual([]);
  });
  it("09-10n 대조 — MS-15 미응답이면 차감하지 않아 중과 주택 수 3(가드가 돌지 않는 빈 경로)", async () => {
    const d = await a2("house_only", "");
    expect(d.headline.result.effectiveHouseCount).toBe(3);
    // 중과 주택 수 3이면 구 6·7호(주택 1 + 권리 1)가 아니라 3주택 호가 판정한다 — 7호 근거가 사유에 없다
    expect(JSON.stringify(d.headline.result.exclusionReasons)).not.toContain(MULTI_HOUSE.HOUSE_RIGHT_MARRIAGE_MERGE_BASIS_OLD);
  });
});

/**
 * RW — 표 ⑤ 행별 간이 판정(양도 주택이 아닌 행). 선언을 넘기지 않고(주석 + 단위 anchor S7-2) 모름 = 불성립으로 중과 + S7 민감도.
 * 시료: 양도 주택 전주(수도권 밖 · 기준시가 2억 · 1호 불산입) + 명부 행 `gn` 강남(2015) + 광명 입주권(2015) · 혼인 2019-06-01 · 양도 2021-06-01.
 */
describe("MHS2612-MS-09 RW — 표 ⑤ 행 S7", () => {
  const JEONJU_ASSET = { regionCode: JEONJU, officialPriceAtAcq: undefined, standardPriceAtTransfer: "200000000" };
  const GN = { id: "gn", region: "capital", regionCode: GANGNAM, acquisitionDate: "2015-01-01", officialPrice: "500000000", isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false };
  const rw = (o: Over = {}) => menu({ asset: JEONJU_ASSET, houses: [GN], ...o });
  const gn = (d: Menu) => d.rows.houses.find((r: { houseId: string }) => r.houseId === "gn");
  const gn2 = (d: Menu) => d.rows.houses.find((r: { houseId: string }) => r.houseId === "gnm");
  const ids = (r: { sensitivity: { id: string }[] }) => r.sensitivity.map((s) => s.id);

  it("RW-1 미선택 — gn 행은 간이 판정 · 중과 · S7(구 7호 근거 상수)", async () => {
    const d = await rw();
    const r = gn(d);
    expect(r.basis).toBe("simplified");
    expect(r.result.surchargeType).toBe("multi_house_2");
    expect(ids(r)).toContain("S7");
    expect(r.sensitivity.find((s: { id: string }) => s.id === "S7").message).toContain(MULTI_HOUSE.HOUSE_RIGHT_MARRIAGE_MERGE_BASIS_OLD);
  });
  it("RW-2 배선 가드 — 양도 주택 기준 선언(house_only)이 gn 행에 넘어가지 않는다(RW-1과 같다)", async () => {
    const blank = gn(await rw());
    const declared = gn(await rw({ kind: "house_only" }));
    expect(declared.basis).toBe("simplified");
    expect(declared.result.surchargeType).toBe(blank.result.surchargeType);
    expect(ids(declared)).toEqual(ids(blank));
  });
  /** RW-3 — 입주권 양도 표: 「합가 전 보유 구성」 카드가 숨어 선언을 낼 수 없다(막다른 길 방지). 행은 간이 판정 · S7 (S2는 수도권 게이트 — MS-33) */
  const RIGHT_SALE = { assetKind: "right_to_move_in", regionCode: GWANGMYEONG, standardPriceAtTransfer: "500000000" };
  const GNM = { id: "gnm", region: "capital", regionCode: GANGNAM, acquisitionDate: "2015-01-01", officialPrice: "500000000", isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false };
  it("RW-3 입주권 양도 표 — gnm 행 간이 판정 · 2주택 중과 · S7 · house_only 선언이 넘어가도 같다", async () => {
    const blank = gn2(await menu({ asset: RIGHT_SALE, rights: [], houses: [GNM] }));
    expect(blank.basis).toBe("simplified");
    expect(blank.result.surchargeType).toBe("multi_house_2");
    // MHS2612-MS-33 재기준(P-10-a E2) — 양도 입주권(광명)과 이 행(강남)이 모두 수도권이라 S2(§155⑧ 수도권 밖)는 성립할 수 없다. S7만 남는다.
    expect(ids(blank)).toEqual(["S7"]);
    expect(blank.sensitivity.find((x: { id: string }) => x.id === "S7").message).toContain(MULTI_HOUSE.HOUSE_RIGHT_MARRIAGE_MERGE_BASIS_OLD);
    const declared = gn2(await menu({ kind: "house_only", asset: RIGHT_SALE, rights: [], houses: [GNM] }));
    expect(declared.basis).toBe("simplified");
    expect(declared.result.surchargeType).toBe("multi_house_2");
    expect(ids(declared)).toEqual(ids(blank));
  });
  it("RW-4 양도 2023-03-01(구 호 시기 밖) — S7 없음", async () => {
    expect(ids(gn(await rw({ transferDate: "2023-03-01" })))).not.toContain("S7");
  });
});
