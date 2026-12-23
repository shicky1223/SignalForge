import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowRight,
  BookOpen,
  Boxes,
  ChartNoAxesCombined,
  ChevronRight,
  CircleDot,
  Coins,
  Database,
  FileText,
  FlaskConical,
  LayoutDashboard,
  ListOrdered,
  Menu,
  Search,
  Wallet,
  X,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource/ibm-plex-mono/400.css";
import "./styles.css";
import {
  type Dataset,
  type Experiment,
  type FullExperiment,
  type PageId,
  useResource,
} from "./model";
import { DataLab, Learn, lessons, StrategyLab } from "./labs";
import { Overview } from "./overview";
import { Backtest, Registry, Report } from "./research-pages";
import { GoldDesk } from "./gold-desk";
import { PaperDesk } from "./paper-desk";
import { Issue, Skeleton } from "./ui";

type NavItem = { id: PageId; title: string; icon: typeof Activity };
const sections: { title: string; items: NavItem[] }[] = [
  {
    title: "Workspace",
    items: [{ id: "overview", title: "Overview", icon: LayoutDashboard }],
  },
  {
    title: "Research",
    items: [
      { id: "data", title: "Data Lab", icon: Database },
      { id: "strategy", title: "Strategy Lab", icon: Boxes },
      { id: "backtest", title: "Backtests", icon: FlaskConical },
      { id: "experiments", title: "Experiments", icon: ChartNoAxesCombined },
      { id: "report", title: "Reports", icon: FileText },
    ],
  },
  {
    title: "Paper trading",
    items: [
      { id: "paper", title: "Portfolio", icon: Wallet },
      { id: "orders", title: "Order Blotter", icon: ListOrdered },
    ],
  },
  {
    title: "Resources",
    items: [
      { id: "learn", title: "Learning Lab", icon: BookOpen },
      { id: "gold", title: "Gold Desk", icon: Coins },
    ],
  },
];
const links = sections.flatMap((section) => section.items);
const label = (id: PageId) =>
  links.find((item) => item.id === id)?.title || "Overview";
function readRoute() {
  const [id, experiment] = window.location.hash.slice(1).split("/");
  return {
    page: links.some((item) => item.id === id)
      ? (id as PageId)
      : ("overview" as const),
    experiment,
  };
}

