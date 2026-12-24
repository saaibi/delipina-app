import React, { useEffect, useRef, useState } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Alert from "@mui/material/Alert";
import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import Badge from "@mui/material/Badge";
import { cached } from "./offline";
import { NotificationList } from "./notifications";

export function NotificationFeed({ refreshToken, ...props }: any) {
  const [filter, setFilter] = useState("all");
  const [totals, setTotals] = useState({ total: 0, unread: 0 });
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const cursor = useRef<string | null>(null);
  const pages = useRef(1);
  const generation = useRef(0);
  const busy = useRef(false);
  const end = useRef<HTMLDivElement>(null);
  const fetchPage = (after: string | null) =>
    cached(
      "/notifications/page?filter=" +
        filter +
        (after ? "&cursor=" + encodeURIComponent(after) : ""),
    );

  useEffect(() => {
    const current = ++generation.current;
    busy.current = true;
    setLoading(true);
    setError("");
    // Refresh the loaded range so changed/hidden notices cannot remain stale.
    void (async () => {
      try {
        const collected: any[] = [];
        let next: string | null = null;
        let loaded = 0;
        do {
          const page = await fetchPage(next);
          if (current !== generation.current) return;
          if (page.totals) setTotals(page.totals);
          collected.push(...page.rows);
          next = page.nextCursor;
          loaded++;
        } while (next && loaded < pages.current);
        pages.current = loaded;
        cursor.current = next;
        setRows([...new Map(collected.map((n) => [n.id, n])).values()]);
        setHasMore(!!next);
      } catch (e) {
        if (current === generation.current) setError(e.message);
      } finally {
        if (current === generation.current) {
          busy.current = false;
          setLoading(false);
        }
      }
    })();
    return () => {
      generation.current++;
    };
  }, [refreshToken, retry, filter]);

  const loadMore = async () => {
    if (busy.current || !cursor.current) return;
    busy.current = true;
    setLoading(true);
    setError("");
    const current = generation.current;
    try {
      const page = await fetchPage(cursor.current);
      if (current !== generation.current) return;
      if (page.totals) setTotals(page.totals);
      setRows((previous) => [
        ...new Map([...previous, ...page.rows].map((n) => [n.id, n])).values(),
      ]);
      pages.current++;
      cursor.current = page.nextCursor;
      setHasMore(!!page.nextCursor);
    } catch (e) {
      if (current === generation.current) setError(e.message);
    } finally {
      if (current === generation.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (
      loading ||
      error ||
      !hasMore ||
      !end.current ||
      !window.IntersectionObserver
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore();
      },
      {
        root: end.current.closest("[data-notification-scroll]"),
        rootMargin: "0px 0px 100px 0px",
      },
    );
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [loading, error, hasMore, rows.length]);

  return (
    <>
      <Tabs
        value={filter}
        onChange={(_, value) => {
          if (value === filter) return;
          pages.current = 1;
          cursor.current = null;
          setRows([]);
          setHasMore(false);
          setFilter(value);
        }}
        variant="fullWidth"
        aria-label="Filtrar notificaciones"
        sx={{
          mb: 2,
          minHeight: 56,
          "&& .MuiTab-root": { fontWeight: 700, color: "text.secondary" },
          "&& .MuiTab-root.Mui-selected": {
            backgroundColor: "transparent !important",
            color: "primary.main",
          },
        }}
      >
        {[
          ["all", "Todas", totals.total],
          ["unread", "Sin leer", totals.unread],
        ].map(([value, label, count]) => (
          <Tab
            key={value}
            value={value}
            aria-label={`${label}: ${count}`}
            label={
              <Badge
                badgeContent={count}
                showZero
                max={9999}
                color="primary"
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 1,
                  "& .MuiBadge-badge": {
                    position: "static",
                    transform: "none",
                    minWidth: 26,
                    height: 26,
                    borderRadius: "50%",
                    px: 0.75,
                    fontWeight: 700,
                    fontSize: "0.8rem",
                    bgcolor: filter === value ? "primary.main" : "#e6eee1",
                    color:
                      filter === value
                        ? "primary.contrastText"
                        : "primary.main",
                  },
                }}
              >
                {label}
              </Badge>
            }
          />
        ))}
      </Tabs>
      {(rows.length > 0 || (!loading && !error)) && (
        <NotificationList rows={rows} {...props} />
      )}
      {error && (
        <Alert
          severity="error"
          action={
            <Button onClick={() => setRetry((n) => n + 1)}>Reintentar</Button>
          }
        >
          {error}
        </Alert>
      )}
      <Box ref={end} sx={{ minHeight: 40, textAlign: "center", py: 1 }}>
        {loading && (
          <Box role="status" aria-label="Cargando notificaciones">
            <CircularProgress size={24} />
          </Box>
        )}
        {!loading && hasMore && (
          <Button onClick={loadMore}>Cargar más notificaciones</Button>
        )}
      </Box>
    </>
  );
}
