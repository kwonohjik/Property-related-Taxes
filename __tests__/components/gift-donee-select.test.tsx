/**
 * @vitest-environment jsdom
 *
 * GiftRowEditor — 수증자(Heir) select UI anchor (2-B, 2026-05-29)
 *
 * Plan: docs/01-plan/inheritance-summary-table-bugfix.plan.md §2.3 2-B + §6 N1
 *
 * 검증 항목:
 *  T-01: 상속세 모드(showIsHeir=true) + heirs 있음 → 수증자 select 렌더
 *  T-02: 증여세 모드(showIsHeir=false) → 수증자 select 미렌더
 *  T-03(phase2): 영리법인 토글 폐지 — 수증자 select 항상 노출(드롭다운 통일)
 *  T-04: 수증자 select 선택 시 doneeId set
 *  T-05: 수증자 선택 시 isHeir=true (상속인 relation=child)인 경우 isHeir=true 동시 set
 *  T-06: 수유자(relation=legatee) 선택 시 isHeir=false 동시 set — N1 교차 일관성
 *  T-07: "선택 안 함" 선택 시 doneeId=undefined, isHeir 기존값 유지
 *  T-08: heirs 빈 배열 → 수증자 select 미렌더 (옵션 없음)
 *  T-09: 수증자 미지정 시 sky tone 안내 문구 표시
 *  T-10: 수증자 지정 시 "상속인에게 증여" 토글 disabled 상태
 *  T-11: 수증자 미지정 시 "상속인에게 증여" 토글 활성 (수동 입력 가능)
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import type { PriorGift, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

function makeGift(overrides: Partial<PriorGift> = {}): PriorGift {
  return {
    giftDate: "2024-01-01",
    isHeir: true,
    giftAmount: 100_000_000,
    giftTaxPaid: 0,
    ...overrides,
  };
}

const HEIR_CHILD: Heir = {
  id: "heir-child-1",
  relation: "child",
  name: "자녀1",
};

const HEIR_SPOUSE: Heir = {
  id: "heir-spouse-1",
  relation: "spouse",
  name: "배우자",
};

const HEIR_LEGATEE: Heir = {
  id: "heir-legatee-1",
  relation: "legatee",
  name: "수유자1",
};

const HEIRS: Heir[] = [HEIR_CHILD, HEIR_SPOUSE, HEIR_LEGATEE];

function renderEditor(
  gift: PriorGift,
  opts: {
    showIsHeir?: boolean;
    heirs?: Heir[];
  } = {},
) {
  const onUpdate = vi.fn();
  const { showIsHeir = true, heirs = HEIRS } = opts;
  render(
    <GiftRowEditor
      gift={gift}
      index={0}
      showIsHeir={showIsHeir}
      showGiftPhaseA={false}
      onUpdate={onUpdate}
      onRemove={vi.fn()}
      heirs={heirs}
    />,
  );
  return { onUpdate };
}

describe("GiftRowEditor — 수증자 select (2-B anchor)", () => {
  afterEach(() => cleanup());

  it("T-01: 상속세 모드 + heirs 있음 → 수증자 select 렌더", () => {
    renderEditor(makeGift(), { showIsHeir: true, heirs: HEIRS });
    expect(screen.getByTestId("gift-donee-select")).toBeDefined();
  });

  it("T-02: 증여세 모드(showIsHeir=false) → 수증자 select 미렌더", () => {
    renderEditor(makeGift(), { showIsHeir: false, heirs: HEIRS });
    expect(screen.queryByTestId("gift-donee-select")).toBeNull();
  });

  it("T-03(phase2): 영리법인 토글 폐지 — 수증자 select 항상 노출(드롭다운 통일)", () => {
    renderEditor(makeGift({ beneficiaryType: "corporate", isHeir: false }), {
      showIsHeir: true,
      heirs: HEIRS,
    });
    // 영리법인 토글 폐지 → 드롭다운은 그대로 노출. "수증인 = 영리법인" 토글 부재
    expect(screen.getByTestId("gift-donee-select")).toBeDefined();
    expect(screen.queryByText("🏢 수증인 = 영리법인")).toBeNull();
  });

  it("T-04: 수증자 select 선택 시 doneeId set", () => {
    const { onUpdate } = renderEditor(makeGift(), {
      showIsHeir: true,
      heirs: HEIRS,
    });
    const select = screen.getByTestId("gift-donee-select") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: HEIR_CHILD.id } });
    expect(onUpdate).toHaveBeenCalledTimes(1);
    const updated: PriorGift = onUpdate.mock.calls[0][0];
    expect(updated.doneeId).toBe(HEIR_CHILD.id);
  });

  it("T-05: 상속인(relation=child) 선택 시 isHeir·beneficiaryType·doneeRelation 동시 set (4필드)", () => {
    const { onUpdate } = renderEditor(makeGift({ isHeir: false }), {
      showIsHeir: true,
      heirs: HEIRS,
    });
    const select = screen.getByTestId("gift-donee-select") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: HEIR_CHILD.id } });
    const updated: PriorGift = onUpdate.mock.calls[0][0];
    expect(updated.doneeId).toBe(HEIR_CHILD.id);
    expect(updated.isHeir).toBe(true);
    expect(updated.beneficiaryType).toBe("heir"); // 재설계 — §13 분류 우월 키
    expect(updated.doneeRelation).toBe("lineal_descendant"); // 재설계 — §53 제안
  });

  it("T-06: 수유자(relation=legatee) 선택 시 isHeir=false·beneficiaryType=legatee·doneeRelation=undefined", () => {
    const { onUpdate } = renderEditor(makeGift({ isHeir: true }), {
      showIsHeir: true,
      heirs: HEIRS,
    });
    const select = screen.getByTestId("gift-donee-select") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: HEIR_LEGATEE.id } });
    const updated: PriorGift = onUpdate.mock.calls[0][0];
    expect(updated.doneeId).toBe(HEIR_LEGATEE.id);
    expect(updated.isHeir).toBe(false);
    expect(updated.beneficiaryType).toBe("legatee");
    expect(updated.doneeRelation).toBeUndefined(); // 피상속인과의 관계 미입력 — ⑧·⑫가 막는다(2026-12-16)
  });

  // §53은 수증자 지위를 묻지 않는다 — 수유자의 관계는 세대생략 토글·피상속인과의 관계 칸에서(사용자 결정 2026-12-16)
  it.each([
    ["세대생략 수유자", { isGenerationSkipBeneficiary: true }, "lineal_descendant", 5_000_000],
    ["기타 친족 수유자", { legateeKinship: "other_relative" }, "other_relative", 9_000_000],
  ] as const)("T-06b: %s 선택 → doneeRelation·자동 기납부(1억)", (_d, patch, rel, tax) => {
    const legatee = { ...HEIR_LEGATEE, ...patch };
    const { onUpdate } = renderEditor(makeGift({ isHeir: true }), {
      showIsHeir: true,
      heirs: [HEIR_CHILD, HEIR_SPOUSE, legatee],
    });
    fireEvent.change(screen.getByTestId("gift-donee-select"), { target: { value: legatee.id } });
    const updated: PriorGift = onUpdate.mock.calls[0][0];
    expect(updated.doneeRelation).toBe(rel);
    expect(updated.giftTaxPaid).toBe(tax);
  });

  it("T-07: '선택 안 함' 선택 시 doneeId=undefined, isHeir 기존값 유지", () => {
    const { onUpdate } = renderEditor(
      makeGift({ doneeId: HEIR_CHILD.id, isHeir: true }),
      { showIsHeir: true, heirs: HEIRS },
    );
    const select = screen.getByTestId("gift-donee-select") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "" } });
    const updated: PriorGift = onUpdate.mock.calls[0][0];
    expect(updated.doneeId).toBeUndefined();
    // isHeir는 기존값(true) 유지 — 명시적으로 변경 안 함
    expect(updated.isHeir).toBe(true);
  });

  it("T-08: heirs 빈 배열 → 수증자 select 미렌더", () => {
    renderEditor(makeGift(), { showIsHeir: true, heirs: [] });
    expect(screen.queryByTestId("gift-donee-select")).toBeNull();
  });

  it("T-09: 수증자 미지정 시 sky tone 안내 문구 표시", () => {
    renderEditor(makeGift({ doneeId: undefined }), {
      showIsHeir: true,
      heirs: HEIRS,
    });
    const hint = screen.getByText(/수증자를 지정하면/);
    expect(hint).toBeDefined();
  });

  it("T-10: 수증자 지정 시 ④ 요약 배지 표시 + '상속인에게 증여' 토글·관계 select 미렌더 (재설계)", () => {
    renderEditor(makeGift({ doneeId: HEIR_CHILD.id, isHeir: true }), {
      showIsHeir: true,
      heirs: HEIRS,
    });
    // ④ 요약 배지 표시
    const summary = screen.getByTestId("gift-donee-summary");
    expect(summary.textContent).toContain("자녀1");
    expect(summary.textContent).toContain("상속인");
    // isHeir 토글·doneeRelation select는 숨김 (요약으로 대체)
    expect(screen.queryByText("상속인에게 증여")).toBeNull();
    expect(screen.queryByText("수증인과의 관계")).toBeNull();
  });

  it("T-11: 수증자 미지정 시 ⑤ 토글 + ⑥ 관계 select 노출 (수동 경로)", () => {
    renderEditor(makeGift({ doneeId: undefined }), {
      showIsHeir: true,
      heirs: HEIRS,
    });
    expect(screen.getByText("상속인에게 증여")).toBeDefined();
    expect(screen.getByText("수증인과의 관계")).toBeDefined();
  });

  // ===== 재설계 신규 anchor =====

  it("T-12: 비상속인 수유자 선택 시 ④ 요약에 '비상속인 · §13①2호 5년'", () => {
    renderEditor(makeGift({ doneeId: HEIR_LEGATEE.id, isHeir: false }), {
      showIsHeir: true,
      heirs: HEIRS,
    });
    const summary = screen.getByTestId("gift-donee-summary");
    expect(summary.textContent).toContain("수유자1");
    expect(summary.textContent).toContain("비상속인");
    expect(summary.textContent).toContain("5년");
  });

  it("T-13(phase2): corporate Heir도 수증자 select 옵션에 포함(드롭다운 통일)", () => {
    const HEIR_CORP: Heir = { id: "corp-1", relation: "corporate", name: "M주식회사" };
    renderEditor(makeGift(), {
      showIsHeir: true,
      heirs: [HEIR_CHILD, HEIR_CORP],
    });
    const select = screen.getByTestId("gift-donee-select") as HTMLSelectElement;
    const optionValues = Array.from(select.options).map((o) => o.value);
    expect(optionValues).toContain(HEIR_CHILD.id);
    expect(optionValues).toContain(HEIR_CORP.id); // phase2 — 영리법인 포함
    // 영리법인 라벨 표기
    const corpOption = Array.from(select.options).find((o) => o.value === HEIR_CORP.id);
    expect(corpOption?.textContent).toContain("영리법인");
  });

  // ===== phase2 자동계산·라벨·부표1 신규 anchor =====

  it("T-17: 배우자 선택 시 기납부 증여세 자동 22,000,000 (giftAmount 사전 입력)", () => {
    const { onUpdate } = renderEditor(makeGift({ giftAmount: 760_000_000 }), {
      showIsHeir: true,
      heirs: HEIRS,
    });
    const select = screen.getByTestId("gift-donee-select") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: HEIR_SPOUSE.id } });
    const updated: PriorGift = onUpdate.mock.calls[0][0];
    expect(updated.giftTaxPaid).toBe(22_000_000); // 자동계산
    expect(updated.doneeRelation).toBe("spouse");
  });

  it("T-18: 영리법인 선택 시 corporateGiftComputedTax 자동 150m·giftTaxPaid 0·giftTaxBase undefined", () => {
    const HEIR_CORP: Heir = { id: "corp-1", relation: "corporate", name: "M주식회사" };
    const { onUpdate } = renderEditor(makeGift({ giftAmount: 700_000_000 }), {
      showIsHeir: true,
      heirs: [HEIR_CORP],
    });
    const select = screen.getByTestId("gift-donee-select") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: HEIR_CORP.id } });
    const updated: PriorGift = onUpdate.mock.calls[0][0];
    expect(updated.beneficiaryType).toBe("corporate");
    expect(updated.corporateGiftComputedTax).toBe(150_000_000);
    expect(updated.giftTaxPaid).toBe(0);
    expect(updated.giftTaxBase).toBeUndefined();
  });

  it("T-19(A6): 영리법인 수증자 시 세액 라벨 '⑩a 상속인외 증여세 산출세액' (결과표 row-10a 통일)", () => {
    const HEIR_CORP: Heir = { id: "corp-1", relation: "corporate", name: "M주식회사" };
    renderEditor(
      makeGift({ beneficiaryType: "corporate", isHeir: false, doneeId: "corp-1", giftAmount: 700_000_000, corporateGiftComputedTax: 150_000_000 }),
      { showIsHeir: true, heirs: [HEIR_CORP] },
    );
    expect(screen.getByText(/⑩a 상속인외 증여세 산출세액/)).toBeDefined();
  });

  it("T-20: 부표1 기본 접힘 — 토글 버튼 존재", () => {
    renderEditor(makeGift(), { showIsHeir: true, heirs: HEIRS });
    expect(screen.getByTestId("gift-besshi-toggle")).toBeDefined();
  });

  it("T-21(진입 fallback): 기존 영리법인 데이터(cgct 미설정+700m) 진입 시 세액란 150,000,000 표시", () => {
    const HEIR_CORP: Heir = { id: "corp-1", relation: "corporate", name: "M주식회사" };
    // onChange 트리거 없이 진입 — corporateGiftComputedTax 미설정, giftAmount만 존재 (사용자 케이스)
    renderEditor(
      makeGift({ beneficiaryType: "corporate", isHeir: false, doneeId: "corp-1", giftAmount: 700_000_000 }),
      { showIsHeir: true, heirs: [HEIR_CORP] },
    );
    const labels = screen.getAllByText(/⑩a 상속인외 증여세 산출세액/);
    const wrapper = labels[0].closest("div.space-y-1\\.5") as HTMLElement;
    const input = wrapper.querySelector("input") as HTMLInputElement;
    // 진입 fallback — autoCompute 150m 표시 (빈칸 아님)
    expect(input.value.replace(/,/g, "")).toBe("150000000");
  });

  it("T-22(A5): 기존 영리법인 데이터 cgct=0 + 700m 진입 → 세액란 150,000,000 표시 (0 빈칸 버그 수정)", () => {
    const HEIR_CORP: Heir = { id: "corp-1", relation: "corporate", name: "M주식회사" };
    // store에 cgct=0이 굳은 케이스(이미지30) — 가액 입력 전 수증자 선택·구버전 데이터.
    // 변경 전: cgct ?? 0 = 0 → 빈칸. 변경 후: cgct<=0+가액>0 → autoCompute 150m.
    renderEditor(
      makeGift({ beneficiaryType: "corporate", isHeir: false, doneeId: "corp-1", giftAmount: 700_000_000, corporateGiftComputedTax: 0 }),
      { showIsHeir: true, heirs: [HEIR_CORP] },
    );
    const labels = screen.getAllByText(/⑩a 상속인외 증여세 산출세액/);
    const wrapper = labels[0].closest("div.space-y-1\\.5") as HTMLElement;
    const input = wrapper.querySelector("input") as HTMLInputElement;
    expect(input.value.replace(/,/g, "")).toBe("150000000");
  });

  it("T-14(A8): orphan doneeId(Heir 삭제) → amber 안내 + select value=''", () => {
    // doneeId는 있으나 heirs 목록에 매칭 Heir 없음
    renderEditor(makeGift({ doneeId: "deleted-heir-id" }), {
      showIsHeir: true,
      heirs: HEIRS,
    });
    expect(screen.getByTestId("gift-donee-orphan")).toBeDefined();
    expect(screen.queryByTestId("gift-donee-summary")).toBeNull();
    const select = screen.getByTestId("gift-donee-select") as HTMLSelectElement;
    expect(select.value).toBe(""); // 없는 option value 방지
  });

  it("T-15(A4): 미선택 시 ⑤ '상속인에게 증여'가 ⑥ '수증인과의 관계'보다 위 (사용자 지적)", () => {
    const { container } = (() => {
      renderEditor(makeGift({ doneeId: undefined }), { showIsHeir: true, heirs: HEIRS });
      return { container: document.body };
    })();
    const text = container.textContent ?? "";
    const idxIsHeir = text.indexOf("상속인에게 증여");
    const idxRelation = text.indexOf("수증인과의 관계");
    expect(idxIsHeir).toBeGreaterThanOrEqual(0);
    expect(idxRelation).toBeGreaterThanOrEqual(0);
    expect(idxIsHeir).toBeLessThan(idxRelation); // isHeir 토글이 위
  });

  it("T-16(A7): 증여세 모드(showGiftPhaseA) → 수증인과의 관계 제거 + 증여자 select 통합 (field-cleanup)", () => {
    // field-cleanup: 증여세 모드에서 doneeRelation Select 폐지(donor 중복·엔진 미사용).
    // §53 관계는 donor에서 deriveDonorRelation으로 자동 도출.
    const onUpdate = vi.fn();
    render(
      <GiftRowEditor
        gift={makeGift()}
        index={0}
        showIsHeir={false}
        showGiftPhaseA={true}
        onUpdate={onUpdate}
        onRemove={vi.fn()}
        heirs={HEIRS}
      />,
    );
    expect(screen.queryByText("수증인과의 관계")).toBeNull();
    expect(screen.getByText(/증여자 \(동일인 그룹 판정\)/)).toBeDefined();
    expect(screen.queryByTestId("gift-donee-select")).toBeNull();
  });
});
