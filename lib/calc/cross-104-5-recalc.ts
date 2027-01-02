/**
 * §104⑤ 크로스 — **이력 재계산** (C-3d-1)
 *
 * 계획서: `docs/00-pm/cross-104-5-c3d-recalc.plan.md`
 *
 * ── 왜 필요한가 ────────────────────────────────────────────────────────
 * 크로스 합산은 이력의 **호별 값**(`clause1Bucket*`·`clause8*`/`clause9*`)을 읽는다. 그런데
 * 부동산 **단건**(`mode:"single"`) 결과에는 호 정보가 없고(`candidateClauses` 미노출 ·
 * `appliedRate`로 역추론 불가), 주식 **구 버전 이력**에도 아직 echo가 없다.
 * ⇒ 저장된 **`inputData`(폼)** 로 다시 계산해 그 값을 얻는다.
 *
 * 📌 **단건을 다자산으로 태워도 값은 바뀌지 않는다**(계획서 V-1 — 5케이스 실측).
 *   재계산은 「다른 값을 만드는 것」이 아니라 **호별 echo를 얻는 것**이다.
 *   ⚠️ 다만 5케이스는 감면·가산세를 포함하지 않았다 ⇒ 호출자는 재계산 전후를 **비교**해
 *     달라지면 알린다(계획서 X-2·X-5). 「불변이라 가정」하지 않는다.
 *   🔴 **다건 계산기가 지원하지 않는 모드는 값이 바뀐다** — 재개발 완공APT·조합원입주권(§166)은 단건이 §166 산식 +
 *     §89①3·4호로 비과세 0원인데, 다건 ④는 서브객체 없이 propertyType만 보내 일반 양도로 다시 계산한다
 *     (G2-2: 0 → 107,646,000 / 186,846,000). 그래서 아래 W-1처럼 **다건 ⑧ 게이트와 같은 술어**
 *     (`validateMultiSupportedMode`)로 막는다 — 화면이 막는 자산을 이 경로가 우회하지 못한다.
 *
 * 🔒 **`mode:"mixed-use"`(겸용주택)는 지원하지 않는다**(W-1) — 단건 전용 경로
 *   (`transfer-tax-mixed-use.ts`)라 다자산으로 옮기면 4부분 안분이 달라질 수 있는데
 *   **실측하지 않았다**. 안전측으로 제외한다.
 */
import { parseAmount } from "./number-parse";
import { GENERAL_BASIC_DEDUCTION } from "@/lib/tax-engine/long-residence-basic-deduction";
import {
  callMultiTransferTaxAPI,
} from "./multi-transfer-tax-api";
import { BLOCK_SHAREHOLDER_CROSSING_DATE_REQUIRED } from "./stock-effective-transfer-date";
import { isBlockShareholderCrossingDateMissing } from "./stock-effective-transfer-date";
import { callStockTransferTaxAPI, callStockTransferTaxAggregateAPI } from "./stock-transfer-tax-api";
import { validateMultiSupportedMode } from "./multi-transfer-tax-validate";
import { calcTemporaryTwoHouseSectionVisible } from "./temporary-two-house-section-scope";
import { PARENTAL_CARE_PARENT_AGE_REQUIRED_MESSAGE, parentalCareParentAgeMissing } from "./parental-care-age-issue";
import {
  defaultMultiTransferFormData,
  type MultiTransferFormData,
  type PropertyItem,
} from "@/lib/stores/multi-transfer-tax-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createInitialStockFormData, type StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { pickStockFilingUnitSync } from "@/lib/stores/calc-wizard-stock-filing-unit";
import type { AggregateTransferResult } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { OtherAssetResult } from "./cross-104-5-adapter";
import type { CalculationRecord } from "@/lib/storage/types";
import type { CrossLossExternalAsset } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { extractTaxYear, stockFormsOf } from "./cross-104-5-history";

/** 재계산 가능 여부 — 불가하면 사유를 그대로 화면에 쓴다 */
export type RecalcEligibility =
  | { ok: true; kind: "multi" | "single" }
  | { ok: false; reason: string };

/**
 * 부동산 이력이 재계산 가능한가.
 *
 * - 다자산 이력(`inputData.__multiTransfer`) → `properties`가 그대로 있다
 * - 단건 이력 → `PropertyItem` **하나**로 감싼다
 *   (`mode:"single"`은 **assets 1건**이다 — 2건 이상이면 `bundled`이고 그쪽은 이미
 *    `aggregated`를 품고 있어 재계산이 불필요하다. `transfer-tax-api.ts:726`)
 * - `mode:"mixed-use"` → ❌ 미지원(W-1)
 * - 다건 ⑧이 막는 모드(재개발·입주권·부담부증여·이월과세·일반/상업용건물·PHD·가업상속·다필지·컴패니언 등)가
 *   하나라도 있으면 ❌ — 다건 계산기에서 막히는 자산을 크로스 「다시 계산」이 우회하면 안 된다(G2-2)
 * - ③ 섹션이 보이는 구성에서 동거봉양 합가일만 있고 연령이 없으면 ❌ — 계산기 ⑧과 같은 술어(MHS2612-P10-V2).
 *   이 경로는 ⑧ 없이 ④에 태우므로 연령 없는 합가가 실려 ⑫ 400이 되는데, 이 화면에는 연령 칸이 없다(연령 칸 도입 전 이력).
 */
