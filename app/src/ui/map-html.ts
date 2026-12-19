/**
 * A small Leaflet map with OpenStreetMap tiles. Runs inside a WebView (phone)
 * or an iframe (web), so it needs no Google Maps key.
 */
import { LEAFLET_CSS, LEAFLET_JS } from "./leaflet-bundle";

/**
 * Map tiles. Default: OpenStreetMap's own tiles (no key; fine for testing, not for heavy store traffic).
 * CARTO's raster maps now need an API key ("API KEY REQUIRED" watermark), so they are not the default.
 * Before the store launch set EXPO_PUBLIC_MAP_TILES / EXPO_PUBLIC_MAP_ATTRIBUTION to a provider with a licence
 * for it (e.g. MapTiler), or switch to vector tiles (OpenFreeMap).
 */
export const TILE_URL = process.env.EXPO_PUBLIC_MAP_TILES || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const TILE_ATTRIBUTION = process.env.EXPO_PUBLIC_MAP_ATTRIBUTION || "© OpenStreetMap";

export interface MapPoint {
  lat: number;
  lng: number;
  kind: "me" | "car" | "place" | "zone";
  label?: string;
  /** For kind "zone": colour of the area and price label. */
  tone?: "free" | "paid" | "no";
  /** For kind "me": how sure the GPS is (m), drawn as a light circle. */
  accuracy?: number;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The points as the page's wpSet() takes them (labels escaped). */
export const mapPointsJson = (points: MapPoint[]) => JSON.stringify(points.map((p) => ({ ...p, label: p.label ? esc(p.label) : "" })));

/**
 * The page is loaded once. Later points and centre are sent with
 * wpSet(points, center), so the map never reloads (Leaflet and the tiles
 * stay): the phone calls it with injectJavaScript, the web iframe gets it as
 * a message {t:"wp-set", points, center}.
 * padBottom: pixels covered by a panel at the bottom, so the centre is shown above it.
 */
export function mapHtml(points: MapPoint[], center: { lat: number; lng: number }, padBottom = 0): string {
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>${LEAFLET_CSS}</style>
<style>html,body,#m{margin:0;height:100%;background:#e9ece6;touch-action:none}
.leaflet-tile-pane{filter:saturate(.55) contrast(.92) brightness(1.04)}.pin{width:34px;height:44px}.me{width:18px;height:18px;border-radius:50%;background:#0a4ea2;border:3px solid #fff;box-shadow:0 0 0 6px rgba(10,78,162,.25)}
.pl{background:#0a4ea2;color:#fff;font:800 12px system-ui;border-radius:10px;padding:3px 7px;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.3)}
.zl{color:#fff;font:800 12px system-ui;border-radius:11px;padding:4px 9px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.25);display:inline-block;transform:translate(-50%,calc(-100% - 42px))}
.leaflet-control-attribution{font-size:9px}.leaflet-top.leaflet-right{margin-top:88px}.leaflet-bar a{width:44px!important;height:44px!important;line-height:44px!important;font-size:26px!important}.leaflet-bar{border-radius:14px!important;box-shadow:0 2px 8px rgba(0,0,0,.3)!important;border:0!important;overflow:hidden}</style></head><body><div id="m"></div>
<script>${LEAFLET_JS.split("</script").join("<\\/script")}</script>
<script>
var m=L.map('m',{zoomControl:true,attributionControl:true,dragging:true,touchZoom:true,tap:true});
L.tileLayer(${JSON.stringify(TILE_URL)},{maxZoom:19,attribution:${JSON.stringify(TILE_ATTRIBUTION)}}).addTo(m);m.zoomControl.setPosition('topright');
var pin='<svg class="pin" viewBox="116 74 280 400"><path d="M256 462 C226 400 126 330 126 214 A130 130 0 0 1 386 214 C386 330 286 400 256 462Z" fill="#ffd21f" stroke="#0b1726" stroke-width="10"/><path d="M160 214 Q256 128 352 214 Q256 300 160 214Z" fill="#0b1726"/><circle cx="256" cy="214" r="44" fill="#ffd21f"/><circle cx="256" cy="214" r="19" fill="#0b1726"/><circle cx="272" cy="198" r="9" fill="#fff"/></svg>';
var Z={free:'#16804a',paid:'#0a4ea2',no:'#d8262f'};var layer=L.layerGroup().addTo(m);var at=null;var pad=${Math.round(padBottom / 2)};
function wpSet(pts,c){
  layer.clearLayers();
  pts.forEach(function(p){
    if(p.kind==='zone'){var z=Z[p.tone]||Z.paid;L.circle([p.lat,p.lng],{radius:45,color:z,weight:3,opacity:.8,fillColor:z,fillOpacity:.18}).addTo(layer);
      L.marker([p.lat,p.lng],{icon:L.divIcon({html:'<div class="zl" style="background:'+z+'">'+p.label+'</div>',className:'',iconSize:[0,0]})}).addTo(layer);return;}
    if(p.kind==='me'&&p.accuracy>8)L.circle([p.lat,p.lng],{radius:p.accuracy,color:'#0a4ea2',weight:1,opacity:.5,fillColor:'#0a4ea2',fillOpacity:.1}).addTo(layer);
    var icon = p.kind==='car' ? L.divIcon({html:pin,className:'',iconSize:[34,44],iconAnchor:[17,44]})
      : p.kind==='me' ? L.divIcon({html:'<div class="me"></div>',className:'',iconSize:[24,24],iconAnchor:[12,12]})
      : L.divIcon({html:'<div class="pl">'+p.label+'</div>',className:'',iconSize:null,iconAnchor:[0,10]});
    L.marker([p.lat,p.lng],{icon:icon}).addTo(layer);
  });
  // Move only when the centre itself changed (not when the user has dragged and only the answer changed).
  if(c&&(!at||Math.abs(at.lat-c.lat)>1e-6||Math.abs(at.lng-c.lng)>1e-6)){
    var first=!at;at=c;m.setView([c.lat,c.lng],first?16:m.getZoom(),{animate:false});if(pad>0)m.panBy([0,pad],{animate:false});
  }
}
window.wpSet=wpSet;
window.addEventListener('message',function(e){try{var d=typeof e.data==='string'?JSON.parse(e.data):e.data;if(d&&d.t==='wp-set')wpSet(d.points,d.center);}catch(_){}});
wpSet(${mapPointsJson(points)},{lat:${center.lat},lng:${center.lng}});
m.on('moveend',function(){var c=m.getCenter();var s=JSON.stringify({t:'wp-move',lat:c.lat,lng:c.lng});if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(s);else if(window.parent!==window)window.parent.postMessage(s,'*');});
</script></body></html>`;
}
