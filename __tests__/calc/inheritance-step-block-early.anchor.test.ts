/**
 * 상속인·동거가족의 빠진 값은 1단계 「다음」에서 막는다 — 종전에는 「계산하기」에서야 막혔다.
 * ⑧(계산 직전)과 같은 술어·문구를 쓴다.
 */
import { describe, it, expect } from "vitest";
import {
  heirIdentityIssue,
  heirDisabledCohabitIssue,
  cohabitantDisabledIssue,
} from "@/lib/calc/inheritance-required-inputs";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

const child: Heir = { id: "h1", relation: "child", name: "자녀", birthDate: "2000-01-01" };

describe("heirIdentityIssue", () => {
  it("생년월일 원천이 없으면 막는다", () => {
    expect(heirIdentityIssue([{ ...child, birthDate: undefined }])).toContain("주민등록번호를 입력하세요");
  });

  it("주민등록번호 형식이 틀리면 막는다", () => {
    expect(heirIdentityIssue([{ ...child, residentNumber: "123" }])).toContain("형식이 올바르지 않습니다");
  });

  it("법인과 값이 있는 상속인은 통과", () => {
    expect(heirIdentityIssue([child, { id: "c", relation: "corporate", name: "법인" }])).toBeNull();
  });
});

describe("heirDisabledCohabitIssue · cohabitantDisabledIssue", () => {
  it("장애인 상속인의 성별이 없으면 막는다", () => {
    expect(heirDisabledCohabitIssue([{ ...child, isDisabled: true }], "2024-03-01")).toContain("성별을 입력하세요");
  });

  it("함께 살지 못한 기간의 날짜가 비면 막는다", () => {
    const heir: Heir = { ...child, cohabitReasons: [{ type: "conscription", startDate: "2020-01-01", endDate: "" }] };
    expect(heirDisabledCohabitIssue([heir], "2024-03-01")).toContain("시작일과 종료일");
  });

  it("장애인 동거가족의 성별이 없으면 막는다", () => {
    const dep = { id: "d1", name: "동거가족", relation: "sibling" as const, birthDate: "1990-01-01", isDisabled: true };
    expect(cohabitantDisabledIssue([dep], "2024-03-01")).toContain("성별을 입력하세요");
    expect(cohabitantDisabledIssue(undefined, "2024-03-01")).toBeNull();
  });
});

describe("단계 「다음」 — 같은 술어가 실제로 연결돼 있다", () => {
  const step0 = (heirs: Heir[]) =>
    collectStepErrors(0, { ...INITIAL_FORM, deathDate: "2024-03-01", heirs }).join("\n");

  it("1단계: 생년월일 원천 · 장애인 성별", () => {
    expect(step0([{ ...child, birthDate: undefined }])).toContain("주민등록번호를 입력하세요");
    expect(step0([{ ...child, isDisabled: true }])).toContain("성별을 입력하세요");
    expect(step0([child])).toBe("");
  });

  it("4단계: 사전증여 수증자인 수유자의 관계", () => {
    const legatee: Heir = { id: "l1", relation: "legatee", name: "수유자", birthDate: "1990-01-01" };
    const gift = { giftDate: "2023-01-01", giftAmount: 100_000_000, doneeId: "l1", isHeir: false };
    const errors = collectStepErrors(3, {
      ...INITIAL_FORM,
      deathDate: "2024-03-01",
      heirs: [child, legatee],
      priorGifts: [gift as never],
    }).join("\n");
    expect(errors).toContain("수유자");
  });
});
