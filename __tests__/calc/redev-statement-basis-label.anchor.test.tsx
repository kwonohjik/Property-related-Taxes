/**
 * anchor — 재개발·재건축 자산의 상세명세서 취득가액·필요경비 (표시만 · 세액 불변)
 *
 * 계획서: docs/00-pm/redev-statement-basis-label.plan.md · 사용자 결정 2026-12-25 Q-1~Q-4 모두 (a).
 *  A 함께 양도 산정방식·성분 · B §97②2호 단서(「환산취득가 = … = 0」) · C 상속·증여 평가액 · D 차감되지 않은 지출 주석
 *  E 토지 출자의 납부한 청산금 · F 이월과세를 비교하지 않은 자산의 함께 양도 금액
 * 시료: 양도 5억 · 권리가액 3억 · 청산금 5천만 · 취득 당시 8천만 / 인가 직전 2억(환산 1.2억 · 개산공제 240만). 세율 mock. 세액은 수정 전 실측값.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", async (o) => ({ ...(await o<typeof import("@/lib/api/rate-limit")>()), checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }), shouldBypassRateLimit: vi.fn().mockReturnValue(true) }));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { captureBody, postTransfer, redevAptForm } from "./_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { filingFormAnnotations } from "@/components/calc/results/transfer/filing-annotations";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type B = any;
beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never); });

const Z = { redevPreApprovalExpenses: "0", redevPostApprovalExpenses: "" };
const APT: B = { addressJibun: "경기도 테스트시 테스트동 1", assetKind: "redevelopment_apt", redevSubject: "apt", acquisitionCause: "purchase", acquisitionDate: "1996-03-01", transferType: "regular", actualSalePrice: "500000000",
  redevApprovalLawBasis: "urban_renovation_art_74", redevApprovalDate: "2005-09-01", redevOriginalAssetType: "housing", redevRightsValue: "300000000", redevSettlementDirection: "pay", redevSettlementAmount: "50000000", ...Z,
  useEstimatedAcquisition: false, redevActualAcquisitionPrice: "100000000", redevIsSuccessorMember: "no", redevCompletionDate: "2009-06-01", standardPriceAtTransfer: "400000000" };
const EST: B = { useEstimatedAcquisition: true, redevActualAcquisitionPrice: "", redevManagementDisposalHousingPrice: "200000000", redevAcquisitionHousingPrice: "80000000" };
const RIGHT: B = { assetKind: "right_to_move_in", redevSubject: "right", redevCompletionDate: "", date: "2008-06-01" };
const RECV: B = { redevSettlementDirection: "receive" };
const RIGHT_RECV_EST: B = { ...RIGHT, ...EST, ...RECV, redevHousingStdPriceAtAcq: "80000000", redevHousingStdPriceAtApproval: "200000000" };
const LAND: B = { ...RIGHT, ...EST, redevOriginalAssetType: "land", redevLandArea: "100", redevLandPricePerSqmAtAcq: "800000", redevLandPricePerSqmAtApproval: "2000000" };
const INH: B = { acquisitionCause: "inheritance", decedentAcquisitionDate: "1985-01-01", publishedValueAtInheritance: "100000000", inheritanceValuationMethod: "supplementary", inheritanceStartDate: "1996-03-01", inheritanceAssetKind: "house_individual" };
const GIFT: B = { acquisitionCause: "gift", giftDonorRelation: "other", giftSameHousehold: "no", donorAcquisitionDate: "1990-01-01", fixedAcquisitionPrice: "100000000" };
const PAID: B = { capitalExpenditure: "1000000", transferExpense: "500000" };
const BIG: B = { capitalExpenditure: "150000000" };
const SUCC: B = { acquisitionDate: "2007-04-15", redevIsSuccessorMember: "yes", redevSettlementAmount: "0", redevPostApprovalExpenses: "0", redevActualAcquisitionPrice: "", fixedAcquisitionPrice: "250000000", standardPriceAtAcq: "200000000" };
const S_AP: B = { ...SUCC, isAppraisalAcquisition: true };
const S_SC: B = { ...SUCC, fixedAcquisitionPrice: "", isSalesCaseAcquisition: true, similarSalesValue: "250000000" };
const S_EST: B = { ...SUCC, fixedAcquisitionPrice: "", useEstimatedAcquisition: true };
/** 증여 — `gift`(등기접수)와 인가·준공일을 함께 옮긴다. 2016 증여는 5년이 지나 비교하지 않고, 2019 증여는 비교한다 */
const carry = (gift: string, approval: string, completion: string, o: B): B => ({ acquisitionCause: "carryover_gift", acquisitionDate: gift, redevApprovalDate: approval, redevCompletionDate: completion, redevPreApprovalExpenses: "2000000",
  carryover: { ...(makeDefaultAsset(1) as B).carryover, giftRegistryDate: gift, donorAcquisitionDate: "1996-03-01", donorAcquisitionPrice: "50000000", giftDateValuation: "150000000", giftTaxAmount: "5000000", donorRelation: "spouse", ...o } });
