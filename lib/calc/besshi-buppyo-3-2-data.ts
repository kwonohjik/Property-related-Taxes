/**
 * besshi-buppyo-3-2-data — 별지 제9호서식 부표 3의2 배우자 상속공제 명세서 (화면·PDF 공유 어댑터)
 *
 * 서식 원문: 상증칙 별지 제9호서식 부표 3의2 <개정 2020. 3. 13.>
 * ⑤~⑧은 작성방법 1~4대로 부표 1의 ⑫⑬㉑⑰을 옮긴다(사용자 결정 2026-12-29 — ⑦은 장례비 포함).
 * 세액 계산의 §19 한도액은 상증령 §17①대로 장례비를 빼지 않으므로 ⑭와 다를 수 있어 주석으로 알린다.
 * ⑮는 세액 계산에 쓴 배우자공제액(부표 3 ㉖과 같은 값)이다.
 */

import { buildBuppyo1Data, type BuildBuppyo1Params } from "@/lib/calc/besshi-buppyo-1-data";
import { computeLegalShares, heirsAsIfNotRenounced } from "@/lib/tax-engine/inheritance-legal-share";
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";

/** 서식 칸 — 값을 알 수 없으면 null(빈칸). 추정하지 않는다 */
export interface Buppyo32Data {
  spouseEstate: number | null; // ①
  spouseDebt: number | null; // ②
  spouseExempt: number | null; // ③
  actualAmount: number | null; // ④
  grossTotal: number; // ⑤
  nonTaxable: number; // ⑥
  debts: number; // ⑦
  excluded: number; // ⑧
  base: number; // ⑨
  legateeNonHeir: number | null; // ⑩
  heirPriorGift: number | null; // ⑪
  ratio: string; // ⑫
  spouseGiftTaxBase: number | null; // ⑬
  limit: number | null; // ⑭
  deduction: number; // ⑮
  notes: string[];
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 배우자공제가 없으면(배우자 없음·비거주자) 또는 부표 1을 만들 수 없으면 null */
export function buildBuppyo32Data(p: BuildBuppyo1Params): Buppyo32Data | null {
  const detail = p.result.deductionDetail?.spouseDeductionDetail;
  const deduction = p.result.deductionDetail?.spouseDeduction ?? 0;
  const spouse = p.heirs.find((h) => h.relation === "spouse");
  if (!detail || !spouse || deduction <= 0) return null;
  const bp1 = buildBuppyo1Data(p);
  if (!bp1) return null;

  const legal = computeLegalShares(heirsAsIfNotRenounced([...p.heirs]));
  const numerator = legal.shares.find((s) => s.heirId === spouse.id)?.numerator ?? 0;
  if (numerator <= 0) return null;

  const notes: string[] = [];
  const table = detail.actualAmountTable;
  // 가. — 모두 나눈 경우만 ①②③이 있다. 나누지 않은 몫·직접 입력·기본값은 ④만 적는다
  const split = table && !table.undivided ? table : undefined;
  const actualAmount =
    detail.typedActualAmount ?? table?.actualAmount ?? detail.defaultActualAmountTable?.actualAmount ?? null;
  if (!split) {
    notes.push(
      "①~③은 배우자 몫을 모두 협의분할로 나눈 경우에만 적습니다. ④는 세액 계산에 쓴 금액이며 ①~③은 인쇄 후 작성합니다.",
    );
  }

  const [grossTotal, nonTaxable, debts, excluded] = [bp1.b["12"], bp1.b["13"], bp1.b["21"], bp1.b["17"]];
  const base = Math.max(0, grossTotal - nonTaxable - debts - excluded);

  const share = detail.legalShareTable;
  const limit = share
    ? Math.min(
        detail.capAmount,
        Math.max(
          0,
          safeMultiplyThenDivide(
            Math.max(0, base - share.legateeNonHeirDeducted + share.heirPriorGiftAdded),
            numerator,
            legal.denominator,
          ) - share.spouseGiftTaxBaseDeducted,
        ),
      )
    : null;
  if (limit === null) {
    notes.push("법정상속분을 직접 입력해 ⑩·⑪·⑬·⑭는 비웠습니다. 인쇄 후 작성합니다.");
  } else if (limit !== detail.legalShareCapped) {
    notes.push(
      `⑭는 서식 작성방법대로 ⑦에 부표 1 ㉑(장례비 포함)을 옮겨 계산해, 세액 계산의 한도액 ${won(detail.legalShareCapped)}과 다릅니다. ` +
        "세액 계산은 상속재산의 가액에서 공과금·채무만 빼고 장례비는 빼지 않습니다(상증령 §17①).",
    );
  }
  if (detail.floorApplied) notes.push("⑮는 배우자상속공제 최소금액 5억원을 적용한 금액입니다(상증법 §19④).");

  return {
    spouseEstate: split?.spouseEstateValue ?? null,
    spouseDebt: split?.spouseDebtDeducted ?? null,
    spouseExempt: split?.spouseExemptDeducted ?? null,
    actualAmount,
    grossTotal,
    nonTaxable,
    debts,
    excluded,
    base,
    legateeNonHeir: share?.legateeNonHeirDeducted ?? null,
    heirPriorGift: share?.heirPriorGiftAdded ?? null,
    ratio: `${numerator}/${legal.denominator}`,
    spouseGiftTaxBase: share?.spouseGiftTaxBaseDeducted ?? null,
    limit,
    deduction,
    notes,
  };
}
