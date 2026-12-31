/**
 * anchor — 12-22 리뷰 §6 A-1·A-2 조사(2026-12-29)에서 나온 4건.
 *  ① ⑳ 12억 초과 × 이월과세 — §97의2②2호(이월과세로 비로소 1세대1주택) 배제가 걸린다
 *  ② ⑳ 12억 초과 — 판정 대조 배지가 거짓으로 뜨지 않고 §91② 고지·이월과세 비교 내역이 실린다(단건·다건)
 *  ③ 떨어진 거주 구간의 셈법 「확인 필요」가 계산기(단건·다건)에도 나온다
 *  ④ 판정 메뉴에만 있는 사실(비거주자 등)을 출처 줄이 밝힌다
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import fs from "node:fs";
import { NextRequest } from "next/server";
import type { CalculationRecord } from "@/lib/storage/types";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { get: async (id: string) => store.get(id) ?? null },
}));
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { callMultiTransferTaxAPI } from "@/lib/calc/multi-transfer-tax-api";
import { shouldShowFalseContractPriceNotice } from "@/lib/calc/false-contract-price-notice";
import { calcVerdictDiffers } from "@/lib/calc/one-house-judgment-provenance";
import { oneHouseVerdictLabel } from "@/lib/calc/one-house-judgment-verdict";
import { OneHouseJudgmentProvenanceLine } from "@/components/calc/results/transfer/OneHouseJudgmentProvenanceLine";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import type { MultiTransferFormData } from "@/lib/stores/multi-transfer-tax-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { handoff, mkCase, runCalc, runJudgment, withToday } from "./one-house-pr6b/_helpers";

const TODAY = "2026-12-29";
beforeEach(() => {
  store.clear();
  vi.mocked(preloadTaxRates).mockImplementation(
    async (_t, d) => loadFallbackTransferRates(d as Date) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});
afterEach(cleanup);

/** E203-current — ⑳ A 요건을 갖춘 거주주택(양도 2026-04-15). 양도가액만 바꾼다. */
function rentalForm(price: string) {
  const all = JSON.parse(fs.readFileSync("__tests__/calc/one-house-rulings/cases/E203.json", "utf8")) as RulingCase[];
  const c = all.find((x) => x.id === "E203-current")!;
  return buildCaseForm({ ...c, form: { ...c.form, contractTotalPrice: price } });
}
const withAsset = (f: TransferFormData, over: Partial<AssetForm>): TransferFormData => ({ ...f, assets: [{ ...f.assets[0], ...over }] });
const priced = (f: TransferFormData) => withAsset(f, { fixedAcquisitionPrice: "100000000" });

