/**
 * anchor — MHS2612-MS-05 (P-07-f) 양도 주택 9호 단서(정비구역·사업시행구역 3상태)·12호 가·나목 칸 — 폼 → ④ → route(⑫⑭) → 엔진.
 *
 * | # | 내용 |
 * |---|---|
 * | A | 판정 메뉴 route 세액(계획 §5 #1~#5) — 「예」·「아니오」·「모름」(+경고)·미답 · 주택 1 + 입주권 1 세대 |
 * | B | 범위 경계(#6·#7) — 양도 당시 기준시가 1억/1억+1/0 · 양도일 2018-03-31 |
 * | C | ⑫ 모순 refine(#8) · 표 ⑤ 명부 행 회귀 가드(#9) |
 * | D | 12호 가·나목(#10~#13c) — D6 전환 후 헤드라인 · 면적 · 준공일 · 아파트 칸(2호·3호 읽기 전용 갈래 포함) |
 * | E | D6 왕복(#15·#15b) — 행 ↔ 양도 주택 |
 * | F | 격자(#16~#21) — 비조정 · 한시배제 창(메뉴 vs 계산기) · NH-14 첫 자산 토지 · 토글 ON 뒤 범위 이탈 · 조정대상지역 판정 = 본문 |
 *
 * ⚠️ 판정 메뉴 route(`buildMultiHouseSurchargeApiBody` → POST)를 쓴다 — 계산기와 같은 ④(`buildHousesPayload`)·⑫⑭·엔진이다.
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST as surchargePOST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { buildHousesPayload } from "@/lib/calc/transfer-tax-api-houses";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStep1Issues } from "@/lib/calc/transfer-tax-validate-step1";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import {
  collectSellingSmallHouseFactsIssues,
  sellingFactsQuestionScope,
  sellingHouseApartmentAskedHere,
  sellingHouseApartmentFact,
  sellingRedevZoneFactInScope,
  sellingRedevZonePayload,
  sellingRedevZoneQuestionInScope,
  sellingSmallNewHousePayload,
  sellingSmallNewHouseSectionVisible,
  smallHouseZoneBasis,
} from "@/lib/calc/selling-house-12ho-9ho";
import { swapSellingHouse } from "@/lib/calc/swap-selling-house";
import { isRegulatedByBjdCode } from "@/lib/tax-engine/data/regulated-areas";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const HAEUNDAE = "2635010100"; // 부산 해운대 — 비조정(2021 기준 조정대상지역 아님)
const SIM = { acquisitionPrice: 200_000_000, expenses: 0 };

type Row = Partial<HouseEntry> & { id: string };
/** 판정 메뉴 폼 — 양도 강남 `price`(양도 당시 기준시가) */
function menuForm(td: string, sellingAcq: string, price: string, houses: Row[], top: Record<string, unknown> = {}, region = GANGNAM): OneHouseJudgmentFormData {
  const c = {
    id: "ms05", docNo: "", docDate: "", basis: "current", today: "2026-12-07", summary: "", bucket: "match",
    form: {
      transferDate: td,
      contractTotalPrice: "500000000",
      isOneHousehold: true,
      asset: { assetKind: "housing", acquisitionDate: sellingAcq, regionCode: region, standardPriceAtTransfer: price },
      houses: houses.map((h) => ({ acquisitionDate: "2015-01-01", ...h })),
      ...top,
    },
  } as unknown as RulingCase;
  return buildCaseForm(c);
}
const withSe = (f: OneHouseJudgmentFormData, se: Record<string, unknown>): OneHouseJudgmentFormData => ({ ...f, sellingHouseExclusion: se }) as OneHouseJudgmentFormData;
const SC = (over: Partial<HouseEntry> = {}): Row => ({ id: "sc", regionCode: SEOCHO, officialPrice: "500000000", ...over });

