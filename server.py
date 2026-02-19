"""
Staff Time Tracker – backend server.
Reception: staff & visitor sign in/out. Manager portal: login and download timesheets.
Run: python3 server.py
Then open http://localhost:5001 (reception) or http://localhost:5001/manager (managers).
Use PORT=8080 to use a different port (default 5001 avoids macOS AirPlay on 5000).
"""

import calendar
import json
import os
import secrets
from collections import defaultdict
from datetime import datetime
from functools import wraps
from io import BytesIO

from flask import Flask, jsonify, request, send_file, session, redirect
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment, Border, Side, PatternFill
from openpyxl.utils import get_column_letter

app = Flask(__name__, static_folder=".", static_url_path="")
app.secret_key = os.environ.get("SECRET_KEY", secrets.token_hex(32))
app.config["PERMANENT_SESSION_LIFETIME"] = 86400 * 7  # 7 days when session.permanent = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
DATA_DIR = os.environ.get("DATA_DIR", os.path.dirname(os.path.abspath(__file__)))
DATA_FILE = os.path.join(DATA_DIR, "data.json")
MANAGER_PASSWORD = os.environ.get("MANAGER_PASSWORD", "manager")  # Change in production


def load_data():
    if not os.path.exists(DATA_FILE):
        return {"staff": [], "entries": [], "active": {}, "visits": [], "formerStaff": []}
    with open(DATA_FILE, "r", encoding="utf-8") as f:
        data = json.load(f)
    if "visits" not in data:
        data["visits"] = []
    if "formerStaff" not in data:
        data["formerStaff"] = []
    return data


def save_data(data):
    with open(DATA_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)


def manager_required(f):
    @wraps(f)
    def wrapped(*args, **kwargs):
        if not session.get("manager_logged_in"):
            if request.is_json or request.accept_mimetypes.best == "application/json":
                return jsonify({"error": "Login required"}), 401
            return redirect("/manager")
        return f(*args, **kwargs)
    return wrapped


@app.route("/")
def index():
    return send_file("index.html")


@app.route("/manager")
def manager_page():
    return send_file("manager.html")


@app.route("/api/data", methods=["GET"])
def get_data():
    data = load_data()
    return jsonify(data)


@app.route("/api/data", methods=["POST"])
def post_data():
    data = request.get_json()
    if not data or not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON"}), 400
    current = load_data()
    staff = data.get("staff", current.get("staff", []))
    incoming_entries = data.get("entries", current.get("entries", []))
    current_entries = current.get("entries", [])
    # Never replace entries with a smaller set – preserves sign-in history when staff are removed
    if len(incoming_entries) >= len(current_entries):
        entries = incoming_entries
    else:
        entries = current_entries
    active = data.get("active", current.get("active", {}))
    incoming_visits = data.get("visits", current.get("visits", []))
    current_visits = current.get("visits", [])
    if len(incoming_visits) >= len(current_visits):
        visits = incoming_visits
    else:
        visits = current_visits
    incoming_former = data.get("formerStaff", current.get("formerStaff", []))
    current_former = current.get("formerStaff", [])
    # Merge formerStaff: keep all we have, add any from client by id
    current_former_ids = {s["id"] for s in current_former}
    former_staff = list(current_former)
    for s in incoming_former:
        if s.get("id") and s["id"] not in current_former_ids:
            former_staff.append(s)
            current_former_ids.add(s["id"])
    save_data({"staff": staff, "entries": entries, "active": active, "visits": visits, "formerStaff": former_staff})
    return jsonify({"ok": True})


@app.route("/api/visit/in", methods=["POST"])
def visit_in():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    if not name:
        return jsonify({"error": "Name required"}), 400
    current = load_data()
    visits = current.get("visits", [])
    visit_id = "v_" + str(int(datetime.now().timestamp() * 1000)) + "_" + secrets.token_hex(4)
    in_ts = int(datetime.now().timestamp() * 1000)
    visits.append({
        "id": visit_id,
        "name": name,
        "company": (data.get("company") or "").strip(),
        "in": in_ts,
        "out": None,
        "duration": None,
    })
    save_data({**current, "visits": visits})
    return jsonify({"ok": True, "visit": {"id": visit_id, "name": name, "in": in_ts}})


