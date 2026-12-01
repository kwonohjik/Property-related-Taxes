"use client";

/**
 * 건물 기준시가 입력 폼 (독립 도구). 세목 토글(양도/상증) + 기계식주차 토글 분기.
 * 클라이언트에서 calcBuildingStandardPrice 직접 호출(API route 미사용). UI 순서 = 엔진 계산 순서.
 * 연도 변경 → 해당 시점 구조/용도 옵션셋 무효화(onChange 가드, useEffect 금지).
 */
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { ReferenceSiteLinks, REFERENCE_SITES } from "@/components/calc/inputs/ReferenceSiteLink";
import { AddressSearch, type AddressValue } from "@/components/ui/address-search";
import { BuildingRegisterLookupField } from "./BuildingRegisterLookupField";
import { AdjustmentRateModal } from "./AdjustmentRateModal";
import { SectionCard } from "./BuildingStdSectionCard";
import { isSec1648Applied } from "@/lib/calc/building-std-price-sec1648";
import { isCrossYearSameAdjustmentWindow } from "@/lib/tax-engine/same-adjustment-period-std-price";
import { BuildingStdValuationSections } from "./BuildingStdValuationSections";
import { BuildingStdTransferSections } from "./BuildingStdTransferSections";
import { type BuildingStdPriceFormState, initialBuildingStdPriceForm, availableYears, deriveYearFromEventDate, toEngineInput, buildNtsReportContext, buildAddressPatch, isSingleTransferOnlyMode, isRestorableSnapshot } from "@/lib/calc/building-std-price-form";
import { validateBuildingStdPriceForm, computeValuationLandTotal } from "@/lib/calc/building-std-price-validate";
import { buildNtsReportModel, type NtsReportModel } from "@/lib/calc/nts-report-adapter";
import {
  calcBuildingStandardPrice,
  type BuildingStandardPriceResult,
} from "@/lib/tax-engine/building-standard-price";
import { listStructureOptions } from "@/lib/tax-engine/data/building-standard-price";
import { carryUsagesOnYearChange } from "@/lib/calc/building-std-usage-year-carry";
import { mergeUsageNotices } from "@/lib/calc/building-std-usage-year-carry";
import { usageIndexYearOf } from "@/lib/calc/building-std-usage-year-carry";
import { visibleUsageNotices } from "@/lib/calc/building-std-usage-year-carry";
import type { UsageNoticeEntry } from "@/lib/calc/building-std-usage-year-carry";
import { ToneCard } from "@/components/calc/shared/ToneCard";

interface Props {
  onResult: (
    result: BuildingStandardPriceResult | null,
    floorArea: number,
    error: string | null,
    report: NtsReportModel | null,
    /** 상증 경로 B 부수토지 평가액(§61①1호, 원). 미산출 시 0. 모달이 부수토지 필드로 자동 전달 */
    landStandardPrice: number,
    /** 현재 폼 입력 스냅샷 — 모달이 적용 시 보관해 재오픈 복원(정정)에 사용 */
    formSnapshot: BuildingStdPriceFormState,
  ) => void;
  /**
   * 세목 고정 — 호출 세목(양도 2시점 / 상속·증여 1시점)을 강제.
   * 지정 시 세목 라디오를 숨긴다(독립 페이지는 미지정 → 라디오 노출).
   */
  lockedTaxType?: BuildingStdPriceFormState["taxType"];
  /** 부모 자산 카드의 소재지 prefill — 모달 재입력(이중입력) 방지. 미지정 시 빈칸. */
  initialAddress?: AddressValue;
  /** 직전 계산 입력 스냅샷 복원(정정) — 지정 시 initialAddress보다 우선. 미지정 시 빈 폼. */
  initialForm?: Partial<BuildingStdPriceFormState>;
  /**
   * 둘째 시점 섹션 라벨 override(기본 "양도 시점"). PHD 감면 건물 기준시가처럼 "취득시 + 최초고시시"
   * 2시점을 한 번에 계산할 때 "최초고시 시점"으로 표시. 지정 시 복합·공동주택 환산 토글 숨김.
   */
  transferSectionLabel?: string;
  /**
   * 「건물 연면적」 입력 칸을 숨긴다 — 상위 자산 폼(① 기본정보 면적·규모)이 연면적의 단일
   * 입력 자리인 호출부 전용(GB·CB). 값은 `initialForm.floorArea`(모달버튼의 prefill)로 온다.
   * 값이 비면 칸 대신 입력 위치 안내를 띄운다 — 숨기기만 하면 연면적 0으로 조용히 오산된다.
   */
  hideFloorAreaInput?: boolean;
  /**
   * 「공동주택 고시 전 취득 환산」 토글을 숨긴다 — **모달(필드 적용) 호출부 전용**.
   *
   * 이 경로의 산출물은 소득세법 §99①1호**라목**의 토지+건물 통합 주택가격이라,
   * 나목 **건물** 기준시가 칸에 넣으면 토지가액이 이중 계상된다. 그래서 적용 버튼을 만들 수 없고,
   * 종전에는 토글만 열려 있고 출력 게이트가 항상 닫힌 dead-end 였다(F-19).
   * ⇒ 필드로 값을 옮길 수 없는 맥락에서는 토글 자체를 노출하지 않는다.
   *   독립 도구 페이지(`/tools/building-standard-price`)에서는 그대로 쓸 수 있다.
   */
  hideApartmentConversion?: boolean;
}

