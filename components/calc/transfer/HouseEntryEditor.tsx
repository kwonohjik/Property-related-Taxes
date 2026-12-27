"use client";

/**
 * HouseEntryEditor — 다른 보유 주택 상세 편집 모달 내용
 *
 * 섹션 구성:
 *   ① 기본정보 (sky)  — 지역·취득일·공시가격·아파트/오피스텔/미분양
 *   ② 상속 (amber)    — isInherited=true 조건부 → 상속개시일
 *   ③ 장기임대 (violet) — isLongTermRental=true 조건부 → 등록사업자·등록일·사업자등록일·임대기간·말소일
 *
 * 정책:
 *  - useEffect→store 미러링 금지 — onChange 직접 set
 *  - 자동 안분 fallback 금지 — 미입력=validation 단계 차단
 *  - ToggleCard/RadioCardGroup 전용 (native checkbox/radio 금지)
 *  - 날짜=DateInput, 소수=DecimalInput, 금액=CurrencyInput
 */

import { DateInput } from "@/components/ui/date-input";
import { RentalPeriodDatesFields } from "@/components/calc/transfer/RentalPeriodDatesFields";
import { REGISTERED_DATE_HINT } from "@/components/calc/transfer/RentalPeriodDatesFields";
import { REREGISTERED_AFTER_AUTO_CANCEL_HINT } from "@/components/calc/transfer/RentalPeriodDatesFields";
import { registeredDateAfterApplicationChange } from "@/lib/stores/calc-wizard-asset-rental-period";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { hasRentalBasicRegistration } from "@/lib/tax-engine/multi-house-surcharge-count";
import { HouseEntryRentalTypeSection } from "@/components/calc/transfer/HouseEntryRentalTypeSection";
import { RentalGiftDonorHouseholdField } from "@/components/calc/transfer/RentalGiftDonorHouseholdField";
import { RentalCancellationReasonField } from "@/components/calc/transfer/RentalCancellationReasonField";
import { HouseEntrySpecialExclusionSection } from "@/components/calc/transfer/HouseEntrySpecialExclusionSection";
import { HouseEntryOneHouseFactsSection } from "@/components/calc/transfer/HouseEntryOneHouseFactsSection";
import { HouseEntryCountExclusionSection } from "@/components/calc/transfer/HouseEntryCountExclusionSection";
import { HouseEntrySameDaySection } from "@/components/calc/transfer/HouseEntrySameDaySection";
import { HouseEntryInventorySection } from "@/components/calc/transfer/HouseEntryInventorySection";
import { HouseEntryBasicInfoSection } from "@/components/calc/transfer/HouseEntryBasicInfoSection";
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";
import { HouseEntryMergeOriginBlock } from "@/components/calc/transfer/HouseEntryMergeOriginBlock";
import { HouseEntryNewHouseOriginBlock } from "@/components/calc/transfer/HouseEntryNewHouseOriginBlock";
import { HouseEntrySecondHomeCompareBlock } from "@/components/calc/transfer/HouseEntrySecondHomeCompareBlock";
import { HouseEntryPopDeclineBlock } from "@/components/calc/transfer/HouseEntryPopDeclineBlock";
import { popDeclineRowCandidate } from "@/lib/calc/pop-decline-71-2-scope";
import { SpouseHoldingQuestion } from "@/components/calc/transfer/SpouseHoldingQuestion";
import { spouseHoldingDisplayValue, type SpouseHoldingRole } from "@/lib/calc/spouse-holding-scope";
import type { MergeContext } from "@/lib/calc/merge-house-origin";
import { houseEntrySpecialExclusionVisible } from "@/lib/calc/house-entry-judgment-scope";
import { CO_INHERITED_155_19_NOTICE } from "@/lib/calc/selling-co-inherited";
import { decedentHouseholdAnswer, decedentHouseholdPatch, type DecedentHousehold } from "@/lib/calc/decedent-household";

// ============================================================
// Props
// ============================================================

