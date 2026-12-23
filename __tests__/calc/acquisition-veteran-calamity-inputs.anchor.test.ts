/**
 * 국가유공자 대부금(§29①)·천재지변 피해(§92①⑤) 화면 입력 — 술어 · ④ 변환 · ⑧ 검증 · ③ 복원 · ⑫ 통과 격자
 * (계획: docs/00-pm/acquisition-veteran-calamity-29-92.plan.md §4·§7·§8 · D-6·D-7·D-8·D-10)
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { calamityFlags } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { calamityLossPreview } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { otherReductionNames } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { veteranLoanFlags } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { veteranReceiptPreview } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

/** V-1 — 2026-06-01 개인 · 주택 59㎡ 매매 3억 · 1주택 · 대부금 수령 2026-05-20 */
const vet = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "300000000", balancePaymentDate: "2026-06-01", areaSqm: "59", natHousingKind: "collective", houseCountAfter: "1",
  isVeteranLoanReduction: true, veteranLoanReceiptDate: "2026-05-20",
  ...p,
});
/** C-2 — 건물 신축 공사비 2억 · 멸실 2025-03-01 · 연면적 100 → 120 */
const calBuild = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "building", acquisitionCause: "new_construction", acquiredBy: "individual",
  constructionCost: "200000000", usageApprovalDate: "2026-06-01", houseCountAfter: "0",
  isCalamityReduction: true, calamityLossDate: "2025-03-01", calamityOldFloorArea: "100", calamityNewFloorArea: "120",
  ...p,
});
/** C-4 — 건물 매매 2억 · 건축물분 2억 · 100 → 120 */
const calBuy = (p: Partial<FormState> = {}): FormState => calBuild({
  acquisitionCause: "purchase", reportedPrice: "200000000", balancePaymentDate: "2026-06-01", usageApprovalDate: "", constructionCost: "",
  calamityBuildingValue: "200000000", ...p,
});
/** C-7 — 주택 59㎡ 상속 시가표준액 3억 · 자녀 · 사망 확인 */
const calInherit = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing", acquisitionCause: "inheritance", acquiredBy: "individual",
  standardValue: "300000000", balancePaymentDate: "2026-06-01", areaSqm: "59", natHousingKind: "collective", houseCountAfter: "1",
  isCalamityReduction: true, calamityBereavedRelation: "child", calamityDeathConfirmed: true,
  ...p,
});

const vetKeys = (b: Record<string, unknown>) => Object.keys(b).filter((k) => k.startsWith("veteranLoan") || k === "isVeteranLoanReduction");
const calKeys = (b: Record<string, unknown>) => Object.keys(b).filter((k) => k.startsWith("calamity") || k === "isCalamityReduction");
const parse = (f: FormState) => {
  const body = buildAcquisitionTaxBody(f);
  const parsed = acquisitionTaxInputSchema.safeParse(body);
  expect(parsed.success).toBe(true);
  return { body, data: (parsed.success ? parsed.data : {}) as Record<string, unknown> };
};
const engineOf = (f: FormState) => calcAcquisitionTax(parse(f).data as unknown as AcquisitionTaxInput);

