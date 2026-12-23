/**
 * 건물 기준시가 리뷰 2026-11 묶음 D(스냅샷 소속·PDF) Pre-Do anchor — 순수 함수·서버 PDF 경로.
 * 리뷰 문서: docs/00-pm/building-std-price-review-2026-11.plan.md (G-7 · G-8 · F-22 · F-27)
 *
 * 표시 전용 결함이다 — 세액·기준시가 금액은 어느 케이스에서도 바뀌지 않는다.
 *
 *  · G-7  D2-4 건물 파트 §164⑦ 2시점 일괄(`bsp-{id}-d24-{acq|first}`)이 소속 판정에서 빠져
 *         결과 탭·이력·서버 PDF 어디에도 계산서가 남지 않았다.
 *  · G-8  일반건물 3시점 일괄의 최초공시 계산서(`-gb-first`)가 「상속」 맥락으로 남았다.
 *  · F-22 서버 PDF가 감면·재개발 PHD 환산 키의 최초공시일 계산서를 「양도당시」로, 취득시 뒤에 인쇄했다.
 *  · F-27 증여세 부담부증여 §164⑥ 취득시 계산기 키(`bsp-estate-{id}-c164-acq`)가 소속 판정에서 빠졌다.
 *
 * 역호환: 키 **형식은 바꾸지 않는다**(인식만 넓힌다). 이력(IndexedDB `input_data.buildingStdSnapshots`)에
 * 이미 저장된 키는 같은 id로 환원돼야 한다 — 아래 「역호환」 describe가 고정한다.
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  idOfSnapshotKey,
  phdTimepointLabel,
  snapshotKeyTimepoint,
} from "@/lib/calc/building-std-snapshot-keys";
import { buildBuildingStdReportsFromInput } from "@/lib/calc/building-std-pdf-data";
import { phdBatchToSnapshots } from "@/lib/calc/phd-batch-snapshots";
import { initialBuildingStdPriceForm } from "@/lib/calc/building-std-price-form";
import type { BuildingStdPriceFormState } from "@/lib/calc/building-std-price-form";
import { useBuildingStdSnapshotStore } from "@/lib/stores/building-std-snapshot-store";
import { extractRelevantBuildingStdSnapshots } from "@/lib/storage/use-auto-save-calculation";

const tp = (usageNo: number) => ({ structureKey: "rc", usageNo });

/** D2-4 카드가 만드는 2시점 배치 입력 — 취득 ≤2000(산정기준율 transfer 스냅샷) + 최초공시 2005(valuation). */
const D24_INPUT = {
  building: {
    builtYear: 1985,
    parts: [{ floorArea: 100, category: "housing" as const, acquisition: tp(2), firstDisclosure: tp(2), transfer: tp(2) }],
  },
  acquisition: { year: 1999, landPricePerM2: 1_000_000 },
  firstDisclosure: { year: 2005, landPricePerM2: 1_200_000 },
};

/** 일반건물 3시점 일괄(gbHasFirstDisclosure) — 3시점 모두 ≥2001 이라 valuation 재구성 스냅샷. */
const GB_INPUT = {
  building: {
    builtYear: 2003,
    parts: [
      { floorArea: 100, category: "housing" as const, acquisition: tp(1), firstDisclosure: tp(1), transfer: tp(1) },
    ],
  },
  acquisition: { year: 2004, landPricePerM2: 1_000_000 },
  firstDisclosure: { year: 2005, landPricePerM2: 1_200_000 },
  transfer: { year: 2025, landPricePerM2: 3_000_000 },
};

/** PHD 환산 통합 모달(취득시 + 최초공시시 2시점) — 엔진상 「양도」 인스턴스가 최초공시일 시점이다. */
const PHD_CONV_SNAP: BuildingStdPriceFormState = {
  ...initialBuildingStdPriceForm,
  taxType: "transfer",
  builtYear: "1997",
  floorArea: "100",
  landAreaM2: "100",
  acquisitionYear: "1997",
  transferYear: "2006",
  acqStructureKey: "rc",
  acqUsageNo: "1",
  acqLandPrice: "1200000",
  transStructureKey: "rc",
  transUsageNo: "1",
  transLandPrice: "2000000",
};

beforeEach(() => {
  useBuildingStdSnapshotStore.setState({ snapshots: {} });
});

