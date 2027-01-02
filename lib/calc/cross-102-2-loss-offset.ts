/**
 * cross-102-2-loss-offset.ts — **부동산 ↔ 기타자산 §102② 크로스 차손 통산** (순수 계산)
 *
 * 계획서: `docs/00-pm/cross-engine-102-2-loss-offset.plan.md` §4 · §11 PR-3
 *
 * ## 왜 필요한가
 *
 * 「소득세법」 §102①**1호**는 §94①**1호·2호 및 4호**를 **한 호**에 담는다 — 부동산과 기타자산은
 * 같은 통산 그룹이다. §102②은 「각 호별로 **해당 자산 외의 다른 자산**에서 발생한 양도소득금액에서
 * 그 양도차손을 공제한다」고 하는데, 두 마법사가 분리돼 **그 「다른 자산」에 닿지 못했다**.
 * 실측 **86,845,000원 과대**(계획서 §3).
 *
 * ## 무엇을 하고 무엇을 하지 않나
 *
 * - **한다**: 두 엔진의 자산을 한 배열로 모아 `offsetLossesCore`를 **한 번** 돌린다.
 *   영 §167의2①(1호 같은 세율 → 2호 다른 세율 안분)은 코어가 이미 정확하다.
 * - **하지 않는다**: 기본공제 배분·세율 적용·§104⑤ 비교. 그것들은 크로스 통산 **뒤** 단계다.
 *
 * 🔑 **각 엔진이 자기 안에서 한 통산을 «덮어쓴다»** — 증분이 아니라 **전체 재계산**이다.
 *   `income`은 부동산·주식 모두 **통산 «전»** 값을 쓰므로(PR-2의 echo), 한 배열로 다시 돌리면
 *   엔진 내부 통산까지 포함한 올바른 답이 한 번에 나온다.
 *
 * ## ⛔ 호 간 통산은 차단한다
 *
 * 법 §102① 본문 후단: 「… 결손금은 **다른 호의 소득금액과 합산하지 아니한다**」.
 * 주식 그룹(§102①2호 = §94①3호) 자산은 **행 자체를 만들지 않는다** —
 * `crossLossOffsetRateKey`가 `null`을 돌려주는 것이 그 신호다.
 */
import { offsetLossesCore } from "@/lib/tax-engine/loss-offset-core";
import { crossLossOffsetRateKey } from "@/lib/tax-engine/cross-loss-offset-rate-key";
import { resolveStockRateKey } from "@/lib/tax-engine/stock-transfer/stock-transfer-rate-calc";
import type { AggregateTransferResult } from "@/lib/tax-engine/transfer-tax-aggregate";
import { otherAssetItemsOf, type OtherAssetResult } from "./cross-104-5-adapter";

/** 크로스 통산에 참여하는 자산 1건 */
export interface CrossLossAsset {
  source: "real_estate" | "other_asset";
  /** 표시·대조용 식별자 — 부동산은 `propertyId`, 기타자산은 단건 `"other-asset"` · 다종목 `"other-asset-1"`… */
  id: string;
  label: string;
  /** **통산 «전»** 양도소득금액 (음수 가능) */
  income: number;
  /** 크로스 축으로 번역된 세율 키 */
  rateKey: string;
  exempt: boolean;
}

export type CrossLossRows =
  | { ok: true; rows: CrossLossAsset[] }
  | { ok: false; reason: string };

/**
 * 두 엔진 결과에서 크로스 통산 행을 만든다.
 *
 * 🔒 **자산별 데이터가 없으면 `ok: false`다 — throw 하지 않는다.**
 *   호출자는 통산을 **건너뛰고 현행 결과를 그대로** 쓴다(계획서 V-2 (b) · anchor C-9).
 *   같은 층의 선례가 `extractRealEstateSide`의 `{ ok, reason }`이다.
 */
