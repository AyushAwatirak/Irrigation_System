import type {
  AlertNotification,
  CommandAction,
  DeviceCommand,
  IrrigationHistoryLog,
  IrrigationProgram,
  NotificationSeverity,
  NotificationType,
  SensorReading,
} from '../src/types/smartfarm.ts';
import { generateId, store, type StoredDevice } from './store.ts';

export interface SafetyCheckResult {
  passed: boolean;
  reasons: string[];
}

export interface DeterministicDecision {
  action: 'START' | 'STOP' | 'EMERGENCY_STOP' | 'NONE';
  reason: string;
  safety: SafetyCheckResult;
  command: DeviceCommand | null;
  alertsCreated: AlertNotification[];
}

export function createNotification(params: {
  userId: string;
  type: NotificationType;
  severity: NotificationSeverity;
  title: string;
  message: string;
  farmId?: string | null;
  deviceId?: string | null;
}): AlertNotification {
  const alert: AlertNotification = {
    id: generateId('notif'),
    userId: params.userId,
    type: params.type,
    severity: params.severity,
    title: params.title,
    message: params.message,
    farmId: params.farmId ?? null,
    deviceId: params.deviceId ?? null,
    read: false,
    createdAt: new Date().toISOString(),
  };
  store.db.notifications.unshift(alert);
  return alert;
}

/**
 * Prevents duplicate active/pending commands for the same device + action + zone
 * within a 2-minute idempotency window.
 */
export function enqueueValidatedCommand(params: {
  userId: string;
  device: StoredDevice;
  action: CommandAction;
  zoneId: string | null;
  programId: string | null;
  durationMinutes: number | null;
  idempotencyKey?: string;
}): { command: DeviceCommand; duplicate: boolean } {
  const now = Date.now();
  const key =
    params.idempotencyKey ||
    `${params.device.id}:${params.action}:${params.zoneId ?? 'all'}:${Math.floor(now / 120000)}`;

  const existing = store.db.commands.find(
    (c) =>
      c.userId === params.userId &&
      c.deviceId === params.device.id &&
      (c.idempotencyKey === key ||
        (c.action === params.action &&
          c.zoneId === params.zoneId &&
          (c.status === 'pending' || c.status === 'delivered') &&
          now - new Date(c.createdAt).getTime() < 120000))
  );

  if (existing) {
    return { command: existing, duplicate: true };
  }

  // Enforce device-level maximum pump duration strictly
  const boundedDuration =
    params.durationMinutes !== null
      ? Math.max(1, Math.min(params.durationMinutes, params.device.maxRuntimeMinutes))
      : null;

  const command: DeviceCommand = {
    id: generateId('cmd'),
    userId: params.userId,
    deviceId: params.device.id,
    farmId: params.device.farmId,
    zoneId: params.zoneId,
    programId: params.programId,
    action: params.action,
    durationMinutes: boundedDuration,
    idempotencyKey: key,
    status: 'pending',
    createdAt: new Date(now).toISOString(),
    deliveredAt: null,
    acknowledgedAt: null,
    ackMessage: null,
  };

  store.db.commands.unshift(command);
  return { command, duplicate: false };
}

/**
 * Deterministic safety gate evaluated before starting or continuing irrigation.
 * Zero AI/LLM logic: strictly verifiable thresholds and hardware interlocks.
 */
export function evaluateSafetyChecks(device: StoredDevice, reading: SensorReading): SafetyCheckResult {
  const reasons: string[] = [];

  if (device.emergencyStopped || device.pumpStatus === 'emergency_stopped') {
    reasons.push('Emergency stop interlock is active on this controller');
  }

  if (device.sensorHealth === 'disconnected') {
    reasons.push('Soil moisture or flow sensor is disconnected');
  }

  if (device.sensorHealth === 'dry_run_fault') {
    reasons.push('Pump dry-run protection fault triggered');
  }

  if (reading.waterTankLevel <= device.minTankLevelPct) {
    reasons.push(
      `Water tank level (${reading.waterTankLevel}%) is at or below safety minimum (${device.minTankLevelPct}%)`
    );
  }

  if (
    !Number.isFinite(reading.soilMoisture) ||
    reading.soilMoisture < 0 ||
    reading.soilMoisture > 100
  ) {
    reasons.push('Invalid soil moisture reading detected (sensor failure protection)');
  }

  if (device.dryRunProtected && reading.pumpRunning && reading.flowRateLpm < 1.0) {
    reasons.push('Dry-run detected: pump running with zero measured water flow');
  }

  return {
    passed: reasons.length === 0,
    reasons,
  };
}

