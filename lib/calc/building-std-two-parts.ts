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
import { parseDecimal } from "@/lib/calc/number-parse";
import { multiplyByArea } from "@/lib/tax-engine/area-utils";
import { round2 } from "@/lib/tax-engine/area-utils";
import { effectiveSelfOwns } from "./self-owns-scope";
import { calcLandStdPriceAtAcq } from "./transfer-tax-split-acq-mode";
import { isSeparateAcquisition } from "./transfer-tax-split-acq-mode";
import { bgHouseSplitMode } from "./bg-house-split";
import { usesTransferAreaForAcqStdPrice } from "./transfer-tax-api-helpers";
import { fieldError } from "./transfer-tax-validate-field";
import { phdFlagEffective } from "./phd-toggle-scope";
import { ownerSplitDonorTotalFromCarryover } from "./transfer-land-part-cause";
import { effectiveCarryoverDonorSplit } from "./transfer-land-part-cause";
import { normalizeBuildingCauseInputs } from "./transfer-land-part-cause";
import { causeHidesAssetAcqMode } from "./asset-acq-mode-hidden";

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

const NON_PURCHASE_CAUSES: readonly AssetForm["acquisitionCause"][] = ["gift", "inheritance", "carryover_gift", "newConstruction"];

/*
 * 아래 판정은 원래 술어(`selling-std-price-scope` `preDeemedConversionFieldShown`)를 import하지 않고 날짜만 본다 — 그 모듈을
 * 이 파일이 끌어오면 순환 import가 늘어(madge 4 → 33) 모듈 초기화 순서 오류가 났다(`RENTAL_HOUSING_EXCEPTION_DEFAULTS` before initialization).
 * 원래 술어보다 넓게 뺀다 — 빠진 자산은 종전 위젯을 그대로 쓴다.
 */
/** 의제취득일(1985.1.1.) 전 상속·증여 건물 — ③ 환산 분모 칸이 같은 필드를 총액으로 받는다(기준일은 `deriveSec163_9BaseDate`와 같다 · 재개발 분기는 건물에 없다). */
function preDeemedGiftInheritBuilding(asset: AssetForm): boolean {
  if (asset.acquisitionCause !== "gift" && asset.acquisitionCause !== "inheritance") return false;
  const base = asset.acquisitionCause === "gift" ? asset.acquisitionDate : asset.inheritanceStartDate || asset.acquisitionDate;
  return !!base && base < "1985-01-01";
}

/**
 * 비매매(상속·증여·이월과세·신축) · 건물(토지 제외) · 양쪽 소유 · 같은 날 — 일괄양도 안분 키(양도시 기준시가) = 토지분 + 건물분 (V-5).
 * 종전 판매 블록은 토지용 「단가 × 면적」 위젯이라 조회하면 키가 토지분만이었다(실측 증여 결정세액 202,410,000 vs 199,785,000).
 * 계획서 `docs/00-pm/building-std-remaining-fixes.plan.md` §4 Q-1 a. 빼는 경로:
 * - 의제취득일 전 상속·증여(Q-2 a · V-9): ③ 환산 분모 칸(`PreDeemedConversionFields`)이 같은 필드를 총액으로 받는다 — 넓히면 면적 패치 때 분모를 비운다.
 * - 이월과세 C(증여자 분리 · 주 자산 — V-10 Q-2 a): 함께 양도에서는 ⑧·⑫가 막고, 단건에는 자산 간 안분이 없다.
 *   증여자 신축은 빼지 않는다(V-10 Q-1 a) — 그 ③ 카드(`CarryoverDonorBuiltSection`)는 일체 주택에서만 양도시 부분 칸을 그리고,
 *   이 술어는 건물(토지 제외)만 받는다. 계획서 `docs/00-pm/building-std-carryover-c-donor-built-key.plan.md`.
 * - D2·P4 B(토지 원인 다름): ④·⑧과 같은 정규화 사본(`normalizeBuildingCauseInputs`)의 「취득일 다름」으로 거른다 — 날짜 빈칸·같은 날이어도 D2·B는 유효하고,
 *   D2 없이 남은 상속·증여의 옛 플래그(`hasStaleSplitInput`)는 ④가 「분리 없음」으로 읽으므로 범위에 넣는다.
 * - 자산 단위 환산 플래그가 켜진 증여·상속 건물(전환 patch·복원 migrate가 지우지만 남은 잔재): ④는 그 값을 읽으므로 숨은 환산 분모 총액을 단건 모드의 면적 패치가 비우면 ⑧ 통과 · ⑫ 400이 된다.
 *   잔재는 범위를 덜 넓히는 쪽(종전 위젯)으로 둔다.
 *   이월과세(증여)·신축(자가건축)은 예외 — 그 화면에는 자산 단위 산정 방식 라디오가 없고 ④·⑥·⑧이 남은 플래그를 읽지 않는다(`causeHidesAssetAcqMode` ·
 *   계획서 `docs/00-pm/carryover-actual-stale-estimated-flag.plan.md` Q-6 b). 빼면 매매·환산 → 이월과세로 바꾼 자산(끌 라디오 없음)에서 옛 키 300M이
 *   ⑧을 통과했다(결정세액 +6,840,441 · V-10 리뷰 후속). 신축도 ④가 잔재를 무시한 뒤로는 같다 — 이 예외가 없으면 옛 키 300M이 ⑧을 통과해 +2,625,000.
 * `opts.isNonPrimary` — 함께 양도하는 두 번째 이후 자산은 이월과세 C가 꺼진다(⑤·④와 같은 위치 인자).
 */