describe("술어 격자 — §29① 카드 노출 (원인 × 취득자 × 물건)", () => {
  const grid: [string, Partial<FormState>, boolean][] = [
    ["매매", {}, true],
    ["공매·경매", { acquisitionCause: "auction" }, true],
    ["교환", { acquisitionCause: "exchange" }, true],
    ["신축", { acquisitionCause: "new_construction", usageApprovalDate: "2026-06-01" }, true],
    ["증축", { acquisitionCause: "extension", usageApprovalDate: "2026-06-01" }, true],
    ["개축", { acquisitionCause: "reconstruction", usageApprovalDate: "2026-06-01" }, true],
    ["토지", { propertyType: "land" }, true],
    ["농지", { propertyType: "land_farmland" }, true],
    ["건물", { propertyType: "building" }, true],
    ["V-11 증여", { acquisitionCause: "gift", contractDate: "2026-06-01" }, false],
    ["V-11 부담부증여", { acquisitionCause: "burdened_gift", contractDate: "2026-06-01" }, false],
    ["상속", { acquisitionCause: "inheritance" }, false],
    ["V-11 법인", { acquiredBy: "corporation" }, false],
    ["현물출자", { acquisitionCause: "in_kind_investment" }, false],
    ["간주취득", { acquisitionCause: "deemed_major_shareholder" }, false],
    ["선박", { propertyType: "ship" }, false],
  ];
  it.each(grid)("%s → 카드 %s", (_n, p, expected) => {
    expect(veteranLoanFlags(vet(p)).visible).toBe(expected);
  });
  it("칸 — 85㎡ 이하 주택(1호)은 대부금 칸 없음 · 85.01㎡·비주택은 있음 · 면적 미입력은 호 미정", () => {
    expect(veteranLoanFlags(vet({ areaSqm: "85" }))).toMatchObject({ on: true, clause: "ho1", receiptDate: true, loanAmount: false });
    expect(veteranLoanFlags(vet({ areaSqm: "85.004" })).clause).toBe("ho1");
    expect(veteranLoanFlags(vet({ areaSqm: "85.01" }))).toMatchObject({ clause: "ho2", loanAmount: true });
    expect(veteranLoanFlags(vet({ propertyType: "land" }))).toMatchObject({ clause: "ho2", loanAmount: true });
    expect(veteranLoanFlags(vet({ areaSqm: "" })).clause).toBeUndefined();
    expect(veteranLoanFlags(vet({ areaSqm: "" })).loanAmount).toBe(false);
  });
  it("D-8 시점 — 2010-12-31 범위 밖 · 2011-01-01 · 2026-12-31 안 · 2027-01-01 일몰(칸 없음)", () => {
    expect(veteranLoanFlags(vet({ balancePaymentDate: "2010-12-31" }))).toMatchObject({ on: false, outOfRange: true, receiptDate: false });
    expect(veteranLoanFlags(vet({ balancePaymentDate: "2011-01-01" })).on).toBe(true);
    expect(veteranLoanFlags(vet({ balancePaymentDate: "2026-12-31" })).on).toBe(true);
    expect(veteranLoanFlags(vet({ balancePaymentDate: "2027-01-01" }))).toMatchObject({ on: false, outOfRange: true });
  });
  it("토글 OFF면 칸·범위 밖 표시가 없다", () => {
    expect(veteranLoanFlags(vet({ isVeteranLoanReduction: false }))).toMatchObject({ visible: true, on: false, outOfRange: false });
  });
});

describe("술어 격자 — §92 카드 노출·경로 (원인 × 물건 × 취득자)", () => {
  const grid: [string, FormState, "building" | "bereaved" | undefined][] = [
    ["신축 건물", calBuild(), "building"],
    ["증축 주택", calBuild({ propertyType: "housing", acquisitionCause: "extension" }), "building"],
    ["개축 건물", calBuild({ acquisitionCause: "reconstruction" }), "building"],
    ["매매 건물", calBuy(), "building"],
    ["경매 주택", calBuy({ propertyType: "housing", acquisitionCause: "auction" }), "building"],
    ["교환 건물", calBuy({ acquisitionCause: "exchange" }), "building"],
    ["법인 매매 건물(① 개인·법인 모두)", calBuy({ acquiredBy: "corporation" }), "building"],
    ["매매 토지(① 토지 제외)", calBuy({ propertyType: "land" }), undefined],
    ["매매 농지(① 토지 제외)", calBuy({ propertyType: "land_farmland" }), undefined],
    ["C-13 선박", calBuy({ propertyType: "ship" }), undefined],
    ["증여(Q-3)", calBuy({ acquisitionCause: "gift", contractDate: "2026-06-01" }), undefined],
    ["부담부증여", calBuy({ acquisitionCause: "burdened_gift", contractDate: "2026-06-01" }), undefined],
    ["간주취득(Q-5)", calBuy({ acquisitionCause: "deemed_renovation" }), undefined],
    ["상속 주택(⑤)", calInherit(), "bereaved"],
    ["상속 토지(⑤)", calInherit({ propertyType: "land" }), "bereaved"],
    ["상속 건물(⑤)", calInherit({ propertyType: "building" }), "bereaved"],
    ["농지 상속(⑤)", calInherit({ propertyType: "land_farmland", acquisitionCause: "inheritance_farmland" }), "bereaved"],
    ["상속 법인(⑤ 개인만)", calInherit({ acquiredBy: "corporation" }), undefined],
  ];
  it.each(grid)("%s → %s", (_n, f, path) => {
    expect(calamityFlags(f).path).toBe(path);
    expect(calamityFlags(f).visible).toBe(path !== undefined);
  });
  it("칸 — ① 신축은 건축물분 칸 없음 · 매매는 있음 · ⑤는 관계·확인", () => {
    expect(calamityFlags(calBuild())).toMatchObject({ on: true, lossDate: true, floorAreas: true, buildingValue: false, buildCause: true, bereaved: false });
    expect(calamityFlags(calBuy())).toMatchObject({ lossDate: true, floorAreas: true, buildingValue: true, buildCause: false });
    expect(calamityFlags(calInherit())).toMatchObject({ bereaved: true, lossDate: false, floorAreas: false, buildingValue: false });
  });
  it("D-8 시점 — ① 2010-12-31 범위 밖 · ⑤ 2023-12-31 범위 밖 · ⑤ 2024-01-01 안", () => {
    expect(calamityFlags(calBuild({ usageApprovalDate: "2010-12-31" }))).toMatchObject({ on: false, outOfRange: true, lossDate: false });
    expect(calamityFlags(calBuild({ usageApprovalDate: "2011-01-01" })).on).toBe(true);
    expect(calamityFlags(calInherit({ balancePaymentDate: "2023-12-31" }))).toMatchObject({ on: false, outOfRange: true, bereaved: false });
    expect(calamityFlags(calInherit({ balancePaymentDate: "2024-01-01" })).on).toBe(true);
  });
  it("원인 안내 문구는 엔진 era — 2019 전 「소실·도괴」 포함", () => {
    expect(calamityFlags(calBuild({ usageApprovalDate: "2018-06-01" })).regime.causeHint).toContain("소실");
    expect(calamityFlags(calBuild()).regime.causeHint).not.toContain("소실");
  });
});

