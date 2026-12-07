/**
 * 컴포넌트 anchor — SurchargeHoldingStartLine (P-03-b · MHS2612-MS-16 · MHS2612-MS-24).
 * echo `multiHouseSurchargeEvaluation.holdingStart`를 글로 옮길 뿐이다 — 판정하지 않는다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { SurchargeHoldingStartLine, holdingStartLineApplies } from "@/components/calc/results/surcharge/SurchargeHoldingStartLine";
import { ValuationDetailCards } from "@/components/calc/results/transfer/ValuationDetailCards";
import { HOLDING_START_INHERITANCE_NOTICE } from "@/lib/tax-engine/multi-house-surcharge-holding-start";
import type { MultiHouseSurchargeResult } from "@/lib/tax-engine/types/multi-house-surcharge.types";

afterEach(cleanup);

const ev = (holdingStart: Record<string, unknown> | undefined, warnings: string[] = []) =>
  ({ holdingStart, warnings }) as unknown as MultiHouseSurchargeResult;
const hs = (over: Record<string, unknown> = {}) => ({
  kind: "original_member_house", startDate: "2010-05-01T00:00:00.000Z", rowAcquisitionDate: "2024-01-15T00:00:00.000Z", provision: "12의2", ...over,
});

describe("SurchargeHoldingStartLine", () => {
  it("H-1 12의2 원조합원 — 한시 유예 보유기간 기산일 + 기존주택 취득일", () => {
    render(<SurchargeHoldingStartLine evaluation={ev(hs())} />);
    expect(screen.getByTestId("surcharge-holding-start-text").textContent).toBe("다주택 중과 한시 유예 보유기간 기산일 2010-05-01(기존주택 취득일)");
  });
  it("H-2 구 12호 — 10년 보유 중과 배제의 보유기간 기산일", () => {
    render(<SurchargeHoldingStartLine evaluation={ev(hs({ provision: "12" }))} />);
    expect(screen.getByTestId("surcharge-holding-start-text").textContent).toContain("2020.6.30.까지 10년 보유 중과 배제의 보유기간 기산일 2010-05-01");
  });
  it("H-3 상속 — 상속개시일 + 영 §162①5호 근거 + 확인 필요 줄(echo 경고)", () => {
    render(<SurchargeHoldingStartLine evaluation={ev(hs({ kind: "inheritance", startDate: "2024-01-15" }), [HOLDING_START_INHERITANCE_NOTICE, "무관한 경고"])} />);
    expect(screen.getByTestId("surcharge-holding-start-text").textContent).toMatch(/\(상속개시일\) — .*162/);
    expect(screen.getAllByTestId("surcharge-holding-start-notice").map((n) => n.textContent)).toEqual([HOLDING_START_INHERITANCE_NOTICE]);
  });
  it("H-3b 중과 카드가 이미 그려졌으면(cardShown) 확인 필요 문장은 줄이 다시 그리지 않는다 — 같은 문장 두 번 방지", () => {
    render(<SurchargeHoldingStartLine cardShown evaluation={ev(hs({ kind: "inheritance", startDate: "2024-01-15" }), [HOLDING_START_INHERITANCE_NOTICE])} />);
    expect(screen.getByTestId("surcharge-holding-start-text")).toBeTruthy();
    expect(screen.queryAllByTestId("surcharge-holding-start-notice")).toHaveLength(0);
  });
  it("H-4 echo가 없으면 그리지 않는다(재개발 kind는 P-03-c(MHS2612-MS-20)부터 그린다 — 종전 「그리지 않는다」 단언을 의도적으로 반전, 그 문구는 redev-surcharge-holding-start-ms20.ui.test.tsx)", () => {
    const { container, rerender } = render(<SurchargeHoldingStartLine evaluation={ev(undefined)} />);
    expect(container.innerHTML).toBe("");
    rerender(<SurchargeHoldingStartLine evaluation={ev(hs({ kind: "redev_land_completion" }))} />);
    expect(screen.getByTestId("surcharge-holding-start-text").textContent).toContain("(준공일)");
    rerender(<SurchargeHoldingStartLine evaluation={undefined} />);
    expect(container.innerHTML).toBe("");
    expect(holdingStartLineApplies(ev(hs()))).toBe(true);
  });
  it("H-5 ValuationDetailCards — 다른 카드가 없어도 echo만으로 줄이 열린다(hasAny)", () => {
    render(<ValuationDetailCards result={{ multiHouseSurchargeEvaluation: ev(hs()) }} transferPrice={0} transferGain={0} />);
    expect(screen.getByTestId("surcharge-holding-start-line")).toBeTruthy();
  });
});
