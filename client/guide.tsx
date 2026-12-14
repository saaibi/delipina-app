import React, { useEffect, useRef, useState } from "react";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import LinearProgress from "@mui/material/LinearProgress";
import Box from "@mui/material/Box";
import { moduleNavigation, profileNavigation } from "./ui";
import { customer, has } from "./access";
import { isModuleEnabled } from "../shared/modules";

export function guideSteps(user: any, settings: any) {
  if (!user) return [];
  const client = customer(user),
    courier = user.role === "courier";
  const descriptions = {
    orders: client
      ? "Aquí puedes crear pedidos para tu negocio, elegir la sucursal, los productos y el horario de entrega. Toca una tarjeta para consultar su detalle y estado."
      : "Aquí revisas los pedidos de la jornada. Puedes consultar su detalle, aceptar o rechazar los pendientes y asignar un mensajero desde el detalle.",
    plant:
      "Consulta los productos y cantidades de cada pedido. Prioriza los que están próximos a salir y utiliza Iniciar preparación o Marcar listo según avance el trabajo.",
    deliveries:
      "Consulta tus entregas y los recorridos disponibles, elige la fecha y revisa las paradas. Al iniciar un recorrido se marcan los pedidos en camino; registra la entrega y el comprobante cuando recibas dinero.",
    payments: client
      ? "En Mi cartera puedes consultar tu saldo, el cupo disponible, las compras por mes y tus pedidos. Envía un abono adjuntando una foto o comprobante para que administración lo verifique."
      : courier
        ? "Aquí consultas la cartera de los pedidos que tienes asignados y registras los cobros. Envía tu cuadre al terminar la jornada para que administración lo confirme."
        : "Consulta los saldos de tus clientes y revisa los abonos enviados para aceptarlos o rechazarlos. Aquí también se gestionan los cuadres y las jornadas, según tus permisos.",
    analytics:
      "Consulta ventas, productos y clientes con los gráficos y el mapa. Cambia el periodo de análisis para revisar un día, un rango de fechas o comparar el comportamiento del negocio.",
    catalog:
      "Administra los productos, sus imágenes, presentaciones, unidades y precios. Si un producto tiene merma, puedes habilitarla desde su edición para configurarla en Inventario.",
    inventory:
      "Registra las compras por producto, proveedor y cantidad en kilos. Para productos con merma, indica la madurez y configura los rendimientos; los pedidos descuentan existencias internamente. Ajustar conteo sirve para registrar el saldo físico real.",
    audit:
      "Consulta la trazabilidad de las acciones realizadas en la aplicación. Usa la búsqueda y la paginación para encontrar registros sin cargar todo el historial.",
    recurrences: client
      ? "En la pestaña Frecuencias puedes revisar, editar o desactivar tus pedidos automáticos. Al crear un pedido puedes programar su repetición y, cuando se detecta un patrón, revisar la sugerencia de Programar."
      : "En Frecuencias revisas y administras los pedidos automáticos. Si se detecta una repetición en pedidos anteriores, Programar permite aceptar el pedido pendiente y crear la frecuencia después de revisar sus datos.",
    settings:
      "Desde tu avatar abre General para ajustar el tamaño del texto, las notificaciones o repetir este recorrido con Ver guía. Las secciones del perfil se abren directamente, sin desplegables.",
    "settings-users":
      "Administra clientes y usuarios internos desde las pestañas. Puedes crear o editar sus datos y acceder a sucursales, usuarios del negocio y precios especiales de cada cliente.",
    "settings-schedule":
      "Configura el horario de cada día, la anticipación y el origen del reparto. Los cambios se aplican al cálculo de los horarios de los pedidos.",
    "settings-members":
      "Administra las personas de tu negocio que pueden crear pedidos. Puedes activar o desactivar su acceso y decidir si pueden consultar la cartera.",
    "settings-branches":
      "Crea, edita o elimina las sucursales de tu negocio. Selecciona la ciudad y confirma la dirección y el punto en el mapa para facilitar las entregas.",
  };
  const rows = moduleNavigation(user, settings).map(([view, title]: any[]) => ({
    view,
    title,
    description: descriptions[view],
  }));
  const orderIndex = rows.findIndex((s) => s.view === "orders");
  if (
    orderIndex >= 0 &&
    (client || has(user, "orders")) &&
    isModuleEnabled(settings, "recurrences")
  ) {
    rows.splice(orderIndex + 1, 0, {
      view: "recurrences",
      title: "Frecuencias",
      description: descriptions.recurrences,
    });
  }
  for (const [view, title] of profileNavigation(user, settings)) {
    rows.push({ view, title, description: descriptions[view as string] });
  }
  return rows;
}
export function useGuide(user: any, settings: any, loading: boolean) {
  const [open, O] = useState(false),
    [index, I] = useState(0);
  const checked = useRef<string | null>(null);
  const key = user?.id ? "delipina:guide:v1:" + user.id : null;
  const steps = guideSteps(user, settings);
  useEffect(() => {
    if (!user) {
      checked.current = null;
      O(false);
      I(0);
      return;
    }
    if (loading || !settings) return;
    if (checked.current === user.id) return;
    checked.current = user.id;
    let seen = false;
    try {
      seen = !!localStorage.getItem(key);
    } catch {}
    if (!seen) {
      I(0);
      O(true);
    }
  }, [user?.id, loading, !!settings]);
  const finish = (result: "completed" | "skipped") => {
    try {
      localStorage.setItem(key, result);
    } catch {}
    O(false);
  };
  return {
    open,
    index: Math.min(index, steps.length - 1),
    steps,
    start: () => {
      I(0);
      O(true);
    },
    skip: () => finish("skipped"),
    back: () => I((v) => Math.max(0, v - 1)),
    next: () =>
      index >= steps.length - 1 ? finish("completed") : I((v) => v + 1),
  };
}
export function GuidedTour({ controller: c, onNavigate }: any) {
  const step = c.steps[c.index];
  const navigate = useRef(onNavigate);
  navigate.current = onNavigate;
  useEffect(() => {
    if (c.open && step) navigate.current(step.view);
  }, [c.open, step?.view]);
  if (!step) return null;
  return (
    <Dialog
      open={c.open}
      onClose={c.skip}
      aria-labelledby="guide-title"
      maxWidth="sm"
      fullWidth
      sx={{
        "& .MuiDialog-container": { alignItems: "flex-end" },
        "& .MuiBackdrop-root": { backgroundColor: "rgba(0,0,0,.15)" },
      }}
      slotProps={{
        paper: { sx: { m: 2, borderRadius: 3, maxHeight: "55dvh" } },
      }}
    >
      <DialogTitle id="guide-title" sx={{ pb: 1 }}>
        Guía de uso · {step.title}
      </DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          Paso {c.index + 1} de {c.steps.length}
        </Typography>
        <LinearProgress
          variant="determinate"
          value={((c.index + 1) / c.steps.length) * 100}
          sx={{ mb: 2 }}
        />
        <Typography>{step.description}</Typography>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1, flexWrap: "wrap" }}>
        <Button onClick={c.skip}>Omitir guía</Button>
        <Box sx={{ flex: 1 }} />
        <Button disabled={c.index === 0} onClick={c.back}>
          Anterior
        </Button>
        <Button variant="contained" onClick={c.next}>
          {c.index === c.steps.length - 1 ? "Finalizar" : "Siguiente"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
