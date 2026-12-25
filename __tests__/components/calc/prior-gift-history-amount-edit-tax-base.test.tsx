/**
 * 상속세 사전증여 — 이력에서 불러온 행의 가액·관계를 고치면 불러온 과세표준을 「자동 도출」로 되돌린다
 * (RO2612 남은 별건 4, 사용자 결정 K4-1, 2026-12-11)
 *
 * 불러온 행은 giftTaxBase(그 회차 과세표준)를 모드 없이 가진다(`candidateToPriorGift`). 가액·관계를 고치면 기납부 증여세는
 * 새 가액으로 다시 계산되는데(결정 H 1-1) 과세표준은 불러온 값으로 남아, 상증법 §28② 한도 분자(「가산한 증여재산의
 * 과세표준」)와 §24 3호 차감액(`computePriorGiftDeductionForLimit`)이 고치기 전 가액 기준으로 계산됐다.
 * 고친 뒤: 같은 onChange 갱신에서 `{ priorGiftTaxBaseInputMode: "auto", giftTaxBase: undefined }`(「자동 도출」 라디오와 같은 patch).
 *   - 판정은 수정 전 gift 기준 `priorGiftTaxBaseInputMode === undefined && giftTaxBase != null` — 「직접 입력」 모드 값은 유지.
 *   - 상속 모드만. 기납부를 직접 친 행(userTouchedTax)도 과세표준은 되돌린다(K4-1).
 *   - 영리법인 행(RO2612 별건 N, 사용자 결정 N-1로 K4-1 범위를 넓힘): 모드와 무관하게 `{ giftTaxBase: undefined,
 *     priorGiftTaxBaseInputMode: undefined }`(computeTaxPatch 영리법인 분기와 같은 patch) — ⑩a를 직접 친 행도 비운다.
 *
 * 이력은 운영 경로로 만든다(증여 폼 → buildGiftTaxInput → calcGiftTax 결과 저장). 결정세액은 normalizeInheritancePriorGifts →
 * JSON 왕복 → ⑧ validateInheritanceTaxInput · ⑫ inheritanceTaxInputSchema · calcInheritanceTax. 상속인 배우자·자녀, 개시 2026-06-01.
 *
 * Pre-Do(수정 전 82a342a11 실측, 「수정 전」 값):
 *   - R1(부 2020-06-01 현금 3억 단건) → 4억, 토지 20억: 35,399,670 → 20,370,000(= 4억으로 다시 만든 이력을 불러온 기준선)
 *   - R1 → 2.8억, 토지 5억: 3,880,000 → 0(기준선과 같음) · 토지 20억은 34,338,000 그대로
 *   - R1 → 2억: ⑧·⑫ 「과세표준 > 증여재산가액」 차단 → 통과, 자동 도출 43,650,000
 *   - R2(부 2016 1억 → 2020 2억, 2회차) → 3억, 토지 20억: 36,684,699 → 32,010,000
 *   - 같은 수증자 2018 1억 자동 행 + R1 → 2.8억: 25,328,067 → 22,698,000
 *   - 같은 수증자 뒤 회차 2022 1억 자동 행 + R1 → 2.8억: 25,328,067 → 22,698,000(조사 때 26,765,605는 다른 구성 — 재실측 값)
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
import { resolvePriorGiftBadges } from "@/components/calc/prior-gift/prior-gift-badges";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { normalizeInheritancePriorGifts } from "@/lib/calc/prior-gift-auto-tax";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup-inheritance";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { checkedRadioValue } from "../_helpers/radio-values";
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
/** 2회차 이력: 부 2016-06-01 1억(증여 모드 이력 불러오기 행) → 2020-06-01 2억 */
const r0rows = filterPriorGiftCandidates([rec("R0", gform("2016-06-01", 1 * EOK))], "2020-06-01", null, [], "father")
  .candidates.flatMap((c) => candidateToPriorGifts(c));
const R2 = rec("R2", gform("2020-06-01", 2 * EOK, r0rows));

