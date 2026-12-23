/**
 * 건물 기준시가 스냅샷 키 유틸 (단일 출처).
 *
 * 키 규약: 상증 `bsp-estate-${id}` / 양도 `bsp-${assetId}-{gb|cb}-{acq|transfer}`
 *   · 건물(토지 제외) 상속 · 증여 §164⑤ `bsp-${assetId}-bldinh-acq`(취득 시점 하나).
 *   · 겸용 주택분 주택건물 기준시가(나목) `bsp-${assetId}-mx-housing-{acq|transfer}` — 시점별 2키(S3-2).
 *   · PHD 3시점 `bsp-${assetId}-phd-{acq|first|transfer}` (상가분은 `…-commercial` 접미).
 *   · D2-4 건물 파트 §164⑦ 2시점 일괄 `bsp-${assetId}-d24-{acq|first}`(`BuildingSec164Card` — 배치 전용 접두).
 *   · 증여세 부담부증여 §164⑥ 취득시 계산기 `bsp-estate-${id}-c164-acq`(취득 시점 하나).
 *   · 겸용 asset-major 상가 통합 모달 `bsp-${assetId}-mx-commercial` — 취득·양도 2시점을 한 폼에서
 *     계산하므로 시점 세그먼트가 없다(gb/cb와 같은 transfer 모드 단일 스냅샷).
 *     ⚠️ 종전 배치 삭제가 **접두 매칭**이라 phd prefix를 쓰면 `bsp-{id}-phd` 배치에 삭제됐다
 *        → `mx`로 분리했다. 삭제 규칙은 2026-08-24(B-7)에 **키 집합**(`batchSnapshotKeys`)으로
 *        바뀌어 접두 겹침이 사라졌지만, 이 분리는 그대로 둔다(키 의미가 다르다).
 *   · PHD 환산 통합 모달(취득시+최초공시시 2시점 단일 스냅샷) — 감면 §164⑦ `bsp-${assetId}-red{조문}-phd`,
 *     재개발 §164⑦ `bsp-${assetId}-redev-phd`. 시점 세그먼트 없음(`snapshotKeyTimepoint` null 유지).
 *
 * `idOfSnapshotKey`는 use-auto-save-calculation(이력 동봉 필터)·BuildingStdPriceReportSection
 * (결과탭 렌더 소속판정) 두 소비처가 공유한다(드리프트 방지).
 */

