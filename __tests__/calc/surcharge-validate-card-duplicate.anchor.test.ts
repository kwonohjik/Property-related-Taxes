/**
 * anchor(⑧) — 중과 메뉴 ② 보유 주택·권리: 카드 임대주택 × 명부 안내 문장 (MHS2612-MS-45 · 계획 P-05 §3.5 · §5.5).
 *
 * 기존 이중 계상 경고(1주택 메뉴 · 중과 메뉴 공통)는 그대로 두고, 중과 메뉴에는 「중과 판정은 카드의 임대주택도 센다」 문장을 더한다.
 * 조건 = 시나리오 A. P-05-b가 O-41 기본안(R5 — 1세대 아님도 카드 호를 넣음)을 채택해 1세대 조건은 붙이지 않는다.
 * 시나리오 B: 1세대 OFF는 R5(시나리오를 보지 않음)가 카드 호를 넣으므로 문장이 있다(MHS2612-MS-45 보완). 1세대 ON·B는 성립이면 넣지 않고 불성립이면 넣는데(R1)
 * ⑧은 정적이라 성립 여부를 모른다 — 현행(문장 없음) 유지, 사용자 결정 대기.
 */
import { describe, it, expect } from "vitest";
import { validateStepByIndex } from "@/lib/calc/one-house-exemption-validate";
import { validateSurchargeStepByIndex } from "@/lib/calc/multi-house-surcharge-validate";
import { rosterCountsRentalUnits } from "@/lib/tax-engine/transfer-tax-rental-housing-judge";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { makeHouse } from "./one-house-rulings/harness";

const SENTENCE = "다주택 중과 판정은 카드의 임대주택도 판정 대상 주택에 넣습니다";
const OLD = "특례로 선언한 임대주택은 위 「보유 주택」 명부에 다시 넣지 마세요";

function mk(o: { scenario?: "A" | "B"; oneHousehold?: boolean; houses?: number; markedRental?: boolean } = {}): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  const houses = Array.from({ length: o.houses ?? 1 }, (_, i) =>
    makeHouse(`h${i + 1}`, { acquisitionDate: "2016-01-01", regionCode: "1168010100", officialPrice: "300000000", isLongTermRental: o.markedRental === true && i === 0 }),
  );
  return {
    ...f,
    isOneHousehold: o.oneHousehold ?? true,
    transferDate: "2021-06-01",
    houses,
    assets: [
      {
        ...f.assets[0],
        assetKind: "housing",
        rentalHousingException: { applyException: true, scenario: o.scenario ?? "A", rentalUnits: [{ unitId: "u1" }], priorRentalExemptionHistory: "none" },
      },
    ],
  } as unknown as OneHouseJudgmentFormData;
}
const msgs = (f: OneHouseJudgmentFormData, menu: "surcharge" | "one_house") =>
  (menu === "surcharge" ? validateSurchargeStepByIndex(f, 2) : validateStepByIndex(f, 2, "one_house")).filter((e) => e.severity === "warning").map((e) => e.message);

describe("MHS2612-MS-45 ⑧ 중과 메뉴 카드 임대주택 문장", () => {
  it("[V8a] 명부 ≥ 1행 + 카드 ≥ 1호 · 시나리오 A — 기존 문장 + 중과 문장(warning)", () => {
    const m = msgs(mk(), "surcharge");
    expect(m.some((s) => s.includes(OLD))).toBe(true);
    expect(m.some((s) => s.includes(SENTENCE))).toBe(true);
  });
  it("[V8b] 같은 폼 1주택 메뉴 — 기존 문장만(불변)", () => {
    const m = msgs(mk(), "one_house");
    expect(m.some((s) => s.includes(OLD))).toBe(true);
    expect(m.some((s) => s.includes(SENTENCE))).toBe(false);
  });
  it("[V8c] 시나리오 B · 1세대 ON — 중과 문장 없음(B 성립 여부를 ⑧이 정적으로 모른다 · 현행 유지)", () => {
    const m = msgs(mk({ scenario: "B" }), "surcharge");
    expect(m.some((s) => s.includes(OLD))).toBe(true);
    expect(m.some((s) => s.includes(SENTENCE))).toBe(false);
  });
  it("[V8c2] 시나리오 B · 1세대 OFF — 문장이 있다(R5는 시나리오를 보지 않는다 · O-41 A·B 모두)", () => {
    expect(msgs(mk({ scenario: "B", oneHousehold: false }), "surcharge").some((s) => s.includes(SENTENCE))).toBe(true);
    expect(msgs(mk({ scenario: "B", oneHousehold: false }), "one_house").some((s) => s.includes(SENTENCE))).toBe(false);
  });
  it("[V8d] 1세대 OFF도 문장이 있다 — O-41 R5 채택(P-05-b)으로 1세대 아님도 카드 호를 넣는다", () => {
    expect(msgs(mk({ oneHousehold: false }), "surcharge").some((s) => s.includes(SENTENCE))).toBe(true);
  });
  it("[V8e] 명부 0행이면 기존 경고 조건이 서지 않아 문장도 없다", () => {
    const m = msgs(mk({ houses: 0 }), "surcharge");
    expect(m.some((s) => s.includes(SENTENCE))).toBe(false);
  });
  it("[x-6] 문장이 설명하는 술어 rosterCountsRentalUnits — 표시 행이 하나라도 있으면 참(카드 대신 표시 행만 센다) · 없으면 거짓(카드를 더한다)", () => {
    const row = (id: string, isLongTermRental: boolean) => ({ id, isLongTermRental }) as never;
    expect(rosterCountsRentalUnits({ houses: [row("a", false), row("b", false)], sellingHouseId: "selling" })).toBe(false);
    expect(rosterCountsRentalUnits({ houses: [row("a", false), row("b", true)], sellingHouseId: "selling" })).toBe(true);
    const s = msgs(mk(), "surcharge").find((x) => x.includes(SENTENCE))!;
    expect(s).toContain("「장기임대 등록주택」으로 표시한 행이 하나라도 있으면 카드 대신 표시한 행만 셉니다");
    expect(s).toContain("카드의 나머지 임대주택은 더하지 않습니다");
  });
});
