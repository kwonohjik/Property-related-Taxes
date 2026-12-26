/**
 * 「§164⑦ 3-시점 환산(PHD) 토글이 **화면에 있는가**」 — ⑤ 리셋 · ⑧ 검증 · ④ 전송 공용 술어.
 *
 * ## 왜 필요한가 — 사용자가 켠 적도 없는 모드가 계산을 영구 차단했다 (2026-09-07 UI 리뷰)
 *
 * 취득일이 2005-04-29(개별주택가격 최초 고시) 이전인 **주택**을 환산 모드로 입력하면
 * `CompanionAcqPurchaseBlock`의 `useEffect`가 `usePreHousingDisclosure`를 **자동으로 켠다**
 * (사용자가 켠 적이 없다). 그 상태에서 자산 종류를 토지·상가 등으로 바꾸면
 *
 * - ⑤ 토글은 사라진다 — 렌더 조건이 `assetKind === "housing" || (building && 분리취득)`이다.
 * - ⑧은 자산 종류를 보지 않아 「최초 고시일을 입력하세요」 → 「최초 고시 개별주택가격을
 *   입력하세요」 → … 순으로 **11칸**을 요구한다. 그 칸은 화면 어디에도 없다.
 *
 * ⇒ 끄는 수단도 채울 칸도 없는 영구 차단이고, 사용자는 자기가 켜지도 않은 모드 때문이라
 *   원인을 추정할 수조차 없다.
 *
 * ## ④도 같은 술어를 쓴다 — 여기는 no-op이 아니다
 *
 * `buildPreHousingDisclosurePayload`는 `usePreHousingDisclosure`만 보고 보낸다. 11칸을
 * **다 채운 뒤** 종류를 바꾸면 ⑧이 통과하고 ④가 그대로 실어, 토지·상가 양도에
 * **주택 3-시점 환산 산식**이 적용된다(§164⑦은 「개별주택가격」이 축인 주택 전용 규정이다 — ⑤는 건물 규정).
 * 차단이 아니라 **조용한 오산**이므로 여기서도 같은 술어로 막는다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { CarryoverEstimationMode } from "@/lib/stores/calc-wizard-asset-carryover";
import { landCauseMixActive } from "./transfer-land-part-cause";
import { effectiveCarryoverDonorSplit } from "./transfer-land-part-cause";
import { partCarryover } from "./transfer-land-part-cause";
import { isRedevCarryoverDonorBasis } from "./redev-carryover-acq-mode";

/**
 * 이 자산에서 §164⑦ PHD 토글에 **도달할 수 있는가**.
 *
 * ⑤ `CompanionAcqPurchaseBlock`의 렌더 조건 중 **자산 종류 축**만 뽑았다 —
 * 환산 모드·첫 자산 여부는 호출부가 각자 이미 판정한다(⑧의 `isEstimated`·`isNonPrimaryAsset`).
 *
 * ⚠️ 겸용주택은 `true`다. 그쪽 PHD는 겸용 전용 패널(`MixedUseLegacyStdPrice`)이 담당하고
 *    ⑧·④도 겸용 전용 분기로 먼저 빠지므로, 여기서 `false`로 만들면 그 경로를 잘못 막는다.
 */
export function phdToggleReachable(asset: {
  assetKind: AssetForm["assetKind"];
  hasSeperateLandAcquisitionDate?: boolean;
  acquisitionCause?: string;
  isMixedUseHouse?: boolean;
}): boolean {
  if (!phdToggleCauseReachable(asset)) return false;
  if (asset.assetKind === "housing") return true;
  return asset.assetKind === "building" && !!asset.hasSeperateLandAcquisitionDate;
}

