import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Providers } from "./ui";
import { WebLocationPicker } from "./location-picker";
import { WebGoogleMapCanvas } from "./google-map-canvas";
import { setHostedMapsKey } from "./google-maps";
import {
  mapsChannel,
  validMapMessage,
  allowedMapParent,
  mapPoint,
} from "../shared/maps-bridge";
import "./style.css";
const id = location.hash.slice(1);
function MapEntry() {
  const [data, S] = useState<any>(null);
  useEffect(() => {
    let parentOrigin: string | undefined;
    const send = (type: string, payload?: any) => {
      if (parentOrigin)
        window.parent.postMessage(
          { channel: mapsChannel, id, type, payload },
          parentOrigin === "null" ? "*" : parentOrigin,
        );
    };
    const receive = (event: MessageEvent) => {
      if (
        event.source !== window.parent ||
        !(
          allowedMapParent(event.origin) ||
          ((import.meta as any).env.DEV && event.origin === location.origin)
        ) ||
        !validMapMessage(event.data, id) ||
        event.data.type !== "update"
      )
        return;
      const payload = event.data.payload;
      if (
        !payload ||
        !["picker", "canvas"].includes(payload.kind) ||
        !payload.options ||
        typeof payload.browserKey !== "string" ||
        payload.browserKey.length > 200
      )
        return;
      parentOrigin = event.origin;
      setHostedMapsKey(payload.browserKey);
      S({
        ...payload,
        onChange: (point: any) => {
          const p = mapPoint(point);
          if (p) send("point", p);
        },
      });
    };
    window.addEventListener("message", receive);
    const observer = new ResizeObserver(() =>
      send("height", document.getElementById("root")!.scrollHeight + 12),
    );
    observer.observe(document.getElementById("root")!);
    // Ready contains only a correlation ID, never credentials or location data.
    window.parent.postMessage({ channel: mapsChannel, id, type: "ready" }, "*");
    return () => {
      window.removeEventListener("message", receive);
      observer.disconnect();
    };
  }, []);
  if (!data) return <p>Cargando mapa…</p>;
  return (
    <Providers>
      {data.kind === "picker" ? (
        <WebLocationPicker {...data.options} onChange={data.onChange} />
      ) : (
        <>
          <style>{`.complete-route-map{height:100vh;min-height:250px;margin:0;border:0;border-radius:0}`}</style>
          <WebGoogleMapCanvas
            {...data.options}
            className="complete-route-map"
          />
        </>
      )}
    </Providers>
  );
}
if (/^[a-f0-9-]{36}$/.test(id) && window.parent !== window)
  createRoot(document.getElementById("root")!).render(<MapEntry />);
