/**
 * 사실상취득가격 범위 안내 (지방세법 §10의3① · 시행령 §18)
 * — 유상취득 「취득가액 (실거래가)」 칸이 입력 금액을 가감 없이 쓴다는 사실과 포함·제외 항목·지급자 범위를 입력 단계에서 알린다.
 */
import { it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { Step0 } from "@/components/calc/acquisition/Step0";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/calc/acquisition" }));

afterEach(cleanup);

const HELP = "도움말: 사실상취득가격 — 입력 금액의 범위 (시행령 §18)";

function renderStep0(form: FormState, isOnerous: boolean) {
  return render(
    <Step0
      form={form}
      set={() => {}}
      setForm={() => {}}
      setStep={() => {}}
      setResult={() => {}}
      setError={() => {}}
      isOnerous={isOnerous}
      isBurdened={false}
      isOriginal={false}
      isGiftLike={false}
      isInheritance={false}
    />,
  );
}

it("유상취득: 취득가액 칸의 접근성 이름은 그대로이고 옆에 사실상취득가격 도움말이 붙는다", () => {
  renderStep0({ ...INITIAL_FORM, acquisitionCause: "purchase" }, true);
  expect(screen.getByRole("textbox", { name: "취득가액 (실거래가)" })).toBeTruthy();
  expect(screen.getByRole("button", { name: HELP })).toBeTruthy();
});

it("도움말 본문: 포함·개인 제외(1·2·7호)·제외(부가가치세)·지급자 범위(§10의3①3호·영 §18③)", () => {
  renderStep0({ ...INITIAL_FORM, acquisitionCause: "purchase" }, true);
  fireEvent.click(screen.getByRole("button", { name: HELP }));
  const text = document.body.textContent ?? "";
  expect(text).toContain("법인이 아닌 자(개인)는 일부 제외");
  expect(text).toContain("건설자금 이자, 할부·연부 이자·연체료, 중개보수");
  expect(text).toContain("부가가치세");
  expect(text).toContain("준공 전에 건축주 지위를 양도한 자");
  expect(text).toContain("납세의무자의 특수관계인");
});

it("무상취득(취득가액 칸 없음)에는 도움말도 나오지 않는다", () => {
  renderStep0({ ...INITIAL_FORM, acquisitionCause: "gift" }, false);
  expect(screen.queryByRole("button", { name: HELP })).toBeNull();
});
