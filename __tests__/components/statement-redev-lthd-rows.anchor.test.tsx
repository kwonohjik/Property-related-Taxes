/**
 * anchor — 재개발 상세명세서 장특 표시 2건 (2026-12-24 조사 · 사용자 결정 「추천안대로」).
 *
 * ① 축 B 재개발 지분 묶음(카드 2장)의 장특 자산 행이 「과세대상양도차익 280,000,000 × 54.9% = 153,599,999」 — 54.9%는 분기 공제율
 *    (영 §166⑤ — 인가전·인가후 기존건물분·청산금분마다 보유기간이 달라 율이 다르다)을 섞은 값으로 법정 공제율표에 없다.
 *    → 단건 명세서의 분기별 행(`buildRedevPerAssetForLthd`)과 같은 라벨·율·값으로 한 줄: 「분기별 공제액 합 — ① … 60% … + … = …」.
 * ② 단건 재개발 §97의3·§97의4 특례 결과의 머리 행이 일반 §166⑤ 문구·근거뿐 — 분기별 공제액(자산 행)은 이미 특례가 반영됐는데
 *    머리 행은 특례를 말하지 않았다. → 엔진 특례 단계(적용된 경우만) 산식을 덧붙이고 근거에 특례 조문을 더한다.
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | RL-1 | 축 B 완공 APT 50/50(OH-48 오라클 입력) | 자산 행 = 「분기별 공제액 합 — …」 · 혼합 율 「× 54.9%」 없음 · 분기 율이 엔진 분기 lthdRate · 합 = 행 값 |
 * | RL-2 | 단건 재개발 §97의3 | 머리 행 = 일반 문구 + 「 · 조특법 §97의3① 특례 — 임대기간분 …」 · 근거 「… · 조특법 §97의3①」 |
 * | RL-2b | 단건 재개발 §97의3 · 8년 임대 | 특례율 50%(종전 「× 70%」 고정) |
 * | RL-3 | 단건 재개발 §97의4 | 같은 규칙 · §97의4① |
 * | RL-4 | 단건 재개발 특례 없음(대조) | 종전 문구·근거 그대로 |
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { case44RedevelopmentInfo } from "@/__tests__/tax-engine/transfer-tax/redevelopment/_helpers";
import { redevAptForm, runCalc } from "../calc/_helpers/redev-one-house-route";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (v: string) => new Date(v);
const rates = makeMockRates();

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const GENERAL = "재개발 §166⑤ 분할별 보유기간·율 — 인가전·인가후 기존건물분(취득일 기산) + 청산금분(인가일 기산)";
const GENERAL_BASIS = "소득세법 §95② · 시행령 §166⑤";

/** OH-48 오라클 — 축 B 완공APT 50/50 · 두 카드 분리 거주 같은 값 */
const SPLIT = { redevPriorHouseResidenceMonths: "60", redevNewHouseResidenceMonths: "24" };
function axisBForm(): TransferFormData {
  const f = redevAptForm({ share: ["50", "100"], assetOver: { ...SPLIT, residencePeriods: [], residenceInputMode: "direct", residencePeriodMonthsAsset: "" } });
  const p = f.assets[0];
  const s2 = { ...p, assetId: "share2", assetLabel: "지분2", ...SPLIT };
  return { ...f, assetSplitMode: "fractional", residencePeriodMonths: "", assets: [p, s2] } as TransferFormData;
}

const R973 = {
  type: "rental_97_3" as const, registrationDate: D("2013-01-01"), rentalStartDate: D("2013-01-01"), isTaxRegistered: true, taxRegistrationDate: D("2013-01-01"),
  isNationalHousingScale: true, officialPriceAtStart: 300_000_000, region: "capital" as const, isPrivateConstructionRental: true, rentalContinuesToTransfer: true,
};
const R974 = {
  type: "rental_97_4" as const, registrationDate: D("2013-05-01"), rentalStartDate: D("2013-06-01"), isTaxRegistered: true, taxRegistrationDate: D("2013-05-01"),
  rental974Category: "purchase_a" as const, officialPriceAtStart: 500_000_000, region: "capital" as const,
};
/** `redev-lthd-special-97-3-97-4.anchor.test.ts` 사례 44 입력 */
function singleRedevHead(reductions: unknown[] = []) {
  const result = calculateTransferTax(
    baseTransferInput({
      propertyType: "redevelopment_apt", transferPrice: 525_000_000, transferDate: D("2026-02-16"), acquisitionDate: D("2005-04-09"), acquisitionPrice: 0,
      expenses: 0, useEstimatedAcquisition: true, isOneHousehold: false, residencePeriodMonths: 0, standardPriceAtAcquisition: 200_000_000,
      standardPriceAtTransfer: 400_000_000, redevelopment: case44RedevelopmentInfo(), reductions,
    } as never),
    rates,
  ) as Any;
  const asset = { assetId: "p", assetKind: "redevelopment_apt", redevSubject: "apt", redevSettlementDirection: "pay", acquisitionDate: "2005-04-09", residenceInputMode: "months", residencePeriods: [], residencePeriodMonthsAsset: "0" } as unknown as AssetForm;
  const form = { ...createDefaultTransferFormData(), transferDate: "2026-02-16", contractTotalPrice: "525000000", assets: [asset] } as unknown as TransferFormData;
  return { result, lt: buildStatementItems(result, form, asset, undefined, undefined).get("ltDeduction")! };
}

