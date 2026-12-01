/**
 * @vitest-environment jsdom
 *
 * anchor (건물 기준시가 리뷰 2026-11 묶음 F) — 상가 §164⑥ 「최초고시시(2005) 건물 기준시가」 칸의
 * 시점별 계산기 런처.
 *
 *  F-24  비상속 상가(`CommercialBuildingBlock`)의 `-cb-first` 런처가 모달의 「최초고시 시점」 칸에
 *        **실제 양도일·양도연도**를 채웠다(최초고시는 2005.1.1. 고정 — 같은 블록의 일괄 계산
 *        `batchPoints`가 `COMMERCIAL_FIRST_DISCLOSURE_YEAR`로 고정한다). prefill이 복원 스냅샷보다
 *        우선하므로 2005로 고쳐 적용해도 다시 열면 양도연도로 되돌아갔다.
 *        최초고시시 공시지가(`cbLandPricePerSqmAtFirst`)도 넘기지 않았고, 단일 적용 버튼은
 *        「양도시 적용」으로 표기됐다.
 *  F-32  상속·증여 상가(`CommercialInheritanceStdPriceSection`)의 최초고시시 칸에는 런처가 없었다.
 *
 * 리뷰: docs/00-pm/building-std-price-review-2026-11.plan.md F-24 · F-32
 */
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within, act } from "@testing-library/react";
import { CommercialBuildingBlock } from "@/components/calc/transfer/CommercialBuildingBlock";
import { CommercialInheritanceStdPriceSection } from "@/components/calc/transfer/CommercialInheritanceStdPriceSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { useBuildingStdSnapshotStore } from "@/lib/stores/building-std-snapshot-store";
import { initialBuildingStdPriceForm } from "@/lib/calc/building-std-price-form";

