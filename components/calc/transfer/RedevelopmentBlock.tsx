"use client";

/**
 * RedevelopmentBlock — 재개발/재건축 양도소득세 입력 섹션
 *
 * **두 자산 종류의 공용 블록**이다 (2026-08-13 축 일원화 · PR #1245):
 *   입주권(`right_to_move_in`)     → 조합원입주권 양도 (§166① — 사례 36~39)
 *   재개발APT(`redevelopment_apt`) → 완공 신축주택 양도 (§166② — 사례 40~48)
 * 공통 입력이 대부분이라 컴포넌트를 나누지 않고 `isRightSubject`로 분기한다.
 * §166③ (환산취득가) + §164⑦ 단서 포함.
 *
 * 구조 (✱ = 완공 APT 양도 전용):
 *  ②  emerald: 출자 자산 (토지·주택)
 *  ②-a rose:  조합원 구분 (사례 48) ✱
 *  ③  amber:  청산금 방향 (pay/receive)
 *  ③-a rose:  청산금 수령분 단독 신고 (사례 46) ✱
 *  ③-c violet: 비과세 보유 요건 (사례 46·47)
 *  ④  violet: 재개발 일정·금액 + 분양가 미리보기 (조문 표기는 자산 종류별)
 *  ⑤  sky:    인가전 분 종전 부동산 취득가액 — 실가/환산 라디오 + 고른 쪽 입력 UI
 *             (2026-08-13 통합: 종전 실가 카드 + 「환산취득가 사용」 ToggleCard 2분리 구조 폐지)
 *  ⑥  emerald: 거주개월 분리 입력 (사례 45) ✱
 *
 * ✱ 표시 항목은 **신축 APT가 존재해야** 성립하는 사실이라 입주권에서 숨긴다.
 *   숨기지 않으면 값이 API·엔진까지 흘러 세액을 조용히 바꾼다 (2026-08-14 실측 —
 *   ③-a는 양도가액이 청산금 수령액으로 교체, ⑥은 입주권 LTHD 14% → 68%).
 *
 * 정책 준수:
 *  - native checkbox/radio 금지 → ToggleCard / RadioCardGroup
 *  - useEffect → store 미러링 금지 → useMemo 순수 계산
 *  - 자동 안분 fallback 금지 (미입력은 validate에서 차단)
 *  - placeholder 숫자 예시 금지 → hint prop 한국어 설명
 *  - 사이드바 합계에 redev 필드 추가 안 함 (미리보기 + 결과카드만)
 */

import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { isFractionalOwnership } from "@/lib/calc/transfer-tax-api-helpers";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { clearOutOfScopeRedevPatch } from "@/lib/calc/redev-field-scope";
import { landContributedOriginalApt } from "@/lib/calc/redev-field-scope";
import { householdBuildingCarryoverApplied } from "@/lib/calc/redev-field-scope";
import { redevShortRateStartsAtCompletion } from "@/lib/calc/redev-field-scope";
import { redevPreApprovalAcqMode } from "@/lib/calc/redev-pre-approval-acq-mode";
import { isRedevCarryoverDonorBasis } from "@/lib/calc/redev-carryover-acq-mode";
import { redevPreApprovalExpensesUnused } from "@/lib/calc/redev-pre-approval-acq-mode";
import { redevPreApprovalExpensesScenarioDependent } from "@/lib/calc/redev-pre-approval-acq-mode";
import { REDEV_PRE_APPROVAL_SCENARIO_DEPENDENT_NOTE } from "@/lib/calc/redev-pre-approval-acq-mode";
import { isBgPreDeemedAsset } from "@/lib/calc/bg-pre-deemed";
import { bgActualFieldSec163_9Cause } from "@/lib/calc/bg-share-own-acquisition";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { useMemo } from "react";
import { RedevelopmentValuationSection } from "./RedevelopmentValuationSection";
import { RedevelopmentResidenceSplitSection } from "./RedevelopmentResidenceSplitSection";
import { HouseholdBuildingCarryoverSection } from "./HouseholdBuildingCarryoverSection";
import { RedevHoldingStartMapNotice } from "./RedevHoldingStartMapNotice";
import { isRedevSuccessorApt } from "@/lib/calc/redev-acquisition-price-source";
import { ImportedRedevRightFactsCard } from "./ImportedRedevRightFactsCard";
import { HousingContribEstimatedSection } from "./HousingContribEstimatedSection";
import {
  RedevelopmentDeemedAcquisitionNotice,
  RedevelopmentSec163_9PriorityNotice,
} from "./RedevelopmentDeemedAcquisitionNotice";
import {
  SettlementAnnouncementDateField,
  ReceiveOnlyToggleCard,
  SalePriceTotalPreviewCard,
  ExemptionAtApprovalCard,
  SuccessorMemberSection,
} from "./RedevelopmentBlockCards";
import {
  ORIGINAL_ASSET_OPTIONS,
  SETTLEMENT_OPTIONS,
  ACQ_MODE_OPTIONS,
  APPROVAL_LAW_OPTIONS,
} from "./RedevelopmentBlockOptions";
import { PreDeemedPurchaseCard } from "./PreDeemedPurchaseCard";
import { RedevSettlementSeparateCard } from "./RedevSettlementSeparateCard";
import {
  shouldShowRedevValuationSection,
  isHousingContribEstimatedBranch,
} from "./asset-sections/AssetAreaRedevelopment";

