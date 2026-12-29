import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AlertNotification,
  DeviceCommand,
  Esp32Device,
  Farm,
  IrrigationHistoryLog,
  IrrigationProgram,
  SensorReading,
  UserPreferences,
  UserProfile,
} from '../src/types/smartfarm.ts';

export interface StoredUser extends UserProfile {
  passwordHash: string;
  passwordSalt: string;
  resetCodeHash?: string | null;
  resetCodeExpiresAt?: string | null;
}

export interface StoredDevice extends Esp32Device {
  deviceTokenHash: string;
}

export interface DatabaseSchema {
  users: StoredUser[];
  farms: Farm[];
  devices: StoredDevice[];
  programs: IrrigationProgram[];
  readings: SensorReading[];
  history: IrrigationHistoryLog[];
  notifications: AlertNotification[];
  commands: DeviceCommand[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'smartfarm-db.json');

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export function hashDeviceToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function verifyDeviceToken(token: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashDeviceToken(token), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function generateDeviceSecret(): string {
  return `sf_dev_${crypto.randomBytes(24).toString('hex')}`;
}

export function defaultPreferences(demoModeEnabled = false): UserPreferences {
  return {
    units: 'metric',
    alertLowMoisture: true,
    alertTankLow: true,
    alertDeviceOffline: true,
    alertIrrigationEvents: true,
    demoModeEnabled,
  };
}

export function toPublicUser(user: StoredUser): UserProfile {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    organization: user.organization,
    role: user.role,
    isDemo: user.isDemo,
    createdAt: user.createdAt,
    preferences: user.preferences,
  };
}

export function toPublicDevice(device: StoredDevice): Esp32Device {
  const { deviceTokenHash: _hidden, ...publicDevice } = device;
  return publicDevice;
}

function createEmptyDb(): DatabaseSchema {
  return {
    users: [],
    farms: [],
    devices: [],
    programs: [],
    readings: [],
    history: [],
    notifications: [],
    commands: [],
  };
}

class SmartFarmStore {
  private data: DatabaseSchema;

  constructor() {
    this.data = this.load();
  }

  private load(): DatabaseSchema {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (!fs.existsSync(DB_FILE)) {
        const empty = createEmptyDb();
        this.writeAtomic(empty);
        return empty;
      }
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      return {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        farms: Array.isArray(parsed.farms) ? parsed.farms : [],
        devices: Array.isArray(parsed.devices) ? parsed.devices : [],
        programs: Array.isArray(parsed.programs) ? parsed.programs : [],
        readings: Array.isArray(parsed.readings) ? parsed.readings : [],
        history: Array.isArray(parsed.history) ? parsed.history : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        commands: Array.isArray(parsed.commands) ? parsed.commands : [],
      };
    } catch {
      return createEmptyDb();
    }
  }

  private writeAtomic(payload: DatabaseSchema): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DB_FILE);
  }

  public get db(): DatabaseSchema {
    return this.data;
  }

  public save(): void {
    // Keep only recent API/live readings and commands
    if (this.data.readings.length > 2500) {
      this.data.readings = this.data.readings.slice(-2500);
    }
    if (this.data.commands.length > 1000) {
      this.data.commands = this.data.commands.slice(-1000);
    }
    this.writeAtomic(this.data);
  }

  public resetLiveData(): void {
    this.data.farms = [];
    this.data.devices = [];
    this.data.programs = [];
    this.data.readings = [];
    this.data.history = [];
    this.data.notifications = [];
    this.data.commands = [];
    this.writeAtomic(this.data);
  }

  // No demo farms, devices, programs, readings, or history are seeded here.
  public ensureDemoWorkspace(): StoredUser {
    const email = 'live@smartfarm.ag';
    const existing = this.data.users.find((u) => u.email === email);
    if (existing) {
      return existing;
    }

    const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
    const liveUser: StoredUser = {
      id: 'usr_live_smartfarm',
      email,
      name: 'Live Operator',
      organization: 'API Live Telemetry',
      role: 'owner',
      isDemo: false,
      createdAt: new Date().toISOString(),
      preferences: defaultPreferences(false),
      passwordHash: hash,
      passwordSalt: salt,
    };

    this.data.users.push(liveUser);
    this.save();
    return liveUser;
  }
}

export const store = new SmartFarmStore();