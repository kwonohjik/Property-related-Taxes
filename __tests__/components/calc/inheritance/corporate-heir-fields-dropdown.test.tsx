/**
 * CorporateHeirFields ⑦ 드롭다운 2그룹 optgroup + 상속인 자동채움 RTL 테스트
 *
 * 케이스: C-1(상속인 연결 → 자동채움 read-only), C-6(상속인 0명 → 그룹1 없음)
 *
 * 계획서: docs/00-pm/inheritance-corporate-shareholder-heir-dropdown.plan.md §6
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { CorporateHeirFields } from "@/components/calc/inheritance/CorporateHeirFields";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

// ─────────────────────────────────────────────────────────────────────────────
// 테스트 픽스처
// ─────────────────────────────────────────────────────────────────────────────

const spouseHeir: Heir = {
  id: "heir-spouse-001",
  relation: "spouse",
  name: "홍길동",
  residentNumber: "600101-1234567",
};

const childHeir: Heir = {
  id: "heir-child-001",
  relation: "child",
  name: "홍철수",
  residentNumber: "900202-1234567",
};

const corporateHeir: Heir = {
  id: "corp-001",
  relation: "corporate",
  name: "(주)테스트법인",
  isForProfit: true,
  shareholders: [],
};

function makeCorporateWithShareholder(
  shareholderOverride: Partial<import("@/lib/tax-engine/types/inheritance-gift.types").ShareholderInfo> = {},
): Heir {
  return {
    ...corporateHeir,
    shareholders: [
      {
        id: "sh-001",
        relation: "heir",
        name: "",
        shareRatio: 0,
        ...shareholderOverride,
      },
    ],
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// C-1: 상속인 연결 → ⑧⑨ 자동채움 + read-only
// ─────────────────────────────────────────────────────────────────────────────
describe("C-1: 그룹1 상속인 선택 → 자동채움 + read-only", () => {
  it("C-1a: 배우자 상속인 연결된 shareholder → ⑧ 성명 read-only + 홍길동 표시", () => {
    const heir = makeCorporateWithShareholder({
      heirRef: "heir-spouse-001",
      relation: "heir",
      name: "홍길동",
      residentNumber: "600101-1234567",
    });

    render(
      <CorporateHeirFields
        heir={heir}
        set={vi.fn()}
        allHeirs={[spouseHeir, childHeir]}
      />,
    );

    // ⑧ 성명 input은 read-only (heirRef 연결)
    const nameInputs = screen.getAllByPlaceholderText("주주 성명");
    expect(nameInputs[0].getAttribute("readonly")).toBeDefined();
    // 자동채움된 값 표시
    expect((nameInputs[0] as HTMLInputElement).value).toBe("홍길동");
  });

  it("C-1b: 상속인 연결 시 ⑨ 주민등록번호도 read-only", () => {
    const heir = makeCorporateWithShareholder({
      heirRef: "heir-spouse-001",
      relation: "heir",
      name: "홍길동",
      residentNumber: "600101-1234567",
    });

    render(
      <CorporateHeirFields
        heir={heir}
        set={vi.fn()}
        allHeirs={[spouseHeir, childHeir]}
      />,
    );

    const rrnInputs = screen.getAllByPlaceholderText("000000-0000000");
    expect(rrnInputs[0].getAttribute("readonly")).toBeDefined();
    expect((rrnInputs[0] as HTMLInputElement).value).toBe("600101-1234567");
  });

  it("C-1c: ⑦ select에 그룹1 optgroup + 그룹2 optgroup 모두 렌더", () => {
    const heir = {
      ...corporateHeir,
      shareholders: [
        {
          id: "sh-001",
          relation: "heir_spouse" as const,
          name: "김영희",
          shareRatio: 0.3,
        },
      ],
    };

    render(
      <CorporateHeirFields
        heir={heir}
        set={vi.fn()}
        allHeirs={[spouseHeir, childHeir]}
      />,
    );

    // 그룹1 optgroup
    const optgroup1 = screen.getByRole("group", { name: "입력된 상속인" });
    expect(optgroup1).toBeTruthy();

    // 그룹2 optgroup
    const optgroup2 = screen.getByRole("group", { name: "기타 관계" });
    expect(optgroup2).toBeTruthy();
  });

  it("C-1d: 그룹1 옵션 라벨에 상속인 이름 + 관계 병기", () => {
    const heir = {
      ...corporateHeir,
      shareholders: [
        {
          id: "sh-001",
          relation: "heir_spouse" as const,
          name: "김영희",
          shareRatio: 0.3,
        },
      ],
    };

    render(
      <CorporateHeirFields
        heir={heir}
        set={vi.fn()}
        allHeirs={[spouseHeir, childHeir]}
      />,
    );

    // "홍길동 (배우자)" 옵션 존재
    expect(screen.getByRole("option", { name: /홍길동 \(배우자\)/ })).toBeTruthy();
    // "홍철수 (자녀)" 옵션 존재
    expect(screen.getByRole("option", { name: /홍철수 \(자녀\)/ })).toBeTruthy();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// C-6: 자연인 상속인 0명 → 그룹1 optgroup 생략 + hint 표시
// ─────────────────────────────────────────────────────────────────────────────
describe("C-6: 자연인 상속인 0명 → 그룹1 없음 + hint", () => {
  it("C-6a: allHeirs = [] → 그룹1 optgroup 없음", () => {
    const heir = {
      ...corporateHeir,
      shareholders: [
        {
          id: "sh-001",
          relation: "heir_spouse" as const,
          name: "김영희",
          shareRatio: 0.3,
        },
      ],
    };

    render(
      <CorporateHeirFields heir={heir} set={vi.fn()} allHeirs={[]} />,
    );

    // 그룹1 없음
    expect(screen.queryByRole("group", { name: "입력된 상속인" })).toBeNull();
    // 그룹2는 존재
    expect(screen.getByRole("group", { name: "기타 관계" })).toBeTruthy();
  });

  it("C-6b: allHeirs = [] → hint 텍스트 표시", () => {
    const heir = {
      ...corporateHeir,
      shareholders: [
        {
          id: "sh-001",
          relation: "heir_spouse" as const,
          name: "김영희",
          shareRatio: 0.3,
        },
      ],
    };

    render(
      <CorporateHeirFields heir={heir} set={vi.fn()} allHeirs={[]} />,
    );

    expect(
      screen.getByText(/상속인을 먼저 추가하면 자동채움됩니다/),
    ).toBeTruthy();
  });

  it("C-6c: allHeirs에 corporate만 있으면 그룹1 없음 (HEIR_RELATIONS 필터)", () => {
    const corporateOnlyHeirs: Heir[] = [
      { id: "corp-2", relation: "corporate", name: "(주)다른법인", isForProfit: true },
    ];

    const heir = {
      ...corporateHeir,
      shareholders: [
        {
          id: "sh-001",
          relation: "heir_spouse" as const,
          name: "수동입력",
          shareRatio: 0.5,
        },
      ],
    };

    render(
      <CorporateHeirFields
        heir={heir}
        set={vi.fn()}
        allHeirs={corporateOnlyHeirs}
      />,
    );

    // 법인은 HEIR_RELATIONS 밖 → 그룹1 없음
    expect(screen.queryByRole("group", { name: "입력된 상속인" })).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// C-2: 주주 추가 시 첫 상속인 자동 연결
// ─────────────────────────────────────────────────────────────────────────────
describe("C-2: addShareholder — 자연인 상속인 있으면 첫 상속인 자동 연결", () => {
  it("C-2a: 주주 추가 버튼 클릭 → set 호출 시 heirRef=첫 상속인 id", () => {
    const setSpy = vi.fn();
    const heir = { ...corporateHeir, shareholders: [] };

    render(
      <CorporateHeirFields
        heir={heir}
        set={setSpy}
        allHeirs={[spouseHeir, childHeir]}
      />,
    );

    fireEvent.click(screen.getByText("주주 추가"));

    expect(setSpy).toHaveBeenCalledOnce();
    const callArg = setSpy.mock.calls[0][0] as { shareholders: import("@/lib/tax-engine/types/inheritance-gift.types").ShareholderInfo[] };
    expect(callArg.shareholders).toBeDefined();
    expect(callArg.shareholders.length).toBe(1);
    expect(callArg.shareholders[0].heirRef).toBe("heir-spouse-001");
    expect(callArg.shareholders[0].relation).toBe("heir");
    expect(callArg.shareholders[0].name).toBe("홍길동");
  });

  it("C-2b: 자연인 상속인 없을 때 주주 추가 → heir_spouse + heirRef undefined", () => {
    const setSpy = vi.fn();
    const heir = { ...corporateHeir, shareholders: [] };

    render(
      <CorporateHeirFields heir={heir} set={setSpy} allHeirs={[]} />,
    );

    fireEvent.click(screen.getByText("주주 추가"));

    const callArg = setSpy.mock.calls[0][0] as { shareholders: import("@/lib/tax-engine/types/inheritance-gift.types").ShareholderInfo[] };
    expect(callArg.shareholders[0].relation).toBe("heir_spouse");
    expect(callArg.shareholders[0].heirRef).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 그룹2 수동입력 행 ⑧⑨ 편집 가능 확인
// ─────────────────────────────────────────────────────────────────────────────
describe("그룹2 수동입력: ⑧⑨ 편집 가능", () => {
  it("heir_spouse 행: ⑧ input은 readonly 아님", () => {
    const heir = {
      ...corporateHeir,
      shareholders: [
        {
          id: "sh-001",
          relation: "heir_spouse" as const,
          name: "김영희",
          shareRatio: 0.3,
        },
      ],
    };

    render(
      <CorporateHeirFields
        heir={heir}
        set={vi.fn()}
        allHeirs={[spouseHeir]}
      />,
    );

    const nameInput = screen.getByPlaceholderText("주주 성명");
    expect(nameInput.getAttribute("readonly")).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 상속개시일별 납부의무자 — 구 상증법 §3① 단서 · §3의2② (배우자 2종은 2026.1.1. 이후 상속개시분)
// ─────────────────────────────────────────────────────────────────────────────
describe("C-7: 상속개시일별 ⑦ 선택지", () => {
  const OUT_OF_ERA = /이 상속개시일에는 납부의무가 없는 관계입니다/;
  const group2Values = () =>
    Array.from(
      screen.getByRole("group", { name: "기타 관계" }).querySelectorAll("option"),
    ).map((o) => o.value);

  it("C-7a: 2022-03-10 — 배우자 2종 선택지 없음 · 안내 문구 표시", () => {
    render(
      <CorporateHeirFields
        heir={makeCorporateWithShareholder({ relation: "lineal_descendant_of_heir", name: "손자" })}
        set={vi.fn()}
        allHeirs={[childHeir]}
        deathDate="2022-03-10"
      />,
    );
    expect(group2Values()).toEqual(["lineal_descendant_of_heir"]);
    expect(screen.getByText(/2026\.1\.1\. 이후 상속개시분부터 납부의무자입니다/)).toBeTruthy();
    expect(screen.queryByText(OUT_OF_ERA)).toBeNull();
  });

  it("C-7b: 2022-03-10 저장된 heir_spouse — 값 유지 · option disabled · 삭제 안내 · 렌더 중 set 미호출", () => {
    const setSpy = vi.fn();
    render(
      <CorporateHeirFields
        heir={makeCorporateWithShareholder({ relation: "heir_spouse", name: "김영희" })}
        set={setSpy}
        allHeirs={[childHeir]}
        deathDate="2022-03-10"
      />,
    );
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(select.value).toBe("heir_spouse");
    const option = select.querySelector<HTMLOptionElement>('option[value="heir_spouse"]')!;
    expect(option.disabled).toBe(true);
    expect(option.textContent).toBe("상속인의 배우자 (이 상속개시일에는 대상 아님)");
    expect(screen.getByText(OUT_OF_ERA)).toBeTruthy();
    expect(setSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "삭제" }));
    expect(setSpy).toHaveBeenCalledWith({ shareholders: [] });
  });

  it("C-7c: 2022-03-10 상속인 0명에서 「주주 추가」 → 직계비속(막히는 값으로 시작하지 않는다)", () => {
    const setSpy = vi.fn();
    render(
      <CorporateHeirFields
        heir={{ ...corporateHeir, shareholders: [] }}
        set={setSpy}
        allHeirs={[]}
        deathDate="2022-03-10"
      />,
    );
    fireEvent.click(screen.getByText("주주 추가"));
    expect(setSpy.mock.calls[0][0].shareholders[0].relation).toBe("lineal_descendant_of_heir");
  });

  it("C-7d: 2013-06-01 — 「주주 추가」 없음 · 남은 상속인 행은 삭제 안내와 함께 보이고 「삭제」가 동작", () => {
    const setSpy = vi.fn();
    render(
      <CorporateHeirFields
        heir={makeCorporateWithShareholder({ relation: "heir", heirRef: childHeir.id, name: "홍철수" })}
        set={setSpy}
        allHeirs={[childHeir]}
        deathDate="2013-06-01"
      />,
    );
    expect(screen.queryByText("주주 추가")).toBeNull();
    expect(screen.getByText(/2013\.12\.31\. 이전 상속개시분은 면제만 있고/)).toBeTruthy();
    expect(screen.getByRole<HTMLSelectElement>("combobox").value).toBe(`heir:${childHeir.id}`);
    expect(screen.getByText(OUT_OF_ERA)).toBeTruthy();
    expect(setSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "삭제" }));
    expect(setSpy).toHaveBeenCalledWith({ shareholders: [] });
  });

  it("C-7e: 2026-06-01 — 3종 모두 선택 가능 · 안내 없음", () => {
    render(
      <CorporateHeirFields
        heir={makeCorporateWithShareholder({ relation: "heir_spouse", name: "김영희" })}
        set={vi.fn()}
        allHeirs={[childHeir]}
        deathDate="2026-06-01"
      />,
    );
    expect(group2Values()).toEqual(["heir_spouse", "lineal_descendant_of_heir", "spouse_of_lineal_descendant"]);
    expect(screen.queryByText(/납부의무자입니다/)).toBeNull();
    expect(screen.queryByText(OUT_OF_ERA)).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// N-16: 저장된 연결이 선택지에 없으면 첫 선택지를 보여 주지 않는다 · 상속인인 손자녀는 선택지에 있다
// ─────────────────────────────────────────────────────────────────────────────
describe("저장된 heirRef 표시 — 선택지와 저장값이 어긋나지 않는다", () => {
  const sibling: Heir = { id: "heir-sib-001", relation: "sibling", name: "홍길순" };
  const linkedTo = (heirRef: string, name: string) => makeCorporateWithShareholder({ heirRef, relation: "heir", name, shareRatio: 0.4 });
  const select = () => screen.getByRole("group", { name: "기타 관계" }).closest("select") as HTMLSelectElement;

  it("자녀가 있는데 형제자매에게 연결된 저장값 — 「상속인 아님」으로 남기고 안내", () => {
    render(<CorporateHeirFields heir={linkedTo(sibling.id, "홍길순")} set={vi.fn()} allHeirs={[childHeir, sibling]} />);
    expect(select().value).toBe(`heir:${sibling.id}`);
    const option = screen.getByRole("option", { name: "홍길순 (형제자매) — 상속인 아님" }) as HTMLOptionElement;
    expect(option.disabled).toBe(true);
    expect(screen.getByText(/이 상속의 상속인이 아닙니다 — ⑦을 다시 선택/)).toBeTruthy();
  });

  it("삭제한 상속인에게 연결된 저장값 — 「연결한 상속인 없음」", () => {
    render(<CorporateHeirFields heir={linkedTo("gone", "홍길순")} set={vi.fn()} allHeirs={[childHeir]} />);
    expect(select().value).toBe("heir:gone");
    expect((screen.getByRole("option", { name: "— 연결한 상속인 없음 —" }) as HTMLOptionElement).disabled).toBe(true);
    expect(screen.getByText(/상속인 \(미연결\)/)).toBeTruthy();
  });

  it("자녀 전원 포기 후 상속인이 된 손자녀(수유자 카드)는 선택지에 있다", () => {
    const renounced: Heir = { ...childHeir, isHeir: false };
    const grandchild: Heir = { id: "heir-gc-001", relation: "legatee", name: "홍손자", isGenerationSkipBeneficiary: true };
    render(<CorporateHeirFields heir={linkedTo(grandchild.id, "홍손자")} set={vi.fn()} allHeirs={[renounced, grandchild]} />);
    expect(select().value).toBe(`heir:${grandchild.id}`);
    const option = screen.getByRole("option", { name: "홍손자 (수유자)" }) as HTMLOptionElement;
    expect(option.disabled).toBe(false);
    expect(screen.queryByText(/상속인이 아닙니다/)).toBeNull();
  });
});
