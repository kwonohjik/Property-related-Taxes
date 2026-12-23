/** scripts/run-vitest-files.mjs — 빈 목록을 「전체」로 돌리거나 조용히 통과시키지 않는다 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPT = join(__dirname, "..", "..", "scripts", "run-vitest-files.mjs");
const dir = mkdtempSync(join(tmpdir(), "run-vitest-files-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const run = (...args: string[]) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

describe("run-vitest-files", () => {
  it("빈 목록이면 실패한다", () => {
    const list = join(dir, "empty.txt");
    writeFileSync(list, "\r\n\n");
    const r = run(list);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("돌릴 테스트 파일이 없습니다");
  });
  it("목록 파일을 안 주면 사용법을 알리고 실패한다", () => {
    expect(run().status).toBe(2);
  });
});
