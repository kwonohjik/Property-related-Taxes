"use client";

/**
 * ① 기본정보 — 자산종류·겸용토글·소재지·입주권·자산명칭·면적·토지성격·공유 지분율.
 * (지분율은 2026-06-30에 ③ 취득정보로 나갔다가 2026-08-11에 사용자 확정으로 되돌아왔다 —
 *  지분 분할 모드의 「취득 지분율」만 ③에 남는다.)
 * CompanionAssetCard L175–472 JSX를 그대로 이동 (동작 변화 0).
 */
import { UNREGISTERED_EXCLUSION_HINT } from "@/lib/calc/unregistered-exclusion-hint";
import { Fragment } from "react";

import type {
  AssetForm,
  TransferFormData,
} from "@/lib/stores/calc-wizard-store";
import { cn } from "@/lib/utils";
import { DateInput } from "@/components/ui/date-input";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import {
  AddressSearch,
  type AddressValue,
} from "@/components/ui/address-search";
import {
  resolveSigunguCode,
  isReverseGeocodeError,
} from "@/lib/calc/vworld-reverse-geocode";
import { MixedUseToggleRow } from "../MixedUseSection";
import { NonHousingConversionToggleRow } from "../NonHousingConversionSection";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Button } from "@/components/ui/button";
import {
  AssetAreaSection,
  areaResetPatchForAssetKind,
} from "./AssetAreaSection";
import { redevSubjectPatchForAssetKind } from "./AssetAreaRedevelopment";
import { housingFlagResetPatchForAssetKind } from "./housing-flag-reset";
import { originAnswerResetPatchForAssetKind } from "./housing-flag-reset";
import { splitAcquisitionResetPatchForAssetKind } from "./housing-flag-reset";
import { parcelModeResetPatchForAssetKind } from "./housing-flag-reset";
import { genericScopeEntryClearPatch } from "@/lib/calc/transfer-generic-scope-entry";
import { addressUnitsResolvedPatch } from "@/lib/calc/phd-housing-term";
import { SuccessorRightTypeToggle } from "../SuccessorRightTypeToggle";
import { CompanionLandNatureBlock } from "../CompanionLandNatureBlock";
import { DesignatedDistrictQuestion } from "../DesignatedDistrictQuestion";
import { OwnershipRatioBlock, type AssetSplitMode } from "../OwnershipRatioInput";

const ASSET_KIND_OPTIONS = [
  { value: "housing", label: "주택" },
  {
    value: "commercial_building",
    label: "상업용건물·오피스텔",
    description: "기준시가 공시된 것",
  },
  {
    value: "general_building",
    label: "일반건물(토지+건물 일괄)",
    description: "취득가액 확인 불가 시 환산취득가 적용",
  },
  { value: "land", label: "단순토지(나대지,농지,임야)" },
  { value: "building", label: "건물(토지 제외)" },
  {
    value: "redevelopment_apt",
    label: "재개발/재건축 APT",
    description: "관리처분 인가일 분기로 3분할 양도차익 산정 (시행령 §166)",
  },
  { value: "right_to_move_in", label: "입주권" },
  { value: "presale_right", label: "분양권" },
] as const;


interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  /** 다건(일괄양도) 모드 — 자산 명칭 입력 노출 */
  isMultiBundled: boolean;
  /** 증환지 증가분 등 자산 자동 추가 콜백 */
  onAddAsset?: (patch: Partial<AssetForm>) => void;
  hasIncrementAsset?: boolean;
  /** 첫 자산(주 자산) 카드일 때만 양도일·신고일 입력란 노출 (폼-전역값) */
  showFormDates?: boolean;
  /** 폼-전역 양도일 */
  transferDate?: string;
  /** 폼-전역 신고일 */
  filingDate?: string;
  /** 신고기한 초과 여부 (Step1 산출) */
  filingOverdue?: boolean;
  /** 기한 경과 안내 뒷부분 — 가산세 상태대로 (Step1 산출) */
  filingOverdueNote?: string;
  /** 신고기한 문자열 (Step1 산출, 양도일 미입력 시 빈 문자열) */
  filingDeadline?: string;
  /** 폼-전역 패치 (양도일·신고일 write — handleFormChange 경유) */
  onFormChange?: (patch: Partial<TransferFormData>) => void;
  /** 첫 자산(index 0) 여부 — §95⑤ 용도변경 토글 노출 게이트 (거주분이 assets[0] 전용) */
  isFirst?: boolean;
  /**
   * 자산 분할 모드 — 「공유 지분율」 노출 게이트.
   * `"fractional"`이면 지분율은 ③ 취득정보 최상단에 「취득 지분율」로 뜨므로 여기서는 숨긴다.
   */
  splitMode?: AssetSplitMode;
  /** SR1225-28 — 함께 양도 주택부수토지 카드가 있다(재개발 완공 아파트도 정착면적·소재지 구분을 받는다) */
  hasAppurtenantCard?: boolean;
}

