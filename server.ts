import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import type {
  DashboardSummary,
  DayOfWeek,
  Farm,
  IrrigationHistoryLog,
  IrrigationProgram,
  IrrigationZone,
  SensorReading,
  WeatherData,
  WorkspacePayload,
} from './src/types/smartfarm.ts';
import {
  createNotification,
  enqueueValidatedCommand,
  evaluateDeterministicIrrigation,
  evaluateSafetyChecks,
  generateEsp32FirmwareSnippet,
} from './server/irrigationEngine.ts';
import {
  defaultPreferences,
  generateDeviceSecret,
  generateId,
  hashDeviceToken,
  hashPassword,
  store,
  toPublicDevice,
  toPublicUser,
  verifyDeviceToken,
  verifyPassword,
  type StoredDevice,
  type StoredUser,
} from './server/store.ts';

dotenv.config();

interface AuthedRequest extends Request {
  user?: StoredUser;
  token?: string;
}

interface DeviceRequest extends Request {
  device?: StoredDevice;
}

// In-memory session store mapping Bearer token -> userId (never stored in browser localStorage)
const activeSessions = new Map<string, { userId: string; expiresAt: number }>();
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

// Weather cache (10 minutes per rounded lat/lng)
const weatherCache = new Map<string, { data: WeatherData; expiresAt: number }>();

