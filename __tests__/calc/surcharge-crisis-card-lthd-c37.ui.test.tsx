/**
 * anchor(⑦) — 계산기 중과 카드: 위기 취득 근거 표기 · 장특 배제 문장 조건 (MHS2612-C37 · D-11 · P-11-a2 NX-6).
 *
 * 시료(p11r-1 A): 강남 양도(2010-06-01 취득·양도가 15억) + 서초 2015 취득. route 경유(④→⑫→⑭ → 엔진)로 값을 얻고
 * 카드 prop은 실제 호출부(`TransferTaxResultView`·`ValuationDetailCards`)와 같은 식으로 만든다.
 * - ⓐ 2021-06-01: 장특 0 · `multi_house_surcharge` → 「별도 배제」 문장이 나온다
 * - ⓑ 2024-03-01(한시 유예 창): 장특 312,000,000 · 사유 없음 → 「별도 배제」 문장이 없다
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { MultiHouseSurchargeDetailCard } from "@/components/calc/MultiHouseSurchargeDetailCard";
import { CRISIS_ACQ_SOURCES } from "@/lib/tax-engine/legal-codes/surcharge-transition";
import { pickValuationDetails } from "@/lib/tax-engine/transfer-tax-aggregate-pickers";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { handoff, runCalc } from "./one-house-pr6b/_helpers";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";

vi.mock("@/components/ui/law-article-modal", () => ({ LawArticleModal: ({ label }: { label: string }) => <span>{label}</span> }));
afterEach(cleanup);

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const H2 = { id: "d", region: "capital", regionCode: SEOCHO, acquisitionDate: "2015-01-01", officialPrice: "500000000", isApartment: true, acquisitionOrigin: "general" };

function crisisForm(td: string): OneHouseJudgmentFormData {
  return buildCaseForm({
    id: "c37", docNo: "", docDate: "", basis: "current", today: "2026-12-08", summary: "", bucket: "match",
    form: {
      transferDate: td, contractTotalPrice: "1500000000", isOneHousehold: true, houses: [H2],
      asset: {
        assetKind: "housing", acquisitionDate: "2010-06-01", regionCode: GANGNAM, standardPriceAtTransfer: "1500000000",
        acquisitionPrice: "300000000", residenceInputMode: "direct", residencePeriodMonthsAsset: "0",
      },
    },
  } as unknown as RulingCase);
}

async function calc(td: string) {
  const { status, result } = await runCalc(handoff(crisisForm(td)));
  expect(status).toBe(200);
  return result;
}
/** 호출부(`TransferTaxResultView`·`ValuationDetailCards`)와 같은 prop 식 */
const lthdProp = (r: { lthdExclusionReason?: string }) => r.lthdExclusionReason === "multi_house_surcharge";

describe("MHS2612-C37 계산기 중과 카드 (NX-6)", () => {
  it("[NX-6ⓐ] 2021-06-01 — 장특 배제 · 「별도 배제」 문장 · 상수 출처 · 「§9270호」 없음", async () => {
    const r = await calc("2021-06-01");
    expect(r.rateSurchargeStatutoryExcluded ?? r.multiHouseSurchargeDetail?.rateSurchargeStatutoryExcluded).toBeTruthy();
    expect(r.longTermHoldingDeduction).toBe(0);
    expect(r.lthdExclusionReason).toBe("multi_house_surcharge");
    render(<MultiHouseSurchargeDetailCard detail={r.multiHouseSurchargeDetail} lthdExcludedBySurcharge={lthdProp(r)} />);
    const t = document.body.textContent ?? "";
    expect(t).toContain(CRISIS_ACQ_SOURCES.ADDENDUM);
    expect(t).toContain(CRISIS_ACQ_SOURCES.RULING);
    expect(t).not.toContain("§9270호");
    expect(t).toContain("별도 배제");
  });

  it("[NX-6ⓑ] 2024-03-01(한시 유예 창) — 장특 적용 · 「별도 배제」 문장 없음 · 출처는 그대로", async () => {
    const r = await calc("2024-03-01");
    expect(r.longTermHoldingDeduction).toBeGreaterThan(0);
    expect(r.lthdExclusionReason).toBeUndefined();
    render(<MultiHouseSurchargeDetailCard detail={r.multiHouseSurchargeDetail} lthdExcludedBySurcharge={lthdProp(r)} />);
    const t = document.body.textContent ?? "";
    expect(t).toContain(CRISIS_ACQ_SOURCES.ADDENDUM);
    expect(t).not.toContain("별도 배제");
  });

  it("[NX-6ⓒ] prop을 넘기지 않으면(기존 호출) 장특 문장이 나오지 않는다", async () => {
    const r = await calc("2021-06-01");
    render(<MultiHouseSurchargeDetailCard detail={r.multiHouseSurchargeDetail} />);
    expect(document.body.textContent).not.toContain("별도 배제");
  });

  it("[NX-6ⓓ] 다건·일괄 관문 — pickValuationDetails가 사유를 옮겨 같은 prop 식이 같은 값", async () => {
    const r = await calc("2021-06-01");
    expect(lthdProp(pickValuationDetails(r))).toBe(true);
    expect(lthdProp(pickValuationDetails(await calc("2024-03-01")))).toBe(false);
  });
});
