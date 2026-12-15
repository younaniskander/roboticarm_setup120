#include <WiFi.h>
#include <WebServer.h>
#include <ctype.h>
#include <Wire.h>
#include <Adafruit_PWMServoDriver.h>

// ===================== Wi-Fi =====================
// غيّر القيمتين دول لاسم وباسورد شبكة Wi-Fi عندك.
const char* WIFI_SSID = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// لو لم ينجح الاتصال بالراوتر، سيُنشئ ESP32 شبكة إعداد محلية.
const char* AP_SSID = "RoboticArm_Setup";
const char* AP_PASSWORD = "armcontrol"; // 8 أحرف أو أكثر

// ===================== PCA9685 / Servos =====================
#define SDA_PIN 21
#define SCL_PIN 22
#define SERVO_FREQ 50
#define SERVO_MIN 123  // تقريبًا 600 us
#define SERVO_MAX 492  // تقريبًا 2400 us
#define NUM_SERVOS 6

#define BASE      0
#define SHOULDER  1
#define ELBOW     2
#define WRIST     3
#define ROTATION  4
#define GRIPPER   5

Adafruit_PWMServoDriver pwm(0x40);
WebServer server(80);

int servoAngle[NUM_SERVOS] = {90, 90, 90, 90, 90, 90};
int minAngle[NUM_SERVOS] = {10, 20, 20, 20, 0, 20};
int maxAngle[NUM_SERVOS] = {170, 160, 160, 160, 180, 110};

