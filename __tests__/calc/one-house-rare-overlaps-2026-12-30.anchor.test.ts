/**
 * 드문 특례 조합 — 국세청·기획재정부 회신의 사실관계를 판정 메뉴와 「계산기로 보내기」 → 계산기 두 경로에 넣어 같은 결론을 고정한다
 * (보고서 `docs/review/one-house-exemption-2026-12-22/report.md` §6.3 · 2026-12-30).
 *
 * 회신이 적지 않은 일자(월 단위 등)는 15일로, 양도가액은 8억·비조정으로 가정했다. 결론(비과세 여부)만 본다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { buildCaseForm } from "./one-house-rulings/harness";
import { handoff, mkCase, runCalc, runJudgment, withToday } from "./one-house-pr6b/_helpers";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async (_t, date) => loadFallbackTransferRates(date as Date) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});

type Row = Record<string, unknown>;
const house = (id: string, acquisitionDate: string, over: Row = {}): Row => ({
  id, region: "non_capital", regionCode: "4311110100", acquisitionDate, acquisitionOrigin: "general", ...over,
});
const inherited = (id: string, date: string, over: Row = {}) =>
  house(id, date, { isInherited: true, inheritedDate: date, decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true, ...over });
const inheritedFarm = (id: string, date: string) =>
  inherited(id, date, { oneHouseRuralHouse: true, ruralHouseKind: "inherited", ruralOutsideCapitalEupMyeon: true, ruralDecedentResidenceYears: "10" });
const farmExit = (id: string, date: string) =>
  house(id, date, { oneHouseRuralHouse: true, ruralHouseKind: "farm_exit", ruralOutsideCapitalEupMyeon: true, ruralOwnerResidenceYears: "10", ruralReturnedToFarmExitHouse: false });
const heritage = (id: string, date: string) => house(id, date, { oneHouseCulturalHeritage: true });
const right = (id: string, acquisitionDate: string, approval: string, memberOrigin: string, over: Row = {}): Row => ({
  id, type: "redevelopment_right", region: "capital", rightValue: "500000000", acquisitionDate, managementDisposalApprovalDate: approval, memberOrigin, ...over,
});
/** 상속받은 주택(2018-07-15)이 2021-08-15 인가로 바뀐 입주권 */
const inheritedHouseRight = (id: string, over: Row = {}) =>
  right(id, "2018-07-15", "2021-08-15", "original_house", {
    isInherited: true, inheritedDate: "2018-07-15", decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true, decedentOwnedHouseAtDeath: true, ...over,
  });
const replacement = (approval: string, completion: string, months = "36"): Row => ({
  replacementHouseSpecial: true, replBusinessApprovalDate: approval, replCompletionDate: completion, replResidenceMonths: months, replWillResideNewHouse: true,
});
const marriage = (date: string, kind = ""): Row => ({
  marriageDate: date, isFirstTransferredInMerge: true, ...(kind ? { mergedHouseholdFirstHouseKind: kind } : {}),
});
const RENTAL = (over: Row = {}): Row => ({
  rentalHousingException: {
    applyException: true, scenario: "A", priorRentalExemptionHistory: "none",
    rentalUnits: [{
      unitId: "c", businessRegistrationDate: "2017-04-02", rentalRegistrationDate: "2017-04-02", rentalRegisteredDate: "2017-04-02",
      rentalCategory: "long_general", rentalAcquisitionType: "purchase", isApartment: false, region: "seoul-metro",
      standardPriceAtRentalStart: "300000000", acquisitionOfficialPrice: "300000000", isNationalSizeHousing: true, hasMinimum2Units: true,
      rentalMonths: "87", requirementsConfirmed: true, ...over,
    }],
  },
});

type Facts = { acquired: string; sold: string; months?: string; top?: Row; houses?: Row[]; rights?: Row[]; asset?: Row };

