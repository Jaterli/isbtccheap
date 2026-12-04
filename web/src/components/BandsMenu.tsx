import { useEffect, useRef, useState } from "react";

/**
 * Desplegable con casillas para mostrar u ocultar líneas de un gráfico (como el de las medias del gráfico del precio):
 * cada opción con su muestra de color (la clase de la opción define --c). Se cierra al pulsar fuera o con Escape.
 */
export function BandsMenu({
  label,
  title,
  options,
  on,
  toggle,
}: {
  label: string;
  title: string;
  options: { id: string; label: string; className: string }[];
  on: Set<string>;
  toggle: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: globalThis.PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const count = options.filter((o) => on.has(o.id)).length;
  return (
    <div className="ma-menu-wrap bands-menu" ref={wrap}>
      <div className="segmented small">
        <button type="button" className={count ? "active ma-menu-btn" : "ma-menu-btn"} aria-haspopup="true" aria-expanded={open} title={title} onClick={() => setOpen((o) => !o)}>
          {label}
          {count ? <span className="ma-count num">{count}</span> : null}
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 6l4 4 4-4" />
          </svg>
        </button>
      </div>
      {open && (
        <div className="ma-menu" role="group" aria-label={title}>
          {options.map((o) => (
            <label key={o.id} className={`ma-option ${o.className}`}>
              <input type="checkbox" checked={on.has(o.id)} onChange={() => toggle(o.id)} />
              <span className="ma-swatch" aria-hidden="true" />
              {o.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
