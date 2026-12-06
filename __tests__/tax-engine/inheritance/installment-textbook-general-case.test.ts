/**
 * Anchor — 교재 「9.(1) 일반 상속」 연부연납 사례 재현 (상증법 §71·§72, 국고금 관리법 §47①)
 *
 * 상속개시 2015.12.20. → 신고기한 2016.6.30. · 결정세액 6억(신고기한 1억 즉납) · 허가 2016.9.28. · 5년
 * 2020.2.11. 전 신청 → 신청일 현재 가산율 1.8%(2016.3.7.~) 고정 (조심2017서2859 합동회의)
 *
 * ① 회차 1.. 납부기한 = 허가일부터 매년. 1회차 가산금은 신고기한 다음 날(2016.7.1.)부터 455일.
 * ③ 회분별 가산금 10원 미만 버림(국고금 관리법 §47①) — 교재 11,219,170 = 11,219,178의 끝수 버림.
 * ② 4회차(2019.9.29.~2020.9.28.)는 2020.2.29.이 들어 있어 366일 — 엔진 3,609,860 /
 *    교재 3,600,000(365일로 계산, 교재 산식 「일수 × 율 × 1/365」과 불일치). 확인 필요 — 엔진 유지.
 */
import { describe, it, expect } from "vitest";
import { calcInstallmentSchedule } from "@/lib/tax-engine/credits/installment-payment";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("교재 9.(1) 일반 상속 — 허가일 기준 납부기한 + 10원 미만 버림", () => {
  const r = calcInstallmentSchedule({
    finalTax: 600_000_000,
    inheritanceStartDate: d("2015-12-20"),
    filingDeadline: d("2016-06-30"),
    permitDate: d("2016-09-28"),
    requestedYears: 5,
    today: d("2026-12-07"),
  });
  const row = (no: number) => r.rows.find((x) => x.installmentNo === no)!;

  it("납부기한: 회차0 = 신고기한, 회차1~5 = 허가일부터 매년", () => {
    expect(r.rows.map((x) => x.dueDate.toISOString().slice(0, 10))).toEqual([
      "2016-06-30",
      "2017-09-28",
      "2018-09-28",
      "2019-09-28",
      "2020-09-28",
      "2021-09-28",
    ]);
    expect(r.rows.every((x) => x.principal === 100_000_000)).toBe(true);
  });

  it("가산금 — 교재 일치(1·2·3·5회) + 4회 윤년 366일", () => {
    expect(row(1).surcharge).toBe(11_219_170); // 5억 × 455일 × 1.8% / 365 = 11,219,178 → 10원 미만 버림
    expect(row(2).surcharge).toBe(7_200_000);
    expect(row(3).surcharge).toBe(5_400_000);
    expect(row(4).surcharge).toBe(3_609_860); // 2억 × 366 × 1.8% / 365 = 3,609,863 → 3,609,860 (교재 3,600,000)
    expect(row(5).surcharge).toBe(1_800_000);
  });

  it("허가일 미입력 → 신고기한을 허가일로 본다(종전 동작) + 안내", () => {
    const blank = calcInstallmentSchedule({
      finalTax: 600_000_000,
      inheritanceStartDate: d("2015-12-20"),
      filingDeadline: d("2016-06-30"),
      requestedYears: 5,
      today: d("2026-12-07"),
    });
    expect(blank.rows[1].dueDate.toISOString().slice(0, 10)).toBe("2017-06-30");
    expect(blank.rows[1].surcharge).toBe(9_000_000); // 5억 × 365 × 1.8% / 365
    expect(blank.notes.some((n) => n.includes("허가일 미입력"))).toBe(true);
  });
});
