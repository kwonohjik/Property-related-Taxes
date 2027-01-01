/**
 * anchor: 중과 가산율 완화(§104⑧) 답 · 당초 지방소득세가 화면 → ④ → ⑫ → ⑭ → 엔진까지 닿는가 (PR-4)
 * Zod 스키마가 strict가 아니라 한 곳이라도 빠지면 오류 없이 원칙 가산율로 계산된다 — 경로마다 «해당»과 «아님»의 세액이 갈리는지 본다.
 */
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { AmendmentBlock } from "@/components/calc/transfer/AmendmentBlock";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { buildPenaltyAmendmentPayload } from "@/lib/calc/transfer-tax-api-body-blocks";
import { extractOriginalLocalDeterminedTax } from "@/lib/calc/transfer-amendment-entry";
import { filedFrom2027Issue, surchargeReliefAssetIndexes } from "@/lib/calc/surcharge-relief-scope";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import type { CalculationRecord } from "@/lib/storage/types";
import { withIdentityStdInBody } from "../tax-engine/_helpers/mixed-use-identity-std";
import { giftBody, gift } from "./_gift-burdened-pr7-harness";

afterEach(cleanup);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
type Answer = "yes" | "no" | "unknown" | "";
const GANGNAM = "1168010600";
async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const res = await handler(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
}
function form(answers: Answer[], over: Partial<Omit<TransferFormData, "assets">> = {}, asset: Record<string, unknown> = {}): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    transferDate: "2027-06-01", contractTotalPrice: "1000000000", isOneHousehold: true, householdHousingCount: String(answers.length + 1), isRegulatedArea: true,
    houses: [{ ...createHouseEntry("h1"), acquisitionOrigin: "general", acquisitionDate: "2016-03-01", officialPrice: "900000000", region: "capital", regionCode: GANGNAM }],
    householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual",
    ...over,
    assets: answers.map((surchargeReliefHouse, i) => ({
      ...makeDefaultAsset(i + 1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "500000000",
      actualSalePrice: "1000000000", addressJibun: `서울특별시 강남구 역삼동 ${i + 1}`, regionCode: GANGNAM, residenceInputMode: "direct", residencePeriodMonthsAsset: "0",
      surchargeReliefHouse, ...asset,
    })),
  } as unknown as TransferFormData;
}
const single = async (a: Answer, over = {}) => (await post(SINGLE, buildTransferTaxRequestBody(form([a], over)))).result;

const mixedPost = async (over: object): Promise<J> =>
  (await post(SINGLE, withIdentityStdInBody({
        transferPrice: 5_000_000_000, transferDate: "2027-03-01", acquisitionPrice: 300_000_000, acquisitionDate: "2009-03-01", expenses: 0,
        useEstimatedAcquisition: false, householdHousingCount: 2, isRegulatedArea: true, wasRegulatedAtAcquisition: false, isUnregistered: false,
        isNonBusinessLand: false, isOneHousehold: false, annualBasicDeductionUsed: 0, residencePeriodMonths: 0, propertyType: "mixed-use-house", reductions: [],
        mixedUse: {
          isMixedUseHouse: true, residentialFloorArea: 60, nonResidentialFloorArea: 40, buildingFootprintArea: 50, totalLandArea: 100,
          landAcquisitionDate: "2009-03-01", buildingAcquisitionDate: "2009-03-01",
          transferStandardPrice: { housingPrice: 300_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 2_000_000 },
          acquisitionStandardPrice: { housingPrice: 150_000_000, commercialBuildingPrice: 50_000_000, landPricePerSqm: 1_000_000 },
          residencePeriodYears: 0, zoneType: "general_residential",
        },
    ...over,
  }))).result;

describe("④ 전송 범위", () => {
  it("질문이 뜨는 카드의 답만 싣는다", () => {
    expect(surchargeReliefAssetIndexes(form(["yes", "no"]))).toEqual([0, 1]);
    const sent = (f: TransferFormData) => (buildTransferTaxRequestBody(f) as J).surchargeReliefHouse;
    expect(sent(form(["yes"]))).toBe("yes");
    expect(sent(form([""]))).toBeUndefined();
    expect(sent(form(["yes"], { transferDate: "2026-05-09" }))).toBeUndefined();
    expect(sent(form(["yes"], { transferDate: "2029-01-01" }))).toBeUndefined();
    expect(sent(form(["yes"], { isUnregistered: true }))).toBeUndefined();
    expect(sent(form(["yes"], {}, { assetKind: "land" }))).toBeUndefined();
  });
});

