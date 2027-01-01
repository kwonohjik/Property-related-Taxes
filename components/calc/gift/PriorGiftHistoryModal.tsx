"use client";

/**
 * PriorGiftHistoryModal — 증여세 사전증여 이력 조회 모달
 *
 * Design: docs/02-design/features/gift-tax-prior-gift-history-lookup.design.md §4.3
 *
 * 책임:
 *   - 마운트 시 calculationRepository.list({taxType:"gift"}) 1회 호출
 *   - filterPriorGiftCandidates 로 same_group / other 2-tier 분류
 *   - 사용자 선택 → candidateToPriorGifts(행 1~2개 — 조특법 특례 이력은 특례 행·일반 행) → onSelect 콜백
 *
 * 정책:
 *   - selectionMode: "single" 고정 (Phase 1) — 클릭 즉시 닫힘
 *   - hasInnerPriorGifts 카드는 sky 배지 + 펼침 안내 (앞 회차 이력도 각각 불러오라는 모드별 안내)
 *   - 증여 모드 창 경계: 앞 회차가 이번 합산기간 밖이면 카드에 그 증여일(여럿이면 전부)과 직접 입력 안내 (droppedSubPriorDates)
 *   - "other" 그룹은 회색 톤 접힘 섹션 (기본 닫힘)
 */

import { useEffect, useMemo, useState } from "react";
import {
  expandToggleClass,
  expandToggleLabel,
} from "@/components/calc/results/shared/ExpandToggleButton";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { calculationRepository } from "@/lib/storage/calculation-repository";
import {
  filterPriorGiftCandidates,
  filterInheritancePriorGiftCandidates,
  candidateToPriorGifts,
  type PriorGiftCandidate,
  type LookupWarning,
} from "@/lib/calc/prior-gift-lookup";
import type { DecedentGender } from "@/lib/calc/prior-gift-lookup";
import { TEN_YEAR_PERIOD_FROM } from "@/lib/tax-engine/gift-prior-aggregation";
import { GRANDPARENT_MIX_NOTICE } from "@/lib/calc/prior-gift-round-tax";
import { LATER_PARENT_MIX_NOTICE } from "@/lib/calc/prior-gift-round-tax";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import type {
  GiftDonorRelation,
  PriorGift,
  DonorRelation,
} from "@/lib/tax-engine/types/inheritance-gift.types";

// ============================================================
// 라벨 매핑
// ============================================================

const DONOR_LABEL: Record<GiftDonorRelation, string> = {
  father: "부",
  mother: "모",
  grandparent: "조부모",
  spouse: "배우자",
  lineal_descendant: "직계비속",
  sibling: "형제자매",
  other_relative: "기타친족",
  other: "기타",
};

/**
 * 카드 머리말의 증여자 표시 — 증여·상속 모드 공통 (RO2612 별건 4, 사용자 결정 4-3).
 *
 * 이력의 donor·donorRelation은 **수증자 기준**이고, donorRelation의 성인·미성년은 **수증자의** 나이다. 종전 머리말
 * 「부 증여 → 직계존속(성인)」은 수증자가 직계존속인 것처럼 읽혔다. 그래서 증여자는 「증여자(수증자 기준)」으로 적고,
 * 성년 정보가 있는 두 값(직계존속 성인·미성년 — 부·모·조부모 이력)만 「수증자 성년·미성년」으로 덧붙인다.
 * 나머지 관계 값(배우자·직계비속·기타친족·비친족)과 값 없음(옛 이력)은 성년 정보가 없고 증여자 라벨과 겹쳐 덧붙이지 않는다.
 */
export function candidateDonorHeader(
  donor: GiftDonorRelation,
  donorRelation: DonorRelation | undefined,
): string {
  const doneeAge =
    donorRelation === "lineal_ascendant_adult"
      ? " · 수증자 성년"
      : donorRelation === "lineal_ascendant_minor"
        ? " · 수증자 미성년"
        : "";
  return `증여자(수증자 기준): ${DONOR_LABEL[donor]}${doneeAge}`;
}

/** 상속 모드 카드 확인 안내 (사용자 결정 4-2) — 관계 값만으로는 피상속인인지 판정할 수 없다(조부모는 네 분이 한 값). */
function decedentCheckNotice(donor: GiftDonorRelation): string {
  return donor === "grandparent"
    ? "조부모 네 분 중 피상속인이 증여한 경우에만 선택하세요"
    : "피상속인이 이 증여자일 때만 선택하세요";
}

/**
 * 상속 모드 — 부·모(또는 조부모 부부)가 같은 날 한 증여를 한 건으로 합쳐 계산한 이력은 다른 분의 몫까지 가산된다. 상증법 §13①은
 * 피상속인이 증여한 재산만 더한다(재산세과-81). 이력에는 재산마다 준 사람이 없어 가려낼 수 없으므로 알리기만 한다(세액공제 리뷰 N-37).
 */
function mixedDonorNotice(donor: GiftDonorRelation): string | null {
  if (donor !== "father" && donor !== "mother" && donor !== "grandparent") return null;
  const other = donor === "grandparent" ? "다른 조부모" : "다른 부모";
  return `한 건에 ${other}가 준 재산이 함께 들어 있으면 선택하지 말고, 피상속인이 준 재산과 그에 해당하는 과세표준·증여세를 「직접 입력하기」로 넣으세요`;
}

