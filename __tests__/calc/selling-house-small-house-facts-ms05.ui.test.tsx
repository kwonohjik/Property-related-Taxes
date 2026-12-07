/**
 * ⑤ 화면 — MHS2612-MS-05 양도 주택 9호 단서(정비구역·사업시행구역)·12호 가·나목 칸 (계획 §5 #22 · §3.3).
 *
 * - U1 블록 1 — 질문(주거환경개선·빈집)·hint(150자 이하 · 사업시행자 양도 「아니오」)·예/아니오/모름 3상태 · 범위 밖이면 렌더하지 않는다
 * - U2 블록 2 — 토글 OFF 시 6칸을 비운다 · 준공 후 미분양 칩이 켜지면 준공일·아파트 칸이 닫힌다 · 가목 4) 괄호 선택지
 * - U3 아파트 여부 — 2호 선언이 켜져 있으면 읽기 전용 문장(도시형 생활주택인 아파트는 「그 밖」)
 * - U4 §82 안내 · 섹션 제목이 상수 보간 · data-field 앵커가 ⑧ field 키와 같다
 * - U5 명부 칩 라벨(정비구역·사업시행구역 소재)
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { SellingHouseSmallHouseFactsSection, sellingSmallHouseFactsSectionVisible } from "@/components/calc/transfer/SellingHouseSmallHouseFactsSection";
import { HouseEntrySpecialExclusionSection } from "@/components/calc/transfer/HouseEntrySpecialExclusionSection";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);

type Sel = NonNullable<TransferFormData["sellingHouseExclusion"]>;
const GANGNAM = "1168010100";

/** 양도 강남 주택(양도 당시 9천만) + 서초 1채 · 2021-06-01 — 판정 메뉴·계산기 모두 질문 범위 안 */
function formOf(se?: Sel, over: Partial<TransferFormData> = {}): TransferFormData {
  const f = createDefaultTransferFormData();
  f.assets[0] = { ...f.assets[0], assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "90000000" };
  return {
    ...f,
    transferDate: "2021-06-01",
    filingDate: "2021-08-31",
    householdHousingCount: "2",
    houses: [{ ...createHouseEntry("sc"), regionCode: "1165010100", acquisitionDate: "2016-01-01", officialPrice: "500000000" }],
    sellingHouseExclusion: se,
    ...over,
  } as TransferFormData;
}
function mount(se: Sel | undefined, over: Partial<TransferFormData> = {}) {
  let v: Sel | undefined = se;
  const onChange = (n: Sel | undefined) => {
    v = n;
  };
  const view = (cur: Sel | undefined) => (
    <SellingHouseSmallHouseFactsSection form={formOf(cur, over)} onChange={onChange} judgmentMenu />
  );
  const r = render(view(v));
  return { get value() { return v; }, rerender: () => r.rerender(view(v)) };
}

describe("블록 1 — 9호 단서", () => {
  it("U1 질문·hint·3상태 · 선택이 patch로 들어간다", () => {
    const m = mount(undefined);
    expect(screen.getByText(/주거환경개선·재개발·재건축 — 종전 재건축조합 사업부지 포함/)).toBeTruthy();
    expect(screen.getByText(/빈집·소규모주택정비 사업시행구역/)).toBeTruthy();
    const hint = screen.getByTestId("selling-redev-zone-hint").textContent ?? "";
    expect(hint).toContain("사업시행자에게 양도하면 「아니오」");
    expect(hint.length).toBeLessThanOrEqual(150);
    expect(document.querySelector('[data-field="sellingHouseExclusion.redevelopmentZoneAnswer"]')).not.toBeNull();
    for (const [id, answer] of [["selling-redev-zone-yes", "yes"], ["selling-redev-zone-no", "no"], ["selling-redev-zone-unknown", "unknown"]] as const) {
      fireEvent.click(screen.getByTestId(id));
      expect(m.value?.redevelopmentZoneAnswer).toBe(answer);
    }
  });
  it("U1b 범위 밖(양도 당시 기준시가 1억 + 1원)이면 블록 1이 없다 · 마운트 게이트가 같은 술어", () => {
    const f = formOf(undefined);
    f.assets[0] = { ...f.assets[0], standardPriceAtTransfer: "100000001" };
    expect(sellingSmallHouseFactsSectionVisible(f, true)).toBe(false);
    expect(sellingSmallHouseFactsSectionVisible(formOf(undefined), true)).toBe(true);
    render(<SellingHouseSmallHouseFactsSection form={f} onChange={() => {}} judgmentMenu />);
    expect(screen.queryByTestId("selling-redev-zone-yes")).toBeNull();
  });
});

