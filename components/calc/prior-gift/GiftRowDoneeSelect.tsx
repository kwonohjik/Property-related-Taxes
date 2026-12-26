"use client";

/**
 * GiftRowDoneeSelect — 사전증여 행 ③ 수증자 드롭다운 + ④ 요약 배지·orphan·미선택 안내 (800줄 정책 분리 · GiftRowEditor)
 *
 * 도메인: 증여인=피상속인(고정), 수증인=Step1 heirs 전체 중 선택(영리법인 포함 — donee-phase2).
 * 선택값 반영(doneeId·isHeir·beneficiaryType·doneeRelation + 자동계산 세액)은 GiftRowEditor `handleDoneeSelect`가 맡는다.
 * orphan(Step1 삭제) 가드: matchedHeir 없으면 amber 안내 + select value="".
 * 수증자 없는 자연인 일반 행 — 같은 수증자 합산 누락 확인 필요 안내(RO2612 별건 M 사용자 결정 M-2).
 * 이력에서 불러온 행(「📋 이력 기반」 배지)은 자기 세액이 이력 값이라 뒤 회차 합산 누락만 안내한다(RO2612 별건 P 사용자 결정 P-1).
 */

import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { donorSummaryLabel } from "@/components/calc/prior-gift/meta";
import { deriveIsHeirFromHeir } from "@/lib/calc/prior-gift-donee-derive";
import { deriveBeneficiaryTypeFromHeir } from "@/lib/calc/prior-gift-donee-derive";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { isLegateeKinshipMissing } from "@/lib/calc/prior-gift-legatee-kinship-rule";
import { legateeKinshipMissingMessage } from "@/lib/calc/prior-gift-legatee-kinship-rule";

export function GiftRowDoneeSelect({
  gift,
  heirs,
  onSelect,
}: {
  gift: PriorGift;
  heirs: Heir[];
  onSelect: (heirId: string) => void;
}) {
  const matchedHeir = heirs.find((h) => h.id === gift.doneeId);
  return (
    <div className="space-y-1">
      <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
        수증자 (상속인·수유자·법인)
      </label>
      <select
        data-testid="gift-donee-select"
        value={matchedHeir ? gift.doneeId : ""}
        onChange={(e) => onSelect(e.target.value)}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="">선택 안 함 (수증자에게 직접 배부하지 않음)</option>
        {/* 태아는 수증자가 될 수 없다 — 이미 고른 값은 바꿀 수 있게 남긴다(⑧·⑫가 막는다) */}
        {heirs.filter((h) => !h.isFetus || h.id === gift.doneeId).map((h) => (
          <option key={h.id} value={h.id}>
            {donorSummaryLabel(h)}
            {h.name ? ` (${h.name})` : ""}
            {h.relation !== "corporate" && !deriveIsHeirFromHeir(h, heirs)
              ? " — 비상속인"
              : ""}
          </option>
        ))}
      </select>

      {/* ④ 요약 배지 (read-only) — doneeId 선택 + 매칭 Heir 존재 */}
      {gift.doneeId && matchedHeir && (
        <div
          data-testid="gift-donee-summary"
          className="rounded-md bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-700 px-3 py-2 text-caption text-violet-700 dark:text-violet-300"
        >
          {donorSummaryLabel(matchedHeir)}
          {matchedHeir.name ? ` (${matchedHeir.name})` : ""}
          {" · "}
          {deriveBeneficiaryTypeFromHeir(matchedHeir, heirs) === "heir"
            ? "상속인 · §13①1호 10년 합산"
            : "비상속인 · §13①2호 5년 합산"}
        </div>
      )}

      {/* 피상속인과의 관계 미입력 수유자 — ⑧·⑫와 같은 술어·문구로 미리 알린다 */}
      {gift.doneeId && matchedHeir && isLegateeKinshipMissing(matchedHeir) && (
        <div data-testid="gift-donee-legatee-kinship-missing">
          <ToneCard tone="amber">
            <p className="text-xs">{legateeKinshipMissingMessage(matchedHeir.name)}</p>
          </ToneCard>
        </div>
      )}

      {/* ④' orphan 안내 — doneeId 있으나 매칭 Heir 삭제됨 */}
      {gift.doneeId && !matchedHeir && (
        <p
          data-testid="gift-donee-orphan"
          className="text-caption text-amber-700 dark:text-amber-400"
        >
          ⚠️ 지정한 수증자가 상속인 목록에서 삭제되었습니다 — 수증자를 다시 선택하세요.
        </p>
      )}

      {/* 미선택 안내 */}
      {!gift.doneeId && (
        <p className="text-caption text-sky-700 dark:text-sky-400">
          ⓘ 수증자를 지정하면 상속인별 배부표 ② 사전증여 열에 그 수증자 몫으로 반영됩니다. 상속인·수유자가 받은 증여는 지정하세요 — 지정하지 않고 「상속인에게 증여」를 끄면 상속인·수유자가 아닌 사람의 증여로 보아 상속인이 나눌 과세표준·세액에서 빼고 배부표 합계 행에 따로 적습니다(켜 두면 계산할 수 없습니다).
        </p>
      )}

      {/* 수증자 없는 자연인 일반 행 — 기납부 자동값은 같은 수증자 앞 회차 합산을 하지 못한다(사용자 결정 M-2, RO2612 별건 M).
       *  상속인을 지워도 실제 수증자는 같지만 화면은 그 정보를 잃는다 → 확인 필요. 영리법인(⑩a 단건)·특례 행(직접 입력 안내 별도)은 제외.
       *  이력에서 불러온 행은 자기 세액이 이력 값(historyTaxLocked)이라 그 문장이 맞지 않는다 — 다만 수증자가 없으면 같은 수증자 뒤 회차
       *  자동 계산의 앞 회차에서도 빠진다(`isAggregatable` doneeId 필수) → 그것만 안내(사용자 결정 P-1, RO2612 별건 P). 배지가 지워지면 종전 안내. */}
      {!gift.doneeId && gift.beneficiaryType !== "corporate" && !gift.specialTreatmentType && (
        gift.sourceCalculationId ? (
          <div data-testid="gift-donee-unselected-history-notice">
            <ToneCard tone="amber">
              <p className="text-xs">
                이력에서 불러온 행의 기납부 증여세는 이력 값을 그대로 씁니다. 다만 수증자를 고르지 않으면 같은 수증자의 뒤 회차
                기납부 증여세를 자동 계산할 때(직접 입력하거나 이력에서 불러온 뒤 회차는 해당 없음) 아래 「수증자 이름」이 같은 행끼리만
                이 회차 증여를 합산합니다. 그런 뒤 회차가 있으면 이 행의 수증자를 고르거나 같은 이름을 적으세요.
              </p>
            </ToneCard>
          </div>
        ) : (
          <div data-testid="gift-donee-unselected-aggregation-notice">
            <ToneCard tone="amber">
              <p className="text-xs">
                수증자를 고르지 않으면 증여재산공제 한도와 기납부 증여세 자동 계산에서 아래 「수증자 이름」이 같은 행끼리만 같은
                수증자로 합산합니다(상속인 목록에서 지운 수증자도 같습니다). 같은 수증자의 다른 회차가 있으면 수증자를 고르거나 같은
                이름을 적으세요.
              </p>
            </ToneCard>
          </div>
        )
      )}
    </div>
  );
}
