/**
 * 다주택 중과세 상세 판정 결과 카드
 *
 * TransferTaxResult.multiHouseSurchargeDetail 데이터를 시각화.
 * - 유효 주택 수 / 원시 주택 수
 * - 산정 제외 주택 목록 (배제 이유)
 * - 중과 배제 사유
 * - 경고 메시지
 */

import { cn } from "@/lib/utils";
import type { ExcludedHouse, ExclusionReason } from "@/lib/tax-engine/multi-house-surcharge";
import { marriageSubtractionStatusSentences } from "@/lib/tax-engine/multi-house-surcharge-marriage-subtraction";
import type { MarriageSubtractionStatus, MultiHouseSurchargeResult } from "@/lib/tax-engine/types/multi-house-surcharge.types";
import { TRANSFER_RENTAL_HOUSING } from "@/lib/tax-engine/legal-codes/transfer";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer";
import { CRISIS_ACQ_SOURCES } from "@/lib/tax-engine/legal-codes/surcharge-transition";
import { CrisisOriginBarLine } from "@/components/calc/results/surcharge/CrisisOriginBarLine";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { rowConclusionLabel } from "@/components/calc/results/surcharge/surcharge-labels";
import { surchargeCardTone } from "@/components/calc/results/surcharge/surcharge-labels";
import { suspensionCitation } from "@/components/calc/results/surcharge/surcharge-labels";
import { countExclusionHouseRef, type HouseRefRow } from "@/components/calc/results/transfer/count-exclusion-house-ref";

interface MultiHouseSurchargeDetail {
  effectiveHouseCount: number;
  rawHouseCount: number;
  excludedHouses: ExcludedHouse[];
  exclusionReasons: ExclusionReason[];
  isRegulatedAtTransfer: boolean;
  warnings: string[];
  excludedPresaleRights?: Array<{ id: string; reason: string }>;
  /** MHS2612-MS-55 — 혼인 배우자 차감 창의 열림·닫힘 사유(닫힘이면 사유 문장을 그린다) */
  marriageSubtractionStatus?: MarriageSubtractionStatus;
  /** MHS2612-MS-45 — 중과 판정 주택 집합에 STEP 0.5가 더한 §155⑳ 카드 임대 호 행 id(echo) */
  cardRentalHouseIds?: string[];
  /** 소득세법 부칙(2008.12.26.) 제14조① — 취득기간(2009.3.16~2012.12.31) 세율 중과배제(장특 배제는 유지). MHS2612-C37 */
  rateSurchargeStatutoryExcluded?: boolean;
  /** MHS2612-MS-20 (O-37) — 위기 취득 판정일 echo. 이 카드는 `original_member_house` · `self_rebuild_house`(SR1225-144) 갈래(블록 모델)만 읽는다 */
  crisisAcquisition?: { kind: string; date: string };
  /** 위기 취득 특례의 취득 경위 배제 echo(집행기준 104-0-9·10) — 있으면 `rateSurchargeStatutoryExcluded`는 없고 일반 중과로 흐른다. 안내문은 `warnings`에 있다 */
  crisisOriginBar?: NonNullable<MultiHouseSurchargeResult["crisisOriginBar"]>;
}

interface Props {
  detail: MultiHouseSurchargeDetail;
  /** MHS2612-C37 (D-11) — 엔진이 실제로 장기보유특별공제를 배제했을 때(`lthdExclusionReason === "multi_house_surcharge"`)만 true. 없으면 장특 배제 문장을 그리지 않는다. */
  lthdExcludedBySurcharge?: boolean;
  /** SR1225-113 — 결과 화면이 가진 명부(폼의 다른 보유 주택). 「산정 제외 주택」을 「보유 주택 N」으로 적는 데만 쓴다. */
  houses?: readonly HouseRefRow[];
  /**
   * SR1225-32 — 판정 echo(`multiHouseSurchargeEvaluation`). 있으면 결론 한 줄(한시 유예면 근거 호)을 그린다.
   * 연간 합산 · 함께 양도(`ValuationDetailCards`)만 넘긴다 — 단건 · 겸용은 유예 배너(`SurchargeSuspendedNotice`)가 따로 있다.
   */
  evaluation?: Pick<MultiHouseSurchargeResult, "surchargeType" | "isSurchargeSuspended" | "rateSurchargeStatutoryExcluded" | "surchargeSuspensionClause" | "surchargeSuspensionBasis">;
  /** 양도일(YYYY-MM-DD) — 유예 근거의 목 표기를 가른다(`evaluation`과 함께 넘긴다) */
  transferDate?: string;
}

