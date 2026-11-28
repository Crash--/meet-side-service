import { describe, expect, it } from 'vitest';
import { createLiveness } from '../../src/liveness.js';

describe('createLiveness', () => {
  it('fails once the client has been disconnected for longer than the grace', () => {
    let connected = true;
    let time = 0;
    const isAlive = createLiveness(
      () => connected,
      1000,
      () => time,
    );

    connected = false;
    time = 1000;
    expect(isAlive()).toBe(true);
    time = 1001;
    expect(isAlive()).toBe(false);

    connected = true;
    expect(isAlive()).toBe(true);
  });
});
