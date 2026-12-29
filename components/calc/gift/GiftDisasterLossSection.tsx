"use client";

/**
 * GiftDisasterLossSection — 증여세 §54 재해손실공제 입력 (재산 1건의 편집 모달 안, 증여 모드 전용)
 *
 * 입력은 재산별(`EstateItem.giftDisasterLoss`) — 합산배제증여재산·이관 법정산식 자산은 §54 대상이 아니라
 * 칸을 숨긴다(엔진·④·⑧·⑫와 같은 술어 `giftDisasterLossApplicable`). 이미 입력이 남은 뒤 대상에서 빠진 재산은
 * 화면에서 지울 수 있게 읽기 전용 안내 + 삭제 버튼만 둔다(C1 — 안 보이는 입력으로 차단·침묵 반영 금지).
 *
 * 필드 순서 = 엔진 계산 순서(공제액 = 손실가액 − 보전 가능액, 기한 판정은 재난 발생일):
 *   ① 재난 종류·재난 발생일(신고기한 판정) → ② 손실가액·보전 가능액 → 공제액 미리보기.
 *
 * 정책: useEffect → store 미러링 없음 — 모든 값은 onUpdate(onChange)에서만 쓴다.
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { GIFT_DISASTER_TYPE_LABELS } from "@/lib/calc/gift-disaster-loss-form";
import { giftDisasterLossPreview } from "@/lib/calc/gift-disaster-loss-form";
import { withGiftDisasterLossPatch } from "@/lib/calc/gift-disaster-loss-form";
import { withoutGiftDisasterLoss } from "@/lib/calc/gift-disaster-loss-form";
import { giftDisasterLossApplicable } from "@/lib/tax-engine/deductions/gift-disaster-loss-deduction";
import { giftDisasterLossDeadlineIso } from "@/lib/tax-engine/deductions/gift-disaster-loss-deduction";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import type { EstateItem, GiftDisasterLossInput } from "@/lib/tax-engine/types/inheritance-gift.types";

type DisasterTypeValue = NonNullable<GiftDisasterLossInput["disasterType"]> | "";

const DISASTER_TYPE_OPTIONS: Array<{ value: DisasterTypeValue; label: string }> = [
  { value: "", label: "선택 안 함" },
  ...(Object.keys(GIFT_DISASTER_TYPE_LABELS) as Array<keyof typeof GIFT_DISASTER_TYPE_LABELS>).map((v) => ({
    value: v,
    label: GIFT_DISASTER_TYPE_LABELS[v],
  })),
];

export interface GiftDisasterLossSectionProps {
  item: EstateItem;
  onUpdate: (updated: EstateItem) => void;
  /** 증여 모드에서만 그린다 — 상속 모드는 아무것도 렌더하지 않는다 */
  mode: "inheritance" | "gift";
  /** 증여일(YYYY-MM-DD) — 신고기한 안내에 쓴다. 미입력이면 입력 요청 문구 */
  giftDate?: string;
}

