/**
 * 인구감소지역 세컨드홈 "동일 시·군·구" 요건 (소령 §167의3①12 다·라목 2호).
 *
 * countEffectiveHouses가 가액 한도(다목3·라목3)에 더해 "해당 주택 취득 전에 보유한 주택과
 * 동일한 시·군·구에 소재하는 주택이 아닐 것"(다목2·라목2)을 검증. 동일 시·군·구 보유주택이
 * 있으면 특례 미적용(산입). 주소가 없어 같은 시·군·구인지 모르면 불성립(산입) + 확인 필요 — 지역 구분이 겹치지 않거나
 * 후보 주소가 없고 비교 주택이 목록 밖이면 다른 시·군·구로 확정한다(SR1225-137 · 결정 Q-53 (가)). 같은 날 취득은 불성립 + 확인 필요(SR1225-98).
 */

import { describe, it, expect } from "vitest";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import {
  defaultRules,
  mockRegulatedHistory,
  suspensionNone,
  makeHouse,
  makeInput,
} from "../_helpers/multi-house-mock";

// 강원특별자치도 고성군(51820) = 인구감소지역(법정동 정확 코드). 앞 5자리 동일 = 같은 시·군·구.
const DECLINE_SGG = "5182011111"; // 인구감소지역 세컨드홈 후보
const DECLINE_SGG_OTHER = "5182022222"; // 같은 시·군·구(다른 법정동)
const CAPITAL_OTHER = "1168011111"; // 서울 강남(다른 시·군·구)

/** 고지의 명부 행 이름 — id 대신 취득일 */
const named = (h: { acquisitionDate: Date }) => `보유 주택(${h.acquisitionDate.toISOString().slice(0, 10)} 취득)`;

