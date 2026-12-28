import { useTableSort, SortHeader } from "./table-sort";
import React, { useEffect, useRef, useState } from "react";
import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import Chip from "@mui/material/Chip";
import Alert from "@mui/material/Alert";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Table from "@mui/material/Table";
import TableHead from "@mui/material/TableHead";
import TableBody from "@mui/material/TableBody";
import TableRow from "@mui/material/TableRow";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import { PaginatedTableContainer } from "./table-pagination";
import TablePagination from "./table-pagination";
import { Button, Field, Select, Modal } from "./ui";
import { api, cached } from "./offline";
import { FeedbackSnackbar } from "./feedback";
const maturities = { verde: "Verde", en_punto: "En punto", madura: "Madura" },
  kinds = {
    purchase: "Compra",
    consumption: "Salida manual",
    waste: "Merma",
    adjustment: "Ajuste por conteo",
    order: "Pedido aceptado",
    reversal: "Reposición por cancelación",
    lot: "Rendimientos de compra",
  };
const weightFactor = (unit: string) =>
  ({ kg: 1, libra: 0.5, lb: 0.5, arroba: 12.5 })[unit?.toLowerCase()] || 1;
const lossOf = (raw: number, output: number, unit: string) =>
  Math.max(0, 1 - (Number(output) * weightFactor(unit)) / Number(raw));
const qty = (n: any) =>
  Number(n).toLocaleString("es-CO", { maximumFractionDigits: 3 });
