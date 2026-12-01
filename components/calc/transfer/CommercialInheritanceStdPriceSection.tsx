/**
 * CommercialInheritanceStdPriceSection — 상속·**증여** 상가 §164⑥ 취득당시 기준시가 입력 (소령 §163⑨2호)
 *
 * assetKind === "commercial_building" + 취득원인 ∈ {상속, 증여} 시 렌더 — 본 섹션(§164⑥ 8칸)은 기준일 < 이 상가의 최초고시일(입력 · 없으면 2005-01-01)일 때,
 * 그 밖에는 닫히고, 「이 상가의 기준시가 최초 고시일」 카드는 늘 이 섹션 위에 보인다(리뷰 2026-11 G-12 (b)).
 * 상가 기준시가 최초고시 전 상속·증여 상가는
 * 취득가액 = max(상속개시일·증여일 상증법 평가액, §164⑥ 취득당시 기준시가).
 *
 * ⭐ **§163⑨2호는 「상속 또는 증여」다** — 2026-08-06 증여 개방(계획서 U-3). 종전에는 상속만
 *    통과시켜, PR #1097이 API payload 트리거를 열었어도 입력 칸이 없어 도달할 수 없었다.
 * §164⑥ 취득당시 기준시가(P_A)는 최초고시 역환산으로 산정 → 취득시·최초고시 3시점 기준시가 입력.
 *
 * cb* 스토어 필드 재사용(환산 섹션과 동일 물리량). opt-in — 미입력 시 상증법 평가액만 사용(Phase 1).
 * 양도시 값·환산 토글은 불요(P_A는 취득시·최초고시만).
 */
"use client";

import { round2 } from "@/lib/tax-engine/area-utils";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { landPriceFillPatch } from "@/lib/calc/building-std-batch-apply";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { BuildingStdPriceModalButton } from "@/components/calc/building-std-price/BuildingStdPriceModalButton";
import { CommercialStdPriceLookupModal } from "@/components/calc/transfer/CommercialStdPriceLookupModal";
import { Sec164_5ProvisoNotice } from "@/components/calc/transfer/Sec164_5ProvisoNotice";
import { isBeforeBuildingStdPriceNotice } from "@/lib/calc/commercial-164-6-proviso";
import { Pre1990LandValuationInput } from "@/components/calc/inputs/Pre1990LandValuationInput";
import { CommercialPre1990LandNotice } from "@/components/calc/transfer/CommercialPre1990LandNotice";
import { derivePre1990CommercialLandPricePerSqmAtAcqString } from "@/lib/calc/transfer-pre1990-commercial-bridge";
import { isCommercialPre1990Acquisition } from "@/lib/calc/transfer-pre1990-commercial-bridge";
import {
  deriveSec163_9BaseDate,
  isSec163_9Cause,
  sec163_9BaseDateLabel,
  sec163_9CauseLabel,
  sec164AcqTimePointLabel,
} from "@/lib/calc/transfer-163-9-base-date";
import { sec164CommercialStatus } from "@/lib/calc/sec164-required-fields";
import { isBgPreDeemedAsset } from "@/lib/calc/bg-pre-deemed";
import { bgPreDeemedUsesThreeWay } from "@/lib/calc/bg-pre-deemed-mode";
import { bgSec163_9ProvisoKind } from "@/lib/calc/bg-163-9-proviso";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { stdPriceAddressOf } from "@/components/calc/transfer/asset-std-price-address";
import { DEEMED_ACQUISITION_DATE } from "@/lib/calc/transfer-163-9-base-date";
import { commercialFirstDisclosureBoundaryOf } from "@/lib/calc/commercial-first-disclosure";
import { commercialFirstDisclosureDateOf } from "@/lib/calc/commercial-first-disclosure";
import { commercialFirstTag } from "@/lib/calc/commercial-first-disclosure";
import { CommercialFirstDisclosureDateField } from "@/components/calc/transfer/CommercialFirstDisclosureDateField";

interface Props {
  asset: AssetForm;
  onChange: (data: Partial<AssetForm>) => void;
  transferDate?: string;
  /** 축 B 둘째 이후 지분 카드 — 자동조회가 면적을 이 카드에 쓰지 않는다(면적은 자산 1 값 · `commercial-share-object-fields.ts`). */
  shareCard?: boolean;
}

