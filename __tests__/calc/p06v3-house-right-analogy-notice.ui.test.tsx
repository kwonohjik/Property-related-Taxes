/**
 * anchor(route → 화면) — MHS2612-P06-V3 → MHS2612-COINH: 주택·권리 각 1개 세대에서 양도 주택이 공동상속 소수지분이면
 * 다른 주택이 소송·부득이·10호여도 새 사유 하나로 끝나고, 2주택 조문 유추 표기·확인 필요 문구(P-06-V3 (가))는 어디에도 나오지 않는다
 * (배제 경로의 유추 분기는 #4122 뒤 도달 불가라 삭제 — 계획서 coinh-minority-selling.plan.md §16. 부득이 미입력 경고 유추는 route로 닿지 않는 엔진 직접 호출 전용으로 남음 — §16.5). 판정 메뉴 화면과 계산기 결과 카드 양쪽을 본다.
 *
 * 시료: 강남 양도 주택(공동상속주택 소수지분 — 주택 수 불산입) + 서초 주택(소송 진행 중) + 분양권 1개 → 주택 1 + 권리 1.
 * MHS2612-COINH — 화면 폼이 양도 주택 칸(`sellingHouseExclusion.isCoInherited` + 3지선다)으로 공동상속 사실을 싣는다. 종전에는 폼에 그 칸이 없어
 * 본문의 양도 행에 사실을 덧붙였지만, 이제 폼 값 → ④ 빌더 → route 경로 그대로 통과시키고 그 응답을 화면 컴포넌트에 넣는다.
 *
 * | # | 경로 | 기대 |
 * |---|---|---|
 * | M1 | 판정 메뉴 route → `MultiHouseSurchargeResultView` | 결론 none · 새 사유(co_inherited_minor_share_house) 하나 · 유추 문구 없음 · 매입 지분 확인 필요 (MHS2612-COINH로 갱신) |
 * | M2 | 판정 메뉴 대조군(분양권·공동상속 없음 = 양도 주택 산입 2주택) | 결론 none · 「2주택 중과배제」 · 유추 문구 없음 |
 * | C1 | 계산기 route → `MultiHouseSurchargeDetailCard` | 결론 none · 새 사유 하나 · 유추 문구 없음 · 매입 지분 확인 필요 (MHS2612-COINH로 갱신) |
 * | C2 | 계산기 대조군(분양권·공동상속 없음 = 2주택) | 「2주택 중과배제」 · 유추 문구 없음 |
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/components/ui/law-article-modal", () => ({ LawArticleModal: ({ label }: { label: string }) => <span>{label}</span> }));

import { POST as JUDGE } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { POST as TRANSFER } from "@/app/api/calc/transfer/route";
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { MultiHouseSurchargeResultView } from "@/components/calc/results/MultiHouseSurchargeResultView";
import { MultiHouseSurchargeDetailCard } from "@/components/calc/MultiHouseSurchargeDetailCard";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { PresaleRightEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { makeHouse } from "./one-house-rulings/harness";

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const TRANSFER_DATE = "2026-09-18";
type Obj = Record<string, unknown>;

const RIGHT: PresaleRightEntry = { id: "r1", type: "presale_right", acquisitionDate: "2022-01-01", region: "capital" };
const LITIGATION_ROW = makeHouse("sc", {
  acquisitionDate: "2016-01-01",
  regionCode: SEOCHO,
  officialPrice: "500000000",
  isLitigationHousing: true,
  litigationPending: true,
});

/** 양도 주택 공동상속 소수지분 — 화면 입력 칸의 값(MHS2612-COINH). 대조군은 상속 취득이 아니라 싣지 않는다. */
const CO_INHERIT_SELLING = { isCoInherited: true, coInheritedShareAnswer: "minor" } as const;

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async () => loadFallbackTransferRates(new Date(TRANSFER_DATE)) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// ── 판정 메뉴 ──
function menuForm(withRight: boolean): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    isOneHousehold: true,
    transferDate: TRANSFER_DATE,
    contractTotalPrice: "800000000",
    assets: [
      {
        ...f.assets[0],
        assetKind: "housing",
        acquisitionDate: "2015-01-01",
        regionCode: GANGNAM,
        standardPriceAtTransfer: "400000000",
        residenceInputMode: "direct",
        residencePeriods: [],
        ...(withRight ? { acquisitionCause: "inheritance", inheritanceDate: "2010-01-01", decedentAcquisitionDate: "2009-12-31" } : {}),
      },
    ],
    houses: [LITIGATION_ROW],
    presaleRights: withRight ? [RIGHT] : [],
    ...(withRight ? { sellingHouseExclusion: CO_INHERIT_SELLING } : {}),
  } as OneHouseJudgmentFormData;
}
async function judge(withRight: boolean): Promise<MultiHouseSurchargeJudgmentResponse> {
  const f = menuForm(withRight);
  const body = buildMultiHouseSurchargeApiBody(f);
  const res = await JUDGE(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return json.data;
}

describe("P-06-V3 판정 메뉴 — route 응답이 결과 화면 「확인 필요」에 그려진다", () => {
  it("[M1] 주택 1 + 분양권 1 · 다른 주택 소송 → 새 사유 하나로 배제 · 유추 문구 없음 · 매입 지분 확인 필요", async () => {
    const d = await judge(true);
    const h = d.headline!.result;
    expect(h.excludedHouses.map((e) => e.houseId)).toEqual(["selling"]);
    expect(h.surchargeType).toBe("none");
    // MHS2612-COINH — 양도 주택 자체가 공동상속 소수지분이면 새 사유 하나로 끝난다(배제 경로의 2주택 조문 유추 분기는 삭제했다 — 계획서 §16)
    expect(h.exclusionReasons.map((r) => r.type)).toEqual(["co_inherited_minor_share_house"]);
    expect(h.exclusionReasons[0].detail).not.toContain("유추");
    expect(h.warnings.some((w: string) => w.includes("유추"))).toBe(false);
    render(<MultiHouseSurchargeResultView result={d} formHouses={[LITIGATION_ROW]} formRights={[RIGHT]} sellingStdPrice={undefined} />);
    expect(screen.getByTestId("surcharge-checks").textContent).toContain("상속개시일 뒤 매입한 지분");
    expect(screen.getByTestId("surcharge-checks").textContent).not.toContain("유추");
  }, 60_000);
  it("[M2] 대조군 — 분양권·공동상속 없음(양도 주택 산입 2주택) · 다른 주택 소송 → 배제 유지 · 확인 필요 없음", async () => {
    const d = await judge(false);
    const h = d.headline!.result;
    expect(h.surchargeType).toBe("none");
    expect(h.exclusionReasons.map((r) => r.type)).toEqual(["litigation_housing_two_house"]);
    expect(h.exclusionReasons[0].detail).toContain("2주택 중과배제 (");
    expect(h.exclusionReasons[0].detail).not.toContain("유추");
    expect(h.warnings.some((w: string) => w.includes("유추"))).toBe(false);
    render(<MultiHouseSurchargeResultView result={d} formHouses={[LITIGATION_ROW]} formRights={[]} sellingStdPrice={undefined} />);
    expect(screen.getByTestId("surcharge-result").textContent).not.toContain("유추");
  }, 60_000);
});

// ── 계산기 ──
function calcForm(withRight: boolean) {
  const f = createDefaultTransferFormData();
  f.isOneHousehold = true;
  f.assets[0] = {
    ...f.assets[0],
    assetKind: "housing",
    acquisitionDate: "2015-01-01",
    fixedAcquisitionPrice: "300,000,000",
    regionCode: GANGNAM,
    ...(withRight ? { acquisitionCause: "inheritance" as const, inheritanceDate: "2010-01-01", decedentAcquisitionDate: "2009-12-31" } : {}),
  };
  return Object.assign(f, {
    ...(withRight ? { sellingHouseExclusion: CO_INHERIT_SELLING } : {}),
    transferDate: TRANSFER_DATE,
    contractTotalPrice: "800,000,000",
    residencePeriodMonths: "0",
    householdHousingCount: "2",
    isRegulatedArea: true,
    wasRegulatedAtAcquisition: true,
    houses: [LITIGATION_ROW],
    presaleRights: withRight ? [RIGHT] : [],
  });
}
async function calc(withRight: boolean) {
  let body: Obj = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return { ok: true, json: async () => ({ data: { mode: "single", result: {} } }) } as Response;
    }),
  );
  await callTransferTaxAPI(calcForm(withRight)).catch(() => undefined);
  vi.unstubAllGlobals();
  const res = await TRANSFER(
    new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return json.data.result as any;
}

