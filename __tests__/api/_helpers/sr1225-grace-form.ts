/**
 * 「한시 유예와 연혁 고지」 시료 — SR1225-49 · 112 · 117 · 118 anchor 공용.
 *
 * 공통 시료: 2014-01-01 취득 5억 → 10억(양도 당시 기준시가 7억) · 서초구 1채를 더 보유한 2주택.
 * 화면 폼 → ⑧ `collectStepIssues` → ④ `buildTransferTaxRequestBody` → ⑫⑭ transfer route. 호출하는 테스트가 세율·rate limit을 mock한다.
 */
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { otherHouse, regionForm, type Obj } from "./sr1225-region-form";

export const GANGNAM = { regionCode: "1168010600", addressJibun: "서울특별시 강남구 역삼동 1" };
const PRICES = { acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "500000000", actualSalePrice: "1000000000", standardPriceAtTransfer: "700000000" };

/** 다목 — 토지거래허가 대상 아님 · 2026-04-20 계약 · 계약금 증빙 확인 */
export const daGrace = (o: Obj = {}): Obj => ({ contractDate: "2026-04-20", isLandPermitTarget: false, permitGranted: false, depositReceiptConfirmed: true, ...o });
/** 나목 — 2026-05-08 허가 신청 · 허가 · 2026-07-20 계약 · 계약금 증빙 확인 */
export const naGrace = (o: Obj = {}): Obj => ({
  contractDate: "2026-07-20", isLandPermitTarget: true, permitApplicationDate: "2026-05-08", permitGranted: true, depositReceiptConfirmed: true, ...o,
});

export function graceForm(o: { asset?: Obj; transferDate: string; gracePeriod?: Obj; houses?: Obj[] }): TransferFormData {
  const f = regionForm({ asset: { ...GANGNAM, ...PRICES, ...(o.asset ?? {}) }, houses: o.houses ?? [otherHouse("h1")], transferDate: o.transferDate });
  return (o.gracePeriod ? { ...f, gracePeriod: o.gracePeriod } : f) as TransferFormData;
}

export interface GraceRun {
  totalTax: number;
  calculatedTax: number;
  suspended: boolean;
  basis: string | undefined;
  deadline: string | undefined;
  notices: string[];
}

/** ⑧ 오류 0건 확인 → ④ → ⑫⑭ — ⑧이 막거나 계산이 400이면 실패한다 */
export async function runGrace(f: TransferFormData): Promise<GraceRun> {
  const issues = [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).map((i) => `${i.field}: ${i.message}`));
  if (issues.length > 0) throw new Error(`⑧ ${issues.join(" / ")}`);
  const body = JSON.parse(JSON.stringify(buildTransferTaxRequestBody(f))) as Obj;
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any;
  if (res.status !== 200) throw new Error(`${res.status} ${JSON.stringify(json).slice(0, 400)}`);
  const r = json.data.result ?? json.data;
  const d = r.multiHouseSurchargeDetail ?? r.multiHouseSurchargeEvaluation ?? {};
  return {
    totalTax: r.totalTax,
    calculatedTax: r.calculatedTax,
    suspended: r.isSurchargeSuspended === true,
    basis: r.surchargeSuspensionBasis,
    deadline: r.surchargeSuspensionDeadline ? String(r.surchargeSuspensionDeadline).slice(0, 10) : undefined,
    notices: [...new Set([...(r.warnings ?? []), ...(d.warnings ?? [])])] as string[],
  };
}
