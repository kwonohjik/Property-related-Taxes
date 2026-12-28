/**
 * 1세대1주택 판정 — **주택 수 산정 명세** (P4-2a · G-1)
 *
 * 계획서 `docs/00-pm/one-house-exemption-automation.plan.md` G-1 · D-3 ·
 * 엔진 설계 「4. 주택 수 산정」.
 *
 * ## G-1 — 무엇이 이중 트랙이었나
 *
 * 계산기는 주택 수를 **두 경로**로 안다:
 *   ① `householdHousingCount` 스칼라(사용자가 「1 / 2 / 3+」 버튼으로 선언)
 *   ④ `houses[]` 명부(**다른** 보유 주택 목록 — 양도 대상은 빠져 있다)
 * 둘이 어긋나도 **경고만** 띄운다(`house-count-divergence.ts`).
 *
 * 판정 메뉴(P4)는 **명부를 정본**으로 삼는다(D-3). 그래서 스칼라를 받지 않고 여기서 도출한다.
 *
 * ## 🔴 명부에는 양도 대상이 없다 — 실측
 *
 * UI 명부(`HouseEntry[]`)는 「다른 보유 주택」이고, 양도 대상은 **API 변환 층이**
 * `id: "selling"` 행으로 앞에 붙인다(`lib/calc/transfer-tax-api-houses.ts:29`).
 * 그래서 세대 주택 수는 **`1 + 명부 행 수`** 이며, 같은 식을 `house-count-divergence.ts:53`이
 * 이미 `structuralCount`로 쓰고 있다(표시 전용). 이 파일은 그 식을 **판정의 정본**으로 승격한다.
 *
 * ## 🔑 제외는 다시 구현하지 않는다
 *
 * §99의4·§98의9·보유 감면주택·§155②③ 상속 제외는 `runHouseCountExclusionStep`
 * (`transfer-tax-house-exclusion-step.ts`)이 이미 판정 **직전**에 계산한다. 여기서는 그 결과를
 * **화면이 읽을 형태로 옮기기만** 한다 — 제외 규칙을 두 벌 만들면 계산기와 판정 메뉴의
 * 주택 수가 조용히 갈린다.
 */
import { INHERITED_HOUSE, INVENTORY_HOUSE, TRANSFER_RENTAL_HOUSING } from "../legal-codes";
import type { InventoryHouseExclusionResult } from "../transfer-inventory-house-exclusion";
import { NEW_99_4_PARA5 } from "../legal-codes/transfer";
import type { HouseInfo } from "../types/multi-house-surcharge.types";
import type { InheritedHouseExclusionResult } from "../transfer-inheritance-exclusion";
import type { SpecialHouseExclusionResolution } from "../transfer-reductions/unsold-hybrid-p5";
import type { HouseCountExclusionResolution } from "../transfer-reductions/unsold-98-9";

/** 비과세 판정 주택 수에서 빠진 주택 1건 — 판정 메뉴 「주택 수 산정」 한 줄. */
export type OneHouseCountExclusion = {
  /**
   * 명부에서 특정된 경우의 행 id. 판정 메뉴는 조특법 제외도 명부 행에 붙여 보낸다.
   * 행을 모르는 선언(계산기에서 직접 입력한 선언)은 생략된다.
   */
  houseId?: string;
  /** 명부 순번(1부터 — 화면의 「보유 주택 N」)·취득일. `houseId`가 명부에서 찾아질 때만. */
  houseNo?: number;
  houseAcquisitionDate?: string;
  /** 사람이 읽는 제외 사유 */
  label: string;
  /** 근거 조문 — `legal-codes` 상수값 */
  legalBasis: string;
  /** §99의4 — 적용 한도 echo·「확인 필요」 고지(계획서 Q-9 (a)·Q-4·Q-5 (c)). 엔진 결과를 그대로 옮긴다 */
  notes?: string[];
};

/**
 * 주택 수 산정 결과.
 *
 * ⚠️ 이 타입은 **판정 메뉴 응답 전용**이고 `OneHouseJudgment`에 담지 않는다.
 *    제외를 계산하는 `runHouseCountExclusionStep`이 판정 **바깥**(`transfer-tax.ts` STEP 0.9)에서
 *    돌기 때문이다. 판정 안으로 옮기려면 호출 순서를 바꿔야 하고 그건 **세액 회귀 위험**이다
 *    (계획서 §17.7). 판정 메뉴는 route에서 조립해 응답에 함께 싣는다.
 */
