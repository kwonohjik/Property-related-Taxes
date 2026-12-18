/**
 * LP-1 ~ LP-6 — 옛 PNU 후보(lib/address/legacy-pnu.ts) × 커밋된 대응표(lib/geo/bjdong-legacy-map.json).
 *
 * 계획서: docs/02-design/features/pnu-legacy-code-price-lookup.plan.md §5.1 · §7 T-1
 * 기대값은 2026-12-18 Vworld NED 실측 쌍이다(옛 PNU로 과거 연도 조회 시 같은 동명·같은 필지면적):
 *   제물포구 내동 6-20      2812514000… → 2811013300… 「인천광역시 중구 내동」(1996년 614,000원 · 314.1㎡)
 *   제물포구 송림동 100-36  2812510700… → 2814010700… 「인천광역시 동구 송림동」(동 코드 유지)
 *   영종구 운서동 2800-1    2815510300… → 2811014700… 「인천광역시 중구 운서동」
 *   검단구 마전동 1         2829010300… → 2826011300… 「인천광역시 서구 마전동」(앞자리만 바꾼 2826010300… = 검암동 ✗)
 *   화성 동탄구 금곡동 100  4159711400… → 4159013900… 「경기도 화성시 금곡동」
 *   부천 소사구 범박동 1-20 4119410300… → 4119011200… 「경기도 부천시 범박동」(2020년 88,000원 · 167㎡)
 *   광주 서구 치평동 1200   1224012000… → 2914012000… (시·도 코드만 바뀜)
 *   전주 완산구 효자동2가   5211114100… → 4511114100…
 *   서해구 청라동 1-1       2827511100… → 2826012200… 「인천광역시 서구 청라동」(2020년 230,000원 · 서구는 통째로 폐지)
 *   화성 동탄구 여울동 995-1 4159711500… → 4159012900… 「경기도 화성시 오산동」(이름 변경 · 2020년 4,108,000원 · 987.3㎡)
 */
import { describe, it, expect } from "vitest";
import { legacyPnuCandidates, legacyHitMatches } from "@/lib/address/legacy-pnu";
import legacyMap from "@/lib/geo/bjdong-legacy-map.json";

const one = (pnu: string) => {
  const c = legacyPnuCandidates(pnu);
  expect(c).toHaveLength(1);
  return c[0];
};

describe("legacyPnuCandidates — 동 코드 재부여 지역(법정동 표)", () => {
  it.each([
    ["제물포구 내동(옛 중구)", "2812514000100060020", "2811013300100060020", "인천광역시 중구 내동"],
    ["제물포구 송림동(옛 동구 · 동 코드 유지)", "2812510700101000036", "2814010700101000036", "인천광역시 동구 송림동"],
    ["영종구 운서동", "2815510300128000001", "2811014700128000001", "인천광역시 중구 운서동"],
    ["검단구 마전동", "2829010300100010000", "2826011300100010000", "인천광역시 서구 마전동"],
    ["화성 동탄구 금곡동", "4159711400101000000", "4159013900101000000", "경기도 화성시 금곡동"],
    ["부천 소사구 범박동", "4119410300101000020", "4119011200101000020", "경기도 부천시 범박동"],
    ["서해구 청라동(옛 서구)", "2827511100100010001", "2826012200100010001", "인천광역시 서구 청라동"],
    ["화성 동탄구 여울동(옛 오산동 — 이름 변경)", "4159711500109950001", "4159012900109950001", "경기도 화성시 오산동"],
    ["대구 군위군 소보면 사리리(리 코드 재부여)", "2772031021100010000", "4772031036100010000", "경상북도 군위군 소보면 사리리"],
  ])("LP-1 %s", (_label, current, legacy, name) => {
    expect(one(current)).toEqual({ pnu: legacy, expectedLdCodeNm: name, match: "exact" });
  });

  it("LP-2 🔴 검단 마전동은 앞자리 치환(2826010300… = 서구 검암동)으로 만들지 않는다", () => {
    expect(one("2829010300100010000").pnu.slice(0, 10)).not.toBe("2826010300");
  });

  it("LP-3 군위 사리리는 시·군·구 치환(4772031021 = 다른 리)으로 만들지 않는다", () => {
    expect(one("2772031021100010000").pnu.slice(0, 10)).toBe("4772031036");
  });
});