@app.route("/api/visit/out", methods=["POST"])
def visit_out():
    data = request.get_json() or {}
    visit_id = (data.get("visitId") or data.get("id") or "").strip()
    if not visit_id:
        return jsonify({"error": "Visit ID required"}), 400
    current = load_data()
    visits = current.get("visits", [])
    out_ts = int(datetime.now().timestamp() * 1000)
    for v in visits:
        if v.get("id") == visit_id and v.get("out") is None:
            v["out"] = out_ts
            v["duration"] = out_ts - v.get("in", out_ts)
            save_data({**current, "visits": visits})
            return jsonify({"ok": True})
    return jsonify({"error": "Visit not found or already signed out"}), 404


@app.route("/api/manager/status", methods=["GET"])
def api_manager_status():
    return jsonify({"logged_in": bool(session.get("manager_logged_in"))})


@app.route("/api/manager/login", methods=["POST"])
def api_manager_login():
    data = request.get_json() or {}
    password = (data.get("password") or "").strip()
    if password == MANAGER_PASSWORD:
        session["manager_logged_in"] = True
        session.permanent = True
        return jsonify({"ok": True})
    return jsonify({"error": "Incorrect password"}), 401


@app.route("/manager/logout")
def manager_logout():
    session.pop("manager_logged_in", None)
    return redirect("/manager")


def _parse_month_arg():
    """Get (year, month) from query ?month=YYYY-MM; default current month."""
    arg = request.args.get("month", "").strip()
    if not arg:
        now = datetime.now()
        return now.year, now.month
    try:
        parts = arg.split("-")
        if len(parts) == 2:
            y, m = int(parts[0]), int(parts[1])
            if 1 <= m <= 12 and 2000 <= y <= 2100:
                return y, m
    except (ValueError, TypeError):
        pass
    now = datetime.now()
    return now.year, now.month


