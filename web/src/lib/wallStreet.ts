/**
 * Aperturas de Wall Street (9:30 en Nueva York, de lunes a viernes) entre dos instantes, en ms. Con el horario de Nueva
 * York: las 13:30 UTC en verano y las 14:30 en invierno, según sus cambios de hora. Sin los festivos de EE. UU. (esos
 * días, la línea sale aunque la bolsa esté cerrada).
 */
const DAY = 86_400_000;
const nyTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" });

export function wallStreetOpens(from: number, to: number): number[] {
  const out: number[] = [];
  for (let d = Math.floor(from / DAY) * DAY; d <= to; d += DAY) {
    // De las dos horas UTC posibles, la que en Nueva York son las 9:30
    for (const utc of [d + 13.5 * 3_600_000, d + 14.5 * 3_600_000]) {
      const parts = Object.fromEntries(nyTime.formatToParts(new Date(utc)).map((p) => [p.type, p.value]));
      if (parts.hour === "09" && parts.minute === "30") {
        if (parts.weekday !== "Sat" && parts.weekday !== "Sun" && utc >= from && utc <= to) out.push(utc);
        break;
      }
    }
  }
  return out;
}
