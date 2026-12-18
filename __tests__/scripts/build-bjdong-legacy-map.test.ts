/**
 * BL-1 ~ BL-8 — 옛 법정동 코드 대응표 짝짓기 규칙(scripts/build-bjdong-legacy-map-helpers.ts).
 *
 * 계획서: docs/02-design/features/pnu-legacy-code-price-lookup.plan.md §6.2
 * fixture 코드·이름은 행안부 「법정동코드 전체자료」(2026-12-18 다운로드)의 실제 행에서 뽑았다.
 */
import { describe, it, expect } from "vitest";
import { buildLegacyMap, parseBjdTsv, type BjdRow } from "../../scripts/build-bjdong-legacy-map-helpers";

const row = (code: string, name: string, alive: boolean): BjdRow => ({ code, name, alive });

/** 인천 2026 개편 일부(축약) — 실제로는 서구가 통째로 폐지돼 검암동은 서해구로 갔다. 여기선 앞자리 치환이 가리키는 「다른 동」으로만 둔다 */
const INCHEON: BjdRow[] = [
  row("2811000000", "인천광역시 중구", false),
  row("2811013300", "인천광역시 중구 내동", false),
  row("2814000000", "인천광역시 동구", false),
  row("2814010600", "인천광역시 동구 금곡동", false),
  row("2826000000", "인천광역시 서구", true),
  row("2826010300", "인천광역시 서구 검암동", true),
  row("2826011300", "인천광역시 서구 마전동", false),
  row("2826011800", "인천광역시 서구 금곡동", false),
  row("2812500000", "인천광역시 제물포구", true),
  row("2812514000", "인천광역시 제물포구 내동", true),
  row("2812510600", "인천광역시 제물포구 금곡동", true),
  row("2829000000", "인천광역시 검단구", true),
  row("2829010300", "인천광역시 검단구 마전동", true),
  row("2829010700", "인천광역시 검단구 금곡동", true),
];
const INCHEON_GROUPS = { renumbered: { "28125": ["28110", "28140"], "28290": ["28260"] }, sido: [] };

/** 부천 — 같은 이름의 폐지 코드가 둘(옛 형식 `0`시작 + 현대 형식) */
const BUCHEON: BjdRow[] = [
  row("4119000000", "경기도 부천시", true),
  row("4119000300", "경기도 부천시 범박동", false),
  row("4119011200", "경기도 부천시 범박동", false),
  row("4119000800", "경기도 부천시 원미동", false),
  row("4119010100", "경기도 부천시 원미동", false),
  row("4119200000", "경기도 부천시 원미구", true),
  row("4119210100", "경기도 부천시 원미구 원미동", true),
  row("4119400000", "경기도 부천시 소사구", true),
  row("4119410300", "경기도 부천시 소사구 범박동", true),
];
const BUCHEON_GROUPS = { renumbered: { "41192": ["41190"], "41194": ["41190"] }, sido: [] };

describe("buildLegacyMap — 동 코드 재부여 묶음", () => {
  it("BL-1 동명으로 짝짓는다 — 검단 마전동은 서구 마전동(앞자리 치환 시의 검암동 아님)", () => {
    const { map } = buildLegacyMap(INCHEON, INCHEON_GROUPS);
    const by = Object.fromEntries(map.bjdong.map((e) => [e.current, e]));
    expect(by["2829010300"]).toEqual({ current: "2829010300", legacy: "2826011300", legacyName: "인천광역시 서구 마전동" });
    expect(by["2812514000"].legacy).toBe("2811013300");
  });

  it("BL-2 묶음은 새 시·군·구 단위 — 「금곡동」이 옛 동구·서구에 하나씩 있어도 엉키지 않는다", () => {
    const { map } = buildLegacyMap(INCHEON, INCHEON_GROUPS);
    const by = Object.fromEntries(map.bjdong.map((e) => [e.current, e.legacy]));
    expect(by["2812510600"]).toBe("2814010600"); // 제물포구 ← 동구
    expect(by["2829010700"]).toBe("2826011800"); // 검단구 ← 서구
  });

  it("BL-3 같은 이름 후보 둘 — 읍면동 5자리가 같은 쪽을 고른다(원미동)", () => {
    const { map } = buildLegacyMap(BUCHEON, BUCHEON_GROUPS);
    expect(map.bjdong.find((e) => e.current === "4119210100")?.legacy).toBe("4119010100");
  });

  it("BL-4 같은 이름 후보 둘 · 뒷자리도 다름 — 옛 형식(읍면동 첫 숫자 0)을 뺀다(범박동)", () => {
    const { map } = buildLegacyMap(BUCHEON, BUCHEON_GROUPS);
    expect(map.bjdong.find((e) => e.current === "4119410300")?.legacy).toBe("4119011200");
  });

  it("BL-5 옛 자료에 같은 이름이 없으면 표에 넣지 않고 보고한다(신설 동)", () => {
    const rows = [...INCHEON, row("2829099900", "인천광역시 검단구 새동", true)];
    const { map, report } = buildLegacyMap(rows, INCHEON_GROUPS);
    expect(map.bjdong.some((e) => e.current === "2829099900")).toBe(false);
    expect(report.misses).toEqual([{ code: "2829099900", name: "인천광역시 검단구 새동" }]);
  });

  it("BL-6 규칙으로도 하나를 못 고르면 생성이 멈춘다(추측 금지)", () => {
    const rows = [...INCHEON, row("2826011900", "인천광역시 서구 마전동", false)];
    expect(() => buildLegacyMap(rows, INCHEON_GROUPS)).toThrow(/옛 코드 후보가 둘 이상/);
  });
});

