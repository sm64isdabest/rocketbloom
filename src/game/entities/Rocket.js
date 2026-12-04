import { getProjectImage } from "../../utils/preloadImages.js";
import { ROCKET } from "../config/gameConfig.js";
import { getRocketCosmeticUrl, HONEY_TRAIL_FRAMES } from "../config/goldConfig.js";

const ROCKET_SOURCE = { x: 292, y: 51, width: 494, height: 965 };
const ROCKET_BODY_SOURCE = { ...ROCKET_SOURCE, height: 740 };
const ROCKET_IMAGE_OFFSET_X = -26;
const FLAME_FRAME_COUNT = 8;
const FLAME_FRAME_DURATION_MS = 80;
const HONEY_FRAME_DURATION_MS = 120;
const ORBITING_BEES = 4;

export function getRocketImageUrl(basePath = import.meta.env?.BASE_URL ?? "/") {
  const normalizedBase = basePath.endsWith("/") ? basePath : `${basePath}/`;
  return `${normalizedBase}assets/rocket.webp`;
}

export function getFlameImageUrl(frameIndex, basePath = import.meta.env?.BASE_URL ?? "/") {
  const normalizedBase = basePath.endsWith("/") ? basePath : `${basePath}/`;
  const filename = `chama_${String(frameIndex + 1).padStart(2, "0")}.webp`;
  return `${normalizedBase}assets/flames/${filename}`;
}

function createFlameImages() {
  if (typeof Image === "undefined") return [];
  return Array.from({ length: FLAME_FRAME_COUNT }, (_, index) => getProjectImage(getFlameImageUrl(index)));
}

function renderBeeOrbit(ctx, image, time, width, height, foreground) {
  if (!image?.complete || !(image.naturalWidth > 0)) return;
  for (let index = 0; index < ORBITING_BEES; index += 1) {
    const angle = time / 375 + index * Math.PI * 2 / ORBITING_BEES;
    const depth = Math.sin(angle);
    if ((depth >= 0) !== foreground) continue;
    const size = width * (.30 + depth * .045);
    const spriteHeight = size * image.naturalHeight / image.naturalWidth;
    const hover = Math.sin(time / 85 + index * 1.7) * 3;
    ctx.save();
    ctx.translate(Math.cos(angle) * width * .77, -height * .10 + depth * height * .25 + hover);
    ctx.scale(depth > 0 ? -1 : 1, 1);
    ctx.drawImage(image, -size / 2, -spriteHeight / 2, size, spriteHeight);
    ctx.restore();
  }
}

export class Rocket {
  constructor({ image, flameImages, cosmetics = [] } = {}) {
    this.width = ROCKET.width;
    this.height = ROCKET.height;
    this.x = 0;
    this.y = 0;
    this.targetX = 0;
    this.targetY = 0;
    this.rotation = 0;
    this.damageFeedbackDurationMs = 0;
    this.damageFeedbackRemainingMs = 0;
    this.image = image ?? getProjectImage(getRocketImageUrl());
    this.flameImages = flameImages ?? createFlameImages();
    this.cosmeticImages = Object.fromEntries(cosmetics.map((id) => [id, getProjectImage(getRocketCosmeticUrl(id))]));
    this.honeyTrailImages = cosmetics.includes("trail")
      ? [this.cosmeticImages.trail, ...HONEY_TRAIL_FRAMES.slice(1).map((id) => getProjectImage(getRocketCosmeticUrl(id)))]
      : [];
  }

  triggerDamageFeedback(durationMs = 900) {
    this.damageFeedbackDurationMs = Math.max(1, durationMs);
    this.damageFeedbackRemainingMs = this.damageFeedbackDurationMs;
  }

  updateDamageFeedback(dt) {
    this.damageFeedbackRemainingMs = Math.max(0, this.damageFeedbackRemainingMs - Math.max(0, dt) * 1000);
  }

  clearDamageFeedback() {
    this.damageFeedbackDurationMs = 0;
    this.damageFeedbackRemainingMs = 0;
  }

  get usesHoneyTrail() {
    return this.honeyTrailImages.length > 0;
  }

  place(viewWidth, viewHeight) {
    this.x = viewWidth / 2 - this.width / 2;
    this.targetX = this.x;
    this.resetAltitude(viewHeight);
  }

  resetAltitude(viewHeight) {
    this.y = Math.max(0, viewHeight - Math.min(ROCKET.bottomOffset, viewHeight * 0.13) - this.height);
    this.targetY = this.y;
  }

  clamp(viewWidth, viewHeight) {
    this.x = Math.max(0, Math.min(viewWidth - this.width, this.x));
    this.targetX = Math.max(0, Math.min(viewWidth - this.width, this.targetX));
    if (viewHeight !== undefined) {
      this.y = Math.max(0, Math.min(viewHeight - this.height, this.y));
      this.targetY = Math.max(0, Math.min(viewHeight - this.height, this.targetY));
    }
  }

