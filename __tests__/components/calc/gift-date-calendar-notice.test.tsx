/**
 * ⑤ 증여세 1단계 증여일 칸 — 달력에 없는 날짜 안내. 차단은 ⑧·⑫가 같은 문구로 한다(`unrealGiftDateMessage`).
 * 날짜 칸은 월에 「0」만 치면 「2021-00-07」을 내보낸다 — 그 실제 경로로 확인한다.
 */
import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { INITIAL_FORM, Step0 } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { PRE_2000_GIFT_TAX_MESSAGE, unrealGiftDateMessage } from "@/lib/calc/gift-required-inputs";

afterEach(cleanup);

function Harness({ giftDate }: { giftDate: string }) {
  const [form, setForm] = useState<FormState>({ ...INITIAL_FORM, giftDate });
  return <Step0 form={form} set={(p) => setForm((prev) => ({ ...prev, ...p }))} />;
}
const notice = () => screen.queryByTestId("gift-date-floor-notice")?.textContent ?? null;

it("월 칸에 「0」 → 안내, 「05」로 마저 치면 사라진다", () => {
  render(<Harness giftDate="2021-03-07" />);
  expect(notice()).toBeNull();
  fireEvent.change(screen.getByLabelText("월"), { target: { value: "0" } });
  expect(notice()).toBe(unrealGiftDateMessage("2021-00-07"));
  fireEvent.change(screen.getByLabelText("월"), { target: { value: "05" } });
  expect(notice()).toBeNull();
});

it("하한 전 날짜는 종전 문구 그대로", () => {
  render(<Harness giftDate="1999-12-31" />);
  expect(notice()).toBe(PRE_2000_GIFT_TAX_MESSAGE);
});
