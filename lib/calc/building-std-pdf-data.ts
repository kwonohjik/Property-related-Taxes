/**
 * 서버 PDF용 「건물 기준시가 계산서」 모델 어댑터 (순수·서버 안전 — "use client" 없음).
 *
 * 저장된 input_data.buildingStdSnapshots(모달 입력 스냅샷)에서 엔진 결과·계산서 모델을 재유도한다.
 * 클라이언트 결과탭(BuildingStdPriceReportSection)과 동일한 재유도 경로 — 단일 출처.
 *
 * ⚠️ 시점 전용 키의 반대 시점 인스턴스 제거는 **화면과 같은 `snapshotKeyTimepoint`를 쓴다**.
 * 이 필터가 여기 없던 동안 구버전 스냅샷(단일 시점 모드 이전 저장분)이 PDF에서만 2벌로
 * 나왔다(2026-07-30 실측·정정). 화면에만 있는 라벨·markCell override는 서식 제목·Ⅰ.구분
 * 표기용이라 PDF 미적용 — 인스턴스 **개수**만 양쪽이 일치해야 한다.
 */
import type { BuildingStdPriceFormState } from "@/lib/calc/building-std-price-form";
import { toEngineInput, buildNtsReportContext } from "@/lib/calc/building-std-price-form";
import { phdTimepointLabel, snapshotKeyTimepoint } from "@/lib/calc/building-std-snapshot-keys";
import { phdConversionSuffix } from "@/lib/calc/building-std-snapshot-keys";
import { BUILDING_STD_FIRST_YEAR } from "@/lib/calc/phd-building-std-batch";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import { buildNtsReportModel, type NtsReportModel } from "@/lib/calc/nts-report-adapter";

