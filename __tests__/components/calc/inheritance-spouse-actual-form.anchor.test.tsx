/**
 * 배우자 실제 상속액 — 폼 → 요청 본문 → API → 결과 (docs/00-pm/inheritance-spouse-actual-split.plan.md §5)
 *
 * 칸을 비우면 값을 보내지 않고 엔진이 정한다. 4단계 제안 금액은 엔진이 쓴 금액과 같아야 한다.
 */
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/storage/use-auto-save-calculation", async (original) => ({
  ...(await original<object>()),
  useAutoSaveCalculation: () => ({ savedId: null, status: "idle" }),
}));
vi.mock("@/components/calc/inheritance-tax-save-handler", async (original) => ({
  ...(await original<object>()),
  useRecordCount: () => 0,
}));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));
vi.mock("@/components/calc/results/InheritanceTaxResultView", () => ({
  InheritanceTaxResultView: (props: unknown) => {
    captured.current = props;
    return null;
  },
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { InheritanceTaxForm } from "@/components/calc/InheritanceTaxForm";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const heirs: FormState["heirs"] = [
  { id: "s", relation: "spouse", name: "배우자", birthDate: "1950-01-01", gender: "female" },
  { id: "c1", relation: "child", name: "자녀1", birthDate: "1980-01-01", gender: "male" },
  { id: "c2", relation: "child", name: "자녀2", birthDate: "1982-01-01", gender: "male" },
];
type Item = FormState["estateItems"][number];
const land = (id: string, value: number, split?: Record<string, number>, extra: Partial<Item> = {}): Item => ({
  id,
  category: "real_estate_land",
  name: id,
  marketValue: value,
  ...(split
    ? { heirAllocations: Object.entries(split).map(([heirId, amount]) => ({ heirId, amount })) }
    : {}),
  ...extra,
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

async function runForm(over: Partial<FormState>) {
  captured.current = null;
  let sent: { deductionInput: { spouseActualAmount?: number } } | undefined;
  let result: InheritanceTaxResult | undefined;
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    sent = JSON.parse(init.body);
    const res = await POST(
      new NextRequest("http://localhost/api/calc/inheritance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: init.body,
      }),
    );
    const json = await res.json();
    result = json.result;
    return { ok: res.status === 200, status: res.status, json: async () => json };
  });
  sessionStorage.setItem(
    "inheritanceTaxResumeInput",
    JSON.stringify({ ...INITIAL_FORM, deathDate: "2026-06-10", heirs, ...over }),
  );
  const { container } = render(<InheritanceTaxForm />);
  await act(async () => {});
  await act(async () => {
    fireEvent.click(container.querySelector('[data-testid="step-circle-4"]')!.closest("button")!);
  });
  const step4 = container.textContent ?? "";
  const button = [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === "계산하기")!;
  await act(async () => {
    fireEvent.click(button);
  });
  await waitFor(() => expect(captured.current).not.toBeNull(), { timeout: 8000 });
  const detail = result!.deductionDetail.spouseDeductionDetail!;
  return { sent: sent!, step4, detail, spouse: result!.deductionDetail.spouseDeduction, finalTax: result!.finalTax };
}

const forest = land("임야", 30 * E, { c1: 15 * E, c2: 15 * E });
const cases: { name: string; over: Partial<FormState>; actual: number; spouse: number; finalTax: number }[] = [
  {
    name: "N-01 자녀가 전부 받음",
    over: { estateItems: [land("토지", 40 * E, { c1: 20 * E, c2: 20 * E })] },
    actual: 0, spouse: 5 * E, finalTax: 1_006_860_000,
  },
  {
    name: "N-03 2억만 나누지 않음",
    over: { estateItems: [land("부지", 38 * E, { c1: 19 * E, c2: 19 * E }), land("토지", 2 * E)] },
    actual: 85_714_285, spouse: 5 * E, finalTax: 1_006_860_000,
  },
  {
    name: "N-04 배우자가 받은 재산의 담보채무 8억",
    over: { estateItems: [land("건물부지", 20 * E, { s: 20 * E }, { mortgageAmount: 8 * E, deductSecuredClaimAsDebt: true }), forest] },
    actual: 12 * E, spouse: 12 * E, finalTax: 812_860_000,
  },
  {
    name: "N-05 채무 14억을 합계 칸에 입력",
    over: { estateItems: [land("건물부지", 20 * E, { s: 20 * E }), forest], debts: String(14 * E) },
    actual: 14 * E, spouse: 14 * E, finalTax: 502_460_000,
  },
  {
    name: "N-06 배우자가 받은 금양임야 2억",
    over: {
      estateItems: [
        land("금양임야", 2 * E, { s: 2 * E }),
        land("대지", 13 * E, { s: 13 * E }),
        land("임야", 35 * E, { c1: 17.5 * E, c2: 17.5 * E }),
      ],
      exemptionItems: [
        { ruleId: "inh_forest_burial", claimedAmount: 2 * E, claimedAreaM2: 5000, heirAllocations: [{ heirId: "s", amount: 2 * E }] },
      ],
    },
    actual: 13 * E, spouse: 13 * E, finalTax: 1_006_860_000,
  },
];

describe("배우자 실제 상속액 칸을 비움", () => {
  it.each(cases)("$name", async ({ over, actual, spouse, finalTax }) => {
    const r = await runForm(over);
    expect(r.sent.deductionInput.spouseActualAmount).toBeUndefined();
    expect(r.detail.actualAmountTable?.actualAmount).toBe(actual);
    expect(r.step4).toContain(`자동 제안 — 배우자 실제 상속액${actual.toLocaleString("ko-KR")}원`);
    expect(r.spouse).toBe(spouse);
    expect(r.finalTax).toBe(finalTax);
  });

  it("엔진에 보낼 때만 채우는 예금 미수이자도 제안 금액과 결과가 같다", async () => {
    const deposit = {
      id: "dep", category: "financial", name: "정기예금", savingsValuationMode: "auto",
      savingsPrincipal: 20 * E, savingsAnnualRate: 5, savingsStartDate: "2025-07-01",
    } as Item;
    const r = await runForm({ estateItems: [land("토지", 30 * E, { c1: 30 * E }), deposit] });
    expect(r.detail.actualAmountTable?.actualAmount).toBe(891_313_972); // 2,079,732,603 × 3/7
    expect(r.step4).toContain("자동 제안 — 배우자 실제 상속액891,313,972원");
  });
});

it("0을 직접 넣으면 0을 보내고 최소 5억원을 공제한다", async () => {
  const r = await runForm({
    estateItems: [land("토지", 40 * E, { s: 20 * E, c1: 10 * E, c2: 10 * E })],
    spouseActualAmount: "0",
  });
  expect(r.sent.deductionInput.spouseActualAmount).toBe(0);
  expect(r.detail.actualAmountTable).toBeUndefined();
  expect(r.spouse).toBe(5 * E);
});

it("자동값과 다른 금액을 직접 넣으면 4단계에 자동값의 가정 안내를 남기지 않는다", async () => {
  const estateItems = [land("부지", 20 * E, { s: 20 * E }), land("토지", 20 * E)];
  const typed = await runForm({ estateItems, spouseActualAmount: String(10 * E) });
  expect(typed.step4).toContain("자동 제안값과 다릅니다");
  expect(typed.step4).not.toContain("받은 사람을 고르지 않은 재산");
  cleanup();
  const blank = await runForm({ estateItems });
  expect(blank.step4).toContain("받은 사람을 고르지 않은 재산 2,000,000,000원은 법정상속분으로");
});
