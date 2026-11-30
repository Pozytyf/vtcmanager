# Architecture Rules

- Vehicle GPS histories are recalculated by the `import_vehicle_gps_history` database function before mileage changes; the browser preview is never authoritative. Future GPS tracker providers reuse this private import/history model.
