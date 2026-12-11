/**
 * 차분 스냅샷 — 다층 소유 그래프 일반화 전(2단계 `intermediaryCorps`)의 엔진 출력과
 * **byte 동일**함을 증명한다. 스냅샷 JSON은 일반화 **이전** 엔진(master 85590b0c9)에서 만들었다.
 *
 * 실패하면 «구 입력의 결과가 바뀐 것»이다 — 의도한 변경이면 스냅샷을 다시 만들기 전에
 * 어떤 입력이 왜 바뀌는지 먼저 설명할 수 있어야 한다(`UPDATE_LEGACY_GRID=1`은 그 뒤에만).
 */
import { describe, it, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { buildLegacyGrid, legacyDigest } from "./_fixtures/related-corp-legacy-grid";

const SNAPSHOT = join(__dirname, "_fixtures", "related-corp-legacy-grid.snapshot.json");
const COUNT = 1500;

describe("§45의3 구 입력 격자 — 차분 스냅샷", () => {
  const grid = buildLegacyGrid(COUNT);
  const digests = grid.map((input) => legacyDigest(() => calcRelatedCorpGift(input)));

  if (process.env.UPDATE_LEGACY_GRID === "1") {
    writeFileSync(SNAPSHOT, JSON.stringify(digests));
  }

  it(`${COUNT}건의 결과가 스냅샷과 일치한다`, () => {
    const snap: string[] = JSON.parse(readFileSync(SNAPSHOT, "utf-8"));
    expect(snap.length).toBe(COUNT);
    const diff = digests
      .map((d, i) => (d === snap[i] ? -1 : i))
      .filter((i) => i >= 0);
    expect(diff).toEqual([]);
  });

  it("격자가 구별력이 있다(과세·비과세·차단이 모두 섞여 있다)", () => {
    const results = grid.map((i) => {
      try {
        return calcRelatedCorpGift(i);
      } catch {
        return undefined;
      }
    });
    const applied = results.filter((r) => r?.applied).length;
    const blocked = results.filter((r) => r?.eraBlocked).length;
    const zero = results.filter((r) => r && !r.applied && !r.eraBlocked).length;
    expect(applied).toBeGreaterThan(200);
    expect(blocked).toBeGreaterThan(50);
    expect(zero).toBeGreaterThan(50);
    // 간접출자법인이 실제로 계산에 들어간 건
    const withIndirect = results.filter((r) => r?.recipientBreakdown?.some((x) => x.indirectGain > 0)).length;
    expect(withIndirect).toBeGreaterThan(100);
  });
});