describe("술어 ↔ 엔진 — 화면에 카드가 있으면 엔진이 대상 원인·물건 사유로 불성립시키지 않는다", () => {
  const causes = ["purchase", "auction", "exchange", "new_construction", "extension", "reconstruction", "gift", "burdened_gift", "inheritance", "inheritance_farmland", "donation"];
  const props = ["housing", "land", "land_farmland", "building"];
  it("§29① — 원인 × 물건 전수", () => {
    for (const cause of causes) for (const propertyType of props) {
      const f = vet({ acquisitionCause: cause, propertyType, contractDate: "2026-06-01", usageApprovalDate: "2026-06-01", areaSqm: "59", veteranLoanAmount: "100000000", encumbrance: "100000000" });
      const body = buildAcquisitionTaxBody({ ...f, isVeteranLoanReduction: true });
      const r = calcAcquisitionTax(acquisitionTaxInputSchema.parse(body) as unknown as AcquisitionTaxInput);
      const reasons = (r.veteranLoanDetail?.ineligibleReasons ?? []).join(" ");
      const scopeFail = /취득 원인이|물건 유형이/.test(reasons);
      expect(scopeFail, `${cause}/${propertyType}`).toBe(!veteranLoanFlags(f).visible && r.veteranLoanDetail !== undefined);
    }
  });
  it("§92 — 원인 × 물건 전수 (카드가 없으면 body에 토글이 없어 엔진이 판정하지 않는다)", () => {
    for (const cause of causes) for (const propertyType of props) {
      const f = calBuild({ acquisitionCause: cause, propertyType, contractDate: "2026-06-01", balancePaymentDate: "2026-06-01", usageApprovalDate: "2026-06-01", calamityBuildingValue: "100000000", standardValue: "300000000", reportedPrice: "300000000", encumbrance: "100000000" });
      const body = buildAcquisitionTaxBody(f);
      expect(calKeys(body).length > 0, `${cause}/${propertyType}`).toBe(calamityFlags(f).visible);
      if (!calamityFlags(f).visible) continue;
      const r = calcAcquisitionTax(acquisitionTaxInputSchema.parse(body) as unknown as AcquisitionTaxInput);
      const reasons = (r.calamityDetail?.ineligibleReasons ?? []).join(" ");
      expect(/취득 원인이|물건 유형이/.test(reasons), `${cause}/${propertyType}`).toBe(false);
    }
  });
});

