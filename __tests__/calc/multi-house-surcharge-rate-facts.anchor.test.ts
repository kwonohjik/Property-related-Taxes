/**
 * anchor — 다주택 중과 판정 세율 영향 사실 묶음(MHS2612-MS-28 · MHS2612-MS-44 · P-09-c · RI-1~16).
 *
 * 폼 → ④ 본문 → route → 응답(`rateImpact`·`headline.narrative`·⑤ A/B). 공통 시료: 강남 양도 주택 · 양도가액 10억 · 다른 주택 2015-01-01 취득 공시 5억 ·
 * ⑤ 취득가액 5억 · 필요경비 1천만. 카드 단기 줄(`rateImpact.shortTermNote`)과 결론 추가 문장은 **같은 문자열**이어야 하고(S05),
 * 단기 줄이 있는 모든 시료에서 ⑤ A의 적용 세율과 모순되지 않아야 한다.
 * 함수 1(`shortTermCompareEra`) 단위 단언은 맨 아래.
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { toDate } from "@/lib/api/date-coerce";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { mk, rates } from "./_helpers/redev-surcharge-engine";
import { shortTermCompareEra } from "@/lib/tax-engine/multi-house-surcharge-rate-facts";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";

const GANGNAM = "1168010100";
/** §154①2호가목 수용 — 수용일 = 양도일 · 사업인정고시일은 취득일(2022-10-01) 뒤 — 고시 전 취득 */
const EXPROPRIATION = { provisoReason: "expropriation", provisoExpropriationDate: "2023-06-01", provisoBusinessApprovalDate: "2023-02-01" };
const SIM = { acquisitionPrice: 500_000_000, expenses: 10_000_000 };

function form(otherHouses: number, transferDate: string, acquisitionDate: string, over: { top?: Record<string, unknown>; asset?: Record<string, unknown>; price?: string } = {}): OneHouseJudgmentFormData {
  return buildCaseForm({
    id: "ri", docNo: "", docDate: "", basis: "current", today: "2026-10-23", summary: "", bucket: "match",
    form: {
      transferDate,
      contractTotalPrice: over.price ?? "1000000000",
      isOneHousehold: true,
      ...(over.top ?? {}),
      asset: { assetKind: "housing", acquisitionDate, regionCode: GANGNAM, standardPriceAtTransfer: "500000000", ...(over.asset ?? {}) },
      houses: Array.from({ length: otherHouses }, (_, i) => ({ id: `h${i + 1}`, regionCode: GANGNAM, officialPrice: "500000000", acquisitionDate: "2015-01-01" })),
    },
  } as unknown as RulingCase);
}

async function judge(f: OneHouseJudgmentFormData): Promise<MultiHouseSurchargeJudgmentResponse> {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify({ ...buildMultiHouseSurchargeApiBody(f), simulation: SIM }),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json?.error)).toBe(200);
  return json.data;
}
const conclusion = (d: MultiHouseSurchargeJudgmentResponse) => d.headline!.narrative.steps.find((s) => s.id === "conclusion")!;
function sim(d: MultiHouseSurchargeJudgmentResponse) {
  const s = d.simulation;
  if (s?.status !== "computed") throw new Error(`simulation not computed: ${JSON.stringify(s)}`);
  return s;
}
/** S05 — 카드 단기 줄과 결론 추가 문장이 같은 문자열 */
function expectNoteInConclusion(d: MultiHouseSurchargeJudgmentResponse) {
  expect(d.rateImpact!.shortTermNote).not.toBeNull();
  expect(conclusion(d).sentences).toContain(d.rateImpact!.shortTermNote);
}

