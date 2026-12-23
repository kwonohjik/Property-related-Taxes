/** 1주택 AI 실행부 고르기 — API(SDK) / 구독 CLI. CLI는 모의로 바꾸고 MCP 설정·기록 채움·임시 폴더 정리를 본다 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

const cli = vi.fn();
vi.mock("@/lib/claude-cli/runner", () => ({ runStructuredViaCli: (p: unknown) => cli(p) }));
const sdkTools = vi.fn();
const sdkStructured = vi.fn();
vi.mock("@/lib/one-house-ai/tool-run", () => ({ runWithTools: (p: unknown) => sdkTools(p), runStructured: (p: unknown) => sdkStructured(p) }));

import { lawMcpConfig, runStructuredOneHouse, runWithLawTools } from "@/lib/one-house-ai/cli-tool-run";
import { createLawTools } from "@/lib/one-house-ai/law-tools";

const schema = z.object({ a: z.number() });
const base = { system: "S", user: "U", schema, maxIterations: 8, maxTokens: 64000 };
const usage = { input: 1, cacheRead: 0, cacheWrite: 0, output: 1 };

beforeEach(() => {
  vi.stubEnv("ONE_HOUSE_AI_RUNNER", "cli");
  sdkTools.mockResolvedValue({ parsed: { a: 1 }, model: "m", usage, iterations: 1 });
  sdkStructured.mockResolvedValue({ parsed: { a: 1 }, model: "m", usage });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("CT-1 실행부 고르기", () => {
  it("env가 cli가 아니면 SDK(도구 = law.tools) · cli여도 client를 넘기면 SDK", async () => {
    vi.stubEnv("ONE_HOUSE_AI_RUNNER", "api");
    const law = createLawTools({ allow: ["lookup_statute"] });
    await runWithLawTools({ ...base, law });
    expect(sdkTools.mock.calls[0][0].tools).toBe(law.tools);
    vi.stubEnv("ONE_HOUSE_AI_RUNNER", "cli");
    await runWithLawTools({ ...base, law, client: {} as never });
    await runStructuredOneHouse({ ...base, client: {} as never });
    expect(sdkTools).toHaveBeenCalledTimes(2);
    expect(sdkStructured).toHaveBeenCalledTimes(1);
    expect(cli).not.toHaveBeenCalled();
  });

  it("원문 검증(도구 없음)은 cli면 MCP 없이 CLI로", async () => {
    cli.mockResolvedValue({ parsed: { a: 2 }, model: "m", usage, turns: 2 });
    await runStructuredOneHouse({ ...base });
    expect(cli.mock.calls[0][0].mcp).toBeUndefined();
    expect(sdkStructured).not.toHaveBeenCalled();
  });
});

describe("CT-2 CLI 도구 루프", () => {
  it("허용 도구 = law.tools 이름(mcp__law__*) · 반복 상한 = maxIterations · 상한 문구 · 기록 파일을 law에 채우고 임시 폴더를 지운다", async () => {
    let dir = "";
    cli.mockImplementation(async (p: { mcp: { configPath: string } }) => {
      dir = path.dirname(p.mcp.configPath);
      const conf = JSON.parse(readFileSync(p.mcp.configPath, "utf8"));
      const env = conf.mcpServers.law.env;
      expect(env.ONE_HOUSE_LAW_MCP_ALLOW).toBe("lookup_statute,search_interpretations,read_interpretation");
      writeFileSync(env.ONE_HOUSE_LAW_MCP_RECORD, JSON.stringify({
        lookups: [{ tool: "read_interpretation", input: { id: "9" }, ok: true, summary: "서면-2024-부동산-1" }],
        readDocs: [{ source: "nts", id: "9", docNo: "서면-2024-부동산-1", title: "t", date: "2024-01-01", url: "u" }],
      }));
      return { parsed: { a: 3 }, model: "claude-opus-5-5", usage, turns: 6 };
    });
    const law = createLawTools({ allow: ["lookup_statute", "search_interpretations", "read_interpretation"] });
    const r = await runWithLawTools({ ...base, law });
    const p = cli.mock.calls[0][0];
    expect(p.mcp.allowedTools).toEqual(["mcp__law__lookup_statute", "mcp__law__search_interpretations", "mcp__law__read_interpretation"]);
    expect(p.maxTurns).toBe(8);
    expect(p.maxTurnsMessage).toBe("조회 반복 상한(8회)에 걸려 결론을 내지 못했습니다");
    expect(r).toEqual({ parsed: { a: 3 }, model: "claude-opus-5-5", usage, iterations: 6 });
    expect(law.lookups).toHaveLength(1);
    expect([...law.readDocs.values()].map((d) => d.docNo)).toEqual(["서면-2024-부동산-1"]);
    expect(existsSync(dir)).toBe(false);
  });

  it("도구를 한 번도 안 불렀으면(기록 파일 없음) law는 비어 있다 · 실패해도 임시 폴더를 지운다 · 요청마다 다른 폴더", async () => {
    const dirs: string[] = [];
    cli.mockImplementation(async (p: { mcp: { configPath: string } }) => {
      dirs.push(path.dirname(p.mcp.configPath));
      if (dirs.length === 2) throw new Error("boom");
      return { parsed: { a: 1 }, model: "m", usage, turns: 2 };
    });
    const law = createLawTools({ allow: ["lookup_statute"] });
    await runWithLawTools({ ...base, law });
    expect(law.lookups).toEqual([]);
    await expect(runWithLawTools({ ...base, law: createLawTools({ allow: ["lookup_statute"] }) })).rejects.toThrow("boom");
    expect(dirs[0]).not.toBe(dirs[1]);
    expect(dirs.some(existsSync)).toBe(false);
  });

  it("MCP 설정 — 저장소의 tsx로 law-mcp-main.ts를 띄운다", () => {
    const c = lawMcpConfig(["lookup_statute"], "/r.json", "/repo");
    expect(c.mcpServers.law).toEqual({
      type: "stdio",
      command: path.join("/repo", "node_modules", ".bin", "tsx"),
      args: ["--tsconfig", path.join("/repo", "tsconfig.json"), path.join("/repo", "lib", "one-house-ai", "law-mcp-main.ts")],
      env: { ONE_HOUSE_LAW_MCP_ALLOW: "lookup_statute", ONE_HOUSE_LAW_MCP_RECORD: "/r.json" },
    });
  });
});
