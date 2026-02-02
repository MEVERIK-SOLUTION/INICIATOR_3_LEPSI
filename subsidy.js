function num(v){ const n = Number(v); return Number.isFinite(n) ? n : null; }
function czk(n){ if (!Number.isFinite(n)) return null; return Math.round(n); }
function clamp(n,a,b){ return Math.max(a, Math.min(b,n)); }

export function computeSubsidy(inputs, geometry, energy, rules){
  const issues = [];
  const profile = inputs.rulesProfile || "default";
  const rp = (rules?.profiles && rules.profiles[profile]) ? rules.profiles[profile] : (rules?.profiles?.default || {});
  const program = inputs.program ?? "nzu_odpbd";
  const area = geometry?.outputs?.floorArea ?? null;
  const savingPct = energy?.outputs?.savingPct ?? null;

  if (!area || area <= 0) issues.push("Chybí užitná plocha (Geometrie).");
  if (savingPct === null) issues.push("Chybí energetická úspora (Energetika).");

  const budget = num(inputs.budget);
  const disadv = (inputs.disadvantaged === "yes");
  const financing = inputs.financing ?? "own";

  const baseFixed = rp.baseFixed ?? 140000;
  const perM2 = rp.perM2 ?? 1200;
  const perSavingPt = rp.perSavingPt ?? 2200;
  const savingCap = rp.savingCap ?? 60;

  let base = 0;
  if (area && savingPct !== null){
    base = baseFixed + area*perM2 + clamp(Math.max(0, savingPct), 0, savingCap)*perSavingPt;
  }

  const meas = energy?.outputs?.measures ?? {};
  const bonusTable = rp.bonuses ?? {};
  let bonus = 0;
  const bonusParts = [];
  for (const [k,on] of Object.entries(meas)){
    if (!on) continue;
    const add = bonusTable[k] ?? 0;
    if (add){ bonus += add; bonusParts.push({ key:k, addCzk: czk(add) }); }
  }

  if (disadv){
    const add = rp.bonusDisadvantaged ?? 15000;
    bonus += add; bonusParts.push({ key:"disadvantaged", addCzk: czk(add) });
  }
  if (financing === "preferential_loan"){
    const add = rp.bonusPreferentialLoan ?? 10000;
    bonus += add; bonusParts.push({ key:"preferential_loan_scaffold", addCzk: czk(add) });
  }

  let total = base + bonus;
  let capNote = null;

  if (Number.isFinite(budget) && budget > 0){
    const capPct = rp.capBudgetPct ?? 0.6;
    const cap = budget * capPct;
    if (total > cap){ capNote = `Omezení: max ${Math.round(capPct*100)}% rozpočtu`; total = cap; }
  }
  const capAbs = rp.capAbsolute;
  if (Number.isFinite(capAbs) && total > capAbs){
    capNote = capNote ? (capNote + " + absolutní strop") : "Absolutní strop";
    total = capAbs;
  }

  if (program === "nzu_light"){
    const m = rp.programMultiplierLight ?? 0.7;
    total *= m;
    capNote = capNote ? (capNote + " (Light modifikátor)") : "Light modifikátor";
  }

  const outputs = { program, profile, baseCzk: czk(base), bonusCzk: czk(bonus), totalCzk: czk(total),
    budgetCzk: Number.isFinite(budget) ? czk(budget) : null, savingPct,
    flags:{ disadv, financing }, bonusBreakdown: bonusParts, capNote };

  if (rules?.meta?.disclaimer) issues.push(rules.meta.disclaimer);

  return { ok: issues.length === 0, outputs, issues, debug:{ profileUsed: profile } };
}
