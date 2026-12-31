"use client";

/**
 * HouseEntryBasicInfoSection — 다른 보유 주택 편집 모달 ① 기본 정보(sky)
 * 소재지(주소 검색)·지역 구분·취득일·준공일·전용면적·취득가액·공시가격·특례 칩.
 *
 * `HouseEntryEditor.tsx`에서 옮겼다(800줄 정책 — 기회주의적 분리). 정책은 그 파일 머리 주석과 같다.
 */

import { useRef, useState } from "react";
import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { AddressSearch, type AddressValue } from "@/components/ui/address-search";
import type { UnitPriceStatus } from "@/components/ui/address-search";
import { HousePriceYearLookup } from "@/components/calc/transfer/HousePriceYearLookup";
import { resolveLookupYear } from "@/components/calc/transfer/HousePriceYearLookup";
import type { AddressPriceFill } from "@/components/calc/transfer/HousePriceYearLookup";
import { buildHouseAddressPatch } from "@/lib/calc/house-region";
import { HOUSE_REGION_LABEL } from "@/lib/calc/house-region";
import { HOUSE_REGION_MANUAL_HINT } from "@/lib/calc/house-region";
import { TaxIncentiveRentalFields } from "@/components/calc/transfer/TaxIncentiveRentalFields";
import { DesignatedDistrictQuestion } from "@/components/calc/transfer/DesignatedDistrictQuestion";
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";

interface Props {
  house: HouseEntry;
  onUpdate: (patch: Partial<HouseEntry>) => void;
  /** 양도일 — 공시가격 조회 기준연도 기본값(§167의3①1호 기준시가는 **양도 당시**) */
  transferDate?: string;
  /** 「특례 구분」에 §167의3①3호 감면대상장기임대주택 칩을 연다 — 계산기 전용(`HouseEntryEditor` Props 주석) */
  taxIncentiveRentalEnabled?: boolean;
  /** 중과 전용 입력을 닫는다 — 1세대1주택 비과세 판정 메뉴(`HouseEntryEditor` Props 주석) */
  hideSurchargeInputs?: boolean;
}

