Robotic Arm Hand-Control package

1. Upload ESP32_Robotic_Arm_WebControl.ino to the ESP32, set your Wi-Fi SSID/password, and install Adafruit PWM Servo Driver Library.
2. On the computer with the webcam, install Node.js 18 or newer.
3. Open a terminal in this folder and run: node local-bridge.js
4. Open http://127.0.0.1:8765 in Chrome/Edge.
5. Enter the ESP32 LAN IP shown in Arduino Serial Monitor, connect, then allow camera permission and start hand control.

See LOCAL_CAMERA_SETUP.md for details and safety notes.
