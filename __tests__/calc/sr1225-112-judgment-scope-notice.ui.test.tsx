/**
 * SR1225-112 — 중과 판정 메뉴는 2018.4.1. 전 양도를 판정하지 않는다(§104⑦ 시행 전). 그 전 2017.8.3.~2018.3.31.에는 구 소득세법 §104④의
 * 지정지역 가산이 있었으므로 「판정 범위 밖」 카드에 확인 필요를 함께 적는다(결정 Q-46 — 구현하지 않고 고지).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { MultiHouseSurchargeResultView } from "@/components/calc/results/MultiHouseSurchargeResultView";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { makeHouse } from "./one-house-rulings/harness";

vi.mock("@/components/ui/law-article-modal", () => ({ LawArticleModal: ({ label }: { label: string }) => <span>{label}</span> }));

afterEach(cleanup);

function form(transferDate: string): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    isOneHousehold: true,
    transferDate,
    contractTotalPrice: "1000000000",
    assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2010-01-01", regionCode: "1168010100", standardPriceAtTransfer: "700000000", residenceInputMode: "direct", residencePeriods: [] }],
    houses: [
      makeHouse("h1", { acquisitionDate: "2012-03-01", regionCode: "1165010100", officialPrice: "800000000", acquisitionOrigin: "general" }),
      makeHouse("h2", { acquisitionDate: "2012-03-01", regionCode: "1165010100", officialPrice: "800000000", acquisitionOrigin: "general" }),
    ],
  } as OneHouseJudgmentFormData;
}

async function judge(f: OneHouseJudgmentFormData): Promise<MultiHouseSurchargeJudgmentResponse> {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(buildMultiHouseSurchargeApiBody(f)),
    }),
  );
  return (await res.json()).data;
}

describe("SR1225-112 판정 메뉴 「판정 범위 밖」 — 구 §104④ 확인 필요", () => {
  it("2017-12-31 양도 3주택 → 범위 밖 카드에 구 소득세법 §104④ 지정지역 가산 확인 필요", async () => {
    const result = await judge(form("2017-12-31"));
    expect(result.scope).toEqual({ supported: false, reason: "before_2018_04_01" });
    render(<MultiHouseSurchargeResultView result={result} formHouses={[]} formRights={[]} sellingStdPrice={undefined} />);
    const t = screen.getByTestId("surcharge-scope-unsupported").textContent ?? "";
    expect(t).toContain("시행 전이라 판정하지 않습니다");
    expect(t).toContain("2017년 8월 3일~2018년 3월 31일 양도는 구 소득세법 §104④ 지정지역 가산(1세대 3주택 이상 주택 등) 여부를 확인하세요(확인 필요).");
  }, 60_000);
});
