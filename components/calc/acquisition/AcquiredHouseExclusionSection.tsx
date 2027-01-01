"use client";

/**
 * 취득세 Step2 — 취득하는 주택 자체가 시행령 §28의2 2~16·18·19호(「중과세 대상으로 보지 않는」 주택)에
 * 해당하는지 고르는 칸. 선택지·요건 문구는 엔진 표(`acquired-house-exclusion.ts`)를 그대로 쓴다.
 * 유상거래·부담부증여에서만 보인다 — ④도 같은 술어(`isAcquiredHouseExclusionCause`)로만 보낸다.
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import {
  ACQUIRED_HOUSE_EXCLUSION_CLAUSES,
  ACQUIRED_HOUSE_EXCLUSION_CODES,
  isAcquiredHouseExclusionCause,
  type AcquiredHouseExclusionCode,
} from "@/lib/tax-engine/acquisition-surcharge/acquired-house-exclusion";
import { selectCls, type FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  sectionNum: number;
}

export function AcquiredHouseExclusionSection({ form, set, sectionNum }: Props) {
  if (!isAcquiredHouseExclusionCause(form.acquisitionCause)) return null;
  const selected = form.acquiredHouseExclusion ? ACQUIRED_HOUSE_EXCLUSION_CLAUSES[form.acquiredHouseExclusion] : undefined;
  return (
    <ToneCard
      tone="violet"
      sectionNum={sectionNum}
      title="중과 제외 주택 (시행령 §28의2)"
      bodyClassName="space-y-2"
      titleExtra={
        <TaxHelp
          title="주택 유상거래 중과의 예외 (시행령 §28의2)"
          summary="취득하는 주택이 열거된 호에 해당하면 법인 12%·다주택 8/12% 중과 대신 기본세율을 적용합니다."
          details={`## 적용 범위
- 「법 제13조의2제1항을 적용할 때」의 예외 — **주택 유상거래 중과(법인 12%·2~4주택 8/12%)만** 빠집니다.
- 고급주택(§13⑤) 중과와 증여 중과(§13의2②)는 그대로입니다.
- 시가표준액 1억원(수도권 외 2억원) 이하 주택(1호)은 1단계의 전체 주택 시가표준액으로, 수도권 외 미분양 아파트(17호)는 위 한시 특례 칸으로 판정합니다.

## 요건
- 대부분 **취득자 신분과 취득 목적**이 요건입니다(공공주택사업자, 임대사업자, 금융기관 등). 선택한 호의 요건을 갖췄는지 확인하세요.
- 호마다 생긴 날이 달라 그 전에 취득한 주택에는 적용하지 않습니다.
- 정해진 기간 안에 그 용도에 쓰지 않거나 처분하지 않으면 중과 제외에서 빠집니다(각 호 단서) — 결과 화면에 안내합니다.`}
          legalBasis="지방세법시행령 제28조의2"
        />
      }
    >
      <select
        className={selectCls}
        aria-label="중과 제외 주택 호"
        value={form.acquiredHouseExclusion}
        onChange={(e) => set("acquiredHouseExclusion", e.target.value as AcquiredHouseExclusionCode | "")}
      >
        <option value="">해당 없음</option>
        {ACQUIRED_HOUSE_EXCLUSION_CODES.map((code) => {
          const c = ACQUIRED_HOUSE_EXCLUSION_CLAUSES[code];
          return (
            <option key={code} value={code}>
              {c.ho} — {c.label}
            </option>
          );
        })}
      </select>
      {selected && (
        <p className="text-xs text-muted-foreground" data-testid="acquired-house-exclusion-requirement">
          요건: {selected.requirement}
          {selected.until ? ` · ${selected.from.replace(/-/g, ".")}.~${selected.until.replace(/-/g, ".")}. 취득분` : ""}
        </p>
      )}
    </ToneCard>
  );
}
