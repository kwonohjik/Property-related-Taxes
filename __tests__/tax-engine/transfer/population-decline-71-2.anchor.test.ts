/**
 * 조특법 §71의2① 인구감소지역주택 — 양도세 1주택 판정에서 소유주택으로 보지 않는다 (결정 #42 · S14a-4).
 *
 * 자동화 계획서가 「종부세 축」이라며 뺐지만 ①은 소득세법 §89①3호·4호를 적용하는 양도세 규정이다. 노원 1주택 세대가 평창 인구감소지역주택(2024.3.1.
 * 취득, 기준시가 2억)을 산 뒤 노원 주택(8억)을 양도하면, 일시적 2주택(§155①)이 받쳐 주지 않는 구간에서 고지 없이 과세로 나왔다(재실측).
 *
 * | # | 층 | 주장 |
 * |---|---|---|
 * | P-1~P-9 | 평가기 | 양성 · 취득기간 경계 · 양도일 선후 · 가액 한도 연혁 · 관심지역(양도일 2026-02-27 경계) · 동일 시·군·구(코드 개편 별칭) · 모름은 불성립 + 확인 필요 |
 * | P-10~P-13 | 평가기 | 취득 전 2채 이상 · 종전 주택 권리 유래 · 겹침 · 이중 차감 |
 * | T-1~T-7 | 평가기 · 화면 술어 · 판정 메뉴 | 2027.1.1. 이후 취득분 — 1·2호는 현행 시행령 안내 · 3호(수도권 밖 그 밖의 지역)는 시행령 미공포라 불성립 + 확인 필요 (법률 제22152호 · 부칙 §16) |
 * | R-* | 판정 메뉴 route | D1·D2 비과세 고정(④ 토글 무관) · 12억 초과 안분 · 모름 + 확인 필요 · 결론 무관이면 고지 없음 · 중과 15호 추종 |
 * | RS-* | 판정 메뉴 route — 입주권 양도 | §89①4호 가·나목 「다른 주택」에서도 뺀다 · 12억 초과 안분 · 모름 + 확인 필요(결론을 가를 때만) |
 * | D-* | 평가기 · 판정 메뉴 · 계산기 | 상속·증여 취득은 피상속인·증여자가 별도세대일 때만 적용(국세청 해석 서면-2025-법규재산-1621·2010) — 같은 세대·모름·미답은 불성립 + 확인 필요 (결정 #42-2) |
 * | M-* | 겸용 경로 | 겸용주택 양도에도 같은 판정 |
 * | CR-* | 계산기 — 입주권 양도 | 판정 메뉴에서 넘겨받은 같은 사실 → 같은 결론 · 명세 · 모름 경고 · ⑤ 질문 노출 |
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  resolvePopulationDecline71_2,
  POP_DECLINE_71_2_ARTICLE,
  popDeclineUnconfirmedNotice,
  type PopDeclineInput,
  type PopDeclineHouse,
} from "@/lib/tax-engine/transfer-reductions/population-decline-71-2";
import { SPECIAL_ACT_15HO_VERIFIED_ARTICLES } from "@/lib/tax-engine/transfer-tax-house-exclusion-step";
import { rightSaleSpecialExclusionApplies } from "@/lib/tax-engine/one-house/right-sale-special-act-exclusion";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { popDeclineRowCandidate, popDeclineRowDecreePending, popDeclinePriorRightQuestionVisible } from "@/lib/calc/pop-decline-71-2-scope";
import { popDeclineQuestionAsset } from "@/lib/calc/pop-decline-71-2-scope";
import { toTransferFormPatch } from "@/lib/calc/one-house-judgment-handoff";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";
import { buildCaseForm, observeCase, type RulingCase } from "../../calc/one-house-rulings/harness";
import { calcMixedUseTransferTaxIdN as calcMixedUseTransferTax } from "../_helpers/mixed-use-identity-std";
import { makeMockRates, makeHouseInfo } from "../_helpers/mock-rates";
import { mixedUseCase14 } from "../_helpers/mixed-use-fixture";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

const D = (s: string) => new Date(s);
const NOWON = "1135010500";
const PYEONGCHANG = "5176025021"; // 강원 평창군 — 인구감소지역(수도권 밖)
const GANGHWA = "2871025021"; // 인천 강화군 — 인구감소지역(수도권 접경)
const GANGNEUNG = "5115010100"; // 강원 강릉시 — 인구감소관심지역
const SEOUL_JUNGGU = "1114010100";
const CHEONGJU = "4311110100"; // 충북 청주시 — 인구감소·관심지역 아님(2027년 이후 취득은 ①3호 지역)
const HAEUNDAE = "2635010500"; // 부산 해운대구 — 고시 지정 없음(①3호)
const BUSAN_DONGGU = "2617010100"; // 부산 동구 — 고시상 인구감소지역(①1호)이나 시행령이 광역시 자치구를 뺀다

const selling = (over: Partial<PopDeclineHouse> = {}): PopDeclineHouse => ({
  id: "selling",
  acquisitionDate: D("2023-06-01"),
  regionCode: NOWON,
  isInherited: false,
  ...over,
});
const cand = (over: Partial<PopDeclineHouse> = {}): PopDeclineHouse => ({
  id: "p",
  acquisitionDate: D("2024-03-01"),
  regionCode: PYEONGCHANG,
  acquisitionOfficialPrice: 200_000_000,
  isInherited: false,
  popDeclSoleAtAcquisition: "yes",
  popDeclAcquiredByGift: "no",
  ...over,
});
const run = (over: Partial<PopDeclineInput> = {}, c: Partial<PopDeclineHouse> = {}, s: Partial<PopDeclineHouse> = {}) =>
  resolvePopulationDecline71_2({
    houses: [selling(s), cand(c)],
    sellingHouseId: "selling",
    transferDate: D("2026-11-01"),
    presaleRights: [],
    alreadyExcludedIds: new Set(),
    otherExcludedCount: 0,
    householdHousingCount: 2,
    sellingIsHousing: true,
    ...over,
  });
const eligible = (r: ReturnType<typeof run>) => r.entries.filter((e) => e.eligible).length;
const unconfirmed = (r: ReturnType<typeof run>) => r.entries.filter((e) => !e.eligible && e.unconfirmed);

describe("P-1 양성", () => {
  it("평창 인구감소지역주택(2024-03-01 · 기준시가 2억)을 산 뒤 노원 주택을 양도 → 소유주택에서 뺀다 + 신고서 안내", () => {
    const r = run();
    expect(eligible(r)).toBe(1);
    expect(r.excludedCount).toBe(1);
    expect(r.entries[0]).toMatchObject({ article: POP_DECLINE_71_2_ARTICLE, houseId: "p", legalBasis: "조특법 §71의2①" });
    expect(r.entries[0].notice).toContain("과세특례신고서");
  });
  it("중과 13·15호 확인 조문 · 입주권 양도(4호) 「다른 주택」 제외에 들어간다 (하위 결정 가 · 법률이 4호를 직접 적는다)", () => {
    expect(SPECIAL_ACT_15HO_VERIFIED_ARTICLES.has(POP_DECLINE_71_2_ARTICLE)).toBe(true);
    expect(rightSaleSpecialExclusionApplies(POP_DECLINE_71_2_ARTICLE)).toBe(true);
  });
});

describe("P-2 취득기간 2024.1.4.~2029.12.31. (경계 ±1일 — 법률 제22152호가 2026.12.31.에서 연장)", () => {
  it.each([
    ["2024-01-03", 0],
    ["2024-01-04", 1],
    ["2026-12-31", 1],
    ["2027-01-01", 1],
    ["2029-12-31", 1],
    ["2030-01-01", 0],
  ])("취득일 %s → 적격 %i", (acq, n) => {
    const r = run({ transferDate: D("2030-06-01") }, { acquisitionDate: D(acq) });
    expect(eligible(r)).toBe(n);
    if (n === 0) expect(r.entries).toHaveLength(0); // 후보가 아니면 침묵
  });
});

describe("P-3 양도일은 취득일 뒤 — 같은 날 취득은 양도 후 취득", () => {
  it("양도일 = 취득일 → 후보 아님 / 하루 뒤 → 적격", () => {
    expect(run({ transferDate: D("2024-03-01") }).entries).toHaveLength(0);
    expect(eligible(run({ transferDate: D("2024-03-02") }))).toBe(1);
  });
});

describe("P-4 가액 한도 연혁 (취득일 기준)", () => {
  it("2025-08-14 이후 취득 수도권 밖 인구감소지역 — 9억 이하 적격 · 9억 초과 불성립(침묵)", () => {
    expect(eligible(run({}, { acquisitionDate: D("2025-08-14"), acquisitionOfficialPrice: 900_000_000 }))).toBe(1);
    expect(run({}, { acquisitionDate: D("2025-08-14"), acquisitionOfficialPrice: 900_000_001 }).entries).toHaveLength(0);
  });
  it("2025-08-13 이전 취득은 4억 단일 — 4억 이하 적격 · 4억 초과 불성립", () => {
    expect(eligible(run({}, { acquisitionDate: D("2025-08-13"), acquisitionOfficialPrice: 400_000_000 }))).toBe(1);
    expect(run({}, { acquisitionDate: D("2025-08-13"), acquisitionOfficialPrice: 400_000_001 }).entries).toHaveLength(0);
  });
  it("수도권 접경(강화) 인구감소지역은 9억 구간에서도 4억", () => {
    const c = { regionCode: GANGHWA, acquisitionDate: D("2025-09-01") };
    expect(eligible(run({}, { ...c, acquisitionOfficialPrice: 400_000_000 }))).toBe(1);
    expect(run({}, { ...c, acquisitionOfficialPrice: 400_000_001 }).entries).toHaveLength(0);
  });
  it("가액을 입력하지 않으면 한도를 판단할 수 없다 → 불성립 + 확인 필요", () => {
    const r = run({}, { acquisitionOfficialPrice: undefined });
    expect(eligible(r)).toBe(0);
    expect(unconfirmed(r)).toHaveLength(1);
    expect(unconfirmed(r)[0].reason).toContain("공시가격");
  });
});

describe("P-5 인구감소관심지역 — 법률 부칙 2025.11.28. · 시행령 2호 신설 2026.2.27.(적용례 없음 → 양도일 기준)", () => {
  const ci = (acq: string) => ({ regionCode: GANGNEUNG, acquisitionDate: D(acq), acquisitionOfficialPrice: 400_000_000 });
  it("취득 2025-11-27 → 후보 아님(법률 부칙 제14조) · 2026-01-01 이후 취득 → 양도일이 2026-02-27 이후면 적격", () => {
    expect(run({}, ci("2025-11-27")).entries).toHaveLength(0);
    for (const d of ["2026-01-01", "2026-02-26", "2026-02-27"]) expect(eligible(run({}, ci(d))), d).toBe(1);
  });
  it("D-51 · Q-20 (a) — 첫 지정 고시(2026.1.1. 시행) 전 취득(2025-11-28~12-31)은 양도일과 무관하게 불성립 + 확인 필요", () => {
    for (const acq of ["2025-11-28", "2025-12-31"]) {
      const r = run({}, ci(acq));
      expect(eligible(r), acq).toBe(0);
      expect(unconfirmed(r)).toHaveLength(1);
      expect(unconfirmed(r)[0].reason).toContain("행정안전부 고시 제2025-78호");
    }
    expect(eligible(run({}, ci("2026-01-01")))).toBe(1);
  });
  it("양도일 경계 — 갭 구간 취득(2026-01-01~2026-02-26)을 2026-02-26 이전에 양도하면 불성립 + 확인 필요 · 2026-02-27부터는 적격", () => {
    for (const acq of ["2026-01-01", "2026-01-15", "2026-02-25"]) {
      const before = run({ transferDate: D("2026-02-26") }, ci(acq));
      expect(eligible(before), `${acq} 양도 2026-02-26`).toBe(0);
      expect(unconfirmed(before)).toHaveLength(1);
      expect(unconfirmed(before)[0].reason).toContain("2026.2.27.");
      expect(unconfirmed(before)[0].reason).toContain("조특령 §68의2①");
      expect(eligible(run({ transferDate: D("2026-02-27") }, ci(acq))), `${acq} 양도 2026-02-27`).toBe(1);
    }
  });
  it("양도일 경계는 관심지역에만 걸린다 — 인구감소지역(1호)은 2026-02-26 양도도 적격", () => {
    expect(eligible(run({ transferDate: D("2026-02-26") }, { acquisitionDate: D("2025-12-01") }))).toBe(1);
  });
  it("관심지역은 4억 단일(수도권 밖이어도 9억이 아니다)", () => {
    expect(run({}, { ...ci("2026-03-01"), acquisitionOfficialPrice: 400_000_001 }).entries).toHaveLength(0);
  });
});

describe("P-6 동일 시·군·구 제외 (취득 전 보유 주택과)", () => {
  it("종전 주택이 같은 시·군·구에 있으면 불성립(침묵)", () => {
    expect(run({}, {}, { regionCode: PYEONGCHANG }).entries).toHaveLength(0);
  });
  it("코드 개편 별칭 — 구 코드(광주 동구 29110)와 신 코드(12210)도 같은 시·군·구로 비교한다", () => {
    // 구 코드/신 코드가 한 명부에 섞여도 같은 곳으로 본다. 후보는 전남 영암(구 46830)이 인구감소지역이다.
    const sameAsLegacy = run({}, { regionCode: "4683025021" }, { regionCode: "1280025021" });
    expect(sameAsLegacy.entries).toHaveLength(0);
  });
  it("종전 주택 주소를 입력하지 않으면 비교할 수 없다 → 불성립 + 확인 필요", () => {
    const r = run({}, {}, { regionCode: undefined });
    expect(eligible(r)).toBe(0);
    expect(unconfirmed(r)[0].reason).toContain("동일 시·군·구");
  });
});

describe("P-7 소재지 — 수도권·광역시 자치구는 후보가 아니다", () => {
  it("서울 중구 · 인구감소지역 아닌 곳 → 침묵", () => {
    expect(run({}, { regionCode: SEOUL_JUNGGU }).entries).toHaveLength(0);
  });
  it("④ 지정(isPopulationDeclineArea=false)은 자동판정을 덮는다 — 중과 ④와 같은 인자 · 주소로는 대상이면 불성립 + 확인 필요(Q-19 (b))", () => {
    const r = run({}, { isPopulationDeclineArea: false });
    expect(eligible(r)).toBe(0);
    expect(unconfirmed(r)).toHaveLength(1);
    expect(unconfirmed(r)[0].reason).toMatch(/「인구감소지역 소재 주택」을 껐지만 주소\(법정동코드\)로는/);
    // 주소로도 대상이 아니면(서울 노원) 끈 답은 사실과 같다 — 침묵
    expect(run({}, { regionCode: NOWON, isPopulationDeclineArea: false }).entries).toHaveLength(0);
  });
  it("주소가 없으면 수도권·광역시 여부를 알 수 없다 → 후보(④ 지정)일 때 불성립 + 확인 필요", () => {
    const r = run({}, { regionCode: undefined, isPopulationDeclineArea: true, populationAreaType: "decline" });
    expect(eligible(r)).toBe(0);
    expect(unconfirmed(r)).toHaveLength(1);
  });
});

describe("P-8 명부에 없는 과거 사실 — 모르면 불성립 + 확인 필요", () => {
  it("취득 당시 1채만 보유: 아니오 → 침묵 · 모름·미답 → 확인 필요", () => {
    expect(run({}, { popDeclSoleAtAcquisition: "no" }).entries).toHaveLength(0);
    for (const v of ["unknown", undefined] as const) {
      const r = run({}, { popDeclSoleAtAcquisition: v });
      expect(eligible(r)).toBe(0);
      expect(unconfirmed(r)).toHaveLength(1);
    }
  });
  it("증여 취득: 예(세대 미답)·모름·미답 → 미적용 + 확인 필요", () => {
    for (const v of ["yes", "unknown", undefined] as const) {
      const r = run({}, { popDeclAcquiredByGift: v });
      expect(eligible(r)).toBe(0);
      expect(unconfirmed(r)).toHaveLength(1);
    }
  });
  it("상속 취득 → 미적용 + 확인 필요", () => {
    const r = run({}, { isInherited: true });
    expect(eligible(r)).toBe(0);
    expect(unconfirmed(r)[0].reason).toContain("상속");
  });
});

describe("D-1 상속·증여 취득 — 피상속인·증여자가 별도세대일 때만 적용 (결정 #42-2)", () => {
  it("증여 + 별도세대 → 적용 · 같은 세대 → 미적용 + 확인 필요 · 모름·미답 → 미적용 + 확인 필요", () => {
    const sep = run({}, { popDeclAcquiredByGift: "yes", popDeclDonorHousehold: "separate" });
    expect(eligible(sep)).toBe(1);
    expect(sep.excludedCount).toBe(1);
    const same = run({}, { popDeclAcquiredByGift: "yes", popDeclDonorHousehold: "same" });
    expect(eligible(same)).toBe(0);
    expect(unconfirmed(same)).toHaveLength(1);
    expect(unconfirmed(same)[0].reason).toContain("같은 세대로부터 받은 경우에는 적용하지 않았습니다");
    expect(unconfirmed(same)[0].reason).not.toContain("모르거나");
    expect(unconfirmed(same)[0].reason).toContain("증여");
    for (const v of ["unknown", undefined] as const) {
      const r = run({}, { popDeclAcquiredByGift: "yes", popDeclDonorHousehold: v });
      expect(eligible(r)).toBe(0);
      expect(unconfirmed(r)).toHaveLength(1);
      expect(unconfirmed(r)[0].reason).toContain("별도세대");
    }
  });
  it("상속 + 별도세대 → 적용 · 같은 세대·모름·미답 → 미적용 + 확인 필요(문구는 상속)", () => {
    expect(eligible(run({}, { isInherited: true, popDeclDonorHousehold: "separate" }))).toBe(1);
    for (const v of ["same", "unknown", undefined] as const) {
      const r = run({}, { isInherited: true, popDeclDonorHousehold: v });
      expect(eligible(r)).toBe(0);
      expect(unconfirmed(r)).toHaveLength(1);
      expect(unconfirmed(r)[0].reason).toContain("상속");
    }
  });
  it("상속 행은 증여 질문에 답하지 않아도(미답·모름·예) 별도세대면 적용 — 증여 사유로 막히지 않는다", () => {
    // cand 기본값(popDeclAcquiredByGift: "no")이 이 결함을 가린다 — 키 자체를 비운다
    for (const g of [undefined, "unknown", "yes"] as const) {
      const r = run({}, { isInherited: true, popDeclAcquiredByGift: g, popDeclDonorHousehold: "separate" });
      expect(eligible(r)).toBe(1);
      expect(r.excludedCount).toBe(1);
      expect(unconfirmed(r)).toHaveLength(0);
    }
    // 같은 세대·미답이면 상속 사유 하나만(증여 미답 사유가 겹쳐 붙지 않는다)
    for (const v of ["same", undefined] as const) {
      const r = run({}, { isInherited: true, popDeclAcquiredByGift: undefined, popDeclDonorHousehold: v });
      expect(eligible(r)).toBe(0);
      expect(unconfirmed(r)).toHaveLength(1);
      expect(unconfirmed(r)[0].reason).toContain("상속");
    }
  });
  it("상속도 증여도 아니면 세대 답은 읽지 않는다 — 낡은 「같은 세대」가 남아도 적용된다", () => {
    for (const v of ["same", "unknown", "separate", undefined] as const) {
      const r = run({}, { popDeclAcquiredByGift: "no", popDeclDonorHousehold: v });
      expect(eligible(r)).toBe(1);
    }
  });
  it("증여 여부를 모르면 세대 답이 별도세대여도 적용하지 않는다(증여 모름 사유만 한 번)", () => {
    for (const g of ["unknown", undefined] as const) {
      const r = run({}, { popDeclAcquiredByGift: g, popDeclDonorHousehold: "separate" });
      expect(eligible(r)).toBe(0);
      expect(unconfirmed(r)).toHaveLength(1);
      expect(unconfirmed(r)[0].reason).toContain("증여로 취득했는지");
    }
  });
});

describe("P-9 취득 전 보유가 이미 둘 이상 / 권리", () => {
  it("명부에 먼저 가진 다른 주택이 있으면 불성립(질문 없이)", () => {
    const other = { id: "o", acquisitionDate: D("2020-01-01"), regionCode: "4311010100" } as PopDeclineHouse;
    const r = resolvePopulationDecline71_2({
      houses: [selling(), other, cand()],
      sellingHouseId: "selling",
      transferDate: D("2026-11-01"),
      presaleRights: [],
      alreadyExcludedIds: new Set(),
      otherExcludedCount: 0,
      householdHousingCount: 3,
      sellingIsHousing: true,
    });
    expect(r.entries).toHaveLength(0);
  });
  it("취득 전에 보유한 분양권·입주권이 있으면 불성립", () => {
    expect(run({ presaleRights: [{ acquisitionDate: D("2022-01-01"), regionCode: "4311010100" }] }).entries).toHaveLength(0);
    // 인구감소지역주택 취득 뒤에 산 권리는 세지 않는다
    expect(eligible(run({ presaleRights: [{ acquisitionDate: D("2025-01-01") }] }))).toBe(1);
  });
});

describe("P-10 종전 주택이 후보보다 늦게 기록된 경우 — 권리 유래 여부", () => {
  const later = { acquisitionDate: D("2024-06-01") };
  it("미답·모름 → 선후를 알 수 없어 불성립 + 확인 필요 · 아니오 → 침묵", () => {
    for (const v of ["unknown", undefined] as const) {
      const r = run({}, { popDeclPriorRight: v }, later);
      expect(eligible(r)).toBe(0);
      expect(unconfirmed(r)).toHaveLength(1);
    }
    expect(run({}, { popDeclPriorRight: "no" }, later).entries).toHaveLength(0);
  });
  it("권리 유래 — 권리를 가진 날이 후보 취득일보다 앞서면 적격 · 같거나 뒤면 침묵 · 날짜 없으면 확인 필요", () => {
    expect(eligible(run({}, { popDeclPriorRight: "yes", popDeclPriorRightDate: D("2024-02-29") }, later))).toBe(1);
    expect(run({}, { popDeclPriorRight: "yes", popDeclPriorRightDate: D("2024-03-01") }, later).entries).toHaveLength(0);
    expect(unconfirmed(run({}, { popDeclPriorRight: "yes" }, later))).toHaveLength(1);
  });
  it("질문 노출 술어 — 종전 주택이 같거나 늦을 때만", () => {
    expect(popDeclinePriorRightQuestionVisible({ acquisitionDate: "2024-03-01" }, "2024-03-01")).toBe(true);
    expect(popDeclinePriorRightQuestionVisible({ acquisitionDate: "2024-03-01" }, "2024-02-29")).toBe(false);
  });
});

describe("P-11 다른 특례와 겹쳐야만 비과세", () => {
  it("다른 제외가 함께 있거나 이 의제 뒤에도 2채 이상 남으면 미적용 + 확인 필요 (2026.6.11. 해석 본문 미확인)", () => {
    for (const over of [{ otherExcludedCount: 1 }, { householdHousingCount: 3 }]) {
      const r = run(over);
      expect(eligible(r)).toBe(0);
      expect(unconfirmed(r)[0].reason).toContain("겹");
    }
  });
  it("입주권 양도는 다른 주택이 0채 남아야 한다", () => {
    expect(eligible(run({ sellingIsHousing: false, householdHousingCount: 1 }))).toBe(1);
    expect(eligible(run({ sellingIsHousing: false, householdHousingCount: 2 }))).toBe(0);
  });
});

describe("P-12 이중 차감 방지 · 후보 둘", () => {
  it("다른 제외가 이미 뺀 행은 평가하지 않는다 (houseId 기준 1회)", () => {
    expect(run({ alreadyExcludedIds: new Set(["p"]) }).entries).toHaveLength(0);
  });
  it("요건을 모두 갖춘 후보가 둘이면 어느 것도 빼지 않는다", () => {
    const c2 = cand({ id: "q", acquisitionDate: D("2024-03-01"), regionCode: "5176025021" });
    const c1 = cand({ id: "p", acquisitionDate: D("2024-03-01") });
    // 같은 날 취득은 서로를 보유로 세므로 보통 침묵하지만, 평가기는 방어적으로 둘 이상이면 0을 보장한다
    const r = resolvePopulationDecline71_2({
      houses: [selling(), c1, { ...c2, acquisitionDate: D("2024-03-02") }],
      sellingHouseId: "selling",
      transferDate: D("2026-11-01"),
      presaleRights: [],
      alreadyExcludedIds: new Set(),
      otherExcludedCount: 0,
      householdHousingCount: 3,
      sellingIsHousing: true,
    });
    expect(r.excludedCount).toBe(0);
  });
});

describe("⑤ 후보 행 술어", () => {
  it("취득일 창 + 인구감소지역일 때만 묻는다", () => {
    expect(popDeclineRowCandidate({ acquisitionDate: "2024-03-01", regionCode: PYEONGCHANG })).toBe(true);
    expect(popDeclineRowCandidate({ acquisitionDate: "2024-01-03", regionCode: PYEONGCHANG })).toBe(false);
    expect(popDeclineRowCandidate({ acquisitionDate: "2024-03-01", regionCode: NOWON })).toBe(false);
    expect(popDeclineRowCandidate({ acquisitionDate: "2025-11-27", regionCode: GANGNEUNG })).toBe(false);
    // SR1225-105 (결정 16) — 코드가 목록 밖(노원)이면 켠 토글로 후보가 되지 않는다. 코드가 없으면 지금처럼 토글대로
    expect(popDeclineRowCandidate({ acquisitionDate: "2024-03-01", regionCode: NOWON, isPopulationDeclineArea: true })).toBe(false);
    expect(popDeclineRowCandidate({ acquisitionDate: "2024-03-01", regionCode: "", isPopulationDeclineArea: true })).toBe(true);
  });
});

// ─── 판정 메뉴 route ────────────────────────────────────────────────────────────
const menu = (house: Record<string, unknown>, top: Record<string, unknown> = {}, asset: Record<string, unknown> = {}): RulingCase => ({
  id: "d42",
  docNo: "-",
  docDate: "-",
  basis: "current",
  today: "2026-11-02",
  summary: "인구감소지역주택",
  bucket: "match",
  form: {
    isOneHousehold: true,
    transferDate: "2026-11-01",
    contractTotalPrice: "800000000",
    asset: { assetKind: "housing", acquisitionDate: "2023-06-01", regionCode: NOWON, ...asset },
    houses: [
      {
        id: "p",
        region: "non_capital",
        regionCode: PYEONGCHANG,
        acquisitionDate: "2024-03-01",
        acquisitionOfficialPrice: "200000000",
        popDeclSoleAtAcquisition: "yes",
        popDeclAcquiredByGift: "no",
        acquisitionOrigin: "general",
        ...house,
      },
    ],
    ...top,
  } as RulingCase["form"],
});

describe("T 법률 제22152호 — 2027.1.1. 이후 취득분", () => {
  const other = (acq: string, c: Partial<PopDeclineHouse> = {}, s: Partial<PopDeclineHouse> = {}, o: Partial<PopDeclineInput> = {}) =>
    run({ transferDate: D("2030-06-01"), ...o }, { regionCode: CHEONGJU, acquisitionDate: D(acq), ...c }, s);
  const scopeRow = (over: object) => ({ acquisitionDate: "2027-02-01", regionCode: CHEONGJU, isPopulationDeclineArea: undefined, populationAreaType: undefined, ...over }) as never;

  it("T-1 1·2호 지역 — 적격이고, 현행 시행령 요건으로 봤다는 안내와 새 명칭이 붙는다 (2026.12.31. 취득분에는 없다)", () => {
    const e = run({ transferDate: D("2030-06-01") }, { acquisitionDate: D("2027-01-01") }).entries[0];
    expect(e.eligible).toBe(true);
    expect(e.articleLabel).toBe("인구감소지역 등 주택(조특법 §71의2①)");
    expect(e.notice).toContain("현행 조특령 §68의2①로 판정했습니다");
    const old = run({ transferDate: D("2030-06-01") }, { acquisitionDate: D("2026-12-31") }).entries[0];
    expect(old.articleLabel).toBe("인구감소지역주택(조특법 §71의2①)");
    expect(old.notice).not.toContain("현행 조특령");
  });

  it("T-2 3호 지역 — 2026-12-31 취득은 후보 아님(부칙 §16), 2027-01-01·2029-12-31 취득은 불성립 + 확인 필요, 2030-01-01은 후보 아님", () => {
    for (const acq of ["2026-12-31", "2030-01-01"]) expect(other(acq).entries, acq).toHaveLength(0);
    for (const acq of ["2027-01-01", "2027-02-01", "2029-12-31"]) {
      const r = other(acq);
      expect(eligible(r), acq).toBe(0);
      expect(unconfirmed(r), acq).toHaveLength(1);
      expect(unconfirmed(r)[0].reason).toContain("시행령이 아직 공포되지 않아");
    }
    expect(unconfirmed(other("2027-02-01", { regionCode: HAEUNDAE }))).toHaveLength(1);
  });

  it("T-3 3호가 아닌 곳 — 수도권 · 고시된 인구감소지역(광역시 자치구) · 주소 없음은 침묵", () => {
    for (const regionCode of [SEOUL_JUNGGU, BUSAN_DONGGU, undefined]) expect(other("2027-02-01", { regionCode }).entries, String(regionCode)).toHaveLength(0);
  });

  it("T-4 법률에 적힌 요건에서 탈락하면 침묵 — 취득 당시 2채 이상 · 양도일이 취득일 이전 · 종전 주택이 뒤에 취득된 일반 취득", () => {
    expect(other("2027-02-01", { popDeclSoleAtAcquisition: "no" }).entries).toHaveLength(0);
    expect(other("2027-02-01", {}, {}, { transferDate: D("2027-02-01") }).entries).toHaveLength(0);
    expect(other("2027-02-01", { popDeclPriorRight: "no" }, { acquisitionDate: D("2027-06-01") }).entries).toHaveLength(0);
    // 시행령이 정할 사항(가액·동일 시·군·구·증여)은 탈락 사유로 쓰지 않는다 — 요건을 모른다
    expect(unconfirmed(other("2027-02-01", { acquisitionOfficialPrice: 3_000_000_000, popDeclAcquiredByGift: undefined }, { regionCode: CHEONGJU }))).toHaveLength(1);
  });

  it("T-5 화면 술어 — 3호 행도 질문을 열되 「시행령 대기」로 가른다 · 1호 행은 대기가 아니다", () => {
    expect([popDeclineRowCandidate(scopeRow({})), popDeclineRowDecreePending(scopeRow({}))]).toEqual([true, true]);
    expect([popDeclineRowCandidate(scopeRow({ isPopulationDeclineArea: false })), popDeclineRowDecreePending(scopeRow({ isPopulationDeclineArea: false }))]).toEqual([true, true]);
    expect([popDeclineRowCandidate(scopeRow({ regionCode: PYEONGCHANG })), popDeclineRowDecreePending(scopeRow({ regionCode: PYEONGCHANG }))]).toEqual([true, false]);
    for (const over of [{ acquisitionDate: "2026-12-31" }, { acquisitionDate: "2030-01-01" }, { regionCode: SEOUL_JUNGGU }, { regionCode: BUSAN_DONGGU }, { regionCode: "" }]) {
      expect(popDeclineRowCandidate(scopeRow(over)), JSON.stringify(over)).toBe(false);
      expect(popDeclineRowDecreePending(scopeRow(over)), JSON.stringify(over)).toBe(false);
    }
  });

  it("T-6 판정 메뉴 — 1호 지역 2027-02-01 취득은 비과세, 3호 지역은 과세 + 확인 필요, 결론을 가르지 않으면 고지 없음", async () => {
    const top = { transferDate: "2030-06-01" };
    const on = await observeCase({ ...menu({ acquisitionDate: "2027-02-01" }, top), today: "2030-06-02" });
    expect(on.validationErrors).toEqual([]);
    expect(on.isExempt).toBe(true);
    const third = await observeCase({ ...menu({ acquisitionDate: "2027-02-01", regionCode: CHEONGJU }, top), today: "2030-06-02" });
    expect(third.validationErrors).toEqual([]);
    expect(third.isExempt).toBe(false);
    expect(third.undetermined).toContain("71-2-pop-decline-unconfirmed");
    expect(third.excludedHouses).toEqual([]);
    // 취득 후 3년 안의 양도는 일시적 2주택(§155①)으로 이미 비과세다
    const temp = await observeCase({ ...menu({ acquisitionDate: "2027-02-01", regionCode: CHEONGJU }, { transferDate: "2028-06-01" }), today: "2028-06-02" });
    expect(temp.isExempt).toBe(true);
    expect(temp.undetermined).not.toContain("71-2-pop-decline-unconfirmed");
  });

  it("T-7 고지 맺음말 — 3호는 「답을 고르면 다시 판정」이 아니라 시행령 공포를 기다리라고 한다", () => {
    const third = popDeclineUnconfirmedNotice([unconfirmed(other("2027-02-01"))[0].reason!]);
    expect(third).toContain("시행령이 공포되면 요건을 확인하세요");
    expect(third).not.toContain("다시 판정합니다");
    expect(popDeclineUnconfirmedNotice(["모름"])).toContain("답을 고르면 다시 판정합니다");
  });
});

describe("R 판정 메뉴 route", () => {
  it("R-1 D1 — 평창 인구감소지역주택을 산 뒤 노원 주택 양도(8억) → 비과세 (수정 전 과세)", async () => {
    const o = await observeCase(menu({}));
    expect(o.validationErrors).toEqual([]);
    expect(o.isExempt).toBe(true);
    expect(o.excludedHouses).toEqual([expect.objectContaining({ houseId: "p", legalBasis: "조특법 §71의2①" })]);
    expect(o.undetermined).not.toContain("71-2-pop-decline-unconfirmed");
  });

  it("R-2 D2 — ④ 인구감소 토글을 켜든 비워 두든(자동판정) 같은 비과세다 (④ 답은 중과 주택 수와 §71의2에 함께 쓰인다 — 켜면 자동판정과 같은 값)", async () => {
    for (const patch of [
      { isPopulationDeclineArea: true, populationAreaType: "decline" },
      {},
    ]) {
      const o = await observeCase(menu(patch));
      expect(o.isExempt).toBe(true);
    }
  });

  it("R-3 대조군 — 인구감소지역이 아닌 곳(노원)이면 같은 사실도 과세", async () => {
    const o = await observeCase(menu({ regionCode: "1135010500", region: "capital" }));
    expect(o.isExempt).toBe(false);
  });

  it("R-4 12억 초과는 안분 과세 (전액 과세가 아니다)", async () => {
    const o = await observeCase(menu({}, { contractTotalPrice: "1500000000" }));
    expect(o.isExempt).toBe(false);
    expect(o.isPartialExempt).toBe(true);
  });

  it("R-5 모름 → 과세 + 확인 필요 · 결론을 가르지 않으면 고지 없음", async () => {
    const un = await observeCase(menu({ popDeclSoleAtAcquisition: "unknown" }));
    expect(un.isExempt).toBe(false);
    expect(un.undetermined).toContain("71-2-pop-decline-unconfirmed");
    // 짝: 양도 주택 보유 2년 미달로 어차피 과세면 모름이어도 고지하지 않는다
    const moot = await observeCase(menu({ popDeclSoleAtAcquisition: "unknown" }, { transferDate: "2024-12-01" }, { acquisitionDate: "2024-02-01" }));
    expect(moot.isExempt).toBe(false);
    expect(moot.undetermined).not.toContain("71-2-pop-decline-unconfirmed");
  });

  it("R-6 가액 미입력 → 과세 + 확인 필요 / 증여 취득 → 같다", async () => {
    for (const patch of [{ acquisitionOfficialPrice: "" }, { popDeclAcquiredByGift: "yes" }]) {
      const o = await observeCase(menu(patch));
      expect(o.isExempt).toBe(false);
      expect(o.undetermined).toContain("71-2-pop-decline-unconfirmed");
    }
  });

  it("R-6b 증여 취득 — 증여자가 별도세대면 비과세 · 같은 세대·모름·미답이면 과세 + 확인 필요 (결정 #42-2)", async () => {
    const sep = await observeCase(menu({ popDeclAcquiredByGift: "yes", popDeclDonorHousehold: "separate" }));
    expect(sep.validationErrors).toEqual([]);
    expect(sep.isExempt).toBe(true);
    expect(sep.excludedHouses).toEqual([expect.objectContaining({ houseId: "p", legalBasis: "조특법 §71의2①" })]);
    for (const v of ["same", "unknown", undefined]) {
      const o = await observeCase(menu({ popDeclAcquiredByGift: "yes", popDeclDonorHousehold: v }));
      expect(o.isExempt, String(v)).toBe(false);
      expect(o.undetermined, String(v)).toContain("71-2-pop-decline-unconfirmed");
    }
  });

  it("R-7 종전 주택이 인구감소지역주택보다 늦게 기록된 사례 — 권리 유래 선언으로 비과세", async () => {
    const base = menu({ popDeclPriorRight: "yes", popDeclPriorRightDate: "2023-12-01" }, {}, { acquisitionDate: "2024-06-01" });
    const o = await observeCase(base);
    expect(o.isExempt).toBe(true);
    const no = await observeCase(menu({ popDeclPriorRight: "no" }, {}, { acquisitionDate: "2024-06-01" }));
    expect(no.isExempt).toBe(false);
  });
});

// ─── 판정 메뉴 — 입주권 양도(§89①4호) ─────────────────────────────────────────────
/**
 * 법률이 4호를 직접 적는다(「…「소득세법」 제89조제1항제3호 또는 제4호를 적용한다」) — 입주권 가·나목의 「다른 주택」에서도 뺀다.
 * 🔴 수정 전: 명부 도출 §71의2가 가·나목 복사본 제외(`oneRightInputAfterSpecialActExclusionOf`)에 들어오지 않아 노원 대조군과 같은 과세였다.
 */
