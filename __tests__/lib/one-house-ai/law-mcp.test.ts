/** 법령 도구 stdio MCP 서버 — JSON-RPC 한 통 처리(프로세스·법제처 호출 없이 가짜 도구로) */
import { describe, it, expect } from "vitest";
import { handleRpc, lawMcpRecord, type LawToolSet } from "@/lib/one-house-ai/law-mcp";

function fakeLaw(run: (input: { q: string }) => Promise<string>): LawToolSet {
  const law: LawToolSet = { tools: [], lookups: [], readDocs: new Map() };
  law.tools.push({
    name: "lookup_statute",
    description: "조문 조회",
    input_schema: { type: "object", properties: { q: { type: "string" } }, required: ["q"] },
    parse: (c: unknown) => {
      const q = (c as { q?: unknown }).q;
      if (typeof q !== "string") throw new Error("q가 없습니다");
      return { q };
    },
    run: run as never,
  } as LawToolSet["tools"][number]);
  return law;
}

describe("LM-1 MCP 요청 처리", () => {
  it("initialize는 받은 protocolVersion을 그대로 · tools/list는 이름·설명·inputSchema", async () => {
    const law = fakeLaw(async () => "");
    expect(await handleRpc(law, { jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-11-25" } })).toMatchObject({
      id: 0,
      result: { protocolVersion: "2025-11-25", capabilities: { tools: {} } },
    });
    expect(await handleRpc(law, { id: 1, method: "tools/list" })).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: { tools: [{ name: "lookup_statute", description: "조문 조회", inputSchema: { type: "object", properties: { q: { type: "string" } }, required: ["q"] } }] },
    });
  });

  it("tools/call 성공 → 텍스트 content · 도구가 던지면/입력이 틀리면/없는 도구면 isError(모델이 받고 계속한다)", async () => {
    const law = fakeLaw(async ({ q }) => {
      if (q === "boom") throw new Error("조문 조회는 요청당 10회까지다");
      return `본문:${q}`;
    });
    expect(await handleRpc(law, { id: 2, method: "tools/call", params: { name: "lookup_statute", arguments: { q: "155" } } })).toEqual({
      jsonrpc: "2.0",
      id: 2,
      result: { content: [{ type: "text", text: "본문:155" }] },
    });
    expect(await handleRpc(law, { id: 3, method: "tools/call", params: { name: "lookup_statute", arguments: { q: "boom" } } })).toMatchObject({
      result: { isError: true, content: [{ type: "text", text: "조문 조회는 요청당 10회까지다" }] },
    });
    expect(await handleRpc(law, { id: 4, method: "tools/call", params: { name: "lookup_statute", arguments: {} } })).toMatchObject({
      result: { isError: true, content: [{ text: "q가 없습니다" }] },
    });
    expect(await handleRpc(law, { id: 5, method: "tools/call", params: { name: "read_interpretation", arguments: {} } })).toMatchObject({
      result: { isError: true },
    });
  });

  it("알림(id 없음)에는 답하지 않는다 · 모르는 메서드는 JSON-RPC 오류 · ping은 빈 결과", async () => {
    const law = fakeLaw(async () => "");
    expect(await handleRpc(law, { method: "notifications/initialized" })).toBeNull();
    expect(await handleRpc(law, { id: 6, method: "resources/list" })).toMatchObject({ error: { code: -32601 } });
    expect(await handleRpc(law, { id: 7, method: "ping" })).toEqual({ jsonrpc: "2.0", id: 7, result: {} });
  });

  it("기록 = 조회 기록 + 읽은 문서 값", () => {
    const law = fakeLaw(async () => "");
    law.lookups.push({ tool: "lookup_statute", input: {}, ok: true, summary: "s" });
    law.readDocs.set("k", { source: "nts", id: "1", docNo: "D-1", title: "t", date: "2024-01-01", url: "" });
    expect(lawMcpRecord(law)).toEqual({ lookups: law.lookups, readDocs: [law.readDocs.get("k")] });
  });
});