/**
 * PHD 토글이 **렌더되는 취득원인**인가 — 코드로 확인한 사실(2026-10-09, D2-2 Check): 토글(`PreHousingDisclosureSection`을 감싼 ToggleCard)을
 * 렌더하는 곳은 `CompanionAcqPurchaseBlock` 하나뿐이고 그 블록은 취득원인 **매매**에서만 마운트된다(이월과세는 자기 패널 `CarryoverEstimationSection`,
 * 겸용은 `MixedUseLegacyStdPrice`). 상속·증여·신축 호스트에는 토글이 없는데, 매매 시절 자동 ON된 플래그는 원인을 바꿔도 남는다 — ④ `usesPhd`가
 * 그 잔재로 분리 계산을 켜 ⑧ 통과 ↔ ⑫ 400(화면에 없는 양도시 기준시가 칸)이 됐다(master 기존 결함).
 *
 * ⚠️ 겸용주택·이월과세·미지정(`undefined`·`""` — 「미지정 시 매매」)은 종전 그대로 true다 — 그 경로는 자기 패널·자기 게이트를 갖는다.
 *    저장값은 지우지 않는다(읽는 쪽 파생 — 매매로 돌아오면 복귀).
 */
export function phdToggleCauseReachable(asset: { acquisitionCause?: string; isMixedUseHouse?: boolean }): boolean {
  if (asset.isMixedUseHouse) return true;
  const c = asset.acquisitionCause;
  return !(c === "inheritance" || c === "gift" || c === "newConstruction" || c === "burdened_gift");
}

/**
 * 이월과세(증여) 축에서 §164⑦ PHD·APD 환산을 **쓰고 있는가**.
 *
 * ## 왜 별도 술어인가 — ⑤·⑧은 요구하는데 ④만 안 보냈다 (2026-09-07 재검증 H3)
 *
 * `CarryoverEstimationSection`은 `PreHousingDisclosureSection`을 **렌더 사본에만**
 * `usePreHousingDisclosure: true`를 주입하고 store 패치에서는 그 키를 떼어낸다
 * (「carryover 모드 선택으로 제어」 — 자산-수준 토글과 축을 섞지 않으려는 의도다).
 * 그런데 ④ `buildPreHousingDisclosurePayload`는 **store 값**만 보고 전송을 결정했다.
 *
 * 그 플래그를 켜는 곳은 `CompanionAcqPurchaseBlock`(취득원인=매매 전용)뿐이라
 * `carryover_gift`에서는 결코 true가 되지 않는다 ⇒ 사용자가 3-시점 칸을 채우고
 * ⑧(`transfer-tax-validate-acquisition.ts`의 이월과세 전용 블록)도 그것을 **요구**하는데,
 * ④가 `preHousingDisclosure`를 통째로 안 보내 증여자 취득가액이 0이 됐다.
 *
 * ⇒ 축은 `carryover.estimationMode`다. ④·⑧·⑤가 같은 사실을 보게 한다.
 */
export function carryoverPhdMode(
  asset: Pick<AssetForm, "acquisitionCause" | "carryover"> & {
    assetKind?: AssetForm["assetKind"];
    carryoverDonorSplit?: boolean;
    isMixedUseHouse?: boolean;
    selfOwns?: AssetForm["selfOwns"];
    transferType?: string;
    // P4 B 판정 키 — 일부만 넘기면 B가 꺼진 것으로 읽는다
    landAcquisitionCause?: AssetForm["landAcquisitionCause"];
    hasSeperateLandAcquisitionDate?: boolean;
    landCauseHost?: string;
    redevIsSuccessorMember?: unknown;
    isSuccessorRightToMoveIn?: unknown;
  },
): boolean {
  if (asset.acquisitionCause !== "carryover_gift") return false;
  // 원조합원 재개발 자산은 「취득가액을 확인할 수 없는」 환산을 ⑤의 §166③ 칸으로 한다 — 환산 방식 칸은 ⑤가 숨기고(#2736) 엔진도 `preHousingDisclosure`를
  // 쓰지 않는다. 남은 phd/apd 값을 실으면 ⑫ 최초고시일 검증만 400을 낸다(고칠 칸이 없다 · 계획서 `redev-carryover-residue-bundle.plan.md` A-1).
  if (isRedevCarryoverDonorBasis(asset)) return false;
  // P2 C·P4 B — 파트 이월과세는 PHD/APD 환산을 지원하지 않는다(파트 환산은 P6 `partEstimated`의 기준시가 원값뿐). 건물 파트가 읽는 `carryover.estimationMode`의 phd/apd 잔재로 PHD payload를 싣지 않는다.
  if (partCarryover(asset).building) return false;
  const c = asset.carryover;
  if (!c?.useEstimatedAcquisition) return false;
  // 일반건물은 PHD·APD 환산을 계산에 쓰지 않는다 — 아래 `carryoverEstimationModeSupported`. ⑤가 옵션을 숨기고 ⑧이 막으므로
  // 여기(④)도 같은 술어로 닫는다(세션에 남은 phd/apd 잔재가 `preHousingDisclosure`를 싣는 일이 없게).
  if (!carryoverEstimationModeSupported(asset.assetKind, c.estimationMode, { separateLand: asset.hasSeperateLandAcquisitionDate })) return false;
  return c.estimationMode === "phd" || c.estimationMode === "apd";
}