export type OneHouseCountBreakdown = {
  /** 세대 보유 주택 수 — **양도 대상 포함** */
  total: number;
  /** §89①3호 판정에 쓰는 유효 주택 수 = `total` − 제외 */
  countedForExemption: number;
  excluded: OneHouseCountExclusion[];
  /**
   * 선언했으나 **요건 미달로 제외되지 않은** 조특법 §99의4·§98의9 (OH-28)·보유 감면주택.
   *
   * 🔑 성공 목록만 담으면 「왜 주택 수가 그대로인가」가 사라진다(`feedback_success_only_breakdown_hides_failures`).
   *    불성립 선언이 없으면 키 자체가 없다 — 선언하지 않은 사람에게 조문을 나열하지 않는다.
   */
  notApplied?: OneHouseCountNotApplied[];
};

/** 선언했으나 제외되지 않은 조문 1건 — 엔진 불성립 사유(`ineligibleReasons`)를 그대로 옮긴다. */
export type OneHouseCountNotApplied = {
  /** 선언이 붙은 명부 행 id (있을 때만) */
  houseId?: string;
  /** 명부 순번·취득일 — `OneHouseCountExclusion`과 같다. */
  houseNo?: number;
  houseAcquisitionDate?: string;
  label: string;
  legalBasis: string;
  reasons: string[];
};

/**
 * 명부 → 세대 보유 주택 수 (**정본**, G-1).
 *
 * @param engineHouses `buildTransferEngineInput`이 만든 엔진 형태의 `houses[]`
 *   (`id: "selling"` 행이 이미 앞에 붙어 있다). 명부가 비고 권리도 없으면 `undefined`가 오며,
 *   그때 세대는 **양도 대상 1채**뿐이다.
 *
 * 🔑 분양권·조합원입주권은 더하지 않는다 — §89①3호의 「주택 수」가 아니라 §89②의 별개 축이고,
 *    `house-count-divergence.ts:53`도 같은 이유로 주택 행만 센다(F7).
 *
 * 🔴 **양도 대상이 주택이 아니면 1을 더하지 않는다**(P4-3b). 조합원입주권을 양도하는 세대는
 *    §89①4호 가목이 「다른 주택을 보유하지 아니할 것」 = **0채**를 요구하는데, `selling` 행을
 *    주택으로 세면 명부가 비어도 1채가 되어 가목이 **절대 성립하지 않는다**.
 *    `buildHousesPayload`는 입주권 양도에도 `selling` 행을 붙이므로(중과 축에서 필요하다)
 *    여기서 그 행을 빼고 센다.
 */
export function deriveHouseholdHousingCount(
  engineHouses: HouseInfo[] | undefined,
  /** 양도 대상이 §89①3호의 「주택」인가. 기본값 `true` — 넘기지 않으면 종전 동작 그대로다. */
  sellingIsHousing = true,
): number {
  if (!engineHouses || engineHouses.length === 0) return sellingIsHousing ? 1 : 0;
  if (sellingIsHousing) return engineHouses.length;
  return engineHouses.filter((h) => h.id !== SELLING_HOUSE_ID).length;
}

/** `buildHousesPayload`가 양도 대상 행에 붙이는 고정 id. */
export const SELLING_HOUSE_ID = "selling";

/**
 * 명부 → 세대 보유 **조합원입주권 수** (§89①4호 본문 「조합원입주권을 1개 보유한 1세대」).
 *
 * 🔑 **양도하는 입주권 자체를 포함**한다 — 계산기 위젯의 안내문과 같은 규약이다
 *    (`Step4.tsx:470` 「양도하는 입주권 자체도 포함하여」).
 * 🔑 분양권(`presale_right`)은 세지 않는다. 그 보유 여부는 가·나목이 **따로** 묻는 축이고
 *    `oneRightPresaleGate`가 본다 — 여기 합치면 두 요건이 한 숫자로 뭉개진다.
 */
export function deriveHouseholdRightCount(
  presaleRights: readonly { type: "presale_right" | "redevelopment_right" }[] | undefined,
  /** 양도 대상이 조합원입주권인가. */
  sellingIsRedevelopmentRight: boolean,
): number {
  const listed = (presaleRights ?? []).filter((r) => r.type === "redevelopment_right").length;
  return listed + (sellingIsRedevelopmentRight ? 1 : 0);
}

