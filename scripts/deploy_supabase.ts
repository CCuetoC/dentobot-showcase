/**
 * Release explícito de Edge Functions.
 *
 * Uso:
 *   DENTOBOT_RELEASE_APPROVED=true deno run --allow-env --allow-read=.env --allow-net --allow-run scripts/deploy_supabase.ts mini-app-api
 *
 * El script no despliega automáticamente a producción: exige aprobación
 * explícita, valida migraciones remotas antes del deploy y solo actúa sobre
 * las funciones indicadas en la línea de comandos.
 */
import { parse } from "https://deno.land/std@0.224.0/dotenv/mod.ts";

const SUPPORTED_FUNCTIONS = new Set([
  "telegram-bot",
  "mini-app-api",
  "mercadopago-webhook",
  "admin-metrics",
]);

const PROCESS_ENV_OVERRIDES = [
  "DENTOBOT_RELEASE_APPROVED",
  "ENVIRONMENT",
  "AI_EXTRACTION_PROVIDER",
  "AI_EXTRACTION_MODEL",
  "GEMINI_API_KEY",
];

async function readEnv(): Promise<Record<string, string>> {
  let env: Record<string, string>;
  try {
    env = parse(await Deno.readTextFile(".env"));
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) env = {};
    else throw error;
  }
  for (const name of PROCESS_ENV_OVERRIDES) {
    const value = Deno.env.get(name)?.trim();
    if (value) env[name] = value;
  }
  return env;
}

function required(env: Record<string, string>, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Falta la variable requerida ${name}`);
  return value;
}

function projectRefFromUrl(value: string): string {
  try {
    const hostname = new URL(value).hostname;
    const [projectRef] = hostname.split(".");
    if (!projectRef) throw new Error("URL sin proyecto");
    return projectRef;
  } catch {
    throw new Error("SUPABASE_URL no contiene una URL válida");
  }
}

async function runCommand(command: string, args: string[]): Promise<void> {
  const result = await new Deno.Command(command, {
    args,
    stdout: "piped",
    stderr: "piped",
  }).output();
  if (result.code !== 0) {
    throw new Error(`${command} terminó con código ${result.code}`);
  }
}

async function assertCleanWorktree(): Promise<void> {
  const result = await new Deno.Command("git", {
    args: ["status", "--porcelain", "--untracked-files=all"],
    stdout: "piped",
    stderr: "null",
  }).output();
  if (result.code !== 0) throw new Error("No se pudo verificar el worktree");
  if (new TextDecoder().decode(result.stdout).trim()) {
    throw new Error("El worktree debe estar limpio antes de desplegar");
  }
}

async function fetchConTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch {
    throw new Error("Solicitud externa agotó el tiempo de espera");
  } finally {
    clearTimeout(timeoutId);
  }
}

async function setRuntimeSecrets(
  env: Record<string, string>,
  accessToken: string,
  projectRef: string,
): Promise<void> {
  const payload = [
    { name: "TELEGRAM_BOT_TOKEN", value: env.TELEGRAM_BOT_TOKEN || "" },
    { name: "OPENAI_API_KEY", value: env.OPENAI_API_KEY || "" },
    { name: "ENVIRONMENT", value: env.ENVIRONMENT || "production" },
    {
      name: "AI_EXTRACTION_PROVIDER",
      value: env.AI_EXTRACTION_PROVIDER || "openai",
    },
    {
      name: "AI_EXTRACTION_MODEL",
      value: env.AI_EXTRACTION_MODEL ||
        (env.AI_EXTRACTION_PROVIDER === "gemini"
          ? "gemini-3.8-flash"
          : "gpt-5.6-luna"),
    },
  ];
  if (env.AI_EXTRACTION_PROVIDER === "gemini") {
    payload.push({
      name: "GEMINI_API_KEY",
      value: required(env, "GEMINI_API_KEY"),
    });
  }
  if (env.TELEGRAM_SECRET_TOKEN?.trim()) {
    payload.push({
      name: "TELEGRAM_SECRET_TOKEN",
      value: env.TELEGRAM_SECRET_TOKEN.trim(),
    });
  }
  const response = await fetchConTimeout(
    `https://api.supabase.com/v1/projects/${projectRef}/secrets`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    },
    15_000,
  );
  if (!response.ok) {
    throw new Error(
      `No se pudieron configurar secretos (HTTP ${response.status})`,
    );
  }
}

