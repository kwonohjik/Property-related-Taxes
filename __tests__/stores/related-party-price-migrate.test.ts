/**
 * ①②③ 특수관계인 가격 조정 입력 슬라이스 — initial · normalize(sessionStorage·이력 복원) · 3중 패턴 읽기 함수
 */
import { describe, it, expect } from "vitest";
import { makeDefaultAsset, migrateAsset } from "@/lib/stores/calc-wizard-asset-factory";
import {
  RELATED_PARTY_PRICE_DEFAULTS,
  migrateRelatedPartyPriceFields,
  rpCounterpartyOf,
} from "@/lib/stores/calc-wizard-asset-related-party-price";

describe("② initial — 신규 자산", () => {
  it("상대방 none · 시가 빈 문자열 · 3-state 미선택(\"\") — 기본값이 명시값이다", () => {
    const a = makeDefaultAsset(1);
    for (const [k, v] of Object.entries(RELATED_PARTY_PRICE_DEFAULTS)) expect(a[k as keyof typeof a], k).toBe(v);
    expect(a.rpSaleCounterparty).toBe("none");
    expect(a.rpAcqCounterparty).toBe("none");
    expect(a.rpSaleJustifiableReason).toBe("");
  });
});

describe("③ normalize — 옛 저장본·이력 복원", () => {
  it("rp 필드가 없는 옛 자산은 migrateAsset 후 기본값으로 채워진다", () => {
    const legacy: Record<string, unknown> = { ...makeDefaultAsset(1) };
    for (const k of Object.keys(RELATED_PARTY_PRICE_DEFAULTS)) delete legacy[k];
    const out = migrateAsset(legacy as never);
    expect(out).toMatchObject(RELATED_PARTY_PRICE_DEFAULTS);
  });

  it("유효한 값은 보존하고 알 수 없는 값은 기본으로 되돌린다", () => {
    const a: Record<string, unknown> = {
      rpSaleCounterparty: "related_person",
      rpSaleMarketValue: "500000000",
      rpAcqCounterparty: "garbage",
      rpSaleJustifiableReason: "exists",
      rpAcqGiftTaxed: 1,
      rpAcqCorpDisposition: "yes",
    };
    migrateRelatedPartyPriceFields(a);
    expect(a).toMatchObject({
      rpSaleCounterparty: "related_person",
      rpSaleMarketValue: "500000000",
      rpAcqCounterparty: "none",
      rpSaleJustifiableReason: "exists",
      rpAcqGiftTaxed: "",
      rpAcqCorpDisposition: "yes",
    });
  });

  it("unrelated_corp는 보존(저장 값 unrelated는 개인으로 그대로) · 알 수 없는 값만 none", () => {
    const a: Record<string, unknown> = { rpSaleCounterparty: "unrelated_corp", rpAcqCounterparty: "unrelated" };
    migrateRelatedPartyPriceFields(a);
    expect(a).toMatchObject({ rpSaleCounterparty: "unrelated_corp", rpAcqCounterparty: "unrelated" });
    expect(rpCounterpartyOf("unrelated_corp")).toBe("unrelated_corp");
  });

  it("rpCounterpartyOf — undefined·null·알 수 없는 값은 none (④·⑧·⑤ 공용 3중 패턴 읽기)", () => {
    expect(rpCounterpartyOf(undefined)).toBe("none");
    expect(rpCounterpartyOf(null)).toBe("none");
    expect(rpCounterpartyOf("x")).toBe("none");
    expect(rpCounterpartyOf("unrelated")).toBe("unrelated");
  });
});
