"use client";

/**
 * AddressSearch 세대(동/호수) 선택 서브컴포넌트 — `address-search.tsx`에서 옮겼다(800줄 정책).
 */

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** 세대 목록 한 행 — `/api/address/standard-price` 응답 `units` */
export interface UnitItem {
  dong: string;
  ho: string;
  floor: string;
  exclusiveArea?: number;
  price: number;
  year: string;
  announcedDate?: string;
}

// ──────────────────────────────────────────────────
// 동/호수 드롭다운 서브컴포넌트
// ──────────────────────────────────────────────────

interface UnitSelectorProps {
  units: UnitItem[];
  selectedDong: string;
  selectedHo: string;
  disabled?: boolean;
  onDongChange: (dong: string) => void;
  onHoChange: (ho: string) => void;
}

// "101동" → 101, "3703호" → 3703, "202" → 202 으로 앞 숫자 추출 후 비교
function sortNaturalKo(a: string, b: string): number {
  const na = parseInt(a, 10);
  const nb = parseInt(b, 10);
  if (!isNaN(na) && !isNaN(nb)) return na - nb;
  return a.localeCompare(b, "ko", { numeric: true, sensitivity: "base" });
}

// 호수에서 층 번호 추출 (1804→"18층", 305→"3층", 기타→"")
/**
 * 「입력한 주소 그대로 사용」 — 검색 실패·무결과 양쪽에서 같은 문구를 쓴다.
 * 소재지가 ⑧ 필수가 된 뒤 **검색이 막히면 계산도 막히는** 것을 푸는 경로다.
 */
export function UseTypedAddressButton({ onClick, text }: { onClick: () => void; text: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-md border border-dashed border-border px-3 py-2 text-left text-sm hover:bg-muted"
    >
      입력한 주소 <span className="font-medium">「{text}」</span>를 그대로 사용
    </button>
  );
}

function extractFloor(ho: string): string {
  const num = ho.replace(/[^0-9]/g, "");
  if (num.length >= 4) return `${parseInt(num.slice(0, num.length - 2), 10)}층`;
  if (num.length === 3) return `${parseInt(num.slice(0, 1), 10)}층`;
  return "";
}

// 층별 네비게이션 바가 있는 호수 커스텀 드롭다운
function HoSelector({
  value,
  hos,
  disabled,
  placeholder,
  onChange,
}: {
  value: string;
  hos: string[];
  disabled?: boolean;
  placeholder: string;
  onChange: (ho: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const floorRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // 층 그룹핑
  const floorGroups = hos.reduce<Record<string, string[]>>((acc, ho) => {
    const floor = extractFloor(ho) || "기타";
    if (!acc[floor]) acc[floor] = [];
    acc[floor].push(ho);
    return acc;
  }, {});
  const floors = Object.keys(floorGroups);
  const hasFloors = floors.length > 1;

  // 외부 클릭 닫기
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const scrollToFloor = (floor: string) => {
    const el = floorRefs.current[floor];
    if (el && scrollRef.current) {
      const containerTop = scrollRef.current.getBoundingClientRect().top;
      const elTop = el.getBoundingClientRect().top;
      scrollRef.current.scrollTop += elTop - containerTop - 4;
    }
  };

  if (!hasFloors) {
    // 층 구분 없으면 기본 Select 유지
    return (
      <Select value={value} onValueChange={(v) => v && onChange(v)} disabled={disabled}>
        <SelectTrigger className="flex-1 text-sm">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {hos.map((ho) => (
            <SelectItem key={ho} value={ho}>
              {ho}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  return (
    <div ref={dropdownRef} className="relative flex-1">
      {/* 트리거 버튼 */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex h-9 w-full items-center justify-between rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs ring-offset-background",
          "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
          "disabled:cursor-not-allowed disabled:opacity-50",
          open && "ring-2 ring-ring ring-offset-2"
        )}
      >
        <span className={cn(!value && "text-muted-foreground")}>{value || placeholder}</span>
        <svg className="h-4 w-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* 드롭다운 패널 */}
      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover shadow-md overflow-hidden">
          <div className="flex" style={{ height: "220px" }}>
            {/* 호수 목록 */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto py-1">
              {floors.map((floor) => (
                <div
                  key={floor}
                  ref={(el) => { floorRefs.current[floor] = el; }}
                >
                  <div className="px-3 py-0.5 text-micro font-semibold text-muted-foreground bg-muted/50 sticky top-0">
                    {floor}
                  </div>
                  {floorGroups[floor].map((ho) => (
                    <div
                      key={ho}
                      onClick={() => { onChange(ho); setOpen(false); }}
                      className={cn(
                        "px-3 py-1.5 text-sm cursor-pointer hover:bg-accent hover:text-accent-foreground",
                        ho === value && "bg-accent font-medium"
                      )}
                    >
                      {ho}
                    </div>
                  ))}
                </div>
              ))}
            </div>

            {/* 층 네비게이션 바 */}
            <div className="flex flex-col overflow-y-auto border-l bg-muted/30 py-1" style={{ minWidth: "36px" }}>
              {floors.map((floor) => (
                <button
                  key={floor}
                  type="button"
                  onClick={() => scrollToFloor(floor)}
                  className="px-1 py-0.5 text-micro text-muted-foreground hover:text-foreground hover:bg-accent transition-colors text-center leading-tight"
                >
                  {floor.replace("층", "")}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function UnitSelector({ units, selectedDong, selectedHo, disabled, onDongChange, onHoChange }: UnitSelectorProps) {
  // 고유 동 목록 — 숫자 오름차순 (예: 1동 < 2동 < 10동 < 101동)
  const uniqueDongs = Array.from(new Set(units.map((u) => u.dong))).sort(sortNaturalKo);
  const hasDongColumn = uniqueDongs.some((d) => d !== "");

  // 선택된 동에 해당하는 호 목록 — 숫자 오름차순
  const filteredHos = units
    .filter((u) => !hasDongColumn || u.dong === selectedDong)
    .map((u) => u.ho)
    .filter((ho) => ho !== "");
  const uniqueHos = Array.from(new Set(filteredHos)).sort(sortNaturalKo);

  return (
    <div className="flex gap-2">
      {hasDongColumn && (
        <Select value={selectedDong} onValueChange={(v) => v && onDongChange(v)} disabled={disabled}>
          <SelectTrigger className="flex-1 text-sm">
            <SelectValue placeholder="동 선택" />
          </SelectTrigger>
          <SelectContent>
            {uniqueDongs.map((dong) => (
              <SelectItem key={dong} value={dong}>
                {dong || "단동"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      <HoSelector
        value={selectedHo}
        hos={uniqueHos}
        disabled={disabled || (hasDongColumn && !selectedDong)}
        placeholder={hasDongColumn && !selectedDong ? "동 먼저 선택" : "호수 선택"}
        onChange={onHoChange}
      />
    </div>
  );
}
