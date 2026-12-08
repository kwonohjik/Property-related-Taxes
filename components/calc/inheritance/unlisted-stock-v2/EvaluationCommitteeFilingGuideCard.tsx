"use client";

/**
 * EvaluationCommitteeFilingGuideCard — §49의2 신고서 안내 카드 (PR-K-5)
 *
 * 평가심의위 신청 시 사용자가 별도로 준비해야 할 행정 절차 안내.
 * 본 모듈은 계산 영향 없음 — 안내·체크리스트 전용.
 *
 * 법령 (KoreanLaw MCP 2026-05-24):
 *   §49의2⑤2호 — 첨부 자료 3종 (가·나·다)
 *   §49의2⑤ — 신청기한 (상속 신고기한 만료 4개월 전 · 증여 70일 전)
 *   §49의2⑥ — 통지기한 (상속 신고기한 만료 1개월 전 · 증여 20일 전)
 *   ⚠️ ④는 «위원의 해임·해촉» 사유다 — 종전에 기한 근거로 잘못 인용했다
 *      (KoreanLaw MCP 재검증 2026-09-11, 상증령 MST 283637 시행 20260227).
 *   §49의2⑦ — 심의 고려사항 3종
 *   §49의2⑨ — 신용평가전문기관 의뢰 (수수료 납세자 부담)
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-evaluation-committee-section-54-6.plan.md PR-K-5
 */

import { EVALUATION_COMMITTEE_HOLIDAY_NOTE } from "@/lib/calc/evaluation-committee-deadline";

export interface EvaluationCommitteeFilingGuideCardProps {
  /** 상속·증여 분기 — 기한 안내 분기 표시 */
  taxKind?: "inheritance" | "gift";
}

// 상증령 §49의2⑤2호 가·나·다목 법문 (U-32). desc는 법문이 그 목에 붙인 범위만 적는다.
const ATTACHMENT_ITEMS: { no: string; title: string; desc?: string }[] = [
  {
    no: "가",
    title: "보충적 평가방법에 따른 주식평가액 및 그 평가 부속서류",
    desc: "상증령 §54①·④, §55, §56에 따라 평가한 비상장주식등의 평가액",
  },
  {
    no: "나",
    title: "보충적 평가방법에 따른 주식평가액이 불합리하다고 인정할 수 있는 근거자료",
  },
  {
    no: "다",
    title: "상증령 §54⑥ 각 호의 방법으로 평가한 평가액 및 그 평가 부속서류",
    desc: "§54⑥ 각 호의 어느 하나의 방법에 따라 평가한 비상장주식등의 평가액",
  },
];

// 상증령 §49의2⑦ 1~3호 법문 (U-32)
const REVIEW_CRITERIA = [
  "1. 상증법 §63에 따른 유가증권등의 평가방법을 준용하여 평가할 경우 예상되는 적정 평가가액",
  "2. 상증령 §54~§56에 따라 해당 비상장주식등을 평가할 경우의 적정성 여부",
  "3. 그 밖에 해당 법인의 업종·사업규모·자산상태 및 사회적인 인식 등을 고려할 때 적정하다고 인정되는 평가가액",
];

export function EvaluationCommitteeFilingGuideCard({
  taxKind = "inheritance",
}: EvaluationCommitteeFilingGuideCardProps) {
  const deadlineLabel =
    taxKind === "inheritance"
      ? "상속세 과세표준 신고기한 만료 4개월 전까지 신청 → 만료 1개월 전까지 서면 통지"
      : "증여세 과세표준 신고기한 만료 70일 전까지 신청 → 만료 20일 전까지 서면 통지";

  return (
    <div
      className="rounded-lg border border-sky-300 bg-sky-50/40 p-4 space-y-3 dark:bg-sky-950/40"
      data-testid="evaluation-committee-filing-guide-card"
    >
      <div className="flex items-center gap-2 pb-2 border-b border-sky-200">
        <span className="text-sky-700 text-base dark:text-sky-400">📋</span>
        <h4 className="text-sm font-bold text-sky-900 dark:text-sky-200">
          상증령 §49의2 평가심의위 신청 행정 안내
        </h4>
      </div>

      {/* §49의2⑤2호 첨부 자료 체크리스트 */}
      <section
        className="space-y-2"
        data-testid="evaluation-committee-attachments-checklist"
      >
        <p className="text-xs font-semibold text-sky-800 dark:text-sky-200">
          ① 첨부 자료 체크리스트 (상증령 §49의2⑤2호)
        </p>
        <ul className="space-y-1.5">
          {ATTACHMENT_ITEMS.map((item) => (
            <li
              key={item.no}
              className="rounded border border-sky-200 bg-white dark:bg-gray-900 p-2 text-xs"
              data-testid={`evaluation-committee-attachment-${item.no}`}
            >
              <div className="flex gap-1.5">
                <span className="flex h-4 w-4 items-center justify-center rounded bg-sky-700 text-micro font-bold text-white shrink-0">
                  ({item.no})
                </span>
                <div>
                  <p className="font-semibold text-sky-900 dark:text-sky-200">{item.title}</p>
                  {item.desc && (
                    <p className="text-sky-700 text-caption mt-0.5 dark:text-sky-300/80">{item.desc}</p>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* §49의2⑤(신청기한)·⑥(통지기한) 안내 */}
      <section
        className="rounded border border-sky-200 bg-white dark:bg-gray-900 p-2.5 text-xs space-y-1"
        data-testid="evaluation-committee-deadline-guide"
      >
        <p className="font-semibold text-sky-900 dark:text-sky-200">
          ② 신청기한 상증령 §49의2⑤ · 통지기한 상증령 §49의2⑥ ({taxKind === "inheritance" ? "상속세" : "증여세"})
        </p>
        <p className="text-sky-700 dark:text-sky-300">{deadlineLabel}</p>
        <p className="text-caption text-sky-700 dark:text-sky-300" data-testid="evaluation-committee-deadline-holiday-note">
          {EVALUATION_COMMITTEE_HOLIDAY_NOTE}
        </p>
      </section>

      {/* §49의2⑦ 심의 고려사항 */}
      <section
        className="rounded border border-sky-200 bg-white dark:bg-gray-900 p-2.5 text-xs space-y-1"
        data-testid="evaluation-committee-review-criteria"
      >
        <p className="font-semibold text-sky-900 dark:text-sky-200">③ 심의 고려사항 (상증령 §49의2⑦)</p>
        <ul className="space-y-0.5 text-sky-700 dark:text-sky-300">
          {REVIEW_CRITERIA.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </section>

      {/* §49의2⑨ 신용평가전문기관 의뢰 안내 */}
      <section
        className="rounded border border-amber-300 bg-amber-50 p-2.5 text-xs dark:bg-amber-950/40"
        data-testid="evaluation-committee-credit-rating-notice"
      >
        <p className="font-semibold text-amber-900 dark:text-amber-200">
          ④ 신용평가전문기관 의뢰 (상증령 §49의2⑨)
        </p>
        <p className="text-amber-800 mt-1 dark:text-amber-200">
          평가심의위가 신용평가전문기관에 평가를 의뢰하는 경우 <strong>평가수수료는 납세자 부담</strong>.
        </p>
      </section>
    </div>
  );
}
