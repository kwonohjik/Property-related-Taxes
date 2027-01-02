/**
 * DetailedStatementRedevelopmentBuilders — 재개발/재건축 3분할 산식 빌더
 *
 * 재개발 케이스(result.redevelopmentDetail 존재)에서 계산결과 상세명세서 1단계
 * 양도차익 산정 그룹의 각 항목을 인가전·인가후 기존건물분·청산금 분 3분할로 분해.
 *
 * `PerAssetValue[]` 패턴 재사용 — label은 자산명 대신 분할명("① 인가전 분 (§166①1호)" 등).
 * formula에는 변수값을 inline한 한국어 산식 문자열.
 *
 * 800줄 정책: DetailedStatementHelpers.ts 진입은 `applyRedevelopmentOverrides()` 단일 호출.
 */

import type { PerAssetValue } from "./DetailedStatementHelpers";
import type { RedevelopmentResult } from "@/lib/tax-engine/types/transfer-redevelopment.types";
import { REDEVELOPMENT } from "@/lib/tax-engine/legal-codes/transfer-house";
import { TRANSFER_REDUCTION_ARTICLE } from "@/lib/tax-engine/legal-codes/transfer";
import { formatHighValueThresholdLabel } from "@/lib/tax-engine/one-house/threshold";
import { redevRental973Expr } from "@/lib/tax-engine/redevelopment-rental973-display";
import { calcLongTermRate } from "@/lib/tax-engine/transfer-tax-mixed-use-inheritance";
import { rightTransferFormula } from "./DetailedStatementRedevRightFormulas";
import { rightAcquisitionFormula } from "./DetailedStatementRedevRightFormulas";
import { RECEIVE_ONLY_ZERO_FORMULA } from "./DetailedStatementRedevExpenseFormulas";
import { buildRedevExpenseFormula } from "./DetailedStatementRedevExpenseFormulas";
import { conversionProvisoFormulas } from "./DetailedStatementRedevExpenseFormulas";
import { successorEstimateFormulas } from "./DetailedStatementRedevExpenseFormulas";
import { LTHD_TABLE2_SPLIT_TRANSFER_START } from "@/lib/tax-engine/data/lthd-table2-era";
import { toOptionalDate } from "@/lib/api/date-coerce";
export { buildRedevExpenseFormula } from "./DetailedStatementRedevExpenseFormulas";

// ──────────────────────────────────────────────────────────────────────────────
// 분할 정의
// ──────────────────────────────────────────────────────────────────────────────

export type RedevBranch = "preApproval" | "postApprovalExistingHouse" | "settlement";

interface BranchLabelDef {
  prefix: string;
  legal: string;
}

const BRANCH_LABEL_PAY: Record<RedevBranch, BranchLabelDef> = {
  preApproval: { prefix: "① 인가전 분", legal: "§166①1호 · §166⑤2호나목" },
  postApprovalExistingHouse: { prefix: "② 인가후 기존건물분", legal: "§166②1호 · §166⑤2호나목" },
  settlement: { prefix: "③ 청산금 납부분", legal: "§166②1호 · §166⑤2호가목" },
};

// 사례 36 — subject="right" 입주권 양도 (납부 모드).
// §166①1호 산식: 인가전·인가후+청산금 2분기. 인가후 기존건물분(엔진이 0으로 채운 칸) 행은 `buildPerAsset`이 뺀다(R-c05-06).
// LTHD: 인가전 분만 적용 (§95② 본문 괄호). 인가후·청산금 분 LTHD=0 강제.
const BRANCH_LABEL_RIGHT_PAY: Record<RedevBranch, BranchLabelDef> = {
  preApproval: { prefix: "① 인가전 분", legal: "§166①1호 · §166⑤1호 (취득일~인가일 기산)" },
  postApprovalExistingHouse: { prefix: "② 인가후 기존건물분 (장기보유특별공제 제외)", legal: "§166①1호 · §95② 본문 괄호 (인가후분 = 0으로 채움)" },
  settlement: { prefix: "② 인가후·청산금 납부분 (장기보유특별공제 제외)", legal: "§166①1호 · §95② 본문 괄호 (장기보유특별공제 공제율 0%)" },
};

/*
 * 사례 46 — 청산금 **수령 단독 신고** 전용 라벨 (양도소득세 집행기준 100-166-10, 인가전·인가후 0 강제).
 *
 * 🔴 `legal` 자리는 화면·PDF에서 **근거 조문**으로 읽힌다(다른 분기는 전부 「§166①1호 ·
 *    §166⑤2호나목」 같은 인용이다). 종전에는 여기에 내부 플래그 이름이 그대로 실려
 *    「① 인가전 분 (미신고) (**receiveOnly — 0 강제**)」로 찍혔다 — 코드 식별자가 근거인 것처럼
 *    보였다(메모리 `feedback_no_internal_id_in_result`).
 */

const BRANCH_LABEL_RECEIVE_ONLY: Record<RedevBranch, BranchLabelDef> = {
  preApproval: { prefix: "① 인가전 분 (미신고)", legal: `청산금 수령분 단독 신고 — ${REDEVELOPMENT.REDEV_RECEIVE_ONLY_GAIN_GUIDELINE}` },
  postApprovalExistingHouse: {
    prefix: "② 인가후 기존건물분 (미신고)",
    legal: `청산금 수령분 단독 신고 — ${REDEVELOPMENT.REDEV_RECEIVE_ONLY_GAIN_GUIDELINE}`,
  },
  settlement: { prefix: "③ 청산금 수령분 (단독 신고)", legal: `${REDEVELOPMENT.REDEV_RECEIVE_ONLY_GAIN_GUIDELINE} · ${REDEVELOPMENT.REDEV_SETTLEMENT_DISPOSAL_RULING} · 재산-439 · 서면2016-2705` },
};