describe("화면 → 엔진", () => {
  it("단건 — 해당 197,935,000 · 아님 272,560,000 · 빈 값은 병기", async () => {
    expect((await single("yes")).calculatedTax).toBe(197_935_000);
    expect((await single("no")).calculatedTax).toBe(272_560_000);
    const r = await single("");
    expect([r.calculatedTax, r.surchargeReliefReference.determinedTax]).toEqual([272_560_000, 197_935_000]);
  });
  it("함께 양도 — 카드마다의 답이 따로 닿는다", async () => {
    const run = async (a: Answer, b: Answer) => (await post(SINGLE, buildTransferTaxRequestBody(form([a, b], { contractTotalPrice: "2000000000" })))).aggregated;
    const [yy, yn, ny, nn] = [await run("yes", "yes"), await run("yes", "no"), await run("no", "yes"), await run("no", "no")];
    expect(yy.calculatedTax).toBeLessThan(yn.calculatedTax);
    expect(yn.calculatedTax).toBe(ny.calculatedTax);
    expect(yn.calculatedTax).toBeLessThan(nn.calculatedTax);
    // 지방세법 §103의3⑪ — 지방소득세도 같은 비율로 완화된다
    for (const r of [yy, yn, ny, nn]) expect(r.localIncomeTax).toBe(Math.floor(r.determinedTax / 10));
    expect((await run("", "")).surchargeReliefReference.determinedTax).toBe(yy.determinedTax);
  });
  it("다건 — 자산별 답", async () => {
    const run = (a: Answer) =>
      post(MULTI, { taxYear: 2027, annualBasicDeductionUsed: 0, properties: [{ ...buildPropertyPayload(form([a])), propertyId: "p1", propertyLabel: "p1" }] });
    expect((await run("yes")).calculatedTax).toBe(197_935_000);
    expect((await run("no")).calculatedTax).toBe(272_560_000);
  });
  it("겸용 — 주택분에만 닿는다", async () => {
    const mixed = (surchargeReliefHouse: "yes" | "no" | undefined) => mixedPost({ surchargeReliefHouse });
    const [yes, no, unknown] = [await mixed("yes"), await mixed("no"), await mixed(undefined)];
    // 위기취득(2009.3.16.~) 밖이라 가산이 붙는다. 주택분 과세표준 × 15%p만큼 갈린다.
    const housing = no.total.clause2Terms.find((t: J) => t.kinds.includes("housing"));
    expect(housing.addon).toBe(0.2);
    // 완화하면 §104⑤2호 합계가 1호(합산 누진)보다 작아질 수 있다 — 그때는 1호다.
    expect(yes.total.transferTax).toBe(Math.max(yes.total.taxByBasicRate, no.total.transferTax - (housing.taxBase * 15) / 100));
    expect(yes.total.transferTax).toBeLessThan(no.total.transferTax);
    // 지방 §103의3⑪ — 주택분 과세표준 × 1.5%p(2.0% − 0.5%)만큼 준다
    expect([yes.total.localTax, no.total.localTax]).toEqual([65_927_460, 79_643_256]);
    expect(unknown.total.transferTax).toBe(no.total.transferTax);
    expect(unknown.surchargeReliefReference.determinedTax).toBe(yes.total.determinedTax);
    expect(yes.total.partRateClauses.find((p: J) => p.kind === "housing").surchargeReliefRate).toBe(0.05);
  });
  it("증여 마법사 부담부증여", async () => {
    const bgt = { isHousing: true, acquisitionDate: new Date("2015-01-01"), householdHousingCount: 2, isRegulatedArea: true, isOneHousehold: false } as const;
    const body = (o: object) => giftBody("2027-06-01", { ...bgt, ...o } as J) as J;
    expect(body({ surchargeReliefHouse: "yes" }).surchargeReliefHouse).toBe("yes");
    expect(body({ surchargeReliefHouse: "yes", householdHousingCount: 1 }).surchargeReliefHouse).toBeUndefined();
    expect(body({ surchargeReliefHouse: "yes", isRegulatedArea: false }).surchargeReliefHouse).toBeUndefined();
    const run = (a: string) => gift("2027-06-01", { ...bgt, surchargeReliefHouse: a } as J) as Promise<J>;
    const [yes, no] = [await run("yes"), await run("no")];
    expect([yes.surchargeRate, no.surchargeRate]).toEqual([0.05, 0.2]);
    expect([yes.localIncomeTax, no.localIncomeTax]).toEqual([1_461_250, 2_515_000]);
  });
});

