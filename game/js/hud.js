// Asta Circuit Rush — heads-up display and race screens.
// The HUD is DOM, not canvas, so the lap counter, speed and position stay
// crisp at any size and read clearly in a screenshot. Screens (title,
// countdown, results) are DOM overlays the game shows and hides.

import { SPEED_SCALE, RACE_LAPS, GAME_NAME, GAME_TAGLINE } from './config.js';

const ORDINALS = ['1st', '2nd', '3rd', '4th'];

export function fmtTime(seconds) {
  if (!seconds || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export class Hud {
  constructor(root) {
    this.root = root;
    this.el = {};
    for (const id of [
      'lap', 'position', 'speed', 'raceTime', 'bestLap', 'lastLap',
      'message', 'countdown', 'titleScreen', 'resultsScreen', 'resultsBody',
      'muteBtn', 'startBtn', 'againBtn', 'titleBtn', 'minimap',
    ]) {
      this.el[id] = root.querySelector(`#${id}`);
    }
    this._lastMessage = '';
    this._messageUntil = 0;
  }

  // Called every frame while racing.
  update(player, cars, raceTime) {
    this.el.lap.textContent = `LAP ${Math.min(player.lap, RACE_LAPS)}/${RACE_LAPS}`;
    const pos = ORDINALS[player.position - 1] || `${player.position}th`;
    this.el.position.textContent = pos;
    this.el.position.className = `pos pos-${player.position}`;
    this.el.speed.textContent = String(Math.round(Math.abs(player.speed) * SPEED_SCALE));
    this.el.raceTime.textContent = fmtTime(raceTime);
    this.el.bestLap.textContent = `BEST ${fmtTime(player.bestLapTime)}`;
    this.el.lastLap.textContent = `LAST ${fmtTime(player.lastLapTime)}`;
  }

  showMessage(text, seconds = 2.2) {
    this.el.message.textContent = text;
    this.el.message.classList.add('show');
    this._lastMessage = text;
    this._messageUntil = performance.now() + seconds * 1000;
  }

  tick(now) {
    if (this._lastMessage && now > this._messageUntil) {
      this.el.message.classList.remove('show');
      this._lastMessage = '';
    }
  }

  showCountdown(n) {
    const el = this.el.countdown;
    if (n === 0) {
      el.textContent = 'GO!';
      el.classList.add('go');
    } else {
      el.textContent = String(n);
      el.classList.remove('go');
    }
    el.classList.add('show');
  }

  hideCountdown() {
    this.el.countdown.classList.remove('show');
  }

  showTitle() {
    this.el.titleScreen.classList.remove('hidden');
    this.el.resultsScreen.classList.add('hidden');
  }

  hideTitle() {
    this.el.titleScreen.classList.add('hidden');
  }

  showResults(cars, player) {
    const rows = [...cars]
      .sort((a, b) => (a.finishTime || Infinity) - (b.finishTime || Infinity))
      .map((car, i) => {
        const time = car.finished ? fmtTime(car.finishTime) : 'DNF';
        const best = fmtTime(car.bestLapTime);
        const you = car === player ? ' <span class="you">YOU</span>' : '';
        return `<tr class="${car === player ? 'you-row' : ''}">
          <td>${ORDINALS[i] || `${i + 1}th`}</td>
          <td><span class="dot" style="background:${car.driver.color}"></span>${car.driver.name}${you}</td>
          <td>${time}</td><td>${best}</td></tr>`;
      })
      .join('');
    const head = player.position === 1
      ? '🏆 YOU WIN THE RACE!'
      : `Race over — you finished ${ORDINALS[player.position - 1]}.`;
    this.el.resultsBody.innerHTML = `
      <h2>${head}</h2>
      <p class="sub">${GAME_NAME} · ${RACE_LAPS} laps · best lap ${fmtTime(player.bestLapTime)}</p>
      <table><thead><tr><th>Pos</th><th>Driver</th><th>Time</th><th>Best lap</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <p class="hint">Press <b>Enter</b> or tap Race again for a rematch.</p>`;
    this.el.resultsScreen.classList.remove('hidden');
  }

  hideResults() {
    this.el.resultsScreen.classList.add('hidden');
  }

  setMuted(muted) {
    this.el.muteBtn.textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
  }
}
