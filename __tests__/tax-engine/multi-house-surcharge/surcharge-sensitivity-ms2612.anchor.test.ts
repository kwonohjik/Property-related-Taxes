/**
 * anchor — 표 ⑤ 간이 행 민감도 엔진 (MHS2612-MS-29·31·32·33·34·35·47·73 · P-10-a).
 *
 * 같은 함수(`surchargeRowSensitivity`)를 순서대로 고친다: 게이트(위기 취득 · MS-31) → S2 소재지(MS-33) → S3 기한·보유(MS-32)
 * → 구 호 S1(MS-29) → S5 9호 기준시가 미입력(MS-34) → S6 지구 미응답(MS-35). 표의 id 배열을 `toEqual`로 본다.
 * 시료 값은 계획서 P-10 §5.1 표(`proto`·`protoV2` 실측)이고, 이 파일을 먼저 돌려(Pre-Do) 수정 전 값을 실측했다.
 */
import { describe, it, expect } from "vitest";
import { judgeSurchargeRows, rightSaleRowInput } from "@/lib/tax-engine/multi-house-surcharge-narrative";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes";
import { runMultiHouseSurchargeStep } from "@/lib/tax-engine/transfer-tax-judgment-steps";
import { resolveHceGeneralHouseAcquisitionDate } from "@/lib/tax-engine/transfer-tax-precalc";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput } from "../_helpers/mock-rates";

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const GANGNEUNG = "5115010100"; // 비조정
const BUNDANG = "4113510100"; // 수도권 · 6개월 지역
const YEONSU = "2818510100"; // 인천 연수 — 수도권
const HAEUNDAE = "2635010100"; // 부산 해운대 — 수도권 밖
const MAPO = "1144010100"; // 6개월 지역
const GURI = "4131010100"; // 나목4) 표 밖 — 4개월(SR1225-49)
const MAETAN = "4111710100"; // 지구 한정 동

const house = (id: string, regionCode: string | undefined, over: Record<string, unknown> = {}) => ({
  id, acquisitionDate: new Date("2015-01-01"), officialPrice: 500_000_000, region: "capital", regionCode,
  isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, ...over,
});
const ratesAt = (td: Date) => parseRatesFromMap(loadFallbackTransferRates(td));
function input(td: string, houses: object[], over: Partial<TransferTaxInput> = {}): TransferTaxInput {
  return baseTransferInput({
    transferDate: new Date(td), acquisitionDate: new Date("2015-01-01"), isOneHousehold: true, isRegulatedArea: true,
    householdHousingCount: houses.length, residencePeriodMonths: 0,
    houses: houses as TransferTaxInput["houses"], sellingHouseId: "selling", ...over,
  } as Partial<TransferTaxInput>);
}
const rowsOf = (i: TransferTaxInput) => {
  const r = ratesAt(i.transferDate);
  const headline = runMultiHouseSurchargeStep(i, r, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(i))!;
  return judgeSurchargeRows(i, r, headline);
};
const rowOf = (i: TransferTaxInput, id: string) => rowsOf(i).find((x) => x.houseId === id)!;
const ids = (i: TransferTaxInput, id = "h2") => rowOf(i, id).sensitivity.map((s) => s.id);
const msg = (i: TransferTaxInput, sid: string, id = "h2") => rowOf(i, id).sensitivity.find((s) => s.id === sid)?.message ?? "";

const CRISIS = new Date("2010-06-01"); // 위기 취득(2009.3.16.~2012.12.31.)

