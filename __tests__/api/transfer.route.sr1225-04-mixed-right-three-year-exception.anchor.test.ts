/**
 * SR1225-04 — 겸용주택도 「권리 취득 3년 경과 예외」(「소득세법 시행령」 §156의2④) 선언을 일시적 2주택 판정에 넘긴다.
 *
 * 종전에는 겸용 의제 판정 입력에 `rightThreeYearException`이 없어, 단건 일반 주택은 비과세·중과 배제인데 겸용만 전액 과세 + 중과였고
 * 결과에는 「선언하지 않아」라는 사실과 다른 고지가 나왔다.
 *
 * Q-3 — 권리가 완공된 뒤(주택만 2채) 12억 초과분의 중과 배제는 유지하되, 영 §167의10①15호가 §156의2를 직접 인용하지 않는다는 확인 필요를 알린다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { NextRequest } from "next/server";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { POST as JUDGMENT_POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { HOUSE, LAND, MIX, blockedFields, count, mkForm, other, run, type J } from "./_helpers/sr1225-mixed-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const DECLARED = { rightThreeYearExceptionKind: "new_house", rightNewHouseCompletionDate: "2025-09-15", rightMovedInWithin3Years: true, rightResidedOneYearOrMore: true };
const SUCCESSOR = [other("n1", { acquisitionOrigin: "successor_right", rightAcquisitionDate: "2022-03-15", acquisitionDate: "2025-09-15" })];
const NOT_CITED = "제156조의2를 직접 인용하지 않";

const form = (assets: (o: J) => J[], price: string, declared = true) =>
  mkForm({
    assets: assets({ acquisitionDate: "2015-03-15", residencePeriodMonthsAsset: "60", actualSalePrice: price }),
    houses: SUCCESSOR, form: declared ? DECLARED : {}, transferDate: "2026-06-15",
  });
const single = (o: J) => [MIX(o)];
const bundled = (o: J) => [MIX(o), LAND()];

describe("SR1225-04 겸용 × 권리 취득 3년 경과 예외 — 산출세액", () => {
  it.each([
    ["800000000", 0, 0],
    ["1200000000", 0, 0],
    ["1500000000", 79_581_919, 79_581_919],
    ["2000000000", 145_973_802, 145_973_802],
  ])("%s원 — 단건 %d · 함께 양도 %d", async (price, expectedSingle, expectedBundled) => {
    const f = form(single, price);
    expect(blockedFields(f)).toEqual([]);
    expect((await run(f)).tax).toBe(expectedSingle);
    expect((await run(form(bundled, price))).tax).toBe(expectedBundled);
  });

  it("일반 주택 15억 — 종전 값 그대로", async () => {
    expect((await run(form((o) => [HOUSE(o)], "1500000000"))).tax).toBe(12_840_000);
  });

  it("선언하지 않으면 종전 과세 그대로 — 「선언하지 않아」 고지는 이때만 나온다", async () => {
    const r = await run(form(single, "1500000000", false));
    expect(r.tax).toBe(452_877_984);
    expect(count(r.warnings, "선언하지 않아")).toBe(1);
    expect(count(r.warnings, NOT_CITED)).toBe(0);
  });
});

describe("SR1225-04 Q-3 — 15호가 §156의2를 인용하지 않는다는 확인 필요", () => {
  it.each([
    ["일반 단건", (o: J) => [HOUSE(o)]],
    ["일반 함께 양도", (o: J) => [HOUSE(o), LAND()]],
    ["겸용 단건", single],
    ["겸용 함께 양도", bundled],
  ])("%s — 확인 필요 1건, 「선언하지 않아」 없음", async (_label, assets) => {
    const r = await run(form(assets, "1500000000"));
    const all = [...new Set([...r.warnings, ...(r.result.multiHouseSurchargeDetail?.warnings ?? []), ...r.cards.flatMap((c) => c.multiHouseSurchargeDetail?.warnings ?? [])])];
    expect(count(all, NOT_CITED)).toBe(1);
    expect(all.find((w) => w.includes(NOT_CITED))).toContain("확인 필요");
    expect(count(all, "선언하지 않아")).toBe(0);
  });

  it("판정 메뉴 — 같은 문장 1건", async () => {
    const res = await JUDGMENT_POST(
      new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
        method: "POST", headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
        body: JSON.stringify(buildMultiHouseSurchargeApiBody(form((o) => [HOUSE(o)], "1500000000") as never)),
      }),
    );
    expect(res.status).toBe(200);
    const { result } = (await res.json()).data.headline;
    expect(result.surchargeApplicable).toBe(false);
    expect(count(result.warnings, NOT_CITED)).toBe(1);
  });
});
