"use client";

/**
 * 취득일 영역 — 취득일 입력 + 「토지·건물 취득일 다름」 토글 + 축 A(양도가액 구분).
 *
 * `CompanionAcqPurchaseBlock`에서 분리(2026-07-29, 800줄 정책).
 *
 * 배치 규약(계획서 `transfer-split-input-flow-reorder.plan.md`):
 *   ① 토글 행 (그리드 밖·앞)
 *   ② 분리 OFF — 취득일 단독 전체폭
 *   ③ 분리 ON — [토지 취득일 | 건물 취득일] 2열
 *   ④ 축 A — 양도가액 구분 (확정 계산 규칙 ① — 취득가액 산정보다 앞)
 *
 * 1985.1.1. 미만 클램핑(소득세법 적용 하한)은 이 컴포넌트가 자체 state로 처리한다.
 */

import { phdSplitBothEstimated } from "@/lib/calc/transfer-lump-sum-base-gate";
import { useId, useState } from "react";
import { DateInput } from "@/components/ui/date-input";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LandBuildingSaleSplitSection } from "./LandBuildingSaleSplitSection";
import { RebuiltHouseLandBlock } from "./RebuiltHouseLandBlock";
import { LandHouseholdField } from "./LandHouseholdField";
import { BuildingBundledStdPriceQuestion } from "./BuildingBundledStdPriceQuestion";
import { isMixedUsePerPartAcq } from "@/lib/calc/mixed-use-part-acq-split";
import type { BlockProps } from "./CompanionAcqPurchaseBlock.types";
import { LAND_CAUSE_META } from "./land-cause-meta";
import { LandCarryoverDateNote } from "./LandCarryoverDateNote";
import { buildingCauseDateNotices, landPartCauseDateNotice } from "@/lib/calc/transfer-land-part-cause";
import { separateLandDateRequired } from "@/lib/calc/separate-land-date-required";

const MIN_ACQ_DATE = "1985-01-01";

/** 의제취득(§98) 배지 — 취득일 2열에서 토지·건물 각 칸에 붙는다. */
function DeemedBadge() {
  return (
    <span className="inline-flex items-center rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-micro font-semibold text-amber-900">
      의제취득(§98)
    </span>
  );
}