describe("MHS2612-MS-31 위기 취득 행도 S1~S3를 계산한다", () => {
  it("[SX-31a] 2026-06-01 · 3주택 · 행 서초 2010-06-01(위기) → S1·S3 (S3 마지막 날 2026-09-09)", () => {
    const i = input("2026-06-01", [house("selling", GANGNAM), house("h2", SEOCHO, { acquisitionDate: CRISIS }), house("h3", GANGNAM)]);
    const r = rowOf(i, "h2");
    expect(r.result.surchargeApplicable).toBe(false); // 구별력 — 위기 취득 행
    expect(r.result.surchargeType).not.toBe("none");
    expect(r.sensitivity.map((s) => s.id)).toEqual(["S1", "S3"]);
    expect(msg(i, "S3")).toContain("2026-09-09");
  });
  it("[SX-31b] 같은 세대의 일반 행(서초 2015) — 회귀", () => {
    const i = input("2026-06-01", [house("selling", GANGNAM), house("h2", SEOCHO), house("h3", GANGNAM)]);
    expect(ids(i)).toEqual(["S1", "S3"]);
  });
  it("[SX-31c] 2주택 · 위기 서초 → S1·S3 (S2는 서울+서울이라 게이트)", () => {
    expect(ids(input("2026-06-01", [house("selling", GANGNAM), house("h2", SEOCHO, { acquisitionDate: CRISIS })]))).toEqual(["S1", "S3"]);
  });
  it("[SX-31d] 양도 강릉 + 위기 서초 → S1·S2·S3", () => {
    const i = input("2026-06-01", [house("selling", GANGNEUNG), house("h2", SEOCHO, { acquisitionDate: CRISIS })]);
    expect(ids(i)).toEqual(["S1", "S2", "S3"]);
    expect(msg(i, "S2")).toContain("장기보유특별공제 배제가 풀릴 수 있습니다");
  });
  it("[SX-31e] 2021-06-01 · 2주택 · 위기 서초 → S1 (구 8호 3년 지남 문구 — O-24 단다)", () => {
    const i = input("2021-06-01", [house("selling", GANGNAM), house("h2", SEOCHO, { acquisitionDate: CRISIS })]);
    expect(ids(i)).toEqual(["S1"]);
    expect(msg(i, "S1")).toContain("장기보유특별공제 배제가 풀릴 수 있습니다");
  });
  it("[SX-31g] 3주택 · 위기 행 + 수도권 밖(해운대) 한 채 → S2 없음(재판정은 위기 행의 세율 가산이 아니라 중과 단계로 비교)", () => {
    const hs = () => [house("selling", GANGNAM), house("h2", SEOCHO, { acquisitionDate: CRISIS }), house("h3", HAEUNDAE)];
    expect(ids(input("2026-06-01", hs()))).toEqual(["S1", "S3"]);
    expect(ids(input("2021-06-01", hs()))).toEqual(["S1"]);
  });
  it("[SX-31h] O-29 — S5 꼬리(위기 행 · 기준시가 0 · 2021)", () => {
    const i = input("2021-06-01", [house("selling", GANGNAM), house("h2", SEOCHO, { acquisitionDate: CRISIS, officialPrice: 0, transferOfficialPrice: 0 })]);
    expect(ids(i)).toEqual(["S1", "S5"]);
    expect(msg(i, "S5")).toContain("장기보유특별공제 배제가 풀릴 수 있습니다");
  });
  it("[SX-31f] O-29 — 위기 취득 행의 S1~S3 문구는 「장기보유특별공제 배제」 꼬리, 일반 행은 「중과가 배제될 수 있습니다」", () => {
    const crisis = input("2026-06-01", [house("selling", GANGNAM), house("h2", SEOCHO, { acquisitionDate: CRISIS })]);
    for (const s of ["S1", "S3"]) {
      expect(msg(crisis, s)).toContain("장기보유특별공제 배제가 풀릴 수 있습니다");
      expect(msg(crisis, s)).not.toContain("중과가 배제될 수 있습니다");
    }
    const normal = input("2026-06-01", [house("selling", GANGNAM), house("h2", SEOCHO)]);
    expect(msg(normal, "S1")).toContain("중과가 배제될 수 있습니다");
    expect(msg(normal, "S1")).not.toContain("장기보유특별공제");
  });
  it("[SX-32m] P-03-c — 원조합원 명부 행 B(위기 취득 판정일 2010-05-01)도 위기 취득 행으로 S1이 붙고, 자가 재건축 행은 중과 행 그대로", () => {
    const base = { acquisitionDate: new Date("2024-01-15") };
    const member = input("2026-12-01", [
      house("selling", GANGNAM), house("h2", SEOCHO, { ...base, originalMemberHouseAcquisitionDate: new Date("2010-05-01") }), house("h3", GANGNAM),
    ]);
    const m = rowOf(member, "h2");
    expect(m.result.surchargeApplicable).toBe(false);
    expect(m.result.surchargeType).not.toBe("none");
    expect(m.sensitivity.map((s) => s.id)).toEqual(["S1"]);
    expect(msg(member, "S1")).toContain("장기보유특별공제 배제가 풀릴 수 있습니다");
    const self = input("2026-12-01", [
      house("selling", GANGNAM), house("h2", SEOCHO, { ...base, predecessorHouseAcquisitionDate: new Date("2010-05-01") }), house("h3", GANGNAM),
    ]);
    expect(rowOf(self, "h2").result.surchargeApplicable).toBe(true);
    expect(msg(self, "S1")).toContain("중과가 배제될 수 있습니다");
  });
});

