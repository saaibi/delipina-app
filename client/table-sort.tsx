import React, { useState } from "react";
import TableSortLabel from "@mui/material/TableSortLabel";
import TableCell from "@mui/material/TableCell";
import TableRow from "@mui/material/TableRow";

export type Sort = { sortBy: string; sortDirection: "asc" | "desc" };
export function useTableSort(reset: () => void, initial?: Sort) {
  const [sort, setSort] = useState<Sort>(
    initial || { sortBy: "", sortDirection: "asc" },
  );
  const changeSort = (key: string) => {
    setSort((s) => ({
      sortBy: key,
      sortDirection:
        s.sortBy === key && s.sortDirection === "asc" ? "desc" : "asc",
    }));
    reset();
  };
  return { sort, changeSort };
}
export function SortLabel({ label, active, direction, onClick }: any) {
  return (
    <TableSortLabel
      sx={{
        "& .MuiTableSortLabel-icon": { opacity: active ? 1 : 0.35 },
        ...(active ? { color: "primary.main", fontWeight: 700 } : {}),
      }}
      active={active}
      direction={active ? direction : "asc"}
      onClick={onClick}
      aria-label={`${label}: ${active ? `orden ${direction === "asc" ? "ascendente" : "descendente"}. ` : ""}Ordenar ${active && direction === "asc" ? "descendente" : "ascendente"}`}
    >
      {label}
    </TableSortLabel>
  );
}
export function SortHeader({ labels, keys, sort, changeSort }: any) {
  return (
    <TableRow>
      {labels.map((label, i) => (
        <TableCell
          key={label}
          sortDirection={keys[i] === sort.sortBy ? sort.sortDirection : false}
          sx={{ whiteSpace: "nowrap" }}
        >
          {keys[i] ? (
            <SortLabel
              label={label}
              active={sort.sortBy === keys[i]}
              direction={sort.sortDirection}
              onClick={() => changeSort(keys[i])}
            />
          ) : (
            label
          )}
        </TableCell>
      ))}
    </TableRow>
  );
}
export function nodeValue(node: any): any {
  if (node === null || node === undefined || typeof node === "boolean")
    return "";
  if (typeof node === "string" || typeof node === "number") return node;
  if (Array.isArray(node)) return node.map(nodeValue).join(" ");
  if (React.isValidElement<any>(node)) {
    const p = node.props;
    if (p["data-sort-value"] !== undefined) return p["data-sort-value"];
    if (p.value !== undefined) return p.value;
    if (p.label !== undefined) return p.label;
    return nodeValue(p.children);
  }
  return "";
}
const collator = new Intl.Collator("es", {
  numeric: true,
  sensitivity: "base",
});
function comparable(value: any) {
  if (typeof value === "number") return value;
  const s = String(value ?? "").trim();
  // ISO dates sort chronologically. Currency/quantities use Colombian separators.
  if (/^\d{4}-\d{2}(?:-\d{2})?(?:T.*)?$/.test(s)) return s;
  if (/^-?\s*\$?\s*\d[\d.,\s]*(?:\s*(?:kg|lb|arroba))?$/.test(s)) {
    const raw = s.replace(/[^\d,.-]/g, "");
    const n = Number(
      raw.replace(/\.(?=\d{3}(?:[.,]|$))/g, "").replace(",", "."),
    );
    if (Number.isFinite(n)) return n;
  }
  return s;
}
export function sortRows<T>(
  rows: T[],
  sort: Sort,
  value: (row: T, key: string) => any,
): T[] {
  if (!sort.sortBy) return rows;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const x = comparable(value(a.row, sort.sortBy)),
        y = comparable(value(b.row, sort.sortBy));
      const emptyX = x === "" || x === "—",
        emptyY = y === "" || y === "—";
      if (emptyX !== emptyY) return emptyX ? 1 : -1;
      const compared =
        typeof x === "number" && typeof y === "number"
          ? x - y
          : collator.compare(String(x), String(y));
      return (
        (sort.sortDirection === "asc" ? compared : -compared) ||
        a.index - b.index
      );
    })
    .map((x) => x.row);
}
