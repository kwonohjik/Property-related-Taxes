/**
 * 판정 메뉴 결과의 「계산기로 넘기기」 공용 안내 두 문단(MHS2612-MS-49) — 남은 입력과 공동명의 지분.
 * 1주택 결과뷰와 다주택 중과 결과뷰가 같은 문장을 쓴다(정본: `lib/calc/judgment-handoff-remaining.ts`).
 */
import { HANDOFF_OWNERSHIP_SHARE_NOTE } from "@/lib/calc/judgment-handoff-remaining";
import { HANDOFF_REMAINING_INPUTS_SUMMARY } from "@/lib/calc/judgment-handoff-remaining";
import { HANDOFF_ADDRESS_REJUDGE_NOTE } from "@/lib/calc/judgment-handoff-remaining";
import { handoffNeedsAddressNote } from "@/lib/calc/judgment-handoff-remaining";

type Props = {
  /** 오케스트레이터가 폼에서 파생해 넘긴 목록 — 없으면 두 갈래 요약 문장 */
  remainingInputs?: readonly string[];
  testIdPrefix: "one-house-to-calculator" | "surcharge-to-calculator";
};

export function JudgmentHandoffNotes({ remainingInputs, testIdPrefix }: Props) {
  return (
    <>
      {/* 2026-11 리뷰 I-15 — 계산기 ⑧이 실제로 막는 값(실측). 필요경비·청산금은 ⑧ 필수가 아니다. */}
      <p className="text-sm text-muted-foreground" data-testid={`${testIdPrefix}-remaining`}>
        세액을 내려면 계산기에서 다음 값을 더 입력해야 합니다(이 화면은 묻지 않습니다):{" "}
        <b>{remainingInputs ? remainingInputs.join(" · ") : HANDOFF_REMAINING_INPUTS_SUMMARY}</b>. 필요경비는 있으면 입력하세요.
        {handoffNeedsAddressNote(remainingInputs) && ` ${HANDOFF_ADDRESS_REJUDGE_NOTE}`}
      </p>
      {/* D-49 — 넘기면 지분율이 100%가 된다(⑧이 막지 않는 값이라 따로 확인 안내). */}
      <p className="text-sm text-muted-foreground" data-testid={`${testIdPrefix}-share-note`}>
        {HANDOFF_OWNERSHIP_SHARE_NOTE}
      </p>
    </>
  );
}
