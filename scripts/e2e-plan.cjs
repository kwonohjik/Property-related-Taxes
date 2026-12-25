// CI playwright test --list: known-failures 필터 적용 후의 목록이 유일한 분배 기준.
const { readFileSync, writeFileSync, mkdirSync } = require("node:fs");
const { relative } = require("node:path");
const assert = require("node:assert/strict");

function validate(keys, shards) {
  const actual = shards.flat();
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(actual.length, keys.length);
  assert.deepEqual(new Set(actual), new Set(keys));
  assert.ok(shards.every((s) => s.length));
  // --test-list는 제목 경로의 접두사도 선택한다.
  const all = new Set(keys);
  for (const key of keys) {
    const parts = key.split(" › ");
    while (parts.length > 3) {
      parts.pop();
      assert.ok(!all.has(parts.join(" › ")), key);
    }
  }
}

function plan(tests, root, ms) {
  const times = Object.values(ms).sort((a, b) => a - b);
  const fallback = times[Math.floor(times.length / 2)];
  const groups = new Map();
  const keys = [];
  for (const test of tests) {
    const [, project, file, ...titles] = test.titlePath();
    assert.equal(relative(root, test.location.file), file);
    assert.ok([project, file, ...titles].every((s) => s && s.trim() === s && !/[›\r\n]/.test(s)));
    const key = [`[${project}]`, file, ...titles].join(" › ");
    keys.push(key);
    // Playwright 내부 모드가 바뀌면 추측하지 않고 기본 샤딩으로 복귀.
    let group = test;
    for (let s = test.parent; s; s = s.parent) {
      assert.ok(["none", "parallel", "default", "serial"].includes(s._parallelMode));
      if (s._parallelMode === "serial" || s._parallelMode === "default") group = s;
    }
    if (!groups.has(group)) groups.set(group, { keys: [], time: 0 });
    const entry = groups.get(group);
    entry.keys.push(key);
    const duration = ms[key] ?? fallback;
    assert.ok(Number.isFinite(duration) && duration > 0);
    entry.time += duration;
  }
  const shards = Array.from({ length: 12 }, () => ({ keys: [], time: 0 }));
  for (const group of [...groups.values()].sort((a, b) => b.time - a.time)) {
    const target = shards.reduce((a, b) => a.time <= b.time ? a : b);
    target.keys.push(...group.keys);
    target.time += group.time;
  }
  validate(keys, shards.map((s) => s.keys));
  console.log(`${keys.length} tests, ${keys.filter((k) => !ms[k]).length} estimates, missing=0 duplicate=0`);
  return shards;
}

module.exports = class Planner {
  onBegin(config, suite) {
    this.shards = plan(suite.allTests(), config.rootDir, JSON.parse(readFileSync(require.resolve("./e2e-timings.json"), "utf8")).ms);
  }
  onEnd(result) {
    if (result.status !== "passed" || !this.shards) return { status: "failed" };
    mkdirSync("e2e-plan");
    this.shards.forEach(({ keys, time }, i) => {
      console.log(i + 1, keys.length, time);
      writeFileSync(`e2e-plan/${i + 1}.txt`, keys.join("\n") + "\n");
    });
  }
};
module.exports.plan = plan;
module.exports.validate = validate;
