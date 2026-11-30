// Site isolation for the REXI QMS.
// Every work site is its own independent QMS database. All of a site's data lives under the KV prefix
//   site:<slug>:<data set>
// and nothing is ever read from or written to another site's prefix by the same request.

export const SITES = {
  horizon: { name: "Horizon * CXC ONE * Samsung Trade-In" },
  coppell: { name: "Coppell * ACP * Apple Trade-In" },
  market:  { name: "Market St" }
};

// data set -> JSON shape. "only" pins a data set to one site (the site's own audit form).
export const KEYS = {
  "documents": { type: "array" },
  "records": { type: "array" },
  "employees": { type: "array" },
  "drive-folder-map": { type: "object" },
  "training-matrix": { type: "object" },
  "hstoolbox": { type: "object" },
  "cars-matrix": { type: "object" },
  "model-matrix": { type: "object" },
  "new-hire-performance": { type: "object" },
  "training-accts": { type: "object" },
  "training-modules": { type: "object" },
  "training-requirements": { type: "object" },
  "dashboard": { type: "object" },
  "nps-detail": { type: "object" },
  "redo-rate": { type: "object" },
  "rrr-bounce": { type: "object" },
  "car-reports": { type: "array" },
  "dsv-vendors": { type: "array" },
  "dsv-flowchart": { type: "object" },
  "dip-cases": { type: "array" },
  "training-sessions": { type: "array" },
  "training-drafts": { type: "array" },
  "floorplan-data": { type: "object" },
  "equipment": { type: "array" },
  "suppliers": { type: "array" },
  "interested-parties": { type: "array" },
  "risk-assessment": { type: "array" },
  "ss-audits-horizon": { type: "array", only: "horizon" },
  "ss-audits-coppell": { type: "array", only: "coppell" },
  "ss-audits-market": { type: "array", only: "market" }
};

export function validSite(site) {
  return typeof site === "string" && Object.prototype.hasOwnProperty.call(SITES, site);
}
export function keysForSite(site) {
  return Object.keys(KEYS).filter((k) => !KEYS[k].only || KEYS[k].only === site);
}
export function kvKey(site, key) {
  return "site:" + site + ":" + key;
}
export function jsonResponse(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  });
}
