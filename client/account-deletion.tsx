import React, { useState } from "react";
import Typography from "@mui/material/Typography";
import Alert from "@mui/material/Alert";
import { Modal, Field, Button } from "./ui";
import { AppleWebButton } from "./apple-web";
import { nativeIOS, nativeApp, NativeBridge } from "./native";
import { api } from "./offline";

export function AccountDeletion({ user, onDeleted }: any) {
  const [open, O] = useState(false),
    [confirmation, C] = useState(""),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  const finish = async () => {
    O(false);
    await onDeleted();
  };
  return (
    <>
      <Typography variant="h6" sx={{ mt: 3 }}>
        Mi cuenta
      </Typography>
      <p>
        <a
          href="https://delipina-app-z9br.onrender.com/privacidad.html"
          target="_blank"
          rel="noreferrer"
        >
          Política de privacidad
        </a>{" "}
        ·{" "}
        <a
          href="https://delipina-app-z9br.onrender.com/soporte.html"
          target="_blank"
          rel="noreferrer"
        >
          Soporte
        </a>
      </p>
      <Button
        color="error"
        variant="outlined"
        onClick={() => {
          O(true);
          C("");
          E("");
        }}
      >
        Eliminar mi cuenta
      </Button>
      {open && (
        <Modal
          title="Eliminar mi cuenta"
          onClose={() => {
            if (!busy) O(false);
          }}
        >
          <Typography>
            Se desactivará tu acceso y se cerrarán tus sesiones. La eliminación
            de tus datos de acceso se completa después de 20 días. Si necesitas
            cancelar la solicitud antes, contacta a soporte.
          </Typography>
          <Typography sx={{ my: 1 }}>
            Los pedidos y comprobantes necesarios para atender operaciones y
            obligaciones del negocio pueden conservarse; tu perfil se anonimiza
            cuando el historial impide eliminarlo. Los pedidos automáticos se
            detienen.
          </Typography>
          {user.role === "admin" && (
            <Alert severity="info">
              Debe quedar otro administrador activo para continuar operando el
              negocio.
            </Alert>
          )}
          {user.appleLinked && (
            <Typography sx={{ my: 1 }}>
              Confirma con la misma cuenta Apple. Revocaremos su autorización
              antes de desactivar tu acceso.
            </Typography>
          )}
          <Field
            label="Escribe ELIMINAR para confirmar"
            value={confirmation}
            onChange={(e) => C(e.target.value)}
          />
          {error && <Alert severity="error">{error}</Alert>}
          {confirmation === "ELIMINAR" && user.appleLinked && !nativeApp ? (
            <AppleWebButton
              deleting
              onSuccess={finish}
              onError={(e) => E(e.message)}
            />
          ) : (
            <Button
              color="error"
              disabled={confirmation !== "ELIMINAR" || busy}
              onClick={async () => {
                B(true);
                E("");
                try {
                  if (user.appleLinked) {
                    if (!nativeIOS)
                      throw Error(
                        "Confirma la eliminación con Apple desde la web de Delipiña o un iPhone.",
                      );
                    await NativeBridge.signInApple({ deleteAccount: true });
                  } else
                    await api("/auth/account/delete", {
                      method: "POST",
                      body: { confirmation },
                    });
                  await finish();
                } catch (e) {
                  E(e.message);
                } finally {
                  B(false);
                }
              }}
            >
              {busy ? "Procesando…" : "Confirmar eliminación"}
            </Button>
          )}
        </Modal>
      )}
    </>
  );
}
