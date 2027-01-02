/**
 * anchor — §104⑤ 합산 화면의 기본공제: «두 계산 밖에서 이미 쓴 연 250만원»을 다시 빼지 않는다 (T27-17).
 *
 * 「소득세법」 §103① — 제1호 소득(부동산·기타자산)에서 과세기간에 연 250만원. 2027.1.1. 이후 장기거주주택이 포함되면 연 2,500만원이고
 * 250만원 초과분은 그 주택의 양도소득금액에서만 뺀다.
 *
 * 화면이 배분안을 만들 때 저장된 「기사용 기본공제」(부동산 `annualBasicDeductionUsed` · 기타자산 `realEstateGroupBasicDeductionUsed`)를
 * 0 또는 250만원으로 덮어써, 밖에서 이미 쓴 금액을 한 번 더 뺐다. 다시 계산(doRecalc)도 같은 값을 0으로 덮었다.
 *
 * 격자의 «정답»은 검증 대상 코드를 거치지 않고 두 계산기 route를 직접 불러 만든다(밖에서 쓴 금액을 아는 시나리오).
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});

import { pickBestAllocation } from "@/lib/calc/cross-104-5-allocation";
import { generalBasicDeductionOf, resolveOutsideBasicDeduction } from "@/lib/calc/cross-104-5-history";
import { recalcRealEstate, recalcOtherAsset } from "@/lib/calc/cross-104-5-recalc";
import { callCross1045API } from "@/lib/calc/cross-104-5-api";
import { extractRealEstateSide, extractOtherAssetSide } from "@/lib/calc/cross-104-5-adapter";
import { buildCrossInjection } from "@/lib/calc/cross-102-2-apply";
import { FULL, records, runOa, runRe, stubCrossRoutes, type ReShape } from "./_helpers/cross-104-5-outside-basic-deduction";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

beforeEach(stubCrossRoutes);
afterEach(() => vi.unstubAllGlobals());

const generalOf = (r: J) => r.basicDeduction - (r.longResidenceBasicDeduction ?? 0);

/** 정답 — 밖에서 쓴 금액(total · 그중 일반분 g)을 알 때: 남은 일반분을 한쪽에 몰아준 두 안 중 세액이 작은 쪽. */
const refCache = new Map<string, Promise<number>>();
function reference(year: number, total: number, shape: ReShape, oaLoss: boolean): Promise<number> {
  const key = JSON.stringify([year, total, shape, oaLoss]);
  let hit = refCache.get(key);
  if (!hit) {
    hit = (async () => {
      const g = Math.min(FULL, total);
      const built = buildCrossInjection(await runRe(year, total, shape), await runOa(year, g, oaLoss));
      const inj = built.ok && built.injection.outcome.appliedAcrossEngines ? built.injection : null;
      const taxes: number[] = [];
      for (const [reUsed, oaUsed] of [[total, FULL], [Math.max(total, FULL), g]]) {
        const re = extractRealEstateSide((await runRe(year, reUsed, shape, inj?.realEstateExternalRows)) as J);
        const oa = extractOtherAssetSide((await runOa(year, oaUsed, oaLoss, inj?.otherAssetIncomes[0])) as J);
        if (!re.ok || !oa.ok) throw new Error("기준값 추출 실패");
        taxes.push((await callCross1045API({ taxYear: year, realEstate: re.side, otherAsset: oa.side })).calculatedTax);
      }
      return Math.min(...taxes);
    })();
    refCache.set(key, hit);
  }
  return hit;
}

// ── 보고서 시료 ───────────────────────────────────────────────────