describe("MS-28 세율 영향 — 단기 보유 비교 (RI-1~5)", () => {
  it("[RI-1] 2주택 2019-06-01 · 17개월 — 단기세율 없는 연혁 → 단기 줄 없음", async () => {
    const d = await judge(form(1, "2019-06-01", "2018-01-01"));
    expect(d.rateImpact).toMatchObject({ shortTerm: null, shortTermNote: null, isUnregistered: false });
    expect(conclusion(d).sentences).toHaveLength(1);
    expect([sim(d).withSurcharge.appliedRate, sim(d).withSurcharge.totalTax]).toEqual([0.5, 240_185_000]);
    expect([sim(d).withoutSurcharge.appliedRate, sim(d).withoutSurcharge.totalTax]).toEqual([0.4, 186_560_000]);
  }, 60_000);

  it("[RI-2] 2주택 2019-06-01 · 8개월 — 1년 미만 3호", async () => {
    const d = await judge(form(1, "2019-06-01", "2018-10-01"));
    expect(d.rateImpact!.shortTerm).toMatchObject({ clause: "104-1-3", thresholdMonths: 12 });
    const note = d.rateImpact!.shortTermNote!;
    expect(note).toContain("1년 미만");
    expect(note).toContain("§104 ①3호");
    expect(note).toContain("큰 세액");
    expect(note).toContain("§104 ⑦ 후단");
    expectNoteInConclusion(d);
    expect(conclusion(d).basis).toContain("소득세법 §104 ⑦ 후단"); // MHS2612-MS-28 noteBasis — 가산 적용은 ⑦ 후단
    expect([sim(d).withSurcharge.appliedRate, sim(d).withSurcharge.totalTax]).toEqual([0.5, 240_185_000]);
    expect([sim(d).withoutSurcharge.appliedRate, sim(d).withoutSurcharge.totalTax]).toEqual([0.4, 214_500_000]);
  }, 60_000);

  it("[RI-3] 2주택 2021-07-01 · 17개월 — 2년 미만 2호", async () => {
    const d = await judge(form(1, "2021-07-01", "2020-02-01"));
    expect(d.rateImpact!.shortTerm).toMatchObject({ clause: "104-1-2", thresholdMonths: 24 });
    expect(d.rateImpact!.shortTermNote).toContain("2년 미만");
    expect(d.rateImpact!.shortTermNote).toContain("§104 ①2호");
    expectNoteInConclusion(d);
    expect([sim(d).withSurcharge.appliedRate, sim(d).withSurcharge.totalTax]).toEqual([0.6, 321_750_000]);
    expect(sim(d).withoutSurcharge.appliedRate).toBe(0.6);
  }, 60_000);

  it("[RI-4] 3주택 2021-06-01 · 5개월 — 2년 미만 3호", async () => {
    const d = await judge(form(2, "2021-06-01", "2021-01-01"));
    expect(d.rateImpact!.shortTerm).toMatchObject({ clause: "104-1-3", thresholdMonths: 24 });
    expect(d.rateImpact!.shortTermNote).toContain("2년 미만");
    expect(d.rateImpact!.shortTermNote).toContain("§104 ①3호");
    expectNoteInConclusion(d);
    expect([sim(d).withSurcharge.appliedRate, sim(d).withSurcharge.totalTax]).toEqual([0.7, 375_375_000]);
  }, 60_000);

  it("[RI-5] 2주택 · 17개월 · 2021-05-31 / 2021-06-01 경계 짝", async () => {
    const before = await judge(form(1, "2021-05-31", "2020-01-01"));
    expect(before.rateImpact!.shortTerm).toBeNull();
    const after = await judge(form(1, "2021-06-01", "2020-01-01"));
    expect(after.rateImpact!.shortTerm).toMatchObject({ clause: "104-1-2", thresholdMonths: 24 });
    // 경계 짝의 ⑤ A 세율이 카드와 모순되지 않는다(P-09-V8 — 첫 실행에서 실측한 값)
    expect(sim(before).withSurcharge.appliedRate).toBeLessThan(sim(after).withSurcharge.appliedRate);
    expect(sim(after).withSurcharge.appliedRate).toBe(0.6);
  }, 60_000);
});

describe("MS-28 세율 영향 — 미등기 (RI-6·7)", () => {
  it("[RI-6] 3주택 2021-06-01 · 미등기 — 70% 단일세율 · 장특 배제 라벨 · 결론 verdict", async () => {
    const d = await judge(form(2, "2021-06-01", "2015-01-01", { top: { isUnregistered: true } }));
    expect(d.rateImpact).toMatchObject({ isUnregistered: true, shortTerm: null, shortTermNote: null });
    expect(conclusion(d).verdict).toBe("3주택 이상 중과 대상 — 미등기 70% 단일세율");
    expect(conclusion(d).sentences.join(" ")).toContain("§104 ①10호");
    expect([sim(d).withSurcharge.appliedRate, sim(d).withSurcharge.totalTax, sim(d).withSurcharge.longTermHoldingDeduction, sim(d).withSurcharge.basicDeduction]).toEqual([0.7, 377_300_000, 0, 0]);
    expect(sim(d).withoutSurcharge.totalTax).toBe(377_300_000);
  }, 60_000);

  it("[RI-7] 3주택 2023-06-01(한시 유예 창) · 미등기 — 결론은 「중과 없음 — 미등기 70%」 · 한시 유예 단계는 그대로", async () => {
    const d = await judge(form(2, "2023-06-01", "2015-01-01", { top: { isUnregistered: true } }));
    expect(d.rateImpact).toMatchObject({ isUnregistered: true, isRateSurchargeApplied: false });
    expect(d.rateImpact!.suspension).not.toBeNull(); // 「한시 유예 근거」 줄은 판정 사실이라 남는다
    expect(conclusion(d).verdict).toBe("중과 없음 — 미등기 70%");
    expect(conclusion(d).sentences.join(" ")).toContain("한시 유예");
    expect(conclusion(d).verdict + conclusion(d).sentences.join(" ")).not.toContain("중과 대상");
    expect(d.headline!.narrative.steps.find((s) => s.id === "suspension")!.verdict).toBe("한시 유예");
    expect([sim(d).withSurcharge.appliedRate, sim(d).withSurcharge.totalTax]).toEqual([0.7, 377_300_000]);
  }, 60_000);
});

