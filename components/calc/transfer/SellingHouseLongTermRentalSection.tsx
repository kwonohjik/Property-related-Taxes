"use client";

/**
 * SellingHouseLongTermRentalSection — **양도하는 주택 자신**이 장기임대주택인 경우 (§167의3①2호)
 *
 * ## 왜 별도 섹션인가 — 2호는 2주택에서도 성립한다
 *
 * 기존 `SellingHouseExclusionSection`은 노출 게이트가 **3주택 이상**이다. 그런데 2호는
 * 2주택에서도 §167의10①**2호**가 「제167조의3제1항제2호부터 제8호까지」를 준용해 성립하고,
 * 엔진도 `effectiveHouseCount >= 2`에서 판정한다(`multi-house-surcharge-exclusion.ts`).
 * 3주택+ 섹션에 넣으면 2주택 사용자는 **선언할 화면이 없다**.
 *
 * ## 9유형 매트릭스는 명부 행과 **같은 위젯**을 쓴다
 *
 * 법문(실독 2026-09-22 · MST 286211)의 가~자목 중 양도 주택에 안 쓰이는 목이 없다 —
 * 사목은 문언이 아예 「등록 말소 이후 1년 이내 **양도하는** 주택」이다. 목을 골라낼 수 없으므로
 * `HouseEntryRentalTypeSection`을 그대로 재사용한다(복제하면 두 진실이 된다).
 *
 * 정책: ToggleCard/DateInput/DecimalInput 전용 · OFF 시 onChange 직접 patch(useEffect 미러링 금지).
 */

