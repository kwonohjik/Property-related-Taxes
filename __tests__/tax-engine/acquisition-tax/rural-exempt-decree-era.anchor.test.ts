/**
 * 감면분 농특세 비과세 근거 항 번호의 시기 — 취득세 감면 후속 리뷰 2026-12-22 AF-16(G3-01)
 *
 * 농어촌특별세법 시행령 §4 「법 제4조제12호에서 "대통령령으로 정하는 것"이란 다음 각 호의 감면을 말한다」 목록은
 * 2022.12.31.까지 시행본(영 제32449호 2022.2.18. 시행 · MST 240651 — KoreanLaw 실독)에서 ⑥이었고, 2023.1.1. 시행본
 * (영 제32431호 · MST 240321)에서 ③(증권시장 — 신설 2022.2.15.)이 들어오며 ⑦이 됐다. 5호에 「제16조제1항」·「제58조의2」·「제80조」.
 * 세액(감면분 농특세 0원)은 그대로 — 근거 표기만 시기별로.
 */
import { describe, it, expect } from "vitest";
import { built as bBuilt, bought as bBought, kc, fr } from "./business-fixtures";
import { built as rBuilt, rural } from "./regional-housing-fixtures";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";
import { buy, cal, vet } from "../_helpers/veteran-calamity";
import { replBuy } from "../_helpers/replacement";
import { HI_OWNER, urbanBuild } from "../_helpers/urban-redev";
import { rentalBuy } from "../_helpers/private-rental";

const OLD = "농어촌특별세법 시행령 §4⑥5호";
const NEW = "농어촌특별세법 시행령 §4⑦5호";
const ruralBasis = (b: readonly string[] | undefined) => (b ?? []).filter((s) => s.startsWith("농어촌특별세법 시행령 §4"));

const kcAt = (d: string) => bBuilt(1_000_000_000, { ...kc({ knowledgeCenterRegionCode: "51150" }), usageApprovalDate: d });
const frAt = (d: string) => {
  const y = Number(d.slice(0, 4));
  return bBought("land", 500_000_000, {
    ...fr({ factoryRelocOldOperationStopDate: `${y}-05-01`, factoryRelocNewBusinessStartDate: `${y + 1}-01-10`, factoryRelocOldClosedDate: `${y + 1}-03-31`, factoryRelocConstructionStartDate: `${y}-11-01` }),
    balancePaymentDate: d, registrationDate: d,
  });
};
const rhAt = (d: string) => rBuilt(300_000_000, d, rural({ ruralHousingResidentAtAcq: true }));

describe("AF-16 감면분 농특세 비과세 근거 — 2022.12.31.까지 ⑥5호 · 2023.1.1.부터 ⑦5호", () => {
  it.each([
    ["지식산업센터 §58의2", kcAt, "knowledgeCenterDetail"],
    ["공장 지방 이전 §80", frAt, "factoryRelocDetail"],
    ["농어촌 주택개량 §16", rhAt, "ruralHousingDetail"],
  ] as const)("%s — 2022-06-01·2022-12-31은 ⑥5호, 2023-06-01은 ⑦5호 (결과·상세 근거 모두) · 감면분 농특세 0원", (_, at, key) => {
    for (const [d, want] of [["2022-06-01", OLD], ["2022-12-31", OLD], ["2023-06-01", NEW]] as const) {
      const r = at(d);
      const detail = r[key];
      expect(detail?.isEligible, d).toBe(true);
      expect(r.ruralSpecialTaxOnReduction ?? 0, d).toBe(0);
      expect(ruralBasis(r.legalBasis), d).toEqual([want]);
      expect(ruralBasis(detail?.legalBasis), d).toEqual([want]);
      expect(detail?.warnings.join(" ") ?? "", d).not.toContain(want === OLD ? NEW : OLD);
    }
  });

  it("경계 2023-01-01(영 제32431호 시행일)부터 ⑦5호 — 지식산업센터·농어촌 주택개량", () => {
    expect(ruralBasis(kcAt("2023-01-01").legalBasis)).toEqual([NEW]);
    expect(ruralBasis(rhAt("2023-01-01").legalBasis)).toEqual([NEW]);
  });
});

/**
 * AF-16 보완 — 같은 시행령 §4의 「법 제4조제8호」 목록(§73③·§74④⑤·§92)도 ③(2022.12.31.까지) → ④(2023.1.1.부터)로 밀렸다.
 * KoreanLaw 실독(2026-12-22): 2011.1.1. 시행본(MST 109657)·2022.2.18. 시행본(MST 240651)은 「③ 법 제4조제8호에서 … 제73조제3항,
 * … 제92조 …」 · 「⑥법 제4조제12호 … 5. … 제29조, … 제31조제1항부터 제3항까지, … 제33조 …, 제73조제1항ㆍ제2항 …」.
 * ⑦5호만 시기를 가르면 한 결과 안에 시행본이 다른 항 번호(④ + ⑥5호)가 섞인다(반증 리뷰 지적).
 */
