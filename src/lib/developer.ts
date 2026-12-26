import type { DeveloperItem } from "../types";

export function developerSkipId(row: DeveloperItem): string {
  return (
    row.skipKey ||
    `dev:${row.source.toLowerCase()}:${row.name.toLowerCase()}`
  );
}

export function isDeveloperUpdateRow(row: DeveloperItem): boolean {
  return Boolean(row.target && !row.nodeAction && !row.targetInstalled);
}

export function isAiToolRow(row: DeveloperItem): boolean {
  return row.category === "ai";
}

/**
 * Güncellemesi bulunan ve aktif kullanılan araçları üstte gösterir.
 * Aynı öncelik düzeyindeki satırların sırası korunur.
 */
export function sortDeveloperItems(rows: DeveloperItem[]): DeveloperItem[] {
  const score = (row: DeveloperItem): number => {
    const hasUpdate = isDeveloperUpdateRow(row);
    const active = row.active !== false;
    if (hasUpdate && active) return 0;
    if (hasUpdate) return 1;
    if (active) return 2;
    return 3;
  };
  return rows
    .map((row, index) => ({ row, index, rank: score(row) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.row);
}
