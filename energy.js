function num(v){ const n = Number(v); return Number.isFinite(n) ? n : null; }
function clamp(n,a,b){ return Math.max(a, Math.min(b,n)); }
function round1(n){ return Math.round(n*10)/10; }

const HDD = { cz_avg:3200, cz_cold:3800, cz_warm:2800 };
const DEFAULTS_PRE = { uWall:1.1, uRoof:0.9, uWindows:2.3 };

export function computeEnergy(inputs, geometry){
  const issues = [];
  const g = geometry?.outputs || {};
  const A = g.floorArea ?? null;
  const parts = g.parts || {};
  const V = g.heatedVolume ?? null;

  if (!A || A<=0) issues.push("Chybí užitná plocha (pro energetický model).");

  const qhBeforeIn = num(inputs.qhBefore);
  const qhAfterIn  = num(inputs.qhAfter);

  const climateZone = inputs.climateZone || "cz_avg";
  const hdd = HDD[climateZone] ?? HDD.cz_avg;

  const uWall = num(inputs.uWall) ?? DEFAULTS_PRE.uWall;
  const uRoof = num(inputs.uRoof) ?? DEFAULTS_PRE.uRoof;
  const uWin  = num(inputs.uWindows) ?? DEFAULTS_PRE.uWindows;

  const A_wall = parts.opaqueWallArea ?? null;
  const A_roof = parts.roofArea ?? null;
  const A_floor = parts.floorArea ?? null;
  const A_win  = parts.windowArea ?? null;

  const n50 = num(inputs.infiltrationN);
  const ach = (n50 !== null) ? (n50/20) : 0.35;
  const ventReductionPct = clamp(num(inputs.ventReduction) ?? 35, 0, 90) / 100;
  const hasHRV = !!inputs.mHRV;
  const effectiveAch = hasHRV ? ach*(1-ventReductionPct) : ach;

  let H_trans = null;
  if (A_wall !== null && A_roof !== null && A_floor !== null && A_win !== null){
    H_trans = (uWall*A_wall) + (uRoof*A_roof) + (0.6*A_floor) + (uWin*A_win);
  }
  const H_vent = (V ? (0.33*effectiveAch*V) : null);
  const H_total = (H_trans !== null && H_vent !== null) ? (H_trans + H_vent) : null;

  const gainFactor = 0.9;
  const qhModelBefore = (H_total !== null) ? Math.round(H_total * hdd * 24 / 1000 * gainFactor) : (A ? Math.round(A * 220) : null);

  const qhBefore = (qhBeforeIn && qhBeforeIn > 0) ? qhBeforeIn : qhModelBefore;

  const hasIns = !!inputs.mInsulation;
  const hasWin = !!inputs.mWindows;

  const uWallT = num(inputs.uWallTarget) ?? 0.25;
  const uRoofT = num(inputs.uRoofTarget) ?? 0.18;
  const uWinT  = num(inputs.uWindowsTarget) ?? 0.9;

  const uWallAfter = hasIns ? uWallT : uWall;
  const uRoofAfter = hasIns ? uRoofT : uRoof;
  const uWinAfter  = hasWin ? uWinT : uWin;

  let H_trans_after = null;
  if (A_wall !== null && A_roof !== null && A_floor !== null && A_win !== null){
    H_trans_after = (uWallAfter*A_wall) + (uRoofAfter*A_roof) + (0.6*A_floor) + (uWinAfter*A_win);
  }
  const effectiveAchAfter = hasHRV ? ach*(1-ventReductionPct) : ach;
  const H_vent_after = (V ? (0.33*effectiveAchAfter*V) : null);
  const H_total_after = (H_trans_after !== null && H_vent_after !== null) ? (H_trans_after + H_vent_after) : null;

  const qhModelAfter = (H_total_after !== null) ? Math.round(H_total_after * hdd * 24 / 1000 * gainFactor) : (qhBefore ? Math.round(qhBefore * 0.70) : null);

  const qhAfter = (qhAfterIn && qhAfterIn > 0) ? qhAfterIn : qhModelAfter;

  if (!qhBefore || qhBefore<=0) issues.push("Doplň Qh před nebo doplň vstupy pro odhad.");
  if (!qhAfter || qhAfter<=0) issues.push("Doplň Qh po nebo zvol opatření pro odhad.");

  const savingPct = (qhBefore && qhAfter) ? round1(((qhBefore - qhAfter) / qhBefore) * 100) : null;
  const specificDemand = (A && qhAfter) ? round1(qhAfter / A) : null;

  const dhwShare = clamp(num(inputs.dhwShare) ?? 15, 0, 40) / 100;
  const qHeating = (qhAfter && dhwShare !== null) ? Math.round(qhAfter * (1-dhwShare)) : null;
  const qDHW = (qhAfter && dhwShare !== null) ? Math.round(qhAfter * dhwShare) : null;

  const outputs = {
    qhBefore, qhAfter, savingPct, specificDemand,
    model:{ climateZone, hdd, H_total: H_total!==null ? round1(H_total) : null, H_total_after: H_total_after!==null ? round1(H_total_after) : null,
      ach: round1(ach), effectiveAch: round1(effectiveAch), gainFactor },
    breakdown:{ H_trans: H_trans!==null ? round1(H_trans) : null, H_vent: H_vent!==null ? round1(H_vent) : null,
      H_trans_after: H_trans_after!==null ? round1(H_trans_after) : null, H_vent_after: H_vent_after!==null ? round1(H_vent_after) : null,
      qHeating, qDHW },
    measures:{ insulation:hasIns, windows:hasWin, hrv:hasHRV, hp:!!inputs.mHP, pv:!!inputs.mPV, ev:!!inputs.mEV },
    uAfter:{ uWallAfter: round1(uWallAfter), uRoofAfter: round1(uRoofAfter), uWinAfter: round1(uWinAfter) }
  };

  if (num(inputs.uWall)===null || num(inputs.uRoof)===null || num(inputs.uWindows)===null) issues.push("U-hodnoty před jsou z části typické (rychlý režim).");
  if (num(inputs.infiltrationN)===null) issues.push("Infiltrace n50 není zadána – použito default ACH.");

  return { ok: issues.length === 0, outputs, issues, debug: outputs.model };
}