/** 스냅샷 키에서 자산/재산 id 추출 (소속 판정용). gb/cb/phd + first + -commercial + mx + red-phd + redev-phd 전부 환원. */
export function idOfSnapshotKey(key: string): string {
  return key.startsWith("bsp-estate-")
    ? key
        .slice("bsp-estate-".length)
        // 증여세 부담부증여 §164⑥ 취득시 계산기(`BurdenedGiftCommercial164Fields`) — 접미를 떼야
        // `estateItems[].id` 매칭이 된다. 종전에는 id가 `{id}-c164-acq`로 남아 결과탭·이력·PDF에서
        // 계산서가 조용히 빠졌다(2026-11-30 리뷰 F-27).
        .replace(/-c164-acq$/, "")
    : key
        .replace(/^bsp-/, "")
        // ⚠️ 접두는 **전수 열거**한다 — 누락되면 id가 잘리지 않아 inputData 매칭이 실패하고
        //    그 자산의 계산서가 **조용히 미출력**된다(2026-07-29 실측: split·cbinh 3종이 그 상태였다).
        //    긴 접두(cbinh)를 짧은 것(cb)보다 앞에 둔다. 신규 키 규약 추가 시 여기도 함께 갱신할 것.
        // 🪤 `gb-ext`(증축분 건물2)는 **`gb`보다 앞**이어야 한다 — 짧은 것이 먼저 매칭되면
        //    `-gb-ext-acq`가 통째로 걸리지 않아 id가 `{assetId}-gb-ext`로 잘못 환원되고,
        //    inputData 매칭이 실패해 **증축분 계산서가 조용히 미출력**된다(2026-08-12 실측).
        // `d24`(D2-4 건물 파트 §164⑦ 일괄)는 2026-11-30 리뷰 G-7에서 편입 — 빠져 있던 동안 계산서가 조용히 미출력됐다.
        .replace(/-(?:gb-ext|gb|cbinh|cb|phd|d24|split|bldinh)-(?:acq|first|transfer)(?:-commercial)?$/, "")
        .replace(/-mx-commercial$/, "")
        // 겸용 **주택분** 주택건물 기준시가(나목, S3-2) — 칸이 시점별(취득·양도)이라 시점 세그먼트가 있다.
        // `-mx-commercial`(상가 통합 모달 · 시점 없음)과 접미가 겹치지 않는다.
        .replace(/-mx-housing-(?:acq|transfer)$/, "")
        // 별개취득 건물분 취득·양도 **통합 모달**(2026-07-30) — 한 폼에서 2시점을 계산하므로
        // 시점 세그먼트가 없다(mx-commercial과 같은 구조). 시점 필터도 적용하지 않는다.
        .replace(/-split-both$/, "")
        /**
         * 재개발 §164⑦ PHD 환산 통합 모달(취득시+최초공시시 단일 스냅샷) — 규약 편입.
         * 🪤 **`-red-phd`보다 앞**이어야 한다 — 접미가 겹치지는 않지만(`-redev-phd` ≠ `-red-phd`)
         *    긴 접두를 먼저 두는 이 파일의 규율을 따른다(`gb-ext` > `gb`와 같은 이유).
         *    anchor: `__tests__/calc/building-std-snapshot-keys.test.ts` (redev-phd describe)
         */
        .replace(/-redev-phd$/, "")
        // §164⑦ 괄호 단서(§164⑧ 준용)의 **전기** 건물 기준시가(재개발 · 일반 주택) — 한 시점 계산기(`Sec164_7ProvisoModal`)
        .replace(/-(?:redev|phd)-prior-acq$/, "")
        /**
         * 감면 조문 PHD 환산 통합 모달(취득시+최초공시시 단일 스냅샷).
         *
         * `\d*`는 **조문 세그먼트**다 — `red993`·`red99`·`red988`… (2026-08-24 B-4).
         * 종전에는 조문 구분 없이 `-red-phd` 하나여서 한 자산에서 두 조문의 PHD를 쓰면
         * 스냅샷이 **서로를 덮어썼다**(감면 그룹 라디오는 같은 category 안에서만 배타이고,
         * PHD 보유 8개 조문은 new_housing·unsold_housing 두 category에 걸쳐 있다).
         * `\d*`가 0회도 매칭하므로 **구 키(`-red-phd`)는 그대로 환원된다** — 이미 저장된
         * 이력·세션 스냅샷 호환. 마이그레이션하지 않는다(표시 전용 데이터라 새 계산이
         * 새 키로 저장되면 자연히 대체된다).
         * 🪤 `-redev-phd`는 `red` 뒤가 숫자가 아니라 이 정규식에 걸리지 않는다(위에서 먼저 처리).
         */
        .replace(/-red\d*-phd$/, "")
        /**
         * 부담부증여 ④ 「증여재산 평가」 상속·증여 계산기(상증 1시점) — 시점 세그먼트 없음.
         * ⛔ `snapshotKeyTimepoint`에는 **추가하지 말 것** — 아래 그 함수의 주석 참조.
         */
        .replace(/-bggift$/, "");
}

