/**
 * §45의3 ⑩3호 잔여에 ⑭ — 단일 술어 `isRcSec14Candidate`를 ④ 변환·⑧ validate·⑫ Zod·엔진이 같이 쓰는지 고정한다(3중 패턴).
 *
 * ⭐ ⑧↔⑫ 격자: {⑩ 호 조합 5종} × {⑭ 입력 4종(1호·2호·3호·4호)} × {정상·결함 값} = 40칸 — 같은 폼이 두 층에서 다르게 판정되지 않는다.
 * 기획재정부 재산세제과-228: ⑩3호만 고른 매출처는 ⑩ 금액을 뺀 잔여에 ⑭를 적용하므로 ⑭ 박스가 열린다(전액 호가 하나라도 있으면 닫힘).
 */
import { describe, it, expect } from "vitest";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { isRcSec14Visible } from "@/lib/calc/gift-deemed-rc-graph-gate";
import { isRcSec14Candidate } from "@/lib/tax-engine/gift-deemed/related-corp-helpers";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import type { DeemedGiftInput } from "@/lib/tax-engine/gift-deemed/types";

type Rec = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Row = DeemedFormState["rcIntermediaryCorps"][number];
type Sales = DeemedFormState["rcSalesPartners"][number];

const owner = (individualId: string, ratioPctStr: string) => ({ individualId, ratioPctStr, dividendIncomeStr: "" });
const facts2 = { holdingCompany: true, beneficiaryIsSubOrGrandchild: true, partnerIsOtherSubOrGrandchild: true };
const facts4 = { childCorpRelation: true, noRulingHolding: true, noCrossHolding: true, noInterveningHolding: true };
const rowH = (): Row => ({ id: "rowH", corpShareholderId: "rowH", stakeInBeneficiaryPctStr: "", distributableProfitStr: "", upperOnly: true, name: "H", owners: [owner("gap", "50"), owner("eul", "20")], corpOwners: [] }) as Row;
const rowC = (): Row => ({ id: "rowC", corpShareholderId: "C", stakeInBeneficiaryPctStr: "60", distributableProfitStr: "", owners: [], corpOwners: [{ upperRowId: "rowH", ratioPctStr: "100" }] }) as Row;
const salesX: Sales = { id: "X", name: "비특수", salesAmountStr: "3000000000", isRelated: false, exclusionTypes: [], beneficiaryStakePctStr: "", intermediaryCorpShareholderId: "", rulingStakes: [] } as Sales;

const TYPE_COMBOS: string[][] = [[], ["sec10_3"], ["sec10_3", "sec10_5"], ["sec10_5"], ["sec10_1"]];
type Clause = "n1" | "n2" | "n3" | "n4";
const CLAUSES: Clause[] = ["n1", "n2", "n3", "n4"];

/** ⑭ 입력 1종만 채운 매출처 B(70억) — `bad`면 결함 값(비율 0) */
function salesB(types: string[], clause: Clause, bad: boolean): Sales {
  const base: Rec = { id: "B", name: "B", salesAmountStr: "7000000000", isRelated: true, exclusionTypes: types, beneficiaryStakePctStr: types.includes("sec10_3") ? "30" : "", intermediaryCorpShareholderId: "", rulingStakes: [] };
  const pct = bad ? "0" : "40";
  if (clause === "n1") base.intermediaryCorpShareholderId = "C";
  if (clause === "n3") base.rulingStakes = [{ shareholderId: "gap", ratioPctStr: pct }];
  if (clause === "n2") base.sec14n2 = { viaRowId: "rowH", stakePctStr: pct, facts: facts2 };
  if (clause === "n4") base.sec14n4 = { viaRowId: "rowH", stakePctStr: pct, facts: facts4 };
  return base as Sales;
}

function form(partner: Sales): DeemedFormState {
  return {
    ...INITIAL_DEEMED,
    type: "related_corp",
    giftDate: "2025-12-31",
    rcEnterpriseSize: "small",
    rcTotalSalesStr: "10000000000",
    rcPreTaxAdjOperatingIncomeStr: "2000000000",
    rcTaxableIncomeStr: "2000000000",
    rcCorporateTaxNetStr: "400000000",
    rcShareholders: [
      { id: "gap", name: "갑", relation: "self", directRatioPctStr: "0", isCorporate: false },
      { id: "eul", name: "을", relation: "relative", directRatioPctStr: "0", isCorporate: false },
      { id: "C", name: "C", relation: "other", directRatioPctStr: "60", isCorporate: true },
      { id: "byung", name: "병", relation: "other", directRatioPctStr: "40", isCorporate: false },
    ],
    rcIntermediaryCorps: [rowH(), rowC()],
    rcSalesPartners: [partner, salesX],
  } as unknown as DeemedFormState;
}

