import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { ContextPermissionRequestMessage } from '@control-surface/shared';
import { ConsentStoreService } from './consent-store.service';
import { ConsentRequestService } from './consent-request.service';
import { ContextAssemblerService } from './context-assembler.service';

describe('AI read and send boundaries', () => {
  const identity = { accountId: 'user', phoneId: 'phone', sessionId: 'session' };
  const client = { identity, readyState: 1, send: jest.fn() };
  const instruction = { label: 'Summary', prompt: 'summarize', outputMode: 'viewer' };
  const requirements = [{ provider: 'clipboard' as const, required: true, reason: 'Summarize copied text' }];
  const registry = { read: jest.fn() };
  let directory: string;
  let store: ConsentStoreService;
  let requests: ConsentRequestService;
  let assembler: ContextAssemblerService;
  let messages: ContextPermissionRequestMessage[];
  const prepare = (prompt = instruction.prompt) => assembler.prepare(
    requirements, client, 'pack', 'tool', undefined, undefined, { ...instruction, prompt },
  );

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kdeck-consent-'));
    store = new ConsentStoreService(directory);
    requests = new ConsentRequestService();
    registry.read.mockReset().mockResolvedValue({ content: 'Hello\nPASSWORD=synthetic-private\n' + 'x'.repeat(200) });
    assembler = new ContextAssemblerService(registry as never, store, requests);
    messages = [];
    client.send.mockReset().mockImplementation((raw: string) => {
      const msg: ContextPermissionRequestMessage = JSON.parse(raw);
      messages.push(msg);
      requests.handleResponse(client, msg.requestId, true, 'once');
    });
  });

  afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

  it('asks twice for consecutive once-only reads and separately previews each send', async () => {
    const first = await prepare();
    await prepare();
    expect(messages.map(m => m.providerId)).toEqual(['clipboard', 'cloud', 'clipboard', 'cloud']);
    expect(messages[0].reason).toMatch(/Summary.*Summarize/);
    expect(messages[0].reason).toContain('Google Gemini');
    expect(messages[1].scopeOptions).toEqual(['once']);
    expect(messages[1].reason).toContain('Hello');
    expect(messages[1].reason).not.toContain('x'.repeat(121));
    expect(JSON.stringify(messages)).not.toContain('synthetic-private');
    expect(first.context).toContain('[redacted]');
    expect(first.context).not.toContain('synthetic-private');
    expect(store.getAll()).toHaveLength(0);
  });

  it('masks project paths and credential fields in both preview and outbound content', async () => {
    registry.read.mockResolvedValueOnce({ content: 'Project root: /private/location\n{"apiKey":"synthetic-key"}' });
    const approved = await assembler.prepare(
      [{ ...requirements[0], provider: 'project_files' }], client, 'pack', 'tool', undefined, undefined, instruction,
    );
    expect(messages[0].reason).toContain('README');
    expect(messages[1].reason).toContain('[redacted]');
    expect(JSON.stringify(messages) + approved.context).not.toMatch(/private\/location|synthetic-key/);
  });

  it('requires new read consent for an edited prompt and send consent on every action', async () => {
    client.send.mockImplementation((raw: string) => {
      const msg = JSON.parse(raw);
      messages.push(msg);
      requests.handleResponse(client, msg.requestId, true, msg.providerId === 'cloud' ? 'once' : 'permanent');
    });
    await prepare();
    await prepare();
    const approved = await prepare('rewrite');
    expect(messages.map(m => m.providerId)).toEqual(['clipboard', 'cloud', 'cloud', 'clipboard', 'cloud']);
    const saved = fs.readFileSync(path.join(directory, 'context-consent.json'), 'utf8');
    expect(saved).not.toMatch(/summarize|rewrite|synthetic-private/);
    store.revokeAll();
    expect(approved.assertCurrent).toThrow('expired');
  });

  it('does not read after refusal or accept a response issued before revocation', async () => {
    client.send.mockImplementationOnce(raw => requests.handleResponse(client, JSON.parse(raw).requestId, false));
    await expect(prepare()).rejects.toThrow('denied');
    client.send.mockImplementationOnce(raw => {
      requests.handleResponse(client, JSON.parse(raw).requestId, true, 'permanent');
      store.revokeAll();
    });
    await expect(prepare()).rejects.toThrow('expired');
    expect(registry.read).not.toHaveBeenCalled();
    expect(store.getAll()).toHaveLength(0);
  });

  it('allows cancellation after reading and blocks unpaired reads', async () => {
    client.send.mockImplementation(raw => {
      const msg = JSON.parse(raw);
      requests.handleResponse(client, msg.requestId, msg.providerId !== 'cloud', 'once');
    });
    await expect(prepare()).rejects.toThrow('Cloud send canceled');
    await expect(assembler.assemble(requirements, { send: jest.fn(), readyState: 1 }, 'p', 't')).rejects.toThrow('paired');
    expect(registry.read).toHaveBeenCalledTimes(1);
  });
});
