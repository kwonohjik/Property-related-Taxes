/**
 * 개발제한구역 조회 클라이언트 mediator — `/api/address/development-restriction-zone` 호출 래퍼.
 *
 * 사용자가 버튼을 눌러 한 번 조회한다(자동 호출·캐시 없음). 실패는 throw 대신 `ok:false` + 문장으로 돌려
 * 화면이 「자료 없음」과 「조회 실패」를 구별해 보여 준다.
 */

import type { DevelopmentRestrictionRelation } from "@/lib/geo/development-restriction-zone";

export type DevelopmentRestrictionLookup =
  | { ok: true; relation: DevelopmentRestrictionRelation; updatedAt?: string }
  | { ok: false; message: string };

const RELATIONS: ReadonlySet<string> = new Set(["inside", "partial", "adjacent", "unknown", "none"]);

export async function lookupDevelopmentRestrictionZone(target: {
  pnu?: string;
  jibun?: string;
}): Promise<DevelopmentRestrictionLookup> {
  const pnu = target.pnu?.trim() ?? "";
  const jibun = target.jibun?.trim() ?? "";
  if (!pnu && !jibun) return { ok: false, message: "자산 소재지(지번)를 먼저 입력하세요." };
  const params = new URLSearchParams(pnu ? { pnu } : { jibun });
  try {
    const res = await fetch(`/api/address/development-restriction-zone?${params}`, { method: "GET" });
    const data = (await res.json()) as {
      relation?: string;
      updatedAt?: string;
      error?: { message?: string };
    };
    if (!res.ok) return { ok: false, message: data.error?.message ?? "조회하지 못했습니다. 잠시 후 다시 시도하세요." };
    if (!data.relation || !RELATIONS.has(data.relation)) return { ok: false, message: "조회 결과를 해석하지 못했습니다." };
    return { ok: true, relation: data.relation as DevelopmentRestrictionRelation, updatedAt: data.updatedAt };
  } catch {
    return { ok: false, message: "조회 서비스에 연결하지 못했습니다. 잠시 후 다시 시도하세요." };
  }
}
