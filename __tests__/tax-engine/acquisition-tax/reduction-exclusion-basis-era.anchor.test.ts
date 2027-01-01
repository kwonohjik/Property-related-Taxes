/**
 * 감면 제외대상(사치성 재산) 근거 조문의 시점 — 지방세특례제한법은 2011.1.1.~2013.12.31. §93, 2014.1.1.부터 §177
 * (KoreanLaw MCP 시행본 2011.1.1. MST 109467 · 2013.12.5. MST 142645 §93 · 2014.1.1. MST 149369 §177, 문언 동일).
 * 취득일 당시 조문을 적는다. 감면 판정·세액은 바뀌지 않는다.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { reductionExclusionBasis } from "../../../lib/tax-engine/acquisition-surcharge/luxury";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";
import { buy, build, vet, cal } from "../_helpers/veteran-calamity";
import { replBuy } from "../_helpers/replacement";
import { rentalBuy } from "../_helpers/private-rental";
import { urbanBuild, RD_OWNER } from "../_helpers/urban-redev";
import { bought, built, su, fr } from "./business-fixtures";

type Res = ReturnType<typeof calcAcquisitionTax>;
type X = Partial<AcquisitionTaxInput>;

const LUX_HOUSING = { isLuxuryProperty: true, luxuryType: "luxury_housing" } as X;

const house = (price: number, d: string, x: X = {}) =>
  calcAcquisitionTax({
    propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: price,
    balancePaymentDate: d, houseCountAfter: 1, isRegulatedArea: false, areaSqm: 100, ...x,
  } as AcquisitionTaxInput);

const kcBuyer = { acquiredBy: "individual", isKnowledgeCenterReduction: true, knowledgeCenterFirstSale: true, knowledgeCenterSme: true, knowledgeCenterBusinessFacility: true } as X;
const birth = { isBirthChildcare: true, childBirthDate: "2026-01-10", birthOneHomeHousehold: true } as X;
const victim = { isJeonseFraudVictim: true } as X;
const vetLoan = (x: X = {}) => buy("housing", 300_000_000, { ...vet, veteranLoanAmount: 100_000_000, areaSqm: 59, ...x });

const allReasons = (r: Res) => [
  r.veteranLoanDetail, r.calamityDetail, r.replacementDetail, r.privateRentalDetail, r.urbanRedevDetail,
  r.factoryRelocDetail, r.startupDetail, r.knowledgeCenterDetail,
].flatMap((d) => d?.ineligibleReasons ?? []).concat(r.warnings).join(" / ");

/** [경로, 시료(사치성 입력 x) , 기대 감면 유형, 기대 감면액, 기대 납부세액] */
const CASES: Array<[string, (x: X) => Res, string, number, number]> = [
  ["§29① 국가유공자 대부금 2026", (x) => vetLoan(x), "veteran_loan", 3_000_000, 0],
  ["§92① 천재지변 건물 신축 2026", (x) => build(200_000_000, cal(x)), "calamity", 5_600_000, 0],
  ["§73① 대체취득 2025", (x) => replBuy(500_000_000, 500_000_000, "2025-06-10", x), "replacement", 5_000_000, 0],
  ["§31의3② 민간임대 2025", (x) => rentalBuy(150_000_000, "2025-06-10", x), "private_rental", 1_500_000, 0],
  ["§74⑤3호 재개발 소유자 2025", (x) => urbanBuild(500_000_000, 59, "2025-06-10", { ...RD_OWNER, ...x }), "urban_redev", 10_500_000, 3_700_000],
  ["§80① 공장 지방 이전 2026", (x) => bought("land", 1_200_000_000, fr(x)), "factory_relocation", 40_800_000, 8_280_000],
  ["§58의3 창업중소기업 2026", (x) => built(1_000_000_000, su(x)), "startup", 21_000_000, 7_900_000],
  ["§58의2② 지식산업센터 최초 분양 2026", (x) => bought("building", 200_000_000, { ...kcBuyer, ...x }), "knowledge_center", 2_800_000, 5_980_000],
  ["§36의5 출산·양육 2026", (x) => house(500_000_000, "2026-03-01", { ...birth, ...x }), "birth_childcare", 5_000_000, 1_500_000],
  ["§36의4 전세사기피해자 2025", (x) => house(500_000_000, "2025-03-01", { ...victim, ...x }), "jeonse_fraud", 2_000_000, 4_700_000],
];

const OLD = "구 지방세특례제한법 §93";
const text = (r: Res) => `${allReasons(r)} ${[
  r.veteranLoanDetail, r.calamityDetail, r.replacementDetail, r.privateRentalDetail, r.urbanRedevDetail,
  r.factoryRelocDetail, r.startupDetail, r.knowledgeCenterDetail,
].flatMap((d) => d?.legalBasis ?? []).join(" ")}`;

describe("감면 제외 근거 — 취득일 당시 조문", () => {
  it("2013.12.31.까지 §93 · 2014.1.1.부터 §177", () => {
    expect(reductionExclusionBasis("2011-01-01")).toBe(OLD);
    expect(reductionExclusionBasis("2013-12-31")).toBe(OLD);
    expect(reductionExclusionBasis("2014-01-01")).toBe("지방세특례제한법 §177");
    expect(reductionExclusionBasis(undefined)).toBe("지방세특례제한법 §177");
  });
  // 대체취득(§73①)은 특칙 §73②가 제외 근거, §74·§80·§58의2는 2013년 취득이면 범위 밖이 먼저라 제외 문구가 없다
  for (const [name, run] of CASES.filter(([n]) => !/^§(73|74|80|58의2)/.test(n))) {
    it(`${name} — 2013년 취득 고급주택은 §93을 적고 §177을 적지 않는다`, () => {
      const t = text(run({ ...LUX_HOUSING, balancePaymentDate: "2013-06-10", usageApprovalDate: "2013-06-10" }));
      expect(t).toContain(OLD);
      expect(t).not.toContain("지방세특례제한법 §177에");
      expect(t.replaceAll(OLD, "")).not.toMatch(/§177(?!의)/);
    });
  }
  it("생애최초 — 사치성 중과 분기의 고지도 같다", () => {
    const r = house(2_000_000_000, "2013-06-10", { ...LUX_HOUSING, isFirstHome: true } as X);
    expect(r.warnings.join(" ")).toContain(OLD);
  });
});
