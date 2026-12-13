"use client";

/**
 * DeemedGiftCalculator — 증여로 보는 경우(증여이익) 독립 계산기 (Phase 1).
 * 유형 선택 → 상세 입력 모달(증여일 + 유형별 입력) → 증여이익 산정 → 증여세 마법사 prefill 이관.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { HomeButton } from "@/components/calc/shared/HomeButton";
import { CtaButton } from "@/components/calc/shared/WizardNav";
import { SectionHeader } from "@/components/calc/shared/SectionHeader";
import { Button } from "@/components/ui/button";
import {
  DeemedTypeSelector,
  DEEMED_TYPE_META,
  INITIAL_DEEMED,
  type DeemedFormState,
} from "@/components/calc/deemed-gift/shared";
import { DeemedDetailModal } from "@/components/calc/deemed-gift/DeemedDetailModal";
import { applyDeemedPatch } from "@/components/calc/deemed-gift/related-corp-identity-ops";
import { DeemedGiftResultView } from "@/components/calc/results/DeemedGiftResultView";
import { buildDeemedGiftInput, buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import type { DeemedGiftAnyResult, DeemedGiftType } from "@/lib/tax-engine/gift-deemed/types";
import { useAutoSaveCalculation } from "@/lib/storage/use-auto-save-calculation";
import { useProfessionalStore } from "@/lib/stores/professional-store";

export function DeemedGiftCalculator() {
  const router = useRouter();
  const [form, setForm] = useState<DeemedFormState>(INITIAL_DEEMED);
  const [result, setResult] = useState<DeemedGiftAnyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const activeClientId = useProfessionalStore((s) => s.activeClientId);

  // 이력 재개(#72) — `history-resume-entry.ts`가 실어 둔 폼을 마운트 때 1회 소비한다(증여세 마법사와 같은 패턴).
  //   `INITIAL_DEEMED` 위에 펼쳐 구 record에 없는 신규 필드도 기본값을 갖게 한다. 결과는 되살리지 않는다.
  useEffect(() => {
    const raw = sessionStorage.getItem("giftDeemedResumeInput");
    if (!raw) return;
    sessionStorage.removeItem("giftDeemedResumeInput");
    try {
      const parsed = JSON.parse(raw) as Partial<DeemedFormState>;
      setForm({ ...INITIAL_DEEMED, ...parsed });
    } catch {
      // JSON 파싱 실패 시 무시 (빈 폼 유지)
    }
  }, []);

  // 로컬 이력 자동 저장(#72) — 결과가 나오면 1회. 세액이 없는 계산기라 기준일은 증여일이다.
  const { savedId } = useAutoSaveCalculation({
    taxType: "gift_deemed",
    inputData: form as unknown as Record<string, unknown>,
    resultData: result ? (result as unknown as Record<string, unknown>) : null,
    taxLawVersion: form.giftDate || new Date().toISOString().split("T")[0],
    clientId: activeClientId,
  });

  const set = (patch: Partial<DeemedFormState>) => {
    // 행(주주·간접출자법인·매출처)을 바꾸는 patch는 같은 갱신에서 별지 제10호의3 표시 전용 입력(`rcIdentity`)의 고아 키도 정리한다(onChange 경로 — effect 아님)
    setForm((p) => applyDeemedPatch(p, patch));
    setResult(null);
    setError(null); // 모달 내 편집 시 에러 잔존 방지
  };

  async function handleCalc() {
    const v = validateDeemedInput(form);
    if (v) {
      setError(v);
      if (form.type) setModalOpen(true); // D7: 누락 필드는 모달 안 → 재오픈
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const input = buildDeemedGiftInput(form);
      const res = await fetch("/api/calc/gift-deemed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const json = await res.json();
      if (!res.ok) {
        // 🔴 RC-G: route는 `issues`에 **어느 필드가 왜 거부됐는지**를 실어 보내는데 종전에는
        //    그것을 버리고 「입력값이 올바르지 않습니다.」만 띄웠다. ⑧을 통과한 입력이 ⑫에서
        //    막히면 사용자는 어디를 고쳐야 할지 알 수 없다 — 그 조합이 실제로 존재한다.
        const issues = Array.isArray(json.issues) ? (json.issues as { path?: string[]; message?: string }[]) : [];
        const detail = issues
          .slice(0, 3)
          .map((i) => `${(i.path ?? []).join(".") || "입력"}: ${i.message ?? ""}`)
          .join(" / ");
        setError(detail ? `${json.error ?? "입력값이 올바르지 않습니다."} (${detail})` : json.error || "계산 중 오류가 발생했습니다.");
        return;
      }
      setResult(json.result as DeemedGiftAnyResult);
    } catch {
      setError("네트워크 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  }

  function handleToGiftTax() {
    if (!result) return;
    // 출처 record id(R12) — 자동저장이 끝나기 전이면 없이 넘긴다(사실 이관 자체는 막지 않는다).
    const prefill = buildGiftWizardPrefill(form, result, savedId ?? undefined);
    sessionStorage.setItem("giftTaxResumeInput", JSON.stringify(prefill));
    router.push("/calc/gift-tax");
  }

  // 멀티 수증자 선택 — result 유지(set()는 result를 리셋하므로 직접 setForm). 유형별 인덱스 분리.
  const selectDonee = (i: number) =>
    setForm((p) => ({
      ...p,
      ...(result?.type === "specific_corp"
        ? { scSelectedDoneeIndex: i }
        : result?.type === "contribution"
          ? { conSelectedDoneeIndex: i }
          : result?.type === "related_corp"
            ? { rcSelectedDoneeIndex: i }
            : result?.type === "capital_increase_allocation"
              ? { ciAllocSelectedDoneeIndex: i }
              : result?.type === "merger"
                ? { mrgSelectedDoneeIndex: i }
                : { cdSelectedDoneeIndex: i }),
    }));

  return (
    <div className="space-y-5">
      <SectionHeader title="① 증여로 보는 경우 유형" />
      <DeemedTypeSelector
        value={form.type}
        onChange={(v: DeemedGiftType) => {
          set({ type: v });
          setModalOpen(true);
        }}
      />

      {form.type && (
        <div
          data-testid="deemed-summary-card"
          className="flex items-start justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50/40 p-3 dark:bg-rose-950/40"
        >
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-rose-900 dark:text-rose-200">
              {DEEMED_TYPE_META[form.type].label}
            </p>
            <p className="text-xs text-rose-700 dark:text-rose-300">{DEEMED_TYPE_META[form.type].law}</p>
            <p className="text-xs text-muted-foreground">
              증여일 {form.giftDate || "미입력"}
            </p>
          </div>
          <Button
            type="button"
            variant="modalLauncher"
            size="xs"
            onClick={() => setModalOpen(true)}
            data-testid="deemed-edit-btn"
            className="shrink-0"
          >
            수정
          </Button>
        </div>
      )}

      <DeemedDetailModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        form={form}
        set={set}
        error={modalOpen ? error : null}
      />

      {error && (
        <p className="text-sm font-medium text-rose-700 dark:text-rose-400" data-testid="deemed-error">
          {error}
        </p>
      )}

      <CtaButton
        onClick={handleCalc}
        disabled={loading || !form.type}
        data-testid="deemed-calc-btn"
      >
        {loading ? "계산 중..." : "증여이익 계산"}
      </CtaButton>

      {result && (
        <DeemedGiftResultView
          result={result}
          onToGiftTax={handleToGiftTax}
          boIdentity={form.boIdentity}
          rcIdentity={form.rcIdentity}
          selectedDoneeIndex={
            result.type === "specific_corp"
              ? form.scSelectedDoneeIndex
              : result.type === "contribution"
                ? form.conSelectedDoneeIndex
                : result.type === "related_corp"
                  ? form.rcSelectedDoneeIndex
                  : result.type === "capital_increase_allocation"
                    ? form.ciAllocSelectedDoneeIndex
                    : result.type === "merger"
                      ? form.mrgSelectedDoneeIndex
                      : form.cdSelectedDoneeIndex
          }
          onSelectDonee={selectDonee}
        />
      )}

      <div className="pt-2">
        <HomeButton />
      </div>
    </div>
  );
}
