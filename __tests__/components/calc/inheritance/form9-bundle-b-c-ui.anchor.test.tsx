/**
 * anchor: 별지 제9호 리뷰 묶음 B·C의 화면 쪽 — N-05 · N-30 · N-78 (2026-12-25)
 *
 * N-05 「기한 내 신고·납부 후 평가로 경정」(국세기본법 §47의4③6호)은 정기신고에서만 보이고 성립한다. 신고 상태를 바꾼 뒤 남은 값이 ㊵을 0으로 만들었다.
 * N-78 계산 응답이 오기 전에 입력을 바꾸면 새 입력의 식별정보와 옛 세액이 한 서식·이력에 섞였다.
 * N-30 「수유자 + 대습상속」은 대습상속인으로 바꾼다.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
import { HeirEditor } from "@/components/calc/HeirEditor";
import { HeirTableView } from "@/components/calc/HeirTableView";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { GiftRowDoneeSelect } from "@/components/calc/prior-gift/GiftRowDoneeSelect";
import { PriorGiftTableView } from "@/components/calc/prior-gift/PriorGiftTableView";
import { toSubstituteHeir } from "@/lib/calc/substitute-group-id";
import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { INITIAL_FORM as GIFT_INITIAL } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { Step4 } from "@/components/calc/inheritance/Step4Deductions";
import { buildFilingPenaltyInput } from "@/lib/calc/inheritance-gift-filing-penalty-input";
import { calcInheritanceGiftLatePayment } from "@/lib/tax-engine/inheritance-gift-penalty";
import type { Heir, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const heirs: Heir[] = [
  { id: "s", relation: "spouse", name: "배우자", birthDate: "1950-01-01", gender: "female" },
  { id: "c1", relation: "child", name: "자녀", birthDate: "1980-01-01", gender: "male" },
];
const LATE = {
  applyLatePaymentPenalty: true, unpaidTax: "300000000", paymentDeadline: "2025-07-31", actualPaymentDate: "2025-09-15",
  paidOnTimeThenRevalued: true,
};

Element.prototype.scrollIntoView = () => {}; // jsdom에 없다 — 오류 상자가 부른다

let release: (() => void) | undefined;
let sent: { filingPenalty?: { filingStatus: string; paidOnTimeThenRevalued?: boolean } } | undefined;

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  captured.current = null;
  release = undefined;
  sent = undefined;
});

/** @param hold 응답을 `release()`까지 붙잡아 둔다 */
async function openStep4(over: Partial<FormState>, hold = false) {
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    sent = JSON.parse(init.body);
    if (hold) await new Promise<void>((r) => { release = r; });
    const res = await POST(new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: init.body,
    }));
    const json = await res.json();
    return { ok: res.status === 200, status: res.status, json: async () => json };
  });
  sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify({
    ...INITIAL_FORM, deathDate: "2025-01-10", heirs,
    estateItems: [{ id: "e", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000 }], ...over,
  }));
  const { container } = render(<InheritanceTaxForm />);
  await act(async () => {});
  await act(async () => {
    fireEvent.click(container.querySelector('[data-testid="step-circle-4"]')!.closest("button")!);
  });
  const button = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === label)!;
  return { container, button };
}
const resultOf = () => (captured.current as { result: InheritanceTaxResult }).result;

describe("N-05 신고 상태를 바꾸면 납부지연 적용제외가 남지 않는다", () => {
  it("정기신고에서 켠 뒤 무신고로 바꿔 계산 — ㊵ 3억 × 46일 × 0.022% = 3,036,000", async () => {
    const { container, button } = await openStep4({ ...LATE, isFiledOnTime: true });
    if (!container.querySelector('input[name="filing-status"][value="none"]')) {
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /신고 상태·외국납부·단기재상속 세액공제/ })); });
    }
    await act(async () => { fireEvent.click(container.querySelector('input[name="filing-status"][value="none"]')!); });
    await act(async () => { fireEvent.click(button("계산하기")); });
    await waitFor(() => expect(captured.current).not.toBeNull(), { timeout: 8000 });
    expect(sent!.filingPenalty).toMatchObject({ filingStatus: "none" });
    expect(sent!.filingPenalty!.paidOnTimeThenRevalued).toBeUndefined();
    expect(resultOf().latePaymentPenaltyDetail).toMatchObject({ elapsedDays: 46, penalty: 3_036_000 });
  });

  it.each(["late", "none"] as const)("옛 이력에 값이 남아 있어도(%s) 변환이 싣지 않고 엔진도 읽지 않는다", (status) => {
    const { filingPenalty } = buildFilingPenaltyInput(status, { ...INITIAL_FORM, ...LATE }, "2025-07-31");
    expect(filingPenalty).not.toHaveProperty("paidOnTimeThenRevalued");
    const direct = calcInheritanceGiftLatePayment({
      filingStatus: status, unpaidTax: 300_000_000, paymentDeadline: "2025-07-31", actualPaymentDate: "2025-09-15", paidOnTimeThenRevalued: true,
    });
    expect(direct.penalty).toBe(3_036_000);
  });

  it("정기신고면 그대로 적용제외다", () => {
    const { filingPenalty } = buildFilingPenaltyInput("on_time", { ...INITIAL_FORM, ...LATE }, "2025-07-31");
    expect(filingPenalty).toMatchObject({ paidOnTimeThenRevalued: true });
    expect(calcInheritanceGiftLatePayment(filingPenalty!).penalty).toBe(0);
  });

  it.each(["late", "none"])("상속세 화면이 신고 상태를 %s로 바꾸면 함께 비운다", (value) => {
    const set = vi.fn();
    const none = { value: 0, reason: "", breakdown: [], isApplicable: false };
    const { container } = render(
      <Step4
        form={{ ...INITIAL_FORM, deathDate: "2025-01-10", ...LATE, isFiledOnTime: true }}
        set={set}
        autos={{ spouse: none, netFin: none, cohabit: { ...none, securedDebt: 0 }, farming: none, legatee: none }}
      />,
    );
    fireEvent.click(container.querySelector(`input[name="filing-status"][value="${value}"]`)!);
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ paidOnTimeThenRevalued: false }));
  });

  it("증여세 화면도 신고 상태를 바꾸면 함께 비운다", () => {
    const set = vi.fn();
    const { container } = render(<GiftCreditChecklist form={{ ...GIFT_INITIAL, giftDate: "2025-01-10", ...LATE }} set={set} />);
    const none = container.querySelector('input[type="radio"][value="none"]');
    fireEvent.click(none!);
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ filingStatus: "none", paidOnTimeThenRevalued: false }));
  });
});

