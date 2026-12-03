export class TrasladoNoCalculableError extends Error {}

/**
 * El servicio de mapas no está disponible (sin API key, falla de red, respuesta HTTP o estado
 * de Google no válido). El mensaje técnico va a los logs; al usuario se le responde un texto genérico.
 */
export class TrasladoServicioNoDisponibleError extends Error {}

export const MENSAJE_TRASLADO_NO_DISPONIBLE =
  "No pudimos calcular el tiempo de traslado en este momento. Intente de nuevo en unos minutos o comuníquese con la clínica.";

export async function calcularTiempoTrasladoMinutos(params: {
  origenLat: number;
  origenLng: number;
  destinoLat: number;
  destinoLng: number;
}): Promise<number> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    throw new TrasladoServicioNoDisponibleError("GOOGLE_MAPS_API_KEY no está configurada.");
  }

  const { origenLat, origenLng, destinoLat, destinoLng } = params;
  const url = new URL("https://maps.googleapis.com/maps/api/distancematrix/json");
  url.searchParams.set("origins", `${origenLat},${origenLng}`);
  url.searchParams.set("destinations", `${destinoLat},${destinoLng}`);
  url.searchParams.set("mode", "driving");
  url.searchParams.set("key", apiKey);

  let data: any;
  try {
    const response = await fetch(url.toString());
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    data = await response.json();
  } catch (err: any) {
    throw new TrasladoServicioNoDisponibleError(`Google Distance Matrix no disponible: ${err?.message || err}`);
  }

  if (data?.status !== "OK") {
    throw new TrasladoServicioNoDisponibleError(`Google Distance Matrix respondió: ${data?.status}`);
  }

  const element = data.rows?.[0]?.elements?.[0];
  if (!element || element.status !== "OK") {
    throw new TrasladoNoCalculableError("No se pudo calcular la ruta a esa dirección.");
  }

  return Math.round(element.duration.value / 60);
}
