"use client";

/**
 * 증여세 과세특례 연령 요건 입력 — 조특법 §30의5①(창업자금)·§30의6①(가업승계). GiftCreditChecklist 특례 라디오 바로 다음.
 *
 * 엔진 연령 게이트(gift-special-stream.ts)가 특례 판정 맨 앞이라 귀속·영위기간 입력보다 먼저 묻는다.
 * 3중 패턴(mirror-pattern) — 수증자 만 나이는 주민등록번호로 증여일 현재 나이를 알 수 있으면 그 값을 표시하고
 * (④ `buildSpecialTreatmentFacts`·⑧ `specialTreatmentAgeMissingMessage`가 같은 `resolveSpecialTreatmentDoneeAge`),
 * 알 수 없을 때만 숫자 칸을 낸다. 「혼인한 거주자」 토글은 증여일 시행본에 그 요건이 있고(2006.1.1.~2007.12.31. 창업자금)
 * 수증자가 30세 미만이거나 나이 미상일 때만(`specialTreatmentMarriedQuestionApplies` — ④가 그 밖의 값을 걷어낸다).
 * 동시증여 추가 건은 호출부가 첫 건 증여일을 넣은 form을 넘긴다.
 */

import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { residentAgeAt } from "@/lib/calc/gift-donee-minor";
import { resolveSpecialTreatmentDoneeAge } from "@/lib/calc/gift-special-treatment-facts";
import { specialTreatmentBeforeEnactment } from "@/lib/calc/special-treatment-era-rule";
import { specialTreatmentMarriedQuestionApplies } from "@/lib/tax-engine/special-treatment-eras";
import { specialTreatmentAgeRequirementText } from "@/lib/tax-engine/special-treatment-eras";
import { specialTreatmentAgeLaw } from "@/lib/tax-engine/gift-special-age-gate";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function GiftSpecialTreatmentAgeFields({
  form,
  set,
}: {
  form: FormState;
  set: (partial: Partial<FormState>) => void;
}) {
  const type = form.specialTreatment;
  // 증여일 공란·신설 전은 다른 안내·검사가 맡는다(연령 문턱을 고를 수 없다)
  if (type === "" || !ISO_DATE.test(form.giftDate) || specialTreatmentBeforeEnactment(type, form.giftDate)) return null;
  const law = specialTreatmentAgeLaw(type, form.giftDate);
  const autoDoneeAge = residentAgeAt(form.doneeResidentNumber, form.giftDate);
  const doneeAge = resolveSpecialTreatmentDoneeAge(form);

  return (
    <div className="space-y-2" data-testid="gift-special-age-fields">
      <p className="text-caption text-emerald-700 dark:text-emerald-300">
        연령 요건 ({law} — 증여일 시행본): {specialTreatmentAgeRequirementText(type, form.giftDate)}. 갖추지 못하면 특례
        없이 일반 증여세로 계산합니다.
      </p>
      {autoDoneeAge !== null ? (
        <p data-testid="gift-special-donee-age-auto" className="text-sm text-emerald-800 dark:text-emerald-200">
          수증자 만 나이: {autoDoneeAge}세 (수증자 주민등록번호와 증여일로 자동 계산)
        </p>
      ) : (
        <FieldCard
          label="수증자 만 나이 (증여일 현재)"
          hint="세 단위 정수로 입력합니다. 수증자 주민등록번호를 입력하면 자동으로 계산합니다."
          unit="세"
        >
          <DecimalInput
            value={form.specialTreatmentDoneeAge ?? ""}
            onChange={(v) => set({ specialTreatmentDoneeAge: v })}
            placeholder="만 나이 입력"
            data-testid="gift-special-donee-age"
          />
        </FieldCard>
      )}
      <FieldCard label="증여자(부모) 만 나이 (증여일 현재)" hint="세 단위 정수로 입력합니다." unit="세">
        <DecimalInput
          value={form.specialTreatmentDonorAge ?? ""}
          onChange={(v) => set({ specialTreatmentDonorAge: v })}
          placeholder="만 나이 입력"
          data-testid="gift-special-donor-age"
        />
      </FieldCard>
      {specialTreatmentMarriedQuestionApplies(type, form.giftDate, doneeAge) && (
        <ToggleCard
          tone="violet"
          title={`수증자가 혼인한 거주자 (${law})`}
          description="2008.1.1. 전 증여분 시행본은 「30세 이상이거나 혼인한 거주자」입니다 — 30세 미만이어도 혼인한 거주자면 수증자 연령 요건을 갖춥니다."
          checked={form.specialTreatmentDoneeMarried === true}
          onCheckedChange={(v) => set({ specialTreatmentDoneeMarried: v })}
          data-testid="gift-special-donee-married"
        />
      )}
    </div>
  );
}
