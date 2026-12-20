import { keyTap, unicodeTap } from '@jitsi/robotjs';
import { KeystrokeService } from '../src/keystroke/keystroke.service';

jest.mock('@jitsi/robotjs', () => ({ keyTap: jest.fn(), unicodeTap: jest.fn() }));

describe('KeystrokeService', () => {
  const service = new KeystrokeService();
  beforeEach(() => jest.clearAllMocks());

  it('preserves typed case, spaces, punctuation and editing keys', async () => {
    for (const key of ['H', ' ', '!', 'Backspace', 'Enter']) await service.typeKey(key);
    expect(unicodeTap).toHaveBeenCalledWith(72);
    expect(unicodeTap).toHaveBeenCalledWith(33);
    expect(keyTap).toHaveBeenCalledWith('space', []);
    expect(keyTap).toHaveBeenCalledWith('backspace', []);
    expect(keyTap).toHaveBeenCalledWith('enter', []);
    await expect(service.typeKey('ctrl')).rejects.toThrow();
  });

  it.each([
    [['ctrl', 'c'], 'c', ['control']],
    [['Win', 'D'], 'd', ['command']],
    [['Ctrl', 'Shift', 'S'], 's', ['control', 'shift']],
    [['control', 'win', 't'], 't', ['control', 'command']],
    [['cmd', '5'], '5', ['command']],
    [['super', 'return'], 'enter', ['command']],
    [['alt', 'tab'], 'tab', ['alt']],
    [['esc'], 'escape', []],
    [['f5'], 'f5', []],
    [['F12'], 'f12', []],
    [['Space'], 'space', []],
    [['Backspace'], 'backspace', []],
  ] as [string[], string, string[]][])('taps %j as one chord', async (keys, key, modifiers) => {
    await service.execute(keys);
    expect(keyTap).toHaveBeenCalledTimes(1);
    expect(keyTap).toHaveBeenCalledWith(key, modifiers);
  });

  it('rejects bad keys before pressing any modifiers', async () => {
    await expect(service.execute(['ctrl', 'UNKNOWN_KEY'])).rejects.toThrow('Unknown key: "UNKNOWN_KEY"');
    await expect(service.execute(['constructor'])).rejects.toThrow('Unknown key');
    await expect(service.execute(['f13'])).rejects.toThrow('Unknown key');
    await expect(service.execute([])).rejects.toThrow();
    await expect(service.execute(['a', 'b'])).rejects.toThrow();
    expect(keyTap).not.toHaveBeenCalled();
  });

  it('propagates native input failures', async () => {
    jest.mocked(keyTap).mockImplementationOnce(() => { throw new Error('Access denied'); });
    await expect(service.execute(['Enter'])).rejects.toThrow('Access denied');
  });
});
