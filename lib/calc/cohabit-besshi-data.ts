/**
 * cohabit-besshi-data — 동거주택상속공제신고서 [별지 제6호의2서식] 데이터 빌더
 *
 * 서식 출처: 상속세 및 증여세법 시행규칙 [별지 제6호의2서식] (2020.3.13. 개정)
 * KoreanLaw MCP 서식 구조 검증 완료 (bylSeq=000602).
 *
 * 칸 구조:
 *   1. 신고자: 피상속인(성명·주민번호·상속개시일), 신청인(성명·주민번호·주소)
 *   2. 동거주택 현황:
 *      소재지·취득일 / ①동거기간 / ②평가가액(주택가액-담보채무액)
 *      ③1세대1주택 해당/해당안됨 / ④예외유형
 *      상속인별: ⑤동거주택지분 / ⑥10년이상동거 / ⑦무주택자 / ⑧요건충족지분
 *      ⑨ 계(요건충족지분 합계)
 *   3. 동거주택 상속공제:
 *      ⑩공제대상액(②×⑨×시기별공제율) / ⑪한도(6억) / ⑫공제액(min(⑩,⑪))
 *
 * 미수집 칸(주소·취득일·⑥⑦무주택·④예외유형) = 공란 — D-1 정책.
 * 인쇄 후 수기 작성 안내 포함.
 */

