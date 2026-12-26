"use client";

/**
 * 다주택 중과배제 임대주택의 임대기간 입력 — 「임대기간 (년)」 칸을 대신한다
 * (계획서 `docs/01-plan/features/surcharge-rental-period-dates.plan.md`).
 *
 * 임대개시일·임대 종료일(선택)을 받고 엔진이 연수를 계산한다(`multi-house-rental-period.ts`).
 * - 2호(`variant="long_term"`): 세무서 사업자등록일·지자체 등록일 중 늦은 날 전 임대분은 빼고 센다(소령 §167의3③).
 *   상속받아 계속 임대하면 피상속인 임대개월을 더한다(조특령 §97⑤3호).
 * - 3호(`variant="tax_incentive"`): 입력한 개시일 그대로 센다(③은 2호 한정) — 상속 칸 없음.
 * 3개월을 넘는 공실은 이 입력으로 뺄 수 없다 — 고지만(Q-4).
 *
 * 정책: DateInput·DecimalInput·ToggleCard 전용, onPatch 직접 호출(useEffect 미러링 없음).
 */

import { DateInput } from "@/components/ui/date-input";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";

/** 중과배제 명부 행·양도 주택의 「임대사업자 등록일」 칸 안내(V-3) — 두 화면 공용 */
export const REGISTERED_DATE_HINT =
  "등록증의 등록일. 신청일을 넣으면 같은 날로 채워지니 다르면 고쳐 주세요. 가·다목 2018.3.31. 등록 기한과 임대기간 기산은 이 날로 봅니다(서면-2021-법규재산-3280).";

/** SR1225-20 — 2020.8.18. 이후 등록한 마목은 10년이 필요하다. 자동말소 뒤 다시 등록했으면 처음 등록과 자동말소로 적는다. */
export const REREGISTERED_AFTER_AUTO_CANCEL_HINT =
  "자동말소된 뒤 다시 등록한 주택이면 처음 등록한 날을 적고 말소 사유를 「자동말소」로 입력하세요(사전-2021-법규재산-0909 · 기획재정부 재산세제과-861).";

export interface RentalPeriodDatesValue {
  rentalStartDate?: string;
  rentalEndDate?: string;
  isInheritedRental?: boolean;
  decedentRentalMonths?: string;
  decedentBusinessRegistrationDate?: string;
  decedentRentalRegistrationDate?: string;
  decedentRentalRegisteredDate?: string;
}

interface Props {
  value: RentalPeriodDatesValue;
  onPatch: (partial: RentalPeriodDatesValue) => void;
  variant: "long_term" | "tax_incentive";
  testIdPrefix: string;
}

const LABEL = "block text-caption text-muted-foreground font-medium";
const HINT = "text-caption text-muted-foreground";

