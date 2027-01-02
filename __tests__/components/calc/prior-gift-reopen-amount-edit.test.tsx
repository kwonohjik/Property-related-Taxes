/**
 * 사전증여 행 — 대화상자를 닫았다 다시 열어 가액·증여자·관계를 고쳐도 사용자가 친 ⑤·⑦·기납부 증여세를 덮지 않는다
 * (RO2612 별건 L1, 2026-12-11)
 *
 * 원인: GiftRowEditor의 지역 플래그(userTouchedTax·userTouchedBaseTax)는 마운트마다 초기화되고, 편집 대화상자를 닫으면
 * 언마운트된다(PriorGiftInput). 다시 열면 직접 친 값도 「미터치」라 가액 경로가 단건 추정값으로 덮었다.
 * 상증법 §58①·§28① 「증여 당시의 … 증여세산출세액」 — ⑤·⑦·기납부는 그 회차에 신고·결정된 사실값이다. 화면은 「가액 입력
 * 실수 정정」인지 「그 회차 경정」인지 가릴 수 없으므로 사용자가 친 값을 단건 추정값으로 덮지 않는다.
 * 수정: 두 플래그의 초기값을 저장값으로 판정(`isUserEnteredPriorGiftBaseTax`·`isUserEnteredPriorGiftTax`, useState 지연 초기화).
 *
 * Pre-Do(수정 전 d06faa385 실측):
 *   - 증여 GB 다시 열어 가액 2억: ⑤ 250,000,000·⑦ 40,000,000 → ⑤ 150,000,000·⑦ 20,000,000(표지 true) — 결정세액 0 → 19,400,000,
 *     ⑧ 통과·게이트 null(앞 회차가 목록에 없어 게이트가 못 막음)
 *   - 증여 GB2 증여자 변경·GC 이력 행 다시 열어 1.9억도 같게 덮임
 *   - 상속 IB 다시 열면 「🧮 자동계산」 안내 표시 · 가액 2억 → 기납부 35,000,000 → 20,000,000 — 토지 20억 결정세액 37,830,000 → 43,650,000,
 *     ⑧·⑫ 통과 · IB2 관계 변경 35,000,000 → 28,000,000 · IE 영리법인 33,000,000 → 52,000,000
 *
 * 상속 모드는 normalizeInheritancePriorGifts → JSON 왕복 → ⑧ validateInheritanceTaxInput · ⑫ inheritanceTaxInputSchema ·
 * calcInheritanceTax(상속인 배우자·자녀, 개시 2026-06-01). 증여 모드는 validateStep 0~5 → firstPrefilledPriorRoundIssue →
 * buildGiftTaxInput → calcGiftTax(이번 2026-03-01 부 현금 1억).
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { useState } from "react";

const listMock = vi.fn();
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: (...a: unknown[]) => listMock(...a) },
}));

import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { SimultaneousGiftCard } from "@/components/calc/gift/SimultaneousGiftCard";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { firstPrefilledPriorRoundIssue } from "@/lib/calc/gift-prior-prefill-gate";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { normalizeInheritancePriorGifts } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup-inheritance";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { CalculationRecord } from "@/lib/storage/types";
import type { EstateItem, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
beforeEach(() => listMock.mockReset());

const EOK = 100_000_000;
const DEATH = "2026-06-01";
const CUR_GIFT = "2026-03-01";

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

/** 2회차 이력: 부 2016-06-01 1억 → 2020-06-01 2억 (행 ⑤ 250,000,000·⑦ 40,000,000 · 상속 기납부 35,000,000) */
const r0rows = filterPriorGiftCandidates([rec("R0", gform("2016-06-01", 1 * EOK))], "2020-06-01", null, [], "father")
  .candidates.flatMap((c) => candidateToPriorGifts(c));
const R2 = rec("R2", gform("2020-06-01", 2 * EOK, r0rows));

const CHILD = { id: "h1", relation: "child", name: "자녀", birthDate: "1990-01-01", residentNumber: "9001011000000" } as unknown as Heir;
const SPOUSE = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1960-01-01", residentNumber: "6001012000000" } as unknown as Heir;
const HEIRS = [SPOUSE, CHILD];

