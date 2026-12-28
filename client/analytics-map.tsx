import { PaginatedTableContainer } from "./table-pagination";
import React, { useState } from "react";
import { GoogleMapCanvas } from "./google-map-canvas";
import { Select } from "./ui";
import { analysisMapRows, metropolitanViewport } from "../shared/analytics-map";
export function AnalyticsMap({ rows = [], unmappedOrders = 0, money }: any) {
  const [scope, S] = useState("metro");
  const selected = analysisMapRows(rows, scope),
    cities = [...new Set(rows.map((r) => r.city))].sort() as string[];
  const points = selected.map((r) => ({
    lat: Number(r.lat),
    lng: Number(r.lng),
    label: String(r.count),
    title: `${r.city}: ${r.count} pedidos aceptados`,
    details: `${r.city}\nPedidos aceptados: ${r.count}\nValor aceptado: ${money(r.total)}`,
  }));
  return (
    <section className="panel chart-panel analytics-map-panel">
      <h2>Pedidos aceptados por ciudad</h2>
      <Select
        label="Vista del mapa"
        value={scope}
        onChange={(e) => S(e.target.value)}
      >
        <option value="metro">Área metropolitana</option>
        <option value="all">Todas las ciudades</option>
        {scope !== "metro" && scope !== "all" && !cities.includes(scope) && (
          <option value={scope}>{scope} (sin datos en el periodo)</option>
        )}
        {cities.map((city) => (
          <option key={city} value={city}>
            {city}
          </option>
        ))}
      </Select>
      <p>
        Bucaramanga, Floridablanca, Piedecuesta y Girón como vista inicial. El
        marcador indica la cantidad de pedidos; selecciónalo para ver su valor.
      </p>
      <GoogleMapCanvas
        points={points}
        viewport={scope === "metro" ? metropolitanViewport : undefined}
        singlePointZoom={12}
        label="Mapa de pedidos aceptados por ciudad"
      />
      {!selected.length && (
        <p>Sin pedidos con ubicación en esta vista y periodo.</p>
      )}
      {!!unmappedOrders && (
        <p>
          {unmappedOrders} pedidos aceptados sin ubicación disponible no se
          representan en el mapa.
        </p>
      )}
      <details>
        <summary>Ver datos del mapa</summary>
        <PaginatedTableContainer>
          <table className="chart-data">
            <thead>
              <tr>
                <th>Ciudad</th>
                <th>Pedidos</th>
                <th>Valor aceptado</th>
              </tr>
            </thead>
            <tbody>
              {selected.map((r) => (
                <tr key={r.city}>
                  <td>{r.city}</td>
                  <td>{r.count}</td>
                  <td data-sort-value={Number(r.total)}>{money(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </PaginatedTableContainer>
      </details>
    </section>
  );
}
