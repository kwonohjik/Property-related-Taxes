/**
 * 상속 모드 사전증여 세액 칸 자동 채움 표지 `priorGiftTaxSource` (RO2612 별건 M, 2026-12-11)
 *
 * 저장값에 「자동 산식이 쓴 값」·「사용자가 친 값」 표지가 없어, 다시 연 편집 대화상자가 저장값만으로 출처를 추정했다.
 *   - L1-1: 이력 표지 행(모드 미설정 + giftTaxBase · 영리법인 이력 링크)에 직접 친 기납부·⑩a가 「자동값」으로 분류돼 가액 수정 시 덮였다.
 *   - L1-2: 예전 산식 자동값·상속인을 지워 doneeId가 빠진 합산 자동값이 「사용자 값」으로 분류돼 다시 계산되지 않았다.
 *   - M-3: 이력에서 불러온 영리법인 행은 수증자(법인)를 고르기만 해도 이력 ⑩a가 단건 추정값으로 덮였다.
 * 상증법 §28① 「증여 당시의 그 증여재산에 대한 증여세산출세액」 — 기납부는 그 회차 값이다. 사용자가 친 값을 추정값으로 덮지 않고,
 * 앱이 채운 추정값은 그 행을 고치면 다시 계산한다(결정 L1·H 1-1·K4-1 유지).
 * 영리법인 이력 행은 ⑩a를 지킨 채 가액을 고치면 불러온 과세표준을 비운다(RO2612 별건 N, 사용자 결정 N-1 — [N] 묶음).
 *
 * 격자는 「같은 마운트」와 「다시 연 뒤」를 나눈다 — 같은 마운트 안에서는 0을 쳐도 그 마운트의 자동 재계산을 멈춘다(현행 유지).
 * 운영 경로: PriorGiftInput 행 → 편집 대화상자 → change → Escape → 다시 열기 → change.
 * 결정세액: normalizeInheritancePriorGifts → JSON 왕복 → ⑧ validateInheritanceTaxInput → ⑫ inheritanceTaxInputSchema →
 * calcInheritanceTax(토지, 상속인 배우자·자녀, 개시 2026-06-01).
 */
import { MANUAL_HEIR_WITHOUT_DONEE_MESSAGE } from "@/lib/calc/prior-gift-manual-row-rule";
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
import { INITIAL_FORM as I_INITIAL } from "@/components/calc/inheritance/shared";
import { pruneOrphanHeirReferences } from "@/components/calc/inheritance/shared";
import type { FormState as IFormState } from "@/components/calc/inheritance/shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { normalizeInheritancePriorGifts } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { refreshAggregatedPriorGiftTaxes } from "@/lib/calc/prior-gift-auto-tax";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { hasUserEditedFields } from "@/components/calc/prior-gift/meta";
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

/** 2회차 이력: 부 2016-06-01 1억 → 2020-06-01 2억 (상속 기납부 35,000,000·과세표준 2억) · 단건 이력 2022-06-01 3억(영리법인 ⑩a 40,000,000) */
const r0rows = filterPriorGiftCandidates([rec("R0", gform("2016-06-01", 1 * EOK))], "2020-06-01", null, [], "father")
  .candidates.flatMap((c) => candidateToPriorGifts(c));
const R2 = rec("R2", gform("2020-06-01", 2 * EOK, r0rows));
const R1 = rec("R1", gform("2022-06-01", 3 * EOK));

const CHILD = { id: "h1", relation: "child", name: "자녀", birthDate: "1990-01-01", residentNumber: "9001011000000" } as unknown as Heir;
const CHILD2 = { id: "h2", relation: "child", name: "자녀2", birthDate: "1992-01-01", residentNumber: "9201011000000" } as unknown as Heir;
const SPOUSE = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1960-01-01", residentNumber: "6001012000000" } as unknown as Heir;
const CORP = { id: "corp-1", relation: "corporate", name: "법인", isForProfit: true } as unknown as Heir;
const HEIRS = [SPOUSE, CHILD];
const HEIRS_C = [SPOUSE, CHILD, CORP];
const CORP2 = { id: "corp-2", relation: "corporate", name: "법인2", isForProfit: true } as unknown as Heir;

