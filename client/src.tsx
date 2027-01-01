import { LoadingScreen } from "./loading-screen";
import { AnnouncementsManager, AnnouncementViewer } from "./announcements";
import { ReviewLogin } from "./review-login";
import { AppleWebButton } from "./apple-web";
import { profileNavigation } from "./ui";
import { useGuide, GuidedTour } from "./guide";
import {
  ProgramButton,
  ProgramOrderForm,
  SuggestedProgramButton,
  useFrequencySuggestion,
} from "./frequency-suggestion";
import { proposedNextDay } from "../shared/frequency-pattern";
import { InventoryView } from "./inventory";
import { isModuleEnabled, featureForView } from "../shared/modules";
import { nativeApp, nativeIOS, NativeBridge } from "./native";
import AppleIcon from "@mui/icons-material/Apple";
import GoogleIcon from "@mui/icons-material/Google";
import { NativePair } from "./native-pair";
import Accordion from "@mui/material/Accordion";
import AccordionSummary from "@mui/material/AccordionSummary";
import AccordionDetails from "@mui/material/AccordionDetails";
import ExpandMore from "@mui/icons-material/ExpandMore";
import { StatusChip } from "./order-badges";
import Switch from "@mui/material/Switch";
import FormControlLabel from "@mui/material/FormControlLabel";
import { FeedbackSnackbar } from "./feedback";
import { comparePlantOrders } from "../shared/plant-priority";
import { deliveryClosing, deliveryDay } from "../shared/delivery-window";
import { mapsUrl, localDelivery, routeOrigin } from "../shared/routes";
import { BranchEditor, BranchManager } from "./branches";
import { DeliveryConfirm } from "./delivery-confirm";
import { WorkspaceDialog } from "./ui";
import { DeliveryRoute, RouteRequests } from "./delivery-route";
import { SettlementsView } from "./settlements";
import { has, customer, portfolio, moduleLabels } from "./access";
import { RoleFields } from "./permissions";
import { MembersEditor } from "./members";
import { ServerTable } from "./server-table";
import {
  SchedulesView,
  RecurrenceEditor,
  emptyRecurrence,
} from "./recurrences";
import { ClientPriceCatalog } from "./special-prices";
import { SettingsView, CatalogView } from "./settings";
import { ProductEditor } from "./product-editor";
import {
  CreditsView,
  CreditDetails,
  GeneralPaymentForm,
  PaymentHistory,
} from "./credits";
import { AnalyticsView } from "./analytics";
import { OrderCards, OrderDetails } from "./orders";
import { NotificationFeed } from "./notification-feed";
import { usePullRefresh, PullIndicator, scrollModuleTop } from "./interactions";
import IconButton from "@mui/material/IconButton";
import Close from "@mui/icons-material/Close";
import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import { ProductChoices, productImages } from "./products";
import { DayClosings } from "./business";
import { suggestedDelivery } from "./ui";
import Alert from "@mui/material/Alert";
import { ManagementTable } from "./management";
import {
  usePushPreferences,
  PushPermissionPrompt,
  NotificationSettings,
} from "./push";
import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import {
  api,
  cached,
  submitOrder,
  sync,
  setOfflineUser,
  clearOffline,
  queued,
  saveIdentity,
  savedIdentity,
} from "./offline";
import "./style.css";
import {
  Providers,
  Navigation,
  SecondaryActions,
  Button,
  Field,
  Select,
  Modal,
  DateInput,
  NoticeDrawer,
} from "./ui";
import { GPS, Tracking } from "./gps";
const labels = {
    pending: "Pendiente de confirmar",
    confirmed: "Confirmado",
    preparing: "En preparación",
    ready: "Listo para despacho",
    enroute: "En camino",
    delivered: "Entregado",
    rejected: "Rechazado",
    cancelled: "Cancelado",
  },
  roles = {
    admin: "Administrador",
    courier: "Mensajero",
    client: "Cliente",
    preparation: "Planta",
    custom: "Personalizado",
    client_member: "Gestor de cliente",
  };
