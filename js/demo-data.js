/**
 * AEGIS Realistic Offline Demo Dataset: Chennai / Adyar River Flood Scenario
 * Includes 40 detections (3 rescue-critical rooftop/water survivors), 4 priority zones,
 * 3 hospitals, 4 shelters, 2 schools, 1 elderly-care center, 6 road segments, 3 GCPs,
 * flood depth polygons, 5 citizen reports, 16 ground-truth checkpoints, glossary, and edge specs.
 */
(function (global) {
  const DEFAULT_UAV_POSE = {
    lat: 13.0148,
    lon: 80.2245,
    altM: 128,
    yawDeg: 32,
    pitchDeg: -72,
    rollDeg: 1.2,
    timestamp: '2026-12-01T04:15:00Z'
  };

  const DEFAULT_INTRINSICS = {
    focalLengthMm: 24,
    sensorWidthMm: 36,
    sensorHeightMm: 20.25,
    imgWidth: 1920,
    imgHeight: 1080,
    k1: -0.042,
    k2: 0.011,
    p1: 0.0004,
    p2: -0.0002
  };

  // Seeded deterministic 40 detections mapped across Adyar River flood frames (0..300)
  // First 3 people are Rescue-Critical (rooftop / waist-deep water)
  const RAW_DETECTIONS = [
    // Rescue-Critical Survivors (3 rooftop / standing in floodwater)
    { id: 'DET-001', object_class: 'Person', rescueCritical: true, reason: 'Survivor stranded on submerged terrace roof', zoneId: 'Z-A', frameNumber: 24, bbox: { x: 420, y: 310, w: 34, h: 58 }, confidence: 0.96, source: 'UAV', poseShift: { dLat: 0.0012, dLon: -0.0018, yaw: 28, pitch: -70 } },
    { id: 'DET-002', object_class: 'Person', rescueCritical: true, reason: 'Elderly survivor waving from waterlogged 1st-floor ledge', zoneId: 'Z-B', frameNumber: 96, bbox: { x: 1120, y: 380, w: 36, h: 62 }, confidence: 0.94, source: 'UAV', poseShift: { dLat: -0.0015, dLon: 0.0024, yaw: 35, pitch: -72 } },
    { id: 'DET-003', object_class: 'Person', rescueCritical: true, reason: 'Person chest-deep in fast current near Adyar embankment', zoneId: 'Z-A', frameNumber: 168, bbox: { x: 760, y: 520, w: 32, h: 54 }, confidence: 0.91, source: 'UAV', poseShift: { dLat: 0.0004, dLon: 0.0009, yaw: 30, pitch: -71 } },

    // Additional People (12 more = 15 total people)
    { id: 'DET-004', object_class: 'Person', rescueCritical: false, zoneId: 'Z-A', frameNumber: 32, bbox: { x: 510, y: 490, w: 28, h: 48 }, confidence: 0.90, source: 'UAV', poseShift: { dLat: 0.0010, dLon: -0.0011, yaw: 28, pitch: -72 } },
    { id: 'DET-005', object_class: 'Person', rescueCritical: false, zoneId: 'Z-A', frameNumber: 45, bbox: { x: 640, y: 420, w: 26, h: 46 }, confidence: 0.88, source: 'UAV', poseShift: { dLat: 0.0014, dLon: -0.0005, yaw: 31, pitch: -72 } },
    { id: 'DET-006', object_class: 'Person', rescueCritical: false, zoneId: 'Z-B', frameNumber: 88, bbox: { x: 980, y: 610, w: 30, h: 50 }, confidence: 0.92, source: 'UAV', poseShift: { dLat: -0.0012, dLon: 0.0019, yaw: 34, pitch: -73 } },
    { id: 'DET-007', object_class: 'Person', rescueCritical: false, zoneId: 'Z-B', frameNumber: 110, bbox: { x: 1290, y: 540, w: 29, h: 49 }, confidence: 0.89, source: 'UAV', poseShift: { dLat: -0.0018, dLon: 0.0029, yaw: 36, pitch: -71 } },
    { id: 'DET-008', object_class: 'Person', rescueCritical: false, zoneId: 'Z-B', frameNumber: 122, bbox: { x: 1410, y: 470, w: 27, h: 47 }, confidence: 0.87, source: 'UAV', poseShift: { dLat: -0.0021, dLon: 0.0033, yaw: 33, pitch: -72 } },
    { id: 'DET-009', object_class: 'Person', rescueCritical: false, zoneId: 'Z-C', frameNumber: 150, bbox: { x: 350, y: 670, w: 28, h: 46 }, confidence: 0.85, source: 'UAV', poseShift: { dLat: -0.0034, dLon: -0.0026, yaw: 26, pitch: -73 } },
    { id: 'DET-010', object_class: 'Person', rescueCritical: false, zoneId: 'Z-C', frameNumber: 175, bbox: { x: 580, y: 710, w: 26, h: 45 }, confidence: 0.86, source: 'UAV', poseShift: { dLat: -0.0030, dLon: -0.0019, yaw: 29, pitch: -72 } },
    { id: 'DET-011', object_class: 'Person', rescueCritical: false, zoneId: 'Z-C', frameNumber: 192, bbox: { x: 890, y: 690, w: 27, h: 46 }, confidence: 0.84, source: 'UAV', poseShift: { dLat: -0.0027, dLon: -0.0012, yaw: 30, pitch: -74 } },
    { id: 'DET-012', object_class: 'Person', rescueCritical: false, zoneId: 'Z-D', frameNumber: 220, bbox: { x: 1140, y: 740, w: 28, h: 48 }, confidence: 0.91, source: 'UAV', poseShift: { dLat: 0.0031, dLon: 0.0035, yaw: 38, pitch: -72 } },
    { id: 'DET-013', object_class: 'Person', rescueCritical: false, zoneId: 'Z-D', frameNumber: 245, bbox: { x: 1490, y: 620, w: 25, h: 44 }, confidence: 0.83, source: 'UAV', poseShift: { dLat: 0.0036, dLon: 0.0041, yaw: 37, pitch: -71 } },
    { id: 'DET-014', object_class: 'Person', rescueCritical: false, zoneId: 'Z-A', frameNumber: 265, bbox: { x: 690, y: 360, w: 27, h: 47 }, confidence: 0.90, source: 'UAV', poseShift: { dLat: 0.0017, dLon: -0.0014, yaw: 32, pitch: -72 } },
    { id: 'DET-015', object_class: 'Person', rescueCritical: false, zoneId: 'Z-B', frameNumber: 285, bbox: { x: 1050, y: 440, w: 29, h: 50 }, confidence: 0.79, source: 'UAV', poseShift: { dLat: -0.0009, dLon: 0.0021, yaw: 34, pitch: -73 } },

    // Vehicles (10 detections)
    { id: 'DET-016', object_class: 'Vehicle', rescueCritical: false, zoneId: 'Z-A', frameNumber: 18, bbox: { x: 310, y: 580, w: 88, h: 52 }, confidence: 0.95, source: 'UAV', poseShift: { dLat: 0.0008, dLon: -0.0022, yaw: 30, pitch: -72 } },
    { id: 'DET-017', object_class: 'Vehicle', rescueCritical: false, zoneId: 'Z-A', frameNumber: 54, bbox: { x: 840, y: 610, w: 94, h: 54 }, confidence: 0.93, source: 'UAV', poseShift: { dLat: 0.0015, dLon: -0.0009, yaw: 32, pitch: -71 } },
    { id: 'DET-018', object_class: 'Vehicle', rescueCritical: false, zoneId: 'Z-B', frameNumber: 102, bbox: { x: 1180, y: 650, w: 96, h: 56 }, confidence: 0.91, source: 'UAV', poseShift: { dLat: -0.0016, dLon: 0.0025, yaw: 35, pitch: -72 } },
    { id: 'DET-019', object_class: 'Vehicle', rescueCritical: false, zoneId: 'Z-B', frameNumber: 136, bbox: { x: 1460, y: 580, w: 86, h: 50 }, confidence: 0.89, source: 'UAV', poseShift: { dLat: -0.0020, dLon: 0.0031, yaw: 34, pitch: -72 } },
    { id: 'DET-020', object_class: 'Vehicle', rescueCritical: false, zoneId: 'Z-C', frameNumber: 162, bbox: { x: 470, y: 780, w: 92, h: 52 }, confidence: 0.87, source: 'UAV', poseShift: { dLat: -0.0032, dLon: -0.0021, yaw: 28, pitch: -73 } },
    { id: 'DET-021', object_class: 'Vehicle', rescueCritical: false, zoneId: 'Z-C', frameNumber: 184, bbox: { x: 740, y: 810, w: 90, h: 50 }, confidence: 0.86, source: 'UAV', poseShift: { dLat: -0.0029, dLon: -0.0014, yaw: 29, pitch: -72 } },
    { id: 'DET-022', object_class: 'Vehicle', rescueCritical: false, zoneId: 'Z-D', frameNumber: 214, bbox: { x: 1020, y: 820, w: 88, h: 50 }, confidence: 0.90, source: 'UAV', poseShift: { dLat: 0.0028, dLon: 0.0031, yaw: 36, pitch: -72 } },
    { id: 'DET-023', object_class: 'Vehicle', rescueCritical: false, zoneId: 'Z-D', frameNumber: 252, bbox: { x: 1580, y: 710, w: 92, h: 54 }, confidence: 0.88, source: 'UAV', poseShift: { dLat: 0.0038, dLon: 0.0044, yaw: 37, pitch: -71 } },
    { id: 'DET-024', object_class: 'Vehicle', rescueCritical: false, zoneId: 'Z-A', frameNumber: 274, bbox: { x: 560, y: 510, w: 84, h: 48 }, confidence: 0.85, source: 'Satellite', poseShift: { dLat: 0.0011, dLon: -0.0016, yaw: 31, pitch: -73 } },
    { id: 'DET-025', object_class: 'Vehicle', rescueCritical: false, zoneId: 'Z-B', frameNumber: 290, bbox: { x: 1320, y: 490, w: 90, h: 52 }, confidence: 0.82, source: 'UAV', poseShift: { dLat: -0.0011, dLon: 0.0027, yaw: 33, pitch: -72 } },

    // Buildings (15 detections)
    { id: 'DET-026', object_class: 'Building', rescueCritical: false, damage: 'Major', zoneId: 'Z-A', frameNumber: 12, bbox: { x: 260, y: 240, w: 190, h: 150 }, confidence: 0.97, source: 'UAV', poseShift: { dLat: 0.0013, dLon: -0.0020, yaw: 29, pitch: -72 } },
    { id: 'DET-027', object_class: 'Building', rescueCritical: false, damage: 'Destroyed', zoneId: 'Z-A', frameNumber: 40, bbox: { x: 590, y: 260, w: 175, h: 145 }, confidence: 0.95, source: 'UAV', poseShift: { dLat: 0.0016, dLon: -0.0012, yaw: 30, pitch: -72 } },
    { id: 'DET-028', object_class: 'Building', rescueCritical: false, damage: 'Major', zoneId: 'Z-A', frameNumber: 68, bbox: { x: 890, y: 290, w: 185, h: 150 }, confidence: 0.94, source: 'Satellite', poseShift: { dLat: 0.0009, dLon: -0.0004, yaw: 31, pitch: -71 } },
    { id: 'DET-029', object_class: 'Building', rescueCritical: false, damage: 'Major', zoneId: 'Z-B', frameNumber: 92, bbox: { x: 1080, y: 310, w: 205, h: 160 }, confidence: 0.96, source: 'UAV', poseShift: { dLat: -0.0014, dLon: 0.0022, yaw: 34, pitch: -72 } },
    { id: 'DET-030', object_class: 'Building', rescueCritical: false, damage: 'Destroyed', zoneId: 'Z-B', frameNumber: 116, bbox: { x: 1360, y: 340, w: 180, h: 145 }, confidence: 0.93, source: 'SAR', poseShift: { dLat: -0.0019, dLon: 0.0030, yaw: 35, pitch: -72 } },
    { id: 'DET-031', object_class: 'Building', rescueCritical: false, damage: 'Minor', zoneId: 'Z-B', frameNumber: 142, bbox: { x: 1520, y: 420, w: 170, h: 140 }, confidence: 0.91, source: 'Satellite', poseShift: { dLat: -0.0023, dLon: 0.0035, yaw: 34, pitch: -73 } },
    { id: 'DET-032', object_class: 'Building', rescueCritical: false, damage: 'Minor', zoneId: 'Z-C', frameNumber: 158, bbox: { x: 310, y: 460, w: 165, h: 135 }, confidence: 0.90, source: 'SAR', poseShift: { dLat: -0.0035, dLon: -0.0024, yaw: 27, pitch: -72 } },
    { id: 'DET-033', object_class: 'Building', rescueCritical: false, damage: 'Major', zoneId: 'Z-C', frameNumber: 180, bbox: { x: 640, y: 500, w: 185, h: 145 }, confidence: 0.92, source: 'UAV', poseShift: { dLat: -0.0028, dLon: -0.0016, yaw: 29, pitch: -72 } },
    { id: 'DET-034', object_class: 'Building', rescueCritical: false, damage: 'None', zoneId: 'Z-C', frameNumber: 204, bbox: { x: 920, y: 530, w: 160, h: 130 }, confidence: 0.94, source: 'Satellite', poseShift: { dLat: -0.0025, dLon: -0.0009, yaw: 30, pitch: -72 } },
    { id: 'DET-035', object_class: 'Building', rescueCritical: false, damage: 'Minor', zoneId: 'Z-D', frameNumber: 228, bbox: { x: 1190, y: 560, w: 175, h: 140 }, confidence: 0.89, source: 'UAV', poseShift: { dLat: 0.0030, dLon: 0.0033, yaw: 36, pitch: -72 } },
    { id: 'DET-036', object_class: 'Building', rescueCritical: false, damage: 'None', zoneId: 'Z-D', frameNumber: 248, bbox: { x: 1480, y: 490, w: 165, h: 135 }, confidence: 0.92, source: 'Satellite', poseShift: { dLat: 0.0035, dLon: 0.0040, yaw: 37, pitch: -71 } },
    { id: 'DET-037', object_class: 'Building', rescueCritical: false, damage: 'Minor', zoneId: 'Z-D', frameNumber: 262, bbox: { x: 810, y: 380, w: 170, h: 138 }, confidence: 0.88, source: 'SAR', poseShift: { dLat: 0.0026, dLon: 0.0028, yaw: 35, pitch: -72 } },
    { id: 'DET-038', object_class: 'Building', rescueCritical: false, damage: 'Major', zoneId: 'Z-A', frameNumber: 278, bbox: { x: 440, y: 390, w: 195, h: 155 }, confidence: 0.95, source: 'UAV', poseShift: { dLat: 0.0011, dLon: -0.0019, yaw: 30, pitch: -72 } },
    { id: 'DET-039', object_class: 'Building', rescueCritical: false, damage: 'Major', zoneId: 'Z-B', frameNumber: 294, bbox: { x: 1120, y: 410, w: 185, h: 150 }, confidence: 0.93, source: 'UAV', poseShift: { dLat: -0.0013, dLon: 0.0024, yaw: 34, pitch: -72 } },
    { id: 'DET-040', object_class: 'Building', rescueCritical: false, damage: 'Minor', zoneId: 'Z-C', frameNumber: 298, bbox: { x: 760, y: 610, w: 160, h: 132 }, confidence: 0.74, source: 'SAR', poseShift: { dLat: -0.0029, dLon: -0.0015, yaw: 28, pitch: -73 } }
  ];

  // Raw uncalibrated systematic offset (~10.9m E, ~5.6m N => ~12.2m mean error before GCP!)
  const SYSTEMATIC_DRIFT = { eastM: 10.6, northM: 5.8 };

  const ZONES = [
    {
      id: 'Z-A',
      name: 'Zone A – Saidapet Riverbank',
      priority: 'Critical',
      color: '#ef4444',
      center: [13.0165, 80.2225],
      polygon: [
        [13.0195, 80.2185], [13.0195, 80.2260],
        [13.0135, 80.2260], [13.0135, 80.2185]
      ],
      populationAtRisk: 1850,
      vulnerability: 0.91,
      damageSeverity: 0.93,
      urgency: 0.96,
      accessibility: 0.28,
      avgFloodDepthM: 1.85,
      buildingsFlooded: 19,
      areaKm2: 1.42,
      goldenHourSec: 2340,
      primarySource: 'UAV + SAR (Cloud-Gap Fallback)',
      cloudCoverPct: 78,
      landingSpace: false,
      sarConfidence: 0.93,
      uavConfidence: 0.95,
      satConfidence: 0.54
    },
    {
      id: 'Z-B',
      name: 'Zone B – Kotturpuram Lowlands',
      priority: 'High',
      color: '#f97316',
      center: [13.0132, 80.2290],
      polygon: [
        [13.0160, 80.2262], [13.0160, 80.2335],
        [13.0102, 80.2335], [13.0102, 80.2262]
      ],
      populationAtRisk: 1420,
      vulnerability: 0.84,
      damageSeverity: 0.82,
      urgency: 0.88,
      accessibility: 0.36,
      avgFloodDepthM: 1.45,
      buildingsFlooded: 14,
      areaKm2: 1.18,
      goldenHourSec: 3420,
      primarySource: 'UAV + Optical Satellite',
      cloudCoverPct: 32,
      landingSpace: true,
      sarConfidence: 0.89,
      uavConfidence: 0.94,
      satConfidence: 0.86
    },
    {
      id: 'Z-C',
      name: 'Zone C – Jafferkhanpet Basin',
      priority: 'Medium',
      color: '#f59e0b',
      center: [13.0102, 80.2202],
      polygon: [
        [13.0132, 80.2165], [13.0132, 80.2242],
        [13.0072, 80.2242], [13.0072, 80.2165]
      ],
      populationAtRisk: 860,
      vulnerability: 0.65,
      damageSeverity: 0.58,
      urgency: 0.64,
      accessibility: 0.58,
      avgFloodDepthM: 0.85,
      buildingsFlooded: 7,
      areaKm2: 0.92,
      goldenHourSec: 5100,
      primarySource: 'SAR (Heavy Cloud Fallback)',
      cloudCoverPct: 86,
      landingSpace: true,
      sarConfidence: 0.88,
      uavConfidence: 0.85,
      satConfidence: 0.41
    },
    {
      id: 'Z-D',
      name: 'Zone D – Guindy High Ground',
      priority: 'Low',
      color: '#10b981',
      center: [13.0190, 80.2315],
      polygon: [
        [13.0220, 80.2280], [13.0220, 80.2355],
        [13.0162, 80.2355], [13.0162, 80.2280]
      ],
      populationAtRisk: 310,
      vulnerability: 0.35,
      damageSeverity: 0.28,
      urgency: 0.32,
      accessibility: 0.84,
      avgFloodDepthM: 0.32,
      buildingsFlooded: 2,
      areaKm2: 0.64,
      goldenHourSec: 7200,
      primarySource: 'Optical Satellite + UAV',
      cloudCoverPct: 18,
      landingSpace: true,
      sarConfidence: 0.82,
      uavConfidence: 0.91,
      satConfidence: 0.90
    }
  ];

  const FACILITIES = [
    // 3 Hospitals
    { id: 'H-1', type: 'Hospital', name: 'Saidapet Govt Peripheral Hospital', lat: 13.0212, lon: 80.2248, accessible: true, bedsAvailable: 42, etaMin: 9 },
    { id: 'H-2', type: 'Hospital', name: 'Adyar Cancer & Trauma Wing', lat: 13.0086, lon: 80.2348, accessible: true, bedsAvailable: 28, etaMin: 14 },
    { id: 'H-3', type: 'Hospital', name: 'Kotturpuram Community Clinic', lat: 13.0124, lon: 80.2275, accessible: false, bedsAvailable: 12, etaMin: null },
    // 4 Shelters
    { id: 'S-1', type: 'Shelter', name: 'Guindy Anna University Relief Camp', lat: 13.0188, lon: 80.2342, capacity: 650, occupied: 410, foodDays: 4.5, medicalStock: 'Adequate', accessible: true },
    { id: 'S-2', type: 'Shelter', name: 'T.Nagar Corporation School Shelter', lat: 13.0242, lon: 80.2282, capacity: 500, occupied: 465, foodDays: 2.1, medicalStock: 'Low', accessible: true },
    { id: 'S-3', type: 'Shelter', name: 'Velachery Indoor Stadium Camp', lat: 13.0058, lon: 80.2295, capacity: 800, occupied: 320, foodDays: 5.0, medicalStock: 'Adequate', accessible: true },
    { id: 'S-4', type: 'Shelter', name: 'Jafferkhanpet Community Hall', lat: 13.0094, lon: 80.2178, capacity: 350, occupied: 290, foodDays: 1.5, medicalStock: 'Critical', accessible: false },
    // Fire Station
    { id: 'F-1', type: 'FireStation', name: 'Guindy Fire & Rescue Depot', lat: 13.0168, lon: 80.2155, units: 4, accessible: true },
    // 2 Schools (Vulnerability layer)
    { id: 'V-1', type: 'School', name: 'Govt Higher Secondary School, Saidapet', lat: 13.0155, lon: 80.2218, vulnerableCount: 180, status: 'Waterlogged Ground Floor' },
    { id: 'V-2', type: 'School', name: 'Little Flower Primary School, Kottur', lat: 13.0118, lon: 80.2308, vulnerableCount: 125, status: 'Dry Upper Floor' },
    // 1 Elderly-care center (Vulnerability layer)
    { id: 'V-3', type: 'ElderlyCare', name: 'Shanti Senior Care Home, Adyar', lat: 13.0141, lon: 80.2252, vulnerableCount: 64, status: 'Isolated – Boat Required' }
  ];

  const ROADS = [
    { id: 'R-1', name: 'Maraimalai Adigalar Bridge (Saidapet)', status: 'Flooded', depthM: 1.4, lengthKm: 1.1, thresholdM: 0.4, coords: [[13.0182, 80.2210], [13.0160, 80.2225], [13.0142, 80.2238]] },
    { id: 'R-2', name: 'Kotturpuram Canal Road', status: 'Flooded', depthM: 1.1, lengthKm: 1.4, thresholdM: 0.5, coords: [[13.0148, 80.2260], [13.0132, 80.2288], [13.0115, 80.2318]] },
    { id: 'R-3', name: 'Jafferkhanpet River Bund Rd', status: 'Flooded', depthM: 0.9, lengthKm: 1.2, thresholdM: 0.45, coords: [[13.0125, 80.2172], [13.0102, 80.2200], [13.0085, 80.2232]] },
    { id: 'R-4', name: 'Anna Salai Arterial (Guindy–Saidapet)', status: 'Accessible', depthM: 0.15, lengthKm: 1.9, thresholdM: 1.2, coords: [[13.0225, 80.2195], [13.0205, 80.2240], [13.0185, 80.2295]] },
    { id: 'R-5', name: 'Sardar Patel Rd Corridor', status: 'Accessible', depthM: 0.10, lengthKm: 1.7, thresholdM: 1.3, coords: [[13.0185, 80.2295], [13.0145, 80.2345], [13.0092, 80.2348]] },
    { id: 'R-6', name: 'Velachery Bypass High-Link', status: 'Accessible', depthM: 0.22, lengthKm: 1.6, thresholdM: 0.95, coords: [[13.0092, 80.2348], [13.0062, 80.2298], [13.0072, 80.2235]] }
  ];

  const SAFE_CORRIDORS = [
    { id: 'SC-1', name: 'NDRF Boat/Truck Corridor Alpha', from: 'Guindy Fire Depot', to: 'Zone A Staging', coords: [[13.0168, 80.2155], [13.0205, 80.2240], [13.0188, 80.2225]] },
    { id: 'SC-2', name: 'Medical Evac Corridor Beta', from: 'Zone B Helipad', to: 'Adyar Trauma Wing', coords: [[13.0132, 80.2290], [13.0145, 80.2345], [13.0086, 80.2348]] }
  ];

  const FLOOD_POLYGONS = [
    { id: 'FP-1', name: 'Adyar River Main Spillway', depthM: 2.1, coords: [[13.0172, 80.2162], [13.0185, 80.2222], [13.0155, 80.2295], [13.0130, 80.2340], [13.0102, 80.2315], [13.0124, 80.2225], [13.0138, 80.2165]] },
    { id: 'FP-2', name: 'Saidapet Low-Lying Pocket', depthM: 1.5, coords: [[13.0188, 80.2192], [13.0190, 80.2245], [13.0152, 80.2248], [13.0148, 80.2195]] },
    { id: 'FP-3', name: 'Kotturpuram Backwater', depthM: 1.1, coords: [[13.0145, 80.2268], [13.0148, 80.2325], [13.0108, 80.2328], [13.0106, 80.2270]] }
  ];

  const CITIZEN_REPORTS = [
    { id: 'CR-101', reporter: 'Karthik R.', message: '4 people stranded on rooftop near Saidapet Maraimalai bridge, water above 1st floor!', lat: 13.0168, lon: 80.2219, timestamp: '2026-12-01T04:12:00Z', zoneId: 'Z-A', tag: 'Citizen', status: 'Verified', reason: 'Corroborated by UAV rooftop detection DET-001 & SAR flood depth 1.85m.' },
    { id: 'CR-102', reporter: 'Meenakshi S.', message: 'Shanti Senior Care Home ground floor flooded, 60+ elderly need boat evacuation urgently.', lat: 13.0141, lon: 80.2252, timestamp: '2026-12-01T04:14:20Z', zoneId: 'Z-B', tag: 'Citizen', status: 'Verified', reason: 'Matches Elderly Care facility V-3 & UAV DET-002 nearby.' },
    { id: 'CR-103', reporter: 'Anonymous Forward', message: 'Guindy Anna Salai flyover collapsed completely, no ambulances can pass.', lat: 13.0205, lon: 80.2240, timestamp: '2026-12-01T04:10:05Z', zoneId: 'Z-D', tag: 'Citizen', status: 'Contradicted', reason: 'Contradicted by high-res UAV & Sentinel-2 optical pass showing R-4 clear with 0.15m runoff.' },
    { id: 'CR-104', reporter: 'Prakash V.', message: 'Water entering Jafferkhanpet school compound, power transformer sparking.', lat: 13.0105, lon: 80.2198, timestamp: '2026-12-01T04:16:40Z', zoneId: 'Z-C', tag: 'Citizen', status: 'Verified', reason: 'SAR backscatter confirms 0.9m inundation along Jafferkhanpet Bund.' },
    { id: 'CR-105', reporter: 'Divya N.', message: 'Heard distress whistles near Adyar east park trees, unclear visibility due to rain.', lat: 13.0112, lon: 80.2339, timestamp: '2026-12-01T04:18:10Z', zoneId: 'Z-B', tag: 'Citizen', status: 'Unverified', reason: 'Under cloud/tree canopy; flagged for suggested next UAV sweep.' }
  ];

  const GLOSSARY_TERMS = [
    { term: 'UAV', full: 'Unmanned Aerial Vehicle', desc: 'Low-altitude drone platform capturing high-resolution RGB/thermal imagery and GNSS/IMU pose telemetry over localized disaster pockets.' },
    { term: 'Multimodal', full: 'Multimodal AI & Sensing', desc: 'Fusing distinct data modalities—video frames, SAR radar backscatter, text citizen reports, and tabular GIS infrastructure—into unified reasoning.' },
    { term: 'Multi-temporal', full: 'Multi-temporal Change Detection', desc: 'Comparing pre-disaster baseline satellite/aerial imagery against post-disaster acquisitions to isolate newly inundated pixels and structural collapse.' },
    { term: 'Multisource', full: 'Multisource Earth Observation', desc: 'Combining optical satellites (Cartosat/Sentinel-2), C-band SAR (EOS-04/Sentinel-1), UAV feeds, GIS networks, and crowdsourced alerts.' },
    { term: 'Agentic AI', full: 'Agentic AI Multi-Agent System', desc: 'Specialized autonomous reasoning agents (Vision, Geo, Critic, Planner, Comms) coordinated to perceive, critique conflicts, and plan actions with HITL oversight.' },
    { term: 'Georeferencing', full: 'Direct Sensor Georeferencing', desc: 'Projecting 2D image pixel detections onto WGS84 Earth coordinates via pinhole intrinsics, 3D attitude rotation matrices, and ray-ground intersection.' },
    { term: 'Camera Intrinsics', full: 'Camera Intrinsic Matrix (K)', desc: 'Internal optical parameters—focal length, sensor dimensions, principal point, and radial/tangential lens distortion—mapping pixels to 3D camera rays.' },
    { term: 'Inference Pipeline', full: 'Edge-to-Cloud Inference Pipeline', desc: 'Sequential processing stages: Frame Extraction → Preprocessing → Detection → Classification → Georeferencing → Damage Scoring → Actionable Output.' },
    { term: 'SAR', full: 'Synthetic Aperture Radar', desc: 'Active microwave Earth observation sensor that penetrates monsoon cloud cover and operates day or night, ideal for detecting standing floodwater.' },
    { term: 'Geospatial Information', full: 'GIS Context Layers', desc: 'Vector and raster datasets of road networks, hospitals, shelters, elevation, population density, and critical vulnerable facilities.' }
  ];

  const EDGE_MODELS = [
    { name: 'YOLOv8s (FP32 Cloud)', format: 'PyTorch FP32', sizeMb: 44.8, fpsJetson: 11, latencyMs: 91, ramMb: 1180, map50: 0.91 },
    { name: 'YOLOv8n (FP16 GPU)', format: 'TensorRT FP16', sizeMb: 12.6, fpsJetson: 28, latencyMs: 36, ramMb: 540, map50: 0.87 },
    { name: 'YOLOv8n (ONNX INT8)', format: 'ONNX Runtime INT8', sizeMb: 6.2, fpsJetson: 38, latencyMs: 26, ramMb: 310, map50: 0.85 },
    { name: 'YOLOv8n (TFLite INT8)', format: 'TFLite EdgeTPU', sizeMb: 3.8, fpsJetson: 46, latencyMs: 21, ramMb: 215, map50: 0.83 }
  ];

  const EDGE_HARDWARE = [
    { name: 'NVIDIA Jetson Nano (4GB)', accelerator: '128-core Maxwell GPU', fps: '28–38 FPS', power: '10 W', notes: 'Ideal for UAV companion computer running ONNX/TensorRT.' },
    { name: 'Raspberry Pi 5 + Coral USB TPU', accelerator: 'Edge TPU (4 TOPS)', fps: '42–46 FPS', power: '8.5 W', notes: 'Ultra-low power TFLite INT8 rooftop survivor detector.' },
    { name: 'Qualcomm RB5 Flight', accelerator: 'Hexagon DSP + Adreno', fps: '52 FPS', power: '7.5 W', notes: 'Integrated flight controller + onboard real-time privacy blurring.' }
  ];

  const EDGE_PYTHON_SCRIPT = `#!/usr/bin/env python3
"""
AEGIS Onboard Edge Inference Script (YOLOv8-nano + ONNX Runtime)
Target: Jetson Nano / Raspberry Pi 5 + Coral / Qualcomm RB5
Includes privacy blurring for faces & license plates + rescue-critical flagging.
"""
import time, json, cv2, numpy as np
import onnxruntime as ort

CLASSES = ["Person", "Vehicle", "Building"]
SESSION = ort.InferenceSession("aegis_yolov8n_int8.onnx", providers=["CUDAExecutionProvider", "CPUExecutionProvider"])

def blur_roi(frame, x, y, w, h, ratio_y=(0.0, 0.25)):
    y1 = max(0, int(y + h * ratio_y[0]))
    y2 = min(frame.shape[0], int(y + h * ratio_y[1]))
    x1, x2 = max(0, int(x)), min(frame.shape[1], int(x + w))
    if x2 > x1 and y2 > y1:
        frame[y1:y2, x1:x2] = cv2.GaussianBlur(frame[y1:y2, x1:x2], (23, 23), 15)

def infer_frame(frame, water_mask, privacy=True):
    t0 = time.perf_counter()
    inp = cv2.resize(frame, (640, 640)).transpose(2, 0, 1)[None].astype(np.float32) / 255.0
    outputs = SESSION.run(None, {SESSION.get_inputs()[0].name: inp})[0]
    detections = []
    for row in outputs[0]:
        conf = float(row[4])
        if conf < 0.45:
            continue
        cls_id = int(np.argmax(row[5:]))
        cls_name = CLASSES[cls_id] if cls_id < len(CLASSES) else "Person"
        x, y, w, h = map(int, row[:4])
        rescue_critical = (cls_name == "Person") and (water_mask[min(y + h, water_mask.shape[0]-1), x] > 0)
        if privacy and cls_name == "Person":
            blur_roi(frame, x, y, w, h, (0.0, 0.28))  # Face blur
        elif privacy and cls_name == "Vehicle":
            blur_roi(frame, x, y, w, h, (0.65, 0.95)) # Plate blur
        detections.append({
            "object_class": cls_name,
            "bbox": {"x": x, "y": y, "w": w, "h": h},
            "confidence": round(conf, 3),
            "rescue_critical": bool(rescue_critical)
        })
    latency_ms = (time.perf_counter() - t0) * 1000
    return detections, round(latency_ms, 2)

if __name__ == "__main__":
    cap = cv2.VideoCapture("uav_flood_stream.mp4")
    ok, frame = cap.read()
    if ok:
        dummy_water = np.zeros(frame.shape[:2], dtype=np.uint8)
        dets, ms = infer_frame(frame, dummy_water, privacy=True)
        print(json.dumps({"latency_ms": ms, "detections": dets}, indent=2))
`;

  /**
   * Build initial georeferenced detections + 3 GCP landmarks + 16 ground-truth accuracy checkpoints.
   * Uses AEGIS_MATH.pixelToGeo so every coordinate is computed live from intrinsics & pose!
   */
  function buildScenarioData(pose = DEFAULT_UAV_POSE, intrinsics = DEFAULT_INTRINSICS, options = {}) {
    const detections = RAW_DETECTIONS.map((raw) => {
      const localPose = {
        ...pose,
        lat: pose.lat + raw.poseShift.dLat,
        lon: pose.lon + raw.poseShift.dLon,
        yawDeg: raw.poseShift.yaw,
        pitchDeg: raw.poseShift.pitch
      };
      const px = raw.bbox.x + raw.bbox.w / 2;
      const py = raw.bbox.y + raw.bbox.h / 2;
      const geo = global.AEGIS_MATH.pixelToGeo(px, py, localPose, intrinsics, options);

      // Simulate slight uncalibrated GNSS+boresight bias before GCP correction
      const biased = global.AEGIS_MATH.offsetLatLon(
        geo.lat,
        geo.lon,
        options.gcpCorrection?.active ? 0 : SYSTEMATIC_DRIFT.eastM,
        options.gcpCorrection?.active ? 0 : SYSTEMATIC_DRIFT.northM
      );

      const secOffset = Math.floor(raw.frameNumber / 10);
      const ts = new Date(Date.parse(pose.timestamp) + secOffset * 1000).toISOString();

      return {
        ...raw,
        pose: localPose,
        latitude: Number(biased.lat.toFixed(6)),
        longitude: Number(biased.lon.toFixed(6)),
        rawLat: geo.lat,
        rawLon: geo.lon,
        timestamp: ts,
        uncertainty_m: geo.uncertaintyM,
        semiMajorM: geo.semiMajorM,
        semiMinorM: geo.semiMinorM,
        azimuthDeg: geo.azimuthDeg,
        offNadirDeg: geo.offNadirDeg,
        geoMode: geo.mode
      };
    });

    // 3 Ground Control Point (GCP) Landmarks with known surveyed coordinates
    const gcps = [
      { id: 'GCP-1', name: 'Saidapet Bridge Junction', detRef: 'DET-026', predictedLat: detections[25].latitude, predictedLon: detections[25].longitude, trueLat: detections[25].rawLat, trueLon: detections[25].rawLon, selected: true },
      { id: 'GCP-2', name: 'Kotturpuram Temple Gopuram', detRef: 'DET-029', predictedLat: detections[28].latitude, predictedLon: detections[28].longitude, trueLat: detections[28].rawLat, trueLon: detections[28].rawLon, selected: true },
      { id: 'GCP-3', name: 'Guindy Overhead Water Tank', detRef: 'DET-036', predictedLat: detections[35].latitude, predictedLon: detections[35].longitude, trueLat: detections[35].rawLat, trueLon: detections[35].rawLon, selected: true }
    ];

    // 16 Ground Truth Accuracy Checkpoints with realistic residual noise (~6.5m residual after GCP, ~12.2m before GCP)
    const residualPattern = [
      [4.2, -3.1], [-5.1, 2.8], [6.4, 3.2], [-3.8, -4.5],
      [5.5, -2.1], [-6.2, 4.1], [2.9, 5.4], [-4.4, -3.7],
      [7.1, 2.4], [-3.1, 4.9], [5.8, -4.2], [-5.5, -2.9],
      [4.0, 5.1], [-6.8, 1.9], [3.5, -5.2], [-2.7, 4.3]
    ];

    const groundTruths = residualPattern.map((res, idx) => {
      const det = detections[idx];
      const gtCoord = global.AEGIS_MATH.offsetLatLon(det.rawLat, det.rawLon, res[0], res[1]);
      return {
        detectionId: det.id,
        label: `${det.object_class} #${idx + 1} (${det.zoneId})`,
        trueLat: Number(gtCoord.lat.toFixed(6)),
        trueLon: Number(gtCoord.lon.toFixed(6))
      };
    });

    return { detections, gcps, groundTruths };
  }

  global.AEGIS_DEMO = {
    DEFAULT_UAV_POSE,
    DEFAULT_INTRINSICS,
    ZONES,
    FACILITIES,
    ROADS,
    SAFE_CORRIDORS,
    FLOOD_POLYGONS,
    CITIZEN_REPORTS,
    GLOSSARY_TERMS,
    EDGE_MODELS,
    EDGE_HARDWARE,
    EDGE_PYTHON_SCRIPT,
    SYSTEMATIC_DRIFT,
    buildScenarioData
  };
})(window);