function Harness({ initial, onChange, heirs = HEIRS }: { initial: PriorGift[]; onChange: (g: PriorGift[]) => void; heirs?: Heir[] }) {
  const [gifts, setGifts] = useState<PriorGift[]>(initial);
  return <PriorGiftInput gifts={gifts} onChange={(g) => { onChange(g); setGifts(g); }} mode="inheritance" heirs={heirs} currentDeathDate={DEATH} />;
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
const corpField = (d: HTMLElement) => within(d).getByLabelText(/⑩a 상속인외 증여세 산출세액/) as HTMLInputElement;
const donee = (d: HTMLElement, id: string) => fireEvent.change(within(d).getByTestId("gift-donee-select"), { target: { value: id } });
const noDoneeNotice = (d: HTMLElement) => within(d).queryByTestId("gift-donee-unselected-aggregation-notice");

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
function corpHistoryRow(): PriorGift {
  const { candidates } = filterInheritancePriorGiftCandidates([R1], DEATH, [], "male");
  return candidateToPriorGifts(candidates[0], { asCorporate: true })[0];
}
const iRow = (p: Partial<PriorGift>) =>
  ({ giftDate: "2020-06-01", isHeir: true, doneeId: "h1", beneficiaryType: "heir", doneeRelation: "lineal_descendant", priorGiftTaxBaseInputMode: "auto", ...p }) as PriorGift;
/** 같은 수증자 2010 1억·2015 1억·2020 2억 — 3회차 현행 자동값 27,200,000 · 815a834f0(2026-12-07) 산식 값 32,000,000 */
function threeRounds(third: Partial<PriorGift>): PriorGift[] {
  const rows = [iRow({ giftDate: "2010-01-01", giftAmount: 1 * EOK, giftTaxPaid: 0 }), iRow({ giftDate: "2015-01-01", giftAmount: 1 * EOK, giftTaxPaid: 0 }), iRow({ giftAmount: 2 * EOK, giftTaxPaid: 0 })];
  rows[0] = { ...rows[0], giftTaxPaid: autoComputePriorGiftTaxInList(rows, 0) };
  rows[1] = { ...rows[1], giftTaxPaid: autoComputePriorGiftTaxInList(rows, 1) };
  rows[2] = { ...rows[2], ...third };
  return rows;
}
/** 같은 수증자 h1 2018 1억(5,000,000)·2020 2억(합산 자동값 35,000,000 — 단건 20,000,000) */
const r18 = iRow({ giftDate: "2018-01-01", giftAmount: 1 * EOK, giftTaxPaid: 5_000_000 });
const r20 = iRow({ giftAmount: 2 * EOK, giftTaxPaid: 35_000_000 });

// ─────────────────────────── 쓰기 지점 ───────────────────────────

describe("[M-W] 표지 쓰기 — 자동 산식이 쓰면 auto · 0보다 큰 값을 치면 manual · 0·빈칸은 auto", () => {
  it("가액 입력(computeTaxPatch 일반) → auto · 세액 칸 35,000,000 → manual · 빈칸 → auto", async () => {
    const on = vi.fn();
    render(<Harness initial={[iRow({ giftAmount: 0, giftTaxPaid: 0 })]} onChange={on} />);
    const d = await open();
    amt(d, 2 * EOK);
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 20_000_000, priorGiftTaxSource: "auto" });
    fireEvent.change(taxField(d), { target: { value: "35,000,000" } });
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 35_000_000, priorGiftTaxSource: "manual" });
    fireEvent.change(taxField(d), { target: { value: "" } });
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 0, priorGiftTaxSource: "auto" });
  });

  it("영리법인 가액 입력(computeTaxPatch 영리법인) → auto · ⑩a 33,000,000 → manual", async () => {
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[{ giftDate: "2020-06-01", isHeir: false, doneeId: "corp-1", beneficiaryType: "corporate", giftAmount: 0, giftTaxPaid: 0 } as PriorGift]} onChange={on} />);
    const d = await open();
    amt(d, 3 * EOK);
    expect(last(on)[0]).toMatchObject({ corporateGiftComputedTax: 50_000_000, priorGiftTaxSource: "auto" });
    fireEvent.change(corpField(d), { target: { value: "33,000,000" } });
    expect(last(on)[0]).toMatchObject({ corporateGiftComputedTax: 33_000_000, priorGiftTaxSource: "manual" });
  });

  it("특례 행 §30의5⑩ 칸 77,000,000 → manual · 다시 열어 6억에도 유지 · 0 → auto", async () => {
    const on = vi.fn();
    const base = iRow({ giftAmount: 5 * EOK, specialTreatmentType: "startup" });
    render(<Harness initial={[{ ...base, giftTaxPaid: autoComputePriorGiftTaxInList([base], 0) }]} onChange={on} />);
    let d = await open();
    const special = () => within(d).getByLabelText(/§30의5⑩ — 자동/) as HTMLInputElement;
    fireEvent.change(special(), { target: { value: "77,000,000" } });
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 77_000_000, priorGiftTaxSource: "manual" });
    await close(d);
    d = await open();
    amt(d, 6 * EOK);
    expect(last(on)[0].giftTaxPaid).toBe(77_000_000);
    fireEvent.change(special(), { target: { value: "" } });
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 0, priorGiftTaxSource: "auto" });
  });

  it("이력 불러오기 행은 표지를 쓰지 않는다(일반·영리법인) — 이력 행 판정은 링크·K4-1 표지가 맡는다", () => {
    expect("priorGiftTaxSource" in historyRow(R2)).toBe(false);
    expect("priorGiftTaxSource" in corpHistoryRow()).toBe(false);
  });
});

// ─────────────────────────── 다시 연 뒤 격자 ───────────────────────────

