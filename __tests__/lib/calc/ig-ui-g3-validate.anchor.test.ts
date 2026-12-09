/**
 * 상속·증여 UI 리뷰 G3 — ⑧validate 차단 축 anchor.
 *
 * ## 이 배치의 공통 결함 형태
 *
 * 「미입력 → 조용히 0」이다. 엔진이 곱셈 인자를 0으로 받으면 증여재산가액이 0원이 되고,
 * **틀린 제외 사유**(「이익이 기준금액 미만」·「증자 후 1주가가 인수가 이하 — 이익 없음」)까지
 * 함께 표시된다. 사용자에게는 과세 대상이 아닌 것으로 보인다.
 *
 * 저장소 원칙은 「자동 안분 fallback 금지 — 미입력은 검증 오류로 차단」이므로 ⑧에서 막는다.
 * 각 항목마다 **양성 쌍둥이**(값을 채우면 통과)를 붙여 「항상 막는다」로 퇴화하지 않게 한다.
 */
import { describe, it, expect } from "vitest";

import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { CI_SHARES_LABEL } from "@/components/calc/deemed-gift/capital-forms-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM as GIFT_INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState as GiftFormState } from "@/components/calc/gift-tax-form-shared";
import { validateFamilyBusinessEnterpriseSize } from "@/lib/calc/inheritance-validate";

// 공통 선행 검사(증여일 등)를 통과시키는 최소 기반 — 이 anchor가 재는 축은 그 «다음»이다.
const D = (patch: Partial<DeemedFormState>): DeemedFormState =>
  ({ ...INITIAL_DEEMED, giftDate: "2026-01-01", ...patch }) as DeemedFormState;

// ════════════════════════════════════════════════════
// IG-017 — 합병 §38 「대주주등 주식수」
// ════════════════════════════════════════════════════

describe("[G3-A] IG-017 — 합병 대주주등 주식수는 이익에 곱해지는 유일한 수량이다", () => {
  const base = {
    type: "merger" as const,
    mrgFaceValue: "5000",
    mrgOvervaluedPrice: "3000",
  };

  it("A-1: 🔴 주식 외 재산 교부(§28③2) — 비면 차단된다 (형제 인스턴스)", () => {
    const err = validateDeemedInput(D({ ...base, mrgCaseType: "non_stock", mrgMajorShares: "" }));
    expect(err).toBe("대주주등 주식수를 입력하세요");
  });

  it("A-2: 양성 쌍둥이 — 채우면 이 칸으로는 막지 않는다", () => {
    const err = validateDeemedInput(
      D({ ...base, mrgCaseType: "non_stock", mrgMajorShares: "1000" }),
    );
    expect(err).not.toBe("대주주등 주식수를 입력하세요");
  });

  it("A-3: 🔴 주식교부 단일 대주주 모드 — 비면 차단된다", () => {
    const err = validateDeemedInput(
      D({
        type: "merger",
        mrgCaseType: "stock",
        mrgUseShareholders: false,
        mrgOvervaluedPrice: "3000",
        mrgExchangedShares: "500",
        mrgMergedPriceMode: "direct",
        mrgMergedPrice: "4000",
        mrgMajorShares: "",
      }),
    );
    expect(err).toBe("대주주등이 합병으로 교부받은 주식수를 입력하세요");
  });

  it("A-4: 양성 쌍둥이 — 주주 매트릭스 ON 경로는 이 칸을 요구하지 않는다 (④가 0을 보낸다)", () => {
    const err = validateDeemedInput(
      D({
        type: "merger",
        mrgCaseType: "stock",
        mrgUseShareholders: true,
        mrgOvervaluedPrice: "3000",
        mrgMajorShares: "",
      }),
    );
    expect(err).not.toBe("대주주등이 합병으로 교부받은 주식수를 입력하세요");
  });
});

// ════════════════════════════════════════════════════
// IG-016 — 증자 §39 「이익 귀속 주식수」
// ════════════════════════════════════════════════════