const CHILD = { id: "h1", relation: "child", name: "자녀", birthDate: "1990-01-01", residentNumber: "9001011000000" } as unknown as Heir;
const SPOUSE = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1960-01-01", residentNumber: "6001012000000" } as unknown as Heir;
const HEIRS = [SPOUSE, CHILD];

function Harness({ initial = [], onChange, mode = "inheritance" }: { initial?: PriorGift[]; onChange: (g: PriorGift[]) => void; mode?: "inheritance" | "gift" }) {
  const [gifts, setGifts] = useState<PriorGift[]>(initial);
  return (
    <PriorGiftInput
      gifts={gifts}
      onChange={(g) => { onChange(g); setGifts(g); }}
      mode={mode}
      heirs={HEIRS}
      currentDeathDate={DEATH}
      currentGiftDate="2024-06-01"
      currentDonor="father"
    />
  );
}
const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)![0] as PriorGift[];
async function loadHistory(id: string, selectDonee = true) {
  fireEvent.click(screen.getByText("📋 이력에서 조회"));
  fireEvent.click(within((await screen.findByTestId(`prior-gift-candidate-${id}`)) as HTMLElement).getByText("📋 이 회차 선택"));
  const dialog = await screen.findByTestId("prior-gift-edit-dialog");
  if (selectDonee) fireEvent.change(within(dialog).getByTestId("gift-donee-select"), { target: { value: "h1" } });
  return dialog;
}
const editAmount = (dialog: HTMLElement, v: number) =>
  fireEvent.change(within(dialog).getByLabelText(/증여재산가액/), { target: { value: v.toLocaleString("ko-KR") } });

