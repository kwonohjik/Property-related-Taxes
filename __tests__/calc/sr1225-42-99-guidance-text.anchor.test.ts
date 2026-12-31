/**
 * SR1225-42 · SR1225-99 — 안내 문구.
 *
 * - SR-42(사용자 결정 Q-22 (나)): 자율주택정비·가로주택정비·소규모재개발사업의 입주자 지위는 2022.1.1. 이후 취득분만 조합원입주권이다
 *   (소득세법 부칙 제7조① — 시행 2022.1.1. 「이 법 시행 이후 취득하는 조합원입주권부터 적용한다」). 칸 없이 안내에 넣는다.
 *   명부 권리 종류(`PresaleRightsSection`)와 1주택 판정 메뉴 양도 대상(`Step3`)이 같은 상수를 쓴다.
 * - SR-99: 양도 주택의 「사원용 주택」 설명을 명부 행과 같게 — 「소득세법 시행령」 §167의3①4호는 사용자의 특수관계인인 종업원을 뺀다.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RIGHT_TO_MOVE_IN_SCOPE_HINT } from "@/lib/calc/right-to-move-in-scope-hint";

describe("SR1225-42 조합원입주권 안내 — 소규모정비 2022.1.1. 이후 취득분만", () => {
  it("상수에 취득 시기 조건과 넣지 말라는 안내 · 종전 주택 멸실 전이면 주택", () => {
    expect(RIGHT_TO_MOVE_IN_SCOPE_HINT).toContain(
      "자율주택정비·가로주택정비·소규모재개발사업은 2022.1.1. 이후 취득분만 조합원입주권입니다. 그 전에 취득한 지위는 여기에 넣지 마세요 — 종전 주택이 아직 멸실되지 않았으면 주택으로 셉니다.",
    );
    // 종전 문장은 그대로 남는다
    expect(RIGHT_TO_MOVE_IN_SCOPE_HINT).toMatch(/소득세법 §88 9호.*주거환경개선사업 등 그 밖의 사업으로 받은 권리는 해당하지 않습니다/);
  });
  it("두 화면이 같은 상수를 쓴다", () => {
    expect(readFileSync("components/calc/transfer/PresaleRightsSection.tsx", "utf8")).toContain("{RIGHT_TO_MOVE_IN_SCOPE_HINT}");
    expect(readFileSync("app/calc/one-house-exemption/steps/Step3.tsx", "utf8")).toContain("${RIGHT_TO_MOVE_IN_SCOPE_HINT}");
  });
});

describe("SR1225-99 양도 주택 「사원용 주택」 설명 — 명부 행과 같은 문구", () => {
  const TEXT = 'description="종업원(특수관계인 제외)에게 10년 이상 무상 제공하는 사용자 소유 주택 (소령 §167의3①4호)"';
  it("양도 주택 칸과 명부 행이 같은 설명", () => {
    const selling = readFileSync("components/calc/transfer/SellingHouseExclusionSection.tsx", "utf8");
    expect(selling).toContain(TEXT);
    expect(selling).not.toContain('description="종업원에게 10년 이상 무상 제공"');
    expect(readFileSync("components/calc/transfer/HouseEntrySpecialExclusionSection.tsx", "utf8")).toContain(TEXT);
  });
});
