/**
 * ⑤ Step5 국가유공자 대부금(§29①)·천재지변(§92) 카드 · ⑦ 결과 카드 — 노출 · 칸 분기 · 배너 · 산식·근거 줄·불성립 사유 · 순차 적용 라벨 (계획 §7)
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Step5 } from "@/components/calc/acquisition/Step5";
import { ReductionAmountRows } from "@/components/calc/results/acquisition/AcquisitionReductionCards";
import { ReductionDetailCards } from "@/components/calc/results/acquisition/AcquisitionReductionCards";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

afterEach(cleanup);

const vet = (over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "300000000", balancePaymentDate: "2026-06-01", areaSqm: "59", houseCountAfter: "1",
  isVeteranLoanReduction: true, veteranLoanReceiptDate: "2026-05-20",
  ...over,
});
const cal = (over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "building", acquisitionCause: "new_construction", acquiredBy: "individual",
  constructionCost: "200000000", usageApprovalDate: "2026-06-01", houseCountAfter: "0",
  isCalamityReduction: true, calamityLossDate: "2025-03-01", calamityOldFloorArea: "100", calamityNewFloorArea: "120",
  ...over,
});

const step5 = (f: FormState) =>
  render(<Step5 form={f} set={() => {}} isHousing={f.propertyType === "housing"} isIndividual={f.acquiredBy === "individual"} isGiftLike={false} />).container;
const tid = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`);
const run = (f: FormState) => calcAcquisitionTax(buildAcquisitionTaxBody(f) as unknown as AcquisitionTaxInput);
const detailText = (r: ReturnType<typeof run>) => render(<ReductionDetailCards result={r} />).container.textContent ?? "";

describe("⑤ §29① 카드", () => {
  it("개인 매매 → 카드 · 수령일 · 85㎡ 이하 주택은 대부금 칸 없음", () => {
    const c = step5(vet());
    expect(tid(c, "veteran-loan-card")).not.toBeNull();
    expect(tid(c, "veteran-loan-receipt-date")).not.toBeNull();
    expect(tid(c, "veteran-loan-amount")).toBeNull();
    expect(c.textContent).toContain("85㎡ 이하 주택이면 대부금 초과분도 면제 (1호)");
    expect(tid(c, "veteran-loan-receipt-preview")?.textContent).toBe("취득일 전 수령 — 취득일(2026-06-01)보다 12일 앞섭니다");
  });
  it("85㎡ 초과 주택 · 토지는 대부금 칸이 있다", () => {
    expect(tid(step5(vet({ areaSqm: "100" })), "veteran-loan-amount")).not.toBeNull();
    cleanup();
    expect(tid(step5(vet({ propertyType: "land" })), "veteran-loan-amount")).not.toBeNull();
  });
  it("증여 · 법인 · 상속에는 카드가 없다 (V-11)", () => {
    expect(tid(step5(vet({ acquisitionCause: "gift", contractDate: "2026-06-01" })), "veteran-loan-card")).toBeNull();
    cleanup();
    expect(tid(step5(vet({ acquiredBy: "corporation" })), "veteran-loan-card")).toBeNull();
    cleanup();
    expect(tid(step5(vet({ acquisitionCause: "inheritance" })), "veteran-loan-card")).toBeNull();
  });
  it("토글 OFF 면 안쪽 칸을 펼치지 않는다 · 일몰은 경고만", () => {
    const off = step5(vet({ isVeteranLoanReduction: false }));
    expect(tid(off, "veteran-loan-card")).not.toBeNull();
    expect(tid(off, "veteran-loan-receipt-date")).toBeNull();
    cleanup();
    const sunset = step5(vet({ balancePaymentDate: "2027-01-01" }));
    expect(tid(sunset, "veteran-loan-out-of-range")?.textContent).toContain("2026.12.31.");
    expect(tid(sunset, "veteran-loan-receipt-date")).toBeNull();
  });
  it("생애최초 ON이면 §180 배너", () => {
    expect(tid(step5(vet({ isFirstHome: true })), "veteran-loan-stack-banner")?.textContent).toContain("생애최초 주택 감면도 함께 켜져 있습니다");
    cleanup();
    expect(tid(step5(vet()), "veteran-loan-stack-banner")).toBeNull();
  });
});

describe("⑤ §92 카드", () => {
  it("① 신축 → 멸실일 · 연면적 · 건축물분 칸 없음(과세표준 전체) · 미리보기", () => {
    const c = step5(cal());
    expect(tid(c, "calamity-card")).not.toBeNull();
    expect(tid(c, "calamity-loss-date")).not.toBeNull();
    expect(tid(c, "calamity-old-area")).not.toBeNull();
    expect(tid(c, "calamity-building-value")).toBeNull();
    expect(tid(c, "calamity-build-cause-note")).not.toBeNull();
    expect(tid(c, "calamity-loss-preview")?.textContent).toBe("멸실일부터 457일 — 2년 이내(2027-03-01까지)");
    expect(c.textContent).toContain("대법원 2016두50044");
  });
  it("① 매매 → 건축물분 칸", () => {
    const c = step5(cal({ acquisitionCause: "purchase", reportedPrice: "200000000", balancePaymentDate: "2026-06-01", usageApprovalDate: "" }));
    expect(tid(c, "calamity-building-value")).not.toBeNull();
    expect(tid(c, "calamity-build-cause-note")).toBeNull();
  });
  it("⑤ 상속 → 관계 라디오 · 확인 토글 · ① 칸 없음", () => {
    const c = step5(cal({ propertyType: "housing", acquisitionCause: "inheritance", balancePaymentDate: "2026-06-01", standardValue: "300000000", areaSqm: "59" }));
    expect(tid(c, "calamity-relation")).not.toBeNull();
    expect(tid(c, "calamity-death-confirmed")).not.toBeNull();
    expect(tid(c, "calamity-loss-date")).toBeNull();
    expect(c.textContent).toContain("특별재난지역 선포 재난으로 사망한 사람");
  });
  it("상속개시 2023 → 범위 밖 경고 · 증여·토지 매매·법인 상속에는 카드가 없다", () => {
    const old = step5(cal({ propertyType: "housing", acquisitionCause: "inheritance", balancePaymentDate: "2023-12-31", standardValue: "300000000" }));
    expect(tid(old, "calamity-out-of-range")?.textContent).toContain("2024.1.1.");
    expect(tid(old, "calamity-relation")).toBeNull();
    cleanup();
    expect(tid(step5(cal({ acquisitionCause: "gift", contractDate: "2026-06-01" })), "calamity-card")).toBeNull();
    cleanup();
    expect(tid(step5(cal({ propertyType: "land", acquisitionCause: "purchase", balancePaymentDate: "2026-06-01" })), "calamity-card")).toBeNull();
    cleanup();
    expect(tid(step5(cal({ propertyType: "housing", acquisitionCause: "inheritance", acquiredBy: "corporation", balancePaymentDate: "2026-06-01" })), "calamity-card")).toBeNull();
  });
  it("DS-4 §73 ON → 큰 1건 배너 · 생애최초 ON → 남은 초과분 배너", () => {
    const c = step5(cal({ propertyType: "housing", acquisitionCause: "purchase", reportedPrice: "500000000", balancePaymentDate: "2026-06-01", usageApprovalDate: "", calamityBuildingValue: "100000000", areaSqm: "59", isReplacementReduction: true, isFirstHome: true }));
    expect(tid(c, "calamity-replacement-banner")?.textContent).toContain("감면세액이 큰 1건만 적용됩니다");
    expect(tid(c, "calamity-stack-banner")?.textContent).toContain("생애최초 주택 감면도 함께 켜져 있습니다");
    cleanup();
    expect(tid(step5(cal()), "calamity-replacement-banner")).toBeNull();
  });
});

describe("⑤ §177 사치성 안내 — 엔진과 같은 술어(별장은 2023.3.14. 이후 취득이면 제외 아님)", () => {
  const LUX_NOTE = "사치성 재산은 감면 대상이 아닙니다";
  it("§29① 별장 2026 → 안내 없음 · 2023-03-13 → 안내 · 고급주택 2026 → 안내", () => {
    expect(step5(vet({ isLuxuryProperty: true, luxuryType: "villa" })).textContent).not.toContain(LUX_NOTE);
    cleanup();
    expect(step5(vet({ isLuxuryProperty: true, luxuryType: "villa", balancePaymentDate: "2023-03-13", veteranLoanReceiptDate: "2023-03-10" })).textContent).toContain(LUX_NOTE);
    cleanup();
    expect(step5(vet({ isLuxuryProperty: true, luxuryType: "luxury_housing" })).textContent).toContain(LUX_NOTE);
  });
  it("§92 건물 신축 별장 2026 → 안내 없음(건물도 취득일로 판정) · 2023-03-13 → 안내", () => {
    expect(step5(cal({ isLuxuryProperty: true, luxuryType: "villa" })).textContent).not.toContain(LUX_NOTE);
    cleanup();
    expect(step5(cal({ isLuxuryProperty: true, luxuryType: "villa", usageApprovalDate: "2023-03-13", calamityLossDate: "2022-03-01" })).textContent).toContain(LUX_NOTE);
  });
  it("화면 안내 = 엔진 판정(§29① 별장 2026 성립 · 2023-03-13 불성립)", () => {
    expect(run(vet({ isLuxuryProperty: true, luxuryType: "villa" })).reductionType).toBe("veteran_loan");
    expect(run(vet({ isLuxuryProperty: true, luxuryType: "villa", balancePaymentDate: "2023-03-13", veteranLoanReceiptDate: "2023-03-10" })).reductionType).not.toBe("veteran_loan");
  });
});

describe("⑦ 결과 카드 — 산식·근거 줄·사유", () => {
  it("§29① 1호 — 산식 · 구분 · 수령 기한 · 면제 취득세 · 근거 줄", () => {
    const t = detailText(run(vet()));
    expect(t).toContain("국가유공자 대부금 감면 (지특법 §29①)");
    expect(t).toContain("구분: 전용 85㎡ 이하 주택(1호)");
    expect(t).toContain("대부금 수령 기한: 2026-07-31");
    expect(t).toContain("산출 취득세 3,000,000원 전액 면제");
    expect(t).toContain("면제 취득세");
    expect(t).toContain("근거: 지방세특례제한법 §29① · 지방세특례제한법 §177의2①2호 · 농어촌특별세법 시행령 §4⑦5호");
  });
  it("§29① 2호 — 초과분 과세표준 · 초과분 취득세 · 줄어드는 지방교육세·농특세", () => {
    const r = run(vet({ areaSqm: "100", reportedPrice: "500000000", veteranLoanAmount: "200000000" }));
    const t = detailText(r);
    expect(t).toContain("대부금 초과분 300,000,000원 = 과세표준 500,000,000원 − 대부금 200,000,000원");
    expect(t).toContain("초과분 과세표준");
    expect(t).toContain("초과분에 부과하는 취득세");
    expect(t).toContain("줄어드는 지방교육세");
    expect(t).toContain("줄어드는 농어촌특별세(본세분)");
  });
  it("§29① 불성립 — 엔진 사유 그대로", () => {
    const r = run(vet({ veteranLoanReceiptDate: "2026-08-01" }));
    const t = detailText(r);
    expect(t).toContain("요건 미충족 — 감면 미적용");
    for (const x of r.veteranLoanDetail!.ineligibleReasons) expect(t).toContain(`• ${x}`);
    expect(t).toContain("근거: 지방세특례제한법 §29①");
  });
  it("§92① — 산식 변수명 라벨 · 기한 · 근거 줄", () => {
    const r = run(cal());
    const t = detailText(r);
    expect(t).toContain("천재지변 피해 감면 (지특법 §92)");
    expect(t).toContain("구분: 복구·대체취득(§92①)");
    expect(t).toContain("복구·대체취득 기한: 2027-03-01");
    expect(t).toContain("120㎡");
    expect(t).toContain("100㎡");
    expect(t).toContain("20㎡");
    expect(t).toContain("근거: 지방세특례제한법 §92① · 지방세특례제한법 §177의2①2호 · 농어촌특별세법 시행령 §4④");
  });
  it("§92⑤ — 전액 면제 산식 · 근거 §92⑤", () => {
    const t = detailText(run(cal({ propertyType: "housing", acquisitionCause: "inheritance", balancePaymentDate: "2026-06-01", standardValue: "300000000", areaSqm: "59", houseCountAfter: "1", calamityBereavedRelation: "child", calamityDeathConfirmed: true })));
    expect(t).toContain("구분: 유족 상속(§92⑤)");
    expect(t).toContain("천재지변 피해 감면(유족 상속) — 산출 취득세");
    expect(t).toContain("근거: 지방세특례제한법 §92⑤");
  });
  it("§92 1차 + 생애최초 — 함께 적용된 다른 감면 줄 · 감면 행 분리 라벨", () => {
    const f = cal({ propertyType: "housing", acquisitionCause: "purchase", reportedPrice: "500000000", balancePaymentDate: "2026-06-01", usageApprovalDate: "", constructionCost: "", calamityBuildingValue: "300000000", areaSqm: "59", houseCountAfter: "1", isFirstHome: true });
    const r = run(f);
    expect(r.reductionType).toBe("calamity");
    expect(r.stackedReduction?.type).toBe("first_home");
    const t = detailText(r);
    expect(t).toContain("함께 적용된 다른 감면");
    expect(t).toContain("§92 면제 뒤 남은 초과분 세액");
    // §73 카드가 없으므로 stacked는 §92 카드에만
    expect(t.match(/함께 적용된 다른 감면/g)?.length).toBe(1);
    const rows = render(<ReductionAmountRows result={r} />).container.textContent ?? "";
    expect(rows).toContain("천재지변 피해 감면 — 취득세 (-)2,500,000생애최초 감면 — 남은 초과액 세액 (-)2,000,000");
  });
});
