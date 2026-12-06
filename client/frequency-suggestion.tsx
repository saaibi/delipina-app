import React, { useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import AutoMode from "@mui/icons-material/AutoMode";
import { api } from "./offline";
import { Button } from "./ui";
import { RecurrenceEditor } from "./recurrences";
import { proposedNextDay, colombianDay } from "../shared/frequency-pattern";
const inFlight = new Map<string, Promise<any>>();
export function useFrequencySuggestion(candidate: any, enabled = true) {
  const [result, R] = useState<any>(null);
  const signature = JSON.stringify(candidate);
  useEffect(() => {
    let live = true;
    let timer: any;
    const load = () => {
      R(null);
      if (!enabled) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        let request = inFlight.get(signature);
        if (!request) {
          request = api("/schedules/suggestion", {
            method: "POST",
            body: JSON.parse(signature),
          });
          inFlight.set(signature, request);
          request.finally(() => inFlight.delete(signature)).catch(() => {});
        }
        request.then((data) => live && R(data)).catch(() => live && R(null));
      }, 450);
    };
    load();
    window.addEventListener("delipina:refresh", load);
    return () => {
      live = false;
      clearTimeout(timer);
      window.removeEventListener("delipina:refresh", load);
    };
  }, [signature, enabled]);
  return result?.suggestion || null;
}
export function ProgramButton({
  onClick,
  children = "Programar",
  ...props
}: any) {
  return (
    <Button
      {...props}
      onClick={onClick}
      startIcon={<AutoMode />}
      sx={{
        backgroundColor: "#1976d2",
        color: "#fff",
        "&:hover": { backgroundColor: "#1258a2" },
      }}
    >
      {children}
    </Button>
  );
}
export function SuggestedProgramButton({ order, onProgram, disabled }: any) {
  const suggestion = useFrequencySuggestion(
    { orderId: order.id },
    order.status === "pending",
  );
  return suggestion ? (
    <ProgramButton
      disabled={disabled}
      title={suggestion.evidence}
      onClick={() => onProgram(suggestion)}
    >
      Programar
    </ProgramButton>
  ) : null;
}
export function ProgramOrderForm({ order, suggestion, onSubmit }: any) {
  const [config, C] = useState({ ...suggestion, enabled: true }),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const baseDay = colombianDay(order.window_start),
    next = proposedNextDay(baseDay, config);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        B(true);
        E("");
        try {
          await onSubmit(config);
        } catch (e) {
          E(e.message);
        } finally {
          B(false);
        }
      }}
    >
      <Alert severity="info">
        {suggestion.evidence}. Al pulsar Programar se aceptará este pedido y se
        activará la frecuencia revisada.
      </Alert>
      {error && <Alert severity="error">{error}</Alert>}
      <RecurrenceEditor value={config} onChange={C} always baseDay={baseDay} />
      <p>
        Primera repetición: {next || "Selecciona una frecuencia válida"}. El
        pedido actual no se duplicará.
      </p>
      <ProgramButton type="submit" disabled={busy || !next}>
        Programar
      </ProgramButton>
    </form>
  );
}
