/**
 * anchor: 위기 취득 특례(부칙 제14조①)의 취득 경위 배제 — 집행기준 104-0-10(같은 세대원 증여·상속) · 104-0-9(2009.3.15. 이전 소유 상가 원조합원)
 *
 * 사용자 결정(2026-12-13): 집행기준대로 특례 세율을 적용하지 않고 「조세심판원은 특례를 적용한 결정이 있다」 안내를 붙인다.
 * 두 경로(정밀 `HouseInfo` · 명부 없는 fallback `TransferTaxInput`)가 같은 술어(`resolveCrisisOriginBar`)를 읽는지 대조한다.
 *
 * 케이스 매트릭스(조정지역 · 창 안 판정일 · 한시 유예 없음 · 중과 대상):
 *   일반 취득 → 특례(rateSurchargeStatutoryExcluded) / 동일세대 상속 → 중과 + crisisOriginBar(확정) / 별도세대·키 없음 → 특례
 *   피상속인 세대 모름 → 중과 + crisisOriginBar(모름) / 증여 same → 중과 · separate → 특례 · unknown → 중과(모름) · 키 없음 → 특례
 *   상가 원조합원 인가일 ≤ 2009-03-15 → 중과(확정) · 그 뒤·미입력 → 중과(모름) · 창 밖 → 중과(echo 없음)
 */
import { describe, it, expect } from "vitest";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { resolveCrisisOriginBar, crisisOriginFactsOfHouse, crisisOriginFactsOfInput } from "@/lib/tax-engine/multi-house-surcharge-crisis-origin";
import { CRISIS_ACQ_PRE_WINDOW_LAST_DAY, CRISIS_ACQ_EXCLUSION_WINDOW } from "@/lib/tax-engine/legal-codes";
import type { HouseInfo } from "@/lib/tax-engine/types/multi-house-surcharge.types";
import { defaultRules, mockRegulatedHistory, suspensionNone, suspensionActive, makeHouse, makeInput } from "../_helpers/multi-house-mock";
import { baseTransferInput, makeHouseInfo, makeMockRatesWithHouseEngine } from "../_helpers/mock-rates";

const SELLING = "11680"; // 강남구 = 조정대상지역
const D = (s: string) => new Date(s);
const OUTSIDE = D("2026-06-01"); // 한시 유예(2026-05-09) 밖
const CRISIS = D("2010-06-01");

function precise(over: Partial<HouseInfo>, transferDate = OUTSIDE, suspension = suspensionNone) {
  const selling = makeHouse("h1", { regionCode: SELLING, acquisitionDate: CRISIS, ...over });
  const input = makeInput([selling, makeHouse("h2"), makeHouse("h3")], { sellingHouseId: "h1", transferDate });
  return determineMultiHouseSurcharge(input, defaultRules, mockRegulatedHistory, suspension, true);
}
const noticeOf = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes("집행기준 104-0-"));