/**
 * 시점 전용 스냅샷 키가 요구하는 인스턴스 시점 — 없으면 null(2시점 유지).
 *
 * 엔진 transfer **2시점** 모드는 취득+양도 2벌을 내므로, 한 시점 필드에만 연결된 스냅샷은
 * 반대 시점 인스턴스를 걸러야 한다(한 자산이 -acq·-transfer 2스냅샷을 가지면 각 2벌 → 4벌 중복).
 * 단일 시점 모드(`singleTimePoint`) 스냅샷은 엔진이 애초에 1벌만 내지만, **그 이전 저장분**은
 * 여전히 2벌이므로 이 필터가 필요하다.
 *
 * ⚠️ 화면(BuildingStdPriceReportSection)과 PDF(building-std-pdf-data) **양쪽이 이 함수를 쓴다** —
 * 한쪽에만 필터가 있으면 같은 계산의 화면과 PDF가 어긋난다(2026-07-30 실측: PDF에만 필터가 없어
 * 구버전 스냅샷이 PDF에서 2벌로 나왔다). 접두는 `idOfSnapshotKey`와 같은 집합으로 유지할 것.
 */
export function snapshotKeyTimepoint(key: string): "acquisition" | "transfer" | null {
  // 🔴 두 정규식은 **같은 접두 집합·같은 접미**여야 한다. 종전에는 양도 쪽에서 `phd`와
  //    `-commercial`이 빠져 있어, PHD 3시점 개별 모달·겸용 상가 양도시 모달이 저장한 키가
  //    필터를 통과하지 못했다 → `singleTimePoint` 플래그 이전에 저장된 스냅샷(이력 복원분)에서
  //    **양도시 계산서에 취득당시 인스턴스가 덤으로 실린다**(2026-08-11 실측).
  // `gb-ext`는 `gb`보다 앞 — `idOfSnapshotKey`와 **같은 접두 집합**이어야 한다(위 주석).
  //
  // 🛑 **`-bggift`(부담부증여 증여재산 평가)는 여기 넣지 않는다** — `idOfSnapshotKey`와 달리
  //    이 함수는 **양도 맥락 전용**이다. PDF 경로(`building-std-pdf-data.ts:48-49`)가 반대 조건
  //    (`snap.taxType !== "transfer"`)으로도 이 함수를 불러 **양도 배치가 재구성한 상증 스냅샷을
  //    양도 맥락으로 되돌린다**. `-bggift`는 진짜 상속·증여 계산이므로 여기서 null이어야
  //    `bsp-estate-*`와 같이 상속·증여 맥락 그대로 간다 — 추가하면 **증여 계산서가 양도
  //    계산서로 둔갑**한다. 「대칭을 맞춘다」는 이유로 넣지 말 것.
  // `mx-housing`(겸용 주택분 나목 — 시점별 2키)도 같은 접두 집합에 있어야 한다(한쪽만 고치면 화면·PDF 불일치).
  // `d24`(D2-4 일괄)도 취득 ≤2000이면 2001 dummy 양도 인스턴스를 가진 transfer 스냅샷이다 — `phd`와 같이 거른다(G-7).
  // `redev-prior`·`phd-prior`(전기 건물 기준시가)는 취득 시점 한 칸만 쓰는 계산기라 양도 쪽 키가 없다(`bldinh`와 같다).
  if (/-(?:phd|d24|gb-ext|gb|cbinh|cb|split|mx-housing|bldinh|redev-prior|phd-prior)-acq(?:-commercial)?$/.test(key)) return "acquisition";
  if (/-(?:phd|d24|gb-ext|gb|cbinh|cb|split|mx-housing)-transfer(?:-commercial)?$/.test(key)) return "transfer";
  return null;
}

/**
 * 계산서 접힘 헤더의 **건물 구분** 라벨 — 없으면 null.
 *
 * 헤더는 시점(취득당시/양도당시)만으로는 구별되지 않는다. 한 계산에 일반건물 본체와
 * 증축분(건물2), 상가건물이 함께 있으면 「양도당시」 카드가 여러 장 나란히 뜬다
 * (2026-08-12 사용자 제보 — 세 장 중 두 장이 같은 제목).
 *
 * ⚠️ **접힘 헤더 전용**이다. 펼친 서식의 제목(`INSTANCE_TITLE`)과 Ⅰ.구분 마킹은 건드리지 않는다 —
 *    그쪽은 국세청 서식 재현이고 `building-std-report-phd-section.test.tsx` S9가 고정하고 있다.
 * ⚠️ 접두 열거 순서는 `idOfSnapshotKey`·`snapshotKeyTimepoint`와 **같은 규율**이다 —
 *    긴 접두(`gb-ext`·`cbinh`)를 짧은 것(`gb`·`cb`)보다 앞에 둔다.
 *
 * 배치(`-phd-*`·`-d24-*`·`-cb-first`)·PHD 환산(`-red-phd`·`-redev-phd`)·상증(`bsp-estate-*`)은 null이다 —
 * 그 제목이 이미 시점·주택분/상가분·세목을 밝히므로 붙이면 중복된다. 예외는 `-gb-first`(위 주석).
 */
