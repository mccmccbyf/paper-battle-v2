import { flame } from './fire.js'

const {sin,cos,PI} = Math
const clamp = n => Math.min(1,Math.max(0,n))
const ease = t => clamp(t)**2*(3-2*clamp(t))
const noise = i => Math.abs(sin(i*78.233+14.3)*43758.5453)%1
const W=80, H=338

// Double-sided plant fibres, gilt edges and an imaginary seal drawn entirely as paths.
function paperTexture() {
  const paper=document.createElement('canvas')
  paper.width=W*3; paper.height=H*3
  const c=paper.getContext('2d')
  c.scale(3,3)
  const gold=c.createLinearGradient(0,0,W,0)
  for(const [t,col] of [[0,'#522518'],[.046,'#b57232'],[.12,'#e2a556'],[.39,'#ffdb88'],[.83,'#f2bc61'],[1,'#884224']]) gold.addColorStop(t,col)
  c.beginPath()
  for(let x=0;x<=W;x++) c.lineTo(x,noise(5+x)*2.4)
  for(let y=0;y<H;y++) c.lineTo(W-noise(7+y)*1.6,y)
  for(let x=W;x>=0;x--) c.lineTo(x,H-7+noise(13+x)*7)
  for(let y=H;y>=0;y--) c.lineTo(noise(9+y)*1.5,y)
  c.closePath();c.clip()
  c.fillStyle=gold;c.fillRect(0,0,W,H)
  for(let i=0;i<14200;i++) {
    c.fillStyle=i%3?'#732c1426':'#fff4bd50'
    c.fillRect(noise(121+i)*W,noise(17+i)*H,.22+noise(i)*.56,.16+noise(i+517)*2)
  }
  function line(d,w=1.5,color='#801b12'){
    c.strokeStyle=color;c.lineWidth=w;c.stroke(new Path2D(d))
  }
  function circle(x,y,r,w,color) {
    c.strokeStyle=color; c.lineWidth=w
    c.beginPath();c.arc(x,y,r,0,PI*2);c.stroke()
  }
  const ink='#4a160f', red='#99230e', light='#ffe599'
  for(let side=0;side<2;side++){
    c.save()
    if(side){c.translate(W,0);c.scale(-1,1)}
    line('M5 5V330 M9 14V322',.9,red)
    line('M6 6H40 M10 9H40 M7 329H40 M11 326H40',1,ink)
    for(let j=0;j<10;j++){
      const y=16+31*j
      c.fillStyle=red;c.fillRect(4,y,6,8)
      c.fillStyle=light;c.fillRect(6,y+2,2,4)
    }
    line('M14 19L30 25 21 36 36 52 24 64 13 51 18 46 20 53 M20 66L40 80',2.6,red)
    line('M12 279L32 262 39 267 25 286 20 280 30 276 M14 293L25 301V319',1.9,red)
    c.restore()
  }
  c.save();c.translate(40,39)
  c.rotate(PI/4);c.fillStyle=ink;c.fillRect(-12,-12,24,24)
  c.strokeStyle=light;c.lineWidth=1;c.strokeRect(-10,-10,20,20)
  circle(0,0,6,1.8,light)
  line('M-12 0H12 M0 -12V12',.9,light)
  c.restore()
  // Interlaced orbit and hanging knots, with no text or font dependencies.
  line('M40 62V281 M16 131L62 111 31 165 52 185 21 224 55 246 41 266',1.2,red)
  line('M18 106L53 74 49 99 27 91 39 121 63 123 52 139 29 128 17 161 56 174 26 201 64 192 49 227 28 251 25 236 55 239',3.1,ink)
  line('M14 88 Q45 118 67 80 M13 182Q58 206 67 148 M18 239Q45 254 60 213',2.1,red)
  for(const [x,y] of [[19,106],[62,111],[17,161],[55,174],[25,201],[49,226],[40,267]]) {
    circle(x,y,4,2,red);circle(x,y,1.5,2,ink)
  }
  c.translate(40,302);c.rotate(-.11)
  circle(0,0,17,2.8,red);circle(0,0,14,.85,red)
  for(let i=0;i<6;i++){
    c.rotate(PI/3);line('M0 -12L5 -3 0 0 -5 -3Z',1.45,ink)
  }
  return paper
}

// Every fibre and cinder uses the same uneven burn front. Detached fragments
// start at the last row of paper they were part of and cool as they tumble.
const edge=x=>7*sin(.113*x+.3)+3*sin(.34*x)+noise(x)*3-.012*(x-W/2)**2
const warp=(y,t)=>6*sin(y*.021+t*8)+3*sin(y*.009-t*7)
const ash=new Path2D('M-5 0L-3 -4 1 -3 4 -5 6 1 3 2 1 5 -4 3Z')

