"use client";

/**
 * 서화·골동품 등 — 별지 제9호서식 부표 8에 옮겨 적는 작품 정보. 켜면 재산종류코드가 14가 된다. 세액 계산에는 쓰지 않는다.
 */

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ARTWORK_CODES } from "@/lib/calc/besshi-buppyo-8-data";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const FIELD = "w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm";
const TEXT = [
  ["artist", "작가명"],
  ["title", "작품명"],
  ["year", "제작년도"],
  ["material", "재질"],
  ["size", "크기(가로×세로 mm 또는 작품호수)"],
] as const;

export function ArtworkFields({ item, onUpdate }: { item: EstateItem; onUpdate: (next: EstateItem) => void }) {
  const info = item.artworkInfo;
  const patch = (p: Partial<NonNullable<EstateItem["artworkInfo"]>>) => onUpdate({ ...item, artworkInfo: { ...info, ...p } });
  return (
    <ToggleCard
      tone="sky"
      title="서화·골동품 등"
      description="재산종류코드 14 — 부표 8(서화·골동품 등 상속재산 명세서)을 함께 작성합니다(상증령 §52②2호)."
      checked={info !== undefined}
      onCheckedChange={(on) => onUpdate({ ...item, artworkInfo: on ? {} : undefined })}
    >
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2" data-testid="artwork-fields">
        <label className="space-y-1 text-xs">
          작품 코드
          <select className={FIELD} value={info?.workCode ?? ""} onChange={(e) => patch({ workCode: e.target.value || undefined })}>
            <option value="">선택 안 함</option>
            {ARTWORK_CODES.map(([code, name]) => (
              <option key={code} value={code}>{`${code} ${name}`}</option>
            ))}
          </select>
        </label>
        {TEXT.map(([key, label]) => (
          <label key={key} className="space-y-1 text-xs">
            {label}
            <input className={FIELD} value={info?.[key] ?? ""} onFocus={(e) => e.target.select()} onChange={(e) => patch({ [key]: e.target.value })} />
          </label>
        ))}
      </div>
    </ToggleCard>
  );
}
