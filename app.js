import { computeGeometry } from "./geometry.js";
import { computeEnergy } from "./energy.js";
import { computeSubsidy } from "./subsidy.js";
import { drawQhChart } from "./ui_charts.js";
import { loadRules } from "./ui_rules.js";

const APP_VERSION = "0.2";
const STORAGE_KEY = "INICIATOR_3_0_DRAFT_V02";

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

let rules = null;

function toast(msg){
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 2200);
}

function safeJsonParse(str){ try { return JSON.parse(str); } catch { return null; } }
function formatNum(n){
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "—";
  return new Intl.NumberFormat("cs-CZ").format(Number(n));
}
function formatCzk(n){
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "—";
  return new Intl.NumberFormat("cs-CZ").format(Math.round(Number(n))) + " Kč";
}
function nowISO(){ return new Date().toISOString(); }

function defaultState(){
  return {
    meta:{ app:"INICIATOR-3.0", version:APP_VERSION, createdAt:nowISO(), updatedAt:nowISO() },
    ui:{ step:1 },
    inputs:{
      projectName:"", program:"nzu_odpbd", address:"", region:"", buildingType:"rd", climateZone:"cz_avg", mode:"quick",
      ownerAge:"", householdMembers:"", notes:"",
      shapePreset:"compact", levels:2, ceilingHeight:2.6, floorArea:"", envelopeArea:"", windowArea:"", infiltrationN:"", heatedVolume:"",
      uWall:"", uRoof:"", uWindows:"",
      qhBefore:"", qhAfter:"", mInsulation:false, mWindows:false, mHRV:false,
      uWallTarget:0.25, uRoofTarget:0.18, uWindowsTarget:0.9, ventReduction:35, tempSetpoint:20, dhwShare:15,
      mHP:false, mPV:false, mEV:false,
      disadvantaged:"no", financing:"own", budget:"", priority:"max_subsidy", rulesProfile:"default", auditMode:"on"
    }
  };
}

let state = defaultState();
let lastComputed = null;

const HELP_BY_STEP = {
  1:"Vyplň název projektu + klima. Ostatní je volitelné.",
  2:"Zadej plochu, případně okna. Obálka/objem se umí odhadnout.",
  3:"Nech Qh prázdné a vyber opatření – dopočítáme modelově (audit je vidět v rozkladu).",
  4:"Dotace běží přes konfigurovatelná pravidla v rules.json (scaffold)."
};
const TITLE_BY_STEP = {1:"1) Projekt",2:"2) Geometrie",3:"3) Energetika",4:"4) Dotace"};
const SUB_BY_STEP = {1:"Základní údaje",2:"Obálka a parametry",3:"Model Qh",4:"Scénář a pravidla"};
const HINT_BY_STEP = {1:"Základ",2:"Plochy",3:"Qh",4:"Dotace"};

function bindInputs(){
  const map = state.inputs;
  for (const [key,val] of Object.entries(map)){
    const el = document.getElementById(key);
    if (!el) continue;
    if (el.type === "checkbox"){
      el.checked = !!val;
      el.addEventListener("change", () => { state.inputs[key]=el.checked; touch(); });
    } else {
      el.value = val ?? "";
      el.addEventListener("input", () => { state.inputs[key]=el.value; touch(); });
    }
  }
}

function saveDraft(){ try{ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }catch{} }
function loadDraft(){
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return false;
  const parsed = safeJsonParse(raw);
  if (!parsed?.inputs) return false;
  state = parsed;
  state.meta ??= {}; state.ui ??= {step:1};
  state.inputs ??= defaultState().inputs;
  state.inputs = { ...defaultState().inputs, ...state.inputs };
  return true;
}

function touch(){
  state.meta.updatedAt = nowISO();
  saveDraft();
  computeAndRender();
  $("#miniUpdated").textContent = new Date(state.meta.updatedAt).toLocaleString("cs-CZ");
  $("#railSub").textContent = (state.inputs.projectName || "bez názvu");
  $("#saveIndicator").textContent = "Uloženo";
}

function setStep(step){
  const s = Math.max(1, Math.min(4, step));
  state.ui.step = s;
  saveDraft();
  renderStep();
  computeAndRender();
}

