/**
 * anchor — MHS2612-MS-39 (P-06-b): ⑤ 한시 유예 단계 basis가 세대 구성(주택·권리 수)으로 호를 고르고,
 * 목(가·나·다) 신설일(2026-02-27, D-10) 전 양도에는 목을 적지 않는다. verdict·문장·stage는 불변.
 */
import { describe, it, expect } from "vitest";
import { buildSurchargeNarrative } from "@/lib/tax-engine/multi-house-surcharge-narrative";
import { runMultiHouseSurchargeStep } from "@/lib/tax-engine/transfer-tax-judgment-steps";
import { resolveHceGeneralHouseAcquisitionDate } from "@/lib/tax-engine/transfer-tax-precalc";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import { SURCHARGE_TRANSITION_CLAUSE, SURCHARGE_TRANSITION, transitionItemCitation } from "@/lib/tax-engine/legal-codes";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput } from "../_helpers/mock-rates";

const GANGNAM = "1168010100";
const house = (id: string, acq: string) => ({
  id, acquisitionDate: new Date(acq), officialPrice: 500_000_000, region: "capital", regionCode: GANGNAM,
  isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false,
});
const right = (id: string) => ({ id, type: "redevelopment_right", acquisitionDate: new Date("2021-01-01"), region: "capital", managementDisposalApprovalDate: new Date("2020-06-01") });

function suspensionStep(nHouses: number, nRights: number, transferDate: string, acq = "2015-01-01") {
  const houses = Array.from({ length: nHouses }, (_, i) => house(i === 0 ? "selling" : `h${i + 1}`, i === 0 ? acq : "2015-01-01"));
  const i = baseTransferInput({
    transferDate: new Date(transferDate), acquisitionDate: new Date(acq), isOneHousehold: true, isRegulatedArea: true,
    householdHousingCount: nHouses, residencePeriodMonths: 0, houses: houses as TransferTaxInput["houses"], sellingHouseId: "selling",
    presaleRights: Array.from({ length: nRights }, (_, k) => right(`r${k + 1}`)) as never,
  } as Partial<TransferTaxInput>);
  const rates = parseRatesFromMap(loadFallbackTransferRates(i.transferDate));
  const hce = resolveHceGeneralHouseAcquisitionDate(i);
  const headline = runMultiHouseSurchargeStep(i, rates, [], { excluded: false } as never, hce)!;
  const n = buildSurchargeNarrative(i, rates, headline, hce, { surchargeExclusionByReduction: { excluded: false } as never })!;
  const s = n.steps.find((x) => x.id === "suspension")!;
  return { n, headline, s };
}
const C = SURCHARGE_TRANSITION_CLAUSE;

describe("MHS2612-MS-39 ⑤ 불성립 basis — 세대 구성별 호 (2026-07-01 양도)", () => {
  it.each([
    ["2+0", 2, 0, C.TWO_HOUSE],
    ["3+0", 3, 0, C.THREE_PLUS],
    ["1+1", 1, 1, C.HOUSE_RIGHT_ONE_EACH],
    ["2+1", 2, 1, C.HOUSE_RIGHT_THREE_PLUS],
  ] as const)("%s", (_l, h, r, clause) => {
    const { s, n } = suspensionStep(h, r, "2026-07-01");
    expect(n.stage).toBe("surcharged");
    expect(s.verdict).toBe("해당 없음");
    expect(s.basis).toEqual([`${clause} 가목`, `${clause} 나·다목`]);
  });
});