describe("legacyPnuCandidates — 시·도 코드만 바뀐 지역(시·군·구 표)", () => {
  it.each([
    ["광주 서구 치평동", "1224012000112000000", "2914012000112000000", "광주광역시 서구"],
    ["여수 학동", "1213012800101000000", "4613012800101000000", "전라남도 여수시"],
    ["전주 완산구 효자동2가", "5211114100110000000", "4511114100110000000", "전라북도 전주시 완산구"],
    // 강원·군위: 공시지가는 제공처가 새 코드로 옮겼지만 상업용 기준시가 원본은 2023년분까지 옛 코드다
    ["강원 춘천 중앙로2가", "5111010500100010000", "4211010500100010000", "강원도 춘천시"],
    ["대구 군위군 군위읍 동부리", "2772025021101000001", "4772025021101000001", "경상북도 군위군"],
  ])("LP-4 %s", (_label, current, legacy, sgg) => {
    expect(one(current)).toEqual({ pnu: legacy, expectedLdCodeNm: sgg, match: "prefix" });
  });
});

describe("legacyPnuCandidates — 해당 없음", () => {
  it.each([
    ["서울 강남구 역삼동", "1168010100107370000"],
    ["형식 오류(18자리)", "281251400010006002"],
    ["빈 값", ""],
  ])("LP-5 %s → 빈 배열", (_label, pnu) => {
    expect(legacyPnuCandidates(pnu)).toEqual([]);
  });
});

describe("legacyHitMatches — 조회 결과 검증", () => {
  const exact = one("2829010300100010000"); // 서구 마전동 기대
  const prefix = one("1224012000112000000"); // 광주광역시 서구 기대

  it("LP-6 exact: 동명이 같아야 받는다 · 검암동은 버린다", () => {
    expect(legacyHitMatches(exact, "인천광역시 서구 마전동")).toBe(true);
    expect(legacyHitMatches(exact, "인천광역시 서구 검암동")).toBe(false);
    expect(legacyHitMatches(exact, undefined)).toBe(false);
  });

  it("LP-6 prefix: 옛 시·군·구 이름 + 공백으로 시작해야 받는다 · NED의 겹친 공백은 정규화", () => {
    expect(legacyHitMatches(prefix, "광주광역시 서구 치평동")).toBe(true);
    expect(legacyHitMatches(prefix, "광주광역시  서구  치평동")).toBe(true);
    expect(legacyHitMatches(prefix, "광주광역시 서구")).toBe(false); // 동 없음
    expect(legacyHitMatches(prefix, "광주광역시 서구청동")).toBe(false); // 접두 우연 일치 차단
    expect(legacyHitMatches(prefix, "전남광주통합특별시 서구 치평동")).toBe(false);
  });
});

describe("대응표 무결성", () => {
  it("코드 형식·중복 없음 · 현행과 옛 코드가 다르다", () => {
    const cur = legacyMap.bjdong.map((e) => e.current);
    expect(new Set(cur).size).toBe(cur.length);
    for (const e of legacyMap.bjdong) {
      expect(e.current).toMatch(/^\d{10}$/);
      expect(e.legacy).toMatch(/^\d{10}$/);
      expect(e.legacy).not.toBe(e.current);
      expect(e.legacyName.length).toBeGreaterThan(0);
    }
    const sgg = legacyMap.sigungu.map((e) => e.current);
    expect(new Set(sgg).size).toBe(sgg.length);
    for (const e of legacyMap.sigungu) expect(`${e.current}|${e.legacy}`).toMatch(/^\d{5}\|\d{5}$/);
  });

  it("판정용 별칭과 분리 — 이 모듈은 sigungu-code-alias를 import하지 않는다", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync("lib/address/legacy-pnu.ts", "utf8");
    expect(src).not.toMatch(/from\s+["'][^"']*sigungu-code-alias["']/);
  });
});
