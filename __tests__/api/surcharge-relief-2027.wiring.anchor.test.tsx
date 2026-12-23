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
import { surchargeReliefAssetIndexes } from "@/lib/calc/surcharge-relief-scope";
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

describe("④ 전송 범위", () => {
  it("질문이 뜨는 카드의 답만 싣는다", () => {
    expect(surchargeReliefAssetIndexes(form(["yes", "no"]))).toEqual([0, 1]);
    const sent = (f: TransferFormData) => (buildTransferTaxRequestBody(f) as J).surchargeReliefHouse;
    expect(sent(form(["yes"]))).toBe("yes");
    expect(sent(form([""]))).toBeUndefined();
    expect(sent(form(["yes"], { transferDate: "2026-12-31" }))).toBeUndefined();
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
    // 지방소득세는 완화가 없다
    expect(new Set([yy, yn, ny, nn].map((r) => r.localIncomeTax)).size).toBe(1);
    expect((await run("", "")).surchargeReliefReference.determinedTax).toBe(yy.determinedTax);
  });
  it("다건 — 자산별 답", async () => {
    const run = (a: Answer) =>
      post(MULTI, { taxYear: 2027, annualBasicDeductionUsed: 0, properties: [{ ...buildPropertyPayload(form([a])), propertyId: "p1", propertyLabel: "p1" }] });
    expect((await run("yes")).calculatedTax).toBe(197_935_000);
    expect((await run("no")).calculatedTax).toBe(272_560_000);
  });
  it("겸용 — 주택분에만 닿는다", async () => {
    const mixed = (surchargeReliefHouse: "yes" | "no" | undefined) =>
      post(SINGLE, withIdentityStdInBody({
        transferPrice: 5_000_000_000, transferDate: "2027-03-01", acquisitionPrice: 300_000_000, acquisitionDate: "2009-03-01", expenses: 0,
        useEstimatedAcquisition: false, householdHousingCount: 2, isRegulatedArea: true, wasRegulatedAtAcquisition: false, isUnregistered: false,
        isNonBusinessLand: false, isOneHousehold: false, annualBasicDeductionUsed: 0, residencePeriodMonths: 0, propertyType: "mixed-use-house", reductions: [],
        surchargeReliefHouse,
        mixedUse: {
          isMixedUseHouse: true, residentialFloorArea: 60, nonResidentialFloorArea: 40, buildingFootprintArea: 50, totalLandArea: 100,
          landAcquisitionDate: "2009-03-01", buildingAcquisitionDate: "2009-03-01",
          transferStandardPrice: { housingPrice: 300_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 2_000_000 },
          acquisitionStandardPrice: { housingPrice: 150_000_000, commercialBuildingPrice: 50_000_000, landPricePerSqm: 1_000_000 },
          residencePeriodYears: 0, zoneType: "general_residential",
        },
      })).then((d) => d.result);
    const [yes, no, unknown] = [await mixed("yes"), await mixed("no"), await mixed(undefined)];
    // 위기취득(2009.3.16.~) 밖이라 가산이 붙는다. 주택분 과세표준 × 15%p만큼 갈린다.
    const housing = no.total.clause2Terms.find((t: J) => t.kinds.includes("housing"));
    expect(housing.addon).toBe(0.2);
    // 완화하면 §104⑤2호 합계가 1호(합산 누진)보다 작아질 수 있다 — 그때는 1호다.
    expect(yes.total.transferTax).toBe(Math.max(yes.total.taxByBasicRate, no.total.transferTax - (housing.taxBase * 15) / 100));
    expect(yes.total.transferTax).toBeLessThan(no.total.transferTax);
    expect(yes.total.localTax).toBe(no.total.localTax);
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
    expect(yes.localIncomeTax).toBe(no.localIncomeTax);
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
  it("알면 지방세액끼리 뺀다 — 27,256,000 − 10,000,000 = 17,256,000", async () => {
    const known = (await single("yes", amend("10000000"))).amendmentDetail;
    expect(known.additionalLocalIncomeTax).toBe(17_256_000);
    const multi = await post(MULTI, {
      taxYear: 2027, annualBasicDeductionUsed: 0, properties: [{ ...buildPropertyPayload(form(["yes"])), propertyId: "p1", propertyLabel: "p1" }],
      amendment: (buildPenaltyAmendmentPayload(form(["yes"], amend("10000000")) as J) as J).amendment,
    });
    expect(multi.amendmentDetail.additionalLocalIncomeTax).toBe(17_256_000);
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