describe("병기 세액의 가산세 — 기준도 완화 세액으로 다시 구한다", () => {
  const PENALTY = { enablePenalty: true, filingType: "none", penaltyReason: "normal", paymentDeadline: "2027-08-31", actualPaymentDate: "2028-01-31" } as Partial<TransferFormData>;
  it("단건 · 다건 — «해당»으로 답한 총 납부세액과 같다", async () => {
    const one = { yes: await single("yes", PENALTY), blank: await single("", PENALTY) };
    expect(one.yes.totalTax).toBeGreaterThan(one.yes.determinedTax + one.yes.localIncomeTax);
    expect(one.blank.surchargeReliefReference.totalTax).toBe(one.yes.totalTax);
    expect(one.blank.lawChangeNotices.find((n: J) => n.id === "surcharge_relief").text.match(/완화 대상으로 계산하면/g)).toHaveLength(1);
    const multi = (a: Answer) =>
      post(MULTI, { taxYear: 2027, annualBasicDeductionUsed: 0, properties: ["p1", "p2"].map((id) => ({ ...buildPropertyPayload(form([a], PENALTY)), propertyId: id, propertyLabel: id })) });
    const two = { yes: await multi("yes"), blank: await multi("") };
    expect(two.yes.totalTax).toBeGreaterThan(two.yes.determinedTax + two.yes.localIncomeTax);
    expect(two.blank.surchargeReliefReference.totalTax).toBe(two.yes.totalTax);
  });
});

