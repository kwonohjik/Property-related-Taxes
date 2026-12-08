/**
 * anchor: 숫자·금액 표시는 로케일을 명시한다 — 인자 없는 `toLocaleString()` 금지 (RO2612 D2).
 *
 * 인자 없는 `toLocaleString()`은 브라우저 기본 로케일을 따른다. 프랑스어·러시아어 브라우저는
 * 「2 710 030」, 아랍어 브라우저는 아라비아 숫자로 찍어 화면·인쇄·PDF 금액이 깨진다
 * (r2-pdf-robust-01). 사용자 결정 D2(2026-12-08): 출력과 엔진을 가리지 않고 전부 "ko-KR"로 고정.
 * `toLocaleString(undefined, {...})`도 같은 이유로 막는다.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOTS = ["app", "components", "lib", "types", "hooks"];
const PATTERN = /\.toLocaleString\(\s*(\)|undefined\b)/;

function walk(dir: string, out: string[] = []): string[] {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of names) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith(".ts") || p.endsWith(".tsx")) out.push(p);
  }
  return out;
}

describe("toLocaleString 로케일 명시 — 전 소스", () => {
  it("🔑 인자 없는 toLocaleString()·toLocaleString(undefined, …)이 없다", () => {
    const hits: string[] = [];
    for (const root of ROOTS) {
      for (const file of walk(root)) {
        readFileSync(file, "utf8")
          .split("\n")
          .forEach((line, i) => {
            if (PATTERN.test(line)) hits.push(`${file}:${i + 1}`);
          });
      }
    }
    expect(hits).toEqual([]);
  });
});
