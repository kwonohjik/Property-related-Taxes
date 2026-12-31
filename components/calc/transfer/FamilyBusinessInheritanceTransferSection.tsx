"use client";

/**
 * 가업상속공제 §97의2④ 의제 취득가액 입력 섹션
 *
 * 활성화 조건: acquisitionCause === "inheritance" 이고 ToggleCard ON
 *
 * 4 필수 필드:
 *   - 피상속인 원취득가액 (decedentAcquisitionPrice)
 *   - 상속개시일 현재 자산가액 (inheritanceMarketValue)
 *   - 가업상속공제적용률 (fbDeductionAppliedRate) 0~100% → 0~1 변환
 *   - 상속개시일 (inheritanceDate)
 * 1 선택 필드:
 *   - 피상속인 자본적 지출액 (decedentCapitalExpenditure) — §97의2④1호 base에 가산
 *   (상속인 자본적 지출액은 2026-08-11에 제거했다 — 자산-수준 필요경비와 이중 공제가 된다.)
 *
 * 정책 준수:
 *   - useEffect → store 미러링 금지 (feedback_useeffect_store_mirror_forbidden)
 *   - ToggleCard emerald tone (OFF도 tone 배경 유지)
 *   - CurrencyInput + label prop 사용 (FieldCard 내 CurrencyInput 이중 라벨 회피)
 *   - 800줄 정책 준수 (~180줄)
 */

import { articleModalBasis } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { useState } from "react";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { Button } from "@/components/ui/button";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { DateInput } from "@/components/ui/date-input";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { FamilyBusinessInheritanceHistoryModal } from "./FamilyBusinessInheritanceHistoryModal";
import type { FamilyBusinessInheritancePrefill } from "@/lib/calc/family-business-inheritance-lookup";
// 시점 판정은 엔진 leaf 단일 소스 재사용 (skill single-source-engine-helper)
import { isFamilyBusinessAssetScopeDecreeEra, isFamilyBusinessCgtEra } from "@/lib/tax-engine/data/family-business-cgt-era";
import { calcFamilyBusinessImputedAcquisitionPrice } from "@/lib/tax-engine/transfer-tax-family-business";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { formatFractionPercent } from "@/lib/calc/format-fraction-percent";
import { resolveFamilyBusinessRateFraction } from "@/lib/tax-engine/family-business-applied-rate";
import type { FamilyBusinessRateBasis } from "@/lib/tax-engine/family-business-applied-rate";
import { FamilyBusinessShareBasisBlock } from "./FamilyBusinessShareBasisBlock";
import { familyBusinessSharePercentText, isFamilyBusinessShareMode } from "@/lib/calc/transfer-fb-share-basis";
import { getOwnershipRatio } from "@/lib/calc/transfer-tax-api-asset-basics";
import { scaleFamilyBusinessInheritanceByShare } from "@/lib/tax-engine/family-business-share";

// ── 타입 ──────────────────────────────────────────────────────

interface FamilyBusinessSlice {
  decedentAcquisitionPrice: number;
  inheritanceMarketValue: number;
  fbDeductionAppliedRate: number;  // 0~1
  inheritanceDate: string;
  decedentCapitalExpenditure?: number;
  /** 적용률 법정량 — 있으면 「금액으로 입력」 모드 (F-3) */
  fbRateBasis?: DeductionRatioBasis;
}

type DeductionRatioBasis = Extract<FamilyBusinessRateBasis, { kind: "deduction_ratio" }>;
type RateInputMode = "amount" | "percent";

/** 법정량 → 표시용 0~1 적용률 (분모 0이면 0 — ⑧이 「가업상속 재산가액을 입력하세요」로 막는다) */
function rateOf(basis: DeductionRatioBasis): number {
  return basis.businessEstateValue > 0 ? basis.deductionAmount / basis.businessEstateValue : 0;
}

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  /** 폼-전역 양도일 — K10 이력 조회 모달 가드 (상속개시일 < 양도일) */
  transferDate?: string;
}

// ── 헬퍼 ──────────────────────────────────────────────────────

