"use client";

/**
 * 계산서 Ⅱ. 건물 기본현황 — 소재지·구조·지수·토지(③④⑤)·평균지가·위치지수⑥·연면적·층수·내용연수·신축연도·잔가율⑦.
 */
import type { NtsReportInstance } from "@/lib/calc/nts-report-adapter";
import type { NtsStructurePart } from "@/lib/calc/nts-report-adapter";
import { fmt, idx2, ratio, AMOUNT_CELL } from "./format";

const TD = "border border-neutral-400 px-1.5 py-1 text-center text-caption text-black";
const TH = "border border-neutral-400 px-1.5 py-1 text-center text-caption font-semibold text-black bg-neutral-100";

/** 구조가 다른 부분은 칸 안에 같은 순서로 나란히 적는다(작성요령 Ⅱ-3·Ⅱ-7 — 각각 기재). */
const joinParts = (parts: NtsStructurePart[], cell: (p: NtsStructurePart) => string): string =>
  parts.map(cell).join(" · ");

const groupLabel = (p: NtsStructurePart): string =>
  p.durableYears ? `${p.durableYears}년${p.residualGroup ? ` (${p.residualGroup}그룹)` : ""}` : "";

export function ReportSection2Overview({ inst }: { inst: NtsReportInstance }) {
  const parts = inst.structureParts;
  return (
    <section className="mb-3">
      <h4 className="mb-1 text-xs font-bold text-black">Ⅱ. 건물 기본현황</h4>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse text-black">
          <tbody>
            <tr>
              <th className={TH}>소재지</th>
              <th className={TH}>구조</th>
              <th className={TH}>구조지수①</th>
              <th className={TH}>건물용도</th>
              <th className={TH}>용도지수②</th>
              <th className={TH}>토지면적③</th>
              <th className={TH}>㎡당 공시지가④</th>
            </tr>
            <tr>
              <td className={TD}>{inst.address ?? ""}</td>
              <td className={TD}>{joinParts(parts, (p) => p.structureLabel ?? "")}</td>
              <td className={TD}>{joinParts(parts, (p) => idx2(p.structureIndex))}</td>
              <td className={TD}>{inst.usageSummary ?? ""}</td>
              <td className={TD}>{inst.usageIndexSummary ?? ""}</td>
              {inst.landParcels ? (
                <>
                  {/* 다필지(상속·증여) — 필지마다 ③④ 한 줄. 서식 ③ 칸은 3행이지만 필지 수를 자르지 않는다(합계 = 전 필지 합). */}
                  <td className={`${TD} ${AMOUNT_CELL}`} data-testid="nts-bsp-2-no3">
                    {inst.landParcels.map((r, i) => (
                      <div key={i} data-testid={`nts-bsp-2-no3-${i}`}>{r.areaM2}㎡</div>
                    ))}
                  </td>
                  <td className={`${TD} ${AMOUNT_CELL}`} data-testid="nts-bsp-2-no4">
                    {inst.landParcels.map((r, i) => (
                      <div key={i} data-testid={`nts-bsp-2-no4-${i}`}>{fmt(r.pricePerM2)}</div>
                    ))}
                  </td>
                </>
              ) : (
                <>
                  <td className={`${TD} ${AMOUNT_CELL}`}>{inst.landAreaM2 ? `${inst.landAreaM2}㎡` : ""}</td>
                  <td className={`${TD} ${AMOUNT_CELL}`}>{fmt(inst.landPricePerM2)}</td>
                </>
              )}
            </tr>
            <tr>
              <th className={TH}>토지가액⑤</th>
              <th className={TH}>평균지가</th>
              <th className={TH}>위치지수⑥</th>
              <th className={TH}>건물 연면적</th>
              <th className={TH}>층수</th>
              <th className={TH}>내용연수</th>
              <th className={TH}>신축연도 / 잔가율⑦</th>
            </tr>
            <tr>
              <td className={`${TD} ${AMOUNT_CELL}`} data-testid="nts-bsp-2-no5">
                {fmt(inst.landValue)}
              </td>
              <td className={`${TD} ${AMOUNT_CELL}`}>{fmt(inst.avgLandPrice)}</td>
              <td className={TD}>{idx2(inst.locationIndex)}</td>
              <td className={`${TD} ${AMOUNT_CELL}`}>{inst.totalFloorArea ? `${inst.totalFloorArea}㎡` : ""}</td>
              <td className={TD}>
                {inst.floorsAbove ? `지상 ${inst.floorsAbove}층` : ""}
                {inst.floorsBelow ? ` / 지하 ${inst.floorsBelow}층` : ""}
              </td>
              <td className={TD}>{joinParts(parts, groupLabel)}</td>
              <td className={TD}>
                {inst.builtYear || ""} / {joinParts(parts, (p) => ratio(p.residualRate))}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
