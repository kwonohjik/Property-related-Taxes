/**
 * anchor — MHS2612-MS-71 (P-08-g · 사용자 결정 「증여 승계 이동 행 = (나)」).
 * D6 전환이 옮긴 카드 임대 호 중 증여 승계 행(`rental-card-gift-…`)의 임대 유형이 비면 ⑧이 막는다 — 계산기·판정 메뉴 공용 leaf(`houseRentalTypeIssue`).
 * 이동하지 않은 일반 장기임대 행은 1세대1주택 판정 메뉴 leaf에서 통과한다(형제 안전망). 중과 축(계산기 · 다주택 중과 판정 메뉴)은
 * SR1225-12(결정 Q-8)부터 모든 장기임대 행에 유형을 요구한다 — 멸실 「예」 말소 이동 행만 비워 둔다.
 */
import { describe, it, expect } from "vitest";
import { houseRentalTypeIssue } from "@/lib/calc/house-row-required-issues";
import { houseRowSurchargeAxisIssue } from "@/lib/calc/transfer-tax-validate-surcharge-axis";
import { validateStep2 } from "@/lib/calc/one-house-exemption-validate";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import { rentalCardRowId } from "@/lib/calc/rental-units-to-roster-rows";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

const TD = "2026-07-01";
const rental = (id: string, over: Partial<HouseEntry> = {}): HouseEntry => ({
  ...createHouseEntry(id),
  acquisitionDate: "2018-01-15",
  officialPrice: "300000000",
  isLongTermRental: true,
  isRegisteredRental: true,
  rentalRegistrationDate: "2018-01-15",
  rentalRegisteredDate: "2018-01-15",
  businessRegistrationDate: "2018-01-15",
  rentalStartDate: "2018-01-15",
  ...over,
});
const moved = (over: Partial<HouseEntry> = {}) => rental(rentalCardRowId("u1", true), over);
// 증여 승계가 아닌 이동 행(상속·포괄양수·멸실 「예」 말소 호 등) — ⑧이 유형을 강제하지 않는다
const movedNonGift = (over: Partial<HouseEntry> = {}) => rental(rentalCardRowId("u1"), over);
const plain = (over: Partial<HouseEntry> = {}) => rental("h-plain", over);

describe("MHS2612-MS-71 P-08-g — 이동 행 임대 유형 빈칸 ⑧", () => {
  it("[M-1] 이동 행 유형 빈칸 → 막는다(필드 rentalType · 칸을 가리키는 문장)", () => {
    const issue = houseRentalTypeIssue(moved());
    expect(issue?.field).toBe("rentalType");
    expect(issue?.message).toContain("유형");
  });
  it("[M-2] 유형을 고르면 통과(가 목 + 임대개시 당시 공시가격)", () => {
    expect(houseRentalTypeIssue(moved({ rentalType: "A", rentalStartOfficialPrice: "250000000" }))).toBeNull();
  });
  it("[M-3] 이동하지 않은 일반 행은 유형 빈칸이어도 기존대로 통과(형제 안전망)", () => {
    expect(houseRentalTypeIssue(plain())).toBeNull();
  });
  it("[M-4] 이동 행이어도 장기임대 토글이 꺼져 있으면 묻지 않는다", () => {
    expect(houseRentalTypeIssue(moved({ isLongTermRental: false }))).toBeNull();
  });
  it("[M-3b] 증여 승계가 아닌 이동 행(멸실 「예」 말소 호 등)은 유형 빈칸이어도 통과 — 유형을 고르면 명부가 2호로 읽어 엔진 카드 판정과 갈린다", () => {
    expect(houseRentalTypeIssue(movedNonGift())).toBeNull();
  });
  it("[M-5] 계산기 ⑧ leaf — 이동 행 빈칸 차단 · 일반 행도 차단(SR1225-12) · 멸실 「예」 말소 이동 행 통과 · 유형 고르면 통과", () => {
    expect(houseRowSurchargeAxisIssue(moved(), "보유 주택 1", TD, undefined)).toContain("유형");
    expect(houseRowSurchargeAxisIssue(plain(), "보유 주택 1", TD, undefined)).toMatch(/^보유 주택 1: 장기임대주택 유형\(가~자목\)을 고르세요/);
    const demolished = movedNonGift({ rentalCancelledDate: "2019-03-01", rentalCancellationReason: "auto", terminatedRegistrationType: "short_term" });
    expect(houseRowSurchargeAxisIssue(demolished, "보유 주택 1", TD, undefined)).toBeNull();
    expect(houseRowSurchargeAxisIssue(moved({ rentalType: "A", rentalStartOfficialPrice: "250000000" }), "보유 주택 1", TD, undefined)).toBeNull();
  });
  it("[M-6] 판정 메뉴 ⑧ — 1주택 판정(validateStep2)·다주택 중과(validateAllSurchargeSteps) 둘 다 같은 leaf로 막는다", () => {
    const f = { ...createInitialOneHouseJudgmentForm(), transferDate: TD, houses: [moved()] };
    const typeErr = (errs: { field: string }[]) => errs.filter((e) => e.field === "houses.0.rentalType");
    expect(typeErr(validateStep2(f))).toHaveLength(1);
    expect(typeErr(validateAllSurchargeSteps(f))).toHaveLength(1);
    const ok = { ...f, houses: [moved({ rentalType: "A", rentalStartOfficialPrice: "250000000" })] };
    expect(typeErr(validateStep2(ok))).toHaveLength(0);
    expect(typeErr(validateAllSurchargeSteps(ok))).toHaveLength(0);
    const sibling = { ...f, houses: [plain()] };
    expect(typeErr(validateStep2(sibling))).toHaveLength(0);
    expect(typeErr(validateAllSurchargeSteps(sibling))).toHaveLength(0);
  });
});