/**
 * 이 자산 종류가 이월과세 **환산 방식**을 지원하는가 — ⑤ 옵션 노출 · ⑧ 선택 검증 · ④ PHD 전송 공용 술어(H-6).
 *
 * 일반건물(`general_building`)은 `general`만 지원한다. ④ `buildGbCarryoverPayload`는 `estimationMode`를 싣지 않고
 * 증여자 취득 당시 기준시가(`donorStandardPriceAtAcquisition`) 하나만 보내며, 엔진(`applyCarryoverEstimationBasis`)·⑫도
 * 그 값 하나만 읽는다 — PHD·APD를 고르고 3-시점 칸을 전부 채워도 응답이 `general`과 **바이트 단위로 같다**(실측).
 * 옵션을 열어 두면 ⑤는 일반 기준시가 칸을 숨기는데 ⑧은 그 칸을 요구해 막다른 길이 되고, 칸을 채워 통과해도 고른 방식이
 * 반영되지 않는 조용한 오인이 된다.
 *
 * 그 외 자산 종류(주택 등)는 세 방식 모두 지원한다(`general`은 최상위 기준시가, phd·apd는 `preHousingDisclosure` 경로).
 * `mode`가 null·undefined면(미선택) 지원 여부를 따지지 않는다 — 미선택은 별도 필수 규칙의 몫이다.
 */
export function carryoverEstimationModeSupported(
  assetKind: AssetForm["assetKind"] | undefined,
  mode: CarryoverEstimationMode | null | undefined,
  opts: { isNonPrimary?: boolean; separateLand?: boolean } = {},
): boolean {
  if (mode == null) return true;
  /**
   * 함께 양도하는 두 번째 이후 자산(컴패니언)은 `general`만 지원한다(PR-0c).
   * 컴패니언 ④는 `preHousingDisclosure`를 싣지 않고 ⑫ 컴패니언 스키마에도 PHD 필드가 없어, phd·apd 를 고르고 최초고시 칸을 채워도
   * 증여자 취득가액이 0 으로 계산됐다(⑧은 통과 · 200 OK). 일반(general) 환산은 `topLevelOverrides`가 실어 정상이다.
   */
  if (opts.isNonPrimary) return mode === "general";
  // 조합원입주권 — 원조합원은 환산 방식 칸이 없고(§166③ · `isRedevCarryoverDonorBasis`), 승계 입주권은 §164⑦ 「공시되기 전에 취득한 주택」 환산의
  //   대상인지 확인하지 않았다 — general만 연다(계획서 `successor-right-carryover-validation.plan.md` Q-3 a · 종전 phd·apd는 ⑫ 기준시가 2칸 400).
  if (assetKind === "general_building" || assetKind === "right_to_move_in") return mode === "general";
  // phd·apd 는 주택가격 고시 전 취득의 환산이다 — 토지·상업용 건물은 general만. 「건물(토지 제외)」은 자산 토글(`phdToggleReachable`)과
  //   같이 토지 취득일이 다를 때만 연다(계획서 `carryover-land-fields-g1-g2.plan.md` Q-1 b).
  //   분양권도 general만 — §176의2②2호의 §164⑦ 대체는 「주택과 부수토지」다(계획서 `presale-carryover-estimation.plan.md`).
  if (assetKind === "land" || assetKind === "commercial_building" || assetKind === "presale_right" || (assetKind === "building" && !opts.separateLand))
    return mode === "general";
  return true;
}

