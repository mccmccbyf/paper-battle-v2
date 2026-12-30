// One cached animation is shared by the brazier, the arena and the burning paper.
// RGB stores emitted light. Recover opacity once, keeping hot edges visible on snow.
let atlas
export function loadFlames(imageFor) {
  const image = new Image()
  image.onload = () => {
    const sheet = document.createElement('canvas')
    sheet.width = image.naturalWidth
    sheet.height = image.naturalHeight
    const ctx = sheet.getContext('2d')
    ctx.drawImage(image,0,0)
    const frame = ctx.getImageData(0,0,sheet.width,sheet.height)
    const p = frame.data, stride = sheet.width * 4
    for (let i=0; i<p.length; i+=4) {
      const red = p[i]
      if (red < 11) { p[i+3] = 0; continue }
      // Feather the fuel bed so the same plume can sit on a moving target.
      const row = Math.floor(i / stride) % 320
      const base = Math.max(0, Math.min(1, (318 - row) / 61))
      const k = 255 / Math.max(112,red)
      p[i] *= k
      p[i+1] *= k
      p[i+2] *= k
      p[i+3] = (red-10) * 1.03 * base * base * (3-2*base)
    }
    ctx.putImageData(frame,0,0)
    atlas = sheet
  }
  image.src = imageFor('fx/flames')
}

// x,y is the point of ignition. Angle follows the local air flow.
export function flame(ctx,x,y,w,h,t,alpha=1,angle=0) {
  if (!atlas || alpha<=0 || h<1) return
  const frame = Math.floor(t*30)&63
  ctx.save()
  ctx.globalAlpha *= Math.min(1,alpha)
  ctx.translate(x,y); ctx.rotate(angle)
  ctx.drawImage(atlas,256*(frame%8)+1,320*(frame>>3)+1,254,318,-w*.5,-h*.89,w,h)
  ctx.restore()
}

export function brazier(canvas,t) {
  const ctx=canvas.getContext('2d')
  ctx.clearRect(0,0,canvas.width,canvas.height)
  if (canvas.closest('button').classList.contains('spent')) return
  flame(ctx,112,125,172,99,t+.51,.78,-.16)
  flame(ctx,150,124,136,119,t*.87,.9,.13)
}