// واجهة التحكم تُخدم من نفس ESP32، فتعمل من نفس عنوان الجهاز دون CORS.
const char INDEX_HTML[] PROGMEM = R"ARMHTML(
<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#f4ecdf"><title>ذراع | تحكم محلي</title>
<style>
:root{font-family:Tahoma,Arial,sans-serif;color:#30271f;background:#f4ecdf;--c:#984b2b;--paper:#fffdf8;--line:#e6d8c7;--muted:#817363}*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(ellipse at 90% 0,#ead9c5,transparent 45%),#f4ecdf}.wrap{max-width:850px;margin:auto;padding:20px}.head{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--line);padding:8px 0 16px}.brand{font-size:22px;font-weight:800;color:var(--c)}.status{font-size:12px;color:#286451;background:#e6f0e9;border-radius:30px;padding:8px 12px}.intro{padding:27px 0 19px}.intro small{color:#98745d;font-weight:bold}.intro h1{font-size:clamp(27px,6vw,40px);margin:7px 0}.intro p{font-size:13px;color:var(--muted);margin:0}.panel{background:var(--paper);border:1px solid var(--line);border-radius:15px;padding:15px;box-shadow:0 8px 28px #4b30100d}.servo{display:grid;grid-template-columns:130px 1fr 54px;gap:15px;align-items:center;padding:11px 4px;border-bottom:1px solid #eee6dc}.servo:last-child{border:0}.name{font-weight:bold;font-size:14px}.meta{font-size:10px;color:var(--muted);margin-top:3px}.range{width:100%;accent-color:var(--c);direction:ltr}.angle{text-align:center;color:var(--c);font-weight:bold;font-size:21px;font-variant-numeric:tabular-nums}.angle small{font-size:11px}.ends{display:flex;justify-content:space-between;direction:ltr;color:#9a8d7f;font-size:10px}.actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:16px}.btn{border:0;border-radius:9px;padding:12px 15px;font-weight:bold;font-size:13px;cursor:pointer;background:var(--c);color:white}.btn.home{background:#3f5d4e}.btn.open{background:#fffaf3;color:#65432f;border:1px solid #e4cbb7}.info{font-size:11px;color:var(--muted);line-height:1.8;margin-top:15px}.toast{min-height:22px;color:#286451;font-size:12px;margin-top:8px}@media(max-width:520px){.wrap{padding:14px}.servo{grid-template-columns:96px 1fr 45px;gap:9px}.name{font-size:12px}.meta{font-size:9px}.btn{flex:1;padding:12px 8px;font-size:12px}}
</style></head>
<body><main class="wrap">
<header class="head"><div class="brand">ذراع <span style="font-size:12px;color:#817363;font-weight:400">/ لوحة الحركة</span></div><div class="status" id="status">متصل بالـESP32</div></header>
<section class="intro"><small>تحكم محلي عبر Wi-Fi</small><h1>كل مفصل، بحركته.</h1><p>حرّك الشريط ثم اتركه لإرسال الزاوية للسيرفو.</p></section>
<section class="panel" id="servos"></section>
<section class="actions"><button class="btn home" onclick="command('/api/home')">وضع البداية · 90°</button><button class="btn open" onclick="command('/api/gripper/open')">فتح القبّاضة</button><button class="btn" onclick="command('/api/gripper/close')">إغلاق القبّاضة</button></section>
<p class="info">عنوان الجهاز: <b id="ip">جارٍ القراءة…</b> — افتح هذا العنوان من جهاز متصل بنفس شبكة Wi‑Fi. ابدأ الاختبار دون حمل وتأكد أن المفاصل لا تصطدم بحدود الذراع.</p><div class="toast" id="message" role="status"></div>
</main><script>
const joints=[['القاعدة','Base',10,170],['الكتف','Shoulder',20,160],['الكوع','Elbow',20,160],['الرسغ','Wrist',20,160],['الدوران','Rotation',0,180],['القبّاضة','Gripper',20,110]];
const angles=[90,90,90,90,90,90];
const box=document.getElementById('servos');
function render(){box.innerHTML=joints.map((j,i)=>`<div class="servo"><div><div class="name">${j[0]}</div><div class="meta">${j[1]} · قناة ${i}</div></div><div><input class="range" id="r${i}" type="range" min="${j[2]}" max="${j[3]}" value="${angles[i]}" oninput="preview(${i},this.value)" onchange="move(${i},this.value)"><div class="ends"><span>${j[2]}°</span><span>${j[3]}°</span></div></div><div class="angle"><span id="a${i}">${angles[i]}</span><small>°</small></div></div>`).join('')}
function preview(i,v){document.getElementById('a'+i).textContent=v}
function say(text,ok=true){const m=document.getElementById('message');m.textContent=text;m.style.color=ok?'#286451':'#a13f2c'}
async function post(path,data={}){try{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const j=await r.json();if(!r.ok)throw new Error(j.error||'تعذر تنفيذ الأمر');say(j.message||'تم إرسال الأمر.');return j}catch(e){say('فشل الاتصال: '+e.message,false);throw e}}
async function move(channel,angle){try{const j=await post('/api/servo',{channel:Number(channel),angle:Number(angle)});if(j.angle!==undefined){angles[channel]=j.angle;document.getElementById('r'+channel).value=j.angle;preview(channel,j.angle)}}catch(e){}}
async function command(path){try{const j=await post(path);if(Array.isArray(j.angles)){j.angles.forEach((v,i)=>{angles[i]=v;document.getElementById('r'+i).value=v;preview(i,v)})}}catch(e){}}
async function init(){render();try{const r=await fetch('/api/status');const j=await r.json();document.getElementById('ip').textContent=j.ip;if(Array.isArray(j.angles))j.angles.forEach((v,i)=>{angles[i]=v});render()}catch(e){document.getElementById('status').textContent='تعذر قراءة الحالة'}}init();
</script></body></html>
)ARMHTML";

void addCorsHeaders() {
  // نفس المصدر لا يحتاج CORS، لكن هذه الرؤوس تفيد عند اختبار API من صفحة أخرى.
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
  server.sendHeader("Access-Control-Max-Age", "600");
}

void sendJson(int statusCode, const String& body) {
  addCorsHeaders();
  server.send(statusCode, "application/json; charset=utf-8", body);
}

String currentIp() {
  return WiFi.getMode() == WIFI_AP ? WiFi.softAPIP().toString() : WiFi.localIP().toString();
}

bool parseIntField(const String& json, const char* field, int& result) {
  String key = String("\"") + field + "\"";
  int keyPos = json.indexOf(key);
  if (keyPos < 0) return false;
  int colonPos = json.indexOf(':', keyPos + key.length());
  if (colonPos < 0) return false;

  int start = colonPos + 1;
  while (start < (int)json.length() && isspace((unsigned char)json[start])) start++;
  int end = start;
  if (end < (int)json.length() && json[end] == '-') end++;
  int digitStart = end;
  while (end < (int)json.length() && isDigit(json[end])) end++;
  if (end == digitStart) return false;

  String number = json.substring(start, end);
  result = number.toInt();
  return true;
}

String anglesJson() {
  String result = "[";
  for (int i = 0; i < NUM_SERVOS; i++) {
    if (i) result += ",";
    result += String(servoAngle[i]);
  }
  result += "]";
  return result;
}

