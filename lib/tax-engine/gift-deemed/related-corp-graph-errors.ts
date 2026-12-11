/**
 * 소유 그래프 오류(`RcGraphError`) → 사용자 문구 — ⑧(클라이언트 validate)·⑫(서버 Zod refine) **공용 포맷터**.
 * 같은 오류가 두 층에서 다른 말로 나가지 않도록 문구 조립은 여기 한 곳이다(`labelOf`만 층마다 다르다:
 * ⑧은 「N번째 간접출자법인 「이름」」, ⑫는 `intermediaryCorps[N]`).
 */
import { RC_GRAPH_MAX_NODES } from "./related-corp-ownership-graph";
import type { RcGraphError } from "./related-corp-sec14-types";

const pct = (n: number | undefined): string => (n ?? 0).toFixed(2);

export function formatGraphError(err: RcGraphError, labelOf: (nodeIndex: number) => string): string {
  const first = err.nodeIndexes.length > 0 ? labelOf(err.nodeIndexes[0]) : "";
  const all = err.nodeIndexes.map(labelOf).join(", ");
  const d = err.detail;
  switch (err.code) {
    case "G-1":
      return (
        `${all}이(가) 서로를 보유하는 순환 구조입니다 — 상증령 §34의3②의 간접출자관계는 「개인과 해당 법인 사이에」 ` +
        "법인이 개재되는 한 방향 구조여야 합니다. 「상위 법인 보유자」에서 순환이 되는 법인을 지우거나 지분율을 확인하세요"
      );
    case "G-2":
      return `${first}의 ${(d?.ownerIndex ?? 0) + 1}번째 상위 법인 보유자가 가리키는 법인이 간접출자법인 목록에 없습니다 — 다시 선택하거나 그 행을 삭제하세요`;
    case "G-3":
      return (
        `${first}의 보유자 합계가 100%를 넘습니다 (현재 ${pct(d?.sumPct)}% = 개인 ${pct(d?.individualPct)}% + 상위 법인 ${pct(d?.corpPct)}%) — ` +
        "개인 보유자·상위 법인 보유자의 지분율을 확인하세요"
      );
    case "G-4":
      return (
        `${first}은(는) 수혜법인으로 이어지지 않습니다 — 수혜법인 직접지분이 없고 이 법인이 보유한 법인도 없습니다. ` +
        "상증령 §34의3⑱3호는 「제1호 및 제2호의 법인과 수혜법인 사이에 주식등의 보유를 통하여」 이어지는 법인만 대상입니다 — " +
        "이 법인이 보유하는 법인의 「상위 법인 보유자」에 이 법인을 추가하거나 행을 삭제하세요"
      );
    case "G-5":
      return `${first}의 보유자(개인 또는 상위 법인)를 추가하세요`;
    case "G-6":
      return `${first}은(는) 수혜법인의 직접 주주가 아닌 상위 전용 법인입니다 — 법인 이름을 입력하세요 (수혜법인 직접지분은 입력하지 않습니다)`;
    case "G-7":
      return d?.limit === RC_GRAPH_MAX_NODES
        ? `간접출자법인이 ${d.limit}개를 넘습니다 (현재 ${d.count}개) — 구조를 줄여 입력하세요`
        : `간접출자관계 경로가 ${d?.limit}개를 넘습니다 (현재 ${d?.count}개) — 같은 보유자를 한 행으로 합치거나 구조를 줄여 입력하세요`;
  }
}