describe("[M-A] 다시 연 대화상자 — 표지 우선 판정", () => {
  it("auto 표지 예전 산식 값 32,000,000: 안내 표시 · 2.1억 → 29,076,924 · 토지 20억 35,621,384(수정 전 32,000,000 유지 → 33,512,860)", async () => {
    const rows = threeRounds({ giftTaxPaid: 32_000_000, priorGiftTaxSource: "auto" });
    expect(autoComputePriorGiftTaxInList(rows, 2)).toBe(27_200_000);
    const on = vi.fn();
    render(<Harness initial={rows} onChange={on} />);
    const d = await open(2);
    expect(autoNote(d)).toBe(true);
    amt(d, 2.1 * EOK);
    const out = last(on);
    expect(out[2]).toMatchObject({ giftTaxPaid: 29_076_924, priorGiftTaxSource: "auto" });
    expect(inhFinalTax(out, 20 * EOK)).toBe(35_621_384);
    expect(inhFinalTax([out[0], out[1], { ...out[2], giftTaxPaid: 32_000_000 }], 20 * EOK)).toBe(33_512_860);
  });

  it("auto 표지 예전 산식 값은 다시 열어 증여일만 고쳐도 다시 계산", async () => {
    const on = vi.fn();
    render(<Harness initial={threeRounds({ giftTaxPaid: 32_000_000, priorGiftTaxSource: "auto" })} onChange={on} />);
    fireEvent.change(within(await open(2)).getByLabelText("연도"), { target: { value: "2019" } });
    const out = last(on);
    expect(out[2].giftDate).toBe("2019-06-01");
    expect(out[2].giftTaxPaid).toBe(autoComputePriorGiftTaxInList(out, 2));
    expect(out[2].giftTaxPaid).not.toBe(32_000_000);
  });

  it("manual 표지 값이 지금 단건 자동값과 우연히 같아도(20,000,000) 다시 열어 안내 없음 · 2.1억 · 증여일 모두 유지", async () => {
    const on = vi.fn();
    render(<Harness initial={[iRow({ giftAmount: 2 * EOK, giftTaxPaid: 20_000_000, priorGiftTaxSource: "manual" })]} onChange={on} />);
    let d = await open();
    expect(autoNote(d)).toBe(false);
    amt(d, 2.1 * EOK);
    expect(last(on)[0].giftTaxPaid).toBe(20_000_000);
    await close(d);
    d = await open();
    fireEvent.change(within(d).getByLabelText("연도"), { target: { value: "2019" } });
    expect(last(on)[0]).toMatchObject({ giftDate: "2019-06-01", giftTaxPaid: 20_000_000 });
  });

  it("직접 0·빈칸: 같은 마운트에서는 자동 재계산 멈춤(현행) · 다시 열면 자동 복귀 2.1억 → 22,000,000", async () => {
    const on = vi.fn();
    render(<Harness initial={[iRow({ giftAmount: 2 * EOK, giftTaxPaid: 35_000_000, priorGiftTaxSource: "manual" })]} onChange={on} />);
    let d = await open();
    fireEvent.change(taxField(d), { target: { value: "" } });
    amt(d, 2.05 * EOK);
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 0, priorGiftTaxSource: "auto" });
    await close(d);
    d = await open();
    amt(d, 2.1 * EOK);
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 22_000_000, priorGiftTaxSource: "auto" });
  });

  it("영리법인 ⑩a를 지우면 다시 열 때 자동값 표시 · 가액 수정 시 자동값(결정 L1 영리법인 0원 복원 유지)", async () => {
    const on = vi.fn();
    const corp = { giftDate: "2020-06-01", isHeir: false, doneeId: "corp-1", beneficiaryType: "corporate", giftAmount: 3 * EOK, giftTaxPaid: 0, corporateGiftComputedTax: 33_000_000, priorGiftTaxSource: "manual" } as PriorGift;
    render(<Harness heirs={HEIRS_C} initial={[corp]} onChange={on} />);
    let d = await open();
    fireEvent.change(corpField(d), { target: { value: "" } });
    expect(last(on)[0]).toMatchObject({ corporateGiftComputedTax: 0, priorGiftTaxSource: "auto" });
    await close(d);
    d = await open();
    expect(corpField(d).value).toBe("50,000,000");
    amt(d, 3.1 * EOK);
    expect(last(on)[0].corporateGiftComputedTax).toBe(autoComputePriorGiftTax(3.1 * EOK, undefined, "2020-06-01"));
  });

  it("L1-1 해소: 이력 R2 행에 33,000,000을 친 뒤 다시 열어 2.1억 → 33,000,000 유지·과세표준 자동 도출(K4-1) · 토지 20억 36,880,987(수정 전 덮인 22,000,000 → 42,486,000)", async () => {
    const on = vi.fn();
    render(<Harness initial={[historyRow(R2)]} onChange={on} />);
    let d = await open();
    fireEvent.change(taxField(d), { target: { value: "33,000,000" } });
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 33_000_000, priorGiftTaxSource: "manual", sourceCalculationId: undefined });
    await close(d);
    d = await open();
    expect(autoNote(d)).toBe(false);
    amt(d, 2.1 * EOK);
    const row = last(on)[0];
    expect(row).toMatchObject({ giftTaxPaid: 33_000_000, priorGiftTaxBaseInputMode: "auto", giftTaxBase: undefined });
    expect(inhFinalTax([row], 20 * EOK)).toBe(36_880_987);
    expect(inhFinalTax([{ ...row, giftTaxPaid: 22_000_000 }], 20 * EOK)).toBe(42_486_000);
  });

  it("이력 값과 같은 값을 다시 치면 manual → 가액을 고쳐도 유지(사용자가 그 값을 확정 — 의도)", async () => {
    // 같은 값으로 바꾸는 change는 React가 onChange를 부르지 않는다 — 실제 입력은 중간 키 입력(값이 바뀜)을 거치고, 그때 링크가 풀린다
    // (hasUserEditedFields 키 giftTaxPaid). 링크가 남은 채 manual인 행은 화면 경로로는 생기지 않는다(판정은 manual 우선이라 같은 결과).
    const on = vi.fn();
    render(<Harness initial={[historyRow(R2)]} onChange={on} />);
    let d = await open();
    fireEvent.change(taxField(d), { target: { value: "3,500,000" } });
    fireEvent.change(taxField(d), { target: { value: "35,000,000" } });
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 35_000_000, priorGiftTaxSource: "manual", sourceCalculationId: undefined });
    await close(d);
    d = await open();
    amt(d, 3 * EOK);
    expect(last(on)[0].giftTaxPaid).toBe(35_000_000);
  });

  it("H 1-1 불변: 이력 R2 행을 그대로 다시 열어 3억 → 40,000,000 · auto 표지 · 과세표준 자동 도출", async () => {
    const on = vi.fn();
    render(<Harness initial={[historyRow(R2)]} onChange={on} />);
    const d = await open();
    expect(autoNote(d)).toBe(false);
    amt(d, 3 * EOK);
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 40_000_000, priorGiftTaxSource: "auto", priorGiftTaxBaseInputMode: "auto", giftTaxBase: undefined });
  });

  it("해소(별건 O): 특례 행 직접 친 값이 예전 일반 산식 값과 같아도 manual이면 칸 = ④ = 80,000,000 · 표지 없음·auto는 칸 빈칸·④ 0(결정 2-2 ②)", async () => {
    // 종전 한계 단언(manual도 ④ 0 · 칸 80,000,000 — 칸과 계산 값이 달랐다)을 반전했다: ④ applySpecialPriorGiftTaxMigration이 manual 표지 행을
    // 바꾸지 않는다(RO2612 별건 O 메인 판단 O-1 — ⑧은 ④ 정제본, ⑫는 같은 body를 검사하고 route는 migration을 다시 돌리지 않아 정합 유지).
    // 표지 없음·auto는 그대로 0(공유 단언 반전 금지 — 옛 저장분 교체 보호). 결정세액은 고정값(토지 20억, 배우자·자녀 — 실측).
    const legacy = autoComputePriorGiftTax(5 * EOK, "lineal_descendant", "2020-06-01");
    expect(legacy).toBe(80_000_000);
    const row = (src?: "auto" | "manual") => iRow({ giftAmount: 5 * EOK, giftTaxPaid: legacy, specialTreatmentType: "startup", priorGiftTaxSource: src });
    for (const [src, shown, migrated, finalTax] of [
      [undefined, "", 0, 86_330_000],
      ["auto", "", 0, 86_330_000],
      ["manual", "80,000,000", 80_000_000, 8_730_000], // 수정 전 ④ 0 → 86,330,000
    ] as const) {
      render(<Harness initial={[row(src)]} onChange={vi.fn()} />);
      expect(taxField(await open()).value).toBe(shown);
      expect(normalizeInheritancePriorGifts([row(src)])[0].giftTaxPaid).toBe(migrated);
      expect(inhFinalTax([row(src)], 20 * EOK)).toBe(finalTax);
      cleanup();
    }
  });

  it("특례 라디오: manual 35,000,000 행은 창업자금으로 바꿔도 유지 · auto 표지 낡은 값은 다시 계산", async () => {
    let on = vi.fn();
    render(<Harness initial={[iRow({ giftAmount: 5 * EOK, giftTaxPaid: 35_000_000, priorGiftTaxSource: "manual" })]} onChange={on} />);
    fireEvent.click(within(await open()).getByRole("radio", { name: /창업자금/ }));
    expect(last(on)[0]).toMatchObject({ specialTreatmentType: "startup", giftTaxPaid: 35_000_000 });
    cleanup();
    on = vi.fn();
    render(<Harness initial={[iRow({ giftAmount: 5 * EOK, giftTaxPaid: 31_000_000, priorGiftTaxSource: "auto" })]} onChange={on} />);
    fireEvent.click(within(await open()).getByRole("radio", { name: /창업자금/ }));
    const out = last(on);
    expect(out[0].specialTreatmentType).toBe("startup");
    expect(out[0]).toMatchObject({ giftTaxPaid: autoComputePriorGiftTaxInList(out, 0), priorGiftTaxSource: "auto" });
  });
});

