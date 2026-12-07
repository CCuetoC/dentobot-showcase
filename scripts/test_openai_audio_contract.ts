/**
 * Prueba de contrato de gpt-transcribe con un fixture local.
 * No imprime la transcripción ni datos clínicos.
 */

function readEnvValue(contents: string, key: string): string {
  const line = contents.split(/\r?\n/).find((entry) => entry.startsWith(`${key}=`));
  return (line?.slice(key.length + 1) ?? '').trim().replace(/^['"]|['"]$/g, '');
}

const env = await Deno.readTextFile('.env');
const apiKey = readEnvValue(env, 'OPENAI_API_KEY');
if (!apiKey) throw new Error('OPENAI_API_KEY no encontrada en .env');

// Usa el mismo fixture local documentado para el smoke test de Telegram.
const fixturePath = 'audio_prueba_cotizacion.ogg';
const audioBytes = await Deno.readFile(fixturePath);
const formData = new FormData();
formData.append('file', new Blob([audioBytes], { type: 'audio/ogg' }), fixturePath);
formData.append('model', 'gpt-transcribe');
formData.append('language', 'es');

const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
  method: 'POST',
  headers: { Authorization: `Bearer ${apiKey}` },
  body: formData,
});

const data = await response.json();
if (!response.ok) {
  throw new Error(`gpt-transcribe respondió HTTP ${response.status}: ${data.error?.code ?? 'unknown_error'}`);
}

const texto = String(data.text ?? '');
if (!texto.trim()) throw new Error('gpt-transcribe devolvió una transcripción vacía');
if (texto.length > 3000) throw new Error('La fixture excede el límite de texto transcrito');

console.log(JSON.stringify({
  ok: true,
  model: 'gpt-transcribe',
  status: response.status,
  fixture_bytes: audioBytes.length,
  transcript_characters: texto.length,
  transcript_words: texto.trim().split(/\s+/u).length,
  request_id: response.headers.get('x-request-id'),
}));
