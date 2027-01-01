import React, { useEffect, useRef, useState } from "react";
import { api } from "./offline";
import { Modal } from "./ui";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  DialogActions,
  MenuItem,
  Pagination,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import Campaign from "@mui/icons-material/Campaign";
import Send from "@mui/icons-material/Send";
import Replay from "@mui/icons-material/Replay";

const audiences = {
  all: "Todos",
  clients: "Clientes",
  staff: "Usuarios",
  selected: "Personas específicas",
};
const stamp = (s: string) => new Date(s).toLocaleString("es-CO");
function Content({ value }: any) {
  return (
    <Stack spacing={2}>
      {value.message && (
        <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          {value.message}
        </Typography>
      )}
      <Box
        component="img"
        src={value.image_url}
        alt={value.title}
        sx={{
          width: "100%",
          height: "auto",
          maxHeight: "65dvh",
          objectFit: "contain",
          borderRadius: 2,
        }}
      />
    </Stack>
  );
}
export function AnnouncementViewer({ value, onClose }: any) {
  const [busy, B] = useState(false),
    [error, E] = useState("");
  const close = async () => {
    if (busy) return;
    B(true);
    E("");
    try {
      await api("/announcements/" + value.id + "/close", { method: "POST" });
      onClose();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  };
  useEffect(() => {
    const remaining = +new Date(value.expires_at) - Date.now();
    const timer = setTimeout(onClose, Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [value.id, value.expires_at]);
  return (
    <Modal title={value.title} onClose={close}>
      <Content value={value} />
      {error && <Alert severity="error">{error}</Alert>}
      <DialogActions>
        <Button onClick={close} disabled={busy}>
          {busy ? "Guardando…" : "Cerrar"}
        </Button>
      </DialogActions>
    </Modal>
  );
}
export function AnnouncementsManager({ onClose }: any) {
  const [tab, T] = useState(0),
    [title, TT] = useState(""),
    [message, M] = useState(""),
    [audience, A] = useState("all"),
    [selected, S] = useState<any[]>([]),
    [people, P] = useState<any[]>([]),
    [image, I] = useState(""),
    [error, E] = useState(""),
    [success, OK] = useState(""),
    [busy, B] = useState(false),
    [page, PG] = useState(1),
    [history, H] = useState<any>({ rows: [], total: 0 }),
    [loading, L] = useState(false),
    [preview, V] = useState<any>(null),
    [resend, R] = useState<any>(null),
    [revision, REV] = useState(0);
  const key = useRef(crypto.randomUUID()),
    lock = useRef(false);
  useEffect(() => {
    let active = true;
    api("/announcements/recipients")
      .then((p) => {
        if (active) P(p);
      })
      .catch((e) => {
        if (active) E(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (tab !== 1) return;
    let active = true;
    L(true);
    api("/announcements/history?page=" + page)
      .then((r) => {
        if (active) H(r);
      })
      .catch((e) => {
        if (active) E(e.message);
      })
      .finally(() => {
        if (active) L(false);
      });
    return () => {
      active = false;
    };
  }, [tab, page, revision]);
  const count = people.filter(
    (p) =>
      audience === "all" ||
      (audience === "clients" &&
        ["client", "client_member"].includes(p.role)) ||
      (audience === "staff" && !["client", "client_member"].includes(p.role)) ||
      (audience === "selected" && selected.some((s) => s.id === p.id)),
  ).length;
  async function photo(file?: File) {
    if (!file) return;
    E("");
    if (file.size > 1500000) {
      E("Usa una imagen JPG, PNG o WebP de hasta 1,5 MB");
      return;
    }
    try {
      const value = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      I(value);
    } catch {
      E("No se pudo cargar la imagen");
    }
  }
  async function send(source?: any) {
    if (lock.current) return;
    lock.current = true;
    B(true);
    E("");
    OK("");
    try {
      const result = await api("/announcements", {
        method: "POST",
        body: source
          ? { requestKey: source.key, sourceId: source.id }
          : {
              requestKey: key.current,
              title,
              message,
              audience,
              selectedIds: selected.map((p) => p.id),
              image: image.split(",")[1],
            },
      });
      key.current = crypto.randomUUID();
      R(null);
      OK(
        "Anuncio enviado a " +
          result.recipients +
          " destinatarios. Vigencia: 24 horas.",
      );
      if (!source) {
        TT("");
        M("");
        I("");
        S([]);
        A("all");
      }
      PG(1);
      REV((n) => n + 1);
      T(1);
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
      lock.current = false;
    }
  }
  return (
    <Modal
      title="Anuncios"
      wide
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <Tabs
        value={tab}
        onChange={(_, v) => {
          T(v);
          E("");
        }}
        sx={{ mb: 2 }}
      >
        <Tab label="Crear" />
        <Tab label="Historial" />
      </Tabs>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {success && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {success}
        </Alert>
      )}
      {tab === 0 ? (
        <Stack
          component="form"
          spacing={2}
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <TextField
            label="Título"
            required
            value={title}
            onChange={(e) => TT(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 120 } }}
            disabled={busy}
          />
          <TextField
            label="Mensaje (opcional)"
            multiline
            minRows={2}
            value={message}
            onChange={(e) => M(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 2000 } }}
            disabled={busy}
          />
          <TextField
            select
            label="Enviar a"
            value={audience}
            onChange={(e) => A(e.target.value)}
            disabled={busy}
          >
            {Object.entries(audiences).map(([v, label]) => (
              <MenuItem key={v} value={v}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          {audience === "selected" && (
            <Autocomplete
              multiple
              options={people}
              value={selected}
              onChange={(_, v) => S(v)}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              getOptionLabel={(p) => p.name + " · " + p.email}
              disabled={busy}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Selecciona personas"
                  placeholder="Buscar nombre o correo"
                />
              )}
            />
          )}
          <Typography variant="body2" color="text.secondary">
            {count} destinatarios activos · Visible durante 24 horas o hasta que
            cada persona lo cierre. Clientes incluye a los usuarios de sus
            negocios; Usuarios corresponde al personal interno.
          </Typography>
          <Button component="label" variant="outlined" disabled={busy}>
            Cargar imagen
            <input
              hidden
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                void photo(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </Button>
          {image && (
            <Box
              component="img"
              src={image}
              alt="Vista previa del anuncio"
              sx={{ maxHeight: 320, width: "100%", objectFit: "contain" }}
            />
          )}
          <Button
            type="submit"
            variant="contained"
            startIcon={<Send />}
            disabled={busy || !image || !title.trim() || !count}
          >
            {busy ? "Enviando…" : "Enviar anuncio"}
          </Button>
        </Stack>
      ) : (
        <Stack spacing={2}>
          {loading ? (
            <CircularProgress size={24} />
          ) : history.rows.length === 0 ? (
            <Typography>No hay anuncios enviados.</Typography>
          ) : (
            history.rows.map((row) => (
              <Paper key={row.id} variant="outlined" sx={{ p: 2 }}>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: "center" }}
                >
                  <Campaign color="primary" />
                  <Typography sx={{ flex: 1, fontWeight: 700 }}>
                    {row.title}
                  </Typography>
                  <Chip
                    size="small"
                    label={
                      new Date(row.expires_at) > new Date()
                        ? "Vigente"
                        : "Vencido"
                    }
                  />
                </Stack>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ my: 1 }}
                >
                  {stamp(row.created_at)} · {audiences[row.audience]} ·{" "}
                  {row.recipients} destinatarios · {row.viewed} cerrados
                </Typography>
                <Stack direction="row" spacing={1}>
                  <Button
                    disabled={busy}
                    onClick={() => {
                      B(true);
                      api("/announcements/" + row.id)
                        .then(V)
                        .catch((e) => E(e.message))
                        .finally(() => B(false));
                    }}
                  >
                    Ver anuncio
                  </Button>
                  <Button
                    startIcon={<Replay />}
                    disabled={busy}
                    onClick={() => R({ ...row, key: crypto.randomUUID() })}
                  >
                    Reenviar
                  </Button>
                </Stack>
              </Paper>
            ))
          )}
          {history.total > 10 && (
            <Pagination
              count={Math.ceil(history.total / 10)}
              page={page}
              onChange={(_, v) => PG(v)}
              color="primary"
              showFirstButton
              showLastButton
              sx={{ alignSelf: "center" }}
            />
          )}
        </Stack>
      )}
      {preview && (
        <Modal title={preview.title} onClose={() => V(null)}>
          <Content value={preview} />
        </Modal>
      )}
      {resend && (
        <Modal
          title="Reenviar anuncio"
          onClose={() => {
            if (!busy) R(null);
          }}
        >
          <Typography>
            ¿Enviar nuevamente «{resend.title}» a{" "}
            {audiences[resend.audience].toLowerCase()}? Se notificará a los
            destinatarios activos y tendrá una nueva vigencia de 24 horas.
          </Typography>
          <DialogActions>
            <Button disabled={busy} onClick={() => R(null)}>
              Cancelar
            </Button>
            <Button
              disabled={busy}
              variant="contained"
              onClick={() => void send(resend)}
            >
              Reenviar
            </Button>
          </DialogActions>
        </Modal>
      )}
    </Modal>
  );
}
