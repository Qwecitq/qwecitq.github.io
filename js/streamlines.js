(function () {
  const canvas = document.getElementById("streamlines");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let width = 0;
  let height = 0;
  let particles = [];
  let raf = 0;
  let pointer = { x: 0.72, y: 0.38 };

  function themeColors() {
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    return {
      teal: dark ? "rgba(111, 179, 192, 0.5)" : "rgba(30, 107, 123, 0.38)",
      gold: dark ? "rgba(201, 165, 110, 0.44)" : "rgba(176, 141, 87, 0.4)",
      ink: dark ? "rgba(243, 238, 228, 0.12)" : "rgba(15, 31, 46, 0.1)",
    };
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seed();
    drawStaticField();
  }

  function field(x, y, t) {
    const nx = x / width;
    const ny = y / height;
    const dx = pointer.x - nx;
    const dy = pointer.y - ny;
    const swirl = Math.exp(-(dx * dx + dy * dy) * 6);
    const u =
      0.55 +
      0.35 * Math.sin(ny * 6.2 + t * 0.00035) +
      0.18 * Math.cos(nx * 4.4 - t * 0.00022) +
      swirl * -dy * 1.4;
    const v =
      0.08 * Math.sin(nx * 7.1 + t * 0.00028) +
      0.22 * Math.cos(ny * 5.3 - nx * 2.2) +
      swirl * dx * 1.4;
    return { u, v };
  }

  function seed() {
    const count = Math.round(Math.min(90, Math.max(36, width / 16)));
    particles = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      life: Math.random() * 180,
      gold: i % 4 === 0,
    }));
  }

  function drawContours(colors) {
    ctx.save();
    ctx.lineWidth = 1;
    for (let i = 0; i < 7; i += 1) {
      ctx.beginPath();
      ctx.strokeStyle = i % 2 === 0 ? colors.ink : colors.teal;
      const y0 = height * (0.18 + i * 0.1);
      for (let x = 0; x <= width; x += 8) {
        const y =
          y0 +
          Math.sin(x * 0.012 + i) * 16 +
          Math.cos(x * 0.006 + i * 0.7) * 10;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawStaticField() {
    const colors = themeColors();
    ctx.clearRect(0, 0, width, height);
    drawContours(colors);
  }

  function step(t) {
    const colors = themeColors();
    ctx.clearRect(0, 0, width, height);
    drawContours(colors);

    particles.forEach((p) => {
      const { u, v } = field(p.x, p.y, t);
      const px = p.x;
      const py = p.y;
      p.x += u * 1.35;
      p.y += v * 1.35;
      p.life -= 1;
      ctx.beginPath();
      ctx.strokeStyle = p.gold ? colors.gold : colors.teal;
      ctx.lineWidth = p.gold ? 1.3 : 1;
      ctx.moveTo(px, py);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();

      if (p.x > width + 8 || p.y < -8 || p.y > height + 8 || p.life < 0) {
        p.x = -6;
        p.y = Math.random() * height;
        p.life = 120 + Math.random() * 80;
      }
    });

    raf = requestAnimationFrame(step);
  }

  canvas.parentElement.addEventListener("pointermove", (event) => {
    const rect = canvas.getBoundingClientRect();
    pointer = {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
    };
  });

  window.addEventListener("resize", resize);
  document.addEventListener("themechange", () => {
    if (reduceMotion) drawStaticField();
  });

  resize();
  if (!reduceMotion) raf = requestAnimationFrame(step);

  window.addEventListener("beforeunload", () => cancelAnimationFrame(raf));
})();
