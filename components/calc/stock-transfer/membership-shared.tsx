"use client";

/** 회원권(시설물이용권) 입력 블록 공용 조각 — 시가표준액이 없을 때의 산식 안내와 추계 방식 선택지 */
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { STOCK_FACILITY_RIGHT } from "@/lib/tax-engine/legal-codes/stock-facility-right";

export type FacilityMethod = "actual" | "sale_case" | "appraisal" | "estimated";

export const FACILITY_METHOD_OPTIONS: Array<{ value: FacilityMethod; label: string; description: string }> = [
  { value: "actual", label: "실지거래가액", description: "계약서 등으로 취득가액을 확인한 경우" },
  { value: "sale_case", label: "매매사례가액", description: "취득일 전후 3개월 이내 같은 종류 회원권의 매매사례" },
  { value: "appraisal", label: "감정가액", description: "취득일 전후 3개월 이내 감정평가액" },
  { value: "estimated", label: "환산취득가액", description: "양도가액에 취득 당시 시가표준액을 곱하고 양도 당시 시가표준액으로 나눈 값" },
];

/** 화면의 4개 방식 ↔ 폼 필드 2개(산정 방식 + 추계 종류) */
export function facilityMethodOf(mode: string, basis: string): FacilityMethod {
  if (mode === "sale_case") return basis === "appraisal" ? "appraisal" : "sale_case";
  return mode === "estimated" ? "estimated" : "actual";
}

export function facilityMethodFields(method: FacilityMethod): {
  mode: "actual" | "sale_case" | "estimated";
  basis?: "sale_case" | "appraisal";
} {
  if (method === "sale_case" || method === "appraisal") return { mode: "sale_case", basis: method };
  return { mode: method };
}

/** 취득 당시 시가표준액을 확인할 수 없을 때 — 산정한 값을 직접 입력한다(자동 계산 없음) */
export function MissingStdPriceHint({ acquisitionDate }: { acquisitionDate: string }) {
  const before2009 = acquisitionDate !== "" && acquisitionDate < "2009-02-04";
  return (
    <CollapsibleHintCard tone="amber" summary="취득 당시 시가표준액이 없으면 — 아래 산식으로 구한 값을 입력하세요">
      <ul className="list-disc space-y-1 pl-4 leading-relaxed">
        <li>
          최초 고시 전에 취득한 경우: 최초로 고시한 시가표준액 ×{" "}
          <Frac top="취득한 달의 생산자물가지수" bottom="최초 고시한 달의 생산자물가지수" /> ({STOCK_FACILITY_RIGHT.STANDARD_VALUE_SUBSTITUTE} 1호)
        </li>
        <li>
          취득·양도 당시 시가표준액이 모두 없는 경우: 분양가 ×{" "}
          <Frac top="취득(양도)한 달의 생산자물가지수" bottom="분양한 달의 생산자물가지수" /> ({STOCK_FACILITY_RIGHT.STANDARD_VALUE_SUBSTITUTE} 2호)
        </li>
        {before2009 && (
          <>
            <li>
              2009.2.4. 전에 취득한 골프회원권: 2009.2.4. 당시 시가표준액 ×{" "}
              <Frac top="취득 당시 국세청장 고시가액" bottom="2009.2.4. 당시 국세청장 고시가액" /> ({STOCK_FACILITY_RIGHT.ADDENDUM_PRE_2009})
            </li>
            <li>
              2009.2.4. 전에 취득한 그 밖의 회원권과 취득 당시 국세청장 고시가액이 없던 골프회원권은 같은 부칙이 정한
              생산자물가지수 산식을 따릅니다.
            </li>
          </>
        )}
      </ul>
    </CollapsibleHintCard>
  );
}
