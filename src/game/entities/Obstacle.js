import { getProjectImage } from "../../utils/preloadImages.js";
import { OBSTACLE_SPRITES } from "../data/obstacles.js";

const APP_BASE = import.meta.env?.BASE_URL ?? "/";
function getSprite(obstacleId) {
  const filename = OBSTACLE_SPRITES[obstacleId];
  return filename ? getProjectImage(APP_BASE + "assets/obstacles/" + filename) : null;
}

export class Obstacle {
  constructor({ id, x, y, width, height, speed = 130, color = "#b98562", hitbox, movement, viewWidth = Infinity }) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.speed = speed;
    this.movement = movement ?? { type: "straight" };
    this.viewWidth = viewWidth;
    this.originX = x;
    this.color = color;
    this.hitbox = hitbox ?? { x: 0.08, y: 0.08, width: 0.84, height: 0.84 };
    this.alive = true;
    this.shatterRemaining = 0;
    this.image = getSprite(id);
    this.animationTime = 0;
  }

  get isDamaging() { return this.alive && this.shatterRemaining <= 0; }

  get collisionBox() {
    const box = this.hitbox;
    return {
      x: this.x + this.width * box.x,
      y: this.y + this.height * box.y,
      width: this.width * box.width,
      height: this.height * box.height,
    };
  }

  get iceBounds() {
    const size = Math.max(this.width, this.height) * 1.36;
    return {
      x: this.x + (this.width - size) / 2,
      y: this.y + (this.height - size) / 2,
      width: size,
      height: size,
    };
  }

  update(dt) {
    this.y += this.speed * dt;
    this.animationTime += dt;
    const { type, amplitude = 0, frequency = 1, phase = 0, direction = 1 } = this.movement;
    if (type === "diagonal") {
      this.x += direction * this.speed * 0.3 * dt;
      if (this.x < 0 || this.x + this.width > this.viewWidth) {
        this.x = Math.max(0, Math.min(this.viewWidth - this.width, this.x));
        this.movement.direction *= -1;
      }
    } else if (type === "zigzag" || type === "curve") {
      const wave = Math.sin(this.animationTime * frequency + phase);
      const displacement = type === "zigzag" ? wave * amplitude : (wave + this.animationTime * 0.12) * amplitude * 0.5;
      this.x = Math.max(0, Math.min(this.viewWidth - this.width, this.originX + displacement));
    } else if (type === "drift") {
      this.x += direction * this.speed * 0.13 * dt;
      if (this.x < 0 || this.x + this.width > this.viewWidth) {
        this.x = Math.max(0, Math.min(this.viewWidth - this.width, this.x));
        this.movement.direction *= -1;
      }
    }
  }

  render(ctx, frozen = false) {
    const angleAmplitude = this.id === "plane" ? 0.14 : this.id === "helicopter" ? 0.11 : this.id === "balloon" ? 0.085 : 0.1;
    const phase = this.animationTime * (this.id === "balloon" ? 1.4 : 2.2);
    const angle = Math.sin(phase) * angleAmplitude;
    const bob = Math.sin(phase * 0.7) * 4.5;
    const iced = frozen || this.shatterRemaining > 0;

    ctx.save();
    ctx.translate(this.x + this.width / 2, this.y + this.height / 2 + (iced ? 0 : bob));
    if (!iced) ctx.rotate(angle);
    ctx.translate(-this.width / 2, -this.height / 2);

    if (this.image?.complete && this.image.naturalWidth > 0) {
      ctx.drawImage(this.image, 0, 0, this.width, this.height);
      if (iced) this.renderIce(ctx);
      ctx.restore();
      return;
    }

    ctx.fillStyle = this.color;
    ctx.strokeStyle = "rgba(10, 23, 35, .62)";
    ctx.lineWidth = 2;
    if (this.id === "plane") {
      const w = this.width; const h = this.height;
      ctx.beginPath(); ctx.moveTo(0, h * .42); ctx.lineTo(w * .39, h * .36); ctx.lineTo(w * .53, 0);
      ctx.lineTo(w * .65, h * .03); ctx.lineTo(w * .6, h * .37); ctx.lineTo(w, h * .48);
      ctx.lineTo(w * .98, h * .61); ctx.lineTo(w * .59, h * .57); ctx.lineTo(w * .54, h);
      ctx.lineTo(w * .42, h * .96); ctx.lineTo(w * .39, h * .57); ctx.lineTo(0, h * .56); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (this.id === "helicopter") {
      ctx.fillRect(this.width * .2, this.height * .38, this.width * .52, this.height * .34);
      ctx.beginPath(); ctx.ellipse(this.width * .7, this.height * .48, this.width * .13, this.height * .12, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillRect(this.width * .68, this.height * .47, this.width * .27, this.height * .05);
      ctx.fillRect(this.width * .44, this.height * .14, this.width * .06, this.height * .25);
      ctx.fillRect(this.width * .25, this.height * .12, this.width * .45, this.height * .06);
      ctx.fillRect(this.width * .28, this.height * .72, this.width * .06, this.height * .12);
      ctx.fillRect(this.width * .65, this.height * .72, this.width * .06, this.height * .12);
    } else if (this.id === "balloon") {
      ctx.beginPath(); ctx.ellipse(this.width / 2, this.height * .34, this.width * .43, this.height * .32, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(this.width * .4, this.height * .62); ctx.lineTo(this.width * .5, this.height * .75); ctx.lineTo(this.width * .6, this.height * .62); ctx.stroke();
      ctx.strokeRect(this.width * .39, this.height * .75, this.width * .22, this.height * .18);
    } else if (this.id === "asteroid") {
      ctx.beginPath(); ctx.moveTo(this.width * .22, 0); ctx.lineTo(this.width * .8, this.height * .08);
      ctx.lineTo(this.width, this.height * .42); ctx.lineTo(this.width * .78, this.height * .92);
      ctx.lineTo(this.width * .36, this.height); ctx.lineTo(0, this.height * .68); ctx.lineTo(this.width * .08, this.height * .25); ctx.closePath();
      ctx.fill(); ctx.stroke(); ctx.fillStyle = "rgba(54, 36, 32, .3)";
      ctx.beginPath(); ctx.arc(this.width * .35, this.height * .4, this.width * .1, 0, Math.PI * 2); ctx.fill();
    } else if (this.id === "comet") {
      ctx.globalAlpha = .5; ctx.beginPath(); ctx.moveTo(0, this.height * .22); ctx.lineTo(this.width * .58, this.height * .35);
      ctx.lineTo(this.width * .58, this.height * .65); ctx.lineTo(0, this.height * .82); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.arc(this.width * .73, this.height / 2, this.height * .38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(this.width / 2, 0); ctx.lineTo(this.width, this.height * .65);
      ctx.lineTo(this.width / 2, this.height); ctx.lineTo(0, this.height * .65); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.beginPath(); ctx.moveTo(this.width / 2, 3); ctx.lineTo(this.width / 2, this.height * .78); ctx.stroke();
    }
    if (iced) this.renderIce(ctx);
    ctx.restore();
  }

  renderIce(ctx) {
    const bounds = this.iceBounds;
    const size = bounds.width;
    const x = bounds.x - this.x;
    const y = bounds.y - this.y;
    const ice = getProjectImage(APP_BASE + "assets/powerups/ice-cube.webp");
    if (ice?.complete && ice.naturalWidth > 0) {
      ctx.drawImage(ice, x, y, size, size);
    } else {
      ctx.fillStyle = "#9cf0ff42";
      ctx.strokeStyle = "#a8edff";
      ctx.fillRect(x, y, size, size);
      ctx.strokeRect(x, y, size, size);
    }
    if (!this.shatterRemaining) return;
    ctx.strokeStyle = "#e9fdff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + size * .2, y + size * .1);
    ctx.lineTo(x + size * .53, y + size * .45);
    ctx.lineTo(x + size * .43, y + size * .64);
    ctx.lineTo(x + size * .66, y + size * .9);
    ctx.moveTo(x + size * .53, y + size * .45);
    ctx.lineTo(x + size * .88, y + size * .33);
    ctx.moveTo(x + size * .43, y + size * .64);
    ctx.lineTo(x + size * .09, y + size * .72);
    ctx.stroke();
  }
}
