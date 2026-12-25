import { useEffect, useRef, useLayoutEffect, useState, ReactNode } from "react";
import {
  Star,
  PanelLeftClose,
  PanelLeftOpen,
  Home,
  LibraryBig,
  NotebookPen,
  ChartNoAxesCombined,
  Timer,
  ChevronsUpDown,
  CalendarDays,
  Settings,
  ShieldCheck,
  Medal,
  LogOut,
  BookOpen,
  X,
  LogIn,
} from "lucide-react";
import { useStudy, Page, ist, dateLabel } from "./study";
import { Appearance, SearchButton, paperNames } from "./Workspace";
import { useIndicator } from "./navigation";
import { PaperOptions } from "./ExamTabs";
import { ActiveTimer } from "./Timer";

export const pages = [
  ["Home", Home],
  ["Syllabus", LibraryBig],
  ["Practice", NotebookPen],
  ["My Study", ChartNoAxesCombined],
  ["Focus", Timer],
] as const;
const mobile = matchMedia("(max-width: 900px)");

function Flyout({
  name,
  close,
  children,
}: {
  name: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="rail-flyout"
      onCancel={close}
      aria-label={name}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div>
        <div className="between">
          <b>{name}</b>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

type Props = {
  page: Page;
  drawer: boolean;
  close: () => void;
  search: () => void;
  security: () => void;
  awards: () => void;
  logout: () => void;
  onPaper: (id: string) => Promise<boolean>;
  pending?: string;
};
export function Sidebar({
  page,
  drawer,
  close,
  search,
  security,
  awards,
  logout,
  onPaper,
  pending,
}: Props) {
  const { auth, paperKey, go, openFocus, login } = useStudy();
  const [compact, collapse] = useState(
    () => localStorage.getItem("prep.compact") === "1",
  );
  const [popup, show] = useState<"papers" | "account">();
  const [date, setDate] = useState(ist);
  const [small, resize] = useState(mobile.matches);
  const rail = useRef<HTMLElement>(null);
  const touch = useRef<{ x: number; y: number } | undefined>(undefined);
  const nav = useIndicator<HTMLElement>(page);
  const trigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const adapt = () => {
      resize(mobile.matches);
      close();
      show(undefined);
    };
    const timer = setInterval(() => setDate(ist()), 60000);
    mobile.addEventListener("change", adapt);
    return () => {
      clearInterval(timer);
      mobile.removeEventListener("change", adapt);
    };
  }, [close]);
  useLayoutEffect(() => {
    if (!small) rail.current?.classList.remove("drawer-motion");
    if (!drawer) {
      trigger.current?.focus({ preventScroll: true });
      trigger.current = null;
      return;
    }
    rail.current?.classList.add("drawer-motion");
    trigger.current = document.querySelector(".workspace .open-navigation");
    rail.current?.querySelector<HTMLButtonElement>(".close-drawer")?.focus();
  }, [drawer, small]);
  function launch(run: () => void) {
    show(undefined);
    close();
    run();
  }
  function navigate(dest: Page) {
    if (dest === "Focus") openFocus();
    else go(dest);
  }
  const accountName = auth?.username ?? "";
  const short = compact && !small;
  return (
    <>
      {drawer && (
        <div className="rail-shade" aria-hidden="true" onClick={close} />
      )}
      <aside
        ref={rail}
        className="rail"
        id="navigation"
        aria-label="Workspace"
        data-compact={short}
        data-open={drawer}
        inert={small && !drawer}
        role={drawer ? "dialog" : undefined}
        aria-modal={drawer || undefined}
        onKeyDown={(e) => {
          if (!drawer || popup) return;
          if (e.key === "Escape") close();
          if (e.key === "Tab") {
            const choices = Array.from(
              rail.current!.querySelectorAll<HTMLButtonElement>(
                "button:not(:disabled)",
              ),
            ).filter((b) => b.offsetWidth);
            const edge = e.shiftKey ? choices[0] : choices[choices.length - 1];
            if (document.activeElement === edge) {
              e.preventDefault();
              (e.shiftKey ? choices[choices.length - 1] : choices[0]).focus();
            }
          }
        }}
        onTouchStart={(e) => {
          const p = e.touches[0];
          touch.current = { x: p.clientX, y: p.clientY };
        }}
        onTouchEnd={(e) => {
          const p = e.changedTouches[0];
          const start = touch.current;
          if (
            drawer &&
            start &&
            start.x - p.clientX > 70 &&
            Math.abs(p.clientY - start.y) < 45
          )
            close();
        }}
      >
        <div className="rail-brand">
          <button
            className="brand"
            aria-label="UPSC Prep"
            title={short ? "Expand sidebar" : "Home"}
            onClick={() => {
              if (short) {
                localStorage.setItem("prep.compact", "0");
                collapse(false);
              } else navigate("Home");
            }}
          >
            <span>
              <Star stroke="#151715" fill="#ffdf99" />
            </span>
            <b>UPSC Prep</b>
          </button>
          {small ? (
            <button
              className="close-drawer"
              aria-label="Close navigation"
              onClick={close}
            >
              <X />
            </button>
          ) : (
            <button
              className="rail-toggle"
              aria-label={short ? "Expand sidebar" : "Collapse sidebar"}
              title={short ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => {
                localStorage.setItem("prep.compact", short ? "0" : "1");
                collapse(!short);
              }}
            >
              {short ? <PanelLeftOpen /> : <PanelLeftClose />}
            </button>
          )}
        </div>
        <SearchButton show={() => launch(search)} />
        <button
          className="paper-picker"
          title={paperNames[paperKey]}
          aria-label="Select paper"
          aria-haspopup="dialog"
          aria-expanded={popup === "papers"}
          data-paper={paperKey}
          onClick={() => show("papers")}
        >
          <BookOpen />
          <span>
            <small>Current paper</small>
            <b>{paperNames[paperKey]}</b>
          </span>
          <ChevronsUpDown />
        </button>
        <div className="rail-label">Workspace</div>
        <nav aria-label="Main navigation" ref={nav}>
          {pages.map(([label, Icon]) => (
            <button
              key={label}
              title={label}
              aria-label={label}
              className={label === page ? "active" : ""}
              aria-current={label === page ? "page" : undefined}
              onClick={() => navigate(label)}
            >
              <Icon />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="rail-foot">
          {auth && <ActiveTimer compact={short} />}
          <Appearance />
          <div
            className="rail-date"
            title={dateLabel(date, {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          >
            <CalendarDays />
            <span>
              {dateLabel(date, {
                weekday: "short",
                day: "numeric",
                month: "long",
              })}
            </span>
          </div>
          {auth ? (
            <button
              className="rail-profile"
              title={accountName}
              aria-label="Profile menu"
              aria-haspopup="dialog"
              aria-expanded={popup === "account"}
              onClick={() => show("account")}
            >
              <b>{accountName[0]?.toUpperCase() ?? "?"}</b>
              <span>{accountName}</span>
              <ChevronsUpDown />
            </button>
          ) : (
            <button
              className="rail-signin"
              title="Sign in"
              aria-label="Sign in"
              onClick={() => launch(login)}
            >
              <LogIn />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </aside>
      {popup === "papers" && (
        <Flyout name="Select paper" close={() => show(undefined)}>
          <PaperOptions
            selected={paperKey}
            pending={pending}
            choose={async (id) => {
              if (await onPaper(id)) {
                show(undefined);
                close();
              }
            }}
          />
        </Flyout>
      )}
      {popup === "account" && auth && (
        <Flyout name={accountName} close={() => show(undefined)}>
          <button onClick={() => launch(login)}>
            <Settings />
            Settings
          </button>
          <button onClick={() => launch(security)}>
            <ShieldCheck />
            Account Security
          </button>
          <button onClick={() => launch(awards)}>
            <Medal />
            Milestones
          </button>
          <button onClick={() => launch(logout)}>
            <LogOut />
            Sign out
          </button>
        </Flyout>
      )}
    </>
  );
}
