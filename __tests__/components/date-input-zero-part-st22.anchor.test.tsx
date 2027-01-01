/**
 * ST-22 — DateInput은 월·일이 0인 없는 날짜를 보내지 않는다
 *
 * 설계: docs/02-design/features/stock-review-medium-G.design.md §7
 */

import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DateInput } from "@/components/ui/date-input";
import { validateStep1 } from "@/lib/calc/stock-transfer-tax-validate";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";

afterEach(cleanup);

/** 부모가 보낸 값을 그대로 돌려주는 실제 사용 형태 */
function setup(initial: string) {
  const emitted: string[] = [];
  function Harness() {
    const [value, setValue] = useState(initial);
    return (
      <DateInput
        value={value}
        onChange={(v) => {
          emitted.push(v);
          setValue(v);
        }}
      />
    );
  }
  render(<Harness />);
  const at = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
  return { emitted, at, type: (label: string, v: string) => fireEvent.change(at(label), { target: { value: v } }) };
}

describe("ST-22 — 없는 날짜 대신 빈 값", () => {
  it("G22-1 월 0 → 07: 빈 값 → 2021-07-02, 입력한 숫자는 그대로", () => {
    const { emitted, at, type } = setup("2021-03-02");
    type("월", "0");
    expect([at("연도").value, at("월").value, at("일").value]).toEqual(["2021", "0", "2"]);
    type("월", "07");
    expect(emitted).toEqual(["", "2021-07-02"]);
  });

  it("G22-2 일 0 → 05: 빈 값 → 2021-03-05", () => {
    const { emitted, at, type } = setup("2021-03-02");
    type("일", "0");
    expect([at("연도").value, at("월").value, at("일").value]).toEqual(["2021", "3", "0"]);
    type("일", "05");
    expect(emitted).toEqual(["", "2021-03-05"]);
  });

  it("G22-3 0에서 멈추면 ⑧이 입력을 요구한다", () => {
    const { emitted, type } = setup("2026-03-05");
    type("월", "0");
    const form = { ...createInitialStockFormData(), marketType: "kosdaq" as const, transferDate: emitted.at(-1)! };
    expect(validateStep1(form).filter((e) => e.field === "transferDate" && e.severity === "error")).toHaveLength(1);
  });

  /** §77 · 비사업용 토지 사업인정고시일 — `저장값 || 양도정보의 고시일`을 보이는 칸 */
  function setupFallback(stored: string, fallback: string) {
    const ref = { stored };
    function Harness() {
      const [value, setValue] = useState(stored);
      return (
        <>
          <DateInput
            value={value || fallback}
            onChange={(v) => {
              ref.stored = v;
              setValue(v);
            }}
          />
          <button type="button">밖</button>
        </>
      );
    }
    render(<Harness />);
    const at = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
    return {
      ref,
      at,
      shown: () => ["연도", "월", "일"].map((l) => at(l).value),
      type: (label: string, v: string) => {
        act(() => at(label).focus());
        fireEvent.change(at(label), { target: { value: v } });
      },
    };
  }

  it("G22-4 대체값이 보이는 칸 — 월 0→07 · 일 0→03이면 2023-07-03이 저장된다", () => {
    const { ref, shown, type } = setupFallback("", "2023-05-10");
    type("월", "0");
    type("월", "07");
    type("일", "0");
    expect(shown()).toEqual(["2023", "07", "0"]);
    type("일", "03");
    expect(ref.stored).toBe("2023-07-03");
  });

  it("G22-5 저장값이 있는 칸 — 월 0→09면 연·일을 지킨 2015-09-20", () => {
    const { ref, shown, type } = setupFallback("2015-11-20", "2023-05-10");
    type("월", "0");
    expect(shown()).toEqual(["2015", "0", "20"]);
    type("월", "09");
    expect(ref.stored).toBe("2015-09-20");
  });

  it("G22-6 0에서 멈추고 벗어나면 실제로 쓰이는 대체값을 보인다", () => {
    const { ref, shown, type } = setupFallback("2015-11-20", "2023-05-10");
    type("월", "0");
    act(() => screen.getByRole("button", { name: "밖" }).focus());
    expect([ref.stored, shown()]).toEqual(["", ["2023", "5", "10"]]);
  });
});