describe("N-78 계산하는 동안 입력이 바뀌면 결과를 버린다", () => {
  it("응답 전에 바꾸면 결과 화면 대신 다시 계산하라는 안내", async () => {
    const { container, button } = await openStep4({}, true);
    await act(async () => { fireEvent.click(button("계산하기")); });
    await waitFor(() => expect(release).toBeDefined());
    await act(async () => { fireEvent.click(container.querySelector('[data-testid="step-circle-0"]')!.closest("button")!); });
    await act(async () => { fireEvent.change(container.querySelector('input[aria-label="일"]')!, { target: { value: "20" } }); });
    await act(async () => { release!(); });
    await waitFor(() => expect(container.textContent).toContain("계산하는 동안 입력이 바뀌어"));
    expect(captured.current).toBeNull();
    // 바뀐 입력으로 다시 계산하면 정상으로 나온다
    await act(async () => { fireEvent.click(container.querySelector('[data-testid="step-circle-4"]')!.closest("button")!); });
    release = undefined;
    await act(async () => { fireEvent.click(button("계산하기")); });
    await waitFor(() => expect(release).toBeDefined());
    await act(async () => { release!(); });
    await waitFor(() => expect(captured.current).not.toBeNull(), { timeout: 8000 });
    expect((captured.current as { deathDate: string }).deathDate).toBe("2025-01-20");
  });

  it("초기화했으면 안내 없이 버린다", async () => {
    const { container, button } = await openStep4({}, true);
    await act(async () => { fireEvent.click(button("계산하기")); });
    await waitFor(() => expect(release).toBeDefined());
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /초기화/ })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /삭제하고 처음부터/ })); });
    await act(async () => { release!(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    expect(captured.current).toBeNull();
    expect(container.textContent).not.toContain("계산하는 동안 입력이 바뀌어");
  });

  it("입력을 바꾸지 않고 단계만 옮기면 결과를 그대로 보여 준다", async () => {
    const { container, button } = await openStep4({}, true);
    await act(async () => { fireEvent.click(button("계산하기")); });
    await waitFor(() => expect(release).toBeDefined());
    await act(async () => { fireEvent.click(container.querySelector('[data-testid="step-circle-0"]')!.closest("button")!); });
    await act(async () => { release!(); });
    await waitFor(() => expect(captured.current).not.toBeNull(), { timeout: 8000 });
  });
});

