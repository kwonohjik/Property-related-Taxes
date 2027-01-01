import Dexie from "dexie";
import { db } from "./db";
import { getCurrentUserId } from "./current-user";
import type { UserId } from "./constants";
import {
  type CalculationRecord,
  type LocalTaxType,
  MAX_CALCULATIONS_PER_USER,
} from "./types";
import { computeContentHash, computeInputHash } from "./content-hash";
import { extractBusinessKey } from "./business-key";
import { generateTitle } from "./title-generator";

export type CalculationSaveInput = Omit<
  CalculationRecord,
  "id" | "userId" | "createdAt" | "updatedAt" | "contentHash"
>;

export interface CalculationRepository {
  /** @deprecated `saveOrUpdateByContent` 사용 — dedup 차단을 위해 신규 코드에서 직접 호출 금지 */
  save(input: CalculationSaveInput): Promise<string>;
  /**
   * 동일 입력+결과+의뢰인 조합이면 기존 record의 입력·결과·`updatedAt`을 새 값으로 갱신 (created: false),
   * 다르면 신규 record 추가 (created: true). 해시는 `…Id` 값을 무시하므로 「같은 내용」이어도 출처 번호가 다를 수 있다.
   *
   * dedup 키: `(userId, taxType, clientId ?? null, contentHash)`
   */
  saveOrUpdateByContent(
    input: CalculationSaveInput
  ): Promise<{ id: string; created: boolean }>;

  /**
   * 세목 업무 식별 키(businessKey) 기반 dedup — 같은 대상(피상속인·물건·종목)은
   * content 변화와 무관하게 1건을 update (중간 저장 중복 방지).
   *
   * - 키 도출 가능(상속·양도·취득·재산·주식, 식별 입력됨): 같은 키+clientId record를 update.
   *   draft(빈 결과)는 기존 계산 결과를 덮어쓰지 않음(결과 보존 가드).
   * - 키 도출 불가(증여·종부세, 또는 식별 미입력): content/draft dedup으로 폴백(무회귀).
   */
  saveOrUpdateByBusinessKey(
    input: CalculationSaveInput
  ): Promise<{ id: string; created: boolean }>;

  /**
   * 신규 — draft(임시저장) 전용 (v4).
   * 동일 inputHash+clientId 조합의 draft가 있으면 갱신, 없으면 신규 추가.
   * draft 식별: `Object.keys(resultData).length === 0`.
   */
  saveDraftByContent(
    input: CalculationSaveInput
  ): Promise<{ id: string; created: boolean }>;

  /**
   * 신규 — 동일 inputHash+clientId의 draft만 일괄 삭제 (v4).
   * `Object.keys(resultData).length === 0` 필터로 final 보호.
   *
   * 자동저장(useAutoSaveCalculation) + 수동 final 저장 직전에 호출하여
   * draft→final 자동 승격을 구현.
   *
   * @returns 삭제된 draft 수
   */
  deleteDraftsByInput(
    inputData: Record<string, unknown>,
    clientId: string | null,
    taxType: LocalTaxType
  ): Promise<number>;
  list(filter?: { taxType?: LocalTaxType; clientId?: string | null }): Promise<CalculationRecord[]>;
  get(id: string): Promise<CalculationRecord | null>;
  update(
    id: string,
    patch: Partial<Omit<CalculationRecord, "id" | "userId" | "createdAt">>
  ): Promise<void>;
  remove(id: string): Promise<void>;
  clearAll(): Promise<void>;
  count(): Promise<number>;
}

/**
 * 같은 내용으로 기존 record를 다시 쓸 때의 제목 — 사용자가 이력 화면에서 붙인 제목은 지키고, 자동 제목만 새로 짓는다.
 * 자동 제목인지는 저장된 입력으로 다시 지어 대조한다(날짜가 들어가는 제목은 생성일·마지막 저장일 둘 다 본다).
 */
