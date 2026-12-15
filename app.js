const servos = [
  { channel: 0, name: 'القاعدة', meta: 'Base · حركة يمين / يسار', min: 10, max: 170, angle: 90, icon: 'base' },
  { channel: 1, name: 'الكتف', meta: 'Shoulder · رفع الذراع', min: 20, max: 160, angle: 90, icon: 'joint' },
  { channel: 2, name: 'الكوع', meta: 'Elbow · ثني الذراع', min: 20, max: 160, angle: 90, icon: 'joint' },
  { channel: 3, name: 'الرسغ', meta: 'Wrist · ميل القبّاضة', min: 20, max: 160, angle: 90, icon: 'wrist' },
  { channel: 4, name: 'الدوران', meta: 'Rotation · تدوير المفصل', min: 0, max: 180, angle: 90, icon: 'rotate' },
  { channel: 5, name: 'القبّاضة', meta: 'Gripper · فتح وإغلاق', min: 20, max: 110, angle: 90, icon: 'gripper' },
];

const icons = {
  base: '<path d="M4 18h16M7 16l1.5-6h7L17 16M10 10V7h4v3M12 7V4"/><circle cx="12" cy="10" r="1.2"/>',
  joint: '<path d="M5 18h14M7 17l3-7 5-3 3 3-2 7M10 10l-2-4 3-2 4 2-1 3"/><circle cx="10" cy="10" r="1.4"/>',
  wrist: '<path d="M4 18h16M7 17l3-8 5-2 3 3-2 7M15 7l2-3 3 1-1 4"/><circle cx="15" cy="7" r="1.3"/>',
  rotate: '<path d="M18.5 8A7 7 0 0 0 6 6l-1.5 2M5 4v4h4M5.5 16A7 7 0 0 0 18 18l1.5-2M19 20v-4h-4"/><circle cx="12" cy="12" r="2"/>',
  gripper: '<path d="M12 4v7M12 11 7 8l-2 3 6 4v5M12 11l5-3 2 3-6 4v5M8 20h8"/><circle cx="12" cy="11" r="1.2"/>',
};

const list = document.querySelector('#servoList');
const addressInput = document.querySelector('#deviceAddress');
const connectionPill = document.querySelector('#connectionPill');
const connectionLabel = document.querySelector('#connectionLabel');
const connectMessage = document.querySelector('#connectMessage');
const connectButton = document.querySelector('#connectButton');
const toast = document.querySelector('#toast');
let connected = false;
let toastTimer;
let bridgeHost = '';

function renderServos() {
  list.innerHTML = servos.map((servo) => `
    <article class="servo-card" data-channel="${servo.channel}">
      <div class="servo-name-wrap">
        <span class="servo-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icons[servo.icon]}</svg></span>
        <span><span class="servo-name">${servo.name}</span><span class="servo-meta">${servo.meta} · CH ${servo.channel}</span></span>
      </div>
      <div class="range-wrap">
        <input class="servo-range" type="range" min="${servo.min}" max="${servo.max}" step="1" value="${servo.angle}" data-channel="${servo.channel}" aria-label="زاوية ${servo.name}" />
        <div class="range-ends"><span>${servo.min}°</span><span>${servo.max}°</span></div>
      </div>
      <div><div class="angle-readout"><span class="angle-number" id="angle-${servo.channel}">${servo.angle}</span><span class="angle-unit">°</span></div><div class="angle-caption">الزاوية</div></div>
    </article>`).join('');

  list.querySelectorAll('.servo-range').forEach((range) => {
    paintRange(range);
    range.addEventListener('input', () => updateAngle(Number(range.dataset.channel), Number(range.value), false));
    range.addEventListener('change', () => updateAngle(Number(range.dataset.channel), Number(range.value), true));
  });
}

function paintRange(range) {
  const min = Number(range.min);
  const max = Number(range.max);
  const percent = ((Number(range.value) - min) / (max - min)) * 100;
  range.style.setProperty('--fill', `${percent}%`);
}