/** 운영 경로 결정세액 — ⑧·⑫가 막으면 그 문구를 돌려준다 */
function finalTax(rows: PriorGift[], land: number): number | string {
  const gifts = normalizeInheritancePriorGifts(rows);
  const input = JSON.parse(JSON.stringify({
    decedentType: "resident", deathDate: DEATH, estateItems: [{ id: "land", category: "real_estate_land", name: "토지", marketValue: land }],
    debtItems: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [],
    preGiftsWithin10Years: gifts, heirs: HEIRS,
    // 배우자공제 = 한도액으로 고정(30억 = 상한) — 이 시료가 검증하는 것은 배우자 실제 상속액 기본값이 아니다
    deductionInput: { heirs: HEIRS, spouseActualAmount: 3_000_000_000, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  })) as InheritanceTaxInput;
  const v8 = validateInheritanceTaxInput(input);
  if (v8) return `⑧ ${v8}`;
  const z = inheritanceTaxInputSchema.safeParse(input);
  if (!z.success) return `⑫ ${z.error.issues[0].message}`;
  return calcInheritanceTax(input).finalTax;
}

/** 고친 가액으로 이력을 다시 만들어 불러온 행(기준선) */
function reloadedRow(r: CalculationRecord): PriorGift {
  const { candidates } = filterInheritancePriorGiftCandidates([r], DEATH, [], "male");
  return { ...candidateToPriorGifts(candidates[0], { forInheritance: true })[0], doneeId: "h1", beneficiaryType: "heir" } as PriorGift;
}

const AUTO = { priorGiftTaxBaseInputMode: "auto", giftTaxBase: undefined };

describe("[K4-C] 상속 모드 이력 행 — 가액을 고치면 불러온 과세표준을 자동 도출로 되돌린다", () => {
  it("단건 3억 → 4억: ⑤ 비움·모드 자동 도출·배지 없음 · 토지 20억 결정세액 20,370,000(= 다시 불러온 기준선, 수정 전 35,399,670)", async () => {
    listMock.mockResolvedValue([R1]);
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const dialog = await loadHistory("R1");
    expect(last(onChange)[0]).toMatchObject({ giftAmount: 3 * EOK, giftTaxBase: 2.5 * EOK, giftTaxPaid: 40_000_000 });
    expect(last(onChange)[0].priorGiftTaxBaseInputMode).toBeUndefined();
    editAmount(dialog, 4 * EOK);
    const row = last(onChange)[0];
    expect(row).toMatchObject({ ...AUTO, giftAmount: 4 * EOK, giftTaxPaid: 60_000_000 });
    expect(row.sourceCalculationId).toBeUndefined();
    expect(checkedRadioValue(document.body, "priorGiftTaxBaseInputMode-0")).toBe("auto");
    expect(resolvePriorGiftBadges(row, "inheritance").map((b) => b.label)).not.toContain("과세표준 직접입력");
    expect(finalTax([row], 20 * EOK)).toBe(20_370_000);
    expect(finalTax([reloadedRow(rec("B4", gform("2020-06-01", 4 * EOK)))], 20 * EOK)).toBe(20_370_000);
  });

  it("단건 3억 → 2.8억: 토지 5억 결정세액 0(수정 전 3,880,000 — §24 3호 차감액) · 토지 20억 34,338,000 그대로", async () => {
    listMock.mockResolvedValue([R1]);
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const dialog = await loadHistory("R1");
    editAmount(dialog, 2.8 * EOK);
    const row = last(onChange)[0];
    expect(row).toMatchObject({ ...AUTO, giftTaxPaid: 36_000_000 });
    expect(finalTax([row], 5 * EOK)).toBe(0);
    expect(finalTax([row], 20 * EOK)).toBe(34_338_000);
    const baseline = reloadedRow(rec("B28", gform("2020-06-01", 2.8 * EOK)));
    expect([finalTax([baseline], 5 * EOK), finalTax([baseline], 20 * EOK)]).toEqual([0, 34_338_000]);
  });

  it("단건 3억 → 2억(가액을 줄임): ⑧·⑫ 「과세표준 > 증여재산가액」 차단 대신 자동 도출 — 토지 20억 43,650,000", async () => {
    listMock.mockResolvedValue([R1]);
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const dialog = await loadHistory("R1");
    editAmount(dialog, 2 * EOK);
    const row = last(onChange)[0];
    expect(row).toMatchObject({ ...AUTO, giftTaxPaid: 20_000_000 });
    expect(finalTax([row], 20 * EOK)).toBe(43_650_000);
  });

  it("2회차 2억 → 3억: 토지 20억 32,010,000(수정 전 36,684,699) — 단건 가정 한계(확인 필요)", async () => {
    // 한계(확인 필요): 링크가 풀린 행은 앞 회차(2016 1억)가 목록에 없어 기납부 증여세(결정 H 1-1)와 과세표준 자동 도출이 모두
    // 단건 가정이다 — 자동 도출은 앞 회차가 이미 쓴 §53 공제 5천만원을 이 회차에 다시 주어 §24 3호 「공제받은 금액」과 다르다.
    // 3억으로 다시 만든 2회차 이력을 불러온 기준선(행 ⑤ 3억·기납부 55,000,000)은 19,622,049. 행 안의 두 값은 같은 가정으로 맞춰진다.
    listMock.mockResolvedValue([R2]);
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const dialog = await loadHistory("R2");
    expect(last(onChange)[0]).toMatchObject({ giftAmount: 2 * EOK, giftTaxBase: 2 * EOK, giftTaxPaid: 35_000_000 });
    editAmount(dialog, 3 * EOK);
    const row = last(onChange)[0];
    expect(row).toMatchObject({ ...AUTO, giftTaxPaid: 40_000_000 });
    expect(finalTax([row], 20 * EOK)).toBe(32_010_000);
    expect(finalTax([reloadedRow(rec("B23", gform("2020-06-01", 3 * EOK, r0rows)))], 20 * EOK)).toBe(19_622_049);
  });

  it("같은 수증자 다른 행(2018 1억 자동 도출)과 함께 — 이력 행이 같은 수증자 순차 §53 묶음에 들어간다: 25,328,067 → 22,698,000", async () => {
    listMock.mockResolvedValue([R1]);
    const other = { giftDate: "2018-01-01", isHeir: true, giftAmount: 1 * EOK, giftTaxPaid: 0, doneeId: "h1", beneficiaryType: "heir", doneeRelation: "lineal_descendant", priorGiftTaxBaseInputMode: "auto" } as PriorGift;
    const onChange = vi.fn();
    render(<Harness initial={[other]} onChange={onChange} />);
    const dialog = await loadHistory("R1");
    const loaded = last(onChange)[0];
    editAmount(dialog, 2.8 * EOK);
    const rows = last(onChange);
    expect(rows[1]).toMatchObject({ ...AUTO, giftTaxPaid: 51_000_000 });
    expect(rows[0]).toEqual(loaded); // 고친 행만 바뀐다(기납부 5,000,000은 불러올 때 목록 재계산값)
    expect(loaded).toMatchObject({ ...other, giftTaxPaid: 5_000_000 });
    expect(finalTax(rows, 20 * EOK)).toBe(22_698_000);
  });

  it("같은 수증자 뒤 회차 자동 행(2022 1억)과 함께 — 뒤 행의 도출 과세표준도 함께 움직인다: 25,328,067 → 22,698,000", async () => {
    listMock.mockResolvedValue([R1]);
    const later = { giftDate: "2022-01-01", isHeir: true, giftAmount: 1 * EOK, giftTaxPaid: 0, doneeId: "h1", beneficiaryType: "heir", doneeRelation: "lineal_descendant", priorGiftTaxBaseInputMode: "auto" } as PriorGift;
    const onChange = vi.fn();
    render(<Harness initial={[later]} onChange={onChange} />);
    const dialog = await loadHistory("R1");
    const loaded = last(onChange)[0];
    editAmount(dialog, 2.8 * EOK);
    const rows = last(onChange);
    expect(rows[1]).toMatchObject(AUTO);
    expect(rows[0]).toEqual(loaded); // 고친 행만 바뀐다(기납부 20,000,000은 불러올 때 목록 재계산값)
    expect(loaded).toMatchObject({ ...later, giftTaxPaid: 20_000_000 });
    expect(finalTax(rows, 20 * EOK)).toBe(22_698_000);
  });

  it("기납부 증여세를 직접 친 뒤 가액을 고쳐도 과세표준은 되돌린다 — 기납부 41,000,000은 유지(K4-1)", async () => {
    listMock.mockResolvedValue([R1]);
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const dialog = await loadHistory("R1");
    fireEvent.change(within(dialog).getByLabelText(/기납부 증여세/), { target: { value: "41,000,000" } });
    expect(last(onChange)[0]).toMatchObject({ giftTaxBase: 2.5 * EOK, giftTaxPaid: 41_000_000 });
    editAmount(dialog, 4 * EOK);
    expect(last(onChange)[0]).toMatchObject({ ...AUTO, giftTaxPaid: 41_000_000 });
  });

  it("관계를 직접 고치는 경로(수증자 미선택)도 되돌린다 — 기타친족 기납부 48,000,000", async () => {
    listMock.mockResolvedValue([R1]);
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const dialog = await loadHistory("R1", false);
    const relSelect = within(dialog).getAllByRole("combobox")
      .find((s) => Array.from((s as HTMLSelectElement).options).some((o) => o.value === "other_relative"))!;
    fireEvent.change(relSelect, { target: { value: "other_relative" } });
    expect(last(onChange)[0]).toMatchObject({ ...AUTO, doneeRelation: "other_relative", giftTaxPaid: 48_000_000 });
  });
});

describe("[K4-K] 대조군 — 되돌리지 않는 행(영리법인 행은 결정 N-1로 비운다)", () => {
  it("「직접 입력」 모드로 친 과세표준은 가액을 고쳐도 유지(기납부만 다시 계산)", async () => {
    const manual = { giftDate: "2020-06-01", isHeir: true, giftAmount: 3 * EOK, giftTaxBase: 2.5 * EOK, giftTaxPaid: 40_000_000, doneeId: "h1", beneficiaryType: "heir", doneeRelation: "lineal_descendant", priorGiftTaxBaseInputMode: "manual" } as PriorGift;
    const onChange = vi.fn();
    render(<Harness initial={[manual]} onChange={onChange} />);
    fireEvent.click(screen.getByTestId("prior-gift-table-row-0"));
    editAmount(await screen.findByTestId("prior-gift-edit-dialog"), 2.8 * EOK);
    expect(last(onChange)[0]).toMatchObject({ giftAmount: 2.8 * EOK, giftTaxBase: 2.5 * EOK, giftTaxPaid: 36_000_000, priorGiftTaxBaseInputMode: "manual" });
  });

  it("영리법인 행 — ⑩a를 직접 친 뒤 가액을 고쳐도 남은 과세표준·모드를 비우고 ⑩a 45,000,000은 유지(RO2612 별건 N 사용자 결정 N-1)", async () => {
    // 반전(2026-12-11): 종전 단언은 과세표준 2.5억이 남는다였다(K4-1 「영리법인 아닌 행」). 그 제외 전제(「computeTaxPatch 영리법인 분기가
    // 같은 patch를 쓴다」)는 ⑩a를 직접 치면(userTouchedTax) 조기 반환으로 성립하지 않는다. 영리법인에는 §53 공제가 없어(§53 「거주자가」·
    // §2 8호 거주자=사람) 과세표준 상당액은 가액이다(§55①4호) — 영리법인 분기와 같은 patch로 비운다. 수증자 미선택 옛 저장분형 행이라 결정세액은
    // ⑧(doneeId 필수)에 막힌다 — 결정세액 고정은 prior-gift-tax-source-marker [N].
    const corp = { giftDate: "2020-06-01", isHeir: false, giftAmount: 3 * EOK, giftTaxBase: 2.5 * EOK, giftTaxPaid: 0, beneficiaryType: "corporate", corporateGiftComputedTax: 50_000_000 } as PriorGift;
    const onChange = vi.fn();
    render(<Harness initial={[corp]} onChange={onChange} />);
    fireEvent.click(screen.getByTestId("prior-gift-table-row-0"));
    const dialog = await screen.findByTestId("prior-gift-edit-dialog");
    fireEvent.change(within(dialog).getByLabelText(/⑩a 상속인외 증여세 산출세액/), { target: { value: "45,000,000" } });
    editAmount(dialog, 4 * EOK);
    const row = last(onChange)[0];
    expect(row).toMatchObject({ giftAmount: 4 * EOK, corporateGiftComputedTax: 45_000_000 });
    expect(row.giftTaxBase).toBeUndefined();
    expect(row.priorGiftTaxBaseInputMode).toBeUndefined();
  });

  it("증여 모드 이력 행 — 첫 가액 수정에서 ⑤·⑦ 유지(종전), 모드 없음", async () => {
    const rows = filterPriorGiftCandidates([R2], "2024-06-01", null, [], "father").candidates.flatMap((c) => candidateToPriorGifts(c));
    const onChange = vi.fn();
    render(<Harness initial={rows} onChange={onChange} mode="gift" />);
    fireEvent.click(screen.getByTestId("prior-gift-table-row-0"));
    editAmount(await screen.findByTestId("prior-gift-edit-dialog"), 1.8 * EOK);
    const row = last(onChange)[0];
    expect(row).toMatchObject({ giftAmount: 1.8 * EOK, giftTaxBase: 2.5 * EOK, computedTax: 40_000_000 });
    expect(row.priorGiftTaxBaseInputMode).toBeUndefined();
  });

  it("증여 모드 — 영리법인 행도 과세표준을 건드리지 않는다(상속 모드 게이트 고정, RO2612 별건 N)", async () => {
    const corp = { giftDate: "2020-06-01", isHeir: false, giftAmount: 3 * EOK, giftTaxBase: 2.5 * EOK, giftTaxPaid: 0, beneficiaryType: "corporate" } as PriorGift;
    const onChange = vi.fn();
    render(<Harness initial={[corp]} onChange={onChange} mode="gift" />);
    fireEvent.click(screen.getByTestId("prior-gift-table-row-0"));
    editAmount(await screen.findByTestId("prior-gift-edit-dialog"), 1.8 * EOK);
    expect(last(onChange)[0]).toMatchObject({ giftAmount: 1.8 * EOK, giftTaxBase: 2.5 * EOK });
  });
});
