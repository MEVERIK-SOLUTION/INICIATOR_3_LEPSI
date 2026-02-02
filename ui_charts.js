export function drawQhChart(canvas, beforeVal, afterVal){
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0,0,w,h);

  const pad = 18, bw = 120, gap = 46;
  const maxVal = Math.max(1, Number(beforeVal||0), Number(afterVal||0));
  const scale = (h - pad*2) / maxVal;

  ctx.globalAlpha = 0.12;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1;
  for (let i=0;i<5;i++){
    const y = pad + (h-pad*2)*(i/4);
    ctx.beginPath(); ctx.moveTo(pad,y); ctx.lineTo(w-pad,y); ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const x1 = pad + 26;
  const x2 = x1 + bw + gap;

  const bar = (x, val, label) => {
    const v = Number(val||0);
    const bh = v * scale;
    const y = h - pad - bh;

    const g = ctx.createLinearGradient(0,y,0,h-pad);
    g.addColorStop(0, "rgba(103,232,249,.85)");
    g.addColorStop(1, "rgba(167,139,250,.85)");
    ctx.fillStyle = g;

    const r = 14;
    roundRect(ctx, x, y, bw, bh, r);
    ctx.fill();

    ctx.fillStyle = "rgba(255,255,255,.85)";
    ctx.font = "12px ui-sans-serif, system-ui";
    ctx.fillText(label, x+10, h-pad+14);

    ctx.fillStyle = "rgba(255,255,255,.92)";
    ctx.font = "bold 14px ui-sans-serif, system-ui";
    const t = (Number.isFinite(v) && v>0) ? (Math.round(v).toLocaleString("cs-CZ")+" kWh") : "—";
    ctx.fillText(t, x+10, y-10);
  };

  bar(x1, beforeVal, "před");
  bar(x2, afterVal, "po");
}

function roundRect(ctx, x, y, w, h, r){
  r = Math.min(r, w/2, h/2);
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.arcTo(x+w, y, x+w, y+h, r);
  ctx.arcTo(x+w, y+h, x, y+h, r);
  ctx.arcTo(x, y+h, x, y, r);
  ctx.arcTo(x, y, x+w, y, r);
  ctx.closePath();
}
