import { getGlobalPwaInstallStats, getUserPwaInstallStats, registerPwaInstall } from '../services/pwaInstallService.js';

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

export async function handleDevicesRoutes(req, res, pathname) {
  if (req.method === 'POST' && pathname === '/api/devices/register') {
    try {
      const body = await readJsonBody(req);
      if (!body.uid || !body.deviceId || body.installed !== true) {
        sendJson(res, 400, {
          error: 'uid, deviceId and installed=true are required for PWA install registration'
        });
        return true;
      }

      const result = registerPwaInstall(body);
      sendJson(res, 200, result);
      return true;
    } catch (error) {
      sendJson(res, 400, { error: error.message });
      return true;
    }
  }

  if (req.method === 'GET' && pathname.startsWith('/api/devices/') && pathname.endsWith('/pwa-status')) {
    const uid = pathname.split('/')[3];
    if (!uid) {
      sendJson(res, 400, { error: 'uid is required' });
      return true;
    }

    try {
      sendJson(res, 200, getUserPwaInstallStats(uid));
      return true;
    } catch (error) {
      sendJson(res, 400, { error: error.message });
      return true;
    }
  }

  if (req.method === 'GET' && pathname === '/api/admin/analytics/pwa-installs') {
    sendJson(res, 200, getGlobalPwaInstallStats());
    return true;
  }

  return false;
}