describe("블록 2 — 12호 가·나목", () => {
  const on: Sel = { smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01", isApartment: false };
  it("U2 토글 OFF 시 6칸을 비운다", () => {
    const m = mount(on);
    fireEvent.click(document.querySelector('[data-testid="selling-small-new-house-toggle"] [data-slot="switch"]')!);
    expect(m.value).toMatchObject({ smallNewHouseDeclared: undefined, acquisitionPrice: undefined, exclusiveArea: undefined, completionDate: undefined, isUnsoldNewHouse: undefined, isApartment: undefined });
  });
  it("U2b 준공 후 미분양 칩이 켜지면 준공일·아파트 칸이 닫힌다(가목 경로에서만 묻는다)", () => {
    const m = mount(on);
    expect(document.querySelector('[data-field="sellingHouseExclusion.completionDate"]')).not.toBeNull();
    expect(document.querySelector('[data-field="sellingHouseExclusion.isApartment"]')).not.toBeNull();
    fireEvent.click(screen.getByTestId("selling-unsold-new-house"));
    expect(m.value?.isUnsoldNewHouse).toBe(true);
    m.rerender();
    expect(document.querySelector('[data-field="sellingHouseExclusion.completionDate"]')).toBeNull();
    expect(document.querySelector('[data-field="sellingHouseExclusion.isApartment"]')).toBeNull();
  });
  it("U2c 아파트 여부 선택지는 가목 4) 괄호를 담는다 · 선택이 isApartment(true=아파트)로 들어간다", () => {
    const m = mount({ ...on, isApartment: undefined });
    expect(screen.getByText("아파트(도시형 생활주택인 아파트 제외)")).toBeTruthy();
    expect(screen.getByText("그 밖(아파트 아님·도시형 생활주택인 아파트)")).toBeTruthy();
    fireEvent.click(screen.getByTestId("selling-small-apartment-yes"));
    expect(m.value?.isApartment).toBe(true);
    fireEvent.click(screen.getByTestId("selling-small-apartment-no"));
    expect(m.value?.isApartment).toBe(false);
  });
  it("U3 2호 선언이 켜져 있으면 아파트 여부는 읽기 전용 — 도시형 생활주택인 아파트 「예」면 「그 밖」", () => {
    const rental = (urban: boolean) => ({
      ...on,
      isApartment: undefined,
      longTermRental: { isLongTermRental: true, isApartment: true, rentalType: "A" as const, isUrbanLifeHousingApartment: urban },
    });
    mount(rental(false));
    expect(screen.queryByTestId("selling-small-apartment-yes")).toBeNull();
    expect(screen.getByTestId("selling-small-apartment-readonly").textContent).toContain("「아파트(도시형 생활주택인 아파트 제외)」");
    cleanup();
    mount(rental(true));
    expect(screen.getByTestId("selling-small-apartment-readonly").textContent).toContain("「그 밖(아파트 아님·도시형 생활주택인 아파트)」");
  });
  it("U4 제목·안내가 법령 상수 보간이고 앵커가 ⑧ field 키와 같다 · 토글 ON이면 범위 밖에서도 보인다", () => {
    mount(on);
    expect(screen.getByText(new RegExp(`소형 신축주택·준공 후 미분양주택 \\(${MULTI_HOUSE.SMALL_NEW_HOUSE_12_A_B}\\)`))).toBeTruthy();
    expect(screen.getByTestId("selling-small-new-house-rule-notice").textContent).toContain(MULTI_HOUSE.SMALL_NEW_HOUSE_RULE_REQUIREMENTS);
    for (const key of ["acquisitionPrice", "exclusiveArea", "completionDate", "isApartment"]) {
      expect(document.querySelector(`[data-field="sellingHouseExclusion.${key}"]`), key).not.toBeNull();
    }
    cleanup();
    // 비조정 양도 + 토글 ON — 토글이 보여야 끌 수 있다
    const f = formOf(on);
    f.assets[0] = { ...f.assets[0], regionCode: "2635010100" };
    expect(sellingSmallHouseFactsSectionVisible(f, true)).toBe(true);
  });
});

describe("명부 칩 라벨", () => {
  it("U5 「정비구역·사업시행구역 소재」 — 종전 「정비구역(재개발·재건축) 지정」이 아니다", () => {
    render(<HouseEntrySpecialExclusionSection house={createHouseEntry("h1")} onUpdate={() => {}} />);
    expect(screen.getByText("정비구역·사업시행구역 소재")).toBeTruthy();
    expect(screen.queryByText("정비구역(재개발·재건축) 지정")).toBeNull();
  });
});