// 사례 48 — 승계조합원 신축APT 양도 (안분 우회 단순 차감).
// 관리처분 후 입주권 승계 취득 → 신축APT 양도 시 §166 안분 산식 미적용.
// 인가전·청산금은 0 fill, 인가후만 primary.
const BRANCH_LABEL_SUCCESSOR_MEMBER: Record<RedevBranch, BranchLabelDef> = {
  preApproval: { prefix: "① 인가전 분 (승계조합원 — 미적용)", legal: "§166 안분 우회" },
  postApprovalExistingHouse: {
    prefix: "② 승계조합원 신축APT (단순 차감)",
    legal: "사전-2019-법령해석재산-0649 · 시행령 §162①4호",
  },
  // 🔴 `legal`은 **근거 조문** 자리다 — 종전 "본 PR 미지원"은 저장소 내부 사정을
  //    법령근거인 것처럼 인쇄했다(위 사례 46 L7과 같은 병).
  settlement: {
    prefix: "③ 청산금 분 (승계조합원 — 미신고)",
    legal: "사전-2019-법령해석재산-0649 — 승계조합원 청산금 분은 별도 산정",
  },
};

// 사례 47 — settlement 비과세 차감 모드 라벨 (신축APT 양도 + 청산금 수령 동시신고).
// 인가전·인가후는 사례 44/45 동일 산식, settlement만 비과세 차감으로 0 마스킹.
const BRANCH_LABEL_SETTLEMENT_EXEMPTED: Record<RedevBranch, BranchLabelDef> = {
  preApproval: { prefix: "① 인가전 분", legal: "§166②2호 · §166①2호 나목 (수령 안분)" },
  postApprovalExistingHouse: { prefix: "② 인가후 기존건물분", legal: "§166②2호 · §166①2호 가목" },
  settlement: {
    prefix: "③ 청산금 수령분 (1세대1주택 비과세)",
    // L-12 — 판정 기준일은 청산금분 양도일(소유권이전 고시일 다음날)이다. 종전 인용
    // 「서면2016-법령해석재산-2705」는 그 회신이 380을 인용할 뿐이라 기준일 근거로 부정확했다.
    legal: "PDF 사례수정 2 (2)-1번 · 부동산거래관리과-380 · 사전-2022-법규재산-1282",
  },
};

// R-5/사례 38/39 — subject="right" + settlementDirection="receive" (§166①2호 가목·나목).
// 가목: 인가후 분(양도가 − 안분취득가) = §166①2호 가목 — 사례 38·39 라벨 정합화
// 나목: 인가전 분(축소) = 인가전양도차익 × (평가액 − 청산금) / 평가액 (§166①2호 나목)
// settlement LTHD = zeroBranch (§94①2호 + §95② 본문 괄호)
// ★ 2026-05-15 사례 38·39: 라벨 "인가전 분(나목)" / "인가후 분(가목)"으로 정합화
const BRANCH_LABEL_RIGHT_RECEIVE_NAMOK: Record<RedevBranch, BranchLabelDef> = {
  preApproval: {
    prefix: "① 인가전 분 (§166①2호 나목)",
    legal: "§166①2호 나목 · §166⑤1호 (취득일~인가일 기산)",
  },
  postApprovalExistingHouse: {
    prefix: "② 인가후 기존건물분 (장기보유특별공제 제외)",
    legal: "§166①2호 · §95② 본문 괄호 (인가후분 = 0)",
  },
  settlement: {
    prefix: "② 인가후 분 (§166①2호 가목) — 장기보유특별공제 미적용",
    legal: "§166①2호 가목 · §95② 본문 괄호 · §94①2호 (공제율 0 적용)",
  },
};

/**
 * 완공APT 청산금 **수령** 동시신고(비과세 아님) 라벨 — 시행령 §166②2호(= 제1항제2호 가목·나목) (G3-10).
 *
 * 종전에는 수령인데 비과세가 아니면 납부 라벨(「③ 청산금 납부분 (§166②1호 · §166⑤2호가목)」)로 떨어졌다.
 * 인가전 분 = 나목(평가액 − 취득가액 − 필요경비 × (평가액 − 청산금) ÷ 평가액), 인가후 기존건물분 = 가목
 * (양도가액 − (평가액 − 청산금) − 필요경비), 청산금 수령분 = 종전주택 일부의 분할양도(법규재산2012-358)다.
 */
const BRANCH_LABEL_APT_RECEIVE: Record<RedevBranch, BranchLabelDef> = {
  preApproval: { prefix: "① 인가전 분", legal: "§166②2호 · §166①2호 나목 (수령 안분)" },
  postApprovalExistingHouse: { prefix: "② 인가후 기존건물분", legal: "§166②2호 · §166①2호 가목" },
  settlement: { prefix: "③ 청산금 수령분", legal: "종전주택 일부의 분할양도 · 법규재산2012-358" },
};

/** 빌더가 받는 축 — 인가 전 분이 상속·증여 평가액이면 그 근거(`valuedBasis`) · 입주권/완공APT · 납부/수령 · 이월과세 A 채택(인가 전 분 종전 취득가액이 당초 증여자 기준 — 「소득세법」 §97의2①1호) */
type RedevAxis = { subject?: "apt" | "right"; settlementDirection?: "pay" | "receive"; carryoverDonor?: boolean; valuedBasis?: string };

/**
 * 완공APT 청산금 **수령 동시신고**인가 — 산식·라벨이 납부 구조(§166②1호)가 아니라 수령 구조(§166②2호)여야 하는 축.
 * 단독신고(사례 46)·승계조합원(사례 48)은 각자 라벨 세트가 있어 제외한다. 입주권(right)은 이 PR 범위 밖이다.
 */
