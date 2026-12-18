"use client";

/**
 * 별지 제10호의3서식 부표 2 「나-1. 수혜법인 지배주주 판정을 위한 간접보유비율 산정」 재현 — 수혜법인에 출자한 법인(ⓐ)마다 한 장, 그 법인의 상위 법인을 2차(ⓑ)·3차(ⓒ)로.
 * 서식 원문: 상증칙 [별지 제10호의3서식 부표 2] 〈개정 2017. 3. 10.〉(KoreanLaw MCP `get_annexes` 2026-12-13 조회). 칸 번호·testid(`rc-form-s2-{장}-blk{k}-…`)는 원문 번호 그대로.
 * 작성 대상은 부표 1 ⑩의 최대주주가 법인(ⓐ)이면서 다른 법인주주가 있거나 그 법인주주의 주주 중 법인이 있는 경우뿐이다(작성방법 ※) — `schedule2.needed`가 아니면 그리지 않는다.
 * 값은 `RcSchedule2Model`(`gift-deemed-rc-besshi-schedule23.ts`)만 읽는다. 비율 표기는 책자 사례 1 부표2대로 전부 소수 둘째 자리(35.00% · 20.00% · 7.00%).
 * ⑭ 주민등록번호(사업자등록번호)·법인 사업자등록번호는 표시 전용 입력(`RelatedCorpIdentity`, PR-4 — 주주·노드 key)이 있을 때만 채우고 없으면 빈칸이다.
 *
 * 서식 원문에 규정이 없는 처리(정직 표기): ① 4차 이상 법인은 칸이 없어 ⓒ와 같은 방법으로 이어 적고(`beyondForm`), ② 같은 법인이 서로 다른 경로에 걸치면 경로마다 별도 블록으로 적으며,
 * ③ 한 차수의 법인이 원문 표의 칸(차수마다 2곳 — 원문 표 눈 계수)을 넘으면 이어 적는다(`crowdedTier`). 모두 원문에 처리 규정이 없다.
 */

import type { RcSchedule2Model, RcSchedule2Sheet, RcTierBlock } from "@/lib/calc/gift-deemed-rc-besshi-schedule23";
import { RC_FORM_CAPACITY } from "@/lib/calc/gift-deemed-rc-besshi-schedule23";
import { rcFracTitle, rcPctText } from "@/lib/calc/gift-deemed-rc-form";
import { FilingNotesFrame } from "@/components/calc/results/shared/FilingAnnotationList";

const CELL = "border border-black p-1 align-middle text-caption";
const TH = `${CELL} text-center font-medium`;
const NUM = `${CELL} text-right font-mono tabular-nums whitespace-nowrap`;
const C = `${CELL} text-center`;
const BOX = "border-2 border-black bg-white dark:bg-white p-3 text-black print:bg-white print:text-black print:break-before-page space-y-2";
const BLANK = " ";
const CAP = RC_FORM_CAPACITY.schedule2;

/** 차수별 칸 번호·라벨 — 4차 이상은 ⓒ와 같은 칸을 쓴다(작성방법 4·6) */
export interface TierSpec {
  mark: string;
  title: string;
  cells: { corp: string; stake: string; owner: string; id: string; ownerStake: string; indirect: string };
  heads: { corp: string; stake: string; owner: string; id: string; ownerStake: string; indirect: string };
}
export const TIER_SPECS: TierSpec[] = [
  {
    mark: "ⓐ",
    title: "수혜법인에 출자한 법인",
    cells: { corp: "⑪", stake: "⑫", owner: "⑬", id: "⑭", ownerStake: "⑮", indirect: "⑯" },
    heads: { corp: "⑪ 간접출자법인", stake: "⑫ 수혜법인 지분율", owner: "⑬ 주주명", id: "⑭ 주민등록번호(사업자등록번호)", ownerStake: "⑮ 지분율", indirect: "⑯ 간접보유비율(⑫×⑮)" },
  },
  {
    mark: "ⓑ",
    title: "2차법인[간접출자법인(ⓐ)에 출자한 법인]",
    cells: { corp: "㉠", stake: "㉡", owner: "㉢", id: "㉣", ownerStake: "㉤", indirect: "㉥" },
    heads: { corp: "㉠ 출자법인", stake: "㉡ 간접출자법인지분율", owner: "㉢ 주주명", id: "㉣ 주민등록번호(사업자등록번호)", ownerStake: "㉤ 지분율", indirect: "㉥ 간접보유비율(⑫×㉡×㉤)" },
  },
  {
    mark: "ⓒ",
    title: "3차법인[2차법인(ⓑ)에 출자한 법인]",
    cells: { corp: "㉦", stake: "㉧", owner: "㉨", id: "㉩", ownerStake: "㉪", indirect: "㉫" },
    heads: { corp: "㉦ 출자법인", stake: "㉧ 간접출자법인지분율", owner: "㉨ 주주명", id: "㉩ 주민등록번호(사업자등록번호)", ownerStake: "㉪ 지분율", indirect: "㉫ 간접보유비율(⑫×㉡×㉧×㉪)" },
  },
];

