// GET /api/auth/me -> who is signed in and what they may open (the middleware has already checked the session)
import { json } from "../../_shared/auth.js";
export async function onRequestGet({ data }) {
  const u = data && data.user;
  return json({ ok: true, user: u ? { id: u.id, name: u.name, role: u.role, screens: u.screens, sites: u.sites, mustChange: u.mustChange } : null });
}
