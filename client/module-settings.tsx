import React, { useEffect, useState } from "react";
import Switch from "@mui/material/Switch";
import FormControlLabel from "@mui/material/FormControlLabel";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { Button } from "./ui";
import { api } from "./offline";
import { enabledModules, featureLabels } from "../shared/modules";
export function ModuleSettings({ settings, onSaved }: any) {
  const [flags, F] = useState(() => enabledModules(settings)),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [saved, S] = useState(false);
  useEffect(() => F(enabledModules(settings)), [settings]);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        B(true);
        E("");
        S(false);
        try {
          await api("/settings/modules", {
            method: "PUT",
            body: { enabledModules: flags },
          });
          await onSaved();
          S(true);
        } catch (e) {
          E(e.message);
        } finally {
          B(false);
        }
      }}
    >
      <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
        Módulos de Delipiña
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Se aplica a todos los usuarios. Los permisos por rol siguen vigentes.
        Desactivar un módulo conserva su historial. Ajustes y el acceso a la
        cuenta permanecen disponibles.
      </Typography>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2,minmax(0,1fr))",
            lg: "repeat(3,minmax(0,1fr))",
            xl: "repeat(4,minmax(0,1fr))",
          },
          gap: 1.5,
        }}
      >
        {Object.entries(featureLabels).map(([key, name]) => (
          <FormControlLabel
            key={key}
            control={
              <Switch
                checked={flags[key]}
                disabled={busy}
                onChange={(_, v) => {
                  F({ ...flags, [key]: v });
                  S(false);
                }}
              />
            }
            label={String(name)}
            labelPlacement="start"
            sx={{
              flexDirection: "row-reverse !important",
              m: 0,
              px: 1.5,
              py: 0.75,
              minHeight: 52,
              gap: 1,
              justifyContent: "space-between",
              bgcolor: "#f4f6f1",
              borderRadius: 2,
            }}
          />
        ))}
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {saved && <Alert severity="success">Módulos actualizados</Alert>}
      <div className="actions" style={{ marginTop: 20 }}>
        <Button type="submit" disabled={busy}>
          {busy ? "Guardando…" : "Guardar módulos"}
        </Button>
      </div>
    </form>
  );
}
