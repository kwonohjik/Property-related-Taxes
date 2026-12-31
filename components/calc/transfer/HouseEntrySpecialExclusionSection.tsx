"use client";

/**
 * HouseEntrySpecialExclusionSection — 다른 보유 주택의 특수 배제 사유 (3주택+ 중과 배제·2주택 전용·인구감소)
 *
 * 소령 §167의3①4호(사원용)·8호(저당권 3년)·8호의2(어린이집) — D7, ⑩호 「유일한 일반주택」 판정에서 이 주택을 뺀다
 * (2주택은 §167의10①2호 준용) + §167의10① 3호(부득이)·7호(소송)·9호(기준시가 1억↓ 정비구역 제외) + §167의3①12호 다·라목(인구감소 세컨드홈).
 * 엔진은 isGroupExcludable(4·8·8의2) / effectiveHouseCount===2(부득이·소송·저가) / countEffectiveHouses(인구감소)에서 평가.
 *
 * 정책: ToggleCard/DateInput/DecimalInput 전용 · OFF 시 onUpdate 직접 undefined(useEffect 미러링 금지).
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { DayCareUsageFields } from "@/components/calc/transfer/DayCareUsageFields";
import { EmployeeHousingUsageFields } from "@/components/calc/transfer/EmployeeHousingUsageFields";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";
import { classifyPopulationDeclineArea } from "@/lib/tax-engine/data/population-decline-areas";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes";
import { SECOND_HOME_ACQ_FROM_YMD } from "@/lib/tax-engine/multi-house-surcharge-12ho";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";

interface Props {
  house: HouseEntry;
  onUpdate: (patch: Partial<HouseEntry>) => void;
  /** 같은 행에 §71의2 블록이 열려 있으면 true — 그 블록이 같은 필드(`acquisitionOfficialPrice`)를 받으므로 칸을 숨긴다(MHS2612-MS-06). */
  popDeclineBlockShown?: boolean;
}

/**
 * 「인구감소지역 소재 주택」 토글 안내 — 이 답은 중과 주택 수(소령 §167의3①12호 다·라목)와 조특법 §71의2 인구감소지역주택 판정에 **함께** 쓰인다
 * (두 엔진이 같은 술어 `populationDeclineLocationOf`). 종전 문구 「중과 주택 수 전용 — §71의2는 자동 판정」은 반대로 안내해 끄도록 유도했다(D-50 (a)).
 * SR1225-105 (추가 결정 2 · 결정 16) — 법정동 코드가 있으면 고시(취득일 현재 목록)가 정한다: 목록 밖 주소이면 켠 답은 어느 판정에도 쓰이지 않고,
 * 끈 답은 두 판정 모두 따른다. 코드가 없으면 켠 답과 지역 유형 라디오대로 판정한다(유형을 고르지 않으면 중과 쪽은 불성립 + 확인 필요 — SR1225-46).
 */
const POP_DECLINE_TOGGLE_DESCRIPTION =
  `이 답은 다주택 중과 주택 수(${MULTI_HOUSE.SECOND_HOME_DEPOPULATION})와 1세대1주택 비과세의 인구감소지역주택 특례(${TRANSFER.POP_DECLINE_HOUSE_71_2})에 함께 쓰이며, ` +
  "끄면 두 판정 모두 인구감소지역이 아닌 것으로 봅니다. 주소 검색으로 소재지를 고르면 취득일 현재 고시 목록으로 정해지고, 목록에 없는 주소이면 켠 답은 두 판정 어디에도 쓰이지 않습니다. " +
  "주소가 없으면 이 답과 아래 지역 유형대로 판정합니다. 수도권(접경지역 제외)·광역시 자치구는 켜도 대상이 아닙니다. 중과 주택 수 제외는 2026.1.1. 이후 취득·가액 한도 이하·취득 전 보유주택과 다른 시·군·구일 때입니다(등록 요건 없음).";