describe("MS-28 세율 영향 — 중과 없음 × 단기 보유 · 대조군 (RI-8~11)", () => {
  it("[RI-8] 1주택 2023-06-01 · 8개월 — 중과 없음 결론 + 단기 문장 1개", async () => {
    const d = await judge(form(0, "2023-06-01", "2022-10-01"));
    expect(d.rateImpact!.shortTerm).toMatchObject({ clause: "104-1-3", thresholdMonths: 24 });
    expect(d.rateImpact!.shortTermNote).toContain("기본세율 세액 중 큰 세액");
    expect(d.rateImpact!.shortTermNote).toContain("§104 ① 후단");
    expect(conclusion(d).verdict).toBe("중과 없음");
    expect(conclusion(d).sentences).toEqual(["다주택 중과를 적용하지 않습니다.", d.rateImpact!.shortTermNote]);
    expect(conclusion(d).basis).toContain("소득세법 §104 ① 후단"); // 가산 없음은 ① 후단(큰 세액)
    expect([sim(d).withSurcharge.appliedRate, sim(d).withSurcharge.totalTax]).toEqual([0.7, 375_375_000]);
  }, 60_000);

  it("[RI-9] 1주택 2023-06-01 · 17개월 — 2호", async () => {
    const d = await judge(form(0, "2023-06-01", "2022-01-01"));
    expect(d.rateImpact!.shortTerm).toMatchObject({ clause: "104-1-2", thresholdMonths: 24 });
    expectNoteInConclusion(d);
    expect([sim(d).withSurcharge.appliedRate, sim(d).withSurcharge.totalTax]).toEqual([0.6, 321_750_000]);
  }, 60_000);

  it("[RI-10] 1주택 2019-06-01 · 8개월 — 1년 미만(임계 12)", async () => {
    const d = await judge(form(0, "2019-06-01", "2018-10-01"));
    expect(d.rateImpact!.shortTerm).toMatchObject({ clause: "104-1-3", thresholdMonths: 12 });
    expectNoteInConclusion(d);
    expect([sim(d).withSurcharge.appliedRate, sim(d).withSurcharge.totalTax]).toEqual([0.4, 214_500_000]);
  }, 60_000);

  it("[RI-11] 3주택 2021-06-01 · 6년 이상(대조군) — 단기 줄 없음 · 불변", async () => {
    const d = await judge(form(2, "2021-06-01", "2015-01-01"));
    expect(d.rateImpact).toMatchObject({ shortTerm: null, shortTermNote: null, isUnregistered: false });
    expect(conclusion(d).sentences).toEqual(["3주택 이상 중과(기본세율 +30%p)를 적용합니다."]);
    expect(conclusion(d).basis.join(" ")).not.toContain("후단"); // 단기 문장이 없으면 noteBasis도 없다
    expect([sim(d).withSurcharge.appliedRate, sim(d).withSurcharge.totalTax, sim(d).withoutSurcharge.totalTax]).toEqual([0.7, 347_435_000, 160_688_000]);
  }, 60_000);
});

describe("MS-28 세율 영향 — 미등기 × 단기 보유 (RI-6u)", () => {
  it("[RI-6u] 3주택 2023-06-01 · 8개월 · 미등기 — 단기 비교 줄·문장 없음(미등기 가드) · ⑤ 70%", async () => {
    const d = await judge(form(2, "2023-06-01", "2022-10-01", { top: { isUnregistered: true } }));
    expect(d.rateImpact).toMatchObject({ isUnregistered: true, shortTerm: null, shortTermNote: null });
    expect(conclusion(d).sentences.join(" ")).not.toContain("단기");
    expect(conclusion(d).sentences.join(" ")).not.toContain("큰 세액");
    expect([sim(d).withSurcharge.appliedRate, sim(d).withSurcharge.totalTax]).toEqual([0.7, 377_300_000]);
  }, 60_000);
});

