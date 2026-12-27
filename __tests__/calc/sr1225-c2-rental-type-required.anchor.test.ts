/**
 * 묶음 C2 — 장기임대주택(영 §167의3①2호) 유형 필수 anchor(⑧ → ④ → ⑫ → route → 엔진).
 *
 * SR1225-12 장기임대를 선언하면 유형(가~자목)을 고르게 한다(결정 Q-8 (나)). 중과를 계산하는 화면(계산기 · 다주택 중과 판정 메뉴)과
 *   그 route만 — 1세대1주택 판정 메뉴는 유형을 결론에 쓰지 않는다. 예외: §155⑳ 카드에서 옮긴 2020.8.18. 전 멸실 「예」 자동말소 행(P-08-g).
 *   고치기 전 관측: C2-12a · C2-12c 모두 ⑧ 0건 · 200 · 결정세액 286,410,000(유형 없는 「등록 + 5년」 폴백으로 배제).
 *   C2-V1 — 그 예외는 양도일 2020.8.18. 이후만이다. 그 전 양도는 엔진이 말소(부칙 제7조로 2020.8.18.)를 양도일 뒤로 읽어 등록 중 행으로 보고
 *   유형 없는 폴백으로 배제했다. 고치기 전 관측(2012 등록 · 임대개시 당시 9억 · 84개월 · 2019-03-01 자동말소 2채 · 양도 2020-08-17):
 *   멸실 「예」 ⑧ 0건 · 200 · 286,950,000(배제) / 멸실 「아니오」(가목) 645,050,000.
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { EX, M3, TD, cardForm, form, g2, gen, own, reg, rental, run, tax, unit, type J } from "./_helpers/sr1225-c1-rental-forms";
import { POST as MULTI_POST } from "@/app/api/calc/transfer/multi/route";
import { POST as SURCHARGE_POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { POST as ONE_HOUSE_POST } from "@/app/api/calc/one-house-exemption/route";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import { validateAllSteps as validateAllOneHouseSteps } from "@/lib/calc/one-house-exemption-validate";
import { rentalUnitToRosterRow } from "@/lib/calc/rental-units-to-roster-rows";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { rentalTypeRequiredFieldErrors } from "@/lib/api/rental-type-required-guard";

/** 유형을 고르지 않은 장기임대 칸 — 등록 · 임대 2010-01-01 · 아파트 · 5% 미충족(유형을 고르면 가목 한도 · 아파트 결격에 걸리는 시료) */
const untyped = (over: J = {}): J => ({
  isLongTermRental: true, isRegisteredRental: true, isApartment: true, rentIncreaseUnder5Pct: false,
  businessRegistrationDate: "2010-01-01", rentalRegistrationDate: "2010-01-01", rentalRegisteredDate: "2010-01-01", rentalStartDate: "2010-01-01", ...over,
});
const TYPE_MSG = /장기임대주택 유형\(가~자목\)을 고르세요/;
const fieldKeys = (o: { error?: J }) => Object.keys(o.error?.fieldErrors ?? {});