const EXPIRED = carry("2016-06-01", "2018-09-01", "2021-06-01", {});
const CO_A = carry("2019-08-01", "2020-09-01", "2022-06-01", {});
const CO_B = { ...carry("2019-08-01", "2020-09-01", "2022-06-01", { donorAcquisitionPrice: "290000000", giftDateValuation: "60000000" }), redevActualAcquisitionPrice: "60000000" };
const OTHER: B = { addressJibun: "제주특별자치도 강남구 테스트동 9-9", assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", transferType: "regular", acquisitionDate: "2001-06-01", actualSalePrice: "500000000", fixedSalePrice: "500000000",
  fixedAcquisitionPrice: "300000000", acquisitionArea: "100", transferArea: "100", standardPriceAtTransfer: "500000000" };

const mk = (as: B[], date: string, o: B = {}) =>
  rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), { transferDate: date, filingDate: date, totalTransferExpense: "0", isOneHousehold: false, householdHousingCount: "2", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    contractTotalPrice: String(as.reduce((s, a) => s + Number(a.actualSalePrice), 0)), assets: as.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })), ...o }) as B) as TransferFormData;
const text = (n: B) => renderToStaticMarkup(<div>{n}</div>).replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/\s+/g, " ").trim();
const line = (i: B) => ({ value: i.value as number, formula: text(i.formula), rows: (i.perAsset ?? []).map((r: B) => ({ value: r.value as number, formula: String(r.formula) })) });
const expenseNotes = (props: B) => filingFormAnnotations(props).filter((x) => x.item.startsWith("필요경비")).map((x) => x.text);
async function call(f: TransferFormData) {
  const r = await postTransfer(await captureBody(f));
  expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
  return r.json.data;
}
function viewSingle(result: B, f: TransferFormData) {
  const items = buildStatementItems(result, f, f.assets[0], undefined, undefined);
  const a = f.assets[0] as B;
  return { result, acq: line(items.get("acquisitionPrice")), exp: line(items.get("expenses")), gain: line(items.get("transferGain")), notes: expenseNotes({ result, formData: f, redevSubject: a.redevSubject, redevSettlementDirection: a.redevSettlementDirection }) };
}
async function single(over: B) {
  const { date = "2024-06-01", ...o } = over;
  const f = mk([{ ...APT, ...o }], date);
  return viewSingle((await call(f)).result, f);
}
async function bundled(over: B, formOver: B = {}) {
  const { date = "2024-06-01", ...o } = over;
  const f = mk([{ ...APT, ...o }, OTHER], date, formOver);
  const { aggregated } = await call(f);
  const meta = { properties: aggregated.properties, aggregated } as B;
  const result = aggregateToFilingResult(aggregated);
  const items = buildStatementItems(result, f, f.assets[0], meta, undefined);
  const [acq, exp] = [line(items.get("acquisitionPrice")), line(items.get("expenses"))];
  return { head: [acq.formula, exp.formula], acq: acq.rows[0], exp: exp.rows[0], notes: expenseNotes({ result, aggregate: meta, formData: f }), p: aggregated.properties[0] };
}
const itemSum = (s: string) => s.split(" = ")[1].split(" — ")[0].split(" ※ ")[0].split(" + ").reduce((t, x) => t + Number(/([\d,]+)$/.exec(x)![1].replace(/,/g, "")), 0);
const NOTE = (n: string) => `자본적지출·양도비 ${n}은 필요경비개산공제로 갈음되어 차감되지 않습니다 (소득세법 시행령 §163⑥)`;
const LUMP = "소득세법 §97 ② 2호 + 시행령 §163 ⑥";
const PROVISO = "소득세법 §97 ② 2호 단서";
const NOT_SUBTRACTED = `※ 환산취득가액은 차감하지 않습니다(${PROVISO})`;
const PLUS_PAID = " + 납부한 청산금 50,000,000";

