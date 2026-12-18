"use client";

/**
 * 별지 제10호의3서식 부표 3 「다-1. 수증자 간접보유비율(간접출자법인 해당여부 및 간접보유비율)」 재현 — 수혜법인의 법인주주(1차)마다 한 장.
 * 서식 원문: 상증칙 [별지 제10호의3서식 부표 3] 〈개정 2020. 3. 13.〉(KoreanLaw MCP `get_annexes` 2026-12-13 조회). 칸 번호·testid(`rc-form-s3-{장}-…`)는 원문 번호 그대로.
 * 값은 `RcSchedule3Model`(`gift-deemed-rc-besshi-schedule23.ts`)만 읽는다 — ⑲~㉒ 판정은 엔진 `sec18Classification`이고 화면이 다시 판정하지 않는다.
 *
 * - **Q-10(결정): ⑲⑳㉑은 해당하는 칸을 전부 ○** 한다. 국세청 책자(2026)는 복수 호에 해당해도 가장 낮은 호 하나만 ○하므로 책자와 다르다 — 서식 각주로 알린다.
 *   작성방법 9는 ⑲~㉑을 ○·×로 적고 ㉒에 결과를 ○ 표시하라고 하므로 해당하지 않는 칸은 ×이다. 다만 ㉒ 간접출자법인에 해당하지 않는 법인은 국세청 책자 기재례대로 ⑲와 ㉒만 ×로 적고 ⑳·㉑은 공란이다(작성방법 사례는 모두 ×이나 책자를 따른다). 그 차수에 법인이 없으면 공란이다.
 * - 4. ㉓~㉕는 ㉒ 간접출자법인에 해당하는 장(1차 법인)에만 적는다. ㉔ 관계는 첫 줄 「지배주주」가 서식 고정이고 나머지 줄은 표시 전용 입력(`RelatedCorpIdentity`, PR-4)이 있을 때만 적는다.
 * - 비율 표기는 책자 사례 1·2 부표3대로 전부 소수 둘째 자리(35.00% · 20.00% · 7.00% · 1.35%). ④·⑩·⑯ 주민등록번호(사업자등록번호)·법인 사업자등록번호는 표시 전용 입력이 있을 때만 채운다.
 * - 서식 원문에 규정이 없는 처리(정직 표기): 같은 법인이 여러 경로에 걸치면 경로마다 별도 블록으로 적고, 한 차수의 법인이 둘 이상이면(원문 표는 차수마다 법인 1곳 칸 — 원문 표 눈 계수)
 *   이어 적으며, 4차 이상은 부표3 작성방법 8대로 ⑬ 칸과 같은 방법으로 이어 적는다.
 */

import type { RcSchedule3Model, RcSchedule3Sheet, RcSec18Mark, RcTierBlock } from "@/lib/calc/gift-deemed-rc-besshi-schedule23";
import { RC_FORM_CAPACITY } from "@/lib/calc/gift-deemed-rc-besshi-schedule23";
import { rcFracTitle, rcPctText } from "@/lib/calc/gift-deemed-rc-form";
import { FilingNotesFrame } from "@/components/calc/results/shared/FilingAnnotationList";

const CELL = "border border-black p-1 align-middle text-caption";
const TH = `${CELL} text-center font-medium`;
const NUM = `${CELL} text-right font-mono tabular-nums whitespace-nowrap`;
const C = `${CELL} text-center`;
const BOX = "border-2 border-black bg-white dark:bg-white p-3 text-black print:bg-white print:text-black print:break-before-page space-y-2";
const BLANK = " ";
const CAP = RC_FORM_CAPACITY.schedule3;

