"use client";

import { nblSurchargeText } from "@/lib/tax-engine/data/nbl-surcharge-rate-history";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import {
  ReferenceSiteLinks,
  REFERENCE_SITES,
} from "@/components/calc/inputs/ReferenceSiteLink";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { NblExcessConfirmNotice } from "@/components/calc/transfer/NblExcessConfirmNotice";
import {
  mixedCommercialSiteJudgedOfAsset,
  mixedCommercialSitePreviewOfAsset,
} from "@/lib/calc/mixed-commercial-site-facts";
import { mixedCommercialStdPriceMattersOfAsset } from "@/lib/calc/mixed-commercial-site-facts";
import { mixedBuildingUnitMattersOfAsset } from "@/lib/calc/mixed-building-unit-facts";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  /** 양도일(YYYY-MM-DD) — 「건물의 구분」 칸이 보이는지(= ④가 싣는지)를 가려 같은 술어로 판정 경로를 정한다. */
  transferDate?: string;
}

/**
 * 상가 부수토지 비사업용 판정 입력 (섹션 ① 면적 카드 안 · rose) — 「소득세법」 §104의3①4호 나목 → 「지방세법 시행령」 §101①2호·②(건축물 **바닥면적** × 용도지역별 배율)·§101① 단서.
 * 계획서 `docs/02-design/features/mixed-use-commercial-land-nbl-and-surcharge.plan.md` §4-6.
 *
 * **세액에 닿을 때만** 보인다 — 같은 술어(`mixedCommercialSiteJudgedOfAsset` → 엔진 leaf `mixed-use-commercial-site-required.ts`)를 ④·⑧·⑫·엔진 가드가 읽는다.
 * 값은 숨겨져도 지우지 않는다(useEffect → store 금지) — ④가 같은 술어로 게이트해 숨겨진 값은 전송하지 않는다.
 * 용도지역은 위 「부수토지 배율 지역」 칸을 그대로 쓴다(이 판정에는 수도권 축이 없다 — §101②).
 */