export function checkRealEstateRecalc(record: CalculationRecord): RecalcEligibility {
  const input = (record.inputData ?? {}) as Record<string, unknown>;
  const result = (record.resultData ?? {}) as Record<string, unknown>;

  if (result.mode === "mixed-use" || hasMixedUseHouse(input)) return { ok: false, reason: MIXED_USE_RECALC_REASON };
  if (input.__multiTransfer === true) {
    if (!Array.isArray(input.properties) || input.properties.length === 0) {
      return { ok: false, reason: "저장된 자산 목록이 비어 있어 다시 계산할 수 없습니다." };
    }
    const items = input.properties as PropertyItem[];
    for (const p of items) {
      const unsupported = p?.form ? validateMultiSupportedMode(p.form) : null;
      if (unsupported) return { ok: false, reason: unsupportedRecalcReason(unsupported, p.propertyLabel) };
      if (p?.form && parentAgeRecalcBlocked(p.form)) return { ok: false, reason: parentAgeRecalcReason(p.propertyLabel) };
    }
    return { ok: true, kind: "multi" };
  }
  if (!Array.isArray(input.assets) || input.assets.length === 0) {
    return { ok: false, reason: "저장된 입력이 비어 있어 다시 계산할 수 없습니다." };
  }
  const unsupported = validateMultiSupportedMode(input as unknown as TransferFormData);
  if (unsupported) return { ok: false, reason: unsupportedRecalcReason(unsupported) };
  if (parentAgeRecalcBlocked(input as unknown as TransferFormData)) return { ok: false, reason: parentAgeRecalcReason() };
  return { ok: true, kind: "single" };
}

const MIXED_USE_RECALC_REASON =
  "겸용주택(주택·상가 겸용) 계산은 합산 화면에서 다시 계산할 수 없습니다. " + "양도소득세 다건 계산기에서 직접 계산해 주세요.";

/** 단건·다건 이력의 입력에 겸용주택이 있는가 — 연간 합산은 겸용을 받지만 이 경로는 계속 막는다(W-1 · 계획서 multi-open-five-blocked-types Q-3 a). */
function hasMixedUseHouse(input: Record<string, unknown>): boolean {
  const forms = input.__multiTransfer === true ? ((input.properties ?? []) as PropertyItem[]).map((p) => p?.form) : [input as unknown as TransferFormData];
  return forms.some((f) => (f?.assets ?? []).some((a) => a.assetKind === "housing" && a.isMixedUseHouse === true));
}

/** 계산기 ⑧(`transfer-tax-validate-step1.ts`)과 같은 술어 — ④가 연령 없는 합가를 싣는 조합이다(MHS2612-P10-V2). */
function parentAgeRecalcBlocked(form: TransferFormData): boolean {
  return calcTemporaryTwoHouseSectionVisible(form) && parentalCareParentAgeMissing(form);
}

function parentAgeRecalcReason(label?: string): string {
  const msg = `${PARENTAL_CARE_PARENT_AGE_REQUIRED_MESSAGE} 계산기에서 이 이력을 불러와 연령을 선택하고 다시 계산·저장하세요.`;
  return label ? `"${label}": ${msg}` : msg;
}

/** 다건 ⑧이 막는 모드 — 같은 사유 문구에 「왜 합산 화면에서 못 쓰는지」를 앞세운다. */
function unsupportedRecalcReason(unsupported: string, label?: string): string {
  return (
    "이 계산은 합산 화면에서 다시 계산할 수 없습니다 — 다건 계산 경로가 지원하지 않는 항목이 있습니다. " +
    (label ? `"${label}": ${unsupported}` : unsupported)
  );
}

/**
 * 부동산 재계산 → `AggregateTransferResult`(호별 echo 포함).
 *
 * ⚠️ `annualBasicDeductionUsed`는 **문자열**로 넣는다 —
 *   `multi-transfer-tax-api.ts:70`이 `parseAmount(...)`로 파싱한다(계획서 X-1).
 */