/**
 * Executes deterministic rule-based irrigation evaluation whenever a device
 * uploads telemetry (from real ESP32 hardware or explicit simulator).
 */
export function evaluateDeterministicIrrigation(
  device: StoredDevice,
  reading: SensorReading
): DeterministicDecision {
  const alertsCreated: AlertNotification[] = [];
  const safety = evaluateSafetyChecks(device, reading);

  const matchingPrograms = store.db.programs.filter(
    (p) => p.userId === device.userId && p.deviceId === device.id && p.zoneId === reading.zoneId
  );

  const farm = store.db.farms.find((f) => f.id === device.farmId && f.userId === device.userId);
  const zone = farm?.zones.find((z) => z.id === reading.zoneId);
  const zoneLabel = zone ? zone.name : reading.zoneId;

  // 1. Check critical sensor / tank / dry-run faults first
  if (reading.waterTankLevel <= device.minTankLevelPct) {
    alertsCreated.push(
      createNotification({
        userId: device.userId,
        type: 'water_tank_low',
        severity: 'critical',
        title: `Water Tank Critical — ${device.name}`,
        message: `Tank level fell to ${reading.waterTankLevel}% (safety floor ${device.minTankLevelPct}%). Irrigation locked out.`,
        farmId: device.farmId,
        deviceId: device.id,
      })
    );
  }

  if (device.dryRunProtected && reading.pumpRunning && reading.flowRateLpm < 1.0) {
    device.sensorHealth = 'dry_run_fault';
    device.pumpStatus = 'fault';
    alertsCreated.push(
      createNotification({
        userId: device.userId,
        type: 'pump_failure',
        severity: 'critical',
        title: `Dry-Run Protection Triggered — ${device.name}`,
        message: `Pump energized with ${reading.flowRateLpm} L/min flow. Automatic shutoff issued to protect pump.`,
        farmId: device.farmId,
        deviceId: device.id,
      })
    );
  }

  if (device.sensorHealth === 'disconnected') {
    alertsCreated.push(
      createNotification({
        userId: device.userId,
        type: 'sensor_disconnected',
        severity: 'critical',
        title: `Sensor Disconnected — ${device.name}`,
        message: `No valid probe signal on ${zoneLabel}. Automatic irrigation suspended.`,
        farmId: device.farmId,
        deviceId: device.id,
      })
    );
  }

  // Find active running log for runtime enforcement
  const activeLog = store.db.history.find(
    (h) =>
      h.userId === device.userId &&
      h.deviceId === device.id &&
      h.zoneId === reading.zoneId &&
      h.status === 'running'
  );

  // If pump is currently running, check STOP conditions first
  if (device.pumpStatus === 'running' || reading.pumpRunning || activeLog) {
    const activeProg = matchingPrograms.find((p) => p.status === 'active') || matchingPrograms[0];
    const maxMoisture = activeProg?.moistureThresholdMax ?? zone?.moistureMax ?? 60;
    const maxDuration = Math.min(
      activeProg?.durationMinutes ?? device.maxRuntimeMinutes,
      device.maxRuntimeMinutes
    );

    const elapsedMinutes = activeLog
      ? Math.max(0, Math.round((Date.now() - new Date(activeLog.startedAt).getTime()) / 60000))
      : 0;

    let shouldStop = false;
    let stopReason = '';
    let isSafetyAbort = false;

    if (!safety.passed) {
      shouldStop = true;
      isSafetyAbort = true;
      stopReason = `Safety interlock: ${safety.reasons.join('; ')}`;
    } else if (reading.soilMoisture >= maxMoisture) {
      shouldStop = true;
      stopReason = `Soil moisture reached target maximum (${reading.soilMoisture}% >= ${maxMoisture}%)`;
    } else if (elapsedMinutes >= maxDuration) {
      shouldStop = true;
      stopReason = `Maximum irrigation duration reached (${elapsedMinutes} min >= ${maxDuration} min)`;
    }

    if (shouldStop) {
      const { command } = enqueueValidatedCommand({
        userId: device.userId,
        device,
        action: isSafetyAbort ? 'EMERGENCY_STOP' : 'STOP_IRRIGATION',
        zoneId: reading.zoneId,
        programId: activeProg?.id ?? null,
        durationMinutes: null,
      });

      device.pumpStatus = isSafetyAbort ? 'fault' : 'idle';
      device.relayStates[reading.zoneId] = false;
      if (zone) zone.valveStatus = isSafetyAbort ? 'fault' : 'closed';

      if (activeProg) {
        activeProg.status = isSafetyAbort ? 'stopped' : 'completed';
      }

      if (activeLog) {
        const finalDuration = Math.max(1, elapsedMinutes);
        const estimatedLiters = Math.round(finalDuration * Math.max(reading.flowRateLpm || 38, 10));
        activeLog.endedAt = new Date().toISOString();
        activeLog.durationMinutes = finalDuration;
        activeLog.waterLiters = Math.max(activeLog.waterLiters, estimatedLiters);
        activeLog.endMoisture = reading.soilMoisture;
        activeLog.status = isSafetyAbort ? 'aborted_safety' : 'completed';
        activeLog.stopReason = stopReason;
        if (activeProg) {
          activeProg.totalWaterLiters += estimatedLiters;
        }
      }

      alertsCreated.push(
        createNotification({
          userId: device.userId,
          type: isSafetyAbort ? 'emergency' : 'irrigation_completed',
          severity: isSafetyAbort ? 'critical' : 'info',
          title: isSafetyAbort
            ? `Irrigation Aborted — ${zoneLabel}`
            : `Irrigation Completed — ${zoneLabel}`,
          message: stopReason,
          farmId: device.farmId,
          deviceId: device.id,
        })
      );

      return {
        action: isSafetyAbort ? 'EMERGENCY_STOP' : 'STOP',
        reason: stopReason,
        safety,
        command,
        alertsCreated,
      };
    }

    return {
      action: 'NONE',
      reason: `Irrigation continuing nominal (${reading.soilMoisture}% / target ${maxMoisture}%)`,
      safety,
      command: null,
      alertsCreated,
    };
  }

  // Pump is currently idle — evaluate automatic START rule
  const autoProgram: IrrigationProgram | undefined = matchingPrograms.find((p) => p.autoEnabled);
  const minThreshold = autoProgram?.moistureThresholdMin ?? zone?.moistureMin ?? 32;
  const maxThreshold = autoProgram?.moistureThresholdMax ?? zone?.moistureMax ?? 60;

  if (reading.soilMoisture > maxThreshold + 12) {
    alertsCreated.push(
      createNotification({
        userId: device.userId,
        type: 'high_moisture',
        severity: 'warning',
        title: `High Soil Moisture — ${zoneLabel}`,
        message: `Measured moisture ${reading.soilMoisture}% exceeds optimal ceiling (${maxThreshold}%). Check drainage.`,
        farmId: device.farmId,
        deviceId: device.id,
      })
    );
  }

  if (reading.soilMoisture < minThreshold) {
    if (!autoProgram) {
      alertsCreated.push(
        createNotification({
          userId: device.userId,
          type: 'low_moisture',
          severity: 'warning',
          title: `Low Soil Moisture — ${zoneLabel}`,
          message: `Moisture dropped to ${reading.soilMoisture}% (below ${minThreshold}%), but automatic irrigation is disabled.`,
          farmId: device.farmId,
          deviceId: device.id,
        })
      );
      return {
        action: 'NONE',
        reason: 'Soil moisture below threshold, automatic irrigation disabled',
        safety,
        command: null,
        alertsCreated,
      };
    }

    if (!safety.passed) {
      return {
        action: 'NONE',
        reason: `Automatic start blocked by safety interlock: ${safety.reasons.join('; ')}`,
        safety,
        command: null,
        alertsCreated,
      };
    }

    // All conditions satisfied -> START IRRIGATION deterministically
    const boundedDuration = Math.min(autoProgram.durationMinutes, device.maxRuntimeMinutes);
    const { command, duplicate } = enqueueValidatedCommand({
      userId: device.userId,
      device,
      action: 'START_IRRIGATION',
      zoneId: reading.zoneId,
      programId: autoProgram.id,
      durationMinutes: boundedDuration,
    });

    if (!duplicate) {
      device.pumpStatus = 'running';
      device.relayStates[reading.zoneId] = true;
      if (zone) zone.valveStatus = 'open';
      autoProgram.status = 'active';
      autoProgram.lastExecution = new Date().toISOString();

      const log: IrrigationHistoryLog = {
        id: generateId('hist'),
        userId: device.userId,
        farmId: device.farmId,
        zoneId: reading.zoneId,
        deviceId: device.id,
        programId: autoProgram.id,
        programName: autoProgram.name,
        triggerType: 'automatic',
        startedAt: new Date().toISOString(),
        endedAt: null,
        durationMinutes: 0,
        waterLiters: 0,
        startMoisture: reading.soilMoisture,
        endMoisture: null,
        status: 'running',
        stopReason: 'Automatic threshold trigger active',
        source: reading.source,
      };
      store.db.history.unshift(log);

      alertsCreated.push(
        createNotification({
          userId: device.userId,
          type: 'irrigation_started',
          severity: 'info',
          title: `Auto-Irrigation Started — ${zoneLabel}`,
          message: `Moisture ${reading.soilMoisture}% < ${minThreshold}%. Scheduled ${boundedDuration} min cycle on ${device.deviceUid}.`,
          farmId: device.farmId,
          deviceId: device.id,
        })
      );
    }

    return {
      action: 'START',
      reason: `Deterministic rule triggered: soilMoisture (${reading.soilMoisture}%) < threshold (${minThreshold}%) and all safety checks passed`,
      safety,
      command,
      alertsCreated,
    };
  }

  return {
    action: 'NONE',
    reason: 'Soil moisture within optimal band',
    safety,
    command: null,
    alertsCreated,
  };
}

