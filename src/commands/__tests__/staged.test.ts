import { clearJobs } from '../jobs';
import { clearStaged, commitStaged, discardStaged, getStaged, stage, stagedFor, unstage, type StagedItem } from '../staged';

const item = (key: string, device: string, over: Partial<StagedItem> = {}): StagedItem => ({ key, device, value: 1, original: 0, run: async () => 'ok', ...over });

beforeEach(() => clearStaged());

describe('staged changes', () => {
  it('holds a change and replaces the one for the same setting', () => {
    stage(item('d1:set_fall', 'd1', { value: { on: false } }));
    stage(item('d1:set_fall', 'd1', { value: { on: true, sens: 7 } }));
    expect(stagedFor('d1')).toHaveLength(1);
    expect(getStaged('d1:set_fall')?.value).toEqual({ on: true, sens: 7 });
  });

  it('drops the change again when it is set back to what the device has', () => {
    stage(item('d1:set_fall', 'd1', { value: { on: false }, original: { on: true } }));
    expect(stagedFor('d1')).toHaveLength(1);
    stage(item('d1:set_fall', 'd1', { value: { on: true }, original: { on: true } }));
    expect(stagedFor('d1')).toHaveLength(0);
  });

  it('discards one device without touching another', () => {
    stage(item('d1:a', 'd1'));
    stage(item('d2:a', 'd2'));
    discardStaged('d1');
    expect(stagedFor('d1')).toHaveLength(0);
    expect(stagedFor('d2')).toHaveLength(1);
    unstage('d2:a');
    expect(stagedFor('d2')).toHaveLength(0);
  });

  it('sends what is staged one after another and clears what went through', async () => {
    const order: string[] = [];
    stage(item('d1:a', 'd1', { run: async () => { order.push('a'); return 'ok'; } }));
    stage(item('d1:b', 'd1', { run: async () => { order.push('b'); return 'queued'; } }));
    stage(item('d2:a', 'd2', { run: async () => { order.push('other device'); return 'ok'; } }));
    expect(await commitStaged('d1')).toMatchObject({ sent: 2, failed: 0 });
    expect(order).toEqual(['a', 'b']);
    expect(stagedFor('d1')).toHaveLength(0);
    expect(stagedFor('d2')).toHaveLength(1);
  });

  it('keeps a change that could not be sent, and counts it', async () => {
    stage(item('d1:a', 'd1'));
    stage(item('d1:b', 'd1', { run: async () => { throw new Error('offline'); } }));
    expect(await commitStaged('d1')).toMatchObject({ sent: 1, failed: 1 });
    expect(stagedFor('d1').map(i => i.key)).toEqual(['d1:b']);
  });

  it('is emptied on sign-out', () => {
    stage(item('d1:a', 'd1'));
    clearJobs();
    expect(stagedFor('d1')).toHaveLength(0);
  });
});

describe('commitStaged overlap', () => {
  it('sends a setting once when Lưu is pressed twice', async () => {
    let calls = 0;
    let release!: () => void;
    stage(item('d1:a', 'd1', { run: () => { calls++; return new Promise<string>(resolve => { release = () => resolve('ok'); }); } }));
    const first = commitStaged('d1');
    const second = commitStaged('d1');
    release();
    expect(await Promise.all([first, second])).toMatchObject([{ sent: 1, failed: 0 }, { sent: 1, failed: 0 }]);
    expect(calls).toBe(1);
  });

  it('stops sending what was discarded while a commit was running', async () => {
    const sent: string[] = [];
    let release!: () => void;
    stage(item('d1:a', 'd1', { run: () => new Promise<string>(resolve => { release = () => { sent.push('a'); resolve('ok'); }; }) }));
    stage(item('d1:b', 'd1', { run: async () => { sent.push('b'); return 'ok'; } }));
    const done = commitStaged('d1');
    discardStaged('d1');
    release();
    await done;
    expect(sent).toEqual(['a']);
  });

  it('sends a newly staged change for the same key after a discard while the old send is still finishing', async () => {
    const sent: string[] = [];
    let releaseFirst!: () => void;
    stage(item('d1:a', 'd1', { value: 1, run: () => new Promise<string>(resolve => { releaseFirst = () => { sent.push('v1'); resolve('ok'); }; }) }));
    const firstCommit = commitStaged('d1');
    discardStaged('d1');

    // Stage a new change for the same setting key before the discarded send settles.
    stage(item('d1:a', 'd1', { value: 2, run: async () => { sent.push('v2'); return 'ok'; } }));
    const secondResult = await commitStaged('d1');
    expect(secondResult).toMatchObject({ sent: 1, failed: 0 });
    expect(sent).toEqual(['v2']);
    expect(stagedFor('d1')).toHaveLength(0);

    releaseFirst();
    await firstCommit;
  });

  describe('what the server could not confirm', () => {
    const asked = (key: string, run: StagedItem['run'], over: Partial<StagedItem> = {}) =>
      item(key, 'd1', { command: 'set_fall', args: { on: true, sens: 5, call: false }, run, ...over });

    it('lists a change that is queued on the server, or not confirmed, so it can be sent over Bluetooth', async () => {
      stage(asked('d1:a', async () => 'queued'));
      stage(asked('d1:b', async () => 'wait'));
      stage(asked('d1:c', async () => 'ok'));
      const r = await commitStaged('d1');
      expect(r.sent).toBe(3);
      expect(r.unconfirmed.map(i => i.key)).toEqual(['d1:a', 'd1:b']);
      expect(r.queued).toBe(true);
    });

    it('lists a change for a device that is offline, and keeps it staged', async () => {
      const offline = Object.assign(new Error('watch offline'), { name: 'WatchOfflineError' });
      stage(asked('d1:a', async () => { throw offline; }));
      const r = await commitStaged('d1');
      expect(r).toMatchObject({ sent: 0, failed: 1, queued: false });
      expect(r.unconfirmed.map(i => i.key)).toEqual(['d1:a']);
      expect(stagedFor('d1')).toHaveLength(1);
    });

    it('does not offer Bluetooth when the device refused the change, or the setting has no Bluetooth form', async () => {
      const refused = Object.assign(new Error('refused 22'), { name: 'DeviceRefusedError' });
      stage(asked('d1:a', async () => { throw refused; }));
      stage(item('d1:b', 'd1', { run: async () => 'queued' }));
      const r = await commitStaged('d1');
      expect(r.unconfirmed).toEqual([]);
    });
  });
});