interface Props {
  house: HouseEntry;
  onUpdate: (patch: Partial<HouseEntry>) => void;
  /**
   * 「양도일 현재도 배우자 쪽이 보유하나요」 질문의 행 역할(§167의3⑨, 결정 #47) — 없으면 질문을 열지 않는다. 호출부가
   * `spouseHoldingQuestionApplies`(혼인 5년 안 양도·3주택↑·중과가 걸리는 양도)와 `spouseHoldingRowRole`로 정한다.
   * 종전 「배우자 단독 보유 주택」 칩을 대체한다. 1세대1주택 판정 메뉴는 열지 않고 다주택 중과 판정 메뉴는 연다(`judgment-menu-flags.ts`). (MHS2612-MS-61)
   */
  spouseHoldingRole?: SpouseHoldingRole;
  /** 양도일 — 공시가격 조회 기준연도 기본값(§167의3①1호 기준시가는 **양도 당시**) */
  transferDate?: string;
  /** §155④⑤ 합가 — 있으면 합가 전 보유 쪽을 묻는다(판정 메뉴·계산기 공통, 합가일이 있을 때 호출부가 넘긴다). */
  mergeContext?: MergeContext;
  /**
   * 조특법 주택 수 제외(⑥) 칸을 연다 — 판정 메뉴(`judgmentSaleIsHousing`)와 계산기
   * (`countExclusionRowsInScope`)가 각자 게이트를 넘긴다. 이 칸이 두 화면의 **유일한** 입력 경로다.
   */
  countExclusionEnabled?: boolean;
  /**
   * ⑤ 「1세대1주택 비과세 특례 사실 (§155)」 카드를 연다(기본 연다). 판정 메뉴의 입주권 양도는 닫는다 — §155 특례는 일반주택을 양도할 때만
   * 적용된다(서면-2015-부동산-1685 · 법규과-599 · 2026-11 리뷰 D-66). ⑧·④가 같은 게이트(`judgmentSaleIsHousing`)다.
   */
  oneHouseFactsEnabled?: boolean;
  /**
   * 「특례 구분」에 §167의3①3호 감면대상장기임대주택 칩을 연다 — 중과 축. 계산기와 다주택 중과 판정 메뉴는 연다.
   * 1세대1주택 판정 메뉴는 넘기지 않는다(그 화면은 중과 엔진을 부르지 않는다 — `judgment-menu-flags.ts` 표). (MHS2612-MS-61)
   */
  taxIncentiveRentalEnabled?: boolean;
  /**
   * 상속주택 행에 「동일세대원에게 증여」 칩을 연다 — 판정 메뉴 전용(P4 양론 C1). 판정 결론은 바꾸지 않고
   * 「해석이 갈리는 쟁점」 카드를 띄운다. 계산기는 그 카드가 없어 칩이 아무 일도 하지 않으므로 넘기지 않는다.
   */
  householdGiftEnabled?: boolean;
  /**
   * **중과 전용 입력**(조특법 감면주택 5호 칩·준공후미분양 칩·준공일 칸·신축 특례 경고·④ 특수 배제 사유)을 닫는다 —
   * 1세대1주택 비과세 판정 메뉴(`judgmentMenuFlags("one_house")`). 그 route는 중과 엔진을 부르지 않으므로 입력해도 판정에 닿지 않는데
   * 같은 조문을 나열한 ⑥ 주택 수 제외와 혼동된다(S14a-9). 다주택 중과 판정 메뉴는 판정 메뉴이지만 이 칸을 연다 — 그래서
   * 「판정 메뉴인가」가 아니라 이 축만 말하는 prop이다(P0 · 종전 이름 `judgmentMenu`). 계산기는 넘기지 않아 동작 불변이다.
   */
  hideSurchargeInputs?: boolean;
  /**
   * 「같은 날 양도 · 양도 순서」(소득세법 시행령 §154⑨) 칸을 연다 — 양도 대상이 §89①3호 주택(`isOneHouseExemptionAsset`)일 때 호출부가 넘긴다.
   * 입주권 양도(§89①4호)에는 이 순서 규정이 닿지 않아 열지 않는다.
   */
  sameDayEnabled?: boolean;
  /**
   * ⑦ 「재고주택」 칸을 연다 — `inventoryHouseApplies(양도 자산 종류)`(조합원입주권 양도에는 닫는다). ④ 전송·거울 leaf와 같은 술어를 호출부가 넘긴다.
   * 중과 안내 문구는 `hideSurchargeInputs`로 갈린다(1세대1주택 판정 메뉴는 중과를 판정하지 않는다).
   */
  inventoryEnabled?: boolean;
  /**
   * 이 행에 신규 주택 **취득 경위** 질문을 연다(§155① — 양도 주택보다 나중에 취득한 행 · 결정 #43). 호출부가
   * `newHouseOriginQuestionVisible`로 정한다 — 두 화면 모두 같은 술어다.
   */
  newHouseOriginEnabled?: boolean;
  /** SR1225-44 (결정 17) — 세컨드홈 비교 전용 칸을 여는가(`secondHomeCompareQuestionOpen` — ④와 같은 술어). 경위 질문이 닫힌 행에만 열린다. */
  secondHomeCompareEnabled?: boolean;
  /**
   * 조특법 §71의2① 인구감소지역주택 질문을 연다(결정 #42) — 판정 메뉴는 주택·입주권 양도 모두, 계산기는 주택·재개발 완공 아파트 양도만
   * (입주권 양도의 계산기 적용은 S11-1 결정을 따른다). 후보 행(취득일 창 + 인구감소지역)에만 그린다.
   */
  popDeclineEnabled?: boolean;
  /** 양도(종전) 주택 취득일 — §71의2 「양도 주택을 권리로 받았는가」 질문의 노출 게이트 */
  sellingAcquisitionDate?: string;
  /** 다른 행에 이미 §155⑧ 표시가 있으면 그 행 번호(1부터) — ⑤ 카드가 「한 채만」을 알린다(⑧·⑫와 같은 축) */
  otherUocRowNumber?: number;
}

