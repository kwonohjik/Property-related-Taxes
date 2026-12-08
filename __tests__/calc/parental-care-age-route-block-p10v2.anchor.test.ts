/**
 * anchor MHS2612-P10-V2 — 동거봉양 합가 직계존속 연령 미응답(사용자 결정 2026-12-08: ⑫ 차단 + 계산기 ④ 전송 조건).
 *
 * 종전: ⑧(화면)은 연령 미선택을 막았지만 ⑫ `parentalCareMerge.parentAge`는 optional이라 직접 호출·stale 폼의 연령 없는 합가일이
 * 엔진에 닿아 「모름 = 불성립 + 확인 필요」로 읽혔다(판정 메뉴 표 ⑤ SX-29k 상태). 계산기 단건·다건 ④는 ③ 섹션(⑧ 게이트)이 숨은 뒤
 * 남은 합가일도 게이트 없이 실었다.
 *
 * 이제:
 *   ⑫ — `parentalCareMerge`가 있으면 `parentAge` 필수(단건·다건·1주택 판정·중과 판정 route가 같은 `propertyBaseShape`).
 *   ④ — 계산기 단건·다건은 ③ 섹션이 숨었고 연령도 없으면 `parentalCareMerge`를 싣지 않는다(`calcParentalCareMergeSendable`).
 *        연령이 있으면 섹션이 숨어도 싣는다 — 판정 메뉴가 계산기 ③보다 넓은 구간(주택 1 + 권리)에서 받아 넘긴 사실이다
 *        (실측: 그 인계를 빼면 비과세 → 과세 150,766,000원 · 아래 V2-4).
 *   ⇒ 「⑧ 통과 ⇒ ⑫ 통과」(V2-3 격자).
 * 엔진의 「모름」 분기(`parentalCareAgeVerdict(undefined)`)는 직접 호출 안전망으로 남는다 — `parental-care-parent-age.anchor.test.ts` G-1·G-9.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { POST as POST_SINGLE } from "@/app/api/calc/transfer/route";
import { POST as POST_MULTI } from "@/app/api/calc/transfer/multi/route";
import { POST as POST_ONE_HOUSE } from "@/app/api/calc/one-house-exemption/route";
import { POST as POST_SURCHARGE } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { collectStep1Issues } from "@/lib/calc/transfer-tax-validate-step1";
import { PARENTAL_CARE_PARENT_AGE_REQUIRED_MESSAGE } from "@/lib/calc/parental-care-age-issue";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

type Age = "" | "over_60" | "care_benefit" | "none";

const houseRow = (over: Partial<HouseEntry> = {}): HouseEntry =>
  ({
    id: "parent",
    region: "capital",
    acquisitionDate: "2005-01-01",
    officialPrice: "300000000",
    isInherited: false,
    isLongTermRental: false,
    isApartment: true,
    isOfficetel: false,
    isUnsoldHousing: false,
    mergeOrigin: "counterpart_side",
    ...over,
  }) as unknown as HouseEntry;

/** 계산기 폼 — 자녀 주택(양도) 2015-06-01 · 부모 주택 2005-01-01(합가 전) · 동거봉양 2020-03-01 · 양도 2023-06-01 8억 (`parental-care-parent-age.anchor.test.ts` cForm과 같은 시료) */
function cForm(age: Age, over: Partial<TransferFormData> = {}, asset: Partial<AssetForm> = {}): TransferFormData {
  const f = createDefaultTransferFormData();
  return {
    ...f,
    transferDate: "2023-06-01",
    filingDate: "2023-08-31",
    contractTotalPrice: "800000000",
    householdHousingCount: "2",
    isOneHousehold: true,
    isRegulatedArea: false,
    residencePeriodMonths: "60",
    assets: [
      {
        ...makeDefaultAsset(1),
        assetKind: "housing",
        acquisitionCause: "purchase",
        acquisitionDate: "2015-06-01",
        fixedAcquisitionPrice: "400000000",
        actualSalePrice: "800000000",
        ...asset,
      } as AssetForm,
    ],
    houses: [houseRow()],
    householdNoPresaleRightsConfirmed: true,
    parentalCareMergeDate: "2020-03-01",
    parentalCareParentAge: age,
    isFirstTransferredInMerge: true,
    ...over,
  };
}