describe("A·D 함께 양도", () => {
  const ALL: [string, B, string, string, string, string[]][] = [
    ["원조합원 환산", { ...EST, ...PAID }, "환산취득가", `취득가액 170,000,000 = 인가 전 분 환산취득가 120,000,000${PLUS_PAID}`, `개산공제 2,400,000 — ${LUMP}`, [NOTE("1,500,000")]],
    ["입주권 환산", { ...RIGHT, ...EST, ...PAID }, "환산취득가", `취득가액 170,000,000 = 인가 전 분 환산취득가 120,000,000${PLUS_PAID}`, `개산공제 2,400,000 — ${LUMP}`, [NOTE("1,500,000")]],
    ["입주권 수령 환산(나목 안분)", { ...RIGHT_RECV_EST, ...PAID }, "환산취득가", "자산별 취득가액(환산취득가) = 100,000,000", `개산공제 2,000,000 — ${LUMP}`, [NOTE("1,500,000")]],
    ["토지 출자 환산", { ...LAND, ...PAID }, "환산취득가", "자산별 취득가액(환산취득가) = 120,000,000", `필요경비 52,400,000 = 개산공제 2,400,000 + 납부한 청산금(인가 후 필요경비가 있으면 포함) 50,000,000 — ${LUMP} · 소득세법 시행령 §166 ① 1호`, [NOTE("1,500,000")]],
    ["승계 감정가액", { ...S_AP, ...PAID }, "감정가액", "자산별 취득가액(감정가액) = 250,000,000", `개산공제 6,000,000 — ${LUMP}`, [NOTE("1,500,000")]],
    ["승계 매매사례가액", { ...S_SC, ...PAID }, "매매사례가액", "자산별 취득가액(매매사례가액) = 250,000,000", `개산공제 6,000,000 — ${LUMP}`, [NOTE("1,500,000")]],
    ["승계 환산", { ...S_EST, ...PAID }, "환산취득가", "자산별 취득가액(환산취득가) = 222,222,222", `개산공제 6,000,000 — ${LUMP}`, [NOTE("1,500,000")]],
  ];
  it.each(ALL)("추계 — %s", async (_n, a, mode, acq, exp, notes) => {
    const r = await bundled(a);
    expect(r.head[0]).toContain(`산정방식: 실거래가·${mode}`);
    expect(r.head[1]).toContain("파트는 개산공제");
    expect([r.acq.formula, r.exp.formula, r.notes]).toEqual([acq, exp, notes]);
    for (const x of [r.acq, r.exp]) if (/ = .* \+ /.test(x.formula)) expect(itemSum(x.formula)).toBe(x.value);
  });
  it.each([
    ["원조합원", { ...EST, ...BIG }, `취득가액 50,000,000 = 납부한 청산금 50,000,000 ${NOT_SUBTRACTED}`, `자본적지출·양도비 등 150,000,000 — ${PROVISO}`],
    ["입주권 수령", { ...RIGHT_RECV_EST, ...BIG }, `자산별 취득가액 = 0 ${NOT_SUBTRACTED}`, `자본적지출·양도비 등 125,000,000 — ${PROVISO}`],
    ["승계조합원", { ...S_EST, capitalExpenditure: "300000000" }, `자산별 취득가액 = 0 ${NOT_SUBTRACTED}`, `자본적지출·양도비 등 300,000,000 — ${PROVISO}`],
  ] as [string, B, string, string][])("단서 — %s: 실가 축 · 차감됐으므로 주석 없음", async (_n, a, acq, exp) => {
    const r = await bundled(a);
    expect(r.head[0]).toContain("자산별 실지거래가액 합계");
    expect([r.acq.formula, r.exp.formula, r.notes]).toEqual([acq, exp, []]);
  });
  it("Q-1 실가 — 인가 전 필요경비를 양도비에 섞지 않는다", async () => {
    const r = await bundled({ redevPreApprovalExpenses: "2000000", ...PAID });
    expect(r.acq.formula).toBe(`취득가액 150,000,000 = 인가 전 분 실거래가 100,000,000${PLUS_PAID}`);
    expect(r.exp.formula).toBe("필요경비 3,500,000 = 인가 전 필요경비 2,000,000 + 인가 후 자본적지출·양도비 1,500,000 — 소득세법 §97 ①");
    expect([itemSum(r.exp.formula), r.exp.value, r.notes]).toEqual([3_500_000, 3_500_000, []]);
  });
  it("상속·증여 — 인가 전 분이 평가액임을 적는다", async () => {
    expect((await bundled(INH)).acq.formula).toBe(`취득가액 150,000,000 = 인가 전 분 상속개시일 평가액 100,000,000${PLUS_PAID}`);
    expect((await bundled(GIFT)).acq.formula).toBe(`취득가액 150,000,000 = 인가 전 분 증여 신고가액 100,000,000${PLUS_PAID}`);
  });
  it("총 양도비 — 추계 자산에 배분된 몫을 적는다 · 실가 자산은 차감됐다", async () => {
    const T = { totalTransferExpense: "10000000" };
    expect((await bundled(EST, T)).notes).toEqual([NOTE("4,444,444")]);
    expect((await bundled(S_AP, T)).notes).toEqual([NOTE("4,444,444")]);
    const actual = await bundled({}, T);
    expect([actual.notes, actual.exp.formula]).toEqual([[], "인가 후 자본적지출·양도비 4,444,444 — 소득세법 §97 ①"]);
  });
  it("승계 실거래가는 종전 문구", async () => {
    const r = await bundled({ ...SUCC, ...PAID });
    expect([r.acq.formula, r.exp.formula]).toEqual(["자산별 취득가액 = 250,000,000", "자본적지출 1,000,000 + 양도비 500,000 = 1,500,000 (§97① 2호·3호)"]);
  });
});

