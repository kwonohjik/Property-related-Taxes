/**
 * 별지 제9호서식 부표 3 「가. 채무」 ① 채무종류 · ③ 성명(상호)
 *   작성방법 2: ① 에는 금융채무, 개인사채, 상가 임대보증금 등 채무의 «종류»를 적는다.
 * 사용자 결정: 직접 입력한 사적채무는 「채무 종류」를 고르게 하고(안 고르면 빈칸),
 * 「채권자·내용」에 적던 글은 채무 항목에서 ③ 성명(상호)으로 옮긴다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

import { isValidElement, type ReactElement, type ReactNode } from "react";
import { DeductionBesshiPages } from "@/lib/pdf/InheritanceDeductionBesshiPdf";
import { Buppyo3FormTable } from "@/components/calc/inheritance/deduction-besshi/Buppyo3FormTable";
import { DebtItemEditor } from "@/components/calc/inheritance/DebtItemEditor";
import { buildBuppyo3Data } from "@/lib/calc/deduction-besshi-data";
import { debtItemSchema } from "@/lib/validators/property-valuation-input";
import type { DebtItem, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const debt = (patch: Partial<DebtItem> = {}): DebtItem => ({
  id: "d1", category: "personal", name: "김갑동", amount: 100_000_000, ...patch,
});

const RESULT = {
  appliedLawDate: "2026-06-01",
  funeralDeduction: 5_000_000,
  deductionDetail: { chosenMethod: "lump_sum" },
} as unknown as InheritanceTaxResult;

const rowsOf = (items: DebtItem[]) =>
  buildBuppyo3Data(RESULT, items).debtRows.map((r) => [r.kindLabel, r.creditorName]);

describe("⑫ Zod — debtKind · debtKindText", () => {
  const base = { id: "d1", category: "personal", name: "a", amount: 1 };
  it("네 종류와 직접 입력 글을 벗기지 않는다", () => {
    for (const debtKind of ["private_loan", "shop_lease", "house_lease", "other"]) {
      expect(debtItemSchema.parse({ ...base, debtKind }).debtKind).toBe(debtKind);
    }
    expect(debtItemSchema.parse({ ...base, debtKind: "other", debtKindText: "미지급금" }).debtKindText).toBe("미지급금");
  });
  it("그 밖의 값은 거절", () => {
    expect(debtItemSchema.safeParse({ ...base, debtKind: "bank" }).success).toBe(false);
  });
});

describe("부표3 데이터 — ① 종류 · ③ 성명(상호)", () => {
  it("금융채무는 「금융채무」, 명칭은 ③", () => {
    expect(rowsOf([debt({ category: "financial", name: "가나은행" })])).toEqual([["금융채무", "가나은행"]]);
  });

  it("사적채무는 고른 종류 — 개인사채·상가 임대보증금·주택 임대보증금", () => {
    expect(
      rowsOf([
        debt({ debtKind: "private_loan" }),
        debt({ id: "d2", debtKind: "shop_lease", name: "이을녀" }),
        debt({ id: "d3", debtKind: "house_lease", name: "" }),
      ]),
    ).toEqual([
      ["개인사채", "김갑동"],
      ["상가 임대보증금", "이을녀"],
      ["주택 임대보증금", undefined],
    ]);
  });

  it("기타는 직접 적은 글, 고르지 않으면 빈칸(명칭·구분 이름으로 채우지 않는다)", () => {
    expect(
      rowsOf([
        debt({ debtKind: "other", debtKindText: " 미지급금 " }),
        debt({ id: "d2" }),
        debt({ id: "d3", debtKind: "other" }),
      ]),
    ).toEqual([
      ["미지급금", "김갑동"],
      ["", "김갑동"],
      ["", "김갑동"],
    ]);
  });

  it("담보에서 자동으로 뺀 채무는 종전 표시 그대로", () => {
    const d = buildBuppyo3Data(
      {
        ...RESULT,
        collateralDebtDetail: [
          {
            estateItemId: "e1", creditorName: "아파트 담보채무", enteredCreditorName: "우리은행",
            assetName: "아파트", amount: 300, financialDebtAmount: 100, mortgageAmount: 100, leaseAmount: 200,
          },
        ],
      } as unknown as InheritanceTaxResult,
      [],
    );
    expect(d.debtRows.map((r) => [r.kindLabel, r.creditorName])).toEqual([
      ["금융채무 (아파트)", "우리은행"],
      ["임대보증금 (아파트)", undefined],
    ]);
  });

  it("화면 — ① ③ 칸", () => {
    const data = buildBuppyo3Data(RESULT, [debt({ debtKind: "shop_lease" })]);
    const deduction = {
      basic: null, child: null, minor: null, elderly: null, disabled: null, lumpSum: 0,
      familyBusiness: 0, farming: 0, spouse: 0, financial: 0, disaster: 0,
      cohabit: 0, ceiling: null, total: 0,
    };
    render(<Buppyo3FormTable data={{ ...data, deduction }} />);
    expect(screen.getByTestId("bp3-가-row-0-kind").textContent).toBe("상가 임대보증금");
    expect(screen.getByTestId("bp3-가-row-0-cname").textContent).toBe("김갑동");
  });
});

/** react-pdf 트리에서 그 글자를 담은 TEXT 요소의 줄바꿈 함수를 찾는다(함수 컴포넌트는 실행해 펼친다). */
function breakerOf(node: ReactNode, text: string): ((word: string) => string[]) | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = breakerOf(child, text);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  const el = node as ReactElement<{ children?: ReactNode; hyphenationCallback?: (w: string) => string[] }>;
  if (typeof el.type === "function") return breakerOf((el.type as (p: unknown) => ReactNode)(el.props), text);
  if (el.props.children === text) return el.props.hyphenationCallback;
  return breakerOf(el.props.children, text);
}

