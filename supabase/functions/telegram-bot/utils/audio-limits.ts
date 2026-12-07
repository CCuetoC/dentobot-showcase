export const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
export const MAX_AUDIO_DURATION_SECONDS = 60;

export class AudioSizeLimitError extends Error {
  readonly code = "AUDIO_TOO_LARGE";

  constructor() {
    super("AUDIO_TOO_LARGE");
    this.name = "AudioSizeLimitError";
  }
}

function contentLength(response: Response): number | null {
  const value = response.headers.get("content-length");
  if (!value || !/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Lee el cuerpo de una descarga sin permitir que un proveedor externo fuerce
 * una asignación de memoria superior al límite del pipeline de audio.
 */
export async function readResponseBytesWithLimit(
  response: Response,
  maxBytes = MAX_AUDIO_BYTES,
): Promise<Uint8Array> {
  const declaredLength = contentLength(response);
  if (declaredLength !== null && declaredLength > maxBytes) {
    throw new AudioSizeLimitError();
  }

  if (!response.body) throw new Error("AUDIO_DOWNLOAD_EMPTY");

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      totalBytes += chunk.byteLength;
      if (totalBytes > maxBytes) {
        try {
          await reader.cancel("AUDIO_TOO_LARGE");
        } catch {
          // El límite ya está comprobado; una cancelación fallida no debe
          // reemplazar el error controlado que verá el usuario.
        }
        throw new AudioSizeLimitError();
      }
      chunks.push(chunk.slice());
    }
  } finally {
    reader.releaseLock();
  }

  const output = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}
