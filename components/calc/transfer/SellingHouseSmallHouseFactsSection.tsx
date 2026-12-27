"use client";

/**
 * SellingHouseSmallHouseFactsSection — 양도(selling) 주택의 **9호 단서**(정비구역·사업시행구역 소재)와 **12호 가·나목**(소형 신축주택·준공 후 미분양주택) 사실
 * (MHS2612-MS-05 · 계획서 P-07 §3.3).
 *
 * 엔진은 양도 행의 `isRedevelopmentZone`·12호 4칸을 이미 읽는데 화면에 입력 칸이 없어 표 ⑤ 간이 판정(명부 행 칩)과 정밀 판정이 반대 결론을 냈다.
 * 주택 1 + 조합원입주권 1 세대도 이 섹션을 봐야 하므로 「2주택 전용」 섹션(`SellingHouseTwoHouseExclusionSection`) 밖에 둔다.
 *
 * 노출은 `selling-house-12ho-9ho.ts`의 술어 하나다(⑤·④·⑧ 3중 패턴):
 *  - 9호 블록 = `sellingRedevZoneQuestionInScope` — 결론에 쓰이는 세대·양도(주택+권리 ≥ 2 · 조정대상지역 · 계산기는 창 밖)
 *  - 12호 블록 = `sellingSmallNewHouseSectionVisible` — 토글이 켜져 있으면 늘 보인다(끌 화면을 남긴다)
 *  - 겸용주택(SR1225-26) = 12호 입력 칸 대신 안내(`sellingMixedSmallNewHouseNoticeVisible`). 켜진 선언은 토글로 끌 수 있다
 *
 * 정책: ToggleCard/RadioCardGroup/CurrencyInput/DecimalInput/DateInput 전용 · OFF 시 onChange 직접 patch(useEffect 미러링 금지)
 *      · placeholder에 숫자 예시를 넣지 않는다(형식 설명은 hint).
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import {
  sellingHouseApartmentAskedHere,
  sellingHouseApartmentFact,
  sellingMixedSmallNewHouseNoticeVisible,
  sellingRedevZoneQuestionInScope,
  sellingSmallNewHouseSectionVisible,
} from "@/lib/calc/selling-house-12ho-9ho";
import { householdFactsFormView } from "@/lib/calc/household-facts-view";
import { effectiveSellingUrbanLife } from "@/lib/calc/tax-incentive-rental-scope";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

type SellingExclusion = NonNullable<TransferFormData["sellingHouseExclusion"]>;
type ZoneAnswer = NonNullable<SellingExclusion["redevelopmentZoneAnswer"]>;

const ZONE_HINT =
  "안에 있으면 양도 당시 기준시가 1억원 이하여도 9호 중과배제를 적용하지 않습니다. 주거환경개선사업 구역 주택을 그 사업시행자에게 양도하면 「아니오」를 고르세요. 모르면 「모름」 — 배제 없이 판정하고 확인 필요로 알립니다.";
const APARTMENT_YES = "아파트(도시형 생활주택인 아파트 제외)";
const APARTMENT_NO = "그 밖(아파트 아님·도시형 생활주택인 아파트)";

interface Props {
  /** 양도 주택이 놓인 세대 폼(계산기: 세대 기준 뷰 · 판정 메뉴: 파생 주택 수 뷰) — 술어가 세대 기준 자산을 다시 고른다 */
  form: TransferFormData;
  onChange: (v: SellingExclusion | undefined) => void;
  /** 다주택 중과 판정 메뉴 — 계산기와 한시배제 창 조건만 다르다 */
  judgmentMenu: boolean;
}

/** 이 섹션이 렌더되는가 — `HousesListSection`이 마운트 게이트로 같은 술어를 쓴다 */
export function sellingSmallHouseFactsSectionVisible(form: TransferFormData, judgmentMenu: boolean): boolean {
  const opts = { judgmentMenu };
  return sellingRedevZoneQuestionInScope(form, opts) || sellingSmallNewHouseSectionVisible(form, opts) || sellingMixedSmallNewHouseNoticeVisible(form, opts);
}

/** SR1225-26(결정 Q-12) — 겸용주택은 12호를 판정하지 않는다 */
function MixedSmallNewHouseNotice() {
  return (
    <p className="text-caption text-muted-foreground" data-testid="selling-small-new-house-mixed-notice">
      겸용주택은 이 화면에서 12호를 판정하지 않습니다 — 확인 필요. 소형 신축주택·준공 후 미분양주택({MULTI_HOUSE.SMALL_NEW_HOUSE_12_A_B})의 전용면적·취득가액을 주택
      부분과 건물 전체 중 어느 쪽으로 보는지 밝힌 자료를 찾지 못해 12호는 적용하지 않고 계산합니다.
    </p>
  );
}