export function MixedUseCommercialSiteInputs({
  asset,
  onChange,
  transferDate,
}: Props) {
  if (!mixedCommercialSiteJudgedOfAsset(asset, transferDate)) return null;
  const unapproved = asset.mixedCommercialUnapproved === true;
  /**
   * 이 칸을 고쳐 «건물의 구분» 질문이 **새로 서면**(바닥면적을 입력하면 1동 해석의 상가 초과가 드러나는 경우 — 계획서 Q-G) 칸이 숨겨져 있는 동안 남은 이전 선택(`gu` 등)을 버린다 —
   * 안 버리면 사용자가 고른 적 없는 «1구»가 미리 선택된 채 나타나고 판정 경로가 꺼져 이 카드가 사라진다. onChange 안의 교차 필드 동기화다(useEffect → store 아님).
   */
  const patchWithUnitReset = (patch: Partial<AssetForm>): Partial<AssetForm> =>
    asset.mixedBuildingUnit !== undefined &&
    !mixedBuildingUnitMattersOfAsset(asset, transferDate) &&
    mixedBuildingUnitMattersOfAsset({ ...asset, ...patch }, transferDate)
      ? { ...patch, mixedBuildingUnit: undefined }
      : patch;
  const preview = mixedCommercialSitePreviewOfAsset(asset);
  // §101①2호 나목 — 상가 부수토지가 상가 몫 바닥면적을 넘을 때만 묻는다(④·⑧과 같은 술어).
  const stdMatters = mixedCommercialStdPriceMattersOfAsset(asset, transferDate);
  const stdTest = stdMatters ? preview?.stdPriceTest : undefined;

  return (
    <div data-testid="mixed-commercial-site">
      <ToneCard
        tone="rose"
        title="상가 부수토지 비사업용 판정"
        titleExtra={
          <span className="text-micro text-rose-700 dark:text-rose-400">
            (§104의3①4호나목 · 지방세령 §101)
          </span>
        }
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <LawArticleModal
            legalBasis="소득세법 §104의3"
            label="§104의3 비사업용"
          />
          <LawArticleModal
            legalBasis="지방세법 시행령 §101"
            label="지방세령 §101 배율"
          />
        </div>
        <p className="text-caption text-rose-700 dark:text-rose-400">
          상가 부수토지는 <strong>건물 바닥면적</strong> × 용도지역별 배율
          이내만 사업용 토지이고, 넘는 부분은 비사업용 토지({nblSurchargeText(transferDate)})입니다. 상가
          건물 시가표준액이 토지 시가표준액의 100분의 2에 못 미치면 배율 없이
          바닥면적까지만 사업용입니다. 1구의
          건물로 건물 전체를 주택으로 보는 경우에는 이 판정에 쓰이지 않습니다.
          1세대1주택 비과세로 건물 전체를 주택으로 보더라도 1동의 건물이면
          비과세 한도를 넘는 상가 토지분에 이 판정을 씁니다.
        </p>

        <ToggleCard
          tone="rose"
          variant="chip"
          title="허가·사용승인 미이행 건축물"
          description="건축허가·사용승인을 받지 않았거나, 용도변경 허가·사용승인 없이 용도를 바꿔 사용 중인 건축물. 부속토지가 재산세 별도합산에서 제외되어 상가 부수토지 전부가 비사업용입니다(배율 계산 없음)."
          checked={unapproved}
          onCheckedChange={(v) => onChange(patchWithUnitReset({ mixedCommercialUnapproved: v }))}
          data-testid="mixed-commercial-unapproved"
        />

        {unapproved ? (
          <div className="rounded bg-rose-100/60 border border-rose-200 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 dark:bg-rose-900/40">
            허가·사용승인 미이행 — 상가 부수토지 전부를 비사업용 토지로
            계산합니다 (바닥면적·배율은 쓰이지 않습니다)
            <span className="mt-1 block text-caption text-rose-700 dark:text-rose-400">
              「지방세법 시행령」 §101① 단서
            </span>
          </div>
        ) : (
          <>
            <FieldCard
              label="건물 전체 바닥면적 (㎡)"
              field="mixedCommercialBaseArea"
              hint="건축물대장의 바닥면적 — 지하층을 포함한 각 층 중 가장 넓은 것입니다. 위의 ‘건물 정착면적’(건축면적)이나 연면적과 다릅니다. 상가 몫은 이 값을 연면적 비율로 나눠 판정합니다."
              stacked
            >
              <DecimalInput
                value={asset.mixedCommercialBaseArea ?? ""}
                onChange={(v) => onChange(patchWithUnitReset({ mixedCommercialBaseArea: v }))}
                unit="㎡"
                placeholder="각 층 중 최대 바닥면적"
                data-testid="mixed-commercial-base-area"
              />
            </FieldCard>
            <ReferenceSiteLinks
              className="-mt-1"
              sites={[REFERENCE_SITES.landUsePlan]}
            />

            {stdMatters && (
              <FieldCard
                label="상가 부분 건물 시가표준액 (원)"
                field="mixedCommercialLocalStdPrice"
                hint="재산세 과세기준일(6월 1일) 현재 지방자치단체가 정한 상가 부분 건물 시가표준액입니다(위택스 조회·재산세 고지서). 국세청 기준시가와 다릅니다. 상가 부수토지 시가표준액의 100분의 2에 못 미치면 바닥면적 밖 토지는 비사업용입니다."
                stacked
              >
                <CurrencyInput
                  label="상가 부분 건물 시가표준액"
                  hideLabel
                  hideUnit
                  value={asset.mixedCommercialLocalStdPrice ?? ""}
                  onChange={(v) => onChange(patchWithUnitReset({ mixedCommercialLocalStdPrice: v }))}
                  placeholder="재산세 과세기준일 현재 시가표준액"
                  data-testid="mixed-commercial-local-std-price"
                />
              </FieldCard>
            )}

            {preview && (
              <div
                className="rounded bg-rose-100/60 border border-rose-200 px-3 py-2 text-xs text-rose-800 space-y-0.5 dark:text-rose-200 dark:bg-rose-900/40"
                data-testid="mixed-commercial-site-preview"
              >
                <p>
                  상가 몫 바닥면적:{" "}
                  <span className="font-semibold tabular-nums">
                    {preview.allocatedBaseArea.toFixed(2)} ㎡
                  </span>{" "}
                  (건물 전체 바닥면적 × 상가 연면적이 전체 연면적에서 차지하는 비율)
                </p>
                {stdTest && (
                  <p data-testid="mixed-commercial-std-test">
                    상가 건물 시가표준액{" "}
                    <span className="font-semibold tabular-nums">
                      {stdTest.buildingStdPrice.toLocaleString("ko-KR")}원
                    </span>{" "}
                    · 상가 부수토지 시가표준액{" "}
                    <span className="font-semibold tabular-nums">
                      {stdTest.landStdPrice.toLocaleString("ko-KR")}원
                    </span>{" "}
                    의 100분의 2 →{" "}
                    <span className="font-semibold">
                      {stdTest.below ? "미달 (배율 없이 바닥면적까지만 사업용)" : "미달 아님"}
                    </span>
                  </p>
                )}
                {preview.multiplier === undefined ? (
                  <p>
                    용도지역을 아래 ‘부수토지 배율 지역’에서 선택하면 인정
                    한도와 초과 면적을 보여 드립니다.
                  </p>
                ) : (
                  <>
                    <p>
                      인정 한도: 상가 몫 바닥면적{" "}
                      {preview.allocatedBaseArea.toFixed(2)}㎡ ×{" "}
                      {stdTest?.below ? "1 (시가표준액 100분의 2 미달)" : `${preview.multiplier}배`} ={" "}
                      <span className="font-semibold tabular-nums">
                        {preview.allowedLandArea!.toFixed(2)} ㎡
                      </span>{" "}
                      (상가 부수토지 {preview.landArea.toFixed(2)}㎡)
                    </p>
                    {preview.excessArea === 0 ? (
                      <p className="text-emerald-700 font-semibold dark:text-emerald-300">
                        → 사업용 (비사업용 토지 없음)
                      </p>
                    ) : (
                      <p className="text-rose-700 font-semibold dark:text-rose-300">
                        → 초과분{" "}
                        <span className="tabular-nums">
                          {preview.excessArea!.toFixed(2)}
                        </span>
                        ㎡ 비사업용 (상가 부수토지의{" "}
                        <span className="tabular-nums">
                          {preview.excessRatioPercent!.toFixed(1)}
                        </span>
                        %)
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}

        {(unapproved || (preview?.excessArea ?? 0) > 0) && (
          <NblExcessConfirmNotice />
        )}
      </ToneCard>
    </div>
  );
}
