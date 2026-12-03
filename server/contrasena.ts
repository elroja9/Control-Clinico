// Reglas puras del cambio de contraseña. La política sale de `parametros_sistema` (regla del
// proyecto: nada de valores de negocio quemados); aquí solo se interpreta y valida.

import { randomInt } from "crypto";

export interface PoliticaContrasena {
  minLongitud: number;
  requiereLetrasYNumeros: boolean;
  intentosMax: number;
  ventanaMin: number;
}

/**
 * Construye la política a partir de las filas clave/valor de `parametros_sistema`. Si una clave
 * falta o es inválida se usa un respaldo seguro: así la app no queda sin política si la tabla
 * aún no tiene la fila (la fuente de verdad sigue siendo la BD, sembrada por la migración).
 */
export function politicaDesdeParametros(filas: Array<{ clave: string; valor: string }>): PoliticaContrasena {
  const mapa = new Map(filas.map(f => [f.clave, String(f.valor)]));
  const entero = (clave: string, respaldo: number, min: number, max: number) => {
    const n = parseInt(mapa.get(clave) ?? "", 10);
    return Number.isFinite(n) && n >= min && n <= max ? n : respaldo;
  };
  return {
    minLongitud: entero("password_min_longitud", 8, 6, 128),
    requiereLetrasYNumeros: (mapa.get("password_requiere_letras_numeros") ?? "1") !== "0",
    intentosMax: entero("password_intentos_max", 5, 1, 100),
    ventanaMin: entero("password_intentos_ventana_min", 15, 1, 1440),
  };
}

/** Devuelve el motivo por el que la contraseña nueva no es aceptable, o null si es válida. */
export function validarNuevaContrasena(nueva: string, politica: PoliticaContrasena): string | null {
  if (typeof nueva !== "string" || nueva.length === 0) return "Indique la contraseña nueva.";
  if (nueva !== nueva.trim()) return "La contraseña no puede empezar ni terminar con espacios.";
  if (nueva.length < politica.minLongitud) return `La contraseña debe tener al menos ${politica.minLongitud} caracteres.`;
  if (nueva.length > 128) return "La contraseña no puede superar 128 caracteres.";
  if (politica.requiereLetrasYNumeros && !(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(nueva) && /\d/.test(nueva))) {
    return "La contraseña debe incluir letras y números.";
  }
  return null;
}

// Alfabeto sin caracteres ambiguos (sin 0, O, 1, l, I) para que se pueda leer y digitar sin error.
const LETRAS_TEMPORAL = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const DIGITOS_TEMPORAL = "23456789";
const LONGITUD_MAX_CONTRASENA = 128;

/** Máximo de dígitos seguidos: más que eso parece un teléfono o una fecha y iOS lo enlaza al copiar. */
const MAX_DIGITOS_SEGUIDOS = 3;

/**
 * Genera una contraseña temporal criptográficamente aleatoria. La longitud efectiva es la mayor
 * entre `longitud` y el mínimo de la política (tope 128). Empieza siempre por letra, nunca tiene
 * más de 3 dígitos seguidos (para que no parezca un teléfono, una fecha ni un enlace) e incluye al
 * menos una letra y un dígito, por lo que cumple `validarNuevaContrasena`.
 */
export function generarContrasenaTemporal(longitud: number, politica: PoliticaContrasena): string {
  const pedida = Number.isFinite(longitud) ? Math.floor(longitud) : 0;
  const largo = Math.min(LONGITUD_MAX_CONTRASENA, Math.max(pedida, politica.minLongitud, 2));
  const alfabeto = LETRAS_TEMPORAL + DIGITOS_TEMPORAL;
  const elegir = (fuente: string) => fuente[randomInt(fuente.length)];
  const esDigito = (c: string) => DIGITOS_TEMPORAL.includes(c);

  // Se construye carácter a carácter respetando las reglas y se repite si no salió ningún dígito
  // (la probabilidad es baja y cada intento usa aleatoriedad criptográfica independiente).
  for (;;) {
    const caracteres: string[] = [elegir(LETRAS_TEMPORAL)];
    let digitosSeguidos = 0;
    while (caracteres.length < largo) {
      const c = digitosSeguidos >= MAX_DIGITOS_SEGUIDOS ? elegir(LETRAS_TEMPORAL) : elegir(alfabeto);
      digitosSeguidos = esDigito(c) ? digitosSeguidos + 1 : 0;
      caracteres.push(c);
    }
    if (caracteres.some(esDigito)) return caracteres.join("");
  }
}

/** Límite en memoria de intentos fallidos de "contraseña actual" por usuario. */
export function crearLimiteIntentos(now: () => number = Date.now) {
  const fallos = new Map<number, number[]>();
  return {
    bloqueado(userId: number, politica: PoliticaContrasena): boolean {
      const ventana = politica.ventanaMin * 60_000;
      const vigentes = (fallos.get(userId) || []).filter(t => now() - t < ventana);
      fallos.set(userId, vigentes);
      return vigentes.length >= politica.intentosMax;
    },
    registrarFallo(userId: number) {
      fallos.set(userId, [...(fallos.get(userId) || []), now()]);
    },
    limpiar(userId: number) {
      fallos.delete(userId);
    },
  };
}
