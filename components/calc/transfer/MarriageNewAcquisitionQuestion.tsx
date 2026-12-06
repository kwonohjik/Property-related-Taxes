"use client";

/**
 * 「혼인한 날부터 양도일까지 새로 취득한 주택·분양권·입주권이 있나요」 — 혼인 배우자 차감 창의 단서 질문 (MHS2612-MS-15)
 *
 * 「소득세법 시행령」 §167의3⑨ · §167의4⑤의 단서는 혼인한 날부터 양도일까지 새로운 주택(⑤는 조합원입주권·분양권 포함)을 **취득한 경우**
 * 배우자 보유분 차감을 적용하지 않는다. 이미 처분한 것은 명부에 없어 목록으로 알 수 없으므로 사실 질문으로 묻는다.
 * 목록에 적은 것(같은 날 먼저 양도하는 주택 포함)은 ④가 취득일로 따로 판단하니 빼고 답한다.
 *
 * 노출은 `marriageWindowQuestionApplies`(엔진과 같은 게이트 leaf) — 「예」를 골라도 남는다(`spouseHoldingQuestionApplies`와 술어를 나눈 이유).
 * 미선택은 계산기 ⑧이 막고(판정 메뉴는 막지 않음), 엔진은 미응답·모름을 차감 없음 + 결론을 가를 때 확인 필요로 읽는다.
 */
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { marriageWindowQuestionApplies } from "@/lib/calc/spouse-holding-scope";
import { readMarriageNewAcquisition } from "@/lib/calc/spouse-holding-scope";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

type Form = Parameters<typeof marriageWindowQuestionApplies>[0];

type Props = {
  /** 세대 기준 폼 뷰(`householdFactsFormView`) — ⑤·⑧이 같은 뷰로 판정한다(0-15) */
  form: Form;
  onChange: (v: TransferFormData["marriageNewAcquisition"]) => void;
  /** 1주택 판정 메뉴 — 중과 축 전용 질문이라 숨긴다 */
  hidden?: boolean;
};

export function MarriageNewAcquisitionQuestion({ form, onChange, hidden = false }: Props) {
  if (hidden || !marriageWindowQuestionApplies(form)) return null;
  return (
    <div data-testid="marriage-new-acq" data-field="marriageNewAcquisition">
      <ToneCard
        tone="violet"
        bodyClassName="space-y-2"
        title="혼인한 날부터 양도일까지 새로 취득한 주택·분양권·입주권이 있나요(처분한 것 포함)"
      >
        <p className="text-caption text-muted-foreground">
          이미 처분한 것도 「예」입니다. 목록에 적은 주택·분양권·입주권(같은 날 먼저 양도하는 주택 포함)은 취득일로 따로 판단하니 빼고 답하세요.
        </p>
        <RadioCardGroup
          name="marriage-new-acquisition"
          tone="violet"
          layout="inline"
          value={readMarriageNewAcquisition(form.marriageNewAcquisition) ?? ""}
          onChange={onChange}
          options={[
            { value: "yes", label: "예", description: "새로 취득한 것이 있음", testId: "marriage-new-acq-yes" },
            { value: "no", label: "아니오", description: "새로 취득한 것이 없음", testId: "marriage-new-acq-no" },
            {
              value: "unknown",
              label: "모름",
              description: "차감하지 않고 계산하며, 결과를 가를 때 확인 필요로 알립니다",
              testId: "marriage-new-acq-unknown",
            },
          ]}
        />
      </ToneCard>
    </div>
  );
}