const money = (n) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(Number(n) / 100);
const date = (s) =>
  new Date(s).toLocaleString("es-CO", {
    timeZone: "America/Bogota",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
function App() {
  const [announcement, ANN] = useState<any>(null);
  const [user, U] = useState(null),
    [config, C] = useState(null),
    [loading, L] = useState(true),
    [orders, O] = useState([]),
    [products, P] = useState([]),
    [branches, B] = useState([]),
    [users, US] = useState([]),
    [invoices, I] = useState([]),
    [payments, PAY] = useState([]),
    [noticeCounts, NC] = useState([]),
    [accounts, AC] = useState([]),
    [modal, setModal] = useState(null),
    [drawer, D] = useState(false),
    [view, V] = useState("orders"),
    [deliveryFilter, DF] = useState("mine"),
    [error, E] = useState(""),
    [notice, S] = useState(""),
    [clockTick, CLOCK] = useState(0),
    [status, ST] = useState(""),
    [dayFilter, DAY] = useState(""),
    [search, Q] = useState(""),
    [courier, CR] = useState(""),
    [full, F] = useState(false),
    [online, ON] = useState(navigator.onLine),
    [pending, PN] = useState(0),
    [settings, SET] = useState(null),
    [business, BD] = useState(null),
    [closings, CL] = useState([]),
    [settlements, SS] = useState([]);
  useEffect(() => {
    const timer = setInterval(() => CLOCK((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, []);
  const refreshVersion = useRef(0);
  const [refreshToken, REFRESHED] = useState(0);
  const authEpoch = useRef(0),
    subject = useRef<string | null>(null);
  function clearData() {
    ANN(null);
    authEpoch.current++;
    subject.current = null;
    O([]);
    P([]);
    B([]);
    US([]);
    I([]);
    PAY([]);
    NC([]);
    AC([]);
    SS([]);
    CL([]);
    BD(null);
    PN(0);
  }
  async function enter(u: any) {
    clearData();
    subject.current = u.id;
    L(true);
    try {
      await refresh(u);
      U(u);
    } finally {
      L(false);
    }
  }
  const M = (value: any) => {
    E("");
    if (value === "paymentSelf") {
      const account = accounts[0];
      if (!account || Number(account.available_to_pay) <= 0) {
        S("No tienes saldo disponible para abonar.");
        return;
      }
      value = { kind: "payment", client: account };
    }
    setModal(value);
  };
  const lastTap = useRef({ id: "", at: 0 });
  function navigateModule(id: string) {
    const current = view === "recurrences" ? "orders" : view;
    const now = Date.now();
    if (current === id) {
      if (lastTap.current.id === id && now - lastTap.current.at < 400)
        scrollModuleTop();
      lastTap.current = { id, at: now };
      return;
    }
    lastTap.current = { id, at: now };
    V(id);
    F(false);
    ST("");
    scrollModuleTop();
  }
  const pull = usePullRefresh(
    async () => {
      await run(async () => {
        await refresh();
      });
    },
    !user || !!modal || drawer,
  );
  async function openNotice(n: any) {
    await run(async () => {
      await api("/notifications/" + n.id + "/read", {
        method: "POST",
        body: n.revision ? { revision: n.revision } : {},
      });
      D(false);
      if (n.title === "Solicitud de recorrido rechazada") {
        V("deliveries");
        S(n.title);
        return;
      }
      if (n.module === "announcements") {
        ANN(await api('/announcements/' + n.target_id));
      } else if (n.module === "orders") {
        V("orders");
        ST("");
        const order =
          orders.find((o) => o.id === n.target_id) ||
          (await api("/orders/" + n.target_id));
        M({ kind: "orderDetail", order });
      } else if (n.module === "credits") {
        V("payments");
        const all = accounts.length ? accounts : await api("/credit-accounts");
        const client = all.find((a) => a.id === n.target_id);
        if (client) M({ kind: "creditDetail", client });
      } else if (n.module === "analytics") V("analytics");
      await refresh();
    });
  }
  useEffect(() => {
    if (!user) return;
    const q = new URLSearchParams(window.location.search);
    const order = q.get("order"),
      credit = q.get("credit"),
      id = q.get("notice");
    if (id && (order || credit || q.get("module") === "analytics" || q.get("module") === "announcements"))
      void openNotice({
        id,
        target_id: q.get("announcement") || order || credit,
        module: q.get("module") === "announcements" ? "announcements" : order ? "orders" : credit ? "credits" : "analytics",
        revision: q.get("revision") ? Number(q.get("revision")) : undefined,
      });
    else if (order)
      void run(async () => {
        M({ kind: "orderDetail", order: await api("/orders/" + order) });
      });
  }, [user?.id]);
  const push = usePushPreferences(user?.demo ? undefined : user?.id, config);
  const guide = useGuide(user, settings, loading);
  useEffect(() => {
    if (!user || loading || modal || drawer || guide.open || announcement) return;
    let active = true;
    const check = () => {
      if (!document.hidden) api('/announcements/pending').then(value => {
        if (active && subject.current === user.id && value.announcement) ANN(value.announcement);
      }).catch(() => {});
    };
    check();
    const timer = setInterval(check, 30000);
    document.addEventListener('visibilitychange', check);
    return () => {active = false; clearInterval(timer); document.removeEventListener('visibilitychange', check);};
  }, [user?.id, loading, modal, drawer, guide.open, refreshToken, announcement?.id]);
  useEffect(() => {
    if (!user) return;
    const timer = setInterval(() => {
      if (!document.hidden)
        cached("/business-day")
          .then(BD)
          .catch(() => {});
    }, 60000);
    return () => clearInterval(timer);
  }, [user?.id]);
  useEffect(() => {
    if (user)
      V(
        user.role === "courier"
          ? "deliveries"
          : user.role === "preparation"
            ? "plant"
            : user.role === "custom"
              ? has(user, "orders")
                ? "orders"
                : has(user, "plant")
                  ? "plant"
                  : has(user, "catalog")
                    ? "catalog"
                    : "settings"
              : "orders",
      );
  }, [user?.id]);
  const run = async (fn) => {
    E("");
    try {
      return await fn();
    } catch (e) {
      if (e.status === 401) {
        clearData();
        U(null);
        await clearOffline();
      }
      E(e.message);
    }
  };
  async function refresh(u = user) {
    if (!u || subject.current !== u.id) return;
    const epoch = authEpoch.current;
    const revision = ++refreshVersion.current;
    const guard = (setter: any) => (value: any) => {
      if (
        epoch === authEpoch.current &&
        subject.current === u.id &&
        revision === refreshVersion.current
      )
        setter(value);
    };
    setOfflineUser(u.id);
    await saveIdentity(u);
    const cfg = await cached("/settings");
    guard(SET)(cfg);
    const on = (key) => isModuleEnabled(cfg, key);
    const tasks = [
      ((!on("orders") && !on("plant") && !on("deliveries")) ||
      (u.role === "custom" && !has(u, "orders") && !has(u, "plant"))
        ? Promise.resolve([])
        : cached("/orders")
      ).then((value) => {
        guard(O)(value);
        if (
          epoch === authEpoch.current &&
          subject.current === u.id &&
          revision === refreshVersion.current
        )
          setModal((prev) =>
            prev?.kind === "orderDetail"
              ? {
                  ...prev,
                  order:
                    value.find((o) => o.id === prev.order.id) || prev.order,
                }
              : prev,
          );
      }),
      cached("/products").then(guard(P)),
      cached("/notifications/counts").then(guard(NC)),
      cached("/business-day").then(guard(BD)),
      queued().then((q) => guard(PN)(q.length)),
    ];
    if (customer(u) || has(u, "orders"))
      tasks.push(cached("/branches").then(guard(B)));
    if (u.role === "custom" && (has(u, "orders") || has(u, "catalog")))
      tasks.push(cached("/users").then(guard(US)));
    if (u.role === "admin")
      tasks.push(
        cached("/users").then(guard(US)),
        (on("days") ? cached("/business-days") : Promise.resolve([])).then(
          guard(CL),
        ),
      );
    if (portfolio(u) && on("portfolio"))
      tasks.push(
        cached("/invoices").then(guard(I)),
        cached("/credit-accounts").then(guard(AC)),
      );
    if (["admin", "courier"].includes(u.role) && on("portfolio"))
      tasks.push(cached("/settlements").then(guard(SS)));
    const results = await Promise.allSettled(tasks);
    if (
      revision !== refreshVersion.current ||
      epoch !== authEpoch.current ||
      subject.current !== u.id
    )
      return;
    REFRESHED((n) => n + 1);
    window.dispatchEvent(new Event("delipina:refresh"));
    const failure = results.find((r) => r.status === "rejected");
    if (failure?.status === "rejected") throw failure.reason;
  }
  useEffect(() => {
    (async () => {
      try {
        C(await api("/config"));
        const u = await api("/me");
        subject.current = u.id;
        U(u);
        await refresh(u);
      } catch {
        if (!navigator.onLine) {
          const u = await savedIdentity();
          if (u) {
            subject.current = u.id;
            U(u);
            await refresh(u);
          }
        }
      } finally {
        L(false);
      }
    })();
    if (!nativeApp) navigator.serviceWorker?.register("/sw.js");
    const online = () => {
      ON(true);
      run(async () => {
        const errors = await sync();
        if (errors.length) E("Cambios pendientes: " + errors.join("; "));
        await refresh();
      });
    };
    const offline = () => ON(false);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, [user?.id]);
  useEffect(() => {
    if (!user) return;
    if (user.demo) {
      const timer = setInterval(() => { if (!document.hidden) void run(() => refresh()); }, 15000);
      return () => clearInterval(timer);
    }
    if (nativeApp) {
      let active = true;
      const refreshNow = () => {
        if (active && !document.hidden) void run(() => refresh());
      };
      const timer = setInterval(refreshNow, 15000);
      const events = NativeBridge.addListener("refresh", refreshNow);
      const actions = NativeBridge.addListener("notificationAction", (n) => {
        if (active)
          void openNotice({ ...n, revision: Number(n.revision) || undefined });
      });
      void NativeBridge.launchNotice().then((n) => {
        if (active && n.id)
          void openNotice({ ...n, revision: Number(n.revision) || undefined });
      });
      document.addEventListener("visibilitychange", refreshNow);
      return () => {
        active = false;
        clearInterval(timer);
        document.removeEventListener("visibilitychange", refreshNow);
        void events.then((e) => e.remove());
        void actions.then((e) => e.remove());
      };
    }
    const socket = io();
    socket.on("refresh", () => run(() => refresh()));
    socket.on("connect", () => run(() => refresh()));
    return () => {
      socket.disconnect();
    };
  }, [user?.id]);
  useEffect(() => {
    const handler = (e) => {
      if (e.key === "Escape") {
        M(null);
        F(false);
        D(false);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);
  useEffect(() => {
    if (nativeApp || loading || user || !config?.googleClientId) return;
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = () => {
      google.accounts.id.initialize({
        client_id: config.googleClientId,
        callback: (r) =>
          run(async () => {
            const u = await api("/auth/google", {
              method: "POST",
              body: { credential: r.credential },
            });
            await enter(u);
          }),
      });
      google.accounts.id.renderButton(document.getElementById("google"), {
        theme: "outline",
        size: "large",
      });
    };
    document.head.append(script);
    return () => script.remove();
  }, [config, user, loading]);
  async function action(o, a, extra = {}) {
    await run(async () => {
      await api(`/orders/${o.id}/action`, {
        method: "POST",
        body: { action: a, ...extra },
      });
      await refresh();
    });
  }
  const admin = user?.role === "admin",
    plantAdmin = user?.role === "custom" && has(user, "orders"),
    prep =
      view === "plant" || (user?.role === "preparation" && view === "orders"),
    client = customer(user),
    delivery = user?.role === "courier";
  const editUser = (u) => M({ kind: "editUser", user: u });
  const deleteUser = (u) => M({ kind: "deleteUser", user: u });
  const restoreUser = (u) =>
    run(async () => {
      await api("/users/" + u.id, {
        method: "PATCH",
        body: { active: true, restore: true },
      });
      await refresh();
    });
  const editProduct = (p) => M({ kind: "editProduct", product: p });
  const toggleProduct = (p) =>
    run(async () => {
      await api("/products/" + p.id, {
        method: "PATCH",
        body: { ...p, price: Number(p.price), active: !p.active },
      });
      await refresh();
    });
  const quickActionsFor = (o: any) =>
    (admin || plantAdmin) && o.status === "pending" ? (
      <div className="actions quick-order-actions">
        {isModuleEnabled(settings, "recurrences") && (
          <SuggestedProgramButton
            order={o}
            disabled={loading}
            onProgram={(suggestion) =>
              M({ kind: "program", order: o, suggestion })
            }
          />
        )}
        <Button
          aria-label="Aceptar pedido"
          disabled={loading}
          onClick={() => action(o, "confirm")}
        >
          ✓ Aceptar
        </Button>
        <Button
          className="danger"
          disabled={loading}
          onClick={() => M({ kind: "reject", order: o })}
        >
          ✕ Rechazar
        </Button>
      </div>
    ) : null;
  const actionsFor = (o: any) => (
    <div className="actions">
      {quickActionsFor(o)}
      {(admin || prep) && o.status === "confirmed" && (
        <Button onClick={() => action(o, "prepare")}>
          Iniciar preparación
        </Button>
      )}
      {(admin || prep) && o.status === "preparing" && (
        <Button onClick={() => action(o, "ready")}>Marcar listo</Button>
      )}
      {admin && o.status === "ready" && (
        <Button onClick={() => action(o, "depart")}>Iniciar recorrido</Button>
      )}
      {(admin || (delivery && o.courier_id === user.id)) &&
        o.status === "enroute" && (
          <>
            <Button
              onClick={() =>
                delivery
                  ? M({ kind: "deliver", order: o })
                  : action(o, "deliver")
              }
            >
              Confirmar entrega
            </Button>
            <Button
              className="neutral"
              onClick={() => M({ kind: "failed", order: o })}
            >
              Entrega fallida
            </Button>
          </>
        )}
      {admin &&
        (["confirmed", "preparing", "ready"].includes(o.status) ||
          (o.status === "rejected" && o.delivery_failed_at)) && (
          <Button
            className="neutral"
            onClick={() => M({ kind: "assign", order: o })}
          >
            {o.courier_id ? "Reasignar mensajero" : "Asignar mensajero"}
          </Button>
        )}
      {!prep && localDelivery(o.city) && (
        <Button
          className="neutral"
          component="a"
          href={mapsUrl([o], routeOrigin(settings))}
          disabled={!routeOrigin(settings)}
          target="_blank"
          rel="noreferrer"
        >
          Ver mapa
        </Button>
      )}
      {client &&
        [
          "bucaramanga",
          "piedecuesta",
          "girón",
          "giron",
          "floridablanca",
        ].includes((o.city || "").toLowerCase()) &&
        o.status === "enroute" && (
          <Button
            className="neutral"
            onClick={() => M({ kind: "tracking", order: o })}
          >
            Seguir entrega
          </Button>
        )}
      {client &&
        !o.cancel_requested &&
        !["delivered", "rejected", "cancelled"].includes(o.status) && (
          <Button
            className="neutral"
            onClick={() => action(o, "request_cancel")}
          >
            Solicitar cancelación
          </Button>
        )}
      {admin &&
        o.cancel_requested &&
        !["delivered", "rejected", "cancelled"].includes(o.status) && (
          <>
            <Button className="danger" onClick={() => action(o, "cancel")}>
              Aprobar cancelación
            </Button>
            <Button
              className="neutral"
              onClick={() => action(o, "deny_cancel")}
            >
              Rechazar cancelación
            </Button>
          </>
        )}
      {admin &&
        !["delivered", "cancelled"].includes(o.status) &&
        (o.status !== "rejected" || o.delivery_failed_at) && (
          <Button
            className="neutral"
            onClick={() => M({ kind: "reschedule", order: o })}
          >
            Reprogramar
          </Button>
        )}
    </div>
  );
  if (loading) return <LoadingScreen />;
  if (!user)
    return (
      <main className="login">
        <img src="/logo.png" alt="Delipiña" />
        <h1>Piña lista para tu negocio</h1>
        <p>
          Calidad, frescura y diferentes presentaciones para tu operación
          comercial.
        </p>
        {nativeApp ? (
          <Button
            onClick={() =>
              run(async () => {
                const u = await NativeBridge.signInGoogle();
                await enter(u);
              })
            }
          >
            <GoogleIcon sx={{ mr: 1 }} />
            Ingresar con Google
          </Button>
        ) : (
          <div id="google" />
        )}
        <AppleWebButton
          onSuccess={enter}
          onError={(e) =>
            run(async () => {
              throw e;
            })
          }
        />
        {nativeIOS && (
          <Button
            variant="contained"
            sx={{
              backgroundColor: "#000",
              color: "#fff",
              "&:hover": { backgroundColor: "#222" },
              mt: 1,
            }}
            onClick={() =>
              run(async () => {
                await enter(await NativeBridge.signInApple());
              })
            }
          >
            <AppleIcon sx={{ mr: 1 }} />
            Ingresa con Apple
          </Button>
        )}
        {!config?.googleClientId && (
          <p>El ingreso con Google requiere configurar el proyecto OAuth.</p>
        )}
        {config?.reviewDemo && <ReviewLogin onSuccess={enter} />}
        {config?.devAuth && (
          <section>
            <small>ENTORNO LOCAL · DATOS FICTICIOS</small>
            <h2>Explorar la aplicación</h2>
            {Object.entries(roles).map(([r, n]) => (
              <Button
                key={r}
                onClick={() =>
                  run(async () =>
                    enter(
                      await api("/auth/dev", {
                        method: "POST",
                        body: { email: r + "@demo.test" },
                      }),
                    ),
                  )
                }
              >
                {n} →
              </Button>
            ))}
          </section>
        )}
        {error && <p role="alert">{error}</p>}
      </main>
    );
  const currentDay =
    business?.day ||
    new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  const selectedDay = dayFilter || currentDay;
  const scoped = orders.filter(
    (o) =>
      (o.operation_day
        ? String(o.operation_day).slice(0, 10)
        : new Date(o.window_start).toLocaleDateString("en-CA", {
            timeZone: "America/Bogota",
          })) === selectedDay &&
      ((prep && full) ||
        !search ||
        o.client_name?.toLowerCase().includes(search.toLowerCase())) &&
      (prep ||
        !courier ||
        (courier === "unassigned"
          ? !o.courier_id
          : o.courier_id === courier)) &&
      (view !== "deliveries" ||
        (deliveryFilter === "mine" ? o.courier_id === user.id : !o.courier_id)),
  );
  const selected = scoped
    .filter((o) => (prep && full) || !status || o.status === status)
    .sort((a, b) =>
      prep
        ? comparePlantOrders(a, b)
        : (a.status === "pending" ? -1 : a.status === "ready" && prep ? 1 : 0) -
            (b.status === "pending"
              ? -1
              : b.status === "ready" && prep
                ? 1
                : 0) || +new Date(a.window_start) - +new Date(b.window_start),
    );
  function urgency(o) {
    const left = +new Date(o.window_end) - Date.now();
    return left < 0
      ? ["red", "Rango vencido"]
      : left < 3600000
        ? ["orange", "Margen ajustado"]
        : ["green", "Con tiempo"];
  }

  return (
    <>
      <PullIndicator controller={pull} />
      <FeedbackSnackbar
        message={error || notice}
        severity={error ? "error" : "success"}
        onClose={() => {
          E("");
          S("");
        }}
      />
      {!nativeApp && !user.demo && (
        <NativePair
          userId={user?.id}
          onLinked={() => window.dispatchEvent(new Event("native-push-linked"))}
        />
      )}
      {!guide.open && <PushPermissionPrompt controller={push} />}
      <GuidedTour
        controller={guide}
        onNavigate={(id) => {
          M(null);
          D(false);
          navigateModule(id);
        }}
      />

      <Navigation
        settings={settings}
        user={user}
        view={view}
        online={online}
        pending={pending}
        business={business}
        unread={noticeCounts.reduce((sum, n) => sum + n.count, 0)}
        counts={Object.fromEntries(
          noticeCounts.map((n) => [n.module, n.count]),
        )}
        onNotice={() => D(!drawer)}
        onNavigate={navigateModule}
        onLogout={() =>
          run(async () => {
            const nativeDevice = localStorage.getItem(
              "delipina-native-device:" + user.id,
            );
            if (nativeDevice)
              await api("/native-push/device", {
                method: "PUT",
                body: { id: nativeDevice, enabled: false },
              }).catch(() => {});
            await api("/logout", { method: "POST" });
            clearData();
            await clearOffline();
            U(null);
          })
        }
      />
      <SecondaryActions
        role={user.role}
        user={user}
        onAction={M}
        settings={settings}
      />
      {modal === 'announcements' && user.role === 'admin' && <AnnouncementsManager onClose={() => M(null)} />}
      {announcement && <AnnouncementViewer key={announcement.id} value={announcement} onClose={() => { ANN(null); void run(() => refresh()); }} />}
      {user.demo && <Alert severity="info" sx={{ mx: 2, mt: 1 }}>Demostración · Datos ficticios · Sin operaciones reales</Alert>}
      <WorkspaceDialog full={prep && full} onClose={() => F(false)}>
        <main
          className={
            prep && full ? "workspace plant-workspace-full" : "workspace"
          }
        >
          {delivery && !user.demo && (
            <GPS
              active={orders.some(
                (o) =>
                  o.courier_id === user.id &&
                  o.status === "enroute" &&
                  [
                    "bucaramanga",
                    "piedecuesta",
                    "girón",
                    "giron",
                    "floridablanca",
                  ].includes((o.city || "").toLowerCase()),
              )}
              onError={E}
            />
          )}

          {prep && full ? (
            <div className="plant-focus-controls heading-actions">
              <Button
                className="neutral module-refresh"
                aria-label="Actualizar módulo"
                disabled={pull.busy}
                onClick={() => pull.refresh()}
              >
                ↻
              </Button>
              <Button className="neutral" onClick={() => F(false)}>
                Minimizar
              </Button>
            </div>
          ) : (
            <div className="heading">
              <div>
                <small>DELIPIÑA / OPERACIÓN</small>
                <h1>
                  {(profileNavigation(user, settings).find(
                    (row) => row[0] === view,
                  )?.[1] as string) ||
                    (view === "inventory"
                      ? "Inventario"
                      : view === "payments"
                        ? client
                          ? "Mi cartera"
                          : "Cartera de clientes"
                        : view === "recurrences"
                          ? "Frecuencias"
                          : view === "audit"
                            ? "Trazabilidad"
                            : view === "days"
                              ? "Jornadas"
                              : view === "analytics"
                                ? "Inteligencia de negocio"
                                : view === "users"
                                  ? "Usuarios"
                                  : view === "catalog"
                                    ? "Catálogo"
                                    : view === "settings"
                                      ? "Ajustes"
                                      : prep
                                        ? plantAdmin
                                          ? "Pedidos de planta"
                                          : "Planta"
                                        : client
                                          ? "Mis pedidos"
                                          : delivery
                                            ? "Entregas"
                                            : "Pedidos del día")}
                </h1>
                <p>
                  {view === "settings" || view.startsWith("settings-")
                    ? "Preferencias y administración de tu cuenta."
                    : client && view === "payments"
                      ? "Tus compras, tu saldo y tus abonos."
                      : prep
                        ? "Cantidades claras, entregas a tiempo."
                        : client
                          ? "Organiza tu próxima entrega."
                          : "Cada pedido, en su momento."}
                </p>
              </div>
              <div className="heading-actions">
                {(admin || plantAdmin || client) &&
                  view === "orders" &&
                  isModuleEnabled(settings, "orders") && (
                    <Button onClick={() => M("order")}>＋ Crear pedido</Button>
                  )}
                <Button
                  className="neutral module-refresh"
                  aria-label="Actualizar módulo"
                  disabled={pull.busy}
                  onClick={() => pull.refresh()}
                >
                  ↻
                </Button>
                {prep && (
                  <Button className="neutral" onClick={() => F(!full)}>
                    {full ? "Minimizar" : "Maximizar"}
                  </Button>
                )}
              </div>
            </div>
          )}
          {!online && (
            <div className="banner">
              Consulta guardada en este dispositivo. Los pedidos nuevos se
              envían al reconectar y vuelven a validar horario, precios y cupo.
            </div>
          )}
          {(client || has(user, "orders")) &&
            ["orders", "recurrences"].includes(view) && (
              <Tabs
                value={view === "recurrences" ? "recurrences" : "orders"}
                onChange={(_, v) => V(v)}
              >
                <Tab value="orders" label="Pedidos" />
                {isModuleEnabled(settings, "recurrences") && (
                  <Tab value="recurrences" label="Frecuencias" />
                )}
              </Tabs>
            )}
          {!isModuleEnabled(settings, featureForView(view)) ? (
            <section className="panel">
              <h2>Módulo deshabilitado</h2>
              <p>Este módulo está deshabilitado en los ajustes de Delipiña.</p>
              <Button onClick={() => V("settings")}>Abrir Ajustes</Button>
            </section>
          ) : view === "inventory" && has(user, "inventory") ? (
            <InventoryView money={money} />
          ) : view === "catalog" && has(user, "catalog") ? (
            <CatalogView
              products={products}
              onAction={M}
              onEditProduct={editProduct}
              onRefresh={() => run(() => refresh())}
            />
          ) : view === "settings" || view.startsWith("settings-") ? (
            <SettingsView
              key={view}
              section={
                view === "settings" ? "general" : view.slice("settings-".length)
              }
              onAccountDeleted={async () => {
                await api("/logout", { method: "POST" }).catch(() => {});
                clearData();
                await clearOffline();
                U(null);
              }}
              onShowGuide={guide.start}
              {...{ user, push, settings, users, products, branches, accounts }}
              onAction={M}
              onEditUser={editUser}
              onRemoveUser={deleteUser}
              onRestoreUser={restoreUser}
              onEditProduct={editProduct}
              onToggleProduct={toggleProduct}
              onRefresh={() => run(() => refresh())}
            />
          ) : view === "recurrences" ? (
            <SchedulesView products={products} money={money} />
          ) : view === "audit" ? (
            <ServerTable kind="audit" />
          ) : view === "days" ? (
            <ServerTable kind="days" canDelete={admin} />
          ) : view === "analytics" && has(user, "analytics") ? (
            <AnalyticsView money={money} labels={labels} closings={closings} />
          ) : view === "payments" ? (
            <>
              {portfolio(user) && (
                <CreditsView
                  accounts={accounts}
                  user={user}
                  payments={payments}
                  money={money}
                  onReview={(client) => M({ kind: "creditDetail", client })}
                  onPay={(client) => M({ kind: "payment", client })}
                  onChanged={refresh}
                  onPayments={(client) => M({ kind: "paymentHistory", client })}
                  onVerify={async (p) => {
                    await api("/payments/" + p.id + "/verify", {
                      method: "POST",
                    });
                    await refresh();
                  }}
                />
              )}
              {has(user, "days") && isModuleEnabled(settings, "days") && (
                <ServerTable kind="days" canDelete={admin} />
              )}
              {(admin || delivery) && (
                <SettlementsView user={user} money={money} />
              )}
            </>
          ) : (
            <>
              {delivery && (
                <Tabs value={deliveryFilter} onChange={(_, v) => DF(v)}>
                  <Tab value="mine" label="Mis entregas" />
                  <Tab value="available" label="Disponibles" />
                </Tabs>
              )}
              {!client && !prep && (
                <div className="stats">
                  {[
                    ["", "Todos"],
                    ["pending", "Por confirmar"],
                    ["preparing", "En preparación"],
                    ["ready", "Listos"],
                    ["enroute", "En camino"],
                    ["delivered", "Entregados"],
                  ].map(([s, l]) => (
                    <Button
                      className={status === s ? "active" : ""}
                      key={s}
                      onClick={() => ST(s)}
                    >
                      <span>{l}</span>
                      <strong>
                        {scoped.filter((o) => !s || o.status === s).length}
                      </strong>
                    </Button>
                  ))}
                </div>
              )}
              {!(prep && full) && (
                <div className="toolbar">
                  {(prep || view === "orders" || view === "deliveries") && (
                    <Field
                      label="Fecha de pedidos"
                      type="date"
                      value={selectedDay}
                      onChange={(e) => DAY(e.target.value)}
                      sx={{ m: 0, minWidth: 170, flex: 1 }}
                    />
                  )}
                  {admin && (
                    <>
                      <Field
                        required={false}
                        label="Buscar cliente"
                        value={search}
                        onChange={(e) => Q(e.target.value)}
                        sx={{ m: 0, minWidth: 170, flex: 1 }}
                      />
                      {!prep && (
                        <Select
                          aria-label="Mensajero"
                          value={courier}
                          onChange={(e) => CR(e.target.value)}
                        >
                          <option value="">Todos los mensajeros</option>
                          <option value="unassigned">
                            Sin mensajero asignado
                          </option>
                          {users
                            .filter((u) => u.role === "courier")
                            .map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                        </Select>
                      )}
                    </>
                  )}
                  <Select
                    aria-label="Estado"
                    value={status}
                    onChange={(e) => ST(e.target.value)}
                  >
                    <option value="">Todos los estados</option>
                    {Object.entries(labels).map(([s, l]) => (
                      <option value={s} key={s}>
                        {l}
                      </option>
                    ))}
                  </Select>
                  <span>{selected.length} pedidos</span>
                </div>
              )}
              {delivery && (
                <DeliveryRoute
                  orders={orders}
                  refreshToken={refreshToken}
                  scope={deliveryFilter}
                  onRefresh={refresh}
                  day={selectedDay}
                  originLocation={settings?.originLocation}
                  originCity={settings?.originCity}
                  user={user}
                  origin={
                    settings?.origin ||
                    "Plaza San Francisco, Bucaramanga, Colombia"
                  }
                />
              )}
              {admin && view === "orders" && (
                <RouteRequests onRefresh={refresh} day={selectedDay} />
              )}
              <OrderCards
                orders={selected}
                onSelectGroup={(members) =>
                  M({ kind: "orderGroup", orderIds: members.map((o) => o.id) })
                }
                userRole={prep ? "preparation" : user.role}
                actionsFor={prep ? () => null : quickActionsFor}
                urgency={urgency}
                labels={labels}
                money={money}
                date={date}
                onSelect={(o) => M({ kind: "orderDetail", order: o })}
              />
              {!selected.length && (
                <div className="empty">
                  <span>✧</span>
                  <h2>Todo despejado por aquí</h2>
                  <p>Los pedidos aparecerán cuando se registren.</p>
                </div>
              )}
            </>
          )}
          {!(prep && full) && (
            <footer>
              Plaza San Francisco · Bucaramanga{" "}
              <span>
                {config?.devAuth
                  ? "Datos de demostración solo en el entorno local"
                  : "Delipiña · Pedidos y entregas"}
              </span>
            </footer>
          )}
        </main>
      </WorkspaceDialog>
      {drawer && (
        <NoticeDrawer
          onClose={() => D(false)}
          onDeleteAll={() => run(async () => {
            await api("/notifications", { method: "DELETE" });
            await refresh();
            return true;
          })}
          onMarkRead={() =>
            run(async () => {
              await api("/notifications/read", { method: "POST" });
              await refresh();
            })
          }
        >
          <NotificationFeed
            key={user.id}
            refreshToken={refreshToken}
            onSelect={openNotice}
            canRespond={has(user, "orders")}
            onDismiss={(n) =>
              run(async () => {
                await api("/notifications/" + n.id + "/dismiss", {
                  method: "POST",
                  body: { revision: n.revision },
                });
                await refresh();
              })
            }
            onAction={(n, action) =>
              run(async () => {
                await api("/orders/" + n.order_id + "/action", {
                  method: "POST",
                  body: { action, notificationId: n.id, revision: n.revision },
                });
                await refresh();
              })
            }
            labels={labels}
            date={date}
          />
        </NoticeDrawer>
      )}
      {modal && modal !== 'announcements' && (
        <Modal
          wide={
            modal === "users" ||
            modal === "catalogList" ||
            modal === "order" ||
            modal.kind === "paymentHistory" ||
            modal.kind === "creditDetail" ||
            modal.kind === "price"
          }
          onClose={() => M(null)}
          title={
            typeof modal === "string"
              ? {
                  order: "Crear pedido",
                  user: "Crear usuario",
                  users: "Usuarios y acceso",
                  catalogList: "Catálogo de productos",
                  closeDay: "Cerrar jornada",
                  branch: "Crear sucursal",
                  catalog: "Catálogo",
                  settings: "Configuración",
                  adminActions: "Acciones",
                }[modal]
              : {
                  program: "Programar pedido",
                  reject: "Revisar rechazo",
                  failed: "Entrega fallida",
                  orderGroup: "Pedidos del cliente",
                  assign: modal.order?.courier_id
                    ? "Reasignar mensajero"
                    : "Asignar mensajero",
                  map: "Recorrido",
                  payment: client ? "Enviar abono" : "Registrar abono",
                  paymentHistory: "Abonos del cliente",
                  invoice: "Vincular factura externa",
                  tracking: "Seguimiento",
                  deliver: "Confirmar entrega y dinero recibido",
                  settlement: "Confirmar cuadre diario",
                  credit: "Autorizar cupo",
                  price: "Precio especial por cliente",
                  createUser:
                    modal.group === "clients"
                      ? "Crear cliente"
                      : "Crear usuario interno",
                  members: "Usuarios del cliente",
                  branches: "Sucursales del cliente",
                  editUser: "Editar usuario",
                  deleteUser: "Eliminar usuario",
                  editProduct: "Editar producto",
                  orderDetail: "Detalle del pedido",
                  creditDetail: "Pedidos y saldo del cliente",
                  reschedule: "Reprogramar entrega",
                }[modal.kind]
          }
        >
          {error && <Alert severity="error">{error}</Alert>}
          {modal === "catalogList" && admin && (
            <>
              <Button onClick={() => M("catalog")}>Crear producto</Button>
              <ManagementTable
                kind="catalog"
                rows={products}
                onEdit={editProduct}
                onRemove={toggleProduct}
                onRestore={toggleProduct}
              />
            </>
          )}
          {modal === "closeDay" && admin && (
            <Form
              onSubmit={(b) =>
                run(async () => {
                  await api("/business-day/close", {
                    method: "POST",
                    body: { day: b.day },
                  });
                  M(null);
                  S("Jornada cerrada. El historial y los saldos se conservan.");
                  await refresh();
                })
              }
            >
              <Field
                name="day"
                label="Día de la jornada"
                type="date"
                defaultValue={business?.day}
              />
              <p>
                Se guardará el resumen del día. Los pedidos programados para
                mañana seguirán en la jornada de mañana. Antes de cerrar deben
                resolverse los pedidos y verificarse las transferencias de este
                día.
              </p>
              <Button type="submit">Confirmar cierre de jornada</Button>
            </Form>
          )}
          {modal.kind === "program" && (
            <ProgramOrderForm
              order={modal.order}
              suggestion={modal.suggestion}
              onSubmit={async (recurrence) => {
                await api(`/orders/${modal.order.id}/action`, {
                  method: "POST",
                  body: { action: "confirm", program: true, recurrence },
                });
                M(null);
                S("Pedido aceptado y frecuencia programada");
                await refresh();
              }}
            />
          )}
          {modal === "order" && (
            <OrderForm
              admin={admin || plantAdmin}
              {...{
                users,
                branches,
                products,
                settings,
                user,
                business,
              }}
              onSubmit={(b) =>
                run(async () => {
                  const r = await submitOrder(b);
                  M(null);
                  S(
                    r.queued
                      ? "Pedido guardado para sincronizar. Aún no está confirmado."
                      : r.window_start &&
                          new Date(r.window_start).toLocaleDateString() !==
                            new Date(b.start).toLocaleDateString()
                        ? "Pedido registrado para " + date(r.window_start)
                        : "Pedido registrado",
                  );
                  await refresh();
                })
              }
            />
          )}
          {modal === "users" && admin && (
            <>
              <Button onClick={() => M("user")}>Crear usuario</Button>
              <ManagementTable
                kind="users"
                rows={users}
                onEdit={editUser}
                onRemove={deleteUser}
                onRestore={restoreUser}
              />
            </>
          )}
          {modal.kind === "editUser" && (
            <Form
              onSubmit={(b) =>
                run(async () => {
                  await api("/users/" + modal.user.id, {
                    method: "PATCH",
                    body: {
                      name: b.name,
                      email: b.email,
                      role: b.role,
                      permissions: Object.keys(moduleLabels).filter(
                        (k) => b["module_" + k] === "on",
                      ),
                      creditLimit: Math.round(Number(b.creditLimit) * 100),
                      active: b.active === "on",
                      restore: !!modal.user.deleted_at && b.active === "on",
                    },
                  });
                  M(null);
                  await refresh();
                })
              }
            >
              <Field
                label="Nombre"
                name="name"
                defaultValue={modal.user.name}
              />
              <Field
                label="Correo Google"
                name="email"
                type="email"
                defaultValue={modal.user.email}
              />
              <RoleFields
                allRoles
                role={modal.user.role}
                permissions={modal.user.permissions || ["orders", "plant"]}
                client={modal.user.role === "client"}
              />

              <Field
                label="Cupo total COP"
                type="number"
                name="creditLimit"
                min="0"
                defaultValue={Number(modal.user.credit_limit) / 100}
              />
              <FormControlLabel
                control={
                  <Switch name="active" defaultChecked={modal.user.active} />
                }
                label="Acceso activo"
              />
              <p>
                Si cambias el correo o el rol, se revocan sus sesiones. El nuevo
                correo deberá verificarse con Google.
              </p>
              <Button type="submit">Guardar usuario</Button>
            </Form>
          )}
          {modal.kind === "deleteUser" && (
            <>
              <p>
                ¿Eliminar el acceso de <strong>{modal.user.name}</strong>?
              </p>
              <p>
                Puedes restaurarlo durante 20 días. Después se eliminarán
                definitivamente su acceso y datos de perfil; el historial de
                pedidos y cobros conservará solo una referencia anónima.
              </p>
              <Button
                className="danger"
                onClick={() =>
                  run(async () => {
                    await api("/users/" + modal.user.id, { method: "DELETE" });
                    M(null);
                    await refresh();
                  })
                }
              >
                Eliminar usuario
              </Button>
            </>
          )}
          {modal.kind === "members" && (
            <MembersEditor admin clientId={modal.clientId} />
          )}
          {modal.kind === "editProduct" && (
            <ProductEditor
              product={modal.product}
              onSaved={async () => {
                M(null);
                S("Producto guardado");
                await refresh();
              }}
            />
          )}
          {(modal === "user" || modal.kind === "createUser") && (
            <Form
              onSubmit={(b) =>
                run(async () => {
                  await api("/users", {
                    method: "POST",
                    body: {
                      ...b,
                      permissions: Object.keys(moduleLabels).filter(
                        (k) => b["module_" + k] === "on",
                      ),
                      creditLimit: Math.round(Number(b.creditLimit || 0) * 100),
                    },
                  });
                  M(null);
                  await refresh();
                })
              }
            >
              <Field label="Nombre" name="name" />
              <Field label="Correo Google" name="email" type="email" />
              <RoleFields client={modal.group === "clients"} />

              {(modal === "user" || modal.group === "clients") && (
                <Field
                  label="Cupo autorizado COP (0 sin crédito)"
                  name="creditLimit"
                  type="number"
                  defaultValue="0"
                  min="0"
                />
              )}
              <Button type="submit">Crear usuario</Button>
            </Form>
          )}
          {modal === "branch" && (
            <BranchEditor
              users={admin ? users : []}
              clientId={admin ? undefined : user.clientId || user.id}
              onSaved={async () => {
                M(null);
                await refresh();
              }}
            />
          )}
          {modal.kind === "branches" && admin && (
            <BranchManager
              clientId={modal.clientId}
              branches={branches}
              onSaved={refresh}
            />
          )}
          {modal === "catalog" && (
            <ProductEditor
              onSaved={async () => {
                M(null);
                S("Producto guardado");
                await refresh();
              }}
            />
          )}
          {modal === "adminActions" && (
            <div className="stack">
              <Button onClick={() => M("user")}>Crear usuario</Button>
              <Button onClick={() => M("catalog")}>Catálogo</Button>
              <Button onClick={() => M("settings")}>Configuración</Button>
              <Button onClick={() => M({ kind: "credit" })}>
                Autorizar cupo
              </Button>
              <Button onClick={() => M({ kind: "price" })}>
                Precios por cliente
              </Button>
              <Button onClick={() => M("branch")}>Crear sucursal</Button>
            </div>
          )}
          {["reject", "failed"].includes(modal.kind) && (
            <Form
              onSubmit={(b) =>
                run(async () => {
                  await api("/orders/" + modal.order.id + "/action", {
                    method: "POST",
                    body: { action: modal.kind, reason: b.reason },
                  });
                  M(null);
                  await refresh();
                })
              }
            >
              <Field
                name="reason"
                label={
                  modal.kind === "reject"
                    ? "Motivo (opcional)"
                    : "Motivo de entrega fallida"
                }
                required={modal.kind === "failed"}
              />
              <Button
                type="submit"
                className={modal.kind === "reject" ? "danger" : ""}
              >
                Confirmar {modal.kind === "reject" ? "rechazo" : "incidencia"}
              </Button>
            </Form>
          )}
          {modal.kind === "deliver" && (
            <DeliveryConfirm
              order={modal.order}
              onDone={async () => {
                M(null);
                await refresh();
              }}
            />
          )}
          {modal.kind === "tracking" && <Tracking orderId={modal.order.id} />}
          {modal.kind === "credit" && (
            <Form
              onSubmit={(b) =>
                run(async () => {
                  await api("/users/" + b.clientId, {
                    method: "PATCH",
                    body: {
                      creditLimit: Math.round(Number(b.creditLimit) * 100),
                      active: true,
                    },
                  });
                  M(null);
                  await refresh();
                })
              }
            >
              <Select label="Cliente" name="clientId">
                {users
                  .filter((u) => u.role === "client")
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} · cupo {money(u.credit_limit)} · reservado{" "}
                      {money(u.credit_used)}
                    </option>
                  ))}
              </Select>
              <Field
                name="creditLimit"
                label="Cupo total COP"
                type="number"
                min="0"
              />
              <Button type="submit">Guardar cupo</Button>
            </Form>
          )}
          {modal.kind === "price" && (
            <ClientPriceCatalog
              users={users}
              initialClientId={modal.clientId}
              money={money}
              onSaved={() => refresh()}
            />
          )}
          {modal.kind === "assign" && (
            <Form
              onSubmit={(b) =>
                run(async () => {
                  await api("/orders/" + modal.order.id + "/action", {
                    method: "POST",
                    body: { action: "assign", courierId: b.courierId },
                  });
                  M(null);
                  await refresh();
                })
              }
            >
              <Select label="Mensajero" name="courierId">
                {users
                  .filter((u) => u.role === "courier")
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </Select>
              <Button type="submit">Guardar asignación</Button>
            </Form>
          )}
          {modal.kind === "map" && (
            <>
              <p>
                {settings?.origin} → {modal.order.address}, {modal.order.city}
              </p>
              <p>
                Ruta y tiempos se consultan en Google Maps. Aún no hay ubicación
                en vivo ni ETA calculada en la aplicación.
              </p>
              <a
                className="button"
                href={mapsUrl([modal.order], routeOrigin(settings))}
                target="_blank"
                rel="noreferrer"
              >
                Abrir recorrido en Google Maps ↗
              </a>
            </>
          )}
          {modal.kind === "payment" && (
            <GeneralPaymentForm
              client={modal.client}
              user={user}
              business={business}
              money={money}
              onSaved={async (r) => {
                M(null);
                S(
                  client
                    ? "Abono enviado para revisión"
                    : "Abono registrado en jornada " + r.businessDay,
                );
                await refresh();
              }}
            />
          )}
          {modal.kind === "paymentHistory" && (
            <PaymentHistory
              client={modal.client}
              money={money}
              onChanged={refresh}
              onVerify={
                admin
                  ? async (p) => {
                      await api(`/payments/${p.id}/verify`, { method: "POST" });
                      await refresh();
                    }
                  : undefined
              }
            />
          )}
          {modal.kind === "creditDetail" && (
            <CreditDetails
              client={
                accounts.find((a) => a.id === modal.client.id) || modal.client
              }
              money={money}
              canPay={admin || delivery}
              onPay={(client) => M({ kind: "payment", client })}
            />
          )}
          {modal.kind === "orderGroup" && (
            <section>
              {modal.orderIds.map((id, n) => {
                const o = orders.find((o) => o.id === id);
                return (
                  o && (
                    <Accordion
                      key={id}
                      defaultExpanded={modal.orderIds.length === 1}
                    >
                      <AccordionSummary expandIcon={<ExpandMore />}>
                        <div className="group-detail-heading">
                          <strong>Pedido {n + 1}</strong>
                          <StatusChip status={o.status} />
                          <small>{date(o.window_start)}</small>
                        </div>
                      </AccordionSummary>
                      <AccordionDetails>
                        <OrderDetails
                          order={o}
                          userRole={prep ? "preparation" : user.role}
                          actions={actionsFor(o)}
                          labels={labels}
                          money={money}
                          date={date}
                        />
                      </AccordionDetails>
                    </Accordion>
                  )
                );
              })}
            </section>
          )}
          {modal.kind === "orderDetail" && (
            <OrderDetails
              order={orders.find((o) => o.id === modal.order.id) || modal.order}
              userRole={prep ? "preparation" : user.role}
              actions={actionsFor(
                orders.find((o) => o.id === modal.order.id) || modal.order,
              )}
              labels={labels}
              money={money}
              date={date}
            />
          )}
          {modal.kind === "reschedule" && (
            <Form
              onSubmit={(b) =>
                run(async () => {
                  await api("/orders/" + modal.order.id + "/action", {
                    method: "POST",
                    body: { action: "reschedule", start: b.start, end: b.end },
                  });
                  M(null);
                  await refresh();
                })
              }
            >
              <Field
                name="start"
                label="Nueva entrega desde"
                type="datetime-local"
                defaultValue={suggestedDelivery(settings, business).start}
              />
              <Field
                name="end"
                label="Hasta"
                type="datetime-local"
                defaultValue={suggestedDelivery(settings, business).end}
              />
              <Button type="submit">Guardar reprogramación</Button>
            </Form>
          )}
          {modal.kind === "invoice" && (
            <Form
              onSubmit={(b) =>
                run(async () => {
                  await api("/invoices/" + modal.invoice.id, {
                    method: "PATCH",
                    body: b,
                  });
                  M(null);
                  await refresh();
                })
              }
            >
              <Field name="number" label="Número de factura externa" />
              <label>
                Foto opcional (PNG/JPG hasta 1,5 MB)
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(e) => {
                    const file = e.target.files[0];
                    if (!file) return;
                    run(async () => {
                      if (file.size > 1500000)
                        throw Error("La imagen supera 1,5 MB");
                      const data = await new Promise((resolve, reject) => {
                        const r = new FileReader();
                        r.onload = () =>
                          resolve(String(r.result).split(",")[1]);
                        r.onerror = reject;
                        r.readAsDataURL(file);
                      });
                      await api("/invoices/" + modal.invoice.id + "/photo", {
                        method: "POST",
                        body: { data },
                      });
                      S("Fotografía guardada");
                    });
                  }}
                />
              </label>
              <p>La factura se emite externamente.</p>
              <Button type="submit">Guardar número</Button>
            </Form>
          )}
        </Modal>
      )}
    </>
  );
}
function Form({ onSubmit, children }) {
  const submitting = useRef(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (submitting.current) return;
        submitting.current = true;
        try {
          await onSubmit(Object.fromEntries(new FormData(e.currentTarget)));
        } finally {
          submitting.current = false;
        }
      }}
    >
      {children}
    </form>
  );
}
function OrderForm({
  admin,
  users,
  branches,
  products,
  onSubmit,
  user,
  settings,
  business,
}) {
  const [c, C] = useState(
      admin
        ? users.find((u) => u.role === "client")?.id
        : user.clientId || user.id,
    ),
    [quant, Q] = useState({}),
    [recurrence, RC] = useState(emptyRecurrence),
    [branchId, BI] = useState(""),
    [pay, PAYMETHOD] = useState("cash");
  useEffect(() => {
    BI(branches.find((b) => b.client_id === c)?.id || "");
  }, [c, branches]);
  const chosenBranch = branches.find((b) => b.id === branchId);
  const cashAllowed = [
    "bucaramanga",
    "girón",
    "giron",
    "floridablanca",
    "piedecuesta",
  ].includes(chosenBranch?.city?.toLowerCase());
  useEffect(() => {
    PAYMETHOD(cashAllowed ? "cash" : "online");
  }, [branchId, cashAllowed]);
  const [suggested] = useState(() => suggestedDelivery(settings, business));
  const [orderStart, OS] = useState(suggested.start);
  const [orderEnd, OE] = useState(suggested.end);
  const scheduleKey = JSON.stringify(settings?.weeklySchedule);
  useEffect(() => {
    const next = suggestedDelivery(settings, business);
    OS(next.start);
    OE(next.end);
  }, [scheduleKey, business?.day, business?.closedAt]);
  const [priced, PR] = useState(products);
  useEffect(() => {
    let valid = true;
    if (admin && c)
      cached("/products?clientId=" + c)
        .then((p) => {
          if (valid) PR(p);
        })
        .catch(() => {});
    else PR(products);
    return () => {
      valid = false;
    };
  }, [c, products]);
  const suggestion = useFrequencySuggestion(
    {
      clientId: c,
      branchId,
      start:
        orderStart && Number.isFinite(+new Date(orderStart))
          ? new Date(orderStart).toISOString()
          : null,
      items: Object.entries(quant)
        .filter(([, q]) => Number(q) > 0)
        .map(([productId, quantity]) => ({
          productId,
          quantity: Number(quantity),
        })),
    },
    isModuleEnabled(settings, "recurrences") &&
      !!branchId &&
      !!orderStart &&
      Object.values(quant).some((q) => Number(q) > 0),
  );
  const [suggestedCart, SC] = useState("");
  const currentCart = JSON.stringify({
    c,
    branchId,
    quant,
    day: orderStart?.slice(0, 10),
  });
  useEffect(() => {
    if (suggestedCart && suggestedCart !== currentCart) {
      RC(emptyRecurrence);
      SC("");
    }
  }, [currentCart, suggestedCart]);

  return (
    <Form
      onSubmit={(b) =>
        onSubmit({
          recurrence,
          paymentMethod: pay,
          clientId: c,
          branchId: b.branchId,
          start: new Date(b.start).toISOString(),
          end: new Date(b.end).toISOString(),
          credit: b.credit === "on",
          notes: b.notes,
          items: Object.entries(quant)
            .filter(([, q]) => Number(q) > 0)
            .map(([productId, quantity]) => ({
              productId,
              quantity: Number(quantity),
            })),
        })
      }
    >
      {admin && (
        <Select label="Cliente" value={c} onChange={(e) => C(e.target.value)}>
          {users
            .filter((u) => u.role === "client")
            .map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
        </Select>
      )}
      <Select
        label="Sucursal"
        name="branchId"
        required
        value={branchId}
        onChange={(e) => BI(e.target.value)}
      >
        {branches
          .filter((b) => b.client_id === c)
          .map((b) => (
            <option key={b.id} value={b.id}>
              {b.address} · {b.city}
            </option>
          ))}
      </Select>
      <div className="row">
        <Field
          name="start"
          label="Entrega desde"
          type="datetime-local"
          value={orderStart}
          onChange={(e) => {
            const next = e.target.value;
            if (
              next &&
              (!orderStart || deliveryDay(next) !== deliveryDay(orderStart))
            )
              OE(deliveryClosing(settings, next));
            OS(next);
          }}
        />
        <Field
          name="end"
          label="Hasta"
          type="datetime-local"
          value={orderEnd}
          onChange={(e) => OE(e.target.value)}
        />
      </div>
      <p>
        Hora de Colombia · Desde: hora actual más anticipación. Hasta por
        defecto: cierre más anticipación del día de entrega.
      </p>
      <ProductChoices
        products={priced}
        quantities={quant}
        onQuantity={(id, value) => Q({ ...quant, [id]: value })}
        money={money}
      />
      <Select
        label="Forma de pago"
        value={pay}
        onChange={(e) => PAYMETHOD(e.target.value)}
      >
        {cashAllowed && <option value="cash">Efectivo contra entrega</option>}
        <option value="online">Transferencia / pago electrónico</option>
      </Select>
      {!cashAllowed && (
        <p>
          Fuera del área metropolitana el pago se realiza por medios
          electrónicos.
        </p>
      )}
      {suggestion && !recurrence.enabled && (
        <Alert
          severity="info"
          action={
            <ProgramButton
              onClick={() => {
                RC({ ...suggestion, enabled: true });
                SC(currentCart);
              }}
            >
              Programar
            </ProgramButton>
          }
        >
          {suggestion.evidence}. Puedes repetir este pedido automáticamente.
        </Alert>
      )}
      {suggestedCart && recurrence.enabled && (
        <p>
          Revisa la frecuencia propuesta. Primera repetición:{" "}
          {proposedNextDay(deliveryDay(orderStart), recurrence)}.
        </p>
      )}
      {isModuleEnabled(settings, "recurrences") && (
        <RecurrenceEditor
          value={recurrence}
          onChange={RC}
          baseDay={orderStart ? deliveryDay(orderStart) : undefined}
        />
      )}
      <FormControlLabel
        control={<Switch name="credit" />}
        label="Solicitar crédito autorizado"
      />
      <label>
        <Field
          name="notes"
          label="Observaciones"
          required={false}
          multiline
          rows={3}
          maxLength={1000}
        />
      </label>
      {recurrence.enabled ? (
        <ProgramButton type="submit">Programar</ProgramButton>
      ) : (
        <Button type="submit">
          {user.role === "admin"
            ? "Confirmar pedido"
            : "Enviar pedido para revisión"}
        </Button>
      )}
    </Form>
  );
}
createRoot(document.getElementById("root")).render(
  <Providers>
    <App />
  </Providers>,
);
