import { describe, it, expect } from "vitest";
import {
  evaluateReceivable,
  resolveReceivableRecoveryYears,
} from "@/lib/tax-engine/property-valuation";
import { resolveReceivableDiscountRate } from "@/lib/tax-engine/data/gift-deemed-rates";
import {
  receivableYearIndex,
  resolveReceivableThresholdYears,
} from "@/lib/tax-engine/property-valuation-receivable";
import { receivableIssue } from "@/lib/calc/estate-item-receivable-validate";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 채권가액 평가 — 상증령 §58② / 상증칙 §18의2② / 상증칙 §18의3(적정할인율).
 * - 기타채권(회수기간 5년 이내): 원본 + 평가기준일까지 미수이자상당액
 * - 장기·변경채권(5년 초과·회사정리 등): Σ 회수금액(원본+이자) ÷ (1+적정할인율)ⁿ, round-half-up
 * - 회수불가능: §58② 단서 산입 제외
 * 설계: docs/02-design/features/inheritance-receivable-valuation.engine.design.md
 * anchor RC-B1: 교재 정리채권 — 인가일 2020.12.20, 원금 50억 10년거치 5년분할, 평가기준일 2022.12.20, 8%.
 */

const base = (p: Partial<EstateItem>): EstateItem => ({
  id: "rc-1",
  name: "테스트 채권",
  category: "receivable",
  ...p,
});

