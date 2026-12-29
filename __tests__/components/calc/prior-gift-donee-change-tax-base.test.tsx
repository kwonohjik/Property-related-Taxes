/**
 * 상속세 사전증여 — 수증자를 바꿔 §53 관계가 달라지면, 이력 링크가 없는 행의 과세표준은 「자동 도출」로 되돌린다
 * (A4. 관계를 직접 고치는 경로·가액 수정과 같은 규칙 — 결정 K4-1). 이력 링크가 있는 행은 과세표준·기납부가 이력의 한 짝이라
 * 영리법인 ↔ 일반 수증자 전환이 아니면 그대로 둔다(결정 1-1: 수증자 선택은 수정이 아니다).
 *
 * 두 경로가 같은 규칙이다 — 행 편집기 「수증자」 선택(GiftRowEditor `handleDoneeSelect`)과 1단계 상속인 관계 변경
 * (`syncPriorGiftsToHeirs`).
 *
 * 손계산(개시 2026-06-01, 배우자·자녀, 부 2020-06-01 현금 3억, 토지 30억):
 *   과세가액 30억 − 장례비 500만 + 3억 = 32.95억. 수증자가 배우자이면 증여세 과세표준 0(§53 6억)
 *   → 배우자공제 (30억+3억)×3/5 = 19.8억, 과세표준 32.95 − 5 − 19.8 = 8.15억, 산출 184,500,000, 신고세액공제 3% 후 178,965,000.
 *   옛 과세표준 2.5억이 남으면 배우자공제 17.3억 → 과세표준 10.65억 → 258,020,000.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { useState } from "react";

const listMock = vi.fn();
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: (...a: unknown[]) => listMock(...a) },
}));

import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { changeHeirRelation } from "@/components/calc/HeirEditor";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { normalizeInheritancePriorGifts } from "@/lib/calc/prior-gift-auto-tax";
import { candidateToPriorGift } from "@/lib/calc/prior-gift-lookup";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup-inheritance";
import { syncPriorGiftsToHeirs } from "@/lib/calc/prior-gift-heir-sync";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { CalculationRecord } from "@/lib/storage/types";
import type { EstateItem, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
beforeEach(() => listMock.mockReset());

const EOK = 100_000_000;
const DEATH = "2026-06-01";

const cash = (id: string, v: number): EstateItem => ({ id, category: "cash", name: id, marketValue: v }) as EstateItem;
const gform = (date: string, v: number, priors: PriorGift[] = []): FormState =>
  ({ ...INITIAL_FORM, giftDate: date, donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: [cash(`g${date}`, v)], priorGifts: priors }) as FormState;
function rec(id: string, form: FormState): CalculationRecord {
  const result = calcGiftTax(buildGiftTaxInput(form));
  return {
    id, userId: "local", taxType: "gift", clientId: null, title: id, taxLawVersion: "", linkedCalculationId: null,
    createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
    inputData: JSON.parse(JSON.stringify(form)), resultData: JSON.parse(JSON.stringify(result)),
  } as unknown as CalculationRecord;
}

/** 단건 이력: 부 2020-06-01 현금 3억 */
const R1 = rec("R1", gform("2020-06-01", 3 * EOK));
/** 2회차 이력: 부 2016-06-01 1억 → 2020-06-01 2억 */
const r0rows = filterPriorGiftCandidates([rec("R0", gform("2016-06-01", 1 * EOK))], "2020-06-01", null, [], "father")
  .candidates.flatMap((c) => candidateToPriorGifts(c));
const R2 = rec("R2", gform("2020-06-01", 2 * EOK, r0rows));

const heir = (id: string, relation: string, name: string, birthDate: string) =>
  ({ id, relation, name, birthDate, residentNumber: `${birthDate.slice(2).replace(/-/g, "")}1000000` }) as unknown as Heir;
const SPOUSE = heir("sp", "spouse", "배우자", "1960-01-01");
const CHILD = heir("h1", "child", "자녀", "1990-01-01");
const CHILD2 = heir("h2", "child", "차남", "1992-01-01");
const CORP = { id: "h2", relation: "corporate", name: "갑법인" } as unknown as Heir;

/** 이력 R1을 불러와 수증자를 자녀 h1로 둔 행 */
const linked = {
  ...candidateToPriorGift(filterInheritancePriorGiftCandidates([R1], DEATH, [], "male").candidates[0], { forInheritance: true }),
  doneeId: "h1",
  beneficiaryType: "heir",
  isHeir: true,
} as PriorGift;
const unlinked = { ...linked, sourceCalculationId: undefined } as PriorGift;

