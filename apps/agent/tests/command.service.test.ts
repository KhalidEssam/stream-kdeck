import { Test } from '@nestjs/testing';
import { CommandService } from '../src/command/command.service';
import { ClipboardService } from '../src/clipboard/clipboard.service';
import { AiRouterService } from '../src/ai/ai-router.service';
import { AppLaunchService } from '../src/app-launch/app-launch.service';
import { KeystrokeService } from '../src/keystroke/keystroke.service';
import { LicenseService } from '../src/license/license.service';
import { PackRegistryService } from '../src/packs/pack-registry.service';
import { IntegrationRouterService } from '../src/integrations/integration-router.service';
import { PluginCatalogService } from '../src/integrations/plugin-catalog.service';
import { CloudIntegrationClientService } from '../src/integrations/cloud-integration-client.service';
import { ShellRunnerService } from '../src/command/shell-runner.service';
import { ContextAssemblerService, ContextAssemblyError } from '../src/context/context-assembler.service';
import { RunHistoryService } from '../src/history/run-history.service';
import { UserContextRequestService } from '../src/context/user-context-request.service';
import { shell } from 'electron';

const client = {} as any;

describe('CommandService', () => {
  let commandService: CommandService;
  let history: RunHistoryService;
  let clipboardService: ClipboardService;
  let mockAiRouter: { call: jest.Mock };
  let mockAppLaunch: { launch: jest.Mock; openUrl: jest.Mock };
  let mockKeystroke: { execute: jest.Mock; typeKey: jest.Mock };
  let mockLicenseService: { creditsRemaining: jest.Mock; decrementCredit: jest.Mock };
  let mockPackRegistry: { getById: jest.Mock; getPacks: jest.Mock };
  let mockIntegrationRouter: { dispatch: jest.Mock };
  let mockPluginCatalog: { getPlugins: jest.Mock };
  let mockCloudClient: { execute: jest.Mock };
  let mockAssembler: { prepare: jest.Mock };
  let mockUserContextRequest: { capture: jest.Mock };

  beforeEach(async () => {
    mockAiRouter = { call: jest.fn().mockResolvedValue('AI result text') };
    mockAppLaunch = {
      launch: jest.fn().mockResolvedValue(undefined),
      openUrl: jest.fn().mockResolvedValue(undefined),
    };
    mockKeystroke = { execute: jest.fn().mockResolvedValue(undefined), typeKey: jest.fn() };
    mockLicenseService = {
      creditsRemaining: jest.fn().mockReturnValue(10),
      decrementCredit: jest.fn(),
    };
    mockPackRegistry = {
      getById: jest.fn().mockReturnValue(undefined),
      getPacks: jest.fn().mockReturnValue([]),
    };
    mockIntegrationRouter = { dispatch: jest.fn().mockResolvedValue({ success: true }) };
    mockPluginCatalog = { getPlugins: jest.fn().mockReturnValue([]) };
    mockCloudClient = { execute: jest.fn().mockResolvedValue({ success: true }) };
    mockAssembler = { prepare: jest.fn().mockImplementation((...args) => ({
      prompt: args[6].prompt, context: 'some text', assertCurrent: jest.fn(),
    })) };
    mockUserContextRequest = { capture: jest.fn().mockResolvedValue({ text: 'intent', modality: 'text' }) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        CommandService,
        ClipboardService,
        RunHistoryService,
        { provide: AiRouterService,     useValue: mockAiRouter },
        { provide: AppLaunchService,    useValue: mockAppLaunch },
        { provide: KeystrokeService,    useValue: mockKeystroke },
        { provide: LicenseService,      useValue: mockLicenseService },
        { provide: PackRegistryService, useValue: mockPackRegistry },
        { provide: IntegrationRouterService, useValue: mockIntegrationRouter },
        { provide: PluginCatalogService, useValue: mockPluginCatalog },
        { provide: CloudIntegrationClientService, useValue: mockCloudClient },
        { provide: ShellRunnerService,   useValue: { run: jest.fn().mockResolvedValue({ success: true, stdout: '', stderr: '' }) } },
        { provide: ContextAssemblerService, useValue: mockAssembler },
        { provide: UserContextRequestService, useValue: mockUserContextRequest },
      ],
    }).compile();

    commandService   = moduleRef.get(CommandService);
    history = moduleRef.get(RunHistoryService);
    clipboardService = moduleRef.get(ClipboardService);
  });

  it('sends remote typing without recording keys in shared history', async () => {
    const result = await commandService.execute({ kind: 'KEYSTROKE', keys: ['A'] }, client, 'keyboard-key');
    expect(result.success).toBe(true);
    expect(mockKeystroke.typeKey).toHaveBeenCalledWith('A');
    expect(history.getAll()).toEqual([]);
  });

  it('executes CLIPBOARD_WRITE and updates the clipboard', async () => {
    const result = await commandService.execute({
      kind: 'CLIPBOARD_WRITE',
      text: 'hello world',
    }, client);
    expect(result.success).toBe(true);
    expect(await clipboardService.read()).toBe('hello world');
  });

  it('executes AI_CLIPBOARD in clipboard mode — writes AI result to clipboard', async () => {
    await clipboardService.write('original text');
    const result = await commandService.execute({
      kind: 'AI_CLIPBOARD',
      prompt: 'Summarize this',
      outputMode: 'clipboard',
    }, client);
    expect(result.success).toBe(true);
    expect(mockAssembler.prepare.mock.calls[0][0]).toEqual([
      expect.objectContaining({ provider: 'clipboard', required: true }),
    ]);
    expect(mockAiRouter.call).toHaveBeenCalledWith('Summarize this', 'some text', expect.any(Function));
    expect(history.getAll()).toEqual([]);
    expect(await clipboardService.read()).toBe('AI result text');
  });

  it('blocks denied AI in a legacy workflow without reading directly, charging or stopping local controls', async () => {
    const directRead = jest.spyOn(clipboardService, 'read');
    mockAssembler.prepare.mockRejectedValue(new ContextAssemblyError('Denied'));
    const action = { kind: 'AI_CLIPBOARD', prompt: 'synthetic-private', outputMode: 'viewer' };
    const result = await commandService.execute({
      kind: 'WORKFLOW', stopOnError: true,
      steps: [{ id: 'step', label: 'legacy', delayBefore: 0, action: action as never }],
    }, client);
    expect(result.success).toBe(false);
    expect(mockAssembler.prepare).toHaveBeenCalled();
    expect(directRead).not.toHaveBeenCalled();
    expect(mockAiRouter.call).not.toHaveBeenCalled();
    expect(mockLicenseService.decrementCredit).not.toHaveBeenCalled();
    expect(history.getAll()).toEqual([]);
    expect(await commandService.execute({ kind: 'KEYSTROKE', keys: ['a'] }, client)).toEqual({ success: true });
  });

  it('executes AI_CLIPBOARD in autopaste mode — writes result to clipboard', async () => {
    await clipboardService.write('some text');
    const result = await commandService.execute({
      kind: 'AI_CLIPBOARD',
      prompt: 'Fix grammar',
      outputMode: 'autopaste',
    }, client);
    expect(result.success).toBe(true);
    expect(await clipboardService.read()).toBe('AI result text');
  });

  it('executes AI_CLIPBOARD in viewer mode — returns output without touching clipboard', async () => {
    await clipboardService.write('my text');
    const result = await commandService.execute({
      kind: 'AI_CLIPBOARD',
      prompt: 'Explain this',
      outputMode: 'viewer',
    }, client);
    expect(result.success).toBe(true);
    expect(result.output).toBe('AI result text');
    expect(await clipboardService.read()).toBe('my text');
  });

  it('executes KEYSTROKE — delegates to KeystrokeService', async () => {
    const result = await commandService.execute({ kind: 'KEYSTROKE', keys: ['ctrl', 'c'] }, client);
    expect(result.success).toBe(true);
    expect(mockKeystroke.execute).toHaveBeenCalledWith(['ctrl', 'c']);
  });

  it('returns error when KeystrokeService throws (unknown key)', async () => {
    mockKeystroke.execute.mockRejectedValueOnce(new Error('Unknown key: "xyz"'));
    const result = await commandService.execute({ kind: 'KEYSTROKE', keys: ['ctrl', 'xyz'] }, client);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Unknown key/);
  });

  it('toggles SPAM_KEY by button id and stops the repeat timer', async () => {
    jest.useFakeTimers();
    try {
      const start = await commandService.execute(
        { kind: 'SPAM_KEY', key: 'space', intervalMs: 50 },
        client,
        'tile-spam',
      );
      expect(start.success).toBe(true);
      expect(mockKeystroke.execute).toHaveBeenCalledWith(['space']);

      await jest.advanceTimersByTimeAsync(50);
      expect(mockKeystroke.execute).toHaveBeenCalledTimes(2);

      const stop = await commandService.execute(
        { kind: 'SPAM_KEY', key: 'space', intervalMs: 50 },
        client,
        'tile-spam',
      );
      expect(stop.success).toBe(true);

      await jest.advanceTimersByTimeAsync(150);
      expect(mockKeystroke.execute).toHaveBeenCalledTimes(2);
    } finally {
      commandService.stopAllSpam();
      jest.useRealTimers();
    }
  });

  it('executes APP_LAUNCH — calls appLaunch.launch with appId', async () => {
    const result = await commandService.execute({ kind: 'APP_LAUNCH', appId: 'spotify' }, client);
    expect(result.success).toBe(true);
    expect(mockAppLaunch.launch).toHaveBeenCalledWith('spotify');
  });

  it('executes URL_OPEN — calls appLaunch.openUrl with url', async () => {
    const result = await commandService.execute({ kind: 'URL_OPEN', url: 'https://example.com' }, client);
    expect(result.success).toBe(true);
    expect(mockAppLaunch.openUrl).toHaveBeenCalledWith('https://example.com');
  });

  it('returns error when APP_LAUNCH throws', async () => {
    mockAppLaunch.launch.mockRejectedValueOnce(new Error('Unknown app: badapp'));
    const result = await commandService.execute({ kind: 'APP_LAUNCH', appId: 'badapp' }, client);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Unknown app/);
  });

  it('executes EXEC action via shell.openPath', async () => {
    const result = await commandService.execute({ kind: 'EXEC', exePath: 'C:\\Games\\Game.exe' }, client);
    expect(result.success).toBe(true);
    expect(shell.openPath).toHaveBeenCalledWith('C:\\Games\\Game.exe');
  });

  it('returns failure when shell.openPath returns error string for EXEC', async () => {
    (shell.openPath as jest.Mock).mockResolvedValue('No such file');
    const result = await commandService.execute({ kind: 'EXEC', exePath: 'C:\\Bad\\game.exe' }, client);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Failed to launch/);
  });

  it('returns quotaExceeded when AI_CLIPBOARD is called with 0 credits', async () => {
    mockLicenseService.creditsRemaining.mockReturnValue(0);
    const result = await commandService.execute({
      kind: 'AI_CLIPBOARD',
      prompt: 'Summarize this',
      outputMode: 'clipboard',
    }, client);
    expect(result.success).toBe(false);
    expect(result.quotaExceeded).toBe(true);
    expect(mockAiRouter.call).not.toHaveBeenCalled();
  });

  it('calls AI when credits are available (1+)', async () => {
    mockLicenseService.creditsRemaining.mockReturnValue(1);
    await clipboardService.write('some text');
    const result = await commandService.execute({
      kind: 'AI_CLIPBOARD',
      prompt: 'Fix grammar',
      outputMode: 'clipboard',
    }, client);
    expect(result.success).toBe(true);
    expect(mockAiRouter.call).toHaveBeenCalled();
  });

  describe('toolId resolution', () => {
    async function buildWithRegistry(tool: object | undefined) {
      mockPackRegistry = {
        getById: jest.fn().mockReturnValue(tool),
        getPacks: jest.fn().mockReturnValue([]),
      };
      const moduleRef = await Test.createTestingModule({
        providers: [
          CommandService,
          ClipboardService,
          RunHistoryService,
          { provide: AiRouterService,     useValue: mockAiRouter },
          { provide: AppLaunchService,    useValue: mockAppLaunch },
          { provide: KeystrokeService,    useValue: mockKeystroke },
          { provide: LicenseService,      useValue: mockLicenseService },
          { provide: PackRegistryService, useValue: mockPackRegistry },
          { provide: IntegrationRouterService, useValue: mockIntegrationRouter },
          { provide: PluginCatalogService, useValue: mockPluginCatalog },
          { provide: CloudIntegrationClientService, useValue: mockCloudClient },
          { provide: ShellRunnerService,   useValue: { run: jest.fn().mockResolvedValue({ success: true, stdout: '', stderr: '' }) } },
          { provide: ContextAssemblerService, useValue: mockAssembler },
          { provide: UserContextRequestService, useValue: mockUserContextRequest },
        ],
      }).compile();
      clipboardService = moduleRef.get(ClipboardService);
      return moduleRef.get(CommandService);
    }

    it('resolves prompt and outputMode from registry when toolId is present', async () => {
      const registryTool = { kind: 'ai' as const, prompt: 'Registry prompt', outputMode: 'viewer' as const };
      const svc = await buildWithRegistry(registryTool);
      await clipboardService.write('some text');
      const result = await svc.execute({
        kind: 'AI_CLIPBOARD',
        prompt: '',
        outputMode: 'clipboard',
        toolId: 'tool-uuid-1',
      }, client);
      expect(result.success).toBe(true);
      expect(mockAiRouter.call).toHaveBeenCalledWith('Registry prompt', 'some text', expect.any(Function));
      expect(result.output).toBe('AI result text');
    });

    it('falls back to inline prompt when toolId is absent', async () => {
      const svc = await buildWithRegistry(undefined);
      await clipboardService.write('some text');
      await svc.execute({
        kind: 'AI_CLIPBOARD',
        prompt: 'Inline prompt',
        outputMode: 'clipboard',
      }, client);
      expect(mockAiRouter.call).toHaveBeenCalledWith('Inline prompt', 'some text', expect.any(Function));
    });
  });

  it('executes INTEGRATION_ACTION through the integration router with tool schema', async () => {
    const paramsSchema = { type: 'object', required: ['sceneName'] };
    mockPluginCatalog.getPlugins.mockReturnValue([
      { id: 'plugin-obs', tools: [{ id: 'tool-scene', paramsSchema, executionMode: 'agent' }] },
    ]);

    const result = await commandService.execute({
      kind: 'INTEGRATION_ACTION',
      pluginId: 'plugin-obs',
      toolId: 'tool-scene',
      actionId: 'obs.scene.switch',
      params: { sceneName: 'Gaming' },
    }, client);

    expect(result.success).toBe(true);
    expect(mockIntegrationRouter.dispatch).toHaveBeenCalledWith(
      'obs.scene.switch',
      { sceneName: 'Gaming' },
      paramsSchema,
    );
  });

  it('delegates cloud INTEGRATION_ACTION tools to the cloud client', async () => {
    mockPluginCatalog.getPlugins.mockReturnValue([
      { id: 'plugin-twitch', tools: [{ id: 'tool-clip', executionMode: 'cloud', paramsSchema: {} }] },
    ]);

    const result = await commandService.execute({
      kind: 'INTEGRATION_ACTION',
      pluginId: 'plugin-twitch',
      toolId: 'tool-clip',
      actionId: 'twitch.clip.create',
      params: { hasDelay: true },
    }, client);

    expect(result.success).toBe(true);
    expect(mockCloudClient.execute).toHaveBeenCalledWith({
      pluginId: 'plugin-twitch',
      toolId: 'tool-clip',
      actionId: 'twitch.clip.create',
      params: { hasDelay: true },
      confirmed: undefined,
    });
    expect(mockIntegrationRouter.dispatch).not.toHaveBeenCalled();
  });

  describe('AI_CLIPBOARD assembler paths', () => {
    it('returns { success: false, error } when ContextAssemblyError is thrown', async () => {
      mockPackRegistry.getById.mockReturnValue({
        kind: 'ai',
        id: 'tool-1',
        packId: 'pack-1',
        label: 'Test Tool',
        prompt: 'analyze this',
        outputMode: 'clipboard',
        icon: '',
        order: 0,
        phase: 0,
        contextRequirements: [{ provider: 'git', required: true, reason: 'needs git' }],
      });
      mockAssembler.prepare.mockRejectedValue(new ContextAssemblyError('Git required but unavailable: not a git repo'));

      const result = await commandService.execute(
        { kind: 'AI_CLIPBOARD', prompt: '', outputMode: 'clipboard', toolId: 'tool-1' },
        client,
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Git required but unavailable: not a git repo');
    });

    it('calls assembler with contextRequirements and uses result as AI context', async () => {
      mockPackRegistry.getById.mockReturnValue({
        kind: 'ai',
        id: 'tool-1',
        packId: 'pack-1',
        label: 'Repo Explainer',
        prompt: 'what does this repo do?',
        outputMode: 'viewer',
        icon: '',
        order: 0,
        phase: 0,
        contextRequirements: [{ provider: 'project_files', required: true, reason: 'needs files' }],
      });
      mockAssembler.prepare.mockResolvedValue({
        prompt: 'what does this repo do?', context: '### Project Files\nREADME: hello world', assertCurrent: jest.fn(),
      });

      const result = await commandService.execute(
        { kind: 'AI_CLIPBOARD', prompt: '', outputMode: 'viewer', toolId: 'tool-1' },
        client,
      );

      expect(mockAssembler.prepare).toHaveBeenCalledWith(
        [{ provider: 'project_files', required: true, reason: 'needs files' }],
        client,
        'pack-1',
        'tool-1',
        undefined,
        undefined,
        expect.objectContaining({ prompt: 'what does this repo do?' }),
      );
      expect(mockAiRouter.call).toHaveBeenCalledWith(
        'what does this repo do?',
        '### Project Files\nREADME: hello world',
        expect.any(Function),
      );
      expect(result.success).toBe(true);
    });
  });
});
