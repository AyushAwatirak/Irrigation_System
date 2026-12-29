<<<<<<< HEAD
<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/23fe7da8-967d-4ab6-aa97-be7846acedee

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`
=======
# 🌱 AgroFlow — Smart Irrigation & Multi-Zone Farm Automation System

**AgroFlow** is an end-to-end IoT and AgriTech solution designed for automated, precision irrigation in remote agricultural fields. Combining deterministic edge control on **ESP32**, off-grid **4G LTE (A7670C)** connectivity, **ESP-NOW** multi-zone mesh scalability, and a real-time **Firebase** web/mobile dashboard, it eliminates manual valve switching and prevents water wastage.

## ✨ Key Features
- **Deterministic Edge Automation:** Runs local threshold-based irrigation logic on ESP32 so watering works reliably even if internet connectivity drops.
- **Off-Grid 4G Connectivity:** Uses an **A7670C 4G LTE module** to sync sensor telemetry and receive remote pump/valve commands without needing farm Wi-Fi.
- **Multi-Zone Scalability (ESP-NOW):** Supports up to **5+ wireless field zones** communicating with the main ground station via low-power ESP-NOW.
- **Real-Time Environmental Sensing:** Tracks volumetric soil moisture along with ambient temperature and humidity (**AHT20** sensor).
- **Solar & 12V Battery Ready:** Engineered for continuous field deployment using solar charging and 12V solenoid valve actuation.
- **Live Farmer Dashboard:** Built with React, TypeScript, and Firebase for real-time zone monitoring, manual overrides, and irrigation logs.

## 🛠️ Tech Stack & Hardware
- **Microcontroller & Wireless:** ESP32, ESP-NOW, A7670C 4G LTE Modem
- **Sensors & Actuators:** Capacitive Soil Moisture Sensors, AHT20 (Temp & Humidity), 12V Solenoid Valves, Relay Module
- **Power:** Solar Panel + 12V Battery Management
- **Firmware:** C / C++ (Arduino IDE / PlatformIO)
- **Frontend & Backend:** React, TypeScript, Vite, Firebase Realtime Database / Firestore
>>>>>>> d05f0385f0db54b8ee5ed460d40fa245fe03d67a
"#Irrigation_System"