describe("[G3-B] IG-016 — 증자 이익 귀속 주식수", () => {
  // 🔄 3단계(2026-09-26)로 「증자 주식수」·「신주 1주당 인수가액」이 **같은 case에서 먼저**
  //    필수가 됐다(#10·#12·#24). 두 칸을 비워 두면 이 anchor가 재는 축(`ciForfeitedShares`)에
  //    닿기 전에 반환돼 **IG-016의 구별력이 통째로 사라진다**. ⇒ 픽스처에 채워 둔다.
  const base = {
    type: "capital_increase" as const,
    ciPrePrice: "10000",
    ciPreShares: "10000",
    ciNewPrice: "5000",
    ciIssuedShares: "5000",
  };

  it("B-1: 🔴 비면 차단되고, 메시지가 하위유형 라벨을 그대로 쓴다", () => {
    const err = validateDeemedInput(D({ ...base, ciForfeitedShares: "" }));
    // ⚠️ 종전 `/주수|신주수/`는 너무 느슨해 3단계 신설 메시지(「증자 주식수를 입력하세요」)에도
    //    맞는다 — 픽스처가 굶으면 **엉뚱한 규칙으로 초록**이 된다. 라벨을 정확히 못 박는다.
    expect(err).toBe(`${CI_SHARES_LABEL[INITIAL_DEEMED.ciDirection][INITIAL_DEEMED.ciSubType]}을(를) 입력하세요`);
  });

  it("B-2: 양성 쌍둥이 — 채우면 이 칸으로는 막지 않는다", () => {
    const err = validateDeemedInput(D({ ...base, ciForfeitedShares: "300" }));
    expect(err).toBeNull();
  });
});

// ════════════════════════════════════════════════════
// IG-015 — 저가감자 산식 인자 2칸
// ════════════════════════════════════════════════════

describe("[G3-C] IG-015 — 저가감자는 ⑧이 지키던 칸이 산식에 안 쓰였다", () => {
  const base = {
    type: "capital_decrease" as const,
    cdCaseType: "low" as const,
    cdUseShareholders: false,
    cdSharePrice: "5000",
    cdTotalShares: "1000",
  };

  it("C-1: 🔴 대주주등 감자후 지분비율이 비면 차단된다", () => {
    const err = validateDeemedInput(D({ ...base, cdMajorRatioPct: "", cdRelatedShares: "500" }));
    expect(err).toBe("대주주등 감자후 지분비율을 입력하세요");
  });

  it("C-2: 🔴 대주주등 특수관계인 감자 주식수가 비면 차단된다", () => {
    const err = validateDeemedInput(D({ ...base, cdMajorRatioPct: "30", cdRelatedShares: "" }));
    expect(err).toBe("대주주등 특수관계인 감자 주식수를 입력하세요");
  });

  it("C-3: 양성 쌍둥이 — 둘 다 채우면 통과한다", () => {
    const err = validateDeemedInput(D({ ...base, cdMajorRatioPct: "30", cdRelatedShares: "500" }));
    expect(err).toBeNull();
  });
});

// ════════════════════════════════════════════════════
// IG-018 — 전환주식 시점별 분모 신주수
// ════════════════════════════════════════════════════

