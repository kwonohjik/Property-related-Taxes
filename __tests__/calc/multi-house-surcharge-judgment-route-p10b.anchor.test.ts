/**
 * anchor — 다주택 중과 판정 route: P-10-b 응답 조립 안전망 (MHS2612-MS-46 (나) · MS-76).
 *
 * - MH-B7a~f — 같은 날 취득 권리를 보유로 세면 결론 카드 라벨의 입력 셋(`surchargeType`·유예·위기 취득 세율 배제)이 달라질 때만
 *   `notices`에 `SAME_DAY_RIGHT_NOTICE`가 있다. 주택 수만 바뀌거나 「중과 없음」 안의 단계만 바뀌면 없다.
 * - MH-D1~D3 — 지구 한정 동(매탄)의 지구 안 선언이 ④ 응답까지 간다(미응답 medium · 선언 high).
 *
 * 파일 분리 사유: `multi-house-surcharge-judgment-route.anchor.test.ts`가 700줄을 넘어 새 케이스는 이 파일에 둔다.
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { SAME_DAY_RIGHT_NOTICE, SAME_DAY_RIGHT_UNVERIFIED_ID, withSameDayRightsHeld } from "@/lib/tax-engine/one-house/same-day-right";
import { buildJudgmentEngineInput } from "@/app/api/calc/one-house-exemption/judgment-request";
import { buildSurchargeJudgmentPayload } from "@/app/api/calc/multi-house-surcharge-judgment/surcharge-judgment-payload";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";

const TD = "2021-06-01";
const C = { GANGNAM: "1168010100", SEOCHO: "1165010100", GANGNEUNG: "5115010100", GWANGMYEONG: "4121010100", MAETAN: "4111710100" };

function form(
  selling: { regionCode: string; acquisitionDate?: string },
  houses: Array<Record<string, unknown>>,
  top: Record<string, unknown> = {},
): OneHouseJudgmentFormData {
  const c = {
    id: "p10b", docNo: "", docDate: "", basis: "current", today: "2026-10-22", summary: "", bucket: "match",
    form: {
      transferDate: TD,
      contractTotalPrice: "500000000",
      isOneHousehold: true,
      asset: { assetKind: "housing", acquisitionDate: selling.acquisitionDate ?? "2015-01-01", regionCode: selling.regionCode, standardPriceAtTransfer: "500000000" },
      houses: houses.map((h) => ({ acquisitionDate: "2015-01-01", ...h })),
      ...top,
    },
  } as unknown as RulingCase;
  return buildCaseForm(c);
}
async function judge(f: OneHouseJudgmentFormData): Promise<MultiHouseSurchargeJudgmentResponse> {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(buildMultiHouseSurchargeApiBody(f)),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  return json.data;
}

const right = (type: "redevelopment_right" | "presale_right", acquisitionDate: string) => ({
  id: "r1", type, acquisitionDate, region: "capital", regionCode: C.GWANGMYEONG, rightValue: "500000000",
});
const seocho = { id: "sc", regionCode: C.SEOCHO, officialPrice: "500000000" };

describe("MH-B7 같은 날 취득 권리 알림 (MHS2612-MS-46 (나))", () => {
  it("[MH-B7a] 강남 + 서초 + 같은 날 입주권 → 2주택 중과가 3주택 이상 중과로 바뀌므로 알린다", async () => {
    const d = await judge(form({ regionCode: C.GANGNAM }, [seocho], { presaleRights: [right("redevelopment_right", TD)] }));
    expect(d.headline!.result.surchargeType).toBe("multi_house_2");
    expect(d.notices).toContain(SAME_DAY_RIGHT_NOTICE);
  });
  it("[MH-B7b] 같은 시료 · 같은 날 분양권 → 알린다", async () => {
    const d = await judge(form({ regionCode: C.GANGNAM }, [seocho], { presaleRights: [right("presale_right", TD)] }));
    expect(d.headline!.result.surchargeType).toBe("multi_house_2");
    expect(d.notices).toContain(SAME_DAY_RIGHT_NOTICE);
  });
  it("[MH-B7c 음성] 주택 3 + 같은 날 분양권 → 주택 수만 3→4로 바뀌고 결론(3주택 이상 중과)은 같다 — 알리지 않는다", async () => {
    const d = await judge(form({ regionCode: C.GANGNAM }, [seocho, { id: "h3", regionCode: C.GANGNAM, officialPrice: "500000000" }], { presaleRights: [right("presale_right", TD)] }));
    expect(d.headline!.result.surchargeType).toBe("multi_house_3plus");
    expect(d.notices).not.toContain(SAME_DAY_RIGHT_NOTICE);
  });
  it("[MH-B7d 음성] 분양권 취득이 양도일 다음 날 이후 → 같은 날 권리가 아니다 — 알리지 않는다", async () => {
    const d = await judge(form({ regionCode: C.GANGNAM }, [seocho], { presaleRights: [right("presale_right", "2022-01-01")] }));
    expect(d.notices).not.toContain(SAME_DAY_RIGHT_NOTICE);
  });
  it("[MH-B7e 음성] 1주택 비조정(강릉) + 같은 날 분양권 → 「중과 없음」 안의 단계 변화라 알리지 않는다", async () => {
    const d = await judge(form({ regionCode: C.GANGNEUNG }, [], { presaleRights: [right("presale_right", TD)] }));
    expect(d.headline!.result.surchargeType).toBe("none");
    expect(d.notices).not.toContain(SAME_DAY_RIGHT_NOTICE);
  });
  it("[MH-B7f 음성] 1주택 조정(강남) + 같은 날 분양권 → 「중과 없음」 그대로 — 알리지 않는다", async () => {
    const d = await judge(form({ regionCode: C.GANGNAM }, [], { presaleRights: [right("presale_right", TD)] }));
    expect(d.headline!.result.surchargeType).toBe("none");
    expect(d.notices).not.toContain(SAME_DAY_RIGHT_NOTICE);
  });
});

describe("MH-B8 알림 중복 방지 (MHS2612-MS-46 (나) · 보완)", () => {
  it("[MH-B8] 일시적 2주택(강남 + 강릉) · 비과세 쪽이 이미 같은 날 권리 확인 필요를 올린 시료 — 중과 notices에는 같은 문구를 다시 싣지 않는다(한 화면에 두 번 나오지 않게)", async () => {
    const d = await judge(
      form({ regionCode: C.GANGNAM }, [{ id: "gr", regionCode: C.GANGNEUNG, officialPrice: "500000000", acquisitionDate: "2020-01-01", acquisitionOrigin: "general" }], {
        presaleRights: [right("presale_right", TD)],
      }),
    );
    expect(d.exemption.judgment.undetermined.some((u) => u.id === SAME_DAY_RIGHT_UNVERIFIED_ID)).toBe(true);
    expect(d.notices).not.toContain(SAME_DAY_RIGHT_NOTICE);
  });
});

describe("MH-V9 입주권 양도 표 × 같은 날 권리 — 현재 동작 기록 (MHS2612-MS-46 · P-10-V9)", () => {
  it("[MH-V9] 입주권 양도 + 같은 날 분양권 — 같은 날 권리를 보유로 세면 행 결론이 갈리지만 notices는 비어 있다(후속 항목 · 01-work-packages §7 · 고치면 이 단언을 갱신)", async () => {
    const f = form({ regionCode: C.GWANGMYEONG }, [{ id: "gnm", regionCode: C.GANGNAM, officialPrice: "500000000" }], { presaleRights: [right("presale_right", TD)] });
    f.assets[0].assetKind = "right_to_move_in" as never;
    const d = await judge(f);
    expect(d.headline).toBeUndefined();
    expect(d.notices).not.toContain(SAME_DAY_RIGHT_NOTICE);
    const body = buildMultiHouseSurchargeApiBody(f) as unknown as { property: Parameters<typeof buildJudgmentEngineInput>[0] };
    const { engineInput, transferDate } = buildJudgmentEngineInput(body.property);
    const rates = parseRatesFromMap(loadFallbackTransferRates(transferDate));
    const cells = (x: typeof engineInput) =>
      buildSurchargeJudgmentPayload(x, rates, transferDate, {} as never, undefined).rows!.houses.map((h) => [h.result.surchargeType, h.result.effectiveHouseCount]);
    expect(cells(withSameDayRightsHeld(engineInput))).not.toEqual(cells(engineInput));
  });
});

describe("MH-D 지구 한정 동 선언 전달 (MHS2612-MS-76)", () => {
  const maetan = (over: Record<string, unknown>) =>
    form({ regionCode: C.GANGNAM }, [{ id: "mt", regionCode: C.MAETAN, officialPrice: "500000000", ...over }], { transferDate: "2019-06-01" });
  const rowOf = (d: MultiHouseSurchargeJudgmentResponse) => d.rows!.houses.find((h) => h.houseId === "mt")!;

  it("[MH-D1] 미응답 → ④ 지정 + medium + districtOnly · 표 ⑤ 간이는 중과 · S6", async () => {
    const r = rowOf(await judge(maetan({})));
    expect(r.regulated).toMatchObject({ isRegulated: true, confidence: "medium" });
    expect(r.regulated!.districtOnly?.district).toBeTruthy();
    expect(r.stage).toBe("surcharged");
    expect(r.sensitivity.map((s) => s.id)).toContain("S6");
  });
  it("[MH-D2] 지구 밖 선언 → 비지정 + high · not_regulated · S6 없음", async () => {
    const r = rowOf(await judge(maetan({ inDesignatedDistrict: false })));
    expect(r.regulated).toMatchObject({ isRegulated: false, confidence: "high" });
    expect(r.regulated!.districtOnly).toBeUndefined();
    expect(r.stage).toBe("not_regulated");
    expect(r.sensitivity.map((s) => s.id)).not.toContain("S6");
  });
  it("[MH-D3] 지구 안 선언 → 지정 + high · S6 없음", async () => {
    const r = rowOf(await judge(maetan({ inDesignatedDistrict: true })));
    expect(r.regulated).toMatchObject({ isRegulated: true, confidence: "high" });
    expect(r.regulated!.districtOnly).toBeUndefined();
    expect(r.sensitivity.map((s) => s.id)).not.toContain("S6");
  });
});