const RIGHT_ASSET = {
  assetKind: "right_to_move_in",
  redevSubject: "right",
  redevExemptionEligibleAtApproval: "yes",
  acquisitionDate: "2010-03-15",
  redevApprovalDate: "2023-05-15",
  regionCode: NOWON,
};
const rightMenu = (house: Record<string, unknown> = {}, top: Record<string, unknown> = {}) =>
  menu(house, { transferDate: "2026-06-15", ...top }, RIGHT_ASSET);

describe("RS-7 판정 메뉴 route(입주권 양도) — 관심지역 갭 구간 취득은 양도일 2026-02-27 경계 (결정 #42-3)", () => {
  // 입주권 양도는 일시적 2주택(§155①)이 받쳐 주지 않아 §71의2 적용 여부가 결론을 가른다.
  const gap = { region: "non_capital", regionCode: GANGNEUNG, acquisitionDate: "2026-01-05", acquisitionOfficialPrice: "300000000" };
  it("2026-02-27 양도 → 가목 비과세 · 명세에 §71의2 행 / 2026-02-26 양도 → 과세 + 확인 필요 (경계 ±1일)", async () => {
    const on = await observeCase(rightMenu(gap, { transferDate: "2026-02-27" }));
    expect(on.validationErrors).toEqual([]);
    expect(on.isExempt).toBe(true);
    expect(on.excludedHouses).toEqual([expect.objectContaining({ houseId: "p", legalBasis: "조특법 §71의2①" })]);
    expect(on.undetermined).not.toContain("71-2-pop-decline-unconfirmed");
    const before = await observeCase(rightMenu(gap, { transferDate: "2026-02-26" }));
    expect(before.isExempt).toBe(false);
    expect(before.excludedHouses).toEqual([]);
    expect(before.undetermined).toContain("71-2-pop-decline-unconfirmed");
  });
});