describe("T27-17 보고서 시료 — 장기거주주택을 먼저 팔아 1,350만원을 쓴 해", () => {
  it("부동산(토지 차손 · 기사용 1,350만) + 기타자산(차익 · 기사용 250만) → 공제를 다시 빼지 않는다", async () => {
    const shape = { loss: true, house: false };
    const out = await pickBestAllocation(await records(2027, 13_500_000, FULL, shape, false));
    // 1.2억 − 차손 3천만 = 9천만 × 35% − 1,544만 (수정 전 15,240,000 — 250만원을 한 번 더 뺐다)
    expect(out.best.cross.calculatedTax).toBe(16_060_000);
    expect(generalBasicDeductionOf(out.best.otherAsset)).toBe(0);
  });

  it("2026년 — 기사용이 정확히 250만원이면 어느 쪽에서도 다시 빼지 않는다", async () => {
    const shape = { loss: true, house: false };
    const out = await pickBestAllocation(await records(2026, FULL, FULL, shape, false));
    expect(out.best.cross.calculatedTax).toBe(16_060_000);
    for (const c of out.candidates) {
      expect([generalBasicDeductionOf(c.otherAsset), c.realEstate.basicDeduction]).toEqual([0, 0]);
    }
  });
});

// ── 격자 ─────────────────────────────────────────────────────────

type Entry = "excl" | "incl" | "zero";
const ENTRIES: Entry[] = ["excl", "incl", "zero"];

interface Row { year: number; total: number; shape: ReShape; oaLoss: boolean; aMode: Entry; bMode: Entry }

async function judge({ year, total, shape, oaLoss, aMode, bMode }: Row) {
  const g = Math.min(FULL, total);
  if (aMode === "incl" && bMode === "incl") return null; // 서로를 적는 입력은 만들 수 없다(순환)
  let a = aMode === "excl" ? total : 0;
  let b = bMode === "excl" ? g : 0;
  if (aMode === "incl") a = total + (await runOa(year, b, oaLoss)).basicDeduction;
  if (bMode === "incl") b = g + generalOf(await runRe(year, a, shape));
  if (year < 2027 && a > FULL) return null; // ⑧·⑫가 막아 저장되지 않는다
  const input = await records(year, a, b, shape, oaLoss);
  // 저장값이 서로 맞지 않으면 추측하지 않고 던진다 — 그때는 화면처럼 «아는 금액»을 입력해 다시 돌린다.
  let asked = false;
  const out = await pickBestAllocation(input).catch((e: unknown) => {
    if (!String(e).includes("두 계산 밖에서 이미 쓴 기본공제를 입력하세요")) throw e;
    asked = true;
    return pickBestAllocation({ ...input, outsideUsed: g });
  });
  const truthful = (aMode !== "zero" || total === 0) && (bMode !== "zero" || g === 0);
  return {
    a, b, truthful, asked,
    used: out.outsideBasicDeduction.used,
    want: g,
    tax: out.best.cross.calculatedTax,
    wantTax: await reference(year, total, shape, oaLoss),
  };
}

const grid: { year: number; total: number; house: boolean }[] = [
  ...[0, 1_000_000, FULL].map((total) => ({ year: 2026, total, house: false })),
  // 13_500_000 = 장기거주주택 초과분까지 밖에서 쓴 경우(2027)
  ...[0, 1_000_000, FULL, 13_500_000].flatMap((total) => [false, true].map((house) => ({ year: 2027, total, house }))),
];
const LOSS = [
  { name: "차손 없음", re: false, oa: false },
  { name: "부동산 차손", re: true, oa: false },
  { name: "기타자산 차손", re: false, oa: true },
];

describe.each(grid)("격자 $year년 · 밖에서 쓴 금액 $total · 장기거주주택 $house", ({ year, total, house }) => {
  it.each(LOSS)("$name", async ({ re, oa }) => {
    const wrong: unknown[] = [];
    for (const aMode of ENTRIES) {
      for (const bMode of ENTRIES) {
        const r = await judge({ year, total, shape: { loss: re, house }, oaLoss: oa, aMode, bMode });
        if (!r) continue;
        const exact = r.tax === r.wantTax && r.used === r.want;
        // 적어야 할 금액을 모두 적었으면 묻지 않는다. 물어본 경우에는 입력한 금액으로 정답이어야 한다.
        if (r.truthful && r.asked) wrong.push({ aMode, bMode, reason: "불필요한 입력 요구", ...r });
        // 부동산 칸이 250만원을 넘으면 그 칸 그대로 계산한다(장기거주주택 초과분까지 쓴 합계라 덮지 않는다 — 종전 동작).
        if (r.asked && !exact && r.a <= FULL) wrong.push({ aMode, bMode, reason: "입력했는데 오답", ...r });
        if (exact || r.asked) continue;
        // 적어야 할 금액을 모두 적었으면(밖에서 쓴 금액 · 다른 쪽 공제 포함 여부) 정답이어야 한다.
        // 한쪽을 비운 입력은 저장값만으로 가를 수 없을 수 있다 — 그때는 화면 안내가 뜨도록 0이 아닌 칸이 있어야 한다.
        if (r.truthful) wrong.push({ aMode, bMode, ...r });
        // 두 칸 다 0이면 화면도 밖에서 쓴 금액을 알 길이 없다 — 0으로 보는지만 확인한다.
        else if (r.a === 0 && r.b === 0 && r.used !== 0) wrong.push({ aMode, bMode, ...r });
      }
    }
    expect(wrong).toEqual([]);
  }, 30_000);
});