function updateAngle(channel, angle, send) {
  const servo = servos[channel];
  servo.angle = angle;
  document.querySelector(`#angle-${channel}`).textContent = angle;
  const range = list.querySelector(`[data-channel="${channel}"]`);
  paintRange(range);
  if (send) {
    if (connected) sendJSON('/api/servo', { channel, angle }, 'تم إرسال زاوية السيرفو.');
    else setMessage('تغيّرت محليًا فقط — اتصل بالجهاز لإرسال الحركة.', '');
  }
}

function normalizeAddress(value) {
  let address = value.trim();
  if (!address) throw new Error('اكتب عنوان ESP32 أولًا.');
  if (!/^https?:\/\//i.test(address)) address = `http://${address}`;
  const parsed = new URL(address);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('استخدم عنوان HTTP أو HTTPS صالحًا.');
  return parsed.origin;
}

function setMessage(message, kind = '') {
  connectMessage.textContent = message;
  connectMessage.dataset.kind = kind;
}

function setConnection(state, label) {
  connected = state === 'online';
  connectionPill.dataset.state = state;
  connectionLabel.textContent = label;
}

async function request(path, body) {
  if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
    const response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`الوسيط/الجهاز ردّ برمز ${response.status}.`);
    return response;
  }
  const base = normalizeAddress(addressInput.value);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(`${base}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      mode: 'cors',
    });
    if (!response.ok) throw new Error(`الجهاز ردّ برمز ${response.status}.`);
    return response;
  } finally {
    clearTimeout(timer);
  }
}

async function sendJSON(path, body, successMessage) {
  try {
    await request(path, body);
    setConnection('online', 'متصل');
    setMessage(successMessage, 'success');
  } catch (error) {
    setConnection('offline', 'غير متصل');
    setMessage(connectionError(error), 'error');
  }
}

function connectionError(error) {
  if (error?.name === 'AbortError') return 'انتهت مهلة الاتصال. تحقق من الشبكة وعنوان الجهاز.';
  return 'تعذر الوصول للجهاز. راجع العنوان وWi‑Fi وإعداد CORS في ESP32.';
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}

function applyAngles(angles) {
  if (!Array.isArray(angles)) return;
  angles.forEach((angle, channel) => {
    if (channel >= 0 && channel < servos.length && Number.isFinite(Number(angle))) {
      const servo = servos[channel];
      const safeAngle = Math.max(servo.min, Math.min(servo.max, Number(angle)));
      servo.angle = safeAngle;
      const slider = list.querySelector(`[data-channel="${channel}"]`);
      if (slider) {
        slider.value = safeAngle;
        document.querySelector(`#angle-${channel}`).textContent = safeAngle;
        paintRange(slider);
      }
    }
  });
}

document.querySelector('#connectForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  setConnection('checking', 'جارٍ الاتصال');
  connectButton.disabled = true;
  setMessage('نتحقق من الجهاز…');
  try {
    if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
      const target = normalizeAddress(addressInput.value);
      const parsed = new URL(target);
      if (parsed.protocol !== 'http:') throw new Error('استخدم عنوان HTTP المحلي للـESP32.');
      const configResponse = await fetch('/bridge/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host: parsed.hostname }),
      });
      const configResult = await configResponse.json();
      if (!configResponse.ok) throw new Error(configResult.error || 'عنوان الجهاز غير صالح.');
      bridgeHost = configResult.host;
    }
    const response = await request('/api/status');
    let status = null;
    try { status = await response.json(); } catch { /* Body is optional; an HTTP 2xx is enough. */ }
    setConnection('online', 'متصل');
    localStorage.setItem('arm-esp32-address', addressInput.value.trim());
    setMessage('الاتصال بالجهاز جاهز.', 'success');
    if (status?.angles) applyAngles(status.angles);
    showToast('تم الاتصال بلوحة الذراع.');
  } catch (error) {
    setConnection('offline', 'غير متصل');
    setMessage(connectionError(error), 'error');
  } finally {
    connectButton.disabled = false;
  }
});

