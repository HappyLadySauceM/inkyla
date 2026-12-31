import { useMonitorText } from "@/lib/i18n/controls";
import { useState } from "react";
import { Clock3 } from "lucide-react";

type Range = { start: string; end: string };
export type Bucket = { Start: number; Success: number; Failed: number };
const stamp = (ms: number) => new Date(ms).toISOString().slice(0, 19) + "Z";
export function recent(seconds: number) {
  const now = Date.now();
  return { start: stamp(now - (seconds - 1) * 1000), end: stamp(now) };
}

export function CallWindow({
  range,
  oldest,
  today,
  period,
  change,
}: {
  range: Range;
  oldest: string;
  today: string;
  period: string;
  change: (period: string, range: Range) => void;
}) {
  const ui = useMonitorText();

  const [custom, edit] = useState(false);
  const [draft, set] = useState(range);
  return (
    <>
      <select
        aria-label={ui("mcpTimeRange")}
        value={custom ? "custom" : period}
        onChange={(e) => {
          const value = e.target.value;
          edit(value === "custom");
          if (value === "custom") set(range);
          else change(value, recent(Number(value)));
        }}
      >
        {[
          [300, ui("value5Minutes")],
          [900, ui("value15Minutes")],
          [3600, ui("value1Hour")],
          [21600, ui("value6Hours")],
          [86400, ui("value24Hours")],
          [604800, ui("value7Days")],
          [2592000, ui("value30Days")],
        ].map(([n, label]) => (
          <option key={n} value={n}>
            {ui("last")} {label}
          </option>
        ))}
        <option value="custom">{ui("customRange")}</option>
      </select>
      {custom && (
        <form
          className="time-window"
          onSubmit={(e) => {
            e.preventDefault();
            change("custom", {
              start: stamp(Date.parse(draft.start)),
              end: stamp(Date.parse(draft.end)),
            });
          }}
        >
          {(["start", "end"] as const).map((k) => (
            <label key={k}>
              {k === "start" ? ui("from") : ui("to")}
              <input
                required
                type="datetime-local"
                step="1"
                aria-label={
                  k === "start" ? ui("startTimeUtc") : ui("endTimeUtc")
                }
                value={draft[k].replace("Z", "")}
                min={
                  k === "end" && draft.start
                    ? draft.start.replace("Z", "")
                    : oldest + "T00:00:00"
                }
                max={today + "T23:59:59"}
                onChange={(e) =>
                  set({
                    ...draft,
                    [k]: e.target.value ? e.target.value + "Z" : "",
                  })
                }
              />
            </label>
          ))}
          <button>{ui("applyRange")}</button>
        </form>
      )}
    </>
  );
}

export function Volume({
  buckets,
  range,
  failed,
  total,
}: {
  buckets: Bucket[];
  range: Range;
  failed: number;
  total: number;
}) {
  const ui = useMonitorText();

  const peak = Math.max(1, ...buckets.map((b) => b.Success + b.Failed));
  const display = (s: string) => s.slice(0, 19).replace("T", " ");
  return (
    <section className="panel call-volume" aria-label={ui("mcpCalls2")}>
      <div className="row">
        <h2>
          <Clock3 size={16} />
          {ui("calls2")}
        </h2>
        <div className="monitor-legend">
          <span>
            <i />
            {ui("success")} {total - failed}
          </span>
          <span>
            <i />
            {ui("failure")} {failed}
          </span>
        </div>
      </div>
      <div className="volume-columns">
        {buckets.map((b, i) => {
          const next = buckets[i + 1];
          const end = next ? stamp((next.Start - 1) * 1000) : range.end;
          return (
            <div
              key={b.Start}
              title={
                display(stamp(b.Start * 1000)) +
                " — " +
                display(end) +
                (" " + ui("utcSucceeded") + " ") +
                b.Success +
                (" " + ui("failed") + " ") +
                b.Failed
              }
            >
              <i
                data-active={b.Success || undefined}
                style={{ height: (b.Success / peak) * 100 + "%" }}
              />
              <i
                data-active={b.Failed || undefined}
                style={{ height: (b.Failed / peak) * 100 + "%" }}
              />
            </div>
          );
        })}
      </div>
      <small className="monitor-ticks">
        <span>{display(range.start)}</span>
        <span>{display(range.end)}</span>
      </small>
    </section>
  );
}