describe("N-30 · N-01 상속인 편집 카드", () => {
  const editor = (heir: Heir, all: Heir[]) => {
    const onUpdate = vi.fn();
    render(<HeirEditor heir={heir} index={0} deathDate="2025-09-10" allHeirs={all} onUpdate={onUpdate} onRemove={() => {}} />);
    return onUpdate;
  };
  const grandchild: Heir = { id: "g", relation: "legatee", name: "손자", isGenerationSkipBeneficiary: true };
  const SUB = expect.objectContaining({ id: "g", name: "손자", relation: "other", substituteForRelation: "child", substituteRole: "descendant" });

  it("대습상속을 켜면 대습상속인으로 바뀐다", () => {
    const onUpdate = editor(grandchild, [heirs[1], grandchild]);
    fireEvent.click(screen.getByRole("switch", { name: /대습상속 \(민법 §1001\)/ }));
    expect(onUpdate).toHaveBeenCalledWith(SUB);
  });

  it("옛 이력의 켜진 상태에는 바꾸기 단추가 보인다", () => {
    const legacy = { ...grandchild, isSubstituteInheritance: true };
    const onUpdate = editor(legacy, [heirs[1], legacy]);
    fireEvent.click(screen.getByRole("button", { name: "대습상속인으로 바꾸기" }));
    expect(onUpdate).toHaveBeenCalledWith(SUB);
  });

  it("이미 자녀 대습 그룹이 있으면 바로 바꾸지 않고 누구를 갈음하는지 묻는다", () => {
    const first = { ...toSubstituteHeir({ id: "g0", relation: "legatee", name: "손녀" }), substituteAncestorName: "장남" };
    const onUpdate = editor(grandchild, [heirs[1], first, grandchild]);
    fireEvent.click(screen.getByRole("switch", { name: /대습상속 \(민법 §1001\)/ }));
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ relation: "legatee", isSubstituteInheritance: true }));
    cleanup();
    const pending = { ...grandchild, isSubstituteInheritance: true };
    const choose = editor(pending, [heirs[1], first, pending]);
    fireEvent.click(screen.getByRole("button", { name: "故 장남 갈음 (사망 자녀)" }));
    expect(choose).toHaveBeenLastCalledWith(expect.objectContaining({ substituteGroupId: first.substituteGroupId, substituteAncestorName: "장남" }));
    fireEvent.click(screen.getByRole("button", { name: "다른 사망 자녀 갈음" }));
    expect(choose.mock.lastCall![0].substituteGroupId).not.toBe(first.substituteGroupId);
  });

  it("수유자에서 바꾼 사람의 대습상속인을 끄면 세대생략 수유자로 되돌린다", () => {
    const converted = toSubstituteHeir(grandchild);
    const onUpdate = editor(converted, [heirs[1], converted]);
    fireEvent.click(screen.getByRole("switch", { name: /대습상속인 \(민법 §1001·§1003②\)/ }));
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ relation: "legatee", isGenerationSkipBeneficiary: true, substituteGroupId: undefined }));
  });

  it.each<[string, Heir]>([
    ["「상속인 여부」를 켠 4촌", { id: "o", relation: "other", isHeir: true }],
    ["형제자매", { id: "o", relation: "sibling" }],
    ["직계존속", { id: "o", relation: "lineal_ascendant" }],
  ])("%s — 선순위가 있으면 카드와 표에서 상속인이 아니라고 알린다", (_label, heir) => {
    editor(heir, [heirs[1], heir]);
    expect(screen.getByTestId("heir-lower-rank-0")).toBeTruthy();
    cleanup();
    editor(heir, [heir]);
    expect(screen.queryByTestId("heir-lower-rank-0")).toBeNull();
    cleanup();
    render(<HeirTableView heirs={[heirs[1], heir]} selectedHeirId={null} onSelect={() => {}} />);
    expect(screen.getAllByText("후순위 — 상속인 아님")).toHaveLength(1);
  });

  it("며느리·수유자처럼 처음부터 상속인이 아닌 카드에는 순위 안내가 없다", () => {
    editor({ id: "o", relation: "other", isHeir: false }, heirs);
    expect(screen.queryByTestId("heir-lower-rank-0")).toBeNull();
  });
});

describe("N-01 사전증여 수증자 선택 — [자녀, 형제]에서 형제", () => {
  const sibling: Heir = { id: "sis", relation: "sibling", name: "누나" };
  const list = [heirs[1], sibling];

  it("고르면 상속인이 아닌 자(5년)로 저장한다 · 혼자면 상속인", () => {
    const pick = (all: Heir[]) => {
      const onUpdate = vi.fn();
      render(<GiftRowEditor gift={{ giftDate: "2018-12-01", giftAmount: 300_000_000, giftTaxPaid: 0, isHeir: true }} index={0} showIsHeir showGiftPhaseA={false} heirs={all} currentDeathDate="2025-09-10" onUpdate={onUpdate} onRemove={() => {}} />);
      fireEvent.change(screen.getByTestId("gift-donee-select"), { target: { value: "sis" } });
      cleanup();
      return onUpdate.mock.lastCall![0];
    };
    expect(pick(list)).toMatchObject({ doneeId: "sis", isHeir: false, beneficiaryType: "legatee" });
    expect(pick([sibling])).toMatchObject({ isHeir: true, beneficiaryType: "heir" });
  });

  it("선택 목록·요약·표가 모두 비상속인이라고 한다", () => {
    const row = { giftDate: "2018-12-01", giftAmount: 300_000_000, giftTaxPaid: 0, isHeir: false, doneeId: "sis" };
    render(<GiftRowDoneeSelect gift={row} heirs={list} onSelect={() => {}} />);
    expect(screen.getByRole("option", { name: /누나.*비상속인/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /자녀.*비상속인/ })).toBeNull();
    expect(screen.getByTestId("gift-donee-summary").textContent).toContain("비상속인 · §13①2호 5년 합산");
    cleanup();
    const { container } = render(<PriorGiftTableView gifts={[row]} mode="inheritance" selectedIndex={null} heirs={list} onSelect={() => {}} />);
    expect(container.textContent).toContain("비상속인 · 5년 합산");
  });
});
