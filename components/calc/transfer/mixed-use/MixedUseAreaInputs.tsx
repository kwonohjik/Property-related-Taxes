"use client";

import { useState } from "react";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { APPURTENANT_ZONE_OPTIONS } from "@/components/calc/transfer/appurtenant-zone-options";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { mixedBuildingUnitMattersOfAsset } from "@/lib/calc/mixed-building-unit-facts";
import { mixedCommercialSiteJudgedOfAsset } from "@/lib/calc/mixed-commercial-site-facts";
import { MixedUseCommercialSiteInputs } from "./MixedUseCommercialSiteInputs";
import { computeDerivedAreas, round2 } from "@/lib/tax-engine/mixed-use-derived-areas";
import { residualArea } from "@/lib/tax-engine/area-utils";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  sectionNum?: number;
  /** 양도일(YYYY-MM-DD) — 배율 경과조치(2022.1.1.)와 「건물의 구분」 노출 판정에 쓴다. */
  transferDate?: string;
}

/**
 * 면적·부수토지·지역 통합 카드 (섹션 ①) — 겸용주택 면적의 **단일 소스**.
 *
 * - 전용/공통면적 입력 → 공통면적을 전용비율로 안분해 주택/상가 연면적 파생.
 * - 파생 6칸(연면적 2·정착면적 2·부수토지 2)은 모두 **직접 수정 가능**하며,
 *   수정값은 override로 store에 저장돼 후속 화면·엔진이 이 값을 조회한다.
 * - 부수토지 두 칸을 모두 수정해 합이 전체 토지와 다르면 validate가 계산을 차단한다
 *   (`lib/calc/transfer-tax-validate-mixed-area.ts` — 엔진의 4분기 중 rSet&&cSet 경로).
 * - PHD ON이면 부수토지 override는 배타(§164⑦ 법정 입력이 담당) → 두 칸 비활성.
 * - 수도권 배율 지역 토글(§168의12) 흡수.
 */