describe("정밀 경로 — 같은 세대원 상속 (집행기준 104-0-10)", () => {
  const inh = { isInherited: true, inheritedDate: CRISIS };
  it("[I-1] 동일세대 상속 → 특례 배제 안 함 · 중과 · echo 확정 · 안내(충돌 3건 + 예규 1227)", () => {
    const r = precise({ ...inh, decedentSameHouseholdAtInheritance: true });
    expect(r.surchargeApplicable).toBe(true);
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(r.rateSurchargeStatutoryExcluded).toBeUndefined();
    expect(r.crisisOriginBar).toEqual({ kind: "same_household_inheritance", confirmed: true, date: "2010-06-01" });
    const n = noticeOf(r);
    expect(n).toHaveLength(1);
    expect(n[0]).toContain("집행기준 104-0-10");
    expect(n[0]).toContain("조심 2025서0110");
    expect(n[0]).toContain("조심 2025서1957");
    expect(n[0]).toContain("조심 2024서2629");
    expect(n[0]).toContain("조세법령운용과-1227");
    expect(n[0]).toContain("확인이 필요합니다");
    expect(n[0]).not.toContain("(모름)");
  });
  it("[I-2] 별도세대 상속(false) · 키 없음 → 현행 유지(특례 · echo 없음)", () => {
    for (const over of [{ ...inh, decedentSameHouseholdAtInheritance: false }, { ...inh }]) {
      const r = precise(over);
      expect(r.surchargeApplicable).toBe(false);
      expect(r.rateSurchargeStatutoryExcluded).toBe(true);
      expect(r.crisisOriginBar).toBeUndefined();
      expect(noticeOf(r)).toEqual([]);
    }
  });
  it("[I-3] 피상속인 세대 모름(명부 3상태) → 배제 + 모름 고지", () => {
    const r = precise({ ...inh, decedentHouseholdUnconfirmed: true });
    expect(r.surchargeApplicable).toBe(true);
    expect(r.crisisOriginBar).toEqual({ kind: "same_household_inheritance", confirmed: false, date: "2010-06-01" });
    expect(noticeOf(r)[0]).toContain("(모름)");
  });
  it("[I-4] 답이 있으면 모름 표지보다 답이 우선(별도세대 + 모름 표지 → 특례)", () => {
    const r = precise({ ...inh, decedentSameHouseholdAtInheritance: false, decedentHouseholdUnconfirmed: true });
    expect(r.rateSurchargeStatutoryExcluded).toBe(true);
  });
  it("[I-5] 상속이 아닌 행에 동일세대 칸이 남아 있어도 읽지 않는다", () => {
    const r = precise({ isInherited: false, decedentSameHouseholdAtInheritance: true });
    expect(r.rateSurchargeStatutoryExcluded).toBe(true);
    expect(r.crisisOriginBar).toBeUndefined();
  });
});

describe("정밀 경로 — 같은 세대원 증여 (집행기준 104-0-10)", () => {
  it("[G-1] same → 배제 확정", () => {
    const r = precise({ giftDonorHouseholdAtGift: "same" });
    expect(r.surchargeApplicable).toBe(true);
    expect(r.rateSurchargeStatutoryExcluded).toBeUndefined();
    expect(r.crisisOriginBar).toEqual({ kind: "same_household_gift", confirmed: true, date: "2010-06-01" });
    expect(noticeOf(r)[0]).toContain("같은 세대원(증여자)");
  });
  it("[G-2] separate · 키 없음 → 현행 유지", () => {
    expect(precise({ giftDonorHouseholdAtGift: "separate" }).rateSurchargeStatutoryExcluded).toBe(true);
    expect(precise({}).rateSurchargeStatutoryExcluded).toBe(true);
  });
  it("[G-3] unknown → 배제 + 모름 고지", () => {
    const r = precise({ giftDonorHouseholdAtGift: "unknown" });
    expect(r.crisisOriginBar).toEqual({ kind: "same_household_gift", confirmed: false, date: "2010-06-01" });
    expect(noticeOf(r)[0]).toContain("(모름)");
  });
});