export function buildingStdNonPurchaseSaleTwoPartsApplies(asset: AssetForm, opts: PosOpts = {}): boolean {
  return (
    asset.assetKind === "building" &&
    NON_PURCHASE_CAUSES.includes(asset.acquisitionCause) &&
    asset.transferType !== "burdened_gift" &&
    (effectiveSelfOwns(asset) ?? "both") === "both" &&
    !normalizeBuildingCauseInputs(asset).hasSeperateLandAcquisitionDate &&
    (causeHidesAssetAcqMode(asset) || asset.useEstimatedAcquisition !== true) &&
    !preDeemedGiftInheritBuilding(asset) &&
    !effectiveCarryoverDonorSplit(asset, opts)
  );
}

/** 자산 위치 — 함께 양도하는 두 번째 이후 자산인가(⑤ `isPrimary === false` · ⑧ 자산 인덱스 > 0 · 기록 `updateAsset` idx > 0). */
export type PosOpts = { isNonPrimary?: boolean };

/** 양도시 두 칸 — F-2 경로 ∨ 부담부증여 ∨ 비매매 안분 키(V-5). 판매 블록(`BuildingSaleStdParts`)·⑧ 양도시 절반·`withBuildingStdTotals` 양도시 쪽이 같은 술어. */
export function buildingStdTransferTwoPartsApplies(asset: AssetForm, opts: PosOpts = {}): boolean {
  return buildingStdTwoPartsApplies(asset) || buildingStdBgTwoPartsApplies(asset) || buildingStdNonPurchaseSaleTwoPartsApplies(asset, opts);
}

/**
 * 소유자 분리(토지만·건물만 본인) · 매매 · 환산 · 같은 날 — 양도시 기준시가 총액 = 토지분 + 건물분, 읽기 전용 합계 (V-6).
 * 환산 분모는 ④ 축 A 카드의 두 부분이라 총액은 계산에 쓰이지 않았는데 ③에 총액 칸이 남아 따로 요구했다(실측 총액 300M·340M·900M 결정세액 같음).
 * 계획서 `docs/00-pm/building-std-remaining-fixes.plan.md` §6 (Q-1~Q-4 a). 기존 `buildingStdTransferTwoPartsApplies`는 넓히지 않는다 —
 * 그 술어는 판매 블록·⑧ 안분 키·부담부증여 ⑧이 같이 쓴다. 일괄양도 안분 모드는 호출부가 `transferTotalIsApportionKey`로 뺀다(총액 = 안분 키 · Q-3 a).
 * 「같은 날」은 `!isSeparateAcquisition` — 소유자 분리를 고르면 「취득일 다름」 플래그가 강제로 켜져 원시 플래그로는 범위가 0이 된다(§2.B-5).
 */