function renderStep(){
  const step = state.ui.step;
  $$(".step").forEach(b => b.classList.toggle("is-active", Number(b.dataset.step) === step));
  $$("[data-step-page]").forEach(p => p.hidden = Number(p.dataset.stepPage) !== step);

  $("#panelTitle").textContent = TITLE_BY_STEP[step];
  $("#panelSub").textContent = SUB_BY_STEP[step];
  $("#pillStep").textContent = `Krok ${step}/4`;
  $("#pillHint").textContent = HINT_BY_STEP[step];
  $("#helpText").textContent = HELP_BY_STEP[step];

  $("#btnPrev").disabled = step === 1;
  $("#btnNext").textContent = step === 4 ? "Hotovo" : "Další";

  const pct = ((step-1)/3)*100;
  $("#progressBar").style.width = `${pct}%`;
}

function computeAll(){
  const inputs = state.inputs;
  const g = computeGeometry(inputs);
  const e = computeEnergy(inputs, g);
  const s = computeSubsidy(inputs, g, e, rules);
  const issues = [...(g.issues||[]), ...(e.issues||[]), ...(s.issues||[])];
  return { geometry:g, energy:e, subsidy:s, issues };
}

function renderStatus(issues){
  const pill = $("#pillStatus");
  if (!issues.length){
    pill.textContent = "OK";
    pill.style.borderColor = "rgba(52,211,153,.45)";
    pill.style.color = "var(--good)";
  } else {
    pill.textContent = `${issues.length} upoz.`;
    pill.style.borderColor = "rgba(251,191,36,.45)";
    pill.style.color = "var(--warn)";
  }
}

function renderKPIs(res){
  const area = res.geometry?.outputs?.floorArea ?? null;
  const env  = res.geometry?.outputs?.envelopeArea ?? null;
  const qhB  = res.energy?.outputs?.qhBefore ?? null;
  const qhA  = res.energy?.outputs?.qhAfter ?? null;
  const saving = res.energy?.outputs?.savingPct ?? null;
  const spec = res.energy?.outputs?.specificDemand ?? null;
  const total = res.subsidy?.outputs?.totalCzk ?? null;

  $("#kpiArea").textContent = area ? formatNum(area) : "—";
  $("#kpiEnvelope").textContent = env ? formatNum(env) : "—";
  $("#kpiQh").textContent = (qhB && qhA) ? `${formatNum(qhB)} → ${formatNum(qhA)}` : "—";
  $("#kpiSaving").textContent = (saving !== null) ? formatNum(saving) : "—";
  $("#kpiSpecific").textContent = (spec !== null) ? formatNum(spec) : "—";
  $("#kpiSubsidy").textContent = (total !== null) ? formatCzk(total) : "—";

  const name = state.inputs.projectName || "Bez názvu";
  $("#resultsSub").textContent = `${name} • ${new Date(state.meta.updatedAt).toLocaleString("cs-CZ")}`;
}

function renderBreakdown(res){
  const auditOn = (state.inputs.auditMode === "on");
  $("#breakdownText").textContent = auditOn ? JSON.stringify({
    meta: state.meta, inputs: state.inputs, geometry: res.geometry, energy: res.energy, subsidy: res.subsidy
  }, null, 2) : "Audit mód vypnut.";
}

function renderValidation(issues){
  const box = $("#validationBox");
  const list = $("#validationList");
  list.innerHTML = "";
  if (!issues.length){ box.hidden = true; return; }
  box.hidden = false;
  for (const it of Array.from(new Set(issues))){
    const li = document.createElement("li"); li.textContent = it; list.appendChild(li);
  }
}

function computeAndRender(){
  lastComputed = computeAll();
  renderKPIs(lastComputed);
  renderBreakdown(lastComputed);
  renderValidation(lastComputed.issues);
  renderStatus(lastComputed.issues);
  drawQhChart($("#qhChart"), lastComputed.energy?.outputs?.qhBefore, lastComputed.energy?.outputs?.qhAfter);
}

function setupStepper(){
  $$(".step").forEach(btn => btn.addEventListener("click", () => setStep(Number(btn.dataset.step))));
  $("#btnPrev").addEventListener("click", () => setStep(state.ui.step - 1));
  $("#btnNext").addEventListener("click", () => {
    if (state.ui.step === 4){ toast("Hotovo. Exportuj nebo vytvoř report."); return; }
    setStep(state.ui.step + 1);
  });
}

