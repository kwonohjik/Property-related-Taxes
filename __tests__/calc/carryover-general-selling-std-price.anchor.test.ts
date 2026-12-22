/**
 * 이월과세(증여) 환산 양도 주택 — 양도 당시 기준시가가 중과 판정의 양도 주택 행에 닿는다
 * (계획서 `docs/00-pm/carryover-general-selling-std-price.plan.md` · Q-1 a · Q-2 a).
 *
 * 종전: 이월과세 카드의 양도시 기준시가(일반 환산 `carryover.donorStandardPriceAtTransfer` · PHD/APD `phdTransferHousingPrice`)를
 * 양도 주택 행 leaf가 읽지 않아 행 값이 0 → 9호(1억 이하) 판정 불가 + 중과. ② 칸(`standardPriceAtTransfer`)이 같은 사실을 따로 받았다.
 *
 * | # | 경로 | 단언 |
 * |---|---|---|
 * | CS-1 | 교재 상암동(일반 환산 636,000,000) | leaf · 본문 양도 행 = 636,000,000 · ② 칸 숨김 |
 * | CS-2 | 일반 환산 9천만 · 유예 뒤 양도 · 정비구역 「아니오」 | ⑧ 통과 · 9호 배제 → 일반세율 · 총세액 10,005,600 (종전 31,722,532) |
 * | CS-3 | PHD·APD 이월과세 | leaf = 그 카드의 양도시 칸 · ② 칸 숨김 |
 * | CS-4 | 가액기준 · 이월과세 칸 비움 | ⑧ 앵커 = 이월과세 카드의 칸 |
 * | CS-5 | 회귀 0 — 매매 실가 · 이월과세 실가 · ② 칸 옛 값 | leaf = ② 칸 / 이월과세 칸이 이긴다 |
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as CALC_POST } from "@/app/api/calc/transfer/route";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { CARRYOVER_DEFAULTS, type CarryoverTaxationForm } from "@/lib/stores/calc-wizard-asset-carryover";
import { createDefaultTransferFormData, type TransferFormData, type AssetForm } from "@/lib/stores/calc-wizard-store";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import {
  sellingHouseStdPriceAtTransfer,
  sellingStdPriceInputElsewhere,
  sellingStdPriceIssue,
} from "@/lib/calc/selling-std-price-scope";

const MAPO = "1144012700"; // 서울 마포구 상암동 — 지역기준
const JEONJU = "4511110100"; // 전주 완산구 — 가액기준 · 2020-12-18~2022-09-26 조정대상지역

function asset(over: Partial<AssetForm> = {}, carryover: Partial<CarryoverTaxationForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(1),
    residenceInputMode: "direct",
    residencePeriods: [],
    addressJibun: "서울특별시 마포구 상암동 1643",
    regionCode: MAPO,
    assetKind: "housing",
    acquisitionCause: "carryover_gift",
    acquisitionDate: "",
    actualSalePrice: "700000000",
    carryover: {
      ...CARRYOVER_DEFAULTS,
      giftRegistryDate: "2021-06-19",
      donorAcquisitionDate: "2006-05-21",
      useEstimatedAcquisition: true,
      estimationMode: "general",
      donorStandardPriceAtAcquisition: "404000000",
      donorStandardPriceAtTransfer: "636000000",
      giftTaxAmount: "10000000",
      giftDateValuation: "666000000",
      donorRelation: "lineal",
      donorSameHousehold: "no",
      ...carryover,
    },
    ...over,
  } as AssetForm;
}

function form(a: AssetForm, over: Partial<TransferFormData> = {}): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    assets: [a],
    transferDate: "2026-02-16",
    filingDate: "2026-04-30",
    contractTotalPrice: a.actualSalePrice,
    isOneHousehold: true,
    householdHousingCount: "2",
    householdNoOtherHousesConfirmed: false,
    householdNoPresaleRightsConfirmed: true,
    houses: [
      {
        id: "other-2007",
        region: "capital",
        acquisitionDate: "2007-01-01",
        officialPrice: "300000000",
        isInherited: false,
        isLongTermRental: false,
        isApartment: false,
        isOfficetel: false,
        isUnsoldHousing: false,
      },
    ] as TransferFormData["houses"],
    isRegulatedArea: true,
    wasRegulatedAtAcquisition: true,
    isUnregistered: false,
    ...over,
  } as TransferFormData;
}

async function captureBody(f: TransferFormData): Promise<Record<string, unknown>> {
  const cap: { body?: Record<string, unknown> } = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init?: RequestInit) => {
      cap.body = JSON.parse(String(init?.body));
      return { ok: true, json: async () => ({ mode: "single", result: {} }) } as unknown as Response;
    }),
  );
  await callTransferTaxAPI(f);
  vi.unstubAllGlobals();
  return cap.body!;
}

const sellingRow = (body: Record<string, unknown>) =>
  (body.houses as { id: string; officialPrice: number }[]).find((h) => h.id === "selling");

async function calc(f: TransferFormData) {
  const res = await CALC_POST(
    new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(await captureBody(f)),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
  return json.data.result as { totalTax: number; appliedRate: number };
}

describe("CS-1 교재 상암동 — 일반 환산의 양도시 기준시가가 양도 주택 행으로", () => {
  it("leaf · 본문 양도 행 = 636,000,000 · ② 칸 숨김", async () => {
    const a = asset();
    expect(sellingHouseStdPriceAtTransfer(a)).toBe(636_000_000);
    expect(sellingStdPriceInputElsewhere(a, false)).toBe(true);
    expect(sellingRow(await captureBody(form(a)))?.officialPrice).toBe(636_000_000);
  });
});

describe("CS-2 일반 환산 9천만 · 유예 뒤 양도 — 9호 배제", () => {
  const low = () =>
    form(
      asset(
        { actualSalePrice: "150000000" },
        { donorStandardPriceAtAcquisition: "40000000", donorStandardPriceAtTransfer: "90000000", giftTaxAmount: "1000000", giftDateValuation: "80000000" },
      ),
      { transferDate: "2026-06-01", filingDate: "2026-08-31", sellingHouseExclusion: { redevelopmentZoneAnswer: "no" } },
    );

  it("정비구역 질문에 답하면 ⑧ 통과", () => {
    expect([0, 1].flatMap((st) => collectStepIssues(st, low())).map((i) => i.message)).toEqual([]);
  });

  it("미답이면 ⑧이 정비구역 질문을 요구한다 — 9호 사실 범위가 이월과세 값으로 열린다", () => {
    const f = low();
    const msgs = collectStepIssues(1, { ...f, sellingHouseExclusion: {} }).map((i) => i.message);
    expect(msgs.some((m) => m.includes("정비구역·사업시행구역"))).toBe(true);
  });

  it("9호 배제 → 일반세율 · 총세액 10,005,600 (종전 중과 31,722,532)", async () => {
    const r = await calc(low());
    expect(r.appliedRate).toBe(0.24);
    expect(r.totalTax).toBe(10_005_600);
  });
});

describe("CS-3 PHD·APD 이월과세 — 그 카드의 양도시 칸", () => {
  for (const mode of ["phd", "apd"] as const) {
    it(mode, () => {
      const a = asset(
        {
          phdFirstDisclosureDate: "2006-04-28",
          phdFirstDisclosureHousingPrice: "50000000",
          phdTransferHousingPrice: "90000000",
          standardPriceAtTransfer: "",
        },
        { donorAcquisitionDate: "2000-05-21", estimationMode: mode, donorStandardPriceAtAcquisition: "", donorStandardPriceAtTransfer: "" },
      );
      // store의 자산-수준 PHD 토글은 이월과세에서 꺼져 있다(⑤가 렌더 사본에만 켠다) — 실제 화면 상태 그대로
      expect(a.usePreHousingDisclosure).toBeFalsy();
      expect(sellingHouseStdPriceAtTransfer(a)).toBe(90_000_000);
      expect(sellingStdPriceInputElsewhere(a, false)).toBe(true);
    });
  }
});

describe("CS-4 가액기준 지역 — ⑧ 앵커는 이월과세 카드의 칸", () => {
  const jeonju = (c: Partial<CarryoverTaxationForm>, over: Partial<AssetForm> = {}) =>
    asset({ regionCode: JEONJU, addressJibun: "전라북도 전주시 완산구 테스트동 1", ...over }, { giftRegistryDate: "2019-01-01", ...c });

  it("일반 환산 칸 비움 → carryover.donorStandardPriceAtTransfer", () => {
    expect(sellingStdPriceIssue(jeonju({ donorStandardPriceAtTransfer: "" }), "2021-06-01")?.field).toBe(
      "carryover.donorStandardPriceAtTransfer",
    );
  });

  it("일반 환산 칸을 채우면 ② 칸 없이 통과", () => {
    expect(sellingStdPriceIssue(jeonju({}), "2021-06-01")).toBeNull();
  });

  it("PHD 이월과세 칸 비움 → phdTransferHousingPrice", () => {
    const a = jeonju(
      { donorAcquisitionDate: "2000-05-21", estimationMode: "phd", donorStandardPriceAtAcquisition: "", donorStandardPriceAtTransfer: "" },
      { phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "50000000", phdTransferHousingPrice: "" },
    );
    expect(sellingStdPriceIssue(a, "2021-06-01")?.field).toBe("phdTransferHousingPrice");
  });
});

describe("CS-5 회귀 0", () => {
  it("매매 실가 — ② 칸 값 · ② 칸 보임", () => {
    const a = asset({ acquisitionCause: "purchase", acquisitionDate: "2010-01-01", standardPriceAtTransfer: "90000000" });
    expect(sellingHouseStdPriceAtTransfer(a)).toBe(90_000_000);
    expect(sellingStdPriceInputElsewhere(a, false)).toBe(false);
  });

  it("이월과세 실가(환산 끔) — ② 칸이 받는다", () => {
    const a = asset({ standardPriceAtTransfer: "90000000" }, { useEstimatedAcquisition: false, estimationMode: null, donorAcquisitionPrice: "50000000" });
    expect(sellingHouseStdPriceAtTransfer(a)).toBe(90_000_000);
    expect(sellingStdPriceInputElsewhere(a, false)).toBe(false);
  });

  it("Q-1 a — ② 칸에 옛 값이 남아 있어도 이월과세 칸이 이긴다", () => {
    expect(sellingHouseStdPriceAtTransfer(asset({ standardPriceAtTransfer: "90000000" }))).toBe(636_000_000);
  });
});

/**
 * CS-6 이월과세 PHD·APD ⑧ = ④ — 양도시 가격은 그 카드의 칸(`phdTransferHousingPrice`)만 받는다.
 * 종전 ⑧은 ② 칸(`standardPriceAtTransfer`)으로 대신 통과시켰는데 ④는 카드 칸만 실어 0 → ⑫ 400(「양도시 주택공시가격」)이었다(계획서 §6).
 */