document.querySelector('.action-buttons').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  if (!connected) {
    setMessage('اتصل بالـESP32 أولًا لتنفيذ الأمر.', 'error');
    showToast('الجهاز غير متصل — لم تُرسل الحركة.');
    return;
  }
  const action = button.dataset.action;
  const routes = {
    home: { path: '/api/home', message: 'عاد الذراع إلى وضع البداية.', angles: servos.map(() => 90) },
    open: { path: '/api/gripper/open', message: 'تم إرسال أمر فتح القبّاضة.' },
    close: { path: '/api/gripper/close', message: 'تم إرسال أمر إغلاق القبّاضة.' },
  };
  const command = routes[action];
  button.disabled = true;
  try {
    await request(command.path, {});
    setConnection('online', 'متصل');
    setMessage(command.message, 'success');
    if (command.angles) applyAngles(command.angles);
    showToast(command.message);
  } catch (error) {
    setConnection('offline', 'غير متصل');
    setMessage(connectionError(error), 'error');
  } finally {
    button.disabled = false;
  }
});

renderServos();
const savedAddress = localStorage.getItem('arm-esp32-address');
if (savedAddress) addressInput.value = savedAddress;

if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
  fetch('/bridge/config').then(response => response.json()).then(config => {
    bridgeHost = config.host || '';
    if (bridgeHost) addressInput.value = bridgeHost;
    setMessage('الوسيط المحلي جاهز. أدخل عنوان ESP32 ثم اتصل.', '');
  }).catch(() => setMessage('شغّل الوسيط المحلي أولًا لإتاحة الكاميرا.', 'error'));
}

// =============== MediaPipe hand control ===============
const video = document.querySelector('#handVideo');
const canvas = document.querySelector('#handCanvas');
const preview = document.querySelector('#cameraPreview');
const cameraPlaceholder = document.querySelector('#cameraPlaceholder');
const cameraStart = document.querySelector('#cameraStart');
const cameraStop = document.querySelector('#cameraStop');
const cameraMessage = document.querySelector('#cameraMessage');
const visionState = document.querySelector('#visionState');
const visionStateText = document.querySelector('#visionStateText');
let handLandmarker = null;
let cameraStream = null;
let cameraLoop = false;
let lastVideoTime = -1;
let lastGestureSent = 0;
const lastGestureAngle = { 0: null, 1: null, 2: null, 3: null, 5: null };
const gestureLastSentAt = { 0: 0, 1: 0, 2: 0, 3: 0, 5: 0 };
const gestureSmooth = { 0: 90, 1: 90, 2: 90 };
let pinchClosed = false;
let lastHandSeen = 0;
let processingHandFrame = false;

function cameraStatus(state, message, kind = '') {
  visionState.dataset.state = state;
  visionStateText.textContent = state === 'running' ? 'يتتبع اليد' : state === 'ready' ? 'جاهز' : state === 'error' ? 'خطأ' : 'متوقف';
  cameraMessage.textContent = message;
  cameraMessage.dataset.kind = kind;
}

function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }
function mix(previous, next, alpha = 0.24) { return previous + (next - previous) * alpha; }