function downloadBlob(blob, filename){
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildClipboardSummary(state, res){
  const name = state.inputs.projectName || "Bez názvu";
  const area = res.geometry?.outputs?.floorArea ?? null;
  const env = res.geometry?.outputs?.envelopeArea ?? null;
  const qhB = res.energy?.outputs?.qhBefore ?? null;
  const qhA = res.energy?.outputs?.qhAfter ?? null;
  const saving = res.energy?.outputs?.savingPct ?? null;
  const total = res.subsidy?.outputs?.totalCzk ?? null;

  return [
    `INICIATOR-3.0 – Shrnutí`,
    `Projekt: ${name}`,
    `Adresa: ${state.inputs.address || "—"}`,
    `Plocha: ${area ? area + " m²" : "—"} | Obálka: ${env ? env + " m²" : "—"}`,
    `Qh: ${qhB && qhA ? `${qhB} → ${qhA} kWh/rok` : "—"}`,
    `Úspora: ${saving !== null ? saving + " %" : "—"}`,
    `Dotace (odhad): ${total !== null ? total + " Kč" : "—"}`,
    `Aktualizace: ${new Date(state.meta.updatedAt).toLocaleString("cs-CZ")}`
  ].join("\n");
}

function buildPrintHtml(state, res){
  const esc = (s) => String(s ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  const g = res.geometry?.outputs ?? {};
  const e = res.energy?.outputs ?? {};
  const s = res.subsidy?.outputs ?? {};
  const issues = res.issues ?? [];
  const measures = e.measures || {};
  const measList = Object.entries(measures).filter(([,v])=>v).map(([k])=>k).join(", ") || "—";

  return `
  <div style="max-width:920px;margin:0 auto;">
    <h1>INICIATOR 3.0 – Report</h1>
    <p><b>Projekt:</b> ${esc(state.inputs.projectName||"Bez názvu")}<br/>
      <b>Adresa:</b> ${esc(state.inputs.address||"—")}<br/>
      <b>Program:</b> ${esc(state.inputs.program||"—")} • <b>Klima:</b> ${esc(state.inputs.climateZone||"—")}<br/>
      <b>Vygenerováno:</b> ${esc(new Date().toLocaleString("cs-CZ"))}
    </p>

    <h2>Geometrie</h2>
    <ul>
      <li><b>Užitná plocha:</b> ${g.floorArea ?? "—"} m²</li>
      <li><b>Obálka:</b> ${g.envelopeArea ?? "—"} m²</li>
      <li><b>Okna:</b> ${g.windowArea ?? "—"} m²</li>
      <li><b>Objem:</b> ${g.heatedVolume ?? "—"} m³</li>
    </ul>

    <h2>Energetika (model)</h2>
    <ul>
      <li><b>Qh před:</b> ${e.qhBefore ?? "—"} kWh/rok</li>
      <li><b>Qh po:</b> ${e.qhAfter ?? "—"} kWh/rok</li>
      <li><b>Úspora:</b> ${e.savingPct ?? "—"} %</li>
      <li><b>Měrná potřeba:</b> ${e.specificDemand ?? "—"} kWh/m²·rok</li>
      <li><b>Opatření:</b> ${esc(measList)}</li>
    </ul>

    <h2>Dotace (scaffold)</h2>
    <ul>
      <li><b>Základ:</b> ${s.baseCzk ?? "—"} Kč</li>
      <li><b>Bonusy:</b> ${s.bonusCzk ?? "—"} Kč</li>
      <li><b>Celkem:</b> ${s.totalCzk ?? "—"} Kč</li>
      <li><b>Stropy:</b> ${esc(s.capNote || "—")}</li>
    </ul>

    <h2>Kontrola</h2>
    ${issues.length ? `<ul>${issues.map(i=>`<li>${esc(i)}</li>`).join("")}</ul>` : `<p>Bez upozornění.</p>`}

    <h2>Audit</h2>
    <pre style="white-space:pre-wrap;border:1px solid #e5e7eb;padding:12px;border-radius:12px;background:#f8fafc;">${esc(JSON.stringify({
      inputs: state.inputs, geometry: res.geometry, energy: res.energy, subsidy: res.subsidy
    }, null, 2))}</pre>

    <p style="margin-top:20px;color:#64748b;font-size:12px;">
      Pozn.: Výpočty energetiky a dotací jsou zjednodušené a konfigurovatelné (scaffold) – pro ostrý provoz vložte vlastní pravidla.
    </p>
  </div>`;
}

function setupTopActions(){
  $("#btnDemo").addEventListener("click", async () => {
    try{
      const r = await fetch("./demo.json", { cache:"no-store" });
      const demo = await r.json();
      if (!demo?.inputs) throw new Error("Demo JSON nemá inputs.");
      state.inputs = { ...defaultState().inputs, ...demo.inputs };
      state.meta.updatedAt = nowISO();
      bindInputs(); touch(); toast("Demo data načtena.");
    }catch(e){ console.error(e); toast("Demo se nepovedlo načíst."); }
  });

  $("#btnExport").addEventListener("click", () => {
    const payload = { ...state, computed:lastComputed, exportedAt: nowISO() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type:"application/json" });
    const name = (state.inputs.projectName || "INICIATOR-3.0").replace(/[^\w\-]+/g, "_");
    downloadBlob(blob, `${name}.json`); toast("Export hotový.");
  });

  $("#fileImport").addEventListener("change", async (ev) => {
    const file = ev.target.files?.[0]; if (!file) return;
    try{
      const text = await file.text();
      const json = safeJsonParse(text);
      const incomingInputs = json?.inputs ?? json?.state?.inputs ?? null;
      if (!incomingInputs) throw new Error("JSON neobsahuje inputs.");
      state.inputs = { ...defaultState().inputs, ...incomingInputs };
      state.meta.updatedAt = nowISO();
      bindInputs(); touch(); toast("Import hotový.");
    }catch(e){ console.error(e); toast("Import selhal."); }
    finally{ ev.target.value=""; }
  });

  $("#btnReset").addEventListener("click", () => {
    if (!confirm("Opravdu vymazat všechna data?")) return;
    state = defaultState(); saveDraft(); bindInputs(); renderStep(); computeAndRender(); toast("Reset hotový.");
  });

  $("#btnPrint").addEventListener("click", () => {
    const root = $("#printRoot");
    root.hidden = false;
    root.innerHTML = buildPrintHtml(state, lastComputed);
    setTimeout(() => { window.print(); setTimeout(() => { root.hidden = true; }, 200); }, 50);
  });

  $("#btnCopySummary").addEventListener("click", async () => {
    const summary = buildClipboardSummary(state, lastComputed);
    try{ await navigator.clipboard.writeText(summary); toast("Zkopírováno."); }
    catch{ toast("Kopírování nepovedlo."); }
  });
}

function setupQuickFind(){
  const input = $("#quickFind");
  const map = new Map();
  $$("[data-key]").forEach(wrap => {
    const key = wrap.getAttribute("data-key");
    const label = wrap.querySelector("label")?.innerText || key;
    map.set(key.toLowerCase(), wrap);
    map.set(label.toLowerCase(), wrap);
  });

  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    if (!q) return;
    for (const [k, wrap] of map.entries()){
      if (k.includes(q)){
        const page = wrap.closest("[data-step-page]");
        if (page){
          const step = Number(page.getAttribute("data-step-page"));
          setStep(step);
          setTimeout(() => {
            const el = wrap.querySelector("input,select");
            el?.focus?.();
            wrap.scrollIntoView({ behavior:"smooth", block:"center" });
          }, 80);
        }
        break;
      }
    }
  });

  window.addEventListener("keydown", (e) => {
    const isMac = navigator.platform.toLowerCase().includes("mac");
    if ((isMac && e.metaKey && e.key.toLowerCase()==="k") || (!isMac && e.ctrlKey && e.key.toLowerCase()==="k")){
      e.preventDefault(); input.focus();
    }
  });
}

