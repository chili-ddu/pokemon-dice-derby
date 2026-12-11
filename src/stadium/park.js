import parkUrl from '../assets/stadium/park.webp'
import parkData from '../data/park.json'
import { GAP, H, IN, OUT, ring, screenPoint, stripeRadius } from './geometry.ts'
import { drawPositions } from './renderer.js'
import { cameraState } from './state.js'
import { S, WX, WY, art, oval, reduce, world } from './track.js'
import { board } from '../ui/elements.js'
import { settleMs, viewport } from '../ui/viewport.js'

// Reuse the grass below the original track art. Reflected edges join without
// a seam; both scales share world coordinates so the turf follows the lens.
let turf = null,
  park = null
function grassTexture() {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 512
  const c = tile.getContext('2d')
  c.fillStyle = '#55ad64'
  c.fillRect(0, 0, 512, 512)
  for (const [x, y, w, h, n, alpha] of [
    [744, 866, 124, 68, 2, 0.34],
    [1006, 868, 90, 60, 4, 0.31],
  ]) {
    const side = 512 / n
    c.globalAlpha = alpha
    const shift = n === 2 ? 73 : 0
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n; j++) {
        const sx = i % 2 ? -1 : 1,
          sy = j % 2 ? -1 : 1
        const u = (i + (i % 2)) * side - shift,
          v = (j + (j % 2)) * side - shift
        if (n === 2) c.setTransform(sx, 0, 0, sy, u, v)
        else c.setTransform(0, sx, sy, 0, v, u)
        c.drawImage(art, x, y, w, h, 0, 0, side, side)
      }
  }
  return tile
}
function paintField(decorate) {
  const c = world.getContext('2d')
  c.setTransform(S, 0, 0, S, WX * S, WY * S)
  if (art.naturalWidth && !turf) turf = grassTexture()
  if (turf) {
    const grass = c.createPattern(turf, 'repeat')
    grass.setTransform(new DOMMatrix().scale(1 / S))
    c.fillStyle = grass
  } else c.fillStyle = '#78ac50'
  c.fillRect(-WX, -WY, 2 * WX, 2 * WY)
  if (decorate) decorate(c)
  function stroke(r, width, color) {
    ring(c, r)
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
  for (let i = 0; i < 9; i++) stroke(stripeRadius(i), GAP + 0.05, i % 2 ? '#e9874e' : '#f3ab56')
  if (art.naturalWidth) {
    for (let i = 0; i < 2; i++) {
      const tile = document.createElement('canvas')
      tile.width = 75
      tile.height = 60
      tile.getContext('2d').drawImage(art, 405, 187 + 75 * i, 75, 60, 0, 0, 75, 60)
      const pat = c.createPattern(tile, 'repeat')
      pat.setTransform(new DOMMatrix().scale(0.052))
      c.globalAlpha = 0.72
      for (let j = i; j < 9; j += 2) stroke(stripeRadius(j), GAP, pat)
      c.globalAlpha = 1
    }
  }
  for (let i = 0; i <= 9; i++) stroke(IN + i * GAP, 0.115, '#fff4ce')
  // Keep each staggered start and the common finish visible.
  for (let i = 0; i < 9; i++) {
    const p = screenPoint(i, 0)
    c.save()
    c.translate(p.x, p.y)
    c.rotate(-p.a)
    c.scale(1, GAP / 2.05)
    c.fillStyle = '#fff8dbbc'
    c.fillRect(-2, -0.97, 2, 1.94)
    c.fillStyle = '#fffce7'
    c.fillRect(-0.18, -1, 0.36, 2)
    c.fillStyle = '#98572b'
    c.beginPath()
    c.moveTo(0.44, -0.5)
    c.lineTo(1.12, 0)
    c.lineTo(0.44, 0.5)
    c.fill()
    c.restore()
  }
  for (let i = 0; i < 36; i++)
    for (let j = 0; j < 3; j++) {
      c.fillStyle = (i + j) % 2 ? '#3a3029' : '#fff8da'
      c.fillRect(H + (j * GAP) / 4, IN + (i * GAP) / 4, GAP / 4 + 0.01, GAP / 4 + 0.01)
    }
}
function initPark() {
  paintField()
  art.onload = () => {
    if (!board.querySelector('.parkReady')) paintField()
    drawPositions()
  }
  art.src = parkUrl
  // The same orthographic and projective lenses drive the 3D park and the sprites.
  // Buildings and props use poke-journey's HGSS field assets. Trees use instanced geometry.
  park = (() => {
    const canvas = document.createElement('canvas')
    canvas.id = 'park'
    canvas.setAttribute('aria-hidden', 'true')
    const scene = board.querySelector('#raceScene')
    scene.prepend(canvas)
    // A 2x or denser screen hides most stair steps without multisampling,
    // which would quadruple the buffer that every resize reallocates.
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: devicePixelRatio < 2,
      powerPreference: 'low-power',
    })
    if (!gl) return null
    const assets = parkData
    const images = {},
      props = [],
      flowers = []
    function place(model, x, y, width, rotation = 0) {
      props.push({ model, x, y, width, rotation })
    }
    place('pc', -24, 1, 23)
    place('fs', 24, 1, 22)
    place('fountain', 0, 14, 13)
    place('sign', -36, 12, 3.8)
    place('sign', 36, 12, 3.8)
    for (const side of [-1, 1]) {
      for (const x of [10, 20, 30, 40]) place('tree', side * x, -14, 12)
      for (const [x, y, w] of [
        [50, -8, 13],
        [58, 0, 14],
        [48, 9, 11],
        [59, 12, 12],
        [48, 20, 10],
        [9, 3, 8],
      ]) {
        place('tree', x * side, y, w)
      }
      for (const x of [15, 37]) place('flag', side * x, 23, 4.6)
      for (const x of [10, 24, 38]) flowers.push([x * side, 27, 5, 2])
      for (const x of [10, 25, 36]) flowers.push([x * side, OUT + 6.6, 5, 2])
      for (const x of [14, 29]) flowers.push([x * side, -24, 6, 2])
      for (const x of [4, 16, 28, 40]) place('flag', x * side, -69, 5.5)
    }
    for (let i = 0; i < 18; i++) {
      const a = (i * Math.PI) / 9
      if (Math.abs(Math.cos(a)) < 0.1) continue
      const sign = Math.sign(Math.cos(a))
      place('flag', sign * H + Math.cos(a) * 68, Math.sin(a) * 68, 5, a)
    }
    // Stagger the tree line outside the track. Leave the finish and south approach open.
    for (let j = -28; j <= 28; j++)
      for (let i = -13; i <= 13; i++) {
        const x = i * 11 + (j % 2) * 5.5 + 2.4 * Math.sin(i * 53 + j * 7),
          y = j * 9 + 2.7 * Math.cos(i * 17 - j * 37)
        const clearing =
          Math.sin(x * 0.09 + y * 0.035) +
          Math.cos(y * 0.112 - x * 0.024) +
          0.55 * Math.sin(i * 34 + j * 53)
        const r = Math.hypot(Math.max(0, Math.abs(x) - H), y)
        if (r < 78 || (r > 91 && clearing < -0.38) || (y > 60 && Math.abs(x) < 14)) continue
        place('tree', x, y, 14 + 2.7 * Math.sin(i * 2.5 - j * 1.7))
      }
    const flags = props.filter((o) => o.model === 'flag')
    const flagAlpha = new Float32Array(flags.length)
    // Test the entire pole and cloth against each runner in the current camera.
    // Distances are relative to the screen centre, in CSS pixels.
    function flagVisibility(x, y, cx, a, pitch, z, depth, points, size) {
      const c = Math.cos(a),
        s = Math.sin(a),
        rise = Math.sqrt(Math.max(0, 1 - pitch * pitch))
      const actors = []
      for (const p of points) {
        const u = p.x - x,
          v = p.y - y,
          d = u * s + v * c,
          q = 1 - d * depth
        if (q <= 0) continue
        const px = ((u * c - v * s) * z) / q,
          py = (d * pitch * z) / q,
          r = size / q
        if (cx + px > -r && cx + px < cameraState.camera.width + r) actors.push({ px, py, r, d })
      }
      for (let i = 0; i < flags.length; i++) {
        const f = flags[i],
          u = f.x - x,
          v = f.y - y,
          d = u * s + v * c,
          w = f.width
        const q = 1 - d * depth,
          h = w * 1.6,
          topQ = q - (h * depth * pitch) / Math.max(0.3, rise)
        // Prevent an enlarged foreground flag from filling the lens during a pan.
        if (topQ <= 0.45) {
          flagAlpha[i] = 0
          continue
        }
        const side = (u * c - v * s) * z,
          half = w * 0.55 * z,
          top = (((d - w * 0.55) * pitch - h * rise) * z) / topQ
        const left = Math.min((side - half) / q, (side - half) / topQ)
        const right = Math.max((side + half) / q, (side + half) / topQ)
        const bottom = ((d + w * 0.55) * pitch * z) / q
        let t = Math.min(1, (topQ - 0.45) / 0.32)
        for (const { px, py, r, d: runnerDepth } of actors) {
          if (d + w * 0.55 < runnerDepth) continue
          const gap = Math.max(
            left - px - r * 0.64,
            px - r * 0.64 - right,
            top - py - r * 0.16,
            py - r * 1.12 - bottom,
          )
          t = Math.min(t, Math.max(0, gap / Math.max(9, r * 0.55)))
        }
        flagAlpha[i] = t * t * (3 - 2 * t)
      }
      gl.uniform1fv(uniforms.flagAlpha, flagAlpha)
    }
    const trees = props
      .filter((o) => o.model === 'tree')
      .map(({ x, y, width }) => {
        const angle = 6.28 * Math.sin(x * 12.3 + y * 7.4)
        return [x, y, width, Math.cos(angle), Math.sin(angle), Math.sin(x * 1.756 - y * 5.26)]
      })
    // A single shared, closed mesh, rooted at (0,0,0), with Z up.
    // The trunk flares into roots. Five low lobes overlap a taller, off-centre crown.
    function makeParkTree() {
      const mesh = []
      function face(a, b, c, bark) {
        const u = b.map((v, i) => v - a[i]),
          v = c.map((s, i) => s - a[i])
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        const length = Math.hypot(...n)
        if (length < 1e-9) return
        for (const p of [a, b, c])
          mesh.push(...p, n[0] / length, n[1] / length, n[2] / length, bark ? 1 : 0)
      }
      function volume(x, y, z, rx, ry, rz, segments, phase, rings, bark = false) {
        let lower
        for (const [h, r, twist] of rings) {
          const row = []
          for (let i = 0; i < segments; i++) {
            const a = phase + (i * 2 * Math.PI) / segments + twist
            const jitter = 1 + 0.072 * Math.sin(3 * a + phase) + 0.047 * Math.sin(5 * a - h)
            row.push([
              x + rx * r * jitter * Math.cos(a),
              y + ry * r * jitter * Math.sin(a),
              z + rz * (h + (bark ? 0 : 0.065 * r * Math.sin(3 * a - h))),
            ])
          }
          if (lower)
            for (let i = 0; i < segments; i++) {
              const j = (i + 1) % segments
              face(lower[i], lower[j], row[i], bark)
              face(lower[j], row[j], row[i], bark)
            }
          lower = row
        }
      }
      volume(
        0,
        0,
        0,
        0.112,
        0.105,
        1,
        8,
        0,
        [
          [0, 0, 0],
          [0, 1, 0],
          [0.085, 0.62, 0.04],
          [0.31, 0.49, 0.15],
          [0.41, 0, 0],
        ],
        true,
      )
      const leaves = [
        [-1, 0, 0],
        [-0.37, 0.91, 0],
        [0.28, 1, 0.22],
        [0.76, 0.64, 0.07],
        [1, 0, 0],
      ]
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * Math.PI) / 5 + 0.17,
          r = 0.186 + 0.018 * Math.sin(i * 5)
        volume(
          r * Math.cos(a),
          r * Math.sin(a),
          0.37 + 0.026 * Math.cos(i * 4),
          0.199,
          0.19,
          0.202 + 0.025 * Math.sin(i),
          7,
          a,
          leaves,
        )
      }
      volume(-0.024, 0.014, 0.53, 0.288, 0.28, 0.267, 10, 0.33, leaves)
      return new Float32Array(mesh)
    }

    // Low timber rails, with openings at the centre path and finish.
    function garden(groups) {
      const timber = [],
        drops = []
      groups.set('rail', timber)
      groups.set('spray', drops)
      function beam(x, y, a, len, w, z, h, color) {
        const c = Math.cos(a),
          s = Math.sin(a),
          v = []
        for (let i = 0; i < 8; i++) {
          const u = i & 1 ? len / 2 : -len / 2,
            t = i & 2 ? w / 2 : -w / 2
          v.push([x + u * c - t * s, y + u * s + t * c, z + (i & 4 ? h : 0)])
        }
        for (const [i, j, k, l, t] of [
          [0, 1, 5, 4, 0.78],
          [2, 3, 7, 6, 0.67],
          [0, 2, 6, 4, 0.7],
          [1, 3, 7, 5, 0.83],
          [4, 5, 7, 6, 1],
        ]) {
          for (const ix of [i, j, k, i, k, l])
            timber.push(...v[ix], color[0] * t, color[1] * t, color[2] * t, x, y)
        }
      }
      function rail(path) {
        for (let i = 0; i < path.length; i++) {
          const [x, y] = path[i],
            [u, v] = path[i + 1] || path[i - 1],
            a = Math.atan2(v - y, u - x)
          beam(x, y, a, 0.64, 0.64, 0, 1.68, [0.77, 0.46, 0.22])
          beam(x, y, a, 0.72, 0.72, 1.68, 0.18, [1, 0.84, 0.51])
          if (i + 1 < path.length)
            for (const z of [0.4, 1.12])
              beam((x + u) / 2, (y + v) / 2, a, Math.hypot(u - x, v - y), 0.32, z, 0.28, [1, 0.81, 0.53])
        }
      }
      for (const r of [IN - 3.3, OUT + 3.2]) {
        for (const side of [-1, 1]) {
          const n = Math.round((Math.PI * r) / 5.6)
          rail(
            Array.from({ length: n + 1 }, (_, i) => [
              side * (H + r * Math.sin((i * Math.PI) / n)),
              r * Math.cos((i * Math.PI) / n),
            ]),
          )
          rail(Array.from({ length: 7 }, (_, i) => [side * (5 + (i * (H - 10)) / 6), r]))
        }
        rail(Array.from({ length: 15 }, (_, i) => [((i - 7) * (H - 5)) / 7, -r]))
      }
      for (const name of ['flower01', 'flower02']) groups.set(name, [])
      for (const [x, y, n, m] of flowers)
        for (let k = 0; k < n; k++)
          for (let j = 0; j < m; j++) {
            const bx = x + (k - (n - 1) / 2) * 1.72,
              by = y + j * 1.56
            const vs = groups.get((k + j) % 3 ? 'flower01' : 'flower02')
            const h = 1.28 + 0.18 * Math.sin(7 * bx + by)
            for (const [u, v] of [
              [0, 0],
              [1, 0],
              [0, 1],
              [1, 0],
              [1, 1],
              [0, 1],
            ])
              vs.push(bx + (u - 0.5) * 2.04, by + (v - 0.5) * 1.67, 0.08 + (1 - v) * h, u, v, 1, bx, by)
          }
      // Droplets leave the top jet and fall back inside the stone basin.
      for (let i = 0; i < 36; i++)
        for (const [u, v] of [
          [-1, 0],
          [0, -1],
          [1, 0],
          [-1, 0],
          [1, 0],
          [0, 1],
        ])
          drops.push(0, 14, 0, u, v, 1, i * 2.39996, i / 36)
    }
    function paint(c) {
      c.save()
      const path = c.createPattern(images.road01, 'repeat')
      path.setTransform(new DOMMatrix().scale(0.15))
      c.strokeStyle = path
      c.fillStyle = path
      c.lineJoin = 'round'
      c.lineCap = 'round'
      c.lineWidth = 6
      c.beginPath()
      c.moveTo(-24, 6)
      c.lineTo(-24, 15)
      c.lineTo(21, 15)
      c.lineTo(21, 6)
      c.stroke()
      c.beginPath()
      c.moveTo(0, 14)
      c.lineTo(0, 31)
      c.stroke()
      c.beginPath()
      c.arc(0, 14, 10, 0, Math.PI * 2)
      c.fill()
      c.fillStyle = '#163f3636'
      for (const { x, y, width: w, model } of props) {
        if (model === 'flag') continue
        const tree = model === 'tree'
        c.beginPath()
        c.ellipse(
          x + w * (tree ? 0.14 : 0.07),
          y + w * (tree ? 0.1 : 0.04),
          w * (tree ? 0.36 : 0.51),
          w * (tree ? 0.27 : 0.34),
          0.35,
          0,
          Math.PI * 2,
        )
        c.fill()
      }
      c.restore()
    }
    let ready = false,
      program,
      uniforms,
      batches,
      ground,
      grass
    function texture(img, repeat = true) {
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
      for (const v of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, v, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, repeat ? gl.NEAREST : gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.generateMipmap(gl.TEXTURE_2D)
      return t
    }
    function build() {
      if (!art.naturalWidth || gl.isContextLost()) return
      const vertex = `#version 300 es
        layout(location=0) in vec3 p;
        layout(location=1) in vec2 uv;
        layout(location=2) in float light;
        layout(location=3) in vec2 root;
        layout(location=4) in vec4 instanceData;
        layout(location=5) in float bark;
        out vec3 treeColor;
        uniform vec4 cam, lens, screen;
        uniform float seconds, motion;
        uniform float flagAlpha[${flags.length}];
        uniform highp int mode;
        out vec2 tex;out float tone;out float visibility;
        void main(){
          vec2 delta=p.xy-cam.xy;
          float elevation=p.z;
          float pitch=lens.y, rise=sqrt(max(0.,1.-pitch*pitch));
          visibility=mode==3?flagAlpha[int(root.x)]:1.;
          treeColor=vec3(0.);
          if(mode==2){
            // The tree stays fixed in world space. The camera only changes projection.
            float w=instanceData.x, c=instanceData.y, s=instanceData.z, tint=instanceData.w;
            mat2 rotation=mat2(c,s,-s,c);
            delta=root-cam.xy+w*(rotation*p.xy);
            elevation=w*p.z*(1.+.09*tint);
            vec3 normal=normalize(vec3(rotation*uv,light));
            float sun=dot(normal,normalize(vec3(-.55,-.55,.82)));
            float shade=clamp(.32+.38*sun+.56*(p.z-.32),0.,1.);
            vec3 deep=vec3(.075,.255,.16),mid=vec3(.30,.56,.185),lit=vec3(.72,.84,.29);
            treeColor=mix(mix(deep,mid,smoothstep(0.,.57,shade)),lit,smoothstep(.50,1.,shade));
            treeColor+=tint*vec3(.055,.034,-.016);
            if(bark>.5)treeColor=mix(vec3(.21,.104,.06),vec3(.58,.354,.17),clamp(.48+.48*sun,0.,1.));
            float front=dot(root-cam.xy,cam.wz);
            visibility=1.-smoothstep(4.,16.,front)*(1.-smoothstep(.25,.52,pitch));
          }
          tex=mode==0?p.xy:uv;tone=light;
          if((mode==3 && root.y>.5)||mode==5){
            // One breeze in track coordinates, before the camera rotates the scene.
            float windTime=seconds*.5;
            float phase=windTime*2.15;
            float gust=.5-.5*cos(phase);
            vec2 breeze=vec2(1.,0.)*(motion*gust*(.88+.12*sin(phase*2.4)));
            if(mode==3){
              // Keep the top edge on the crossbar and flutter the atlas in unison.
              float frame=mod(floor(windTime*5.),4.)*motion;
              tex=clamp(uv,vec2(.009),vec2(.491))+.5*vec2(mod(frame,2.),floor(frame*.5));
              delta+=breeze*(uv.y*1.65);
            }else{
              vec2 sway=breeze*((1.-uv.y)*.43);
              delta+=sway;
              elevation-=.18*length(sway);
            }
          }else if(mode==4){
            treeColor=vec3(uv,light);
            float front=dot(root-cam.xy,cam.wz);
            visibility=1.-smoothstep(1.,6.,front)*(1.-smoothstep(.28,.55,pitch));
          }else if(mode==6){
            tex+=motion*vec2(.12*sin(seconds*1.6),seconds*.19);
          }else if(mode==7){
            tex.y=mix(uv.y,2.1-p.z*.205,motion)-seconds*.86;
            elevation+=motion*.28*smoothstep(3.,10.,p.z)*sin(seconds*3.6+p.z*.55);
          }else if(mode==8){
            float t=fract(root.y+seconds*.81),angle=root.x;
            float r=.45+t*(3.55+.65*cos(3.*angle));
            delta+=r*vec2(cos(angle),sin(angle));
            elevation=10.34+5.6*t-14.88*t*t;
            float radius=.135+.055*sin(angle*4.);
            delta+=uv.x*radius*vec2(cam.z,-cam.w)+uv.y*radius*cam.wz*pitch;
            elevation-=uv.y*radius*rise;
            treeColor=mix(vec3(.53,.88,1.),vec3(1.),.5+.5*sin(t*13.+angle));
            visibility=motion;
          }
          float side=dot(delta,vec2(cam.z,-cam.w));
          float along=dot(delta,cam.wz);
          float nearDist=along*rise+elevation*pitch;
          float q=1.-along*lens.z;
          if(mode!=0)q-=elevation*lens.z*pitch/max(.3,rise);
          vec2 projected=vec2(side,along*pitch-elevation*rise)*lens.x+screen.xy*q;
          gl_Position=vec4(projected*vec2(2.,-2.)/screen.zw+vec2(-q,q),mode==0?0.:-nearDist/512.,q);
        }`
      const fragment = `#version 300 es
        precision highp float;
        uniform sampler2D image, lawn;
        uniform highp int mode;
        in vec2 tex;in float tone;in float visibility;in vec3 treeColor;
        out vec4 color;
        void main(){
          if(mode==0){
            vec2 uv=tex/vec2(288.,296.)+.5;
            color=all(lessThanEqual(abs(uv-.5),vec2(.5)))?texture(image,uv):texture(lawn,tex/64.);
          }else{
            if(mode==2||mode==4||mode==8){
              if(visibility<.01)discard;
              color=vec4(treeColor,visibility);return;
            }
            vec4 pixel=texture(image,tex);
            if(pixel.a<.47||visibility<.01)discard;
            color=vec4(pixel.rgb*tone,visibility);
          }
        }`
      program = gl.createProgram()
      for (const [type, src] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ]) {
        const shader = gl.createShader(type)
        gl.shaderSource(shader, src)
        gl.compileShader(shader)
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
        gl.attachShader(program, shader)
        gl.deleteShader(shader)
      }
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
      gl.useProgram(program)
      uniforms = {}
      for (const key of [
        'cam',
        'lens',
        'screen',
        'mode',
        'image',
        'lawn',
        'flagAlpha',
        'seconds',
        'motion',
      ])
        uniforms[key] = gl.getUniformLocation(program, key)
      gl.uniform1i(uniforms.image, 0)
      gl.uniform1i(uniforms.lawn, 1)
      const groups = new Map(),
        models = {}
      for (const [key, parts] of Object.entries(assets.models)) {
        models[key] = Object.entries(parts).map(([mat, v]) => [
          mat,
          new Int16Array(Uint8Array.from(atob(v), (s) => s.charCodeAt(0)).buffer),
        ])
      }
      const plane = []
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ])
        plane.push(u * 1400, v * 1400, 0, 0, 0, 1, 0, 0)
      groups.set('floor', plane)
      for (const prop of props) {
        const { model, x, y, width, rotation: a } = prop
        const flagIndex = flags.indexOf(prop)
        if (model === 'tree') continue
        const scale = width / ({ pc: 84, fs: 90.13, fountain: 48, flag: 32, sign: 16 }[model] * 128)
        const ca = Math.cos(a),
          sa = Math.sin(a)
        for (const [mat, data] of models[model]) {
          if (!groups.has(mat)) groups.set(mat, [])
          const vs = groups.get(mat)
          for (let i = 0; i < data.length; i += 6) {
            const u = data[i] * scale,
              v = data[i + 2] * scale
            vs.push(
              x + u * ca - v * sa,
              y + u * sa + v * ca,
              data[i + 1] * scale,
              data[i + 3] / 4096,
              data[i + 4] / 4096,
              0.2 + (0.8 * data[i + 5]) / 255,
              Math.max(0, flagIndex),
              mat === 'ko_flag' ? 1 : 0,
            )
          }
        }
      }
      garden(groups)
      paintField(paint)
      ground = texture(world, false)
      grass = texture(turf)
      batches = []
      const modes = {
        floor: 0,
        ko_pole: 3,
        ko_flag: 3,
        rail: 4,
        flower01: 5,
        flower02: 5,
        funsui_c: 6,
        funsui_b: 7,
        spray: 8,
      }
      for (const [mat, vs] of groups) {
        const vao = gl.createVertexArray()
        gl.bindVertexArray(vao)
        const buf = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, buf)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vs), gl.STATIC_DRAW)
        for (const [i, count, offset] of [
          [0, 3, 0],
          [1, 2, 12],
          [2, 1, 20],
          [3, 2, 24],
        ]) {
          gl.enableVertexAttribArray(i)
          gl.vertexAttribPointer(i, count, gl.FLOAT, false, 32, offset)
        }
        batches.push({
          vao,
          count: vs.length / 8,
          tex: images[mat] ? texture(images[mat]) : ground,
          mode: modes[mat] ?? 1,
        })
      }
      const mesh = makeParkTree(),
        vao = gl.createVertexArray()
      gl.bindVertexArray(vao)
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW)
      for (const [i, count, offset] of [
        [0, 3, 0],
        [1, 2, 12],
        [2, 1, 20],
        [5, 1, 24],
      ]) {
        gl.enableVertexAttribArray(i)
        gl.vertexAttribPointer(i, count, gl.FLOAT, false, 28, offset)
      }
      const instances = gl.createBuffer(),
        visible = new Float32Array(trees.length * 6)
      gl.bindBuffer(gl.ARRAY_BUFFER, instances)
      gl.bufferData(gl.ARRAY_BUFFER, visible.byteLength, gl.DYNAMIC_DRAW)
      for (const [i, count, offset] of [
        [3, 2, 0],
        [4, 4, 8],
      ]) {
        gl.enableVertexAttribArray(i)
        gl.vertexAttribPointer(i, count, gl.FLOAT, false, 24, offset)
        gl.vertexAttribDivisor(i, 1)
      }
      batches.push({ vao, count: mesh.length / 7, mode: 2, instances, visible })
      batches.sort((a, b) => a.mode - b.mode)
      ready = true
      scene.classList.add('parkReady')
      drawPositions()
    }
    let lastLens,
      lastParkFrame = 0,
      sized = false,
      resizeTimer = 0
    // Only refresh the background when the race camera has stopped drawing.
    setInterval(() => {
      if (
        ready &&
        lastLens &&
        !document.hidden &&
        !reduce.matches &&
        performance.now() - lastParkFrame > 48
      )
        draw(...lastLens)
    }, 65)
    function draw(x, y, cx, cy, a, pitch, zoom, depth, points, size) {
      if (!ready) return false
      if (canvas.width !== oval.width || canvas.height !== oval.height) {
        clearTimeout(resizeTimer)
        // Each reallocation costs several milliseconds. While a window drag
        // settles, stretch the current buffer and resize once afterwards.
        // A first draw, rotation, layout switch or keyboard resizes at once.
        if (sized && viewport.resizing)
          resizeTimer = setTimeout(() => lastLens && draw(...lastLens), settleMs + 50)
        else {
          if (canvas.width !== oval.width) canvas.width = oval.width
          if (canvas.height !== oval.height) canvas.height = oval.height
          sized = true
        }
      }
      // WebGL's viewport starts at the bottom. Keep the visible portion at the top.
      const rows = Math.round((canvas.height * cameraState.camera.renderH) / cameraState.camera.surfaceH)
      gl.viewport(0, canvas.height - rows, canvas.width, rows)
      gl.useProgram(program)
      gl.clearColor(0.4, 0.64, 0.32, 1)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.uniform4f(uniforms.cam, x, y, Math.cos(a), Math.sin(a))
      gl.uniform4f(uniforms.lens, zoom, pitch, depth, 0)
      gl.uniform4f(uniforms.screen, cx, cy, cameraState.camera.width, cameraState.camera.renderH)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, grass)
      gl.activeTexture(gl.TEXTURE0)
      lastParkFrame = performance.now()
      lastLens = [x, y, cx, cy, a, pitch, zoom, depth, points, size]
      gl.uniform1f(uniforms.seconds, reduce.matches ? 0 : lastParkFrame * 0.001)
      gl.uniform1f(uniforms.motion, reduce.matches ? 0 : 1)
      flagVisibility(x, y, cx, a, pitch, zoom, depth, points, size)
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      for (const b of batches) {
        if (b.mode) gl.enable(gl.DEPTH_TEST)
        if (b.mode === 2) {
          // Cull by the projected bounds of each tree, then draw the visible grove in one call.
          let n = 0
          const ca = Math.cos(a),
            sa = Math.sin(a),
            rise = Math.sqrt(Math.max(0, 1 - pitch * pitch))
          for (const t of trees) {
            const u = t[0] - x,
              v = t[1] - y,
              r = t[2],
              along = u * sa + v * ca
            if (pitch <= 0.25 && along >= 16) continue
            const q = 1 - along * depth
            if (q + r * depth * 0.45 <= 0) continue
            const sx = (u * ca - v * sa) * zoom,
              sy = along * zoom * pitch
            const pad =
              r *
              (zoom * 0.48 +
                depth *
                  Math.max(cameraState.camera.width, cameraState.camera.renderH) *
                  (0.48 + pitch / Math.max(0.3, rise)))
            if (
              sx + cx * q < -pad ||
              sx - (cameraState.camera.width - cx) * q > pad ||
              sy + cy * q < -pad ||
              sy - (cameraState.camera.renderH - cy) * q > pad + r * zoom * rise
            )
              continue
            b.visible.set(t, n * 6)
            n++
          }
          if (!n) continue
          gl.bindVertexArray(b.vao)
          gl.bindBuffer(gl.ARRAY_BUFFER, b.instances)
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.visible, 0, n * 6)
          gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
          gl.uniform1i(uniforms.mode, 2)
          gl.drawArraysInstanced(gl.TRIANGLES, 0, b.count, n)
          gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
          continue
        }
        if (b.mode === 3 || b.mode === 4) {
          gl.enable(gl.BLEND)
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
        }
        gl.bindVertexArray(b.vao)
        gl.bindTexture(gl.TEXTURE_2D, b.tex)
        gl.uniform1i(uniforms.mode, b.mode)
        gl.drawArrays(gl.TRIANGLES, 0, b.count)
      }
      return true
    }
    function fallback() {
      ready = false
      paintField()
      scene.classList.remove('parkReady')
      drawPositions()
    }
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      fallback()
    })
    canvas.addEventListener('webglcontextrestored', build)
    const loaded = Promise.all([
      art.decode(),
      ...Object.entries(assets.textures).map(([name, png]) => {
        const im = (images[name] = new Image())
        im.src = png
        return im.decode()
      }),
    ])
      .then(build)
      .catch((err) => {
        canvas.dataset.issue = String(err)
        console.warn('Park unavailable', err)
        fallback()
      })
    return { draw, loaded }
  })()
}

export { initPark, park, turf }