export interface TierSpec {
  corp: string;
  stake: string;
  owner: string;
  id: string;
  ownerStake: string;
  indirect: string;
  heads: { corp: string; stake: string; owner: string; indirect: string };
  capacity: number;
}
export const TIERS: TierSpec[] = [
  {
    corp: "①", stake: "②", owner: "③", id: "④", ownerStake: "⑤", indirect: "⑥",
    heads: { corp: "① 수혜법인의 법인주주", stake: "② 수혜법인 지분율", owner: "③ 주주명(지배주주등 및 법인주주)", indirect: "⑥ 간접보유비율(②×⑤)" },
    capacity: CAP.ownerRows.tier1,
  },
  {
    corp: "⑦", stake: "⑧", owner: "⑨", id: "⑩", ownerStake: "⑪", indirect: "⑫",
    heads: { corp: "⑦ 2차 법인주주", stake: "⑧ 지분율", owner: "⑨ 주주명(지배주주등 및 법인주주)", indirect: "⑫ 간접보유비율(②×⑧×⑪)" },
    capacity: CAP.ownerRows.tier2,
  },
  {
    corp: "⑬", stake: "⑭", owner: "⑮", id: "⑯", ownerStake: "⑰", indirect: "⑱",
    heads: { corp: "⑬ 3차 법인주주", stake: "⑭ 지분율", owner: "⑮ 주주명(지배주주등 및 법인주주)", indirect: "⑱ 간접보유비율(②×⑧×⑭×⑰)" },
    capacity: CAP.ownerRows.tier3,
  },
];
export const tierSpec = (tier: number): TierSpec => TIERS[Math.min(Math.max(tier, 1), 3) - 1];

/** `blankIfNotCounted` — ㉒ 간접출자법인에 해당하지 않는 법인의 칸은 적지 않는다(국세청 책자 기재례: 비해당 시트는 ⑲와 ㉒만 ×, ⑳㉑은 공란) */
export const SEC18_ROWS: { cell: string; label: string; pick: (m: RcSec18Mark) => boolean; blankIfNotCounted?: true }[] = [
  { cell: "⑲", label: "⑲ 지배주주등이 30% 이상 출자", pick: (m) => m.clause1 },
  { cell: "⑳", label: "⑳ 지배주주등과 ⑲의 법인이 50% 이상 출자", pick: (m) => m.clause2, blankIfNotCounted: true },
  { cell: "㉑", label: "㉑ 2차, 3차 등 법인이 위 ⑲ 또는 ⑳에 해당하는 경우 그 사이의 법인", pick: (m) => m.clause3, blankIfNotCounted: true },
  { cell: "㉒", label: "㉒ 간접출자법인 해당 여부 판단", pick: (m) => m.counted },
];
export const TIER_COLS = [
  { col: 1, label: "수혜법인의 법인주주(①)" },
  { col: 2, label: "2차 법인주주(⑦)" },
  { col: 3, label: "3차 법인주주(⑬)" },
  { col: 4, label: "4차 등 법인주주" },
];

