/**
 * 「모름은 납세자에게 불리하게」(사용자 결정 2026-10-04) — §155⑳ 세대 구성의 **해석 미확보** 축.
 * 계획서: docs/00-pm/one-house-exemption-fix.plan.md §9.8 「해석 미확보 축」.
 *
 * #1945가 보류한 세 축(`special_act`·`co_inherited`·`other_special_rule`)은 사실이 아니라 「겹쳐 적용하는가」라는
 * 해석을 모르는 경우였다. taxlaw.nts 재검색(2026-10-04) + 사용자 결정(Q1~Q3 (가), 2026-10-04):
 * - 성립(`met` — 비과세 적용 + 13호·15호 중과 배제 ① 요소, Q1 법문 추론): §155④ 동거봉양(부동산거래관리과-44) ·
 *   §155⑤ 혼인(상속증여세과-21 · 사전-2025-법규재산-1062) · §155⑦3호 귀농(서면-2015-부동산-0193) ·
 *   §155③ 공동상속 소수지분 2중첩(Q3 — 3중첩 불허 0584·0029·2439·4283 · 7265) ·
 *   조특법 §99의2와 같은 문형 조문(Q2 — 2422 등 + 같은 문형) · §99의4(3686 등) ·
 *   §99의4와 같은 문형 §98의9(사용자 결정 2026-10-04 — §99의4 해석 기준, §98의9 직접 해석 없음).
 * - 불성립 + 결론을 가를 때만 「확인 필요」: §155⑦1호·2호 · 조특법 §98(시행령 위임 — 문형 다름).
 *
 * 시료: 강남 · 2015 취득 · 2026-09-18 양도 20억 · 거주 48개월 · 가목 장기일반민간임대 1채(명부 「장기임대」 행) ·
 * 그 밖의 주택 1채(명부 행). mock 아닌 fallback 세율. 「수정 전」 = origin/master(b91a2d0c) 엔진.
 *
 * | 축 | 수정 전 | 수정 후 |
 * |---|---|---|
 * | §155③ 공동상속 소수지분 | 167,360,600 (적용 · 배제 미개방) | 102,086,600 (적용 · 13호 배제 · 단건 = 다건) |
 * | §155⑦1호 상속 농어촌주택 | 167,360,600 (적용) | 1,141,178,500 + 확인 필요 |
 * | 조특법 §98 (명부 행) | 199,997,600 (적용) | 1,327,903,500 + 확인 필요 |
 * | 조특법 §98 (명부 없음 · 폼 전역) | 199,997,600 (적용) | 1,327,903,500 + 확인 필요 |
 * | 조특법 §98의8 (명부 행 · 같은 문형) | 199,997,600 | 102,086,600 (단건 = 다건 — Q4에서 다건 1,327,903,500 해소) |
 * | §155⑤ 혼인 · §155④ 동거봉양 | 199,997,600 (적용 · 배제 미개방) | 102,086,600 (적용 · 13호 배제) |
 * | §155⑦3호 귀농 | 167,360,600 | 102,086,600 |
 * | 조특법 §99의2 (명부 행) | 199,997,600 | 102,086,600 (단건 = 다건 — Q4) |
 *
 * §98의9(§99의4 문형) — 「수정 전」 = origin/master(84a52134) 엔진:
 *
 * | 축 | 수정 전 | 수정 후 |
 * |---|---|---|
 * | §98의9 명부 행(공시 3억) + 거주주택 특례 | 1,141,178,500 + 확인 필요 | 102,086,600 (적용 + 13호 배제 · 단건 = 다건) |
 * | §98의9 명부 행(공시 4억 — 중과 주택 수 산입) + 거주주택 특례 | 1,327,903,500 + 확인 필요 | 102,086,600 (같음) |
 * | §98의9 취득기간 밖(요건 미충족) + 거주주택 특례 | 1,141,178,500 · 고지 없음 | 같음 |
 * | §98의9 명부 행(공시 4억) 단독 — 15호 단독 축(E-14a) | 422,521,000 (15호 미개방) | 같음(#1956) → 204,355,800 (사용자 결정 2026-10-04 — 그 축에도 §98의9·§99의4 연결 · `transfer.route.special-act-15ho-hce-verified`) |
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { callMultiTransferTaxAPI } from "@/lib/calc/multi-transfer-tax-api";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import type { MultiTransferFormData } from "@/lib/stores/multi-transfer-tax-store";
import type { HouseEntry, RowCountExclusionReduction } from "@/lib/stores/calc-wizard-asset-nbl";
import { RETURN_TO_FARM_ROW_OK } from "../_helpers/rural-return-to-farm-facts";

type Form = ReturnType<typeof createDefaultTransferFormData>;
type Obj = Record<string, unknown>;

const TRANSFER_DATE = "2026-09-18";
const GANGNAM = "1168010100";
const CONFIRM_LABEL = "장기임대주택 거주주택 비과세 특례 — 확인 필요";
const NOT_APPLICABLE_LABEL = "장기임대주택 거주주택 비과세 특례 — 적용 불가";

const ROW: HouseEntry = {
  id: "h2",
  region: "capital",
  regionCode: GANGNAM,
  acquisitionDate: "2012-01-01",
  officialPrice: "300000000",
  isInherited: false,
  isLongTermRental: false,
  isApartment: true,
  isOfficetel: false,
  isUnsoldHousing: false,
};

function form(houses: HouseEntry[], over: Partial<Form> = {}, price = "2,000,000,000"): Form {
  const f = createDefaultTransferFormData();
  f.isOneHousehold = true;
  f.assets[0] = {
    ...f.assets[0],
    assetKind: "housing",
    acquisitionDate: "2015-01-01",
    fixedAcquisitionPrice: "300,000,000",
    regionCode: GANGNAM,
  };
  return Object.assign(f, {
    transferDate: TRANSFER_DATE,
    contractTotalPrice: price,
    residencePeriodMonths: "0",
    householdHousingCount: String(houses.length + 1),
    isRegulatedArea: true,
    wasRegulatedAtAcquisition: false,
    houses,
    ...over,
  });
}

/** §155⑳ 거주주택 특례 선언 — 가목 장기일반민간임대(2019.3.1. 등록) · 거주 48개월 (E-14gh 시료) */
function withRental(f: Form, residenceMonths = "48"): Form {
  const a = f.assets[0];
  a.residenceInputMode = "direct";
  a.residencePeriodMonthsAsset = residenceMonths;
  a.rentalHousingException = {
    ...a.rentalHousingException,
    applyException: true,
    scenario: "A",
    rentalUnits: [
      {
        ...makeDefaultRentalUnit(),
        businessRegistrationDate: "2019-03-01",
        rentalRegistrationDate: "2019-03-01",
        standardPriceAtRentalStart: "250,000,000",
        rentalInputMode: "direct",
        rentalMonths: "90",
        requirementsConfirmed: true,
      },
    ],
  };
  return f;
}

