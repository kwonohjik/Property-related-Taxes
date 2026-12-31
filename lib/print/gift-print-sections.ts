/**
 * 계산 결과 선택 출력 — 증여세 출력 항목 레지스트리 (순수 데이터·헬퍼)
 *
 * 설계: docs/02-design/features/selective-print-6tax.ui.design.md §2.1
 * 단일 진실: 결과뷰(GiftTaxResultView)의 선택 가능 섹션 ↔ data-print-id ↔ 선택 UI.
 *
 * 화면 표시 불변 원칙: 선택은 "인쇄 대상"만 제어한다. 미선택이어도 화면엔 그대로 보이고
 * 인쇄(print)에서만 print:hidden으로 제거 → 기존 화면 동작 회귀 0.
 *
 * pdf 채널 (PR-B2 완료) = tax-summary(계산표) + 별지4(filing-form-10·valuation-form·주식2) = 5종 (+ §45의4 별지 제10호의4서식 filing-form-10-4 · §45의3 별지 제10호의3서식 filing-form-10-3 · 동시증여 simultaneous-filing-10 = 8종).
 *   PR-B1=tax-summary, PR-B2=별지4 (GiftFilingForm10/GiftValuationForm PDF + gift-besshi-pages 위임).
 *   (PR-2 거짓 선택 방지: 실제 분리 렌더 가능한 노드만 pdf 채널)
 */

import {
  type PrintChannel,
  type PrintSectionNode as GenericNode,
  type PrintSectionGroup as GenericGroup,
  type GroupCheckState,
  flattenPrintSectionIds as flattenGeneric,
  pdfEligibleIds as pdfEligibleGeneric,
  selectPdfSections as selectPdfGeneric,
  resolveGroupCheckState as resolveGroupGeneric,
  resolvePrintVisibilityClass as resolveVisibilityGeneric,
} from "@/lib/print/print-sections.types";

export type { PrintChannel, GroupCheckState };

/** 선택 가능 leaf (오타 방지·exact 매칭) — 목록 정본은 아래 GIFT_PRINT_SECTIONS */
export type GiftPrintSectionId =
  | "core-result"
  | "tax-summary"
  | "gen-skip-surcharge"
  | "tax-credit"
  | "donor-paid-grossup"
  | "farmland-reduction"
  | "prior-gift"
  | "filing-form-10"
  | "filing-form-10-4"
  | "filing-form-10-3"
  | "simultaneous-filing-10"
  | "besshi-6-casualty"
  | "valuation-form"
  | "building-std-report"
  | "unlisted-stock-besshi"
  | "unlisted-stock-simple"
  | "listed-stock-besshi"
  | "installment"
  | "split-payment"
  | "warnings"
  | "burdened-transfer-tax"
  | "burdened-stock-transfer-tax"
  | "burdened-gift-comparison"
  | "aggregation-excluded"
  | "two-stream-detail"
  | "applied-laws";

/** 증여세 leaf로 좁힌 제네릭 타입 (shared 재사용) */
export type GiftPrintSectionNode = GenericNode<GiftPrintSectionId>;
export type GiftPrintSectionGroup = GenericGroup<GiftPrintSectionId>;

const SCREEN: PrintChannel[] = ["screen"];
const SCREEN_PDF: PrintChannel[] = ["screen", "pdf"];
const PDF: PrintChannel[] = ["pdf"];

