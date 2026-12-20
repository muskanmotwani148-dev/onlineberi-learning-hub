ONLINEBERRY ADMIN DASHBOARD
===========================

Start locally
-------------
1. Extract the full OnlineBeri_Premium folder from the ZIP.
2. Double-click start_dashboard.bat. Python 3 must be installed.
3. The dashboard opens at http://127.0.0.1:8765/dashboard.html.
4. On first open, create an admin password (10+ characters). Later visits use Admin login.
5. Open the learning hub at http://127.0.0.1:8765/ and use its normal 7-step flow.
6. Keep the server window running while visitor progress is being recorded. Press Ctrl+C in it to stop.

The dashboard records session name, city, platform, guide, current step, channel self-confirmations, and last activity. Data is saved in data/onlineberi-dashboard.sqlite3 beside this file and is not included in the ZIP.

Important deployment note
-------------------------
The default server listens only on this computer (127.0.0.1). For visitors on other devices to appear here, deploy the site and server on a private HTTPS host, keep the SQLite data directory persistent, and configure ONLINEBERRY_HOST / ONLINEBERRY_PORT for that host. Do not expose the local server directly to the public internet. The dashboard labels social actions as self-confirmed because a site cannot verify whether a visitor subscribed or followed an external channel.