describe("재개발 전기 건물 기준시가(`-redev-prior-acq`) — 서버 PDF", () => {
  it("취득 시점 한 장만, 제목은 «전기 … (2004년)»이고 취득당시(2001 이후) 칸에 표시한다", () => {
    const reports = buildBuildingStdReportsFromInput({
      buildingStdSnapshots: {
        "bsp-a1-redev-prior-acq": { ...PHD_CONV_SNAP, acquisitionYear: "2004", singleTimePoint: "acquisition" },
      },
    });
    const instances = reports.flatMap((r) => r.instances);
    expect(instances).toHaveLength(1);
    expect(instances[0].timepointLabel).toBe("전기 (2004년) · 재개발 환산 §164⑧ 준용");
    expect(instances[0].markCell).toBe("acq2001");
  });
  it("일반 주택(`-phd-prior-acq`)도 같다", () => {
    const reports = buildBuildingStdReportsFromInput({
      buildingStdSnapshots: { "bsp-a1-phd-prior-acq": { ...PHD_CONV_SNAP, acquisitionYear: "2004", singleTimePoint: "acquisition" } },
    });
    const instances = reports.flatMap((r) => r.instances);
    expect(instances).toHaveLength(1);
    expect(instances[0].timepointLabel).toBe("전기 (2004년) · 3-시점 환산 §164⑧ 준용");
    expect(instances[0].markCell).toBe("acq2001");
  });
});

describe("G-7 · `-d24` 접두 — 소속·시점 판정", () => {
  it("idOfSnapshotKey가 자산 id로 환원한다", () => {
    expect(idOfSnapshotKey("bsp-asset-x-d24-acq")).toBe("asset-x");
    expect(idOfSnapshotKey("bsp-asset-x-d24-first")).toBe("asset-x");
  });

  it("배치 시점 라벨이 붙는다(취득시·최초공시일) — 없으면 valuation 스냅샷이 상속 계산서로 나간다", () => {
    expect(phdTimepointLabel("bsp-asset-x-d24-acq")?.timepoint).toBe("취득시");
    expect(phdTimepointLabel("bsp-asset-x-d24-first")?.timepoint).toBe("최초공시일");
  });

  it("취득 ≤2000 transfer 스냅샷의 양도 dummy(2001) 인스턴스를 거른다 — 시점 필터 대상", () => {
    expect(snapshotKeyTimepoint("bsp-asset-x-d24-acq")).toBe("acquisition");
    // F-30 금지: first 를 취득으로 매핑하지 않는다
    expect(snapshotKeyTimepoint("bsp-asset-x-d24-first")).toBeNull();
  });

  it("이력 동봉 — 배치가 만든 2키가 모두 추출된다", () => {
    const snaps = phdBatchToSnapshots(D24_INPUT, "bsp-asset-x-d24");
    expect(Object.keys(snaps).sort()).toEqual(["bsp-asset-x-d24-acq", "bsp-asset-x-d24-first"]);
    useBuildingStdSnapshotStore.setState({ snapshots: snaps });
    const out = extractRelevantBuildingStdSnapshots({ assets: [{ assetId: "asset-x" }] });
    expect(Object.keys(out ?? {}).sort()).toEqual(["bsp-asset-x-d24-acq", "bsp-asset-x-d24-first"]);
  });

  it("서버 PDF — 상속 맥락이 아니고, 취득 dummy 양도 장이 섞이지 않는다", () => {
    const models = buildBuildingStdReportsFromInput({
      buildingStdSnapshots: phdBatchToSnapshots(D24_INPUT, "bsp-asset-x-d24"),
    });
    const insts = models.flatMap((m) => m.instances);
    expect(insts).toHaveLength(2);
    expect(insts.map((i) => i.markCell)).toEqual(["acq2000", "acq2001"]);
    expect(insts.map((i) => i.timepointLabel)).toEqual(["취득시 · 주택분", "최초공시일 · 주택분"]);
  });
});

describe("상가 `-cb-first` — PDF 부제가 최초고시 연도를 잃지 않는다(고정 꼬리표 「(2005)」 제거 뒤)", () => {
  it("부제 = 「최초고시 (스냅샷 연도년) · 건물」 · `-cb-acq` 장은 시점 라벨을 덧씌우지 않는다(종전대로)", () => {
    const base = phdBatchToSnapshots(D24_INPUT, "bsp-asset-x-d24");
    const snaps = {
      "bsp-asset-x-cb-acq": base["bsp-asset-x-d24-acq"],
      "bsp-asset-x-cb-first": base["bsp-asset-x-d24-first"],
    };
    const yr = snaps["bsp-asset-x-cb-first"].valuationYear;
    expect(yr).toBeTruthy();
    const insts = buildBuildingStdReportsFromInput({ buildingStdSnapshots: snaps }).flatMap((m) => m.instances);
    expect(insts.map((i) => i.timepointLabel)).toEqual([undefined, `최초고시 (${yr}년) · 건물`]);
  });
});

