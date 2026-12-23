/** 이력 재계산 안내 — 목록 카드·드로어·다건 편입·합산 선택 모달의 표시 배선과, 저장 경로가 계산 기준 표지를 보존하는지. */
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { HistoryClient } from "@/app/history/HistoryClient";
import { HistoryAggregateSelectModal } from "@/components/calc/transfer/HistoryAggregateSelectModal";
import { MultiTransferHistoryLoadModal } from "@/components/calc/transfer/MultiTransferHistoryLoadModal";
import { HistoryDetailDrawer } from "@/components/history/HistoryDetailDrawer";
import { LAW_REVISION_STALE_BADGE } from "@/lib/calc/law-revision-stale";
import { LAW_REVISION_STALE_NOTICE } from "@/lib/calc/law-revision-stale";
import { CURRENT_LAW_REVISION_LEVEL } from "@/lib/tax-engine/data/amendment-2027-notice";
import { calculationRepository } from "@/lib/storage";
import { resetLocalDB } from "@/lib/storage";
import { buildBackup } from "@/lib/storage/backup-export";
import { importBackup } from "@/lib/storage/backup-import";
import { validateBackup } from "@/lib/storage/backup-validate";
import type { CalculationRecord } from "@/lib/storage/types";

const save = async (address: string, stamp: object): Promise<CalculationRecord> => {
  const { id } = await calculationRepository.saveOrUpdateByBusinessKey({
    taxType: "transfer",
    title: `양도소득세 — ${address}`,
    inputData: { transferDate: "2027-06-01", assets: address ? [{ addressRoad: address }] : [] },
    resultData: { mode: "single", result: { isExempt: false, isSurchargeSuspended: false, determinedTax: 1_000_000, totalTax: 1_100_000 }, ...stamp },
    taxLawVersion: "2027-06-01",
    linkedCalculationId: null,
    clientId: null,
  });
  return (await calculationRepository.get(id))!;
};

let old: CalculationRecord;
let stamped: CalculationRecord;
beforeEach(async () => {
  await resetLocalDB();
  old = await save("옛 결과", {});
  stamped = await save("새 결과", { lawRevisionLevel: CURRENT_LAW_REVISION_LEVEL });
});
afterEach(cleanup);

describe("표시", () => {
  it("이력 목록 — 표지 없는 2027년 양도 카드에만 배지가 붙는다", async () => {
    render(<HistoryClient />);
    expect((await screen.findByTestId(`law-revision-stale-${old.id}`)).textContent).toBe(LAW_REVISION_STALE_BADGE);
    expect(screen.getByTestId(`resume-${stamped.id}`)).toBeTruthy(); // 새 결과 카드도 그려졌다
    expect(screen.queryByTestId(`law-revision-stale-${stamped.id}`)).toBeNull();
  });

  it("상세 드로어 — 수정신고·경정청구 버튼과 함께 설명이 뜬다", () => {
    const drawer = (r: CalculationRecord) =>
      render(<HistoryDetailDrawer record={r} taxTypeLabel="양도소득세" onClose={() => {}} onDelete={async () => {}} onTitleUpdate={async () => {}} />);
    drawer(old);
    expect(screen.getByTestId("drawer-law-revision-stale").textContent).toContain(LAW_REVISION_STALE_NOTICE);
    expect(screen.getByTestId("drawer-amend")).toBeTruthy();
    cleanup();
    drawer(stamped);
    expect(screen.getByTestId("drawer-amend")).toBeTruthy();
    expect(screen.queryByTestId("drawer-law-revision-stale")).toBeNull();
  });

  it("다건 편입 모달", async () => {
    render(
      <MultiTransferHistoryLoadModal open onOpenChange={() => {}} taxYear={2027} activeClientId={null} existingSourceIds={new Set()} onSelectSingle={() => {}} onSelectMulti={() => {}} />,
    );
    expect(within(await screen.findByTestId(`load-record-${old.id}`)).queryByText(LAW_REVISION_STALE_BADGE)).not.toBeNull();
    expect(within(screen.getByTestId(`load-record-${stamped.id}`)).queryByText(LAW_REVISION_STALE_BADGE)).toBeNull();
  });

  it("합산 선택 모달", async () => {
    render(<HistoryAggregateSelectModal open onOpenChange={() => {}} base={old} />);
    expect(within(await screen.findByTestId(`aggregate-record-${old.id}`)).queryByText(LAW_REVISION_STALE_BADGE)).not.toBeNull();
    expect(within(screen.getByTestId(`aggregate-record-${stamped.id}`)).queryByText(LAW_REVISION_STALE_BADGE)).toBeNull();
  });
});

describe("저장 경로 — 표지 보존과 dedup", () => {
  it("저장 → 백업 → 검증 → 가져오기를 지나도 표지가 남는다", async () => {
    expect(stamped.resultData.lawRevisionLevel).toBe(CURRENT_LAW_REVISION_LEVEL);
    const parsed = validateBackup(JSON.parse(JSON.stringify(await buildBackup())));
    if (!parsed.ok) throw new Error(parsed.error);
    await importBackup(parsed.data, "overwrite");
    expect((await calculationRepository.get(stamped.id))!.resultData.lawRevisionLevel).toBe(CURRENT_LAW_REVISION_LEVEL);
    expect((await calculationRepository.get(old.id))!.resultData.lawRevisionLevel).toBeUndefined();
  });

  it("주소가 있으면 재계산이 같은 이력을 갱신하고, 없으면(내용 해시) 옛 이력 옆에 새 이력이 생긴다", async () => {
    expect((await save("옛 결과", { lawRevisionLevel: CURRENT_LAW_REVISION_LEVEL })).id).toBe(old.id);
    const noAddress = await save("", {});
    expect((await save("", { lawRevisionLevel: CURRENT_LAW_REVISION_LEVEL })).id).not.toBe(noAddress.id);
  });
});
