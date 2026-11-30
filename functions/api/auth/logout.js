// POST /api/auth/logout
import { clearCookie, json } from "../../_shared/auth.js";
export async function onRequestPost() { return json({ ok: true }, 200, { "set-cookie": clearCookie() }); }
