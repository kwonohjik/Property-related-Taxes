/**
 * 12의2·구 12호 「법 §95④ 보유기간」 기산일의 **클라이언트 leaf** — 한시배제 창 게이트 5곳이 한 함수를 읽는다 (MHS2612-MS-16 · MHS2612-MS-24).
 *
 * 엔진 leaf(`lib/tax-engine/multi-house-surcharge-holding-start.ts` `resolveSurchargeHoldingStart`)가 양도 행의 기산일을
 * 이월과세 → 원조합원 기존주택 취득일 → 지분 → 상속개시일 → 행 취득일 순으로 정한다. 화면 게이트(Step4 한시배제 카드 · 한시 유예 경과조치 칸 ·
 * 혼인 창 질문 · 판정 메뉴 안내 · 경과조치 미리보기)가 행 취득일만 읽으면 엔진은 「창 밖 → 중과」인데 화면은 「창 안 → 칸 숨김」으로 갈린다(3중 패턴).
 *
 *  1. (MHS2612-MS-20) 재개발 완공APT 승계·토지 출자 — 준공일 / #12 건물 취득일(`redevSurchargeHoldingStartDate`). 준공일이 비면 undefined(토지 취득일로 대신하지 않는다).
 *  2. 원조합원 블록의 기존주택 취득일(`sellingOriginalMemberHouseDate` — ④와 같은 leaf)
 *  3. 상속개시일(`sellingInheritedDate` — ④와 같은 leaf)이 행 취득일보다 늦을 때
 *  4. 행 취득일(`primaryAcquisitionDateOf` — 이월과세는 증여 등기접수일, 계산기 화면 게이트를 그대로 둔 기존 결정 surcharge-oos-remaining F)
 *
 * 축 B 지분 취득일(엔진 우선순위 3)은 화면 입력 경로가 이 게이트와 따로라 읽지 않는다(기존 동작 불변).
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import { meetsSurchargeSuspensionHolding } from "@/lib/tax-engine/tax-utils";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { isMultiHouseSurchargeSuppressed } from "./transfer-tax-api-helpers";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { sellingInheritedDate } from "./transfer-tax-api-houses";
import { sellingOriginalMemberHouseDate } from "./selling-house-origin-scope";
import { isRedevSurchargeHoldingBranch } from "./redev-field-scope";
import { redevSurchargeHoldingStartDate } from "./redev-field-scope";

type PrimaryAsset = Partial<AssetForm> | undefined;

/** 양도 행의 12의2·12호 보유기간 기산일(`YYYY-MM-DD`). 취득일이 없으면 `undefined`. */
export function surchargeHoldingStartOfPrimary(primary: PrimaryAsset, houseCount: number | undefined): string | undefined {
  // MHS2612-MS-20 — 재개발 승계·토지 출자는 준공일(#12 건물 취득일). 준공일이 비면 undefined — 토지 취득일로 세지 않는다.
  if (primary && isRedevSurchargeHoldingBranch(primary as AssetForm)) return redevSurchargeHoldingStartDate(primary as AssetForm);
  const originalMember = sellingOriginalMemberHouseDate(primary, houseCount);
  if (originalMember) return originalMember;
  const acquisition = primaryAcquisitionDateOf(primary as AssetForm | undefined);
  const inherited = primary ? sellingInheritedDate(primary as AssetForm) : undefined;
  if (inherited && acquisition && inherited > acquisition) return inherited;
  return acquisition;
}

/** 한시배제 창 안 양도 + 보유 2년 이상인가 — 엔진 배제(`determineMultiHouseSurcharge`)와 같은 기산일을 쓴다. */
export function isSurchargeSuppressedForPrimary(
  transferDate: string | undefined | null,
  primary: PrimaryAsset,
  houseCount: number | undefined,
): boolean {
  return isMultiHouseSurchargeSuppressed(transferDate, surchargeHoldingStartOfPrimary(primary, houseCount));
}

/**
 * 보유 2년(§95④ 초일 산입) 충족 여부만 — 창 판정 없이. 경과조치 미리보기가 쓴다. 기산일이 없거나 날짜가 아니면 `undefined`(「판정 불가」 ≠ 「미충족」).
 */
export function surchargeHoldingMetForPrimary(transferDate: Date, primary: PrimaryAsset, houseCount: number | undefined): boolean | undefined {
  const start = toOptionalDate(surchargeHoldingStartOfPrimary(primary, houseCount));
  if (!start || Number.isNaN(start.getTime())) return undefined;
  return meetsSurchargeSuspensionHolding(start, transferDate);
}
