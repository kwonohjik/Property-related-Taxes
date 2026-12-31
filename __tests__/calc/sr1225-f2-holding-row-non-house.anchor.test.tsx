/**
 * @vitest-environment jsdom
 *
 * SR1225-56 — 다주택 중과 판정 메뉴의 보유 행 「상가 · 토지 등 출자」 원조합원을 상가로 확정해 위기 취득 특례를 막던 결함(결정 Q-33).
 * 그 선택지는 토지 출자일 수도 있다 — 집행기준 104-0-9를 확정하지 않고 특례를 유지하며 「양도 예정 주택으로 바꿔 판정」 확인 필요를 낸다.
 * 표(⑤ 줄)는 보유기간 기산 문장만 그렸다 — 취득 경위 문장 · W3 · 새 고지를 함께 그린다(같은 세대 상속 행도 사유가 표에 없었다).
 *
 * 수정 전 관측(계획서 F §3.4 · probe 06 — 양도 2026-11-02 · 2주택): 보유 행 완공 2011-06-01 · 인가 2008-05-01 · 빈칸 · 2010-05-01 셋 다 「2주택 중과 (간이)」.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/law-article-modal", () => ({ LawArticleModal: ({ label }: { label: string }) => <span>{label}</span> }));
import { NextRequest } from "next/server";
import { render, cleanup, screen } from "@testing-library/react";
import { MultiHouseSurchargeResultView } from "@/components/calc/results/MultiHouseSurchargeResultView";
import { POST as JUDGE } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import { makeHouse } from "./one-house-rulings/harness";

afterEach(cleanup);
type J = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const mk = (over: J): J => {
  const f = createInitialOneHouseJudgmentForm() as J;
  return {
    ...f, isOneHousehold: true, transferDate: "2026-11-02", contractTotalPrice: "900000000",
    assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2005-01-01", regionCode: "1168010100", standardPriceAtTransfer: "700000000", residenceInputMode: "direct", residencePeriods: [] }],
    houses: [makeHouse("a", { regionCode: "1165010100", officialPrice: "800000000", acquisitionDate: "2011-06-01", acquisitionOrigin: "general", ...over } as never)],
    presaleRights: [],
  };
};
async function judgeAndRender(f: J) {
  const body = buildMultiHouseSurchargeApiBody(f) as J;
  const res = await JUDGE(new NextRequest("http://localhost/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
  const d = ((await res.json()) as J).data;
  expect(res.status).toBe(200);
  render(<MultiHouseSurchargeResultView result={d} formHouses={f.houses} formRights={f.presaleRights} sellingStdPrice="700000000" />);
  const row = d.rows.houses.find((r: J) => r.houseId === "a").result;
  return { body, row, cell: screen.getByTestId("surcharge-cell-ifSold-a").textContent ?? "" };
}
const UNSPECIFIED = "양도 예정 주택으로 바꿔 판정하세요(확인 필요)";

describe("SR1225-56 보유 행 「상가 · 토지 등 출자」 — 상가로 확정하지 않는다(결정 Q-33)", () => {
  it.each([["2008-05-01"], [""], ["2010-05-01"]])("F2-56: 인가일 「%s」 → 세율 가산 없음 + 확인 필요가 표에 나온다", async (approval) => {
    const { body, row, cell } = await judgeAndRender(mk({ acquisitionOrigin: "original_member_non_house", rightAcquisitionDate: approval }));
    expect(body.property.houses.find((h: J) => h.id === "a").originalMemberContributionUnspecified).toBe(true);
    expect(row.crisisOriginBar).toBeUndefined();
    expect(row.rateSurchargeStatutoryExcluded).toBe(true);
    expect(cell).toContain("세율 가산 없음");
    expect(cell).toContain(UNSPECIFIED);
  });
  it("F2-56-2: 보유 행 같은 세대 상속 2011 — 결론 같음(중과), 사유가 표에 나온다", async () => {
    const { row, cell } = await judgeAndRender(mk({ isInherited: true, inheritedDate: "2011-06-01", decedentSameHouseholdAtInheritance: true, inheritedDecedentSameHousehold: "yes" }));
    expect(row.crisisOriginBar).toMatchObject({ kind: "same_household_inheritance" });
    expect(cell).toContain("같은 세대원(피상속인)으로부터 상속받은 주택이라");
  });
});
