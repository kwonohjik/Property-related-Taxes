/**
 * Anchor — 연부연납 일정표 엔진 묶음 G (별지 제9호 리뷰 2026-12-25). 화면까지의 anchor는
 * `__tests__/components/calc/inheritance-installment-bundle-g.anchor.test.tsx`.
 */
import { describe, expect, it } from "vitest";
import {
  calcInstallmentSchedule,
  familyBusinessInstallmentEraBlock,
  giftMaxYears,
  surchargeElectionAvailability,
} from "@/lib/tax-engine/credits/installment-payment";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const base = { eventDate: d("2026-03-05"), filingDeadline: d("2026-09-30"), requestedYears: 10, today: d("2026-09-30") };
const fb = (value: number, gross: number, mode: "straight20" | "grace10" = "straight20", deduction = 0) => ({
  familyBusinessValue: value, familyBusinessDeduction: deduction, grossEstateValue: gross, mode,
});

describe("N-58·N-79 — 재산별로 회분 1천만원 초과를 채우는 가장 긴 기간", () => {
  it("가업분 210,000,021 → ÷21 = 10,000,001 → 회분 10,000,000(초과 아님) → 19년", () => {
    const r = calcInstallmentSchedule({ ...base, finalTax: 420_000_042, familyBusiness: fb(50, 100) });
    expect(r.familyBusinessAppliedYears).toBe(19);
  });
  it("가업분 210,000,210 → 회분 10,000,010 → 20년 그대로, 단축 주석 없음", () => {
    const r = calcInstallmentSchedule({ ...base, finalTax: 420_000_420, familyBusiness: fb(50, 100) });
    expect(r.familyBusinessAppliedYears).toBe(20);
    expect(r.notes.some((n) => n.includes("가업상속재산분 기간을"))).toBe(false);
  });
  it("10년 거치에서 1년으로도 안 되면 가업분 전액을 신고기한에 낸다", () => {
    const r = calcInstallmentSchedule({ ...base, finalTax: 500_000_000, familyBusiness: fb(4, 100, "grace10") });
    const rows = r.rows.filter((x) => x.segment === "family_business");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ installmentNo: 0, principal: 20_000_000, surcharge: 0 });
    expect(r.familyBusinessAppliedYears).toBe(0);
    expect(r.totalPrincipal).toBe(500_000_000);
  });
  it("가업분·일반분 모두 안 되면 일정표 없음", () => {
    const r = calcInstallmentSchedule({ ...base, finalTax: 30_000_000, familyBusiness: fb(50, 100) });
    expect(r.unsupportedReason).toContain("신청할 수 있는 연부연납 기간이 없습니다");
    expect(r.unsupportedReason).toContain("해석례가 없어");
    expect(r.unsupportedReason).toContain("가업상속재산분 15,000,000원과 일반분 15,000,000원은 각각");
  });
  it("일반분만 20,000,001~20,000,019원 구간이어도 끝수 확인 필요를 적는다", () => {
    const r = calcInstallmentSchedule({ ...base, finalTax: 420_000_010, familyBusiness: fb(400_000_000, 420_000_010) });
    const note = r.notes.find((n) => n.startsWith("일반분 20,000,010원"));
    expect(note).toContain("끝수");
  });
  it("전액 가업분이면 일반분 0원 행을 만들지 않는다", () => {
    const r = calcInstallmentSchedule({ ...base, finalTax: 500_000_000, familyBusiness: fb(100, 100) });
    expect(r.rows.every((x) => x.segment === "family_business")).toBe(true);
    expect(r.notes.some((n) => n.startsWith("일반분"))).toBe(false);
  });
});

describe("N-54 — §71① 2천만원 요건은 물납 신청액을 빼기 전 납부세액으로 잰다", () => {
  it("납부세액 5억 · 물납 뒤 대상 1,500만 → 적격이지만 나눌 기간이 없다", () => {
    const r = calcInstallmentSchedule({ ...base, finalTax: 15_000_000, payableTax: 500_000_000 });
    expect(r.eligible).toBe(true);
    expect(r.unsupportedReason).toContain("기간이 없습니다");
  });
  it("물납이 전액이면 연부연납할 세액이 없다", () => {
    const r = calcInstallmentSchedule({ ...base, finalTax: 0, payableTax: 500_000_000 });
    expect(r.unsupportedReason).toContain("물납 신청액이 납부세액 전액");
  });
});