describe("단일 술어 — ④ 전송 게이트 = ⑤ 렌더 게이트 = 엔진 판정", () => {
  for (const types of TYPE_COMBOS)
    it(`⑩ ${JSON.stringify(types)}: isRcSec14Visible = isRcSec14Candidate`, () => {
      const row = salesB(types, "n3", false);
      expect(isRcSec14Visible(row)).toBe(isRcSec14Candidate({ isRelated: true, exclusionTypes: types }));
    });
});

describe("⑧↔⑫ 격자 {⑩ 호 5종} × {⑭ 1·2·3·4호} × {정상·결함} — 같은 폼을 두 층이 같게 판정한다", () => {
  for (const types of TYPE_COMBOS)
    for (const clause of CLAUSES)
      for (const bad of [false, true]) {
        it(`⑩ ${JSON.stringify(types)} · ⑭${clause.slice(1)}호 ${bad ? "결함(비율 0)" : "정상"}`, () => {
          const f = form(salesB(types, clause, bad));
          const body = JSON.parse(JSON.stringify(buildDeemedGiftInput(f))) as Rec;
          const sent = body.salesPartners[0];
          const visible = isRcSec14Visible(f.rcSalesPartners[0]);
          // ④: 열린 게이트에서만 ⑭ 키가 나간다(⑩ 전액 호를 고르면 값이 폼에 남아도 전송되지 않는다)
          const keyOf: Record<Clause, string> = { n1: "intermediaryCorpShareholderId", n2: "sec14n2", n3: "rulingShareholderStakes", n4: "sec14n4" };
          expect(sent[keyOf[clause]] !== undefined).toBe(visible);
          // ⑧ ↔ ⑫ — 모순 금지 방향: ⑧(클라이언트)이 통과시킨 폼을 ⑫(서버)가 막으면 안 된다. ⑧이 더 엄격한 것(비율 0 등)은 허용
          const eight = validateDeemedInput(f);
          const twelve = deemedGiftInputSchema.safeParse(body).success;
          if (eight === null) expect(twelve).toBe(true);
          if (!twelve) expect(eight).not.toBeNull();
          // 결함 값은 열린 게이트(또는 그 값이 검증 대상인 호)에서만 막힌다 — 닫힌 게이트에서는 ⑧도 ⑫도 보지 않는다
          if (bad && !visible && clause !== "n1") expect(eight).toBeNull();
          if (bad && visible && clause !== "n1") expect(eight).not.toBeNull();
        });
      }
});

describe("엔진 — ⑩3호 매출처의 ⑭ 값이 계산에 도달한다 (④→⑫→엔진)", () => {
  it("⑩3호 + ⑭3호(갑 40%): 잔여 49억… 값이 ⑭ 없는 ⑩3호 매출처보다 작아진다", () => {
    const run = (p: Sales): number => {
      const f = form(p);
      const parsed = deemedGiftInputSchema.safeParse(JSON.parse(JSON.stringify(buildDeemedGiftInput(f))));
      expect(parsed.success).toBe(true);
      return (calcDeemedGift(parsed.data as unknown as DeemedGiftInput) as { deemedGiftValue: number }).deemedGiftValue;
    };
    const without = run(salesB(["sec10_3"], "n1", false) && { ...salesB(["sec10_3"], "n3", false), rulingStakes: [] } as Sales);
    const withN3 = run(salesB(["sec10_3"], "n3", false));
    expect(withN3).toBeLessThan(without);
    // ⑩ 전액 호를 더하면 ⑭ 값은 무시된다(잔여 0 · 게이트 닫힘) — ⑭3호 없는 것과 같다
    const full = run({ ...salesB(["sec10_3", "sec10_5"], "n3", false) } as Sales);
    const fullNoStake = run({ ...salesB(["sec10_3", "sec10_5"], "n3", false), rulingStakes: [] } as Sales);
    expect(full).toBe(fullNoStake);
  });
});

