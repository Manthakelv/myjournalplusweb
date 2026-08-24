import { createServer } from 'node:http';
import { handleDevicesRoutes } from './routes/devices.js';

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'GET' && url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  const handled = await handleDevicesRoutes(req, res, url.pathname);
  if (handled) {
    return;
  }

  res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

const PORT = Number(process.env.PORT || 3000);

if (process.env.NODE_ENV !== 'test') {
  server.listen(PORT, () => {
    console.log(`MyJournal+ backend listening on port ${PORT}`);
  });
}

export { server };
