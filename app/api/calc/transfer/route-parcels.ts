/** ⑭ 다필지 — 단건·주 자산과 함께 양도 자산이 같이 쓰는 엔진 입력 변환(계획서 docs/00-pm/companion-multi-parcel-support.plan.md). */
import type { z } from "zod";
import type { parcelSchema } from "@/lib/api/transfer-tax-schema-parcel";
import { toDate } from "@/lib/api/date-coerce";
import { toOptionalDate } from "@/lib/api/date-coerce";

/** 필지 문자열 날짜 → Date. */
export function toEngineParcels(parcels: readonly z.infer<typeof parcelSchema>[] | undefined) {
  return parcels?.map((p) => ({
    ...p,
    acquisitionDate: toDate(p.acquisitionDate, "parcels.acquisitionDate"),
    replottingConfirmDate: toOptionalDate(p.replottingConfirmDate),
  }));
}