export function SellingHouseSmallHouseFactsSection({ form, onChange, judgmentMenu }: Props) {
  const v: SellingExclusion = form.sellingHouseExclusion ?? {};
  const patch = (partial: Partial<SellingExclusion>) => onChange({ ...v, ...partial });
  const opts = { judgmentMenu };
  const zoneOpen = sellingRedevZoneQuestionInScope(form, opts);
  const smallOpen = sellingSmallNewHouseSectionVisible(form, opts);
  const isMixed = householdFactsFormView(form).assets?.[0]?.isMixedUseHouse === true;
  const apartmentHere = sellingHouseApartmentAskedHere(v);
  const declaredApartment = sellingHouseApartmentFact(v) === true && effectiveSellingUrbanLife(v) !== true;

  return (
    <div className="space-y-3" data-testid="selling-small-house-facts">
      {zoneOpen && (
        <ToneCard tone="rose" bodyClassName="space-y-2" title="양도 주택이 정비구역·사업시행구역에 있나요 (1억원 이하 중과배제 단서)">
          <p className="text-caption text-muted-foreground">
            양도하는 주택이 「도시 및 주거환경정비법」에 따른 정비구역(주거환경개선·재개발·재건축 — 종전 재건축조합 사업부지 포함) 또는 빈집·소규모주택정비 사업시행구역 안에
            있습니까. 유효 주택·권리 수가 2일 때만 판정에 쓰입니다.
          </p>
          <div data-field="sellingHouseExclusion.redevelopmentZoneAnswer">
            <RadioCardGroup<ZoneAnswer>
              name="selling-redevelopment-zone-answer"
              tone="rose"
              layout="inline"
              value={v.redevelopmentZoneAnswer ?? ""}
              onChange={(a) => patch({ redevelopmentZoneAnswer: a })}
              options={[
                { value: "yes", label: "예", description: "구역 안에 있음", testId: "selling-redev-zone-yes" },
                { value: "no", label: "아니오", description: "구역 안에 없음", testId: "selling-redev-zone-no" },
                { value: "unknown", label: "모름", description: "배제 없이 판정하고 확인 필요로 알림", testId: "selling-redev-zone-unknown" },
              ]}
            />
          </div>
          <p className="text-caption text-muted-foreground" data-testid="selling-redev-zone-hint">
            {ZONE_HINT}
          </p>
        </ToneCard>
      )}

      {!smallOpen && sellingMixedSmallNewHouseNoticeVisible(form, opts) && (
        <ToneCard tone="rose">
          <MixedSmallNewHouseNotice />
        </ToneCard>
      )}

      {smallOpen && (
        <ToggleCard
          variant="card"
          tone="rose"
          data-testid="selling-small-new-house-toggle"
          checked={v.smallNewHouseDeclared === true}
          onCheckedChange={(b) =>
            patch(
              b
                ? { smallNewHouseDeclared: true }
                : {
                    smallNewHouseDeclared: undefined,
                    acquisitionPrice: undefined,
                    exclusiveArea: undefined,
                    completionDate: undefined,
                    isUnsoldNewHouse: undefined,
                    isApartment: undefined,
                  },
            )
          }
          title={`소형 신축주택·준공 후 미분양주택 (${MULTI_HOUSE.SMALL_NEW_HOUSE_12_A_B})`}
          description="양도하는 주택이 가목(소형 신축주택) 또는 나목(수도권 밖 준공 후 미분양주택)이면 중과 대상에서 빠집니다"
        >
          {isMixed ? (
            <MixedSmallNewHouseNotice />
          ) : (
          <div className="space-y-2 pt-1">
            <div className="space-y-1">
              <CurrencyInput
                data-field="sellingHouseExclusion.acquisitionPrice"
                label="취득가액"
                value={v.acquisitionPrice ?? ""}
                onChange={(s) => patch({ acquisitionPrice: s || undefined })}
                hint="분양가·매매대금 같은 실제 취득가액입니다"
              />
            </div>
            <div className="space-y-1" data-field="sellingHouseExclusion.exclusiveArea">
              <label className="block text-sm font-medium">전용면적 (㎡)</label>
              <DecimalInput value={v.exclusiveArea ?? ""} onChange={(s) => patch({ exclusiveArea: s || undefined })} unit="㎡" />
            </div>
            <ToggleCard
              variant="chip"
              tone="rose"
              data-testid="selling-unsold-new-house"
              checked={v.isUnsoldNewHouse === true}
              onCheckedChange={(b) => patch({ isUnsoldNewHouse: b ? true : undefined })}
              title="준공 후 미분양주택(수도권 밖)"
            />
            {v.isUnsoldNewHouse !== true && (
              <>
                <div className="space-y-1" data-field="sellingHouseExclusion.completionDate">
                  <label className="block text-sm font-medium">준공일</label>
                  <DateInput value={v.completionDate ?? ""} onChange={(s) => patch({ completionDate: s || undefined })} />
                </div>
                {apartmentHere ? (
                  <div className="space-y-1" data-field="sellingHouseExclusion.isApartment">
                    <label className="block text-sm font-medium">아파트 여부</label>
                    <RadioCardGroup<"apartment" | "other">
                      name="selling-small-new-house-apartment"
                      tone="rose"
                      layout="inline"
                      value={v.isApartment === true ? "apartment" : v.isApartment === false ? "other" : ""}
                      onChange={(a) => patch({ isApartment: a === "apartment" })}
                      options={[
                        { value: "apartment", label: APARTMENT_YES, testId: "selling-small-apartment-yes" },
                        { value: "other", label: APARTMENT_NO, testId: "selling-small-apartment-no" },
                      ]}
                    />
                  </div>
                ) : (
                  <p className="text-caption text-muted-foreground" data-testid="selling-small-apartment-readonly">
                    아파트 여부는 아래 장기임대(2호)·감면대상장기임대(3호) 선언의 답을 씁니다 — 현재 「{declaredApartment ? APARTMENT_YES : APARTMENT_NO}」
                  </p>
                )}
              </>
            )}
            <p className="text-caption text-muted-foreground" data-testid="selling-small-new-house-rule-notice">
              {MULTI_HOUSE.SMALL_NEW_HOUSE_RULE_REQUIREMENTS}의 요건(사업주체·분양사업자(그로부터 공사대금으로 주택을 받은 시공자 포함)로부터 최초 매매계약, 그 전 입주 사실 없음, 준공 후 미분양주택 확인)은 이 화면에서 묻지 않습니다 —
              갖췄는지 확인하세요
            </p>
          </div>
          )}
        </ToggleCard>
      )}
    </div>
  );
}
