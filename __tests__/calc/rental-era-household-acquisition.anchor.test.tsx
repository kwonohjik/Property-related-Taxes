/**
 * anchor — 제29523호 부칙 제7조①(2019.2.12. 이후 취득하는 주택부터)의 거주주택 취득일은 증여자와의 세대 관계로 갈린다.
 *  · 같은 세대 증여 → 세대가 처음 취득한 날(서면-2021-부동산-8004) · 별도 세대 증여 → 증여일(이월과세여도 같다 — 0444·0353)
 *  · 다르게 읽으면 결론이 달라질 때만 확인 필요(미확인 · 배우자 지분 증여가 아닌 같은 세대 · 동일세대 상속)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import fs from "node:fs";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { resolveRentalEraAcquisition } from "@/lib/tax-engine/one-house/rental-era-acquisition";
import { rentalResidenceRequirementStatus } from "@/lib/calc/rental-residence-requirement-status";
import { RentalHousingExceptionSection } from "@/components/calc/transfer/RentalHousingExceptionSection";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { handoff, runCalc, runJudgment, withToday } from "./one-house-pr6b/_helpers";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async (_t, d) => loadFallbackTransferRates(d as Date) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});
afterEach(cleanup);

const E203 = (JSON.parse(fs.readFileSync("__tests__/calc/one-house-rulings/cases/E203.json", "utf8")) as RulingCase[]).find((x) => x.id === "E203-current")!;
type Hist = "none" | "used";
type HH = "yes" | "no";

/** ⑳ A 요건을 갖춘 거주주택 · 2024-06-03 양도(생애 1회 구간 안) */
function base(price: string, hist: Hist | undefined, asset: Partial<AssetForm>) {
  const c = structuredClone(E203);
  const a = c.form!.asset as Record<string, unknown>;
  c.form = {
    ...c.form, transferDate: "2024-06-03", contractTotalPrice: price,
    asset: { ...a, ...asset, rentalHousingException: { ...(a.rentalHousingException as object), priorRentalExemptionHistory: hist, residenceTransitionUnderAddendum: false, ...(asset.rentalHousingException ?? {}) } },
  } as RulingCase["form"];
  return buildCaseForm(c);
}
/** 계산기 — 증여자 2015-03-02 취득 · 2022-03-11 증여 · 직계 */
function carryover(price: string, hist: Hist, hh: HH, start = "2015-03-02"): TransferFormData {
  const t = handoff(base(price, hist, {}));
  return {
    ...t,
    assets: [{
      ...t.assets[0], addressJibun: "서울 강남구 역삼동 1", regionCode: "1168010100", residencePeriodMonthsAsset: "26", acquisitionCause: "carryover_gift", acquisitionDate: "2022-03-11",
      carryover: {
        ...CARRYOVER_DEFAULTS, giftRegistryDate: "2022-03-11", donorAcquisitionDate: "2015-03-02", donorAcquisitionPrice: "300000000", giftTaxAmount: "0", giftDateValuation: "900000000",
        donorRelation: "lineal", donorSameHousehold: hh, ...(hh === "yes" ? { donorHouseholdHoldingStartDate: start, donorPriorHouseholdResidenceMonths: "0" } : {}),
      } as AssetForm["carryover"],
    }],
  };
}
/** 판정 메뉴 — 2019-03-02 증여(이월과세 아님) */
const gift = (hist: Hist | undefined, hh: HH, over: Partial<AssetForm> = {}) =>
  base("1100000000", hist, {
    acquisitionCause: "gift", acquisitionDate: "2019-03-02", donorAcquisitionDate: "2015-03-02", giftDonorRelation: "lineal", giftSameHousehold: hh, residencePeriodMonthsAsset: "40",
    giftHouseholdHoldingStartDate: hh === "yes" ? "2015-03-02" : "", giftPriorHouseholdResidenceMonths: hh === "yes" ? "0" : "", ...over,
  });
