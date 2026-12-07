/**
 * Anchor — 증여세 연부연납 일정표 (상증법 §71·§72, 상증령 §68·§69)
 *
 * - §71②2호: 증여세는 허가일부터 5년(나목), 조특법 §30의6 과세특례 증여재산은 15년(가목).
 *   가목은 법률 제19932호 부칙 제5조 — 2024.1.1. 이후 증여세 신고기한 내 신청분부터.
 * - §71② 단서: 각 회분 1천만원 초과(회분 = 10원 미만 버림) — 종전 B그룹 M-16·M-3 회귀를 일정표 엔진으로 이관.
 * - 상증령 §69 「신청일 현재」 문언(영 제26960호 부칙 제2조: 2016.2.5. 이후 상속개시·**증여받는** 분부터)
 *   → 그 전 증여는 상속과 같은 심판원·법원 안내.
 * - 가업상속재산 분기(§71②1호가·§68②)는 상속세 전용 — 증여에 넘겨도 쓰지 않는다.
 */
import { describe, it, expect } from "vitest";
import {
  calcInstallmentSchedule,
  giftMaxYears,
} from "@/lib/tax-engine/credits/installment-payment";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const gift = {
  taxKind: "gift" as const,
  today: d("2035-01-01"),
};

describe("기간 상한 (§71②2호)", () => {
  it("GI-1 일반 증여 5년 — 희망 10년이면 5년으로 계산하고 안내", () => {
    const r = calcInstallmentSchedule({
      ...gift,
      finalTax: 300_000_000,
      eventDate: d("2025-04-10"),
      filingDeadline: d("2025-07-31"),
      requestedYears: 10,
    });
    expect(r.appliedYears).toBe(5);
    expect(r.rows).toHaveLength(6);
    expect(r.notes.some((n) => n.includes("증여세 연부연납 기간은 허가일부터 5년 이내"))).toBe(true);
  });

  it("GI-2 §30의6 특례 — 신고기한 2024.1.1. 이후 15년 / 그 전 5년(부칙 제19932호 제5조)", () => {
    expect(giftMaxYears(d("2024-01-01"), true)).toBe(15);
    expect(giftMaxYears(d("2023-11-30"), true)).toBe(5); // 목요일 — 연장 없음, 2024 전 신청
    // 2023-12-31(일) → 국세기본법 §5① 2024-01-02(신정 다음 날)까지 신청 가능 → 15년
    expect(giftMaxYears(d("2023-12-31"), true)).toBe(15);
    expect(giftMaxYears(d("2025-06-30"), false)).toBe(5);

    // 결정세액 3.2억: 회분 = 320M/16 = 20,000,000 > 1천만 → 15년 그대로 (종전 M-3)
    const r = calcInstallmentSchedule({
      ...gift,
      finalTax: 320_000_000,
      giftSpecialTreatment: true,
      eventDate: d("2024-03-15"),
      filingDeadline: d("2024-06-30"),
      requestedYears: 15,
    });
    expect(r.appliedYears).toBe(15);

    const pre = calcInstallmentSchedule({
      ...gift,
      finalTax: 320_000_000,
      giftSpecialTreatment: true,
      eventDate: d("2023-08-10"),
      filingDeadline: d("2023-11-30"), // 목요일 — 2023-12-31(일)은 §5①로 2024-01-02 신청 가능(15년)
      requestedYears: 15,
    });
    expect(pre.appliedYears).toBe(5);
    expect(pre.notes.some((n) => n.includes("부칙 제5조"))).toBe(true);
  });

  it("GI-3 §71② 단서 — 4천만원: 회분 1천만원 초과가 되도록 2년으로 단축 (종전 M-16)", () => {
    // y=3: 40M/4 = 10,000,000 (초과 아님) / y=2: 40M/3 → 13,333,330 > 1천만
    const r = calcInstallmentSchedule({
      ...gift,
      finalTax: 40_000_000,
      eventDate: d("2025-04-10"),
      filingDeadline: d("2025-07-31"),
      requestedYears: 5,
    });
    expect(r.appliedYears).toBe(2);
    expect(r.autoShortened).toBe(true);
    expect(r.rows.map((x) => x.principal)).toEqual([13_333_340, 13_333_330, 13_333_330]);
    expect(r.notes.some((n) => n.includes("일반분"))).toBe(false);
  });
});

