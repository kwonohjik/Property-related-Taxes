/**
 * 2028.1.1. 시행분 고지 — 증여세 결과 (상증법 §73② 물납 · §35③2호 특수관계인 거래). 세액·증여재산가액 불변.
 * 운영 경로(④ → ⑬ JSON → ⑫ → route)로 확인한다.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

import { POST as GIFT } from "@/app/api/calc/gift/route";
import { POST as DEEMED } from "@/app/api/calc/gift-deemed/route";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/deemed-form-state";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const post = async (route: (req: NextRequest) => Promise<Response>, body: unknown) => {
  const res = await route(
    new NextRequest("http://localhost/api/calc", {
      method: "POST",
      headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  const json = await res.json();
  if (!json.success) throw new Error(JSON.stringify(json));
  return json;
};

const listed = { id: "s1", category: "listed_stock", name: "A", listedStockAvgPrice: 100_000, listedStockShares: 10_000 } as EstateItem;
const cash = { id: "c1", category: "cash", name: "현금", marketValue: 200_000_000 } as EstateItem;

async function gift(giftDate: string, over: Partial<FormState> = {}) {
  const form: FormState = { ...INITIAL_FORM, giftDate, donor: "father", stockItems: [listed], ...over };
  return (await post(GIFT, buildSimultaneousGiftInputs(form)[0])).result;
}
const pik = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes("§73②"));

describe("증여세 결과 — 물납 §73② 고지", () => {
  it("증여일 2028-01-01부터 상장주식이 있으면 한 줄, 세액 불변", async () => {
    const before = await gift("2027-12-31");
    const after = await gift("2028-01-01");
    expect(pik(before)).toHaveLength(0);
    expect(pik(after)).toHaveLength(1);
    expect(after.finalTax).toBe(before.finalTax);
  });
  it("상장주식이 없으면 없다", async () => {
    expect(pik(await gift("2028-01-01", { stockItems: [], giftItems: [cash] }))).toHaveLength(0);
  });
  it("조특법 특례 2-스트림 경로에도 한 줄", async () => {
    const { calcGiftTax } = await import("@/lib/tax-engine/gift-tax");
    const r = calcGiftTax({
      giftDate: "2028-01-01",
      donorRelation: "lineal_ascendant_adult",
      donor: "father",
      giftItems: [{ ...listed, listedStockAvgPrice: 100_000, listedStockShares: 30_000 }],
      isGenerationSkip: false,
      isMinorDonee: false,
      priorGiftsWithin10Years: [],
      deductionInput: { donorRelation: "lineal_ascendant_adult" },
      creditInput: { isFiledOnTime: true, specialTreatment: "startup" },
    } as Parameters<typeof calcGiftTax>[0]);
    expect(pik(r)).toHaveLength(1);
  });
});

describe("특수관계인 거래 §35③2호 — 결과에 남는 고지", () => {
  const bargain = async (giftDate: string, over: object = {}) =>
    (
      await post(
        DEEMED,
        buildDeemedGiftInput({
          ...INITIAL_DEEMED,
          type: "bargain_transfer",
          bargMarketValue: "1000000000",
          bargPrice: "100000000",
          bargRelated: true,
          bargExcluded: true,
          giftDate,
          ...over,
        }),
      )
    ).result;

  it("거래일 2028-01-01부터, 특수관계인이고 과세제외를 켰을 때", async () => {
    expect((await bargain("2027-12-31")).listedExclusionNotice).toBeUndefined();
    const r = await bargain("2028-01-01");
    expect(r.listedExclusionNotice).toContain("§35③");
    expect(r.deemedGiftValue).toBe(0);
  });
  it("특수관계인 외·과세제외 끔은 없다", async () => {
    expect((await bargain("2028-01-01", { bargRelated: false })).listedExclusionNotice).toBeUndefined();
    expect((await bargain("2028-01-01", { bargExcluded: false })).listedExclusionNotice).toBeUndefined();
  });
});
