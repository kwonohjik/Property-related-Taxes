/**
 * **구독 `claude` CLI 실행부**(서버 전용 · 로컬 개발 서버) — 비상장주식 PDF 자동 입력과 1세대1주택 AI가 같이 쓴다.
 *
 * API 키 대신 로그인된 Claude 구독으로 호출한다(사용 한도는 claude.ai 채팅과 공유). 방식은 tax-board `server.js` `/api/sample`과 같다.
 * - 비상장주식: `UNLISTED_STOCK_AI_RUNNER=cli`이면 route가 `runStructuredViaCli`를 `runUnlistedAiPipeline`의 `runner`로 넘긴다.
 * - 1주택: `ONE_HOUSE_AI_RUNNER=cli`이면 추출·의견·검증이 이 실행부로 간다. 법령 도구는 `mcp`로 붙인다(`lib/one-house-ai/cli-tool-run.ts`).
 *
 * - 입력: `--input-format stream-json`으로 PDF `document` 블록과 지시문을 그대로 넘긴다(2026-12-20 probe — 텍스트·스캔 PDF 모두 읽힘).
 * - 출력: `--json-schema`(Zod → JSON Schema draft-7 — CLI 검사기는 Zod 기본값 2020-12를 거절한다) → 결과 줄의 `structured_output`을 같은 Zod 스키마로 다시 검증한다.
 * - 🔴 자식 env에서 `ANTHROPIC_API_KEY`를 지운다 — `-p`는 키가 있으면 항상 키를 쓴다(구독 대신 API 과금). `.env.local`에 키가 있다.
 * - 내장 도구·사용자 MCP·사용자 설정(플러그인·훅)을 모두 끄고 빈 임시 폴더에서 띄운다 — 이 저장소의 CLAUDE.md가 적용되지 않게.
 *   `mcp`를 주면 그 설정 파일의 서버만 붙고, 허용 목록의 도구만 쓸 수 있다(허용 없이는 권한 거절 — 2026-12-20 probe).
 * - `maxTurns`는 모델 호출 수 상한이다 — SDK `max_iterations`와 같은 수(도구 3회 + 최종 답 = 4에서 통과, 3에서 중단 · probe).
 * - `maxTokens`는 CLI에 해당 인자가 없어 쓰지 않는다. API 경로의 서버 측 대체 모델·1시간 캐시도 없다.
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import { ExtractionFailedError, ONE_HOUSE_EXTRACTION_MODEL, type AiUsage } from "@/lib/one-house-ai/model";

/** 호출 1회 상한 — route `maxDuration`(300초)과 같다 */
const CLI_TIMEOUT_MS = 300_000;

/** 붙일 MCP 서버 — 설정 파일 경로와 허용할 도구 이름(`mcp__<서버>__<도구>`) */
export type CliMcp = { configPath: string; allowedTools: readonly string[] };

export function buildCliArgs(system: string, jsonSchema: unknown, opts: { mcp?: CliMcp; maxTurns?: number } = {}): string[] {
  return [
    "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
    "--model", ONE_HOUSE_EXTRACTION_MODEL, "--effort", "high",
    "--tools", "", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence",
    "--setting-sources", "project,local",
    // 🔴 `--allowedTools`는 가변 인자다 — 값은 쉼표로 이은 하나로 준다(뒤 인자를 도구 이름으로 먹지 않게)
    ...(opts.mcp ? ["--mcp-config", opts.mcp.configPath, "--allowedTools", opts.mcp.allowedTools.join(",")] : []),
    ...(opts.maxTurns ? ["--max-turns", String(opts.maxTurns)] : []),
    "--json-schema", JSON.stringify(jsonSchema),
    "--system-prompt", system,
  ];
}

export function cliEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out = { ...env };
  delete out.ANTHROPIC_API_KEY;
  return out;
}

type CliLine = {
  type?: string;
  subtype?: string;
  num_turns?: number;
  model?: string;
  is_error?: boolean;
  result?: unknown;
  stop_reason?: string;
  api_error_status?: number;
  structured_output?: unknown;
  usage?: { input_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number; output_tokens?: number };
};

