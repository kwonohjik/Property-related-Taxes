/**
 * MHS2612-P11D MA-6 — 화면 경로(폼 → ④ → route ⑫⑭ → 엔진): 명부 행 전용면적을 비운 폼(`exclusiveArea: ""`)은
 * 12호 가목(소형 신축)을 적용하지 않고 주택 수에 산입한다(화면 안내 「미입력 시 특례가 적용되지 않습니다」와 같다).
 * 대조: 59㎡ 입력은 특례 성립(주택 수 1), 61㎡는 면적 불충족(산입).
 *
 * 시료: 강남 양도(2024-06-01 취득 — 서초 행보다 늦어 일시적 2주택 아님, 15억) + 서초 명부 행(2024-03-01 취득·준공, 비아파트, 취득가 5억) · 양도 2026-06-01.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { handoff, runCalc } from "./one-house-pr6b/_helpers";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, date) => loadFallbackTransferRates(date as Date) as Awaited<ReturnType<typeof preloadTaxRates>>);
});

const WARN = "전용면적이 없어 소형 신축·준공 후 미분양 특례";

function calcWith(area: string, transferDate = "2026-06-01") {
  const c = {
    id: "p11d", docNo: "", docDate: "", basis: "current", today: "2026-12-07", summary: "", bucket: "match",
    form: {
      transferDate,
      contractTotalPrice: "1500000000",
      isOneHousehold: true,
      asset: { assetKind: "housing", acquisitionDate: "2024-06-01", regionCode: "1168010100", standardPriceAtTransfer: "900000000" },
      houses: [
        {
          id: "B", regionCode: "1165010100", region: "capital", officialPrice: "900000000", acquisitionDate: "2024-03-01",
          acquisitionOrigin: "general", acquisitionPrice: "500000000", completionDate: "2024-03-01", isApartment: false, exclusiveArea: area,
        },
      ],
    },
  } as unknown as RulingCase;
  return runCalc(handoff(buildCaseForm(c)));
}
// 12호 경고는 최상위 result.warnings가 아니라 multiHouseSurchargeEvaluation.warnings에 실린다
const warns = (r: { result: { multiHouseSurchargeEvaluation: { warnings?: unknown } } }) => ((r.result.multiHouseSurchargeEvaluation.warnings ?? []) as string[]);

describe("MA-6 계산기 route — 명부 행 전용면적 미입력", () => {
  it("[MA-6] exclusiveArea \"\" → 서초 행 산입 · 중과 2주택 · 확인 필요 경고", async () => {
    const r = await calcWith("");
    expect(r.status).toBe(200);
    const ev = r.result.multiHouseSurchargeEvaluation;
    expect(ev.surchargeType).toBe("multi_house_2");
    expect(ev.effectiveHouseCount).toBe(2);
    expect((ev.warnings as string[]).filter((w) => w.includes(WARN))).toHaveLength(1);
    expect(r.result.totalTax).toBe(998_178_500); // 61㎡ 값과 같다(면적 미입력 = 불성립)
  });

  it("[MA-6c] 대조 59㎡ → 특례 성립 · 중과 없음 · 경고 없음", async () => {
    const r = await calcWith("59");
    expect(r.status).toBe(200);
    expect(r.result.multiHouseSurchargeEvaluation.surchargeType).toBe("none");
    expect(r.result.multiHouseSurchargeEvaluation.effectiveHouseCount).toBe(1);
    expect(r.result.totalTax).toBe(668_728_500);
    expect(warns(r).filter((w) => w.includes(WARN))).toEqual([]);
  });

  it("[MA-6d] 대조 61㎡ → 산입 · 중과 · 경고 없음", async () => {
    const r = await calcWith("61");
    const ev = r.result.multiHouseSurchargeEvaluation;
    expect(ev.surchargeType).toBe("multi_house_2");
    expect(r.result.totalTax).toBe(998_178_500);
    expect(warns(r).filter((w) => w.includes(WARN))).toEqual([]);
  });
});
