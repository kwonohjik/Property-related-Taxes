/**
 * 수입금액비율 «필지별 계산»(영 §168의11② 후단) 입력 검증 leaf — **⑧(`transfer-tax-validate-nbl-revenue-parcel.ts`)과 ⑫(`transfer-tax-schema-nbl-refines.ts`)가 같은 함수·같은 문구**를 쓴다.
 * (선례 `revenueHistoryInputIssue`·`wholesaleItemIssue` — 한쪽만 고치면 «UI 통과 ↔ API 400» 모순이 생긴다.) 순수 함수 · 문자열 행을 받는다(폼·와이어 공용).
 *
 * 규칙(계획서 §0 Q-B · §3):
 *   · 필지 2건 미만이면 필지별 모드는 비활성이라 검사하지 않는다(= 단일 계산).
 *   · 면적·당해 수입금액·당해 토지가액은 **빈칸 차단**. 당해 수입금액 **0은 허용**(수입 없는 필지가 정상), 면적·토지가액은 0 초과.
 *   · 직전 수입금액은 선택 — 있으면 직전 토지가액 필수(`priorRevenueWithoutLandValue` 단일 소스). 직전 토지가액만 있는 쪽은 ②≤①이라 막지 않는다.
 *   · Σ필지 면적 = 자산 면적 — 자동 보정·허용오차 없음(마이크로㎡ 정수 비교, `area-limit.ts` 규약).
 */
import { sumAreas, toAreaMicro } from "../area-limit";
import { priorRevenueWithoutLandValue } from "./revenue-test";

export interface RevenueParcelRowRaw {
  id?: string;
  landArea?: string;
  currentRevenue?: string;
  currentLandValue?: string;
  priorRevenue?: string;
  priorLandValue?: string;
}

/** `areaSum` = 목록 수준(행에 귀속되지 않음) · 그 밖은 행의 칸. */
export type RevenueParcelIssuePart = "id" | "landArea" | "currentRevenue" | "currentLandValue" | "priorRevenue" | "priorLandValue" | "areaSum";

export interface RevenueParcelInputIssue {
  part: RevenueParcelIssuePart;
  /** 0부터. `areaSum`은 없다 */
  index?: number;
  message: string;
}

/** 영위 기간(과세기간별 판정)과 함께 켠 입력 — ⑧·⑫·엔진이 같은 문구. 필지×연도 표는 v1 범위 밖이다. */
export const REVENUE_PARCEL_PERIOD_EXCLUSIVE_MESSAGE =
  "수입금액비율을 「필지별로 계산」하는 것과 「업종 영위 기간(과세기간별 판정)」은 함께 쓸 수 없습니다. 하나를 끄세요. (영 §168의11②)";

/** 엔진(`judgeByParcels`)도 이 문구로 던진다. */
export function revenueParcelAreaSumMessage(sum: number, landArea: number): string {
  return `필지 면적의 합(${sum}㎡)이 양도하는 토지 면적(${landArea}㎡)과 다릅니다. 필지별 면적의 합이 토지 면적과 같아야 합니다.`;
}

/** 빈칸 → undefined · 형식 오류 → NaN · 숫자 → 값. 천 단위 콤마·공백은 허용(폼 입력과 같다). */
function parseCell(s: string | undefined): number | undefined {
  const t = (s ?? "").replace(/[,\s]/g, "");
  if (t === "") return undefined;
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN;
}

const row = (i: number) => `필지 ${i + 1}번`;

export function revenueParcelsInputIssue(p: {
  rows: readonly RevenueParcelRowRaw[] | undefined;
  /** 자산(양도 토지) 면적. 읽을 수 없으면 «면적 합» 규칙은 건너뛴다(앞 단계 검증 몫) */
  landArea: string | number | undefined;
}): RevenueParcelInputIssue | undefined {
  const rows = p.rows ?? [];
  if (rows.length < 2) return undefined;

  const seen = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const id = (r.id ?? "").trim();
    if (id === "" || seen.has(id)) return { part: "id", index: i, message: `${row(i)} — 식별자가 비었거나 다른 필지와 겹칩니다. 필지를 지우고 다시 추가하세요.` };
    seen.add(id);

    const area = parseCell(r.landArea);
    if (area === undefined || !Number.isFinite(area) || area <= 0) return { part: "landArea", index: i, message: `${row(i)} — 면적(㎡)을 0보다 큰 숫자로 입력하세요.` };

    const cur = parseCell(r.currentRevenue);
    if (cur === undefined) return { part: "currentRevenue", index: i, message: `${row(i)} — 당해 과세기간 수입금액을 입력하세요. 수입이 없는 필지는 0을 입력합니다.` };
    if (!Number.isFinite(cur) || cur < 0) return { part: "currentRevenue", index: i, message: `${row(i)} — 당해 과세기간 수입금액(${r.currentRevenue})은 0 이상의 숫자여야 합니다.` };

    const lv = parseCell(r.currentLandValue);
    if (lv === undefined || !Number.isFinite(lv) || lv <= 0) return { part: "currentLandValue", index: i, message: `${row(i)} — 당해 토지가액(양도일 기준시가)을 0보다 큰 금액으로 입력하세요.` };

    const prior = parseCell(r.priorRevenue);
    if (prior !== undefined && (!Number.isFinite(prior) || prior < 0)) return { part: "priorRevenue", index: i, message: `${row(i)} — 직전 과세기간 수입금액(${r.priorRevenue})은 0 이상의 숫자여야 합니다.` };

    const priorLv = parseCell(r.priorLandValue);
    if (priorLv !== undefined && (!Number.isFinite(priorLv) || priorLv <= 0)) return { part: "priorLandValue", index: i, message: `${row(i)} — 직전 토지가액(${r.priorLandValue})은 0보다 큰 금액이어야 합니다.` };
    if (priorRevenueWithoutLandValue({ priorRevenue: prior, priorLandValue: priorLv }))
      return { part: "priorLandValue", index: i, message: `${row(i)} — 직전 과세기간 수입금액을 입력했으면 직전 토지가액도 입력하세요. 없으면 비율②(당해+직전)가 계산되지 않아 당해 비율①만으로 판정됩니다. (영 §168의11②)` };
  }

  const land = typeof p.landArea === "number" ? p.landArea : parseCell(p.landArea);
  if (land !== undefined && Number.isFinite(land)) {
    const sum = sumAreas(...rows.map((r) => parseCell(r.landArea) as number));
    if (toAreaMicro(sum) !== toAreaMicro(land)) return { part: "areaSum", message: revenueParcelAreaSumMessage(sum, land) };
  }
  return undefined;
}
