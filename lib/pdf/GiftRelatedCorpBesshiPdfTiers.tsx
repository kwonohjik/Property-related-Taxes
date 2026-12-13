"use client";

/**
 * 별지 제10호의3서식 부표2(지배주주 판정용 간접보유비율)·부표3(수증자 간접보유비율) PDF 쪽. 화면 `RelatedCorpBesshiSchedule2/3`와 같은 모델·같은 칸 명세
 * (`TIER_SPECS`·`TIERS`·`SEC18_ROWS`·`markText`를 화면에서 그대로 가져온다)를 읽는다. 서식의 빈 행(원문 고정 행 수)은 그리지 않는다 — 값이 있는 행만 싣는다.
 */

import React from "react";
import { Page, Text } from "@react-pdf/renderer";
import { s } from "./besshi-pdf-styles";
import { PdfGrid } from "./GiftBoPdfPrimitives";
import { RcNotes, RcPageHead } from "./GiftRelatedCorpBesshiPdfParts";
import { rcPctText } from "@/lib/calc/gift-deemed-rc-form";
import { RC_FORM_CAPACITY } from "@/lib/calc/gift-deemed-rc-besshi-schedule23";
import type { RcSchedule2Model, RcSchedule2Sheet, RcSchedule3Model, RcSchedule3Sheet, RcTierBlock } from "@/lib/calc/gift-deemed-rc-besshi-schedule23";
import { capacityOf, specOf } from "@/components/calc/results/RelatedCorpBesshiSchedule2";
import { markText, SEC18_ROWS, tierSpec, TIER_COLS } from "@/components/calc/results/RelatedCorpBesshiSchedule3";