/** §2.1 계층 트리 — 큰 섹션(그룹) → 개별 서식(leaf) */
export const GIFT_PRINT_SECTIONS: GiftPrintSectionGroup[] = [
  // 🔑 **신고서 서식이 목록 첫 행**이다(제보). 패널은 이 배열을 선언 순서 그대로 펼치므로
  //    그룹 순서가 곧 「출력 항목 선택」의 행 순서다. anchor: `filing-form-first-row.anchor.test.ts`.
  //    ⚠️ 서버 PDF 출력 순서는 바뀌지 않는다 — `ResultPdfDocument`는 `includes()`로 포함 여부만
  //       보고 배치는 자기 JSX 순서로 고정한다.
  {
    id: "group:forms",
    label: "공식 신고서식",
    children: [
      // PR-B2: GiftFilingForm10PdfDocument react-pdf 포팅 완료 → pdf 승격
      { id: "filing-form-10", label: "별지 제10호서식 (건 0)", channel: SCREEN_PDF },
      { id: "filing-form-10-4", label: "별지 제10호의4서식·부표1~4 (§45의4 사업기회)", channel: SCREEN_PDF },
      // 본표·부표1~5 — GiftRelatedCorpBesshiPdf react-pdf 포팅(PR-5) → pdf 승격
      { id: "filing-form-10-3", label: "별지 제10호의3서식·부표1~5 (§45의3 일감몰아주기)", channel: SCREEN_PDF },
      // 건별 FilingForm10PdfPage + 수증자 합계(gift-besshi-pages) — 결과뷰 PDF 버튼이 추가 건 결과를 resultData에 싣는다 → pdf 승격
      { id: "simultaneous-filing-10", label: "동시증여 별지 제10호서식 (건 1..N)", channel: SCREEN_PDF },
      // §54 재해손실공제 — 상속 §23과 같은 서식. 동시증여는 건별 한 장
      { id: "besshi-6-casualty", label: "별지 제6호서식 (재해손실 공제신고서)", channel: SCREEN_PDF },
      // PR-B2: GiftValuationFormPdfDocument 신규 완료 → pdf 승격
      { id: "valuation-form", label: "증여재산 및 평가명세서 (부표1)", channel: SCREEN_PDF },
    ],
  },
  {
    id: "group:summary",
    label: "계산 요약",
    children: [
      { id: "core-result", label: "핵심 결과 (결정세액)", channel: SCREEN },
      // RO2612 print-wiring-04 — 종전에는 어느 leaf에도 속하지 않아 선택과 무관하게 항상 인쇄됐다
      { id: "two-stream-detail", label: "조특법 과세특례 분리과세 상세 (§30의5·§30의6)", channel: SCREEN },
      // 화면 카드는 신고서 양식(filing-form-10)과 중복이라 제거 — PDF 계산표(ResultPdfDocument)로만 표현 → pdf 전용 채널
      { id: "tax-summary", label: "증여세 과세 요약", channel: PDF },
      { id: "gen-skip-surcharge", label: "세대생략 할증 근거 (§57)", channel: SCREEN },
      { id: "tax-credit", label: "세액공제 상세 (§28·§69)", channel: SCREEN },
      { id: "donor-paid-grossup", label: "대납(代納) gross-up 상세 (§36)", channel: SCREEN },
      { id: "farmland-reduction", label: "영농자녀 농지 감면 (§71)", channel: SCREEN },
      { id: "aggregation-excluded", label: "합산배제증여재산 별도 과세 (§47①)", channel: SCREEN },
    ],
  },
  {
    id: "group:source",
    label: "증여 자료",
    children: [
      { id: "prior-gift", label: "사전증여 합산 내역 (§47)", channel: SCREEN },
    ],
  },
  {
    id: "group:valuation",
    label: "재산 평가",
    children: [
      { id: "building-std-report", label: "건물 기준시가 계산서", channel: SCREEN_PDF },
      // PR-B2: gift-besshi-pages 위임 완료 → pdf 승격 (주식 별지 react-pdf는 PR-3b 재사용)
      { id: "unlisted-stock-besshi", label: "비상장주식 별지4 부표3 (정식평가)", channel: SCREEN_PDF },
      { id: "unlisted-stock-simple", label: "비상장주식 평가조서 (간편평가)", channel: SCREEN },
      { id: "listed-stock-besshi", label: "상장주식 평가조서 (갑·을)", channel: SCREEN_PDF },
    ],
  },
  {
    id: "group:etc",
    label: "기타",
    children: [
      { id: "installment", label: "연부연납 안내", channel: SCREEN },
      { id: "split-payment", label: "분납 안내 (§70②)", channel: SCREEN },
      { id: "warnings", label: "주의 사항", channel: SCREEN },
      { id: "burdened-transfer-tax", label: "부담부증여 양도소득세 (증여자, 부동산)", channel: SCREEN },
      { id: "burdened-stock-transfer-tax", label: "부담부증여 주식 양도소득세 (증여자)", channel: SCREEN },
      { id: "burdened-gift-comparison", label: "세부담 비교 (단순증여 vs 부담부증여)", channel: SCREEN },
      // RO2612 print-wiring-04 — 결과 하단 근거 조문 배지 묶음(종전 항상 인쇄)
      { id: "applied-laws", label: "근거 조문 목록", channel: SCREEN },
    ],
  },
];

// ── 헬퍼: shared 제네릭을 GIFT_PRINT_SECTIONS에 바인딩한 래퍼 ──
// (inheritance-print-sections.ts와 동일 패턴 — 기존 시그니처·동작 보존. PR-A 제네릭화)

/** 모든 leaf id (선언 순서) */
export function flattenPrintSectionIds(
  groups: GiftPrintSectionGroup[] = GIFT_PRINT_SECTIONS
): GiftPrintSectionId[] {
  return flattenGeneric(groups);
}

/** channel에 "pdf" 포함 leaf만 (PR-B1: tax-summary 1종) */
export function pdfEligibleIds(
  groups: GiftPrintSectionGroup[] = GIFT_PRINT_SECTIONS
): GiftPrintSectionId[] {
  return pdfEligibleGeneric(groups);
}

/**
 * 화면 인쇄 가시성 클래스.
 * 선택됨 → "" (기존 표시 유지) / 미선택 → "print:hidden" (인쇄에서 제외)
 */
export function resolvePrintVisibilityClass(
  id: GiftPrintSectionId,
  selectedIds: ReadonlySet<string>
): "" | "print:hidden" {
  return resolveVisibilityGeneric(id, selectedIds);
}

/**
 * 서버 PDF에 포함할 섹션 (PR-B1) — 선택 ∩ pdf 채널 ∩ (가용).
 * 증여세 전용 래퍼 (groups=GIFT 바인딩, 2인자 시그니처).
 */
export function selectPdfSections(
  selectedIds: ReadonlySet<string>,
  availableIds?: ReadonlySet<string>
): GiftPrintSectionId[] {
  return selectPdfGeneric(GIFT_PRINT_SECTIONS, selectedIds, availableIds);
}

/** 그룹 체크 상태 (부모 체크박스 indeterminate 판정) */
export function resolveGroupCheckState(
  group: GiftPrintSectionGroup,
  selectedIds: ReadonlySet<string>
): GroupCheckState {
  return resolveGroupGeneric(group, selectedIds);
}