describe("B 단건 — §97②2호 단서", () => {
  const ACQ = "환산취득가액 차감 안 함 (소득세법 §97②2호 단서 — 환산취득가액 + 개산공제 122,400,000 < 자본적지출·양도비 등 150,000,000)";
  const FULL = "자본적지출·양도비 등 150,000,000 (소득세법 §97②2호 단서 — 환산취득가액 대신)";
  const RATIO = "자본적지출·양도비 등 150,000,000 × (평가액 − 지급받은 청산금) ÷ (평가액) = 125,000,000 (소득세법 §97②2호 단서 — 환산취득가액 대신 · 시행령 §166①2호 나목 안분)";
  it.each([
    ["아파트 납부", { ...EST, ...BIG }, FULL, 150_000_000, 58_910_000],
    ["입주권 납부", { ...RIGHT, ...EST, ...BIG }, FULL, 150_000_000, 80_820_000],
    ["토지 출자", { ...LAND, ...BIG }, FULL, 150_000_000, 80_820_000],
    ["아파트 수령", { ...EST, ...BIG, ...RECV, redevSettlementSaleDate: "2009-07-01" }, RATIO, 125_000_000, 78_860_000],
    ["입주권 수령", { ...RIGHT_RECV_EST, ...BIG }, RATIO, 125_000_000, 110_250_000],
  ] as [string, B, string, number, number][])("%s — 「= 0」 거짓 등식과 「실가 모드」가 없다", async (_n, a, exp, amount, tax) => {
    const r = await single(a);
    expect(r.acq.rows[0]).toEqual({ value: 0, formula: ACQ });
    expect(r.exp.rows[0]).toEqual({ value: amount, formula: exp });
    expect(r.exp.formula + r.exp.rows[0].formula).not.toContain("실가 모드");
    expect(r.exp.formula).not.toContain("실지거래가액 — 개산공제 미적용");
    expect(r.result.determinedTax).toBe(tax);
  });
  it("수령 동시신고의 청산금 분도 같은 문장이다", async () => {
    const r = await single({ ...EST, ...BIG, ...RECV, redevSettlementSaleDate: "2009-07-01" });
    expect(r.acq.rows[2].formula).toBe(ACQ);
  });
  it("본문(환산)이면 산식 그대로 — 적힌 식이 적힌 값을 만든다", async () => {
    const r = await single({ ...EST, ...PAID });
    expect(r.acq.rows[0].formula).toMatch(/^환산취득가 = 300,000,000 × \(80,000,000 ÷ 200,000,000\) = 120,000,000 /);
    expect([r.acq.rows[0].value, r.exp.rows[0].value, r.result.determinedTax]).toEqual([120_000_000, 2_400_000, 66_251_600]);
    expect(r.notes).toEqual([]); // 재개발 상세 카드가 알린다(Q-3 a)
  });
});

