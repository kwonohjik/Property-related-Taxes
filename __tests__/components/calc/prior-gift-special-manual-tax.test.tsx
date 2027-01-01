/**
 * 상속세 사전증여 특례 행 — 직접 친 기납부 증여세가 예전 일반 산식 값과 같을 때 (RO2612 별건 O, 2026-12-11)
 *
 * 상증법 §28① 「증여 당시의 그 증여재산에 대한 증여세산출세액」 · 조특법 §30의5⑩(2020.5.19. 시행본 ⑨, 문구 동일)·§30의6⑤
 * (2020 시행본 ④) 준용 — 공제하는 세액은 그 회차에 매겨진 세액이고, 사용자가 친 값(manual 표지)은 그 사실값이다.
 *
 * 수정 전: ④ `applySpecialPriorGiftTaxMigration`이 표지를 읽지 않아, 특례 행에 친 값이 예전 일반 산식 자동값과 같으면 특례 자동값으로
 * 바꿨다 — 세액 칸은 친 값을 보이는데 공제는 다른 값(칸 ≠ 계산). 직접 입력 사유 행(§30의6② 다수 수증자·수증자 미선택)은 같은 값을
 * 치면 ⑧·⑫가 「예전 자동값」으로 막아 그 사실값으로는 계산할 수 없었다.
 *   - 메인 판단 O-1: ④는 manual 표지 행·이력 행(sourceCalculationId)을 바꾸지 않는다(교체 대상 확인·순서 필터 두 곳).
 *     ⑧은 ④ 정제본(InheritanceTaxForm buildInput)을, ⑫는 같은 body를 검사하고 route는 migration을 다시 돌리지 않는다 — 정합 유지.
 *   - 사용자 결정 O-2: ⑫ priorGiftSchema가 표지를 통과시키고 ⑧·⑫ 공용 `isLegacyGeneralAutoTax`는 manual이면 예전 값으로 보지 않는다.
 * 표지 없는 옛 저장분·auto 표지는 종전대로 교체·차단한다(사용자 결정 2-2 ②).
 *
 * 결정세액: normalizeInheritancePriorGifts → JSON 왕복 → ⑧ validateInheritanceTaxInput → ⑫ inheritanceTaxInputSchema →
 * calcInheritanceTax(토지, 상속인 배우자·자녀 2, 개시 2026-06-01).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useState } from "react";

vi.mock("@/lib/storage/calculation-repository", () => ({ calculationRepository: { list: vi.fn() } }));

import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { AggregationSummary } from "@/components/calc/prior-gift/AggregationSummary";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { applySpecialPriorGiftTaxMigration } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { normalizeInheritancePriorGifts } from "@/lib/calc/prior-gift-auto-tax";
import { refreshAggregatedPriorGiftTaxes } from "@/lib/calc/prior-gift-auto-tax";
import { specialPriorGiftDirectTaxReason } from "@/lib/calc/prior-gift-auto-tax";
import { SPECIAL_PRIOR_MULTI_DONEE_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { SPECIAL_PRIOR_NO_DONEE_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const EOK = 100_000_000;
const DEATH = "2026-06-01";
const CHILD = { id: "h1", relation: "child", name: "자녀", birthDate: "1990-01-01", residentNumber: "9001011000000" } as unknown as Heir;
const CHILD2 = { id: "h2", relation: "child", name: "자녀2", birthDate: "1992-01-01", residentNumber: "9201011000000" } as unknown as Heir;
const SPOUSE = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1960-01-01", residentNumber: "6001012000000" } as unknown as Heir;
const HEIRS = [SPOUSE, CHILD, CHILD2];

function Harness({ initial, onChange }: { initial: PriorGift[]; onChange: (g: PriorGift[]) => void }) {
  const [gifts, setGifts] = useState<PriorGift[]>(initial);
  return <PriorGiftInput gifts={gifts} onChange={(g) => { onChange(g); setGifts(g); }} mode="inheritance" heirs={HEIRS} currentDeathDate={DEATH} />;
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
const specialField = (d: HTMLElement) => within(d).getByLabelText(/§30의5⑩ — 자동/) as HTMLInputElement;
const generalField = (d: HTMLElement) => within(d).getByLabelText(/^기납부 증여세 \(자동/) as HTMLInputElement;
const iRow = (p: Partial<PriorGift>) =>
  ({ giftDate: "2020-06-01", isHeir: true, doneeId: "h1", beneficiaryType: "heir", doneeRelation: "lineal_descendant", priorGiftTaxBaseInputMode: "auto", giftAmount: 0, giftTaxPaid: 0, ...p }) as PriorGift;

type Run = { sent: number[]; v8: string | null; z12: { path: string; message: string }[]; final: number | null };
/** 운영 경로: ④ 정제본 → JSON 왕복 → ⑧ → ⑫ → 엔진 */
function run(rows: PriorGift[], land: number): Run {
  const gifts = normalizeInheritancePriorGifts(rows);
  const input = JSON.parse(JSON.stringify({
    decedentType: "resident", deathDate: DEATH, estateItems: [{ id: "land", category: "real_estate_land", name: "토지", marketValue: land }],
    debtItems: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [],
    preGiftsWithin10Years: gifts, heirs: HEIRS,
    // 배우자 실제 상속액 = 상속재산 전액(받을 수 있는 최대) — 공제는 법정상속분 한도로 정해진다. 검증 대상은 기본값이 아니다
    deductionInput: { heirs: HEIRS, spouseActualAmount: land, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  })) as InheritanceTaxInput;
  const v8 = validateInheritanceTaxInput(input);
  const z = inheritanceTaxInputSchema.safeParse(input);
  const z12 = z.success ? [] : z.error.issues.map((x) => ({ path: x.path.join("."), message: x.message }));
  const final = v8 === null && z.success ? calcInheritanceTax(input).finalTax : null;
  return { sent: gifts.map((g) => g.giftTaxPaid ?? 0), v8, z12, final };
}

// ─────────────────────────── 운영 경로 (O-1) ───────────────────────────

describe("[O-1] 특례 행 §30의5⑩ 칸에 예전 일반 산식 값과 같은 값을 친다 — 칸 = ④ = 공제", () => {
  it("창업자금 2020-06-01 5억 → 80,000,000: 다시 연 뒤에도 칸 80,000,000 · 합산 요약 80,000,000 · 토지 20억 132,959,285(수정 전 ④ 0 → 210,559,285)", async () => {
    const legacy = autoComputePriorGiftTax(5 * EOK, "lineal_descendant", "2020-06-01");
    expect(legacy).toBe(80_000_000);
    const base = iRow({ giftAmount: 5 * EOK });
    const on = vi.fn();
    render(<Harness initial={[{ ...base, giftTaxPaid: autoComputePriorGiftTaxInList([base], 0), priorGiftTaxSource: "auto" }]} onChange={on} />);
    let d = await open();
    fireEvent.click(within(d).getByRole("radio", { name: /창업자금/ }));
    expect(last(on)[0]).toMatchObject({ specialTreatmentType: "startup", giftTaxPaid: 0 });
    fireEvent.change(specialField(d), { target: { value: "80,000,000" } });
    expect(specialField(d).value).toBe("80,000,000");
    await close(d);
    d = await open();
    expect(specialField(d).value).toBe("80,000,000");
    await close(d);
    const rows = last(on);
    expect(rows[0]).toMatchObject({ giftTaxPaid: 80_000_000, priorGiftTaxSource: "manual", specialTreatmentType: "startup" });
    expect(render(<AggregationSummary gifts={rows} mode="inheritance" deathDate={DEATH} />).container.textContent).toContain(
      "기납부 증여세 합계 (§28 공제 대상)80,000,000",
    );
    expect(run(rows, 20 * EOK)).toEqual({ sent: [80_000_000], v8: null, z12: [], final: 132_959_285 });
  });

  it("가업승계 2020-06-01 20억 → 620,000,000: 토지 20억 0 · 토지 100억 3,072,475,000(수정 전 ④ 150,000,000 → 390,217,143 · 3,528,375,000)", async () => {
    expect(autoComputePriorGiftTax(20 * EOK, "lineal_descendant", "2020-06-01")).toBe(620_000_000);
    const base = iRow({ giftAmount: 20 * EOK });
    const on = vi.fn();
    render(<Harness initial={[{ ...base, giftTaxPaid: autoComputePriorGiftTaxInList([base], 0), priorGiftTaxSource: "auto" }]} onChange={on} />);
    let d = await open();
    fireEvent.click(within(d).getByRole("radio", { name: /가업승계/ }));
    expect(last(on)[0]).toMatchObject({ specialTreatmentType: "family_business", giftTaxPaid: 150_000_000 });
    fireEvent.change(specialField(d), { target: { value: "620,000,000" } });
    await close(d);
    d = await open();
    expect(specialField(d).value).toBe("620,000,000");
    await close(d);
    const rows = last(on);
    expect(rows[0]).toMatchObject({ giftTaxPaid: 620_000_000, priorGiftTaxSource: "manual" });
    expect(run(rows, 20 * EOK)).toEqual({ sent: [620_000_000], v8: null, z12: [], final: 0 });
    expect(run(rows, 100 * EOK).final).toBe(3_072_475_000);
  });

  it("일반 행에서 친 80,000,000(manual)은 창업자금으로 바꿔도 유지 — 이제 ④도 그 값을 쓴다: 토지 20억 132,959,285(수정 전 칸 80,000,000 · ④ 0 → 210,559,285)", async () => {
    const on = vi.fn();
    render(<Harness initial={[iRow({ giftAmount: 5 * EOK })]} onChange={on} />);
    let d = await open();
    // 같은 값으로 바꾸는 change는 onChange를 부르지 않는다 — 중간 키 입력을 거친다
    fireEvent.change(generalField(d), { target: { value: "8,000,000" } });
    fireEvent.change(generalField(d), { target: { value: "80,000,000" } });
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 80_000_000, priorGiftTaxSource: "manual" });
    fireEvent.click(within(d).getByRole("radio", { name: /창업자금/ }));
    expect(last(on)[0]).toMatchObject({ specialTreatmentType: "startup", giftTaxPaid: 80_000_000, priorGiftTaxSource: "manual" });
    await close(d);
    d = await open();
    expect(specialField(d).value).toBe("80,000,000");
    await close(d);
    expect(run(last(on), 20 * EOK)).toEqual({ sent: [80_000_000], v8: null, z12: [], final: 132_959_285 });
  });
});

