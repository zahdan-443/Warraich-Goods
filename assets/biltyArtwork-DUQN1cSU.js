const p=""+new URL("mazda_stamp_sketch-CeWHwI4a.jpg",import.meta.url).href,u=p,v="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 96" fill="none">
  <g transform="rotate(-7 140 52)" stroke="#1d4ed8" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path d="M226 42 C222 28, 212 30, 214 44 C216 58, 200 66, 186 58 C178 52, 182 32, 188 22" stroke-width="3.4"/>
    <circle cx="222" cy="24" r="2.2" fill="#1d4ed8" stroke="none"/>
    <path d="M174 18 L174 52 C174 60, 162 62, 152 56 C142 50, 146 38, 158 42 C164 44, 158 58, 140 58" stroke-width="3.2"/>
    <path d="M138 38 C130 34, 124 44, 130 52 C122 58, 108 56, 104 42 C102 32, 114 28, 118 38 C122 48, 106 68, 92 64" stroke-width="3.2"/>
    <circle cx="112" cy="22" r="2.2" fill="#1d4ed8" stroke="none"/>
    <path d="M98 48 C88 46, 84 62, 74 64 C66 66, 62 56, 66 44 C70 34, 78 36, 74 50 C70 64, 54 68, 44 62 C34 56, 38 42, 48 44 C56 46, 44 74, 24 72" stroke-width="3.2"/>
    <path d="M126 68 C144 65, 174 63, 218 65" stroke-width="2.1" opacity="0.88"/>
    <circle cx="52" cy="30" r="2.1" fill="#1d4ed8" stroke="none"/>
    <circle cx="42" cy="28" r="2.1" fill="#1d4ed8" stroke="none"/>
    <circle cx="47" cy="22" r="2.1" fill="#1d4ed8" stroke="none"/>
  </g>
</svg>`),h=new Map,g=new Map;function M(t){const e=h.get(t);return e&&e.complete&&e.naturalWidth>0?Promise.resolve(e):new Promise((c,r)=>{const a=new Image;a.crossOrigin="anonymous",a.onload=()=>{h.set(t,a),c(a)},a.onerror=s=>r(s),a.src=t})}async function x(t=u){const e=g.get(t);if(e)return e;const c=await M(t),r=c.naturalWidth||c.width||600,a=c.naturalHeight||c.height||260,s=document.createElement("canvas");s.width=r,s.height=a;const i=s.getContext("2d");if(!i)return s;i.drawImage(c,0,0,r,a);const l=i.getImageData(0,0,r,a),o=l.data;for(let n=0;n<o.length;n+=4){const C=o[n],f=o[n+1],w=o[n+2],d=.299*C+.587*f+.114*w;if(d>234)o[n+3]=0;else{const k=Math.max(0,Math.min(255,Math.round((234-d)*1.45)));o[n]=15,o[n+1]=23,o[n+2]=42,o[n+3]=Math.min(240,k)}}return i.putImageData(l,0,0),g.set(t,s),s}const m=new Map;async function y(t=u){const e=m.get(t);if(e)return e;try{const r=(await x(t)).toDataURL("image/png");return m.set(t,r),r}catch{return t}}export{v as M,u as T,x as a,M as b,y as l};
