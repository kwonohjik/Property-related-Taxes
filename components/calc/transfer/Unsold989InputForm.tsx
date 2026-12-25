"use client";

/**
 * §98의9 수도권 밖 준공후미분양주택 — 주택수 제외 입력 폼
 *
 * 효과: 준공후미분양주택을 소유주택에서 제외하여 1세대1주택으로 보아 소법 §89①3호 적용
 *       (비과세·12억 안분·장기보유특별공제 표2). 중과 주택수 미반영(R-D)·종부세 ②는 별도 신청 안내.
 *
 * ① sky 취득 정보 ② sky 가액·면적 (CurrencyInput·DecimalInput) ③ rose 소재지·자격 (토글 3종)
 * + emerald 안내 (보유 요건 없음·종부세 별도 신청). 적격 판정은 엔진 단일 진실.
 */

import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { AssetReductionForm } from "@/lib/stores/calc-wizard-asset-reduction";
import { UNSOLD_98_9_CPT_APPLICATION } from "@/lib/tax-engine/legal-codes/transfer-house";
import { UNSOLD_98_9_PERIOD_LABEL } from "@/lib/tax-engine/transfer-reductions/unsold-98-9";

type Unsold989Form = Extract<AssetReductionForm, { type: "unsold_98_9" }>;

interface Props {
  value: Unsold989Form;
  onChange: (patch: Partial<Unsold989Form>) => void;
  /**
   * 명부 행 ⑥에서 쓸 때(판정 메뉴·계산기) — 취득일·취득가액·전용면적은 **행 값**이고, 수도권 여부는 행
   * 법정동코드로 판정한다(`nonCapital`, 코드가 없으면 `null` → 확인 토글로 받는다).
   * 주면 그 칸들을 입력으로 받지 않고 읽기 전용으로 보여 준다(두 벌 입력 금지).
   */
  rowFacts?: { acquisitionDate: string; acquisitionPrice: string; exclusiveArea: string; nonCapital: boolean | null };
}

/** 행 값 읽기 전용 표시 — 비어 있으면 어디서 채우는지 알린다. */
function RowFact({ value, suffix, testId }: { value: string; suffix?: string; testId: string }) {
  return (
    <p className="text-sm" data-testid={testId}>
      {value ? `${value}${suffix ?? ""}` : "—"}{" "}
      <span className="text-caption text-muted-foreground">
        {value ? "(이 주택의 기본 정보)" : "— 이 주택의 기본 정보에서 입력하세요"}
      </span>
    </p>
  );
}

