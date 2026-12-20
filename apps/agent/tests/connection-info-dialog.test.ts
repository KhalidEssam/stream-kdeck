import { clipboard } from 'electron';
import { ClipboardService } from '../src/clipboard/clipboard.service';
import { openConnectionInfoDialog } from '../src/network/connection-info-dialog';

const mockHandle = jest.fn();
const mockOn = jest.fn();

jest.mock('electron', () => ({
  BrowserWindow: jest.fn(() => ({
    webContents: { ipc: { handle: mockHandle } },
    loadURL: jest.fn(),
    on: mockOn,
  })),
  clipboard: { writeText: jest.fn() },
}));

jest.mock('../src/network/agent-addresses', () => ({
  getLanWebSocketUrls: () => ['ws://192.0.2.1:5555', 'ws://192.0.2.2:5555'],
}));

describe('Electron clipboard writes', () => {
  it('only copies addresses displayed by the requesting dialog', async () => {
    const closed = openConnectionInfoDialog(5555);
    const [channel, copy] = mockHandle.mock.calls[0];
    expect(channel).toBe('kdeck:copy-address');
    await copy({}, 1);
    expect(clipboard.writeText).toHaveBeenCalledWith('ws://192.0.2.2:5555');
    for (const invalid of [-1, 0.5, 2, '0', 'arbitrary text']) {
      await expect(copy({}, invalid)).rejects.toThrow('Invalid address index');
    }
    expect(clipboard.writeText).toHaveBeenCalledTimes(1);
    mockOn.mock.calls[0][1]();
    await closed;
  });

  it('propagates failed writes to commands awaiting the clipboard', async () => {
    jest.mocked(clipboard.writeText).mockRejectedValueOnce(new Error('Clipboard busy'));
    await expect(new ClipboardService().write('test')).rejects.toThrow('Clipboard busy');
  });
});