async function post(body: unknown) {
  const res = await surchargePOST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
}
async function judge(f: OneHouseJudgmentFormData) {
  const r = await post({ ...buildMultiHouseSurchargeApiBody(f), simulation: SIM });
  expect(r.status, JSON.stringify(r.json?.error)).toBe(200);
  const d = r.json.data;
  return {
    type: d.headline.result.surchargeType as string,
    count: d.headline.result.effectiveHouseCount as number,
    reasons: d.headline.result.exclusionReasons.map((e: { type: string }) => e.type) as string[],
    warnings: d.headline.result.warnings as string[],
    withTotal: d.simulation?.withSurcharge?.totalTax as number | undefined,
  };
}
const zoneWarn = (w: string[]) => w.filter((x) => x.includes("정비구역·사업시행구역에 소재하는지 확인되지 않아"));
const menuIssues = (f: OneHouseJudgmentFormData) =>
  Object.values(validateAllSurchargeSteps(f)).flat().filter((e) => /^sellingHouseExclusion\.(redevelopmentZoneAnswer|acquisitionPrice|exclusiveArea|completionDate|isApartment)$/.test(e.field));

const P1 = () => menuForm("2021-06-01", "2015-01-01", "100000000", [SC()]); // 양도 강남 1억 + 서초 5억 · 양도가 5억 · 취득가 2억
const P5 = () =>
  ({
    ...menuForm("2021-06-01", "2018-01-01", "100000000", []),
    presaleRights: [{ id: "r1", type: "redevelopment_right", acquisitionDate: "2016-01-01", region: "capital", regionCode: SEOCHO, rightValue: "300000000" }],
  }) as unknown as OneHouseJudgmentFormData;

describe("MS05-A 9호 단서 3상태 — route 세액 (계획 §5 #1~#5)", () => {
  it("[#1·#2·#3·#4] 양도 강남 1억 + 서초 5억 — 예: 중과 · 아니오: 배제 · 모름: 중과 + 경고 · 미답: ⑧ 1건(배선상 종전 결과)", async () => {
    const yes = await judge(withSe(P1(), { redevelopmentZoneAnswer: "yes" }));
    expect([yes.type, yes.count, yes.reasons, yes.withTotal]).toEqual(["multi_house_2", 2, [], 168_465_000]); // 80,498,000 과소 해소(P1b 주입 실측)
    expect(zoneWarn(yes.warnings)).toEqual([]);

    const no = await judge(withSe(P1(), { redevelopmentZoneAnswer: "no" }));
    expect([no.type, no.reasons, no.withTotal]).toEqual(["none", ["low_price_two_house"], 87_967_000]);

    const unknown = await judge(withSe(P1(), { redevelopmentZoneAnswer: "unknown" }));
    expect([unknown.type, unknown.reasons, unknown.withTotal]).toEqual(["multi_house_2", [], 168_465_000]);
    expect(zoneWarn(unknown.warnings)).toHaveLength(1);
    expect(zoneWarn(unknown.warnings)[0]).toContain(`${MULTI_HOUSE.TWO_HOUSE_SMALL_HOUSE} 단서`);

    // 미답: ⑧이 막는다(화면 경로로는 route에 닿지 않는다). 직접 본문은 종전대로 「정비구역 아님」.
    expect(menuIssues(P1()).map((e) => e.field)).toEqual(["sellingHouseExclusion.redevelopmentZoneAnswer"]);
    const blank = await judge(P1());
    expect([blank.type, blank.withTotal]).toEqual(["none", 87_967_000]);
  });

  it("[#5] 주택 1 + 조합원입주권 1 세대 — 질문 노출 · 「예」면 중과 · 근거는 §167의11①9호 단서", async () => {
    const base = P5();
    const v = { ...base, householdHousingCount: "1" } as unknown as TransferFormData;
    expect(sellingRedevZoneQuestionInScope(v, { judgmentMenu: true })).toBe(true);
    expect(smallHouseZoneBasis(v)).toBe(`${MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_SMALL_HOUSE} 단서`);
    const none = await judge(withSe(base, { redevelopmentZoneAnswer: "no" }));
    expect([none.type, none.count, none.withTotal]).toEqual(["none", 2, 95_491_000]);
    const yes = await judge(withSe(base, { redevelopmentZoneAnswer: "yes" }));
    expect([yes.type, yes.count, yes.withTotal]).toEqual(["multi_house_2", 2, 168_465_000]); // 72,974,000 과소 해소
    const unknown = await judge(withSe(base, { redevelopmentZoneAnswer: "unknown" }));
    expect(zoneWarn(unknown.warnings)[0]).toContain(`${MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_SMALL_HOUSE} 단서`);
    expect(menuIssues(base).map((e) => e.field)).toEqual(["sellingHouseExclusion.redevelopmentZoneAnswer"]);
  });
});

