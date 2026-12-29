/**
 * 증여세 부담부증여 화면 결함 조사(2026-12-30) 2·3·5번 — 이월과세 차단 · 직접 입력 주소의 조정대상지역 판정 · 날짜 순서.
 * 1번(같은 세대 수증자)은 `__tests__/api/donee-same-household-155.route.anchor.test.ts`.
 */
import { describe, it, expect } from "vitest";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM, type FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { giftBurdenedCarryoverApplies } from "@/lib/calc/gift-burdened-received-by-gift";
import { calcStoredRegulatedFlags } from "@/lib/calc/effective-regulated-at-acquisition";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { BurdenedGiftTransferTaxInput } from "@/lib/tax-engine/types/inheritance-gift-estate.types";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { RH_ANSWERED_NO } from "./_helpers/phrp-154-10-answer";

type Bgt = Partial<BurdenedGiftTransferTaxInput>;
const item = (bgt: Bgt, estateAddress?: EstateItem["estateAddress"], category = "real_estate_apartment"): EstateItem =>
  ({
    id: "apt-1", category, name: "테스트 자산", standardPrice: 300_000_000, leaseDeposit: 150_000_000, mortgageAmount: 0,
    assumedDebtForGift: 150_000_000, monthlyRent: 0, estateAddress,
    burdenedGiftTransferTax: {
      acquisitionDate: new Date("2018-09-01"), standardPriceAtAcquisition: 150_000_000, isOneHousehold: true, rentalHousingException: RH_ANSWERED_NO,
      householdHousingCount: 1, residencePeriodMonths: 0, ...bgt,
    },
  }) as EstateItem;
const form = (it0: EstateItem, giftDate = "2025-06-01", donor = "father"): FormState =>
  ({ ...INITIAL_FORM, giftDate, donor, giftItems: [it0] }) as FormState;
const err = (bgt: Bgt, giftDate?: string, category?: string) => validateStep(1, form(item(bgt, undefined, category), giftDate)) ?? "";

describe("2번 — 증여받은 자산의 이월과세", () => {
  it("관계를 고르지 않으면 막는다", () => {
    expect(err({ receivedByGift: true })).toContain("누구에게 증여받았는지 선택하세요");
  });
  it.each(["spouse", "lineal"] as const)("%s에게 10년 안에 받은 자산은 막고 계산기로 안내한다 — 토지도 같다", (from) => {
    const received: Bgt = { receivedByGift: true, receivedGiftFrom: from, acquisitionDate: new Date("2023-05-01") };
    expect(err(received)).toContain("§97의2");
    expect(err(received, "2025-06-01", "real_estate_land")).toContain("§97의2");
  });
  it("그 밖의 사람에게 받았거나 상속으로 답했으면 막지 않는다", () => {
    expect(err({ receivedByGift: true, receivedGiftFrom: "other", acquisitionDate: new Date("2023-05-01") })).toBe("");
    expect(giftBurdenedCarryoverApplies({ receivedByGift: true, receivedGiftFrom: "spouse", acquisitionCause: "inheritance", acquisitionDate: new Date("2023-05-01") }, "2025-06-01")).toBe(false);
  });
  it("기간 경계 — 2022.12.31. 이전 증여분 5년 · 2023.1.1. 이후 10년(말일 포함)", () => {
    const at = (received: string, gift: string) =>
      giftBurdenedCarryoverApplies({ receivedByGift: true, receivedGiftFrom: "spouse", acquisitionDate: new Date(received) }, gift);
    expect([at("2020-08-01", "2025-08-01"), at("2020-08-01", "2025-08-02")]).toEqual([true, false]);
    expect([at("2023-01-01", "2033-01-01"), at("2023-01-01", "2033-01-02")]).toEqual([true, false]);
  });
});

describe("3번 — 직접 입력한 주소(법정동코드 없음)", () => {
  const ADDRESS = { jibun: "서울특별시 강남구 역삼동 12-34", pnu: "" } as EstateItem["estateAddress"];
  const body = (bgt: Bgt, giftDate: string, address = ADDRESS) =>
    buildGiftBurdenedTransferBody(item(bgt, address), form(item(bgt, address), giftDate)) as { isRegulatedArea: boolean; wasRegulatedAtAcquisition: boolean };
  it("안 만진 두 토글을 계산기와 같은 값으로 판정한다", () => {
    for (const [acq, gift] of [["2018-09-01", "2025-06-01"], ["2015-01-01", "2025-06-01"], ["2018-09-01", "2016-06-01"]]) {
      const calc = calcStoredRegulatedFlags({
        assets: [{ assetKind: "housing", addressJibun: ADDRESS!.jibun, acquisitionDate: acq, acquisitionCause: "purchase" }],
        transferDate: gift,
      } as unknown as TransferFormData);
      expect(body({ acquisitionDate: new Date(acq) }, gift)).toMatchObject(calc);
    }
    expect(body({}, "2025-06-01")).toMatchObject({ isRegulatedArea: true, wasRegulatedAtAcquisition: true });
  });
  it("직접 만진 토글은 그 선택을 따른다", () => {
    expect(body({ isRegulatedArea: false, wasRegulatedAtAcquisition: false }, "2025-06-01")).toMatchObject({ isRegulatedArea: false, wasRegulatedAtAcquisition: false });
  });
  it("주소가 없으면 종전대로 저장값이다", () => {
    expect(body({}, "2025-06-01", {} as EstateItem["estateAddress"])).toMatchObject({ isRegulatedArea: false, wasRegulatedAtAcquisition: false });
  });
});

describe("5번 — 날짜 순서", () => {
  const TEMP = (d: string): Bgt => ({
    householdHousingCount: 2, doneeSameHousehold: false,
    temporaryTwoHouse: { previousAcquisitionDate: new Date("2018-09-01"), newAcquisitionDate: new Date(d) },
  });
  it("취득일이 증여일과 같거나 늦으면 막는다", () => {
    expect(err({ acquisitionDate: new Date("2025-06-01") })).toContain("증여일(2025-06-01)보다 이전이어야");
    expect(err({ acquisitionDate: new Date("2025-05-31") })).not.toContain("보다 이전이어야");
  });
  it("신규 주택 취득일이 증여일과 같거나 늦으면 막는다", () => {
    expect(err(TEMP("2025-06-01"))).toContain("신규 주택 취득일(2025-06-01)");
    expect(err(TEMP("2025-05-31"))).toBe("");
  });
});

describe("1번 ⑧ — 받는 사람의 세대", () => {
  const TEMP: Bgt = {
    householdHousingCount: 2,
    temporaryTwoHouse: { previousAcquisitionDate: new Date("2018-09-01"), newAcquisitionDate: new Date("2024-01-01") },
  };
  it("특례 사실이 있는데 답이 없으면 막는다 — 배우자·답변·특례 사실 없음은 통과", () => {
    expect(err(TEMP)).toContain("같은 세대인지 선택하세요");
    expect(err({ ...TEMP, doneeSameHousehold: true })).toBe("");
    expect(validateStep(1, form(item(TEMP), "2025-06-01", "spouse")) ?? "").toBe("");
    expect(err({ householdHousingCount: 2 })).toBe("");
  });
});
