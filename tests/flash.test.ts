import { describe, expect, it, vi } from 'vitest';
import { flashMode, grabWithFlash, type FlashMode } from '../src/flash';

function fake(o: { torch?: boolean; luma?: number; grabFails?: boolean; torchFails?: boolean } = {}) {
  const log: string[] = [];
  const cam = {
    torch: o.torch ?? true,
    setTorch: async (on: boolean) => { log.push(on ? 'on' : 'off'); if (on && o.torchFails) throw new Error('no'); },
    luma: async () => o.luma ?? 128,
    grab: async () => { log.push('grab'); if (o.grabFails) throw new Error('boom'); return new Blob(); },
  };
  const failed = vi.fn();
  return { log, failed, shoot: (m: FlashMode) => grabWithFlash(cam, m, { shutter: () => {}, failed, settle: 0 }) };
}

describe('flash', () => {
  it('forzado: enciende, captura y apaga', async () => { const f = fake(); await f.shoot('on'); expect(f.log).toEqual(['on', 'grab', 'off']); });
  it('apaga aunque la captura falle', async () => { const f = fake({ grabFails: true }); await expect(f.shoot('on')).rejects.toThrow('boom'); expect(f.log).toEqual(['on', 'grab', 'off']); });
  it('avisa si no enciende y hace la foto', async () => { const f = fake({ torchFails: true }); await f.shoot('on'); expect(f.failed).toHaveBeenCalled(); expect(f.log).toContain('grab'); });
  it('auto: sólo con poca luz', async () => {
    const dark = fake({ luma: 20 }), bright = fake({ luma: 180 });
    await dark.shoot('auto'); await bright.shoot('auto');
    expect(dark.log).toEqual(['on', 'grab', 'off']); expect(bright.log).toEqual(['grab']);
  });
  it('apagado o sin linterna: no la toca', async () => {
    const a = fake(), b = fake({ torch: false });
    await a.shoot('off'); await b.shoot('on');
    expect(a.log).toEqual(['grab']); expect(b.log).toEqual(['grab']);
  });
  it('preferencia desconocida = apagado', () => { expect(flashMode(null)).toBe('off'); expect(flashMode('x')).toBe('off'); expect(flashMode('auto')).toBe('auto'); });
});
