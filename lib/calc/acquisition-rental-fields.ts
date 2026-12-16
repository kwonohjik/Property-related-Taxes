/**
 * 민간임대사업자 감면(지특법 §31·§31의3) — 조건부 입력 칸이 보이는가 (⑤ 카드와 ⑧ validate의 단일 술어)
 * (계획: docs/00-pm/acquisition-private-rental-31-3.plan.md §4·§7)
 *
 * 시점 게이트는 엔진 `resolveRentalRegime`, 경로·대상 구분은 `shared.ts`(엔진 `resolveRentalPath`)를 쓴다 — 여기서 재정의하지 않는다.
 * 취득일은 화면 입력으로 정한 §20 취득일(비면 엔진처럼 오늘).
 */
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import { rentalReductionPath } from "@/components/calc/acquisition/shared";
import { resolveRentalUnitKind } from "@/components/calc/acquisition/shared";
import type { FormState } from "@/components/calc/acquisition/shared";
import { resolveRentalRegime } from "@/lib/tax-engine/acquisition-private-rental-era";
import type { RentalRegime } from "@/lib/tax-engine/acquisition-private-rental-era";
import type { RentalReductionPath, RentalUnitKind } from "@/lib/tax-engine/types/acquisition-rental.types";
import { format } from "@/lib/tax-engine/utc-date";
import { localTodayAsUtc } from "@/lib/tax-engine/utc-date";

export interface RentalFieldFlags {
  path: RentalReductionPath | undefined;
  kind: "" | RentalUnitKind;
  regime: RentalRegime;
  /** 판정에 쓴 취득일 */
  acquisitionDate: string;
  /** 전용면적(㎡) — 미입력·0이면 undefined */
  area: number | undefined;
  /** 장기일반 + 아파트 + 2022.1.1. 이후 취득 + 분양 경로 */
  applyDate: boolean;
  /** 토지 경로(2022.1.1. 이후 취득) */
  permitDate: boolean;
  /** 분양 경로 + 2015.7.24. 전 취득 */
  tradeReportArea: boolean;
  /** 60㎡ 초과 85㎡ 이하 */
  longTerm20: boolean;
  /** 면제 경로(60㎡ 이하·임대형기숙사) + 2022.1.1. 이후 취득 — §177의2 1년 내 합산 */
  minTaxPrior: boolean;
}

export function rentalFieldFlags(form: FormState): RentalFieldFlags {
  const path = rentalReductionPath(form);
  const kind = resolveRentalUnitKind(form);
  const acquisitionDate = formAcquisitionDateAnyProperty(form) ?? format(localTodayAsUtc(), "yyyy-MM-dd");
  const regime = resolveRentalRegime(acquisitionDate);
  const parsed = parseFloat(form.areaSqm);
  const area = Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  const dormitory = kind === "dormitory";
  return {
    path, kind, regime, acquisitionDate, area,
    applyDate: regime.exclusionApplies && form.rentalRegistrationType === "long_general" && kind === "apartment" && path === "presale",
    permitDate: path === "land" && regime.landAllowed,
    tradeReportArea: path === "presale" && regime.housingTradeReportExcluded,
    longTerm20: !dormitory && area !== undefined && area > 60 && area <= 85,
    minTaxPrior: (dormitory || (area !== undefined && area <= 60)) && regime.minTaxApplies && regime.minTaxAggregation,
  };
}