function isAptReceiveSimultaneous(redev: RedevelopmentResult, axis?: RedevAxis): boolean {
  return (
    (axis?.subject ?? "apt") !== "right" &&
    axis?.settlementDirection === "receive" &&
    redev.receiveOnlyMode !== true &&
    redev.successorMemberApplied !== true
  );
}

/** 수령 구조의 평가액 · 청산금 — 엔진 echo(`salePriceTotal` = 평가액 − 청산금, `settlement.apportionedTransfer` = 청산금)에서 되돌린다. */
function receiveRightsAndSettlement(redev: RedevelopmentResult): { rights: number; settle: number; sale: number } {
  const settle = redev.settlement.apportionedTransfer;
  const sale = redev.salePriceTotal ?? 0;
  return { rights: sale + settle, settle, sale };
}

function getBranchLabels(
  redev: RedevelopmentResult,
  subject?: "apt" | "right",
  settlementDirection?: "pay" | "receive",
): Record<RedevBranch, BranchLabelDef> {
  // 우선순위 0: successorMemberApplied (사례 48 — 가장 먼저 평가)
  if (redev.successorMemberApplied === true) return BRANCH_LABEL_SUCCESSOR_MEMBER;
  // 우선순위 1: receiveOnlyMode (사례 46)
  if (redev.receiveOnlyMode === true) {
    // L-12 — 단독신고에도 청산금분 비과세·권리가액 고가 안분이 걸린다. 헤더에서 그 사실이 보이게 한다.
    if (redev.settlementExemptionApplied === true || redev.settlementHighValueAllocation) {
      return {
        ...BRANCH_LABEL_RECEIVE_ONLY,
        settlement: {
          prefix: redev.settlementExemptionApplied
            ? "③ 청산금 수령분 (단독 신고 · 1세대1주택 비과세)"
            : "③ 청산금 수령분 (단독 신고 · 권리가액 기준 고가주택 안분)",
          legal: redev.settlementExemptionApplied
            ? "부동산거래관리과-380 · 사전-2022-법규재산-1282"
            : "소득세법 §95③ · 시행령 §160① · 서면-2016-법령해석재산-2705",
        },
      };
    }
    return BRANCH_LABEL_RECEIVE_ONLY;
  }
  // 우선순위 2: settlementExemptionApplied (사례 47)
  if (redev.settlementExemptionApplied === true) return BRANCH_LABEL_SETTLEMENT_EXEMPTED;
  // 우선순위 2.5: 완공APT 청산금 수령 동시신고 — 비과세가 아니어도 수령 구조다 (G3-10)
  if (isAptReceiveSimultaneous(redev, { subject, settlementDirection })) {
    const sva = redev.settlementHighValueAllocation;
    return sva
      ? {
          ...BRANCH_LABEL_APT_RECEIVE,
          settlement: {
            prefix: "③ 청산금 수령분 (권리가액 기준 고가주택 안분)",
            legal: "소득세법 §95③ · 시행령 §160① · 서면-2016-법령해석재산-2705",
          },
        }
      : BRANCH_LABEL_APT_RECEIVE;
  }
  // 우선순위 3: subject="right" + settlementDirection="receive" — §166①2호 가목·나목 (R-5)
  if (subject === "right" && settlementDirection === "receive") return BRANCH_LABEL_RIGHT_RECEIVE_NAMOK;
  // 우선순위 4: subject="right" 입주권 납부 모드 (사례 36 — §166①1호 + §95② 본문 괄호)
  if (subject === "right") return BRANCH_LABEL_RIGHT_PAY;
  return BRANCH_LABEL_PAY;
}

/** 재개발 산식·오버라이드 공용 숫자 포맷. 분리 파일(`…RedevOverrides`)도 쓴다. */
export const fmt = (n: number) => n.toLocaleString("ko-KR");

// ──────────────────────────────────────────────────────────────────────────────
// 산식 빌더 — 각 분할별
// ──────────────────────────────────────────────────────────────────────────────

/**
 * 승계조합원 — 인가전·청산금 칸은 계산하지 않는다(§166 안분 우회). 값 0은 맞고, 산식 문구가 「권리가액」·「청산금 의제」라 안분처럼 읽혔다
 * (계획서 redev-successor-actual-result-wording Q-3 a).
 */
const SUCCESSOR_NOT_APPLIED_FORMULA = "미적용 — 승계조합원은 §166 안분을 하지 않는다 (소득세법 시행령 §162①4호)";

