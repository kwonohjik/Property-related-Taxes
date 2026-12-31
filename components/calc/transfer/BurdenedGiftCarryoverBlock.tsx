"use client";

/**
 * 부담부증여 ③-b 이월과세 §97의2 — 「당초 증여자」 취득 당시 값 한 벌 (D-7b).
 * `BurdenedGiftBlock`에서 800줄 정책으로 분리(2026-10-16, 동작 무변경). 마운트 조건(`isCarryover`)은 부모가 판단한다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { isBgPresumedMethod } from "@/lib/calc/burdened-gift-presumed-acquisition";
import { bgCollateralForcesStdAcq } from "@/lib/calc/burdened-gift-collateral-win";
import { BurdenedGiftPresumedAcquisitionSection } from "./BurdenedGiftPresumedAcquisitionSection";
import { CarryoverDonorBuiltSection } from "./CarryoverDonorBuiltSection";
import { bgCarryoverForm, bgCarryoverFormKey, bgCarryoverParts, bgCoDonorStdParts, bgStrayLandBuildingStd } from "@/lib/calc/bg-carryover-parts";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { bgHouseSplitActive } from "@/lib/calc/bg-house-split";
import { buildingStdBgTwoPartsApplies } from "@/lib/calc/building-std-two-parts";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  /** K-1~K-3(기준시가) · K-5(환산) · K-6/K-7 — 당초 증여자 취득 당시 기준시가가 필요한가(부모 `coDonorNeedsStdPrice`). */
  coDonorNeedsStdPrice: boolean;
  /** 지분 분할 취득·함께 부담부증여 묶음 — 당초 증여자 신축·증축 토글을 새로 보이지 않는다(⑫·⑧ 범위 밖) */
  bundled?: boolean;
  /** 양도일 — 「증여자 신축」 일체 주택 칸(V-7)의 양도 당시 공시지가 연도 자동 조회. 없으면 그 조회만 「기준일 미입력」이다 */
  transferDate?: string;
}

