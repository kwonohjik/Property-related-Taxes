/**
 * 1세대1주택 AI 법령 도구 stdio MCP 서버 — 진입점. 구독 CLI 실행부(`cli-tool-run.ts`)가 MCP 설정으로 띄운다:
 *   node_modules/.bin/tsx --tsconfig <저장소>/tsconfig.json lib/one-house-ai/law-mcp-main.ts
 *
 * env(설정 파일이 넣는다): `ONE_HOUSE_LAW_MCP_ALLOW` 허용 도구(쉼표) · `ONE_HOUSE_LAW_MCP_RECORD` 기록 파일 경로.
 * 법령 API 키 등 나머지 env는 CLI를 거쳐 개발 서버에서 물려받는다(2026-12-20 probe — `KOREAN_LAW_OC` 있음).
 * 도구 호출이 끝날 때마다 기록 파일을 통째로 다시 쓴다. stdout은 JSON-RPC 전용이다 — 로그는 stderr로만.
 */
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createLawTools, type LawToolName } from "./law-tools";
import { handleRpc, lawMcpRecord, LAW_MCP_ALLOW_ENV, LAW_MCP_RECORD_ENV, type RpcMessage } from "./law-mcp";

const NAMES: readonly LawToolName[] = ["lookup_statute", "search_interpretations", "read_interpretation"];
const allow = (process.env[LAW_MCP_ALLOW_ENV] ?? "").split(",").filter((n): n is LawToolName => (NAMES as readonly string[]).includes(n));
const recordPath = process.env[LAW_MCP_RECORD_ENV];
const law = createLawTools({ allow });

createInterface({ input: process.stdin }).on("line", async (line) => {
  let msg: RpcMessage;
  try {
    msg = JSON.parse(line) as RpcMessage;
  } catch {
    return;
  }
  const res = await handleRpc(law, msg);
  if (msg.method === "tools/call" && recordPath) writeFileSync(recordPath, JSON.stringify(lawMcpRecord(law)));
  if (res) process.stdout.write(`${JSON.stringify(res)}\n`);
});
