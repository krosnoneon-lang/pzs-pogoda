/**
 * LINIA 108 – rolka na mapie Podkarpacia z lektorem (1080×1920, ok. 80 s).
 * Oś czasu liczona z długości nagrań lektora (public/linia108/v1…v8.mp3, ElevenLabs „Jacek Placek”, tempo 1,1×),
 * a zdarzenia na ekranie wchodzą na konkretne słowa (znaczniki czasu słów z ElevenLabs).
 *  A hook: dron nad stacją Krosno + „13 grudnia kolej wraca do Krosna”
 *  B historia: parowóz (ilustracja AI) → mapa Stróże–Zagórz 1884 → pocztówka dworca Nowy Zagórz
 *  C cała linia 108 do Krościenka   D Łupków = linia 107   E modernizacja Jasło – Nowy Zagórz
 *  F łącznica Jedlicze – Szebnie     G Krosno: dron z wykopu → tunele, przystanek, przekrój   H logo
 * Pozycje w Krośnie liczone z kilometrażu decyzji lokalizacyjnej – orientacyjne (±100–200 m).
 */
import React, { useEffect, useRef, useState } from "react";
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame, useDelayRender } from "remotion";
import * as maplibregl from "maplibre-gl";
import type { Map as MlMap, GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import * as turf from "@turf/turf";
import type { Feature, FeatureCollection, LineString } from "geojson";
import { buildStyle } from "./mapa/style";
import { camAt, progress, type Cam, type Keyframe } from "./mapa/camera";
import { COLORS, FONT_FAMILY, LOGO, MUSIC, SAFE } from "./config";

const W = 1080;
const H = 1920;
const FPS = 30;
const abs = (p: string) => new URL(staticFile(p), window.location.href).href;
const text: React.CSSProperties = { fontFamily: FONT_FAMILY, color: COLORS.white };
const CORAL = "#ff7062";
const PINK = "#FF3C9E";
const CYAN = "#5CD6F6";
const GOLD = "#FFC23D";
const SEPIA = "#e8d2a6";

/* ---------- oś czasu z lektora ---------- */
const VO = [3.736, 15.752, 5.146, 4.18, 7.184, 14.785, 20.01, 4.336]; // s, po przyspieszeniu 1,1×
const LEAD = 8; // klatki ciszy przed lektorem w każdej scenie
const SEG: { start: number; len: number }[] = [];
{
  let s = 0;
  VO.forEach((d, i) => {
    const len = LEAD + Math.ceil(d * FPS) + (i === VO.length - 1 ? 40 : 10);
    SEG.push({ start: s, len });
    s += len;
  });
}
export const L108_FRAMES = SEG[SEG.length - 1].start + SEG[SEG.length - 1].len;
/** klatka słowa: scena i, czas słowa w oryginalnym nagraniu (s) – przeliczony na tempo 1,1× */
const w = (i: number, tOrig: number) => SEG[i].start + LEAD + Math.round((tOrig / 1.1) * FPS);
const A = 0, B = 1, C = 2, D = 3, E = 4, F = 5, G = 6, HH = 7;
const end = (i: number) => SEG[i].start + SEG[i].len;

// okna nakładek (pełny ekran)
const HOOK_END = end(A);
const PAROWOZ = [SEG[B].start, w(B, 3.75)] as const; // „…austro-węgierska kolej.”
const POCZTOWKA = [w(B, 12.1), end(B) + 6] as const; // „Gdzieniegdzie … dworzec w Nowym Zagórzu.”
const WYKOP = [SEG[G].start, w(G, 6.6)] as const; // „A w Krośnie… tory schodzą pod poziom ulic”

/* ---------- kamera ---------- */
const WIDE: Cam = { lng: 21.99, lat: 49.68, zoom: 8.72, pitch: 42, bearing: 0 };
const LUP: Cam = { lng: 22.15, lat: 49.36, zoom: 8.55, pitch: 42, bearing: -6 };
const MOD: Cam = { lng: 21.86, lat: 49.62, zoom: 9.1, pitch: 48, bearing: -12 };
const LACZ: Cam = { lng: 21.585, lat: 49.715, zoom: 10.75, pitch: 50, bearing: -8 };
const KRO: Cam = { lng: 21.7722, lat: 49.6829, zoom: 15.05, pitch: 50, bearing: 122 };
const fr = (f: number) => Math.min(1, f / (L108_FRAMES - 1));
const KFS: Keyframe[] = [
  { t: 0, cam: { ...WIDE, zoom: 8.3, pitch: 30 } },
  { t: fr(PAROWOZ[1]), cam: { ...WIDE, zoom: 8.3, pitch: 30 } },
  { t: fr(POCZTOWKA[0]), cam: { ...WIDE, zoom: 8.6, pitch: 38 } },
  { t: fr(POCZTOWKA[1]), cam: WIDE },
  { t: fr(end(C)), cam: { ...WIDE, bearing: 3 } },
  { t: fr(SEG[D].start + 30), cam: LUP },
  { t: fr(end(D)), cam: { ...LUP, bearing: -2 } },
  { t: fr(SEG[E].start + 30), cam: MOD },
  { t: fr(end(E)), cam: { ...MOD, bearing: -4, zoom: MOD.zoom + 0.1 } },
  { t: fr(SEG[F].start + 35), cam: LACZ },
  { t: fr(end(F)), cam: { ...LACZ, bearing: 4, zoom: LACZ.zoom + 0.15 } },
  { t: fr(WYKOP[1] - 2), cam: KRO },
  { t: fr(end(G)), cam: { ...KRO, bearing: 130, zoom: KRO.zoom + 0.15 } },
  { t: fr(SEG[HH].start + 60), cam: { ...KRO, zoom: 12, pitch: 40, bearing: 60 } },
  { t: 1, cam: { ...KRO, zoom: 11.8, pitch: 40, bearing: 50 } },
];

/* ---------- etykiety na mapie (wchodzą na słowo lektora) ---------- */
type Lab = { id: string; name: string; lon: number; lat: number; o: (f: number) => number; big?: boolean; color?: string; sub?: string; below?: boolean; side?: "l" | "r" };
const win = (a: number, b: number, fi = 10, fo = 12) => (f: number) => progress(f, a, a + fi) * (1 - progress(f, b - fo, b));
const LABELS: Lab[] = [
  { id: "stroze", name: "← Stróże", sub: "Małopolska", lon: 21.3, lat: 49.75, o: win(w(B, 3.9), end(C)), below: true },
  { id: "zagorz", name: "Zagórz", sub: "1884", lon: 22.2569, lat: 49.5223, o: (f) => Math.max(win(w(B, 4.6), POCZTOWKA[0] + 10)(f), 0), color: SEPIA, below: true },
  { id: "jaslo", name: "Jasło", lon: 21.4743, lat: 49.7397, o: (f) => Math.max(win(w(C, 1.75), end(E))(f), win(SEG[F].start, end(F))(f)), big: true },
  { id: "krosno", name: "Krosno", lon: 21.7483, lat: 49.6939, o: (f) => Math.max(win(w(C, 2.19), end(E))(f), win(SEG[F].start, end(F))(f)), big: true, below: true },
  { id: "sanok", name: "Sanok", lon: 22.2047, lat: 49.5582, o: win(w(C, 2.69), end(E)), big: true },
  { id: "krosc", name: "Krościenko", sub: "granica z Ukrainą", lon: 22.7, lat: 49.481, o: win(w(C, 3.53), end(D)) },
  { id: "lupkow", name: "Łupków", sub: "linia 107", lon: 22.0384, lat: 49.2508, o: win(w(D, 0.22), end(D)), color: GOLD, below: true },
  { id: "nzagorz", name: "Nowy Zagórz", lon: 22.2569, lat: 49.5223, o: win(w(D, 3.47), end(E)), below: true },
  { id: "rzeszow", name: "↑ z Rzeszowa", sub: "linia 106", lon: 21.69, lat: 49.79, o: win(w(F, 1.03), end(F)), color: CYAN },
  { id: "szebnie", name: "Szebnie", lon: 21.6357, lat: 49.7597, o: win(w(F, 6.79), end(F)), side: "r" },
  { id: "jedlicze", name: "Jedlicze", lon: 21.648, lat: 49.719, o: win(w(F, 5.92), end(F)), below: true },
  { id: "moderowka", name: "Moderówka", sub: "nowy przystanek", lon: 21.6285, lat: 49.7455, o: win(w(F, 12.1), end(F)), color: CORAL, side: "l" },
];

const empty: FeatureCollection = { type: "FeatureCollection", features: [] };
/** line-gradient zawsze jako wyrażenie z line-progress (stała wartość nie jest dozwolona) */
const grad = (solid: string | null, c = "#fff", p = 1) =>
  (solid ? ["interpolate", ["linear"], ["line-progress"], 0, solid, 1, solid] : ["step", ["line-progress"], c, p, "rgba(0,0,0,0)"]) as unknown as string;

/** profil podłużny w Krośnie (schemat): km → wysokość toru względem terenu [m] */
const PROFILE: [number, number][] = [
  [69.55, 0], [69.7, 0], [69.79, 1.2], [69.88, 0.6], [70.05, -3.5], [70.2, -6.6], [70.45, -7], [70.75, -6.5], [70.85, -6.2], [71.3, -3.5], [71.8, -1], [72.1, 0], [72.25, 0],
];
const KM0 = 69.55, KM1 = 72.25;
const ZAGORZ_FRAC = 0.6304; // położenie Nowego Zagórza na linii 108 (od zachodniego końca danych)

// Krosno – zdarzenia
const K_MAP = WYKOP[1];
const K_PIAST = w(G, 8.94);
const K_HALL = w(G, 10.5);
const K_KM = w(G, 13.79);
const K_SZLAB = w(G, 16.83);
const K_TRAIN = [K_MAP + 10, K_SZLAB + 20] as const;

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
      m.setPaintProperty("rail-czynna", "line-opacity", 0.35);
      for (const id of ["rail-czynna-podklady", "rail-budowa", "rail-planowana"]) m.setLayoutProperty(id, "visibility", "none");
      const add = (id: string, f: Feature | FeatureCollection, metrics = false) => m.addSource(id, { type: "geojson", data: f, lineMetrics: metrics });
      add("l108", by.l108, true);
      add("mod", by.mod, true);
      add("l107", by.l107);
      add("l106", by.l106);
      add("l638", by.l638, true);
      add("stara", by.stara, true);
      add("krosno", { type: "FeatureCollection", features: ["obnizenie", "tunel250", "peron", "tunel84"].map((k) => by[k]) });
      add("train", empty);
      const zw = (pairs: [number, number][]) => ["interpolate", ["exponential", 1.6], ["zoom"], ...pairs.flat()] as unknown as number;
      const line = (id: string, source: string, paint: Record<string, unknown>, filter?: unknown) =>
        m.addLayer({ id, type: "line", source, layout: { "line-cap": "round", "line-join": "round" }, paint: paint as never, ...(filter ? { filter: filter as never } : {}) });
      line("l106", "l106", { "line-color": CYAN, "line-width": zw([[7, 2], [11, 4], [14, 8]]), "line-opacity": 0 });
      line("l107", "l107", { "line-color": GOLD, "line-width": zw([[7, 2.2], [11, 4]]), "line-dasharray": [1.5, 1.2], "line-opacity": 0 });
      line("l108-glow", "l108", { "line-width": zw([[7, 9], [11, 18], [14, 30]]), "line-blur": zw([[7, 6], [14, 18]]), "line-opacity": 0.35, "line-gradient": grad("rgba(0,0,0,0)") });
      line("l108", "l108", { "line-width": zw([[7, 3], [11, 5], [14, 9]]), "line-gradient": grad("rgba(0,0,0,0)") });
      line("mod-glow", "mod", { "line-width": zw([[7, 14], [11, 28]]), "line-blur": zw([[7, 8], [11, 18]]), "line-opacity": 0.55, "line-gradient": grad("rgba(0,0,0,0)") });
      line("mod", "mod", { "line-width": zw([[7, 4.5], [11, 7], [14, 11]]), "line-gradient": grad("rgba(0,0,0,0)") });
      line("stara", "stara", { "line-color": "#ffffff", "line-width": zw([[9, 5], [12, 8]]), "line-opacity": 0, "line-dasharray": [0.6, 1.2] });
      line("l638-glow", "l638", { "line-width": zw([[9, 18], [12, 34]]), "line-blur": zw([[9, 10], [12, 20]]), "line-opacity": 0.6, "line-gradient": grad("rgba(0,0,0,0)") });
      line("l638", "l638", { "line-width": zw([[9, 6], [12, 10]]), "line-gradient": grad("rgba(0,0,0,0)") });
      line("kro-obn-glow", "krosno", { "line-color": CYAN, "line-width": 64, "line-blur": 30, "line-opacity": 0 }, ["==", ["get", "id"], "obnizenie"]);
      line("kro-obn", "krosno", { "line-color": CYAN, "line-width": 20, "line-opacity": 0 }, ["==", ["get", "id"], "obnizenie"]);
      line("kro-tunel", "krosno", { "line-color": "#1b0a16", "line-width": 46, "line-opacity": 0 }, ["in", ["get", "id"], ["literal", ["tunel250", "tunel84"]]]);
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
    const set = (l: string, k: string, v: unknown) => map.setPaintProperty(l, k, v);

    // linia 108: B rysuje Stróże → Zagórz („Ze Stróży do Zagórza”), C dorysowuje do Krościenka („aż do Krościenka”)
    const p108 = frame < SEG[C].start
      ? ZAGORZ_FRAC * progress(frame, w(B, 3.77), w(B, 5.07), false)
      : ZAGORZ_FRAC + (1 - ZAGORZ_FRAC) * progress(frame, w(C, 2.7), w(C, 4.1), false);
    const c108 = frame < SEG[C].start ? SEPIA : "#ffffff";
    const dim108 = 1 - 0.55 * progress(frame, SEG[E].start, SEG[E].start + 20);
    set("l108", "line-gradient", reveal(c108, p108));
    set("l108-glow", "line-gradient", reveal(c108, p108));
    set("l108", "line-opacity", dim108);
    set("l108-glow", "line-opacity", 0.35 * dim108 * (1 - progress(frame, SEG[F].start, SEG[F].start + 20)));
    // D: linia 107 na „linia sto siedem”
    set("l107", "line-opacity", 0.95 * win(w(D, 1.61), SEG[E].start + 20)(frame));
    // E: modernizacja rysowana na „Odcinek Jasło – Nowy Zagórz”
    const pm = progress(frame, w(E, 0.1), w(E, 1.9), false);
    const mo = (1 - 0.4 * progress(frame, SEG[F].start + 20, SEG[F].start + 40)) * (frame >= WYKOP[0] ? 0.15 : 1);
    set("mod", "line-gradient", reveal(PINK, pm));
    set("mod-glow", "line-gradient", reveal(PINK, pm));
    set("mod", "line-opacity", mo);
    set("mod-glow", "line-opacity", frame >= WYKOP[0] ? 0 : 0.55 * mo);
    // F: łącznica
    set("l106", "line-opacity", 0.9 * win(w(F, 0.9), end(F))(frame));
    const oldA = w(F, 0.46), oldJ = w(F, 3.0), oldGo = w(F, 4.4), oldB = w(F, 5.6);
    set("stara", "line-opacity", 0.55 * win(oldA - 6, end(F))(frame));
    const p638 = progress(frame, w(F, 5.26), w(F, 7.2), false);
    set("l638", "line-gradient", reveal(CORAL, p638));
    set("l638-glow", "line-gradient", reveal(CORAL, p638));
    const trains: Feature[] = [];
    const st = data.stara as Feature<LineString>;
    const nw = data.nowa as Feature<LineString>;
    const zaw = st.properties!.zawrot as number;
    if (frame >= oldA && frame < end(F)) {
      // do Jasła, postój (zmiana kierunku), dalej do Krosna
      const q = frame < oldJ ? zaw * progress(frame, oldA, oldJ, false) : frame < oldGo ? zaw : zaw + (1 - zaw) * progress(frame, oldGo, oldB, false);
      const pt = turf.along(st, q * turf.length(st));
      trains.push({ ...pt, properties: { c: "#c7d2e8", r: 9, r2: 22 } });
    }
    const newA = w(F, 8.23), newB = w(F, 12.9);
    if (frame >= newA && frame < end(F)) {
      const pt = turf.along(nw, progress(frame, newA, newB, false) * turf.length(nw));
      trains.push({ ...pt, properties: { c: CORAL, r: 10, r2: 26 } });
    }
    // G: Krosno
    const ko = win(K_MAP, end(G) + 20)(frame);
    if (ko > 0.01) {
      const ob = data.obnizenie as Feature<LineString>;
      const len = turf.length(ob);
      const pt = turf.along(ob, progress(frame, K_TRAIN[0], K_TRAIN[1], false) * len);
      trains.push({ ...pt, properties: { c: CYAN, r: 11, r2: 30 } });
    }
    (map.getSource("train") as GeoJSONSource).setData({ type: "FeatureCollection", features: trains });
    set("kro-obn", "line-opacity", 0.95 * ko);
    set("kro-obn-glow", "line-opacity", 0.5 * ko);
    const tun = progress(frame, K_PIAST, K_PIAST + 12) * (1 - progress(frame, end(G), end(G) + 20));
    set("kro-tunel", "line-opacity", 0.92 * tun);
    set("kro-tunel-brzeg", "line-opacity", tun);
    set("kro-peron", "line-opacity", progress(frame, K_KM, K_KM + 12) * (1 - progress(frame, end(G), end(G) + 20)));

    let fired = false;
    const done = () => {
      if (fired) return;
      fired = true;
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
  const endO = progress(frame, SEG[HH].start, SEG[HH].start + 20);
  const s = (i: number) => SEG[i].start;

  return (
    <AbsoluteFill style={{ background: "#060b16" }}>
      <div ref={box} style={{ position: "absolute", inset: 0, width: W, height: H }} />
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(3,6,13,0.85) 0%, rgba(3,6,13,0) 26%, rgba(3,6,13,0) 62%, rgba(3,6,13,0.8) 100%)", pointerEvents: "none" }} />
      <AbsoluteFill style={{ pointerEvents: "none" }}>
        {[...LABELS, ...kl].map((l) => (
          <div key={l.id} ref={(el) => { if (el) labRefs.current.set(l.id, el); }} style={{ position: "absolute", left: 0, top: 0, opacity: 0 }}>
            <MapLabel l={l} />
          </div>
        ))}
      </AbsoluteFill>

      {/* plansze na mapie – zgodne z lektorem */}
      <Panel o={win(w(B, 3.9), POCZTOWKA[0] + 4)(frame)} kicker="AUSTRO-WĘGIERSKA KOLEJ" title="1884" accent={SEPIA}
        lines={[{ t: "Stróże – Zagórz", at: w(B, 3.9) }, { t: "Galicyjska Kolej Transwersalna", at: w(B, 9.6) }]} frame={frame} />
      <Panel o={win(s(C), end(C))(frame)} kicker="DZIŚ" title="Linia nr 108" accent="#ffffff"
        lines={[{ t: "Stróże – Jasło – Krosno – Sanok – Krościenko", at: w(C, 1.0) }, { t: "do granicy z Ukrainą", at: w(C, 4.2) }]} frame={frame} />
      <Panel o={win(s(D), end(D))(frame)} kicker="A ŁUPKÓW?" title="To linia 107" accent={GOLD}
        lines={[{ t: "odbija od 108 w Nowym Zagórzu", at: w(D, 2.6) }]} frame={frame} />
      <Panel o={win(s(E), end(E))(frame)} kicker="MODERNIZACJA" title="Jasło – Nowy Zagórz" accent={PINK}
        lines={[{ t: "prawie 70 km linii", at: w(E, 3.99) }, { t: "pociągi do 120 km/h", at: w(E, 5.63) }]} frame={frame} />
      <Panel o={win(s(F), w(F, 5.1))(frame)} kicker="DZIŚ: Z RZESZOWA DO KROSNA" title="Przez Jasło i zmiana kierunku" accent="#c7d2e8"
        lines={[]} frame={frame} />
      <Panel o={win(w(F, 5.1), end(F))(frame)} kicker="ŁĄCZNICA JEDLICZE – SZEBNIE" title="Na skróty, bez Jasła" accent={CORAL}
        lines={[{ t: "3,5 km torów", at: w(F, 8.23) }, { t: "tunel", at: w(F, 10.31) }, { t: "nowy przystanek Moderówka", at: w(F, 11.49) }]}
        chips={[{ t: "−25 min", d: "zysk na trasie Rzeszów – Krosno", c: CORAL, at: w(F, 13.37) }]} frame={frame} />
      <Panel o={win(K_MAP, end(G))(frame)} kicker="KROSNO" title="Tory pod poziomem ulic" accent={CYAN}
        lines={[{ t: "blisko 2 km, nawet 7 m w dół", at: K_MAP }]}
        chips={[{ t: "XII 2027", d: "koniec szlabanów w centrum", c: GOLD, at: K_SZLAB }]} frame={frame} />
      <Profil frame={frame} o={win(K_MAP, end(G))(frame)} />

      {/* ---------- nakładki pełnoekranowe ---------- */}
      {/* A: hook – dron nad stacją Krosno */}
      <Sequence from={0} durationInFrames={HOOK_END + 8}>
        <Fade frame={frame} a={0} b={HOOK_END + 8} fin={0}>
          <OffthreadVideo src={staticFile("linia108/dworzec.mp4")} muted playbackRate={3.07 / ((HOOK_END + 8) / FPS)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(3,6,13,0.55) 0%, rgba(3,6,13,0) 30%, rgba(3,6,13,0) 45%, rgba(3,6,13,0.75) 85%)" }} />
          <div style={{ position: "absolute", left: SAFE.side, right: 150, top: 1020, ...text }}>
            <div style={{ fontWeight: 900, fontSize: 118, lineHeight: 1, color: GOLD, opacity: progress(frame, w(A, 0), w(A, 0) + 8), transform: `scale(${0.9 + 0.1 * progress(frame, w(A, 0), w(A, 0) + 8)})`, transformOrigin: "left center", textShadow: "0 6px 24px rgba(0,0,0,0.7)" }}>13 GRUDNIA</div>
            <div style={{ fontWeight: 900, fontSize: 70, lineHeight: 1.05, marginTop: 12, opacity: progress(frame, w(A, 1.02), w(A, 1.02) + 8), textShadow: "0 6px 24px rgba(0,0,0,0.7)" }}>KOLEJ WRACA<br />DO KROSNA</div>
          </div>
          <Caption t="Stacja Krosno · listopad 2026" />
        </Fade>
      </Sequence>
      {/* B: parowóz – ilustracja */}
      <Fade frame={frame} a={PAROWOZ[0]} b={PAROWOZ[1]} fin={8}>
        <Img src={staticFile("linia108/parowoz.png")} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${interpolate(frame, [PAROWOZ[0], PAROWOZ[1]], [1.04, 1.14])})`, filter: "sepia(0.25)" }} />
        <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(3,6,13,0.8) 0%, rgba(3,6,13,0.55) 22%, rgba(3,6,13,0) 34%, rgba(3,6,13,0) 60%, rgba(3,6,13,0.6) 100%)" }} />
        <div style={{ position: "absolute", left: SAFE.side, right: 150, top: SAFE.top + 160, ...text, fontWeight: 900, fontSize: 64, lineHeight: 1.05, color: SEPIA, textShadow: "0 4px 18px rgba(0,0,0,0.8)", opacity: progress(frame, w(B, 1.75), w(B, 1.75) + 10) }}>
          AUSTRO-WĘGIERSKA<br />KOLEJ
        </div>
        <Caption t="Ilustracja (AI)" />
      </Fade>
      {/* B: pocztówka – dworzec Nowy Zagórz */}
      <Fade frame={frame} a={POCZTOWKA[0]} b={POCZTOWKA[1]} fin={8}>
        <AbsoluteFill style={{ background: "#1d1710" }}>
          <Img src={staticFile("linia108/zagorz.jpg")} style={{ position: "absolute", inset: -60, width: W + 120, height: H + 120, objectFit: "cover", filter: "blur(28px) sepia(0.6) brightness(0.45)" }} />
          <div style={{ position: "absolute", left: 40, right: 40, top: 640, transform: `scale(${interpolate(frame, [POCZTOWKA[0], POCZTOWKA[1]], [1, 1.08])})` }}>
            <Img src={staticFile("linia108/zagorz.jpg")} style={{ width: "100%", borderRadius: 6, boxShadow: "0 18px 50px rgba(0,0,0,0.7)", filter: "sepia(0.15)" }} />
          </div>
          <div style={{ position: "absolute", left: SAFE.side, right: 150, top: SAFE.top + 160, ...text, fontWeight: 900, fontSize: 60, lineHeight: 1.05, color: SEPIA, textShadow: "0 4px 18px rgba(0,0,0,0.8)" }}>
            Dworzec<br />Nowy Zagórz
          </div>
          <Caption t="Fot. archiwalna / fotopolska.eu" />
        </AbsoluteFill>
      </Fade>
      {/* G: dron nad wykopem w Krośnie */}
      <Sequence from={WYKOP[0]} durationInFrames={WYKOP[1] - WYKOP[0]}>
        <Fade frame={frame} a={WYKOP[0]} b={WYKOP[1]} fin={8}>
          <OffthreadVideo src={staticFile("linia108/wykop.mp4")} muted playbackRate={3.11 / ((WYKOP[1] - WYKOP[0]) / FPS)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(3,6,13,0.55) 0%, rgba(3,6,13,0) 30%, rgba(3,6,13,0) 60%, rgba(3,6,13,0.6) 100%)" }} />
          <div style={{ position: "absolute", left: SAFE.side, right: 150, top: SAFE.top + 160, ...text }}>
            <div style={{ fontWeight: 800, fontSize: 24, letterSpacing: 3, color: CYAN }}>KROSNO</div>
            <div style={{ fontWeight: 900, fontSize: 60, lineHeight: 1.05, textShadow: "0 4px 18px rgba(0,0,0,0.8)" }}>Najbardziej<br />spektakularna<br />przebudowa</div>
            <div style={{ fontWeight: 700, fontSize: 30, marginTop: 14, opacity: progress(frame, w(G, 4.83), w(G, 4.83) + 8), textShadow: "0 4px 18px rgba(0,0,0,0.8)" }}>tory schodzą pod poziom ulic</div>
          </div>
          <Caption t="Krosno · 3 grudnia 2026 · trwają prace" />
        </Fade>
      </Sequence>

      {/* logo */}
      <div style={{ position: "absolute", top: SAFE.top - 30, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: 1 - endO }}>
        <Img src={staticFile(LOGO.file)} style={{ width: LOGO.width * 0.62, objectFit: "contain", filter: "drop-shadow(0 4px 18px rgba(0,0,0,0.6))" }} />
      </div>
      {/* H: zakończenie */}
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: endO, background: `rgba(6,11,22,${0.6 * endO})` }}>
        <Img src={staticFile(LOGO.file)} style={{ width: LOGO.width, objectFit: "contain", filter: "drop-shadow(0 4px 18px rgba(0,0,0,0.6))", transform: `scale(${0.9 + 0.1 * endO})` }} />
        <div style={{ ...text, fontWeight: 800, fontSize: 40, marginTop: 40, opacity: progress(frame, w(HH, 1.67), w(HH, 1.67) + 10) }}>Obserwuj nas</div>
      </AbsoluteFill>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 28, textAlign: "center", ...text, fontWeight: 500, fontSize: 13, color: "rgba(255,255,255,0.4)" }}>
        Źródła: PKP PLK, Wojewoda Podkarpacki · mapa © OpenStreetMap contributors, AWS Terrain Tiles, GUGiK · położenie tuneli orientacyjne
      </div>

      {/* dźwięk: lektor scena po scenie + muzyka pod spodem */}
      {VO.map((_, i) => (
        <Sequence key={i} from={SEG[i].start + LEAD} durationInFrames={Math.ceil(VO[i] * FPS) + 4}>
          <Audio src={staticFile(`linia108/v${i + 1}.mp3`)} volume={1} />
        </Sequence>
      ))}
      <Audio src={staticFile(MUSIC.file)} loop volume={(f) => 0.16 * interpolate(f, [0, 15, L108_FRAMES - 45, L108_FRAMES - 1], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })} />
    </AbsoluteFill>
  );
};

/* przenikanie nakładki pełnoekranowej */
const Fade: React.FC<{ frame: number; a: number; b: number; fin: number; children: React.ReactNode }> = ({ frame, a, b, fin, children }) => {
  if (frame < a || frame >= b) return null;
  const o = (fin ? progress(frame, a, a + fin) : 1) * (1 - progress(frame, b - 8, b));
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

const Caption: React.FC<{ t: string }> = ({ t }) => (
  <div style={{ position: "absolute", left: SAFE.side, bottom: 430, ...text, fontWeight: 700, fontSize: 24, background: "rgba(6,12,26,0.7)", borderRadius: 10, padding: "6px 14px" }}>{t}</div>
);

/* etykiety w Krośnie – na słowa lektora */
const kroLabels = (data: Record<string, Feature>): Lab[] => {
  const pt = (id: string) => {
    const c = (data[`p:${id}`]?.geometry as { coordinates: number[] } | undefined)?.coordinates ?? [0, 0];
    return { lon: c[0], lat: c[1] };
  };
  const e = end(G);
  return [
    { id: "k-pi", name: "Tunel pod Piastowską", ...pt("piastowska"), o: win(K_PIAST, e), color: PINK, side: "l" },
    { id: "k-ha", name: "Tunel", sub: "Lwowska / Hallera", ...pt("hallera"), o: win(K_HALL, e), color: PINK, side: "l" },
    { id: "k-km", name: "Krosno Miasto", sub: "przystanek w wykopie", ...pt("krosnoMiasto"), o: win(K_KM, e), big: true, side: "r" },
  ];
};

const MapLabel: React.FC<{ l: Lab }> = ({ l }) => {
  const c = l.color ?? "#ffffff";
  const box = (align: "left" | "right" | "center") => (
    <div style={{ background: "rgba(6,12,26,0.84)", border: `2px solid ${c}`, borderRadius: 14, padding: "6px 14px", textAlign: align, boxShadow: "0 4px 14px rgba(0,0,0,0.5)" }}>
      <div style={{ ...text, fontWeight: l.big ? 900 : 800, fontSize: l.big ? 30 : 24, color: c === "#ffffff" ? COLORS.white : c, whiteSpace: "nowrap", letterSpacing: l.big ? 0.5 : 0 }}>{l.big ? l.name.toUpperCase() : l.name}</div>
      {l.sub ? <div style={{ ...text, fontWeight: 600, fontSize: 18, color: COLORS.muted, whiteSpace: "nowrap" }}>{l.sub}</div> : null}
    </div>
  );
  const dot = (t: string) => <div style={{ width: 12, height: 12, borderRadius: "50%", background: c, border: "2px solid #060b16", transform: t }} />;
  if (l.side) {
    const L = l.side === "l";
    return (
      <div style={{ position: "absolute", transform: L ? "translate(-100%, -50%)" : "translate(0, -50%)", display: "flex", flexDirection: L ? "row-reverse" : "row", alignItems: "center" }}>
        {dot(L ? "translateX(50%)" : "translateX(-50%)")}
        <div style={{ width: 26, height: 2, background: "rgba(255,255,255,0.6)" }} />
        {box(L ? "right" : "left")}
      </div>
    );
  }
  return (
    <div style={{ position: "absolute", transform: l.below ? "translate(-50%, 0)" : "translate(-50%, -100%)", display: "flex", flexDirection: l.below ? "column-reverse" : "column", alignItems: "center" }}>
      {box("center")}
      <div style={{ width: 2, height: 14, background: "rgba(255,255,255,0.6)" }} />
      {dot(l.below ? "translateY(-50%)" : "translateY(50%)")}
    </div>
  );
};

/* panel z tekstem pod logo; linijki i chipy wchodzą na słowa lektora */
const Panel: React.FC<{ o: number; frame: number; kicker: string; title: string; lines: { t: string; at: number }[]; accent: string; chips?: { t: string; d: string; c: string; at: number }[] }> = ({ o, frame, kicker, title, lines, accent, chips }) => {
  if (o <= 0.005) return null;
  return (
    <div style={{ position: "absolute", top: SAFE.top + 140, left: SAFE.side, right: 150, opacity: o, transform: `translateY(${(1 - o) * -18}px)` }}>
      <div style={{ background: "rgba(6,12,26,0.84)", border: "1px solid rgba(255,255,255,0.14)", borderLeft: `10px solid ${accent}`, borderRadius: 22, padding: "20px 26px" }}>
        <div style={{ ...text, fontWeight: 800, fontSize: 22, letterSpacing: 3, color: accent === "#ffffff" ? CYAN : accent }}>{kicker}</div>
        <div style={{ ...text, fontWeight: 900, fontSize: 56, lineHeight: 1.05, marginTop: 4 }}>{title}</div>
        {lines.map((x) => {
          const lo = progress(frame, x.at, x.at + 8);
          return <div key={x.t} style={{ ...text, fontWeight: 600, fontSize: 28, lineHeight: 1.25, color: "rgba(255,255,255,0.9)", marginTop: 8, opacity: lo, transform: `translateX(${(1 - lo) * -16}px)` }}>{x.t}</div>;
        })}
        {chips?.map((c) => {
          const co = progress(frame, c.at, c.at + 8);
          return (
            <div key={c.t} style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 14, opacity: co, transform: `translateX(${(1 - co) * -20}px)` }}>
              <span style={{ ...text, fontWeight: 900, fontSize: 26, color: "#060b16", background: c.c, borderRadius: 10, padding: "4px 12px", whiteSpace: "nowrap" }}>{c.t}</span>
              <span style={{ ...text, fontWeight: 700, fontSize: 24 }}>{c.d}</span>
            </div>
          );
        })}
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
  const draw = progress(frame, K_MAP, K_MAP + 40, false);
  const q = progress(frame, K_TRAIN[0], K_TRAIN[1], false);
  const km = KM0 + (KM1 - KM0) * q;
  let mm = 0;
  for (let i = 1; i < PROFILE.length; i++) if (km <= PROFILE[i][0]) { const [k0, m0] = PROFILE[i - 1], [k1, m1] = PROFILE[i]; mm = m0 + ((km - k0) / (k1 - k0)) * (m1 - m0); break; }
  const tunO = progress(frame, K_PIAST, K_PIAST + 10);
  const tun2O = progress(frame, K_HALL, K_HALL + 10);
  const kmO = progress(frame, K_KM, K_KM + 10);
  const tunnel = (a: number, b: number, label: string, op: number) => (
    <g opacity={op}>
      <rect x={x(a)} y={GROUND - 4} width={x(b) - x(a)} height={7 * 15 + 20} fill="rgba(255,60,158,0.16)" stroke={PINK} strokeWidth={2.5} />
      <text x={(x(a) + x(b)) / 2} y={GROUND - 14} textAnchor="middle" style={{ fontFamily: FONT_FAMILY, fontWeight: 800, fontSize: 20, fill: PINK }}>{label}</text>
    </g>
  );
  return (
    <div style={{ position: "absolute", left: SAFE.side, bottom: 420, width: PW, height: PH, opacity: o }}>
      <div style={{ position: "absolute", inset: -14, background: "rgba(6,12,26,0.84)", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 20 }} />
      <svg width={PW} height={PH} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        <text x={6} y={26} style={{ fontFamily: FONT_FAMILY, fontWeight: 800, fontSize: 20, letterSpacing: 2, fill: CYAN }}>PRZEKRÓJ (SCHEMAT)</text>
        <rect x={0} y={GROUND} width={PW} height={PH - GROUND - 30} fill="rgba(92,140,200,0.10)" />
        <line x1={0} y1={GROUND} x2={PW} y2={GROUND} stroke="rgba(255,255,255,0.7)" strokeWidth={2} strokeDasharray="8 6" />
        <text x={PW - 4} y={GROUND - 8} textAnchor="end" style={{ fontFamily: FONT_FAMILY, fontWeight: 700, fontSize: 17, fill: "rgba(255,255,255,0.7)" }}>poziom ulic</text>
        {tunnel(70.2, 70.45, "Piastowska", tunO)}
        {tunnel(70.766, 70.85, "Lwowska", tun2O)}
        <g opacity={kmO}>
          <rect x={x(70.5)} y={y(-6.8) - 16} width={x(70.75) - x(70.5)} height={10} fill="#fff" />
          <text x={(x(70.5) + x(70.75)) / 2} y={y(-6.8) + 30} textAnchor="middle" style={{ fontFamily: FONT_FAMILY, fontWeight: 800, fontSize: 18, fill: "#fff" }}>Krosno Miasto</text>
        </g>
        <polyline points={pts} fill="none" stroke={CYAN} strokeWidth={6} strokeLinejoin="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - draw} />
        <g opacity={progress(frame, w(G, 7.19), w(G, 7.19) + 8)}>
          <line x1={x(70.45) + 6} y1={GROUND} x2={x(70.45) + 6} y2={y(-7)} stroke={GOLD} strokeWidth={2} />
          <text x={x(70.45) + 12} y={(GROUND + y(-7)) / 2 + 6} style={{ fontFamily: FONT_FAMILY, fontWeight: 900, fontSize: 22, fill: GOLD }}>~7 m</text>
        </g>
        {q > 0 && q < 1 ? <circle cx={x(km)} cy={y(mm) - 6} r={11} fill="#fff" stroke={CYAN} strokeWidth={4} /> : null}
        <text x={6} y={PH - 8} style={{ fontFamily: FONT_FAMILY, fontWeight: 600, fontSize: 16, fill: "rgba(255,255,255,0.55)" }}>← stacja Krosno</text>
        <text x={PW - 4} y={PH - 8} textAnchor="end" style={{ fontFamily: FONT_FAMILY, fontWeight: 600, fontSize: 16, fill: "rgba(255,255,255,0.55)" }}>Sanok →</text>
      </svg>
    </div>
  );
};
