"use client";

/**
 * DebtItemEditor — 채무·공과·장례비 1건 편집 폼 (테이블 행 클릭 시 Dialog 모달 내용물)
 *
 * debt-item-table-view.plan.md §5.
 * 기존 DebtAllocationInput 항목 카드 body(이름·금액·봉안 토글·§22 토글·Table C·협의분할)에서
 * 카테고리 칩 헤더·카드 외곽을 벗긴 것. 입력 위젯 변경 0 — 위치만 카드→모달.
 *
 * 카테고리 칩은 DialogTitle("{라벨} 편집")과 중복되므로 미렌더(자산 탭 hideTitle 동형).
 * 삭제는 모달 푸터에서 처리하므로 본 컴포넌트는 onRemove를 받지 않는다.
 */

import type {
  DebtItem,
  Heir,
  PublicChargeCode,
  PersonalDebtKind,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { DateInput } from "@/components/ui/date-input";
import { UTILITY_TYPE_CODE_LABEL } from "@/lib/calc/deduction-besshi-data";
import { PERSONAL_DEBT_KIND_LABEL } from "@/lib/calc/deduction-besshi-data";
import { HeirAllocationInput } from "./HeirAllocationInput";

export interface DebtItemEditorProps {
  item: DebtItem;
  heirs: Heir[];
  onUpdate: (patch: Partial<DebtItem>) => void;
  /** 피상속인이 비거주자 — 국내사업장 장부채무(§14②3호) 칸을 보인다 */
  nonResident?: boolean;
  /** 부담할 사람을 비웠을 때의 안내 — 비우면 법정상속분 문구 */
  unassignedHint?: string;
}

export function DebtItemEditor({ item, heirs, onUpdate, nonResident = false, unassignedHint }: DebtItemEditorProps) {
  const isDebt = item.category === "financial" || item.category === "personal";
  const nameLabel = isDebt ? "채권자 성명(상호)" : "채권자·내용";

  return (
    <div className="space-y-3" data-testid="debt-edit-body">
      {/* 채권자(채무 — 부표 3 ③) 또는 내용 + 금액 */}
      <div className="flex items-end gap-2">
        <label className="block flex-1 space-y-1">
          {/* 채무의 이름 칸은 부표 3에 상호로 찍힌다 — 값이 있어도 칸의 뜻이 보이게 라벨을 둔다 */}
          {isDebt && (
            <span className="block text-caption font-medium text-slate-600 dark:text-slate-400">
              {nameLabel} (부표 3 ③)
            </span>
          )}
          <input
            type="text"
            placeholder={nameLabel}
            aria-label={nameLabel}
            value={item.name}
            onChange={(e) => onUpdate({ name: e.target.value })}
            className="w-full px-2 py-1 text-sm rounded border border-border bg-background"
          />
        </label>
        <div className="w-36">
          <CurrencyInput
            label=""
            value={item.amount > 0 ? String(item.amount) : ""}
            onChange={(v) => onUpdate({ amount: parseAmount(v) })}
            placeholder="금액"
            hideUnit
          />
        </div>
      </div>

      {/* 부표 3 ① 채무종류 — 금융채무는 구분이 곧 종류라 칸이 없다 */}
      {item.category === "personal" && (
        <div className="space-y-1">
          <label className="block space-y-1">
            <span className="block text-caption font-medium text-slate-600 dark:text-slate-400">
              채무 종류 (부표 3 ①)
            </span>
            <select
              data-testid="debt-kind"
              value={item.debtKind ?? ""}
              onChange={(e) => {
                const debtKind = (e.target.value || undefined) as PersonalDebtKind | undefined;
                onUpdate({ debtKind, debtKindText: debtKind === "other" ? item.debtKindText : undefined });
              }}
              className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm"
            >
              <option value="">선택 안 함</option>
              {Object.entries(PERSONAL_DEBT_KIND_LABEL).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          {item.debtKind === "other" && (
            <input
              type="text"
              data-testid="debt-kind-text"
              aria-label="채무 종류 직접 입력"
              placeholder="채무 종류 직접 입력"
              value={item.debtKindText ?? ""}
              onChange={(e) => onUpdate({ debtKindText: e.target.value || undefined })}
              className="w-full px-2 py-1 text-sm rounded border border-border bg-background"
            />
          )}
          <span className="block text-caption text-muted-foreground">
            고르지 않거나 기타의 글이 없으면 부표 3의 ① 칸을 비워 둡니다. 세액에는 영향이 없습니다.
          </span>
        </div>
      )}

      {/* 부표 3 ⑧ 공과금종류코드 — 명칭으로 추정하지 않고 고른 값만 싣는다 */}
      {item.category === "tax" && (
        <label className="block space-y-1">
          <span className="block text-caption font-medium text-slate-600 dark:text-slate-400">
            공과금 종류 (부표 3 ⑧ 코드)
          </span>
          <select
            data-testid="debt-public-charge-code"
            value={item.publicChargeCode ?? ""}
            onChange={(e) =>
              onUpdate({ publicChargeCode: (e.target.value || undefined) as PublicChargeCode | undefined })
            }
            className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm"
          >
            <option value="">선택 안 함</option>
            {UTILITY_TYPE_CODE_LABEL.map(({ code, label }) => (
              <option key={code} value={code}>{`${code} ${label}`}</option>
            ))}
          </select>
          <span className="block text-caption text-muted-foreground">
            고르지 않으면 부표 3의 ⑧ 칸을 비워 둡니다. 세액에는 영향이 없습니다.
          </span>
        </label>
      )}

      {/* 사적채무 증명 요건 — 빼는 요건(§14④·상증령 §10①2호)과 산입 요건(§15②·상증령 §11③)이 같은 서류 기준이라
          증명되지 않은 채무를 입력하지 않는 것이 「빼지 않고 산입」과 세액상 같다 → 별도 입력 칸 없이 안내만 둔다. */}
      {item.category === "personal" && (
        <ToneCard tone="amber">
          <p className="text-caption" data-testid="debt-personal-15-2-notice">
            채무부담계약서·채권자확인서·담보설정·이자지급 증빙 등으로 상속인이 실제로 부담하는 사실이
            확인되는 채무만 입력합니다(상증법 §14④·상증령 §10①2호). 확인되지 않는 채무는 상속재산 가액에서
            빼지 않고 상속세 과세가액에 산입합니다(상증법 §15②·상증령 §11③).
          </p>
        </ToneCard>
      )}

      {/* 비거주자 — §14②3호에 해당하는 채무만 뺀다. 공과금 항목은 그대로 빼므로 칸이 없다 */}
      {nonResident && (item.category === "financial" || item.category === "personal") && (
        <ToggleCard
          lawLinks="상증법"
          tone="violet"
          size="sm"
          title="국내사업장 장부의 사업상 채무 §14②3호"
          description="사망 당시 국내에 사업장이 있고, 그 사업장에 갖춰 두고 기록한 장부로 확인되는 사업상 채무만 켭니다. 켜지 않은 채무는 빼지 않습니다. 자산 카드에서 담보채무로 뺀 채무는 다시 넣지 마세요."
          checked={!!item.isDomesticBusinessDebt}
          onCheckedChange={(v) => onUpdate({ isDomesticBusinessDebt: v })}
        />
      )}

      {/* 장례비 봉안 토글 — native checkbox 금지, ToggleCard 강제 */}
      {item.category === "funeral" && (
        <ToggleCard
          lawLinks="상증법"
          tone="emerald"
          size="sm"
          title="봉안시설 사용료"
          description="ON 시 한도 500만 / OFF 시 식대 한도 1,000만"
          checked={!!item.isBongan}
          onCheckedChange={(v) => onUpdate({ isBongan: v })}
        />
      )}

      {/* §22 순금융재산 차감 채무 — financial 카테고리만 활성 (상증령 §19④) */}
      <div className="flex flex-wrap gap-1.5">
        <LawArticleModal legalBasis="상증법 §22" label="§22 금융재산공제" />
        <LawArticleModal legalBasis="상증령 §19" label="상증령 §19 금융재산·채무" />
      </div>
      {/* O-1: §22·§19 링크는 위 전용 행에서 제공 → lawLinks 미적용(중복 방지) */}
      <ToggleCard
        tone="rose"
        size="sm"
        title="§22 순금융재산 차감 채무"
        description={
          item.category === "financial"
            ? "§10① 1호 입증된 금융회사등 채무 (상증령 §19④). 물납을 신청하면 한도에서 금융재산을 줄이는 데도 씁니다(상증령 §73①2호)."
            : "§19④ — 금융회사등 채무만 §22 차감 대상. 사적채무·공과금·장례비는 제외"
        }
        checked={
          item.category === "financial" &&
          (item.isFinancialDebtForDeduction ?? true)
        }
        onCheckedChange={(v) => onUpdate({ isFinancialDebtForDeduction: v })}
        disabled={item.category !== "financial"}
      />

      {/* 상속개시자료 요약 4표 — Table C 채권자/비고 (2026-05-28) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/20 p-2">
        <div>
          <label className="block text-caption font-medium text-slate-600 dark:text-slate-400 mb-1">
            채권자 주소 (요약표 C)
          </label>
          <input
            type="text"
            value={item.creditorAddress ?? ""}
            onChange={(e) =>
              onUpdate({ creditorAddress: e.target.value || undefined })
            }
            placeholder="예: 강남구 역삼동"
            className="w-full px-2 py-1 text-sm rounded border border-border bg-background"
          />
        </div>
        <div>
          <label className="block text-caption font-medium text-slate-600 dark:text-slate-400 mb-1">
            채무 발생일 (요약표 C 비고)
          </label>
          <DateInput
            value={item.incurredDate ?? ""}
            onChange={(v) => onUpdate({ incurredDate: v || undefined })}
          />
        </div>
      </div>

      {/* 협의분할 */}
      <HeirAllocationInput
        allocations={item.heirAllocations}
        expectedTotal={item.amount}
        heirs={heirs}
        onChange={(allocs) => onUpdate({ heirAllocations: allocs })}
        emptyNotice={unassignedHint}
      />
    </div>
  );
}