@app.route("/export/excel")
@manager_required
def export_excel():
    data = load_data()
    department = request.args.get("department", "").strip()
    all_staff = data.get("staff", [])
    former_staff = data.get("formerStaff", [])
    # Include former (removed) staff so their sign-in history is kept in exports
    all_staff_with_former = list(all_staff) + list(former_staff)
    if department == "Sound":
        allowed_ids = {s["id"] for s in all_staff_with_former if (s.get("department") or "Sound") == "Sound"}
        staff_list = {s["id"]: s["name"] for s in all_staff_with_former if s["id"] in allowed_ids}
        entries = [e for e in data.get("entries", []) if e.get("staffId") in allowed_ids]
        dept_suffix = " (Sound)"
    elif department == "Lighting":
        allowed_ids = {s["id"] for s in all_staff_with_former if s.get("department") == "Lighting"}
        staff_list = {s["id"]: s["name"] for s in all_staff_with_former if s["id"] in allowed_ids}
        entries = [e for e in data.get("entries", []) if e.get("staffId") in allowed_ids]
        dept_suffix = " (Lighting)"
    else:
        staff_list = {s["id"]: s["name"] for s in all_staff_with_former}
        entries = data.get("entries", [])
        dept_suffix = ""
    year, month = _parse_month_arg()
    month_name = datetime(year, month, 1).strftime("%B %Y")
    days_in_month = calendar.monthrange(year, month)[1]
    month_start_ts = int(datetime(year, month, 1).timestamp() * 1000)
    month_end_ts = int(datetime(year, month, days_in_month, 23, 59, 59).timestamp() * 1000)

    wb = Workbook()
    thin = Side(style="thin")
    header_fill = PatternFill(start_color="D9E1F2", end_color="D9E1F2", fill_type="solid")
    staff_by_id = {s["id"]: s for s in all_staff_with_former}
    sorted_entries = [e for e in entries if month_start_ts <= e.get("in", 0) <= month_end_ts]
    sorted_entries.sort(key=lambda e: (e.get("in", 0), staff_list.get(e.get("staffId"), "")))
    staff_order = [s["id"] for s in all_staff_with_former if s["id"] in staff_list]
    for sid in list(staff_list):
        if sid not in staff_order:
            staff_order.append(sid)

    # —— Sheet 1: Grid – dates down the left, names across the top ——
    grid_sheet = wb.active
    grid_sheet.title = (month_name[:3] + " " + str(year))[:31]
    grid_sheet.cell(row=1, column=1, value=f"{month_name} – Wages{dept_suffix}")
    grid_sheet.cell(row=1, column=1).font = Font(bold=True, size=14)
    grid_sheet.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(staff_order) + 1)
    grid_sheet.cell(row=2, column=1, value="Date")
    grid_sheet.cell(row=2, column=1).font = Font(bold=True)
    grid_sheet.cell(row=2, column=1).fill = header_fill
    grid_sheet.cell(row=2, column=1).border = Border(left=thin, right=thin, top=thin, bottom=thin)
    for col, sid in enumerate(staff_order, 1):
        c = grid_sheet.cell(row=2, column=col + 1, value=staff_list.get(sid, "Unknown"))
        c.font = Font(bold=True)
        c.fill = header_fill
        c.border = Border(left=thin, right=thin, top=thin, bottom=thin)
    # Build (day, staff_id) -> list of "HH:MM - HH:MM" strings
    cell_text = defaultdict(list)
    for e in sorted_entries:
        dt_in = datetime.fromtimestamp(e["in"] / 1000) if e.get("in") else None
        dt_out = datetime.fromtimestamp(e["out"] / 1000) if e.get("out") else None
        if not dt_in:
            continue
        day = dt_in.day
        sid = e.get("staffId")
        if sid not in staff_list:
            continue
        t_in = dt_in.strftime("%H:%M") if dt_in else ""
        t_out = dt_out.strftime("%H:%M") if dt_out else ""
        cell_text[(day, sid)].append("{} - {}".format(t_in, t_out))
    for row_idx, day in enumerate(range(1, days_in_month + 1), 3):
        date_label = datetime(year, month, day).strftime("%a %d %b")
        grid_sheet.cell(row=row_idx, column=1, value=date_label)
        grid_sheet.cell(row=row_idx, column=1).border = Border(left=thin, right=thin, top=thin, bottom=thin)
        for col_idx, sid in enumerate(staff_order, 1):
            parts = cell_text.get((day, sid), [])
            val = "\n".join(parts) if parts else ""
            grid_sheet.cell(row=row_idx, column=col_idx + 1, value=val or None)
            grid_sheet.cell(row=row_idx, column=col_idx + 1).alignment = Alignment(wrap_text=True, vertical="top")
            grid_sheet.cell(row=row_idx, column=col_idx + 1).border = Border(left=thin, right=thin, top=thin, bottom=thin)
    grid_sheet.column_dimensions["A"].width = 12
    for col in range(2, len(staff_order) + 2):
        grid_sheet.column_dimensions[get_column_letter(col)].width = 14

    # —— Sheet 2: Time log (Time in, Time out per session) ——
    log_sheet = wb.create_sheet("Time log", 1)
    log_sheet.cell(row=1, column=1, value=f"{month_name} – Time in / Time out{dept_suffix}")
    log_sheet.cell(row=1, column=1).font = Font(bold=True, size=14)
    log_sheet.merge_cells(start_row=1, start_column=1, end_row=1, end_column=6)
    log_headers = ["Staff name", "Department", "Date", "Time in", "Time out", "Duration (hours)"]
    for col, h in enumerate(log_headers, 1):
        c = log_sheet.cell(row=2, column=col, value=h)
        c.font = Font(bold=True)
        c.fill = header_fill
        c.border = Border(left=thin, right=thin, top=thin, bottom=thin)
    for i, e in enumerate(sorted_entries, 3):
        sid = e.get("staffId")
        name = staff_list.get(sid, "Unknown")
        st = staff_by_id.get(sid) or {}
        dept = st.get("department") or "Sound"
        ts_in = e.get("in", 0)
        ts_out = e.get("out", 0)
        duration_hours = round((e.get("duration", 0) or 0) / 3_600_000, 2)
        dt_in = datetime.fromtimestamp(ts_in / 1000) if ts_in else None
        dt_out = datetime.fromtimestamp(ts_out / 1000) if ts_out else None
        date_str = dt_in.strftime("%Y-%m-%d") if dt_in else ""
        time_in = dt_in.strftime("%H:%M") if dt_in else ""
        time_out = dt_out.strftime("%H:%M") if dt_out else ""
        log_sheet.cell(row=i, column=1, value=name)
        log_sheet.cell(row=i, column=2, value=dept)
        log_sheet.cell(row=i, column=3, value=date_str)
        log_sheet.cell(row=i, column=4, value=time_in)
        log_sheet.cell(row=i, column=5, value=time_out)
        log_sheet.cell(row=i, column=6, value=duration_hours)
        log_sheet.cell(row=i, column=6).number_format = "0.00"
        for c in range(1, 7):
            log_sheet.cell(row=i, column=c).border = Border(left=thin, right=thin, top=thin, bottom=thin)
    log_sheet.column_dimensions["A"].width = 22
    log_sheet.column_dimensions["B"].width = 10
    log_sheet.column_dimensions["C"].width = 12
    log_sheet.column_dimensions["D"].width = 10
    log_sheet.column_dimensions["E"].width = 10
    log_sheet.column_dimensions["F"].width = 14

    # —— Sheet 3: Summary (total hours per staff for the month) ——
    summary_sheet = wb.create_sheet("Summary", 2)
    summary_sheet.cell(row=1, column=1, value=f"{month_name} – Total hours{dept_suffix}")
    summary_sheet.cell(row=1, column=1).font = Font(bold=True, size=14)
    summary_sheet.merge_cells(start_row=1, start_column=1, end_row=1, end_column=2)
    summary_sheet.cell(row=2, column=1, value="Staff name")
    summary_sheet.cell(row=2, column=1).font = Font(bold=True)
    summary_sheet.cell(row=2, column=1).fill = header_fill
    summary_sheet.cell(row=2, column=1).border = Border(left=thin, right=thin, top=thin, bottom=thin)
    summary_sheet.cell(row=2, column=2, value="Total hours")
    summary_sheet.cell(row=2, column=2).font = Font(bold=True)
    summary_sheet.cell(row=2, column=2).fill = header_fill
    summary_sheet.cell(row=2, column=2).border = Border(left=thin, right=thin, top=thin, bottom=thin)
    total_by_staff = {}
    for e in sorted_entries:
        sid = e.get("staffId")
        if sid not in staff_list:
            continue
        duration_hours = (e.get("duration", 0) or 0) / 3_600_000
        total_by_staff[sid] = total_by_staff.get(sid, 0) + duration_hours
    staff_order_summary = [s["id"] for s in all_staff_with_former if s["id"] in staff_list]
    for sid in list(total_by_staff):
        if sid not in staff_order_summary:
            staff_order_summary.append(sid)
    for row_idx, sid in enumerate(staff_order_summary, 3):
        name = staff_list.get(sid, "Unknown")
        total_h = round(total_by_staff.get(sid, 0), 2)
        summary_sheet.cell(row=row_idx, column=1, value=name)
        summary_sheet.cell(row=row_idx, column=2, value=total_h)
        summary_sheet.cell(row=row_idx, column=2).number_format = "0.00"
        for c in range(1, 3):
            summary_sheet.cell(row=row_idx, column=c).border = Border(left=thin, right=thin, top=thin, bottom=thin)
    summary_sheet.column_dimensions["A"].width = 22
    summary_sheet.column_dimensions["B"].width = 14

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    dept_file = "_{}".format(department) if department and department in ("Sound", "Lighting") else ""
    filename = "Wages{}_{}_{:02d}.xlsx".format(dept_file, year, month)
    return send_file(
        buf,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        as_attachment=True,
        download_name=filename,
    )


