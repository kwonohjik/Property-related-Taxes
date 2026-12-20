/** 구독 CLI 실행부 — 인자·env·출력 해석(실제 CLI는 띄우지 않는다) */
import { describe, it, expect } from "vitest";
import { z } from "zod";
import { buildCliArgs, cliEnv, parseCliOutput } from "@/lib/claude-cli/runner";
import { ExtractionFailedError } from "@/lib/one-house-ai/model";
import { isUnlistedStockAiEnabled, usesCliRunner } from "@/lib/unlisted-stock-ai/access-guard";

const schema = z.object({ totalAssets: z.number().int() });
const init = JSON.stringify({ type: "system", subtype: "init", model: "claude-opus-5-5", apiKeySource: "none" });
const result = (extra: object) => JSON.stringify({ type: "result", subtype: "success", is_error: false, ...extra });

describe("CR-1 인자·env", () => {
  it("도구 전부 끔 · 구독 로그인을 막는 --bare 없음 · 스키마·시스템 프롬프트 전달", () => {
    const args = buildCliArgs("SYS", { type: "object" });
    expect(args[args.indexOf("--tools") + 1]).toBe("");
    expect(args).not.toContain("--bare");
    expect(args).toContain("--strict-mcp-config");
    expect(args[args.indexOf("--json-schema") + 1]).toBe('{"type":"object"}');
    expect(args[args.indexOf("--system-prompt") + 1]).toBe("SYS");
    expect(args[args.indexOf("--input-format") + 1]).toBe("stream-json");
  });

  it("MCP·반복 상한 — 허용 도구는 쉼표로 이은 값 하나(가변 인자가 뒤 인자를 먹지 않게) · 없으면 인자 자체가 없다", () => {
    const args = buildCliArgs("SYS", {}, { mcp: { configPath: "/t/mcp.json", allowedTools: ["mcp__law__a", "mcp__law__b"] }, maxTurns: 8 });
    expect(args[args.indexOf("--mcp-config") + 1]).toBe("/t/mcp.json");
    expect(args[args.indexOf("--allowedTools") + 1]).toBe("mcp__law__a,mcp__law__b");
    expect(args[args.indexOf("--max-turns") + 1]).toBe("8");
    expect(args).toContain("--strict-mcp-config");
    expect(args[args.indexOf("--tools") + 1]).toBe("");
    const plain = buildCliArgs("SYS", {});
    expect(plain).not.toContain("--mcp-config");
    expect(plain).not.toContain("--allowedTools");
    expect(plain).not.toContain("--max-turns");
  });

  it("🔴 자식 env에서 ANTHROPIC_API_KEY를 지운다(있으면 -p가 구독 대신 키로 과금) · 원본 env는 그대로", () => {
    const env = { ANTHROPIC_API_KEY: "k", PATH: "/bin" } as unknown as NodeJS.ProcessEnv;
    expect(cliEnv(env)).toEqual({ PATH: "/bin" });
    expect(env.ANTHROPIC_API_KEY).toBe("k");
  });
});

describe("CR-2 출력 해석", () => {
  it("결과 줄 없이 끝나면 stderr를 오류에 담는다(예: 스키마 거절)", () => {
    expect(() => parseCliOutput("", schema, "Error: --json-schema is not a valid JSON Schema")).toThrow(/not a valid JSON Schema/);
  });

  it("성공 — structured_output 검증 · init의 모델 · 사용량 4종", () => {
    const out = [init, "", result({ structured_output: { totalAssets: 10 }, usage: { input_tokens: 2, cache_read_input_tokens: 3, cache_creation_input_tokens: 4, output_tokens: 5 } })].join("\n");
    expect(parseCliOutput(out, schema)).toEqual({ parsed: { totalAssets: 10 }, model: "claude-opus-5-5", usage: { input: 2, cacheRead: 3, cacheWrite: 4, output: 5 }, turns: 0 });
  });

  it("반복 상한(error_max_turns) → 호출부 문구 · 문구가 없으면 기본 문구 · 성공이면 num_turns를 돌려준다", () => {
    const hit = result({ subtype: "error_max_turns", is_error: true, errors: ["Reached maximum number of turns (4)"] });
    expect(() => parseCliOutput(hit, schema, "", "조회 반복 상한(4회)에 걸려 결론을 내지 못했습니다")).toThrow("조회 반복 상한(4회)");
    expect(() => parseCliOutput(hit, schema)).toThrow(/반복 상한/);
    expect(parseCliOutput(result({ num_turns: 5, structured_output: { totalAssets: 1 } }), schema).turns).toBe(5);
  });

  it.each([
    ["결과 줄 없음", init, /응답이 없습니다/],
    ["로그인 만료", result({ is_error: true, result: "Not logged in · Please run /login" }), /로그인이 필요합니다/],
    ["사용 한도", result({ is_error: true, result: "You've hit your limit · resets 3pm" }), /사용 한도/],
    ["스키마 불일치", result({ structured_output: { totalAssets: "10" } }), /파싱 실패/],
    ["출력 잘림", result({ stop_reason: "max_tokens", structured_output: { totalAssets: 1 } }), /잘렸습니다/],
  ])("%s → ExtractionFailedError", (_, out, msg) => {
    expect(() => parseCliOutput(out, schema)).toThrow(ExtractionFailedError);
    expect(() => parseCliOutput(out, schema)).toThrow(msg);
  });
});

describe("CR-3 화면 활성 — API 키 없이 CLI 실행부로도 연다(게이트는 그대로)", () => {
  it("cli + 게이트 → 열림 · 게이트 없으면 닫힘 · 다른 값은 CLI 아님", () => {
    expect(isUnlistedStockAiEnabled({ NODE_ENV: "development", UNLISTED_STOCK_AI_DEV: "1", UNLISTED_STOCK_AI_RUNNER: "cli" })).toBe(true);
    expect(isUnlistedStockAiEnabled({ NODE_ENV: "production", UNLISTED_STOCK_AI_DEV: "1", UNLISTED_STOCK_AI_RUNNER: "cli" })).toBe(false);
    expect(isUnlistedStockAiEnabled({ NODE_ENV: "development", UNLISTED_STOCK_AI_RUNNER: "cli" })).toBe(false);
    expect(usesCliRunner({ UNLISTED_STOCK_AI_RUNNER: "api" })).toBe(false);
  });
});