// ─────────────────────────── ④ 순수 함수 격자 (O-1) ───────────────────────────

describe("[O-1] applySpecialPriorGiftTaxMigration — manual·이력 행은 바꾸지 않고, 표지 없음·auto는 종전대로", () => {
  const startup = (p: Partial<PriorGift>) => iRow({ specialTreatmentType: "startup", ...p });

  it("manual 행만 예전 값인 목록은 같은 배열(동일성) · 표지 없음·auto 단독 행은 특례 자동값 0으로 교체(결정 2-2 ②)", () => {
    const manual = [startup({ giftAmount: 5 * EOK, giftTaxPaid: 80_000_000, priorGiftTaxSource: "manual" })];
    expect(applySpecialPriorGiftTaxMigration(manual)).toBe(manual);
    for (const src of [undefined, "auto"] as const) {
      const rows = [startup({ giftAmount: 5 * EOK, giftTaxPaid: 80_000_000, priorGiftTaxSource: src })];
      expect(applySpecialPriorGiftTaxMigration(rows)[0].giftTaxPaid).toBe(0);
      expect(run(rows, 20 * EOK).final).toBe(210_559_285);
    }
  });

  it("연쇄 C — 앞 회차 manual 80,000,000(예전 값과 같음) 유지 · 뒤 회차(auto·표지 없음) 저장값 0은 §58② 한도 전 자동값이라 50,000,000으로: 187,902,857(한도 전 236,402,857 · 수정 전 0/50,000,000 → 265,502,857)", () => {
    const legacyF = autoComputePriorGiftTax(5 * EOK, "lineal_descendant", "2018-01-01");
    expect(legacyF).toBe(80_000_000);
    const front = startup({ giftDate: "2018-01-01", giftAmount: 5 * EOK, giftTaxPaid: legacyF, priorGiftTaxSource: "manual" });
    for (const src of ["auto", undefined] as const) {
      const rows = [front, startup({ giftAmount: 5 * EOK, giftTaxPaid: 0, priorGiftTaxSource: src })];
      // 뒤 회차 0 = 한도 전 자동값 max(0, 5천만 − 8천만). 지금 자동값 = 5천만 − min(8천만, 한도 5천만 × 앞 회차 과세표준 0 ÷ 5억 = 0)
      expect(run(rows, 20 * EOK)).toEqual({ sent: [80_000_000, 50_000_000], v8: null, z12: [], final: 187_902_857 });
    }
    // 목록 갱신: 앞 회차 가액을 고쳐도 manual은 유지 · 뒤 회차 auto는 다시 계산한다 — 상증법 §58② 한도(사용자 결정 2026-12-21,
    //   gift-special-prior-credit.ts) = 산출 (11억 − 5억) × 10% = 6천만 × 앞 회차 과세표준(6억 − 5억 = 1억) ÷ 6억 = 1천만 → 6천만 − 1천만.
    //   한도 전에는 친 값 80,000,000을 전액 빼서 0이었다.
    const rows = [front, startup({ giftAmount: 5 * EOK, giftTaxPaid: 0, priorGiftTaxSource: "auto" })];
    const out = refreshAggregatedPriorGiftTaxes(rows, [{ ...front, giftAmount: 6 * EOK }, rows[1]]);
    expect(out.map((g) => [g.giftTaxPaid, g.priorGiftTaxSource])).toEqual([[80_000_000, "manual"], [50_000_000, "auto"]]);
  });

  it("연쇄 D — 앞 회차 표지 없는 예전 값 5,000,000은 교체 · 뒤 회차 manual 55,000,000 유지: 282,824,285(수정 전 0/60,000,000 → 277,974,285)", () => {
    // 55,000,000은 앞 회차 예전 값 기준 특례 자동값과 같다 — 화면에서는 사용자가 직접 쳐야만 생기는 드문 값
    const front = startup({ giftDate: "2018-01-01", giftAmount: 1 * EOK, giftTaxPaid: autoComputePriorGiftTax(1 * EOK, "lineal_descendant", "2018-01-01") });
    expect(front.giftTaxPaid).toBe(5_000_000);
    const back = (p: Partial<PriorGift>) => startup({ giftAmount: 10 * EOK, giftTaxPaid: 55_000_000, ...p });
    expect(run([front, back({ priorGiftTaxSource: "manual" })], 20 * EOK)).toEqual({ sent: [0, 55_000_000], v8: null, z12: [], final: 282_824_285 });
    // 대조군: 뒤 회차 auto 표지는 앞 회차 교체에 따라 다시 계산(auto까지 지키는 실수 방지)
    expect(run([front, back({ priorGiftTaxSource: "auto" })], 20 * EOK)).toEqual({ sent: [0, 60_000_000], v8: null, z12: [], final: 277_974_285 });
    // 이력에서 불러온 뒤 회차(sourceCalculationId)도 다시 계산하지 않는다(별건 3 원칙) · 이력 링크 + manual도 같다
    expect(run([front, back({ sourceCalculationId: "calc-1" })], 20 * EOK).sent).toEqual([0, 55_000_000]);
    expect(run([front, back({ sourceCalculationId: "calc-1", priorGiftTaxSource: "manual" })], 20 * EOK).sent).toEqual([0, 55_000_000]);
  });

  it("전제 가드 — 서버 route는 migration·정제본을 다시 돌리지 않는다(⑧·⑫·엔진이 같은 ④ 정제본을 본다)", () => {
    const src = readFileSync(join(process.cwd(), "app/api/calc/inheritance/route.ts"), "utf8");
    // 금지: 표지(priorGiftTaxSource)·이력 행에 따라 달라지는 이관·fallback·합산 정제 — 화면 저장분 전용이다.
    expect(src).not.toMatch(/applySpecialPriorGiftTaxMigration|normalizeInheritancePriorGifts|applyCorporateGiftTaxFallback/);
    // 허용(RO2612 별건 Q 후속, 2026-12-13): 영리법인 행 과세표준 = 가액 — 표지와 무관하고 멱등이라 API 직접 호출에도 같은 값을 준다.
    // prior-gift-auto-tax에서 가져오는 것은 이 하나뿐이어야 한다.
    expect([...src.matchAll(/import \{([^}]*)\} from "@\/lib\/calc\/prior-gift-auto-tax"/g)].map((m) => m[1].trim())).toEqual(["applyCorporateGiftTaxBase"]);
    const form = readFileSync(join(process.cwd(), "components/calc/InheritanceTaxForm.tsx"), "utf8");
    expect(form).toMatch(/const normalizedPriorGifts = priorGiftsForFiling\(filingStatus, form\.isUnderReported, normalizeInheritancePriorGifts\(form\.priorGifts, form\.heirs\)\);/);
  });
});

