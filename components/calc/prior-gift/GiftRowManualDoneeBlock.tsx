"use client";

/**
 * GiftRowManualDoneeBlock — 상속세 사전증여 수증자 미선택 행(수동 경로) 입력 묶음 (GiftRowEditor에서 분리)
 *
 * 계산 순서 = 표시 순서: 수증자 이름(같은 수증자 묶음 키) → 상속인에게 증여(§13 기간) → 수증인과의 관계(§53 호).
 * 수증자 이름은 수동 행끼리 같은 사람을 가려 §53·§53의2 한도를 통산하는 데만 쓴다(`priorGiftDoneeKey` — 사용자 결정 2026-12-16).
 * 수동 행이 2개 이상이면 필수(⑧·⑫·단계 오류 — prior-gift-manual-row-rule.ts). 카드와 같은 이름이면 자동으로 고르지 않고 —
 * 세대생략 할증 대상 수유자 카드와 같은 이름(§27 분자는 카드로 고른 증여만 모은다, 사용자 결정 2026-12-16 D2)이거나 「상속인에게 증여」를
 * 끈 채 어느 카드와 같은 이름이면(사용자 결정 2026-12-17) ⑧·⑫·단계 오류가 막는다(`manualNameCardBlock`).
 * 「상속인에게 증여」를 켜면 받은 상속인을 알 수 없어 상속인별 배부를 낼 수 없다 — 그 자리에서 rose 안내를 띄우고 ⑧·⑫·단계 오류가 막는다
 * (사용자 결정 2026-12-17, `isManualHeirWithoutDonee` — 상속개시일을 넘겨 합산 기간 밖 행은 ⑧과 같이 안내하지 않는다).
 * 상속을 포기한 배우자·자녀·직계존속·형제자매는 1단계 카드의 「상속포기」를 켜고 수증자로 고른다. 손자녀·4촌·대습상속인은 그 칸이 없어
 * 카드를 남긴 채 배분만 옮긴다(`renounce-without-toggle-guide`) — 토글을 끄면 합산 기간이 5년으로 줄어 세액이 틀리므로 끄라고 하지 않는다.
 * 핸들러는 자동 기납부 재계산(computeTaxPatch) 때문에 GiftRowEditor에 남기고 prop으로 받는다.
 */
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DONOR_RELATION_LABELS } from "@/components/calc/prior-gift/meta";
import { DONOR_RELATION_LIST } from "@/components/calc/prior-gift/meta";
import { manualDoneeNameRequired } from "@/lib/calc/prior-gift-manual-row-rule";
import { manualNameCardBlock } from "@/lib/calc/prior-gift-manual-row-rule";
import { isManualHeirWithoutDonee } from "@/lib/calc/prior-gift-manual-row-rule";
import { normalizeManualDoneeName } from "@/lib/tax-engine/inheritance-prior-gift-donee-key";
import { priorGiftDoneeKey } from "@/lib/tax-engine/inheritance-prior-gift-donee-key";
import { RENOUNCE_WITHOUT_TOGGLE_HOWTO } from "@/lib/calc/renounce-without-toggle-guide";
import { RENOUNCE_WHOLE_RANK_UNSUPPORTED } from "@/lib/calc/renounce-without-toggle-guide";
import type { DonorRelation, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

interface Props {
  gift: PriorGift;
  index: number;
  /** 사전증여 목록 전체(이 행은 아직 store 반영 전일 수 있다 — 호출처가 바꿔 끼운 목록) */
  list: readonly PriorGift[];
  heirs: readonly Heir[];
  /** 상속개시일 — 「상속인에게 증여」 켠 행의 합산 기간 판정(⑧·⑫와 같은 술어) */
  deathDate?: string;
  onNameChange: (name: string | undefined) => void;
  onIsHeirChange: (isHeir: boolean) => void;
  onRelationChange: (rel: DonorRelation | undefined) => void;
}

export function GiftRowManualDoneeBlock({ gift, index, list, heirs, deathDate, onNameChange, onIsHeirChange, onRelationChange }: Props) {
  const required = manualDoneeNameRequired(list);
  const key = priorGiftDoneeKey(gift);
  const sameName = key ? list.filter((g) => priorGiftDoneeKey(g) === key).length : 0;
  const normalized = normalizeManualDoneeName(gift.manualDoneeName);
  // 같은 이름 카드 중 세대생략 수유자 카드를 먼저 — 계산 차단 여부는 ⑧·⑫와 같은 술어(`manualNameCardBlock`)
  const sameNameCards = normalized ? heirs.filter((h) => normalizeManualDoneeName(h.name) === normalized) : [];
  const heirMatch = sameNameCards.find((h) => h.isGenerationSkipBeneficiary) ?? sameNameCards[0];
  const cardBlock = manualNameCardBlock(gift, heirs);
  const heirWithoutDonee = isManualHeirWithoutDonee(gift, deathDate);

  return (
    <>
      {/* 조특법 특례 행은 이름으로 묶지 않는다(§30의5·§30의6 — priorGiftDoneeKey 범위 밖) */}
      {!gift.specialTreatmentType && (
      <div className="space-y-1">
        <label htmlFor={`gift-manual-donee-name-${index}`} className="block text-xs font-medium text-gray-600 dark:text-gray-400">
          수증자 이름{required ? " *" : " (선택)"}
        </label>
        <input
          id={`gift-manual-donee-name-${index}`}
          data-testid="gift-manual-donee-name-input"
          type="text"
          value={gift.manualDoneeName ?? ""}
          onChange={(e) => onNameChange(e.target.value || undefined)}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <p className="text-caption text-muted-foreground">
          수증자를 고르지 않은 행끼리 같은 사람인지 가리는 데 씁니다 — 같은 사람이 받은 회차는 같은 이름으로 적으면 증여재산공제(§53) 한도를
          합쳐 계산합니다. 동명이인은 구별되게 적으세요. 수증자를 고르지 않은 행이 2개 이상이면 꼭 적어야 합니다.
        </p>
        {key && (
          <p data-testid="gift-manual-donee-name-count" className="text-caption text-violet-700 dark:text-violet-300">
            {sameName >= 2
              ? `같은 이름 행 ${sameName}건 — 증여재산공제 한도를 함께 계산합니다.`
              : "같은 이름 행이 없습니다 — 다른 사람으로 계산합니다."}
          </p>
        )}
        {heirMatch && (
          <div data-testid="gift-manual-donee-name-heir-match">
            <ToneCard tone="amber">
              {cardBlock?.kind === "gen_skip" ? (
                <p className="text-xs">
                  세대생략 할증 대상 수유자 카드에 같은 이름({heirMatch.name})이 있습니다 — 같은 사람이면 위 「수증자」에서 그 카드를
                  고르세요. 고르지 않으면 이 증여가 세대생략 할증(§27) 계산에서 빠지므로, 이름을 바꾸거나 카드를 고르기 전에는 계산할 수
                  없습니다.
                </p>
              ) : cardBlock?.kind === "excluded" ? (
                <p className="text-xs">
                  상속인·수유자 목록에 같은 이름({heirMatch.name})이 있습니다 — 같은 사람이면 위 「수증자」에서 고르세요. 고르지 않고
                  「상속인에게 증여」를 끄면 상속인·수유자가 아닌 사람의 증여로 보아 합산 기간(§13)·상속인별 세액 배부·세대생략 할증(§27)
                  분모를 계산하고 그 카드로 고른 회차와 공제 한도도 합쳐지지 않으므로, 이름을 바꾸거나 카드를 고르기 전에는 계산할 수 없습니다.
                </p>
              ) : (
                <p className="text-xs">
                  상속인·수유자 목록에 같은 이름({heirMatch.name})이 있습니다 — 같은 사람이면 위 「수증자」에서 고르세요. 고르지 않으면 그
                  사람을 수증자로 고른 회차와 공제 한도가 합쳐지지 않고, 「상속인에게 증여」를 끈 채면 상속인·수유자가 아닌 사람의 증여로 보아
                  상속인별 세액 배부에서 뺍니다.
                </p>
              )}
            </ToneCard>
          </div>
        )}
      </div>
      )}
      <ToggleCard
        tone="violet"
        title="상속인에게 증여"
        description="상속인: 10년 이내 합산 (§13①1호) / 비상속인: 5년 이내 합산 (§13①2호)"
        checked={gift.isHeir}
        onCheckedChange={onIsHeirChange}
      />
      {heirWithoutDonee && (
        <div data-testid="gift-manual-heir-without-donee-block">
          <ToneCard tone="rose">
            <p className="text-xs">
              상속인이 받은 증여는 위 「수증자」에서 그 상속인 카드를 고르세요 — 고르지 않으면 받은 상속인을 알 수 없어 상속인별 세액
              배부와 증여세액공제 상속인별 한도(§28② 후단)를 계산할 수 없으므로 계산을 막습니다. 상속인·수유자가 아닌 사람이 받았으면
              「상속인에게 증여」를 끄세요. 상속을 포기한 배우자·자녀·직계존속·형제자매는 1단계 카드에서 「상속포기」를 켜고 위 「수증자」에서
              고르세요. 상속을 포기한 손자녀·4촌·대습상속인은 「상속포기」 칸이 없습니다 — 위 「수증자」에서 그 카드를 고르고, 1단계{" "}
              {RENOUNCE_WITHOUT_TOGGLE_HOWTO} {RENOUNCE_WHOLE_RANK_UNSUPPORTED} 토글을 끄면 합산 기간이 10년에서 5년으로 줄어 세액이 틀리므로
              끄지 마세요.
            </p>
          </ToneCard>
        </div>
      )}
      <div className="space-y-1">
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">수증인과의 관계</label>
        <select
          value={gift.doneeRelation ?? ""}
          onChange={(e) => onRelationChange((e.target.value || undefined) as DonorRelation | undefined)}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">선택</option>
          {/* 「직계존속 (미성년자 기준)」은 상속세 관점(피상속인의 부모)에서 「직계존속 (성인)」과 같은 결과라 숨긴다 —
              수증자의 증여 당시 미성년 여부는 아래 「증여 당시 수증자 나이」에서 고른다. 옛 저장값이면 그대로 보인다. */}
          {DONOR_RELATION_LIST.filter((r) => r !== "lineal_ascendant_minor" || gift.doneeRelation === r).map((r) => (
            <option key={r} value={r}>
              {DONOR_RELATION_LABELS[r]}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
