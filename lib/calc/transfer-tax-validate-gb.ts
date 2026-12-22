/**
 * 일반건물(토지+건물 일괄) 전용 유효성 검사 (⑧, §176의2②·§104의3·§166⑥)
 *
 * transfer-tax-validate.ts에서 분리. 함수 로직 변경 없이 순수 추출.
 * 사례 31(환산취득가 모드) + 사례 32(신축 단기양도) 검증 포함.
 */

import { parseAmount } from "@/lib/calc/number-parse";
import { parseDecimal } from "@/lib/calc/number-parse";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { partAcquisitionDates } from "./transfer-tax-split-acq-mode";
import { gbPartModes } from "./transfer-tax-split-acq-mode";
import { partNeedsOwnAcqStd } from "./transfer-tax-split-acq-mode";
import { needsGbActualAcqStdPrice } from "./transfer-tax-split-acq-mode";
// §163⑨ 단서 게이트 — ④ API 변환과 **같은 상수·같은 술어**를 쓴다(경계가 갈리면 두 정책이 된다).
import { LAND_PRICE_NOTICE_START } from "./transfer-pre1990-commercial-bridge";
import { isBeforeBuildingStdPriceNotice } from "./commercial-164-6-proviso";
import { effectiveGbLandPriceAtAcq } from "./transfer-pre1990-gb-bridge";
import { isGbFirstDisclosureApplicable } from "./gb-first-disclosure";
import { gbFirstDisclosureLandStdPriceOf } from "./gb-first-disclosure";
import { gbFirstDisclosureAppliesToAsset } from "./gb-first-disclosure";
// 800줄 정책 분리(2026-08-13) — 로직 이동만, 계약 불변.
import { validateGbCarryover } from "./transfer-tax-validate-gb-carryover";
import { validateGbSaleAxis } from "./transfer-tax-validate-gb-sale";
import { validateGbDecedentDates, validateGbBundledAcquisitionPrice } from "./transfer-tax-validate-gb-required";
import { validateGbPartSalesCaseValues } from "./transfer-tax-validate-gb-required";
import { validateGbCarryoverPartModes } from "./transfer-tax-validate-gb-required";
import { validateGbExtensionUnifiedEstimate } from "./transfer-tax-validate-gb-required";
import { needsGbSec1639BuildingStdPrice } from "./transfer-tax-validate-gb-required";
import { fieldError } from "./transfer-tax-validate-field";
import { gbExtensionLegacyExpenseUnused } from "./gb-extension-legacy-expense";
import { gbLegacyExpenseUnused } from "./gb-legacy-expense-unused";
import { GB_LEGACY_EXPENSE_UNUSED_MESSAGE } from "./gb-legacy-expense-unused";
import { gbCapexBeforeExtensionIssue } from "./gb-extension-capex-timing";

/**
 * 일반건물 자산 전용 검증.
 *
 * 면적·용도지역·양도시 기준시가는 취득방법 무관 필수.
 * 양도시 기준시가: 환산취득가 = 분모, 실거래가 = §166⑥ 토지·건물 안분 비율.
 *
 * @param asset  자산 폼 상태
 * @param label  오류 메시지 앞에 붙는 자산 라벨
 * @param formTransferDate  폼-전역 양도일 (YYYY-MM-DD) — 증축일 상한 검증에 사용
 * @param fdApplicable  최초공시 검증 축 — 지분 분할이면 호출부가 물건 단위로 정한다(`isGbFirstDisclosureApplicableForProperty`). 생략하면 이 자산만 본다
 * @returns 오류 메시지 (있을 경우) | null (검증 통과)
 */