import { highValueThresholdForDisplay } from "@/lib/calc/high-value-threshold-display";
interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  /**
   * 표2·§154① 축 「1주택」 **후보** 여부 (form-전역) — 1세대 + 세대 주택 수 1 또는 2(§155 의제 후보).
   * 술어는 `redevOneHouseAxisCandidate`(G3-2) — 원시 주택 수 `=== 1`이 아니다. 의제 세대가 카드를
   * 못 보면 정답에 이를 입력 경로가 없다. 판정은 엔진이 한다.
   * 사례 45 §⑤ 거주월수 분리 입력 카드 · ③-c 청산금분 선언 카드 가시성 가드.
   * undefined 시 fallback: true (legacy 호환 — 신규 호출 사이트는 명시 전달 권장).
   */
  isOneHouseSingle?: boolean;
  /**
   * 판정 메뉴에서 사실을 넘겨받은 적이 있는가 (`hasJudgmentProvenance`) — P6-c-5.
   * 안내 문구가 「판정하러 가세요」/「선언이 없습니다」를 가른다.
   */
  judgmentLoaded?: boolean;
  /** 양도일 — 거주월수 분리 카드의 고가주택 기준금액 안내용 (OH-65) */
  transferDate?: string;
  /**
   * 축 B 둘째 이후 원조합원 지분 — 첫 카드의 권리가액(§166④1호 · 물건 전체). 이 카드 권리가액과 다를 때만 온다
   * (`shareRedevRightsValueMismatch`). 경고만 하고 막지 않는다 — 계획서 `bg-axis-b-right-share-inputs.plan.md` §9.2.
   */
  firstCardRedevRightsValue?: number;
  /** 축 B 지분 카드(자산 2~N) — §163⑨ 안내가 이 카드 위 지분 토글을 가리킨다(`shareAcquisitionOnly`와 같은 술어 · vp2c §27 D-3l). */
  shareCard?: boolean;
  /** 지분 분할 축(폼 `assetSplitMode === "fractional"`) — 지분 자산의 산정방식 판정(`redevPreApprovalAcqMode`)·필요경비 칸이 담보 승을 확정하는 데 쓴다(⑧·④와 같은 축). */
  isFractionalSplit?: boolean;
  /*
   * 🔄 `wasRegulatedAtAcquisition`은 **지웠다** (P6-c-1). C-1 (a) 거주요건 경고를 그리던
   *    `RedevelopmentRightExemptionSection`이 판정 메뉴 전용이 되면서 이 블록에서 소비처가
   *    사라졌다. 그 prop 배선이 끊겼을 때 경고가 **한 번도 뜨지 않은** 전례가 있으므로
   *    (U1-03), 감시는 판정 메뉴 경로로 옮겼다 —
   *    `__tests__/components/redev-right-exemption-prop-wiring.anchor.test.tsx`.
   */
}