describe("P-06-V3 계산기 — route 결과의 중과 상세가 결과 카드 경고에 그려진다", () => {
  it("[C1] 주택 1 + 분양권 1 · 다른 주택 소송 → 새 사유 하나로 배제 · 유추 문구 없음 · 매입 지분 확인 필요", async () => {
    const r = await calc(true);
    const d = r.multiHouseSurchargeDetail;
    // `TransferTaxResultView`는 `multiHouseSurchargeDetail`이 있으면 이 카드를 마운트한다
    expect(d).toBeDefined();
    expect(d.excludedHouses.map((e: { houseId: string }) => e.houseId)).toEqual(["selling"]);
    expect(d.exclusionReasons.map((x: { type: string }) => x.type)).toEqual(["co_inherited_minor_share_house"]);
    expect(d.exclusionReasons[0].detail).not.toContain("유추");
    expect(d.warnings.some((w: string) => w.includes("유추"))).toBe(false);
    const { container } = render(<MultiHouseSurchargeDetailCard detail={d} />);
    expect(container.textContent).toContain("양도 주택이 공동상속주택 소수지분");
    expect(container.textContent).toContain("상속개시일 뒤 매입한 지분");
  }, 60_000);
  it("[C2] 대조군 — 분양권·공동상속 없음(2주택) · 다른 주택 소송 → 배제 유지 · 확인 필요 없음", async () => {
    const r = await calc(false);
    const d = r.multiHouseSurchargeDetail;
    expect(d).toBeDefined();
    expect(d.exclusionReasons.map((x: { type: string }) => x.type)).toEqual(["litigation_housing_two_house"]);
    expect(d.exclusionReasons[0].detail).toContain("2주택 중과배제 (");
    expect(d.warnings.some((w: string) => w.includes("유추"))).toBe(false);
    const { container } = render(<MultiHouseSurchargeDetailCard detail={d} />);
    expect(container.textContent).not.toContain("유추");
  }, 60_000);
});