describe("CS-6 이월과세 PHD·APD — 카드 칸이 비면 ⑧이 그 칸에서 막는다", () => {
  const phdAsset = (mode: "phd" | "apd", phdT: string, std: string) =>
    asset(
      {
        acquisitionArea: "37.71",
        standardPriceAtTransfer: std,
        phdFirstDisclosureDate: mode === "apd" ? "2006-04-28" : "2005-04-30",
        phdFirstDisclosureHousingPrice: "300000000",
        phdTransferHousingPrice: phdT,
        phdLandPricePerSqmAtAcq: "2000000",
        phdBuildingStdPriceAtAcq: "100000000",
        phdLandPricePerSqmAtFirst: "2500000",
        phdBuildingStdPriceAtFirst: "110000000",
        phdLandPricePerSqmAtTransfer: "8598000",
        phdBuildingStdPriceAtTransfer: "120000000",
        phdHousingType: mode === "apd" ? "apartment" : "individual",
      },
      { donorAcquisitionDate: "2003-05-21", estimationMode: mode, donorStandardPriceAtAcquisition: "", donorStandardPriceAtTransfer: "" },
    );

  for (const mode of ["phd", "apd"] as const) {
    it(`${mode}: ② 칸에만 값 → ⑧이 phdTransferHousingPrice에서 막는다`, () => {
      // 자산 칸 검증은 0단계(기본·양도·취득)다
      const issues = collectStepIssues(0, form(phdAsset(mode, "", "636000000")));
      expect(issues.some((i) => i.field === "phdTransferHousingPrice")).toBe(true);
    });

    it(`${mode}: 카드 칸에 값 → ⑧ 통과 · 본문에 실리고 200`, async () => {
      const f = form(phdAsset(mode, "636000000", ""));
      expect([0, 1].flatMap((st) => collectStepIssues(st, f)).map((i) => i.message)).toEqual([]);
      const body = await captureBody(f);
      expect((body.preHousingDisclosure as { transferHousingPrice: number }).transferHousingPrice).toBe(636_000_000);
      expect((await calc(f)).totalTax).toBeGreaterThan(0);
    });
  }
});
