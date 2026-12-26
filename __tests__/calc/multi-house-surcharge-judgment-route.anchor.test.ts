/**
 * anchor — 다주택 중과 판정 route (계획서 §7 · P4): 폼 → ④ `buildMultiHouseSurchargeApiBody` → route POST(⑫⑭) → 응답.
 *
 * - MH-1~5 교재 사례(양도일 2021-06-01) — 양도 예정 주택은 정밀(headline), 나머지 주택은 행별 간이 판정.
 * - MH-G1~G4 한시 유예 나·다목(MHS2612-MS-68) · MH-B1~B5 경계 · MH-P1(비과세 요약 = 1주택 route) · MH-P2(headline = 계산기) · MH-P4(양도 주택 배제 사실 배선).
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST as surchargePOST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { POST as oneHousePOST } from "@/app/api/calc/one-house-exemption/route";
import { buildJudgmentEngineInput } from "@/app/api/calc/one-house-exemption/judgment-request";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { propertySchema } from "@/lib/api/transfer-tax-schema";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import fs from "node:fs";
import { rowConclusionLabel } from "@/components/calc/results/surcharge/surcharge-labels";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";

const TD = "2021-06-01";
const C = {
  ASAN: "4420010100", SEJONG_BANGOK: "3611010100", SEJONG_JOCHIWON: "3611025021",
  GWACHEON: "4129010100", POSEUNG: "4122025621", GANGNEUNG: "5115010100", GWANGJU: "1224010400", GWANGJU_OLD: "2914010400",
  GANGNAM: "1168010100", SEOCHO: "1165010100", SUSEONG: "2726010100", HAEUNDAE: "2635010100", BUNDANG: "4113510100",
  GWANGMYEONG: "4121010100", GUMI: "4719010100",
};
type Row = { id?: string; regionCode: string; officialPrice: string; acquisitionDate?: string; region?: string; mergeOrigin?: string; acquisitionOrigin?: string };

function form(
  selling: { regionCode: string; price: string; acquisitionDate?: string; assetKind?: string },
  houses: Row[],
  top: Record<string, unknown> = {},
): OneHouseJudgmentFormData {
  const c = {
    id: "mh", docNo: "", docDate: "", basis: "current", today: "2026-10-22", summary: "", bucket: "match",
    form: {
      transferDate: TD,
      contractTotalPrice: "500000000",
      isOneHousehold: true,
      asset: {
        assetKind: selling.assetKind ?? "housing",
        acquisitionDate: selling.acquisitionDate ?? "2015-01-01",
        regionCode: selling.regionCode,
        standardPriceAtTransfer: selling.price,
      },
      houses: houses.map((h) => ({ acquisitionDate: "2015-01-01", ...h })),
      ...top,
    },
  } as unknown as RulingCase;
  return buildCaseForm(c);
}

async function post(handler: typeof surchargePOST, url: string, body: unknown) {
  const res = await handler(
    new NextRequest(`http://localhost${url}`, {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
}
async function judge(f: OneHouseJudgmentFormData): Promise<MultiHouseSurchargeJudgmentResponse> {
  const r = await post(surchargePOST, "/api/calc/multi-house-surcharge-judgment", buildMultiHouseSurchargeApiBody(f));
  expect(r.status, JSON.stringify(r.json?.error)).toBe(200);
  return r.json.data;
}
const typeOf = (d: MultiHouseSurchargeJudgmentResponse, id: string) =>
  d.rows!.houses.find((r) => r.houseId === id)!.result.surchargeType;

describe("MH-1~5 교재 사례 (양도일 2021-06-01)", () => {
  it("[MH-1] 세종 동 2억·4억 + 아산 2억·4억 → 주택 수 3 · 세종 둘 3주택 이상 중과 · 아산 둘 중과 없음", async () => {
    const d = await judge(
      form({ regionCode: C.SEJONG_BANGOK, price: "200000000" }, [
        { id: "sj4", regionCode: C.SEJONG_BANGOK, officialPrice: "400000000" },
        { id: "as2", regionCode: C.ASAN, officialPrice: "200000000", region: "non_capital" },
        { id: "as4", regionCode: C.ASAN, officialPrice: "400000000", region: "non_capital" },
      ]),
    );
    expect(d.headline!.result.effectiveHouseCount).toBe(3);
    expect(d.headline!.result.surchargeType).toBe("multi_house_3plus");
    expect(typeOf(d, "sj4")).toBe("multi_house_3plus");
    expect(typeOf(d, "as2")).toBe("none");
    expect(typeOf(d, "as4")).toBe("none");
    expect(d.rows!.houses.find((r) => r.houseId === "as2")!.countExclusion?.reason).toBe("low_price_local_300");
  });

  it("[MH-1 대조] 세종 둘이 조치원읍이면 주택 수 2 · 전부 중과 없음", async () => {
    const d = await judge(
      form({ regionCode: C.SEJONG_JOCHIWON, price: "200000000" }, [
        { id: "sj4", regionCode: C.SEJONG_JOCHIWON, officialPrice: "400000000" },
        { id: "as2", regionCode: C.ASAN, officialPrice: "200000000", region: "non_capital" },
        { id: "as4", regionCode: C.ASAN, officialPrice: "400000000", region: "non_capital" },
      ]),
    );
    expect(d.headline!.result.effectiveHouseCount).toBe(2);
    expect(d.rows!.houses.every((r) => r.result.surchargeType === "none")).toBe(true);
    expect(d.rows!.houses.find((r) => r.houseId === "selling")!.regionCriteria).toEqual({ criteria: "VALUE", reason: "eup_myeon" });
  });

  it("[MH-2] 과천·포승·강릉·광주 각 2억 → 주택 수 2 · 과천·광주 2주택 중과 · 포승 1호 배제 · 강릉 비조정 · 광주 구 코드 동치", async () => {
    const rows = (gwangju: string): Row[] => [
      { id: "ps", regionCode: C.POSEUNG, officialPrice: "200000000" },
      { id: "gn", regionCode: C.GANGNEUNG, officialPrice: "200000000", region: "non_capital" },
      { id: "gj", regionCode: gwangju, officialPrice: "200000000", region: "non_capital" },
    ];
    const d = await judge(form({ regionCode: C.GWACHEON, price: "200000000" }, rows(C.GWANGJU)));
    expect(d.headline!.result.effectiveHouseCount).toBe(2);
    expect(d.headline!.result.surchargeType).toBe("multi_house_2");
    expect(typeOf(d, "gj")).toBe("multi_house_2");
    const ps = d.rows!.houses.find((r) => r.houseId === "ps")!;
    expect(ps.regulated?.isRegulated).toBe(true); // 조정대상지역이지만
    expect(ps.stage).toBe("self_low_price"); // 1호(읍 · 2억)로 배제
    expect(d.rows!.houses.find((r) => r.houseId === "gn")!.stage).toBe("not_regulated");
    const old = await judge(form({ regionCode: C.GWACHEON, price: "200000000" }, rows(C.GWANGJU_OLD)));
    expect(typeOf(old, "gj")).toBe("multi_house_2");
  });

  it("[MH-4] 강남 1억·수성·해운대·분당 각 2억 — 양도일마다 조정대상지역이 다르다", async () => {
    const rows: Row[] = [
      { id: "ss", regionCode: C.SUSEONG, officialPrice: "200000000", region: "non_capital" },
      { id: "hd", regionCode: C.HAEUNDAE, officialPrice: "200000000", region: "non_capital" },
      { id: "bd", regionCode: C.BUNDANG, officialPrice: "200000000" },
    ];
    const at = (td: string) => judge(form({ regionCode: C.GANGNAM, price: "100000000" }, rows, { transferDate: td }));
    const d21 = await at("2021-06-01");
    expect([d21.headline!.result.surchargeType, typeOf(d21, "ss"), typeOf(d21, "hd"), typeOf(d21, "bd")]).toEqual(
      Array(4).fill("multi_house_3plus"),
    );
    const d20 = await at("2020-06-01");
    expect([typeOf(d20, "ss"), typeOf(d20, "hd")]).toEqual(["none", "none"]);
    const d19 = await at("2019-06-01");
    expect(typeOf(d19, "ss")).toBe("none");
    expect(typeOf(d19, "hd")).toBe("multi_house_3plus");
  });

  it("[MH-5] 강남 1억·광명 입주권 2억·해운대·구미 2억 → 주택+권리 3 · 강남·해운대 중과 · 입주권 행 산입 · 구미 비조정", async () => {
    const d = await judge(
      form(
        { regionCode: C.GANGNAM, price: "100000000" },
        [
          { id: "hd", regionCode: C.HAEUNDAE, officialPrice: "200000000", region: "non_capital" },
          { id: "gm", regionCode: C.GUMI, officialPrice: "200000000", region: "non_capital" },
        ],
        {
          presaleRights: [
            { id: "r1", type: "redevelopment_right", acquisitionDate: "2015-01-01", region: "capital", regionCode: C.GWANGMYEONG, rightValue: "200000000" },
          ],
        },
      ),
    );
    expect(d.headline!.result.effectiveHouseCount).toBe(3);
    expect(d.headline!.result.surchargeType).toBe("multi_house_3plus");
    expect(typeOf(d, "hd")).toBe("multi_house_3plus");
    expect(d.rows!.houses.find((r) => r.houseId === "gm")!.stage).toBe("not_regulated");
    expect(d.rows!.rights).toEqual([{ rightId: "r1", type: "redevelopment_right", countReason: "counted", spouseSubtracted: false }]);
  });

  it("[MH-5 입주권 양도] 양도 대상이 조합원입주권이면 §104⑦ 주택 양도가 아니라 판정 범위 밖(중과 없음)", async () => {
    const d = await judge(
      form({ regionCode: C.GWANGMYEONG, price: "200000000", assetKind: "right_to_move_in" }, [
        { id: "gnm", regionCode: C.GANGNAM, officialPrice: "100000000" },
        { id: "hd", regionCode: C.HAEUNDAE, officialPrice: "200000000", region: "non_capital" },
      ]),
    );
    expect(d.scope).toEqual({ supported: false, reason: "non_housing_sale" });
    expect(d.headline).toBeUndefined();
    expect(d.exemption.judgment).toBeDefined(); // 비과세 요약은 그대로 싣는다
  });

  it("[MH-5 후속] 입주권을 먼저 판 뒤 강남 1억 + 해운대 → 2주택 · 9호(양도 당시 기준시가 1억 이하) 배제", async () => {
    const d = await judge(
      form({ regionCode: C.GANGNAM, price: "100000000" }, [{ id: "hd", regionCode: C.HAEUNDAE, officialPrice: "200000000", region: "non_capital" }]),
    );
    expect(d.headline!.decisionStage).toBe("excluded");
    expect(d.headline!.result.exclusionReasons.map((e) => e.type)).toEqual(["low_price_two_house"]);
  });

  // MHS2612-MS-05 (P-07-f) — MH-5 후속의 짝: 같은 시료(강남 1억 + 해운대)에 양도 주택 정비구역·사업시행구역 답을 더한다.
  //   종전에는 양도 행에 이 사실을 실을 칸이 없어 「예」여도 9호로 배제했다(칸 없음 = 「정비구역 아님」).
  it("[MH-5 정비구역 · MS-05] 양도 강남 1억 + 해운대 — 「예」면 9호 불성립(중과) · 「아니오」면 배제 · 「모름」이면 중과 + 확인 필요 경고", async () => {
    const base = () =>
      form({ regionCode: C.GANGNAM, price: "100000000" }, [{ id: "hd", regionCode: C.HAEUNDAE, officialPrice: "200000000", region: "non_capital" }]);
    const withAnswer = (a: "yes" | "no" | "unknown") => ({ ...base(), sellingHouseExclusion: { redevelopmentZoneAnswer: a } }) as OneHouseJudgmentFormData;
    const yes = await judge(withAnswer("yes"));
    expect(yes.headline!.decisionStage).toBe("surcharged");
    expect(yes.headline!.result.exclusionReasons).toEqual([]);
    const no = await judge(withAnswer("no"));
    expect(no.headline!.result.exclusionReasons.map((e) => e.type)).toEqual(["low_price_two_house"]);
    const unknown = await judge(withAnswer("unknown"));
    expect(unknown.headline!.result.exclusionReasons).toEqual([]);
    expect(unknown.headline!.result.warnings.filter((w) => w.includes("정비구역·사업시행구역에 소재하는지 확인되지 않아"))).toHaveLength(1);
  });
});

describe("MH-B 경계", () => {
  const twoRegulated = (td: string, acq = "2015-01-01") =>
    form({ regionCode: C.GANGNAM, price: "500000000", acquisitionDate: acq }, [{ id: "sc", regionCode: C.SEOCHO, officialPrice: "500000000" }], {
      transferDate: td,
    });

  it("[MH-B1] 2018-03-31 판정 범위 밖 / 2018-04-01 가산율 +10%p", async () => {
    expect((await judge(twoRegulated("2018-03-31"))).scope).toEqual({ supported: false, reason: "before_2018_04_01" });
    const d = await judge(twoRegulated("2018-04-01"));
    expect(d.scope).toEqual({ supported: true });
    expect(d.rateImpact!.addonRate).toBe(0.1);
  });

  it("[MH-B2] 2021-05-31 +10%p → 2021-06-01 +20%p", async () => {
    expect((await judge(twoRegulated("2021-05-31"))).rateImpact!.addonRate).toBe(0.1);
    expect((await judge(twoRegulated("2021-06-01"))).rateImpact!.addonRate).toBe(0.2);
  });

  it("[MH-B3] 한시 유예 창 2022-05-10 ~ 2026-05-09", async () => {
    const stage = async (td: string) => (await judge(twoRegulated(td))).headline!.decisionStage;
    expect(await stage("2022-05-09")).toBe("surcharged");
    expect(await stage("2022-05-10")).toBe("suspended");
    expect(await stage("2026-05-09")).toBe("suspended");
    expect(await stage("2026-05-10")).toBe("surcharged");
    const s = await judge(twoRegulated("2024-03-01"));
    expect(s.rateImpact).toMatchObject({ isSurchargeCase: true, isRateSurchargeApplied: false, lthdExcluded: false, suspension: { basis: "a" } });
  });

  it("[MH-B4] 위기 취득(2009.3.16.~2012.12.31.) — 세율 축만 빠지고 장특 배제는 남는다", async () => {
    const d = await judge(twoRegulated("2021-06-01", "2010-06-01"));
    expect(d.rateImpact).toMatchObject({
      isSurchargeCase: true,
      isRateSurchargeApplied: false,
      addonRate: null,
      lthdExcluded: true,
      rateSurchargeStatutoryExcluded: true,
    });
    // MHS2612-MS-30 — 결론 카드·표 ⑤ 라벨은 설명문 결론 verdict와 같은 문구다(「세율 가산 없음」)
    expect(rowConclusionLabel(d.headline!.result)).toBe(d.headline!.narrative.steps.at(-1)!.verdict);
    expect(rowConclusionLabel(d.headline!.result)).toBe("2주택 중과 대상 — 세율 가산 없음");
  });

  it("[MH-B5] 양도일에 취득한 행은 양도일 현재 보유가 아니다 — 행에 없고 주택 수에 들지 않는다", async () => {
    const d = await judge(
      form({ regionCode: C.GANGNAM, price: "500000000" }, [{ id: "sc", regionCode: C.SEOCHO, officialPrice: "500000000", acquisitionDate: TD }]),
    );
    expect(d.rows!.houses.map((r) => r.houseId)).toEqual(["selling"]);
    expect(d.headline!.result.effectiveHouseCount).toBe(1);
  });

  it("[MH-B6] 명부가 비어도 양도 주택 행을 싣는다 — 정밀 판정 1주택 이하", async () => {
    const d = await judge(form({ regionCode: C.GANGNAM, price: "500000000" }, []));
    expect(d.scope).toEqual({ supported: true });
    expect(d.headline!.decisionStage).toBe("one_house_or_less");
    expect(d.headline!.narrative.steps[0].verdict).toBe("조정대상지역");
  });
});

// MHS2612-MS-68 — 한시 유예 나·다목 메뉴 경로 현재 동작 고정(코드 변경 0 · 같은 게이트·문장을 고치는 PR의 안전망).
// 기한 2026-08-03 = 4개월 만료일 2026-08-01(토요일)의 다음 영업일 처리(E-11 기존 규약)를 전제로 한 값.
describe("MH-G 한시 유예 나·다목 (MHS2612-MS-68)", () => {
  const grace = (gracePeriod?: Record<string, unknown>) =>
    ({
      ...form({ regionCode: C.GANGNAM, price: "500000000" }, [{ id: "sc", regionCode: C.SEOCHO, officialPrice: "500000000" }], {
        transferDate: "2026-08-01",
      }),
      ...(gracePeriod ? { gracePeriod } : {}),
    }) as OneHouseJudgmentFormData;
  const da = { contractDate: "2026-04-01", isLandPermitTarget: false, depositReceiptConfirmed: true };
  const na = {
    contractDate: "2026-04-10",
    isLandPermitTarget: true,
    permitApplicationDate: "2026-04-01",
    permitGranted: true,
    depositReceiptConfirmed: true,
  };
  const suspensionBasis = (d: MultiHouseSurchargeJudgmentResponse) =>
    (d.headline!.narrative.steps.find((st) => st.id === "suspension") as { basis?: string[] } | undefined)?.basis ?? [];

  it("[MH-G1] 다목 — ④ 실림 · suspended · 기한 2026-08-03", async () => {
    const f = grace(da);
    expect(buildMultiHouseSurchargeApiBody(f).property.gracePeriod).toBeTruthy();
    const d = await judge(f);
    expect(d.headline!.decisionStage).toBe("suspended");
    expect(d.rateImpact!.suspension).toEqual({ basis: "da", deadline: "2026-08-03" });
    expect(suspensionBasis(d)).toEqual(["소득세법 시행령 §167의10①12의2 다목"]);
  });

  it("[MH-G2] 나목 — suspended · 기한 2026-08-10", async () => {
    const d = await judge(grace(na));
    expect(d.headline!.decisionStage).toBe("suspended");
    expect(d.rateImpact!.suspension).toEqual({ basis: "na", deadline: "2026-08-10" });
    expect(suspensionBasis(d)).toEqual(["소득세법 시행령 §167의10①12의2 나목"]);
  });

  it("[MH-G3] 음성 짝 — gracePeriod 없음 → 중과 +20%p · 유예 없음", async () => {
    const d = await judge(grace());
    expect(d.headline!.decisionStage).toBe("surcharged");
    expect(d.rateImpact!.addonRate).toBe(0.2);
    expect(d.rateImpact!.suspension ?? null).toBeNull();
  });

  it("[MH-G4] 다목 · 계약금 미확인 → 중과", async () => {
    const d = await judge(grace({ ...da, depositReceiptConfirmed: false }));
    expect(d.headline!.decisionStage).toBe("surcharged");
  });
});

describe("MH-P parity", () => {
  const cases: Array<[string, () => OneHouseJudgmentFormData]> = [
    ["2주택 중과", () => form({ regionCode: C.GANGNAM, price: "500000000" }, [{ id: "sc", regionCode: C.SEOCHO, officialPrice: "500000000" }])],
    ["명부 없음", () => form({ regionCode: C.GANGNAM, price: "500000000" }, [])],
    [
      "3주택 + 지방 저가",
      () =>
        form({ regionCode: C.GANGNAM, price: "500000000" }, [
          { id: "sc", regionCode: C.SEOCHO, officialPrice: "500000000" },
          { id: "as", regionCode: C.ASAN, officialPrice: "200000000", region: "non_capital" },
        ]),
    ],
  ];

  it.each(cases)("[MH-P1] %s — 비과세 요약 = 1주택 route 응답", async (_name, mk) => {
    const f = mk();
    const s = await judge(f);
    const o = await post(oneHousePOST, "/api/calc/one-house-exemption", buildOneHouseExemptionApiBody(f));
    expect(o.status).toBe(200);
    expect(s.exemption).toEqual(o.json.data);
  });

  it.each(cases)("[MH-P2] %s — headline = 계산기(calculateTransferTax)의 중과 판정", async (_name, mk) => {
    const f = mk();
    const s = await judge(f);
    const { engineInput } = buildJudgmentEngineInput(propertySchema.parse(buildMultiHouseSurchargeApiBody(f).property));
    const calc = calculateTransferTax(engineInput, loadFallbackTransferRates(engineInput.transferDate)).multiHouseSurchargeEvaluation!;
    expect(s.headline!.result.surchargeType).toBe(calc.surchargeType);
    expect(s.headline!.result.effectiveHouseCount).toBe(calc.effectiveHouseCount);
    expect(s.headline!.result.exclusionReasons.map((e) => e.type)).toEqual(calc.exclusionReasons.map((e) => e.type));
  });

  // MHS2612-MS-69(안전망 확장) — isSurchargeSuspended도 비교한다. 같은 칸을 단언해 둔 시료는 위 cases 3건이다.
  it.each(cases)("[MH-P2] %s — isSurchargeSuspended도 계산기와 같다", async (_name, mk) => {
    const f = mk();
    const s = await judge(f);
    const { engineInput } = buildJudgmentEngineInput(propertySchema.parse(buildMultiHouseSurchargeApiBody(f).property));
    const calc = calculateTransferTax(engineInput, loadFallbackTransferRates(engineInput.transferDate)).multiHouseSurchargeEvaluation!;
    expect(s.headline!.result.isSurchargeSuspended).toBe(calc.isSurchargeSuspended);
  });

  it("[MH-P4] 양도 주택 문화유산 선언 — 중과 본문은 배제(cultural_heritage), 1주택 본문은 싣지 않아 3주택 이상 중과", async () => {
    const f = {
      ...form({ regionCode: C.GANGNAM, price: "500000000" }, [
        { id: "sc", regionCode: C.SEOCHO, officialPrice: "500000000" },
        { id: "gn2", regionCode: C.GANGNAM, officialPrice: "500000000" },
      ]),
      sellingHouseExclusion: { isCulturalHeritage: true },
    } as OneHouseJudgmentFormData;
    const s = await judge(f);
    expect(s.headline!.result.surchargeType).toBe("none");
    expect(s.headline!.result.exclusionReasons.map((e) => e.type)).toContain("cultural_heritage");
    // 같은 폼의 1주택 본문으로는 같은 판정이 중과 — 배선 차이가 결론을 가른다(구별력)
    const { engineInput } = buildJudgmentEngineInput(propertySchema.parse(buildOneHouseExemptionApiBody(f)));
    const calc = calculateTransferTax(engineInput, loadFallbackTransferRates(engineInput.transferDate)).multiHouseSurchargeEvaluation!;
    expect(calc.surchargeType).toBe("multi_house_3plus");
  });
});

// 주의: MH-L1·L2의 3주택 중과는 명부 두 행에 2호 등록 사실이 없어 「모름 = 불성립」으로 3주택 중과가 된 시료다 — 같은 입력에 등록 사실(등록·사업자등록일 등)을 더하면 영 §167의3①10호로 중과 배제(77,935,000 · 장특 400,000,000, 실측)로 갈린다. 카드 사실의 중과 주택 집합 반영은 MS-12·MS-19 축(P-05-b)에서 다시 잰다 — 그때 값이 뒤집혀도 이 게이트(장특 = isSurchargeCase)의 회귀가 아니다.
// MHS2612-MS-18 — 메뉴 A1 불변식: 같은 응답에서 세율 영향 카드가 「장특 배제」면 ⑤ 시뮬레이션(계산기 엔진)도 장특 0이다.
describe("MH-L ⑳ A 장특 배제 — 세율 영향 카드 ↔ 시뮬레이션 (MHS2612-MS-18)", () => {
  const unit = {
    unitId: "u",
    businessRegistrationDate: "2019-03-01",
    rentalRegistrationDate: "2019-03-01",
    rentalRegisteredDate: "2019-03-01",
    rentalCategory: "long_general",
    rentalAcquisitionType: "purchase",
    isApartment: false,
    region: "seoul-metro",
    standardPriceAtRentalStart: "250000000",
    acquisitionOfficialPrice: "250000000",
    isNationalSizeHousing: true,
    hasMinimum2Units: true,
    rentalMonths: "90",
    requirementsConfirmed: true,
  };
  const rentalRow = (id: string) => ({
    id, region: "capital", regionCode: C.GANGNAM, acquisitionDate: "2016-01-01", officialPrice: "300000000",
    isLongTermRental: true, isApartment: false, acquisitionOrigin: "general",
    rentalType: "A", rentalStartOfficialPrice: "300000000", // SR1225-12 — 유형 필수(결과 불변 유형)
  });
  const cardForm = (transferDate: string, acquisitionDate = "2015-01-01") =>
    buildCaseForm({
      id: "ms18", docNo: "", docDate: "", basis: "current", today: "2026-10-23", summary: "", bucket: "match",
      form: {
        transferDate,
        contractTotalPrice: "1500000000",
        isOneHousehold: true,
        houses: [rentalRow("r1"), rentalRow("r2")],
        asset: {
          assetKind: "housing", acquisitionDate, regionCode: C.GANGNAM, standardPriceAtTransfer: "500000000",
          residenceInputMode: "direct", residencePeriodMonthsAsset: "48",
          rentalHousingException: { applyException: true, scenario: "A", rentalUnits: [{ ...unit, unitId: "u1" }, { ...unit, unitId: "u2" }], priorRentalExemptionHistory: "none" },
        },
      },
    } as unknown as RulingCase);
  const sim = { acquisitionPrice: 500_000_000, expenses: 0 };
  async function menuWithSim(f: OneHouseJudgmentFormData): Promise<MultiHouseSurchargeJudgmentResponse> {
    const r = await post(surchargePOST, "/api/calc/multi-house-surcharge-judgment", { ...buildMultiHouseSurchargeApiBody(f), simulation: sim });
    expect(r.status, JSON.stringify(r.json?.error)).toBe(200);
    return r.json.data;
  }

  it("[MH-L1] A1 2020-08-03 · 명부 장기임대 2행 + ⑳ A → lthdExcluded=true ↔ 시뮬레이션 장특 0", async () => {
    const d = await menuWithSim(cardForm("2020-08-03"));
    expect(d.rateImpact!.lthdExcluded).toBe(true);
    expect(d.simulation?.status).toBe("computed");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((d.simulation as any).withSurcharge.longTermHoldingDeduction).toBe(0);
  });

  it("[MH-L2] A3 취득 2010-06-01(위기 취득) → lthdExcluded=true · 가산율 없음 ↔ 시뮬레이션 장특 0", async () => {
    const d = await menuWithSim(cardForm("2020-08-03", "2010-06-01"));
    expect(d.rateImpact!.lthdExcluded).toBe(true);
    expect(d.rateImpact!.addonRate ?? null).toBeNull();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((d.simulation as any).withSurcharge.longTermHoldingDeduction).toBe(0);
  });

  it("[MH-L3] 음성 짝 2026-07-01 → lthdExcluded=false ↔ 시뮬레이션 장특 > 0", async () => {
    const d = await menuWithSim(cardForm("2026-07-01"));
    expect(d.rateImpact!.lthdExcluded).toBe(false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((d.simulation as any).withSurcharge.longTermHoldingDeduction).toBeGreaterThan(0);
  });
});

// MHS2612-MS-72 · MS-14 · MS-40 · MS-55 — 혼인 배우자 차감(§167의3⑨·§167의4⑤) 메뉴 route 왕복.
// 폼 → ④ → ⑫ → ⑭ → 엔진. 양도 주택 행에는 ④가 `mergeOrigin`을 싣지 않는다(양도 주택은 늘 양도자 쪽).
describe("MH-M 혼인 배우자 차감 (MHS2612-MS-72)", () => {
  const countStep = (d: MultiHouseSurchargeJudgmentResponse) =>
    d.headline!.narrative.steps.find((st) => st.id === "count") as {
      sentences: string[];
      houseNotes: Array<{ houseId: string; text: string }>;
      basis: string[];
    };
  const BASIS_9 = "소득세법 시행령 §167의3⑨";
  const BASIS_5 = "소득세법 시행령 §167의4⑤";
  const selling = { regionCode: C.GANGNAM, price: "500000000" };
  const sp = (id: string, acquisitionDate: string, extra: Record<string, unknown> = {}) => ({
    id, regionCode: C.GANGNAM, officialPrice: "500000000", acquisitionDate, mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", ...extra,
  });

  it("[MH-M1] 주택 3(배우자 보유 h2) — count 2 · 행 h2 spouse_marriage_subtraction · count 단계 houseNotes ⑨ · basis ⑨", async () => {
    const d = await judge(
      form(selling, [
        { id: "h1", regionCode: C.SEOCHO, officialPrice: "500000000", mergeOrigin: "seller_side" },
        sp("h2", "2015-01-01"),
      ], { marriageDate: "2020-01-01", marriageNewAcquisition: "no" /* MHS2612-MS-15 */ }),
    );
    expect(d.headline!.result.effectiveHouseCount).toBe(2);
    expect(d.headline!.result.surchargeType).toBe("multi_house_2");
    expect(d.rows!.houses.find((r) => r.houseId === "h2")!.countExclusion?.reason).toBe("spouse_marriage_subtraction");
    expect(countStep(d).houseNotes).toEqual([{ houseId: "h2", text: `혼인일(2020-01-01) 5년내 배우자 보유 주택 차감 (${BASIS_9})` }]);
    expect(countStep(d).basis).toContain(BASIS_9);
    expect(countStep(d).basis).not.toContain(BASIS_5);
  });

  it("[MH-M2] 주택 2 + 입주권 1(배우자 보유) — count 2 · 권리 spouseSubtracted · 문장 · basis ⑤ 추가(MS-40)", async () => {
    const d = await judge(
      form(selling, [{ id: "h1", regionCode: C.SEOCHO, officialPrice: "500000000", mergeOrigin: "seller_side" }], {
        marriageDate: "2020-01-01",
        marriageNewAcquisition: "no", // MHS2612-MS-15
        presaleRights: [
          { id: "r1", type: "redevelopment_right", acquisitionDate: "2018-01-01", region: "capital", regionCode: C.GANGNAM, rightValue: "900000000", spouseHeldAtTransfer: "yes" },
        ],
      }),
    );
    expect(d.headline!.result.effectiveHouseCount).toBe(2);
    expect(d.headline!.result.surchargeType).toBe("multi_house_2");
    expect(d.rows!.rights).toEqual([{ rightId: "r1", type: "redevelopment_right", countReason: "counted", spouseSubtracted: true }]);
    expect(countStep(d).sentences).toContain("혼인한 날부터 5년 안의 양도라 배우자가 보유한 조합원입주권·분양권 1개를 뺐습니다.");
    expect(countStep(d).basis).toEqual(["소득세법 시행령 §167의3", BASIS_5]);
  });

  // S01 — 양도 주택 출처: ④가 양도 행에 mergeOrigin을 싣지 않아도 양도 주택은 혼인일 현재 세대에 센다.
  const doubleMerge = { marriageDate: "2018-01-01", marriageNewAcquisition: "no", /* MHS2612-MS-15 */ parentalCareMergeDate: "2019-01-01", parentalCareParentAge: "over_60" };

  it("[MH-M3 S01-A] 혼인 먼저 이중 합가(혼인일 현재 3) — count 2 · multi_house_2 · b1·b2 차감 유지", async () => {
    const d = await judge(
      form(selling, [
        sp("b1", "2013-01-01"),
        sp("b2", "2014-01-01"),
        { id: "p", regionCode: C.GANGNAM, officialPrice: "500000000", acquisitionDate: "2010-01-01", mergeOrigin: "second_merge_side" },
      ], doubleMerge),
    );
    expect(d.headline!.result.effectiveHouseCount).toBe(2);
    expect(d.headline!.result.surchargeType).toBe("multi_house_2");
    expect(d.headline!.result.excludedHouses.map((e) => e.houseId)).toEqual(["b1", "b2"]);
    expect(d.headline!.result.marriageSubtractionStatus).toMatchObject({ state: "open", path: "house_only" });
  });

  it("[MH-M4 S01-G1] 혼인 먼저 이중 합가(혼인일 현재 2) — 차감 없음 · count 3 · multi_house_3plus (MS-14)", async () => {
    const d = await judge(
      form(selling, [
        sp("b", "2013-01-01"),
        { id: "p", regionCode: C.GANGNAM, officialPrice: "500000000", acquisitionDate: "2010-01-01", mergeOrigin: "second_merge_side" },
      ], doubleMerge),
    );
    expect(d.headline!.result.effectiveHouseCount).toBe(3);
    expect(d.headline!.result.surchargeType).toBe("multi_house_3plus");
    expect(d.headline!.result.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["marriage_date_count_under_3"], marriageDateCount: 2 });
    expect(countStep(d).sentences.some((t) => t.includes("혼인한 날 현재 1세대 주택 수가 2이라"))).toBe(true);
  });

  it("[MH-M5 S01-G4] 합가 전 보유자 빈 값(직접 API) — origin_unknown · 차감 없음 · N2 확인 필요", async () => {
    const d = await judge(
      form(selling, [
        sp("b", "2013-01-01"),
        { id: "p", regionCode: C.GANGNAM, officialPrice: "500000000", acquisitionDate: "2010-01-01" },
      ], doubleMerge),
    );
    expect(d.headline!.result.surchargeType).toBe("multi_house_3plus");
    expect(d.headline!.result.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["origin_unknown"], originUnknownIds: ["p"] });
    expect(d.headline!.result.warnings.some((w) => w.includes("혼인 전 보유자를 고르지 않은 주택"))).toBe(true);
  });

  it("[MH-M6 MS-55] 혼인 5년 경과 — five_years_elapsed 사유 문장 · 고정 문구 없음", async () => {
    const d = await judge(
      form(selling, [sp("b1", "2013-01-01"), sp("b2", "2014-01-01")], { marriageDate: "2015-06-01", marriageNewAcquisition: "no" /* MHS2612-MS-15 */ }),
    );
    expect(d.headline!.result.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["five_years_elapsed"] });
    expect(countStep(d).sentences).toContain(`혼인한 날부터 5년이 지난 양도라 ${BASIS_9}를 적용하지 않았습니다.`);
    expect(d.headline!.result.warnings.some((w) => w.includes("응답을 따릅니다"))).toBe(false);
  });

  // P-02-V18 — 표 ⑤ 간이 판정의 숨은 질문 값. 양도 주택이 비조정이라 질문이 숨어도 조정지역 행은 남은 값으로 판정된다(#47과 같은 한계 — 기록).
  it("[MH-M7 V18] 비조정 양도 주택 + 조정지역 명부 행 — headline 비중과 · 조정지역 행 판정 기록", async () => {
    const d = await judge(
      form({ regionCode: C.GANGNEUNG, price: "500000000" }, [
        { id: "a2", regionCode: C.GANGNAM, officialPrice: "500000000", mergeOrigin: "seller_side" },
        sp("b", "2013-01-01"),
      ], { marriageDate: "2020-01-01", marriageNewAcquisition: "no" }),
    );
    // MHS2612-MS-14 — 현재 동작 기록: headline은 비조정이라 중과 없음. 조정지역 행 a2는 숨은 질문의 남은 값(b 「예」)으로 b를 차감해 2주택 중과다.
    expect(d.headline!.result.surchargeType).toBe("none");
    expect(typeOf(d, "a2")).toBe("multi_house_2");
    expect(d.rows!.houses.find((r) => r.houseId === "a2")!.result.effectiveHouseCount).toBe(2);
    expect(typeOf(d, "b")).toBe("multi_house_3plus");
    // MHS2612-MS-36 V18(사용자 결정 (나)) — 결론은 그대로 두고 숨은 응답으로 뺀 행에 확인 필요(S9)를 단다. 응답이 없는 b 행에는 없다.
    expect(d.rows!.houses.find((r) => r.houseId === "a2")!.sensitivity.map((s) => s.id)).toContain("S9");
    expect(d.rows!.houses.find((r) => r.houseId === "b")!.sensitivity.map((s) => s.id)).not.toContain("S9");
  });

  it("[MH-M9 p02sync-02 C] 배우자 쪽 c1·c2 미응답 + 새 칸 미응답 — 차감 없음 · headline 결합 확인 필요 문구(MHS2612-MS-15)", async () => {
    const d = await judge(
      form(selling, [
        sp("c1", "2013-01-01", { spouseHeldAtTransfer: undefined }),
        sp("c2", "2014-01-01", { spouseHeldAtTransfer: undefined }),
      ], { marriageDate: "2019-06-01" }),
    );
    expect(d.headline!.result.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["new_acquisition_unanswered"] });
    expect(d.headline!.result.warnings.filter((w) => w.includes("다음 사실이 확인되지 않아(미응답 또는 모름)")).length).toBeGreaterThanOrEqual(1);
  });

  it("[MH-M8 G-13] 단서 닫힘 + 혼인일 현재 2 — 설명문 count 단계에 사유 문장 2건", async () => {
    const d = await judge(
      form(selling, [
        sp("b", "2013-01-01"),
        { id: "n", regionCode: C.GANGNAM, officialPrice: "500000000", acquisitionDate: "2020-01-01", mergeOrigin: "seller_side" },
      ], { marriageDate: "2019-06-01", marriageNewAcquisition: "no" }),
    );
    expect(d.headline!.result.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["marriage_date_count_under_3", "new_acquisition_in_roster"] });
    const sentences = countStep(d).sentences;
    expect(sentences).toContain(`혼인한 날 현재 1세대 주택 수가 2이라 ${BASIS_9}를 적용하지 않았습니다.`);
    expect(sentences).toContain(`혼인 뒤 주택(취득일 2020-01-01)을 새로 취득해 ${BASIS_9} 단서에 따라 배우자 보유 주택 수를 빼지 않았습니다.`);
  });
});

