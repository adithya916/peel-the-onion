# TOR Unveil - Peel the Onion

**Forensic Analysis System**

> **Rebuild in progress.** This project is being reworked day-by-day to replace fabricated/placeholder analysis logic with real implementations and a real database. The sections below describe the pre-rebuild state and are being corrected as each day lands; treat anything not yet matching the code as aspirational until the Day 7 rewrite of this document.

A TOR network traffic-analysis demo that correlates captured traffic patterns between two vantage points and visualizes live TOR relay data.

## Project Overview

TOR Unveil is a full-stack web application that provides:
- **Automated TOR Node Collection**: Real-time data from Onionoo API
- **Traffic Analysis**: PCAP file upload and parsing
- **Statistical Correlation**: Pearson correlation analysis between entry/exit nodes
- **Network Topology Visualization**: Interactive canvas-based node graph
- **Forensic Reporting**: JSON export (PDF export is not implemented, despite earlier docs claiming it)
- **Professional UI**: Dark-mode cybersecurity-themed interface

## Architecture

### Tech Stack
- **Frontend**: React + TypeScript, Wouter routing, TanStack Query
- **Backend**: Express.js + TypeScript
- **UI Components**: Shadcn UI with Tailwind CSS
- **Data Storage**: In-memory storage (MemStorage) — being replaced with SQLite via Drizzle ORM (Day 2 of the rebuild)
- **Visualization**: Canvas API for network topology
- **External API**: Onionoo (TOR Project API)

### Key Features

1. **Dashboard**
   - Real-time metrics (total nodes, correlations, confidence scores)
   - Recent correlation analysis results
   - Quick action buttons
   - Node distribution charts (not yet wired up — `recharts` is a dependency but unused as of pre-rebuild; landing Day 5)

2. **Data Collection**
   - Automated TOR relay data collection from Onionoo API
   - Categorization into Entry/Guard, Middle, and Exit nodes
   - Searchable and filterable node database
   - Real-time node statistics

3. **Traffic Analysis**
   - PCAP file upload with drag-and-drop
   - Packet parsing and timing analysis — **pre-rebuild: fabricated** (`Math.random()`-generated packet counts/sizes/timing, and an invented "extracted credentials" narrative that does not reflect real file contents). Being replaced Day 3 with a real classic-pcap binary parser and Day 5 UI cleanup that removes the fabricated-findings panels entirely.
   - Flow statistics and metadata extraction
   - Upload history tracking

4. **Node Correlation**
   - Statistical correlation — **pre-rebuild: not actually Pearson correlation** despite the label; it's a variance/coefficient-of-variation heuristic with random jitter, and entry/exit node pairing is random. Being redesigned Day 4 as a two-vantage-point upload with a real Pearson coefficient computed from real parsed timing/size series, explicitly framed as a technique demo rather than real-world deanonymization.
   - Confidence scoring (High/Medium/Low)

5. **Network Topology**
   - Interactive canvas visualization
   - Color-coded node types
   - Zoom and pan controls
   - Real-time node statistics

6. **Forensic Reports**
   - Comprehensive analysis reports
   - Multiple report types (Full/Summary/Node-Specific)
   - JSON export functionality
   - Correlation and node data aggregation

## API Endpoints

### Statistics
- `GET /api/stats` - Dashboard statistics

### TOR Nodes
- `GET /api/tor-nodes` - Get all nodes
- `POST /api/tor-nodes/collect` - Collect from Onionoo API

### Traffic Flows
- `GET /api/traffic-flows` - Get all uploaded flows
- `POST /api/traffic-flows/upload` - Upload PCAP file

### Correlations
- `GET /api/correlations` - Get all correlations
- `GET /api/correlations/recent` - Get recent correlations
- `GET /api/correlations/metrics` - Get correlation metrics

### Reports
- `GET /api/reports` - Get all reports
- `POST /api/reports/generate` - Generate new report
- `GET /api/reports/:id/export` - Export report as JSON

## Data Model

### TOR Node
- fingerprint, nickname, IP address, port
- node type (entry/middle/exit)
- flags, bandwidth, country
- metadata

### Traffic Flow
- file name, upload timestamp
- packet count, total size, duration
- parsed packet data and timing series

### Correlation
- entry node ID, exit node ID
- traffic flow ID
- correlation score (0-100)
- confidence level (high/medium/low)
- analysis metadata

### Forensic Report
- title, type, generation timestamp
- node count, correlation count
- average confidence
- comprehensive data export

## Design Guidelines

The UI follows professional cybersecurity dashboard patterns:
- **Colors**: Blue primary (#3b82f6), dark backgrounds
- **Typography**: Inter (sans), JetBrains Mono (mono)
- **Components**: Shadcn UI with custom theming
- **Spacing**: Consistent 8px grid system
- **Interactions**: Hover elevations, smooth transitions
- **Dark Mode**: Full support with theme toggle

## Development

### Running the Application
```bash
npm run dev
```

Server runs on: http://localhost:5000

### Project Structure
```
/client
  /src
    /components   # Reusable UI components
    /pages        # Route pages
    /lib          # Utilities
/server
  index.ts        # Express server
  routes.ts       # API endpoints
  storage.ts      # Data storage layer
/shared
  schema.ts       # Data models and types
```

## Future Enhancements

- Machine learning-based DeepCorr CNN model
- Real-time PCAP capture (not just upload)
- PDF report generation
- Advanced filtering and search
- Distributed correlation pipeline
- TOR Shadow simulator integration

---

**Status**: Mid-rebuild — see the rebuild plan for the current day-by-day status. Not production ready yet.
