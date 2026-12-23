/**
 * 「건물(토지 제외)」 자산 — 취득시·양도시 기준시가 총액 = 토지분(가목) + 건물분(나목). 단일 소스.
 *
 * 토지·건물을 모두 본인이 소유하고 같은 날 매수한 「건물(토지 제외)」 자산은 부수토지를 함께 양도한다
 * (`AssetAreaSection` 축 A 주석 · U-12). 그 기준시가는 「소득세법」 §99①1호 **가목**(개별공시지가 × 토지 면적)과
 * **나목**(국세청장 산정 건물 기준시가 — 딸린 토지 문구 없음)의 합이다. 종전 화면은 토지용 「단가 × 면적」 위젯을
 * 빌려 써서 총액에 가목만 채웠다(실측: 같은 입력에서 결정세액 158,886,666 vs 128,270,588).
 * 계획서: docs/00-pm/building-std-total-land-only.plan.md (Q-1 a · Q-2 a).
 *
 * 총액 필드(`standardPriceAtAcq`·`standardPriceAtTransfer`)는 판독처가 100곳이 넘어 그대로 정본으로 둔다.
 * 대신 **자산 패치를 적용하는 곳**(`CompanionAssetsSection.updateAsset`)에서 부분 값이 바뀔 때마다 총액을 다시 쓴다 —
 * ① 기본정보에서 면적을 고쳐도 총액이 어긋나지 않는다. useEffect 미러링이 아니라 같은 사용자 이벤트 안의 파생 기록이다.
 *
 * 노출(⑤ `CompanionAcqStdPriceSection`)·필수(⑧ `transfer-tax-validate-acquisition`)·기록(이 파일)이 같은 술어를 쓴다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { parseAmount } from "@/lib/calc/number-parse";
import { effectiveSelfOwns } from "./self-owns-scope";
import { calcLandStdPriceAtAcq } from "./transfer-tax-split-acq-mode";
import { isSeparateAcquisition } from "./transfer-tax-split-acq-mode";
import { bgHouseSplitMode } from "./bg-house-split";
import { usesTransferAreaForAcqStdPrice } from "./transfer-tax-api-helpers";
import { fieldError } from "./transfer-tax-validate-field";
import { phdFlagEffective } from "./phd-toggle-scope";
import { ownerSplitDonorTotalFromCarryover } from "./transfer-land-part-cause";

type Scope = Pick<
  AssetForm,
  "assetKind" | "acquisitionCause" | "transferType" | "isMixedUseHouse" | "selfOwns" | "hasSeperateLandAcquisitionDate"
>;

/** 토지분 + 건물분 두 칸으로 받는 경로인가 — 건물(토지 제외) · 매매 · 양쪽 본인 소유 · 같은 날 취득 · 부담부증여 아님. */
export function buildingStdTwoPartsApplies(asset: Scope): boolean {
  return (
    asset.assetKind === "building" &&
    asset.acquisitionCause === "purchase" &&
    asset.transferType !== "burdened_gift" &&
    (effectiveSelfOwns(asset) ?? "both") === "both" &&
    !asset.hasSeperateLandAcquisitionDate
  );
}

/**
 * 부담부증여 · 건물(토지 제외) · 양쪽 소유 · 같은 날 — 양도시(§159 평가·환산 분모)·취득시(채무비율·환산 분자) 기준시가 = 토지분 + 건물분.
 * ④는 이 자산을 「단일 공시가격」으로 보낸다(총액을 `buildingStdPriceAt*`에 통째로 · 토지 0) — 총액이 토지분만이면 엔진의 취득가액·환산이 모두 토지분이었다
 * (계획서 building-std-land-only-other-paths P3 · 실측 보충적 5,684,117 vs 4,093,676). 파트 칸을 쓰는 부담부증여 분리(`bgHouseSplitMode` — 날짜 다름·이월과세 파트)는 제외.
 */
export function buildingStdBgTwoPartsApplies(asset: AssetForm): boolean {
  return (
    asset.assetKind === "building" &&
    asset.transferType === "burdened_gift" &&
    (effectiveSelfOwns(asset) ?? "both") === "both" &&
    !isSeparateAcquisition(asset) &&
    bgHouseSplitMode(asset) === undefined
  );
}

/** 양도시 두 칸 — F-2 경로 ∨ 부담부증여. 판매 블록(`BuildingSaleStdParts`)·⑧ 양도시 절반·`withBuildingStdTotals` 양도시 쪽이 같은 술어. */
export function buildingStdTransferTwoPartsApplies(asset: AssetForm): boolean {
  return buildingStdTwoPartsApplies(asset) || buildingStdBgTwoPartsApplies(asset);
}