/** 오류 결과 → 화면에 보일 문구(로그인 만료·사용 한도는 따로 안내) */
function cliErrorMessage(line: CliLine): string {
  const text = String(line.result ?? "");
  if (line.api_error_status === 401 || /not logged in|\/login|oauth token|authentication/i.test(text)) {
    return "claude CLI 로그인이 필요합니다 — 터미널에서 claude를 실행해 /login 하세요";
  }
  if (/usage limit|hit your limit|limit (reached|will reset)/i.test(text)) return "Claude 구독 사용 한도에 도달했습니다";
  return `claude CLI 오류: ${text.slice(0, 200) || "알 수 없음"}`;
}

/** `--output-format stream-json` 출력(줄마다 JSON) → 검증된 구조화 출력 · 모델 · 사용량 */
export type CliRunResult<T> = { parsed: T; model: string; usage: AiUsage; turns: number };

export function parseCliOutput<T>(stdout: string, schema: z.ZodType<T>, stderr = "", maxTurnsMessage?: string): CliRunResult<T> {
  const lines: CliLine[] = [];
  for (const raw of stdout.split("\n")) {
    try {
      lines.push(JSON.parse(raw) as CliLine);
    } catch {
      // 빈 줄·JSON 아닌 줄은 건너뛴다
    }
  }
  const result = lines.find((l) => l.type === "result");
  if (!result) throw new ExtractionFailedError(`claude CLI 응답이 없습니다${stderr.trim() ? ` — ${stderr.trim().slice(0, 200)}` : ""}`);
  if (result.subtype === "error_max_turns") throw new ExtractionFailedError(maxTurnsMessage ?? "호출 반복 상한에 걸려 결론을 내지 못했습니다");
  if (result.is_error) throw new ExtractionFailedError(cliErrorMessage(result));
  if (result.stop_reason === "refusal") throw new ExtractionFailedError("거절: refusal");
  if (result.stop_reason === "max_tokens") throw new ExtractionFailedError("출력 한도에 걸려 응답이 잘렸습니다");
  const out = schema.safeParse(result.structured_output);
  if (!out.success) throw new ExtractionFailedError("구조화 출력 파싱 실패");
  const init = lines.find((l) => l.type === "system" && l.subtype === "init");
  const u = result.usage ?? {};
  return {
    parsed: out.data,
    model: init?.model ?? ONE_HOUSE_EXTRACTION_MODEL,
    usage: { input: u.input_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0, output: u.output_tokens ?? 0 },
    turns: result.num_turns ?? 0,
  };
}

export function runStructuredViaCli<T>(params: {
  system: string;
  user: string | Anthropic.Beta.BetaContentBlockParam[];
  schema: z.ZodType<T>;
  maxTokens: number;
  signal?: AbortSignal;
  mcp?: CliMcp;
  maxTurns?: number;
  /** `maxTurns`에 걸렸을 때의 문구 */
  maxTurnsMessage?: string;
}): Promise<CliRunResult<T>> {
  const cwd = path.join(os.tmpdir(), "kortax-claude-cli");
  mkdirSync(cwd, { recursive: true });
  return new Promise((resolve, reject) => {
    params.signal?.throwIfAborted();
    const child = spawn(
      "claude",
      buildCliArgs(params.system, z.toJSONSchema(params.schema, { target: "draft-7" }), { mcp: params.mcp, maxTurns: params.maxTurns }),
      { cwd, env: cliEnv(process.env) },
    );
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const kill = () => child.kill();
    params.signal?.addEventListener("abort", kill, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, CLI_TIMEOUT_MS);
    child.stdout.on("data", (c) => (stdout += c));
    child.stderr.on("data", (c) => (stderr += c));
    // CLI가 stdin을 다 읽기 전에 끝나면 EPIPE — 결과는 close에서 판정한다
    child.stdin.on("error", () => {});
    child.on("error", (e: NodeJS.ErrnoException) => {
      reject(e.code === "ENOENT" ? new ExtractionFailedError("claude CLI를 찾지 못했습니다(설치·PATH 확인)") : e);
    });
    child.on("close", () => {
      clearTimeout(timer);
      params.signal?.removeEventListener("abort", kill);
      if (params.signal?.aborted) return reject(params.signal.reason);
      if (timedOut) return reject(new ExtractionFailedError(`claude CLI가 ${CLI_TIMEOUT_MS / 1000}초 안에 응답하지 않았습니다`));
      try {
        resolve(parseCliOutput(stdout, params.schema, stderr, params.maxTurnsMessage));
      } catch (e) {
        reject(e);
      }
    });
    child.stdin.end(`${JSON.stringify({ type: "user", message: { role: "user", content: params.user } })}\n`);
  });
}