describe("RS 판정 메뉴 — 입주권 양도에도 같은 의제 (결정 #42 「입주권 양도(§89①4호)에도 적용」)", () => {
  it("RS-1 평창 인구감소지역주택(2억) + 입주권 양도 8억 → 가목 비과세 · 명세에 §71의2 행 (수정 전 과세 · 제외 0건)", async () => {
    const o = await observeCase(rightMenu());
    expect(o.validationErrors).toEqual([]);
    expect(o.isExempt).toBe(true);
    expect(o.appliedExceptions).toContain("one_right_89_1_4_ga");
    expect(o.excludedHouses).toEqual([expect.objectContaining({ houseId: "p", legalBasis: "조특법 §71의2①" })]);
    expect(o.undetermined).not.toContain("71-2-pop-decline-unconfirmed");
  });

  it("RS-2 대조군 — 인구감소지역이 아닌 곳(노원)이면 같은 사실도 과세 · 제외 없음", async () => {
    const o = await observeCase(rightMenu({ regionCode: NOWON, region: "capital" }));
    expect(o.isExempt).toBe(false);
    expect(o.excludedHouses).toEqual([]);
  });

  it("RS-3 12억 초과 입주권은 안분 과세 (전액 과세가 아니다)", async () => {
    const o = await observeCase(rightMenu({}, { contractTotalPrice: "1500000000" }));
    expect(o.isExempt).toBe(false);
    expect(o.isPartialExempt).toBe(true);
  });

  it("RS-4 모름 → 과세 + 확인 필요 · 명세에 제외 없음", async () => {
    const o = await observeCase(rightMenu({ popDeclSoleAtAcquisition: "unknown" }));
    expect(o.isExempt).toBe(false);
    expect(o.excludedHouses).toEqual([]);
    expect(o.undetermined).toContain("71-2-pop-decline-unconfirmed");
  });

  it("RS-5 결론을 가르지 않으면 고지 없음 — 인가일 현재 요건 미선언(어차피 과세) · 가목이 이미 성립(사실을 다 답함)", async () => {
    const moot = await observeCase(
      menu({ popDeclSoleAtAcquisition: "unknown" }, { transferDate: "2026-06-15" }, { ...RIGHT_ASSET, redevExemptionEligibleAtApproval: "no" }),
    );
    expect(moot.isExempt).toBe(false);
    expect(moot.undetermined).not.toContain("71-2-pop-decline-unconfirmed");
    expect((await observeCase(rightMenu())).undetermined).not.toContain("71-2-pop-decline-unconfirmed");
  });

  it("RS-6 모름이어도 나목(그 1주택 취득일부터 3년 이내)이 이미 성립하면 비과세 · 고지 없음", async () => {
    const o = await observeCase(
      menu({ popDeclSoleAtAcquisition: "unknown" }, { transferDate: "2026-06-15" }, { ...RIGHT_ASSET, redevOtherHouseAcquisitionDate: "2024-03-01" }),
    );
    expect(o.isExempt).toBe(true);
    expect(o.appliedExceptions).toContain("one_right_89_1_4_na");
    expect(o.undetermined).not.toContain("71-2-pop-decline-unconfirmed");
  });
});

