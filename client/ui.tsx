import { useAutoHideNavigation } from "./interactions";
import { nativeApp } from "./native";
import AccessTime from "@mui/icons-material/AccessTime";
import MoreVert from "@mui/icons-material/MoreVert";
import Campaign from "@mui/icons-material/Campaign";
import DeleteOutline from "@mui/icons-material/Delete";
import DoneAll from "@mui/icons-material/DoneAll";
import DialogActions from "@mui/material/DialogActions";
import { isModuleEnabled, featureForView } from "../shared/modules";
import Warehouse from "@mui/icons-material/Warehouse";
import Avatar from "@mui/material/Avatar";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Divider from "@mui/material/Divider";
import { readTextScale } from "./text-scale";
import ClickAwayListener from "@mui/material/ClickAwayListener";
import { has, customer, portfolio } from "./access";
import Insights from "@mui/icons-material/Insights";
import StatusChip from "@mui/material/Chip";
import WifiOff from "@mui/icons-material/WifiOff";
import RestorePosition from "@mui/icons-material/RestartAlt";
import React, { useState, useRef, useEffect } from "react";
import { createTheme } from "@mui/material/styles";
import { ThemeProvider } from "@mui/material/styles";
import CssBaseline from "@mui/material/CssBaseline";
import MuiButton from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import NativeSelect from "@mui/material/NativeSelect";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import IconButton from "@mui/material/IconButton";
import AppBar from "@mui/material/AppBar";
import Toolbar from "@mui/material/Toolbar";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Drawer from "@mui/material/Drawer";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import BottomNavigation from "@mui/material/BottomNavigation";
import BottomNavigationAction from "@mui/material/BottomNavigationAction";
import Badge from "@mui/material/Badge";
import SpeedDial from "@mui/material/SpeedDial";
import SpeedDialAction from "@mui/material/SpeedDialAction";
import SpeedDialIcon from "@mui/material/SpeedDialIcon";
import Paper from "@mui/material/Paper";
import MenuIcon from "@mui/icons-material/Menu";
import Notifications from "@mui/icons-material/Notifications";
import Close from "@mui/icons-material/Close";
import Logout from "@mui/icons-material/Logout";
import ReceiptLong from "@mui/icons-material/ReceiptLong";
import History from "@mui/icons-material/History";
import Payments from "@mui/icons-material/Payments";
import People from "@mui/icons-material/People";
import Inventory from "@mui/icons-material/Inventory";
import Settings from "@mui/icons-material/Settings";
import LocalShipping from "@mui/icons-material/LocalShipping";
import Restaurant from "@mui/icons-material/Restaurant";
import Add from "@mui/icons-material/Add";
import PersonAdd from "@mui/icons-material/PersonAdd";
import AddLocationAlt from "@mui/icons-material/AddLocationAlt";
import PriceChange from "@mui/icons-material/PriceChange";
import AccountBalanceWallet from "@mui/icons-material/AccountBalanceWallet";
import NotificationsActive from "@mui/icons-material/NotificationsActive";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { DateTimePicker } from "@mui/x-date-pickers/DateTimePicker";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { TimePicker } from "@mui/x-date-pickers/TimePicker";
import { esES } from "@mui/x-date-pickers/locales";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import "dayjs/locale/es";
dayjs.extend(utc);
dayjs.extend(timezone);
const theme = createTheme({
  palette: {
    primary: { main: "#143e2b" },
    secondary: { main: "#e8bc36" },
    background: { default: "#f4f6f1" },
    text: { primary: "#183d2c", secondary: "#6d7d6e" },
    error: { main: "#a53c35" },
  },
  typography: {
    fontFamily: '"DM Sans",sans-serif',
    button: { textTransform: "none" },
  },
  shape: { borderRadius: 10 },
  components: {
    MuiTabs: {
      defaultProps: { textColor: "primary", indicatorColor: "primary" },
      styleOverrides: { indicator: { height: 3 } },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          "&.Mui-selected": {
            backgroundColor: "#e6eee1",
            color: "#143e2b",
            fontWeight: 700,
            borderRadius: "8px 8px 0 0",
          },
        },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { borderRadius: 9 } },
    },
    MuiDialog: { defaultProps: { fullWidth: true, maxWidth: "sm" } },
  },
});
export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const apply = () => {
      document.documentElement.style.fontSize = readTextScale() + "%";
    };
    apply();
    window.addEventListener("delipina:text-scale", apply);
    window.addEventListener("storage", apply);
    return () => {
      window.removeEventListener("delipina:text-scale", apply);
      window.removeEventListener("storage", apply);
    };
  }, []);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <LocalizationProvider
        dateAdapter={AdapterDayjs}
        adapterLocale="es"
        localeText={
          esES.components.MuiLocalizationProvider.defaultProps.localeText
        }
      >
        {children}
      </LocalizationProvider>
    </ThemeProvider>
  );
}
export function Button({ className = "", type = "button", ...props }: any) {
  const label = typeof props.children === "string" ? props.children.trim() : "";
  if (
    /^(quitar|eliminar|borrar)\b/i.test(label) &&
    !className.includes("danger")
  )
    className += " danger";
  return (
    <MuiButton
      type={type}
      variant={className.includes("neutral") ? "outlined" : "contained"}
      color={className.includes("danger") ? "error" : "primary"}
      className={className}
      {...props}
    />
  );
}
export function Field({
  label,
  required = true,
  type = "text",
  min,
  max,
  step,
  maxLength,
  accept,
  ...props
}: any) {
  if (["date", "datetime-local", "time"].includes(type))
    return (
      <DateInput
        label={label}
        required={required}
        type={type}
        min={min}
        max={max}
        {...props}
      />
    );
  return (
    <TextField
      label={label}
      required={required}
      type={type}
      fullWidth
      margin="normal"
      slotProps={{
        htmlInput: { min, max, step, maxLength, accept },
        inputLabel: { shrink: true },
      }}
      {...props}
    />
  );
}
export function DateInput({
  label,
  name,
  type = "date",
  value,
  onChange,
  defaultValue,
  required = false,
  min,
  max,
}: any) {
  const parse = (v: any) =>
    type === "date"
      ? dayjs.tz(v, "America/Bogota")
      : type === "time" && /^\d{2}:\d{2}$/.test(v)
        ? dayjs.tz("2026-01-01T" + v, "America/Bogota")
        : dayjs(v);
  const [internal, S] = useState(defaultValue ? parse(defaultValue) : null);
  const controlled = value !== undefined;
  const current = controlled ? (value ? parse(value) : null) : internal;
  const Picker =
    type === "datetime-local"
      ? DateTimePicker
      : type === "time"
        ? TimePicker
        : DatePicker;
  return (
    <Box sx={{ my: 2, minWidth: 0, flex: 1 }}>
      <Picker
        label={label}
        value={current}
        timezone="America/Bogota"
        minDate={min ? parse(min) : undefined}
        maxDate={max ? parse(max) : undefined}
        onChange={(v) => {
          S(v);
          if (onChange)
            onChange({
              target: {
                value: v?.isValid()
                  ? type === "date"
                    ? v.format("YYYY-MM-DD")
                    : type === "time"
                      ? v.format("HH:mm")
                      : v.toISOString()
                  : "",
              },
            });
        }}
        slotProps={{ textField: { fullWidth: true, required } }}
      />
      {name && (
        <input
          type="hidden"
          name={name}
          value={
            current?.isValid()
              ? type === "date"
                ? current.format("YYYY-MM-DD")
                : type === "time"
                  ? current.format("HH:mm")
                  : current.toISOString()
              : ""
          }
        />
      )}
    </Box>
  );
}
export function Select({ children, label, ...props }: any) {
  return (
    <TextField
      select
      variant="outlined"
      fullWidth
      margin="normal"
      label={label || props["aria-label"]}
      slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
      {...props}
    >
      {children}
    </TextField>
  );
}
export function WorkspaceDialog({ full, onClose, children }: any) {
  return full ? (
    <Dialog
      open
      fullScreen
      onClose={onClose}
      aria-label="Planta en pantalla completa"
      className="plant-fullscreen"
      sx={{
        "& .MuiDialog-paper": {
          margin: "0!important",
          width: "100vw!important",
          maxWidth: "none!important",
          height: "100dvh!important",
          maxHeight: "none!important",
          borderRadius: 0,
          background: "#f4f6f1",
        },
      }}
    >
      {children}
    </Dialog>
  ) : (
    children
  );
}
export function Modal({ title, children, onClose, wide = false }: any) {
  return (
    <Dialog
      open
      onClose={onClose}
      maxWidth={wide ? "md" : "sm"}
      aria-labelledby="dialog-title"
    >
      <DialogTitle
        id="dialog-title"
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        {title}
        <IconButton aria-label="Cerrar" onClick={onClose}>
          <Close />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>{children}</DialogContent>
    </Dialog>
  );
}
const navFor = (user: any) => {
  if (user.role === "admin")
    return [
      ["orders", "Pedidos", ReceiptLong],
      ["plant", "Planta", Restaurant],
      ["payments", "Cartera", Payments],
      ["analytics", "Análisis", Insights],
      ["catalog", "Catálogo", Inventory],
      ["inventory", "Inventario", Warehouse],
    ];
  if (user.role === "courier")
    return [
      ["deliveries", "Entregas", LocalShipping],
      ["payments", "Cartera", Payments],
    ];
  if (user.role === "preparation") return [["plant", "Planta", Restaurant]];
  if (user.role === "custom")
    return [
      ...[
        ["orders", "Pedidos", ReceiptLong, "orders"],
        ["plant", "Planta", Restaurant, "plant"],
        ["catalog", "Catálogo", Inventory, "catalog"],
        ["inventory", "Inventario", Warehouse, "inventory"],
        ["payments", "Cartera", Payments, "portfolio"],
        ["analytics", "Análisis", Insights, "analytics"],
      ]
        .filter(
          (r) =>
            has(user, r[3] as string) ||
            (r[0] === "payments" && has(user, "days")),
        )
        .map((r) => r.slice(0, 3)),
    ];
  return [
    ["orders", "Mis pedidos", ReceiptLong],
    ...(portfolio(user) ? [["payments", "Mi cartera", Payments]] : []),
  ];
};
export function moduleNavigation(user: any, settings: any) {
  return navFor(user).filter((row) =>
    isModuleEnabled(settings, featureForView(row[0] as string)),
  );
}
export function profileNavigation(user: any, settings: any) {
  return [
    ["settings", "General", Settings],
    ...(user.role === "admin"
      ? [
          ["settings-users", "Clientes y usuarios", People],
          ["settings-schedule", "Horarios", AccessTime],
        ]
      : []),
    ...(has(user, "audit") && isModuleEnabled(settings, "audit")
      ? [["audit", "Trazabilidad", ReceiptLong]]
      : []),
    ...(user.role === "client"
      ? [
          ["settings-members", "Usuarios de mi negocio", People],
          ["settings-branches", "Sucursales y direcciones", AddLocationAlt],
        ]
      : []),
  ];
}
export function Navigation({
  user,
  view,
  onNavigate,
  onNotice,
  onLogout,
  unread,
  online,
  pending,
  business,
  counts = {},
  settings,
}: any) {
  const nav = moduleNavigation(user, settings);
  const mobileNav = nav;
  const bottomHidden = useAutoHideNavigation(view);
  const [profileAnchor, PROFILE] = useState<HTMLElement | null>(null);
  const initials = (user.name || user.email || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <>
      <AppBar
        position={nativeApp ? "fixed" : "sticky"}
        elevation={0}
        sx={{
          zIndex: 1201,
          top: 0,
          pt: "env(safe-area-inset-top, 0px)",
          pl: "env(safe-area-inset-left, 0px)",
          pr: "env(safe-area-inset-right, 0px)",
        }}
      >
        <Toolbar
          sx={{
            gap: { xs: 0.5, sm: 2 },
            minHeight: "80px !important",
            position: "relative",
            px: { xs: 1.5, sm: 3 },
          }}
        >
          <Box
            component="img"
            src="/logo.png"
            alt="Delipiña"
            sx={{
              width: { xs: 100, sm: 130 },
              height: 65,
              objectFit: "contain",
            }}
          />
          <Typography
            sx={{
              display: { xs: "none", sm: "block" },
              borderLeft: "1px solid #ffffff40",
              pl: 2,
            }}
          >
            {user.name}
          </Typography>
          <Box sx={{ flex: 1 }} />
          <Box
            sx={{
              position: "absolute",
              left: "50%",
              top: "50%",
              transform: "translate(-50%,-50%)",
            }}
          >
            <StatusChip
              size="small"
              label={
                business
                  ? business.isOpen
                    ? "Abierto"
                    : "Cerrado"
                  : "Consultando"
              }
              color={
                business ? (business.isOpen ? "success" : "error") : "default"
              }
              sx={{ fontWeight: 700 }}
            />
          </Box>
          {!online && <WifiOff aria-label="Sin conexión" />}
          <IconButton
            color="inherit"
            aria-label="Notificaciones"
            onClick={onNotice}
          >
            <Badge badgeContent={unread} color="secondary">
              <Notifications />
            </Badge>
          </IconButton>
          <IconButton
            color="inherit"
            aria-label="Perfil de la cuenta"
            aria-controls={profileAnchor ? "profile-menu" : undefined}
            aria-haspopup="menu"
            aria-expanded={!!profileAnchor}
            onClick={(e) => PROFILE(e.currentTarget)}
          >
            <Avatar
              src={user.avatarUrl || undefined}
              alt={user.name}
              slotProps={{ img: { referrerPolicy: "no-referrer" } }}
              sx={{
                width: 36,
                height: 36,
                bgcolor: "secondary.main",
                color: "primary.main",
                fontSize: 14,
                fontWeight: 700,
              }}
            >
              {initials}
            </Avatar>
          </IconButton>
          <Menu
            id="profile-menu"
            anchorEl={profileAnchor}
            open={!!profileAnchor}
            onClose={() => PROFILE(null)}
            anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
            transformOrigin={{ vertical: "top", horizontal: "right" }}
            sx={{ zIndex: 1302 }}
          >
            <Box sx={{ px: 2, py: 1, maxWidth: 300 }}>
              <Typography sx={{ fontWeight: 700 }}>{user.name}</Typography>
              <Typography variant="body2" color="text.secondary">
                {user.email}
              </Typography>
            </Box>
            <Divider />
            {profileNavigation(user, settings).map(
              ([id, label, Icon]: any[]) => (
                <MenuItem
                  key={id}
                  selected={view === id}
                  onClick={() => {
                    PROFILE(null);
                    onNavigate(id);
                  }}
                >
                  <ListItemIcon>
                    <Icon fontSize="small" />
                  </ListItemIcon>
                  {label}
                </MenuItem>
              ),
            )}
            <Divider />
            <MenuItem
              onClick={() => {
                PROFILE(null);
                onLogout();
              }}
              sx={{ color: "error.main" }}
            >
              <ListItemIcon>
                <Logout fontSize="small" color="error" />
              </ListItemIcon>
              Cerrar sesión
            </MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>
      {nativeApp && (
        <Box
          aria-hidden="true"
          sx={{ height: "calc(80px + env(safe-area-inset-top, 0px))" }}
        />
      )}
      {pending > 0 && (
        <Box
          role="status"
          className="sync-status"
          sx={{
            px: 2,
            py: 1,
            bgcolor: "#fff3d2",
            color: "#745b18",
            textAlign: "center",
          }}
        >
          {pending} por sincronizar
        </Box>
      )}
      <Drawer
        variant="permanent"
        sx={{
          display: { xs: "none", md: "block" },
          width: 220,
          "& .MuiDrawer-paper": {
            width: 220,
            top: "calc(80px + env(safe-area-inset-top, 0px))",
            height: "calc(100% - 80px - env(safe-area-inset-top, 0px))",
            borderRight: "1px solid #dfe6d7",
            background: "#fbfcf8",
          },
        }}
      >
        <List>
          {nav.map(([id, label, Icon]: any) => (
            <ListItemButton
              key={id}
              selected={(view === "recurrences" ? "orders" : view) === id}
              onClick={() => onNavigate(id)}
              sx={{ mx: 1, my: 0.5, borderRadius: 2 }}
            >
              <ListItemIcon sx={{ minWidth: 38 }}>
                <Badge
                  badgeContent={counts[id === "payments" ? "credits" : id] || 0}
                  color="secondary"
                >
                  <Icon />
                </Badge>
              </ListItemIcon>
              <ListItemText primary={label} />
            </ListItemButton>
          ))}
        </List>
      </Drawer>
      <Paper
        component="nav"
        aria-label="Módulos principales"
        aria-hidden={bottomHidden || undefined}
        inert={bottomHidden}
        elevation={8}
        sx={{
          display: { xs: "block", md: "none" },
          position: "fixed",
          bottom: "max(4px, env(safe-area-inset-bottom, 0px))",
          left: "calc(8px + env(safe-area-inset-left, 0px))",
          right: "calc(8px + env(safe-area-inset-right, 0px))",
          p: "4px",
          transform: bottomHidden
            ? "translateY(calc(100% + 8px + env(safe-area-inset-bottom, 0px)))"
            : "translateY(0)",
          opacity: bottomHidden ? 0 : 1,
          pointerEvents: bottomHidden ? "none" : "auto",
          transition: "transform 180ms ease, opacity 180ms ease",
          "@media (prefers-reduced-motion: reduce)": { transition: "none" },
          mx: "auto",
          borderRadius: "24px",
          border: "1px solid #dfe6d7",
          backgroundColor: "rgba(255, 255, 255, 0.96)",
          boxShadow: "0 4px 18px rgba(20, 62, 43, 0.16)",
          overflow: "hidden",
          zIndex: 1200,
        }}
      >
        <BottomNavigation
          value={view === "recurrences" ? "orders" : view}
          showLabels
          sx={{
            height: 64,
            overflowX: "auto",
            justifyContent: mobileNav.length > 4 ? "flex-start" : "center",
            backgroundColor: "transparent",
          }}
        >
          {mobileNav.map(([id, label, Icon]: any) => (
            <BottomNavigationAction
              key={id}
              value={id}
              label={label}
              icon={
                <Badge
                  badgeContent={counts[id === "payments" ? "credits" : id] || 0}
                  color="secondary"
                >
                  <Icon />
                </Badge>
              }
              onClick={() => onNavigate(id)}
              sx={{
                minWidth: 64,
                flexShrink: 0,
                fontSize: 11,
                px: 0.75,
                py: 0.75,
                mx: "2px",
                borderRadius: "20px",
                color: "text.secondary",
                transition: "background-color 180ms ease, color 180ms ease",
                "&.Mui-selected": {
                  color: "primary.main",
                  backgroundColor: "#e4eddc",
                },
                "& .MuiBottomNavigationAction-label": {
                  fontSize: "0.6875rem",
                  fontWeight: 600,
                  mt: 0.5,
                  whiteSpace: "nowrap",
                  "&.Mui-selected": { fontSize: "0.6875rem", fontWeight: 700 },
                },
                "& .MuiSvgIcon-root": { fontSize: 25 },
                "@media (prefers-reduced-motion: reduce)": { transition: "none" },
                touchAction: "manipulation",
              }}
            />
          ))}
        </BottomNavigation>
      </Paper>
    </>
  );
}
export function SecondaryActions({ role, user, onAction, settings }: any) {
  const [open, OPEN] = useState(false);
  const [position, POS] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("delipina-speed-dial") || "null");
    } catch {
      return null;
    }
  });
  const drag = useRef<any>(null),
    suppress = useRef(false);
  const clamp = (x: number, y: number) => ({
    x: Math.max(8, Math.min(window.innerWidth - 68, x)),
    y: Math.max(
      88,
      Math.min(window.innerHeight - (window.innerWidth < 900 ? 140 : 68), y),
    ),
  });
  useEffect(() => {
    const update = () =>
      POS((p) =>
        p && Number.isFinite(p.x) && Number.isFinite(p.y)
          ? clamp(p.x, p.y)
          : null,
      );
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const reset = () => {
    POS(null);
    localStorage.removeItem("delipina-speed-dial");
  };
  const actions =
    role === "admin"
      ? [
          ["Crear pedido", ReceiptLong, () => onAction("order")],
          ["Enviar anuncio", Campaign, () => onAction("announcements")],
          ["Crear sucursal", AddLocationAlt, () => onAction("branch")],
          [
            "Autorizar cupo",
            AccountBalanceWallet,
            () => onAction({ kind: "credit" }),
          ],
          ["Precio especial", PriceChange, () => onAction({ kind: "price" })],
        ]
      : role === "plant_admin" || (role === "custom" && has(user, "orders"))
        ? [["Crear pedido", ReceiptLong, () => onAction("order")]]
        : ["client", "client_member"].includes(role)
          ? [
              ["Crear pedido", ReceiptLong, () => onAction("order")],
              ["Crear sucursal", AddLocationAlt, () => onAction("branch")],
              ...(portfolio(user)
                ? [["Enviar abono", Payments, () => onAction("paymentSelf")]]
                : []),
            ]
          : [];
  const allowed = actions.filter(([name]) =>
    name === "Enviar anuncio" || isModuleEnabled(
      settings,
      name === "Precio especial"
        ? "catalog"
        : name === "Autorizar cupo"
          ? "portfolio"
          : "orders",
    ),
  );
  actions.splice(0, actions.length, ...allowed);
  if (!actions.length) return null;
  actions.push(["Restablecer posición", RestorePosition, reset]);
  return (
    <ClickAwayListener onClickAway={() => OPEN(false)}>
      <Box
        sx={{
          position: "fixed",
          ...(position
            ? { left: position.x, top: position.y }
            : {
                bottom: {
                  xs: "calc(96px + env(safe-area-inset-bottom, 0px))",
                  md: 28,
                },
                right: 24,
              }),
          zIndex: 1199,
          touchAction: "none",
        }}
        onPointerDown={(e) => {
          if (!(e.target as HTMLElement).closest(".MuiSpeedDial-fab")) return;
          const rect = e.currentTarget.getBoundingClientRect();
          drag.current = {
            px: e.clientX,
            py: e.clientY,
            x: rect.x,
            y: rect.y,
            moved: false,
          };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          if (Math.hypot(e.clientX - d.px, e.clientY - d.py) > 7)
            d.moved = true;
          if (d.moved) {
            OPEN(false);
            e.currentTarget.setPointerCapture(e.pointerId);
            e.preventDefault();
            const next = clamp(d.x + e.clientX - d.px, d.y + e.clientY - d.py);
            POS(next);
            localStorage.setItem("delipina-speed-dial", JSON.stringify(next));
          }
        }}
        onPointerUp={() => {
          if (drag.current?.moved) suppress.current = true;
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onClickCapture={(e) => {
          if (suppress.current) {
            e.preventDefault();
            e.stopPropagation();
            suppress.current = false;
          }
        }}
      >
        <SpeedDial
          ariaLabel="Acciones secundarias. Puedes arrastrar el botón para moverlo"
          open={open}
          onOpen={() => OPEN(true)}
          onClose={(_, reason) => {
            if (reason === "toggle" || reason === "escapeKeyDown") OPEN(false);
          }}
          icon={<SpeedDialIcon />}
          sx={{
            position: "relative",
            height: 56,
            "& .MuiSpeedDialAction-fab": { margin: 0 },
            "& .MuiSpeedDial-actions": {
              position: "absolute",
              bottom: "56px !important",
              margin: "0 !important",
              // Keep the pointer inside the menu while crossing the visual gap.
              pb: "20px",
              gap: 1,
            },
          }}
        >
          {actions.map(([name, Icon, handler]: any) => (
            <SpeedDialAction
              key={name}
              icon={<Icon />}
              slotProps={{
                tooltip: { title: name, open: true },
                staticTooltipLabel: { sx: { whiteSpace: "nowrap" } },
              }}
              onClick={() => {
                OPEN(false);
                handler();
              }}
              aria-label={name}
            />
          ))}
        </SpeedDial>
      </Box>
    </ClickAwayListener>
  );
}

export function NoticeDrawer({
  onClose,
  onMarkRead,
  onDeleteAll,
  children,
}: any) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [working, setWorking] = useState(false);
  const bulkAction = async (action: () => Promise<any>) => {
    if (working) return;
    setWorking(true);
    try {
      await action();
    } finally {
      setWorking(false);
    }
  };
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  return (
    <Drawer
      anchor="right"
      open
      onClose={onClose}
      sx={{
        zIndex: 1300,
        "& .MuiDrawer-paper": {
          width: { xs: "100%", sm: 390 },
          maxWidth: "100%",
          boxSizing: "border-box",
          overflow: "hidden",
          pt: "calc(24px + env(safe-area-inset-top, 0px))",
          pb: "calc(24px + env(safe-area-inset-bottom, 0px))",
          pl: "calc(24px + env(safe-area-inset-left, 0px))",
          pr: "calc(24px + env(safe-area-inset-right, 0px))",
        },
      }}
    >
      <Box
        data-notification-scroll
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          overscrollBehavior: "contain",
          touchAction: "pan-y",
        }}
        onPointerDown={(e) => {
          // Cards keep their own accept/reject/clear gesture.
          if (
            !window.matchMedia("(max-width: 599.95px)").matches ||
            (e.target as HTMLElement).closest("li,button,a,input")
          )
            return;
          swipe.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!swipe.current) return;
          const dx = e.clientX - swipe.current.x,
            dy = e.clientY - swipe.current.y;
          if (Math.abs(dy) > 20 && Math.abs(dy) > Math.abs(dx))
            swipe.current = null;
          else if (dx > 12 && dx > Math.abs(dy) * 1.5)
            e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerCancel={() => {
          swipe.current = null;
        }}
        onPointerUp={(e) => {
          if (!swipe.current) return;
          const dx = e.clientX - swipe.current.x,
            dy = e.clientY - swipe.current.y;
          swipe.current = null;
          if (dx >= 85 && dx > Math.abs(dy) * 1.5) onClose();
        }}
      >
        <div className="notice-heading">
          <h2>Notificaciones</h2>
          <Box sx={{ display: "flex", flexShrink: 0 }}>
            <IconButton
              aria-label="Más opciones de notificaciones"
              aria-haspopup="menu"
              aria-expanded={!!menuAnchor}
              aria-controls={menuAnchor ? "notification-options" : undefined}
              onClick={(e) => setMenuAnchor(e.currentTarget)}
            >
              <MoreVert />
            </IconButton>
            <IconButton aria-label="Cerrar notificaciones" onClick={onClose}>
              <Close />
            </IconButton>
          </Box>
        </div>
        <Menu
          id="notification-options"
          anchorEl={menuAnchor}
          open={!!menuAnchor}
          onClose={() => setMenuAnchor(null)}
        >
          <MenuItem
            disabled={working}
            onClick={() => {
              setMenuAnchor(null);
              void bulkAction(onMarkRead);
            }}
          >
            <ListItemIcon>
              <DoneAll fontSize="small" />
            </ListItemIcon>
            Marcar todo como leído
          </MenuItem>
          <MenuItem
            disabled={working}
            sx={{ color: "error.main" }}
            onClick={() => {
              setMenuAnchor(null);
              setConfirmDelete(true);
            }}
          >
            <ListItemIcon sx={{ color: "error.main" }}>
              <DeleteOutline fontSize="small" />
            </ListItemIcon>
            Eliminar todo
          </MenuItem>
        </Menu>
        {children}
      </Box>
      <Dialog
        open={confirmDelete}
        onClose={() => {
          if (!working) setConfirmDelete(false);
        }}
        aria-labelledby="delete-notices-title"
      >
        <DialogTitle id="delete-notices-title">
          ¿Eliminar todas las notificaciones?
        </DialogTitle>
        <DialogContent>
          <Typography>
            Se quitarán todas tus notificaciones de la lista, incluidas las que
            ya leíste. Los pedidos no se modificarán.
          </Typography>
        </DialogContent>
        <DialogActions>
          <MuiButton disabled={working} onClick={() => setConfirmDelete(false)}>
            Cancelar
          </MuiButton>
          <MuiButton
            color="error"
            variant="contained"
            disabled={working}
            onClick={() =>
              void bulkAction(async () => {
                if (await onDeleteAll()) setConfirmDelete(false);
              })
            }
          >
            Eliminar todo
          </MuiButton>
        </DialogActions>
      </Dialog>
    </Drawer>
  );
}

export { suggestedDelivery } from "../shared/delivery-window";
