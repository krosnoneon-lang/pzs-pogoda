/**
 * LINIA 108 – rolka na mapie Podkarpacia (1080×1920, ok. 43 s, bez lektora – same napisy).
 * 1) cała linia 108 Stróże – Krościenko (granica z Ukrainą)
 * 2) Łupków to linia 107 z Nowego Zagórza (nie 108)
 * 3) modernizowany odcinek Jasło – Nowy Zagórz (ok. 66 km)
 * 4) łącznica Jedlicze – Szebnie: dziś Rzeszów → Krosno przez Jasło ze zmianą kierunku, potem na skróty
 * 5) Krosno: tory w wykopie ok. 2 km, tunele 250 m i 84 m, przystanek Krosno Miasto pod poziomem terenu
 * Dane: public/mapa/data/linia108.geojson (skrypt: scripts/linia108-data.py). Pozycje w Krośnie liczone
 * z kilometrażu decyzji lokalizacyjnej – orientacyjne (±100–200 m).
 */
import React, { useEffect, useRef, useState } from "react";
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useDelayRender } from "remotion";
import * as maplibregl from "maplibre-gl";
import type { Map as MlMap, GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import * as turf from "@turf/turf";
import type { Feature, FeatureCollection, LineString } from "geojson";
import { buildStyle } from "./mapa/style";
import { camAt, progress, type Cam, type Keyframe } from "./mapa/camera";
import { COLORS, FONT_FAMILY, LOGO, SAFE } from "./config";

const W = 1080;
const H = 1920;
export const L108_FRAMES = 1320;
const abs = (p: string) => new URL(staticFile(p), window.location.href).href;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const text: React.CSSProperties = { fontFamily: FONT_FAMILY, color: COLORS.white };
const CORAL = "#ff7062";
const PINK = "#FF3C9E";
const CYAN = "#5CD6F6";
const GOLD = "#FFC23D";

/* ---------- oś czasu (klatki, 30 kl./s) ---------- */
const S = {
  draw: [20, 170], // rysowanie linii 108
  l107: [205, 330], // Łupków = linia 107
  mod: [345, 560], // modernizacja Jasło – Nowy Zagórz
  lacz: [575, 860], // łącznica
  krosno: [880, 1230], // Krosno
  end: [1230, 1320],
} as const;

/* ---------- kamera ---------- */
const WIDE: Cam = { lng: 21.99, lat: 49.68, zoom: 8.72, pitch: 42, bearing: 0 };
const LUP: Cam = { lng: 22.15, lat: 49.36, zoom: 8.55, pitch: 42, bearing: -6 };
const MOD: Cam = { lng: 21.86, lat: 49.62, zoom: 9.1, pitch: 48, bearing: -12 };
const LACZ: Cam = { lng: 21.585, lat: 49.715, zoom: 10.75, pitch: 50, bearing: -8 };
const KRO_CITY: Cam = { lng: 21.765, lat: 49.672, zoom: 12.6, pitch: 52, bearing: 20 };
const KRO: Cam = { lng: 21.7722, lat: 49.6829, zoom: 15.05, pitch: 50, bearing: 122 };
const fr = (f: number) => f / (L108_FRAMES - 1);
const KFS: Keyframe[] = [
  { t: 0, cam: { ...WIDE, zoom: 7.75, pitch: 20, lat: 49.58 } },
  { t: fr(150), cam: WIDE },
  { t: fr(200), cam: { ...WIDE, bearing: 3 } },
  { t: fr(250), cam: LUP },
  { t: fr(325), cam: { ...LUP, bearing: -2 } },
  { t: fr(380), cam: MOD },
  { t: fr(550), cam: { ...MOD, bearing: -4, zoom: MOD.zoom + 0.1 } },
  { t: fr(610), cam: LACZ },
  { t: fr(850), cam: { ...LACZ, bearing: 4, zoom: LACZ.zoom + 0.15 } },
  { t: fr(925), cam: KRO_CITY },
  { t: fr(985), cam: KRO },
  { t: fr(1200), cam: { ...KRO, bearing: 128, zoom: KRO.zoom + 0.12 } },
  { t: fr(1300), cam: { ...KRO_CITY, zoom: 11.6, pitch: 40 } },
  { t: 1, cam: { ...KRO_CITY, zoom: 11.5, pitch: 40 } },
];

/* ---------- etykiety na mapie ---------- */
type Lab = { id: string; name: string; lon: number; lat: number; o: (f: number) => number; big?: boolean; color?: string; sub?: string; below?: boolean; side?: "l" | "r" };
const win = (a: number, b: number, fi = 14, fo = 14) => (f: number) => progress(f, a, a + fi) * (1 - progress(f, b - fo, b));
const LABELS: Lab[] = [
  { id: "stroze", name: "← Stróże", sub: "Małopolska", lon: 21.3, lat: 49.75, o: win(25, 300), below: true },
  { id: "jaslo", name: "Jasło", lon: 21.4743, lat: 49.7397, o: (f) => Math.max(win(45, 560)(f), win(600, 880)(f)), big: true },
  { id: "krosno", name: "Krosno", lon: 21.7483, lat: 49.6939, o: (f) => Math.max(win(70, 560)(f), win(600, 900)(f)), big: true, below: true },
  { id: "sanok", name: "Sanok", lon: 22.2047, lat: 49.5582, o: win(100, 560), big: true },
  { id: "zagorz", name: "Nowy Zagórz", lon: 22.2569, lat: 49.5223, o: win(115, 560), below: true },
  { id: "ustrzyki", name: "Ustrzyki Dolne", lon: 22.5877, lat: 49.4302, o: win(135, 340), below: true },
  { id: "krosc", name: "Krościenko", sub: "granica z Ukrainą", lon: 22.7, lat: 49.481, o: win(150, 340) },
  { id: "lupkow", name: "Łupków", sub: "linia 107", lon: 22.0384, lat: 49.2508, o: win(235, 345), color: GOLD, below: true },
  { id: "rzeszow", name: "↑ z Rzeszowa", sub: "linia 106", lon: 21.69, lat: 49.79, o: win(620, 870), color: CYAN },
  { id: "szebnie", name: "Szebnie", lon: 21.6357, lat: 49.7597, o: win(640, 870), side: "r" },
  { id: "jedlicze", name: "Jedlicze", lon: 21.648, lat: 49.719, o: win(640, 870), below: true },
  { id: "moderowka", name: "Moderówka", sub: "nowy przystanek", lon: 21.6285, lat: 49.7455, o: win(740, 870), color: CORAL, side: "l" },
];
const KRO_LAB = (f: number) => win(985, 1215)(f);

/** line-gradient zawsze jako wyrażenie z line-progress (stała wartość nie jest dozwolona) */
const grad = (solid: string | null, c = "#fff", p = 1) =>
  (solid ? ["interpolate", ["linear"], ["line-progress"], 0, solid, 1, solid] : ["step", ["line-progress"], c, p, "rgba(0,0,0,0)"]) as unknown as string;

const empty: FeatureCollection = { type: "FeatureCollection", features: [] };

/** profil podłużny w Krośnie (schemat): km → wysokość toru względem terenu [m] */
const PROFILE: [number, number][] = [
  [69.55, 0], [69.7, 0], [69.79, 1.2], [69.88, 0.6], [70.05, -3.5], [70.2, -6.6], [70.45, -7], [70.75, -6.5], [70.85, -6.2], [71.3, -3.5], [71.8, -1], [72.1, 0], [72.25, 0],
];
const KM0 = 69.55, KM1 = 72.25;

export const Linia108: React.FC = () => {
  const frame = useCurrentFrame();
  const { delayRender, continueRender } = useDelayRender();
  const box = useRef<HTMLDivElement>(null);
  const labRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [map, setMap] = useState<MlMap | null>(null);
  const [data, setData] = useState<Record<string, Feature> | null>(null);
  const [handle] = useState(() => delayRender("Linia 108 – mapa"));
  const cam = camAt(KFS, frame / (L108_FRAMES - 1));

  /* ---------- wczytanie mapy ---------- */
  useEffect(() => {
    if (!box.current) return;
    const style = buildStyle(abs("mapa/manifest.json").replace(/manifest\.json$/, ""), { dem: true, demMaxZoom: 9, roads: false, water: true, s19: false });
    const m = new maplibregl.Map({
      container: box.current, style, center: [cam.lng, cam.lat], zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing,
      maxPitch: 85, interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: 1,
      canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
    });
    m.on("error", (e) => console.error("MapLibre:", e.error?.message ?? e));
    m.on("load", async () => {
      const fc = (await (await fetch(abs("mapa/data/linia108.geojson"))).json()) as FeatureCollection;
      const by: Record<string, Feature> = {};
      for (const f of fc.features) by[(f.geometry.type === "Point" ? "p:" : "") + (f.properties!.id as string)] = f;
      // pozostałe linie kolejowe – tło, przygaszone
      m.setPaintProperty("rail-czynna", "line-opacity", 0.35);
      for (const id of ["rail-czynna-podklady", "rail-budowa", "rail-planowana"]) m.setLayoutProperty(id, "visibility", "none");
      const add = (id: string, f: Feature | FeatureCollection, metrics = false) => m.addSource(id, { type: "geojson", data: f, lineMetrics: metrics });
      add("l108", by.l108, true);
      add("mod", by.mod, true);
      add("l107", by.l107);
      add("l106", by.l106);
      add("l638", by.l638, true);
      add("stara", by.stara, true);
      add("krosno", { type: "FeatureCollection", features: ["grodzka", "obnizenie", "tunel250", "peron", "tunel84"].map((k) => by[k]) });
      add("train", empty);
      const zw = (pairs: [number, number][]) => ["interpolate", ["exponential", 1.6], ["zoom"], ...pairs.flat()] as unknown as number;
      const line = (id: string, source: string, paint: Record<string, unknown>, filter?: unknown) =>
        m.addLayer({ id, type: "line", source, layout: { "line-cap": "round", "line-join": "round" }, paint: paint as never, ...(filter ? { filter: filter as never } : {}) });
      line("l106", "l106", { "line-color": CYAN, "line-width": zw([[7, 2], [11, 4], [14, 8]]), "line-opacity": 0 });
      line("l107", "l107", { "line-color": GOLD, "line-width": zw([[7, 2.2], [11, 4]]), "line-dasharray": [1.5, 1.2], "line-opacity": 0 });
      line("l108-glow", "l108", { "line-color": "#ffffff", "line-width": zw([[7, 9], [11, 18], [14, 30]]), "line-blur": zw([[7, 6], [14, 18]]), "line-opacity": 0.35, "line-gradient": grad("rgba(0,0,0,0)") });
      line("l108", "l108", { "line-color": "#ffffff", "line-width": zw([[7, 3], [11, 5], [14, 9]]), "line-gradient": grad("rgba(0,0,0,0)") });
      line("mod-glow", "mod", { "line-width": zw([[7, 14], [11, 28]]), "line-blur": zw([[7, 8], [11, 18]]), "line-opacity": 0.55, "line-gradient": grad("rgba(0,0,0,0)") });
      line("mod", "mod", { "line-width": zw([[7, 4.5], [11, 7], [14, 11]]), "line-gradient": grad("rgba(0,0,0,0)") });
      line("stara", "stara", { "line-color": "#ffffff", "line-width": zw([[9, 5], [12, 8]]), "line-opacity": 0, "line-dasharray": [0.6, 1.2] });
      line("l638-glow", "l638", { "line-width": zw([[9, 18], [12, 34]]), "line-blur": zw([[9, 10], [12, 20]]), "line-opacity": 0.6, "line-gradient": grad("rgba(0,0,0,0)") });
      line("l638", "l638", { "line-width": zw([[9, 6], [12, 10]]), "line-gradient": grad("rgba(0,0,0,0)") });
      line("kro-obn-glow", "krosno", { "line-color": CYAN, "line-width": 64, "line-blur": 30, "line-opacity": 0 }, ["==", ["get", "id"], "obnizenie"]);
      line("kro-obn", "krosno", { "line-color": CYAN, "line-width": 20, "line-opacity": 0 }, ["==", ["get", "id"], "obnizenie"]);
      line("kro-grodzka", "krosno", { "line-color": GOLD, "line-width": 22, "line-opacity": 0 }, ["==", ["get", "id"], "grodzka"]);
      line("kro-tunel", "krosno", { "line-color": "#1b0a16", "line-width": 46, "line-opacity": 0, "line-gap-width": 0 }, ["in", ["get", "id"], ["literal", ["tunel250", "tunel84"]]]);
      line("kro-tunel-brzeg", "krosno", { "line-color": PINK, "line-width": 5, "line-gap-width": 40, "line-opacity": 0 }, ["in", ["get", "id"], ["literal", ["tunel250", "tunel84"]]]);
      line("kro-peron", "krosno", { "line-color": "#ffffff", "line-width": 12, "line-gap-width": 22, "line-opacity": 0 }, ["==", ["get", "id"], "peron"]);
      m.addLayer({ id: "train-glow", type: "circle", source: "train", paint: { "circle-radius": ["get", "r2"], "circle-color": ["get", "c"], "circle-blur": 1, "circle-opacity": 0.7 } });
      m.addLayer({ id: "train", type: "circle", source: "train", paint: { "circle-radius": ["get", "r"], "circle-color": "#ffffff", "circle-stroke-width": 4, "circle-stroke-color": ["get", "c"] } });
      setData(by);
      m.once("idle", () => {
        setMap(m);
        continueRender(handle);
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- klatka ---------- */
  useEffect(() => {
    if (!map || !data) return;
    const h = delayRender(`Linia 108 klatka ${frame}`);
    map.jumpTo({ center: [cam.lng, cam.lat], zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing });
    const reveal = (c: string, p: number) => grad(p >= 0.999 ? c : p <= 0.001 ? "rgba(0,0,0,0)" : null, c, p);
    // 1. linia 108
    const p108 = progress(frame, S.draw[0], S.draw[1], false);
    const dim108 = 1 - 0.55 * progress(frame, S.mod[0], S.mod[0] + 30); // przygaszona przy modernizacji
    map.setPaintProperty("l108", "line-gradient", reveal("#ffffff", p108));
    map.setPaintProperty("l108-glow", "line-gradient", reveal("#ffffff", p108));
    map.setPaintProperty("l108", "line-opacity", dim108);
    map.setPaintProperty("l108-glow", "line-opacity", 0.35 * dim108 * (1 - progress(frame, S.lacz[0], S.lacz[0] + 30)));
    // 2. linia 107 – Łupków
    map.setPaintProperty("l107", "line-opacity", 0.95 * win(S.l107[0], S.mod[0] + 20)(frame));
    // 3. modernizacja (magenta, rysowana Jasło → Nowy Zagórz), zostaje do końca przygaszona
    const pm = progress(frame, S.mod[0] + 20, S.mod[0] + 110, false);
    const mo = (1 - 0.4 * progress(frame, S.lacz[0] + 40, S.lacz[0] + 70)) * (1 - 0.85 * progress(frame, S.krosno[0] + 60, S.krosno[0] + 100));
    map.setPaintProperty("mod", "line-gradient", reveal(PINK, pm));
    map.setPaintProperty("mod-glow", "line-gradient", reveal(PINK, pm));
    map.setPaintProperty("mod", "line-opacity", mo);
    map.setPaintProperty("mod-glow", "line-opacity", 0.55 * mo * (1 - progress(frame, S.krosno[0] + 60, S.krosno[0] + 100)));
    // 4. łącznica
    map.setPaintProperty("l106", "line-opacity", 0.9 * win(S.lacz[0] + 10, S.krosno[0] + 40)(frame));
    const oldA = S.lacz[0] + 50, oldB = S.lacz[0] + 150, newA = S.lacz[0] + 175, newB = S.lacz[0] + 260;
    map.setPaintProperty("stara", "line-opacity", 0.55 * win(oldA - 10, S.krosno[0] + 30)(frame));
    const p638 = progress(frame, oldB + 5, newA, false);
    map.setPaintProperty("l638", "line-gradient", reveal(CORAL, p638));
    map.setPaintProperty("l638-glow", "line-gradient", reveal(CORAL, p638));
    // pociągi: dziś (biały, zatrzymanie i zmiana kierunku w Jaśle), po łącznicy (koral)
    const trains: Feature[] = [];
    const st = data.stara as Feature<LineString>;
    const nw = data.nowa as Feature<LineString>;
    const zaw = st.properties!.zawrot as number;
    if (frame >= oldA && frame <= S.krosno[0]) {
      const q = progress(frame, oldA, oldB, false);
      // postój w Jaśle: 22% czasu stoi na zawróceniu
      const qq = q < zaw * 0.78 ? q / 0.78 : q < zaw * 0.78 + 0.22 ? zaw : zaw + (q - zaw * 0.78 - 0.22) / 0.78;
      const pt = turf.along(st, Math.min(1, qq) * turf.length(st));
      trains.push({ ...pt, properties: { c: "#c7d2e8", r: 9, r2: 22 } });
    }
    if (frame >= newA && frame <= S.krosno[0]) {
      const q = progress(frame, newA, newB, false);
      const pt = turf.along(nw, q * turf.length(nw));
      trains.push({ ...pt, properties: { c: CORAL, r: 10, r2: 26 } });
    }
    // Krosno: pociąg zjeżdża w wykop
    const ko = KRO_LAB(frame);
    if (ko > 0.01) {
      const ob = data.obnizenie as Feature<LineString>;
      const q = progress(frame, 1040, 1190, false);
      const len = turf.length(ob);
      const pt = turf.along(ob, Math.min(len, q * len * 1.08));
      trains.push({ ...pt, properties: { c: CYAN, r: 11, r2: 30 } });
    }
    (map.getSource("train") as GeoJSONSource).setData({ type: "FeatureCollection", features: trains });
    // 5. Krosno
    map.setPaintProperty("kro-obn", "line-opacity", 0.95 * ko);
    map.setPaintProperty("kro-obn-glow", "line-opacity", 0.5 * ko);
    map.setPaintProperty("kro-grodzka", "line-opacity", ko);
    map.setPaintProperty("kro-tunel", "line-opacity", 0.92 * progress(frame, 1015, 1035));
    map.setPaintProperty("kro-tunel-brzeg", "line-opacity", progress(frame, 1015, 1035) * (1 - progress(frame, 1205, 1225)));
    map.setPaintProperty("kro-tunel", "line-opacity", 0.92 * progress(frame, 1015, 1035) * (1 - progress(frame, 1205, 1225)));
    map.setPaintProperty("kro-peron", "line-opacity", progress(frame, 1050, 1070) * (1 - progress(frame, 1205, 1225)));

    let fired = false;
    const done = () => {
      if (fired) return;
      fired = true;
      // etykiety: rzut na ekran po narysowaniu klatki
      for (const l of [...LABELS, ...kroLabels(data)]) {
        const el = labRefs.current.get(l.id);
        if (!el) continue;
        const p = map.project([l.lon, l.lat]);
        const o = l.o(frame);
        const inside = p.x > 30 && p.x < W - 30 && p.y > SAFE.top + 40 && p.y < H - 700;
        el.style.opacity = String(inside ? o : 0);
        el.style.transform = `translate(${p.x}px, ${p.y}px)`;
      }
      continueRender(h);
    };
    map.once("idle", done);
    const check = () => { if (fired) return; if (map.areTilesLoaded()) done(); else setTimeout(check, 100); };
    map.once("render", () => setTimeout(check, 60));
    setTimeout(done, 20000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, data, frame]);

  const kl = data ? kroLabels(data) : [];
  const endO = progress(frame, S.end[0], S.end[0] + 25);

  return (
    <AbsoluteFill style={{ background: "#060b16" }}>
      <div ref={box} style={{ position: "absolute", inset: 0, width: W, height: H }} />
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(3,6,13,0.85) 0%, rgba(3,6,13,0) 26%, rgba(3,6,13,0) 62%, rgba(3,6,13,0.8) 100%)", pointerEvents: "none" }} />
      {/* etykiety */}
      <AbsoluteFill style={{ pointerEvents: "none" }}>
        {[...LABELS, ...kl].map((l) => (
          <div key={l.id} ref={(el) => { if (el) labRefs.current.set(l.id, el); }} style={{ position: "absolute", left: 0, top: 0, opacity: 0 }}>
            <MapLabel l={l} />
          </div>
        ))}
      </AbsoluteFill>
      {/* logo */}
      <div style={{ position: "absolute", top: SAFE.top - 30, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: 1 - endO }}>
        <Img src={staticFile(LOGO.file)} style={{ width: LOGO.width * 0.62, objectFit: "contain", filter: "drop-shadow(0 4px 18px rgba(0,0,0,0.6))", opacity: interpolate(frame, [0, 10], [0, 1], clamp) }} />
      </div>
      {/* plansze z tekstem */}
      <Panel o={win(10, 200)(frame)} kicker="KOLEJ NA PODKARPACIU" title="Linia nr 108" lines={["Stróże – Jasło – Krosno – Sanok – Zagórz – Ustrzyki Dolne – Krościenko", "ok. 160 km, do granicy z Ukrainą"]} accent="#ffffff" />
      <Panel o={win(215, 340)(frame)} kicker="A ŁUPKÓW?" title="To linia 107" lines={["Do Łupkowa jedzie się linią 107, która odchodzi od 108 w Nowym Zagórzu."]} accent={GOLD} />
      <Panel o={win(355, 570)(frame)} kicker="MODERNIZACJA" title="Jasło – Nowy Zagórz" lines={["ok. 66 km nowych torów, peronów i przejazdów", "do 120 km/h (pasażerskie), 110 km/h (towarowe)"]} accent={PINK}
        chips={[{ t: "13.12.2026", d: "pociągi wracają Jasło – Krosno", c: "#20e3a2", o: progress(frame, 440, 460) }, { t: "XII 2027", d: "cała trasa do Nowego Zagórza", c: PINK, o: progress(frame, 470, 490) }]} />
      <Panel o={win(585, 720)(frame)} kicker="DZIŚ: Z RZESZOWA DO KROSNA" title="Przez Jasło i… do tyłu" lines={["Pociąg z linii 106 musi wjechać do Jasła i zmienić kierunek jazdy."]} accent="#c7d2e8" />
      <Panel o={win(725, 870)(frame)} kicker="ŁĄCZNICA JEDLICZE – SZEBNIE" title="Na skróty, bez Jasła" lines={["ok. 3,4 km torów, tunel blisko 0,5 km, przystanek Moderówka", "Rzeszów – Krosno szybciej o ok. 20–25 min"]} accent={CORAL}
        chips={[{ t: "2027 – 2029", d: "budowa (start planowany w I kw. 2027)", c: CORAL, o: progress(frame, 770, 790) }]} />
      <Panel o={win(890, 1220)(frame)} kicker="KROSNO" title="Pociąg zjeżdża pod ziemię" lines={["ok. 2 km torów poniżej ulic, bez szlabanów w centrum"]} accent={CYAN}
        chips={[{ t: "w budowie", d: "przystanek Krosno Miasto: pociągi od XII 2027", c: GOLD, o: progress(frame, 1080, 1100) }]} />
      {/* profil podłużny – Krosno */}
      <Profil frame={frame} o={win(990, 1220)(frame)} />
      {/* zakończenie */}
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: endO, background: `rgba(6,11,22,${0.55 * endO})` }}>
        <Img src={staticFile(LOGO.file)} style={{ width: LOGO.width, objectFit: "contain", filter: "drop-shadow(0 4px 18px rgba(0,0,0,0.6))", transform: `scale(${0.9 + 0.1 * endO})` }} />
      </AbsoluteFill>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 28, textAlign: "center", ...text, fontWeight: 500, fontSize: 13, color: "rgba(255,255,255,0.4)" }}>
        Źródła: PKP PLK, Wojewoda Podkarpacki · mapa © OpenStreetMap contributors, AWS Terrain Tiles, GUGiK · położenie tuneli orientacyjne
      </div>
    </AbsoluteFill>
  );
};

/* etykiety w Krośnie – z pliku danych (liczone z kilometrażu) */
const kroLabels = (data: Record<string, Feature>): Lab[] => {
  const pt = (id: string) => {
    const c = (data[`p:${id}`]?.geometry as { coordinates: number[] } | undefined)?.coordinates ?? [0, 0];
    return { lon: c[0], lat: c[1] };
  };
  return [
    { id: "k-st", name: "Krosno", sub: "stacja", ...pt("krosnoSt"), o: win(930, 1215), big: true },
    { id: "k-gr", name: "ul. Grodzka", sub: "wiadukt nad ulicą", ...pt("grodzka"), o: win(1000, 1215), color: GOLD, side: "r" },
    { id: "k-pi", name: "Tunel 250 m", sub: "ok. ul. Piastowskiej", ...pt("piastowska"), o: win(1020, 1215), color: PINK, side: "l" },
    { id: "k-km", name: "Krosno Miasto", sub: "peron pod ziemią", ...pt("krosnoMiasto"), o: win(1060, 1215), big: true, side: "r" },
    { id: "k-ha", name: "Tunel 84 m", sub: "Lwowska / Hallera", ...pt("hallera"), o: win(1035, 1215), color: PINK, side: "l" },
  ];
};

const MapLabel: React.FC<{ l: Lab }> = ({ l }) => {
  const c = l.color ?? "#ffffff";
  if (l.side) {
    const L = l.side === "l";
    return (
      <div style={{ position: "absolute", transform: L ? "translate(-100%, -50%)" : "translate(0, -50%)", display: "flex", flexDirection: L ? "row-reverse" : "row", alignItems: "center" }}>
        <div style={{ width: 12, height: 12, borderRadius: "50%", background: c, border: "2px solid #060b16", transform: L ? "translateX(50%)" : "translateX(-50%)" }} />
        <div style={{ width: 26, height: 2, background: "rgba(255,255,255,0.6)" }} />
        <div style={{ background: "rgba(6,12,26,0.84)", border: `2px solid ${c}`, borderRadius: 14, padding: "6px 14px", textAlign: L ? "right" : "left", boxShadow: "0 4px 14px rgba(0,0,0,0.5)" }}>
          <div style={{ ...text, fontWeight: l.big ? 900 : 800, fontSize: l.big ? 30 : 24, color: c === "#ffffff" ? COLORS.white : c, whiteSpace: "nowrap" }}>{l.big ? l.name.toUpperCase() : l.name}</div>
          {l.sub ? <div style={{ ...text, fontWeight: 600, fontSize: 18, color: COLORS.muted, whiteSpace: "nowrap" }}>{l.sub}</div> : null}
        </div>
      </div>
    );
  }
  return (
    <div style={{ position: "absolute", transform: l.below ? "translate(-50%, 0)" : "translate(-50%, -100%)", display: "flex", flexDirection: l.below ? "column-reverse" : "column", alignItems: "center" }}>
      <div style={{ background: "rgba(6,12,26,0.84)", border: `2px solid ${c}`, borderRadius: 14, padding: "6px 14px", textAlign: "center", boxShadow: "0 4px 14px rgba(0,0,0,0.5)" }}>
        <div style={{ ...text, fontWeight: l.big ? 900 : 800, fontSize: l.big ? 30 : 24, color: c === "#ffffff" ? COLORS.white : c, whiteSpace: "nowrap", letterSpacing: l.big ? 0.5 : 0 }}>{l.big ? l.name.toUpperCase() : l.name}</div>
        {l.sub ? <div style={{ ...text, fontWeight: 600, fontSize: 18, color: COLORS.muted, whiteSpace: "nowrap" }}>{l.sub}</div> : null}
      </div>
      <div style={{ width: 2, height: 14, background: "rgba(255,255,255,0.6)" }} />
      <div style={{ width: 12, height: 12, borderRadius: "50%", background: c, border: "2px solid #060b16", transform: l.below ? "translateY(-50%)" : "translateY(50%)" }} />
    </div>
  );
};

/* panel z tekstem pod logo */
const Panel: React.FC<{ o: number; kicker: string; title: string; lines: string[]; accent: string; chips?: { t: string; d: string; c: string; o: number }[] }> = ({ o, kicker, title, lines, accent, chips }) => {
  if (o <= 0.005) return null;
  return (
    <div style={{ position: "absolute", top: SAFE.top + 140, left: SAFE.side, right: 150, opacity: o, transform: `translateY(${(1 - o) * -18}px)` }}>
      <div style={{ background: "rgba(6,12,26,0.84)", border: "1px solid rgba(255,255,255,0.14)", borderLeft: `10px solid ${accent}`, borderRadius: 22, padding: "20px 26px" }}>
        <div style={{ ...text, fontWeight: 800, fontSize: 22, letterSpacing: 3, color: accent === "#ffffff" ? CYAN : accent }}>{kicker}</div>
        <div style={{ ...text, fontWeight: 900, fontSize: 56, lineHeight: 1.05, marginTop: 4 }}>{title}</div>
        {lines.map((x) => (
          <div key={x} style={{ ...text, fontWeight: 600, fontSize: 27, lineHeight: 1.25, color: "rgba(255,255,255,0.88)", marginTop: 8 }}>{x}</div>
        ))}
        {chips?.map((c) => (
          <div key={c.t} style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 14, opacity: c.o, transform: `translateX(${(1 - c.o) * -20}px)` }}>
            <span style={{ ...text, fontWeight: 900, fontSize: 24, color: "#060b16", background: c.c, borderRadius: 10, padding: "4px 12px", whiteSpace: "nowrap" }}>{c.t}</span>
            <span style={{ ...text, fontWeight: 700, fontSize: 24 }}>{c.d}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

/* profil podłużny – schemat obniżenia w Krośnie */
const Profil: React.FC<{ frame: number; o: number }> = ({ frame, o }) => {
  if (o <= 0.005) return null;
  const PW = W - SAFE.side - 150, PH = 250;
  const x = (km: number) => ((km - KM0) / (KM1 - KM0)) * PW;
  const GROUND = 84;
  const y = (m: number) => GROUND - m * 15;
  const pts = PROFILE.map(([k, m]) => `${x(k).toFixed(1)},${y(m).toFixed(1)}`).join(" ");
  const draw = progress(frame, 1000, 1060, false);
  // pociąg na profilu
  const q = progress(frame, 1040, 1190, false);
  const km = KM0 + (KM1 - KM0) * q;
  let mm = 0;
  for (let i = 1; i < PROFILE.length; i++) if (km <= PROFILE[i][0]) { const [k0, m0] = PROFILE[i - 1], [k1, m1] = PROFILE[i]; mm = m0 + ((km - k0) / (k1 - k0)) * (m1 - m0); break; }
  const tunnel = (a: number, b: number, label: string) => (
    <g>
      <rect x={x(a)} y={GROUND - 4} width={x(b) - x(a)} height={7 * 15 + 20} fill="rgba(255,60,158,0.16)" stroke={PINK} strokeWidth={2.5} />
      <text x={(x(a) + x(b)) / 2} y={GROUND - 14} textAnchor="middle" style={{ fontFamily: FONT_FAMILY, fontWeight: 800, fontSize: 20, fill: PINK }}>{label}</text>
    </g>
  );
  return (
    <div style={{ position: "absolute", left: SAFE.side, bottom: 420, width: PW, height: PH, opacity: o }}>
      <div style={{ position: "absolute", inset: -14, background: "rgba(6,12,26,0.84)", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 20 }} />
      <svg width={PW} height={PH} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        <text x={6} y={26} style={{ fontFamily: FONT_FAMILY, fontWeight: 800, fontSize: 20, letterSpacing: 2, fill: CYAN }}>PRZEKRÓJ (SCHEMAT)</text>
        {/* teren */}
        <rect x={0} y={GROUND} width={PW} height={PH - GROUND - 30} fill="rgba(92,140,200,0.10)" />
        <line x1={0} y1={GROUND} x2={PW} y2={GROUND} stroke="rgba(255,255,255,0.7)" strokeWidth={2} strokeDasharray="8 6" />
        <text x={PW - 4} y={GROUND - 8} textAnchor="end" style={{ fontFamily: FONT_FAMILY, fontWeight: 700, fontSize: 17, fill: "rgba(255,255,255,0.7)" }}>poziom ulic</text>
        {tunnel(70.2, 70.45, "250 m")}
        {tunnel(70.766, 70.85, "84 m")}
        {/* peron Krosno Miasto */}
        <rect x={x(70.5)} y={y(-6.8) - 16} width={x(70.75) - x(70.5)} height={10} fill="#fff" />
        <text x={(x(70.5) + x(70.75)) / 2} y={y(-6.8) + 30} textAnchor="middle" style={{ fontFamily: FONT_FAMILY, fontWeight: 800, fontSize: 18, fill: "#fff" }}>Krosno Miasto</text>
        {/* wiadukt Grodzka */}
        <text x={x(69.79)} y={y(1.2) - 14} textAnchor="middle" style={{ fontFamily: FONT_FAMILY, fontWeight: 800, fontSize: 18, fill: GOLD }}>Grodzka</text>
        {/* tor */}
        <polyline points={pts} fill="none" stroke={CYAN} strokeWidth={6} strokeLinejoin="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - draw} />
        {/* skala głębokości */}
        <line x1={x(70.45) + 6} y1={GROUND} x2={x(70.45) + 6} y2={y(-7)} stroke={GOLD} strokeWidth={2} />
        <text x={x(70.45) + 12} y={(GROUND + y(-7)) / 2 + 6} style={{ fontFamily: FONT_FAMILY, fontWeight: 900, fontSize: 22, fill: GOLD }}>~7 m</text>
        {q > 0 && q < 1 ? <circle cx={x(km)} cy={y(mm) - 6} r={11} fill="#fff" stroke={CYAN} strokeWidth={4} /> : null}
        <text x={6} y={PH - 8} style={{ fontFamily: FONT_FAMILY, fontWeight: 600, fontSize: 16, fill: "rgba(255,255,255,0.55)" }}>← stacja Krosno</text>
        <text x={PW - 4} y={PH - 8} textAnchor="end" style={{ fontFamily: FONT_FAMILY, fontWeight: 600, fontSize: 16, fill: "rgba(255,255,255,0.55)" }}>Sanok →</text>
      </svg>
    </div>
  );
};
