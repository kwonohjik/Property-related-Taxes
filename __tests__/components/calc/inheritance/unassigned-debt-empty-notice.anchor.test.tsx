/**
 * 채무 편집 창 — 법정상속인이 없을 때 부담할 사람을 비운 항목의 안내 (2027-01-01 사용자 결정 #7)
 *
 * 종전에는 법정상속인이 없어도 「법정상속분으로 자동 배분됩니다」라고 안내했다. 구성별로 실제 계산과 같은 문구를 적는다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { Step2 } from "@/components/calc/inheritance/steps";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";
import type { EstateItem, Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const E = 100_000_000;
const G = { id: "g", relation: "legatee", name: "손녀", isHeir: false, isGenerationSkipBeneficiary: true } as Heir;
const L = { id: "l", relation: "legatee", name: "지인", isHeir: false } as Heir;
const L2 = { id: "l2", relation: "legatee", name: "친구", isHeir: false } as Heir;
const KID = { id: "k", relation: "child", name: "자녀" } as Heir;
const CO = { id: "co", relation: "corporate", name: "주식회사 갑", isHeir: false, isForProfit: true } as Heir;

function notice(heirs: Heir[], over: Partial<FormState> = {}): string {
  const estateItems = [
    { id: "x", category: "cash", name: "예금", marketValue: heirs.length * E, heirAllocations: heirs.map((h) => ({ heirId: h.id, amount: E })) },
  ] as EstateItem[];
  const form: FormState = {
    ...INITIAL_FORM,
    deathDate: "2026-05-01",
    heirs,
    estateItems,
    debtItems: [{ id: "d", category: "personal", name: "은행 대출", amount: E }],
    ...over,
  };
  render(<Step2 form={form} set={() => {}} />);
  fireEvent.click(screen.getByText("은행 대출"));
  const text = screen.getByTestId("heir-allocation-empty-notice").textContent!;
  cleanup();
  return text;
}

describe("부담할 사람을 비웠을 때의 안내", () => {
  const REQUIRED = "법정상속인이 없어 자동으로 나누지 않습니다. 부담할 사람을 고르세요.";
  const RATIO = "법정상속인이 없어, 부담할 사람을 고르지 않으면 받은 재산 비율로 나눕니다.";

  it("막는 구성 — 세대생략 수유자 · 사전증여(수증자 카드를 고르지 않아도)", () => {
    expect(notice([G, L])).toBe(REQUIRED);
    const priorGifts = [{ giftDate: "2023-05-01", isHeir: false, doneeId: "l", giftAmount: E, giftTaxPaid: 0 }] as PriorGift[];
    expect(notice([L, L2], { priorGifts })).toBe(REQUIRED);
    expect(notice([L, L2], { priorGifts: [{ ...priorGifts[0], doneeId: undefined }] })).toBe(REQUIRED);
  });

  it("그 밖의 수유자만 구성 — 받은 재산 비율", () => {
    expect(notice([L, L2])).toBe(RATIO);
  });

  it("재산을 받은 사람이 한 명 — 그 사람이 전부 맡는다", () => {
    const SOLE = "법정상속인이 없고 재산을 받은 사람이 한 명뿐이라, 부담할 사람을 고르지 않으면 그 사람이 전부 맡은 것으로 계산합니다.";
    expect([notice([G]), notice([L])]).toEqual([SOLE, SOLE]);
  });

  it("영리법인 유증 — 나누지 않는다", () => {
    expect(notice([L, CO])).toContain("개인 수유자가 맡았으면 그 사람을 고르세요");
  });

  it("법정상속인이 있으면 종전 문구", () => {
    expect(notice([KID, G])).toBe("미입력 시 법정상속분(배우자 1.5 : 직계비속·직계존속 1)으로 자동 배분됩니다.");
  });
});
