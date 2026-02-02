export async function loadRules(path){
  try{
    const r = await fetch(path, { cache: "no-store" });
    if (!r.ok) throw new Error("rules fetch failed");
    return await r.json();
  }catch(e){
    console.error(e);
    return null;
  }
}
