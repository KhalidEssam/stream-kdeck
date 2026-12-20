import { systemPreferences } from 'electron';
import { requireInputAccess } from '../src/input/accessibility';

jest.mock('node:process', () => ({ platform: 'darwin', versions: { electron: '45' } }));
jest.mock('electron', () => ({
  systemPreferences: { isTrustedAccessibilityClient: jest.fn() },
}));

it('prompts once on macOS, rechecks after denial and caches a grant', () => {
  const check = jest.mocked(systemPreferences.isTrustedAccessibilityClient);
  check.mockReturnValueOnce(false).mockReturnValueOnce(false).mockReturnValueOnce(true);
  expect(requireInputAccess).toThrow('Accessibility');
  expect(requireInputAccess).toThrow('Accessibility');
  requireInputAccess();
  requireInputAccess();
  expect(check.mock.calls).toEqual([[true], [false], [false]]);
});