export function buildingStdOwnerSplitTransferApplies(asset: AssetForm): boolean {
  return (
    asset.assetKind === "building" &&
    asset.acquisitionCause === "purchase" &&
    asset.transferType !== "burdened_gift" &&
    (effectiveSelfOwns(asset) ?? "both") !== "both" &&
    !isSeparateAcquisition(asset) &&
    asset.useEstimatedAcquisition === true &&
    !phdFlagEffective(asset)
  );
}

/** `withBuildingStdTotals` 옵션 — 위치(V-5) + 주 자산 양도시 총액이 일괄양도 안분 키인가(V-6 · `bundleTransferStdIsApportionKey`). */
export type TotalsOpts = PosOpts & { transferTotalIsApportionKey?: boolean };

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
 *   예외: 일반건물·상가(V-2)는 같은 자산 종류 안에서 판정이 「제외」 → 「파생」으로 바뀌고 칸이 다 찼으면 쓴다(아래 갈래 주석).
 * - 건물분이 비어 있는 옛 총액(토지분만 들어 있을 수 있다)은 ⑧이 막는다(Q-2 a). 부분 값을 하나라도 고치면 그때 다시 쓴다.
 */
export function withBuildingStdTotals(prev: AssetForm, patch: Partial<AssetForm>, opts: TotalsOpts = {}): Partial<AssetForm> {
  const next = { ...prev, ...patch } as AssetForm;
  // 일반건물·상가(V-2) — 위 건물 술어보다 먼저 본다(두 술어는 assetKind === "building"만 받아 GB·CB는 아래에서 그대로 반환된다).
  const derived = derivedSaleStdKind(next);
  if (derived) {
    const keys = derived === "gb" ? GB_TRANSFER_KEYS : CB_TRANSFER_KEYS;
    if (keys.some((k) => k in patch)) return { ...patch, standardPriceAtTransfer: derivedSaleStdExpected(next) };
    // 같은 자산 종류에서 날짜·취득원인·양도유형 패치로 「제외」 → 「파생」이 되면 그 패치에서 다시 쓴다 — 안 쓰면 칸이 다 찼는데 키가 남아 ⑧에 막힌다.
    // 칸이 덜 찼으면(기대값 빈 값) 저장값을 두고 ⑧이 빠진 칸을 지목한다. 자산 종류 변경은 위 원칙대로 쓰지 않는다(되돌리면 복원).
    const expected = derivedSaleStdExpected(next);
    return prev.assetKind === next.assetKind && derivedSaleStdKind(prev) !== derived && expected !== "" ? { ...patch, standardPriceAtTransfer: expected } : patch;
  }
  const acq = buildingStdAcqTwoPartsApplies(next);
  // 소유자 분리 매매 환산(V-6)만 모드 게이트 — 안분 모드에서는 총액이 안분 키라 합으로 바꾸면 세액이 바뀐다(M-8 · 소유자 분리 안분 키는 V-11 미정).
  // 게이트는 이 갈래에만 붙인다: ∨ 전체에 붙이면 F-2 매수 건물의 안분 키 기록(PR-1 BA-1)이 꺼진다(§1.C).
  const ownerSplit = buildingStdOwnerSplitTransferApplies(next) && !opts.transferTotalIsApportionKey;
  const transfer = buildingStdTransferTwoPartsApplies(next, opts) || ownerSplit;
  if (!acq && !transfer) return patch;
  const touched = (keys: (keyof AssetForm)[]) => keys.some((k) => k in patch);
  const out: Partial<AssetForm> = { ...patch };
  if (acq && touched(ACQ_KEYS)) out.standardPriceAtAcq = sumOrEmpty(buildingAcqLandStd(next), next.buildingStandardPriceAtAcq);
  if (transfer && touched(TRANSFER_KEYS)) out.standardPriceAtTransfer = sumOrEmpty(buildingTransferLandStd(next), next.buildingStandardPriceAtTransfer);
  // V-6 진입 패치(환산 선택·같은 날·소유 구분·취득원인 등)도 V-2 갈래처럼 다시 쓴다 — 축 A 카드는 환산 라디오보다 위라 부분 칸이 먼저 차고,
  // 진입 패치에는 부분 키가 없어 총액이 빈 채로 ⑧에 막혔다. 칸이 덜 찼으면 저장값을 두고 ⑧이 빠진 칸을 지목한다. 자산 종류 변경은 쓰지 않는다(되돌리면 복원).
  else if (ownerSplit && prev.assetKind === next.assetKind && !buildingStdOwnerSplitTransferApplies(prev)) {
    const expected = buildingTransferStdExpected(next);
    if (expected !== "") out.standardPriceAtTransfer = expected;
  }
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
/** 부분은 다 찼는데 총액이 비어 있다 — 옛 저장값이 아니라 기록 시점을 놓친 것(예: 일괄양도 안분 키 모드에서 나옴). 「전에 저장한 값」으로 단정하지 않는다. */
const UNRECORDED = "합계가 아직 기록되지 않았습니다. 토지 공시지가나 건물 기준시가를 다시 입력하면 합계(토지분 + 건물분)를 계산합니다";
const STALE = "합계가 토지분 + 건물분과 다릅니다 — 전에 저장한 값이거나 공시지가 조회가 토지분만 쓴 값입니다. 토지 공시지가나 건물 기준시가를 다시 입력하면 합계를 다시 계산합니다";

/** ⑧ 양도시 절반 — 두 부분이 다 있고 저장된 총액이 그 합인지. 일괄양도 안분 키(실지취득 포함)도 이것을 쓴다. */
export function buildingStdTransferPartsError(asset: AssetForm, label: string, opts: PosOpts = {}): string | null {
  if (!buildingStdTransferTwoPartsApplies(asset, opts)) return null;
  return transferPartsError(asset, label);
}

/**
 * ⑧ 소유자 분리 매매 환산(V-6) — 위와 같은 본문. 일괄양도 안분 모드(`transferTotalIsApportionKey`)는 총액이 안분 키라 검사하지 않는다(호출부가 총액을 요구).
 * 감정평가가액이 안분 basis여도 합계용 토지 ㎡당 공시지가를 요구한다(Q-4 a — 칸은 화면에 있고 조회할 수 있다 · 한계).
 */
export function buildingStdOwnerSplitTransferError(asset: AssetForm, label: string, transferTotalIsApportionKey: boolean): string | null {
  if (transferTotalIsApportionKey || !buildingStdOwnerSplitTransferApplies(asset)) return null;
  return transferPartsError(asset, label);
}

function transferPartsError(asset: AssetForm, label: string): string | null {
  if (buildingTransferLandStd(asset) == null)
    return fieldError("standardPricePerSqmAtTransfer", `${label}: 양도시 토지 공시지가(원/㎡)와 토지 면적을 입력하세요. ${RULE}.`);
  if (!(parseAmount(asset.buildingStandardPriceAtTransfer ?? "") > 0))
    return fieldError("buildingStandardPriceAtTransfer", `${label}: 양도시 건물 기준시가를 입력하세요 — 「양도시 건물 기준시가 계산」으로 산정할 수 있습니다. ${RULE}.`);
  if (totalStale(asset.standardPriceAtTransfer, buildingTransferStdExpected(asset)))
    return fieldError("buildingStandardPriceAtTransfer", `${label}: 양도시 기준시가 ${parseAmount(asset.standardPriceAtTransfer ?? "") > 0 ? STALE : UNRECORDED}.`);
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

/*
 * ─── 일반건물·상가 — 일괄양도 안분 키(양도시 기준시가)를 자산 카드 칸에서 파생 (V-2) ───
 * 계획서 `docs/00-pm/building-std-remaining-fixes.plan.md` §5 (Q-1~Q-4 a). 「소득세법」 §100② → 영 §166⑥ → 부가령 §64①1호(기준시가 비례).
 * - 일반건물 = §99①1호 가목(양도시 ㎡당 개별공시지가 × 토지 면적) + 나목(건물기준시가) — 증축이면 + 건물2(엔진 3-way 분모 `general-building-extension.ts`와 같은 합).
 * - 상가(기준시가 고시 상업용 건물·오피스텔) = 다목 일괄 고시 가액 = 양도시 ㎡당 호별고시가 × round2(전용 + 공유) — 엔진 `commercial-building-valuation.ts`와 같은 leaf.
 * 종전 판매 블록은 토지용 「단가 × 면적」 위젯이라 조회하면 키가 토지분만이었다(실측 일반건물 202,410,000 vs 191,910,000 · 상가 환산 185,725,500 vs 163,170,000).
 * 정본은 그대로 `standardPriceAtTransfer`다 — 자산 패치 시점에 파생 기록하고(useEffect 미러링 아님) ④⑥⑫⑬⑭·엔진은 바꾸지 않는다(Q-1 a).
 * 값은 **물건 전체(100%)** — 함께 양도 지분은 ④가 지분율을 곱한다.
 */
export type DerivedSaleStdKind = "gb" | "cb";

/**
 * 안분 키를 gb·cb 칸에서 파생하는 자산인가. 빼는 경로:
 * - 부담부증여(Q-4 a): 일반건물은 판매 블록이 없고(`stdPriceAtTransferComesFromElsewhere`) 상가는 §159 분모 — 이번 범위 밖.
 * 의제취득일 전 상속·증여 상가와 의제취득일 전 상속 일반건물도 넣는다(계획서 `docs/00-pm/building-std-pre-deemed-key.plan.md` V-9 PR-B · Q-1 a).
 * 안분 키와 ③ 환산 분모는 같은 「양도당시의 기준시가」라 한 칸(합계)이다 — 상가는 ③ 칸이 양도시 ㎡당 호별고시가를 받고
 * 판매 블록은 읽기 전용 합계를 보인다. 일반건물 ③ 분자·분모 칸은 계산에 쓰이지 않아 숨긴다(Q-4 a · 엔진은 gb 칸으로 파트별 계산).
 * 모드 게이트가 없으므로 단건·구분 기재의 ③ 분모도 이 합계다 — 옛 총액은 ⑧이 모든 모드에서 막는다(Q-3 a · `transfer-tax-validate-asset`).
 */
export function derivedSaleStdKind(asset: AssetForm): DerivedSaleStdKind | undefined {
  if (asset.transferType === "burdened_gift") return undefined;
  if (asset.assetKind === "general_building") return "gb";
  if (asset.assetKind === "commercial_building") return "cb";
  return undefined;
}

const GB_TRANSFER_KEYS: (keyof AssetForm)[] = ["gbTransferLandPricePerSqm", "gbLandArea", "gbTransferBuildingValue", "gbHasExtension", "gbTransferExtensionBuildingStdPrice"];
const CB_TRANSFER_KEYS: (keyof AssetForm)[] = ["cbUnitPriceAtTransfer", "cbExclusiveArea", "cbSharedArea"];

/** 일반건물 키 기대값 — 토지분(④ `parseDecimal` 면적 · 엔진과 같은 `multiplyByArea`) + 건물1 (+ 증축 건물2). 하나라도 없으면 빈 값. */
export function gbTransferStdExpected(asset: AssetForm): string {
  const land = calcLandStdPriceAtAcq(parseAmount(asset.gbTransferLandPricePerSqm), parseDecimal(asset.gbLandArea));
  const building = parseAmount(asset.gbTransferBuildingValue);
  const ext = asset.gbHasExtension ? parseAmount(asset.gbTransferExtensionBuildingStdPrice) : 0;
  if (land == null || !(building > 0) || (asset.gbHasExtension && !(ext > 0))) return "";
  return String(land + building + ext);
}

/** 상가 키 기대값 — 양도시 ㎡당 호별고시가 × round2(전용 + 공유). ⑧(`transfer-tax-validate-commercial-asset`)처럼 두 면적 모두 요구. */
export function cbTransferStdExpected(asset: AssetForm): string {
  const unit = parseAmount(asset.cbUnitPriceAtTransfer);
  const exclusive = parseDecimal(asset.cbExclusiveArea);
  const shared = parseDecimal(asset.cbSharedArea);
  if (!(unit > 0) || !(exclusive > 0) || !(shared > 0)) return "";
  return String(multiplyByArea(unit, round2(exclusive + shared)));
}

export function derivedSaleStdExpected(asset: AssetForm): string {
  const kind = derivedSaleStdKind(asset);
  return kind === "gb" ? gbTransferStdExpected(asset) : kind === "cb" ? cbTransferStdExpected(asset) : "";
}

const GB_RULE = "일괄양도 안분 키(양도시 기준시가) = 토지분(㎡당 개별공시지가 × 토지 면적 — 소득세법 §99①1호 가목) + 건물기준시가(같은 호 나목, 증축이면 건물2 포함)";
const CB_RULE = "일괄양도 안분 키(양도시 기준시가) = 양도시 ㎡당 호별고시가 × (전용면적 + 공유면적) — 소득세법 §99①1호 다목 일괄 고시 가액(토지 포함)";
const DERIVED_STALE = "저장된 양도시 기준시가가 아래 칸으로 계산한 합계와 다릅니다 — 전에 저장한 값이거나 공시지가 조회가 토지분만 쓴 값입니다. 이 칸을 다시 입력하면 합계를 다시 계산합니다";

/**
 * ⑧ 일괄양도 안분(축 B 아님 · 부담부증여 아님)의 일반건물·상가 키 — 빠진 칸을 지목하고, 저장된 키가 기대값과 다르면(옛 저장값) 막는다(Q-3 a).
 * 호출부(`transfer-tax-validate-asset` 안분 블록)는 이것이 null이면 `standardPriceAtTransfer` 요구를 건너뛴다 — 그 칸은 화면에 없다.
 * 의제취득일 전 상속·증여 상가는 같은 파일이 모든 모드에서도 부른다(③ 환산 분모 = 같은 합계 · V-9 PR-B).
 */
export function derivedSaleStdKeyError(asset: AssetForm, label: string): string | null {
  const kind = derivedSaleStdKind(asset);
  if (kind === "gb") {
    if (!(parseAmount(asset.gbTransferLandPricePerSqm) > 0))
      return fieldError("gbTransferLandPricePerSqm", `${label}: 양도시 토지 공시지가(원/㎡)를 입력하세요. ${GB_RULE}.`);
    if (!(parseDecimal(asset.gbLandArea) > 0)) return fieldError("gbLandArea", `${label}: 토지면적을 입력하세요. ${GB_RULE}.`);
    if (!(parseAmount(asset.gbTransferBuildingValue) > 0))
      return fieldError("gbTransferBuildingValue", `${label}: 양도시 건물기준시가 총액을 입력하세요. ${GB_RULE}.`);
    if (asset.gbHasExtension && !(parseAmount(asset.gbTransferExtensionBuildingStdPrice) > 0))
      return fieldError("gbTransferExtensionBuildingStdPrice", `${label}: 양도시 건물2 기준시가 총액(원)을 입력하세요. ${GB_RULE}.`);
    if (totalStale(asset.standardPriceAtTransfer, gbTransferStdExpected(asset)))
      return fieldError("gbTransferBuildingValue", `${label}: ${DERIVED_STALE}(양도시 건물기준시가). ${GB_RULE}.`);
    return null;
  }
  if (kind === "cb") {
    if (!(parseDecimal(asset.cbExclusiveArea) > 0)) return fieldError("cbExclusiveArea", `${label}: 전용면적을 입력하세요. ${CB_RULE}.`);
    if (!(parseDecimal(asset.cbSharedArea) > 0)) return fieldError("cbSharedArea", `${label}: 공유면적을 입력하세요. ${CB_RULE}.`);
    if (!(parseAmount(asset.cbUnitPriceAtTransfer) > 0))
      return fieldError("cbUnitPriceAtTransfer", `${label}: 양도시 ㎡당 호별고시가(원/㎡)를 입력하세요. ${CB_RULE}.`);
    if (totalStale(asset.standardPriceAtTransfer, cbTransferStdExpected(asset)))
      return fieldError("cbUnitPriceAtTransfer", `${label}: ${DERIVED_STALE}(양도시 ㎡당 호별고시가). ${CB_RULE}.`);
    return null;
  }
  return null;
}
