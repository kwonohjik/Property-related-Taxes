/**
 * anchor — 재개발 환산(§166③)의 §164⑦ 산식 **괄호 단서**(§164⑧ 준용) 구간 차단.
 *
 * 취득당시와 최초공시당시의 기준시가 합계가 같으면 비율이 1이 되어 최초공시 주택가격이 그대로 취득당시 가액이 된다.
 * 일반 주택(`phd-164-8-proviso-gate.anchor.test.ts` A11)은 이 구간을 막는데 재개발 경로만 빠져 있었다.
 * 시료 = 교재 사례 44(보광동): 두 합계 122,190,400 · 단서 적용 85,034,988 ↔ 종전 86,000,000(총 납부세액 477,404 과소).
 */
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, it, expect, vi } from "vitest";
import { RedevelopmentValuationSection } from "@/components/calc/transfer/RedevelopmentValuationSection";
import { validateRedevelopmentAsset } from "@/lib/calc/transfer-tax-validate-redev";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const PROVISO = /§164⑧을 준용/;

/** 사례 44 — 두 합계가 같다(1,400,000 × 83.2 + 5,710,400) */
function case44(over: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(1),
    assetKind: "redevelopment_apt",
    acquisitionCause: "purchase",
    acquisitionDate: "2005-04-09",
    useEstimatedAcquisition: true,
    redevSubject: "apt",
    redevOriginalAssetType: "housing",
    redevSettlementDirection: "pay",
    redevApprovalDate: "2009-10-23",
    redevRightsValue: "219,218,500",
    redevSettlementAmount: "92,781,500",
    redevPreApprovalExpenses: "0",
    redevManagementDisposalHousingPrice: "132,000,000",
    redevFirstDisclosureDate: "2005-04-30",
    redevFirstDisclosureHousingPrice: "86,000,000",
    redevLandArea: "83.2",
    redevLandPricePerSqmAtAcq: "1,400,000",
    redevLandPricePerSqmAtFirst: "1,400,000",
    redevBuildingStdPriceAtAcq: "5,710,400",
    redevBuildingStdPriceAtFirst: "5,710,400",
    ...over,
  };
}
const V = (a: AssetForm) => validateRedevelopmentAsset(a, "자산 1");
const show = (a: AssetForm) => render(<RedevelopmentValuationSection asset={a} onChange={vi.fn()} />);

describe("재개발 §164⑦ 괄호 단서 — ⑧ 차단", () => {
  it("합계가 같고 최초공시가 취득 연도 안이면 막는다", () => {
    expect(V(case44())).toMatch(PROVISO);
  });

  it("최초공시가 취득 다음 연도 말일 이전이어도 막는다", () => {
    expect(V(case44({ acquisitionDate: "2004-11-01" }))).toMatch(PROVISO);
  });

  it("입주권 양도도 같다", () => {
    expect(V(case44({ assetKind: "right_to_move_in", redevSubject: "right" }))).toMatch(PROVISO);
  });

  it("이월과세는 당초 증여자 취득일로 판정한다", () => {
    const base = case44();
    const carry = (donorAcquisitionDate: string) =>
      case44({
        acquisitionCause: "carryover_gift",
        acquisitionDate: "2008-06-01",
        carryover: { ...base.carryover!, giftRegistryDate: "2008-06-01", donorAcquisitionDate, useEstimatedAcquisition: true },
      });
    expect(V(carry("2005-04-09"))).toMatch(PROVISO);
    expect(V(carry("2003-02-01")) ?? "").not.toMatch(PROVISO);
  });

  it("합계가 다르면 막지 않는다", () => {
    expect(V(case44({ redevLandPricePerSqmAtAcq: "1,200,000" }))).toBeNull();
    expect(V(case44({ redevBuildingStdPriceAtAcq: "6,507,200" }))).toBeNull();
  });

  it("합계가 같아도 최초공시가 취득 다음 연도 말일 뒤면 막지 않는다 — 비율 1이 법령이 정한 값(시행규칙 §80①2호)", () => {
    expect(V(case44({ acquisitionDate: "2003-02-01" }))).toBeNull();
  });
});

describe("재개발 §164⑦ 괄호 단서 — 안내대로 하면 풀린다", () => {
  it("최초공시일을 비우고 취득당시 주택가격을 직접 넣으면 통과한다 — 가려진 칸에 남은 값이 다시 막지 않는다", () => {
    expect(V(case44({ redevFirstDisclosureDate: "", redevAcquisitionHousingPrice: "85,034,988" }))).toBeNull();
  });

  it("최초공시일만 비우면 취득당시 주택가격을 요구한다", () => {
    expect(V(case44({ redevFirstDisclosureDate: "" }))).toMatch(/취득당시 .*공시가격을 입력하세요/);
  });

  it("합계가 다른 값이 남아 있으면 종전대로 최초공시일을 요구한다", () => {
    expect(
      V(case44({ redevFirstDisclosureDate: "", redevAcquisitionHousingPrice: "85,034,988", redevLandPricePerSqmAtAcq: "1,200,000" })),
    ).toContain("최초공시일도 입력하세요");
  });
});

describe("재개발 §164⑦ 괄호 단서 — ⑤ 화면 안내", () => {
  it("환산취득가 미리보기 대신 안내를 보여준다", () => {
    show(case44());
    expect(screen.getByTestId("redev-phd-same-sum-notice").textContent).toMatch(PROVISO);
    // 종전에 찍던 잘못된 환산취득가(219,218,500 × 86,000,000 ÷ 132,000,000)
    expect(screen.queryByText(/142,824,174/)).toBeNull();
  });

  it("합계가 다르면 안내가 없고 미리보기가 나온다", () => {
    show(case44({ redevLandPricePerSqmAtAcq: "1,200,000" }));
    expect(screen.queryByTestId("redev-phd-same-sum-notice")).toBeNull();
    expect(screen.getByText("환산취득가 미리보기")).toBeTruthy();
  });

  it("최초공시일을 비우고 직접 넣으면 그 값으로 미리보기가 나온다", () => {
    show(case44({ redevFirstDisclosureDate: "", redevAcquisitionHousingPrice: "85,034,988" }));
    expect(screen.queryByTestId("redev-phd-same-sum-notice")).toBeNull();
    expect(screen.getByText(/141,221,534/)).toBeTruthy();
  });
});