describe("§167의3①12 다·라목 2호 — 취득 전 보유주택 동일 시군구", () => {
  it("C1: 인구감소 세컨드홈 + 취득 전 '동일 시군구' 보유주택 → 산입(특례 미적용)", () => {
    const second = makeHouse("h2", {
      regionCode: DECLINE_SGG,
      region: "non_capital",
      populationAreaType: "decline",
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000, // MHS2612-MS-06 취득일 현재 기준시가
      officialPrice: 300_000_000, // 9억 한도 이하
    });
    const prior = makeHouse("h1", {
      regionCode: DECLINE_SGG_OTHER, // 같은 시·군·구
      region: "non_capital",
      acquisitionDate: new Date("2024-01-01"), // 후보 취득 전 보유
    });
    const input = makeInput([prior, second], {
      sellingHouseId: "h1",
      transferDate: new Date("2026-06-01"),
    });
    const r = determineMultiHouseSurcharge(input, defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")?.reason).toBeUndefined();
    expect(r.effectiveHouseCount).toBe(2);
  });

  it("C2: 인구감소 세컨드홈 + '다른 시군구' 보유주택 → 배제(특례 적용)", () => {
    const second = makeHouse("h2", {
      regionCode: DECLINE_SGG,
      region: "non_capital",
      populationAreaType: "decline",
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000, // MHS2612-MS-06 취득일 현재 기준시가
    });
    const prior = makeHouse("h1", {
      regionCode: CAPITAL_OTHER,
      region: "capital",
      acquisitionDate: new Date("2024-01-01"),
    });
    const input = makeInput([prior, second], {
      sellingHouseId: "h1",
      transferDate: new Date("2026-06-01"),
    });
    const r = determineMultiHouseSurcharge(input, defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")?.reason).toBe("population_decline_second_home");
    expect(r.effectiveHouseCount).toBe(1);
  });

  it("C3: 동일 시군구지만 후보 '취득 후' 취득 주택 → 배제(특례 적용, '취득 전' 아님)", () => {
    const second = makeHouse("h2", {
      regionCode: DECLINE_SGG,
      region: "non_capital",
      populationAreaType: "decline",
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000, // MHS2612-MS-06 취득일 현재 기준시가
    });
    const later = makeHouse("h1", {
      regionCode: DECLINE_SGG_OTHER, // 같은 시·군·구
      region: "non_capital",
      acquisitionDate: new Date("2026-06-01"), // 후보 취득 후
    });
    const input = makeInput([later, second], {
      sellingHouseId: "h1",
      transferDate: new Date("2026-09-01"),
    });
    const r = determineMultiHouseSurcharge(input, defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")?.reason).toBe("population_decline_second_home");
    expect(r.effectiveHouseCount).toBe(1);
  });

  it("C4: boolean override(regionCode 無) · 유형 미선택 → 불성립(산입) + 확인 필요 (SR1225-46 · 결정 Q-26 (나))", () => {
    const second = makeHouse("h2", {
      isPopulationDeclineArea: true, // regionCode 없이 boolean 직접 지정
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000, // MHS2612-MS-06 취득일 현재 기준시가
    });
    const input = makeInput([makeHouse("h1", { regionCode: CAPITAL_OTHER }), second], {
      sellingHouseId: "h1",
      transferDate: new Date("2026-06-01"),
    });
    const r = determineMultiHouseSurcharge(input, defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")).toBeUndefined();
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.warnings.some((w) => w.includes(named(second)) && w.includes("인구감소지역인지 인구감소관심지역인지 확인되지 않아"))).toBe(true);
  });

  it("C4b: 후보 주소 없음 · 유형 선택 · 비교 주택 삼척(목록 안) → 불성립(산입) + 확인 필요 (SR1225-137)", () => {
    const second = makeHouse("h2", {
      isPopulationDeclineArea: true,
      populationAreaType: "decline",
      region: "non_capital",
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000,
    });
    const prior = makeHouse("h1", { regionCode: "5123010100", region: "non_capital", officialPrice: 400_000_000, acquisitionDate: new Date("2024-01-01") });
    const r = determineMultiHouseSurcharge(makeInput([prior, second], { sellingHouseId: "h1", transferDate: new Date("2026-06-01") }), defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")).toBeUndefined();
    expect(r.warnings.filter((w) => w.includes(named(second)) && w.includes("주소가 없어 확인하지 못했습니다"))).toHaveLength(1);
  });

  it("C4c: 후보 주소 없음 · 유형 선택 · 비교 주택 강남(목록 밖) → 다른 시·군·구 확정 · 배제 · 고지 없음 (SR1225-137)", () => {
    const second = makeHouse("h2", {
      isPopulationDeclineArea: true,
      populationAreaType: "decline",
      region: "non_capital",
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000,
    });
    const r = determineMultiHouseSurcharge(makeInput([makeHouse("h1", { regionCode: CAPITAL_OTHER }), second], { sellingHouseId: "h1", transferDate: new Date("2026-06-01") }), defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")?.reason).toBe("population_decline_second_home");
    expect(r.warnings.some((w) => w.includes(named(second)))).toBe(false);
  });

  it("C4d: 후보 주소 없음 · 유형 선택 · 비교 주택 구미(가액기준 · 목록 밖) → 다른 시·군·구 확정 · 배제 · 고지 없음 (SR1225-137 둘째 규칙)", () => {
    // 지역 구분이 둘 다 가액기준이라 첫째 규칙으로는 갈리지 않는다 — 비교 주택이 후보 취득일 현재 인구감소지역·관심지역 목록 밖이라 다름이 확정된다.
    const second = makeHouse("h2", {
      isPopulationDeclineArea: true,
      populationAreaType: "decline",
      region: "non_capital",
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000,
    });
    const prior = makeHouse("h1", { regionCode: "4719010100", region: "non_capital", officialPrice: 400_000_000, acquisitionDate: new Date("2024-01-01") });
    const r = determineMultiHouseSurcharge(makeInput([prior, second], { sellingHouseId: "h1", transferDate: new Date("2026-06-01") }), defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")?.reason).toBe("population_decline_second_home");
    expect(r.warnings.some((w) => w.includes(named(second)))).toBe(false);
  });

  it("C5: 후보 regionCode 有 + 비교주택 regionCode 無 · 지역기준 → 배제(지역 구분이 겹치지 않아 다른 시·군·구 확정 — SR1225-137 예외)", () => {
    const second = makeHouse("h2", {
      regionCode: DECLINE_SGG,
      region: "non_capital",
      populationAreaType: "decline",
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000, // MHS2612-MS-06 취득일 현재 기준시가
    });
    const prior = makeHouse("h1", { regionCode: undefined, acquisitionDate: new Date("2024-01-01") });
    const input = makeInput([prior, second], {
      sellingHouseId: "h1",
      transferDate: new Date("2026-06-01"),
    });
    const r = determineMultiHouseSurcharge(input, defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")?.reason).toBe("population_decline_second_home");
  });

  it("C5b: C5에서 비교 주택이 가액기준(그 외 지방) → 불성립(산입) + 확인 필요 (SR1225-137 · 결정 Q-53 (가))", () => {
    const second = makeHouse("h2", {
      regionCode: DECLINE_SGG,
      region: "non_capital",
      populationAreaType: "decline",
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000,
    });
    const prior = makeHouse("h1", { regionCode: undefined, region: "non_capital", officialPrice: 400_000_000, acquisitionDate: new Date("2024-01-01") });
    const r = determineMultiHouseSurcharge(makeInput([prior, second], { sellingHouseId: "h1", transferDate: new Date("2026-06-01") }), defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")).toBeUndefined();
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.warnings.some((w) => w.includes(named(second)) && w.includes("주소가 없어 확인하지 못했습니다"))).toBe(true);
  });

  it("C5c: C5에서 비교 주택의 지역기준이 주소 없이 채운 기본값(regionAssumed) → 다름을 확정하지 않는다 · 불성립(산입) + 확인 필요 (SR1225-137)", () => {
    const second = makeHouse("h2", {
      regionCode: DECLINE_SGG,
      region: "non_capital",
      populationAreaType: "decline",
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000,
    });
    const prior = makeHouse("h1", { regionCode: undefined, region: "capital", regionAssumed: true, acquisitionDate: new Date("2024-01-01") });
    const r = determineMultiHouseSurcharge(makeInput([prior, second], { sellingHouseId: "h1", transferDate: new Date("2026-06-01") }), defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")).toBeUndefined();
    expect(r.warnings.filter((w) => w.includes(named(second)) && w.includes("주소가 없어 확인하지 못했습니다"))).toHaveLength(1);
  });

  it("C12: 양도 주택이 세컨드홈 후보 · 같은 날 취득한 같은 군 주택 → 불성립 · 확인 필요 고지는 한 번 (SR1225-98)", () => {
    const selling = makeHouse("h2", { regionCode: DECLINE_SGG, region: "non_capital", acquisitionDate: new Date("2026-03-01"), acquisitionOfficialPrice: 300_000_000, officialPrice: 400_000_000 });
    const sameDay = makeHouse("h3", { regionCode: DECLINE_SGG_OTHER, region: "non_capital", acquisitionDate: new Date("2026-03-01"), acquisitionOfficialPrice: 300_000_000, officialPrice: 400_000_000 });
    const r = determineMultiHouseSurcharge(makeInput([makeHouse("h1", { regionCode: CAPITAL_OTHER }), selling, sameDay], { sellingHouseId: "h2", transferDate: new Date("2026-06-01") }), defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.exclusionReasons.map((e) => e.type)).not.toContain("population_decline_second_home");
    expect(r.warnings.filter((w) => w.startsWith("양도 주택:") && w.includes("같은 날 취득한 같은 시·군·구 주택"))).toHaveLength(1);
  });

  it("C13: 양도 주택이 세컨드홈 후보 · 비교 주택 주소 없음(그 외 지방) → 불성립 · 확인 필요 고지는 한 번 (SR1225-137)", () => {
    const selling = makeHouse("h2", { regionCode: DECLINE_SGG, region: "non_capital", acquisitionDate: new Date("2026-03-01"), acquisitionOfficialPrice: 300_000_000, officialPrice: 400_000_000 });
    const prior = makeHouse("h3", { region: "non_capital", officialPrice: 400_000_000, acquisitionDate: new Date("2024-01-01") });
    const r = determineMultiHouseSurcharge(makeInput([makeHouse("h1", { regionCode: CAPITAL_OTHER }), selling, prior], { sellingHouseId: "h2", transferDate: new Date("2026-06-01") }), defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.exclusionReasons.map((e) => e.type)).not.toContain("population_decline_second_home");
    // SR1225-44 (A3-V8) — 후보가 양도 주택이면 「양도 주택」으로, 코드가 없는 비교 주택(h3)을 취득일로 밝힌다
    const noAddr = r.warnings.filter((w) => w.startsWith("양도 주택:") && w.includes("주소가 없어 확인하지 못했습니다"));
    expect(noAddr).toHaveLength(1);
    expect(noAddr[0]).toContain(`소재지 법정동 코드가 없는 주택: ${named(prior)})`);
  });

  it("C6: 가액 한도 초과 → 산입 (시군구 무관, 기존 동작)", () => {
    const second = makeHouse("h2", {
      regionCode: DECLINE_SGG,
      region: "non_capital",
      populationAreaType: "decline",
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 1_000_000_000, // MHS2612-MS-06 취득일 현재 기준시가
      officialPrice: 1_000_000_000, // 9억 초과
    });
    const input = makeInput([makeHouse("h1", { regionCode: CAPITAL_OTHER }), second], {
      sellingHouseId: "h1",
      transferDate: new Date("2026-06-01"),
    });
    const r = determineMultiHouseSurcharge(input, defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")?.reason).toBeUndefined();
    expect(r.effectiveHouseCount).toBe(2);
  });

  it("C7: 라목(관심지역 4억↓) + 취득 전 동일 시군구 → 산입(특례 미적용)", () => {
    const second = makeHouse("h2", {
      regionCode: DECLINE_SGG,
      region: "non_capital",
      populationAreaType: "interest", // 라목 → 4억 한도
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000, // MHS2612-MS-06 취득일 현재 기준시가
      officialPrice: 300_000_000, // 4억 이하
    });
    const prior = makeHouse("h1", {
      regionCode: DECLINE_SGG_OTHER,
      region: "non_capital",
      acquisitionDate: new Date("2024-01-01"),
    });
    const input = makeInput([prior, second], {
      sellingHouseId: "h1",
      transferDate: new Date("2026-06-01"),
    });
    const r = determineMultiHouseSurcharge(input, defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")?.reason).toBeUndefined();
    expect(r.effectiveHouseCount).toBe(2);
  });

  it("C8: 동일 시군구 보유주택이 임대주택(중과 대상 제외)이어도 비교대상 → 산입", () => {
    const selling = makeHouse("h0", { regionCode: CAPITAL_OTHER, region: "capital" });
    const rental = makeHouse("h1", {
      regionCode: DECLINE_SGG_OTHER, // 동일 시군구
      region: "non_capital",
      isLongTermRental: true, // 임대주택 → 중과 대상에서만 제외(주택 수 산입 · D16)
      acquisitionDate: new Date("2024-01-01"), // 후보 취득 전
    });
    const second = makeHouse("h2", {
      regionCode: DECLINE_SGG,
      region: "non_capital",
      populationAreaType: "decline",
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000, // MHS2612-MS-06 취득일 현재 기준시가
    });
    const input = makeInput([selling, rental, second], {
      sellingHouseId: "h0",
      transferDate: new Date("2026-06-01"),
    });
    const r = determineMultiHouseSurcharge(input, defaultRules, mockRegulatedHistory, suspensionNone, true);
    // D16 — 임대주택(§167의3①2호)은 주택 수에 산입된다(중과 대상에서만 빠진다).
    expect(r.excludedHouses.find((e) => e.houseId === "h1")).toBeUndefined();
    // h2: 임대주택 h1과 동일 시군구(취득 전 보유) → 특례 미적용 → 산입
    expect(r.excludedHouses.find((e) => e.houseId === "h2")?.reason).toBeUndefined();
    expect(r.effectiveHouseCount).toBe(3); // h0 + h1 + h2
  });
});

describe("§167의3①12 다·라목 2호 괄호 — 취득 전 보유 입주권/분양권 동일 시군구", () => {
  it("C9: 인구감소 세컨드홈 + 취득 전 '동일 시군구' 분양권 보유 → 산입(특례 미적용)", () => {
    const second = makeHouse("h2", {
      regionCode: DECLINE_SGG,
      region: "non_capital",
      populationAreaType: "decline",
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000, // MHS2612-MS-06 취득일 현재 기준시가
    });
    const input = makeInput([makeHouse("h1", { regionCode: CAPITAL_OTHER }), second], {
      sellingHouseId: "h1",
      transferDate: new Date("2026-06-01"),
      presaleRights: [
        {
          id: "p1",
          type: "presale_right",
          acquisitionDate: new Date("2024-01-01"), // 후보 취득 전 보유
          region: "non_capital",
          regionCode: DECLINE_SGG_OTHER, // 공급주택 동일 시·군·구
        },
      ],
    });
    const r = determineMultiHouseSurcharge(input, defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")?.reason).toBeUndefined();
  });

  it("C10: 동일 시군구 분양권이지만 후보 '취득 후' 취득 → 배제(특례 적용)", () => {
    const second = makeHouse("h2", {
      regionCode: DECLINE_SGG,
      region: "non_capital",
      populationAreaType: "decline",
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000, // MHS2612-MS-06 취득일 현재 기준시가
    });
    const input = makeInput([makeHouse("h1", { regionCode: CAPITAL_OTHER }), second], {
      sellingHouseId: "h1",
      transferDate: new Date("2026-09-01"),
      presaleRights: [
        {
          id: "p1",
          type: "redevelopment_right",
          acquisitionDate: new Date("2026-06-01"), // 후보 취득 후
          region: "non_capital",
          regionCode: DECLINE_SGG_OTHER,
        },
      ],
    });
    const r = determineMultiHouseSurcharge(input, defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")?.reason).toBe("population_decline_second_home");
  });

  it("C11: 분양권 소재지(regionCode) 미제공 · 그 외 지방 → 불성립(산입) + 확인 필요 (SR1225-137 · 결정 Q-53 (가))", () => {
    const second = makeHouse("h2", {
      regionCode: DECLINE_SGG,
      region: "non_capital",
      populationAreaType: "decline",
      acquisitionDate: new Date("2026-03-01"),
      acquisitionOfficialPrice: 300_000_000, // MHS2612-MS-06 취득일 현재 기준시가
    });
    const input = makeInput([makeHouse("h1", { regionCode: CAPITAL_OTHER }), second], {
      sellingHouseId: "h1",
      transferDate: new Date("2026-06-01"),
      presaleRights: [
        {
          id: "p1",
          type: "presale_right",
          acquisitionDate: new Date("2024-01-01"),
          region: "non_capital",
          // regionCode 미제공
        },
      ],
    });
    const r = determineMultiHouseSurcharge(input, defaultRules, mockRegulatedHistory, suspensionNone, true);
    expect(r.excludedHouses.find((e) => e.houseId === "h2")).toBeUndefined();
    expect(r.warnings.some((w) => w.includes(named(second)) && w.includes("주소가 없어 확인하지 못했습니다"))).toBe(true);
  });
});