/**
 * 자산-수준 PHD 플래그가 **유효한가** — 원시 `usePreHousingDisclosure`를 읽는 곳(④ `usesPhd` 단건·다건, ⑧ 토지 취득일
 * 후퇴, ⑤ 기준시가 안내)이 공유한다(D1-2 Check F1).
 *
 * 「토지는 다른 원인으로 취득」이 유효하면 PHD는 성립하지 않는다(상속·증여 토지는 환산 불가 — 엔진 PHD 경로는 양쪽 환산
 * 전용). 플래그는 건물 취득일 < 2005-04-29 주택에서 매매 블록이 **자동으로 켜므로** 오래된 매매 주택에선 기본 상태다 —
 * 원시값을 읽으면 ⑧이 빈 토지 취득일을 건물 취득일로 후퇴시켜 G-12를 건너뛰고(토지 원인 침묵 탈락), ④가 자산 단위
 * 기준시가를 빼 ⑫ 400이 됐다.
 */
export function phdFlagEffective(
  asset: Pick<
    AssetForm,
    | "usePreHousingDisclosure"
    | "acquisitionCause"
    | "assetKind"
    | "isMixedUseHouse"
    | "landAcquisitionCause"
    | "hasSeperateLandAcquisitionDate"
    | "landAcquisitionDate"
    | "acquisitionDate"
    | "useEstimatedAcquisition"
    | "isAppraisalAcquisition"
    | "isSalesCaseAcquisition"
    | "landAcqMode"
    | "buildingAcqMode"
  > & { landCauseHost?: string; transferType?: string; carryoverDonorSplit?: boolean; selfOwns?: AssetForm["selfOwns"] },
): boolean {
  // P2 C — 파트 이월과세는 PHD 환산을 지원하지 않는다(P6 파트 환산은 기준시가 원값뿐). 취득일이 오래된 주택에서 매매 블록이 자동으로 켠 PHD 잔재가 남아 있어도 무시한다(엔진 S4 PHD 차단과 같은 입력).
  if (effectiveCarryoverDonorSplit(asset)) return false;
  // D2 합성 술어 — 건물 상속·증여 + 토지 매매도 PHD를 무시한다(상속·증여 건물은 환산 불가, 엔진 R-X2 purchase판).
  // 토글이 렌더되지 않는 취득원인(상속·증여·신축)에 남은 자동 ON 잔재도 무시한다(`phdToggleCauseReachable` — D2-2 Check).
  // 취득가액 산정 방식 축 — 환산이 아니면(실거래가·감정가액·매매사례가액) §164⑦ 3-시점 환산은 성립하지 않는다(`phdAcqMethodEstimated`).
  return asset.usePreHousingDisclosure === true && !landCauseMixActive(asset) && phdToggleCauseReachable(asset) && phdAcqMethodEstimated(asset);
}

/**
 * **취득가액 산정 방식이 환산인가** — ⑤ PHD 토글 노출 조건 · ⑧ 11칸/개산공제 base 게이트 · ④ 전송이 공유하는 방식 축 leaf.
 *
 * ## 왜 필요한가 — 켠 적 없는 플래그가 환산 아닌 방식을 막다른 길로 몰았다 (docs/00-pm/phd-appraisal-dead-end.plan.md)
 *
 * 취득일 < 2005-04-29 주택이면 ⑤ effect 가 **방식과 무관하게** `usePreHousingDisclosure` 를 자동으로 켠다. 토글(카드)은 환산에서만
 * 보이므로 실거래가·감정가액·매매사례가액 사용자는 켜진 줄도 모르는데, ④ 는 그 플래그를 방식 없이 읽어 취득시 기준시가를 지우고
 * `landAcquisitionDate` 후퇴만 실었다 → ⑫ 가 화면에 없는 양도시 파트 기준시가를 요구해 400(증상 A), 칸이 차 있으면 200 이지만 감정·매매사례의
 * 개산공제 base 가 사라져 개산공제 0(증상 B). 엔진·⑧ 11칸 게이트는 이미 환산 전용이라(`phdSplitPathTaken`·`isEstimated`) 방식 축만 빠져 있었다.
 *
 * ## 정의
 * - 비별개 취득: 우선순위 매매사례 > 감정 > 환산 > 실거래가 — ④ `primaryAcquisitionModeFlags`·⑧ `isEstimated`·`deriveLegacyPartAcqMode` 와 같다.
 * - 별개 취득(토지·건물 취득일 다름): 토지·건물 파트 중 **하나라도** 환산 — ⑤ 노출 조건과 같다.
 * - **적용 밖(true)**: 겸용주택(자기 패널 `MixedUseLegacyStdPrice`·자기 ⑧)·이월과세(`carryoverPhdMode` — 자기 `estimationMode` 축)·
 *   PHD 가 닿지 않는 자산 종류(`phdToggleReachable` 의 종류 축 밖) — 종전 그대로.
 *
 * ⚠️ `transfer-tax-split-acq-mode.ts` 가 이 파일의 `phdFlagEffective` 를 import 하므로(순환) `deriveLegacyPartAcqMode`·`isSeparateAcquisition`
 *    을 import 하지 않고 같은 규칙을 여기에 둔다. 동치는 `phd-non-estimated-method-axis.anchor.test.ts` 의 D6 격자(8플래그 × 파트 모드)가 잠근다.
 * 저장값은 지우지 않는다 — 읽는 쪽 파생이라 환산으로 돌아오면 11칸·토글이 그대로 복귀한다.
 */