export function HouseEntrySpecialExclusionSection({ house, onUpdate, popDeclineBlockShown = false }: Props) {
  /**
   * 소재지 코드에서 파생한 다·라목 구분 — **엔진과 같은 함수**(`classifyPopulationDeclineArea`).
   * 표시 fallback 전용이다(store에 쓰지 않는다 — `useEffect → store` 미러링 금지).
   */
  const autoPopulationAreaKind = house.regionCode
    ? classifyPopulationDeclineArea(house.regionCode, house.acquisitionDate || undefined).kind
    : null;

  return (
    <ToneCard tone="rose" sectionNum="④" bodyClassName="space-y-2.5" title="특수 배제 사유 (중과 배제·인구감소)">

      {/* D7 — 소령 §167의3①8호 저당권 실행·채권변제 취득 (취득일부터 3년) */}
      <ToggleCard
        variant="chip"
        tone="rose"
        data-testid={`house-mortgage-execution-${house.id}`}
        checked={house.isMortgageExecution ?? false}
        onCheckedChange={(v) => onUpdate({ isMortgageExecution: v })}
        title="저당권 실행·채권변제 취득 (3년 이내)"
      />

      {/* D7 — 소령 §167의3①4호 장기사원용주택 */}
      <ToggleCard
        variant="card"
        tone="rose"
        checked={house.isEmployeeHousing ?? false}
        onCheckedChange={(v) =>
          onUpdate({
            isEmployeeHousing: v,
            freeProvisionYears: v ? house.freeProvisionYears : undefined,
            employeeHousingInUse: v ? house.employeeHousingInUse : undefined,
            employeeHousingEndDate: v ? house.employeeHousingEndDate : undefined,
          })
        }
        title="사원용 주택"
        description="종업원(특수관계인 제외)에게 10년 이상 무상 제공하는 사용자 소유 주택 (소령 §167의3①4호)"
      >
        <div className="space-y-1 pt-1">
          <label className="block text-caption text-muted-foreground font-medium">무상 제공 기간 (년)</label>
          <DecimalInput
            value={house.freeProvisionYears ?? ""}
            onChange={(v) => onUpdate({ freeProvisionYears: v || undefined })}
            placeholder="무상 제공 기간"
          />
          {/* MHS2612-MS-23 — 10년 미만도 ④ 의제로 배제될 수 있어 종전 「10년 이상이어야 배제 적용」은 엔진과 반대였다 */}
          <p className="text-caption text-muted-foreground">
            10년 이상이면 4호로 중과 대상에서 빠집니다. 10년 미만이면 양도일 현재 무상 제공 중일 때만, 다른 일반주택을 양도할 때 이 주택을 배제 주택으로
            봅니다({MULTI_HOUSE.DUTY_PERIOD_PENDING_BASIS}).
          </p>
        </div>
        <EmployeeHousingUsageFields
          value={house}
          onPatch={onUpdate}
          tone="rose"
          inUseTestId={`house-employee-in-use-${house.id}`}
        />
      </ToggleCard>

      {/* D7 — 소령 §167의3①8호의2 어린이집 */}
      <ToggleCard
        variant="card"
        tone="rose"
        checked={house.isDayCareCenter ?? false}
        onCheckedChange={(v) =>
          onUpdate({
            isDayCareCenter: v,
            dayCareOperationYears: v ? house.dayCareOperationYears : undefined,
            dayCareEndDate: v ? house.dayCareEndDate : undefined,
            dayCareInUse: v ? house.dayCareInUse : undefined,
          })
        }
        title="어린이집 운영 주택"
        description="인가 어린이집 또는 국가·지방자치단체 위탁 어린이집으로 5년 이상 사용 (소령 §167의3①8호의2)"
      >
        <DayCareUsageFields value={house} onPatch={onUpdate} tone="rose" inUseTestId={`house-daycare-in-use-${house.id}`} />
      </ToggleCard>

      {/* 부득이한 사유 (취학·근무·질병) */}
      <ToggleCard
        variant="card"
        tone="rose"
        checked={house.isUnavoidableReason ?? false}
        onCheckedChange={(v) =>
          onUpdate({
            isUnavoidableReason: v,
            unavoidableResidenceYears: v ? house.unavoidableResidenceYears : undefined,
            unavoidableReasonResolvedDate: v ? house.unavoidableReasonResolvedDate : undefined,
            unavoidableReasonUnresolved: v ? house.unavoidableReasonUnresolved : undefined,
            // `acquisitionOfficialPrice`는 장기임대 9유형(라목)과 **같은 칸**이라 여기서 지우지
            // 않는다 — 3호 토글을 끄는 것이 임대 요건 입력을 지울 이유는 아니다.
          })
        }
        title="부득이한 사유 취득 주택"
        description="취학·근무상 형편·질병 요양 등 (취득 당시 기준시가 3억 이하·1년 이상 거주 — 소령 §167의10①3호)"
      >
        <div className="space-y-2 pt-1">
          <div className="space-y-1">
            {/* 3호의 기준시가는 「취득 당시」다 — 위 「공시가격」 칸은 양도일 연도 조회값이라
                §167의3①1호(주택 수 산정) 축이다. 같은 칸으로 갈음하지 않는다(F-16). */}
            <CurrencyInput
              label="취득 당시 기준시가"
              value={house.acquisitionOfficialPrice ?? ""}
              onChange={(v) => onUpdate({ acquisitionOfficialPrice: v || undefined })}
            />
            <p className="text-caption text-muted-foreground">3억원 이하여야 배제 적용</p>
          </div>
          <div className="space-y-1">
            <label className="block text-caption text-muted-foreground font-medium">거주기간 (년)</label>
            <DecimalInput
              value={house.unavoidableResidenceYears ?? ""}
              onChange={(v) => onUpdate({ unavoidableResidenceYears: v || undefined })}
              placeholder="거주기간 입력"
            />
            <p className="text-caption text-muted-foreground">1년 이상이어야 배제 적용</p>
          </div>
          {/* 3호 괄호 「해당 사유가 해소된 날부터 3년」 — 해소일 또는 「미해소」 택일(빈 값 = 모름은 ⑧이 막는다) */}
          <ToggleCard
            variant="chip"
            tone="rose"
            data-testid={`house-unavoidable-unresolved-${house.id}`}
            checked={house.unavoidableReasonUnresolved === true}
            onCheckedChange={(v) =>
              onUpdate(
                v
                  ? { unavoidableReasonUnresolved: true, unavoidableReasonResolvedDate: undefined }
                  : { unavoidableReasonUnresolved: undefined },
              )
            }
            title="양도일 현재 사유가 해소되지 않음"
          />
          {house.unavoidableReasonUnresolved !== true && (
            <div className="space-y-1">
              <label className="block text-caption text-muted-foreground font-medium">
                사유 해소일 <span className="text-muted-foreground font-normal">(해소된 날부터 3년 이내 양도)</span>
              </label>
              <DateInput
                value={house.unavoidableReasonResolvedDate ?? ""}
                onChange={(v) => onUpdate({ unavoidableReasonResolvedDate: v || undefined })}
              />
            </div>
          )}
          <p className="text-caption text-muted-foreground">
            해소일 또는 「양도일 현재 사유가 해소되지 않음」 중 하나가 필요합니다
          </p>
        </div>
      </ToggleCard>

      {/* 소송 취득 주택 */}
      <ToggleCard
        variant="card"
        tone="rose"
        checked={house.isLitigationHousing ?? false}
        onCheckedChange={(v) =>
          onUpdate({
            isLitigationHousing: v,
            litigationAcquisitionDate: v ? house.litigationAcquisitionDate : undefined,
            litigationPending: v ? house.litigationPending : undefined,
          })
        }
        title="소송 취득·진행 중 주택"
        description="소유권에 관한 소송이 진행 중이거나 그 소송 결과로 취득 (소령 §167의10①7호) — 이혼 재산분할청구권 행사로 취득한 주택은 해당하지 않습니다 (집행기준 104-167의10-2)"
      >
        <div className="space-y-2 pt-1">
          {/* 7호 「소송이 진행 중이거나 … 확정판결일부터 3년」 — 확정판결일 또는 「진행 중」 택일(빈 값 = 모름은 ⑧이 막는다) */}
          <ToggleCard
            variant="chip"
            tone="rose"
            data-testid={`house-litigation-pending-${house.id}`}
            checked={house.litigationPending === true}
            onCheckedChange={(v) =>
              onUpdate(v ? { litigationPending: true, litigationAcquisitionDate: undefined } : { litigationPending: undefined })
            }
            title="양도일 현재 소송 진행 중"
          />
          {house.litigationPending !== true && (
            <div className="space-y-1">
              <label className="block text-caption text-muted-foreground font-medium">
                소송 확정판결일 <span className="text-muted-foreground font-normal">(판결 확정 시 — 그날부터 3년 이내 배제)</span>
              </label>
              <DateInput
                value={house.litigationAcquisitionDate ?? ""}
                onChange={(v) => onUpdate({ litigationAcquisitionDate: v || undefined })}
              />
            </div>
          )}
          <p className="text-caption text-muted-foreground">
            확정판결일 또는 「양도일 현재 소송 진행 중」 중 하나가 필요합니다
          </p>
        </div>
      </ToggleCard>

      {/* 정비구역 — 기준시가 1억↓ 소형 배제에서 제외 */}
      <ToggleCard
        variant="chip"
        tone="rose"
        checked={house.isRedevelopmentZone ?? false}
        onCheckedChange={(v) => onUpdate({ isRedevelopmentZone: v })}
        title="정비구역·사업시행구역 소재"
      />

      {/* 인구감소지역 세컨드홈 */}
      <ToggleCard
        variant="card"
        tone="rose"
        // 표시 fallback(답이 없으면 주소 자동 판정) — store에 쓰지 않는다. 판정은 코드가 있으면 고시 목록이 정한다(SR1225-105 · 결정 16 — 위 안내).
        checked={house.isPopulationDeclineArea ?? autoPopulationAreaKind != null}
        onCheckedChange={(v) =>
          onUpdate({
            isPopulationDeclineArea: v,
            populationAreaType: v ? house.populationAreaType : undefined,
          })
        }
        title="인구감소지역 소재 주택"
        description={POP_DECLINE_TOGGLE_DESCRIPTION}
      >
        <div className="space-y-2 pt-1">
          <div className="space-y-1">
            <label className="block text-caption text-muted-foreground font-medium">지역 유형 (가액 한도)</label>
            {/*
              SR1225-105 — 주소 자동 판정(고시 · 취득일 현재 목록)이 있으면 엔진은 그 유형을 쓴다(결정 Q-45 (가)) — 라디오는 읽기 전용으로
                 고시 판정을 보인다. 자동 판정이 없으면 고른 값만 보인다 — 고르지 않으면 아무것도 고른 것처럼 보이지 않는다(종전 표시 fallback
                 `?? "interest"`는 store에 없는 값이었다). 표시 전용 — store에 쓰지 않는다.
            */}
            <RadioCardGroup
              name={`house-pop-area-${house.id}`}
              layout="inline"
              tone="rose"
              value={autoPopulationAreaKind ?? house.populationAreaType ?? ""}
              onChange={(v) => onUpdate({ populationAreaType: v as "decline" | "interest" })}
              options={[
                { value: "decline", label: "인구감소지역(다목·9억)", disabled: !!autoPopulationAreaKind },
                { value: "interest", label: "인구감소관심지역(라목·4억)", disabled: !!autoPopulationAreaKind },
              ]}
            />
            {house.regionCode && (
              <p className="text-caption text-muted-foreground" data-testid={`house-pop-area-by-address-${house.id}`}>
                {autoPopulationAreaKind
                  ? "주소로 정한 고시상 유형입니다 — 바꿀 수 없습니다."
                  : `주소로는 취득일 현재 인구감소지역·관심지역 목록에 없어 켠 답을 다주택 중과 주택 수 제외와 인구감소지역주택 특례(${TRANSFER.POP_DECLINE_HOUSE_71_2}) 판정에 쓰지 않습니다.`}
              </p>
            )}
          </div>
          {/* MHS2612-MS-06 — 다·라목 가액 한도는 「해당 주택 취득일 현재」 기준시가다(양도일 공시가격이 아니다). 2026.1.1. 전 취득은 다·라목 밖이라 묻지 않는다. */}
          {(!house.acquisitionDate || house.acquisitionDate >= SECOND_HOME_ACQ_FROM_YMD) &&
            (popDeclineBlockShown ? (
              <p className="text-caption text-muted-foreground" data-testid={`house-pop-second-home-acq-price-note-${house.id}`}>
                이 한도는 아래 §71의2 칸의 「취득 당시 공시가격」을 함께 씁니다.
              </p>
            ) : (
              <div data-testid={`house-pop-second-home-acq-price-${house.id}`}>
                <CurrencyInput
                  label="취득일 현재 기준시가"
                  value={house.acquisitionOfficialPrice ?? ""}
                  onChange={(v) => onUpdate({ acquisitionOfficialPrice: v || undefined })}
                  hint="취득일 현재 주택과 딸린 토지의 기준시가 합계입니다(양도일 공시가격과 다릅니다). 비우면 한도를 확인할 수 없어 주택 수에 넣고, 중과가 남으면 확인 필요로 알립니다."
                />
              </div>
            ))}
        </div>
      </ToggleCard>
    </ToneCard>
  );
}