async function runMulti(forms: TransferFormData[]) {
  let body: unknown;
  vi.stubGlobal("fetch", vi.fn(async (_u: string, i: RequestInit) => {
    body = JSON.parse(String(i.body));
    return { ok: true, json: async () => ({ data: {} }) } as unknown as Response;
  }));
  const mf = { taxYear: 2026, annualBasicDeductionUsed: "0", basicDeductionAllocation: "EARLIEST_TRANSFER" } as MultiTransferFormData;
  await callMultiTransferTaxAPI(mf, forms.map((form, i) => ({ propertyId: `p${i}`, propertyLabel: `p${i}`, form, completionPercent: 100 }))).catch(() => undefined);
  vi.unstubAllGlobals();
  const res = await MULTI(new NextRequest("http://l/api/calc/transfer/multi", {
    method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body),
  }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
  return json.data;
}

/** 증여받은 거주주택 — 증여자는 2015-03-02에 1억에 취득 */
const gifted = (price: string, giftDate: string, valuation: string, sameHousehold: boolean, months: string) =>
  withAsset(handoff(rentalForm(price)), {
    addressJibun: "서울 강남구 역삼동 1", regionCode: "1168010100", acquisitionCause: "carryover_gift", acquisitionDate: giftDate, residencePeriodMonthsAsset: months,
    carryover: {
      ...CARRYOVER_DEFAULTS, giftRegistryDate: giftDate, donorAcquisitionDate: "2015-03-02", donorAcquisitionPrice: "100000000", giftTaxAmount: "0",
      giftDateValuation: valuation, donorRelation: "lineal", donorSameHousehold: sameHousehold ? "yes" : "no",
      ...(sameHousehold ? { donorHouseholdHoldingStartDate: "2015-03-02", donorPriorHouseholdResidenceMonths: "60" } : {}),
    } as AssetForm["carryover"],
  });

describe("① ⑳ 12억 초과 × 이월과세 — §97의2②2호", () => {
  // 증여 후 13개월 · 같은 세대 거주 통산으로 A(증여자 취득일 기산)만 ⑳을 충족한다. ⑳ 보유기간은 통산하지 않는다(2026-10-19 결정).
  it("12억 이하 대조 · 12억 초과 모두 이월과세를 배제한다(초과: 443,008,500 → 262,350,000)", async () => {
    await withToday(TODAY, async () => {
      const low = await runCalc(gifted("1100000000", "2025-03-11", "1000000000", true, "13"));
      expect(low.result.carryoverTaxationDetail.exclusionReason).toBe("one_house_exemption");
      const high = await runCalc(gifted("3000000000", "2025-03-11", "2600000000", true, "13"));
      expect(high.issues).toEqual([]);
      expect(high.result.carryoverTaxationDetail).toMatchObject({ adoptedScenario: "B", exclusionReason: "one_house_exemption" });
      expect(high.result.totalTax).toBe(262_350_000);
      const multi = await runMulti([gifted("3000000000", "2025-03-11", "2600000000", true, "13")]);
      expect(multi.totalTax).toBe(262_350_000);
    });
  });
  it("증여 후 보유·거주를 스스로 채웠으면(A·B 모두 ⑳) 배제하지 않고 비교한다 — 세액 불변 · 비교 내역이 실린다", async () => {
    await withToday(TODAY, async () => {
      const f = gifted("3000000000", "2022-03-11", "2600000000", false, "40");
      const r = await runCalc(f);
      expect(r.result.rentalHousingExceptionDetail.applied).toBe(true);
      expect(r.result.totalTax).toBe(345_173_400);
      expect(r.result.carryoverTaxationDetail).toMatchObject({ isEligible: true, adoptedScenario: "A" });
      const m = await runMulti([f]);
      expect(m.totalTax).toBe(345_173_400);
      expect(m.properties[0].carryoverTaxationDetail).toMatchObject({ isEligible: true, adoptedScenario: "A" });
    });
  });
});

describe("② ⑳ 12억 초과 — 부분 비과세 표지", () => {
  it.each([["1500000000", "부분 비과세", 47_245_000], ["1200000000", "비과세", 0]] as const)("%s: 판정 「%s」와 계산기 결론이 같다(단건·다건) · §91② 고지", async (price, label, tax) => {
    await withToday(TODAY, async () => {
      const F = rentalForm(price);
      expect(oneHouseVerdictLabel((await runJudgment(F)).data)).toBe(label);
      const f = priced(handoff(F));
      const s = (await runCalc(f)).result;
      const m = await runMulti([f]);
      expect(s.totalTax).toBe(tax);
      expect(m.totalTax).toBe(tax);
      for (const r of [s, m.properties[0]]) {
        expect(calcVerdictDiffers(label, r)).toBe(false);
        expect(shouldShowFalseContractPriceNotice({ ...r, transferDate: f.transferDate })).toBe(true);
      }
    });
  });
});

describe("③ 떨어진 거주 구간 — 계산기 확인 필요", () => {
  const F = (second: string) =>
    buildCaseForm(mkCase(TODAY, {
      isOneHousehold: true, transferDate: "2026-04-15", contractTotalPrice: "900000000",
      asset: {
        assetKind: "housing", acquisitionDate: "2018-06-01", regionCode: "1168010100", residenceInputMode: "interval",
        residencePeriods: [{ moveInDate: "2019-01-20", moveOutDate: "2020-01-10" }, { moveInDate: "2021-01-20", moveOutDate: second }],
      },
    }));
  const NOTICE = "떨어진 거주 구간을 구간마다 완성 개월로 세어 더했습니다";
  const has = (ws: string[] | undefined) => (ws ?? []).some((w) => w.includes(NOTICE));
  it("이어 세면 결론이 달라질 때 판정 메뉴·단건·다건이 모두 알린다 · 어느 쪽으로 세도 모자라면 모두 침묵", async () => {
    await withToday(TODAY, async () => {
      for (const [second, want] of [["2022-02-10", true], ["2021-06-10", false]] as const) {
        const form = F(second);
        const j = await runJudgment(form);
        expect(j.data.judgment.undetermined.some((u: { reason: string }) => u.reason.includes(NOTICE))).toBe(want);
        const f = priced(handoff(form));
        const s = (await runCalc(f)).result;
        expect(s.isExempt).toBe(false);
        expect(has(s.warnings)).toBe(want);
        expect(has((await runMulti([f])).warnings)).toBe(want);
      }
    });
  });
});

describe("④ 판정 메뉴에만 있는 사실", () => {
  const line = async (inputData: Record<string, unknown>, isExempt: boolean, hash = "h") => {
    store.set("rec", {
      id: "rec", userId: "u", taxType: "one_house_exemption", title: "판정", inputData, resultData: { judgment: { isExempt, isPartialExempt: false } },
      taxLawVersion: "2026-06-01", linkedCalculationId: null, clientId: null, inputHash: hash, createdAt: "2026-12-29T00:00:00.000Z", updatedAt: "2026-12-29T00:00:00.000Z",
    } as unknown as CalculationRecord);
    const form = { sourceJudgmentId: "rec", sourceJudgmentInputHash: "h", importedOneHouseFacts: {} as never, sourceJudgmentMenu: "one_house" as const };
    render(<OneHouseJudgmentProvenanceLine form={form} calcExemption={{ isExempt: true }} />);
    await waitFor(() => expect(screen.getByTestId("provenance-verdict")).toBeTruthy());
    const text = (screen.getByTestId("one-house-judgment-provenance").textContent ?? "").replace(/\s+/g, " ");
    cleanup();
    return text;
  };
  it("비거주자 판정(과세) ↔ 계산기 비과세 — 빠진 사실을 밝히고 계산기 결론을 「지금 입력의 결론」이라 하지 않는다", async () => {
    const t = await line({ transferorNonResident: true }, false);
    expect(t).toContain("판정 결과와 다름");
    expect(t).toContain("「양도일 현재 비거주자」");
    expect(t).not.toContain("지금 입력의 결론입니다");
    expect(t).not.toContain("지금 결론은 이 화면의 계산 결과를 보세요");
  });
  it("대조 — 그런 사실이 없으면 종전 문구 · 원본이 바뀌었으면 사실을 말하지 않는다", async () => {
    const plain = await line({}, false);
    expect(plain).toContain("지금 입력의 결론입니다");
    expect(plain).not.toContain("계산에 반영되지 않은 사실");
    expect(await line({ transferorNonResident: true }, false, "changed")).not.toContain("계산에 반영되지 않은 사실");
  });
});
