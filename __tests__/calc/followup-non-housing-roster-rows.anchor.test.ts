/**
 * anchor — 다주택 중과 리뷰 후속: 주택 계열이 아닌 자산 양도에서 명부에 남은 행은 요청에 실리지 않으므로, 행의 중과 축 · 사실 답을 ⑧이 요구하지 않는다.
 *
 * ④ `buildHousesPayload`는 주택 계열(`isHousingLike`)이 아니면 명부를 싣지 않는데, 계산기 ⑧은 자산 종류와 무관하게 막았다(⑧⊋⑫).
 * 취득일 · 기준시가 필수 검사는 그대로 둔다.
 */
import { describe, it, expect } from "vitest";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { mkForm, row } from "../api/_helpers/sr1225-card-only-forms";
import type { Obj } from "../api/_helpers/sr1225-card-only-forms";

const ROWS: [string, Obj, Obj, RegExp][] = [
  ["유형 없는 장기임대", { isLongTermRental: true, rentalRegistrationType: "registered", businessRegistrationDate: "2018-01-01", rentalRegistrationDate: "2018-01-01", rentalStartDate: "2018-01-01" }, {}, /장기임대주택 유형/],
  ["장기임대 가목 · 임대개시 공시가격 없음", { isLongTermRental: true, rentalType: "A", businessRegistrationDate: "2018-01-01", rentalRegistrationDate: "2018-01-01", rentalStartDate: "2018-01-01" }, {}, /임대개시 당시 공시가격/],
  ["상속주택 · 상속개시일 없음", { isInherited: true, inheritedDate: "" }, {}, /상속개시일/],
  ["혼인 전 보유자 미선택", {}, { marriageDate: "2023-01-01" }, /혼인 전 보유자/],
];

const rowIssues = (f: ReturnType<typeof mkForm>) =>
  [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f)).map((i) => i.message).filter((m) => m.startsWith("보유 주택"));
const formOf = (kind: string, over: Obj, form: Obj, asset: Obj = {}) => mkForm({ houses: [row("h1", over)], form, asset: { assetKind: kind, ...asset } });

describe.each(ROWS)("명부 행 — %s", (_l, over, form, message) => {
  it.each(["land", "building", "general_building", "commercial_building"])("%s 양도는 막지 않고 본문에 명부가 없다", (kind) => {
    const f = formOf(kind, over, form);
    expect(rowIssues(f)).toEqual([]);
    expect((buildTransferTaxRequestBody(f) as { houses?: unknown }).houses).toBeUndefined();
  });
  it.each(["housing", "right_to_move_in", "presale_right"])("대조 — %s 양도는 그대로 막는다", (kind) => {
    const f = formOf(kind, over, form);
    expect(rowIssues(f).join()).toMatch(message);
    expect((buildTransferTaxRequestBody(f) as { houses?: unknown[] }).houses).toHaveLength(2);
  });
});

describe("대조", () => {
  it("첫 자산이 토지여도 함께 양도하는 주택이 있으면 명부가 실리므로 막는다", () => {
    const base = mkForm({ houses: [row("h1", { isInherited: true, inheritedDate: "" })] });
    const house = base.assets[0];
    const land = { ...house, assetId: "land", assetKind: "land" as const };
    const f = { ...base, assets: [land, house], assetSplitMode: "companion" as const };
    expect(rowIssues(f).join()).toMatch(/상속개시일/);
  });
  it("토지 양도에서도 취득일 · 필요한 기준시가는 종전대로 요구한다", () => {
    expect(rowIssues(formOf("land", { acquisitionDate: "" }, {})).join()).toMatch(/취득일을 입력하세요/);
    expect(rowIssues(formOf("land", { officialPrice: "", region: "non_capital", regionCode: "4711010100" }, {})).join()).toMatch(/기준시가/);
  });
});