describe("정밀 경로 — 상가 원조합원 (집행기준 104-0-9)", () => {
  const shop = { originalMemberNonHouse: true, acquisitionDate: D("2011-05-01") }; // 완공일 = 행 취득일(창 안)
  it("[S-1] 인가일 2009-03-15(경계) → 확정 배제", () => {
    const r = precise({ ...shop, originalMemberApprovalDate: D(CRISIS_ACQ_PRE_WINDOW_LAST_DAY) });
    expect(r.surchargeApplicable).toBe(true);
    expect(r.crisisOriginBar).toEqual({ kind: "original_member_shop", confirmed: true, date: "2011-05-01" });
    expect(noticeOf(r)[0]).toContain("집행기준 104-0-9");
    expect(noticeOf(r)[0]).not.toContain("(모름)");
  });
  it("[S-1b] 안내 문구는 집행기준 본문대로 「재건축」 「상가」만 말한다 — 토지 등으로 넓히지 않는다", () => {
    const r = precise({ ...shop, originalMemberApprovalDate: D(CRISIS_ACQ_PRE_WINDOW_LAST_DAY) });
    expect(noticeOf(r)[0]).toContain("상가를 출자한 원조합원(재건축)");
    expect(noticeOf(r)[0]).not.toContain("상가·토지 등");
  });
  it("[S-2] 인가일 2009-03-16(경계 다음날) · 인가일 없음 → 상가 취득일 모름 → 배제 + 모름 고지", () => {
    for (const over of [{ originalMemberApprovalDate: D("2009-03-16") }, {}]) {
      const r = precise({ ...shop, ...over });
      expect(r.surchargeApplicable).toBe(true);
      expect(r.crisisOriginBar).toEqual({ kind: "original_member_shop", confirmed: false, date: "2011-05-01" });
      expect(noticeOf(r)[0]).toContain("(모름)");
    }
  });
  it("[S-3] 완공일이 창 밖(2013-01-01)이면 원래부터 중과 — echo·안내 없음", () => {
    const r = precise({ ...shop, acquisitionDate: D("2013-01-01"), originalMemberApprovalDate: D("2008-01-01") });
    expect(r.surchargeApplicable).toBe(true);
    expect(r.crisisOriginBar).toBeUndefined();
    expect(noticeOf(r)).toEqual([]);
  });
  it("[S-4] 표지가 없는 일반 행은 인가일 칸이 남아 있어도 읽지 않는다", () => {
    const r = precise({ acquisitionDate: D("2011-05-01"), originalMemberApprovalDate: D("2008-01-01") });
    expect(r.rateSurchargeStatutoryExcluded).toBe(true);
  });
});

describe("창 경계 — 경위 사실이 있어도 창 밖이면 특례 자체가 없다(술어는 빼기만 한다)", () => {
  const facts = { isInherited: true, decedentSameHouseholdAtInheritance: true };
  it.each([
    ["2009-03-15", false, undefined],
    ["2009-03-16", true, "same_household_inheritance"],
    ["2012-12-31", true, "same_household_inheritance"],
    ["2013-01-01", false, undefined],
  ] as const)("[W] 취득 %s → 창 안 %s", (acq, inWindow, kind) => {
    const r = precise({ ...facts, acquisitionDate: D(acq), inheritedDate: D(acq) });
    expect(r.surchargeApplicable).toBe(true); // 어느 쪽이든 중과
    expect(r.rateSurchargeStatutoryExcluded).toBeUndefined();
    expect(r.crisisOriginBar?.kind).toBe(kind);
    expect(CRISIS_ACQ_EXCLUSION_WINDOW.start).toBe("2009-03-16");
    expect(inWindow).toBe(kind !== undefined);
  });
});

describe("판정일 종류 — 지분(share)·주택 출자 원조합원은 경위를 읽지 않는다 (Q-3)", () => {
  it("[K-1] 지분 취득일이 창 안인 행 + 동일세대 상속 → 특례 유지(경위가 지분 취득일의 사실인지 알 수 없다)", () => {
    const r = precise({ isInherited: true, inheritedDate: CRISIS, decedentSameHouseholdAtInheritance: true, acquisitionDate: D("2020-01-01"), shareAcquisitionDate: CRISIS });
    expect(r.rateSurchargeStatutoryExcluded).toBe(true);
    expect(r.crisisOriginBar).toBeUndefined();
  });
  it("[K-2] 주택 출자 원조합원(종전주택 취득일 창 안) + 증여 same → 특례 유지", () => {
    const r = precise({ giftDonorHouseholdAtGift: "same", acquisitionDate: D("2024-01-15"), originalMemberHouseAcquisitionDate: CRISIS });
    expect(r.rateSurchargeStatutoryExcluded).toBe(true);
    expect(r.crisisOriginBar).toBeUndefined();
  });
});