/** 두 경로의 결론 — 갈리면 여기서 실패한다. */
async function judge(f: Facts) {
  const form = buildCaseForm(
    mkCase(f.sold, {
      isOneHousehold: true, transferDate: f.sold, contractTotalPrice: "800000000", wasRegulatedAtAcquisition: false, ...f.top,
      asset: { assetKind: "housing", acquisitionDate: f.acquired, residencePeriodMonthsAsset: f.months ?? "36", ...f.asset },
      houses: f.houses ?? [], presaleRights: f.rights ?? [],
    }),
  );
  return withToday(f.sold, async () => {
    const m = await runJudgment(form);
    const k = await runCalc(handoff(form));
    expect([m.status, k.status]).toEqual([200, 200]);
    const j = m.data.judgment;
    expect(k.result.isExempt, "판정 메뉴 ↔ 계산기").toBe(j.isExempt);
    return {
      exempt: j.isExempt as boolean,
      tax: k.result.totalTax as number,
      applied: j.appliedExceptions.map((e: { id: string }) => e.id) as string[],
      undetermined: j.undetermined.map((u: { id: string }) => u.id) as string[],
      reasons: (j.unmetExceptions ?? []).flatMap((u: { reasons: string[] }) => u.reasons).join("\n") as string,
      warnings: (k.result.warnings ?? []).join("\n") as string,
    };
  });
}

describe("① 대체주택(§156의2⑤) × §155 특례 주택", () => {
  const completed = (a?: Row): Facts => ({
    acquired: "2016-10-15", sold: "2024-06-15", top: replacement("2016-07-15", "2021-11-15"), houses: [...(a ? [a] : []), house("B", "2001-08-15")],
  });
  /** 보유 1년 6개월 · 거주 14개월 — ⑤만 보유·거주 제한을 푼다 */
  const beforeCompletion = (a?: Row): Facts => ({
    acquired: "2020-11-23", sold: "2022-06-15", months: "14", top: replacement("2015-09-15", "2024-12-15", "14"),
    houses: a ? [a] : [], rights: [right("C", "2015-08-26", "2016-11-24", "original_house")],
  });

  it("서면-2024-부동산-0186 — 상속 농어촌주택 보유, 신축주택 완성 뒤 양도 → 비과세", async () => {
    const r = await judge(completed(inheritedFarm("A", "1999-04-15")));
    expect(r.exempt).toBe(true);
    expect(r.applied).toEqual(["156-2-5-replacement-house", "155-7-rural:inherited"]);
  });
  it.each([
    ["이농주택(⑪ · 재산세제과-1470)", farmExit("A", "2000-02-11"), "155-7-rural:farm_exit"],
    ["국가유산주택(⑩)", heritage("A", "2000-02-11"), "155-6-1ho-cultural-heritage"],
  ])("입주권 상태 · 보유 2년 미만 — %s → 비과세(⑤가 보유·거주 제한을 푼다)", async (_n, a, id) => {
    const r = await judge(beforeCompletion(a));
    expect(r.exempt).toBe(true);
    expect(r.applied).toContain(id);
  });
  it("완성 뒤 국가유산주택 · 상속개시 뒤 취득한 대체주택의 상속주택 → 비과세 + 확인 필요, 농어촌주택은 확인 필요 없음", async () => {
    for (const a of [heritage("A", "1999-04-15"), inherited("A", "1999-04-15")]) {
      const r = await judge(completed(a));
      expect(r.exempt).toBe(true);
      expect(r.undetermined).toContain("156-2-5-special-house-completed-unverified");
      expect(r.warnings).toContain("완성된 뒤에 대체주택을 양도한 경우");
    }
    expect((await judge(completed(farmExit("A", "1999-04-15")))).undetermined).not.toContain("156-2-5-special-house-completed-unverified");
  });
  it("부정 짝 — 일반주택(재산세제과-1270) · 특례 둘(국가유산 + 이농) · 5년 거주 미달 이농주택은 과세", async () => {
    expect((await judge(completed(house("A", "1999-04-15")))).exempt).toBe(false);
    const two = completed(heritage("A", "1999-04-15"));
    expect((await judge({ ...two, houses: [...two.houses!, farmExit("F", "1999-04-15")] })).exempt).toBe(false);
    expect((await judge(completed({ ...farmExit("A", "1999-04-15"), ruralOwnerResidenceYears: "3" }))).exempt).toBe(false);
  });
  it("상속주택(②) + 소수지분(③)이 함께면 상속 시점·양도 단계와 무관하게 과세 + 확인 필요", async () => {
    for (const d of ["2015-02-11", "2022-02-11"]) {
      for (const base of [completed(), beforeCompletion()]) {
        const both = [inherited("S", d), inherited("X", "2015-03-11", { isCoInherited: true })];
        const r = await judge({ ...base, houses: [...base.houses!, ...both] });
        expect(r.exempt).toBe(false);
        expect(r.undetermined).toContain("156-2-5-inherited-both-pools");
        expect(r.warnings).toContain("사전-2023-법규재산-0209");
        for (const one of both) expect((await judge({ ...base, houses: [...base.houses!, one] })).exempt).toBe(true);
      }
    }
  });
  it("부정 짝 — 소수지분 상속주택까지 겹치면(3중첩) 과세", async () => {
    const base = beforeCompletion(heritage("A", "2000-02-11"));
    const r = await judge({ ...base, houses: [...base.houses!, inherited("X", "2015-02-11", { isCoInherited: true })] });
    expect(r.exempt).toBe(false);
  });
  it("재고주택은 과세를 유지하고 확인 필요를 알린다", async () => {
    const r = await judge(completed(house("A", "2015-04-15", { isInventoryHouse: true })));
    expect(r.exempt).toBe(false);
    expect(r.undetermined).toContain("156-2-5-inventory-house-unverified");
    expect(r.warnings).toContain("재고주택을 보유한 세대라 대체주택 특례");
  });
});

