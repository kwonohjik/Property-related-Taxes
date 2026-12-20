/**
 * 1세대1주택 AI — 법령 도구를 **stdio MCP 서버**로 내보내는 요청 처리부(구독 `claude -p` 경로 전용).
 *
 * API 경로는 SDK 도구 러너가 `createLawTools`의 도구를 직접 부른다. CLI 경로는 클라이언트 도구를 받지 않으므로 같은 도구를
 * MCP로 감싼다 — 조회 상한·검색어 개인정보 거절·조회 기록·읽은 문서가 API 경로와 같은 코드로 돈다(원격 KoreanLaw MCP를 쓰지 않는
 * 이유 — live-law 계획 D-4). 서버 1개 = CLI 호출 1번 = 요청 1번이라 상한 카운터가 요청 단위다.
 *
 * 실행 진입점은 `law-mcp-main.ts`(tsx로 띄운다). 여기는 프로세스 없이 시험할 수 있게 JSON-RPC 한 통을 처리하는 함수만 둔다.
 * 처리하는 메서드: `initialize` · `tools/list` · `tools/call` · `ping`. 알림(id 없음)에는 답하지 않는다.
 */
import type { createLawTools, LawLookup, ReadDoc } from "./law-tools";

export type LawToolSet = ReturnType<typeof createLawTools>;

export type RpcMessage = { jsonrpc?: string; id?: string | number; method?: string; params?: Record<string, unknown> };

const ok = (id: string | number, result: unknown) => ({ jsonrpc: "2.0" as const, id, result });

/** 도구 실패는 MCP `isError` 결과로 돌려준다 — 모델은 is_error 도구 결과로 받고 계속한다(SDK 경로에서 도구가 던질 때와 같다) */
const toolError = (id: string | number, message: string) => ok(id, { isError: true, content: [{ type: "text", text: message }] });

export async function handleRpc(law: LawToolSet, msg: RpcMessage): Promise<object | null> {
  if (msg.id === undefined || msg.id === null) return null;
  const id = msg.id;
  switch (msg.method) {
    case "initialize":
      return ok(id, {
        protocolVersion: typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "one-house-law", version: "1" },
      });
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, {
        tools: law.tools.map((t) => ({ name: t.name, description: "description" in t ? t.description : undefined, inputSchema: "input_schema" in t ? t.input_schema : undefined })),
      });
    case "tools/call": {
      const tool = law.tools.find((t) => t.name === msg.params?.name);
      if (!tool) return toolError(id, `알 수 없는 도구: ${String(msg.params?.name)}`);
      try {
        const out = await tool.run(tool.parse(msg.params?.arguments ?? {}));
        return ok(id, { content: [{ type: "text", text: typeof out === "string" ? out : JSON.stringify(out) }] });
      } catch (e) {
        return toolError(id, e instanceof Error ? e.message : String(e));
      }
    }
    default:
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${String(msg.method)}` } };
  }
}

/** 기록 파일 내용 — 요청이 끝나면 CLI 실행부가 읽어 `law.lookups`·`law.readDocs`에 채운다 */
export type LawMcpRecord = { lookups: LawLookup[]; readDocs: ReadDoc[] };

export function lawMcpRecord(law: LawToolSet): LawMcpRecord {
  return { lookups: law.lookups, readDocs: [...law.readDocs.values()] };
}

export const LAW_MCP_ALLOW_ENV = "ONE_HOUSE_LAW_MCP_ALLOW";
export const LAW_MCP_RECORD_ENV = "ONE_HOUSE_LAW_MCP_RECORD";