// MHS2612-MS-03 · MS-19 — 0061 합가 × ⑳ 상대 쪽 카드만: 메뉴 headline이 계산기·같은 응답의 시뮬레이션과 같은 입력(carveout 적용)으로 판정한다.
// 시료: E0061(동거봉양 합가 2023-06-28 · 상대 쪽 일반 1채 + 임대 카드 1호)을 강남 · 2026-06-01 · 거주 0 · 상대 쪽 4억 아파트로 바꾼 것.
describe("MH-P2 0061 — 합가 × ⑳ 상대 쪽 카드만 (MHS2612-MS-03)", () => {
  const E = JSON.parse(fs.readFileSync("__tests__/calc/one-house-rulings/cases/E0061.json", "utf8"));
  const E0061 = (Array.isArray(E) ? E[0] : E) as RulingCase;
  const P4 = { region: "capital", regionCode: C.GANGNAM, officialPrice: "400000000", isApartment: true };
  const SIM = { acquisitionPrice: 500_000_000, expenses: 0 };
  const judgeSim = async (f: OneHouseJudgmentFormData) => {
    const r = await post(surchargePOST, "/api/calc/multi-house-surcharge-judgment", { ...buildMultiHouseSurchargeApiBody(f), simulation: SIM });
    expect(r.status, JSON.stringify(r.json?.error)).toBe(200);
    return r.json.data as MultiHouseSurchargeJudgmentResponse;
  };
  const mk = (mode: "card" | "roster" | "undeclared", over: Record<string, unknown> = {}, residenceMonths = "0"): OneHouseJudgmentFormData => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 평가셋 폼을 깊이 복제해 칸만 바꾼다
    const c: any = JSON.parse(JSON.stringify(E0061));
    c.form.transferDate = "2026-06-01";
    c.form.contractTotalPrice = "1500000000";
    c.form.asset.regionCode = C.GANGNAM;
    c.form.asset.standardPriceAtTransfer = "2000000000";
    c.form.asset.residencePeriodMonthsAsset = residenceMonths;
    c.form.houses = [{ id: "a", acquisitionDate: "2018-09-27", mergeOrigin: "counterpart_side", ...P4 }];
    if (mode === "roster") {
      c.form.houses.push({ id: "b", acquisitionDate: "2018-09-27", mergeOrigin: "counterpart_side", isLongTermRental: true, rentalType: "A", rentalStartOfficialPrice: "300000000", ...P4 });
      c.form.asset.rentalHousingException.rentalUnits = [];
    }
    if (mode === "undeclared") c.form.asset.rentalHousingException = { applyException: false };
    Object.assign(c.form, over);
    return buildCaseForm(c as RulingCase);
  };
  const calcOf = (f: OneHouseJudgmentFormData) => {
    const { engineInput } = buildJudgmentEngineInput(propertySchema.parse(buildMultiHouseSurchargeApiBody(f).property));
    return calculateTransferTax(engineInput, loadFallbackTransferRates(engineInput.transferDate)).multiHouseSurchargeEvaluation!;
  };

  it.each([
    ["S1 카드만", "card", { effective: 3, type: "multi_house_3plus" }],
    ["S2 명부 행", "roster", { effective: 3, type: "multi_house_3plus" }],
    ["S0 ⑳ 미선언 대조", "undeclared", { effective: 2, type: "multi_house_2" }],
  ] as const)("[MH-P2] %s — headline = 계산기(주택 수·유형·유예·배제 사유)", async (_n, mode, want) => {
    const f = mk(mode);
    const s = await judge(f);
    const calc = calcOf(f);
    expect(s.headline!.result).toMatchObject({ effectiveHouseCount: want.effective, surchargeType: want.type });
    expect(s.headline!.result.surchargeType).toBe(calc.surchargeType);
    expect(s.headline!.result.effectiveHouseCount).toBe(calc.effectiveHouseCount);
    expect(s.headline!.result.isSurchargeSuspended).toBe(calc.isSurchargeSuspended);
    expect(s.headline!.result.exclusionReasons.map((e) => e.type)).toEqual(calc.exclusionReasons.map((e) => e.type));
    // MS-03 carveout 되돌림 감지 — 주택 수·유형은 R2가 같은 카드 행을 더해 같지만, carveout이 없으면 합가 특례 불성립 경고가 headline에만 더 실린다.
    expect(s.headline!.result.warnings).toEqual(calc.warnings);
  });

  it("S1 카드만 = 명부 행 — 메뉴 headline의 주택 수·유형이 같다(경고 비교는 위 [MH-P2] 단언이 맡는다)", async () => {
    const card = (await judge(mk("card"))).headline!.result;
    const roster = (await judge(mk("roster"))).headline!.result;
    expect([card.effectiveHouseCount, card.surchargeType]).toEqual([roster.effectiveHouseCount, roster.surchargeType]);
    expect(card.cardRentalHouseIds).toEqual(["임대주택 1호"]);
    expect(roster.cardRentalHouseIds).toBeUndefined();
  });

  it("MS-45 설명문 — 카드 임대 호를 「집합에 넣어 판정」했다는 문장이 ③ 단계에 있다(「셌습니다」가 아니다) · 명부 행·미선언에는 없다", async () => {
    const sentenceOf = async (mode: "card" | "roster" | "undeclared") =>
      ((await judge(mk(mode))).headline!.narrative.steps.find((st) => st.id === "count") as { sentences: string[] }).sentences.join("\n");
    const card = await sentenceOf("card");
    expect(card).toContain("장기임대주택 카드에 입력한 임대주택 1호도 중과 판정 주택 집합에 넣어 판정했습니다");
    expect(card).toContain("소득세법 시행령 §155⑳");
    expect(card).not.toContain("셌습니다");
    expect(await sentenceOf("roster")).not.toContain("장기임대주택 카드");
    expect(await sentenceOf("undeclared")).not.toContain("장기임대주택 카드");
  });

  it("S1 가산세율 불변식 — 같은 응답에서 세율 영향 카드의 가산세율 유무 = 시뮬레이션의 중과세율 유무 · 장특 배제 ↔ 공제 0", async () => {
    const d = await judgeSim(mk("card"));
    const sim = d.simulation as { status: string; withSurcharge: { surchargeRate: number | null; longTermHoldingDeduction: number } };
    expect(sim.status).toBe("computed");
    expect(d.rateImpact!.addonRate).toBe(0.3);
    expect(d.rateImpact!.addonRate === null).toBe(sim.withSurcharge.surchargeRate === null);
    expect(d.rateImpact!.lthdExcluded).toBe(true);
    expect(sim.withSurcharge.longTermHoldingDeduction).toBe(0);
  });
  it("S1 §154① 충족(거주 24개월)이어도 같은 응답에서 headline 배제(parental_care_merge)와 시뮬레이션의 중과세율 없음이 맞는다", async () => {
    const d = await judgeSim(mk("card", {}, "24"));
    const sim = d.simulation as { status: string; withSurcharge: { surchargeRate: number | null } };
    expect(d.headline!.result.exclusionReasons.map((e) => e.type)).toContain("parental_care_merge");
    expect(d.headline!.result.effectiveHouseCount).toBe(3);
    expect(d.rateImpact!.addonRate === null).toBe(sim.withSurcharge.surchargeRate === null);
    expect(sim.withSurcharge.surchargeRate).toBeNull();
  });
});

