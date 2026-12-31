/**
 * anchor — 조정대상지역 데이터 보완(지구 한정 동).
 *
 * SR1225-106: 두 지정 지구에 걸친 동은 「지구 안인가」 질문이 두 지구를 모두 말해야 한다. 한 지구만 대면 다른 지구 안 주택을 「지구 밖」으로 답하게 된다.
 * SR1225-110: 화성시 동탄2택지개발지구의 옛 동 코드(일반구 설치 전 41590129~139 · 2026.2. 한 달만 쓰인 동탄구 오산동 41597104).
 *   주소검색은 현행 코드만 주므로 저장한 이력에서만 닿는다.
 * SR1225-107: 주소를 직접 적은 「전남광주통합특별시」(2026.7.1. 설치)를 옛 시·도 이름으로 읽는다. 못 읽으면 지정된 적 없는 군까지 조정대상지역이 된다.
 * SR1225-108: 조정대상지역으로 지정된 적이 없는 시·도(제주 · 강원)와 별칭 없는 통합특별시 시·군(목포 · 나주 · 무안)에 「직접 확인 필요」를 내지 않는다.
 */
import { describe, it, expect } from "vitest";
import { designatedDistrictsForCode, isRegulatedByBjdCode } from "@/lib/tax-engine/data/regulated-areas";
import { checkRegulatedArea } from "@/lib/regulated-area";

const districtOf = (code: string) => designatedDistrictsForCode(code).map((d) => d.district);

describe("SR1225-106 두 지구에 걸친 동 — 지구 이름 병기", () => {
  it.each([
    ["원흥동", "4128110400", ["삼송택지개발지구", "원흥 공공주택지구"]],
    ["지축동", "4128110900", ["삼송택지개발지구", "지축 공공주택지구"]],
    ["덕은동", "4128113100", ["덕은 도시개발지구", "향동 공공주택지구"]],
    ["용두동", "4128111300", ["삼송택지개발지구", "원흥 공공주택지구"]],
  ])("%s", (_name, code, names) => {
    expect(districtOf(code)).toHaveLength(1);
    for (const n of names) expect(districtOf(code)[0]).toContain(n);
  });

  it("(대조) 대화동의 한류월드 편입은 고시로 확인되지 않아 킨텍스1단계만 말한다", () => {
    expect(districtOf("4128710400")).toEqual(["킨텍스1단계 도시개발지구"]);
  });
});

describe("SR1225-110 동탄2택지개발지구의 옛 동 코드", () => {
  /** 화성시 오산 · 청계 · 영천 · 중 · 신 · 목 · 산척 · 장지 · 송 · 방교 · 금곡동 */
  const LEGACY = Array.from({ length: 11 }, (_, i) => `41590${129 + i}00`);

  it.each([...LEGACY, "4159710400"])("SR110-1 %s — 2019-03-05 지구 한정 지정(확인 필요) · 2020.6.19.부터 시 전역 지정", (code) => {
    expect(isRegulatedByBjdCode(code, "2019-03-05")).toMatchObject({ isRegulated: true, confidence: "medium" });
    expect(districtOf(code)).toEqual(["동탄2택지개발지구"]);
    expect(isRegulatedByBjdCode(code, "2019-03-05", false)).toMatchObject({ isRegulated: false, confidence: "high" });
    expect(isRegulatedByBjdCode(code, "2020-06-19", false)).toMatchObject({ isRegulated: true, confidence: "high" });
  });

  it.each([["능동", "4159011800"], ["새솔동", "4159014000"]])("SR110-2 (대조) %s은 동탄2 지구가 아니라 미지정 그대로다", (_name, code) => {
    expect(isRegulatedByBjdCode(code, "2019-03-05")).toMatchObject({ isRegulated: false, confidence: "high" });
    expect(districtOf(code)).toEqual([]);
  });
});