export function snapshotKindLabel(key: string): string | null {
  if (/-gb-ext-(?:acq|transfer)$/.test(key)) return "증축분(건물2)";
  // `-gb-first`(3시점 일괄의 최초공시 장)도 같은 건물이다 — 화면은 이 라벨이 있는 배치 장을
  // 형제(`-gb-acq`·`-gb-transfer`)와 같은 자리·같은 제목 꼴로 둔다(BuildingStdPriceReportSection, G-8).
  if (/-gb-(?:acq|first|transfer)$/.test(key)) return "일반건물";
  if (/-cbinh-acq$/.test(key)) return "상가건물(상속취득)";
  // 건물(토지 제외) 상속 · 증여 §164⑤ 취득당시 기준시가(`BuildingSec164Section`)
  if (/-bldinh-acq$/.test(key)) return "건물(상속·증여 취득)";
  if (/-cb-(?:acq|transfer)$/.test(key)) return "상가건물";
  if (/-mx-commercial$/.test(key)) return "겸용 상가분";
  if (/-mx-housing-(?:acq|transfer)$/.test(key)) return "겸용 주택분";
  if (/-split-(?:acq|transfer|both)$/.test(key)) return "토지·건물 분리 건물분";
  return null;
}

/**
 * 증축분(건물2) 계산서인가 — 제목에 「증축분」을 붙이고 취득 시점을 「증축시」로 바꾼다.
 *
 * 원건물 계산서와 **같은 자산·같은 2시점**이라 구별 표기가 없으면 「양도시」 계산서가 두 장
 * 나란히 떠서 어느 쪽이 건물1인지 알 수 없다. 증축분의 취득 시점은 원건물 취득일이 아니라
 * **증축일**(「소득세법 시행령」 제162조 제1항 제4호)이므로 시점 이름도 다르다.
 *
 * ⚠️ 화면(`BuildingStdPriceReportSection`)과 PDF(`building-std-pdf-data`)가 **함께** 쓴다 —
 *    한쪽만 고치면 같은 계산의 화면과 PDF가 어긋난다(이 파일의 단일 출처 규약).
 */
export function isExtensionSnapshotKey(key: string): boolean {
  return /-gb-ext-(?:acq|transfer)$/.test(key);
}

/**
 * 배치(N시점 일괄) 스냅샷의 시점 라벨(계산서 헤딩용). 대상이 아니면 null.
 *
 * ## ⚠️ 대상은 **배치 전용 키**뿐이다
 *
 * `-gb-acq`·`-cb-acq`·`-cb-transfer`는 **시점별 1시점 모달과 키를 공유**한다
 * (`snapshotKey={bsp-${id}-cb-acq}` 등). 여기에 라벨 override를 붙이면 배치를 쓰지 않고
 * 시점별 계산기로 저장한 기존 스냅샷의 계산서 제목까지 바뀐다(2026-08-04 P4 실측 —
 * `building-std-report-phd-section.test.tsx` S9-d가 이 회귀를 잡았다).
 *
 * ⇒ 배치만 만드는 키에 한정한다:
 *   `-phd-{acq|first|transfer}` — PHD 배치 전용 접두(1시점 모달이 쓰지 않는다)
 *   `-d24-{acq|first}`         — D2-4 건물 파트 §164⑦ 2시점 일괄(`BuildingSec164Card`) 전용 접두. 라벨은 PHD와 같다(G-7)
 *   `-cb-first`                — 상가 §164⑥ 최초고시(자산별 최초고시일 — 연도는 계산서 스냅샷의 연도 접미에 맡긴다). 1시점 모달에는 `first` 시점이 없다
 *   `-cbinh-first`             — 상속·증여 취득 상가 §164⑥ 최초고시 1시점 계산기(새 키라 구버전 저장분 없음)
 *   `-gb-first`                — 일반건물 3시점 일괄의 최초공시(§99-164-10 주택가격 최초공시). 1시점 모달은
 *                                `-gb-acq`·`-gb-transfer`만 쓴다. 종전 F-30 종결은 「생성되지 않는다」로 뺐으나
 *                                `phd-batch-snapshots`의 템플릿 키로 생성된다(2026-11-30 리뷰 G-8)
 *
 * 취득·양도는 기본 제목("취득당시/양도당시 기준시가 계산")이 이미 시점을 밝히므로 정보 손실이 없다.
 */
