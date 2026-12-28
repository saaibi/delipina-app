import React, { useEffect, useState } from "react";
import Box from "@mui/material/Box";
import MenuItem from "@mui/material/MenuItem";
import Pagination from "@mui/material/Pagination";
import Typography from "@mui/material/Typography";
import TableBody from "@mui/material/TableBody";
import TableContainer from "@mui/material/TableContainer";
import useMediaQuery from "@mui/material/useMediaQuery";
import { Field } from "./ui";

/** Shared, zero-based table paging controls for local and server-side lists. */
export default function TablePagination({
  count,
  page,
  rowsPerPage,
  onPageChange,
  onRowsPerPageChange,
  labelRowsPerPage = "Registros por página",
  className,
  disabled = false,
}: any) {
  const wide = useMediaQuery("(min-width:600px)");
  const pages = Math.max(1, Math.ceil(count / rowsPerPage));
  const current = Math.min(page, pages - 1);
  return (
    <Box
      className={className}
      sx={{
        display: "grid",
        containerType: "inline-size",
        gridTemplateColumns: {
          xs: "minmax(0, 1fr) auto",
          sm: "minmax(0, 1fr) auto minmax(0, 1fr)",
        },
        alignItems: "center",
        gap: 1.5,
        pt: 2,
      }}
    >
      <Field
        select
        required={false}
        fullWidth={false}
        margin="none"
        size="small"
        label={labelRowsPerPage}
        value={rowsPerPage}
        disabled={disabled}
        sx={{
          width: { xs: "100%", sm: "min(180px, 100%)" },
          minWidth: 0,
          maxWidth: 240,
          justifySelf: "start",
        }}
        onChange={onRowsPerPageChange}
      >
        {[10, 25, 50, 100].map((value) => (
          <MenuItem key={value} value={value}>
            {value}
          </MenuItem>
        ))}
      </Field>
      <Typography
        variant="body2"
        color="text.secondary"
        aria-live="polite"
        sx={{
          textAlign: { xs: "right", sm: "center" },
          whiteSpace: "nowrap",
          justifySelf: { xs: "end", sm: "center" },
        }}
      >
        {count ? current * rowsPerPage + 1 : 0}–
        {Math.min((current + 1) * rowsPerPage, count)} de {count}
      </Typography>
      <Pagination
        sx={{
          gridColumn: "1 / -1",
          width: "100%",
          justifySelf: "center",
          "@container (min-width:760px)": {
            gridColumn: "3",
            gridRow: 1,
            width: "auto",
            justifySelf: "end",
          },
          "& .MuiPagination-ul": { justifyContent: "center" },
        }}
        count={pages}
        page={current + 1}
        color="primary"
        shape="circular"
        showFirstButton
        showLastButton
        size={wide ? "medium" : "small"}
        siblingCount={wide ? 1 : 0}
        disabled={disabled || !count}
        aria-label="Páginas de la tabla"
        getItemAriaLabel={(type, value, selected) =>
          type === "page"
            ? `${selected ? "Página actual, página" : "Ir a la página"} ${value}`
            : {
                first: "Primera página",
                last: "Última página",
                previous: "Página anterior",
                next: "Página siguiente",
              }[type] || "Página"
        }
        onChange={(event, value) => onPageChange(event, value - 1)}
      />
    </Box>
  );
}

function flatten(children: React.ReactNode): React.ReactElement[] {
  const result: React.ReactElement[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === React.Fragment)
      result.push(...flatten((child.props as any).children));
    else result.push(child);
  });
  return result;
}

/** Paginate existing local table rows without moving their controlled field state. */
export function PaginatedTableContainer({ children, resetKey, ...props }: any) {
  const [page, setPage] = useState(0),
    [size, setSize] = useState(10);
  const table = React.Children.only(children) as React.ReactElement<any>;
  const parts = React.Children.toArray(
    table.props.children,
  ) as React.ReactElement<any>[];
  const body = parts.find(
    (child) =>
      React.isValidElement(child) &&
      (child.type === TableBody || child.type === "tbody"),
  );
  const rows = flatten(body?.props.children);
  const identity = rows.map((row) => row.key).join("|");
  useEffect(() => setPage(0), [identity, resetKey]);
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(rows.length / size) - 1),
  );
  const paged = React.cloneElement(
    table,
    {},
    parts.map((child) =>
      child === body
        ? React.cloneElement(
            child,
            {},
            rows.slice(current * size, (current + 1) * size),
          )
        : child,
    ),
  );
  return (
    <>
      <TableContainer {...props}>{paged}</TableContainer>
      <TablePagination
        count={rows.length}
        page={current}
        rowsPerPage={size}
        onPageChange={(_, value) => setPage(value)}
        onRowsPerPageChange={(event) => {
          setSize(Number(event.target.value));
          setPage(0);
        }}
      />
    </>
  );
}
