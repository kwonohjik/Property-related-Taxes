/** 자산 안 세율 파트의 식별자 — 세율 판정·감면 귀속·다건 집계가 함께 쓴다(의존 없는 leaf). */
import type { ParcelRatePart } from "./transfer-tax-parcel-rate-parts";
import type { SplitRatePart } from "./transfer-tax-split-rate";

/** 자산 안에서 파트를 가리키는 키 — 토지·건물 파트는 종류, 필지별 파트는 종류 + 필지 이름. */
export type SplitPartKey = SplitRatePart["kind"] | `${ParcelRatePart["kind"]}#${string}`;
export const splitPartKeyOf = (p: { kind: SplitRatePart["kind"]; label?: string }): SplitPartKey =>
  p.label ? `${p.kind as ParcelRatePart["kind"]}#${p.label}` : p.kind;