export function buildCrossLossRows(
  realEstate: Pick<AggregateTransferResult, "properties"> | null | undefined,
  otherAsset: OtherAssetResult | null | undefined,
  /** 다종목일 때 행 이름에 붙일 종목명(종목 순서) — 결과에는 종목명이 없다 */
  otherAssetNames: readonly string[] = [],
): CrossLossRows {
  const props = realEstate?.properties;
  if (!Array.isArray(props) || props.length === 0) {
    return { ok: false, reason: "부동산 계산에 자산별 내역이 없어 크로스 통산을 건너뜁니다." };
  }
  if (!otherAsset) {
    return { ok: false, reason: "기타자산 계산 결과가 없어 크로스 통산을 건너뜁니다." };
  }
  // 기타자산(§94①4호)만 §102①1호 그룹이다. 주식 그룹이면 애초에 통산 대상이 아니다.
  const otherItems = otherAssetItemsOf(otherAsset);
  if (otherItems.length === 0) {
    return {
      ok: false,
      reason: "주식(§94①3호)은 §102①2호라 부동산과 통산하지 않습니다(법 §102① 본문 후단).",
    };
  }

  // 엔진 어댑터(`offsetLosses`)와 **같은 순서**(`orderKey`, 없으면 propertyId — 파트는 자산 안 순서 그대로)로 돌린다. 코어의 동률·그룹 등장
  // 순서가 행 순서를 따르므로, 순서가 다르면 엔진 2패스와 여기 배분이 1원 갈릴 수 있다.
  const keyOf = (p: (typeof props)[number]) => p.orderKey ?? p.propertyId;
  const ordered = [...props].sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : keyOf(a) > keyOf(b) ? 1 : 0));
  const rows: CrossLossAsset[] = ordered.flatMap((p) =>
    // 🔑 엔진이 파트 단위로 통산한 split 자산(Q-F3a)은 **같은 파트 행**으로 돌린다 — 자산 한 행으로 돌리면
    //    엔진과 배분이 달라져 기타자산에 주입할 소득이 어긋난다(차손 이중 공제 18,918,918 실측).
    //    행 id는 자산 id 그대로다 — 결과는 `computeCrossLossOffset`이 자산 단위로 접는다.
    (p.lossOffsetParts && !p.isExempt
      ? p.lossOffsetParts
      : [{ income: p.income, rateKey: p.lossOffsetRateKey }]
    ).map((part) => ({
      source: "real_estate" as const,
      id: p.propertyId,
      label: p.propertyLabel,
      // 🔑 `income`은 **통산 전**이다(`transfer-aggregate.types.ts:175`). `incomeAfterOffset`을
      //    쓰면 엔진 내부 통산이 **두 번** 반영된다.
      income: part.income,
      rateKey: crossLossOffsetRateKey("real_estate", part.rateKey) ?? `x:re:${p.propertyId}`,
      exempt: p.isExempt,
    })),
  );

  /**
   * 기타자산 행은 부동산 뒤에 **이력의 종목 순서**로 놓는다 — 부동산 엔진도 같은 순서로 배분한다.
   * 단건은 내부 통산이 없어 `transferIncome`이 곧 통산 전 값이고, 다종목은 합산 엔진이 통산 전 값과 세율축을 싣는다.
   *
   * ⚠️ `resolveStockRateKey`의 2·3번 인자(중소기업·단기보유)는 **기타자산 분기에서 무시된다** —
   *   `other_asset_*` 4개 `case`가 그 둘을 보지 않는다. anchor C-5b가 그 사실을 고정한다.
   */
  const isMulti = "items" in otherAsset;
  for (const [i, item] of otherItems.entries()) {
    const income = isMulti ? item.transferIncomeBeforeOffset : item.transferIncome;
    const engineKey = isMulti
      ? item.lossOffsetRateKey
      : resolveStockRateKey(item.taxCategory, false, item.isShortTermHolding);
    if (income === undefined || engineKey === undefined) {
      return { ok: false, reason: "기타자산 계산에 종목별 통산 전 금액이 없어 크로스 통산을 건너뜁니다." };
    }
    const oaKey = crossLossOffsetRateKey("other_asset", engineKey);
    if (oaKey === null) {
      return { ok: false, reason: "기타자산의 세율축을 §102①1호 그룹으로 판정할 수 없습니다." };
    }
    const name = otherAssetNames[i]?.trim();
    rows.push({
      source: "other_asset",
      id: isMulti ? `other-asset-${i + 1}` : "other-asset",
      label: !isMulti ? "기타자산" : name ? `기타자산 · ${name}` : `기타자산 ${i + 1}`,
      income,
      rateKey: oaKey,
      exempt: item.isExempt === true,
    });
  }

  return { ok: true, rows };
}

export interface CrossLossAssetOutcome {
  id: string;
  source: CrossLossAsset["source"];
  label: string;
  /** 통산 전 */
  income: number;
  /** 이 자산이 흡수한 차손 (양수) */
  absorbed: number;
  /** 통산 후 (≥ 0) */
  incomeAfterOffset: number;
}

export interface CrossLossOutcome {
  /** **다른 엔진의 차손을 실제로 흡수했는가** — 하나라도 있으면 true */
  appliedAcrossEngines: boolean;
  assets: CrossLossAssetOutcome[];
  /** 공제하지 못하고 남은 차손 (양수) */
  unusedLoss: number;
}

/**
 * 한 배열로 모아 `offsetLossesCore`를 **한 번** 돌린다.
 *
 * `appliedAcrossEngines`는 「**출처가 다른** 자산 사이에 흡수가 있었는가」다 —
 * 부동산끼리만 통산된 경우는 각 엔진이 이미 하던 일이라 크로스로 볼 것이 없다.
 */
export function computeCrossLossOffset(rows: CrossLossAsset[]): CrossLossOutcome {
  const core = offsetLossesCore(
    rows.map((r) => ({ income: r.income, rateKey: r.rateKey, exempt: r.exempt })),
  );

  // 파트 행(같은 id)은 자산 하나로 접는다 — 화면·주입은 자산 단위다.
  const byId = new Map<string, CrossLossAssetOutcome>();
  rows.forEach((r, i) => {
    const absorbed = (core.fromSame[i] ?? 0) + (core.fromOther[i] ?? 0);
    const after = core.incomeAfterOffset[i] ?? 0;
    const prev = byId.get(r.id);
    if (prev) {
      prev.income += r.income;
      prev.absorbed += absorbed;
      prev.incomeAfterOffset += after;
    } else {
      byId.set(r.id, { id: r.id, source: r.source, label: r.label, income: r.income, absorbed, incomeAfterOffset: after });
    }
  });
  const assets = [...byId.values()];

  // 코어의 행 단위 내역에서 「차손 자산」과 「흡수 자산」의 출처가 갈리는 건이 있는가.
  const sourceOf = new Map(rows.map((r, i) => [i, r.source]));
  const appliedAcrossEngines = core.rows.some(
    (row) => sourceOf.get(row.from) !== sourceOf.get(row.to),
  );

  return { appliedAcrossEngines, assets, unusedLoss: core.unusedLoss };
}
