const canvas = document.querySelector("#scene");
const ctx = canvas.getContext("2d", { alpha: false });
const statusEl = document.querySelector("#status");
const uploadInput = document.querySelector("#media-upload");
const savePngButton = document.querySelector("#save-png");
const resetButton = document.querySelector("#reset-controls");

const controls = {
  particleCount: document.querySelector("#particle-count"),
  particleSize: document.querySelector("#particle-size"),
  displacementLength: document.querySelector("#displacement-length"),
  directionX: document.querySelector("#direction-x"),
  directionY: document.querySelector("#direction-y"),
  directionZ: document.querySelector("#direction-z"),
  noiseIntensity: document.querySelector("#noise-intensity"),
  glowIntensity: document.querySelector("#glow-intensity"),
  trailDensity: document.querySelector("#trail-density"),
  depthStrength: document.querySelector("#depth-strength"),
  falloffStrength: document.querySelector("#falloff-strength"),
  falloffRadius: document.querySelector("#falloff-radius"),
  falloffType: document.querySelector("#falloff-type"),
};

const DEFAULT_VALUES = {
  particleCount: 12000,
  particleSize: 3.4,
  displacementLength: 90,
  directionX: 0.35,
  directionY: 0.15,
  directionZ: 1,
  noiseIntensity: 8,
  glowIntensity: 0.45,
  trailDensity: 0.5,
  depthStrength: 32,
  falloffStrength: 1,
  falloffRadius: 1,
  falloffType: "linear",
};

const params = readParams();
const samplerCanvas = document.createElement("canvas");
const samplerCtx = samplerCanvas.getContext("2d", { willReadFrequently: true });

const camera = {
  yaw: 0,
  pitch: 0,
  distance: 820,
  minDistance: 220,
  maxDistance: 2600,
  focalLength: 900,
};

const interaction = {
  dragging: false,
  lastX: 0,
  lastY: 0,
};

const state = {
  source: null,
  particles: [],
  planeWidth: 0,
  planeHeight: 0,
  needsRebuild: false,
};

setupUi();
resizeCanvas();
loadDefaultImage();
requestAnimationFrame(render);

function setupUi() {
  Object.entries(controls).forEach(([key, element]) => {
    const output = document.querySelector(`[data-for="${element.id}"]`);
    syncOutput(element, output);

    element.addEventListener("input", () => {
      params[key] = element.type === "range" ? Number(element.value) : element.value;
      syncOutput(element, output);

      if (key === "particleCount") {
        state.needsRebuild = true;
      }
    });
  });

  uploadInput.addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) {
      return;
    }

    setStatus(`Loading ${file.name}...`);

    try {
      const image = await loadImageFromFile(file);
      state.source = image;
      buildParticlesFromSource(image);
      setStatus(`Loaded image: ${file.name}`);
    } catch (error) {
      console.error(error);
      setStatus(`Could not load ${file.name}.`);
    } finally {
      event.target.value = "";
    }
  });

  savePngButton.addEventListener("click", savePng);
  window.addEventListener("resize", resizeCanvas);

  canvas.addEventListener("pointerdown", (event) => {
    interaction.dragging = true;
    interaction.lastX = event.clientX;
    interaction.lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!interaction.dragging) {
      return;
    }

    const dx = event.clientX - interaction.lastX;
    const dy = event.clientY - interaction.lastY;
    interaction.lastX = event.clientX;
    interaction.lastY = event.clientY;

    camera.yaw += dx * 0.006;
    camera.pitch += dy * 0.006;
    camera.pitch = clamp(camera.pitch, -1.3, 1.3);
  });

  canvas.addEventListener("pointerup", (event) => {
    interaction.dragging = false;
    canvas.releasePointerCapture(event.pointerId);
  });

  canvas.addEventListener("pointerleave", () => {
    interaction.dragging = false;
  });

  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    camera.distance += event.deltaY * 0.55;
    camera.distance = clamp(camera.distance, camera.minDistance, camera.maxDistance);
  }, { passive: false });

  resetButton.addEventListener("click", resetControls);
}