// ─────────────────────── 영리법인 이력 행 (M-3 · L1-1 영리법인) ───────────────────────

describe("[M-C] 이력에서 불러온 영리법인 행 — 이력 ⑩a 보호", () => {
  it("M-3: 수증자(법인)를 고르기만 하면 불러온 ⑩a 50,000,000 유지·링크 유지·「자동계산」 안내 없음 · 토지 20억 66,445,000 · 가액을 고치면 다시 계산(H 1-1)", async () => {
    // 별건 R(사용자 결정 R-1): 불러올 때 ⑩a는 이력 산출세액(40,000,000 — 자연인 §53 공제 5천만 뒤)이 아니라 가액 3억 기준 자동값(50,000,000)이다.
    // M-3의 보호 대상은 불러온 값이다 — 수증자를 고르기만 해서는 그 값을 단건 추정값으로 다시 쓰지 않는다(종전 이력 값 40,000,000 → 76,145,000).
    const c = corpHistoryRow();
    expect(c).toMatchObject({ corporateGiftComputedTax: 50_000_000, giftAmount: 3 * EOK });
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[c]} onChange={on} />);
    const d = await open();
    expect(autoNote(d)).toBe(false);
    donee(d, "corp-1");
    const row = last(on)[0];
    expect(row).toMatchObject({ doneeId: "corp-1", corporateGiftComputedTax: 50_000_000 });
    expect(row.sourceCalculationId).toBeTruthy();
    expect(autoNote(d)).toBe(false);
    expect(inhFinalTax([row], 20 * EOK, HEIRS_C)).toBe(66_445_000);
    amt(d, 3.1 * EOK);
    expect(last(on)[0]).toMatchObject({ corporateGiftComputedTax: 52_000_000, priorGiftTaxSource: "auto" });
  });

  it("N-36: 같은 법인 이력이 두 건이면 법인을 고르는 순간 2차 ⑩a를 합산값으로 · 링크 유지 · 「자동계산」 안내 · 현금 40억 1,394,375,000 (종전 1,423,475,000)", async () => {
    const hist = (id: string, giftDate: string, giftAmount: number, tax: number): PriorGift =>
      ({ ...corpHistoryRow(), giftDate, giftAmount, giftTaxBase: giftAmount, corporateGiftComputedTax: tax, sourceCalculationId: id });
    const heirs = HEIRS_C.filter((x) => x.relation !== "spouse");
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[hist("h1", "2021-05-20", 2 * EOK, 30_000_000), hist("h2", "2023-09-15", 6 * EOK, 120_000_000)]} onChange={on} />);
    let d = await open(0);
    donee(d, "corp-1");
    await close(d);
    expect(last(on).map((g) => g.corporateGiftComputedTax)).toEqual([30_000_000, 120_000_000]);
    d = await open(1);
    expect(autoNote(d)).toBe(false);
    donee(d, "corp-1");
    const rows = last(on);
    expect(rows.map((g) => g.corporateGiftComputedTax)).toEqual([30_000_000, 150_000_000]);
    expect(rows[1].sourceCalculationId).toBe("h2");
    expect(corpField(d).value).toBe("150,000,000");
    expect(autoNote(d)).toBe(true);
    expect(inhFinalTax(rows, 40 * EOK, heirs)).toBe(1_394_375_000);
    expect(inhFinalTax([rows[0], { ...rows[1], corporateGiftComputedTax: 120_000_000 }], 40 * EOK, heirs)).toBe(1_423_475_000);
    // 1차 증여일을 2차 뒤로 옮기면 순서가 바뀐다: 6억 120,000,000 · 2억 = 합산 180,000,000 − 120,000,000
    cleanup();
    render(<Harness heirs={HEIRS_C} initial={rows} onChange={on} />);
    d = await open(0);
    fireEvent.change(within(d).getByLabelText("연도"), { target: { value: "2024" } });
    expect(last(on).map((g) => [g.giftDate, g.corporateGiftComputedTax])).toEqual([["2024-05-20", 60_000_000], ["2023-09-15", 120_000_000]]);
  });

  it("N-36: 이력이 한 건일 때 자산 명칭을 고쳐 링크가 지워져도, 나중에 같은 법인의 앞 증여를 더하면 합산한다", async () => {
    const second = { ...corpHistoryRow(), doneeId: "corp-1", giftDate: "2023-09-15", giftAmount: 6 * EOK, giftTaxBase: 6 * EOK, corporateGiftComputedTax: 120_000_000, sourceCalculationId: "h2" };
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[second]} onChange={on} />);
    const d = await open(0);
    const name = [...d.querySelectorAll("input")].find((el) => /명칭/.test(el.getAttribute("aria-label") ?? el.closest("div")?.textContent ?? ""))!;
    fireEvent.change(name, { target: { value: "상가" } });
    const edited = last(on)[0];
    expect(edited).toMatchObject({ propertyName: "상가", sourceCalculationId: undefined, corporateGiftComputedTax: 120_000_000, priorGiftTaxSource: "auto" });
    const first = { ...second, giftDate: "2021-05-20", giftAmount: 2 * EOK, giftTaxBase: 2 * EOK, corporateGiftComputedTax: 30_000_000, sourceCalculationId: "h1" };
    expect(refreshAggregatedPriorGiftTaxes([edited], [edited, first]).map((g) => g.corporateGiftComputedTax)).toEqual([150_000_000, 30_000_000]);
  });

  it("L1-1 영리법인: 법인을 고르고 ⑩a 33,000,000을 친 뒤 다시 열어 3.1억 → 33,000,000 유지 · 이력 과세표준(3억 기준 2.5억)도 비운다(별건 N) · 토지 5억 18,430,000(수정 전 6,790,000)", async () => {
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[corpHistoryRow()]} onChange={on} />);
    let d = await open();
    donee(d, "corp-1");
    fireEvent.change(corpField(d), { target: { value: "33,000,000" } });
    expect(last(on)[0]).toMatchObject({ corporateGiftComputedTax: 33_000_000, priorGiftTaxSource: "manual" });
    await close(d);
    d = await open();
    expect(autoNote(d)).toBe(false);
    amt(d, 3.1 * EOK);
    const row = last(on)[0];
    expect(row.corporateGiftComputedTax).toBe(33_000_000);
    // 사용자 결정 N-1(RO2612 별건 N, 2026-12-11) — 종전 한계 단언(과세표준 2.5억 남음)을 반전한다. 직접 친 ⑩a를 지키면 computeTaxPatch
    // 영리법인 분기가 돌지 않아, 불러올 때의 가액(3억) 기준 과세표준 2.5억이 남았다. 영리법인에는 §53 공제가 없어(§53 「거주자가」·
    // §2 8호 거주자=사람) 과세표준 상당액은 가액이다(§55①4호, 감정평가 수수료가 없는 경우) — 가액을 고치는 onChange에서 비운다.
    // 결정세액은 row 그대로 고정값으로 단언한다(「비운 행과 같다」 동치 단언은 수정 뒤 항등식이라 쓰지 않는다).
    expect(row.giftTaxBase).toBeUndefined();
    expect(row.priorGiftTaxBaseInputMode).toBeUndefined();
    expect(inhFinalTax([row], 5 * EOK, HEIRS_C)).toBe(18_430_000);
    // 토지 20억은 과세표준 유무와 결정세액이 같다(⑩b 한도 표시만 바뀜)
    expect(inhFinalTax([row], 20 * EOK, HEIRS_C)).toBe(85_845_000);
    // 수정 전 덮인 행 — computeTaxPatch 영리법인 분기가 ⑩a 52,000,000과 함께 과세표준을 비운다
    expect(inhFinalTax([{ ...row, corporateGiftComputedTax: 52_000_000, giftTaxBase: undefined }], 20 * EOK, HEIRS_C)).toBe(67_415_000);
  });

  it("이력 영리법인 행 ⑩a 0·빈칸: 표시하는 단건 추정값(진입 fallback)에는 「자동계산」 안내를 붙인다 — 이력 값이 아니다", async () => {
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[{ ...corpHistoryRow(), corporateGiftComputedTax: 0 }]} onChange={on} />);
    let d = await open();
    expect(corpField(d).value).toBe("50,000,000");
    expect(autoNote(d)).toBe(true);
    await close(d);
    cleanup();
    // 이력 ⑩a를 지운 뒤 다시 열어도 같다(영리법인 0은 자동). 별건 P-2(2026-12-12)부터 ⑩a는 hasUserEditedFields 키라 지우면 링크도 풀린다
    // — 일반 이력 행 giftTaxPaid를 지울 때와 같다(종전 단언 「링크 유지」 반전). 표시값·자동 안내는 그대로다.
    render(<Harness heirs={HEIRS_C} initial={[corpHistoryRow()]} onChange={on} />);
    d = await open();
    fireEvent.change(corpField(d), { target: { value: "" } });
    expect(last(on)[0]).toMatchObject({ corporateGiftComputedTax: 0, priorGiftTaxSource: "auto", sourceCalculationId: undefined });
    await close(d);
    d = await open();
    expect(corpField(d).value).toBe("50,000,000");
    expect(autoNote(d)).toBe(true);
  });

  it("유형 전환(force) 유지: 이력 영리법인 행에서 자녀를 고르면 기납부 자동값 · auto 표지", async () => {
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[corpHistoryRow()]} onChange={on} />);
    donee(await open(), "h1");
    const row = last(on)[0];
    expect(row).toMatchObject({ beneficiaryType: "heir", giftTaxPaid: autoComputePriorGiftTax(3 * EOK, "lineal_descendant", "2022-06-01"), priorGiftTaxSource: "auto" });
  });
});