/** SR1225-113 — 산정 제외 주택 이름. 내부 행 id는 화면에 내보내지 않는다. */
function excludedHouseName(houseId: string, houses: readonly HouseRefRow[] | undefined, cardRentalHouseIds: readonly string[] | undefined): string {
  if (houseId === "selling") return "양도 주택";
  // 장기임대주택 카드 호는 명부에 없고 id 자체가 「임대주택 N호」다(rental-card-surcharge-rows.ts)
  if (cardRentalHouseIds?.includes(houseId)) return `장기임대주택 카드 ${houseId}`;
  return countExclusionHouseRef(houses, houseId) ?? "보유 주택";
}

// 제외 사유 레이블 매핑
// MHS2612-MS-65 — satisfies 키 가드: 엔진 union 키가 빠지면 컴파일 실패(타입 주석으로 바꾸지 말 것)
export const EXCLUDED_REASON_LABEL = {
  inherited_5years: "상속주택 (5년 이내)",
  co_inherited_minor_share: "공동상속주택 소수지분 (§167의3②2호)",
  long_term_rental: "장기임대 등록주택",
  // MHS2612-MS-48 — 두 사유는 같은 한도식(기준시가 3억 이하)이고 수도권 읍·면에도 붙는다 — 「지방」이라 쓰지 않는다. 표 ① 칸의 말(가액기준)과 맞춘다.
  low_price_non_capital: "가액기준(주소 미입력) · 양도 당시 기준시가 3억 이하",
  low_price_local_300: "가액기준 지역 · 양도 당시 기준시가 3억 이하",
  unsold_housing: "미분양주택",
  officetel_pre2022: "2022년 이전 취득 오피스텔",
  small_new_house: "소형 신축·미분양 특례",
  population_decline_second_home: "인구감소지역 세컨드홈 특례",
  // MHS2612-MS-40 — 근거 조문(§167의3⑨ 또는 §167의4⑤)은 같은 칸의 엔진 detail이 말한다.
  spouse_marriage_subtraction: "혼인합가 배우자 보유 주택 차감",
} satisfies Record<ExcludedHouse["reason"], string>;

// 배제 사유 레이블 매핑
// 🔑 합가 기한 연수(5년·10년)는 라벨에 적지 않는다 — 양도일 연혁이라 엔진 `detail`이 말한다.
// MHS2612-MS-65 — satisfies 키 가드(위와 같음)
export const EXCLUSION_REASON_LABEL = {
  temporary_two_house: "일시적 2주택 특례",
  rural_house: "농어촌주택 1세대1주택 의제 (§155⑦)",
  marriage_merge: "혼인합가 1세대1주택 의제 (2주택)",
  parental_care_merge: "동거봉양 합가 특례",
  pre_designation_contract: "조정대상지역 공고일 이전 매매계약",
  only_one_remaining: "배제 후 유일한 1주택",
  mortgage_execution_3years: "저당권 실행 3년 이내",
  employee_housing_10years: "사원용 주택 10년 이상",
  tax_special_exemption: "조특법 특례",
  cultural_heritage: "문화재 주택",
  daycare_center_5years: "어린이집 5년 이상",
  tax_incentive_rental: "조특법 감면 임대주택",
  small_new_house: "소형 신축·미분양 중과배제",
  population_decline_second_home: "인구감소지역 세컨드홈 양도 — 중과배제",
  low_price_local_house: "가액기준 지역 · 양도 당시 기준시가 3억원 이하 주택 양도 — 중과배제", // SR1225-133 — 수도권 읍·면도 1호다
  unavoidable_reason_two_house: "2주택 부득이한 사유 (취학·근무·질병)",
  unavoidable_outside_capital: "수도권 밖 부득이한 사유 주택 (§155⑧)",
  low_price_two_house: "2주택 기준시가 1억 이하 소형",
  litigation_housing_two_house: "2주택 소송 취득·진행 중 주택",
  inherited_house_5years: "상속주택 5년 이내 양도 (§155②)",
  co_inherited_minor_share_house: "양도 주택이 공동상속주택 소수지분 — 중과 세율 비적용",
  long_term_rental_house: "장기임대주택 양도",
  only_general_two_house: "2주택 — 다른 주택이 중과배제 주택 (유일한 일반주택)",
  inherited_general_house: "상속주택 보유 일반주택 1세대1주택 의제 (§155②)",
  long_term_rental_residence: "장기임대주택 보유 거주주택 1세대1주택 의제 (§155⑳)",
  special_act_house_exclusion: "조특법 감면주택 소유주택 제외 — 1세대1주택 의제",
  cultural_heritage_house: "문화유산 주택 보유 일반주택 1세대1주택 의제 (§155⑥1호)",
  unavoidable_outside_capital_house: "수도권 밖 부득이한 사유 주택 보유 일반주택 1세대1주택 의제 (§155⑧)",
  right_holding_one_house: "주택과 조합원입주권·분양권 보유 1세대1주택 의제 (§156의2·§156의3)",
  long_holding_10y_until_2020_06_30: "보유 10년 이상 주택 2020.6.30.까지 양도",
} satisfies Record<ExclusionReason["type"], string>;

