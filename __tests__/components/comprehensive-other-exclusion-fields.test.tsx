/**
 * ⑤ — 종부령 §4① 사원용주택등 입력 칸. 묻는 칸·연도별 안내는 lib/calc/comprehensive-other-exclusion.ts(⑧·④와 같은 술어)가 정한다.
 * 종전 화면은 문화재·노인복지 등에 「별도 요건 정보 입력 없이 합산배제가 신청됩니다」라고 했지만 계산은 늘 불성립이었다.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ExclusionInfoInput } from "@/components/calc/ExclusionInfoInput";
import { defaultFormData, makeProperty, useComprehensiveWizardStore } from "@/lib/stores/comprehensive-wizard-store";
import type { PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";

const setYear = (assessmentYear: string) => useComprehensiveWizardStore.setState({ formData: { ...defaultFormData, assessmentYear } });
const renderType = (over: Partial<PropertyEntry>, onUpdate: (d: Partial<PropertyEntry>) => void = () => {}) =>
  render(<ExclusionInfoInput index={0} property={{ ...makeProperty(), ...over }} onUpdate={onUpdate} />);
const has = (id: string) => document.querySelector(`[data-testid="${id}"]`) !== null;

beforeEach(() => setYear("2025"));
afterEach(cleanup);

describe("미분양주택 (§4①3호)", () => {
  it("승인·허가 구분 · 사업자등록 · 건축·소유 · 재산세 최초 성립일 칸이 보이고 옛 칸(모집공고일·최초매각)은 없다", () => {
    renderType({ exclusionType: "unsold_housing" });
    for (const id of ["comprehensive-unsold-approval", "comprehensive-unsold-biz-reg", "comprehensive-unsold-built-owned", "comprehensive-unsold-first-tax-date"]) {
      expect(has(id), id).toBe(true);
    }
    expect(screen.queryByText(/입주자 모집공고일/)).toBeNull();
    expect(screen.queryByText("최초 매각")).toBeNull();
    expect(screen.queryByText(/별도 요건 정보 입력 없이/)).toBeNull();
  });
  it("건축허가자 단서 칸은 2021~2022 과세기준일에만 — 2023년분부터는 묻지 않는다", () => {
    setYear("2022");
    renderType({ exclusionType: "unsold_housing", unsoldApprovalKind: "building_act_11" });
    expect(has("comprehensive-unsold-permit-proviso")).toBe(true);
    cleanup();
    setYear("2023");
    renderType({ exclusionType: "unsold_housing", unsoldApprovalKind: "building_act_11" });
    expect(has("comprehensive-unsold-permit-proviso")).toBe(false);
  });
  it("사업계획승인자에게는 단서 칸이 없다", () => {
    setYear("2022");
    renderType({ exclusionType: "unsold_housing", unsoldApprovalKind: "housing_act_15" });
    expect(has("comprehensive-unsold-permit-proviso")).toBe(false);
  });
});

describe("사원용 주택 (§4①1호)", () => {
  it("공시가격 상한 안내는 연도별 — 2022년분 3억원 · 2025년분 6억원", () => {
    setYear("2022");
    const r = renderType({ exclusionType: "employee_housing" });
    expect(r.container.textContent).toContain("3억원 이하");
    r.unmount();
    setYear("2025");
    expect(renderType({ exclusionType: "employee_housing" }).container.textContent).toContain("6억원 이하");
  });
  it("옛 「임대료율(시세 대비 %)」 칸은 없고 보증금 칸이 있다", () => {
    renderType({ exclusionType: "employee_housing" });
    expect(screen.queryByText(/임대료율/)).toBeNull();
    expect(screen.getAllByText(/전세금·임대보증금/).length).toBeGreaterThan(0);
  });
  it("제외 대상 종업원 문구 — 법인 쪽은 2025년분까지 과점주주, 2026년분부터 주주·출자자인 임원", () => {
    const r = renderType({ exclusionType: "employee_housing" });
    expect(r.container.textContent).toContain("과점주주");
    r.unmount();
    setYear("2026");
    const text = renderType({ exclusionType: "employee_housing" }).container.textContent ?? "";
    expect(text).toContain("주주 또는 출자자인 임원");
    expect(text).not.toContain("§39 2호의 과점주주");
  });
});

describe("등록문화유산 8호 · 노인복지주택 12호", () => {
  it("예를 고르면 값이 yes로 올라간다", () => {
    const onUpdate = vi.fn();
    renderType({ exclusionType: "cultural_heritage" }, onUpdate);
    fireEvent.click(document.querySelector('[data-testid="comprehensive-heritage-registered-yes"]') as Element);
    expect(onUpdate).toHaveBeenCalledWith({ heritageRegistered: "yes" });
  });
  it("노인복지주택은 설치자 소유 칸을 묻는다", () => {
    renderType({ exclusionType: "senior_welfare" });
    expect(has("comprehensive-senior-installer")).toBe(true);
  });
});

describe("어린이집용 주택 (§4①4호 · ③)", () => {
  it("구분(가목/나목)·세대원 인가·운영·고유번호 부여일 칸이 있고 옛 칸(인가증·실사용 토글)은 없다", () => {
    renderType({ exclusionType: "daycare_housing" });
    for (const id of ["comprehensive-daycare-kind", "comprehensive-daycare-household", "comprehensive-daycare-operating", "comprehensive-daycare-number-date"]) {
      expect(has(id), id).toBe(true);
    }
    expect(screen.queryByText("가정어린이집 인가증 보유")).toBeNull();
  });
  it("구분 칸은 2022년분부터 — 2021년분에는 묻지 않는다", () => {
    setYear("2021");
    renderType({ exclusionType: "daycare_housing" });
    expect(has("comprehensive-daycare-kind")).toBe(false);
  });
  it("충족 간주 사유 칸은 5년이 안 찼을 때만 — 2023.6.1. 부여(2025년분)는 보이고 2015.6.1. 부여는 안 보인다", () => {
    renderType({ exclusionType: "daycare_housing", daycareNumberDate: "2023-06-01" });
    expect(has("comprehensive-daycare-deemed")).toBe(true);
    cleanup();
    renderType({ exclusionType: "daycare_housing", daycareNumberDate: "2015-06-01" });
    expect(has("comprehensive-daycare-deemed")).toBe(false);
  });
});

describe("요건 확인형 호 (§4①2·5·7·13·18~27호)", () => {
  it("스펙의 확인 칸이 그대로 보인다 — 19호는 4칸", () => {
    renderType({ exclusionType: "slb_reit_purchase" });
    for (const id of ["buyer", "resident", "lease5y", "price5eok"]) expect(has(`comprehensive-s4-${id}`), id).toBe(true);
  });
  it("날짜가 필요한 호는 날짜 칸이 있다 — 5호·21호·26호", () => {
    renderType({ exclusionType: "in_kind_unsold" });
    expect(has("comprehensive-s4-date-firstTaxDate")).toBe(true);
    cleanup();
    renderType({ exclusionType: "demolition_planned" });
    expect(has("comprehensive-s4-date-acquisitionDate")).toBe(true);
  });
  it("5호 건축허가자 단서 칸은 2022.8.2. 전 시행본(2021·2022년분)에만", () => {
    setYear("2022");
    renderType({ exclusionType: "in_kind_unsold" });
    expect(has("comprehensive-s4-occupied1y")).toBe(true);
    cleanup();
    setYear("2023");
    renderType({ exclusionType: "in_kind_unsold" });
    expect(has("comprehensive-s4-occupied1y")).toBe(false);
  });
  it("21호 「정당한 사유」 칸은 취득 3년이 지났을 때만", () => {
    renderType({ exclusionType: "demolition_planned", section4Dates: { acquisitionDate: "2024-06-01" } });
    expect(has("comprehensive-s4-justified")).toBe(false);
    cleanup();
    renderType({ exclusionType: "demolition_planned", section4Dates: { acquisitionDate: "2021-06-01" } });
    expect(has("comprehensive-s4-justified")).toBe(true);
  });
  it("시행 전 과세연도에는 입력 칸 대신 안내만 — 25호를 2023년분으로", () => {
    setYear("2023");
    renderType({ exclusionType: "equity_accumulation" });
    expect(has("comprehensive-s4-not-in-force")).toBe(true);
    expect(has("comprehensive-s4-house")).toBe(false);
  });
  it("예를 고르면 section4Facts에 yes가 담긴다", () => {
    const onUpdate = vi.fn();
    renderType({ exclusionType: "dormitory" }, onUpdate);
    fireEvent.click(document.querySelector('[data-testid="comprehensive-s4-dorm-yes"]') as Element);
    expect(onUpdate).toHaveBeenCalledWith({ section4Facts: { dorm: "yes" } });
  });
});