describe("원금 끝수·가산금 (§72·국고금 관리법)", () => {
  it("GI-4 6천만원·희망 5년 → 4년(회분 1천2백만) · 가산금 = 잔액 × 3.1% (2025.3.21.~ 율, 만 1년)", () => {
    const r = calcInstallmentSchedule({
      ...gift,
      finalTax: 60_000_000,
      eventDate: d("2025-04-10"),
      filingDeadline: d("2025-07-31"),
      requestedYears: 5,
    });
    expect(r.appliedYears).toBe(4);
    expect(r.rows.map((x) => x.principal)).toEqual(Array(5).fill(12_000_000));
    expect(r.rows.map((x) => x.surcharge)).toEqual([0, 1_488_000, 1_116_000, 744_000, 372_000]);
    expect(r.rows.map((x) => x.dueDate.toISOString().slice(0, 10))).toEqual([
      "2025-07-31",
      "2026-07-31",
      "2027-07-31",
      "2028-07-31",
      "2029-07-31",
    ]);
  });

  it("GI-5 허가일 입력 — 2회차부터 허가일 기준, 1회차 가산금은 신고기한 다음 날부터", () => {
    const r = calcInstallmentSchedule({
      ...gift,
      finalTax: 60_000_000,
      eventDate: d("2025-04-10"),
      filingDeadline: d("2025-07-31"),
      permitDate: d("2025-09-30"),
      requestedYears: 4,
    });
    expect(r.rows[1].dueDate.toISOString().slice(0, 10)).toBe("2026-09-30");
    // 2025-07-31 → 2026-07-31 만 1년 1,488,000 + 남는 61일 48M × 61 × 3.1% ÷ 365 = 248,679.45
    // = 1,736,679.45 → 10원 미만 버림
    expect(r.rows[1].surcharge).toBe(1_736_670);
    expect(r.rows[2].surcharge).toBe(1_116_000); // 2026-09-30 → 2027-09-30 만 1년 × 잔액 36M
  });
});

describe("상속세 전용 분기 차단", () => {
  it("GI-6 familyBusiness를 넘겨도 증여는 일반 일정 한 줄씩만", () => {
    const r = calcInstallmentSchedule({
      ...gift,
      finalTax: 300_000_000,
      eventDate: d("2025-04-10"),
      filingDeadline: d("2025-07-31"),
      requestedYears: 5,
      familyBusiness: {
        familyBusinessValue: 1_000_000_000,
        familyBusinessDeduction: 0,
        grossEstateValue: 1_000_000_000,
        mode: "straight20",
      },
    });
    expect(r.rows.every((x) => x.segment === "general")).toBe(true);
    expect(r.rows).toHaveLength(6);
  });

  it("GI-7 2022.1.1. 전 증여도 5년 — 상속세 「2022. 1. 1. 전 상속개시」 안내 없음", () => {
    const r = calcInstallmentSchedule({
      ...gift,
      finalTax: 300_000_000,
      eventDate: d("2019-05-10"),
      filingDeadline: d("2019-08-31"),
      requestedYears: 5,
    });
    expect(r.appliedYears).toBe(5);
    expect(r.notes.some((n) => n.includes("상속개시"))).toBe(false);
  });
});

describe("가산율 적용 방법 (상증령 §69·부칙)", () => {
  it("GI-8 2016.2.5. 전 증여 — 신청일 율 고정 + 법원 판례 안내(증여 문구)", () => {
    const r = calcInstallmentSchedule({
      ...gift,
      finalTax: 300_000_000,
      eventDate: d("2015-12-20"),
      filingDeadline: d("2016-03-31"),
      requestedYears: 5,
    });
    const note = r.notes.find((n) => n.startsWith("2016. 2. 5. 전"));
    expect(note).toContain("2016. 2. 5. 전 증여");
    expect(note).toContain("2020다288184");
  });

  it("GI-9 2016.2.5. 이후 증여·2020.2.11. 전 신청 — 2016. 2. 5. 시행 §69 안내", () => {
    const r = calcInstallmentSchedule({
      ...gift,
      finalTax: 300_000_000,
      eventDate: d("2016-03-10"),
      filingDeadline: d("2016-06-30"),
      requestedYears: 5,
    });
    expect(r.notes.some((n) => n.includes("2016. 2. 5. 시행 상증령 §69"))).toBe(true);
  });
});

describe("§30의6 특례분 + 일반분 혼합", () => {
  const mixed = {
    ...gift,
    finalTax: 300_000_000,
    giftSpecialTreatment: true,
    giftHasOrdinaryPortion: true,
    requestedYears: 15,
  };

  it("GI-10 2024.1.1. 이후 신청 — 기간이 15년·5년으로 갈려 일정표 대신 사유", () => {
    const r = calcInstallmentSchedule({
      ...mixed,
      eventDate: d("2025-04-10"),
      filingDeadline: d("2025-07-31"),
    });
    expect(r.rows).toEqual([]);
    expect(r.unsupportedReason).toContain("§30의6");
  });

  it("GI-11 2024.1.1. 전 신청 — 둘 다 5년이라 일정표를 만든다", () => {
    const r = calcInstallmentSchedule({
      ...mixed,
      eventDate: d("2023-08-10"),
      filingDeadline: d("2023-11-30"), // 목요일 — 2023-12-31(일)은 §5①로 2024-01-02 신청 가능(15년)
    });
    expect(r.unsupportedReason).toBeUndefined();
    expect(r.appliedYears).toBe(5);
  });
});
