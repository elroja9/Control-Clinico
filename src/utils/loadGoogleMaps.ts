let loadPromise: Promise<void> | null = null;

export function loadGoogleMapsScript(apiKey: string): Promise<void> {
  if ((window as any).google?.maps) return Promise.resolve();
  if (loadPromise) return loadPromise;

  const promesa = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places&language=es`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      // Permite reintentar: limpia la promesa en caché y el <script> fallido.
      loadPromise = null;
      script.remove();
      reject(new Error('No se pudo cargar Google Maps.'));
    };
    document.head.appendChild(script);
  });

  loadPromise = promesa;
  return promesa;
}
