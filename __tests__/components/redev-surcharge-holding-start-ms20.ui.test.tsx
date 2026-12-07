/** @vitest-environment jsdom */
/**
 * 컴포넌트 anchor — 재개발 완공APT 12의2 기산·위기 취득 판정일 화면 (P-03-c · MHS2612-MS-20).
 *
 * 준공일 hint 두 갈래 · #12 토글 title/description · 날짜별 기산 대비표(`RedevHoldingStartMapNotice`) · 결과 줄(`SurchargeHoldingStartLine` 재개발 kind +
 * 위기 취득 판정일 줄) · 계산기 중과 카드 위기 취득 구절 · R20-V1 결과뷰 통합(재개발 결과에는 중과 카드가 없어 줄·고지가 카드 조건문 밖에서 그려져야 한다).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { RedevelopmentBlock } from "@/components/calc/transfer/RedevelopmentBlock";
import { RedevHoldingStartMapNotice } from "@/components/calc/transfer/RedevHoldingStartMapNotice";
import { SurchargeHoldingStartLine, holdingStartLineApplies } from "@/components/calc/results/surcharge/SurchargeHoldingStartLine";
import { MultiHouseSurchargeDetailCard } from "@/components/calc/MultiHouseSurchargeDetailCard";
import { TransferTaxResultView } from "@/components/calc/results/TransferTaxResultView";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { MultiHouseSurchargeResult } from "@/lib/tax-engine/types/multi-house-surcharge.types";
import { run } from "../calc/_helpers/redev-surcharge-engine";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/transfer-tax",
}));

afterEach(cleanup);

const text = (c: HTMLElement) => c.textContent ?? "";
function apt(o: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(1),
    assetKind: "redevelopment_apt",
    redevSubject: "apt",
    acquisitionDate: "2010-03-01",
    redevApprovalDate: "2017-06-01",
    redevSettlementDirection: "pay",
    redevOriginalAssetType: "land",
    redevIsSuccessorMember: "no",
    redevCompletionDate: "2024-06-01",
    ...o,
  };
}
const HH = { redevHouseholdBuildingCarryover: "yes", redevHouseholdBuildingAcquisitionDate: "2005-05-01" } as Partial<AssetForm>;

describe("준공일 FieldCard hint — #12 분기 (O-39)", () => {
  it("#12 아님 — 비과세 보유·다주택 중과 한시 유예·위기 취득 판정을 준공일부터 · 장특은 따로 · 「판정을 받는 경우 필수」는 사라졌다", () => {
    const { container } = render(<RedevelopmentBlock asset={apt()} onChange={() => {}} isOneHouseSingle={true} />);
    expect(text(container)).toContain("비과세 보유·「취득 당시」 조정대상지역·다주택 중과 한시 유예·단기세율·위기 취득 판정을 이 날부터 셉니다. 장기보유특별공제는 이와 따로 기존건물분·청산금 납부분으로 나눠 셉니다.");
    expect(text(container)).not.toContain("판정을 받는 경우 필수");
    expect(text(container)).not.toContain("토지 취득일부터입니다"); // 종전 문구 회귀 방지(사실 아님 — 영 §166⑤2호가목)
  });
  it("150자 가드 — MS-20 hint·description·title 문장은 한 요소 안에서 150자 이하(MHS2612-MS-20)", () => {
    const keys = ["다주택 중과 한시 유예", "위기 취득"];
    for (const o of [{}, HH, { redevIsSuccessorMember: "yes" as const, redevOriginalAssetType: "housing" as const }]) {
      const { container, unmount } = render(<RedevelopmentBlock asset={apt(o)} onChange={() => {}} isOneHouseSingle={true} />);
      const leaves = Array.from(container.querySelectorAll("*")).filter((el) => el.children.length === 0 && keys.some((k) => (el.textContent ?? "").includes(k)));
      expect(leaves.length).toBeGreaterThan(0);
      for (const el of leaves) expect((el.textContent ?? "").length, el.textContent ?? "").toBeLessThanOrEqual(150);
      unmount();
    }
  });
  it("#12 적용 — 비과세 보유·다주택 중과 한시 유예 보유는 세대원 건물 취득일부터", () => {
    const { container } = render(<RedevelopmentBlock asset={apt(HH)} onChange={() => {}} isOneHouseSingle={true} />);
    expect(text(container)).toContain("「취득 당시」 조정대상지역·단기세율·위기 취득 판정은 이 날부터, 비과세 보유·다주택 중과 한시 유예 보유는 세대원 건물 취득일부터 셉니다.");
  });
  it("#12 토글 title·description·건물 취득일 hint에 다주택 중과 한시 유예가 들어갔다(「비과세만」 문구 제거)", () => {
    const { container } = render(<RedevelopmentBlock asset={apt(HH)} onChange={() => {}} isOneHouseSingle={true} />);
    const t = text(container);
    expect(t).toContain("(비과세 보유·거주 · 다주택 중과 한시 유예 보유 통산)");
    expect(t).toContain("다주택 중과 한시 유예 보유(세대 단위 적용 — 정면 해석례 없음)를 그 건물 취득일부터 통산합니다. 장기보유특별공제는 통산하지 않습니다.");
    expect(t).toContain("비과세 보유기간과 다주택 중과 한시 유예 보유 2년을 사용승인일 대신 이 날부터 셉니다.");
    expect(t).not.toContain("비과세 보유·거주 통산");
  });
  it("승계조합원 준공일 hint·목록에 다주택 중과 한시 유예·위기 취득 판정이 들어갔다", () => {
    const { container } = render(
      <RedevelopmentBlock asset={apt({ redevIsSuccessorMember: "yes", redevOriginalAssetType: "housing" })} onChange={() => {}} isOneHouseSingle={true} />,
    );
    expect(text(container)).toContain("장기보유특별공제·세율의 기산일이며, 다주택 중과 한시 유예 보유 2년과 위기 취득 특례 판정도 이 날을 기준으로 합니다.");
    expect(text(container)).toContain("다주택 중과 한시 유예 보유 2년·위기 취득 특례(2009.3.16.~2012.12.31. 취득) 판정일 = 준공일");
  });
});

describe("RedevHoldingStartMapNotice — 여섯 줄 (단기세율 줄은 P-03-g · O-38)", () => {
  const ids = ["lthd", "exemption", "atAcq", "surcharge2y", "shortRate", "crisis"];
  it("토지 출자 — 여섯 줄 · 단기세율 줄은 준공일부터(#12여도 같다 — O-48)", () => {
    const { container } = render(<RedevHoldingStartMapNotice asset={apt()} />);
    expect(screen.getByTestId("redev-holding-start-map")).toBeTruthy();
    for (const id of ids) expect(screen.getByTestId(`redev-holding-map-${id}`)).toBeTruthy();
    expect(text(screen.getByTestId("redev-holding-map-shortRate"))).toContain("단기세율(소득세법 §104②) 보유(1년 미만·2년 미만) — 준공일부터 (2024-06-01)");
    expect(text(container)).toContain("단기세율");
    cleanup();
    render(<RedevHoldingStartMapNotice asset={apt(HH)} />);
    expect(text(screen.getByTestId("redev-holding-map-shortRate"))).toContain("준공일부터 (2024-06-01)");
  });
  it("[MHS2612-MS-20] 상속(피상속인 취득일 입력)·이월과세 토지 출자 — 엔진이 준공일로 덮지 않으므로 「준공일부터」를 말하지 않고 확인 필요(O-51)", () => {
    for (const o of [{ acquisitionCause: "inheritance", decedentAcquisitionDate: "1980-01-01" }, { acquisitionCause: "carryover_gift" }] as Partial<AssetForm>[]) {
      const { unmount } = render(<RedevHoldingStartMapNotice asset={apt(o)} />);
      const line = text(screen.getByTestId("redev-holding-map-shortRate"));
      expect(line).not.toContain("준공일부터");
      expect(line).toContain("확인 필요");
      unmount();
      const hint = render(<RedevelopmentBlock asset={apt(o)} onChange={() => {}} isOneHouseSingle={true} />);
      expect(text(hint.container)).not.toContain("위기 취득 판정을 이 날부터 셉니다. 장기보유특별공제는 이와 따로 기존건물분");
      expect(text(hint.container)).toContain("단기세율 보유는 상속·이월과세 단서가 먼저입니다");
      hint.unmount();
    }
    // 수유자·피상속인 취득일 없음은 엔진도 준공일로 센다
    render(<RedevHoldingStartMapNotice asset={apt({ acquisitionCause: "inheritance", decedentAcquisitionDate: "1980-01-01", nonHeirBequest: true })} />);
    expect(text(screen.getByTestId("redev-holding-map-shortRate"))).toContain("준공일부터");
  });
  it("입력된 날짜만 줄 끝에 덧붙인다 · #12면 12의2 줄이 세대원 건물 취득일 + 해석례 없음 fine-print", () => {
    render(<RedevHoldingStartMapNotice asset={apt(HH)} />);
    expect(text(screen.getByTestId("redev-holding-map-surcharge2y"))).toContain("세대원 건물 취득일부터 (2005-05-01) · 세대 단위 적용은 정면 해석례가 없습니다.");
    expect(text(screen.getByTestId("redev-holding-map-atAcq"))).toContain("준공일 (2024-06-01)");
    expect(text(screen.getByTestId("redev-holding-map-lthd"))).toContain("(2010-03-01 · 2017-06-01)");
  });
  it("준공일 비움 — 날짜 덧붙임 없음 · 토지 출자가 아니면(주택 출자·승계) 카드 자체가 없다", () => {
    render(<RedevHoldingStartMapNotice asset={apt({ redevCompletionDate: "" })} />);
    expect(text(screen.getByTestId("redev-holding-map-crisis"))).not.toMatch(/\(\d{4}-/);
    cleanup();
    for (const o of [{ redevOriginalAssetType: "housing" as const }, { redevIsSuccessorMember: "yes" as const }]) {
      const { container, unmount } = render(<RedevHoldingStartMapNotice asset={apt(o)} />);
      expect(container.innerHTML).toBe("");
      unmount();
    }
  });
});

describe("SurchargeHoldingStartLine — 재개발 kind (MHS2612-MS-20)", () => {
  const ev = (o: Record<string, unknown>) => ({ warnings: [], ...o }) as unknown as MultiHouseSurchargeResult;
  const hs = (over: Record<string, unknown> = {}) => ({ kind: "redev_land_completion", startDate: "2024-06-01T00:00:00.000Z", rowAcquisitionDate: "2010-03-01T00:00:00.000Z", provision: "12의2", ...over });
  it("승계 — 준공일 줄 · 토지 출자 — 장특 보유는 따로(둘째 문장) · 중과 장특 배제면 배제 라벨", () => {
    const { rerender } = render(<SurchargeHoldingStartLine evaluation={ev({ holdingStart: hs({ kind: "redev_successor_completion" }) })} />);
    expect(text(screen.getByTestId("surcharge-holding-start-text"))).toBe("다주택 중과 한시 유예 보유기간 기산일 2024-06-01(준공일)");
    rerender(<SurchargeHoldingStartLine evaluation={ev({ holdingStart: hs() })} />);
    expect(text(screen.getByTestId("surcharge-holding-start-text"))).toContain("2024-06-01(준공일) — 장기보유특별공제의 보유기간은 이와 따로 기존건물분·청산금 납부분으로 나눠 셉니다.");
    rerender(<SurchargeHoldingStartLine evaluation={ev({ holdingStart: hs() })} lthdExclusionReason="multi_house_surcharge" />);
    expect(text(screen.getByTestId("surcharge-holding-start-text"))).toContain("조정대상지역 다주택 중과 대상 — 장기보유특별공제 배제");
    expect(text(screen.getByTestId("surcharge-holding-start-text"))).not.toContain("따로");
  });
  it("#12 — 괄호는 세대원 건물 취득일", () => {
    render(<SurchargeHoldingStartLine evaluation={ev({ holdingStart: hs({ kind: "redev_land_household_building", startDate: "2005-05-01T00:00:00.000Z" }) })} />);
    expect(text(screen.getByTestId("surcharge-holding-start-text"))).toContain("2005-05-01(세대원 건물 취득일)");
  });
  it("위기 취득 판정일 줄 — 배제됐으면 applied · 아니고 행 취득일이 창 안이면 not-applied · 둘 다 아니면 그리지 않는다", () => {
    const crisis = (o: Record<string, unknown>) => ({ kind: "redev_land_completion", date: "2024-06-01", rowAcquisitionDate: "2010-03-01", rowAcquisitionInWindow: true, excluded: false, ...o });
    const { rerender, container } = render(<SurchargeHoldingStartLine evaluation={ev({ crisisAcquisition: crisis({ excluded: true }) })} />);
    expect(text(screen.getByTestId("surcharge-crisis-redev-applied"))).toBe("위기 취득 특례(2009.3.16.~2012.12.31. 취득) 판정일 2024-06-01(재개발 신축주택 준공일) — 다주택 중과세율 대신 기본세율을 적용했습니다.");
    rerender(<SurchargeHoldingStartLine evaluation={ev({ crisisAcquisition: crisis({}) })} />);
    expect(text(screen.getByTestId("surcharge-crisis-redev-not-applied"))).toBe("위기 취득 특례(2009.3.16.~2012.12.31. 취득)는 신축주택 취득시기인 준공일 2024-06-01로 판정해 적용하지 않았습니다.");
    rerender(<SurchargeHoldingStartLine evaluation={ev({ crisisAcquisition: crisis({ rowAcquisitionInWindow: false }) })} />);
    expect(container.querySelector('[data-testid^="surcharge-crisis-redev"]')).toBeNull();
    // original_member_house는 계산기 중과 카드가 그리므로 이 줄이 그리지 않는다(같은 사실 두 곳 금지)
    rerender(<SurchargeHoldingStartLine evaluation={ev({ crisisAcquisition: crisis({ kind: "original_member_house", excluded: true }) })} />);
    expect(container.innerHTML).toBe("");
    expect(holdingStartLineApplies(ev({ crisisAcquisition: crisis({ kind: "original_member_house" }) }))).toBe(false);
    expect(holdingStartLineApplies(ev({ crisisAcquisition: crisis({}) }))).toBe(true);
  });
  it("MHS2612-MS-20 보완 — not-applied 줄은 중과 대상(none 아님 · 유예 아님)일 때만 · 그릴 줄이 없으면 래퍼도 없다", () => {
    const crisis = { kind: "redev_land_completion", date: "2024-06-01", rowAcquisitionDate: "2010-03-01", rowAcquisitionInWindow: true, excluded: false };
    const none = ev({ crisisAcquisition: crisis, surchargeType: "none", isSurchargeSuspended: false });
    const suspended = ev({ crisisAcquisition: crisis, surchargeType: "multi_house_3plus", isSurchargeSuspended: true });
    const target = ev({ crisisAcquisition: crisis, surchargeType: "multi_house_3plus", isSurchargeSuspended: false });
    const outsideWindow = ev({ crisisAcquisition: { ...crisis, rowAcquisitionInWindow: false }, surchargeType: "multi_house_3plus", isSurchargeSuspended: false });
    for (const e of [none, suspended, outsideWindow]) {
      expect(holdingStartLineApplies(e)).toBe(false);
      const { container, unmount } = render(<SurchargeHoldingStartLine evaluation={e} />);
      expect(container.innerHTML).toBe("");
      unmount();
    }
    expect(holdingStartLineApplies(target)).toBe(true);
    render(<SurchargeHoldingStartLine evaluation={target} />);
    expect(screen.getByTestId("surcharge-crisis-redev-not-applied")).toBeTruthy();
  });
});

describe("계산기 중과 카드 — 위기 취득 판정일 구절 (original_member_house 갈래만)", () => {
  const detail = (crisisAcquisition?: Record<string, unknown>) =>
    ({
      effectiveHouseCount: 3, rawHouseCount: 3, excludedHouses: [], exclusionReasons: [], isRegulatedAtTransfer: true, warnings: [],
      rateSurchargeStatutoryExcluded: true, crisisAcquisition,
    }) as never;
  it("블록 모델 — 「판정일 2010-05-01(헐기 전 종전주택 취득일)이 2009.3.16~2012.12.31」", () => {
    const { container } = render(<MultiHouseSurchargeDetailCard detail={detail({ kind: "original_member_house", date: "2010-05-01", rowAcquisitionDate: "2024-01-15", rowAcquisitionInWindow: false, excluded: true })} />);
    expect(text(container)).toContain("판정일 2010-05-01(헐기 전 종전주택 취득일)이 2009.3.16~2012.12.31 — 다주택");
    expect(text(container)).not.toContain("양도주택 취득일이 2009.3.16");
  });
  it("echo 없음 — 종전 문구 그대로(불변)", () => {
    const { container } = render(<MultiHouseSurchargeDetailCard detail={detail(undefined)} />);
    expect(text(container)).toContain("양도주택 취득일이 2009.3.16~2012.12.31 — 다주택");
  });
});

describe("R20-V1 — 재개발 결과를 결과뷰에 그대로 넣는다(카드 없음 · 줄·고지는 카드 조건문 밖)", () => {
  const view = (kind: "succ" | "land", cell: Parameters<typeof run>[1]) => {
    const { r } = run(kind, cell);
    return { r, ...render(<TransferTaxResultView result={r} onReset={() => {}} onBack={() => {}} />) };
  };
  it("R20-L2 — 위기 취득 not-applied 줄 · 기산일 줄 없음(12의2 창 밖) · 중과 카드 없음", () => {
    const { r } = view("land", { acq: "2010-03-01", completion: "2024-06-01", transfer: "2026-12-01" });
    expect(r.multiHouseSurchargeDetail).toBeUndefined(); // 재개발 반환에는 표시용 부분집합이 없다
    expect(screen.getByTestId("surcharge-crisis-redev-not-applied")).toBeTruthy();
    expect(screen.queryByText("다주택 중과세 판정 상세")).toBeNull();
  });
  it("R20-S2 — 위기 취득 applied 줄", () => {
    view("succ", { acq: "2008-05-01", completion: "2011-06-01", transfer: "2026-12-01" });
    expect(screen.getByTestId("surcharge-crisis-redev-applied")).toBeTruthy();
  });
  it("R20-12a — 기산일 줄(세대원 건물 취득일) + W1이 결과 경고 카드에 보인다", () => {
    const { container } = view("land", { acq: "2013-03-01", completion: "2024-06-01", transfer: "2025-03-04", bldg: "2010-05-01" });
    expect(text(screen.getByTestId("surcharge-holding-start-text"))).toContain("2010-05-01(세대원 건물 취득일)");
    expect(text(container)).toContain("세대원이 출자한 건물의 취득일부터 세었습니다(세대 단위로 괄호를 적용)");
  });
});
