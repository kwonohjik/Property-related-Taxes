"use client";

/**
 * RedevelopmentRightExemptionSection — 1세대1입주권 비과세 카드 (사례 36)
 *
 * ## 🔄 **판정 메뉴 전용**이다 (P6-c-1)
 *
 * 편집하는 4필드(`redevExemptionEligibleAtApproval`·`redevOtherHouseAcquisitionDate`·
 * `redevPriorHouseHoldingMonths`·`redevPriorHouseResidenceMonths`)는 **전부 §89①4호 판정
 * 사실**이고 세액 산식 입력이 하나도 없다 — §166 3분할은 `RedevelopmentBlock`이 갖는다.
 * 계산기 마운트(`RedevelopmentBlock.tsx`)를 없애고 그 자리에 읽기 전용 요약을 뒀다.
 *
 * ➕ E-3 후속: `redevApprovalDate`(입주권 관리처분계획인가일)도 편집한다 — 분양권 요건 연혁
 *    (법률 제18578호 부칙 제7조②·③)에 필요하다. 이 필드는 계산기 `RedevelopmentBlock`의 §166
 *    **산식 입력**이기도 해 두 화면이 한 값을 나눠 갖는다(아래 「중과 축 없음」은 위 4필드 얘기다).
 *
 * ⚠️ 종전의 `mode="full"|"facts"` prop은 **지웠다**. `full`이 걷어내던 것은 §95② 장기보유
 *    특별공제 구조 안내(세액 맥락)였는데, 그것은 **계산기가 말해야 할 것**이라 컴포넌트에서
 *    꺼내 `ImportedRedevRightFactsCard`로 옮겼다. 소비자가 하나뿐인 분기를 남겨 두면
 *    아무 테스트도 그것이 맞는지 말해 주지 않는다(계획서가 `calc` 모드를 미리 만들지 않은 이유와 같다).
 *
 * 🔴 **중과 축 없음(실측)**: 위 4필드 중 `multi-house-surcharge*`에 도달하는 것은 하나도 없다.
 *    소비처는 ④ 변환 2곳(`transfer-tax-api-redev.ts`·`one-house-exemption-api.ts`)과
 *    ⑧ 형식검증 1곳뿐이다 — P6-b의 §155⑧·합가와 달리 비과세 전용 축이다.
 *
 * assetKind="right_to_move_in" && redevSubject="right" 시 진입.
 * §89①4호 **가목·나목** 비과세 요건 자기선언 + C-1 안전장치 3종.
 * (나목은 2026-08-25 신설 — C1-03. 「그 1주택 취득일부터 3년 이내」 판정용 DateInput 포함)
 *
 * 구조:
 *  §0-A  sky:    입주권 양도 안내 카드 (LTHD 대상 인가전 차익만)
 *  §⑥    violet: 1세대1입주권 비과세 카드
 *    ├── ToggleCard (redevExemptionEligibleAtApproval 기존 필드 재사용)
 *    ├── 보유·거주 월수 입력 (DecimalInput — 월수, 정수)
 *    ├── 입주권 관리처분계획인가일 (DateInput — 분양권 요건 연혁 · E-3 후속)
 *    ├── 나목 — 세대 보유 1주택 취득일 (DateInput)
 *    ├── 고가 기준금액 초과 자동 안내 (contractTotalPrice > 양도일 기준금액 — E-3 · S13-9)
 *    ├── (a) useMemo 자동 검증 → (b) rose 경고 카드 조건부 노출
 *    └── (c) 면책 문구 (토글 ON 시만)
 *
 * 정책:
 *  - DecimalInput 사용 (월수는 CurrencyInput 부적합 — feedback_decimal_input)
 *  - useEffect → store 미러링 금지 (모든 계산은 useMemo)
 *  - 자동 안분 fallback 금지 (미입력 시 validate 차단)
 *  - OFF 시에도 violet tone 배경 유지 (feedback_toggle_card_visibility)
 */

