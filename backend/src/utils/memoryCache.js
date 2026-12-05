/**
 * Bounded LRU+TTL cache and in-flight promise coalescer.
 * Prevents unbounded memory growth and thundering-herd DB storms under 1,000+ concurrent users.
 */
export function createBoundedCache({ maxEntries = 5000, defaultTtlMs = 2000 } = {}) {
  const store = new Map();

  function get(key) {
    const entry = store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      store.delete(key);
      return undefined;
    }
    // Refresh LRU order
    store.delete(key);
    store.set(key, entry);
    return entry.value;
  }

  function set(key, value, ttlMs = defaultTtlMs) {
    if (ttlMs <= 0) return value;
    if (store.has(key)) {
      store.delete(key);
    }
    store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
    while (store.size > maxEntries) {
      const oldestKey = store.keys().next().value;
      store.delete(oldestKey);
    }
    return value;
  }

  function del(key) {
    store.delete(key);
  }

  function clear() {
    store.clear();
  }

  return {
    get,
    set,
    delete: del,
    clear,
    size: () => store.size,
  };
}

export function createInFlightCoalescer() {
  const pending = new Map();

  async function run(key, fn) {
    const existing = pending.get(key);
    if (existing) {
      return existing;
    }
    const promise = Promise.resolve().then(fn);
    pending.set(key, promise);
    try {
      return await promise;
    } finally {
      if (pending.get(key) === promise) {
        pending.delete(key);
      }
    }
  }

  return { run };
}

export function createAsyncSemaphore(maxConcurrency = 4) {
  let active = 0;
  const queue = [];

  async function run(fn) {
    if (active >= maxConcurrency) {
      await new Promise((resolve) => queue.push(resolve));
    }
    active += 1;
    try {
      return await fn();
    } finally {
      active -= 1;
      const next = queue.shift();
      if (next) next();
    }
  }

  return { run };
}
