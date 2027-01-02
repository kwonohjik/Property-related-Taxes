"use client";

/**
 * §104⑤ 크로스 합산 화면 — 부동산 ↔ 기타자산 (C-3c)
 *
 * 계획서: `docs/00-pm/cross-104-5-c3-ui-design.plan.md` §4
 *
 * ── 왜 「이력 선택」인가 ────────────────────────────────────────────────
 * §104⑤을 완전히 내려면 반대편의 **과세표준 합계·호별 과세표준·호별 세액·산출세액**이 필요하다 —
 * 손으로 옮겨 적으면 **6칸**이라 오입력 위험이 값어치를 넘는다(계획서 §2).
 * 이력에는 그 값이 이미 있으므로 **고르기만** 하면 된다.
 *
 * 🔒 이 화면은 **산출세액까지만** 낸다(§4.5 U-3) — 감면·지방소득세·가산세는 내지 않는다.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { HomeButton } from "@/components/calc/shared/HomeButton";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { expandToggleClass } from "@/components/calc/results/shared/ExpandToggleButton";
import { expandToggleLabel } from "@/components/calc/results/shared/ExpandToggleButton";
import { calculationRepository } from "@/lib/storage/calculation-repository";
import type { CalculationRecord } from "@/lib/storage/types";
import {
  buildRealEstateCandidates,
  buildOtherAssetCandidates,
  crossableYears,
  detectBasicDeductionOverlap,
  generalBasicDeductionOf,
  resolveOutsideBasicDeduction,
  savedBasicDeductionUsed,
  selectOtherAssetItems,
  BASIC_DEDUCTION_LIMIT,
  type CrossCandidate,
} from "@/lib/calc/cross-104-5-history";
import { CandidatePicker } from "./CandidatePicker";
import { OtherAssetItemPicker } from "./OtherAssetItemPicker";
import { OutsideBasicDeductionCard } from "./OutsideBasicDeductionCard";
import { AllocationResultCard } from "./AllocationResultCard";
import { Row } from "./Row";
import { parseAmount } from "@/lib/calc/number-parse";
import { callCross1045API, type CrossCalcResponse } from "@/lib/calc/cross-104-5-api";
import { crossLawChangeNotices } from "@/lib/calc/cross-104-5-api";
import { CalculationWarningsCard } from "@/components/calc/results/shared/CalculationWarningsCard";
import {
  extractRealEstateSide,
  extractOtherAssetSide,
  type CrossSide,
} from "@/lib/calc/cross-104-5-adapter";
import { checkRealEstateRecalc, recalcRealEstate, recalcOtherAsset } from "@/lib/calc/cross-104-5-recalc";
import { pickBestAllocation, type AllocationOutcome } from "@/lib/calc/cross-104-5-allocation";
import { buildCrossLossRows } from "@/lib/calc/cross-102-2-loss-offset";
import { isSec104_5ReductionParenthesisInForceForTaxYear } from "@/lib/tax-engine/data/sec104-5-reduction-parenthesis-era";

const won = (n: number) => n.toLocaleString("ko-KR");

/** 재계산으로 얻은 결과 — 이력 대신 이것을 쓴다 */
interface Recalced {
  /** 원본 이력 id */
  recordId: string;
  side: CrossSide;
  /** 감면 재판정용(X-3) — 구 이력에는 없던 값이 드러날 수 있다 */
  reductionAmount: number;
  /** 원본 이력의 §104⑤2호 세액 — 값이 달라졌는지 비교한다(X-5) */
  previousClause2Tax: number | null;
  raw: Record<string, unknown>;
}

/** 다종목 이력에서 고른 기타자산 종목 순번 — 바꾼 적이 없으면 전부(소득세법 §104⑤) */
const pickedOf = (c: CrossCandidate, picked: Record<string, number[]>) =>
  picked[c.record.id] ?? (c.items ?? []).map((i) => i.index);

/** 계산에 넘길 기타자산 이력 — 다종목이면 고른 종목만 남긴 사본 */
const oaRecordOf = (c: CrossCandidate, picked: Record<string, number[]>) =>
  c.items ? selectOtherAssetItems(c.record, pickedOf(c, picked)) : c.record;

