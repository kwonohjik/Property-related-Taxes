/**
 * anchor — 조정대상지역 데이터 보완(지구 한정 동).
 *
 * SR1225-106: 두 지정 지구에 걸친 동은 「지구 안인가」 질문이 두 지구를 모두 말해야 한다. 한 지구만 대면 다른 지구 안 주택을 「지구 밖」으로 답하게 된다.
 * SR1225-110: 화성시 동탄2택지개발지구의 옛 동 코드(일반구 설치 전 41590129~139 · 2026.2. 한 달만 쓰인 동탄구 오산동 41597104).
 *   주소검색은 현행 코드만 주므로 저장한 이력에서만 닿는다.
 */
import { describe, it, expect } from "vitest";
import { designatedDistrictsForCode, isRegulatedByBjdCode } from "@/lib/tax-engine/data/regulated-areas";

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
