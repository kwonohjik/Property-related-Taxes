/**
 * 자산-수준 「공유 지분율」(%) → [0..1] 비율 — 서버도 쓰는 순수 leaf(React 없음).
 * `getOwnershipRatio`(`transfer-tax-api-asset-basics.ts`)와 **동치**여야 한다
 * (동치는 `__tests__/lib/calc/nbl-ownership-ratio-resort-gate.anchor.test.tsx`가 지킨다).
 * 그 파일은 React 컴포넌트(`CurrencyInput`)를 import해 서버 모듈이 직접 쓰지 못한다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

export function deriveOwnershipRatio(asset: AssetForm): number {
  const n = parseFloat(asset.ownershipNumerator || "100");
  const d = parseFloat(asset.ownershipDenominator || "100");
  if (!isFinite(n) || !isFinite(d) || d <= 0 || n <= 0) return 1;
  return Math.min(n / d, 1);
}