describe("부표3 PDF — ① ③ 칸의 띄어쓰기 없는 긴 글은 칸 안에서 줄바꿈", () => {
  it("직접 입력한 종류와 상호", () => {
    const kindText = "거래처에지급할외상매입대금";
    const name = "GANADAHOLDINGSCORPORATION";
    const bp3 = buildBuppyo3Data(RESULT, [debt({ debtKind: "other", debtKindText: kindText, name })]);
    const deduction = {
      basic: null, child: null, minor: null, elderly: null, disabled: null, lumpSum: 0,
      familyBusiness: 0, farming: 0, spouse: 0, financial: 0, disaster: 0,
      cohabit: 0, ceiling: null, total: 0,
    };
    const tree = <DeductionBesshiPages bp3={{ ...bp3, deduction }} b5={null} b1={null} b2={null} b6_2={null} />;
    for (const value of [kindText, name]) {
      expect(breakerOf(tree, value)?.(value).length).toBeGreaterThan(value.length);
    }
  });
});

describe("⑤ 채무 편집 — 채무 종류 · 채권자 칸", () => {
  const kind = () => screen.queryByTestId("debt-kind") as HTMLSelectElement | null;
  const kindText = () => screen.queryByTestId("debt-kind-text") as HTMLInputElement | null;

  it("사적채무에만 종류 선택이 있고, 값은 네 종류", () => {
    render(<DebtItemEditor item={debt()} heirs={[]} onUpdate={() => {}} />);
    expect([...kind()!.options].map((o) => o.value)).toEqual([
      "", "private_loan", "shop_lease", "house_lease", "other",
    ]);
    expect(kindText()).toBeNull();
    cleanup();
    for (const category of ["financial", "tax", "funeral"] as const) {
      render(<DebtItemEditor item={debt({ category })} heirs={[]} onUpdate={() => {}} />);
      expect(kind()).toBeNull();
      cleanup();
    }
  });

  it("기타를 고르면 글 칸이 뜨고, 다른 종류로 바꾸면 글을 지운다", () => {
    const onUpdate = vi.fn();
    const { rerender } = render(<DebtItemEditor item={debt()} heirs={[]} onUpdate={onUpdate} />);
    fireEvent.change(kind()!, { target: { value: "other" } });
    expect(onUpdate).toHaveBeenLastCalledWith({ debtKind: "other", debtKindText: undefined });
    rerender(<DebtItemEditor item={debt({ debtKind: "other" })} heirs={[]} onUpdate={onUpdate} />);
    fireEvent.change(kindText()!, { target: { value: "미지급금" } });
    expect(onUpdate).toHaveBeenLastCalledWith({ debtKindText: "미지급금" });
    rerender(
      <DebtItemEditor item={debt({ debtKind: "other", debtKindText: "미지급금" })} heirs={[]} onUpdate={onUpdate} />,
    );
    fireEvent.change(kind()!, { target: { value: "shop_lease" } });
    expect(onUpdate).toHaveBeenLastCalledWith({ debtKind: "shop_lease", debtKindText: undefined });
    fireEvent.change(kind()!, { target: { value: "" } });
    expect(onUpdate).toHaveBeenLastCalledWith({ debtKind: undefined, debtKindText: undefined });
  });

  it("이름 칸 — 채무는 「채권자 성명(상호)」, 공과금·장례비는 「채권자·내용」", () => {
    for (const [category, placeholder] of [
      ["financial", "채권자 성명(상호)"],
      ["personal", "채권자 성명(상호)"],
      ["tax", "채권자·내용"],
      ["funeral", "채권자·내용"],
    ] as const) {
      render(<DebtItemEditor item={debt({ category })} heirs={[]} onUpdate={() => {}} />);
      expect(screen.getByPlaceholderText(placeholder)).toBeTruthy();
      // 값이 있어도 칸의 뜻이 보인다 — 채무만 (옛 이력의 「임대보증금」 같은 글을 알아볼 수 있게)
      expect(screen.queryByText("채권자 성명(상호) (부표 3 ③)") !== null).toBe(placeholder === "채권자 성명(상호)");
      cleanup();
    }
  });
});
