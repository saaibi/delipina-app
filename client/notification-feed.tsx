import React, { useEffect, useRef, useState } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Alert from "@mui/material/Alert";
import { cached } from "./offline";
import { NotificationList } from "./notifications";

export function NotificationFeed({ refreshToken, ...props }: any) {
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
      "/notifications/page" +
        (after ? "?cursor=" + encodeURIComponent(after) : ""),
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
  }, [refreshToken, retry]);

  const loadMore = async () => {
    if (busy.current || !cursor.current) return;
    busy.current = true;
    setLoading(true);
    setError("");
    const current = generation.current;
    try {
      const page = await fetchPage(cursor.current);
      if (current !== generation.current) return;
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
