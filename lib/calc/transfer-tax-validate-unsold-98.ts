/**
 * STEP 2 (감면·공제) 검증 — 미분양·신축 §98 계열(§98·§98의2~§98의7)과 §99의2. §98의8은 `transfer-tax-validate-reductions.ts`에 있다.
 *
 * `transfer-tax-validate-reductions.ts` 800줄 정책 분리 (2027-01-01). 문장은 옮기기 전과 같다 —
 * `fail`을 받아 같은 `ValidationIssue`를 돌려주고, 해당 없으면 null(호출부는 다음 감면 행으로 넘어간다).
 */

import { toOptionalDate } from "@/lib/api/date-coerce";
import { parseAmount } from "@/lib/calc/number-parse";
import { parseDecimal } from "@/lib/calc/number-parse";
import { capitalApartmentAnswerRequired } from "@/lib/tax-engine/transfer-reductions/capital-apartment-sale-deadline";
import { canCalcReductionPhd } from "@/lib/tax-engine/transfer-reductions";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { AssetReductionForm } from "@/lib/stores/calc-wizard-asset-reduction";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { ValidationIssue } from "./transfer-tax-validate";
import { engineStdPriceAtTransfer } from "./engine-std-price-at-transfer";
import { fieldError } from "./transfer-tax-validate-field";
import { failIfStdPriceMissingOver5Y } from "./transfer-tax-validate-reduction-std-price";
import { phdField } from "./transfer-tax-validate-reduction-std-price";
import { phdIrrelevantWithin5Y } from "./transfer-tax-validate-reduction-std-price";
import { phdProvisoError } from "./transfer-tax-validate-reduction-std-price";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { unsold986RentalIssue } from "./transfer-tax-validate-unsold-986-rental";