function issueSessionToken(userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, { userId, expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

function parseFiniteNumber(val: unknown, min: number, max: number): number | null {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

function sanitizeString(val: unknown, maxLength = 120): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLength);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const session = activeSessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    activeSessions.delete(token);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  const user = store.db.users.find((u) => u.id === session.userId);
  if (!user) {
    activeSessions.delete(token);
    res.status(401).json({ error: 'Account not found' });
    return;
  }
  req.user = user;
  req.token = token;
  next();
}
const DEVICE_ONLINE_TTL_MS = 60_000;

function isDeviceOnline(lastSeen: string | null | undefined): boolean {
  if (!lastSeen) return false;
  const ageMs = Date.now() - new Date(lastSeen).getTime();
  return Number.isFinite(ageMs) && ageMs >= 0 && ageMs <= DEVICE_ONLINE_TTL_MS;
}
function requireDeviceAuth(req: DeviceRequest, res: Response, next: NextFunction): void {
  const deviceUid = sanitizeString(req.headers['x-device-id'], 64);
  const deviceToken = sanitizeString(req.headers['x-device-token'], 128);
  if (!deviceUid || !deviceToken) {
    res.status(401).json({ error: 'Missing X-Device-Id or X-Device-Token headers' });
    return;
  }
  const device = store.db.devices.find((d) => d.deviceUid === deviceUid);
  if (!device || !verifyDeviceToken(deviceToken, device.deviceTokenHash)) {
    res.status(401).json({ error: 'Invalid device credentials' });
    return;
  }
  req.device = device;
  next();
}

function computeWorkspace(user: StoredUser): WorkspacePayload {
  const farms = store.db.farms.filter((f) => f.userId === user.id);
  const devices = store.db.devices
    .filter((d) => d.userId === user.id)
    .map(toPublicDevice);
  const programs = store.db.programs.filter((p) => p.userId === user.id);
  const readings = store.db.readings
    .filter((r) => r.userId === user.id)
    .slice(-400);
  const history = store.db.history
    .filter((h) => h.userId === user.id)
    .slice(0, 120);
  const notifications = store.db.notifications
    .filter((n) => n.userId === user.id)
    .slice(0, 100);
  const commands = store.db.commands
    .filter((c) => c.userId === user.id)
    .slice(0, 80);

  const totalZones = farms.reduce((sum, f) => sum + f.zones.length, 0);
  const connectedDevices = devices.filter((d) => d.online).length;
  const activePrograms = programs.filter((p) => p.status === 'active').length;
  const runningPumps = devices.filter((d) => d.pumpStatus === 'running').length;

  const latestReadings = devices
    .map((d) => d.latestReading)
    .filter((r): r is SensorReading => r !== null);

  const avg = (getter: (r: SensorReading) => number): number | null => {
    if (!latestReadings.length) return null;
    const sum = latestReadings.reduce((acc, r) => acc + getter(r), 0);
    return Number((sum / latestReadings.length).toFixed(1));
  };

  const lastSensorUpdate = latestReadings.length
    ? latestReadings
        .map((r) => r.timestamp)
        .sort()
        .slice(-1)[0]
    : null;

  const hasEmergency = devices.some((d) => d.emergencyStopped || d.pumpStatus === 'emergency_stopped');
  const hasFault = devices.some(
    (d) =>
      d.pumpStatus === 'fault' ||
      d.sensorHealth === 'disconnected' ||
      d.sensorHealth === 'dry_run_fault'
  );

  let irrigationStatus: DashboardSummary['irrigationStatus'] = 'Idle';
  if (hasEmergency) irrigationStatus = 'Emergency Stop';
  else if (hasFault) irrigationStatus = 'Attention Required';
  else if (runningPumps > 0 || activePrograms > 0) irrigationStatus = 'Active';

  const hasHardwareData = readings.some((r) => r.source === 'hardware') || devices.some((d) => d.source === 'hardware');
  const usingDemoData = user.isDemo || (!hasHardwareData && readings.some((r) => r.source === 'demo'));

  const summary: DashboardSummary = {
    totalFarms: farms.length,
    totalZones,
    connectedDevices,
    totalDevices: devices.length,
    activePrograms,
    avgSoilMoisture: avg((r) => r.soilMoisture),
    avgTemperature: avg((r) => r.temperature),
    avgHumidity: avg((r) => r.humidity),
    avgWaterTankLevel: avg((r) => r.waterTankLevel),
    runningPumps,
    lastSensorUpdate,
    irrigationStatus,
    unreadAlerts: notifications.filter((n) => !n.read).length,
    hasHardwareData,
    usingDemoData,
  };

  return {
    user: toPublicUser(user),
    summary,
    farms,
    devices,
    programs,
    readings,
    history,
    notifications,
    commands,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // =========================================================================
  // AUTHENTICATION ROUTES
  // =========================================================================

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const email = sanitizeString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const name = sanitizeString(req.body?.name, 80);
    const organization = sanitizeString(req.body?.organization, 120) || 'Independent Grower';

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }
    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }

    if (store.db.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const newUser: StoredUser = {
      id: generateId('usr'),
      email,
      name,
      organization,
      role: 'owner',
      isDemo: false,
      createdAt: new Date().toISOString(),
      preferences: defaultPreferences(false),
      passwordHash: hash,
      passwordSalt: salt,
    };

    store.db.users.push(newUser);
    store.save();

    const token = issueSessionToken(newUser.id);
    res.status(201).json({
      token,
      user: toPublicUser(newUser),
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const email = sanitizeString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const user = store.db.users.find((u) => u.email === email && !u.isDemo);
    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = issueSessionToken(user.id);
    res.json({
      token,
      user: toPublicUser(user),
    });
  });

  app.post('/api/auth/demo', (_req: Request, res: Response) => {
    const demoUser = store.ensureDemoWorkspace();
    const token = issueSessionToken(demoUser.id);
    res.json({
      token,
      user: toPublicUser(demoUser),
    });
  });

  app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
    const email = sanitizeString(req.body?.email, 160).toLowerCase();
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const user = store.db.users.find((u) => u.email === email && !u.isDemo);
    if (!user) {
      // Return consistent response without leaking account existence
      res.json({
        message: 'If an account matches that email, a verification code has been generated.',
      });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    user.resetCodeHash = hashDeviceToken(code);
    user.resetCodeExpiresAt = new Date(Date.now() + 1000 * 60 * 15).toISOString();
    store.save();

    res.json({
      message: 'Verification code generated (valid 15 minutes).',
      previewCode: process.env.NODE_ENV === 'production' ? undefined : code,
    });
  });

  app.post('/api/auth/reset-password', (req: Request, res: Response) => {
    const email = sanitizeString(req.body?.email, 160).toLowerCase();
    const code = sanitizeString(req.body?.code, 16);
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }

    const user = store.db.users.find((u) => u.email === email && !u.isDemo);
    if (
      !user ||
      !user.resetCodeHash ||
      !user.resetCodeExpiresAt ||
      new Date(user.resetCodeExpiresAt).getTime() < Date.now() ||
      !verifyDeviceToken(code, user.resetCodeHash)
    ) {
      res.status(400).json({ error: 'Invalid or expired reset verification code.' });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    user.resetCodeHash = null;
    user.resetCodeExpiresAt = null;
    store.save();

    res.json({ message: 'Password updated successfully. You may now sign in.' });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.token) {
      activeSessions.delete(req.token);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ user: toPublicUser(req.user!) });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const name = sanitizeString(req.body?.name, 80);
    const organization = sanitizeString(req.body?.organization, 120);
    if (name.length >= 2) user.name = name;
    if (organization.length >= 2) user.organization = organization;

    if (req.body?.preferences && typeof req.body.preferences === 'object') {
      const p = req.body.preferences;
      if (p.units === 'metric' || p.units === 'imperial') user.preferences.units = p.units;
      if (typeof p.alertLowMoisture === 'boolean') user.preferences.alertLowMoisture = p.alertLowMoisture;
      if (typeof p.alertTankLow === 'boolean') user.preferences.alertTankLow = p.alertTankLow;
      if (typeof p.alertDeviceOffline === 'boolean') user.preferences.alertDeviceOffline = p.alertDeviceOffline;
      if (typeof p.alertIrrigationEvents === 'boolean') user.preferences.alertIrrigationEvents = p.alertIrrigationEvents;
    }

    store.save();
    res.json({ user: toPublicUser(user) });
  });

  // =========================================================================
  // WORKSPACE SNAPSHOT
  // =========================================================================

  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json(computeWorkspace(req.user!));
  });

  // =========================================================================
  // FARM & IRRIGATION ZONE MANAGEMENT (User-isolated)
  // =========================================================================

  app.post('/api/farms', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const name = sanitizeString(req.body?.name, 100);
    const locationName = sanitizeString(req.body?.locationName, 140);
    const lat = parseFiniteNumber(req.body?.lat, -90, 90);
    const lng = parseFiniteNumber(req.body?.lng, -180, 180);
    const areaHectares = parseFiniteNumber(req.body?.areaHectares, 0.05, 100000);
    const cropType = sanitizeString(req.body?.cropType, 80);
    const soilType = sanitizeString(req.body?.soilType, 80);

    if (!name || !locationName || lat === null || lng === null || areaHectares === null || !cropType || !soilType) {
      res.status(400).json({ error: 'All farm fields including valid coordinates and area are required.' });
      return;
    }

    const farmId = generateId('farm');
    const initialZoneName = sanitizeString(req.body?.initialZoneName, 80) || 'Zone 1 — Primary Block';
    const initialZone: IrrigationZone = {
      id: generateId('zone'),
      farmId,
      name: initialZoneName,
      plotCode: `${name.slice(0, 2).toUpperCase()}-Z1`,
      areaHectares: Number(areaHectares.toFixed(2)),
      cropType,
      soilType,
      moistureMin: 32,
      moistureMax: 58,
      valveStatus: 'closed',
      lat: Number((lat + 0.0012).toFixed(6)),
      lng: Number((lng + 0.0012).toFixed(6)),
      radiusMeters: 200,
    };

    const farm: Farm = {
      id: farmId,
      userId: user.id,
      name,
      locationName,
      lat,
      lng,
      areaHectares,
      cropType,
      soilType,
      createdAt: new Date().toISOString(),
      zones: [initialZone],
    };

    store.db.farms.push(farm);
    store.save();
    res.status(201).json({ farm });
  });

  app.put('/api/farms/:farmId', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const farm = store.db.farms.find((f) => f.id === req.params.farmId && f.userId === user.id);
    if (!farm) {
      res.status(404).json({ error: 'Farm not found' });
      return;
    }

    const name = sanitizeString(req.body?.name, 100);
    const locationName = sanitizeString(req.body?.locationName, 140);
    const lat = parseFiniteNumber(req.body?.lat, -90, 90);
    const lng = parseFiniteNumber(req.body?.lng, -180, 180);
    const areaHectares = parseFiniteNumber(req.body?.areaHectares, 0.05, 100000);
    const cropType = sanitizeString(req.body?.cropType, 80);
    const soilType = sanitizeString(req.body?.soilType, 80);

    if (!name || !locationName || lat === null || lng === null || areaHectares === null || !cropType || !soilType) {
      res.status(400).json({ error: 'Invalid farm parameters.' });
      return;
    }

    farm.name = name;
    farm.locationName = locationName;
    farm.lat = lat;
    farm.lng = lng;
    farm.areaHectares = areaHectares;
    farm.cropType = cropType;
    farm.soilType = soilType;
    store.save();
    res.json({ farm });
  });

  app.delete('/api/farms/:farmId', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const idx = store.db.farms.findIndex((f) => f.id === req.params.farmId && f.userId === user.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Farm not found' });
      return;
    }
    const farmId = store.db.farms[idx].id;
    store.db.farms.splice(idx, 1);
    store.db.programs = store.db.programs.filter((p) => !(p.userId === user.id && p.farmId === farmId));
    store.db.devices = store.db.devices.filter((d) => !(d.userId === user.id && d.farmId === farmId));
    store.save();
    res.json({ ok: true });
  });

  app.post('/api/farms/:farmId/zones', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const farm = store.db.farms.find((f) => f.id === req.params.farmId && f.userId === user.id);
    if (!farm) {
      res.status(404).json({ error: 'Farm not found' });
      return;
    }

    const name = sanitizeString(req.body?.name, 80);
    const plotCode = sanitizeString(req.body?.plotCode, 20) || `Z-${farm.zones.length + 1}`;
    const areaHectares = parseFiniteNumber(req.body?.areaHectares, 0.05, 50000);
    const cropType = sanitizeString(req.body?.cropType, 80) || farm.cropType;
    const soilType = sanitizeString(req.body?.soilType, 80) || farm.soilType;
    const moistureMin = parseFiniteNumber(req.body?.moistureMin ?? 30, 5, 85);
    const moistureMax = parseFiniteNumber(req.body?.moistureMax ?? 60, 10, 95);
    const lat = parseFiniteNumber(req.body?.lat ?? farm.lat + (farm.zones.length + 1) * 0.0015, -90, 90);
    const lng = parseFiniteNumber(req.body?.lng ?? farm.lng + (farm.zones.length + 1) * 0.0015, -180, 180);

    if (!name || areaHectares === null || moistureMin === null || moistureMax === null || lat === null || lng === null) {
      res.status(400).json({ error: 'Invalid irrigation zone parameters.' });
      return;
    }
    if (moistureMin >= moistureMax) {
      res.status(400).json({ error: 'Minimum soil moisture must be lower than maximum target moisture.' });
      return;
    }

    const zone: IrrigationZone = {
      id: generateId('zone'),
      farmId: farm.id,
      name,
      plotCode,
      areaHectares,
      cropType,
      soilType,
      moistureMin,
      moistureMax,
      valveStatus: 'closed',
      lat,
      lng,
      radiusMeters: 180,
    };

    farm.zones.push(zone);
    store.save();
    res.status(201).json({ zone, farm });
  });

  app.delete('/api/farms/:farmId/zones/:zoneId', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const farm = store.db.farms.find((f) => f.id === req.params.farmId && f.userId === user.id);
    if (!farm) {
      res.status(404).json({ error: 'Farm not found' });
      return;
    }
    farm.zones = farm.zones.filter((z) => z.id !== req.params.zoneId);
    store.db.programs = store.db.programs.filter(
      (p) => !(p.userId === user.id && p.zoneId === req.params.zoneId)
    );
    store.save();
    res.json({ ok: true, farm });
  });

  // =========================================================================
  // ESP32 DEVICE MANAGEMENT (User-isolated + Cryptographic Token Provisioning)
  // =========================================================================

  app.post('/api/devices', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const deviceUid = sanitizeString(req.body?.deviceUid, 48).toUpperCase();
    const name = sanitizeString(req.body?.name, 100);
    const farmId = sanitizeString(req.body?.farmId, 64);
    const zoneIds: string[] = Array.isArray(req.body?.zoneIds)
      ? req.body.zoneIds.filter((id: unknown): id is string => typeof id === 'string').slice(0, 16)
      : [];
    const maxRuntimeMinutes = parseFiniteNumber(req.body?.maxRuntimeMinutes ?? 90, 5, 360);
    const minTankLevelPct = parseFiniteNumber(req.body?.minTankLevelPct ?? 15, 5, 60);
    const dryRunProtected = Boolean(req.body?.dryRunProtected ?? true);

    if (!deviceUid || deviceUid.length < 4 || !/^[A-Z0-9_-]+$/.test(deviceUid)) {
      res.status(400).json({ error: 'Device ID must be 4–48 alphanumeric, dash, or underscore characters.' });
      return;
    }
    if (!name) {
      res.status(400).json({ error: 'Device name is required.' });
      return;
    }

    const farm = store.db.farms.find((f) => f.id === farmId && f.userId === user.id);
    if (!farm) {
      res.status(400).json({ error: 'Please select a valid farm for this ESP32 controller.' });
      return;
    }

    if (store.db.devices.some((d) => d.deviceUid === deviceUid)) {
      res.status(409).json({ error: 'An ESP32 controller with this Device ID is already registered.' });
      return;
    }

    if (maxRuntimeMinutes === null || minTankLevelPct === null) {
      res.status(400).json({ error: 'Invalid safety limit bounds.' });
      return;
    }

    const validZoneIds = zoneIds.filter((zid) => farm.zones.some((z) => z.id === zid));
    const assignedZones = validZoneIds.length ? validZoneIds : farm.zones.slice(0, 1).map((z) => z.id);
    const relayStates: Record<string, boolean> = {};
    for (const zid of assignedZones) relayStates[zid] = false;

    const rawSecret = generateDeviceSecret();
    const device: StoredDevice = {
      id: generateId('dev'),
      userId: user.id,
      deviceUid,
      name,
      farmId: farm.id,
      zoneIds: assignedZones,
      firmwareVersion: '2.4.1-failsafe',
      online: false,
      lastSeen: new Date().toISOString(),
      lat: parseFiniteNumber(req.body?.lat, -90, 90) ?? farm.lat,
      lng: parseFiniteNumber(req.body?.lng, -180, 180) ?? farm.lng,
      rssi: 0,
      batteryVoltage: 12.6,
      pumpStatus: 'idle',
      relayStates,
      dryRunProtected,
      maxRuntimeMinutes,
      minTankLevelPct,
      sensorHealth: 'ok',
      emergencyStopped: false,
      source: 'hardware',
      latestReading: null,
      deviceTokenHash: hashDeviceToken(rawSecret),
    };

    store.db.devices.push(device);
    store.save();

    const appUrl = process.env.APP_URL || `http://localhost:3000`;
    res.status(201).json({
      device: toPublicDevice(device),
      provisionedToken: rawSecret,
      firmwareSnippet: generateEsp32FirmwareSnippet(device, appUrl),
    });
  });

  app.put('/api/devices/:deviceId', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const device = store.db.devices.find((d) => d.id === req.params.deviceId && d.userId === user.id);
    if (!device) {
      res.status(404).json({ error: 'ESP32 device not found' });
      return;
    }

    const name = sanitizeString(req.body?.name, 100);
    const farmId = sanitizeString(req.body?.farmId, 64);
    const maxRuntimeMinutes = parseFiniteNumber(req.body?.maxRuntimeMinutes ?? device.maxRuntimeMinutes, 5, 360);
    const minTankLevelPct = parseFiniteNumber(req.body?.minTankLevelPct ?? device.minTankLevelPct, 5, 60);

    if (farmId) {
      const farm = store.db.farms.find((f) => f.id === farmId && f.userId === user.id);
      if (!farm) {
        res.status(400).json({ error: 'Selected farm not found' });
        return;
      }
      device.farmId = farm.id;
      if (Array.isArray(req.body?.zoneIds)) {
        device.zoneIds = req.body.zoneIds.filter(
          (zid: unknown): zid is string => typeof zid === 'string' && farm.zones.some((z) => z.id === zid)
        );
      }
    }

    if (name) device.name = name;
    if (maxRuntimeMinutes !== null) device.maxRuntimeMinutes = maxRuntimeMinutes;
    if (minTankLevelPct !== null) device.minTankLevelPct = minTankLevelPct;
    if (typeof req.body?.dryRunProtected === 'boolean') device.dryRunProtected = req.body.dryRunProtected;

    enqueueValidatedCommand({
      userId: user.id,
      device,
      action: 'SYNC_CONFIG',
      zoneId: null,
      programId: null,
      durationMinutes: device.maxRuntimeMinutes,
    });

    store.save();
    res.json({ device: toPublicDevice(device) });
  });

  app.delete('/api/devices/:deviceId', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const idx = store.db.devices.findIndex((d) => d.id === req.params.deviceId && d.userId === user.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    const devId = store.db.devices[idx].id;
    store.db.devices.splice(idx, 1);
    store.db.programs = store.db.programs.filter((p) => !(p.userId === user.id && p.deviceId === devId));
    store.save();
    res.json({ ok: true });
  });

  app.get('/api/devices/:deviceId/firmware', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const device = store.db.devices.find((d) => d.id === req.params.deviceId && d.userId === user.id);
    if (!device) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    const appUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    res.json({
      firmwareSnippet: generateEsp32FirmwareSnippet(device, appUrl),
    });
  });

  app.post('/api/devices/:deviceId/rotate-token', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const device = store.db.devices.find((d) => d.id === req.params.deviceId && d.userId === user.id);
    if (!device) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    const rawSecret = generateDeviceSecret();
    device.deviceTokenHash = hashDeviceToken(rawSecret);
    store.save();
    res.json({ provisionedToken: rawSecret });
  });

  app.post('/api/devices/:deviceId/emergency-stop', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const device = store.db.devices.find((d) => d.id === req.params.deviceId && d.userId === user.id);
    if (!device) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }

    device.emergencyStopped = true;
    device.pumpStatus = 'emergency_stopped';
    for (const zid of Object.keys(device.relayStates)) {
      device.relayStates[zid] = false;
    }

    const farm = store.db.farms.find((f) => f.id === device.farmId && f.userId === user.id);
    if (farm) {
      for (const z of farm.zones) {
        if (device.zoneIds.includes(z.id)) z.valveStatus = 'closed';
      }
    }

    for (const prog of store.db.programs) {
      if (prog.userId === user.id && prog.deviceId === device.id && prog.status === 'active') {
        prog.status = 'stopped';
      }
    }

    for (const log of store.db.history) {
      if (log.userId === user.id && log.deviceId === device.id && log.status === 'running') {
        log.status = 'aborted_safety';
        log.endedAt = new Date().toISOString();
        log.stopReason = 'Operator emergency stop activated';
      }
    }

    const { command } = enqueueValidatedCommand({
      userId: user.id,
      device,
      action: 'EMERGENCY_STOP',
      zoneId: null,
      programId: null,
      durationMinutes: null,
    });

    createNotification({
      userId: user.id,
      type: 'emergency',
      severity: 'critical',
      title: `Emergency Stop Activated — ${device.name}`,
      message: `All relays and pump outputs halted on ${device.deviceUid}. Clear interlock before resuming.`,
      farmId: device.farmId,
      deviceId: device.id,
    });

    store.save();
    res.json({ device: toPublicDevice(device), command });
  });

  app.post('/api/devices/:deviceId/clear-emergency', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const device = store.db.devices.find((d) => d.id === req.params.deviceId && d.userId === user.id);
    if (!device) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }

    device.emergencyStopped = false;
    device.pumpStatus = 'idle';
    if (device.sensorHealth === 'dry_run_fault') {
      device.sensorHealth = 'ok';
    }

    const { command } = enqueueValidatedCommand({
      userId: user.id,
      device,
      action: 'CLEAR_EMERGENCY',
      zoneId: null,
      programId: null,
      durationMinutes: null,
    });

    store.save();
    res.json({ device: toPublicDevice(device), command });
  });

  /**
   * Explicit DEMO Hardware Simulator endpoint — clearly stores readings with source: 'demo'
   * and executes the exact same deterministic rule engine as physical ESP32 hardware.
   */
  app.post('/api/devices/:deviceId/simulate-reading', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const device = store.db.devices.find((d) => d.id === req.params.deviceId && d.userId === user.id);
    if (!device) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }

    const zoneId = sanitizeString(req.body?.zoneId, 64) || device.zoneIds[0] || '';
    const soilMoisture = parseFiniteNumber(req.body?.soilMoisture, 0, 100);
    const temperature = parseFiniteNumber(req.body?.temperature ?? 24, -20, 65);
    const humidity = parseFiniteNumber(req.body?.humidity ?? 52, 0, 100);
    const waterTankLevel = parseFiniteNumber(req.body?.waterTankLevel ?? 76, 0, 100);
    const rainfallMm = parseFiniteNumber(req.body?.rainfallMm ?? 0, 0, 200);
    const flowRateLpm = parseFiniteNumber(req.body?.flowRateLpm ?? (device.pumpStatus === 'running' ? 40 : 0), 0, 500);
    const sensorHealth = req.body?.sensorHealth;

    if (
      soilMoisture === null ||
      temperature === null ||
      humidity === null ||
      waterTankLevel === null ||
      rainfallMm === null ||
      flowRateLpm === null
    ) {
      res.status(400).json({ error: 'Invalid simulated sensor reading values.' });
      return;
    }

    if (sensorHealth === 'ok' || sensorHealth === 'degraded' || sensorHealth === 'disconnected' || sensorHealth === 'dry_run_fault') {
      device.sensorHealth = sensorHealth;
    }

    const reading: SensorReading = {
      id: generateId('rd'),
      userId: user.id,
      deviceId: device.id,
      farmId: device.farmId,
      zoneId,
      soilMoisture,
      temperature,
      humidity,
      waterTankLevel,
      rainfallMm,
      flowRateLpm,
      pumpRunning: device.pumpStatus === 'running',
      timestamp: new Date().toISOString(),
      source: 'demo',
    };

    device.online = true;
    device.lastSeen = reading.timestamp;
    device.latestReading = reading;
    store.db.readings.push(reading);

    const decision = evaluateDeterministicIrrigation(device, reading);
    store.save();

    res.json({
      reading,
      device: toPublicDevice(device),
      decision,
    });
  });

  // =========================================================================
  // IRRIGATION PROGRAMS & MANUAL OVERRIDE
  // =========================================================================

  const VALID_DAYS: DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  app.post('/api/programs', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const name = sanitizeString(req.body?.name, 100);
    const farmId = sanitizeString(req.body?.farmId, 64);
    const zoneId = sanitizeString(req.body?.zoneId, 64);
    const deviceId = sanitizeString(req.body?.deviceId, 64);
    const startTime = sanitizeString(req.body?.startTime, 10);
    const durationMinutes = parseFiniteNumber(req.body?.durationMinutes, 1, 360);
    const moistureThresholdMin = parseFiniteNumber(req.body?.moistureThresholdMin, 5, 85);
    const moistureThresholdMax = parseFiniteNumber(req.body?.moistureThresholdMax, 10, 95);
    const autoEnabled = Boolean(req.body?.autoEnabled);
    const days: DayOfWeek[] = Array.isArray(req.body?.days)
      ? req.body.days.filter((d: unknown): d is DayOfWeek => VALID_DAYS.includes(d as DayOfWeek))
      : [];

    if (!name || !/^\d{2}:\d{2}$/.test(startTime) || !days.length) {
      res.status(400).json({ error: 'Program name, valid start time (HH:MM), and at least one day are required.' });
      return;
    }
    if (durationMinutes === null || moistureThresholdMin === null || moistureThresholdMax === null) {
      res.status(400).json({ error: 'Duration and moisture thresholds must be valid numbers.' });
      return;
    }
    if (moistureThresholdMin >= moistureThresholdMax) {
      res.status(400).json({ error: 'Start threshold must be lower than target stop threshold.' });
      return;
    }

    const farm = store.db.farms.find((f) => f.id === farmId && f.userId === user.id);
    const device = store.db.devices.find((d) => d.id === deviceId && d.userId === user.id);
    if (!farm || !farm.zones.some((z) => z.id === zoneId) || !device) {
      res.status(400).json({ error: 'Please select a valid farm, irrigation zone, and ESP32 controller.' });
      return;
    }

    const boundedDuration = Math.min(durationMinutes, device.maxRuntimeMinutes);
    const program: IrrigationProgram = {
      id: generateId('prog'),
      userId: user.id,
      farmId: farm.id,
      zoneId,
      deviceId: device.id,
      name,
      status: autoEnabled ? 'scheduled' : 'stopped',
      days,
      startTime,
      durationMinutes: boundedDuration,
      moistureThresholdMin,
      moistureThresholdMax,
      autoEnabled,
      lastExecution: null,
      nextExecution: autoEnabled ? new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString() : null,
      totalWaterLiters: 0,
      createdAt: new Date().toISOString(),
    };

    store.db.programs.unshift(program);
    store.save();
    res.status(201).json({ program });
  });

  app.put('/api/programs/:programId', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const program = store.db.programs.find((p) => p.id === req.params.programId && p.userId === user.id);
    if (!program) {
      res.status(404).json({ error: 'Program not found' });
      return;
    }

    const name = sanitizeString(req.body?.name, 100);
    const startTime = sanitizeString(req.body?.startTime, 10);
    const durationMinutes = parseFiniteNumber(req.body?.durationMinutes ?? program.durationMinutes, 1, 360);
    const moistureThresholdMin = parseFiniteNumber(req.body?.moistureThresholdMin ?? program.moistureThresholdMin, 5, 85);
    const moistureThresholdMax = parseFiniteNumber(req.body?.moistureThresholdMax ?? program.moistureThresholdMax, 10, 95);

    if (moistureThresholdMin !== null && moistureThresholdMax !== null && moistureThresholdMin >= moistureThresholdMax) {
      res.status(400).json({ error: 'Minimum moisture threshold must be lower than maximum target.' });
      return;
    }

    if (name) program.name = name;
    if (/^\d{2}:\d{2}$/.test(startTime)) program.startTime = startTime;
    if (durationMinutes !== null) program.durationMinutes = durationMinutes;
    if (moistureThresholdMin !== null) program.moistureThresholdMin = moistureThresholdMin;
    if (moistureThresholdMax !== null) program.moistureThresholdMax = moistureThresholdMax;
    if (Array.isArray(req.body?.days)) {
      const validDays = req.body.days.filter((d: unknown): d is DayOfWeek => VALID_DAYS.includes(d as DayOfWeek));
      if (validDays.length) program.days = validDays;
    }
    if (typeof req.body?.autoEnabled === 'boolean') {
      program.autoEnabled = req.body.autoEnabled;
      if (program.status !== 'active') {
        program.status = program.autoEnabled ? 'scheduled' : 'stopped';
        program.nextExecution = program.autoEnabled
          ? new Date(Date.now() + 1000 * 60 * 60 * 12).toISOString()
          : null;
      }
    }

    store.save();
    res.json({ program });
  });

  app.delete('/api/programs/:programId', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const idx = store.db.programs.findIndex((p) => p.id === req.params.programId && p.userId === user.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Program not found' });
      return;
    }
    store.db.programs.splice(idx, 1);
    store.save();
    res.json({ ok: true });
  });

  app.post('/api/programs/:programId/start', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const program = store.db.programs.find((p) => p.id === req.params.programId && p.userId === user.id);
    if (!program) {
      res.status(404).json({ error: 'Program not found' });
      return;
    }

    const device = store.db.devices.find((d) => d.id === program.deviceId && d.userId === user.id);
    if (!device) {
      res.status(400).json({ error: 'Assigned ESP32 controller no longer exists.' });
      return;
    }

    // Run safety check before allowing manual override start
    const syntheticCheckReading: SensorReading = device.latestReading || {
      id: 'check',
      userId: user.id,
      deviceId: device.id,
      farmId: device.farmId,
      zoneId: program.zoneId,
      soilMoisture: 40,
      temperature: 22,
      humidity: 50,
      waterTankLevel: 80,
      rainfallMm: 0,
      flowRateLpm: 0,
      pumpRunning: false,
      timestamp: new Date().toISOString(),
      source: device.source,
    };

    const safety = evaluateSafetyChecks(device, syntheticCheckReading);
    if (!safety.passed) {
      res.status(409).json({
        error: `Safety interlock blocked start: ${safety.reasons.join('; ')}`,
      });
      return;
    }

    const { command, duplicate } = enqueueValidatedCommand({
      userId: user.id,
      device,
      action: 'START_IRRIGATION',
      zoneId: program.zoneId,
      programId: program.id,
      durationMinutes: Math.min(program.durationMinutes, device.maxRuntimeMinutes),
    });

    if (duplicate && program.status === 'active') {
      res.status(409).json({ error: 'Irrigation command already active for this zone (duplicate prevented).' });
      return;
    }

    program.status = 'active';
    program.lastExecution = new Date().toISOString();
    device.pumpStatus = 'running';
    device.relayStates[program.zoneId] = true;

    const farm = store.db.farms.find((f) => f.id === program.farmId && f.userId === user.id);
    const zone = farm?.zones.find((z) => z.id === program.zoneId);
    if (zone) zone.valveStatus = 'open';

    const log: IrrigationHistoryLog = {
      id: generateId('hist'),
      userId: user.id,
      farmId: program.farmId,
      zoneId: program.zoneId,
      deviceId: device.id,
      programId: program.id,
      programName: program.name,
      triggerType: 'manual',
      startedAt: new Date().toISOString(),
      endedAt: null,
      durationMinutes: 0,
      waterLiters: 0,
      startMoisture: device.latestReading?.soilMoisture ?? 35,
      endMoisture: null,
      status: 'running',
      stopReason: 'Manual override active',
      source: device.source,
    };
    store.db.history.unshift(log);

    createNotification({
      userId: user.id,
      type: 'irrigation_started',
      severity: 'info',
      title: `Manual Irrigation Started — ${program.name}`,
      message: `Command ${command.id} queued to ${device.deviceUid} for ${command.durationMinutes} min.`,
      farmId: program.farmId,
      deviceId: device.id,
    });

    store.save();
    res.json({ program, device: toPublicDevice(device), command });
  });

  app.post('/api/programs/:programId/stop', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const program = store.db.programs.find((p) => p.id === req.params.programId && p.userId === user.id);
    if (!program) {
      res.status(404).json({ error: 'Program not found' });
      return;
    }

    const device = store.db.devices.find((d) => d.id === program.deviceId && d.userId === user.id);
    let command = null;
    if (device) {
      const resCmd = enqueueValidatedCommand({
        userId: user.id,
        device,
        action: 'STOP_IRRIGATION',
        zoneId: program.zoneId,
        programId: program.id,
        durationMinutes: null,
      });
      command = resCmd.command;
      device.pumpStatus = 'idle';
      device.relayStates[program.zoneId] = false;
    }

    program.status = program.autoEnabled ? 'scheduled' : 'stopped';

    const farm = store.db.farms.find((f) => f.id === program.farmId && f.userId === user.id);
    const zone = farm?.zones.find((z) => z.id === program.zoneId);
    if (zone) zone.valveStatus = 'closed';

    const activeLog = store.db.history.find(
      (h) => h.userId === user.id && h.programId === program.id && h.status === 'running'
    );
    if (activeLog) {
      const elapsed = Math.max(1, Math.round((Date.now() - new Date(activeLog.startedAt).getTime()) / 60000));
      const liters = Math.round(elapsed * 40);
      activeLog.endedAt = new Date().toISOString();
      activeLog.durationMinutes = elapsed;
      activeLog.waterLiters = Math.max(activeLog.waterLiters, liters);
      activeLog.endMoisture = device?.latestReading?.soilMoisture ?? activeLog.startMoisture + 4;
      activeLog.status = 'stopped';
      activeLog.stopReason = 'Stopped manually by operator';
      program.totalWaterLiters += liters;
    }

    createNotification({
      userId: user.id,
      type: 'irrigation_completed',
      severity: 'info',
      title: `Irrigation Stopped — ${program.name}`,
      message: 'Manual stop command dispatched to controller.',
      farmId: program.farmId,
      deviceId: program.deviceId,
    });

    store.save();
    res.json({ program, command });
  });

  // =========================================================================
  // NOTIFICATIONS
  // =========================================================================

  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
    const notif = store.db.notifications.find((n) => n.id === req.params.id && n.userId === req.user!.id);
    if (!notif) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    notif.read = true;
    store.save();
    res.json({ notification: notif });
  });

  app.post('/api/notifications/mark-all-read', requireAuth, (req: AuthedRequest, res: Response) => {
    for (const n of store.db.notifications) {
      if (n.userId === req.user!.id) n.read = true;
    }
    store.save();
    res.json({ ok: true });
  });

  app.delete('/api/notifications/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    store.db.notifications = store.db.notifications.filter(
      (n) => !(n.id === req.params.id && n.userId === req.user!.id)
    );
    store.save();
    res.json({ ok: true });
  });

  // =========================================================================
  // REAL ESP32 CLOUD COMMUNICATION HTTPS APIs (Device-Authenticated)
  // =========================================================================

  // 1. Sensor Upload API
  app.post('/api/esp32/telemetry', requireDeviceAuth, (req: DeviceRequest, res: Response) => {
    const device = req.device!;
    const zoneId = sanitizeString(req.body?.zoneId, 64) || device.zoneIds[0] || '';
    const soilMoisture = parseFiniteNumber(req.body?.soilMoisture, 0, 100);
    const temperature = parseFiniteNumber(req.body?.temperature, -30, 75);
    const humidity = parseFiniteNumber(req.body?.humidity, 0, 100);
    const waterTankLevel = parseFiniteNumber(req.body?.waterTankLevel, 0, 100);
    const rainfallMm = parseFiniteNumber(req.body?.rainfallMm ?? 0, 0, 300);
    const flowRateLpm = parseFiniteNumber(req.body?.flowRateLpm ?? 0, 0, 1000);
    const pumpRunning = Boolean(req.body?.pumpRunning);

    if (
      soilMoisture === null ||
      temperature === null ||
      humidity === null ||
      waterTankLevel === null ||
      rainfallMm === null ||
      flowRateLpm === null
    ) {
      res.status(400).json({ error: 'Malformed telemetry payload' });
      return;
    }

    const reading: SensorReading = {
      id: generateId('rd'),
      userId: device.userId,
      deviceId: device.id,
      farmId: device.farmId,
      zoneId,
      soilMoisture,
      temperature,
      humidity,
      waterTankLevel,
      rainfallMm,
      flowRateLpm,
      pumpRunning,
      timestamp: new Date().toISOString(),
      source: 'hardware',
    };

    device.online = true;
    device.source = 'hardware';
    device.lastSeen = reading.timestamp;
    device.latestReading = reading;
    store.db.readings.push(reading);

    const decision = evaluateDeterministicIrrigation(device, reading);
    store.save();

    res.status(201).json({
      received: true,
      readingId: reading.id,
      decision: {
        action: decision.action,
        reason: decision.reason,
        commandId: decision.command?.id ?? null,
      },
      safetyLimits: {
        maxRuntimeMinutes: device.maxRuntimeMinutes,
        minTankLevelPct: device.minTankLevelPct,
        dryRunProtected: device.dryRunProtected,
      },
    });
  });

  // 2. Device Heartbeat API
  app.post('/api/esp32/heartbeat', requireDeviceAuth, (req: DeviceRequest, res: Response) => {
    const device = req.device!;
    const rssi = parseFiniteNumber(req.body?.rssi ?? device.rssi, -120, 0);
    const batteryVoltage = parseFiniteNumber(req.body?.batteryVoltage ?? device.batteryVoltage, 0, 48);
    const firmwareVersion = sanitizeString(req.body?.firmwareVersion, 40);
    const sensorHealth = req.body?.sensorHealth;

    device.online = true;
    device.source = 'hardware';
    device.lastSeen = new Date().toISOString();
    if (rssi !== null) device.rssi = rssi;
    if (batteryVoltage !== null) device.batteryVoltage = batteryVoltage;
    if (firmwareVersion) device.firmwareVersion = firmwareVersion;
    if (
      sensorHealth === 'ok' ||
      sensorHealth === 'degraded' ||
      sensorHealth === 'disconnected' ||
      sensorHealth === 'dry_run_fault'
    ) {
      device.sensorHealth = sensorHealth;
    }

    store.save();
    res.json({
      ok: true,
      serverTime: new Date().toISOString(),
      pendingCommands: store.db.commands.filter(
        (c) => c.deviceId === device.id && c.status === 'pending'
      ).length,
    });
  });

  // 3. Command Delivery API
  app.get('/api/esp32/commands', requireDeviceAuth, (req: DeviceRequest, res: Response) => {
    const device = req.device!;
    const now = new Date().toISOString();
    const pending = store.db.commands.filter(
      (c) => c.deviceId === device.id && c.status === 'pending'
    );

    for (const cmd of pending) {
      cmd.status = 'delivered';
      cmd.deliveredAt = now;
    }
    device.online = true;
    device.lastSeen = now;
    store.save();

    res.json({
      deviceUid: device.deviceUid,
      serverTime: now,
      commands: pending.map((c) => ({
        commandId: c.id,
        action: c.action,
        zoneId: c.zoneId,
        durationMinutes: c.durationMinutes,
        createdAt: c.createdAt,
      })),
    });
  });

  // 4. Command Acknowledgement API
  app.post('/api/esp32/ack', requireDeviceAuth, (req: DeviceRequest, res: Response) => {
    const device = req.device!;
    const commandId = sanitizeString(req.body?.commandId, 64);
    const status = req.body?.status === 'rejected' ? 'rejected' : 'acknowledged';
    const message = sanitizeString(req.body?.message, 240);

    const cmd = store.db.commands.find((c) => c.id === commandId && c.deviceId === device.id);
    if (!cmd) {
      res.status(404).json({ error: 'Command not found for this device' });
      return;
    }

    cmd.status = status;
    cmd.acknowledgedAt = new Date().toISOString();
    cmd.ackMessage = message || (status === 'acknowledged' ? 'Executed by ESP32' : 'Rejected by local failsafe');
    device.online = true;
    device.lastSeen = cmd.acknowledgedAt;

    if (status === 'acknowledged') {
      if (cmd.action === 'START_IRRIGATION') {
        device.pumpStatus = 'running';
        if (cmd.zoneId) device.relayStates[cmd.zoneId] = true;
      } else if (cmd.action === 'STOP_IRRIGATION') {
        device.pumpStatus = 'idle';
        if (cmd.zoneId) device.relayStates[cmd.zoneId] = false;
      } else if (cmd.action === 'EMERGENCY_STOP') {
        device.emergencyStopped = true;
        device.pumpStatus = 'emergency_stopped';
      }
    }

    store.save();
    res.json({ ok: true, command: cmd });
  });

  // 5. Device Status API
  app.get('/api/esp32/status', requireDeviceAuth, (req: DeviceRequest, res: Response) => {
    const device = req.device!;
    const assignedPrograms = store.db.programs.filter((p) => p.deviceId === device.id);
    res.json({
      deviceUid: device.deviceUid,
      online: device.online,
      emergencyStopped: device.emergencyStopped,
      pumpStatus: device.pumpStatus,
      safetyLimits: {
        maxRuntimeMinutes: device.maxRuntimeMinutes,
        minTankLevelPct: device.minTankLevelPct,
        dryRunProtected: device.dryRunProtected,
      },
      zones: device.zoneIds,
      activePrograms: assignedPrograms.map((p) => ({
        id: p.id,
        zoneId: p.zoneId,
        autoEnabled: p.autoEnabled,
        moistureMin: p.moistureThresholdMin,
        moistureMax: p.moistureThresholdMax,
        durationMinutes: p.durationMinutes,
      })),
    });
  });

  // =========================================================================
  // GENUINE LIVE WEATHER API PROXY (Open-Meteo — zero invented data)
  // =========================================================================

  app.get('/api/weather', requireAuth, async (req: AuthedRequest, res: Response) => {
    const lat = parseFiniteNumber(req.query.lat, -90, 90);
    const lng = parseFiniteNumber(req.query.lng, -180, 180);

    if (lat === null || lng === null) {
      res.status(400).json({ error: 'Valid latitude (-90..90) and longitude (-180..180) are required.' });
      return;
    }

    const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    const cached = weatherCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    try {
      // Hardcoded trusted meteorological API host (prevents SSRF)
      const url = new URL('https://api.open-meteo.com/v1/forecast');
      url.searchParams.set('latitude', lat.toFixed(4));
      url.searchParams.set('longitude', lng.toFixed(4));
      url.searchParams.set(
        'current',
        'temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,is_day'
      );
      url.searchParams.set(
        'hourly',
        'temperature_2m,relative_humidity_2m,precipitation_probability,wind_speed_10m'
      );
      url.searchParams.set(
        'daily',
        'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,et0_fao_evapotranspiration'
      );
      url.searchParams.set('forecast_days', '7');
      url.searchParams.set('timezone', 'auto');

      const upstream = await fetch(url.toString(), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });

      if (!upstream.ok) {
        res.status(502).json({ error: 'Unable to fetch live weather from meteorological service.' });
        return;
      }

      const raw = (await upstream.json()) as {
        current?: {
          temperature_2m?: number;
          relative_humidity_2m?: number;
          precipitation?: number;
          weather_code?: number;
          wind_speed_10m?: number;
          is_day?: number;
        };
        hourly?: {
          time?: string[];
          temperature_2m?: number[];
          relative_humidity_2m?: number[];
          precipitation_probability?: number[];
          wind_speed_10m?: number[];
        };
        daily?: {
          time?: string[];
          weather_code?: number[];
          temperature_2m_max?: number[];
          temperature_2m_min?: number[];
          precipitation_sum?: number[];
          precipitation_probability_max?: number[];
          wind_speed_10m_max?: number[];
          et0_fao_evapotranspiration?: number[];
        };
      };

      const hourlyTimes = raw.hourly?.time ?? [];
      const nowIsoHour = new Date().toISOString().slice(0, 13);
      let startIdx = hourlyTimes.findIndex((t) => t >= nowIsoHour);
      if (startIdx < 0) startIdx = 0;

      const hourly = hourlyTimes.slice(startIdx, startIdx + 24).map((time, idx) => {
        const i = startIdx + idx;
        return {
          time,
          temperature: Number(raw.hourly?.temperature_2m?.[i] ?? 0),
          humidity: Number(raw.hourly?.relative_humidity_2m?.[i] ?? 0),
          rainProbability: Number(raw.hourly?.precipitation_probability?.[i] ?? 0),
          windSpeed: Number(raw.hourly?.wind_speed_10m?.[i] ?? 0),
        };
      });

      const daily = (raw.daily?.time ?? []).map((date, i) => ({
        date,
        tempMax: Number(raw.daily?.temperature_2m_max?.[i] ?? 0),
        tempMin: Number(raw.daily?.temperature_2m_min?.[i] ?? 0),
        rainProbability: Number(raw.daily?.precipitation_probability_max?.[i] ?? 0),
        precipitationSum: Number(raw.daily?.precipitation_sum?.[i] ?? 0),
        windSpeedMax: Number(raw.daily?.wind_speed_10m_max?.[i] ?? 0),
        et0Mm: Number(raw.daily?.et0_fao_evapotranspiration?.[i] ?? 0),
        weatherCode: Number(raw.daily?.weather_code?.[i] ?? 0),
      }));

      const weatherData: WeatherData = {
        lat,
        lng,
        fetchedAt: new Date().toISOString(),
        source: 'Open-Meteo Live Meteorological API',
        current: {
          temperature: Number(raw.current?.temperature_2m ?? 0),
          humidity: Number(raw.current?.relative_humidity_2m ?? 0),
          rainProbability: hourly[0]?.rainProbability ?? 0,
          windSpeed: Number(raw.current?.wind_speed_10m ?? 0),
          precipitationMm: Number(raw.current?.precipitation ?? 0),
          weatherCode: Number(raw.current?.weather_code ?? 0),
          isDay: raw.current?.is_day !== 0,
        },
        hourly,
        daily,
      };

      weatherCache.set(cacheKey, { data: weatherData, expiresAt: Date.now() + 1000 * 60 * 10 });
      res.json(weatherData);
    } catch {
      res.status(503).json({
        error: 'Live meteorological service is temporarily unreachable. No fabricated weather values are shown.',
      });
    }
  });

  // =========================================================================
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVING
  // =========================================================================

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartFarm server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SmartFarm server:', err);
  process.exit(1);
});