const run = <T,>(fn: () => Promise<T>) => withToday("2026-12-29", fn);
const SAME = "이 회신은 배우자에게 주택 지분을 증여한 사안입니다";
const UNCONFIRMED = "2019.2.12. 전에 취득한 증여자와 증여일부터 양도일까지 계속 같은 세대였다면";
const INHERIT = "상속을 직접 다룬 해석을 확인하지 못해";

describe("계산기 — 이월과세", () => {
  it.each([
    ["1100000000", "no", "used", 262_383_000], // 종전 60,621,000(증여자 취득일로 보아 ⑳ 성립 → §97의2②2호 배제)
    ["1500000000", "no", "used", 413_919_000], // 종전 236,511,000
    ["1100000000", "yes", "used", 0], //          종전 60,621,000(미적용 계산이 증여일로 보아 ⑳ 불성립)
    ["1500000000", "yes", "used", 33_797_500], // 종전 236,511,000
    ["1100000000", "no", "none", 0],
    ["1500000000", "yes", "none", 33_797_500],
  ] as const)("%s · 같은 세대 %s · 이력 %s → %d", async (price, hh, hist, tax) => {
    const r = await run(() => runCalc(carryover(price, hist, hh)));
    expect(r.issues).toEqual([]);
    expect(r.result.totalTax).toBe(tax);
  });
  it("세대가 2019.2.12. 뒤에 보유를 시작했으면(합가) 같은 세대여도 제한이 걸린다", async () => {
    const r = await run(() => runCalc(carryover("1100000000", "used", "yes", "2020-05-01")));
    expect(r.result.totalTax).toBe(262_383_000);
  });
});

describe("계산기 — 확인 필요 고지", () => {
  const warned = (r: { result: { warnings?: string[] } }) => (r.result.warnings ?? []).join("\n");
  it("같은 세대 · 이력 있음이면 단건 결과에 실린다(전액 비과세 · 12억 초과) · 이력 없음이면 침묵", async () => {
    for (const price of ["1100000000", "1500000000"]) {
      expect(warned(await run(() => runCalc(carryover(price, "used", "yes"))))).toContain(SAME);
      expect(warned(await run(() => runCalc(carryover(price, "none", "yes"))))).not.toContain(SAME);
    }
  });
  it("증여자 사망(세대 관계 정면 해석 없음) — 증여일로 제한을 걸고, 결론을 가를 때만 알린다", async () => {
    const f = (hist: Hist) => {
      const t = carryover("1100000000", hist, "no");
      return { ...t, assets: [{ ...t.assets[0], carryover: { ...t.assets[0].carryover!, donorSameHousehold: "" as const, donorDeceased: true } }] } as TransferFormData;
    };
    const used = await run(() => runCalc(f("used")));
    expect(used.result.isExempt).toBe(false);
    expect(warned(used) + JSON.stringify(used.result.rentalHousingExceptionDetail ?? {})).toContain(UNCONFIRMED);
    const none = await run(() => runCalc(f("none")));
    expect(warned(none) + JSON.stringify(none.result.rentalHousingExceptionDetail ?? {})).not.toContain(UNCONFIRMED);
  });
});

describe("판정 메뉴 — 일반 증여", () => {
  const judge = async (f: ReturnType<typeof gift>) => {
    const r = await run(() => runJudgment(f));
    expect(r.ve.filter((x) => x.startsWith("error"))).toEqual([]);
    return { ex: r.data.judgment.isExempt as boolean, notices: (r.data.rentalHousingException.notices ?? []).join("\n") as string };
  };
  it("이력 있음 — 같은 세대 비과세 + 확인 필요 · 별도 세대 과세, 고지 없음", async () => {
    const same = await judge(gift("used", "yes"));
    expect(same.ex).toBe(true);
    expect(same.notices).toContain(SAME);
    const sep = await judge(gift("used", "no"));
    expect(sep.ex).toBe(false);
    expect(sep.notices).not.toContain("서면-2021-부동산-8004");
  });
  it("이력 없음 — 어느 날로 봐도 비과세라 고지하지 않는다", async () => {
    for (const hh of ["yes", "no"] as const) {
      const r = await judge(gift("none", hh));
      expect(r.ex).toBe(true);
      expect(r.notices).not.toContain("서면-2021-부동산-8004");
    }
  });
  it("동일세대 상속 — 상속개시일 기준 유지 · 결론을 가를 때만 확인 필요", async () => {
    const inh = (hist: Hist) =>
      base("1100000000", hist, {
        acquisitionCause: "inheritance", acquisitionDate: "2020-03-02", decedentAcquisitionDate: "2015-03-02", residencePeriodMonthsAsset: "40",
        decedentSameHouseholdBeforeInheritance: true, decedentCohabitationHoldingStartDate: "2015-03-02", decedentCohabitationResidenceMonths: "0",
      } as Partial<AssetForm>);
    const used = await judge(inh("used"));
    expect(used.ex).toBe(false);
    expect(used.notices).toContain(INHERIT);
    const none = await judge(inh("none"));
    expect(none.ex).toBe(true);
    expect(none.notices).not.toContain(INHERIT);
  });
});

