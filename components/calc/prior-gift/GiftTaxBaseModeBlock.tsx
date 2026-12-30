"use client";

/**
 * GiftTaxBaseModeBlock — 사전증여 과세표준 산정 방식 선택 + 직접 입력 (항목 B)
 *
 * 상속세 모드(showIsHeir=true) 전용.
 * - "auto":   §53 관계공제 자동 도출 (derivePriorGiftTaxBase 엔진 단일 진실).
 *             조특법 특례 증여(창업자금·가업승계)는 §53 대신 특례 공제(§30의5①·§30의6①)로 도출한다.
 * - "manual": 그 회차 과세표준 직접 입력 → giftTaxBase 저장(2회차 이상 신고서 ⑤는 합산값 — 앞 회차분을 뺀다).
 *             모드 미설정 + giftTaxBase 있음(이력 행)도 manual로 표시한다.
 *             manual 선택 + giftTaxBase 입력 시 §53의2 칸은 「이 회차 과세표준에 반영된 금액」을 받는다(같은 수증자 1억 한도 소비용 — GiftRowMarriageBirthBlock).
 *
 * 설계: docs/02-design/features/inheritance-prior-gift-followup-3items.ui.design.md §B
 */

import {
  CurrencyInput,
  parseAmount,
} from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { isBeforeMarriageBirthEra } from "@/lib/calc/gift-deduction-era-notes";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 직접 입력 hint — 2회차 이상 신고서 ⑤는 앞 회차 합산값이다(상증법 §28② 「가산한 증여재산의 과세표준」, RO2612 별건 3) */
export const TAX_BASE_HINT =
  "그 회차 증여분의 과세표준입니다. 앞 회차를 합산한 신고서이면 합산 과세표준에서 앞 회차 과세표준을 뺀 값을 입력하세요.";

interface GiftTaxBaseModeBlockProps {
  gift: PriorGift;
  set: (patch: Partial<PriorGift>) => void;
  /** RadioCardGroup name — 여러 행 마운트 시 유일해야 함 (index 포함) */
  groupName: string;
}