async function bodyOf(send: () => Promise<unknown>): Promise<Obj> {
  let body: unknown;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return { ok: true, json: async () => ({ data: { mode: "single", result: {} } }) } as Response;
    }),
  );
  await send().catch(() => undefined);
  vi.unstubAllGlobals();
  return body as Obj;
}
const post = (handler: (req: NextRequest) => Promise<Response>, url: string, body: unknown) =>
  handler(
    new NextRequest(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

interface Single {
  status: number;
  totalTax?: number;
  rentalApplied?: boolean;
  stepLabels: string[];
  confirm?: string;
  exclusions: string[];
  fieldErrors?: Record<string, string[]>;
}
async function singleBody(body: Obj): Promise<Single> {
  const res = await post(SINGLE, "http://l/api/calc/transfer", body);
  const json = (await res.json()) as {
    data?: { result: Obj };
    error?: { fieldErrors?: Record<string, string[]> };
  };
  if (res.status !== 200) {
    return { status: res.status, stepLabels: [], exclusions: [], fieldErrors: json.error?.fieldErrors };
  }
  const r = json.data!.result;
  const steps = (r.steps ?? []) as { label: string; formula: string }[];
  const mh = r.multiHouseSurchargeEvaluation as { exclusionReasons?: { type: string }[] } | undefined;
  return {
    status: 200,
    totalTax: r.totalTax as number,
    rentalApplied: (r.rentalHousingExceptionDetail as { applied?: boolean } | undefined)?.applied === true,
    stepLabels: steps.map((s) => s.label),
    confirm: steps.find((s) => s.label === CONFIRM_LABEL)?.formula,
    exclusions: (mh?.exclusionReasons ?? []).map((e) => e.type),
  };
}
const single = async (f: Form) => singleBody(await bodyOf(() => callTransferTaxAPI(f)));
async function multi(f: Form): Promise<number> {
  const mf = {
    taxYear: Number(f.transferDate.slice(0, 4)),
    annualBasicDeductionUsed: "0",
    basicDeductionAllocation: "EARLIEST_TRANSFER",
  } as MultiTransferFormData;
  const body = await bodyOf(() =>
    callMultiTransferTaxAPI(mf, [{ propertyId: "p1", propertyLabel: "p1", form: f, completionPercent: 100 }]),
  );
  const res = await post(MULTI, "http://l/api/calc/transfer/multi", body);
  const json = (await res.json()) as { data: { totalTax: number } };
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data.totalTax;
}

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async () => loadFallbackTransferRates(new Date(TRANSFER_DATE)) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});
afterEach(() => vi.unstubAllGlobals());

