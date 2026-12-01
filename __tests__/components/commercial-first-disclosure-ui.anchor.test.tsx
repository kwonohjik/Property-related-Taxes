/**
 * @vitest-environment jsdom
 *
 * 상가·오피스텔 자산별 최초고시일(`cbFirstDisclosureDate`) 화면 anchor — 리뷰 2026-11 G-12 (b) ⑤.
 *  · 환산 블록: pre_disclosure에서만 날짜 칸(필수) · 라벨·일괄 계산기 첫 시점·공시지가 조회 기준일이 날짜를 따른다(비면 2005로 대신 채우지 않는다)
 *  · 부적격(취득일 이후 · 범위)은 ⑧과 같은 문구로 경고 · 상속·증여 섹션: 기준일이 구간 밖이면 진입 칸만
 *  · 증여세 계산기 부담부증여 estate card: 화면 전용 선택 칸 — 라벨·조회 기준일만 따른다(비면 종전 2005)
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { useState } from "react";

vi.mock("@/components/calc/building-std-price/MultiPointBuildingStdPriceModal", () => ({
  MultiPointBuildingStdPriceModal: (props: { points: Array<{ key: string; label: string; year?: number; landPriceYear?: number; excludedHint?: string }> }) => (
    <div data-testid="mp-stub" data-points={JSON.stringify(props.points.map((p) => ({ key: p.key, label: p.label, year: p.year ?? null, hint: p.excludedHint ?? null })))} />
  ),
}));
vi.mock("@/components/calc/inputs/LandPriceLookupField", () => ({
  LandPriceLookupField: (props: { label: string; referenceDate?: string; hint?: string }) => (
    <div data-testid={`land-${props.label}`} data-ref={props.referenceDate ?? ""} data-hint={props.hint ?? ""} />
  ),
}));
vi.mock("@/components/calc/building-std-price/BuildingStdPriceModalButton", () => ({
  BuildingStdPriceModalButton: (props: { snapshotKey: string; prefill?: { transferDate?: string } }) => (
    <span data-testid={`bsp-${props.snapshotKey}`} data-transfer-date={props.prefill?.transferDate ?? ""} />
  ),
}));

import { CommercialBuildingBlock } from "@/components/calc/transfer/CommercialBuildingBlock";
import { CommercialInheritanceStdPriceSection } from "@/components/calc/transfer/CommercialInheritanceStdPriceSection";
import { BurdenedGiftCommercial164Fields } from "@/components/calc/inheritance/estate-card/variants/BurdenedGiftCommercial164Fields";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const cb = (over: Partial<AssetForm> = {}) =>
  ({
    ...makeDefaultAsset(1), assetId: "a1", assetKind: "commercial_building", acquisitionCause: "purchase", useEstimatedAcquisition: true,
    acquisitionDate: "2015-06-01", cbEra: "pre_disclosure", cbExclusiveArea: "60", cbSharedArea: "40", cbLandArea: "20", ...over,
  }) as AssetForm;
const block = (a: AssetForm) => render(<CommercialBuildingBlock asset={a} onChange={() => {}} transferDate="2026-05-01" />);
const points = () => JSON.parse(screen.getByTestId("mp-stub").getAttribute("data-points") ?? "[]") as Array<{ key: string; label: string; year: number | null; hint: string | null }>;

describe("환산 블록 — 날짜 칸", () => {
  it("pre_disclosure에서 날짜 칸(필수)이 보이고 post_disclosure에서는 숨는다", () => {
    block(cb());
    expect(screen.getByTestId("cb-first-disclosure-estimated")).toBeTruthy();
    expect(document.querySelector('[data-field="cbFirstDisclosureDate"]')).toBeTruthy();
    cleanup();
    block(cb({ cbEra: "post_disclosure" }));
    expect(screen.queryByTestId("cb-first-disclosure-estimated")).toBeNull();
  });
  it("라벨이 날짜를 따른다 — 비면 「최초고시」(2005 대신 채우지 않음) · 2005-01-01은 종전 「(2005)」 · 2023은 날짜", () => {
    block(cb({ cbFirstDisclosureDate: "" }));
    expect(screen.getByText("최초고시 ㎡당 호별고시가")).toBeTruthy();
    expect(screen.queryByText(/\(2005\)/)).toBeNull();
    cleanup();
    block(cb({ cbFirstDisclosureDate: "2005-01-01", acquisitionDate: "2003-05-01" }));
    expect(screen.getByText("최초고시(2005) ㎡당 호별고시가")).toBeTruthy();
    cleanup();
    block(cb({ cbFirstDisclosureDate: "2023-01-01" }));
    expect(screen.getByText("최초고시(2023-01-01) ㎡당 호별고시가")).toBeTruthy();
    expect(screen.getByText("최초고시시(2023-01-01) 건물 기준시가")).toBeTruthy();
  });
  it("최초고시시 공시지가 조회 기준일 · 건물 기준시가 런처 prefill이 날짜를 따른다(2005 고정 아님 · 비면 미주입)", () => {
    block(cb({ cbFirstDisclosureDate: "2023-01-01" }));
    expect(screen.getByTestId("land-최초고시시(2023-01-01) 개별공시지가").getAttribute("data-ref")).toBe("2023-01-01");
    expect(screen.getByTestId("bsp-bsp-a1-cb-first").getAttribute("data-transfer-date")).toBe("2023-01-01");
    cleanup();
    block(cb({ cbFirstDisclosureDate: "" }));
    expect(screen.getByTestId("land-최초고시시 개별공시지가").getAttribute("data-ref")).toBe("");
    expect(screen.getByTestId("bsp-bsp-a1-cb-first").getAttribute("data-transfer-date")).toBe("");
  });
  it("3시점 일괄 계산기 첫 시점 — 연도·라벨이 날짜를 따르고, 비면 연도 없음(계산 제외) + 채울 곳 안내", () => {
    block(cb({ cbFirstDisclosureDate: "2023-01-01" }));
    expect(points().find((p) => p.key === "firstDisclosure")).toMatchObject({ label: "최초고시(2023-01-01)", year: 2023 });
    cleanup();
    block(cb({ cbFirstDisclosureDate: "" }));
    const first = points().find((p) => p.key === "firstDisclosure")!;
    expect(first.year).toBeNull();
    expect(first.hint).toContain("최초 고시일");
  });
  it("부적격 경고 — 취득일 이후 · 범위 밖은 ⑧과 같은 문구, 미입력은 경고하지 않는다(⑧이 막는다)", () => {
    block(cb({ cbFirstDisclosureDate: "2015-06-01" }));
    expect(screen.getByTestId("cb-first-disclosure-warning").textContent).toContain("같거나 그 뒤");
    cleanup();
    block(cb({ cbFirstDisclosureDate: "2026-05-02" }));
    expect(screen.getByTestId("cb-first-disclosure-warning").textContent).toContain("양도일까지");
    cleanup();
    block(cb({ cbFirstDisclosureDate: "" }));
    expect(screen.queryByTestId("cb-first-disclosure-warning")).toBeNull();
    cleanup();
    block(cb({ cbFirstDisclosureDate: "2023-01-01" }));
    expect(screen.queryByTestId("cb-first-disclosure-warning")).toBeNull();
  });
});

describe("상속·증여 섹션 — 기준일이 구간 밖이면 진입 칸만, 날짜가 구간을 넓히면 §164⑥ 8칸", () => {
  const gift = (over: Partial<AssetForm> = {}) => cb({ acquisitionCause: "gift", useEstimatedAcquisition: false, acquisitionDate: "2015-06-01", ...over });
  it("2015 증여 · 날짜 없음 → 진입 칸(선택)만", () => {
    render(<CommercialInheritanceStdPriceSection asset={gift()} onChange={() => {}} transferDate="2026-05-01" />);
    expect(screen.getByTestId("cb164-6-entry-note")).toBeTruthy();
    expect(screen.getByTestId("cb-first-disclosure-inheritance")).toBeTruthy();
    expect(screen.queryByText("최초고시 ㎡당 호별고시가")).toBeNull();
  });
  it("2015 증여 · 날짜 2023-01-01 → 8칸이 열리고 라벨·조회 기준일이 날짜를 따른다", () => {
    render(<CommercialInheritanceStdPriceSection asset={gift({ cbFirstDisclosureDate: "2023-01-01" })} onChange={() => {}} transferDate="2026-05-01" />);
    expect(screen.queryByTestId("cb164-6-entry-note")).toBeNull();
    expect(screen.getByText("최초고시(2023-01-01) ㎡당 호별고시가")).toBeTruthy();
    expect(screen.getByTestId("land-최초고시시(2023-01-01) 개별공시지가").getAttribute("data-ref")).toBe("2023-01-01");
    expect(screen.getByTestId("bsp-bsp-a1-cbinh-first").getAttribute("data-transfer-date")).toBe("2023-01-01");
  });
  it("2003 증여 · 날짜 없음 → 종전 전체 섹션(날짜 칸은 선택으로 같이 보인다) · 라벨 「최초고시」", () => {
    render(<CommercialInheritanceStdPriceSection asset={gift({ acquisitionDate: "2003-06-01" })} onChange={() => {}} transferDate="2026-05-01" />);
    expect(screen.queryByTestId("cb164-6-entry-note")).toBeNull();
    expect(screen.getByTestId("cb-first-disclosure-inheritance")).toBeTruthy();
    expect(screen.getByText("최초고시 ㎡당 호별고시가")).toBeTruthy();
  });
});

describe("상속·증여 섹션 — 날짜 칸은 본 섹션의 열림 조건을 쥐고 있어도 편집 중 다시 마운트되지 않는다", () => {
  function Harness({ initial }: { initial: AssetForm }) {
    const [asset, setAsset] = useState(initial);
    return <CommercialInheritanceStdPriceSection asset={asset} onChange={(p) => setAsset((a) => ({ ...a, ...p }))} transferDate="2026-05-01" />;
  }
  it("2010 증여 · 최초고시일 2023-01-01(8칸 열림) → 연도를 고치는 첫 글자에 섹션이 접혀도 같은 날짜 칸 · 입력값이 남는다 · 다시 완성하면 열린다", () => {
    render(<Harness initial={cb({ acquisitionCause: "gift", useEstimatedAcquisition: false, acquisitionDate: "2010-03-01", cbFirstDisclosureDate: "2023-01-01" })} />);
    expect(screen.queryByTestId("cb164-6-entry-note")).toBeNull();
    const field = screen.getByTestId("cb-first-disclosure-inheritance");
    const year = field.querySelector("input") as HTMLInputElement;
    expect(year.value).toBe("2023");
    fireEvent.change(year, { target: { value: "2" } });
    // 날짜가 비어(4자리 미만) 경계가 2005로 돌아가 본 섹션은 접힌다 — 그래도 날짜 칸은 같은 DOM 노드다
    expect(screen.getByTestId("cb164-6-entry-note")).toBeTruthy();
    expect(screen.getByTestId("cb-first-disclosure-inheritance")).toBe(field);
    expect((field.querySelector("input") as HTMLInputElement)).toBe(year);
    expect(year.value).toBe("2");
    fireEvent.change(year, { target: { value: "2024" } });
    expect(screen.queryByTestId("cb164-6-entry-note")).toBeNull();
    expect(screen.getByTestId("cb-first-disclosure-inheritance")).toBe(field);
    expect(screen.getByText("최초고시(2024-01-01) ㎡당 호별고시가")).toBeTruthy();
  });
  it("진입 안내가 「비우면 평가액만 적용」을 밝힌다", () => {
    render(<CommercialInheritanceStdPriceSection asset={cb({ acquisitionCause: "gift", useEstimatedAcquisition: false, acquisitionDate: "2015-06-01" })} onChange={() => {}} transferDate="2026-05-01" />);
    expect(screen.getByTestId("cb164-6-entry-note").textContent).toContain("비워 두면");
    expect(screen.getByTestId("cb164-6-entry-note").textContent).toContain("평가액만 적용");
  });
});

describe("증여세 계산기 부담부증여 estate card — 화면 전용 선택 칸", () => {
  const item = (c164FirstDisclosureDate?: string) =>
    ({
      id: "x-1", category: "real_estate_building", name: "상가", standardPrice: 1, areaSqm: 1, leaseDeposit: 0, mortgageAmount: 1, assumedDebtForGift: 1, monthlyRent: 0,
      burdenedGiftTransferTax: { acquisitionDate: new Date("1983-07-26"), standardPriceAtAcquisition: 1, acquisitionCause: "inheritance", decedentAcquisitionDate: "1970-01-01", ...(c164FirstDisclosureDate ? { c164FirstDisclosureDate } : {}) },
    }) as unknown as EstateItem;
  const view = (d?: string) => render(<BurdenedGiftCommercial164Fields item={item(d)} bgt={item(d).burdenedGiftTransferTax!} set={() => {}} transferDate="2026-05-01" />);
  it("비어 있으면 종전 2005 — 라벨 「최초고시(2005)」 · 조회 기준일 2005-01-01", () => {
    view();
    expect(screen.getByText("최초고시(2005) ㎡당 호별고시가")).toBeTruthy();
    expect(screen.getByTestId("land-최초고시시(2005) 개별공시지가").getAttribute("data-ref")).toBe("2005-01-01");
  });
  it("2023-01-01을 넣으면 라벨·조회 기준일이 따른다", () => {
    view("2023-01-01");
    expect(screen.getByText("최초고시(2023-01-01) ㎡당 호별고시가")).toBeTruthy();
    expect(screen.getByTestId("land-최초고시시(2023-01-01) 개별공시지가").getAttribute("data-ref")).toBe("2023-01-01");
  });
  it("2005 미만 값은 종전 2005로 읽는다(표시 fallback — 세액·④·⑧ 무관)", () => {
    view("2004-12-31");
    expect(screen.getByTestId("land-최초고시시(2005) 개별공시지가").getAttribute("data-ref")).toBe("2005-01-01");
  });
});