describe("④ 변환 — §29①", () => {
  it("V-1 1호 — 토글·수령일만(대부금은 안 간다) + 1단계 면적", () => {
    const b = buildAcquisitionTaxBody(vet({ veteranLoanAmount: "100000000" }));
    expect(b).toMatchObject({ isVeteranLoanReduction: true, veteranLoanReceiptDate: "2026-05-20", areaSqm: 59 });
    expect(b).not.toHaveProperty("veteranLoanAmount");
  });
  it("2호 — 대부금이 실린다(0은 값 · 빈칸은 빠진다)", () => {
    expect(buildAcquisitionTaxBody(vet({ areaSqm: "100", veteranLoanAmount: "200000000" }))).toMatchObject({ veteranLoanAmount: 200_000_000 });
    expect(buildAcquisitionTaxBody(vet({ areaSqm: "100", veteranLoanAmount: "0" }))).toMatchObject({ veteranLoanAmount: 0 });
    expect(buildAcquisitionTaxBody(vet({ areaSqm: "100", veteranLoanAmount: "" }))).not.toHaveProperty("veteranLoanAmount");
  });
  it("토글 OFF · 증여 전환 · 법인 · 상속 · 선박 → body 키 없음 (ML-3)", () => {
    const base = { veteranLoanAmount: "100000000" };
    expect(vetKeys(buildAcquisitionTaxBody(vet({ ...base, isVeteranLoanReduction: false })))).toEqual([]);
    expect(vetKeys(buildAcquisitionTaxBody(vet({ ...base, acquisitionCause: "gift", contractDate: "2026-06-01" })))).toEqual([]);
    expect(vetKeys(buildAcquisitionTaxBody(vet({ ...base, acquiredBy: "corporation" })))).toEqual([]);
    expect(vetKeys(buildAcquisitionTaxBody(vet({ ...base, acquisitionCause: "inheritance" })))).toEqual([]);
    expect(vetKeys(buildAcquisitionTaxBody(vet({ ...base, propertyType: "ship" })))).toEqual([]);
  });
  it("범위 밖 취득일(일몰) — 토글만 가고 칸 값은 안 간다(엔진이 사유)", () => {
    const b = buildAcquisitionTaxBody(vet({ balancePaymentDate: "2027-01-01", areaSqm: "100", veteranLoanAmount: "100000000" }));
    expect(vetKeys(b)).toEqual(["isVeteranLoanReduction"]);
  });
});

describe("④ 변환 — §92", () => {
  it("① 신축 — 멸실일·연면적 2칸이 실리고 건축물분은 안 간다", () => {
    const b = buildAcquisitionTaxBody(calBuild({ calamityBuildingValue: "200000000" }));
    expect(b).toMatchObject({ isCalamityReduction: true, calamityLossDate: "2025-03-01", calamityOldFloorArea: 100, calamityNewFloorArea: 120 });
    expect(b).not.toHaveProperty("calamityBuildingValue");
  });
  it("① 매매 — 건축물분이 실린다(0은 값 · 빈칸은 빠진다)", () => {
    expect(buildAcquisitionTaxBody(calBuy())).toMatchObject({ calamityBuildingValue: 200_000_000 });
    expect(buildAcquisitionTaxBody(calBuy({ calamityBuildingValue: "0" }))).toMatchObject({ calamityBuildingValue: 0 });
    expect(buildAcquisitionTaxBody(calBuy({ calamityBuildingValue: "" }))).not.toHaveProperty("calamityBuildingValue");
  });
  it("⑤ 상속 — 관계·확인만 실리고 ① 칸은 안 간다", () => {
    const b = buildAcquisitionTaxBody(calInherit({ calamityLossDate: "2025-03-01", calamityNewFloorArea: "120" }));
    expect(b).toMatchObject({ isCalamityReduction: true, calamityBereavedRelation: "child", calamityDeathConfirmed: true });
    expect(b).not.toHaveProperty("calamityLossDate");
    expect(b).not.toHaveProperty("calamityNewFloorArea");
  });
  it("원인을 ①→⑤로 바꾸면 ① 칸 키가 사라진다 · 증여로 바꾸면 전부 사라진다 (ML-3)", () => {
    expect(calKeys(buildAcquisitionTaxBody(calBuild({ acquisitionCause: "inheritance", balancePaymentDate: "2026-06-01", standardValue: "300000000", calamityBereavedRelation: "child" }))).sort())
      .toEqual(["calamityBereavedRelation", "isCalamityReduction"]);
    expect(calKeys(buildAcquisitionTaxBody(calBuild({ acquisitionCause: "gift", contractDate: "2026-06-01" })))).toEqual([]);
  });
  it("⑤ 상속개시일 2023-12-31 — 토글만 간다(엔진이 사유)", () => {
    expect(calKeys(buildAcquisitionTaxBody(calInherit({ balancePaymentDate: "2023-12-31" })))).toEqual(["isCalamityReduction"]);
  });
  it("토글 OFF → body 키 없음", () => {
    expect(calKeys(buildAcquisitionTaxBody(calBuild({ isCalamityReduction: false })))).toEqual([]);
  });
});