beforeEach(() => {
  useBuildingStdSnapshotStore.setState({ snapshots: {} });
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const TRANSFER_DATE = "2025-06-30";

function cbAsset(over: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(),
    assetId: "a1",
    assetKind: "commercial_building",
    acquisitionCause: "purchase",
    useEstimatedAcquisition: true,
    acquisitionDate: "2003-05-01", // 최초고시(2005.1.1.) 전 → cbEra 자동 pre_disclosure
    cbFirstDisclosureDate: "2005-01-01", // 이 자산의 최초고시일(G-12 (b)) — 모달 최초고시 시점이 이 날짜를 따른다
    cbExclusiveArea: "60",
    cbSharedArea: "40",
    cbLandArea: "20",
    cbLandPricePerSqmAtFirst: "1500000",
    cbLandPricePerSqmAtTransfer: "3000000",
    ...over,
  } as AssetForm;
}

function inhAsset(over: Partial<AssetForm> = {}): AssetForm {
  return cbAsset({
    acquisitionCause: "inheritance",
    inheritanceStartDate: "1998-07-01",
    acquisitionDate: "1998-07-01",
    useEstimatedAcquisition: false,
    ...over,
  });
}

async function click(el: Element) {
  await act(async () => {
    fireEvent.click(el);
  });
}

/** 시점별 계산기 런처(「건물 기준시가 계산」) — 일괄 계산 런처는 testid로 따로 있다. */
function launchers() {
  return screen.getAllByRole("button", { name: "건물 기준시가 계산" });
}

describe("F-24 — 비상속 상가 `-cb-first` 런처는 최초고시(2005)를 채운다", () => {
  it("모달의 「최초고시 시점」 연도는 2005이고 양도연도가 아니다", async () => {
    render(<CommercialBuildingBlock asset={cbAsset()} onChange={() => {}} transferDate={TRANSFER_DATE} />);
    const btns = launchers();
    expect(btns).toHaveLength(3); // 취득시 · 최초고시시 · 양도시
    await click(btns[1]);

    const section = screen.getByTestId("bsp-section-transfer");
    expect(section.textContent).toContain("최초고시 시점");
    expect(section.textContent).toContain("최초고시연도2005년");
    expect(section.textContent).not.toContain("2025년");
    // 최초고시시 공시지가도 그 칸으로 넘긴다(위치지수 입력 — 이중입력 방지)
    expect(within(section).getByDisplayValue("1,500,000")).toBeTruthy();
  });

  it("2005로 적용해 저장한 스냅샷을 다시 열어도 양도연도로 되돌아가지 않는다", async () => {
    useBuildingStdSnapshotStore.getState().saveSnapshot("bsp-a1-cb-first", {
      ...initialBuildingStdPriceForm,
      taxType: "transfer",
      origin: "single",
      singleTimePoint: "transfer",
      builtYear: "2003",
      floorArea: "100",
      transferYear: "2005",
      eventDate: "2005-01-01",
      transStructureKey: "rc",
      transUsageNo: "22",
      transLandPrice: "1500000",
    });
    render(<CommercialBuildingBlock asset={cbAsset()} onChange={() => {}} transferDate={TRANSFER_DATE} />);
    await click(launchers()[1]);
    const section = screen.getByTestId("bsp-section-transfer");
    expect(section.textContent).toContain("최초고시연도2005년");
  });

  it("단일 적용 버튼도 「최초고시」로 표기한다 — 「양도시 적용」이 아니다", async () => {
    useBuildingStdSnapshotStore.getState().saveSnapshot("bsp-a1-cb-first", {
      ...initialBuildingStdPriceForm,
      taxType: "transfer",
      origin: "single",
      singleTimePoint: "transfer",
      builtYear: "2003",
      floorArea: "100",
      transferYear: "2005",
      eventDate: "2005-01-01",
      transStructureKey: "rc",
      transUsageNo: "22",
      transLandPrice: "1500000",
    });
    render(<CommercialBuildingBlock asset={cbAsset()} onChange={() => {}} transferDate={TRANSFER_DATE} />);
    await click(launchers()[1]);
    await click(screen.getByRole("button", { name: "기준시가 계산하기" }));
    expect(screen.queryByRole("button", { name: /^양도시 적용/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^최초고시 적용/ })).toBeTruthy();
  });

  it("회귀: 양도시 런처(`-cb-transfer`)는 종전대로 양도연도를 채운다", async () => {
    render(<CommercialBuildingBlock asset={cbAsset()} onChange={() => {}} transferDate={TRANSFER_DATE} />);
    await click(launchers()[2]);
    const section = screen.getByTestId("bsp-section-transfer");
    expect(section.textContent).toContain("양도연도2025년");
  });
});

describe("G-12 (b) — 최초고시 시점 모달은 이 자산의 최초고시일을 따른다", () => {
  it("최초고시일 2023-01-01 → 모달의 「최초고시 시점」 연도는 2023이다(2005 고정 아님)", async () => {
    render(<CommercialBuildingBlock asset={cbAsset({ cbFirstDisclosureDate: "2023-01-01" })} onChange={() => {}} transferDate={TRANSFER_DATE} />);
    await click(launchers()[1]);
    const section = screen.getByTestId("bsp-section-transfer");
    expect(section.textContent).toContain("최초고시연도2023년");
    expect(section.textContent).not.toContain("최초고시연도2005년");
  });
  it("최초고시일 미입력 → 모달에 2005를 대신 채우지 않는다(prefill 미주입)", async () => {
    render(<CommercialBuildingBlock asset={cbAsset({ cbFirstDisclosureDate: "" })} onChange={() => {}} transferDate={TRANSFER_DATE} />);
    await click(launchers()[1]);
    expect(screen.getByTestId("bsp-section-transfer").textContent).not.toContain("최초고시연도2005년");
  });
});

describe("F-32 — 상속·증여 상가 §164⑥ 섹션의 최초고시시(2005) 칸에도 런처가 있다", () => {
  it("취득시·최초고시시 2개 런처, 최초고시 런처는 2005와 최초고시시 공시지가를 채운다", async () => {
    render(
      <CommercialInheritanceStdPriceSection asset={inhAsset()} onChange={() => {}} transferDate={TRANSFER_DATE} />,
    );
    const btns = launchers();
    expect(btns).toHaveLength(2);
    await click(btns[1]);
    const section = screen.getByTestId("bsp-section-transfer");
    expect(section.textContent).toContain("최초고시 시점");
    expect(section.textContent).toContain("최초고시연도2005년");
    expect(within(section).getByDisplayValue("1,500,000")).toBeTruthy();
  });
});

describe("F-32 — `-cbinh-first` 스냅샷은 결과탭·PDF 제목이 최초고시다", () => {
  it("phdTimepointLabel이 `-cb-first`와 같은 시점 라벨을 준다(미등록이면 양도당시로 표기된다)", async () => {
    const { phdTimepointLabel, idOfSnapshotKey } = await import("@/lib/calc/building-std-snapshot-keys");
    expect(phdTimepointLabel("bsp-a1-cbinh-first")).toEqual(phdTimepointLabel("bsp-a1-cb-first"));
    expect(idOfSnapshotKey("bsp-a1-cbinh-first")).toBe("a1");
  });
});

/**
 * 리뷰 보정 — F-24·F-32로 둘째 시점이 2005가 되자, 2004년 취득 상가에서 「취득 2004 · 2005」가
 * 연도 교차 창(취득연도 다음 연도 말일 이전)에 들어가 「최초고시 시점」 모달에
 * 「동일조정기간 환산 적용 (§164⑧)」 토글이 새로 보였다. §164⑧은 **양도**당시 기준시가가
 * 취득당시와 같을 때의 환산이다 — 둘째 시점이 양도가 아닌 최초고시·최초공시(`transferSectionLabel`)
 * 2시점 모달에는 전제가 맞지 않는다. 이미 켜진 플래그는 끌 수 있게 토글을 남긴다(F-16과 같은 규율).
 */
describe("리뷰 보정 — 최초고시 시점 모달에는 §164⑧ 연도 교차 토글이 없다", () => {
  const TOGGLE = /동일조정기간 환산 적용/;

  it("비상속 상가 2004 취득 → `-cb-first` 모달에 토글이 없다", async () => {
    render(
      <CommercialBuildingBlock
        asset={cbAsset({ acquisitionDate: "2004-06-01" })}
        onChange={() => {}}
        transferDate={TRANSFER_DATE}
      />,
    );
    await click(launchers()[1]);
    expect(screen.getByTestId("bsp-section-transfer").textContent).toContain("최초고시연도2005년");
    expect(screen.queryByText(TOGGLE)).toBeNull();
  });

  it("상속 상가 2004 상속 → `-cbinh-first` 모달에 토글이 없다", async () => {
    render(
      <CommercialInheritanceStdPriceSection
        asset={inhAsset({ inheritanceStartDate: "2004-06-01", acquisitionDate: "2004-06-01" })}
        onChange={() => {}}
        transferDate={TRANSFER_DATE}
      />,
    );
    await click(launchers()[1]);
    expect(screen.getByTestId("bsp-section-transfer").textContent).toContain("최초고시연도2005년");
    expect(screen.queryByText(TOGGLE)).toBeNull();
  });

  it("복원분 정규화 — 이미 켜진 채 저장된 스냅샷도 최초고시 모달에서는 토글 없이 꺼진다(F-12: 이 모드는 ⑧ 비적용)", async () => {
    useBuildingStdSnapshotStore.getState().saveSnapshot("bsp-a1-cb-first", {
      ...initialBuildingStdPriceForm,
      taxType: "transfer",
      origin: "single",
      singleTimePoint: "transfer",
      builtYear: "2003",
      floorArea: "100",
      acquisitionYear: "2004",
      transferYear: "2005",
      eventDate: "2005-01-01",
      crossYearSameAdjust: true,
    });
    render(
      <CommercialBuildingBlock
        asset={cbAsset({ acquisitionDate: "2004-06-01" })}
        onChange={() => {}}
        transferDate={TRANSFER_DATE}
      />,
    );
    await click(launchers()[1]);
    expect(screen.queryByText(TOGGLE)).toBeNull();
  });
});

describe("리뷰 보정 — `-cbinh-first` 상가 판정은 접두를 명시 열거한다", () => {
  it("cb·cbinh first는 「최초고시 · 건물」이다(연도는 계산서 스냅샷 연도 접미 — 자산별 최초고시일이 2005가 아닐 수 있다)", async () => {
    const { phdTimepointLabel } = await import("@/lib/calc/building-std-snapshot-keys");
    for (const k of ["bsp-a1-cb-first", "bsp-a1-cbinh-first"]) {
      expect(phdTimepointLabel(k)).toMatchObject({ timepoint: "최초고시", categoryLabel: "건물", order: 1 });
    }
  });
});
