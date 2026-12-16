/**
 * anchor: 종부세 E2E는 날짜 칸 「연도」를 `exact: true`로만 잡는다.
 *
 * Step1 「과세연도」 드롭다운 트리거의 접근성 이름이 「과세연도」라서, `getByLabel("연도")`(substring
 * 매칭)는 날짜 칸 대신 그 트리거까지 잡는다. `.first()`는 엉뚱한 요소를 고르고 `.nth(1)`은
 * **조용히 한 칸씩 밀려** 다른 날짜 칸에 값을 넣는다 — 실패가 한참 뒤 다른 줄에서 난다(e2e/CLAUDE.md §1).
 * 이름을 「과세연도」로 두는 것이 맞아(스크린리더) 호출부가 exact를 쓴다.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const E2E = join(__dirname, "../../e2e");
const BARE = /getByLabel\("연도"\)/;

describe("종부세 E2E — getByLabel(\"연도\")는 exact 필수", () => {
  const files = [
    ...readdirSync(E2E).filter((f) => /^comprehensive-.*\.spec\.ts$/.test(f)).map((f) => join(E2E, f)),
    join(E2E, "_helpers/tax-flow.ts"),
  ];

  it("대상 파일이 있다(스캔이 비어 통과하는 일 방지)", () => {
    expect(files.length).toBeGreaterThan(30);
  });

  it.each(files)("%s", (file) => {
    expect(BARE.test(readFileSync(file, "utf-8"))).toBe(false);
  });
});
