/**
 * anchor: 문화유산 주택 특례의 근거 표기 — 화면·결과에 보이는 문자열은 「§155⑥1호」로 통일한다(⑥은 1호만 남았다).
 * 「§155⑥·⑦·⑧」처럼 여러 항을 잇는 표기는 그대로 둔다(대조).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";
import { INHERITED_SPECIAL_OVERLAP_NOTICE } from "@/lib/tax-engine/one-house/overlap-notice";

const FILES = [
  "lib/tax-engine/transfer-tax-exemption.ts",
  "lib/tax-engine/multi-house-surcharge-deemed-exclusion.ts",
  "lib/tax-engine/one-house/unmet-exceptions.ts",
  "lib/tax-engine/one-house/overlap-notice.ts",
  "lib/tax-engine/legal-codes/transfer-house.ts",
  "components/calc/MultiHouseSurchargeDetailCard.tsx",
  "components/calc/transfer/JudgmentHandoffNoticeCard.tsx",
  "app/calc/transfer-tax/steps/step4-sections/HousesListSection.tsx",
];
const code = (file: string) => readFileSync(file, "utf8").split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)).join("\n").replace(/\/\/.*$|\/\*.*?\*\//gm, "");

describe("§155⑥1호 표기", () => {
  it.each(FILES)("%s — 호 없는 「§155⑥」 문자열이 없다", (file) => {
    const bare = code(file).split("\n").filter((l) => /§155(<\/b>)?⑥(?!1호|·|⑦)/.test(l));
    expect(bare).toEqual([]);
  });

  it("중과 배제 근거 상수와 겹침 고지", () => {
    expect(MULTI_HOUSE.CULTURAL_HERITAGE_2HOUSE_BASIS).toBe("소득세법 시행령 §167의10①15호·§155⑥1호");
    expect(INHERITED_SPECIAL_OVERLAP_NOTICE).toContain("문화유산 주택(§155⑥1호)·농어촌주택(§155⑦)");
  });
});