describe("2026.5.10.~12.31. 양도분 소급 — 신고 시기(부칙 §14②)", () => {
  const RETRO = { transferDate: "2026-11-30" } as const;
  it("④ 신고 시기는 2026년 양도의 중과 주택에만 싣는다", () => {
    const sent = (over: object, asset = {}) => (buildTransferTaxRequestBody(form(["yes"], { filedFrom2027: "yes", ...over } as J, asset)) as J).filedFrom2027;
    expect(sent(RETRO)).toBe("yes");
    expect(sent({ transferDate: "2027-06-01" })).toBeUndefined();
    expect(sent({ transferDate: "2026-05-09" })).toBeUndefined();
    expect(sent(RETRO, { assetKind: "land" })).toBeUndefined();
  });
  it("단건 · 함께 양도 · 다건 · 겸용 · 부담부증여까지 닿는다", async () => {
    for (const [filed, tax] of [["yes", 197_935_000], ["no", 272_560_000], ["", 272_560_000]] as const)
      expect((await single("yes", { ...RETRO, filedFrom2027: filed })).calculatedTax).toBe(tax);
    const bundled = async (filedFrom2027: string) => (await post(SINGLE, buildTransferTaxRequestBody(form(["yes", "yes"], { ...RETRO, filedFrom2027, contractTotalPrice: "2000000000" } as J)))).aggregated;
    const [by, bn, bb] = [await bundled("yes"), await bundled("no"), await bundled("")];
    // 두 카드 모두 완화 — 과세표준 997,500,000 × (20% − 5%)만큼 갈린다
    expect(bn.calculatedTax - by.calculatedTax).toBe(149_625_000);
    expect(bb.surchargeReliefReference.determinedTax).toBe(by.determinedTax);
    const multi = (filedFrom2027: string) =>
      post(MULTI, { taxYear: 2026, annualBasicDeductionUsed: 0, properties: [{ ...buildPropertyPayload(form(["yes"], { ...RETRO, filedFrom2027 } as J)), propertyId: "p1", propertyLabel: "p1" }] });
    expect([(await multi("yes")).calculatedTax, (await multi("no")).calculatedTax]).toEqual([197_935_000, 272_560_000]);
    const mixed = async (filedFrom2027: string) => (await mixedPost({ transferDate: "2026-11-30", surchargeReliefHouse: "yes", filedFrom2027 })).total;
    const [my, mn] = [await mixed("yes"), await mixed("no")];
    expect(my.transferTax).toBeLessThan(mn.transferTax);
    expect(my.localTax).toBeLessThan(mn.localTax);
    const bgt = { isHousing: true, acquisitionDate: new Date("2015-01-01"), householdHousingCount: 2, isRegulatedArea: true, isOneHousehold: false, surchargeReliefHouse: "yes" };
    const g = async (filedFrom2027: string) => ((await gift("2026-11-30", { ...bgt, filedFrom2027 } as J)) as J).surchargeRate;
    expect([await g("yes"), await g("no")]).toEqual([0.05, 0.2]);
    expect((giftBody("2027-06-01", { ...bgt, filedFrom2027: "yes" } as J) as J).filedFrom2027).toBeUndefined();
  });
  it("예정신고를 마친 단건 — 신고일이 2026년이면 가산세 없이 완화 세액이다", async () => {
    const f = form(["yes"], { ...RETRO, filedFrom2027: "yes", filingDate: "2026-12-20" } as J);
    expect(collectStepIssues(1, f).filter((i) => i.field === "filedFrom2027")).toEqual([]);
    expect((await post(SINGLE, buildTransferTaxRequestBody(f))).result.totalTax).toBe(217_728_500);
  });
  it("Step4 — 2026년 양도에만 신고 시기를 묻고 폼에 저장한다", () => {
    const onChange = vi.fn();
    const { container } = render(<Step4 form={form([""], RETRO)} onChange={onChange} />);
    const box = container.querySelector<HTMLElement>('[data-testid="filed-from-2027-form"]')!;
    fireEvent.click(within(box).getByLabelText("예"));
    expect(onChange.mock.calls.at(-1)![0]).toEqual({ filedFrom2027: "yes" });
    cleanup();
    expect(render(<Step4 form={form([""])} onChange={onChange} />).container.querySelector('[data-testid="filed-from-2027-form"]')).toBeNull();
  });
  it("⑧ «예»인데 신고일이 기한후신고일 때만 막는다", () => {
    const issue = (o: object) => filedFrom2027Issue(form(["yes"], { ...RETRO, filedFrom2027: "yes", ...o } as J))?.field;
    expect(issue({ filingDate: "" })).toBeUndefined();
    // 2026년에 예정신고를 마치고 2027년에 확정신고하는 경우(Q-5)
    expect(issue({ filingDate: "2026-12-20" })).toBeUndefined();
    // 2026-11-30 양도의 예정신고기한 2027-01-31(일)은 2027-02-01로 연장된다
    expect([issue({ filingDate: "2027-01-01" }), issue({ filingDate: "2027-02-01" }), issue({ filingDate: "2027-02-02" })]).toEqual([undefined, undefined, "filedFrom2027"]);
    expect(issue({ transferDate: "2026-06-15", filingDate: "2027-02-10" })).toBe("filedFrom2027");
    expect([issue({ filingDate: "2027-04-30" }), issue({ filingDate: "2027-05-01" })]).toEqual(["filedFrom2027", undefined]);
    expect(issue({ filingDate: "2027-05-31", enablePenalty: true, filingType: "none" })).toBeUndefined();
    expect(issue({ filingDate: "2027-06-01" })).toBe("filedFrom2027");
    expect(issue({ filingDate: "2027-06-01", amendmentMode: true })).toBeUndefined();
    expect(issue({ filingDate: "2027-06-01", filedFrom2027: "no" })).toBeUndefined();
    expect(issue({ filingDate: "2027-06-01", transferDate: "2026-05-09" })).toBeUndefined();
    expect(filedFrom2027Issue(form(["no"], { ...RETRO, filedFrom2027: "yes", filingDate: "2027-06-01" } as J))).toBeUndefined();
    expect(collectStepIssues(1, form(["yes"], { ...RETRO, filedFrom2027: "yes", filingDate: "2027-06-01" } as J)).some((i) => i.field === "filedFrom2027")).toBe(true);
  });
});

describe("Step4 질문", () => {
  it("첫 자산이 입주권이어도 함께 파는 주택에 묻고 전송한다", () => {
    const f = form(["", "yes"], { householdHousingCount: "0", houses: [] });
    f.assets[0] = { ...f.assets[0], assetKind: "right_to_move_in" };
    f.presaleRights = [{ id: "r1", type: "redevelopment_right", acquisitionDate: "2023-01-01", region: "capital" }] as unknown as TransferFormData["presaleRights"];
    expect(surchargeReliefAssetIndexes(f)).toEqual([1]);
    expect((buildTransferTaxRequestBody(f) as J).companionAssets[0].surchargeReliefHouse).toBe("yes");
  });
  it("카드마다 묻고 그 카드에만 저장한다", () => {
    const f = form(["", ""]);
    const onChange = vi.fn();
    const { container } = render(<Step4 form={f} onChange={onChange} />);
    const boxes = [...container.querySelectorAll<HTMLElement>('[data-testid^="surcharge-relief-"]')];
    expect(boxes).toHaveLength(2);
    fireEvent.click(within(boxes[1]).getByLabelText("완화 대상입니다"));
    const patch = onChange.mock.calls.at(-1)![0] as Partial<TransferFormData>;
    expect(patch.assets!.map((a) => a.surchargeReliefHouse)).toEqual(["", "yes"]);
  });
});

