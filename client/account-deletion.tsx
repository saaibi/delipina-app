import React, { useState } from "react";
import Typography from "@mui/material/Typography";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Divider from "@mui/material/Divider";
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
      <Box
        component="section"
        aria-labelledby="my-account-title"
        sx={{ mt: 3 }}
      >
        <Typography
          id="my-account-title"
          variant="h6"
          component="h2"
          sx={{ mb: 2 }}
        >
          Mi cuenta
        </Typography>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
            gap: 2,
          }}
        >
          {[
            {
              title: "Ayuda y privacidad",
              links: [
                ["Política de privacidad", "privacidad.html"],
                ["Soporte", "soporte.html"],
              ],
            },
            {
              title: "Mapas",
              links: [
                ["Privacidad de mapas", "mapas-privacidad.html"],
                ["Condiciones de mapas", "mapas-condiciones.html"],
              ],
            },
          ].map((group) => (
            <Box
              key={group.title}
              sx={{
                p: 2,
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 2,
                minWidth: 0,
              }}
            >
              <Typography
                variant="subtitle2"
                component="h3"
                sx={{ fontWeight: 700, mb: 1 }}
              >
                {group.title}
              </Typography>
              <Box
                sx={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 1,
                }}
              >
                {group.links.map(([label, path]) => (
                  <Link
                    key={path}
                    href={`https://delipina-app-z9br.onrender.com/${path}`}
                    target="_blank"
                    rel="noreferrer"
                    color="primary"
                    underline="hover"
                    sx={{ py: 0.5, overflowWrap: "anywhere" }}
                  >
                    {label}
                  </Link>
                ))}
              </Box>
            </Box>
          ))}
        </Box>
        <Divider sx={{ my: 2.5 }} />
        <Box
          sx={{
            display: "flex",
            flexDirection: { xs: "column", sm: "row" },
            alignItems: { xs: "stretch", sm: "center" },
            justifyContent: "space-between",
            gap: 2,
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography
              variant="subtitle2"
              component="h3"
              sx={{ fontWeight: 700 }}
            >
              Gestión de la cuenta
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Solicita la eliminación de tu cuenta y tus datos de acceso.
            </Typography>
          </Box>
          <Button
            color="error"
            variant="outlined"
            sx={{ flexShrink: 0 }}
            onClick={() => {
              O(true);
              C("");
              E("");
            }}
          >
            Eliminar mi cuenta
          </Button>
        </Box>
      </Box>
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