export function RentalPeriodDatesFields({ value, onPatch, variant, testIdPrefix }: Props) {
  const longTerm = variant === "long_term";
  return (
    <div className="space-y-2" data-testid={`${testIdPrefix}-period`}>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="space-y-1">
          <label className={LABEL}>임대개시일</label>
          <DateInput
            value={value.rentalStartDate ?? ""}
            onChange={(s) => onPatch({ rentalStartDate: s || undefined })}
          />
        </div>
        <div className="space-y-1">
          <label className={LABEL}>
            임대 종료일 <span className="font-normal">(선택)</span>
          </label>
          <DateInput
            value={value.rentalEndDate ?? ""}
            onChange={(s) => onPatch({ rentalEndDate: s || undefined })}
          />
        </div>
      </div>
      <p className={HINT} data-testid={`${testIdPrefix}-period-hint`}>
        {longTerm
          ? "임대기간은 세무서 사업자등록일·임대사업자 등록일 중 늦은 날 전의 임대분을 빼고 양도일(임대 종료일을 넣으면 그날)까지 셉니다(소령 §167의3③). 의무임대기간: 가·나·다·라목 5년, 마·바목 10년(2020.8.18. 전 등록 신청분은 8년), 아·자목 6년."
          : "임대개시일부터 양도일(임대 종료일을 넣으면 그날)까지 셉니다. 5년 이상 임대해야 합니다(소령 §167의3①3호)."}{" "}
        임차인이 바뀌는 사이 3개월을 넘는 공실이 있었다면 그 기간은 이 계산에 반영되지 않습니다(조특칙 §44 — 확인 필요).
      </p>
      {longTerm && (
        <ToggleCard
          variant="card"
          size="sm"
          tone="violet"
          data-testid={`${testIdPrefix}-inherited`}
          checked={value.isInheritedRental === true}
          onCheckedChange={(b) =>
            onPatch({
              isInheritedRental: b || undefined,
              decedentRentalMonths: b ? value.decedentRentalMonths : undefined,
              decedentBusinessRegistrationDate: b ? value.decedentBusinessRegistrationDate : undefined,
              decedentRentalRegistrationDate: b ? value.decedentRentalRegistrationDate : undefined,
              decedentRentalRegisteredDate: b ? value.decedentRentalRegisteredDate : undefined,
            })
          }
          title="상속받아 계속 임대하는 주택"
          description="피상속인의 임대기간을 더합니다(조특령 §97⑤3호 · 소령 §167의3③ 준용)."
        >
          <div className="space-y-1 pt-1">
            <label className={LABEL}>피상속인 임대기간 (개월)</label>
            <DecimalInput
              value={value.decedentRentalMonths ?? ""}
              onChange={(s) => onPatch({ decedentRentalMonths: s || undefined })}
              placeholder="피상속인 임대 개월"
            />
            <p className={HINT}>
              피상속인이 사업자등록과 임대주택 등록을 한 뒤 임대한 개월입니다. 위 임대개시일에는 상속 후 상속인이 임대를 시작한 날을 넣으세요.
            </p>
          </div>
          <div className="space-y-1 pt-2" data-testid={`${testIdPrefix}-decedent-registration`}>
            <p className={LABEL}>
              피상속인 등록 사실 <span className="font-normal">(선택)</span>
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="space-y-1">
                <label className={LABEL}>세무서 사업자등록일</label>
                <DateInput
                  value={value.decedentBusinessRegistrationDate ?? ""}
                  onChange={(s) => onPatch({ decedentBusinessRegistrationDate: s || undefined })}
                />
              </div>
              <div className="space-y-1">
                <label className={LABEL}>지자체 등록 신청일</label>
                <DateInput
                  value={value.decedentRentalRegistrationDate ?? ""}
                  onChange={(s) => onPatch({ decedentRentalRegistrationDate: s || undefined })}
                />
              </div>
              <div className="space-y-1">
                <label className={LABEL}>
                  지자체 등록일 <span className="font-normal">(비우면 신청일)</span>
                </label>
                <DateInput
                  value={value.decedentRentalRegisteredDate ?? ""}
                  onChange={(s) => onPatch({ decedentRentalRegisteredDate: s || undefined })}
                />
              </div>
            </div>
            <p className={HINT} data-testid={`${testIdPrefix}-decedent-registration-hint`}>
              가·다목의 「2018년 3월 31일까지 사업자등록등」은 피상속인 등록일로 판정합니다 — 상속인이 그 뒤에 등록했어도
              피상속인이 그날까지 등록했다면 가목을 적용합니다(서면-2020-법규재산-1959). 비우면 위 상속인 등록일로 판정합니다. 그 밖의
              요건은 상속인 등록으로 봅니다.
            </p>
          </div>
        </ToggleCard>
      )}
      {longTerm && (
        <p className={HINT} data-testid={`${testIdPrefix}-household-gift-note`}>
          같은 세대원에게 증여받아 임대사업자 지위를 이어받은(포괄승계) 주택은 위 등록일·임대개시일에 본인(수증자) 날짜를 넣습니다.
          다주택 중과배제에서 증여자 등록일로 목·등록 기한을 판정하는지는 정면 해석이 없어 본인 날짜로 판정합니다 — 확인 필요.
          등록이 말소된 뒤 같은 세대원에게 증여받은 주택은 중과배제가 적용될 수 있습니다(기획재정부 재산세제과-1591).
        </p>
      )}
    </div>
  );
}