function titleOnReuse(existing: CalculationRecord, incoming: string): string {
  const isAuto = [existing.createdAt, existing.updatedAt].some(
    (at) => generateTitle(existing.taxType, existing.inputData, at) === existing.title
  );
  return isAuto ? incoming : existing.title;
}

/**
 * clientId의 잔여 계산이 0건이면 해당 의뢰인을 삭제 (cascade). clientId가 null이면 no-op.
 *
 * 의뢰인 생명주기를 계산 이력에 종속시키는 불변식: 계산이 참조하는 clientId는 dangling이 아니다.
 * 계획서: docs/00-pm/client-calc-cascade-delete-restore.plan.md §4-1 (결정 D1).
 *
 * count는 in-memory 필터(≤200건) — `[userId+clientId+createdAt]` 인덱스는 null 키를
 * 제외하므로 codebase 선례(list)와 동일하게 in-memory로 처리. rw 트랜잭션 내 호출 전제.
 */
async function deleteClientIfOrphaned(
  uid: UserId,
  clientId: string | null
): Promise<void> {
  if (clientId == null) return;
  const remaining = await db.calculations
    .where("userId")
    .equals(uid)
    .filter((r) => r.clientId === clientId)
    .count();
  if (remaining === 0) {
    await db.clients.delete(clientId);
  }
}

/**
 * uid를 클로저로 캡처. 모든 메서드는 uid 필터를 강제.
 *
 * 200건 상한 정책: save() 시 카운트 초과면 가장 오래된 1건 삭제 (Supabase와 동일).
 * 타 uid 레코드 보호: get/update/remove에서 userId 일치 검증 → 불일치면 무시.
 */