/**
 * 취득시 두 칸 — 위 경로(양쪽 소유 · 매수) **또는** 토지·건물 소유자 분리(취득원인 무관 · 같은 날 · 부담부증여 아님).
 * 소유자 분리 건물은 엔진이 건물분을 「총액 − 토지분」으로 구한다(`calcDerivedBuildingStdAtAcq`) — 총액이 토지분만이면 건물분이 0이었다
 * (계획서 building-std-land-only-other-paths P4·P5 · Q-3 a: 총액 = 토지분 + 건물분으로 맞추면 엔진 그대로 건물분이 복원된다).
 * 부담부증여 소유자 분리는 `bgOwnerSplitActive` 블록이 따로 받는다.
 */
export function buildingStdAcqTwoPartsApplies(asset: AssetForm): boolean {
  if (buildingStdTwoPartsApplies(asset) || buildingStdBgTwoPartsApplies(asset)) return true;
  return (
    asset.assetKind === "building" &&
    asset.transferType !== "burdened_gift" &&
    (effectiveSelfOwns(asset) ?? "both") !== "both" &&
    !isSeparateAcquisition(asset) &&
    // 이월과세 환산 소유자 분리 — 총액은 이월과세 블록이 받고 엔진은 소유자 분리 칸의 건물분·합계를 읽지 않는다(V-8 · `ownerSplitDonorTotalFromCarryover`).
    !ownerSplitDonorTotalFromCarryover(asset)
  );
}

const num = (v: string | undefined) => parseFloat((v ?? "").replace(/,/g, "")) || 0;

/** 취득시 토지분(가목) = ㎡당 공시지가 × 면적. 면적은 ④·⑤와 같은 술어로 고른다(일부양도 = 양도분). */
export function buildingAcqLandStd(asset: AssetForm): number | null {
  const area = usesTransferAreaForAcqStdPrice(asset.areaScenario) ? asset.transferArea : asset.acquisitionArea;
  return calcLandStdPriceAtAcq(num(asset.standardPricePerSqmAtAcq), num(area));
}

/** 양도시 토지분(가목) = 양도시 ㎡당 공시지가 × 양도 당시 면적. */
export function buildingTransferLandStd(asset: AssetForm): number | null {
  return calcLandStdPriceAtAcq(num(asset.standardPricePerSqmAtTransfer), num(asset.transferArea));
}

/** 두 부분이 다 있을 때만 합계 — 하나라도 없으면 빈 값(⑧이 빠진 칸을 지목한다 · 「총액 − 토지분」 추정 금지). */
function sumOrEmpty(land: number | null, building: string | undefined): string {
  const b = parseAmount(building ?? "");
  return land != null && b > 0 ? String(land + b) : "";
}

const ACQ_KEYS: (keyof AssetForm)[] = ["standardPricePerSqmAtAcq", "acquisitionArea", "transferArea", "areaScenario", "buildingStandardPriceAtAcq"];
const TRANSFER_KEYS: (keyof AssetForm)[] = ["standardPricePerSqmAtTransfer", "transferArea", "buildingStandardPriceAtTransfer"];

/**
 * 자산 패치에 총액을 덧붙인다. 경로 밖이거나 부분 값이 바뀌지 않았으면 패치를 그대로 돌려준다.
 * - 자산 종류·소유·취득원인만 바뀌어 경로에 들어올 때는 총액을 쓰지 않는다 — 종류를 되돌리면 그 값이 복원돼야 한다.
 * - 건물분이 비어 있는 옛 총액(토지분만 들어 있을 수 있다)은 ⑧이 막는다(Q-2 a). 부분 값을 하나라도 고치면 그때 다시 쓴다.
 */
export function withBuildingStdTotals(prev: AssetForm, patch: Partial<AssetForm>): Partial<AssetForm> {
  const next = { ...prev, ...patch } as AssetForm;
  const acq = buildingStdAcqTwoPartsApplies(next);
  const transfer = buildingStdTransferTwoPartsApplies(next);
  if (!acq && !transfer) return patch;
  const touched = (keys: (keyof AssetForm)[]) => keys.some((k) => k in patch);
  const out: Partial<AssetForm> = { ...patch };
  if (acq && touched(ACQ_KEYS)) out.standardPriceAtAcq = sumOrEmpty(buildingAcqLandStd(next), next.buildingStandardPriceAtAcq);
  if (transfer && touched(TRANSFER_KEYS)) out.standardPriceAtTransfer = sumOrEmpty(buildingTransferLandStd(next), next.buildingStandardPriceAtTransfer);
  return out;
}

/** 시점별 합계의 «기대값»(토지분 + 건물분 — 둘 중 하나라도 없으면 빈 값). 표시·⑧이 저장된 총액과 비교한다. */
export function buildingAcqStdExpected(asset: AssetForm): string {
  return sumOrEmpty(buildingAcqLandStd(asset), asset.buildingStandardPriceAtAcq);
}
export function buildingTransferStdExpected(asset: AssetForm): string {
  return sumOrEmpty(buildingTransferLandStd(asset), asset.buildingStandardPriceAtTransfer);
}

