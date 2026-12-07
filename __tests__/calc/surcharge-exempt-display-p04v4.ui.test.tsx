/**
 * anchor(⑦) — P-04-V4 (나, 사용자 결정): 전액 비과세 결과에서는 「2주택 중과」 표지와 MS-10 설명을 숨기고 「비과세라 중과는 세액에 영향 없음」으로 바꾼다.
 *
 * 시료 10-8: 동거봉양 합가 2018-06-01 · 요양급여(care_benefit) · 양도 2019-02-12 — 1세대1주택 비과세(§155④3호 · 전액) · 응답의 중과 결론은 `multi_house_2` 그대로
 * (route 동작은 `surcharge-old-clauses-p04-route.anchor.test.ts` 10-8m이 고정한다). 바뀌는 것은 화면 표시뿐이다 — 세액·엔진 결론·응답 필드는 그대로.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { MultiHouseSurchargeResultView } from "@/components/calc/results/MultiHouseSurchargeResultView";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { OLD_CLAUSE_5_CARE_BENEFIT_NOTICE } from "@/lib/tax-engine/multi-house-surcharge-deemed-exclusion";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";

vi.mock("@/components/ui/law-article-modal", () => ({ LawArticleModal: ({ label }: { label: string }) => <span>{label}</span> }));
afterEach(cleanup);

const menuCase = (age: string, transferDate: string, taxable = false): RulingCase =>
  ({
    id: "P04v4", docNo: "", docDate: "", basis: "current", today: "2026-10-11", summary: "", bucket: "match",
    form: {
      isOneHousehold: true, transferDate, contractTotalPrice: taxable ? "1500000000" : "500000000",
      parentalCareMergeDate: taxable ? "2019-06-01" : "2018-06-01", parentalCareParentAge: age, isFirstTransferredInMerge: true,
      asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: "1168010100", residencePeriodMonthsAsset: "0" },
      houses: [{ id: "parent", regionCode: "1165010100", officialPrice: "300000000", acquisitionDate: "2012-01-01", mergeOrigin: "counterpart_side" }],
    } as never,
  }) as RulingCase;

async function show(age: string, transferDate: string, taxable = false) {
  const f = buildCaseForm(menuCase(age, transferDate, taxable));
  const res = await POST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(buildMultiHouseSurchargeApiBody(f)),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  const result = json.data as MultiHouseSurchargeJudgmentResponse;
  render(<MultiHouseSurchargeResultView result={result} formHouses={f.houses} formRights={f.presaleRights} sellingStdPrice={f.assets[0].standardPriceAtTransfer} />);
  return result;
}

describe("P-04-V4 (나) 전액 비과세 결과의 중과 표지", () => {
  it("[V4-1] 10-8 전액 비과세 — 응답은 2주택 중과·MS-10 설명 1건 그대로 / 화면은 「비과세라 중과는 세액에 영향 없음」 · emerald · 설명 숨김", async () => {
    const r = await show("care_benefit", "2019-02-12");
    expect(r.exemption.judgment.isExempt).toBe(true);
    expect(r.headline!.result.surchargeType).toBe("multi_house_2"); // 엔진 결론 불변
    expect(r.headline!.narrative.checks.filter((c) => c === OLD_CLAUSE_5_CARE_BENEFIT_NOTICE)).toHaveLength(1); // 응답 불변 — 표시에서만 숨긴다
    expect(screen.getByTestId("surcharge-conclusion-label").textContent).toBe("비과세라 중과는 세액에 영향 없음");
    expect(screen.getByTestId("surcharge-conclusion-exempt-note").textContent).toContain("판정 순서·세율 영향은 비과세가 아닐 때의 결론"); // 세율 영향 카드(중과 세율 줄)도 덮는다
    expect((screen.getByTestId("surcharge-conclusion").firstElementChild as HTMLElement).className).toContain("border-emerald-200");
    expect(document.body.textContent).not.toContain("요양급여를 받는 60세 미만 갈래가 없어");
  });

  it("[V4-1 짝] 2021-06-01 · 합가 2019-06-01 · 15억(과세 · 10-3m 시료) — 표지 「2주택 중과」 · rose · MS-10 설명 그대로 보인다", async () => {
    const r = await show("care_benefit", "2021-06-01", true);
    expect(r.exemption.judgment.isExempt).toBe(false);
    expect(screen.getByTestId("surcharge-conclusion-label").textContent).toBe("2주택 중과");
    expect(screen.queryByTestId("surcharge-conclusion-exempt-note")).toBeNull();
    expect((screen.getByTestId("surcharge-conclusion").firstElementChild as HTMLElement).className).toContain("border-rose-200");
    expect(r.headline!.narrative.checks.some((c) => c === OLD_CLAUSE_5_CARE_BENEFIT_NOTICE)).toBe(true);
    expect(document.body.textContent).toContain("요양급여를 받는 60세 미만 갈래가 없어");
  });
});
