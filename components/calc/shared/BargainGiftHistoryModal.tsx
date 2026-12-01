"use client";

/**
 * 특수관계인 가격 조정 — 「증여이익 계산기 이력 불러오기」 모달 (PR-8 · 계획서 §4.6 · Q-5)
 *
 * 증여이익 계산기(`gift_deemed`)에서 저장한 §35 저가양수·고가양도 계산 중 **방향이 맞는 것**만 후보로 보인다.
 * 선별은 `lib/calc/bargain-gift-history.ts`(순수)가 하고, 여기는 읽어서 보여 주기만 한다(이력은 쓰지 않는다).
 * 고른 이력에서는 시가·상대방 유형·정당한 사유만 채운다 — 증여재산가액·거래대가는 가져오지 않는다(stale 위험).
 *
 * 의뢰인 격리: 세무사 모드에서는 활성 의뢰인의 이력만 연다(`GiftResaleHistoryModal`과 같은 규약).
 * setState는 Promise 콜백·cleanup에서만 부른다(effect 본문 동기 호출 금지).
 * 폭: `DialogContent` 기본 `sm:max-w-sm`은 `sm:` 접두로만 덮인다(GiftResaleHistoryModal 주석 참조).
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { calculationRepository } from "@/lib/storage/calculation-repository";
import { useProfessionalStore } from "@/lib/stores/professional-store";
import { kstDateOfIso } from "@/lib/utils/kst-date";
import {
  BARGAIN_GIFT_WARNING_TEXT,
  filterBargainGiftCandidates,
  type BargainGiftCandidate,
  type BargainGiftLookupResult,
  type BargainGiftSide,
} from "@/lib/calc/bargain-gift-history";

export const BARGAIN_GIFT_HISTORY_NOTICE =
  "채우는 값은 시가·상대방 유형·정당한 사유뿐입니다. 거래대가·증여재산가액은 가져오지 않고 계산할 때 다시 구합니다. 상대방이 법인이면 직접 바꾸세요.";

const SIDE_TEXT: Record<BargainGiftSide, { title: string; direction: string; empty: string }> = {
  sale: {
    title: "증여이익 이력에서 양도 시가 불러오기",
    direction: "고가 양도",
    empty: "저장된 «고가 양도» 증여이익 계산 이력이 없습니다",
  },
  purchase: {
    title: "증여이익 이력에서 취득 시가 불러오기",
    direction: "저가 양수",
    empty: "저장된 «저가 양수» 증여이익 계산 이력이 없습니다",
  },
};

const AMOUNT_CLASS = "text-right font-mono tabular-nums whitespace-nowrap";

type LoadState = { kind: "loading" } | { kind: "error" } | { kind: "ready"; result: BargainGiftLookupResult };

export function BargainGiftHistoryModal({
  open,
  onOpenChange,
  onSelect,
  side,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (candidate: BargainGiftCandidate) => void;
  side: BargainGiftSide;
}) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const activeClientId = useProfessionalStore((s) => s.activeClientId);
  const text = SIDE_TEXT[side];

  useEffect(() => {
    if (!open) {
      return () => {
        setState({ kind: "loading" });
      };
    }
    let alive = true;
    calculationRepository
      .list({ taxType: "gift_deemed", clientId: activeClientId })
      .then((records) => {
        if (alive) setState({ kind: "ready", result: filterBargainGiftCandidates(records, side) });
      })
      .catch(() => {
        if (alive) setState({ kind: "error" });
      });
    return () => {
      alive = false;
    };
  }, [open, activeClientId, side]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="bg-history-modal" className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{text.title}</DialogTitle>
          <DialogDescription className="text-xs">
            증여이익 계산기에서 저장한 «{text.direction}» 계산 이력을 골라 시가·상대방 유형·정당한 사유를 채웁니다.
          </DialogDescription>
        </DialogHeader>

        {state.kind === "loading" && (
          <p role="status" className="py-6 text-center text-sm text-muted-foreground" data-testid="bg-history-loading">
            불러오는 중…
          </p>
        )}
        {state.kind === "error" && (
          <p className="py-6 text-center text-sm text-rose-700 dark:text-rose-300" data-testid="bg-history-error">
            이력을 불러올 수 없습니다 — 직접 입력하세요
          </p>
        )}
        {state.kind === "ready" && (
          <>
            {state.result.candidates.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground" data-testid="bg-history-empty">
                {text.empty}
              </p>
            ) : (
              <ul className="space-y-2" data-testid="bg-history-list">
                {state.result.candidates.map((c) => (
                  <li key={c.calculationId}>
                    <button
                      type="button"
                      data-testid={`bg-history-item-${c.calculationId}`}
                      onClick={() => onSelect(c)}
                      className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border p-3 text-left transition-colors hover:border-primary/50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium break-words">{c.title}</span>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {c.isRelatedParty
                            ? "특수관계인 간 거래"
                            : `특수관계인 외 거래 · 정당한 사유 ${c.hasJustifiableReason ? "있음" : "없음"}`}
                          {c.giftDate && (
                            <>
                              {" · "}증여일 <span className="font-mono tabular-nums">{c.giftDate}</span>
                            </>
                          )}
                          {" · "}계산일 <span className="font-mono tabular-nums">{kstDateOfIso(c.createdAt)}</span>
                        </span>
                      </span>
                      <span className="shrink-0 space-y-0.5 text-xs text-muted-foreground">
                        <span className="block">
                          시가 <span className={`${AMOUNT_CLASS} text-sm font-medium text-foreground`}>{formatKRW(c.marketValue)}</span>원
                        </span>
                        <span className="block">
                          거래대가(참고) <span className={AMOUNT_CLASS}>{formatKRW(c.transactionPrice)}</span>원
                        </span>
                        <span className="block">
                          {c.applied ? (
                            <>
                              증여재산가액(참고) <span className={AMOUNT_CLASS}>{formatKRW(c.deemedGiftValue)}</span>원
                            </>
                          ) : (
                            "증여세 과세요건 미충족(참고)"
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {state.result.warnings.length > 0 && (
              <ul className="space-y-0.5 text-xs text-muted-foreground" data-testid="bg-history-warnings">
                {state.result.warnings.map((w) => (
                  <li key={w.reason} data-testid={`bg-history-warning-${w.reason}`}>
                    {w.count}건 — {BARGAIN_GIFT_WARNING_TEXT[w.reason]}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        <p className="border-t pt-3 text-xs text-muted-foreground" data-testid="bg-history-notice">
          {BARGAIN_GIFT_HISTORY_NOTICE}
        </p>
      </DialogContent>
    </Dialog>
  );
}
