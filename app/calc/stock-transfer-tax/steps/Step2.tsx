"use client";

/**
 * Step 2 — 양도가액·취득가액
 *
 * 입력 순서:
 *   양도가액 모드 → 취득가액 모드 → 환산 (취득 후 상장 / 비상장 보충 평가)
 */

import { useMemo } from "react";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { PostListingValuationCard } from "@/components/calc/stock-transfer/PostListingValuationCard";
import { KiwoomAutoFetchButton } from "@/components/calc/stock-transfer/KiwoomAutoFetchButton";
import { EstimatedUnlistedBlock } from "@/components/calc/stock-transfer/EstimatedUnlistedBlock";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TransferStdPriceSection } from "@/components/calc/stock-transfer/TransferStdPriceSection";
import { Pre1MonthClosingPriceTable } from "@/components/calc/stock-transfer/Pre1MonthClosingPriceTable";
import { AcquisitionStdModeRadio } from "@/components/calc/stock-transfer/AcquisitionStdModeRadio";
import { MarketSampleBlock } from "@/components/calc/stock-transfer/MarketSampleBlock";
import { PreDeemedAcquisitionCard } from "@/components/calc/stock-transfer/PreDeemedAcquisitionCard";
import { PreDeemedLotsClause1Card } from "@/components/calc/stock-transfer/PreDeemedLotsClause1Card";
import { CapitalAdjustmentsBlock } from "@/components/calc/stock-transfer/CapitalAdjustmentsBlock";
import { AcquisitionLotsMatrix } from "@/components/calc/stock-transfer/AcquisitionLotsMatrix";
import { ForeignStockPriceBlock } from "@/components/calc/stock-transfer/ForeignStockPriceBlock";
import { ExitTaxHoldingsBlock } from "@/components/calc/stock-transfer/ExitTaxHoldingsBlock";
import { MembershipPriceBlock } from "@/components/calc/stock-transfer/MembershipPriceBlock";
import { isFacilityRight } from "@/lib/tax-engine/stock-transfer/stock-facility-right";
import { RelatedPartyPriceBlock } from "@/components/calc/stock-transfer/RelatedPartyPriceBlock";
import { AcquisitionAddBackCards } from "@/components/calc/stock-transfer/AcquisitionAddBackCards";
import { evaluateStockTaxedGiftForm } from "@/lib/calc/stock-taxed-gift-163-10-form";
import {
  createEmptyAcquisitionLot,
  type StockTransferFormData,
} from "@/lib/stores/calc-wizard-stock-store";
import { isTradingHaltBypassMarket } from "@/lib/tax-engine/stock-transfer/trading-halt-market-scope";
import { usesUnlistedSupplementaryValuation } from "@/lib/tax-engine/stock-transfer/supplementary-valuation-market";
import { isTradingHaltMarketScopeViolation } from "@/lib/tax-engine/stock-transfer/trading-halt-market-scope";
import { isGiftLikeCause } from "@/lib/tax-engine/stock-transfer/gift-acquisition-163-9";
import { resolveStockDeemedDateString } from "@/lib/tax-engine/stock-transfer/stock-deemed-acquisition-date";
import { isSection94_4Form } from "@/lib/calc/stock-transfer-section94-4-form";
import { CarryoverDonorConversionSection } from "@/components/calc/stock-transfer/CarryoverDonorConversionSection";
import { StockFamilyBusinessCard } from "@/components/calc/stock-transfer/StockFamilyBusinessCard";
import { MERGER_SPLIT_PER_SHARE_HINT, SplitAcquisitionCostCard } from "@/components/calc/stock-transfer/SplitAcquisitionCostCard";
import { isSplitAcqOn } from "@/lib/calc/stock-split-acquisition-form";
import { SplitAllocationPreviewCard } from "@/components/calc/stock-transfer/SplitAllocationPreviewCard";
import { effectiveTransferActualInputMode } from "@/lib/calc/stock-transfer-input-mode";
import { effectiveAcquisitionActualInputMode } from "@/lib/calc/stock-transfer-input-mode";
import { BONUS_TAXED_ACTUAL_ONLY_MESSAGE } from "@/lib/calc/stock-acquisition-cause";
import { isBonusTaxedEstimationBlocked } from "@/lib/calc/stock-acquisition-cause";
import { effectiveSingleAcquisitionCause } from "@/lib/calc/stock-acquisition-cause";
import { isPreDeemedPurchaseForm } from "@/lib/calc/stock-transfer-section94-4-form";
import { isListedStockMarket } from "@/lib/tax-engine/stock-transfer/listed-stock-market";

interface Step2Props {
  form: StockTransferFormData;
  onChange: (patch: Partial<StockTransferFormData>) => void;
  /** 확정 종목이 있어 다종목 합산 신고로 가는가 — 특수관계인 가격 조정은 단건만 지원 */
  isMultiFiling?: boolean;
}

function SectionTitle({ n, title }: { n: number; title: string }) {
  return (
    <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-800 dark:text-slate-200 mb-4">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-700 text-white text-xs font-bold">
        {n}
      </span>
      {title}
    </h2>
  );
}