// ─── 겸용 경로 ──────────────────────────────────────────────────────────────────
describe("M 겸용주택 경로 — runHouseCountExclusionStep을 타지 않아 따로 연결한다", () => {
  const TRANSFER = D("2026-06-01");
  const PRICE = 1_000_000_000;
  const run2 = (pop: Record<string, unknown>, extra: Partial<MixedUseAssetInput> = {}) =>
    calcMixedUseTransferTax(
      PRICE,
      TRANSFER,
      {
        ...mixedUseCase14(),
        isOneHouseExempt: false,
        isOneHousehold: true,
        householdHousingCountForExclusion: 2,
        multiHouse: {
          houses: [
            makeHouseInfo("selling", { acquisitionDate: D("1997-09-12"), regionCode: NOWON }),
            makeHouseInfo("p", {
              acquisitionDate: D("2024-03-01"),
              regionCode: PYEONGCHANG,
              acquisitionOfficialPrice: 200_000_000,
              popDeclSoleAtAcquisition: "yes",
              popDeclAcquiredByGift: "no",
              ...pop,
            }),
          ],
          sellingHouseId: "selling",
          presaleRights: [],
          isOneHousehold: true,
          isRegulatedArea: false,
        },
        ...extra,
      } as MixedUseAssetInput,
      makeMockRates(),
    );
  it("M-1 인구감소지역주택을 뺀 1주택 — 주택분 12억 이하 비과세 (대조: 모름이면 종전 과세)", () => {
    const r = run2({});
    expect(r.calculationRoute.highValueRule).toBe("below_threshold_exempt");
    const un = run2({ popDeclSoleAtAcquisition: "unknown" });
    expect(un.calculationRoute.highValueRule).toBe("non_one_house_full_taxation");
    expect(un.total.taxBase).toBeGreaterThan(r.total.taxBase);
  });
});