function distance2D(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

function angleAt(a, b, c) {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;
  const dot = bax * bcx + bay * bcy;
  const denominator = Math.hypot(bax, bay) * Math.hypot(bcx, bcy);
  if (!denominator) return 180;
  return Math.acos(clamp(dot / denominator, -1, 1)) * 180 / Math.PI;
}

function drawHand(landmarks) {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  const links = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
  ctx.lineWidth = Math.max(2, width / 240);
  ctx.strokeStyle = '#ffcb8b';
  ctx.fillStyle = '#fff8ee';
  for (const [a, b] of links) {
    ctx.beginPath(); ctx.moveTo(landmarks[a].x * width, landmarks[a].y * height); ctx.lineTo(landmarks[b].x * width, landmarks[b].y * height); ctx.stroke();
  }
  for (const point of landmarks) {
    ctx.beginPath(); ctx.arc(point.x * width, point.y * height, Math.max(2, width / 170), 0, Math.PI * 2); ctx.fill();
  }
}

async function sendGesture(channel, angle, now) {
  const safe = Math.round(clamp(angle, servos[channel].min, servos[channel].max));
  if (lastGestureAngle[channel] !== null && Math.abs(safe - lastGestureAngle[channel]) < 2) return;
  if (now - gestureLastSentAt[channel] < 150) return;
  gestureLastSentAt[channel] = now;
  lastGestureSent = now;
  lastGestureAngle[channel] = safe;
  servos[channel].angle = safe;
  const slider = list.querySelector(`[data-channel="${channel}"]`);
  if (slider) {
    slider.value = safe;
    document.querySelector(`#angle-${channel}`).textContent = safe;
    paintRange(slider);
  }
  try {
    const response = await fetch('/api/servo', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel, angle: safe }),
    });
    if (!response.ok) throw new Error('Servo request failed');
    setConnection('online', 'متصل');
  } catch {
    setConnection('offline', 'غير متصل');
    cameraStatus('error', 'انقطع الاتصال بالوسيط أو ESP32؛ أُوقفت أوامر الإيماءات.', 'error');
    stopCamera(false);
    throw new Error('الاتصال بالسيرفو فشل');
  }
}