// ============================================================
// 섹션 ② 상속 (amber)
// ============================================================

function InheritanceSection({ house, onUpdate, householdGiftEnabled }: Props) {
  return (
    <ToneCard tone="amber" sectionNum="②" bodyClassName="space-y-2.5" title="상속 정보">

      {/* 상속주택 여부 토글 */}
      <ToggleCard
        variant="card"
        tone="amber"
        checked={house.isInherited}
        onCheckedChange={(v) => {
          // 상속 OFF 시 하위 필드 초기화 (onChange 직접 set — useEffect 미러링 금지)
          onUpdate({
            isInherited: v,
            inheritedDate: v ? house.inheritedDate : undefined,
            isCoInherited: v ? house.isCoInherited : undefined,
            isLargestCoInheritedShareholder: v ? house.isLargestCoInheritedShareholder : undefined,
            decedentSameHouseholdAtInheritance: v
              ? house.decedentSameHouseholdAtInheritance
              : undefined,
            decedentHouseholdUnknown: v ? house.decedentHouseholdUnknown : undefined,
            decedentHouseholdSeparate: v ? house.decedentHouseholdSeparate : undefined,
            parentalCareMergeInheritedHouse: v ? house.parentalCareMergeInheritedHouse : undefined,
            reInheritedFromSeparateHousehold: v ? house.reInheritedFromSeparateHousehold : undefined,
            isRankingDisqualifiedInheritedHouse: v
              ? house.isRankingDisqualifiedInheritedHouse
              : undefined,
            inheritedGiftedToHouseholdMember: v ? house.inheritedGiftedToHouseholdMember : undefined,
            nonHeirBequest: v ? house.nonHeirBequest : undefined,
          });
        }}
        title="상속주택"
        description="피상속인으로부터 상속받은 주택 (소령 §167의3①7호 — 상속개시일부터 5년 이내면 중과 대상에서 제외 · 주택 수에는 산입)"
      >
        {/* ON 시만 상속개시일 노출 */}
        <div className="space-y-1 pt-1">
          <label className="block text-caption text-muted-foreground font-medium">상속개시일</label>
          <DateInput
            value={house.inheritedDate ?? ""}
            onChange={(v) => onUpdate({ inheritedDate: v || undefined })}
          />
          <p className="text-caption text-muted-foreground">
            상속 후 5년 이내이면 중과 대상에서만 제외되고 주택 수에는 산입됩니다. 비과세 판정의 상속주택 특례(소득세법
            시행령 §155②)에는 이 5년 기간 제한이 없습니다.
          </p>
        </div>

        {/* §155⑲ — 협의분할 등기 전 법정상속분 의제 + 등기 후 추가 신고·납부(G5-9). 선언 칸(③) 앞에서 보이도록 카드 밖에 둔다 */}
        <p className="pt-2 text-caption text-muted-foreground" data-testid="house-entry-155-19-notice">
          {CO_INHERITED_155_19_NOTICE}
        </p>

        {/* §155③ 공동상속주택 (2-A2) — 일반주택 양도 시 소수지분은 주택 수 제외 */}
        <div className="pt-2">
          <ToggleCard
            variant="card"
            tone="amber"
            checked={house.isCoInherited ?? false}
            onCheckedChange={(v) =>
              onUpdate({
                isCoInherited: v,
                isLargestCoInheritedShareholder: v
                  ? house.isLargestCoInheritedShareholder
                  : undefined,
              })
            }
            title="공동상속주택"
            description="상속인이 2인 이상 공동으로 상속받은 주택인 경우 (소령 §155③)"
          >
            <div className="space-y-1 pt-1">
              <ToggleCard
                variant="chip"
                tone="amber"
                checked={house.isLargestCoInheritedShareholder ?? false}
                onCheckedChange={(v) => onUpdate({ isLargestCoInheritedShareholder: v })}
                title="본인이 최대지분 상속인"
                description="지분이 가장 큰 상속인만 해당 주택 소유로 봅니다. 지분이 같으면 그 주택 거주자, 그다음 최연장자. (§155③ 단서)"
              />
              <p className="text-caption text-muted-foreground">
                일반주택을 양도할 때 최대지분 상속인은 그 주택을 소유한 것으로 보아 주택 수에 산입하되, 상속주택 특례
                요건(소령 §155② — 동일세대 단서·상속개시 당시 보유·2년 내 증여·순위)을 갖추면 단독상속주택과 같이 주택
                수에서 제외됩니다. 소수지분이면 §155③으로 주택 수에서 제외됩니다. 최대지분 판정 기준일은
                상속개시일입니다.
              </p>
            </div>
          </ToggleCard>
        </div>

        {/*
          피상속인 세대 — 한 칸의 3상태(#42-2). §155② 단서(동일세대 상속은 특례 배제)와 조특법 §71의2①(인구감소지역주택은 별도세대로부터
          상속받은 경우만)이 **같은 답**을 쓴다. 종전 토글은 미답과 「동일세대 아님」을 구별하지 못해 답하지 않아도 특례가 적용됐다.
        */}
        <div className="pt-2 space-y-2" data-testid="house-row-decedent-household-block">
          <label className="block text-sm font-medium">상속개시 당시 피상속인과 같은 세대였습니까</label>
          <RadioCardGroup
            name={`decedentHousehold-${house.id}`}
            data-testid="house-row-decedent-household"
            tone="amber"
            layout="inline"
            options={[
              { value: "separate", label: "별도세대", testId: "house-row-decedent-household-separate" },
              { value: "same", label: "동일세대", testId: "house-row-decedent-household-same" },
              { value: "unknown", label: "모름", testId: "house-row-decedent-household-unknown" },
            ]}
            value={decedentHouseholdAnswer(house) ?? ""}
            onChange={(v) => onUpdate(decedentHouseholdPatch(v as DecedentHousehold, house))}
          />
          <p className="text-caption text-muted-foreground" data-testid="house-row-decedent-household-hint">
            이 답은 상속주택 특례(소득세법 시행령 §155② 단서 — 동일세대에서 상속받으면 주택 수 제외가 원칙적으로 배제됩니다)와,
            인구감소지역주택이면 조세특례제한법 §71의2①(별도세대로부터 상속받은 경우만 적용)에 함께 쓰입니다.
            모르거나 답하지 않으면 두 규정 모두 적용하지 않고 확인 필요로 알립니다.
          </p>
          {/* 표시 없는 낡은 false — 사용자가 고른 별도세대와 구별되지 않아 답으로 읽지 않는다(`decedent-household` leaf). 왜 비어 있는지 밝힌다. */}
          {house.decedentSameHouseholdAtInheritance === false && decedentHouseholdAnswer(house) === undefined && (
            <p className="text-caption text-muted-foreground" data-testid="house-row-decedent-household-legacy-note">
              이전에 저장된 입력에 별도세대로 남아 있던 값은 직접 고른 답인지 알 수 없어 답으로 인정하지 않습니다. 위에서 다시 골라 주세요.
            </p>
          )}
          {decedentHouseholdAnswer(house) === "same" && (
            <div className="space-y-1">
              <ToggleCard
                variant="chip"
                tone="amber"
                checked={house.parentalCareMergeInheritedHouse ?? false}
                onCheckedChange={(v) => onUpdate({ parentalCareMergeInheritedHouse: v })}
                title="동거봉양 합가 + 합가 전 피상속인 보유 주택"
                description="60세 이상 직계존속 동거봉양을 위해 세대를 합쳐 2주택이 된 경우로서, 합치기 이전부터 피상속인이 보유하던 주택이면 특례가 적용됩니다. (§155② 단서 예외)"
              />
              <ToggleCard
                variant="chip"
                tone="amber"
                data-testid="house-row-reinherited-from-separate-household"
                checked={house.reInheritedFromSeparateHousehold ?? false}
                onCheckedChange={(v) => onUpdate({ reInheritedFromSeparateHousehold: v || undefined })}
                title="별도세대에서 받은 상속주택을 다시 상속"
                description="피상속인이 별도세대로부터 상속받은 주택을, 피상속인이 사망해 동일세대원인 본인이 다시 상속받은 경우입니다. 상속주택 지위를 이어받습니다."
              />
              <p className="text-caption text-muted-foreground">
                동거봉양 합가 전 보유분이면 주택 수에서 제외되고, 그 외 동일세대 상속은 제외되지
                않습니다.
              </p>
            </div>
          )}
        </div>

        {/* 수유자 — 1주택 상속 특례에서 상속주택으로 보지 않는다(부동산거래관리과-307 · 계획서 nbl-bequest-non-heir.plan.md §4-4) */}
        <div className="pt-2">
          <ToggleCard
            variant="card"
            tone="amber"
            data-testid="house-row-non-heir-bequest"
            checked={house.nonHeirBequest ?? false}
            onCheckedChange={(v) => onUpdate({ nonHeirBequest: v || undefined })}
            title="상속인이 아닌 사람이 유증·사인증여로 받음"
            description="민법상 상속인(선순위·대습상속인 포함)이 아닌 사람이 유언이나 사인증여로 받은 주택이면 켜세요. 1세대1주택 비과세 판정에서 상속주택으로 보지 않습니다(부동산거래관리과-307). 상속인이 유증·사인증여로 받은 주택은 상속주택이므로 켜지 않습니다."
          >
            <p className="text-caption text-muted-foreground pt-1">
              다주택 중과 판정에는 반영하지 않습니다.
            </p>
          </ToggleCard>
        </div>

        {/* §155②1~4호 순위 — 피상속인 2주택↑ 중 순위 부적격 */}
        <div className="pt-2">
          <ToggleCard
            variant="card"
            tone="amber"
            checked={house.isRankingDisqualifiedInheritedHouse ?? false}
            onCheckedChange={(v) => onUpdate({ isRankingDisqualifiedInheritedHouse: v })}
            title="피상속인 2주택 이상 — 순위상 상속주택 아님"
            description="피상속인이 상속개시 당시 2채 이상 보유했고, 이 주택이 순위(소유기간→거주기간→상속개시 당시 거주→기준시가)상 상속주택(1주택)이 아니면 특례에서 제외됩니다. (소령 §155②1~4호)"
          >
            <p className="text-caption text-muted-foreground pt-1">
              순위상 상속주택이 아니면 일반주택 양도 시 주택 수에서 제외되지 않습니다.
            </p>
          </ToggleCard>
        </div>

        {/* P4 양론 C1 — 판정 메뉴 전용. 판정은 상속주택 그대로 두고, 반대 해석의 결론을 쟁점 카드로 함께 보여 준다. */}
        {householdGiftEnabled && (
          <div className="pt-2">
            <ToggleCard
              variant="chip"
              tone="amber"
              data-testid="house-row-inherited-gifted-to-household-member"
              checked={house.inheritedGiftedToHouseholdMember ?? false}
              onCheckedChange={(v) => onUpdate({ inheritedGiftedToHouseholdMember: v || undefined })}
              title="이 상속주택(또는 지분)을 동일세대원에게 증여"
              description="상속받은 뒤 배우자 등 같은 세대원에게 이 주택이나 그 지분을 증여한 경우입니다. 상속주택으로 볼지 해석이 갈려 판정 결과에 두 입장의 결론을 함께 보여 줍니다."
            />
          </div>
        )}
      </ToggleCard>
    </ToneCard>
  );
}

