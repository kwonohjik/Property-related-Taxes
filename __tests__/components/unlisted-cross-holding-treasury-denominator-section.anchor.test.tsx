/**
 * @vitest-environment jsdom
 *
 * U-21 남은 한계(Q-U21-1) ⑤ anchor — 「다른 비상장법인 주식 보유」 행의 10% 초과 판정(상대 칸 노출)이
 * 엔진 주입 대상 술어(selectCrossHoldingInjectionTargets → isOverTenPercentHolding)와 같다.
 * 분모 무효(자기주식 ≥ 발행주식총수) 행은 화면이 상대 칸을 숨기고, 술어도 대상이 아니다.
 * 상태 칸은 ⑧·⑫와 같은 술어(holdingShareCountConflict)로 모순 종류를 보인다 — 발행주식총수를 입력했는데
 * 「발행주식총수 입력 필요」가 뜨지 않는다(발행주식총수 미입력 행만 그 문구).
 * ⑧·⑫ 문구가 가리키는 세 칸(보유 주식수·발행주식총수·자기주식 (분모제외))은 모든 행에서 보인다.
 *
 * 짝: __tests__/calc/unlisted-cross-holding-treasury-denominator.anchor.test.ts (엔진·⑧·⑫·route)
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { OtherUnlistedHoldingSection } from "@/components/calc/inheritance/unlisted-stock-v2/OtherUnlistedHoldingSection";
import { selectCrossHoldingInjectionTargets } from "@/lib/tax-engine/property-valuation/cross-holding-equations";
import type { OtherUnlistedHolding } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import { holdingShareCountConflict } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";

afterEach(cleanup);

const CP = {
  netAssetExStock: 500_000_000, totalLiabilities: 100_000_000, issuedShares: 1_000, netIncomePerShare: 0,
  isRealEstateHeavy: false, netAssetOnly: true, crossHeldOfTarget: 200,
};
const row = (treasuryShares: number, o: Partial<OtherUnlistedHolding> = {}): OtherUnlistedHolding => ({
  rowId: "c", issuerCorpName: "C법인", holdingShares: 50, totalShares: 1_000, bookValue: 100_000_000,
  treasuryShares, counterparty: CP, ...o,
});

const TREASURY = "자기주식이 발행주식총수 이상";
const HOLDING = "보유 주식수가 발행주식총수 − 자기주식보다 많음";
const CASES: Array<{
  label: string; h: OtherUnlistedHolding; status: string; over10: boolean; conflict: "treasury" | "holding" | null;
}> = [
  { label: "분모 0(자기주식 = 발행)", h: row(1_000), status: TREASURY, over10: false, conflict: "treasury" },
  { label: "분모 음수(자기주식 > 발행)", h: row(1_200), status: TREASURY, over10: false, conflict: "treasury" },
  { label: "분모 0 · 상대 η 0", h: row(1_000, { counterparty: { ...CP, issuedShares: 0 } }), status: TREASURY, over10: false, conflict: "treasury" },
  { label: "발행주식총수 미입력(0)", h: row(0, { totalShares: 0 }), status: "발행주식총수 입력 필요", over10: false, conflict: null },
  { label: "분모 500(정확히 10%)", h: row(500), status: "보유비율 10.00% — 10% 이하", over10: false, conflict: null },
  { label: "분모 499(10.02%)", h: row(501), status: "보유비율 10.02% — 10% 초과", over10: true, conflict: null },
  { label: "보유 = 발행 − 자기(50 = 50)", h: row(950), status: "보유비율 100.00% — 10% 초과", over10: true, conflict: null },
  { label: "보유 > 발행 − 자기(50 > 1)", h: row(999), status: HOLDING, over10: true, conflict: "holding" },
];

describe("⑤ 10% 초과 판정 = 엔진 주입 대상 술어", () => {
  for (const c of CASES) {
    it(`${c.label} → 「${c.status}」 · 상대 칸 ${c.over10 ? "보임" : "숨김"} · 술어 대상 ${c.over10}`, () => {
      const { queryByText, getByText, getAllByText } = render(
        <OtherUnlistedHoldingSection holdings={[c.h]} onChange={() => {}} />,
      );
      getByText(c.status);
      expect(queryByText("상대 발행주식총수 η") !== null).toBe(c.over10);
      expect(queryByText("장부가액") !== null).toBe(c.over10);
      expect(selectCrossHoldingInjectionTargets([c.h]).length > 0).toBe(c.over10);
      // 상태 칸 모순 표시 = ⑧·⑫ 술어
      expect(holdingShareCountConflict(c.h)).toBe(c.conflict);
      expect(queryByText(TREASURY) !== null).toBe(c.conflict === "treasury");
      expect(queryByText(HOLDING) !== null).toBe(c.conflict === "holding");
      // ⑧·⑫ 문구가 가리키는 칸은 늘 보인다
      getByText("보유 주식수");
      expect(getAllByText("발행주식총수").length).toBeGreaterThan(0);
      getByText("자기주식 (분모제외)");
    });
  }
});