async function processHand(landmarks, now) {
  if (!connected) {
    cameraStatus('error', 'اتصل بالـESP32 أولًا قبل بدء التحكم بالإيماءات.', 'error');
    stopCamera(false);
    return;
  }
  lastHandSeen = now;
  const wrist = landmarks[0];
  const indexMcp = landmarks[5];
  const indexPip = landmarks[6];
  const indexTip = landmarks[8];
  const thumbTip = landmarks[4];
  const palmSize = Math.max(0.04, distance2D(wrist, landmarks[9]));

  // الكف: يمين/يسار للقاعدة، وأعلى/أسفل للكتف.
  const baseTarget = 10 + clamp(wrist.x, 0, 1) * 160;
  const shoulderTarget = 20 + clamp(wrist.y, 0, 1) * 140;
  gestureSmooth[0] = mix(gestureSmooth[0], baseTarget);
  gestureSmooth[1] = mix(gestureSmooth[1], shoulderTarget);
  await sendGesture(0, gestureSmooth[0], now);
  await sendGesture(1, gestureSmooth[1], now);

  // زاوية السبابة تقيس بسط/ثني الإصبع؛ نرسل زاوية مشتركة للقناتين 2 و3.
  const indexBend = angleAt(indexMcp, indexPip, indexTip);
  const fingerTarget = 20 + clamp((180 - indexBend) / 100, 0, 1) * 140;
  gestureSmooth[2] = mix(gestureSmooth[2], fingerTarget);
  await sendGesture(2, gestureSmooth[2], now);
  await sendGesture(3, gestureSmooth[2], now);

  // مسافة القرصة نسبية لحجم الكف، مع hysteresis لتجنب النقر المتكرر.
  const pinchRatio = distance2D(thumbTip, indexTip) / palmSize;
  if (!pinchClosed && pinchRatio < 0.38) pinchClosed = true;
  else if (pinchClosed && pinchRatio > 0.58) pinchClosed = false;
  const gripperTarget = pinchClosed ? 110 : 20;
  if (servos[5].angle !== gripperTarget && now - gestureLastSentAt[5] > 250) {
    const gripResponse = await fetch(`/api/gripper/${pinchClosed ? 'close' : 'open'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (!gripResponse.ok) throw new Error('Gripper request failed');
    gestureLastSentAt[5] = now;
    servos[5].angle = gripperTarget;
    const slider = list.querySelector('[data-channel="5"]');
    if (slider) { slider.value = gripperTarget; paintRange(slider); document.querySelector('#angle-5').textContent = gripperTarget; }
    lastGestureSent = now;
  }
}

async function loadHandLandmarker() {
  if (handLandmarker) return handLandmarker;
  cameraStatus('ready', 'تحميل MediaPipe ونموذج اليد… قد يستغرق لحظات في أول مرة.');
  const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs');
  const files = await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm');
  const options = {
    baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', delegate: 'GPU' },
    runningMode: 'VIDEO', numHands: 1,
    minHandDetectionConfidence: 0.55, minHandPresenceConfidence: 0.55, minTrackingConfidence: 0.5,
  };
  try {
    handLandmarker = await vision.HandLandmarker.createFromOptions(files, options);
  } catch (gpuError) {
    options.baseOptions.delegate = 'CPU';
    handLandmarker = await vision.HandLandmarker.createFromOptions(files, options);
  }
  return handLandmarker;
}

async function startCamera() {
  if (location.hostname !== '127.0.0.1' && location.hostname !== 'localhost') {
    cameraStatus('error', 'شغّل local-bridge.js على الكمبيوتر وافتح http://127.0.0.1:8765؛ معاينة الموقع البعيدة لا تستخدم الوسيط المحلي.', 'error');
    return;
  }
  if (!connected) {
    cameraStatus('error', 'اتصل بالـESP32 أولًا قبل تشغيل الكاميرا.', 'error');
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    cameraStatus('error', 'المتصفح لا يسمح بالكاميرا هنا. افتح الصفحة من http://127.0.0.1:8765.', 'error');
    return;
  }
  cameraStart.disabled = true;
  try {
    await loadHandLandmarker();
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    video.srcObject = cameraStream;
    await video.play();
    cameraLoop = true;
    preview.classList.add('is-live');
    cameraStop.disabled = false;
    cameraStatus('running', 'حرّك يدًا واحدة أمام الكاميرا. اختفاء اليد يوقف إرسال أوامر الحركة.');
    requestAnimationFrame(cameraFrame);
  } catch (error) {
    cameraStatus('error', error.name === 'NotAllowedError' ? 'اسمح للمتصفح باستخدام الكاميرا، ثم حاول مجددًا.' : `تعذر تشغيل الكاميرا أو MediaPipe: ${error.message}`, 'error');
    stopCamera(false);
  }
}

function cameraFrame() {
  if (!cameraLoop) return;
  if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const now = performance.now();
    try {
      const result = handLandmarker.detectForVideo(video, now);
      if (result.landmarks?.length && !processingHandFrame) {
        const hand = result.landmarks[0];
        drawHand(hand);
        processingHandFrame = true;
        processHand(hand, now).catch(error => {
          cameraStatus('error', `توقفت أوامر الحركة: ${error.message}`, 'error');
          stopCamera(false);
        }).finally(() => { processingHandFrame = false; });
      } else {
        canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
        if (now - lastHandSeen > 250) cameraStatus('running', 'لم يتم العثور على يد — الأوامر متوقفة مؤقتًا.');
      }
    } catch (error) {
      cameraStatus('error', `خطأ في تتبع اليد: ${error.message}`, 'error');
      stopCamera(false);
    }
  }
  requestAnimationFrame(cameraFrame);
}

function stopCamera(showMessage = true) {
  cameraLoop = false;
  if (cameraStream) cameraStream.getTracks().forEach(track => track.stop());
  cameraStream = null;
  video.srcObject = null;
  preview.classList.remove('is-live');
  canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  cameraStop.disabled = true;
  cameraStart.disabled = false;
  if (showMessage) cameraStatus('idle', 'الكاميرا متوقفة.');
}

cameraStart.addEventListener('click', startCamera);
cameraStop.addEventListener('click', () => stopCamera());
