import Payments from "@mui/icons-material/Payments";
import LocationOn from "@mui/icons-material/LocationOn";
import People from "@mui/icons-material/People";
import PriceChange from "@mui/icons-material/PriceChange";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import React, { useRef, useState } from "react";
import Table from "@mui/material/Table";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableBody from "@mui/material/TableBody";
import TableRow from "@mui/material/TableRow";
import TableCell from "@mui/material/TableCell";
import Pagination from "@mui/material/Pagination";
import MenuItem from "@mui/material/MenuItem";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Edit from "@mui/icons-material/Edit";
import DeleteOutline from "@mui/icons-material/DeleteOutlined";
import Restore from "@mui/icons-material/Restore";
import Block from "@mui/icons-material/Block";
import { Field } from "./ui";
const roles = {
  admin: "Administrador",
  courier: "Mensajero",
  client: "Cliente",
  preparation: "Planta",
  custom: "Personalizado",
  client_member: "Gestor de cliente",
};
const money = (n) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(Number(n) / 100);
export function ManagementTable({
  kind,
  rows,
  onEdit,
  onRemove,
  onRestore,
  onPrices,
  onMembers,
  onBranches,
  onPayments,
}: any) {
  const [archived, SA] = useState(false);
  const [search, S] = useState(""),
    [page, P] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const tableRef = useRef<HTMLDivElement>(null);
  const wide = useMediaQuery("(min-width:600px)");
  const mobile = useMediaQuery("(max-width:700px)");
  const clients = kind === "clients";
  const users = kind === "users" || clients;
  const filtered = rows
    .filter((r) => !users || archived || !r.deleted_at)
    .filter((r) =>
      (users
        ? [r.name, r.email, roles[r.role]]
        : [r.name, r.presentation, r.unit]
      )
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  const pageCount = Math.max(1, Math.ceil(filtered.length / rowsPerPage));
  const currentPage = Math.min(page, pageCount - 1);
  return (
    <>
      <Field
        required={false}
        label={
          users
            ? clients
              ? "Buscar cliente por nombre o correo"
              : "Buscar por nombre, correo o rol"
            : "Buscar producto o presentación"
        }
        value={search}
        onChange={(e) => {
          S(e.target.value);
          P(0);
        }}
      />
      {users && (
        <FormControlLabel
          control={
            <Switch
              checked={archived}
              onChange={(_, v) => {
                SA(v);
                P(0);
              }}
            />
          }
          label={
            clients
              ? "Mostrar clientes eliminados"
              : "Mostrar usuarios eliminados"
          }
        />
      )}
      <TableContainer
        ref={tableRef}
        className={users ? "management-table-scroll" : undefined}
        sx={{
          maxHeight: users && !mobile ? "none" : 440,
          overflowX: "auto",
          overflowY: users && !mobile ? "hidden" : "auto",
        }}
      >
        <Table
          className={users ? "management-table" : undefined}
          size="small"
          stickyHeader
          sx={users ? { minWidth: clients ? 1000 : 780 } : undefined}
          aria-label={
            clients
              ? "Listado de clientes"
              : users
                ? "Listado de usuarios"
                : "Listado de catálogo"
          }
        >
          <TableHead>
            <TableRow>
              {(users
                ? clients
                  ? [
                      "Cliente",
                      "Correo",
                      "Cupo total",
                      "Cupo utilizado",
                      "Saldo por cobrar",
                      "Estado",
                      "Acciones",
                    ]
                  : ["Nombre", "Correo", "Rol", "Estado", "Acciones"]
                : [
                    "Producto",
                    "Presentación",
                    "Venta por",
                    "Precio",
                    "Estado",
                    "Acciones",
                  ]
              ).map((c) => (
                <TableCell
                  key={c}
                  sx={{ fontWeight: 700, whiteSpace: "nowrap" }}
                >
                  {c}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {filtered
              .slice(currentPage * rowsPerPage, (currentPage + 1) * rowsPerPage)
              .map((r) => (
                <TableRow hover key={r.id}>
                  <TableCell
                    data-label={clients ? "Cliente" : "Nombre"}
                    sx={{ fontWeight: 600 }}
                  >
                    {r.name}
                  </TableCell>
                  {users ? (
                    <>
                      <TableCell data-label="Correo">{r.email}</TableCell>
                      {clients ? (
                        <>
                          <TableCell data-label="Cupo total">
                            {money(r.credit_limit)}
                          </TableCell>
                          <TableCell data-label="Cupo utilizado">
                            {money(r.credit_used)}
                          </TableCell>
                          <TableCell data-label="Saldo por cobrar">
                            {money(r.balance || 0)}
                          </TableCell>
                        </>
                      ) : (
                        <TableCell data-label="Rol">{roles[r.role]}</TableCell>
                      )}
                    </>
                  ) : (
                    <>
                      <TableCell>{r.presentation}</TableCell>
                      <TableCell>
                        {
                          {
                            kg: "Kilogramos",
                            lb: "Libras",
                            arroba: "Arroba",
                            pack: "Empaques",
                          }[r.unit]
                        }
                      </TableCell>
                      <TableCell sx={{ whiteSpace: "nowrap" }}>
                        {money(r.price)}
                      </TableCell>
                    </>
                  )}
                  <TableCell data-label="Estado">
                    <Chip
                      size="small"
                      color={r.active ? "success" : "default"}
                      variant="outlined"
                      label={
                        r.deleted_at
                          ? "Eliminado"
                          : r.active
                            ? "Activo"
                            : "Deshabilitado"
                      }
                    />
                    {r.deleted_at && (
                      <small style={{ display: "block", marginTop: 4 }}>
                        Restaurable hasta{" "}
                        {new Date(
                          r.purge_at || +new Date(r.deleted_at) + 20 * 86400000,
                        ).toLocaleDateString("es-CO")}
                      </small>
                    )}
                  </TableCell>
                  <TableCell
                    data-label="Acciones"
                    className={users ? "management-table-actions" : undefined}
                  >
                    <Box
                      sx={{
                        display: "flex",
                        flexWrap: "nowrap",
                        gap: 0.25,
                        width: "max-content",
                        "& > *": { flexShrink: 0 },
                      }}
                    >
                      {clients && onPayments && (
                        <Tooltip title="Ver abonos">
                          <IconButton
                            aria-label={"Abonos de " + r.name}
                            onClick={() => onPayments(r)}
                          >
                            <Payments />
                          </IconButton>
                        </Tooltip>
                      )}
                      {clients && onBranches && (
                        <Tooltip title="Sucursales del cliente">
                          <IconButton
                            aria-label={"Sucursales de " + r.name}
                            onClick={() => onBranches(r)}
                          >
                            <LocationOn />
                          </IconButton>
                        </Tooltip>
                      )}
                      {clients && onMembers && (
                        <Tooltip title="Usuarios del cliente">
                          <IconButton
                            aria-label={"Usuarios de " + r.name}
                            onClick={() => onMembers(r)}
                          >
                            <People />
                          </IconButton>
                        </Tooltip>
                      )}
                      {clients && onPrices && (
                        <Tooltip title="Precios del catálogo">
                          <IconButton
                            aria-label={"Precios de " + r.name}
                            onClick={() => onPrices(r)}
                          >
                            <PriceChange />
                          </IconButton>
                        </Tooltip>
                      )}
                      <Tooltip title="Editar">
                        <IconButton
                          aria-label={"Editar " + r.name}
                          onClick={() => onEdit(r)}
                        >
                          <Edit fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      {r.active ? (
                        <Tooltip
                          title={
                            users ? "Eliminar usuario" : "Deshabilitar producto"
                          }
                        >
                          <IconButton
                            color="error"
                            aria-label={
                              (users ? "Eliminar " : "Deshabilitar ") + r.name
                            }
                            onClick={() => onRemove(r)}
                          >
                            {users ? (
                              <DeleteOutline fontSize="small" />
                            ) : (
                              <Block fontSize="small" />
                            )}
                          </IconButton>
                        </Tooltip>
                      ) : (
                        <Tooltip title="Restaurar">
                          <IconButton
                            color="primary"
                            aria-label={"Restaurar " + r.name}
                            onClick={() => onRestore(r)}
                          >
                            <Restore fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Box>
                  </TableCell>
                </TableRow>
              ))}
            {!filtered.length && (
              <TableRow>
                <TableCell
                  className="management-table-empty"
                  colSpan={clients ? 7 : users ? 5 : 6}
                >
                  No hay resultados para esta búsqueda.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1.5,
          flexWrap: "wrap",
          pt: 2,
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 2,
            flexWrap: "wrap",
          }}
        >
          <Field
            select
            required={false}
            fullWidth={false}
            margin="none"
            size="small"
            label="Registros por página"
            value={rowsPerPage}
            sx={{ minWidth: 180 }}
            onChange={(event) => {
              setRowsPerPage(Number(event.target.value));
              P(0);
              tableRef.current?.scrollTo({ top: 0 });
            }}
          >
            {[10, 25, 50, 100].map((value) => (
              <MenuItem key={value} value={value}>
                {value}
              </MenuItem>
            ))}
          </Field>
          <Typography variant="body2" color="text.secondary" aria-live="polite">
            {filtered.length ? currentPage * rowsPerPage + 1 : 0}–
            {Math.min((currentPage + 1) * rowsPerPage, filtered.length)} de{" "}
            {filtered.length}
          </Typography>
        </Box>
        <Pagination
          count={pageCount}
          page={currentPage + 1}
          color="primary"
          shape="circular"
          showFirstButton
          showLastButton
          size={wide ? "medium" : "small"}
          siblingCount={wide ? 1 : 0}
          disabled={!filtered.length}
          aria-label={
            clients
              ? "Páginas de clientes"
              : users
                ? "Páginas de usuarios"
                : "Páginas de catálogo"
          }
          getItemAriaLabel={(type, value, selected) =>
            type === "page"
              ? `${selected ? "Página actual, página" : "Ir a la página"} ${value}`
              : {
                  previous: "Página anterior",
                  next: "Página siguiente",
                  first: "Primera página",
                  last: "Última página",
                }[type] || "Página"
          }
          onChange={(_, value) => {
            P(value - 1);
            tableRef.current?.scrollTo({ top: 0 });
          }}
        />
      </Box>
    </>
  );
}
