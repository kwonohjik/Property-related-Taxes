/**
 * anchor — 연간 합산(다건)이 재개발·재건축 완공 APT와 조합원입주권(소득세법 시행령 §166 · 승계취득분 §97①1호)을 계산하고,
 * 같은 신고의 다른 주택 건과 목록이 어긋나는지 대조한다 (계획서 `docs/00-pm/multi-open-five-blocked-types.plan.md` PR-2 · Q-1 a · Q-2 a).
 *
 * 종전: ⑧·⑫가 막았다. 차단만 풀면 원조합원 1주택 산출세액이 33,105,000 대신 405,435,000이 되고, 명부 대조는 두 자산을 보지 않아
 * 같은 날 판 주택과 재개발 APT가 둘 다 「1주택」으로 계산돼도 말이 없었다.
 * 폼 → ④ → ⑫ → ⑭ → 합산 엔진(시드 세율). 대조는 단건 route와 「함께 양도」 route다.
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST } from "@/app/api/calc/transfer/route";
import { POST as MULTI_POST } from "@/app/api/calc/transfer/multi/route";
import { collectMultiRosterIssues, multiRosterBlockMessage } from "@/lib/calc/multi-roster-parity";
import { MULTI_REDEVELOPMENT_INPUT_REQUIRED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { buildMultiItemPayload } from "@/lib/calc/multi-transfer-tax-api";
import { validateMultiSupportedMode } from "@/lib/calc/multi-transfer-tax-validate";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import { APT, LAND, SUCC, issuesOf, receiveOnly, redevForm, simultaneous, withBundledLand, type J } from "./_helpers/sr1225-redev-route";

const DATE = "2026-06-10";
const RIGHT: J = { ...APT, assetKind: "right_to_move_in", redevSubject: "right" };
const RIGHT_SUCC: J = { assetKind: "right_to_move_in", isSuccessorRightToMoveIn: true, acquisitionDate: "2018-03-01", fixedAcquisitionPrice: "", successorRightAcqPrice: "600000000", successorRightAddedContribution: "50000000" };
const NO_HOUSE = { householdHousingCount: "0" };

const post = async (handler: typeof POST, url: string, body: unknown) => {
  const res = await handler(new NextRequest(`http://localhost${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: (await res.json()) as J };
};
const single = async (f: J) => {
  const r = await post(POST, "/api/calc/transfer", buildTransferTaxRequestBody(f));
  expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
  return (r.json.data.result ?? r.json.data.aggregated) as J;
};
const multi = async (forms: J[], used = 0) => {
  const r = await post(MULTI_POST as typeof POST, "/api/calc/transfer/multi", {
    taxYear: 2026, annualBasicDeductionUsed: used,
    properties: forms.map((f, i) => ({ propertyId: `p${i + 1}`, propertyLabel: `양도 ${i + 1}번`, ...buildMultiItemPayload(f) })),
  });
  expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
  return r.json.data as J;
};
const money = (r: J) => [r.calculatedTax, r.reductionAmount, r.determinedTax, r.localIncomeTax, r.ruralSpecialTax ?? r.ruralSurtax ?? 0, r.totalTax];
const PENALTY = { enablePenalty: true, filingType: "none", penaltyReason: "normal", paymentDeadline: "2026-08-31", actualPaymentDate: "2026-12-31" };

const SAMPLES: [string, J, number][] = [
  ["완공APT 원조합원 · 1주택(12억 초과 안분)", redevForm(DATE, APT, 0), 33_105_000],
  ["완공APT 원조합원 · 2주택 중과", redevForm(DATE, APT, 1), 582_510_000],
  ["완공APT 토지 출자 · 2주택", redevForm(DATE, { ...LAND, redevCompletionDate: "2020-06-01" }, 1), 582_510_000],
  ["완공APT 승계조합원 · 2주택", redevForm(DATE, { ...SUCC, redevCompletionDate: "2020-06-01" }, 1), 520_510_000],
  ["완공APT 청산금 수령 동시신고", redevForm(DATE, { ...APT, ...simultaneous("2020-09-01") }, 1), 705_212_776],
  ["완공APT 청산금 수령 단독신고", redevForm(DATE, { ...APT, ...receiveOnly(DATE) }, 1), 44_296_111],
  ["입주권 원조합원 · 과세", redevForm(DATE, RIGHT, 1), 332_610_000],
  ["입주권 원조합원 · 1세대1입주권 비과세(12억 초과 안분)", redevForm(DATE, { ...RIGHT, redevExemptionEligibleAtApproval: "yes" }, 0, NO_HOUSE), 45_990_000], // (200,000,000 − 인가 전 몫 1억 × 24% − 2,500,000) × 38% − 19,940,000
  ["입주권 승계조합원", redevForm(DATE, RIGHT_SUCC, 1), 320_010_000], // (15억 − 6.5억 − 2,500,000) × 42% − 35,940,000
];

describe("MR-1 연간 합산 1건 = 단건", () => {
  it.each(SAMPLES)("%s — 기본 · 기사용 공제 100만원 · 가산세", async (_n, f, calculatedTax) => {
    expect(issuesOf(f)).toEqual([]);
    expect(validateMultiSupportedMode(f)).toBeNull();
    const s = await single(f);
    expect(s.calculatedTax).toBe(calculatedTax);
    expect(money(await multi([f]))).toEqual(money(s));
    const used = { ...f, annualBasicDeductionUsed: "1000000" };
    expect(money(await multi([used], 1_000_000))).toEqual(money(await single(used)));
    const late = { ...f, ...PENALTY };
    const lateSingle = await single(late);
    expect(lateSingle.totalTax).toBeGreaterThan(s.totalTax);
    expect(money(await multi([late]))).toEqual(money(lateSingle));
  });
  it("§89①4호 비과세·12억 초과 안분의 근거가 합산 결과 행에도 실린다(V-2)", async () => {
    const [p] = (await multi([SAMPLES[7][1]])).properties;
    expect(p.redevelopmentDetail.oneRightHighValueApplied).toBeDefined();
  });
});

describe("MR-2 연간 합산 2건 = 함께 양도(같은 날)", () => {
  it.each(SAMPLES.filter(([n]) => !n.includes("단독신고")))("%s + 토지", async (_n, f) => {
    const bundled = withBundledLand(f, 1_500_000_000);
    const land = { ...bundled, contractTotalPrice: "100000000", assets: [bundled.assets[1]], isOneHousehold: false, householdHousingCount: "0", houses: [] };
    expect(money(await multi([f, land]))).toEqual(money(await single(bundled)));
  });
});

describe("MR-3 서버 — §166 입력 없이 자산 종류만 오면 거부한다(G2-2)", () => {
  const strip = (f: J) => ({ ...(buildMultiItemPayload(f) as J), redevelopment: undefined });
  const send = (body: J) => post(MULTI_POST as typeof POST, "/api/calc/transfer/multi", { taxYear: 2026, properties: [{ propertyId: "p1", propertyLabel: "p1", ...body }] });
  it.each([["완공APT", SAMPLES[0][1]], ["완공APT 승계", SAMPLES[3][1]], ["입주권 원조합원", SAMPLES[6][1]]])("%s → 400", async (_n, f) => {
    const r = await send(strip(f));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain(MULTI_REDEVELOPMENT_INPUT_REQUIRED_MESSAGE);
  });
  it("승계조합원 입주권은 §166 입력이 원래 없다 → 200", async () => {
    expect(buildMultiItemPayload(SAMPLES[8][1])).not.toHaveProperty("redevelopment");
    expect((await send(buildMultiItemPayload(SAMPLES[8][1]))).status).toBe(200);
  });
});

// ── 명부 대조 ──
const item = (id: string, form: J): PropertyItem => ({ propertyId: id, propertyLabel: id, form, completionPercent: 100 });
const at = (date: string, address: string, asset: J, top: J = {}) => redevForm(date, { acquisitionDate: "2003-01-01", ...asset, addressJibun: address }, 0, top);
const HOUSE: J = {};
const DONE: J = { ...APT, redevCompletionDate: "2020-06-01" };
const P = "서울특별시 강남구 역삼동 1", Q = "서울특별시 강남구 역삼동 2";
const kinds = (ps: PropertyItem[]) => collectMultiRosterIssues(ps).map((i) => [i.kind, i.propertyId, i.blocking]);
const houseRow = (acquisitionDate: string) => ({ ...createHouseEntry("r1"), acquisitionOrigin: "general", acquisitionDate, region: "capital", officialPrice: "900000000" });
const rightRow = (acquisitionDate: string) => ({ id: "r1", type: "redevelopment_right", acquisitionDate, region: "capital", memberOrigin: "original_house" });
const withHouses = (rows: J[]) => ({ houses: rows, householdNoOtherHousesConfirmed: false, householdHousingCount: String(rows.length + 1) });
const withRights = (rows: J[]) => ({ presaleRights: rows, householdNoPresaleRightsConfirmed: false });

describe("MR-4 재개발 완공 APT — 주택과 같이 명백한 모순을 막는다(Q-2 a)", () => {
  it("같은 날 판 주택과 재개발 APT가 둘 다 1주택 → 막는다(종전 무반응)", () => {
    const ps = [item("P", at(DATE, P, HOUSE)), item("Q", at(DATE, Q, DONE))];
    expect(kinds(ps)).toEqual([["same_day_all_single", "P", true], ["same_day_all_single", "Q", true]]);
    expect(multiRosterBlockMessage(ps)).toContain("둘 다 1주택일 수 없습니다");
  });
  it("먼저 판 쪽이 나중 판 자산을 빠뜨리고 「없음」으로 확인 → 막는다(양방향)", () => {
    expect(kinds([item("P", at(DATE, P, HOUSE)), item("Q", at("2026-09-10", Q, DONE))])).toEqual([["missing_house_empty_roster", "P", true]]);
    expect(kinds([item("P", at(DATE, P, DONE)), item("Q", at("2026-09-10", Q, HOUSE))])).toEqual([["missing_house_empty_roster", "P", true]]);
  });
  it.each([["종전 주택 취득일", "2005-03-01"], ["준공일", "2020-06-01"], ["인가일", "2017-06-01"]])("짝 — 목록에 %s로 적었으면 말하지 않는다", (_n, date) => {
    expect(kinds([item("P", at(DATE, P, HOUSE, withHouses([houseRow(date)]))), item("Q", at("2026-09-10", Q, DONE))])).toEqual([]);
  });
  it("준공일을 모르면 두 목록을 모두 「없음」으로 확인했을 때만 막고, 입주권으로 적었으면 말하지 않는다", () => {
    const q = item("Q", at("2026-09-10", Q, { ...APT, redevCompletionDate: "" }));
    expect(kinds([item("P", at(DATE, P, HOUSE)), q])).toEqual([["missing_house_empty_roster", "P", true]]);
    expect(kinds([item("P", at(DATE, P, HOUSE, { householdNoPresaleRightsConfirmed: false })), q])).toEqual([["missing_house", "P", false]]);
    expect(kinds([item("P", at(DATE, P, HOUSE, withRights([rightRow("2005-03-01")]))), q])).toEqual([]);
  });
  it("그날 아직 준공 전이면 입주권이었다 — 막지 않고 입주권 목록을 안내한다", () => {
    const ps = [item("P", at(DATE, P, HOUSE)), item("Q", at("2026-09-10", Q, { ...APT, redevCompletionDate: "2026-08-01" }))];
    expect(kinds(ps)).toEqual([["missing_right", "P", false]]);
    expect(collectMultiRosterIssues(ps)[0].message).toContain("「분양권·입주권」 목록에 없습니다");
  });
  it("토지만 출자한 자산은 인가 전이면 주택도 입주권도 아니다 — 말하지 않는다", () => {
    const q = item("Q", at("2026-09-10", Q, { ...LAND, redevApprovalDate: "2026-07-01", redevCompletionDate: "2026-08-01" }));
    expect(kinds([item("P", at(DATE, P, HOUSE)), q])).toEqual([]);
  });
  it("이미 판 재개발 APT가 뒤 건 목록에 남으면 알린다 · 청산금 수령분 신고는 집을 판 것이 아니라 빼 둔다", () => {
    const later = item("P", at("2026-09-10", P, HOUSE, withHouses([houseRow("2020-06-01")])));
    const listsP = withHouses([houseRow("2003-01-01")]); // 먼저 판 건의 목록에는 나중에 판 주택이 있어야 한다
    expect(kinds([later, item("Q", at(DATE, Q, DONE, listsP))])).toEqual([["lingering_house", "P", false]]);
    const settlement = { ...DONE, ...receiveOnly(DATE) };
    expect(kinds([later, item("Q", at(DATE, Q, settlement, listsP))])).toEqual([]);
    expect(kinds([item("P", at(DATE, P, HOUSE)), item("Q", at(DATE, Q, settlement))])).toEqual([]);
  });
});

describe("MR-5 조합원입주권 — 알리기만 한다(Q-2 a)", () => {
  it("주택을 먼저 팔고 입주권을 빠뜨림 · 입주권을 먼저 팔고 주택을 빠뜨림 · 같은 날 → 모두 비차단", () => {
    const house = at(DATE, P, HOUSE), right = at(DATE, Q, RIGHT, NO_HOUSE);
    expect(kinds([item("P", house), item("Q", { ...right, transferDate: "2026-09-10" })])).toEqual([["missing_right", "P", false]]);
    expect(kinds([item("P", { ...house, transferDate: "2026-09-10" }), item("Q", right)])).toEqual([["missing_house_empty_roster", "Q", false]]);
    expect(kinds([item("P", house), item("Q", right)])).toEqual([["same_day_right", "P", false]]);
  });
  it("인가 전에 판 주택에는 그때 주택이었던 자산으로 안내한다", () => {
    const ps = [item("P", at(DATE, P, HOUSE)), item("Q", at("2026-09-10", Q, { ...RIGHT, redevApprovalDate: "2026-07-01" }, NO_HOUSE))];
    expect(kinds(ps)).toEqual([["missing_house_empty_roster", "P", false]]);
  });
  it("짝 — 입주권 목록에 적었으면 말하지 않고, 판 뒤에 남아 있으면 알린다", () => {
    const listed = withRights([rightRow("2005-03-01")]);
    expect(kinds([item("P", at(DATE, P, HOUSE, listed)), item("Q", at("2026-09-10", Q, RIGHT, NO_HOUSE))])).toEqual([]);
    expect(kinds([item("P", at("2026-09-10", P, HOUSE, listed)), item("Q", at(DATE, Q, RIGHT, withHouses([houseRow("2003-01-01")])))])).toEqual([["lingering_right", "P", false]]);
  });
  it("1세대가 아닌 입주권 건은 보유 목록이 결론에 닿지 않아 대조하지 않는다", () => {
    expect(kinds([item("P", at("2026-09-10", P, HOUSE)), item("Q", at(DATE, Q, RIGHT, { ...NO_HOUSE, isOneHousehold: false }))])).toEqual([]);
  });
});
