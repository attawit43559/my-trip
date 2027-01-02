// Builds src/lib/geo/world.json (land + country borders, Natural Earth 1:50m, public domain) and zones.json (time zone -> main city).
// Run once if the shapes ever need changing: npm i --no-save world-atlas topojson-client, then node scripts/build-geo.cjs
const fs=require('fs');const topo=require('topojson-client');
const T=JSON.parse(fs.readFileSync(require.resolve('world-atlas/countries-50m.json')));
const Q=50; // 0.02 degree steps
const enc=n=>{let v=n<0?~(n<<1):n<<1,s='';while(v>=32){s+=String.fromCharCode((32|(v&31))+63);v>>=5;}return s+String.fromCharCode(v+63);};
const TOL=0.03;
function simp(p){if(p.length<3)return p;const keep=new Uint8Array(p.length);keep[0]=keep[p.length-1]=1;const st=[[0,p.length-1]];while(st.length){const[a,b]=st.pop();let m=0,k=-1;const[dx,dy]=[p[b][0]-p[a][0],p[b][1]-p[a][1]];const L=Math.hypot(dx,dy);for(let i=a+1;i<b;i++){const d=L?Math.abs(dy*(p[i][0]-p[a][0])-dx*(p[i][1]-p[a][1]))/L:Math.hypot(p[i][0]-p[a][0],p[i][1]-p[a][1]);if(d>m){m=d;k=i;}}if(m>TOL){keep[k]=1;st.push([a,k],[k,b]);}}return p.filter((_,i)=>keep[i]);}
const line=p=>{let x=0,y=0,s='';let n=0;for(const[a,b]of simp(p)){const X=Math.round(a*Q),Y=Math.round(b*Q);if(n&&X===x&&Y===y)continue;s+=enc(X-x)+enc(Y-y);x=X;y=Y;n++;}return[s,n];};
const land=topo.merge(T,T.objects.countries.geometries.filter(g=>g.properties.name!=='Antarctica'));
let pts=0;const L=[];for(const poly of land.coordinates)for(const r of poly){const[s,n]=line(r);if(n>3){L.push(s);pts+=n;}}
const B=[];for(const l of topo.mesh(T,T.objects.countries,(a,b)=>a!==b).coordinates){const[s,n]=line(l);if(n>1){B.push(s);pts+=n;}}
const out=require('path').join(__dirname,'../src/lib/geo');fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(out+'/world.json',JSON.stringify({land:L,borders:B}));
const deg=s=>{const m=s.match(/^([+-])(\d+)$/);const w=m[2];const d=w.length===4||w.length===6?2:3;const v=+w.slice(0,d)+ +w.slice(d,d+2)/60;return +(m[1]==='-'?-v:v).toFixed(2);};
const Z={};for(const l of fs.readFileSync('/usr/share/zoneinfo/zone.tab','utf8').split('\n')){if(!l||l[0]==='#')continue;const[c,ll,z]=l.split('\t');const m=ll.match(/^([+-]\d+)([+-]\d+)$/);if(c!=='AQ')Z[z]=[c,deg(m[1]),deg(m[2])];}
fs.writeFileSync(out+'/zones.json',JSON.stringify(Z));
console.log(L.length,B.length,pts,fs.statSync(out+'/world.json').size,fs.statSync(out+'/zones.json').size,Z['Asia/Bangkok'],Z['Asia/Shanghai']);
