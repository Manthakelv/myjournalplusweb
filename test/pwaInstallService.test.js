import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getGlobalPwaInstallStats,
  getUserPwaInstallStats,
  registerPwaInstall,
  resetPwaInstallStoreForTests
} from '../myjournalplus-backend/src/services/pwaInstallService.js';

test.beforeEach(() => {
  resetPwaInstallStoreForTests();
});

test('counts new installs per device and user', () => {
  const first = registerPwaInstall({ uid: 'u1', deviceId: 'd1', installed: true });
  assert.equal(first.newInstall, true);
  assert.equal(first.totalInstallEvents, 1);
  assert.equal(first.totalInstalledDevices, 1);

  const duplicate = registerPwaInstall({ uid: 'u1', deviceId: 'd1', installed: true });
  assert.equal(duplicate.newInstall, false);
  assert.equal(duplicate.totalInstallEvents, 1);
  assert.equal(duplicate.totalInstalledDevices, 1);

  const secondDevice = registerPwaInstall({ uid: 'u1', deviceId: 'd2', installed: true });
  assert.equal(secondDevice.newInstall, true);
  assert.equal(secondDevice.totalInstallEvents, 2);
  assert.equal(secondDevice.totalInstalledDevices, 2);
});

test('aggregates global install counts', () => {
  registerPwaInstall({ uid: 'u1', deviceId: 'd1', installed: true });
  registerPwaInstall({ uid: 'u2', deviceId: 'd2', installed: true });

  const global = getGlobalPwaInstallStats();
  assert.deepEqual(global, {
    totalUsersTracked: 2,
    totalInstallEvents: 2,
    totalInstalledDevices: 2
  });

  const u1 = getUserPwaInstallStats('u1');
  assert.equal(u1.totalInstallEvents, 1);
  assert.equal(u1.totalInstalledDevices, 1);
});
