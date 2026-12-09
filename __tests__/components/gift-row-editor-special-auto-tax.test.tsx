/**
 * @vitest-environment jsdom
 *
 * 상속세 사전증여 카드 — 특례 라디오를 바꾸면 기납부 증여세 자동값을 그 산식으로 다시 계산 (RO2612 확인 필요 2)
 *
 * 덮어쓰기 조건은 라디오를 바꾸기 전 행으로 판정한다: 이력 채움 행(sourceCalculationId)이 아니고, 값이 비었거나 자동값
 * (일반 산식·특례 산식·예전 일반 산식 자동값)일 때만. 직접 입력값은 그대로 둔다.
 * 예전 일반 산식 자동값이 저장된 특례 행은 화면에 특례 자동값으로 보인다(④ buildInput과 같은 헬퍼 — 결정 2-2 ②).
 *
 * 수정 전(origin/master 36eed82c4): 라디오 onChange가 세액을 다시 계산하지 않았고, 특례 행 자동값도 일반 산식
 * (가업 2012-06-01 20억 → 628,000,000)이었다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const base: PriorGift = {
  giftDate: "2012-06-01",
  isHeir: true,
  beneficiaryType: "heir",
  doneeId: "c1",
  doneeRelation: "lineal_descendant",
  giftAmount: 2_000_000_000,
  giftTaxPaid: 628_000_000, // 일반 산식 자동값: (20억 − 5천만) × 40% − 1.6억
};

function renderInh(gift: PriorGift, siblings: PriorGift[] = [gift]) {
  const onUpdate = vi.fn();
  render(
    <GiftRowEditor
      gift={gift}
      index={0}
      hideHeader
      showIsHeir
      showGiftPhaseA={false}
      showSpecialType
      siblings={siblings}
      heirs={[]}
      onUpdate={onUpdate}
      onRemove={() => {}}
    />,
  );
  return onUpdate;
}
const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)![0] as PriorGift;
const taxInput = () => {
  const label = screen.getByText("기납부 증여세 (자동·수정 가능)", { selector: "label" });
  return label.parentElement!.querySelector("input") as HTMLInputElement;
};

describe("특례 라디오 → 기납부 증여세 재계산", () => {
  it("일반 자동값 행에서 가업승계를 고르면 증여일 시행본 특례 자동값 150,000,000", () => {
    const onUpdate = renderInh(base);
    fireEvent.click(screen.getByText("가업승계 §30의6"));
    expect(last(onUpdate)).toMatchObject({ specialTreatmentType: "family_business", giftTaxPaid: 150_000_000 });
  });

  it("특례 자동값 행에서 일반 증여로 돌아가면 일반 자동값 628,000,000", () => {
    const special = { ...base, specialTreatmentType: "family_business" as const, giftTaxPaid: 150_000_000 };
    const onUpdate = renderInh(special);
    fireEvent.click(screen.getByText("일반 증여"));
    expect(last(onUpdate).specialTreatmentType).toBeUndefined();
    expect(last(onUpdate).giftTaxPaid).toBe(628_000_000);
  });

  it("이력에서 불러온 행은 자동값과 같아도 덮지 않는다(바꾸기 전 행의 sourceCalculationId로 판정)", () => {
    const onUpdate = renderInh({ ...base, sourceCalculationId: "calc-1" });
    fireEvent.click(screen.getByText("가업승계 §30의6"));
    expect(last(onUpdate)).toMatchObject({ specialTreatmentType: "family_business", giftTaxPaid: 628_000_000 });
  });

  it("직접 입력한 값(자동값이 아님)은 덮지 않는다 — 모달을 다시 열어 userTouchedTax가 없어도", () => {
    const onUpdate = renderInh({ ...base, giftTaxPaid: 123_456_789 });
    fireEvent.click(screen.getByText("창업자금 §30의5"));
    expect(last(onUpdate)).toMatchObject({ specialTreatmentType: "startup", giftTaxPaid: 123_456_789 });
  });

  it("빈 값이면 특례 자동값으로 채운다 — 창업 2012 20억 → 150,000,000", () => {
    const onUpdate = renderInh({ ...base, giftTaxPaid: 0 });
    fireEvent.click(screen.getByText("창업자금 §30의5"));
    expect(last(onUpdate).giftTaxPaid).toBe(150_000_000);
  });
});

describe("표시 — 예전 일반 산식 자동값이 남은 특례 행", () => {
  it("화면은 특례 자동값과 특례 산식 배지를 보인다(store는 그대로)", () => {
    const onUpdate = renderInh({ ...base, specialTreatmentType: "family_business" });
    expect(taxInput().value.replace(/,/g, "")).toBe("150000000");
    expect(screen.getByText(/증여일 시행본의 특례 공제·세율/)).toBeTruthy();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("§30의6② 가업승계 수증자 2명 이상이면 자동 계산하지 않는다는 안내", () => {
    const g = { ...base, specialTreatmentType: "family_business" as const, giftDate: "2021-06-01" };
    renderInh(g, [g, { ...g, doneeId: "c2" }]);
    expect(screen.getByTestId("prior-gift-special-multi-donee").textContent).toContain("조특법 §30의6②");
  });

  it("2020.1.1. 전 가업승계 증여는 수증자가 2명이어도 다수 수증자 안내를 내지 않는다(§30의6② 신설 전)", () => {
    const g = { ...base, specialTreatmentType: "family_business" as const, giftDate: "2015-06-01" };
    renderInh(g, [g, { ...g, doneeId: "c2" }]);
    expect(screen.queryByTestId("prior-gift-special-multi-donee")).toBeNull();
  });

  it("수증자를 고르지 않은 특례 행(「상속인에게 증여」 켜짐) — 수증자 선택 안내(⑧·⑫ 차단 예고), 특례 자동계산 배지 없음", () => {
    const g = { ...base, specialTreatmentType: "family_business" as const, doneeId: undefined };
    renderInh(g);
    // RO2612 별건 3 — 직접 입력으로는 통과하지 않으므로 「수증자를 선택하거나 … 직접 입력」 안내 대신 수증자 선택 안내
    expect(screen.getByTestId("prior-gift-special-donee-required").textContent).toContain(
      "특례 한도·2인 이상 수증 여부(조특법 §30의6①·②) 판정에 수증자가 필요합니다 — 수증자를 선택하세요",
    );
    expect(screen.queryByTestId("prior-gift-special-no-donee")).toBeNull();
    expect(screen.queryByTestId("prior-gift-special-non-heir-limit")).toBeNull();
    expect(screen.queryByText(/증여일 시행본의 특례 공제·세율/)).toBeNull();
  });

  it("「상속인에게 증여」 꺼진 특례 행(상속인이 아닌 사람) — 막지 않고 직접 입력 안내 + 한도 누적 확인 필요 안내", () => {
    const g = {
      ...base,
      specialTreatmentType: "startup" as const,
      doneeId: undefined,
      isHeir: false,
      beneficiaryType: "legatee" as const,
    };
    renderInh(g);
    expect(screen.getByTestId("prior-gift-special-no-donee").textContent).toContain(
      "상속인이 아닌 사람에게 한 증여는 증여세 신고서의 산출세액을 직접 입력하세요",
    );
    expect(screen.getByTestId("prior-gift-special-non-heir-limit").textContent).toContain(
      "상속인이 아닌 사람의 특례 증여는 한도 누적 검사를 할 수 없습니다 — 확인 필요",
    );
    expect(screen.queryByTestId("prior-gift-special-donee-required")).toBeNull();
  });
});