const SPECIAL_KIND_LABEL: Record<NonNullable<PriorGiftCandidate["special"]>["type"], string> = {
  startup: "창업자금",
  family_business: "가업승계",
};

/** 특례 후보 — 엔진은 같은 유형 특례 행을 모든 회차 합산한다(기간 무관) */
const SPECIAL_ALL_ROUNDS_NOTE_GIFT = "특례는 모든 회차를 합산합니다 — 앞 회차 특례 이력도 각각 불러오세요";
/** 상속 모드 — 조특법 §30의5⑨(§30의6⑤ 준용)는 상증법 §13①1호의 기간만 없앤다. 「피상속인이 증여한」 요건은 그대로다(세액공제 리뷰 N-39) */
const SPECIAL_ALL_ROUNDS_NOTE_INHERITANCE =
  "상속세는 피상속인이 증여한 특례 증여를 기간과 관계없이 모두 더합니다 — 피상속인이 증여한 앞 회차 특례 이력만 각각 불러오세요(다른 부모가 증여한 회차는 넣지 않습니다)";

/**
 * 일반 후보 — 증여 모드 (RO2612 별건 2, 사용자 결정 2-1). 상증법 §47②는 10년 안 회차마다 그 증여재산가액을 더하고,
 * §58①은 그 가액에 대한 증여세액을 공제한다. 엔진은 회차마다 그 회차 증여재산가액(giftAmount)만 더하고 §58 ⑤·⑦은 가장 최근
 * 회차 값을 기준으로 쓴다(gift-prior-aggregation.ts totalAmount·totalComputedTax — R-6 탈락·증여자 사망 때는 조정) —
 * 「회차마다 한 행」 입력 모델(docs/00-pm/gift-3round-prior-chain-marginal.plan.md §1·§2). 그래서 앞 회차 이력도 각각 불러와야
 * 하고 가액이 두 번 더해지지 않는다. 종전 「가장 최근 합산 회차 1건만 선택 권장」은 앞 회차 가액을 빠뜨렸다.
 */
const GENERAL_ALL_ROUNDS_NOTE_GIFT =
  "불러오는 증여재산가액은 이 회차 분만이고 합산과세표준·산출세액은 가장 최근 회차 값을 기준으로 씁니다 — 합산기간 안의 앞 회차 이력도 각각 불러오세요(증여재산가액은 회차별로 한 번씩만 더해집니다)";

/**
 * 일반 후보 — 상속 모드. 상증법 §13①은 피상속인이 상속인에게 10년(1호)·상속인이 아닌 자에게 5년(2호) 안에 증여한 재산가액을
 * 회차마다 더한다(§47② 부·모 동일인 그룹으로 묶지 않는다 — 다른 부모 증여는 필터 요약이 직접 확인하라고 안내).
 */
const GENERAL_ALL_ROUNDS_NOTE_INHERITANCE =
  "상속세는 회차별 증여재산가액을 더합니다 — 피상속인이 증여한 앞 회차 이력도 각각 불러오세요(상속인이 아닌 자에 대한 증여는 5년 이내만)";

// ============================================================
// Props
// ============================================================

export interface PriorGiftHistoryModalProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  currentGiftDate: string;
  /** 정보 표시용 (현 회차 §47 그룹 라벨) — 증여세 모드 전용 */
  currentDonor: GiftDonorRelation;
  /** 수증자(=의뢰인) 식별자. null = 본인 (일반 납세자 모드) */
  currentClientId: string | null;
  excludeCalculationIds: string[];
  /** 후보 1건 → 사전증여 행 1~2개(조특법 특례 이력은 특례 행 + 일반 행, RO2612 별건 3) */
  onSelect: (priorGifts: PriorGift[]) => void;
  /** PR-E: 영리법인 1-클릭 import 활성화. 상속세 모드에서 true 권장. */
  enableCorporateOption?: boolean;
  /**
   * PR 1 (2026-05-22) — 모드 분기.
   *   "gift": 증여세 §47 동일인 그룹 매칭 + clientId 격리 (기존)
   *   "inheritance": 상속세 옵션 B 전수 조회 (currentDonor·currentClientId 무시)
   * 기본값: "gift" (호환)
   */
  mode?: "gift" | "inheritance";
  /** "직접 입력하기" — 빈 PriorGift 1건 추가 */
  onManualAdd?: () => void;
  /**
   * 상속세 모드 — 피상속인 성별(1단계 주민등록번호에서 도출, RO2612 별건 4). 주면 반대편 부모 이력을 제외 목록으로 옮긴다.
   * 없으면(번호 없음·읽을 수 없음) 거르지 않는다.
   */
  decedentGender?: DecedentGender;
}

// ============================================================
// 카드 컴포넌트
// ============================================================

/** 카드 금액 칸 — 고정폭·우측정렬로 콤마를 세로로 맞춘다(amount-column-align) */
const AMOUNT_CELL = "text-right font-mono tabular-nums whitespace-nowrap font-medium";