/**
 * Generates ready-to-flash ESP32 C++ (Arduino/PlatformIO) safety-enforced firmware configuration
 * matching this exact device's ID, API endpoints, and local failsafe limits.
 */
export function generateEsp32FirmwareSnippet(
  device: StoredDevice,
  appUrl: string
): string {
  const cleanUrl = appUrl.replace(/\/+$/, '');
  return `// SmartFarm ESP32 Failsafe Irrigation Controller Firmware Config
// Device UID: ${device.deviceUid} (${device.name})
// Local Safety Interlocks enforced even when Wi-Fi / Cloud is offline.

#define SMARTFARM_API_BASE         "${cleanUrl}/api/esp32"
#define DEVICE_UID                 "${device.deviceUid}"
#define DEVICE_TOKEN               "<PASTE_YOUR_PROVISIONED_DEVICE_TOKEN>"

// Hardware-Enforced Local Safety Limits (Non-Overridable Offline)
#define MAX_PUMP_RUNTIME_SEC       ${device.maxRuntimeMinutes * 60}UL
#define MIN_WATER_TANK_PCT         ${device.minTankLevelPct}.0f
#define DRY_RUN_PROTECTION_ENABLED ${device.dryRunProtected ? 'true' : 'false'}
#define DRY_RUN_MIN_FLOW_LPM       1.0f
#define DRY_RUN_GRACE_SEC          15UL
#define TELEMETRY_INTERVAL_MS      60000UL
#define HEARTBEAT_INTERVAL_MS      30000UL

// Local Failsafe Loop Check (runs every 1000ms independent of cloud)
bool enforceLocalSafety(float tankPct, float flowLpm, bool sensorOk, unsigned long pumpElapsedSec) {
  if (!sensorOk) return false;                                     // Sensor disconnect lockout
  if (tankPct <= MIN_WATER_TANK_PCT) return false;                 // Low water tank protection
  if (pumpElapsedSec >= MAX_PUMP_RUNTIME_SEC) return false;        // Hard maximum runtime cutoff
  if (DRY_RUN_PROTECTION_ENABLED && pumpElapsedSec > DRY_RUN_GRACE_SEC && flowLpm < DRY_RUN_MIN_FLOW_LPM) {
    return false;                                                  // Dry-run pump cutoff
  }
  return true;
}

// HTTPS Endpoints (send headers: X-Device-Id, X-Device-Token)
// POST ${cleanUrl}/api/esp32/telemetry
// POST ${cleanUrl}/api/esp32/heartbeat
// GET  ${cleanUrl}/api/esp32/commands
// POST ${cleanUrl}/api/esp32/ack
// GET  ${cleanUrl}/api/esp32/status`;
}
