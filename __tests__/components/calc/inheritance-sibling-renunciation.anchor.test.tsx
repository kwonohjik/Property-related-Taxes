/**
 * 형제자매 카드의 「상속포기」 — 포기한 형제자매도 상속인(상증법 §2 4호)이고 법정상속분에서는 빠진다(민법 §1043).
 * 전원 포기로 4촌이 상속하면 §24 2호가 배우자·자녀 포기와 같은 경로를 탄다(사용자 결정 2026-12-28).
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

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
vi.mock("@/components/calc/results/InheritanceTaxResultView", () => ({ InheritanceTaxResultView: () => null }));

import { HeirEditor, changeHeirRelation } from "@/components/calc/HeirEditor";
import { GiftRowManualDoneeBlock } from "@/components/calc/prior-gift/GiftRowManualDoneeBlock";
import type { FormState } from "@/components/calc/inheritance/shared";
import { heirStatusOf } from "@/lib/calc/heir-status";
import { deriveIsHeirFromHeir, isLowerRankHeir } from "@/lib/calc/prior-gift-donee-derive";
import {
  computeLegalShares,
  isRenouncedHeir,
  isSpouseSoleHeir,
  nextRankHeirIds,
  statutoryHeirIds,
} from "@/lib/tax-engine/inheritance-legal-share";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { runInheritanceForm } from "./_inheritance-form-harness";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

const card = (id: string, relation: Heir["relation"], over: Partial<Heir> = {}): Heir => ({
  id, relation, name: id, birthDate: "1980-01-01", gender: "male", ...over,
});
const spouse = card("배우자", "spouse");
const child = card("자녀", "child");
const brother = card("형", "sibling", { birthDate: "1950-01-01" });
const sister = card("누나", "sibling");
const cousin = card("사촌", "other", { isHeir: true });
const off = (h: Heir): Heir => ({ ...h, isHeir: false });
const shareIds = (heirs: Heir[]) => computeLegalShares(heirs).shares.map((s) => s.heirId);

describe("순위 판정", () => {
  it("일부가 포기하면 남은 형제자매가 나눠 갖고, 포기한 사람도 상속인이다", () => {
    const heirs = [off(brother), sister];
    expect(isRenouncedHeir(off(brother))).toBe(true);
    expect(shareIds(heirs)).toEqual(["누나"]);
    expect([...statutoryHeirIds(heirs)]).toEqual(["형", "누나"]);
    expect(deriveIsHeirFromHeir(off(brother), heirs)).toBe(true);
    expect(nextRankHeirIds(heirs).size).toBe(0);
    expect(heirStatusOf(off(brother), heirs)?.badge).toBe("상속포기");
  });

  it("전원이 포기하면 4촌이 다음 순위다", () => {
    const heirs = [off(brother), off(sister), cousin];
    expect(shareIds(heirs)).toEqual(["사촌"]);
    expect([...statutoryHeirIds(heirs)]).toEqual(["형", "누나", "사촌"]);
    expect([...nextRankHeirIds(heirs)]).toEqual(["사촌"]);
  });

  it.each([
    ["배우자", spouse],
    ["자녀", child],
  ])("%s가 상속하면 포기 표시가 남은 형제자매는 상속인이 아니다 (민법 §1000·§1003)", (_, senior) => {
    const heirs = [senior, off(brother)];
    expect([...statutoryHeirIds(heirs)]).toEqual([senior.id]);
    expect(isLowerRankHeir(off(brother), heirs)).toBe(true);
  });

  it("배우자가 포기하면 형제자매가 다음 순위다 · 배우자 단독 판정은 그대로", () => {
    expect([...nextRankHeirIds([off(spouse), brother])]).toEqual(["형"]);
    expect(isSpouseSoleHeir([spouse, off(brother)])).toBe(true);
  });

  it("관계를 바꾸면 포기 표시는 지워진다", () => {
    expect(changeHeirRelation(off(brother), "child").isHeir).toBeUndefined();
    expect(changeHeirRelation(card("기타", "other", { isHeir: false }), "sibling").isHeir).toBeUndefined();
  });
});

describe("1단계 카드", () => {
  const editor = (heir: Heir, allHeirs: Heir[]) => {
    cleanup();
    const onUpdate = vi.fn();
    render(<HeirEditor heir={heir} index={0} allHeirs={allHeirs} deathDate="2025-06-01" onUpdate={onUpdate} onRemove={() => {}} />);
    return onUpdate;
  };
  const toggle = () => screen.queryByRole("switch", { name: /^상속포기/ });

  it("상속인인 형제자매에게 「상속포기」 칸이 있고 isHeir로 저장한다", () => {
    const onUpdate = editor(brother, [brother]);
    fireEvent.click(toggle()!);
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ isHeir: false }));
  });

  it("앞 순위가 있는 형제자매에게는 칸이 없다 — 켜 둔 값은 끌 수 있게 보인다", () => {
    editor(brother, [child, brother]);
    expect(toggle()).toBeNull();
    editor(off(brother), [child, off(brother)]);
    expect(toggle()).toBeTruthy();
  });

  it("4촌 카드의 칸은 renounced로 저장한다", () => {
    const onUpdate = editor(cousin, [cousin]);
    fireEvent.click(toggle()!);
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ renounced: true, isHeir: true }));
  });
});

describe("사전증여 수증자 미선택 행의 안내", () => {
  it("상속을 포기한 사람은 「상속포기」를 켜고 카드를 고르라고 한다", () => {
    const gift = { giftDate: "2020-01-01", giftAmount: 100_000_000, giftTaxPaid: 0, isHeir: true };
    render(
      <GiftRowManualDoneeBlock
        gift={gift} index={0} list={[gift]} heirs={[brother]} deathDate="2025-06-01"
        onNameChange={() => {}} onIsHeirChange={() => {}} onRelationChange={() => {}}
      />,
    );
    const text = screen.getByTestId("gift-manual-heir-without-donee-block").textContent;
    expect(text).toContain("상속을 포기한 사람(손자녀·4촌·대습상속인 포함)은 1단계 카드에서 「상속포기」를 켜고 위 「수증자」에서 고르세요");
  });
});

describe("폼 → API", () => {
  const land = { id: "토지", category: "real_estate_land" as const, name: "토지", marketValue: 2_000_000_000 };
  const run = async (heirs: Heir[], over: Partial<FormState> = {}) => {
    cleanup();
    sessionStorage.clear();
    return runInheritanceForm({ deathDate: "2026-06-01", heirs, estateItems: [land], ...over });
  };

  it("형제자매 전원 포기 → 4촌이 받은 재산이 §24 2호로 자동 반영된다", async () => {
    const renounced = await run([off(brother), cousin]);
    const limit = renounced.result.deductionDetail.deductionLimitDetail!;
    expect(limit.heirWaiverAmount).toBeGreaterThan(0);
    expect(renounced.step4).toContain(`자동 반영 ${limit.heirWaiverAmount.toLocaleString("ko-KR")}원`);
    // 종전 안내대로 카드를 지우면 2호가 빠진다
    const removed = await run([cousin]);
    expect(removed.result.deductionDetail.deductionLimitDetail!.heirWaiverAmount).toBe(0);
    expect(renounced.finalTax).toBeGreaterThan(removed.finalTax);
  });

  it("포기한 형제자매도 인적공제(§20①3호)를 받고 사전증여는 10년 합산한다", async () => {
    const gift = {
      giftDate: "2019-01-01", giftAmount: 100_000_000, giftTaxPaid: 0, doneeId: "형",
      isHeir: true, beneficiaryType: "heir" as const, doneeRelation: "other_relative" as const,
    };
    const r = await run([off(brother), sister], { priorGifts: [gift] });
    expect(r.result.deductionDetail.personalDeductionDetail?.elderDeduction).toBe(50_000_000);
    expect(r.sent.deductionInput.heirs.find((h) => h.id === "형")?.isHeir).toBe(false);
    const without = await run([off(brother), sister]);
    expect(r.result.taxableEstateValue - without.result.taxableEstateValue).toBe(100_000_000);
  });
});