export function CompanionAcqDateSection(props: {
  block: BlockProps;
  isSplitable: boolean;
  isSplit: boolean;
  isMixedUse: boolean;
  acqDateLabel: string;
  /**
   * 양도시 기준시가 카드를 축 A에 두는가 — `saleStdPlacement(...).saleAxis`.
   * 호출부(`CompanionAcqPurchaseBlock`)가 축 B와 **같은 1회 계산**으로 내려준다(재파생 금지).
   */
  saleStdInSaleAxis: boolean;
  /**
   * 토지를 상속·증여로 취득한 매매 건물(D1-2) — 호출부가 1회 계산해 주입. 있으면 「취득일 다름」은 강제 ON·잠금,
   * 토지 칸 라벨은 상속개시일·증여일, **의제취득 클램프·배지는 끈다** — 상속개시일·증여일은 사실값이라 저장값을
   * 1985-01-01로 바꾸지 않는다(원값 저장·사용처 파생). 지금은 1990.8.30. 전이면 어느 쪽이든 차단되지만(영 §163⑨
   * 단서 1호 — 후속 D1-4), 그 max 비교에서는 원 날짜가 의제취득일(영 §176의2④) 전인지가 산식을 가른다.
   */
  landCause?: "" | "inheritance" | "gift" | "carryover_gift";
  /**
   * 건물을 상속·증여로 취득하고 토지는 매수한 자산(D2-2) — 호출부가 `effectiveBuildingCauseMix`로 1회 계산해 주입. 있으면 「취득일 다름」은
   * 강제 ON·잠금이고, **건물 칸**의 의제취득(§98) 클램프·배지는 끈다 — 건물 상속개시일·증여일은 사실값이다(D1 T-6의 건물판).
   * 토지 칸은 그대로다(매매 토지는 의제취득 대상). 건물 칸 라벨은 `acqDateLabel`이 이미 상속개시일·증여일로 파생한다.
   */
  buildingCause?: "" | "inheritance" | "gift" | "carryover_gift";
}) {
  const { block: p, isSplitable, isSplit, isMixedUse, acqDateLabel } = props;
  // 단독 취득일 칸의 이름 — 연도·월·일 3칸을 「취득일」 그룹으로 묶는다(화면 읽기·E2E가 이름으로 찾게).
  const acqDateLabelId = useId();
  const landCause = props.landCause || undefined;
  const buildingCause = props.buildingCause || undefined;
  // §164⑦ 3-시점 분리 경로 — 양도시 기준시가 카드 대신 안내(⑧ V7 면제와 같은 술어)
  const phdSplit = !!p.asset && phdSplitBothEstimated(p.asset, !!p.isNonPrimaryAsset);
  const [dateClampMsg, setDateClampMsg] = useState(false);
  const [landDateClampMsg, setLandDateClampMsg] = useState(false);

  const isDeemedAcquisitionDate = !buildingCause && !!(p.acquisitionDate && p.acquisitionDate <= MIN_ACQ_DATE);
  const isLandDeemedAcquisitionDate = !landCause && !!(p.landAcquisitionDate && p.landAcquisitionDate <= MIN_ACQ_DATE);

  function handleAcquisitionDateChange(v: string) {
    p.onAcquisitionDateChange(v);
    setDateClampMsg(false);
  }
  function handleAcquisitionDateBlur() {
    if (buildingCause) return;
    if (p.acquisitionDate && p.acquisitionDate < MIN_ACQ_DATE) {
      // 영 §176조의2④ — 덮어쓰기 전 원 입력을 실제 취득일로 보존한다(계획서 realestate-pre-deemed-purchase Q-1 B).
      //   날짜 키는 호출부가 고른다(일반건물은 이 칸이 토지 키) — 보존 키와 **한 패치**로 쓰는 것도 호출부 몫이다
      //   (연달아 두 번 부르면 뒤 패치가 앞 패치를 옛 스냅샷으로 덮는다 · 다중키 patch 함정).
      if (p.onAcquisitionDateClamp) p.onAcquisitionDateClamp(MIN_ACQ_DATE, p.acquisitionDate);
      else p.onAcquisitionDateChange(MIN_ACQ_DATE);
      setDateClampMsg(true);
    }
  }
  function handleLandAcquisitionDateChange(v: string) {
    p.onLandAcquisitionDateChange?.(v);
    setLandDateClampMsg(false);
  }
  function handleLandAcquisitionDateBlur() {
    if (landCause) return;
    if (p.landAcquisitionDate && p.landAcquisitionDate < MIN_ACQ_DATE) {
      if (p.onLandAcquisitionDateClamp) p.onLandAcquisitionDateClamp(MIN_ACQ_DATE, p.landAcquisitionDate);
      else p.onLandAcquisitionDateChange?.(MIN_ACQ_DATE);
      setLandDateClampMsg(true);
    }
  }

  return (
      <div className="space-y-1.5">
        {/* ① 토글 행 — **그리드 밖·앞**에 둔다(2026-07-29).
            분리 ON이면 아래가 2열이 되는데, 토글 chip을 건물 취득일 라벨 행에 두면
            chip이 오른쪽 칸 안으로 들어가 "토글 아래 두 날짜" 구조가 성립하지 않는다.
            OFF일 때는 종전처럼 라벨·배지와 같은 줄. */}
        <div className="flex items-center gap-3 flex-wrap">
          {!isSplit && <span id={acqDateLabelId} className="text-sm font-medium">{acqDateLabel}</span>}
          {!isSplit && isDeemedAcquisitionDate && (
            <span className="inline-flex items-center rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-micro font-semibold text-amber-900">
              의제취득(§98)
            </span>
          )}
          {isSplitable && p.onHasSeperateLandAcquisitionDateChange && (
            <ToggleCard
              variant="chip"
              tone="amber"
              title="토지·건물 취득일 다름"
              description={
                isMixedUse
                  ? undefined
                  : isDeemedAcquisitionDate
                    ? "의제취득은 동일일 권장"
                    : "원시취득·신축 등"
              }
              checked={!!p.hasSeperateLandAcquisitionDate}
              onCheckedChange={(v) =>
                p.onHasSeperateLandAcquisitionDateChange!(v)
              }
              // 소유자 분리는 이 토글을 **강제로 켠다**(AssetOwnershipSplitSection).
              // 끌 수 있게 두면 "위는 소유자 다름 ON, 아래는 취득일 다름 OFF"라는 모순 상태가
              // 되는데, `isSplitPayloadActive`는 `selfOwns !== "both"`로 여전히 참이라
              // 분리 계산은 계속 돈다 — 화면과 계산이 어긋난다(2026-07-30 두 토글 인접 배치).
              disabled={(p.selfOwns ?? "both") !== "both" || !!landCause || !!buildingCause}
              disabledReason={
                landCause || buildingCause
                  ? "토지를 다른 원인으로 취득한 자산은 토지·건물 취득일을 항상 따로 둡니다"
                  : "토지·건물 소유자가 다르면 각각 산정하므로 항상 분리됩니다"
              }
            />
          )}
        </div>
        {/* ② 분리 OFF — 단독 전체폭 (종전 그대로).
            안내 hint 제거(2026-07-16) — onBlur 자동 클램프 + dateClampMsg + 「의제취득(§98)」 배지가
            이미 §98을 알려주므로 상시 노출 문구는 중복이었다.
            ⚠️ `acq-date-building`이 OFF/ON 두 분기에 동시에 존재하면 안 된다(E2E strict mode). */}
        {!isSplit && (
          <>
            <DateInput
              value={p.acquisitionDate}
              onChange={handleAcquisitionDateChange}
              onBlur={handleAcquisitionDateBlur}
              data-testid="acq-date-building"
              data-field={p.fieldAcquisitionDate ?? "acquisitionDate"}
              aria-labelledby={acqDateLabelId}
            />
            {dateClampMsg && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                1985.1.1. 의제 취득일로 취득일 변경했습니다.
              </p>
            )}
          </>
        )}
        {/* ③-a 겸용주택 안내 — 분리를 **사용자가 켠 적이 없는데** 2열이 나타난 경우에만.
            겸용 토글이 `hasSeperateLandAcquisitionDate`를 강제 ON 하므로(MixedUseSection.tsx:44-50)
            사용자는 왜 칸이 둘인지 알 수 없고, 앞 칸(토지)만 채운 채 넘어간다. 그러면 건물 취득일이
            비어 PHD 3시점 모달이 취득 시점을 "연도 미상 — 계산 제외"로 빼고 환산취득가 산정이
            조용히 축소된다(계획서 e2e-preexisting-failures-4.plan.md D-C).
            ⚠️ 사용자가 토글을 **직접** 켠 경우에는 붙이지 않는다 — 그건 "취득일이 다르다"는 의도
               표명이라 둘 다 채울 의사가 있고, 안내는 노이즈가 된다. */}
        {isSplit && isMixedUse && (
          <ToneCard tone="amber" bodyClassName="space-y-1">
            <p className="text-xs text-amber-900 dark:text-amber-200" data-testid="split-acq-date-mixed-note">
              {/* B1 — 취득일이 다르고 「각각 입력」이 켜져 있으면 파트 모델 문구, 그 밖에는 종전 문구.
                  종전 문구의 「시행령 §166⑥」 인용은 본문 미대조(계획서 M-2·V-9 — 오기 의심)라 싣지 않는다. */}
              {p.asset && isMixedUsePerPartAcq(p.asset) ? (
                <>
                  토지·건물 취득일이 달라 취득가액을 <strong>토지·건물 각각</strong> 입력합니다.
                </>
              ) : (
                <>
                  겸용주택은 토지·건물 취득일을 <strong>각각</strong> 입력합니다. 같은 날 취득했다면 같은
                  날짜를 넣으세요 — 두 값이 주택분·상가분 4부분 안분과 장기보유특별공제 기산에 각각 쓰입니다.
                </>
              )}
            </p>
          </ToneCard>
        )}
        {/* ③ 분리 ON — 토지·건물 취득일 2열. 취득일이 다른 자산이므로 두 날짜를 나란히 본다. */}
        {isSplit && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 items-start" data-testid="acq-date-split-grid">
            <FieldCard
              label={landCause ? `토지 ${LAND_CAUSE_META[landCause].dateLabel}` : "토지 취득일"}
              field="landAcquisitionDate"
              // 필수 표시 — D1·D2 원인 모드 + 주택·건물의 일반 분리 ON(⑧ `validateSeparateLandDateRequired`와 같은 술어)
              required={!!landCause || !!buildingCause || (!!p.asset && separateLandDateRequired(p.asset))}
              trailing={isLandDeemedAcquisitionDate ? <DeemedBadge /> : undefined}
            >
              {/* P3 A — 이월과세 토지의 취득일은 증여 등기접수일 한 곳이다(Q-8). 위 이월과세 정보에서 입력하고 여기는 읽기 전용(④·⑧은 같은 값을 정규화 사본으로 읽는다). */}
              <DateInput
                value={landCause === "carryover_gift" ? (p.asset?.landCarryover?.giftRegistryDate ?? "") : (p.landAcquisitionDate ?? "")}
                onChange={handleLandAcquisitionDateChange}
                onBlur={handleLandAcquisitionDateBlur}
                disabled={landCause === "carryover_gift"}
                data-testid="acq-date-land"
              />
              {landCause === "carryover_gift" && <LandCarryoverDateNote />}
              {landDateClampMsg && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  1985.1.1. 의제 취득일로 취득일 변경했습니다.
                </p>
              )}
            </FieldCard>
            <FieldCard
              label={acqDateLabel}
              field="acquisitionDate"
              required={!!buildingCause}
              trailing={isDeemedAcquisitionDate ? <DeemedBadge /> : undefined}
            >
              {/* P4 B — 이월과세 건물의 취득일은 증여 등기접수일 한 곳이다(엔진 S5). 위 이월과세 정보에서 입력하고 여기는 읽기 전용(④·⑥·⑧은 정규화 사본으로 같은 값을 읽는다). */}
              <DateInput
                value={buildingCause === "carryover_gift" ? (p.asset?.carryover?.giftRegistryDate ?? "") : p.acquisitionDate}
                onChange={handleAcquisitionDateChange}
                onBlur={handleAcquisitionDateBlur}
                disabled={buildingCause === "carryover_gift"}
                data-testid="acq-date-building"
              />
              {buildingCause === "carryover_gift" && (
                <p className="text-caption text-muted-foreground" data-testid="building-carryover-date-note">
                  건물 취득일은 위 이월과세 정보의 증여 등기접수일입니다(이월과세 건물은 증여받은 날 취득, 보유기간·장기보유특별공제는 증여자 취득일부터).
                </p>
              )}
              {dateClampMsg && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  1985.1.1. 의제 취득일로 취득일 변경했습니다.
                </p>
              )}
            </FieldCard>
          </div>
        )}
        {/* 토지를 상속·증여로 나중에 받은 경우의 동일세대 질문 — 토지 취득일 바로 뒤(거주요건 판정이 그 날짜를 읽는다). */}
        {isSplit && p.asset && p.onAssetChange && <LandHouseholdField asset={p.asset} onChange={p.onAssetChange} host="split" />}
        {/* 구주택 멸실·신축 통산(해석 (5)) 매매 호스트 — 토지·건물 날짜 2열 **직후**(토지 법정 기산일 → 구주택 구간 → 신축 구간 순서).
            노출 술어 `landRebuildHost`(매매 ∧ 토지 상속·증여 overlay 없음 ∧ 주택 ∧ 소유자 같음 ∧ 첫 자산 …)는 ④·⑧과 같은 것이다. 신축 호스트는 `LandPartCauseBlock`이 연다. */}
        {isSplit && p.asset && p.onAssetChange && (
          <RebuiltHouseLandBlock host="purchase" asset={p.asset} onChange={p.onAssetChange} isNonPrimary={p.isNonPrimaryAsset} />
        )}
        {/* D1-2 — 같은 날(Q-4)·1990.8.30. 전(Q-7) 안내. ⑧과 같은 술어(차단은 ⑧·⑫). */}
        {landCause && p.asset && landPartCauseDateNotice(p.asset) && (
          <ToneCard tone="amber">
            <p className="text-xs text-amber-900 dark:text-amber-200" data-testid="land-cause-date-notice">{landPartCauseDateNotice(p.asset)}</p>
          </ToneCard>
        )}
        {/* D2-2 — 건물 상속·증여 + 토지 매매: 건물 경계일(< 2005.4.30.)·같은 날 안내. ⑧·⑫와 같은 술어(차단은 거기서). */}
        {buildingCause && p.asset && buildingCauseDateNotices(p.asset).length > 0 && (
          <ToneCard tone="amber" bodyClassName="space-y-1">
            {buildingCauseDateNotices(p.asset).map((m) => (
              <p key={m} className="text-xs text-amber-900 dark:text-amber-200" data-testid="building-cause-date-notice">{m}</p>
            ))}
          </ToneCard>
        )}
        {/* D2 비주택 건물 2001.1.1.~2005.4.29. 상속·증여 — 일괄 고시 오피스텔·상업용 건물인가. 노출 술어는 ④·⑧과 같다(차단은 ⑧·⑫). */}
        {buildingCause && p.asset && p.onAssetChange && <BuildingBundledStdPriceQuestion asset={p.asset} onChange={p.onAssetChange} />}
        {/* 8-B-5: 의제취득 + 분리 토글 ON 시 안내 (토지·건물 동일일 권장) */}
        {isDeemedAcquisitionDate && p.hasSeperateLandAcquisitionDate && !isMixedUse && (
          <p className="text-caption text-amber-700 leading-relaxed dark:text-amber-300">
            ⚠ 의제취득(1985.1.1)은 토지·건물이 동일 취득일로 의제됩니다. 분리 토글 비활성화 권장.
          </p>
        )}

        {/* ④ 축 A — 양도가액을 토지·건물로 구분 (확정 계산 규칙 ①).
            취득가액 산정(규칙 ②)보다 **앞**에 온다. 축 B(파트별 취득가액)와 달리
            자산 전체 「취득가액 산정 방식」에 의존하지 않으므로 여기 둘 수 있다.
            ⚠️ 산정방식 게이트(burdened_gift·redevelopment_apt 제외) **밖** — 부담부증여는
               안내 카드를 렌더해야 한다.
            ⚠️ **겸용주택 제외**(2026-07-29). 겸용은 `hasSeperateLandAcquisitionDate`가 강제
               ON이라 `isSplit`이 참이 되지만, 축 A 입력은 **엔진에 도달하지 않는다**:
                 · `app/api/calc/transfer/route.ts:568` 겸용 분기가 early-return —
                   `calculateTransferTax`(→ calcTransferGain → calcSplitGain)를 호출조차 않는다
                 · `transfer-tax-mixed-use*.ts`가 `landTransferPrice`·`saleSplitMode`·
                   `buildingStandardPriceAtTransfer`를 읽는 지점 0건(양도가액은 자체 4부분 안분)
               게다가 겸용은 「겸용주택 분리계산」 영역에서 이미 3시점 기준시가를 입력받아
               **중복 노출**이었다. 취득일 2열은 유지한다 — 그건 엔진이 실제로 소비한다
               (transfer-tax-mixed-use.ts:136-139 LTHD 기산). */}
        {isSplit && !isMixedUse && p.asset && p.onAssetChange && (
          <LandBuildingSaleSplitSection
            isBurdenedGift={p.asset.transferType === "burdened_gift"}
            saleSplitMode={p.asset.saleSplitMode ?? "apportioned"}
            // patch 덩어리를 그대로 전달 — 전환 시 쓰지 않는 값 정리가 함께 들어 있다.
            onSaleSplitModeChange={p.onAssetChange!}
            landTransferPrice={p.landTransferPrice ?? ""}
            onLandTransferPriceChange={p.onLandTransferPriceChange ?? (() => {})}
            buildingTransferPrice={p.buildingTransferPrice ?? ""}
            onBuildingTransferPriceChange={p.onBuildingTransferPriceChange ?? (() => {})}
            showStdCard={props.saleStdInSaleAxis && !phdSplit}
            stdCardMovedToPhd={props.saleStdInSaleAxis && phdSplit}
            asset={p.asset}
            onAssetChange={p.onAssetChange}
            transferDate={p.transferDate}
          />
        )}
      </div>
  );
}