// ── 다시 계산(doRecalc) 단독 경로 ──────────────────────────────────

describe("다시 계산 — 배분을 주입하지 않으면 저장한 기사용 금액을 그대로 쓴다", () => {
  it("부동산·기타자산 모두 0으로 덮지 않는다", async () => {
    const r = await records(2027, FULL, FULL, { loss: false, house: false }, false);
    const re = await recalcRealEstate(r.realEstateRecord);
    const oa = await recalcOtherAsset(r.otherAssetRecord);
    expect([re.basicDeduction, generalBasicDeductionOf(oa)]).toEqual([0, 0]);
  });
});

// ── 저장값이 서로 맞지 않는 입력 — 추측해 계산하지 않는다 ───────────────

describe("저장값이 서로 맞지 않으면 통산·배분은 금액을 받기 전에는 계산하지 않는다", () => {
  // 기타자산(3월)을 먼저 팔고, 다른 양도에서 일부를 쓴 뒤 부동산(9월)을 판 경우 — 부동산 칸 = 기타자산 공제 + 그 사이 사용분
  it.each([2026, 2027])("%i년: 부동산 칸 200만 · 기타자산 칸 0 — 입력 없이는 던지고, 실제 금액 50만이면 그 나머지를 공제한다", async (year) => {
    const shape = { loss: false, house: false };
    const input = await records(year, 2_000_000, 0, shape, false);
    const oaGeneral = (await runOa(year, 0, false)).basicDeduction;
    const consistentByAccident = oaGeneral === 2_000_000;
    if (!consistentByAccident) {
      await expect(pickBestAllocation(input)).rejects.toThrow("두 계산 밖에서 이미 쓴 기본공제를 입력하세요");
    }
    const out = await pickBestAllocation({ ...input, outsideUsed: 500_000 });
    expect(out.outsideBasicDeduction.used).toBe(500_000);
    expect(out.best.cross.calculatedTax).toBe(await reference(year, 500_000, shape, false));
  });
});

describe("각 칸이 상대 계산의 공제액과 같고 합이 250만원 이하면 정하지 않는다", () => {
  const resolve = (re: number, oa: number, reGeneral: number, oaGeneral: number) =>
    resolveOutsideBasicDeduction({ saved: { realEstate: re, otherAsset: oa }, realEstateGeneral: reGeneral, otherAssetGeneral: oaGeneral });

  it("125만/125만 · 공제 125만/125만 — 밖에서 0일 수도 125만일 수도 있어 묻는다", () => {
    expect(resolve(1_250_000, 1_250_000, 1_250_000, 1_250_000).consistent).toBe(false);
  });

  it("두 칸이 같아도 상대 공제액과 다르면 그 금액이다", () => {
    expect(resolve(1_000_000, 1_000_000, 1_500_000, 1_500_000)).toMatchObject({ used: 1_000_000, consistent: true });
    expect(resolve(2_500_000, 2_500_000, 0, 0)).toMatchObject({ used: 2_500_000, consistent: true });
    expect(resolve(0, 0, 2_500_000, 2_500_000)).toMatchObject({ used: 0, consistent: true });
  });
});