describe("leaf · §154⑩ 단독 경로 · 화면", () => {
  const D = (s: string) => new Date(s);
  const b = { giftDate: D("2022-03-11"), donorAcquisitionDate: D("2015-03-02") };
  it("이월과세 적용 계산의 증여자 취득일을 취득시기로 읽지 않는다 · 미확인은 증여일 + 다른 읽기", () => {
    const A = { acquisitionDate: D("2015-03-02"), acquisitionCause: "gift" as const };
    expect(resolveRentalEraAcquisition({ ...A, giftHouseholdBasis: { ...b, holdingAlreadyAtDonor: true, continuousSameHousehold: false } })).toEqual({ date: b.giftDate });
    expect(resolveRentalEraAcquisition({ ...A, giftHouseholdBasis: { ...b, holdingAlreadyAtDonor: true } })).toEqual({
      date: b.giftDate, alternative: { date: b.donorAcquisitionDate, kind: "gift_unconfirmed" },
    });
  });
  it("완공APT(권리 증여)는 완공일을 그대로 쓴다", () => {
    const input = { acquisitionDate: D("2023-01-01"), acquisitionCause: "gift" as const, redevelopment: {} as never, giftHouseholdBasis: { ...b, continuousSameHousehold: true, householdHoldingStartDate: D("2015-03-02") } };
    expect(resolveRentalEraAcquisition(input)).toEqual({ date: D("2023-01-01") });
  });
  const phrp = (hh: HH, post: string) =>
    gift(undefined, hh, {
      residencePeriodMonthsAsset: "40",
      rentalHousingException: { scenario: "B", rentalUnits: [], wasRegisteredRentalOrChildcare: true, priorResidenceTransferDate: "2023-01-10", postRegistrationResidenceMonths: post } as unknown as AssetForm["rentalHousingException"],
    });
  it("§154⑩ — 같은 세대면 §154① 원칙(등록 이후 거주를 보지 않는다), 별도 세대면 등록 이후 2년 · 엔진과 ⑧ 상태가 같다", async () => {
    for (const [hh, met] of [["yes", true], ["no", false]] as const) {
      const f = phrp(hh, "3");
      const j = await run(() => runJudgment(f));
      expect(j.data.rentalHousingException.passed).toBe(met);
      expect((j.data.rentalHousingException.notices ?? []).join("").includes(SAME)).toBe(met);
      const a = f.assets[0];
      expect(rentalResidenceRequirementStatus(a.rentalHousingException, a, 0, f.transferDate).preRegime154_10).toBe(met);
    }
  });
  it("⑤ 이력 칸은 계속 열리고, 같은 세대일 때만 「제한 없이 판정」 안내가 붙는다", () => {
    for (const [hh, note] of [["yes", 1], ["no", 0]] as const) {
      const f = gift("used", hh);
      const a = f.assets[0];
      render(<RentalHousingExceptionSection mode="facts" rh={a.rentalHousingException} asset={a} acquisitionDate={a.acquisitionDate} transferDate={f.transferDate} onChange={() => {}} />);
      expect(screen.getByTestId("rental-prior-history")).toBeTruthy();
      expect(screen.queryAllByTestId("rental-lifetime-household-note")).toHaveLength(note);
      cleanup();
    }
  });
});