// ──────────── 영리법인 이력 행 가액 수정 — 과세표준 비움 (RO2612 별건 N, 사용자 결정 N-1) ────────────
// GiftRowEditor staleTaxBaseReset: 상속 모드 영리법인 행은 giftTaxBase가 있으면 모드와 무관하게
// { giftTaxBase: undefined, priorGiftTaxBaseInputMode: undefined } — computeTaxPatch 영리법인 분기와 같은 patch.
// 법인 수증자를 고른다(안 고르면 ⑧ 「doneeId 필수」에 막혀 결정세액이 나오지 않는다).

describe("[N] 영리법인 이력 행 — 가액을 고치면 불러온 과세표준을 비운다(⑩a는 유지)", () => {
  it("같은 마운트: ⑩a 45,000,000 → 4억 — 과세표준 비움 · 토지 5억 24,250,000(수정 전 0) · 토지 20억 100,395,000", async () => {
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[corpHistoryRow()]} onChange={on} />);
    const d = await open();
    donee(d, "corp-1");
    fireEvent.change(corpField(d), { target: { value: "45,000,000" } });
    amt(d, 4 * EOK);
    const row = last(on)[0];
    expect(row).toMatchObject({ giftAmount: 4 * EOK, corporateGiftComputedTax: 45_000_000, priorGiftTaxSource: "manual" });
    expect(row.giftTaxBase).toBeUndefined();
    expect(row.priorGiftTaxBaseInputMode).toBeUndefined();
    expect(inhFinalTax([row], 5 * EOK, HEIRS_C)).toBe(24_250_000);
    expect(inhFinalTax([row], 20 * EOK, HEIRS_C)).toBe(100_395_000);
  });

  it("같은 마운트: ⑩a를 빈칸으로 친 뒤 3.1억 — 과세표준 비움 · ⑩a 빈칸은 ④가 자동값으로 채움 · 토지 20억 67,415,000(수정 전 69,154,587)", async () => {
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[corpHistoryRow()]} onChange={on} />);
    const d = await open();
    donee(d, "corp-1");
    fireEvent.change(corpField(d), { target: { value: "" } });
    amt(d, 3.1 * EOK);
    const row = last(on)[0];
    expect(row.giftTaxBase).toBeUndefined();
    expect(row.priorGiftTaxBaseInputMode).toBeUndefined();
    expect(row.corporateGiftComputedTax).toBe(0);
    expect(inhFinalTax([row], 20 * EOK, HEIRS_C)).toBe(67_415_000);
  });

  it("옛 저장분 잔재 — 영리법인 행에 「직접 입력」 모드가 남은 경우도 비운다(영리법인 행에는 모드 라디오·과세표준 칸이 없다): 토지 5억 18,430,000(편집기를 거치지 않은 행도 ④가 같은 값 — 별건 Q, 수정 전 6,790,000)", async () => {
    const legacy = { ...corpHistoryRow(), doneeId: "corp-1", corporateGiftComputedTax: 33_000_000, priorGiftTaxSource: "manual", priorGiftTaxBaseInputMode: "manual" } as PriorGift;
    expect(legacy.giftTaxBase).toBe(2.5 * EOK);
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[legacy]} onChange={on} />);
    const d = await open();
    expect(d.querySelector('input[name^="priorGiftTaxBaseInputMode"]')).toBeNull();
    amt(d, 3.1 * EOK);
    const row = last(on)[0];
    expect(row.giftTaxBase).toBeUndefined();
    expect(row.priorGiftTaxBaseInputMode).toBeUndefined();
    expect(row.corporateGiftComputedTax).toBe(33_000_000);
    // 별건 Q(2026-12-12): ④ 정제본(normalizeInheritancePriorGifts)이 영리법인 행 과세표준을 가액으로 둬, 편집기를 거치지 않은 행(2.5억 잔재)도
    // 편집기가 비운 행과 같은 값이다(종전 6,790,000 — 이 단언이 별건 N 수정 전 동작의 대조군이었다).
    expect(inhFinalTax([{ ...legacy, giftAmount: 3.1 * EOK }], 5 * EOK, HEIRS_C)).toBe(18_430_000);
    expect(inhFinalTax([row], 5 * EOK, HEIRS_C)).toBe(18_430_000);
  });

  it("옛 저장분 잔재 — 과세표준 없이 「직접 입력」 모드만 남은 영리법인 행(IG-065 전 자연인 manual 행 → 법인 전환)도 모드를 비워 ⑧ 「직접 입력 모드」 차단이 풀린다: 토지 5억 18,430,000", async () => {
    // IG-065(de7418719, 2026-09-11) 전 computeTaxPatch 영리법인 분기는 과세표준만 비우고 모드는 남겼다. ⑩a를 직접 친 행은
    // computeTaxPatch가 조기 반환하므로 가액 onChange의 staleTaxBaseReset이 모드를 비워야 한다(리뷰 지적 — 과세표준 유무와 무관).
    const legacy = { ...corpHistoryRow(), doneeId: "corp-1", giftTaxBase: undefined, corporateGiftComputedTax: 33_000_000, priorGiftTaxSource: "manual", priorGiftTaxBaseInputMode: "manual" } as PriorGift;
    // 별건 Q(2026-12-12): ④ 정제본이 영리법인 행의 모드·과세표준을 정리하므로 ⑧ 「직접 입력 모드」 차단이 편집기 없이도 풀린다(종전 차단).
    expect(inhFinalTax([{ ...legacy, giftAmount: 3.1 * EOK }], 5 * EOK, HEIRS_C)).toBe(18_430_000);
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[legacy]} onChange={on} />);
    const d = await open();
    expect(d.querySelector('input[name^="priorGiftTaxBaseInputMode"]')).toBeNull();
    amt(d, 3.1 * EOK);
    const row = last(on)[0];
    expect(row.giftTaxBase).toBeUndefined();
    expect(row.priorGiftTaxBaseInputMode).toBeUndefined();
    expect(row.corporateGiftComputedTax).toBe(33_000_000);
    expect(inhFinalTax([row], 5 * EOK, HEIRS_C)).toBe(18_430_000);
  });

  it("대조군(종전과 같음): ⑩a를 치지 않은 자동 상태 — computeTaxPatch 영리법인 분기가 ⑩a 52,000,000과 함께 과세표준을 비운다", async () => {
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[corpHistoryRow()]} onChange={on} />);
    const d = await open();
    donee(d, "corp-1");
    amt(d, 3.1 * EOK);
    const row = last(on)[0];
    expect(row).toMatchObject({ corporateGiftComputedTax: 52_000_000, priorGiftTaxSource: "auto" });
    expect(row.giftTaxBase).toBeUndefined();
    expect(row.priorGiftTaxBaseInputMode).toBeUndefined();
    expect(inhFinalTax([row], 20 * EOK, HEIRS_C)).toBe(67_415_000);
  });

  it("별건 Q: 한 번도 고치지 않은 이력 행도 ④가 과세표준을 가액으로 정제한다 — 토지 5억 9,700,000(수정 전 0) · 같은 금액 재입력도 같은 값(토지 5억 16,490,000, 수정 전 6,790,000 → 16,490,000)", async () => {
    // asCorporate 불러오기(candidateToPriorGift)가 giftTaxBase에 자연인 §53 공제 뒤 ⑤를 넣는다. 영리법인에는 §53 공제가 없어(§53 「거주자가」)
    // 그 값이 §24 3호에 받을 수 없는 공제를 만들었다(토지 5억 0 · 가액 기준 9,700,000). store 값은 그대로이고 ④ 정제본만 바꾼다.
    // ⑩a는 40,000,000으로 고정한다 — 이 테스트는 과세표준 정제(별건 Q)를 본다(불러올 때 ⑩a 값은 별건 R: 50,000,000)
    const untouched = { ...corpHistoryRow(), doneeId: "corp-1", corporateGiftComputedTax: 40_000_000 };
    expect(untouched.giftTaxBase).toBe(2.5 * EOK);
    expect(inhFinalTax([untouched], 5 * EOK, HEIRS_C)).toBe(9_700_000);
    expect(inhFinalTax([{ ...untouched, giftTaxBase: undefined }], 5 * EOK, HEIRS_C)).toBe(9_700_000);
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[corpHistoryRow()]} onChange={on} />);
    const d = await open();
    donee(d, "corp-1");
    fireEvent.change(corpField(d), { target: { value: "33,000,000" } });
    const before = last(on)[0];
    expect(before).toMatchObject({ giftAmount: 3 * EOK, giftTaxBase: 2.5 * EOK, corporateGiftComputedTax: 33_000_000 });
    amt(d, 0.3 * EOK);
    amt(d, 3 * EOK);
    const row = last(on)[0];
    expect(row).toMatchObject({ giftAmount: 3 * EOK, corporateGiftComputedTax: 33_000_000 });
    expect(row.giftTaxBase).toBeUndefined();
    expect(inhFinalTax([before], 5 * EOK, HEIRS_C)).toBe(16_490_000);
    expect(inhFinalTax([row], 5 * EOK, HEIRS_C)).toBe(16_490_000);
  });

  it("대조군: 수증자를 corp-1 → corp-2로 바꾸기만 하면(가액 불변) 과세표준·⑩a 유지", async () => {
    const on = vi.fn();
    render(<Harness heirs={[...HEIRS_C, CORP2]} initial={[corpHistoryRow()]} onChange={on} />);
    const d = await open();
    donee(d, "corp-1");
    fireEvent.change(corpField(d), { target: { value: "33,000,000" } });
    donee(d, "corp-2");
    expect(last(on)[0]).toMatchObject({ doneeId: "corp-2", giftTaxBase: 2.5 * EOK, corporateGiftComputedTax: 33_000_000 });
  });
});

