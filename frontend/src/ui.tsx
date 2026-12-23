import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  LoaderCircle,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { compact, dateLabel, money, percent } from "./model";

export function Badge({
  children,
  tone = "",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={"badge " + tone}>{children}</span>;
}
export function Panel({
  title,
  children,
  aside,
  subtitle,
  className = "",
}: {
  title: string;
  children: ReactNode;
  aside?: ReactNode;
  subtitle?: string;
  className?: string;
}) {
  return (
    <section className={"panel " + className}>
      <div className="panel-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}
export function PageTitle({
  label,
  title,
  description,
  children,
}: {
  label?: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        {label && (
          <div className="eyebrow">
            <span />
            {label}
          </div>
        )}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children && <div className="page-actions">{children}</div>}
    </div>
  );
}
export function Issue({ children }: { children: ReactNode }) {
  return children ? (
    <div className="issue" role="alert">
      <AlertCircle size={16} />
      <span>{children}</span>
    </div>
  ) : null;
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function Skeleton({ size = "medium" }: { size?: string }) {
  return (
    <div className={"skeleton " + size} role="status" aria-label="Loading" />
  );
}
export function Metric({
  label,
  value,
  detail,
  icon,
  tone = "",
}: {
  label: string;
  value: ReactNode;
  detail: ReactNode;
  icon?: ReactNode;
  tone?: string;
}) {
  return (
    <div className="metric panel">
      <div className="metric-top">
        <span>{label}</span>
        {icon && <span className="metric-icon">{icon}</span>}
      </div>
      <strong className={tone}>{value}</strong>
      <div className="metric-detail">{detail}</div>
    </div>
  );
}
export function Move({ value }: { value: number | null | undefined }) {
  if (value == null) return <>—</>;
  return (
    <span className={value >= 0 ? "positive movement" : "negative movement"}>
      {value >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
      {percent(value, true)}
    </span>
  );
}
export function Action({
  busy,
  children,
  working = "Working…",
  type = "button",
  onClick,
  className = "button primary",
  disabled = false,
}: {
  busy: boolean;
  children: ReactNode;
  working?: string;
  type?: "button" | "submit";
  onClick?: () => void;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type={type}
      className={className + (busy ? " progressing" : "")}
      disabled={busy || disabled}
      aria-busy={busy}
      onClick={onClick}
    >
      {busy ? (
        <>
          <LoaderCircle className="spin" size={16} />
          {working}
        </>
      ) : (
        children
      )}
    </button>
  );
}

export function Pills<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  const index = options.findIndex((option) => option.value === value);
  return (
    <div className="pills" role="group" aria-label={label}>
      <div
        className="pill-glide"
        style={{
          width: "calc((100% - 8px) / " + options.length + ")",
          transform: "translateX(" + index * 100 + "%)",
        }}
      />
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="toggle"
    >
      <span className={"toggle-track" + (on ? " on" : "")}>
        <i />
      </span>
      {label}
    </button>
  );
}

export function Menu({
  value,
  options,
  onChange,
  label,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    const current = root.current?.querySelector<HTMLButtonElement>(
      '.menu-list button[aria-pressed="true"]',
    );
    (
      current ??
      root.current?.querySelector<HTMLButtonElement>(".menu-list button")
    )?.focus();
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const id = useId();
  return (
    <div
      className="menu"
      ref={root}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          trigger.current?.focus();
        }
        if (open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
          const buttons = Array.from(
            root.current?.querySelectorAll<HTMLButtonElement>(
              ".menu-list button",
            ) || [],
          );
          const index = buttons.indexOf(
            document.activeElement as HTMLButtonElement,
          );
          const next =
            (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) %
            buttons.length;
          buttons[next]?.focus();
          event.preventDefault();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="button subtle"
        aria-label={
          label +
          ": " +
          (options.find((option) => option.value === value)?.label ?? value)
        }
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          setAbove(
            window.innerHeight -
              (root.current?.getBoundingClientRect().bottom ?? 0) <
              Math.min(options.length * 44 + 16, 230),
          );
          setOpen(!open);
        }}
      >
        {options.find((option) => option.value === value)?.label ?? value}
        <ChevronDown size={14} />
      </button>
      {open && (
        <div
          className={"menu-list" + (above ? " above" : "")}
          id={id}
          aria-label={label}
        >
          {options.map((option) => (
            <button
              type="button"
              key={option.value}
              aria-pressed={option.value === value}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const latest = useRef(close);
  latest.current = close;
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className="modal panel"
      onCancel={(event) => {
        event.preventDefault();
        latest.current();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            latest.current();
        }
      }}
    >
      <div className="panel-head">
        <h2 id={id}>{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close dialog"
          onClick={close}
        >
          <X size={19} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function HoldConfirm({
  confirm,
  disabled,
  label = "Confirm paper fill",
}: {
  confirm: () => void;
  disabled: boolean;
  label?: string;
}) {
  const [holding, setHolding] = useState(false);
  const [review, setReview] = useState(false);
  const timer = useRef<number | null>(null);
  const stop = () => {
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  useEffect(
    () => () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    },
    [],
  );
  return (
    <>
      {review ? (
        <div className="hold-review">
          <span>Record this fill?</span>
          <button
            type="button"
            className="button subtle"
            onClick={() => setReview(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="button primary"
            disabled={disabled}
            onClick={() => {
              setReview(false);
              confirm();
            }}
          >
            {label}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className={"button primary hold" + (holding ? " holding" : "")}
          disabled={disabled}
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary) return;
            setHolding(true);
            timer.current = window.setTimeout(() => {
              stop();
              confirm();
            }, 850);
          }}
          onPointerUp={stop}
          onPointerCancel={stop}
          onPointerLeave={stop}
          onBlur={stop}
          onClick={(event) => {
            if (event.detail === 0) setReview(true);
          }}
        >
          <ShieldCheck size={17} />
          {holding ? "Keep holding…" : "Hold to confirm"}
        </button>
      )}
    </>
  );
}

const chartColors = ["#72efb2", "#8894a0", "#f3c578"];
type ChartLine = {
  key: string;
  name: string;
  color?: string;
  area?: boolean;
  dashed?: boolean;
};
export function Chart<T extends { date: string }>({
  data,
  lines,
  mode = "money",
  height = 260,
}: {
  data: T[];
  lines: ChartLine[];
  mode?: "money" | "percent" | "number";
  height?: number;
}) {
  const uid = useId().replaceAll(":", "");
  const format =
    mode === "percent"
      ? (n: number) => percent(n)
      : mode === "money"
        ? money
        : (n: number) => String(n);
  return (
    <div
      className="plot"
      style={{ height }}
      role="group"
      aria-label={lines.map((line) => line.name).join(" and ") + " chart"}
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <ComposedChart
          data={data}
          margin={{ top: 12, left: 2, right: 15, bottom: 0 }}
        >
          <defs>
            {lines.map((line, index) => (
              <linearGradient
                id={uid + index}
                key={line.key}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop
                  offset="0%"
                  stopColor={line.color || chartColors[index]}
                  stopOpacity={0.22}
                />
                <stop
                  offset="100%"
                  stopColor={line.color || chartColors[index]}
                  stopOpacity={0.01}
                />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid
            stroke="#2a3032"
            vertical={false}
            strokeDasharray="3 5"
          />
          <XAxis
            dataKey="date"
            tickFormatter={dateLabel}
            axisLine={false}
            tickLine={false}
            minTickGap={44}
            tickMargin={13}
            tick={{ fill: "#858f92", fontSize: 11 }}
          />
          <YAxis
            domain={["auto", "auto"]}
            width={62}
            axisLine={false}
            tickLine={false}
            tickFormatter={mode === "money" ? compact : format}
            tick={{ fill: "#858f92", fontSize: 11 }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#202627",
              border: "1px solid #365047",
              borderRadius: 8,
              fontSize: 12,
            }}
            itemStyle={{ padding: 2 }}
            formatter={(value) => format(Number(value))}
            labelFormatter={(label) => String(label)}
          />
          {lines.map((line, index) =>
            line.area ? (
              <Area
                key={line.key}
                type="linear"
                dataKey={line.key}
                name={line.name}
                stroke={line.color || chartColors[index]}
                strokeWidth={2}
                fill={"url(#" + uid + index + ")"}
                isAnimationActive={false}
              />
            ) : (
              <Line
                key={line.key}
                type="linear"
                dataKey={line.key}
                name={line.name}
                stroke={line.color || chartColors[index]}
                strokeWidth={2}
                strokeDasharray={line.dashed ? "5 5" : undefined}
                dot={false}
                isAnimationActive={false}
              />
            ),
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
export function Histogram({
  data,
}: {
  data: { label: string; count: number }[];
}) {
  return (
    <div
      className="plot"
      style={{ height: 214 }}
      role="group"
      aria-label="Daily return distribution"
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart
          data={data}
          margin={{ top: 6, right: 12, bottom: 0, left: 0 }}
        >
          <CartesianGrid
            vertical={false}
            stroke="#2a3032"
            strokeDasharray="3 5"
          />
          <XAxis
            dataKey="label"
            tick={{ fill: "#858f92", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            minTickGap={15}
          />
          <YAxis
            width={35}
            allowDecimals={false}
            tick={{ fill: "#858f92", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#202627",
              border: "1px solid #365047",
              borderRadius: 8,
            }}
          />
          <Bar
            dataKey="count"
            name="Sessions"
            radius={[4, 4, 0, 0]}
            fill="#72efb2"
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
