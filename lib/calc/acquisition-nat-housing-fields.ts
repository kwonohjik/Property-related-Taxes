/**
 * 농특세 서민주택 판정(농어촌특별세법 시행령 §4⑤) — 카드·조건부 입력 칸이 보이는가 (⑤ 카드 · ④ 변환 · ⑧ validate의 단일 술어)
 * (계획: docs/00-pm/acquisition-seomin-land-ratio.plan.md §7.2 · §15 결정)
 *
 * 질문 노출 술어는 엔진 `natHousingQuestionFlags`(single-source-engine-helper)를 그대로 읽는다 — 한도(85/100㎡)·원시취득 판정을 여기서 다시 정하지 않는다.
 * 판정 면적은 엔진 `resolveNationalHousingScaleArea` 해석 면적이다(§16 증축 카드가 켜지면 기존 연면적 + §16 카드의 새로 증축한 연면적 · R-5 · §15 Q10) — ④가 싣는 값과 같은 입력을 넣는다.
 * 숨은 칸의 남은 값은 ④ body에 싣지 않고 ⑧도 막지 않는다(3중 패턴 · useEffect 미러링 금지).
 * 날짜 인자: ④가 body 조립 도중 부를 때는 `acquisitionDate`를 넘겨 폼 body 재조립 순환을 피한다.
 */
import { isFamilyBurdenedGiftWhole } from "@/lib/tax-engine/acquisition-burdened-family";
import { burdenedGiftWholeSpecialRate } from "@/lib/tax-engine/acquisition-burdened-special-rate";
import { resolveNationalHousingScaleArea } from "@/lib/tax-engine/acquisition-rural-vacant-reduction";
import {
  isNatHousingKind,
  natHousingNonScaleVisible,
  natHousingQuestionFlags,
  type NatHousingKind,
  type NatHousingQuestionFlags,
} from "@/lib/tax-engine/acquisition-nat-housing-scope";
import { formFamilySale } from "@/lib/calc/acquisition-family-sale-fields";
import { ruralHousingFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { parseAmount } from "@/lib/calc/number-parse";
import type { FormState } from "@/components/calc/acquisition/shared";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

export interface NatHousingFieldFlags extends NatHousingQuestionFlags {
  /** 선택된 유형 — 열거 값이 아니면 undefined(미선택과 같다) */
  kind: NatHousingKind | undefined;
  /** 엔진이 판정에 읽는 해석 면적(㎡) — 1단계 면적(§16 증축이면 기존 연면적 합산) */
  scaleAreaSqm: number | undefined;
  /** 서민주택이 아닌 부분 과세표준 칸 노출 */
  nonScaleBase: boolean;
  /** 부담부증여(유상·무상 분리 계산) — 금액 2칸. 배우자·직계존비속 간은 채무 상환능력을 증명하지 않으면 전부 증여라 1칸(R-10) · 이혼 재산분할도 나누지 않아 1칸. 일부만 유상인 배우자·직계존비속 매매(§7⑪)도 2칸 */
  burdenedTwo: boolean;
}

const posFloat = (s: string): number | undefined => {
  const n = parseFloat(s);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export function natHousingFieldFlags(form: FormState, acquisitionDate?: string): NatHousingFieldFlags {
  const area = posFloat(form.areaSqm);
  // ④가 싣는 입력과 같다 — §16 카드가 켜진 증축만 기존 연면적을 합산(`ruralHousingFlags(...).on`·`.existingArea`)
  const rh = ruralHousingFlags(form, acquisitionDate);
  const existing = parseFloat(form.ruralHousingExistingArea);
  const gross = parseFloat(form.ruralHousingGrossArea);
  const scale = resolveNationalHousingScaleArea({
    areaSqm: area,
    acquisitionCause: form.acquisitionCause as AcquisitionTaxInput["acquisitionCause"],
    isRuralHousingReduction: rh.on ? true : undefined,
    ruralHousingExistingArea: rh.existingArea && form.ruralHousingExistingArea.trim() && Number.isFinite(existing) ? existing : undefined,
    // ④(`acquisition-tax-api-local-reduction.ts`)와 같은 조건 — §16 카드가 켜지고 연면적 칸이 0보다 클 때만 싣는다
    ruralHousingGrossArea: rh.on && Number.isFinite(gross) && gross > 0 ? gross : undefined,
  });
  const kind = isNatHousingKind(form.natHousingKind) ? form.natHousingKind : undefined;
  const withinUnitsExist = form.natHousingWithinUnits === "exists" ? true : form.natHousingWithinUnits === "none" ? false : undefined;
  const q = natHousingQuestionFlags({
    propertyType: form.propertyType,
    acquisitionCause: form.acquisitionCause,
    areaSqm: scale.areaSqm,
    isRuralRegion: form.isRuralRegion,
    kind,
    withinUnitsExist,
  });
  const nonScaleBase = natHousingNonScaleVisible(q, {
    landOverRatio: form.natHousingLandRatio === "over",
    withinUnitsExist,
  });
  const burdenedTwo =
    nonScaleBase && (
      (form.acquisitionCause === "burdened_gift" && !isFamilyBurdenedGiftWhole(form) && burdenedGiftWholeSpecialRate(form) === undefined)
      || formFamilySale(form)?.outcome === "split"
    );
  return { ...q, kind, scaleAreaSqm: scale.areaSqm, nonScaleBase, burdenedTwo };
}

/** 서민주택이 아닌 부분 과세표준 — 부담부증여(분리)면 유상분 + 무상분. 각각 음수·빈 값은 0 */
export function natHousingNonScaleAmounts(form: FormState, burdenedTwo: boolean): { onerous: number; gratuitous: number; total: number } {
  const first = Math.max(0, parseAmount(form.natHousingNonScaleBase) || 0);
  if (!burdenedTwo) return { onerous: first, gratuitous: 0, total: first };
  const gratuitous = Math.max(0, parseAmount(form.natHousingNonScaleBaseGratuitous) || 0);
  return { onerous: first, gratuitous, total: first + gratuitous };
}
