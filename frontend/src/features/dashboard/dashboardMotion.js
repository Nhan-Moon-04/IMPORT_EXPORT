/**
 * IMEX N — Dashboard GSAP 3.12.7 Choreography & Spotlight Motion Engine
 * Handles:
 *  - Orchestrated Bento entrance reveal (smooth, snappy, respects reduced-motion)
 *  - Rolling live odometer number counters via GSAP
 *  - Interactive cursor-tracking magnetic spotlight glow on Bento KPI cards
 */

function formatCounterValue(val, fmt) {
  const num = Number(val || 0);
  if (fmt === 'usd') {
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (fmt === 'usd-signed') {
    const sign = num >= 0 ? '+' : '-';
    return `${sign}$${Math.abs(num).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (fmt === 'vnd') {
    return `${Math.round(num).toLocaleString('vi-VN')} ₫`;
  }
  if (fmt === 'percent') {
    return `${Math.round(num)}%`;
  }
  if (fmt === 'ton') {
    return `${num.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tấn`;
  }
  return Math.round(num).toLocaleString('vi-VN');
}

export function mountDashboardMotion(root, shouldAnimate = true) {
  if (!root) return () => {};
  const gsap = window.gsap;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const doAnim = Boolean(shouldAnimate && gsap && !reducedMotion);

  const tweens = [];
  const listeners = [];

  // 1. Orchestrated GSAP Bento Entrance
  if (doAnim) {
    const hero = root.querySelector('.db-hero');
    const kpiCards = root.querySelectorAll('.db-kpi-card');
    const panels = root.querySelectorAll('.db-panel');

    if (hero) {
      tweens.push(
        gsap.fromTo(
          hero,
          { opacity: 0, y: 14, scale: 0.992 },
          { opacity: 1, y: 0, scale: 1, duration: 0.48, ease: 'power3.out', clearProps: 'transform,opacity' }
        )
      );
    }

    if (kpiCards.length) {
      tweens.push(
        gsap.fromTo(
          kpiCards,
          { opacity: 0, y: 20, scale: 0.97 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.52,
            stagger: 0.065,
            delay: 0.08,
            ease: 'back.out(1.25)',
            clearProps: 'transform,opacity'
          }
        )
      );
    }

    if (panels.length) {
      tweens.push(
        gsap.fromTo(
          panels,
          { opacity: 0, y: 18 },
          {
            opacity: 1,
            y: 0,
            duration: 0.5,
            stagger: 0.07,
            delay: 0.16,
            ease: 'power3.out',
            clearProps: 'transform,opacity'
          }
        )
      );
    }
  }

  // 2. GSAP Live Rolling Number Counters
  const counters = root.querySelectorAll('[data-count-val]');
  counters.forEach((el) => {
    const target = Number(el.getAttribute('data-count-val') || 0);
    const fmt = el.getAttribute('data-count-fmt') || 'int';
    if (!doAnim || target === 0) {
      el.textContent = formatCounterValue(target, fmt);
      return;
    }
    const stateObj = { val: 0 };
    tweens.push(
      gsap.to(stateObj, {
        val: target,
        duration: 0.95,
        delay: 0.1,
        ease: 'power3.out',
        onUpdate: () => {
          el.textContent = formatCounterValue(stateObj.val, fmt);
        },
        onComplete: () => {
          el.textContent = formatCounterValue(target, fmt);
        }
      })
    );
  });

  // 3. Magnetic Mouse-Tracking Spotlight Glow on KPI Bento Cards
  if (!reducedMotion) {
    root.querySelectorAll('.db-kpi-card').forEach((card) => {
      let rafId = null;
      const onMove = (e) => {
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
          const rect = card.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * 100;
          const y = ((e.clientY - rect.top) / rect.height) * 100;
          card.style.setProperty('--mx', `${x.toFixed(1)}%`);
          card.style.setProperty('--my', `${y.toFixed(1)}%`);
          rafId = null;
        });
      };
      card.addEventListener('mousemove', onMove, { passive: true });
      listeners.push(() => {
        if (rafId) cancelAnimationFrame(rafId);
        card.removeEventListener('mousemove', onMove);
      });
    });
  }

  return () => {
    tweens.forEach((t) => {
      try { t.kill(); } catch { /* ignore */ }
    });
    listeners.forEach((off) => off());
  };
}