export function AssetSectionBasic({
  asset,
  onChange,
  isMultiBundled,
  onAddAsset,
  hasIncrementAsset,
  showFormDates,
  transferDate,
  filingDate,
  filingOverdue,
  filingOverdueNote,
  filingDeadline,
  onFormChange,
  isFirst,
  splitMode,
  hasAppurtenantCard,
}: Props) {
  return (
    <>
      {/* 양도일·신고일 — 폼-전역값. 첫 자산(주 자산)에만 입력란, 나머지는 공통 안내 */}
      {showFormDates ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FieldCard
            label="양도일"
            field="transferDate"
            required
            warning={
              filingOverdue
                ? `⚠ 신고기한(${filingDeadline})을 지났습니다${filingOverdueNote ? ` — ${filingOverdueNote}` : ""}`
                : undefined
            }
          >
            <DateInput
              value={transferDate ?? ""}
              onChange={(v) => onFormChange?.({ transferDate: v })}
              data-testid="transfer-date"
            />
          </FieldCard>
          <FieldCard label="신고일" field="filingDate">
            <DateInput
              value={filingDate ?? ""}
              onChange={(v) => onFormChange?.({ filingDate: v })}
              data-testid="filing-date"
            />
          </FieldCard>
        </div>
      ) : (
        <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          양도일·신고일은 주 자산(자산 1)과 공통입니다.
        </p>
      )}

      {/* 자산 종류 */}
      <div className="space-y-1.5" data-field="assetKind">
        <label className="block text-sm font-medium">자산 종류</label>
        <div className="flex gap-2 flex-wrap">
          {ASSET_KIND_OPTIONS.map((opt) => (
            <Fragment key={opt.value}>
              {opt.value === "redevelopment_apt" && (
                <div className="basis-full" />
              )}
              <button
                type="button"
                onClick={() => {
                  const next: Partial<AssetForm> = {
                    assetKind: opt.value,
                    ...areaResetPatchForAssetKind(asset, opt.value),
                    ...redevSubjectPatchForAssetKind(opt.value),
                    // 🔴 주택 전용 플래그(겸용·용도변경)도 함께 비운다 — 두 토글은 아래
                    //    `assetKind === "housing"` 게이트 안에만 있어 전환 즉시 끄는 수단이
                    //    사라지는데, ⑧은 자산 종류를 보지 않아 칸 없는 입력을 요구했다.
                    ...housingFlagResetPatchForAssetKind(opt.value),
                    // 취득 경위 답은 주택·재개발 APT가 한 필드를 나눠 쓴다 — 전환하면 상대 화면에 고르지 않은 답이 남는다(104-0-9).
                    ...originAnswerResetPatchForAssetKind(asset, opt.value),
                    // 토지·건물 취득일 분리 칸도 주택·건물 화면의 것이다 — 토지로 바꾸면 끌 수단이 없는 잔재가 비사업용 토지의 위기 취득 배제를 정한다.
                    ...splitAcquisitionResetPatchForAssetKind(asset, opt.value),
                    ...parcelModeResetPatchForAssetKind(asset, opt.value),
                  };
                  // 상속·증여가 재개발·입주권·겸용에서 일반 범위로 들어오면 그쪽 라디오가 켠 산정 방식 플래그를 비운다(복원과 같은 규칙 — #2594 V-1).
                  onChange({ ...next, ...genericScopeEntryClearPatch(asset, { ...asset, ...next }) });
                }}
                className={cn(
                  "px-3 py-1.5 rounded-md text-sm border transition-colors",
                  asset.assetKind === opt.value
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-background border-border hover:bg-muted",
                )}
              >
                {opt.label}
              </button>
            </Fragment>
          ))}
        </div>
        {asset.assetKind === "housing" && (
          <p className="text-xs text-muted-foreground mt-1" data-testid="housing-balance-date-status-note">
            ※ 주택인지는 양도일(잔금청산일) 현재의 현황으로 판정합니다. 2022.12.20. 이후 체결한 계약에서 매매특약에 따라
            잔금청산 전에 주택을 멸실해 나대지 상태로 양도하면 「단순토지」로 입력하세요(비과세·장기보유특별공제·중과는
            기획재정부 재산세제과-1543, 「조세특례제한법」 주택 감면은 서면-2022-법규재산-5613).
          </p>
        )}
        {asset.assetKind === "commercial_building" && (
          <p className="text-xs text-muted-foreground mt-1">
            ※ 기준시가 공시된 것 — 국세청이 호별 ㎡당 기준시가를 고시한
            상업용건물·오피스텔(수도권·5대 광역시 3,000㎡ 이상 또는 100호 이상
            구분소유 건물 / 구분소유된 오피스텔)에 한합니다.
          </p>
        )}
        {asset.assetKind === "general_building" && (
          <p className="text-xs text-muted-foreground mt-1">
            ※ 토지와 건물을 일괄 양도하는 일반건물 — 근린생활시설·단독건물 등.
            취득가액 확인 불가 시 하단 환산취득가 섹션에서 양도·취득 시점
            기준시가를 입력하세요.
          </p>
        )}
      </div>

      {/* 미등기 양도(§104③) — **컴패니언 자산 전용**.
          주 자산은 폼-전역 값을 「보유 상황 ⑤ 특수 상황」에서 받으므로 여기 두면 dual-truth가 된다.
          일괄양도는 물건마다 등기 여부가 다를 수 있어 자산-수준 입력이 필요하다.
          ⚠️ 일반건물은 아래 토지·건물 2축을 쓴다 — 단일 토글은 엔진 GB 분기가 읽지 않는다(F-7). */}
      {!isFirst && asset.assetKind !== "general_building" && (
        <ToggleCard
          variant="chip"
          tone="rose"
          title="미등기 양도"
          description={`70% 단일세율 — 장기보유공제·기본공제 배제, 개산공제 0.3%. ${UNREGISTERED_EXCLUSION_HINT}`}
          checked={asset.isUnregistered}
          onCheckedChange={(v) => onChange({ isUnregistered: v })}
        />
      )}

      {/* F-7 — 컴패니언 일반건물의 미등기(§104③)는 **토지·건물 각각**이다. 주 자산 GB와 같은 2축
          (`SpecialSituationSection.tsx`). 토지·건물은 별개 부동산이고 등기부도 따로라, 한쪽만
          미등기이면 그 파트 카드만 70%가 된다(`general-building-route-cards.ts` buildProperties). */}
      {!isFirst && asset.assetKind === "general_building" && (
        <>
          <ToggleCard
            variant="chip"
            tone="rose"
            title="토지 미등기 양도"
            description="토지분에 70% 단일세율 — 장기보유공제·기본공제 배제, 개산공제 0.3%"
            checked={asset.gbLandUnregistered}
            onCheckedChange={(v) => onChange({ gbLandUnregistered: v })}
          />
          <ToggleCard
            variant="chip"
            tone="rose"
            title="건물 미등기 양도"
            description="건물분(증축분 포함)에 70% 단일세율 — 장기보유공제·기본공제 배제, 개산공제 0.3%"
            checked={asset.gbBuildingUnregistered}
            onCheckedChange={(v) => onChange({ gbBuildingUnregistered: v })}
          />
          {/* 종전 단일 토글로 저장된 값 — 계산에 반영된 적이 없다. 어느 파트인지 알 수 없어
              자동으로 옮기지 않고 사용자가 고르게 한다(⑧이 해소 전까지 계산을 막는다). */}
          {asset.isUnregistered && (
            <ToneCard tone="amber" title="이전에 저장된 「미등기 양도」 값이 계산에 반영되지 않았습니다">
              <p className="text-caption">
                일반건물은 토지·건물의 미등기를 따로 판정합니다. 종전 「미등기 양도」 값은 계산에
                쓰이지 않았으니, 위에서 미등기인 파트를 다시 고르세요.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    onChange({
                      isUnregistered: false,
                      gbLandUnregistered: true,
                      gbBuildingUnregistered: true,
                    })
                  }
                >
                  토지·건물 모두 미등기로 옮기기
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onChange({ isUnregistered: false })}
                >
                  이전 값 지우기
                </Button>
              </div>
            </ToneCard>
          )}
        </>
      )}

      {/* 겸용주택 분리계산 토글 — 자산 종류가 주택일 때 상단에 노출.
          바로 아래 §95⑤ 토글과 **배타**라(일부만 주택 ↔ 전부 주택) 나란히 둔다. */}
      {asset.assetKind === "housing" && (
        <>
          <MixedUseToggleRow asset={asset} onChange={onChange} />
          {/* 건물 전체를 주택으로 용도변경 (§95⑤·⑥) — 토글만. 개시일·미리보기는 ③ 취득정보.
              전체폭: 설명문이 가장 길고, 위 2토글은 §166⑥이 겸용주택에 종속돼 한 줄로 묶인다. */}
          {isFirst && (
            <NonHousingConversionToggleRow asset={asset} onChange={onChange} />
          )}
        </>
      )}

      {/* 소재지 검색 — 물건 식별자라 필수다(이력 dedup 키). 계획서 §4-1 */}
      <div className="space-y-1.5" data-field="addressJibun">
        <label className="block text-sm font-medium">
          소재지 <span className="text-destructive">*</span>
        </label>
        <AddressSearch
          onUnitsResolved={(hasUnits) => onChange(addressUnitsResolvedPatch(hasUnits))}
          knownHasUnits={asset.hasAddressUnits ?? false}
          value={
            {
              road: asset.addressRoad,
              jibun: asset.addressJibun,
              building: asset.buildingName ?? "",
              detail: asset.addressDetail ?? "",
              lng: asset.longitude ?? null,
              lat: asset.latitude ?? null,
              // 🔑 동·호를 함께 넘긴다 — 빠지면 상세주소 입력(`{ ...value, detail }`)이 아래 `v.dong ?? ""`로 고른 동·호를 지웠고,
              //    다시 불러온 목록이 고른 값을 보여주지 못했다(계획서 transfer-address-units-remount.plan.md R2)
              dong: asset.addressDong || undefined,
              ho: asset.addressHo || undefined,
            } satisfies AddressValue
          }
          onChange={async (v) => {
            const patch: Parameters<typeof onChange>[0] = {
              addressRoad: v.road,
              addressJibun: v.jibun,
              buildingName: v.building,
              addressDetail: v.detail,
              addressDong: v.dong ?? "",
              addressHo: v.ho ?? "",
              longitude: v.lng,
              latitude: v.lat,
            };
            // 소재지 선택 시 자산 명칭 자동 입력 (사용자가 비워둔 경우에만)
            if (!asset.assetLabel.trim()) {
              const auto = [v.building || v.road || v.jibun, v.detail]
                .filter(Boolean)
                .join(" ")
                .trim();
              if (auto) patch.assetLabel = auto;
            }
            /**
             * 🔴 주소를 바꿨는데 PNU(또는 좌표)가 없으면 그 PNU로 파생한 값들을 지운다 —
             *    판정 메뉴 ②(OH-32)의 `regionCode` 규칙과 같다(D-7). 「지우기」·「입력한 주소를
             *    그대로 사용」은 `pnu: ""`를 보내는데, 값을 두면 사라진 주소로 조회한다.
             * 🔑 `pnu`가 아예 없는(undefined) 호출은 상세주소·동호 변경이라 같은 물건 — 지키지 않는다.
             */
            const addressCleared = v.pnu !== undefined || (!v.road && !v.jibun);
            // PNU 앞 10자리 = 법정동코드(regionCode) — 엔진 정밀 조정대상지역 판정에 사용.
            if (v.pnu && v.pnu.length >= 10) {
              patch.regionCode = v.pnu.slice(0, 10);
              patch.nblLandBjdongCode = v.pnu.slice(0, 10); // 비사업용 토지 인천 재편 옛 구 판정용(어긋난 값은 판정 함수가 무시)
            } else if (addressCleared) {
              patch.regionCode = "";
              patch.nblLandBjdongCode = "";
            }
            // 「지정 지구 안인가」 답은 그 소재지에 붙는다 — 법정동이 바뀌면 지운다.
            if (patch.regionCode !== undefined && patch.regionCode !== asset.regionCode) {
              patch.regionInDesignatedDistrict = undefined;
            }
            // 전체 PNU 19자리 — 건물 기준시가 모달 prefill 시 건축물대장 조회 활성화용(UI 전용).
            if (v.pnu && v.pnu.length === 19) {
              patch.addressPnu = v.pnu;
            } else if (addressCleared) {
              patch.addressPnu = undefined;
            }
            // RTMS 매매사례가액 자동조회용 시군구코드 파생 (취득가액 추계 모드).
            const latNum = v.lat ? parseFloat(v.lat) : NaN;
            const lngNum = v.lng ? parseFloat(v.lng) : NaN;
            const hasCoord = Number.isFinite(latNum) && Number.isFinite(lngNum);
            if (v.pnu || hasCoord) {
              try {
                const outcome = await resolveSigunguCode(
                  v.pnu || undefined,
                  hasCoord ? latNum : undefined,
                  hasCoord ? lngNum : undefined,
                );
                if (!isReverseGeocodeError(outcome)) {
                  patch.acquisitionSigunguCode = outcome.sigunguCode;
                }
              } catch {
                /* 네트워크 실패 silent */
              }
            } else if (addressCleared) {
              patch.acquisitionSigunguCode = "";
            }
            onChange(patch);
          }}
        />
        <p className="text-xs text-muted-foreground">
          ※ 조정대상지역 여부·공시가격 조회에 사용됩니다.
        </p>
        <DesignatedDistrictQuestion
          regionCode={asset.regionCode}
          value={asset.regionInDesignatedDistrict}
          onChange={(regionInDesignatedDistrict) => onChange({ regionInDesignatedDistrict })}
          idSuffix="selling"
        />
      </div>

      {/* 입주권 승계조합원 — 지분 분할 둘째 이후 카드는 ① 이 숨겨져 ③ 취득정보에 같은 컴포넌트가 뜬다 */}
      {asset.assetKind === "right_to_move_in" && (
        <SuccessorRightTypeToggle asset={asset} onChange={onChange} />
      )}

      {/* 자산 명칭 (1건 초과 시만 표시) */}
      {isMultiBundled && (
        <div className="space-y-1.5">
          <label className="block text-sm font-medium">자산 명칭</label>
          <input
            type="text"
            value={asset.assetLabel}
            onChange={(e) => onChange({ assetLabel: e.target.value })}
            placeholder="예: 아파트, 농지(밭)"
            className="w-full border rounded-md px-3 py-2 text-sm bg-background"
          />
        </div>
      )}


      {/* 면적 섹션 (축 A/B/C + 전용 위젯) — 793줄 초과로 분리(2026-08-04) */}
      <AssetAreaSection
        asset={asset}
        onChange={onChange}
        onAddAsset={onAddAsset}
        hasIncrementAsset={hasIncrementAsset}
        transferDate={transferDate}
        isNonPrimary={isFirst === false}
        hasAppurtenantCard={hasAppurtenantCard}
      />

      {/* 토지 성격 — 부수토지 vs 독립 나대지 (사례 28 landNature 명시 입력 정책) */}
      {asset.assetKind === "land" && (
        <CompanionLandNatureBlock
          landNature={asset.landNature}
          assetId={asset.assetId}
          onChange={onChange}
        />
      )}

      {/* 공유 지분율 — ③ 취득정보에서 되돌아왔다 (2026-08-11 사용자 확정).
          「이 물건 중 내 몫이 얼마인가」는 자산 정체성이라 ①이 제자리다. ③에서는
          「취득가액 산정 방식 → 취득가액 → 기준시가」 흐름 한가운데를 끊었다.
          ⚠️ 지분 분할 모드(splitMode==="fractional")에서는 여기가 아니라 ③ 최상단에
             「취득 지분율」로 뜬다 — 취득시기·원인이 지분마다 다른 최상위 분기이기 때문이다.
             두 자리는 **배타**다(둘 다 뜨면 같은 값을 두 곳에서 고치게 된다). */}
      {splitMode !== "fractional" && (
        <OwnershipRatioBlock
          numerator={asset.ownershipNumerator}
          denominator={asset.ownershipDenominator}
          label="공유 지분율"
          onChange={(patch) =>
            onChange({
              ...(patch.numerator !== undefined
                ? { ownershipNumerator: patch.numerator }
                : {}),
              ...(patch.denominator !== undefined
                ? { ownershipDenominator: patch.denominator }
                : {}),
              // 지분율이 100%로 되돌아오면 선언은 뜻을 잃는다 — ⑤가 토글을 숨기므로
              // 값만 남으면 화면에 없는 상태가 게이트를 통과시킨다(③ normalize와 같은 규율).
              ...((patch.numerator ?? asset.ownershipNumerator) ===
              (patch.denominator ?? asset.ownershipDenominator)
                ? { ownershipRemainderThirdParty: "" as const }
                : {}),
            })
          }
          remainderThirdParty={asset.ownershipRemainderThirdParty}
          onRemainderChange={(v) => onChange({ ownershipRemainderThirdParty: v })}
        />
      )}

    </>
  );
}