describe("[G3-D] IG-018 — 전환주식은 한 시점만 비어도 결과가 뒤집힌다", () => {
  // 🔄 3단계(2026-09-26)로 두 시점의 「증자 주식수」·「인수가액」과 **분자**가 필수가 됐다.
  //    분모 축의 구별력을 지키려면 그 칸들이 채워져 있어야 한다(위 IG-016과 같은 이유).
  const base = {
    type: "convertible_stock" as const,
    csDirection: "high" as const,
    csSubType: "third_party" as const,
    csConvPrePrice: "10000",
    csConvPreShares: "10000",
    csConvNewPrice: "12000",
    csConvIssuedShares: "5000",
    csIssuePrePrice: "9000",
    csIssuePreShares: "10000",
    csIssueNewPrice: "11000",
    csIssueIssuedShares: "5000",
    // 2026-12-03 두 시점 실권주수(배정 신주수)가 필수가 됐다(증자 단건 IG-016 대칭) — 비우면 분모 축 전에 막힌다.
    csConvForfeitedShares: "1000",
    csIssueForfeitedShares: "1000",
    // #25(2026-09-28)로 발행일이 필수가 됐다 — 비우면 양성 쌍둥이가 분모 축이 아니라 이 칸에서 막힌다.
    csIssuanceDate: "2017-06-01",
  };
  const numer = { csConvRelatedAcquiredShares: "50", csIssueRelatedAcquiredShares: "50" } as const;

  it("D-1: 🔴 전환 시점 분모 신주수가 비면 차단된다", () => {
    const err = validateDeemedInput(
      D({ ...base, ...numer, csConvRatioDenomShares: "", csIssueRatioDenomShares: "100" }),
    );
    expect(err).toBe("전환 시점 분모 신주수를 입력하세요");
  });

  it("D-2: 🔴 발행 시점 분모 신주수가 비면 차단된다", () => {
    const err = validateDeemedInput(
      D({ ...base, ...numer, csConvRatioDenomShares: "100", csIssueRatioDenomShares: "" }),
    );
    expect(err).toBe("발행 시점 분모 신주수를 입력하세요");
  });

  it("D-3: 양성 쌍둥이 — 둘 다 채우면 통과한다", () => {
    const err = validateDeemedInput(
      D({ ...base, ...numer, csConvRatioDenomShares: "100", csIssueRatioDenomShares: "100" }),
    );
    expect(err).toBeNull();
  });

  // 🔄 2026-12-03 반전: 종전 D-4는 「고가 **가목**은 분모를 요구하지 않는다」를 고정했다. 그런데 가목도
  //    「상증령」§29②3호 다목 비율(특수관계인이 인수한 실권주수 ÷ 실권주 총수)을 곱하고, 화면은 가목에도
  //    두 칸을 그리며 ④도 실어 보낸다 — ⑫ `refineCapitalIncrease`는 분자 > 분모를 갈래 무관하게 막는데
  //    ⑧만 가목을 안 봐서 「⑧ 통과·⑫ 400」 비대칭이 있었다. 증자 단건(1-A)은 이미 고가 전 갈래 필수다.
  //    ⇒ 「요구하지 않는다」 쪽 안전망은 **저가**로 옮긴다(D-4). 가목 요구는 D-5가 고정한다.
  it("D-4: 양성 쌍둥이 — 저가는 분모·분자를 요구하지 않는다", () => {
    const err = validateDeemedInput(
      D({
        ...base,
        csDirection: "low",
        csSubType: "forfeited_realloc",
        csConvNewPrice: "8000",
        csIssueNewPrice: "8000",
        csConvRatioDenomShares: "",
        csIssueRatioDenomShares: "",
      }),
    );
    expect(err).toBeNull();
  });

  it("D-5: 🔴 고가 **가목**도 두 시점 분모 필수 · 분자 > 분모 차단 (⑫와 같은 판정)", () => {
    const ga = { ...base, ...numer, csSubType: "forfeited_realloc" as const };
    expect(validateDeemedInput(D({ ...ga, csConvRatioDenomShares: "", csIssueRatioDenomShares: "100" }))).toBe(
      "전환 시점 분모 신주수를 입력하세요",
    );
    expect(validateDeemedInput(D({ ...ga, csConvRatioDenomShares: "100", csIssueRatioDenomShares: "40" }))).toBe(
      "발행 시점 특수관계인이 인수한 신주수가 분모 신주수를 초과합니다",
    );
    expect(validateDeemedInput(D({ ...ga, csConvRatioDenomShares: "100", csIssueRatioDenomShares: "100" }))).toBeNull();
  });

  it.each([
    ["전환 시점", { csConvForfeitedShares: "" }, "high", "third_party"],
    ["발행 시점", { csIssueForfeitedShares: "0" }, "high", "third_party"],
    ["발행 시점", { csIssueForfeitedShares: "" }, "low", "forfeited_realloc"],
  ] as const)("D-6: 🔴 %s 실권주수(배정 신주수) 미입력 → 그 시점 라벨로 차단 (%s·%s)", (leg, over, dir, sub) => {
    const err = validateDeemedInput(
      D({ ...base, ...numer, csDirection: dir, csSubType: sub, csConvRatioDenomShares: "100", csIssueRatioDenomShares: "100", ...over }),
    );
    expect(err).toBe(`${leg} ${CI_SHARES_LABEL[dir][sub]}을(를) 입력하세요`);
  });
  // 2026-12-03 저가 나목(§29②6호 → §29②2호 가·다목) — 증자 단건과 같은 네 칸을 시점마다 요구한다.
  //   비면 그 시점 이익이 가중 없이 커진다 — 전환 시점이면 과다, 발행 시점이면 과소과세(⑫ #31 「전환주식 저가 나목」 줄과 짝).
  const lowNr = {
    ...base, csDirection: "low" as const, csSubType: "no_realloc" as const, csConvNewPrice: "8000", csIssueNewPrice: "8000",
    csConvEqualIssueShares: "6000", csConvRelatedAcquiredShares: "1000", csConvPostHeldShares: "3000", csConvPostTotalShares: "15000",
    csIssueEqualIssueShares: "6000", csIssueRelatedAcquiredShares: "1000", csIssuePostHeldShares: "3000", csIssuePostTotalShares: "15000",
  };
  it("D-7: 양성 — 저가 나목 두 시점 네 칸이 차면 통과", () => {
    expect(validateDeemedInput(D(lowNr))).toBeNull();
  });
  it.each([
    [{ csConvEqualIssueShares: "" }, "전환 시점 균등증자 가정 증가주식수를 입력하세요"],
    [{ csIssueEqualIssueShares: "4000" }, "발행 시점 균등증자 가정 증가주식수는 실제 증자 주식수보다 작을 수 없습니다"],
    [{ csConvRelatedAcquiredShares: "" }, "전환 시점 신주인수자의 특수관계인의 실권주수를 입력하세요"],
    [{ csIssuePostHeldShares: "" }, "발행 시점 증자 후 신주인수자 보유주식수를 입력하세요"],
    [{ csConvPostTotalShares: "" }, "전환 시점 증자 후 발행주식총수를 입력하세요"],
    [{ csIssuePostHeldShares: "15001" }, "발행 시점 증자 후 신주인수자 보유주식수가 발행주식총수를 초과할 수 없습니다"],
  ] as const)("D-8: 🔴 저가 나목 %o → 차단", (over, msg) => {
    expect(validateDeemedInput(D({ ...lowNr, ...over }))).toBe(msg);
  });
  // 사용자 결정(2026-12-03): 전환주식 특수관계인 칸은 **공란만** 막고 0은 허용한다. 한 시점만 특수관계가
  //   없으면(예: 발행 당시 특수관계 없음) 그 시점 이익이 정당하게 0이다. 증자 단건은 0이면 요건 불성립이라 >0 유지.
  it.each([
    ["고가 다목 발행 시점", { ...base, ...numer, csConvRatioDenomShares: "100", csIssueRatioDenomShares: "100", csIssueRelatedAcquiredShares: "0" }],
    ["고가 가목 전환 시점", { ...base, ...numer, csSubType: "forfeited_realloc" as const, csConvRatioDenomShares: "100", csIssueRatioDenomShares: "100", csConvRelatedAcquiredShares: "0" }],
    ["저가 나목 발행 시점", { ...lowNr, csIssueRelatedAcquiredShares: "0" }],
  ])("D-9: %s 특수관계인 칸 0 → 통과 · 공란 → 차단", (_l, form) => {
    expect(validateDeemedInput(D(form))).toBeNull();
    const blankKey = Object.entries(form).find(([k, v]) => k.endsWith("RelatedAcquiredShares") && v === "0")![0];
    expect(validateDeemedInput(D({ ...form, [blankKey]: "" }))).toMatch(/특수관계인.*입력하세요/);
  });

  it("D-9: 증자 단건은 종전대로 0도 차단한다 (§39①1호 나목 — 0이면 요건 불성립)", () => {
    expect(
      validateDeemedInput(D({ type: "capital_increase", ciDirection: "high", ciSubType: "third_party", ciPrePrice: "10000", ciPreShares: "10000",
        ciNewPrice: "12000", ciIssuedShares: "5000", ciForfeitedShares: "1000", ciRelatedAcquiredShares: "0", ciRatioDenomShares: "100" })),
    ).toBe("특수관계인이 인수한 신주수를 입력하세요");
  });

  // 시점별 특수관계 토글(사용자 결정 2026-12-03) — 「없음」 시점은 특수관계 전용 칸을 요구하지 않는다.
  //   ON 시점은 종전 규칙 그대로(D-1·D-2·D-8 메시지 회귀 방지). 비의존 갈래의 stale false는 아무것도 풀지 않는다.
  const highBlank = { ...base, csConvRatioDenomShares: "100", csConvRelatedAcquiredShares: "50", csIssueRatioDenomShares: "", csIssueRelatedAcquiredShares: "" };
  const lowIssueBlank = { ...lowNr, csIssueEqualIssueShares: "", csIssueRelatedAcquiredShares: "", csIssuePostHeldShares: "", csIssuePostTotalShares: "" };
  it.each([
    ["고가 다목 발행 OFF · 분자·분모 공란", { ...highBlank, csIssueHasRelated: false }],
    ["고가 다목 발행 OFF · 분자 > 분모 stale", { ...highBlank, csIssueHasRelated: false, csIssueRatioDenomShares: "10", csIssueRelatedAcquiredShares: "50" }],
    ["고가 나목 발행 OFF · 하한 위반 stale", { ...highBlank, csSubType: "no_realloc" as const, csConvRatioDenomShares: "6000", csIssueHasRelated: false, csIssueRatioDenomShares: "1" }],
    ["저가 나목 발행 OFF · 네 칸 공란", { ...lowIssueBlank, csIssueHasRelated: false }],
    ["고가 다목 전환 OFF · 분자·분모 공란", { ...base, ...numer, csIssueRatioDenomShares: "100", csConvRatioDenomShares: "", csConvRelatedAcquiredShares: "", csConvHasRelated: false }],
  ])("D-10: %s → 통과", (_l, form) => {
    expect(validateDeemedInput(D(form))).toBeNull();
  });
  it("D-10: ON 시점은 그대로 막는다 — 발행 OFF여도 전환 시점 공란은 차단", () => {
    expect(validateDeemedInput(D({ ...highBlank, csIssueHasRelated: false, csConvRatioDenomShares: "" }))).toBe("전환 시점 분모 신주수를 입력하세요");
    expect(validateDeemedInput(D({ ...lowIssueBlank, csIssueHasRelated: true }))).toBe("발행 시점 균등증자 가정 증가주식수를 입력하세요");
  });
  it("D-10: OFF여도 실권주수·인수가액 등 특수관계 아닌 칸은 그대로 필수 (Q-9 범위 가)", () => {
    expect(validateDeemedInput(D({ ...highBlank, csIssueHasRelated: false, csIssueForfeitedShares: "" }))).toMatch(/발행 시점 .*입력하세요/);
  });
});