  update(dt, verticalFlight = false) {
    const previousX = this.x;
    const delta = this.targetX - this.x;
    const maxStep = ROCKET.horizontalSpeed * dt;
    const easing = 1 - Math.exp(-14 * dt);
    const easedStep = delta * easing;
    if (Math.abs(delta) <= 0.6) {
      this.x = this.targetX;
    } else {
      this.x += Math.max(-maxStep, Math.min(maxStep, easedStep));
    }
    if (verticalFlight) {
      const deltaY = this.targetY - this.y;
      this.y += Math.abs(deltaY) <= 0.6 ? deltaY
        : Math.max(-maxStep, Math.min(maxStep, deltaY * easing));
    }
    const horizontalMovement = this.x - previousX;
    const targetRotation = Math.abs(horizontalMovement) < 0.01 ? 0 : Math.sign(horizontalMovement) * 0.12;
    this.rotation += (targetRotation - this.rotation) * (1 - Math.exp(-12 * dt));
  }

  render(ctx, elapsedMs = 0, reducedMotion = false) {
    const { x, y, width, height } = this;
    const damageStrength = this.damageFeedbackDurationMs > 0
      ? this.damageFeedbackRemainingMs / this.damageFeedbackDurationMs
      : 0;
    const blink = 0.25 + (0.75 * (0.5 + 0.5 * Math.sin(elapsedMs * 0.045)));
    const tintAlpha = damageStrength * blink;
    const shakeStrength = reducedMotion ? 0 : damageStrength;
    const shakeX = Math.sin(elapsedMs * 0.08) * 8 * shakeStrength;
    const shakeY = Math.cos(elapsedMs * 0.11) * 5 * shakeStrength;
    ctx.save();
    ctx.translate(x + width / 2 + shakeX, y + height / 2 + shakeY);
    ctx.rotate(this.rotation);

    const flameFrame = reducedMotion ? 0 : Math.floor(elapsedMs / FLAME_FRAME_DURATION_MS) % FLAME_FRAME_COUNT;
    const { antenna, skin, aura } = this.cosmeticImages;
    const animationTime = reducedMotion ? 0 : elapsedMs;
    const honeyFrame = Math.floor(animationTime / HONEY_FRAME_DURATION_MS) % HONEY_TRAIL_FRAMES.length;
    const honey = this.honeyTrailImages[honeyFrame];
    const flameImage = this.usesHoneyTrail ? honey : this.flameImages[flameFrame];
    if (flameImage?.complete && flameImage.naturalWidth > 0) {
      const bodyHeight = height * ROCKET_BODY_SOURCE.height / ROCKET_SOURCE.height;
      const flameHeight = height * (this.usesHoneyTrail ? 0.59 : 0.48);
      const flameWidth = flameHeight * flameImage.naturalWidth / flameImage.naturalHeight;
      const flameY = -height / 2 + bodyHeight - 3;
      ctx.drawImage(flameImage, -flameWidth / 2, flameY, flameWidth, flameHeight);
    }

    renderBeeOrbit(ctx, aura, animationTime, width, height, false);
    if (this.image?.complete && this.image.naturalWidth > 0) {
      const drawWidth = Math.min(width, height * ROCKET_BODY_SOURCE.width / ROCKET_SOURCE.height);
      const drawHeight = height * ROCKET_BODY_SOURCE.height / ROCKET_SOURCE.height;
      const drawX = (width - drawWidth) / 2 + ROCKET_IMAGE_OFFSET_X;
      const drawRocket = () => {
        if (skin?.complete && skin.naturalWidth > 0) {
          ctx.drawImage(skin, drawX, -height / 2, drawWidth, drawHeight);
        } else {
          ctx.drawImage(this.image, ROCKET_BODY_SOURCE.x, ROCKET_BODY_SOURCE.y, ROCKET_BODY_SOURCE.width, ROCKET_BODY_SOURCE.height,
            drawX, -height / 2, drawWidth, drawHeight);
        }
        if (antenna?.complete && antenna.naturalWidth > 0) {
          const antennaWidth = drawWidth * .58;
          const antennaHeight = antennaWidth * antenna.naturalHeight / antenna.naturalWidth;
          ctx.drawImage(antenna, drawX + (drawWidth - antennaWidth) / 2,
            -height / 2 - antennaHeight * .82, antennaWidth, antennaHeight);
        }
      };
      drawRocket();
      if (tintAlpha > 0) {
        ctx.save();
        ctx.globalAlpha = tintAlpha;
        ctx.filter = "brightness(0) saturate(100%) invert(14%) sepia(100%) saturate(7462%) hue-rotate(358deg) brightness(105%) contrast(114%)";
        drawRocket();
        ctx.restore();
      }
      renderBeeOrbit(ctx, aura, animationTime, width, height, true);
      ctx.restore();
      return;
    }

    ctx.fillStyle = tintAlpha > 0
      ? `rgb(${Math.round(217 + tintAlpha * 38)}, ${Math.round(231 - tintAlpha * 196)}, ${Math.round(242 - tintAlpha * 197)})`
      : "#d9e7f2";
    ctx.beginPath();
    ctx.moveTo(0, -height / 2);
    ctx.lineTo(width / 2.2, height / 3);
    ctx.lineTo(0, height / 2.6);
    ctx.lineTo(-width / 2.2, height / 3);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#3dcc7a";
    ctx.fillRect(-width / 6, -height / 8, width / 3, height / 3.2);

    renderBeeOrbit(ctx, aura, animationTime, width, height, true);
    ctx.restore();
  }
}