const CAP2 = RC_FORM_CAPACITY.schedule2;
const CAP3 = RC_FORM_CAPACITY.schedule3;
const FLEX = [1.3, 0.9, 1, 1.4, 0.8, 1];
const OWNER_ALIGN: ("left" | "center" | "right")[] = ["left", "right", "left", "left", "right", "right"];
/** 머리 칸의 긴 괄호 설명 앞에서 줄을 바꾼다(react-pdf는 공백 없는 한글 덩어리를 자르지 못해 옆 칸으로 넘친다) */
const br = (h: string): string => h.replace(/(주민등록번호|간접보유비율|지분율|간접출자법인)(\(|\[)/, "$1\n$2");

/** 법인 칸 — 법인명 + (입력했으면) 사업자등록번호 */
const corpCell = (name: string, bizNo: string | undefined): string => `${name}${bizNo ? `\n사업자등록번호 ${bizNo}` : ""}`;

function ownerRows(block: RcTierBlock): string[][] {
  const rows = block.rows.length > 0 ? block.rows : [undefined];
  return rows.map((r, i) => [
    i === 0 ? corpCell(block.corpName, block.corpBizNo) : "",
    i === 0 ? rcPctText(block.stakeInLower) : "",
    r?.name ?? "",
    r?.idNo ?? "",
    rcPctText(r?.stake),
    rcPctText(r?.indirect),
  ]);
}

// ── 부표2 ───────────────────────────────────────────────────────────────────

function Schedule2Sheet({ sheet, no, total, last, hasInput }: { sheet: RcSchedule2Sheet; no: number; total: number; last: boolean; hasInput: boolean }) {
  const nthInTier = new Map<number, number>();
  const withNth = sheet.blocks.map((b) => {
    const nth = nthInTier.get(b.tier) ?? 0;
    nthInTier.set(b.tier, nth + 1);
    return { b, nth };
  });
  const overSlots = [...nthInTier.values()].some((n) => n > CAP2.corpsPerTier);
  const notes: string[] = [];
  if (sheet.beyondForm) notes.push("4차 이상 법인은 서식에 칸이 없습니다 — 서식 원문에 처리 규정이 없어 3차(ⓒ)와 같은 방법으로 이어 적었습니다.");
  if (sheet.crowdedTier) {
    notes.push(
      `같은 차수에 법인(또는 같은 법인의 서로 다른 경로)이 둘 이상이라 경로마다 별도 블록으로 적었습니다.${overSlots ? ` 원문 표는 차수마다 법인 ${CAP2.corpsPerTier}곳의 칸(원문 표 눈 계수)이라 그 수를 넘는 법인은 이어 적는 모양입니다.` : ""} 이 경우의 배치는 서식 원문에 규정이 없습니다.`,
    );
  }
  return (
    <Page size="A4" style={s.page}>
      <RcPageHead
        form={`[별지 제10호의3서식 부표 2] ${"<개정 2017. 3. 10.>"}`}
        title="나-1. 수혜법인 지배주주 판정을 위한 간접보유비율 산정"
        sub={total > 1 ? `[${no + 1}] ${sheet.corpName}` : undefined}
      />
      {withNth.map(({ b, nth }, k) => {
        const spec = specOf(b.tier);
        const cap = capacityOf(b.tier, nth);
        return (
          <React.Fragment key={`${b.nodeIndex}-${k}`}>
            <Text style={s.sectionTitle}>{`${spec.mark} ${b.tier > 3 ? `${b.tier}차법인 — 서식에 칸이 없어 ⓒ와 같은 방법으로 이어 적음` : spec.title}`}</Text>
            <PdfGrid head={[spec.heads.corp, spec.heads.stake, spec.heads.owner, br(spec.heads.id), spec.heads.ownerStake, br(spec.heads.indirect)]} flex={FLEX} align={OWNER_ALIGN} rows={ownerRows(b)} />
            <RcNotes items={b.rows.length > cap ? [`주주가 서식에 인쇄된 ${cap}행을 넘어 모두 이어 그렸습니다 — 인쇄 후 별지에 이어 적는 모양입니다.`] : []} />
          </React.Fragment>
        );
      })}
      <RcNotes items={notes} />
      {last && (
        <RcNotes
          items={[
            `${
              hasInput
                ? "부표 2의 ⑭·㉣·㉩ 주민등록번호(사업자등록번호)와 법인의 사업자등록번호는 입력한 칸만 적었습니다(입력하지 않은 칸은 빈칸)."
                : "부표 2의 ⑭·㉣·㉩ 주민등록번호(사업자등록번호)와 법인의 사업자등록번호는 입력하지 않아 비워 두었습니다."
            } 주주 행은 수혜법인 지배주주 판정용이라 지배주주 후보인 모든 개인 주주를 적습니다.`,
          ]}
        />
      )}
    </Page>
  );
}

// ── 부표3 ───────────────────────────────────────────────────────────────────

function OwnerBlock({ block }: { block: RcTierBlock }) {
  const spec = tierSpec(block.tier);
  const cap = block.tier > 3 ? CAP3.ownerRows.tier3 : spec.capacity;
  return (
    <>
      {block.tier > 3 && <Text style={s.sectionTitle}>{`${block.tier}차 법인주주 — 서식에 칸이 없어 ⑬~⑱과 같은 방법으로 이어 적음(작성방법 8)`}</Text>}
      <PdfGrid
        head={[spec.heads.corp, spec.heads.stake, spec.heads.owner, br(`${spec.id} 주민등록번호(사업자등록번호)`), `${spec.ownerStake} 지분율`, br(spec.heads.indirect)]}
        flex={FLEX}
        align={OWNER_ALIGN}
        rows={ownerRows(block)}
      />
      <RcNotes items={block.rows.length > cap ? [`주주가 서식에 인쇄된 ${cap}행을 넘어 모두 이어 그렸습니다 — 인쇄 후 별지에 이어 적는 모양입니다.`] : []} />
    </>
  );
}

function Schedule3Sheet({ sheet, no, total, sec18Known, last, hasInput }: { sheet: RcSchedule3Sheet; no: number; total: number; sec18Known: boolean; last: boolean; hasInput: boolean }) {
  const first = sheet.blocks.filter((b) => b.tier === 1);
  const upper = sheet.blocks.filter((b) => b.tier >= 2);
  return (
    <Page size="A4" style={s.page}>
      <RcPageHead
        form={`[별지 제10호의3서식 부표 3] ${"<개정 2020. 3. 13.>"}`}
        title="다-1. 수증자 간접보유비율(간접출자법인 해당여부 및 간접보유비율)"
        sub={total > 1 ? `[${no + 1}] ${sheet.corpName}` : undefined}
      />
      <Text style={s.sectionTitle}>1. 수혜법인의 주주 중 법인주주의 주주현황</Text>
      {first.map((b) => (
        <OwnerBlock key={b.nodeIndex} block={b} />
      ))}

      <Text style={s.sectionTitle}>2. 수혜법인 법인주주의 주주가 법인인 경우 주주현황</Text>
      {upper.length === 0 ? <Text style={{ fontSize: 7 }}>(2차·3차 법인주주 해당사항 없음)</Text> : upper.map((b, k) => <OwnerBlock key={`${b.nodeIndex}-${k}`} block={b} />)}

      <Text style={s.sectionTitle}>3. 간접출자법인 해당 여부 판단</Text>
      <PdfGrid
        head={["구분", ...TIER_COLS.map((c) => c.label)]}
        flex={[2.2, 1, 1, 1, 1]}
        align={["left", "center", "center", "center", "center"]}
        rows={SEC18_ROWS.map((row) => [row.label, ...TIER_COLS.map((c) => markText(sheet.marks, c.col, row.pick, sec18Known, row.blankIfNotCounted))])}
      />
      <RcNotes
        items={[
          ...(!sec18Known ? ["이 계산 결과에는 간접출자법인 판정(⑲~㉒)이 저장돼 있지 않아 비워 두었습니다 — 증여의제 결과 화면에서 다시 계산하면 나옵니다."] : []),
          "국세청 안내 책자는 ⑲~㉑에 복수 호가 해당해도 가장 낮은 호 하나에만 ○하지만, 이 화면은 해당하는 칸을 모두 ○로 표시합니다(㉒ 해당 여부는 같습니다). 해당하지 않는 칸은 ×입니다(작성방법 9). 다만 ㉒ 간접출자법인에 해당하지 않는 법인은 책자 기재례처럼 ⑲와 ㉒만 ×로 적고 ⑳·㉑은 비워 둡니다.",
        ]}
      />

      <Text style={s.sectionTitle}>4. 지배주주 및 그의 친족의 간접보유비율 합계</Text>
      <PdfGrid
        head={["㉓ 주주명", "㉔ 관계", "㉕ 간접보유비율\n[간접출자법인(㉒) 해당 간접보유비율]"]}
        flex={[1.2, 1, 2]}
        align={["left", "left", "right"]}
        rows={(sheet.sums.length > 0 ? sheet.sums : [undefined]).map((x) => [x?.name ?? "", x?.isController ? "지배주주" : (x?.relationLabel ?? ""), rcPctText(x?.indirect)])}
      />
      <RcNotes
        items={[
          ...(sec18Known && !sheet.counted ? ["이 장의 법인주주는 ㉒ 간접출자법인에 해당하지 않아 ㉓~㉕를 비워 둡니다(작성방법 10)."] : []),
          ...(sheet.beyondForm ? ["4차 이상 법인주주는 서식에 칸이 없습니다 — 작성방법 8대로 ⑬~⑱과 같은 방법으로 이어 적었습니다."] : []),
          ...(sheet.crowdedTier
            ? [
                "같은 차수에 법인(또는 같은 법인의 서로 다른 경로)이 둘 이상이라 경로마다 별도 블록으로 적었습니다 — 원문 표는 차수마다 법인 1곳의 칸(원문 표 눈 계수)이며 이 경우의 배치는 서식 원문에 규정이 없습니다. ⑲~㉒ 열에는 그 차수의 법인 표시를 「 / 」로 이었습니다.",
              ]
            : []),
          ...(last
            ? [
                hasInput
                  ? "부표 3의 ④·⑩·⑯ 주민등록번호(사업자등록번호)와 ㉔ 관계 라벨(처·자 등)은 입력한 칸만 적었습니다(입력하지 않은 칸은 빈칸 — 첫 줄 「지배주주」는 서식 고정입니다)."
                  : "부표 3의 ④·⑩·⑯ 주민등록번호(사업자등록번호)와 ㉔ 관계 라벨(처·자 등)은 입력하지 않아 비워 두었습니다(첫 줄 「지배주주」만 적었습니다).",
              ]
            : []),
        ]}
      />
    </Page>
  );
}

/** 부표2(작성 대상일 때) + 부표3(소유 그래프가 있을 때) — 화면과 같은 가드 */
export function RcBesshiTiersPdfPages({
  schedule2,
  schedule3,
  sec18Known,
  hasInput,
}: {
  schedule2?: RcSchedule2Model;
  schedule3?: RcSchedule3Model;
  sec18Known: boolean;
  hasInput: boolean;
}) {
  const s2 = schedule2 && schedule2.needed && schedule2.sheets.length > 0 ? schedule2.sheets : [];
  const s3 = schedule3 && schedule3.needed && schedule3.sheets.length > 0 ? schedule3.sheets : [];
  return (
    <>
      {s2.map((sheet, i) => (
        <Schedule2Sheet key={`s2-${sheet.nodeIndex}`} sheet={sheet} no={i} total={s2.length} last={i === s2.length - 1} hasInput={hasInput} />
      ))}
      {s3.map((sheet, i) => (
        <Schedule3Sheet key={`s3-${sheet.nodeIndex}`} sheet={sheet} no={i} total={s3.length} sec18Known={sec18Known} last={i === s3.length - 1} hasInput={hasInput} />
      ))}
    </>
  );
}