export const specOf = (tier: number): TierSpec => TIER_SPECS[Math.min(Math.max(tier, 1), 3) - 1];

/** 블록 행 수 — 원문 고정 행 수(차수·그 차수의 몇째 법인인가)까지 채우고 넘으면 이어 그린다 */
export function capacityOf(tier: number, nth: number): number {
  if (tier <= 1) return CAP.ownerRowsPerCorp.tier1;
  if (tier === 2) return CAP.ownerRowsPerCorp.tier2;
  const t3 = CAP.ownerRowsPerCorp.tier3;
  return t3[Math.min(nth, t3.length - 1)];
}

function Block({ block, sheetNo, blockNo, nth }: { block: RcTierBlock; sheetNo: number; blockNo: number; nth: number }) {
  const spec = specOf(block.tier);
  const t = (k: string) => `rc-form-s2-${sheetNo}-blk${blockNo}-${k}`;
  const rows = Math.max(block.rows.length, capacityOf(block.tier, nth), 1);
  return (
    <div className="space-y-1" data-testid={t("box")}>
      <p className="text-xs font-semibold" data-testid={t("heading")}>
        {spec.mark} {block.tier > 3 ? `${block.tier}차법인 — 서식에 칸이 없어 ⓒ와 같은 방법으로 이어 적음` : spec.title}
      </p>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[640px] print:min-w-0 border-collapse">
          <thead>
            <tr>
              <th className={TH}>{spec.heads.corp}</th>
              <th className={TH}>{spec.heads.stake}</th>
              <th className={TH}>{spec.heads.owner}</th>
              <th className={TH}>{spec.heads.id}</th>
              <th className={TH}>{spec.heads.ownerStake}</th>
              <th className={TH}>{spec.heads.indirect}</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, i) => {
              const r = block.rows[i];
              const c = (k: string) => t(`row${i}-${k}`);
              return (
                <tr key={i} data-s2-row>
                  {i === 0 ? (
                    <>
                      <td className={C} rowSpan={rows} data-testid={t(spec.cells.corp)}>
                        {block.corpName}
                        {block.corpBizNo && (
                          <span className="block" data-testid={t(`${spec.cells.corp}-bizno`)}>
                            사업자등록번호 {block.corpBizNo}
                          </span>
                        )}
                      </td>
                      <td className={NUM} rowSpan={rows} data-testid={t(spec.cells.stake)} title={rcFracTitle(block.stakeInLower)}>{rcPctText(block.stakeInLower)}</td>
                    </>
                  ) : null}
                  <td className={C} data-testid={c(spec.cells.owner)}>{r?.name ?? BLANK}</td>
                  <td className={C} data-testid={c(spec.cells.id)}>{r?.idNo ?? BLANK}</td>
                  <td className={NUM} data-testid={c(spec.cells.ownerStake)} title={rcFracTitle(r?.stake)}>{rcPctText(r?.stake)}</td>
                  <td className={NUM} data-testid={c(spec.cells.indirect)} title={rcFracTitle(r?.indirect)}>{rcPctText(r?.indirect)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {block.rows.length > capacityOf(block.tier, nth) && (
        <p className="text-micro" data-testid={t("overflow")}>
          주주가 서식에 인쇄된 {capacityOf(block.tier, nth)}행을 넘어 모두 이어 그렸습니다 — 인쇄 후 별지에 이어 적는 모양입니다.
        </p>
      )}
    </div>
  );
}

function Sheet({ sheet, no, total }: { sheet: RcSchedule2Sheet; no: number; total: number }) {
  // 같은 차수에서 몇째 법인인가 — 원문 고정 행 수(ⓒ는 첫째 8·둘째 6)를 고르는 데 쓴다
  const nthInTier = new Map<number, number>();
  const withNth = sheet.blocks.map((b) => {
    const nth = nthInTier.get(b.tier) ?? 0;
    nthInTier.set(b.tier, nth + 1);
    return { b, nth };
  });
  const overSlots = [...nthInTier.values()].some((n) => n > CAP.corpsPerTier);
  return (
    <>
    <div className={BOX} data-testid={`rc-form-s2-${no}`}>
      <div className="space-y-1">
        <div className="flex justify-between text-micro">
          <span>■ 상속세 및 증여세법 시행규칙 [별지 제10호의3서식 부표 2] 〈개정 2017. 3. 10.〉</span>
          <span>(앞쪽)</span>
        </div>
        <h3 className="text-center text-base font-bold">나-1. 수혜법인 지배주주 판정을 위한 간접보유비율 산정</h3>
        {total > 1 && (
          <p className="text-center text-xs font-semibold" data-testid={`rc-form-s2-${no}-title`}>
            [{no + 1}] {sheet.corpName}
          </p>
        )}
      </div>
      {withNth.map(({ b, nth }, k) => (
        <Block key={`${b.nodeIndex}-${k}`} block={b} sheetNo={no} blockNo={k} nth={nth} />
      ))}
    </div>
    <FilingNotesFrame>
      {sheet.beyondForm && (
        <p className="text-micro" data-testid={`rc-form-s2-${no}-beyond-note`}>
          4차 이상 법인은 서식에 칸이 없습니다 — 서식 원문에 처리 규정이 없어 3차(ⓒ)와 같은 방법으로 이어 적었습니다.
        </p>
      )}
      {sheet.crowdedTier && (
        <p className="text-micro" data-testid={`rc-form-s2-${no}-crowded-note`}>
          같은 차수에 법인(또는 같은 법인의 서로 다른 경로)이 둘 이상이라 경로마다 별도 블록으로 적었습니다.
          {overSlots ? ` 원문 표는 차수마다 법인 ${CAP.corpsPerTier}곳의 칸(원문 표 눈 계수)이라 그 수를 넘는 법인은 이어 적는 모양입니다.` : ""} 이 경우의 배치는 서식 원문에 규정이 없습니다.
        </p>
      )}
    </FilingNotesFrame>
    </>
  );
}

/** 부표 2 — 작성 대상이 아니면(`needed` false) 아무것도 그리지 않는다 */
export function RcBesshiSchedule2({ model, hasInput = false }: { model: RcSchedule2Model; hasInput?: boolean }) {
  if (!model.needed || model.sheets.length === 0) return null;
  return (
    <>
      {model.sheets.map((sheet, i) => (
        <Sheet key={`${sheet.nodeIndex}`} sheet={sheet} no={i} total={model.sheets.length} />
      ))}
      <p className="text-micro text-muted-foreground" data-testid="rc-form-s2-note">
        {hasInput
          ? "부표 2의 ⑭·㉣·㉩ 주민등록번호(사업자등록번호)와 법인의 사업자등록번호는 입력한 칸만 적었습니다(입력하지 않은 칸은 빈칸)."
          : "부표 2의 ⑭·㉣·㉩ 주민등록번호(사업자등록번호)와 법인의 사업자등록번호는 입력하지 않아 비워 두었습니다."}{" "}
        주주 행은 수혜법인 지배주주 판정용이라 지배주주 후보인 모든 개인 주주를 적습니다.
      </p>
    </>
  );
}
