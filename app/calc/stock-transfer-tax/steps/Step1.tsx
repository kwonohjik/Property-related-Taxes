"use client";

/**
 * Step 1 — 자산·시장·대주주 (v2.2 동적 번호 + 분할 매수·분할 양도)
 *
 * 입력 순서 = 엔진 계산 로직 순서 (feedback_ui_order_follows_logic):
 *   시장 분류 → 회사 분류 → 양도·취득 lot (또는 일자/주식수) → 취득원인(single only) → 대주주 → 기타자산(조건부)
 *
 * 동적 번호 재할당 (Plan v2.2 §8):
 *   - visible sections useMemo로 산출 + idx + 1로 연속 번호
 *   - split 모드 시 cause 섹션 자동 숨김 (lot별 cause 입력)
 *   - 기타자산 조건부 표시
 */

import { useMemo, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DateInput } from "@/components/ui/date-input";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { nanoid } from "nanoid";
import { MarketTypeBlock } from "@/components/calc/stock-transfer/MarketTypeBlock";
import {
  MajorShareholderBlock,
  computeShareRatioFromShares,
} from "@/components/calc/stock-transfer/MajorShareholderBlock";
import { suggestPriorYearEndDate } from "@/lib/tax-engine/stock-transfer/major-shareholder-judgment-date";
import { CompanyTypeBlock } from "@/components/calc/stock-transfer/CompanyTypeBlock";
import { OtherAssetBlock } from "@/components/calc/stock-transfer/OtherAssetBlock";
import { isOtherAssetGroup } from "@/lib/calc/stock-other-asset-scope";
import {
  TradingVenueBlock,
  isTradingVenueApplicable,
} from "@/components/calc/stock-transfer/TradingVenueBlock";
import { AcquisitionInfoBlock } from "@/components/calc/stock-transfer/AcquisitionInfoBlock";
import { SplitLotsBlock } from "@/components/calc/stock-transfer/SplitLotsBlock";
import { SecurityMetadataBlock } from "@/components/calc/stock-transfer/SecurityMetadataBlock";
import { ForeignStockIdentityBlock } from "@/components/calc/stock-transfer/ForeignStockIdentityBlock";
import { ExitTaxIdentityBlock } from "@/components/calc/stock-transfer/ExitTaxIdentityBlock";
import { withAutoSyncMajor } from "@/components/calc/stock-transfer/major-sync";
import { MembershipAcquisitionBlock } from "@/components/calc/stock-transfer/MembershipAcquisitionBlock";
import { facilityMarketPatch } from "@/lib/calc/stock-facility-right-form";
import { isFacilityRight } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { withDeemedBaseReset } from "@/lib/calc/stock-transfer-section94-4-form";
import { isCarryoverExcludedBy94_2Form } from "@/lib/calc/stock-transfer-section94-4-form";
import { effectiveSingleAcquisitionCause } from "@/lib/calc/stock-acquisition-cause";
import { isLotsModeForm } from "@/lib/calc/stock-acquisition-cause";
import { seedAcquisitionLotFromSingle } from "@/lib/calc/stock-lot-seed-from-single";
import { restoreSingleCauseFromLot } from "@/lib/calc/stock-lot-seed-from-single";
import { seedSalePriceFromSingle } from "@/lib/calc/stock-lot-seed-from-single";
import { hasShareChangingAdjustment } from "@/lib/calc/stock-lot-seed-from-single";
import { SYNTH_SINGLE_TRANSFER_ID } from "@/lib/stores/calc-wizard-stock-types";
import { CapitalAdjustmentsBlock } from "@/components/calc/stock-transfer/CapitalAdjustmentsBlock";
import { CarryoverIgnored942Note } from "@/components/calc/stock-transfer/CarryoverNotices";
import { useProfessionalStore } from "@/lib/stores/professional-store";
import { normalizeStockSplitAcqFields } from "@/lib/stores/calc-wizard-stock-split-acq";
import type {
  StockTransferFormData,
  AcquisitionLotForm,
  TransferLotForm,
} from "@/lib/stores/calc-wizard-stock-store";

