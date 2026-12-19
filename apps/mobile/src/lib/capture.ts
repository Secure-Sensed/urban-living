import { fitWithin, type GeoFix } from "@urban-living/core";

/**
 * Re-encodes a camera photo as a smaller JPEG. This keeps uploads cheap on mobile data and, because the browser
 * redraws the pixels, it also drops the photo's embedded EXIF block (including any GPS tag it carried).
 */
export async function compressImage(file: Blob, maxSide = 1280, quality = 0.72): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This phone could not process the photo.");
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob) throw new Error("This phone could not process the photo.");
    return blob;
  } finally {
    bitmap.close();
  }
}

export class LocationError extends Error {}

const LOCATION_ERRORS: Record<number, string> = {
  1: "Location permission was denied. Allow location for Sulezeen in the phone's settings, then try again.",
  2: "The phone could not work out its location. Move outdoors and try again.",
  3: "Finding the location took too long. Move outdoors and try again.",
};

/**
 * Asks for one GPS fix (the phone shows its permission prompt the first time). It listens for a few seconds and keeps
 * the most accurate reading, stopping early once it is within 30 m. The location is read only when this is called.
 */
export function getCurrentFix(maxWaitMs = 15000): Promise<GeoFix> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new LocationError("This phone does not support location."));
      return;
    }
    let best: GeolocationPosition | null = null;
    let finished = false;
    let watchId = 0;
    let timer: ReturnType<typeof setTimeout>;

    const done = (error?: LocationError) => {
      if (finished) return;
      finished = true;
      navigator.geolocation.clearWatch(watchId);
      clearTimeout(timer);
      if (best) {
        const { latitude, longitude, accuracy } = best.coords;
        resolve({ latitude, longitude, accuracyM: Number.isFinite(accuracy) ? accuracy : null });
      } else {
        reject(error ?? new LocationError(LOCATION_ERRORS[3]));
      }
    };

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!best || pos.coords.accuracy < best.coords.accuracy) best = pos;
        if (pos.coords.accuracy <= 30) done();
      },
      (err) => done(new LocationError(LOCATION_ERRORS[err.code] ?? LOCATION_ERRORS[2])),
      { enableHighAccuracy: true, maximumAge: 0, timeout: maxWaitMs },
    );
    timer = setTimeout(() => done(), maxWaitMs);
  });
}