function readParams() {
  return {
    particleCount: Number(controls.particleCount.value),
    particleSize: Number(controls.particleSize.value),
    displacementLength: Number(controls.displacementLength.value),
    directionX: Number(controls.directionX.value),
    directionY: Number(controls.directionY.value),
    directionZ: Number(controls.directionZ.value),
    noiseIntensity: Number(controls.noiseIntensity.value),
    glowIntensity: Number(controls.glowIntensity.value),
    trailDensity: Number(controls.trailDensity.value),
    depthStrength: Number(controls.depthStrength.value),
    falloffStrength: Number(controls.falloffStrength.value),
    falloffRadius: Number(controls.falloffRadius.value),
    falloffType: controls.falloffType.value,
  };
}

function syncOutput(element, output) {
  if (!output) {
    return;
  }

  if (element.type === "range") {
    output.textContent = Number(element.value).toFixed(element.step && Number(element.step) < 1 ? 2 : 0);
  } else {
    output.textContent = element.value;
  }
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function loadDefaultImage() {
  const preview = document.createElement("canvas");
  preview.width = 1200;
  preview.height = 800;
  const pctx = preview.getContext("2d");

  const gradient = pctx.createLinearGradient(0, 0, preview.width, preview.height);
  gradient.addColorStop(0, "#ffffff");
  gradient.addColorStop(0.4, "#73d8ff");
  gradient.addColorStop(1, "#ff875f");

  pctx.fillStyle = "#040404";
  pctx.fillRect(0, 0, preview.width, preview.height);
  pctx.fillStyle = gradient;
  pctx.font = "bold 190px Helvetica";
  pctx.textAlign = "center";
  pctx.textBaseline = "middle";
  pctx.fillText("IMAGE", preview.width / 2, preview.height / 2 - 80);
  pctx.font = "54px Helvetica";
  pctx.fillStyle = "rgba(255,255,255,0.95)";
  pctx.fillText("Open the HTML file directly and upload any picture", preview.width / 2, preview.height / 2 + 48);

  state.source = preview;
  buildParticlesFromSource(preview);
  setStatus("Default image ready. Upload your own file anytime.");
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);

    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };

    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Image failed to load."));
    };

    image.src = url;
  });
}

function drawSourceIntoSampler(source) {
  const width = source.videoWidth || source.width;
  const height = source.videoHeight || source.height;
  samplerCanvas.width = width;
  samplerCanvas.height = height;
  samplerCtx.clearRect(0, 0, width, height);
  samplerCtx.drawImage(source, 0, 0, width, height);
  return { width, height };
}

function buildParticlesFromSource(source) {
  const { width, height } = drawSourceIntoSampler(source);
  const pixels = samplerCtx.getImageData(0, 0, width, height).data;
  const aspect = width / Math.max(1, height);
  state.planeHeight = 420;
  state.planeWidth = state.planeHeight * aspect;

  const targetParticles = Math.max(500, Math.floor(params.particleCount));
  const stride = Math.max(1, Math.floor(Math.sqrt((width * height) / targetParticles)));
  const centerX = width * 0.5;
  const centerY = height * 0.5;
  const maxDistance = Math.max(1, Math.hypot(centerX, centerY));
  const threshold = 0.03;
  const particles = [];

  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const pixelX = Math.min(x, width - 1);
      const pixelY = Math.min(y, height - 1);
      const idx = (pixelY * width + pixelX) * 4;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];
      const a = pixels[idx + 3] / 255;
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

      if (a < 0.04 || lum < threshold) {
        continue;
      }

      particles.push({
        sx: pixelX,
        sy: pixelY,
        ox: (pixelX / Math.max(1, width - 1) - 0.5) * state.planeWidth,
        oy: (0.5 - pixelY / Math.max(1, height - 1)) * state.planeHeight,
        oz: 0,
        color: `rgb(${r}, ${g}, ${b})`,
        alpha: a,
        luminance: lum,
        falloff: Math.min(1, Math.hypot(pixelX - centerX, pixelY - centerY) / maxDistance),
        seedA: Math.random() * Math.PI * 2,
        seedB: Math.random() * Math.PI * 2,
        seedC: Math.random() * Math.PI * 2,
      });
    }
  }

  state.particles = particles;
  fitCamera();
}