describe("MHS2612-MS-29 2023.2.28. 전 2주택 행의 S1 — 구 호 후보", () => {
  const D = "2021-06-01";
  const inherited = (extra: Record<string, unknown> = {}) => house("selling", GANGNAM, { isInherited: true, inheritedDate: new Date("2010-01-01"), acquisitionDate: new Date("2010-01-01"), ...extra });
  const R8 = MULTI_HOUSE.TEMP_TWO_HOUSE_2HOUSE_BASIS_OLD;
  const R13 = MULTI_HOUSE.INHERITED_GENERAL_HOUSE_2HOUSE_BASIS_OLD;
  const R6 = MULTI_HOUSE.MARRIAGE_MERGE_2HOUSE_BASIS_OLD;
  const R5 = MULTI_HOUSE.PARENTAL_CARE_MERGE_2HOUSE_BASIS_OLD;
  const R14 = MULTI_HOUSE.RENTAL_RESIDENCE_2HOUSE_BASIS_OLD;
  const PAST3 = "3년(공공기관·법인 지방 이전 세대는 5년)이 지났으면";

  it("[SX-29a] H — 양도 강남 상속(2010) + 행 서초 2005 → S1(13호 + 8호 3년 지남)", () => {
    const i = input(D, [inherited(), house("h2", SEOCHO, { acquisitionDate: new Date("2005-01-01") })]);
    expect(ids(i)).toEqual(["S1"]);
    expect(msg(i, "S1")).toContain(R13);
    expect(msg(i, "S1")).toContain(R8);
    expect(msg(i, "S1")).toContain(PAST3);
  });
  it("[SX-29b] H′ — 같은 시료 2019-06-01 → S1(8호 3년 지남만 · 13호 문구 없음 — 13호 시행 전)", () => {
    const i = input("2019-06-01", [inherited(), house("h2", SEOCHO, { acquisitionDate: new Date("2005-01-01") })]);
    expect(ids(i)).toEqual(["S1"]);
    expect(msg(i, "S1")).toContain(R8);
    expect(msg(i, "S1")).not.toContain(R13);
  });
  it("[SX-29c] A — 2021-06-01 · 양도 2020-03-01 + 행 서초 2015 → S1(8호 3년 안)", () => {
    const i = input(D, [house("selling", GANGNAM, { acquisitionDate: new Date("2020-03-01") }), house("h2", SEOCHO)]);
    expect(ids(i)).toEqual(["S1"]);
    expect(msg(i, "S1")).toContain(R8);
    expect(msg(i, "S1")).not.toContain(PAST3);
  });
  it("[SX-29d] A′ — 2019-06-01 · 양도 2017-03-01 + 행 2015 → S1(8호 3년 안)", () => {
    const i = input("2019-06-01", [house("selling", GANGNAM, { acquisitionDate: new Date("2017-03-01") }), house("h2", SEOCHO)]);
    expect(ids(i)).toEqual(["S1"]);
    expect(msg(i, "S1")).not.toContain(PAST3);
  });
  it("[SX-29e] 음성 — 행이 나중 취득(양도 2014 · 행 2015)", () => {
    expect(ids(input(D, [house("selling", GANGNAM, { acquisitionDate: new Date("2014-01-01") }), house("h2", SEOCHO)]))).toEqual([]);
  });
  it("[SX-29f] 양도 2017-03-01(3년 지남) → S1(3년 지남 문구 · 연장 사유)", () => {
    const i = input(D, [house("selling", GANGNAM, { acquisitionDate: new Date("2017-03-01") }), house("h2", SEOCHO, { acquisitionDate: new Date("2016-01-01") })]);
    expect(ids(i)).toEqual(["S1"]);
    expect(msg(i, "S1")).toContain(PAST3);
  });
  it("[SX-29g] 회귀 — 2021 · 3주택은 구 호 분기를 타지 않는다(15호 반사실 그대로)", () => {
    expect(ids(input(D, [house("selling", GANGNAM), house("h2", SEOCHO), house("h3", GANGNAM)]))).toEqual(["S1"]);
  });
  it("[SX-29h] M — 혼인 2019-03-01 · 행 2016 → S1(6호 · 8호 3년 지남)", () => {
    const i = input(D, [house("selling", GANGNAM), house("h2", SEOCHO, { acquisitionDate: new Date("2016-01-01") })], { marriageMerge: { marriageDate: new Date("2019-03-01") } });
    expect(ids(i)).toEqual(["S1"]);
    expect(msg(i, "S1")).toContain(R6);
  });
  it("[SX-29i] 음성 — 혼인 2015-01-01(5년 지남) · 행 2016(혼인 뒤 취득)", () => {
    const i = input(D, [house("selling", GANGNAM), house("h2", SEOCHO, { acquisitionDate: new Date("2016-01-01") })], { marriageMerge: { marriageDate: new Date("2015-01-01") } });
    expect(ids(i)).toEqual([]);
  });
  it("[SX-29i-1] 음성 — 5년 지남만(혼인 2015 · 행 2010은 합가 전 취득 · 양도 주택 2008로 8호 차단) → 6호 기한 거르기 단독 고정", () => {
    const i = input(D, [house("selling", GANGNAM, { acquisitionDate: new Date("2008-01-01") }), house("h2", SEOCHO, { acquisitionDate: new Date("2010-01-01") })], { marriageMerge: { marriageDate: new Date("2015-01-01") } });
    expect(ids(i)).toEqual([]);
  });
  it("[SX-29i-2] 음성 — 5년 안이나 행이 합가 뒤 취득(혼인 2019-03-01 · 행 2020) → 합가일까지 취득 거르기 단독 고정", () => {
    const i = input(D, [house("selling", GANGNAM), house("h2", SEOCHO, { acquisitionDate: new Date("2020-01-01") })], { marriageMerge: { marriageDate: new Date("2019-03-01") } });
    expect(ids(i)).toEqual([]);
  });
  it("[SX-29i-3] 음성 — 구 8호는 실제 소유 2채만(명부 2채 · householdHousingCount 3) → S1 없음", () => {
    const i = input("2021-06-01", [house("selling", GANGNAM, { acquisitionDate: new Date("2020-03-01") }), house("h2", SEOCHO)], { householdHousingCount: 3 });
    expect(ids(i)).toEqual([]);
  });
  it("[SX-29j] P — 동거봉양 2017-01-01 · over_60 → S1(5호)", () => {
    const i = input(D, [house("selling", GANGNAM), house("h2", SEOCHO, { acquisitionDate: new Date("2016-01-01") })], { parentalCareMerge: { mergeDate: new Date("2017-01-01"), parentAge: "over_60" } });
    expect(ids(i)).toEqual(["S1"]);
    expect(msg(i, "S1")).toContain(R5);
  });
  /**
   * MHS2612-P10-V2(사용자 결정 2026-12-08) — 이 상태(합가일 있음 · 연령 없음)는 이제 API 경로에서 닿지 않는다: ⑫가 400으로 막고
   * 계산기 ④는 ③ 섹션이 숨은 폼의 연령 없는 합가일을 싣지 않는다(`parental-care-age-route-block-p10v2.anchor.test.ts`).
   * 엔진 직접 호출 안전망으로 현재 값 `[]`을 고정한다 — 「연령 모름」 확인 필요 문구 분기는 두지 않는다.
   */
  it("[SX-29k] P-10-V2 — 동거봉양 · parentAge 없음 → [] (엔진 직접 호출 전용 상태 — route는 ⑫ 400 · P-04 연령 게이트 뒤 반사실이 뒤집히지 않는다)", () => {
    const i = input(D, [house("selling", GANGNAM), house("h2", SEOCHO, { acquisitionDate: new Date("2016-01-01") })], { parentalCareMerge: { mergeDate: new Date("2017-01-01") } });
    expect(ids(i)).toEqual([]);
  });
  it("[SX-29l] 대조 — 2026-06-01(15호 시기)은 S1 · S3 (S2는 서울+서울 게이트)", () => {
    expect(ids(input("2026-06-01", [house("selling", GANGNAM), house("h2", SEOCHO)]))).toEqual(["S1", "S3"]);
  });
  it("[SX-29n] L01 A1 — 양도 강남 상속(2010, 별도세대) + 행 서초 2015(상속개시 뒤 취득 — §155② 괄호 불충족) → 13호 문구 없이 S1 없음", () => {
    expect(ids(input(D, [inherited(), house("h2", SEOCHO)]))).toEqual([]);
  });
  it("[SX-29o] L01 A2 — 동일세대 상속 · 행 2005 → S1(8호 3년 지남만 · 13호 문구 없음)", () => {
    const i = input(D, [inherited({ decedentSameHouseholdAtInheritance: true }), house("h2", SEOCHO, { acquisitionDate: new Date("2005-01-01") })]);
    expect(ids(i)).toEqual(["S1"]);
    expect(msg(i, "S1")).toContain(R8);
    expect(msg(i, "S1")).not.toContain(R13);
  });
  it("[SX-29p] L01 A3 — 동일세대 모름 → S1(13호 + 8호) — 모름은 거르지 않는다", () => {
    const i = input(D, [inherited({ decedentHouseholdUnconfirmed: true }), house("h2", SEOCHO, { acquisitionDate: new Date("2005-01-01") })]);
    expect(ids(i)).toEqual(["S1"]);
    expect(msg(i, "S1")).toContain(R13);
  });
  it("[SX-29q] L01 C — 혼인 2019-03-01 · 다른 주택 강남 2020-01-01(혼인 뒤 취득) + 행 서초 2016 → S1(8호 3년 안 · 6호 문구 없음)", () => {
    const i = input(D, [house("selling", GANGNAM, { acquisitionDate: new Date("2020-01-01") }), house("h2", SEOCHO, { acquisitionDate: new Date("2016-01-01") })], { marriageMerge: { marriageDate: new Date("2019-03-01") } });
    expect(ids(i)).toEqual(["S1"]);
    expect(msg(i, "S1")).toContain(R8);
    expect(msg(i, "S1")).not.toContain(R6);
  });
  it("[SX-29r] L01 M′ — SX-29h에서 다른 주택이 seller_side(같은 쪽) → []. 짝 counterpart_side → S1(6호)", () => {
    const mk = (origin: string) =>
      input(D, [house("selling", GANGNAM, { mergeOrigin: origin }), house("h2", SEOCHO, { acquisitionDate: new Date("2016-01-01"), mergeOrigin: "seller_side" })], { marriageMerge: { marriageDate: new Date("2019-03-01") } });
    expect(ids(mk("seller_side"))).toEqual([]);
    expect(ids(mk("counterpart_side"))).toEqual(["S1"]);
    expect(msg(mk("counterpart_side"), "S1")).toContain(R6);
  });
  it("[SX-29s] L06 구 14호 — 양도 강남 장기임대 선언(2호 불통과) + 행 서초 2016 → S1(14호)", () => {
    const i = input(D, [house("selling", GANGNAM, { isLongTermRental: true }), house("h2", SEOCHO, { acquisitionDate: new Date("2016-01-01") })]);
    expect(ids(i)).toEqual(["S1"]);
    expect(msg(i, "S1")).toContain(R14);
  });
  it("[SX-29t] L06 음성 — 같은 시료 2020-06-01(구 14호 시행 전)", () => {
    expect(ids(input("2020-06-01", [house("selling", GANGNAM, { isLongTermRental: true }), house("h2", SEOCHO, { acquisitionDate: new Date("2016-01-01") })]))).toEqual([]);
  });
  it("[SX-29-OFF] S04 — SX-29a·h·j를 1세대 아님으로 → 셋 다 S1 없음(Q-4)", () => {
    const a = input(D, [inherited(), house("h2", SEOCHO, { acquisitionDate: new Date("2005-01-01") })], { isOneHousehold: false });
    const h = input(D, [house("selling", GANGNAM), house("h2", SEOCHO, { acquisitionDate: new Date("2016-01-01") })], { isOneHousehold: false, marriageMerge: { marriageDate: new Date("2019-03-01") } });
    const j = input(D, [house("selling", GANGNAM), house("h2", SEOCHO, { acquisitionDate: new Date("2016-01-01") })], { isOneHousehold: false, parentalCareMerge: { mergeDate: new Date("2017-01-01"), parentAge: "over_60" } });
    for (const i of [a, h, j]) expect(ids(i)).not.toContain("S1");
  });
  it("[SX-29m] 입주권 양도 경로 주택1+권리1(서초 2018 + 행 서초 2016) — S1·S2 없음(E2 게이트 · 구 호 분기는 권리 0일 때만)", () => {
    const i = rightSaleRowInput(input(D, [house("selling", SEOCHO, { acquisitionDate: new Date("2018-01-01") }), house("h2", SEOCHO, { acquisitionDate: new Date("2016-01-01") })]), undefined);
    const rows = judgeSurchargeRows(i, ratesAt(i.transferDate), undefined);
    expect(rows.find((x) => x.houseId === "h2")!.sensitivity.map((s) => s.id)).toEqual([]);
  });
});

