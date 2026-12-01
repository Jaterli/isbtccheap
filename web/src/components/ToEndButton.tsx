import { t } from "../i18n";

/**
 * Ir al final de la serie con el mismo zoom, junto a − y + en las gráficas que se desplazan hacia los lados (el precio,
 * el score frente al precio y las de métricas). Desactivado si el último dato ya se ve.
 */
export function ToEndButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={t.history.toEnd} title={t.history.toEnd} disabled={disabled} className="to-end">
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3 4l4 4-4 4M8 4l4 4-4 4M13.5 3.5v9" />
      </svg>
    </button>
  );
}