export async function recalcRealEstate(
  record: CalculationRecord,
  opts: {
    annualBasicDeductionUsed?: number;
    /**
     * 🔴 크로스 §102② — **기타자산 쪽 자산을 통산 배열에 함께** 넣는다(계획서 §5.2 축 3).
     * 통산 «전» 값이라 엔진이 자기 자산과 처음부터 다시 배분한다.
     */
    crossLossOffsetExternal?: CrossLossExternalAsset[];
  } = {},
): Promise<AggregateTransferResult> {
  const eligibility = checkRealEstateRecalc(record);
  if (!eligibility.ok) throw new Error(eligibility.reason);

  const input = (record.inputData ?? {}) as Record<string, unknown>;
  // 배분을 주입하지 않으면(다시 계산 · 통산 측정) 저장한 기사용액을 그대로 쓴다. 저장값이 250만원을 넘으면 주입해도 그대로다 —
  // 일반분을 밖에서 다 썼고 장기거주주택 초과분(§103① 단서)도 일부 쓴 것이라 덮어쓰면 다시 공제된다.
  const savedUsed = parseAmount(String(input.annualBasicDeductionUsed ?? "0"));
  const used = String(savedUsed > GENERAL_BASIC_DEDUCTION ? savedUsed : (opts.annualBasicDeductionUsed ?? savedUsed));

  if (eligibility.kind === "multi") {
    const form = input as unknown as MultiTransferFormData;
    const properties = form.properties;
    return callMultiTransferTaxAPI({ ...form, annualBasicDeductionUsed: used }, properties, {
      crossLossOffsetExternal: opts.crossLossOffsetExternal,
    });
  }

  // 단건 폼 → PropertyItem 하나. 나머지 필드는 **기본값 상수**에서 가져온다(복제 금지 — W-4).
  const singleForm = input as unknown as TransferFormData;
  const taxYear = extractTaxYear(record) ?? new Date().getFullYear();
  const multiForm: MultiTransferFormData = {
    ...defaultMultiTransferFormData,
    taxYear,
    annualBasicDeductionUsed: used,
    properties: [],
  };
  const properties: PropertyItem[] = [
    {
      propertyId: "recalc-1",
      propertyLabel: typeof record.title === "string" && record.title.trim() ? record.title : "자산 1",
      form: singleForm,
      completionPercent: 100,
      sourceCalculationId: record.id,
    },
  ];
  return callMultiTransferTaxAPI(multiForm, properties, {
    crossLossOffsetExternal: opts.crossLossOffsetExternal,
  });
}

/**
 * 보내는 사본에서 비우는 신고 단위 칸(가산세 선언·신고일·기납부). 이 화면은 산출세액만 쓰고 이 칸들은 산출세액을
 * 바꾸지 않는데, 일부 종목만 보내면 기한 안의 무신고·분할 예정신고 기간 검사에 걸려 막힐 수 있다.
 * 신고 유형은 초깃값(예정신고)이면 그 기간 검사가 남아 과세기간 전체를 보는 확정신고로 둔다.
 */
const FILING_UNIT_RESET: Partial<StockTransferFormData> = {
  ...pickStockFilingUnitSync(createInitialStockFormData()),
  filingType: "final",
};

/**
 * 기타자산(주식 마법사) 재계산 — 한 종목이면 단건 결과, 둘 이상이면 합산 결과(둘 다 호별 echo 포함).
 *
 * 구 버전 이력은 `clause1Bucket*`·`clause9*`가 없는데, 폼을 다시 태우면 C-3a echo가 붙는다. 다종목 이력은
 * 고른 종목만 남긴 사본(`selectOtherAssetItems`)을 받는다.
 *
 * ⚠️ `realEstateGroupBasicDeductionUsed`도 **문자열**이다 —
 *   `stock-transfer-tax-api.ts:589`가 `parseIntOrZero(...)`로 파싱한다(X-1).
 */
export async function recalcOtherAsset(
  record: CalculationRecord,
  opts: {
    realEstateGroupBasicDeductionUsed?: number;
    /** 🔴 크로스 §102② — 종목마다의 **통산 후** 양도소득금액, 종목 순서(계획서 §5.2 축 3) */
    crossLossOffsetIncomes?: number[];
  } = {},
): Promise<OtherAssetResult> {
  const saved = stockFormsOf(record);
  if (saved.length === 0) throw new Error("저장된 입력이 없어 다시 계산할 수 없습니다.");
  // 이 경로는 ⑧을 거치지 않는다 — 새 칸이 없는 옛 분할 이력을 첫 매도일로 조용히 계산하지 않는다
  if (saved.some(isBlockShareholderCrossingDateMissing)) throw new Error(BLOCK_SHAREHOLDER_CROSSING_DATE_REQUIRED);
  const incomes = opts.crossLossOffsetIncomes;
  if (incomes && incomes.length !== saved.length) {
    throw new Error("통산한 기타자산 종목 수가 이력의 종목 수와 달라 다시 계산할 수 없습니다.");
  }
  // 배분을 주입하지 않으면(다시 계산 · 통산 측정) 저장한 기사용액 그대로다.
  const used = opts.realEstateGroupBasicDeductionUsed;
  const forms = saved.map((f) => ({
    ...f,
    ...FILING_UNIT_RESET,
    ...(used === undefined ? {} : { realEstateGroupBasicDeductionUsed: String(used) }),
  }));
  return forms.length === 1
    ? callStockTransferTaxAPI(forms[0], { crossLossOffsetIncome: incomes?.[0] })
    : callStockTransferTaxAggregateAPI(forms, { crossLossOffsetIncomes: incomes });
}