describe("외국인투자기업·외국법인 토글 (E-6) — ④ 전송·⑫ 통과·엔진 도달", () => {
  const base = () => form({ ...salesB([], "n3", false), rulingStakes: [] } as Sales);
  it("OFF·키 누락: body에 키가 없다 / ON: beneficiaryForeignExcluded true", () => {
    const off = JSON.parse(JSON.stringify(buildDeemedGiftInput(base()))) as Rec;
    expect("beneficiaryForeignExcluded" in off).toBe(false);
    const legacy = { ...base() } as Rec;
    delete legacy.rcBeneficiaryForeign; // 구 폼(sessionStorage 복원) — 키 누락 = OFF
    expect("beneficiaryForeignExcluded" in (JSON.parse(JSON.stringify(buildDeemedGiftInput(legacy as DeemedFormState))) as Rec)).toBe(false);
    const on = JSON.parse(JSON.stringify(buildDeemedGiftInput({ ...base(), rcBeneficiaryForeign: true }))) as Rec;
    expect(on.beneficiaryForeignExcluded).toBe(true);
  });

  it("⑫는 키를 strip하지 않고(엔진 도달) 엔진은 «수혜법인 제외» 결과를 돌려준다 · ⑧은 종전 검증을 그대로 요구한다(UI Q-1 a)", () => {
    const f = { ...base(), rcBeneficiaryForeign: true };
    expect(validateDeemedInput(f)).toBeNull();
    const parsed = deemedGiftInputSchema.safeParse(JSON.parse(JSON.stringify(buildDeemedGiftInput(f))));
    expect(parsed.success).toBe(true);
    const res = calcDeemedGift(parsed.data as unknown as DeemedGiftInput) as Rec;
    expect(res.beneficiaryExcluded).toBe(true);
    expect(res.applied).toBe(false);
    expect(res.deemedGiftValue).toBe(0);
    // 토글 ON이어도 필수 입력(총매출)을 비우면 ⑧이 막는다
    expect(validateDeemedInput({ ...f, rcTotalSalesStr: "" })).not.toBeNull();
  });
});

describe("⑩3호 «수혜법인의 이 매출처 주식보유비율» — ⑧과 ⑫(서버)가 같은 술어로 막는다 (누락·0·50% 이상, ④ 반올림 경계 포함)", () => {
  const withStake = (stake: string): DeemedFormState => form({ ...salesB(["sec10_3"], "n3", false), beneficiaryStakePctStr: stake } as Sales);
  const wire = (f: DeemedFormState) => JSON.parse(JSON.stringify(buildDeemedGiftInput(f))) as Rec;

  it.each([
    ["누락(빈 칸)", ""],
    ["0", "0"],
    ["50(⑩2호 구간)", "50"],
    ["100", "100"],
    ["0.004 → ④가 numer 0으로 반올림", "0.004"],
    ["49.996 → ④가 5000(=50%)으로 반올림", "49.996"],
  ])("비정상 %s: ⑧도 막고 ⑫도 막는다", (_n, stake) => {
    const f = withStake(stake);
    expect(validateDeemedInput(f)).not.toBeNull();
    expect(deemedGiftInputSchema.safeParse(wire(f)).success).toBe(false);
  });

  it.each(["0.01", "30", "49.99"])("정상 %s%: ⑧도 ⑫도 통과한다", (stake) => {
    const f = withStake(stake);
    expect(validateDeemedInput(f)).toBeNull();
    expect(deemedGiftInputSchema.safeParse(wire(f)).success).toBe(true);
  });

  it("서버 직접 호출(API body): ⑩3호인데 beneficiaryStakeInPartner 누락·0·≥50%는 400 — 종전엔 통과해 70,400,000 / 0으로 조용히 계산됐다", () => {
    const body = (st: unknown) => {
      const b = wire(withStake("30"));
      if (st === undefined) delete b.salesPartners[0].beneficiaryStakeInPartner;
      else b.salesPartners[0].beneficiaryStakeInPartner = st;
      return b;
    };
    expect(deemedGiftInputSchema.safeParse(body(undefined)).success).toBe(false);
    expect(deemedGiftInputSchema.safeParse(body({ numer: 0, denom: 10_000 })).success).toBe(false);
    expect(deemedGiftInputSchema.safeParse(body({ numer: 5_000, denom: 10_000 })).success).toBe(false);
    expect(deemedGiftInputSchema.safeParse(body({ numer: 4_999, denom: 10_000 })).success).toBe(true);
    // ⑩3호가 아닌 매출처(보유비율 칸이 없다)는 이 규칙을 타지 않는다
    const none = wire(form(salesB([], "n3", false)));
    expect(deemedGiftInputSchema.safeParse(none).success).toBe(true);
  });
});
