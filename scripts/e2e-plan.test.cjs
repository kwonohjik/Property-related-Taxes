const assert = require("node:assert/strict");
const test = require("node:test");
const { plan, validate } = require("./e2e-plan.cjs");

test("신규 테스트와 중첩 serial 그룹을 한 번씩 분배", () => {
  const serial = { _parallelMode: "serial" };
  const tests = Array.from({ length: 15 }, (_, i) => ({
    titlePath: () => ["", "chromium", "a.spec.ts", String(i)],
    location: { file: "/e2e/a.spec.ts" },
    parent: { _parallelMode: "none", parent: i < 2 ? serial : undefined },
  }));
  const shards = plan(tests, "/e2e", { "[chromium] › a.spec.ts › 2": 100 });
  assert.equal(shards.filter((s) => s.keys.some((k) => / › [01]$/.test(k))).length, 1);
  assert.equal(shards.flatMap((s) => s.keys).length, 15);
});

test("누락, 중복, 접두사 충돌은 계획을 거부", () => {
  const a = "[chromium] › a.spec.ts › a";
  const b = a + " › b";
  assert.throws(() => validate([a, "c"], [[a]]));
  assert.throws(() => validate([a, "c"], [[a], [a]]));
  assert.throws(() => validate([a, b], [[a], [b]]));
});