/** 1주택 + 조합원입주권 1 — 판정 메뉴 `MergedHouseholdRightSection`이 합가일·연령을 받는 구간(계산기 ③ 섹션은 숨는다). 판정→계산기 인계 시료. */
const rightHandoffForm = (age: Age) =>
  cForm(
    age,
    {
      householdHousingCount: "1",
      houses: [],
      householdNoOtherHousesConfirmed: true,
      transferDate: "2024-06-01",
      filingDate: "2024-08-31",
      contractTotalPrice: "900000000",
      mergedHouseholdFirstHouseKind: "house_only",
      householdNoPresaleRightsConfirmed: false,
      presaleRights: [
        { id: "r", type: "redevelopment_right", memberOrigin: "successor", acquisitionDate: "2016-10-01", region: "capital" },
      ] as unknown as TransferFormData["presaleRights"],
    },
    { actualSalePrice: "900000000" },
  );

function req(url: string, body: unknown) {
  return new NextRequest(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}
async function postSingle(body: Record<string, unknown>) {
  const res = await POST_SINGLE(req("http://localhost/api/calc/transfer", body));
  return { status: res.status, json: await res.json() };
}
async function postMulti(payload: Record<string, unknown>, taxYear = 2023) {
  const res = await POST_MULTI(
    req("http://localhost/api/calc/transfer/multi", { taxYear, properties: [{ propertyId: "p1", propertyLabel: "건1", ...payload }] }),
  );
  return { status: res.status, json: await res.json() };
}
const ageKey = (fieldErrors: Record<string, string[]> | undefined, prefix: string) =>
  (fieldErrors ?? {})[`${prefix}parentalCareMerge.parentAge`]?.join(" ") ?? "";
const stripAge = (b: Record<string, unknown>) => {
  const m = b.parentalCareMerge as { mergeDate: string; parentAge?: string };
  return { ...b, parentalCareMerge: { mergeDate: m.mergeDate } };
};

describe("MHS2612-P10-V2 (a) ⑫ — 합가일만 있고 연령이 없으면 400, 연령이 있으면 통과", () => {
  it("단건 route — 400 + 화면 ⑧과 같은 문구 / 연령 있으면 200", async () => {
    const ok = buildTransferTaxRequestBody(cForm("over_60"));
    const bad = await postSingle(stripAge(ok));
    expect(bad.status).toBe(400);
    expect(ageKey(bad.json.error?.fieldErrors, "")).toBe(PARENTAL_CARE_PARENT_AGE_REQUIRED_MESSAGE);
    const good = await postSingle(ok);
    expect(good.status, JSON.stringify(good.json).slice(0, 300)).toBe(200);
  });

  it("다건 route — 400 / 연령 있으면 200", async () => {
    const ok = buildPropertyPayload(cForm("over_60")) as Record<string, unknown>;
    const bad = await postMulti(stripAge(ok));
    expect(bad.status).toBe(400);
    expect(ageKey(bad.json.error?.fieldErrors, "properties.0.")).toBe(PARENTAL_CARE_PARENT_AGE_REQUIRED_MESSAGE);
    const good = await postMulti(ok);
    expect(good.status, JSON.stringify(good.json).slice(0, 300)).toBe(200);
  });

  const jForm = (age: Age) =>
    ({ ...createInitialOneHouseJudgmentForm(), ...cForm(age) }) as unknown as OneHouseJudgmentFormData;

  it("1주택 판정 메뉴 route — 400 / 연령 있으면 200", async () => {
    const ok = buildOneHouseExemptionApiBody(jForm("over_60")) as Record<string, unknown>;
    expect(ok.parentalCareMerge).toEqual({ mergeDate: "2020-03-01", parentAge: "over_60" });
    const bad = await POST_ONE_HOUSE(req("http://localhost/api/calc/one-house-exemption", stripAge(ok)));
    expect(bad.status).toBe(400);
    expect(ageKey((await bad.json()).error?.fieldErrors, "")).toBe(PARENTAL_CARE_PARENT_AGE_REQUIRED_MESSAGE);
    const good = await POST_ONE_HOUSE(req("http://localhost/api/calc/one-house-exemption", ok));
    expect(good.status).toBe(200);
  });

  it("중과 판정 메뉴 route(같은 propertySchema를 property 아래에) — 400 / 연령 있으면 200", async () => {
    const ok = buildOneHouseExemptionApiBody(jForm("over_60")) as Record<string, unknown>;
    const bad = await POST_SURCHARGE(req("http://localhost/api/calc/multi-house-surcharge-judgment", { property: stripAge(ok) }));
    expect(bad.status).toBe(400);
    expect(ageKey((await bad.json()).error?.fieldErrors, "property.")).toBe(PARENTAL_CARE_PARENT_AGE_REQUIRED_MESSAGE);
    const good = await POST_SURCHARGE(req("http://localhost/api/calc/multi-house-surcharge-judgment", { property: ok }));
    expect(good.status).toBe(200);
  });
});

describe("MHS2612-P10-V2 (b) ④ — 계산기 단건·다건 전송 조건(③ 섹션 노출 게이트)", () => {
  const single = (f: TransferFormData) => buildTransferTaxRequestBody(f).parentalCareMerge;
  const multi = (f: TransferFormData) => (buildPropertyPayload(f) as Record<string, unknown>).parentalCareMerge;

  it("게이트 true(세대 주택 수 2 · 주택 양도) — 연령 없어도 싣는다(⑧이 막는 값) · 연령 있으면 함께", () => {
    for (const build of [single, multi]) {
      expect(build(cForm(""))).toEqual({ mergeDate: "2020-03-01" });
      expect(build(cForm("over_60"))).toEqual({ mergeDate: "2020-03-01", parentAge: "over_60" });
    }
  });

  it("🔴 게이트 false + 연령 없음 — 싣지 않는다 (세대 주택 수 1 · 주 자산 토지)", () => {
    for (const build of [single, multi]) {
      expect(build(cForm("", { householdHousingCount: "1", houses: [], householdNoOtherHousesConfirmed: true }))).toBeUndefined();
      expect(build(cForm("", {}, { assetKind: "land" }))).toBeUndefined();
    }
  });

  it("게이트 false + 연령 있음 — 싣는다(판정 메뉴 인계 구간 · 주택 1 + 입주권)", () => {
    for (const build of [single, multi]) {
      expect(build(rightHandoffForm("over_60"))).toEqual({ mergeDate: "2020-03-01", parentAge: "over_60" });
      expect(build(rightHandoffForm(""))).toBeUndefined();
    }
  });
});

describe("MHS2612-P10-V2 ⑧ 통과 ⇒ ⑫ 통과 — 계산기 단건·다건 격자", () => {
  const ageBlocked = (f: TransferFormData) =>
    collectStep1Issues(f).some((i) => i.message.includes(PARENTAL_CARE_PARENT_AGE_REQUIRED_MESSAGE));
  const grid: [string, TransferFormData][] = [];
  for (const age of ["", "over_60", "care_benefit", "none"] as const) {
    for (const count of ["1", "2", "3"]) {
      for (const kind of ["housing", "land", "right_to_move_in"] as const) {
        grid.push([`${age || "미선택"} · 주택 수 ${count} · ${kind}`, cForm(age, { householdHousingCount: count }, { assetKind: kind })]);
      }
    }
    grid.push([`${age || "미선택"} · 주택1+입주권`, rightHandoffForm(age)]);
  }
  it.each(grid)("%s — ⑧이 연령을 막지 않으면 ④ 본문(단건·다건)에 연령 없는 합가가 없다", (_label, f) => {
    if (ageBlocked(f)) return;
    for (const m of [buildTransferTaxRequestBody(f).parentalCareMerge, (buildPropertyPayload(f) as Record<string, unknown>).parentalCareMerge]) {
      if (m !== undefined) expect((m as { parentAge?: string }).parentAge).toBeDefined();
    }
  });
});

describe("MHS2612-P10-V2 V2-4 부작용 실측 고정 — 판정 인계(주택 1 + 입주권 · 연령 있음)는 ③ 섹션이 숨어도 결론을 지킨다", () => {
  it("단건 route: 비과세 0원 (합가를 빼면 과세 150,766,000원 — 그래서 연령 있는 합가는 싣는다)", async () => {
    const body = buildTransferTaxRequestBody(rightHandoffForm("over_60"));
    const r = await postSingle(body);
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    expect(r.json.data.result.isExempt).toBe(true);
    expect(r.json.data.result.totalTax).toBe(0);
    const { parentalCareMerge: _drop, ...without } = body;
    void _drop;
    const dropped = await postSingle(without);
    expect(dropped.json.data.result.isExempt).toBe(false);
    expect(dropped.json.data.result.totalTax).toBe(150_766_000);
  });
});