describe("⑫ Zod — body가 strip 없이 통과한다", () => {
  it("격자", () => {
    for (const f of [vet(), vet({ areaSqm: "100", veteranLoanAmount: "200000000" }), calBuild(), calBuy(), calInherit(), vet({ balancePaymentDate: "2027-01-01" })]) {
      const { body, data } = parse(f);
      for (const k of Object.keys(body)) expect(data, k).toHaveProperty(k);
    }
  });
});

describe("엔진 결과 — 화면 body로 계산 (케이스 매트릭스)", () => {
  it("V-1 1호 — 합계 3,300,000 → 0", () => {
    const r = engineOf(vet());
    expect(r.reductionType).toBe("veteran_loan");
    expect(r.totalTaxAfterReduction).toBe(0);
  });
  it("V-2 100㎡ 5억 · 대부 2억 — 합계 3,900,000", () => {
    expect(engineOf(vet({ areaSqm: "100", reportedPrice: "500000000", veteranLoanAmount: "200000000" })).totalTaxAfterReduction).toBe(3_900_000);
  });
  it("V-6 수령 +60일 성립 · +61일 불성립 · V-8 일몰", () => {
    expect(engineOf(vet({ veteranLoanReceiptDate: "2026-07-31" })).veteranLoanDetail?.isEligible).toBe(true);
    expect(engineOf(vet({ veteranLoanReceiptDate: "2026-08-01" })).veteranLoanDetail?.isEligible).toBe(false);
    expect(engineOf(vet({ balancePaymentDate: "2027-01-01" })).veteranLoanDetail?.isEligible).toBe(false);
  });
  it("C-1 신축 연면적 같음 — 합계 0 · C-2 100→120 — 1,053,332", () => {
    expect(engineOf(calBuild({ calamityNewFloorArea: "100" })).totalTaxAfterReduction).toBe(0);
    expect(engineOf(calBuild()).totalTaxAfterReduction).toBe(1_053_332);
  });
  it("C-4 건물 매매 — 1,533,332 · C-3 멸실 2년 경과 불성립", () => {
    expect(engineOf(calBuy()).totalTaxAfterReduction).toBe(1_533_332);
    expect(engineOf(calBuild({ calamityLossDate: "2024-06-10", usageApprovalDate: "2026-06-11" })).calamityDetail?.isEligible).toBe(false);
  });
  it("C-7 상속 ⑤ — 합계 8,880,000 → 0 · C-9 관계 그 밖 불성립", () => {
    expect(engineOf(calInherit()).totalTaxAfterReduction).toBe(0);
    expect(engineOf(calInherit({ calamityBereavedRelation: "other" })).calamityDetail?.isEligible).toBe(false);
  });
});

