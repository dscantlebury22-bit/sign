# Reception Sign-in & Time Tracker

A web-based sign-in/sign-out app for **reception use on a tablet**: track **staff hours** for payroll and **visitor sign-in** for fire safety. Managers get a separate portal to log in and download timesheets.

**Quick start:** Push this repo to GitHub, then deploy to [Fly.io](https://fly.io) (see [Deploy on Fly.io](#deploy-on-flyio) below).

## Features

- **Staff (payroll)**  
  - Who’s working now  
  - One-tap Clock in / Clock out per staff member  
  - Add/remove staff  
  - Today’s (or this week’s) time log  
  - Monthly payroll timesheet (manager only)

- **Visitors (fire safety)**  
  - Visitor sign-in: name + optional company  
  - “Currently in the building” list with Sign out  
  - Today’s visitor log  
  - Visitor log export by date range (manager only)

- **Manager portal**  
  - Log in with password  
  - Download **staff timesheet** (Excel) for a chosen month → send to payroll  
  - Download **visitor log** (Excel) for a date range → fire safety records  

## Run the app

1. Install dependencies (use `python3 -m pip` if `pip` isn’t on your PATH):

   ```bash
   cd staff-time-tracker
   python3 -m pip install -r requirements.txt
   ```

2. (Optional) Set a manager password and secret key:

   ```bash
   export MANAGER_PASSWORD="your-secure-password"
   export SECRET_KEY="your-random-secret-key"
   ```

   If you don’t set them, the default manager password is `manager` (change this in production).

3. Start the server (runs on port **5001** by default to avoid conflict with macOS AirPlay on 5000):

   ```bash
   python3 server.py
   ```

   To use a different port: `PORT=8080 python3 server.py`

4. Open in a browser:
   - **Reception (tablet):** **http://localhost:5001**
   - **Manager portal:** **http://localhost:5001/manager**

5. On a tablet (e.g. iPad): use the same URL over your Wi‑Fi (e.g. `http://YOUR_COMPUTER_IP:5001`). In Safari, use **Share → Add to Home Screen** for an app-like experience.

## Data

- Data is stored in **data.json** (staff, entries, active clock-ins, visits).
- Reception and manager portal both use this file; no separate database.

## Deploy on Fly.io

1. **Push to GitHub** (if you haven’t already):
   ```bash
   cd staff-time-tracker
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/staff-time-tracker.git
   git push -u origin main
   ```

2. Install [flyctl](https://fly.io/docs/hands-on/install-flyctl/) and log in:
   ```bash
   brew install flyctl   # or see link above
   fly auth login
   ```

3. From the project directory, create the app and volume (use one region, e.g. `lhr`):
   ```bash
   cd staff-time-tracker
   fly launch --no-deploy --name staff-time-tracker --region lhr
   fly volumes create staff_time_data --size 1 --region lhr
   ```

4. Set secrets (required for production):
   ```bash
   fly secrets set MANAGER_PASSWORD="your-secure-password"
   fly secrets set SECRET_KEY="$(openssl rand -hex 32)"
   ```

5. Deploy:
   ```bash
   fly deploy
   ```

6. Open your app at **https://staff-time-tracker.fly.dev** (reception at `/`, manager at `/manager`).  
   To redeploy after changes: push to GitHub, then run `fly deploy` from the project directory.

## Files

- **index.html** – Reception UI (Staff and Visitors tabs)
- **styles.css** – Layout and tablet-friendly styles
- **app.js** – Staff/visitor logic and API calls
- **server.py** – Backend: API, visit in/out, manager auth, Excel exports
- **requirements.txt** – flask, openpyxl, gunicorn
- **entec-logo.png** – Header logo (replace with your own; a small placeholder is included)
- **Dockerfile**, **fly.toml** – For deployment on Fly.io
