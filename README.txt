**BINWISE | Smart Dustbin | BERV3415**

**How to try without an ESP32**

1. Extract all contents of the ZIP file into a single folder.
2. Open `index.html` using Chrome or Edge. Make sure the `vendor` folder remains in place.
3. The **Demo data** label indicates simulated readings. Change the threshold from 90 to 60 and press **Apply** to see an alert at the 68% reading. Restore it to 90 for an example of a normal state. No commands are sent.
4. Click **History** to review the table, or **Export CSV** for all data in the active mode. Do not use demo readings as actual test results.

**How to use with ESP32 and EMQX Cloud**

1. Use the `SmartBinCloud.ino` firmware provided previously.
2. Click **Connect MQTT**. Enter the **Address** from the EMQX Serverless Overview, for example `abc.emqxsl.com` without `https://`, port, or `/mqtt`. Use `dashboard_dustbin` and the dashboard account's MQTT password. Do not put passwords, `secrets.h`, or firmware files in the website.
3. Press **Connect**. Wait for readings from the ESP32. **MQTT connected** alone does not confirm that data is being received. The **Live** label appears once valid sensor data comes in.
4. To disconnect, click **MQTT connected / MQTT settings**, then **Use demo data**. Every time the page is reopened, it starts in demo mode.
5. If there is no data, check the firmware, account, permissions, and network.
* The broker must support `wss://HOST:8084/mqtt`. The `vendor` folder contains `MQTT.js`.
* The dashboard subscribes to `dustbin/data/sensors`, `dustbin/data/status`, and `dustbin/data/alert`.
* Alert states are determined from the `sensors` JSON to avoid stale alerts.
* If no new sample arrives for 16 seconds, live numbers are cleared.
* The threshold is sent to `dustbin/cmd/threshold` as an integer from 10–100. Confirmation is based on `limit` in the next reading. The setting resets to 90% after the ESP32 resets. Hysteresis is 5 percentage points.
* The lid command shows the servo instruction, not confirmation of its physical position.



**Records**

* History is saved in `localStorage` per host on this browser only. Demo mode is stored separately. Readings taken while the page is closed or offline are not recorded. Stores up to 18,000 samples, subject to browser storage space. Export CSV before switching browsers, moving to GitHub Pages, or clearing site data.
* The CSV contains the receive time in UTC. The table uses local time.
* `fill` and `limit` are in %, `kg` in kilograms, and `cm` in centimeters.
* `open`, `tilt`, and `full` have a value of `1` when active. Failed sensor readings are left blank.

**GitHub Pages**
Upload `index.html`, `style.css`, `script.js`, and the `vendor` folder to the root of the repository. Ensure `index.html` is not saved inside a ZIP subfolder.
Set **Settings > Pages > Deploy from a branch > main > /(root) > Save**.
No Flask, Render, or Python server is required.