describe("⑧ 검증 — 엔진 「…입력해야 합니다」 1:1 (범위 밖 값은 막지 않는다)", () => {
  it("채운 폼은 통과", () => {
    for (const f of [vet(), vet({ areaSqm: "100", veteranLoanAmount: "200000000" }), calBuild(), calBuy(), calInherit()]) expect(validateStep(5, f)).toBeNull();
  });
  const blocks: [string, FormState, RegExp][] = [
    ["수령일", vet({ veteranLoanReceiptDate: "" }), /대부금 수령일/],
    ["2호 대부금 빈칸", vet({ areaSqm: "100", veteranLoanAmount: "" }), /대부금\(원\)/],
    ["2호 대부금 0", vet({ areaSqm: "100", veteranLoanAmount: "0" }), /대부금\(원\)/],
    ["토지 대부금", vet({ propertyType: "land", veteranLoanAmount: "" }), /대부금\(원\)/],
    ["주택 면적 미입력", vet({ areaSqm: "" }), /전용면적/],
    ["① 멸실일", calBuild({ calamityLossDate: "" }), /멸실일 또는 파손일/],
    ["① 종전 연면적", calBuild({ calamityOldFloorArea: "" }), /종전 건축물 연면적/],
    ["① 새 연면적", calBuild({ calamityNewFloorArea: "" }), /새로 취득한 건축물 연면적/],
    ["DS-2 매매 건축물분", calBuy({ calamityBuildingValue: "" }), /건축물분/],
    ["⑤ 관계", calInherit({ calamityBereavedRelation: "" }), /관계/],
    ["⑤ 확인", calInherit({ calamityDeathConfirmed: false }), /확인하세요/],
  ];
  it.each(blocks)("%s 미입력 차단", (_n, f, re) => {
    expect(validateStep(5, f)).toMatch(re);
  });
  it("범위 밖 값·불성립 선택은 막지 않는다 — 결과 화면이 사유를 보여준다", () => {
    for (const f of [
      vet({ veteranLoanReceiptDate: "2026-08-01" }), calBuild({ calamityNewFloorArea: "80" }), calBuild({ calamityLossDate: "2020-01-01" }),
      calBuy({ calamityBuildingValue: "900000000" }), calInherit({ calamityBereavedRelation: "other" }), calBuy({ calamityBuildingValue: "0" }),
    ]) expect(validateStep(5, f), JSON.stringify([f.veteranLoanReceiptDate, f.calamityLossDate])).toBeNull();
  });
  it("토글 OFF · 카드 숨김(증여 · 법인 · 일몰 · ⑤ 2024 전)은 막지 않는다", () => {
    expect(validateStep(5, vet({ isVeteranLoanReduction: false, veteranLoanReceiptDate: "" }))).toBeNull();
    expect(validateStep(5, vet({ acquisitionCause: "gift", contractDate: "2026-06-01", veteranLoanReceiptDate: "" }))).toBeNull();
    expect(validateStep(5, vet({ acquiredBy: "corporation", veteranLoanReceiptDate: "" }))).toBeNull();
    expect(validateStep(5, vet({ balancePaymentDate: "2027-01-01", veteranLoanReceiptDate: "" }))).toBeNull();
    expect(validateStep(5, calBuild({ isCalamityReduction: false, calamityLossDate: "" }))).toBeNull();
    expect(validateStep(5, calBuild({ acquisitionCause: "gift", contractDate: "2026-06-01", calamityLossDate: "" }))).toBeNull();
    expect(validateStep(5, calInherit({ balancePaymentDate: "2023-12-31", calamityBereavedRelation: "" }))).toBeNull();
  });
  it("⑧ 통과 body는 엔진이 입력 누락 사유로 불성립 처리하지 않는다 — 격자", () => {
    const re = /입력해야 합니다|선택해야 합니다|확인해야 합니다/;
    for (const f of [vet(), vet({ areaSqm: "100", veteranLoanAmount: "100000000" }), vet({ propertyType: "land", veteranLoanAmount: "50000000" })]) {
      expect(validateStep(5, f)).toBeNull();
      expect((engineOf(f).veteranLoanDetail?.ineligibleReasons ?? []).filter((x) => re.test(x))).toEqual([]);
    }
    for (const f of [calBuild(), calBuy(), calInherit(), calBuy({ calamityBuildingValue: "0" })]) {
      expect(validateStep(5, f)).toBeNull();
      expect((engineOf(f).calamityDetail?.ineligibleReasons ?? []).filter((x) => re.test(x))).toEqual([]);
    }
  });
});