function CandidateCard({
  candidate,
  onSelect,
  onSelectAsCorporate,
  showCorporateOption = false,
  isInheritanceMode = false,
}: {
  candidate: PriorGiftCandidate;
  onSelect: (c: PriorGiftCandidate) => void;
  /** PR-E: 영리법인 1-클릭 import 콜백 (상속세 모드 전용) */
  onSelectAsCorporate?: (c: PriorGiftCandidate) => void;
  /** PR-E: 영리법인 버튼 노출 — 상속세 모드 + heirs 존재 시 */
  showCorporateOption?: boolean;
  /** 상속세 모드 — 수증자·증여자 필터가 적용되지 않는다 (IG-026) */
  isInheritanceMode?: boolean;
}) {
  const [expandInnerInfo, setExpandInnerInfo] = useState(false);

  const special = candidate.special;
  const farmlandApportioned = candidate.farmlandApportioned;
  const specialAllRoundsNote = isInheritanceMode ? SPECIAL_ALL_ROUNDS_NOTE_INHERITANCE : SPECIAL_ALL_ROUNDS_NOTE_GIFT;
  const mixedNotice = isInheritanceMode ? mixedDonorNotice(candidate.donor) : null;

  return (
    <div data-testid={`prior-gift-candidate-${candidate.calculationId}`}>
    <ToneCard tone="violet" className="p-4">
      {/* 헤더 — 증여 회차 정보 */}
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-semibold">
          {candidate.giftDate} · {candidateDonorHeader(candidate.donor, candidate.donorRelation)}
        </div>
        {candidate.hasInnerPriorGifts && (
          <button
            type="button"
            onClick={() => setExpandInnerInfo((p) => !p)}
            className="text-micro bg-sky-100 text-sky-800 rounded px-2 py-0.5 cursor-help hover:bg-sky-200"
            aria-label="이전 합산 결과 안내 펼치기"
          >
            🔁 이전 합산 결과 포함
          </button>
        )}
      </div>

      {/* 상속 모드 — 선택이 곧 「피상속인이 이 증여자」라는 확인이다(사용자 결정 4-2) */}
      {isInheritanceMode && (
        <p data-testid="prior-gift-candidate-decedent-check" className="text-caption text-amber-700 dark:text-amber-300">
          {`• ${decedentCheckNotice(candidate.donor)}`}
        </p>
      )}
      {mixedNotice && (
        <p data-testid="prior-gift-candidate-mixed-donor" className="text-caption text-amber-700 dark:text-amber-300">
          {`• ${mixedNotice}`}
        </p>
      )}

      {candidate.hasInnerPriorGifts && expandInnerInfo && (
        <div className="text-caption bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded p-2 text-sky-700 dark:text-sky-300">
          이 회차의 합산과세표준 ⑤·산출세액 ⑦은 이미 그 시점 이전의 사전증여를 합산한 결과입니다.
          {/* 특례 후보는 모든 회차 안내 — 아래 특례 목록에 이미 있으면 한 번만. 일반 후보는 모드별 안내 */}
          {special
            ? special.priorSpecialRowCount > 0
              ? null
              : ` ${specialAllRoundsNote}.`
            : ` ${isInheritanceMode ? GENERAL_ALL_ROUNDS_NOTE_INHERITANCE : GENERAL_ALL_ROUNDS_NOTE_GIFT}.`}
        </div>
      )}

      {/* 조특법 특례 이력 — 특례 행·일반 행으로 나눠 옮긴다 (RO2612 별건 3) */}
      {special && (
        <div data-testid="prior-gift-candidate-special" className="space-y-1">
          <p
            data-testid="prior-gift-candidate-special-badge"
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-300"
          >
            {`${SPECIAL_KIND_LABEL[special.type]} 특례 ${formatKRW(special.currentValue)}원 · 일반 ${formatKRW(candidate.grossGiftValue)}원`}
          </p>
          <ul className="space-y-0.5 text-caption text-amber-700 dark:text-amber-300">
            {special.priorSpecialRowCount > 0 && (
              <li>
                {`• 이 이력 입력에 앞 회차 특례 행이 ${special.priorSpecialRowCount}건 있었습니다 — ${specialAllRoundsNote}`}
              </li>
            )}
            {special.ordinaryOutsideWindow && candidate.grossGiftValue > 0 && (
              <li>• 일반 증여 부분은 합산기간 밖이라 옮기지 않음</li>
            )}
            <li>• 사후관리로 추징(일반 과세)된 회차는 불러온 뒤 일반 증여로 바꾸세요</li>
          </ul>
        </div>
      )}

      {/* 증여 모드 창 경계 — 엔진 R-6은 탈락 회차 행이 있어야 직전 ⑦에서 빼고, §58② 가산 과세표준(법규과-2208 을설)은 탈락 행
          전부로 직전 회차 공제를 역산한다(사용자 결정 2-2·K1) — 여럿이면 전부 알린다. 상속 후보엔 메타가 없다 */}
      {!isInheritanceMode && candidate.droppedSubPriorDates && (
        <p data-testid="prior-gift-candidate-dropped-sub-prior" className="text-caption text-amber-700 dark:text-amber-300">
          {`• 앞 회차 ${candidate.droppedSubPriorDates.join(" · ")} 증여는 이번 합산기간 밖이라 목록에 없습니다 — 직접 입력하세요`}
        </p>
      )}

      {/* 동시증여 이력 — 주 건 결과만 옮긴다(추가 건 결과는 옮기지 않음) */}
      {candidate.hasSimultaneousGifts && (
        <p className="text-caption text-amber-700 dark:text-amber-300">
          • 동시증여 추가 건은 옮기지 않습니다 — 직접 입력
        </p>
      )}

      {/* 재산 종류가 섞인 이력 — 물납 요건·한도가 자산 종류 하나를 증여재산가액 전부에 쓰므로 종류를 비워 둔다 */}
      {candidate.mixedPropertyTypes && (
        <p data-testid="prior-gift-candidate-mixed-property" className="text-caption text-amber-700 dark:text-amber-300">
          • 재산 종류가 여럿인 이력입니다 — 「자산 종류」는 비워 두고 「자산 명칭」만 첫 재산의 것으로 채웁니다. 물납 한도 계산에서는 이 증여를 물납할 재산에 넣지 않습니다
        </p>
      )}

      {/* 조특법 §71 감면 농지 회차(증여 모드) — 행에 감면 표시·감면세액·과세부분 ㉯를 옮긴다. ⑤·⑦은 이력 값 그대로 */}
      {candidate.farmland && (
        <div data-testid="prior-gift-candidate-farmland" className="text-caption text-amber-700 dark:text-amber-300">
          <p>{`• §71 감면 농지 회차 · 감면세액 ${formatKRW(candidate.farmland.reductionAmount)}원`}</p>
          {/* ⑧·⑫와 같은 조합 — 고쳐도 계산되지 않는 회차는 고치라고 하지 않는다 */}
          {candidate.farmland.taxablePortion > 0 &&
            ((candidate.roundMarriageBirthDeduction ?? 0) > 0 ? (
              <p>• 이번 증여에 감면 농지가 없으면 이 회차의 혼인·출산 공제 때문에 계산을 지원하지 않습니다(확인 필요)</p>
            ) : (
              <>
                <p>• 이번 증여에 감면 농지가 없으면 ⑤·⑦을 감면분 뺀 값으로 고치세요</p>
                {candidate.hasInnerPriorGifts && (
                  <p>• 다만 합산된 앞 증여의 증여자가 이번 증여일 전에 사망했거나, 합산기간이 지난 앞 증여에도 감면 농지가 있으면 계산을 지원하지 않습니다(확인 필요)</p>
                )}
              </>
            ))}
        </div>
      )}
      {/* 상속 모드 — 일부만 감면받은 농지·다른 재산과 섞인 한 회차 이력을 남은 가액 비율로 나눈 값(사용자 결정 2027-01-01) */}
      {farmlandApportioned && (
        <div data-testid="prior-gift-candidate-farmland-apportioned" className="text-caption text-amber-700 dark:text-amber-300">
          <p>{`• 조특법 §71로 증여세를 감면받은 농지가액 ${formatKRW(farmlandApportioned.excludedValue)}원은 상속재산에 더하지 않으므로 뺐습니다(${farmlandApportioned.lawRef}). 농지가액에 「감면세액 ${formatKRW(farmlandApportioned.reductionAmount)}원이 농지분 산출세액 ${formatKRW(farmlandApportioned.farmlandComputedTax)}원에서 차지하는 비율」을 곱한 금액입니다(사전-2024-법규재산-0291)`}</p>
          <p>{`• 과세표준과 기납부 증여세는 남은 가액의 비율로 나눈 금액입니다(${GIFT.SIMULTANEOUS_APPORTIONMENT}). 감면 농지가 든 증여를 이렇게 나누는지 직접 답한 회신은 찾지 못했습니다(확인 필요)`}</p>
          <p>• 감면세액이 추징된 농지면 불러온 뒤 그 농지가액도 넣으세요</p>
        </div>
      )}
      {candidate.staleFarmlandRound && (
        <p data-testid="prior-gift-candidate-stale-farmland" className="text-caption text-amber-700 dark:text-amber-300">
          • 앞 감면 농지를 지금과 다른 가액으로 합산해 계산한 이력입니다 — 다시 계산해 저장한 뒤 불러오세요
        </p>
      )}

      {/* 금액 그리드 — 금액 칸은 고정폭·우측정렬(amount-column-align) */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
        {/* 첫 줄 = 일반 행 증여재산가액으로 옮기는 값(순액 = 그 회차 과세가액 중 이번 회차분, RO2612 남은 별건 2 — 사용자 결정 K2-1).
            총액과 다르면 차감 줄을 덧붙인다. 영리법인 변환(🏢)도 같은 순액을 옮긴다(RO2612 별건 S, 사용자 결정 S-1 — 종전에는 총액).
            특례 이력의 일반 부분이 합산기간 밖이면 일반 행을 옮기지 않으므로(candidateToPriorGifts) 「옮기는」을 뺀다. */}
        <span className="text-gray-600 dark:text-gray-400">
          {`${special?.ordinaryOutsideWindow ? "" : "옮기는 "}증여재산가액(인수 채무·비과세 차감 후)`}
        </span>
        <span data-testid="prior-gift-candidate-aggregation-value" className={AMOUNT_CELL}>
          {formatKRW(candidate.aggregationValue + (candidate.donorPaidTax ?? 0) - (farmlandApportioned?.excludedValue ?? 0))}
        </span>
        {farmlandApportioned && (
          <p data-testid="prior-gift-candidate-farmland-value" className="col-span-2 text-right text-caption text-muted-foreground font-mono tabular-nums">
            {`이 회차 ${formatKRW(candidate.aggregationValue)}원 − 감면받은 농지 ${formatKRW(farmlandApportioned.excludedValue)}원`}
          </p>
        )}
        {candidate.aggregationValue !== candidate.grossGiftValue && (
          <p data-testid="prior-gift-candidate-net-breakdown" className="col-span-2 text-right text-caption text-muted-foreground font-mono tabular-nums">
            {`증여재산가액 ${formatKRW(candidate.grossGiftValue)}원 − 인수 채무·비과세 ${formatKRW(candidate.grossGiftValue - candidate.aggregationValue)}원`}
          </p>
        )}

        {candidate.donorPaidTax !== undefined && (
          <p data-testid="prior-gift-candidate-donor-paid-tax" className="col-span-2 text-right text-caption text-muted-foreground">
            {isInheritanceMode
              ? `증여자가 대신 낸 증여세 ${formatKRW(candidate.donorPaidTax)}원 포함 — 대신 낸 세금도 같은 증여자의 증여라 상속재산에 더합니다(상증법 §36①)${showCorporateOption ? ". 「영리법인」 버튼으로 옮기면 넣지 않습니다" : ""}`
              : `증여자가 대신 낸 증여세 ${formatKRW(candidate.donorPaidTax)}원 포함 — 대신 낸 세금도 같은 증여자의 증여라 합산합니다(상증법 §36①·§47②). 이번 증여일까지 대신 내지 않은 세금이면 불러오지 말고, 그 세금 없이 계산한 증여재산가액·과세표준·산출세액을 직접 입력하세요`}
          </p>
        )}

        <span className="text-gray-600 dark:text-gray-400">합산과세표준 ⑤</span>
        <span className={AMOUNT_CELL}>{formatKRW(candidate.taxBase)}</span>

        <span className="text-gray-600 dark:text-gray-400">산출세액 ⑦</span>
        <span className={AMOUNT_CELL}>{formatKRW(candidate.computedTax)}</span>
        {candidate.beforeSpecificCorpLimit && (
          <p data-testid="prior-gift-candidate-before-corp-limit" className="col-span-2 text-right text-caption text-muted-foreground">
            {isInheritanceMode
              ? "특정법인 한도(상증법 §45의5②) 적용 전 금액 — 증여세액공제(§28)에 씁니다. 상속세에서 한도 적용 전·후 어느 금액인지 직접 밝힌 해석은 찾지 못했습니다(확인 필요)"
              : "특정법인 한도(상증법 §45의5②) 적용 전 금액 — 기납부세액공제에 쓰는 산출세액입니다"}
            {!isInheritanceMode && candidate.wasGenerationSkip && ". 세대생략 ⑫는 한도 적용 후 금액입니다 — 어느 금액을 빼는지 다룬 해석례를 찾지 못했습니다(확인 필요)"}
          </p>
        )}

        {candidate.additionalGenerationSkipSurcharge > 0 && (
          <>
            <span className="text-gray-600 dark:text-gray-400">세대생략 ⑫</span>
            <span className={AMOUNT_CELL}>
              {formatKRW(candidate.additionalGenerationSkipSurcharge)}
            </span>
          </>
        )}

        <span className="text-gray-600 dark:text-gray-400 border-t border-gray-200 pt-1 mt-1">납부세액</span>
        <span className="text-right font-mono tabular-nums whitespace-nowrap font-semibold border-t border-gray-200 pt-1 mt-1">
          {formatKRW(candidate.finalTax)}
        </span>
      </div>

      {/* 상속 모드 — 일반 행 기납부 증여세로 옮기는 값 = 그 회차 증여세산출세액(상증법 §28① 괄호, RO2612 별건 1).
          위 산출세액 ⑦(앞 회차 합산)·납부세액(신고세액공제 등 차감 뒤)과 다르다. 증여 모드는 기납부 칸을 쓰지 않아 숨긴다. */}
      {isInheritanceMode && candidate.grossGiftValue > 0 && !special?.ordinaryOutsideWindow && (
        <div data-testid="prior-gift-candidate-round-tax" className="space-y-0.5 text-caption">
          <p className="font-medium text-violet-800 dark:text-violet-200">
            {`${special ? "일반 행 " : ""}기납부 증여세로 옮기는 금액(그 회차 산출세액) ${formatKRW(candidate.roundComputedTax)}원`}
          </p>
          {candidate.parentMixApportioned && (
            <p className="text-amber-700 dark:text-amber-300">
              • 부·모 증여를 합산한 산출세액을 이 회차 증여세 과세가액 비율로 나눈 금액입니다
            </p>
          )}
          {candidate.grandparentMixNotice && (
            <p className="text-amber-700 dark:text-amber-300">• {GRANDPARENT_MIX_NOTICE}</p>
          )}
          {candidate.laterParentMixNotice && (
            <p className="text-amber-700 dark:text-amber-300">• {LATER_PARENT_MIX_NOTICE}</p>
          )}
        </div>
      )}

      {/* 상속 모드 — 일반 행 과세표준으로 옮기는 값 = 그 회차 과세표준(상증법 §28② 「가산한 증여재산의 과세표준」, RO2612 별건 3).
          위 합산과세표준 ⑤와 다를 수 있다. 값은 candidateToPriorGift와 같은 출처(roundTaxBase, 없으면 ⑤) */}
      {isInheritanceMode && candidate.grossGiftValue > 0 && !special?.ordinaryOutsideWindow && (
        <p data-testid="prior-gift-candidate-round-tax-base" className="text-caption font-medium text-violet-800 dark:text-violet-200">
          {`${special ? "일반 행 " : ""}사전증여 과세표준으로 옮기는 금액(그 회차분) ${formatKRW(candidate.roundTaxBase ?? candidate.taxBase)}원`}
        </p>
      )}

      {/* 상속 모드 — 특례 행 과세표준. 앞 회차·재해손실공제 때문에 「가액 − 특례 공제」와 다를 때만 옮긴다(세액공제 리뷰 N-38) */}
      {isInheritanceMode && special && special.currentValue > 0 && special.roundTaxBase !== undefined && (
        <p data-testid="prior-gift-candidate-special-round-tax-base" className="text-caption font-medium text-violet-800 dark:text-violet-200">
          {`특례 행 과세표준으로 옮기는 금액(그 회차분) ${formatKRW(special.roundTaxBase)}원`}
        </p>
      )}

      {/* 상속 모드 — 특정법인이 받은 이익 중 증여의제이익을 뺀 금액(재산세제과-490 ②)은 이력에 없어 옮기지 못한다 */}
      {candidate.specificCorpRemainderNotice && (
        <p data-testid="prior-gift-candidate-corp-remainder" className="text-caption text-amber-700 dark:text-amber-300">
          • 특정법인이 받은 이익에서 주주들의 증여의제이익을 뺀 금액도 상속재산에 더합니다(기획재정부 재산세제과-490 — 무상으로 준 사안).
          이 금액은 옮기지 않으니 1단계에서 그 법인을 추가한 뒤 「직접 입력하기」로 그 법인이 받은 사전증여를 넣으세요. 공제할 산출세액
          상당액의 계산 방법은 해석에 없습니다(확인 필요).
          {showCorporateOption && !special && " 아래 「영리법인」 버튼은 증여의제이익을 옮기므로 여기에 쓰지 마세요."}
        </p>
      )}

      {/* 동일 수증자 일치 배지 — 상속세 모드에는 그 필터가 없다 (IG-026) */}
      {!isInheritanceMode && (
        <p className="text-caption text-violet-700 dark:text-violet-300">
          ✓ 동일 수증자(=의뢰인) 이력
        </p>
      )}

      {/* 버튼 */}
      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={() => onSelect(candidate)}
          className="flex-1 rounded-md py-2 text-sm font-medium bg-violet-600 text-white hover:bg-violet-700 transition-colors"
        >
          📋 이 회차 선택
        </button>
        {/* 영리법인은 조특법 §30의5①·§30의6①의 「거주자」·§71①의 영농자녀가 아니다 — 특례·감면 농지 후보에서는 숨긴다 */}
        {showCorporateOption && onSelectAsCorporate && !special && !farmlandApportioned && (
          <button
            type="button"
            onClick={() => onSelectAsCorporate(candidate)}
            className="rounded-md py-2 px-3 text-xs font-medium bg-violet-100 dark:bg-violet-950/30 text-violet-800 dark:text-violet-200 hover:bg-violet-200 dark:hover:bg-violet-900/50 border border-violet-300 dark:border-violet-800 transition-colors"
            title="영리법인 사전증여로 가져오기 (§13①2호 + §28 증여세액공제). 자연인 정보와 이력의 산출세액은 가져오지 않고, 산출세액 상당액은 증여재산가액 기준으로 자동 산출합니다(수정 가능)."
          >
            🏢 영리법인
          </button>
        )}
      </div>
    </ToneCard>
    </div>
  );
}

// ============================================================
// 메인 모달
// ============================================================

export function PriorGiftHistoryModal({
  open,
  onOpenChange,
  currentGiftDate,
  currentDonor,
  currentClientId,
  excludeCalculationIds,
  onSelect,
  onManualAdd,
  enableCorporateOption = false,
  mode = "gift",
  decedentGender,
}: PriorGiftHistoryModalProps) {
  /** 상속세 모드 — 수증자 필터가 없다. 증여자는 피상속인 성별을 알 때 반대편 부모만 거른다 (IG-026 · RO2612 별건 4). */
  const isInheritanceMode = mode === "inheritance";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<PriorGiftCandidate[]>([]);
  const [warnings, setWarnings] = useState<LookupWarning[]>([]);
  const [warningsOpen, setWarningsOpen] = useState(false);

  // 모달 오픈 시점에만 fetch — setState는 모두 Promise 콜백 내부에서 (cascading render 방지)
  useEffect(() => {
    if (!open) {
      // 닫힘 시 cleanup 패스에서 loading=true 복원 (다음 오픈 때 스피너 표시)
      return () => {
        setLoading(true);
        setError(null);
      };
    }
    let alive = true;
    calculationRepository
      .list({ taxType: "gift" })
      .then((records) => {
        if (!alive) return;
        // PR 1 (2026-05-22) — 상속세 모드 분기: 옵션 B 전수 조회
        const { candidates, warnings } =
          mode === "inheritance"
            ? filterInheritancePriorGiftCandidates(
                records,
                currentGiftDate,
                excludeCalculationIds,
                decedentGender,
              )
            : filterPriorGiftCandidates(
                records,
                currentGiftDate,
                currentClientId,
                excludeCalculationIds,
                currentDonor,
              );
        setCandidates(candidates);
        setWarnings(warnings);
        setError(null);
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : "이력을 불러올 수 없습니다.");
        setLoading(false);
      });
    return () => {
      alive = false;
    };
    // 🔑 `mode`가 deps 에 있어야 한다 — 상속/증여 모드가 **서로 다른 필터 함수**를 고르므로
    //    (filterInheritancePriorGiftCandidates vs filterPriorGiftCandidates), 모달이 열린 채
    //    모드가 바뀌면 이전 모드의 후보 목록이 그대로 남는다. `decedentGender`도 같다 — 빠지면 성별이 바뀌어도
    //    지난 성별로 거른 목록이 남는다.
  }, [open, mode, currentGiftDate, currentDonor, currentClientId, excludeCalculationIds, decedentGender]);

  const farmlandReducedCount = warnings.filter((w) => w.reason === "farmland_reduced").length;

  // 제외 목록은 20건까지만 적는다. 단 상속 모드의 감면 농지·이미 추가된 회차 문구는 가산할 금액이 여기에만 나오므로 앞에 모두 적는다
  const alwaysListed = (w: LookupWarning) =>
    isInheritanceMode && (w.reason === "farmland_reduced" || w.reason === "excluded");
  const listedFirst = warnings.filter(alwaysListed);
  const listedWarnings = [
    ...listedFirst,
    ...warnings.filter((w) => !alwaysListed(w)).slice(0, Math.max(0, 20 - listedFirst.length)),
  ];

  // 필터 기준 문자열 (10년 전 일자)
  const tenYearsAgo = useMemo(() => {
    const d = new Date(currentGiftDate);
    if (Number.isNaN(d.getTime())) return "—"; // 달력에 없는 날짜(2025-00-06) — 단계 표시로 바로 들어오면 toISOString이 예외를 던졌다
    d.setUTCFullYear(d.getUTCFullYear() - 10);
    d.setUTCDate(d.getUTCDate() + 1); // "10년 이내" = differenceInYears <= 10
    return d.toISOString().split("T")[0];
  }, [currentGiftDate]);

  const handleSelect = (c: PriorGiftCandidate) => {
    onSelect(candidateToPriorGifts(c, { forInheritance: isInheritanceMode }));
    onOpenChange(false);
  };

  // PR-E: 영리법인 1-클릭 import — options.asCorporate (특례 후보에는 버튼이 없다)
  const handleSelectAsCorporate = (c: PriorGiftCandidate) => {
    onSelect(candidateToPriorGifts(c, { asCorporate: true }));
    onOpenChange(false);
  };

  const handleManualAdd = () => {
    onManualAdd?.();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* 폭: 공용 기본값 `sm:max-w-sm`(24rem)은 `sm:` 접두로만 덮인다(2026-11-27, #3719와 같은 결함). */}
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>📋 사전증여 이력 조회</DialogTitle>
          <DialogDescription className="text-xs">
            저장된 증여세 계산 이력에서 동일인 합산 대상 회차를 선택해 자동 입력합니다.
          </DialogDescription>
        </DialogHeader>

        {/* 필터 요약 */}
        {/* 🔴 IG-026: 요약을 mode로 분기한다. 상속세 모드 호출부(`PriorGiftInput`)는
            `currentDonor`에 필러 `"other"`, `currentClientId`에 `null`을 넘기며,
            `filterInheritancePriorGiftCandidates`에는 donor 매칭도 clientId 격리도 **없다**.
            그런데도 종전 요약은 「증여자 관계: 기타」·「동일 수증자(=의뢰인)」를 적용된
            필터인 양 출력했다 — 다른 의뢰인의 이력이 섞여 나오는데 걸렀다고 단언한 것이다. */}
        <div className="rounded-md border border-sky-200 bg-sky-50/40 p-3 text-xs space-y-1 text-sky-800 dark:text-sky-200 dark:bg-sky-950/40" data-testid="prior-gift-filter-summary">
          <div>
            <span className="text-sky-700 dark:text-sky-400">{isInheritanceMode ? "상속개시일:" : "현재 증여일:"}</span>{" "}
            {currentGiftDate}
          </div>
          {/* 상속 모드 두 갈래(RO2612 별건 4) — 성별을 알면 반대편 부모 이력을 거르므로 「증여자 필터는 적용되지 않습니다」를
              쓰지 않는다(IG-026의 반대 방향 불일치). 제외 건수는 제외 목록이 20건에서 잘려도 보이게 따로 적는다. */}
          {isInheritanceMode && decedentGender ? (
            <>
              <div className="text-sky-700 dark:text-sky-400">
                필터: 상속개시일 기준 10년 이내 ({tenYearsAgo} 이후) — 수증자 필터는 적용되지 않습니다.
              </div>
              <div className="text-sky-700 dark:text-sky-400" data-testid="prior-gift-filter-opposite-parent">
                {`피상속인 주민등록번호상 ${decedentGender === "male" ? "남성" : "여성"} — ${decedentGender === "male" ? "모" : "부"} 증여 이력${loading ? "" : ` ${warnings.filter((w) => w.reason === "not_decedent_parent").length}건`}은 제외 목록으로 옮겼습니다. 나머지도 피상속인의 증여분인지 직접 확인하세요.`}
              </div>
            </>
          ) : isInheritanceMode ? (
            <div className="text-sky-700 dark:text-sky-400">
              필터: 상속개시일 기준 10년 이내 ({tenYearsAgo} 이후) 전수 조회 — 수증자·증여자
              필터는 적용되지 않습니다. 목록에서 피상속인의 증여분인지 직접 확인하세요. 피상속인 주민등록번호를 입력하면 다른
              부모의 증여 이력을 자동으로 제외합니다.
            </div>
          ) : (
            <>
              <div>
                <span className="text-sky-700 dark:text-sky-400">수증자:</span>{" "}
                {currentClientId
                  ? "현재 의뢰인의 사전증여 이력"
                  : "본인(일반 납세자)의 사전증여 이력"}
              </div>
              <div>
                <span className="text-sky-700 dark:text-sky-400">증여자 관계:</span>{" "}
                {DONOR_LABEL[currentDonor]}
              </div>
              <div className="text-sky-700 dark:text-sky-400">
                필터: 10년 이내 ({tenYearsAgo} 이후) + 동일 수증자(=의뢰인)
                {tenYearsAgo < TEN_YEAR_PERIOD_FROM && " · 1999.1.1. 전 증여분은 5년 이내"}
              </div>
            </>
          )}
          {/* 조특법 §71⑥ 감면 농지(상속 모드 필터만 내는 사유) */}
          {isInheritanceMode && !loading && farmlandReducedCount > 0 && (
            <div className="text-sky-700 dark:text-sky-400" data-testid="prior-gift-filter-farmland-reduced">
              {`조특법 §71로 증여세를 감면받은 농지가 들어 있는 이력 ${farmlandReducedCount}건은 제외 목록으로 옮겼습니다. 직접 입력할 금액은 제외된 이력에서 확인하세요.`}
            </div>
          )}
        </div>

        {/* 본문 — 상태별 분기 */}
        <div className="space-y-3">
          {loading && (
            <div className="space-y-3">
              <div className="animate-pulse h-24 bg-gray-100 dark:bg-gray-800 rounded-md" />
              <div className="animate-pulse h-24 bg-gray-100 dark:bg-gray-800 rounded-md" />
              <p className="text-xs text-gray-600 dark:text-gray-400 text-center">이력을 불러오는 중...</p>
            </div>
          )}

          {!loading && error && (
            <div className="rounded-md border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-4 text-sm text-rose-700 dark:text-rose-300">
              ⚠️ {error}
            </div>
          )}

          {!loading && !error && (
            <>
              {candidates.length > 0 ? (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-violet-700 dark:text-violet-300">
                    사전증여 이력 — {candidates.length}건
                  </h4>
                  <div className="space-y-3">
                    {candidates.map((c) => (
                      <CandidateCard
                        key={c.calculationId}
                        candidate={c}
                        onSelect={handleSelect}
                        onSelectAsCorporate={handleSelectAsCorporate}
                        showCorporateOption={enableCorporateOption}
                        isInheritanceMode={isInheritanceMode}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-md bg-gray-100 dark:bg-gray-800 p-6 text-center text-sm text-gray-600 dark:text-gray-400">
                  {isInheritanceMode
                    ? "불러올 수 있는 증여세 이력이 없습니다."
                    : "현재 수증자(=의뢰인)의 증여세 이력이 없습니다."}
                  {warnings.length > 0 && (
                    <div className="mt-2 text-xs text-gray-600 dark:text-gray-400">
                      {warnings.length}건의 이력이 필터·검증 조건에 의해 제외되었습니다.
                    </div>
                  )}
                </div>
              )}

              {warnings.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50/40 p-3 dark:bg-amber-950/40">
                  <button
                    type="button"
                    onClick={() => setWarningsOpen((o) => !o)}
                    aria-expanded={warningsOpen}
                    className={expandToggleClass("amber")}
                  >
                    {expandToggleLabel(warningsOpen)} · ⚠️ 제외된 이력 {warnings.length}건
                  </button>
                  {warningsOpen && (
                    <ul className="mt-2 space-y-1 text-caption text-amber-700 dark:text-amber-300">
                      {listedWarnings.map((w, i) => (
                        <li key={`${w.calculationId}-${i}`}>• {w.message}</li>
                      ))}
                      {warnings.length > listedWarnings.length && (
                        <li className="text-amber-700 dark:text-amber-400">(외 {warnings.length - listedWarnings.length}건)</li>
                      )}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <DialogFooter className="flex flex-row gap-2 justify-between sm:justify-between">
          <button
            type="button"
            onClick={handleManualAdd}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50"
          >
            + 직접 입력하기
          </button>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-md bg-gray-100 dark:bg-gray-800 px-4 py-2 text-sm hover:bg-gray-200 dark:hover:bg-gray-800"
          >
            닫기
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