describe("SR1225-107 직접 적은 「전남광주통합특별시」", () => {
  it.each([
    ["SR107-1 해남군 — 지정된 적 없음", "전남광주통합특별시 해남군 해남읍 1", "2026-08-10", false, "high"],
    ["SR107-2 동구(옛 광주) — 2021년 지정", "전남광주통합특별시 동구 1", "2021-06-01", true, "high"],
    ["SR107-3 붙여 쓴 주소", "전남광주통합특별시해남군", "2026-08-10", false, "high"],
    ["SR107-4 시·군·구 없음 · 지정된 곳이 있던 날 — 확인 필요", "전남광주통합특별시", "2021-06-01", true, "low"],
    ["SR107-5 시·군·구 없음 · 지정된 곳이 없는 날", "전남광주통합특별시", "2026-08-10", false, "high"],
  ] as const)("%s", (_n, address, date, isRegulated, confidence) => {
    expect(checkRegulatedArea(address, date)).toMatchObject({ isRegulated, confidence });
  });

  it.each(["동구", "서구", "남구", "북구", "광산구", "여수시", "순천시", "광양시", "목포시", "담양군"])("옛 이름과 같은 판정 — %s", (sigungu) => {
    const legacySido = sigungu.endsWith("구") ? "광주광역시" : "전라남도";
    for (const date of ["2020-12-17", "2021-06-01", "2022-07-05", "2022-09-26", "2026-08-10"]) {
      const { isRegulated, confidence } = checkRegulatedArea(`${legacySido} ${sigungu} 1`, date);
      expect(checkRegulatedArea(`전남광주통합특별시 ${sigungu} 1`, date), date).toMatchObject({ isRegulated, confidence });
    }
  });

  // 구를 빼고 동·도로명을 적으면 옛 광주인지 옛 전남인지 알 수 없다 — 전라남도 미지정으로 단정하지 않는다.
  it.each(["치평동 1", "상무대로 1", "광주 동구 1", "광주시 동구 1", "광주시 치평동 1", "광주광역시 서구 1"])("SR107-6 시·군·구를 알아볼 수 없는 주소 — %s", (rest) => {
    const designated = checkRegulatedArea(`전남광주통합특별시 ${rest}`, "2021-06-01");
    expect(designated).toMatchObject({ isRegulated: true, confidence: "low" });
    expect(designated.basis).toContain("직접 확인 필요");
    for (const date of ["2020-12-17", "2022-09-26", "2026-08-10"]) {
      expect(checkRegulatedArea(`전남광주통합특별시 ${rest}`, date), date).toMatchObject({ isRegulated: false, confidence: "high" });
    }
  });

  it("시·군·구 없는 주소의 문구는 적은 이름 그대로 말한다", () => {
    expect(checkRegulatedArea("전남광주통합특별시", "2021-06-01").basis).toContain("전남광주통합특별시 안의 조정대상지역 여부");
  });
});

describe("SR1225-108 지정된 적 없는 시·도 · 별칭 없는 통합특별시 시·군", () => {
  it.each([
    ["제주시", "5011010100"],
    ["춘천시(현행 코드)", "5111010100"],
    ["춘천시(옛 코드)", "4211010100"],
    ["목포시(현행 코드)", "1211010100"],
    ["나주시(현행 코드)", "1217010100"],
    ["무안군(현행 코드)", "1281025021"],
  ])("SR108-1 코드 — %s", (_n, code) => {
    for (const date of ["2021-06-01", "2026-08-10"]) {
      const j = isRegulatedByBjdCode(code, date);
      expect(j).toMatchObject({ isRegulated: false, confidence: "high" });
      expect(j.basis).not.toContain("직접 확인 필요");
    }
  });

  it.each(["제주특별자치도 제주시 1", "제주 서귀포시 1", "강원특별자치도 강릉시 1", "강원도 춘천시 1", "제주특별자치도"])("SR108-1 주소 — %s", (address) => {
    const j = checkRegulatedArea(address, "2021-06-01");
    expect(j).toMatchObject({ isRegulated: false, confidence: "high" });
    expect(j.basis).toContain("지정된 적 없는 시·도");
  });

  it("SR108-2 (대조) 없는 시·도 코드는 확인 필요로 남는다", () => {
    expect(isRegulatedByBjdCode("9911010100", "2021-06-01")).toEqual({
      isRegulated: false,
      confidence: "low",
      basis: "데이터 미수록 시도(99) — 직접 확인 필요",
    });
  });
});
