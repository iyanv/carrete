import { describe, expect, it } from 'vitest';
import { saveRotation } from '../src/camera';

describe('orientación guardada (como en un carrete)', () => {
  it('vertical: sin girar', () => expect(saveRotation(3024, 4032, true, 0, 0)).toBe(0));
  it('tumbado con la página girada: vuelve a coordenadas de la cámara', () => {
    expect(saveRotation(4032, 3024, false, -90, 90)).toBe(90);
    expect(saveRotation(4032, 3024, false, 90, 270)).toBe(-90);
  });
  it('flujo apaisado en pantalla vertical: se endereza', () => expect(saveRotation(4032, 3024, true, 0, 0)).toBe(90));
  it('escritorio: tal cual', () => expect(saveRotation(1280, 720, false, 0, 0)).toBe(0));
});