describe("② 대체주택 × §155⑳ 장기임대주택", () => {
  const facts = (over: Partial<Facts> = {}): Facts => ({
    acquired: "2018-06-15", sold: "2024-07-15", top: replacement("2016-05-02", "2024-12-15"),
    rights: [right("A", "2011-12-15", "2017-05-02", "original_house")], asset: RENTAL(), ...over,
  });
  it("서면-2015-부동산-22331 — 두 특례의 요건을 모두 갖추면 비과세", async () => {
    expect((await judge(facts())).exempt).toBe(true);
  });
  it("사전-2022-법규재산-0399 — 신축주택 완성 뒤 양도도 같다", async () => {
    const r = await judge(facts({ top: replacement("2016-05-02", "2022-12-15"), rights: [], houses: [house("A", "2011-12-15")] }));
    expect(r.exempt).toBe(true);
  });
  it("⑳이 불성립(거주 2년 미달 · 임대 기준시가 초과)이면 계산기도 과세", async () => {
    const short = await judge(facts({ months: "14", top: replacement("2016-05-02", "2024-12-15", "14") }));
    expect(short.exempt).toBe(false);
    expect(short.tax).toBeGreaterThan(0);
    expect((await judge(facts({ asset: RENTAL({ standardPriceAtRentalStart: "900000000" }) }))).exempt).toBe(false);
  });
  it("사전-2024-법규재산-0709 — 공동상속 소수지분까지 겹치면 과세", async () => {
    expect((await judge(facts({ houses: [inherited("B", "2016-01-15", { isCoInherited: true })] }))).exempt).toBe(false);
  });
});

