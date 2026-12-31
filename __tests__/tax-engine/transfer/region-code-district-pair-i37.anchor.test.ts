/**
 * 2026-11 리뷰 I-37(PR-31 몫) — 엔진이 판정 입력에 `regionCode`를 옮겨 담으면 「지정 지구 안인가」 선언도 함께 담는다.
 *
 * 지구 한정 동은 선언이 빠지면 「지정」으로 읽혀 거주요건이 걸린다. 겸용 판정 입력에서 이 짝이 빠졌었다(D-77).
 * 타입은 두 칸 모두 선택이라 tsc가 잡지 못한다 — 소스로 본다.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "../../../lib/tax-engine");
const COPY = /^\s+regionCode: \w+\??\.regionCode\b/;

describe("I-37 regionCode ↔ regionInDesignatedDistrict 짝", () => {
  it("객체에 regionCode를 옮겨 담는 곳은 앞뒤 3줄 안에 지구 선언도 담는다", () => {
    const sites: string[] = [];
    const missing: string[] = [];
    for (const f of readdirSync(ROOT, { recursive: true, encoding: "utf8" }).filter((n) => n.endsWith(".ts"))) {
      const lines = readFileSync(join(ROOT, f), "utf8").split("\n");
      lines.forEach((line, i) => {
        if (!COPY.test(line)) return;
        sites.push(`${f}:${i + 1}`);
        if (!/inDesignatedDistrict|regionInDesignatedDistrict/i.test(lines.slice(Math.max(0, i - 3), i + 4).join("\n"))) {
          missing.push(`${f}:${i + 1}`);
        }
      });
    }
    expect(missing).toEqual([]);
    // 정규식이 아무것도 못 잡으면 위 단언은 비어 있다
    expect(sites.length).toBeGreaterThanOrEqual(5);
  });
});
