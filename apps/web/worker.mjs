import next from './.open-next/worker.js';
import { scheduled } from './maintenance.mjs';
export * from './.open-next/worker.js';

import { upgradeRemote } from './remote-relay.mjs';
export { RemoteRoom } from './remote-relay.mjs';

export default {
  ...next, scheduled,
  fetch(request, env, ctx) {
    if (new URL(request.url).pathname === '/api/remote/socket') return upgradeRemote(request, env);
    return next.fetch(request, env, ctx);
  },
};
