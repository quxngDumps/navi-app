import { DeviceRefusedError } from '@/commands/flows';
import type { Device } from '@/api/schemas';

import { BULK_OPTIONS, bulkEligible, classifyError, classifyOutcome, makeBulkContactOption, sendBulk, type BulkOption } from '../bulkSettings';

describe('bulk settings results', () => {
  it('sorts each device answer into applied, waiting or refused', () => {
    expect(classifyOutcome('ok')).toMatchObject({ state: 'applied' });
    expect(classifyOutcome('queued')).toMatchObject({ state: 'waiting', detail: 'offline' });
    expect(classifyOutcome('wait')).toMatchObject({ state: 'waiting', detail: 'wait' });
    expect(classifyError(new DeviceRefusedError(22))).toMatchObject({ state: 'refused', detail: 'refused' });
    expect(classifyError(new Error('boom'))).toMatchObject({ state: 'refused', detail: 'failed' });
  });

  it('reports every worker, keeps going after a failure and never throws', async () => {
    const option: BulkOption = {
      id: 'x',
      send: async (_api, id) => {
        if (id === 'b') throw new DeviceRefusedError(22);
        if (id === 'c') return 'queued';
        return 'ok';
      },
    };
    const seen: string[] = [];
    const all = await sendBulk({} as never, ['a', 'b', 'c', 'd'], option, id => seen.push(id), 2);
    expect(seen.sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(all.a!.state).toBe('applied');
    expect(all.b!.state).toBe('refused');
    expect(all.c!.state).toBe('waiting');
    expect(all.d!.state).toBe('applied');
  });

  it('offers only whole-value settings, with an Off choice for check-ins', () => {
    expect(BULK_OPTIONS.welfare.map(o => o.id)).toEqual(['off', '900', '1800', '3600', '7200', '14400', '28800']);
    expect(BULK_OPTIONS.location.map(o => o.id)).toEqual(['battery', 'balanced', 'precise']);
  });

  it('reaches EView workers but not room sensors', () => {
    const base = { id: '1' } as Device;
    expect(bulkEligible({ ...base, protocol: 'eview' } as Device)).toBe(true);
    expect(bulkEligible({ ...base, protocol: 'radar' } as Device)).toBe(false);
  });
});

describe('bulk send safety', () => {
  it('sends each worker once even when listed twice', async () => {
    const sent: string[] = [];
    const option: BulkOption = { id: 'x', send: async (_api, id) => { sent.push(id); return 'ok'; } };
    await sendBulk({} as never, ['a', 'a', 'b'], option, () => undefined);
    expect(sent.sort()).toEqual(['a', 'b']);
  });

  it('starts no further worker once aborted (the screen was left)', async () => {
    const sent: string[] = [];
    const controller = new AbortController();
    const option: BulkOption = { id: 'x', send: async (_api, id) => { sent.push(id); controller.abort(); return 'ok'; } };
    await sendBulk({} as never, ['a', 'b', 'c'], option, () => undefined, 1, controller.signal);
    expect(sent).toEqual(['a']);
  });

  it('sends set_contact with the chosen slot, number, call and sms flags', async () => {
    const command = jest.fn(async () => ({ sent: true, queued: false, content: '', collector: null, after_event: 1 }));
    const events = jest.fn(async () => [{ id: '2', ts: new Date().toISOString(), type: 'OTHER', cmd: 'set_contact', raw: JSON.stringify({ result: 0 }) }]);
    const settings = jest.fn()
      .mockResolvedValueOnce({
        protocol: 'eview',
        ts: '2026-11-01T00:00:00Z',
        online: true,
        settings: {},
        queue: [],
        queue_done: [],
      })
      .mockResolvedValue({
        protocol: 'eview',
        ts: '2026-11-01T00:00:05Z',
        online: true,
        settings: {},
        queue: [],
        queue_done: [],
      });
    const fakeClient = { command, events, settings } as unknown as Parameters<typeof makeBulkContactOption>[0] extends never ? never : Parameters<BulkOption['send']>[0];
    const opt = makeBulkContactOption({ slot: 2, number: '0912345678', call: true, sms: false });
    const res = await opt.send(fakeClient, '860000000000001');
    expect(res).toBe('ok');
    expect(command).toHaveBeenCalledWith('860000000000001', 'set_contact', { slot: 2, number: '0912345678', call: true, sms: false });
  });
});