describe("한시 유예 중 — 세율 가산이 없으므로 안내를 내지 않는다", () => {
  it("[Z-1] 유예 활성 · 동일세대 상속 → surchargeApplicable=false · 안내 없음", () => {
    const r = precise({ isInherited: true, inheritedDate: CRISIS, decedentSameHouseholdAtInheritance: true }, D("2025-01-01"), suspensionActive);
    expect(r.isSurchargeSuspended).toBe(true);
    expect(r.surchargeApplicable).toBe(false);
    expect(noticeOf(r)).toEqual([]);
  });
});

describe("술어 · 어댑터 단위", () => {
  it("[U-1] 확정이 모름보다 앞선다", () => {
    expect(resolveCrisisOriginBar({ inheritance: "unknown", gift: "same" })).toEqual({ kind: "same_household_gift", confirmed: true });
    expect(resolveCrisisOriginBar({ gift: "separate" })).toBeUndefined();
    expect(resolveCrisisOriginBar(undefined)).toBeUndefined();
  });
  it("[U-2] 두 어댑터가 같은 사실을 같은 모양으로 옮긴다", () => {
    const house = makeHouse("h", { isInherited: true, decedentSameHouseholdAtInheritance: true });
    const input = { acquisitionCause: "inheritance" as const, decedentSameHouseholdBeforeInheritance: true, giftHouseholdBasis: undefined, giftDonorHouseholdAtGift: undefined };
    expect(crisisOriginFactsOfHouse(house)).toEqual(crisisOriginFactsOfInput(input));
    const gHouse = makeHouse("h", { giftDonorHouseholdAtGift: "unknown" });
    expect(crisisOriginFactsOfHouse(gHouse)).toEqual(crisisOriginFactsOfInput({ ...input, acquisitionCause: "gift", decedentSameHouseholdBeforeInheritance: undefined, giftDonorHouseholdAtGift: "unknown" }));
  });
});

// ── 명부 없는 fallback ↔ 정밀(명부) 경로 parity — 같은 사실, 같은 결론 ───────────────────────────
const rates = makeMockRatesWithHouseEngine();
type Facts = Partial<Parameters<typeof baseTransferInput>[0]>;
function calc(roster: boolean, facts: Facts, rosterFacts: Partial<HouseInfo>, acq = "2010-06-01") {
  return calculateTransferTax(
    baseTransferInput({
      propertyType: "housing",
      transferPrice: 900_000_000,
      acquisitionPrice: 300_000_000,
      acquisitionDate: D(acq),
      transferDate: OUTSIDE,
      isRegulatedArea: true,
      householdHousingCount: 2,
      isOneHousehold: true,
      residencePeriodMonths: 0,
      ...facts,
      ...(roster
        ? {
            sellingHouseId: "s",
            houses: [
              makeHouseInfo("s", { acquisitionDate: D(acq), regionCode: "4129010100", ...rosterFacts } as never),
              makeHouseInfo("o1", { acquisitionDate: D("1990-01-01") } as never),
            ],
          }
        : {}),
    } as never),
    rates,
  );
}
const GIFT_BASIS = { giftDate: D("2010-06-01"), donorAcquisitionDate: D("2000-01-01") };