describe("MS-28 세율 영향 — 취득 원인·비과세 게이트 (RI-12~15)", () => {
  it("[RI-12] 상속 취득 · 본인 8개월 · 피상속인 10년 — 피상속인 취득일부터 세어 단기 줄 없음 (P-09-V3)", async () => {
    const d = await judge(form(0, "2023-06-01", "2022-10-01", { asset: { acquisitionCause: "inheritance", decedentAcquisitionDate: "2013-01-01" } }));
    expect(d.rateImpact).toMatchObject({ shortTerm: null, shortTermNote: null });
  }, 60_000);

  it("[RI-13] 1주택 2023-06-01 · 8개월 · §154① 단서(수용 E1 · 해외이주 E2) — 전액 비과세라 단기 줄·결론 추가 문장 없음", async () => {
    const e1 = await judge(form(0, "2023-06-01", "2022-10-01", { top: { ...EXPROPRIATION } }));
    expect(e1.exemption.judgment.isExempt).toBe(true);
    expect(e1.rateImpact).toMatchObject({ shortTerm: null, shortTermNote: null });
    expect(conclusion(e1).sentences).toEqual(["다주택 중과를 적용하지 않습니다."]);
    expect([sim(e1).withSurcharge.totalTax, sim(e1).withoutSurcharge.totalTax]).toEqual([0, 0]); // ⑤ 전액 비과세 0
    const e2 = await judge(form(0, "2023-06-01", "2022-10-01", { top: { provisoReason: "overseas_migration", provisoDepartureDate: "2023-03-01", provisoDepartureOnlyHouse: "yes" } }));
    expect(e2.exemption.judgment.isExempt).toBe(true);
    expect(e2.rateImpact).toMatchObject({ shortTerm: null, shortTermNote: null });
    expect([sim(e2).withSurcharge.totalTax, sim(e2).withoutSurcharge.totalTax]).toEqual([0, 0]);
  }, 60_000);

  it("[RI-13c] RI-13에서 단서만 없음(대조군 = RI-8) — 단기 줄 있음", async () => {
    const d = await judge(form(0, "2023-06-01", "2022-10-01"));
    expect(d.exemption.judgment.isExempt).toBe(false);
    expect(d.rateImpact!.shortTerm).not.toBeNull();
  }, 60_000);

  it("[RI-14] 1주택 20억 · 2023-06-01 · 8개월 · 단서 없음 — 단기 줄 있음", async () => {
    const d = await judge(form(0, "2023-06-01", "2022-10-01", { price: "2000000000" }));
    expect(d.rateImpact!.shortTerm).toMatchObject({ clause: "104-1-3", thresholdMonths: 24 });
    expectNoteInConclusion(d);
    expect([sim(d).withSurcharge.appliedRate, sim(d).withSurcharge.totalTax, sim(d).withoutSurcharge.totalTax]).toEqual([0.7, 1_145_375_000, 1_145_375_000]);
  }, 60_000);

  it("[RI-14b] 같은 사실 · 수용 단서 → 부분 과세 — 단기 줄 유지(과세분에 단기세율)", async () => {
    const d = await judge(form(0, "2023-06-01", "2022-10-01", { price: "2000000000", top: { ...EXPROPRIATION } }));
    expect(d.exemption.judgment.isExempt).toBe(false);
    expect(d.exemption.judgment.isPartialExempt).toBe(true);
    expect(d.rateImpact!.shortTerm).not.toBeNull();
    expectNoteInConclusion(d);
    expect([sim(d).withSurcharge.appliedRate, sim(d).withSurcharge.totalTax, sim(d).withoutSurcharge.totalTax]).toEqual([0.7, 456_995_000, 456_995_000]);
  }, 60_000);

  it("[RI-15] 증여(배우자) · 본인 8개월 · 증여자 2013-01-01 — 단기 줄 + 이월과세 확인 필요 문장", async () => {
    const d = await judge(form(0, "2023-06-01", "2022-10-01", {
      asset: { acquisitionCause: "gift", donorAcquisitionDate: "2013-01-01", giftDonorRelation: "spouse", giftSameHousehold: "no" },
    }));
    expect(d.rateImpact!.shortTerm).toMatchObject({ clause: "104-1-3", thresholdMonths: 24, holdingMonths: 8 });
    const note = d.rateImpact!.shortTermNote!;
    expect(note).toContain("이월과세");
    expect(note).toContain("증여자가 취득한 날부터");
    expect(note).toContain("§104 ②2호");
    expect(note).toContain("확인이 필요합니다");
    expectNoteInConclusion(d);
    expect(d.simulation).toMatchObject({ status: "unsupported", reason: "not_purchase_housing" }); // ⑤ 없음
  }, 60_000);

  it("[RI-15o] 증여자 관계 「기타」 — 이월과세가 서지 않아 단기 줄은 있고 확인 필요 문장은 없다 (MS-02 반사실과 같은 술어)", async () => {
    const d = await judge(form(0, "2023-06-01", "2022-10-01", {
      asset: { acquisitionCause: "gift", donorAcquisitionDate: "2013-01-01", giftDonorRelation: "other", giftSameHousehold: "no" },
    }));
    expect(d.rateImpact!.shortTerm).toMatchObject({ clause: "104-1-3", holdingMonths: 8 });
    expect(d.rateImpact!.shortTermNote).not.toContain("이월과세");
    expectNoteInConclusion(d);
  }, 60_000);

  it("[RI-15n] 매매 취득(대조군) — 이월과세 문장 없음", async () => {
    const d = await judge(form(0, "2023-06-01", "2022-10-01"));
    expect(d.rateImpact!.shortTermNote).not.toContain("이월과세");
  }, 60_000);
});

