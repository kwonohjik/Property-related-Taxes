"use client";

/**
 * 다필지 부속토지 입력(상속·증여 1시점) — 위치지수 면적가중평균 ㎡당 공시지가 산정(고시 §6⑥).
 * 각 필지 면적 × ㎡당 공시지가 합 ÷ 총면적. 단일 공시지가 대체.
 */
import { Button } from "@/components/ui/button";
import { AddressSearch } from "@/components/ui/address-search";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { weightedAvgLandPrice } from "@/lib/tax-engine/building-standard-price-helpers";
import type { LandParcelForm } from "@/lib/calc/building-std-price-form";

interface Props {
  parcels: LandParcelForm[];
  onChange: (parcels: LandParcelForm[]) => void;
  /**
   * 대표 소재지 지번 — 필지 행 조회에는 쓰지 않는다(리뷰 G-3: 모든 행이 대표 지번으로 조회돼
   * 필지 2~N에 대표 필지 공시지가가 채워졌다). 행 지번 칸 안내에만 쓴다.
   */
  jibun?: string;
  /** 평가 시점 기준일(공시지가 조회 연도) */
  referenceDate?: string;
}

const fmt = (n: number) => n.toLocaleString("ko-KR");

export function LandParcelsSection({ parcels, onChange, jibun, referenceDate }: Props) {
  const update = (i: number, patch: Partial<LandParcelForm>) =>
    onChange(parcels.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  const add = () => onChange([...parcels, { areaM2: "", pricePerM2: "" }]);
  const remove = (i: number) => onChange(parcels.filter((_, idx) => idx !== i));

  const valid = parcels.filter((p) => parseDecimal(p.areaM2) > 0 && parseAmount(p.pricePerM2) > 0);
  const totalArea = valid.reduce((s, p) => s + parseDecimal(p.areaM2), 0);
  let weightedAvg = 0;
  if (valid.length > 0 && totalArea > 0) {
    weightedAvg = weightedAvgLandPrice(
      valid.map((p) => ({ areaM2: parseDecimal(p.areaM2), pricePerM2: parseAmount(p.pricePerM2) })),
    );
  }

  return (
    <div className="space-y-2.5">
      {parcels.map((p, i) => (
        <div key={i} className="rounded-md border border-sky-200 bg-white/60 dark:bg-white/5 p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">필지 {i + 1}</span>
            {parcels.length > 1 && (
              <button
                type="button"
                onClick={() => remove(i)}
                className="text-caption text-rose-700 underline underline-offset-2 hover:no-underline dark:text-rose-400"
              >
                삭제
              </button>
            )}
          </div>
          <FieldCard
            label="필지 지번"
            hint={
              jibun
                ? `공시지가 조회용 — 주소를 검색해 이 필지를 고르세요 (대표 소재지: ${jibun})`
                : "공시지가 조회용 — 주소를 검색해 이 필지를 고르세요"
            }
          >
            {/* 공시가격 조회 주소는 AddressSearch 필수(components/calc/CLAUDE.md) — 검색 결과의 지번만 저장한다.
                동·호·상세주소는 공시지가 조회에 쓰지 않는다(disableUnits). */}
            <div data-testid={`bsp-land-parcel-jibun-${i}`}>
              <AddressSearch
                value={{ road: "", jibun: p.jibun ?? "", building: "", detail: "", lng: "", lat: "", pnu: "" }}
                onChange={(v) => update(i, { jibun: v.jibun })}
                disableUnits
              />
            </div>
          </FieldCard>
          <FieldCard label="필지 면적" hint="해당 부속토지 면적">
            <DecimalInput value={p.areaM2} onChange={(v) => update(i, { areaM2: v })} unit="㎡" />
          </FieldCard>
          <LandPriceLookupField
            pricePerSqm={p.pricePerM2}
            onPricePerSqmChange={(v) => update(i, { pricePerM2: v })}
            area={parseDecimal(p.areaM2) || undefined}
            jibun={p.jibun?.trim() || undefined}
            referenceDate={referenceDate}
            label={`필지 ${i + 1} ㎡당 개별공시지가`}
          />
        </div>
      ))}

      <Button variant="outline" size="sm" onClick={add} className="w-full">
        + 필지 추가
      </Button>

      {weightedAvg > 0 && (
        <div className="rounded-md border border-sky-200 bg-sky-100/60 px-3 py-2 text-xs text-sky-800 dark:text-sky-200 dark:bg-sky-900/40">
          면적가중평균 ㎡당 공시지가 ={" "}
          <b className="font-mono tabular-nums">{fmt(weightedAvg)}</b> 원/㎡
          <span className="ml-1 text-sky-700 dark:text-sky-400">
            (총 {totalArea.toLocaleString("ko-KR")}㎡ · 위치지수 산정 기준)
          </span>
        </div>
      )}
    </div>
  );
}