describe("수정신고 — 당초 지방소득세", () => {
  const amend = (originalLocalDeterminedTax: string) =>
    ({ amendmentMode: true, correctionKind: "amend", originalDeterminedTax: "100000000", originalLocalDeterminedTax, statutoryFilingDeadline: "2028-05-31", amendedFilingDate: "2028-07-01" }) as Partial<TransferFormData>;
  it("빈 칸은 모름(키 없음)이고 0은 0으로 싣는다", () => {
    const sent = (v: string) => (buildPenaltyAmendmentPayload(form(["yes"], amend(v)) as J) as J).amendment;
    expect("originalLocalDeterminedTax" in sent("")).toBe(false);
    expect(sent("0").originalLocalDeterminedTax).toBe(0);
    expect(sent("10,000,000").originalLocalDeterminedTax).toBe(10_000_000);
  });
  it("알면 지방세액끼리 뺀다 — 19,793,500 − 10,000,000 = 9,793,500", async () => {
    const known = (await single("yes", amend("10000000"))).amendmentDetail;
    expect(known.additionalLocalIncomeTax).toBe(9_793_500);
    const multi = await post(MULTI, {
      taxYear: 2027, annualBasicDeductionUsed: 0, properties: [{ ...buildPropertyPayload(form(["yes"])), propertyId: "p1", propertyLabel: "p1" }],
      amendment: (buildPenaltyAmendmentPayload(form(["yes"], amend("10000000")) as J) as J).amendment,
    });
    expect(multi.amendmentDetail.additionalLocalIncomeTax).toBe(9_793_500);
  });
  it("이력 — 갈린 결과는 내역의 결정세액, 아니면 소득세의 10%(가산세가 섞인 총액은 쓰지 않는다)", () => {
    const rec = (resultData: unknown) => ({ taxType: "transfer", resultData }) as CalculationRecord;
    expect(extractOriginalLocalDeterminedTax(rec({ result: { determinedTax: 197_935_000, localIncomeTax: 30_000_000, localIncomeTaxDetail: { determinedTax: 27_256_000 } } }))).toBe(27_256_000);
    expect(extractOriginalLocalDeterminedTax(rec({ result: { determinedTax: 100_000_005, localIncomeTax: 12_000_000 } }))).toBe(10_000_000);
    // 겸용은 본세가 감면 전 축이라 지방소득세도 감면 전 값이다
    expect(extractOriginalLocalDeterminedTax(rec({ result: { total: { transferTax: 100_000_000, localIncomeTaxDetail: { calculatedTax: 14_000_000, determinedTax: 11_000_000 } } } }))).toBe(14_000_000);
    expect(extractOriginalLocalDeterminedTax(rec({ determinedTax: 50_000_000 }))).toBe(5_000_000);
    expect(extractOriginalLocalDeterminedTax(rec({}))).toBeUndefined();
  });
  it("당초 결정세액을 고치면 10%였던 지방소득세만 따라간다", () => {
    const change = (local: string) => {
      const onChange = vi.fn();
      const { container } = render(<AmendmentBlock form={form(["yes"], amend(local))} onChange={onChange} />);
      const el = container.querySelector<HTMLElement>('[data-field="originalDeterminedTax"]')!;
      const input = (el.matches("input") ? el : el.querySelector("input"))!;
      fireEvent.change(input, { target: { value: "200000000" } });
      cleanup();
      return onChange.mock.calls.at(-1)![0];
    };
    expect(change("10000000").originalLocalDeterminedTax).toBe("20000000");
    expect("originalLocalDeterminedTax" in change("12000000")).toBe(false);
  });
  it("결정세액 칸을 비웠다가 다시 써도 연동이 이어진다", () => {
    const Host = () => {
      const [f, setF] = useState(form(["yes"], amend("10000000")));
      return <AmendmentBlock form={f} onChange={(p) => setF({ ...f, ...p })} />;
    };
    const { container } = render(<Host />);
    const inputOf = (field: string) => {
      const el = container.querySelector<HTMLElement>(`[data-field="${field}"]`)!;
      return (el.matches("input") ? el : el.querySelector("input")) as HTMLInputElement;
    };
    fireEvent.change(inputOf("originalDeterminedTax"), { target: { value: "" } });
    expect(inputOf("originalLocalDeterminedTax").value).toBe("");
    fireEvent.change(inputOf("originalDeterminedTax"), { target: { value: "20000000" } });
    expect(inputOf("originalLocalDeterminedTax").value.replace(/,/g, "")).toBe("2000000");
  });
});
