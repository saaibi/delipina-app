import { fail } from "./db.js";

/** Only SQL expressions from this server-owned allowlist can enter ORDER BY. */
export function tableOrder(
  query: any,
  columns: Record<string, string>,
  defaultKey: string,
  defaultDirection: "asc" | "desc",
  tie: string,
) {
  const key = query.sortBy ?? defaultKey;
  const direction = query.sortDirection ?? defaultDirection;
  if (
    typeof key !== "string" ||
    !Object.hasOwn(columns, key) ||
    (direction !== "asc" && direction !== "desc")
  )
    fail(400, "Ordenamiento inválido");
  return `${columns[key]} ${direction === "asc" ? "ASC" : "DESC"} NULLS LAST, ${tie}`;
}