describe("③ 합가(§156의2⑧⑨) — 합친 뒤 생긴 권리", () => {
  const base = (kind: string, over: Partial<Facts>): Facts => ({ acquired: "2014-11-15", sold: "2025-11-15", top: marriage("2021-02-15", kind), ...over });
  it("사전-2018-법령해석재산-0678 — 혼인 뒤 배우자가 입주권을 하나 더 취득 → 「주택 1채만」이어도 과세 + 사유", async () => {
    const r = await judge({
      acquired: "2010-05-15", sold: "2018-09-20", top: marriage("2015-05-28", "house_only"),
      rights: [right("A", "2006-06-26", "2006-05-08", "original_house"), right("B", "2015-10-28", "2015-10-28", "original_non_house")],
    });
    expect(r.exempt).toBe(false);
    expect(r.reasons).toContain("사전-2018-법령해석재산-0678");
    expect(r.warnings).toContain("사전-2018-법령해석재산-0678");
  });
  it("서면-2023-법규재산-2489 — 혼인 뒤 1채가 입주권 2개로 → 과세, 1개면 비과세", async () => {
    const one = right("B", "2017-08-15", "2021-08-15", "original_house");
    const two = await judge(base("house_only", { rights: [one, { ...one, id: "B2" }] }));
    expect(two.exempt).toBe(false);
    expect(two.reasons).toContain("서면-2023-법규재산-2489");
    expect((await judge(base("house_only", { rights: [one] }))).exempt).toBe(true);
  });
  it("사전-2025-법규재산-1081 — 혼인 뒤 입주권 전환 + 별도세대 상속주택 → 비과세", async () => {
    const r = await judge(base("house_only", { rights: [right("B", "2017-08-15", "2021-08-15", "original_house")], houses: [inherited("C", "2023-07-15")] }));
    expect(r.exempt).toBe(true);
  });
  it("부동산거래관리과-435 — 배우자가 혼인 전부터 가진 승계 입주권 → 비과세", async () => {
    expect((await judge(base("house_only", { rights: [right("B", "2017-08-15", "2016-08-15", "successor")] }))).exempt).toBe(true);
  });
  /** B 양도(2014-10-15 취득) · 부모 쪽 A(1982-03-15) · 2017-06-15 합가 · 분양권 C */
  const care = (presaleDate: string, over: Partial<Facts> = {}, age = "over_60"): Facts => ({
    acquired: "2014-10-15", sold: "2022-08-15",
    top: { parentalCareMergeDate: "2017-06-15", parentalCareParentAge: age, isFirstTransferredInMerge: true },
    houses: [house("A", "1982-03-15", { mergeOrigin: "counterpart_side" })],
    rights: [{ id: "C", type: "presale_right", region: "non_capital", rightValue: "500000000", acquisitionDate: presaleDate }], ...over,
  });
  it("서면-2021-부동산-5364 — 동거봉양 합가 뒤 분양권 취득, 3년 안 양도 → 구성 선언 없이 비과세", async () => {
    const r = await judge(care("2021-07-15"));
    expect(r.exempt).toBe(true);
    expect(r.applied).toContain("155-4-parental-care-merge");
  });
  it("주택 수에서 빠진 재고주택은 세지 않는다 — 상속주택까지 뺀 세대(세 특례)는 과세", async () => {
    const base = care("2021-07-15");
    const withRow = (row: Row) => judge({ ...base, houses: [...base.houses!, row] });
    expect((await withRow(house("I", "2012-05-15", { isInventoryHouse: true, mergeOrigin: "seller_side" }))).exempt).toBe(true);
    expect((await withRow(inherited("H", "2020-03-10"))).exempt).toBe(false);
  });
  it("부정 짝 — 분양권 취득 3년 초과 · 직계존속 60세 미만이면 과세", async () => {
    expect((await judge(care("2021-07-15", { sold: "2024-09-15" }))).exempt).toBe(false);
    expect((await judge(care("2021-07-15", {}, "none"))).exempt).toBe(false);
  });
  it("사전-2025-법규재산-0418 — 일시적 2주택자와 1주택·1분양권 부모의 합가(3주택 + 분양권) → 과세 + 사유", async () => {
    const r = await judge({
      acquired: "2020-08-15", sold: "2025-05-15",
      top: { parentalCareMergeDate: "2025-02-15", parentalCareParentAge: "over_60", isFirstTransferredInMerge: true, mergedHouseholdFirstHouseKind: "house_only" },
      houses: [house("B", "2022-06-15", { mergeOrigin: "seller_side" }), house("C", "2018-02-15", { mergeOrigin: "counterpart_side" })],
      rights: [{ id: "D", type: "presale_right", region: "non_capital", rightValue: "500000000", acquisitionDate: "2024-09-15" }],
    });
    expect(r.exempt).toBe(false);
    expect(r.reasons).toContain("사전-2025-법규재산-0418");
  });
  it("동거봉양 합가 뒤 입주권 취득 · 3년 안 → 과세 + 확인 필요(혼인과 같다)", async () => {
    const r = await judge(care("", { rights: [right("C", "2021-07-15", "2020-08-15", "successor")] }));
    expect(r.exempt).toBe(false);
    expect(r.undetermined.some((id) => id.startsWith("89-2-confirm:"))).toBe(true);
  });

  /** A 양도(2017-04-15 취득) · 신규 주택 B(2021-12-15) · 상대방 권리 C · 2023-03-15 합침 */
  const temporary = (over: Partial<Facts> = {}, merge: Row = marriage("2023-03-15", "temporary_two_house"), b: Row = {}): Facts => ({
    acquired: "2017-04-15", sold: "2024-06-15", top: merge,
    houses: [house("B", "2021-12-15", { mergeOrigin: "seller_side", ...b })],
    rights: [{ id: "C", type: "presale_right", region: "non_capital", rightValue: "500000000", acquisitionDate: "2021-08-15" }], ...over,
  });
  it("서면-2022-부동산-5519 — 일시적 2주택자와 분양권 보유자의 혼인, 신규 주택 취득 3년 안 → 비과세", async () => {
    const r = await judge(temporary());
    expect(r.exempt).toBe(true);
    expect(r.applied).toContain("155-1-temporary-two-house");
  });
  it("서면-2018-부동산-1263형 — 동거봉양 · 배우자 쪽 입주권도 같다", async () => {
    const care1263: Row = { parentalCareMergeDate: "2023-03-15", parentalCareParentAge: "over_60", isFirstTransferredInMerge: true, mergedHouseholdFirstHouseKind: "temporary_two_house" };
    expect((await judge(temporary({ rights: [right("C", "2020-08-15", "2019-08-15", "successor")] }, care1263))).exempt).toBe(true);
  });
  it("부정 짝 — 신규 주택 취득 3년 초과 · 합친 뒤 산 분양권은 과세", async () => {
    expect((await judge(temporary({ sold: "2025-06-15" }))).exempt).toBe(false);
    const late = temporary({ rights: [{ id: "C", type: "presale_right", region: "non_capital", rightValue: "500000000", acquisitionDate: "2023-08-15" }] });
    expect((await judge(late)).exempt).toBe(false);
  });
  it("부정 짝 — 다른 주택이 상대방 것 · 합친 뒤 취득한 것이면 선언과 어긋나 과세 + 사유", async () => {
    for (const b of [{ mergeOrigin: "counterpart_side" }, { acquisitionDate: "2023-09-15" }]) {
      const r = await judge(temporary({}, undefined, b));
      expect(r.exempt).toBe(false);
      expect(r.reasons).toContain("서면-2022-부동산-5519");
    }
  });
  it("부정 짝 — 권리 2개 · 상속주택까지 겹친 세대는 과세", async () => {
    const base = temporary();
    expect((await judge({ ...base, rights: [...base.rights!, { ...base.rights![0], id: "C2" }] })).exempt).toBe(false);
    expect((await judge({ ...base, houses: [...base.houses!, inherited("H", "2020-03-10")] })).exempt).toBe(false);
  });
  it("혼인 뒤 입주권을 취득한 2주택 세대 · 3년 안 → 과세 + 확인 필요(분양권 회신만 있음)", async () => {
    const r = await judge(base("house_only", { houses: [house("C", "2013-02-15", { mergeOrigin: "counterpart_side" })], rights: [right("B", "2023-08-15", "2020-08-15", "successor")] }));
    expect(r.exempt).toBe(false);
    expect(r.undetermined.some((id) => id.startsWith("89-2-confirm:"))).toBe(true);
  });
});