// ════════════════════════════════════════════════════
// IG-019 — 초과배당 정산에는 증여자 관계가 필수다
// ════════════════════════════════════════════════════

describe("[G3-E] IG-019 — 정산을 켜면 관계 선택은 「선택」이 아니다", () => {
  // 앞선 F1~F4(주주 roster) 검사를 통과시키는 최소 구성 — 이 anchor가 재는 축은 F7 «다음»이다.
  const base = {
    type: "excess_dividend" as const,
    edSettlementMode: true,
    edActualIncomeTax: "0",
    edIncomeTaxMode: "separate" as const,
    edSeparateTaxAmount: "0",
    edShareholders: [
      {
        id: "s1",
        name: "최대주주",
        role: "major_shareholder" as const,
        ownershipRatioPctStr: "60",
        actualDividendStr: "0",
      },
      {
        id: "s2",
        name: "특수관계인",
        role: "related_party" as const,
        ownershipRatioPctStr: "40",
        actualDividendStr: "100000000",
      },
    ],
  };

  it("E-1: 🔴 관계 미선택이면 차단된다 (엔진은 정산을 아예 돌리지 않는다)", () => {
    const err = validateDeemedInput(D({ ...base, edDonorRelationship: undefined }));
    expect(err).toBe("정산 계산에는 증여자와의 관계 선택이 필요합니다");
  });

  it("E-2: 양성 쌍둥이 — 관계를 고르면 이 칸으로는 막지 않는다", () => {
    const err = validateDeemedInput(D({ ...base, edDonorRelationship: "lineal_ascendant_adult" }));
    expect(err).not.toBe("정산 계산에는 증여자와의 관계 선택이 필요합니다");
  });

  it("E-3: 양성 대조군 — 정산 OFF면 관계가 없어도 막지 않는다", () => {
    const err = validateDeemedInput(
      D({ ...base, edSettlementMode: false, edDonorRelationship: undefined }),
    );
    expect(err).not.toBe("정산 계산에는 증여자와의 관계 선택이 필요합니다");
  });
});