export function GiftDisasterLossSection({ item, onUpdate, mode, giftDate }: GiftDisasterLossSectionProps) {
  if (mode !== "gift") return null;
  const loss = item.giftDisasterLoss;

  // 대상 밖 재산 — 입력 칸은 숨기고, 남아 있는 입력만 지울 수 있게 한다(④가 보내지 않고 ⑧이 검사하지 않는 값)
  if (!giftDisasterLossApplicable(item)) {
    if (!loss) return null;
    return (
      <div data-testid={`gift-disaster-loss-stale-${item.id}`}>
      <ToneCard tone="amber" bodyClassName="space-y-2">
        <p className="text-xs text-amber-700 dark:text-amber-300">
          이 재산은 {GIFT.DISASTER_DEDUCTION} 재해손실공제 대상이 아니라(합산배제증여재산·이관한 증여의제이익 자산 —{" "}
          {GIFT.TAX_BASE}①1~3호는 {GIFT.DISASTER_DEDUCTION}를 빼지 않음) 남아 있는 입력은 계산에 반영되지 않습니다.
        </p>
        <Button
          type="button"
          variant="outline"
          size="xs"
          data-testid={`gift-disaster-loss-stale-remove-${item.id}`}
          onClick={() => onUpdate(withoutGiftDisasterLoss(item))}
        >
          재해손실공제 입력 삭제
        </Button>
      </ToneCard>
      </div>
    );
  }

  const deadline = giftDate ? giftDisasterLossDeadlineIso(giftDate) : "";
  const dateHint = deadline
    ? `증여일(${giftDate}) 이후, 신고기한(${deadline}) 이내에 발생한 재난이어야 합니다 (${GIFT.DISASTER_DEDUCTION}가 준용하는 상증법 §23①, 신고기한은 §68①). 말일이 토요일·일요일·공휴일·근로자의 날이면 그 다음날까지입니다(국세기본법 §5①).`
    : "증여일을 먼저 입력하세요. 증여일 이후 신고기한(증여받은 날이 속하는 달의 말일부터 3개월) 이내에 발생한 재난이어야 합니다.";
  const preview = giftDisasterLossPreview(loss);
  const patch = (p: Partial<GiftDisasterLossInput>) => onUpdate(withGiftDisasterLossPatch(item, p));

  return (
    <ToggleCard
      tone="rose"
      title={`재해손실공제 (${GIFT.DISASTER_DEDUCTION})`}
      description="증여받은 재산이 신고기한 이내에 화재·붕괴·폭발·자연재해 등으로 멸실·훼손된 경우 증여세 과세표준에서 공제합니다. 증여세 과세가액·증여재산공제 한도는 바뀌지 않습니다."
      lawLinks="상증법"
      checked={loss !== undefined}
      onCheckedChange={(on) => onUpdate(on ? withGiftDisasterLossPatch(item, {}) : withoutGiftDisasterLoss(item))}
      data-testid={`gift-disaster-loss-toggle-${item.id}`}
    >
      {/* ① 재난 정보 — 기한 판정에 쓰는 재난 발생일 */}
      <ToneCard tone="sky" sectionNum={1} title="재난 정보" bodyClassName="space-y-3">
        <div className="space-y-1">
          <p className="text-xs font-medium text-gray-700 dark:text-gray-300">재난 종류</p>
          <RadioCardGroup<DisasterTypeValue>
            lawLinks="상증법"
            name={`gift-disaster-type-${item.id}`}
            tone="sky"
            layout="inline"
            value={loss?.disasterType ?? ""}
            onChange={(v) => patch({ disasterType: v === "" ? undefined : v })}
            options={DISASTER_TYPE_OPTIONS}
          />
        </div>
        <FieldCard label="재난 발생일" hint={dateHint}>
          <DateInput
            value={loss?.disasterDate ?? ""}
            onChange={(v) => patch({ disasterDate: v || undefined })}
            data-testid={`gift-disaster-loss-date-${item.id}`}
          />
        </FieldCard>
      </ToneCard>

      {/* ② 손실 산정 — 공제액 = 손실가액 − 보전 가능액 */}
      <ToneCard tone="rose" sectionNum={2} title="손실 산정" bodyClassName="space-y-3">
        <CurrencyInput
          label="재해손실재산가액"
          value={loss && loss.lossValue > 0 ? String(loss.lossValue) : ""}
          onChange={(v) => patch({ lossValue: parseAmount(v) })}
          hint={`재난으로 멸실·훼손된 이 재산의 가액 (${GIFT.DISASTER_DEDUCTION_ENF} → 시행령 §20②, 증여일 평가 기준). 이 재산의 평가액에서 인수 채무를 뺀 금액을 넘을 수 없습니다.`}
          data-testid={`gift-disaster-loss-value-${item.id}`}
        />
        <CurrencyInput
          label="보전 가능 금액"
          value={loss?.compensatedValue ? String(loss.compensatedValue) : ""}
          onChange={(v) => patch({ compensatedValue: parseAmount(v) || undefined })}
          hint="보험금 수령액·구상권 행사로 보전받을 수 있는 금액. 없으면 비워 두세요. 입력하면 손실가액에서 뺀 금액만 공제하며, 법 §23① 단서(보전받을 수 있으면 공제하지 않음)의 해석은 확인 필요합니다."
          data-testid={`gift-disaster-loss-compensated-${item.id}`}
        />
        <div className="rounded-md border border-rose-200 bg-rose-100/60 px-3 py-2 text-xs space-y-1 dark:border-rose-800 dark:bg-rose-900/40">
          <p className="font-medium text-rose-700 dark:text-rose-300">공제액 = 재해손실재산가액 − 보전 가능 금액</p>
          <p
            data-testid={`gift-disaster-loss-preview-${item.id}`}
            className="text-right font-mono tabular-nums text-sm font-semibold text-rose-900 dark:text-rose-200"
          >
            {formatKRW(preview)}
          </p>
        </div>
        <p className="text-caption text-muted-foreground">
          재해손실 공제신고서(별지 제6호서식)와 재난 입증서류를 증여세 과세표준신고와 함께 제출해야 합니다 ({GIFT.DISASTER_DEDUCTION_ENF}이 준용하는 시행령 §20③).
        </p>
      </ToneCard>
    </ToggleCard>
  );
}