describe("N-59·N-73 — §68② 분자", () => {
  it("가액 = 공제액 → 전액 일반분 + 전액 공제 주석", () => {
    const r = calcInstallmentSchedule({ ...base, finalTax: 500_000_000, familyBusiness: fb(20, 50, "straight20", 20) });
    expect(r.rows.every((x) => x.segment === "general")).toBe(true);
    expect(r.notes.some((n) => n.includes("전액 공제"))).toBe(true);
  });
  it("가액 < 공제액 → 일정표 없음", () => {
    const r = calcInstallmentSchedule({ ...base, finalTax: 500_000_000, familyBusiness: fb(19, 50, "straight20", 20) });
    expect(r.unsupportedReason).toContain("가업상속재산가액을 확인하세요");
  });
  it("가액 = 총 상속재산가액은 전액 가업분, 1원이라도 크면 일정표 없음", () => {
    expect(calcInstallmentSchedule({ ...base, finalTax: 500_000_000, familyBusiness: fb(50, 50) }).unsupportedReason).toBeUndefined();
    const over = calcInstallmentSchedule({ ...base, finalTax: 500_000_000, familyBusiness: fb(51, 50) });
    expect(over.rows).toHaveLength(0);
    expect(over.unsupportedReason).toContain("총 상속재산가액 50원보다 커서");
  });
  it("물납이 일반분보다 크면 나머지를 가업분에서 뺀다", () => {
    // 납부세액 5억 × 60% = 가업분 3억 · 일반분 2억. 물납 2.5억 → 대상 2.5억 전부 가업분
    const r = calcInstallmentSchedule({ ...base, finalTax: 250_000_000, payableTax: 500_000_000, familyBusiness: fb(60, 100) });
    expect(r.rows.every((x) => x.segment === "family_business")).toBe(true);
    expect(r.totalPrincipal).toBe(250_000_000);
  });
});

describe("N-09·N-82 — 가업분 시기 구분", () => {
  it("2023-01-01부터 현행, 2018-01-01을 경계로 당시 기간 문구가 갈린다", () => {
    expect(familyBusinessInstallmentEraBlock(d("2023-01-01"))).toBeUndefined();
    expect(familyBusinessInstallmentEraBlock(d("2022-12-31"))).toContain("3년이 되는 날부터 7년");
    expect(familyBusinessInstallmentEraBlock(d("2018-01-01"))).toContain("3년이 되는 날부터 7년");
    expect(familyBusinessInstallmentEraBlock(d("2017-12-31"))).toContain("2년이 되는 날부터 5년");
    expect(familyBusinessInstallmentEraBlock(d("2008-01-01"))).toContain("2년이 되는 날부터 5년");
    // 2년·3년 거치는 법률 제8828호(2008.1.1.)부터 — 그 전은 구체적인 기간을 적지 않는다
    expect(familyBusinessInstallmentEraBlock(d("2007-12-31"))).not.toContain("2년이 되는 날");
  });
});

describe("N-80 — 2010.4.1. 전 차단 사유는 무엇을 신청일로 보았는지 적는다", () => {
  const old = { finalTax: 600_000_000, eventDate: d("2009-10-15"), filingDeadline: d("2010-04-30"), requestedYears: 5, today: d("2026-09-30") };
  it("허가일 2010-03-20 → 허가일 때문, 허가일이 없으면 일정표", () => {
    expect(calcInstallmentSchedule({ ...old, permitDate: d("2010-03-20") }).unsupportedReason).toContain("허가일이 신고기한보다 빨라");
    expect(calcInstallmentSchedule(old).rows).toHaveLength(6);
  });
});

describe("N-80·N-81 — 부칙 선택권: 신청일(허가일이 앞서면 허가일) · 허가일", () => {
  it.each([
    ["2020-04-30", undefined, false, true],
    ["2020-04-30", "2020-02-10", true, true],
    ["2020-04-30", "2020-02-11", false, true],
    ["2020-01-31", "2020-06-30", true, true],
    ["2022-09-30", "2023-02-27", false, true],
    ["2022-09-30", "2023-02-28", false, false],
    ["2023-02-28", undefined, false, false],
    ["2023-02-28", "2023-02-27", false, true],
  ])("신고기한 %s · 허가 %s → 2020 선택 %s · §69② 배제 %s", (filing, permit, elect2020Amendment, optOut2023Split) => {
    expect(surchargeElectionAvailability(d(filing), permit ? d(permit) : undefined)).toEqual({
      elect2020Amendment, optOut2023Split,
    });
  });

  it("증여 §30의6 15년도 허가일이 2024.1.1. 전이면 그 전 신청이라 5년", () => {
    expect(giftMaxYears(d("2024-01-31"), true)).toBe(15);
    expect(giftMaxYears(d("2024-01-31"), true, d("2023-12-20"))).toBe(5);
    expect(giftMaxYears(d("2024-01-31"), true, d("2024-03-10"))).toBe(15);
  });
});
