/**
 * anchor — 1세대1주택 3차 리뷰 N-05·N-06 (사용자 결정 2026-12-26).
 * N-06: §155⑧은 「수도권 밖에 소재하는 주택」이다 — 수도권이거나 소재지를 모르면 적용하지 않는다.
 * N-05: 의제취득일 전 거주 자르기(소득세법 부칙 제8조)는 신축 취득에도 적용한다.
 */
import { describe, it, expect } from "vitest";
import { qualifiesUnavoidableOutsideCapital } from "@/lib/tax-engine/transfer-tax-exemption-holding";
import { houseUnavoidableOutsideCapitalIssue } from "@/lib/calc/house-row-required-issues";
import { preDeemedResidenceStart } from "@/lib/stores/calc-wizard-asset-residence";
import { baseTransferInput } from "../_helpers/mock-rates";

const q = (regionCode: string | undefined) =>
  qualifiesUnavoidableOutsideCapital(
    baseTransferInput({
      householdHousingCount: 2,
      unavoidableOutsideCapitalHouse: { reason: "work", unresolvedAtTransfer: true, regionCode },
    }),
  );
const issue = (regionCode: string) =>
  houseUnavoidableOutsideCapitalIssue(
    { oneHouseUnavoidableOutsideCapital: true, unavoidableOutsideCapitalUnresolved: true, acquisitionDate: "2018-01-01", regionCode },
    "2024-06-01",
  );

describe("§155⑧ 수도권 밖 요건", () => {
  it.each([
    ["청주", "4311110100", true],
    ["서울 강남", "1168010100", false],
    ["인천", "2811010100", false],
    ["경기", "4111110100", false],
    ["소재지 없음", undefined, false],
  ])("%s → %s", (_n, code, expected) => expect(q(code as string | undefined)).toBe(expected));
  it("⑧ — 수도권·소재지 없음은 주소 칸에서 막는다", () => {
    expect(issue("1168010100")?.field).toBe("addressRoad");
    expect(issue("")?.message).toContain("주소를 검색해");
    expect(issue("4311110100")).toBeNull();
  });
});

describe("의제취득일 전 거주 — 신축", () => {
  it("1985 전 신축도 1985.1.1.부터 센다", () => {
    expect(preDeemedResidenceStart({ acquisitionDate: "1983-06-15", acquisitionCause: "newConstruction" })).toBe("1985-01-01");
    expect(preDeemedResidenceStart({ acquisitionDate: "1986-06-15", acquisitionCause: "newConstruction" })).toBeUndefined();
  });
});
