/**
 * §45의3 일감몰아주기 — 폼 → 소유 그래프 변환·렌더/전송/검증 **게이트 단일 술어**(3중 패턴).
 *
 * ④ 변환(`gift-deemed-api-phase3.ts`)과 ⑧ 검증(`gift-deemed-validate-phase3.ts`)이 **같은 함수**로 노드를 만들고
 * 같은 술어로 «화면에 있는 값만» 다룬다. UI(`related-corp-node-ops.ts`)는 아래 `isRcGraphVisible`·`isRcSec14Visible`을
 * re-export해 렌더 게이트로 쓴다 — 렌더·전송·검증이 한 술어를 공유해야 «UI는 통과하는데 validate가 차단»하는 모순이 없다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { parseDecimal } from "@/lib/calc/number-parse";
import type { RcIntermediaryCorpItem } from "@/lib/tax-engine/gift-deemed/types";
import { isRcSec14Candidate } from "@/lib/tax-engine/gift-deemed/related-corp-helpers";
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";
import type { RcIntermediaryRow } from "@/components/calc/deemed-gift/deemed-form-rows";
import type { RcSalesRow } from "@/components/calc/deemed-gift/deemed-form-rows";

/** string(%) → 분수(분모 10,000) — 기존 ④ `parseRatio`와 같은 변환 */
export const rcParseRatio = (pctStr: string) => ({ numer: Math.round(parseDecimal(pctStr) * 100), denom: 10_000 });

/** 섹션 3(간접출자법인·상위 법인) 렌더 게이트 = 전송 게이트 = 검증 게이트: 법인주주가 하나라도 있을 때 */
export const isRcGraphVisible = (form: Pick<DeemedFormState, "rcShareholders">): boolean =>
  form.rcShareholders.some((s) => s.isCorporate);

/**
 * ⑭1호·2호·3호·4호 블록 렌더 게이트 = 전송 게이트 = 검증 게이트: 특수관계법인이고 ⑩ 호가 없거나 **전부 ⑩3호**인 매출처.
 * 엔진 단일 술어 `isRcSec14Candidate`에 위임한다(별도 정의 금지 — 기획재정부 재산세제과-228: ⑩3호 차감 후 잔여에 ⑭).
 */
export const isRcSec14Visible = (row: Pick<RcSalesRow, "isRelated" | "exclusionTypes">): boolean =>
  isRcSec14Candidate({ isRelated: row.isRelated, exclusionTypes: row.exclusionTypes.filter((t) => t !== "") });

/** 노드 표시명 — 상위 전용 = `name`, 직접 주주 = 주주 행 이름. 내부 id 비노출 */
export function rcNodeLabel(row: RcIntermediaryRow, form: Pick<DeemedFormState, "rcShareholders">): string {
  const own = row.upperOnly ? (row.name ?? "").trim() : form.rcShareholders.find((s) => s.id === row.corpShareholderId)?.name.trim();
  return own || "(이름 없음)";
}

/**
 * 폼 노드 행 → 엔진 `intermediaryCorps`. 게이트가 닫혀 있으면 빈 목록(화면에 없는 행이 엔진에 가지 않는다).
 * 행 필터(`corpShareholderId !== ""`)는 기존 ④와 같다 — ⑧이 빈 행을 먼저 차단하므로 «노드 인덱스 = 폼 행 인덱스»다.
 */
export function buildRcIntermediaryCorps(form: DeemedFormState, dividendOn: boolean): RcIntermediaryCorpItem[] {
  if (!isRcGraphVisible(form)) return [];
  const corpIdOfRow = new Map(form.rcIntermediaryCorps.map((r) => [r.id, r.corpShareholderId]));
  return form.rcIntermediaryCorps
    .filter((row) => row.corpShareholderId !== "")
    .map((row) => ({
      corpShareholderId: row.corpShareholderId,
      ...(row.upperOnly ? { name: (row.name ?? "").trim() } : {}),
      // 상위 전용 법인은 수혜법인의 직접 주주가 아니다 — 직접지분 칸이 없고 엔진에는 0/1을 보낸다
      stakeInBeneficiary: row.upperOnly ? { numer: 0, denom: 1 } : rcParseRatio(row.stakeInBeneficiaryPctStr),
      ...(dividendOn ? { distributableProfit: parseAmount(row.distributableProfitStr) } : {}),
      owners: row.owners.map((o) => ({
        individualId: o.individualId,
        ratio: rcParseRatio(o.ratioPctStr),
        ...(dividendOn ? { dividendIncome: parseAmount(o.dividendIncomeStr) } : {}),
      })),
      ...((row.corpOwners ?? []).length > 0
        ? {
            corpOwners: (row.corpOwners ?? []).map((co) => ({
              // 폼 행 id → 그 행의 corpShareholderId(= 엔진 노드 id). 해소 실패(고아)는 ""로 보내 ⑫가 막는다
              corpId: corpIdOfRow.get(co.upperRowId) ?? "",
              ratio: rcParseRatio(co.ratioPctStr),
            })),
          }
        : {}),
    }));
}