function Harness({ initial, onChange, mode = "inheritance", heirs = HEIRS }: { initial: PriorGift[]; onChange: (g: PriorGift[]) => void; mode?: "inheritance" | "gift"; heirs?: Heir[] }) {
  const [gifts, setGifts] = useState<PriorGift[]>(initial);
  return (
    <PriorGiftInput
      gifts={gifts}
      onChange={(g) => { onChange(g); setGifts(g); }}
      mode={mode}
      heirs={heirs}
      currentDeathDate={DEATH}
      currentGiftDate={CUR_GIFT}
      currentDonor="father"
    />
  );
}
const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)![0] as PriorGift[];
async function open(i = 0): Promise<HTMLElement> {
  fireEvent.click(screen.getByTestId(`prior-gift-table-row-${i}`));
  return (await screen.findByTestId("prior-gift-edit-dialog")) as HTMLElement;
}
async function close(dialog: HTMLElement) {
  fireEvent.keyDown(dialog, { key: "Escape" });
  await new Promise((r) => setTimeout(r, 30));
  expect(screen.queryByTestId("prior-gift-edit-dialog")).toBeNull();
}
const amt = (d: HTMLElement, v: number) =>
  fireEvent.change(within(d).getByLabelText(/증여재산가액/), { target: { value: v.toLocaleString("ko-KR") } });