describe("MS05-B 범위 경계 (#6·#7)", () => {
  const view = (price: string, td = "2021-06-01") =>
    ({ ...menuForm(td, "2015-01-01", price, [SC()]), householdHousingCount: "2" }) as unknown as TransferFormData;
  it("[#6] 양도 당시 기준시가 정확히 1억 = 범위 안 · 1억 + 1원 = 범위 밖 · 0(미입력) = 범위 밖", () => {
    expect(sellingRedevZoneQuestionInScope(view("100000000"), { judgmentMenu: true })).toBe(true);
    expect(sellingRedevZoneQuestionInScope(view("100000001"), { judgmentMenu: true })).toBe(false);
    expect(sellingRedevZoneQuestionInScope(view("0"), { judgmentMenu: true })).toBe(false);
    // ④도 같은 사실 범위 — 1억 + 1원이면 답을 싣지 않는다
    const f = withSe(menuForm("2021-06-01", "2015-01-01", "100000001", [SC()]), { redevelopmentZoneAnswer: "yes" });
    expect(sellingRedevZonePayload(f.assets[0], f.sellingHouseExclusion, f.transferDate)).toEqual({});
  });
  it("[#7] 양도일 2018-03-31 = 범위 밖(§104⑦ 시행 전) · 2018-04-01 = 안", () => {
    expect(sellingRedevZoneFactInScope(view("90000000", "2018-03-31").assets[0], "2018-03-31")).toBe(false);
    expect(sellingRedevZoneFactInScope(view("90000000", "2018-04-01").assets[0], "2018-04-01")).toBe(true);
  });
});

describe("MS05-C ⑫ 모순 refine · 표 ⑤ 회귀 가드 (#8·#9)", () => {
  it("[#8] isRedevelopmentZone + redevelopmentZoneUnknown 동시 → 400", async () => {
    const body = buildMultiHouseSurchargeApiBody(P1()) as { property: { houses: Record<string, unknown>[] } };
    const selling = body.property.houses.find((h) => h.id === "selling")!;
    const both = await post({ ...body, property: { ...body.property, houses: [{ ...selling, isRedevelopmentZone: false, redevelopmentZoneUnknown: true }, ...body.property.houses.slice(1)] } });
    expect(both.status).toBe(400);
    expect(JSON.stringify(both.json.error?.fieldErrors ?? {})).toContain("redevelopmentZoneUnknown");
    const only = await post({ ...body, property: { ...body.property, houses: [{ ...selling, redevelopmentZoneUnknown: true }, ...body.property.houses.slice(1)] }, simulation: SIM });
    expect(only.status).toBe(200);
  });

  it("[#9] 표 ⑤ 명부 행 9천만 — 칩 미설정·false = 배제 · true = 중과(칩을 건드리지 않은 행의 결론이 안 바뀐다)", async () => {
    const out: string[] = [];
    for (const zone of [undefined, false, true]) {
      const f = menuForm("2026-07-01", "2015-01-01", "500000000", [{ id: "zz", regionCode: GANGNAM, officialPrice: "90000000", ...(zone === undefined ? {} : { isRedevelopmentZone: zone }) }]);
      const r = await post({ ...buildMultiHouseSurchargeApiBody(f), simulation: SIM });
      expect(r.status).toBe(200);
      out.push(r.json.data.rows.houses.find((x: { houseId: string }) => x.houseId === "zz").result.surchargeType);
    }
    expect(out).toEqual(["none", "none", "multi_house_2"]);
  });
});

