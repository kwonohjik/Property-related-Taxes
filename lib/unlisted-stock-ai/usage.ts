/** 호출별 사용량 합산 — 단가는 1주택 `estimateUsageCostUsd`(호출 1회) 재사용 */
import type { AiUsage } from "@/lib/one-house-ai/model";
import { estimateUsageCostUsd } from "@/lib/one-house-ai/usage-cost";
import type { UnlistedAiUsage } from "./route-contract";

export function sumUsage(calls: readonly { model: string; usage: AiUsage }[], subscription = false): UnlistedAiUsage {
  const total: UnlistedAiUsage = { calls: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, costUsd: 0, costPartial: false };
  if (subscription) total.subscription = true;
  for (const c of calls) {
    total.calls++;
    total.input += c.usage.input;
    total.cacheRead += c.usage.cacheRead;
    total.cacheWrite += c.usage.cacheWrite;
    total.output += c.usage.output;
    const cost = estimateUsageCostUsd(c.model, c.usage);
    if (cost === null) total.costPartial = true;
    else total.costUsd += cost;
  }
  return total;
}
