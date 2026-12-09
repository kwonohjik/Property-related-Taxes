/**
 * 상증법 §37 집행기준 37-0-1·37-27-1 대조 후속 — 화면 폼 → ④ → ⑫ Zod → ⑭ route → 엔진 5단 파이프라인.
 *
 * - ④ `buildDeemedGiftInput`은 §37에서 증여일을 **항상** 싣는다(종전에는 §43② 선행 이익이 있을 때만 —
 *   그러면 엔진이 적정 이자율 시기를 판정할 수 없다).
 * - ⑧ `validateDeemedInput`과 엔진(`assertEra`)의 시기 경계가 같다.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/gift-deemed/route";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";

async function post(body: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/gift-deemed", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}

const form = (patch: Partial<DeemedFormState>): DeemedFormState => ({
  ...INITIAL_DEEMED,
  type: "free_realestate",
  giftDate: "2026-01-01",
  ...patch,
});
/** 화면 폼 → ④ → JSON(fetch body와 같은 직렬화) → route */
const viaRoute = (f: DeemedFormState) => post(JSON.parse(JSON.stringify(buildDeemedGiftInput(f))));

describe("④ 증여일 상시 전달 → §37② 적정 이자율 시기", () => {
  it("선행 이익 없이도 giftDate가 실린다", () => {
    const body = buildDeemedGiftInput(form({ freeSubType: "collateral", freeLoanAmount: "1,000,000,000" })) as { giftDate?: Date };
    expect(body.giftDate?.toISOString().slice(0, 10)).toBe("2026-01-01");
  });
  it("2016-02-01 개시 → route 200 · 85,000,000 (8.5%)", async () => {
    const r = await viaRoute(form({ freeSubType: "collateral", freeLoanAmount: "1,000,000,000", giftDate: "2016-02-01" }));
    expect(r.status).toBe(200);
    expect(r.json.result.deemedGiftValue).toBe(85_000_000);
  });
  it("2026-01-01 개시 → 46,000,000 (4.6%)", async () => {
    const r = await viaRoute(form({ freeSubType: "collateral", freeLoanAmount: "1,000,000,000" }));
    expect(r.json.result.deemedGiftValue).toBe(46_000_000);
  });
  it("2015-12-31 개시 무상담보 → ⑧ 차단 · route 422", async () => {
    const f = form({ freeSubType: "collateral", freeLoanAmount: "1,000,000,000", giftDate: "2015-12-31" });
    expect(validateDeemedInput(f)).toContain("2016.1.1.");
    expect((await viaRoute(f)).status).toBe(422);
  });
});

describe("함께 거주하는 주택 · 2016 전 비특수관계", () => {
  it("함께 거주 → route 200 · applied=false", async () => {
    const r = await viaRoute(form({ freePropertyValue: "5,000,000,000", freeCohabit: true }));
    expect(r.status).toBe(200);
    expect(r.json.result.applied).toBe(false);
    expect(r.json.result.exclusionReason).toContain("함께 거주");
  });
  it("2015-12-31 · 특수관계 없음 → 과세 제외", async () => {
    const r = await viaRoute(form({ freePropertyValue: "5,000,000,000", freeRelated: false, giftDate: "2015-12-31" }));
    expect(r.json.result.applied).toBe(false);
    expect(r.json.result.exclusionReason).toContain("특수관계인");
  });
});

describe("영 §27② 여러 명이 함께 사용", () => {
  const joint = (p: Partial<DeemedFormState>) =>
    form({ freePropertyValue: "5,000,000,000", giftDate: "2020-03-15", freeJointOn: true, ...p });
  it("사용면적 불분명 · 2명 중 1명 → route 200 · 189,539,337", async () => {
    const f = joint({ freeJointBasis: "equal", freeJointUserCount: "2", freeJointOwnCount: "1" });
    expect(validateDeemedInput(f)).toBeNull();
    expect((await viaRoute(f)).json.result.deemedGiftValue).toBe(189_539_337);
  });
  it("사용면적 분명 · 84.95㎡ / 169.9㎡ → 같은 값", async () => {
    const f = joint({ freeJointBasis: "area", freeJointOwnArea: "84.95", freeJointTotalArea: "169.9" });
    expect((await viaRoute(f)).json.result.deemedGiftValue).toBe(189_539_337);
  });
  it("무상담보에서는 공동사용 값을 싣지 않는다", () => {
    const body = buildDeemedGiftInput(joint({ freeSubType: "collateral", freeLoanAmount: "1,000,000,000" })) as { jointUse?: unknown };
    expect(body.jointUse).toBeUndefined();
  });
  it("⑧ — 몫이 전체보다 큼 · 사람 수 1명 · 2019.2.12. 전 개시 → 차단", () => {
    expect(validateDeemedInput(joint({ freeJointBasis: "area", freeJointOwnArea: "200", freeJointTotalArea: "169.9" }))).toContain("전체 면적보다");
    expect(validateDeemedInput(joint({ freeJointUserCount: "1", freeJointOwnCount: "1" }))).toContain("2명 이상");
    expect(validateDeemedInput(joint({ freeJointUserCount: "2", freeJointOwnCount: "1", giftDate: "2019-02-11" }))).toContain("2019.2.12.");
  });
  it("⑫ — 몫이 전체보다 크면 route 400", async () => {
    const r = await post({
      type: "free_realestate",
      subType: "free_use",
      propertyValue: 5_000_000_000,
      isRelatedParty: true,
      giftDate: "2020-03-15",
      jointUse: { basis: "equal", ownCount: 3, userCount: 2 },
    });
    expect(r.status).toBe(400);
  });
});