describe("MS05-D 12호 가·나목 — 양도 주택 칸", () => {
  const NH: Row = {
    id: "nh", regionCode: GANGNAM, acquisitionDate: "2024-06-01", officialPrice: "500000000",
    acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01", isApartment: false,
  };
  const P3 = (nh: Row = NH) => menuForm("2026-07-01", "2015-01-01", "500000000", [nh]);

  it("[#10] D6 전환 — 행의 12호 사실이 양도 주택 칸으로 옮겨져 12호 성립 · 주택 수 1 · 중과 없음", async () => {
    const { form: swapped } = swapSellingHouse(P3(), "nh");
    expect(swapped.sellingHouseExclusion).toMatchObject({ smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01" });
    // 행 isApartment: false(팩토리 기본값)는 답이 아니라 옮기지 않는다(L04) — ⑧이 아파트 여부를 다시 묻는다
    expect(swapped.sellingHouseExclusion?.isApartment).toBeUndefined();
    const f = { ...swapped, contractTotalPrice: "500000000" } as OneHouseJudgmentFormData;
    expect(menuIssues(f).map((e) => e.field)).toEqual(["sellingHouseExclusion.isApartment"]);
    const answered = withSe(f, { ...swapped.sellingHouseExclusion, isApartment: false });
    expect(menuIssues(answered)).toEqual([]);
    const r = await judge(answered);
    expect([r.type, r.count]).toEqual(["none", 1]);
    const control = await judge({ ...f, sellingHouseExclusion: undefined } as OneHouseJudgmentFormData); // 12호 사실 없이 전환(종전 결과 — 칸이 없어 사실이 사라지던 경로)
    // 세액은 이 anchor의 sim(취득가 2억 · 경비 0) 실측이다 — 사실이 옮겨지면 중과 없음(주택 수 1), 사라지면 중과(주택 수 2): 65,450,000 과대(계획 P3b·P3c와 같은 구조)
    expect([r.withTotal, control.type, control.count, control.withTotal]).toEqual([102_421_000, "multi_house_2", 2, 167_871_000]);
  });

  it("[#11] 같은 시료 전용 70㎡ — 12호 불성립(가목 60㎡ 초과)", async () => {
    const f = withSe(P3({ ...NH, exclusiveArea: "70" }), { smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "70", completionDate: "2024-03-01", isApartment: false });
    const r = await judge(f);
    expect([r.type, r.count]).toEqual(["multi_house_2", 2]);
  });

  it("[#12] 토글 ON · 준공일 비움 · 준공 후 미분양 OFF → ⑧ 준공일 1건 · 미분양 ON이면 준공일·아파트를 요구하지 않는다", () => {
    const f = P3();
    const on = withSe(f, { smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50", isApartment: false });
    expect(menuIssues(on).map((e) => e.field)).toEqual(["sellingHouseExclusion.completionDate"]);
    const unsold = withSe(f, { smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50", isUnsoldNewHouse: true });
    expect(menuIssues(unsold)).toEqual([]);
    const empty = withSe(f, { smallNewHouseDeclared: true });
    expect(menuIssues(empty).map((e) => e.field)).toEqual([
      "sellingHouseExclusion.acquisitionPrice",
      "sellingHouseExclusion.exclusiveArea",
      "sellingHouseExclusion.completionDate",
      "sellingHouseExclusion.isApartment",
    ]);
  });

  it("[#13] 가목 · 아파트(도시형 생활주택인 아파트 제외) → 12호 불성립", async () => {
    const f = withSe(menuForm("2026-07-01", "2024-06-01", "500000000", [SC()]), { smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01", isApartment: true });
    const r = await judge(f);
    expect([r.type, r.count]).toEqual(["multi_house_2", 2]);
    const other = await judge(withSe(menuForm("2026-07-01", "2024-06-01", "500000000", [SC()]), { smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01", isApartment: false }));
    expect([other.type, other.count]).toEqual(["none", 1]); // 대조 — 같은 사실에 「그 밖」이면 12호 성립
  });

  it("[#13b·#13c] 2호 ON — 12호 칸은 2호 칸의 아파트 값을 읽는다(`?? false`) · 도시형 생활주택인 아파트 「예」면 가목 4) 충족", () => {
    const base = P3();
    const rental = (over: Record<string, unknown>) => ({
      smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01",
      longTermRental: { isLongTermRental: true, ...over },
    });
    const asRow = (se: Record<string, unknown>) => {
      const f = withSe(base, se);
      return buildHousesPayload(f.assets[0], f.houses, 0, f.sellingHouseExclusion, f.transferDate, { includeSellingWithoutRoster: true })![0] as Record<string, unknown>;
    };
    // #13c 아파트 칩 미조작(undefined) → ⑧ 아파트 오류 없음 · ④ isApartment false
    const untouched = withSe(base, rental({}));
    expect(menuIssues(untouched).filter((e) => e.field === "sellingHouseExclusion.isApartment")).toEqual([]);
    expect(sellingHouseApartmentFact(untouched.sellingHouseExclusion)).toBe(false);
    expect(sellingHouseApartmentAskedHere(untouched.sellingHouseExclusion)).toBe(false);
    expect(asRow(rental({}))).toMatchObject({ isApartment: false, acquisitionPrice: 500_000_000, exclusiveArea: 50, completionDate: "2024-03-01" });
    // #13b 아파트 칩 ON + 도시형 생활주택인 아파트 「예」 → 와이어가 두 사실을 함께 싣는다(엔진 `12ho.ts` — 가목 4) 괄호)
    const urban = asRow(rental({ isApartment: true, rentalType: "A", isUrbanLifeHousingApartment: true, isRegisteredRental: true }));
    expect(urban).toMatchObject({ isApartment: true, isUrbanLifeHousingApartment: true, completionDate: "2024-03-01" });
  });

  it("[#19] 토글 ON 뒤 양도일을 2024-02-28로 바꿔도 섹션이 보여 끌 수 있다 · ⑧ 0건 · ④ 미전송", () => {
    const f = withSe(menuForm("2024-02-28", "2015-01-01", "500000000", [SC()]), { smallNewHouseDeclared: true });
    const v = { ...f, householdHousingCount: "2" } as unknown as TransferFormData;
    expect(sellingSmallNewHouseSectionVisible(v, { judgmentMenu: true })).toBe(true);
    expect(menuIssues(f)).toEqual([]);
    expect(sellingSmallNewHousePayload(f.assets[0], { smallNewHouseDeclared: true, acquisitionPrice: "1", exclusiveArea: "50" }, f.transferDate)).toEqual({});
  });
});

describe("MS05-E D6 왕복 (#15·#15b)", () => {
  it("[#15] 행(정비구역 true) → 양도 「예」 → 행(true) · 양도 「모름」 → 행(비움 + 고지)", () => {
    const f = menuForm("2021-06-01", "2015-01-01", "500000000", [SC({ isRedevelopmentZone: true, officialPrice: "90000000" })]);
    const once = swapSellingHouse(f, "sc");
    expect(once.form.sellingHouseExclusion).toMatchObject({ redevelopmentZoneAnswer: "yes" });
    expect(once.notices?.join("\n")).toContain("사업시행자에게 양도하는 경우라면 「아니오」로 바꾸세요");
    const back = swapSellingHouse(once.form, "sc");
    expect(back.form.houses.find((h) => h.id === "sc")?.isRedevelopmentZone).toBe(true);

    const no = swapSellingHouse(withSe(f, { redevelopmentZoneAnswer: "no" }), "sc");
    expect(no.form.houses.find((h) => h.id === "sc")?.isRedevelopmentZone).toBe(false);
    const unk = swapSellingHouse(withSe(f, { redevelopmentZoneAnswer: "unknown" }), "sc");
    expect(unk.form.houses.find((h) => h.id === "sc")?.isRedevelopmentZone).toBeUndefined();
    expect(unk.cleared.join("\n")).toContain("「모름」 답");
    // 행 false는 「안 건드림」과 같아 비운다 — ⑧이 다시 묻는다
    const falseRow = swapSellingHouse(menuForm("2021-06-01", "2015-01-01", "500000000", [SC({ isRedevelopmentZone: false })]), "sc");
    expect(falseRow.form.sellingHouseExclusion?.redevelopmentZoneAnswer).toBeUndefined();
  });

  it("[#15b] 아파트 칩을 건드리지 않은 행(isApartment false 팩토리 기본값) → 양도: 12호 아파트 칸 비움 → ⑧ 1건 · 행 true는 옮긴다(도시형 「예」면 그 밖)", () => {
    const row = { ...createHouseEntry("nh"), regionCode: GANGNAM, acquisitionDate: "2024-06-01", officialPrice: "500000000", acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01" };
    const mk = (over: Partial<HouseEntry>) => swapSellingHouse(menuForm("2026-07-01", "2015-01-01", "500000000", [{ ...row, ...over }]), "nh").form;
    expect(mk({}).sellingHouseExclusion).toMatchObject({ smallNewHouseDeclared: true });
    expect(mk({}).sellingHouseExclusion?.isApartment).toBeUndefined();
    expect(menuIssues({ ...mk({}), contractTotalPrice: "500000000" } as OneHouseJudgmentFormData).map((e) => e.field)).toEqual(["sellingHouseExclusion.isApartment"]);
    expect(mk({ isApartment: true }).sellingHouseExclusion?.isApartment).toBe(true);
    // 행의 도시형 생활주택 「예」는 2호·3호 선언 아래에서만 묻는 칸이라 선언 없는 행에서는 남은 값이다 — 표 ⑤·④가 아파트로 읽는 것과 같게 아파트 「예」를 그대로 옮긴다(MS-05 보완)
    expect(mk({ isApartment: true, isUrbanLifeHousingApartment: true }).sellingHouseExclusion?.isApartment).toBe(true);
    // 양도 → 행: 12호 칸이 답했을 때만 아파트 여부를 옮긴다
    const toRow = swapSellingHouse(
      withSe(menuForm("2026-07-01", "2015-01-01", "500000000", [SC()]), { smallNewHouseDeclared: true, acquisitionPrice: "1", exclusiveArea: "2", completionDate: "2024-03-01", isApartment: true }),
      "sc",
    ).form.houses.find((h) => h.id === "sc")!;
    expect([toRow.acquisitionPrice, toRow.exclusiveArea, toRow.completionDate, toRow.isApartment]).toEqual(["1", "2", "2024-03-01", true]);
  });
});

describe("MS05-E2 D6 보완 — 조회가 채운 면적 · 범위 밖 고지 · ④ 가드", () => {
  it("[SW-16b] 공시가격 조회가 채운 전용면적만 있는 행 → 양도: 12호 토글 꺼짐 · ⑧ 0건(선언하지 않은 12호 오류로 막지 않는다)", () => {
    const row = { ...createHouseEntry("nh"), regionCode: GANGNAM, acquisitionDate: "2015-01-01", officialPrice: "500000000", exclusiveArea: "84.97", isApartment: true };
    const once = swapSellingHouse(menuForm("2026-07-01", "2015-01-01", "500000000", [row]), "nh");
    expect(once.form.sellingHouseExclusion?.smallNewHouseDeclared).toBeUndefined();
    expect(menuIssues({ ...once.form, contractTotalPrice: "500000000" } as OneHouseJudgmentFormData)).toEqual([]);
  });

  it("[SW-16c] 새 양도 주택이 9호 범위 밖(기준시가 5억) → 정비구역 「예」 고지를 내지 않는다 · 범위 안(9천만)이면 낸다", () => {
    const out = swapSellingHouse(menuForm("2021-06-01", "2015-01-01", "500000000", [SC({ isRedevelopmentZone: true, officialPrice: "500000000" })]), "sc");
    expect(out.notices?.join("\n") ?? "").not.toContain("사업시행자에게 양도하는 경우라면");
    const inScope = swapSellingHouse(menuForm("2021-06-01", "2015-01-01", "500000000", [SC({ isRedevelopmentZone: true, officialPrice: "90000000" })]), "sc");
    expect(inScope.notices?.join("\n")).toContain("사업시행자에게 양도하는 경우라면");
  });

  it("[#13b-route] 2호 ON · 도시형 생활주택인 아파트 「예」 → 가목 4) 충족 · route 결론 12호 성립(none · 1) / 「아니오」면 불성립", async () => {
    const mk = (urban: boolean) =>
      withSe(menuForm("2026-07-01", "2024-06-01", "500000000", [SC()]), {
        smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01",
        longTermRental: { isLongTermRental: true, isApartment: true, rentalType: "A", isUrbanLifeHousingApartment: urban, isRegisteredRental: true, rentalStartOfficialPrice: "400000000" },
      });
    const yes = await judge(mk(true));
    const no = await judge(mk(false));
    expect([yes.type, yes.count]).toEqual(["none", 1]);
    expect([no.type, no.count]).not.toEqual(["none", 1]);
  });

  it("[#14-payload] 나목(준공 후 미분양 ON) — ④가 준공일·아파트 여부를 싣지 않는다(숨은 값이 가목을 성립시키지 않는다) · route: 강남 12호 불성립. 나목 단독 성립은 비수도권 조정대상지역이라 화면 도달 불가 — 엔진 V10-1·V10-2로만 본다", async () => {
    const f = menuForm("2026-07-01", "2015-01-01", "500000000", [SC()]);
    const se = { smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01", isApartment: false, isUnsoldNewHouse: true };
    const payload = sellingSmallNewHousePayload(f.assets[0], se, f.transferDate) as Record<string, unknown>;
    expect(payload).toMatchObject({ isUnsoldNewHouse: true, exclusiveArea: 50 });
    expect("completionDate" in payload && payload.completionDate !== undefined).toBe(false);
    expect("isApartment" in payload).toBe(false);
    const r = await judge(withSe(f, se));
    expect([r.type, r.count]).toEqual(["multi_house_2", 2]);
  });

  it("[#13d-guard] 12호 라디오 「그 밖」 + 2호 ON(아파트) → 12호 칸 값이 2호의 아파트 값을 덮어쓰지 않는다", () => {
    const f = menuForm("2026-07-01", "2015-01-01", "500000000", [SC()]);
    const se = {
      smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01", isApartment: false,
      longTermRental: { isLongTermRental: true, isApartment: true },
    };
    const payload = sellingSmallNewHousePayload(f.assets[0], se, f.transferDate) as Record<string, unknown>;
    expect("isApartment" in payload).toBe(false); // 2호 값은 앞선 spread가 싣는다 — 이 함수가 false로 덮지 않는다
  });
});

describe("MS05-F 범위 격자 (#16~#21)", () => {
  const calc = (td: string, over: Partial<TransferFormData> = {}, region = GANGNAM, price = "90000000"): TransferFormData => {
    const f = createDefaultTransferFormData();
    f.assets[0] = { ...f.assets[0], assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", regionCode: region, standardPriceAtTransfer: price };
    return { ...f, transferDate: td, filingDate: "2027-12-31", householdHousingCount: "2", houses: [{ ...createHouseEntry("sc"), regionCode: SEOCHO, acquisitionDate: "2016-01-01", officialPrice: "500000000" }], ...over } as TransferFormData;
  };
  const menuView = (f: OneHouseJudgmentFormData) => ({ ...f, householdHousingCount: "2" }) as unknown as TransferFormData;
  const calcFields = (f: TransferFormData) => collectStep1Issues(f).filter((i) => /^sellingHouseExclusion\.redevelopmentZoneAnswer$/.test(i.field ?? ""));

  it("[#16] 비조정 양도 — 질문 숨김 · ⑧ 0건 · 결론 불변(정비구역 답을 넣어도 같다)", async () => {
    const f = menuForm("2026-12-01", "2015-01-01", "90000000", [SC()], {}, HAEUNDAE);
    expect(sellingRedevZoneQuestionInScope(menuView(f), { judgmentMenu: true })).toBe(false);
    expect(menuIssues(f)).toEqual([]);
    const blank = await judge(f);
    const yes = await judge(withSe(f, { redevelopmentZoneAnswer: "yes" }));
    expect([blank.type, blank.withTotal]).toEqual([yes.type, yes.withTotal]);
  });

  it("[#17] 한시배제 창 안(2024-06-01) — 계산기: 섹션 숨김 · ⑧ 0건 / 판정 메뉴: 질문 노출 · ⑧ 1건(T11)", () => {
    const c = calc("2024-06-01");
    expect(sellingRedevZoneQuestionInScope(c, { judgmentMenu: false })).toBe(false);
    expect(calcFields(c)).toEqual([]);
    const m = menuForm("2024-06-01", "2015-01-01", "90000000", [SC()]);
    expect(sellingRedevZoneQuestionInScope(menuView(m), { judgmentMenu: true })).toBe(true);
    expect(menuIssues(m).map((e) => e.field)).toEqual(["sellingHouseExclusion.redevelopmentZoneAnswer"]);
    // 창 밖(2027-01-01 이후 아님 — 2026-12-01)이면 계산기도 묻고 ⑧이 막는다
    const out = calc("2026-12-01");
    expect(sellingRedevZoneQuestionInScope(out, { judgmentMenu: false })).toBe(true);
    expect(calcFields(out)).toHaveLength(1);
  });

  it("[#18] 계산기 · 첫 자산 토지 + 함께 양도 강남 주택(양도 당시 9천만) — 술어가 세대 기준 자산을 골라 ⑧ 1건 · ④ 양도 행이 그 주택", () => {
    const base = calc("2021-06-01");
    const land = { ...makeDefaultAsset(1), assetKind: "land" as const, acquisitionDate: "2012-01-01" };
    const f: TransferFormData = { ...base, assets: [land, base.assets[0]], assetSplitMode: "companion" } as TransferFormData;
    expect(sellingRedevZoneQuestionInScope(f, { judgmentMenu: false })).toBe(true);
    expect(calcFields(f)).toHaveLength(1);
    const body = buildTransferTaxRequestBody(f) as { houses?: Record<string, unknown>[] };
    expect(body.houses?.find((h) => h.id === "selling")).toMatchObject({ regionCode: GANGNAM, officialPrice: 90_000_000 });
    const answered = { ...f, sellingHouseExclusion: { redevelopmentZoneAnswer: "yes" as const } };
    expect(calcFields(answered)).toEqual([]);
    expect((buildTransferTaxRequestBody(answered) as { houses?: Record<string, unknown>[] }).houses?.find((h) => h.id === "selling")).toMatchObject({ isRedevelopmentZone: true });
  });

  it("[#20] 계산기 입주권 양도 · 토글 ON(남은 값) — ⑧ 0건 · ④ 미전송 · 토글 ON이라 섹션은 보인다", () => {
    const base = calc("2021-06-01");
    const f = {
      ...base,
      assets: [{ ...base.assets[0], assetKind: "right_to_move_in" as const }],
      sellingHouseExclusion: { smallNewHouseDeclared: true },
    } as TransferFormData;
    expect(sellingSmallNewHouseSectionVisible(f, { judgmentMenu: false })).toBe(true);
    expect(collectSellingSmallHouseFactsIssues(f, { judgmentMenu: false })).toEqual([]);
    expect(sellingSmallNewHousePayload(f.assets[0], { smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50" }, f.transferDate)).toEqual({});
  });

  it("[#21] 격자 — 조정대상지역 판정(⑤·⑧ 술어) = 본문(엔진 Step 2) 판정: 코드 조정 / 코드 비조정 / 코드 없음 + 토글 ON·OFF × 메뉴·계산기", () => {
    const engineRegulated = (houses: Record<string, unknown>[] | undefined, isRegulatedArea: unknown, td: string) => {
      const selling = houses?.find((h) => h.id === "selling") as { regionCode?: string; inDesignatedDistrict?: boolean } | undefined;
      return selling?.regionCode ? isRegulatedByBjdCode(selling.regionCode, td, selling.inDesignatedDistrict).isRegulated : isRegulatedArea === true;
    };
    const TDG = "2026-12-01";
    const cases: Array<[string, string | undefined, boolean | undefined]> = [
      ["코드 조정", GANGNAM, undefined],
      ["코드 비조정", HAEUNDAE, undefined],
      ["코드 없음 · 토글 ON", undefined, true],
      ["코드 없음 · 토글 OFF", undefined, false],
    ];
    for (const [label, code, toggle] of cases) {
      const m = menuForm(TDG, "2015-01-01", "90000000", [SC()], toggle === undefined ? {} : { isRegulatedArea: toggle }, code as string);
      if (!code) m.assets[0] = { ...m.assets[0], regionCode: "" };
      const mb = buildMultiHouseSurchargeApiBody(m).property as { houses?: Record<string, unknown>[]; isRegulatedArea?: unknown };
      expect(sellingFactsQuestionScope(menuView(m), { judgmentMenu: true }), `메뉴 ${label}`).toBe(engineRegulated(mb.houses, mb.isRegulatedArea, TDG));

      const c = calc(TDG, toggle === undefined ? {} : { isRegulatedArea: toggle }, code ?? "");
      const cb = buildTransferTaxRequestBody(c) as { houses?: Record<string, unknown>[]; isRegulatedArea?: unknown };
      expect(sellingFactsQuestionScope(c, { judgmentMenu: false }), `계산기 ${label}`).toBe(engineRegulated(cb.houses, cb.isRegulatedArea, TDG));
    }
  });
});