function Maturity({ value, onChange }: any) {
  return (
    <div>
      <p>Madurez de la compra</p>
      <ToggleButtonGroup
        exclusive
        value={value}
        onChange={(_, v) => v && onChange(v)}
        aria-label="Madurez del producto"
        size="small"
      >
        {Object.entries(maturities).map(([key, name]) => (
          <ToggleButton
            key={key}
            value={key}
            sx={{
              "&.Mui-selected": {
                bgcolor: {
                  verde: "#dff2e2",
                  en_punto: "#fff2cb",
                  madura: "#ffead8",
                }[key],
                color: "#193c2c",
                fontWeight: 700,
              },
            }}
          >
            {name}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </div>
  );
}
export function InventoryView({ money }: any) {
  const [data, D] = useState<any>(null),
    [error, E] = useState(""),
    [message, MSG] = useState(""),
    [tab, TAB] = useState("stock"),
    [modal, M] = useState<any>(null),
    [revision, V] = useState(0),
    [page, P] = useState(0),
    [size, SIZE] = useState(10),
    [supplier, SUP] = useState(""),
    [kind, K] = useState(""),
    [historyProduct, HP] = useState(""),
    [history, H] = useState({ rows: [], total: 0 });
  const { sort, changeSort } = useTableSort(() => P(0), {
    sortBy: "occurred_on",
    sortDirection: "desc",
  });
  const load = async () => {
    try {
      D(await cached("/inventory"));
      E("");
      V((n) => n + 1);
    } catch (e) {
      E(e.message);
    }
  };
  useEffect(() => {
    load();
    window.addEventListener("delipina:refresh", load);
    return () => window.removeEventListener("delipina:refresh", load);
  }, []);
  useEffect(() => {
    let live = true;
    cached(
      `/inventory/movements?page=${page}&pageSize=${size}&sortBy=${sort.sortBy}&sortDirection=${sort.sortDirection}&supplierId=${supplier}&kind=${kind}&productId=${historyProduct}`,
    )
      .then((r) => {
        if (live) {
          H(r);
          if (page > Math.max(0, Math.ceil(r.total / size) - 1))
            P(Math.max(0, Math.ceil(r.total / size) - 1));
        }
      })
      .catch((e) => {
        if (live) E(e.message);
      });
    return () => {
      live = false;
    };
  }, [page, size, supplier, kind, historyProduct, revision, sort]);
  const done = async () => {
    M(null);
    MSG("Inventario actualizado");
    await load();
  };
  if (!data) return <p>{error || "Cargando inventario…"}</p>;
  return (
    <>
      <FeedbackSnackbar
        message={error || message}
        severity={error ? "error" : "success"}
        onClose={() => {
          E("");
          MSG("");
        }}
      />
      <div className="summary-cards">
        <article>
          <small>Piña entera disponible</small>
          <strong>{qty(data.stock[0]?.quantity || 0)} kg</strong>
        </article>
        {Object.entries(maturities).map(([id, name]) => (
          <article key={id}>
            <small>{name}</small>
            <strong>
              {qty(
                data.lots
                  .filter((l) => l.maturity === id)
                  .reduce((s, l) => s + Number(l.remaining_kg), 0),
              )}{" "}
              kg
            </strong>
          </article>
        ))}
        <article>
          <small>Compras registradas · acumulado</small>
          <strong>{money(data.purchases.cost)}</strong>
        </article>
      </div>
      <div className="actions inventory-actions">
        <Button onClick={() => M({ kind: "purchase" })}>
          Registrar compra
        </Button>
        <Button className="neutral" onClick={() => M({ kind: "consumption" })}>
          Registrar salida o merma
        </Button>
        <Button className="neutral" onClick={() => M({ kind: "adjustment" })}>
          Ajustar conteo
        </Button>
      </div>
      {!data.rules.some((r) => r.active) && (
        <Alert severity="info">
          Activa «Este producto tiene merma» en el catálogo para configurar sus
          presentaciones. Para otros productos, registra una compra en su unidad
          de catálogo para activar el control de existencias.
        </Alert>
      )}
      <section className="panel">
        <h2>Productos del catálogo</h2>
        <p>
          Existencias independientes por presentación y unidad. El primer
          ingreso activa el descuento al aceptar pedidos; los productos sin
          control no afectan el pedido.
        </p>
        <PaginatedTableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                {["Producto", "Disponible (kg)", "Control"].map((t) => (
                  <TableCell key={t}>{t}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {(data.catalogGroups || []).map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{p.name}</TableCell>
                  <TableCell>{qty(p.quantity)}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={
                        p.tracked
                          ? "Activo"
                          : data.rules.some(
                                (r) => r.product_id === p.id && r.active,
                              )
                            ? "Piña entera"
                            : "Sin ingresos"
                      }
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </PaginatedTableContainer>
      </section>
      {!!data.legacyStock?.length && (
        <Alert severity="warning">
          Hay ingresos anteriores registrados en unidades sin peso conocido. Se
          conservan en el historial; pesa sus existencias y registra el conteo
          del producto en kilos antes de conciliarlas.
        </Alert>
      )}
      {data.pending.length > 0 && (
        <section className="panel">
          <h2>Pedidos por conciliar</h2>
          <p>
            Los pedidos conservan su estado. Revisa los ingresos y rendimientos
            antes de conciliar el descuento pendiente.
          </p>
          {data.pending.map((p) => (
            <div className="invoice" key={p.order_id}>
              <div>
                <strong>{p.client_name}</strong>
                <p>{p.reason}</p>
              </div>
              <Button
                onClick={async () => {
                  try {
                    await api("/inventory/reconcile", {
                      method: "POST",
                      body: { orderId: p.order_id },
                    });
                    await load();
                  } catch (e) {
                    E(e.message);
                  }
                }}
              >
                Conciliar inventario
              </Button>
            </div>
          ))}
        </section>
      )}
      <Tabs value={tab} onChange={(_, v) => TAB(v)}>
        <Tab value="stock" label="Compras disponibles" />
        <Tab value="history" label="Movimientos" />
        <Tab value="rules" label="Configuración" />
      </Tabs>
      {tab === "stock" && (
        <section className="panel">
          <p>
            Las salidas usan primero las compras más antiguas. Cada compra
            conserva los rendimientos registrados al recibirla.
          </p>
          <PaginatedTableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  {[
                    "Fecha",
                    "Proveedor",
                    "Madurez",
                    "Disponibles",
                    "Rendimientos",
                  ].map((t) => (
                    <TableCell key={t}>{t}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {data.lots.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell>{String(l.received_on).slice(0, 10)}</TableCell>
                    <TableCell>
                      {l.supplier || "Ajuste de inventario"}
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={maturities[l.maturity]} />
                    </TableCell>
                    <TableCell data-sort-value={Number(l.remaining_kg)}>
                      {qty(l.remaining_kg)} kg
                    </TableCell>
                    <TableCell>
                      <Button
                        className="neutral"
                        onClick={() => M({ kind: "lot", lot: l })}
                      >
                        Editar ({l.yields.length})
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </PaginatedTableContainer>
          {!data.lots.length && (
            <p>No hay compras con existencias disponibles.</p>
          )}
        </section>
      )}
      {tab === "rules" && (
        <section className="panel">
          <h2>Merma por producto, presentación y madurez</h2>
          <Button
            className="neutral"
            onClick={() => M({ kind: "equivalence" })}
          >
            Configurar kilos por caja o unidad
          </Button>
          <p>
            Define cuántos kilos se pierden de cada kilo de piña entera
            recibido. La compra aplica automáticamente la configuración de esa
            madurez. Los ingresos anteriores conservan su cálculo.
          </p>
          <Button onClick={() => M({ kind: "rule" })}>Configurar merma</Button>
          <PaginatedTableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  {[
                    "Presentación",
                    "Madurez",
                    "Merma por kg recibido",
                    "Rendimiento",
                    "Acción",
                  ].map((t) => (
                    <TableCell key={t}>{t}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {data.rules
                  .filter((r) => r.has_loss)
                  .filter(
                    (r, n, all) =>
                      all.findIndex(
                        (v) =>
                          v.catalog_product_id === r.catalog_product_id &&
                          v.presentation === r.presentation &&
                          v.maturity === r.maturity,
                      ) === n,
                  )
                  .map((r) => (
                    <TableRow key={r.product_id + r.maturity}>
                      <TableCell>
                        {r.product_name || r.name} · {r.presentation}
                      </TableCell>
                      <TableCell>{maturities[r.maturity]}</TableCell>
                      <TableCell
                        data-sort-value={lossOf(
                          r.raw_kg,
                          r.output_quantity,
                          r.unit,
                        )}
                      >
                        {qty(lossOf(r.raw_kg, r.output_quantity, r.unit))} kg
                      </TableCell>
                      <TableCell
                        data-sort-value={
                          1 - lossOf(r.raw_kg, r.output_quantity, r.unit)
                        }
                      >
                        {qty(1 - lossOf(r.raw_kg, r.output_quantity, r.unit))}{" "}
                        kg por kg recibido
                      </TableCell>
                      <TableCell>
                        <Button
                          className="neutral"
                          onClick={() => M({ kind: "rule", rule: r })}
                        >
                          Editar
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </PaginatedTableContainer>
        </section>
      )}
      {tab === "history" && (
        <section className="panel">
          <div className="inventory-filters">
            <Select
              label="Producto"
              required={false}
              value={historyProduct}
              onChange={(e) => {
                HP(e.target.value);
                P(0);
              }}
            >
              <option value="">Todos</option>
              {(data.catalogGroups || [])
                .filter((p) => p.tracked)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.measurement_unit})
                  </option>
                ))}
            </Select>
            <Select
              label="Proveedor"
              required={false}
              value={supplier}
              onChange={(e) => {
                SUP(e.target.value);
                P(0);
              }}
            >
              <option value="">Todos</option>
              {data.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <Select
              label="Movimiento"
              required={false}
              value={kind}
              onChange={(e) => {
                K(e.target.value);
                P(0);
              }}
            >
              <option value="">Todos</option>
              {Object.entries(kinds).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </div>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <SortHeader
                  labels={[
                    "Fecha",
                    "Tipo",
                    "Proveedor",
                    "Producto",
                    "Cantidad",
                    "Compra COP",
                    "Saldo",
                    "Observaciones",
                    "Registrado por",
                  ]}
                  keys={[
                    "occurred_on",
                    "kind",
                    "supplier",
                    "product_name",
                    "quantity",
                    "total_cost",
                    "balance_after",
                    "notes",
                    "actor",
                  ]}
                  sort={sort}
                  changeSort={changeSort}
                />
              </TableHead>
              <TableBody>
                {history.rows.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell>{String(m.occurred_on).slice(0, 10)}</TableCell>
                    <TableCell>{kinds[m.kind]}</TableCell>
                    <TableCell>{m.supplier || "—"}</TableCell>
                    <TableCell>{m.product_name || "Piña entera"}</TableCell>
                    <TableCell>
                      {qty(m.quantity)} {m.measurement_unit}
                    </TableCell>
                    <TableCell>
                      {m.total_cost === null ? "—" : money(m.total_cost)}
                    </TableCell>
                    <TableCell>
                      {qty(m.balance_after)} {m.measurement_unit}
                    </TableCell>
                    <TableCell>{m.notes}</TableCell>
                    <TableCell>{m.actor}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePagination
            component="div"
            count={history.total}
            page={page}
            rowsPerPage={size}
            onRowsPerPageChange={(event) => {
              SIZE(Number(event.target.value));
              P(0);
            }}
            onPageChange={(_, n) => P(n)}
            labelRowsPerPage="Movimientos por página"
            labelDisplayedRows={({ from, to, count }) =>
              `${from}–${to} de ${count}`
            }
            getItemAriaLabel={(t) =>
              t === "next" ? "Página siguiente" : "Página anterior"
            }
          />
        </section>
      )}
      {modal && (
        <Modal
          title={
            modal.kind === "rule"
              ? "Configurar merma"
              : modal.kind === "equivalence"
                ? "Equivalencia en kilos"
                : kinds[modal.kind]
          }
          onClose={() => M(null)}
        >
          {modal.kind === "equivalence" ? (
            <EquivalenceForm data={data} onSaved={done} />
          ) : modal.kind === "rule" ? (
            <RuleForm data={data} initial={modal.rule} onSaved={done} />
          ) : (
            <MovementForm
              data={data}
              initialKind={modal.kind}
              initialLot={modal.lot}
              onSaved={done}
            />
          )}
        </Modal>
      )}
    </>
  );
}
function RuleForm({ data, initial, onSaved }: any) {
  const [product, P] = useState(initial?.product_id || ""),
    [lossProduct, LP] = useState(initial?.catalog_product_id || ""),
    [maturity, M] = useState(initial?.maturity || "en_punto"),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  const selected = data.products.find((p) => p.id === product);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        B(true);
        E("");
        try {
          await api("/inventory/rules", {
            method: "PUT",
            body: {
              productId: product,
              maturity,
              rawUnit: "kg",
              lossKgPerKg: Number(f.get("loss")),
              active: true,
            },
          });
          await onSaved();
        } catch (e) {
          E(e.message);
        } finally {
          B(false);
        }
      }}
    >
      {error && <Alert severity="error">{error}</Alert>}
      <Select
        label="Producto con merma"
        value={lossProduct}
        onChange={(e) => {
          LP(e.target.value);
          P("");
        }}
      >
        <option value="">Seleccionar producto</option>
        {data.catalogGroups
          .filter((g) => g.has_loss)
          .map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
      </Select>
      <Select
        label="Presentación"
        value={product}
        onChange={(e) => P(e.target.value)}
      >
        <option value="">Seleccionar</option>
        {data.products
          .filter(
            (p) =>
              p.has_loss &&
              p.catalog_product_id === lossProduct &&
              ["kg", "libra", "lb", "arroba"].includes(p.unit.toLowerCase()),
          )
          .filter(
            (p, n, all) =>
              all.findIndex(
                (v) =>
                  v.catalog_product_id === p.catalog_product_id &&
                  v.presentation === p.presentation,
              ) === n,
          )
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.presentation}
            </option>
          ))}
      </Select>
      <Maturity value={maturity} onChange={M} />
      <Field
        key={product + maturity}
        label="Merma por kilo recibido (kg)"
        type="number"
        min="0"
        max="0.999"
        step="0.001"
        name="loss"
        defaultValue={(() => {
          const preset = data.rules.find(
            (r) => r.product_id === product && r.maturity === maturity,
          );
          return preset
            ? lossOf(preset.raw_kg, preset.output_quantity, selected?.unit)
            : undefined;
        })()}
      />
      <p>
        0 significa sin pérdida. Por ejemplo, 0,2 kg de merma dejan 0,8 kg
        aprovechables por kilo recibido.
      </p>
      <Button type="submit" disabled={busy}>
        Guardar merma
      </Button>
    </form>
  );
}
function MovementForm({ data, initialKind, initialLot, onSaved }: any) {
  const [kind, K] = useState(initialKind),
    [maturity, M] = useState(initialLot?.maturity || "en_punto"),
    [supplier, S] = useState(""),
    [catalogId, CI] = useState(""),
    [yields, Y] = useState<any[]>([]),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    key = useRef(crypto.randomUUID());
  useEffect(
    () =>
      Y(
        initialLot && maturity === initialLot.maturity
          ? initialLot.yields.map((r) => ({
              productId: r.product_id,
              rawQuantity: Number(r.raw_kg),
              outputQuantity: Number(r.output_quantity),
            }))
          : data.rules
              .filter((r) => r.maturity === maturity && r.active)
              .map((r) => ({
                productId: r.product_id,
                rawQuantity: Number(r.raw_kg),
                outputQuantity: Number(r.output_quantity),
              })),
      ),
    [maturity],
  );
  const selectedCatalog = data.catalogGroups.find((p) => p.id === catalogId);
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Bogota",
  });
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        B(true);
        E("");
        try {
          if (kind === "lot") {
            await api(`/inventory/lots/${initialLot.id}`, {
              method: "PUT",
              body: { maturity, yields },
            });
            await onSaved();
            return;
          }
          await api("/inventory/movements", {
            method: "POST",
            headers: { "Idempotency-Key": key.current },
            body: {
              kind,
              catalogProductId: catalogId || undefined,
              unit: "kg",
              quantity: Number(f.get("quantity")),
              totalCost:
                kind === "purchase"
                  ? Math.round(Number(f.get("cost")) * 100)
                  : undefined,
              supplierId: supplier || undefined,
              supplierName: f.get("supplierName") || undefined,
              maturity,
              date: f.get("date"),
              notes: f.get("notes"),
            },
          });
          await onSaved();
        } catch (e) {
          E(e.message);
        } finally {
          B(false);
        }
      }}
    >
      {error && <Alert severity="error">{error}</Alert>}
      {initialKind === "consumption" && (
        <Select
          label="Tipo de salida"
          value={kind}
          onChange={(e) => K(e.target.value)}
        >
          <option value="consumption">Salida manual</option>
          <option value="waste">Merma o pérdida</option>
        </Select>
      )}
      {kind !== "lot" && (
        <Select
          label="Producto a registrar"
          value={catalogId}
          onChange={(e) => CI(e.target.value)}
        >
          <option value="">Seleccionar producto</option>
          {data.catalogGroups.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      )}
      {kind !== "lot" && (
        <Field
          label={kind === "adjustment" ? "Conteo real (kg)" : "Cantidad (kg)"}
          name="quantity"
          type="number"
          min={kind === "adjustment" ? "0" : "0.001"}
          step="0.001"
        />
      )}
      {kind === "purchase" && (
        <>
          <Select
            label="Proveedor"
            required={false}
            value={supplier}
            onChange={(e) => S(e.target.value)}
          >
            <option value="">Nuevo proveedor</option>
            {data.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          {!supplier && (
            <Field name="supplierName" label="Nombre del proveedor" />
          )}
          <Field
            name="cost"
            label="Valor total de la compra (COP)"
            type="number"
            min="0.01"
            step="0.01"
          />
        </>
      )}
      {kind !== "lot" &&
        selectedCatalog?.has_loss &&
        ["purchase", "adjustment"].includes(kind) && (
          <>
            <Maturity value={maturity} onChange={M} />
            <p>
              La merma se toma automáticamente de Configuración según la
              madurez, sin modificarla en esta compra.
            </p>
          </>
        )}
      {kind === "lot" && (
        <>
          <Maturity value={maturity} onChange={M} />
          <h3>Merma de este ingreso</h3>
          <p>
            Se guardan con la compra. Si no los tienes, podrás recibir la piña;
            el descuento de los pedidos quedará pendiente de conciliación hasta
            configurar el rendimiento.
          </p>
          {yields.map((r, n) => {
            const p = data.products.find((p) => p.id === r.productId);
            return (
              <div key={r.productId} className="inventory-yield-row">
                <strong>
                  {p?.product_name || p?.name} · {p?.name} ({p?.unit})
                </strong>
                <Field
                  label="Merma por kg recibido (kg)"
                  type="number"
                  min="0"
                  max="0.999"
                  step="0.001"
                  value={
                    r.rawQuantity && r.outputQuantity
                      ? Number(
                          lossOf(
                            r.rawQuantity,
                            r.outputQuantity,
                            p?.unit,
                          ).toFixed(6),
                        )
                      : ""
                  }
                  onChange={(e) =>
                    Y(
                      yields.map((v, i) =>
                        i === n
                          ? {
                              ...v,
                              rawQuantity: 1,
                              outputQuantity:
                                e.target.value === ""
                                  ? ""
                                  : (1 - Number(e.target.value)) /
                                    weightFactor(p?.unit),
                            }
                          : v,
                      ),
                    )
                  }
                />
                <small>
                  {r.rawQuantity && r.outputQuantity
                    ? `${qty((Number(r.outputQuantity) * weightFactor(p?.unit)) / Number(r.rawQuantity))} kg aprovechables por kg recibido`
                    : "Configura primero la merma"}
                </small>
                <Button
                  className="danger"
                  onClick={() => Y(yields.filter((_, i) => i !== n))}
                >
                  Quitar
                </Button>
              </div>
            );
          })}
          <Select
            label="Agregar presentación al ingreso"
            value=""
            required={false}
            onChange={(e) => {
              if (e.target.value)
                Y([
                  ...yields,
                  {
                    productId: e.target.value,
                    rawQuantity: "",
                    outputQuantity: "",
                  },
                ]);
            }}
          >
            <option value="">Seleccionar presentación de piña</option>
            {data.products
              .filter(
                (p) =>
                  !p.stock_tracked &&
                  !yields.some((r) => r.productId === p.id) &&
                  ["kg", "libra", "lb", "arroba"].includes(
                    p.unit.toLowerCase(),
                  ),
              )
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.product_name || p.name} · {p.presentation} ({p.unit})
                </option>
              ))}
          </Select>
        </>
      )}
      {kind !== "lot" && (
        <>
          <Field
            label="Fecha"
            name="date"
            type="date"
            max={today}
            defaultValue={today}
          />
          <Field
            label="Observaciones o motivo"
            name="notes"
            required={kind !== "purchase"}
            multiline
            rows={2}
          />
        </>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? "Registrando…" : "Guardar movimiento"}
      </Button>
    </form>
  );
}

function EquivalenceForm({ data, onSaved }: any) {
  const [product, P] = useState(""),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  const preset = data.equivalences.find((e) => e.product_id === product);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        B(true);
        try {
          await api("/inventory/equivalences", {
            method: "PUT",
            body: { productId: product, kgPerUnit: Number(f.get("kg")) },
          });
          await onSaved();
        } catch (e) {
          E(e.message);
        } finally {
          B(false);
        }
      }}
    >
      {error && <Alert severity="error">{error}</Alert>}
      <p>
        Los kilos, libras y arrobas se convierten automáticamente. Para otras
        unidades indica su peso real.
      </p>
      <Select
        label="Presentación y unidad de venta"
        value={product}
        onChange={(e) => P(e.target.value)}
      >
        <option value="">Seleccionar</option>
        {data.products
          .filter(
            (p) =>
              !["kg", "lb", "libra", "arroba"].includes(p.unit.toLowerCase()),
          )
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.product_name} · {p.name} ({p.unit})
            </option>
          ))}
      </Select>
      <Field
        key={product}
        label="Kilogramos por unidad vendida"
        name="kg"
        type="number"
        min="0.001"
        step="0.001"
        defaultValue={preset?.kg_per_unit}
      />
      <Button type="submit" disabled={busy}>
        Guardar equivalencia
      </Button>
    </form>
  );
}