interface Step1Props {
  form: StockTransferFormData;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

function SectionTitle({ n, title }: { n: number; title: string }) {
  return (
    <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-800 dark:text-slate-200 mb-4">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-700 text-white text-xs font-bold">
        {n}
      </span>
      {title}
    </h2>
  );
}

export function Step1({ form, onChange }: Step1Props) {
  // 세무사 모드 의뢰인 격리 — 기신고 이력 후보 필터 축(영 §158② 합산 모달).
  const { activeClientId } = useProfessionalStore();
  /**
   * 4호(기타자산) 판정이 바뀌어 의제취득일 기준일이 움직이면 취득측 종가 잔재를 비운다(R-1 — 영 §162⑦).
   * 판정에 닿는 입력(시장 종류·양도일·라목·다목)이 모두 이 블록의 onChange를 거친다.
   */
  const deemedSafeChange = (patch: Partial<StockTransferFormData>) => onChange(withDeemedBaseReset(form, patch));
  const syncedChange = withAutoSyncMajor(form, deemedSafeChange);
  /** 분할 → 단일 전환 확인 — 확정 전까지 토글·데이터 불변 */
  const [pendingSingle, setPendingSingle] = useState(false);
  /** 매수·매도 건이 있는 채로 회원권을 고름 — 회원권에는 건 입력이 없어 확인 뒤에 비운다 */
  const [pendingFacility, setPendingFacility] = useState(false);

  /**
   * 발행주식 총수 — 대주주 판정 주식수 모드의 **분모**다 (C-7, 2026-09-08).
   *
   * 종전에는 대주주 판정 섹션 안에도 같은 입력칸이 있었고, 지분율 재산출은 **그쪽**
   * onChange에만 걸려 있었다. 입력 지점을 이 섹션 한 곳으로 모으면서 그 배선도 함께 옮긴다.
   * 옮기지 않으면 「발행주식수를 고쳐도 지분율이 따라오지 않는」 회귀가 생긴다.
   *
   * useEffect → store 미러링 금지 — onChange patch에 동승시킨다.
   * 분모가 0이거나 보유 주식수가 비어 있으면 비율을 건드리지 않는다(자동 0 fallback 금지).
   */
  const handleTotalIssuedSharesChange = (v: string) => {
    const patch: Partial<StockTransferFormData> = { totalIssuedShares: v };
    if (form.selfShareRatioMode === "shares") {
      const ratio = computeShareRatioFromShares(form.selfOwnedShares, v);
      if (ratio !== null) patch.selfShareRatio = ratio;
    }
    if (form.combinedShareRatioMode === "shares") {
      const ratio = computeShareRatioFromShares(form.combinedOwnedShares, v);
      if (ratio !== null) patch.combinedShareRatio = ratio;
    }
    syncedChange(patch);
  };

  // ── lotsMode 토글 마이그레이션 wrapper ──
  const handleLotsModeToggle = (newMode: "single" | "split") => {
    if (newMode === form.lotsMode) return;

    if (newMode === "split") {
      // 일자별 다건이면 매수 건이 정본이다 — 화면에서 쓰지 않는 1단계 옛 값으로 다시 만들지 않는다 (ST-51)
      const keepLots = isLotsModeForm(form) && form.acquisitionLots.length > 0;
      // single → split: 폼-전역 값을 첫 lot으로 마이그레이션 (데이터 보존)
      // 증여자·가업상속·분할취득 칸까지 옮긴다 — Step2 「일자별 다건」 첫 선택과 같은 함수
      const newAcqLots: AcquisitionLotForm[] = keepLots
        ? form.acquisitionLots
        : form.acquisitionDate
          ? [seedAcquisitionLotFromSingle(form)]
          : [];
      const newTrnLot: TransferLotForm | null = form.transferDate
        ? {
            id: nanoid(),
            transferDate: form.transferDate,
            shareCount: form.shareCount,
            perShareTransferPrice: seedSalePriceFromSingle(form),
          }
        : null;
      // 폼-전역 일자는 비운다 — 분할 모드에는 그 칸이 없어(lot 일자가 정본) 남기면 화면 밖 stale 값이
      // 대주주 판정·검증·엔진에 흘러간다. 처음부터 분할로 입력한 폼과 같은 상태가 된다.
      // (분할→단일 은 `applySingleMode` 가 첫 lot 에서 다시 채운다)
      onChange({
        lotsMode: "split",
        acquisitionLots: newAcqLots,
        transferLots: newTrnLot ? [newTrnLot] : [],
        acquisitionDate: "",
        transferDate: "",
        // 다건의 개별법 배정(합성 매도 1건)은 첫 매도 건의 배정이 된다
        ...(keepLots
          ? {
              specificMatchings: newTrnLot
                ? form.specificMatchings
                    .filter((m) => m.transferLotId === SYNTH_SINGLE_TRANSFER_ID)
                    .map((m) => ({ ...m, transferLotId: newTrnLot.id }))
                : [],
            }
          : {}),
      });
    } else {
      /**
       * split → single 은 **입력한 건을 버린다**(첫 건만 남는다) ⇒ 확인이 필요하다.
       *
       * 🔑 여기서 `onChange` 를 부르지 않고 **다이얼로그만 연다**. RadioCardGroup 의
       *    `value` 가 `form.lotsMode` 라서, 확정 전까지 토글은 「분할」에 그대로 머문다
       *    ([[feedback_dialog_data_discard_confirm]] 의 상태 보장 정책).
       *    취소·ESC·바깥 클릭은 데이터도 토글도 건드리지 않는다.
       */
      if (form.acquisitionLots.length > 0 || form.transferLots.length > 0) {
        setPendingSingle(true);
        return;
      }
      applySingleMode();
    }
  };

  /** 분할 → 단일 전환 실제 적용 — 확인을 통과했거나 버릴 데이터가 없을 때만 부른다. */
  function applySingleMode() {
    const firstAcq = form.acquisitionLots[0];
    const firstTrn = form.transferLots[0];
    onChange({
      lotsMode: "single",
      acquisitionDate: firstAcq?.acquisitionDate ?? "",
      perShareAcquisitionPrice: firstAcq?.perShareAcquisitionPrice ?? "",
      transferDate: firstTrn?.transferDate ?? "",
      perShareTransferPrice: firstTrn?.perShareTransferPrice ?? "",
      shareCount: firstTrn?.shareCount ?? firstAcq?.shareCount ?? "",
      acquisitionCause: firstAcq?.acquisitionCause ?? "purchase",
      decedentAcquisitionDate: firstAcq?.decedentAcquisitionDate ?? "",
      preMergerAcquisitionDate: firstAcq?.preMergerAcquisitionDate ?? "",
      // 분할 취득(영 §163①5호) 입력 7필드 — 첫 lot의 값을 단건 폼으로 되돌린다(없으면 기본값)
      ...normalizeStockSplitAcqFields({ ...firstAcq }),
      // 취득 단가·증여자·가업상속 칸도 되돌린다. 단가는 첫 건의 1주당 단가이므로 입력 방식을 그에 맞춘다
      ...(firstAcq ? restoreSingleCauseFromLot(form, firstAcq, firstTrn) : {}),
      ...(firstTrn ? { transferActualInputMode: "per_share" as const } : {}),
      acquisitionLots: [],
      transferLots: [],
      specificMatchings: [],
    });
  }

  // ── 동적 번호 재할당 — visible sections useMemo ──
  const sections = useMemo(() => {
    const items: Array<{ key: string; title: string; render: () => ReactNode }> = [];

    // 0(1번). 기본 사항 (양도인 인적사항 + 종목 식별)
    items.push({
      key: "security",
      title: "기본 사항",
      render: () => (
        <SecurityMetadataBlock
          form={form}
          securityName={form.securityName}
          securityCode={form.securityCode}
          brokerage={form.brokerage}
          accountNumberMasked={form.accountNumberMasked}
          marketType={form.marketType}
          isFacilityRight={isFacilityRight(form)}
          securityMetaFetchedAt={form.securityMetaFetchedAt}
          onChange={syncedChange}
        />
      ),
    });

    // 1. 시장 유형
    items.push({
      key: "market",
      title: "시장 유형",
      render: () => (
        <MarketTypeBlock
          marketType={form.marketType}
          isFacilityRight={isFacilityRight(form)}
          onChange={(marketType) => syncedChange({ marketType, ...facilityMarketPatch(form, false) })}
          onSelectFacilityRight={() =>
            form.acquisitionLots.length > 0 || form.transferLots.length > 0
              ? setPendingFacility(true)
              : syncedChange(facilityMarketPatch(form, true))
          }
        />
      ),
    });

    // PR-4A 해외주식 — 선택 시 별도 입력 블록, 나머지 섹션 스킵
    if (form.marketType === "foreign_stock") {
      items.push({
        key: "foreign",
        title: "해외주식 입력 (§94①3 다목)",
        render: () => <ForeignStockIdentityBlock form={form} onChange={onChange} />,
      });
      return items;  // 대주주·기타자산 섹션 스킵
    }

    // PR-4B 국외전출세 — 선택 시 별도 입력 블록, 나머지 섹션 스킵
    if (form.marketType === "exit_tax") {
      items.push({
        key: "exit_tax",
        title: "국외전출세 입력 (§118의9)",
        render: () => <ExitTaxIdentityBlock form={form} onChange={onChange} />,
      });
      return items;  // 대주주·기타자산 섹션 스킵
    }

    // 회원권(시설물이용권 §94①4호 나목) — 회사·대주주·기타자산 주식 섹션 스킵
    if (isFacilityRight(form)) {
      items.push({
        key: "facility_right",
        title: "회원권 취득·양도",
        render: () => <MembershipAcquisitionBlock form={form} onChange={deemedSafeChange} />,
      });
      return items;
    }

    // 2. 회사 분류 (국내주식 전용)
    items.push({
      key: "company",
      title: "회사 규모 / K-OTC / 벤처기업",
      render: () => <CompanyTypeBlock form={form} onChange={onChange} />,
    });

    // 3. 양도·취득 일자·주식수 (single 또는 split)
    items.push({
      key: "dates",
      title:
        form.lotsMode === "split"
          ? "양도·취득 건 (분할 양도 모드)"
          : "양도·취득 일자 및 주식수",
      render: () => (
        <div className="space-y-4">
          {/* 모드 토글 */}
          <RadioCardGroup
            name="lotsMode"
            value={form.lotsMode}
            options={[
              {
                value: "single",
                label: "단일 양도",
                description: "양도는 한 번에 (취득은 단건/분할 모두 가능)",
              },
              {
                value: "split",
                label: "분할 양도",
                description: "여러 차례 나눠 매도. 산정방법 3종 선택",
              },
            ]}
            layout="inline"
            tone="violet"
            onChange={(v) => handleLotsModeToggle(v)}
          />

          {/* 분기 입력 */}
          {form.lotsMode === "single" ? (
            <div className="space-y-4">
              {/* ⓐ 취득 정보 (amber tone, 취득일·cause·보조일자 통합) */}
              <AcquisitionInfoBlock form={form} onChange={onChange} />

              {/* ⓑ 양도 정보 (emerald tone grid 2cell) */}
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 dark:bg-emerald-950/40">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-emerald-800 font-semibold text-sm dark:text-emerald-200">📤 양도 정보</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <FieldCard label="양도일" required>
                    <DateInput
                      value={form.transferDate}
                      onChange={(v) => {
                        // 대주주 판정 기준일 제안 — 미입력일 때만. 사용자 입력은 덮어쓰지 않는다.
                        // useEffect → store 미러링 금지 정책에 따라 onChange patch에 동승시킨다.
                        const suggested = form.priorYearEndDate
                          ? undefined
                          : suggestPriorYearEndDate(v);
                        const judgmentDatePatch =
                          suggested ? { priorYearEndDate: suggested } : {};
                        // 양도일 변경 시 1개월 종가표 잔재 자동 리셋 (인덱스 misalign 차단 — R-7·E-8)
                        // 양도일은 §157 **임계표 행 선택** 인자다(부칙 「양도하는 분부터」).
                        // 바뀌면 대주주 자동 판정이 달라지므로 syncedChange로 echo를 함께 갱신한다.
                        //
                        // ⚠️ **모드 조건 제거 (2026-09-01)** — 종전에는 `transferStdInputMode === "daily"`
                        //    일 때만 지웠다. direct 모드에서 양도일을 바꾼 뒤 daily로 전환하면 배열이
                        //    낡은 채 살아남아, 표의 실시간 재계산과 저장된 평균이 갈렸다
                        //    (제보 2026-09-01 — 화면 두 줄이 16,560 vs 16,559).
                        //    저장 평균은 §99①3 환산 **분모로 엔진에 가므로** 표시만의 문제가 아니다.
                        //    잔재는 어느 모드에서 생겼든 양도일이 바뀌면 무효다.
                        //    anchor: `__tests__/components/calc/stock-transfer/one-month-avg-stale-mirror.anchor.test.tsx`
                        if (v !== form.transferDate) {
                          syncedChange({
                            transferDate: v,
                            transferPriceDates: [],
                            transferPriceClosing: [],
                            transferDatePriceAvg1Month: "",
                            ...judgmentDatePatch,
                          });
                        } else {
                          syncedChange({ transferDate: v, ...judgmentDatePatch });
                        }
                      }}
                    />
                  </FieldCard>
                  <FieldCard label="양도 주식수" required>
                    <DecimalInput
                      value={form.shareCount}
                      onChange={(v) => onChange({ shareCount: v })}
                      thousandSeparator
                    />
                  </FieldCard>
                </div>
              </div>

              {/* 발행주식 총수 (full-width) */}
              <FieldCard label="발행주식 총수" required>
                <DecimalInput
                  value={form.totalIssuedShares}
                  onChange={handleTotalIssuedSharesChange}
                  thousandSeparator
                />
              </FieldCard>
            </div>
          ) : (
            <>
              {/* lot 일자가 곧 양도일이다 — 단일 양도일 칸과 같은 래퍼(대주주 자동 판정 + 4호 R-1)를 탄다 */}
              <SplitLotsBlock form={form} onChange={syncedChange} />
              {/* 매도 수량 검사가 자본조정을 반영하므로 1단계에서도 받는다 — 2단계 칸과 같은 값 (ST-46) */}
              <CapitalAdjustmentsBlock form={form} onChange={onChange} />
              <FieldCard label="발행주식 총수" required>
                <DecimalInput
                  value={form.totalIssuedShares}
                  onChange={handleTotalIssuedSharesChange}
                  thousandSeparator
                />
              </FieldCard>
            </>
          )}
        </div>
      ),
    });

    // (v1.2) "취득원인" 별도 섹션 폐기 — AcquisitionInfoBlock(취득 정보 카드)에 통합됨
    //   • single 모드: AcquisitionInfoBlock 내부에서 cause + 보조일자 모두 입력
    //   • split 모드: SplitLotsBlock의 lot별 입력 (변경 없음)

    // 4. 대주주 판정 — §94①3(상장·비상장)에서만 의미 있음.
    //    other_asset(§94①4) / foreign_stock(§118의2) / exit_tax(§118의9) 트랙은 대주주 무관 → 섹션 숨김.
    const majorShareholderApplicable =
      form.marketType === "kospi" ||
      form.marketType === "kosdaq" ||
      form.marketType === "konex" ||
      form.marketType === "unlisted";
    if (majorShareholderApplicable) {
      items.push({
        key: "major",
        title: "대주주 판정 (시행령 §157)",
        render: () => <MajorShareholderBlock form={form} onChange={onChange} />,
      });
    }

    // 5. 거래 구분 · 증권거래세 — 대주주 판정이 **아니다**(C-9, 2026-09-08).
    //    §94①3 가목 2) 반대해석(과세대상)과 증권거래세법 §8②(탄력세율)의 축이라 별도 섹션이다.
    //    다만 설명문이 대주주 여부로 4갈래 갈리므로 판정 **바로 뒤**에 둔다.
    if (isTradingVenueApplicable(form)) {
      items.push({
        key: "venue",
        title: "거래 구분 · 증권거래세 (§94①3 가목 2) · 증권거래세법 §8②)",
        render: () => <TradingVenueBlock form={form} onChange={onChange} />,
      });
    }

    // 6. 기타자산 §94①4 — 조건부
    //
    // 술어는 Step3 ② 기본공제·④ API 변환과 **같은 leaf**를 쓴다(단일 소스).
    // 종전 인라인 조건은 `other_asset || 플래그`라 **marketType을 보지 않았다**. 지금은
    // 해외주식·국외전출세가 위에서 조기 반환하므로(`:175`·`:186`) 실동작 차이가 없지만,
    // 같은 판정을 두 벌 유지하면 조기 반환이 바뀌는 순간 조용히 어긋난다.
    if (isOtherAssetGroup(form)) {
      // 이월과세를 골라 둔 채(1단계 원인 또는 매수 건) 제4호가 되면 그 자리에서 알린다
      const carryoverInputIgnored =
        isCarryoverExcludedBy94_2Form(form) &&
        (effectiveSingleAcquisitionCause(form) === "carryover_gift" ||
          (isLotsModeForm(form) && form.acquisitionLots.some((l) => l.acquisitionCause === "carryover_gift")));
      items.push({
        key: "other",
        title: "기타자산 해당 여부 (§94①4)",
        render: () => (
          <>
            <OtherAssetBlock form={form} onChange={deemedSafeChange} activeClientId={activeClientId} />
            {carryoverInputIgnored && <CarryoverIgnored942Note />}
          </>
        ),
      });
    }

    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, onChange]);

  return (
    <div className="space-y-8">
      {sections.map((s, idx) => (
        <section key={s.key}>
          <SectionTitle n={idx + 1} title={s.title} />
          {s.render()}
        </section>
      ))}
      <ConfirmDialog
        open={pendingSingle}
        onOpenChange={setPendingSingle}
        title="분할 입력 건을 버리고 단일 모드로 바꿀까요?"
        description={`입력한 취득 ${form.acquisitionLots.length}건·양도 ${form.transferLots.length}건 중 첫 번째 건만 남고 나머지는 삭제됩니다. 이 동작은 되돌릴 수 없습니다.${
          hasShareChangingAdjustment(form)
            ? " 자본조정이 있어 1주당 취득 금액은 비워집니다 — 증자·감자 뒤 주식수를 기준으로 다시 입력하세요."
            : ""
        }`}
        confirmLabel="삭제하고 단일 모드로"
        destructive
        onConfirm={applySingleMode}
      />
      <ConfirmDialog
        open={pendingFacility}
        onOpenChange={setPendingFacility}
        title="입력한 매수·매도 건을 버리고 회원권으로 바꿀까요?"
        description={`회원권은 1건씩 입력합니다. 입력한 취득 ${form.acquisitionLots.length}건·양도 ${form.transferLots.length}건이 삭제되며 되돌릴 수 없습니다.`}
        confirmLabel="삭제하고 회원권으로"
        destructive
        onConfirm={() => syncedChange(facilityMarketPatch(form, true))}
      />
    </div>
  );
}
