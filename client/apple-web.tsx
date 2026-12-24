import React, { useEffect, useState } from "react";
import Button from "@mui/material/Button";
import AppleIcon from "@mui/icons-material/Apple";
import { api } from "./offline";
import { nativeApp } from "./native";

let sdk: Promise<void>;
function loadApple() {
  return (sdk ||= new Promise<void>((resolve, reject) => {
    if ((window as any).AppleID) return resolve();
    const script = document.createElement("script");
    script.src =
      "https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/es_ES/appleid.auth.js";
    script.onload = () => resolve();
    script.onerror = () => {
      sdk = undefined;
      reject(Error("No se pudo cargar Apple. Intenta nuevamente."));
    };
    document.head.appendChild(script);
  }));
}
export function AppleWebButton({
  linking = false,
  deleting = false,
  onSuccess,
  onError,
}: {
  linking?: boolean;
  deleting?: boolean;
  onSuccess: (user: any) => Promise<void> | void;
  onError: (error: Error) => void;
}) {
  const [challenge, setChallenge] = useState<any>(null);
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (nativeApp) return;
    let live = true;
    setChallenge(null);
    (async () => {
      const config = await api("/config");
      if (!config.appleWeb || !live) return;
      setAvailable(true);
      await loadApple();
      const next = await api("/auth/apple/challenge", {
        method: "POST",
        body: { platform: "web" },
      });
      if (live) setChallenge({ ...next, created: Date.now() });
    })().catch((e) => {
      if (live) onError(e);
    });
    return () => {
      live = false;
    };
  }, [attempt]);
  if (nativeApp || !available) return null;
  return (
    <Button
      variant="contained"
      disabled={!challenge || busy}
      sx={{
        backgroundColor: "#000",
        color: "#fff",
        "&:hover": { backgroundColor: "#222" },
        mt: 1,
      }}
      onClick={async () => {
        if (Date.now() - challenge.created > 240000) {
          retry((n) => n + 1);
          onError(
            Error("Renovando acceso con Apple; vuelve a pulsar el botón."),
          );
          return;
        }
        setBusy(true);
        try {
          const apple = (window as any).AppleID.auth;
          apple.init({
            clientId: challenge.clientId,
            redirectURI: challenge.redirectURI,
            scope: "name email",
            state: challenge.state,
            nonce: challenge.nonce,
            usePopup: true,
          });
          const result = await apple.signIn();
          if (result.authorization?.state !== challenge.state)
            throw Error("Respuesta de Apple no válida");
          const name = [
            result.user?.name?.firstName,
            result.user?.name?.lastName,
          ]
            .filter(Boolean)
            .join(" ");
          const user = await api(
            deleting ? "/auth/apple/delete" : "/auth/apple",
            {
              method: "POST",
              body: {
                nonce: challenge.nonce,
                state: result.authorization.state,
                code: result.authorization.code,
                name,
                confirmation: deleting ? "ELIMINAR" : undefined,
              },
            },
          );
          await onSuccess(user);
        } catch (e) {
          if (
            e?.error !== "popup_closed_by_user" &&
            e?.error !== "user_cancelled_authorize"
          )
            onError(
              e instanceof Error
                ? e
                : Error(
                    "No fue posible ingresar con Apple. Intenta nuevamente.",
                  ),
            );
        } finally {
          setBusy(false);
          retry((n) => n + 1);
        }
      }}
    >
      <AppleIcon sx={{ mr: 1 }} />
      {busy
        ? "Conectando…"
        : deleting
          ? "Eliminar mi cuenta con Apple"
          : linking
            ? "Vincular Apple"
            : "Ingresa con Apple"}
    </Button>
  );
}
