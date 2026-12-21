// This is the complete browser-to-gateway protocol. No free text or project values.
import { z } from "zod";
export const topic = z.enum([
  "geometry",
  "catalogue",
  "layout",
  "inverter",
  "validation",
  "simulation",
  "roi",
  "reports",
]);
export const provider = z.enum(["deepseek", "openrouter"]);
export const question = z.strictObject({
  op: z.literal("explain"),
  topic,
  language: z.enum(["en", "ms"]),
  consent: z.literal(true),
  provider,
});
export const request = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("status") }),
  question,
]);
export const status = z.strictObject({ provider: provider.nullable() });
export const answer = z.strictObject({
  text: z
    .string()
    .trim()
    .min(1)
    .max(1600)
    .regex(/^[^<>\u0000-\u0008\u000b-\u001f\u007f]+$/u),
});
