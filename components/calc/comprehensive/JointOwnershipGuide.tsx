"use client";

/**
 * 부부 공동명의 1주택자 특례(법 §10의2) 토글 안 — 입력·요건·신청 안내 (집행기준 10의2-5의2-1).
 *
 * 세액 계산을 바꾸지 않는다. 엔진은 입력 공시가격·지분율·생년월일·취득일 그대로 계산하므로
 * 지분율(배우자 지분 합산)·납세의무자(생년월일·취득일 기준 사람)를 바르게 넣도록 돕는다.
 *
 * 법령 (KoreanLaw 실독 2026-12-16 — 시행령 §5의2):
 * - ③ 납세의무자: 2026년분부터 「합의로 정한 사람」, 2025년분까지 「지분율이 높은 사람(같으면 합의)」
 *   (대통령령 제36132호 2026.2.27. 부칙 제6조) — 연도 분기는 엔진 경고와 같은 `jointOwnershipTaxpayerLabel`.
 * - ② 부부 모두 「소득세법」상 거주자 · 단서: 공동명의 1주택자의 배우자가 다른 주택 부속토지 소유 시 제외.
 * - ⑤ 신청 다음 연도부터는 변경사항이 있을 때만 변경신청 · ⑥⑦ 배우자 지분 합산.
 * - §8④2~4호 병용: 각 주택의 공동명의 1주택자가 같은 사람이어야 함 — 국세청 해석(법령 본문 아님).
 */
import { section8Ref } from "@/lib/tax-engine/comprehensive-section8-number";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { COMPREHENSIVE } from "@/lib/tax-engine/legal-codes/comprehensive";
import {
  JOINT_TAXPAYER_BY_AGREEMENT_FROM_YEAR,
  jointOwnershipTaxpayerLabel,
} from "@/lib/tax-engine/comprehensive-joint-ownership";

export function JointOwnershipGuide({ assessmentYear }: { assessmentYear: number }) {
  return (
    <div data-testid="comprehensive-joint-ownership-guide">
      <ToneCard
        tone="sky"
        bodyClassName="space-y-1 text-xs"
        titleExtra={<LawArticleModal legalBasis={COMPREHENSIVE.JOINT_OWNERSHIP_DECREE} label="시행령 §5의2" />}
        title="부부 공동명의 특례 입력 안내"
      >
        <p>
          <span className="font-semibold">주택 공시가격·지분율:</span> 배우자 지분을 합산한{" "}
          <span className="font-semibold">전체 금액</span>으로 계산합니다. 부부 둘만 소유한 주택이면 지분율을
          100으로 두세요 (시행령 §5의2⑥⑦).
        </p>
        <p data-testid="comprehensive-joint-ownership-taxpayer">
          <span className="font-semibold">납세의무자:</span> {jointOwnershipTaxpayerLabel(assessmentYear)}입니다
          (시행령 §5의2③
          {assessmentYear >= JOINT_TAXPAYER_BY_AGREEMENT_FROM_YEAR
            ? " — 2026.2.27. 개정, 2026년분부터"
            : " — 2026년분부터는 지분율과 무관하게 합의로 정함"}
          ). 아래 생년월일·최초 취득일은 이 사람 기준으로 넣으세요.
        </p>
        <p>
          <span className="font-semibold">요건:</span> 부부 모두 「소득세법」상 거주자여야 합니다 (시행령 §5의2②).
          공동명의 1주택자의 배우자가 다른 주택의 부속토지를 소유하면 특례 대상에서 제외됩니다 (같은 항 단서).
        </p>
        <p>
          <span className="font-semibold">신청:</span> 해당 연도 9월 16일 ~ 30일. 최초 신청 뒤 변동이 없으면 다음
          연도부터 다시 신청하지 않아도 계속 적용되며, 변동이 있으면 같은 기간에 변경신청합니다 (시행령 §5의2⑤).
        </p>
        <p>
          <span className="font-semibold">일시적 2주택·상속주택·지방 저가주택({section8Ref(assessmentYear, "④")})과 함께 적용:</span> 각 주택의
          공동명의 1주택자(납세의무자)가 같은 사람이어야 합니다 (국세청 해석 법규과-1091, 2023.4.27. ·
          부동산납세과-2128, 2025.12.11.).
        </p>
      </ToneCard>
    </div>
  );
}
