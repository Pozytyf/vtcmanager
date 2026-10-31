export interface Alert {
  id: string;
  type: "oil_change" | "insurance" | "inspection" | "license" | "document";
  title: string;
  message: string;
  severity: "warning" | "error";
  vehicleId?: string;
  driverId?: string;
  daysRemaining: number;
}

export interface AlertVehicle {
  id: string;
  model: string;
  plate_number: string;
  mileage: number;
  next_oil_change?: number | null;
  insurance_expiry?: string | null;
  technical_inspection_expiry?: string | null;
}

export interface AlertDriver {
  id: string;
  first_name: string;
  last_name: string;
  license_expiry?: string | null;
}

export interface AlertDocument {
  id: string;
  name: string;
  doc_type: string;
  expiry_date?: string | null;
  alert_days?: number | null;
}

/** Thresholds saved by the user in Settings (days before the deadline). */
export interface AlertThresholds {
  insurance_alert_days: number;
  inspection_alert_days: number;
  license_alert_days: number;
  push_enabled: boolean;
}

export const DEFAULT_ALERT_THRESHOLDS: AlertThresholds = {
  insurance_alert_days: 30,
  inspection_alert_days: 30,
  license_alert_days: 30,
  push_enabled: false,
};

/** Oil change is mileage-based; this km threshold is unchanged from the original behaviour. */
export const OIL_CHANGE_KM_THRESHOLD = 1000;
const ERROR_DAYS = 7;

function validDays(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 365 ? value : fallback;
}

export function normalizeThresholds(row: Partial<Record<keyof AlertThresholds, unknown>> | null | undefined): AlertThresholds {
  if (!row) return { ...DEFAULT_ALERT_THRESHOLDS };
  return {
    insurance_alert_days: validDays(row.insurance_alert_days, DEFAULT_ALERT_THRESHOLDS.insurance_alert_days),
    inspection_alert_days: validDays(row.inspection_alert_days, DEFAULT_ALERT_THRESHOLDS.inspection_alert_days),
    license_alert_days: validDays(row.license_alert_days, DEFAULT_ALERT_THRESHOLDS.license_alert_days),
    push_enabled: row.push_enabled === true,
  };
}

export function daysUntil(dateStr: string, today: Date): number {
  return Math.ceil((new Date(dateStr).getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function computeAlerts(
  input: { vehicles: AlertVehicle[]; drivers: AlertDriver[]; documents: AlertDocument[] },
  thresholds: AlertThresholds,
  today: Date,
): Alert[] {
  const list: Alert[] = [];

  for (const vehicle of input.vehicles) {
    const label = `${vehicle.model} (${vehicle.plate_number})`;
    if (vehicle.next_oil_change) {
      const kmRemaining = vehicle.next_oil_change - vehicle.mileage;
      if (kmRemaining <= OIL_CHANGE_KM_THRESHOLD) {
        list.push({
          id: `oil-${vehicle.id}`,
          type: "oil_change",
          title: "Vidange urgente",
          message: `${label} - ${kmRemaining <= 0 ? "Dépassée" : `${kmRemaining} km restants`}`,
          severity: kmRemaining <= 0 ? "error" : "warning",
          vehicleId: vehicle.id,
          daysRemaining: kmRemaining,
        });
      }
    }
    if (vehicle.insurance_expiry) {
      const d = daysUntil(vehicle.insurance_expiry, today);
      if (d <= thresholds.insurance_alert_days) {
        list.push({
          id: `insurance-${vehicle.id}`,
          type: "insurance",
          title: d <= 0 ? "Assurance expirée" : "Assurance bientôt expirée",
          message: `${label} - ${d <= 0 ? "Expirée" : `${d} jours restants`}`,
          severity: d <= ERROR_DAYS ? "error" : "warning",
          vehicleId: vehicle.id,
          daysRemaining: d,
        });
      }
    }
    if (vehicle.technical_inspection_expiry) {
      const d = daysUntil(vehicle.technical_inspection_expiry, today);
      if (d <= thresholds.inspection_alert_days) {
        list.push({
          id: `inspection-${vehicle.id}`,
          type: "inspection",
          title: d <= 0 ? "Contrôle technique expiré" : "Contrôle technique bientôt",
          message: `${label} - ${d <= 0 ? "Expiré" : `${d} jours restants`}`,
          severity: d <= ERROR_DAYS ? "error" : "warning",
          vehicleId: vehicle.id,
          daysRemaining: d,
        });
      }
    }
  }

  for (const driver of input.drivers) {
    if (!driver.license_expiry) continue;
    const d = daysUntil(driver.license_expiry, today);
    if (d <= thresholds.license_alert_days) {
      list.push({
        id: `license-${driver.id}`,
        type: "license",
        title: d <= 0 ? "Permis expiré" : "Permis bientôt expiré",
        message: `${driver.first_name} ${driver.last_name} - ${d <= 0 ? "Expiré" : `${d} jours restants`}`,
        severity: d <= ERROR_DAYS ? "error" : "warning",
        driverId: driver.id,
        daysRemaining: d,
      });
    }
  }

  for (const doc of input.documents) {
    if (!doc.expiry_date) continue;
    const d = daysUntil(doc.expiry_date, today);
    if (d <= (doc.alert_days || 30)) {
      list.push({
        id: `doc-${doc.id}`,
        type: "document",
        title: d <= 0 ? "Document expiré" : "Document bientôt expiré",
        message: `${doc.name} (${doc.doc_type}) - ${d <= 0 ? "Expiré" : `${d} jours restants`}`,
        severity: d <= ERROR_DAYS ? "error" : "warning",
        daysRemaining: d,
      });
    }
  }

  return list.sort((a, b) => {
    if (a.severity === "error" && b.severity !== "error") return -1;
    if (a.severity !== "error" && b.severity === "error") return 1;
    return a.daysRemaining - b.daysRemaining;
  });
}