/**
 * 의제 취득가액 미리보기 — **엔진 leaf를 직접 호출한다**(dual truth 회피).
 *
 * A22(2026-09-02): 종전에는 산식을 복제했고 두 가지가 어긋나 있었다.
 *   ① `decedentCapitalExpenditure`를 **인자로 받지도 않아** 사용자가 hint를 읽고
 *      자본적지출을 입력해도 **화면 숫자가 1원도 움직이지 않았다**.
 *   ② 엔진이 명시적으로 금지한 부동소수 `1 - r`을 그대로 써서 1원 오차가 났다
 *      (`1 - 0.8 = 0.19999999999999996` — 엔진 `:166` 주석이 지목한 바로 그 패턴).
 *
 * 같은 파일이 이미 `isFamilyBusinessAssetScopeDecreeEra`를 엔진에서 재사용하고 있다.
 */
function calcImputedPreview(fb: FamilyBusinessSlice): number {
  return calcFamilyBusinessImputedAcquisitionPrice(
    fb.decedentAcquisitionPrice,
    fb.inheritanceMarketValue,
    fb.fbDeductionAppliedRate,
    fb.decedentCapitalExpenditure ?? 0,
    fb.fbRateBasis,
  );
}

/**
 * 입력 중 draft 문자열 → **퍼센트 단위 숫자**(0~1 소수 아님). 파싱 불가면 null.
 *
 * ⚠️ **클램프하지 않는다** — 클램프는 포커스 아웃 시점의 일이다(Q13). 종전 `parseRateStr`는
 *    매 타건마다 `n > 100 → 1`을 걸어, 「805」를 향해 치는 도중에 **100%로 확정**돼 버렸다.
 *    (그 함수는 이 draft 방식으로 대체되어 소비처가 사라졌다.)
 */
function parseRatePercentDraft(val: string | null): number | null {
  if (val === null) return null;
  const n = parseFloat(val.replace(/[^0-9.]/g, ""));
  return isFinite(n) ? n : null;
}

/** 0~1 소수 → 백분율 문자열 (소수점 4자리까지, 불필요한 0 제거) */
function toRateStr(rate: number): string {
  return (rate * 100).toFixed(4).replace(/\.?0+$/, "") || "0";
}

// ── 메인 컴포넌트 ──────────────────────────────────────────────

