import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";

// Capas del gráfico del análisis que se pueden ocultar; la elección se guarda en el navegador (de partida, todas a la vista)
export const LAYERS = ["trendlines", "liquidity", "fibonacci"] as const;
export type Layer = (typeof LAYERS)[number];
const LAYERS_KEY = "isbtccheap:analysis-layers";

/** Las capas ocultas, recordadas entre visitas */
export function useHiddenLayers() {
  const [hidden, setHidden] = useState<Layer[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(LAYERS_KEY) ?? "[]");
      return Array.isArray(v) ? v.filter((x): x is Layer => (LAYERS as readonly string[]).includes(x)) : [];
    } catch {
      return [];
    }
  });
  const toggle = (l: Layer) =>
    setHidden((prev) => {
      const next = prev.includes(l) ? prev.filter((x) => x !== l) : [...prev, l];
      try {
        localStorage.setItem(LAYERS_KEY, JSON.stringify(next));
      } catch {
        /* almacenamiento no disponible: no pasa nada */
      }
      return next;
    });
  return { hidden, toggle };
}

/**
 * Desplegable con una casilla por capa (las de `available`), como el de las medias de la tarjeta del precio: el botón
 * dice cuántas hay a la vista. Se cierra al pulsar fuera o con Escape.
 */
export function LayersMenu({ available, hidden, toggle }: { available: Layer[]; hidden: Layer[]; toggle: (l: Layer) => void }) {
  const tx = t.analysis;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  if (!available.length) return null;
  const shown = available.filter((l) => !hidden.includes(l)).length;
  return (
    <div className="ma-menu-wrap" ref={ref}>
      <div className="segmented small">
        <button
          type="button"
          className={shown ? "active ma-menu-btn" : "ma-menu-btn"}
          aria-haspopup="true"
          aria-expanded={open}
          aria-controls="analisis-capas"
          title={tx.layersAria}
          onClick={() => setOpen((o) => !o)}
        >
          {tx.layersButton}
          {shown ? <span className="ma-count num">{shown}</span> : null}
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 6l4 4 4-4" />
          </svg>
        </button>
      </div>
      {open && (
        <div className="ma-menu" id="analisis-capas" role="group" aria-label={tx.layersAria}>
          {available.map((l) => (
            <label key={l} className={`ma-option layer-${l}`}>
              <input type="checkbox" checked={!hidden.includes(l)} onChange={() => toggle(l)} />
              <span className="ma-swatch" aria-hidden="true" />
              {tx.layers[l]}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
