/**
 * ⑤ Step5 주거환경개선·재개발 카드 · ⑦ 결과 카드·감면 행 — 노출 · 칸 분기 · 산식·불성립 사유 · 순차 적용 라벨 (계획 §7·§8)
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Step5 } from "@/components/calc/acquisition/Step5";
import { UrbanRedevReductionDetailCard } from "@/components/calc/results/acquisition/UrbanRedevReductionDetailCard";
import { ReductionAmountRows } from "@/components/calc/results/acquisition/AcquisitionReductionCards";
import { ReductionDetailCards } from "@/components/calc/results/acquisition/AcquisitionReductionCards";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

afterEach(cleanup);

const form = (over: Partial<FormState>): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "500000000", balancePaymentDate: "2025-06-10", areaSqm: "59", houseCountAfter: "1",
  isUrbanRedevReduction: true, urbanRedevProject: "housing_improvement", urbanRedevClause: "owner",
  urbanRedevPlanApprovalDate: "2021-03-01", urbanRedevOwnerStatus: "owner", urbanRedevImproveMethod: "self_improve",
  minTaxSameOwnerPriorTax: "0",
  ...over,
});
const rd = (over: Partial<FormState> = {}) => form({
  urbanRedevProject: "redevelopment", urbanRedevImproveMethod: "", urbanRedevMgmtPlanDate: "2023-05-01", urbanRedevHousehold: "one_house",
  minTaxSameOwnerPriorTax: "", ...over,
});
const legacyB = (over: Partial<FormState> = {}) => rd({
  balancePaymentDate: "2024-06-10", urbanRedevMgmtPlanDate: "2022-12-30", urbanRedevIsSuccessor: "no",
  urbanRedevLiquidationAmount: "100000000", minTaxSameOwnerPriorTax: "0", ...over,
});

const step5 = (f: FormState) =>
  render(<Step5 form={f} set={() => {}} isHousing={f.propertyType === "housing"} isIndividual isGiftLike={false} />).container;
const has = (c: HTMLElement, name: string) => c.querySelector(`input[type="radio"][name="${name}"]`) !== null;
const run = (over: Partial<FormState>) => calcAcquisitionTax(buildAcquisitionTaxBody(form(over)) as unknown as AcquisitionTaxInput);

describe("⑤ 카드 노출", () => {
  it("주택 매매 → 카드 · 사업 구분 · 호 라디오", () => {
    const c = step5(form({}));
    expect(c.textContent).toContain("주거환경개선·재개발사업 취득세 감면 신청");
    expect(has(c, "urbanRedevProject")).toBe(true);
    expect(has(c, "urbanRedevClause")).toBe(true);
  });
  it("증여·상속 선택 시 카드 미노출", () => {
    expect(step5(form({ acquisitionCause: "gift", contractDate: "2025-06-10" })).textContent).not.toContain("주거환경개선·재개발사업 취득세 감면");
    cleanup();
    expect(step5(form({ acquisitionCause: "inheritance" })).textContent).not.toContain("주거환경개선·재개발사업 취득세 감면");
  });
  it("토글 OFF 면 안쪽 칸을 펼치지 않는다", () => {
    const c = step5(form({ isUrbanRedevReduction: false }));
    expect(c.textContent).toContain("주거환경개선·재개발사업 취득세 감면 신청");
    expect(has(c, "urbanRedevProject")).toBe(false);
  });
  it("사업별 호 라벨 — 재개발에만 관리처분계획 주택·체비지(종전)", () => {
    expect(step5(form({})).textContent).not.toContain("관리처분계획 주택 (⑤2호)");
    cleanup();
    const c = step5(rd());
    expect(c.textContent).toContain("관리처분계획 주택 (⑤2호)");
    expect(c.textContent).toContain("체비지·보류지 (종전 §74①)");
  });
  it("현행 ④3호 — 지위·개량 방법·합산분 · 관리처분 인가일 없음", () => {
    const c = step5(form({}));
    expect(has(c, "urbanRedevOwnerStatus")).toBe(true);
    expect(has(c, "urbanRedevImproveMethod")).toBe(true);
    expect(c.querySelector('[data-testid="urban-redev-min-tax-prior"]')).not.toBeNull();
    expect(c.querySelector('[data-testid="urban-redev-mgmt-date"]')).toBeNull();
    expect(has(c, "urbanRedevHousehold")).toBe(false);
  });
  it("현행 ⑤3호 — 관리처분 인가일 · 세대 주택 · 전용면적 칩 · 합산분 없음", () => {
    const c = step5(rd());
    expect(c.querySelector('[data-testid="urban-redev-mgmt-date"]')).not.toBeNull();
    expect(has(c, "urbanRedevHousehold")).toBe(true);
    expect(c.textContent).toContain("59㎡");
    expect(c.textContent).toContain("1단계에서 변경");
    expect(c.querySelector('[data-testid="urban-redev-min-tax-prior"]')).toBeNull();
  });
  it("인가일이 비면 경로 하위 칸이 숨는다", () => {
    const c = step5(form({ urbanRedevPlanApprovalDate: "" }));
    expect(c.querySelector('[data-testid="urban-redev-plan-date"]')).not.toBeNull();
    expect(has(c, "urbanRedevOwnerStatus")).toBe(false);
  });
  it("종전 ⓑ — 승계 여부·청산금·종전 규정 안내 · 승계면 과표 칸", () => {
    const c = step5(legacyB());
    expect(has(c, "urbanRedevIsSuccessor")).toBe(true);
    expect(c.querySelector('[data-testid="urban-redev-liquidation"]')).not.toBeNull();
    expect(c.querySelector('[data-testid="urban-redev-legacy-note"]')?.textContent).toContain("종전 §74①②와 종전 ⑤3호");
    expect(c.querySelector('[data-testid="urban-redev-successor-prior-base"]')).toBeNull();
    cleanup();
    expect(step5(legacyB({ urbanRedevIsSuccessor: "yes" })).querySelector('[data-testid="urban-redev-successor-prior-base"]')).not.toBeNull();
  });
  it("종전 ⓐ — 대상 유형 질문 · 안내", () => {
    const c = step5(rd({ urbanRedevPlanApprovalDate: "2019-12-31" }));
    expect(has(c, "urbanRedevOldScopeType")).toBe(true);
    expect(c.querySelector('[data-testid="urban-redev-legacy-note"]')?.textContent).toContain("종전 지방세특례제한법 §74①·③");
  });
  it("§73 동시 + 2022 이전 취득 → 경고 배너 · 아니면 없음", () => {
    expect(step5(form({ balancePaymentDate: "2022-06-10", isReplacementReduction: true })).querySelector('[data-testid="urban-redev-replacement-conflict"]')).not.toBeNull();
    cleanup();
    expect(step5(form({ isReplacementReduction: true })).querySelector('[data-testid="urban-redev-replacement-conflict"]')).toBeNull();
  });
  it("안내 — 2023 이후는 큰 것 하나 · 2022 이전은 순차 적용", () => {
    expect(step5(form({})).textContent).toContain("감면세액이 큰 것 하나만 적용");
    cleanup();
    expect(step5(form({ balancePaymentDate: "2022-06-10" })).textContent).toContain("§180 종전 단서");
  });
  it("범위 밖 취득일 안내", () => {
    expect(step5(form({ balancePaymentDate: "2019-12-31" })).textContent).toContain("2020.1.1. 전");
    cleanup();
    expect(step5(form({ balancePaymentDate: "2029-01-01" })).textContent).toContain("2028.12.31.");
  });
});

describe("⑦ 결과 카드", () => {
  it("현행 ④3호 — 구분·적용 규정·산식(한국어)·최소납부·감면액·근거", () => {
    const res = run({});
    const t = render(<UrbanRedevReductionDetailCard detail={res.urbanRedevDetail!} />).container.textContent ?? "";
    expect(t).toContain("주거환경개선사업(④)");
    expect(t).toContain("현행 §74④⑤");
    expect(t).toContain("산출세액 5,000,000원이 2,000,000원을 넘어");
    expect(t).toContain("100분의 85");
    expect(t).toContain("4,250,000원");
    expect(t).toContain("근거: 지방세특례제한법 §74④ · 지방세특례제한법 §180 · 지방세특례제한법 §177의2①");
  });
  it("종전 ⓑ — 면제분·과세분 · 종전 규정 · 지방교육세 감면", () => {
    const res = calcAcquisitionTax(buildAcquisitionTaxBody(legacyB()) as unknown as AcquisitionTaxInput);
    const r = render(<UrbanRedevReductionDetailCard detail={res.urbanRedevDetail!} />);
    const t = r.container.textContent ?? "";
    expect(r.getByTestId("urban-redev-route").textContent).toContain("종전 규정 — 재개발 소유자");
    expect(t).toContain("면제분 취득세");
    expect(t).toContain("4,000,000원");
    expect(t).toContain("과세분 과세표준");
    expect(t).toContain("100,000,000원");
    expect(t).toContain("4,150,000원");
    expect(t).toContain("감면되는 지방교육세");
  });
  it("불성립 — 사유(엔진 문구)·요건 미충족", () => {
    const res = run({ urbanRedevOwnerStatus: "none" });
    const t = render(<UrbanRedevReductionDetailCard detail={res.urbanRedevDetail!} />).container.textContent ?? "";
    expect(t).toContain("요건 미충족");
    expect(t).toContain("소유자(상속인 포함)가 아니면");
  });
  it("순차 적용 — 2022 이전 §74 먼저 · 남은 세액에 다른 감면(생애최초) · 라벨이 「주거환경개선·재개발」", () => {
    const res = run({ balancePaymentDate: "2022-08-10", isFirstHome: true });
    expect(res.reductionType).toBe("urban_redev");
    expect(res.stackedReduction).toBeDefined();
    const card = render(<UrbanRedevReductionDetailCard detail={res.urbanRedevDetail!} stacked={res.stackedReduction} />);
    const t = card.getByTestId("urban-redev-stacked").textContent ?? "";
    expect(t).toContain("함께 적용된 다른 감면");
    expect(t).toContain("지방세특례제한법 §180 단서");
    expect(t).toContain("§74 감면 뒤 남은 세액");
    cleanup();
    const rows = render(<ReductionAmountRows result={res} />).container.textContent ?? "";
    expect(rows).toContain("주거환경개선·재개발 감면 — 취득세 (-)");
    expect(rows).toContain("생애최초 감면 — 남은 세액 (-)");
    expect(rows).not.toContain("토지수용 대체취득 감면");
  });
  it("감면 상세 묶음 — 1차 감면 카드에만 순차 적용 블록이 붙는다", () => {
    const res = run({ balancePaymentDate: "2022-08-10", isFirstHome: true });
    const r = render(<ReductionDetailCards result={res} />);
    expect(r.queryByTestId("urban-redev-reduction-detail")).not.toBeNull();
    expect(r.queryByTestId("urban-redev-stacked")).not.toBeNull();
    expect(r.queryByTestId("replacement-reduction-detail")).toBeNull();
  });
});

describe("§74⑥ — 2029년 취득 · 인가일이 기한을 가르는 경우", () => {
  const compulsory = (over: Partial<FormState>) => rd({
    propertyType: "land", urbanRedevClause: "developer_compulsory", balancePaymentDate: "2029-03-02",
    urbanRedevPlanApprovalDate: "2025-05-01", ...over,
  });
  it("관리처분 인가 2026.8.13. 전 — 인가일 두 칸 유지 + 사유 고지", () => {
    const c = step5(compulsory({ urbanRedevMgmtPlanDate: "2026-08-12" }));
    expect(c.querySelector('[data-testid="urban-redev-plan-date"]')).not.toBeNull();
    expect(c.querySelector('[data-testid="urban-redev-mgmt-date"]')).not.toBeNull();
    expect(c.querySelector('[data-testid="urban-redev-sunset"]')?.textContent).toContain("관리처분계획 인가일이 2026.8.13. 전이라");
  });
});
