/**
 * A small Leaflet map with OpenStreetMap tiles. Runs inside a WebView (phone)
 * or an iframe (web), so it needs no Google Maps key.
 */
import { LEAFLET_CSS, LEAFLET_JS } from "./leaflet-bundle";

export interface MapPoint {
  lat: number;
  lng: number;
  kind: "me" | "car" | "place";
  label?: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function mapHtml(points: MapPoint[], center: { lat: number; lng: number }): string {
  const pts = JSON.stringify(points.map((p) => ({ ...p, label: p.label ? esc(p.label) : "" })));
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>${LEAFLET_CSS}</style>
<style>html,body,#m{margin:0;height:100%;background:#e9ece6}
.pin{width:34px;height:44px}.me{width:18px;height:18px;border-radius:50%;background:#0a4ea2;border:3px solid #fff;box-shadow:0 0 0 6px rgba(10,78,162,.25)}
.pl{background:#0a4ea2;color:#fff;font:800 12px system-ui;border-radius:10px;padding:3px 7px;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.3)}
.leaflet-control-attribution{font-size:9px}</style></head><body><div id="m"></div>
<script>${LEAFLET_JS.split("</script").join("<\\/script")}</script>
<script>
var m=L.map('m',{zoomControl:false,attributionControl:true}).setView([${center.lat},${center.lng}],16);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(m);
var pin='<svg class="pin" viewBox="116 74 280 400"><path d="M256 462 C226 400 126 330 126 214 A130 130 0 0 1 386 214 C386 330 286 400 256 462Z" fill="#ffd21f" stroke="#0b1726" stroke-width="10"/><path d="M160 214 Q256 128 352 214 Q256 300 160 214Z" fill="#0b1726"/><circle cx="256" cy="214" r="44" fill="#ffd21f"/><circle cx="256" cy="214" r="19" fill="#0b1726"/><circle cx="272" cy="198" r="9" fill="#fff"/></svg>';
var b=[];
${pts}.forEach(function(p){
  var icon = p.kind==='car' ? L.divIcon({html:pin,className:'',iconSize:[34,44],iconAnchor:[17,44]})
    : p.kind==='me' ? L.divIcon({html:'<div class="me"></div>',className:'',iconSize:[24,24],iconAnchor:[12,12]})
    : L.divIcon({html:'<div class="pl">'+p.label+'</div>',className:'',iconSize:null,iconAnchor:[0,10]});
  L.marker([p.lat,p.lng],{icon:icon}).addTo(m); b.push([p.lat,p.lng]);
});
</script></body></html>`;
}