/** 양도가액 분할별 산식 */
export function buildRedevTransferFormula(
  branch: RedevBranch,
  redev: RedevelopmentResult,
  totalTransferPrice: number,
  axis?: RedevAxis,
): string {
  // 승계조합원 — 신축APT 양도가액 전액을 단순 차감한다(안분 없음).
  if (redev.successorMemberApplied === true) {
    return branch === "postApprovalExistingHouse"
      ? `양도가액 = ${fmt(redev.postApprovalExistingHouse.apportionedTransfer)} (승계조합원 — 실지 양도가액 전액, 안분 없음 · 소득세법 시행령 §162①4호)`
      : SUCCESSOR_NOT_APPLIED_FORMULA;
  }
  // 완공APT 청산금 수령 동시신고 — §166②2호(제1항제2호 가목·나목). 납부 구조의 「분양가 안분」 산식을 쓰지 않는다 (G3-10).
  if (isAptReceiveSimultaneous(redev, axis)) {
    const { rights, settle, sale } = receiveRightsAndSettlement(redev);
    if (branch === "preApproval") {
      return `의제 양도가액 = 평가액 ${fmt(rights)} − 청산금 ${fmt(settle)} = ${fmt(sale)} (§166①2호 나목 — 안분 비율의 분자)`;
    }
    if (branch === "postApprovalExistingHouse") {
      return `양도가액 = ${fmt(redev.postApprovalExistingHouse.apportionedTransfer)} (§166①2호 가목 — 신축주택 양도가액 전액, 안분 없음)`;
    }
    return `청산금 수령액 = ${fmt(settle)} (종전주택 일부의 분할양도 — 청산금 상당분 · 법규재산2012-358)`;
  }

  // 사례 46 receiveOnly — 인가전·인가후 0 강제, settlement만 청산금 수령액 자체
  if (redev.receiveOnlyMode === true) {
    if (branch === "settlement") {
      return `청산금 수령액 = ${fmt(redev.settlement.apportionedTransfer)} (${REDEVELOPMENT.REDEV_RECEIVE_ONLY_GAIN_GUIDELINE} — 양도가액)`;
    }
    return RECEIVE_ONLY_ZERO_FORMULA;
  }

  // 입주권(§166①) — 완공 APT의 분양가 안분 문구를 쓰지 않는다 (R-c05-06 · `DetailedStatementRedevRightFormulas`).
  if (axis?.subject === "right") return rightTransferFormula(branch, redev, axis.settlementDirection);

  const sale = redev.salePriceTotal ?? 0;
  if (branch === "preApproval") {
    // 인가전 분 의제 양도가액 = 권리가액 (§166④)
    return `의제 양도가액 = 권리가액 = ${fmt(redev.preApproval.apportionedTransfer)} (§166④ 평가액)`;
  }
  if (branch === "postApprovalExistingHouse") {
    // 안분 = floor(transferPrice × rightsValue / salePriceTotal)
    const rights = redev.preApproval.apportionedTransfer; // 권리가액
    return `${fmt(totalTransferPrice)} × (${fmt(rights)} ÷ ${fmt(sale)}) = ${fmt(redev.postApprovalExistingHouse.apportionedTransfer)} (분양가 안분 — 권리가액 비율, 1원 미만 절사)`;
  }
  /**
   * settlement — **잔액 흡수**다. floor 안분이 아니다.
   *
   * 엔진(`redevelopment-split.ts:338-339`)이 기존주택분을 먼저 floor 안분한 뒤
   * `양도가액 − 기존주택분`을 청산금분으로 준다. 그래야 두 파트 합이 총 양도가액과
   * 정확히 일치한다(1원 잔차가 소실되지 않는다).
   *
   * 🔴 종전에는 여기서 `floor(총양도가액 × 청산금 / 분양가)`로 인쇄했는데, 잔차가 나는
   *    조합에서 **좌변을 계산하면 우변과 1원 달랐다** — 사례 44에서
   *    「floor(525,000,000 × 92,781,500 / 312,000,000) = 156,122,717」로 찍혔다(좌변은 …716).
   *    표시 산식이 산술적으로 거짓이 되는 것이라, 안분비를 함께 적어 근거는 유지하되
   *    **등식은 실제 산출 방식으로** 바꾼다.
   *
   * ⚠️ `postApprovalExistingHouse`(위)는 여전히 floor다 — 잔액을 흡수하는 쪽은 청산금분뿐이다.
   */
  const existing = redev.postApprovalExistingHouse.apportionedTransfer;
  return `${fmt(totalTransferPrice)} − ${fmt(existing)} = ${fmt(redev.settlement.apportionedTransfer)} (분양가 안분 후 잔액 — 청산금 비율, 기존주택분 차감)`;
}