export function Step2({ form, onChange, isMultiFiling = false }: Step2Props) {
  const transferPriceMode = form.transferPriceMode || "actual";
  // 3중 패턴 default — 분할 모드는 lot 단가가 정본이라 per_share 로 파생(④와 같은 leaf · D-4)
  const transferActualInputMode = effectiveTransferActualInputMode(form);
  const acquisitionMode = form.acquisitionMode || "actual";
  const acquisitionActualInputMode = effectiveAcquisitionActualInputMode(form);
  // 취득 당시 기준시가 입력 방식 — 3중 패턴 default(분모 축 `transferStdInputMode`와 같은 형태)
  const acqInputMode = form.acquisitionStdInputMode || "direct";
  // ④ `acquiredBeforeListing`·⑫ 차단과 같은 술어 — 상장 환산 블록(취득 후 상장 라디오)의 표시 조건(U-15)
  const isListed = isListedStockMarket(form.marketType);
  const isSplitMode = form.lotsMode === "split";
  // 분할 취득(영 §163①5호) 계산이 켜졌는가 — ④·⑧·카드가 같은 술어(`isSplitAcqOn`)를 쓴다. 켜지면 단가·합계 칸은 쓰이지 않는다
  const splitAcqOn = isSplitAcqOn(form);
  /**
   * 영 §163⑨ — 증여·상속 원인이면 취득가액은 평가액(실지거래가액 의제)이다. 그래서
   *  · 매매사례가액은 언제나 막는다.
   *  · 환산취득가는 «취득시점 장부분실»(법 §99①4 후단 — 평가액도 구할 수 없는 경우)일 때만 열린다.
   *    그 토글은 환산 모드 **안**에 있으므로(`EstimatedUnlistedBlock`) 라디오는 토글이 성립할 수 있는
   *    시장(비상장·기타자산·코스닥·코넥스 거래정지 — `isBookLostAtAcquisition`)에서만 연다. 켜지 않은 환산은 ⑧·⑫가 막는다.
   * 날짜는 보지 않는다 — 종전 «의제취득일 전이면 통과»는 평가액 확인 가능성의 대리 지표라 양방향으로 틀렸다.
   */
  // 단건 취득원인 — 분할 모드는 화면 밖 잔존값이라 「매매」로 파생한다(④·⑧과 같은 leaf)
  const singleCause = effectiveSingleAcquisitionCause(form);
  const giftLikeCause = isGiftLikeCause(singleCause);
  const bookLostMarket = usesUnlistedSupplementaryValuation(form.marketType) || isTradingHaltBypassMarket(form.marketType);
  const giftEstimatedDisabled = giftLikeCause && !bookLostMarket;
  // 과세 무상주 — 취득가액은 액면가액(법정)이라 추계 모드를 열지 않는다(⑧·③과 같은 술어).
  // 의제취득일 전 취득이면 영 §176의2④ ①·② 비교를 위해 연다(`isBonusTaxedEstimationBlocked`).
  const bonusTaxed = singleCause === "bonus_taxed";
  const bonusTaxedEstimationClosed = isBonusTaxedEstimationBlocked(singleCause, "estimated", isPreDeemedPurchaseForm(form));
  const is94_4 = isSection94_4Form(form);
  /**
   * 환산 분자(취득일 이전 1개월 종가)의 기준일 — 의제취득일 «전» 취득이면 의제취득일이다
   * (영 §176의2④ · 사전-2015-법령해석재산-0242). 저장값은 사용자가 입력한 날짜 그대로라 여기서 파생한다.
   */
  const acqStdBaseDate = resolveStockDeemedDateString(form.acquisitionDate, is94_4).effectiveDate;
  // 증여 취득 + 가산·차감 카드가 보일 때만 — 과세받은 증여재산가액을 평가액 칸에 합쳐 넣지 않게(이월과세에는 붙이지 않는다)
  const taxedGiftHint =
    singleCause === "gift" && evaluateStockTaxedGiftForm(form).visible
      ? " · 과세받은 증여재산가액은 이 칸에 더하지 말고 아래 칸에 입력하세요"
      : "";
  // 단건 「1주당 취득가액」 안내 — 분할 lot 카드(`AcquisitionLotCard.tsx`)와 같은 원인별 문구
  const perShareAcqHint =
    singleCause === "inheritance"
      ? "상속개시일 「상속세 및 증여세법」 §60~66 평가가액 (원) — 소득세법 시행령 §163⑨"
      : singleCause === "gift" || singleCause === "carryover_gift"
        ? `증여일 「상속세 및 증여세법」 §60~66 평가가액 (원) — 소득세법 시행령 §163⑨${taxedGiftHint}`
        : singleCause === "rights_issue"
          ? "1주당 신주 발행가액 — 납입한 인수가액 (원)"
          : singleCause === "bonus_taxed"
            ? "1주당 액면가액 — 의제배당으로 과세된 금액 (원) · 소득세법 시행령 §27①1호 가목"
            : singleCause === "merger_split"
              ? MERGER_SPLIT_PER_SHARE_HINT
              : "실제 취득가액 (원)";
  const totalAcqHint =
    singleCause === "inheritance"
      ? "상속개시일 「상속세 및 증여세법」 §60~66 평가가액 합계 (원) — 소득세법 시행령 §163⑨"
      : singleCause === "gift" || singleCause === "carryover_gift"
        ? `증여일 「상속세 및 증여세법」 §60~66 평가가액 합계 (원) — 소득세법 시행령 §163⑨${taxedGiftHint}`
        : singleCause === "rights_issue"
          ? "납입한 신주 인수대금 합계 (원)"
          : singleCause === "bonus_taxed"
            ? "무상주 액면가액 합계 — 의제배당으로 과세된 금액 (원) · 소득세법 시행령 §27①1호 가목"
            : "계약서·거래내역 등에 기재된 총 취득대금 (원)";

  // 실가 양도가 합계 미리보기 (per_share 모드)
  const transferTotal = useMemo(() => {
    const perShare = parseAmount(form.perShareTransferPrice);
    const count = parseInt(form.shareCount || "0", 10);
    if (perShare > 0 && count > 0) return perShare * count;
    return null;
  }, [form.perShareTransferPrice, form.shareCount]);

  // 역산 1주당 단가 미리보기 (total 모드, 표시 전용 — store 미러링 금지)
  const reversedPerShare = useMemo(
    () => reversePerShare(form.transferTotalPrice, form.shareCount),
    [form.transferTotalPrice, form.shareCount],
  );

  // 취득가액 total 모드의 같은 미리보기 — **같은 헬퍼**를 쓴다(산식 복제 금지)
  const reversedAcqPerShare = useMemo(
    () => reversePerShare(form.acquisitionTotalPrice, form.shareCount),
    [form.acquisitionTotalPrice, form.shareCount],
  );

  // 교환 양도가 합계 미리보기
  const exchangeTotal = useMemo(() => {
    const prop = parseAmount(form.exchangePropertyValue);
    const debt = parseAmount(form.exchangeDebtRelief);
    const cash = parseAmount(form.exchangeCash);
    return prop + debt + cash;
  }, [form.exchangePropertyValue, form.exchangeDebtRelief, form.exchangeCash]);

  /**
   * 🔑 **국외주식은 이 단계 전체가 다른 화면이다** — 양도·취득가액을 **외화 + 기준환율**로 받는다
   *   (영 §178의5). 종전에는 국내 전용 ①② 를 그대로 내밀었는데, 그 칸들은 국외 body 에 실리지
   *   않아 **계산에 1원도 가지 않는 유령 입력**이었다(계획서 §2.3 실측).
   *   검증(`validateStep2Foreign`)은 처음부터 이 단계의 필드를 보고 있었다.
   */
  if (form.marketType === "foreign_stock") {
    return <ForeignStockPriceBlock form={form} onChange={onChange} />;
  }

  /**
   * 🔑 **국외전출세도 이 단계가 다른 화면이다** — 「양도가액」은 출국일 시가로 «간주»되므로
   *   종목별 보유 현황(§178의9)이 곧 이 단계의 입력이다. 국내 ①② 는 exit body 에 실리지 않는다.
   */
  if (form.marketType === "exit_tax") {
    return <ExitTaxHoldingsBlock form={form} onChange={onChange} />;
  }

  // 회원권 — 1건 총액과 시가표준액만 받는다(주식수·교환·보충평가 칸은 body에 실리지 않는다)
  if (isFacilityRight(form)) return <MembershipPriceBlock form={form} onChange={onChange} />;

  return (
    <div className="space-y-8">
      {isSplitMode && (
        <div className="rounded-lg border border-violet-300 bg-violet-50/60 p-4 text-sm text-violet-900 dark:text-violet-200 dark:bg-violet-950/40">
          <p className="font-semibold mb-1">🔀 분할 양도 모드 활성</p>
          <p className="text-xs">
            양도가액·취득가액은 1단계의 건별 입력에서 자동 산출되며, 산출 값은 아래 ①·② 에서 확인할 수 있습니다.
            <br />취득가 산정방법은 <strong>실가(actual)</strong>만 지원되며, 환산·매매사례·감정·액면가·교환 모드는 사용할 수 없습니다.
            <br />의제취득일 전 매수 건이 있으면 ① 의제취득일 현재 가액은 아래 「취득가액」의 ① 비교 카드에서 견줄 수 있습니다.
          </p>
        </div>
      )}

      {/* ① 양도가액 모드 */}
      <section>
        <SectionTitle n={1} title="양도가액" />
        <div className="space-y-4">
          <RadioCardGroup
            name="transferPriceMode"
            value={transferPriceMode}
            onChange={(v) => onChange({ transferPriceMode: v as "actual" | "exchange" })}
            tone="emerald"
            layout="inline"
            options={[
              { value: "actual", label: "실가", description: "1주당 양도가액 × 주식수" },
              {
                value: "exchange",
                label: "교환",
                description: "부동산·채무면제·현금 교환 (비상장·기타자산)",
              },
            ]}
          />

          {/* 분할 모드 — 1단계 매도 건 합계 (입력칸 없음 · D-3) */}
          {transferPriceMode === "actual" && isSplitMode && (
            <SplitAllocationPreviewCard form={form} side="transfer" />
          )}

          {/* 실가 양도가 — 서브 입력 방식 분기 */}
          {transferPriceMode === "actual" && !isSplitMode && (
            <div className="space-y-3">
              {/* 서브 입력 방식 (per_share / total) */}
              <FieldCard label="입력 방식">
                <RadioCardGroup
                  name="transferActualInputMode"
                  value={transferActualInputMode}
                  onChange={(v) =>
                    onChange({ transferActualInputMode: v as "per_share" | "total" })
                  }
                  tone="emerald"
                  layout="inline"
                  options={[
                    {
                      value: "total",
                      label: "합계 직접 입력",
                      description: "양도가액 총액을 원 단위로 직접 입력 (§96① 실지거래가액)",
                    },
                    {
                      value: "per_share",
                      label: "1주당 단가",
                      description: "1주당 양도가액 × 주식수",
                    },
                  ]}
                />
              </FieldCard>

              {/* per_share 분기 */}
              {transferActualInputMode === "per_share" && (
                <>
                  <CurrencyInput
                    label="1주당 양도가액"
                    required
                    hint="실제 거래 가격 (원)"
                    value={form.perShareTransferPrice}
                    onChange={(v) => onChange({ perShareTransferPrice: v })}
                  />
                  {transferTotal && (
                    <div className="rounded border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300 dark:bg-emerald-950/40">
                      양도가액 합계: {parseAmount(form.perShareTransferPrice).toLocaleString("ko-KR")} ×{" "}
                      {parseInt(form.shareCount || "0", 10).toLocaleString("ko-KR")}주 ={" "}
                      <strong>{transferTotal.toLocaleString("ko-KR")}</strong>
                    </div>
                  )}
                </>
              )}

              {/* total 분기 — 합계 직접 입력 */}
              {transferActualInputMode === "total" && (
                <>
                  <CurrencyInput
                    label="양도가액 합계"
                    required
                    hint="계약서·등기부 등에 기재된 총 양도대금 (원)"
                    value={form.transferTotalPrice}
                    onChange={(v) => onChange({ transferTotalPrice: v })}
                  />
                  {reversedPerShare && (
                    <ReversePerShareNote info={reversedPerShare} tone="emerald" />
                  )}
                </>
              )}
            </div>
          )}

          {/* 교환 양도가 (PR-2 실구현) */}
          {transferPriceMode === "exchange" && (
            <div className="space-y-3">
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-700 dark:text-amber-300 dark:bg-amber-950/40">
                <p className="font-medium">교환 양도가 (비상장·기타자산)</p>
                <p className="text-xs mt-1">
                  부동산 가액 + 채무면제액 + 현금의 합계가 양도가액입니다 (§96①).
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <CurrencyInput
                  label="부동산 가액"
                  hint="교환으로 받은 부동산의 시가 (원)"
                  value={form.exchangePropertyValue}
                  onChange={(v) => onChange({ exchangePropertyValue: v })}
                />
                <CurrencyInput
                  label="채무면제액"
                  hint="양수인이 인수한 채무 금액 (원)"
                  value={form.exchangeDebtRelief}
                  onChange={(v) => onChange({ exchangeDebtRelief: v })}
                />
                <CurrencyInput
                  label="현금"
                  hint="교환 과정에서 받은 현금 (원)"
                  value={form.exchangeCash}
                  onChange={(v) => onChange({ exchangeCash: v })}
                />
              </div>
              {exchangeTotal > 0 && (
                <div className="rounded border border-amber-200 bg-amber-50/60 px-3 py-2 text-sm text-amber-700 dark:text-amber-300 dark:bg-amber-950/40">
                  교환 양도가액 합계:{" "}
                  <strong>{exchangeTotal.toLocaleString("ko-KR")}</strong>원
                </div>
              )}
            </div>
          )}

          {/* 특수관계인 등에게 시가보다 높게 양도 — 법 §96③ (양도가액 입력 바로 뒤 · 노출 범위는 블록이 판정) */}
          <RelatedPartyPriceBlock side="sale" form={form} onChange={onChange} isMultiFiling={isMultiFiling} />
        </div>
      </section>

      {/* ② 취득가액 모드 */}
      <section>
        <SectionTitle n={2} title="취득가액" />
        <div className="space-y-4">
          <RadioCardGroup
            name="acquisitionMode"
            value={acquisitionMode}
            onChange={(v) =>
              onChange({ acquisitionMode: v as StockTransferFormData["acquisitionMode"] })
            }
            tone="amber"
            layout="stack"
            // 3개를 한 행에 둔다(모바일은 항상 1열). 모드를 고른 «뒤»에 그 모드 전용 블록이
            // 바로 아래 펼쳐지고 거기에 조문·산식이 다시 나오므로, 라벨만으로 충분하다 —
            // description 을 붙이면 같은 조문을 두 번 읽히면서 세로만 먹는다.
            columns={3}
            options={[
              { value: "actual", label: "실가" },
              { value: "estimated", label: "환산취득가", disabled: isSplitMode || giftEstimatedDisabled || bonusTaxedEstimationClosed },
              { value: "sale_case", label: "매매사례가액", disabled: isSplitMode || giftLikeCause || bonusTaxedEstimationClosed },
              // 감정가액 모드 제거 — 영§176의2③2호 단서에 의해 주식등 적용 불가
              // 액면가(장부분실) 모드 제거 — 법 §99①4 후단은 §165④ 보충평가 «안에서»
              //   분자를 대체하는 단서라 환산취득가 하위 토글(`acqFaceValueOnly`)로 일원화했다
            ]}
          />

          {/* 영 §163⑨ — 증여·상속 취득가액은 평가액(실지거래가액 의제) → 매매사례 불가 · 환산은 장부분실일 때만(국심2007중1761).
              ⑧·⑫·복원 마이그레이션과 같은 술어. */}
          {giftLikeCause && (
            <p className="text-xs text-amber-800 dark:text-amber-200" data-testid="gift-valuation-only-notice">
              증여·상속받은 주식의 취득가액은 증여일·상속개시일 현재 「상속세 및 증여세법」 제60조~제66조에 따른
              평가액이며 이를 실지거래가액으로 봅니다 —{" "}
              {bookLostMarket
                ? "매매사례가액은 쓸 수 없습니다. 환산취득가는 장부 분실 등으로 취득 당시 기준시가를 확인할 수 없을 때에만 쓸 수 있으니, 환산취득가를 고른 뒤 「취득시점 장부분실」을 켜세요"
                : "환산취득가·매매사례가액은 쓸 수 없습니다"}{" "}
              (소득세법 §99①4 후단 · 시행령 §163⑨).
              {singleCause === "carryover_gift" &&
                " 이월과세 적용 시의 증여자 취득가액은 1단계 「증여자 취득가액 산정 방식」에서 정합니다."}
              {singleCause === "gift" &&
                " 다만 「상속세 및 증여세법」 제34조~제39조·제39조의2·제39조의3·제40조·제41조의2~제41조의5·제42조·제42조의2·제42조의3에 따른 증여로 받은 주식은 이 평가액 의제 대상이 아닙니다(시행령 §163⑨ 괄호). 증여세를 과세받은 증여재산가액은 평가액에 합치지 않고 시행령 §163⑩1호에 따라 따로 가산·차감합니다."}
            </p>
          )}

          {bonusTaxedEstimationClosed && !isSplitMode && (
            <p className="text-xs text-amber-800 dark:text-amber-200" data-testid="bonus-taxed-face-value-notice">
              {BONUS_TAXED_ACTUAL_ONLY_MESSAGE}
            </p>
          )}

          {/* 의제취득일 전 매수 — 영 §176의2④ 「① 의제취득일 현재 가액 vs ② 실가 + 생산자물가상승분」 (Z-1) */}
          <PreDeemedAcquisitionCard form={form} onChange={onChange} />

          {/* 실가 취득가 */}
          {acquisitionMode === "actual" && isSplitMode && (
            <>
              {/* 분할·다건 lot — 의제취득일 전 매수 ① 비교 입력 (영 §176의2④1호). 입력 → 미리보기 순서 */}
              <PreDeemedLotsClause1Card form={form} onChange={onChange} />
              <SplitAllocationPreviewCard form={form} side="acquisition" />
            </>
          )}
          {acquisitionMode === "actual" && !isSplitMode && (
            <div className="space-y-3">
              {/* 분할로 취득한 주식(영 §163①5호) — 토글은 영향받는 입력 방식·단가 칸 직전. 켜지면 아래 입력 방식·단가·합계 칸은 숨긴다(엔진이 입력 6필드에서 산출) */}
              <SplitAcquisitionCostCard form={form} onChange={onChange} />
              {/* 서브 입력 방식 (per_share / lots) */}
              {!splitAcqOn && (
                <FieldCard label="입력 방식">
                  <RadioCardGroup
                    name="acquisitionActualInputMode"
                    value={acquisitionActualInputMode}
                    onChange={(v) => {
                      const mode = v as "per_share" | "lots" | "total";
                      if (mode === "lots" && form.acquisitionLots.length === 0) {
                        // 자동 1행 추가 — useEffect 미러링 금지, onChange 내 cross-field
                        onChange({
                          acquisitionActualInputMode: mode,
                          acquisitionLots: [createEmptyAcquisitionLot()],
                        });
                      } else {
                        onChange({ acquisitionActualInputMode: mode });
                      }
                    }}
                    tone="amber"
                    layout="inline"
                    options={[
                      {
                        value: "total",
                        label: "합계 직접 입력",
                        description: "취득가액 총액을 원 단위로 직접 입력 (§97① 실지거래가액)",
                      },
                      {
                        value: "per_share",
                        label: "1주당 단가",
                        description: "1주당 취득가액 × 양도 주식수",
                      },
                      {
                        value: "lots",
                        label: "일자별 다건",
                        description: "여러 시점 분할 매수 건별 입력 (§97① 실지거래가액)",
                      },
                    ]}
                  />
                </FieldCard>
              )}

              {!splitAcqOn && acquisitionActualInputMode === "per_share" && (
                <CurrencyInput
                  label={bonusTaxed ? "1주당 액면가액" : "1주당 취득가액"}
                  required
                  hint={perShareAcqHint}
                  value={form.perShareAcquisitionPrice}
                  onChange={(v) => onChange({ perShareAcquisitionPrice: v })}
                />
              )}

              {!splitAcqOn && acquisitionActualInputMode === "total" && (
                <>
                  <CurrencyInput
                    label={bonusTaxed ? "액면가액 합계" : "취득가액 합계"}
                    required
                    hint={totalAcqHint}
                    value={form.acquisitionTotalPrice}
                    onChange={(v) => onChange({ acquisitionTotalPrice: v })}
                  />
                  {reversedAcqPerShare && (
                    <ReversePerShareNote info={reversedAcqPerShare} tone="amber" />
                  )}
                </>
              )}

              {acquisitionActualInputMode === "lots" && (
                <>
                  {transferActualInputMode === "total" && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-4 py-3 text-xs text-amber-700 dark:text-amber-300 dark:bg-amber-950/40">
                      <p className="font-medium mb-1">⚠️ 양도가액 합계 + 취득 다건 조합 안내</p>
                      <p>
                        양도가액을 합계로 입력하고 취득가액을 다건으로 입력하면 양도 1주당 단가를{" "}
                        <code className="bg-amber-100 px-1 rounded dark:bg-amber-900/40">round(합계 ÷ 양도 주식수)</code> 로 역산합니다.
                        합계가 양도 주식수로 정확히 나누어 떨어지지 않으면 결과 양도가액에 ±(양도주식수−1)원 잔돈 오차가 발생할 수 있습니다.
                      </p>
                    </div>
                  )}
                  <AcquisitionLotsMatrix
                    lots={form.acquisitionLots}
                    onChange={(lots) => onChange({ acquisitionLots: lots })}
                    costAllocationMethod={form.costAllocationMethod}
                    onCostMethodChange={(method) =>
                      onChange({ costAllocationMethod: method })
                    }
                    specificMatchings={form.specificMatchings}
                    onMatchingsChange={(matchings) =>
                      onChange({ specificMatchings: matchings })
                    }
                    transferShareCount={parseInt(form.shareCount || "0", 10)}
                    form={form}
                  />
                  {/* lots-only — 매트릭스 아래: 취득일을 입력하는 동안 카드가 위에 생겨 입력 위치가 밀리지 않게 한다 */}
                  <PreDeemedLotsClause1Card form={form} onChange={onChange} />
                </>
              )}
            </div>
          )}

          {/* 특수관계인 등으로부터 시가보다 낮게 취득 — 영 §163⑩ (취득가액 입력 바로 뒤) */}
          <RelatedPartyPriceBlock side="purchase" form={form} onChange={onChange} isMultiFiling={isMultiFiling} />

          {/* 과세받은 증여재산가액·증여의제이익의 가산·차감 — 영 §163⑩1호 */}
          <AcquisitionAddBackCards form={form} onChange={onChange} />

          {/* §97의2④ 가업상속공제 주식 — 실가 단건 취득 블록 바로 아래(술어·잔존값 inert는 카드·④·⑧ 공유 leaf) */}
          <StockFamilyBusinessCard form={form} onChange={onChange} />

          {/* 이월과세 증여자 기준 환산 — 수증자 실가(평가액)와 별개로 A의 분모만 받는다 (§97의2①1호 나목) */}
          {acquisitionMode === "actual" &&
            !isSplitMode &&
            singleCause === "carryover_gift" &&
            (form.donorAcquisitionMethod || "actual") === "estimated" && (
              <CarryoverDonorConversionSection form={form} onChange={onChange} />
            )}

          {/* 환산 — 상장 */}
{acquisitionMode === "estimated" && isListed && (
            <div className="space-y-4">
              {/*
                🔄 **S3 — 조합에서 «단일 축»으로.**

                종전에는 ToggleCard 3개(양도일 정지 · 취득일 정지 · 취득 후 상장)의 조합이었고,
                그중 둘은 법령상 양립 불가라 ⑧·⑫가 런타임으로 막았다 — 「UI는 통과시키고
                validate가 막는」 모순이다. 배타적 4상태를 라디오 하나로 표현해 그 조합을
                **만들 수 없게** 했다(계획서 Q-2 3안).

                순서: ① 분모(항상) → ② 방식 선택 → ③ 방식별 전용 입력.
                산식이 소비하는 순서이자, 스위치와 그 지배 대상이 인접하는 순서다.
              */}
              {/*
                거래정지가 감지돼도 **코스피는 고를 것이 없다** — 영 §165③의 우회는 코스닥·코넥스
                전용이라 유가증권시장은 §99①3 종가평균 그대로다. 종전 문구는 그 경우에도
                「거래정지를 고르세요」라고 안내해 이제는 disabled 인 옵션을 가리켰다.
              */}
              {form.kiwoomTradingHalt && form.acquisitionStdMode !== "halt_transfer" && (
                <div className="rounded-lg border border-amber-300 bg-amber-50/70 px-4 py-2 text-xs text-amber-800 dark:text-amber-200 dark:bg-amber-950/40">
                  {isTradingHaltMarketScopeViolation(form.marketType) ? (
                    <>⚠ 키움 조회에서 거래정지·관리종목이 감지되었습니다 — 다만 유가증권시장
                      상장주식은 거래정지 중이어도 「소득세법」 제99조 제1항 제3호에 따라 양도일·취득일
                      이전 1개월 종가평균으로 평가합니다(소령 §165③의 보충 평가 우회는 코스닥·코넥스
                      전용). 아래 방식을 바꿀 필요가 없습니다.</>
                  ) : (
                    <>⚠ 키움 조회에서 거래정지·관리종목이 감지되었습니다 — 해당 시 아래에서
                      「양도일 거래정지」 또는 「취득일 거래정지」를 고르세요.</>
                  )}
                </div>
              )}

              {/* ① 분모 — 네 갈래 중 셋에서 공통. halt_transfer면 안내로 치환된다 */}
              <TransferStdPriceSection form={form} onChange={onChange} />

              {/* ② 산정 방식 — 배타적 4상태 */}
              <AcquisitionStdModeRadio
                marketType={form.marketType}
                value={form.acquisitionStdMode}
                onChange={(mode) =>
                  /*
                    F-10 계승 — 방식을 벗어나면 §165⑤ 전용 축(`listingStdInputMode`)을
                    `direct`로 되돌린다. 그 라디오는 `PostListingValuationCard` 안에만 있어
                    다른 방식에서 `daily`가 남으면 되돌릴 UI가 없다.
                    ⚠️ **한 번의 patch로** — 나눠 부르면 뒤 호출이 앞의 spread를 덮어쓴다.
                    anchor: `__tests__/components/post-listing-toggle-off-normalizes-mode.anchor.test.tsx`
                  */
                  onChange(
                    mode === "post_listing"
                      ? { acquisitionStdMode: mode }
                      : { acquisitionStdMode: mode, listingStdInputMode: "direct" },
                  )
                }
              />

              {/* ③ 방식별 전용 입력 — 케이스 매트릭스와 1:1 */}
              {form.acquisitionStdMode === "monthly_avg" && (
                <ToneCard
                  tone="emerald"
                  sectionNum={2}
                  title="취득 당시 기준시가 (환산비율의 분자)"
                  bodyClassName="space-y-3"
                >
                  {/*
                    취득일 축 자동조회 — 분자(§99①3)도 같은 산식이다.
                    🔑 현재 거래정지로 «막지 않는다» — §52의2③이 문제 삼는 것은
                       「취득일 이전 1개월 구간」의 정지이지 조회 시점의 상태가 아니다.
                  */}
                  {/*
                    입력 방식 — 분모 축(`TransferStdPriceSection`)과 **같은 형태**다.
                    종전에는 이 축에 단일 숫자 칸만 있어 두 화면이 크게 달랐다(제보 2026-09-10).
                    ⚠️ 이 라디오는 `monthly_avg` 카드 «안에만» 있다 — 다른 방식에서 daily가
                       남으면 되돌릴 UI가 없으므로 normalize가 축을 게이팅한다
                       (`calc-wizard-stock-normalize.ts` — `listingStdInputMode`와 같은 형태).
                  */}
                  <FieldCard label="기준시가 입력 방식">
                    <RadioCardGroup
                      name="acquisitionStdInputMode"
                      value={acqInputMode}
                      onChange={(v) =>
                        onChange({ acquisitionStdInputMode: v as "direct" | "daily" })
                      }
                      tone="emerald"
                      layout="inline"
                      options={[
                        { value: "direct", label: "직접 입력 (1개월 평균 단일 숫자)" },
                        { value: "daily", label: "일자별 입력 (자동 평균 산정)" },
                      ]}
                    />
                  </FieldCard>

                  <KiwoomAutoFetchButton
                    axis="acquisition"
                    securityCode={form.securityCode}
                    transferDate={acqStdBaseDate}
                    marketType={form.marketType}
                    tradingHalt={false}
                    onFill={onChange}
                  />
                  {acqInputMode === "direct" ? (
                    <CurrencyInput
                      label="취득시 1주당 기준시가 (취득일 이전 1개월 종가평균)"
                      required
                      hint="모법 §99①3 — 환산비율의 분자. 개산공제(§163⑥4) 산정 기준액"
                      value={form.acquisitionDatePriceAvg1Month}
                      onChange={(v) => onChange({ acquisitionDatePriceAvg1Month: v })}
                      placeholder="취득일 이전 1개월 종가평균 (1주당)"
                    />
                  ) : (
                    /*
                      요약줄은 표 안의 것 **하나만** 둔다 — 저장 필드를 읽는 줄과 매 렌더
                      재계산하는 줄이 갈렸던 사고가 분모 축에 있었다(2026-09-01).
                    */
                    <Pre1MonthClosingPriceTable
                      form={{ ...form, acquisitionDate: acqStdBaseDate }}
                      onChange={onChange}
                      axis="acquisition"
                    />
                  )}
                </ToneCard>
              )}

              {form.acquisitionStdMode === "halt_acquisition" && (
                <ToneCard
                  tone="emerald"
                  sectionNum={2}
                  title="취득 당시 기준시가 — 비상장 보충 평가 (소령 §165③·§165④)"
                >
                  {/* 취득측 보충 평가 — 취득연도 NI/NA + 순자산 단독 사유만 */}
                  <EstimatedUnlistedBlock form={form} onChange={onChange} acquisitionSideOnly />
                </ToneCard>
              )}

              {form.acquisitionStdMode === "post_listing" && (
                <PostListingValuationCard form={form} onChange={onChange} />
              )}

              {form.acquisitionStdMode === "halt_transfer" && (
                <ToneCard
                  tone="emerald"
                  sectionNum={2}
                  title="양도·취득 당시 기준시가 — 비상장 보충 평가 (소령 §165③·§165④)"
                >
                  {/* [C-2] 거래정지 우회 — 비상장 보충 평가(simple·full·사례49 전체) */}
                  <EstimatedUnlistedBlock form={form} onChange={onChange} />
                </ToneCard>
              )}

              <p className="text-xs text-emerald-700 dark:text-emerald-300">
                ※ 환산 모드에서는 시행령 §163⑥4에 따라 개산공제(취득기준시가 × 1%)가 자동
                적용되며 실비 입력값은 무시됩니다.
              </p>
            </div>
          )}

          {/* 환산 — 비상장 보충적 평가 (PR-2 실구현) */}
          {acquisitionMode === "estimated" && !isListed && (
            <EstimatedUnlistedBlock form={form} onChange={onChange} />
          )}

          {/* R-1' 매매사례가액 — sale_case 모드 강화 (영§176의2③1호) */}
          {acquisitionMode === "sale_case" && (
            <MarketSampleBlock
              form={form}
              onChange={onChange}
              isListed={isListed}
              // 의제취득일 전 매수면 사례 기준일은 의제취득일(영 §176의2④1호) — 엔진 `stock-transfer-pr2-detail.ts`와 같은 기준
              baseDateLabel={isPreDeemedPurchaseForm(form) ? "의제취득일" : "취득일"}
            />
          )}

          {/* 매매사례가액 취득 — 개산공제 base = 취득당시 기준시가 (소득세법 §97②2호 본문 · 영 §163⑥4).
              비상장·기타자산 주식등의 기준시가는 §99①4 → 영 §165④ 보충평가 — 취득일 거래정지(C-1)와 같은 취득측 입력을 재사용한다. */}
          {acquisitionMode === "sale_case" && !isListed && (
            <ToneCard
              tone="emerald"
              sectionNum={2}
              title="취득 당시 기준시가 — 개산공제 기준 (소령 §163⑥4·§165④)"
            >
              <p className="text-xs text-emerald-700 dark:text-emerald-300/80">
                매매사례가액으로 취득가액을 정하면 필요경비는 <strong>취득가액 + 취득 당시 기준시가 × 1%</strong>
                (개산공제)입니다. 실제 경비로 바꾸는 §97②2호 단서는 환산취득가액에만 있습니다.
              </p>
              <EstimatedUnlistedBlock form={form} onChange={onChange} acquisitionSideOnly />
            </ToneCard>
          )}

          {/* 감정가액 모드 제거 — 영§176의2③2호 단서: 주식등 적용 불가 (2026-05-19) */}


          {/* R-2 자본조정 (무상증자·감자) — 모든 모드 공통 (영§17② 단서) */}
          <CapitalAdjustmentsBlock form={form} onChange={onChange} />
        </div>
      </section>
    </div>
  );
}