export function validateGeneralBuildingAsset(
  asset: AssetForm,
  label: string,
  formTransferDate?: string,
  fdApplicable: boolean = isGbFirstDisclosureApplicable(asset),
  /** 함께 부담부증여 묶음(축 B 아님)의 신고 단위 인수 채무 합계 — 있으면 「채무 > 0」을 이 합계로 판정한다(채무는 설정된 물건에만 입력하므로 한 자산이 0 이어도 정상). 단건·축 B 는 undefined. */
  contractAssumedDebtTotal?: number,
): string | null {
  const carryoverIssue = validateGbCarryover(asset, label, formTransferDate);
  if (carryoverIssue) return carryoverIssue;

  // ⑧ 부담부증여 (소령 §159) — Phase 2 (2026-05-12): transferType === "burdened_gift" 분기.
  // 호환성: 레거시 acquisitionCause === "burdened_gift" OR 조건 fallback.
  // bg* 필드 + 양도시·취득시 자산별 기준시가(gb*)가 필수.
  const isBurdenedGiftGB =
    asset.transferType === "burdened_gift" ||
    asset.acquisitionCause === "burdened_gift";
  if (isBurdenedGiftGB) {
    if (!asset.bgValuationMode)
      return fieldError("bgValuationMode", `${label}: 부담부증여 평가 모드를 선택하세요 (상증법 기준시가/시가).`);
    const deposit = parseAmount(asset.bgLendingDepositTotal) || 0;
    const mortgageDebt = parseAmount(asset.bgMortgageDebtAmount) || 0;
    // 묶음은 신고 단위 합계로 판정한다(`validateBurdenedGiftAsset` 와 같다) — 합계가 0 이면 어느 자산에도 채무가 없다.
    const noDebt = contractAssumedDebtTotal !== undefined ? contractAssumedDebtTotal <= 0 : deposit + mortgageDebt <= 0;
    if (noDebt)
      return fieldError("bgLendingDepositTotal", `${label}: 부담부증여 인수 채무액(임대보증금 + 담보차입금)을 입력하세요.${contractAssumedDebtTotal !== undefined ? " 여러 물건을 함께 부담부증여하는 경우 채무가 설정된 물건에만 입력하면 됩니다." : ""}`);
    if (asset.bgValuationMode === "sangjeungbeop_market") {
      if (!asset.bgMarketValueAtTransfer || parseAmount(asset.bgMarketValueAtTransfer) <= 0)
        return fieldError("bgMarketValueAtTransfer", `${label}: 시가 모드의 양도시 평가액을 입력하세요.`);
      /**
       * 🔴 **취득시 평가액(`bgMarketValueAtAcquisition`)을 여기서 요구하지 말 것** (2026-09-07).
       *
       * 그 필드를 쓰는 **입력 위젯이 저장소에 하나도 없다**(존재하는 것은 store 기본값 ""·
       * ④ 읽기·이 검증뿐). `BurdenedGiftBlock`의 시가 모드 블록은 양도시 평가액만 렌더한다.
       * 그래서 일반건물 + 부담부증여 + 시가 모드는 **채울 칸이 없는 채로 영구 차단**됐다.
       *
       * 공유 검증 `validateBurdenedGiftAsset`은 이미 H-5에서 이 무조건 차단을 없애고
       * 취득가액 산정방식(K-4 실지 / K-5 환산)별 필수 입력으로 바꿨다. 그 함수가
       * `transfer-tax-validate-acquisition.ts:116`에서 **GB 위임(:181)보다 먼저** 돌므로
       * 여기 남아 있던 것은 갱신되지 않은 중복이었다. 엔진에서도 이 필드는
       * `acquisitionMethod` 미지정일 때만 쓰는 backward-compat 경로다
       * (`burdened-gift-apportionment.ts:239`).
       */
    }
    if (!parseDecimal(asset.gbLandArea))
      return fieldError("gbLandArea", `${label}: 토지면적을 입력하세요.`);
    // 바닥면적이 비면 ④가 일반건물 값 묶음을 빼 일반 자산 경로로 계산된다 — 토지 별도 취득일이 빠진다(계획서 bg-gb-residuals.plan.md §2.1)
    if (!parseDecimal(asset.gbBuildingFootprintArea))
      return fieldError("gbBuildingFootprintArea", `${label}: 건축물 바닥면적(각 층 중 최대, 지하 포함)을 입력하세요.`);
    if (!parseAmount(asset.gbTransferLandPricePerSqm))
      return fieldError("gbTransferLandPricePerSqm", `${label}: 양도시 토지 공시지가를 입력하세요.`);
    // 1990.8.30. 전 상속·증여 토지는 등급 환산값 — ④(`buildBurdenedGiftInfo`)·⑤ display fallback과 같은 leaf(PR-7b-2 G-3)
    if (!effectiveGbLandPriceAtAcq(asset, formTransferDate ?? ""))
      return fieldError("gbAcqLandPricePerSqm", `${label}: 취득시 토지 공시지가를 입력하세요.`);
    if (!parseAmount(asset.gbTransferBuildingValue))
      return fieldError("gbTransferBuildingValue", `${label}: 양도시 건물기준시가 총액을 입력하세요.`);
    if (!parseAmount(asset.gbAcqBuildingValue))
      return fieldError("gbAcqBuildingValue", `${label}: 취득시 건물기준시가 총액을 입력하세요.`);
    // 용도지역 — 아래 일반 분기와 같은 요구(부담부증여 GB도 부수토지 배율 판정을 거친다). 비우면 엔진이 500.
    if (!asset.gbUnapprovedBuilding && !asset.gbZoneType)
      return fieldError("gbZoneType", `${label}: 용도지역을 선택하세요. 비사업용토지 판정 배율 결정에 필수입니다.`);
    // D1·D3 피상속인 취득일 — 날짜 축은 §159와 무관하게 보유기간에 소비된다(2026-09-30)
    return validateGbDecedentDates(asset, label); // 부담부증여는 환산/신축 분기 미적용 — 여기서 종결
  }

  // 면적 — 모드 무관 필수
  if (!parseDecimal(asset.gbLandArea))
    return fieldError("gbLandArea", `${label}: 토지면적을 입력하세요.`);
  if (!parseDecimal(asset.gbBuildingFootprintArea))
    return fieldError("gbBuildingFootprintArea", `${label}: 건축물 바닥면적(각 층 중 최대, 지하 포함)을 입력하세요.`);

  // 용도지역 — 필수. 무허가 건물이면 화면이 용도지역 선택을 숨기고(`GeneralBuildingNblSection`) 엔진도
  // 배율을 쓰지 않는다(§101① 단서) — 요구하면 보이지 않는 칸을 요구하게 된다(2026-09-30).
  if (!asset.gbUnapprovedBuilding && !asset.gbZoneType)
    return fieldError("gbZoneType", `${label}: 용도지역을 선택하세요. 비사업용토지 판정 배율 결정에 필수입니다.`);

  // 양도시 기준시가 — 모드 무관 필수 (§166⑥ 토지·건물 안분 + 환산 분모)
  if (!parseAmount(asset.gbTransferLandPricePerSqm))
    return fieldError("gbTransferLandPricePerSqm", `${label}: 양도시 토지 공시지가를 입력하세요.`);
  if (!parseAmount(asset.gbTransferBuildingValue))
    return fieldError("gbTransferBuildingValue", `${label}: 양도시 건물기준시가 총액을 입력하세요.`);

  // 0 분모 차단 (모드 무관)
  const transferLandStd =
    parseAmount(asset.gbTransferLandPricePerSqm) *
    parseDecimal(asset.gbLandArea);
  const transferBuildingStd = parseAmount(asset.gbTransferBuildingValue);
  if (transferLandStd + transferBuildingStd <= 0)
    return `${label}: 양도시 기준시가 합계가 0이면 안분이 불가합니다.`;

  /**
   * 파트 모드는 상속·증여 게이트보다 **먼저** 도출한다(O-3 — 2026-08-06).
   *
   * 종전 게이트는 자산 레거시 플래그(`useEstimatedAcquisition`)만 봐서, 파트 라디오로 켠 환산이
   * 그대로 새어 나갔다 — §163⑨ 상속 평가액이 payload에서 사라지고 환산으로 계산됐다
   * (실측: 세액 515,046,647 vs 둘 다 실가 472,288,357 = 42,758,290원 차이).
   * `effectivePartAcqMode`는 파트 라디오가 비면 레거시 플래그에서 파생하므로 **상위 호환**이다.
   */
  const isSeparate = !!asset.hasSeperateLandAcquisitionDate;
  // ④와 **같은 leaf**(`gbPartModes`, A1) — 분리 OFF의 stale 파트 모드는 무시하고 레거시 3플래그로 통일한다.
  // 어긋나면 「⑧ 통과 ↔ ④ payload 침묵 drop」(취득시 기준시가 요구 조건이 갈림)이 생긴다.
  const { land: landMode, building: buildingMode } = gbPartModes(asset);

  /**
   * §163⑨ 상속·증여 파트는 **추계가 법적으로 불가**하다 (O-3).
   *
   * 「소득세법」 제97조 제1항 제1호 **단서**: "다만, 가목의 실지거래가액을 **확인할 수 없는 경우에
   * 한정하여** 나목의 금액을 적용한다." 같은 법 시행령 제163조 제9항은 상속개시일·증여일 현재
   * 상증법 §60~§66 평가액을 "취득당시의 실지거래가액으로 **본다**"고 하므로, 그 파트는 실지거래가액이
   * **확인 가능**하다 ⇒ 나목(매매사례가액·감정가액·환산취득가액)을 적용할 근거가 없다.
   *
   * 판정이 **파트별**인 근거는 §94①1호가 토지와 건물을 별개 자산으로 열거하고 §97②2호 본문이
   * 「자산별로」라고 명시하는 것이다(O-1 §10.1과 같은 축). 그래서 「토지 매매 + 건물 증여」에서
   * **토지만 환산**은 허용된다 — 토지는 §163⑨ 대상이 아니다.
   */
  const blockEstimation = (part: "토지" | "건물", cause: "상속" | "증여") => {
    // 조사는 받침 유무로 갈린다 — 토지(모음)는 「는」·건물(받침)은 「은」, 상속(받침)은 「으로」·증여(모음)는 「로」.
    const partSubject = part === "토지" ? "토지는" : "건물은";
    const causeBy = cause === "상속" ? "상속으로" : "증여로";
    const isLandPart = part === "토지";
    const msg = `${label}: ${causeBy} 취득한 ${partSubject} 취득가액을 환산취득가·감정가액·매매사례가액으로 산정할 수 없습니다. ${cause} 당시 평가액이 취득당시 실지거래가액이므로 「실거래가」를 선택하세요 (소득세법 §97①1호 단서·같은 법 시행령 §163⑨).`;
    // 분리 OFF면 고칠 라디오가 화면에 없다 — 상속·증여 카드는 매매 블록(자산 단위 「취득가액 산정 방식」)을
    // 그리지 않는다(E2E 실측: 앵커 0개). field를 달지 않아 카드로 후퇴한다.
    // 화면 전환·복원 마이그레이션이 그 조합의 추계 플래그를 비우므로(`gbUnifiedSec1639ClearPatch`, G3)
    // 화면으로는 여기 도달하지 않는다 — 두 정리를 거치지 않고 남은 값을 막는 방어선으로 둔다.
    if (!isSeparate) return msg;
    return fieldError(isLandPart ? "landAcqMode" : "buildingAcqMode", msg);
  };

  // ── §163⑨ 상속 취득가액 직접 산정 — **파트 축**(Phase 2: C1·C2·C2′·C3) ──
  // mode 분기 이전에 배치 — 취득시 기준시가 요구 전에 조기 차단(UX).
  const isLandInherited = asset.acquisitionCause === "inheritance";
  const isBuildingInherited = asset.gbBuildingAcquisitionCause === "inheritance";
  if (isLandInherited || isBuildingInherited) {
    // V2: 상속 파트는 추계 불가 — **파트 축**으로 판정한다(O-3).
    if (isLandInherited && landMode !== "actual") return blockEstimation("토지", "상속");
    if (isBuildingInherited && buildingMode !== "actual") return blockEstimation("건물", "상속");
    /**
     * ✅ **증축 차단을 해제했다** (2026-08-07). 종전 사유는 「상속 평가액 배정 경로가 2파트
     * 전제다」였고 **맞는 서술이었다** — 3-way 경로가 `applyPartAcqModes`를 건너뛰어 평가액이
     * 계산에 도달하지 못했다(실측: 평가액 8억 소실, 산출세액 204,090,000 → 313,290,000).
     * 그 차단은 침묵 과대과세를 막는 정당한 방어였다.
     *
     * 이제 3-way도 2-way와 **같은 함수**로 파트별 실지거래가액을 적용한다
     * (`general-building-extension.ts` Step 2.5). ⇒ 배정 경로가 생겼으므로 차단을 푼다.
     *
     * ⚠️ **부분 상속 × 증축은 아직 dead-end다** — V-5(부분 상속은 분리 ON 요구)와
     *    V-3(증축 × 분리 ON 차단)이 정면 충돌한다. 아래 V-5가 그 조합을 계속 막는다.
     *    계획서 `transfer-gb-inheritance-extension-3part.plan.md` §5 Phase 2.
     */
    /**
     * V-5 **부분 상속은 분리 ON을 요구한다** (Phase 2 신설).
     *
     * 종전 V1은 부분 상속을 통째로 차단했다(「한쪽만 상속인 조합은 아직 지원하지 않습니다」).
     * 파트 축 배선이 갖춰져 그 차단은 풀지만, **분리 OFF**에서는 여전히 성립하지 않는다.
     *
     * 🔴 **사유 정정**(2026-08-08) — 종전 주석은 「이중계상」이라고 적었으나 실측하면 이중으로
     *    세는 일은 일어나지 않는다. 실체는 **상속 평가액의 소실**이다. 실가 경로의 두 AND
     *    게이트(`acquisitionByInheritance && buildingAcquisitionByInheritance` · `hasBothPartPrices`)가
     *    부분 상속 + 분리 OFF에서 **둘 다 false**로 떨어져 — 비상속 파트는 파트 칸이 화면에
     *    없어 값이 없다 — 자산 단위 총액의 기준시가 안분만 남고 평가액은 버려진다.
     *    실측: 상속 신호를 실어도 신호가 **아예 없는 경우와 결과가 완전히 같다**. 사용자가
     *    남은 자산 단위 칸에 건물분만 넣으면 **147,000,000원 과대과세**가 된다.
     *    anchor: `gb-partial-inheritance-split-off-grounds.anchor.test.ts`.
     *
     * 고칠 대상이 엔진의 배정 규칙이 아니라 **입력 모델**이라 차단이 정답이다 — 분리 OFF의
     * 취득가액 칸은 「토지·건물 **일괄**」이라는 하나의 뜻이고, 부분 상속에서 그것을 「비상속
     * 파트의 취득가액」으로 다시 읽으면 같은 필드가 문맥에 따라 두 의미가 된다(3중 mirror 위반).
     * 상속으로 한쪽만 취득했다면 두 파트의 취득 시점이 실제로 다르므로, 분리 ON은
     * 사용자에게도 사실에 맞는 입력이다(§95④도 파트별 취득일을 요구한다).
     */
    if (isLandInherited !== isBuildingInherited && !isSeparate) {
      return fieldError("hasSeperateLandAcquisitionDate", `${label}: 토지·건물 중 한쪽만 상속으로 취득했다면 「토지·건물 취득일 다름」을 켜고 파트별로 입력하세요. (상속분은 상속개시일 평가액, 나머지는 그 파트의 실지거래가액)`);
    }
    const decedentIssue = validateGbDecedentDates(asset, label); // D1·D3 (2026-09-30) — 화면 순서: 날짜 → 평가액
    if (decedentIssue) return decedentIssue;
    /**
     * V3·V4 상속개시일 평가액 — **상속 파트만** 요구한다(Phase 2에서 파트별로 정정).
     * 자동 안분 fallback 금지(mirror-pattern·API 변환과 동일 소스).
     * ⚠️ 종전에는 둘 다 요구했다 — C1 전용이라 성립했으나, 부분 상속에서는 비상속 파트의
     *    평가액을 묻는 **거짓 차단**이 된다.
     */
    if (isLandInherited && !parseAmount(asset.publishedValueAtInheritance)) {
      return fieldError("publishedValueAtInheritance", `${label}: 상속개시일 토지 평가액을 입력하세요. (취득원인 「상속」 → 「취득가액 의제 특례」에서 평가방법을 고르면 「상속세 신고가액 (토지분)」 칸이 나옵니다. 건물분은 합산하지 마세요 — 아래 「상속개시일 건물 신고가액」에 따로 입력합니다)`);
    }
    if (isBuildingInherited && !parseAmount(asset.gbBuildingInheritedValue)) {
      return fieldError("gbBuildingInheritedValue", `${label}: 상속개시일 건물 신고가액을 입력하세요.`);
    }
    /**
     * V-6 **미공시 시기 상속은 ② 비교값(취득시 기준시가)을 요구한다** (Phase 3 신설).
     *
     * 「소득세법 시행령」 제163조 제9항 **단서**는 두 경우에 평가액과 §164 가액 중 **많은 금액**을
     * 취득가액으로 한다 — 1호(1990.8.30. 개별공시지가 고시 전 상속 **토지**, §164④),
     * 2호(건물 기준시가 고시 전 상속 **건물**, §164⑤). 비교 대상이 없으면 **비교 자체가
     * 성립하지 않아** 평가액이 그대로 쓰이고, 그것이 더 작으면 조용히 과대과세가 된다
     * (실측 86,265,000원 — 계획서 §2).
     *
     * ⚠️ **게이트 밖에서는 요구하지 않는다.** 상속 파트는 V2가 실가를 강제하므로 아래 V-5
     *    (환산 파트만 기준시가 요구)에 걸리지 않는다 — 그래서 여기서 따로 받아야 하고,
     *    동시에 게이트 밖까지 요구하면 **쓰이지 않는 값을 강요하는 거짓 차단**이 된다.
     * ⚠️ 경계는 파트마다 다르다(토지 1990-08-30 · 건물 취득연도 2000/2001) — API 변환과
     *    **같은 술어**를 쓴다(`transfer-tax-api-gb.ts`).
     */
    if (
      isLandInherited &&
      partAcquisitionDates(asset).land < LAND_PRICE_NOTICE_START &&
      !effectiveGbLandPriceAtAcq(asset, formTransferDate ?? "")
    ) {
      return fieldError("gbAcqLandPricePerSqm", `${label}: 취득시 토지 공시지가를 입력하세요. 1990.8.30. 개별공시지가 고시 전 상속 토지는 상속개시일 평가액과 §164④ 가액 중 **많은 금액**이 취득가액입니다 (소득세법 시행령 §163⑨1호).`);
    }
    // 조건은 ⑤ 칸 노출과 **같은 술어**(G2) — 갈리면 칸 없는 차단이 된다
    if (isBuildingInherited && needsGbSec1639BuildingStdPrice(asset) && !parseAmount(asset.gbAcqBuildingValue)) {
      return fieldError("gbAcqBuildingValue", `${label}: 취득시 건물기준시가 총액을 입력하세요. 건물 기준시가 고시 전 상속 건물은 상속개시일 평가액과 §164⑤ 가액 중 **많은 금액**이 취득가액입니다 (소득세법 시행령 §163⑨2호). [건물 기준시가 계산]으로 산정할 수 있습니다.`);
    }
  }

  // ── §163⑨ 증여 취득가액 직접 산정 (Phase 2 — block 방식) ──
  // 증여받은 자산은 증여일 현재 상증법 §60~66 평가액(증여 신고가액)을 취득당시 실지거래가액으로
  // 본다(§163⑨) → 취득가액 "확인 가능" → §166③ 환산·§163⑥ 개산공제 배제. 증여 신고가액은
  // 항상 확인 가능하므로 환산 자체가 법적 불필요 → 환산·증축 조합을 차단하고 실가(신고가액=취득가액)를 강제.
  // 상속과 달리 별도 신고가액 필드 없이 fixedAcquisitionPrice→actual 경로로 §166⑥ 안분되므로
  // 자산별 reported 분리(gbBuildingInheritedValue 등) 불요.
  // 🔴 1985 하한 제거(2026-08-07) — §163⑨에는 「의제취득일」 조건이 없고, §176조의2④는
  //    나목 계열이라 가목(§163⑨)이 확인되면 도달하지 않는다(법 §97①1호 단서).
  //    근거·실측은 `transfer-tax-api-gb.ts`의 상속 게이트 주석과 계획서
  //    `transfer-gb-pre1985-163-9.plan.md`.
  const isLandGift = asset.acquisitionCause === "gift";
  const isBuildingGift = asset.gbBuildingAcquisitionCause === "gift";
  if (isLandGift || isBuildingGift) {
    // 증여 파트도 추계 불가 — **그 파트만** 제약된다(O-3). 상속과 달리 부분 증여가 허용되므로
    // 「토지 매매 + 건물 증여」에서 토지 환산은 정당하다(토지는 §163⑨ 대상이 아니다).
    if (isLandGift && landMode !== "actual") return blockEstimation("토지", "증여");
    if (isBuildingGift && buildingMode !== "actual") return blockEstimation("건물", "증여");
    /**
     * ✅ **증축 차단 해제** (2026-08-07) — 상속 게이트와 같은 근거다(위 주석).
     * 증여 파트도 §163⑨ 평가액이 파트 취득가액 슬롯으로 실리고, 3-way 경로가 이제 그것을
     * 읽는다. 증축분(건물2)은 §163⑨ 대상이 아니다 — 증축 취득원인은 매매·자가증축뿐이다
     * (아래 「증축 취득원인을 선택하세요」 검증이 그 전제다).
     */
    /**
     * 증여 신고가액은 **분리 OFF에서만** 자산 단위 칸으로 받는다(O-3 dead-end 해소).
     *
     * 분리 ON에서는 자산 단위 취득가액 칸이 화면에서 사라진다(`hideAssetAcqAxis` —
     * probe 실측 0개). 그 칸을 요구하면 **입력할 방법이 없는 차단**이 된다
     * (`feedback_ui_gate_removes_sole_input_path`). 파트별 실지거래가액은 아래 V-7이 요구하므로
     * 검증 공백도 생기지 않는다.
     */
    if (!isSeparate && !parseAmount(asset.fixedAcquisitionPrice)) {
      return fieldError("fixedAcquisitionPrice", `${label}: 증여 신고가액(취득가액)을 입력하세요. 증여일 평가액을 취득당시 실지거래가액으로 사용합니다. (소득세법 시행령 §163⑨)`);
    }
    /**
     * V-7g **증여도 §163⑨ 단서의 §164 max를 받는다** (Phase 3 확장).
     *
     * 같은 항 본문이 「**상속 또는 증여**받은 자산」을 대상으로 하고, 단서 1호·2호도
     * 「상속 또는 **증여**받은 토지/건물」이라고 쓴다. 상속과 같은 두 가지를 요구한다:
     *
     *   (a) **② 비교값**(취득시 기준시가) — 없으면 비교가 성립하지 않아 신고가액이 그대로
     *       쓰이고, 그것이 더 작으면 조용히 과대과세가 된다(실측 86,265,000원).
     *   (b) **분리 ON** — 조문은 「자산별」 비교를 요구하는데, 분리 OFF에서는 증여 신고가액이
     *       **자산 단위 총액**으로만 들어와 파트별 ①을 알 수 없다. 상속은 전용 필드가 있어
     *       이 제약이 없다.
     *
     * ⚠️ 게이트 밖에서는 둘 다 요구하지 않는다 — 단서는 두 경우에 한정된다(거짓 차단 금지).
     */
    const landGiftSec164 = isLandGift && partAcquisitionDates(asset).land < LAND_PRICE_NOTICE_START;
    const buildingGiftSec164 =
      isBuildingGift && isBeforeBuildingStdPriceNotice(asset.acquisitionDate);
    if (landGiftSec164 || buildingGiftSec164) {
      if (!isSeparate) {
        return fieldError("hasSeperateLandAcquisitionDate", `${label}: 증여일이 기준시가 고시 전이라 토지·건물의 증여 신고가액을 **파트별로 나누어 입력하세요** — 「토지·건물 취득일 다름」을 켜면 파트별 칸이 열립니다. 각 파트의 신고가액과 §164 가액 중 많은 금액이 취득가액이기 때문입니다 (소득세법 시행령 §163⑨1호·2호).`);
      }
      if (landGiftSec164 && !effectiveGbLandPriceAtAcq(asset, formTransferDate ?? "")) {
        return fieldError("gbAcqLandPricePerSqm", `${label}: 취득시 토지 공시지가를 입력하세요. 1990.8.30. 개별공시지가 고시 전 증여 토지는 증여 신고가액과 §164④ 가액 중 **많은 금액**이 취득가액입니다 (소득세법 시행령 §163⑨1호).`);
      }
      // 분리 ON에서만 여기 온다 — ⑤ 칸 노출과 같은 술어(G2)
      if (buildingGiftSec164 && needsGbSec1639BuildingStdPrice(asset) && !parseAmount(asset.gbAcqBuildingValue)) {
        return fieldError("gbAcqBuildingValue", `${label}: 취득시 건물기준시가 총액을 입력하세요. 건물 기준시가 고시 전 증여 건물은 증여 신고가액과 §164⑤ 가액 중 **많은 금액**이 취득가액입니다 (소득세법 시행령 §163⑨2호). [건물 기준시가 계산]으로 산정할 수 있습니다.`);
      }
    }
  }
  // R8·R9 (A2) — I3′보다 먼저: 이월과세 파트 × 감정·매매사례(stale) · 증축 × 자산 단위 감정·매매사례(Q-A3)
  const modeBlockIssue =
    validateGbCarryoverPartModes(asset, label, landMode, buildingMode) ??
    validateGbExtensionUnifiedEstimate(asset, label, landMode);
  if (modeBlockIssue) return modeBlockIssue;
  const bundledIssue = validateGbBundledAcquisitionPrice(asset, label, landMode, buildingMode); // I3′ (2026-09-30)
  if (bundledIssue) return bundledIssue;

  // ── 파트별 취득 입력 검증 (2026-08-05 P6) ─────────────────────────────
  // 계획서 §3.5. `isSeparate`·`landMode`·`buildingMode`는 상속·증여 게이트가 쓰도록
  // **위에서** 도출한다(O-3) — 여기서 다시 선언하지 않는다.
  if (isSeparate) {
    /**
     * 🗑 **V-4(부담부증여 × 분리 ON) 차단을 삭제했다** (2026-08-08).
     *
     * 그 차단은 **한 번도 실행되지 않는 코드**였다 — 부담부증여는 위 `isBurdenedGiftGB` 분기가
     * 자체 검증을 마치고 `return null`로 빠져나가므로 여기까지 오지 않는다(실측: 분리 ON·OFF
     * 모두 `null`). 즉 이 조합은 **처음부터 열려 있었고**, 계획서 §9-6의 「그대로 막는다」는
     * 서술은 관찰부터 틀렸다.
     *
     * 되살리면 안 된다 — 사유였던 「§159가 자동 산정하므로 파트 분리가 성립하지 않는다」가
     * **축을 혼동한 것**이기 때문이다. 「소득세법 시행령」 제159조는 표제 그대로 「부담부증여에
     * 대한 **양도차익의 계산**」이라 채무비율로 정하는 것은 **양도가액·취득가액**뿐이다.
     * 보유기간은 같은 법 제95조 제4항이 「**그 자산의 취득일**부터 양도일까지」로 따로 정하고,
     * 토지와 건물은 제94조 제1항 제1호가 **별개 자산**으로 열거한다.
     * ⇒ 취득가액이 자동이라는 사실은 파트별 보유기간을 배제하지 않는다.
     *
     * 라우트 실가 경로는 이미 파트별로 맞게 계산한다(`landCardDate`/`buildingCardDate`) —
     * 토지 1998 · 건물 2023이면 750,312,627원이고, 단일 날짜로 몰았을 때의 740,219,533 ·
     * 1,017,002,802 어느 쪽과도 다르다. 차단은 사용자를 그 **틀린 두 값 중 하나로** 몰았다.
     * anchor: `gb-burdened-gift-split-date.anchor.test.ts`.
     *
     * ⚠️ 이 해제는 **취득일 축에 한정**된다. 파트별 취득가액·산정방식은 §159가 정하므로
     *    화면에서 숨긴다(`LandBuildingSplitSection.tsx:397`) — 남겨 두면 「입력했는데 세액이
     *    그대로」인 칸이 된다(위 anchor의 세 번째 케이스가 그 불변식을 고정한다).
     * ⚠️ `isSplitPayloadActive`(transfer-tax-api-split.ts:42)의 부담부증여 제외는 **양도가액 축**
     *    근거이고 여기와 다른 축이다 — 일반건물 payload(`transfer-tax-api-gb.ts`)는 그 게이트를
     *    거치지 않고 파트 취득일을 항상 싣는다.
     */
    /**
     * ✅ **V-3(증축 × 분리 ON) 차단을 해제했다** (2026-08-08 — Phase 2).
     *
     * 종전 사유는 「증축은 3파트 축이라 2분할과 섞이지 않는다」였는데, 실제 갭은 **하나**였다 —
     * 3-way 카드 생성부가 토지 카드에도 `input.acquisitionDate`(= **건물** 취득일)를 써서
     * `landAcquisitionDate`가 계산에 도달하지 않았다. payload는 값을 싣고 있었다
     * (`route-helper.ts:127`). #1137의 파트 가액과 같은 모양이다.
     *
     * 실측(토지 1995 · 건물 2020 · 2026 양도): 장기보유특별공제 합이 **81,999,999**로
     * 「토지도 2020」인 경우와 **정확히 같았다** — 토지의 31년 보유가 6년으로 계산됐다
     * (분리 ON·증축 OFF 대조군 245,587,665). 그 갭을 메웠으므로 차단을 푼다
     * (`general-building-extension.ts`의 `landAcqDate`).
     *
     * 파트별 취득**방식·가액**은 #1137의 Step 2.5가 이미 처리한다.
     *
     * ⚠️ 이 해제로 **부분 상속·증여 × 증축**이 열린다 — V-5가 요구하는 분리 ON과
     *    이 차단이 정면 충돌해 종전에는 dead-end였다.
     * 계획서: `docs/02-design/features/transfer-gb-inheritance-extension-3part.plan.md` §5
     */
    // V-1 파트 취득일 — 두 칸 모두 필요하다(§95④ 「그 자산의 취득일」).
    if (!asset.landAcquisitionDate) return fieldError("landAcquisitionDate", `${label}: 토지 취득일을 입력하세요.`);
    if (!asset.acquisitionDate) return fieldError("acquisitionDate", `${label}: 건물 취득일을 입력하세요.`);

    /**
     * V-8 자산 단위 자본적지출은 **두 파트가 모두 환산일 때만** 쓸 수 있다(O-1 해소 — 2026-08-05).
     *
     * §97②2호는 파트별로 규칙이 갈린다 — 실가 파트는 같은 항 **1호**(실지거래가액 + 자본적지출
     * **가산**), 환산 파트는 **2호 단서**(가목↔나목 **택일**). 자산 단위 한 칸으로는 어느 파트에
     * 귀속되는 지출인지 알 수 없어 조문대로 계산할 수 없다.
     *
     * 종전에는 이 조합을 통째로 막았는데(P7), 지금은 파트별 칸이 열리므로 **그쪽으로 안내**한다.
     * 자동 안분으로 메우지 않는 이유는 §100② 후문이 「**공통되는** 취득가액과 양도비용」만 안분
     * 대상으로 들고 **자본적지출을 열거하지 않기** 때문이다(메모리 `feedback_no_silent_apportion_fallback`).
     */
    const bothEstimated = landMode === "estimated" && buildingMode === "estimated";
    if (!bothEstimated && parseAmount(asset.capitalExpenditure)) {
      return fieldError("capitalExpenditure", `${label}: 토지·건물의 취득가액 산정 방식을 따로 정했으면 자본적지출도 토지분·건물분 칸에 각각 입력하세요. 자산 전체 칸은 두 파트가 모두 환산취득가액일 때만 쓸 수 있습니다 (소득세법 §97②2호는 실가 파트는 가산, 환산 파트는 가목·나목 택일이라 귀속 파트를 알아야 합니다).`);
    }

    /**
     * V-7 비-환산 파트의 실지거래가액 — 엔진이 던지기 전에 차단한다(같은 조건).
     *     별개 취득은 총액이 실재하지 않아 잔액 도출이 불가능하다(§97①1호·§114⑦).
     *
     * ⚠️ 제외 대상은 **상속 파트뿐**이다 (2026-08-07 정정).
     *
     *    상속 파트의 취득가액은 route helper가 `inheritedLandValue`/`inheritedBuildingValue`로
     *    **override**하므로 파트 취득가액 칸이 계산 어디에도 쓰이지 않는다 — 실측으로
     *    999,999,999를 넣어도 세액이 변하지 않았다. 요구하면 거짓 차단이고, 받아 두면
     *    「적었는데 무시」가 된다(상속 평가액 자체는 위 V3·V4가 받는다).
     *
     * 🔴 **증여 파트에는 그 override가 없다.** 증여 평가액 전용 payload 필드가 존재하지 않아
     *    (`giftedLandValue` 등 grep 0건) 파트 취득가액 칸이 **그대로 소비된다**. 종전에는
     *    O-3이 술어 하나로 상속과 증여를 묶었고, 같은 커밋이 자산 단위 요구도 `!isSeparate`로
     *    걷어내 **분리 ON + 증여 파트는 취득가액을 아무도 요구하지 않았다** — 실측 취득가액
     *    0·0으로 통과, 산출세액 500,567,775(정상 224,840,590 대비 275,727,185원 과대).
     *    O-3 이전에는 dead-end(차단)였으므로 실패 모드가 나빠진 회귀였다
     *    (`feedback_shared_predicate_argument_parity`).
     *
     *    이 요구는 O-3이 **문서화한 설계 그대로**다 —
     *    `gb-inheritance-gift-part-axis.anchor.test.ts:149`가 이미 「파트별 실지거래가액은
     *    V-7이 요구하므로 검증 공백도 없다」고 적어 두었다.
     */
    const landOverriddenByInheritance = isLandInherited;
    const buildingOverriddenByInheritance = isBuildingInherited;
    /** 증여 파트는 그 파트의 증여 신고가액이 취득가액이다(§163⑨) — 문구를 나눈다. */
    const partPriceError = (part: "토지" | "건물", byGift: boolean, isAppraisal: boolean) => {
      const isLandPart = part === "토지";
      return fieldError(isLandPart ? "landAcquisitionPrice" : "buildingAcquisitionPrice", byGift
        ? `${label}: ${part} 증여 신고가액(취득가액)을 입력하세요. 증여일 평가액을 취득당시 실지거래가액으로 사용합니다 (소득세법 시행령 §163⑨).`
        : isAppraisal
          ? `${label}: ${part} 감정가액을 입력하세요. 별개 취득이라 총액에서 자동 계산되지 않습니다 (소득세법 §97①1호·§114⑦).`
          : `${label}: ${part} 취득가액을 입력하세요. 별개 취득이라 총액에서 자동 계산되지 않습니다 (소득세법 §97①1호).`);
    };
    // R1 — 실거래가·감정가액 파트는 `*AcquisitionPrice`가 값이다. 매매사례 파트는 이 칸을 읽지 않는다(R2가 `*SalesCaseValue`를 요구).
    //      종전엔 `!== "estimated"`라 매매사례 파트에도 이 칸을 요구했다 — UI에 없는 칸이라 A1 이후 거짓 차단이 된다.
    const readsOwnPrice = (m: typeof landMode) => m === "actual" || m === "appraisal";
    if (
      !landOverriddenByInheritance &&
      readsOwnPrice(landMode) &&
      !parseAmount(asset.landAcquisitionPrice)
    ) {
      return partPriceError("토지", isLandGift, landMode === "appraisal");
    }
    if (
      !buildingOverriddenByInheritance &&
      readsOwnPrice(buildingMode) &&
      !parseAmount(asset.buildingAcquisitionPrice)
    ) {
      return partPriceError("건물", isBuildingGift, buildingMode === "appraisal");
    }
    // R2 — 매매사례 파트의 `*SalesCaseValue` (④ F-1 · ⑫ I2와 같은 칸)
    const salesCaseIssue = validateGbPartSalesCaseValues(asset, label, landMode, buildingMode);
    if (salesCaseIssue) return salesCaseIssue;
  }

  // ⑧ 정합성 가드(삭제): 4가지 조합 모두 허용 — useEstimatedAcquisition 강제 조건 제거.
  // 기존 코드: gbHasExtension && !useEstimatedAcquisition 차단 → 사례 33 실가+증축 조합 불가 버그.
  // 4번째 라디오 onClick이 useEst=false 설정하므로 이 가드가 있으면 실가+증축 차단됨.

  // 환산취득가 모드 OR 사례 33 일괄 모드(실가+증축) 공통: 취득시 기준시가·건물 취득원인 검증.
  // 두 모드 모두 풀세트 payload(취득시 기준시가 + buildingAcquisitionCause)가 필요.
  if (partNeedsOwnAcqStd(landMode) || partNeedsOwnAcqStd(buildingMode) || asset.gbHasExtension) {
    // 건물 연면적 — 환산 모드에서만 필수 (사례 33 일괄에서는 buildingFootprintArea로 대체 가능)
    if (asset.useEstimatedAcquisition && !parseDecimal(asset.gbBuildingArea))
      return fieldError("gbBuildingArea", `${label}: 건물 연면적을 입력하세요.`);
    /**
     * V-5 취득시 기준시가 — **환산 파트만** 요구한다(2026-08-05 P6). 단 §99-164-10 최초공시가 적용되면 **실가 파트도** 요구한다 —
     * 환산주택가격 분자가 토지·건물 두 항이라 실가 파트 값이 비면 한 항이 0으로 엔진에 도달한다(F-1, 2026-12-12).
     * 종전에는 자산이 환산이면 토지·건물 둘 다 요구했으나, 파트별 모드에서는
     * 실가 파트의 기준시가가 계산 어디에도 쓰이지 않는다 — 요구하면 거짓 차단이다
     * (`requiresAcqStdPricePart`와 같은 취지 · dead-end 금지).
     * ⚠️ 증축(3파트)은 종전대로 둘 다 필요하다 — 안분 분모를 구성한다.
     */
    // 비-actual 파트(환산·감정·매매사례)는 자기 취득시 기준시가가 개산공제·환산 base다 — ④·⑫와 같은 leaf(A1 F-4).
    // §99-164-10 환산이 적용되면 분자가 토지·건물 **두 항**이라 실가 파트 값도 필요하다 — ④·⑫와 같은 술어(`gbFirstDisclosureAppliesToAsset`).
    const fdHere = gbFirstDisclosureAppliesToAsset(asset);
    const needLandStd = partNeedsOwnAcqStd(landMode) || asset.gbHasExtension || fdHere;
    const needBuildingStd = partNeedsOwnAcqStd(buildingMode) || asset.gbHasExtension || fdHere;
    if (needLandStd && !parseAmount(asset.gbAcqLandPricePerSqm))
      return fieldError("gbAcqLandPricePerSqm", `${label}: 취득시 토지 공시지가를 입력하세요.`);
    if (needBuildingStd && !parseAmount(asset.gbAcqBuildingValue))
      return fieldError("gbAcqBuildingValue", `${label}: 취득시 건물기준시가 총액을 입력하세요.`);
    // (V-5의 「실가 파트는 요구하지 않는다」는 **환산 경로 안에서만** 유효하다.
    //  두 파트가 모두 실가인 경우는 아래 V-5b가 따로 판정한다 — 그 경로는 취득 축 안분에
    //  취득시 기준시가를 **쓴다**(2026-08-07 P-2).)

    /**
     * (a) 건물 취득원인 미선택 차단.
     *
     * ⚠️ **세 곳이 같이 움직인다** (2026-09-05 · Q09에서 `carryover_gift` 추가):
     *    ⑤ `toBuildingCause`(GeneralBuildingAcquisitionCards) ·
     *    ③ `validBuildingCauses`(calc-wizard-asset-migrate-phase3) · 여기 ⑧.
     *    ⑫(`transfer-tax-building-schemas.ts:195`)는 이미 5종을 전부 받는다.
     *    한 곳만 넓히면 「UI는 고를 수 있는데 ⑧이 막는」 dead-end가 된다 —
     *    실제로 이 목록이 낡아 E2E `general-building-carryover` 2건이 죽었다.
     */
    const validBuildingCauses = [
      "purchase",
      "inheritance",
      "gift",
      "carryover_gift",
      "newConstruction",
    ];
    if (
      !asset.gbBuildingAcquisitionCause ||
      !validBuildingCauses.includes(asset.gbBuildingAcquisitionCause)
    ) {
      return fieldError("gbBuildingAcquisitionCause", `${label}: 건물 취득원인을 선택하세요 (매매·상속·증여·이월과세(증여)·신축(자가건축) 중).`);
    }
    // (b) 신축(자가건축) + 건물 취득일 미입력 차단
    if (asset.gbBuildingAcquisitionCause === "newConstruction") {
      if (!asset.acquisitionDate) {
        return fieldError("acquisitionDate", `${label}: 신축(자가건축) 취득원인을 선택했습니다. 건물 취득일(영 §162①4호 빠른 날 — 사용승인서 교부일·사실상 사용일·임시사용승인일 중)을 입력하세요.`);
      }
      // 건물 취득일은 토지 취득일 이후여야 함
      const { land: landDate } = partAcquisitionDates(asset);
      if (landDate && asset.acquisitionDate < landDate) {
        return fieldError("acquisitionDate", `${label}: 건물 취득일은 토지 취득일(${landDate}) 이후여야 합니다.`);
      }
    }
  }

  /**
   * 🔴 V-5b 실가 경로의 **취득시 기준시가** — 2026-08-07 P-2 신설.
   *
   * 두 파트가 모두 실가면 엔진이 **실가 경로**(`general-building-route-actual.ts`)로 간다.
   * 그 경로는 이제 일괄 취득가액·자본적지출을 **취득시** 기준시가 비율로 안분한다
   * (「소득세법」 제100조 제2항 본문 「**취득 당시**」). 종전에는 양도시 비율을 썼고, 그래서
   * V-5가 「실가 파트의 기준시가는 계산 어디에도 쓰이지 않는다」고 적을 수 있었다 —
   * **그 전제가 바뀌었다.**
   *
   * ⚠️ **엔진 `requireAcqStd`와 같은 조건이어야 한다.** 어긋나면
   *    「validate 통과 → 엔진 throw」 또는 그 반대가 된다(메모리 `feedback_validation_sync_8th_point`).
   *
   * ⚠️ **거짓 차단 금지** — 취득 축 안분이 실제로 없는 경우는 요구하지 않는다:
   *    · 파트별 실지취득가액이 **둘 다** 있으면 취득가액은 안분하지 않는다
   *    · 자본적지출이 없거나, 있어도 파트별 직접 귀속이 **둘 다** 있으면 안분하지 않는다
   */
  if (landMode === "actual" && buildingMode === "actual" && !asset.gbHasExtension) {
    // 🔑 UI(`GeneralBuildingBlock.tsx` `showAcqStdPrice`)·엔진(`requireAcqStd`)과 **같은 술어**다.
    //    각자 재기술하면 「칸이 없는데 차단」 또는 「차단 안 하는데 엔진이 throw」가 된다.
    if (needsGbActualAcqStdPrice(asset)) {
      if (!parseAmount(asset.gbAcqLandPricePerSqm))
        return fieldError("gbAcqLandPricePerSqm", `${label}: 취득시 토지 공시지가를 입력하세요 — 취득가액·자본적지출을 토지·건물로 나누는 기준입니다 (소득세법 §100② 취득 당시 기준시가).`);
      if (!parseAmount(asset.gbAcqBuildingValue))
        return fieldError("gbAcqBuildingValue", `${label}: 취득시 건물기준시가 총액을 입력하세요 — 취득가액·자본적지출을 토지·건물로 나누는 기준입니다 (소득세법 §100② 취득 당시 기준시가).`);
    }
  }

  /**
   * V-6 신축(자가건축) — **취득가액 산정 방식과 무관하게** 건물 취득일이 필요하다.
   * 종전에는 환산·증축 게이트 안에만 있어 실거래가 모드에서는 요구도 검증도 하지 않았다
   * (계획서 §1.3). 「소득세법 시행령」 제162조 제1항 제4호의 빠른 날이 §114조의2① 가산세
   * 5년 판정의 기산일이기도 하다.
   */
  if (asset.gbBuildingAcquisitionCause === "newConstruction" && !asset.acquisitionDate) {
    return fieldError("acquisitionDate", `${label}: 신축(자가건축) 취득원인을 선택했습니다. 건물 취득일(영 §162①4호 빠른 날 — 사용승인서 교부일·사실상 사용일·임시사용승인일 중)을 입력하세요.`);
  }

  // 공통 취득일 검증
  if (!asset.acquisitionDate) return fieldError("acquisitionDate", `${label}: 취득일을 입력하세요.`);

  /**
   * V-9 일부 양도(O-4 · 2026-08-12) — 「양도분 취득가액이 구분되는가」 선택 강제.
   *
   * 실거래가 모드는 엔진이 「전체 → 양도분」 축소를 하지 않으므로 사용자가 **양도분 대응**
   * 금액을 넣어야 정답이 된다. 전체 취득가액을 그대로 넣으면 양도차익이 과소 계상되고
   * 시스템이 그것을 감지할 수 없다(「자동 안분 fallback 금지 — 미입력은 차단」 정책).
   *
   * ⚠️ **`transfer-tax-validate-asset.ts`의 같은 규칙은 일반건물에 닿지 않는다** —
   *    그 파일 `:165`가 일반건물을 이 함수로 early return시키기 때문이다. 거기 있는
   *    `partialConfirmed`는 `acquisitionArea`/`transferArea` 2칸을 보는데 일반건물은
   *    `gbLandArea` 단일 필드를 쓴다(`AssetAreaGeneralBuilding`) ⇒ `NaN > NaN` = false.
   *    그래서 같은 보호를 **여기에** 둔다(메모리 `feedback_validation_sync_8th_point`).
   *
   * 일반건물은 **토글 ON 자체가 일부양도 확정**이라 중간 상태 게이트가 필요 없다.
   *
   * ⚠️ 증축이 있어도 요구한다. 그 경우 `fixedAcquisitionPrice`는 「토지+원건물 **일괄**」이고
   *    엔진이 §166⑥으로 토지·건물1에 나누지만, 그것은 **부분 간 배분**이지
   *    「전체 → 양도분」 축소가 아니다 — 두 축은 순차로 겹친다.
   * ⚠️ 환산·감정·매매사례는 요구하지 않는다 — 면적·기준시가를 양도분으로 입력하면
   *    환산취득가가 그대로 양도분 기준이 된다(면적은 취득·양도 곱셈에서 약분된다).
   */
  if (
    (asset.areaScenario ?? "same") === "partial" &&
    !asset.useEstimatedAcquisition &&
    !asset.isAppraisalAcquisition &&
    !asset.isSalesCaseAcquisition &&
    parseAmount(asset.fixedAcquisitionPrice) > 0 &&
    !asset.partialAcqDistinct
  ) {
    return fieldError("partialAcqDistinct", `${label}: 일부 양도 — 「양도분 취득가액이 구분되는가」를 선택하세요. 전체 취득가액을 그대로 입력하면 양도차익이 과소 계상됩니다. (③ 취득정보)`);
  }

  // 이전 입력 형식 필요경비 × 환산·혼합 — 실가 경로만 읽어 침묵 누락된다(계획서 gb-legacy-direct-expense-estimated-mixed Q-1 a). 증축은 아래 전용 규칙이 맡는다.
  if (gbLegacyExpenseUnused(asset)) return fieldError("directExpenses", `${label}: ${GB_LEGACY_EXPENSE_UNUSED_MESSAGE}`);

  // ⑧ 사례 33: 증축(gbHasExtension=true) 추가 검증
  if (asset.gbHasExtension) {
    /**
     * 사례 33 일괄 모드(실가+증축): 일괄 취득가 필수.
     *
     * ⚠️ **상속 파트는 제외한다** (2026-08-07). 상속은 토지·건물1의 취득가액을 일괄 칸이 아니라
     * §163⑨ 평가액 칸(`publishedValueAtInheritance`·`gbBuildingInheritedValue`)으로 받고,
     * 그 값이 파트 취득가액 슬롯으로 실려 3-way 경로가 소비한다. 일괄 칸을 요구하면
     * **입력할 방법이 없는 차단**이 된다 — 화면에 그 칸이 없다
     * (`feedback_ui_gate_removes_sole_input_path`).
     *
     * 증여는 제외하지 않는다 — 증여 신고가액이 곧 `fixedAcquisitionPrice`다(분리 OFF 규약).
     *
     * ⚠️ **분리 ON도 제외한다** (2026-08-08 Phase 2). 분리 ON이면 자산 단위 취득가액 칸이
     *    화면에서 사라지고(`hideAssetAcqAxis`) 파트별 칸이 그 역할을 한다. 일괄 칸을 요구하면
     *    **입력할 방법이 없는 차단**이 된다(`feedback_ui_gate_removes_sole_input_path`).
     *    파트별 취득가액은 아래 V-7이 파트마다 따로 요구하므로 검증 공백도 없다.
     */
    if (
      !isSeparate &&
      !isLandInherited &&
      !isBuildingInherited &&
      !asset.useEstimatedAcquisition &&
      !parseAmount(asset.fixedAcquisitionPrice)
    )
      return fieldError("fixedAcquisitionPrice", `${label}: 토지·건물 일괄 취득가액을 입력하세요. (사례 33: 토지·원건물 일괄 실거래가)`);

    // 이전 입력 형식 필요경비 × 파트 가격 대체 — 엔진이 덮어써 사라진다(E-1 Q-5 a). 칸을 나눠 입력하게 한다.
    if (gbExtensionLegacyExpenseUnused(asset, formTransferDate))
      return fieldError("directExpenses", `${label}: 「직접 귀속 필요경비 — 이전 입력 형식」은 증축이 있고 토지·건물 취득가액이 파트별 금액(분리 입력·상속·증여 평가액)인 경우 계산에 쓰이지 않습니다. 금액을 「자본적지출」과 「양도비」 칸에 나눠 입력하고 이 칸은 비우세요.`);

    // 자본적지출 중 증축 전 지출액 — 증축분 배분이 지출 시점으로 갈린다(`gb-extension-capex-timing.plan.md` Q-1 a).
    const capexTimingIssue = gbCapexBeforeExtensionIssue(asset);
    if (capexTimingIssue) return fieldError(capexTimingIssue.field, `${label}: ${capexTimingIssue.message}`);

    // 공통 필수: 증축일
    if (!asset.gbExtensionDate)
      return fieldError("gbExtensionDate", `${label}: 증축일을 입력하세요.`);

    // 공통 필수: 증축 취득원인
    if (
      !asset.gbExtensionAcquisitionCause ||
      !["purchase", "newConstruction"].includes(asset.gbExtensionAcquisitionCause)
    )
      return fieldError("gbExtensionAcquisitionCause", `${label}: 증축 취득원인을 선택하세요 (매매·자가증축 중).`);

    // 모드별 필수 필드 분기
    const extMode = asset.gbExtensionAcquisitionMode || "estimated";
    if (extMode === "estimated") {
      // 환산취득가 모드: 건물2 기준시가 2종 필수
      if (!parseAmount(asset.gbTransferExtensionBuildingStdPrice))
        return fieldError("gbTransferExtensionBuildingStdPrice", `${label}: 양도시 건물2 기준시가 총액(원)을 입력하세요. ㎡당 단가가 아닌 총액(원)입니다.`);
      if (!parseAmount(asset.gbAcquisitionExtensionBuildingStdPrice))
        return fieldError("gbAcquisitionExtensionBuildingStdPrice", `${label}: 취득시(증축시) 건물2 기준시가 총액(원)을 입력하세요. ㎡당 단가가 아닌 총액(원)입니다.`);
    } else if (extMode === "actual") {
      /**
       * 🔴 **양도시 건물2 기준시가는 실가 모드에서도 필수다** (2026-08-12 D-1).
       *
       * 증축분을 실지거래가액으로 취득해도 **양도가액 안분**은 별개 축이다 —
       * 「소득세법」 제100조 제2항 · 같은 법 시행령 제166조 제6항의 3-way 안분 분모가
       * 「토지 + 건물1 + 건물2」 기준시가이기 때문이다. 이 값이 없으면 분모에서 건물2가 빠져
       * **건물2 양도가액이 0**이 된다(잔액 흡수).
       *
       * 🔑 ④ `buildExtensionInfo`·⑫ Zod superRefine과 **같은 축**이다. 하나만 고치면
       *    「검증 통과 ↔ 엔진 0 안분」 또는 「전송되는데 Zod가 막음」이 된다
       *    (`feedback_validation_sync_8th_point`).
       *
       * 검사 순서는 화면 순서를 따른다 — 실가 모드 UI는 「양도시 건물2 기준시가」 →
       * 「증축 실거래가」 → 「증축 실제 필요경비」 순으로 렌더한다.
       */
      if (!parseAmount(asset.gbTransferExtensionBuildingStdPrice))
        return fieldError("gbTransferExtensionBuildingStdPrice", `${label}: 양도시 건물2 기준시가 총액(원)을 입력하세요 — 양도가액을 토지·건물1·건물2로 나누는 안분 분모입니다 (소득세법 시행령 §166⑥). ㎡당 단가가 아닌 총액(원)입니다.`);
      // 실거래가 모드: 증축 실거래가 필수 (필요경비는 0 허용)
      if (!parseAmount(asset.gbExtensionActualAcquisitionPrice))
        return fieldError("gbExtensionActualAcquisitionPrice", `${label}: 증축 실거래가(원)를 입력하세요.`);
    } else {
      // 미선택 또는 알 수 없는 모드
      return fieldError("gbExtensionAcquisitionMode", `${label}: 증축분 취득방식(환산취득가/실거래가)을 선택하세요.`);
    }

    // 증축일 범위: max(토지취득일, 건물1취득일) 이후
    const { land: landAcqDate, building: buildingAcqDate } = partAcquisitionDates(asset);
    const minAcqDate =
      landAcqDate && buildingAcqDate
        ? landAcqDate > buildingAcqDate
          ? landAcqDate
          : buildingAcqDate
        : landAcqDate || buildingAcqDate;
    if (minAcqDate && asset.gbExtensionDate <= minAcqDate) {
      return fieldError("gbExtensionDate", `${label}: 증축일은 토지·건물1 취득일 중 늦은 날(${minAcqDate}) 이후여야 합니다.`);
    }

    // 증축일은 양도일 이전이어야 함
    if (formTransferDate && asset.gbExtensionDate >= formTransferDate) {
      return fieldError("gbExtensionDate", `${label}: 증축일은 양도일(${formTransferDate}) 이전이어야 합니다.`);
    }
  }

  // ── 사례 35: 주택→상가 용도변경 validation (사전법규재산 2022-684) ──
  if (asset.gbHouseToCommercialConversion === true) {
    if (!asset.gbConversionDate) {
      return fieldError("gbConversionDate", `${label}: 주택→상가 용도변경을 선택했습니다. 용도변경일을 입력하세요.`);
    }
    // 용도변경은 **건물**의 공부상 용도를 바꾸는 사건 → 하한은 건물 취득일(계획서 §3.6(4)).
    if (asset.acquisitionDate && asset.gbConversionDate < asset.acquisitionDate) {
      return fieldError("gbConversionDate", `${label}: 용도변경일은 건물 취득일(${asset.acquisitionDate}) 이후여야 합니다.`);
    }
    if (formTransferDate && asset.gbConversionDate > formTransferDate) {
      return fieldError("gbConversionDate", `${label}: 용도변경일은 양도일(${formTransferDate}) 이전이어야 합니다.`);
    }
    if (typeof asset.gbWasMultiHouseAtConversion !== "boolean") {
      return fieldError("gbWasMultiHouseAtConversion", `${label}: 용도변경 당시 그 주택이 장기보유특별공제에서 제외되는 중과 주택이었는지 선택하세요.`);
    }
  }

  /**
   * ── 사례 35 후속-1: §99-164-10 환산주택가격 3필드 필수 ──
   *
   * 🔑 **게이트가 「차단」에서 「무시」로 바뀌었다**(2026-08-13 · 계획서 §7.5 D-1).
   *
   * 종전에는 `!useEstimatedAcquisition`이면 **에러를 반환**했다. 그런데 모드 전환
   * (`CompanionAcqPurchaseBlock` `handleAcqBasisChange`)은 `gbHasFirstDisclosure`를
   * 되돌리지 않고, 토글은 환산 모드에서만 렌더된다 ⇒ 실거래가로 바꾼 순간 **끄는 UI가
   * 없는 채로 계산이 막혔다**(복구하려면 다시 환산을 골라야 함을 사용자가 알 수 없다).
   *
   * 형제 기능 §164⑦ PHD가 같은 상황을 이미 「잔존해도 무시」로 처리한다
   * (`transfer-tax-validate-asset.ts` — `if (usesPhd && isEstimated)`). 같은 계약으로 맞춘다.
   *
   * ⚠️ **PHD의 술어를 그대로 복제하지 않는다.** PHD는 플래그 축(`useEstimatedAcquisition`)인데
   *    일반건물은 토지·건물 파트 축이 있고 **API가 파트 축으로 payload를 싣는다**
   *    (`transfer-tax-api-gb.ts` `anyEstimated`). 플래그 축으로 검증하면 분리 취득 +
   *    파트만 환산에서 「validate는 통과시켰는데 Zod가 400」이 된다.
   *    ⇒ UI 노출·validate·API 세 층이 `isGbFirstDisclosureApplicable` 하나를 공유한다.
   *
   * 토지는 ㎡당 단가 × 면적으로 파생하되 구형 총액 입력을 fallback으로 받는다 —
   * **UI·API와 같은 순수 함수**를 쓴다(⑧ 규칙: fallback 있는 필드는 validate도 같은 fallback).
   */
  if (asset.gbHasFirstDisclosure === true && fdApplicable) {
    if (!parseAmount(asset.gbFirstDisclosurePrice)) {
      return fieldError("gbFirstDisclosurePrice", `${label}: 최초공시주택가격을 입력하세요 (§99-164-10).`);
    }
    if (!gbFirstDisclosureLandStdPriceOf(asset)) {
      return fieldError("gbFirstDisclosureLandPricePerSqm", `${label}: 최초공시 당시 토지 공시지가(원/㎡)를 입력하세요.`);
    }
    if (!parseAmount(asset.gbFirstDisclosureBuildingStdPrice)) {
      return fieldError("gbFirstDisclosureBuildingStdPrice", `${label}: 최초공시 당시 건물 기준시가를 입력하세요.`);
    }
  }

  // ── 양도 축(감정평가가액 · 구분양도 §100②) — 800줄 정책으로 분리(2026-08-13) ──
  return validateGbSaleAxis(asset, label, isBurdenedGiftGB, formTransferDate);
}
