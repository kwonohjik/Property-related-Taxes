"use client";

/**
 * D1 교재식 표 — 보유 주택마다 ①판정기준 ②기준시가 ③주택 수 산입 ④조정대상지역 ⑤「이 주택을 양도한다면」
 * (계획서 `multi-house-surcharge-judgment-menu.plan.md` §5.5 · P7).
 *
 * 행: 양도 예정 주택(맨 위·강조) → 명부 순서 → 분양권·입주권 → 양도일 현재 미보유. 조합원입주권을 양도하면 양도 예정 입주권 행이
 * 맨 위이고 주택 행은 모두 간이 판정이다(V-5). 판정은 하지 않는다 — 응답의 행 판정과
 * 입력 사실(기준시가·명부 순번)만 옮긴다(T5). ⑤의 다른 행은 같은 양도일에 그 주택을 판다고 본 **간이 판정**이다(D6 · F-6).
 */
import { REGION_REASON_TEXT } from "@/lib/tax-engine/multi-house-surcharge-narrative-steps";
import { SELLING_RIGHT_ROW_ID } from "@/lib/tax-engine/multi-house-surcharge-narrative-steps";
import { isNewHouseBuilderInventory } from "@/lib/calc/inventory-house-scope";
import { EXCLUDED_REASON_LABEL } from "@/components/calc/MultiHouseSurchargeDetailCard";
import { HOLDING_START_INHERITANCE_BASIS } from "@/lib/tax-engine/multi-house-surcharge-holding-start";
import { surchargeRowTableNotices } from "@/lib/tax-engine/multi-house-surcharge-crisis-origin";
import { HOLDING_START_KIND_LABEL } from "./SurchargeHoldingStartLine";
import { ymdOf } from "./SurchargeHoldingStartLine";
import { TRANSFER_RENTAL_HOUSING } from "@/lib/tax-engine/legal-codes/transfer";
import { swapBlockedReason } from "@/lib/calc/swap-selling-house";
import { countExclusionHouseRef } from "@/components/calc/results/transfer/count-exclusion-house-ref";
import type {
  SurchargeHouseRow,
  SurchargeRightRow,
} from "@/app/api/calc/multi-house-surcharge-judgment/surcharge-judgment-payload";
import type { HouseEntry, PresaleRightEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { priceCell, RIGHT_COUNT_REASON_LABEL, RIGHT_TYPE_LABEL, rowConclusionLabel } from "./surcharge-labels";

const SELLING = "selling";

type Props = {
  houses: SurchargeHouseRow[];
  rights: SurchargeRightRow[];
  /** 입력 사실 — 명부 순번·기준시가 표시용 */
  formHouses: readonly HouseEntry[];
  formRights: readonly PresaleRightEntry[];
  sellingStdPrice: string | undefined;
  /** 양도 조합원입주권의 종전 주택의 가격(입력값) — 양도 예정 입주권 행 ② */
  sellingRightValue?: string;
  /** 응답의 중과 판정 주택 수(정밀 판정 echo) — 화면이 행을 세어 다시 만들지 않는다(F-8). 응답에 없으면(입주권 양도에서 행마다 다르면) 줄을 그리지 않는다 */
  effectiveHouseCount: number | undefined;
  /**
   * MHS2612-MS-45 — 응답 `cardRentalHouseIds`의 개수(echo). 판정에 함께 넣은 §155⑳ 카드 임대주택 호수라 표에는 행이 없다.
   * 0이거나 없으면 출처 줄을 그리지 않는다. 「이 중 K호」라고 쓰지 않는다 — 1호(지방 3억 이하)로 수에서 빠진 호가 있으면 수와 맞지 않는다.
   */
  cardRentalCount?: number;
  /** D6 「이 주택을 양도 예정 주택으로 바꿔 판정」 — 확인 대화상자와 맞바꾸기는 폼을 가진 오케스트레이터가 한다 */
  onSwapSelling?: (houseId: string) => void;
};

// MHS2612-MS-64 — 글리프 span은 role=img로 이름(aria-label)을 갖는다
function Yes({ label }: { label: string }) {
  return (
    <span role="img" aria-label={label} className="text-emerald-700 dark:text-emerald-400">
      ○
    </span>
  );
}
function No({ label }: { label: string }) {
  return (
    <span role="img" aria-label={label} className="text-rose-700 dark:text-rose-400">
      ×
    </span>
  );
}

/** ① 판정기준 — 코드가 있으면 응답의 분류·이유, 없으면 입력한 수동 지역 구분 */
function criteriaCell(row: SurchargeHouseRow, entry: HouseEntry | undefined): string {
  if (row.regionCriteria) {
    const base = row.regionCriteria.criteria === "REGION" ? "지역기준" : "가액기준";
    return row.regionCriteria.reason === "no_code" ? base : `${base} (${REGION_REASON_TEXT[row.regionCriteria.reason].replace(/이?라$/, "")})`;
  }
  // 양도 주택은 코드가 없으면 ④가 지역기준으로 싣는다(`deriveHouseRegionFromCode`)
  const capital = row.houseId === SELLING ? true : entry?.region === "capital";
  return `${capital ? "지역기준" : "가액기준"} · 주소 미입력`;
}

/** 조합원입주권·분양권 행 — 주택이 아니라 ①④는 비우고 ⑤는 언제나 「중과 없음」(자산 게이트) */
function RightRow({ right, name, price, selling }: { right: SurchargeRightRow; name: string; price: string | undefined; selling?: boolean }) {
  return (
    <tr
      data-testid={`surcharge-row-${right.rightId}`}
      className={`border-b align-top ${selling ? "bg-violet-50 font-medium dark:bg-violet-950/30" : ""}`}
    >
      <td className="px-2 py-2">{name}</td>
      <td className="px-2 py-2">—</td>
      <td className="whitespace-nowrap px-2 py-2 text-right font-mono tabular-nums">{priceCell(price)}</td>
      <td className="px-2 py-2" data-testid={`surcharge-cell-counted-${right.rightId}`}>
        {right.countReason === "counted" && !right.spouseSubtracted ? (
          <Yes label="산입" />
        ) : (
          <>
            <No label="불산입" />{" "}
            {right.spouseSubtracted ? "혼인 배우자 보유 차감(§167의4⑤)" : RIGHT_COUNT_REASON_LABEL[right.countReason]}
          </>
        )}
      </td>
      <td className="px-2 py-2">—</td>
      <td className="px-2 py-2">중과 없음 (주택이 아님)</td>
    </tr>
  );
}

export function SurchargeHouseTable({
  houses,
  rights,
  formHouses,
  formRights,
  sellingStdPrice,
  sellingRightValue,
  effectiveHouseCount,
  onSwapSelling,
  cardRentalCount,
}: Props) {
  const judged = new Set(houses.map((h) => h.houseId));
  const sellingRight = rights.find((r) => r.rightId === SELLING_RIGHT_ROW_ID);
  const heldRights = rights.filter((r) => r.rightId !== SELLING_RIGHT_ROW_ID);
  const notOwned = formHouses.filter((h) => !judged.has(h.id));
  // MHS2612-MS-46 (가) — 양도일 당일·뒤에 취득해 응답 `rights`에 없는 권리. 날짜는 비교하지 않고 응답과 대조만 한다(T5) — 주택 `notOwned`와 같은 방식.
  const heldRightIds = new Set(rights.map((r) => r.rightId));
  const notHeldRights = formRights.filter((r) => !heldRightIds.has(r.id));

  const nameOf = (id: string) => (id === SELLING ? "양도 예정 주택" : (countExclusionHouseRef(formHouses, id) ?? "보유 주택"));

  return (
    <div data-testid="surcharge-table" className="space-y-2">
      <p className="text-sm leading-relaxed text-muted-foreground">
        ⑤는 <b>같은 양도일에 그 주택을 양도한다고 볼 때</b>의 결론입니다.{" "}
        {sellingRight
          ? "양도 대상이 조합원입주권이라 주택은 모두 간이 판정이고, 그 입주권은 보유 권리로 셉니다."
          : "양도 예정 주택은 정밀 판정, 나머지는 간이 판정입니다."}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="px-2 py-2 font-medium">주택</th>
              <th className="px-2 py-2 font-medium">① 판정기준</th>
              <th className="px-2 py-2 text-right font-medium">② 기준시가</th>
              <th className="px-2 py-2 font-medium">③ 주택 수 산입</th>
              <th className="px-2 py-2 font-medium">④ 조정대상지역</th>
              <th className="px-2 py-2 font-medium">⑤ 양도한다면</th>
            </tr>
          </thead>
          <tbody>
            {sellingRight && (
              <RightRow right={sellingRight} name="양도 예정 조합원입주권" price={sellingRightValue} selling />
            )}
            {/* 응답 행은 이미 「양도 예정 주택 → 명부 순서」다(④ 본문 순서 그대로 · RV-1이 고정) */}
            {houses.map((row) => {
              const entry = formHouses.find((h) => h.id === row.houseId);
              const id = row.houseId;
              const swapBlocked = entry && id !== SELLING ? swapBlockedReason(entry) : null;
              return (
                <tr
                  key={id}
                  data-testid={`surcharge-row-${id}`}
                  className={`border-b align-top ${id === SELLING ? "bg-violet-50 font-medium dark:bg-violet-950/30" : ""}`}
                >
                  <td className="px-2 py-2">{nameOf(id)}</td>
                  <td className="px-2 py-2" data-testid={`surcharge-cell-criteria-${id}`}>
                    {criteriaCell(row, entry)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right font-mono tabular-nums" data-testid={`surcharge-cell-price-${id}`}>
                    {priceCell(id === SELLING ? sellingStdPrice : entry?.officialPrice)}
                  </td>
                  <td className="px-2 py-2" data-testid={`surcharge-cell-counted-${id}`}>
                    {row.countExclusion ? (
                      <>
                        <No label="불산입" /> {EXCLUDED_REASON_LABEL[row.countExclusion.reason] ?? row.countExclusion.reason}
                        {/* MHS2612-MS-40 — 근거 조문(§167의3⑨ 또는 §167의4⑤)은 엔진 detail이 말한다 */}
                        {row.countExclusion.reason === "spouse_marriage_subtraction" && (
                          <span className="block text-muted-foreground">{row.countExclusion.detail}</span>
                        )}
                      </>
                    ) : (
                      <Yes label="산입" />
                    )}
                  </td>
                  <td className="px-2 py-2" data-testid={`surcharge-cell-regulated-${id}`}>
                    {row.regulated ? (
                      <>
                        {row.regulated.isRegulated ? <Yes label="조정대상지역" /> : <No label="조정대상지역 아님" />}
                        {/* MHS2612-MS-35 — 동 안 일부 지구만 지정된 동에서 지구 안인지 답하지 않았다. 코드로는 지정으로 본 값이라 확인을 요청한다(답하면 districtOnly가 없다) */}
                        {row.regulated.districtOnly && (
                          <span data-testid={`surcharge-district-unanswered-${id}`} className="text-rose-700 dark:text-rose-400">
                            {" "}
                            · {row.regulated.districtOnly.district} 안인지 확인 필요
                          </span>
                        )}
                      </>
                    ) : row.basis === "headline" ? (
                      <>
                        {/* MHS2612-MS-47 — 양도 예정 주택은 코드가 없으면 직접 고른 조정대상지역 여부(응답 `isRegulatedAtTransfer`)로 판정한다 */}
                        {row.result.isRegulatedAtTransfer ? <Yes label="조정대상지역" /> : <No label="조정대상지역 아님" />}
                        <span className="text-rose-700 dark:text-rose-400"> · 직접 선택 · 주소 미입력 · 확인 필요</span>
                      </>
                    ) : (
                      <span className="text-rose-700 dark:text-rose-400">주소 미입력 · 확인 필요</span>
                    )}
                  </td>
                  <td className="px-2 py-2" data-testid={`surcharge-cell-ifSold-${id}`}>
                    {rowConclusionLabel(row.result)}
                    {row.basis === "simplified" && <span className="text-muted-foreground"> (간이)</span>}
                    {/* MHS2612-MS-16·MS-24 — 12의2·구 12호 보유기간 기산일이 행 취득일과 다르면 그 날과 사유를 보인다(엔진 echo `holdingStart`) */}
                    {row.result.holdingStart && (
                      <p data-testid={`surcharge-cell-holding-start-${id}`} className="mt-1 text-xs text-muted-foreground">
                        보유기간 기산일 {ymdOf(row.result.holdingStart.startDate)}({HOLDING_START_KIND_LABEL[row.result.holdingStart.kind]})
                        {row.result.holdingStart.kind === "inheritance" && <> — {HOLDING_START_INHERITANCE_BASIS}</>}
                      </p>
                    )}
                    {/* SR1225-56 — 보유기간 기산 문장에 더해 위기 취득 판정일 · 취득 경위 문장도 그린다(`surchargeRowTableNotices`) */}
                    {surchargeRowTableNotices(row.result).length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-rose-700 dark:text-rose-400">
                        {surchargeRowTableNotices(row.result)
                          .map((w) => (
                            <li key={w} data-testid={`surcharge-cell-holding-start-notice-${id}`}>
                              {w}
                            </li>
                          ))}
                      </ul>
                    )}
                    {row.sensitivity.length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-rose-700 dark:text-rose-400">
                        {row.sensitivity.map((s) => (
                          <li key={s.id}>확인 필요 — {s.message}</li>
                        ))}
                      </ul>
                    )}
                    {/* MHS2612-MS-22 — 피상속인 세대 「모름」 상속 행은 전환을 막고 사유를 보인다(차단 판정은 `swapBlockedReason` 하나) */}
                    {onSwapSelling && swapBlocked && (
                      <p data-testid={`surcharge-swap-blocked-${id}`} className="mt-1 text-xs text-muted-foreground print:hidden">
                        {swapBlocked}
                      </p>
                    )}
                    {onSwapSelling && id !== SELLING && entry && !swapBlocked && (
                      <button
                        type="button"
                        data-testid={`surcharge-swap-${id}`}
                        className="mt-1 block text-left text-xs font-medium text-primary hover:underline print:hidden"
                        onClick={() => onSwapSelling(id)}
                      >
                        이 주택을 양도 예정 주택으로 바꿔 판정
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {heldRights.map((r) => {
              const i = formRights.findIndex((x) => x.id === r.rightId);
              return (
                <RightRow
                  key={r.rightId}
                  right={r}
                  name={`${RIGHT_TYPE_LABEL[r.type]} ${i >= 0 ? i + 1 : ""}`}
                  price={i >= 0 ? formRights[i].rightValue : undefined}
                />
              );
            })}
            {notOwned.map((h) => (
              <tr key={h.id} data-testid={`surcharge-row-${h.id}`} className="border-b align-top text-muted-foreground">
                <td className="px-2 py-2">{nameOf(h.id)}</td>
                <td className="px-2 py-2" colSpan={5}>
                  {/* 신축판매업자 재고는 보유 중이어도 응답 명부에 없다(④가 빼서 보낸다) — 「보유하지 않음」이라 적으면 사실과 다르다. */}
                  {isNewHouseBuilderInventory(h)
                    ? "재고주택(주택신축판매업자) — 중과 주택 수에 넣지 않습니다"
                    : "양도일 현재 보유하지 않음 — 주택 수에 넣지 않습니다"}
                </td>
              </tr>
            ))}
            {notHeldRights.map((r) => (
              <tr key={r.id} data-testid={`surcharge-row-${r.id}`} className="border-b align-top text-muted-foreground">
                <td className="px-2 py-2">{`${RIGHT_TYPE_LABEL[r.type]} ${formRights.findIndex((x) => x.id === r.id) + 1}`}</td>
                <td className="px-2 py-2" colSpan={5}>
                  양도일 현재 보유하지 않음 — 주택 수에 넣지 않습니다
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {effectiveHouseCount !== undefined && (
        <p data-testid="surcharge-count-summary" className="text-sm text-muted-foreground">
          중과 판정 주택 수(조합원입주권·분양권 포함) <b className="text-foreground">{effectiveHouseCount}</b>
          {cardRentalCount !== undefined && cardRentalCount > 0 && (
            // MHS2612-MS-45 — 카드 임대 호의 출처. 엔진 echo(`cardRentalHouseIds`)의 개수만 옮긴다(화면이 다시 세지 않는다 · F-8).
            <span data-testid="surcharge-count-card-note">
              {" "}
              · 판정에 {TRANSFER_RENTAL_HOUSING.PIT_RD_155_20} 장기임대주택 카드의 임대주택 {cardRentalCount}호를 함께 넣었습니다(표에는 행이 없습니다)
            </span>
          )}
        </p>
      )}
    </div>
  );
}