/** 취득가액 분할별 산식 */
export function buildRedevAcquisitionFormula(
  branch: RedevBranch,
  redev: RedevelopmentResult,
  axis?: RedevAxis,
): string {
  // 승계조합원 — 승계 취득가액을 단순 차감한다(§166 안분 없음). 추계(감정가액·매매사례가액·환산)면 그 산식을 쓴다.
  if (redev.successorMemberApplied === true) {
    if (branch !== "postApprovalExistingHouse") return SUCCESSOR_NOT_APPLIED_FORMULA;
    return successorEstimateFormulas(redev)?.acquisition
      ?? `승계 취득가액 = ${fmt(redev.postApprovalExistingHouse.apportionedAcquisition)} (소득세법 §97①1호 · 시행령 §162①4호 — 안분 없음)`;
  }
  // 원조합원 환산의 §97②2호 단서 — 환산취득가액을 빼지 않아 인가 전 분(수령 동시신고는 청산금 분도)의 취득가액이 0이다.
  const proviso = conversionProvisoFormulas(redev);
  if (proviso && (branch === "preApproval" || (branch === "settlement" && isAptReceiveSimultaneous(redev, axis)))) return proviso.acquisition;
  // 완공APT 청산금 수령 동시신고 — 취득가액도 수령 구조다 (G3-10). 종전 취득가액은 입력값이라 곱 앞의 항을 문자로 둔다.
  if (isAptReceiveSimultaneous(redev, axis)) {
    const { rights, settle, sale } = receiveRightsAndSettlement(redev);
    if (branch === "preApproval") {
      return `종전 취득가액 × (평가액 ${fmt(rights)} − 청산금 ${fmt(settle)}) ÷ (평가액 ${fmt(rights)}) = ${fmt(redev.preApproval.apportionedAcquisition)} (§166①2호 나목 — 종전 취득가액(실가 또는 §166③ 환산)의 안분, 1원 미만 절사)`;
    }
    if (branch === "postApprovalExistingHouse") {
      return `분양가 = 평가액 ${fmt(rights)} − 청산금 ${fmt(settle)} = ${fmt(sale)} (§166①2호 가목 — 평가액 − 지급받은 청산금)`;
    }
    return `종전 취득가액 × (청산금 ${fmt(settle)}) ÷ (평가액 ${fmt(rights)}) = ${fmt(redev.settlement.apportionedAcquisition)} (종전주택 일부의 분할양도 — 청산금 상당분의 취득가액, 1원 미만 절사)`;
  }

  // 사례 46 receiveOnly — settlement 안분 취득가액 = 종전취득가 × (청산금/권리가액)
  if (redev.receiveOnlyMode === true) {
    if (branch === "settlement") {
      // salePriceTotal = rights − settlement → rights = salePriceTotal + settlement
      const proviso = redev.receiveOnlyProvisoComparison;
      if (proviso?.chosen === "direct") {
        return `환산취득가액 차감 안 함 (${REDEVELOPMENT.REDEV_RECEIVE_ONLY_CONVERSION_PROVISO} — 환산취득가액 + 개산공제 ${fmt(proviso.estimatedSide)} < 자본적지출·양도비 등 ${fmt(proviso.directSide)})`;
      }
      const settle = redev.settlement.apportionedTransfer;
      const rights = (redev.salePriceTotal ?? 0) + settle;
      const apportioned = redev.settlement.apportionedAcquisition;
      // 종전 취득가액은 입력값이라 곱 앞의 항을 문자로 둔다(동시신고 분기와 같다) — 안분값에서 역산하면 엔진의 절사 때문에 입력값으로 돌아오지 않는다.
      return `안분 취득가액 = 종전 취득가액 × (청산금 ${fmt(settle)}) ÷ (권리가액 ${fmt(rights)}) = ${fmt(apportioned)} (${REDEVELOPMENT.REDEV_RECEIVE_ONLY_GAIN_GUIDELINE}, 1원 미만 절사)`;
    }
    return RECEIVE_ONLY_ZERO_FORMULA;
  }

  // 입주권(§166①) — 인가후 분 칸·수령 인가전 나목 안분 (R-c05-06). 납부 인가전 분은 아래 산식 그대로다.
  if (axis?.subject === "right") {
    const right = rightAcquisitionFormula(branch, redev, axis.settlementDirection, axis.carryoverDonor === true);
    if (right !== undefined) return right;
  }

  if (branch === "preApproval") {
    const meta = redev.valuationMeta;
    if (
      meta &&
      meta.method !== "actual" &&
      meta.method !== "successor_member_decree_162_1_4" &&
      meta.numerator !== undefined &&
      meta.denominator !== undefined &&
      meta.denominator > 0
    ) {
      const rights = redev.preApproval.apportionedTransfer;
      const acqTime = axis?.carryoverDonor ? "증여자 취득 당시" : "취득 당시";
      return `환산취득가 = ${fmt(rights)} × (${fmt(meta.numerator)} ÷ ${fmt(meta.denominator)}) = ${fmt(redev.preApproval.apportionedAcquisition)} (§166③ — 권리가액 × ${acqTime} 기준시가 ÷ 관리처분계획 인가일 직전 기준시가, 1원 미만 절사)`;
    }
    if (meta?.burdenedGiftStdLumpRate !== undefined) {
      return `취득시 기준시가 × 채무비율 = ${fmt(redev.preApproval.apportionedAcquisition)} (소득세법 시행령 제159조 제1항 제1호 괄호 — 부담부증여 기준시가 평가)`;
    }
    if (axis?.carryoverDonor) return `증여자 취득가액 = ${fmt(redev.preApproval.apportionedAcquisition)} (이월과세 — 「소득세법」 §97의2①1호)`;
    // 상속·증여는 평가액을 실지거래가액으로 «보는» 것이다(영 §163⑨) — 「실제 취득가액」이 아니다.
    if (axis?.valuedBasis) return `취득가액 = ${fmt(redev.preApproval.apportionedAcquisition)} (${axis.valuedBasis})`;
    return `실제 취득가액 = ${fmt(redev.preApproval.apportionedAcquisition)} (실가 모드)`;
  }
  if (branch === "postApprovalExistingHouse") {
    const est = successorEstimateFormulas(redev);
    if (est) return est.acquisition;
    return `의제 = 권리가액 = ${fmt(redev.postApprovalExistingHouse.apportionedAcquisition)} (§166②1호 안분 분자)`;
  }
  return `의제 = 청산금 = ${fmt(redev.settlement.apportionedAcquisition)} (§166②1호 안분 분자)`;
}

