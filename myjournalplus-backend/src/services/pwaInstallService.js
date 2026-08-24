const userInstalls = new Map();

function getOrCreateUserRecord(uid) {
  if (!uid) {
    throw new Error('uid is required');
  }

  if (!userInstalls.has(uid)) {
    userInstalls.set(uid, {
      devices: new Map(),
      installEvents: 0
    });
  }

  return userInstalls.get(uid);
}

export function registerPwaInstall({ uid, deviceId, platform = 'unknown', browser = 'unknown', installedAt = new Date().toISOString() }) {
  if (!deviceId) {
    throw new Error('deviceId is required');
  }

  const record = getOrCreateUserRecord(uid);
  const existing = record.devices.get(deviceId);
  const isNewDeviceInstall = !existing || existing.installed !== true;

  if (isNewDeviceInstall) {
    record.installEvents += 1;
  }

  record.devices.set(deviceId, {
    deviceId,
    platform,
    browser,
    installed: true,
    installedAt,
    updatedAt: new Date().toISOString()
  });

  return {
    uid,
    deviceId,
    newInstall: isNewDeviceInstall,
    totalInstallEvents: record.installEvents,
    totalInstalledDevices: Array.from(record.devices.values()).filter((device) => device.installed).length
  };
}

export function getUserPwaInstallStats(uid) {
  const record = getOrCreateUserRecord(uid);

  return {
    uid,
    totalInstallEvents: record.installEvents,
    totalInstalledDevices: Array.from(record.devices.values()).filter((device) => device.installed).length,
    devices: Array.from(record.devices.values())
  };
}

export function getGlobalPwaInstallStats() {
  let totalInstallEvents = 0;
  let totalInstalledDevices = 0;

  for (const record of userInstalls.values()) {
    totalInstallEvents += record.installEvents;
    totalInstalledDevices += Array.from(record.devices.values()).filter((device) => device.installed).length;
  }

  return {
    totalUsersTracked: userInstalls.size,
    totalInstallEvents,
    totalInstalledDevices
  };
}

export function resetPwaInstallStoreForTests() {
  userInstalls.clear();
}