/**
 * §99의4 적격 선언의 «보유기간»과 ⑥ 사후관리 고지 (리뷰 NH-80 · 사용자 결정 Q-23 — 결과 화면만).
 *
 * 값은 엔진 평가기가 낸 `ruralHoldingYears`·`clawbackWarning` 그대로다(재계산 금지). ④ 3년 보유 전 양도에도 특례가 적용되지만
 * 그 뒤 3년 이상 보유하지 아니하게 되면 ⑥에 따라 납부해야 하므로, 판정 메뉴도 계산기 결과 카드(`New994DetailCard`)와 같은 고지를 낸다.
 */
function new994AftercareNotes(applied: { id: string; ruralHoldingYears?: number; clawbackWarning?: boolean }): string[] {
  if (applied.ruralHoldingYears === undefined) return [];
  const label = applied.id === "new_99_4_hometown" ? "고향주택" : "농어촌주택";
  const notes = [`${label} 보유기간 ${applied.ruralHoldingYears}년 (양도일 기준)`];
  notes.push(
    applied.clawbackWarning
      ? `${label} 보유 3년 미만 — 양도 후에도 특례는 적용되지만(${NEW_99_4_PARA5.PRE_3YEAR_TRANSFER}), 이후 3년 이상 보유하지 못하게 되면 ` +
          `그 보유하지 아니하게 된 날이 속하는 달의 말일부터 2개월 이내에 특례를 받지 아니하였을 경우 납부하였을 세액(${NEW_99_4_PARA5.AFTERCARE_TAX_DECREE})을 ` +
          `양도소득세로 납부해야 합니다 (${NEW_99_4_PARA5.AFTERCARE}. 수용·상속·멸실 등 부득이한 사유는 제외 — ${NEW_99_4_PARA5.AFTERCARE_EXCEPTION_DECREE})`
      : `${label} 보유 3년 이상 — ${NEW_99_4_PARA5.PRE_3YEAR_TRANSFER}의 3년 보유 전 양도 특례를 적용한 경우가 아니라 ${NEW_99_4_PARA5.AFTERCARE} 사후관리 대상이 아닙니다`,
  );
  return notes;
}

/**
 * 제외 결과 3종 → 화면이 읽을 명세.
 *
 * 인자는 전부 `runHouseCountExclusionStep`이 이미 만든 값이다(재계산 금지 —
 * `feedback_aggregate_display_rederives_engine_value`).
 */