/** 양도차익 분할별 산식 (사례 45 — 12억 안분 시 과세대상 표기) */
export function buildRedevGainFormula(
  branch: RedevBranch,
  redev: RedevelopmentResult,
  /**
   * 「**전체** 양도차익」 행인가 — 12억 안분 **전** 값을 쓴다.
   *
   * 🔴 종전에는 한 빌더가 「전체 양도차익」과 「과세대상 양도차익」 **두 행에 모두** 쓰였다.
   *   `detail.gain`은 12억 안분이 걸리면 **안분 後 과세대상**이라(안분 전은
   *   `gainBeforeAllocation`에 따로 있다 — `transfer-tax-redevelopment-transforms.ts:209~211`),
   *   전체 양도차익 행의 자산별 값이 그 행의 합계(Σ`gainBeforeAllocation`)와 어긋났다.
   */
  gross = false,
  /**
   * 완공APT 청산금 **수령**의 청산금 분기는 신축주택 12억 안분을 거치지 않는다(L-12) — 그 분기에
   * 「12억 안분 후」 안내를 붙이지 않으려면 축을 알아야 한다. 미전달이면 종전 표시.
   */
  axis?: { subject?: "apt" | "right"; settlementDirection?: "pay" | "receive" },
): string {
  const detail = redev[branch];
  const t = detail.apportionedTransfer;
  const a = detail.apportionedAcquisition;
  const hva = redev.highValueAllocation;
  // 청산금분은 엔진이 필요경비를 뺀 값이 양도차익이다 — 그 항을 적어야 산식이 값을 만든다.
  const settlementExpenseTerm =
    branch === "settlement" && (detail.expenses ?? 0) > 0 ? ` − 필요경비 ${fmt(detail.expenses ?? 0)}` : "";

  // 사례 47·46 — 청산금 수령분 전액 비과세 (L-12: 신축주택 12억 안분을 거치지 않는다)
  if (
    redev.settlementExemptionApplied === true &&
    branch === "settlement" &&
    detail.gainAfterAllocation !== undefined
  ) {
    const before = detail.gainBeforeAllocation ?? detail.gainAfterAllocation;
    const after = detail.gainAfterAllocation;
    if (gross) return `${fmt(t)} − ${fmt(a)}${settlementExpenseTerm} = ${fmt(before)}`;
    return (
      `${fmt(t)} − ${fmt(a)}${settlementExpenseTerm} = ${fmt(before)} ` +
      `− 1세대1주택 비과세 차감 ${fmt(after)} = 0 ` +
      `(청산금분 양도일 현재 1세대1주택 · 권리가액 ≤ 고가주택 기준금액 — 부동산거래관리과-380 · 사전-2022-법규재산-1282)`
    );
  }

  // 12억 안분 적용 시 detail.gain 은 과세대상(전체 × taxableRatio). 안내 라벨 추가.
  // 🔴 청산금 수령분은 신축주택 비율로 안분하지 않는다(L-12) — 권리가액 기준 안분이면 그 비율을,
  //    아니면(완공APT 수령의 청산금 분기) 안내를 붙이지 않는다.
  const sva = branch === "settlement" ? redev.settlementHighValueAllocation : undefined;
  const settlementOutsideNewHouseAllocation =
    branch === "settlement" && axis?.subject !== "right" && axis?.settlementDirection === "receive";
  const suffix = gross
    ? ""
    : sva
      ? ` (권리가액 기준 고가주택 안분 후 과세대상 — 전체 × ${(sva.taxableRatio * 100).toFixed(0)}%)`
      : hva && !settlementOutsideNewHouseAllocation
        ? ` (${formatHighValueThresholdLabel(hva.nontaxableThreshold)} 안분 후 과세대상 — 전체 × ${(hva.taxableRatio * 100).toFixed(0)}%)`
        : "";
  const value = gross ? (detail.gainBeforeAllocation ?? detail.gain) : detail.gain;
  if (branch === "preApproval") {
    // 인가 전 분 필요경비는 택일(개산공제 또는 실비 — `preApprovalNecessaryExpense`)이고 청산금 수령은 나목 비율로 안분된 값이다 — 엔진이 분기에 싣는 값
    //   (`expenses`)을 적는다. 개산공제 원액을 적으면 실비·수령에서 산식이 값을 만들지 못했다(계획서 `redev-carryover-estimation-toggle-sync.plan.md` §1.6 —
    //   수령은 칸마다 절사해 1~2원이 남는 것은 신고서 양식 표와 같다). 이월과세 증여세 상당액은 그 안에서 떼어 적는다.
    const giftTax = detail.carryoverGiftTaxExpense ?? 0;
    const expense = (detail.expenses ?? 0) - giftTax;
    const expenseLabel = (redev.estimatedLumpDeduction ?? 0) > 0 ? "개산공제" : "필요경비";
    const apportioned = axis?.settlementDirection === "receive" ? "(안분 후)" : "";
    const giftTerm = giftTax > 0 ? ` − 이월과세 증여세 상당액${apportioned} ${fmt(giftTax)}` : "";
    return `${fmt(t)} − ${fmt(a)} − ${expenseLabel}${apportioned} ${fmt(expense)}${giftTerm} = ${fmt(value)}${suffix}`;
  }
  return `${fmt(t)} − ${fmt(a)}${settlementExpenseTerm} = ${fmt(value)}${suffix}`;
}

