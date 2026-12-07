(() => {
  const STORAGE_KEY = "barber_raffle_v1";
  const MAX_HISTORY = 500;

  const DEFAULT_STATE = {
    shopName: "SEVERO'S",
    promoTitle: "Gire a Roleta e Concorra a Prêmios!",
    promoSubtitle: "Benefício exclusivo da promoção • Concorra na hora a cortes, barba, produtos e muito mais.",
    winChancePercent: 10,
    requireCustomerName: false,
    soundEnabled: true,
    pinCode: "1234",
    requireSpinCode: false,
    spinCode: "1234",
    prizes: [
      { id: "p1", emoji: "✂️", name: "Corte Grátis", weight: 15, stock: null },
      { id: "p2", emoji: "🪒", name: "Barba Grátis", weight: 20, stock: null },
      { id: "p3", emoji: "💈", name: "Pomada Modeladora", weight: 25, stock: null },
      { id: "p4", emoji: "🍺", name: "Cerveja / Refrigerante", weight: 40, stock: null }
    ],
    history: []
  };

  const LOSE_SLICE_LABELS = [
    "Não foi dessa vez",
    "Quase lá!",
    "Tente na próxima",
    "Sem prêmio",
    "Na próxima vai!",
    "Boa sorte depois!"
  ];

  let state = loadState();
  let activeScreen = "client"; // "client" | "admin"
  let isSpinning = false;
  let spinAuthorized = false;
  let currentRotation = 0; // radians
  let wheelSlices = [];
  let audioCtx = null;
  let draftPrizes = [];
  let saveStatusTimer = null;

  const el = {
    // Topbar & Views
    brandBadge: document.getElementById("brandBadge"),
    shopNameDisplay: document.getElementById("shopNameDisplay"),
    screenModeLabel: document.getElementById("screenModeLabel"),
    chanceBadge: document.getElementById("chanceBadge"),
    clientTopbarActions: document.getElementById("clientTopbarActions"),
    adminTopbarActions: document.getElementById("adminTopbarActions"),
    soundToggleBtn: document.getElementById("soundToggleBtn"),
    soundIcon: document.getElementById("soundIcon"),
    authorizeAndGoClientBtn: document.getElementById("authorizeAndGoClientBtn"),
    backToClientBtn: document.getElementById("backToClientBtn"),
    clientView: document.getElementById("clientView"),
    adminView: document.getElementById("adminView"),

    // Client View
    promoTitleDisplay: document.getElementById("promoTitleDisplay"),
    promoSubtitleDisplay: document.getElementById("promoSubtitleDisplay"),
    customerNameInput: document.getElementById("customerNameInput"),
    wheelCanvas: document.getElementById("wheelCanvas"),
    spinCenterBtn: document.getElementById("spinCenterBtn"),
    spinAuthBadge: document.getElementById("spinAuthBadge"),
    spinBtn: document.getElementById("spinBtn"),
    statusHint: document.getElementById("statusHint"),
    totalChancePill: document.getElementById("totalChancePill"),
    footnoteChance: document.getElementById("footnoteChance"),
    prizesDisplayList: document.getElementById("prizesDisplayList"),
    confettiCanvas: document.getElementById("confettiCanvas"),

    // Admin View: Stats & Sim
    adminSpinCodeStatus: document.getElementById("adminSpinCodeStatus"),
    statTotalSpins: document.getElementById("statTotalSpins"),
    statTotalWins: document.getElementById("statTotalWins"),
    statWinRate: document.getElementById("statWinRate"),
    simTargetPct: document.getElementById("simTargetPct"),
    runSimulationBtn: document.getElementById("runSimulationBtn"),
    simulationResult: document.getElementById("simulationResult"),

    // Admin View: Config
    shopNameInput: document.getElementById("shopNameInput"),
    winChanceInput: document.getElementById("winChanceInput"),
    promoTitleInput: document.getElementById("promoTitleInput"),
    promoSubtitleInput: document.getElementById("promoSubtitleInput"),
    requireNameCheckbox: document.getElementById("requireNameCheckbox"),
    requireSpinCodeCheckbox: document.getElementById("requireSpinCodeCheckbox"),
    spinCodeConfigRow: document.getElementById("spinCodeConfigRow"),
    spinCodeInput: document.getElementById("spinCodeInput"),
    pinCodeInput: document.getElementById("pinCodeInput"),
    toggleAdminPwdBtn: document.getElementById("toggleAdminPwdBtn"),
    resetDefaultsBtn: document.getElementById("resetDefaultsBtn"),
    adminSaveStatus: document.getElementById("adminSaveStatus"),
    saveSettingsBtn: document.getElementById("saveSettingsBtn"),
    addPrizeBtn: document.getElementById("addPrizeBtn"),
    prizesEditorList: document.getElementById("prizesEditorList"),

    // Admin View: History
    historySummaryText: document.getElementById("historySummaryText"),
    historySearchInput: document.getElementById("historySearchInput"),
    historyFilterSelect: document.getElementById("historyFilterSelect"),
    exportCsvBtn: document.getElementById("exportCsvBtn"),
    clearHistoryBtn: document.getElementById("clearHistoryBtn"),
    historyTableBody: document.getElementById("historyTableBody"),

    // Modals
    resultModal: document.getElementById("resultModal"),
    resultEmoji: document.getElementById("resultEmoji"),
    resultTitle: document.getElementById("resultTitle"),
    resultMessage: document.getElementById("resultMessage"),
    resultCustomerTag: document.getElementById("resultCustomerTag"),
    closeResultBtn: document.getElementById("closeResultBtn"),

    spinCodeModal: document.getElementById("spinCodeModal"),
    closeSpinCodeBtn: document.getElementById("closeSpinCodeBtn"),
    spinAuthInput: document.getElementById("spinAuthInput"),
    spinAuthError: document.getElementById("spinAuthError"),
    unlockOnlyBtn: document.getElementById("unlockOnlyBtn"),
    unlockAndSpinBtn: document.getElementById("unlockAndSpinBtn"),

    pinModal: document.getElementById("pinModal"),
    closePinBtn: document.getElementById("closePinBtn"),
    pinInput: document.getElementById("pinInput"),
    pinError: document.getElementById("pinError"),
    confirmPinBtn: document.getElementById("confirmPinBtn")
  };

  function cloneDefault() {
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return cloneDefault();
      const parsed = JSON.parse(raw);
      const merged = {
        ...cloneDefault(),
        ...parsed,
        prizes: Array.isArray(parsed.prizes) && parsed.prizes.length > 0
          ? parsed.prizes
          : cloneDefault().prizes,
        history: Array.isArray(parsed.history) ? parsed.history : []
      };
      if (!merged.shopName || merged.shopName === "Barbearia Clássica") {
        merged.shopName = DEFAULT_STATE.shopName;
      }
      if (!merged.pinCode || !String(merged.pinCode).trim()) {
        merged.pinCode = DEFAULT_STATE.pinCode;
      }
      return merged;
    } catch {
      return cloneDefault();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn("Não foi possível salvar no localStorage:", err);
    }
  }

  function secureRandom() {
    if (window.crypto && window.crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      window.crypto.getRandomValues(arr);
      return arr[0] / 4294967296;
    }
    return Math.random();
  }

  function clamp(num, min, max) {
    return Math.min(max, Math.max(min, num));
  }

  function getAvailablePrizes(prizesList = state.prizes) {
    return prizesList.filter(
      (p) => Number(p.weight) > 0 && (p.stock === null || p.stock === "" || Number(p.stock) > 0)
    );
  }

  /**
   * Core probability draw:
   * 1. Checks winChancePercent (default 10%) using unbiased uniform RNG.
   * 2. If inside winning interval, selects one prize proportionally to its weight.
   */
  function drawOutcome(sourceState = state, mutateStock = true) {
    const available = getAvailablePrizes(sourceState.prizes);
    const chance = available.length > 0 ? clamp(Number(sourceState.winChancePercent) || 0, 0, 100) / 100 : 0;

    if (chance <= 0 || available.length === 0) {
      return { won: false, prize: null };
    }

    const roll = secureRandom();
    if (roll >= chance) {
      return { won: false, prize: null };
    }

    const totalWeight = available.reduce((sum, p) => sum + Number(p.weight), 0);
    let target = secureRandom() * totalWeight;
    let chosen = available[available.length - 1];

    for (const prize of available) {
      target -= Number(prize.weight);
      if (target <= 0) {
        chosen = prize;
        break;
      }
    }

    if (mutateStock && chosen.stock !== null && chosen.stock !== "") {
      chosen.stock = Math.max(0, Number(chosen.stock) - 1);
    }

    return { won: true, prize: { ...chosen } };
  }

  function buildWheelSlices() {
    const available = getAvailablePrizes();
    const chance = available.length > 0 ? clamp(Math.round(Number(state.winChancePercent) || 0), 0, 100) : 0;

    let totalSlices = 10;
    let winSlicesCount = 0;

    if (chance === 0) {
      totalSlices = 10;
      winSlicesCount = 0;
    } else if (chance === 100) {
      totalSlices = 10;
      winSlicesCount = 10;
    } else if (chance % 10 === 0) {
      totalSlices = 10;
      winSlicesCount = chance / 10;
    } else if (chance % 5 === 0) {
      totalSlices = 20;
      winSlicesCount = chance / 5;
    } else {
      totalSlices = 10;
      winSlicesCount = Math.max(1, Math.round(chance / 10));
    }

    const winLabel = available.length === 1
      ? `${available[0].emoji || "🎁"} ${available[0].name}`
      : "★ PRÊMIO!";

    const winIndices = new Set();
    if (winSlicesCount > 0) {
      for (let k = 0; k < winSlicesCount; k++) {
        const idx = Math.floor((k * totalSlices) / winSlicesCount);
        winIndices.add(idx);
      }
    }

    const slices = [];
    let loseCounter = 0;
    for (let i = 0; i < totalSlices; i++) {
      if (winIndices.has(i)) {
        slices.push({ isWin: true, label: winLabel });
      } else {
        slices.push({
          isWin: false,
          label: LOSE_SLICE_LABELS[loseCounter % LOSE_SLICE_LABELS.length]
        });
        loseCounter++;
      }
    }
    return slices;
  }

  function drawWheel() {
    const canvas = el.wheelCanvas;
    const ctx = canvas.getContext("2d");
    const size = canvas.width;
    const cx = size / 2;
    const cy = size / 2;
    const radius = size / 2 - 8;

    ctx.clearRect(0, 0, size, size);

    const n = wheelSlices.length;
    const sliceAngle = (2 * Math.PI) / n;

    wheelSlices.forEach((slice, i) => {
      const startAngle = currentRotation + i * sliceAngle;
      const endAngle = startAngle + sliceAngle;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, startAngle, endAngle);
      ctx.closePath();

      if (slice.isWin) {
        const grad = ctx.createRadialGradient(cx, cy, 20, cx, cy, radius);
        grad.addColorStop(0, "#2f3642");
        grad.addColorStop(0.65, "#1e232a");
        grad.addColorStop(1, "#14181d");
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = i % 2 === 0 ? "#faf9f6" : "#eae8e1";
      }
      ctx.fill();

      ctx.lineWidth = slice.isWin ? 2.5 : 1.5;
      ctx.strokeStyle = slice.isWin ? "#c8b087" : "rgba(30, 35, 42, 0.14)";
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(startAngle + sliceAngle / 2);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";

      const fontSize = n > 12 ? 12 : 14;
      ctx.font = slice.isWin
        ? `700 ${fontSize + 2}px Montserrat, sans-serif`
        : `600 ${fontSize}px Montserrat, sans-serif`;
      ctx.fillStyle = slice.isWin ? "#f7f3e8" : "#1e232a";

      const text = slice.label.length > 18 ? slice.label.slice(0, 17) + "…" : slice.label;
      ctx.fillText(text, radius - 22, 0);
      ctx.restore();
    });

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#1e232a";
    ctx.stroke();
  }

  function ensureAudio() {
    if (!state.soundEnabled) return null;
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) audioCtx = new AudioCtx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTick() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(750, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(240, ctx.currentTime + 0.035);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.04);
  }

  function playWinSound() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + idx * 0.09;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  }

  function playLoseSound() {
    const ctx = ensureAudio();
    if (!ctx) return;
    [330, 260].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + idx * 0.14;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.09, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  function pickTargetSliceIndex(won) {
    const matching = [];
    wheelSlices.forEach((s, idx) => {
      if (s.isWin === won) matching.push(idx);
    });
    if (matching.length === 0) return 0;
    const pick = Math.floor(secureRandom() * matching.length);
    return matching[pick];
  }

  function spinWheel() {
    if (isSpinning || activeScreen !== "client") return;

    const customerName = el.customerNameInput.value.trim();
    if (state.requireCustomerName && !customerName) {
      el.statusHint.textContent = "⚠️ Digite seu nome antes de girar a roleta.";
      el.customerNameInput.focus();
      return;
    }

    const available = getAvailablePrizes();
    if (available.length === 0 && Number(state.winChancePercent) > 0) {
      el.statusHint.textContent = "⚠️ Os prêmios desta promoção acabaram. Fale com a equipe!";
      return;
    }

    if (state.requireSpinCode && !spinAuthorized) {
      openSpinAuthModal();
      return;
    }

    // Consume single-spin authorization immediately
    spinAuthorized = false;
    renderSpinAuthBadge();

    ensureAudio();
    isSpinning = true;
    el.spinBtn.disabled = true;
    el.spinCenterBtn.disabled = true;
    el.statusHint.textContent = "Girando a roleta... boa sorte!";

    const outcome = drawOutcome(state, true);
    const targetIdx = pickTargetSliceIndex(outcome.won);

    const n = wheelSlices.length;
    const sliceAngle = (2 * Math.PI) / n;
    const pointerAngle = -Math.PI / 2;

    const jitter = (secureRandom() - 0.5) * sliceAngle * 0.62;
    const targetMod = pointerAngle - (targetIdx + 0.5) * sliceAngle + jitter;

    const currentMod = ((currentRotation % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const desiredMod = ((targetMod % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    let deltaMod = desiredMod - currentMod;
    if (deltaMod <= 0) deltaMod += 2 * Math.PI;

    const extraSpins = (6 + Math.floor(secureRandom() * 3)) * 2 * Math.PI;
    const startRotation = currentRotation;
    const totalDelta = extraSpins + deltaMod;
    const duration = 4300;
    const startTime = performance.now();

    let lastSliceTracker = Math.floor((pointerAngle - startRotation) / sliceAngle);

    function frame(now) {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      currentRotation = startRotation + totalDelta * eased;

      const currentSliceTracker = Math.floor((pointerAngle - currentRotation) / sliceAngle);
      if (currentSliceTracker !== lastSliceTracker) {
        lastSliceTracker = currentSliceTracker;
        playTick();
      }

      drawWheel();

      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        finishSpin(outcome, customerName);
      }
    }

    requestAnimationFrame(frame);
  }

  function finishSpin(outcome, customerName) {
    isSpinning = false;
    el.spinBtn.disabled = false;
    el.spinCenterBtn.disabled = false;

    const entry = {
      id: `${Date.now()}-${Math.floor(secureRandom() * 10000)}`,
      timestamp: new Date().toISOString(),
      customer: customerName || "Cliente",
      won: outcome.won,
      prizeName: outcome.won ? outcome.prize.name : null,
      emoji: outcome.won ? (outcome.prize.emoji || "🎁") : null
    };

    state.history.unshift(entry);
    if (state.history.length > MAX_HISTORY) {
      state.history = state.history.slice(0, MAX_HISTORY);
    }

    saveState();
    el.customerNameInput.value = "";
    renderAll();

    if (outcome.won) {
      playWinSound();
      launchConfetti();
      el.resultEmoji.textContent = outcome.prize.emoji || "🏆";
      el.resultTitle.textContent = "PARABÉNS! BÔNUS PREMIADO!";
      el.resultMessage.textContent = `Você ganhou: ${outcome.prize.name}! Mostre esta tela no balcão.`;
      el.statusHint.textContent = `🎉 ${entry.customer} ganhou: ${outcome.prize.name}!`;
    } else {
      playLoseSound();
      el.resultEmoji.textContent = "✂️";
      el.resultTitle.textContent = "Não foi dessa vez!";
      el.resultMessage.textContent = "Obrigado por participar da nossa promoção! Boa sorte na próxima visita.";
      el.statusHint.textContent = "Toque em girar para testar sua sorte na promoção!";
    }

    if (customerName) {
      el.resultCustomerTag.textContent = `Cliente: ${customerName}`;
      el.resultCustomerTag.classList.remove("hidden");
    } else {
      el.resultCustomerTag.classList.add("hidden");
    }

    el.resultModal.classList.remove("hidden");
  }

  function launchConfetti() {
    const canvas = el.confettiCanvas;
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ["#1e232a", "#4b5563", "#c8b087", "#e6decb", "#ffffff"];
    const particles = Array.from({ length: 120 }, () => ({
      x: canvas.width / 2 + (Math.random() - 0.5) * 180,
      y: canvas.height / 2 - 40,
      vx: (Math.random() - 0.5) * 14,
      vy: (Math.random() - 0.85) * 16,
      size: 6 + Math.random() * 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.25,
      alpha: 1
    }));

    function step() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.35;
        p.rot += p.vRot;
        p.alpha -= 0.011;
        if (p.alpha > 0 && p.y < canvas.height + 40) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
          ctx.restore();
        }
      }

      if (alive) {
        requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }

    requestAnimationFrame(step);
  }

  function formatTime(iso) {
    try {
      return new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return iso;
    }
  }

  // ==================== SCREEN ROUTING & MANDATORY PASSWORD ====================
  function showClientScreen() {
    activeScreen = "client";
    el.clientView.classList.remove("hidden");
    el.adminView.classList.add("hidden");
    el.clientTopbarActions.classList.remove("hidden");
    el.adminTopbarActions.classList.add("hidden");
    el.screenModeLabel.textContent = "Bônus da Promoção";
    if (window.location.hash === "#admin") {
      window.location.hash = "cliente";
    }
    renderAll();
  }

  function showAdminScreen() {
    if (isSpinning) return;
    activeScreen = "admin";
    el.clientView.classList.add("hidden");
    el.adminView.classList.remove("hidden");
    el.clientTopbarActions.classList.add("hidden");
    el.adminTopbarActions.classList.remove("hidden");
    el.screenModeLabel.textContent = "Painel do Administrador";
    if (window.location.hash !== "#admin") {
      window.location.hash = "admin";
    }
    populateAdminForm();
    renderAdminStatsAndHistory();
  }

  function requestOpenAdmin() {
    if (isSpinning) return;
    el.pinInput.value = "";
    el.pinError.classList.add("hidden");
    el.pinModal.classList.remove("hidden");
    el.pinInput.focus();
  }

  function confirmPin() {
    const expected = (state.pinCode || DEFAULT_STATE.pinCode).trim();
    if (el.pinInput.value.trim() === expected) {
      el.pinModal.classList.add("hidden");
      showAdminScreen();
    } else {
      el.pinError.classList.remove("hidden");
      el.pinInput.select();
    }
  }

  // ==================== CLIENT RENDERING ====================
  function renderClientPrizesList() {
    const available = getAvailablePrizes();
    const totalWeight = available.reduce((s, p) => s + Number(p.weight), 0);
    const overallChance = clamp(Number(state.winChancePercent) || 0, 0, 100);

    el.prizesDisplayList.innerHTML = "";
    if (state.prizes.length === 0) {
      el.prizesDisplayList.innerHTML = `<li class="empty-state">Nenhum prêmio cadastrado.</li>`;
      return;
    }

    for (const prize of state.prizes) {
      const outOfStock = prize.stock !== null && prize.stock !== "" && Number(prize.stock) <= 0;
      const inactive = Number(prize.weight) <= 0 || outOfStock;

      let effectivePct = 0;
      if (!inactive && totalWeight > 0) {
        effectivePct = (overallChance * Number(prize.weight)) / totalWeight;
      }

      const li = document.createElement("li");
      li.className = `prize-row${inactive ? " out-of-stock" : ""}`;
      li.innerHTML = `
        <div class="prize-info">
          <span class="prize-emoji">${escapeHtml(prize.emoji || "🎁")}</span>
          <span class="prize-name">${escapeHtml(prize.name)}</span>
        </div>
        <div class="prize-meta">
          <span>${inactive ? "Esgotado" : "Disponível"}</span>
          <span class="prize-pct">${effectivePct.toFixed(1)}%</span>
        </div>
      `;
      el.prizesDisplayList.appendChild(li);
    }
  }

  function renderSpinAuthBadge() {
    if (!state.requireSpinCode) {
      el.spinAuthBadge.classList.add("hidden");
      el.spinAuthBadge.classList.remove("unlocked");
      el.spinBtn.textContent = "Girar Roleta";
      return;
    }

    el.spinAuthBadge.classList.remove("hidden");
    if (spinAuthorized) {
      el.spinAuthBadge.textContent = "🔓 1 giro liberado! Pode girar a roleta";
      el.spinAuthBadge.classList.add("unlocked");
      el.spinBtn.textContent = "Girar Roleta";
    } else {
      el.spinAuthBadge.textContent = "🔒 Requer código de liberação do administrador";
      el.spinAuthBadge.classList.remove("unlocked");
      el.spinBtn.textContent = "🔐 Liberar e Girar";
    }
  }

  function openSpinAuthModal() {
    el.spinAuthInput.value = "";
    el.spinAuthError.classList.add("hidden");
    el.spinCodeModal.classList.remove("hidden");
    el.spinAuthInput.focus();
  }

  function verifySpinAuth(spinImmediately) {
    const entered = el.spinAuthInput.value.trim().toLowerCase();
    const expected = (state.spinCode || "").trim().toLowerCase();
    if (expected && entered === expected) {
      spinAuthorized = true;
      el.spinCodeModal.classList.add("hidden");
      renderSpinAuthBadge();
      if (spinImmediately) {
        spinWheel();
      } else {
        el.statusHint.textContent = "✅ Giro liberado! O cliente já pode apertar em GIRAR.";
      }
    } else {
      el.spinAuthError.classList.remove("hidden");
      el.spinAuthInput.select();
    }
  }

  function renderAll() {
    el.shopNameDisplay.textContent = state.shopName || "SEVERO'S";
    document.title = `${state.shopName || "SEVERO'S"} — Sorteio da Promoção`;
    const chanceText = `${state.winChancePercent}%`;
    el.chanceBadge.textContent = chanceText;
    el.totalChancePill.textContent = `${chanceText} de chance`;
    el.footnoteChance.textContent = chanceText;
    el.soundIcon.textContent = state.soundEnabled ? "🔊" : "🔇";

    el.promoTitleDisplay.textContent = state.promoTitle || DEFAULT_STATE.promoTitle;
    el.promoSubtitleDisplay.textContent = state.promoSubtitle || DEFAULT_STATE.promoSubtitle;

    el.customerNameInput.placeholder = state.requireCustomerName
      ? "Digite seu nome (obrigatório)"
      : "Digite seu nome (opcional)";

    renderSpinAuthBadge();
    wheelSlices = buildWheelSlices();
    drawWheel();
    renderClientPrizesList();
    renderAdminStatsAndHistory();
  }

  // ==================== ADMIN RENDERING & ACTIONS ====================
  function updateAdminToggleRows() {
    const spinCodeOn = el.requireSpinCodeCheckbox.checked;
    el.spinCodeConfigRow.classList.toggle("hidden", !spinCodeOn);
  }

  function populateAdminForm() {
    el.shopNameInput.value = state.shopName;
    el.winChanceInput.value = state.winChancePercent;
    el.simTargetPct.textContent = `${state.winChancePercent}%`;
    el.promoTitleInput.value = state.promoTitle || DEFAULT_STATE.promoTitle;
    el.promoSubtitleInput.value = state.promoSubtitle || DEFAULT_STATE.promoSubtitle;
    el.requireNameCheckbox.checked = state.requireCustomerName;
    el.requireSpinCodeCheckbox.checked = Boolean(state.requireSpinCode);
    el.spinCodeInput.value = state.spinCode || "1234";
    el.pinCodeInput.value = state.pinCode || DEFAULT_STATE.pinCode;
    el.pinCodeInput.type = "password";
    updateAdminToggleRows();

    el.adminSaveStatus.classList.add("hidden");
    el.simulationResult.classList.add("hidden");

    draftPrizes = JSON.parse(JSON.stringify(state.prizes));
    renderPrizesEditor();
  }

  function renderPrizesEditor() {
    const chance = clamp(Number(el.winChanceInput.value) || 0, 0, 100);
    const activeWeight = draftPrizes.reduce((sum, p) => {
      const hasStock = p.stock === null || p.stock === "" || Number(p.stock) > 0;
      return sum + (Number(p.weight) > 0 && hasStock ? Number(p.weight) : 0);
    }, 0);

    el.prizesEditorList.innerHTML = `
      <div class="editor-col-labels">
        <span>Ícone</span>
        <span>Nome do Prêmio</span>
        <span>Peso</span>
        <span>Estoque</span>
        <span>Chance</span>
        <span></span>
      </div>
    `;

    draftPrizes.forEach((prize, index) => {
      const hasStock = prize.stock === null || prize.stock === "" || Number(prize.stock) > 0;
      const pct = activeWeight > 0 && Number(prize.weight) > 0 && hasStock
        ? ((chance * Number(prize.weight)) / activeWeight).toFixed(1)
        : "0.0";

      const row = document.createElement("div");
      row.className = "prize-editor-row";
      row.innerHTML = `
        <input type="text" class="input-field" maxlength="4" value="${escapeHtml(prize.emoji || "🎁")}" data-field="emoji" data-idx="${index}" />
        <input type="text" class="input-field" maxlength="40" value="${escapeHtml(prize.name)}" placeholder="Ex: Corte Grátis" data-field="name" data-idx="${index}" />
        <input type="number" class="input-field" min="0" max="1000" value="${Number(prize.weight)}" data-field="weight" data-idx="${index}" />
        <input type="number" class="input-field" min="0" placeholder="∞" value="${prize.stock === null || prize.stock === "" ? "" : Number(prize.stock)}" data-field="stock" data-idx="${index}" />
        <span class="editor-pct-cell" data-pct-idx="${index}">${pct}%</span>
        <button type="button" class="btn-remove-prize" data-remove="${index}" title="Remover">✕</button>
      `;
      el.prizesEditorList.appendChild(row);
    });
  }

  function updateEditorPercentagesOnly() {
    const chance = clamp(Number(el.winChanceInput.value) || 0, 0, 100);
    el.simTargetPct.textContent = `${chance}%`;
    const activeWeight = draftPrizes.reduce((sum, p) => {
      const hasStock = p.stock === null || p.stock === "" || Number(p.stock) > 0;
      return sum + (Number(p.weight) > 0 && hasStock ? Number(p.weight) : 0);
    }, 0);

    draftPrizes.forEach((prize, index) => {
      const cell = el.prizesEditorList.querySelector(`[data-pct-idx="${index}"]`);
      if (!cell) return;
      const hasStock = prize.stock === null || prize.stock === "" || Number(prize.stock) > 0;
      const pct = activeWeight > 0 && Number(prize.weight) > 0 && hasStock
        ? ((chance * Number(prize.weight)) / activeWeight).toFixed(1)
        : "0.0";
      cell.textContent = `${pct}%`;
    });
  }

  function saveAdminSettings() {
    const cleanPrizes = draftPrizes
      .map((p) => ({
        id: p.id || `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        emoji: (p.emoji || "🎁").trim(),
        name: (p.name || "").trim(),
        weight: Math.max(0, Number(p.weight) || 0),
        stock: p.stock === "" || p.stock === null ? null : Math.max(0, Math.floor(Number(p.stock)))
      }))
      .filter((p) => p.name.length > 0);

    if (cleanPrizes.length === 0) {
      alert("Adicione pelo menos um prêmio antes de salvar.");
      return;
    }

    const spinCodeVal = el.spinCodeInput.value.trim();
    if (el.requireSpinCodeCheckbox.checked && !spinCodeVal) {
      alert("Defina um código de liberação do giro antes de salvar.");
      el.spinCodeInput.focus();
      return;
    }

    const adminPwdVal = el.pinCodeInput.value.trim();
    if (!adminPwdVal) {
      alert("Defina uma senha de acesso para a Área ADM.");
      el.pinCodeInput.focus();
      return;
    }

    state.shopName = el.shopNameInput.value.trim() || "SEVERO'S";
    state.promoTitle = el.promoTitleInput.value.trim() || DEFAULT_STATE.promoTitle;
    state.promoSubtitle = el.promoSubtitleInput.value.trim() || DEFAULT_STATE.promoSubtitle;
    state.winChancePercent = clamp(Number(el.winChanceInput.value) || 0, 0, 100);
    state.requireCustomerName = el.requireNameCheckbox.checked;
    state.requireSpinCode = el.requireSpinCodeCheckbox.checked;
    state.spinCode = spinCodeVal || "1234";
    state.pinCode = adminPwdVal;
    state.prizes = cleanPrizes;
    spinAuthorized = false;

    saveState();
    renderAll();

    el.adminSaveStatus.classList.remove("hidden");
    clearTimeout(saveStatusTimer);
    saveStatusTimer = setTimeout(() => {
      el.adminSaveStatus.classList.add("hidden");
    }, 3000);
  }

  function runMonteCarloSimulation() {
    const simState = {
      winChancePercent: clamp(Number(el.winChanceInput.value) || 0, 0, 100),
      prizes: draftPrizes.map((p) => ({
        ...p,
        weight: Math.max(0, Number(p.weight) || 0),
        stock: null
      }))
    };

    const runs = 10000;
    let wins = 0;
    const counts = {};

    for (let i = 0; i < runs; i++) {
      const res = drawOutcome(simState, false);
      if (res.won) {
        wins++;
        counts[res.prize.name] = (counts[res.prize.name] || 0) + 1;
      }
    }

    const pct = ((wins / runs) * 100).toFixed(2);
    const breakdown = Object.entries(counts)
      .map(([name, c]) => `${name}: ${c}`)
      .join(" • ");

    el.simulationResult.textContent = `Resultado de ${runs.toLocaleString("pt-BR")} giros: ${wins.toLocaleString("pt-BR")} prêmios (${pct}%). ${breakdown ? `[${breakdown}]` : ""}`;
    el.simulationResult.classList.remove("hidden");
  }

  function renderAdminStatsAndHistory() {
    const total = state.history.length;
    const wins = state.history.filter((h) => h.won).length;
    const rate = total > 0 ? ((wins / total) * 100).toFixed(1) : "0";

    el.statTotalSpins.textContent = String(total);
    el.statTotalWins.textContent = String(wins);
    el.statWinRate.textContent = `${rate}%`;
    el.adminSpinCodeStatus.textContent = state.requireSpinCode
      ? "🔒 Giro com código ADM"
      : "🔓 Giro livre";

    const query = el.historySearchInput.value.trim().toLowerCase();
    const filter = el.historyFilterSelect.value;

    const filtered = state.history.filter((row) => {
      if (filter === "wins" && !row.won) return false;
      if (query) {
        const hay = `${row.customer || ""} ${row.prizeName || ""}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    el.historySummaryText.textContent = `${filtered.length} exibido(s) • ${total} total • ${wins} prêmio(s)`;

    el.historyTableBody.innerHTML = "";
    if (filtered.length === 0) {
      el.historyTableBody.innerHTML = `<tr><td colspan="3" class="empty-state">Nenhum registro encontrado.</td></tr>`;
      return;
    }

    for (const row of filtered) {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${formatTime(row.timestamp)}</td>
        <td>${escapeHtml(row.customer)}</td>
        <td class="${row.won ? "badge-win" : "badge-lose"}">
          ${row.won ? `${escapeHtml(row.emoji)} ${escapeHtml(row.prizeName)}` : "Não ganhou"}
        </td>
      `;
      el.historyTableBody.appendChild(tr);
    }
  }

  function exportHistoryCsv() {
    if (state.history.length === 0) {
      alert("Não há histórico para exportar.");
      return;
    }

    const header = ["Data/Hora", "Cliente", "Ganhou", "Prêmio"];
    const rows = state.history.map((h) => [
      new Date(h.timestamp).toLocaleString("pt-BR"),
      h.customer,
      h.won ? "Sim" : "Não",
      h.won ? h.prizeName : ""
    ]);

    const csvContent =
      "\uFEFF" +
      [header, ...rows]
        .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(";"))
        .join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sorteios-severos-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // ==================== EVENT BINDINGS ====================
  el.spinBtn.addEventListener("click", spinWheel);
  el.spinCenterBtn.addEventListener("click", spinWheel);
  el.customerNameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") spinWheel();
  });

  el.soundToggleBtn.addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    saveState();
    renderAll();
  });

  el.closeResultBtn.addEventListener("click", () => {
    el.resultModal.classList.add("hidden");
  });

  // Hidden Admin Login triggers inside Customer Page:
  // 1) 5 rapid taps on the (S) emblem
  let secretTapCount = 0;
  let secretTapTimer = null;
  el.brandBadge.addEventListener("click", () => {
    if (activeScreen !== "client" || isSpinning) return;
    secretTapCount++;
    clearTimeout(secretTapTimer);
    if (secretTapCount >= 5) {
      secretTapCount = 0;
      requestOpenAdmin();
      return;
    }
    secretTapTimer = setTimeout(() => {
      secretTapCount = 0;
    }, 1800);
  });

  // 2) Keyboard shortcut Ctrl+Shift+A
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "a") {
      e.preventDefault();
      if (activeScreen === "client" && !isSpinning) {
        requestOpenAdmin();
      }
    }
  });

  el.backToClientBtn.addEventListener("click", showClientScreen);
  el.authorizeAndGoClientBtn.addEventListener("click", () => {
    spinAuthorized = true;
    showClientScreen();
    el.statusHint.textContent = "✅ 1 giro liberado pelo administrador! Pode girar a roleta.";
  });

  // Spin Code Modal
  el.closeSpinCodeBtn.addEventListener("click", () => el.spinCodeModal.classList.add("hidden"));
  el.unlockOnlyBtn.addEventListener("click", () => verifySpinAuth(false));
  el.unlockAndSpinBtn.addEventListener("click", () => verifySpinAuth(true));
  el.spinAuthInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") verifySpinAuth(true);
  });

  // Hidden Admin Password Modal
  function cancelPinModal() {
    el.pinModal.classList.add("hidden");
    if (window.location.hash === "#admin" && activeScreen === "client") {
      window.location.hash = "cliente";
    }
  }
  el.closePinBtn.addEventListener("click", cancelPinModal);
  el.confirmPinBtn.addEventListener("click", confirmPin);
  el.pinInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") confirmPin();
  });

  el.toggleAdminPwdBtn.addEventListener("click", () => {
    el.pinCodeInput.type = el.pinCodeInput.type === "password" ? "text" : "password";
  });

  // Admin Form & Prizes
  el.requireSpinCodeCheckbox.addEventListener("change", updateAdminToggleRows);
  el.winChanceInput.addEventListener("input", updateEditorPercentagesOnly);
  el.saveSettingsBtn.addEventListener("click", saveAdminSettings);

  el.addPrizeBtn.addEventListener("click", () => {
    draftPrizes.push({ id: `p-${Date.now()}`, emoji: "🎁", name: "Novo Prêmio", weight: 20, stock: null });
    renderPrizesEditor();
  });

  el.prizesEditorList.addEventListener("input", (e) => {
    const idx = e.target.dataset.idx;
    const field = e.target.dataset.field;
    if (idx === undefined || !field) return;
    const item = draftPrizes[Number(idx)];
    if (!item) return;

    if (field === "stock") {
      item.stock = e.target.value === "" ? null : Number(e.target.value);
      updateEditorPercentagesOnly();
    } else if (field === "weight") {
      item.weight = Number(e.target.value);
      updateEditorPercentagesOnly();
    } else {
      item[field] = e.target.value;
    }
  });

  el.prizesEditorList.addEventListener("click", (e) => {
    const removeIdx = e.target.dataset.remove;
    if (removeIdx === undefined) return;
    draftPrizes.splice(Number(removeIdx), 1);
    renderPrizesEditor();
  });

  el.runSimulationBtn.addEventListener("click", runMonteCarloSimulation);

  el.resetDefaultsBtn.addEventListener("click", () => {
    if (!confirm("Restaurar prêmios e configurações para o padrão (10% de chance)?")) return;
    const keepHistory = state.history;
    state = cloneDefault();
    state.history = keepHistory;
    spinAuthorized = false;
    saveState();
    populateAdminForm();
    renderAll();
  });

  // Admin History
  el.historySearchInput.addEventListener("input", renderAdminStatsAndHistory);
  el.historyFilterSelect.addEventListener("change", renderAdminStatsAndHistory);
  el.exportCsvBtn.addEventListener("click", exportHistoryCsv);
  el.clearHistoryBtn.addEventListener("click", () => {
    if (!confirm("Limpar todo o histórico de sorteios?")) return;
    state.history = [];
    saveState();
    renderAdminStatsAndHistory();
  });

  // Close modals on backdrop click
  [el.resultModal, el.spinCodeModal].forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) backdrop.classList.add("hidden");
    });
  });
  el.pinModal.addEventListener("click", (e) => {
    if (e.target === el.pinModal) cancelPinModal();
  });

  // Initial load & hash navigation
  renderAll();
  if (window.location.hash === "#admin") {
    requestOpenAdmin();
  }

  window.addEventListener("hashchange", () => {
    if (window.location.hash === "#admin" && activeScreen !== "admin") {
      requestOpenAdmin();
    } else if (window.location.hash !== "#admin" && activeScreen !== "client") {
      showClientScreen();
    }
  });
})();
