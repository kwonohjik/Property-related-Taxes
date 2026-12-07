/**
 * MHS2612-MS-61 — 다주택 중과 판정 메뉴 도입 전에 쓴 「판정 메뉴는 묻지·싣지 않는다」·「엔진은 0을 3억 이하로 읽는다」류
 * 주석이 현재 동작과 반대로 남지 않았음을 대상 파일 소스로 단언한다(정적 테스트 — 값 anchor 없음).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FILES = [
  "lib/calc/surcharge-price-criteria.ts",
  "lib/calc/multi-house-surcharge-validate.ts",
  "components/calc/transfer/HouseEntryEditor.tsx",
  "components/calc/transfer/HouseEntryRentalTypeSection.tsx",
  "app/calc/transfer-tax/steps/step4-sections/HousesListSection.tsx",
  "lib/calc/transfer-tax-api-houses.ts",
  "lib/calc/spouse-holding-scope.ts",
  "lib/stores/calc-wizard-asset-house-entry.ts",
  "lib/calc/selling-std-price-scope.ts",
];

const STALE =
  /(?<!1세대1주택 )(?<!1주택 )판정 메뉴는 (묻지|열지|넘기지|싣지)|계산기만 연다|계산기 전용\. 판정 메뉴는|0을 (「3억 이하」|3억 이하)로 읽는다|그 전 양도는 중과가 없다|(?<!1세대1주택 )판정 메뉴는 `sellingExclusion`을\s*\n?\s*넘기지/;

describe("MHS2612-MS-61 낡은 주석 문구 부재", () => {
  for (const f of FILES) {
    it(f, () => {
      const src = readFileSync(join(process.cwd(), f), "utf8");
      expect(src).not.toMatch(STALE);
    });
  }
  it("정규식은 낡은 문구를 실제로 잡는다(자기 검증)", () => {
    expect("// 판정 메뉴는 묻지 않는다").toMatch(STALE);
    expect("엔진은 0을 3억 이하로 읽는다").toMatch(STALE);
  });
});
