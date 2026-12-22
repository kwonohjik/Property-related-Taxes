/**
 * anchor — 일반건물 증축 일괄의 「토지·원건물 일괄 취득 시 필요경비」(취득세 등 부대비용)는 신고서 **취득가액** 칸이다.
 *
 * 근거: 「소득세법 시행령」 §163①1호(→ §89①1호 「매입가액에 취득세ㆍ등록면허세 기타 부대비용을 가산한 금액」) ·
 *       별지 제84호서식 부표1 ⑫ 취득가액 = 부표3 ⑤(매입가액·취득세·등록세·부대비용 계), ⑭ 기타필요경비 = 부표3 ⑬(자본적지출·양도비).
 *       (KoreanLaw 현행 본문·서식 2026-12-22 실독)
 *
 * 결함(교재 정릉동 299-△ 2026 양도, Image #27): 신고서 표가 부대비용 안분 6,595,232·1,404,768을 「필요경비」 행에 적었고,
 * 상세명세서는 그 금액을 「자산별 양도비(§97①3호)」라 적었다. 세액은 바뀌지 않는다(표시 전용 echo `acquisitionIncidentalCost`).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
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
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AggregateTransferResult } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { AggregateMeta } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { buildAggregateRows } from "@/components/calc/results/transfer/FilingFormTableAggregateHelpers";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { runSingle } from "./_helpers/single-multi-route-parity";
import { jeongneungGbExtForm } from "./_helpers/jeongneung-gb-ext-form";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

type O = Record<string, unknown>;

const form = jeongneungGbExtForm;

async function run(f: TransferFormData) {
  const s = await runSingle(f);
  expect(s.status, JSON.stringify(s.json).slice(0, 400)).toBe(200);
  const aggregated = (s.json.data as O).aggregated as AggregateTransferResult;
  return aggregated;
}

function views(aggregated: AggregateTransferResult, f: TransferFormData) {
  const meta = { properties: aggregated.properties, aggregated } as unknown as AggregateMeta;
  const adapted = aggregateToFilingResult(aggregated);
  const rows = buildAggregateRows(adapted, meta, f);
  const items = buildStatementItems(adapted, f, f.assets[0], meta, undefined);
  const row = (label: string) => rows.find((r) => r.label === label)?.values as Record<string, unknown>;
  return { rows, items, row };
}

describe("IC-1 교재 정릉동 — 부대비용은 신고서 취득가액 칸", () => {
  it("취득가액 행 = 일괄 안분 + 부대비용 안분 · 필요경비 행 = 증축분 개산공제만", async () => {
    const f = form();
    const { row } = views(await run(f), f);
    expect(row("취득가액")).toMatchObject({ land: 171_476_051, building1: 36_523_949, building2: 32_395_915, total: 240_395_915 });
    expect(row("필요경비")).toMatchObject({ land: 0, building1: 0, building2: 1_218_126, total: 1_218_126 });
  });

  it("세액·양도차익 불변 — 산출세액 6,340,103 · 양도차익 행 그대로", async () => {
    const f = form();
    const aggregated = await run(f);
    expect(aggregated.calculatedTax).toBe(6_340_103);
    const { row } = views(aggregated, f);
    expect(row("전체 양도차익")).toMatchObject({ land: 113_302_461, building1: -29_843_581, building2: 4_927_079, total: 88_385_959 });
  });

  it("상세명세서 값 칸 = 신고서 칸, 산식이 칸 값을 만든다 · 「양도비」로 적지 않는다", async () => {
    const f = form();
    const { items } = views(await run(f), f);
    const acq = items.get("acquisitionPrice")!;
    const exp = items.get("expenses")!;
    expect(acq.value).toBe(240_395_915);
    expect(exp.value).toBe(1_218_126);
    expect(acq.perAsset?.map((a) => a.value)).toEqual([171_476_051, 36_523_949, 32_395_915]);
    expect(acq.perAsset?.[0].formula).toContain("= 164,880,819 + 취득 부대비용 안분 6,595,232 = 171,476,051");
    expect(acq.perAsset?.[1].formula).toContain("+ 취득 부대비용 안분 1,404,768 = 36,523,949");
    expect(exp.perAsset?.map((a) => a.value)).toEqual([0, 0, 1_218_126]);
    expect(exp.perAsset?.[0].formula).not.toContain("양도비 =");
    expect(exp.perAsset?.[0].formula).toContain("6,595,232 — 취득 부대비용이라 취득가액 칸");
  });
});

describe("IC-2 범위 가드", () => {
  it("이전 입력 형식(directExpenses — 성질 미상)은 종전대로 필요경비 칸", async () => {
    const f = form({ gbBundledAcquisitionExpenses: "", directExpenses: "8000000" });
    const { row } = views(await run(f), f);
    expect(row("취득가액")).toMatchObject({ land: 164_880_819, building1: 35_119_181 });
    expect(row("필요경비")).toMatchObject({ land: 6_595_232, building1: 1_404_768 });
  });

  it("echo 없는 옛 저장 결과는 종전 표시", async () => {
    const f = form();
    const aggregated = await run(f);
    const old = {
      ...aggregated,
      properties: aggregated.properties.map((p) => {
        const { acquisitionIncidentalCost: _drop, ...rest } = p;
        return rest;
      }),
    } as AggregateTransferResult;
    const { row } = views(old, f);
    expect(row("취득가액")).toMatchObject({ land: 164_880_819, building1: 35_119_181, total: 232_395_915 });
    expect(row("필요경비")).toMatchObject({ land: 6_595_232, building1: 1_404_768, total: 9_218_126 });
  });

  it("원건물 환산(조합 C) — 개산공제는 필요경비 칸 그대로", async () => {
    const f = form({ useEstimatedAcquisition: true, fixedAcquisitionPrice: "" });
    const aggregated = await run(f);
    expect(aggregated.properties.some((p) => (p.acquisitionIncidentalCost ?? 0) > 0)).toBe(false);
  });
});
