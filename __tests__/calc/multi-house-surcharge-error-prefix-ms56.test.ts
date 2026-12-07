/**
 * MHS2612-MS-56 — 중과 판정 route 400 fieldErrors 키의 `property.` 접두어를 클라이언트가 떼어
 * 1주택 판정과 같은 한국어 라벨로 보인다. `sellingRightValue`·`simulation.*` 키는 그대로 둔다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatFieldErrors } from "@/lib/calc/transfer-tax-error-format";
import {
  callMultiHouseSurchargeJudgmentAPI,
  stripPropertyPrefix,
} from "@/lib/calc/multi-house-surcharge-api";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("MHS2612-MS-56 property. 접두어 정규화", () => {
  it("#1 헬퍼: 접두어를 뗀 키는 1주택과 같은 한국어 라벨로 나온다", () => {
    const raw = { "property.transferPrice": ["필수"], "property.transferDate": ["필수"] };
    const msg = formatFieldErrors(stripPropertyPrefix(raw), "입력값이 올바르지 않습니다");
    expect(msg).toContain("양도가액");
    expect(msg).toContain("양도일자");
    expect(msg).not.toContain("property.");
  });

  it("#2 sellingRightValue·simulation.* 키는 그대로 둔다", () => {
    const raw = { sellingRightValue: ["a"], "simulation.acquisitionPrice": ["b"], "property.transferPrice": ["c"] };
    const out = stripPropertyPrefix(raw);
    expect(Object.keys(out).sort()).toEqual(["sellingRightValue", "simulation.acquisitionPrice", "transferPrice"]);
  });

  it("#3 호출 배선: 400 envelope를 던질 때 메시지에 한국어 라벨이 있고 property. 가 없다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({
          error: { message: "입력값이 올바르지 않습니다", fieldErrors: { "property.transferPrice": ["필수"] } },
        }),
      })),
    );
    let thrown = "";
    try {
      await callMultiHouseSurchargeJudgmentAPI(createInitialOneHouseJudgmentForm());
    } catch (e) {
      thrown = (e as Error).message;
    }
    expect(thrown).toContain("양도가액");
    expect(thrown).not.toContain("property.");
  });
});
