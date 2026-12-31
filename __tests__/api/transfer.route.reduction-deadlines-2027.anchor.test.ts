/**
 * 조특법 감면 기한 연장(법률 제22152호, 2026.12.22. 공포) — 폼 → ④ → ⑫ → route 응답 (계획서 transfer-2027-amendment §4.4 R-1·R-2, PR-2)
 *
 * 토지 20억(취득 4억 · 2012-01-01 취득 — 2026-12-31에 보유 15년 · 고시 2025년). 2027.1.1. 이후 양도도 2026.12.31. 양도와 세액이 같다 — 감면율·한도는 바뀌지 않았다.
 *
 * | # | 사례 | 감면 | 총부담(지방소득세·농어촌특별세 포함) |
 * |---|---|---:|---:|
 * | R-1 | §77 현금보상 20억 | 65,540,250 | 421,642,275 |
 * | R-2 | §77의2 현금 10억 + 대토 10억 | 87,582,496 | 401,804,253 |
 * | — | 2029-01-01 양도(기한 경과) | 0 | 480,628,500 |
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { getStandaloneDefault } from "@/components/calc/transfer/UnifiedReductionPanel-defaults";

const NOTICE = "2025-06-01";
const cash = { ...getStandaloneDefault("public_expropriation"), expropriationCash: "2000000000", expropriationApprovalDate: NOTICE };
const swap = { ...getStandaloneDefault("replacement_land_comp"), rlCashComp: "1000000000", rlLandComp: "1000000000" };

async function calc(transferDate: string, reduction: object) {
  const asset = {
    ...makeDefaultAsset(1),
    assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2012-01-01", transferCause: "public_expropriation", expropriationNoticeDate: NOTICE,
    actualSalePrice: "2000000000", fixedAcquisitionPrice: "400000000", acquisitionArea: "100", transferArea: "100", reductions: [reduction],
  } as unknown as AssetForm;
  const form = {
    ...createDefaultTransferFormData(), transferDate, filingDate: transferDate, contractTotalPrice: "2000000000", bundledSaleMode: "actual", assets: [asset],
  } as TransferFormData;
  const res = await SINGLE(new NextRequest("http://l/api", { method: "POST", body: JSON.stringify(buildTransferTaxRequestBody(form)) }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 600)).toBe(200);
  const r = json.data.result;
  return { reduction: r.reductionAmount, total: r.totalTax, notices: (r.lawChangeNotices ?? []).map((n: { id: string }) => n.id), r };
}

describe("R-1 §77 공익수용 — 양도기한 2028.12.31.", () => {
  // 2027.1.1.부터는 감면액의 10%를 지방소득세에서 빼지 않는다(지특법 §167의2 적용기한) — 총부담이 6,554,025원 늘어난다.
  it.each([["2026-12-31", 421_642_275], ["2027-01-01", 428_196_300], ["2028-12-31", 428_196_300]] as const)("%s 양도 → 감면 65,540,250 · 총부담 %i", async (d, total) => {
    const o = await calc(d, cash);
    expect(o.reduction).toBe(65_540_250);
    expect(o.total).toBe(total);
    // 감면이 걸린 2027년 이후 양도 — 지방소득세 감면 기한(2026.12.31.) 고지가 함께 나간다
    expect(o.notices.includes("local_tax_reduction")).toBe(d >= "2027-01-01");
  });
  it("2029-01-01 양도 → 감면 0 · 총부담 480,628,500", async () => {
    const o = await calc("2029-01-01", cash);
    expect(o.reduction).toBe(0);
    expect(o.total).toBe(480_628_500);
    expect(JSON.stringify(o.r)).toContain("감면 기한(2028.12.31.)을 지났습니다");
  });
});

describe("R-2 §77의2 대토보상 — 양도기한 2028.12.31.", () => {
  it.each([["2026-12-31", 401_804_253], ["2027-01-01", 410_562_503], ["2028-12-31", 410_562_503]] as const)("%s 양도 → 감면 87,582,496 · 총부담 %i", async (d, total) => {
    const o = await calc(d, swap);
    expect(o.reduction).toBe(87_582_496);
    expect(o.total).toBe(total);
  });
  it("2029-01-01 양도 → 감면 0 · 총부담 480,628,500", async () => {
    const o = await calc("2029-01-01", swap);
    expect(o.reduction).toBe(0);
    expect(o.total).toBe(480_628_500);
  });
});
