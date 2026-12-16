/**
 * @vitest-environment jsdom
 *
 * 상속인 주민번호를 고쳤을 때 옛 생년월일·성별이 남는 경로 (사용자 결정 2026-12-16 — A+B).
 *
 * A. 화면: 해석되던 주민번호를 비우거나 해석되지 않는 값(날짜가 틀린 13자리)으로 고치면 옛 생년월일·성별이 남아 「직접 입력하세요」
 *    칸에 채워진 채 ⑧·⑫를 통과해 계산됐다 → 그 값을 비운다. 직접 입력한 생년월일(직전에도 해석 안 됨)은 둔다.
 * B. 이력 복원: 2026-06-08 전 따로 입력해 주민번호와 어긋난 생년월일·성별 — 화면은 주민번호 값, 엔진은 저장값(실측: 미성년자공제
 *    9천만 → 0, 성별 기대여명 장애인공제 차이) → 주민번호 값으로 맞춘다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { HeirEditor } from "@/components/calc/HeirEditor";
import { applyRestoredInheritanceForm, healHeirBirthDatesFromResidentNumber, INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { residentNumberEditPatch } from "@/lib/calc/heir-birth-date";
import { heirLacksBirthDateSource } from "@/lib/calc/inheritance-required-inputs";
import { calcPersonalDeductions } from "@/lib/tax-engine/deductions/personal-deduction-calc";
import type { Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const DEATH = "2025-06-01";
// 2015-03-10생 남성(7번째 자리 3)
const child: Heir = { id: "c", name: "자녀", relation: "child", residentNumber: "1503103123456", birthDate: "2015-03-10", gender: "male", isDisabled: true };

function renderEditor(initial: Heir) {
  const state: { heir: Heir } = { heir: initial };
  function Host() {
    const [heir, setHeir] = useState(initial);
    const update = (h: Heir) => {
      state.heir = h;
      setHeir(h);
    };
    return <HeirEditor heir={heir} index={0} deathDate={DEATH} allHeirs={[heir]} onUpdate={update} onRemove={() => {}} />;
  }
  render(<Host />);
  const typeRrn = (v: string) => fireEvent.change(screen.getByPlaceholderText("앞 6자리-뒤 7자리"), { target: { value: v } });
  return { state, typeRrn };
}

describe("A. 화면 — 해석되던 주민번호가 해석되지 않으면 생년월일·성별을 비운다", () => {
  it("주민번호를 비우면 생년월일·성별이 비고 ⑧·⑫ 술어가 생년월일 원천을 요구한다(종전: 2015-03-10·남성이 남아 통과)", () => {
    const { state, typeRrn } = renderEditor(child);
    typeRrn("");
    expect(state.heir.birthDate).toBeUndefined();
    expect(state.heir.gender).toBeUndefined();
    expect(heirLacksBirthDateSource(state.heir)).toBe(true);
  });

  it("날짜가 틀린 13자리(13월)로 고쳐도 같다 — 직접 입력 칸이 빈 채 나온다", () => {
    const { state, typeRrn } = renderEditor(child);
    typeRrn("1513103123456");
    expect(state.heir.residentNumber).toBe("1513103123456");
    expect(state.heir.birthDate).toBeUndefined();
    expect(state.heir.gender).toBeUndefined();
    expect(screen.getByText(/생년월일을 도출할 수 없습니다/)).toBeTruthy();
  });

  it("고치는 중 잠깐 해석된 중간 값도 마지막에 해석되지 않으면 남지 않는다", () => {
    const { state, typeRrn } = renderEditor(child);
    typeRrn("8510112"); // 중간 값 — 1985-10-11 여성으로 해석
    expect(state.heir.birthDate).toBe("1985-10-11");
    typeRrn("8513112123456"); // 최종 — 13월
    expect(state.heir.birthDate).toBeUndefined();
    expect(state.heir.gender).toBeUndefined();
  });

  it("직접 입력한 생년월일(주민번호가 해석된 적 없음)은 주민번호를 고쳐도 둔다", () => {
    const direct: Heir = { id: "d", name: "외국인", relation: "child", residentNumber: "15131", birthDate: "2015-03-10", gender: "female" };
    const { state, typeRrn } = renderEditor(direct);
    typeRrn("1513103");
    expect(state.heir.birthDate).toBe("2015-03-10");
    expect(state.heir.gender).toBe("female");
  });

  it("해석되는 다른 주민번호로 바꾸면 새 값으로 덮어쓴다(종전과 같음)", () => {
    expect(residentNumberEditPatch("1503103123456", "7001012123456")).toEqual({
      residentNumber: "7001012123456",
      birthDate: "1970-01-01",
      gender: "female",
    });
  });
});

describe("B. 이력 복원 — 주민번호와 어긋난 생년월일·성별을 주민번호 값으로 맞춘다", () => {
  it("저장 생년월일 1970 · 주민번호 2015생: 2015-03-10으로 → 미성년자공제 0 → 9천만", () => {
    const legacy: Heir = { ...child, isDisabled: false, birthDate: "1970-01-01" };
    expect(calcPersonalDeductions([legacy], DEATH).minorDeduction).toBe(0);
    const healed = healHeirBirthDatesFromResidentNumber({ heirs: [legacy] }).heirs![0];
    expect(healed.birthDate).toBe("2015-03-10");
    expect(calcPersonalDeductions([healed], DEATH).minorDeduction).toBe(90_000_000);
  });

  it("장애인 배우자 성별이 주민번호와 어긋나면 주민번호 성별로 → 장애인공제가 주민번호 성별 값과 같다", () => {
    const rrnFemale: Heir = { id: "s", name: "배우자", relation: "spouse", residentNumber: "7001012123456", birthDate: "1970-01-01", gender: "female", isDisabled: true };
    const legacy: Heir = { ...rrnFemale, gender: "male" };
    const expected = calcPersonalDeductions([rrnFemale], DEATH).disabledDeduction;
    expect(calcPersonalDeductions([legacy], DEATH).disabledDeduction).not.toBe(expected);
    const healed = healHeirBirthDatesFromResidentNumber({ heirs: [legacy] }).heirs![0];
    expect(healed.gender).toBe("female");
    expect(calcPersonalDeductions([healed], DEATH).disabledDeduction).toBe(expected);
  });

  it("주민번호가 해석되는데 성별이 빈 장애인(성별 칸이 없어 ⑧에 막히던 경로) — 성별을 채운다", () => {
    const healed = healHeirBirthDatesFromResidentNumber({ heirs: [{ ...child, gender: undefined }] }).heirs![0];
    expect(healed.gender).toBe("male");
  });

  it("주민번호가 해석되지 않으면 저장값을 그대로 둔다 · 법인 제외", () => {
    const foreign: Heir = { ...child, residentNumber: "1513103123456", birthDate: "2001-01-01", gender: "female" };
    const form = { heirs: [foreign] };
    expect(healHeirBirthDatesFromResidentNumber(form)).toBe(form);
  });

  it("맞춘 생년월일로 사전증여 자동 기납부도 다시 계산(2020 3천만 — 성년 0 → 미성년 1,000,000)", () => {
    const legacy: Heir = { ...child, isDisabled: false, birthDate: "1970-01-01" };
    const gift: PriorGift = {
      giftDate: "2020-06-01",
      giftAmount: 30_000_000,
      giftTaxPaid: 0,
      isHeir: true,
      doneeId: "c",
      beneficiaryType: "heir",
      doneeRelation: "lineal_descendant",
      priorGiftTaxSource: "auto",
    };
    const form = applyRestoredInheritanceForm({ ...INITIAL_FORM, deathDate: DEATH }, { heirs: [legacy], priorGifts: [gift] });
    expect(form.heirs[0].birthDate).toBe("2015-03-10");
    expect(form.priorGifts[0].giftTaxPaid).toBe(1_000_000);
  });
});