const FULLY_TAXED = 1_327_903_500;
/** 특례 불성립 후 일반 과세 — 공동상속 소수지분·농어촌주택 시료의 값(그 밖의 일반주택 시료 FULLY_TAXED와 다르다) */
const TAXED_TWO = 1_141_178_500;
/** 거주주택 특례 + 13호 중과 배제 — E-14gh RH_EXCLUDED와 같은 값 */
const RH_EXCLUDED = 102_086_600;
const RENTAL_ROW: HouseEntry = { ...ROW, id: "h4", acquisitionDate: "2016-01-01", isLongTermRental: true, rentalType: "A", rentalStartOfficialPrice: "300000000", isApartment: false };
const CO_INHERITED: HouseEntry = {
  ...ROW,
  id: "h3",
  isInherited: true,
  decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true, // 별도세대 상속 — 미답은 모름(불성립)이라 명시한다(#42-2)
  acquisitionDate: "2019-06-01",
  inheritedDate: "2019-06-01",
  isCoInherited: true,
  isLargestCoInheritedShareholder: false,
};
const SOLE_INHERITED: HouseEntry = { ...CO_INHERITED, isCoInherited: false, isLargestCoInheritedShareholder: undefined };
const RURAL = (ruralHouseKind: "inherited" | "return_to_farm"): HouseEntry => ({
  ...ROW,
  id: "h3",
  regionCode: "4377037000", // 충북 음성군 (수도권 밖 면 지역 시료)
  acquisitionDate: "2024-01-01",
  oneHouseRuralHouse: true,
  ruralHouseKind,
  ...RETURN_TO_FARM_ROW_OK,
  ruralOutsideCapitalEupMyeon: true,
  ruralDecedentResidenceYears: "6",
  ruralLandAreaSqm: "300",
  ruralWholeHouseholdMoved: true,
  ruralHighPriceAtAcquisition: false,
});
type Special = NonNullable<Form["specialHouseExclusions"]>[number];
const special = (article: Special["article"], contract: string): Special => ({
  article,
  houseAcquisitionDate: contract,
  houseContractDate: contract,
  isNationalHousing: false,
  requirementsConfirmed: true,
});
const SPECIAL_ROW = (article: Special["article"], contract: string): HouseEntry => ({
  ...ROW,
  id: "h3",
  acquisitionDate: contract,
  countExclusion: { kind: "special", special: special(article, contract) },
});
const OTHER: HouseEntry = { ...ROW, id: "h3" };