describe("④ 상속받은 주택이 입주권으로 바뀐 세대의 일반주택 양도", () => {
  const facts = (rights: Row[], acquired = "2012-05-15"): Facts => ({ acquired, sold: "2026-06-15", rights });
  it("재산세과-1723 — 3년이 지나도 비과세", async () => {
    expect((await judge(facts([inheritedHouseRight("B")]))).exempt).toBe(true);
  });
  it("서면-2022-법규재산-4203 — 입주권 2개로 바뀌면 과세 + 사유", async () => {
    const r = await judge(facts([inheritedHouseRight("B"), inheritedHouseRight("B2")]));
    expect(r.exempt).toBe(false);
    expect(r.reasons).toContain("서면-2022-법규재산-4203");
  });
  it("부정 짝 — 일반주택을 상속 뒤 취득 · 동일세대 상속이면 과세", async () => {
    expect((await judge(facts([inheritedHouseRight("B")], "2019-05-15"))).exempt).toBe(false);
    const same = inheritedHouseRight("B", { decedentSameHouseholdAtInheritance: true, decedentHouseholdSeparate: undefined });
    expect((await judge(facts([same]))).exempt).toBe(false);
  });
  it("인가일을 모르면 과세 + 확인 필요", async () => {
    const r = await judge(facts([inheritedHouseRight("B", { managementDisposalApprovalDate: "" })]));
    expect(r.exempt).toBe(false);
    expect(r.undetermined.some((id) => id.startsWith("89-2-confirm:"))).toBe(true);
  });
});

