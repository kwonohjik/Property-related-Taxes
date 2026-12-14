/**
 * 인천 2026.7.1. 재편 — 법정동으로 가르는 제물포구 ↔ 검단구 연접 (소령 §153③ 괄호 · 집행기준 104의3-168의8-4).
 *
 * 계획서: docs/00-pm/nbl-farmland-admin-reorg-adjacency.plan.md §10
 *
 * 근거:
 *   · 설치법 §2② 제물포구 = 종전 중구 법정동 44개(열거) + 종전 동구 전역 — 아래 LAW_JUNGGU_44가 법조문 열거 그대로다.
 *   · 옛 동구–옛 서구는 맞닿고(통계청 2018 경계 4.1km) 옛 중구–옛 서구는 안 맞닿는다(해협 0.9km) — 계획서 §9.
 *   ⇒ 제물포구 토지가 옛 동구 몫이면 서구(서해·검단)와 연접, 옛 중구 몫이면 연접 아님.
 */
import { describe, it, expect } from "vitest";
import table from "@/lib/geo/incheon-jemulpo-bjdong-old-gu.json";
import { isAdjacentByReorgBjdong } from "@/lib/geo/admin-reorg-adjacency";

/** 설치법 §2② 제물포구 관할 — 「종전의 인천광역시 중구」 법정동 열거(법제처 본문 2026-12-14 확인). */
const LAW_JUNGGU_44 = [
  "중앙동1가", "중앙동2가", "중앙동3가", "중앙동4가", "해안동1가", "해안동2가", "해안동3가", "해안동4가",
  "관동1가", "관동2가", "관동3가", "항동1가", "항동2가", "항동3가", "항동4가", "항동5가", "항동6가", "항동7가",
  "송학동1가", "송학동2가", "송학동3가", "사동", "신생동", "신포동", "답동", "신흥동1가", "신흥동2가", "신흥동3가",
  "선화동", "유동", "율목동", "도원동", "내동", "경동", "용동", "인현동", "전동",
  "북성동1가", "북성동2가", "북성동3가", "선린동", "송월동1가", "송월동2가", "송월동3가",
];
const DONGGU_7 = ["만석동", "화수동", "송현동", "화평동", "창영동", "금곡동", "송림동"];

const code = (name: string) => table.find((r) => r.name === name)!.code;
const MANSEOK = code("만석동"); // 옛 동구
const SINHEUNG3 = code("신흥동3가"); // 옛 중구
const JEMULPO = "28125";
const YEONGJONG = "28155";
const SEOHAE = "28275";
const GEOMDAN = "28290";
const BUPYEONG = "28237";

const BEFORE = new Date("2026-06-30");
const ON = new Date("2026-07-01");

describe("[BJDONG-TABLE] 제물포구 법정동 → 옛 구 표", () => {
  it("T-1 법정동 51개 · 코드 유일 · 전부 제물포구(28125) 접두", () => {
    expect(table).toHaveLength(51);
    expect(new Set(table.map((r) => r.code)).size).toBe(51);
    expect(table.every((r) => r.code.startsWith(JEMULPO) && r.code.length === 10)).toBe(true);
  });

  it("T-2 옛 중구 44개 = 설치법 §2② 열거와 이름이 정확히 같다(순서 무관)", () => {
    const jung = table.filter((r) => r.oldGu === "28110").map((r) => r.name).sort();
    expect(jung).toEqual([...LAW_JUNGGU_44].sort());
  });

  it("T-3 옛 동구 7개 = 동구 전역(법정동코드 자료의 옛 동구 법정동과 이름 일치)", () => {
    const dong = table.filter((r) => r.oldGu === "28140").map((r) => r.name).sort();
    expect(dong).toEqual([...DONGGU_7].sort());
  });
});

describe("[BJDONG-PAIR] 법정동으로 가른 연접", () => {
  const f = (o: Partial<Parameters<typeof isAdjacentByReorgBjdong>[0]>) =>
    isAdjacentByReorgBjdong({ landUnit: JEMULPO, landBjdong: MANSEOK, residenceUnit: GEOMDAN, cultivationStart: BEFORE, ...o });

  it("P-1 제물포구 토지가 옛 동구 법정동 / 검단구 거주 → 연접", () => {
    expect(f({})).toBe(true);
  });
  it("P-2 제물포구 토지가 옛 중구 법정동 / 검단구 거주 → 연접 아님(옛 중구–옛 서구 해협)", () => {
    expect(f({ landBjdong: SINHEUNG3 })).toBe(false);
  });
  it("P-3 반대 방향: 검단구 토지 / 제물포구 거주가 옛 동구 법정동 → 연접", () => {
    expect(f({ landUnit: GEOMDAN, landBjdong: undefined, residenceUnit: JEMULPO, residenceBjdong: MANSEOK })).toBe(true);
  });
  it("P-4 반대 방향: 거주가 옛 중구 법정동 → 연접 아님", () => {
    expect(f({ landUnit: GEOMDAN, landBjdong: undefined, residenceUnit: JEMULPO, residenceBjdong: SINHEUNG3 })).toBe(false);
  });
  it("P-5 서해구 거주도 같은 규칙(옛 서구) — 제물포구 옛 동구 몫이면 연접", () => {
    expect(f({ residenceUnit: SEOHAE })).toBe(true);
    expect(f({ residenceUnit: SEOHAE, landBjdong: SINHEUNG3 })).toBe(false);
  });
  it("P-6 모름은 확장하지 않는다 — 법정동 없음·빈 값·표에 없는 코드·접두가 다른 코드", () => {
    expect(f({ landBjdong: undefined })).toBe(false);
    expect(f({ landBjdong: "" })).toBe(false);
    expect(f({ landBjdong: "2812599999" })).toBe(false);
    expect(f({ landBjdong: "2815510300" })).toBe(false); // 영종구 법정동 — 제물포구 토지와 어긋남
    expect(f({ landUnit: GEOMDAN, landBjdong: undefined, residenceUnit: JEMULPO, residenceBjdong: undefined })).toBe(false);
  });
  it("P-7 시행일 경계: 경작개시 2026-07-01 이후·모름이면 확장하지 않는다", () => {
    expect(f({ cultivationStart: ON })).toBe(false);
    expect(f({ cultivationStart: undefined })).toBe(false);
  });
  it("P-8 영종구(옛 중구 전부)는 서구와 연접하지 않는다 — 법정동을 줘도 마찬가지", () => {
    expect(f({ landUnit: YEONGJONG, landBjdong: "2815510300" })).toBe(false);
  });
  it("P-9 이 규칙과 무관한 쌍(부평구 거주 등)은 false — 다른 쌍을 건드리지 않는다", () => {
    expect(f({ residenceUnit: BUPYEONG })).toBe(false);
  });
  it("P-10 10자리 시·군·구 코드로 와도 같다", () => {
    expect(f({ landUnit: `${JEMULPO}00000`, residenceUnit: `${GEOMDAN}00000` })).toBe(true);
  });
});
