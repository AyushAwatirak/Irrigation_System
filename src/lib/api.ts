import type {
  AlertNotification,
  DeviceCommand,
  Esp32Device,
  Farm,
  IrrigationProgram,
  SensorReading,
  UserPreferences,
  UserProfile,
  WeatherData,
  WorkspacePayload,
} from '../types/smartfarm';

// Bearer token held strictly in memory (never stored in localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export const api = {
  // Auth
  register: (body: { name: string; organization: string; email: string; password: string }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  login: (body: { email: string; password: string }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  loginDemo: () =>
    request<{ token: string; user: UserProfile }>('/api/auth/demo', {
      method: 'POST',
    }),

  forgotPassword: (email: string) =>
    request<{ message: string; previewCode?: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (body: { email: string; code: string; newPassword: string }) =>
    request<{ message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  updateProfile: (body: { name?: string; organization?: string; preferences?: Partial<UserPreferences> }) =>
    request<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  // Workspace
  getWorkspace: () => request<WorkspacePayload>('/api/workspace'),

  // Farms & Zones
  createFarm: (body: {
    name: string;
    locationName: string;
    lat: number;
    lng: number;
    areaHectares: number;
    cropType: string;
    soilType: string;
    initialZoneName?: string;
  }) =>
    request<{ farm: Farm }>('/api/farms', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateFarm: (
    farmId: string,
    body: {
      name: string;
      locationName: string;
      lat: number;
      lng: number;
      areaHectares: number;
      cropType: string;
      soilType: string;
    }
  ) =>
    request<{ farm: Farm }>(`/api/farms/${farmId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  deleteFarm: (farmId: string) =>
    request<{ ok: boolean }>(`/api/farms/${farmId}`, { method: 'DELETE' }),

  createZone: (
    farmId: string,
    body: {
      name: string;
      plotCode: string;
      areaHectares: number;
      cropType: string;
      soilType: string;
      moistureMin: number;
      moistureMax: number;
      lat?: number;
      lng?: number;
    }
  ) =>
    request<{ farm: Farm }>(`/api/farms/${farmId}/zones`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  deleteZone: (farmId: string, zoneId: string) =>
    request<{ ok: boolean; farm: Farm }>(`/api/farms/${farmId}/zones/${zoneId}`, {
      method: 'DELETE',
    }),

  // Devices
  createDevice: (body: {
    deviceUid: string;
    name: string;
    farmId: string;
    zoneIds: string[];
    maxRuntimeMinutes: number;
    minTankLevelPct: number;
    dryRunProtected: boolean;
    lat?: number;
    lng?: number;
  }) =>
    request<{ device: Esp32Device; provisionedToken: string; firmwareSnippet: string }>('/api/devices', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateDevice: (
    deviceId: string,
    body: {
      name?: string;
      farmId?: string;
      zoneIds?: string[];
      maxRuntimeMinutes?: number;
      minTankLevelPct?: number;
      dryRunProtected?: boolean;
    }
  ) =>
    request<{ device: Esp32Device }>(`/api/devices/${deviceId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  deleteDevice: (deviceId: string) =>
    request<{ ok: boolean }>(`/api/devices/${deviceId}`, { method: 'DELETE' }),

  getDeviceFirmware: (deviceId: string) =>
    request<{ firmwareSnippet: string }>(`/api/devices/${deviceId}/firmware`),

  rotateDeviceToken: (deviceId: string) =>
    request<{ provisionedToken: string }>(`/api/devices/${deviceId}/rotate-token`, {
      method: 'POST',
    }),

  emergencyStopDevice: (deviceId: string) =>
    request<{ device: Esp32Device; command: DeviceCommand }>(`/api/devices/${deviceId}/emergency-stop`, {
      method: 'POST',
    }),

  clearEmergencyDevice: (deviceId: string) =>
    request<{ device: Esp32Device; command: DeviceCommand }>(`/api/devices/${deviceId}/clear-emergency`, {
      method: 'POST',
    }),

  simulateDeviceReading: (
    deviceId: string,
    body: {
      zoneId?: string;
      soilMoisture: number;
      temperature: number;
      humidity: number;
      waterTankLevel: number;
      rainfallMm: number;
      flowRateLpm: number;
      sensorHealth?: string;
    }
  ) =>
    request<{
      reading: SensorReading;
      device: Esp32Device;
      decision: { action: string; reason: string };
    }>(`/api/devices/${deviceId}/simulate-reading`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // Programs
  createProgram: (body: {
    name: string;
    farmId: string;
    zoneId: string;
    deviceId: string;
    days: string[];
    startTime: string;
    durationMinutes: number;
    moistureThresholdMin: number;
    moistureThresholdMax: number;
    autoEnabled: boolean;
  }) =>
    request<{ program: IrrigationProgram }>('/api/programs', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateProgram: (
    programId: string,
    body: Partial<{
      name: string;
      days: string[];
      startTime: string;
      durationMinutes: number;
      moistureThresholdMin: number;
      moistureThresholdMax: number;
      autoEnabled: boolean;
    }>
  ) =>
    request<{ program: IrrigationProgram }>(`/api/programs/${programId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  deleteProgram: (programId: string) =>
    request<{ ok: boolean }>(`/api/programs/${programId}`, { method: 'DELETE' }),

  startProgram: (programId: string) =>
    request<{ program: IrrigationProgram; device: Esp32Device; command: DeviceCommand }>(
      `/api/programs/${programId}/start`,
      { method: 'POST' }
    ),

  stopProgram: (programId: string) =>
    request<{ program: IrrigationProgram; command: DeviceCommand | null }>(
      `/api/programs/${programId}/stop`,
      { method: 'POST' }
    ),

  // Notifications
  markNotificationRead: (id: string) =>
    request<{ notification: AlertNotification }>(`/api/notifications/${id}/read`, {
      method: 'PATCH',
    }),

  markAllNotificationsRead: () =>
    request<{ ok: boolean }>('/api/notifications/mark-all-read', { method: 'POST' }),

  deleteNotification: (id: string) =>
    request<{ ok: boolean }>(`/api/notifications/${id}`, { method: 'DELETE' }),

  // Live Weather
  getWeather: (lat: number, lng: number) =>
    request<WeatherData>(`/api/weather?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`),
};