describe("SR1225-12 장기임대 선언 · 유형 필수(결정 Q-8 (나))", () => {
  it("C2-12a 계산기 · 다른 2채 유형 없음 → ⑧이 두 행의 유형 칸을 가리킨다", async () => {
    const o = await run(form(TD, [gen("h1", untyped()), gen("h2", untyped())]));
    expect(o.issues.map((i: J) => i.message)).toEqual([
      expect.stringMatching(/^보유 주택 1: /), expect.stringMatching(/^보유 주택 2: /),
    ]);
    expect(o.issues.every((i: J) => TYPE_MSG.test(i.message))).toBe(true);
  });
  it("C2-12b 같은 본문을 /api/calc/transfer에 직접 → 400(두 행의 rentalType)", async () => {
    const o = await run(form(TD, [gen("h1", untyped()), gen("h2", untyped())]));
    expect(o.status).toBe(400);
    expect(fieldKeys(o)).toEqual(["houses.1.rentalType", "houses.2.rentalType"]);
  });
  it("C2-12b 다건 /api/calc/transfer/multi → 400(자산마다)", async () => {
    const payload = buildPropertyPayload(form(TD, [gen("h1", untyped()), gen("h2", untyped())])) as Record<string, unknown>;
    const res = await MULTI_POST(new NextRequest("http://localhost/api/calc/transfer/multi", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ taxYear: 2026, properties: [{ propertyId: "p1", propertyLabel: "건1", ...payload }] }),
    }));
    const j: J = await res.json();
    expect(res.status).toBe(400);
    expect(Object.keys(j.error.fieldErrors)).toEqual(["properties.0.houses.1.rentalType", "properties.0.houses.2.rentalType"]);
  });
  it("C2-12b 짝: 유형을 고르면 200", async () => {
    const o = await run(form(TD, [rental("h1", "A", "2010-01-01"), rental("h2", "A", "2010-01-01")]));
    expect(o.issues).toEqual([]);
    expect(o.status).toBe(200);
  });
  it("C2-12c 양도 주택 선언 · 유형 없음 → ⑧ 1건 · 400", async () => {
    const o = await run(form(TD, g2(), own(untyped())));
    expect(o.issues).toHaveLength(1);
    expect(o.issues[0].message).toMatch(/^양도 주택 장기임대: /);
    expect(o.issues[0].message).toMatch(TYPE_MSG);
    expect(o.status).toBe(400);
    expect(fieldKeys(o)).toEqual(["houses.0.rentalType"]);
  });

  const menuForm = () =>
    buildCaseForm({
      id: "c2-12", docNo: "", docDate: "", basis: "current", today: "2026-12-06", summary: "", bucket: "match",
      form: {
        transferDate: TD, contractTotalPrice: "1500000000", isOneHousehold: true,
        asset: { assetKind: "housing", acquisitionDate: "2005-01-01", regionCode: "1168010600", standardPriceAtTransfer: "900000000", residenceInputMode: "direct", residencePeriodMonthsAsset: "0" },
        houses: [
          { id: "h1", regionCode: "1168010600", acquisitionDate: "2003-03-01", officialPrice: "900000000", ...untyped() },
          { id: "h2", regionCode: "1168010600", acquisitionDate: "2003-03-01", officialPrice: "900000000", ...untyped() },
        ],
      },
    } as unknown as RulingCase);
  const post = async (route: typeof SURCHARGE_POST, path: string, body: unknown) => {
    const res = await route(new NextRequest(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
    return { status: res.status, j: (await res.json()) as J };
  };
  it("C2-12d 다주택 중과 판정 메뉴 → ⑧ 두 행 · 400", async () => {
    const f = menuForm();
    const errs = validateAllSurchargeSteps(f).filter((e) => e.severity === "error");
    expect(errs.map((e) => e.field)).toEqual(["houses.0", "houses.1"]); // 중과 축 행 오류는 행 앵커(양도일 현재 보유 행만 — ④ · ⑫와 같은 범위)
    expect(errs.every((e) => TYPE_MSG.test(e.message))).toBe(true);
    const { status, j } = await post(SURCHARGE_POST, "/api/calc/multi-house-surcharge-judgment", buildMultiHouseSurchargeApiBody(f));
    expect(status).toBe(400);
    expect(Object.keys(j.error.fieldErrors ?? {}).filter((k) => k.endsWith("rentalType"))).toHaveLength(2);
  });
  it("C2-12e 짝: 1세대1주택 판정 메뉴 → ⑧ 0건(유형) · 200", async () => {
    const f = menuForm();
    expect(validateAllOneHouseSteps(f).filter((e) => e.field.endsWith("rentalType"))).toEqual([]);
    const { status } = await post(ONE_HOUSE_POST, "/api/calc/one-house-exemption", buildOneHouseExemptionApiBody(f));
    expect(status).toBe(200);
  });

  // 카드 호(2015 등록 · 2019-03-01 자동말소 · 단기)를 명부로 옮긴 행 — 취득일 · 기준시가는 사용자가 채운다(카드에 칸이 없다)
  const moved = (demolished: "yes" | "no"): J[] => {
    const ctx = cardForm(TD, {}, "0").assets[0];
    return ["u1", "u2"].map((id) => ({
      ...rentalUnitToRosterRow(unit(id, {
        ...reg("2015-03-01"), rentalCategory: "long_general", isApartment: false, rentalMonths: "48", rentalAutoTermination: true,
        registrationCancellationDate: "2019-03-01", terminatedRegistrationType: "short_term", terminationReason: "auto", preAddendaDemolished: demolished,
      }), { asset: ctx, transferDate: TD }),
      acquisitionDate: "2014-01-01", officialPrice: "900000000", rentalStartDate: "2015-03-01",
    }));
  };
  it("C2-12f 짝: 카드에서 옮긴 멸실 「예」 행 → 유형 없이 ⑧ 0건 · 200 · 2호 아님(3주택 중과)", async () => {
    const rows = moved("yes");
    expect(rows.map((h) => [h.id, h.rentalType])).toEqual([["rental-card-u1", undefined], ["rental-card-u2", undefined]]);
    const o = await run(form(TD, rows));
    expect(o.issues).toEqual([]);
    expect(o.status).toBe(200);
    expect(tax(o)).toBe(M3);
  });
  it("C2-12f 짝: 카드에서 옮긴 멸실 「아니오」 행 → 유형이 실려 와 ⑧ 0건 · 200 · 2호(배제)", async () => {
    const rows = moved("no");
    expect(rows.every((h) => h.rentalType === "A")).toBe(true);
    const o = await run(form(TD, rows));
    expect(o.issues).toEqual([]);
    expect(o.status).toBe(200);
    expect(tax(o)).toBe(EX);
  });
  it("C2-12f 짝: 카드 이동 행이어도 자동말소가 아니면 예외가 아니다 → ⑧ · 400", async () => {
    const rows = moved("yes").map((h) => ({ ...h, rentalCancellationReason: "voluntary", rentalCancelledDate: "2021-03-01" }));
    const o = await run(form(TD, rows));
    expect(o.issues.every((i: J) => TYPE_MSG.test(i.message))).toBe(true);
    expect(o.issues).toHaveLength(2);
    expect(o.status).toBe(400);
  });

  // C2-V1 — 카드 호(2012 등록 · 장기일반 매입 · 비아파트 · 84개월 · 임대개시 당시 9억 · 2019-03-01 자동말소)를 옮긴 행.
  // 임대개시 당시 9억이라 가목(6억 한도 — 영 §167의3①2호 가목)을 고르면 배제가 아니고, 유형 없는 폴백이면 배제다.
  const PRE = "2020-08-17";
  const movedAt = (td: string, demolished: "yes" | "no"): J[] => {
    const ctx = cardForm(td, {}, "0").assets[0];
    return ["u1", "u2"].map((id) => ({
      ...rentalUnitToRosterRow(unit(id, {
        ...reg("2012-03-01"), rentalCategory: "long_general", isApartment: false, rentalMonths: "84", rentalAutoTermination: true,
        standardPriceAtRentalStart: "900000000",
        registrationCancellationDate: "2019-03-01", terminatedRegistrationType: "short_term", terminationReason: "auto", preAddendaDemolished: demolished,
      }), { asset: ctx, transferDate: td }),
      acquisitionDate: "2005-01-01", officialPrice: "900000000", rentalStartDate: "2012-03-01",
    }));
  };
  it("C2-12f 짝: 양도일 2020-08-17 멸실 「예」 이동 행 → ⑧ · 400(양도일에 등록 중이라 예외가 아니다)", async () => {
    const rows = movedAt(PRE, "yes");
    expect(rows.map((h) => [h.id, h.rentalType])).toEqual([["rental-card-u1", undefined], ["rental-card-u2", undefined]]);
    const o = await run(form(PRE, rows));
    expect(o.issues).toHaveLength(2);
    expect(o.issues.every((i: J) => TYPE_MSG.test(i.message))).toBe(true);
    expect(o.status).toBe(400);
    expect(fieldKeys(o)).toEqual(["houses.1.rentalType", "houses.2.rentalType"]);
  });
  it("C2-12f 짝: 양도일 2020-08-17 · 같은 행에 가목을 고르면 ⑧ 0건 · 200 · 멸실 「아니오」 이동 행과 같은 세액(배제 아님)", async () => {
    const chosen = await run(form(PRE, movedAt(PRE, "yes").map((h) => ({ ...h, rentalType: "A" }))));
    const carried = await run(form(PRE, movedAt(PRE, "no")));
    expect(chosen.issues).toEqual([]);
    expect(chosen.status).toBe(200);
    expect(carried.status).toBe(200);
    expect(tax(chosen)).toBe(645_050_000);
    expect(tax(carried)).toBe(645_050_000);
  });
  it("C2-12f 짝: 양도일 2020-08-18(경계) 멸실 「예」 이동 행 → 유형 없이 ⑧ 0건 · 200 · 배제 아님", async () => {
    const td = "2020-08-18";
    const o = await run(form(td, movedAt(td, "yes")));
    expect(o.issues).toEqual([]);
    expect(o.status).toBe(200);
    expect(tax(o)).toBe(645_050_000);
  });
  // C2-V5 — 다건 route · 다주택 중과 판정 메뉴 route도 그 자산(그 판정)의 양도일을 가드에 넘긴다(경계 2020-08-18 짝)
  const multiPost = async (td: string) => {
    const payload = buildPropertyPayload(form(td, movedAt(td, "yes"))) as Record<string, unknown>;
    const res = await MULTI_POST(new NextRequest("http://localhost/api/calc/transfer/multi", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ taxYear: Number(td.slice(0, 4)), properties: [{ propertyId: "p1", propertyLabel: "건1", ...payload }] }),
    }));
    return { status: res.status, j: (await res.json()) as J };
  };
  it("C2-12f 짝: 다건 route — 양도일 2020-08-17 멸실 「예」 이동 행 → 400(자산의 두 행 rentalType) · 2020-08-18 → 200", async () => {
    const pre = await multiPost(PRE);
    expect(pre.status).toBe(400);
    expect(Object.keys(pre.j.error.fieldErrors)).toEqual(["properties.0.houses.1.rentalType", "properties.0.houses.2.rentalType"]);
    const at = await multiPost("2020-08-18");
    expect(at.status).toBe(200);
  });
  const movedMenuForm = (td: string) =>
    buildCaseForm({
      id: "c2-v5", docNo: "", docDate: "", basis: "current", today: "2026-12-06", summary: "", bucket: "match",
      form: {
        transferDate: td, contractTotalPrice: "1500000000", isOneHousehold: true,
        asset: { assetKind: "housing", acquisitionDate: "2005-01-01", regionCode: "1168010600", standardPriceAtTransfer: "900000000", residenceInputMode: "direct", residencePeriodMonthsAsset: "0" },
        houses: movedAt(td, "yes"),
      },
    } as unknown as RulingCase);
  it("C2-12f 짝: 다주택 중과 판정 메뉴 — 양도일 2020-08-17 멸실 「예」 이동 행 → ⑧ 두 행 · 400 · 2020-08-18 → ⑧ 0건 · 200", async () => {
    const pre = movedMenuForm(PRE);
    const errs = validateAllSurchargeSteps(pre).filter((e) => e.severity === "error");
    expect(errs.map((e) => e.field)).toEqual(["houses.0", "houses.1"]);
    expect(errs.every((e) => TYPE_MSG.test(e.message))).toBe(true);
    const r1 = await post(SURCHARGE_POST, "/api/calc/multi-house-surcharge-judgment", buildMultiHouseSurchargeApiBody(pre));
    expect(r1.status).toBe(400);
    expect(Object.keys(r1.j.error.fieldErrors ?? {})).toEqual(["property.houses.1.rentalType", "property.houses.2.rentalType"]);
    const at = movedMenuForm("2020-08-18");
    expect(validateAllSurchargeSteps(at).filter((e) => e.severity === "error")).toEqual([]);
    const r2 = await post(SURCHARGE_POST, "/api/calc/multi-house-surcharge-judgment", buildMultiHouseSurchargeApiBody(at));
    expect(r2.status).toBe(200);
  });
  it("C2-12f 짝: ⑫ 가드는 양도일을 받는다 — 같은 카드 id 행이 2020-08-17 막히고 2020-08-18 통과 · 양도일 없으면 막힌다", () => {
    const row = { id: "rental-card-x", isLongTermRental: true, rentalCancellationReason: "auto", rentalCancelledDate: "2019-03-01" };
    expect(rentalTypeRequiredFieldErrors([row], "2020-08-17")).toEqual({ "houses.0.rentalType": [expect.stringMatching(TYPE_MSG)] });
    expect(rentalTypeRequiredFieldErrors([row], "2020-08-18")).toBeUndefined();
    expect(rentalTypeRequiredFieldErrors([row], undefined)).toEqual({ "houses.0.rentalType": [expect.stringMatching(TYPE_MSG)] });
  });
});