describe("MS-28 세율 영향 — 재개발 토지 출자 원조합원 parity (RI-16 · P-09-V10)", () => {
  it("[RI-16] 신축주택 · 취득일 칸 = 사용승인일(Step3 안내) 2021-12-01 · 2023-06-01 · 18개월 — 재개발 단서 문장 없음 · 단기 줄 = 계산기 토지 출자 경로 N4(준공 뒤 18개월 → 0.6)", async () => {
    const d = await judge(form(0, "2023-06-01", "2021-12-01"));
    expect(d.rateImpact!.shortTerm).toMatchObject({ clause: "104-1-2", holdingMonths: 18 });
    expect(d.rateImpact!.shortTermNote).not.toContain("재개발");
    expect(d.rateImpact!.shortTermNote).not.toContain("관리처분");
    // 계산기 재개발 경로(토지 출자 · 준공 2021-12-01 기산)의 세율은 P-03 §5.3a N4(준공 뒤 18개월 → 0.6) — 판정 메뉴 ⑤ A 세율과 같다
    expect(sim(d).withSurcharge.appliedRate).toBe(0.6);
    // 계산기 재개발 경로 route(엔진)와 직접 대조 — 토지 출자 · 준공 2021-12-01 · 양도 2023-06-01 (P-09-V10)
    // 시료 정합: P-03-g runO38과 같은 덮어쓰기(비조정 · 가구 1주택) — 판정 메뉴 시료도 중과 없는 1주택이다.
    const base = mk("land", { acq: "2013-03-01", completion: "2021-12-01", transfer: "2023-06-01", hh: false, roster: false });
    const calc = calculateTransferTax({ ...base, isRegulatedArea: false, wasRegulatedAtAcquisition: false, householdHousingCount: 1 } as typeof base, rates);
    expect(calc.appliedRate).toBe(0.6);
    expect(sim(d).withSurcharge.appliedRate).toBe(calc.appliedRate);
  }, 60_000);
});

describe("MS-44 shortTermCompareEra — 함수 1 단위 (§104⑦ 시행 전 게이트 먼저)", () => {
  const era = (s: string) => shortTermCompareEra(toDate(s, "transferDate"));
  it("2018.4.1. 전 양도는 연혁표 값과 무관하게 null", () => {
    expect(era("2013-06-01")).toBeNull();
    expect(era("2017-06-01")).toBeNull();
    expect(era("2018-03-31")).toBeNull();
  });
  it("2018-04-01 · 2019-06-01 · 2021-05-31 → 1년 미만(3호)만", () => {
    for (const d of ["2018-04-01", "2019-06-01", "2021-05-31"]) expect(era(d), d).toEqual({ thresholdMonths: 12, clauses: ["104-1-3"] });
  });
  it("2021-06-01 · 2023-06-01 → 2년 미만(2·3호)", () => {
    for (const d of ["2021-06-01", "2023-06-01"]) expect(era(d), d).toEqual({ thresholdMonths: 24, clauses: ["104-1-2", "104-1-3"] });
  });
});