function OwnerTable({ block, sheetNo, blockNo }: { block: RcTierBlock; sheetNo: number; blockNo: number }) {
  const spec = tierSpec(block.tier);
  const cap = block.tier > 3 ? CAP.ownerRows.tier3 : spec.capacity;
  const rows = Math.max(block.rows.length, cap, 1);
  const t = (k: string) => `rc-form-s3-${sheetNo}-blk${blockNo}-${k}`;
  return (
    <div className="space-y-1" data-testid={t("box")}>
      {block.tier > 3 && (
        <p className="text-xs font-semibold" data-testid={t("heading")}>
          {block.tier}차 법인주주 — 서식에 칸이 없어 ⑬~⑱과 같은 방법으로 이어 적음(작성방법 8)
        </p>
      )}
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[640px] print:min-w-0 border-collapse">
          <thead>
            <tr>
              <th className={TH}>{spec.heads.corp}</th>
              <th className={TH}>{spec.heads.stake}</th>
              <th className={TH}>{spec.heads.owner}</th>
              <th className={TH}>{`${spec.id} 주민등록번호(사업자등록번호)`}</th>
              <th className={TH}>{`${spec.ownerStake} 지분율`}</th>
              <th className={TH}>{spec.heads.indirect}</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, i) => {
              const r = block.rows[i];
              const c = (k: string) => t(`row${i}-${k}`);
              return (
                <tr key={i} data-s3-row>
                  {i === 0 ? (
                    <>
                      <td className={C} rowSpan={rows} data-testid={t(spec.corp)}>
                        {block.corpName}
                        {block.corpBizNo && (
                          <span className="block" data-testid={t(`${spec.corp}-bizno`)}>
                            사업자등록번호 {block.corpBizNo}
                          </span>
                        )}
                      </td>
                      <td className={NUM} rowSpan={rows} data-testid={t(spec.stake)} title={rcFracTitle(block.stakeInLower)}>{rcPctText(block.stakeInLower)}</td>
                    </>
                  ) : null}
                  <td className={C} data-testid={c(spec.owner)}>{r?.name ?? BLANK}</td>
                  <td className={C} data-testid={c(spec.id)}>{r?.idNo ?? BLANK}</td>
                  <td className={NUM} data-testid={c(spec.ownerStake)} title={rcFracTitle(r?.stake)}>{rcPctText(r?.stake)}</td>
                  <td className={NUM} data-testid={c(spec.indirect)} title={rcFracTitle(r?.indirect)}>{rcPctText(r?.indirect)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {block.rows.length > cap && (
        <p className="text-micro" data-testid={t("overflow")}>
          주주가 서식에 인쇄된 {cap}행을 넘어 모두 이어 그렸습니다 — 인쇄 후 별지에 이어 적는 모양입니다.
        </p>
      )}
    </div>
  );
}

/** ⑲~㉒ 한 칸 — 그 차수 열에 속한 법인(블록)의 표시를 「 / 」로 잇는다. 법인이 없으면 공란, 판정 재료(sec18)가 없으면 공란 */
export function markText(marks: RcSec18Mark[], col: number, pick: (m: RcSec18Mark) => boolean, known: boolean, blankIfNotCounted = false): string {
  if (!known) return "";
  return marks
    .filter((m) => (col === 4 ? m.tier >= 4 : m.tier === col))
    .filter((m) => !(blankIfNotCounted && !m.counted))
    .map((m) => (pick(m) ? "○" : "×"))
    .join(" / ");
}

function Sheet({ sheet, no, total, sec18Known }: { sheet: RcSchedule3Sheet; no: number; total: number; sec18Known: boolean }) {
  const t = (k: string) => `rc-form-s3-${no}-${k}`;
  const first = sheet.blocks.filter((b) => b.tier === 1);
  const upper = sheet.blocks.map((b, k) => ({ b, k })).filter(({ b }) => b.tier >= 2);
  const sumRows = Math.max(sheet.sums.length, CAP.sumRows);
  return (
    <>
    <div className={BOX} data-testid={`rc-form-s3-${no}`}>
      <div className="space-y-1">
        <div className="flex justify-between text-micro">
          <span>■ 상속세 및 증여세법 시행규칙 [별지 제10호의3서식 부표 3] 〈개정 2020. 3. 13.〉</span>
          <span>(앞쪽)</span>
        </div>
        <h3 className="text-center text-base font-bold">다-1. 수증자 간접보유비율(간접출자법인 해당여부 및 간접보유비율)</h3>
        {total > 1 && (
          <p className="text-center text-xs font-semibold" data-testid={t("title")}>
            [{no + 1}] {sheet.corpName}
          </p>
        )}
      </div>

      <p className="text-xs font-semibold">1. 수혜법인의 주주 중 법인주주의 주주현황</p>
      {first.map((b) => (
        <OwnerTable key={b.nodeIndex} block={b} sheetNo={no} blockNo={sheet.blocks.indexOf(b)} />
      ))}

      <p className="text-xs font-semibold">2. 수혜법인 법인주주의 주주가 법인인 경우 주주현황</p>
      {upper.length === 0 ? (
        <p className="text-micro" data-testid={t("no-upper")}>(2차·3차 법인주주 해당사항 없음)</p>
      ) : (
        upper.map(({ b, k }) => <OwnerTable key={`${b.nodeIndex}-${k}`} block={b} sheetNo={no} blockNo={k} />)
      )}

      <p className="text-xs font-semibold">3. 간접출자법인 해당 여부 판단</p>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[640px] print:min-w-0 border-collapse">
          <thead>
            <tr>
              <th className={TH}>구분</th>
              {TIER_COLS.map((c) => (
                <th key={c.col} className={TH}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SEC18_ROWS.map((row) => (
              <tr key={row.cell}>
                <th className={`${CELL} text-left font-medium`}>{row.label}</th>
                {TIER_COLS.map((c) => (
                  <td key={c.col} className={C} data-testid={t(`${row.cell}-${c.col}`)}>
                    {markText(sheet.marks, c.col, row.pick, sec18Known, row.blankIfNotCounted) || BLANK}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs font-semibold">4. 지배주주 및 그의 친족의 간접보유비율 합계</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={TH}>㉓ 주주명</th>
            <th className={TH}>㉔ 관계</th>
            <th className={TH}>㉕ 간접보유비율[간접출자법인(㉒) 해당 간접보유비율]</th>
            <th className={TH}>비고</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: sumRows }, (_, i) => {
            const s = sheet.sums[i];
            const c = (k: string) => t(`sum${i}-${k}`);
            return (
              <tr key={i} data-s3-sum-row>
                <td className={C} data-testid={c("㉓")}>{s?.name ?? BLANK}</td>
                <td className={C} data-testid={c("㉔")}>{s?.isController ? "지배주주" : (s?.relationLabel ?? BLANK)}</td>
                <td className={NUM} data-testid={c("㉕")} title={rcFracTitle(s?.indirect)}>{rcPctText(s?.indirect)}</td>
                <td className={CELL} />
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-right text-micro">210mm×297mm[백상지 80g/㎡]</p>
    </div>
    <FilingNotesFrame>
      {!sec18Known && (
        <p className="text-micro" data-testid={t("sec18-missing")}>
          이 계산 결과에는 간접출자법인 판정(⑲~㉒)이 저장돼 있지 않아 비워 두었습니다 — 증여의제 결과 화면에서 다시 계산하면 나옵니다.
        </p>
      )}
      <p className="text-micro" data-testid={t("q10-note")}>
        ※ 국세청 안내 책자는 ⑲~㉑에 복수 호가 해당해도 가장 낮은 호 하나에만 ○하지만, 이 화면은 해당하는 칸을 모두 ○로 표시합니다(㉒ 해당 여부는 같습니다). 해당하지 않는 칸은 ×입니다(작성방법 9). 다만 ㉒ 간접출자법인에 해당하지 않는 법인은 책자 기재례처럼 ⑲와 ㉒만 ×로 적고 ⑳·㉑은 비워 둡니다.
      </p>
      {sec18Known && !sheet.counted && (
        <p className="text-micro" data-testid={t("not-counted-note")}>
          이 장의 법인주주는 ㉒ 간접출자법인에 해당하지 않아 ㉓~㉕를 비워 둡니다(작성방법 10).
        </p>
      )}
      {sheet.beyondForm && (
        <p className="text-micro" data-testid={t("beyond-note")}>
          4차 이상 법인주주는 서식에 칸이 없습니다 — 작성방법 8대로 ⑬~⑱과 같은 방법으로 이어 적었습니다.
        </p>
      )}
      {sheet.crowdedTier && (
        <p className="text-micro" data-testid={t("crowded-note")}>
          같은 차수에 법인(또는 같은 법인의 서로 다른 경로)이 둘 이상이라 경로마다 별도 블록으로 적었습니다 — 원문 표는 차수마다 법인 1곳의 칸(원문 표 눈 계수)이며 이 경우의 배치는 서식 원문에 규정이 없습니다. ⑲~㉒ 열에는 그 차수의 법인 표시를 「 / 」로 이었습니다.
        </p>
      )}
    </FilingNotesFrame>
    </>
  );
}

/** 부표 3 — 수혜법인에 출자한 법인(소유 그래프)이 없으면(`needed` false) 아무것도 그리지 않는다 */
export function RcBesshiSchedule3({ model, sec18Known, hasInput = false }: { model: RcSchedule3Model; sec18Known: boolean; hasInput?: boolean }) {
  if (!model.needed || model.sheets.length === 0) return null;
  return (
    <>
      {model.sheets.map((sheet, i) => (
        <Sheet key={`${sheet.nodeIndex}`} sheet={sheet} no={i} total={model.sheets.length} sec18Known={sec18Known} />
      ))}
      <p className="text-micro text-muted-foreground" data-testid="rc-form-s3-note">
        {hasInput
          ? "부표 3의 ④·⑩·⑯ 주민등록번호(사업자등록번호)와 ㉔ 관계 라벨(처·자 등)은 입력한 칸만 적었습니다(입력하지 않은 칸은 빈칸 — 첫 줄 「지배주주」는 서식 고정입니다)."
          : "부표 3의 ④·⑩·⑯ 주민등록번호(사업자등록번호)와 ㉔ 관계 라벨(처·자 등)은 입력하지 않아 비워 두었습니다(첫 줄 「지배주주」만 적었습니다)."}
      </p>
    </>
  );
}