export function FamilyBusinessInheritanceTransferSection({ asset, onChange, transferDate }: Props) {
  const isOn = asset.familyBusinessInheritance !== undefined;
  const fb = asset.familyBusinessInheritance;
  const [lookupOpen, setLookupOpen] = useState(false);
  /** 적용률 입력 중 draft — Q13. null이면 store 값을 그대로 표시한다. */
  const [rateDraft, setRateDraft] = useState<string | null>(null);

  /** K10 prefill — 상속세 이력 modal 선택 콜백 */
  function handlePrefillFromHistory(prefill: FamilyBusinessInheritancePrefill) {
    // 기존 decedentAcquisitionPrice·decedentCapitalExpenditure는 보존
    onChange({
      familyBusinessInheritance: {
        decedentAcquisitionPrice: fb?.decedentAcquisitionPrice ?? prefill.decedentAcquisitionPrice,
        inheritanceMarketValue: prefill.inheritanceMarketValue,
        fbDeductionAppliedRate: prefill.fbDeductionAppliedRate,
        inheritanceDate: prefill.inheritanceDate,
        decedentCapitalExpenditure: fb?.decedentCapitalExpenditure,
        // F-3: 이력의 공제액·가업상속 재산가액을 그대로 실어 반올림 없이 곱한다(없으면 % 모드).
        // F-2: 이력에서 산정할 수 없으면(직접입력 모드 등) 빈 금액 입력으로 시작해 사용자 입력을 받는다 —
        //      ⑧이 「가업상속 재산가액을 입력하세요」로 막는다. 부동산은 개인가업 법정량만 받는다(target 필터).
        fbRateBasis:
          prefill.fbRateBasis?.kind === "deduction_ratio"
            ? prefill.fbRateBasis
            : prefill.rateUnavailable
              ? { kind: "deduction_ratio", deductionAmount: 0, businessEstateValue: 0 }
              : undefined,
      },
      // 지분 모드 — 평가액이 바뀌었으니 «물건 전체 기준» 확인을 다시 받는다(UQ-4)
      fbShareBasisConfirmed: false,
    });
  }

  /** ToggleCard ON/OFF 핸들러 — onClick에서 직접 store set (useEffect 미러링 금지) */
  function handleToggle(checked: boolean) {
    if (checked) {
      // ON: 초기값 설정 (상속개시일은 acquisitionDate 자동 채우기)
      onChange({
        familyBusinessInheritance: {
          decedentAcquisitionPrice: 0,
          inheritanceMarketValue: 0,
          fbDeductionAppliedRate: 0,
          inheritanceDate: asset.acquisitionDate || "",
          decedentCapitalExpenditure: undefined,
          // 기본 입력 방식 = 금액(공제금액 ÷ 가업상속 재산가액) — 소수 반올림이 없는 쪽(F-3)
          fbRateBasis: { kind: "deduction_ratio", deductionAmount: 0, businessEstateValue: 0 },
        },
        fbShareBasisConfirmed: false,
      });
    } else {
      // OFF: 필드 제거 (의제 미사용 = 일반 §97 산식)
      onChange({ familyBusinessInheritance: undefined, fbShareBasisConfirmed: false });
    }
  }

  /** fb 필드 partial 업데이트 헬퍼 */
  function patchFb(patch: Partial<FamilyBusinessSlice>) {
    if (!fb) return;
    onChange({ familyBusinessInheritance: { ...fb, ...patch } });
  }

  /** 소령 §163의2③ 개정(양도일 2026.2.27.) 이후인가 — 적용률 hint 분기(날짜가 비었거나 잘못되면 구 규정) */
  const hintDate = toOptionalDate(transferDate || asset.acquisitionDate);
  const newDecreeEra = !!hintDate && isFamilyBusinessAssetScopeDecreeEra(hintDate);

  /** 입력 방식 — 저장 필드 없이 `fbRateBasis` 유무에서 파생 */
  const rateMode: RateInputMode = fb?.fbRateBasis ? "amount" : "percent";

  /** 입력 방식 전환 — onChange에서 직접 쓴다(useEffect 미러링 금지). 금액 모드는 빈칸에서 시작한다. */
  function handleRateModeChange(mode: RateInputMode) {
    if (mode === rateMode) return;
    setRateDraft(null);
    patchFb(
      mode === "amount"
        ? { fbRateBasis: { kind: "deduction_ratio", deductionAmount: 0, businessEstateValue: 0 }, fbDeductionAppliedRate: 0 }
        : { fbRateBasis: undefined },
    );
  }

  /** 금액 모드 입력 — 법정량과 표시용 적용률을 같은 핸들러에서 함께 쓴다(⑧ 정합 술어가 둘을 대조) */
  function patchBasis(patch: Partial<Omit<DeductionRatioBasis, "kind">>) {
    if (!fb?.fbRateBasis) return;
    const next: DeductionRatioBasis = { ...fb.fbRateBasis, ...patch };
    patchFb({ fbRateBasis: next, fbDeductionAppliedRate: rateOf(next) });
  }

  // 의제 취득가액 미리보기 (4필드 모두 입력 시)
  const canPreview =
    fb &&
    fb.decedentAcquisitionPrice > 0 &&
    fb.inheritanceMarketValue > 0 &&
    fb.fbDeductionAppliedRate >= 0 &&
    (!fb.fbRateBasis ||
      (fb.fbRateBasis.businessEstateValue > 0 &&
        fb.fbRateBasis.deductionAmount <= fb.fbRateBasis.businessEstateValue));
  /** 표시용 분수 — 엔진이 곱하는 값과 같다(법정량 또는 소수 6자리 basis) */
  const rateFrac = fb ? resolveFamilyBusinessRateFraction(fb.fbDeductionAppliedRate, fb.fbRateBasis) : null;
  /** 지분 모드 — 미리보기는 엔진과 같은 leaf로 줄인 지분분으로 계산한다(미리보기 = 엔진 = 결과 카드) */
  const shareMode = isFamilyBusinessShareMode(asset);
  const articles = inheritanceDeductionArticles(fb?.inheritanceDate || undefined);
  const sharePct = shareMode ? familyBusinessSharePercentText(asset) : "";
  const scaledFb = fb && shareMode ? scaleFamilyBusinessInheritanceByShare(fb, getOwnershipRatio(asset)).fb : undefined;
  const previewFb: FamilyBusinessSlice | undefined =
    fb && scaledFb
      ? {
          ...fb,
          decedentAcquisitionPrice: scaledFb.decedentAcquisitionPrice,
          inheritanceMarketValue: scaledFb.inheritanceMarketValue,
          decedentCapitalExpenditure: scaledFb.decedentCapitalExpenditure,
        }
      : fb;
  const wholeSuffix = shareMode ? " — 물건 전체 기준" : "";
  const previewValue = canPreview ? calcImputedPreview(previewFb!) : null;
  /**
   * G-1 시점 게이트 — 「소득세법」 부칙(법률 제12169호) §12. 기준일은 **상속개시일**이다.
   *
   * A17(2026-09-02): 종전에는 이 축의 안내가 ⑤에 전혀 없었고, 미충족이어도 미리보기와
   * rose 카드(「반드시 적용됩니다」)가 그대로 렌더됐다 — 단순 누락이 아니라 **적극적 허위
   * 서술**이었다. 엔진은 특례를 통째로 미적용하는데 화면은 반드시 적용된다고 말했다.
   * 엔진 게이트와 **같은 술어**를 쓴다(dual truth 회피).
   */
  const cgtEraOk = fb?.inheritanceDate ? isFamilyBusinessCgtEra(new Date(fb.inheritanceDate)) : true;

  // 겸용주택은 §163⑨ 상속개시일 평가액 직접 산정 경로(CompanionAcqInheritanceBlock 안내 참조)를 쓰고
  // 가업상속공제 의제취득가액(§97의2④)은 겸용 엔진(buildMixedUsePayload)이 미소비 — dead 입력 예방.
  const isMixedUse = !!asset.isMixedUseHouse;

  return (
    <ToggleCard
      tone="emerald"
      checked={isOn}
      onCheckedChange={handleToggle}
      // 겸용이면 켜지 못하되 남은 값은 끌 수 있어야 한다(⑧이 해제를 요구 — 막다른 길 방지)
      disabled={isMixedUse && !isOn}
      disabledReason={isMixedUse && !isOn ? "겸용주택은 가업상속공제 의제취득가액 미지원(범위 밖)" : undefined}
      title="가업상속공제 적용 자산 (소법 §97의2④)"
      description={
        isOn
          ? "의제 취득가액 산식 적용 — 피상속인 원취득가 × 적용률 + 상속개시일 평가액 × (1 − 적용률)"
          : "가업상속공제를 받은 자산 양도 시 의제 취득가액 특례 (소득세법 §97의2④, 소령 §163의2③)"
      }
    >
      {isOn && fb && (
        <div className="space-y-3 mt-2">

          {/* 의제 취득가액 근거 조문 */}
          <div className="flex flex-wrap items-center gap-1.5">
            <LawArticleModal legalBasis="소득세법 §97의2 ④" label="§97의2④" />
            <LawArticleModal legalBasis="소득세법 시행령 §163의2 ③" label="시행령 §163의2③" />
            <LawArticleModal legalBasis="상속세및증여세법 §60" label="상증법 §60" />
            <LawArticleModal legalBasis={articleModalBasis(articles.familyBusiness)} label={articles.familyBusiness} />
          </div>

          {/* K10 — 상속세 이력에서 prefill */}
          <div className="flex items-center justify-between rounded-md border border-emerald-300 bg-emerald-50/60 px-3 py-2 dark:bg-emerald-950/40">
            <div className="text-xs text-emerald-800 dark:text-emerald-200">
              <p className="font-semibold">상속세 이력에서 자동 채우기</p>
              <p className="text-micro text-emerald-700 mt-0.5 dark:text-emerald-400">
                적용률·상속개시일·평가액 자동 채움 (원취득가액은 별도 입력)
              </p>
            </div>
            <Button
              type="button"
              variant="modalLauncher"
              size="xs"
              onClick={() => setLookupOpen(true)}
            >
              📋 이력 조회
            </Button>
          </div>

          <FamilyBusinessInheritanceHistoryModal
            open={lookupOpen}
            onOpenChange={setLookupOpen}
            currentTransferDate={transferDate || asset.acquisitionDate || ""}
            onSelect={handlePrefillFromHistory}
            shareRatioText={shareMode ? sharePct : undefined}
          />

          {shareMode && <FamilyBusinessShareBasisBlock asset={asset} fb={fb} onChange={onChange} />}

          {/* ① 피상속인 원취득가액 */}
          <CurrencyInput
            label={`피상속인 원취득가액 (원)${wholeSuffix}`}
            required
            hint="소법 §97의2④1호 — 피상속인의 취득가액(소법 §97①1호 — 피상속인이 낸 취득세 등 부대비용 포함). 실지거래가액이 원칙이며, 확인할 수 없는 경우에 한정해 매매사례가액·감정가액·환산취득가액을 순차 적용합니다"
            value={String(fb.decedentAcquisitionPrice || "")}
            onChange={(v) => patchFb({ decedentAcquisitionPrice: parseInt(v.replace(/,/g, ""), 10) || 0 })}
          />

          {/* ② 상속개시일 현재 자산가액 */}
          <CurrencyInput
            label={`상속개시일 현재 자산가액 (원)${wholeSuffix}`}
            required
            hint="소법 §97의2④2호 — 상증법 §60·§63에 따라 평가한 가액 (보충적 평가액·기준시가 등)"
            value={String(fb.inheritanceMarketValue || "")}
            onChange={(v) => patchFb({ inheritanceMarketValue: parseInt(v.replace(/,/g, ""), 10) || 0 })}
          />

          {/* ③ 가업상속공제적용률 */}
          <FieldCard
            label="가업상속공제적용률"
            required
            hint={
              /* F-2(A-6): 종전 hint는 시기 구분 없이 「법인가업: 사업관련자산가액/총자산가액」이라 적어,
                 양도일 2026.2.26. 이전(구 ③ — 법인도 공제금액 ÷ 재산가액)에는 틀린 설명이었다.
                 부동산은 개인가업 사업용 자산만 대상이다(법인가업 대상은 주식등 — 소령 §163의2④2호). */
              newDecreeEra ? (
                <>
                  소령 §163의2③1호 — <Frac top="가업상속공제금액" bottom="가업상속 재산가액" />. 법인가업의 주식은
                  주식 양도 화면에서 입력하세요(소령 §163의2④2호).
                </>
              ) : (
                <>
                  구 소령 §163의2③ — <Frac top="가업상속공제금액" bottom="가업상속 재산가액" />
                </>
              )
            }
          >
            {/*
              🔴 **소수점을 입력할 수 없었다** (2026-09-05 · 코드리뷰 Q13).

              저장값이 0~1 소수라 매 타건마다 파싱(문자열→소수) →
              `toRateStr`(소수→문자열) 왕복을 거쳤다. 「80.5」를 치려고 「80.」까지 가면
              `parseFloat("80.") = 80` → `toRateStr(0.8) = "80"`이 되어 **찍은 소수점이
              곧바로 지워졌다**. 게다가 「805」를 향해 치는 도중 `n > 100 → 1` 클램프가 걸려
              **입력 중에 100%로 확정**됐다.

              ⇒ 이 섹션 안에 **로컬 draft**를 둔다(1파일·범위 transfer·회귀 최소).
                공용 `DecimalInput`을 건드리면 면적·연수 등 다수 소비처를 함께 흔들고,
                폼 필드를 신설하면 이 하나를 위해 14지점을 여는 셈이 된다.

              · 입력 중 — draft가 화면을 잡고, **범위 안(0~100)일 때만** store에 쓴다.
              · 포커스 아웃 — 클램프해 확정한다(`onBlur`는 버블링되므로 래퍼에서 받는다.
                공용 컴포넌트에 prop을 새로 뚫지 않는다).
            */}
            <RadioCardGroup<RateInputMode>
              name={`fb-rate-mode-${asset.assetId}`}
              tone="emerald"
              layout="inline"
              value={rateMode}
              onChange={handleRateModeChange}
              aria-label="가업상속공제적용률 입력 방식"
              data-testid="fb-rate-mode"
              options={[
                {
                  value: "amount",
                  label: "금액으로 입력",
                  description: <Frac top="가업상속공제금액" bottom="가업상속 재산가액" />,
                  testId: "fb-rate-mode-amount",
                },
                { value: "percent", label: "% 직접 입력", testId: "fb-rate-mode-percent" },
              ]}
            />
            {fb.fbRateBasis ? (
              <div className="mt-2 space-y-2">
                <CurrencyInput
                  label="가업상속공제금액 (원)"
                  hint={`상속세 과세가액에서 공제한 가업상속공제액(${articles.familyDefinition})${shareMode ? " — 상속인 단위 금액이라 지분율을 곱하지 않습니다" : ""}`}
                  value={String(fb.fbRateBasis.deductionAmount || "")}
                  onChange={(v) => patchBasis({ deductionAmount: parseInt(v.replace(/,/g, ""), 10) || 0 })}
                />
                <CurrencyInput
                  label="가업상속 재산가액 (원)"
                  hint={`${articles.familyDefinition}${articles.familyDefinition.startsWith("구 ") ? "" : " 각 호 외의 부분 전단"}에 따른 가업상속 재산가액`}
                  value={String(fb.fbRateBasis.businessEstateValue || "")}
                  onChange={(v) => patchBasis({ businessEstateValue: parseInt(v.replace(/,/g, ""), 10) || 0 })}
                />
                {rateFrac && fb.fbRateBasis.businessEstateValue > 0 && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300" data-testid="fb-rate-from-amount">
                    가업상속공제적용률 = {formatFractionPercent(rateFrac.numerator, rateFrac.denominator)}% (금액 비율 그대로 계산 — 소수 반올림 없음)
                  </p>
                )}
              </div>
            ) : (
            <div
              onBlur={() => {
                const n = parseRatePercentDraft(rateDraft);
                if (n !== null) {
                  patchFb({ fbDeductionAppliedRate: Math.min(Math.max(n, 0), 100) / 100 });
                }
                setRateDraft(null);
              }}
            >
              <DecimalInput
                unit="%"
                value={rateDraft ?? toRateStr(fb.fbDeductionAppliedRate)}
                onChange={(v) => {
                  setRateDraft(v);
                  const n = parseRatePercentDraft(v);
                  // 범위 밖은 **쓰지 않는다** — 종전에는 여기서 100%로 확정돼 버렸다.
                  if (n !== null && n >= 0 && n <= 100) {
                    patchFb({ fbDeductionAppliedRate: n / 100 });
                  }
                }}
                placeholder="적용률 (0~100)"
              />
            </div>
            )}
          </FieldCard>

          {/* ④ 상속개시일 */}
          <FieldCard
            label="상속개시일"
            required
            hint="의제 취득가액 산정 근거 일자 (상속개시일 = 피상속인 사망일)"
          >
            <DateInput
              value={fb.inheritanceDate}
              onChange={(v) => patchFb({ inheritanceDate: v })}
            />
          </FieldCard>

          {/* ⑤ 피상속인 자본적 지출액 (선택) */}
          <CurrencyInput
            label={`피상속인 자본적 지출액 (원) — 선택${shareMode ? " · 물건 전체 기준" : ""}`}
            hint="피상속인이 보유 기간 중 지출한 인테리어·증축 등. 소법 §97의2④1호의 취득가액에 합산되어 가업상속공제적용률이 곱해집니다 — 없으면 비워두세요"
            value={String(fb.decedentCapitalExpenditure ?? "")}
            onChange={(v) => {
              const n = parseInt(v.replace(/,/g, ""), 10);
              patchFb({ decedentCapitalExpenditure: isFinite(n) && n > 0 ? n : undefined });
            }}
          />

          {/* 상속인 자본적 지출액은 자산-수준 필요경비로 일원화 (2026-08-11).
              여기에 별도 입력구를 두면 자산-수준 입력과 이중 공제가 되고, 그것을 validation으로
              막으면 "UI 통과 ↔ validate 차단" 모순이 생긴다. */}
          <p className="text-xs text-muted-foreground">
            상속인이 상속 취득 후 지출한 자본적 지출(소법 §97①2호)은 이 카드가 아니라
            <strong> 자산의 필요경비 입력란</strong>에 적으세요.
          </p>

          {/* G-2/G-3 — 대상 자산 범위. 판정 근거가 양도일에 따라 갈린다(계획서 §3.3).
              세액 게이트가 아니라 안내다 — "이 자산이 공제받은 자산인가"는 이 카드를 켜는
              행위로 이미 선언되므로, 별도 토글을 두면 같은 선언을 두 번 받게 된다. */}
          <p className="text-xs text-muted-foreground">
            {(() => {
              const basis = transferDate || asset.acquisitionDate;
              if (!basis) return "대상 자산은 가업상속공제를 실제로 받은 자산에 한정됩니다.";
              return isFamilyBusinessAssetScopeDecreeEra(new Date(basis))
                ? "대상 자산은 개인가업의 사업용 자산 또는 법인가업의 주식등입니다 (소득세법 시행령 §163의2④)."
                : // 계획서 V-1: 종전 문구가 인용하던 판례는 판례 검색에서 확인되지 않아 근거로 쓰지 않는다.
                  "대상 자산은 가업상속공제를 실제로 받은 자산에 한정됩니다 (소득세법 §97의2④ 「가업상속공제가 적용된 자산」 · 소득세법 시행령 §163의2④ 시행 전 양도분 — 대상 범위의 해석 근거 확인 필요).";
            })()}
            {" "}공제받지 않은 자산이 섞여 있으면 자산을 나누어 입력하세요.
          </p>

          {/* G-1 미충족 안내 — 이때는 미리보기·강제적용 카드를 함께 끈다(A17). */}
          {!cgtEraOk && (
            <div className="rounded-md border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 dark:bg-amber-950/40">
              <p className="font-semibold">§97의2④ 의제 취득가액 특례 미적용</p>
              <p className="mt-0.5">
                상속개시일이 2014.1.1. 전이라 「소득세법」 부칙(법률 제12169호) §12의 적용 대상이
                아닙니다. 일반 §97 산식으로 계산됩니다.
              </p>
            </div>
          )}

          {/* 의제 취득가액 미리보기 */}
          {cgtEraOk && previewValue !== null && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs space-y-1 dark:bg-emerald-950/40">
              <p className="font-semibold text-emerald-800 dark:text-emerald-200">의제 취득가액 미리보기 (소법 §97의2④){shareMode ? ` — 내 지분 ${sharePct} 분` : ""}</p>
              <p className="text-emerald-700 dark:text-emerald-300">
                {/* 🔴 자본적지출이 있으면 **괄호로 묶는다** (2026-09-07 대장 재대조).
                    엔진은 `(원취득가 + 자본적지출) × 적용률`인데 괄호가 없으면
                    「원취득가 + (자본적지출 × 적용률)」로 읽힌다 — 산식이 거짓이 된다. */}
                피상속인 {previewFb!.decedentCapitalExpenditure ? "(" : ""}원취득가액{" "}
                {previewFb!.decedentAcquisitionPrice.toLocaleString("ko-KR")}
                {previewFb!.decedentCapitalExpenditure
                  ? ` + 자본적지출 ${previewFb!.decedentCapitalExpenditure.toLocaleString("ko-KR")})`
                  : ""}
                {" × "}{formatFractionPercent(rateFrac!.numerator, rateFrac!.denominator)}%
                {" + "}상속개시일 평가액 {previewFb!.inheritanceMarketValue.toLocaleString("ko-KR")}
                {" × "}{formatFractionPercent(rateFrac!.denominator - rateFrac!.numerator, rateFrac!.denominator)}%
                {" = "}
                <strong>{previewValue.toLocaleString("ko-KR")}</strong>
              </p>
              <p className="text-micro text-emerald-700 dark:text-emerald-400">
                ※ 최종 의제 취득가액은 계산 결과로 확인하세요.
              </p>
            </div>
          )}

          {/* §97의2④ 강제 적용 안내 — G-1 충족 시에만(A17: 미충족 시 허위 서술이 된다) */}
          {cgtEraOk && (
          <div className="rounded-md border border-rose-200 bg-rose-50/60 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 dark:bg-rose-950/40">
            <p className="font-semibold">소법 §97의2④ 본문 강제 적용</p>
            <p className="mt-0.5">
              의제 취득가액이 일반 §97 취득가액과 달라도 반드시 적용됩니다.
              의제 산식 결정세액이 일반 산식보다 높은 경우 그 차액은 가업상속 사후관리로 상속세를 부과할 때 상속세 산출세액에서 공제됩니다({shortArticle(articles.familyCgtCredit)}).
            </p>
          </div>
          )}

        </div>
      )}
    </ToggleCard>
  );
}