export function unsold98SeriesIssue(args: {
  fail: (message: string) => ValidationIssue;
  r: AssetReductionForm;
  asset: AssetForm;
  assetIndex: number;
  form: TransferFormData;
}): ValidationIssue | null {
  const { fail, r, asset, assetIndex: ai, form } = args;
  // Q-19 (US-41) — 「최초 매매계약일」은 조문 칸이 정본이고 필수다. 엔진은 자산-수준 매매계약일로 대신하지 않는다(⑤ 사전판정도 조문 칸만 본다).
  if (r.type === "unsold_98" && !r.contractDate98)
    return fail(fieldError("reduction.unsold_98.contractDate98", "§98 적용: 최초 매매계약일을 입력하세요 (취득기간은 취득일 또는 매매계약 + 계약금 납부 중 하나로 판정합니다 — 자산의 매매계약일 칸은 읽지 않습니다)."));
  if (
    r.type === "unsold_98" &&
    typeof r.isCapitalAreaApartment !== "boolean" &&
    capitalApartmentAnswerRequired(toOptionalDate(form.transferDate || undefined))
  )
    return fail(fieldError(`reduction.${r.type}.isCapitalAreaApartment`, "§98 적용: 수도권에 소재하는 아파트인지 선택하세요 (조특법 §98①·③ 양도기한)."));
  if (r.type === "unsold_98_2" && !r.contractDate982)
    return fail(fieldError("reduction.unsold_98_2.contractDate982", "§98의2 적용: 최초 매매계약일을 입력하세요 (취득기간은 취득일 또는 매매계약 + 계약금 납부 중 하나로 판정합니다 — 자산의 매매계약일 칸은 읽지 않습니다)."));
  if (r.type === "unsold_98_4" && !r.contractDate984)
    return fail(fieldError("reduction.unsold_98_4.contractDate984", "§98의4 적용: 최초 매매계약일을 입력하세요 (취득기간은 취득일 또는 매매계약 + 계약금 납부 중 하나로 판정합니다 — 자산의 매매계약일 칸은 읽지 않습니다)."));
  // US-15 · Q-1 (A) — §98의2 매매계약일 현재 입주 사실 3-state(없음/있음/모름). 모름은 통과(엔진이 불성립 처리),
  // 미선택만 차단한다 — ④가 미선택을 undefined(=모름)로 보내므로 UI 통과 ↔ 엔진 결과가 어긋나지 않는다.
  if (r.type === "unsold_98_2" && !r.occupiedAtContract982) {
    return fail(fieldError("reduction.unsold_98_2.occupiedAtContract982", "§98의2 적용: 매매계약일 현재 입주한 사실이 있는지(없음·있음·모름) 선택하세요 (국세청 법규과-1582·부동산거래관리과-1012 — 입주 사실이 있거나 모르면 적용하지 않습니다)."));
  }
  // P3 §98의3 (2026-06-12): 분기별 일자 + 과밀 면적 필수 (⑧). 토글은 낙관 — 엔진 사유.
  if (r.type === "unsold_98_3") {
    if (r.houseType983 === "self_built") {
      if (!r.constructionStartDate983 || !r.usageApprovalDate983)
        return fail(fieldError(!r.constructionStartDate983 ? "reduction.unsold_98_3.constructionStartDate983" : "reduction.unsold_98_3.usageApprovalDate983", "§98의3 적용: 자기건설 주택의 착공일과 사용승인일을 입력하세요 (2009.2.12~2010.2.11)."));
    } else if (!r.contractDate983) {
      return fail(fieldError("reduction.unsold_98_3.contractDate983", "§98의3 적용: 최초 매매계약일을 입력하세요 (거주자 2009.2.12~ / 비거주자 2009.3.16~2010.2.11)."));
    }
    // US-21 — 취득일이 2010.2.11 이후인 사업주체 취득은 계약금 전액 완납일 필수 (엔진과 같은 게이트).
    if (r.houseType983 !== "self_built") {
      const acq983 = primaryAcquisitionDateOf(asset);
      if (acq983 && acq983 > "2010-02-11") {
        if (!r.downPaymentCompletedDate983)
          return fail(fieldError("reduction.unsold_98_3.downPaymentCompletedDate983", "§98의3 적용: 취득일이 2010.2.11 이후이므로 계약서상 계약금 전액 완납일을 입력하세요 (법 §98의3① — 계약금을 2010.2.11까지 완납한 경우 포함)."));
      }
    }
    // Q-20 — 수도권과밀억제권역 여부는 3-state다. 미선택이면 100%(비과밀)로 가지 않도록 막는다(UI 기본 "" · ④는 undefined).
    if (r.isOverconcentration983 !== "yes" && r.isOverconcentration983 !== "no")
      return fail(fieldError("reduction.unsold_98_3.isOverconcentration983", "§98의3 적용: 주택이 수도권과밀억제권역에 있는지(예·아니오) 선택하세요 (과밀억제권역이면 감면율 60%·면적 한정, 아니면 100% — 령 §98의3①단서)."));
    // 면적 한정(령 §98의3① 단서) — 자기건설(법②)도 동일 (US-03, 재산세과-1450·1537).
    if (r.isOverconcentration983 === "yes") {
      if (!(parseDecimal(r.landAreaSqm983 || "") > 0))
        return fail(fieldError("reduction.unsold_98_3.landAreaSqm983", "§98의3 적용: 수도권과밀억제권역 주택은 대지면적(㎡)을 입력하세요 (660㎡ 이내 한정)."));
      if (!(parseDecimal(r.floorAreaSqm983 || "") > 0))
        return fail(fieldError("reduction.unsold_98_3.floorAreaSqm983", "§98의3 적용: 수도권과밀억제권역 주택은 연면적(전용면적, ㎡)을 입력하세요 (149㎡ 이내 한정)."));
    }
    // 취득시 기준시가 — PHD 환산 ON이면 환산 입력 충분성으로 검증(API·UI echo와 동일 소스, ⑧ 3중 미러).
    let phdOk983 = false;
    if (r.phdMode983 && !phdIrrelevantWithin5Y(asset, form)) {
      const phdInput = {
        firstDisclosurePrice: parseAmount(r.phdFirstDisclosurePrice983 || "0"),
        landAreaSqm: parseDecimal(r.phdLandAreaSqm983 || "0"),
        landPricePerSqmAtAcquisition: parseAmount(r.phdLandPricePerSqmAtAcq983 || "0"),
        landPricePerSqmAtFirstDisclosure: parseAmount(r.phdLandPricePerSqmAtFirst983 || "0"),
        buildingStdPriceAtAcquisition: parseAmount(r.phdBuildingStdAtAcq983 || "0"),
        buildingStdPriceAtFirstDisclosure: parseAmount(r.phdBuildingStdAtFirst983 || "0"),
      };
      if (!canCalcReductionPhd(phdInput))
        return fail(fieldError(phdField(r.type, phdInput), "§98의3 PHD 환산 모드: 최초공시일·최초공시가격·토지면적·취득시/최초공시시 토지 공시지가를 모두 입력하세요."));
      const proviso983 = phdProvisoError(r.type, "§98의3", phdInput, primaryAcquisitionDateOf(asset), r.phdFirstDisclosureDate983);
      if (proviso983) return fail(proviso983);
      phdOk983 = true;
    }
    // 5년 경과 양도 시 안분용 기준시가 필수 (F-1). PHD ON이면 취득시 검증 skip.
    const i983 = failIfStdPriceMissingOver5Y(fail, asset, form, r.standardPriceAtAcquisition983, r.standardPriceAt5Years983, "§98의3", phdOk983, r.type, r.standardPriceAtTransfer983, engineStdPriceAtTransfer(form, ai));
    if (i983) return i983;
  }
  // P3 §98의5 (2026-06-12): 계약일·인하율 필수 (⑧).
  if (r.type === "unsold_98_5") {
    if (!r.contractDate985)
      return fail(fieldError("reduction.unsold_98_5.contractDate985", "§98의5 적용: 최초 매매계약일을 입력하세요 (2010.5.14~2011.4.30)."));
    // D5-02 — **0%도 유효한 값**이다. 조특법 §98의5①1호는 「인하율이 100분의 10 **이하**」로
    //          하한 문언이 없다. 종전의 `> 0`은 정가 매입 사안을 부당 차단했다.
    //          ⑧과 엔진이 같은 게이트를 복제하고 있으므로 **함께** 고쳐야 no-op가 아니다.
    // D2(US-58·US-59) — 인하율(%)은 공시 분양가·매매가 두 금액으로 받는다(령 §98의4④). 엔진 `resolve985Reduction`과 같은 판정.
    if (parseAmount(r.announcedPrice985 || "0") <= 0)
      return fail(fieldError("reduction.unsold_98_5.announcedPrice985", "§98의5 적용: 입주자 모집공고안에 공시된 분양가격(원)을 입력하세요 — 분양가격 인하율 = (공시된 분양가격 − 매매계약서상의 매매가격) ÷ 공시된 분양가격 × 100 (조특령 §98의4④)."));
    if ((r.contractPrice985 ?? "").trim() === "")
      return fail(fieldError("reduction.unsold_98_5.contractPrice985", "§98의5 적용: 매매계약서상의 매매가격(원)을 입력하세요. 인하가 없으면 공시된 분양가격과 같은 금액을 입력합니다."));
    // Q-5(2026-11-06) 정책 결정 + 사용자 결정(D2): 매매가 > 공시 분양가(인하율 음수)는 ⑧에서 막지 않는다.
    // 계산을 진행하고 엔진이 NEGATIVE_PRICE_REDUCTION_RATE(감면율 0%, 감면 없음)를 결과 카드에 보인다.
    // 취득시 기준시가 — PHD 환산 ON이면 환산 입력 충분성으로 검증(⑧ 3중 미러).
    let phdOk985 = false;
    if (r.phdMode985 && !phdIrrelevantWithin5Y(asset, form)) {
      const phdInput = {
        firstDisclosurePrice: parseAmount(r.phdFirstDisclosurePrice985 || "0"),
        landAreaSqm: parseDecimal(r.phdLandAreaSqm985 || "0"),
        landPricePerSqmAtAcquisition: parseAmount(r.phdLandPricePerSqmAtAcq985 || "0"),
        landPricePerSqmAtFirstDisclosure: parseAmount(r.phdLandPricePerSqmAtFirst985 || "0"),
        buildingStdPriceAtAcquisition: parseAmount(r.phdBuildingStdAtAcq985 || "0"),
        buildingStdPriceAtFirstDisclosure: parseAmount(r.phdBuildingStdAtFirst985 || "0"),
      };
      if (!canCalcReductionPhd(phdInput))
        return fail(fieldError(phdField(r.type, phdInput), "§98의5 PHD 환산 모드: 최초공시일·최초공시가격·토지면적·취득시/최초공시시 토지 공시지가를 모두 입력하세요."));
      const proviso985 = phdProvisoError(r.type, "§98의5", phdInput, primaryAcquisitionDateOf(asset), r.phdFirstDisclosureDate985);
      if (proviso985) return fail(proviso985);
      phdOk985 = true;
    }
    // 5년 경과 양도 시 안분용 기준시가 필수 (F-1). PHD ON이면 취득시 검증 skip.
    const i985 = failIfStdPriceMissingOver5Y(fail, asset, form, r.standardPriceAtAcquisition985, r.standardPriceAt5Years985, "§98의5", phdOk985, r.type, r.standardPriceAtTransfer985, engineStdPriceAtTransfer(form, ai));
    if (i985) return i985;
  }
  // P3 §98의6 (2026-06-12): 계약일·기준시가 합계·면적 + 2호 임대 일자 필수 (⑧).
  if (r.type === "unsold_98_6") {
    if (parseAmount(r.stdPriceSumAtBase986 || "0") <= 0)
      return fail(fieldError("reduction.unsold_98_6.stdPriceSumAtBase986", "§98의6 적용: 주택과 부수토지의 기준시가 합계를 입력하세요 (6억 한도)."));
    if (!(parseDecimal(r.floorAreaSqm986 || "") > 0))
      return fail(fieldError("reduction.unsold_98_6.floorAreaSqm986", "§98의6 적용: 연면적(공동주택은 전용면적, ㎡)을 입력하세요 (149㎡ 한도)."));
    if (r.hoType986 === "buyer_rented") {
      const i986Rental = unsold986RentalIssue({ fail, r, form });
      if (i986Rental) return i986Rental;
    }
    // 취득시 기준시가 — PHD 환산 ON이면 환산 입력 충분성으로 검증(⑧ 3중 미러).
    let phdOk986 = false;
    if (r.phdMode986 && !phdIrrelevantWithin5Y(asset, form)) {
      const phdInput = {
        firstDisclosurePrice: parseAmount(r.phdFirstDisclosurePrice986 || "0"),
        landAreaSqm: parseDecimal(r.phdLandAreaSqm986 || "0"),
        landPricePerSqmAtAcquisition: parseAmount(r.phdLandPricePerSqmAtAcq986 || "0"),
        landPricePerSqmAtFirstDisclosure: parseAmount(r.phdLandPricePerSqmAtFirst986 || "0"),
        buildingStdPriceAtAcquisition: parseAmount(r.phdBuildingStdAtAcq986 || "0"),
        buildingStdPriceAtFirstDisclosure: parseAmount(r.phdBuildingStdAtFirst986 || "0"),
      };
      if (!canCalcReductionPhd(phdInput))
        return fail(fieldError(phdField(r.type, phdInput), "§98의6 PHD 환산 모드: 최초공시일·최초공시가격·토지면적·취득시/최초공시시 토지 공시지가를 모두 입력하세요."));
      const proviso986 = phdProvisoError(r.type, "§98의6", phdInput, primaryAcquisitionDateOf(asset), r.phdFirstDisclosureDate986);
      if (proviso986) return fail(proviso986);
      phdOk986 = true;
    }
    // 5년 경과 양도 시 안분용 기준시가 필수 (안분용 — stdPriceSumAtBase986과 별개 — F-1). PHD ON이면 취득시 검증 skip.
    const i986 = failIfStdPriceMissingOver5Y(fail, asset, form, r.standardPriceAtAcquisition986, r.standardPriceAt5Years986, "§98의6", phdOk986, r.type, r.standardPriceAtTransfer986, engineStdPriceAtTransfer(form, ai));
    if (i986) return i986;
  }
  // P2 §98의7 9억↓ 미분양 (2026-06-11): 계약일·취득가 필수 (⑧).
  // 자격 토글 4종은 차단하지 않음 — 엔진 불적용 사유 (낙관 입력 패턴).
  if (r.type === "unsold_98_7") {
    if (!r.contractDate987)
      return fail(fieldError("reduction.unsold_98_7.contractDate987", "§98의7 적용: 최초 매매계약일을 입력하세요 (2012.9.24~2012.12.31)."));
    if (parseAmount(r.acquisitionPrice987 || "0") <= 0)
      return fail(fieldError("reduction.unsold_98_7.acquisitionPrice987", "§98의7 적용: 취득가액을 입력하세요 (9억원 이하 — 취득세·부대비용 제외)."));
    // 취득시 기준시가 — PHD 환산 ON이면 환산 입력 충분성으로 검증(⑧ 3중 미러).
    let phdOk987 = false;
    if (r.phdMode987 && !phdIrrelevantWithin5Y(asset, form)) {
      const phdInput = {
        firstDisclosurePrice: parseAmount(r.phdFirstDisclosurePrice987 || "0"),
        landAreaSqm: parseDecimal(r.phdLandAreaSqm987 || "0"),
        landPricePerSqmAtAcquisition: parseAmount(r.phdLandPricePerSqmAtAcq987 || "0"),
        landPricePerSqmAtFirstDisclosure: parseAmount(r.phdLandPricePerSqmAtFirst987 || "0"),
        buildingStdPriceAtAcquisition: parseAmount(r.phdBuildingStdAtAcq987 || "0"),
        buildingStdPriceAtFirstDisclosure: parseAmount(r.phdBuildingStdAtFirst987 || "0"),
      };
      if (!canCalcReductionPhd(phdInput))
        return fail(fieldError(phdField(r.type, phdInput), "§98의7 PHD 환산 모드: 최초공시일·최초공시가격·토지면적·취득시/최초공시시 토지 공시지가를 모두 입력하세요."));
      const proviso987 = phdProvisoError(r.type, "§98의7", phdInput, primaryAcquisitionDateOf(asset), r.phdFirstDisclosureDate987);
      if (proviso987) return fail(proviso987);
      phdOk987 = true;
    }
    // 취득 후 5년 경과 양도 시 안분용 기준시가 필수 (M-4 → F-1 헬퍼 단일화). PHD ON이면 취득시 검증 skip.
    const i987 = failIfStdPriceMissingOver5Y(fail, asset, form, r.standardPriceAtAcquisition987, r.standardPriceAt5Years987, "§98의7", phdOk987, r.type, r.standardPriceAtTransfer987, engineStdPriceAtTransfer(form, ai));
    if (i987) return i987;
  }
  // P2 §99의2 신축·미분양·1세대1주택 (2026-06-11): 유형별 일자 + 취득가·면적 필수 (⑧).
  // 자격 토글은 차단하지 않음 — 엔진 불적용 사유 (낙관 입력 패턴).
  if (r.type === "unsold_99_2") {
    if (r.houseType992 === "self_built") {
      if (!r.usageApprovalDate992)
        return fail(fieldError("reduction.unsold_99_2.usageApprovalDate992", "§99의2 적용: 자기건설 주택의 사용승인·사용검사일을 입력하세요 (2013.4.1~2013.12.31)."));
    } else if (!r.contractDate992) {
      return fail(fieldError("reduction.unsold_99_2.contractDate992", "§99의2 적용: 최초 매매계약일을 입력하세요 (2013.4.1~2013.12.31)."));
    }
    if (parseAmount(r.acquisitionPrice992 || "0") <= 0)
      return fail(fieldError("reduction.unsold_99_2.acquisitionPrice992", "§99의2 적용: 실거래 취득가액을 입력하세요 (6억 이하 OR 85㎡ 이하 판정에 필요)."));
    if (!(parseDecimal(r.exclusiveAreaSqm992 || "") > 0))
      return fail(fieldError("reduction.unsold_99_2.exclusiveAreaSqm992", "§99의2 적용: 연면적(공동주택·오피스텔은 전용면적, ㎡)을 입력하세요."));
    // 취득시 기준시가 — PHD 환산 ON이면 환산 입력 충분성으로 검증(API source ternary·UI echo와 동일 소스, ⑧ 3중 미러).
    let phdOk992 = false;
    if (r.phdMode992 && !phdIrrelevantWithin5Y(asset, form)) {
      const phdInput = {
        firstDisclosurePrice: parseAmount(r.phdFirstDisclosurePrice992 || "0"),
        landAreaSqm: parseDecimal(r.phdLandAreaSqm992 || "0"),
        landPricePerSqmAtAcquisition: parseAmount(r.phdLandPricePerSqmAtAcq992 || "0"),
        landPricePerSqmAtFirstDisclosure: parseAmount(r.phdLandPricePerSqmAtFirst992 || "0"),
        buildingStdPriceAtAcquisition: parseAmount(r.phdBuildingStdAtAcq992 || "0"),
        buildingStdPriceAtFirstDisclosure: parseAmount(r.phdBuildingStdAtFirst992 || "0"),
      };
      if (!canCalcReductionPhd(phdInput))
        return fail(fieldError(phdField(r.type, phdInput), "§99의2 PHD 환산 모드: 최초공시일·최초공시가격·토지면적·취득시/최초공시시 토지 공시지가를 모두 입력하세요."));
      const proviso992 = phdProvisoError(r.type, "§99의2", phdInput, primaryAcquisitionDateOf(asset), r.phdFirstDisclosureDate992);
      if (proviso992) return fail(proviso992);
      phdOk992 = true;
    }
    // 5년 경과 양도 시 안분용 기준시가 필수 (5년 분기는 houseType 무관 공통 — F-1). PHD ON이면 취득시 검증 skip.
    const i992 = failIfStdPriceMissingOver5Y(fail, asset, form, r.standardPriceAtAcquisition992, r.standardPriceAt5Years992, "§99의2", phdOk992, r.type, r.standardPriceAtTransfer992, engineStdPriceAtTransfer(form, ai));
    if (i992) return i992;
  }
  return null;
}