// ============================================================
// 섹션 ③ 장기임대 (violet)
// ============================================================

function LongTermRentalSection({
  house,
  onUpdate,
  aptDeadlineExtensionEnabled,
  transferDate,
}: Pick<Props, "house" | "onUpdate" | "transferDate"> & { aptDeadlineExtensionEnabled?: boolean }) {
  return (
    <ToneCard tone="violet" sectionNum="③" bodyClassName="space-y-2.5" title="장기임대 정보">

      {/* 장기임대 여부 토글 */}
      <ToggleCard
        variant="card"
        tone="violet"
        checked={house.isLongTermRental}
        onCheckedChange={(v) => {
          // 장기임대 OFF 시 관련 필드 초기화 (onChange 직접 set)
          onUpdate({
            isLongTermRental: v,
            isRegisteredRental: v ? house.isRegisteredRental : undefined,
            rentalRegistrationDate: v ? house.rentalRegistrationDate : undefined,
            rentalRegisteredDate: v ? house.rentalRegisteredDate : undefined,
            businessRegistrationDate: v ? house.businessRegistrationDate : undefined,
            // 임대개시일·종료일은 §167의3①3호와 같은 칸 — 3호가 켜져 있으면 지우지 않는다. 상속 합산은 2호 전용.
            rentalStartDate: v || house.isTaxIncentiveRental ? house.rentalStartDate : undefined,
            rentalEndDate: v || house.isTaxIncentiveRental ? house.rentalEndDate : undefined,
            isInheritedRental: v ? house.isInheritedRental : undefined,
            decedentRentalMonths: v ? house.decedentRentalMonths : undefined,
            rentalCancelledDate: v ? house.rentalCancelledDate : undefined,
            rentalCancellationReason: v ? house.rentalCancellationReason : undefined,
            rentalGiftDonorHousehold: v ? house.rentalGiftDonorHousehold : undefined,
          });
        }}
        title="장기임대 등록주택"
        description="임대사업자 등록 장기임대주택 — 요건 충족 시 중과 대상에서 제외 (소령 §167의3①2호 · 주택 수에는 산입)"
      >
        {/* ON 시 세부 입력 노출 */}
        <div className="space-y-3 pt-1">
          {/* 등록임대사업자 여부 */}
          <ToggleCard
            variant="card"
            tone="violet"
            checked={house.isRegisteredRental ?? false}
            onCheckedChange={(v) => {
              onUpdate({
                isRegisteredRental: v,
                rentalRegistrationDate: v ? house.rentalRegistrationDate : undefined,
                rentalRegisteredDate: v ? house.rentalRegisteredDate : undefined,
                businessRegistrationDate: v ? house.businessRegistrationDate : undefined,
              });
            }}
            title="임대사업자 정식 등록"
            description="시·군·구청에 임대사업자 등록 완료 여부 (민간임대주택법)"
          >
            <div className="space-y-2 pt-1">
              <div className="space-y-1">
                <label className="block text-caption text-muted-foreground font-medium">임대사업자 등록 신청일</label>
                <DateInput
                  value={house.rentalRegistrationDate ?? ""}
                  onChange={(v) =>
                    onUpdate({
                      rentalRegistrationDate: v || undefined,
                      rentalRegisteredDate:
                        registeredDateAfterApplicationChange(house.rentalRegistrationDate, house.rentalRegisteredDate, v) || undefined,
                    })
                  }
                />
                <p className="text-caption text-muted-foreground">{REREGISTERED_AFTER_AUTO_CANCEL_HINT}</p>
              </div>
              <div className="space-y-1">
                <label className="block text-caption text-muted-foreground font-medium">임대사업자 등록일</label>
                <DateInput
                  data-testid="house-rental-registered-date"
                  value={house.rentalRegisteredDate ?? ""}
                  onChange={(v) => onUpdate({ rentalRegisteredDate: v || undefined })}
                />
                <p className="text-caption text-muted-foreground">{REGISTERED_DATE_HINT}</p>
              </div>
              <div className="space-y-1">
                <label className="block text-caption text-muted-foreground font-medium">사업자 등록일</label>
                <DateInput
                  value={house.businessRegistrationDate ?? ""}
                  onChange={(v) => onUpdate({ businessRegistrationDate: v || undefined })}
                />
              </div>
            </div>
          </ToggleCard>

          {/* 임대기간 — 임대개시일·종료일로 엔진이 계산(소령 §167의3③ 등록일 기산 · 연수 칸 없음) */}
          <RentalPeriodDatesFields
            value={house}
            onPatch={onUpdate}
            variant="long_term"
            testIdPrefix={`house-${house.id}-rental`}
          />

          {/* 임대사업자 말소일 (optional) */}
          <div className="space-y-1">
            <label className="block text-caption text-muted-foreground font-medium">
              임대사업자 말소일{" "}
              <span className="text-muted-foreground font-normal">(양도 전 말소 시 입력)</span>
            </label>
            <DateInput
              value={house.rentalCancelledDate ?? ""}
              onChange={(v) => onUpdate({ rentalCancelledDate: v || undefined })}
            />
            <p className="text-caption text-muted-foreground">
              양도일 이전 말소된 경우 임대 배제 특례가 해제될 수 있습니다.
            </p>
          </div>
          {house.rentalCancelledDate && (
            <RentalCancellationReasonField
              testIdPrefix={`house-rental-cancel-reason-${house.id}`}
              value={house.rentalCancellationReason}
              onChange={(v) => onUpdate({ rentalCancellationReason: v })}
            />
          )}
          <RentalGiftDonorHouseholdField
            decl={house}
            testIdPrefix={`house-rental-gift-donor-${house.id}`}
            onChange={(v) => onUpdate({ rentalGiftDonorHousehold: v })}
          />

          {/*
            🔴 9유형 매트릭스는 「임대사업자 정식 등록」 토글 **밖**의 형제다(R20).
               엔진 `isLongTermRentalHousingExempt`는 `rentalType`이 있어도
               `hasRentalBasicRegistration`(등록 플래그 + 임대등록일 + 사업자등록일)이
               false면 **중과배제를 침묵 미적용**한다. 요건을 다 채워도 아무 말이 없었다.
               ⇒ 배치는 그대로 두고(등록 여부와 무관하게 유형은 고를 수 있어야 한다)
                 **미충족 사실과 빠진 항목을 밝힌다**.
          */}
          {!hasRentalBasicRegistration(
            house.isRegisteredRental,
            house.rentalRegistrationDate,
            house.businessRegistrationDate,
          ) && (
            <p
              className="rounded-md border border-amber-200 bg-amber-50/60 px-3 py-2 text-caption text-amber-900 dark:text-amber-200 dark:bg-amber-950/40"
              data-testid="rental-registration-incomplete-warning"
            >
              위 <strong>「임대사업자 정식 등록」</strong>이 완료되지 않아, 아래 유형을 모두
              채워도 <strong>중과 배제가 적용되지 않습니다</strong>. 등록 토글을 켜고
              임대사업자 등록 신청일·사업자 등록일을 입력하세요.
            </p>
          )}
          {/* 9유형(가~자목) 매트릭스 — 유형 선택 시 유형별 요건 정밀 판정 */}
          <HouseEntryRentalTypeSection
            house={house}
            idPrefix={house.id}
            onUpdate={onUpdate}
            aptDeadlineExtensionEnabled={aptDeadlineExtensionEnabled}
            urbanLifeHousingQuestionEnabled
            rosterTaxIncentiveSent={aptDeadlineExtensionEnabled === true /* 호출부가 3호 칸 노출 여부(taxIncentiveRentalEnabled)를 넘긴다 */}
            rentalTypeRequired={aptDeadlineExtensionEnabled === true /* SR1225-12 — 같은 깃발이 중과를 계산하는 화면을 가른다 */}
            transferDate={transferDate}
          />
        </div>
      </ToggleCard>
    </ToneCard>
  );
}

