/**
 * Anchor — 연부연납 시기 구분 (상증법 §71②·상증령 §69·각 개정 부칙)
 *
 * 차이 1 — 상속 일반분 연부연납 기간 상한
 *   - 2022.1.1. 이후 상속개시: 10년 (현행 §71②1나)
 *   - 그 전 상속개시: 5년 (2021.1.1. 시행 §71②2호) — 법률 제18591호 부칙 제2조(시행 이후 상속개시분부터)
 *   - 2023.1.1. 전 상속개시 가업상속재산분은 기간·거치 구조가 달라(10년/3년 거치 7년, 50% 이상 20년/5년 거치 15년)
 *     일정표를 만들지 않는다 — 법률 제19195호 부칙 제9조(일반분 2022.1.1.과 기준일이 다르다).
 *
 * 차이 2 — 연부연납 가산금 가산율 적용 방법 (신청일 = 신고기한으로 본다)
 *   - 2020.2.11. 전 신청: 연부연납 신청일 현재 이자율 고정 (2016.2.5. 시행 §69 / 그 전은 조심2017서2859 합동회의)
 *     · 영 제30391호 부칙 제12조 단서: 2020.2.11. 이후 납부분부터 개정규정(납부일 현재) 선택 적용 가능
 *   - 2020.2.11. 이후 신청: 각 회분 납부일 현재 이자율 (2020.2.11. 시행 §69)
 *   - 2023.2.28. 이후 납부분: 기간 중 율이 바뀌면 바뀌기 전 기간은 이전 율 (현행 §69②)
 *     · 영 제33278호 부칙 제9조②: 2023.2.28. 전 허가받은 자는 §69② 적용 안 함 선택 가능
 */
import { describe, it, expect } from "vitest";
import {
  calcInstallmentSchedule,
  inheritanceGeneralMaxYears,
} from "@/lib/tax-engine/credits/installment-payment";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const TODAY = d("2026-12-06");

const row = (r: ReturnType<typeof calcInstallmentSchedule>, no: number) =>
  r.rows.find((x) => x.installmentNo === no && x.segment === "general")!;

describe("차이 1 — 상속개시일별 일반분 기간 상한 (§71②, 부칙 제18591호 제2조)", () => {
  it("ERA-1a 경계: 2021-12-31 상속 → 5년 · 2022-01-01 상속 → 10년", () => {
    expect(inheritanceGeneralMaxYears(d("2021-12-31"))).toBe(5);
    expect(inheritanceGeneralMaxYears(d("2022-01-01"))).toBe(10);
  });

  it("ERA-1b 2019년 상속에 10년 요청 → 5년 적용(회차 0~5)", () => {
    const r = calcInstallmentSchedule({
      finalTax: 600_000_000,
      eventDate: d("2019-01-15"),
      filingDeadline: d("2019-07-31"),
      requestedYears: 10,
      today: TODAY,
    });
    expect(r.appliedYears).toBe(5);
    expect(r.rows).toHaveLength(6);
    expect(r.rows.every((x) => x.principal === 100_000_000)).toBe(true);
    expect(r.notes.some((n) => n.includes("5년"))).toBe(true);
  });

  it("ERA-1c 2022년 상속에 10년 요청 → 10년 그대로", () => {
    const r = calcInstallmentSchedule({
      finalTax: 1_100_000_000,
      eventDate: d("2022-01-01"),
      filingDeadline: d("2022-07-31"),
      requestedYears: 10,
      today: TODAY,
    });
    expect(r.appliedYears).toBe(10);
  });

  it.each([
    ["2021-06-01", "2021-12-31"],
    ["2022-12-31", "2023-06-30"],
  ])("ERA-1d 2023.1.1. 전 상속(%s) + 가업상속재산 → 일정표 없음 + 사유", (eventDate, filingDeadline) => {
    const r = calcInstallmentSchedule({
      finalTax: 1_100_000_000,
      eventDate: d(eventDate),
      filingDeadline: d(filingDeadline),
      requestedYears: 5,
      today: TODAY,
      familyBusiness: {
        familyBusinessValue: 440_000_000,
        familyBusinessDeduction: 0,
        grossEstateValue: 1_100_000_000,
        mode: "straight20",
      },
    });
    expect(r.rows).toHaveLength(0);
    expect(r.unsupportedReason).toMatch(/2023\. ?1\. ?1\./);
  });
});

