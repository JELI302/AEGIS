# AEGIS – Agentic AI-Powered Disaster Assessment & Response System

**PromptWars × TechSpark Hackathon Prototype**  
Aligned with **ISRO's Disaster Management Support Programme (DMSP)** and **Earth Observation (EO)** missions.

## Quick Start (Runs Immediately)
1. **Direct Launch**: Double-click `index.html` (or open it in Chrome/Edge/Firefox). Everything runs offline with realistic Chennai / Adyar River flood telemetry, live georeferencing math, interactive video analytics, and mock AI agent reasoning.
2. **With PWA Service Worker & Local Server** (optional): Serve the folder over HTTP using any static server (e.g., VS Code Live Server, `npx serve .`, or `python -m http.server 8080`) so `sw.js` registers for full offline PWA caching.
3. **Live Gemini 2.5 Flash Reasoning** (optional): Copy `.env.example` or edit `env.js` to set `window.AEGIS_ENV.GEMINI_API_KEY = "YOUR_KEY"`, or click **🔑 Gemini Key** in the top bar.

## Key Files
- `index.html` — Command Center shell, sidebar navigation (15 tabs), Glossary drawer, Modals, Printable SITREP support
- `manifest.json` & `sw.js` — Progressive Web App manifest & Service Worker offline cache
- `js/geo-math.js` — Live Pinhole Camera Model, Brown-Conrady undistortion, 3D Attitude Rotation, Ray-Ground Intersection, Uncertainty Ellipses, GNSS Fallback, GCP Calibration & Haversine Error Engine
- `js/demo-data.js` — Chennai / Adyar River Flood demo dataset (40 detections, 3 rescue-critical survivors, 4 priority zones, hospitals, shelters, schools, elderly home, roads, 3 GCPs, 5 citizen reports, 16 ground-truth checkpoints)
- `js/video-analytics.js` — UAV flood video canvas + uploaded MP4/WebM overlay, Privacy Mode, Edge INT8 stats, `MediaRecorder` export & YOLOv8n+ONNX Python script
- `js/map-engine.js` — Leaflet map with offline procedural tiles, 13 toggleable layers, Before/After swipe, 3D rising-water terrain view, Drone Swarm planner & Mission Playback
- `js/agents.js` — 12-Agent sequential pipeline, Critic Debate, Prioritization sliders, Resource Optimizer vs Naive baseline, Vehicle Recommender, Shelter Balancer & Explainability Replay
- `js/tabs-core.js` & `js/tabs-ops.js` — All 15 interactive command-center views
