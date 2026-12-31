/**
 * 상속세 신고서 본체 리뷰 docs/review/inheritance-filing-form-2026-12
 *
 * - N-15: ⑤ 피상속인과의 관계 — 비영리법인이 「영리법인」, 대습상속인이 「기타」로 나오던 것.
 *         서식에 정확한 표기가 없어 입력된 사실만 적는다(확인 필요).
 * - N-65: ② 작성방법 1 「외국인은 외국인등록번호(외국인등록번호가 없는 경우 여권번호)를 적습니다」.
 *         여권번호는 ⑧·⑫에서 받고, 그 숫자로 생년월일·성별을 만들지 않는다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { buildBuppyo2Data } from "@/lib/calc/besshi-buppyo-2-data";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { parseResidentNumber } from "@/lib/calc/resident-number";
import { residentNumberEditPatch, withResidentNumberIdentity } from "@/lib/calc/heir-birth-date";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-03-10";

const land = (value: number, to?: string): EstateItem =>
  ({
    id: `land-${to ?? "all"}`,
    category: "real_estate_land",
    name: "토지",
    marketValue: value,
    ...(to ? { heirAllocations: [{ heirId: to, amount: value }] } : {}),
  }) as EstateItem;

function input(heirs: Heir[], estateItems: EstateItem[]): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, deathDate: DEATH },
    creditInput: { priorGifts: [], isFiledOnTime: true },
  } as InheritanceTaxInput;
}
const form9 = (i: InheritanceTaxInput) =>
  buildFilingForm9Data(calcInheritanceTax(i), i.heirs!, i.deathDate);

const substitute = (
  forRelation: "child" | "sibling",
  role: "spouse" | "descendant",
): Heir => ({
  id: "sub",
  relation: "other",
  name: "대습인",
  birthDate: "1995-01-01",
  isHeir: false,
  substituteGroupId: "g1",
  substituteForRelation: forRelation,
  substituteRole: role,
});

describe("N-15 — ⑤ 관계는 입력한 사실대로 적는다", () => {
  it("비영리법인 신고인은 「비영리법인」", () => {
    const heirs: Heir[] = [
      { id: "np", relation: "corporate", name: "장학재단", isForProfit: false, isHeir: false },
    ];
    const d = form9(input(heirs, [land(2_000_000_000, "np")]));
    expect(d.declarant).toMatchObject({ name: "장학재단", relationLabel: "비영리법인" });
  });

  it.each([
    ["child", "descendant", "대습상속인(자녀의 직계비속)"],
    ["child", "spouse", "대습상속인(자녀의 배우자)"],
    ["sibling", "descendant", "대습상속인(형제자매의 직계비속)"],
    ["sibling", "spouse", "대습상속인(형제자매의 배우자)"],
  ] as const)("대습상속인 %s·%s", (forRelation, role, expected) => {
    const heirs = [substitute(forRelation, role)];
    const d = form9(input(heirs, [land(2_000_000_000, "sub")]));
    expect(d.declarant).toMatchObject({ name: "대습인", relationLabel: expected });
  });

  it("대습이 아닌 「기타」는 그대로 「기타」", () => {
    const heirs: Heir[] = [{ id: "o", relation: "other", name: "친족", birthDate: "1980-01-01", isHeir: true }];
    const d = form9(input(heirs, [land(2_000_000_000, "o")]));
    expect(d.declarant?.relationLabel).toBe("기타");
  });

  it("부표 2 ① 관계도 같은 표기", () => {
    const heirs = [substitute("child", "descendant")];
    const i = input(heirs, [land(2_000_000_000, "sub")]);
    const sheets = buildBuppyo2Data(calcInheritanceTax(i), heirs, i.estateItems, [], [], DEATH);
    expect(sheets[0]?.sectionA.relation).toBe("대습상속인(자녀의 직계비속)");
  });
});

/** 영문 뒤 숫자가 날짜로 읽히는 여권번호(010111… → 2001-01-11) */
const PASSPORT = "M01011134";
const foreignSon = (over: Partial<Heir> = {}): Heir => ({
  id: "son",
  relation: "child",
  name: "외국인자녀",
  residentNumber: PASSPORT,
  isHeir: true,
  ...over,
});
const passportInput = (heir: Heir) => input([heir], [land(2_000_000_000, "son")]);
const zod = (i: InheritanceTaxInput) => inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(i)));

describe("N-65 — ② 외국인 여권번호", () => {
  it.each([PASSPORT, "M123A4567", "12345678A"])("여권번호 %s에서는 생년월일·성별을 만들지 않는다", (no) => {
    expect(parseResidentNumber(no)).toBeNull();
  });

  it.each(["100501-3XXXXXX", "1005013XXXXXX", "100501-3xxxxxx", "100501-3******"])(
    "뒷자리를 가린 주민등록번호 %s는 종전대로 읽는다",
    (masked) => {
      expect(parseResidentNumber(masked)).toEqual({ birthDate: "2010-05-01", gender: "male" });
    },
  );

  it("저장 정규화·route가 직접 입력한 생년월일·성별을 덮어쓰지 않는다", () => {
    const heir = foreignSon({ birthDate: "1970-05-05", gender: "female" });
    expect(withResidentNumberIdentity(heir)).toBe(heir);
    expect(residentNumberEditPatch(undefined, PASSPORT)).toEqual({ residentNumber: PASSPORT });
  });

  it("생년월일을 직접 넣으면 ⑧·⑫를 통과하고 ②에 그대로 찍힌다", () => {
    const i = passportInput(foreignSon({ birthDate: "1970-05-05" }));
    expect(validateInheritanceTaxInput(i)).toBeNull();
    expect(zod(i).success).toBe(true);
    expect(form9(i).declarant?.residentNumber).toBe(PASSPORT);
  });

  it("생년월일이 없으면 ⑧·⑫가 생년월일을 요구한다", () => {
    const i = passportInput(foreignSon());
    expect(validateInheritanceTaxInput(i)).toBe(
      "외국인자녀의 생년월일을 직접 입력하세요. (여권번호에서는 생년월일을 알 수 없습니다)",
    );
    const z = zod(i);
    expect(z.success).toBe(false);
    expect(z.error?.issues.map((x) => x.path.join("."))).toContain("heirs.0.birthDate");
  });

  it.each([
    ["자릿수가 모자란 주민등록번호", "800101-100000"],
    ["0 대신 영문 O를 친 주민등록번호", "8O0101-1000000"],
    ["하이픈 없는 13자 영문 혼용", "8O01011000000"],
  ])("%s는 종전처럼 막는다", (_name, residentNumber) => {
    const i = passportInput(foreignSon({ residentNumber, birthDate: "1980-01-01" }));
    expect(validateInheritanceTaxInput(i)).toContain("주민등록번호 형식이 올바르지 않습니다");
  });
});