describe("차이 2 — 가산율 적용 방법 시기 구분 (상증령 §69·부칙)", () => {
  // 2019년 상속 · 신고기한(=신청일) 2019-07-31 · 신청일 율 2.1%(2019.3.20.~) · 5년
  const pre2020 = {
    finalTax: 600_000_000,
    eventDate: d("2019-01-15"),
    filingDeadline: d("2019-07-31"),
    requestedYears: 5,
    today: TODAY,
  };

  it("ERA-2a 2020.2.11. 전 신청 → 전 회차 신청일 율(2.1%) 고정", () => {
    const r = calcInstallmentSchedule(pre2020);
    // 회차1: 2019-08-01~2020-07-31 = 만 1년(윤년 366일) → 500M × 2.1% 그대로
    expect(row(r, 1).surcharge).toBe(10_500_000);
    expect(row(r, 2).surcharge).toBe(8_400_000); // 400M × 2.1%
    expect(row(r, 3).surcharge).toBe(6_300_000); // 300M × 2.1%
    expect(row(r, 4).surcharge).toBe(4_200_000); // 200M × 2.1%
    expect(row(r, 5).surcharge).toBe(2_100_000); // 만 1년(366일) → 100M × 2.1%
  });

  it("ERA-2a2 개정 미선택 종전 신청분 — 2023.2.28. 이후 납부분(4·5회)도 신청일 율 하나 · §69② 겹치지 않는 근거 안내", () => {
    const r = calcInstallmentSchedule(pre2020);
    // §69②는 ①(납부일 현재)의 율이 바뀔 때 나누는 규정 — 종전 §69(신청일 현재)를 따르는 이 신청분에는 나눌 율이 없다
    const note = r.notes.find((n) => n.includes("§69②"));
    expect(note).toContain("신청일 현재 가산율 하나로");
    expect(note).toContain("영 제30391호 부칙 제12조");
    expect(r.notes.some((n) => n.includes("§69②") && n.includes("확인이 필요"))).toBe(false);
  });

  it("ERA-2b 부칙 제12조 선택 → 2020.2.11. 이후 납부분은 납부일 율, 2023.2.28. 이후는 구간 분할", () => {
    const r = calcInstallmentSchedule({ ...pre2020, surchargeElections: { elect2020Amendment: true } });
    expect(row(r, 1).surcharge).toBe(9_000_000); // 만 1년(366일) → 500M × 1.8%(2020-07-31 현재)
    expect(row(r, 2).surcharge).toBe(4_800_000); // 400M × 1.2%(2021-07-31 현재)
    expect(row(r, 3).surcharge).toBe(3_600_000); // 300M × 1.2%
    // 회차4(2023-07-31): 2022-08-01~2023-03-19 231일 1.2% + 2023-03-20~07-31 134일 2.9%
    expect(row(r, 4).surcharge).toBe(3_648_210);
  });

  // 2021년 상속 · 신고기한 2021-09-30 → 2020.2.11.~2023.2.27. 신청
  const mid = {
    finalTax: 600_000_000,
    eventDate: d("2021-03-10"),
    filingDeadline: d("2021-09-30"),
    requestedYears: 5,
    today: TODAY,
  };

  it("ERA-2c 2020.2.11.~ 신청 → 2023.2.28. 전 납부분은 납부일 율, 이후는 구간 분할", () => {
    const r = calcInstallmentSchedule(mid);
    expect(row(r, 1).surcharge).toBe(6_000_000); // 500M × 1.2%(2022-09-30 현재)
    // 회차2(2023-09-30): 2022-10-01~2023-03-19 170일 1.2% + 2023-03-20~09-30 195일 2.9%
    expect(row(r, 2).surcharge).toBe(8_432_870);
  });

  it("ERA-2d 부칙 제9조② 선택(§69② 적용 안 함) → 2023.2.28. 이후도 납부일 율 한 가지", () => {
    const r = calcInstallmentSchedule({ ...mid, surchargeElections: { optOut2023Split: true } });
    expect(row(r, 2).surcharge).toBe(11_600_000); // 400M × 2.9%(2023-09-30 현재)
  });

  it("ERA-2e 2023.2.28. 이후 신청에는 선택권이 없다(입력해도 구간 분할)", () => {
    const base = {
      finalTax: 100_000_000,
      eventDate: d("2024-03-15"),
      filingDeadline: d("2024-09-30"),
      requestedYears: 1,
      today: TODAY,
    };
    const a = calcInstallmentSchedule(base);
    const b = calcInstallmentSchedule({
      ...base,
      surchargeElections: { elect2020Amendment: true, optOut2023Split: true },
    });
    expect(b.rows).toEqual(a.rows);
  });

  it("ERA-2f 구간 분할 — 가산율이 바뀐 날(2025-03-21)부터 새 율", () => {
    const r = calcInstallmentSchedule({
      finalTax: 100_000_000,
      eventDate: d("2024-03-15"),
      filingDeadline: d("2024-09-30"),
      requestedYears: 1,
      today: TODAY,
    });
    // 50M × (2024-10-01~2025-03-20 171일 × 3.5% + 2025-03-21~09-30 194일 × 3.1%) / 365
    expect(row(r, 1).surcharge).toBe(1_643_690);
  });
});

