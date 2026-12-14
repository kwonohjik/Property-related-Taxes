/**
 * @vitest-environment jsdom
 *
 * 상속세 사전증여 카드 — 과세표준을 직접 입력한 행(이력 행 포함)도 §53의2 적용액 칸을 보인다(2026-12-14 사전증여 리뷰 4번 별건 ②).
 * 수정 전: 칸 대신 「이미 반영된 것으로 간주」 안내만 있어, 그 회차가 쓴 혼인·출산 공제를 넣을 곳이 없었다(같은 수증자
 * 뒤 회차가 1억 한도를 다시 받음). 입력값은 과세표준을 바꾸지 않고 다른 회차의 합산 1억 한도에서만 빠진다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { GiftRowMarriageBirthBlock } from "@/components/calc/prior-gift/GiftRowMarriageBirthBlock";
import { GiftTaxBaseModeBlock } from "@/components/calc/prior-gift/GiftTaxBaseModeBlock";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const gift: PriorGift = {
  giftDate: "2024-06-01",
  isHeir: true,
  beneficiaryType: "heir",
  doneeId: "c1",
  doneeRelation: "lineal_descendant",
  giftAmount: 150_000_000,
  giftTaxBase: 0,
  priorGiftTaxBaseInputMode: "manual",
  giftTaxPaid: 0,
};

const input = (label: string) =>
  screen.getByText(label, { selector: "label" }).parentElement!.querySelector("input") as HTMLInputElement;

describe("과세표준 직접 입력 행의 §53의2 칸", () => {
  it("칸을 보이고 입력값을 그대로 쓴다", () => {
    const set = vi.fn();
    render(<GiftRowMarriageBirthBlock gift={gift} set={set} />);
    fireEvent.change(input("§53의2 적용액 — 이 회차 과세표준에 반영된 금액"), { target: { value: "100000000" } });
    expect(set).toHaveBeenLastCalledWith({ marriageBirthDeduction: 100_000_000 });
    expect(screen.queryByText(/이미 반영된 것으로 간주/)).toBeNull();
  });

  it("이력에서 옮긴 값을 보인다", () => {
    render(<GiftRowMarriageBirthBlock gift={{ ...gift, marriageBirthDeduction: 60_000_000, sourceCalculationId: "h1" }} set={() => {}} />);
    expect(input("§53의2 적용액 — 이 회차 과세표준에 반영된 금액").value).toBe("60,000,000");
  });

  it("자동 도출 행은 종전 라벨", () => {
    render(<GiftRowMarriageBirthBlock gift={{ ...gift, giftTaxBase: undefined, priorGiftTaxBaseInputMode: "auto" }} set={() => {}} />);
    expect(input("§53의2 적용액 (혼인·출산 합산 최대 1억)")).toBeTruthy();
  });

  it("과세표준 칸 안내가 §53의2 칸을 가리킨다(옛 「자동 숨김(이미 반영)」 문구 없음)", () => {
    render(<GiftTaxBaseModeBlock gift={gift} set={() => {}} groupName="m-0" />);
    expect(screen.getByText(/아래 칸에 그 금액을 넣으세요/)).toBeTruthy();
    expect(screen.queryByText(/자동 숨김/)).toBeNull();
  });
});
