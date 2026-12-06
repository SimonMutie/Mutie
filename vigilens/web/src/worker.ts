// The field app's Worker: serves the app's files, and passes /api/* straight to the vigilens Worker inside
// Cloudflare (service binding), so the app only ever talks to its own address and no workers.dev address
// (which carries the account name) appears anywhere.
interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> };
  VIGILENS: { fetch(req: Request): Promise<Response> };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      return env.VIGILENS.fetch(new Request(`https://vigilens${url.pathname}${url.search}`, req));
    }
    return env.ASSETS.fetch(req);
  },
};
