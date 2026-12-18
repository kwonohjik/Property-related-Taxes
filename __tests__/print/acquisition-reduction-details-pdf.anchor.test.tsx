/**
 * 취득세 PDF — 감면 상세 묶음(자경농지 §6① · 민간임대 §31의3 · 대체취득 §73 · 농업용 시설 §6② · 귀농인 §6④ · 서민주택 §33②)
 * 화면 결과 카드(`ReductionDetailCards`)와 같은 정보가 PDF에 실린다. 엔진 실측 결과를 그대로 넣고 구조 순회로 문구를 확인한다.
 * 문서 전체 렌더(전체·tax-detail 선택)가 던지지 않는지도 본다.
 */
import { describe, it, expect } from "vitest";
import type { ReactNode, ReactElement } from "react";
import { isValidElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { AcquisitionReductionDetailsPdf } from "@/lib/pdf/sections/acquisition-reduction-details-section";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";
import { rentalBuy } from "../tax-engine/_helpers/private-rental";
import { replBuy } from "../tax-engine/_helpers/replacement";

/** 함수 컴포넌트는 호출해 펼치고, react-pdf 기본 요소(Text·View)는 children을 따라간다 */
function texts(node: ReactNode): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(texts);
  if (isValidElement(node)) {
    const el = node as ReactElement<Record<string, unknown>>;
    if (typeof el.type === "function") return texts((el.type as (p: unknown) => ReactNode)(el.props));
    return texts(el.props.children as ReactNode);
  }
  return [];
}
const pdfText = (r: unknown) => texts(<AcquisitionReductionDetailsPdf r={r as never} />).join("\n");
const won = (n: number) => n.toLocaleString("ko-KR");

const farmland = (x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "land_farmland", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: 200_000_000, balancePaymentDate: "2026-06-01", isRegulatedArea: false,
    farmlandOutsideUrbanArea: true, existingFarmlandArea: 0, farmlandArea: 3000, farmlandLocationDistance: 10,
    ...x,
  } as AcquisitionTaxInput);
const selfFarm = (x: Partial<AcquisitionTaxInput> = {}) =>
  farmland({ isSelfCultivatedFarmer: true, nonFarmIncomeBelowLimit: true, farmingYears: 5, ...x });
const returnFarm = (x: Partial<AcquisitionTaxInput> = {}) =>
  farmland({
    isReturnFarmerReduction: true, returnFarmDate: "2024-06-01",
    returnFarmerPriorResidence: true, returnFarmerNoFarming1yr: true, returnFarmerRuralResidence: true, ...x,
  });
const facility = (x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "building", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: 100_000_000, balancePaymentDate: "2026-06-01", isRegulatedArea: false,
    isAgriFacilityReduction: true, agriFacilityKind: "greenhouse", farmerResidesNearOwnFarmland: true,
    farmingYears: 5, nonFarmIncomeBelowLimit: true, farmlandOutsideUrbanArea: true, farmlandLocationDistance: 10,
    ...x,
  } as AcquisitionTaxInput);
const seomin = (x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: 90_000_000, balancePaymentDate: "2026-06-01", houseCountAfter: 1, isRegulatedArea: false, areaSqm: 35,
    isSeominHouseReduction: true, seominHousehold: "one_house", seominResideIntent: true,
    ...x,
  } as AcquisitionTaxInput);

describe("자경농지 §6①", () => {
  it("성립 — 감면 취득세 3,000,000", () => {
    const r = selfFarm();
    expect(r.selfCultivationReductionDetail?.isEligible).toBe(true);
    const t = pdfText(r);
    expect(t).toContain("자경농지 감면 (지특법 §6①)");
    expect(t).toContain("감면 취득세 (50% 감면)");
    expect(t).toContain("3,000,000");
    expect(t).toContain("근거: 지방세특례제한법 §6① · 지방세특례제한법 시행령 §3①②");
  });
  it("불성립 — 기한 경과 사유", () => {
    const t = pdfText(selfFarm({ balancePaymentDate: "2027-01-01" }));
    expect(t).toContain("요건 미충족 — 감면 미적용");
    expect(t).toContain("감면 기한 경과");
    expect(t).not.toContain("감면 취득세 (50% 감면)");
    expect(t).toContain("근거: 지방세특례제한법 §6① · 지방세특례제한법 시행령 §3①②");
  });
});