describe("C 단건 — 인가 전 분이 평가액", () => {
  const V = "취득 당시 실지거래가액으로 봄, 소득세법 시행령 §163 ⑨";
  const NOT_APPLIED = "증여일 현재 평가액 — 이월과세를 적용하지 않은 계산, 소득세법 시행령 §163 ⑨";
  it.each([
    ["상속", INH, `취득가액 = 100,000,000 (상속개시일 현재 평가액 — ${V})`],
    ["증여", GIFT, `취득가액 = 100,000,000 (증여일 현재 평가액 — ${V})`],
    ["상속 · 지분 1/2", { ...INH, ownershipNumerator: "1", ownershipDenominator: "2", ownershipRemainderThirdParty: "yes" }, `취득가액 = 50,000,000 (상속개시일 현재 평가액 — ${V})`],
    ["이월과세 — 기간 경과로 비교 안 함", EXPIRED, `취득가액 = 150,000,000 (${NOT_APPLIED})`],
    ["이월과세 — 비교 뒤 B", CO_B, `취득가액 = 60,000,000 (${NOT_APPLIED})`],
    ["대조 매매", {}, "실제 취득가액 = 100,000,000 (실가 모드)"],
    ["대조 이월과세 A", CO_A, "증여자 취득가액 = 50,000,000 (이월과세 — 「소득세법」 §97의2①1호)"],
  ] as [string, B, string][])("%s", async (_n, a, want) => {
    expect((await single(a)).acq.rows[0].formula).toBe(want);
  });
  it("평가액과 인가 전 분 금액이 다르면 평가액이라 하지 않는다", async () => {
    const f = mk([{ ...APT, ...INH }], "2024-06-01");
    const { result } = await call(f);
    const off = { ...result, inheritedAcquisitionDetail: { ...result.inheritedAcquisitionDetail, acquisitionPrice: 1 } };
    expect(viewSingle(off, f).acq.rows[0].formula).toBe("실제 취득가액 = 100,000,000 (실가 모드)");
  });
});

describe("D 단건 승계조합원 — 차감되지 않은 지출", () => {
  it.each([
    ["감정가액", { ...S_AP, ...PAID }, [NOTE("1,500,000")]], ["매매사례가액", { ...S_SC, ...PAID }, [NOTE("1,500,000")]], ["환산", { ...S_EST, ...PAID }, [NOTE("1,500,000")]],
    ["입력 없음", S_AP, []], ["실거래가(차감됨)", { ...SUCC, ...PAID }, []], ["환산 단서(차감됨)", { ...S_EST, capitalExpenditure: "300000000" }, []],
  ] as [string, B, string[]][])("%s", async (_n, a, notes) => { expect((await single(a)).notes).toEqual(notes); });
});

describe("E 토지 출자 — 분할 합 = 합계", () => {
  it.each([["본문", PAID, 52_400_000, "권리가액 300,000,000 − 환산취득가 120,000,000 − 개산공제 2,400,000 = 177,600,000"], ["단서", BIG, 200_000_000, "권리가액 300,000,000 − 자본적지출·양도비 등 150,000,000 = 150,000,000"]] as [string, B, number, string][])("%s", async (_n, o, total, gain) => {
    const r = await single({ ...LAND, ...o });
    expect([r.exp.value, r.exp.rows.reduce((s: number, x: B) => s + x.value, 0)]).toEqual([total, total]);
    expect(r.exp.rows[1]).toEqual({ value: 50_000_000, formula: "납부한 청산금(인가후 필요경비가 있으면 포함) 50,000,000 (개산공제 미적용)" });
    expect(r.gain.rows[0].formula).toBe(gain);
  });
});

describe("F 함께 양도 × 이월과세 — 취득가액·필요경비가 단건과 같다", () => {
  it.each([["기간 경과로 비교 안 함(종전 150,000,000 · 52,000,000)", EXPIRED, [200_000_000, 2_000_000]], ["비교 뒤 B", CO_B, [110_000_000, 2_000_000]], ["A", CO_A, [100_000_000, 7_000_000]]] as [string, B, number[]][])("%s", async (_n, a, want) => {
    const [s, b] = [await single(a), await bundled(a)];
    expect([s.acq.value, s.exp.value]).toEqual(want);
    expect([b.acq.value, b.exp.value]).toEqual(want);
    expect(b.p.transferPrice - want[0] - want[1]).toBe(b.p.transferGain);
  });
});

describe("V-3 1세대1주택 비과세·고가 안분", () => {
  it.each([["전액 비과세", "900000000"], ["고가 안분", "2000000000"]])("%s — 상속 평가액 · 환산 단서 문구가 같다", async (_n, price) => {
    const run = async (assetOver: B) => { const f = redevAptForm({ price, assetOver }); return viewSingle((await call(f)).result, f); };
    const inh = await run({ ...INH, acquisitionDate: "2008-01-01", inheritanceStartDate: "2008-01-01", publishedValueAtInheritance: "400000000", redevRightsValue: "500000000" });
    expect(inh.result.isExempt === true || inh.result.determinedTax === 0).toBe(price === "900000000");
    expect(inh.acq.rows[0].formula).toMatch(/^취득가액 = 400,000,000 \(상속개시일 현재 평가액/);
    const proviso = await run({ ...EST, redevRightsValue: "500000000", capitalExpenditure: "300000000" });
    expect(proviso.acq.rows[0].formula).toContain("환산취득가액 차감 안 함");
  });
});
