/**
 * 영리법인 주주 「입력된 상속인」 연결(heirRef)은 상속인이어야 한다 (N-16).
 *
 * 상증법 §2 4호의 상속인 = 민법 §1000·§1001·§1003·§1004의 상속인(상속포기자 포함). 앞 순위가 있으면 형제자매는 상속인이 아니다.
 * 종전에는 화면 선택지만 상속인으로 걸렀고, 저장된 연결은 ⑧·⑫·1단계가 보지 않아 비상속인·삭제한 카드의 지분상당액이 계산됐다.
 *
 * 손계산(2026-08-01, 영리법인에 토지 20억 유증): 과세가액 19.95억 · §24 한도 0 → 산출 19.95억×40% − 1.6억 = 638,000,000
 *   지분상당액 = (638,000,000 − 20억×10%) × 40% = 175,200,000.
 */
import { describe, expect, it } from "vitest";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { collectStepErrors, labelForInheritancePath } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { Heir, InheritanceTaxInput, ShareholderInfo } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-08-01";
const LAND = 2_000_000_000;

const card = (id: string, relation: Heir["relation"], name: string, over: Partial<Heir> = {}): Heir =>
  ({ id, relation, name, birthDate: "1980-01-01", residentNumber: "8001011000000", ...over }) as Heir;
const GAP = card("a", "child", "갑");
const HYUNG = card("b", "sibling", "형", { birthDate: "1950-01-01", residentNumber: "5001011000000" });
const link = (heirRef: string, name: string): ShareholderInfo => ({ id: "s1", relation: "heir", heirRef, name, shareRatio: 0.4 });
const corp = (sh: ShareholderInfo, over: Partial<Heir> = {}): Heir =>
  ({ id: "corp", relation: "corporate", name: "(주)갑", isForProfit: true, shareholders: [sh], ...over }) as Heir;

function input(heirs: Heir[]): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [
      { id: "land", category: "real_estate_land", name: "토지", marketValue: LAND, heirAllocations: [{ heirId: "corp", amount: LAND }] },
    ],
    debtItems: [],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    exemptions: [],
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
    creditInput: { priorGifts: [], isFiledOnTime: true },
  } as unknown as InheritanceTaxInput;
}

const fe8 = (heirs: Heir[]) => validateInheritanceTaxInput(input(heirs));
const server = (heirs: Heir[]) => inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input(heirs))));
const step = (heirs: Heir[]) => collectStepErrors(0, { ...INITIAL_FORM, deathDate: DEATH, heirs });
const sharePayment = (heirs: Heir[]) =>
  calcInheritanceTax(input(heirs)).corporateExemption?.perCorporateBreakdown?.[0]?.shareholderPayments[0]?.paymentAmount;

describe("상속인이 아닌 사람에게 연결한 주주는 ⑧·1단계·⑫가 같은 문구로 막는다", () => {
  const NOT_HEIR = "「(주)갑」의 1번째 주주 「형」은(는) 이 상속의 상속인이 아닙니다(상증법 §2 4호·민법 §1000). ⑦ 구분을 다시 고르거나 이 주주를 삭제하세요.";
  const MISSING = "「(주)갑」의 1번째 주주에 연결한 상속인이 상속인 목록에 없습니다. ⑦ 구분을 다시 고르거나 이 주주를 삭제하세요.";

  it.each([
    ["자녀가 있는데 형에게 연결", [GAP, HYUNG, corp(link("b", "형"))], NOT_HEIR],
    ["연결한 카드를 삭제", [GAP, corp(link("b", "형"))], MISSING],
  ])("%s", (_, heirs, message) => {
    expect(fe8(heirs)).toBe(message);
    expect(step(heirs)).toEqual([message]);
    const z = server(heirs);
    expect(z.success).toBe(false);
    const issue = z.error!.issues.find((i) => i.message === message)!;
    expect(issue.path).toEqual(["heirs", heirs.length - 1, "shareholders", 0, "heirRef"]);
    expect(labelForInheritancePath(issue.path.map(String))).toContain("연결된 상속인");
  });

  it("막는 값의 크기 — 연결만으로 지분상당액 175,200,000이 계산된다(엔진은 지분율만 본다)", () => {
    expect(sharePayment([GAP, HYUNG, corp(link("b", "형"))])).toBe(175_200_000);
  });
});

describe("대조군 — 막지 않는다", () => {
  const renounced = card("c", "child", "병", { isHeir: false, birthDate: "1985-01-01", residentNumber: "8501011000000" });
  const grandchild = card("g", "legatee", "손자", { isGenerationSkipBeneficiary: true, birthDate: "2000-01-01", residentNumber: "0001013000000" });
  const allRenounced = [card("a", "child", "갑", { isHeir: false }), grandchild];

  it.each([
    ["자녀에게 연결", [GAP, corp(link("a", "갑"))]],
    ["선순위가 없어 형이 상속인", [HYUNG, corp(link("b", "형"))]],
    ["상속을 포기한 자녀(§2 4호)", [GAP, renounced, corp(link("c", "병"))]],
    ["자녀 전원 포기 후 상속인이 된 손자녀(수유자 카드)", [...allRenounced, corp(link("g", "손자"))]],
    ["연결 없는 「상속인의 직계비속」 수기 주주", [GAP, HYUNG, corp({ id: "s1", relation: "lineal_descendant_of_heir", name: "형", shareRatio: 0.4 })]],
    ["비영리로 바꾼 법인에 남은 연결(주주 칸이 숨는다)", [GAP, HYUNG, corp(link("b", "형"), { isForProfit: false })]],
  ])("%s", (_, heirs) => {
    expect(fe8(heirs)).toBeNull();
    expect(step(heirs)).toEqual([]);
    const z = server(heirs);
    expect(z.success, z.success ? "" : z.error.issues[0].message).toBe(true);
  });
});