describe("재개발 명세서 장특 — 지분 묶음 자산 행 · §97의3·4 머리 행", () => {
  it("RL-1 축 B 완공 APT 50/50 → 자산 행 = 분기별 공제액 합(혼합 율 없음)", async () => {
    const f = axisBForm();
    const r = await runCalc(f);
    expect(r.issues.map((i: Any) => i.message)).toEqual([]);
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    const a = r.json.data.aggregated;
    expect(a.properties).toHaveLength(2);
    const lt = buildStatementItems(aggregateToFilingResult(a), f, f.assets[0], { properties: a.properties, aggregated: a } as never, undefined).get("ltDeduction")!;
    for (const p of a.properties) {
      const row = (lt.perAsset ?? []).find((x: Any) => x.value === p.longTermHoldingDeduction) as Any;
      expect(row.formula).toMatch(/^분기별 공제액 합 — /);
      expect(row.formula).not.toMatch(/과세대상양도차익 [\d,]+ × [\d.]+%/);
      const rd = p.redevelopmentDetail;
      for (const b of ["preApproval", "postApprovalExistingHouse", "settlement"]) {
        expect(row.formula).toContain(`${(rd[b].lthdRate * 100).toFixed(0)}% ${rd[b].lthd.toLocaleString("ko-KR")}`);
      }
      expect(row.formula).toContain(`= ${p.longTermHoldingDeduction.toLocaleString("ko-KR")}`);
    }
  });

  it("RL-2 단건 재개발 §97의3 → 머리 행에 특례 산식 · 근거에 §97의3①", () => {
    const { result, lt } = singleRedevHead([R973]);
    expect(result.longTermHoldingDeduction).toBe(144_222_954);
    expect(String(lt.formula).startsWith(`${GENERAL} · 조특법 §97의3① 특례 — 임대기간분 양도차익 × 70%`)).toBe(true);
    expect(lt.formula).toContain("공제액 86,533,774 → 144,222,954");
    expect(lt.legalBasis).toBe(`${GENERAL_BASIS} · 조특법 §97의3①`);
  });

  it("RL-2b 단건 재개발 §97의3 8년 임대(2022.12.31. 이전 등록) → 머리 행 특례율 50%", () => {
    const { result, lt } = singleRedevHead([{ ...R973, registrationDate: D("2017-03-01"), rentalStartDate: D("2017-03-01"), taxRegistrationDate: D("2017-03-01") }]);
    expect(result.rental97LthdDetail.overrideRate).toBe(0.5);
    expect(String(lt.formula).startsWith(`${GENERAL} · 조특법 §97의3① 특례 — 임대기간분 양도차익 × 50%`)).toBe(true);
    expect(lt.formula).not.toContain("70%");
  });

  it("RL-3 단건 재개발 §97의4 → 머리 행에 추가공제율 산식 · 근거에 §97의4①", () => {
    const { result, lt } = singleRedevHead([R974]);
    expect(result.longTermHoldingDeduction).toBe(115_378_365);
    expect(lt.formula).toContain(" · 조특법 §97의4① 특례 — 분기별 §95② 공제율 + 추가율");
    expect(lt.formula).toContain("공제액 86,533,774 → 115,378,365");
    expect(lt.legalBasis).toBe(`${GENERAL_BASIS} · 조특법 §97의4①`);
  });

  it("RL-5 축 B 입주권 50/50 → 분기 2개(인가전·인가후/청산금) · 입주권 라벨", async () => {
    const f0 = axisBForm();
    const right = { assetKind: "right_to_move_in", redevSubject: "right", redevSettlementSaleDate: "", ...SPLIT };
    // 입주권은 주택이 아니다 — 세대 보유 주택 수 0(⑧ 「다른 보유 주택이 없습니다」 확인과 맞춘다)
    const f = { ...f0, householdHousingCount: "0", assets: f0.assets.map((a) => ({ ...a, ...right })) } as TransferFormData;
    const r = await runCalc(f);
    expect(r.issues.map((i: Any) => i.message)).toEqual([]);
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    const a = r.json.data.aggregated;
    const lt = buildStatementItems(aggregateToFilingResult(a), f, f.assets[0], { properties: a.properties, aggregated: a } as never, undefined).get("ltDeduction")!;
    const row = (lt.perAsset ?? []).find((x: Any) => x.value === a.properties[0].longTermHoldingDeduction) as Any;
    expect(row.formula).toMatch(/^분기별 공제액 합 — /);
    expect(row.formula.split(" + ")).toHaveLength(2);
    expect(row.formula).not.toContain("인가후 기존");
    // 라벨 끝 조문 괄호가 겹괄호(「(§166①1호 · §166⑤1호 (취득일~인가일 기산))」)여도 통째로 떼어 낸다(Fable 실측)
    expect(row.formula).not.toContain("(§166");
    // 떼는 것은 끝의 조문 괄호 하나뿐 — 라벨 앞부분의 괄호(「(장기보유특별공제 제외)」)는 남긴다
    expect(row.formula).toContain(" + ② 인가후·청산금 납부분 (장기보유특별공제 제외) 0 = ");
  });

  it("RL-7 [픽스처] 공제액 0원 분기는 율 없이 금액만 · §97의3 혼합 율(0.675)은 율 생략 + 특례 반영 표기", async () => {
    const f = axisBForm();
    const r = await runCalc(f);
    const a = r.json.data.aggregated;
    const p = structuredClone(a.properties[0]);
    const rd = p.redevelopmentDetail;
    p.longTermHoldingDeduction -= rd.settlement.lthd;
    rd.settlement = { ...rd.settlement, lthd: 0, lthdRate: 0.26 };
    rd.preApproval = { ...rd.preApproval, lthdRate: 0.675 };
    p.rental97LthdDetail = { isEligible: true, effectCategory: "long_term_holding_special", specialApplied: true };
    const lt = buildStatementItems(aggregateToFilingResult(a), f, f.assets[0], { properties: [p, a.properties[1]], aggregated: a } as never, undefined).get("ltDeduction")!;
    const row = (lt.perAsset ?? [])[0] as Any;
    expect(row.formula).not.toMatch(/인가전 분 \d+%/);
    expect(row.formula).not.toContain("26%");
    expect(row.formula).toContain(`인가전 분 ${rd.preApproval.lthd.toLocaleString("ko-KR")}`);
    expect(row.formula).toMatch(/청산금[^+]* 0 =/);
    expect(row.formula).toContain("· 조특법 §97의3① 특례 반영)");
  });

  it("RL-6 [픽스처] 특례 「미적용」 안내 단계만 있으면 머리 행에 특례를 붙이지 않는다", () => {
    const { result } = singleRedevHead([R973]);
    const steps = result.steps.map((s: Any) =>
      s.label.startsWith("장기보유특별공제 특례 — 장기일반민간임대주택") ? { ...s, label: "장기보유특별공제 특례 — 미적용 (조특법 §97의3③)", stepKey: "lthd_rental_skipped" } : s,
    );
    const asset = { assetId: "p", assetKind: "redevelopment_apt", redevSubject: "apt", redevSettlementDirection: "pay", acquisitionDate: "2005-04-09", residenceInputMode: "months", residencePeriods: [], residencePeriodMonthsAsset: "0" } as unknown as AssetForm;
    const form = { ...createDefaultTransferFormData(), transferDate: "2026-02-16", contractTotalPrice: "525000000", assets: [asset] } as unknown as TransferFormData;
    const lt = buildStatementItems({ ...result, steps }, form, asset, undefined, undefined).get("ltDeduction")!;
    expect(lt.formula).toBe(GENERAL);
    expect(lt.legalBasis).toBe(GENERAL_BASIS);
  });

  it("RL-4 단건 재개발 특례 없음(대조) → 종전 문구·근거", () => {
    const { lt } = singleRedevHead();
    expect(lt.formula).toBe(GENERAL);
    expect(lt.legalBasis).toBe(GENERAL_BASIS);
  });
});