export function MixedUseAreaInputs({ asset, onChange, sectionNum, transferDate }: Props) {
  const siteJudged = mixedCommercialSiteJudgedOfAsset(asset, transferDate);
  const residential = parseDecimal(asset.residentialFloorArea);
  const commercial = parseDecimal(asset.nonResidentialFloorArea);
  const total = residential + commercial;
  const totalLand = parseDecimal(asset.mixedUseTotalLandArea);
  const footprint = parseDecimal(asset.buildingFootprintArea);

  /**
   * 상가 정착면적 편집 중 원문 버퍼.
   *
   * 이 칸의 store 축은 주택(`mixedResidentialFootprintOverride`)이라 값을 역산 저장한다.
   * 표시까지 역산 결과에서 되돌리면 사용자가 친 "46."이 숫자로 정규화(→"46")돼
   * **소수점을 입력할 수 없다** → 편집 중에는 원문을 그대로 보여준다.
   *
   * 무효화는 **자기검증**(`bufferValid`)으로 한다 — 버퍼를 역산해 현재 store 값이 안 나오면
   * store가 다른 경로로 움직였다는 뜻이므로 버려진다. 클리어 호출을 조작 지점마다 흩뿌리면
   * 이력 불러오기처럼 asset이 통째로 교체되는 경로를 놓쳐 stale 표시가 남는다.
   * (store→state 미러링 아님 — 편집 세션 로컬 원문. useEffect 없음)
   */
  const [commercialFootprintRaw, setCommercialFootprintRaw] = useState<string | null>(null);

  // ── three-state override (빈문자열=자동, "0"=적법한 0) ──
  // `parseDecimal`은 빈값에 0을 돌려주므로 **문자열 수준**에서 분기해야 한다.
  const landOv = asset.mixedResidentialLandAreaOverride ?? "";
  const commLandOv = asset.mixedCommercialLandAreaOverride ?? "";
  const fpOv = asset.mixedResidentialFootprintOverride ?? "";
  // 부수토지 override는 PHD 여부와 무관 (2026-07-15 배타 해제 — API·validate·사이드바 동일).
  // 종전 게이트의 명분("PHD의 preHousingDisclosure.landArea가 담당")은 그 필드가 ⑫ Zod에서
  // strip돼 엔진 미도달이라 성립하지 않았고, PHD ON에서 부수토지를 지정할 길을 없앨 뿐이었다.
  const hasLandOv = landOv.trim() !== "";
  const hasCommLandOv = commLandOv.trim() !== "";
  // 정착면적 override는 PHD 무관 (§168의12 배율초과 NBL 판정용 — 부수토지 축과 별개).
  const hasFpOv = fpOv.trim() !== "";

  const derived = computeDerivedAreas({
    residentialFloorArea: residential,
    nonResidentialFloorArea: commercial,
    buildingFootprintArea: footprint,
    totalLandArea: totalLand,
    ...(hasLandOv ? { residentialLandAreaOverride: parseDecimal(landOv) } : {}),
    ...(hasCommLandOv ? { commercialLandAreaOverride: parseDecimal(commLandOv) } : {}),
    ...(hasFpOv ? { residentialFootprintOverride: parseDecimal(fpOv) } : {}),
  });

  // 연면적 2칸이 전용/공통 소스에서 파생 중인가 — 직접 편집 시 전용/공통이 클리어돼 false로 전환.
  const floorDerived =
    parseDecimal(asset.residentialExclusiveArea) + parseDecimal(asset.commercialExclusiveArea) > 0;

  const areaComputable = total > 0;
  const fpComputable = areaComputable && footprint > 0;
  const landComputable = areaComputable && totalLand > 0;
  const commercialFootprint = residualArea(footprint, derived.residentialFootprintArea);

  /** 버퍼가 아직 현재 store 값을 만들어내는가 — 아니면 store가 다른 경로로 움직인 것이라 버린다. */
  const bufferValid =
    commercialFootprintRaw !== null &&
    commercialFootprintRaw.trim() !== "" &&
    String(residualArea(footprint, round2(parseDecimal(commercialFootprintRaw)))) === fpOv;

  // 표시값 = override 원문 우선, 없으면 파생값 (엔진이 같은 computeDerivedAreas로 동일 파생 —
  // 미전송과 전송이 같은 값이므로 dual-truth 아님. ui.design.md §2-4)
  const show = (raw: string, auto: number, computable: boolean) =>
    raw !== "" ? raw : computable ? String(auto) : "";

  // ── write 핸들러 (모두 같은 patch로 동시 write — useEffect → store 미러링 금지) ──

  /** 전용/공통 변경 → 연면적 파생. */
  const onExclusiveChange = (patch: Partial<AssetForm>) => {
    const next = { ...asset, ...patch };
    const exR = parseDecimal(next.residentialExclusiveArea);
    const exC = parseDecimal(next.commercialExclusiveArea);
    const common = parseDecimal(next.commonArea);
    const exTotal = exR + exC;
    if (exTotal > 0) {
      const r = round2(exR + (common * exR) / exTotal);
      const c = residualArea(exTotal + common, r); // 잔액흡수: 합 = 전용합+공통 보장
      onChange({ ...patch, residentialFloorArea: String(r), nonResidentialFloorArea: String(c) });
    } else {
      // 전용 둘 다 빈값이면 연면적 write 안 함 (legacy 이력 보존)
      onChange(patch);
    }
  };

  /**
   * 연면적 직접 편집 → 전용/공통 3필드 클리어 (ui.design.md §2-A2 "가").
   * 연면적은 파생이 아니라 **실필드**다. 전용/공통을 남겨두면 다음 전용 편집 때
   * 사용자가 친 연면적이 조용히 덮어써진다 → 편집 시점에 파생 소스를 끊는다.
   */
  const onFloorAreaChange = (patch: Partial<AssetForm>) => {
    onChange({
      ...patch,
      residentialExclusiveArea: "",
      commercialExclusiveArea: "",
      commonArea: "",
    });
  };

  /** 상가 정착면적 원문이 건물 정착면적을 초과하는가 — ⑤ 경고 표시용(R07). */
  const commercialFootprintExceeds =
    footprint > 0 &&
    commercialFootprintRaw !== null &&
    commercialFootprintRaw.trim() !== "" &&
    round2(parseDecimal(commercialFootprintRaw)) > footprint;

  /** 상가 정착면적 편집 → 주택분 역산 저장 (엔진 축은 주택). */
  const onCommercialFootprintChange = (v: string) => {
    setCommercialFootprintRaw(v);
    if (v.trim() === "") {
      onChange({ mixedResidentialFootprintOverride: "" });
      return;
    }
    // ⚠️ 건물 정착면적 미입력 시 역산은 음수가 된다(residualArea(0, 46) = −46).
    //    DecimalInput이 "−"를 입력 단계에서 제거하므로 그 칸은 타이핑으로 되돌릴 수 없다
    //    → store write를 건너뛰고 원문만 보관한다(건물 정착면적 입력 시 정상 역산으로 복귀).
    if (footprint <= 0) return;
    // 🔴 상가 정착면적이 건물 정착면적을 넘으면 역산이 **음수**가 된다(R07).
    //    건물 100㎡ + 상가 120㎡ → `residualArea(100,120) = −20`이 주택 축에 저장돼,
    //    사용자가 건드리지도 않은 「주택 정착면적」 이름으로 계산이 막혔다.
    //    `DecimalInput`이 "−"를 지우므로 그 칸에서 되돌릴 수도 없다.
    //    ⇒ 초과분은 store에 쓰지 않고 원문만 보관한다(위 `footprint <= 0`과 같은 처리).
    const residual = residualArea(footprint, round2(parseDecimal(v)));
    if (residual < 0) return;
    onChange({
      mixedResidentialFootprintOverride: String(residual),
    });
  };

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/20 p-3 space-y-3">
      <div className="flex items-center gap-2">
        {sectionNum !== undefined && (
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-200 text-micro font-bold text-slate-800 select-none">
            {sectionNum}
          </span>
        )}
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">면적·부수토지·지역 정보</p>
      </div>

      {/* 면적 소그룹 (sky) — 용도변경 ON이면 1-A(취득시)와 시점 구분을 위해 "양도시" 명시 */}
      <div className="rounded-lg border border-sky-200 bg-sky-50/40 p-3 space-y-3 dark:bg-sky-950/40">
        <p className="text-xs font-semibold text-sky-700 dark:text-sky-300">
          {asset.hasPartialUsageChange ? "양도시 면적 (건축물대장 기준)" : "면적 (건축물대장 기준)"}
        </p>
        {asset.hasPartialUsageChange && (
          <p className="text-caption text-sky-700 leading-relaxed dark:text-sky-300/80">
            ※ 이 카드의 면적·부수토지는 <span className="font-semibold">양도시</span> 기준입니다.
            취득시 면적은 <span className="font-semibold">③ 취득정보</span>의 1-A 「취득시점 자산 구성」에서
            자동 도출·수정합니다.
          </p>
        )}

        {/* 전용/공통 3열 한 행 — 연면적 자동 산출용 보조 입력 */}
        <div className="grid grid-cols-3 gap-2">
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">주택 전용면적 (㎡)</label>
            <DecimalInput
              value={asset.residentialExclusiveArea}
              onChange={(v) => onExclusiveChange({ residentialExclusiveArea: v })}
              placeholder="주택 전용면적"
              unit="㎡"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">상가 전용면적 (㎡)</label>
            <DecimalInput
              value={asset.commercialExclusiveArea}
              onChange={(v) => onExclusiveChange({ commercialExclusiveArea: v })}
              placeholder="상가(비주택) 전용면적"
              unit="㎡"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">공통면적 (㎡)</label>
            <DecimalInput
              value={asset.commonArea}
              onChange={(v) => onExclusiveChange({ commonArea: v })}
              placeholder="공용(공통)면적"
              unit="㎡"
            />
          </div>
        </div>

        {/* 정착·전체토지 2열 한 행 */}
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1" data-field="buildingFootprintArea">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">건물 정착면적 (수평 투영, ㎡)</label>
            <DecimalInput
              value={asset.buildingFootprintArea}
              onChange={(v) =>
                // 건물 정착면적 변경 시 주택 정착 override 클리어 (stale 방지)
                onChange({ buildingFootprintArea: v, mixedResidentialFootprintOverride: "" })
              }
              placeholder="건축물대장의 건축면적"
              unit="㎡"
            />
          </div>
          <div className="space-y-1" data-field="mixedUseTotalLandArea">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">전체 토지 면적 (㎡)</label>
            <DecimalInput
              value={asset.mixedUseTotalLandArea}
              onChange={(v) =>
                // 전체 토지 변경 시 부수토지 override 양쪽 클리어 (stale 방지)
                onChange({
                  mixedUseTotalLandArea: v,
                  mixedResidentialLandAreaOverride: "",
                  mixedCommercialLandAreaOverride: "",
                })
              }
              placeholder="전체 토지 면적"
              unit="㎡"
            />
          </div>
        </div>

        {/* 계산 결과 6칸 — 전부 수정 가능 (쌍별 2열 × 3행) */}
        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2 rounded-lg bg-sky-100/60 border border-sky-200 dark:bg-sky-900/40"
          data-testid="mixed-derived-floor"
        >
          <FieldCard
            label="주택 연면적 (㎡)"
            field="residentialFloorArea"
            stacked
            badge={floorDerived ? <AreaBadge manual={false} /> : undefined}
          >
            <DecimalInput
              value={asset.residentialFloorArea}
              onChange={(v) => onFloorAreaChange({ residentialFloorArea: v })}
              unit="㎡"
              data-testid="mixed-area-residential-floor"
            />
          </FieldCard>
          <FieldCard
            label="상가 연면적 (㎡)"
            field="nonResidentialFloorArea"
            stacked
            badge={floorDerived ? <AreaBadge manual={false} /> : undefined}
          >
            <DecimalInput
              value={asset.nonResidentialFloorArea}
              onChange={(v) => onFloorAreaChange({ nonResidentialFloorArea: v })}
              unit="㎡"
              data-testid="mixed-area-commercial-floor"
            />
          </FieldCard>

          <FieldCard
            label="주택 정착면적 (㎡)"
            field="mixedResidentialFootprintOverride"
            stacked
            badge={
              <AreaBadge
                manual={hasFpOv}
                onReset={() => onChange({ mixedResidentialFootprintOverride: "" })}
              />
            }
          >
            <DecimalInput
              value={show(fpOv, derived.residentialFootprintArea, fpComputable)}
              onChange={(v) => onChange({ mixedResidentialFootprintOverride: v })}
              unit="㎡"
              data-testid="mixed-area-residential-footprint"
            />
          </FieldCard>
          <FieldCard
            label="상가 정착면적 (㎡)"
            stacked
            badge={
              <AreaBadge
                manual={hasFpOv}
                onReset={() => onChange({ mixedResidentialFootprintOverride: "" })}
              />
            }
            hint="수정하면 주택 정착면적이 자동 조정됩니다."
            /* 🔴 초과 입력은 store에 반영되지 않는다 — **그 사실을 말한다**(R07).
                  침묵하면 사용자는 값이 반영된 줄 알고, 나중에 건드리지도 않은
                  「주택 정착면적」 이름으로 차단된다. */
            warning={commercialFootprintExceeds ? `상가 정착면적이 건물 정착면적(${footprint}㎡)을 초과합니다. 초과분은 반영되지 않습니다.` : undefined}
          >
            <DecimalInput
              value={bufferValid ? commercialFootprintRaw! : fpComputable ? String(commercialFootprint) : ""}
              onChange={onCommercialFootprintChange}
              unit="㎡"
              data-testid="mixed-area-commercial-footprint"
            />
          </FieldCard>

          <FieldCard
            label="주택 부수토지 (㎡)"
            field="mixedResidentialLandAreaOverride"
            stacked
            badge={
              <AreaBadge
                manual={hasLandOv}
                onReset={() => onChange({ mixedResidentialLandAreaOverride: "" })}
              />
            }
          >
            <DecimalInput
              value={show(landOv, derived.residentialLandArea, landComputable)}
              onChange={(v) => onChange({ mixedResidentialLandAreaOverride: v })}
              unit="㎡"
              data-testid="mixed-area-residential-land"
            />
          </FieldCard>
          <FieldCard
            label="상가 부수토지 (㎡)"
            field="mixedCommercialLandAreaOverride"
            stacked
            hint={
              siteJudged
                ? "상가 부수토지는 건물 바닥면적 × 용도지역별 배율(지방세법 시행령 §101①2호·②)을 넘는 부분이 비사업용 토지입니다 — 아래 ‘상가 부수토지 비사업용 판정’에서 바닥면적을 입력하세요."
                : "건물 전체를 주택으로 보는 경우(1구의 건물)에는 상가 부수토지도 주택 부속토지로 보아 주택 정착면적 × 배율로 판정합니다. 비과세 1세대1주택이면 그 한도를 넘는 토지만 과세합니다."
            }
            badge={
              <AreaBadge
                manual={hasCommLandOv}
                onReset={() => onChange({ mixedCommercialLandAreaOverride: "" })}
              />
            }
          >
            <DecimalInput
              value={show(commLandOv, derived.commercialLandArea, landComputable)}
              onChange={(v) => onChange({ mixedCommercialLandAreaOverride: v })}
              unit="㎡"
              data-testid="mixed-area-commercial-land"
            />
          </FieldCard>
        </div>

        {/* V2 — 부수토지 두 칸 모두 수정 + 합계 불일치 (validate가 계산도 차단) */}
        {hasLandOv && hasCommLandOv && landComputable && (
          <LandSumWarning
            sum={round2(parseDecimal(landOv) + parseDecimal(commLandOv))}
            totalLand={round2(totalLand)}
          />
        )}
      </div>

      {/*
        건물의 구분(1동/1구) — 「지방세법」 §106②1호·2호 (법 §104의3①5호가 비사업용 토지의 주택부속토지 범위로 가리킨다).
        표시 순서 = 계산 순서: 건물 범위(1동/1구)가 먼저 정해져야 그 다음 배율(수도권 → 용도지역)을 적용한다.
        **세액에 닿을 때만** 보인다(주거 ≥ 50% · 어느 해석에서든 배율 초과) — 같은 술어를 ⑧·⑫·엔진 가드가 읽는다(`mixed-use-building-unit-required.ts`).
        값은 숨겨져도 지우지 않는다(useEffect → store 금지) — ④가 같은 술어로 게이트해 숨겨진 값은 전송하지 않는다.
      */}
      {mixedBuildingUnitMattersOfAsset(asset, transferDate) && (
        <div className="rounded-lg border border-sky-200 bg-sky-50/40 p-3 space-y-2 dark:bg-sky-950/40">
          <FieldCard
            label="건물의 구분"
            field="mixedBuildingUnit"
            hint="「지방세법」 §106②1호·2호 — 1구는 소유가 아니라 점유가 독립된 단위입니다. 배율 초과 부수토지(비사업용 토지)가 이 구분에 따라 달라집니다."
          >
            <RadioCardGroup
              name={`mixed-unit-${asset.assetId}`}
              layout="stack"
              tone="sky"
              value={asset.mixedBuildingUnit ?? ""}
              onChange={(v) => onChange({ mixedBuildingUnit: v })}
              options={[
                { value: "dong", label: "1동의 건물", description: "주거용으로 쓰는 부분만 주택으로 보고, 부속토지는 주거·주거 외 면적비율로 나눕니다.", testId: "mixed-unit-dong" },
                { value: "gu", label: "1구의 건물", description: "주거용 면적이 전체의 50% 이상이면 건물 전체를 주택으로 봅니다.", testId: "mixed-unit-gu" },
              ]}
            />
          </FieldCard>
          <CollapsibleHintCard tone="sky" summary="1동·1구는 어떻게 가르나요? (집행기준 104의3-168의12-3·-4)">
            <div className="space-y-2">
              <ul className="list-disc space-y-0.5 pl-4">
                <li>1동의 건물이 주거와 주거 외의 용도로 쓰이면 주거용 부분만 주택이고, 건물의 부속토지는 두 용도의 면적비율로 나눕니다(「지방세법」 §106②1호).</li>
                <li>1구의 건물이 주거와 주거 외의 용도로 쓰이면 주거용 면적이 전체의 50% 이상일 때 건물 전체가 주택이고, 이때 비사업용 토지는 건물 전체 정착면적 × 배율로 판정합니다(「지방세법」 §106②2호).</li>
                <li>1구는 점유의 독립성으로 나눕니다. 합숙소·기숙사는 방 1개가 1구이고, 다가구주택은 침실·부엌·출입문이 독립되어야 1구입니다(집행기준 104의3-168의12-4).</li>
                <li>주거용 면적이 정확히 50%이면 1세대1주택 비과세 판정(「소득세법 시행령」 §154③)은 주택 외 부분을 주택으로 보지 않지만, 비사업용 토지 판정은 1구의 건물이면 건물 전체를 주택으로 봅니다. 두 기준이 다릅니다.</li>
                <li>1구이면서 주거용 면적이 50% 미만이면 「지방세법」 §106②2호가 정하지 않아 1동과 같은 방식으로 계산합니다 — 확인 필요.</li>
                <li>1세대1주택 비과세가 성립하고 주택 연면적이 주택 외 연면적보다 크며 전체 12억원 이하이면 건물 전부를 주택으로 보되(시행령 §154③ 본문) 비과세는 건물 정착면적 × 배율 이내의 토지에만 미칩니다(소득세법 §89①3호). 그 한도를 넘는 토지는 1구의 건물이면 전체가 비사업용 토지이고, 1동의 건물이면 주택 토지분만 주택 기준으로 비사업용 토지이며 상가 토지분은 상가 토지로 과세하되 건물 바닥면적 기준면적도 넘는 몫은 비사업용 토지로 봅니다(확인 필요).</li>
              </ul>
            </div>
          </CollapsibleHintCard>
        </div>
      )}

      {/* 지역 소그룹 (rose) */}
      <div className="rounded-lg border border-rose-200 bg-rose-50/40 p-3 space-y-2 dark:bg-rose-950/40">
        <div className="flex items-center gap-2">
          <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">부수토지 배율 지역</p>
          <LawArticleModal legalBasis="소득세법 시행령 §168의12" label="§168의12 배율" />
        </div>
        {/*
          수도권 여부 — 배율의 **첫 번째 축**(NBL2611-V4-HS06 · 3-state).

          🔴 종전에는 기본값이 «수도권»(ON)인 토글이라 수도권 밖 부동산을 입력하는 사람이 건드리지 않으면 주·상·공 3배로 계산돼
             초과분이 비사업용 토지(+10%p·장특 배제)로 넘어갔다. 이제 **미선택이 기본값**이고, 배율이 실제로 갈릴 때만 ⑧이 선택을 요구한다.
          표시 순서 = 계산 순서(수도권 여부 → 용도지역). 값은 ④가 `isMetropolitanArea`로 그대로 싣는다(`undefined` 미선택은 키를 싣지 않는다).
        */}
        <FieldCard
          label="수도권 여부"
          field="mixedIsMetropolitanArea"
          hint={`배율은 용도지역과 함께 정해집니다 — 수도권 주·상·공 3배 / 수도권 녹지·수도권 밖 도시 5배 / 도시지역 밖 10배 (시행령 §168의12). 부수토지가 인정 면적을 넘을 수 있으면 반드시 선택하세요.${siteJudged ? " 상가 부수토지 판정(지방세법 시행령 §101②)에는 수도권 구분이 없어 이 선택이 쓰이지 않습니다." : ""}`}
        >
          <RadioCardGroup
            name={`mixed-metro-${asset.assetId}`}
            layout="inline"
            tone="rose"
            value={asset.mixedIsMetropolitanArea === undefined ? "" : asset.mixedIsMetropolitanArea ? "yes" : "no"}
            onChange={(v) => onChange({ mixedIsMetropolitanArea: v === "yes" })}
            options={[
              { value: "yes", label: "수도권", testId: "mixed-metro-yes" },
              { value: "no", label: "수도권 밖", testId: "mixed-metro-no" },
            ]}
          />
        </FieldCard>

        {/*
          용도지역 — 배율의 **두 번째 축** (2026-09-06 · UI 리뷰 `desc-promises-unreachable-branch`).

          🔴 종전에는 이 칸이 없었고 ④가 `zoneType: "residential"`을 하드코딩해, 위 설명이
             약속한 「도시지역 밖 10배」·「수도권 녹지 5배」가 **도달 불가**였다. 비도시지역
             상가주택은 인정 부수토지가 절반으로 잘려 초과분이 비사업용 토지로 넘어갔다.

          선택지는 부수토지 판정 공용 목록(`APPURTENANT_ZONE_OPTIONS` — 엔진 `ZoneType` 키)을
          그대로 쓴다. 세분 전 「주거지역」은 그 목록이 의도적으로 제외한다(전용·일반·준주거의
          배율이 달라 통합 키로는 정할 수 없다).
        */}
        <FieldCard
          label="용도지역"
          field="mixedZoneType"
          hint={`주택 부수토지는 미선택 시 종전과 같이 주거지역(수도권 3배 / 그 밖 5배)으로 계산합니다. 부수토지가 인정 면적을 넘을 수 있으면 반드시 선택하세요.${siteJudged ? " 상가 부수토지 판정에는 세분한 용도지역(전용주거 5·준주거·상업 3·일반주거·공업 4·녹지 7·도시지역 외 7배)이 필요합니다 — 바닥면적을 입력했는데 상가 부수토지가 그 3배를 넘을 수 있으면 반드시 선택하세요(상가 건물 시가표준액이 토지 시가표준액의 100분의 2에 못 미치면 배율을 쓰지 않습니다)." : ""}`}
        >
          <RadioCardGroup
            name={`mixed-zone-${asset.assetId}`}
            layout="inline"
            tone="rose"
            value={asset.mixedZoneType ?? ""}
            onChange={(v) => onChange({ mixedZoneType: v })}
            options={APPURTENANT_ZONE_OPTIONS}
          />
        </FieldCard>
      </div>

      {/* 상가 부수토지 비사업용 판정 — 위 용도지역을 그대로 쓰므로 그 뒤에 둔다(계산 순서: 건물 구분 → 지역 → 상가 판정). 노출 술어는 ④·⑧·⑫·엔진 가드와 같다. */}
      <MixedUseCommercialSiteInputs asset={asset} onChange={onChange} transferDate={transferDate} />
    </div>
  );
}