export function Unsold989InputForm({ value, onChange, rowFacts }: Props) {
  return (
    <div className="mt-2 ml-4 space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <LawArticleModal legalBasis="조세특례제한법 §98의9①" label="§98의9① 준공후미분양 주택수 제외" />
        <LawArticleModal legalBasis="조세특례제한법 시행령 §98의8" label="조특령 §98의8" />
      </div>

      {/* ① 취득 정보 */}
      <ToneCard tone="sky" sectionNum="①" title="준공후미분양주택 취득 정보">
        <div>
          <label className="mb-1 block text-xs font-medium">준공후미분양주택 취득일</label>
          {rowFacts ? (
            <RowFact value={rowFacts.acquisitionDate} testId="unsold989-row-acq-date" />
          ) : (
            <DateInput
              value={value.unsoldHouseAcquisitionDate}
              onChange={(v) => onChange({ unsoldHouseAcquisitionDate: v })}
            />
          )}
          <p className="mt-1 text-micro text-muted-foreground">
            취득기간 {UNSOLD_98_9_PERIOD_LABEL} — 종전주택(양도 주택)을 먼저 취득한 후 취득하고,
            취득한 후에 종전주택을 양도해야 합니다 (§98의9①)
          </p>
        </div>
      </ToneCard>

      {/* ② 가액·면적 요건 */}
      <ToneCard tone="sky" sectionNum="②" title="가액·면적 요건">
        <div>
          <label className="mb-1 block text-xs font-medium">취득가액</label>
          {rowFacts ? (
            <RowFact
              value={rowFacts.acquisitionPrice ? parseAmount(rowFacts.acquisitionPrice).toLocaleString("ko-KR") : ""}
              testId="unsold989-row-price"
            />
          ) : (
            <CurrencyInput
              label=""
              value={value.unsoldHouseAcquisitionPrice}
              onChange={(v) => onChange({ unsoldHouseAcquisitionPrice: v })}
            />
          )}
          <p className="mt-1 text-micro text-muted-foreground">
            실제 취득가액 — 6억 이하, 2026.2.27. 이후 취득분은 7억 이하 (조특령 §98의8①2호. 기준시가 아님)
          </p>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">전용면적</label>
          {rowFacts ? (
            <RowFact value={rowFacts.exclusiveArea} suffix="㎡" testId="unsold989-row-area" />
          ) : (
            <DecimalInput
              value={value.unsoldHouseExclusiveArea}
              onChange={(v) => onChange({ unsoldHouseExclusiveArea: v })}
              unit="㎡"
            />
          )}
          <p className="mt-1 text-micro text-muted-foreground">
            전용면적 85㎡ 이하 (조특령 §98의8①1호)
          </p>
        </div>
      </ToneCard>

      {/* ③ 소재지·자격 */}
      <ToneCard tone="rose" sectionNum="③" title="소재지·자격 요건">
        {rowFacts && rowFacts.nonCapital !== null ? (
          // 조특법 §2①9호 「수도권」= 수도권정비계획법 §2제1호(서울·인천·경기) — 행 주소의 법정동코드로 판정
          <p className="text-xs" data-testid="unsold989-row-region">
            {rowFacts.nonCapital ? "수도권 밖 소재 — 충족" : "수도권(서울·인천·경기) 소재 — 미충족"}{" "}
            <span className="text-caption text-muted-foreground">(주소로 자동 판정 · 조특법 §98의9①1호)</span>
          </p>
        ) : (
          <ToggleCard
            checked={value.isNonCapitalRegion}
            onCheckedChange={(v) => onChange({ isNonCapitalRegion: v })}
            title="수도권 밖 소재"
            description="조특법 §98의9①1호"
            tone="rose"
          />
        )}
        <ToggleCard
          checked={value.wasOneHouseholdAtAcquisition}
          onCheckedChange={(v) => onChange({ wasOneHouseholdAtAcquisition: v })}
          title="취득 당시 1세대 1주택"
          description="조특법 §98의9① 본문"
          tone="violet"
        />
        <ToggleCard
          checked={value.meetsSellerAndContractRequirement}
          onCheckedChange={(v) => onChange({ meetsSellerAndContractRequirement: v })}
          title="양도자 자격·최초계약·선착순 확인"
          description="사업주체·분양사업자·시공자로부터 최초 매매계약 + 사용검사 후 선착순 공급분 + 시장·군수·구청장 확인 날인 매매계약서 보유 (조특령 §98의8①3~5호·②)"
          tone="rose"
        />
      </ToneCard>

      {/* emerald 안내 */}
      <div className="rounded-lg border border-emerald-200 bg-emerald-100/60 p-3 space-y-1 dark:bg-emerald-900/40">
        <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">안내 (참고용, 저장 안 됨)</p>
        <p className="text-micro text-emerald-700 dark:text-emerald-300">
          ※ 준공후미분양주택의 의무 보유기간·추징 규정은 없습니다. 적격 여부·1세대1주택 판정은
          계산 시 자동으로 수행하며, 다주택 중과 주택 수에는 반영되지 않습니다.
        </p>
        <p className="text-micro text-emerald-700 dark:text-emerald-300">
          ※ 종합부동산세 1세대 1주택자 특례(§98의9②)는 본 계산기에 반영되지 않습니다 — 해당 연도
          9월 16일부터 9월 30일까지 관할 세무서장에게 별도 신청 ({UNSOLD_98_9_CPT_APPLICATION.PERIOD}) · 최초 신청 연도의
          다음 연도부터는 신청 내용에 변동이 없으면 신청 생략 가능 ({UNSOLD_98_9_CPT_APPLICATION.DOCS_AND_PROVISO} 단서)
        </p>
      </div>
    </div>
  );
}
