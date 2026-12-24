"use client";

/**
 * 일체 주택 **본인 신축** × 「소득세법」 §114조의2 환산·감정가액 5% 가산세 — 가산세 기준(base)을 «해당 건물»분으로 구하는 입력 카드.
 *
 * 계획서: docs/00-pm/self-built-housing-building-base-114-2.plan.md (§7.6 · §9 PR-2 · 사용자 확정 Q-3·Q-10·Q-11·Q-12)
 *
 * · 노출은 `selfBuiltHousingScope` 하나(⑤) — ④ 전송·⑧ 필수와 **같은 술어**다. 범위 밖(5년 경과·방식 변경·PHD·분리·증축·겸용·부담부증여…)이면 렌더하지 않는다(값은 지우지 않는다).
 * · 마운트는 `SelfBuiltSection`(본인 신축 토글) 본문 끝이다 — 구분·완공일을 입력해야 5년 창이 판정되므로 위→아래로 자연스럽게 진행된다.
 * · 개별주택가격·공동주택가격은 토지+건물 합계라 위 «취득시/양도시 기준시가»(주택 전체)를 토지:건물 기준시가 비율로 나눈 건물분이 기준이다. 합계에서 토지분을 빼 대신하지 않는다.
 * · 영 §164⑨ 공익수용·공매·경락 특례(Q-12 후속 PR-A)는 카드를 닫지 않는다 — 환산이면 ② 양도정보에서 정한 특례 금액(H_T′)을 같은 비례 규칙으로 나눈다. 새 칸은 없고 `scope.sec164_9` 로 안내 문단만 더한다
 *   (보상액을 여기서 다시 입력해야 하는지 혼동하기 쉽다).
 * · 새 폼 칸은 감정(`selfBuiltBuildingAppraisal` · `selfBuiltAppraisalNoSplit`) 2개뿐 — 환산은 S3-1·#17·이월과세가 쓰는 기존 자산 칸(㎡당 공시지가·건물 기준시가·양도가액 구분)을 재사용한다.
 *   그 카드들은 `isSplitPayloadActive` 가 참일 때만 열리고 이 카드는 그때 열리지 않으므로 `data-field` 가 겹치지 않는다.
 * · `useEffect → store` 미러링 없음 — 모든 쓰기는 onChange 에서 한 번에 한다.
 * · 「건물(토지 제외)」 × 환산(`scope.partsInAcqSection` · 계획서 docs/00-pm/donor-built-114-2-penalty-land-base.plan.md Q-3 a): 취득·양도 당시 토지 공시지가·건물 기준시가는
 *   ③ 취득 정보(`CompanionAcqStdPriceSection` 두 칸)가 이미 그린다 — 여기서 다시 그리면 같은 `data-field` 가 두 번 생긴다. 안내·양도가액 구분만 둔다.
 *   감정 + «구분 표시 없음»은 ③이 총액 한 칸뿐이라 (가) 칸을 여기서 그린다 — 부분 칸을 고치면 F-2 기록(`withBuildingStdTotals`)이 총액을 토지분 + 건물분으로 다시 쓴다.
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { AcqBuildingStdField } from "./AcqBuildingStdField";
import { LandBuildingSaleSplitSection } from "./LandBuildingSaleSplitSection";
import { TransferStdPriceCard } from "./TransferStdPriceCards";
import { selfBuiltAppraisalNoSplit, selfBuiltHousingScope } from "@/lib/calc/self-built-housing-scope";
import { selfBuiltBuildingExpropriationExcluded } from "@/lib/calc/self-built-housing-scope";
import { isPartialAreaScenario } from "@/lib/calc/transfer-pre1990-housing-land-bridge";
import { saleStdPlacement } from "@/lib/calc/transfer-tax-split-acq-mode";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
  /** 첫 자산이 아님(함께 양도 카드) */
  isNonPrimary?: boolean;
}