describe("민간임대사업자 §31의3", () => {
  it("성립 — 조문·경로·구분·감면 취득세·근거", () => {
    const r = rentalBuy(150_000_000, "2025-06-10");
    const d = r.privateRentalDetail!;
    expect(d.isEligible).toBe(true);
    const t = pdfText(r);
    expect(t).toContain("민간임대사업자 감면 (지특법 §31의3①②)");
    expect(t).toContain("감면 경로: 건축주로부터 최초 분양·유상거래로 취득");
    expect(t).toContain("감면 구분:");
    expect(t).toContain("감면 취득세");
    expect(t).toContain(won(d.amount));
    expect(t).toContain(`근거: ${d.legalBasis.join(" · ")}`);
  });
});

describe("토지수용 대체취득 §73 + 함께 적용된 생애최초(§180 단서)", () => {
  it("면제 취득세 3,000,000 · 초과액 세액 2,000,000 · 다른 감면 2,000,000", () => {
    const r = replBuy(500_000_000, 300_000_000, "2025-06-10", { isFirstHome: true });
    expect(r.stackedReduction?.type).toBe("first_home");
    const t = pdfText(r);
    expect(t).toContain("토지수용 등 대체취득 면제 (지특법 §73)");
    expect(t).toContain("구분: 대체취득(§73①)");
    expect(t).toContain("초과액에 부과하는 취득세");
    expect(t).toContain("면제 취득세");
    expect(t).toContain("3,000,000");
    expect(t).toContain("면제되는 지방교육세");
    expect(t).toContain("§73 면제 뒤 남은 초과액 세액 2,000,000원에 적용합니다.");
    expect(t).toContain("지방세특례제한법 §180 단서");
    expect(t).toContain(`${r.stackedReduction!.label} 취득세 감면`);
  });
});

describe("농업용 시설 §6② · 귀농인 §6④ · 서민주택 §33②", () => {
  it("농업용 시설 — 감면율 50% · 감면 취득세 2,000,000", () => {
    const t = pdfText(facility());
    expect(t).toContain("농업용 시설 감면 (지특법 §6②)");
    expect(t).toContain("감면율");
    expect(t).toContain("50%");
    expect(t).toContain("2,000,000");
  });
  it("귀농인 — 면적 한도 초과 4만㎡ → 경감 대상 면적 비율 · 감면 2,250,000", () => {
    const r = returnFarm({ farmlandArea: 40_000 });
    expect(r.returnFarmerDetail?.eligibleAreaShare).toBeDefined();
    const t = pdfText(r);
    expect(t).toContain("귀농인 감면 (지특법 §6④)");
    expect(t).toContain("경감 대상 면적 — 취득 면적 40,000㎡ 중");
    expect(t).toContain("2,250,000");
  });
  it("귀농인 불성립 — 요건 미확인 사유", () => {
    const r = returnFarm({ returnFarmerPriorResidence: undefined });
    expect(r.returnFarmerDetail?.isEligible).toBe(false);
    const t = pdfText(r);
    expect(t).toContain("요건 미충족 — 감면 미적용");
    for (const x of r.returnFarmerDetail!.ineligibleReasons) expect(t).toContain(`• ${x}`);
  });
  it("서민주택 — 감면율 100% · 면제 취득세 900,000", () => {
    const t = pdfText(seomin());
    expect(t).toContain("서민주택 면제 (지특법 §33②)");
    expect(t).toContain("100%");
    expect(t).toContain("면제 취득세");
    expect(t).toContain("900,000");
  });
});

describe("감면 상세가 없으면 아무것도 싣지 않는다", () => {
  it("일반 매매", () => {
    expect(pdfText(seomin({ isSeominHouseReduction: false }))).toBe("");
  });
});

describe("문서 전체 렌더 성공(전체·tax-detail 선택)", () => {
  const cases = {
    selfFarm: selfFarm(),
    rental: rentalBuy(150_000_000, "2025-06-10"),
    replacement: replBuy(500_000_000, 300_000_000, "2025-06-10", { isFirstHome: true }),
    facility: facility(),
    returnFarm: returnFarm({ farmlandArea: 40_000 }),
    seomin: seomin(),
  };
  for (const [name, r] of Object.entries(cases)) {
    it(name, async () => {
      for (const ids of [undefined, ["tax-detail"]]) {
        const buf = await renderToBuffer(
          <ResultPdfDocument taxType="acquisition" taxTypeLabel="취득세" createdAt="2026-12-18" resultData={r as never} selectedSectionIds={ids} />,
        );
        expect(buf.length).toBeGreaterThan(1000);
      }
    });
  }
});
