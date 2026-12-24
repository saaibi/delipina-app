import React, { useEffect, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import { useMapVisible } from "./google-maps";
import {
  mapsHost,
  mapsChannel,
  validMapMessage,
  mapPoint,
} from "../shared/maps-bridge";
export function HostedMap({ kind, options, onChange }: any) {
  const frame = useRef<HTMLIFrameElement>(null),
    host = useRef<HTMLDivElement>(null);
  const [id] = useState(() => crypto.randomUUID()),
    [height, H] = useState(580),
    [error, E] = useState("");
  const visible = useMapVisible(host),
    current = useRef({ options, onChange });
  current.current = { options, onChange };
  const [loaded, L] = useState(false);
  useEffect(() => {
    if (!visible) return;
    let active = true,
      ready = false,
      browserKey: string | undefined;
    const send = () => {
      if (active && ready && browserKey)
        frame.current?.contentWindow?.postMessage(
          {
            channel: mapsChannel,
            id,
            type: "update",
            payload: { kind, options: current.current.options, browserKey },
          },
          mapsHost,
        );
    };
    const timer = setTimeout(
      () =>
        E(
          "No fue posible cargar el mapa. Revisa tu conexión e intenta nuevamente.",
        ),
      30000,
    );
    const receive = (event: MessageEvent) => {
      if (
        event.origin !== mapsHost ||
        event.source !== frame.current?.contentWindow ||
        !validMapMessage(event.data, id)
      )
        return;
      const { type, payload } = event.data;
      if (type === "ready") {
        clearTimeout(timer);
        ready = true;
        L(true);
        send();
      }
      if (type === "point") {
        const point = mapPoint(payload);
        if (point) current.current.onChange?.(point);
      }
      if (type === "height" && kind === "picker" && Number.isFinite(payload))
        H(Math.min(1200, Math.max(350, Math.ceil(payload))));
    };
    window.addEventListener("message", receive);
    import("./offline")
      .then(({ api }) => api("/maps/config"))
      .then((config) => {
        if (!active) return;
        if (!config.browserKey)
          throw Error("Google Maps está pendiente de configuración.");
        browserKey = config.browserKey;
        send();
      })
      .catch((e) => active && E(e.message));
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("message", receive);
    };
  }, [visible, id, kind]);
  useEffect(() => {
    if (!loaded) return;
    let live = true;
    import("./offline")
      .then(({ api }) => api("/maps/config"))
      .then((config) => {
        if (live)
          frame.current?.contentWindow?.postMessage(
            {
              channel: mapsChannel,
              id,
              type: "update",
              payload: { kind, options, browserKey: config.browserKey },
            },
            mapsHost,
          );
      })
      .catch((e) => live && E(e.message));
    return () => {
      live = false;
    };
  }, [loaded, JSON.stringify(options)]);
  return (
    <div ref={host}>
      {error && <Alert severity="info">{error}</Alert>}
      {visible && (
        <iframe
          ref={frame}
          title={
            kind === "picker"
              ? "Seleccionar ubicación con Google Maps"
              : options.label || "Mapa Google del recorrido"
          }
          src={`${mapsHost}/maps-native.html#${id}`}
          referrerPolicy="strict-origin-when-cross-origin"
          className={
            kind === "canvas"
              ? options.className || "complete-route-map"
              : undefined
          }
          style={{
            width: "100%",
            border: 0,
            ...(kind === "picker" ? { height } : {}),
          }}
        />
      )}
    </div>
  );
}