export function phdTimepointLabel(key: string): {
  timepoint: string;
  category: "housing" | "commercial";
  /**
   * 계산서 헤딩의 구분 표기. **`category`로 직접 만들지 말 것** —
   * 상가 §164⑥ 배치는 카테고리 구분이 없어 `housing` 슬롯을 재사용하므로
   * "주택분"으로 오표시된다(2026-08-04 P3 실측).
   */
  categoryLabel: string;
  /** 시점 정렬 순서(취득 0 · 최초 1 · 양도 2) — 라벨 문자열 매칭 금지(접두마다 다르다). */
  order: 0 | 1 | 2;
} | null {
  // `cbinh-first` — 상속·증여 취득 상가 §164⑥ 섹션의 최초고시 1시점 계산기(리뷰 2026-11 F-32).
  //   `-cb-first`와 같은 시점이다 — 빠지면 결과탭·PDF에 「양도당시」 계산서로 표기된다.
  // `gb-first`는 상가(`cb`·`cbinh`) 캡처 그룹과 **따로** 잡는다 — 상가 그룹에 접두가 늘어도
  //   일반건물이 상가 표기로 새지 않게 한다(G-8).
  // 전기 계산서 — 계산기는 취득 시점 폼을 빌려 쓰지만 «취득당시»가 아니라 취득 직전 고시분이다. 제목에서 구별한다.
  if (/-redev-prior-acq$/.test(key)) {
    return { timepoint: "전기", category: "housing", categoryLabel: "재개발 환산 §164⑧ 준용", order: 0 };
  }
  if (/-phd-prior-acq$/.test(key)) {
    return { timepoint: "전기", category: "housing", categoryLabel: "3-시점 환산 §164⑧ 준용", order: 0 };
  }
  const m = key.match(/-(?:(phd|d24)-(acq|first|transfer)|(cb|cbinh)-(first)|(gb)-(first))(-commercial)?$/);
  if (!m) return null;
  // 상가 접두는 **명시 열거**한다 — `m[3] !== undefined`로 쓰면 이 그룹에 다른 접두(예: 일반건물 `gb`)가
  //   합쳐질 때 그 키까지 「최초고시 · 건물」로 조용히 바뀐다(리뷰 2026-11 F-32 보정).
  const isCommercialBuilding = m[3] === "cb" || m[3] === "cbinh";
  const isGeneralBuilding = m[5] === "gb";
  const seg = (m[2] ?? m[4] ?? m[6]) as "acq" | "first" | "transfer";
  const category = m[7] ? ("commercial" as const) : ("housing" as const);
  const timepoint =
    seg === "acq"
      ? "취득시"
      : seg === "first"
        ? isCommercialBuilding
          ? "최초고시"
          : "최초공시일"
        : "양도시";
  const order = seg === "acq" ? 0 : seg === "first" ? 1 : 2;
  const categoryLabel = isCommercialBuilding
    ? "건물"
    : isGeneralBuilding
      ? "일반건물"
      : category === "commercial"
        ? "상가분"
        : "주택분";
  return { timepoint, category, categoryLabel, order };
}