export function SelfBuiltHousingShareBlock({ asset, onChange, transferDate, isNonPrimary = false }: Props) {
  const scope = selfBuiltHousingScope(asset, { transferDate, isNonPrimary });
  if (!scope) {
    // 「건물(토지 제외)」 × 환산 × 영 §164⑨1호 — 이 축이 닿지 않는다(엔진 `unreachableReason`과 같은 조건). 칸은 없고 토지분이 기준에 남는다는 사실만 알린다(리뷰 후속 · 계획서 §14.7)
    if (!selfBuiltBuildingExpropriationExcluded(asset, { transferDate, isNonPrimary })) return null;
    return (
      <ToneCard tone="amber" title="가산세 기준에서 토지분을 나누지 않습니다">
        <p className="text-xs text-muted-foreground leading-relaxed" data-testid="self-built-building-sec164-9-1-excluded">
          공익수용 특례({TRANSFER.EXPROPRIATION_VALUATION_CLAUSE_1})를 적용하는 건물(토지 제외)은 양도 당시 기준시가가 ㎡당 단가로 정해져, 토지분·건물분으로 나누는 규칙을 확인하지
          못했습니다. 그래서 {TRANSFER.BUILDING_PENALTY} 가산세 기준은 토지분이 포함된 환산취득가액 전체입니다 — 확인 필요.
        </p>
      </ToneCard>
    );
  }
  const partial = isPartialAreaScenario(asset);
  const noSplit = selfBuiltAppraisalNoSplit(asset);
  const building = asset.assetKind === "building";
  /** 환산 건물 — 부분 칸을 ③이 이미 그린다(감정은 ③에 부분 칸이 없어 아래 (가)를 그린다) */
  const partsElsewhere = scope.partsInAcqSection === true;

  return (
    <div className="space-y-3" data-testid="self-built-housing-share">
      <ToneCard tone="amber" title="건물분만 가산세 대상입니다">
        <p className="text-xs text-muted-foreground leading-relaxed">
          소득세법 §114조의2①은 «해당 건물»의 {scope.method === "appraisal" ? "감정가액" : "환산취득가액"}의 5%를 가산세로 정합니다.
          {scope.method === "appraisal"
            ? " 감정평가서에 건물 가액이 구분 표시되어 있으면 그 금액을 쓰고, 없으면 취득 당시 토지·건물 기준시가 비율로 나눕니다 (소득세법 시행령 §166⑥, 부가가치세법 시행령 §64①)."
            : building
              ? " 토지와 함께 양도하는 건물은 위 «취득시/양도시 기준시가»가 토지분과 건물분의 합계라, 건물분(건물 기준시가)으로 가산세 기준액을 구합니다 — 토지분은 제외합니다 (소득세법 §99①1호 가목·나목)."
              : " 개별주택가격·공동주택가격은 토지와 건물을 합친 가격이라, 위 «취득시/양도시 기준시가»(주택 전체)를 토지 기준시가와 건물 기준시가의 비율로 나눈 건물분으로 가산세 기준액을 구합니다 (소득세법 §99①1호, 시행령 §166⑥)."}
        </p>
        {scope.sec164_9 && (
          <p className="text-xs text-muted-foreground leading-relaxed" data-testid="self-built-housing-sec164-9-note">
            {building
              ? // 건물은 2호만 이 카드에 닿는다(1호는 위 고지) — 분모 = 기준시가(토지분 + 건물분) 합계의 차감값
                `공매·경락 특례(${TRANSFER.EXPROPRIATION_VALUATION_CLAUSE_2})가 적용되어 양도 당시 기준시가는 ② 양도정보에서 정한 특례 금액(기준시가·공매·경락가액 중 작은 금액)을 씁니다. 이 금액도 위 «양도시 기준시가»의 토지분·건물분 비율로 나누므로, 공매·경락가액을 여기서 다시 입력할 필요는 없습니다.`
              : `${
                  scope.sec164_9 === "expropriation"
                    ? `공익수용 특례(${TRANSFER.EXPROPRIATION_VALUATION_CLAUSE_1})가 적용되어 양도 당시 주택공시가격은 ② 양도정보에서 정한 특례 금액(개별주택가격·보상액·보상산정 기초 기준시가 중 가장 작은 금액)을 씁니다.`
                    : `공매·경락 특례(${TRANSFER.EXPROPRIATION_VALUATION_CLAUSE_2})가 적용되어 양도 당시 주택공시가격은 ② 양도정보에서 정한 특례 금액(개별주택가격·공매·경락가액 중 작은 금액)을 씁니다.`
                } 이 금액도 아래 양도 당시 토지·건물 기준시가의 비율로 나누므로, 보상액·공매·경락가액을 여기서 다시 입력할 필요는 없습니다.`}
          </p>
        )}
        {partial && (
          <p className="text-xs text-muted-foreground leading-relaxed" data-testid="self-built-housing-partial-note">
            일부 양도입니다. 주택공시가격은 주택 전체 값이므로 토지 기준시가도 «취득 당시 전체 토지 면적»({parseDecimal(asset.acquisitionArea) || "미입력"}㎡)으로 계산합니다.
          </p>
        )}
      </ToneCard>

      {scope.method === "appraisal" && (
        <ToggleCard
          tone="amber"
          size="sm"
          data-testid="self-built-appraisal-nosplit"
          data-field="selfBuiltAppraisalNoSplit"
          title="감정평가서에 건물 가액이 구분 표시되어 있지 않다"
          description="켜면 감정가액을 취득 당시 토지·건물 기준시가 비율로 나눠 건물분을 구합니다. 끄면 감정평가서에 구분 표시된 건물 감정가액을 그대로 씁니다."
          checked={noSplit}
          onCheckedChange={(v) => onChange({ selfBuiltAppraisalNoSplit: v })}
        />
      )}

      {scope.directAppraisal && (
        <FieldCard
          label="건물 감정가액"
          field="selfBuiltBuildingAppraisal"
          required
          unit="원"
          hint="감정평가서에 토지와 구분해 적힌 건물의 감정가액입니다. 감정가액 총액을 넘을 수 없습니다."
        >
          <CurrencyInput
            label=""
            hideUnit
            value={asset.selfBuiltBuildingAppraisal ?? ""}
            onChange={(v) => onChange({ selfBuiltBuildingAppraisal: v })}
            data-testid="self-built-building-appraisal"
          />
        </FieldCard>
      )}

      {scope.acq && partsElsewhere && (
        <p className="text-xs text-muted-foreground" data-testid="self-built-building-parts-note">
          취득·양도 당시 토지 공시지가와 건물 기준시가는 위 «취득시/양도시 기준시가»의 토지분·건물분 칸 값을 씁니다 — 여기서 다시 입력하지 않습니다.
        </p>
      )}

      {scope.acq && !partsElsewhere && (
        <ToneCard tone="amber" title="취득 당시 토지·건물 기준시가" sectionNum="가">
          <div className="space-y-3" data-testid="self-built-housing-acq">
            <LandPriceLookupField
              label="취득시 토지 공시지가"
              data-field="standardPricePerSqmAtAcq"
              pricePerSqm={asset.standardPricePerSqmAtAcq ?? ""}
              onPricePerSqmChange={(v) => onChange({ standardPricePerSqmAtAcq: v })}
              area={parseDecimal(asset.acquisitionArea) || undefined}
              referenceDate={asset.acquisitionDate}
              jibun={asset.addressJibun}
              hint="신축 취득일 직전 고시 개별공시지가 (원/㎡) — 토지 기준시가 = ㎡당 공시지가 × ①의 토지 면적 (§99①1호 가목)"
              pricePerSqmTestId="self-built-land-persqm"
            />
            <AcqBuildingStdField asset={asset} onChange={onChange} transferDate={transferDate} variant="proportional" />
          </div>
        </ToneCard>
      )}

      {/* 부담부증여 — 양도가액이 채무 안분분이라 양도가액 구분이 없고 양도 당시 기준시가만 받는다(V-7 · ④·⑧과 같은 `scope.burdenedGift`) */}
      {scope.sale && scope.burdenedGift && (
        <ToneCard tone="emerald" title="양도 당시 토지·건물 기준시가" sectionNum="나">
          <TransferStdPriceCard asset={asset} onChange={onChange} transferDate={transferDate} />
        </ToneCard>
      )}

      {scope.sale && !scope.burdenedGift && (
        <ToneCard tone="emerald" title={partsElsewhere ? "양도가액 구분" : "양도 당시 토지·건물 기준시가와 양도가액 구분"} sectionNum={partsElsewhere ? undefined : "나"}>
          <LandBuildingSaleSplitSection
            isBurdenedGift={false}
            saleSplitMode={asset.saleSplitMode ?? "apportioned"}
            onSaleSplitModeChange={onChange}
            landTransferPrice={asset.landTransferPrice ?? ""}
            onLandTransferPriceChange={(v) => onChange({ landTransferPrice: v })}
            buildingTransferPrice={asset.buildingTransferPrice ?? ""}
            onBuildingTransferPriceChange={(v) => onChange({ buildingTransferPrice: v })}
            showStdCard={!partsElsewhere && saleStdPlacement().saleAxis}
            asset={asset}
            onAssetChange={onChange}
            transferDate={transferDate}
          />
        </ToneCard>
      )}
    </div>
  );
}