describe("buildLegacyMap — 시·도 코드만 바뀐 묶음", () => {
  const JEONBUK: BjdRow[] = [
    row("4511100000", "전라북도 전주시 완산구", false),
    row("4511114100", "전라북도 전주시 완산구 효자동2가", false),
    row("4511199800", "전라북도 전주시 완산구 옛동", false),
    row("4511177700", "전라북도 전주시 완산구 바뀐동", false),
    row("5211100000", "전북특별자치도 전주시 완산구", true),
    row("5211114100", "전북특별자치도 전주시 완산구 효자동2가", true),
    row("5211199800", "전북특별자치도 전주시 완산구 새동", true),
    row("5211166600", "전북특별자치도 전주시 완산구 바뀐동", true),
  ];
  const groups = { renumbered: {}, sido: [{ current: "52", legacy: ["45"] }] };

  it("BL-7 시·군·구 쌍만 두고, 읍면동이 그대로인 동은 표에 넣지 않는다", () => {
    const { map } = buildLegacyMap(JEONBUK, groups);
    expect(map.sigungu).toEqual([{ current: "52111", legacy: "45111", legacyName: "전라북도 전주시 완산구" }]);
    expect(map.bjdong.some((e) => e.current === "5211114100")).toBe(false);
    expect(map.exclude).not.toContain("5211114100");
  });

  it("BL-8 치환이 다른 동(이름 다름)을 가리키거나 짝이 다른 코드면 exclude — 짝이 있으면 bjdong에도", () => {
    const { map, report } = buildLegacyMap(JEONBUK, groups);
    // 새동: 치환 4511199800 = 「옛동」(다른 동) → 후보를 내지 않는다
    expect(map.exclude).toContain("5211199800");
    expect(report.misses.map((m) => m.code)).toContain("5211199800");
    // 바뀐동: 같은 이름 옛 코드가 다른 뒷자리 → 법정동 표로
    expect(map.exclude).toContain("5211166600");
    expect(map.bjdong).toContainEqual({ current: "5211166600", legacy: "4511177700", legacyName: "전라북도 전주시 완산구 바뀐동" });
  });
});

describe("buildLegacyMap — 이름 변경·시·군·구 5자리 접두 묶음", () => {
  it("BL-9 이름이 바뀐 동은 RENAMED로 잇는다(여울동 ← 오산동) · 옛 코드가 폐지로 없으면 생성이 멈춘다", () => {
    const rows = [
      row("4159000000", "경기도 화성시", true),
      row("4159012900", "경기도 화성시 오산동", false),
      row("4159700000", "경기도 화성시 동탄구", true),
      row("4159711500", "경기도 화성시 동탄구 여울동", true),
    ];
    const groups = { renumbered: { "41597": ["41590"] }, sido: [], renamed: { "4159711500": "4159012900" } };
    const { map, report } = buildLegacyMap(rows, groups);
    expect(map.bjdong).toEqual([{ current: "4159711500", legacy: "4159012900", legacyName: "경기도 화성시 오산동" }]);
    expect(report.misses).toEqual([]);
    expect(() => buildLegacyMap(rows, { ...groups, renamed: { "4159711500": "4159099900" } })).toThrow(/이름 변경 대응/);
  });

  it("BL-10 5자리 접두(군위 27720 ← 47720) — 리 코드가 바뀐 곳은 법정동 표 + exclude", () => {
    const rows = [
      row("4772000000", "경상북도 군위군", false),
      row("4772025021", "경상북도 군위군 군위읍 동부리", false),
      row("4772031036", "경상북도 군위군 소보면 사리리", false),
      row("4772031021", "경상북도 군위군 소보면 다른리", false),
      row("2772000000", "대구광역시 군위군", true),
      row("2772025021", "대구광역시 군위군 군위읍 동부리", true),
      row("2772031021", "대구광역시 군위군 소보면 사리리", true),
    ];
    const { map } = buildLegacyMap(rows, { renumbered: {}, sido: [{ current: "27720", legacy: ["47720"] }] });
    expect(map.sigungu).toEqual([{ current: "27720", legacy: "47720", legacyName: "경상북도 군위군" }]);
    expect(map.bjdong).toEqual([{ current: "2772031021", legacy: "4772031036", legacyName: "경상북도 군위군 소보면 사리리" }]);
    expect(map.exclude).toEqual(["2772031021"]);
  });
});

describe("parseBjdTsv", () => {
  it("머리글을 건너뛰고 폐지여부를 alive로 읽는다", () => {
    const text = "법정동코드\t법정동명\t폐지여부\r\n2811013300\t인천광역시 중구 내동\t폐지\r\n2812514000\t인천광역시 제물포구 내동 \t존재\r\n";
    expect(parseBjdTsv(text)).toEqual([
      { code: "2811013300", name: "인천광역시 중구 내동", alive: false },
      { code: "2812514000", name: "인천광역시 제물포구 내동", alive: true },
    ]);
  });
});
