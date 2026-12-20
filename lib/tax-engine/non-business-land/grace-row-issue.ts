/**
 * NBL2611-V8-VL02 — 유예기간 행(영 §168의14①·규칙 §83의5①) 검증 helper — ⑧·⑫ 공용.
 *
 * 사유별 필수 입력(`GRACE_REASON_SPECS.lengthKind`)과 날짜 역순·같은 날을 한 곳에서 판정한다. 비거나 역순이면
 * `resolveGraceIntervals`가 그 행을 빈 배열·0일 구간으로 만들어 **조용히 가산이 사라진다**. 기존 ⑧ 문구는 그대로 유지한다.
 *
 * 집행기준 104의3-168의14-3·-15 — 엔진이 가산하지 않는 행(취득 전부터 제한 · 착공 전 양도)도 여기서 막는다.
 * 막지 않으면 사용자는 입력한 유예기간이 왜 반영되지 않았는지 알 수 없다. 날짜 맥락(`ctx`)이 없으면 이 두 검사는 건너뛴다.
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import { GRACE_REASON_SPECS, constructionStartsAfterTransfer, inheritedRestrictionIssue, startsBeforeAcquisition } from "./grace-reason-period";
import { periodRowIssue, periodRowIssueMessage } from "./period-row-issue";

export interface GraceRowLike {
  reasonCode: string;
  anchorDate?: string;
  endDate?: string;
  secondaryDate?: string;
}

export interface GraceRowContext {
  /** 소유기간 기산일(엔진 `acquisitionDate`와 같은 값 — 이월과세는 증여자 취득일) */
  acquisitionDate?: string;
  transferDate?: string;
  /** 상속인이 상속받은 토지(수유자 제외) — 영 ①3호 안내를 덧붙이고, ①3호 행을 검사한다. 없으면(⑫) ①3호 검사를 건너뛴다. */
  inherited?: boolean;
  /** 피상속인 취득일 — `inherited`일 때 ①3호 개시일과 비교한다 */
  decedentAcquisitionDate?: string;
}

/** 결함 칸(`nblGracePeriods.{i}.{part}`의 part)과 문구(라벨 접두 제외). 이상 없거나 알 수 없는 사유면 null. */
export function graceRowIssue(
  g: GraceRowLike,
  index: number,
  ctx: GraceRowContext = {},
): { part: "anchorDate" | "endDate" | "secondaryDate"; message: string } | null {
  const spec = GRACE_REASON_SPECS[g.reasonCode as keyof typeof GRACE_REASON_SPECS];
  if (!spec) return null;
  if (spec.lengthKind === "compound_5") {
    if (!g.secondaryDate) return { part: "secondaryDate", message: "건설 착공(5호) 유예기간 — 착공일을 입력하세요." };
    const start = toOptionalDate(g.secondaryDate);
    const transfer = toOptionalDate(ctx.transferDate);
    if (start && transfer && constructionStartsAfterTransfer(start, transfer))
      return {
        part: "secondaryDate",
        message: `건설 착공(5호) 유예기간 — 착공일(${g.secondaryDate})이 양도일(${ctx.transferDate})보다 늦습니다. 착공하기 전에 양도한 토지는 5호에 해당하지 않습니다(집행기준 104의3-168의14-15). 이 유예기간 행을 삭제하세요.`,
      };
    // 건설진행 종료일은 선택이지만 입력했다면 착공일보다 뒤여야 한다
    if (g.endDate) {
      const kind = periodRowIssue(g.secondaryDate, g.endDate, { inclusiveEnd: true });
      if (kind === "reversed" || kind === "invalid")
        return { part: "endDate", message: periodRowIssueMessage(`${spec.label} 유예기간(착공일~건설진행 종료일)`, index, kind, g.secondaryDate, g.endDate) };
    }
    return null;
  }
  if (spec.lengthKind === "fixed_from_anchor") {
    if (!spec.anchorFromAcquisition && !g.anchorDate) return { part: "anchorDate", message: `${spec.label} 유예기간 — 기산일을 입력하세요.` };
    return null;
  }
  // event_window · anchor_to_input_end
  if (!g.anchorDate) return { part: "anchorDate", message: `${spec.label} 유예기간 — 개시일을 입력하세요.` };
  if (!g.endDate) return { part: "endDate", message: `${spec.label} 유예기간 — 종료일을 입력하세요.` };
  const kind = periodRowIssue(g.anchorDate, g.endDate, { inclusiveEnd: true });
  if (kind) return { part: "endDate", message: periodRowIssueMessage(`${spec.label} 유예기간`, index, kind, g.anchorDate, g.endDate) };
  const anchor = toOptionalDate(g.anchorDate);
  if (anchor && ctx.inherited !== undefined) {
    const decedent = ctx.inherited ? toOptionalDate(ctx.decedentAcquisitionDate) : undefined;
    // 상속인데 피상속인 취득일이 비었으면 그 칸 검증이 먼저 막는다 — 여기서 「상속 아님」으로 오인하지 않는다
    const issue = ctx.inherited && !decedent ? null : inheritedRestrictionIssue(spec.code, anchor, decedent);
    if (issue === "not_inherited")
      return {
        part: "anchorDate",
        message: `${spec.label} 유예기간 — 이 사유(영 §168의14①3호)는 상속인이 상속받은 토지에만 적용됩니다. 토지를 취득한 뒤에 제한됐다면 「법령상 사용 금지·제한 (영 §168의14①1호)」 또는 「문화·자연유산 보호구역 (영 §168의14①2호)」을 선택하세요.`,
      };
    if (issue === "before_decedent_acquisition")
      return {
        part: "anchorDate",
        message: `${spec.label} 유예기간 — 개시일(${g.anchorDate})이 피상속인 취득일(${ctx.decedentAcquisitionDate})보다 빠릅니다. 상속받은 토지는 피상속인이 취득한 뒤에 생긴 제한만 인정되고, 피상속인 취득 전부터 제한된 토지는 해당하지 않습니다(집행기준 104의3-168의14-1·-3). 취득 뒤에 제한 기간이 연장됐다면 연장된 기간의 개시일을 입력하세요(집행기준 104의3-168의14-4).`,
      };
  }
  const acquisition = toOptionalDate(ctx.acquisitionDate);
  if (anchor && acquisition && startsBeforeAcquisition(spec.code, anchor, acquisition)) {
    const inheritedHint =
      ctx.inherited && (spec.code === "use_prohibited" || spec.code === "protected_zone")
        ? " 상속받은 토지로서 피상속인이 취득한 뒤 제한됐다면 「사용제한 토지의 상속 (영 §168의14①3호)」을 선택하세요."
        : "";
    return {
      part: "anchorDate",
      message: `${spec.label} 유예기간 — 개시일(${g.anchorDate})이 토지 취득일(${ctx.acquisitionDate})보다 빠릅니다. 이 사유는 토지를 취득한 뒤에 생긴 제한만 인정되고, 취득 전부터 제한된 토지는 해당하지 않습니다(집행기준 104의3-168의14-3). 취득 뒤에 제한 기간이 연장됐다면 연장된 기간의 개시일을 입력하세요(집행기준 104의3-168의14-4).${inheritedHint}`,
    };
  }
  return null;
}
