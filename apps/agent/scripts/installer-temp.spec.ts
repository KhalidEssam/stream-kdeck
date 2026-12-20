import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename } from 'node:path';

it('removes the Windows installer staging directory and its contents on exit', () => {
  // Run the actual promisified helper in its own process to exercise exit cleanup.
  const result = execFileSync(process.execPath, ['-e', `
    const { createTempDir } = require('electron-winstaller/lib/temp-utils');
    createTempDir('si-').then(dir => {
      require('node:fs').writeFileSync(require('node:path').join(dir, 'test.txt'), 'test');
      process.stdout.write(dir);
    });
  `], { encoding: 'utf8' });

  expect(basename(result)).toMatch(/^si-/);
  expect(existsSync(result)).toBe(false);
});
