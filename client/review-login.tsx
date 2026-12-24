import React, { useState } from "react";
import {
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  MenuItem,
  Alert,
  Stack,
} from "@mui/material";
import { api } from "./offline";
export function ReviewLogin({
  onSuccess,
}: {
  onSuccess: (user: any) => Promise<void>;
}) {
  const [open, O] = useState(false),
    [email, E] = useState(""),
    [password, P] = useState(""),
    [role, R] = useState("admin"),
    [error, X] = useState(""),
    [busy, B] = useState(false);
  return (
    <>
      <Button
        variant="outlined"
        onClick={() => O(true)}
        sx={{
          mt: 2,
          color: "#fff",
          borderColor: "#ffffff99",
          "&:hover": { borderColor: "#fff", backgroundColor: "#ffffff14" },
        }}
      >
        Acceso de demostración
      </Button>
      <Dialog
        open={open}
        onClose={() => !busy && O(false)}
        fullWidth
        maxWidth="xs"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            B(true);
            X("");
            try {
              await onSuccess(
                await api("/auth/demo", {
                  method: "POST",
                  body: { email, password, role },
                }),
              );
              O(false);
            } catch (e: any) {
              X(e.message || "No se pudo ingresar");
            } finally {
              B(false);
            }
          }}
        >
          <DialogTitle>Explorar Delipiña</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Alert severity="info">
                Datos ficticios en un entorno separado. Las operaciones no
                afectan al negocio ni envían pagos o notificaciones reales.
              </Alert>
              <TextField
                label="Correo de demostración"
                value={email}
                onChange={(e) => E(e.target.value)}
                type="email"
                autoComplete="username"
                required
                fullWidth
              />
              <TextField
                label="Contraseña"
                value={password}
                onChange={(e) => P(e.target.value)}
                type="password"
                autoComplete="current-password"
                required
                fullWidth
              />
              <TextField
                select
                label="Perfil"
                value={role}
                onChange={(e) => R(e.target.value)}
                fullWidth
              >
                <MenuItem value="admin">Administrador</MenuItem>
                <MenuItem value="client">Cliente</MenuItem>
                <MenuItem value="preparation">Planta</MenuItem>
                <MenuItem value="courier">Mensajero</MenuItem>
              </TextField>
              {error && <Alert severity="error">{error}</Alert>}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => O(false)} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy} variant="contained">
              {busy ? "Ingresando…" : "Ingresar"}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
}
