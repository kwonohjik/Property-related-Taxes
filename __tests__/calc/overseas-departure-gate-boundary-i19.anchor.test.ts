/**
 * 2026-11 리뷰 I-19 — §154①2호 나·다목 「출국일 현재 1주택」 요건 시행(대통령령 제20618호 · 2008.2.22.) 경계 당일 ⑧ 단언.
 * ⑧과 엔진(`transfer-tax-exemption-holding.ts`)은 `data/overseas-departure-one-house-era.ts`의 상수 하나를 쓴다 — 여기서는 그 경계 값을 고정한다.
 */
import { describe, it, expect } from "vitest";
import { collectExemptionProvisoErrors } from "@/lib/calc/exemption-proviso-validate";

const asks = (transferDate: string) =>
  collectExemptionProvisoErrors({ reason: "overseas_migration", departureDate: "2007-06-01", transferDate, departureOnlyHouse: "" }).some((e) =>
    e.includes("출국일 현재 이 주택 1채만 보유했는지"),
  );

describe("I-19 출국일 현재 1주택 — ⑧ 경계", () => {
  it("2008-02-22 양도부터 묻는다 · 전날은 묻지 않는다", () => {
    expect(asks("2008-02-21")).toBe(false);
    expect(asks("2008-02-22")).toBe(true);
  });
});
