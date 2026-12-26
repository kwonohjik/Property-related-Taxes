"use client";

/**
 * ⑤ 증여·상속으로 받은 **나중 부수토지의 동일세대 질문** — 분리취득 주택(토지 날짜 칸 뒤)과 부수토지 카드(취득 원인 블록 뒤) 공용.
 *
 * 노출은 ④·⑧과 같은 술어 `landHouseholdQuestion` 하나다. 첫 자산·지분 분할 여부·법정동코드는 폼 store에서 읽기만 한다(쓰지 않는다).
 */
import { useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup, type RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import { landHouseholdQuestion, type LandHouseholdQuestion } from "@/lib/calc/transfer-later-land-household";
import { giftHouseholdQuestionText } from "@/lib/calc/gift-household-payload";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

export function useLandHouseholdQuestion(asset: AssetForm): LandHouseholdQuestion | null {
  const assets = useCalcWizardStore((s) => s.formData.assets);
  const assetSplitMode = useCalcWizardStore((s) => s.formData.assetSplitMode);
  const regionCode = useCalcWizardStore((s) => s.formData.regionCode);
  const isOneHousehold = useCalcWizardStore((s) => s.formData.isOneHousehold);
  return useMemo(
    () => landHouseholdQuestion(asset, { assets, assetSplitMode, regionCode, isOneHousehold }),
    [asset, assets, assetSplitMode, regionCode, isOneHousehold],
  );
}

const GIFT_OPTIONS: RadioCardOption<"yes" | "no">[] = [
  { value: "yes", label: "예 — 계속 같은 세대" },
  { value: "no", label: "아니오 — 별도세대·세대 분리·이혼·증여자 사망" },
];
const INHERIT_OPTIONS: RadioCardOption<"yes" | "no">[] = [
  { value: "yes", label: "예 — 동일세대" },
  { value: "no", label: "아니오 — 별도세대" },
];

export function LandHouseholdField(props: { asset: AssetForm; onChange: (patch: Partial<AssetForm>) => void; host: "split" | "card" }) {
  const { asset, onChange } = props;
  const q = useLandHouseholdQuestion(asset);
  if (!q || q.host !== props.host) return null;
  const gift = q.cause === "gift";
  const question = !gift
    ? "토지를 상속받을 당시 피상속인과 동일세대였습니까?"
    : q.isCarryover
      ? giftHouseholdQuestionText(q.donorRelation)
      : "토지 증여자와 증여일부터 양도일까지 계속 같은 세대였습니까?";
  // 분리취득 단순 증여만 증여자 취득일 칸이 따로 없다 — 다른 경우는 취득 원인 칸이 이미 받는다.
  const needsDonorDate = q.host === "split" && gift && !q.isCarryover && q.answer === "yes";

  return (
    <div className="space-y-2" data-testid="land-household-field">
      <FieldCard
        label={gift ? "토지 증여자와의 세대 관계" : "토지 상속 당시 세대 관계"}
        field={q.answerField}
        required
        stacked
        hint={
          <>
            {gift ? null : <>상속개시 당시를 기준으로 합니다(소득세법 시행령 §154⑧3호의 문언). </>}
            배우자는 혼인이 유지됐으면 같은 세대입니다. 그 밖의 가족은 같은 주소에서 생계를 같이 해야 합니다({TRANSFER.ONE_HOUSEHOLD_STATUTE_88_6}).
            주택보다 나중에 조정대상지역에서 받은 토지의 거주요건 판정에 씁니다.
          </>
        }
      >
        <p className="mb-2 text-sm">{question}</p>
        <RadioCardGroup
          name={`${q.answerField}-${asset.assetId}`}
          tone="violet"
          layout="inline"
          options={gift ? GIFT_OPTIONS : INHERIT_OPTIONS}
          value={q.answer}
          onChange={(v) => onChange({ [q.answerField]: v })}
        />
        {q.answer === "" && (
          <p className="mt-2 text-caption text-muted-foreground" data-testid="land-household-unanswered">
            아직 선택하지 않았습니다. 이전에 저장한 입력에는 이 항목이 없어 새로 선택해야 합니다.
          </p>
        )}
      </FieldCard>
      {needsDonorDate && (
        <FieldCard
          label="토지 증여자 취득일"
          field="landDonorAcquisitionDate"
          required
          hint="거주요건을 이 날부터 판정합니다. 보유요건·장기보유특별공제·세율의 보유기간은 증여일부터입니다."
        >
          <DateInput
            value={asset.landDonorAcquisitionDate ?? ""}
            onChange={(v) => onChange({ landDonorAcquisitionDate: v })}
            data-testid="land-donor-acq-date"
          />
        </FieldCard>
      )}
    </div>
  );
}
