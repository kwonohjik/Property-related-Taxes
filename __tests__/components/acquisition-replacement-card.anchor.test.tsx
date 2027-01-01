/**
 * ⑤ Step5 토지수용 등 대체취득 카드 · ⑦ 결과 카드 — 노출 · 칸 분기 · 산식·불성립 사유 (계획 §7·§8)
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Step5 } from "@/components/calc/acquisition/Step5";
import { ReplacementReductionDetailCard } from "@/components/calc/results/acquisition/ReplacementReductionDetailCard";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

afterEach(cleanup);

const form = (over: Partial<FormState>): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "500000000", balancePaymentDate: "2025-06-10", areaSqm: "100", houseCountAfter: "1",
  isReplacementReduction: true, replacementPath: "replacement",
  replacementStartKind: "project_notice", replacementStartDate: "2024-12-01",
  replacementCompensationTotal: "300000000", replacementCompensationUsed: "0",
  replacementBasisDate: "2025-01-10", replacementContractDate: "2025-05-20",
  replacementRegion: "same_sido", replacementAbsentee: "no",
  ...over,
});

const step5 = (f: FormState) =>
  render(<Step5 form={f} set={() => {}} isHousing={f.propertyType === "housing"} isIndividual isGiftLike={false} />).container;

const radio = (c: HTMLElement, name: string, value: string) =>
  c.querySelector<HTMLInputElement>(`input[type="radio"][name="${name}"][value="${value}"]`);
const has = (c: HTMLElement, name: string) => c.querySelector(`input[type="radio"][name="${name}"]`) !== null;

describe("⑤ 카드 노출", () => {
  it("주택 매매 → 카드 · 경로 라디오 · 기간 시기 · 분양 토글", () => {
    const c = step5(form({}));
    expect(c.textContent).toContain("토지수용 등 대체취득 취득세 면제 신청");
    expect(radio(c, "replacementPath", "replacement")).not.toBeNull();
    expect(radio(c, "replacementPath", "repurchase")).not.toBeNull();
    expect(has(c, "replacementStartKind")).toBe(true);
    expect(c.textContent).toContain("건축 중인 주택을 분양받음");
    expect(c.querySelector('[data-testid="replacement-contract-date"] label')?.textContent).toBe("대체 부동산 계약일");
  });
  it("증여·상속 선택 시 카드 미노출", () => {
    expect(step5(form({ acquisitionCause: "gift", contractDate: "2025-06-10" })).textContent).not.toContain("토지수용 등 대체취득");
    cleanup();
    expect(step5(form({ acquisitionCause: "inheritance" })).textContent).not.toContain("토지수용 등 대체취득");
  });
  it("토글 OFF 면 안쪽 칸을 펼치지 않는다", () => {
    const c = step5(form({ isReplacementReduction: false }));
    expect(c.textContent).toContain("토지수용 등 대체취득 취득세 면제 신청");
    expect(has(c, "replacementPath")).toBe(false);
  });
  it("공매·경매·교환도 노출", () => {
    for (const cause of ["auction", "exchange"]) {
      expect(step5(form({ acquisitionCause: cause })).textContent).toContain("토지수용 등 대체취득 취득세 면제 신청");
      cleanup();
    }
  });
  it("환매권이면 대체취득 칸이 전부 숨는다", () => {
    const c = step5(form({ replacementPath: "repurchase" }));
    expect(has(c, "replacementStartKind")).toBe(false);
    expect(has(c, "replacementRegion")).toBe(false);
    expect(has(c, "replacementAbsentee")).toBe(false);
    expect(c.textContent).not.toContain("보상금 합계");
  });
  it("신축 — 「건축허가일」 라벨 · 분양 토글 없음", () => {
    const c = step5(form({ acquisitionCause: "new_construction", usageApprovalDate: "2025-06-10" }));
    expect(c.querySelector('[data-testid="replacement-contract-date"] label')?.textContent).toBe("건축허가일");
    expect(c.textContent).not.toContain("건축 중인 주택을 분양받음");
  });
  it("분양 체크 — 주택 매매만, 분양이면 분양계약일", () => {
    expect(step5(form({ propertyType: "land" })).textContent).not.toContain("건축 중인 주택을 분양받음");
    cleanup();
    expect(step5(form({ replacementIsPresale: true })).textContent).toContain("분양계약일");
  });
  it("지정지역 질문 — 연접 시·도/그 밖만", () => {
    expect(has(step5(form({ replacementRegion: "adjacent_sigungu" })), "replacementInDesignatedArea")).toBe(false);
    cleanup();
    expect(has(step5(form({ replacementRegion: "adjacent_sido" })), "replacementInDesignatedArea")).toBe(true);
    cleanup();
    expect(has(step5(form({ replacementRegion: "other" })), "replacementInDesignatedArea")).toBe(true);
  });
  it("자경농민 토글 — 농지만", () => {
    expect(step5(form({ propertyType: "land_farmland" })).textContent).toContain("자경농민 요건을 갖춘 자가 취득하는 농지");
    cleanup();
    expect(step5(form({})).textContent).not.toContain("자경농민 요건을 갖춘 자가 취득하는 농지");
  });
  it("부재부동산 한 문항 + 기준 hint(농지 거리는 취득일 시점 20/30km)", () => {
    const c = step5(form({ propertyType: "land_farmland" }));
    expect(radio(c, "replacementAbsentee", "yes")).not.toBeNull();
    expect(c.textContent).toContain("30km");
    cleanup();
    expect(step5(form({ propertyType: "land_farmland", balancePaymentDate: "2020-06-10" })).textContent).toContain("20km");
  });
  it("2018.12.31. 이전 — 입증 여부 · 비입증이면 종전 시가표준액 + 새 시가표준액(1단계) 안내", () => {
    const old = { balancePaymentDate: "2018-06-10", replacementBasisDate: "2018-01-10", replacementContractDate: "2018-05-20" };
    expect(has(step5(form(old)), "replacementPriceProven")).toBe(true);
    cleanup();
    const c = step5(form({ ...old, replacementPriceProven: "no", standardValue: "300000000" }));
    expect(c.textContent).toContain("종전 부동산의 사업인정고시일 현재 시가표준액");
    expect(c.textContent).toContain("300000000원");
    expect(c.textContent).toContain("1단계(물건 상세)에서 변경");
    cleanup();
    expect(has(step5(form({})), "replacementPriceProven")).toBe(false);
  });
  it("사치성 칩(읽기 전용) · 안내", () => {
    const c = step5(form({ isLuxuryProperty: true }));
    expect(c.textContent).toContain("해당 — 감면 제외");
    expect(c.textContent).toContain("1단계에서 변경");
    expect(c.textContent).toContain("다른 감면(생애최초 등)과 함께 적용됩니다");
    expect(c.textContent).toContain("남은 초과액 세액에 다른 감면 1건");
    expect(c.textContent).toContain("지장물 보상금");
  });
  it("사치성 칩 — 별장은 2023.3.14. 이후 취득이면 「해당 없음」(엔진 §177 술어와 같다) · 그 전은 「해당 — 감면 제외」", () => {
    expect(step5(form({ isLuxuryProperty: true, luxuryType: "villa" })).textContent).toContain("해당 없음");
    cleanup();
    const before = { isLuxuryProperty: true, luxuryType: "villa", balancePaymentDate: "2023-03-13", replacementStartDate: "2022-06-01", replacementBasisDate: "2022-12-01", replacementContractDate: "2023-02-01" };
    expect(step5(form(before)).textContent).toContain("해당 — 감면 제외");
    cleanup();
    expect(step5(form({ isLuxuryProperty: true, luxuryType: "luxury_housing" })).textContent).toContain("해당 — 감면 제외");
  });
  it("사치성 칩 라벨 — 대체취득 (§73②) · 환매권 (§177) · 경로 미선택은 조문 없음", () => {
    expect(step5(form({ replacementPath: "replacement" })).textContent).toContain("사치성 재산(§73②)");
    cleanup();
    const rep = step5(form({ replacementPath: "repurchase" })).textContent ?? "";
    expect(rep).toContain("사치성 재산(§177)");
    expect(rep).not.toContain("§73②");
    cleanup();
    expect(step5(form({ replacementPath: "repurchase", balancePaymentDate: "2013-06-10" })).textContent).toContain("사치성 재산(구 §93)");
    cleanup();
    const none = step5(form({ replacementPath: "" })).textContent ?? "";
    expect(none).toContain("사치성 재산");
    expect(none).not.toContain("사치성 재산(§");
  });
  it("2011.1.1. 전 취득이면 범위 밖 안내", () => {
    expect(step5(form({ balancePaymentDate: "2010-12-31" })).textContent).toContain("2011.1.1. 전");
  });
});

describe("⑦ 결과 카드", () => {
  const run = (over: Partial<FormState>) =>
    calcAcquisitionTax(buildAcquisitionTaxBody(form(over)) as unknown as AcquisitionTaxInput);

  it("성립 — 산식(한국어 풀어쓰기)·초과액 세액·면제액·근거", () => {
    const d = run({}).replacementDetail!;
    const t = render(<ReplacementReductionDetailCard detail={d} />).container.textContent ?? "";
    expect(t).toContain("초과액 = 취득세 과세표준");
    expect(t).toContain("사용 가능 보상금");
    expect(t).toContain("2,000,000원");
    expect(t).toContain("3,000,000원");
    expect(t).toContain("지방세특례제한법 §73①");
    expect(t).toContain("확인 필요");
  });
  it("환매권 — 전액 면제 표시", () => {
    const d = run({ replacementPath: "repurchase" }).replacementDetail!;
    const t = render(<ReplacementReductionDetailCard detail={d} />).container.textContent ?? "";
    expect(t).toContain("환매권 행사 매수(§73③)");
    expect(t).toContain("5,000,000원");
  });
  it("성립하면 항상 적용 — 미적용 분기·문구가 없다(§180 단서로 다른 감면과 함께 적용)", () => {
    const d = run({ isFirstHome: true }).replacementDetail!;
    const r = render(<ReplacementReductionDetailCard detail={d} />);
    expect(r.queryByTestId("replacement-not-applied")).toBeNull();
    expect(r.container.textContent).not.toContain("미적용");
    expect(r.container.textContent).toContain("면제 취득세");
  });
  it("함께 적용된 다른 감면 — 남은 초과액 세액·산식·감면액", () => {
    const res = run({ isFirstHome: true });
    const r = render(<ReplacementReductionDetailCard detail={res.replacementDetail!} stacked={res.stackedReduction} />);
    const t = r.getByTestId("replacement-stacked").textContent ?? "";
    expect(t).toContain("함께 적용된 다른 감면");
    expect(t).toContain("지방세특례제한법 §180 단서");
    expect(t).toContain("남은 초과액 세액 2,000,000원");
    expect(t).toContain("생애최초");
    expect(t).toContain("2,000,000원");
  });
  it("다른 감면이 없으면 함께 적용 영역이 없다", () => {
    const d = run({}).replacementDetail!;
    expect(render(<ReplacementReductionDetailCard detail={d} />).queryByTestId("replacement-stacked")).toBeNull();
  });
  it("불성립 — 사유(엔진 문구)·요건 미충족", () => {
    const d = run({ replacementAbsentee: "yes" }).replacementDetail!;
    const t = render(<ReplacementReductionDetailCard detail={d} />).container.textContent ?? "";
    expect(t).toContain("요건 미충족");
    expect(t).toContain("부재부동산 소유자");
  });
});