/** 장기보유공제 분할별 산식 (사례 45 — 거주월수 귀속 분리 시 안내) */
export function buildRedevLthdFormula(
  branch: RedevBranch,
  redev: RedevelopmentResult,
  /** 양도일 — 표1 연혁 축. 없으면(옛 이력) 현행 2021~2027년 식 */
  transferDate?: string,
): string {
  const detail = redev[branch];

  // 사례 47 — settlement 비과세 차감 시 LTHD 안내
  if (
    redev.settlementExemptionApplied === true &&
    branch === "settlement" &&
    detail.lthdAfterAllocation !== undefined
  ) {
    const after = detail.lthdAfterAllocation;
    const pct = (detail.lthdRate * 100).toFixed(0);
    const years = Math.floor(detail.holdingMonths / 12);
    const months = detail.holdingMonths % 12;
    // 어느 표인지는 **실제 공제율**로 가른다 — 「표1 강등」을 하드코딩하면 표2(예 52%) 옆에도 찍힌다 (G3-10).
    // 표2는 보유 연 4%라 같은 보유연수의 표1(연 2%)보다 언제나 크다.
    const table1Rate = calcLongTermRate(years, 0, false, false, toOptionalDate(transferDate) ?? LTHD_TABLE2_SPLIT_TRANSFER_START);
    const tableMemo =
      detail.lthdRate > table1Rate ? "표2(보유+거주) — 거주월수 귀속 분리" : "표1(보유만) — 거주월수 귀속 분리";
    return (
      `${pct}% × ${fmt(detail.gainAfterAllocation ?? 0)} = ${fmt(after)} ` +
      `(보유 ${years}년 ${months}개월, ${tableMemo}) ` +
      `− 1세대1주택 비과세 차감 ${fmt(after)} = 0`
    );
  }

  if (!detail.gain || detail.gain <= 0) {
    // 인가 전 분과 인가 후 기존주택분은 기존건물분양도차익 한 금액이다 — 이 분기의 차손은 다른 분기 줄에서 상계해 공제했다.
    const sibling =
      branch === "preApproval" ? redev.postApprovalExistingHouse : branch === "postApprovalExistingHouse" ? redev.preApproval : undefined;
    if (detail.gain < 0 && sibling?.lthdBaseGain !== undefined) {
      return "양도차손 — 다른 기존건물분 줄의 양도차익과 합해 장기보유특별공제를 계산";
    }
    return "장기보유특별공제 대상 양도차익 부존재";
  }
  const years = Math.floor(detail.holdingMonths / 12);
  const months = detail.holdingMonths % 12;
  const pct = (detail.lthdRate * 100).toFixed(0);

  // 거주월수 귀속 메모 (사례 45 — §154⑧ 거주·보유기간 통산 + 해석례 2020-386)
  const attr = redev.lthdResidenceAttribution;
  let residenceMemo = "";
  if (attr) {
    if (branch === "settlement") {
      const tableLabel = attr.payTable === "table2" ? (attr.table2HoldingOnly ? "표2(보유만 — 2020.12.31. 이전 양도분)" : "표2(보유+거주)") : "표1(보유만)";
      residenceMemo = `, 청산금분 거주 ${attr.payResidenceMonths}월 (신축만) → ${tableLabel}`;
    } else {
      const tableLabel = attr.existingTable === "table2" ? (attr.table2HoldingOnly ? "표2(보유만 — 2020.12.31. 이전 양도분)" : "표2(보유+거주)") : "표1(보유만)";
      residenceMemo = `, 기존건물분 거주 ${attr.existingResidenceMonths}월 (종전+신축 통산) → ${tableLabel}`;
    }
  }

  const rental = detail.rental973Lthd;
  const rateBasis = rental ? rental.baseRateBasis : detail.lthdRateBasis;
  const basisMemo = rateBasis ? ` · ${rateBasis}` : "";
  // 상계했으면 기존건물분양도차익(인가 전 분 + 인가 후 기존주택분)에 공제했다 — `lthdBaseGain`.
  const nettedBase = detail.lthdBaseGain !== undefined ? `기존건물분 양도차익(인가 전 분 + 인가 후 기존주택분) ${fmt(detail.lthdBaseGain)}` : undefined;
  const base = nettedBase ?? fmt(detail.gain);
  // 조특법 §97의3 특례 — 분기 율은 두 율을 섞은 값이라 두 항으로 적는다. 표·거주 메모는 비임대분에 쓴 일반 공제율의 근거다.
  if (rental) {
    const memo = rental.nonRentalGain > 0 ? `${residenceMemo}${basisMemo}` : "";
    return `${nettedBase ? `${nettedBase} 중 ` : ""}${redevRental973Expr(detail)} (보유 ${years}년 ${months}개월${memo}) = ${fmt(detail.lthd)}`;
  }
  return `${base} × ${pct}% (보유 ${years}년 ${months}개월${residenceMemo}${basisMemo}) = ${fmt(detail.lthd)}`;
}

/** 양도소득금액 분할별 산식 */
export function buildRedevIncomeFormula(
  branch: RedevBranch,
  redev: RedevelopmentResult,
): string {
  const detail = redev[branch];
  // 양도차손 열은 음수 그대로 — 열 합 = 합계 열(§95① · V-4, 임대 토지·건물 분리 열과 같은 규약)
  const income = detail.gain - detail.lthd;
  return `${fmt(detail.gain)} − ${fmt(detail.lthd)} = ${fmt(income)}`;
}

// ──────────────────────────────────────────────────────────────────────────────
// perAsset[] 빌더 — 3원소 배열 반환
// ──────────────────────────────────────────────────────────────────────────────

const BRANCHES: RedevBranch[] = ["preApproval", "postApprovalExistingHouse", "settlement"];

function buildPerAsset(
  redev: RedevelopmentResult,
  pickValue: (branch: RedevBranch, redev: RedevelopmentResult) => number,
  pickFormula: (branch: RedevBranch, redev: RedevelopmentResult) => string,
  subject?: "apt" | "right",
  settlementDirection?: "pay" | "receive",
): PerAssetValue[] {
  const labels = getBranchLabels(redev, subject, settlementDirection);
  // 입주권(§166①)은 인가전·인가후 2분기다 — 엔진이 0으로 채운 인가후 기존건물분 행을 뺀다 (R-c05-06).
  const twoBranch = labels === BRANCH_LABEL_RIGHT_PAY || labels === BRANCH_LABEL_RIGHT_RECEIVE_NAMOK;
  return (twoBranch ? BRANCHES.filter((b) => b !== "postApprovalExistingHouse") : BRANCHES).map((branch) => ({
    label: `${labels[branch].prefix} (${labels[branch].legal})`,
    value: pickValue(branch, redev),
    formula: pickFormula(branch, redev),
  }));
}

export function buildRedevPerAssetForTransfer(
  redev: RedevelopmentResult,
  totalTransferPrice: number,
  subject?: "apt" | "right",
  settlementDirection?: "pay" | "receive",
): PerAssetValue[] {
  return buildPerAsset(
    redev,
    (b, r) => r[b].apportionedTransfer,
    (b, r) => buildRedevTransferFormula(b, r, totalTransferPrice, { subject, settlementDirection }),
    subject,
    settlementDirection,
  );
}

