import React, { useState, useEffect, useRef } from 'react'
import { Maximize, Minimize, Rotate3D } from 'lucide-react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { vessel } from './specimen.js'
import './photo.css'

const png = (code) => 'data:image/png;base64,' + code
function Part({ frame, layer }) {
  const canvas = useRef()
  useEffect(() => {
    const el = canvas.current
    const renderer = new T.WebGLRenderer({
      canvas: el,
      alpha: true,
      antialias: true,
    })
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio))
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.001, 1)
    const controls = new OrbitControls(camera, el)
    controls.enablePan = false
    controls.minZoom = 0.75
    controls.maxZoom = 3
    camera.position.set(-0.005, 0.106, 0.103)
    controls.update()
    const draw = () => renderer.render(scene, camera)
    let alive = true
    const map = layer
      ? new T.TextureLoader().load(png(layer), () => {
          if (alive) draw()
        })
      : null
    if (map) map.colorSpace = T.SRGBColorSpace
    const part = vessel(frame, map)
    scene.add(part, new T.HemisphereLight(0xfff9ed, 0x939fb4, 1.15))
    for (const [x, y, z, intensity] of [
      [-3, 3, -1, 1.52],
      [2, 1, 1, 0.48],
      [1, -2, -2, 0.65],
    ]) {
      const l = new T.DirectionalLight(0xffffff, intensity)
      l.position.set(x, y, z)
      scene.add(l)
    }
    const fit = () => {
      const w = el.clientWidth,
        h = el.clientHeight
      if (!w || !h) return
      renderer.setSize(w, h, false)
      const r = Math.max((0.042 * h) / w, 0.036)
      Object.assign(camera, {
        top: r,
        bottom: -r,
        left: (-r * w) / h,
        right: (r * w) / h,
      })
      camera.updateProjectionMatrix()
      draw()
    }
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    controls.addEventListener('change', draw)
    fit()
    return () => {
      alive = false
      controls.dispose()
      observer.disconnect()
      part.geometry.dispose()
      part.traverse((o) => o.material?.dispose())
      map?.dispose()
      renderer.dispose()
    }
  }, [frame, layer])
  return (
    <canvas
      className="turntable"
      ref={canvas}
      aria-label="Rotate reconstructed specimen"
      title="Drag to rotate, scroll to zoom"
    />
  )
}
function Evidence({ id, data, m }) {
  const raw = './ssal/' + id + '.png'
  const overlap = data?.intersection
  return (
    <div className="evidenceview">
      <div className="plates">
        {['Source image', 'Predicted flash', 'Human annotation'].map(
          (title, i) => (
            <figure key={title}>
              <div>
                <img src={raw} alt={title} />
                {!!i && data && (
                  <img
                    src={png(i === 1 ? data.prediction : data.reference)}
                    alt={title + ' mask'}
                  />
                )}
              </div>
              <figcaption>
                {title}
                <b>
                  {!i
                    ? '384 × 288'
                    : data
                      ? (i === 1
                          ? m.marked_pixels
                          : data.union + overlap - m.marked_pixels
                        ).toLocaleString('en-US') + ' px'
                      : 'Pending'}
                </b>
              </figcaption>
            </figure>
          ),
        )}
      </div>
      <div className="evidencecols">
        <section>
          <h3>01　Pixel features</h3>
          <p>
            Each pixel has 34 features. Brightness, color spread, edge strength
            and distances to the foreground and background are combined with
            local statistics at radii of 2, 6, 14 and 30 px.
          </p>
        </section>
        <section>
          <h3>02　Random forest</h3>
          <p>
            At least 21 of 40 trees must vote for flash. Regions smaller than 8
            connected pixels are removed. The classifier receives the photo
            only.
          </p>
          {m && (
            <strong>
              {m.regions} regions · {m.marked_pixels.toLocaleString('en-US')}{' '}
              candidate pixels
            </strong>
          )}
        </section>
        <section>
          <h3>03　Mask agreement</h3>
          {data ? (
            <>
              <p>
                {overlap} pixels overlap. The model adds{' '}
                {m.marked_pixels - overlap} pixels outside the label and misses{' '}
                {data.union - m.marked_pixels} labeled pixels.
              </p>
              <strong>
                IoU = {overlap} / {data.union} = {data.iou.toFixed(3)}
              </strong>
            </>
          ) : (
            <p>
              Run a shot to compare the output with the reference annotation.
            </p>
          )}
        </section>
      </div>
      <div className="caveat">
        SSAL · Held-out photograph {id.slice(-2)} · Yu et al. · CC0
        <br />
        All five photographs contain flash. The 2,000 px cutoff controls virtual
        routing only. Mask IoU measures localization. It does not measure
        acceptance accuracy.
      </div>
    </div>
  )
}
export function Photo({ s, big, zoom, wrist, toggleWrist }) {
  const [show, set] = useState('Model')
  const data = s.comparison,
    id = s.specimen,
    m = s.reading || s.review?.metrics
  const layer =
    show === 'Model'
      ? data?.prediction
      : show === 'Label'
        ? data?.reference
        : null
  const button = (v, fn, active, disabled) => (
    <button
      key={v}
      className="lens"
      disabled={disabled}
      aria-pressed={active}
      onClick={fn}
    >
      {v}
    </button>
  )
  const expand = (key) => (
    <button
      className="icon"
      aria-label={(big ? 'Exit ' : 'Enlarge ') + key}
      onClick={() => zoom(big ? '' : key)}
    >
      {big ? <Minimize /> : <Maximize />}
    </button>
  )
  return (
    <>
      <section className={'photosection ' + (big === 'photo' ? 'maxed' : '')}>
        <header>
          Part {id.slice(-2)}
          {big === 'photo' ? ' / Flash localization' : ''}
          <div className="gap" />
          {big !== 'photo' &&
            ['Raw', 'Model', 'Label'].map((k) =>
              button(k, () => set(k), show === k, !data && k === 'Label'),
            )}
          {expand('photo')}
        </header>
        {big === 'photo' ? (
          <Evidence id={id} data={data} m={m} />
        ) : (
          <div className="photofield">
            <img
              src={'./ssal/' + id + '.png'}
              alt={'Recorded part ' + id.slice(-2)}
            />
            {layer && <img src={png(layer)} alt={show + ' mask'} />}
            <small className={'keytag ' + show}>
              {layer
                ? show === 'Label'
                  ? 'Human label'
                  : 'Predicted flash'
                : 'Recorded image'}
            </small>
          </div>
        )}
      </section>
      <div className="measurement">
        <div>
          <button
            title="Compare input, prediction and annotation"
            className="methodLink"
            onClick={() => zoom('photo')}
          >
            Random forest · 40 trees ↗
          </button>
          <span>384 × 288</span>
        </div>
        <div>
          <span>{m ? m.regions + ' regions' : 'Flash area'}</span>
          <b>{m ? m.marked_pixels.toLocaleString('en-US') + ' px' : '—'}</b>
        </div>
        <div title="Intersection divided by union of predicted and human masks">
          <span>
            Mask IoU{' '}
            {data && (
              <small>
                · {data.intersection} / {data.union}
              </small>
            )}
          </span>
          <strong>{data ? data.iou.toFixed(3) : '—'}</strong>
        </div>
      </div>
      <section className={'partsection ' + (big === 'shape' ? 'maxed' : '')}>
        <header>
          {button('3D part', () => toggleWrist(false), !wrist)}
          {button('Wrist', () => toggleWrist(true), wrist)}
          <div className="gap" />
          <small>{wrist ? 'D455 · simulated' : 'Estimated depth'}</small>
          {expand(wrist ? 'camera' : 'shape')}
        </header>
        {!wrist && (
          <div className="modelview">
            <Part frame={id} layer={layer} />
            <small>
              <Rotate3D /> Drag
            </small>
          </div>
        )}
      </section>
      <div className="demoRule">Virtual sort · NG ≥ 2,000 px · HOLD below</div>
    </>
  )
}