export function CommercialInheritanceStdPriceSection({ asset, onChange, transferDate, shareCard = false }: Props) {
  // 기준일·대상 판정은 API payload 빌더(`transfer-tax-api-inheritance.ts`)와 **같은 함수**를 쓴다.
  // 여기서 재기술하면 stale `inheritanceStartDate`를 가진 증여 자산에서 노출과 payload가 어긋난다.
  const inheritanceDate = deriveSec163_9BaseDate(asset);
  const dateLabel = sec163_9BaseDateLabel(asset);
  const causeLabel = sec163_9CauseLabel(asset);
  // B-1 — ①과 ②는 **기준시점이 다르다**. ①(상증법 평가액)은 §163⑨ 본문대로 `dateLabel`
  // (상속개시일·증여일)이지만, ②(§164⑥ 취득당시 기준시가)는 「소득세법」 부칙(법률 제4803호)
  // §8이 취득시기를 1985.1.1.로 **의제**하면 그날이다. 한 변수로 둘을 겸하면 안 된다.
  const acqTimeLabel = sec164AcqTimePointLabel(inheritanceDate, dateLabel);
  // 필수 항목 개수는 단일 소스에서 받는다(문구 하드코딩 금지 — 필드가 늘면 자동 추종).
  const sec164Status = sec164CommercialStatus(asset);
  // 상가 기준시가 최초고시(이 상가의 최초고시일 · 없으면 2005-01-01) 전 상속·증여만 §164⑥ 대상 — `sec164CommercialStatus`·엔진과 같은 경계(`commercialFirstDisclosureBoundaryOf`).
  if (
    asset.assetKind !== "commercial_building" ||
    !isSec163_9Cause(asset.acquisitionCause) ||
    !inheritanceDate
  ) {
    return null;
  }
  const firstDate = commercialFirstDisclosureDateOf(asset);
  const firstTag = commercialFirstTag(firstDate);
  /** 기준일이 구간의 끝 이후 — 본 섹션(8칸)은 닫히고 날짜 칸만 보인다(날짜를 넣어 구간이 기준일 뒤로 넓어지면 본 섹션이 열린다). */
  const outsideRange = inheritanceDate >= commercialFirstDisclosureBoundaryOf(asset);
  // 날짜 칸은 본 섹션 **밖**, 항상 같은 트리 위치(Fragment 첫 자식)에 둔다 — 이 칸이 본 섹션의 열림 조건(경계)을 쥐고 있어서, 안에 두면 연도를 고치는
  // 첫 글자(DateInput은 4자리 미만이면 "" 를 내보낸다)에 섹션이 접히며 칸이 새로 마운트돼 입력이 사라진다.
  const dateCard = (
    <ToneCard tone="amber" title="이 상가의 기준시가 최초 고시일 (선택)">
      {outsideRange && (
        <p data-testid="cb164-6-entry-note" className="text-xs text-amber-700 dark:text-amber-300">
          상가 기준시가가 {dateLabel} 뒤에 처음 고시됐다면 그 날짜를 입력하세요(영 §164⑥ 「해당 자산에 대하여 … 최초로 고시한」 · §163⑨2호).
          입력한 날짜 전에 {causeLabel}받은 상가는 아래에 §164⑥ 취득당시 기준시가 입력이 열려 상증법 평가액과 비교합니다.
          비워 두면 이 비교는 하지 않고 {dateLabel} 상증법 평가액만 적용합니다.
          {firstDate && firstDate <= inheritanceDate && (
            <> 입력한 최초고시일({firstDate})이 {dateLabel}과 같거나 앞서 §164⑥ 대상이 아닙니다 — {dateLabel} 평가액만 적용합니다.</>
          )}
        </p>
      )}
      <CommercialFirstDisclosureDateField asset={asset} onChange={onChange} transferDate={transferDate} mode="inheritance" />
    </ToneCard>
  );

  const exclusive = parseFloat(asset.cbExclusiveArea || "0") || 0;
  const shared = parseFloat(asset.cbSharedArea || "0") || 0;
  const totalFloorArea = exclusive + shared > 0 ? round2(exclusive + shared) : null;
  // 건물 기준시가 모달 prefill — 자산 카드 소재지 재사용(CommercialBuildingBlock와 동일 AddressValue).
  const stdPriceAddress = stdPriceAddressOf(asset);

  const section = (
    <ToneCard tone="amber" title="§164⑥ 취득당시 기준시가 (선택 — 상증법 평가액과 큰 금액 적용)">
      <div className="flex flex-wrap items-center gap-1.5">
        <LawArticleModal legalBasis="소득세법 시행령 §163 ⑨ 2호" label="§163⑨2호" />
        <LawArticleModal legalBasis="소득세법 시행령 §164 ⑥" label="§164⑥" />
      </div>
      {isBgPreDeemedAsset(asset) ? (
        // 의제취득일 전 부담부증여 — §159①1호 A(사용자 결정 Q-24·Q-27 · 계획서 inheritance-pre-deemed-bg-pr7b.plan.md)
        <p data-testid="cb164-6-bg-note" className="text-xs text-amber-700 dark:text-amber-300">
          {bgPreDeemedUsesThreeWay(asset) ? (
            <>
              부담부증여를 시가로 평가하면 이 값이 <b>② 후보</b>이자 <b>③ 환산취득가액의 의제취득일 기준시가</b>입니다 — ① {dateLabel}
              상증법 평가액·② 이 값·③ 환산취득가액 중 큰 금액에 채무비율을 곱합니다.
            </>
          ) : (
            <>
              부담부증여를 기준시가로 평가하면 이 값을 <b>의제취득일(1985.1.1.) 기준시가</b>로 씁니다 — 그 기준시가에 채무비율을 곱한 금액이
              취득가액입니다. 전부 비워두면 위 의제취득일 기준시가 칸 값을 씁니다.
            </>
          )}{" "}
          <b>{sec164Status ? `${sec164Status.total}개 항목을 모두` : "아래 항목을 모두"}</b> 입력한 경우에만 쓰고,{" "}
          <b>일부만 입력하면 계산할 때 오류로 안내</b>합니다.
        </p>
      ) : asset.transferType === "burdened_gift" ? (
        // 의제취득일 이후 부담부증여 — §159①1호 A(계획서 bg-163-9-proviso-post-deemed.plan.md PR-2 · Q-24 a: ①은 ‘부담부증여’ 카드 실지 칸)
        <p data-testid="cb164-6-bg-post-deemed-note" className="text-xs text-amber-700 dark:text-amber-300">
          {bgSec163_9ProvisoKind(asset) === "commercial" ? (
            <>
              부담부증여를 시가 · 실지취득가액으로 계산하면 <b>② 양도정보 ‘부담부증여’ 카드의 실지취득가액 칸({dateLabel} 상증법 평가액)과 이 값 중 큰 금액</b>에
              채무비율을 곱합니다. <b>{sec164Status ? `${sec164Status.total}개 항목을 모두` : "아래 항목을 모두"}</b> 입력한 경우에만 비교하고,
              전부 비워두면 평가액만 쓰며, <b>일부만 입력하면 계산할 때 오류로 안내</b>합니다.
            </>
          ) : (
            <>
              부담부증여는 <b>시가 평가 · 실지취득가액</b>일 때만 이 값을 {dateLabel} 평가액과 비교합니다 — 지금 고른 평가 방식 · 산정방식에서는 계산에 쓰이지 않습니다.
            </>
          )}
        </p>
      ) : inheritanceDate && inheritanceDate < DEEMED_ACQUISITION_DATE ? (
        // 의제취득일 전 — ③ 분자도 이 값이다(사용자 결정 A안 · 계획서 commercial-pre-deemed-converted-numerator.plan.md)
        <p data-testid="cb164-6-pre-deemed-note" className="text-xs text-amber-700 dark:text-amber-300">
          의제취득일(1985.1.1.) 전 {causeLabel}받은 상가는 <b>① {dateLabel} 상증법 평가액·② 이 값·③ 환산취득가액 중 큰 금액</b>을
          취득가액으로 봅니다. 이 값은 ②이자 ③ 환산취득가액의 의제취득일 기준시가입니다.{" "}
          <b>{sec164Status ? `${sec164Status.total}개 항목을 모두` : "아래 항목을 모두"}</b> 입력한 경우에만 쓰고,{" "}
          <b>일부만 입력하면 계산할 때 오류로 안내</b>합니다.
        </p>
      ) : (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          상가 기준시가 최초고시{firstDate ? `(${firstDate})` : "(통상 2005.1.1)"} 전 {causeLabel}받은 상가는 <b>{dateLabel} 상증법 평가액과 §164⑥ 취득당시 기준시가 중 큰 금액</b>를
          취득가액으로 봅니다. 취득당시 기준시가는 최초고시 역환산으로 산정합니다.{" "}
          <b>{sec164Status ? `${sec164Status.total}개 항목을 모두` : "아래 항목을 모두"}</b> 입력한
          경우에만 비교합니다. 전부 비워두면 {dateLabel} 평가액만 사용하고,{" "}
          <b>일부만 입력하면 계산할 때 오류로 안내</b>합니다.
        </p>
      )}

      {/* 면적 3필드(전용·공유·대지)는 ① 기본정보로 이전했다 (2026-08-04).
          취득원인 무관 단일 입력 — `asset-sections/AssetAreaCommercial.tsx`.
          ⚠️ `totalFloorArea` 계산은 유지한다 — 아래 기준시가 모달 prefill이 소비한다. */}

      {/* ① 최초고시 ㎡당 호별고시가 — 이 상가의 최초고시일 카드는 이 섹션 위에 따로 있다(아래 값이 모두 그 날짜 기준) */}
      <ToneCard tone="emerald" sectionNum="1" title={`최초고시${firstTag} 호별 ㎡당 고시가 (원/㎡)`}>
        <div className="flex flex-col items-end gap-1">
          <CommercialStdPriceLookupModal asset={asset} onChange={onChange} transferDate={transferDate} variant="inheritance" shareCard={shareCard} />
        </div>
        <FieldCard field="cbUnitPriceAtFirstOrAcq" label={`최초고시${firstTag} ㎡당 호별고시가`} unit="원/㎡" hint="국세청 고시 이력에서 확인.">
          <CurrencyInput label="" value={asset.cbUnitPriceAtFirstOrAcq} onChange={(v) => onChange({ cbUnitPriceAtFirstOrAcq: v })} hideUnit />
        </FieldCard>
      </ToneCard>

      {/* ② 건물 기준시가 (취득시·최초고시) */}
      <ToneCard tone="amber" sectionNum="2" title="건물 기준시가 — 취득시·최초고시 (원, 총액)">
        {isBeforeBuildingStdPriceNotice(inheritanceDate) && (
          <div data-field="cbAcqBuildingStdBy164_5">
            <Sec164_5ProvisoNotice
              acquisitionDate={inheritanceDate}
              checked={asset.cbAcqBuildingStdBy164_5}
              onCheckedChange={(v) => onChange({ cbAcqBuildingStdBy164_5: v })}
              timePointLabel={`취득당시(${acqTimeLabel})`}
            />
          </div>
        )}
        <FieldCard field="cbBuildingStdPriceAtAcq" label={`취득시(${acqTimeLabel}) 건물 기준시가`} unit="원" hint="㎡당 단가 × 연면적(보정계수 반영) = 건물 기준시가 총액">
          <CurrencyInput label="" value={asset.cbBuildingStdPriceAtAcq} onChange={(v) => onChange({ cbBuildingStdPriceAtAcq: v })} hideUnit />
        </FieldCard>
        <div className="flex justify-end">
          <BuildingStdPriceModalButton lockedTaxType="transfer" initialAddress={stdPriceAddress} snapshotKey={`bsp-${asset.assetId}-cbinh-acq`} applyTimePoint="acquisition" hideFloorAreaInput prefill={{ floorArea: totalFloorArea != null ? String(totalFloorArea) : undefined, landAreaM2: asset.cbLandArea, acquisitionDate: asset.acquisitionDate, transferDate }} onApply={(v) => onChange({ cbBuildingStdPriceAtAcq: String(v) })} />
        </div>
        <FieldCard field="cbBuildingStdPriceAtFirst" label={`최초고시시${firstTag} 건물 기준시가`} unit="원">
          <CurrencyInput label="" value={asset.cbBuildingStdPriceAtFirst} onChange={(v) => onChange({ cbBuildingStdPriceAtFirst: v })} hideUnit />
        </FieldCard>
        {/* 최초고시시 칸 계산기 — 이 경로에는 일괄 계산이 없어 칸만 있으면 수동 산정밖에 없었다(리뷰 2026-11 F-32).
            비상속 블록의 `-cb-first` 런처와 같은 배선: 둘째 시점을 「최초고시 시점」으로 표기하고 이 상가의 최초고시일 값을 넘긴다(비면 미주입). */}
        <div className="flex justify-end">
          <BuildingStdPriceModalButton
            lockedTaxType="transfer"
            initialAddress={stdPriceAddress}
            snapshotKey={`bsp-${asset.assetId}-cbinh-first`}
            applyTimePoint="transfer"
            transferSectionLabel="최초고시 시점"
            hideFloorAreaInput
            prefill={{
              floorArea: totalFloorArea != null ? String(totalFloorArea) : undefined,
              landAreaM2: asset.cbLandArea,
              acquisitionDate: asset.acquisitionDate,
              transferDate: firstDate || undefined,
              transferLandPricePerSqm: asset.cbLandPricePerSqmAtFirst,
            }}
            onApply={(v) => onChange({ cbBuildingStdPriceAtFirst: String(v) })}
          />
        </div>
      </ToneCard>

      {/* ③ 개별공시지가 (취득시·최초고시) */}
      <ToneCard tone="amber" sectionNum="3" title="개별공시지가 — 취득시·최초고시 (원/㎡)" bodyClassName="space-y-3">
        <div>
          <p className="mb-1 text-caption font-medium text-amber-700 dark:text-amber-300">취득시({acqTimeLabel})</p>
          {isCommercialPre1990Acquisition(asset) && (
            <>
              <CommercialPre1990LandNotice acquisitionDate={inheritanceDate} />
              <Pre1990LandValuationInput
                form={asset}
                onChange={onChange}
                acquisitionArea={asset.cbLandArea}
                jibun={asset.addressJibun || undefined}
                acquisitionDate={inheritanceDate}
                transferDate={transferDate}
              />
            </>
          )}
          <LandPriceLookupField
            label="취득시 개별공시지가"
            data-field="cbLandPricePerSqmAtAcq"
            pricePerSqm={
              asset.cbLandPricePerSqmAtAcq ||
              derivePre1990CommercialLandPricePerSqmAtAcqString(asset, transferDate ?? "")
            }
            onPricePerSqmChange={(v) => onChange({ cbLandPricePerSqmAtAcq: v })}
            // 조회 기록(결정 5) — 같은 칸을 쓰는 환산 블록(`CommercialBuildingBlock`, 2005 전 증여 상가에서 함께 뜬다)의
            // 일괄 계산기가 이 기록으로 칸이 실제로 채운 연도를 읽는다
            onLookupFill={(v, f) => onChange(landPriceFillPatch("cbLandPricePerSqmAtAcq", v, f))}
            area={parseFloat(asset.cbLandArea || "0") || undefined}
            referenceDate={asset.acquisitionDate || undefined}
            jibun={asset.addressJibun || undefined}
          />
        </div>
        <div>
          <p className="mb-1 text-caption font-medium text-amber-700 dark:text-amber-300">{`최초고시시${firstTag}`}</p>
          <LandPriceLookupField
            label={`최초고시시${firstTag} 개별공시지가`}
            data-field="cbLandPricePerSqmAtFirst"
            pricePerSqm={asset.cbLandPricePerSqmAtFirst}
            onPricePerSqmChange={(v) => onChange({ cbLandPricePerSqmAtFirst: v })}
            onLookupFill={(v, f) => onChange(landPriceFillPatch("cbLandPricePerSqmAtFirst", v, f))}
            area={parseFloat(asset.cbLandArea || "0") || undefined}
            referenceDate={firstDate || undefined}
            jibun={asset.addressJibun || undefined}
          />
        </div>
      </ToneCard>
    </ToneCard>
  );

  // 구조가 두 경우 모두 같아야 날짜 칸이 다시 마운트되지 않는다(위 주석).
  return (
    <>
      {dateCard}
      {!outsideRange && section}
    </>
  );
}
