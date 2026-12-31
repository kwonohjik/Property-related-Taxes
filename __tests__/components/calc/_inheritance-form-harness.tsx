/**
 * 상속세 폼 실행 틀 — 폼을 이력 「수정」 경로로 채우고 4단계 글자를 읽은 뒤 「계산하기」 → 요청 본문 → API → 엔진까지 통과시킨다.
 *
 * `vi.mock`은 파일마다 끌어올려지므로 여기 두지 않는다. 쓰는 테스트가 next/dynamic·next/navigation·자동 저장·rate-limit·
 * 결과 화면을 mock한다(예: inheritance-spouse-actual-form.anchor.test.tsx).
 */
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";
import { expect, vi } from "vitest";

import { POST } from "@/app/api/calc/inheritance/route";
import { InheritanceTaxForm } from "@/components/calc/InheritanceTaxForm";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import type {
  InheritanceDeductionInput,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";

export async function runInheritanceForm(over: Partial<FormState>) {
  Element.prototype.scrollIntoView ??= () => {}; // jsdom에 없다 — 검증 오류 때 폼이 부른다
  let sent: { deductionInput: InheritanceDeductionInput } | undefined;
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
  sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify({ ...INITIAL_FORM, ...over }));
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
  await waitFor(
    () => {
      const blocked = container.querySelector('[data-testid="inheritance-step-error"]')?.textContent;
      expect(blocked ?? null, "계산 전 검증에 막힘").toBeNull();
      expect(result).toBeDefined();
    },
    { timeout: 8000 },
  );
  return { sent: sent!, step4, result: result!, finalTax: result!.finalTax };
}
