import { describe, it, expect } from "vitest";
import {
  resolveCorpTaxReserved,
  withResolvedCorpTaxReserved,
  type CorpTaxReservedRow,
} from "@/lib/tax-engine/property-valuation/corp-tax-reserved";
import { calcNetAssetTotal } from "@/lib/tax-engine/property-valuation/net-asset-calc";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { caseK, caseKReservedRows } from "../_helpers/unlisted-case-k.fixture";

/**
 * ③ 법인세법상 유보금액 행 단위 입력 (PR-0c · D-8)
 * 근거: 「평가심의위원회 운영 규정」 별지 제4호 서식 부표3 제2쪽 작성방법 3 — ③ = ⑤ 기말잔액 합계 − ㉠ − ㉡ − ㉢.
 * 설계: docs/02-design/features/unlisted-stock-pdf-auto-valuation.engine.design.md §5.1
 */
const row = (id: string, endingBalance: number, treatment?: CorpTaxReservedRow["treatment"]): CorpTaxReservedRow => ({
  rowId: id,
  accountName: `과목${id}`,
  endingBalance,
  ...(treatment ? { treatment } : {}),
});

describe("resolveCorpTaxReserved — §5.1 표", () => {
  it("[CR-1] 행 없음 → 총액 그대로(source total)", () => {
    const r = resolveCorpTaxReserved({ corpTaxReservedAmount: 1_234_567 });
    expect(r).toMatchObject({ amount: 1_234_567, source: "total" });
  });

  it("[CR-2] 빈 배열 → 총액 그대로", () => {
    const r = resolveCorpTaxReserved({ corpTaxReservedAmount: -500, corpTaxReservedRows: [] });
    expect(r).toMatchObject({ amount: -500, source: "total" });
  });

  it("[CR-3] 행 있음 → 「포함」 행 합만(총액 무시) · 행 합계·제외 합계 분리", () => {
    const r = resolveCorpTaxReserved({
      corpTaxReservedAmount: 999_999_999,
      corpTaxReservedRows: [
        row("1", 100, "included"),
        row("2", 20, "excluded_insurance_reserve"),
        row("3", 30, "excluded_allowance"),
        row("4", 40, "excluded_valued_asset"),
        row("5", -7, "included"),
      ],
    });
    expect(r.source).toBe("rows");
    expect(r.amount).toBe(93);
    expect(r.rowsTotal).toBe(183);
    expect(r.excludedTotal).toBe(90);
    expect(r.rows.map((x) => x.counted)).toEqual([true, false, false, false, true]);
  });

  it("[CR-4] 행 전부 ㉠·㉡·㉢ → 0(총액으로 되돌아가지 않는다)", () => {
    const r = resolveCorpTaxReserved({
      corpTaxReservedAmount: 5_000,
      corpTaxReservedRows: [row("1", 10, "excluded_allowance"), row("2", -3, "excluded_valued_asset")],
    });
    expect(r.amount).toBe(0);
    expect(r.source).toBe("rows");
  });

  it("[CR-5] △유보 행이 빠지면 ③이 그만큼 커진다(부호 그대로)", () => {
    const r = resolveCorpTaxReserved({
      corpTaxReservedAmount: 0,
      corpTaxReservedRows: [row("1", 100, "included"), row("2", -40, "excluded_allowance")],
    });
    expect(r.amount).toBe(100);
    expect(r.rowsTotal).toBe(60);
    expect(r.excludedTotal).toBe(-40);
  });

  it("[CR-6] 처리 미선택 행은 엔진 방어로 합산(⑧·⑫가 먼저 막는다)", () => {
    const r = resolveCorpTaxReserved({ corpTaxReservedAmount: 0, corpTaxReservedRows: [row("1", 70)] });
    expect(r.amount).toBe(70);
  });
});

describe("withResolvedCorpTaxReserved — 표시용 치환", () => {
  it("[CR-7] 행 없음 → 같은 참조", () => {
    const raw = { corpTaxReservedAmount: 10 };
    expect(withResolvedCorpTaxReserved(raw)).toBe(raw);
  });

  it("[CR-8] 행 있음 → ③만 행 합으로 바꾼 새 객체(원본 불변)", () => {
    const raw = { corpTaxReservedAmount: 10, corpTaxReservedRows: [row("1", 3, "included")], other: 1 };
    const out = withResolvedCorpTaxReserved(raw);
    expect(out).not.toBe(raw);
    expect(out.corpTaxReservedAmount).toBe(3);
    expect(out.other).toBe(1);
    expect(raw.corpTaxReservedAmount).toBe(10);
  });
});

describe("사례 K — ③ 행 단위 입력", () => {
  it("[CR-K1] 제50호(을) 6행(합계 1,501,396,038) 중 「포함」 1행 → ③ 265,465,336", () => {
    const r = resolveCorpTaxReserved({ corpTaxReservedAmount: 0, corpTaxReservedRows: caseKReservedRows() });
    expect(r.rowsTotal).toBe(1_501_396_038);
    expect(r.amount).toBe(265_465_336);
  });

  it("[CR-K2] 총액 칸 0 + 행 입력 → 순자산 41,490,185,071 · 1주당 301,746(PR-0a 기준선과 같다)", () => {
    const input = caseK();
    input.netAssetValueRaw = { ...input.netAssetValueRaw, corpTaxReservedAmount: 0, corpTaxReservedRows: caseKReservedRows() };
    const r = evaluateUnlistedStockV2(input);
    expect(r.netAssetTotal).toBe(41_490_185_071);
    expect(r.finalPerShareValue).toBe(301_746);
  });

  it("[CR-K3] 행 없음 → 총액 265,465,336으로 자산총액 계산(P-10 — 행 없음 경로)", () => {
    const raw = caseK().netAssetValueRaw;
    const withTotal = calcNetAssetTotal(raw).totalAssets;
    const withZero = calcNetAssetTotal({ ...raw, corpTaxReservedAmount: 0 }).totalAssets;
    expect(withTotal - withZero).toBe(265_465_336);
  });
});
