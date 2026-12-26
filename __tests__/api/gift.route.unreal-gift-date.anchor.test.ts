/**
 * 증여세 「이번 증여일」이 달력에 없는 날짜 — ⑧(전 단계)·⑫·라우트가 같은 문구로 막는다 (세액공제 리뷰 별건, 2026-12-27).
 *
 * 종전: ⑧은 통과. 「2021-00-07」은 ⑫ superRefine 안에서 예외(Invalid date string)가 나 라우트가 응답 없이 실패했고,
 * 「2021-02-30」은 200으로 그대로 계산됐다(현금 10억·부 → 218,250,000).
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/gift/route";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState, GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const cash: EstateItem = { id: "c", category: "cash", name: "현금", marketValue: 1_000_000_000 };
const form = (giftDate: string, over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  giftDate,
  donor: "father",
  giftItems: [cash],
  ...over,
});
const { simultaneousGiftForms: _omit, ...subBase } = INITIAL_FORM;
const uncleSub: GiftSubFormState = { ...subBase, giftDate: "", donor: "other_relative", giftItems: [{ ...cash, id: "c2" }] };

async function post(f: FormState) {
  const [first, ...rest] = buildSimultaneousGiftInputs(f);
  const res = await POST(
    new NextRequest("http://localhost/api/calc/gift", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rest.length ? { ...first, simultaneousGiftForms: rest } : first),
    }),
  );
  return { status: res.status, json: await res.json() };
}
const issues = (json: { issues?: { path: string[]; message: string }[] }) =>
  (json.issues ?? []).map((i) => ({ path: i.path.join("."), message: i.message }));
const message = (d: string) => `이번 증여일(${d})이 달력에 없는 날짜입니다 — 월·일을 확인하세요.`;

describe.each(["2021-00-07", "2021-05-00", "2021-02-30", "2021-02-29"])("달력에 없는 증여일 %s", (d) => {
  it("⑧ 모든 단계에서 막는다(단계 표시줄로 건너뛰어도)", () => {
    for (const step of [0, 1, 2, 3]) expect(validateStep(step, form(d))).toBe(message(d));
  });

  it("⑫ 400 — 증여일 문구 하나만", async () => {
    const r = await post(form(d));
    expect(r.status).toBe(400);
    expect(issues(r.json)).toEqual([{ path: "giftDate", message: message(d) }]);
  });

  it("⑫ 동시증여 추가 건도 예외 없이 400", async () => {
    const r = await post(form(d, { simultaneousGiftForms: [uncleSub] }));
    expect(r.status).toBe(400);
    expect(issues(r.json)).toEqual([
      { path: "giftDate", message: message(d) },
      { path: "simultaneousGiftForms.0.giftDate", message: message(d) },
    ]);
  });
});

it("형식이 아닌 증여일도 예외가 아니라 400(형식 문구)", async () => {
  const r = await post(form("abc"));
  expect(r.status).toBe(400);
  expect(issues(r.json)).toEqual([{ path: "giftDate", message: "YYYY-MM-DD 형식" }]);
});

it("실제 있는 날짜(윤일 포함)는 종전대로 계산한다", async () => {
  for (const d of ["2020-02-29", "2021-02-28"]) {
    for (const step of [0, 1, 2, 3]) expect(validateStep(step, form(d))).toBeNull();
    const r = await post(form(d));
    expect(r.status).toBe(200);
    expect(r.json.result.finalTax).toBe(218_250_000);
  }
});
