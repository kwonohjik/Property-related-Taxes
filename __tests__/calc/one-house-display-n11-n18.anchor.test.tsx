/**
 * N-11 · N-16 · N-18 anchor — 1세대1주택 판정의 화면 표시(결론·세액은 바뀌지 않는다).
 *
 * N-11: 두 합가일이면 §156의2⑧(동거봉양)·⑨(혼인)의 연수를 각각 적는다(연혁 — 2018.2.13. · 2024.11.12. 경계).
 * N-16: 0061 합가 상대 쪽 임대를 ⑳ 카드로 넣어도 명부 경로와 같은 주택 수(3채 중 2채)로 센다.
 * N-18: 원본 판정이 바뀐 뒤에는 그 결론을 「넘겨받을 당시」라고 부르지 않고 대조 배지를 달지 않는다.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import { render, cleanup, screen, waitFor } from "@testing-library/react";
import { mergeExemptionYearsLabel } from "@/lib/calc/one-house-era-labels";
import { OneHouseJudgmentProvenanceLine } from "@/components/calc/results/transfer/OneHouseJudgmentProvenanceLine";
import type { CalculationRecord } from "@/lib/storage/types";
import { observeRaw } from "./_one-house-pr3a-judge-route";
import type { RulingCase } from "./one-house-rulings/harness";

const store = new Map<string, CalculationRecord>();
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { get: async (id: string) => store.get(id) ?? null },
}));
beforeEach(() => store.clear());
afterEach(cleanup);

describe("N-11 — 두 합가일의 연수", () => {
  const both = { marriageDate: "2013-01-01", parentalCareMergeDate: "2014-06-01" };
  it("연수가 다르면 둘 다 적는다", () => {
    expect(mergeExemptionYearsLabel({ ...both, transferDate: "2020-06-01" })).toBe("10년(동거봉양 합가)·5년(혼인)");
  });
  it("연수가 같으면 하나만 적는다", () => {
    expect(mergeExemptionYearsLabel({ ...both, transferDate: "2025-06-01" })).toBe("10년");
    expect(mergeExemptionYearsLabel({ ...both, transferDate: "2017-06-01" })).toBe("5년");
  });
});

describe("N-16 — ⑳ 카드 경로의 주택 수", () => {
  it("E0061 — 세대 3채 중 비과세 판정에 2채", async () => {
    const raw = JSON.parse(fs.readFileSync("__tests__/calc/one-house-rulings/cases/E0061.json", "utf8"));
    const r = await observeRaw((Array.isArray(raw) ? raw[0] : raw) as RulingCase);
    expect(r.data.judgment.isExempt).toBe(true);
    expect(r.data.houseCount).toMatchObject({ total: 3, countedForExemption: 2 });
  });
});

describe("N-18 — 원본이 바뀐 뒤의 출처 줄", () => {
  const show = async (inputHash: string) => {
    store.set("rec-1", {
      id: "rec-1", userId: "u1", taxType: "one_house_exemption", title: "판정", inputData: {},
      resultData: { judgment: { isExempt: false, isPartialExempt: false } }, taxLawVersion: "2026-06-01",
      linkedCalculationId: null, clientId: null, inputHash,
      createdAt: "2026-09-21T00:00:00.000Z", updatedAt: "2026-09-21T01:00:00.000Z",
    } as CalculationRecord);
    const form = { sourceJudgmentId: "rec-1", sourceJudgmentInputHash: "h1", importedOneHouseFacts: {} as never, sourceJudgmentMenu: "one_house" as const };
    render(<OneHouseJudgmentProvenanceLine form={form} calcExemption={{ isExempt: true }} />);
    await waitFor(() => expect(screen.getByTestId("provenance-verdict")).toBeTruthy());
    return screen.getByTestId("one-house-judgment-provenance").textContent ?? "";
  };
  it("바뀐 원본 → 「바뀐 뒤 원본 판정 결과」 · 배지 없음", async () => {
    const t = await show("h2");
    expect(t).toContain("바뀐 뒤 원본 판정 결과");
    expect(t).not.toContain("넘겨받을 당시 판정 결과");
    expect(screen.queryByTestId("provenance-verdict-differs")).toBeNull();
  });
  it("[대조] 그대로인 원본 → 종전 라벨 · 배지 있음", async () => {
    expect(await show("h1")).toContain("넘겨받을 당시 판정 결과");
    expect(screen.getByTestId("provenance-verdict-differs")).toBeTruthy();
  });
});
