/**
 * 지방세특례제한법 §177 1호(별장) 「삭제<2023.3.14>」 — 형제 감면 경로(§29①·§92·§73·§31의3·§74·§80·§58의3·§58의2·§36의5·§36의4)
 *
 * 근거: 지방세법 법률 제19230호(2023.3.14. 공포·시행) 부칙 제16조①이 지특법 §177 1호를 삭제했다(부칙 제1조 공포일 시행 ·
 * 제2조 「이 법 시행 이후 납세의무가 성립하는 경우부터」). 기준일은 §20 취득일(2023-03-14 당일 포함).
 * §73②의 「지방세법 제13조제5항에 따른 과세대상」도 같은 법이 §13⑤1호(별장)를 삭제해 기준일이 같다.
 * 감면 조문 본문에 「제177조에도 불구하고」나 독자 제외 문언이 없으므로 2023.3.14. 이후 취득 별장은 §177 제외 대상이 아니다.
 * 선례: AF-03 보완(지역 4감면 pushLuxuryExclusion · regional-housing-luxury-177.anchor.test.ts).
 *
 * 수정 전 실측(별장 결과): 전 경로 「§177」 사유로 감면 0 — 아래 기대값은 같은 시료의 사치성 끔 결과.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { isLuxuryReductionExcluded } from "../../../lib/tax-engine/acquisition-surcharge/luxury";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";
import { buy, build, vet, cal } from "../_helpers/veteran-calamity";
import { replBuy } from "../_helpers/replacement";
import { rentalBuy } from "../_helpers/private-rental";
import { urbanBuild, RD_OWNER } from "../_helpers/urban-redev";
import { bought, built, su, fr } from "./business-fixtures";

type Res = ReturnType<typeof calcAcquisitionTax>;
type X = Partial<AcquisitionTaxInput>;

const VILLA = { isLuxuryProperty: true, luxuryType: "villa" } as X;
const LUX_HOUSING = { isLuxuryProperty: true, luxuryType: "luxury_housing" } as X;
const NO_TYPE = { isLuxuryProperty: true } as X;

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
const paid = (r: Res) => r.totalTaxAfterReduction ?? r.totalTax;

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

describe("2023.3.14. 이후 취득 별장 — 형제 감면에서 §177로 빠지지 않는다(사치성 끔 결과와 같다)", () => {
  for (const [name, run, type, amount, total] of CASES) {
    it(`${name} → ${type} 감면 ${amount.toLocaleString()} · 납부 ${total.toLocaleString()}`, () => {
      const plain = run({});
      expect(plain.reductionType).toBe(type);
      expect(plain.reductionAmount).toBe(amount);
      expect(paid(plain)).toBe(total);
      const v = run(VILLA);
      expect(v.reductionType).toBe(type);
      expect(v.reductionAmount).toBe(amount);
      expect(paid(v)).toBe(total);
      expect(allReasons(v)).not.toContain("§177에 따라");
    });
  }
});

describe("형제 안전망 — 고급주택·유형 미선택은 계속 §177로 제외", () => {
  for (const [name, run, type] of CASES) {
    it(`${name} — 고급주택 · 유형 미선택 → 불성립`, () => {
      for (const x of [LUX_HOUSING, NO_TYPE]) {
        const r = run(x);
        expect(r.reductionType).not.toBe(type);
        // 대체취득(§73①)은 특칙 §73②가 제외 근거 — 나머지 형제는 §177
        expect(allReasons(r)).toContain(name.startsWith("§73") ? "§73②에 따라" : "§177에 따라");
      }
    });
  }
});

describe("경계 — 취득일 2023-03-13(삭제 전)은 제외 유지 · 2023-03-14(시행일 당일)부터 제외 안 함", () => {
  it("§29① 별장 2023-03-13 → §13⑤1호 중과 + 불성립 · 납부 27,300,000", () => {
    const r = vetLoan({ ...VILLA, balancePaymentDate: "2023-03-13", veteranLoanReceiptDate: "2023-03-10" });
    expect(r.reductionType).not.toBe("veteran_loan");
    expect(r.veteranLoanDetail?.ineligibleReasons.join(" ")).toContain("§177에 따라");
    expect(paid(r)).toBe(27_300_000);
  });
  it("§29① 별장 2023-03-14 → 감면 3,000,000 · 납부 0", () => {
    const r = vetLoan({ ...VILLA, balancePaymentDate: "2023-03-14", veteranLoanReceiptDate: "2023-03-10" });
    expect(r.reductionType).toBe("veteran_loan");
    expect(r.reductionAmount).toBe(3_000_000);
    expect(paid(r)).toBe(0);
  });
  it("§36의4 별장 2023-03-13 → 제외 유지 · 문구는 「별장은」(부칙 제19422호 제2조① 소급이라 그 전 취득에도 닿는다)", () => {
    const r = house(500_000_000, "2023-03-13", { ...victim, ...VILLA });
    expect(r.reductionType).not.toBe("jeonse_fraud");
    expect(r.warnings.join(" ")).toContain("인 별장은 지방세특례제한법 §177에 따라");
    // 형제 — 고급주택은 종전 문구
    expect(house(500_000_000, "2025-03-01", { ...victim, ...LUX_HOUSING }).warnings.join(" ")).toContain("인 고급주택은 지방세특례제한법 §177에 따라");
  });
  it("§73① 별장 2023-03-13 → 불성립 · 납부 50,500,000 (§73② 「지방세법 §13⑤ 과세대상」 — 삭제 전)", () => {
    const r = replBuy(500_000_000, 500_000_000, "2023-03-13", {
      ...VILLA, replacementStartDate: "2022-06-01", replacementBasisDate: "2022-12-01", replacementContractDate: "2023-02-01",
    });
    expect(r.reductionType).not.toBe("replacement");
    expect(r.replacementDetail?.ineligibleReasons.join(" ")).toContain("§73②에 따라");
    expect(paid(r)).toBe(50_500_000);
  });
});

describe("isLuxuryReductionExcluded 진리표", () => {
  it.each([
    [{ isLuxuryProperty: false, luxuryType: "villa" }, "2020-01-01", false],
    [{}, "2020-01-01", false],
    [{ isLuxuryProperty: true, luxuryType: "villa" }, "2023-03-13", true],
    [{ isLuxuryProperty: true, luxuryType: "villa" }, "2023-03-14", false],
    [{ isLuxuryProperty: true, luxuryType: "villa" }, "2026-06-01", false],
    [{ isLuxuryProperty: true, luxuryType: "villa" }, undefined, true],
    [{ isLuxuryProperty: true, luxuryType: "golf_course" }, "2026-06-01", true],
    [{ isLuxuryProperty: true, luxuryType: "luxury_housing" }, "2026-06-01", true],
    [{ isLuxuryProperty: true }, "2026-06-01", true],
  ] as const)("%o · %s → %s", (p, d, expected) => {
    expect(isLuxuryReductionExcluded(p, d)).toBe(expected);
  });
});
