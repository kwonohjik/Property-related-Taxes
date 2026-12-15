/**
 * ⑧ 수입금액비율 «필지별 계산»(영 §168의11② 후단) 검증 — `validateNblDetailedJudgment`의 수입금액비율 블록(업종 선택 분기) 안에서 부른다.
 *
 *  · 필지 행 검증(면적·당해 수입금액·당해 토지가액 빈칸 · 직전 수입 있으면 직전 토지가액 · Σ면적 = 자산 면적) — **⑫와 같은 leaf**(`revenueParcelsInputIssue`)·같은 문구. 별도 판정을 재정의하지 않는다.
 *  · 영위 기간(과세기간별)과 함께 켠 저장 상태 — 같은 문구(`REVENUE_PARCEL_PERIOD_EXCLUSIVE_MESSAGE`). 화면은 두 토글을 서로 배타로 그리지만 복원된 저장값 방어다.
 *
 * 게이트는 ④ 전송·⑤ 렌더와 같은 술어(`nblRevenuePerParcelOn`)다 — 어긋나면 «화면에 없는 행을 요구하며 영구 차단»이 된다.
 * 필드 키는 리터럴 접두 형태로 둔다(정적 게이트가 `${…}`를 `*`로 정규화해 읽는다) — 행 키는 id다: `nblRevenueParcels.{id}.{칸}`.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { REVENUE_PARCEL_PERIOD_EXCLUSIVE_MESSAGE, revenueParcelsInputIssue } from "@/lib/tax-engine/non-business-land/revenue-parcels-issue";
import { nblRevenueParcelPeriodConflict, nblRevenueParcelRowsOf, nblRevenuePerParcelOn } from "./nbl-revenue-parcel-scope";
import { fieldError } from "./transfer-tax-validate-field";

/** 필지별 계산 입력 검증. 첫 오류 메시지 또는 null. `label`은 «자산» 같은 접두(⑫에는 없는 ⑧ 전용 부분). */
export function validateNblRevenueParcels(asset: AssetForm, label: string): string | null {
  const prefix = `${label}: 수입금액비율 필지별 계산 — `;
  if (nblRevenueParcelPeriodConflict(asset)) return fieldError("nblRevenuePerParcel", `${prefix}${REVENUE_PARCEL_PERIOD_EXCLUSIVE_MESSAGE}`);
  if (!nblRevenuePerParcelOn(asset)) return null;

  const rows = nblRevenueParcelRowsOf(asset);
  const issue = revenueParcelsInputIssue({ rows, landArea: asset.acquisitionArea });
  if (!issue) return null;
  const row = issue.index === undefined ? undefined : rows[issue.index];
  if (!row) return fieldError("nblRevenueParcels", `${prefix}${issue.message}`);
  return fieldError(`nblRevenueParcels.${row.id}.${issue.part}`, `${prefix}${issue.message}`);
}
