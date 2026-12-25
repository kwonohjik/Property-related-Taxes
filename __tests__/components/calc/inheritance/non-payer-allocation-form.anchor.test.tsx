/**
 * N-07 — 옛 이력(사위 「기타」 카드에 배분) 복원: 화면에서 막히고, 안내대로 고치면 계산된다.
 *  ① 「관계 변경」으로 수유자 → 배분이 남은 채 계산 ② 자산 카드에서 사위 몫을 지우고 상속인에게 배분 → 다음 단계
 *  ③ 5단계 금액(§24 2호)만 넣어 둔 후순위 배분 → 자녀 카드의 「상속포기」를 켜면 계산
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const MESSAGE = "자산 「예금」: 배분받은 「사위」(기타)은(는) 이 상속의 상속인·수유자가 아닙니다.";
const fetchSpy = vi.fn(async (_url: string, init: { body: string }) => {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: init.body,
    }),
  );
  const json = await res.json();
  return { ok: res.status === 200, status: res.status, json: async () => json };
});

const SON_IN_LAW = { id: "s", relation: "other", name: "사위", birthDate: "1975-03-03", gender: "male" };
async function restore(split: Record<string, number>, third: object = SON_IN_LAW, over: Partial<typeof INITIAL_FORM> = {}) {
  sessionStorage.setItem(
    "inheritanceTaxResumeInput",
    JSON.stringify({
      ...INITIAL_FORM,
      deathDate: "2025-03-04",
      heirs: [
        { id: "a", relation: "child", name: "아들", birthDate: "1975-03-03", gender: "male" },
        { id: "b", relation: "child", name: "딸", birthDate: "1978-03-03", gender: "female" },
        // isHeir 없는 옛 기록 — 복원 때 비상속인으로 정규화된다
        third,
      ],
      estateItems: [
        {
          id: "e1",
          category: "cash",
          name: "예금",
          marketValue: 2_400_000_000,
          heirAllocations: Object.entries(split).map(([heirId, amount]) => ({ heirId, amount })),
        },
      ],
      ...over,
    }),
  );
  render(<InheritanceTaxForm />);
  await act(async () => {});
}
const click = async (el: Element) => {
  await act(async () => {
    fireEvent.click(el);
  });
};
const goStep = (i: number) => click(screen.getByTestId(`step-circle-${i}`).closest("button")!);

beforeEach(() => {
  // jsdom에 없는 함수 — 오류 상자로 스크롤할 때 쓴다
  Element.prototype.scrollIntoView = vi.fn();
  captured.current = null;
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("[N-07] 옛 이력 복원 → 차단 → 고쳐서 계산", () => {
  it("① 마지막 단계로 건너뛰어도 막히고, 「관계 변경」으로 수유자로 바꾸면 계산된다", async () => {
    await restore({ a: 1_200_000_000, b: 600_000_000, s: 600_000_000 });
    await goStep(4);
    await click(screen.getByRole("button", { name: "계산하기" }));
    expect(screen.getByTestId("inheritance-step-error").textContent).toContain(MESSAGE);
    expect(fetchSpy).not.toHaveBeenCalled();

    await goStep(0);
    await click(screen.getByTestId("heir-table-row-s"));
    const dialog = screen.getByRole("dialog", { name: "상속인 편집" });
    await click(within(dialog).getByRole("button", { name: "관계 변경" }));
    await click(within(within(dialog).getByTestId("heir-relation-picker-2")).getByRole("button", { name: /수유자/ }));
    await click(within(dialog).getByRole("button", { name: "닫기" }));

    await goStep(4);
    await click(screen.getByRole("button", { name: "계산하기" }));
    await waitFor(() => expect(captured.current).not.toBeNull(), { timeout: 8000 });
    const { result } = captured.current as { result: InheritanceTaxResult };
    const perHeir = result.heirAllocationResult!.perHeir;
    // 손계산은 __tests__/api/inheritance.route.non-payer-allocation.anchor.test.ts 머리말
    expect([perHeir.a.finalTax, perHeir.b.finalTax, perHeir.s.finalTax]).toEqual([290_030_000, 144_712_254, 145_317_746]);
  });

  it("② 상속재산 단계에서 막히고, 자산 카드에서 사위 몫을 지워 딸에게 배분하면 넘어간다", async () => {
    await restore({ a: 1_200_000_000, s: 1_200_000_000 });
    await goStep(1);
    const next = () => click(screen.getAllByRole("button", { name: /다음/ }).at(-1)!);
    await next();
    expect(screen.getByTestId("inheritance-step-error").textContent).toContain(MESSAGE);

    await click(screen.getByTestId("estate-table-row-e1"));
    const dialog = screen.getByTestId("estate-edit-dialog");
    if (!within(dialog).queryByTestId("heir-allocation-stray-s")) {
      await click(within(dialog).getAllByRole("button", { name: /협의분할/ })[0]);
    }
    await click(within(within(dialog).getByTestId("heir-allocation-stray-s")).getByRole("button"));
    expect(within(dialog).getByTestId("heir-allocation-excluded-s")).toBeTruthy();
    await click(within(within(dialog).getByTestId("heir-allocation-rows")).getByRole("button", { name: /딸/ }));
    await click(within(screen.getByRole("dialog")).getByRole("button", { name: "닫기" }));

    await next();
    expect(screen.queryByTestId("inheritance-step-error")).toBeNull();
    expect(screen.getByText("비과세·과세가액 불산입 선택")).toBeTruthy();
  });

  it("③ 후순위 모에게 배분하고 §24 2호 금액만 넣은 기록 — 막히고, 자녀 둘의 「상속포기」를 켜면 모가 세액을 진다", async () => {
    await restore(
      { m: 2_400_000_000 },
      { id: "m", relation: "lineal_ascendant", name: "모", birthDate: "1945-03-03", gender: "female" },
      { heirWaiverAmount: "2400000000" },
    );
    await goStep(4);
    await click(screen.getByRole("button", { name: "계산하기" }));
    expect(screen.getByTestId("inheritance-step-error").textContent).toContain("1단계 「상속인 편집」에서 선순위 상속인의 「상속포기」를 켜세요.");
    expect(fetchSpy).not.toHaveBeenCalled();

    await goStep(0);
    for (const id of ["a", "b"]) {
      await click(screen.getByTestId(`heir-table-row-${id}`));
      const dialog = screen.getByRole("dialog", { name: "상속인 편집" });
      await click(within(dialog).getByRole("switch", { name: /^상속포기/ }));
      await click(within(dialog).getByRole("button", { name: "닫기" }));
    }
    await goStep(4);
    await click(screen.getByRole("button", { name: "계산하기" }));
    await waitFor(() => expect(captured.current).not.toBeNull(), { timeout: 8000 });
    const { result } = captured.current as { result: InheritanceTaxResult };
    const perHeir = result.heirAllocationResult!.perHeir;
    expect([perHeir.a.finalTax, perHeir.b.finalTax, perHeir.m.finalTax]).toEqual([0, 0, 774_060_000]);
  });
});
