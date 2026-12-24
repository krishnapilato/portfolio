import type { APIRoute } from "astro";
import { profile } from "../content/profile";

// The same public details as the last act, in the form an address book can keep.
export const GET: APIRoute = ({ site }) => new Response([
  "BEGIN:VCARD", "VERSION:3.0", "N:Pilato;Khova;Krishna;;", `FN:${profile.name}`, `TITLE:${profile.role}`, `EMAIL:${profile.email}`,
  ...[new URL(import.meta.env.BASE_URL, site).href, profile.linkedin, profile.github].map(url => `URL:${url}`),
  "END:VCARD", "",
].join("\r\n"));