// ============================================================
// 메인 에디터 (3섹션 조합)
// ============================================================

export function HouseEntryEditor({
  house,
  onUpdate,
  spouseHoldingRole,
  transferDate,
  mergeContext,
  countExclusionEnabled = false,
  oneHouseFactsEnabled = true,
  taxIncentiveRentalEnabled = false,
  householdGiftEnabled = false,
  hideSurchargeInputs = false,
  sameDayEnabled = false,
  inventoryEnabled = false,
  newHouseOriginEnabled = false,
  secondHomeCompareEnabled = false,
  popDeclineEnabled = false,
  sellingAcquisitionDate,
  otherUocRowNumber,
}: Props) {
  // §71의2 블록 노출 — 같은 필드(`acquisitionOfficialPrice`)를 받는 ④ 세컨드홈 칸이 이 값으로 숨는다(MHS2612-MS-06).
  const popDeclineBlockShown = popDeclineEnabled && popDeclineRowCandidate(house);
  return (
    <div className="space-y-3">
      <HouseEntryBasicInfoSection
        house={house}
        onUpdate={onUpdate}
        transferDate={transferDate}
        taxIncentiveRentalEnabled={taxIncentiveRentalEnabled}
        hideSurchargeInputs={hideSurchargeInputs}
      />
      {/* ①과 같은 양도 시점 축 — 이 주택이 현재 양도 주택과 같은 날 양도되는가(§154⑨). 켜지 않으면 일반 보유 주택이다. */}
      {sameDayEnabled && <HouseEntrySameDaySection house={house} onUpdate={onUpdate} />}
      {/* 취득일(①) 바로 다음 — 신규 주택 취득 경위(분양권·입주권 유래)가 §155① 선후를 가른다(결정 #43). */}
      {newHouseOriginEnabled && <HouseEntryNewHouseOriginBlock house={house} onUpdate={onUpdate} />}
      {/* 같은 자리 — §155① 경위 질문이 닫힌 행의 세컨드홈 비교 전용 칸(SR1225-44 · 결정 17). 두 칸은 함께 열리지 않는다. */}
      {secondHomeCompareEnabled && <HouseEntrySecondHomeCompareBlock house={house} onUpdate={onUpdate} />}
      {/* 취득일(①) 바로 다음 — 합가 후 취득 여부가 그 날짜로 갈린다. */}
      {mergeContext && (
        <HouseEntryMergeOriginBlock house={house} onUpdate={onUpdate} context={mergeContext} />
      )}
      {/* 합가 전 보유자(§155⑤)와 **다른 사실**이라 바로 뒤에 따로 묻는다 — §167의3⑨ 「양도일 현재 배우자 보유」(결정 #47) */}
      {spouseHoldingRole && (
        <SpouseHoldingQuestion
          idPrefix={house.id}
          role={spouseHoldingRole}
          value={spouseHoldingDisplayValue(house, spouseHoldingRole)}
          onChange={(spouseHeldAtTransfer) => onUpdate({ spouseHeldAtTransfer })}
        />
      )}
      <InheritanceSection house={house} onUpdate={onUpdate} householdGiftEnabled={householdGiftEnabled} />
      {/* ⑪ 연장 사실은 3호 칩과 같은 축(중과) — 계산기와 중과 판정 메뉴가 연다(`judgment-menu-flags.ts`) — MHS2612-MS-61 */}
      <LongTermRentalSection house={house} onUpdate={onUpdate} aptDeadlineExtensionEnabled={taxIncentiveRentalEnabled} transferDate={transferDate} />
      {/* ④ 중과 배제 사유 — 1세대1주택 판정 메뉴는 담긴 값이 있는 행에서만 연다(MHS2612-MS-61)(꺼서 비울 길을 남긴다 · house-entry-judgment-scope.ts) */}
      {houseEntrySpecialExclusionVisible(house, hideSurchargeInputs) && (
        <HouseEntrySpecialExclusionSection house={house} onUpdate={onUpdate} popDeclineBlockShown={popDeclineBlockShown} />
      )}
      {/* ⑤ 비과세 축 — ④(중과 배제)와 **요건이 다르므로** 카드를 가른다(D-6). */}
      {oneHouseFactsEnabled ? (
        <HouseEntryOneHouseFactsSection house={house} onUpdate={onUpdate} otherUocRowNumber={otherUocRowNumber} transferDate={transferDate} />
      ) : (
        <div data-testid="house-row-one-house-facts-right-sale-note">
          <ToneCard tone="slate" sectionNum="⑤" title="1세대1주택 비과세 특례 사실 (§155)">
            <p className="text-xs text-muted-foreground leading-relaxed">
              조합원입주권을 양도할 때는 이 주택의 §155 특례 사실(국가유산·농어촌·수도권 밖 부득이 주택)을 적용하지 않습니다 — 그 특례는
              다른 주택(일반주택)을 양도할 때만 적용됩니다(국세청 서면-2015-부동산-1685 · 법규과-599). 입력해 둔 값은 판정에 쓰지 않습니다.
            </p>
          </ToneCard>
        </div>
      )}
      {/* ⑥ 조특법 소유주택 의제 — ⑤(소령 §155)와 근거 법률·요건이 다르다 */}
      {countExclusionEnabled && (
        <HouseEntryCountExclusionSection house={house} onUpdate={onUpdate} transferDate={transferDate} />
      )}
      {/* ⑦ 재고주택 — 비과세 판정 주택 수에서만 빼는 표지(중과 주택 수 불변). ⑥과 같이 「주택 수 제외」 계열이라 바로 뒤에 둔다. */}
      {inventoryEnabled && <HouseEntryInventorySection house={house} onUpdate={onUpdate} hideSurchargeInputs={hideSurchargeInputs} />}
      {/* ⑥′ 조특법 §71의2① 인구감소지역주택 — 선언이 아니라 명부에서 도출하는 의제라 토글 없이 과거 사실만 받는다(결정 #42) */}
      {popDeclineBlockShown && (
        <HouseEntryPopDeclineBlock house={house} onUpdate={onUpdate} sellingAcquisitionDate={sellingAcquisitionDate} />
      )}
    </div>
  );
}
