// Who may open which screen, and which saved data each screen may read or change.
// The sign-in directory (users, roles, screens, sites) is kept in KV under "auth:users".
// Everything here is enforced on the SERVER (functions/_middleware.js); the browser only hides what is not allowed.

import { SITES, KEYS } from "./sites.js";

// id = the data-view name used by the sidebar in public/index.html
export const SCREENS = [
  { id: "dashboard",  label: "Dashboard" },
  { id: "documents",  label: "Documents" },
  { id: "records",    label: "Records" },
  { id: "forms",      label: "Forms" },
  { id: "car-list",   label: "CAR list" },
  { id: "ss-list",    label: "Safety & security audits" },
  { id: "training",   label: "Training" },
  { id: "employees",  label: "Employees" },
  { id: "r2-lookup",  label: "R2 lookup" },
  { id: "dsvs",       label: "DSV vendors" },
  { id: "floorplan",  label: "Floor plan" },
  { id: "calendar",   label: "My calendar" },
  { id: "suppliers",  label: "Suppliers" },
  { id: "interested-parties", label: "Interested parties" },
  { id: "risk-assessment",    label: "Operational risk assessment" }
];
export const SCREEN_IDS = SCREENS.map((s) => s.id);
export const LEVELS = ["none", "view", "edit"];
const RANK = { none: 0, view: 1, edit: 2 };
export const SITE_SLUGS = Object.keys(SITES);

// data set -> screens that may read it (need "view") and screens that may change it (need "edit")
const TRAIN = { r: ["training", "employees", "dashboard", "forms"], w: ["training", "employees", "forms"] };
export const DATA_ACCESS = {
  "documents": { r: ["documents", "forms", "car-list", "ss-list", "dashboard", "training", "employees", "records"], w: ["documents", "forms", "car-list"] },
  "records": { r: ["records", "dashboard", "forms"], w: ["records", "forms"] },
  "employees": { r: ["employees", "training", "forms", "documents", "car-list", "ss-list", "dashboard", "records"], w: ["employees", "training"] },
  "drive-folder-map": { r: ["documents", "training", "employees", "floorplan", "forms"], w: ["documents", "training", "employees"] },
  "training-matrix": TRAIN, "hstoolbox": TRAIN, "cars-matrix": TRAIN, "model-matrix": TRAIN,
  "new-hire-performance": TRAIN, "training-accts": TRAIN, "training-modules": TRAIN,
  "training-sessions": TRAIN, "training-drafts": TRAIN,
  // Required modules by everyone / department / position: set from the Training screen, read by the floor plan page too
  "training-requirements": { r: ["training", "employees", "floorplan", "dashboard", "forms"], w: ["training"] },
  "dashboard": { r: ["dashboard", "forms"], w: ["dashboard"] },
  "nps-detail": { r: ["dashboard", "forms"], w: ["dashboard"] },
  "redo-rate": { r: ["dashboard", "forms"], w: ["dashboard"] },
  "rrr-bounce": { r: ["dashboard", "forms"], w: ["dashboard"] },
  "car-reports": { r: ["car-list", "forms", "ss-list", "dashboard", "records"], w: ["car-list", "forms", "ss-list"] },
  "dsv-vendors": { r: ["dsvs"], w: ["dsvs"] },
  "dsv-flowchart": { r: ["dsvs"], w: ["dsvs"] },
  "dip-cases": { r: ["forms", "dashboard"], w: ["forms"] },
  "floorplan-data": { r: ["floorplan", "forms"], w: ["floorplan", "forms"] },   // Market St equipment lives inside the floor plan data, so the Maintenance form (Forms) needs it too
  "suppliers": { r: ["suppliers", "dashboard", "forms"], w: ["suppliers"] },
  "interested-parties": { r: ["interested-parties", "dashboard", "forms"], w: ["interested-parties"] },
  "risk-assessment": { r: ["risk-assessment", "dashboard", "forms"], w: ["risk-assessment"] },
  "equipment": { r: ["forms", "floorplan", "dashboard"], w: ["forms", "floorplan"] },
  "ss-audits-horizon": { r: ["ss-list", "dashboard", "forms", "car-list"], w: ["ss-list", "forms"] },
  "ss-audits-coppell": { r: ["ss-list", "dashboard", "forms", "car-list"], w: ["ss-list", "forms"] },
  "ss-audits-market": { r: ["ss-list", "dashboard", "forms", "car-list"], w: ["ss-list", "forms"] }
};
// every data set in sites.js must be covered (checked by the tests)
export function uncoveredKeys() { return Object.keys(KEYS).filter((k) => !DATA_ACCESS[k]); }

export function levelOf(user, screen) {
  if (!user) return "none";
  if (user.role === "admin") return "edit";
  return (user.screens && user.screens[screen]) || "none";
}
function best(user, list) {
  let r = 0;
  for (const s of list) r = Math.max(r, RANK[levelOf(user, s)] || 0);
  return r;
}
export function canRead(user, key) {
  const a = DATA_ACCESS[key];
  return !!a && best(user, a.r) >= 1;
}
export function canWrite(user, key) {
  const a = DATA_ACCESS[key];
  return !!a && best(user, a.w) >= 2;
}
export function canSite(user, site) {
  if (!user) return false;
  if (user.role === "admin") return Object.prototype.hasOwnProperty.call(SITES, site);
  return Array.isArray(user.sites) && user.sites.indexOf(site) !== -1;
}
export function canSeeDrive(user) {
  return best(user, ["documents", "training", "employees", "floorplan", "forms"]) >= 1;
}

/* A directory entry -> what the rest of the code uses (admins always get everything). */
export function effective(id, e) {
  const admin = e.role === "admin";
  const screens = {};
  SCREEN_IDS.forEach((s) => {
    const lv = (e.screens && e.screens[s]) || "none";
    screens[s] = admin ? "edit" : (LEVELS.indexOf(lv) === -1 ? "none" : lv);
  });
  return {
    id, name: e.name, role: admin ? "admin" : "user", screens,
    sites: admin ? SITE_SLUGS.slice() : (e.sites || []).filter((s) => SITE_SLUGS.indexOf(s) !== -1),
    mustChange: !!e.mustChange
  };
}

export function allScreens(level) {
  const o = {};
  SCREEN_IDS.forEach((s) => (o[s] = level));
  return o;
}