export function createTalisman(ctx, {glow}) {
  let paper
  return ({w,h,time:t})=>{
    paper ||= paperTexture()
    const open=1-(1-clamp(t/.195))**3
    const burn=clamp((t-.195)/.54)
    const top=H+32-(H+64)*burn
    const heat=ease(burn*8)*ease((1-burn)*8)
    const scale=Math.min(h*.745/H,w/352)
    const cx=w*.5, cy=h*.504
    ctx.save()
    const veil=ctx.createRadialGradient(cx,cy,10,cx,cy,h*.62)
    veil.addColorStop(0,'#100c0cbd');veil.addColorStop(.48,'#1a100e8c');veil.addColorStop(1,'#160b0800')
    ctx.fillStyle=veil;ctx.globalAlpha=ease(t*9)*(1-ease((t-.68)*3.2))
    ctx.fillRect(0,0,w,h)
    ctx.restore()
    ctx.save()
    ctx.translate(cx,cy)
    ctx.scale(scale,scale)
    ctx.rotate(.04*sin(t*9)-.24*(1-open))
    ctx.translate(-W/2,-H/2)
    // A narrow ribbon unfurls and bows in the updraft.
    if(burn<1) {
      ctx.save()
      ctx.globalAlpha=ease(t*12)
      ctx.beginPath();ctx.moveTo(-18,-4);ctx.lineTo(W+16,-4)
      for(let i=W+15;i>=-16;i--) ctx.lineTo(i,Math.min(open*H,top+edge(i)))
      ctx.closePath();ctx.clip()
      for(let y=0;y<H;y+=2) {
        const shift=warp(y,t)
        const curl=1-.047*cos(y*.042+8*t)
        ctx.drawImage(paper,0,y*3,W*3,6,shift+(1-curl)*W/2,y,W*curl,2.65)
      }
      if(burn>0){
        // Keep the blackened edge on the paper, even as the strip bends.
        ctx.beginPath()
        for(let y=0;y<=H;y+=2) ctx.lineTo(warp(y,t)+1+.047*cos(y*.042+8*t)*W/2,y)
        for(let y=H;y>=0;y-=2) ctx.lineTo(warp(y,t)+W-1-.047*cos(y*.042+8*t)*W/2,y)
        ctx.closePath();ctx.clip()
        ctx.lineJoin='round'
        ctx.beginPath()
        for(let x=-15;x<=W+15;x++) ctx.lineTo(x,top+edge(x))
        for(const [size,color] of [[38,'#74260e7d'],[24,'#4c1b0bdf'],[16,'#1a1010'],[7,'#f7440e'],[2.4,'#fff191']]) {
          ctx.strokeStyle=color;ctx.lineWidth=size;ctx.stroke()
        }
      }
      ctx.restore()
      if(heat>0){
        glow(40,top-5,97,'#ff5b0a',heat*.45)
        for(let i=0;i<5;i++) {
          const x=9+16*i+warp(top,t)
          const size=(76+50*noise(i)+28*sin(27*t+i*3))*heat
          flame(ctx,x,top+edge(Math.round(x))+4,52+14*noise(i+3),size,2.05*t+.51*i,heat*.94,.14*sin(i+8*t))
        }
      }
    }
    // Gray ash curls off the parchment. A few copper flecks stay incandescent.
    for(let i=0;i<204;i++){
      const x=5+noise(i+1)*(W-10)
      const y=noise(i+931)*H
      const born=.195+.54*(H+32-y+edge(Math.round(x)))/(H+64)
      const age=(t-born)/(.21+.17*noise(i+24))
      if(age<=0 || age>=1) continue
      const angle=i*5.1+t*15
      const ember=i%5===0
      const drift=(46+noise(i+65)*126)*age
      const dx=warp(y,born)+age*57+drift*(noise(i+482)*2-1)+12*sin(angle)*age
      const dy=age*(43+noise(i+39)*127)+70*age*age
      const size=(ember ? .25 : .32+noise(i+21)*1.1)*(1-age*.57)
      ctx.save()
      ctx.translate(x+dx,y-dy)
      ctx.rotate(angle);ctx.scale(size,size*(.08+.92*Math.abs(sin(angle*.4))))
      ctx.globalAlpha=(1-ease((age-.24)/.76))*(1-ease((t-.84)/.15))
      ctx.fillStyle=ember?'#ffc867':age<.11?'#4d2718':sin(angle)>.2?'#e1dad0':i%2?'#665b57':'#281e20'
      ctx.fill(ash)
      ctx.fillStyle=ember?'#fff9c4':'#a2978c9e'
      ctx.fillRect(-4,-1,7,1.5)
      ctx.restore()
    }
    ctx.restore()
  }
}