describe("MHS2612-MS-32 S3 — 지역별 마지막 양도일과 보유 2년", () => {
  const two = (td: string, region: string, over: Record<string, unknown> = {}) =>
    input(td, [house("selling", GANGNAM), house("h2", region, over)]);
  it("[SX-32a] 2026-09-01 서초(4개월) → S1·S3 (늦어도 2026-09-09)", () => {
    const i = two("2026-09-01", SEOCHO);
    expect(ids(i)).toEqual(["S1", "S3"]);
    expect(msg(i, "S3")).toContain("2026-09-09");
  });
  it("[SX-32b·c] 2026-09-09 → S1·S3 / 2026-09-10 → S1", () => {
    expect(ids(two("2026-09-09", SEOCHO))).toEqual(["S1", "S3"]);
    expect(ids(two("2026-09-10", SEOCHO))).toEqual(["S1"]);
  });
  it("[SX-32d·e·f·g] 6개월 지역(마포·분당) 2026-11-09 → S1·S3 / 2026-11-10 → S1", () => {
    for (const region of [MAPO, BUNDANG]) {
      expect(ids(two("2026-11-09", region))).toEqual(["S1", "S3"]);
      expect(msg(two("2026-11-09", region), "S3")).toContain("2026-11-09");
      expect(ids(two("2026-11-10", region))).toEqual(["S1"]);
    }
  });
  it("[SX-32h·i] 보유 2년 — 행 2025-01-01(미만) → S1 / 2024-06-02(경계 충족) → S1·S3", () => {
    expect(ids(two("2026-06-01", SEOCHO, { acquisitionDate: new Date("2025-01-01") }))).toEqual(["S1"]);
    expect(ids(two("2026-06-01", SEOCHO, { acquisitionDate: new Date("2024-06-02") }))).toEqual(["S1", "S3"]);
    expect(ids(two("2026-06-01", SEOCHO, { acquisitionDate: new Date("2024-06-03") }))).toEqual(["S1"]);
  });
  it("[SX-32j] P-03-a — 원조합원 명부 행(기존주택 취득일 2015 · 행 취득일 2025) → S3 있음(기존건물 취득일 기산)", () => {
    expect(ids(two("2026-06-01", SEOCHO, { acquisitionDate: new Date("2025-01-01"), originalMemberHouseAcquisitionDate: new Date("2015-01-01") }))).toContain("S3");
  });
  it("[SX-32k] 상속 명부 행(행 취득일 2000 · 상속개시일 2025-01-01) → S3 없음(상속개시일 기산)", () => {
    expect(ids(two("2026-06-01", SEOCHO, { isInherited: true, acquisitionDate: new Date("2000-01-01"), inheritedDate: new Date("2025-01-01"), decedentSameHouseholdAtInheritance: true }))).not.toContain("S3");
  });
  it("[SX-32l] 모름 보정 — 완공일 2025 · predecessorHouseAcquisitionDate 2015 · 경위 질문 닫힘 → S3 유지(확인 필요)", () => {
    expect(ids(two("2026-06-01", SEOCHO, { acquisitionDate: new Date("2025-01-01"), predecessorHouseAcquisitionDate: new Date("2015-01-01") }))).toContain("S3");
  });
  it("[SX-32z] O-28 — S3 문구의 근거 호는 세대 구성별(2주택 §167의10①12의2 · 3주택 §167의3①12의2)", () => {
    expect(msg(input("2026-06-01", [house("selling", GANGNAM), house("h2", SEOCHO)]), "S3")).toContain("§167의10①12의2 나·다목");
    expect(msg(input("2026-06-01", [house("selling", GANGNAM), house("h2", SEOCHO), house("h3", GANGNAM)]), "S3")).toContain("§167의3①12의2 나·다목");
  });
});

