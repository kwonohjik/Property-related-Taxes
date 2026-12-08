/**
 * RO2612 X-acq-nontax — 취득자 「비영리법인」 선택 시 지특법 §50① 면제 미반영 안내
 * (종교·비영리 용도 비과세 분기를 엔진에서 지웠으므로, 계산기가 반영하지 않는다는 사실을 입력 단계에서 알린다)
 */
import { it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { Step0 } from "@/components/calc/acquisition/Step0";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/calc/acquisition-tax" }));

function renderStep0(form: FormState) {
  return render(
    <Step0
      form={form}
      set={() => {}}
      setForm={() => {}}
      setStep={() => {}}
      setResult={() => {}}
      setError={() => {}}
      isOnerous
      isBurdened={false}
      isOriginal={false}
      isGiftLike={false}
      isInheritance={false}
    />,
  ).container.textContent ?? "";
}

it("비영리법인 선택 시 지방세특례제한법 §50① 면제를 반영하지 않는다는 안내가 나온다", () => {
  const text = renderStep0({ ...INITIAL_FORM, acquiredBy: "nonprofit" });
  expect(text).toContain("지방세특례제한법 §50①");
  expect(text).toContain("이 계산기는 반영하지 않습니다");
});

it("개인 선택 시에는 안내가 나오지 않는다", () => {
  const text = renderStep0({ ...INITIAL_FORM, acquiredBy: "individual" });
  expect(text).not.toContain("지방세특례제한법 §50①");
});