function SearchBox({
  experiments,
  navigate,
}: {
  experiments: Experiment[];
  navigate: (page: PageId, id?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [restoreFocus, setRestoreFocus] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
        input.current?.focus();
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    if (!open) {
      if (restoreFocus) {
        trigger.current?.focus();
        setRestoreFocus(false);
      }
      return;
    }
    input.current?.focus();
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, restoreFocus]);
  const q = query.trim().toLowerCase();
  const pages = links
    .filter((item) => !q || item.title.toLowerCase().includes(q))
    .slice(0, 7);
  const runs = q
    ? experiments
        .filter((run) =>
          (run.symbol + " " + run.config.hypothesis).toLowerCase().includes(q),
        )
        .slice(0, 4)
    : [];
  const choose = (page: PageId, id?: string) => {
    navigate(page, id);
    setOpen(false);
    setQuery("");
  };
  return (
    <div
      className={"global-search" + (open ? " expanded" : "")}
      ref={root}
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          setRestoreFocus(true);
          setOpen(false);
        }
        if (open && event.key === "Enter" && event.target === input.current) {
          event.preventDefault();
          if (pages[0]) choose(pages[0].id);
          else if (runs[0]) choose("experiments", runs[0].id);
        }
      }}
    >
      {!open && (
        <button
          type="button"
          ref={trigger}
          className="search-trigger"
          aria-label="Search workspace"
          onClick={() => setOpen(true)}
        >
          <Search size={16} />
          <span>Search workspace</span>
          <kbd>⌘ K</kbd>
        </button>
      )}
      {open && (
        <>
          <div className="search-field">
            <Search size={17} />
            <input
              ref={input}
              aria-label="Search pages and experiments"
              placeholder="Search pages and experiments"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button
              type="button"
              className="icon-button"
              aria-label="Close search"
              onClick={() => {
                setRestoreFocus(true);
                setOpen(false);
              }}
            >
              <X size={15} />
            </button>
          </div>
          <div className="search-results">
            {pages.map((item) => (
              <button
                type="button"
                key={item.id}
                onClick={() => choose(item.id)}
              >
                <item.icon size={16} />
                {item.title}
                <ArrowRight size={14} />
              </button>
            ))}
            {runs.map((run) => (
              <button
                type="button"
                key={run.id}
                onClick={() => choose("experiments", run.id)}
              >
                <FlaskConical size={16} />
                {run.symbol +
                  " · SMA " +
                  run.config.fast +
                  "/" +
                  run.config.slow}
                <ArrowRight size={14} />
              </button>
            ))}
            {!pages.length && !runs.length && (
              <div className="panel-pad muted small">No matches.</div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function App() {
  const [route, setRoute] = useState(readRoute);
  const [mobileNav, setMobileNav] = useState(false);
  const [lessonIndex, updateLesson] = useState(() => {
    const saved = Number(localStorage.getItem("signalforge-lesson"));
    return Number.isInteger(saved) && saved >= 0 && saved < lessons.length
      ? saved
      : 0;
  });
  function selectLesson(index: number) {
    localStorage.setItem("signalforge-lesson", String(index));
    updateLesson(index);
  }
  const [setup, setSetup] = useState<{
    id: string;
    fast: number;
    slow: number;
  }>();
  const datasets = useResource<Dataset[]>("/datasets");
  const experiments = useResource<Experiment[]>("/experiments");
  const health = useResource<{ status: string }>("/health");
  const { page, experiment } = route;
  useEffect(() => {
    function hashChanged() {
      setRoute(readRoute());
      setMobileNav(false);
      window.scrollTo({ top: 0 });
    }
    window.addEventListener("hashchange", hashChanged);
    return () => window.removeEventListener("hashchange", hashChanged);
  }, []);
  function navigate(id: PageId, record?: string) {
    if (id !== "backtest") setSetup(undefined);
    window.location.hash = id + (record ? "/" + record : "");
    setMobileNav(false);
  }
  const library = datasets.data || [];
  const runs = experiments.data || [];
  const currentTitle = label(page);
  let content;
  switch (page) {
    case "data":
      content = <DataLab rows={library} imported={datasets.reload} />;
      break;
    case "strategy":
      content = (
        <StrategyLab
          rows={library}
          backtest={(id, fast, slow) => {
            setSetup({ id, fast, slow });
            navigate("backtest");
          }}
        />
      );
      break;
    case "learn":
      content = <Learn index={lessonIndex} setIndex={selectLesson} />;
      break;
    case "backtest":
      content = (
        <Backtest
          datasets={library}
          initial={setup}
          saved={(_run: FullExperiment) => experiments.reload()}
        />
      );
      break;
    case "experiments":
      content = (
        <Registry
          rows={runs}
          id={experiment}
          select={(id) => navigate("experiments", id)}
          report={(id) => navigate("report", id)}
          reload={experiments.reload}
        />
      );
      break;
    case "report":
      content = (
        <Report
          rows={runs}
          id={experiment}
          select={(id) => navigate("report", id)}
        />
      );
      break;
    case "paper":
    case "orders":
      content = (
        <PaperDesk key={page} blotter={page === "orders"} experiments={runs} />
      );
      break;
    case "gold":
      content = <GoldDesk />;
      break;
    default:
      content = (
        <Overview
          navigate={navigate}
          experiments={experiments.data}
          lessonIndex={lessonIndex}
        />
      );
  }
  return (
    <div className={"app-shell" + (page === "gold" ? " gold-page" : "")}>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        Skip to content
      </a>
      {mobileNav && (
        <button
          type="button"
          className="sidebar-overlay"
          onClick={() => setMobileNav(false)}
          aria-label="Close navigation"
        />
      )}
      <aside
        className={"sidebar" + (mobileNav ? " visible" : "")}
        aria-label="Workspace sidebar"
      >
        <a
          className="brand"
          href="#overview"
          onClick={() => setMobileNav(false)}
        >
          <span className="brand-mark">
            <Activity size={24} strokeWidth={2.6} />
          </span>
          <span>
            <b>
              Signal<span>Forge</span>
            </b>
            <small>QUANT RESEARCH</small>
          </span>
        </a>
        <nav aria-label="Workspace navigation">
          {sections.map((section) => (
            <div className="nav-section" key={section.title}>
              <div className="nav-label">{section.title}</div>
              {section.items.map((item) => (
                <a
                  key={item.id}
                  href={"#" + item.id}
                  className={
                    "nav-link" +
                    (item.id === page ? " active" : "") +
                    (item.id === "gold" ? " gold-link" : "")
                  }
                  aria-current={item.id === page ? "page" : undefined}
                  onClick={() => {
                    setMobileNav(false);
                    if (item.id !== "backtest") setSetup(undefined);
                  }}
                >
                  <item.icon size={17} strokeWidth={1.8} />
                  <span>{item.title}</span>
                  {item.id === page && <i />}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="environment">
            <span className={"status-dot" + (health.data ? "" : " dim")} />
            <div>
              <b>Local workspace</b>
              <small>
                {health.error
                  ? "Database unavailable"
                  : health.data
                    ? "PostgreSQL connected"
                    : "Connecting…"}
              </small>
            </div>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            type="button"
            aria-label="Open navigation"
            aria-expanded={mobileNav}
            onClick={() => setMobileNav(!mobileNav)}
          >
            <Menu size={22} />
          </button>
          <div className="crumb">
            <span>Workspace</span>
            <ChevronRight size={13} />
            <b>{currentTitle}</b>
          </div>
          <div className="top-actions">
            <SearchBox experiments={runs} navigate={navigate} />
            <span className="top-divider" />
            <span className="paper-badge">
              <CircleDot size={13} /> PAPER MODE
            </span>
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>
          <Issue>{datasets.error || experiments.error}</Issue>
          {((page === "data" || page === "strategy" || page === "backtest") &&
            datasets.loading &&
            !datasets.data) ||
          ((page === "experiments" || page === "report") &&
            experiments.loading &&
            !experiments.data) ? (
            <>
              <h1>{currentTitle}</h1>
              <Skeleton size="tall" />
            </>
          ) : (
            content
          )}
        </main>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
