/** Host plugin registering Taiga REST API v1 tools and Web UI configuration bridge. */

import { createTaigaClient } from './lib/client.js';
import { createTaigaTools } from './lib/tools.js';
import { installTaigaRoutes } from './lib/http.js';

export const inject = ['tools', 'credentials'];

export function apply(ctx, config) {
  const client = createTaigaClient(ctx, config);
  const definitions = createTaigaTools(client);
  // register() is already an effect of this context, so unloading removes the tools.
  for (const tool of definitions) ctx.tools.register(tool);
  ctx.inject(['webServer'], (wctx) => {
    installTaigaRoutes(wctx, client);
  });
}