export function HouseEntryBasicInfoSection({
  house,
  onUpdate,
  transferDate,
  taxIncentiveRentalEnabled,
  hideSurchargeInputs,
}: Props) {
  /**
   * 소재지 호 선택이 이번 모달에서 채운 공시가격(연도·실제 공시일) — 공시가격 위젯이 연도 칸·경고를 그 값으로 맞춘다.
   * 칸 값이 바뀌면(직접 수정·위젯 조회) 위젯이 맞춰 보지 않는다. 모달을 다시 열면 사라진다(저장 연도 = 위젯 수동 — 위젯과 같은 한계).
   * `n`은 호 선택 공시가격 발화(비움 포함)마다 올려 위젯을 새로 그린다 — 직전의 수동 연도·조회 기록이 남지 않게.
   */
  const [addressFill, setAddressFill] = useState<{ n: number; fill: AddressPriceFill | null }>({ n: 0, fill: null });
  /** 소재지 호 선택 공시가격 조회 상태 — 칸이 빈 이유 안내용(그때의 양도일과 같을 때만 보인다 · store에 쓰지 않는다) */
  const [priceStatus, setPriceStatus] = useState<{ status: UnitPriceStatus; td: string } | null>(null);
  /**
   * 호 선택 공시가격 조회를 기다리는 중인가 — 그 사이 공시가격 칸을 직접 고치거나 위젯으로 조회하면 내린다. 내려가 있으면
   * 늦게 온 가격 발화를 받지 않는다(사용자가 넣은 값을 덮지 않게). `onChange` 클로저는 선택 시점의 `house`를 들고 있어 ref로 본다.
   */
  const awaitingPriceRef = useRef(false);
  const td = transferDate ?? "";
  const shownPriceStatus =
    priceStatus && priceStatus.td === td && house.addressHo && !house.officialPrice ? priceStatus.status : null;
  return (
    <ToneCard tone="sky" sectionNum="①" bodyClassName="space-y-2.5" title="기본 정보">

      {/* 소재지 — Vworld 주소검색 → regionCode·지역구분 자동파생 + (공동주택 동/호 선택 시) 공시가격·전유면적 자동조회 */}
      <div className="space-y-1">
        <label className="block text-caption text-muted-foreground font-medium">소재지</label>
        <AddressSearch
          value={
            {
              road: house.addressRoad ?? "",
              jibun: house.addressJibun ?? "",
              building: house.buildingName ?? "",
              detail: house.addressDetail ?? "",
              lng: house.longitude ?? "",
              lat: house.latitude ?? "",
              // 동·호를 함께 넘긴다 — 빠지면 상세주소 입력이 `buildHouseAddressPatch`의 `v.dong ?? ""`로 고른 동·호를 지워
              //   연도별 공시가격 조회가 다른 세대 가격을 채웠다(계획서 address-dongho-other-calcs-and-multi-gate.plan.md R1)
              dong: house.addressDong || undefined,
              ho: house.addressHo || undefined,
            } satisfies AddressValue
          }
          // §167의3①1호 기준시가는 「양도 당시」(영 §164③ 직전 기준시가) — 호 선택 공시가격을 위젯과 같은 연도 규칙으로 채운다.
          // 양도일이 없으면 채우지 않는다 — 맞는 연도를 정할 수 없고 빈 값은 ⑧이 막는다(구현 판단 · 결정 (나) 후속).
          unitPriceAsOf={/^\d{4}-\d{2}-\d{2}$/.test(td) ? { year: resolveLookupYear(td), referenceDate: td } : null}
          onUnitPriceStatus={(status) => {
            // 조회가 끝났는데 그 사이 칸을 직접 고쳤다 — 안내를 띄우지 않는다
            if ((status === "found" || status === "missing") && !awaitingPriceRef.current) return;
            awaitingPriceRef.current = status === "pending";
            setPriceStatus({ status, td });
          }}
          onChange={(v) => {
            // 조회 뒤의 가격 발화인데 기다리는 사이 칸을 직접 고쳤다(입력·위젯 조회) — 사용자 값을 덮지 않는다
            if (v.standardPrice != null && !awaitingPriceRef.current) return;
            onUpdate(buildHouseAddressPatch(v, house.regionCode));
            if (v.standardPriceYear !== undefined) {
              const fill =
                v.standardPrice != null
                  ? { year: v.standardPriceYear, price: String(v.standardPrice), notice: v.standardPriceNotice ?? "", transferDate: td }
                  : null;
              setAddressFill((prev) => ({ n: prev.n + 1, fill }));
            }
          }}
        />
        <p className="text-micro text-muted-foreground">
          공동주택은 동/호 선택 시 양도일 현재 공시된 공시가격·전유면적이 자동 입력됩니다 (개별주택은 수동 입력).
        </p>
        {shownPriceStatus === "pending" && (
          <p className="text-caption text-muted-foreground">양도일 현재 공시가격을 조회하는 중입니다…</p>
        )}
        {shownPriceStatus === "missing" && (
          <p className="text-caption text-amber-700 dark:text-amber-300">
            양도일 현재 공시된 공시가격을 찾지 못했습니다 — 아래 공시가격 칸에서 연도를 골라 조회하거나 직접 입력하세요.
          </p>
        )}
        {shownPriceStatus === "no-ref" && (
          <p className="text-caption text-amber-700 dark:text-amber-300">
            양도일이 없어 공시가격을 채우지 않았습니다 — 양도일을 입력한 뒤 아래 공시가격 칸에서 조회하거나 직접 입력하세요.
          </p>
        )}
        <DesignatedDistrictQuestion
          regionCode={house.regionCode}
          value={house.inDesignatedDistrict}
          onChange={(inDesignatedDistrict) => onUpdate({ inDesignatedDistrict })}
          idSuffix={`house-${house.id}`}
        />
      </div>

      {/* 지역 구분 — 소재지 주소 입력 시 자동 판정(읽기전용), 미입력 시 수동 */}
      <div className="space-y-1">
        <label className="block text-caption text-muted-foreground font-medium">지역 구분</label>
        {house.regionCode ? (
          <ToneCard tone="rose" bodyClassName="" className="px-3 py-2">
            <span className="text-sm font-medium">
              {HOUSE_REGION_LABEL[house.region]}
            </span>
            <span className="ml-2 text-xs text-muted-foreground">소재지 주소에서 자동 판정</span>
          </ToneCard>
        ) : (
          <>
            <RadioCardGroup
              name={`house-region-${house.id}`}
              layout="inline"
              tone="rose"
              value={house.region}
              onChange={(v) => onUpdate({ region: v as "capital" | "non_capital" })}
              options={[
                { value: "capital", label: HOUSE_REGION_LABEL.capital },
                { value: "non_capital", label: HOUSE_REGION_LABEL.non_capital },
              ]}
            />
            <p className="text-caption text-muted-foreground">{HOUSE_REGION_MANUAL_HINT}</p>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-6">
        {/* 취득일 (행1: 취득일·준공일·전용면적 3열 — 판정 메뉴는 준공일이 없어 2열) */}
        <div className={`space-y-1 ${hideSurchargeInputs ? "sm:col-span-3" : "sm:col-span-2"}`}>
          <label className="block text-caption text-muted-foreground font-medium">취득일</label>
          <DateInput
            value={house.acquisitionDate}
            onChange={(v) => onUpdate({ acquisitionDate: v })}
          />
          {/* MHS2612-MS-24 — 상속 행의 12의2·12호 보유기간은 상속개시일부터 센다(영 §162①5호). 피상속인 취득일을 넣으면 보유가 길어져 결론이 뒤집힌다. */}
          {house.isInherited && (
            <p className="text-micro text-muted-foreground" data-testid="house-row-acq-inherited-hint">
              상속받은 주택은 상속개시일을 넣으세요(상속받은 입주권·분양권이 완공된 주택은 완공일). 피상속인 취득일이 아닙니다.
            </p>
          )}
        </div>

        {/* 준공일 (가목 소형신축 3호) — 중과 축이라 판정 메뉴에는 없다 */}
        {!hideSurchargeInputs && (
          <div className="space-y-1 sm:col-span-2">
            <label className="block text-caption text-muted-foreground font-medium">준공일</label>
            <DateInput
              value={house.completionDate ?? ""}
              onChange={(v) => onUpdate({ completionDate: v })}
            />
            <p className="text-micro text-muted-foreground">소형신축 특례 준공일 요건 (2024.1.10~2027.12.31)</p>
          </div>
        )}

        {/* 전용면적 */}
        <div className={`space-y-1 ${hideSurchargeInputs ? "sm:col-span-3" : "sm:col-span-2"}`}>
          <div className="flex items-center gap-2">
            <label className="text-caption text-muted-foreground font-medium">전용면적 (㎡)</label>
            {house.addressLookupFilled && (
              <span className="text-micro rounded-full bg-green-100 px-1.5 py-0.5 text-green-800 dark:bg-green-900/40 dark:text-green-300">
                조회값
              </span>
            )}
          </div>
          <DecimalInput
            value={house.exclusiveArea ?? ""}
            onChange={(v) => onUpdate({ exclusiveArea: v, addressLookupFilled: false })}
            placeholder="전용면적 ㎡"
          />
        </div>

        {/* 취득가액 (행2: 취득가액·공시가격 2열) — 라벨 text-caption 통일(공시가격과 정렬) */}
        <div className="space-y-1 sm:col-span-3">
          <label className="block text-caption text-muted-foreground font-medium">취득가액</label>
          <CurrencyInput
            label="취득가액"
            hideLabel
            value={house.acquisitionPrice ?? ""}
            onChange={(v) => onUpdate({ acquisitionPrice: v })}
            hint="소형신축·준공후미분양 특례 가액 기준 (원)"
          />
        </div>

        {/* 공시가격 (취득가액과 같은 행) — 기준연도 선택 + Vworld 재조회 */}
        {/* 소재지 호 선택이 값을 채우거나 비울 때마다 새로 그린다 — 직전 조회의 수동 연도·기록이 남지 않게(연도 칸 = 채운 연도) */}
        <HousePriceYearLookup
          key={addressFill.n}
          house={house}
          transferDate={transferDate}
          onUpdate={(patch) => {
            // 칸을 직접 고치거나 위젯으로 조회했다 — 주소 경로의 기다리던 조회는 이 값을 덮지 않는다(위 awaitingPriceRef)
            if ("officialPrice" in patch) {
              awaitingPriceRef.current = false;
              setPriceStatus(null);
            }
            onUpdate(patch);
          }}
          addressFill={addressFill.fill}
        />
      </div>

      {/* 특례 chip */}
      <div className="space-y-1">
        <label className="block text-caption text-muted-foreground font-medium">특례 구분</label>
        <div className="flex flex-wrap gap-2">
          <ToggleCard
            variant="chip"
            tone="sky"
            checked={house.isApartment}
            onCheckedChange={(v) => onUpdate({ isApartment: v })}
            title="아파트"
          />
          <ToggleCard
            variant="chip"
            tone="sky"
            checked={house.isOfficetel}
            onCheckedChange={(v) => onUpdate({ isOfficetel: v })}
            title="오피스텔"
          />
          {/* 5호는 중과 대상에서만 뺀다 — 판정 메뉴는 ⑥ 주택 수 제외가 이 사실의 입력 경로다(S14a-9) */}
          {!hideSurchargeInputs && (
            <ToggleCard
              variant="chip"
              tone="sky"
              checked={house.isUnsoldHousing}
              onCheckedChange={(v) => onUpdate({ isUnsoldHousing: v })}
              // F-11 — 소령 §167의3①5호(조특법 §77·§98의2·§98의3·§98의5~8·§99·§99의2·§99의3). 주택 수에는
              // 산입하고 중과 대상에서만 뺀다. 종전 「(미분양·신축)」은 §77을 빠뜨렸다.
              // SR1225-128 — §77은 2021.2.17. 시행본에서 5호에 들어왔다
              title="조특법 감면주택(5호)"
              description="조특법 §77(2021.2.17. 이후 양도분부터)·§98의2·§98의3·§98의5~§98의8·§99·§99의2·§99의3 감면 주택 (소령 §167의3①5호)"
            />
          )}
          {taxIncentiveRentalEnabled && (
            <ToggleCard
              variant="chip"
              tone="sky"
              checked={house.isTaxIncentiveRental ?? false}
              onCheckedChange={(v) =>
                // OFF 시 3호 전용 사실만 지운다. 임대기간은 2호와 같은 칸이라 2호가 켜져 있으면 남긴다.
                onUpdate(
                  v
                    ? { isTaxIncentiveRental: true }
                    : {
                        isTaxIncentiveRental: false,
                        isTaxIncentiveRentalPurchase: undefined,
                        taxIncentiveRentalRegistrationType: undefined,
                        // 도시형 생활주택 아파트는 2호 양도기한에도 쓰는 같은 칸 — 2호가 켜져 있으면 남긴다(임대기간과 같은 규칙)
                        isUrbanLifeHousingApartment: house.isLongTermRental ? house.isUrbanLifeHousingApartment : undefined,
                        taxIncentiveRentalAptDeadlineExtension: undefined,
                        rentalStartDate: house.isLongTermRental ? house.rentalStartDate : undefined,
                        rentalEndDate: house.isLongTermRental ? house.rentalEndDate : undefined,
                      },
                )
              }
              title="조특법 감면 임대주택(3호)"
              description="조특법 §97·§97의2·§98에 따라 양도소득세가 감면되는 임대주택으로서 5년 이상 임대한 국민주택 (소령 §167의3①3호)"
            />
          )}
          {!hideSurchargeInputs && (
            <ToggleCard
              variant="chip"
              tone="sky"
              checked={house.isUnsoldNewHouse ?? false}
              onCheckedChange={(v) => onUpdate({ isUnsoldNewHouse: v })}
              title="준공후미분양"
            />
          )}
        </div>
      </div>

      {/* §167의3①3호 — 임대기간·국민주택은 2호와 같은 칸, 아파트는 위 「아파트」 칩 */}
      {taxIncentiveRentalEnabled && house.isTaxIncentiveRental && (
        <TaxIncentiveRentalFields
          value={house}
          onPatch={onUpdate}
          idPrefix={house.id}
          isApartment={house.isApartment}
        />
      )}

      {/* #3-B1 신축·준공후미분양 특례 비차단 경고 — 특례 의도(준공후미분양 토글·준공일 입력)인데
          판정 필수필드(취득가액·전용면적) 미입력 시 침묵 미적용 안내 (소령 §167의3①12 가·나목) */}
      {!hideSurchargeInputs &&
        (house.isUnsoldNewHouse || !!house.completionDate) &&
        (!house.acquisitionPrice || !house.exclusiveArea) && (
          <p className="rounded border border-amber-200 bg-amber-50/70 px-2 py-1 text-caption text-amber-700 dark:text-amber-300 dark:bg-amber-950/40">
            신축·준공후미분양 특례 판정에는 취득가액·전용면적 입력이 필요합니다. 미입력 시 특례가 적용되지 않습니다.
          </p>
        )}

      {/* SR1225-41 (결정 Q-21 (다)) — 12호 가·나목 요건 중 화면이 묻지 않는 것(시행규칙 §82①·②). 양도 주택 칸과 같은 안내 */}
      {!hideSurchargeInputs && (house.isUnsoldNewHouse || !!house.completionDate) && (
        <p className="text-caption text-muted-foreground" data-testid={`house-small-new-house-rule-notice-${house.id}`}>
          {MULTI_HOUSE.SMALL_NEW_HOUSE_RULE_REQUIREMENTS}의 요건(사업주체·분양사업자(그로부터 공사대금으로 주택을 받은 시공자 포함)로부터 최초 매매계약, 그 전 입주 사실 없음, 준공 후 미분양주택 확인)은 이 화면에서 묻지 않습니다 — 갖췄는지 확인하세요
        </p>
      )}

    </ToneCard>
  );
}