// ─────────────────── 상속인 삭제 · 「선택 안 함」 (사용자 결정 M-1 · M-2) ───────────────────

describe("[M-P] 수증자를 잃은 행 — 지우는 순간 auto 보정 · 그 행을 고칠 때 다시 계산 + 확인 필요 안내", () => {
  const prune = (rows: PriorGift[], heirs: Heir[]) =>
    pruneOrphanHeirReferences({ ...I_INITIAL, heirs, priorGifts: rows } as unknown as IFormState).priorGifts as PriorGift[];

  it("옛 저장분(표지 없음) 합산 자동값 35,000,000: 상속인 h1 삭제 순간 auto · 값 유지 · 계산은 수증자 재선택까지 막힘 · 다시 열면 안내 · 2.5억 → 단건 30,000,000", async () => {
    const pruned = prune([r18, r20], [SPOUSE, CHILD2]);
    expect(pruned[1]).toMatchObject({ doneeId: undefined, giftTaxPaid: 35_000_000, priorGiftTaxSource: "auto" });
    // 수증자를 잃은 행은 「상속인에게 증여」가 켜진 채 남는다 — 받은 상속인을 알 수 없어 수증자를 다시 고를 때까지 계산을 막는다
    // (사용자 결정 2026-12-17). 종전 이름·미성년 질문과 이름별 통산 값(36,684,700 / 32,010,000)은 켠 수동 행이 없어져 닿지 않는다 —
    // 이름 통산은 끈 행으로 __tests__/calc/prior-gift-manual-donee-name.anchor.test.ts가 본다.
    expect(inhFinalTax(pruned, 20 * EOK, [SPOUSE, CHILD2])).toBe(`⑧ 사전증여 1: ${MANUAL_HEIR_WITHOUT_DONEE_MESSAGE}`);
    const on = vi.fn();
    render(<Harness heirs={[SPOUSE, CHILD2]} initial={pruned} onChange={on} />);
    const d = await open(1);
    expect(autoNote(d)).toBe(true);
    expect(noDoneeNotice(d)).not.toBeNull();
    amt(d, 2.5 * EOK);
    expect(last(on)[1]).toMatchObject({ giftTaxPaid: 30_000_000, priorGiftTaxSource: "auto" });
  });

  it("앞 회차도 doneeId를 잃으면 앞 회차를 고쳐도 목록 갱신에서 빠진다(isAggregatable) — 안내로 덮는다", async () => {
    const pruned = prune([r18, r20], [SPOUSE, CHILD2]);
    const on = vi.fn();
    render(<Harness heirs={[SPOUSE, CHILD2]} initial={pruned} onChange={on} />);
    let d = await open(0);
    amt(d, 1.2 * EOK);
    expect(last(on)[1].giftTaxPaid).toBe(35_000_000);
    await close(d);
    d = await open(1);
    expect(noDoneeNotice(d)).not.toBeNull();
  });

  it("「선택 안 함」: 옛 저장분 합산 자동값 35,000,000 행의 수증자를 비우면 auto · 다시 열어 2.5억 → 30,000,000", async () => {
    const on = vi.fn();
    render(<Harness initial={[r18, r20]} onChange={on} />);
    let d = await open(1);
    donee(d, "");
    expect(last(on)[1]).toMatchObject({ doneeId: undefined, giftTaxPaid: 35_000_000, priorGiftTaxSource: "auto" });
    await close(d);
    d = await open(1);
    expect(autoNote(d)).toBe(true);
    amt(d, 2.5 * EOK);
    expect(last(on)[1].giftTaxPaid).toBe(30_000_000);
  });

  it("「선택 안 함」: 직접 친 값(표지 없음 · 자동값 아님 33,000,000)·manual 표지에는 auto를 붙이지 않는다", async () => {
    const on = vi.fn();
    render(<Harness initial={[r18, { ...r20, giftTaxPaid: 33_000_000 }, iRow({ giftDate: "2021-06-01", giftAmount: 1 * EOK, giftTaxPaid: 9_000_000, priorGiftTaxSource: "manual", doneeId: "sp", doneeRelation: "spouse" })]} onChange={on} />);
    let d = await open(1);
    donee(d, "");
    expect(last(on)[1].priorGiftTaxSource).toBeUndefined();
    await close(d);
    d = await open(2);
    donee(d, "");
    expect(last(on)[2].priorGiftTaxSource).toBe("manual");
  });

  it("M-2 안내 격자: 수증자 없는 자연인 일반 행만 — 수증자 있음·영리법인·특례 행은 안내 없음", async () => {
    const rows = [
      iRow({ giftAmount: 2 * EOK, giftTaxPaid: 20_000_000, doneeId: undefined }),
      iRow({ giftAmount: 2 * EOK, giftTaxPaid: 20_000_000 }),
      { giftDate: "2022-06-01", isHeir: false, beneficiaryType: "corporate", giftAmount: 3 * EOK, giftTaxPaid: 0, corporateGiftComputedTax: 50_000_000 } as PriorGift,
      iRow({ giftAmount: 5 * EOK, giftTaxPaid: 0, specialTreatmentType: "startup", doneeId: undefined }),
    ];
    render(<Harness heirs={HEIRS_C} initial={rows} onChange={vi.fn()} />);
    const shown: boolean[] = [];
    for (let i = 0; i < rows.length; i++) {
      const d = await open(i);
      shown.push(noDoneeNotice(d) !== null);
      await close(d);
    }
    expect(shown).toEqual([true, false, false, false]);
  });
});