describe("MHS2612-MS-39 D-10 — 목 신설(2026-02-27) 전 양도는 호만 적는다", () => {
  it("D1 2+0 · 2025-06-01 · 보유 2년 미만(불성립)", () => {
    const { s, n } = suspensionStep(2, 0, "2025-06-01", "2025-03-01");
    expect(n.stage).toBe("surcharged");
    expect(s.verdict).toBe("해당 없음");
    expect(s.basis).toEqual([C.TWO_HOUSE]);
  });
  it("D2 1+1 · 2025-06-01 · 보유 2년 미만", () => {
    expect(suspensionStep(1, 1, "2025-06-01", "2025-03-01").s.basis).toEqual([C.HOUSE_RIGHT_ONE_EACH]);
  });
  it("D3 2+0 · 2026-02-26(경계 전날)", () => {
    expect(suspensionStep(2, 0, "2026-02-26", "2026-01-01").s.basis).toEqual([C.TWO_HOUSE]);
  });
  it("D3' 2+0 · 2026-02-27(경계일) — 목 있음", () => {
    expect(suspensionStep(2, 0, "2026-02-27", "2026-01-01").s.basis).toEqual([`${C.TWO_HOUSE} 가목`, `${C.TWO_HOUSE} 나·다목`]);
  });
  it("D4 2+0 · 2025-06-01 · 보유 2년 이상(성립 가목) — 목 없음", () => {
    const { s, headline } = suspensionStep(2, 0, "2025-06-01");
    expect(headline.isSurchargeSuspended).toBe(true);
    expect(s.verdict).toBe("한시 유예");
    expect(s.basis).toEqual([C.TWO_HOUSE]);
  });
  it("성립 가목 · 2026-05-09 — 목 유지", () => {
    const { s } = suspensionStep(2, 0, "2026-05-09");
    expect(s.verdict).toBe("한시 유예");
    expect(s.basis).toEqual([`${C.TWO_HOUSE} 가목`]);
  });
});

describe("MHS2612-MS-39 불변 — 창 시작 전 else 분기 · 성립 4종 · 세율·문장", () => {
  it("창 시작 전(2022-05-01) 2+0 — ⑤ 단계 자체가 없다(basis 불변) · 중과 유지", () => {
    const { s, n, headline } = suspensionStep(2, 0, "2022-05-01", "2022-03-01");
    expect(n.stage).toBe("surcharged");
    expect(s).toBeUndefined();
    expect(headline.surchargeType).toBe("multi_house_2");
  });
  it.each([
    ["2+0", 2, 0, C.TWO_HOUSE],
    ["3+0", 3, 0, C.THREE_PLUS],
    ["1+1", 1, 1, C.HOUSE_RIGHT_ONE_EACH],
    ["2+1", 2, 1, C.HOUSE_RIGHT_THREE_PLUS],
  ] as const)("성립 가목 · 2026-05-09 · %s — 목 유지", (_l, h, r, clause) => {
    const { s, headline } = suspensionStep(h, r, "2026-05-09");
    expect(headline.isSurchargeSuspended).toBe(true);
    expect(s.verdict).toBe("한시 유예");
    expect(s.basis).toEqual([`${clause} 가목`]);
  });
  it("basis만 바뀐다 — 2025-06-01과 2026-07-01의 중과 유형·불성립 문장이 같다", () => {
    const before = suspensionStep(2, 0, "2025-06-01", "2025-03-01");
    const after = suspensionStep(2, 0, "2026-07-01", "2026-03-01");
    expect(before.headline.surchargeType).toBe(after.headline.surchargeType);
    const sentence = ["다주택 중과 한시 유예(보유기간 2년 이상 · 2026-05-09까지 양도 또는 그날까지의 계약·허가 신청)에 해당하지 않습니다."];
    expect(before.s.sentences).toEqual(sentence);
    expect(after.s.sentences).toEqual(sentence);
  });
});

describe("MHS2612-MS-39 transitionItemCitation", () => {
  it("양도일 미상(빈 문자열·undefined)은 종전대로 목을 붙인다", () => {
    expect(transitionItemCitation("X", "가목", "")).toBe("X 가목");
    expect(transitionItemCitation("X", "가목", undefined)).toBe("X 가목");
    expect(transitionItemCitation("X", "가목", SURCHARGE_TRANSITION.ITEMS_FROM)).toBe("X 가목");
    expect(transitionItemCitation("X", "가목", "2026-02-26")).toBe("X");
  });
});
