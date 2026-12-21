import type { Face, Obstacle, Panel, Point } from '../model'

export const rad=Math.PI/180
const {sin,cos,atan2,asin,tan,max,min} = Math
export function sun(lat:number,lon:number,dayOfYear:number,localHour:number,yearDays=365) {
  // NOAA fractional year approximation. Clock in Asia/Kuala_Lumpur, no DST.
  const g = 2 * Math.PI / yearDays * (dayOfYear - 1 + (localHour-12)/24)
  const eq = 229.18*(.000075+.001868*cos(g)-.032077*sin(g)-.014615*cos(2*g)-.040849*sin(2*g))
  const d = .006918-.399912*cos(g)+.070257*sin(g)-.006758*cos(2*g)+.000907*sin(2*g)-.002697*cos(3*g)+.00148*sin(3*g)
  const ha = (localHour*15+eq/4+lon-120-180)*rad
  const phi = lat*rad
  const altitude=asin(min(1,max(-1,sin(phi)*sin(d)+cos(phi)*cos(d)*cos(ha))))/rad
  const azimuth=(atan2(sin(ha),cos(ha)*sin(phi)-tan(d)*cos(phi))/rad+180)%360
  return {altitude,azimuth}
}
export type Sun = ReturnType<typeof sun>
export type Sky={ghi:number,dni:number,dhi:number,temp:number}

export function synthetic(altitude:number,day:number,hour:number):Sky {
  // Synthetic irradiance only. Fixed seasonal attenuation and a deterministic oscillation.
  const up=max(0,sin(altitude*rad))
  const cloud=.64-.12*cos(2*Math.PI*day/365)+.12*sin(day*4.23)
  const dni=840*cloud*up**.3
  const dhi=up*(120+170*(1-cloud))
  return {ghi:dni*up+dhi,dni,dhi,temp:27+4*cos((hour-15)*Math.PI/12)}
}

export function poa(s:Sun,w:Sky,tilt:number,azimuth:number,albedo:number) {
  if(s.altitude<=0) return {direct:0,diffuse:0,ground:0,incidence:null,total:0}
  const a=s.altitude*rad, b=tilt*rad, c=cos(b)
  const mu=min(1,max(-1,sin(a)*c+cos(a)*sin(b)*cos((s.azimuth-azimuth)*rad)))
  const direct=w.dni*max(0,mu), diffuse=w.dhi*(1+c)/2, ground=w.ghi*albedo*(1-c)/2
  return {direct,diffuse,ground,incidence:Math.acos(mu)/rad,total:direct+diffuse+ground}
}
export const pvwatts = (g:number,tCell:number,pSTC:number,gamma:number) =>
  max(0,pSTC*g/1000*(1+gamma*(tCell-25)))

function center(p:Panel) {
  const n=p.points.length
  return p.points.reduce((q,a)=>({x:q.x+a.x/n,y:q.y+a.y/n}),{x:0,y:0})
}
function projection(point:Point,ux:number,uy:number) {
  return point.x*ux+point.y*uy
}

// Segment intersection in face coordinates, counting any number of shadow hits once.
function hit(p:Point,dx:number,dy:number,obstacles:Obstacle[],slope:number) {
  for(const obstacle of obstacles) {
    const end=obstacle.height/slope
    const poly=obstacle.points
    for(let i=0;i<poly.length;i++) {
      const a=poly[i], b=poly[(i+1)%poly.length]
      const vx=b.x-a.x,vy=b.y-a.y
      const det=dx*vy-dy*vx
      if(Math.abs(det)<1e-10) continue
      const x=a.x-p.x,y=a.y-p.y
      const t=(x*vy-y*vx)/det,u=(x*dy-y*dx)/det
      if(t>=0 && t<=end && u>=0 && u<=1) return true
    }
  }
  return false
}

export function shading(face:Face,panels:Panel[],obstacles:Obstacle[],rackTilt:number) {
  const ob=obstacles.filter(o=>o.height>0)
  const tilt=face.tilt*rad, az=face.azimuth*rad
  const ux=sin(az),uy=-cos(az)
  const rack=face.tilt===0 && rackTilt>0 && panels.length>1
  if(!ob.length&&!rack) return ()=>0
  // Evaluate at most 24 modules per face, with center and four interior points.
  const n=min(24,panels.length)
  const extents=rack?panels.map(p=>{
    const depth=p.points.map(q=>projection(q,ux,uy))
    const side=p.points.map(q=>projection(q,-uy,ux))
    return {front:max(...depth),rear:min(...depth),left:min(...side),right:max(...side)}
  }):[]
  const samples:{p:Point,gap:number,rise:number,left:number,right:number}[]=[]
  for(let k=0;k<n;k++) {
    const index=Math.floor((k+.5)*panels.length/n)
    const panel=panels[index], c=center(panel)
    for(const p of [c,...panel.points.map(q=>({x:.45*c.x+.55*q.x,y:.45*c.y+.55*q.y}))]) {
      let edge=Infinity
      let rise=0
      let left=0
      let right=0
      const along=projection(p,ux,uy),side=projection(p,-uy,ux)
      if(rack) for(const e of extents) {
        if(e.rear>=extents[index].front-1e-6 && e.rear<edge && side>=e.left && side<=e.right) {
          edge=e.rear
          rise=(e.front-e.rear-(extents[index].front-along))*tan(rackTilt*rad)
          left=e.left-side
          right=e.right-side
        }
      }
      samples.push({p,gap:edge-along,left,right,rise})
    }
  }
  return (s:Sun)=>{
    const dx=sin(s.azimuth*rad),dy=-cos(s.azimuth*rad)
    const along=dx*ux+dy*uy
    const side=-dx*uy+dy*ux
    const slope=tan(s.altitude*rad)
    const rel=slope+along*tan(tilt)
    if(rel<=0) return 0
    // Map horizontal ray to true surface metres when editing a roof-plane drawing.
    const stretch=face.plane?along*(1/cos(tilt)-1):0
    const vx=dx+stretch*ux,vy=dy+stretch*uy
    let blocked=0
    for(const q of samples) {
      const t=q.gap/along
      const row=along>0 && t*slope<q.rise && t*side>=q.left && t*side<=q.right
      if(row || hit(q.p,vx,vy,ob,rel)) blocked++
    }
    return blocked/samples.length
  }
}
