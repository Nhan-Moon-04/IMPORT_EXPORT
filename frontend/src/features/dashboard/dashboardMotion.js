/**
 * IMEX N — Dashboard Motion Controller (Enterprise Calm)
 * Renders exact tabular KPI values immediately (zero 950ms odometer lag, zero cursor spotlight).
 * Applies only a restrained fade-in respecting prefers-reduced-motion.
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
  const tweens = [];

  // Render exact formatted figures immediately — no rolling counter delay
  root.querySelectorAll('[data-count-val]').forEach((el) => {
    const target = Number(el.getAttribute('data-count-val') || 0);
    const fmt = el.getAttribute('data-count-fmt') || 'int';
    el.textContent = formatCounterValue(target, fmt);
  });

  // Subtle single-pass fade on initial mount only
  if (shouldAnimate && gsap && !reducedMotion) {
    tweens.push(
      gsap.fromTo(
        root,
        { opacity: 0 },
        { opacity: 1, duration: 0.2, ease: 'power2.out', clearProps: 'opacity' }
      )
    );
  }

  return () => {
    tweens.forEach((t) => {
      try { t.kill(); } catch { /* ignore */ }
    });
  };
}
