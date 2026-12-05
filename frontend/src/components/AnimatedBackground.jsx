import { useEffect, useRef } from 'react';

export default function AnimatedBackground() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return undefined;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = motionQuery.matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let animationFrameId = null;
    let pointer = { x: -9999, y: -9999, targetX: 0, targetY: 0, active: false };
    const ripples = [];
    let lastRippleTime = 0;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (prefersReducedMotion) {
        drawStaticDotMatrix();
      }
    }

    function drawStaticDotMatrix() {
      ctx.clearRect(0, 0, width, height);
      const spacing = width < 640 ? 24 : 26;
      const cols = Math.ceil(width / spacing) + 1;
      const rows = Math.ceil(height / spacing) + 1;

      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const x = c * spacing;
          const y = r * spacing;
          const isAnchor = r % 4 === 0 && c % 4 === 0;
          ctx.beginPath();
          ctx.arc(x, y, isAnchor ? 2.1 : 1.45, 0, Math.PI * 2);
          ctx.fillStyle = isAnchor
            ? 'rgba(163, 230, 53, 0.34)'
            : 'rgba(16, 185, 129, 0.25)';
          ctx.fill();
        }
      }
    }

    function spawnRipple(clientX, clientY) {
      const now = performance.now();
      pointer.x = clientX;
      pointer.y = clientY;
      pointer.targetX = (clientX / Math.max(width, 1) - 0.5) * 2;
      pointer.targetY = (clientY / Math.max(height, 1) - 0.5) * 2;
      pointer.active = true;

      if (now - lastRippleTime > 70) {
        ripples.push({
          x: clientX,
          y: clientY,
          bornAt: now,
          maxRadius: width < 640 ? 170 : 230,
        });
        if (ripples.length > 7) {
          ripples.shift();
        }
        lastRippleTime = now;
      }
    }

    function onMouseMove(event) {
      if (prefersReducedMotion) return;
      spawnRipple(event.clientX, event.clientY);
    }

    function onTouchMove(event) {
      if (prefersReducedMotion || !event.touches?.length) return;
      const touch = event.touches[0];
      spawnRipple(touch.clientX, touch.clientY);
    }

    function onMouseLeave() {
      pointer.active = false;
      pointer.targetX = 0;
      pointer.targetY = 0;
    }

    let smoothTiltX = 0;
    let smoothTiltY = 0;

    function render(now) {
      if (prefersReducedMotion) {
        drawStaticDotMatrix();
        return;
      }

      if (document.hidden) {
        animationFrameId = window.requestAnimationFrame(render);
        return;
      }

      ctx.clearRect(0, 0, width, height);

      // Gentle automatic 2.5D perspective drift blended with subtle pointer parallax
      const autoDriftX = Math.sin(now * 0.0004) * 0.45;
      const autoDriftY = Math.cos(now * 0.00032) * 0.45;
      const goalX = pointer.active ? pointer.targetX * 0.75 + autoDriftX * 0.3 : autoDriftX;
      const goalY = pointer.active ? pointer.targetY * 0.75 + autoDriftY * 0.3 : autoDriftY;

      smoothTiltX += (goalX - smoothTiltX) * 0.045;
      smoothTiltY += (goalY - smoothTiltY) * 0.045;

      const rippleLifetime = 1350;
      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        if (now - ripples[i].bornAt > rippleLifetime) {
          ripples.splice(i, 1);
        }
      }

      const spacing = width < 640 ? 24 : 26;
      const centerX = width * 0.5;
      const centerY = height * 0.5;
      const cols = Math.ceil(width / spacing) + 2;
      const rows = Math.ceil(height / spacing) + 2;

      for (let r = -1; r < rows; r += 1) {
        for (let c = -1; c < cols; c += 1) {
          const baseX = c * spacing;
          const baseY = r * spacing;

          // Subtle perspective shift relative to viewport center
          const normX = (baseX - centerX) / Math.max(centerX, 1);
          const normY = (baseY - centerY) / Math.max(centerY, 1);
          const depthFactor = 1 + (normX * smoothTiltX + normY * smoothTiltY) * 0.024;

          let drawX = centerX + (baseX - centerX) * depthFactor + smoothTiltX * 6;
          let drawY = centerY + (baseY - centerY) * depthFactor + smoothTiltY * 6;

          // Crisp rhythmic point-dot matrix wave with bright anchor nodes
          const isAnchorNode = ((r % 4) + 4) % 4 === 0 && ((c % 4) + 4) % 4 === 0;
          const wave = Math.sin(c * 0.36 + r * 0.28 + now * 0.0014) * 0.5 + 0.5;
          const diagonalPulse = Math.pow(
            Math.max(0, Math.sin((c + r) * 0.22 - now * 0.0016)),
            6
          );

          let alpha = (isAnchorNode ? 0.32 : 0.2) + wave * 0.11 + diagonalPulse * 0.16;
          let radius = (isAnchorNode ? 1.95 : 1.35) + wave * 0.35 + diagonalPulse * 0.45;
          let limeMix = isAnchorNode ? 0.35 + diagonalPulse * 0.4 : diagonalPulse * 0.45;

          // Pointer proximity spotlight
          if (pointer.active) {
            const dx = drawX - pointer.x;
            const dy = drawY - pointer.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < 21000) {
              const dist = Math.sqrt(distSq);
              const proximity = 1 - dist / 145;
              alpha += proximity * 0.24;
              radius += proximity * 0.75;
              limeMix = Math.max(limeMix, proximity * 0.65);
            }
          }

          // Expanding cursor/touch ripples
          for (let i = 0; i < ripples.length; i += 1) {
            const rp = ripples[i];
            const age = now - rp.bornAt;
            const progress = age / rippleLifetime;
            const ringRadius = progress * rp.maxRadius;
            const dx = drawX - rp.x;
            const dy = drawY - rp.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const band = Math.abs(dist - ringRadius);

            if (band < 34 && dist > 1) {
              const intensity = (1 - band / 34) * (1 - progress);
              alpha += intensity * 0.38;
              radius += intensity * 1.35;
              limeMix = Math.max(limeMix, intensity);
              drawX += (dx / dist) * intensity * 3.8;
              drawY += (dy / dist) * intensity * 3.8;
            }
          }

          const clampedAlpha = Math.min(alpha, 0.72);
          const rCol = Math.round(16 + (163 - 16) * limeMix * 0.75);
          const gCol = Math.round(185 + (230 - 185) * limeMix * 0.75);
          const bCol = Math.round(129 + (53 - 129) * limeMix * 0.75);

          ctx.beginPath();
          ctx.arc(drawX, drawY, radius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${clampedAlpha.toFixed(3)})`;
          ctx.fill();
        }
      }

      animationFrameId = window.requestAnimationFrame(render);
    }

    function handleMotionChange(e) {
      prefersReducedMotion = e.matches;
      if (animationFrameId) {
        window.cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
      if (prefersReducedMotion) {
        drawStaticDotMatrix();
      } else {
        animationFrameId = window.requestAnimationFrame(render);
      }
    }

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('mouseleave', onMouseLeave);
    motionQuery.addEventListener('change', handleMotionChange);

    if (!prefersReducedMotion) {
      animationFrameId = window.requestAnimationFrame(render);
    }

    return () => {
      if (animationFrameId) {
        window.cancelAnimationFrame(animationFrameId);
      }
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('mouseleave', onMouseLeave);
      motionQuery.removeEventListener('change', handleMotionChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="no-print fixed inset-0 pointer-events-none z-0"
    />
  );
}