describe("fallback ↔ 정밀 parity", () => {
  it("[P-0] 대조군: 일반 취득 2010-06-01 — 두 경로 모두 특례(세율 배제 · echo 없음)", () => {
    const a = calc(true, {}, {});
    const b = calc(false, {}, {});
    expect(a.rateSurchargeStatutoryExcluded).toBe(true);
    expect(b.rateSurchargeStatutoryExcluded).toBe(true);
    expect(b.appliedRate).toBe(a.appliedRate);
    expect(a.crisisOriginBar).toBeUndefined();
    expect(b.crisisOriginBar).toBeUndefined();
  });

  const cases: Array<[string, Facts, Partial<HouseInfo>, "same_household_inheritance" | "same_household_gift" | undefined, boolean | undefined]> = [
    ["동일세대 상속", { acquisitionCause: "inheritance", decedentSameHouseholdBeforeInheritance: true } as Facts, { isInherited: true, inheritedDate: CRISIS, decedentSameHouseholdAtInheritance: true }, "same_household_inheritance", true],
    ["별도세대 상속", { acquisitionCause: "inheritance", decedentSameHouseholdBeforeInheritance: false } as Facts, { isInherited: true, inheritedDate: CRISIS, decedentSameHouseholdAtInheritance: false }, undefined, undefined],
    ["증여 + 계속 같은 세대", { acquisitionCause: "gift", giftHouseholdBasis: { ...GIFT_BASIS, continuousSameHousehold: true, householdHoldingStartDate: D("2001-01-01") } } as Facts, { giftDonorHouseholdAtGift: "same" }, "same_household_gift", true],
    ["증여 + 당시 같은 세대 후 분리(same)", { acquisitionCause: "gift", giftHouseholdBasis: { ...GIFT_BASIS, continuousSameHousehold: false }, giftDonorHouseholdAtGift: "same" } as Facts, { giftDonorHouseholdAtGift: "same" }, "same_household_gift", true],
    ["증여 + 당시 별도세대(separate)", { acquisitionCause: "gift", giftHouseholdBasis: { ...GIFT_BASIS, continuousSameHousehold: false }, giftDonorHouseholdAtGift: "separate" } as Facts, { giftDonorHouseholdAtGift: "separate" }, undefined, undefined],
    ["증여 + 모름(unknown)", { acquisitionCause: "gift", giftHouseholdBasis: { ...GIFT_BASIS, continuousSameHousehold: false }, giftDonorHouseholdAtGift: "unknown" } as Facts, { giftDonorHouseholdAtGift: "unknown" }, "same_household_gift", false],
  ];
  it.each(cases)("[P] %s", (_name, facts, rosterFacts, kind, confirmed) => {
    const a = calc(true, facts, rosterFacts);
    const b = calc(false, facts, rosterFacts);
    expect(b.crisisOriginBar?.kind).toBe(kind);
    expect(a.crisisOriginBar?.kind).toBe(kind);
    expect(b.crisisOriginBar?.confirmed).toBe(confirmed);
    expect(a.crisisOriginBar?.confirmed).toBe(confirmed);
    expect(!!b.rateSurchargeStatutoryExcluded).toBe(kind === undefined);
    expect(!!a.rateSurchargeStatutoryExcluded).toBe(kind === undefined);
    expect(b.appliedRate).toBe(a.appliedRate);
    expect(b.calculatedTax).toBe(a.calculatedTax);
    const originNotices = (r: typeof a) => [...new Set([...(r.warnings ?? []), ...(r.multiHouseSurchargeDetail?.warnings ?? [])])].filter((w) => w.includes("집행기준 104-0-10"));
    const nb = originNotices(b);
    const na = originNotices(a);
    expect(nb).toHaveLength(kind ? 1 : 0);
    expect(na).toHaveLength(kind ? 1 : 0);
  });

  it("[P-세액] 배제하면 특례 세율보다 높은 중과 세율(+장특 배제는 양쪽 동일)이 적용된다", () => {
    const base = calc(false, {}, {});
    const barred = calc(false, { acquisitionCause: "gift", giftHouseholdBasis: { ...GIFT_BASIS, continuousSameHousehold: true, householdHoldingStartDate: D("2001-01-01") } } as Facts, {});
    expect(barred.appliedRate).toBeGreaterThan(base.appliedRate);
    expect(barred.longTermHoldingDeduction).toBe(base.longTermHoldingDeduction); // 장특 배제는 특례와 무관하게 존속
  });

  it("[P-창밖] 취득 2013-01-01 — 경위 사실이 있어도 echo 없음(특례 자체가 없다)", () => {
    const f = { acquisitionCause: "gift", giftHouseholdBasis: { giftDate: D("2013-01-01"), donorAcquisitionDate: D("2000-01-01"), continuousSameHousehold: true, householdHoldingStartDate: D("2001-01-01") } } as Facts;
    const b = calc(false, f, {}, "2013-01-01");
    expect(b.crisisOriginBar).toBeUndefined();
    expect(b.rateSurchargeStatutoryExcluded).toBeUndefined();
  });
});