function Harness({ initial, heirs, onChange }: { initial: PriorGift[]; heirs: Heir[]; onChange: (g: PriorGift[]) => void }) {
  const [gifts, setGifts] = useState<PriorGift[]>(initial);
  return (
    <PriorGiftInput
      gifts={gifts}
      onChange={(g) => { onChange(g); setGifts(g); }}
      mode="inheritance"
      heirs={heirs}
      currentDeathDate={DEATH}
      currentGiftDate="2024-06-01"
      currentDonor="father"
    />
  );
}

async function selectDonee(row: PriorGift, heirs: Heir[], heirId: string): Promise<PriorGift> {
  const onChange = vi.fn();
  render(<Harness initial={[row]} heirs={heirs} onChange={onChange} />);
  fireEvent.click(screen.getByTestId("prior-gift-table-row-0"));
  const dialog = await screen.findByTestId("prior-gift-edit-dialog");
  fireEvent.change(within(dialog).getByTestId("gift-donee-select"), { target: { value: heirId } });
  return (onChange.mock.calls.at(-1)![0] as PriorGift[])[0];
}

/** 운영 경로 결정세액 — ⑧·⑫가 막으면 그 문구를 돌려준다. 배우자 실제 상속액 = 토지 전액. */
function finalTax(rows: PriorGift[], land: number, heirs: Heir[]): number | string {
  const gifts = normalizeInheritancePriorGifts(rows);
  const input = JSON.parse(JSON.stringify({
    decedentType: "resident", deathDate: DEATH, estateItems: [{ id: "land", category: "real_estate_land", name: "토지", marketValue: land }],
    debtItems: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [],
    preGiftsWithin10Years: gifts, heirs,
    deductionInput: { heirs, spouseActualAmount: land, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  })) as InheritanceTaxInput;
  const v8 = validateInheritanceTaxInput(input);
  if (v8) return `⑧ ${v8}`;
  const z = inheritanceTaxInputSchema.safeParse(input);
  if (!z.success) return `⑫ ${z.error.issues[0].message}`;
  return calcInheritanceTax(input).finalTax;
}

const AUTO = { priorGiftTaxBaseInputMode: "auto", giftTaxBase: undefined };
const HEIRS = [SPOUSE, CHILD];
const taxes = (row: PriorGift, heirs: Heir[] = HEIRS) => [finalTax([row], 30 * EOK, heirs), finalTax([row], 20 * EOK, heirs)];

describe("[A4-1] 행 편집기 「수증자」 — 자녀 → 배우자", () => {
  it("시료: 이력 행 = 과세표준 2.5억·기납부 4천만(자녀)", () => {
    expect(linked).toMatchObject({ sourceCalculationId: "R1", giftTaxBase: 2.5 * EOK, giftTaxPaid: 40_000_000, doneeRelation: "lineal_descendant" });
    // 자녀 수증: 산출 184,500,000 − 40,000,000 → ×97% · (20억) 73,000,000 − 40,000,000 → ×97%
    expect(taxes(linked)).toEqual([140_165_000, 32_010_000]);
  });

  it("링크 없는 행: 과세표준 자동 도출 · 기납부 0 · 결정세액 178,965,000 / 70,810,000", async () => {
    const row = await selectDonee(unlinked, HEIRS, "sp");
    expect(row).toMatchObject({ ...AUTO, doneeRelation: "spouse", giftTaxPaid: 0 });
    expect(taxes(row)).toEqual([178_965_000, 70_810_000]);
  });

  it("직접 친 기납부 4천만은 지키고 과세표준만 비운다", async () => {
    const row = await selectDonee({ ...unlinked, priorGiftTaxSource: "manual" }, HEIRS, "sp");
    expect(row).toMatchObject({ ...AUTO, giftTaxPaid: 40_000_000 });
    expect(taxes(row)).toEqual([178_965_000, 70_810_000]);
  });

  it("「직접 입력」 모드 과세표준은 유지", async () => {
    const row = await selectDonee({ ...unlinked, priorGiftTaxBaseInputMode: "manual" }, HEIRS, "sp");
    expect(row).toMatchObject({ priorGiftTaxBaseInputMode: "manual", giftTaxBase: 2.5 * EOK });
  });

  it("이력 링크가 있는 행은 과세표준·기납부·링크 그대로", async () => {
    const row = await selectDonee(linked, HEIRS, "sp");
    expect(row).toMatchObject({ sourceCalculationId: "R1", giftTaxBase: 2.5 * EOK, giftTaxPaid: 40_000_000, doneeRelation: "spouse" });
    expect(row.priorGiftTaxBaseInputMode).toBeUndefined();
    // 배우자 수증 + 과세표준 2.5억: (30억) 266,000,000 − 40,000,000 → ×97%
    expect(taxes(row)).toEqual([219_220_000, 96_515_000]);
  });

  it("관계가 같은 수증자 변경(자녀 → 다른 자녀)은 그대로", async () => {
    const row = await selectDonee(unlinked, [SPOUSE, CHILD, CHILD2], "h2");
    expect(row).toMatchObject({ doneeId: "h2", giftTaxBase: 2.5 * EOK, giftTaxPaid: 40_000_000 });
    expect(row.priorGiftTaxBaseInputMode).toBeUndefined();
  });

  it("이력 링크가 있어도 영리법인 → 자녀 전환이면 과세표준을 비운다", async () => {
    const corpRow = { ...corporateRow(), doneeId: "h2" } as PriorGift;
    const row = await selectDonee(corpRow, [SPOUSE, CHILD, CORP], "h1");
    expect(row.beneficiaryType).toBe("heir");
    expect(row.giftTaxBase).toBeUndefined();
  });
});

describe("[A4-2] 1단계 상속인 관계 변경 — 같은 규칙", () => {
  const toSpouse = [changeHeirRelation(CHILD, "spouse"), CHILD2];
  const sync = (row: PriorGift) => syncPriorGiftsToHeirs([row], toSpouse, [CHILD, CHILD2])[0];

  it("링크 없는 행: 과세표준 자동 도출 · 결정세액 178,965,000 / 70,810,000", () => {
    const row = sync(unlinked);
    expect(row).toMatchObject({ ...AUTO, doneeRelation: "spouse", giftTaxPaid: 0 });
    expect(taxes(row, toSpouse)).toEqual([178_965_000, 70_810_000]);
  });

  it("이력 링크가 있는 행은 과세표준·기납부 그대로", () => {
    expect(sync(linked)).toMatchObject({ sourceCalculationId: "R1", giftTaxBase: 2.5 * EOK, giftTaxPaid: 40_000_000 });
  });
});

/** 2회차 이력을 영리법인 사전증여로 불러온 행 — 과세표준은 합산 ⑤ 2.5억, 가액은 2억 */
function corporateRow(): PriorGift {
  const candidate = filterInheritancePriorGiftCandidates([R2], DEATH, [], "male").candidates[0];
  return candidateToPriorGift(candidate, { asCorporate: true });
}

describe("[A4-2] 영리법인 카드의 관계를 자녀로 바꾼다 — 법인 행의 과세표준은 링크가 있어도 비운다", () => {
  const card = changeHeirRelation(CORP, "child");
  const after = [SPOUSE, CHILD, { ...card, birthDate: "1992-01-01", residentNumber: "9201011000000" } as Heir];

  it.each([
    ["링크 있음", {}],
    ["링크 없음", { sourceCalculationId: undefined }],
  ])("%s: 과세표준 자동 도출 · ⑧ 통과 · 토지 30억 338,945,714", (_name, patch) => {
    const before = { ...corporateRow(), ...patch, doneeId: "h2" } as PriorGift;
    expect(before).toMatchObject({ beneficiaryType: "corporate", giftAmount: 2 * EOK, giftTaxBase: 2.5 * EOK });
    const row = syncPriorGiftsToHeirs([before], after, [SPOUSE, CHILD, CORP])[0];
    expect(row).toMatchObject({ ...AUTO, beneficiaryType: "heir", doneeRelation: "lineal_descendant", giftTaxPaid: 20_000_000 });
    // 손계산: 배우자공제 32억×3/7 · 산출 369,428,571 − 증여세액공제 20,000,000 − 신고세액공제 10,482,857
    expect(finalTax([row], 30 * EOK, after)).toBe(338_945_714);
  });

  // 관계를 아직 고르지 않은 수유자는 §53 관계가 법인과 똑같이 「없음」이다 — 관계 비교만으로는 전환이 보이지 않는다.
  // 남겨 두면 관계를 고른 뒤에는 「이력 행 · 전환 아님」이 되어 가액 2억보다 큰 과세표준 2.5억이 계속 남는다.
  it("관계 미입력 수유자로 바꿔도 비운다 — 관계를 고른 뒤에도 남지 않는다", () => {
    const before = { ...corporateRow(), doneeId: "h2" } as PriorGift;
    const legatee = changeHeirRelation(CORP, "legatee");
    const first = syncPriorGiftsToHeirs([before], [SPOUSE, CHILD, legatee], [SPOUSE, CHILD, CORP])[0];
    expect(first).toMatchObject({ ...AUTO, beneficiaryType: "legatee" });
    expect(first.doneeRelation).toBeUndefined();
  });
});