describe("G-8 · `-gb-first` — 일반건물 최초공시 계산서의 양도 맥락", () => {
  it("phdTimepointLabel이 최초공시일로 인식한다 · 1시점 모달과 공유하는 -gb-acq/-gb-transfer는 null 유지", () => {
    expect(phdTimepointLabel("bsp-a-gb-first")?.timepoint).toBe("최초공시일");
    expect(phdTimepointLabel("bsp-a-gb-acq")).toBeNull();
    expect(phdTimepointLabel("bsp-a-gb-transfer")).toBeNull();
    expect(phdTimepointLabel("bsp-a-gb-ext-acq")).toBeNull();
    // F-30 금지 유지
    expect(snapshotKeyTimepoint("bsp-a-gb-first")).toBeNull();
  });

  it("서버 PDF — 3장 모두 상속이 아니고, 최초공시 장이 취득 장과 구별된다", () => {
    const models = buildBuildingStdReportsFromInput({
      buildingStdSnapshots: phdBatchToSnapshots(GB_INPUT, "bsp-asset-x-gb"),
    });
    const insts = models.flatMap((m) => m.instances);
    expect(insts.map((i) => i.markCell)).toEqual(["acq2001", "acq2001", "transfer"]);
    expect(insts[1].timepointLabel).toBe("최초공시일 · 일반건물");
    // 취득·양도 장은 종전대로(부제 MARK_LABEL) — 시점 라벨을 덧씌우지 않는다
    expect(insts[0].timepointLabel).toBeUndefined();
    expect(insts[2].timepointLabel).toBeUndefined();
  });
});

describe("F-22 · 서버 PDF — 감면·재개발 PHD 환산 키를 화면과 같은 시점으로", () => {
  it.each([
    ["bsp-a1-red-phd", "감면 최초공시 전 환산 §164⑦"],
    ["bsp-a1-red993-phd", "§99의3 감면 최초공시 전 환산 §164⑦"],
    ["bsp-a1-redev-phd", "재개발 환산 §164⑦"],
  ])("%s → 취득시 → 최초공시일 순서, 「양도당시」 없음", (key, suffix) => {
    const [m] = buildBuildingStdReportsFromInput({ buildingStdSnapshots: { [key]: PHD_CONV_SNAP } });
    expect(m.instances.map((i) => [i.markCell, i.timepointLabel, i.dateLabel])).toEqual([
      ["acq2000", `취득시 (${suffix})`, "1997년"],
      ["acq2001", `최초공시일 (${suffix})`, "2006년"],
    ]);
  });
});

describe("F-27 · 증여 부담부증여 §164⑥ `-c164-acq` — 소속 판정", () => {
  it("idOfSnapshotKey가 재산 id로 환원한다", () => {
    expect(idOfSnapshotKey("bsp-estate-estate-abc123-c164-acq")).toBe("estate-abc123");
  });

  it("이력 동봉 — 증여 inputData({ estateItems })에서 추출된다", () => {
    useBuildingStdSnapshotStore.setState({
      snapshots: { "bsp-estate-e1-c164-acq": { ...PHD_CONV_SNAP, singleTimePoint: "acquisition" } },
    });
    const out = extractRelevantBuildingStdSnapshots({ estateItems: [{ id: "e1" }] });
    expect(Object.keys(out ?? {})).toEqual(["bsp-estate-e1-c164-acq"]);
  });

  it("서버 PDF — 단일시점 스냅샷이라 취득당시 1장만", () => {
    const [m] = buildBuildingStdReportsFromInput({
      buildingStdSnapshots: { "bsp-estate-e1-c164-acq": { ...PHD_CONV_SNAP, singleTimePoint: "acquisition" } },
    });
    expect(m.instances.map((i) => i.markCell)).toEqual(["acq2000"]);
  });
});

describe("역호환 — 이력에 이미 저장된 키는 종전과 같은 id로 환원된다(수정 전후 불변)", () => {
  it.each([
    ["bsp-estate-e1", "e1"],
    ["bsp-a1-phd-first", "a1"],
    ["bsp-a1-phd-acq-commercial", "a1"],
    ["bsp-a1-gb-first", "a1"],
    ["bsp-a1-gb-ext-acq", "a1"],
    ["bsp-a1-cb-first", "a1"],
    ["bsp-a1-red-phd", "a1"],
    ["bsp-a1-red993-phd", "a1"],
    ["bsp-a1-redev-phd", "a1"],
    ["bsp-a1-bggift", "a1"],
    ["bsp-a1-mx-housing-acq", "a1"],
  ])("%s → %s", (key, id) => {
    expect(idOfSnapshotKey(key)).toBe(id);
  });

  it("기존 PHD·cb 배치 라벨은 그대로다", () => {
    expect(phdTimepointLabel("bsp-a1-phd-first")).toEqual({
      timepoint: "최초공시일",
      category: "housing",
      categoryLabel: "주택분",
      order: 1,
    });
    expect(phdTimepointLabel("bsp-a1-cb-first")).toEqual({
      timepoint: "최초고시",
      category: "housing",
      categoryLabel: "건물",
      order: 1,
    });
  });
});