const OLD8 = "농어촌특별세법 시행령 §4③";
const NEW8 = "농어촌특별세법 시행령 §4④";
const seominAt = (d: string) => calcAcquisitionTax({
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 90_000_000, balancePaymentDate: d,
  houseCountAfter: 1, isRegulatedArea: false, areaSqm: 35, isSeominHouseReduction: true, seominHousehold: "one_house", seominResideIntent: true,
} as AcquisitionTaxInput);

describe("AF-16 보완 — 8호 목록 ③/④ · 12호 목록 ⑥5호/⑦5호를 같은 시점(2023.1.1.)으로 가른다", () => {
  it.each([
    ["국가유공자 대부금 §29①", (y: string) => buy("housing", 300_000_000, { areaSqm: 59, ...vet, veteranLoanAmount: 300_000_000, balancePaymentDate: `${y}-06-01`, veteranLoanReceiptDate: `${y}-05-20` }), "veteran_loan", OLD, NEW],
    ["천재지변 §92①", (y: string) => buy("building", 1_000_000_000, { ...cal({ calamityLossDate: `${Number(y) - 1}-03-01`, calamityBuildingValue: 1_000_000_000 }), balancePaymentDate: `${y}-06-01` }), "calamity", OLD8, NEW8],
    ["토지수용 대체취득 §73①", (y: string) => replBuy(400_000_000, 100_000_000, `${y}-06-01`, { replacementStartDate: `${Number(y) - 2}-01-01`, replacementBasisDate: `${y}-01-10`, replacementContractDate: `${y}-03-01` }), "replacement", OLD, NEW],
    ["환매권 매수 §73③", (y: string) => replBuy(400_000_000, 100_000_000, `${y}-06-10`, { replacementPath: "repurchase", replacementStartDate: "2020-01-01", replacementBasisDate: `${y}-06-10`, replacementContractDate: `${y}-06-10` }), "replacement", OLD8, NEW8],
    ["주거환경개선 §74④", (y: string) => urbanBuild(500_000_000, 59, `${y}-06-10`, { ...HI_OWNER, urbanRedevImproveMethod: "self_improve" }), "urban_redev", OLD8, NEW8],
    ["민간임대 §31", (y: string) => rentalBuy(150_000_000, `${y}-06-01`), "private_rental", OLD, NEW],
    ["서민주택 §33②", (y: string) => seominAt(`${y}-06-01`), "seomin_house", OLD, NEW],
  ] as const)("%s — 2022년 취득은 2022.2.18. 시행본 항, 2023년부터 현행 항 · 세액 그대로", (_, at, type, old, cur) => {
    for (const [y, want] of [["2022", old], ["2023", cur]] as const) {
      const r = at(y);
      expect(r.reductionType, y).toBe(type);
      expect(r.reductionAmount, y).toBeGreaterThan(0);
      expect(r.ruralSpecialTaxOnReduction ?? 0, y).toBe(0);
      expect(ruralBasis(r.legalBasis), y).toEqual([want]);
    }
  });

  it("법인 건물 10억 · 2022-06-15 · §92 초과분 + §80 순차 적용 → 근거가 한 시행본(③ · ⑥5호)으로만", () => {
    const at = (y: string) => calcAcquisitionTax({
      acquiredBy: "corporation", houseCountAfter: 1, isRegulatedArea: false, isMetropolitanRegion: false, propertyType: "building", acquisitionCause: "purchase",
      reportedPrice: 1_000_000_000, balancePaymentDate: `${y}-06-15`, registrationDate: `${y}-06-20`,
      isCalamityReduction: true, calamityLossDate: `${Number(y) - 1}-03-01`, calamityOldFloorArea: 100, calamityNewFloorArea: 150, calamityBuildingValue: 1_000_000_000,
      ...fr({ factoryRelocOldOperationStopDate: `${y}-05-01`, factoryRelocNewBusinessStartDate: `${y}-10-10`, factoryRelocOldClosedDate: `${Number(y) + 1}-03-31`, factoryRelocConstructionStartDate: `${y}-11-01` }),
    } as AcquisitionTaxInput);
    const r22 = at("2022");
    expect(r22.reductionType).toBe("calamity");
    expect(r22.stackedReduction?.type).toBe("factory_relocation");
    expect(ruralBasis(r22.legalBasis)).toEqual([OLD8, OLD]);
    expect(ruralBasis(at("2023").legalBasis)).toEqual([NEW8, NEW]);
  });
});