export function GiftTaxBaseModeBlock({
  gift,
  set,
  groupName,
}: GiftTaxBaseModeBlockProps) {
  // 모드 미설정인데 giftTaxBase가 있는 행(이력 불러오기·예전 저장본) — 엔진은 그 값을 쓰므로 「직접 입력」으로 보여 값을 드러낸다.
  // ⑧·⑫ 과세표준 > 증여재산가액 차단 문구가 보이지 않는 값을 가리키지 않게 하고, 「자동 도출」을 눌러 지울 수 있게 한다
  // (표시 fallback — store에 쓰지 않음 · RO2612 별건 3 결정 3-2)
  const mode = gift.priorGiftTaxBaseInputMode ?? (gift.giftTaxBase != null ? "manual" : "auto");
  // 이력 불러오기만 만드는 음수 직전 수수료 = 탈락 회차 수수료
  const droppedFee = Math.max(0, -(gift.giftPriorAppraisalFee ?? 0));
  const isSpecial = gift.specialTreatmentType !== undefined;

  return (
    <div className="space-y-2">
      {/* 라벨 */}
      <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
        과세표준 산정 방식
      </label>

      {/* 자동 / 직접 입력 RadioCardGroup (emerald, inline) */}
      <RadioCardGroup<"auto" | "manual">
        name={groupName}
        tone="emerald"
        layout="inline"
        value={mode}
        onChange={(v) => {
          if (v === "auto") {
            // auto 복귀: mode 변경, giftTaxBase 초기화 — marriageBirthDeduction 보존
            set({ priorGiftTaxBaseInputMode: "auto", giftTaxBase: undefined });
          } else {
            set({ priorGiftTaxBaseInputMode: "manual" });
          }
        }}
        options={[
          {
            value: "auto",
            label: isSpecial ? "자동 도출 (조특법 특례 공제)" : "자동 도출 (§53 관계공제)",
          },
          {
            value: "manual",
            label: "직접 입력 (그 회차 과세표준)",
          },
        ]}
      />

      {/* manual 선택 시에만 giftTaxBase 입력란 노출 */}
      {mode === "manual" && (
        <CurrencyInput
          label="증여 과세표준"
          // 빈칸만 미입력(undefined) — 「0」은 0으로 보존한다(재해손실공제 등으로 과세표준이 0원인 회차, 세액공제 리뷰 N-56)
          value={gift.giftTaxBase != null ? String(gift.giftTaxBase) : ""}
          // 모드를 함께 확정한다 — 표시 fallback(위)만으로 「직접 입력」인 행에서 칸을 비우면 칸이 사라지지 않게(사용자 입력 이벤트에서 쓰기)
          // 음수 직전 수수료(탈락 회차)는 입력 칸이 없는 이력 과세표준의 부속값이라 과세표준을 직접 고치면 함께 지운다
          onChange={(v) =>
            set({
              priorGiftTaxBaseInputMode: "manual",
              giftTaxBase: v.trim() === "" ? undefined : parseAmount(v),
              ...(droppedFee > 0 ? { giftPriorAppraisalFee: undefined } : {}),
            })
          }
          hint={
            isBeforeMarriageBirthEra(gift.giftDate)
              ? TAX_BASE_HINT
              : `${TAX_BASE_HINT} 이 회차에 혼인·출산 공제(§53의2)를 받았으면 아래 칸에 그 금액을 넣으세요 — 과세표준은 그대로 두고 같은 수증자의 1억 한도에서 뺍니다.`
          }
        />
      )}

      {/* 특례 증여는 §24 3호 대상이 아니라 칸을 두지 않는다. 자동 도출은 §53 규칙에서 공제를 직접 구한다 */}
      {mode === "manual" && !isSpecial && (
        <CurrencyInput
          label="감정평가수수료 공제액 (선택)"
          data-testid="prior-gift-appraisal-fee"
          value={gift.giftAppraisalFee != null ? String(gift.giftAppraisalFee) : ""}
          onChange={(v) => set({ giftAppraisalFee: v.trim() === "" ? undefined : parseAmount(v) })}
          hint="그 회차 증여세 과세표준에서 뺀 감정평가수수료(상증법 §55①·시행령 §46의2)입니다. 증여재산공제가 아니어서 §24 3호 차감액에 넣지 않습니다. 없으면 비워두세요."
        />
      )}

      {mode === "manual" && !isSpecial && droppedFee === 0 && (
        <CurrencyInput
          label="직전 회차 감정평가수수료 (선택)"
          data-testid="prior-gift-prior-appraisal-fee"
          value={gift.giftPriorAppraisalFee != null ? String(gift.giftPriorAppraisalFee) : ""}
          onChange={(v) => set({ giftPriorAppraisalFee: v.trim() === "" ? undefined : parseAmount(v) })}
          hint="앞 회차를 합산해 신고한 증여만 입력합니다. 직전 회차 과세표준에서 뺐던 감정평가수수료입니다."
        />
      )}
      {mode === "manual" && !isSpecial && droppedFee > 0 && (
        <p data-testid="prior-gift-dropped-appraisal-fee" className="text-caption text-emerald-700 dark:text-emerald-400">
          ⓘ 10년이 지나 합산에서 빠진 회차의 감정평가수수료 {droppedFee.toLocaleString("ko-KR")}원도 증여재산공제에서 제외합니다.
        </p>
      )}

      {/* auto 선택 시 안내 */}
      {mode === "auto" && !isSpecial && (
        <p className="text-caption text-emerald-700 dark:text-emerald-400">
          ⓘ §53 관계공제(수증자 관점)를 적용해 과세표준을 자동 도출합니다. 증여세 신고서가 있으면 직접 입력을 선택하세요. 증여세 재해손실공제(§54)는
          자동 도출에 반영되지 않으니, 받았으면 직접 입력을 선택하고 아래 세액 칸도 신고서의 산출세액으로 고치세요. 감정평가수수료를 공제받았으면
          직접 입력을 선택하세요.
        </p>
      )}
      {mode === "auto" && isSpecial && (
        <p className="text-caption text-emerald-700 dark:text-emerald-400">
          ⓘ §53 관계공제 대신 특례 공제를 뺍니다 — 창업자금 5억원({TAX_CREDIT.STARTUP_FUND}①), 가업승계 2022.12.31.까지
          증여분 5억원·2023.1.1. 이후 증여분 10억원({TAX_CREDIT.FAMILY_BUSINESS}①). 같은 특례를 여러 번 받았으면 합산해
          공제합니다. 특례 한도를 넘는 금액이 있거나 증여세 신고서가 있으면 직접 입력을 선택하세요. 가업승계 특례 증여를 받은
          수증자가 2명 이상이면 1인이 모두 증여받은 것으로 보아 계산하므로({TAX_CREDIT.FAMILY_BUSINESS_MULTI_DONEE}) 자동 도출하지
          않습니다 — 직접 입력하세요.
        </p>
      )}
    </div>
  );
}