// ─── 계산기 route ───────────────────────────────────────────────────────────────
describe("C 계산기 — 같은 사실, 같은 결론 + 중과 13·15호 추종 (하위 결정 가)", () => {
  const calc = async (pop: Record<string, unknown>) => {
    const f = createDefaultTransferFormData();
    f.transferDate = "2027-06-01";
    f.isOneHousehold = true;
    f.contractTotalPrice = "2000000000";
    f.householdNoPresaleRightsConfirmed = true;
    f.householdNoOtherHousesConfirmed = true;
    f.residencePeriodMonths = "60";
    Object.assign(f.assets[0], {
      assetKind: "housing",
      acquisitionCause: "purchase",
      acquisitionDate: "2015-03-15",
      actualSalePrice: "2000000000",
      fixedAcquisitionPrice: "1500000000",
      addressJibun: "x",
      regionCode: "1168010100",
      residenceInputMode: "direct",
      residencePeriods: [],
      residencePeriodMonthsAsset: "60",
    });
    f.houses = [
      {
        id: "p",
        region: "non_capital",
        regionCode: PYEONGCHANG,
        acquisitionDate: "2024-03-01",
        officialPrice: "400000000",
        acquisitionOfficialPrice: "400000000",
        isInherited: false,
        isLongTermRental: false,
        isApartment: false,
        isOfficetel: false,
        isUnsoldHousing: false,
        acquisitionOrigin: "general",
        ...pop,
      } as never,
    ];
    let body: Record<string, unknown> = {};
    const realFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (_u: unknown, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return { ok: true, json: async () => ({ data: { mode: "single", result: {} } }) } as unknown as Response;
    }) as never;
    try {
      await callTransferTaxAPI(f);
    } catch {
      /* 본문만 본다 */
    } finally {
      globalThis.fetch = realFetch;
    }
    const res = await SINGLE(
      new NextRequest("http://localhost/api/calc/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
        body: JSON.stringify(body),
      }),
    );
    const json = (await res.json()) as {
      data: {
        result: {
          totalTax: number;
          isPartialExempt: boolean;
          warnings: string[];
          multiHouseSurchargeEvaluation?: { surchargeType: string; exclusionReasons: { type: string; detail: string }[] };
        };
      };
    };
    return { body, status: res.status, r: json.data.result };
  };

  it("C-1 사실을 답하면 12억 초과 안분 과세 + 다주택 중과 없음(15호 추종) · ④ body에 새 사실이 실린다", async () => {
    const { body, r } = await calc({ popDeclSoleAtAcquisition: "yes", popDeclAcquiredByGift: "no" });
    expect((body as { houses: Record<string, unknown>[] }).houses.find((h) => h.id === "p")).toMatchObject({
      popDeclSoleAtAcquisition: "yes",
      popDeclAcquiredByGift: "no",
    });
    expect(r).toMatchObject({ totalTax: 14_124_000, isPartialExempt: true });
    expect(r.multiHouseSurchargeEvaluation?.surchargeType).toBe("none");
    expect(r.multiHouseSurchargeEvaluation?.exclusionReasons[0].detail).toContain("조특법 §71의2①");
  });

  it("C-3 증여 + 별도세대 → body에 싣고 안분 과세 · 같은 세대 → 전액 과세 + 경고 · 증여가 아니면 낡은 세대 답은 body에 싣지 않는다 (결정 #42-2)", async () => {
    const sep = await calc({ popDeclSoleAtAcquisition: "yes", popDeclAcquiredByGift: "yes", popDeclDonorHousehold: "separate" });
    expect((sep.body as { houses: Record<string, unknown>[] }).houses.find((h) => h.id === "p")).toMatchObject({
      popDeclAcquiredByGift: "yes",
      popDeclDonorHousehold: "separate",
    });
    expect(sep.r).toMatchObject({ totalTax: 14_124_000, isPartialExempt: true });
    const same = await calc({ popDeclSoleAtAcquisition: "yes", popDeclAcquiredByGift: "yes", popDeclDonorHousehold: "same" });
    expect(same.r).toMatchObject({ totalTax: 299_816_000, isPartialExempt: false });
    expect(same.r.warnings.join(" ")).toContain("조특법 §71의2①");
    const stale = await calc({ popDeclSoleAtAcquisition: "yes", popDeclAcquiredByGift: "no", popDeclDonorHousehold: "same" });
    const stalePayload = (stale.body as { houses: Record<string, unknown>[] }).houses.find((h) => h.id === "p")!;
    expect(stalePayload.popDeclDonorHousehold).toBeUndefined();
    expect(stale.r).toMatchObject({ totalTax: 14_124_000, isPartialExempt: true });
  });

  it("C-2 모름 → 안분 아닌 전액 과세 + 다주택 중과 + 확인 필요 경고 (수정 전과 같은 세액 299,816,000)", async () => {
    const { r } = await calc({ popDeclSoleAtAcquisition: "unknown", popDeclAcquiredByGift: "no" });
    expect(r).toMatchObject({ totalTax: 299_816_000, isPartialExempt: false });
    expect(r.multiHouseSurchargeEvaluation?.surchargeType).toBe("multi_house_2");
    expect(r.warnings.join(" ")).toContain("조특법 §71의2①");
  });
});