export function buildOneHouseCountBreakdown(p: {
  total: number;
  /** §99의4 농어촌·고향주택 / §98의9 준공후미분양 */
  houseCountExclusion: HouseCountExclusionResolution;
  /** 보유 감면주택 7조문 */
  specialHouseExclusion: SpecialHouseExclusionResolution;
  /** §155②③ 상속·공동상속 */
  inheritedExclusion: InheritedHouseExclusionResult;
  /**
   * §155②③ 상속주택 제외를 **이 판정의 주택 수에 반영하는가**. 기본 true.
   *
   * 🔴 조합원입주권 양도(§89①4호) 판정은 상속주택을 「다른 주택」에서 **빼지 않는다** — 시행령 §155②③은 「일반주택을
   *    양도하는 경우」 §154①을 적용하는 규정이라 입주권에 유추할 수 없다는 입장이다(E094 · 조심-2021-서-1117,
   *    `right-sale-special-act-exclusion.ts`의 `oneRightInputAfterSpecialActExclusionOf` — 판정 메뉴 `judgment-pipeline.ts`와 계산기 §166 분기가 부른다). 명세가 그 주택을 「주택 수 제외」로 보이면
   *    판정(가목 불성립 — 다른 주택 보유)과 명세(0채)가 갈린다(재검증 S03-6). false면 상속주택은 차감하지 않는다.
   */
  inheritedExclusionApplies?: boolean;
  /**
   * 재고주택(`isInventoryHouse`) 제외 — `runHouseCountExclusionStep`의 `inventoryExclusion` 그대로. 조합원입주권 양도 판정에서는 엔진이 애초에
   * 비워 주므로(`resolveInventoryHouseExclusion`) 별도 게이트가 없다. 생략하면 재고 항목이 없다(종전 호출부 호환).
   */
  inventoryExclusion?: InventoryHouseExclusionResult;
  /**
   * 엔진 형태 명부(`selling` 행 포함) — `houseId`를 「보유 주택 N · 취득일」로 바꿔 싣는 데만 쓴다.
   * 🔑 결과에 실어 두면 화면이 폼을 몰라도(이력 상세) 어느 주택인지 보인다.
   */
  houses?: HouseInfo[];
  /**
   * 영 §155⑳ 충족으로 판정에서 뺀 명부의 「장기임대」 행(`runOneHouseJudgmentPipeline`의 `rentalDeemedHouseIds`).
   * 판정은 그 행을 빼고 했으므로 명세도 같은 주택 수를 보인다 — 빠뜨리면 「2채 중 2채」 옆에 비과세가 뜬다.
   */
  rentalDeemedHouseIds?: string[];
  /**
   * §155④⑤ × ⑳ 합가 상대 쪽 장기임대주택(기준-2024-법규재산-0061)을 주택 수에서 뺐는가 — 엔진 표식(`mergeRentalCarveout`) 그대로.
   * 빠뜨리면 판정은 2채인데 명세는 「3채 중 3채」였다(2026-11 리뷰 D-24). 판정 메뉴 임대주택은 명부 밖 입력이라 행 id가 없을 수 있다.
   */
  mergeRentalCarveout?: { rentalRowId?: string };
}): OneHouseCountBreakdown {
  const others = (p.houses ?? []).filter((h) => h.id !== SELLING_HOUSE_ID);
  const locate = <T extends { houseId?: string }>(item: T): T => {
    const idx = item.houseId ? others.findIndex((h) => h.id === item.houseId) : -1;
    if (idx < 0) return item;
    return { ...item, houseNo: idx + 1, houseAcquisitionDate: others[idx].acquisitionDate.toISOString().slice(0, 10) };
  };
  const excluded: OneHouseCountExclusion[] = [];
  // NH-13 — 조특법으로 이미 뺀 주택이 상속주택이기도 하면 한 줄로 합치고 근거를 병기한다(주택 수에서는 한 번만 뺀다).
  const alsoInherited = (houseId: string | undefined) =>
    houseId !== undefined && p.inheritedExclusion.coveredBySpecialActHouseIds.includes(houseId)
      ? " · 상속주택(소득세법 시행령 §155②③)이기도 하지만 주택 수에서는 한 번만 뺍니다"
      : "";

  // §99의4 · §98의9 — 각 1채. 판정 메뉴는 선언에 명부 행 id를 싣는다.
  for (const applied of p.houseCountExclusion.appliedList) {
    const notes =
      applied.id !== "unsold_98_9" && applied.isEligible
        ? [
            ...(applied.appliedLimit
              ? [`적용 한도: 취득 당시 기준시가 합계 ${applied.appliedLimit.label.split(" — ")[0]} 이하 (${applied.appliedLimit.legalBasis})`]
              : []),
            ...(applied.notices ?? []),
            ...new994AftercareNotes(applied),
          ]
        : [];
    excluded.push({
      ...(applied.houseId ? { houseId: applied.houseId } : {}),
      label:
        (applied.id === "unsold_98_9"
          ? "준공후미분양주택 — 소유주택으로 보지 않음"
          : "농어촌주택등 — 소유주택으로 보지 않음") + alsoInherited(applied.houseId),
      legalBasis: applied.legalBasis,
      ...(notes.length > 0 ? { notes } : {}),
    });
  }

  // 보유 감면주택 — 엔트리 단위로 라벨·근거가 이미 있다.
  for (const entry of p.specialHouseExclusion.entries) {
    if (!entry.eligible) continue;
    excluded.push({
      ...(entry.houseId ? { houseId: entry.houseId } : {}),
      label: `${entry.articleLabel} — 주택 수 제외${entry.notice ? ` · ${entry.notice}` : ""}${alsoInherited(entry.houseId)}`,
      legalBasis: entry.legalBasis,
    });
  }

  // §155②③ 상속 — **행을 특정할 수 있는 유일한 축**이다. 입주권 양도 판정에는 적용하지 않는다(위 `inheritedExclusionApplies`).
  for (const h of p.inheritedExclusionApplies === false ? [] : p.inheritedExclusion.excludedHouses) {
    // ② 풀(`basis` "sole")에는 최대지분 공동상속주택도 든다 — 라벨만 행에서 도출한다(결정 #6, 기초 판정 근거는 같은 §155②).
    const largestCo = p.houses?.some((x) => x.id === h.houseId && x.isCoInherited === true) === true;
    excluded.push({
      houseId: h.houseId,
      label:
        h.basis === "sole"
          ? largestCo
            ? "공동상속주택(최대지분) — 주택 수 제외"
            : "상속주택 — 주택 수 제외"
          : "공동상속주택(소수지분) — 주택 수 제외",
      legalBasis:
        h.basis === "sole"
          ? INHERITED_HOUSE.EXEMPTION_SOLE_BASIS
          : INHERITED_HOUSE.EXEMPTION_CO_INHERITED_BASIS,
    });
  }

  // 재고주택 — 집행기준(행정해석) 근거. 비과세 판정 주택 수에서만 빼고 중과 주택 수에는 산입한다.
  for (const h of p.inventoryExclusion?.excludedHouses ?? []) {
    excluded.push({
      houseId: h.houseId,
      label: "재고주택 — 주택 수 제외 (비과세 판정 한정 · 중과 주택 수에는 산입)",
      legalBasis: INVENTORY_HOUSE.EXEMPTION_BASIS,
    });
  }

  if (p.mergeRentalCarveout) {
    excluded.push({
      ...(p.mergeRentalCarveout.rentalRowId ? { houseId: p.mergeRentalCarveout.rentalRowId } : {}),
      label: "합가 상대 쪽 장기임대주택 — 요건을 갖춰 주택 수에서 빼고 합가 특례를 적용",
      legalBasis: TRANSFER_RENTAL_HOUSING.PIT_RD_155_20,
    });
  }
  for (const houseId of p.rentalDeemedHouseIds ?? []) {
    excluded.push({
      houseId,
      label: "장기임대주택 — 거주주택 특례 요건 충족으로 거주주택을 1주택으로 봄",
      legalBasis: TRANSFER_RENTAL_HOUSING.PIT_RD_155_20,
    });
  }

  // 선언했으나 불성립 — 사유는 엔진 평가기가 낸 문장을 그대로 쓴다(재판정 금지).
  const notApplied: OneHouseCountNotApplied[] = [];
  for (const d of p.houseCountExclusion.details) {
    if (d.isEligible) continue;
    notApplied.push({
      ...(d.houseId ? { houseId: d.houseId } : {}),
      label:
        d.id === "unsold_98_9"
          ? "준공후미분양주택 — 요건 미충족으로 주택 수에서 빼지 않음"
          : "농어촌주택등 — 요건 미충족으로 주택 수에서 빼지 않음",
      legalBasis: d.legalBasis,
      reasons: d.ineligibleReasons.map((r) => r.message),
    });
  }
  // 보유 감면주택 불성립 — 종전에는 성공만 담아 「왜 주택 수가 그대로인가」가 사라졌다
  // (`feedback_success_only_breakdown_hides_failures`).
  for (const entry of p.specialHouseExclusion.entries) {
    if (entry.eligible) continue;
    notApplied.push({
      ...(entry.houseId ? { houseId: entry.houseId } : {}),
      label: `${entry.articleLabel} — ${entry.unconfirmed ? "확인되지 않아" : "요건 미충족으로"} 주택 수에서 빼지 않음`,
      legalBasis: entry.legalBasis,
      reasons: entry.reason ? [entry.reason] : [],
    });
  }

  // N-16 — ⑳ 카드로만 넣은 합가 상대 쪽 임대는 `p.total`(명부)에 없다. 위에서 제외 줄을 실었으므로 총수에 넣고 센다(명부 경로와 같게).
  const total = p.total + (p.mergeRentalCarveout && !p.mergeRentalCarveout.rentalRowId ? 1 : 0);

  return {
    total,
    // 음수 방지는 `runHouseCountExclusionStep`과 같은 규약(`Math.max(… , 0)`).
    countedForExemption: Math.max(total - excluded.length, 0),
    excluded: excluded.map(locate),
    ...(notApplied.length > 0 ? { notApplied: notApplied.map(locate) } : {}),
  };
}
