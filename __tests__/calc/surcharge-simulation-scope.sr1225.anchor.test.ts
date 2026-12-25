/**
 * anchor — 다주택 중과 판정 메뉴 ⑤ 세부담 시뮬레이션의 지원 범위 (SR1225-11 · SR1225-62).
 *
 * SR1225-11 — 1985.1.1. 전에 산 주택은 취득가액을 의제취득일 현재 가액과 비교해 정한다(「소득세법 시행령」 §176조의2④). ⑤는 취득가액 한 칸뿐이라
 *   그 계산을 하지 못하는데도 세액을 냈다(PRE-1 — ⑤ 962,428,500 · 계산기 950,766,381). 화면과 서버가 같은 경계로 막는다. ④ 판정은 그대로다.
 * SR1225-62 — 단기 보유 줄은 「금액은 ⑤에서 확인하세요」로 끝나는데, ⑤가 막힌 구성(증여 취득 · 비거주자 · 의제취득일 전)에서도 ⑤를 가리켰다.
 *
 * 폼 → ④ 본문 → route → 응답. 시료: 강남 양도 주택 + 서초 1호 · 2026-09-01 양도 · 15억.
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { SIMULATION_PRE_DEEMED_TEXT } from "@/lib/calc/surcharge-simulation-input";
import { surchargeSimulationUnsupportedReason } from "@/lib/calc/surcharge-simulation-input";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";

type Obj = Record<string, unknown>;

function form(acquisitionDate: string, o: { asset?: Obj; top?: Obj } = {}): OneHouseJudgmentFormData {
  return buildCaseForm({
    id: "sr1225", docNo: "", docDate: "", basis: "current", today: "2026-10-23", summary: "", bucket: "match",
    form: {
      transferDate: "2026-09-01", contractTotalPrice: "1500000000", isOneHousehold: true, ...(o.top ?? {}),
      asset: { assetKind: "housing", acquisitionDate, regionCode: "1168010100", standardPriceAtTransfer: "900000000", residencePeriodMonthsAsset: "0", ...(o.asset ?? {}) },
      houses: [{ id: "h1", regionCode: "1165010100", officialPrice: "800000000", acquisitionDate: "2014-01-01" }],
    },
  } as unknown as RulingCase);
}

async function judge(f: OneHouseJudgmentFormData): Promise<MultiHouseSurchargeJudgmentResponse> {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify({ ...buildMultiHouseSurchargeApiBody(f), simulation: { acquisitionPrice: 50_000_000, expenses: 0 } }),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json?.error)).toBe(200);
  return json.data;
}

describe("SR1225-11 ⑤ — 1985.1.1. 전 매수 주택은 계산하지 않는다", () => {
  it.each([
    ["PRE-1 1980-03-01 매수", "1980-03-01"],
    ["PRE-2 1984-12-31 매수", "1984-12-31"],
  ])("%s — 화면 · 서버 모두 막고, ④ 판정은 그대로다", async (_id, acquisitionDate) => {
    const f = form(acquisitionDate);
    expect(surchargeSimulationUnsupportedReason(f)).toBe(SIMULATION_PRE_DEEMED_TEXT);
    const d = await judge(f);
    expect(d.simulation).toEqual({ status: "unsupported", reason: "pre_deemed_purchase" });
    expect(d.scope.supported).toBe(true);
    expect(d.headline!.result.surchargeType).toBe("multi_house_2");
  }, 60_000);

  it("PRE-3 1985-01-01 매수 — 계산한다", async () => {
    const f = form("1985-01-01");
    expect(surchargeSimulationUnsupportedReason(f)).toBeNull();
    expect((await judge(f)).simulation).toMatchObject({ status: "computed" });
  }, 60_000);

  it("취득일을 아직 고르지 않았으면 이 사유로 막지 않는다", () => {
    expect(surchargeSimulationUnsupportedReason(form(""))).toBeNull();
  });

  it("사유 순서 — 비거주자가 먼저다(화면 · 서버 같음)", async () => {
    const f = form("1980-03-01", { top: { transferorNonResident: true } });
    expect(surchargeSimulationUnsupportedReason(f)).not.toBe(SIMULATION_PRE_DEEMED_TEXT);
    expect((await judge(f)).simulation).toEqual({ status: "unsupported", reason: "non_resident" });
  }, 60_000);

  it("안내 문구 — 근거 조문과 확인할 곳을 적는다", () => {
    expect(SIMULATION_PRE_DEEMED_TEXT).toContain("소득세법 시행령 §176조의2 ④");
    expect(SIMULATION_PRE_DEEMED_TEXT).toContain("양도세 계산기");
  });
});

describe("SR1225-62 단기 보유 줄 — ⑤가 막힌 구성에서는 ⑤를 가리키지 않는다", () => {
  const TAIL = "⑤ 세부담 시뮬레이션에서 확인하세요";
  const NINE_MONTHS = "2025-12-01";
  const notes = async (f: OneHouseJudgmentFormData) => {
    const d = await judge(f);
    const card = d.rateImpact!.shortTermNote!;
    // 카드와 설명문 결론이 같은 문장을 쓴다
    expect(d.headline!.narrative.steps.find((s) => s.id === "conclusion")!.sentences).toContain(card);
    return { card, simulation: d.simulation };
  };

  it("ST-1a 증여 취득 9개월 — 꼬리 없음", async () => {
    const f = form(NINE_MONTHS, { asset: { acquisitionCause: "gift", donorAcquisitionDate: "2013-01-01", giftDonorRelation: "spouse", giftSameHousehold: "no" } });
    const { card, simulation } = await notes(f);
    expect(simulation).toEqual({ status: "unsupported", reason: "not_purchase_housing" });
    expect(card).not.toContain(TAIL);
    expect(card).toContain("큰 세액을 산출세액으로 합니다. 배우자·직계존비속에게 증여받은 주택이면");
  }, 60_000);

  it("ST-1b 비거주자 · 매수 9개월 — 꼬리 없음", async () => {
    const { card, simulation } = await notes(form(NINE_MONTHS, { top: { transferorNonResident: true } }));
    expect(simulation).toEqual({ status: "unsupported", reason: "non_resident" });
    expect(card).toMatch(/큰 세액을 산출세액으로 합니다\.$/);
  }, 60_000);

  it("ST-2 거주자 · 매수 9개월 — ⑤를 계산하므로 꼬리 있음", async () => {
    const { card, simulation } = await notes(form(NINE_MONTHS));
    expect(simulation).toMatchObject({ status: "computed" });
    expect(card).toMatch(/산출세액으로 합니다 — 금액은 ⑤ 세부담 시뮬레이션에서 확인하세요\.$/);
  }, 60_000);
});
