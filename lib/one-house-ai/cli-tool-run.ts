/**
 * 1세대1주택 AI — 법령 도구 루프의 실행부 고르기(서버 전용).
 *
 * `client`를 넘기지 않았고 `ONE_HOUSE_AI_RUNNER=cli`이면 구독 `claude -p`로, 아니면 SDK 도구 러너(`runWithTools`)로 간다.
 * 고르는 곳을 `runWithTools`·`runStructured` 안이 아니라 1주택 호출부로 둔 이유: `runStructured`는 비상장주식 파이프라인의
 * 기본 실행부이기도 해서, 안에서 1주택 env를 보면 비상장주식까지 따라 바뀐다.
 *
 * CLI 경로: 요청마다 임시 폴더에 MCP 설정·기록 파일을 두고 `law-mcp-main.ts`를 tsx로 띄운다. 끝나면 기록 파일을 읽어
 * 호출부가 만든 `law`(=`createLawTools` 결과)의 `lookups`·`readDocs`에 채운다 — 그래서 추출·의견·route는 경로를 몰라도 된다.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { runStructuredViaCli } from "@/lib/claude-cli/runner";
import { docKey } from "@/lib/korean-law/doc-key";
import { usesOneHouseCliRunner } from "./access-guard";
import { LAW_MCP_ALLOW_ENV, LAW_MCP_RECORD_ENV, type LawMcpRecord, type LawToolSet } from "./law-mcp";
import { runStructured, runWithTools, type ToolRunResult } from "./tool-run";

/** MCP 서버 이름 — 도구는 모델에게 `mcp__law__<도구>`로 보인다 */
const SERVER = "law";

export function lawMcpConfig(allow: readonly string[], recordPath: string, root = process.cwd()) {
  return {
    mcpServers: {
      [SERVER]: {
        type: "stdio",
        command: path.join(root, "node_modules", ".bin", "tsx"),
        args: ["--tsconfig", path.join(root, "tsconfig.json"), path.join(root, "lib", "one-house-ai", "law-mcp-main.ts")],
        env: { [LAW_MCP_ALLOW_ENV]: allow.join(","), [LAW_MCP_RECORD_ENV]: recordPath },
      },
    },
  };
}

/** 기록 파일 → 호출부의 `law`에 채운다(기록이 없으면 — 도구를 안 불렀다 — 그대로 둔다) */
export function fillLawRecord(law: LawToolSet, recordPath: string): void {
  if (!existsSync(recordPath)) return;
  const rec = JSON.parse(readFileSync(recordPath, "utf8")) as LawMcpRecord;
  law.lookups.push(...rec.lookups);
  for (const d of rec.readDocs) law.readDocs.set(docKey(d.docNo), d);
}

export async function runWithLawTools<T>(params: {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  law: LawToolSet;
  maxIterations: number;
  maxTokens: number;
  client?: Anthropic;
  signal?: AbortSignal;
}): Promise<ToolRunResult<T>> {
  const { law, ...rest } = params;
  if (params.client || !usesOneHouseCliRunner()) return runWithTools({ ...rest, tools: law.tools });

  const dir = mkdtempSync(path.join(os.tmpdir(), "kortax-one-house-law-"));
  try {
    const recordPath = path.join(dir, "record.json");
    const configPath = path.join(dir, "mcp.json");
    const allow = law.tools.map((t) => t.name);
    writeFileSync(configPath, JSON.stringify(lawMcpConfig(allow, recordPath)));
    const run = await runStructuredViaCli({
      system: params.system,
      user: params.user,
      schema: params.schema,
      maxTokens: params.maxTokens,
      signal: params.signal,
      mcp: { configPath, allowedTools: allow.map((n) => `mcp__${SERVER}__${n}`) },
      maxTurns: params.maxIterations,
      maxTurnsMessage: `조회 반복 상한(${params.maxIterations}회)에 걸려 결론을 내지 못했습니다`,
    });
    fillLawRecord(law, recordPath);
    return { parsed: run.parsed, model: run.model, usage: run.usage, iterations: run.turns };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** 도구 없는 단발 구조화 호출(원문 검증) — 고르는 규칙은 `runWithLawTools`와 같다 */
export function runStructuredOneHouse<T>(params: Parameters<typeof runStructured<T>>[0]) {
  if (params.client || !usesOneHouseCliRunner()) return runStructured(params);
  return runStructuredViaCli({ system: params.system, user: params.user, schema: params.schema, maxTokens: params.maxTokens, signal: params.signal });
}
