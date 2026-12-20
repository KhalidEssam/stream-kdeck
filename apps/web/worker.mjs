import next from './.open-next/worker.js';
import { scheduled } from './maintenance.mjs';
export * from './.open-next/worker.js';

export default { ...next, scheduled };