def _parse_date_range():
    """Get (from_ts, to_ts) from query ?from=YYYY-MM-DD&to=YYYY-MM-DD; default today."""
    from_arg = request.args.get("from", "").strip()
    to_arg = request.args.get("to", "").strip()
    now = datetime.now()
    try:
        if from_arg:
            from_d = datetime.strptime(from_arg, "%Y-%m-%d")
        else:
            from_d = now.replace(hour=0, minute=0, second=0, microsecond=0)
        if to_arg:
            to_d = datetime.strptime(to_arg, "%Y-%m-%d").replace(hour=23, minute=59, second=59, microsecond=999999)
        else:
            to_d = from_d.replace(hour=23, minute=59, second=59, microsecond=999999)
        if from_d <= to_d:
            return int(from_d.timestamp() * 1000), int(to_d.timestamp() * 1000)
    except (ValueError, TypeError):
        pass
    from_d = now.replace(hour=0, minute=0, second=0, microsecond=0)
    to_d = now.replace(hour=23, minute=59, second=59, microsecond=999999)
    return int(from_d.timestamp() * 1000), int(to_d.timestamp() * 1000)


@app.route("/export/visitors")
@manager_required
def export_visitors():
    from_ts, to_ts = _parse_date_range()
    data = load_data()
    visits = [v for v in data.get("visits", []) if v.get("in") and from_ts <= v["in"] <= to_ts]
    visits.sort(key=lambda v: v.get("in", 0))

    wb = Workbook()
    thin = Side(style="thin")
    header_fill = PatternFill(start_color="E8DCC4", end_color="E8DCC4", fill_type="solid")
    ws = wb.active
    ws.title = "Visitor log"
    headers = ["Name", "Company", "Sign in (date)", "Sign in (time)", "Sign out (date)", "Sign out (time)", "Duration (hours)"]
    for col, h in enumerate(headers, 1):
        c = ws.cell(row=1, column=col, value=h)
        c.font = Font(bold=True)
        c.fill = header_fill
        c.border = Border(left=thin, right=thin, top=thin, bottom=thin)
    for i, v in enumerate(visits, 2):
        dt_in = datetime.fromtimestamp(v["in"] / 1000) if v.get("in") else None
        dt_out = datetime.fromtimestamp(v["out"] / 1000) if v.get("out") else None
        duration_h = round((v.get("duration") or 0) / 3_600_000, 2) if v.get("duration") else None
        ws.cell(row=i, column=1, value=v.get("name", ""))
        ws.cell(row=i, column=2, value=v.get("company", ""))
        ws.cell(row=i, column=3, value=dt_in.strftime("%Y-%m-%d") if dt_in else "")
        ws.cell(row=i, column=4, value=dt_in.strftime("%H:%M") if dt_in else "")
        ws.cell(row=i, column=5, value=dt_out.strftime("%Y-%m-%d") if dt_out else "")
        ws.cell(row=i, column=6, value=dt_out.strftime("%H:%M") if dt_out else "")
        ws.cell(row=i, column=7, value=duration_h if duration_h is not None else "")
        for c in range(1, 8):
            ws.cell(row=i, column=c).border = Border(left=thin, right=thin, top=thin, bottom=thin)
    for col in range(1, 8):
        ws.column_dimensions[get_column_letter(col)].width = 16
    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    from_str = datetime.fromtimestamp(from_ts / 1000).strftime("%Y-%m-%d")
    to_str = datetime.fromtimestamp(to_ts / 1000).strftime("%Y-%m-%d")
    filename = "Visitor_log_{}_to_{}.xlsx".format(from_str, to_str)
    return send_file(
        buf,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        as_attachment=True,
        download_name=filename,
    )


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5001))
    print("Starting server at http://localhost:{}".format(port))
    print("  Reception:  http://localhost:{}/".format(port))
    print("  Manager:    http://localhost:{}/manager".format(port))
    app.run(host="0.0.0.0", port=port, debug=False)