export function createCalculationRepository(uid: UserId): CalculationRepository {
  return {
    async save(input) {
      const now = new Date().toISOString();
      const id = crypto.randomUUID();

      await db.transaction("rw", db.calculations, async () => {
        const count = await db.calculations.where("userId").equals(uid).count();
        if (count >= MAX_CALCULATIONS_PER_USER) {
          // 가장 오래된 1건 삭제
          const oldest = await db.calculations
            .where("[userId+createdAt]")
            .between([uid, Dexie.minKey], [uid, Dexie.maxKey])
            .first();
          if (oldest) await db.calculations.delete(oldest.id);
        }
        await db.calculations.add({
          ...input,
          id,
          userId: uid,
          createdAt: now,
          updatedAt: now,
        });
      });

      return id;
    },

    async saveOrUpdateByContent(input) {
      const hash = await computeContentHash(input.inputData, input.resultData);
      const inputHash = await computeInputHash(input.inputData);

      // dedup 후보 조회 — 사용자×세목 내 (≤200건) full scan은 μs 단위
      const candidates = await db.calculations
        .where("[userId+taxType+createdAt]")
        .between(
          [uid, input.taxType, Dexie.minKey],
          [uid, input.taxType, Dexie.maxKey]
        )
        .toArray();
      const targetClientId = input.clientId ?? null;
      const existing = candidates.find(
        (r) => r.contentHash === hash && (r.clientId ?? null) === targetClientId
      );

      if (existing) {
        // 입력·결과는 한 벌로 바꾼다 — 행 id로 이어진 결과 echo가 어긋나지 않게
        await db.calculations.update(existing.id, {
          inputData: input.inputData,
          resultData: input.resultData,
          title: titleOnReuse(existing, input.title),
          taxLawVersion: input.taxLawVersion,
          linkedCalculationId: input.linkedCalculationId,
          inputHash,
          updatedAt: new Date().toISOString(),
        });
        return { id: existing.id, created: false };
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await db.transaction("rw", db.calculations, async () => {
        const count = await db.calculations.where("userId").equals(uid).count();
        if (count >= MAX_CALCULATIONS_PER_USER) {
          const oldest = await db.calculations
            .where("[userId+createdAt]")
            .between([uid, Dexie.minKey], [uid, Dexie.maxKey])
            .first();
          if (oldest) await db.calculations.delete(oldest.id);
        }
        await db.calculations.add({
          ...input,
          id,
          userId: uid,
          contentHash: hash,
          inputHash,
          createdAt: now,
          updatedAt: now,
        });
      });
      return { id, created: true };
    },

    async saveOrUpdateByBusinessKey(input) {
      const key = extractBusinessKey(input.taxType, input.inputData);

      // 키 도출 불가 → 현행 content/draft dedup으로 폴백 (무회귀)
      if (!key) {
        const hasResult =
          input.resultData && Object.keys(input.resultData).length > 0;
        if (hasResult) {
          // 폴백 final — 기존 동작 보존: draft→final 자동 승격(동일 input draft 삭제)
          await this.deleteDraftsByInput(
            input.inputData,
            input.clientId ?? null,
            input.taxType
          );
          return this.saveOrUpdateByContent(input);
        }
        return this.saveDraftByContent(input);
      }

      const candidates = await db.calculations
        .where("[userId+taxType+createdAt]")
        .between(
          [uid, input.taxType, Dexie.minKey],
          [uid, input.taxType, Dexie.maxKey]
        )
        .toArray();
      const targetClientId = input.clientId ?? null;
      // 기존 content-dedup 레코드는 businessKey undefined → 매칭 안 됨(배포 전환: 첫 저장이 canonical 키 생성)
      const existing = candidates.find(
        (r) => r.businessKey === key && (r.clientId ?? null) === targetClientId
      );

      if (existing) {
        const incoming = input.resultData ?? {};
        const hasIncoming = Object.keys(incoming).length > 0;
        // 결과 보존 가드: draft(빈 결과)는 기존 계산 결과를 덮어쓰지 않음
        const nextResult = hasIncoming ? incoming : existing.resultData;
        const contentHash = await computeContentHash(input.inputData, nextResult);
        await db.calculations.update(existing.id, {
          inputData: input.inputData,
          resultData: nextResult,
          title: contentHash === existing.contentHash ? titleOnReuse(existing, input.title) : input.title,
          taxLawVersion: input.taxLawVersion,
          linkedCalculationId: input.linkedCalculationId,
          businessKey: key,
          contentHash,
          inputHash: await computeInputHash(input.inputData),
          updatedAt: new Date().toISOString(),
        });
        return { id: existing.id, created: false };
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const result = input.resultData ?? {};
      // 해시는 트랜잭션 진입 전 계산 — Dexie tx 내 비-IndexedDB await는 PrematureCommit 유발
      const newContentHash = await computeContentHash(input.inputData, result);
      const newInputHash = await computeInputHash(input.inputData);
      await db.transaction("rw", db.calculations, async () => {
        const count = await db.calculations.where("userId").equals(uid).count();
        if (count >= MAX_CALCULATIONS_PER_USER) {
          const oldest = await db.calculations
            .where("[userId+createdAt]")
            .between([uid, Dexie.minKey], [uid, Dexie.maxKey])
            .first();
          if (oldest) await db.calculations.delete(oldest.id);
        }
        await db.calculations.add({
          ...input,
          id,
          userId: uid,
          businessKey: key,
          contentHash: newContentHash,
          inputHash: newInputHash,
          createdAt: now,
          updatedAt: now,
        });
      });
      return { id, created: true };
    },

    async saveDraftByContent(input) {
      const inputHash = await computeInputHash(input.inputData);

      const candidates = await db.calculations
        .where("[userId+taxType+createdAt]")
        .between(
          [uid, input.taxType, Dexie.minKey],
          [uid, input.taxType, Dexie.maxKey]
        )
        .toArray();
      const targetClientId = input.clientId ?? null;
      const existing = candidates.find(
        (r) =>
          r.inputHash === inputHash &&
          (r.clientId ?? null) === targetClientId &&
          Object.keys(r.resultData).length === 0 // draft 한정
      );

      if (existing) {
        await db.calculations.update(existing.id, {
          inputData: input.inputData,
          title: titleOnReuse(existing, input.title),
          taxLawVersion: input.taxLawVersion,
          linkedCalculationId: input.linkedCalculationId,
          updatedAt: new Date().toISOString(),
        });
        return { id: existing.id, created: false };
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await db.transaction("rw", db.calculations, async () => {
        const count = await db.calculations.where("userId").equals(uid).count();
        if (count >= MAX_CALCULATIONS_PER_USER) {
          const oldest = await db.calculations
            .where("[userId+createdAt]")
            .between([uid, Dexie.minKey], [uid, Dexie.maxKey])
            .first();
          if (oldest) await db.calculations.delete(oldest.id);
        }
        await db.calculations.add({
          ...input,
          id,
          userId: uid,
          inputHash,
          // contentHash 부재 — draft 식별 신호 (resultData {} 와 함께)
          createdAt: now,
          updatedAt: now,
        });
      });
      return { id, created: true };
    },

    async deleteDraftsByInput(inputData, clientId, taxType) {
      const inputHash = await computeInputHash(inputData);

      const candidates = await db.calculations
        .where("[userId+taxType+createdAt]")
        .between([uid, taxType, Dexie.minKey], [uid, taxType, Dexie.maxKey])
        .toArray();

      const targetClientId = clientId ?? null;
      const targets = candidates.filter(
        (r) =>
          r.inputHash === inputHash &&
          (r.clientId ?? null) === targetClientId &&
          Object.keys(r.resultData).length === 0 // ★ draft 한정 — final 보호
      );

      for (const t of targets) {
        await db.calculations.delete(t.id);
      }
      return targets.length;
    },

    async list(filter) {
      let arr: CalculationRecord[];
      if (filter?.taxType) {
        arr = await db.calculations
          .where("[userId+taxType+createdAt]")
          .between(
            [uid, filter.taxType, Dexie.minKey],
            [uid, filter.taxType, Dexie.maxKey]
          )
          .toArray();
      } else {
        arr = await db.calculations
          .where("[userId+createdAt]")
          .between([uid, Dexie.minKey], [uid, Dexie.maxKey])
          .toArray();
      }
      arr.reverse();
      if (filter?.clientId !== undefined) {
        return arr.filter((r) => r.clientId === filter.clientId);
      }
      return arr;
    },

    async get(id) {
      const rec = await db.calculations.get(id);
      return rec && rec.userId === uid ? rec : null;
    },

    async update(id, patch) {
      const rec = await db.calculations.get(id);
      if (!rec || rec.userId !== uid) return;
      await db.calculations.update(id, {
        ...patch,
        updatedAt: new Date().toISOString(),
      });
    },

    async remove(id) {
      const rec = await db.calculations.get(id);
      if (!rec || rec.userId !== uid) return;
      const { clientId } = rec;
      // 계산 삭제 후 그 의뢰인의 마지막 계산이었으면 의뢰인도 삭제 (cascade, 결정 D1).
      await db.transaction("rw", [db.calculations, db.clients], async () => {
        await db.calculations.delete(id);
        await deleteClientIfOrphaned(uid, clientId);
      });
    },

    async clearAll() {
      // 전체 계산 삭제 → 계산을 참조하던 모든 의뢰인도 삭제 (cascade, 결정 D1).
      // 계산 0건으로 등록만 된 의뢰인은 distinct 집합에 없어 유지.
      await db.transaction("rw", [db.calculations, db.clients], async () => {
        const calcs = await db.calculations.where("userId").equals(uid).toArray();
        const clientIds = [
          ...new Set(
            calcs.map((r) => r.clientId).filter((c): c is string => c != null)
          ),
        ];
        await db.calculations.where("userId").equals(uid).delete();
        if (clientIds.length) await db.clients.bulkDelete(clientIds);
      });
    },

    async count() {
      return db.calculations.where("userId").equals(uid).count();
    },
  };
}

/** 기본 인스턴스 — 호출 측은 uid를 의식하지 않음 */
export const calculationRepository = createCalculationRepository(getCurrentUserId());
