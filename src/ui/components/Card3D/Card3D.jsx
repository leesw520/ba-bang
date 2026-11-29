import { useRef, useState, useCallback, useEffect } from 'react'
import './Card3D.css'

const SIZE_SHORT = 320
const SIZE_LONG = 420
const PREVIEW_SHORT = 140
const PREVIEW_LONG = 190
const TILT_MAX = 9
const GLOSS_STRENGTH = 0.4
const BASE_SCALE = 1.5

function getResponsiveScale(width) {
  if (width <= 560) return 0.75
  if (width <= 720) return 0.85
  if (width <= 900) return 1.0
  if (width <= 1200) return 1.2
  if (width <= 1440) return 1.35
  return 1.5
}

function Card3D({ name, frontImage, backImage, overlay, size, onSingleClick, doubleClickFlips = false, preview = false, previewScale, previewMaxEdge, maxEdge, forceBack = false, disableFlip = false, forcedFlipped }) {
  const cardRef = useRef(null)
  const [rotateX, setRotateX] = useState(0)
  const [rotateY, setRotateY] = useState(0)
  const [isFlipped, setIsFlipped] = useState(() => (typeof forcedFlipped === 'boolean' ? forcedFlipped : false))
  const [isZoomed, setIsZoomed] = useState(false)
  const [glossX, setGlossX] = useState(50)
  const [glossY, setGlossY] = useState(50)
  const [imageAspectRatio, setImageAspectRatio] = useState(PREVIEW_SHORT / PREVIEW_LONG)
  const [responsiveScale, setResponsiveScale] = useState(() => {
    if (typeof window === 'undefined') return BASE_SCALE
    return getResponsiveScale(window.innerWidth)
  })

  useEffect(() => {
    const onResize = () => setResponsiveScale(getResponsiveScale(window.innerWidth))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (disableFlip) setIsFlipped(false)
  }, [disableFlip])

  useEffect(() => {
    if (typeof forcedFlipped !== 'boolean') return
    setIsFlipped((prev) => (prev === forcedFlipped ? prev : forcedFlipped))
  }, [forcedFlipped])

  const scale = preview ? (typeof previewScale === 'number' ? previewScale : responsiveScale) : 1
  const sLong = typeof size === 'number' ? size : Math.round((preview ? PREVIEW_LONG : SIZE_LONG) * scale)

  const handleFrontImageLoad = useCallback((e) => {
    const img = e.target
    const w = img.naturalWidth
    const h = img.naturalHeight
    if (w > 0 && h > 0) {
      setImageAspectRatio(w / h)
    }
  }, [])

  let cardWidth, cardHeight
  if (imageAspectRatio >= 1) {
    cardWidth = sLong
    cardHeight = Math.max(1, Math.round(sLong / imageAspectRatio))
  } else {
    cardHeight = sLong
    cardWidth = Math.max(1, Math.round(sLong * imageAspectRatio))
  }
  const capEdge = preview ? previewMaxEdge : maxEdge
  if (typeof capEdge === 'number' && capEdge > 0) {
    const maxD = Math.max(cardWidth, cardHeight)
    if (maxD > capEdge) {
      const factor = capEdge / maxD
      cardWidth = Math.max(1, Math.round(cardWidth * factor))
      cardHeight = Math.max(1, Math.round(cardHeight * factor))
    }
  }
  const isLandscape = imageAspectRatio >= 1

  const handleMouseMove = useCallback(
    (e) => {
      if (!cardRef.current) return
      const rect = cardRef.current.getBoundingClientRect()
      const x = (e.clientX - rect.left) / rect.width
      const y = (e.clientY - rect.top) / rect.height
      setRotateY((x - 0.5) * 2 * TILT_MAX)
      setRotateX((0.5 - y) * 2 * TILT_MAX)
      setGlossX(x * 100)
      setGlossY(y * 100)
    },
    []
  )

  const handleMouseLeave = useCallback(() => {
    setRotateX(0)
    setRotateY(0)
    setGlossX(50)
    setGlossY(50)
  }, [])

  const flipTimeoutRef = useRef(null)
  const handleClick = useCallback((e) => {
    e.stopPropagation()
    if (disableFlip) return
    if (flipTimeoutRef.current) return
    flipTimeoutRef.current = setTimeout(() => {
      flipTimeoutRef.current = null
      if (onSingleClick) onSingleClick()
      else setIsFlipped((prev) => !prev)
    }, 250)
  }, [disableFlip, onSingleClick])

  const handleDoubleClick = useCallback((e) => {
    e.stopPropagation()
    if (disableFlip) return
    if (flipTimeoutRef.current) {
      clearTimeout(flipTimeoutRef.current)
      flipTimeoutRef.current = null
    }
    if (doubleClickFlips) setIsFlipped((prev) => !prev)
    else setIsZoomed((prev) => !prev)
  }, [disableFlip, doubleClickFlips])

  const transform = preview
    ? undefined
    : `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale(${isZoomed ? 1.35 : 1})`
  const glossStyle = {
    background: `radial-gradient(circle at ${glossX}% ${glossY}%, rgba(255,255,255,${GLOSS_STRENGTH}) 0%, transparent 55%)`,
  }

  const wrapperProps = preview
    ? { style: { pointerEvents: 'none' } }
    : {
        onMouseMove: disableFlip ? undefined : handleMouseMove,
        onMouseLeave: disableFlip ? undefined : handleMouseLeave,
        onClick: disableFlip ? undefined : handleClick,
        onDoubleClick: disableFlip ? undefined : handleDoubleClick,
      }

  return (
    <div className={`card-3d-item ${preview ? 'preview' : ''} ${disableFlip ? 'flip-disabled' : ''}`}>
      <div
        className={`card-3d-wrapper ${isZoomed ? 'zoomed' : ''}`}
        {...wrapperProps}
      >
        <div
          ref={cardRef}
          className="card-3d"
          style={{ width: cardWidth, height: cardHeight, transform }}
        >
          <div className={`card-inner ${isFlipped ? 'flipped' : ''}`}>
            <div className="card-face card-front" style={{ width: cardWidth, height: cardHeight }}>
              <img
                src={forceBack && backImage ? backImage : frontImage}
                alt="앞면"
                style={{ width: cardWidth, height: cardHeight, objectFit: 'cover' }}
                onLoad={handleFrontImageLoad}
                draggable={false}
                onDragStart={(e) => e.preventDefault()}
                referrerPolicy="no-referrer"
              />
              {overlay && !forceBack && overlay}
              {!preview && <div className="card-gloss" style={glossStyle} aria-hidden="true" />}
            </div>
            <div className="card-face card-back" style={{ width: cardWidth, height: cardHeight }}>
              {backImage ? (
                <img
                  src={backImage}
                  alt="뒷면"
                  style={{
                    width: cardWidth,
                    height: cardHeight,
                    objectFit: 'contain',
                  }}
                  draggable={false}
                  onDragStart={(e) => e.preventDefault()}
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="card-back-placeholder" style={{ width: cardWidth, height: cardHeight }}>
                  <span className="placeholder-text">No Image</span>
                </div>
              )}
              {!preview && <div className="card-gloss" style={glossStyle} aria-hidden="true" />}
            </div>
          </div>
        </div>
      </div>
      {name && (
        <div className="card-info" style={{ maxWidth: cardWidth }}>
          <div className={`card-name ${preview ? 'preview' : ''}`}>{name}</div>
        </div>
      )}
    </div>
  )
}

export default Card3D
