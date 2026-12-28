import { AccountDeletion } from "./account-deletion";
import { AppleWebButton } from "./apple-web";
import { nativeApp, nativeIOS, NativeBridge } from "./native";
import AppleIcon from "@mui/icons-material/Apple";
import { ModuleSettings } from "./module-settings";
import { LocationPicker } from "./location-picker";
import Slider from "@mui/material/Slider";
import Box from "@mui/material/Box";
import { readTextScale, saveTextScale } from "./text-scale";
import { FeedbackSnackbar } from "./feedback";
import { BranchManager } from "./branches";
import { MembersEditor } from "./members";
import { ProductCatalog } from "./product-editor";
import React, { useState } from "react";
import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import Typography from "@mui/material/Typography";
import Alert from "@mui/material/Alert";
import { TimePicker } from "@mui/x-date-pickers/TimePicker";
import dayjs from "dayjs";
import { Button, Field } from "./ui";
import { NotificationSettings } from "./push";
import { ManagementTable } from "./management";
import { api } from "./offline";
const days = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];
export function ScheduleEditor({ settings, onSaved }: any) {
  const [origin, ORIGIN] = useState(settings.origin || ""),
    [originCity, OC] = useState(settings.originCity || "Bucaramanga"),
    [originPoint, OP] = useState(
      settings.originLocation?.lat != null ? settings.originLocation : null,
    );
  const [week, W] = useState(() =>
      Object.fromEntries(
        days.map((_, i) => [
          i + 1,
          settings.weeklySchedule?.[i + 1] || {
            enabled: true,
            open: "06:00",
            close: "18:00",
            leadHours: settings.leadHours ?? 2,
          },
        ]),
      ),
    ),
    [error, E] = useState(""),
    [message, MSG] = useState(""),
    [busy, B] = useState(false);
  const change = (day, field, value) =>
    W((prev) => ({ ...prev, [day]: { ...prev[day], [field]: value } }));
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        B(true);
        E("");
        const b = Object.fromEntries(new FormData(e.currentTarget));
        try {
          await api("/settings", {
            method: "PUT",
            body: {
              origin,
              originCity,
              originLocation: originPoint,
              weeklySchedule: week,
            },
          });
          await onSaved();
          MSG("Horario actualizado");
        } catch (e) {
          E(e.message);
        } finally {
          B(false);
        }
      }}
    >
      <FeedbackSnackbar
        message={error || message}
        severity={error ? "error" : "success"}
        onClose={() => {
          E("");
          MSG("");
        }}
      />
      <Field
        label="Ciudad del origen"
        value={originCity}
        onChange={(e) => {
          OC(e.target.value);
          OP(null);
        }}
      />
      <Field
        label="Origen del reparto"
        value={origin}
        onChange={(e) => {
          ORIGIN(e.target.value);
          OP(null);
        }}
      />
      <LocationPicker
        address={origin}
        city={originCity}
        point={originPoint}
        onChange={OP}
      />
      {days.map((name, i) => {
        const d = week[i + 1];
        return (
          <div className="schedule-row" key={name}>
            <FormControlLabel
              sx={{ minWidth: 128, m: 0 }}
              control={
                <Switch
                  checked={d.enabled}
                  onChange={(_, v) => change(i + 1, "enabled", v)}
                />
              }
              label={name}
            />
            {(["open", "close"] as const).map((field) => (
              <TimePicker
                key={field}
                label={field === "open" ? "Apertura" : "Cierre"}
                disabled={!d.enabled}
                value={dayjs.tz("2026-01-05T" + d[field], "America/Bogota")}
                timezone="America/Bogota"
                onChange={(v) => {
                  if (v?.isValid()) change(i + 1, field, v.format("HH:mm"));
                }}
                slotProps={{ textField: { size: "small", fullWidth: true } }}
              />
            ))}
            <Field
              label="Anticipación (horas)"
              type="number"
              min="0"
              step="0.25"
              value={d.leadHours ?? settings.leadHours ?? 2}
              onChange={(e) =>
                change(
                  i + 1,
                  "leadHours",
                  e.target.value === "" ? "" : Number(e.target.value),
                )
              }
              size="small"
              disabled={!d.enabled}
            />
          </div>
        );
      })}
      <p>
        El horario determina la recepción de pedidos. La jornada contable se
        cierra automáticamente cuando terminan las entregas y administración
        confirma todos los cuadres.
      </p>
      <Button type="submit" disabled={busy}>
        {busy ? "Guardando…" : "Guardar horario"}
      </Button>
    </form>
  );
}
export function SettingsView({
  section = "general",
  user,
  push,
  settings,
  users,
  accounts = [],
  products,
  branches,
  onAction,
  onEditUser,
  onRemoveUser,
  onRestoreUser,
  onEditProduct,
  onToggleProduct,
  onRefresh,
  onShowGuide,
  onAccountDeleted,
}: any) {
  const admin = user.role === "admin";
  const [appleFeedback, AF] = useState("");
  const [appleBusy, AB] = useState(false);
  const [userTab, UT] = useState("staff");
  const [textScale, TS] = useState(readTextScale);
  return (
    <div className={section === "users" ? "settings-sections settings-sections-wide" : "settings-sections"}>
      {section === "general" && (
        <Box
          className="general-settings-grid"
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "minmax(0,1fr)",
              md: "repeat(2,minmax(0,1fr))",
            },
            gap: 2.5,
            alignItems: "start",
            "& > .panel": { m: 0, minWidth: 0 },
            "& > .settings-full": { gridColumn: "1 / -1" },
            "& .settings-card > .MuiTypography-h6": { mb: 1 },
          }}
        >
          {(!nativeApp || nativeIOS) && (
            <section className="panel settings-card">
              <Typography variant="h6" component="h2">
                Acceso con Apple
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Vincula Apple para ingresar y conservar tus datos y permisos.
              </Typography>
              <AppleWebButton
                linking
                onSuccess={() =>
                  AF(
                    "Cuenta de Apple vinculada. Ya puedes usarla para ingresar.",
                  )
                }
                onError={(e) => AF(e.message)}
              />
              {!nativeIOS && appleFeedback && (
                <Typography role="status" sx={{ mb: 2 }}>
                  {appleFeedback}
                </Typography>
              )}
              {nativeIOS && (
                <>
                  <Button
                    disabled={appleBusy}
                    className="neutral"
                    sx={{ mb: 2 }}
                    onClick={async () => {
                      AB(true);
                      AF("");
                      try {
                        await NativeBridge.signInApple();
                        AF(
                          "Cuenta de Apple vinculada. Ya puedes usarla para ingresar.",
                        );
                      } catch (e) {
                        AF(e.message || "No se pudo vincular Apple.");
                      } finally {
                        AB(false);
                      }
                    }}
                  >
                    <AppleIcon sx={{ mr: 1 }} />
                    {appleBusy ? "Vinculando…" : "Vincular Apple"}
                  </Button>
                  {appleFeedback && (
                    <Typography role="status" sx={{ mb: 2 }}>
                      {appleFeedback}
                    </Typography>
                  )}
                </>
              )}
            </section>
          )}
          <section className="panel settings-card">
            <Typography variant="h6" component="h2">
              Guía de uso
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Recorre los módulos disponibles para tu perfil, paso a paso.
            </Typography>
            <Button className="neutral" onClick={onShowGuide}>
              Ver guía
            </Button>
          </section>
          {admin && (
            <section className="panel settings-card settings-full">
              <ModuleSettings settings={settings} onSaved={onRefresh} />
            </section>
          )}
          <section className="panel settings-card">
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 2,
                mb: 1,
              }}
            >
              <Typography id="text-scale-label" variant="h6" component="h2">
                Tamaño del texto
              </Typography>
              <Typography
                sx={{
                  fontWeight: 700,
                  color: "primary.main",
                  bgcolor: "#e6eee1",
                  px: 1.5,
                  py: 0.5,
                  borderRadius: 2,
                }}
              >
                {textScale}%
              </Typography>
            </Box>
            <Typography variant="body2" color="text.secondary">
              Ajusta la lectura en este dispositivo.
            </Typography>
            <Box sx={{ px: 1, my: 2 }}>
              <Slider
                aria-labelledby="text-scale-label"
                min={85}
                max={130}
                step={5}
                value={textScale}
                valueLabelDisplay="auto"
                valueLabelFormat={(v) => `${v}%`}
                onChange={(_, value) => {
                  const next = Number(value);
                  TS(next);
                  saveTextScale(next);
                }}
              />
            </Box>
            <Button
              className="neutral"
              onClick={() => {
                TS(100);
                saveTextScale(100);
              }}
            >
              Restablecer a 100%
            </Button>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
              Se aplica al instante y se guarda en este dispositivo.
            </Typography>
          </section>
          <section className="panel settings-card">
            <NotificationSettings controller={push} />
          </section>
          <Box
            className="panel settings-card settings-full"
            sx={{ "& > section": { mt: 0 } }}
          >
            <AccountDeletion user={user} onDeleted={onAccountDeleted} />
          </Box>
        </Box>
      )}
      {admin && section === "users" && (
        <section className="panel">
          <Tabs
            value={userTab}
            onChange={(_, v) => UT(v)}
            aria-label="Tipo de usuarios"
          >
            <Tab value="staff" label="Usuarios internos" />
            <Tab value="clients" label="Clientes" />
          </Tabs>
          <p>
            {userTab === "staff"
              ? "Administrador, planta, mensajero y usuarios personalizados."
              : "Clientes y acceso a sus pedidos."}
          </p>
          <Button
            onClick={() => onAction({ kind: "createUser", group: userTab })}
          >
            {userTab === "staff" ? "Crear usuario interno" : "Crear cliente"}
          </Button>
          <ManagementTable
            kind={userTab === "clients" ? "clients" : "users"}
            key={userTab}
            rows={users
              .map((u) => ({
                ...u,
                balance: accounts.find((a) => a.id === u.id)?.balance || 0,
              }))
              .filter((u) =>
                userTab === "clients"
                  ? u.role === "client"
                  : !["client", "client_member"].includes(u.role),
              )}
            onMembers={(u) => onAction({ kind: "members", clientId: u.id })}
            onBranches={(u) => onAction({ kind: "branches", clientId: u.id })}
            onPayments={(u) => onAction({ kind: "paymentHistory", client: u })}
            onPrices={(u) => onAction({ kind: "price", clientId: u.id })}
            onEdit={onEditUser}
            onRemove={onRemoveUser}
            onRestore={onRestoreUser}
          />
        </section>
      )}
      {admin && section === "schedule" && (
        <section className="panel">
          <Typography variant="h6" sx={{ mb: 2 }}>
            Horario, cierre y anticipación
          </Typography>
          {settings && (
            <ScheduleEditor settings={settings} onSaved={onRefresh} />
          )}
        </section>
      )}
      {user.role === "client" && section === "members" && (
        <section className="panel">
          <MembersEditor />
        </section>
      )}
      {user.role === "client" && section === "branches" && (
        <section className="panel">
          <BranchManager
            clientId={user.id}
            branches={branches}
            onSaved={onRefresh}
          />
        </section>
      )}
    </div>
  );
}

export function CatalogView({
  products,
  onAction,
  onEditProduct,
  onRefresh,
}: any) {
  return (
    <section className="panel">
      <div className="actions">
        <Button onClick={() => onAction("catalog")}>Crear producto</Button>
        <Button className="neutral" onClick={() => onAction({ kind: "price" })}>
          Precios especiales por cliente
        </Button>
      </div>
      <ProductCatalog
        products={products}
        onEdit={onEditProduct}
        onRefresh={onRefresh}
      />
    </section>
  );
}