// ════════════════════════════════════════════════════
// IG-086 · IG-102 · IG-161 — 증여 폼 ⑧ ↔ ⑫ 미러링
// ════════════════════════════════════════════════════

describe("[G3-F] 증여 폼 step3 — ⑧이 ⑫와 같은 조합을 막는다", () => {
  const G = (patch: Partial<GiftFormState>): GiftFormState =>
    ({ ...GIFT_INITIAL_FORM, ...patch }) as GiftFormState;

  /**
   * ⚠️ 2026-09-11 전제 변경 — F-1·F-2 는 종전에 `unpaidTax` 를 비워 둔 채 **기한 축만**
   *    쟀다. 그때는 미납액이 아무 조건에도 걸리지 않아 그래도 기한 메시지가 나왔지만,
   *    지금은 공용 leaf 가 미납액을 **먼저** 요구한다(`validateLatePaymentFields`).
   *    미납액을 채우지 않으면 이 두 항목은 기한 축을 **더 이상 재지 못한다** — 앞 조건에서
   *    걸려 항상 미납액 메시지가 나오기 때문이다. ⇒ 미납액을 채워 축을 되살린다.
   */
  const PAID = { unpaidTax: "10000000" };

  it("F-1: 🔴 IG-086 — 납부지연가산세 ON + 법정납부기한 미입력은 차단된다", () => {
    const err = validateStep(
      3,
      G({ applyLatePaymentPenalty: true, ...PAID, paymentDeadline: "" }),
    );
    expect(err).toContain("법정납부기한을 입력하세요");
    // 상속과 같은 근거 문구를 쓴다 (두 세목 동작 일치)
    expect(err).toContain("§47의4①1호");
  });

  it("F-2: 양성 쌍둥이 — 기한을 채우면 이 축으로는 막지 않는다", () => {
    const err = validateStep(
      3,
      G({ applyLatePaymentPenalty: true, ...PAID, paymentDeadline: "2026-01-31" }),
    );
    expect(err ?? "").not.toContain("법정납부기한을 입력하세요");
  });

  it("F-3: 양성 대조군 — 토글 OFF면 기한이 없어도 막지 않는다", () => {
    const err = validateStep(3, G({ applyLatePaymentPenalty: false, paymentDeadline: "" }));
    expect(err ?? "").not.toContain("법정납부기한을 입력하세요");
  });

  /** 앞선 sub 루프(관계 미선택·§47② 동일그룹·증여재산 필수)를 통과하는 최소 추가 건. */
  const makeSub = (patch: Record<string, unknown> = {}) => {
    const sub = {
      ...GIFT_INITIAL_FORM,
      // 주 건의 기본 증여자는 "father"다 — 같은 §47② 그룹인 "mother"를 쓰면 그 검사에서 먼저 막힌다.
      donor: "spouse" as const,
      giftDate: "2026-01-01",
      giftItems: [
        { id: "g1", category: "deposit", name: "예금", marketValue: 100_000_000 },
      ],
      ...patch,
    };
    delete (sub as Record<string, unknown>).simultaneousGiftForms;
    return sub as never;
  };

  it("F-4: 🔴 IG-102·IG-161 — 동시증여 다중 건 + 대납은 ⑧에서 막힌다 (종전엔 서버 400)", () => {
    const sub = makeSub();
    const err = validateStep(
      3,
      G({
        donorPaysGiftTax: true,
        simultaneousGiftForms: [sub],
      }),
    );
    // Zod ⑫ superRefine과 **같은 문구**여야 한다
    expect(err).toBe("동시증여 다중 건 계산과 대납(代納)은 현재 함께 계산할 수 없습니다.");
  });

  it("F-5: 🔴 추가 건 자신의 대납도 막는다", () => {
    const sub = makeSub({ donorPaysGiftTax: true });
    const err = validateStep(3, G({ donorPaysGiftTax: false, simultaneousGiftForms: [sub] }));
    expect(err).toBe("동시증여 추가 건에는 대납(代納)을 사용할 수 없습니다.");
  });

  it("F-6: 양성 쌍둥이 — 대납 없이 동시증여만이면 이 축으로는 막지 않는다", () => {
    const sub = makeSub();
    const err = validateStep(3, G({ donorPaysGiftTax: false, simultaneousGiftForms: [sub] }));
    expect(err ?? "").not.toContain("대납(代納)");
  });
});

