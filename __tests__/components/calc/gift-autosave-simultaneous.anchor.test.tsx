/**
 * 증여세 마법사 자동 저장 — 동시증여 추가 건이 resultData에 함께 저장되는가 (사용자 결정 A, 2026-12-19)
 *
 * GiftTaxForm을 실제로 렌더해 이력 「편집」 경로(sessionStorage giftTaxResumeInput)로 폼을 채우고 4단계를 넘겨 계산한다.
 * 단언: saveOrUpdateByBusinessKey 인자의 resultData = 건 0 결과 최상위 + simultaneousResults(1건)·Labels,
 *       렌더가 거듭돼도 저장은 1회(useMemo 참조 안정 — 훅은 resultData를 참조로 비교한다).
 *       결과 화면 「저장하기」(수동 저장)도 같은 resultData 객체를 넘긴다.
 * 사례: __tests__/calc/gift-simultaneous-history-resume.anchor.test.ts와 같다(부 2억 + 조부 3억, 2025-06-01).
 */
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const saveSpy = vi.fn();
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: {
    save: vi.fn(),
    saveOrUpdateByBusinessKey: (...args: unknown[]) => saveSpy(...args),
    update: vi.fn(),
    count: vi.fn(async () => 1),
  },
}));
vi.mock("@/lib/storage/client-repository", () => ({ clientRepository: { touch: vi.fn() } }));
vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { GiftTaxForm } from "@/components/calc/GiftTaxForm";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const cash = (id: string, v: number): EstateItem => ({ id, category: "cash", name: id, marketValue: v }) as EstateItem;
const { simultaneousGiftForms: _omit, donor: _donor, ...subBase } = INITIAL_FORM;
const sub: GiftSubFormState = { ...subBase, donor: "grandparent", isGenerationSkip: true, giftDate: "2025-06-01", giftItems: [cash("g", 3 * EOK)] };
const form: FormState = { ...INITIAL_FORM, giftDate: "2025-06-01", donor: "father", giftItems: [cash("f", 2 * EOK)], simultaneousGiftForms: [sub] };

/** /api/calc/gift 다건 응답 — route와 같은 엔진(calcSimultaneousGifts)·같은 모양({ result, simultaneousResults }) */
function mockFetch() {
  return vi.fn(async (_url: string, init?: RequestInit) => {
    const { simultaneousGiftForms, ...base } = JSON.parse(String(init?.body)) as GiftTaxInput & { simultaneousGiftForms?: GiftTaxInput[] };
    const [result, ...simultaneousResults] = calcSimultaneousGifts([base, ...(simultaneousGiftForms ?? [])]);
    const payload = JSON.parse(JSON.stringify({ success: true, result, simultaneousResults }));
    return { ok: true, json: async () => payload } as Response;
  });
}

beforeEach(() => {
  saveSpy.mockReset();
  saveSpy.mockResolvedValue({ id: "rec-1", created: true });
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("GiftTaxForm 자동 저장 — 동시증여 추가 건", () => {
  it("resultData에 simultaneousResults 1건·Labels가 함께 저장되고 저장은 1회", async () => {
    vi.stubGlobal("fetch", mockFetch());
    sessionStorage.setItem("giftTaxResumeInput", JSON.stringify(form));
    render(<GiftTaxForm />);

    for (let i = 0; i < 3; i++) {
      fireEvent.click(await screen.findByRole("button", { name: "다음" }));
    }
    fireEvent.click(await screen.findByRole("button", { name: "계산하기" }));

    await waitFor(() => expect(saveSpy).toHaveBeenCalled());
    // 결과 화면 후속 렌더(저장 상태·토스트·이력 건수)가 끝나도 다시 저장하지 않는다
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(saveSpy).toHaveBeenCalledTimes(1);

    const { resultData } = saveSpy.mock.calls[0][0] as { resultData: Record<string, unknown> };
    expect(resultData.finalTax).toBe(25_220_000);
    const sims = resultData.simultaneousResults as { finalTax: number }[];
    expect(sims.map((r) => r.finalTax)).toEqual([55_484_000]);
    expect(resultData.simultaneousResultLabels).toEqual(["조부모로부터 — 300,000,000원 증여"]);

    // 결과 화면 「저장하기」(수동 저장 handleManualSave → runGiftManualSave)도 같은 resultData를 넘긴다.
    // 증여 이력은 내용 해시로 같은 건을 찾으므로(비즈니스 키 없음) 모양이 다르면 추가 건 없는 두 번째 기록이 생긴다.
    fireEvent.click(screen.getAllByRole("button", { name: "현재 입력 저장" })[0]);
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(2));
    const manual = saveSpy.mock.calls[1][0] as { resultData: Record<string, unknown> };
    expect((manual.resultData.simultaneousResults as unknown[]).length).toBe(1);
    expect(manual.resultData).toBe(resultData);
  });
});