describe("만 1년 단위 — 윤년 1년 안에서 율이 바뀌면 그 해 실제 일수(366)로 안분", () => {
  it("ERA-3a 2023-10-01~2024-09-30(366일) · 2024-03-22 3.5% → 173일 2.9% + 193일 3.5%, ÷366", () => {
    const r = calcInstallmentSchedule({
      finalTax: 100_000_000,
      eventDate: d("2023-03-10"),
      filingDeadline: d("2023-09-30"),
      requestedYears: 1,
      today: TODAY,
    });
    // 50M × (173×2.9% + 193×3.5%) / 366 = 1,608,196 → 10원 미만 버림
    expect(row(r, 1).surcharge).toBe(1_608_190);
  });

  it("ERA-3b 1년 미만으로 남는 일수는 ÷365 — 허가 지연 455일 = 만 1년 + 90일", () => {
    const r = calcInstallmentSchedule({
      finalTax: 100_000_000,
      eventDate: d("2025-01-10"),
      filingDeadline: d("2025-07-31"),
      permitDate: d("2025-10-29"),
      requestedYears: 1,
      today: TODAY,
      futureSurchargeRate: 0.031,
    });
    // 회차1 2026-10-29: 만 1년(2025-08-01~2026-07-31) 50M×3.1% + 90일(2026-08-01~10-29) 50M×90×3.1%/365
    expect(row(r, 1).surcharge).toBe(1_550_000 + 382_190);
  });
});

describe("2016.2.5. 전 상속개시 — 신청일 율 유지 + 판례 안내", () => {
  const run = (death: string, filing: string) =>
    calcInstallmentSchedule({
      finalTax: 600_000_000,
      eventDate: d(death),
      filingDeadline: d(filing),
      requestedYears: 5,
      today: TODAY,
    });

  it("ERA-4a 2016-02-04 상속 → 판례(기간별) 안내 노출", () => {
    expect(run("2016-02-04", "2016-08-31").notes.some((n) => n.includes("2020다288184"))).toBe(true);
  });

  it("ERA-4b 2016-02-05 상속 → 영 §69 「신청일 현재」 명문 — 판례 안내 없음", () => {
    expect(run("2016-02-05", "2016-08-31").notes.some((n) => n.includes("2020다288184"))).toBe(false);
  });
});