const autoNote = (d: HTMLElement) => /🧮 자동계산/.test(d.textContent ?? "");
const taxField = (d: HTMLElement) => within(d).getByLabelText(/^기납부 증여세 \(자동/) as HTMLInputElement;

/** 증여 모드 운영 경로 — ⑧ 문구 목록 · 게이트 · 결정세액 */
function giftPath(row: PriorGift) {
  const form = gform(CUR_GIFT, 1 * EOK, [row]);
  const v8 = [0, 1, 2, 3, 4, 5].map((s) => validateStep(s, form)).filter(Boolean);
  const gate = firstPrefilledPriorRoundIssue({ priorGifts: form.priorGifts, giftDate: CUR_GIFT, isMinorDonee: false });
  return { v8, gate, finalTax: calcGiftTax(buildGiftTaxInput(form)).finalTax };
}

/** 상속 모드 운영 경로 결정세액 — ⑧·⑫가 막으면 그 문구 */
function inhFinalTax(rows: PriorGift[], land: number, heirs: Heir[] = HEIRS): number | string {
  const gifts = normalizeInheritancePriorGifts(rows);
  const input = JSON.parse(JSON.stringify({
    decedentType: "resident", deathDate: DEATH, estateItems: [{ id: "land", category: "real_estate_land", name: "토지", marketValue: land }],
    debtItems: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [],
    preGiftsWithin10Years: gifts, heirs,
    // 배우자 실제 상속액 = 상속재산 전액(받을 수 있는 최대) — 공제는 법정상속분 한도로 정해진다. 검증 대상은 기본값이 아니다
    deductionInput: { heirs, spouseActualAmount: land, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  })) as InheritanceTaxInput;
  const v8 = validateInheritanceTaxInput(input);
  if (v8) return `⑧ ${v8}`;
  const z = inheritanceTaxInputSchema.safeParse(input);
  if (!z.success) return `⑫ ${z.error.issues[0].message}`;
  return calcInheritanceTax(input).finalTax;
}

function historyRow(r: CalculationRecord): PriorGift {
  const { candidates } = filterInheritancePriorGiftCandidates([r], DEATH, [], "male");
  return { ...candidateToPriorGifts(candidates[0], { forInheritance: true })[0], doneeId: "h1", beneficiaryType: "heir" } as PriorGift;
}

const gRow = (p: Partial<PriorGift>) => ({ giftDate: "2020-06-01", isHeir: true, donor: "father", giftAmount: 2 * EOK, ...p }) as PriorGift;
const iRow = (p: Partial<PriorGift>) =>
  ({ giftDate: "2020-06-01", isHeir: true, doneeId: "h1", beneficiaryType: "heir", doneeRelation: "lineal_descendant", priorGiftTaxBaseInputMode: "auto", ...p }) as PriorGift;
const TYPED_GIFT = { giftTaxBase: 2.5 * EOK, computedTax: 40_000_000 };

// ─────────────────────────── 증여 모드 ⑤·⑦ ───────────────────────────

describe("[L1-G] 증여 모드 — 다시 연 대화상자에서도 직접 친 ⑤·⑦을 덮지 않는다", () => {
  it("GB 직접 친 ⑤·⑦: 같은 마운트 가액 · 다시 열어 증여일 · 다시 열어 가액 2억 모두 유지", async () => {
    const on = vi.fn();
    render(<Harness mode="gift" initial={[gRow({ giftAmount: 2.1 * EOK })]} onChange={on} />);
    let d = await open();
    fireEvent.change(within(d).getByTestId("gift-prior-tax-base"), { target: { value: "250,000,000" } });
    fireEvent.change(within(d).getByTestId("gift-prior-computed-tax"), { target: { value: "40,000,000" } });
    amt(d, 205_000_000);
    expect(last(on)[0]).toMatchObject({ giftAmount: 205_000_000, ...TYPED_GIFT });
    await close(d);
    d = await open();
    fireEvent.change(within(d).getByLabelText("연도"), { target: { value: "2019" } });
    expect(last(on)[0]).toMatchObject({ giftDate: "2019-06-01", ...TYPED_GIFT });
    await close(d);
    d = await open();
    amt(d, 2 * EOK);
    const row = last(on)[0];
    expect(row).toMatchObject({ giftAmount: 2 * EOK, ...TYPED_GIFT });
    expect(row.baseTaxPrefilled).toBeUndefined();
  });

  it("GB 결정세액: 다시 열어 가액 2억 → 신고서 ⑤·⑦ 유지 결정세액 0 (수정 전 덮인 추정값 19,400,000 — ⑧·게이트가 못 막는다)", async () => {
    // 그 회차(2020) 신고 ⑤·⑦은 2015 회차를 합산한 값이고, 2015 회차는 이번 합산기간 밖이라 목록에 없다.
    const on = vi.fn();
    render(<Harness mode="gift" initial={[gRow({ giftAmount: 2.1 * EOK, ...TYPED_GIFT })]} onChange={on} />);
    amt(await open(), 2 * EOK);
    expect(giftPath(last(on)[0])).toEqual({ v8: [], gate: null, finalTax: 0 });
    // 수정 전 이 경로가 만든 행 — ⑧ 통과 · 게이트 null로 결정세액만 조용히 바뀐다
    const overwritten = gRow({ giftTaxBase: 1.5 * EOK, computedTax: 20_000_000, baseTaxPrefilled: true });
    expect(giftPath(overwritten)).toEqual({ v8: [], gate: null, finalTax: 19_400_000 });
  });

  it("GB2 직접 친 ⑤·⑦ 저장 상태에서 증여자를 바꿔도 유지", async () => {
    const on = vi.fn();
    render(<Harness mode="gift" initial={[gRow(TYPED_GIFT)]} onChange={on} />);
    fireEvent.change(within(await open()).getByTestId("gift-prior-donor-select"), { target: { value: "mother" } });
    expect(last(on)[0]).toMatchObject({ donor: "mother", ...TYPED_GIFT });
    expect(last(on)[0].baseTaxPrefilled).toBeUndefined();
  });

  it("GC 이력 행(2회차 R2): 첫 마운트 1.8억 · 다시 열어 1.9억 모두 ⑤·⑦ 유지", async () => {
    const rows = filterPriorGiftCandidates([R2], "2024-06-01", null, [], "father").candidates.flatMap((c) => candidateToPriorGifts(c));
    const on = vi.fn();
    render(<Harness mode="gift" initial={rows} onChange={on} />);
    let d = await open();
    amt(d, 1.8 * EOK);
    expect(last(on)[0]).toMatchObject({ giftAmount: 1.8 * EOK, ...TYPED_GIFT });
    await close(d);
    d = await open();
    amt(d, 1.9 * EOK);
    expect(last(on)[0]).toMatchObject({ giftAmount: 1.9 * EOK, ...TYPED_GIFT });
  });

  it("GA 자동 채움 행은 종전대로 갱신 — 첫 마운트 2억 · 다시 열어 3억", async () => {
    const on = vi.fn();
    render(<Harness mode="gift" initial={[gRow({ giftAmount: 0 })]} onChange={on} />);
    let d = await open();
    amt(d, 2 * EOK);
    expect(last(on)[0]).toMatchObject({ giftTaxBase: 1.5 * EOK, computedTax: 20_000_000, baseTaxPrefilled: true });
    await close(d);
    d = await open();
    amt(d, 3 * EOK);
    expect(last(on)[0]).toMatchObject({ giftTaxBase: 2.5 * EOK, computedTax: 40_000_000, baseTaxPrefilled: true });
  });

  it("GA3 낡은 자동 채움 값(표지 true · 지금 추정과 다름)은 가액을 다시 입력하면 갱신 — ⑧ 「증여재산가액을 다시 입력하거나」와 맞음", async () => {
    // 증여일 경로는 이 값을 덮지 않는다(isReplaceablePriorGiftBaseTax만 봄) — ⑧ 조건 3이 막고, 안내대로 가액을 다시 입력하면 여기서 갱신된다.
    const stale = gRow({ giftTaxBase: 1.6 * EOK, computedTax: 22_000_000, baseTaxPrefilled: true });
    expect(giftPath(stale).gate).toContain("증여재산가액을 다시 입력하거나");
    const on = vi.fn();
    render(<Harness mode="gift" initial={[stale]} onChange={on} />);
    const d = await open();
    amt(d, 2 * EOK + 1);
    amt(d, 2 * EOK);
    expect(last(on)[0]).toMatchObject({ giftTaxBase: 1.5 * EOK, computedTax: 20_000_000, baseTaxPrefilled: true });
  });

  it("동시증여 추가 건(SimultaneousGiftCard)도 같은 편집기 — 직접 친 ⑤·⑦ 저장 상태에서 가액 2억 유지 · 자동 채움 행은 갱신", async () => {
    const on = vi.fn();
    function Sim() {
      const [sub, setSub] = useState({ ...INITIAL_FORM, donor: "father", priorGifts: [gRow({ giftAmount: 2.1 * EOK, ...TYPED_GIFT }), gRow({ giftDate: "2021-06-01", giftAmount: 0 })] } as GiftSubFormState);
      return (
        <SimultaneousGiftCard index={0} sub={sub} mainDonor="sibling" earlierSubs={[]} mainGiftDate={CUR_GIFT} donee={INITIAL_FORM} onDoneeChange={() => {}} specialExclusionPriors={[]}
          onChange={(p) => setSub((s) => { const n = { ...s, ...p }; on(n.priorGifts); return n; })} onDelete={() => {}} />
      );
    }
    render(<Sim />);
    fireEvent.click(screen.getByText(/③ 비과세·사전증여/));
    amt(await open(0), 2 * EOK);
    expect(last(on)[0]).toMatchObject({ giftAmount: 2 * EOK, ...TYPED_GIFT });
    await close(screen.getByTestId("prior-gift-edit-dialog"));
    amt(await open(1), 3 * EOK);
    expect(last(on)[1]).toMatchObject({ giftTaxBase: 2.5 * EOK, computedTax: 40_000_000, baseTaxPrefilled: true });
  });
});

// ─────────────────────────── 상속 모드 기납부 ───────────────────────────

describe("[L1-I] 상속 모드 — 다시 연 대화상자에서도 직접 친 기납부 증여세를 덮지 않는다", () => {
  it("IB 직접 친 35,000,000: 같은 마운트 가액 · 다시 열면 「자동계산」 안내 없음 · 증여일 · 가액 2억 모두 유지", async () => {
    const on = vi.fn();
    render(<Harness initial={[iRow({ giftAmount: 2.1 * EOK, giftTaxPaid: 22_000_000 })]} onChange={on} />);
    let d = await open();
    expect(autoNote(d)).toBe(true);
    fireEvent.change(taxField(d), { target: { value: "35,000,000" } });
    amt(d, 205_000_000);
    expect(last(on)[0]).toMatchObject({ giftAmount: 205_000_000, giftTaxPaid: 35_000_000 });
    await close(d);
    d = await open();
    expect(autoNote(d)).toBe(false);
    expect(taxField(d).value).toBe("35,000,000");
    fireEvent.change(within(d).getByLabelText("연도"), { target: { value: "2019" } });
    expect(last(on)[0]).toMatchObject({ giftDate: "2019-06-01", giftTaxPaid: 35_000_000 });
    await close(d);
    d = await open();
    amt(d, 2 * EOK);
    expect(last(on)[0]).toMatchObject({ giftAmount: 2 * EOK, giftTaxPaid: 35_000_000 });
  });

  it("IB 결정세액: 다시 열어 가액 2억 → 토지 20억 37,830,000 (수정 전 덮인 20,000,000 → 43,650,000 · ⑧·⑫ 통과) · 토지 5억은 둘 다 0", async () => {
    const on = vi.fn();
    render(<Harness initial={[iRow({ giftAmount: 2.1 * EOK, giftTaxPaid: 35_000_000 })]} onChange={on} />);
    amt(await open(), 2 * EOK);
    const row = last(on)[0];
    expect(row.giftTaxPaid).toBe(35_000_000);
    expect(inhFinalTax([row], 20 * EOK)).toBe(37_830_000);
    expect(inhFinalTax([{ ...row, giftTaxPaid: 20_000_000 }], 20 * EOK)).toBe(43_650_000);
    expect([inhFinalTax([row], 5 * EOK), inhFinalTax([{ ...row, giftTaxPaid: 20_000_000 }], 5 * EOK)]).toEqual([0, 0]);
  });

  it("IB2 수증자 미선택 행의 관계를 바꿔도 유지", async () => {
    const on = vi.fn();
    render(<Harness initial={[iRow({ giftAmount: 2 * EOK, giftTaxPaid: 35_000_000, doneeId: undefined })]} onChange={on} />);
    const d = await open();
    const rel = within(d).getAllByRole("combobox")
      .find((s) => Array.from((s as HTMLSelectElement).options).some((o) => o.value === "other_relative"))!;
    fireEvent.change(rel, { target: { value: "other_relative" } });
    expect(last(on)[0]).toMatchObject({ doneeRelation: "other_relative", giftTaxPaid: 35_000_000 });
  });

  it("IA 자동값 행은 종전대로 갱신 — 첫 마운트 4억 60,000,000 · 다시 열어 2.8억 36,000,000 · 안내 표시", async () => {
    const on = vi.fn();
    render(<Harness initial={[iRow({ giftAmount: 3 * EOK, giftTaxPaid: 40_000_000 })]} onChange={on} />);
    let d = await open();
    expect(autoNote(d)).toBe(true);
    amt(d, 4 * EOK);
    expect(last(on)[0].giftTaxPaid).toBe(60_000_000);
    await close(d);
    d = await open();
    expect(autoNote(d)).toBe(true);
    amt(d, 2.8 * EOK);
    expect(last(on)[0].giftTaxPaid).toBe(36_000_000);
  });

  it("X3 같은 수증자 2회차 목록 합산 자동값(35,000,000)은 다시 열어 2.5억이면 45,000,000으로 갱신 · 안내 표시", async () => {
    const r0 = iRow({ giftDate: "2018-01-01", giftAmount: 1 * EOK, giftTaxPaid: 5_000_000 });
    const r1 = iRow({ giftAmount: 2 * EOK, giftTaxPaid: 0 });
    const auto = autoComputePriorGiftTaxInList([r0, r1], 1);
    expect(auto).toBe(35_000_000);
    const on = vi.fn();
    render(<Harness initial={[r0, { ...r1, giftTaxPaid: auto }]} onChange={on} />);
    const d = await open(1);
    expect(autoNote(d)).toBe(true);
    amt(d, 2.5 * EOK);
    expect(last(on)[1].giftTaxPaid).toBe(45_000_000);
  });

  it("특례 행(§30의5 창업자금) — 자동값은 다시 열어 6억이면 갱신 · 직접 친 특례세액은 유지", async () => {
    const base = iRow({ giftAmount: 5 * EOK, specialTreatmentType: "startup" });
    const auto = autoComputePriorGiftTaxInList([base], 0);
    let on = vi.fn();
    render(<Harness initial={[{ ...base, giftTaxPaid: auto }]} onChange={on} />);
    amt(await open(), 6 * EOK);
    expect(last(on)[0].giftTaxPaid).toBe(autoComputePriorGiftTaxInList(last(on), 0));
    expect(last(on)[0].giftTaxPaid).toBe(10_000_000);
    cleanup();
    on = vi.fn();
    render(<Harness initial={[{ ...base, giftTaxPaid: 77_000_000 }]} onChange={on} />);
    amt(await open(), 6 * EOK);
    expect(last(on)[0].giftTaxPaid).toBe(77_000_000);
  });

  it("영리법인 — 0원·빈칸은 다시 열 때 자동값 복원 · 직접 친 33,000,000은 다시 열어 3.1억에도 유지", async () => {
    const corp = { giftDate: "2020-06-01", isHeir: false, beneficiaryType: "corporate", giftAmount: 3 * EOK, giftTaxPaid: 0 } as PriorGift;
    let on = vi.fn();
    render(<Harness initial={[{ ...corp, corporateGiftComputedTax: 0 }]} onChange={on} />);
    let d = await open();
    const fallback = autoComputePriorGiftTax(3 * EOK, undefined, "2020-06-01");
    expect(fallback).toBeGreaterThan(0);
    expect((within(d).getByLabelText(/⑩a 상속인외 증여세 산출세액/) as HTMLInputElement).value).toBe(fallback.toLocaleString("ko-KR"));
    amt(d, 3.1 * EOK);
    expect(last(on)[0].corporateGiftComputedTax).toBe(autoComputePriorGiftTax(3.1 * EOK, undefined, "2020-06-01"));
    cleanup();
    on = vi.fn();
    render(<Harness initial={[{ ...corp, corporateGiftComputedTax: 33_000_000 }]} onChange={on} />);
    d = await open();
    amt(d, 3.1 * EOK);
    expect(last(on)[0].corporateGiftComputedTax).toBe(33_000_000);
  });
});

// ─────────────────────── 상속 모드 이력 행 (결정 H 1-1·K4-1 불변) ───────────────────────

describe("[L1-H] 상속 모드 이력 행 — 가액을 고치면 종전대로 재계산(H 1-1) + 과세표준 자동 도출(K4-1)", () => {
  const AUTO = { priorGiftTaxBaseInputMode: "auto", giftTaxBase: undefined };

  it("IC 이력 링크 행(2회차 R2 · 과세표준 「직접 입력」 모드로 바꿔 링크 유지)을 다시 열어 3억 → 40,000,000 재계산", async () => {
    // 모드 라디오는 링크를 풀지 않는다(hasUserEditedFields 키 아님) — sourceCalculationId 항만으로 「이력 값」을 가르는 경우.
    // 기납부 35,000,000은 그 회차 값(단건 자동값 20,000,000과 다름)이라 다른 항으로는 「이력 값」이 가려지지 않는다.
    const h = { ...historyRow(R2), priorGiftTaxBaseInputMode: "manual" } as PriorGift;
    expect(h.sourceCalculationId).toBeTruthy();
    expect(h.giftTaxPaid).toBe(35_000_000);
    const on = vi.fn();
    render(<Harness initial={[h]} onChange={on} />);
    amt(await open(), 3 * EOK);
    expect(last(on)[0]).toMatchObject({ giftAmount: 3 * EOK, giftTaxPaid: 40_000_000, priorGiftTaxBaseInputMode: "manual" });
  });

  it("ID2 2회차 이력(R2)을 다른 칸으로 링크를 푼 뒤 다시 열어 3억 → 40,000,000 · 자동 도출 · 토지 20억 32,010,000", async () => {
    const h = historyRow(R2);
    expect(h).toMatchObject({ giftAmount: 2 * EOK, giftTaxBase: 2 * EOK, giftTaxPaid: 35_000_000 });
    const on = vi.fn();
    render(<Harness initial={[{ ...h, sourceCalculationId: undefined, propertyName: "수정함" }]} onChange={on} />);
    amt(await open(), 3 * EOK);
    const row = last(on)[0];
    expect(row).toMatchObject({ ...AUTO, giftTaxPaid: 40_000_000 });
    expect(inhFinalTax([row], 20 * EOK)).toBe(32_010_000);
  });

  it("표지 도입 전 저장분 한계 L1-1: 표지 없이 저장된 이력 표지 행의 직접 친 기납부는 다시 열어 가액을 고치면 덮인다(ID3·X5) · manual 표지 행은 유지", async () => {
    // RO2612 별건 M(2026-12-11)에서 세액 칸 표지 priorGiftTaxSource를 도입했다 — 지금은 기납부를 치면 manual이 붙어 유지된다
    //   (운영 경로 단언: prior-gift-tax-source-marker.test.tsx 「L1-1 해소」 36,880,987). 표지 없이 저장된 행(표지 도입 전 저장분)은
    //   저장값에 「이력에서 온 기납부」와 「사용자가 고쳐 친 기납부」를 가를 정보가 없어 그대로 남는 한계다(사용자 결정 M-1 — 휴리스틱 유지).
    //   이력 표지 = sourceCalculationId 있음 또는 「모드 미설정 + giftTaxBase 있음」(이력·11aa31cdb 전 옛 저장분).
    //   ID3 실측: 토지 20억 결정세액 직접 친 33,000,000 유지 시 36,880,987 → 덮인 22,000,000이면 42,486,000.
    const h = historyRow(R2);
    let on = vi.fn();
    render(<Harness initial={[{ ...h, sourceCalculationId: undefined, giftTaxPaid: 33_000_000 }]} onChange={on} />);
    amt(await open(), 2.1 * EOK);
    expect(last(on)[0]).toMatchObject({ ...AUTO, giftTaxPaid: 22_000_000 });
    cleanup();
    // X5: 이력이 아닌 옛 저장분(모드 미설정 + 과세표준 있음)도 같다
    on = vi.fn();
    render(<Harness initial={[iRow({ giftAmount: 2 * EOK, giftTaxBase: 1.5 * EOK, priorGiftTaxBaseInputMode: undefined, giftTaxPaid: 35_000_000 })]} onChange={on} />);
    amt(await open(), 2.1 * EOK);
    expect(last(on)[0]).toMatchObject({ ...AUTO, giftTaxPaid: 22_000_000 });
    cleanup();
    // 같은 행에 manual 표지가 있으면(표지 도입 뒤 저장분) 유지 — 과세표준 자동 도출(K4-1)은 그대로
    on = vi.fn();
    render(<Harness initial={[{ ...h, sourceCalculationId: undefined, giftTaxPaid: 33_000_000, priorGiftTaxSource: "manual" }]} onChange={on} />);
    amt(await open(), 2.1 * EOK);
    expect(last(on)[0]).toMatchObject({ ...AUTO, giftTaxPaid: 33_000_000 });
  });

  it("표지 도입 전 저장분 한계 L1-2: 표지 없는 예전 산식 자동값(32,000,000 · 현행 27,200,000)은 「사용자 값」으로 분류돼 가액을 고쳐도 재계산 안 함", async () => {
    // 저장값에 산식 흔적이 없어 사용자가 친 값과 가를 수 없다 — 목록 갱신(refreshAggregatedPriorGiftTaxes)과 같은 판정(사용자 결정 M-1).
    //   815a834f0(2026-12-07) 산식으로 채운 같은 수증자 3회차 값. 그 칸을 비우면(0) 다시 열 때 자동 복귀한다.
    //   auto 표지가 있으면(표지 도입 뒤 저장분) 다시 계산된다 — prior-gift-tax-source-marker.test.tsx 「auto 표지 예전 산식 값」 29,076,924.
    const rows = [iRow({ giftDate: "2010-01-01", giftAmount: 1 * EOK, giftTaxPaid: 0 }), iRow({ giftDate: "2015-01-01", giftAmount: 1 * EOK, giftTaxPaid: 0 }), iRow({ giftAmount: 2 * EOK, giftTaxPaid: 0 })];
    rows[0] = { ...rows[0], giftTaxPaid: autoComputePriorGiftTaxInList(rows, 0) };
    rows[1] = { ...rows[1], giftTaxPaid: autoComputePriorGiftTaxInList(rows, 1) };
    rows[2] = { ...rows[2], giftTaxPaid: 32_000_000 };
    expect(autoComputePriorGiftTaxInList(rows, 2)).toBe(27_200_000);
    const on = vi.fn();
    render(<Harness initial={rows} onChange={on} />);
    const d = await open(2);
    expect(autoNote(d)).toBe(false);
    amt(d, 2.1 * EOK);
    expect(last(on)[2].giftTaxPaid).toBe(32_000_000);
  });
});

// ─────────────────── 다시 연 대화상자에서 수증자 유형을 바꿀 때 (RO2612 별건 L1 리뷰 반영) ───────────────────

describe("[L1-T] 다시 열어 수증자를 영리법인 ↔ 일반 수증자로 바꾸면 유형 전환 정리·자동값을 적용한다", () => {
  // 사용자가 친 값은 giftTaxPaid(일반) 또는 ⑩a corporateGiftComputedTax(영리법인) 한 칸이다. 유형이 바뀌면 그 칸은 쓰이지 않고
  // 다른 칸이 보이므로, 직접 친 값을 지키는 플래그(userTouchedTax)로 유형 전환 patch까지 건너뛰면 안 된다.
  // 수정 전(d3bddd69d) 실측: (A) 영리법인으로 바꿔도 giftTaxPaid 35,000,000·「직접 입력」 모드·과세표준 1.5억이 남아 ⑧이
  //   「기납부 증여세는 0원이어야 합니다」로 막는데 기납부 칸은 숨겨지고 ⑩a는 빈칸 — 화면에서 고칠 칸이 없다.
  //   (B) 자녀로 바꿔도 giftTaxPaid 0(⑩a 33,000,000은 쓰이지 않음)·「자동계산」 안내 없음·⑧ 통과 — §28 공제 대상 기납부가 조용히 0.
  const CORP = { id: "corp-1", relation: "corporate", name: "법인", isForProfit: true } as unknown as Heir;
  const HEIRS_C = [SPOUSE, CHILD, CORP];
  const donee = (d: HTMLElement, id: string) => fireEvent.change(within(d).getByTestId("gift-donee-select"), { target: { value: id } });

  it("(A) 자녀 행(「직접 입력」 과세표준 1.5억 · 직접 친 기납부 35,000,000)을 다시 열어 영리법인 → 정리 patch + ⑩a 자동값 30,000,000 · 토지 20억 47,530,000(수정 전 ⑧ 차단) · 가액도 다시 계산", async () => {
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[iRow({ giftAmount: 2 * EOK, priorGiftTaxBaseInputMode: "manual", giftTaxBase: 1.5 * EOK, giftTaxPaid: 35_000_000 })]} onChange={on} />);
    const d = await open();
    donee(d, "corp-1");
    const row = last(on)[0];
    expect(row).toMatchObject({ beneficiaryType: "corporate", giftTaxPaid: 0, corporateGiftComputedTax: 30_000_000 });
    expect(row.giftTaxBase).toBeUndefined();
    expect(row.priorGiftTaxBaseInputMode).toBeUndefined();
    expect(inhFinalTax([row], 20 * EOK, HEIRS_C)).toBe(47_530_000); // ⑧·⑫ 통과 실측
    // 수정 전 이 경로가 만든 행 — ⑧이 막는데 기납부 칸은 영리법인이라 숨겨져 화면에서 고칠 칸이 없다
    const stale = { ...row, giftTaxPaid: 35_000_000, priorGiftTaxBaseInputMode: "manual", giftTaxBase: 1.5 * EOK, corporateGiftComputedTax: undefined } as PriorGift;
    expect(inhFinalTax([stale], 20 * EOK, HEIRS_C)).toMatch(/기납부 증여세는 0원이어야 합니다/);
    amt(d, 3 * EOK);
    expect(last(on)[0].corporateGiftComputedTax).toBe(autoComputePriorGiftTax(3 * EOK, undefined, "2020-06-01"));
  });

  it("(B) 영리법인 행(직접 친 ⑩a 33,000,000)을 다시 열어 자녀 → 기납부 자동값 20,000,000 · 「자동계산」 안내 · 토지 20억 43,650,000(수정 전 기납부 0 → 63,050,000) · 가액도 다시 계산", async () => {
    const on = vi.fn();
    const corpRow = { giftDate: "2020-06-01", isHeir: false, doneeId: "corp-1", beneficiaryType: "corporate", giftAmount: 2 * EOK, giftTaxPaid: 0, corporateGiftComputedTax: 33_000_000 } as PriorGift;
    render(<Harness heirs={HEIRS_C} initial={[corpRow]} onChange={on} />);
    const d = await open();
    donee(d, "h1");
    expect(last(on)[0]).toMatchObject({ beneficiaryType: "heir", doneeRelation: "lineal_descendant", giftTaxPaid: 20_000_000 });
    expect(autoNote(d)).toBe(true);
    // 토지 20억 결정세액 — 기납부가 실제 0원(직접 넣은 0)이면 세액이 다르다. auto 표지의 0은 지운 칸이라 자동값으로 계산한다
    const zero = { ...last(on)[0], giftTaxPaid: 0, priorGiftTaxSource: "manual" as const };
    expect([inhFinalTax([last(on)[0]], 20 * EOK, HEIRS_C), inhFinalTax([zero], 20 * EOK, HEIRS_C)]).toEqual([43_650_000, 63_050_000]);
    amt(d, 3 * EOK);
    expect(last(on)[0].giftTaxPaid).toBe(40_000_000);
  });

  it("형제 안전망 — 유형이 그대로인 수증자 변경(자녀 → 배우자)은 직접 친 기납부 35,000,000 유지(IB2와 같은 결정)", async () => {
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[iRow({ giftAmount: 2 * EOK, giftTaxPaid: 35_000_000 })]} onChange={on} />);
    donee(await open(), "sp");
    expect(last(on)[0]).toMatchObject({ doneeId: "sp", doneeRelation: "spouse", giftTaxPaid: 35_000_000 });
  });
});
