/**
 * 취득세 화면 입력 → 엔진에 보내는 취득가액(`reportedPrice`) — ④(`acquisition-tax-api.ts`)와 ⑧
 * (`acquisition-tax-validate.ts` 생애최초 소형주택 대조)이 같은 값을 보도록 한 곳에 둔다.
 * - 거래금액 칸은 유상 원인에서만 보인다(Step0) — 다른 원인으로 바꾼 뒤 남은 값은 0(V-2)
 * - 연부취득(§10의5)은 회차 합산 — 지급일·금액이 있는 회차만
 */
import type { FormState } from "@/components/calc/acquisition/shared";
import { parseAmount } from "@/lib/calc/number-parse";
import { formFamilySale, isFormFamilySale } from "@/lib/calc/acquisition-family-sale-fields";
import { isOnerousCause } from "@/lib/calc/acquisition-cause-group";
import { relatedPartyVisible } from "@/lib/calc/acquisition-tax-base-fields";
import { isVehicleOrMachinery } from "@/lib/tax-engine/acquisition-vehicle-tax-base";

/** 연부취득 회차 중 지급일·금액이 있는 것 (연부 모드가 아니면 빈 배열) */
export function formInstallmentPayments(form: FormState): { paymentDate: string; amount: number; label?: string }[] {
  if (!form.isInstallmentAcquisition || !Array.isArray(form.installments)) return [];
  return form.installments
    .filter((p) => p.paymentDate && parseAmount(p.amount) > 0)
    .map((p) => ({
      paymentDate: p.paymentDate,
      amount: parseAmount(p.amount),
      // label은 엔진 타입에서 optional이므로 있으면 전달 (id는 미전달)
      ...(p.label ? { label: p.label } : {}),
    }));
}

/** ④가 보내는 `reportedPrice` — 연부면 회차 합산, 비유상이면 0, 그 밖은 거래금액 */
export function formReportedPrice(form: FormState): number {
  const payments = formInstallmentPayments(form);
  if (payments.length > 0) return payments.reduce((s, p) => s + p.amount, 0);
  return isOnerousCause(form.acquisitionCause) ? parseAmount(form.reportedPrice) : 0;
}

/**
 * 화면이 「엔진이 정할 취득 과세표준」을 확실히 아는 값 — 모르면 undefined (엔진 `determineTaxBase` 결정 순서와 같다)
 * - 유상 매매 + 연부취득: 회차 합산 (`calcInstallmentTaxBase` — 2회 미만·2년 미만 폴백도 합계)
 * - 유상 매매 + 일반: 부당행위계산을 보는 특수관계인 거래가 아니고 거래금액 > 0 이면 거래금액 (`calcOnerousTaxBase`).
 *   특수관계인(시가인정액으로 갈릴 수 있음)·거래금액 0(시가표준액)은 화면이 모른다
 * - 신축: 공사비 > 0 이면 공사비 (`calcOriginalAcquisitionTaxBase`). 없으면 시가표준액이라 모른다
 * 그 밖의 원인은 이 감면(`URBAN_REDEV_CAUSES`: 매매·신축) 밖이라 판정하지 않는다.
 */
export function formKnownEngineTaxBase(form: FormState): number | undefined {
  if (form.acquisitionCause === "purchase") {
    const payments = formInstallmentPayments(form);
    if (payments.length > 0) return payments.reduce((s, p) => s + p.amount, 0);
    // 배우자·직계존비속 매매 — 엔진이 확정한 과세표준(전체 유상으로 부당행위계산을 보는 경우는 모른다)
    if (isFormFamilySale(form)) return formFamilySale(form)?.taxBase?.taxBase;
    if (isVehicleOrMachinery(form.propertyType)) return undefined; // 시가표준액으로 갈릴 수 있다(§10의5①)
    const price = parseAmount(form.reportedPrice);
    return !(form.isRelatedParty && relatedPartyVisible(form)) && price > 0 ? price : undefined;
  }
  if (form.acquisitionCause === "new_construction") {
    const cost = parseAmount(form.constructionCost);
    return cost > 0 ? cost : undefined;
  }
  return undefined;
}