// ─────────────────────────── ⑧↔⑫ 격자 (O-2) ───────────────────────────

describe("[O-2] 직접 입력 사유 행 × 표지 × 예전 값 같음/다름 — ⑧과 ⑫가 같은 판정", () => {
  const LEG_FB = autoComputePriorGiftTax(50 * EOK, "lineal_descendant", "2021-06-01");
  const LEG_SU = autoComputePriorGiftTax(5 * EOK, "lineal_descendant", "2020-06-01");
  const fb = (doneeId: string, giftTaxPaid: number, src?: "auto" | "manual") =>
    iRow({ giftDate: "2021-06-01", giftAmount: 50 * EOK, giftTaxBase: 40 * EOK, priorGiftTaxBaseInputMode: "manual", specialTreatmentType: "family_business", doneeId, giftTaxPaid, priorGiftTaxSource: src });
  const cases = {
    // 사유 없음 — ④가 예전 값(표지 없음·auto)을 특례 자동값 0으로 바꾼다
    none: { rows: (v: number, src?: "auto" | "manual") => [iRow({ giftAmount: 5 * EOK, specialTreatmentType: "startup", giftTaxPaid: v, priorGiftTaxSource: src })], legacy: LEG_SU, land: 20 * EOK, note: null },
    // §30의6② 다수 수증자 — 둘째 행은 예전 값이 아닌 직접 입력값
    multi_donee: { rows: (v: number, src?: "auto" | "manual") => [fb("h1", v, src), fb("h2", 300_000_000, "manual")], legacy: LEG_FB, land: 200 * EOK, note: SPECIAL_PRIOR_MULTI_DONEE_NOTE },
    // 수증자 미선택 — 상속인이 아닌 사람(토글 꺼짐 · legatee)
    no_donee: {
      rows: (v: number, src?: "auto" | "manual") => [iRow({ giftAmount: 5 * EOK, specialTreatmentType: "startup", doneeId: undefined, isHeir: false, beneficiaryType: "legatee", giftTaxPaid: v, priorGiftTaxSource: src })],
      legacy: LEG_SU, land: 20 * EOK, note: SPECIAL_PRIOR_NO_DONEE_NOTE,
    },
  } as const;

  it("예전 값: 가업 2021 50억 2,015,000,000 · 창업 2020 5억 80,000,000 · 사유 판정", () => {
    expect([LEG_FB, LEG_SU]).toEqual([2_015_000_000, 80_000_000]);
    expect(specialPriorGiftDirectTaxReason(cases.none.rows(LEG_SU), 0)).toBeNull();
    expect(specialPriorGiftDirectTaxReason(cases.multi_donee.rows(LEG_FB), 0)).toBe("multi_donee");
    expect(specialPriorGiftDirectTaxReason(cases.no_donee.rows(LEG_SU), 0)).toBe("no_donee");
  });

  for (const reason of ["none", "multi_donee", "no_donee"] as const) {
    for (const src of [undefined, "auto", "manual"] as const) {
      for (const same of [true, false]) {
        const blocked = reason !== "none" && src !== "manual" && same;
        it(`${reason} × 표지 ${src ?? "없음"} × 예전 값 ${same ? "같음" : "다름"} → ${blocked ? "⑧·⑫ 차단" : "⑧·⑫ 통과"}`, () => {
          const c = cases[reason];
          const r = run(c.rows(same ? c.legacy : c.legacy + 1, src), c.land);
          if (blocked) {
            expect(r.v8).toBe(`사전증여 1: ${c.note}`);
            expect(r.z12).toContainEqual({ path: "preGiftsWithin10Years.0.giftTaxPaid", message: c.note });
            expect(r.z12).toContainEqual({ path: "creditInput.priorGifts.0.giftTaxPaid", message: c.note });
          } else {
            expect(r.v8).toBeNull();
            expect(r.z12).toEqual([]);
            // manual 사실값은 ④가 그대로 보낸다(격자 혼자서도 「친 값 보존」을 고정)
            if (src === "manual" && same) expect(r.sent[0]).toBe(c.legacy);
          }
        });
      }
    }
  }

  it("E1 다수 수증자 manual 2,015,000,000 → 통과 10,158,325,000 · E2 수증자 미선택 창업 manual 80,000,000 → 통과 208,688,571(수정 전 둘 다 ⑧·⑫ 차단)", () => {
    expect(run(cases.multi_donee.rows(LEG_FB, "manual"), 200 * EOK)).toEqual({ sent: [2_015_000_000, 300_000_000], v8: null, z12: [], final: 10_158_325_000 });
    expect(run(cases.no_donee.rows(LEG_SU, "manual"), 20 * EOK)).toEqual({ sent: [80_000_000], v8: null, z12: [], final: 208_688_571 });
  });

  it("⑫는 표지를 두 목록 모두 보존한다 — 술어만 바꾸고 Zod를 빼면 ⑧ 통과·⑫ 400으로 갈린다", () => {
    const row = cases.multi_donee.rows(LEG_FB, "manual")[0];
    const z = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify({
      decedentType: "resident", deathDate: DEATH, estateItems: [{ id: "land", category: "real_estate_land", name: "토지", marketValue: 20 * EOK }],
      debtItems: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions: [],
      preGiftsWithin10Years: [{ ...row, specialTreatmentType: undefined }], heirs: HEIRS,
      // 배우자 실제 상속액 = 상속재산 전액(받을 수 있는 최대) — 공제는 법정상속분 한도로 정해진다. 검증 대상은 기본값이 아니다
      deductionInput: { heirs: HEIRS, spouseActualAmount: 20 * EOK, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
      creditInput: { priorGifts: [{ ...row, specialTreatmentType: undefined }], isFiledOnTime: true },
    })));
    expect(z.success).toBe(true);
    const data = z.data as unknown as { preGiftsWithin10Years: PriorGift[]; creditInput: { priorGifts: PriorGift[] } };
    expect([data.preGiftsWithin10Years[0].priorGiftTaxSource, data.creditInput.priorGifts[0].priorGiftTaxSource]).toEqual(["manual", "manual"]);
  });
});

