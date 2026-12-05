export function createSseHub({ maxClients = Infinity, heartbeatMs = 25000 } = {}) {
  const clients = new Set();

  const MAX_BUFFERED_BYTES = 64 * 1024;

  function safeWrite(res, data) {
    if (res.writableEnded || res.destroyed || res.writableLength > MAX_BUFFERED_BYTES) {
      clients.delete(res);
      try {
        if (!res.writableEnded) res.destroy();
      } catch {
        // ignore
      }
      return false;
    }
    try {
      res.write(data);
      return true;
    } catch {
      clients.delete(res);
      return false;
    }
  }

  function addClient(res) {
    if (Number.isFinite(maxClients) && clients.size >= maxClients) {
      const oldest = clients.values().next().value;
      if (oldest) {
        clients.delete(oldest);
        try {
          oldest.end();
        } catch {
          // ignore closed stream
        }
      }
    }

    clients.add(res);

    const timer = setInterval(() => {
      if (!safeWrite(res, ': keepalive\n\n')) {
        clearInterval(timer);
      }
    }, heartbeatMs);

    if (typeof timer.unref === 'function') {
      timer.unref();
    }

    const cleanup = () => {
      clearInterval(timer);
      clients.delete(res);
    };
    res.on('close', cleanup);
    res.on('error', cleanup);
  }

  function broadcast(eventName, payload = {}) {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of clients) {
      safeWrite(res, frame);
    }
  }

  function closeAll() {
    for (const res of clients) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    clients.clear();
  }

  return {
    addClient,
    broadcast,
    closeAll,
    clientCount: () => clients.size,
  };
}