import { DateInput } from "@/components/ui/date-input";
import { RentalPeriodDatesFields } from "@/components/calc/transfer/RentalPeriodDatesFields";
import { REGISTERED_DATE_HINT } from "@/components/calc/transfer/RentalPeriodDatesFields";
import { REREGISTERED_AFTER_AUTO_CANCEL_HINT } from "@/components/calc/transfer/RentalPeriodDatesFields";
import { registeredDateAfterApplicationChange } from "@/lib/stores/calc-wizard-asset-rental-period";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { HouseEntryRentalTypeSection } from "@/components/calc/transfer/HouseEntryRentalTypeSection";
import { RentalCancellationReasonField } from "@/components/calc/transfer/RentalCancellationReasonField";
import { RentalGiftDonorHouseholdField } from "@/components/calc/transfer/RentalGiftDonorHouseholdField";
import { hasRentalBasicRegistration } from "@/lib/tax-engine/multi-house-surcharge-count";
import type { RentalDeclaration, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { sellingRentalDeclarationView, sellingTaxIncentiveAsksUrbanLife } from "@/lib/calc/tax-incentive-rental-scope";

type SellingExclusion = NonNullable<TransferFormData["sellingHouseExclusion"]>;

interface Props {
  value: SellingExclusion | undefined;
  onChange: (v: SellingExclusion | undefined) => void;
}

export function SellingHouseLongTermRentalSection({ value, onChange }: Props) {
  const v = value ?? {};
  const ltr = v.longTermRental ?? {};

  function patch(partial: RentalDeclaration) {
    onChange({ ...v, longTermRental: { ...ltr, ...partial } });
  }

  return (
    <ToneCard tone="violet" bodyClassName="space-y-2.5" title="양도 주택이 장기임대주택인 경우">
      <p className="text-caption text-muted-foreground">
        양도하는 주택 자체가 등록 장기임대주택이면 중과 대상에서 제외됩니다 (소령 §167의3①2호 ·
        2주택은 §167의10①2호 준용, 주택과 조합원입주권·분양권 각 1개는 {MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_REFERENCE_BASIS},
        합 3 이상은 {MULTI_HOUSE.HOUSE_RIGHT_3PLUS_REFERENCE_BASIS} 준용).
      </p>

      <ToggleCard
        variant="card"
        tone="violet"
        checked={ltr.isLongTermRental ?? false}
        onCheckedChange={(b) =>
          onChange({ ...v, longTermRental: b ? { ...ltr, isLongTermRental: true } : undefined })
        }
        title="양도 주택이 등록 장기임대주택"
        description="목별 요건(기간·기준시가·호수·아파트 제한 등)으로 판정합니다. 유형을 골라야 계산할 수 있습니다." // SR1225-12
      >
        <div className="space-y-3 pt-1">
          {/* 아파트 여부 — 아·자목 일괄 제외 / 가·마목 2020.7.11 이후 등록 제외의 판정 입력 · SR1225-01 도시형은 아래 질문 */}
          <ToggleCard
            variant="chip"
            tone="violet"
            checked={ltr.isApartment ?? false}
            onCheckedChange={(b) => patch({ isApartment: b })}
            title="임대주택이 아파트"
            description="단기(아·자목)는 아파트가 일괄 제외되고, 매입 장기(가·마목)는 2020.7.11 이후 등록분이 제외됩니다. 도시형 생활주택인 아파트는 아래에서 따로 표시하세요."
          />

          {/* 등록 — 엔진 hasRentalBasicRegistration(등록 플래그 + 등록일 2종) */}
          <ToggleCard
            variant="card"
            tone="violet"
            checked={ltr.isRegisteredRental ?? false}
            onCheckedChange={(b) =>
              patch({
                isRegisteredRental: b,
                rentalRegistrationDate: b ? ltr.rentalRegistrationDate : undefined,
                rentalRegisteredDate: b ? ltr.rentalRegisteredDate : undefined,
                businessRegistrationDate: b ? ltr.businessRegistrationDate : undefined,
              })
            }
            title="임대사업자 정식 등록"
            description="시·군·구청 임대사업자 등록(민특법 §5) + 세무서 사업자등록(법 §168)"
          >
            <div className="space-y-2 pt-1">
              <div className="space-y-1">
                <label className="block text-caption text-muted-foreground font-medium">
                  임대사업자 등록 신청일
                </label>
                <DateInput
                  value={ltr.rentalRegistrationDate ?? ""}
                  onChange={(s) =>
                    patch({
                      rentalRegistrationDate: s || undefined,
                      rentalRegisteredDate:
                        registeredDateAfterApplicationChange(ltr.rentalRegistrationDate, ltr.rentalRegisteredDate, s) || undefined,
                    })
                  }
                />
                <p className="text-caption text-muted-foreground">{REREGISTERED_AFTER_AUTO_CANCEL_HINT}</p>
              </div>
              <div className="space-y-1">
                <label className="block text-caption text-muted-foreground font-medium">
                  임대사업자 등록일
                </label>
                <DateInput
                  data-testid="selling-rental-registered-date"
                  value={ltr.rentalRegisteredDate ?? ""}
                  onChange={(s) => patch({ rentalRegisteredDate: s || undefined })}
                />
                <p className="text-caption text-muted-foreground">{REGISTERED_DATE_HINT}</p>
              </div>
              <div className="space-y-1">
                <label className="block text-caption text-muted-foreground font-medium">
                  사업자 등록일
                </label>
                <DateInput
                  value={ltr.businessRegistrationDate ?? ""}
                  onChange={(s) => patch({ businessRegistrationDate: s || undefined })}
                />
              </div>
            </div>
          </ToggleCard>

          <RentalPeriodDatesFields
            value={ltr}
            onPatch={patch}
            variant="long_term"
            testIdPrefix="selling-rental"
          />

          <div className="space-y-1">
            <label className="block text-caption text-muted-foreground font-medium">
              임대사업자 말소일{" "}
              <span className="text-muted-foreground font-normal">(양도 전 말소 시 입력)</span>
            </label>
            <DateInput
              value={ltr.rentalCancelledDate ?? ""}
              onChange={(s) => patch({ rentalCancelledDate: s || undefined })}
            />
            <p className="text-caption text-muted-foreground">
              자진말소 후 1년 이내 양도(사목)를 주장하려면 이 칸이 아니라 아래 유형에서 사목을 고르고
              「자진말소일」에 적으세요.
            </p>
          </div>
          {ltr.rentalCancelledDate && (
            <RentalCancellationReasonField
              testIdPrefix="selling-rental-cancel-reason"
              value={ltr.rentalCancellationReason}
              onChange={(v) => patch({ rentalCancellationReason: v })}
            />
          )}
          <RentalGiftDonorHouseholdField
            decl={ltr}
            testIdPrefix="selling-rental-gift-donor"
            onChange={(v) => patch({ rentalGiftDonorHousehold: v })}
          />

          {/*
            🔴 명부 행과 같은 함정을 그대로 알린다(R20) — 등록이 미완비면 유형을 다 채워도
               `isLongTermRentalHousingExempt`가 **침묵 미적용**한다.
          */}
          {!hasRentalBasicRegistration(
            ltr.isRegisteredRental,
            ltr.rentalRegistrationDate,
            ltr.businessRegistrationDate,
          ) && (
            <p
              className="rounded-md border border-amber-200 bg-amber-50/60 px-3 py-2 text-caption text-amber-900 dark:text-amber-200 dark:bg-amber-950/40"
              data-testid="selling-rental-registration-incomplete-warning"
            >
              위 <strong>「임대사업자 정식 등록」</strong>이 완료되지 않아, 아래 유형을 모두 채워도
              <strong> 중과 배제가 적용되지 않습니다</strong>. 등록 토글을 켜고 임대사업자
              등록일·사업자 등록일을 입력하세요.
            </p>
          )}

          {/* 이 섹션은 계산기(중과 축)에만 마운트된다 — ⑪ 연장 사실 칸도 함께 연다.
              도시형 생활주택 사실은 3호 칸과 하나다(V-12): 3호 칸이 묻는 범위면 그 답을 쓰고 여기서는 안내만 — 위젯은 유효 사실 보기로 ⑪ 칸 범위를 판정한다. */}
          <HouseEntryRentalTypeSection
            house={sellingRentalDeclarationView(v) ?? ltr}
            idPrefix="selling"
            onUpdate={patch}
            aptDeadlineExtensionEnabled
            rentalTypeRequired
            urbanLifeHousingQuestionEnabled={!sellingTaxIncentiveAsksUrbanLife(v)}
            urbanLifeSharedHint="도시형 생활주택인 아파트인지는 아래 「양도 주택이 조특법 감면 임대주택인 경우」 칸의 답을 함께 씁니다 (같은 주택의 같은 사실)."
          />
        </div>
      </ToggleCard>
    </ToneCard>
  );
}