describe("채권가액 평가 (§58②·상증칙§18의2②)", () => {
  // ── 케이스 B: 장기 정리채권 현가할인 ──────────────────────────
  it("[RC-B1] 정리채권 현가 — 5회차 합계 2,837,396,278 (8%, round-half-up)", () => {
    const r = evaluateReceivable(
      base({
        receivableKind: "reorg",
        receivableMode: "discounted",
        receivableValuationDate: new Date("2022-12-20"),
        receivableSchedule: [
          { recoverDate: new Date("2031-12-20"), amount: 1_500_000_000 }, // 10억+이자5억
          { recoverDate: new Date("2032-12-20"), amount: 1_400_000_000 },
          { recoverDate: new Date("2033-12-20"), amount: 1_300_000_000 },
          { recoverDate: new Date("2034-12-20"), amount: 1_200_000_000 },
          { recoverDate: new Date("2035-12-20"), amount: 1_100_000_000 },
        ],
      }),
    );
    expect(r.valuatedAmount).toBe(2_837_396_278);
    expect(r.method).toBe("standard_price");
  });

  it("[RC-B1a] 첫 회차 검산 — 1.5억 ÷ 1.08^9 = 750,373,451 (round)", () => {
    const r = evaluateReceivable(
      base({
        receivableMode: "discounted",
        receivableValuationDate: new Date("2022-12-20"),
        receivableSchedule: [
          { recoverDate: new Date("2031-12-20"), amount: 1_500_000_000 },
        ],
      }),
    );
    expect(r.valuatedAmount).toBe(750_373_451);
  });

  // ── 케이스 A: 기타채권 단순합산 ──────────────────────────────
  it("[RC-A1] 원본 1억 + 미수이자 300만 = 103,000,000", () => {
    const r = evaluateReceivable(
      base({
        receivableMode: "simple",
        receivablePrincipal: 100_000_000,
        receivableAccruedInterest: 3_000_000,
      }),
    );
    expect(r.valuatedAmount).toBe(103_000_000);
  });

  it("[RC-A2] 무이자 단기채권 — 원본만 50,000,000", () => {
    const r = evaluateReceivable(
      base({ receivableMode: "simple", receivablePrincipal: 50_000_000 }),
    );
    expect(r.valuatedAmount).toBe(50_000_000);
  });

  // ── 케이스 C: 회수불가능 (§58② 단서) ────────────────────────
  it("[RC-C1] 전부 회수불가능 → 0", () => {
    const r = evaluateReceivable(
      base({
        receivableMode: "simple",
        receivablePrincipal: 50_000_000,
        receivableUncollectible: 50_000_000,
      }),
    );
    expect(r.valuatedAmount).toBe(0);
  });

  it("[RC-C2] 원본 5천만 − 회수불가 2천만 + 미수이자 100만 = 31,000,000", () => {
    const r = evaluateReceivable(
      base({
        receivableMode: "simple",
        receivablePrincipal: 50_000_000,
        receivableUncollectible: 20_000_000,
        receivableAccruedInterest: 1_000_000,
      }),
    );
    expect(r.valuatedAmount).toBe(31_000_000);
  });

  // ── 시대표 분기 ──────────────────────────────────────────────
  it("[RC-rate] 적정할인율 시점별 — 2010.6.1=6.5% / 2020.1.1=8.0%", () => {
    expect(resolveReceivableDiscountRate("2010-06-01")).toEqual({ numer: 65, denom: 1000 });
    expect(resolveReceivableDiscountRate("2020-01-01")).toEqual({ numer: 80, denom: 1000 });
  });

  // ── 회수기간 단일 헬퍼 ──────────────────────────────────────
  it("[RC-years] 최종 회수일 − 평가기준일 = 13년", () => {
    const years = resolveReceivableRecoveryYears(
      [
        { recoverDate: new Date("2031-12-20"), amount: 1 },
        { recoverDate: new Date("2035-12-20"), amount: 1 },
      ],
      new Date("2022-12-20"),
    );
    expect(years).toBe(13);
  });

  // ── n = 평가기준일부터 회수일이 속하는 연수 (교재 문구 · 사용자 결정 2026-12-06: 올림) ──
  it("[RC-n1] 6개월 뒤 회수 1억 → n=1, 92,592,593 (버림이면 n=0·할인 없음)", () => {
    const r = evaluateReceivable(
      base({
        receivableMode: "discounted",
        receivableValuationDate: new Date("2022-12-20"),
        receivableSchedule: [{ recoverDate: new Date("2023-06-20"), amount: 100_000_000 }],
      }),
    );
    expect(r.valuatedAmount).toBe(92_592_593);
  });

  it("[RC-n2] 8.5년 뒤 회수 15억 → n=9, 750,373,451 (버림이면 n=8)", () => {
    const r = evaluateReceivable(
      base({
        receivableMode: "discounted",
        receivableValuationDate: new Date("2022-12-20"),
        receivableSchedule: [{ recoverDate: new Date("2031-06-20"), amount: 1_500_000_000 }],
      }),
    );
    expect(r.valuatedAmount).toBe(750_373_451);
  });

  it("[RC-n3] 경계 — 정확히 9년째 날 n=9, 그 다음 날 n=10 (694,790,232)", () => {
    const v = new Date("2022-12-20");
    expect(receivableYearIndex(new Date("2031-12-20"), v)).toBe(9);
    expect(receivableYearIndex(new Date("2031-12-21"), v)).toBe(10);
    expect(receivableYearIndex(new Date("2022-12-20"), v)).toBe(0);
    expect(receivableYearIndex(new Date("2022-12-21"), v)).toBe(1);
    const r = evaluateReceivable(
      base({
        receivableMode: "discounted",
        receivableValuationDate: v,
        receivableSchedule: [{ recoverDate: new Date("2031-12-21"), amount: 1_500_000_000 }],
      }),
    );
    expect(r.valuatedAmount).toBe(694_790_232);
  });

  // ── 시기별 회수기간 임계 (상증칙 §18의2② 2001.4.3. 신설 부칙② · 2003.12.31. 개정 부칙§2) ──
  it("[RC-era1] 임계 — 2000.12.31. 없음 / 2001.1.1.~2003.12.31. 3년 / 2004.1.1.~ 5년", () => {
    expect(resolveReceivableThresholdYears("2000-12-31")).toBeNull();
    expect(resolveReceivableThresholdYears("2001-01-01")).toBe(3);
    expect(resolveReceivableThresholdYears("2003-12-31")).toBe(3);
    expect(resolveReceivableThresholdYears("2004-01-01")).toBe(5);
  });

  it("[RC-era2] 2000.12.31. 이전 평가기준일 현가할인 → 엔진 거부(종전: 7.5%로 48,519,393 산출)", () => {
    expect(() =>
      evaluateReceivable(
        base({
          receivableMode: "discounted",
          receivableValuationDate: "2000-06-01",
          receivableSchedule: [{ recoverDate: "2010-06-01", amount: 100_000_000 }],
        }),
      ),
    ).toThrow(/2000\.12\.31\. 이전/);
    // 2001.1.1. 이후분은 7.5%로 할인된다
    const r = evaluateReceivable(
      base({
        receivableMode: "discounted",
        receivableValuationDate: "2001-01-01",
        receivableSchedule: [{ recoverDate: "2011-01-01", amount: 100_000_000 }],
      }),
    );
    expect(r.valuatedAmount).toBeGreaterThan(0);
  });

  // ── 입회금·보증금 회수기간 미정 5년 간주 (§18의2②1호 후단, 2004.1.1.~) ──
  it("[RC-d1] 입회금 1억 회수기간 미정 → 5년 간주 ÷1.08⁵ = 68,058,320", () => {
    const r = evaluateReceivable(
      base({
        receivableMode: "discounted",
        receivableTermUndetermined: true,
        receivablePrincipal: 100_000_000,
        receivableValuationDate: new Date("2022-12-20"),
        // 스케줄이 남아 있어도 간주 모드는 원본만 쓴다
        receivableSchedule: [{ recoverDate: new Date("2023-12-20"), amount: 999 }],
      }),
    );
    expect(r.valuatedAmount).toBe(68_058_320);
    expect(r.breakdown[0].label).toContain("5년 간주");
  });

  it("[RC-d2] 2003.12.31. 이전 평가분 5년 간주 → 엔진 거부", () => {
    expect(() =>
      evaluateReceivable(
        base({
          receivableMode: "discounted",
          receivableTermUndetermined: true,
          receivablePrincipal: 100_000_000,
          receivableValuationDate: "2003-06-01",
        }),
      ),
    ).toThrow(/2004\.1\.1\./);
  });

  // ── ⑧↔⑫ 같은 leaf ──
  it("[RC-v1] 검증 leaf — 시기·간주 원본 누락 차단, 정상 입력 통과", () => {
    const disc = base({ receivableMode: "discounted" });
    expect(receivableIssue(disc, "2000-12-31")?.field).toBe("receivableMode");
    expect(receivableIssue(disc, "2001-01-01")).toBeNull();
    const deemed = base({ receivableMode: "discounted", receivableTermUndetermined: true });
    expect(receivableIssue(deemed, "2003-12-31")?.field).toBe("receivableTermUndetermined");
    expect(receivableIssue(deemed, "2004-01-01")?.field).toBe("receivablePrincipal");
    expect(receivableIssue({ ...deemed, receivablePrincipal: 1 }, "2004-01-01")).toBeNull();
    // simple 모드는 시기와 무관
    expect(receivableIssue(base({ receivableMode: "simple" }), "1999-01-01")).toBeNull();
  });

  it("[RC-v2] ⑫ Zod — 2000년 현가할인 차단 · 간주 모드는 스케줄 없이 통과", () => {
    const pre = estateItemSchema.safeParse({
      id: "z1", name: "대여금", category: "receivable", receivableMode: "discounted",
      receivableValuationDate: "2000-06-01",
      receivableSchedule: [{ recoverDate: "2010-06-01", amount: 1 }],
    });
    expect(pre.success).toBe(false);
    expect(pre.error?.issues.some((i) => i.path.includes("receivableMode"))).toBe(true);
    const deemed = estateItemSchema.safeParse({
      id: "z2", name: "회원권 입회금", category: "receivable", receivableMode: "discounted",
      receivableTermUndetermined: true, receivablePrincipal: 100_000_000,
      receivableValuationDate: "2022-12-20",
    });
    expect(deemed.success).toBe(true);
    if (deemed.success) expect((deemed.data as { receivableTermUndetermined?: boolean }).receivableTermUndetermined).toBe(true);
  });
});