export default function Cross1045Client() {
  const [records, setRecords] = useState<CalculationRecord[] | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [reId, setReId] = useState<string | null>(null);
  const [oaId, setOaId] = useState<string | null>(null);
  const [result, setResult] = useState<CrossCalcResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // C-3d — 이력 id별 재계산 결과·상태. 여러 이력을 다시 계산한 뒤 어느 것을 골라도 쓸 수 있다.
  const [recalced, setRecalced] = useState<Record<string, Recalced>>({});
  const recalcedRe = (reId && recalced[reId]) || null;
  const recalcedOa = (oaId && recalced[oaId]) || null;
  /** 다종목 이력의 종목 선택 — 이력 id별 */
  const [pickedItems, setPickedItems] = useState<Record<string, number[]>>({});
  const [recalcState, setRecalcState] = useState<
    Record<string, "idle" | "loading" | "done" | { error: string }>
  >({});
  const [allocation, setAllocation] = useState<AllocationOutcome | null>(null);

  useEffect(() => {
    let alive = true;
    calculationRepository
      .list()
      .then((rs) => alive && setRecords(rs))
      .catch(() => alive && setRecords([]));
    return () => {
      alive = false;
    };
  }, []);

  const allRe = useMemo(() => (records ? buildRealEstateCandidates(records) : []), [records]);
  const allOa = useMemo(() => (records ? buildOtherAssetCandidates(records) : []), [records]);
  const years = useMemo(() => crossableYears(allRe, allOa), [allRe, allOa]);

  // 연도가 하나뿐이면 자동 선택 — 클릭 한 번을 줄인다.
  useEffect(() => {
    if (year === null && years.length === 1) setYear(years[0]);
  }, [year, years]);

  const reOfYear = useMemo(() => allRe.filter((c) => c.taxYear === year), [allRe, year]);
  const oaOfYear = useMemo(() => allOa.filter((c) => c.taxYear === year), [allOa, year]);

  // 괄호는 2020.1.1. 양도분부터다 — 그 전 과세기간의 «감면 시 합산 안 함» 안내는 괄호를 근거로 삼지 않는다.
  const parenthesisInForce = year === null || isSec104_5ReductionParenthesisInForceForTaxYear(year);

  const rePick = reOfYear.find((c) => c.record.id === reId) ?? null;
  const oaPick = oaOfYear.find((c) => c.record.id === oaId) ?? null;
  const oaRecord = useMemo(() => (oaPick ? oaRecordOf(oaPick, pickedItems) : null), [oaPick, pickedItems]);

  /** 재계산 결과가 있으면 그것을, 없으면 이력에서 뽑은 값을 쓴다 */
  const reSide: CrossSide | null =
    recalcedRe?.recordId === reId ? recalcedRe.side : rePick?.extract.ok ? rePick.extract.side : null;
  const oaSide: CrossSide | null =
    recalcedOa?.recordId === oaId ? recalcedOa.side : oaPick?.extract.ok ? oaPick.extract.side : null;

  /** 두 계산의 일반 기본공제와, 저장된 기사용 칸으로 가른 「두 계산 밖에서 이미 쓴 금액」 */
  const basic = useMemo(() => {
    if (!rePick || !oaPick || !oaRecord) return null;
    const re = generalBasicDeductionOf(recalcedRe?.recordId === reId ? recalcedRe.raw : rePick.record.resultData);
    const oa = generalBasicDeductionOf(recalcedOa?.recordId === oaId ? recalcedOa.raw : oaPick.record.resultData);
    const outside = resolveOutsideBasicDeduction({
      saved: savedBasicDeductionUsed(rePick.record, oaRecord),
      realEstateGeneral: re,
      otherAssetGeneral: oa,
    });
    return { re, oa, outside };
  }, [rePick, oaPick, oaRecord, recalcedRe, recalcedOa, reId, oaId]);

  /** 사용자가 고친 「밖에서 쓴 금액」 — 고른 두 이력에만 붙는다(다른 조합을 고르면 그 조합의 저장값으로 채운다) */
  const [outsideEdit, setOutsideEdit] = useState<{ reId: string | null; oaId: string | null; value: string } | null>(null);
  const outsideValue =
    outsideEdit?.reId === reId && outsideEdit.oaId === oaId
      ? outsideEdit.value
      : basic?.outside.consistent ? String(basic.outside.used) : "";
  const outsideAmount = outsideValue === "" ? null : parseAmount(outsideValue);
  /** 통산·배분은 이 값이 정해져야 돈다 */
  const outsideReady = outsideAmount !== null && outsideAmount <= BASIC_DEDUCTION_LIMIT;

  /** §103① 기본공제 중복(R-2) — 감지 */
  const overlap = useMemo(
    () =>
      basic && outsideReady
        ? detectBasicDeductionOverlap({
            realEstateBasicDeduction: basic.re,
            otherAssetBasicDeduction: basic.oa,
            outsideUsed: outsideAmount ?? 0,
          })
        : null,
    [basic, outsideAmount, outsideReady],
  );

  /**
   * 🔴 **크로스 §102② 차손 감지** — 「통산할 것이 있는가」를 계산 «전에» 알린다.
   *
   * 법 §102①**1호**가 §94①1·2호(부동산)와 **4호**(기타자산)를 한 호에 담는데 마법사가 갈려
   * 있어 서로의 차손에 닿지 못한다. 저장된 결과만으로는 세액을 바꿀 수 없으므로
   * (과세표준·산출세액을 다시 뽑아야 한다 — 계획서 §5.2) **버튼을 띄우는 것**이 이 memo의 일이다.
   *
   * ⚠️ 여기서 쓰는 `income`은 **통산 전** 값이다 — 한쪽이 음수(차손)이고 다른 쪽이 양수여야
   *   통산할 거리가 있다.
   */
  const crossLossHint = useMemo(() => {
    if (!rePick || !oaPick) return null;
    const re = (recalcedRe?.recordId === reId ? recalcedRe.raw : rePick.record.resultData) ?? {};
    const oa = (recalcedOa?.recordId === oaId ? recalcedOa.raw : oaPick.record.resultData) ?? {};
    const inner = (re as Record<string, unknown>).aggregated ?? re;
    const rows = buildCrossLossRows(
      inner as Parameters<typeof buildCrossLossRows>[0],
      oa as Parameters<typeof buildCrossLossRows>[1],
    );
    if (!rows.ok) return null;
    const live = rows.rows.filter((r) => !r.exempt);
    const hasLoss = live.some((r) => r.income < 0);
    const hasGain = live.some((r) => r.income > 0);
    // 🔑 **출처가 갈려야** 크로스다 — 부동산끼리의 차손은 이미 그 엔진이 통산한다.
    const crossesEngines =
      new Set(live.filter((r) => r.income < 0).map((r) => r.source)).size > 0 &&
      live.some((r) => r.income > 0 && live.some((l) => l.income < 0 && l.source !== r.source));
    return hasLoss && hasGain && crossesEngines ? { rows: live } : null;
  }, [rePick, oaPick, recalcedRe, recalcedOa, reId, oaId]);

  /**
   * 부동산에 감면이 있으면 크로스를 내지 않는다(§4.6 U-4).
   * ⚠️ **재계산 결과를 우선**한다 — 구 이력에는 `reductionAmount`가 없다가 재계산으로
   *   드러날 수 있다(계획서 X-3).
   */
  const reReduction = useMemo(() => {
    if (recalcedRe?.recordId === reId) return recalcedRe.reductionAmount;
    if (!rePick?.extract.ok) return 0;
    const re = rePick.record.resultData as Record<string, unknown>;
    const inner = (re.aggregated ?? re) as Record<string, unknown>;
    return typeof inner.reductionAmount === "number" ? inner.reductionAmount : 0;
  }, [rePick, recalcedRe, reId]);

  const canCalc = year !== null && reSide !== null && oaSide !== null && reReduction === 0;

  const run = useCallback(async () => {
    if (!canCalc || !reSide || !oaSide || year === null) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setAllocation(null);
    try {
      setResult(await callCross1045API({ taxYear: year, realEstate: reSide, otherAsset: oaSide }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "계산 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  }, [canCalc, reSide, oaSide, year]);

  /** 후보 1건 재계산 — 호별 값이 없는 이력을 쓸 수 있게 만든다 */
  const doRecalc = useCallback(
    async (side: "re" | "oa", record: CalculationRecord) => {
      setRecalcState((s) => ({ ...s, [record.id]: "loading" }));
      try {
        const prevClause2 = (() => {
          const v = (record.resultData ?? {}) as Record<string, unknown>;
          const inner = (v.aggregated ?? v) as Record<string, unknown>;
          const n = side === "re" ? inner.calculatedTaxByGroups : inner.calculatedTax;
          return typeof n === "number" ? n : null;
        })();

        if (side === "re") {
          const raw = (await recalcRealEstate(record)) as unknown as Record<string, unknown>;
          const ex = extractRealEstateSide(raw);
          if (!ex.ok) throw new Error(ex.reason);
          const done: Recalced = {
            recordId: record.id,
            side: ex.side,
            reductionAmount: typeof raw.reductionAmount === "number" ? raw.reductionAmount : 0,
            previousClause2Tax: prevClause2,
            raw,
          };
          setRecalced((s) => ({ ...s, [record.id]: done }));
        } else {
          const raw = (await recalcOtherAsset(record)) as unknown as Record<string, unknown>;
          const ex = extractOtherAssetSide(raw);
          if (!ex.ok) throw new Error(ex.reason);
          const done: Recalced = {
            recordId: record.id,
            side: ex.side,
            reductionAmount: 0, // 주식 결과에는 감면 필드가 없다(계획서 U-4)
            previousClause2Tax: prevClause2, // 다종목 합산 결과에는 그 값이 없어 null
            raw,
          };
          setRecalced((s) => ({ ...s, [record.id]: done }));
        }
        setRecalcState((s) => ({ ...s, [record.id]: "done" }));
        setResult(null);
        setAllocation(null);
      } catch (e) {
        setRecalcState((s) => ({
          ...s,
          [record.id]: { error: e instanceof Error ? e.message : "다시 계산하지 못했습니다." },
        }));
      }
    },
    [],
  );

  /** 다종목 이력의 종목 선택을 바꾸면 그 이력으로 낸 결과를 모두 버린다 */
  const changeItems = (id: string, indices: number[]) => {
    setPickedItems((s) => ({ ...s, [id]: indices }));
    setRecalced((s) => Object.fromEntries(Object.entries(s).filter(([key]) => key !== id)));
    setRecalcState((s) => ({ ...s, [id]: "idle" }));
    // 그 이력에 적어 둔 「밖에서 쓴 금액」도 버린다 — 지금 고르지 않은 이력이어도 나중에 되살아나지 않게
    setOutsideEdit((e) => (e?.oaId === id ? null : e));
    if (oaId !== id) return;
    setOaId(null);
    setResult(null);
    setAllocation(null);
    setError(null);
  };

  /** 기본공제 배분 2안을 계산해 산출세액이 작은 쪽 채택(C-3d-2) */
  const runAllocation = useCallback(async () => {
    if (!rePick || !oaRecord || year === null || outsideAmount === null || !outsideReady) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setAllocation(null);
    try {
      const outcome = await pickBestAllocation({
        realEstateRecord: rePick.record,
        otherAssetRecord: oaRecord,
        taxYear: year,
        outsideUsed: outsideAmount,
      });
      // ⚠️ 재계산으로 감면이 드러나면 크로스를 내지 않는다(X-3).
      if ((outcome.best.realEstate.reductionAmount ?? 0) > 0) {
        setError(
          "다시 계산해 보니 부동산 쪽에 감면세액이 있어 합산 결과를 제시할 수 없습니다. " +
            (isSec104_5ReductionParenthesisInForceForTaxYear(year)
              ? "(§104⑤ 본문 괄호 — 감면세액 차감 후 비교가 필요합니다)"
              : "(이 화면은 산출세액까지만 내고 감면세액은 산정하지 않습니다)"),
        );
        return;
      }
      setAllocation(outcome);
      setResult(outcome.best.cross);
    } catch (e) {
      setError(e instanceof Error ? e.message : "배분안을 계산하지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [rePick, oaRecord, year, outsideAmount, outsideReady]);

  if (records === null) {
    return <div className="p-6 text-sm text-muted-foreground">이력을 불러오는 중…</div>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">
          <LawArticleModal legalBasis="소득세법 §104 ⑤" label="§104⑤" /> 합산 계산
        </h1>
        <HomeButton />
      </div>

      <ToneCard tone="sky" title="같은 과세기간의 부동산·기타자산을 합산합니다">
        <p className="text-sm">
          <LawArticleModal legalBasis="소득세법 §104 ⑤" label="§104⑤" /> 본문은{" "}
          <strong>「제94조제1항제1호ㆍ제2호 및 제4호에서 규정한 자산을 둘 이상 양도하는 경우」</strong>{" "}
          산출세액을 <strong>1호(과세표준 합계액 × 기본세율)</strong>와{" "}
          <strong>2호(각 호별로 합산한 자산의 산출세액 합계)</strong> 중 <strong>큰 것</strong>으로
          정합니다. 두 계산기를 각각 돌린 결과를 단순히 더하면 이 비교가 빠집니다.
        </p>
        <p className="text-caption text-muted-foreground">
          저장된 계산 이력에서 고르므로 금액을 옮겨 적을 필요가 없습니다. 주식(§94①3호)은 §104⑤
          대상이 아니라 목록에 나타나지 않습니다.
        </p>
      </ToneCard>

      {years.length === 0 ? (
        <ToneCard tone="amber" title="합산할 수 있는 과세기간이 없습니다">
          <p className="text-sm">
            같은 과세기간에 <strong>부동산</strong> 계산과 <strong>기타자산</strong> 계산이 각각 하나
            이상 저장되어 있어야 합니다. 두 계산기를 먼저 실행해 주세요.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Link href="/calc/transfer-tax/multi">
              <Button variant="outline" size="sm">양도소득세(다건) 계산기</Button>
            </Link>
            <Link href="/calc/stock-transfer-tax">
              <Button variant="outline" size="sm">주식 양도소득세 계산기</Button>
            </Link>
          </div>
        </ToneCard>
      ) : (
        <>
          <ToneCard tone="slate" title="1. 과세기간">
            <div className="flex flex-wrap gap-2">
              {years.map((y) => (
                <Button
                  key={y}
                  variant={year === y ? "default" : "outline"}
                  size="sm"
                  onClick={() => {
                    setYear(y);
                    setReId(null);
                    setOaId(null);
                    setResult(null);
                    // 이전 연도의 차손 통산·기본공제 배분 카드가 새 연도 화면에 남지 않게 (RO2612 r2-aux-results-09)
                    setAllocation(null);
                  }}
                >
                  {y}년
                </Button>
              ))}
            </div>
          </ToneCard>

          {year !== null && (
            <>
              <CandidatePicker
                title="2. 부동산 계산"
                candidates={reOfYear}
                selectedId={reId}
                onSelect={(id) => {
                  setReId(id);
                  setResult(null);
                  setAllocation(null);
                }}
                emptyHint={`${year}년 부동산 계산 이력이 없습니다.`}
                recalcState={recalcState}
                onRecalc={(id) => {
                  const c = reOfYear.find((x) => x.record.id === id);
                  if (c) void doRecalc("re", c.record);
                }}
                canRecalc={(c) => {
                  const r = checkRealEstateRecalc(c.record);
                  return r.ok ? { ok: true } : { ok: false, reason: r.reason };
                }}
              />
              <CandidatePicker
                title="3. 기타자산 계산"
                candidates={oaOfYear}
                selectedId={oaId}
                onSelect={(id) => {
                  setOaId(id);
                  setResult(null);
                  setAllocation(null);
                }}
                emptyHint={`${year}년 기타자산 계산 이력이 없습니다.`}
                recalcState={recalcState}
                onRecalc={(id) => {
                  const c = oaOfYear.find((x) => x.record.id === id);
                  if (c) void doRecalc("oa", oaRecordOf(c, pickedItems));
                }}
                // 단건은 저장된 폼으로, 다종목은 고른 기타자산 종목만으로 다시 계산한다.
                canRecalc={(c) =>
                  c.items && pickedOf(c, pickedItems).length === 0
                    ? { ok: false, reason: "기타자산 종목을 하나 이상 고르세요." }
                    : { ok: true }
                }
                renderExtra={(c) =>
                  c.items && (
                    <OtherAssetItemPicker
                      items={c.items}
                      selected={pickedOf(c, pickedItems)}
                      disabled={loading || recalcState[c.record.id] === "loading"}
                      onChange={(indices) => changeItems(c.record.id, indices)}
                    />
                  )
                }
              />
            </>
          )}

          {crossLossHint && !allocation && (
            <ToneCard tone="amber" title="한쪽에 양도차손이 있습니다 — 통산하지 않은 상태입니다">
              <p className="text-sm">
                부동산과 기타자산은{" "}
                <LawArticleModal legalBasis="소득세법 §102 ①" label="§102①1호" /> 상{" "}
                <strong>같은 호</strong>라, 한쪽의 양도차손은 다른 쪽의 양도소득금액에서{" "}
                <strong>공제됩니다</strong>(
                <LawArticleModal legalBasis="소득세법 §102 ②" label="§102②" />). 그런데 두 계산이
                각각 저장돼 있어 <strong>서로의 차손에 닿지 못한 상태</strong>입니다.
              </p>
              <p className="text-caption text-muted-foreground">
                아래 「합산 계산」은 저장된 값을 그대로 쓰므로 통산이 반영되지 않습니다. 통산까지
                반영하려면 두 계산을 다시 돌려야 합니다 — 과세표준과 산출세액이 함께 바뀌기
                때문입니다.
              </p>
              <div className="pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={loading || !outsideReady}
                  data-testid="cross-loss-offset-run"
                  onClick={runAllocation}
                >
                  {loading ? "계산 중…" : "차손 통산하여 계산"}
                </Button>
              </div>
            </ToneCard>
          )}

          {allocation?.crossLoss && (
            <ToneCard tone="emerald" title="양도차손을 통산했습니다">
              <p className="text-sm">
                <LawArticleModal legalBasis="소득세법 시행령 §167의2" label="시행령 §167의2①" />에
                따라 <strong>같은 세율을 적용받는 자산</strong>에서 먼저 공제하고, 남으면 다른
                세율 자산에 <strong>안분</strong>했습니다.
              </p>
              <dl
                className="rounded-lg bg-emerald-100/60 px-3 py-2 text-sm dark:bg-emerald-950/40"
                data-testid="cross-loss-offset-table"
              >
                {allocation.crossLoss.assets.map((a) => (
                  <Row
                    key={`${a.source}:${a.id}`}
                    label={a.source === "real_estate" ? `부동산 · ${a.label}` : a.label}
                    value={
                      a.absorbed > 0
                        ? `${won(a.income)} → ${won(a.incomeAfterOffset)} (차손 ${won(a.absorbed)} 공제)`
                        : won(a.income)
                    }
                    strong={a.absorbed > 0}
                  />
                ))}
              </dl>
              {allocation.crossLoss.unusedLoss > 0 && (
                <p className="text-caption text-muted-foreground">
                  공제하지 못한 양도차손 <strong>{won(allocation.crossLoss.unusedLoss)}원</strong>은{" "}
                  <strong>소멸합니다</strong> — 양도소득에는 결손금 이월이 없습니다.
                </p>
              )}
              <p className="text-caption text-muted-foreground">
                원래 이력은 그대로 두었습니다. 각 계산기에 저장된 값과 다른 이유가 이것입니다.
              </p>
            </ToneCard>
          )}

          {allocation?.crossLossSkipped && (
            <ToneCard tone="amber" title="양도차손 통산을 건너뛰었습니다">
              <p className="text-sm">{allocation.crossLossSkipped}</p>
            </ToneCard>
          )}

          {basic && (
            <OutsideBasicDeductionCard
              outside={basic.outside}
              value={outsideValue}
              disabled={loading}
              onChange={(value) => {
                setOutsideEdit({ reId, oaId, value });
                if (allocation) {
                  setAllocation(null);
                  setResult(null);
                }
              }}
            />
          )}

          {overlap?.exceeded && (
            <ToneCard tone="amber" title="양도소득 기본공제가 중복 적용되어 있습니다">
              <p className="text-sm">
                부동산과 기타자산은{" "}
                <LawArticleModal legalBasis="소득세법 §103 ①" label="§103①1호" /> 상 <strong>같은
                그룹</strong>이라 기본공제 <strong>{won(BASIC_DEDUCTION_LIMIT)}원</strong>은 합쳐서
                연 1회입니다. 그런데 두 계산의 공제액
                {(outsideAmount ?? 0) > 0 ? "과 두 계산 밖에서 이미 쓴 금액" : ""}을 합치면{" "}
                <strong>{won(overlap.total)}원</strong>으로{" "}
                <strong>{won(overlap.excess)}원</strong>이 초과됩니다.
              </p>
              <p className="text-caption text-muted-foreground">
                아래 「합산 계산」은 저장된 값을 그대로 쓰므로 이 중복이 남습니다. 기본공제를 한쪽에
                몰아준 <strong>두 경우를 각각 계산해 산출세액이 작은 쪽</strong>을 쓰려면 아래 버튼을 눌러
                주세요. <strong>부분 배분</strong>(예: 100만원 + 150만원)은 비교하지 않습니다.
              </p>
              <div className="pt-1">
                <Button variant="outline" size="sm" disabled={loading} onClick={runAllocation}>
                  {loading ? "계산 중…" : "배분 조정하여 계산"}
                </Button>
              </div>
            </ToneCard>
          )}

          {allocation && <AllocationResultCard allocation={allocation} />}

          {(recalcedRe?.recordId === reId && recalcedRe.previousClause2Tax !== null &&
            recalcedRe.previousClause2Tax !== recalcedRe.side.clause2Tax) && (
            <ToneCard tone="amber" title="다시 계산하니 부동산 세액이 달라졌습니다">
              <p className="text-sm">
                저장된 산출세액 <strong>{won(recalcedRe.previousClause2Tax)}원</strong> →{" "}
                <strong>{won(recalcedRe.side.clause2Tax)}원</strong>. 호별 내역을 얻기 위해 다건
                계산 경로로 다시 계산했기 때문입니다. 차이가 크다면 양도소득세 다건 계산기에서
                직접 확인해 주세요.
              </p>
            </ToneCard>
          )}

          {reReduction > 0 && (
            <ToneCard tone="amber" title="감면이 있는 계산은 합산을 제공하지 않습니다">
              {parenthesisInForce ? (
                <p className="text-sm">
                  선택한 부동산 계산에 감면세액 <strong>{won(reReduction)}원</strong>이 있습니다.{" "}
                  <LawArticleModal legalBasis="소득세법 §104 ⑤" label="§104⑤" /> 본문 괄호는{" "}
                  <strong>「감면세액을 차감한 세액이 더 큰 경우의 산출세액」</strong>으로 비교하도록
                  정하는데, 감면세액은 산출세액에 비례해 정해지므로{" "}
                  <strong>1호를 택했을 때와 2호를 택했을 때가 서로 다릅니다</strong>. 그 두 값을
                  이 화면에서 낼 수 없어 합산 결과를 제시하지 않습니다.
                </p>
              ) : (
                <p className="text-sm">
                  선택한 부동산 계산에 감면세액 <strong>{won(reReduction)}원</strong>이 있습니다.{" "}
                  이 화면은 산출세액까지만 내고 감면세액은 산정하지 않으며, 감면세액은 채택된 호의
                  산출세액에 비례해 정해지므로 합산 결과를 제시하지 않습니다.
                </p>
              )}
            </ToneCard>
          )}

          <div className="flex justify-end">
            <Button onClick={run} disabled={!canCalc || loading}>
              {loading ? "계산 중…" : "합산 계산"}
            </Button>
          </div>

          {error && (
            <ToneCard tone="rose" title="계산에 실패했습니다">
              <p className="text-sm">{error}</p>
            </ToneCard>
          )}

          {result && (
            <CrossResult
              result={result}
              realEstateResult={allocation?.best.realEstate ?? (recalcedRe?.recordId === reId ? recalcedRe.raw : rePick?.record.resultData)}
            />
          )}
        </>
      )}
    </div>
  );
}

export function CrossResult({ result, realEstateResult }: { result: CrossCalcResponse; realEstateResult?: object | null }) {
  const applied1 = result.applied === "clause1";
  const [clause2Open, setClause2Open] = useState(false);
  return (
    <ToneCard
      tone="violet"
      title="§104⑤ 합산 산출세액"
      titleExtra={<LawArticleModal legalBasis="소득세법 §104 ⑤" label="§104⑤" />}
    >
      <div className="rounded-lg bg-violet-100/60 px-3 py-2 text-sm dark:bg-violet-950/40">
        <dl className="space-y-1">
          <Row
            label={`1호 — 과세표준 합계 ${won(result.input.totalTaxBase)} × 기본세율`}
            value={won(result.clause1Tax)}
            strong={applied1}
          />
          <Row label="2호 — 각 호별로 합산한 산출세액" value={won(result.clause2Tax)} strong={!applied1} />
          <div className="border-t border-violet-300/60 pt-1" />
          <Row
            label="채택"
            value={`${applied1 ? "1호" : "2호"} · ${won(applied1 ? result.clause1Tax : result.clause2Tax)}`}
            strong
          />
          {(result.clause168_2Deducted ?? 0) > 0 && (
            <>
              <Row label="대주주로서 납부한 세액 차감 (영 §168②)" value={`-${won(result.clause168_2Deducted ?? 0)}`} />
              <Row label="산출세액 (영 §168② 차감 후 · 10원 미만 절사)" value={won(result.calculatedTax)} strong />
            </>
          )}
        </dl>
      </div>

      {/* 닫힌 <details>는 인쇄되지 않는다 — 접힘은 화면에서만, 인쇄·PDF에는 늘 펼친다 (print-only-css-toggle · RO2612 r2-aux-results-08) */}
      <div className="text-sm">
        <button
          type="button"
          aria-expanded={clause2Open}
          onClick={() => setClause2Open((v) => !v)}
          className="flex items-center gap-2 text-muted-foreground"
        >
          <span>2호 내역</span>
          <span className={expandToggleClass("violet")} aria-hidden>
            {expandToggleLabel(clause2Open)}
          </span>
        </button>
        <dl className={`${clause2Open ? "" : "hidden print:block "}mt-2 space-y-1 pl-2`} data-testid="cross-clause2-detail">
          <Row
            label={`§104①1호 합산 ${won(result.input.realEstateClause1TaxBase + result.input.otherAssetClause1TaxBase)}`}
            value={won(result.merged1Tax)}
          />
          <Row label="  (따로 계산했을 때)" value={won(result.separate1Tax)} />
          {result.merge89Applied ? (
            <>
              <Row
                label={`§104①8호·9호 합산 ${won(result.input.clause8TaxBase + result.input.clause9TaxBase)}`}
                value={won(result.merged89Tax)}
              />
              <Row label="  (따로 계산했을 때)" value={won(result.separate89Tax)} />
            </>
          ) : (
            // 후단(8호·9호 «동일한 자산으로 보고»)은 2018.1.1. 양도분부터다 — 그 전 과세기간은 별개의 자산
            <Row
              label={`§104①8호·9호 각각 계산 (2018.1.1. 전 — 동일 자산 의제 없음) ${won(result.input.clause8TaxBase)} + ${won(result.input.clause9TaxBase)}`}
              value={won(result.separate89Tax)}
            />
          )}
          <Row label="그 밖의 호" value={won(result.input.otherClausesTax)} />
        </dl>
      </div>

      <div className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
        <dl className="space-y-1">
          <Row label="두 계산기 결과의 단순합" value={won(result.currentSum)} />
          <Row label="합산에 따른 차이" value={`${result.difference >= 0 ? "+" : ""}${won(result.difference)}`} strong />
        </dl>
      </div>

      <p className="text-caption text-muted-foreground">
        이 금액은 <strong>양도소득 산출세액</strong>입니다. 감면세액·지방소득세·가산세·기납부세액은
        포함되어 있지 않습니다. 특히 <strong>지방소득세</strong>도 지방세법에 따라 과세표준을 합산해
        따로 계산하므로, 신고 시 세무대리인의 확인을 받으시기 바랍니다.
      </p>
      <CalculationWarningsCard lawChangeNotices={crossLawChangeNotices(result, realEstateResult)} />
    </ToneCard>
  );
}