import { useMemo } from "react";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { DateInput } from "@/components/ui/date-input";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { oneRightHighValueThresholdForDisplay } from "@/lib/calc/high-value-threshold-display";
import { TempTwoHouseDelayReasonInput } from "@/components/calc/transfer/TempTwoHouseDeadlineExceptionInputs";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  /**
   * 폼-전역 wasRegulatedAtAcquisition — 조정대상지역 취득 여부.
   * C-1 (a) 거주요건 경고 가드에서 사용 (「소득세법 시행령」 §154① 괄호).
   *
   * ⚠️ **기본값 `false`는 「비조정대상지역」이 아니라 「모름」이다.** 프로덕션 경로가
   *    이 prop을 넘기지 않던 동안 거주 경고가 **한 번도 뜨지 않았다**(U1-03).
   *    호출부는 반드시 폼-전역 값을 명시 전달할 것 —
   *    anchor `redev-right-exemption-prop-wiring.anchor.test.tsx`가 프로덕션 경로에서 지킨다.
   */
  wasRegulatedAtAcquisition?: boolean;
  /**
   * 폼-전역 양도(예정)일 — 고가 기준금액(6억·9억·12억)을 고르는 데만 쓴다(E-3).
   * 엔진 `applyOneRightExemption`과 같은 leaf를 부른다. 미전달·빈값이면 현행 12억.
   */
  transferDate?: string;
  /**
   * 판정 메뉴의 「예상 양도가액」(`form.contractTotalPrice`) — 12억(연혁상 6억·9억) 초과 안내를 켜는 값.
   * 판정 메뉴에는 자산-수준 양도가액 입력 칸이 없다(`Step3`의 가격 칸이 유일). 미전달·빈값이면 안내를 띄우지 않는다.
   */
  contractTotalPrice?: string;
}

