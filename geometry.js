function num(v){ const n = Number(v); return Number.isFinite(n) ? n : null; }
function clamp(n,a,b){ return Math.max(a, Math.min(b,n)); }

export function computeGeometry(inputs){
  const issues = [];
  const floorArea = num(inputs.floorArea);
  const levels = Math.max(1, Math.floor(num(inputs.levels) ?? 1));
  const h = num(inputs.ceilingHeight) ?? 2.6;

  const shapePreset = inputs.shapePreset || "compact";
  const shapeFactor = shapePreset === "compact" ? 1.95 : (shapePreset === "standard" ? 2.15 : 2.40);

  if (!floorArea || floorArea <= 0) issues.push("Vyplň užitnou plochu (Geometrie).");

  const envelopeAreaIn = num(inputs.envelopeArea);
  const windowAreaIn = num(inputs.windowArea);

  const estEnvelope = envelopeAreaIn && envelopeAreaIn > 0
    ? envelopeAreaIn
    : (floorArea ? Math.round(floorArea * shapeFactor * 10)/10 : null);

  const estWindowArea = windowAreaIn && windowAreaIn > 0
    ? windowAreaIn
    : (floorArea ? Math.round(clamp(floorArea * 0.18, 10, 55) * 10)/10 : null);

  const heatedVolumeIn = num(inputs.heatedVolume);
  const estVolume = heatedVolumeIn && heatedVolumeIn > 0
    ? heatedVolumeIn
    : (floorArea ? Math.round((floorArea * h) * 10)/10 : null);

  const roofShare = clamp(1/levels, 0.35, 0.75);
  const floorShare = clamp(1/levels, 0.30, 0.65);

  const roofArea = estEnvelope ? Math.round(estEnvelope * roofShare * 10)/10 : null;
  const floorAreaEnv = estEnvelope ? Math.round(estEnvelope * floorShare * 10)/10 : null;
  const windowArea = estWindowArea;
  const opaqueWallArea = (estEnvelope && roofArea && floorAreaEnv && windowArea)
    ? Math.max(0, Math.round((estEnvelope - roofArea - floorAreaEnv - windowArea) * 10)/10)
    : null;

  const n50 = num(inputs.infiltrationN);
  const uWall = num(inputs.uWall);
  const uRoof = num(inputs.uRoof);
  const uWindows = num(inputs.uWindows);

  const outputs = {
    floorArea,
    levels,
    ceilingHeight: h,
    envelopeArea: estEnvelope,
    windowArea,
    heatedVolume: estVolume,
    parts: { roofArea, floorArea: floorAreaEnv, windowArea, opaqueWallArea },
    n50: (n50 !== null && n50 >= 0) ? n50 : null,
    uValues: { uWall, uRoof, uWindows },
    assumptions: { shapePreset, shapeFactor }
  };

  if (floorArea && !envelopeAreaIn) issues.push("Plocha obálky je odhad (doporučeno ověřit).");
  if (floorArea && !windowAreaIn) issues.push("Plocha oken je odhad (doporučeno ověřit).");

  return { ok: issues.length === 0, outputs, issues, debug: outputs.assumptions };
}