// ─── 계산기 — 입주권 양도(§166 분기) ──────────────────────────────────────────────
describe("CR 계산기 입주권 양도 — 판정 메뉴와 같은 사실, 같은 결론 (결정 #42 · 결정 #2 같은 함수)", () => {
  /** 판정 메뉴 폼 → 전달 → 계산기 폼. 판정 메뉴가 묻지 않는 §166 산식 입력만 채운다(`right-sale-special-exclusion-calc.anchor.test.ts`와 같다). */
  const calcFormOf = (c: RulingCase): TransferFormData => {
    const f = { ...createDefaultTransferFormData(), ...toTransferFormPatch(buildCaseForm(c)) } as TransferFormData;
    return {
      ...f,
      assets: [
        {
          ...f.assets[0], noResidenceDeclared: true,
          fixedAcquisitionPrice: "300,000,000",
          redevSubject: "right",
          redevApprovalDate: RIGHT_ASSET.redevApprovalDate,
          redevApprovalLawBasis: "urban_renovation_art_74",
          redevRightsValue: "500,000,000",
          redevSettlementDirection: "pay",
          redevSettlementAmount: "50,000,000",
          redevOriginalAssetType: "housing",
        },
      ],
    } as TransferFormData;
  };
  type R = {
    isExempt?: boolean;
    totalTax?: number;
    warnings?: string[];
    specialHouseExclusionDetail?: { entries: { article: string; houseId?: string; eligible: boolean }[] };
  };
  const calcRight = async (c: RulingCase) => {
    let body: Record<string, unknown> = {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: string, init?: RequestInit) => {
        body = JSON.parse(String(init?.body));
        return { ok: true, json: async () => ({ mode: "single", result: {} }) } as unknown as Response;
      }),
    );
    try {
      await callTransferTaxAPI(calcFormOf(c));
    } finally {
      vi.unstubAllGlobals();
    }
    const res = await SINGLE(
      new NextRequest("http://localhost/api/calc/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
        body: JSON.stringify(body),
      }),
    );
    const json = (await res.json()) as { data?: { result?: R }; error?: unknown };
    expect(res.status, JSON.stringify(json.error ?? "").slice(0, 300)).toBe(200);
    return { body, r: json.data!.result! };
  };

  it("CR-1 평창 인구감소지역주택(2억) + 입주권 양도 8억 → 비과세 0 · 명세에 §71의2 행 · ④ body에 사실이 실린다 (수정 전 과세 245,751,000)", async () => {
    const { body, r } = await calcRight(rightMenu());
    expect((body as { houses: Record<string, unknown>[] }).houses.find((h) => h.id === "p")).toMatchObject({
      popDeclSoleAtAcquisition: "yes",
      popDeclAcquiredByGift: "no",
    });
    expect(r.isExempt).toBe(true);
    expect(r.totalTax).toBe(0);
    expect(r.specialHouseExclusionDetail?.entries).toEqual([
      expect.objectContaining({ article: POP_DECLINE_71_2_ARTICLE, houseId: "p", eligible: true }),
    ]);
  });

  it("CR-6 ①3호(청주 2027-02-01 취득) — 과세 + 확인 필요 경고 1건, 명세 카드에는 싣지 않는다 (법률 제22152호 · 시행령 미공포)", async () => {
    const { r } = await calcRight(rightMenu({ regionCode: CHEONGJU, acquisitionDate: "2027-02-01" }, { transferDate: "2030-06-01" }));
    expect(r.isExempt).toBe(false);
    expect((r.warnings ?? []).filter((w) => w.includes("시행령이 아직 공포되지 않아"))).toHaveLength(1);
    expect(r.specialHouseExclusionDetail).toBeUndefined();
  });

  it("CR-2 대조군 노원 → 과세 245,751,000 · 명세 없음", async () => {
    const { r } = await calcRight(rightMenu({ regionCode: NOWON, region: "capital" }));
    expect(r.isExempt).toBe(false);
    expect(r.totalTax).toBe(245_751_000);
    expect(r.specialHouseExclusionDetail).toBeUndefined();
  });

  it("CR-3 모름 → 과세(대조군과 같은 세액) + 판정 메뉴와 같은 확인 필요 경고 · 결론을 가르지 않으면(인가일 요건 미선언) 경고 없음", async () => {
    const { r } = await calcRight(rightMenu({ popDeclSoleAtAcquisition: "unknown" }));
    expect(r.isExempt).toBe(false);
    expect(r.totalTax).toBe(245_751_000);
    expect((r.warnings ?? []).filter((w) => w.includes("§71의2①(인구감소지역주택을 소유주택이 아닌 것으로 봄) 후보가 있으나 적용하지 않았습니다"))).toHaveLength(1);
    const moot = await calcRight(
      menu({ popDeclSoleAtAcquisition: "unknown" }, { transferDate: "2026-06-15" }, { ...RIGHT_ASSET, redevExemptionEligibleAtApproval: "no" }),
    );
    expect((moot.r.warnings ?? []).join(" ")).not.toContain("§71의2①");
  });

  it("CR-5 관심지역 갭 구간 취득(2026-01-05) — 양도일 2026-02-27이면 비과세 0 · 명세 §71의2 / 2026-02-26이면 과세 + 확인 필요 경고 (결정 #42-3 · 계산기 경로)", async () => {
    const gap = { region: "non_capital", regionCode: GANGNEUNG, acquisitionDate: "2026-01-05", acquisitionOfficialPrice: "300000000" };
    const on = await calcRight(rightMenu(gap, { transferDate: "2026-02-27" }));
    expect(on.r.isExempt).toBe(true);
    expect(on.r.totalTax).toBe(0);
    expect(on.r.specialHouseExclusionDetail?.entries).toEqual([expect.objectContaining({ article: POP_DECLINE_71_2_ARTICLE, houseId: "p", eligible: true })]);
    const before = await calcRight(rightMenu(gap, { transferDate: "2026-02-26" }));
    expect(before.r.isExempt).toBe(false);
    expect((before.r.warnings ?? []).filter((w) => w.includes("§71의2①(인구감소지역주택을 소유주택이 아닌 것으로 봄) 후보가 있으나 적용하지 않았습니다"))).toHaveLength(1);
  });

  it("CR-4 ⑤ 질문 노출 — 계산기는 주택·재개발 완공 아파트·조합원입주권 양도에서 연다 (분양권·토지는 닫는다)", () => {
    for (const k of ["housing", "redevelopment_apt", "right_to_move_in"]) expect(popDeclineQuestionAsset(k), k).toBe(true);
    for (const k of ["presale_right", "land", undefined]) expect(popDeclineQuestionAsset(k), String(k)).toBe(false);
  });
});