// ─────────────────────────────────────────────────────────────────────────────
describe("§155③ 공동상속주택 소수지분과의 2중첩 — 성립(Q3), 3중첩은 불성립", () => {
  it("UX-B1 명부: 거주 + 임대 + 공동상속 소수지분 → 적용 + 13호 배제 (수정 전 167,360,600 · 단건 = 다건)", async () => {
    const f = withRental(form([CO_INHERITED, RENTAL_ROW]));
    const s = await single(f);
    expect(s).toMatchObject({ status: 200, totalTax: RH_EXCLUDED, rentalApplied: true });
    expect(s.exclusions).toContain("long_term_rental_residence");
    expect(s.confirm).toBeUndefined();
    expect(await multi(f)).toBe(RH_EXCLUDED);
  });

  it("UX-B2 (음성 짝) 거주 0개월이면 나머지 요건 불충족 → 적용 불가 · 고지 없음", async () => {
    const s = await single(withRental(form([CO_INHERITED, RENTAL_ROW]), "0"));
    expect(s).toMatchObject({ totalTax: TAXED_TWO, rentalApplied: false });
    expect(s.confirm).toBeUndefined();
  });

  it("UX-B3 (양성 짝) 같은 행이 §155② 단독상속주택이면(0162) → 적용 · 고지 없음", async () => {
    const s = await single(withRental(form([SOLE_INHERITED, RENTAL_ROW])));
    expect(s).toMatchObject({ totalTax: RH_EXCLUDED, rentalApplied: true });
    expect(s.confirm).toBeUndefined();
  });

  it("UX-B4 3중첩(공동상속 소수지분 + 다른 일반주택) → 불성립 · 고지 없음(0584·0029)", async () => {
    const s = await single(withRental(form([CO_INHERITED, { ...ROW, id: "h6", acquisitionDate: "2012-01-01" }, RENTAL_ROW])));
    expect(s).toMatchObject({ totalTax: FULLY_TAXED, rentalApplied: false });
    expect(s.stepLabels).toContain(NOT_APPLICABLE_LABEL);
    expect(s.confirm).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("§155④⑤⑦ 겹침 — ④⑤·⑦3호는 해석 확보(met), ⑦1·2호는 같은 ⑦ 본문(met — Q-4 (c))", () => {
  // 각자 1주택 합가(배우자/합친 가족 쪽) — 2026-10-05 「가」 이후 합가 전 구성을 실제로 판정하므로
  // 「그 밖의 주택」 행에 `mergeOrigin`을 명시해야 성립한다(명부 없이도 성립하던 종전 레거시 동작이 아니다).
  const OTHER_COUNTERPART: HouseEntry = { ...OTHER, mergeOrigin: "counterpart_side" };
  const merged = (over: Partial<Form>) => withRental(form([OTHER_COUNTERPART, RENTAL_ROW], over));

  it("UX-C1 §155⑤ 혼인 합가 → 적용 + 13호 중과 배제 (수정 전 199,997,600 — 배제 미개방 · 단건 = 다건)", async () => {
    const f = merged({ marriageDate: "2020-01-01", isFirstTransferredInMerge: true });
    const s = await single(f);
    expect(s).toMatchObject({ totalTax: RH_EXCLUDED, rentalApplied: true });
    expect(s.exclusions).toContain("long_term_rental_residence");
    expect(s.confirm).toBeUndefined();
    expect(await multi(f)).toBe(RH_EXCLUDED);
  });

  it("UX-C1b (뮤테이션 대체 짝) 그 밖의 주택이 양도자 쪽 소유면 각자 1주택이 아니므로 → 불성립(1,327,903,500)", async () => {
    const f = withRental(
      form([{ ...OTHER, mergeOrigin: "seller_side" }, RENTAL_ROW], {
        marriageDate: "2020-01-01",
        isFirstTransferredInMerge: true,
      }),
    );
    const s = await single(f);
    expect(s).toMatchObject({ totalTax: FULLY_TAXED, rentalApplied: false });
    expect(s.confirm).toBeUndefined();
  });

  it("UX-C1c 그 밖의 주택 소유 쪽을 입력하지 않으면 → 불성립 + 확인 필요(모름 → 불리, API 직접 호출 등)", async () => {
    const f = withRental(form([OTHER, RENTAL_ROW], { marriageDate: "2020-01-01", isFirstTransferredInMerge: true }));
    const s = await single(f);
    expect(s).toMatchObject({ totalTax: FULLY_TAXED, rentalApplied: false });
    expect(s.confirm).toContain("합가 전 보유자");
  });

  it("UX-C1d 그 밖의 주택이 합가 후 취득이면 소유 쪽 없이도 → 불성립(날짜만으로 결론, 확인 필요 없음)", async () => {
    const f = withRental(
      form([{ ...OTHER, acquisitionDate: "2021-06-01" }, RENTAL_ROW], {
        marriageDate: "2020-01-01",
        isFirstTransferredInMerge: true,
      }),
    );
    const s = await single(f);
    expect(s).toMatchObject({ totalTax: FULLY_TAXED, rentalApplied: false });
    expect(s.confirm).toBeUndefined();
  });

  it("UX-C2 §155④ 동거봉양 합가 → 적용 + 13호 중과 배제 (수정 전 199,997,600)", async () => {
    const s = await single(merged({ parentalCareMergeDate: "2020-01-01", parentalCareParentAge: "over_60", isFirstTransferredInMerge: true }));
    expect(s).toMatchObject({ totalTax: RH_EXCLUDED, rentalApplied: true });
    expect(s.exclusions).toContain("long_term_rental_residence");
    expect(s.confirm).toBeUndefined();
  });

  it("UX-C3 (음성 짝) 합가 사실이 없으면 그 밖의 주택 → 불성립 · 고지 없음(사실이 확정)", async () => {
    const s = await single(merged({}));
    expect(s).toMatchObject({ totalTax: FULLY_TAXED, rentalApplied: false });
    expect(s.confirm).toBeUndefined();
  });

  // ⑦은 1·2·3호가 한 본문(「…각각 1개씩 소유…」)이라 3호(서면-2015-부동산-0193)와 같이 본다 — 사용자 결정 Q-4 (c) 2026-10-24.
  it("UX-C4 §155⑦1호 상속 농어촌주택 → 적용 + 13호 중과 배제 = 3호 짝 (Q-4 (c) · 종전 불성립 + 확인 필요 1,141,178,500 · 단건 = 다건)", async () => {
    const f = withRental(form([RURAL("inherited"), RENTAL_ROW]));
    const s = await single(f);
    expect(s).toMatchObject({ totalTax: RH_EXCLUDED, rentalApplied: true });
    expect(s.confirm).toBeUndefined();
    expect(await multi(f)).toBe(RH_EXCLUDED);
  });

  it("UX-C5 (결론 무관) ⑦1호 + 거주 0개월 → 확인 필요 없음", async () => {
    const s = await single(withRental(form([RURAL("inherited"), RENTAL_ROW]), "0"));
    expect(s).toMatchObject({ totalTax: TAXED_TWO, rentalApplied: false });
    expect(s.confirm).toBeUndefined();
  });

  it("UX-C6 (양성 짝) §155⑦3호 귀농주택 → 적용 + 13호 중과 배제 (수정 전 167,360,600)", async () => {
    const s = await single(withRental(form([RURAL("return_to_farm"), RENTAL_ROW])));
    expect(s).toMatchObject({ totalTax: RH_EXCLUDED, rentalApplied: true });
    expect(s.confirm).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe("조특법 소유주택 제외와의 겹침 — §99의2와 같은 문형(Q2)·§99의4·§98(Q-4 (c))은 성립", () => {

  it("UX-A1 명부 행 §98의8(같은 문형) → 적용 + 13호 배제 (수정 전 199,997,600 · 단건 = 다건 — Q4)", async () => {
    const f = withRental(form([SPECIAL_ROW("unsold_98_8", "2015-06-01"), RENTAL_ROW]));
    const s = await single(f);
    expect(s).toMatchObject({ totalTax: RH_EXCLUDED, rentalApplied: true });
    expect(s.exclusions).toContain("long_term_rental_residence");
    expect(s.confirm).toBeUndefined();
    expect(await multi(f)).toBe(RH_EXCLUDED);
  });

  it("UX-A2 (음성 짝) §98의8 + 거주 0개월 → 적용 불가 · 고지 없음", async () => {
    const s = await single(withRental(form([SPECIAL_ROW("unsold_98_8", "2015-06-01"), RENTAL_ROW]), "0"));
    expect(s).toMatchObject({ totalTax: FULLY_TAXED, rentalApplied: false });
    expect(s.confirm).toBeUndefined();
  });

  it("UX-A3 (양성 짝) 명부 행 §99의2 → 적용 + 13호 배제 (수정 전 199,997,600 · 단건 = 다건 — Q4)", async () => {
    const f = withRental(form([SPECIAL_ROW("unsold_99_2", "2013-06-01"), RENTAL_ROW]));
    const s = await single(f);
    expect(s).toMatchObject({ totalTax: RH_EXCLUDED, rentalApplied: true });
    expect(s.exclusions).toContain("long_term_rental_residence");
    expect(s.confirm).toBeUndefined();
    expect(await multi(f)).toBe(RH_EXCLUDED);
  });

  // V-9(사용자 결정 2026-11-04 「1 — 목록 입력 요구」·「API도 차단」): 명부 없이 폼 전역 선언만 있으면 엔진이 ⑳ 구성은 세우면서
  // 중과는 주택 수 숫자로만 매겨 중과 + 장특이 함께 붙었다(종전 199,997,600 — 명부 입력 시 102,086,600). 계산기 ⑧은 옛 선언을 막고,
  // route도 400으로 거절한다(`lib/api/rental-residence-roster-guard.ts`).
  it("UX-A4 명부 없음 · 폼 전역 §98의8 · 세대 3채 → route 400 (V-9 · 종전 199,997,600)", async () => {
    const f = withRental(
      form([], { householdHousingCount: "3", specialHouseExclusions: [special("unsold_98_8", "2015-06-01")] }),
    );
    const s = await single(f);
    expect(s.status).toBe(400);
    expect(s.fieldErrors?.specialHouseExclusions?.[0]).toMatch(/다른 보유 주택 목록이 비어 있어/);
  });

  it("UX-A5 명부 없음 · 폼 전역 §99의2 → route 400 (V-9 · 종전 199,997,600)", async () => {
    const f = withRental(
      form([], { householdHousingCount: "3", specialHouseExclusions: [special("unsold_99_2", "2013-06-01")] }),
    );
    const s = await single(f);
    expect(s.status).toBe(400);
    expect(s.fieldErrors?.specialHouseExclusions?.[0]).toMatch(/다른 보유 주택 목록이 비어 있어/);
  });

  it("UX-A5b [짝] 같은 선언을 명부 행에 연결하면(UX-A3) 거절하지 않는다 — 가드는 「명부 없음」에만", async () => {
    const s = await single(withRental(form([SPECIAL_ROW("unsold_99_2", "2013-06-01"), RENTAL_ROW])));
    expect(s.status).toBe(200);
  });

  it("UX-A5c [짝] ⑳을 선언하지 않으면 거절하지 않는다 — 가드는 ⑳ 계산에만", async () => {
    const f = form([], { householdHousingCount: "3", specialHouseExclusions: [special("unsold_99_2", "2013-06-01")] });
    expect((await single(f)).status).toBe(200);
  });

  it("UX-A5d 다건 route도 같은 입력을 400으로 거절한다", async () => {
    const f = withRental(
      form([], { householdHousingCount: "3", specialHouseExclusions: [special("unsold_99_2", "2013-06-01")] }),
    );
    const mf = { taxYear: 2026, annualBasicDeductionUsed: "0", basicDeductionAllocation: "EARLIEST_TRANSFER" } as MultiTransferFormData;
    const body = await bodyOf(() => callMultiTransferTaxAPI(mf, [{ propertyId: "p1", propertyLabel: "p1", form: f, completionPercent: 100 }]));
    const res = await post(MULTI, "http://l/api/calc/transfer/multi", body);
    expect(res.status).toBe(400);
    const json = (await res.json()) as { error: { fieldErrors: Record<string, string[]> } };
    expect(json.error.fieldErrors["properties.0.specialHouseExclusions"]?.[0]).toMatch(/다른 보유 주택 목록이 비어 있어/);
  });

  // 조특령 §98② 「…해당 미분양주택 외의 다른 주택만을 기준으로 하여 …제89조제1항제3호를 적용한다」 — §99의2와 효과가 같다(사용자 결정 Q-4 (c) 2026-10-24).
  it("UX-A6 명부 행 §98 → 적용 + 13호 배제 = §99의2 짝 (Q-4 (c) · 종전 불성립 + 확인 필요 1,327,903,500 · 단건 = 다건)", async () => {
    const f = withRental(form([SPECIAL_ROW("unsold_98", "1996-06-01"), RENTAL_ROW]));
    const s = await single(f);
    expect(s).toMatchObject({ totalTax: RH_EXCLUDED, rentalApplied: true });
    expect(s.exclusions).toContain("long_term_rental_residence");
    expect(s.confirm).toBeUndefined();
    expect(await multi(f)).toBe(RH_EXCLUDED);
  });

  it("UX-A7 (결론 무관) §98 + 거주 0개월 → 확인 필요 없음", async () => {
    const s = await single(withRental(form([SPECIAL_ROW("unsold_98", "1996-06-01"), RENTAL_ROW]), "0"));
    expect(s).toMatchObject({ totalTax: FULLY_TAXED, rentalApplied: false });
    expect(s.confirm).toBeUndefined();
  });

  it("UX-A8 명부 없음 · 폼 전역 §98 · 세대 3채 → route 400 = §99의2 짝 (V-9 · 종전 199,997,600)", async () => {
    const f = withRental(form([], { householdHousingCount: "3", specialHouseExclusions: [special("unsold_98", "1996-06-01")] }));
    const s = await single(f);
    expect(s.status).toBe(400);
    expect(s.fieldErrors?.specialHouseExclusions?.[0]).toMatch(/다른 보유 주택 목록이 비어 있어/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
/**
 * 조특법 §98의9 준공후미분양주택 — §99의4①과 같은 문형(「… 해당 1세대의 소유주택이 아닌 것으로 보아 …
 * 제89조제1항제3호를 적용한다」, MST 284389) ⇒ §99의4 해석(서면-2016-법령해석재산-3686 등) 기준으로 §155⑳과의
 * 겹침을 성립으로 본다(사용자 결정 2026-10-04 — §98의9 직접 해석 없음).
 *
 * 명부 행 ⑥ reduction 종류(`unsold_98_9`) — ④ `primaryReductionsWithRows`가 감면 선언으로 싣고 엔진
 * `resolveHouseCountExclusion`(STEP 0.9 `hceApplied`)이 판정한다. 행은 수도권 밖(충북 음성) · 2025-03-01 취득 ·
 * 취득가 5억 · 85㎡ 이하. 「취득 당시 1주택 보유 1세대」 등 확인 토글은 사용자 확인 사실이라 엔진이 재판정하지
 * 않는다 — 이 anchor는 §155⑳ 겹침 축만 관측한다.
 */
describe("조특법 §98의9(§99의4 문형) — §155⑳ 겹침 성립 · 15호 단독 축도 성립", () => {
  const UNSOLD = {
    type: "unsold_98_9",
    unsoldHouseAcquisitionDate: "",
    unsoldHouseAcquisitionPrice: "",
    unsoldHouseExclusiveArea: "",
    isNonCapitalRegion: true,
    wasOneHouseholdAtAcquisition: true,
    meetsSellerAndContractRequirement: true,
  } as unknown as RowCountExclusionReduction;
  const UNSOLD_ROW = (acquisitionDate: string, officialPrice = "300000000"): HouseEntry => ({
    ...ROW,
    id: "h3",
    region: "non_capital",
    regionCode: "4377037000", // 충북 음성군 (수도권 밖)
    acquisitionDate,
    officialPrice,
    acquisitionPrice: "500000000",
    exclusiveArea: "84",
    countExclusion: { kind: "reduction", reduction: UNSOLD },
  });

  it("UX-D1 명부 행 §98의9(공시 3억) → 적용 + 13호 배제 (수정 전 1,141,178,500 + 확인 필요 · 단건 = 다건)", async () => {
    const f = withRental(form([UNSOLD_ROW("2025-03-01"), RENTAL_ROW]));
    const s = await single(f);
    expect(s).toMatchObject({ status: 200, totalTax: RH_EXCLUDED, rentalApplied: true });
    expect(s.exclusions).toContain("long_term_rental_residence");
    expect(s.confirm).toBeUndefined();
    expect(await multi(f)).toBe(RH_EXCLUDED);
  });

  it("UX-D2 명부 행 §98의9(공시 4억 — 중과 주택 수 산입) → 적용 + 13호 배제 (수정 전 1,327,903,500 + 확인 필요 · 단건 = 다건)", async () => {
    const f = withRental(form([UNSOLD_ROW("2025-03-01", "400000000"), RENTAL_ROW]));
    const s = await single(f);
    expect(s).toMatchObject({ status: 200, totalTax: RH_EXCLUDED, rentalApplied: true });
    expect(s.exclusions).toContain("long_term_rental_residence");
    expect(s.confirm).toBeUndefined();
    expect(await multi(f)).toBe(RH_EXCLUDED);
  });

  it("UX-D3 (음성 짝) 취득기간(2024.1.10.~) 밖 → §98의9 불성립 → 그 밖의 주택 1채로 불성립 · 고지 없음 (종전과 같음)", async () => {
    const f = withRental(form([UNSOLD_ROW("2023-06-01"), RENTAL_ROW]));
    const s = await single(f);
    expect(s).toMatchObject({ totalTax: TAXED_TWO, rentalApplied: false });
    expect(s.stepLabels).toContain(NOT_APPLICABLE_LABEL);
    expect(s.confirm).toBeUndefined();
    expect(await multi(f)).toBe(TAXED_TWO);
  });

  it("UX-D4 (음성 짝) §98의9 + 거주 0개월 → 적용 불가 · 고지 없음", async () => {
    const s = await single(withRental(form([UNSOLD_ROW("2025-03-01"), RENTAL_ROW]), "0"));
    expect(s).toMatchObject({ totalTax: TAXED_TWO, rentalApplied: false });
    expect(s.confirm).toBeUndefined();
  });

  // 종전(#1956)에는 「축 분리 — 15호 단독 축은 열지 않는다 422,521,000」을 고정했다. 사용자 결정(2026-10-04
  // 「§98의9를 13호·15호 단독 축에서도 확인된 것으로」)으로 정책이 바뀌어 기대값을 뒤집었다 — 상세 anchor는
  // `transfer.route.special-act-15ho-hce-verified.anchor.test.ts`(음성 짝 포함).
  it("UX-D5 §98의9(공시 4억) 단독 — 15호 단독 축(E-14a 목록)도 연다 204,355,800 (종전 422,521,000 · 단건 = 다건)", async () => {
    const f = form([UNSOLD_ROW("2025-03-01", "400000000")]);
    const s = await single(f);
    expect(s).toMatchObject({ status: 200, totalTax: 204_355_800 });
    expect(s.exclusions).toContain("special_act_house_exclusion");
    expect(await multi(f)).toBe(204_355_800);
  });
});

// MHS2612-MS-18 (P05-O1 (a)) — 판정 보류 갈래(명부 없음 · 세대 주택 수 < 1 + 카드 호수 · 입력 모순)는 ⑳ A의 장특 배제를 넓히지 않는다.
describe("판정 보류 갈래 — ⑳ A 장특은 종전 값(적용) 유지 (D-2 범위 · MHS2612-MS-18)", () => {
  it("UX-U1 명부 없음 · 세대 2채 · 카드 2호 → 원시 플래그 2주택 중과 + 장특 적용 유지", async () => {
    const f = withRental(form([], { householdHousingCount: "2" }));
    f.assets[0].rentalHousingException.rentalUnits.push({ ...f.assets[0].rentalHousingException.rentalUnits[0], unitId: "u2" });
    const res = await post(SINGLE, "http://l/api/calc/transfer", await bodyOf(() => callTransferTaxAPI(f)));
    expect(res.status).toBe(200);
    const r = ((await res.json()) as { data: { result: Obj } }).data.result;
    expect(r.surchargeType).toBe("multi_house_2");
    expect(r.longTermHoldingDeduction as number).toBeGreaterThan(0);
    expect(((r.steps ?? []) as { label: string }[]).some((st) => st.label === "장기보유특별공제 배제 — 다주택 중과")).toBe(false);
  });
});