describe("③ 복원 — 저장 문자열 보존 · 옛 저장본 기본값", () => {
  it("저장된 칸이 그대로 복원된다", () => {
    const saved = {
      ...calBuy({ calamityBuildingValue: "0", isVeteranLoanReduction: true, veteranLoanAmount: "200000000", veteranLoanReceiptDate: "2026-05-20", calamityBereavedRelation: "spouse", calamityDeathConfirmed: true }),
    } as unknown as Record<string, unknown>;
    expect(normalizeAcquisitionForm(saved)).toMatchObject({
      isVeteranLoanReduction: true, veteranLoanAmount: "200000000", veteranLoanReceiptDate: "2026-05-20",
      isCalamityReduction: true, calamityLossDate: "2025-03-01", calamityOldFloorArea: "100", calamityNewFloorArea: "120",
      calamityBuildingValue: "0", calamityBereavedRelation: "spouse", calamityDeathConfirmed: true,
    });
  });
  it("옛 저장본에는 새 칸이 없다 → 기본값 · 이상한 관계 값은 미선택", () => {
    expect(normalizeAcquisitionForm({ propertyType: "housing" })).toMatchObject({
      isVeteranLoanReduction: false, veteranLoanAmount: "", veteranLoanReceiptDate: "", isCalamityReduction: false, calamityLossDate: "",
      calamityOldFloorArea: "", calamityNewFloorArea: "", calamityBuildingValue: "", calamityBereavedRelation: "", calamityDeathConfirmed: false,
    });
    // 저장 문자열은 다른 칸과 같이 그대로 보존한다(이력 재개 가드 RA-3) — 이상한 값은 ⑧이 미선택으로 막는다
    expect(normalizeAcquisitionForm({ calamityBereavedRelation: "cousin" }).calamityBereavedRelation).toBe("cousin");
    expect(validateStep(5, calInherit({ calamityBereavedRelation: "cousin" as never }))).toMatch(/관계/);
  });
});

describe("미리보기 — 엔진 era 헬퍼 단일 소스", () => {
  it("§29① 수령일 — 60일 이내·경계·기간 밖·취득일 전·2018 이전", () => {
    expect(veteranReceiptPreview(vet({ veteranLoanReceiptDate: "2026-06-11" }))).toBe("취득일 후 10일 수령 — 60일 이내(2026-07-31까지)");
    expect(veteranReceiptPreview(vet({ veteranLoanReceiptDate: "2026-07-31" }))).toContain("60일 이내");
    expect(veteranReceiptPreview(vet({ veteranLoanReceiptDate: "2026-08-01" }))).toContain("기간 밖");
    expect(veteranReceiptPreview(vet({ veteranLoanReceiptDate: "2026-06-01" }))).toContain("취득일(2026-06-01)에 수령");
    expect(veteranReceiptPreview(vet())).toContain("취득일 전 수령");
    expect(veteranReceiptPreview(vet({ balancePaymentDate: "2018-06-01", veteranLoanReceiptDate: "2018-06-11" }))).toContain("취득일(2018-06-01)까지");
    expect(veteranReceiptPreview(vet({ veteranLoanReceiptDate: "" }))).toBeUndefined();
    expect(veteranReceiptPreview(vet({ balancePaymentDate: "" }))).toBeUndefined();
  });
  it("§92① 멸실일 — 2년 이내·경계·경과·멸실 전", () => {
    expect(calamityLossPreview(calBuild())).toBe("멸실일부터 457일 — 2년 이내(2027-03-01까지)");
    expect(calamityLossPreview(calBuild({ calamityLossDate: "2024-06-10", usageApprovalDate: "2026-06-10" }))).toContain("2년 이내(2026-06-10까지)");
    expect(calamityLossPreview(calBuild({ calamityLossDate: "2024-06-10", usageApprovalDate: "2026-06-11" }))).toContain("기간 밖");
    expect(calamityLossPreview(calBuild({ calamityLossDate: "2026-07-01" }))).toContain("멸실일 전");
    expect(calamityLossPreview(calBuild({ calamityLossDate: "" }))).toBeUndefined();
  });
});

describe("배너 — 다른 감면 이름 (표시만)", () => {
  it("생애최초 ON이면 §29①에 나온다 · §73은 §29①에 안 나온다 · §92에는 대부금이 포함되지 않는다(컴포넌트가 추가)", () => {
    expect(otherReductionNames(vet({ isFirstHome: true }), { withUrbanRedev: false })).toEqual(["생애최초 주택"]);
    expect(otherReductionNames(vet({ isFirstHome: true, propertyType: "land" }), { withUrbanRedev: false })).toEqual([]);
    expect(otherReductionNames(vet({ isReplacementReduction: true }), { withUrbanRedev: false })).toEqual([]);
  });
});
