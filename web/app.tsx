import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Network,
  Globe2,
  MapPin,
  LayoutGrid,
  Rows3,
  ChevronRight,
  Activity,
  KeyRound,
  FileJson,
  Sun,
  Moon,
  LogOut,
  RotateCw,
  Play,
  Square,
  ScrollText,
  Copy,
  Search,
  Download,
  ArrowDownLeft,
  ArrowUpRight,
  Settings2,
  Radio,
} from "lucide-react";
import "./style.css";

type Region = {
  Code: string;
  Port: number;
  IP: string;
  Country: string;
  City: string;
  MS: number;
  Enabled: boolean;
  Healthy: boolean;
  Started: number;
  Checked: number;
  Up: number;
  Down: number;
};
type Stats = {
  berlin: {
    State: string;
    Limit: number;
    Attempts: string[];
    Port: number;
    IP: string;
    Checked: number;
  };
  regions: Region[];
  cpu: number;
  ram: number;
  configured: boolean;
  now: number;
  csrf: string;
};
const names = new Intl.DisplayNames(["en"], { type: "region" });
const bytes = (n: number) => {
  let i = Math.min(4, Math.floor(Math.log(Math.max(1, n)) / Math.log(1024)));
  return (
    (n / 1024 ** i).toFixed(i ? 1 : 0) + " " + ["B", "KB", "MB", "GB", "TB"][i]
  );
};
function health(r: Region, now: number) {
  if (!r.Enabled) return "Disabled";
  if (r.Healthy) return "Online";
  if (!r.Checked) return "Connecting";
  if (r.Checked <= now - 180) return "Stale";
  return r.Country && r.Country !== r.Code ? "Mismatch" : "Offline";
}
const pages = ["Overview", "Xray exports", "Activity log", "Settings"];
const icons = [Globe2, FileJson, ScrollText, Settings2];
const brand = (
  <strong className="flex items-center gap-3 text-lg">
    <span className="logo">
      <svg viewBox="0 0 36 36" width="28" height="28" fill="currentColor">
        <path d="M1 6h9l8 14 8-14h9L18 35zM13 6h10l-5 9z" />
      </svg>
    </span>
    <div>
      DVX <span>Psiphon</span>
    </div>
  </strong>
);
let csrf = "";
async function api(path: string, body?: object) {
  const r = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF": csrf },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!r.ok) {
    if (r.status === 401 && path !== "login")
      window.dispatchEvent(new Event("expired"));
    throw Error(await r.text());
  }
  return r.json();
}
function Chart({ data }: { data: number[][] }) {
  const max = Math.max(1, ...data.flat());
  return (
    <svg
      role="img"
      aria-label="Recent transfer rate"
      viewBox="0 0 600 86"
      preserveAspectRatio="none"
      className="w-full h-16 my-3"
    >
      {[1, 28, 56, 85].map((y) => (
        <path
          key={y}
          stroke="var(--line)"
          strokeDasharray="4 4"
          d={"M0 " + y + "H600"}
        />
      ))}
      {["#42d7bb", "#9189fc"].map((color, j) => (
        <polyline
          key={j}
          stroke={color}
          fill="none"
          strokeWidth="2.4"
          points={data
            .map(
              (v, i) =>
                ((30 - data.length + i) * 600) / 29 +
                "," +
                (83 - (v[j] * 78) / max),
            )
            .join(" ")}
        />
      ))}
    </svg>
  );
}
function App() {
  const [stats, set] = useState<Stats>(),
    [page, show] = useState(0),
    [cards, setCards] = useState(
      localStorage.view
        ? localStorage.view === "cards"
        : window.matchMedia("(max-width: 820px)").matches,
    ),
    [compact, collapse] = useState(false),
    [dark, theme] = useState(localStorage.theme !== "light"),
    [busy, wait] = useState(false),
    [stale, disconnected] = useState(false),
    [message, notify] = useState(""),
    [selected, select] = useState<string[]>([]),
    [query, search] = useState(""),
    [filter, filterBy] = useState(""),
    [region, logs] = useState(""),
    [events, lines] = useState<string[]>([]),
    [host, address] = useState("127.0.0.1"),
    [prefix, tag] = useState("psiphon-"),
    [output, preview] = useState(""),
    [token, secret] = useState(""),
    [series, plot] = useState<number[][]>([]),
    [refresh, updated] = useState(0);
  useEffect(() => {
    document.documentElement.className = dark ? "" : "light";
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);
  function clear() {
    set(undefined);
    prev.current = [];
    search("");
    filterBy("");
    address("127.0.0.1");
    tag("psiphon-");
    notify("");
    csrf = "";
    secret("");
    preview("");
    logs("");
    lines([]);
    select([]);
    show(0);
    plot([]);
  }
  async function load() {
    const s: Stats = await api("stats");
    csrf = s.csrf;
    disconnected(false);
    set(s);
  }
  useEffect(() => {
    window.addEventListener("expired", clear);
    load().catch(() => {});
    return () => window.removeEventListener("expired", clear);
  }, []);
  useEffect(() => {
    if (!stats) return;
    let alive = true;
    let pending = false;
    async function tick() {
      if (pending) return;
      pending = true;
      try {
        const s: Stats = await api("stats");
        if (!alive) return;
        if (csrf !== s.csrf) {
          clear();
          return;
        }
        set(s);
        if (region || page === 2) {
          const a = await api(region ? "logs?code=" + region : "audit");
          if (alive) lines(a);
        }
        if (alive) disconnected(false);
      } catch {
        if (alive) disconnected(true);
      } finally {
        pending = false;
      }
    }
    tick();
    const id = setInterval(tick, 3000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [!!stats, region, page, refresh]);
  const rows = stats?.regions || [],
    active = rows.filter((r) => r.Healthy),
    enabled = rows.filter((r) => r.Enabled);
  const total = (k: "Up" | "Down") => rows.reduce((n, r) => n + r[k], 0);
  const prev = React.useRef<number[]>([]);
  useEffect(() => {
    if (!stats) return;
    const next = [total("Down"), total("Up"), stats.now],
      p = prev.current;
    if (next[2] <= p[2]) return;
    if (p.length)
      plot((a) => [
        ...a.slice(-29),
        [0, 1].map((i) => Math.max(0, next[i] - p[i]) / (next[2] - p[2])),
      ]);
    prev.current = next;
  }, [stats]);
  async function job(fn: () => Promise<void>) {
    wait(true);
    notify("");
    try {
      await fn();
      updated((x) => x + 1);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function control(action: string, codes: string[], port?: number) {
    if (!codes.length) return;
    if (
      codes.length > 1 &&
      (action === "stop" || action === "restart") &&
      !confirm(action + " " + codes.length + " locations?\n" + codes.join(", "))
    )
      return;
    job(async () => {
      await api("control", { action, codes, port });
      await load();
      notify(
        "Completed · " +
          action +
          " · " +
          codes.length +
          (codes.length === 1 ? " location" : " locations"),
      );
    });
  }
  async function copy(s: string) {
    try {
      await navigator.clipboard.writeText(s);
      notify("Copied to clipboard");
    } catch {
      preview(s);
      show(1);
      notify("Select the text to copy manually");
    }
  }
  async function exported(kind: string, code = "") {
    const e = await api(
      "export?" + new URLSearchParams({ host, prefix, code }),
    );
    if (code && !e.outbounds.length)
      throw Error("This exit is no longer verified. Run a test and try again.");
    return kind === "urls"
      ? e.urls.join("\n")
      : JSON.stringify(
          kind === "all"
            ? { outbounds: e.outbounds, routing: e.routing }
            : code
              ? e.outbounds[0]
              : e.outbounds,
          null,
          2,
        );
  }
  const alert = message && (
    <button role="status" className="toast" onClick={() => notify("")}>
      {message} ×
    </button>
  );
  if (!stats)
    return (
      <main className="grid min-h-screen place-items-center p-4">
        {alert}
        <form
          className="card w-full max-w-sm grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget));
            job(async () => {
              await api("login", f);
              await load();
            });
          }}
        >
          {brand}
          {location.protocol === "http:" &&
            !["localhost", "127.0.0.1", "[::1]"].includes(
              location.hostname,
            ) && (
              <div className="warning">
                Unencrypted connection. Use HTTPS or an SSH tunnel before
                signing in.
              </div>
            )}
          <h1>Administrator sign in</h1>
          <span>Manage your private tunnel network.</span>
          <input
            required
            name="name"
            aria-label="Username"
            placeholder="Username"
            autoComplete="username"
          />
          <input
            required
            name="password"
            aria-label="Password"
            placeholder="Password"
            type="password"
            autoComplete="current-password"
          />
          <button className="primary" disabled={busy}>
            Sign in
          </button>
        </form>
      </main>
    );
  const b = stats.berlin;
  const running = ["searching", "connected", "stopping"].includes(b.State);
  const cityReady =
    b.State === "connected" && b.Checked > stats.now - 90 && !stale;
  const berlinURI = "socks5://127.0.0.1:" + b.Port;
  const visible = rows.filter(
    (r) =>
      (r.Code + " " + names.of(r.Code) + " " + (r.City || ""))
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (!filter || health(r, stats.now) === filter),
  );
  const targets = visible.filter(
    (r) => !selected.length || selected.includes(r.Code),
  );
  const actions = ["start", "stop", "restart", "test"].map((action) => ({
    action,
    codes: targets
      .filter((r) => (action === "start" ? !r.Enabled : r.Enabled))
      .map((r) => r.Code),
  }));
  const importForm = (
    <section className="card">
      <h2>Tunnel Core configuration</h2>
      <p>
        Import a Psiphon-issued JSON file. Stop all tunnels before replacing it.
      </p>
      <input
        aria-label="Import configuration"
        type="file"
        accept=".json"
        disabled={busy || !!enabled.length || running}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f)
            job(async () => {
              let config;
              try {
                config = JSON.parse((await f.text()).replace(/^\uFEFF/, ""));
              } catch {
                throw Error(
                  "Invalid JSON file. Check the syntax and try again.",
                );
              }
              if (
                !config ||
                Array.isArray(config) ||
                typeof config !== "object" ||
                !Object.keys(config).length
              )
                throw Error("Choose a non-empty JSON configuration object.");
              await api("discover", { config });
              await load();
              select([]);
              show(0);
            });
        }}
      />
    </section>
  );
  return (
    <div className="shell max-w-[1550px] mx-auto px-4 md:px-10 pb-16">
      <header className="flex flex-wrap items-center justify-between gap-4 py-6">
        {brand}
        <nav className="flex gap-1 flex-wrap order-3 lg:order-2">
          {pages.map((p, i) => {
            const Icon = icons[i];
            return (
              <button
                key={p}
                className={page === i ? "current" : ""}
                onClick={() => {
                  if (i !== 3) secret("");
                  show(i);
                  logs("");
                  lines([]);
                }}
              >
                <Icon />
                {p}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-status">
          <div>
            <i /> {stale ? "Reconnecting" : "Panel connected"}
          </div>
          <span>Digital Vortex · v2.0.0</span>
        </div>
        <div className="flex gap-2 lg:order-3">
          <button title="Theme" aria-label="Theme" onClick={() => theme(!dark)}>
            {dark ? <Sun /> : <Moon />}
          </button>
          <button
            title="Sign out"
            disabled={busy}
            onClick={() =>
              job(async () => {
                await api("logout", {});
                clear();
              })
            }
          >
            <LogOut />
          </button>
        </div>
      </header>
      {alert}
      <div className="flex flex-wrap justify-between items-center my-7 gap-3">
        <div>
          <small>
            DVX NETWORK <ChevronRight size={12} /> {pages[page].toUpperCase()}
          </small>
          <h1>{page === 0 ? "Tunnel overview" : pages[page]}</h1>
        </div>
        {busy ? (
          <span className="animate-pulse">Working…</span>
        ) : (
          page === 0 && (
            <button
              className="primary"
              disabled={!stats.configured || stale}
              onClick={() =>
                job(async () => {
                  await api("discover", {});
                  select([]);
                  await load();
                })
              }
            >
              <Radio />
              Discover regions
            </button>
          )
        )}
      </div>
      {stale && (
        <div className="warning" role="alert">
          Connection interrupted. Retrying automatically…
        </div>
      )}
      <fieldset disabled={busy || stale}>
        {page === 0 && (
          <>
            <button
              className="metric-toggle mb-3"
              aria-expanded={!compact}
              onClick={() => collapse(!compact)}
            >
              {active.length} / {rows.length} online ·{" "}
              {compact ? "Show metrics" : "Hide metrics"}
            </button>
            <div
              className={
                (compact ? "hidden" : "grid") + " metrics gap-4 lg:grid-cols-3"
              }
            >
              <section className="card">
                <h2>
                  <Globe2 />
                  Locations
                </h2>
                <b>{rows.length}</b>
                <span>
                  {" "}
                  {enabled.length} enabled · {rows.length - enabled.length}{" "}
                  inactive
                </span>
                <div className="bar">
                  <i
                    style={{
                      width: (100 * active.length) / (rows.length || 1) + "%",
                    }}
                  />
                </div>
                <div className="flex justify-between">
                  <em>● {active.length} online</em>
                  <span>{enabled.length - active.length} unverified</span>
                </div>
              </section>
              <section className="card">
                <h2>
                  <Activity />
                  Transfer history
                </h2>
                <div className="flex gap-5">
                  <em>
                    <ArrowDownLeft />
                    {bytes(total("Down"))}
                  </em>
                  <span className="upload">
                    <ArrowUpRight />
                    {bytes(total("Up"))}
                  </span>
                </div>
                <Chart data={series} />
                <div className="flex justify-between">
                  <em>↓ {bytes(series.at(-1)?.[0] ?? 0)}/s</em>
                  <span className="upload">
                    ↑ {bytes(series.at(-1)?.[1] ?? 0)}/s
                  </span>
                </div>
              </section>
              <section className="card">
                <h2>
                  <Network />
                  Server resources
                </h2>
                {[
                  ["CPU", stats.cpu],
                  ["Memory", stats.ram],
                ].map(([k, v]) => (
                  <div key={k}>
                    <div className="flex justify-between">
                      <span>{k}</span>
                      {Number(v).toFixed(1)}%
                    </div>
                    <div className="bar">
                      <i style={{ width: v + "%" }} />
                    </div>
                  </div>
                ))}
              </section>
            </div>
            {stats.configured && (
              <section className="card berlin mt-5">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div>
                    <h2 className="!mb-1">
                      <MapPin />
                      Berlin <span className="iso">DE</span>
                    </h2>
                    <div role="status" aria-live="polite">
                      {b.State === "idle" && (
                        <span>
                          Try up to {b.Limit} independent German exits. Your
                          regular tunnels stay connected.
                        </span>
                      )}
                      {b.State === "searching" && (
                        <em>
                          Searching · Attempt {b.Attempts.length || 1} of{" "}
                          {b.Limit}
                        </em>
                      )}
                      {b.State === "connected" &&
                        (cityReady ? (
                          <em>
                            Verified · {b.IP} ·{" "}
                            {new Date(b.Checked * 1000).toLocaleTimeString()}
                          </em>
                        ) : (
                          "Verification expired"
                        ))}
                      {b.State === "exhausted" &&
                        "Berlin not confirmed after " +
                          b.Attempts.length +
                          " attempts."}
                      {b.State === "lost" &&
                        "Berlin verification lost. The temporary tunnel was closed."}
                      {b.State === "stopping" && "Closing tunnel…"}
                      {b.State === "stopped" && "Search stopped"}
                    </div>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {cityReady && (
                      <button
                        title="Copy Berlin SOCKS5"
                        onClick={() => copy(berlinURI)}
                      >
                        <Copy />
                        {berlinURI}
                      </button>
                    )}
                    <button
                      disabled={b.State === "stopping"}
                      className={running ? "" : "primary"}
                      onClick={() =>
                        job(async () => {
                          await api("berlin", {
                            action: running ? "stop" : "start",
                          });
                          await load();
                        })
                      }
                    >
                      {running ? <Square /> : <Search />}
                      {running
                        ? b.State === "connected"
                          ? "Disconnect Berlin"
                          : "Stop search"
                        : "Find Berlin"}
                    </button>
                  </div>
                </div>
                {b.Attempts.length > 0 && (
                  <ol className="attempts">
                    {b.Attempts.map((place, i) => (
                      <li key={i}>
                        {i + 1} · {place}
                      </li>
                    ))}
                  </ol>
                )}
                <div className="geo-note">
                  IP-based city estimate · Local SOCKS5 only · Stops on panel
                  restart or failed recheck
                </div>
              </section>
            )}
            {!stats.configured ? (
              importForm
            ) : (
              <section className="card mt-5">
                <div className="flex gap-3 justify-between items-center mb-4 flex-wrap">
                  <h2 className="!mb-0">
                    <Radio />
                    Regions{" "}
                    <span>
                      {visible.length} / {rows.length}
                    </span>
                  </h2>
                  <div className="switch" aria-label="Display mode">
                    {[false, true].map((v) => (
                      <button
                        key={String(v)}
                        aria-pressed={cards === v}
                        onClick={() => {
                          localStorage.view = v ? "cards" : "table";
                          setCards(v);
                        }}
                      >
                        {v ? <LayoutGrid /> : <Rows3 />}
                        {v ? "Cards" : "Table"}
                      </button>
                    ))}
                  </div>
                  {selected.length ? (
                    <button onClick={() => select([])}>
                      Clear selection ({selected.length})
                    </button>
                  ) : (
                    <span>Actions apply to matching locations</span>
                  )}
                </div>
                <div className="tools flex gap-2 flex-wrap mb-5 items-center">
                  <Search size={17} />
                  <input
                    placeholder="Find a country or city"
                    value={query}
                    type="search"
                    aria-label="Find a country"
                    onChange={(e) => {
                      search(e.target.value);
                      select([]);
                    }}
                  />
                  <select
                    value={filter}
                    aria-label="Health status"
                    onChange={(e) => {
                      filterBy(e.target.value);
                      select([]);
                    }}
                  >
                    <option value="">All statuses</option>
                    <option>Online</option>
                    <option>Offline</option>
                    <option>Connecting</option>
                    <option>Mismatch</option>
                    <option>Stale</option>
                    <option>Disabled</option>
                  </select>
                  <div className="grow" />
                  {actions.map(({ action, codes }) => (
                    <button
                      key={action}
                      disabled={!codes.length}
                      onClick={() => control(action, codes)}
                    >
                      {action[0].toUpperCase() + action.slice(1)} {codes.length}
                    </button>
                  ))}
                </div>
                {!visible.length && (
                  <div className="empty">
                    {rows.length ? (
                      <>
                        No matching locations.{" "}
                        <button
                          onClick={() => {
                            search("");
                            filterBy("");
                            select([]);
                          }}
                        >
                          Clear filters
                        </button>
                      </>
                    ) : (
                      "Discover regions to populate your list."
                    )}
                  </div>
                )}
                <div className={cards ? "tiles" : "overflow-auto"}>
                  <table>
                    <thead>
                      <tr>
                        <th>
                          <input
                            aria-label="Select visible"
                            type="checkbox"
                            checked={
                              !!visible.length &&
                              visible.every((r) => selected.includes(r.Code))
                            }
                            onChange={(e) =>
                              select(
                                e.target.checked
                                  ? visible.map((r) => r.Code)
                                  : [],
                              )
                            }
                          />
                        </th>
                        {[
                          "Location",
                          "Health",
                          "Exit IP",
                          "SOCKS5",
                          "Latency",
                          "Uptime",
                          "↓ / ↑",
                          "Controls",
                        ].map((x) => (
                          <th key={x}>{x}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((r) => {
                        const c = r.Code,
                          t = stats.now - r.Started;
                        return (
                          <tr key={c} aria-selected={selected.includes(c)}>
                            <td>
                              <input
                                aria-label={c}
                                type="checkbox"
                                checked={selected.includes(c)}
                                onChange={(e) =>
                                  select(
                                    e.target.checked
                                      ? [...selected, c]
                                      : selected.filter((x) => x !== c),
                                  )
                                }
                              />
                            </td>
                            <td>
                              <strong>
                                <span className="iso">{c}</span> {names.of(c)}
                              </strong>
                              {r.Healthy && (
                                <div className="city">
                                  <MapPin size={13} />
                                  {r.City || "City unknown"}
                                </div>
                              )}
                            </td>
                            <td>
                              <span
                                className={"badge " + health(r, stats.now)}
                                title={
                                  r.Checked
                                    ? "Last check " +
                                      new Date(
                                        r.Checked * 1000,
                                      ).toLocaleString()
                                    : "Waiting for first check"
                                }
                              >
                                {health(r, stats.now)}
                                {health(r, stats.now) === "Mismatch" &&
                                  " · " + r.Country}
                              </span>
                            </td>
                            <td>{r.Healthy ? r.IP : "—"}</td>
                            <td>
                              <button
                                disabled={r.Enabled}
                                title="Change port"
                                onClick={() => {
                                  const n = prompt(
                                    "SOCKS5 port",
                                    String(r.Port),
                                  );
                                  if (n === null) return;
                                  if (
                                    !/^\d+$/.test(n.trim()) ||
                                    Number(n) < 1024 ||
                                    Number(n) > 65535
                                  )
                                    return notify(
                                      "Enter a port between 1024 and 65535.",
                                    );
                                  control("port", [c], Number(n));
                                }}
                              >
                                {r.Port}
                              </button>
                            </td>
                            <td>{r.Healthy ? r.MS + " ms" : "—"}</td>
                            <td>
                              {r.Enabled && r.Started
                                ? Math.floor(t / 3600) +
                                  "h " +
                                  Math.floor((t % 3600) / 60) +
                                  "m"
                                : "—"}
                            </td>
                            <td>
                              {bytes(r.Down)} / {bytes(r.Up)}
                            </td>
                            <td className="flex gap-1">
                              <button
                                title={r.Enabled ? "Stop" : "Start"}
                                onClick={() =>
                                  control(r.Enabled ? "stop" : "start", [c])
                                }
                              >
                                {r.Enabled ? <Square /> : <Play />}
                              </button>
                              <button
                                title="Restart"
                                disabled={!r.Enabled}
                                onClick={() => control("restart", [c])}
                              >
                                <RotateCw />
                              </button>
                              <button
                                title="Test"
                                disabled={!r.Enabled}
                                onClick={() => control("test", [c])}
                              >
                                <Activity />
                              </button>
                              <button
                                title="Copy outbound"
                                disabled={!r.Healthy}
                                onClick={() =>
                                  job(async () => copy(await exported("", c)))
                                }
                              >
                                <Copy />
                              </button>
                              <button
                                title="Logs"
                                onClick={() => {
                                  lines([]);
                                  logs(c);
                                  show(2);
                                }}
                              >
                                <ScrollText />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
        {page === 1 && (
          <section className="card">
            <h2>Verified outbounds · {active.length}</h2>
            <p>
              Routing uses inbound tags in-CC. Advertised host changes exports
              only.
            </p>
            <div className="flex flex-wrap gap-3">
              <input
                aria-label="Host"
                value={host}
                onChange={(e) => {
                  address(e.target.value);
                  preview("");
                }}
              />
              <input
                aria-label="Prefix"
                value={prefix}
                onChange={(e) => {
                  tag(e.target.value);
                  preview("");
                }}
              />
              {[
                "Copy all",
                "SOCKS5 URLs",
                "Generate routing",
                "Export JSON",
              ].map((k, i) => (
                <button
                  key={k}
                  onClick={() =>
                    job(async () => {
                      const s = await exported(["", "urls", "all", "all"][i]);
                      preview(s);
                      if (i < 2) await copy(s);
                      if (i === 3) {
                        const a = document.createElement("a");
                        a.href = URL.createObjectURL(
                          new Blob([s], { type: "application/json" }),
                        );
                        a.download = "xray.json";
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                      }
                    })
                  }
                >
                  {i === 3 && <Download />}
                  {k}
                </button>
              ))}
            </div>
            <pre>{output}</pre>
          </section>
        )}
        {page === 2 && (
          <section className="card">
            <h2>{region || "Administrator audit"} · Latest events</h2>
            <pre>{events.join("\n") || "No events yet"}</pre>
          </section>
        )}
        {page === 3 && (
          <div className="grid gap-4 lg:grid-cols-2">
            {importForm}
            <form
              className="card grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.currentTarget));
                job(async () => {
                  await api("credentials", f);
                  clear();
                });
              }}
            >
              <h2>
                <KeyRound />
                Change credentials
              </h2>
              <input
                required
                name="current"
                type="password"
                placeholder="Current password"
              />
              <input required name="name" placeholder="New username" />
              <input
                required
                name="password"
                type="password"
                minLength={14}
                placeholder="New password · 14+ characters"
              />
              <button>Save and sign out</button>
            </form>
            <section className="card">
              <h2>API tokens · 30 days</h2>
              {["read", "operate", "revoke"].map((scope) => (
                <button
                  key={scope}
                  onClick={() =>
                    job(async () => {
                      if (scope === "revoke") {
                        await api("revoke", {});
                        secret("");
                      } else secret((await api("token", { scope })).token);
                    })
                  }
                >
                  {scope === "revoke" ? "Revoke all" : "Issue " + scope}
                </button>
              ))}
              <pre>{token}</pre>
            </section>
          </div>
        )}
      </fieldset>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
