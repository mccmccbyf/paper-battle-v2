// A single inked slip is consumed from the bottom. The charcoal edge and
// rising flames use the same noise field so the fire follows the torn paper.
const clamp = t => Math.min(1, Math.max(0,t))
const smooth = t => clamp(t)**2*(3-2*clamp(t))
const noise = i => Math.abs(Math.sin(i*78.233+14.3)*43758.5453)%1

function paperTexture() {
  const paper = document.createElement('canvas')
  paper.width = 144
  paper.height = 320
  const c = paper.getContext('2d')
  const base = c.createLinearGradient(0,0,144,0)
  for (const [t,col] of [[0,'#ba591b'],[.09,'#ffb731'],[.5,'#ffdf87'],[.9,'#fcb338'],[1,'#9d4219']]) base.addColorStop(t,col)
  c.fillStyle = base
  c.fillRect(0,0,144,320)
  c.fillStyle = '#8f42122e'
  for (let i=0;i<2900;i++) c.fillRect(144*noise(i),320*noise(i+30),1,1+noise(i+13)*4)
  c.fillStyle = c.strokeStyle = '#ac2512'
  c.lineWidth = 3
  c.strokeRect(7,7,130,306)
  c.lineWidth = 1
  c.strokeRect(12,12,120,296)
  c.textAlign = 'center'
  c.font = '48px Ma,serif'
  c.fillText('敕令',72,62)
  c.fill(new Path2D('M19 87Q72 72 126 75L107 84L72 83 30 94Z M33 103L98 87 112 102 42 133 55 111Z M73 89Q72 118 123 133L103 139 64 100Z M31 148L105 127 99 142 41 156Z M65 141L78 138 74 212 63 211Z M24 178L118 150 100 166 19 189Z M47 176L61 192 32 221 48 195Z M82 176Q95 198 124 204L103 212 79 188Z M35 240L93 211 110 226 75 255 99 243 68 295 70 265 46 267 82 231Z'))
  c.save()
  c.translate(104,275); c.rotate(-.15)
  c.fillRect(-18,-18,36,36); c.font='29px Ma,serif'; c.fillStyle='#ffca66';c.fillText('火',0,10)
  c.restore()
  return paper
}

function flameField() {
  const plane = document.createElement('canvas')
  const w=plane.width=128, h=plane.height=250
  const brush = plane.getContext('2d')
  const pixels=brush.createImageData(w,h), buffer=pixels.data
  const field=new Float32Array(256*256)
  for(let i=0;i<field.length;i++) field[i]=noise(i)
  function sample(x,y) {
    const ix=Math.floor(x), iy=Math.floor(y), ax=x-ix, ay=y-iy
    const row=(iy&255)*256, next=((iy+1)&255)*256, i=ix&255,j=(ix+1)&255
    return (field[row+i]*(1-ax)+field[row+j]*ax)*(1-ay)+(field[next+i]*(1-ax)+field[next+j]*ax)*ay
  }
  return (t,edge) => {
    for(let y=0;y<h;y++) {
      const flow=y+t*410
      for(let x=0;x<w;x++) {
        const k=(y*w+x)*4, distance=edge[x]-y
        if (distance>96 || distance< -7) {buffer[k+3]=0;continue}
        const drift=sample(x/32,flow/41)*21
        const turbulence=sample((x+drift)/11,flow/24)*.68+sample(x/5,flow/10)*.32
        const fuel=clamp((47-Math.abs(x-64))/10)
        const heat=fuel*clamp(.84+turbulence*.85-Math.max(distance,0)*.019-Math.max(-distance,0)*.28)
        buffer[k]=255
        buffer[k+1]=Math.max(0,heat*310-56)
        buffer[k+2]=Math.max(0,(heat-.74)*680)
        buffer[k+3]=255*smooth((heat-.16)*1.95)
      }
    }
    brush.putImageData(pixels,0,0)
    return plane
  }
}

export function createTalisman(ctx, {glow,layer}) {
  let paper,fire
  const front=new Float32Array(128)
  return ({w,h,time,ox,oy}) => {
    paper ||= paperTexture()
    fire ||= flameField()
    const lift=1-(1-clamp(time/.24))**3
    const burn=clamp((time-.2)/.66)
    const opacity=smooth(time*12)*(1-smooth((time-.78)/.21))
    const scale=Math.min(h/348,w/310)*(.66+.34*lift)
    const x=w*.5+(ox-w*.5)*(1-lift), y=h*.57+(oy-h*.57)*(1-lift)
    const angle=(1-lift)*-.47+.065*Math.sin(time*10)
    const base=246-213*burn
    const px=scale*(base-148)
    glow(x,y+px,scale*135,'#ff5b0c',opacity*smooth(burn*6)*.63)
    ctx.save()
    ctx.globalAlpha=opacity
    ctx.translate(x,y);ctx.rotate(angle);ctx.scale(scale,scale);ctx.translate(-64,-148)
    for(let i=0;i<128;i++) {
      front[i]=base+Math.sin(i*.19+burn*4)*4+Math.sin(i*.45)*1.6+noise(i)*4+15*Math.cos(i*.071)-.014*(i-64)**2
    }
    ctx.save()
    ctx.beginPath()
    ctx.rect(28,68,72,160)
    ctx.clip()
    ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(128,0)
    for(let i=127;i>=0;i--) ctx.lineTo(i,front[i])
    ctx.closePath();ctx.clip()
    ctx.drawImage(paper,28,68,72,160)
    ctx.lineWidth=17;ctx.strokeStyle='#451807e0';ctx.stroke()
    ctx.lineWidth=10;ctx.strokeStyle='#1e0f0b';ctx.stroke()
    ctx.restore()
    if(burn>0) {
      ctx.globalAlpha=opacity*smooth(burn*8)
      ctx.drawImage(fire(time,front),0,0)
      for(let i=0;i<75;i++) {
        const age=(time*2.6+noise(i))%1
        const pos=28+noise(i+5)*72
        ctx.save()
        ctx.translate(pos+age*(noise(i+67)-.5)*130,front[Math.floor(pos)]-age*102)
        ctx.rotate(i+time*16)
        ctx.fillStyle=i%4===0?'#4a2418':i%3===0?'#ffe894':'#ff8421'
        ctx.globalAlpha*=1-age
        ctx.fillRect(0,0,1+noise(i)*2,2+noise(i+14)*4)
        ctx.restore()
      }
    }
    ctx.restore()
    if(burn>0) layer('embers',1,x,y+px,scale*128,angle-Math.PI/2,opacity*smooth(burn*5)*.48)
  }
}
