/**
 * 양도세 계산기 ⑧ — 「다른 보유 주택」 행의 공시가격(`officialPrice`)이 결론에 쓰이는가.
 *
 * 엔진이 명부 행의 `officialPrice`를 읽는 곳(2026-12-22 grep 전수):
 *  1. 가액기준 지역의 §167의3①1호 3억 이하 불산입·⑩호 그룹 배제 — `multi-house-surcharge-count.ts` `resolveLowPriceLocalHouse`·
 *     `multi-house-surcharge-group-exclusion.ts` `isGroupExcludable` ⇒ `houseRowIsValueCriteria`(판정 메뉴 ⑧과 같은 술어)
 *  2. 장기임대 행의 임대개시·취득 당시 공시가격 미입력 시 대체값 — `multi-house-surcharge-count.ts` `toNormalizedFromHouse`
 *  3. 조특법 §99의4⑤(2019.1.1.~2020.12.31. 양도) 두 주택 공시가격 합산 6억 — `transfer-reductions/new-99-4-para5.ts`
 * 양도 주택 자신의 가격(§167의10①9호 등)은 명부 행이 아니라 자산 칸이 싣는다.
 * 그 밖(수도권 지역기준 · 임대 아님 · §99의4⑤ 범위 밖)이면 값이 세액에 닿지 않는다 — 서초 교재 사례 실측: 0원·1원·1억·10억 모두 같은 세액.
 */
import { houseRowIsValueCriteria } from "./surcharge-price-criteria";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";
import {
  NEW_99_4_PARA5_TRANSFER_FROM,
  NEW_99_4_PARA5_TRANSFER_TO,
} from "@/lib/tax-engine/transfer-reductions/new-99-4-para5";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** §99의4⑤ 평가 범위 — 양도일이 2019~2020이고 농어촌·고향주택 선언이 있다(취득일 선후는 엔진이 가른다 — 넓게 잡는다). */
function new994Para5InScope(form: Pick<TransferFormData, "transferDate" | "assets">): boolean {
  const td = form.transferDate;
  if (!td || td < iso(NEW_99_4_PARA5_TRANSFER_FROM) || td > iso(NEW_99_4_PARA5_TRANSFER_TO)) return false;
  return (form.assets ?? []).some((a) =>
    (a.reductions ?? []).some((r) => r.type === "new_99_4_rural" || r.type === "new_99_4_hometown"),
  );
}

export function calcHouseRowPriceRequired(
  h: Pick<HouseEntry, "regionCode" | "region" | "isLongTermRental">,
  form: Pick<TransferFormData, "transferDate" | "assets">,
): boolean {
  return houseRowIsValueCriteria(h) || h.isLongTermRental === true || new994Para5InScope(form);
}
