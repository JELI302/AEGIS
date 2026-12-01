/**
 * AEGIS Real-Time Georeferencing & Spatial Error Math Engine
 * Implements: Pinhole Camera Model + Brown-Conrady Undistortion + 3D Attitude Rotation
 * + Ray-Ground Intersection + Uncertainty Ellipse Propagation + GCP Calibration + Haversine.
 */
(function (global) {
  const EARTH_R = 6371000; // meters
  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;

  function toRad(deg) { return deg * DEG2RAD; }
  function toDeg(rad) { return rad * RAD2DEG; }

  /** Haversine distance in meters between two WGS84 coordinates */
  function haversineMeters(lat1, lon1, lat2, lon2) {
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  /** Offset a WGS84 lat/lon by local East/North meters */
  function offsetLatLon(lat, lon, eastM, northM) {
    const dLat = northM / 111320;
    const dLon = eastM / (111320 * Math.cos(toRad(lat)));
    return { lat: lat + dLat, lon: lon + dLon };
  }

  /** Convert lat/lon delta to local East/North meters relative to reference */
  function latLonToLocalMeters(refLat, refLon, lat, lon) {
    const northM = (lat - refLat) * 111320;
    const eastM = (lon - refLon) * (111320 * Math.cos(toRad(refLat)));
    return { eastM, northM };
  }

  /**
   * Pinhole Camera Model + Attitude Rotation Matrices + Ray-Ground Intersection
   * @param {number} px - pixel X (bbox center)
   * @param {number} py - pixel Y (bbox bottom/center)
   * @param {Object} uavPose - { lat, lon, altM, yawDeg, pitchDeg, rollDeg }
   * @param {Object} intrinsics - { focalLengthMm, sensorWidthMm, sensorHeightMm, imgWidth, imgHeight, k1, k2 }
   * @param {Object} options - { groundElevM, gnssNoiseM, attNoiseDeg, gnssDropout, gcpCorrection }
   */
  function pixelToGeo(px, py, uavPose, intrinsics, options = {}) {
    const {
      groundElevM = 4,
      gnssNoiseM = 2.6,
      attNoiseDeg = 0.45,
      gnssDropout = false,
      gcpCorrection = { active: false, dEastM: 0, dNorthM: 0, scale: 1 }
    } = options;

    const fx = (intrinsics.focalLengthMm * intrinsics.imgWidth) / intrinsics.sensorWidthMm;
    const fy = (intrinsics.focalLengthMm * intrinsics.imgHeight) / intrinsics.sensorHeightMm;
    const cx = intrinsics.imgWidth / 2;
    const cy = intrinsics.imgHeight / 2;

    // 1. Normalized image coordinates + radial undistortion
    let xn = (px - cx) / fx;
    let yn = (py - cy) / fy;
    const r2 = xn * xn + yn * yn;
    const k1 = intrinsics.k1 || 0;
    const k2 = intrinsics.k2 || 0;
    const distScale = 1 / (1 + k1 * r2 + k2 * r2 * r2);
    xn *= distScale;
    yn *= distScale;

    // 2. Camera ray in nadir-aligned sensor frame (x: right, y: up, z: down)
    const rx0 = xn;
    const ry0 = -yn;
    const rz0 = -1;

    // 3. Apply Roll (around forward y-axis), Pitch tilt from nadir (tau = 90 + pitchDeg), Yaw (clockwise from North)
    const roll = toRad(uavPose.rollDeg || 0);
    const tilt = toRad(90 + (uavPose.pitchDeg ?? -75));
    const yaw = toRad(uavPose.yawDeg || 0);

    // Roll rotation about Y
    const rx1 = rx0 * Math.cos(roll) + rz0 * Math.sin(roll);
    const ry1 = ry0;
    const rz1 = -rx0 * Math.sin(roll) + rz0 * Math.cos(roll);

    // Tilt rotation about X (positive tilt pitches optical axis forward toward North)
    const rx2 = rx1;
    const ry2 = ry1 * Math.cos(tilt) - rz1 * Math.sin(tilt);
    const rz2 = ry1 * Math.sin(tilt) + rz1 * Math.cos(tilt);

    // Yaw clockwise from North (rotation about Up Z by -yaw)
    const eastDir = rx2 * Math.cos(yaw) + ry2 * Math.sin(yaw);
    const northDir = -rx2 * Math.sin(yaw) + ry2 * Math.cos(yaw);
    const upDir = rz2;

    // 4. Ray-ground plane intersection
    const agl = Math.max(15, (uavPose.altM || 120) - groundElevM);
    const safeUp = Math.min(-0.08, upDir);
    const t = -agl / safeUp;
    let eastM = t * eastDir;
    let northM = t * northDir;

    // 5. GNSS dropout sensor-fusion fallback adds inertial/visual odometry drift
    let effectiveGnssNoise = gnssNoiseM;
    let effectiveAttNoise = attNoiseDeg;
    let mode = 'GNSS+IMU';

    if (gnssDropout) {
      // Visual-inertial dead reckoning introduces ~16-24m drift based on frame distance from last fix
      const driftAngle = toRad((uavPose.yawDeg || 25) + 38);
      const driftM = 17.5 + 0.03 * Math.hypot(eastM, northM);
      eastM += driftM * Math.sin(driftAngle);
      northM += driftM * Math.cos(driftAngle);
      effectiveGnssNoise = 14.8;
      effectiveAttNoise = 1.65;
      mode = 'Degraded (Visual-Inertial Fallback)';
    }

    // 6. Apply GCP batch calibration if active (removes systematic boresight/GNSS bias)
    if (gcpCorrection && gcpCorrection.active) {
      eastM = eastM * (gcpCorrection.scale || 1) + (gcpCorrection.dEastM || 0);
      northM = northM * (gcpCorrection.scale || 1) + (gcpCorrection.dNorthM || 0);
      effectiveGnssNoise *= 0.58;
      effectiveAttNoise *= 0.65;
    }

    const { lat, lon } = offsetLatLon(uavPose.lat, uavPose.lon, eastM, northM);

    // 7. Uncertainty Ellipse from GNSS noise, attitude error, and off-nadir camera tilt
    const rayNorm = Math.hypot(eastDir, northDir, safeUp);
    const offNadirRad = Math.acos(Math.min(1, Math.max(0.1, -safeUp / rayNorm)));
    const slantRange = Math.hypot(eastM, northM, agl);
    const attRad = toRad(effectiveAttNoise);

    const sigmaCross = Math.hypot(effectiveGnssNoise, slantRange * attRad);
    const sigmaAlong =
      sigmaCross / Math.max(0.35, Math.cos(offNadirRad)) +
      agl * Math.tan(offNadirRad) * attRad * 0.45;

    const semiMajorM = Math.max(sigmaAlong, sigmaCross);
    const semiMinorM = Math.min(sigmaAlong, sigmaCross);
    const uncertaintyM = Math.hypot(semiMajorM, semiMinorM) * 0.78; // 1-sigma CEP approximation
    const azimuthDeg = (toDeg(Math.atan2(eastM, northM)) + 360) % 360;

    return {
      lat: Number(lat.toFixed(6)),
      lon: Number(lon.toFixed(6)),
      eastM: Number(eastM.toFixed(2)),
      northM: Number(northM.toFixed(2)),
      offNadirDeg: Number(toDeg(offNadirRad).toFixed(1)),
      semiMajorM: Number(semiMajorM.toFixed(2)),
      semiMinorM: Number(semiMinorM.toFixed(2)),
      azimuthDeg: Number(azimuthDeg.toFixed(1)),
      uncertaintyM: Number(uncertaintyM.toFixed(2)),
      mode
    };
  }

  /**
   * Solve systematic translation bias (dEastM, dNorthM) from matched Ground Control Points
   * @param {Array} gcps - [{ predictedLat, predictedLon, trueLat, trueLon, selected }]
   */
  function computeGcpCorrection(gcps) {
    const activeGcps = (gcps || []).filter((g) => g.selected !== false && g.trueLat && g.trueLon);
    if (activeGcps.length === 0) {
      return { active: false, dEastM: 0, dNorthM: 0, scale: 1, count: 0 };
    }
    let sumEast = 0;
    let sumNorth = 0;
    activeGcps.forEach((g) => {
      const delta = latLonToLocalMeters(g.predictedLat, g.predictedLon, g.trueLat, g.trueLon);
      sumEast += delta.eastM;
      sumNorth += delta.northM;
    });
    return {
      active: true,
      dEastM: Number((sumEast / activeGcps.length).toFixed(2)),
      dNorthM: Number((sumNorth / activeGcps.length).toFixed(2)),
      scale: 1,
      count: activeGcps.length
    };
  }

  /** Evaluate Accuracy Metrics against ground-truth coordinates */
  function evaluateAccuracy(predictions, groundTruths) {
    const pairs = [];
    (groundTruths || []).forEach((gt) => {
      const pred = (predictions || []).find((p) => p.id === gt.detectionId);
      if (!pred) return;
      const errM = haversineMeters(pred.latitude, pred.longitude, gt.trueLat, gt.trueLon);
      const delta = latLonToLocalMeters(gt.trueLat, gt.trueLon, pred.latitude, pred.longitude);
      pairs.push({
        id: gt.detectionId,
        label: gt.label,
        predLat: pred.latitude,
        predLon: pred.longitude,
        trueLat: gt.trueLat,
        trueLon: gt.trueLon,
        errorM: Number(errM.toFixed(2)),
        dEastM: Number(delta.eastM.toFixed(2)),
        dNorthM: Number(delta.northM.toFixed(2))
      });
    });

    if (pairs.length === 0) {
      return { count: 0, meanErrorM: 0, rmseM: 0, maxErrorM: 0, p90ErrorM: 0, within10mPct: 0, pass: false, pairs: [] };
    }

    const errors = pairs.map((p) => p.errorM).sort((a, b) => a - b);
    const sum = errors.reduce((acc, v) => acc + v, 0);
    const sqSum = errors.reduce((acc, v) => acc + v * v, 0);
    const meanErrorM = sum / errors.length;
    const rmseM = Math.sqrt(sqSum / errors.length);
    const maxErrorM = errors[errors.length - 1];
    const p90ErrorM = errors[Math.min(errors.length - 1, Math.floor(errors.length * 0.9))];
    const within10 = errors.filter((e) => e <= 10).length;
    const within10mPct = (within10 / errors.length) * 100;

    return {
      count: pairs.length,
      meanErrorM: Number(meanErrorM.toFixed(2)),
      rmseM: Number(rmseM.toFixed(2)),
      maxErrorM: Number(maxErrorM.toFixed(2)),
      p90ErrorM: Number(p90ErrorM.toFixed(2)),
      within10mPct: Number(within10mPct.toFixed(1)),
      pass: meanErrorM <= 10.0,
      pairs
    };
  }

  /** Export detections to GeoJSON FeatureCollection */
  function detectionsToGeoJSON(detections) {
    return {
      type: 'FeatureCollection',
      name: 'AEGIS_Georeferenced_Detections',
      crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } },
      features: detections.map((d) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [d.longitude, d.latitude] },
        properties: {
          id: d.id,
          object_class: d.object_class,
          rescue_critical: !!d.rescueCritical,
          bbox: d.bbox,
          timestamp_utc: d.timestamp,
          frame_number: d.frameNumber,
          confidence: d.confidence,
          uncertainty_m: d.uncertainty_m,
          semi_major_m: d.semiMajorM,
          semi_minor_m: d.semiMinorM,
          azimuth_deg: d.azimuthDeg,
          source: d.source,
          zone_id: d.zoneId
        }
      }))
    };
  }

  /** Export detections to CSV string */
  function detectionsToCSV(detections) {
    const header = [
      'id', 'object_class', 'rescue_critical', 'bbox_x', 'bbox_y', 'bbox_w', 'bbox_h',
      'latitude', 'longitude', 'timestamp_utc', 'frame_number', 'confidence', 'uncertainty_m', 'source'
    ].join(',');
    const rows = detections.map((d) => [
      d.id,
      d.object_class,
      d.rescueCritical ? 'true' : 'false',
      d.bbox.x, d.bbox.y, d.bbox.w, d.bbox.h,
      d.latitude,
      d.longitude,
      `"${d.timestamp}"`,
      d.frameNumber,
      d.confidence,
      d.uncertainty_m,
      `"${d.source}"`
    ].join(','));
    return [header, ...rows].join('\n');
  }

  global.AEGIS_MATH = {
    haversineMeters,
    offsetLatLon,
    latLonToLocalMeters,
    pixelToGeo,
    computeGcpCorrection,
    evaluateAccuracy,
    detectionsToGeoJSON,
    detectionsToCSV
  };
})(window);
