'use strict';

// electron-winstaller 5.4.0 calls track() and promisifies mkdir('si-', callback).
// Keep the override scoped to that version and recheck this contract on upgrades.
const tmp = require('tmp');

exports.track = tmp.setGracefulCleanup;
exports.mkdir = (prefix, callback) => {
  tmp.dir({ prefix, unsafeCleanup: true }, callback);
};
