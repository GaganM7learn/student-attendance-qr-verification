export function createSseHub({ maxClients = Infinity, heartbeatMs = 25000 } = {}) {
  const clients = new Set();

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
      if (res.writableEnded) {
        clearInterval(timer);
        clients.delete(res);
        return;
      }
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(timer);
        clients.delete(res);
      }
    }, heartbeatMs);

    if (typeof timer.unref === 'function') {
      timer.unref();
    }

    res.on('close', () => {
      clearInterval(timer);
      clients.delete(res);
    });
  }

  function broadcast(eventName, payload = {}) {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of clients) {
      if (res.writableEnded) {
        clients.delete(res);
        continue;
      }
      try {
        res.write(frame);
      } catch {
        clients.delete(res);
      }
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