describe("MHS2612-MS-73 S2 · S3 안전망", () => {
  it("[SX-73a] SR1225-49 구리(나목4) 표 밖 — 4개월) · 2026-09-01 → S1·S3 (마지막 날 2026-09-09)", () => {
    const i = input("2026-09-01", [house("selling", GANGNAM), house("h2", GURI)]);
    expect(ids(i)).toEqual(["S1", "S3"]);
    expect(msg(i, "S3")).toContain("2026-09-09");
  });
  it("[SX-73b] S2 양성 — 양도 강릉 + 행 서초 · 2026-09-01 → S1·S2·S3", () => {
    expect(ids(input("2026-09-01", [house("selling", GANGNEUNG), house("h2", SEOCHO)], { isRegulatedArea: false }))).toEqual(["S1", "S2", "S3"]);
  });
  it("[SX-73c] S06 — 2026-05-11 · 행 법정동코드 없음(조정으로 봄 · months null) → S1·S2 (S3 없음)", () => {
    for (const td of ["2026-05-10", "2026-05-11"]) {
      const i = input(td, [house("selling", GANGNEUNG), house("h2", undefined)], { isRegulatedArea: false });
      expect(ids(i)).toEqual(["S1", "S2"]);
    }
  });
});

describe("MHS2612-MS-33 S2 — 소재지 게이트", () => {
  const D = "2021-06-01";
  it("[SX-33a~c] 강남 + 서초 / 분당 / 인천연수 — 효과 주택이 모두 수도권이면 S2 없음", () => {
    for (const region of [SEOCHO, BUNDANG, YEONSU]) expect(ids(input(D, [house("selling", GANGNAM), house("h2", region)]))).toEqual([]);
  });
  it("[SX-33d] 강남 + 해운대(수도권 밖) → S2", () => {
    expect(ids(input(D, [house("selling", GANGNAM), house("h2", HAEUNDAE)]))).toEqual(["S2"]);
  });
  it("[SX-33e] 강남 + 코드 없음 → S2(모름)", () => {
    expect(ids(input(D, [house("selling", GANGNAM), house("h2", undefined)]))).toEqual(["S2"]);
  });
  it("[SX-33f] 양도 해운대 + 행 강남 → S2", () => {
    expect(ids(input(D, [house("selling", HAEUNDAE), house("h2", GANGNAM)]))).toEqual(["S2"]);
  });
  it("[SX-33g] 카드 임대 호 — `isCapitalArea`로 수도권 판정(코드 없음이어도 모름으로 떨어지지 않는다)", () => {
    // 양도 주택이 1호(지방 저가)로 빠지고 행 서초 + 카드 임대 호(코드 없음 · isCapitalArea 선언)가 효과 주택일 때
    const i = input(D, [house("selling", GANGNEUNG, { officialPrice: 100_000_000, region: "non_capital" }), house("h2", SEOCHO, { isCapitalArea: true }), house("h3", undefined, { isCapitalArea: true })]);
    expect(ids(i)).not.toContain("S2");
    const unknown = input(D, [house("selling", GANGNEUNG, { officialPrice: 100_000_000, region: "non_capital" }), house("h2", SEOCHO), house("h3", undefined)]);
    expect(ids(unknown)).toContain("S2");
  });
});

