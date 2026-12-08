/**
 * anchor — ⑧ 양도 주택 공동상속 지위 미답 차단 (MHS2612-COINH · 계획서 §7.3 U6 · O-1 (a))
 *
 * 계산기(`collectStep1Issues`)와 다주택 중과 판정 메뉴(`validateAllSurchargeSteps`)가 같은 leaf를 쓴다.
 * 격자: 노출 술어(`sellingCoInheritedVisible`) ≡ ⑧ 게이트 — 칸이 보일 때만 막고 숨은 값은 막지 않는다(막다른 길 방지).
 * ⑧ 통과 ⇒ ⑫ 통과: 3지선다 세 값 모두 route 200(`co-inherited-self-screen-route.anchor.test.ts` S-R1·R4·R5).
 */
import { describe, it, expect } from "vitest";
import { collectSellingCoInheritedIssues, sellingCoInheritedVisible } from "@/lib/calc/selling-co-inherited";
import { collectStep1Issues } from "@/lib/calc/transfer-tax-validate-step1";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { makeHouse } from "../../calc/one-house-rulings/harness";

type Se = NonNullable<TransferFormData["sellingHouseExclusion"]>;
const FIELD = "sellingHouseExclusion.coInheritedShareAnswer";
const GANGNAM = "1168010100";

function calcForm(opts: { cause?: "inheritance" | "purchase"; nonHeir?: boolean; others?: number; se?: Se }): TransferFormData {
  const f = createDefaultTransferFormData();
  f.assets[0] = {
    ...f.assets[0],
    assetKind: "housing",
    acquisitionCause: opts.cause ?? "inheritance",
    acquisitionDate: "2015-01-01",
    inheritanceDate: "2015-01-01",
    nonHeirBequest: opts.nonHeir,
    regionCode: GANGNAM,
  };
  const others = opts.others ?? 1;
  return Object.assign(f, {
    transferDate: "2026-09-18",
    householdHousingCount: String(others + 1),
    houses: Array.from({ length: others }, (_, i) => makeHouse(`h${i}`, { acquisitionDate: "2018-01-01", regionCode: GANGNAM, officialPrice: "300000000" })),
    sellingHouseExclusion: opts.se,
  });
}

describe("⑧ 노출 ≡ 게이트 격자", () => {
  const ON_NO_ANSWER: Se = { isCoInherited: true };
  const cases: { name: string; form: TransferFormData; blocks: boolean }[] = [
    { name: "보임 · ON · 미답 → 차단", form: calcForm({ se: ON_NO_ANSWER }), blocks: true },
    { name: "보임 · ON · minor → 통과", form: calcForm({ se: { isCoInherited: true, coInheritedShareAnswer: "minor" } }), blocks: false },
    { name: "보임 · ON · owner → 통과", form: calcForm({ se: { isCoInherited: true, coInheritedShareAnswer: "owner" } }), blocks: false },
    { name: "보임 · ON · 모름 → 통과(응답이다)", form: calcForm({ se: { isCoInherited: true, coInheritedShareAnswer: "unknown" } }), blocks: false },
    { name: "보임 · OFF → 통과(칸을 켜지 않으면 묻지 않는다)", form: calcForm({ se: undefined }), blocks: false },
    { name: "숨음(매매 취득) · ON 미답 값 남음 → 통과", form: calcForm({ cause: "purchase", se: ON_NO_ANSWER }), blocks: false },
    { name: "숨음(수유자) · ON 미답 → 통과", form: calcForm({ nonHeir: true, se: ON_NO_ANSWER }), blocks: false },
    { name: "숨음(주택 수 1) · ON 미답 → 통과", form: calcForm({ others: 0, se: ON_NO_ANSWER }), blocks: false },
  ];
  for (const c of cases) {
    it(c.name, () => {
      const issues = collectSellingCoInheritedIssues(c.form);
      expect(issues.length > 0).toBe(c.blocks);
      // 노출 ≡ 게이트 — 차단은 칸이 보일 때만 일어난다
      if (c.blocks) expect(sellingCoInheritedVisible(c.form)).toBe(true);
    });
  }
});

describe("계산기·판정 메뉴 ⑧이 같은 leaf를 쓴다", () => {
  it("계산기 collectStep1Issues — 미답이면 field 앵커로 차단", () => {
    const issues = collectStep1Issues(calcForm({ se: { isCoInherited: true } }));
    expect(issues.filter((i) => i.field === FIELD)).toHaveLength(1);
    expect(collectStep1Issues(calcForm({ se: { isCoInherited: true, coInheritedShareAnswer: "minor" } })).some((i) => i.field === FIELD)).toBe(false);
  });

  it("판정 메뉴 validateAllSurchargeSteps — 미답이면 차단 · 답하면 통과 · 입주권 양도면 묻지 않는다", () => {
    const f = createInitialOneHouseJudgmentForm();
    const menu = (over: Partial<OneHouseJudgmentFormData>): OneHouseJudgmentFormData =>
      ({
        ...f,
        isOneHousehold: true,
        transferDate: "2026-09-18",
        assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", acquisitionCause: "inheritance", inheritanceDate: "2015-01-01", decedentAcquisitionDate: "2014-12-31", regionCode: GANGNAM }],
        houses: [makeHouse("h1", { acquisitionDate: "2018-01-01", regionCode: GANGNAM, officialPrice: "300000000" })],
        ...over,
      }) as OneHouseJudgmentFormData;
    const hasErr = (form: OneHouseJudgmentFormData) => validateAllSurchargeSteps(form).some((e) => e.field === FIELD);
    expect(hasErr(menu({ sellingHouseExclusion: { isCoInherited: true } }))).toBe(true);
    expect(hasErr(menu({ sellingHouseExclusion: { isCoInherited: true, coInheritedShareAnswer: "unknown" } }))).toBe(false);
    expect(hasErr(menu({ sellingHouseExclusion: undefined }))).toBe(false);
    const rightSale = menu({ sellingHouseExclusion: { isCoInherited: true } });
    rightSale.assets[0] = { ...rightSale.assets[0], assetKind: "right_to_move_in" };
    expect(hasErr(rightSale)).toBe(false);
  });
});
