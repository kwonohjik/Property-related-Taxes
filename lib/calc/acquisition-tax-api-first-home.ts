/**
 * ④⑬ 생애최초 오피스텔(지특법 §36의3 · 2027.1.1. 이후 취득) 요청 본문 — 카드가 보이고 켠 경우만(⑤·⑧과 같은 술어).
 * 주택 칸(④ `isHousing` 블록)을 거치지 않으므로 면적·수도권·지분을 여기서 싣는다. 민간임대 경로가 이미 실은
 * 면적·수도권은 같은 폼 값이라 덮어써도 같다.
 */
import type { FormState } from "@/components/calc/acquisition/shared";
import { isOfficetelFirstHomeSelected } from "@/components/calc/acquisition/shared";

export function officetelFirstHomeBody(form: FormState): Record<string, unknown> {
  if (!isOfficetelFirstHomeSelected(form)) return {};
  const body: Record<string, unknown> = {
    isFirstHome: true,
    isOfficetelFirstHome: true,
    // false도 전송 — 빼면 ⑫·엔진이 「수도권 여부 미입력」으로 읽는다
    isMetropolitanRegion: form.isMetropolitanRegion,
  };
  const area = parseFloat(form.areaSqm);
  if (area > 0) body.areaSqm = area;
  const share = parseFloat(form.acquisitionOwnershipShare);
  if (share > 0 && share < 1) body.acquisitionOwnershipShare = share;
  if (form.isDepopulationAreaFirstHome) body.isDepopulationAreaFirstHome = true;
  if (form.isUnder40FirstHome) body.isUnder40FirstHome = true;
  return body;
}
