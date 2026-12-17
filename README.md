# CleanWater Watch — Community Water Quality Reporting Portal

Full Stack Development Final Project aligned with **United Nations SDG 6: Clean Water and Sanitation**.

## Overview

CleanWater Watch is a lightweight full-stack web application that enables local residents to report unsafe drinking water, contamination, or pipeline leaks, view ward-level water quality statistics, receive immediate household water safety precautions, and track municipal inspection updates in real time.

## Key Features

- **User Registration & Role-Based Authentication**: Residents can register and sign in using `scrypt`-hashed passwords and HMAC-signed `HttpOnly` session cookies. Municipal inspectors have dedicated access to update inspection status.
- **Community Water Quality Dashboard**: Displays live counts (Total, Pending, Inspecting, Resolved), ward-wise active vs. total issue breakdown, issue category distribution, and recent tickets.
- **Water Issue Reporting & Ticket Generation**: Authenticated users submit structured reports (ward, water source type, landmark, issue type, severity, observation details) and immediately receive a tracking code (e.g., `CW-1008`) along with tailored safety precautions.
- **Public Reports Feed, Filtering & Community Confirmation**: Residents can search and filter reports by ward, status, or severity, view inspector field notes, and click **Confirm Issue** to verify recurring neighborhood problems without creating duplicate tickets.
- **Safe Water Guidelines & Testing Directory**: Provides practical household water treatment steps (settling, boiling, chlorination) per issue type and municipal testing laboratory contacts.
- **Account & Role Management**: Signed-in Citizens and Inspectors can view and update their profile details (name, email, ward/department, password), and Inspectors can view and edit Citizen/Inspector accounts from the directory.

## Technology Stack

- **Frontend**: HTML5, CSS3, Vanilla JavaScript
- **Backend**: Node.js, Express.js (REST API)
- **Database**: SQLite (via Node.js built-in `node:sqlite`)
- **Security**: `crypto.scryptSync` password hashing, HMAC-SHA256 signed session cookies

## Project Structure

```text
cleanwater-watch/
├── server.js          # Express server, auth middleware, and REST API routes
├── db.js              # SQLite schema initialization and realistic seed data
├── package.json       # Project metadata and Express dependency
├── public/
│   ├── index.html     # Application views and modals
│   ├── styles.css     # Clean, accessible civic portal styling
│   └── app.js         # Client-side state, API integration, and DOM rendering
├── screenshots/       # Application screenshots for documentation

```

## Running Locally

Requires **Node.js v22.5+** (tested on Node v24.13.1).

```bash
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000) in your browser.
Public Domain: https://cleanwater-watch.onrender.com

### Demo Accounts

- **Citizen**: `ananya@example.com` / `citizen123`
- **Municipal Inspector**: `inspector@cleanwater.org` / `inspector123`

## Screenshots

- Dashboard: `screenshots/01_dashboard.png`
- Water Reports & Safety Advice: `screenshots/02_reports.png`
- Report Submission Confirmation: `screenshots/03_submit_report.png`
- Safe Water Guidelines: `screenshots/04_safety_guide.png`
- Inspector Status Update: `screenshots/05_inspector_update.png`
