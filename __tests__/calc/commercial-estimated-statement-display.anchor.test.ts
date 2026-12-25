/**
 * anchor(표시 전용) — 상업용건물·오피스텔 환산 자산의 상세명세서 산출근거가 「환산취득가·개산공제」로 적힌다.
 *
 * 엔진은 상가 환산 결과를 실가처럼 주입하고 `usedEstimatedAcquisition`을 false로 둔다(`transfer-tax-commercial-step.ts`).
 * 수정 전에는 그 플래그만 봐서 환산취득가를 「(실제 거래가액)」, 개산공제를 「양도비 (중개수수료·법무사 비용 등)」로 적었다(값·세액은 맞음).
 * 산식에 적힌 수로 다시 계산하면 칸의 값이 나와야 한다. 계획서: docs/00-pm/commercial-yongdu-findings-fix.plan.md §1
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { aggregateAcqHeading, aggregateExpenseHeading, aggregateHeadingModes } from "@/components/calc/results/transfer/split-acq-text";
import { AGG_ACTUAL_ACQ_HEADING } from "@/components/calc/results/transfer/split-acq-text";
import { runSingle, buildMultiBody, postMulti } from "./_helpers/single-multi-route-parity";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

/** 2005년 이후 취득 — `aggregate-commercial-acq-display.anchor.test.ts`와 같은 오피스텔. */
const POST: Partial<AssetForm> = {
  assetKind: "commercial_building",
  acquisitionCause: "purchase",
  addressJibun: "서울특별시 종로구 청운동 1-1",
  actualSalePrice: "400000000",
  useEstimatedAcquisition: true,
  acquisitionDate: "2015-06-03",
  cbEra: "",
  cbExclusiveArea: "36",
  cbSharedArea: "33.52",
  cbLandArea: "12.57",
  cbUnitPriceAtTransfer: "5000000",
  cbUnitPriceAtFirstOrAcq: "3000000",
  cbLandPricePerSqmAtAcq: "3978096",
  cbLandPricePerSqmAtTransfer: "15000000",
};
/** 용두동 교재 사례(사례 29와 같은 물건) — 2005년 전 취득. */
const YONGDU: Partial<AssetForm> = {
  ...POST,
  actualSalePrice: "540000000",
  acquisitionDate: "2000-12-07",
  cbFirstDisclosureDate: "2005-01-01",
  cbUnitPriceAtTransfer: "6874000",
  cbBuildingStdPriceAtAcq: "69602660",
  cbBuildingStdPriceAtFirst: "69527856",
  cbBuildingStdPriceAtTransfer: "80000000",
  cbLandPricePerSqmAtFirst: "11060632",
};

function cbForm(over: Partial<AssetForm> = {}, form: Record<string, unknown> = {}): TransferFormData {
  const f = createDefaultTransferFormData();
  const a = { ...makeDefaultAsset(1), ...POST, ...over } as AssetForm;
  Object.assign(f, { transferDate: "2026-03-10", isOneHousehold: false, contractTotalPrice: a.actualSalePrice, residencePeriodMonths: "0", ...form });
  f.assets = [a];
  return f;
}

/** 산식(문자열·분수 요소)을 읽히는 글자로 편다 — 분수는 「분자 / 분모」 순서로 이어진다. */
const textOf = (n: unknown): string =>
  typeof n === "string" ? n : renderToStaticMarkup(n as ReactElement).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

async function statement(over: Partial<AssetForm> = {}, form: Record<string, unknown> = {}, mutate?: (r: TransferTaxResult) => void) {
  const f = cbForm(over, form);
  const s = await runSingle(f);
  expect(s.status, JSON.stringify(s.json).slice(0, 400)).toBe(200);
  const r = s.r as unknown as TransferTaxResult;
  mutate?.(r);
  const items = buildStatementItems(r, f, f.assets[0], undefined, undefined);
  const acq = items.get("acquisitionPrice")!;
  const exp = items.get("expenses")!;
  return { r, acq: { value: acq.value as number, text: textOf(acq.formula) }, exp: { value: exp.value as number, text: textOf(exp.formula) } };
}

/** 「양도가액 T × 취득시 기준시가 A / 양도시 기준시가 B」의 세 수. */
function fractionOf(text: string): [number, number, number] {
  const m = text.match(/양도가액 ([\d,]+) × 취득시 기준시가 ([\d,]+) 양도시 기준시가(?:\([^)]*\))? ([\d,]+)/);
  expect(m, text).not.toBeNull();
  return m!.slice(1, 4).map((v) => Number(v.replace(/,/g, ""))) as [number, number, number];
}
function expectFractionMakes(text: string, value: number) {
  const [t, a, b] = fractionOf(text);
  expect(Number((BigInt(t) * BigInt(a)) / BigInt(b))).toBe(value);
}