import type {
  Heir,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";

import { formatCohabitPeriod } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import type { CohabitYearsResult } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";

// ─────────────────────────────────────────────
// 데이터 타입
// ─────────────────────────────────────────────

export interface Besshi6_2HeirRow {
  /** 상속인 성명 */
  name: string;
  /** 주민등록번호 (미수집 시 공란) */
  residentNumber?: string;
  /** ⑤ 동거주택지분 (0~1) */
  cohabitShare?: number;
  /** ⑤ 표시 — 분배액의 기약분수(「3/7」). 정수 %로 반올림하면 ② × ⑨가 ⑩과 맞지 않는다 */
  cohabitShareLabel?: string;
  /** ⑥ 10년 이상 동거 요건 충족 여부 */
  meetsCohabitYears?: boolean;
  /** ⑦ 무주택자 요건 — 미수집, 공란 */
  meetsNoHouse?: undefined;
  /** ⑧ 요건충족 지분 */
  qualifiedShare?: number;
  qualifiedShareLabel?: string;
}

export interface Besshi6_2Data {
  // 1. 신고자
  /** 피상속인 성명 */
  decedentName?: string;
  /** 피상속인 주민등록번호 */
  decedentResidentNumber?: string;
  /** 상속개시일 */
  deathDate?: string;
  /** 신청인(상속인) 성명 — 1인 신청인 */
  applicantName?: string;
  /** 신청인 주민등록번호 */
  applicantResidentNumber?: string;

  // 2. 동거주택 현황
  /** 동거주택 소재지 (미수집 시 공란) */
  address?: string;
  /** 동거주택 취득일 (미수집 시 공란) */
  acquisitionDate?: string;
  /** ① 동거기간 「10년 5개월」 (작성방법 1) — 미성년 기간·동거하지 못한 기간을 뺀 값. 미입력 시 공란 */
  cohabitPeriod?: string;
  /** ② 평가가액 = 주택가액 − 담보채무액 (CohabitDeductionDetail.base). 직접 입력이면 평가액을 몰라 공란 */
  evaluatedValue?: number;
  /** ③ 1세대 1주택 여부 */
  isSingleHousehold?: boolean;
  /** 상속인별 행 */
  heirRows: Besshi6_2HeirRow[];
  /** ⑨ 계 — 요건충족 지분 합계 */
  totalQualifiedShare?: number;
  totalQualifiedShareLabel?: string;

  // 3. 동거주택 상속공제
  /** ⑩ 공제대상액 = ② 평가가액 × ⑨ 요건충족 지분 합계. 직접 입력이면 공란 */
  deductionBase?: number;
  /** ⑩에 곱한 상속개시일 당시 공제율(%) — 100%이거나 ⑩이 빈칸이면 없다. ⑩ 항목명 뒤에 적는다 */
  deductionRatePercent?: number;
  /** ⑪ 한도금액 (6억) */
  cap: number;
  /** ⑫ 동거주택상속공제액 = min(⑩, ⑪) */
  deductionAmount?: number;
  /** 「신고서 항목 주석」 — 서식 밖에 적는다(서식에는 항목명과 금액만) */
  notes: string[];
}

// ─────────────────────────────────────────────
// 빌더
// ─────────────────────────────────────────────

const periodOf = (cy: CohabitYearsResult) => formatCohabitPeriod(cy.effectiveYears, cy.effectiveMonths);

/** ⑤·⑧·⑨ 표시 — 분수 표기가 있으면 그대로, 직접 입력 모드(동거 선언 1인 = 전부)는 %. 화면·PDF 공유 */
export const besshi6_2ShareText = (label: string | undefined, share: number | undefined): string =>
  label ?? (share != null ? `${(share * 100).toFixed(0)}%` : "");

/** 정수 금액 비율의 기약분수 표기 */
function fractionLabel(numerator: number, denominator: number): string {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const g = gcd(numerator, denominator);
  return g > 0 ? `${numerator / g}/${denominator / g}` : "0";
}

/**
 * buildBesshi6_2Data — [별지 제6호의2서식] 동거주택상속공제신고서 데이터 빌더.
 *
 * @param result 엔진 결과 (cohabitDeductionDetail 소비)
 * @param heirs 상속인 배열 (isCohabitant=true인 상속인 추출)
 * @param decedentName 피상속인 성명
 * @param decedentResidentNumber 피상속인 주민번호
 * @param deathDate 상속개시일 (InheritanceTaxInput.deathDate — result에 없어 별도 전달)
 * @returns Besshi6_2Data | null (공제액이 0이면 null — 신청하지 않은 사건·비거주자·요건 미충족)
 */
export function buildBesshi6_2Data(
  result: InheritanceTaxResult,
  heirs?: Heir[],
  decedentName?: string,
  decedentResidentNumber?: string,
  deathDate?: string,
): Besshi6_2Data | null {
  const detail = result.deductionDetail?.cohabitDeductionDetail;
  // 공제를 받으려는 신고인이 내는 신고서다 — 공제액이 0이면 만들지 않는다(N-121). 비거주자는 detail에 금액이 남아도 공제가 0이다.
  if (!detail || (result.deductionDetail?.cohabitationDeduction ?? detail.cappedDeduction) <= 0) return null;

  // 상속인별 행 — 엔진의 상속인별 판정(heirJudgments·동거주택 분배액)이 있으면 그것으로 만든다(단일 진실).
  //   ⑤ 동거주택지분 = 분배액 ÷ 분배액 합계 · ⑥ 10년 이상 동거 · ⑧ 요건충족 지분 = 요건 충족이면 ⑤, 아니면 0.
  //   ⑨ = 요건 충족 분배액 합 ÷ 분배액 합계 — 행을 더하지 않고 엔진 분자·분모로 한 번에 구한다(부동소수 누적 회피).
  const judgments = detail.heirJudgments;
  const allocationTotal = detail.allocationTotal;
  const heirOf = (id: string) => (heirs ?? []).find((h) => h.id === id);
  // ⑥ 10년 이상 동거 — 공제 대상 관계(§23의2①1호 괄호)가 아니면 「아니오」(동거기간과 무관하게 요건 미충족)
  const meetsYearsOf = (j: NonNullable<typeof judgments>[number]) =>
    !j.relationEligible
      ? false
      : j.cohabitYears
        ? j.cohabitYears.meetsRequirement
        : j.declaredCohabitant;
  let heirRows: Besshi6_2HeirRow[];
  let totalQualifiedShare: number;
  let totalQualifiedShareLabel: string | undefined;
  let cohabitPeriod: string | undefined;
  let applicant: Heir | undefined;
  if (judgments && allocationTotal !== undefined && allocationTotal > 0) {
    heirRows = judgments.map((j) => {
      const h = heirOf(j.heirId);
      const share = j.allocationAmount / allocationTotal;
      return {
        name: j.heirName?.trim() || h?.name?.trim() || "(이름 미입력)",
        residentNumber: h?.residentNumber,
        cohabitShare: share,
        cohabitShareLabel: fractionLabel(j.allocationAmount, allocationTotal),
        meetsCohabitYears: meetsYearsOf(j),
        qualifiedShare: j.qualified ? share : 0,
        qualifiedShareLabel: j.qualified ? fractionLabel(j.allocationAmount, allocationTotal) : "0",
      };
    });
    totalQualifiedShare = (detail.qualifiedAllocationTotal ?? 0) / allocationTotal;
    totalQualifiedShareLabel = fractionLabel(detail.qualifiedAllocationTotal ?? 0, allocationTotal);
    // ① 동거기간은 주택 단위 칸 — 요건 충족 상속인 중 동거연수가 있는 사람이 1명일 때만 채운다(2명 이상=수기)
    const withYears = judgments.filter((j) => j.qualified && j.cohabitYears);
    cohabitPeriod =
      withYears.length === 1 ? periodOf(withYears[0].cohabitYears!) : undefined;
    // 신청인 — 첫 번째 요건 충족 상속인
    const firstQualified = judgments.find((j) => j.qualified);
    applicant = firstQualified ? heirOf(firstQualified.heirId) : undefined;
  } else {
    // 옛 결과·직접 입력 모드 — 동거 선언 상속인 행(지분은 1인이면 1, 복수는 공란)
    const judgmentOf = (id: string) => judgments?.find((j) => j.heirId === id);
    // 엔진이 관계 비대상으로 판정한 동거 선언(예: 세대생략을 끈 뒤 남은 수유자 선언)은 §23의2 상속인이 아니다 —
    //   행에서 뺀다(직접 입력 공제는 그대로라 ⑧ 0 · ⑫ 전액의 자기모순을 만들지 않는다)
    const cohabitHeirs = (heirs ?? []).filter(
      (h) => h.isCohabitant === true && judgmentOf(h.id)?.relationEligible !== false,
    );
    const yearsOf = (id: string) => judgmentOf(id)?.cohabitYears ?? detail.cohabitYears;
    heirRows = cohabitHeirs.map((h) => {
      const cy = yearsOf(h.id);
      const j = judgmentOf(h.id);
      const single = cohabitHeirs.length === 1 ? 1 : undefined;
      return {
        name: h.name?.trim() || "(이름 미입력)",
        residentNumber: h.residentNumber,
        cohabitShare: single,
        // 직접 입력 결과는 엔진 상속인별 판정이 있다 — 요건 미충족이면 ⑥ 「아니오」·⑧ 0
        meetsCohabitYears: j ? meetsYearsOf(j) : cy ? cy.meetsRequirement : undefined,
        qualifiedShare: single !== undefined && j && !j.qualified ? 0 : single,
      };
    });
    totalQualifiedShare = heirRows.reduce((s, r) => s + (r.qualifiedShare ?? 0), 0);
    const cy0 = cohabitHeirs.length === 1 ? yearsOf(cohabitHeirs[0].id) : detail.cohabitYears;
    cohabitPeriod = cy0 ? periodOf(cy0) : undefined;
    applicant = cohabitHeirs[0];
  }

  // 동거주택 상속인이 없는 경우 빈 행 1행
  if (heirRows.length === 0) {
    heirRows.push({ name: "(상속인 미입력)" });
  }

  // ⑩ 공제대상액 = ② base × ⑨ × §23의2 시기별 공제율 — 엔진 rawDeduction(= floor(공제요건을 충족하는
  // 상속인의 지분 상당액) × 율) 그대로. cappedDeduction = min(rawDeduction, cap).
  // 종전 base×지분(율 미반영)은 rate<1(2009~2019 상속)에서 ⑫=min(⑩,⑪)과 자체모순 (M-12·M-13).
  // 직접 입력은 평가액을 모른다 — ②와 그 곱인 ⑩을 비운다(N-54). ⑫에는 입력한 공제액(한도 적용)이 들어간다.
  const evaluatedValue = detail.isDirectInput ? undefined : detail.base;
  const deductionBase =
    totalQualifiedShare > 0 && !detail.isDirectInput ? detail.rawDeduction : undefined;
  const deductionRatePercent =
    deductionBase != null && detail.rate < 1 ? Math.round(detail.rate * 100) : undefined;

  return {
    decedentName,
    decedentResidentNumber,
    deathDate,
    applicantName: applicant?.name?.trim() || undefined,
    applicantResidentNumber: applicant?.residentNumber,
    address: undefined, // 미수집
    acquisitionDate: undefined, // 미수집
    cohabitPeriod,
    evaluatedValue,
    isSingleHousehold: undefined, // 미수집 — 공란
    heirRows,
    totalQualifiedShare: totalQualifiedShare > 0 ? totalQualifiedShare : undefined,
    totalQualifiedShareLabel,
    deductionBase,
    deductionRatePercent,
    cap: detail.cap,
    deductionAmount: detail.cappedDeduction,
    notes: detail.isDirectInput
      ? ["②·⑩ — 공제액을 직접 입력해 평가가액을 알 수 없습니다. 직접 적으세요."]
      : [
          ...((detail.ancillaryLandLimitReduction ?? 0) > 0
            ? [`② — 배율 한도를 넘는 부수토지 ${detail.ancillaryLandLimitReduction!.toLocaleString("ko-KR")}원을 뺀 금액입니다.`]
            : []),
          ...((detail.leaseDepositDeducted ?? 0) > 0
            ? [`② — 「차감할 임대보증금·전세금」에 입력한 ${detail.leaseDepositDeducted!.toLocaleString("ko-KR")}원을 담보채무액과 함께 뺀 금액입니다.`]
            : []),
          ...(detail.rate < 1
            ? [`⑩ — ② × ⑨에 상속개시일 당시 공제율 ${Math.round(detail.rate * 100)}%를 곱한 금액입니다.`]
            : []),
        ],
  };
}