export function buildRedevPerAssetForAcquisition(
  redev: RedevelopmentResult,
  subject?: "apt" | "right",
  settlementDirection?: "pay" | "receive",
  carryoverDonor?: boolean,
  valuedBasis?: string,
): PerAssetValue[] {
  return buildPerAsset(
    redev,
    (b, r) => r[b].apportionedAcquisition,
    (b, r) => buildRedevAcquisitionFormula(b, r, { subject, settlementDirection, carryoverDonor, valuedBasis }),
    subject,
    settlementDirection,
  );
}

export function buildRedevPerAssetForExpense(
  redev: RedevelopmentResult,
  subject?: "apt" | "right",
  settlementDirection?: "pay" | "receive",
): PerAssetValue[] {
  return buildPerAsset(
    redev,
    (b, r) => r[b].expenses ?? 0,
    (b, r) => buildRedevExpenseFormula(b, r, subject),
    subject,
    settlementDirection,
  );
}

export function buildRedevPerAssetForGain(
  redev: RedevelopmentResult,
  subject?: "apt" | "right",
  settlementDirection?: "pay" | "receive",
): PerAssetValue[] {
  return buildPerAsset(
    redev,
    (b, r) => r[b].gain,
    (b, r) => buildRedevGainFormula(b, r, false, { subject, settlementDirection }),
    subject,
    settlementDirection,
  );
}

/**
 * 「**전체** 양도차익」 행 전용 — 12억 안분 **전** 값(`gainBeforeAllocation`).
 *
 * 그 행의 합계는 `effectiveGrossGain(result)` → `redevBranchTotals().gain` =
 * Σ`gainBeforeAllocation`이다. 종전에는 자산별 행이 `buildRedevPerAssetForGain`(안분 後)을
 * 그대로 써서 **합계와 어긋났다** — 「과세대상 양도차익」 행과 값이 완전히 같아지기도 했다.
 */
export function buildRedevPerAssetForGrossGain(
  redev: RedevelopmentResult,
  subject?: "apt" | "right",
  settlementDirection?: "pay" | "receive",
): PerAssetValue[] {
  return buildPerAsset(
    redev,
    (b, r) => r[b].gainBeforeAllocation ?? r[b].gain,
    (b, r) => buildRedevGainFormula(b, r, true, { subject, settlementDirection }),
    subject,
    settlementDirection,
  );
}

export function buildRedevPerAssetForLthd(
  redev: RedevelopmentResult,
  subject?: "apt" | "right",
  settlementDirection?: "pay" | "receive",
  transferDate?: string,
): PerAssetValue[] {
  return buildPerAsset(
    redev,
    (b, r) => r[b].lthd,
    (b, r) => buildRedevLthdFormula(b, r, transferDate),
    subject,
    settlementDirection,
  );
}

/**
 * 장기보유특별공제의 **보유기간분·거주기간분** 분기별 행 — 신고서 표(`FilingFormTableRedevRows.ts`)와 같은 엔진 분해
 * (`lthdHoldingPart ?? lthd` · `lthdResidencePart ?? 0`)를 읽는다. 분기마다 표1·표2가 다르다(예: 청산금분은 신축 거주가 없으면 표1).
 */
export function buildRedevPerAssetForLthdPart(
  redev: RedevelopmentResult,
  part: "holding" | "residence",
  subject?: "apt" | "right",
  settlementDirection?: "pay" | "receive",
): PerAssetValue[] {
  return buildPerAsset(
    redev,
    (b, r) => redevLthdPart(r[b], part),
    (b, r) => {
      const d = r[b];
      const hp = redevLthdPart(d, "holding");
      const rp = redevLthdPart(d, "residence");
      if (part === "holding") {
        return rp > 0
          ? `장기보유특별공제 ${fmt(d.lthd)} − 거주기간분 ${fmt(rp)} = ${fmt(hp)}${d.rental973Lthd ? ` (${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3} 특례 공제 포함)` : ""}`
          : `장기보유특별공제 ${fmt(d.lthd)} 전액 (거주기간분 없음)`;
      }
      const rental = d.rental973Lthd;
      if (rp > 0 && rental?.baseResidenceRate !== undefined) {
        return (
          `그 밖의 양도차익 ${fmt(rental.nonRentalGain)} × ${Math.round(rental.baseResidenceRate * 100)}% = ${fmt(rp)}` +
          ` (§95② 표2 거주기간별 공제율 — 임대기간 분 양도차익은 ${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3} 특례 공제율만 적용)`
        );
      }
      return rp > 0
        ? `거주 ${Math.floor((d.residenceMonths ?? 0) / 12)}년 — 거주기간분 ${fmt(rp)} (§95② 표2)`
        : "0 (거주기간 공제 없음)";
    },
    subject,
    settlementDirection,
  );
}

/** 분기 장특의 보유기간분·거주기간분 — 엔진 분해가 없으면 전액 보유분(표1). 신고서 표와 같은 규약. */
export function redevLthdPart(d: RedevelopmentResult[RedevBranch], part: "holding" | "residence"): number {
  return part === "holding" ? (d.lthdHoldingPart ?? d.lthd) : (d.lthdResidencePart ?? 0);
}

export function buildRedevPerAssetForIncome(
  redev: RedevelopmentResult,
  subject?: "apt" | "right",
  settlementDirection?: "pay" | "receive",
): PerAssetValue[] {
  return buildPerAsset(
    redev,
    (b, r) => r[b].gain - r[b].lthd, // 양도차손 열은 음수 그대로(V-4)
    (b, r) => buildRedevIncomeFormula(b, r),
    subject,
    settlementDirection,
  );
}
