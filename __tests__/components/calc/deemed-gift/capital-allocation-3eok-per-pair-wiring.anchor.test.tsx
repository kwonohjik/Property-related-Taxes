/**
 * anchor: §39 cap-table 3억 금액기준 쌍별 판정 — 쌍별 선행 이익 칸 배선(⑤·④·⑧·⑫·⑦·왕복)
 * 사용자 결정(2026-12-03): 3억은 증여자·수증자 쌍별 · §43② 선행 이익도 증여자별 칸 · 결과에 판정 단위 고지.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { CapitalIncreaseAllocationFields } from "@/components/calc/deemed-gift/capital-forms";
import { AllocationResultView } from "@/components/calc/results/AllocationResultView";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcCapitalIncreaseAllocation } from "@/lib/tax-engine/gift-deemed/capital-increase-allocation";
import type { CapitalIncreaseAllocationResult, CapitalIncreaseAllocationInput } from "@/lib/tax-engine/gift-deemed/types";

afterEach(cleanup);

type Row = DeemedFormState["ciAllocRows"][number];
const row = (id: string, name: string, pre: string, ent: string, sub: string, over: Partial<Row> = {}): Row => ({
  id, name, preShares: pre, entitledShares: ent, subscribedShares: sub, reallocatedShares: "", relatedTo: [],
  allocationMethod: "normal", isCorporate: false, faceValueSum: "", priorSameClauseGainByDonor: {}, ...over,
});
/** 저가 · A가 특수관계 G1·G2의 실권(각 300,000주)으로 각 214,000,000 — 30% 미달 */
function capForm(aOver: Partial<Row> = {}, extra: Row[] = []): DeemedFormState {
  return {
    ...INITIAL_DEEMED,
    type: "capital_increase_allocation",
    giftDate: "2025-06-02",
    ciAllocDirection: "low",
    ciAllocPrePrice: "10000",
    ciAllocNewPrice: "7500",
    ciAllocRows: [
      row("A", "A", "400000", "400000", "400000", { relatedTo: ["G1", "G2"], ...aOver }),
      row("G1", "G1", "300000", "300000", "0"),
      row("G2", "G2", "300000", "300000", "0"),
      ...extra,
    ],
  };
}
const wire = (f: DeemedFormState) =>
  JSON.parse(JSON.stringify(buildDeemedGiftInput(f))) as { shareholders: Array<Record<string, unknown>> };
function viaPipeline(f: DeemedFormState) {
  const parsed = deemedGiftInputSchema.safeParse(wire(f));
  if (!parsed.success) throw new Error(parsed.error.message);
  // ⑭ route.ts:65-66과 같은 분기 — cap-table은 router가 아니라 이 함수로 간다
  return calcCapitalIncreaseAllocation(parsed.data as unknown as CapitalIncreaseAllocationInput);
}
const total = (r: CapitalIncreaseAllocationResult, b: string) => r.perBeneficiary.find((p) => p.beneficiaryId === b)?.total;

describe("[CTP] cap-table 3억 쌍별 판정 배선", () => {
  it("[CTP-1] ⑤ 특수관계 주주마다 선행 이익 칸 — 관계없는 주주 칸은 없고 종전 합계 칸도 없다", () => {
    render(<CapitalIncreaseAllocationFields form={capForm({}, [row("X", "X", "1", "1", "1")])} set={() => {}} />);
    expect(screen.getByTestId("ci-alloc-prior-0-G1")).toBeInTheDocument();
    expect(screen.getByTestId("ci-alloc-prior-0-G2")).toBeInTheDocument();
    expect(screen.queryByTestId("ci-alloc-prior-0-X")).toBeNull();
    expect(screen.queryByTestId("ci-alloc-prior-0")).toBeNull();
  });

  it("[CTP-2] ⑤ 구 이력의 합계 값이 있으면 종전 칸을 다시 보여 준다", () => {
    render(<CapitalIncreaseAllocationFields form={capForm({ priorSameClauseGain: "100000000" })} set={() => {}} />);
    expect(screen.getByTestId("ci-alloc-prior-0")).toBeInTheDocument();
  });

  it("[CTP-3] ④ 특수관계인 몫의 양수 값만 싣는다 — 관계를 끈 주주·0·빈 칸은 빠진다 · 종전 필드는 보내지 않는다", () => {
    const b = wire(capForm({ relatedTo: ["G1"], priorSameClauseGainByDonor: { G1: "100000000", G2: "50000000", X: "1" } }));
    expect(b.shareholders[0].priorSameClauseGainByDonor).toEqual({ G1: 100_000_000 });
    expect("priorSameClauseGain" in b.shareholders[0]).toBe(false);
    expect("priorSameClauseGainByDonor" in wire(capForm()).shareholders[0]).toBe(false);
  });

  it("[CTP-4] ⑧ 구 이력 합계 값 → 차단 · ⑫ 종전 필드 → 400 (3중 일치)", () => {
    expect(validateDeemedInput(capForm({ priorSameClauseGain: "100000000" }))).toMatch(/특수관계 주주별 칸에 다시 입력/);
    const direct = { ...wire(capForm()), shareholders: wire(capForm()).shareholders.map((s, i) => (i === 0 ? { ...s, priorSameClauseGain: 100_000_000 } : s)) };
    expect(deemedGiftInputSchema.safeParse(direct).success).toBe(false);
  });

  it.each([
    ["선행 이익 없음 — 쌍마다 3억 미만", {}, 0],
    ["G1 쌍에 1억 — G1분만 과세", { priorSameClauseGainByDonor: { G1: "100000000" } }, 214_000_000],
    ["관계를 끈 G2 칸의 stale 값은 무시", { relatedTo: ["G1"], priorSameClauseGainByDonor: { G2: "100000000" } }, 0],
  ] as const)("[CTP-5] ⑧ 통과 → ④⑫⑭ 왕복: %s → %d", (_l, over, value) => {
    const f = capForm(over as Partial<Row>);
    expect(validateDeemedInput(f)).toBeNull();
    expect(total(viaPipeline(f), "A")).toBe(value);
  });

  it("[CTP-7] ⑤ 행을 지우면 그 주주를 증여자로 한 선행 이익도 지운다 — 같은 id로 새로 추가한 행이 물려받지 않는다 (리뷰 확정)", () => {
    let next: Partial<DeemedFormState> = {};
    const f = capForm({ priorSameClauseGainByDonor: { G1: "100000000", G2: "5" } });
    render(<CapitalIncreaseAllocationFields form={f} set={(p) => { next = p; }} />);
    fireEvent.click(screen.getByTestId("ci-alloc-remove-2")); // G2 삭제
    expect(next.ciAllocRows?.[0].priorSameClauseGainByDonor).toEqual({ G1: "100000000" });
  });

  it("[CTP-6] ⑦ 3억으로 결론이 갈린 결과에 판정 단위 고지", () => {
    const r = viaPipeline(capForm());
    render(<AllocationResultView result={r} onToGiftTax={() => {}} selectedDoneeIndex={0} onSelectDonee={() => {}} />);
    expect(screen.getByTestId("ci-alloc-threshold-per-pair").textContent).toMatch(/증여자·수증자별로 판정/);
  });
});
