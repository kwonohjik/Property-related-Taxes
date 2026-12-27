/**
 * anchor — 다주택 중과 리뷰 후속: 토지 · 건물 · 상업용 · 일반건물 양도에 남은 「양도 주택 배제 사실」(`sellingHouseExclusion`).
 *
 * ④는 주택 계열(`isHousingLike`)이 아닌 자산의 명부(양도 행 포함)를 싣지 않고 화면에도 그 칸이 없는데, ⑧만 남은 값을 요구해
 * 고칠 곳이 없는 차단이 됐다. ⑧도 같은 술어를 쓴다.
 */
import { describe, it, expect } from "vitest";
import { mkForm, row } from "../api/_helpers/sr1225-card-only-forms";
import type { Obj } from "../api/_helpers/sr1225-card-only-forms";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

/** 남은 값 — 기간 · 날짜 · 지위를 비운 선언들 */
const LEFTOVER: Obj = {
  isEmployeeHousing: true,
  isDayCareCenter: true,
  isCoInherited: true,
  isUnavoidableReason: true,
  longTermRental: { isLongTermRental: true },
  taxIncentiveRental: { isTaxIncentiveRental: true },
  smallNewHouseDeclared: true,
};

const formOf = (assets: Obj[]) =>
  mkForm({ houses: [row("h1"), row("h2")], assets, form: { sellingHouseExclusion: LEFTOVER } });
const asset = (assetKind: string, over: Obj = {}): Obj => ({ ...makeDefaultAsset(1), assetKind, acquisitionDate: "2015-01-01", ...over });
const sellingIssues = (assets: Obj[]) =>
  [0, 1, 2, 3]
    .flatMap((step) => collectStepIssues(step, formOf(assets)))
    .filter((i) => String(i.field ?? "").startsWith("sellingHouseExclusion") || i.message.includes("양도 주택"));

describe("주택 계열이 아닌 자산 양도 — 남은 양도 주택 배제 사실은 ⑧이 요구하지 않는다", () => {
  it.each(["land", "building", "commercial_building", "general_building"])("%s", (kind) => {
    expect(sellingIssues([asset(kind)])).toEqual([]);
    const body = JSON.parse(JSON.stringify(buildTransferTaxRequestBody(formOf([asset(kind, { actualSalePrice: "1500000000" })])))) as {
      houses?: unknown;
    };
    expect(body.houses, "④ — 명부를 싣지 않는다").toBeUndefined();
  });

  it.each(["housing", "redevelopment_apt"])("대조 — %s 양도는 종전대로 막는다", (kind) => {
    expect(sellingIssues([asset(kind)]).length).toBeGreaterThan(0);
  });

  it("대조 — 첫 자산이 토지여도 함께 양도하는 주택이 있으면 막는다(세대 기준 자산)", () => {
    const assets = [asset("land", { assetId: "a1" }), asset("housing", { assetId: "a2" })];
    expect(sellingIssues(assets).length).toBeGreaterThan(0);
  });
});