describe("상가 환산 단건 — 상세명세서 산출근거", () => {
  it("[CS-1] 2005년 이후 취득 — 환산취득가 분수식 + 개산공제", async () => {
    const { acq, exp } = await statement();
    expect(acq.value).toBe(240_000_000);
    expect(acq.text).toContain("환산취득가 240,000,000 =");
    expect(fractionOf(acq.text)).toEqual([400_000_000, 208_560_000, 347_600_000]);
    expectFractionMakes(acq.text, acq.value);
    expect(acq.text).not.toContain("실제 거래가액");
    expect(exp.value).toBe(6_256_800);
    expect(exp.text).toContain("개산공제 6,256,800 = 취득시 기준시가 208,560,000 × 3%");
    expect(exp.text).not.toContain("양도비");
  }, 60_000);

  it("[CS-2] 2005년 전 취득(용두동) — 분자는 §164⑥ 취득시 환산기준시가", async () => {
    const { acq, exp } = await statement({ ...YONGDU, cbUnitPriceAtFirstOrAcq: "3000000" });
    expect(acq.value).toBe(135_155_041);
    expect(fractionOf(acq.text)).toEqual([540_000_000, 119_607_326, 477_880_480]);
    expectFractionMakes(acq.text, acq.value);
    expect(exp.text).toContain("개산공제 3,588,219 = 취득시 기준시가 119,607,326 × 3%");
  }, 60_000);

  it("[CS-3] 감가상각비 — 환산취득가에서 빼는 식으로 적는다", async () => {
    const { acq } = await statement({ depreciationAmount: "10000000" } as Partial<AssetForm>);
    expect(acq.value).toBe(230_000_000);
    expect(acq.text).toContain("환산취득가 240,000,000 =");
    expect(acq.text).toContain("− 감가상각비 10,000,000 (소득세법 §97③)");
  }, 60_000);

  it("[CS-4] §97②2호 단서 — 단서 적용과 가목·나목 비교를 적는다", async () => {
    const { r, acq, exp } = await statement({ capitalExpenditure: "300000000" } as Partial<AssetForm>);
    expect(r.swapApplied).toBe(true);
    expect(acq.value).toBe(300_000_000);
    expect(acq.text).toContain("§97②2호 단서 적용");
    expect(acq.text).toContain("환산취득가액 240,000,000 + 개산공제 6,256,800 = 246,256,800");
    expect(exp.text).toContain("단서 적용");
  }, 60_000);

  it("[CS-5] 공유지분 1/2 — 분수식·개산공제 식이 각각 칸의 값을 만든다", async () => {
    const { acq, exp } = await statement({ ownershipNumerator: "1", ownershipDenominator: "2" } as Partial<AssetForm>);
    expect(acq.value).toBe(120_000_000);
    expectFractionMakes(acq.text, acq.value);
    expect(exp.value).toBe(3_128_400);
    expect(exp.text).toContain("취득시 기준시가 104,280,000 × 3%");
  }, 60_000);

  it("[CS-6] 미등기 — 개산공제율 0.3%", async () => {
    const { exp } = await statement({}, { isUnregistered: true });
    expect(exp.value).toBe(625_680);
    expect(exp.text).toContain("× 0.3%");
  }, 60_000);

  it("[CS-7] 취득시 호별총액 echo가 없는 옛 이력 — 분수 없이 환산취득가로 적는다", async () => {
    const { acq } = await statement({}, {}, (r) => {
      delete (r.commercialBuildingValuationDetail as { unitPriceTotalAtAcq?: number }).unitPriceTotalAtAcq;
    });
    expect(acq.text).toContain("취득가액(추계) 240,000,000");
    expect(acq.text).not.toContain("실제 거래가액");
  }, 60_000);

  it("[CS-8] 공익수용 §164⑨ — 분모는 낮춘 호별총액이다", async () => {
    const { r, acq } = await statement({ transferCause: "public_expropriation", compensationPerSqm: "4000000", compensationBasisStdPrice: "4000000" } as unknown as Partial<AssetForm>);
    expect(r.expropriationValuationDetail).toBeDefined();
    expect(fractionOf(acq.text)[2]).toBe(r.commercialBuildingValuationDetail!.unitPriceTotalAtTransfer);
    expect(fractionOf(acq.text)[2]).toBeLessThan(347_600_000);
    expect(acq.text).toContain("양도시 기준시가(소득세법 시행령 §164⑨ 1호 적용) "); // V-17 Q-2 a — 낮아진 분모에 조문을 붙인다
    expectFractionMakes(acq.text, acq.value);
  }, 60_000);

  it("[CS-9] 실거래가 상가 — 종전 문구 그대로", async () => {
    const { acq } = await statement({ useEstimatedAcquisition: false, fixedAcquisitionPrice: "250000000" });
    expect(acq.text).toBe("취득가액 250,000,000 (실제 거래가액)");
  }, 60_000);
});

describe("상가 환산 다건 합산 — 소제목", () => {
  const headings = async (...overs: Partial<AssetForm>[]) => {
    const m = await postMulti(await buildMultiBody(overs.map((o) => cbForm(o))));
    expect(m.status, JSON.stringify(m.json).slice(0, 300)).toBe(200);
    const modes = aggregateHeadingModes(m.props as unknown as PerPropertyBreakdown[], undefined);
    return { acq: aggregateAcqHeading(modes), exp: aggregateExpenseHeading(modes) };
  };

  it("[CS-10] 전부 환산 상가 — 환산취득가·개산공제 합계", async () => {
    const h = await headings({}, { addressJibun: "서울특별시 종로구 청운동 2-2" });
    expect(h.acq).toContain("자산별 환산취득가 합계");
    expect(h.exp).toContain("자산별 개산공제");
  }, 60_000);

  it("[CS-11] 단서 적용 상가 — 환산으로 세지 않는다(일반 환산 자산과 같은 규칙)", async () => {
    const h = await headings({ capitalExpenditure: "300000000" } as Partial<AssetForm>);
    expect(h.acq).toBe(AGG_ACTUAL_ACQ_HEADING);
  }, 60_000);
});