function setupDerivedToggles(){
  const syncTargets = () => {
    if (!rules) return;
    if ($("#mInsulation").checked){
      $("#uWallTarget").value = rules?.energyTargets?.uWall ?? $("#uWallTarget").value;
      $("#uRoofTarget").value = rules?.energyTargets?.uRoof ?? $("#uRoofTarget").value;
    }
    if ($("#mWindows").checked){
      $("#uWindowsTarget").value = rules?.energyTargets?.uWindows ?? $("#uWindowsTarget").value;
    }
    if ($("#mHRV").checked){
      $("#ventReduction").value = rules?.energyTargets?.ventReductionPct ?? $("#ventReduction").value;
    }
  };
  ["mInsulation","mWindows","mHRV"].forEach(id => $("#"+id).addEventListener("change", () => { syncTargets(); touch(); }));
}

async function init(){
  $("#miniVersion").textContent = APP_VERSION;
  rules = await loadRules("./rules.json");
  if (!rules){ rules = { profiles:{ default:{} } }; toast("Pravidla se nepodařilo načíst (rules.json)."); }

  const loaded = loadDraft();
  bindInputs();
  setupStepper();
  setupTopActions();
  setupQuickFind();
  setupDerivedToggles();

  if (!loaded){ saveDraft(); toast("Nový projekt připraven."); }
  else { toast("Načteno z autosave."); }

  $("#miniUpdated").textContent = new Date(state.meta.updatedAt).toLocaleString("cs-CZ");
  $("#railSub").textContent = (state.inputs.projectName || "bez názvu");

  renderStep();
  computeAndRender();
}
init();