// MHS2612-MS-43 (Q-4) — 「1세대 아님」: 결론(중과)은 그대로이고, 1세대로 판정하면 배제되는 입력이면 그 배제 사유를 설명문에 적는다. S1 민감도는 1세대일 때만.
describe("MH-Q4 1세대 아님 (MS-43)", () => {
  const PREFIX = "1세대가 아니라고 선택해 적용하지 않은 중과 배제:";
  const sell = { regionCode: C.GANGNAM, price: "900000000" };
  const exclusionSentences = (d: MultiHouseSurchargeJudgmentResponse) =>
    (d.headline!.narrative.steps.find((st) => st.id === "exclusion") as { sentences: string[] }).sentences;
  const rowIds = (d: MultiHouseSurchargeJudgmentResponse, id: string) => d.rows!.houses.find((r) => r.houseId === id)!.sensitivity.map((x) => x.id);
  const two = [{ id: "h1", regionCode: C.SEOCHO, officialPrice: "800000000", acquisitionDate: "2025-12-01", acquisitionOrigin: "general" }];
  const three = [
    { id: "h1", regionCode: C.SEOCHO, officialPrice: "800000000", acquisitionDate: "2016-01-01", acquisitionOrigin: "general" },
    { id: "h2", regionCode: C.SEOCHO, officialPrice: "800000000", acquisitionDate: "2017-01-01", acquisitionOrigin: "general" },
  ];

  it("[Q4-R1·R2] 일시적 2주택 — ON은 배제 · OFF는 중과 그대로 + 설명 한 문장 + S1 없음(행 민감도 ON [S1] · OFF [])", async () => {
    const on = await judge(form(sell, two, { transferDate: "2026-11-02", isOneHousehold: true }));
    const off = await judge(form(sell, two, { transferDate: "2026-11-02", isOneHousehold: false }));
    expect(on.headline!.result.surchargeType).toBe("none");
    expect(off.headline!.result.surchargeType).toBe("multi_house_2");
    expect(off.headline!.decisionStage).toBe("surcharged");
    expect(exclusionSentences(on).some((t) => t.startsWith(PREFIX))).toBe(false);
    const q4 = exclusionSentences(off).filter((t) => t.startsWith(PREFIX));
    expect(q4).toEqual([`${PREFIX} ${on.headline!.result.exclusionReasons[0].detail}.`]);
    expect(q4[0]).toContain("§167의10①15호");
    // 재기준(P-10-a · MS-32·33 · 검토 S01) — 양도일 2026-11-02는 나·다목 마지막 날(강남 4개월 2026-09-09) 뒤라 S3가 없고, 서울+서울이라 S2도 없다.
    //   「OFF에서도 S2·S3는 남는다」는 p3b SN-4·SN-5가 지킨다(이 시료로는 닿지 않는다).
    expect(rowIds(on, "h1")).toEqual(["S1"]);
    expect(rowIds(off, "h1")).toEqual([]);
  });

  it("[Q4-R3] 3주택 — 반사실도 중과라 설명 문장 없음 · OFF는 S1 없음(행 민감도 ON [S1] · OFF [])", async () => {
    const on = await judge(form(sell, three, { transferDate: "2026-11-02", isOneHousehold: true }));
    const off = await judge(form(sell, three, { transferDate: "2026-11-02", isOneHousehold: false }));
    expect(off.headline!.result.surchargeType).toBe("multi_house_3plus");
    expect(exclusionSentences(off).some((t) => t.startsWith(PREFIX))).toBe(false);
    for (const id of ["h1", "h2"]) {
      expect(rowIds(on, id)).toEqual(["S1"]);
      expect(rowIds(off, id)).toEqual([]);
    }
  });
});