void moveServo(int channel, int angle) {
  if (channel < 0 || channel >= NUM_SERVOS) return;
  angle = constrain(angle, minAngle[channel], maxAngle[channel]);
  servoAngle[channel] = angle;
  int pulse = map(angle, 0, 180, SERVO_MIN, SERVO_MAX);
  pwm.setPWM(channel, 0, pulse);

  Serial.print("Servo ");
  Serial.print(channel);
  Serial.print(" = ");
  Serial.println(angle);
}

void handleRoot() {
  addCorsHeaders();
  server.send_P(200, "text/html; charset=utf-8", INDEX_HTML);
}

void handleStatus() {
  String body = "{\"ready\":true,\"ip\":\"" + currentIp() + "\",\"angles\":" + anglesJson() + "}";
  sendJson(200, body);
}

void handleServo() {
  int channel = -1;
  int angle = -1;
  String body = server.arg("plain");

  if (!parseIntField(body, "channel", channel) || !parseIntField(body, "angle", angle)) {
    sendJson(400, "{\"error\":\"Missing or invalid channel/angle\"}");
    return;
  }
  if (channel < 0 || channel >= NUM_SERVOS) {
    sendJson(400, "{\"error\":\"Channel must be 0 to 5\"}");
    return;
  }
  if (angle < 0 || angle > 180) {
    sendJson(400, "{\"error\":\"Angle must be 0 to 180\"}");
    return;
  }

  moveServo(channel, angle);
  String response = "{\"ok\":true,\"channel\":" + String(channel) + ",\"angle\":" + String(servoAngle[channel]) + "}";
  sendJson(200, response);
}

void handleHome() {
  for (int i = 0; i < NUM_SERVOS; i++) {
    moveServo(i, 90);
    delay(120);
  }
  sendJson(200, "{\"ok\":true,\"message\":\"تم تحريك الذراع لوضع البداية\",\"angles\":" + anglesJson() + "}");
}

void handleOpen() {
  moveServo(GRIPPER, minAngle[GRIPPER]);
  sendJson(200, "{\"ok\":true,\"message\":\"تم فتح القبّاضة\"}");
}

void handleClose() {
  moveServo(GRIPPER, maxAngle[GRIPPER]);
  sendJson(200, "{\"ok\":true,\"message\":\"تم إغلاق القبّاضة\"}");
}

void handleOptions() {
  addCorsHeaders();
  server.send(204);
}

void connectToNetwork() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to Wi-Fi");

  unsigned long started = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - started < 20000) {
    delay(400);
    Serial.print('.');
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("Connected to router.");
    Serial.print("Open the control page at: http://");
    Serial.println(WiFi.localIP());
    return;
  }

  Serial.println("Wi-Fi connection failed; starting setup access point.");
  WiFi.disconnect(true);
  WiFi.mode(WIFI_AP);
  WiFi.softAP(AP_SSID, AP_PASSWORD);
  Serial.print("Connect to Wi-Fi network: ");
  Serial.println(AP_SSID);
  Serial.print("Then open: http://");
  Serial.println(WiFi.softAPIP());
}

void setupRoutes() {
  server.on("/", HTTP_GET, handleRoot);
  server.on("/api/status", HTTP_GET, handleStatus);
  server.on("/api/servo", HTTP_POST, handleServo);
  server.on("/api/home", HTTP_POST, handleHome);
  server.on("/api/gripper/open", HTTP_POST, handleOpen);
  server.on("/api/gripper/close", HTTP_POST, handleClose);

  server.onNotFound([]() {
    if (server.method() == HTTP_OPTIONS) {
      handleOptions();
      return;
    }
    sendJson(404, "{\"error\":\"Not found\"}");
  });
}

void setup() {
  Serial.begin(115200);
  delay(300);

  Wire.begin(SDA_PIN, SCL_PIN);
  pwm.begin();
  pwm.setOscillatorFrequency(27000000);
  pwm.setPWMFreq(SERVO_FREQ);
  delay(300);

  // ابدأ بوضع متوسط ضمن الحدود المحددة لكل مفصل.
  for (int i = 0; i < NUM_SERVOS; i++) {
    moveServo(i, 90);
    delay(120);
  }

  connectToNetwork();
  setupRoutes();
  server.begin();
  Serial.println("Web control server started on port 80.");
}

void loop() {
  server.handleClient();
}