/**
 * 자동/수동 배지 + 리셋 — `LandPriceLookupField.tsx:138-155` 정본 패턴.
 * 배지·pill은 `text-micro`(10px) 정본 (components/calc/CLAUDE.md 라벨 타이포그래피).
 */
function AreaBadge({ manual, onReset }: { manual: boolean; onReset?: () => void }) {
  if (!manual) {
    return (
      <span className="rounded bg-green-100 px-1.5 py-0.5 text-micro font-medium text-green-800">
        자동
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1">
      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-micro font-medium text-amber-700">
        수동
      </span>
      <button
        type="button"
        onClick={onReset}
        className="text-micro text-primary underline underline-offset-2 hover:no-underline"
      >
        ↻ 자동
      </button>
    </span>
  );
}

/**
 * 부수토지 합계 경고.
 * 톤은 **amber** — 이 카드에 이미 rose 소그룹("부수토지 배율 지역")이 있어
 * rose를 경고로 쓰면 섹션 성격과 2역 충돌한다(ui.design.md §2-5).
 */
function LandSumWarning({ sum, totalLand }: { sum: number; totalLand: number }) {
  if (sum === totalLand) return null;
  return (
    <p
      className="rounded-md border border-amber-200 bg-amber-50/60 px-2 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 dark:bg-amber-950/40"
      data-testid="mixed-area-land-sum-warning"
    >
      ⚠ 주택·상가 부수토지 합계 {sum.toFixed(2)}㎡가 전체 토지 면적 {totalLand.toFixed(2)}㎡와 다릅니다.
      두 칸 중 하나를 비우면 나머지가 자동으로 잔액을 흡수합니다.
    </p>
  );
}
