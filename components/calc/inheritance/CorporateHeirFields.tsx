"use client";

/**
 * CorporateHeirFields — 영리법인 수유자 전용 편집기 (부표 5 ②③ + 주주 명세)
 * HeirComposition.tsx에서 800줄 분리 (2026-06-01)
 *
 * 2026-06-05: ⑦ 구분 드롭다운 2그룹 optgroup + 상속인 자동채움 연동
 *   계획서: docs/00-pm/inheritance-corporate-shareholder-heir-dropdown.plan.md
 */

import type {
  Heir,
  ShareholderInfo,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { HEIR_RELATION_LABELS } from "@/components/calc/inheritance/heir-relation-meta";
import {
  SHAREHOLDER_RELATION_LABEL,
  corporateShareholderEra,
  corporateShareholderEraNotice,
  corporateShareholderHeirCandidates,
  corporateShareholderPayersPhrase,
} from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { useState } from "react";

/** §3의2② 기타 관계 3종 (상속인이 아닌 친족) — 선택지는 상속개시일의 납부의무자(시기 표)로 거른다 */
const GROUP2_RELATIONS: Array<
  Exclude<ShareholderInfo["relation"], "heir">
> = [
  "heir_spouse",
  "lineal_descendant_of_heir",
  "spouse_of_lineal_descendant",
];

let _nextShareholderId = 1;
function generateShareholderId() {
  return `sh-${Date.now()}-${_nextShareholderId++}`;
}

// ============================================================
// 주주 행
// ============================================================

function ShareholderRow({
  shareholder,
  onUpdate,
  onRemove,
  allHeirs,
  payers,
}: {
  shareholder: ShareholderInfo;
  onUpdate: (patch: Partial<ShareholderInfo>) => void;
  onRemove: () => void;
  allHeirs: Heir[];
  /** 이 상속개시일의 납부의무자 */
  payers: readonly ShareholderInfo["relation"][];
}) {
  const naturalHeirs = corporateShareholderHeirCandidates(allHeirs);
  const isOutOfEra = !payers.includes(shareholder.relation);

  // 연결된 상속인 live-derive (heirRef 설정 시 현재 상속인 정보 추적)
  const linked = shareholder.heirRef
    ? allHeirs.find((h) => h.id === shareholder.heirRef)
    : undefined;

  // ⑧⑨ 표시값: 연결 상속인이 살아 있으면 live값, 없으면 스냅샷
  const displayName = linked?.name?.trim() || shareholder.name;
  const displayRrn = linked?.residentNumber ?? shareholder.residentNumber;

  // dangling 감지: heirRef 있지만 allHeirs에서 찾을 수 없음
  const isDangling = shareholder.heirRef !== undefined && linked === undefined;
  // 연결한 카드는 있지만 상속인이 아님(뒤 순위 친족 등) — ⑧·⑫가 막는다
  const isNotHeir = linked !== undefined && !naturalHeirs.some((h) => h.id === linked.id);

  // controlled select value 인코딩
  // 그룹1: "heir:<id>", 그룹2: enum 그대로
  const selectValue = shareholder.heirRef
    ? `heir:${shareholder.heirRef}`
    : shareholder.relation === "heir"
      ? "" // legacy 미연결 heir → placeholder
      : shareholder.relation;

  const handleRelationChange = (value: string) => {
    if (value.startsWith("heir:")) {
      const heirId = value.slice(5);
      const targetHeir = allHeirs.find((h) => h.id === heirId);
      if (targetHeir) {
        // 이름 미입력 상속인은 관계 라벨로 fallback (Zod name.min(1) 준수)
        const snapshotName =
          targetHeir.name?.trim() ||
          HEIR_RELATION_LABELS[targetHeir.relation];
        onUpdate({
          heirRef: heirId,
          relation: "heir",
          name: snapshotName,
          residentNumber: targetHeir.residentNumber,
        });
      }
    } else if (value === "") {
      // placeholder 선택 — 변경 없음
    } else {
      onUpdate({
        heirRef: undefined,
        relation: value as ShareholderInfo["relation"],
        name: "",
        residentNumber: undefined,
      });
    }
  };

  return (
    <div className="rounded-md border border-violet-200 dark:border-violet-700 bg-white dark:bg-gray-900 p-2 space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {/* ⑦ 구분 */}
        <div className="space-y-1">
          <label className="block text-micro font-medium text-gray-600 dark:text-gray-400">
            ⑦ 구분
          </label>
          <select
            value={selectValue}
            onChange={(e) => handleRelationChange(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {/* legacy 미연결 heir placeholder */}
            {selectValue === "" && (
              <option value="" disabled>
                — 구분 선택 (미연결) —
              </option>
            )}

            {/* 선택지에 없는 저장 연결 — 남기지 않으면 select가 첫 선택지를 보여 저장값과 어긋난다 */}
            {(isDangling || isNotHeir) && (
              <option value={selectValue} disabled>
                {linked
                  ? `${linked.name?.trim() || HEIR_RELATION_LABELS[linked.relation]} (${HEIR_RELATION_LABELS[linked.relation]}) — 상속인 아님`
                  : "— 연결한 상속인 없음 —"}
              </option>
            )}

            {/* 그룹1: 입력된 상속인 */}
            {naturalHeirs.length > 0 && (
              <optgroup label="입력된 상속인" disabled={!payers.includes("heir")}>
                {naturalHeirs.map((h) => (
                  <option key={h.id} value={`heir:${h.id}`}>
                    {h.name?.trim() || HEIR_RELATION_LABELS[h.relation]} (
                    {HEIR_RELATION_LABELS[h.relation]})
                  </option>
                ))}
              </optgroup>
            )}

            {/* 그룹2: 기타 관계 — 대상이 아닌 현재 값도 남긴다(빼면 select가 첫 선택지를 보여 저장값과 어긋난다) */}
            <optgroup label="기타 관계">
              {GROUP2_RELATIONS.filter(
                (r) => payers.includes(r) || r === shareholder.relation,
              ).map((r) => (
                <option key={r} value={r} disabled={!payers.includes(r)}>
                  {SHAREHOLDER_RELATION_LABEL[r]}
                  {payers.includes(r) ? "" : " (이 상속개시일에는 대상 아님)"}
                </option>
              ))}
            </optgroup>
          </select>

          {/* 자연인 상속인 0명 hint */}
          {naturalHeirs.length === 0 && (
            <p className="text-micro text-gray-600 dark:text-gray-400">
              상속인을 먼저 추가하면 자동채움됩니다
            </p>
          )}

          {/* dangling 경고 배지 */}
          {isDangling && (
            <p className="text-micro text-amber-700 dark:text-amber-400">
              ⚠ 상속인 (미연결) — ⑦을 다시 선택해주세요
            </p>
          )}
          {isNotHeir && (
            <p className="text-micro text-amber-700 dark:text-amber-400">
              ⚠ 이 상속의 상속인이 아닙니다 — ⑦을 다시 선택하거나 이 주주를 삭제하세요
            </p>
          )}
          {isOutOfEra && (
            <p className="text-micro text-amber-700 dark:text-amber-400">
              ⚠ 이 상속개시일에는 납부의무가 없는 관계입니다 — 이 주주를 삭제하세요
            </p>
          )}
        </div>

        {/* ⑩ 지분율 */}
        <div className="space-y-1">
          <label className="block text-micro font-medium text-gray-600 dark:text-gray-400">
            ⑩ 지분율 (%)
          </label>
          <ShareRatioPercentInput
            ratio={shareholder.shareRatio}
            onChange={(r) => onUpdate({ shareRatio: r })}
          />
        </div>

        {/* ⑧ 성명 */}
        <div className="space-y-1">
          <label className="block text-micro font-medium text-gray-600 dark:text-gray-400">
            ⑧ 성명
            {shareholder.heirRef && (
              <span className="ml-1 text-violet-700 dark:text-violet-400">
                (자동채움)
              </span>
            )}
          </label>
          <input
            type="text"
            value={displayName}
            onChange={(e) => {
              if (!shareholder.heirRef) {
                onUpdate({ name: e.target.value });
              }
            }}
            readOnly={!!shareholder.heirRef}
            placeholder="주주 성명"
            className={
              "w-full rounded-md border px-2 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
              (shareholder.heirRef
                ? "border-violet-200 bg-violet-50 dark:bg-violet-900/20 dark:border-violet-700 text-gray-600 dark:text-gray-300 cursor-default"
                : "border-input bg-background")
            }
          />
        </div>

        {/* ⑨ 주민등록번호 (옵션) */}
        <div className="space-y-1">
          <label className="block text-micro font-medium text-gray-600 dark:text-gray-400">
            ⑨ 주민등록번호 (선택)
            {shareholder.heirRef && (
              <span className="ml-1 text-violet-700 dark:text-violet-400">
                (자동채움)
              </span>
            )}
          </label>
          <input
            type="text"
            value={displayRrn ?? ""}
            onChange={(e) => {
              if (!shareholder.heirRef) {
                onUpdate({ residentNumber: e.target.value || undefined });
              }
            }}
            readOnly={!!shareholder.heirRef}
            placeholder="000000-0000000"
            className={
              "w-full rounded-md border px-2 py-1.5 text-xs font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
              (shareholder.heirRef
                ? "border-violet-200 bg-violet-50 dark:bg-violet-900/20 dark:border-violet-700 text-gray-600 dark:text-gray-300 cursor-default"
                : "border-input bg-background")
            }
          />
        </div>
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onRemove}
          className="text-micro text-red-700 hover:text-red-800 px-2 py-1 rounded hover:bg-red-50 dark:hover:bg-red-900/20 dark:text-red-400"
        >
          삭제
        </button>
      </div>
    </div>
  );
}

// ============================================================
// 영리법인 전용 편집기
// ============================================================

export function CorporateHeirFields({
  heir,
  set,
  allHeirs,
  deathDate,
}: {
  heir: Heir;
  set: (patch: Partial<Heir>) => void;
  /** 상속인 목록 전체 — ⑦ 그룹1 자동채움용 */
  allHeirs: Heir[];
  /** 상속개시일 — 주주 납부의무자 범위의 시기 구분(없으면 현행) */
  deathDate?: string;
}) {
  const payers = corporateShareholderEra(deathDate).payers;
  const eraNotice = corporateShareholderEraNotice(deathDate);
  const shareholders = heir.shareholders ?? [];
  const sumRatio = shareholders.reduce((s, sh) => s + (sh.shareRatio || 0), 0);
  const sumOver = sumRatio > 1.0 + 1e-9;

  const naturalHeirs = corporateShareholderHeirCandidates(allHeirs);

  // ③ Legacy normalize: relation="heir" && !heirRef 행 → name-match로 heirRef 보강
  // 렌더 시 1회 보정 (useEffect 금지 정책 — store 직접 호출 없음, 렌더 경로 내 set 호출도 금지)
  // → 대신 updateShareholder를 통한 명시적 onChange에서만 처리 (normalize는 하단 헬퍼 함수로)

  const updateShareholder = (
    index: number,
    patch: Partial<ShareholderInfo>,
  ) => {
    const next = [...shareholders];
    next[index] = { ...next[index], ...patch };
    set({ shareholders: next });
  };

  const removeShareholder = (index: number) => {
    set({ shareholders: shareholders.filter((_, i) => i !== index) });
  };

  const addShareholder = () => {
    // §3-4: 자연인 상속인 ≥1명이면 첫 상속인 자동 연결
    const firstHeir = naturalHeirs[0];
    let newShareholder: ShareholderInfo;

    if (firstHeir) {
      const snapshotName =
        firstHeir.name?.trim() || HEIR_RELATION_LABELS[firstHeir.relation];
      newShareholder = {
        id: generateShareholderId(),
        relation: "heir",
        heirRef: firstHeir.id,
        name: snapshotName,
        residentNumber: firstHeir.residentNumber,
        shareRatio: 0,
      };
    } else {
      // 상속인 없음 → 기타 관계 중 납부의무가 있는 첫 관계로 수동 모드 시작
      newShareholder = {
        id: generateShareholderId(),
        relation: GROUP2_RELATIONS.filter((r) => payers.includes(r))[0],
        name: "",
        shareRatio: 0,
      };
    }

    set({
      shareholders: [...shareholders, newShareholder],
    });
  };

  // §3-5: Legacy normalize — 렌더 전 한 번만 보정
  // useEffect 금지 정책 적용: 렌더 경로에서 set() 호출하지 않고,
  // 대신 shareholders를 정규화된 버전으로 표시용 파생 계산
  const normalizedShareholders = shareholders.map((sh) => {
    if (sh.relation === "heir" && !sh.heirRef && sh.name) {
      // name-match 시도
      const matched = naturalHeirs.find(
        (h) => h.name?.trim() === sh.name.trim(),
      );
      if (matched) {
        // match됐으면 heirRef 보강된 버전 반환 (display용)
        // 실제 store 갱신은 사용자 상호작용 시점에 발생
        return { ...sh, heirRef: matched.id };
      }
    }
    return sh;
  });

  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50/40 dark:border-violet-700 dark:bg-violet-900/20 p-3 space-y-3">
      <div className="flex items-center gap-2">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-violet-200 text-micro font-bold text-violet-800 select-none">
          5
        </span>
        <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
          부표 5 — 영리법인 면제 명세
        </p>
      </div>

      {/* ② 사업자등록번호 */}
      <div className="space-y-1">
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
          ② 사업자등록번호
        </label>
        <input
          type="text"
          value={heir.businessRegistrationNumber ?? ""}
          onChange={(e) =>
            set({ businessRegistrationNumber: e.target.value || undefined })
          }
          placeholder="000-00-00000"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      {/* ③ 사업장 소재지 */}
      <div className="space-y-1">
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
          ③ 사업장 소재지
        </label>
        <input
          type="text"
          value={heir.businessAddress ?? ""}
          onChange={(e) => set({ businessAddress: e.target.value || undefined })}
          placeholder="법인 본점·지점 소재지"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      {/* 나. 주주 명세 (⑦~⑩) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-gray-700 dark:text-gray-300">
            나. {corporateShareholderPayersPhrase(deathDate)} 주주 명세 (⑪ = (⑤−⑥) × ⑩)
          </p>
          <span
            className={
              "text-micro font-mono " +
              (sumOver ? "text-red-700 font-bold dark:text-red-400" : "text-gray-600 dark:text-gray-400")
            }
          >
            합 {(sumRatio * 100).toFixed(2)}%
          </span>
        </div>
        {eraNotice && (
          <p className="text-micro text-gray-600 dark:text-gray-400">{eraNotice}</p>
        )}
        {sumOver && (
          <p className="text-micro text-red-700 dark:text-red-400">
            ⚠ 지분율 합이 100%를 초과합니다 (외부 주주분 제외).
          </p>
        )}

        {normalizedShareholders.length > 0 && (
          <div className="space-y-2">
            {normalizedShareholders.map((sh, i) => (
              <ShareholderRow
                key={sh.id}
                shareholder={sh}
                onUpdate={(patch) => updateShareholder(i, patch)}
                onRemove={() => removeShareholder(i)}
                allHeirs={allHeirs}
                payers={payers}
              />
            ))}
          </div>
        )}

        {payers.length > 0 && (
          <button
            type="button"
            onClick={addShareholder}
            className="w-full flex items-center justify-center gap-1 rounded-md border border-dashed border-violet-300 dark:border-violet-600 py-2 text-xs text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-800/40"
          >
            <span className="text-base">+</span>
            주주 추가
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * ⑩ 지분율 (%) 입력 — 저장은 비율(0~1), 표시는 퍼센트.
 *
 * 🔴 IG-031: 종전엔 매 렌더 `String(shareRatio * 100)`으로 되돌렸다. 부동소수 왕복이 깨지는
 * 값이 있어(실측: `String(0.07 * 100) === "7.000000000000001"`, 1~100 중 7·14·28·29·55·56·57·58)
 * "7"을 치는 순간 칸이 쓰레기 문자열로 바뀌고, 이어서 자릿수를 더 쳐도 거기에 붙어 파싱되므로
 * 75% 같은 값을 **입력할 수 없었다**. 소수점 입력("7.")도 즉시 정수로 되돌아갔다.
 *
 * ⇒ 사용자가 친 문자열을 로컬 표시 상태로 보관하고, **외부에서 값이 바뀐 경우에만** 표시를
 *   맞춘다(React의 「props 변경 시 state 조정」 패턴 — useEffect 미사용).
 *   `useEffect → store` 미러링 금지 원칙과 무관하다: 여기서 보관하는 것은 표시 문자열뿐이다.
 */
function ShareRatioPercentInput({
  ratio,
  onChange,
}: {
  ratio?: number;
  onChange: (r: number) => void;
}) {
  const toText = (r?: number) =>
    r != null ? String(Number((r * 100).toFixed(6))) : "";
  const [text, setText] = useState(() => toText(ratio));
  const [lastRatio, setLastRatio] = useState(ratio);
  if (ratio !== lastRatio) {
    setLastRatio(ratio);
    // 내가 방금 올린 값이면 사용자가 치던 문자열을 보존한다.
    const emitted = text.trim() === "" ? undefined : Math.min(100, Math.max(0, parseFloat(text))) / 100;
    if (!(emitted != null && Math.abs(emitted - (ratio ?? 0)) < 1e-12)) {
      setText(toText(ratio));
    }
  }
  return (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        const v = parseFloat(raw || "");
        onChange(isNaN(v) ? 0 : Math.min(100, Math.max(0, v)) / 100);
      }}
      onFocus={(e) => e.target.select()}
      placeholder="지분율"
      data-testid="corp-shareholder-share-ratio"
      className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    />
  );
}