export function RedevelopmentBlock({ asset, onChange, isOneHouseSingle, judgmentLoaded, transferDate, firstCardRedevRightsValue, shareCard, isFractionalSplit }: Props) {
  /**
   * 공유지분 모드 여부 — ④ API 변환(`buildRedevelopmentPayload`)과 **같은 술어**를 쓴다.
   * 갈라지면 화면이 「지분 해당분」이라 하는데 엔진은 100%로 취급하는 사고가 난다.
   */
  const isRedevFractional = isFractionalOwnership(asset);
  // subject="right" (입주권 양도) 포함: assetKind="right_to_move_in" 시에도 활성화
  const isActive = asset.assetKind === "redevelopment_apt" || asset.assetKind === "right_to_move_in";
  const isRightSubject = asset.redevSubject === "right" || asset.assetKind === "right_to_move_in";
  /** ⑤ 「인가전 분 종전 부동산 취득가액」 방식 — ⑧·④·PHD 트리거와 같은 leaf */
  const redevAcqMode = redevPreApprovalAcqMode(asset, isFractionalSplit);
  // 의제취득일 전 상속·증여 · 시가 평가 3자 max(PR-7b-4) — 인가 전 실비는 ①② 채택일 때만 쓴다(아래 칸 안내 · `redevPreApprovalExpensesUnused`와 같은 축)
  const bgPreDeemedThreeWay = isBgPreDeemedAsset(asset) && redevAcqMode === "estimated";
  // 완공APT 안분 가이드의 고가주택 기준금액 — 양도일 기준(안내 전용, 세액은 엔진이 다시 정한다)
  const highValueLabel = highValueThresholdForDisplay(transferDate).label;

  // 분양가 미리보기 (useMemo 순수 계산 — useEffect 미러링 금지) — **청산금 납부(§166②1호) 전용**.
  // 수령은 §166②2호 구조라 이 비율(권리가액·청산금 ÷ 분양가)이 100%를 넘고 문구도 맞지 않는다 — 분양가액은 `SalePriceTotalPreviewCard`가 보인다.
  const preview = useMemo(() => {
    if (asset.redevSettlementDirection === "receive") return null;
    const rights = parseAmount(asset.redevRightsValue);
    const settlement = parseAmount(asset.redevSettlementAmount);
    if (rights <= 0 || settlement < 0) return null;

    const salePriceTotal = rights + settlement;

    const existingRatio = (rights / salePriceTotal) * 100;
    const settlementRatio = (settlement / salePriceTotal) * 100;

    return {
      salePriceTotal,
      existingRatio: existingRatio.toFixed(2),
      settlementRatio: settlementRatio.toFixed(2),
    };
  }, [asset.redevRightsValue, asset.redevSettlementAmount, asset.redevSettlementDirection]);

  // (환산취득가 미리보기 + PHD 트리거 + landArea 변환은 RedevelopmentValuationSection으로 분리됨)

  if (!isActive) return null;

  return (
    <div className="space-y-3">
      {/* 상속·증여 종전자산 취득가액 안내 — §163⑨: 상속개시일/증여일 평가액을 취득가액(실가)으로 사용 */}
      <RedevelopmentDeemedAcquisitionNotice
        isSuccessorApt={isRedevSuccessorApt(asset)}
        acquisitionCause={asset.acquisitionCause}
        isBurdenedGift={asset.transferType === "burdened_gift"}
        bgPreDeemed={isBgPreDeemedAsset(asset)}
        bgActualFieldCause={bgActualFieldSec163_9Cause(asset)}
        shareCard={shareCard}
      />

      {/*
        §⑥ 1세대1입주권 (사례 36 — subject="right" 전용).

        🔄 **입력은 판정 메뉴로 갔다** (P6-c-1). 4필드가 전부 §89①4호 판정 사실이고 세액 산식
           입력이 하나도 없어서다(§166 3분할은 이 블록이 갖는다). 여기 남는 것은 **세액 맥락
           안내(§95② LTHD 구조)** 와 **읽기 전용 요약**이다 — 값은 flat이라 ④가 계속 보낸다.
      */}
      {isRightSubject && <ImportedRedevRightFactsCard asset={asset} judgmentLoaded={judgmentLoaded} />}

      {/* 0️⃣ 1세대1주택 + 고가주택 안분 적용 가이드 — subject="apt" 시만 노출.
          기준금액은 양도일 연혁(6억·9억·12억 — 엔진 `resolveHighValueHouseThreshold`와 같은 leaf). */}
      {!isRightSubject && (
      <div className="rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 text-caption text-amber-900 dark:text-amber-200 leading-relaxed">
        <p className="font-semibold mb-0.5">⚠️ 1세대1주택 + {highValueLabel} 초과 비과세 안분 적용 여부</p>
        <p>
          본 자산이 1세대1주택 + {highValueLabel} 초과인 경우 §95③·시행령 §160 안분이 적용됩니다. 적용 여부는
          <span className="font-semibold"> 다음 &ldquo;보유 상황&rdquo; 단계의 &ldquo;세대·주택 현황&rdquo;</span> 입력(1세대 여부 + 보유 주택 수 1채)에 따라 결정됩니다.
          1세대1주택이 아니면 분기별 양도차익 전체가 과세대상입니다 ({highValueLabel} 안분 미적용).
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <LawArticleModal legalBasis="소득세법 §95 ③" label="§95③" />
          <LawArticleModal legalBasis="소득세법 시행령 §160" label="시행령 §160" />
        </div>
      </div>
      )}

      {/* ① 「양도 대상」 라디오는 폐지됐다 (2026-08-13 축 일원화).
          양도 대상은 **자산 종류**가 결정한다:
            입주권(`right_to_move_in`)     → 조합원입주권 양도 (§166① · §95② 본문 괄호 · §89①4호)
            재개발APT(`redevelopment_apt`) → 완공 신축주택 양도 (§166②)
          종전 라디오는 「APT 자산인데 입주권 양도」 같은 불일치 조합을 허용했고, 같은 사실을
          두 곳(자산 종류 + 라디오)에서 입력받아 축이 이중화돼 있었다.
          `redevSubject`는 `redevSubjectPatchForAssetKind`가 자산 종류에서 파생해 채우고,
          저장된 불일치 조합은 `calc-wizard-asset-migrate.ts`가 자산 종류를 승격시켜 흡수한다. */}

      {/* ② emerald: 출자 자산 */}
      <ToneCard tone="emerald" sectionNum={2} title="출자 자산" bodyClassName="space-y-2">
        <RadioCardGroup
          name={`redevOriginal-${asset.assetId}`}
          value={asset.redevOriginalAssetType}
          onChange={(v) => onChange({ redevOriginalAssetType: v as "" | "land" | "housing" })}
          options={ORIGINAL_ASSET_OPTIONS.map((o) => ({
            ...o,
            disabled: false, // 사례 37 토지 출자 활성화 (기존: o.value === "land" 차단)
          }))}
          layout="stack"
        />
        {/* G3-4 — 토지만 출자한 원조합원의 완공APT: §154① 비과세 보유기간을 **사용승인서 교부일**부터 센다.
            멸실된 주택이 없어 §154⑧1호 통산이 없고 신축주택 취득시기가 사용승인서 교부일이다(영 §162①4호 ·
            서면-2022-부동산-1616). ⑧·⑫ 필수 — 같은 술어(`landContributedOriginalApt`). §166 산식의 취득일은
            토지 취득일 그대로이고, 비과세 판정의 「취득 당시」(보유 기산 · 조정대상지역 판정)는 이 날이다(#12). */}
        {landContributedOriginalApt(asset) && (
          <FieldCard
            label="사용승인일 (사용승인서 교부일 · 임시사용승인·사실상 사용이 먼저면 그날)"
            field="redevCompletionDate"
            hint={
              householdBuildingCarryoverApplied(asset)
                ? `토지만 출자한 조합원의 신축주택 취득시기입니다. 「취득 당시」 조정대상지역·${redevShortRateStartsAtCompletion(asset) ? "단기세율·" : ""}위기 취득 판정은 이 날부터, 비과세 보유·다주택 중과 한시 유예 보유는 세대원 건물 취득일부터 셉니다.`
                : redevShortRateStartsAtCompletion(asset)
                  ? "토지만 출자한 조합원의 신축주택 취득시기입니다. 비과세 보유·「취득 당시」 조정대상지역·다주택 중과 한시 유예·단기세율·위기 취득 판정을 이 날부터 셉니다. 장기보유특별공제는 이와 따로 기존건물분·청산금 납부분으로 나눠 셉니다."
                  : "토지만 출자한 조합원의 신축주택 취득시기입니다. 비과세 보유·「취득 당시」 조정대상지역·다주택 중과 한시 유예·위기 취득 판정을 이 날부터 셉니다. 단기세율 보유는 상속·이월과세 단서가 먼저입니다(확인 필요). 장기보유특별공제는 이와 따로 셉니다."
            }
            trailing={
              <LawArticleModal legalBasis="소득세법 시행령 §162 ① 4호" label="시행령 §162①4호" />
            }
          >
            <DateInput
              value={asset.redevCompletionDate}
              onChange={(v) => onChange({ redevCompletionDate: v })}
            />
          </FieldCard>
        )}
        {/* MHS2612-MS-20 (Q-2 · O-37 · O-39) — 같은 준공일을 읽는 축과 따로 세는 축의 대비표(표시 전용 — store에 쓰지 않는다). */}
        <RedevHoldingStartMapNotice asset={asset} />
        {/* #12 — 세대원 건물 출자 통산: 토지 출자 원조합원 완공APT가 같은 세대 세대원의 건물 보유·거주를 비과세 요건에 통산한다. */}
        <HouseholdBuildingCarryoverSection asset={asset} onChange={onChange} />
      </ToneCard>

      {/* ②-a rose: 조합원 구분 (사례 48 — 승계조합원) — **완공 APT 양도 전용**.
          사례 48은 「관리처분 후 입주권을 승계취득 → **신축APT를 양도**」다. 입주권 자산은
          입주권 자체를 양도하므로 이 분기가 성립하지 않는다.
          입주권의 승계 여부는 ① 기본정보의 「조합원 유형」(`isSuccessorRightToMoveIn`)이 받는다
          — §95② 본문 괄호 「조합원으로부터 취득한 것은 제외」에 따른 LTHD 배제용으로,
          이 카드(`redevIsSuccessorMember`, §166 우회 산식)와는 다른 사실이다.
          두 카드를 한 화면에 함께 노출하면 같은 질문이 두 번 나온 것처럼 읽힌다. */}
      {!isRightSubject && <SuccessorMemberSection asset={asset} onChange={onChange} transferDate={transferDate} />}

      {/* ③ amber: 청산금 방향 (승계조합원 모드 시 숨김 — 본 PR 미지원) */}
      {asset.redevIsSuccessorMember !== "yes" && (
        <ToneCard tone="amber" sectionNum={3} title="청산금 방향" bodyClassName="space-y-2">
          <RadioCardGroup
            name={`redevSettlement-${asset.assetId}`}
            value={asset.redevSettlementDirection || "pay"}
            onChange={(v) => {
              /**
               * U1-01 — 「수령」에서만 뜨는 ③-c 카드의 값들을 **같은 배치**로 함께 비운다.
               * 방향만 patch하면 카드가 사라지면서 값이 남고, 완공APT에는 그 값을 지울 다른
               * 위젯이 없다 — 자기선언 `"no"`는 LTHD를 표1로 고정하고(§95② 표1·표2),
               * 「사실상 주거용 사용」 토글은 종료일 없이 남아 ⑧이 영구 차단한다(Q20).
               *
               * 정리 대상은 `clearOutOfScopeRedevPatch` **단일 소스**다 — 마이그레이션과
               * 같은 함수를 쓴다. 종전에는 이 자리에서 자기선언 1키만 비웠다.
               * ⚠️ 두 키를 따로 patch하면 stale spread로 뒤엣것이 앞엣것을 덮는다
               *    (memory `feedback_multikey_patch_stale_spread_overwrite`).
               */
              const axisPatch = {
                redevSettlementDirection: v as "" | "pay" | "receive",
              };
              onChange({
                ...axisPatch,
                ...clearOutOfScopeRedevPatch({ ...asset, ...axisPatch }),
              });
            }}
            options={SETTLEMENT_OPTIONS}
            layout="inline"
          />
        </ToneCard>
      )}

      {/* ③-a rose: 청산금 수령분 단독 신고 토글 (사례 46 — receiveOnlyMode) — **완공 APT 양도 전용**.
          엔진의 `receiveOnlyMode` 구현은 `computeAptReceive`(redevelopment-split.ts) 안에만 있다.
          입주권에서 켜면 「인가전·인가후 양도차익 0 강제」는 걸리지 않은 채
          `transfer-tax-api.ts`가 양도가액만 청산금 수령액으로 교체해 **양도차익이 사라진다**
          (실측: 양도가액 4.2억 → 0.5억, 청산금 분 양도차익 1.7억 → 0). */}
      {!isRightSubject && asset.redevIsSuccessorMember !== "yes" && asset.redevSettlementDirection === "receive" && (
        <ReceiveOnlyToggleCard asset={asset} onChange={onChange} />
      )}

      {/* ③-b sky: 분양가 read-only 미리보기 (입력 슬롯 부재) */}
      {asset.redevIsSuccessorMember !== "yes" && asset.redevSettlementDirection === "receive" && (
        <SalePriceTotalPreviewCard asset={asset} />
      )}

      {/* ③-c violet: 비과세 보유 요건 자동 산정 — **완공 APT 양도 전용**.
          - 사례 46 (receiveOnly=yes): LTHD 표1 강등 가드용 노출
          - 사례 47 (receiveOnly=no + receive direction): settlement 비과세 차감 자동 산정용 노출

          🔴 **`!isRightSubject`가 빠져 있었다** (P6-c-3에서 추가). 입주권 + 청산금 수령 +
             1세대1주택이면 바로 위 `ImportedRedevRightFactsCard`(읽기 전용 요약)와 이 카드의
             3-state 라디오가 **같은 필드 `redevExemptionEligibleAtApproval`을 한 화면에서**
             각각 보여 주고 편집했다 — 한쪽은 「이 화면에서는 수정할 수 없습니다」라고 적힌 채로.
             실측: 요약 렌더 true + 라디오 3개 동시.

             입주권의 §89①4호 선언은 **판정 메뉴가 소유한다**(P6-c-1). 완공APT는 판정 메뉴에
             입력 경로가 없으므로(④ `one-house-exemption-api.ts:208`이 `assetKind ===
             "right_to_move_in"`일 때만 `oneRightExemptionFacts`를 보낸다) 계산기가 계속
             소유한다 — 그래서 축으로 가른다. `redev-field-scope.ts` 참조. */}
      {/* L-12 — 동시신고에서 청산금분 양도일이 양도일과 다르면 세대 입력(신축주택 양도일 기준)이
          1주택이 아니어도 청산금분은 그 날 1주택일 수 있다 → 그때도 카드를 연다. */}
      {!isRightSubject && asset.redevIsSuccessorMember !== "yes" && asset.redevSettlementDirection === "receive" &&
        (isOneHouseSingle ||
          (asset.redevReceiveOnlyMode !== "yes" &&
            !!asset.redevSettlementSaleDate &&
            !!transferDate &&
            asset.redevSettlementSaleDate !== transferDate)) && (
        <ExemptionAtApprovalCard asset={asset} onChange={onChange} />
      )}

      {/* ④ violet: 재개발 일정·금액.
          근거 조문이 양도 대상에 따라 다르다 — 입주권은 §166①(조합원입주권 양도차익),
          완공 APT는 §166②1호(신축주택 양도차익). 종전에는 §166②1호로 고정 표기해
          입주권 화면에 틀린 조문이 나왔다. */}
      <ToneCard
        tone="violet"
        sectionNum={4}
        title={`재개발 일정·금액 (시행령 ${isRightSubject ? "§166①" : "§166②1호"})`}
        bodyClassName="space-y-2"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {isRightSubject ? (
            <LawArticleModal legalBasis="소득세법 시행령 §166 ①" label="시행령 §166①" />
          ) : (
            <LawArticleModal legalBasis="소득세법 시행령 §166 ② 1호" label="시행령 §166②1호" />
          )}
          <LawArticleModal legalBasis="소득세법 시행령 §166 ④" label="시행령 §166④" />
          <LawArticleModal legalBasis="소득세법 §97 ①" label="§97①" />
          <LawArticleModal legalBasis="소득세법 시행령 §163 ⑥" label="시행령 §163⑥" />
        </div>

        <RadioCardGroup
          name={`redevApproval-${asset.assetId}`}
          value={asset.redevApprovalLawBasis || "urban_renovation_art_74"}
          onChange={(v) => onChange({ redevApprovalLawBasis: v as "" | "urban_renovation_art_74" | "small_housing_art_29" })}
          options={APPROVAL_LAW_OPTIONS.map((o) => ({
            ...o,
            disabled: o.value === "small_housing_art_29",
          }))}
          layout="stack"
        />

        {/* 2열 배치 (2026-08-13 사용자 지시) — 모바일은 1열로 자동 폴백.
            hint는 제거했다(법령 근거는 섹션 상단 배지가 담당). */}
        <div className="grid gap-2 sm:grid-cols-2">
          <FieldCard label="관리처분 인가일" field="redevApprovalDate">
            <DateInput
              value={asset.redevApprovalDate}
              onChange={(v) => onChange({ redevApprovalDate: v })}
            />
          </FieldCard>

          {asset.redevIsSuccessorMember !== "yes" && (
            <FieldCard
              label="권리가액"
              field="redevRightsValue"
              hint={isRedevFractional ? "물건 전체(100%) 기준으로 입력하세요 — 시스템이 지분율을 적용합니다." : undefined}
              warning={
                firstCardRedevRightsValue !== undefined ? (
                  <span data-testid="redev-rights-value-mismatch-warning">
                    첫 번째 지분 카드의 권리가액({firstCardRedevRightsValue.toLocaleString("ko-KR")})과 다릅니다. 권리가액은 관리처분계획에 따라 정하여진
                    물건 전체 가격(시행령 §166④1호)이라 같은 물건의 지분이면 같은 값이어야 합니다 — 물건 전체 기준으로 입력했는지 확인하세요.
                  </span>
                ) : undefined
              }
            >
              <CurrencyInput label=""
                value={asset.redevRightsValue}
                onChange={(v) => onChange({ redevRightsValue: v })}
                hideUnit
              />
            </FieldCard>
          )}
        </div>

        {/* 사례 48 — 승계조합원: 권리가액 필드 숨김 + 자산 카드 취득가액 read-only 미리보기 (P5).
            취득가액 출처는 상단 자산 카드 (상속·증여·매매 등 취득원인별 통합 처리). */}
        {asset.redevIsSuccessorMember === "yes" && (
          <div className="rounded-md border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/30 p-3 text-caption text-sky-900 dark:text-sky-200 space-y-1 leading-relaxed">
            {/* 부담부증여 — 취득가액은 §159가 정하고 일반 「취득가액」 칸은 숨는다(축 B 지분 카드 포함 · vp2c §23 D-3k). 그 칸을 가리키면 없는 칸을 안내한다. */}
            {asset.transferType === "burdened_gift" ? (
              <>
                <div className="font-semibold" data-testid="redev-successor-bg-acq-note">취득가액 — 부담부증여 §159로 산정</div>
                <div>
                  부담부증여로 양도하는 승계조합원 신축APT의 취득가액은 위 &lsquo;취득가액 — 부담부증여 §159 자동 산정&rsquo; 안내대로 정해집니다(소득세법 시행령 §159①1호).
                </div>
              </>
            ) : (
              <>
                <div className="font-semibold">취득가액 — 자산 카드에서 입력</div>
                <div>
                  승계조합원의 취득가액은 <span className="font-semibold">상단 자산 카드 &ldquo;취득가액&rdquo;</span> 입력값을 사용합니다.
                  상속·증여·매매 어느 취득원인이든 자산 카드의 취득원인 + 취득가액 입력 그대로 사용됩니다.
                </div>
              </>
            )}
            {asset.transferType !== "burdened_gift" && parseAmount(asset.fixedAcquisitionPrice) > 0 && (
              <div className="pt-1">
                현재 사용 중인 취득가액:{" "}
                <span className="font-mono tabular-nums font-semibold">
                  {parseAmount(asset.fixedAcquisitionPrice).toLocaleString("ko-KR")}
                </span>
              </div>
            )}
            <div className="pt-1 text-micro text-sky-700 dark:text-sky-300">
              ※ 시행령 §166④의 &ldquo;권리가액&rdquo;은 관리처분 인가일 기준 평가액이며 원조합원 전용 개념입니다.
              승계조합원의 신축APT 취득가액은 시행령 §163⑨(상속개시일·증여일 현재 평가액) 또는 §97①(매매 실가)이 적용됩니다.
            </div>
          </div>
        )}

        <div className="grid gap-2 sm:grid-cols-2">
          {asset.redevIsSuccessorMember !== "yes" && (
            <FieldCard
              /**
               * 🔴 지분 모드에서 **이 칸만 지분분을 직접 입력**받는다 — 나머지 금액은 100% 기준이다.
               *
               * §166①1호가 「**납부한** 청산금」이라고 사실을 지목하고, 「도시 및 주거환경정비법」
               * §39①1호가 공유를 **대표 1명의 조합원**으로 보아 조합이 그 1인에게 부과하므로,
               * 공유자 사이의 실제 분담은 내부 약정이다 — 지분율로 파생되지 않는다.
               * 엔진이 ×지분율로 쪼개면 자동 안분 fallback이 된다(정책 위반).
               *
               * 부담부증여 인수채무와 같은 처리다(`BurdenedGiftBlock` 「(지분 인수분)」).
               * 판정 술어는 API 변환·validate와 **같은 소스**(`isFractionalOwnership`)여야 한다.
               */
              field="redevSettlementAmount"
              label={`${asset.redevSettlementDirection === "receive" ? "청산금 수령액" : "청산금 납부액"}${isRedevFractional ? " (지분 해당분)" : ""}`}
              hint={
                isRedevFractional
                  ? "이 칸만 본인 지분에 해당하는 실제 납부·수령액을 입력하세요. 권리가액·필요경비는 물건 전체(100%) 기준입니다."
                  : undefined
              }
            >
              <CurrencyInput label=""
                value={asset.redevSettlementAmount}
                onChange={(v) => onChange({ redevSettlementAmount: v })}
                hideUnit
              />
            </FieldCard>
          )}

          {/* 인가 전 분 필요경비가 개산공제인 경우(부담부증여 완공 아파트 기준시가·환산 · 일반 양도 환산) — 실비 칸이 쓰이지 않는다(값은 지우지 않는다). */}
          {asset.redevIsSuccessorMember !== "yes" && redevPreApprovalExpensesUnused(asset, isFractionalSplit) && (
            <ToneCard tone="amber">
              {asset.transferType === "burdened_gift" && redevAcqMode !== "estimated" ? (
                <p className="text-xs text-amber-900 dark:text-amber-200" data-testid="redev-pre-expense-lump-notice">
                  인가 전 분 필요경비는 개산공제(취득시 기준시가 × 채무비율 × 율 — 「소득세법 시행령」 제163조 제6항)로 계산합니다.
                  부담부증여의 종전 부동산 취득가액을 기준시가로 정하므로 인가 전에 쓴 실제 비용은 계산에 쓰이지 않습니다
                  (「소득세법 시행령」 제166조 제1항 제1호 · 「소득세법」 제97조 제2항 제2호).
                </p>
              ) : (
                <p className="text-xs text-amber-900 dark:text-amber-200" data-testid="redev-pre-expense-lump-notice">
                  인가 전 분 필요경비는 개산공제(취득일 기준시가 × {asset.transferType === "burdened_gift" ? "채무비율 × " : ""}율 — 「소득세법 시행령」 제163조 제6항)로 계산합니다.
                  종전 부동산 취득가액을 환산(같은 영 제166조 제3항)으로 정하므로 필요경비는 개산공제뿐입니다(「소득세법」 제97조 제2항 제2호).
                  인가 전 지출을 포함한 자본적지출·양도비 합계가 환산취득가액과 개산공제의 합계보다 크면 같은 호 단서로 그 합계를 공제하므로,
                  그 비용은 필요경비의 「자본적 지출액」·「양도비」 칸에 넣으세요.
                </p>
              )}
            </ToneCard>
          )}
          {asset.redevIsSuccessorMember !== "yes" && !redevPreApprovalExpensesUnused(asset, isFractionalSplit) && (
            <FieldCard
              label="인가전 분 필요경비"
              field="redevPreApprovalExpenses"
              hint={
                bgPreDeemedThreeWay
                  ? "의제취득일(1985.1.1.) 전 상속·증여 종전자산 — ①·②가 채택되면 채무비율을 곱해 공제하고, ③(§166③ 환산)이 채택되면 개산공제(시행령 §163⑥)를 적용합니다 (소득세법 시행령 §166①1호). ③이 채택되어도 이 금액을 포함한 자본적지출·양도비 합계가 ③과 개산공제의 합보다 크면 그 합계를 공제합니다 (소득세법 §97②2호 단서)."
                  : redevPreApprovalExpensesScenarioDependent(asset)
                    ? REDEV_PRE_APPROVAL_SCENARIO_DEPENDENT_NOTE
                    : undefined
              }
            >
              <CurrencyInput label=""
                value={asset.redevPreApprovalExpenses}
                onChange={(v) => onChange({ redevPreApprovalExpenses: v })}
                hideUnit
              />
            </FieldCard>
          )}
        </div>

        {/*
          소유권이전 고시일은 신축APT 등기 절차의 일부 — subject="apt"(완공 APT 양도, 사례 46)에서만 적용.
          subject="right"(입주권 양도, 사례 36 R-5)는 신축 완공 전 권리 양도이므로 settlementSaleDate 불필요.
        */}
        {/* 3중 패턴 fallback (memory `feedback_store_default_vs_ui_display_fallback`):
            redevSubject 미입력(빈문자열) 시 assetKind="right_to_move_in" → "right", 그 외 → "apt".
            buildRedevelopmentPayload·validateRedevelopmentAsset과 동일 fallback — UI 표시 누락 차단. */}
        {(() => {
          const subjectEff = asset.redevSubject || (asset.assetKind === "right_to_move_in" ? "right" : "apt");
          return asset.redevIsSuccessorMember !== "yes"
            && asset.redevSettlementDirection === "receive"
            && subjectEff === "apt";
        })() && (
          <SettlementAnnouncementDateField asset={asset} onChange={onChange} />
        )}
        <RedevSettlementSeparateCard asset={asset} onChange={onChange} transferDate={transferDate} />

        {/* 사례 48 — 승계조합원 모드 전용: 추가분담금(인가후 필요경비) 입력 슬롯.
            예제 화면 "입주권필요경비" 라벨 매핑. redevPostApprovalExpenses 필드는
            buildRedevelopmentPayload에서 postApprovalExpenses로 합산되어 단순 차감 산식의 필요경비로 사용. */}
        {asset.redevIsSuccessorMember === "yes" && (
          <FieldCard
            label="인가후 필요경비 (추가분담금·등기비·중개수수료 등)"
            hint="승계 이후 납부한 추가분담금 + 등기비·중개수수료 등 인가후 비용 (시행령 §166①1호 인가후 양도차익 산식의 필요경비)"
          >
            <CurrencyInput
              label=""
              value={asset.redevPostApprovalExpenses}
              onChange={(v) => onChange({ redevPostApprovalExpenses: v })}
              hideUnit
            />
          </FieldCard>
        )}

        {/* 미리보기 카드 — useMemo 순수 계산 */}
        {preview && (
          <div className="mt-2 rounded-md bg-violet-100/60 border border-violet-200 p-2 text-xs space-y-1 dark:bg-violet-900/40">
            <p className="font-semibold text-violet-800 dark:text-violet-200">미리보기 — 분양가 (인가후 분 취득가) 자동 산정</p>
            <p className="text-violet-700 dark:text-violet-300">
              분양가 = 권리가액 + 청산금 = <span className="font-mono tabular-nums font-semibold">{preview.salePriceTotal.toLocaleString("ko-KR")}</span>
            </p>
            <p className="text-caption text-violet-700 dark:text-violet-400">
              ※ §166②1호 인가후 분 양도차익 산정 시 양도가액에서 차감되는 분양가. 상단 일반 &ldquo;취득가액&rdquo; 입력 대신 본 값이 자동 사용됩니다.
            </p>
            <p className="text-violet-700 dark:text-violet-300">
              기존건물분 비율: <span className="font-mono">{preview.existingRatio}%</span> /
              청산금분 비율: <span className="font-mono">{preview.settlementRatio}%</span>
            </p>
          </div>
        )}
      </ToneCard>

      {/* ⑤ sky: 인가전 분 종전 부동산 취득가액 — 실가/환산을 **한 섹션에서 라디오로 선택**하고
          고른 쪽 입력 UI만 노출한다(2026-08-13 사용자 지시로 통합).
          종전에는 실가 카드(⑤ sky)와 「환산취득가 사용」 ToggleCard(⑥ rose)가 따로 있어
          모드 전환이 두 카드에 흩어져 있었다.

          모드 값은 기존 `useEstimatedAcquisition` 그대로다 — 신규 필드 없음(API·validate 무변경).
          승계조합원은 취득가액을 상단 자산 카드에서 받으므로 섹션 전체를 숨긴다(종전과 동일). */}
      {/* 부담부증여는 ⑤ 라디오를 쓰지 않는다 — 산정방식은 부담부증여 블록의 K-4/K-5가 정한다(`redevPreApprovalAcqMode`).
          K-5(환산)인 완공 아파트만 §166③ 입력칸을 이 섹션에 띄우고(라디오 없이), 그 밖의 부담부증여는 섹션 전체를 숨긴다
          — 엔진이 §159 안분값을 쓰므로 이 섹션의 실가 칸은 계산에 쓰이지 않는다(⑧도 요구하지 않는다). */}
      {asset.redevIsSuccessorMember !== "yes" && redevAcqMode !== "burdened_gift" && (
        <ToneCard
          tone="sky"
          sectionNum={5}
          title="인가전 분 종전 부동산 취득가액"
          bodyClassName="space-y-2"
        >
          {/* §163⑨ 상속·증여 평가액이 이 섹션의 값보다 우선한다는 표시 (R-10).
              모드 라디오 **위**에 둔다 — 실가·환산 어느 쪽을 골라도 같이 무시되므로
              섹션 전체에 걸리는 사실이다(실측 8조합). */}
          <RedevelopmentSec163_9PriorityNotice asset={asset} />

          {bgPreDeemedThreeWay ? (
            // 의제취득일 전 상속·증여 · 시가 평가 — 산정방식을 고르지 않는다(③ 후보 · 위 안내 · PR-7b-4)
            <p className="text-xs text-sky-800 dark:text-sky-200" data-testid="redev-bg-pre-deemed-sec166-3-notice">
              아래 칸은 ③ §166③ 환산취득가액(평가액 × <Frac top="취득일 기준시가" bottom="관리처분계획 인가일 기준시가" />)의 입력입니다 —
              ①·②와 비교해 큰 금액에 채무비율을 곱합니다. ③은 늘 비교 후보라 ①·②가 있어도 필수입니다.
            </p>
          ) : isRedevCarryoverDonorBasis(asset) ? (
            // 이월과세 — 당초 증여자 취득가액을 확인할 수 있는가는 이월과세 ② 「환산취득가 사용」이 정한다(⑤ 라디오 없음).
            <p className="text-xs text-sky-800 dark:text-sky-200" data-testid="redev-carryover-acq-notice">
              {redevAcqMode === "estimated" ? (
                <>
                  이월과세 「환산취득가 사용」을 켰습니다 — 당초 증여자의 취득가액을 확인할 수 없어 종전 부동산의 취득가액을 「소득세법 시행령」 제166조 제3항
                  (평가액 × <Frac top="취득일 기준시가" bottom="관리처분계획 인가일 기준시가" />)으로 환산합니다. 취득일은 당초 증여자의 취득일입니다(「소득세법」 제97조의2 제1항 제1호). 아래 칸을 입력하세요.
                </>
              ) : (
                <>
                  이월과세 자산은 당초 증여자의 취득가액을 이월과세 「증여자 취득가액」에서 입력합니다(「소득세법」 제97조의2 제1항 제1호). 증여자의 취득가액을 확인할 수 없으면
                  이월과세 「환산취득가 사용」을 켜세요 — 이 섹션에 「소득세법 시행령」 제166조 제3항 환산 칸이 열립니다.
                </>
              )}
            </p>
          ) : asset.transferType === "burdened_gift" ? (
            <p className="text-xs text-sky-800 dark:text-sky-200" data-testid="redev-bg-sec166-3-notice">
              부담부증여 취득가액 산정방식을 「환산취득가액」으로 골랐습니다 — 종전 부동산의 취득가액을 「소득세법 시행령」 제166조 제3항
              (평가액 × <Frac top="취득일 기준시가" bottom="관리처분계획 인가일 기준시가" />)으로 환산하고, 인가전 분 필요경비는 개산공제(같은 영
              제163조 제6항)를 적용합니다. 두 값 모두 채무액 비율로 안분합니다. 자본적지출·양도비가 두 값의 합보다 크면 그 금액을 대신 공제합니다(「소득세법」 제97조 제2항 제2호 단서).
            </p>
          ) : (
            <RadioCardGroup
              name={`redevAcqMode-${asset.assetId}`}
              data-field="useEstimatedAcquisition"
              value={asset.useEstimatedAcquisition ? "estimated" : "actual"}
              onChange={(v) => onChange({ useEstimatedAcquisition: v === "estimated" })}
              options={ACQ_MODE_OPTIONS}
              layout="inline"
            />
          )}

          {redevAcqMode === "carryover_donor" ? null : redevAcqMode === "actual" ? (
            <FieldCard
              label="실거래가 취득가액"
              field="redevActualAcquisitionPrice"
              hint="재개발 관리처분 인가 전 종전 부동산의 실거래가 (§166①1호 인가전 분 차감 기준)."
            >
              <CurrencyInput
                label=""
                value={asset.redevActualAcquisitionPrice}
                onChange={(v) => onChange({ redevActualAcquisitionPrice: v })}
                hideUnit
              />
            </FieldCard>
          ) : isHousingContribEstimatedBranch(asset) ? (
            /* 단독주택 출자 §166③ 2-point 전용 입력 (사례 39) */
            <HousingContribEstimatedSection asset={asset} onChange={onChange} />
          ) : (
            /* 일반 환산 (§166③ + §164⑦ PHD 패턴). 게이트는 `shouldShowRedevValuationSection`
               단일 소스 — ① 기본정보의 면적 위젯이 같은 술어를 쓴다. 복제 금지:
               갈리면 면적 입력 dead-end 또는 미사용 값 입력이 된다. */
            shouldShowRedevValuationSection(asset) && (
              <RedevelopmentValuationSection asset={asset} onChange={onChange} isFractionalSplit={isFractionalSplit} />
            )
          )}
        </ToneCard>
      )}
      {/* 의제취득일 전 매수 원조합원 영 §176조의2④ — ⑤의 방식이 ①을 정한다(일반 취득가액 영역이 숨어 그쪽 카드는 그려지지 않는다) */}
      <PreDeemedPurchaseCard asset={asset} onAssetChange={onChange} />

      {/* §⑤ 거주월수 분리 입력 (사례 45 — 1세대1주택 + 12억 초과) — **완공 APT 양도 전용**.
          「기존주택 거주월수 / 신축주택 거주월수」 분리는 신축 APT가 존재해야 성립한다.
          입주권은 완공 전 권리 양도라 신축 거주가 있을 수 없는데, 게이트가 없으면 그 값이
          `existingResidenceMonths = prior + new`로 합산돼 입주권 LTHD를 부풀린다
          (실측: 신축 거주 120개월만 입력 → LTHD 14% → 68%).
          승계조합원 모드 시에도 숨김 (본 PR 미지원). */}
      {!isRightSubject && asset.redevIsSuccessorMember !== "yes" && (
        <RedevelopmentResidenceSplitSection
          asset={asset}
          onChange={onChange}
          isOneHouseSingle={isOneHouseSingle}
          transferDate={transferDate}
        />
      )}
    </div>
  );
}
