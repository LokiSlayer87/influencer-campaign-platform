// Loaded first, so both portals know their addresses on a static site.
export const root = new URL(document.body.dataset.root, location.href).href;
globalThis.DEMO_URLS = { team: `${root}app/`, client: `${root}app/client/` };
