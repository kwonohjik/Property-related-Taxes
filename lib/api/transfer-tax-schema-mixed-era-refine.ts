/**
 * ⑫ 겸용주택 상속·증여 — 비교 구간 표시(`mixedUse.sec163_9Compare`)와 취득일·취득원인 대조 (소득세법 시행령 §163⑨ 단서).
 *
 * 화면(④)은 취득일에서 표시를 만들어 어긋나지 않는다. API로 직접 보낸 요청은 표시가 취득일과 달라도 그대로 계산되어 세액이 달라졌다
 * → 같은 함수(`mixedSec163_9EraOf`)로 구간을 다시 구해 다르면 400(사용자 결정 Q-4 a — 서버가 맞는 구간으로 바꿔 계산하지 않는다).
 * 표시가 **없는** 부담부증여는 통과시킨다 — 기준시가 평가·담보 승에서는 없는 것이 정상이고, 있어야 할 때 빠지면 엔진 MB-16·MB-18이 막는다.
 */
import { z } from "zod";
import { mixedSec163_9EraOf, type MixedSec163_9Compare } from "@/lib/calc/mixed-use-sec163-9";

export const MIXED_ERA_MISMATCH_MESSAGE =
  "겸용주택 상속·증여의 비교 구간 표시(sec163_9Compare)가 취득일·취득원인과 맞지 않습니다 (소득세법 시행령 §163⑨ 단서)";

type Source = { transferType?: string; acquisitionCause?: string; mixedUse?: unknown };

const keyOf = (c: MixedSec163_9Compare | undefined) => (c ? `${c.era}/${c.cause}/${c.commercialOutsideClause === true}` : "");

function mismatched({ transferType, acquisitionCause, mixedUse }: Source): boolean {
  if (!mixedUse) return false;
  const m = mixedUse as { buildingAcquisitionDate?: string; sec163_9Compare?: MixedSec163_9Compare };
  if (!m.sec163_9Compare && transferType === "burdened_gift") return false;
  return keyOf(m.sec163_9Compare) !== keyOf(mixedSec163_9EraOf(m.buildingAcquisitionDate, acquisitionCause));
}

export function refineMixedSec163_9Era(
  data: Source & { propertyType?: string; companionAssets?: ReadonlyArray<unknown> },
  ctx: z.RefinementCtx,
): void {
  if (data.propertyType === "mixed-use-house" && mismatched(data)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["mixedUse", "sec163_9Compare"], message: MIXED_ERA_MISMATCH_MESSAGE });
  }
  // 함께 양도하는 겸용·지분 분할 취득의 두 번째 지분(컴패니언)도 같다
  (data.companionAssets ?? []).forEach((raw, i) => {
    const c = raw as Source & { assetKind?: string };
    if (c.assetKind === "mixed_use_house" && mismatched(c)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["companionAssets", i, "mixedUse", "sec163_9Compare"], message: MIXED_ERA_MISMATCH_MESSAGE });
    }
  });
}
