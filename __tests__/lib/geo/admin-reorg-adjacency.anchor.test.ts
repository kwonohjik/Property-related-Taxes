/**
 * 행정구역 개편 전 연접 인정 (소령 §153③ 괄호 · 집행기준 104의3-168의8-4) — 인천 2026.7.1. 재편.
 *
 * 계획서: docs/00-pm/nbl-farmland-admin-reorg-adjacency.plan.md §3~§5
 *
 * 인천 재편(「인천광역시 제물포구ㆍ영종구 및 검단구 설치 등에 관한 법률」 §2·③):
 *   · 서구 = 서해구 + 검단구(서구 관할에서 검단구를 뺀 나머지가 서해구) — **합집합이 정확**하다.
 *   · 중구·동구 → 제물포구(중구 일부 + 동구 전역) + 영종구(중구 중 제물포구 제외).
 *     제물포구의 바깥 이웃을 옛 중구 몫인지 동구 몫인지 구 단위 자료로는 가를 수 없어, 옛 구 경계 폴리곤으로
 *     옛 중구·동구·서구·남구의 맞닿음을 따로 계산해 **확정된 쌍만** 더한다(계획서 §9):
 *     블록 안쪽(제물포↔영종) · 영종↔미추홀(옛 중구–남구). 영종↔서해·검단은 비연접 확정, 제물포↔검단은 시·군·구 단위로 못 가른다.
 */
import { describe, it, expect } from "vitest";
import { getAdjacentSigunguCodes } from "@/lib/geo/administrative-district-adjacency";
import { resolveAdjacentUnitCodesAsOf } from "@/lib/geo/admin-reorg-adjacency";
import { resolveAdjacentUnitCodes } from "@/lib/geo/sigungu-unit";

const JEMULPO = "28125";
const YEONGJONG = "28155";
const SEOHAE = "28275";
const GEOMDAN = "28290";
const MICHUHOL = "28177";
const NAMDONG = "28200";
const BUPYEONG = "28237";
const GYEYANG = "28245";
const GIMPO = "41570";

const BEFORE = new Date("2026-06-30"); // 시행일 전날 — 옛 구역
const ON = new Date("2026-07-01"); // 시행일 — 새 구역

const raw = (code: string): readonly string[] => getAdjacentSigunguCodes(code);
const asOf = (land: string, start: Date | undefined) =>
  resolveAdjacentUnitCodesAsOf(`${land}00000`, start, raw);
const now = (land: string) => resolveAdjacentUnitCodes(`${land}00000`, raw);

describe("[REORG] 인천 재편 — 경작개시 당시 연접 (실측 18쌍 중 도출되는 12쌍)", () => {
  // 현행 비연접 → 경작개시 당시(2026-07-01 전) 연접. 토지 / 거주.
  const CASES: Array<[string, string, string, string]> = [
    ["R-1", JEMULPO, YEONGJONG, "중구·동구 블록 안쪽 — 옛 중구와 같거나 동구와 연접"],
    ["R-2", YEONGJONG, JEMULPO, "중구·동구 블록 안쪽"],
    ["R-3", MICHUHOL, GEOMDAN, "옛 서구(서해+검단)가 미추홀구와 연접 — 서해구 경유"],
    ["R-4", NAMDONG, GEOMDAN, "옛 서구가 남동구와 연접 — 서해구 경유"],
    ["R-5", BUPYEONG, GEOMDAN, "옛 서구가 부평구와 연접"],
    ["R-6", GIMPO, SEOHAE, "옛 서구가 김포시와 연접 — 검단구 경유"],
    ["R-7", GEOMDAN, MICHUHOL, "토지 검단구 = 옛 서구"],
    ["R-8", GEOMDAN, NAMDONG, "토지 검단구 = 옛 서구"],
    ["R-9", GEOMDAN, BUPYEONG, "토지 검단구 = 옛 서구"],
    ["R-10", SEOHAE, GIMPO, "토지 서해구 = 옛 서구 — 김포시와 연접"],
    // 옛 시·군·구 경계 폴리곤으로 확정(계획서 §9): 옛 중구(영종 포함)와 옛 남구(미추홀)는 4.7km 맞닿는다.
    ["R-18", YEONGJONG, MICHUHOL, "토지 영종구 = 옛 중구 — 옛 남구(미추홀구)와 맞닿음(폴리곤)"],
    ["R-19", MICHUHOL, YEONGJONG, "거주 영종구 = 옛 중구 — 옛 남구(미추홀구)와 맞닿음(폴리곤)"],
  ];

  for (const [id, land, res, why] of CASES) {
    it(`${id}: 토지 ${land} / 거주 ${res} — 현행은 비연접, 경작개시 2026-06-30이면 연접 (${why})`, () => {
      expect(now(land)).not.toContain(res); // 전제 — 현행 매트릭스로는 안 닿는다
      expect(asOf(land, BEFORE)).toContain(res);
    });
  }

  it("R-11 경계: 경작개시 2026-07-01(시행일)이면 확장하지 않는다 — 현행과 같다", () => {
    for (const [, land] of CASES) expect(asOf(land, ON).sort()).toEqual(now(land).sort());
  });

  it("R-12: 경작개시일을 모르면(자경 행 없음) 확장하지 않는다 — 자동 추정 금지", () => {
    for (const [, land] of CASES) expect(asOf(land, undefined).sort()).toEqual(now(land).sort());
  });

  it("R-13: 현행 연접을 좁히지 않는다 — 항상 현행의 상위집합", () => {
    for (const [, land] of CASES) for (const c of now(land)) expect(asOf(land, BEFORE)).toContain(c);
  });

  it("R-14: 이미 연접인 쌍(계양구 토지 / 검단구 거주)은 그대로", () => {
    expect(now(GYEYANG)).toContain(GEOMDAN);
    expect(asOf(GYEYANG, BEFORE)).toContain(GEOMDAN);
  });

  it("R-15 확정 비연접: 영종구(옛 중구)는 서해구·검단구(옛 서구)와 맞닿지 않는다 — 해협 700~914m(폴리곤) → 확장하지 않는 것이 정답", () => {
    for (const res of [SEOHAE, GEOMDAN]) {
      expect(asOf(YEONGJONG, BEFORE)).not.toContain(res);
      expect(asOf(res, BEFORE)).not.toContain(YEONGJONG);
    }
  });

  it("R-15b 한계 고정: 제물포구 ↔ 검단구 — 옛 동구 몫이면 연접(4.1km)·옛 중구 몫이면 비연접 → 시·군·구 단위로는 못 가른다(확인 필요)", () => {
    expect(asOf(JEMULPO, BEFORE)).not.toContain(GEOMDAN);
    expect(asOf(GEOMDAN, BEFORE)).not.toContain(JEMULPO);
  });

  it("R-16: 인천 재편과 무관한 토지는 시점과 상관없이 현행과 같다(군위·전남광주 포함 — 경계 불변)", () => {
    for (const land of ["27720", "11110", "12110", "41110"]) {
      expect(asOf(land, BEFORE).sort()).toEqual(now(land).sort());
    }
  });

  it("R-17: 반환 코드는 5자리 단위 코드이고 자기 자신을 넣지 않는다", () => {
    for (const land of [JEMULPO, YEONGJONG, SEOHAE, GEOMDAN]) {
      const out = asOf(land, BEFORE);
      expect(out.every((c) => /^\d{5}$/.test(c))).toBe(true);
      expect(out).not.toContain(land);
    }
  });
});