/** 연도 Select — 명시 라벨(SelectValue 단독 금지) */
export function BuildingStdPriceForm({ onResult, lockedTaxType, initialAddress, initialForm, transferSectionLabel, hideFloorAreaInput, hideApartmentConversion }: Props) {
  const [f, setF] = useState<BuildingStdPriceFormState>(() => {
    const base: BuildingStdPriceFormState = {
      ...initialBuildingStdPriceForm,
      ...(initialAddress
        ? {
            addressRoad: initialAddress.road,
            addressJibun: initialAddress.jibun,
            buildingName: initialAddress.building,
            addressDetail: initialAddress.detail,
            longitude: initialAddress.lng,
            latitude: initialAddress.lat,
            pnu: initialAddress.pnu ?? "",
            // 동·호도 옮긴다 — 빠지면 첫 오픈에 집합건물로 판정되지 않아 건축물대장 조회가 동 전체 연면적을 채웠다.
            //   다시점 모달은 `buildAddressPatch(initialAddress)`로 이미 옮긴다(계획서 address-dongho-other-calcs-and-multi-gate.plan.md R3)
            unitDong: initialAddress.dong ?? "",
            unitHo: initialAddress.ho ?? "",
          }
        : {}),
      /**
       * 직전 입력 스냅샷 복원(정정) — 소재지 prefill보다 우선(스냅샷에 소재지 포함).
       *
       * 🔴 **세목이 다른 복원분은 통째로 버린다.**
       *
       * 한 키에 두 종류가 들어올 수 있다:
       *  · 이 모달이 저장한 같은 세목 스냅샷 — 복원해야 정정이 된다
       *  · **다른 세목 스냅샷** — ① 세목 라디오가 있던 시절 상증으로 저장된 것,
       *    ② 배치 모달(`MultiPointBuildingStdPriceModal`)이 계산서 재구성용으로 쓴
       *    valuation 모드 스냅샷(`phdBatchToSnapshots` — `val*` 필드만 채우고 `acq*`는 빈 값).
       *
       * 후자를 그대로 얹으면 **필드 트랙이 어긋난다**: 양도 모드로 열리는데 취득당시
       * 구조·용도·공시지가가 전부 비어 있어 「값이 복원된 것처럼 보이지만 계산 불가」가 된다.
       * lock을 앞에 두면(종전) 반대로 **잠긴 세목이 무시**되어 되돌릴 수 없는 모드에 갇힌다.
       * ⇒ 세목이 어긋나면 **복원하지 않는다** — 빈 폼 + 올바른 모드가 유일하게 일관된 상태다.
       * (2026-08-24 코드 리뷰 지적. 배치 스냅샷을 단일시점 모달이 그대로 읽는 구조 자체는 별건.)
       *
       * ⚠️ 모달 경로(`BuildingStdPriceModalButton`)는 **복원분에만** 이 필터를 걸어 호출부
       *    prefill을 살린다 — 여기서 병합 결과 전체를 버리면 prefill까지 사라지기 때문이다.
       *    이 가드는 폼을 **직접 렌더하는 경로**(독립 페이지·테스트)의 이중 방어로 남긴다.
       *
       * 🔑 판정은 모달과 **같은 술어**(`isRestorableSnapshot`)를 쓴다. 종전에는 여기만
       *    `taxType`을 직접 비교해, 2선 방어가 1선보다 **약했다** — `taxType: "transfer"`인
       *    배치 스냅샷(취득 ≤2000 acqBase)을 그대로 통과시켰다(2026-08-24 리뷰 지적).
       */
      ...(isRestorableSnapshot(initialForm as BuildingStdPriceFormState | undefined, lockedTaxType)
        ? (initialForm ?? {})
        : {}),
      /**
       * 🔴 세목 고정은 **복원 스냅샷보다 뒤**에 와야 한다 — 호출부 계약이 저장값을 이긴다.
       *
       * 종전에는 이 스프레드가 `initialForm`보다 **앞**에 있어, 복원된 스냅샷의 `taxType`이
       * lock을 덮어썼다. 그 결과: 세목 라디오가 없던 시절 상증 모드로 저장한 스냅샷
       * (`taxType: "inheritance_gift"`)을 가진 사용자는, 호출부가 `lockedTaxType="transfer"`로
       * 고쳐진 뒤에도 모달을 열면 **상증 1시점 모드로 복원되는데 라디오는 숨겨져 되돌릴 길이 없다**
       * → 적용 버튼이 미배선 `onApply`를 불러 침묵 no-op이 되고 그 스냅샷이 다시 저장된다.
       *
       * 스냅샷은 sessionStorage와 이력 `input_data.buildingStdSnapshots` 양쪽에 남아
       * 이력을 다시 열 때도 재수화된다(`HistoryClient.tsx:268`). 즉 과거 저장분이 계속 살아난다.
       * (2026-08-24 코드 리뷰 지적 — `reduction-phd-building-stdprice.test.tsx`가 고정한다.)
       *
       * ⚠️ 위 `initialForm` 스프레드가 **세목 불일치 복원분을 이미 버리므로** 이 lock은
       *    보통 같은 값을 다시 쓰는 셈이다. 그래도 남긴다 — 복원분이 `taxType`을 아예
       *    갖지 않는 구버전일 때 lock이 유일한 보장이다.
       */
      ...(lockedTaxType ? { taxType: lockedTaxType } : {}),
    };
    // 둘째 시점이 최초고시·최초공시인 모달 — 호출부 계약(prop)이 복원분을 이긴다. 폼 상태로 옮겨야
    // ④·⑧·엔진·계산서 재계산이 같은 모드를 본다(F-12).
    // 복합구조와 §164⑧ opt-in 은 서로 지원하지 않는다(F-15) — 두 플래그가 함께 켜진 복원분(과거 UI 는 둘 다
    // 켤 수 있었다)은 이미 복합 2시점으로 계산·저장됐으므로 복합을 남기고 opt-in 을 끈다.
    const compositeWins = base.compositeMode && base.crossYearSameAdjust;
    return {
      ...base,
      ...(transferSectionLabel ? { secondPointFirstNotice: true } : {}),
      // 최초고시 모드는 §164⑧ 자체를 적용하지 않는다 — 복원분 opt-in 은 계산에 안 쓰이는 채 토글만 남으므로 끈다.
      ...(compositeWins || transferSectionLabel ? { crossYearSameAdjust: false } : {}),
      // 상속·증여 평가연도는 eventDate에서 단일 도출(factory=normalize=UI 일치)
      valuationYear: deriveYearFromEventDate(base.eventDate),
    };
  });
  const [adjOpen, setAdjOpen] = useState(false);

  const set = <K extends keyof BuildingStdPriceFormState>(key: K, value: BuildingStdPriceFormState[K]) =>
    setF((prev) => ({ ...prev, [key]: value }));

  // 연도 Select 값 → 공시지가 조회 기준일 합성(6/1 = 해당 연도 공시 추천). 빈값이면 미전달.
  const landRefDate = (year: string) => (year ? `${year}-06-01` : undefined);
  // 공시지가 추천연도는 실제 이벤트 일자(완성형 YYYY-MM-DD)로 판정한다 — 개별공시지가 공시일(5.31)
  // 이하 양도·취득·평가는 전년도 공시지가 적용(feedback_standard_price_year_164_3_prior).
  // 일자 미입력 시 연도만으로 YYYY-06-01 fallback(해당연도 기본).
  const landRefFromEvent = (eventDate: string, year: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(eventDate) ? eventDate : landRefDate(year);
  const jibun = f.addressJibun || undefined;
  // 부속토지 면적 — 토지기준시가(= 공시지가 × 면적) 표시용. 취득·양도·평가 공통(동일 필지).
  const landArea = parseFloat(f.landAreaM2.replace(/,/g, "")) || undefined;

  const isMech = f.isMechanicalParking;
  const yearOpts = useMemo(() => availableYears(isMech), [isMech]);
  // 취득연도는 2000이전(산정기준율) 포함.
  // ⚠️ 종전에는 `2025 ~ 1986` 하드코딩이라 양도연도 축(`availableYears`)과 어긋났다(F-15):
  //    상한이 굳어 2026 취득을 못 골라 §164⑧ 동일연도를 시작조차 못 했고,
  //    하한 1986 은 산정기준율표가 실제로 갖는 **1985(=§8① 1985년 이전 의제)** 열을 잘라냈다
  //    (실측 신축1980: 취득1985 → 0.738 / 1986 → 0.752).
  //    ⇒ 상한은 지수표 보유 연도를 그대로 따르고, 하한만 1985 로 내린다.
  const ACQ_YEAR_MIN = 1985;
  const acqYearOpts = useMemo(() => {
    if (isMech) return yearOpts;
    const top = yearOpts.length > 0 ? yearOpts[0] : 2026;
    const out: number[] = [];
    for (let y = top; y >= ACQ_YEAR_MIN; y--) out.push(y);
    return out;
  }, [isMech, yearOpts]);

  // 취득 ≤2000 → 구조/용도 옵션셋은 2001년 지수표
  const acqIndexYear = useMemo(() => {
    const y = parseInt(f.acquisitionYear, 10);
    if (Number.isNaN(y)) return undefined;
    return y <= 2000 ? 2001 : y;
  }, [f.acquisitionYear]);

  // 둘째 시점 라벨 접두어 — 섹션 라벨에서 " 시점" 제거("최초고시 시점"→"최초고시"). 기본 "양도".
  const t2 = transferSectionLabel ? transferSectionLabel.replace(/\s*시점$/, "") : "양도";
  // 연도 변경으로 용도번호를 옮기거나 해제했을 때의 화면 안내(사용자가 알 수 있게 — 값을 말없이 바꾸지 않는다).
  // 축(취득·양도·평가)별로 보관해 변경한 축만 갈아끼우고, 화면에는 그 칸이 안내 시점 값 그대로일 때만 보인다
  // (사용자가 다시 고르면 사라진다 — visibleUsageNotices 렌더 파생. onChange 핸들러에서만 쓴다 — useEffect 미러링 아님).
  const [usageNotices, setUsageNotices] = useState<UsageNoticeEntry[]>([]);

  // 연도 변경 시 구조 무효화 + 용도 이름 추적 가드(onChange 내 동기 처리) — 양도 전용.
  // 용도는 번호가 아니라 **이름**으로 새 연도 표에서 찾는다(번호 체계가 연도군마다 다르다 — F-19).
  // (상속·증여 valuationYear는 valuationPatchFromEventDate 단일 경로로만 도출)
  const changeYearWithGuard = (
    yearKey: "acquisitionYear" | "transferYear",
    structKey: keyof BuildingStdPriceFormState,
    usageKey: keyof BuildingStdPriceFormState,
    newYear: string,
    indexYearOverride?: number,
  ) => {
    const iy = indexYearOverride ?? parseInt(newYear, 10);
    const structOk = !Number.isNaN(iy) && listStructureOptions(iy).some((o) => o.key === f[structKey]);
    const axis = yearKey === "acquisitionYear" ? "acquisition" : "transfer";
    const carry = carryUsagesOnYearChange(
      f,
      axis,
      usageIndexYearOf(axis, f[yearKey]),
      Number.isNaN(iy) ? undefined : iy,
      axis === "acquisition" ? "취득당시 용도" : `${t2}당시 용도`,
    );
    setUsageNotices((prev) => mergeUsageNotices(prev, axis, carry.notices));
    setF((prev) => {
      const next: BuildingStdPriceFormState = {
        ...prev,
        [yearKey]: newYear,
        [structKey]: structOk ? prev[structKey] : "",
        [usageKey]: carry.singleUsageNo,
        compositeParts: carry.compositeParts,
      };
      // 취득연도 ≤2000↔≥2001 경계 교차 시 취득 공시지가 초기화 — 2001.1.1 위치지수값과
      // 취득연도 토지값은 의미가 달라 이월하면 오입력(fixedYear=2001 정정과 짝).
      if (yearKey === "acquisitionYear") {
        const oldPre2001 = parseInt(prev.acquisitionYear, 10) <= 2000;
        const newPre2001 = parseInt(newYear, 10) <= 2000;
        if (oldPre2001 !== newPre2001) next.acqLandPrice = "";
      }
      return next;
    });
  };

  // 상속·증여: eventDate → valuationYear 도출 + 구조 무효화·용도 이름 추적(가드).
  // valuationYear 단일 writer(날짜 onChange·taxType 전환 공용) — useEffect 미러링 아님.
  const valuationPatchFromEventDate = (eventDate: string, cur: BuildingStdPriceFormState) => {
    const derivedYear = deriveYearFromEventDate(eventDate);
    const iy = parseInt(derivedYear, 10);
    const structOk = !Number.isNaN(iy) && listStructureOptions(iy).some((o) => o.key === cur.valStructureKey);
    const carry = carryUsagesOnYearChange(
      cur,
      "valuation",
      usageIndexYearOf("valuation", cur.valuationYear),
      usageIndexYearOf("valuation", derivedYear),
      "건물 용도",
    );
    return {
      patch: {
        valuationYear: derivedYear,
        valStructureKey: structOk ? cur.valStructureKey : "",
        valUsageNo: carry.singleUsageNo,
        compositeParts: carry.compositeParts,
      },
      notices: carry.notices,
    };
  };
  const setEventDateDeriveYear = (v: string) => {
    const { patch, notices } = valuationPatchFromEventDate(v, f);
    setUsageNotices((prev) => mergeUsageNotices(prev, "valuation", notices));
    setF((prev) => ({ ...prev, eventDate: v, ...patch }));
  };
  // 모드 전환 시 평가시점 날짜를 비워 새 입력 강제 — 양도일↔상속·증여일 의미 혼입 방지.
  // 날짜가 비므로 valuationYear·평가 구조/용도도 초기화(구조/용도 입력은 새 일자 입력 후 활성).
  const changeTaxType = (tt: BuildingStdPriceFormState["taxType"]) => {
    setUsageNotices([]);
    setF((prev) => ({
      ...prev,
      taxType: tt,
      eventDate: "",
      acquisitionEventDate: "",
      valuationYear: "",
      valStructureKey: "",
      valUsageNo: "",
    }));
  };

  const shownUsageNotices = visibleUsageNotices(usageNotices, f);
  const phd = !!transferSectionLabel; // PHD 2시점(취득·최초고시) — 복합·공동주택 환산 토글 숨김
  const sameYear = f.taxType === "transfer" && f.acquisitionYear !== "" && f.acquisitionYear === f.transferYear;
  /** §80①1호 본문 — 취득일이 속하는 연도의 다음 연도 말일 이전 양도(연도 교차 구간) */
  const crossYearWindow =
    f.taxType === "transfer" &&
    f.acquisitionYear !== "" &&
    f.transferYear !== "" &&
    isCrossYearSameAdjustmentWindow(Number(f.acquisitionYear), Number(f.transferYear));
  /**
   * §164⑧ 환산이 적용되는 축 — 이때 양도당시 구조·용도·공시지가는 **입력이 불요**하다
   * (양도값이 취득값에서 파생되므로). 엔진·④변환·⑧검증과 **같은 leaf** 를 같은 인자로 쓴다.
   * 종전에는 아래 세 게이트가 `sameYear` 만 봐서, 연도교차 opt-in 에서는 입력이 그대로 노출된 채
   * 폐기되고 안내도 없었다(F-25).
   */
  const sec1648Active = isSec1648Applied(f);
  const valYear = f.valuationYear ? parseInt(f.valuationYear, 10) : undefined;
  // 조정률 모달용 구조지수 — 평가시점 구조 선택값에서 도출(I 지붕재료는 구조지수 100 미만만 활성). 미선택 = 0
  const valStructureIndex = useMemo(() => {
    if (valYear === undefined || Number.isNaN(valYear) || !f.valStructureKey) return 0;
    return listStructureOptions(valYear).find((o) => o.key === f.valStructureKey)?.index ?? 0;
  }, [valYear, f.valStructureKey]);
  const apartmentConv = f.taxType === "transfer" && f.apartmentConversionMode;
  const composite = f.compositeMode && !isMech && !apartmentConv;
  // 단일 시점 모드 — 모달 applyTimePoint가 폼 상태로 주입. 그 시점 입력만 노출한다.
  // ⚠️ §164⑧ 환산 대상이면 양도값이 취득값에서 파생되므로 2시점 입력을 모두 되살린다.
  //    엔진·④변환·⑧검증과 **같은 술어**(`isSec1648Applied`)를 쓴다 —
  //    종전에는 여기만 「연도 동일」이라 연도교차 opt-in 시 취득당시 입력이 숨겨진 채
  //    §164⑧ 값이 조용히 버려졌다(엔진만 고치면 「취득시: 구조 미선택」 dead-end가 된다).
  const singleActive =
    !!f.singleTimePoint &&
    !isSec1648Applied(f) &&
    !isMech &&
    !apartmentConv &&
    // ⚠️ 복합구조도 별도 반환 경로라 단일시점을 지원하지 않는다 — `apartmentConv` 와 대칭이어야 한다.
    //    종전에는 이것이 빠져 있어, compositeMode 가 stale 로 남으면 토글도 입력도 사라진 채
    //    validate 만 부분 입력을 요구해 세션 내 해소가 불가능했다(F-24).
    //    계획서 C7·C8 은 두 모드 모두 「켜지면 2시점 섹션 복원」으로 결정했는데 C8 만 이행돼 있었다.
    !composite;
  // ⑧ 의 취득일↔연도 일치 차단(`acquisitionEventDateVisible`)과 같은 술어 — 숨은 취득일 칸으로 막지 않는다(F-30).
  const transferOnly = isSingleTransferOnlyMode(f);
  // 양도 복합 — 취득시 용도지수표 기준 연도(≤2000=2001)
  const acqUsageYear = acqIndexYear;
  /**
   * 취득연도가 실제로 2000년 이전인가 — §164⑤ 산정기준율 **안내·라벨** 조건.
   * `acqIndexYear` 는 ≤2000 을 2001 로 접는 **지수표 조회 연도**라 2001년 취득과 구별하지 못한다.
   * 엔진 경계는 `year >= 2001` 이므로 2001년 취득에는 산정기준율이 적용되지 않는데 안내만 떴다(F-36).
   * ⚠️ 2001~2002 취득의 조회연도 고정(fixedYear=2001)은 계획서 처방이므로 그대로 둔다 —
   *    여기서 바꾸는 것은 표시 조건뿐이다.
   */
  const acqYearIsPre2001 =
    f.acquisitionYear !== "" && Number(f.acquisitionYear) <= 2000;
  // 연면적 입력 불요: 복합구조(부분별)·공동주택 환산(자체 연면적)·상위 폼이 단일 입력 자리인 호출부
  const hideFloorArea = composite || apartmentConv || !!hideFloorAreaInput;
  // 건물 기본 면적 표시 조건 — 둘 다 보일 때만 한 행에 배치
  const showFloorArea = !isMech && !hideFloorArea;
  // 다필지 토글은 상증 섹션에만 있다 — 양도로 바꾼 뒤 남은 landParcelMode 로 면적 칸이 사라지면 끌 곳이 없다(F-35).
  const showLandArea = !isMech && !apartmentConv && !(f.taxType === "inheritance_gift" && f.landParcelMode);
  /**
   * 상위 폼 연면적이 비어 온 경우의 안내 — 칸만 숨기면 연면적 0으로 조용히 오산된다.
   * 복합·공동주택 환산은 자체 연면적 경로라 대상이 아니다(종전 동작 유지).
   */
  const showFloorAreaSourceNotice =
    !!hideFloorAreaInput &&
    !isMech &&
    !composite &&
    !apartmentConv &&
    !(parseFloat(f.floorArea.replace(/,/g, "")) > 0);

  const handleCalc = () => {
    const err = validateBuildingStdPriceForm(f);
    if (err) {
      onResult(null, 0, err, null, 0, f);
      return;
    }
    try {
      const result = calcBuildingStandardPrice(toEngineInput(f));
      const report = buildNtsReportModel(buildNtsReportContext(f), result);
      onResult(
        result,
        parseFloat(f.floorArea.replace(/,/g, "")) || 0,
        null,
        report,
        computeValuationLandTotal(f),
        f,
      );
    } catch (e) {
      onResult(null, 0, e instanceof Error ? e.message : "계산 오류", null, 0, f);
    }
  };

  return (
    <div className="space-y-3">
      {/* 세목 — 호출 세목이 고정된 경우(lockedTaxType) 라디오 숨김(오선택 방지) */}
      {!lockedTaxType && (
        <RadioCardGroup
          name="taxType"
          tone="sky"
          layout="inline"
          value={f.taxType}
          onChange={(v) => changeTaxType(v as BuildingStdPriceFormState["taxType"])}
          options={[
            { value: "transfer", label: "양도(취득·양도 2시점)" },
            { value: "inheritance_gift", label: "상속·증여(1시점)" },
          ]}
        />
      )}

      {/* 기계식주차 토글 */}
      <ToggleCard
        checked={isMech}
        onCheckedChange={(v) => set("isMechanicalParking", v)}
        title="기계식주차전용빌딩"
        tone="violet"
        variant="card"
        description="해당 연도 고시 단가 × 경과연수별 잔가율(고시 내용연수) × 주차대수로 산정(구조·용도·위치지수·조정률 미적용). 단가·내용연수는 연도별로 다릅니다(예: 2025년 6,000,000원·30년 / 2001년 5,000,000원·20년)."
      >
        <FieldCard label="주차대수" hint="기계식 주차대수">
          <DecimalInput value={f.parkingLotCount} onChange={(v) => set("parkingLotCount", v)} unit="대" placeholder="기계식 주차대수" />
        </FieldCard>
      </ToggleCard>

      {/* 소재지 — 개별공시지가 자동조회용(건물 단위 1회 입력). 기계식주차는 토지가액 미사용 → 숨김 */}
      {!isMech && (
        <div className="space-y-1.5 rounded-lg border border-rose-200 bg-rose-50/40 p-3 dark:bg-rose-950/40">
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-200 text-micro font-bold text-rose-800">
              ＠
            </span>
            <span className="text-sm font-semibold text-rose-700 dark:text-rose-300">소재지 (공시지가 조회용)</span>
          </div>
          <p className="text-caption text-rose-700 dark:text-rose-400/90">
            주소를 입력하면 아래 ㎡당 개별공시지가를 연도별로 자동 조회할 수 있습니다. 미입력 시 직접 입력하세요.
          </p>
          <AddressSearch
            value={
              {
                road: f.addressRoad,
                jibun: f.addressJibun,
                building: f.buildingName,
                detail: f.addressDetail,
                lng: f.longitude,
                lat: f.latitude,
                pnu: f.pnu,
                // 동·호를 함께 넘긴다 — 빠지면 상세주소 입력이 `buildAddressPatch`의 `v.dong ?? ""`로 동·호를 지워
                //   건축물대장 조회가 동 전체 연면적을 채웠다(계획서 address-dongho-other-calcs-and-multi-gate.plan.md R1)
                dong: f.unitDong || undefined,
                ho: f.unitHo || undefined,
              } satisfies AddressValue
            }
            onChange={(v) => setF((prev) => ({ ...prev, ...buildAddressPatch(v) }))}
          />
          <BuildingRegisterLookupField
            pnu={f.pnu}
            year={f.taxType === "transfer" ? f.transferYear : f.valuationYear}
            taxType={f.taxType}
            disabled={composite || isMech || apartmentConv}
            isCollectiveUnit={!!f.unitDong || !!f.unitHo}
            dong={f.unitDong}
            ho={f.unitHo}
            currentFloorArea={f.floorArea}
            onAutoFill={(patch) => setF((prev) => ({ ...prev, ...patch }))}
          />
          {(!!f.unitDong || !!f.unitHo) && (
            <p className="text-caption text-rose-700 dark:text-rose-400/90">
              집합건물 세대는 건축물대장 조회 시 전유+공용 연면적이 건물 연면적으로 자동 입력됩니다(국세청 「건물 기준시가
              계산방법 고시」상 건물면적 기준). 조회되지 않으면 전유+공용 연면적을 직접 입력하세요.
            </p>
          )}
        </div>
      )}

      {/* ① 건물 기본 */}
      <SectionCard num={1} title="건물 기본" tone="sky">
        <ReferenceSiteLinks sites={[REFERENCE_SITES.buildingRegister]} />
        {/* 신축연도 + 보이는 면적 칸을 한 행에 — 복합구조는 연면적이 숨어 2열이 된다. */}
        <div
          className={
            showFloorArea && showLandArea
              ? "grid grid-cols-1 sm:grid-cols-3 gap-2"
              : showFloorArea || showLandArea
                ? "grid grid-cols-1 sm:grid-cols-2 gap-2"
                : "grid gap-2"
          }
        >
          <FieldCard label="신축연도" hint="준공·사용승인 연도" className="grid sm:grid-cols-[88px_1fr]">
            <DecimalInput value={f.builtYear} onChange={(v) => set("builtYear", v)} placeholder="신축연도 (4자리)" thousandSeparator={false} />
          </FieldCard>
          {showFloorArea && (
            <FieldCard label="건물 연면적" className="grid sm:grid-cols-[88px_1fr]">
              <DecimalInput value={f.floorArea} onChange={(v) => set("floorArea", v)} unit="㎡" placeholder="건물 연면적" />
            </FieldCard>
          )}
          {showLandArea && (
            <FieldCard label="토지 면적" className="grid sm:grid-cols-[88px_1fr]">
              <DecimalInput value={f.landAreaM2} onChange={(v) => set("landAreaM2", v)} unit="㎡" placeholder="부속토지 면적" />
            </FieldCard>
          )}
        </div>
        {showFloorAreaSourceNotice && (
          <p className="rounded-md bg-amber-100/60 px-2.5 py-1.5 text-caption text-amber-800 dark:text-amber-200 dark:bg-amber-900/40">
            건물 연면적이 비어 있습니다 — ① 기본정보 「면적·규모」에서 입력하면 이 계산기에 자동 반영됩니다.
          </p>
        )}
        {!isMech && (
          <div className="grid grid-cols-2 gap-2">
            <FieldCard label="지상 층수" hint="계산서 표기용(선택)" className="grid sm:grid-cols-[88px_1fr]">
              <DecimalInput value={f.floorsAbove} onChange={(v) => set("floorsAbove", v)} unit="층" thousandSeparator={false} />
            </FieldCard>
            <FieldCard label="지하 층수" hint="계산서 표기용(선택)" className="grid sm:grid-cols-[88px_1fr]">
              <DecimalInput value={f.floorsBelow} onChange={(v) => set("floorsBelow", v)} unit="층" thousandSeparator={false} />
            </FieldCard>
          </div>
        )}
        {f.taxType === "inheritance_gift" && (
          <FieldCard label="리모델링·대수선 연도" hint="입력 시 잔가율을 리모델링 연도 기준 적용(선택)">
            <DecimalInput value={f.remodelYear} onChange={(v) => set("remodelYear", v)} placeholder="해당없음" thousandSeparator={false} />
          </FieldCard>
        )}
      </SectionCard>

      {/* 양도 분기(2시점) — 800줄 정책 분리 */}
      {f.taxType === "transfer" && (
        <BuildingStdTransferSections
          f={f}
          set={set}
          acqIndexYear={acqIndexYear}
          acqUsageYear={acqUsageYear}
          acqYearIsPre2001={acqYearIsPre2001}
          acqYearOpts={acqYearOpts}
          apartmentConv={apartmentConv}
          changeYearWithGuard={changeYearWithGuard}
          composite={composite}
          crossYearWindow={crossYearWindow}
          hideApartmentConversion={hideApartmentConversion}
          isMech={isMech}
          jibun={jibun}
          landArea={landArea}
          landRefDate={landRefDate}
          landRefFromEvent={landRefFromEvent}
          phd={phd}
          sameYear={sameYear}
          sec1648Active={sec1648Active}
          singleActive={singleActive}
          t2={t2}
          transferOnly={transferOnly}
          transferSectionLabel={transferSectionLabel}
          yearOpts={yearOpts}
        />
      )}

      {/* 상증 분기(1시점) — 800줄 정책 분리 */}
      {f.taxType === "inheritance_gift" && (
        <BuildingStdValuationSections
          f={f}
          set={set}
          onEventDateChange={setEventDateDeriveYear}
          isMech={isMech}
          composite={composite}
          valYear={valYear}
          valStructureIndex={valStructureIndex}
          jibun={jibun}
          landArea={landArea}
          landRefFromEvent={landRefFromEvent}
          onOpenAdjustment={() => setAdjOpen(true)}
        />
      )}

      {shownUsageNotices.length > 0 && (
        <ToneCard tone="amber" bodyClassName="space-y-1">
          <div data-testid="bsp-usage-carry-notice" className="space-y-1 text-xs text-amber-800 dark:text-amber-200">
            {shownUsageNotices.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </div>
        </ToneCard>
      )}

      <Button className="w-full" onClick={handleCalc}>
        기준시가 계산하기
      </Button>

      <AdjustmentRateModal
        open={adjOpen}
        onOpenChange={setAdjOpen}
        structureIndex={valStructureIndex}
        structureKey={f.valStructureKey}
        floorArea={parseFloat(f.floorArea.replace(/,/g, "")) || 0}
        isResidential={f.isResidentialUse}
        isApartment={f.isApartmentUse}
        usageYear={valYear}
        usageNo={Number(f.valUsageNo) || undefined}
        initial={f.adjustmentFeatures}
        onApply={(features, res, apt) => {
          set("adjustmentFeatures", features);
          set("isResidentialUse", res);
          set("isApartmentUse", apt);
        }}
      />
    </div>
  );
}
