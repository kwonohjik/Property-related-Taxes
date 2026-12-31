/**
 * besshi-buppyo-8-data — 별지 제9호서식 부표 8 서화ㆍ골동품 등 상속재산 명세서 (화면·PDF 공유 어댑터)
 *
 * 서식 원문: 상증칙 별지 제9호서식 부표 8 <신설 2025. 3. 21.>
 * 작품 정보를 켠 「기타재산」을 상속인별로 옮긴다. 배분을 입력하지 않은 자산은 상속인 칸을 비운다(자동 안분 금지).
 */

import { resolveEstateItemValue } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 작성방법 2 — 작품 구분 코드 */
export const ARTWORK_CODES = [
  ["01", "서양화"], ["02", "동양화"], ["03", "데생"], ["04", "파스텔"], ["05", "콜라주"],
  ["06", "판화"], ["07", "인쇄화"], ["08", "석판화"], ["09", "골동품"], ["10", "기타"],
  ["11", "서예"], ["12", "조각"], ["13", "도자기"], ["14", "사진"], ["ZZ", "해당없음"],
] as const;

export interface Besshi8Data {
  rows: {
    heirName: string;
    residentNumber: string;
    workCode: string;
    artist: string;
    title: string;
    year: string;
    material: string;
    size: string;
    value: number;
  }[];
  notes: string[];
}

export function buildBesshi8Data(estateItems: EstateItem[] | undefined, heirs: Heir[] | undefined, deathDate?: string): Besshi8Data | null {
  const works = (estateItems ?? []).filter((e) => e.category === "other" && e.artworkInfo);
  if (works.length === 0) return null;

  const rows: Besshi8Data["rows"] = [];
  let unassigned = false;
  for (const item of works) {
    const w = item.artworkInfo!;
    const base = {
      workCode: w.workCode ?? "",
      artist: w.artist ?? "",
      title: w.title || item.name,
      year: w.year ?? "",
      material: w.material ?? "",
      size: w.size ?? "",
    };
    const shares = (item.heirAllocations ?? []).filter((a) => a.amount > 0);
    if (shares.length === 0) {
      unassigned = true;
      rows.push({ heirName: "", residentNumber: "", ...base, value: resolveEstateItemValue(item, deathDate) });
      continue;
    }
    for (const a of shares) {
      const heir = heirs?.find((h) => h.id === a.heirId);
      rows.push({ heirName: heir?.name ?? "", residentNumber: heir?.residentNumber ?? "", ...base, value: a.amount });
    }
  }

  const notes = ["⑩에는 입력한 평가액을 적었습니다. 전문분야별 2개 이상 전문감정기관 감정가액의 평균액이어야 합니다(작성방법 4)."];
  if (unassigned) notes.push("상속인별 배분을 입력하지 않은 작품은 ②·③을 비웠습니다.");
  return { rows, notes };
}
