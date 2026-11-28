// Connection state is sampled on each call, so the probe period must stay well under `graceMs`.
export const createLiveness = (isConnected: () => boolean, graceMs: number, now = Date.now) => {
  let lastConnected = now();
  return () => {
    if (isConnected()) {
      lastConnected = now();
    }
    return now() - lastConnected <= graceMs;
  };
};
