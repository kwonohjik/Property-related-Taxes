/**
 * 가업이 둘 이상일 때의 사후관리 입력 — 기업별 공제분·특구, 위반 기업, 기업별 가업용자산 가액.
 * `app/calc/family-business-postmgmt/page.tsx`에서 분리.
 */
import { CurrencyInput, formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { PostMgmtBusinessRow } from "@/lib/calc/family-business-postmgmt-units";
import { familyBusinessUnitLabel } from "@/lib/tax-engine/credits/family-business-postmgmt-input";

export type PostMgmtUnitForm = PostMgmtBusinessRow & { totalValue: string; priorValue: string };

type Patch = (key: number, patch: Partial<PostMgmtUnitForm>) => void;

/** 「주 가업 · 30년 · 공제 …원」 — 상호는 링크에 싣지 않아 순번으로 부른다 */
const describeUnit = (u: PostMgmtUnitForm) =>
  `${familyBusinessUnitLabel(u.key)} · ${u.operatingYears}년 · 공제 ${formatKRW(u.deduction)}원`;

export function FamilyBusinessUnitsSummary({
  units,
  ofzVisible,
  onPatch,
}: {
  units: PostMgmtUnitForm[];
  ofzVisible: boolean;
  onPatch: Patch;
}) {
  return (
    <div data-testid="fb-postmgmt-units">
      <ToneCard tone="violet" title="가업별 공제액">
        <ul className="space-y-0.5 text-xs">
          {units.map((u) => (
            <li key={u.key}>{describeUnit(u)}</li>
          ))}
        </ul>
        <p className="mt-1 text-xs font-semibold">
          가업상속공제 적용액 합계 {formatKRW(units.reduce((sum, u) => sum + u.deduction, 0))}원
        </p>
        {ofzVisible && (
          <div className="mt-2 space-y-2">
            {units.map((u) => (
              <ToggleCard
                key={u.key}
                tone="emerald"
                data-testid={`fb-postmgmt-ofz-${u.key}`}
                checked={u.ofzExempt}
                onCheckedChange={(x) => onPatch(u.key, { ofzExempt: x })}
                title={`${familyBusinessUnitLabel(u.key)} — 기회발전특구 특례 (§15㉕)`}
                description="본사가 특구에 있거나 특구로 이전, 특구 안 상시 근무인원 연평균이 전체의 50% 이상. 대표이사 미종사는 면제, 업종 변경은 별표 업종만 면제."
              />
            ))}
          </div>
        )}
      </ToneCard>
    </div>
  );
}

export function ViolationBusinessPicker({
  index,
  units,
  value,
  onChange,
}: {
  index: number;
  units: PostMgmtUnitForm[];
  value: number | null;
  onChange: (key: number) => void;
}) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-gray-600 dark:text-gray-400">위반 기업</p>
      <RadioCardGroup<string>
        name={`violation-business-${index}`}
        layout="stack"
        tone="violet"
        value={value === null ? "" : String(value)}
        options={units.map((u) => ({ value: String(u.key), label: describeUnit(u) }))}
        onChange={(v) => onChange(Number(v))}
      />
    </div>
  );
}

/** 종전 부과분 — 기업마다 */
export function FamilyBusinessUnitPriorInputs({ units, onPatch }: { units: PostMgmtUnitForm[]; onPatch: Patch }) {
  return (
    <div className="space-y-2">
      {units.map((u) => (
        <CurrencyInput
          key={u.key}
          label={`${familyBusinessUnitLabel(u.key)} — 종전에 부과받은 처분 자산의 가액`}
          value={u.priorValue}
          onChange={(x) => onPatch(u.key, { priorValue: x })}
          hint="상속개시일 현재 가액. 부과받은 처분이 없는 기업은 비워 두세요."
        />
      ))}
    </div>
  );
}

/** 처분 비율의 분모(§15⑩1호) — 처분이 있는 기업만 */
export function FamilyBusinessUnitTotalFields({ units, onPatch }: { units: PostMgmtUnitForm[]; onPatch: Patch }) {
  return (
    <>
      {units.map((u) => (
        <CurrencyInput
          key={u.key}
          label={`${familyBusinessUnitLabel(u.key)} — 상속개시일 현재 가업용자산 가액`}
          value={u.totalValue}
          onChange={(x) => onPatch(u.key, { totalValue: x })}
          hint="그 기업의 상속개시일 현재 가액(상증령 §15⑨⑩). 법인은 사업무관자산을 뺀 사업용 고정자산"
        />
      ))}
    </>
  );
}