describe("MHS2612-MS-34 S5 — 9호 기준시가 미입력", () => {
  const D = "2021-06-01";
  const row = (price: number | undefined, over: Record<string, unknown> = {}) =>
    input(D, [house("selling", GANGNAM), house("h2", SEOCHO, { officialPrice: price, transferOfficialPrice: price, ...over })]);
  it("[SX-34a] 행 기준시가 0 → S5 (문구에 9호 근거 · 정비구역 제외)", () => {
    expect(ids(row(0))).toEqual(["S5"]);
    expect(msg(row(0), "S5")).toContain(MULTI_HOUSE.TWO_HOUSE_SMALL_HOUSE);
  });
  it("[SX-34b·c·d] 9천만 → [] / 5억 → [] / 0 + 정비구역 → []", () => {
    expect(ids(row(90_000_000))).toEqual([]);
    expect(ids(row(500_000_000))).toEqual([]);
    expect(ids(row(0, { isRedevelopmentZone: true }))).toEqual([]);
  });
  it("[SX-34e] 3주택 · 행 0 → S1 (S5 없음 — 9호는 2주택 조문)", () => {
    expect(ids(input(D, [house("selling", GANGNAM), house("h2", SEOCHO, { officialPrice: 0, transferOfficialPrice: 0 }), house("h3", GANGNAM)]))).toEqual(["S1"]);
  });
  it("[SX-34f] 2026-09-01 · 행 0 → S1·S3·S5 (순서 고정)", () => {
    expect(ids(input("2026-09-01", [house("selling", GANGNAM), house("h2", SEOCHO, { officialPrice: 0, transferOfficialPrice: 0 })]))).toEqual(["S1", "S3", "S5"]);
  });
  it("[SX-34g] 입주권 양도 경로 주택1+권리1 · 행 기준시가 0 → S5 없음(권리 가드) · S2 없음(E2)", () => {
    const i = rightSaleRowInput(input(D, [house("selling", SEOCHO, { acquisitionDate: new Date("2018-01-01") }), house("h2", SEOCHO, { acquisitionDate: new Date("2016-01-01"), officialPrice: 0, transferOfficialPrice: 0 })]), undefined);
    expect(judgeSurchargeRows(i, ratesAt(i.transferDate), undefined).find((x) => x.houseId === "h2")!.sensitivity.map((s) => s.id)).toEqual([]);
  });
});