/**
 * 합계 ÷ 주식수 **역산 미리보기** (표시 전용 — store 미러링 금지).
 *
 * 양도가액·취득가액 두 축이 **같은 산식**을 쓴다. 복제하면 한쪽만 고쳐져 조용히 어긋난다.
 * `isExact`는 잔돈이 0일 때만 참이고, 떨어지지 않아도 **총액이 정본**이라 계산에는 영향이 없다.
 */
function reversePerShare(
  totalStr: string,
  countStr: string,
): { perShare: number; isExact: boolean; total: number; count: number } | null {
  const total = parseAmount(totalStr);
  const count = parseInt(countStr || "0", 10);
  if (total <= 0 || count <= 0) return null;
  return { perShare: total / count, isExact: total % count === 0, total, count };
}

function ReversePerShareNote({
  info,
  tone,
}: {
  info: NonNullable<ReturnType<typeof reversePerShare>>;
  tone: "emerald" | "amber";
}) {
  const ok =
    tone === "emerald"
      ? "border-emerald-200 bg-emerald-50/60 text-emerald-700 dark:text-emerald-300 dark:bg-emerald-950/40"
      : "border-amber-200 bg-amber-50/60 text-amber-700 dark:text-amber-300 dark:bg-amber-950/40";
  return info.isExact ? (
    <div className={`rounded border px-3 py-2 text-sm ${ok}`}>
      참고: 1주당 단가 = <strong>{info.perShare.toLocaleString("ko-KR")}</strong>{" "}
      ({info.total.toLocaleString("ko-KR")} ÷ {info.count.toLocaleString("ko-KR")}주)
    </div>
  ) : (
    <div className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/20 px-3 py-2 text-sm text-slate-600 dark:text-slate-400">
      참고: 1주당 단가 = <strong>{info.perShare.toFixed(4)}</strong>{" "}
      ({info.total.toLocaleString("ko-KR")} ÷ {info.count.toLocaleString("ko-KR")}주) — 정확히 떨어지지 않음.
      총액 그대로 사용합니다.
    </div>
  );
}