describe("⑤ 기존주택 원조합원 입주권 × 상속·이농·국가유산주택 · 3주택 + 권리", () => {
  const facts = (houses: Row[], r: Row): Facts => ({ acquired: "2015-06-01", sold: "2026-06-15", houses, rights: [r] });
  const older = right("B", "2010-03-15", "2021-03-15", "original_house");
  it.each([
    ["국가유산", heritage("X", "2012-05-15")],
    ["이농", farmExit("X", "2000-05-15")],
    ["상속", inherited("X", "2022-03-10")],
  ])("기존주택을 먼저 취득해 §155①이 확정 불성립 — %s주택이 있어도 과세", async (_n, x) => {
    const r = await judge(facts([x], older));
    expect(r.exempt).toBe(false);
    expect(r.reasons).toContain("§155① 일시적 2주택은 먼저 취득한 종전 주택을 양도하는 경우만");
  });
  it("긍정 짝 — 기존주택 취득일부터 3년 안이면 종전대로 비과세 + 판정 보류 고지", async () => {
    const r = await judge(facts([heritage("X", "2012-05-15")], right("B", "2024-03-15", "2025-03-15", "original_house")));
    expect(r.exempt).toBe(true);
    expect(r.undetermined.some((id) => id.startsWith("89-2-open:"))).toBe(true);
  });
  it("3주택(국가유산 + 신규주택) + 승계 입주권 1개 → 과세 + 사유", async () => {
    const r = await judge(facts([heritage("X", "2012-05-15"), house("N", "2024-10-15")], right("B", "2024-03-15", "2021-03-15", "successor")));
    expect(r.exempt).toBe(false);
    expect(r.reasons).toContain("각각 1개씩");
  });
});

describe("권리 2개 이상 × 특수주택(Q-17 (b))", () => {
  const R = (id: string, acquisitionDate: string): Row => ({ id, type: "presale_right", region: "non_capital", rightValue: "300000000", acquisitionDate });
  it("국가유산·이농주택을 선언해도 과세 + 사유 — 보류로 비과세하지 않는다", async () => {
    const B = house("B", "2021-12-15");
    for (const houses of [[heritage("H", "2000-02-11")], [B, heritage("H", "2000-02-11")], [B, farmExit("F", "2000-02-11")]]) {
      const r = await judge({ acquired: "2017-04-15", sold: "2024-06-15", houses, rights: [R("p1", "2022-03-15"), R("p2", "2022-05-15")] });
      expect(r.exempt).toBe(false);
      expect(r.undetermined.filter((id) => id.startsWith("89-2-open:"))).toEqual([]);
      expect(r.warnings).toContain("각각 1개씩");
    }
  });
});

describe("상속 입주권 1 + 상속 외 분양권 1", () => {
  const inherit = right("I", "2021-07-15", "2020-08-15", "original_house", {
    isInherited: true, inheritedDate: "2021-07-15", decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true,
  });
  const presale: Row = { id: "p1", type: "presale_right", region: "non_capital", rightValue: "300000000", acquisitionDate: "2022-03-15" };
  const facts = (houses: Row[]): Facts => ({ acquired: "2019-02-15", sold: "2023-05-15", houses, rights: [inherit, presale] });
  it("일시적 2주택이어도 2주택이면 과세 — 보류로 비과세하지 않는다 · 1주택이면 §156의2⑦ 비과세", async () => {
    const two = await judge(facts([house("B", "2021-03-15")]));
    expect(two.exempt).toBe(false);
    expect(two.undetermined.filter((id) => id.startsWith("89-2-open:"))).toEqual([]);
    expect((await judge(facts([]))).exempt).toBe(true);
  });
});

describe("일시적 2주택 × 상속받은 권리(§156의2⑥ · §156의3④)", () => {
  const inherit = (type: "redevelopment_right" | "presale_right", over: Row = {}): Row => ({
    ...right("I", "2021-07-15", "2020-08-15", "original_house", {
      isInherited: true, inheritedDate: "2021-07-15", decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true, ...over,
    }),
    type,
  });
  const facts = (r: Row, over: Partial<Facts> = {}): Facts => ({
    acquired: "2019-02-15", sold: "2023-05-15", houses: [house("B", "2021-03-15")], rights: [r], ...over,
  });
  it("서면-2022-부동산-1955 — 일시적 2주택 + 상속 입주권 → 비과세(분양권도 같다)", async () => {
    for (const type of ["redevelopment_right", "presale_right"] as const) {
      expect((await judge(facts(inherit(type)))).exempt).toBe(true);
    }
  });
  it("부정 짝 — 처분기한 초과 · 같은 세대 상속 · 상속주택까지 겹침은 과세", async () => {
    expect((await judge(facts(inherit("redevelopment_right"), { sold: "2025-05-15" }))).exempt).toBe(false);
    expect((await judge(facts(inherit("redevelopment_right", { decedentSameHouseholdAtInheritance: true })))).exempt).toBe(false);
    const threeSpecials = facts(inherit("redevelopment_right"), { houses: [house("B", "2021-03-15"), inherited("H", "2020-03-10")] });
    expect((await judge(threeSpecials)).exempt).toBe(false);
  });
});