describe("MHS2612-MS-35 S6 — 지구 한정 동 미응답", () => {
  const D = "2019-06-01";
  const mk = (inDistrict: boolean | undefined, count = 2) =>
    input(D, [
      house("selling", GANGNAM), house("h2", MAETAN, inDistrict === undefined ? {} : { inDesignatedDistrict: inDistrict }),
      ...(count === 3 ? [house("h3", GANGNAM)] : []),
    ]);
  it("[SX-35a] 매탄 미응답 · 2주택 → S6 (S2는 수도권 게이트로 사라진다)", () => {
    expect(ids(mk(undefined))).toEqual(["S6"]);
    expect(msg(mk(undefined), "S6")).toContain("지구 안인지 답하지 않아");
  });
  it("[SX-35b·c] 지구 밖 선언 → [] / 지구 안 선언 → []", () => {
    expect(ids(mk(false))).toEqual([]);
    expect(ids(mk(true))).toEqual([]);
  });
  it("[SX-35d] 미응답 · 3주택 → S6", () => {
    expect(ids(mk(undefined, 3))).toEqual(["S6"]);
  });
});

describe("MHS2612-MS-47 소비처 — `regionCodeMissing`은 필드로 남는다(O-26 JSDoc만)", () => {
  it("[SX-47] 코드 없는 행은 regionCodeMissing=true 그대로", () => {
    expect(rowOf(input("2021-06-01", [house("selling", GANGNAM), house("h2", undefined)]), "h2").regionCodeMissing).toBe(true);
  });
});