/**
 * 감면 PHD 스냅샷 키의 **조문 라벨** — 대상이 아니거나 조문 세그먼트가 없으면 null.
 *
 * 한 자산에 두 조문의 PHD 계산서가 나란히 뜰 수 있으므로(B-4), 제목이 같으면 어느 조문의
 * 계산인지 알 수 없다 — `snapshotKindLabel`이 일반건물/증축분을 가르는 것과 같은 이유다.
 *
 * ⚠️ **규칙으로 추론하지 않고 명시 열거**한다. `red99`→§99 / `red992`→§99의2 처럼 자릿수
 *    규칙이 그럴듯해 보이지만, 신규 조문에서 규칙이 깨지면 **조용히 틀린 조문명**이 찍힌다.
 *    미등록 prefix는 null이라 제목이 조문 없이 나갈 뿐 — 안전한 쪽으로 실패한다.
 * ⚠️ 구 키(`-red-phd`, 조문 세그먼트 없음)도 null이다 — 종전 제목 그대로 유지.
 */
const RED_PHD_ARTICLE: Record<string, { label: string; reductionType: string }> = {
  red99: { label: "§99", reductionType: "new_99" },
  red992: { label: "§99의2", reductionType: "unsold_99_2" },
  red993: { label: "§99의3", reductionType: "new_99_3" },
  red983: { label: "§98의3", reductionType: "unsold_98_3" },
  red985: { label: "§98의5", reductionType: "unsold_98_5" },
  red986: { label: "§98의6", reductionType: "unsold_98_6" },
  red987: { label: "§98의7", reductionType: "unsold_98_7" },
  red988: { label: "§98의8", reductionType: "unsold_98_8" },
};

export function redPhdArticleLabel(key: string): string | null {
  return redPhdArticle(key)?.label ?? null;
}

/**
 * PHD 환산 통합 모달 키(취득시+최초공시시 2시점 단일 스냅샷)의 계산서 제목 접미 — 대상이 아니면 null.
 *   `-redev-phd`      재개발 §166③ 환산의 §164⑦ 본문 — RedevelopmentValuationSection
 *   `-red{조문}-phd`  감면 조문 PHD 환산(§164⑦) — ReductionPhdInput
 *
 * ⚠️ 화면(`BuildingStdPriceReportSection`)과 PDF(`building-std-pdf-data`)가 **함께** 쓴다 — 종전에는
 *    화면에만 이 분기가 있어 PDF가 최초공시일 장을 「양도당시」로, 취득시 장 앞에 찍었다(2026-11-30 리뷰 F-22).
 * 🪤 `-redev-phd`를 먼저 시험한다 — 접미는 겹치지 않지만 긴 접두를 앞에 두는 이 파일의 규율을 따른다.
 */
export function phdConversionSuffix(key: string): string | null {
  if (/-redev-phd$/.test(key)) return "재개발 환산 §164⑦";
  if (!/-red\d*-phd$/.test(key)) return null;
  const article = redPhdArticleLabel(key);
  return article ? `${article} 감면 최초공시 전 환산 §164⑦` : "감면 최초공시 전 환산 §164⑦";
}

/**
 * 감면 PHD 키 → 조문 정보(라벨 + `AssetReductionForm.type`). 대상이 아니면 null.
 *
 * `reductionType`은 **적용성 게이트**(`building-std-snapshot-applicability`)가 쓴다 —
 * 「그 조문이 아직 후보에 있고 PHD 모드가 켜져 있는가」를 판정하려면 키 세그먼트를
 * 폼의 `type`으로 옮겨야 한다. 매핑은 각 조문 폼의 `snapshotKeyPrefix` ↔ `type`을
 * 실측해 확정했다(2026-08-24, 8종 1:1).
 */
export function redPhdArticle(key: string): { label: string; reductionType: string } | null {
  const m = key.match(/-(red\d+)-phd$/);
  return m ? (RED_PHD_ARTICLE[m[1]] ?? null) : null;
}
