/**
 * 가업이 둘 이상일 때의 기업별 공제분 — 결과 화면 링크와 사후관리 계산기의 단일 소스.
 * `biz=순번:영위연수:공제액:특구(0·1),…` 숫자만 싣는다(상호는 URL에 넣지 않는다).
 */
import type { FamilyBusinessPostMgmtMeta } from "@/lib/tax-engine/types/inheritance-family-business-postmgmt.types";

export type PostMgmtBusinessRow = NonNullable<FamilyBusinessPostMgmtMeta["businesses"]>[number];

export function familyBusinessUnitsQuery(businesses: FamilyBusinessPostMgmtMeta["businesses"]): string {
  if (!businesses) return "";
  const rows = businesses.map((b) => `${b.key}:${b.operatingYears}:${b.deduction}:${b.ofzExempt ? 1 : 0}`);
  return `&biz=${rows.join(",")}`;
}

/**
 * 링크 → 기업별 공제분. 형식이 다르거나 합계가 `originalDeduction`과 맞지 않으면 null — 합계 공제액 하나로 계산한다.
 */
export function familyBusinessUnitsFromParams(params: { get(name: string): string | null }): PostMgmtBusinessRow[] | null {
  const parts = params.get("biz")?.split(",") ?? [];
  if (parts.length < 2 || !parts.every((p) => /^\d+:\d+:\d+:[01]$/.test(p))) return null;
  const rows = parts.map((p) => {
    const [key, operatingYears, deduction, ofz] = p.split(":").map(Number);
    return { key, operatingYears, deduction, ofzExempt: ofz === 1 };
  });
  const total = rows.reduce((sum, r) => sum + r.deduction, 0);
  const unique = new Set(rows.map((r) => r.key)).size === rows.length;
  return unique && total === Number(params.get("originalDeduction")) ? rows : null;
}
