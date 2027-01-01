/**
 * 내용이 같아 기존 이력을 재사용할 때도 저장된 입력·결과를 새 값으로 바꾼다 (2027-01-01 #25).
 *
 * contentHash 는 `…Id` 값을 등장 순서 토큰으로 바꿔 계산하므로, 앞 회차 출처 번호만 달라진 저장은 같은 내용으로
 * 판정된다. 그때 제목·시각만 갱신하면 저장된 입력은 옛 출처를 계속 가리켜, 다시 계산해 저장해도 안내가 사라지지 않았다.
 * 사용자가 붙인 제목과 생성일은 지킨다.
 */
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { createCalculationRepository, resetLocalDB } from "@/lib/storage";
import { generateTitle } from "@/lib/storage/title-generator";
import type { LocalTaxType } from "@/lib/storage/types";

const UID = "user-content-reuse";
const NOW = "2026-05-21T00:00:00.000Z";

function rec(
  taxType: LocalTaxType,
  inputData: Record<string, unknown>,
  resultData: Record<string, unknown> = {},
) {
  return {
    taxType,
    title: generateTitle(taxType, inputData, NOW),
    inputData,
    resultData,
    taxLawVersion: "2026-05-21",
    linkedCalculationId: null,
    clientId: null,
  };
}

const giftInput = (source: string, giftId = "gift-1700000000000") => ({
  giftDate: "2026-05-21",
  priorGiftsWithin10Years: [{ id: giftId, sourceCalculationId: source, giftAmount: 100_000_000 }],
});
const giftResult = (giftId = "gift-1700000000000") => ({
  finalTax: 100,
  rows: [{ giftId, tax: 100 }],
});

describe("내용이 같은 재저장 — 입력·결과 갱신", () => {
  beforeEach(async () => {
    await resetLocalDB();
  });

  it("증여세: 앞 회차 출처만 A→B 로 바뀌어도 저장된 출처는 B (이력 1건 · id·생성일 유지)", async () => {
    const repo = createCalculationRepository(UID);
    const first = await repo.saveOrUpdateByBusinessKey(rec("gift", giftInput("rec-A"), giftResult()));
    const before = await repo.get(first.id);
    await new Promise((r) => setTimeout(r, 5));
    const second = await repo.saveOrUpdateByBusinessKey(rec("gift", giftInput("rec-B"), giftResult()));

    expect(second).toEqual({ id: first.id, created: false });
    expect(await repo.count()).toBe(1);
    const after = await repo.get(first.id);
    expect(after!.inputData).toEqual(giftInput("rec-B"));
    expect(after!.createdAt).toBe(before!.createdAt);
    expect(after!.contentHash).toBe(before!.contentHash);
  });

  it("입력과 결과는 함께 바뀐다 — 행 id 로 이어진 결과 echo 가 어긋나지 않는다", async () => {
    const repo = createCalculationRepository(UID);
    const a = "gift-1700000000000";
    const b = "gift-1800000000000";
    const { id } = await repo.saveOrUpdateByContent(rec("gift", giftInput("rec-A", a), giftResult(a)));
    const r2 = await repo.saveOrUpdateByContent(rec("gift", giftInput("rec-A", b), giftResult(b)));
    expect(r2.created).toBe(false);
    const after = await repo.get(id);
    expect(after!.inputData).toEqual(giftInput("rec-A", b));
    expect(after!.resultData).toEqual(giftResult(b));
  });

  it("임시저장(결과 없음)도 같은 입력이면 저장된 입력을 새 값으로 바꾼다", async () => {
    const repo = createCalculationRepository(UID);
    const first = await repo.saveOrUpdateByBusinessKey(rec("gift", giftInput("rec-A")));
    const second = await repo.saveOrUpdateByBusinessKey(rec("gift", giftInput("rec-B")));
    expect(second).toEqual({ id: first.id, created: false });
    const after = await repo.get(first.id);
    expect(after!.inputData).toEqual(giftInput("rec-B"));
    expect(after!.resultData).toEqual({});
  });

  it.each<[string, LocalTaxType, Record<string, unknown>]>([
    ["내용 해시로 찾는 세목(증여세)", "gift", giftInput("rec-A")],
    ["업무 키로 찾는 세목(상속세)", "inheritance", { decedentName: "김", deathDate: "2026-05-01" }],
    ["업무 키로 찾는 세목(재산세)", "property", { jibun: "강남 1-1" }],
  ])("사용자가 붙인 제목은 같은 내용으로 다시 저장해도 남는다 — %s", async (_n, taxType, input) => {
    const repo = createCalculationRepository(UID);
    const { id } = await repo.saveOrUpdateByBusinessKey(rec(taxType, input, { tax: 1 }));
    await repo.update(id, { title: "큰아들 1차 증여 검토본" });
    await repo.saveOrUpdateByBusinessKey(rec(taxType, input, { tax: 1 }));
    expect((await repo.get(id))!.title).toBe("큰아들 1차 증여 검토본");
  });

  it("임시저장에 붙인 제목도 남는다", async () => {
    const repo = createCalculationRepository(UID);
    const { id } = await repo.saveDraftByContent(rec("gift", giftInput("rec-A")));
    await repo.update(id, { title: "작업 중" });
    await repo.saveDraftByContent(rec("gift", giftInput("rec-B")));
    expect((await repo.get(id))!.title).toBe("작업 중");
  });

  it("자동으로 지은 제목은 종전처럼 새 제목으로 바뀐다", async () => {
    const repo = createCalculationRepository(UID);
    const input = giftInput("rec-A");
    const today = new Date().toISOString();
    const auto = { ...rec("gift", input, { tax: 1 }), title: generateTitle("gift", input, today) };
    const { id } = await repo.saveOrUpdateByContent(auto);
    await repo.saveOrUpdateByContent({ ...auto, title: generateTitle("gift", input, "2031-01-02T00:00:00.000Z") });
    expect((await repo.get(id))!.title).toContain("2031");
  });
});