export function RedevelopmentRightExemptionSection({
  asset,
  onChange,
  wasRegulatedAtAcquisition = false,
  transferDate,
  contractTotalPrice,
}: Props) {
  const isRightSubject =
    asset.assetKind === "right_to_move_in" && (asset.redevSubject === "right" || !asset.redevSubject);

  // ── C-1 (a) 자동 검증 useMemo ──
  const warningState = useMemo(() => {
    if (!isRightSubject) return null;
    // 경고는 **자기선언을 검증**하는 것이므로 선언(토글 ON = `"yes"`)이 전제다.
    // 종전 조건은 `"yes"`에 더해 빈값도 포함했으나, 그때는 토글 OFF가 `"no"`를 기록해
    // 빈값 = "아직 토글을 건드리지 않음"이었고 월수 입력칸(토글 children)도 열린 적이
    // 없어 `> 0` 경고가 발동할 수 없었다 — 실질 무의미한 가지였다.
    // 이제 OFF가 빈값을 기록하므로(:134 주석) 빈값을 남겨두면 **토글을 끈 뒤에도
    // 경고 카드가 남는다**. 빈값을 제외해 종전의 "OFF면 경고 없음" 동작을 보존한다.
    if (asset.redevExemptionEligibleAtApproval !== "yes") return null;

    const holdingMonths = parseDecimal(asset.redevPriorHouseHoldingMonths);
    const residenceMonths = parseDecimal(asset.redevPriorHouseResidenceMonths);

    const holdingWarning = holdingMonths > 0 && holdingMonths < 24;
    const residenceWarning =
      wasRegulatedAtAcquisition && residenceMonths > 0 && residenceMonths < 24;

    if (!holdingWarning && !residenceWarning) return null;
    return { holdingWarning, residenceWarning };
  }, [
    isRightSubject,
    asset.redevExemptionEligibleAtApproval,
    asset.redevPriorHouseHoldingMonths,
    asset.redevPriorHouseResidenceMonths,
    wasRegulatedAtAcquisition,
  ]);

  /**
   * ── 12억 초과 안내 ──
   *
   * 🔴 이 화면(판정 메뉴 ③ 양도 예정)이 사용자에게서 받는 양도가액은 `form.contractTotalPrice` **하나**다.
   *    종전에는 `asset.actualSalePrice`를 읽었는데(U1-03 → P6-c-1 이관 뒤) 판정 메뉴에는 그 칸이 없어
   *    **어떤 가격에서도 안내가 뜨지 않았다**(S13-9). 호출부(`Step3`)가 폼-전역 값을 prop으로 넘긴다 —
   *    prop이 빠지면 안내가 조용히 사라지므로 `redev-right-exemption-prop-wiring` anchor가 프로덕션 경로에서 지킨다.
   *
   * ⚠️ 안내·경고 전용이라 계산에는 영향이 없다(§89①4호 단서 판정은 엔진이 한다).
   */
  const highValue = oneRightHighValueThresholdForDisplay(transferDate);
  const isHighValue = useMemo(
    () => parseAmount(contractTotalPrice ?? "") > highValue.amount,
    [contractTotalPrice, highValue.amount],
  );

  const isToggleOn = asset.redevExemptionEligibleAtApproval === "yes";
  const isLandContributed = asset.redevOriginalAssetType === "land";

  // 가시성: subject="right" 전용 섹션
  if (!isRightSubject) return null;

  return (
    <div className="space-y-3">
      {/* §⑥ violet: 1세대1입주권 비과세 카드 */}
      <ToneCard tone="violet" sectionNum="⑥" bodyClassName="space-y-3" title="1세대1입주권 비과세 요건 (§89①4호)">
        <div className="flex flex-wrap items-center gap-1.5">
          <LawArticleModal legalBasis="소득세법 §89 ① 4호" label="§89①4호" />
          <LawArticleModal legalBasis="소득세법 §89 ① 3호" label="§89①3호 가목" />
          <LawArticleModal legalBasis="소득세법 시행령 §154" label="시행령 §154" />
        </div>

        {/* §89①4호 본문 「기존주택을 소유하는 세대」 — 출자 자산(#13 · 판정 메뉴 반영 2026-10-12). 계산기 §166 「출자 자산」과
            같은 필드(`redevOriginalAssetType`)다 — 두 화면이 한 값을 나눠 갖는다(인가일과 같은 방식).
            자기선언 토글 밖에 둔다 — 출자 자산은 사실이고, 토글을 꺼도 판정 사유(토지 출자)에 쓰이므로 화면에서 보여야 한다. */}
        <FieldCard
          label="조합에 출자한 자산"
          field="redevOriginalAssetType"
          hint="토지만 출자했다면 같은 세대가 철거 대상 건물(기존주택)을 소유한 경우에만 §89①4호 비과세가 성립합니다(재산세과-1748). 계산기의 출자 자산과 같은 값입니다."
        >
          <RadioCardGroup
            name={`redevOriginalAssetType-${asset.assetId}`}
            value={asset.redevOriginalAssetType || "housing"}
            onChange={(v) => onChange({ redevOriginalAssetType: v as "land" | "housing" })}
            options={[
              { value: "housing", label: "주택(건물) 출자", description: "철거 대상 건물(기존주택)과 그 부수토지를 출자했습니다." },
              { value: "land", label: "토지만 출자", description: "건물 없이 토지만 출자했습니다 — 아래에서 같은 세대의 건물 소유를 선언합니다." },
            ]}
            layout="inline"
          />
        </FieldCard>

        {/* ⚠️ OFF는 `""`(자동 판정)다 — `"no"`가 아니다.
            이 필드는 3-state(`"" | "yes" | "no"`)이고 세 값이 엔진에서 각각 다른 뜻이다.
            `"no"`는 `redevelopment-lthd.ts:119-122`에서 `isOneHouseSingle`을 강제 false로
            내려 LTHD 표2(최대 80%)를 표1(최대 30%)로 강등하지만 `""`는 강등하지 않는다.
            토글은 2-state라 `""`와 `"no"`를 똑같이 OFF로 표시하므로, OFF에 `"no"`를 쓰면
            **같은 화면 상태에서 세액이 갈린다**(실측 +30,800,000원 — anchor 참조).
            §89①4호 가목 자기선언의 OFF는 "선언하지 않음"이지 인가일 기준 미충족의 적극적
            선언이 아니다 → 불리 적용의 법 근거가 없다.
            `"no"` 입력은 3-state를 온전히 표현하는 `ExemptionAtApprovalCard`의
            RadioCardGroup(`RedevelopmentBlock.tsx:598`)이 담당한다.
            anchor: `__tests__/components/redev-exemption-toggle-tri-state.anchor.test.tsx` */}
        <p className="text-caption text-muted-foreground" data-testid="redev-right-rental-4ho-hint">
          삭제 전 §154①4호(2019.12.16. 이전 임대사업자 등록 신청) 요건을 갖춘 종전주택도 거주기간 제한이 없습니다.
        </p>
        <ToggleCard
          tone="violet"
          checked={isToggleOn}
          onCheckedChange={(v) =>
            onChange({ redevExemptionEligibleAtApproval: v ? "yes" : "" })
          }
          title="인가일 현재 §89①3호 가목 요건 충족 (자기선언)"
          description="양도일 현재 1세대1입주권 + 인가일 기준 종전주택(철거 대상 건물)을 본인이나 같은 세대원이 소유하고 보유 2년 이상 (조정대상지역 취득 시 거주 2년 이상 — 상생임대주택(§155의3) 요건을 갖춘 종전주택은 거주기간 제한 없음)."
        >
          <div className="space-y-3 pt-1">
            <FieldCard
              label="인가일 기준 종전주택 보유 월수"
              hint="개월 단위 정수. 인가일 이후에도 철거되지 않고 사실상 주거용으로 사용한 기간이 있으면 그 기간까지 합산해 입력하세요 (사전-2019-법령해석재산-0739 — 철거 후 기간은 제외)."
            >
              <DecimalInput
                value={asset.redevPriorHouseHoldingMonths}
                onChange={(v) => onChange({ redevPriorHouseHoldingMonths: v })}
                placeholder="인가일까지 보유 개월 수"
              />
            </FieldCard>

            <FieldCard
              label="인가일 기준 종전주택 거주 월수"
              field="redevPriorHouseResidenceMonths"
              hint="개월 단위 정수. 보유 월수와 마찬가지로 인가일 이후 철거 전 사실상 주거용으로 사용·거주한 기간을 합산합니다 (사전-2019-법령해석재산-0739). 이 값은 장기보유특별공제 계산에도 쓰입니다."
            >
              <DecimalInput
                value={asset.redevPriorHouseResidenceMonths}
                onChange={(v) => onChange({ redevPriorHouseResidenceMonths: v })}
                placeholder="인가일까지 거주 개월 수"
              />
            </FieldCard>

            {/* 입주권 관리처분계획인가일 — 분양권 요건 연혁(법률 제18578호 부칙 제7조②·③ · E-3 후속).
                계산기 §166 입력과 같은 필드(`redevApprovalDate`)다 — 두 화면이 한 값을 나눠 갖는다. */}
            <FieldCard
              label="양도하는 입주권의 관리처분계획인가일"
              field="redevApprovalDate"
              hint="인가일 뒤에 취득한 승계 입주권인지, 2022.1.1. 이후 취득한 분양권에 요건을 적용할지 판정합니다. 소규모정비는 사업시행계획인가일을 넣으세요."
            >
              <DateInput
                value={asset.redevApprovalDate}
                onChange={(v) => onChange({ redevApprovalDate: v })}
              />
            </FieldCard>

            {/* §89①4호 본문 — 철거 대상 건물(기존주택)을 본인·같은 세대원이 소유해야 한다(#13). 토지만 출자한 경우에만 묻는다
                (선언이 없으면 불성립 + 확인 필요). 인가일과 양도일 두 시점 모두로 묻는다(재산세과-1748). */}
            {isLandContributed && (
            <FieldCard
              label="철거 대상 건물(기존주택)의 세대 소유 (본문)"
              field="redevLandHouseholdOwnedBuilding"
              hint="철거 대상 건물(기존주택)을 인가일과 양도일 두 시점 모두 본인이나 같은 세대원이 소유해야 합니다."
            >
              <RadioCardGroup
                name={`redevLandHouseholdOwnedBuilding-${asset.assetId}`}
                value={asset.redevLandHouseholdOwnedBuilding || ""}
                onChange={(v) => onChange({ redevLandHouseholdOwnedBuilding: v as "" | "yes" | "no" })}
                options={[
                  { value: "", label: "모름", description: "아직 모릅니다. 비과세를 적용하지 않습니다(확인 필요)." },
                  { value: "yes", label: "예 — 인가일·양도일 모두 같은 세대가 소유", description: "인가일과 양도일 두 시점 모두 같은 세대가 건물을 소유 — 위 요건 선언대로 판정합니다." },
                  { value: "no", label: "아니오 — 다른 세대 소유", description: "건물은 다른 세대 소유이거나 양도 전에 세대가 갈라졌습니다 — 비과세 불성립." },
                ]}
                layout="inline"
              />
            </FieldCard>
            )}

            {/* §89①4호 나목 — 그 1주택의 취득일 (기한 요건 판정 — 양도일 연혁 1년·2년·3년) */}
            <FieldCard
              label="세대 보유 1주택의 취득일 (나목)"
              field="redevOtherHouseAcquisitionDate"
              hint="입주권 외에 주택 1채를 보유한 경우만 입력합니다. 그 취득일부터 3년(2012.6.28. 이전 양도 2년 · 2008.11.27. 이전 1년 · 2005년 이전 없음) 이내 양도해야 합니다. 0채(가목)면 비워 두세요."
            >
              <DateInput
                value={asset.redevOtherHouseAcquisitionDate}
                onChange={(v) => onChange({ redevOtherHouseAcquisitionDate: v })}
              />
            </FieldCard>

            {/* §89①4호 나목 괄호 「3년 이내에 양도하지 못하는 경우로서 대통령령으로 정하는 사유」 = 시행령 §155⑱ 1~5호.
                이 칸이 없으면 사유가 있어도 3년을 넘긴 나목이 조용히 불성립한다(S05-4). 취득일을 넣은 뒤 3년이 지난
                경우에 의미가 있고, 사유는 「그 1주택을 취득한 날부터 3년이 되는 날 현재」 기준이다. */}
            <TempTwoHouseDelayReasonInput
              form={{
                disposalDelayReason: asset.redevOtherHouseDisposalDelayReason ?? "",
                disposalDelayDisposedByThatMethod: asset.redevOtherHouseDisposalDelayDisposedByThatMethod === true,
              }}
              onChange={(p) =>
                onChange({
                  ...(p.disposalDelayReason !== undefined
                    ? { redevOtherHouseDisposalDelayReason: p.disposalDelayReason as AssetForm["redevOtherHouseDisposalDelayReason"] }
                    : {}),
                  ...(p.disposalDelayDisposedByThatMethod !== undefined
                    ? { redevOtherHouseDisposalDelayDisposedByThatMethod: p.disposalDelayDisposedByThatMethod }
                    : {}),
                })
              }
              // 양도일 연혁(호 신설 · 「그 방법으로 양도」)을 엔진과 같은 leaf로 가린다(D-06 — 종전에는 양도일을 넘기지 않았다).
              transferDate={transferDate}
              variant="na"
              name={`redevOtherHouseDisposalDelayReason-${asset.assetId}`}
              newHouseLabel="그 1주택"
              label="3년 이내 양도하지 못한 사유 (나목 괄호 · 시행령 §155⑱)"
              effectNote="해당 시 3년을 넘겨 양도해도 나목 요건을 충족한 것으로 봅니다(취득일 입력 필요). 선택하지 않으면 사유가 없는 것으로 봅니다."
            />

            {/* 보유 상황 안내 — 단계 번호를 쓰지 않는다(재배치 때 ②→③으로 어긋났다, S13-9). */}
            <div className="rounded-md border border-violet-200 bg-violet-100/50 p-2.5 text-caption text-violet-900 leading-relaxed dark:text-violet-200 dark:bg-violet-900/40">
              <p className="font-semibold">
                「보유 주택·권리」 단계 입력 필요
              </p>
              <p className="mt-0.5">
                §89①4호는 <span className="font-semibold">가목·나목 중 하나</span>를 충족하면 비과세됩니다.
                두 목 모두 <span className="font-semibold">세대 보유 분양권이 없을 것</span>을 요구합니다
                (2022.1.1. 이후 인가된 입주권에 한해 2022.1.1. 이후 취득한 분양권).
                <br />
                <span className="font-semibold">가목</span> — 양도일 현재 다른 주택 또는 분양권을 보유하지 아니할 것
                → 「보유 주택」 명부를{" "}
                <span className="font-semibold">비워 둘 것(0채)</span>.
                <br />
                <span className="font-semibold">나목</span> — 1입주권 외에 1주택을 보유(분양권 미보유)하고, 그 1주택
                취득일부터 <span className="font-semibold">3년 이내</span>에 입주권을 양도할 것
                → <span className="font-semibold">명부에 주택 1채</span> + 위 취득일 입력
                (기한은 양도일에 따라 1·2·3년 — 2005.12.31. 이전 양도분은 가목만).
                <br />
                어느 목이든 <span className="font-semibold">세대 보유 입주권 수 = 1개(양도 대상 포함)</span>여야
                합니다. <span className="font-semibold">양도하는 입주권은 목록에 넣지 마세요</span> — 자동으로 1개를 셉니다
                (목록에는 그 밖의 입주권만).
              </p>
            </div>

            {/* 고가 기준금액 초과 자동 안내 (양도일 연혁 — E-3) */}
            {isHighValue && (
              <div className="rounded-md border border-violet-300 bg-violet-100/70 p-2.5 text-caption text-violet-900 dark:text-violet-200 dark:bg-violet-900/40">
                <p className="font-semibold">양도가액 {highValue.label} 초과 → §89①4호 각 목 외의 부분 단서 안분과세 적용</p>
                <p className="mt-0.5">
                  비과세 요건 충족 시 전액 비과세가 아닌 {highValue.label} 초과분에 대해 과세됩니다 (§95③ + 시행령 §160 준용).
                  안분 상세는 결과 화면에서 확인하세요.
                </p>
                {isLandContributed && asset.redevLandHouseholdOwnedBuilding === "yes" && (
                  <p className="mt-0.5" data-testid="land-right-high-value-166-notice">
                    토지만 출자한 입주권이라 계산기의 토지 출자 산식(「소득세법 시행령」 §166)이 같은 세대가 가진 건물분을 반영하지 못할 수 있습니다 — 확인 필요.
                  </p>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <LawArticleModal legalBasis="소득세법 §95 ③" label="§95③" />
                  <LawArticleModal legalBasis="소득세법 시행령 §160" label="시행령 §160" />
                </div>
              </div>
            )}

            {/* C-1 (c) 면책 문구 — 토글 ON 시만 노출 */}
            <p className="text-micro text-muted-foreground leading-relaxed">
              본 토글은 사용자 자기선언이며 인가일 기준 보유·거주요건 충족 여부는 §89①3호 가목·시행령 §154에 따라
              별도 세무서 판단이 적용될 수 있습니다. 본 계산기 결과는 세무대리·세무서 확인을 대체하지 않습니다.
            </p>
          </div>
        </ToggleCard>

        {/* C-1 (b) rose 경고 카드 — 조건부 노출 (차단 아님, 자기선언 우선) */}
        {warningState && (
          <div className="rounded-md border border-rose-300 bg-rose-50/70 p-2.5 text-caption text-rose-900 space-y-1 dark:text-rose-200 dark:bg-rose-950/40">
            <p className="font-semibold">⚠️ 비과세 요건 미충족 가능성</p>
            {warningState.holdingWarning && (
              <p>
                · 보유 월수 {asset.redevPriorHouseHoldingMonths}개월 — §89①3호 가목 보유 24개월 미만.
                비과세 적용 시 사후 가산세(국세기본법 §47의2~5 무신고·과소신고 가산세) 리스크가 있습니다.
              </p>
            )}
            {warningState.residenceWarning && (
              <p>
                · 거주 월수 {asset.redevPriorHouseResidenceMonths}개월 — 조정대상지역 취득으로 거주 24개월 미만.
                거주 요건 미충족 시 비과세 불인정될 수 있습니다.
              </p>
            )}
            <p className="text-rose-700 text-micro dark:text-rose-300">
              ※ 차단 아님 — 토글 ON 유지 가능. 자기선언 우선. 세무 전문가 확인 권장.
            </p>
          </div>
        )}
      </ToneCard>
    </div>
  );
}
