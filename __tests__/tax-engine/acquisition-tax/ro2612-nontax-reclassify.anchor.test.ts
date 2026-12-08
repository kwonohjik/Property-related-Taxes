/**
 * RO2612 X-acq-nontax (view-acq-prop-comp-06 후속) — 지방세법 §9에 없는 비과세 사유 정리
 *
 * KoreanLaw 원문 확인(2026-12-08):
 *  - 현행 지방세법 §9(2026.7.1. 시행본)은 ①국가 등 ②귀속·기부채납 ③신탁 ④징발 환매 ⑤임시건축물
 *    ⑥공동주택 개수 ⑦상속 차량뿐 — 묘지·종교·비영리 용도·자경농지는 없다.
 *  - 종교·비영리 용도 비과세는 구 지방세법 §107 1호(2010.12.31.까지)였고 2011.1.1. 시행
 *    지방세법 §9에서 빠졌다. 현행 종교단체·향교 취득은 지방세특례제한법 §50① 「면제」(감면)다.
 *  - 자경농민 농지 취득은 지방세특례제한법 §6① 「취득세의 100분의 50 경감」 — 비과세가 아니라 감면이며
 *    엔진 감면 경로(acquisition-self-cultivation-reduction.ts)가 따로 있다.
 *  - 묘지 취득세 비과세는 현행 §9·구 지방세법 §106·§107·§110 어디에도 없다.
 * ⇒ 세 사유는 「비과세」 판정에서 제외한다(입력이 들어와도 비과세로 0원 처리하지 않는다).
 */
import { describe, it, expect } from "vitest";
import { checkExemption } from "@/lib/tax-engine/acquisition-object";

type ExemptionInput = Parameters<typeof checkExemption>[0];

describe("RO2612 X-acq-nontax — §9에 없는 사유는 비과세가 아니다", () => {
  it("묘지 플래그가 와도 비과세로 판정하지 않는다", () => {
    const r = checkExemption({
      propertyType: "land",
      acquisitionCause: "purchase",
      acquiredBy: "individual",
      isCemetery: true,
    } as unknown as ExemptionInput);
    expect(r.isExempt).toBe(false);
  });

  it("비영리법인 종교 용도 플래그가 와도 비과세로 판정하지 않는다 (지특법 §50① 면제는 감면)", () => {
    const r = checkExemption({
      propertyType: "building",
      acquisitionCause: "purchase",
      acquiredBy: "nonprofit",
      isReligiousNonprofit: true,
    } as unknown as ExemptionInput);
    expect(r.isExempt).toBe(false);
  });

  it("자경농지 플래그가 와도 비과세로 판정하지 않는다 (지특법 §6① 50% 경감은 감면 경로)", () => {
    const r = checkExemption({
      propertyType: "land_farmland",
      acquisitionCause: "purchase",
      acquiredBy: "individual",
      isSelfCultivatedFarmland: true,
    } as unknown as ExemptionInput);
    expect(r.isExempt).toBe(false);
  });

  it("§9에 있는 사유(국가 등 ①·신탁 종료 ③2호·임시건축물 ⑤)는 그대로 비과세", () => {
    expect(checkExemption({ propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "government" }).exemptionType)
      .toBe("government_acquisition");
    expect(checkExemption({ propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", isTrustReturn: true }).exemptionType)
      .toBe("trust_return");
    expect(checkExemption({ propertyType: "building", acquisitionCause: "new_construction", acquiredBy: "individual", isTemporaryBuilding: true }).exemptionType)
      .toBe("temporary_building");
  });
});
