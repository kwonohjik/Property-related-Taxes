/**
 * 토지수용 등 대체취득 감면(지특법 §73) — 조건부 입력 칸이 보이는가 (⑤ 카드 · ④ 변환 · ⑧ validate의 단일 술어)
 * (계획: docs/00-pm/acquisition-replacement-73.plan.md §4·§7)
 *
 * 카드 노출은 `shared.ts` `isReplacementReductionVisible`(엔진 `REPLACEMENT_CAUSES`), 시점 게이트는 엔진
 * `resolveReplacementEra`를 쓴다 — 여기서 재정의하지 않는다. 취득일은 화면 입력으로 정한 §20 취득일(비면 엔진처럼 오늘).
 * 엔진이 「…입력 필요」로 불성립 처리하는 칸은 모두 이 플래그가 켜진 칸이다 — ⑧이 같은 플래그로 막는다.
 */
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import { isReplacementReductionVisible } from "@/components/calc/acquisition/shared";
import type { FormState } from "@/components/calc/acquisition/shared";
import { resolveReplacementEra } from "@/lib/tax-engine/acquisition-replacement-era";
import type { ReplacementRegime } from "@/lib/tax-engine/acquisition-replacement-era";
import { format } from "@/lib/tax-engine/utc-date";
import { localTodayAsUtc } from "@/lib/tax-engine/utc-date";

export interface ReplacementFieldFlags {
  visible: boolean;
  /** §73③ 환매권 행사 매수 — 대체취득 칸은 모두 숨는다(전액 면제) */
  repurchase: boolean;
  /** §73① 대체취득 칸 노출 */
  replacement: boolean;
  /** 신축 — 계약일 칸이 「건축허가일」 */
  newConstruction: boolean;
  /** 건축 중인 주택 분양 선택지 — 주택 매매만 */
  presaleChoice: boolean;
  presale: boolean;
  farm: boolean;
  /** 연접 시·도·그 밖 지역 — 지정지역 소재 질문 */
  designatedAsk: boolean;
  /** 농지 — 자경농민 요건(2년) 토글 */
  selfFarmer: boolean;
  regime: ReplacementRegime;
  /** 판정에 쓴 취득일 */
  acquisitionDate: string;
  /** 2018.12.31. 이전 취득 — 입증 취득 여부 질문 */
  askPriceProven: boolean;
  /** 입증 취득 아님 — 종전 시가표준액(카드) + 새 시가표준액(1단계 물건 상세) */
  askStandardValues: boolean;
}

export const replacementToday = () => format(localTodayAsUtc(), "yyyy-MM-dd");

/** `acquisitionDate`를 넘기면 그 날짜로 판정한다 — ④가 body 조립 도중 부를 때(폼 body를 다시 만들면 순환) */
export function replacementFieldFlags(form: FormState, acquisitionDate?: string): ReplacementFieldFlags {
  const date = acquisitionDate ?? formAcquisitionDateAnyProperty(form) ?? replacementToday();
  const regime = resolveReplacementEra(date);
  const visible = isReplacementReductionVisible(form);
  const repurchase = visible && form.replacementPath === "repurchase";
  const replacement = visible && form.replacementPath === "replacement";
  const presaleChoice = form.propertyType === "housing" && form.acquisitionCause === "purchase";
  const askPriceProven = replacement && regime.askPriceProven;
  return {
    visible, repurchase, replacement, regime, acquisitionDate: date, askPriceProven,
    newConstruction: form.acquisitionCause === "new_construction",
    presaleChoice,
    presale: replacement && presaleChoice && form.replacementIsPresale,
    farm: form.propertyType === "land_farmland",
    designatedAsk: replacement && (form.replacementRegion === "adjacent_sido" || form.replacementRegion === "other"),
    selfFarmer: replacement && form.propertyType === "land_farmland",
    askStandardValues: askPriceProven && form.replacementPriceProven === "no",
  };
}
