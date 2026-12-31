/**
 * S6 — 동시증여에 동일인(§47②) 건을 나눠 보내면 ⑫가 ⑧과 같은 술어로 400 거절한다.
 *
 * 종전: ⑧만 막고 API 직접 호출은 통과. 엔진의 방어 병합은 스칼라를 첫 건 값만 써서 감정평가수수료
 * (부 건물 2억·수수료 300만 + 모 건물 1억·수수료 200만)가 3,000,000만 공제됐다. 엔진 병합 동작은 그대로다.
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
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

const DATE = "2025-06-30";
const building = (id: string, marketValue: number): EstateItem => ({
  id,
  category: "real_estate_building",
  name: "건물",
  appraisedValue: marketValue,
});
const { simultaneousGiftForms: _omit, ...subBase } = INITIAL_FORM;
const sub = (donor: GiftDonorRelation, different?: boolean): GiftSubFormState => ({
  ...subBase,
  giftDate: DATE,
  donor,
  giftItems: [building("b2", 100_000_000)],
  appraisalRealEstateFee: "2000000",
  isDifferentDonorFromEarlier: different,
});
const form = (donor: GiftDonorRelation, subs: GiftSubFormState[]): FormState => ({
  ...INITIAL_FORM,
  giftDate: DATE,
  donor,
  giftItems: [building("b1", 200_000_000)],
  appraisalRealEstateFee: "3000000",
  simultaneousGiftForms: subs,
});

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
const paths = (json: { issues?: { path: string[] }[] }) => (json.issues ?? []).map((i) => i.path.join("."));

describe("S6 — ⑫ 동시증여 동일인 건 거절", () => {
  it.each([
    ["부 + 모", "father", "mother", undefined],
    ["부 + 모(「다른 사람」 답)", "father", "mother", true],
    ["배우자 + 배우자(「다른 사람」 답)", "spouse", "spouse", true],
    ["형제 + 형제(답 없음)", "sibling", "sibling", undefined],
    ["조부모 + 조부모(「같은 사람」)", "grandparent", "grandparent", false],
  ] as const)("%s → 400 · ⑧도 차단", async (_n, main, other, different) => {
    const f = form(main, [sub(other, different)]);
    expect(validateStep(3, f)).not.toBeNull();
    const r = await post(f);
    expect(r.status).toBe(400);
    expect(paths(r.json)).toEqual(["simultaneousGiftForms.0.donor"]);
    expect(r.json.issues[0].message).toContain("한 건으로 합산해 입력하세요");
  });

  it("추가 건끼리 같은 그룹이면 뒤의 건을 거절한다", async () => {
    const f = form("father", [sub("sibling"), sub("sibling")]);
    const r = await post(f);
    expect(r.status).toBe(400);
    expect(paths(r.json)).toEqual(["simultaneousGiftForms.1.donor"]);
  });

  it.each([
    ["다른 그룹(부 + 형제)", "father", "sibling", undefined],
    ["형제 + 형제(「다른 사람」)", "sibling", "sibling", true],
  ] as const)("%s → 200 · 건마다 감정평가수수료를 공제", async (_n, main, other, different) => {
    const f = form(main, [sub(other, different)]);
    expect(validateStep(3, f)).toBeNull();
    const r = await post(f);
    expect(r.status).toBe(200);
    expect(r.json.result.appraisalFeeDeduction).toBe(3_000_000);
    expect(r.json.simultaneousResults).toHaveLength(1);
    expect(r.json.simultaneousResults[0].appraisalFeeDeduction).toBe(2_000_000);
  });
});