/**
 * 저장된 총액이 기대값과 다른가 — 옛 저장값(건물분 빈칸 · 토지분만)이거나, 다른 칸의 공시지가 조회가 총액을 토지분으로 덮어쓴 값이다
 * (계획서 building-std-land-only-other-paths P1). 부분이 하나라도 없으면 총액이 남아 있을 때만 다르다(빈 부분 칸은 부분 칸 검사가 먼저 지목한다).
 */
function totalStale(total: string | undefined, expected: string): boolean {
  const t = parseAmount(total ?? "");
  // 부분이 다 있는데 총액이 비어 있어도 다르다 — ⑫는 총액을 요구하므로 여기서 건물분 칸으로 보내 다시 쓰게 한다(막다른 길 방지).
  return expected === "" ? t > 0 : String(t) !== expected;
}

/**
 * ③ 취득 정보의 「양도시 기준시가」 두 칸이 화면에 있는가 — `CompanionAcqStdPriceSection`의 twoParts 양도시 블록과 같은 조건
 * (매수 블록 · 환산 · 「standard」 분기). 일괄양도 안분의 판매 블록이 같은 폼 필드를 **두 번 그리지 않게** 이 술어로 갈린다(Q-2 a).
 */
export function buildingTransferPartsInAcqSection(asset: AssetForm): boolean {
  return buildingStdTwoPartsApplies(asset) && asset.useEstimatedAcquisition === true && !phdFlagEffective(asset);
}

const RULE = "취득·양도시 기준시가 = 토지분(㎡당 개별공시지가 × 토지 면적 — 소득세법 §99①1호 가목) + 건물분(국세청 건물 기준시가 — 같은 호 나목)";
const STALE = "합계가 토지분 + 건물분과 다릅니다 — 전에 저장한 값이거나 공시지가 조회가 토지분만 쓴 값입니다. 토지 공시지가나 건물 기준시가를 다시 입력하면 합계를 다시 계산합니다";

/** ⑧ 양도시 절반 — 두 부분이 다 있고 저장된 총액이 그 합인지. 일괄양도 안분 키(실지취득 포함)도 이것을 쓴다. */
export function buildingStdTransferPartsError(asset: AssetForm, label: string): string | null {
  if (!buildingStdTransferTwoPartsApplies(asset)) return null;
  if (buildingTransferLandStd(asset) == null)
    return fieldError("standardPricePerSqmAtTransfer", `${label}: 양도시 토지 공시지가(원/㎡)와 토지 면적을 입력하세요. ${RULE}.`);
  if (!(parseAmount(asset.buildingStandardPriceAtTransfer ?? "") > 0))
    return fieldError("buildingStandardPriceAtTransfer", `${label}: 양도시 건물 기준시가를 입력하세요 — 「양도시 건물 기준시가 계산」으로 산정할 수 있습니다. ${RULE}.`);
  if (totalStale(asset.standardPriceAtTransfer, buildingTransferStdExpected(asset)))
    return fieldError("buildingStandardPriceAtTransfer", `${label}: 양도시 기준시가 ${STALE}.`);
  return null;
}

/**
 * ⑧ — 환산 경로에서 두 부분이 다 있는지 · 저장된 총액이 그 합인지. 빠진 칸을 지목한다(이동 앵커 = 그 칸의 `data-field`).
 * 호출부(`transfer-tax-validate-acquisition` 「4) 환산취득가 — 기준시가」)가 환산 · 1990 전 토지 아님 · §164⑦ 아님을 이미 거른다.
 */
export function buildingStdTwoPartsError(asset: AssetForm, label: string): string | null {
  if (!buildingStdTwoPartsApplies(asset)) return null;
  return buildingStdAcqPartsError(asset, label) ?? buildingStdTransferPartsError(asset, label);
}

/**
 * ⑧ 취득시 절반 — 두 부분이 다 있고 저장된 총액이 그 합인지. 소유자 분리 건물(V8-B · `transfer-tax-validate-split`)도 이것을 쓴다.
 * `areaWhere` — 면적 칸 위치 안내. 축 B 지분 카드는 ①이 없어 자산 1의 면적을 쓴다(「자산 1 ① 기본정보」).
 */
export function buildingStdAcqPartsError(asset: AssetForm, label: string, areaWhere = "① 기본정보"): string | null {
  if (!buildingStdAcqTwoPartsApplies(asset)) return null;
  if (buildingAcqLandStd(asset) == null)
    return fieldError("standardPricePerSqmAtAcq", `${label}: 취득시 토지 공시지가(원/㎡)와 토지 면적(${areaWhere})을 입력하세요. ${RULE}.`);
  if (!(parseAmount(asset.buildingStandardPriceAtAcq ?? "") > 0))
    return fieldError("buildingStandardPriceAtAcq", `${label}: 취득시 건물 기준시가를 입력하세요 — 「취득시 건물 기준시가 계산」으로 산정할 수 있습니다. ${RULE}.`);
  if (totalStale(asset.standardPriceAtAcq, buildingAcqStdExpected(asset)))
    return fieldError("buildingStandardPriceAtAcq", `${label}: 취득시 기준시가 ${STALE}.`);
  return null;
}