async function registerTelegramWebhook(
  env: Record<string, string>,
  projectRef: string,
): Promise<void> {
  const token = required(env, "TELEGRAM_BOT_TOKEN");
  const secretToken = env.TELEGRAM_SECRET_TOKEN?.trim() || "";
  const webhookUrl =
    `https://${projectRef}.supabase.co/functions/v1/telegram-bot`;
  const params = new URLSearchParams({ url: webhookUrl });
  if (secretToken) params.set("secret_token", secretToken);
  const response = await fetchConTimeout(
    `https://api.telegram.org/bot${token}/setWebhook?${params.toString()}`,
    {},
    15_000,
  );
  const result = await response.json().catch(() => ({})) as { ok?: boolean };
  if (!response.ok || result.ok !== true) {
    throw new Error("Telegram rechazó la configuración del webhook");
  }

  const infoResponse = await fetchConTimeout(
    `https://api.telegram.org/bot${token}/getWebhookInfo`,
    {},
    15_000,
  );
  const info = await infoResponse.json().catch(() => ({})) as { ok?: boolean };
  if (!infoResponse.ok || info.ok !== true) {
    throw new Error("No se pudo verificar el webhook de Telegram");
  }
}

async function main(): Promise<void> {
  const env = await readEnv();
  await assertCleanWorktree();
  const selectedFunctions = Deno.args.length > 0 ? Deno.args : ["telegram-bot"];
  const invalidFunctions = selectedFunctions.filter((name) =>
    !SUPPORTED_FUNCTIONS.has(name)
  );
  if (invalidFunctions.length > 0) {
    throw new Error(`Funciones no permitidas: ${invalidFunctions.join(", ")}`);
  }

  const accessToken = required(env, "SUPABASE_ACCESS_TOKEN");
  const supabaseUrl = required(env, "SUPABASE_URL");
  const projectRef = projectRefFromUrl(supabaseUrl);
  const environment = env.ENVIRONMENT?.trim() || "production";
  if (
    environment === "production" && env.DENTOBOT_RELEASE_APPROVED !== "true"
  ) {
    throw new Error("La producción requiere DENTOBOT_RELEASE_APPROVED=true");
  }
  if (selectedFunctions.includes("telegram-bot")) {
    required(env, "TELEGRAM_BOT_TOKEN");
    required(env, "OPENAI_API_KEY");
    const provider = env.AI_EXTRACTION_PROVIDER?.trim() || "openai";
    if (provider !== "openai" && provider !== "gemini") {
      throw new Error("AI_EXTRACTION_PROVIDER debe ser openai o gemini");
    }
    if (provider === "gemini") required(env, "GEMINI_API_KEY");
  }

  await runCommand("supabase", ["--version"]);
  await runCommand("supabase", [
    "migration",
    "list",
    "--project-ref",
    projectRef,
  ]);

  const shaResult = await new Deno.Command("git", {
    args: ["rev-parse", "HEAD"],
    stdout: "piped",
    stderr: "null",
  }).output();
  const sha = new TextDecoder().decode(shaResult.stdout).trim() || "unknown";
  console.log(JSON.stringify({
    level: "info",
    event: "release_preflight_passed",
    environment,
    project_ref: projectRef,
    sha,
    affected_functions: selectedFunctions,
    ai_extraction_provider: env.AI_EXTRACTION_PROVIDER || "openai",
    ai_extraction_model: env.AI_EXTRACTION_MODEL ||
      (env.AI_EXTRACTION_PROVIDER === "gemini"
        ? "gemini-3.8-flash"
        : "gpt-5.6-luna"),
  }));

  if (selectedFunctions.includes("telegram-bot")) {
    await setRuntimeSecrets(env, accessToken, projectRef);
  }
  for (const functionName of selectedFunctions) {
    await runCommand("supabase", [
      "functions",
      "deploy",
      functionName,
      "--project-ref",
      projectRef,
      "--no-verify-jwt",
    ]);
  }
  await runCommand("supabase", [
    "functions",
    "list",
    "--project-ref",
    projectRef,
  ]);

  if (selectedFunctions.includes("telegram-bot")) {
    await registerTelegramWebhook(env, projectRef);
  }

  console.log(JSON.stringify({
    level: "info",
    event: "release_completed",
    project_ref: projectRef,
    sha,
    affected_functions: selectedFunctions,
  }));
}

try {
  await main();
} catch (error) {
  const message = error instanceof Error ? error.message : "error_desconocido";
  console.error(
    JSON.stringify({
      level: "error",
      event: "release_failed",
      reason: message,
    }),
  );
  Deno.exit(1);
}
