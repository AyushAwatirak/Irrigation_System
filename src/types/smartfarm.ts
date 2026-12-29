export type UnitSystem = 'metric' | 'imperial';

export interface UserPreferences {
  units: UnitSystem;
  alertLowMoisture: boolean;
  alertTankLow: boolean;
  alertDeviceOffline: boolean;
  alertIrrigationEvents: boolean;
  demoModeEnabled: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  organization: string;
  role: 'owner' | 'agronomist';
  isDemo: boolean;
  createdAt: string;
  preferences: UserPreferences;
}

export type ValveStatus = 'open' | 'closed' | 'fault';

export interface IrrigationZone {
  id: string;
  farmId: string;
  name: string;
  plotCode: string;
  areaHectares: number;
  cropType: string;
  soilType: string;
  moistureMin: number;
  moistureMax: number;
  valveStatus: ValveStatus;
  lat: number;
  lng: number;
  radiusMeters: number;
}

export interface Farm {
  id: string;
  userId: string;
  name: string;
  locationName: string;
  lat: number;
  lng: number;
  areaHectares: number;
  cropType: string;
  soilType: string;
  createdAt: string;
  zones: IrrigationZone[];
}

export type SensorHealth = 'ok' | 'degraded' | 'disconnected' | 'dry_run_fault';
export type PumpStatus = 'running' | 'idle' | 'fault' | 'emergency_stopped';
export type DataSource = 'hardware' | 'demo';

export interface SensorReading {
  id: string;
  userId: string;
  deviceId: string;
  farmId: string;
  zoneId: string;
  soilMoisture: number; // %
  temperature: number; // Celsius
  humidity: number; // %
  waterTankLevel: number; // %
  rainfallMm: number; // mm/hr
  flowRateLpm: number; // Liters per minute
  pumpRunning: boolean;
  timestamp: string;
  source: DataSource;
}

export interface Esp32Device {
  id: string;
  userId: string;
  deviceUid: string;
  name: string;
  farmId: string;
  zoneIds: string[];
  firmwareVersion: string;
  online: boolean;
  lastSeen: string;
  lat: number;
  lng: number;
  rssi: number;
  batteryVoltage: number;
  pumpStatus: PumpStatus;
  relayStates: Record<string, boolean>;
  dryRunProtected: boolean;
  maxRuntimeMinutes: number;
  minTankLevelPct: number;
  sensorHealth: SensorHealth;
  emergencyStopped: boolean;
  source: DataSource;
  latestReading: SensorReading | null;
}

export type ProgramStatus = 'active' | 'scheduled' | 'completed' | 'stopped';
export type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export interface IrrigationProgram {
  id: string;
  userId: string;
  farmId: string;
  zoneId: string;
  deviceId: string;
  name: string;
  status: ProgramStatus;
  days: DayOfWeek[];
  startTime: string; // HH:mm
  durationMinutes: number;
  moistureThresholdMin: number;
  moistureThresholdMax: number;
  autoEnabled: boolean;
  lastExecution: string | null;
  nextExecution: string | null;
  totalWaterLiters: number;
  createdAt: string;
}

export type CommandAction = 'START_IRRIGATION' | 'STOP_IRRIGATION' | 'EMERGENCY_STOP' | 'CLEAR_EMERGENCY' | 'SYNC_CONFIG';
export type CommandStatus = 'pending' | 'delivered' | 'acknowledged' | 'rejected' | 'expired';

export interface DeviceCommand {
  id: string;
  userId: string;
  deviceId: string;
  farmId: string;
  zoneId: string | null;
  programId: string | null;
  action: CommandAction;
  durationMinutes: number | null;
  idempotencyKey: string;
  status: CommandStatus;
  createdAt: string;
  deliveredAt: string | null;
  acknowledgedAt: string | null;
  ackMessage: string | null;
}

export interface IrrigationHistoryLog {
  id: string;
  userId: string;
  farmId: string;
  zoneId: string;
  deviceId: string;
  programId: string | null;
  programName: string;
  triggerType: 'manual' | 'automatic' | 'scheduled';
  startedAt: string;
  endedAt: string | null;
  durationMinutes: number;
  waterLiters: number;
  startMoisture: number;
  endMoisture: number | null;
  status: 'running' | 'completed' | 'stopped' | 'aborted_safety';
  stopReason: string;
  source: DataSource;
}

export type NotificationType =
  | 'irrigation_started'
  | 'irrigation_completed'
  | 'pump_failure'
  | 'low_moisture'
  | 'high_moisture'
  | 'sensor_disconnected'
  | 'device_offline'
  | 'water_tank_low'
  | 'emergency';

export type NotificationSeverity = 'info' | 'warning' | 'critical';

export interface AlertNotification {
  id: string;
  userId: string;
  type: NotificationType;
  severity: NotificationSeverity;
  title: string;
  message: string;
  farmId: string | null;
  deviceId: string | null;
  read: boolean;
  createdAt: string;
}

export interface WeatherForecastDay {
  date: string;
  tempMax: number;
  tempMin: number;
  rainProbability: number;
  precipitationSum: number;
  windSpeedMax: number;
  et0Mm: number;
  weatherCode: number;
}

export interface WeatherHourlyPoint {
  time: string;
  temperature: number;
  humidity: number;
  rainProbability: number;
  windSpeed: number;
}

export interface WeatherData {
  lat: number;
  lng: number;
  fetchedAt: string;
  source: 'Open-Meteo Live Meteorological API';
  current: {
    temperature: number;
    humidity: number;
    rainProbability: number;
    windSpeed: number;
    precipitationMm: number;
    weatherCode: number;
    isDay: boolean;
  };
  hourly: WeatherHourlyPoint[];
  daily: WeatherForecastDay[];
}

export interface DashboardSummary {
  totalFarms: number;
  totalZones: number;
  connectedDevices: number;
  totalDevices: number;
  activePrograms: number;
  avgSoilMoisture: number | null;
  avgTemperature: number | null;
  avgHumidity: number | null;
  avgWaterTankLevel: number | null;
  runningPumps: number;
  lastSensorUpdate: string | null;
  irrigationStatus: 'Active' | 'Idle' | 'Emergency Stop' | 'Attention Required';
  unreadAlerts: number;
  hasHardwareData: boolean;
  usingDemoData: boolean;
}

export interface WorkspacePayload {
  user: UserProfile;
  summary: DashboardSummary;
  farms: Farm[];
  devices: Esp32Device[];
  programs: IrrigationProgram[];
  readings: SensorReading[];
  history: IrrigationHistoryLog[];
  notifications: AlertNotification[];
  commands: DeviceCommand[];
}