export function BurdenedGiftCarryoverBlock({ asset, onChange, coDonorNeedsStdPrice, bundled, transferDate }: Props) {
  // 증여받은 파트의 칸만 보인다(④ 전송·⑧ 필수와 같은 술어 · `gb-bg-part-carryover-calc.plan.md` §4.6). 일반건물 분리 ON에서만 갈린다.
  const parts = bgCarryoverParts(asset);
  const partial = parts.land !== parts.building;
  const stdParts = bgCoDonorStdParts(asset);
  const strayBuildingStd = bgStrayLandBuildingStd(asset);
  // 시가 모드 · 담보 승 — 취득가액이 두 시나리오 모두 취득시 기준시가라 방식별 당초 증여자 입력(매매·감정가액)과 환산 안내는 쓰이지 않는다.
  const collateralForced = bgCollateralForcesStdAcq(asset);
  // 당초 증여자 신축·증축 값은 증여 사건 서브폼에 있다 — 건물만 이월과세면 건물 블록(`buildingCarryover`).
  const eventForm = bgCarryoverForm(asset);
  const eventKey = bgCarryoverFormKey(asset);
  /** 주택·건물 토글 C — 당초 증여자 값도 토지·건물 두 칸(④·⑧과 같은 술어 · 설계서 `bg-house-building-split.design.md` §5.2). */
  const houseSplit = bgHouseSplitActive(asset);
  /**
   * 주택·상가는 기준시가가 토지를 포함한 한 값으로 고시된다(「소득세법」 제99조 제1항 제1호 라목·다목) — 엔진은 당초 증여자 두 칸의 **합계**만 쓴다
   * (④ 양도인 쪽도 한 값을 건물 자리에 싣는다). 그래서 0은 오입력이 아니라 「합계를 한 칸에」의 정상 입력이다. 토글 C(houseSplit)면 토지·건물을 따로 계산한다.
   */
  const singleStd = houseSplit ? undefined : asset.assetKind === "housing" ? "housing" : asset.assetKind === "commercial_building" ? "commercial" : undefined;
  /** 건물(토지 제외) · 토지·건물 모두 본인 — 양도인 쪽 기준시가가 가목 + 나목이므로(④와 같은 술어) 당초 증여자도 두 칸에 나눠 받는다. */
  const buildingTwoParts = buildingStdBgTwoPartsApplies(asset);
  /**
   * 재개발·재건축 완공 아파트 원조합원 × 기준시가 평가 — 취득가액은 종전 부동산(기존건물과 그 부수토지)의 것이다(「소득세법 시행령」 제166조 제2항·제7항 제1호,
   * 「소득세법」 제97조의2 제1항 제1호 「해당 자산을 취득할 당시」). 엔진은 두 칸 합계만 쓴다(2026-11-04 실측). 환산(K-5)은 이 칸 대신 §166③ 칸을 쓰므로 종전 안내를 둔다.
   */
  const redevOriginal =
    asset.assetKind === "redevelopment_apt" && asset.redevIsSuccessorMember !== "yes" && asset.redevSubject !== "right" && asset.bgValuationMode === "sangjeungbeop_standard"
      ? asset.redevOriginalAssetType === "land" ? "land" : "housing"
      : undefined;
  return (
    <div
      className="rounded-lg border border-sky-300 bg-sky-50/70 p-3 space-y-2 dark:bg-sky-950/40"
      data-testid="bg-codonor-block"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-semibold text-sky-900 dark:text-sky-200">
          이월과세 — 「당초 증여자」 취득 당시 값
        </span>
        <LawArticleModal legalBasis="소득세법 §97조의2" label="§97의2①1호" />
        <LawArticleModal legalBasis="소득세법 시행령 §159" label="시행령 §159①1호" />
      </div>

      <div className="rounded border border-sky-200 bg-white/70 dark:bg-white/5 p-2 text-caption text-sky-900 space-y-1 dark:text-sky-200">
        <p>
          <b>당초 증여자</b> = 지금 부담부증여를 하는 <b>양도인에게 이 자산을 증여한 사람</b>입니다.
          위쪽 취득 입력(양도인 기준)과 <b>다른 사람</b>이니 혼동하지 마세요.
        </p>
        <p>
          국세청 <b>재산세과-1059</b>에 따라, 증여받은 자산을 다시 부담부증여하면 시행령
          §159①1호의 취득가액에 이월과세가 적용되어 <b>당초 증여자의 취득 당시</b> 가액을 씁니다.
        </p>
        <p>
          두 벌을 <b>모두</b> 입력해야 합니다 — §97의2②3호가 「이월과세를 적용한 세액」과
          「적용하지 않은 세액」을 <b>비교</b>하므로 양쪽 기준값이 동시에 필요합니다.
        </p>
        {partial && (
          <p data-testid="bg-codonor-part-note">
            <b>{parts.land ? "토지" : "건물"}</b>만 증여받았으므로 당초 증여자 값은 <b>{parts.land ? "토지" : "건물"}</b> 칸만 받습니다 —
            {parts.land ? " 건물" : " 토지"}은 위쪽 양도인 취득 입력 그대로 계산합니다(§97의2①1호 「해당 자산」).
          </p>
        )}
      </div>

      {coDonorNeedsStdPrice ? (
        <>
          {isBgPresumedMethod(asset.bgAcquisitionMethod) && !collateralForced && (
            <BurdenedGiftPresumedAcquisitionSection
              asset={asset}
              onChange={onChange}
              method={asset.bgAcquisitionMethod}
              carryover
              // 한 파트만 증여받았으면 당초 증여자 값은 그 파트 칸만(다른 파트는 위 양도인 칸 · `bg-carryover-k5-one-part-b.plan.md` §9)
              hidePart={partial ? (parts.land ? "building" : "land") : undefined}
            />
          )}
          {parts.land && (
            <FieldCard
              label="당초 증여자 취득 당시 토지 기준시가"
              hint={
                redevOriginal === "housing"
                  ? "당초 증여자가 종전 부동산(기존건물과 그 부수토지)을 취득할 당시의 기준시가입니다(「소득세법 시행령」 제166조 제7항 제1호). 종전 주택은 개별주택가격·공동주택가격 한 값(「소득세법」 제99조 제1항 제1호 라목)이므로 그 값을 이 칸에 넣고 건물 칸은 0을 입력하세요 — 두 칸 합계로 계산합니다."
                  : redevOriginal === "land"
                    ? "당초 증여자가 종전 토지를 취득할 당시의 토지 기준시가(개별공시지가 × 면적 — 「소득세법」 제99조 제1항 제1호 가목 · 「소득세법 시행령」 제166조 제7항 제1호)입니다. 건물 칸은 0을 입력하세요."
                  : singleStd === "housing"
                  ? "주택의 기준시가는 토지를 포함한 한 값(개별주택가격·공동주택가격 — 「소득세법」 제99조 제1항 제1호 라목)입니다. 그 값을 이 칸에 넣고 건물 칸은 0을 입력하세요 — 두 칸 합계로 계산합니다."
                  : singleStd === "commercial"
                    ? "국세청이 토지와 건물을 일괄 고시하는 상업용 건물·오피스텔(「소득세법」 제99조 제1항 제1호 다목)이면 그 기준시가를 이 칸에 넣고 건물 칸은 0을 입력하세요. 그 밖에는 개별공시지가 × 면적입니다 — 두 칸 합계로 계산합니다."
                    : asset.assetKind === "land"
                      ? "개별공시지가 × 면적."
                      : buildingTwoParts
                        ? "당초 증여자 취득 당시 부수토지의 개별공시지가 × 면적(「소득세법」 제99조 제1항 제1호 가목)입니다. 건물 칸과 합계로 계산합니다."
                        : "개별공시지가 × 면적. 토지가 없으면 0을 입력하세요."
              }
            >
              <CurrencyInput
                label=""
                hideUnit
                data-testid="bg-codonor-land-std" data-field="bgCoDonorLandStdPriceAtAcq"
                value={asset.bgCoDonorLandStdPriceAtAcq}
                onChange={(v) => onChange({ bgCoDonorLandStdPriceAtAcq: v })}
              />
            </FieldCard>
          )}
          {(stdParts.building || strayBuildingStd) && (
            <FieldCard
              label="당초 증여자 취득 당시 건물 기준시가"
              hint={
                strayBuildingStd
                  ? "토지에는 건물이 없습니다 — 이 금액이 토지의 기준시가이면 위 토지 칸에 옮기고, 이 칸은 지우세요."
                  : asset.assetKind === "general_building" || houseSplit
                  ? "당초 증여자가 건물을 취득할 당시의 건물 기준시가 — 직접 신축했으면 사용승인일 당시(「소득세법 시행령」 제162조 제1항 제4호). 0일 수 없습니다."
                  : redevOriginal === "housing"
                    ? "토지 칸에 종전 주택의 개별주택가격·공동주택가격을 넣었으면 0을 입력하세요 — 빈칸은 「미입력」으로 처리되어 계산이 차단됩니다."
                  : redevOriginal === "land"
                    ? "종전 부동산이 토지뿐이면 0을 입력하세요 — 빈칸은 「미입력」으로 처리되어 계산이 차단됩니다."
                  : singleStd === "housing"
                    ? "토지 칸에 개별주택가격·공동주택가격을 넣었으면 0을 입력하세요 — 빈칸은 「미입력」으로 처리되어 계산이 차단됩니다."
                    : singleStd === "commercial"
                      ? "토지 칸에 일괄 고시 기준시가를 넣었으면 0을 입력하세요. 그 밖에는 국세청 건물 기준시가(「소득세법」 제99조 제1항 제1호 나목)입니다."
                      : buildingTwoParts
                        ? "당초 증여자가 건물을 취득할 당시의 국세청 건물 기준시가(「소득세법」 제99조 제1항 제1호 나목) — 직접 신축했으면 사용승인일 당시(「소득세법 시행령」 제162조 제1항 제4호). 부수토지 금액은 토지 칸에 입력하세요."
                        : asset.assetKind === "building"
                        ? "당초 증여자가 건물을 취득할 당시의 국세청 건물 기준시가(「소득세법」 제99조 제1항 제1호 나목) — 직접 신축했으면 사용승인일 당시(「소득세법 시행령」 제162조 제1항 제4호). 토지는 양도 자산이 아니므로 토지 칸은 0입니다."
                        : "건물이 없으면 0을 입력하세요 — 빈칸은 「미입력」으로 처리되어 계산이 차단됩니다."
              }
            >
              <CurrencyInput
                label=""
                hideUnit
                data-testid="bg-codonor-building-std" data-field="bgCoDonorBuildingStdPriceAtAcq"
                value={asset.bgCoDonorBuildingStdPriceAtAcq}
                onChange={(v) => onChange({ bgCoDonorBuildingStdPriceAtAcq: v })}
              />
            </FieldCard>
          )}
          {asset.bgAcquisitionMethod === "converted" && !collateralForced && (
            <div className="rounded border border-sky-200 bg-sky-100/60 p-2 text-caption text-sky-800 dark:text-sky-200 dark:bg-sky-900/40">
              환산취득가액은 {partial ? "이 칸을" : "이 두 칸을"} <b>분자로 자동 사용</b>합니다 — 환산 전용 입력은 없습니다.
            </div>
          )}
        </>
      ) : asset.bgAcquisitionMethod === "actual" ? (
        <>
          {asset.assetKind === "general_building" || asset.assetKind === "land" || houseSplit ? (
            <>
              {parts.land && (
                <FieldCard label="당초 증여자의 토지 실지취득가액">
                  <CurrencyInput
                    label=""
                    hideUnit
                    data-testid="bg-codonor-actual-land" data-field="bgCoDonorActualAcquisitionLand"
                    value={asset.bgCoDonorActualAcquisitionLand}
                    onChange={(v) => onChange({ bgCoDonorActualAcquisitionLand: v })}
                  />
                </FieldCard>
              )}
              {(asset.assetKind === "general_building" || houseSplit) && parts.building && (
                <FieldCard label="당초 증여자의 건물 실지취득가액">
                  <CurrencyInput
                    label=""
                    hideUnit
                    data-testid="bg-codonor-actual-building" data-field="bgCoDonorActualAcquisitionBuilding"
                    value={asset.bgCoDonorActualAcquisitionBuilding}
                    onChange={(v) => onChange({ bgCoDonorActualAcquisitionBuilding: v })}
                  />
                </FieldCard>
              )}
            </>
          ) : (
            <FieldCard
              label="당초 증여자의 실지취득가액 (전체)"
            >
              <CurrencyInput
                label=""
                hideUnit
                data-testid="bg-codonor-actual-total" data-field="bgCoDonorActualAcquisitionTotal"
                value={asset.bgCoDonorActualAcquisitionTotal}
                onChange={(v) => onChange({ bgCoDonorActualAcquisitionTotal: v })}
              />
            </FieldCard>
          )}
        </>
      ) : (
        <FieldCard
          label="당초 증여자 취득 당시 시가 평가액"
          hint="상증법 §60② 시가(매매사례·감정·보상·경매·공매가)"
        >
          <CurrencyInput
            label=""
            hideUnit
            data-testid="bg-codonor-market" data-field="bgCoDonorMarketValueAtAcquisition"
            value={asset.bgCoDonorMarketValueAtAcquisition}
            onChange={(v) => onChange({ bgCoDonorMarketValueAtAcquisition: v })}
          />
        </FieldCard>
      )}

      {/* 당초 증여자 취득 입력 다음 — 그 건물이 당초 증여자 신축·증축인가 (§114조의2, K-5 환산·K-7 감정만). 노출 술어는 ④ 전송·⑧ 필수와 같다(`donor-built-bg-scope.ts`). */}
      <CarryoverDonorBuiltSection
        mode="bg"
        bgBundled={bundled}
        asset={{ ...asset, carryover: eventForm }}
        transferDate={transferDate ?? ""}
        onChange={onChange}
        onCarryoverChange={(patch) => onChange({ [eventKey]: { ...(eventForm ?? CARRYOVER_DEFAULTS), ...patch } })}
      />
    </div>
  );
}
