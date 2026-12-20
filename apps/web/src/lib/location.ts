/** Where the phone or tablet is now. The server keeps its own clock; this only gives the position. */
export type Fix = { lat: number; lng: number; accuracyM: number };

export function captureLocation(): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation)
      return reject(new Error("This device can't share its location"));
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracyM: p.coords.accuracy,
        }),
      (e) =>
        reject(
          new Error(
            e.code === e.PERMISSION_DENIED
              ? "Location permission denied"
              : "Couldn't find the location. Try again outside.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  });
}

export const mapLink = (p: { lat: number; lng: number }) =>
  `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=18/${p.lat}/${p.lng}`;

/** "2026-12-21T10:30" from a date-time input, as Indian time with its offset. */
export const istIso = (local: string) => (local ? `${local.slice(0, 16)}:00+05:30` : "");
/** An instant as the value of a date-time input, in Indian time. */
export const istLocal = (d: Date | string | number) =>
  new Date(new Date(d).getTime() + 5.5 * 3600_000).toISOString().slice(0, 16);