/** input_data 안의 buildingStdSnapshots → 계산서 모델 목록(없거나 불완전하면 빈 배열). */
export function buildBuildingStdReportsFromInput(
  inputData: Record<string, unknown> | undefined,
): NtsReportModel[] {
  if (!inputData) return [];
  const snaps = (inputData as { buildingStdSnapshots?: Record<string, BuildingStdPriceFormState> })
    .buildingStdSnapshots;
  if (!snaps || typeof snaps !== "object") return [];
  const out: NtsReportModel[] = [];
  for (const [key, snap] of Object.entries(snaps)) {
    try {
      const result = calcBuildingStandardPrice(toEngineInput(snap));
      let model = buildNtsReportModel(buildNtsReportContext(snap), result);
      const keyTimepoint = snap.taxType === "transfer" ? snapshotKeyTimepoint(key) : null;
      if (keyTimepoint) {
        model = {
          ...model,
          instances: model.instances.filter((i) =>
            keyTimepoint === "transfer" ? i.markCell === "transfer" : i.markCell !== "transfer",
          ),
        };
      }
      /**
       * PHD 환산 통합 키(`-red{조문}-phd`·`-redev-phd`) — 엔진 「양도」 인스턴스는 실제로는 **최초공시일** 시점이다
       * (모달 prefill transferDate = 최초공시일). 화면과 같은 규칙으로 취득시 → 최초공시일 순서·시점 라벨·
       * 취득당시 칸(취득시=연도별, 최초공시일=acq2001)을 매긴다. 종전에는 이 분기가 화면에만 있어
       * PDF가 최초공시일 장을 「양도당시」로, 취득시 장 앞에 찍었다(2026-11-30 리뷰 F-22).
       */
      const conversionSuffix = phdConversionSuffix(key);
      if (conversionSuffix) {
        const acqInst = model.instances.find((i) => i.markCell !== "transfer");
        const firstInst = model.instances.find((i) => i.markCell === "transfer");
        const acqMark = Number(snap.acquisitionYear) < BUILDING_STD_FIRST_YEAR ? "acq2000" : "acq2001";
        const instances = [
          ...(acqInst ? [{ ...acqInst, markCell: acqMark, timepointLabel: `취득시 (${conversionSuffix})` } as const] : []),
          ...(firstInst
            ? [{ ...firstInst, markCell: "acq2001", timepointLabel: `최초공시일 (${conversionSuffix})` } as const]
            : []),
        ];
        if (instances.length > 0) out.push({ ...model, instances });
        continue;
      }
      /**
       * 🔴 배치(2시점 일괄)는 계산서를 **valuation(taxType=inheritance_gift) 스냅샷으로 재구성**한다.
       *    PDF 부제는 `MARK_LABEL[inst.markCell]`을 그대로 찍으므로 양도 계산인데 "상속"으로 나온다.
       *    화면(BuildingStdPriceReportSection)과 **같은 규칙**으로 키의 시점을 양도 맥락에 매핑한다
       *    — 한쪽만 고치면 화면↔PDF가 어긋난다(이 파일 상단 주석의 단일 출처 규약).
       *    상증 키(`bsp-estate-*`)는 `snapshotKeyTimepoint`가 null이라 상속 맥락 그대로 간다.
       */
      /**
       * ① 배치 전용 키(`-phd-{acq|first|transfer}`·`-cb-first`) — `snapshotKeyTimepoint` 는
       *    이들을 **null 로 돌려주므로**(최초공시일이 취득도 양도도 아니다) ② 만으로는 그물을
       *    빠져나가 markCell 이 재구성 그대로(`inheritance`) 남는다. 화면
       *    (`BuildingStdPriceReportSection.tsx:138·172`)과 같은 규칙으로 시점을 부여한다.
       *    ⚠️ `snapshotKeyTimepoint` 에 `first → "acquisition"` 을 넣는 방식은 금지다 —
       *       최초공시가 취득시로 오표기돼 「같은 제목 두 장」이라는 새 결함이 된다.
       *       구별은 `timepointLabel`(부제 우선값)이 담당한다.
       */
      const tp = phdTimepointLabel(key);
      const reconstructedTimepoint =
        !tp && snap.taxType !== "transfer" ? snapshotKeyTimepoint(key) : null;
      if (tp) {
        const mark =
          tp.timepoint === "양도시"
            ? "transfer"
            : Number(snap.valuationYear || snap.acquisitionYear) < BUILDING_STD_FIRST_YEAR
              ? "acq2000"
              : "acq2001";
        // 상가 최초고시 장은 자산마다 연도가 다르다 — 화면(`BuildingStdPriceReportSection`)이 제목에 붙이는 「(N년)」과 같은 규칙으로 연도를 싣는다
        //   (라벨에서 「(2005)」 고정 꼬리표를 뺐으므로 PDF에서 연도 정보가 사라지지 않게 한다).
        // 재개발 전기 장은 취득 시점 폼을 쓰므로 연도가 취득연도 칸에 있다.
        const yearSuffix =
          tp.timepoint === "최초고시" && snap.valuationYear
            ? ` (${snap.valuationYear}년)`
            : tp.timepoint === "전기" && snap.acquisitionYear
              ? ` (${snap.acquisitionYear}년)`
              : "";
        const label = `${tp.timepoint}${yearSuffix} · ${tp.categoryLabel}`;
        model = {
          ...model,
          instances: model.instances.map((i) => ({ ...i, markCell: mark, timepointLabel: label })),
        };
      }
      if (reconstructedTimepoint) {
        const mark =
          reconstructedTimepoint === "transfer"
            ? "transfer"
            : Number(snap.valuationYear) < BUILDING_STD_FIRST_YEAR
              ? "acq2000"
              : "acq2001";
        model = {
          ...model,
          instances: model.instances.map((i) => ({ ...i, markCell: mark })),
        };
      }
      if (model.instances.length > 0) out.push(model);
    } catch {
      // 스냅샷이 불완전/구버전이면 graceful 생략.
    }
  }
  return out;
}