export function phdAcqMethodEstimated(
  asset: Pick<
    AssetForm,
    | "assetKind"
    | "isMixedUseHouse"
    | "acquisitionCause"
    | "hasSeperateLandAcquisitionDate"
    | "landAcquisitionDate"
    | "acquisitionDate"
    | "useEstimatedAcquisition"
    | "isAppraisalAcquisition"
    | "isSalesCaseAcquisition"
    | "landAcqMode"
    | "buildingAcqMode"
  >,
): boolean {
  if (asset.isMixedUseHouse || asset.acquisitionCause === "carryover_gift") return true;
  if (!(asset.assetKind === "housing" || (asset.assetKind === "building" && !!asset.hasSeperateLandAcquisitionDate))) return true;
  const legacy = asset.isSalesCaseAcquisition ? "salesCase" : asset.isAppraisalAcquisition ? "appraisal" : asset.useEstimatedAcquisition ? "estimated" : "actual";
  const separate =
    !!asset.hasSeperateLandAcquisitionDate && !!asset.landAcquisitionDate && !!asset.acquisitionDate && asset.landAcquisitionDate !== asset.acquisitionDate;
  if (separate) return (asset.landAcqMode || legacy) === "estimated" || (asset.buildingAcqMode || legacy) === "estimated";
  return legacy === "estimated";
}

/**
 * ④가 `preHousingDisclosure` 페이로드를 **실어야 하는가** — 두 축의 합집합.
 *
 * ⚠️ `phdToggleReachable`은 **자산-수준 토글 축에만** 건다. 이월과세는 자기 패널·자기 ⑧
 *    게이트를 갖고 있어 stale 토글 문제가 없고, 여기에 자산 종류 축을 걸면 이번엔
 *    이월과세 경로가 조용히 막힌다(같은 결함의 거울상).
 */
export function phdPayloadActive(
  asset: Pick<
    AssetForm,
    | "assetKind"
    | "hasSeperateLandAcquisitionDate"
    | "usePreHousingDisclosure"
    | "acquisitionCause"
    | "carryover"
    | "isMixedUseHouse"
    | "landAcquisitionCause"
    | "landCauseHost"
    | "carryoverDonorSplit"
    | "selfOwns"
    | "transferType"
    | "landAcquisitionDate"
    | "acquisitionDate"
    | "useEstimatedAcquisition"
    | "isAppraisalAcquisition"
    | "isSalesCaseAcquisition"
    | "landAcqMode"
    | "buildingAcqMode"
  >,
): boolean {
  if (carryoverPhdMode(asset)) return true;
  // D1 T-3 — 토지 원인 혼합이 유효하면 PHD를 **무시**한다(차단은 ⑫ R-X2 — API 직접 호출 방어선). `phdFlagEffective` 참조.
  return phdFlagEffective(asset) && phdToggleReachable(asset);
}
