// Cockpit HUD drawn as DOM over the 3D view: compass tape, speed and
// altitude tapes, artificial horizon, objective card, fuel / hull /
// throttle bars, a chart minimap and centre-screen callouts.
// Crisp text at any resolution, and it photographs well in screenshots.
import { WORLD } from './config.js';

const $ = id => document.getElementById(id);

export class Hud {
  constructor() {
    this.els = {
      hud: $('hud'), compass: $('compass-tape'), heading: $('heading-readout'),
      speed: $('speed-readout'), speedTape: $('speed-tape'),
      alt: $('alt-readout'), altTape: $('alt-tape'),
      horizon: $('horizon-ball'), vspeed: $('vspeed-readout'),
      objective: $('objective-label'), objectiveDist: $('objective-dist'),
      objectiveArrow: $('objective-arrow'),
      score: $('score-readout'), combo: $('combo-readout'),
      timer: $('timer-readout'), mission: $('mission-name'),
      fuel: $('fuel-bar'), hull: $('hull-bar'), throttle: $('throttle-bar'),
      fuelPct: $('fuel-pct'), hullPct: $('hull-pct'), throttlePct: $('throttle-pct'),
      callout: $('callout'), warning: $('warning'), minimap: $('minimap'),
      wind: $('wind-readout'),
    };
    this.ctx = this.els.minimap.getContext('2d');
    this._calloutUntil = 0;
  }

  show(visible) { this.els.hud.style.display = visible ? 'block' : 'none'; }

  callout(text, seconds = 2.4) {
    this.els.callout.textContent = text;
    this.els.callout.style.opacity = '1';
    this._calloutUntil = performance.now() + seconds * 1000;
  }

  warn(text) {
    this.els.warning.textContent = text || '';
    this.els.warning.style.opacity = text ? '1' : '0';
  }

  // state: {headingDeg, speedKmh, altM, vspeed, pitch, roll, fuel, hull,
  // throttle, score, combo, timeLeft, missionName, objectiveLabel,
  // objectiveDistM, objectiveBearingDeg, windMs, plane:{x,z}, markers:[]}
  update(s) {
    const e = this.els;
    if (performance.now() > this._calloutUntil) e.callout.style.opacity = '0';
    e.heading.textContent = String(Math.round((s.headingDeg % 360 + 360) % 360)).padStart(3, '0') + '°';
    // Compass tape: 3 px per degree, tape repeats every 360 degrees.
    const px = -((s.headingDeg % 360 + 360) % 360) * 3;
    e.compass.style.transform = `translateX(${px}px)`;
    e.speed.textContent = Math.round(s.speedKmh);
    e.alt.textContent = Math.round(s.altM);
    e.vspeed.textContent = (s.vspeed >= 0 ? '+' : '') + s.vspeed.toFixed(1) + ' m/s';
    e.speedTape.style.transform = `translateY(${Math.min(150, s.speedKmh * 0.42)}px)`;
    e.altTape.style.transform = `translateY(${Math.min(150, s.altM * 0.16)}px)`;
    // Artificial horizon: roll the ball, shift it with pitch.
    e.horizon.style.transform =
      `rotate(${-s.roll * 57.3}deg) translateY(${s.pitch * 90}px)`;
    e.objective.textContent = s.objectiveLabel;
    e.objectiveDist.textContent = s.objectiveDistM == null ? ''
      : s.objectiveDistM >= 1000
        ? (s.objectiveDistM / 1000).toFixed(2) + ' km'
        : Math.round(s.objectiveDistM) + ' m';
    if (s.objectiveBearingDeg != null) {
      let rel = ((s.objectiveBearingDeg - s.headingDeg) % 360 + 540) % 360 - 180;
      e.objectiveArrow.style.transform = `rotate(${rel}deg)`;
      e.objectiveArrow.style.opacity = '1';
    } else e.objectiveArrow.style.opacity = '0.25';
    e.score.textContent = s.score.toLocaleString('en-US');
    e.combo.textContent = s.combo > 1 ? '×' + s.combo + ' combo' : '';
    const t = Math.max(0, Math.ceil(s.timeLeft));
    e.timer.textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    e.timer.style.color = s.timeLeft < 30 ? '#ff7a6b' : '';
    e.mission.textContent = s.missionName;
    e.wind.textContent = s.windMs > 0.5 ? 'wind ' + s.windMs.toFixed(0) + ' m/s' : 'calm air';
    const bar = (el, pct, v) => {
      el.style.width = Math.max(0, Math.min(100, v)) + '%';
      el.style.background = v < 22 ? '#ff5a4d' : v < 45 ? '#ffc94d' : '';
      pct.textContent = Math.round(Math.max(0, v)) + '%';
    };
    bar(e.fuel, e.fuelPct, s.fuel);
    bar(e.hull, e.hullPct, s.hull);
    e.throttle.style.width = Math.round(s.throttle * 100) + '%';
    e.throttlePct.textContent = Math.round(s.throttle * 100) + '%';
    this.drawMinimap(s);
  }

  drawMinimap(s) {
    const c = this.ctx, W = 168, H = 168, scale = W / 2600;
    const toMap = (x, z) => [W / 2 + x * scale, H / 2 + z * scale];
    c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(10, 34, 52, 0.82)';
    c.fillRect(0, 0, W, H);
    // Coast blobs: frozen lake, village, canyon hint.
    c.fillStyle = 'rgba(140, 200, 225, 0.5)';
    let [lx, ly] = toMap(-700, 250);
    c.beginPath(); c.ellipse(lx, ly, 52, 40, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(230, 240, 246, 0.28)';
    c.beginPath(); c.ellipse(W / 2, H * 0.16, 120, 34, 0, 0, Math.PI * 2); c.fill();
    // Runway.
    const [rx, ry] = toMap(WORLD.runway.x, WORLD.runway.z);
    c.fillStyle = '#ffd98a';
    c.fillRect(rx - 2, ry - 15, 4, 30);
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.font = '8px system-ui'; c.fillText('PORT SABLE', rx + 5, ry + 3);
    // Objective markers.
    for (const m of s.markers || []) {
      const [mx, my] = toMap(m.x, m.z);
      c.fillStyle = m.active ? '#53ffd8' : 'rgba(255, 201, 77, 0.75)';
      c.beginPath(); c.arc(mx, my, m.active ? 4.4 : 3, 0, Math.PI * 2); c.fill();
      if (m.active) {
        c.strokeStyle = 'rgba(83,255,216,0.7)';
        c.beginPath(); c.arc(mx, my, 8 + 2 * Math.sin(performance.now() / 240), 0, Math.PI * 2); c.stroke();
      }
    }
    // The aircraft, as a heading wedge.
    const [px, py] = toMap(s.plane.x, s.plane.z);
    c.save();
    c.translate(px, py);
    c.rotate(s.headingDeg * Math.PI / 180);
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(0, -7); c.lineTo(4.6, 5); c.lineTo(0, 2.6); c.lineTo(-4.6, 5);
    c.closePath(); c.fill();
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.strokeRect(0.5, 0.5, W - 1, H - 1);
    c.fillStyle = 'rgba(255,255,255,0.8)';
    c.font = 'bold 9px system-ui'; c.fillText('N', W / 2 - 3, 11);
  }
}