// ───────────── 이력 행 표시 — 수증자 없음 안내 문구(사용자 결정 P-1) · 영리법인 ⑩a 직접 입력 배지(P-2) ─────────────

describe("[P] 이력에서 불러온 행 — 안내 문구·배지", () => {
  const historyNotice = (d: HTMLElement) => within(d).queryByTestId("gift-donee-unselected-history-notice");
  const badge = () => screen.getByTestId("prior-gift-table-row-0").textContent?.includes("📋 이력 기반") ?? false;

  it("P-1 전제: 수증자 없는 앞 회차 행은 같은 수증자 뒤 회차 자동 계산에서 빠진다 — 20,000,000(빠짐) vs 40,000,000(합산)", () => {
    const first = { giftDate: "2020-03-01", giftAmount: 3 * EOK, giftTaxPaid: 40_000_000, isHeir: true, doneeRelation: "lineal_descendant", sourceCalculationId: "rec1", giftTaxBase: 2.5 * EOK } as PriorGift;
    const second = iRow({ giftDate: "2022-03-01", giftAmount: 2 * EOK, giftTaxPaid: 0, priorGiftTaxBaseInputMode: undefined });
    expect(autoComputePriorGiftTaxInList([first, second], 1)).toBe(20_000_000);
    expect(autoComputePriorGiftTaxInList([{ ...first, doneeId: "h1" }, second], 1)).toBe(40_000_000);
  });

  it("P-1: 수증자 없는 이력 행은 이력용 안내만 · 수증자를 고르면 안내 없음(배지 유지) · 가액을 고쳐 배지가 지워지면 종전 M-2 안내", async () => {
    const row = { ...historyRow(R2), doneeId: undefined };
    expect(row.sourceCalculationId).toBeTruthy();
    const on = vi.fn();
    render(<Harness initial={[row]} onChange={on} />);
    const d = await open();
    expect(historyNotice(d)).not.toBeNull();
    expect(noDoneeNotice(d)).toBeNull();
    expect(badge()).toBe(true);
    donee(d, "h1");
    expect(historyNotice(d)).toBeNull();
    expect(noDoneeNotice(d)).toBeNull();
    expect(last(on)[0].sourceCalculationId).toBeTruthy();
    donee(d, "");
    expect(historyNotice(d)).not.toBeNull();
    amt(d, 2.5 * EOK);
    expect(last(on)[0].sourceCalculationId).toBeUndefined();
    expect(historyNotice(d)).toBeNull();
    expect(noDoneeNotice(d)).not.toBeNull();
    await close(d);
    expect(badge()).toBe(false);
  });

  it("P-2: 영리법인 이력 행에 ⑩a를 직접 치면 배지가 지워진다(일반 행 기납부와 같다) · 같은 값은 수정이 아니다 · 친 값 33,000,000은 manual 표지로 다시 열어 가액을 고쳐도 유지", async () => {
    const on = vi.fn();
    render(<Harness heirs={HEIRS_C} initial={[corpHistoryRow()]} onChange={on} />);
    let d = await open();
    donee(d, "corp-1");
    const linked = last(on)[0];
    expect(linked.sourceCalculationId).toBeTruthy();
    // 같은 값 입력은 React가 onChange를 부르지 않는다 — 순수 함수로 직접 단언한다(리뷰 nit)
    expect(hasUserEditedFields(linked, { ...linked, corporateGiftComputedTax: linked.corporateGiftComputedTax })).toBe(false);
    expect(hasUserEditedFields(linked, { ...linked, corporateGiftComputedTax: 33_000_000 })).toBe(true);
    fireEvent.change(corpField(d), { target: { value: "33,000,000" } });
    expect(last(on)[0]).toMatchObject({ corporateGiftComputedTax: 33_000_000, priorGiftTaxSource: "manual", sourceCalculationId: undefined });
    await close(d);
    expect(badge()).toBe(false);
    d = await open();
    amt(d, 3.1 * EOK);
    expect(last(on)[0].corporateGiftComputedTax).toBe(33_000_000);
    expect(inhFinalTax([last(on)[0]], 5 * EOK, HEIRS_C)).toBe(18_430_000);
  });
});

