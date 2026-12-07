import {
  assertEquals,
  assertNotEquals,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  encodeReportCursor,
  parseReportCursor,
} from "../supabase/functions/mini-app-api/report-pagination.ts";

const cursor = {
  fechaCreacion: "2026-09-15T12:30:00.000Z",
  id: "123e4567-e89b-12d3-a456-426614174000",
};

Deno.test("codifica y recupera un cursor estable de fecha e id", () => {
  const encoded = encodeReportCursor(cursor);
  assertNotEquals(encoded.includes("="), true);
  assertEquals(parseReportCursor(encoded), cursor);
});

Deno.test("rechaza cursores incompletos o manipulados", () => {
  assertEquals(parseReportCursor("not-a-cursor"), null);
  assertEquals(
    parseReportCursor(encodeReportCursor({ ...cursor, id: "no-uuid" })),
    null,
  );
});
