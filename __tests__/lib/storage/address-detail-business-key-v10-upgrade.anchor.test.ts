/**
 * Dexie v9 → v10 업그레이드 배선 — 상세주소만 적힌 물건의 businessKey가 새 규칙으로 재계산된다.
 * 재계산하지 않으면 기존 이력이 새 키와 맞지 않아 다시 저장할 때 한 건이 더 생긴다.
 * 계획서: docs/00-pm/commercial-yongdu-findings-fix.plan.md §3
 */
import "fake-indexeddb/auto";
import Dexie from "dexie";
import { describe, it, expect } from "vitest";

const STORES = {
  userProfile: "id, updatedAt",
  calculations:
    "id, userId, taxType, createdAt, [userId+createdAt], [userId+taxType+createdAt], [userId+linkedCalculationId], [userId+clientId+createdAt]",
  clients: "id, userId, name, lastUsedAt, [userId+name], [userId+createdAt], [userId+lastUsedAt]",
  reverseGeocodeCache: "id, expiresAt",
  rtmsSalesCache: "id, expiresAt",
};
const JIBUN = "서울특별시 동대문구 용두동 26-14";

describe("db v10 — businessKey 재계산 배선", () => {
  it("상세주소만 있는 record는 새 키로, 동·호가 있거나 상세주소가 없는 record는 그대로", async () => {
    const legacy = new Dexie("KoreanTaxCalcLocal");
    legacy.version(9).stores(STORES);
    await legacy.open();
    const row = (id: string, businessKey: string, asset: Record<string, string>) => ({
      id,
      userId: "u",
      taxType: "transfer",
      createdAt: "2026-12-01T00:00:00.000Z",
      businessKey,
      inputData: { assets: [{ addressJibun: JIBUN, ...asset }], transferDate: "2026-02-16" },
    });
    await legacy.table("calculations").bulkAdd([
      row("detail", `addr:${JIBUN}|2026.02.16`, { addressDetail: "1층 12호" }),
      row("unit", `addr:${JIBUN} 101동 501호|2026.02.16`, { addressDetail: "101동 501", addressDong: "101동", addressHo: "501" }),
      row("bare", `addr:${JIBUN}|2026.02.16`, { addressDetail: "" }),
    ]);
    legacy.close();

    const { db } = await import("@/lib/storage/db");
    await db.open();
    const keyOf = async (id: string) => (await db.calculations.get(id))?.businessKey;
    expect(db.verno).toBe(10);
    expect(await keyOf("detail")).toBe(`addr:${JIBUN} 1층 12호|2026.02.16`);
    expect(await keyOf("unit")).toBe(`addr:${JIBUN} 101동 501호|2026.02.16`);
    expect(await keyOf("bare")).toBe(`addr:${JIBUN}|2026.02.16`);
    expect(await db.calculations.count()).toBe(3);
    db.close();
  });
});