describe("직접 입력이 필요한 특례 행에 친 0 (사용자 결정 2027-01-01 #26)", () => {
  it("0을 치면 「0」이 남고 신고서 확인 안내가 나온다 — 지우면 안내가 사라진다", async () => {
    const onChange = vi.fn();
    const row = (doneeId: string) =>
      iRow({ doneeId, giftDate: "2021-06-01", giftAmount: 30 * EOK, specialTreatmentType: "family_business", giftTaxBase: 2_750_000_000, priorGiftTaxBaseInputMode: "manual" });
    render(<Harness initial={[row("h1"), row("h2")]} onChange={onChange} />);
    const dialog = await open(0);
    expect(within(dialog).queryByTestId("prior-gift-special-zero-tax")).toBeNull();
    fireEvent.change(specialField(dialog), { target: { value: "0" } });
    fireEvent.blur(specialField(dialog));
    expect(last(onChange)[0]).toMatchObject({ giftTaxPaid: 0, priorGiftTaxSource: "manual" });
    expect(specialField(dialog).value).toBe("0");
    expect(within(dialog).getByTestId("prior-gift-special-zero-tax").textContent).toContain("산출세액이 0원인지 확인하세요");
    fireEvent.change(specialField(dialog), { target: { value: "" } });
    fireEvent.blur(specialField(dialog));
    expect(last(onChange)[0].priorGiftTaxSource).toBe("auto");
    expect(within(dialog).queryByTestId("prior-gift-special-zero-tax")).toBeNull();
  });
});
