/**
 * 겸용주택 신고서 ③ 세율구분 코드 — 열(주택분 토지·건물 · 상가분 토지·건물)마다 그 파트에 적용된 호로 적는다.
 *
 * 종전에는 단건 매핑(`result.rateClause`)만 있어 겸용 결과(호 없음)는 합계 열까지 전부 「-」였다(2026-11-23 실측 — 미등기도).
 * 엔진 echo `total.partRateClauses`(§104⑤2호 계산이 채택한 파트별 세율 — 재판정 없음)를 정본 코드표(`resolveFilingRateCode`)에 넘긴다.
 *
 * - 미등기(§104①10호)는 자산 전체에 걸리므로 네 열 · 합계 모두 1-30이다(파트 echo가 없는 결과도).
 *
 * RO2612 r2-transfer-new-07 — 열별 과세분 구성(`FourPartTaxableSplit` — `fourPartFinancials`가 칸에 적은 값)으로 가른다:
 *   - 자기 파트 과세분만 → 그 파트 호의 코드.
 *   - 자기 파트 과세분 0 + 배율 초과 비사업용 몫만 → 비사업용 토지 코드.
 *   - 둘 다 있으면 한 칸에 두 코드를 적을 수 없다 — 두 코드가 다르면 비운다(같으면 그 코드).
 *   - 둘 다 0(전액 비과세) → 비운다. 단건 비과세 결과도 엔진이 호(`rateClause`)를 싣지 않아 ③이 「-」다 — 같은 표기.
 *     ⇒ **배율 초과(NB)가 없는 12억 이하 겸용 1세대1주택도 주택분 두 열은 빈칸**이다(종전 1-10). 상가까지 전부 비과세면 합계 열도 빈칸.
 *   - 합계 열은 과세분이 있는 열들의 코드가 모두 같을 때만 적는다(다르면 단정할 수 없다 — 「-」).
 *   종전에는 주택분 전액 비과세여도 주택분 토지 열을 「섞인 열」로 보아 비우고, 과세 0인 건물 열에 주택 호(1-10)를 적어
 *   실제 과세된 비사업용 몫의 코드(1-11)가 어디에도 없었다.
 */
import type { MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import type { MixedUsePartRateClause } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import type { ColumnKey } from "./FilingFormTableHelpers";
import { resolveFilingRateCode } from "./filing-rate-code";
import type { FourPartTaxableSplit } from "./FilingFormTableFinancials";

export function fillMixedRateCodeCells(
  mu: MixedUseGainBreakdown,
  transferDate: string,
  setStr: (rowKey: string, col: ColumnKey, s: string) => void,
  taxable: FourPartTaxableSplit,
): void {
  const cols = ["housingLand", "housingBuilding", "commercialLand", "commercialBuilding"] as const;
  if (mu.total.rateBasis === "unregistered") {
    for (const c of [...cols, "total"]) setStr("rateCode", c, "1-30");
    return;
  }
  const parts = mu.total.partRateClauses;
  if (!parts) return;
  const hasRight = (mu.multiHouseSurcharge?.countedRightCount ?? 0) > 0;
  const codeOf = (p: MixedUsePartRateClause | undefined, assetKind: "housing" | "land" | undefined) =>
    p?.rateClause
      ? resolveFilingRateCode({
          rateClause: p.rateClause,
          assetKind,
          transferDate,
          nonBusinessLandShortTerm: p.nonBusinessLandShortTerm,
          surchargeShortTermClause: p.surchargeShortTermClause,
          surchargeReliefRate: p.surchargeReliefRate,
          surchargeHouseholdHasCountedRight: hasRight,
        })
      : undefined;
  const find = (k: MixedUsePartRateClause["kind"]) => parts.find((p) => p.kind === k);
  // SR1225-23 — 토지를 나중에 취득해 주택분 세율이 갈렸으면 열마다 자기 파트의 호를 적는다.
  const housingLand = codeOf(find("housing_land") ?? find("housing"), "housing");
  const housingBuilding = codeOf(find("housing_building") ?? find("housing"), "housing");
  const commercialLand = codeOf(find("commercial_land"), undefined);
  const commercialBuilding = codeOf(find("commercial_building"), undefined);
  const nblPart = find("non_business_land");
  const nbl = nblPart ? codeOf(nblPart, "land") : undefined;
  // 자기 파트 몫과 배율 초과 몫이 한 열에 섞였을 때 — 두 코드가 같을 때만 적는다.
  const merge = (own: string | undefined) => (!nblPart || own === nbl ? own : undefined);
  // SR1225-136(결정 14) — 바꾼 부분에만 중과가 걸려 세율 파트가 갈렸으면 주택 열에 당초 주택분 · 바꾼 부분 두 호가 섞일 수 있다.
  //   당초 주택분 과세분이 0이면(12억 이하 비과세) 바꾼 부분 호, 둘 다 있으면 두 호가 같을 때만 적는다(위 배율 초과 몫과 같은 규칙).
  const u = mu.housingPart.usageChangePart;
  const withChanged = (code: string | undefined, col: "housingLand" | "housingBuilding") => {
    // 나중에 취득한 토지로 주택분이 갈렸으면 바꾼 부분도 토지 · 건물 파트다(SR1225-23)
    const changedPart = find(col === "housingLand" ? "housing_usage_change_land" : "housing_usage_change_building") ?? find("housing_usage_change");
    const changedGain = col === "housingLand" ? (u?.landGain ?? 0) : (u?.buildingGain ?? 0);
    if (!changedPart || changedGain === 0) return code;
    const changed = codeOf(changedPart, "housing");
    return taxable[col].own - changedGain === 0 ? changed : code === changed ? code : undefined;
  };
  const ownCode: Record<(typeof cols)[number], string | undefined> = {
    housingLand: withChanged(housingLand, "housingLand"),
    housingBuilding: withChanged(housingBuilding, "housingBuilding"),
    commercialLand,
    commercialBuilding,
  };
  const byCol = {} as Record<(typeof cols)[number], string | undefined>;
  const taxedCols = cols.filter((c) => taxable[c].own !== 0 || taxable[c].nb !== 0);
  for (const c of cols) {
    const { own, nb } = taxable[c];
    byCol[c] = own !== 0 && nb !== 0 ? merge(ownCode[c]) : own !== 0 ? ownCode[c] : nb !== 0 ? nbl : undefined;
    if (byCol[c]) setStr("rateCode", c, byCol[c]!);
  }
  const codes = taxedCols.map((c) => byCol[c]);
  if (codes.length > 0 && codes.every((c) => c !== undefined && c === codes[0])) setStr("rateCode", "total", codes[0]!);
}