function fitCamera() {
  const maxPlane = Math.max(state.planeWidth, state.planeHeight);
  camera.distance = clamp(maxPlane * 1.65, 320, 1500);
  camera.yaw = 0;
  camera.pitch = 0;
}

function render(now) {
  requestAnimationFrame(render);

  if (state.needsRebuild && state.source) {
    buildParticlesFromSource(state.source);
    state.needsRebuild = false;
  }

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
  ctx.globalCompositeOperation = params.glowIntensity > 0 ? "lighter" : "source-over";

  const dir = normalize({
    x: params.directionX,
    y: params.directionY,
    z: params.directionZ || 1,
  });

  const tangentRef = Math.abs(dir.y) < 0.95 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  const tangent = normalize(cross(dir, tangentRef));
  const binormal = normalize(cross(dir, tangent));
  const drawList = [];
  const time = (now || 0) * 0.001;

  for (let i = 0; i < state.particles.length; i += 1) {
    const p = state.particles[i];
    const falloffFactor = computeFalloff(p.falloff);
    const movement = params.displacementLength * falloffFactor;
    const depth = (p.luminance - 0.5) * params.depthStrength;
    const n1 = Math.sin(time * 1.8 + p.seedA + i * 0.015);
    const n2 = Math.cos(time * 1.35 + p.seedB + i * 0.011);
    const n3 = Math.sin(time * 2.1 + p.seedC + i * 0.009);
    const noise = params.noiseIntensity * falloffFactor;

    const jitter = {
      x: tangent.x * n1 * noise + binormal.x * n2 * noise + dir.x * n3 * noise * 0.25,
      y: tangent.y * n1 * noise + binormal.y * n2 * noise + dir.y * n3 * noise * 0.25,
      z: tangent.z * n1 * noise + binormal.z * n2 * noise + dir.z * n3 * noise * 0.25,
    };

    const head = {
      x: p.ox + dir.x * movement + jitter.x,
      y: p.oy + dir.y * movement + jitter.y,
      z: p.oz + dir.z * movement + depth + jitter.z,
    };

    const baseTrailSteps = 2 + params.trailDensity * 20;
    const trailSteps = Math.max(
      2,
      Math.min(24, Math.round(baseTrailSteps + falloffFactor * (2 + params.trailDensity * 6) + params.displacementLength / 90)),
    );

    for (let step = 0; step < trailSteps; step += 1) {
      const t = trailSteps === 1 ? 1 : 0.12 + (step / (trailSteps - 1)) * 0.88;
      const shapedT = 1 - Math.pow(1 - t, 1.35);
      const echoSpread = noise * (1 - shapedT) * 0.55;
      const echoPhase = time * 0.9 + p.seedA * 0.7 + step * 0.41 + i * 0.002;
      const echoOffset = {
        x: tangent.x * Math.sin(echoPhase) * echoSpread + binormal.x * Math.cos(echoPhase * 1.3 + p.seedB) * echoSpread,
        y: tangent.y * Math.sin(echoPhase) * echoSpread + binormal.y * Math.cos(echoPhase * 1.3 + p.seedB) * echoSpread,
        z: tangent.z * Math.sin(echoPhase) * echoSpread + binormal.z * Math.cos(echoPhase * 1.3 + p.seedB) * echoSpread,
      };

      const point = {
        x: lerp(p.ox, head.x, shapedT) + echoOffset.x,
        y: lerp(p.oy, head.y, shapedT) + echoOffset.y,
        z: lerp(p.oz, head.z, shapedT) + echoOffset.z,
      };

      const rotated = rotatePoint(point, camera.yaw, camera.pitch);
      const projected = projectPoint(rotated);
      if (!projected.visible) {
        continue;
      }

      const age = 1 - shapedT;
      drawList.push({
        depth: rotated.z,
        color: p.color,
        alpha: p.alpha * (0.08 + shapedT * 0.92) * (0.35 + falloffFactor * 0.85),
        radius: params.particleSize * projected.scale * (0.65 + shapedT * 0.95 + age * 0.35),
        x: projected.x,
        y: projected.y,
        glowBoost: 0.35 + shapedT * 0.65,
      });
    }
  }

  drawList.sort((a, b) => a.depth - b.depth);

  for (let i = 0; i < drawList.length; i += 1) {
    const item = drawList[i];
    const alpha = item.alpha * (1 - Math.min(params.glowIntensity, 1) * 0.18);
    ctx.fillStyle = colorWithAlpha(item.color, alpha);
    ctx.beginPath();
    ctx.arc(item.x, item.y, Math.max(0.35, item.radius), 0, Math.PI * 2);
    ctx.fill();

    if (params.glowIntensity > 0.001) {
      ctx.fillStyle = colorWithAlpha(item.color, item.alpha * params.glowIntensity * 0.16 * item.glowBoost);
      ctx.beginPath();
      ctx.arc(item.x, item.y, Math.max(0.6, item.radius * (1.55 + params.glowIntensity * 0.9)), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.globalCompositeOperation = "source-over";
}

function rotatePoint(point, yaw, pitch) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);

  const x1 = point.x * cy - point.z * sy;
  const z1 = point.x * sy + point.z * cy;
  const y2 = point.y * cp - z1 * sp;
  const z2 = point.y * sp + z1 * cp;

  return { x: x1, y: y2, z: z2 };
}

function projectPoint(point) {
  const cameraZ = point.z + camera.distance;
  if (cameraZ <= 20) {
    return { visible: false, x: 0, y: 0, scale: 0 };
  }

  const scale = camera.focalLength / cameraZ;
  return {
    visible: true,
    x: window.innerWidth * 0.5 + point.x * scale,
    y: window.innerHeight * 0.5 - point.y * scale,
    scale,
  };
}

function computeFalloff(distanceFactor) {
  const radius = Math.max(0.001, params.falloffRadius);
  const scaled = clamp(distanceFactor / radius, 0, 1);
  let value = scaled;

  if (params.falloffType === "smoothstep") {
    value = scaled * scaled * (3 - 2 * scaled);
  } else if (params.falloffType === "exponential") {
    value = (Math.exp(scaled * 3) - 1) / (Math.exp(3) - 1);
  }

  return clamp(value * params.falloffStrength, 0, 1);
}

function savePng() {
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = `particle-frame-${Date.now()}.png`;
  link.click();
  setStatus("Saved PNG snapshot.");
}

function resetControls() {
  Object.entries(DEFAULT_VALUES).forEach(([key, value]) => {
    const element = controls[key];
    if (!element) {
      return;
    }

    element.value = String(value);
    params[key] = element.type === "range" ? Number(element.value) : element.value;
    syncOutput(element, document.querySelector(`[data-for="${element.id}"]`));
  });

  if (state.source) {
    buildParticlesFromSource(state.source);
  } else {
    fitCamera();
  }

  setStatus("Settings reset to defaults.");
}

function normalize(v) {
  const length = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function colorWithAlpha(color, alpha) {
  return color.replace("rgb(", "rgba(").replace(")", `, ${clamp(alpha, 0, 1)})`);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function setStatus(message) {
  statusEl.textContent = message;
}