// ─────────────────────────── 증여 모드 무영향 · ⑫ 표지 보존(별건 O-2) ───────────────────────────

describe("[M-G] 증여 모드 무영향 · 표지는 ⑫를 통과하고 결정세액 동일", () => {
  it("증여 모드 행·동시증여 추가 건의 가액 수정은 표지를 쓰지 않는다", async () => {
    const on = vi.fn();
    function GiftHarness() {
      const [gifts, setGifts] = useState<PriorGift[]>([{ giftDate: "2020-06-01", isHeir: true, donor: "father", giftAmount: 0, giftTaxPaid: 0 } as PriorGift]);
      return <PriorGiftInput gifts={gifts} onChange={(g) => { on(g); setGifts(g); }} mode="gift" currentGiftDate="2026-03-01" currentDonor="father" />;
    }
    render(<GiftHarness />);
    amt(await open(), 2 * EOK);
    expect(last(on)[0].baseTaxPrefilled).toBe(true);
    expect("priorGiftTaxSource" in last(on)[0]).toBe(false);
    cleanup();
    const onSim = vi.fn();
    function Sim() {
      const [sub, setSub] = useState({ ...INITIAL_FORM, donor: "father", priorGifts: [{ giftDate: "2021-06-01", isHeir: true, donor: "father", giftAmount: 0, giftTaxPaid: 0 } as PriorGift] } as GiftSubFormState);
      return (
        <SimultaneousGiftCard index={0} sub={sub} mainDonor="sibling" earlierSubs={[]} mainGiftDate="2026-03-01" donee={INITIAL_FORM} onDoneeChange={() => {}} specialExclusionPriors={[]}
          onChange={(p) => setSub((s) => { const n = { ...s, ...p }; onSim(n.priorGifts); return n; })} onDelete={() => {}} />
      );
    }
    render(<Sim />);
    fireEvent.click(screen.getByText(/③ 비과세·사전증여/));
    amt(await open(0), 3 * EOK);
    expect(last(onSim)[0].baseTaxPrefilled).toBe(true);
    expect("priorGiftTaxSource" in last(onSim)[0]).toBe(false);
  });

  it("⑫ inheritanceTaxInputSchema는 표지를 보존(두 목록) · 표지 유무와 결정세액 37,830,000 동일", () => {
    // 종전 「strip」 단언을 반전했다 — ⑧·⑫ 공용 isLegacyGeneralAutoTax가 manual을 읽으므로 ⑫도 표지를 봐야 갈리지 않는다
    // (RO2612 별건 O 사용자 결정 O-2). 엔진은 표지를 무시한다 — 결정세액 동일 단언은 그대로.
    const row = iRow({ giftAmount: 2 * EOK, giftTaxPaid: 35_000_000, priorGiftTaxSource: "manual" });
    const plain = iRow({ giftAmount: 2 * EOK, giftTaxPaid: 35_000_000 });
    const input = JSON.parse(JSON.stringify({
      decedentType: "resident", deathDate: DEATH, estateItems: [{ id: "land", category: "real_estate_land", name: "토지", marketValue: 20 * EOK }],
      debtItems: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [],
      preGiftsWithin10Years: [row], heirs: HEIRS,
      // 배우자 실제 상속액 = 상속재산 전액(받을 수 있는 최대) — 공제는 법정상속분 한도로 정해진다. 검증 대상은 기본값이 아니다
      deductionInput: { heirs: HEIRS, spouseActualAmount: 20 * EOK, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
      creditInput: { priorGifts: [row], isFiledOnTime: true },
    }));
    const z = inheritanceTaxInputSchema.safeParse(input);
    expect(z.success).toBe(true);
    const data = z.data as unknown as { preGiftsWithin10Years: object[]; creditInput: { priorGifts: object[] } };
    expect((data.preGiftsWithin10Years[0] as PriorGift).priorGiftTaxSource).toBe("manual");
    expect((data.creditInput.priorGifts[0] as PriorGift).priorGiftTaxSource).toBe("manual");
    expect([inhFinalTax([row], 20 * EOK), inhFinalTax([plain], 20 * EOK)]).toEqual([37_830_000, 37_830_000]);
    // 저장·복원(sessionStorage JSON 왕복)·정제본은 표지를 보존한다
    expect(JSON.parse(JSON.stringify(row)).priorGiftTaxSource).toBe("manual");
    expect(normalizeInheritancePriorGifts([row])[0].priorGiftTaxSource).toBe("manual");
  });
});