// ════════════════════════════════════════════════════
// IG-035 — 기업 규모 요건 필수 입력
// ════════════════════════════════════════════════════

describe("[G3-G] IG-035 — 미입력이 「규모 요건 통과」로 굳지 않는다", () => {
  it("G-1: 🔴 중소기업인데 자산총액 미입력이면 차단된다 (상증령 §15①3호)", () => {
    const err = validateFamilyBusinessEnterpriseSize({ enterpriseSize: "sme" });
    expect(err).toContain("자산총액을 입력하세요");
    expect(err).toContain("§15①3호");
  });

  it("G-2: 🔴 중견기업인데 평균매출 미입력이면 차단된다 (상증령 §15②3호)", () => {
    const err = validateFamilyBusinessEnterpriseSize({ enterpriseSize: "medium" });
    expect(err).toContain("평균 매출액을 입력하세요");
  });

  it("G-3: 양성 쌍둥이 — 값이 있으면 통과한다 (0도 정당한 입력)", () => {
    expect(validateFamilyBusinessEnterpriseSize({ enterpriseSize: "sme", totalAssets: 0 })).toBeNull();
    expect(
      validateFamilyBusinessEnterpriseSize({ enterpriseSize: "medium", averageRevenue3Y: 0 }),
    ).toBeNull();
  });

  it("G-4: 양성 대조군 — 가업상속공제 입력 자체가 없으면 막지 않는다", () => {
    expect(validateFamilyBusinessEnterpriseSize(undefined)).toBeNull();
  });
});