export function MultiHouseSurchargeDetailCard({ detail, lthdExcludedBySurcharge, houses, evaluation, transferDate }: Props) {
  const suspensionCite = evaluation && suspensionCitation(evaluation, transferDate);
  const surchargeTypeLabel =
    detail.effectiveHouseCount >= 3
      ? "3주택+"
      : detail.effectiveHouseCount === 2
        ? "2주택"
        : "해당없음";

  return (
    <div className="rounded-lg border border-border overflow-hidden text-sm">
      {/* 헤더 */}
      <div className="flex items-center justify-between px-4 py-3 bg-muted/30 border-b border-border">
        <p className="font-semibold">다주택 중과세 판정 상세</p>
        <span
          className={cn(
            "px-2 py-0.5 rounded-full text-xs font-medium",
            detail.effectiveHouseCount >= 2
              ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-400"
              : "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-400",
          )}
        >
          {surchargeTypeLabel}
        </span>
      </div>

      {/* SR1225-32 — 판정 결론 한 줄(엔진 echo를 글로 옮길 뿐). 한시 유예면 일반세율로 계산했다는 것과 근거 호를 적는다. */}
      {evaluation && (
        <ToneCard tone={surchargeCardTone(evaluation)} className="px-4 py-2" bodyClassName="space-y-0">
          <p className="text-xs leading-snug" data-testid="surcharge-detail-conclusion">
            판정 결론: {rowConclusionLabel(evaluation)}
            {evaluation.isSurchargeSuspended &&
              ` — 일반세율로 계산했습니다${suspensionCite ? ` (${suspensionCite})` : ""}`}
          </p>
        </ToneCard>
      )}

      {/* 소득세법 부칙(2008.12.26.) 제14조① — 취득기간 세율 중과배제 (MHS2612-C37) */}
      {detail.rateSurchargeStatutoryExcluded && (
        <div className="px-4 py-2 bg-blue-50 dark:bg-blue-900/20 border-b border-border text-xs text-blue-800 dark:text-blue-300 leading-snug">
          {detail.crisisAcquisition?.kind === "original_member_house"
            ? `판정일 ${detail.crisisAcquisition.date}(헐기 전 종전주택 취득일)이 2009.3.16~2012.12.31`
            : detail.crisisAcquisition?.kind === "self_rebuild_house" // SR1225-144 — 자가 재건축도 같은 판정일
            ? `판정일 ${detail.crisisAcquisition.date}(헐고 다시 짓기 전 종전주택 취득일)이 2009.3.16~2012.12.31`
            : "양도주택 취득일이 2009.3.16~2012.12.31"}{" "}
          — 다주택 <strong>중과세율 배제(기본세율)</strong> 적용({CRISIS_ACQ_SOURCES.ADDENDUM}·{CRISIS_ACQ_SOURCES.RULING}).
          {lthdExcludedBySurcharge && (
            <>
              {" "}단, 장기보유특별공제는 조정대상지역 다주택 기준으로 <strong>별도 배제</strong>됩니다(서울행정법원 2024구단72950).
            </>
          )}
        </div>
      )}

      {/* 취득 경위 배제(집행기준 104-0-9·10) — 근거 충돌·확인 필요 안내문은 아래 경고 목록(`warnings`)에 있다 */}
      <CrisisOriginBarLine bar={detail.crisisOriginBar} />

      {/* 주택 수 요약 — MHS2612-MS-67: 조합원입주권·분양권을 포함한 수라 「채」를 쓰지 않는다 */}
      <div className="grid grid-cols-2 divide-x divide-border border-b border-border">
        <div className="px-4 py-3 text-center">
          <p className="text-xs text-muted-foreground mb-1">보유 주택·조합원입주권·분양권</p>
          <p className="text-2xl font-bold">{detail.rawHouseCount}<span className="text-base font-normal">개</span></p>
        </div>
        <div className="px-4 py-3 text-center">
          <p className="text-xs text-muted-foreground mb-1">중과 산정 주택 수(조합원입주권·분양권 포함)</p>
          <p className={cn("text-2xl font-bold", detail.effectiveHouseCount >= 2 ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400")}>
            {detail.effectiveHouseCount}
          </p>
        </div>
      </div>

      {/* MHS2612-MS-45 — 카드 임대 호의 출처. 불성립 경로의 기존 warnings 문장은 그대로 둔다(그쪽은 비과세 주택 수까지 설명하는 고지) */}
      {detail.cardRentalHouseIds && detail.cardRentalHouseIds.length > 0 && (
        <p data-testid="surcharge-detail-card-rental-note" className="px-4 py-2 border-b border-border text-xs text-muted-foreground leading-snug">
          판정에 {TRANSFER_RENTAL_HOUSING.PIT_RD_155_20} 장기임대주택 카드의 임대주택 {detail.cardRentalHouseIds.length}호를 함께 넣었습니다(보유 주택 목록에는 행이 없습니다)
        </p>
      )}

      {/* 제외 주택 목록 */}
      {detail.excludedHouses.length > 0 && (
        <div className="px-4 py-3 border-b border-border">
          <p className="text-xs font-medium text-muted-foreground mb-2">산정 제외 주택 ({detail.excludedHouses.length}채)</p>
          <div className="space-y-1">
            {detail.excludedHouses.map((h) => (
              <div key={h.houseId} className="flex items-start gap-2">
                <span className="mt-0.5 shrink-0 text-muted-foreground">–</span>
                <div>
                  <span data-testid="surcharge-excluded-house-name" className="text-xs text-muted-foreground">{excludedHouseName(h.houseId, houses, detail.cardRentalHouseIds)} </span>
                  <span className="inline-block text-caption bg-muted/60 rounded px-1.5 py-0.5 font-medium">
                    {EXCLUDED_REASON_LABEL[h.reason] ?? h.reason}
                  </span>
                  <p className="text-xs text-muted-foreground mt-0.5">{h.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* #2b 제외 분양권·입주권 (혼인 §167의4⑤ 배우자 차감) */}
      {(detail.excludedPresaleRights?.length ?? 0) > 0 && (
        <div className="px-4 py-3 border-b border-border">
          <p className="text-xs font-medium text-muted-foreground mb-2">
            산정 제외 분양권·입주권 ({detail.excludedPresaleRights!.length}건)
          </p>
          <div className="space-y-1">
            {detail.excludedPresaleRights!.map((p) => (
              <div key={p.id} className="flex items-start gap-2">
                <span className="mt-0.5 shrink-0 text-muted-foreground">–</span>
                <span className="inline-block text-caption bg-muted/60 rounded px-1.5 py-0.5 font-medium">
                  혼인합가 배우자 보유 차감 (§167의4⑤)
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MHS2612-MS-55 — 혼인 배우자 차감 창이 닫힌 사유 */}
      {detail.marriageSubtractionStatus?.state === "closed" && (
        <div className="px-4 py-3 border-b border-border space-y-1" data-testid="marriage-subtraction-closed">
          {marriageSubtractionStatusSentences(detail.marriageSubtractionStatus).map((t, i) => (
            <p key={i} className="text-xs text-muted-foreground">{t}</p>
          ))}
        </div>
      )}

      {/* 중과 배제 사유 */}
      {detail.exclusionReasons.length > 0 && (
        <div className="px-4 py-3 border-b border-border">
          <p className="text-xs font-medium text-muted-foreground mb-2">중과 배제 사유</p>
          <div className="space-y-1">
            {detail.exclusionReasons.map((r, i) => (
              <div key={i} className="flex items-start gap-2">
                <span className="mt-0.5 text-emerald-700 dark:text-emerald-400 shrink-0">✓</span>
                <div>
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {EXCLUSION_REASON_LABEL[r.type] ?? r.type}
                  </span>
                  <p className="text-xs text-muted-foreground mt-0.5">{r.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 경고 */}
      {detail.warnings.length > 0 && (
        <div className="px-4 py-3 bg-amber-50/60 dark:bg-amber-950/20">
          <div className="space-y-1">
            {detail.warnings.map((w, i) => (
              <p key={i} className="text-xs text-amber-700 dark:text-amber-400">⚠️ {w}</p>
            ))}
          </div>
        </div>
      )}

      {/* 조정대상지역 표시 */}
      <div className="px-4 py-2 bg-muted/20 text-xs text-muted-foreground">
        양도일 기준 조정대상지역: {detail.isRegulatedAtTransfer ? "해당" : "미해당"}
        {" — "}{MULTI_HOUSE.SURCHARGE_RATE}{/* SR1225-114 — §104 ②는 보유기간 규정. 조정대상지역 소재는 §104 ⑦ 각 호의 요건 */}
      </div>
    </div>
  );
}
