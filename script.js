'use strict';

// ==============================
// DOM helpers and icons
// ==============================

const $ = (id) => document.getElementById(id);
const put = (id, value) => {
  $(id).textContent = value;
};

const iconPaths = {
  brand:
    'M4 8L12 4L20 8L12 12Z M4 12L12 16L20 12 M4 16L12 20L20 16',
  layers:
    'M2 7L12 2L22 7L12 12Z M2 12L12 17L22 12 M2 17L12 22L22 17',
  wifi:
    'M2 8Q12 0 22 8M5 12Q12 6 19 12M8 16Q12 12 16 16M12 20h.1',
  download:
    'M12 3V15M7 10L12 15L17 10M4 15V20H20V15',
  weight:
    'M5 8H19L22 21H2ZM12 8a3 3 0 1 1 .01 0M9 14h6',
  distance:
    'M3 3v18M21 3v18M6 12h12M10 8l-4 4 4 4M14 8l4 4-4 4',
  lid:
    'M4 6H20M9 6V3H15V6M6 9L7 21H17L18 9M10 10v7M14 10v7',
  tilt:
    'M8 4L17 7L13 20L4 17ZM3 7L2 12M20 10L18 17M21 17L22 13',
};

document.querySelectorAll('[data-icon]').forEach((element) => {
  const path = iconPaths[element.dataset.icon];

  element.innerHTML =
    '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" ' +
    'fill="none" stroke="currentColor" stroke-width="1.9" ' +
    'stroke-linecap="round" stroke-linejoin="round">' +
    `<path d="${path}"/></svg>`;
});


// ==============================
// Constants and state
// ==============================

const DATA_TOPIC = 'dustbin/data/';
const THRESHOLD_TOPIC = 'dustbin/cmd/threshold';

const FIELDS = [
  'fill',
  'kg',
  'cm',
  'open',
  'tilt',
  'full',
  'limit',
  'led',
  'raw',
  'zero',
  'factor',
];

const LED_COLORS = {
  green: '#0ba879',
  yellow: '#edaf14',
  purple: '#934ada',
  blue: '#205ee5',
  red: '#de4139',
};

const MAX_ROWS = 18000;

let demo = true;
let client = null;
let last = null;
let records = [];
let storageKey = '';
let errorMessage = '';
let pendingThreshold = null;
let page = 0;
let chartField = 'fill';
let chartPoints = [];
let memoryStorageFailed = false;


// ==============================
// Formatting helpers
// ==============================

const withUnit = (value, unit) => {
  return value == null ? '—' : value + unit;
};

const formatTime = (timestamp) => {
  return new Date(timestamp).toLocaleTimeString('en-GB');
};

const formatDateTime = (timestamp) => {
  return (
    new Date(timestamp).toLocaleDateString('en-GB') +
    ' ' +
    formatTime(timestamp)
  );
};

const getAlerts = (reading) => {
  return [
    reading.full && 'Bin full',
    reading.tilt && 'Tilt detected',
    reading.cm == null && 'Distance unavailable',
    reading.kg == null && 'Scale unavailable',
  ]
    .filter(Boolean)
    .join(' · ');
};


// ==============================
// Local storage and validation
// ==============================

function readStorage(key) {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function saveStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    memoryStorageFailed = true;
  }
}

function isValidReading(reading) {
  return (
    reading &&
    FIELDS.every((field) => Object.hasOwn(reading, field)) &&
    Object.hasOwn(LED_COLORS, reading.led) &&
    typeof reading.led === 'string' &&
    ['open', 'full', 'tilt'].every((field) =>
      [0, 1].includes(reading[field])
    ) &&
    Number.isInteger(reading.limit) &&
    reading.limit >= 10 &&
    reading.limit <= 100 &&
    (reading.fill === null ||
      (Number.isFinite(reading.fill) &&
        reading.fill >= 0 &&
        reading.fill <= 100)) &&
    ['kg', 'raw', 'cm'].every(
      (field) =>
        reading[field] === null || Number.isFinite(reading[field])
    ) &&
    Number.isFinite(reading.zero) &&
    Number.isFinite(reading.factor)
  );
}

function restoreRecords() {
  try {
    const savedRecords = JSON.parse(readStorage(storageKey) || '[]');

    return savedRecords
      .map(([timestamp, ...values]) =>
        Object.fromEntries([
          ['t', timestamp],
          ...FIELDS.map((field, index) => [field, values[index]]),
        ])
      )
      .filter(
        (reading) =>
          isValidReading(reading) && Number.isFinite(reading.t)
      )
      .slice(-MAX_ROWS);
  } catch {
    return [];
  }
}


// ==============================
// Reading data and demo mode
// ==============================

function addReading(reading) {
  last = { t: Date.now() };

  for (const field of FIELDS) {
    last[field] = reading[field];
  }

  records.push(last);

  if (records.length > MAX_ROWS) {
    records.shift();
  }

  if (!demo) {
    // Store compact rows to reduce local storage usage.
    const compactRecords = records.map((record) => [
      record.t,
      ...FIELDS.map((field) => record[field]),
    ]);

    saveStorage(storageKey, JSON.stringify(compactRecords));
    errorMessage = '';
  }

  if (pendingThreshold && last.limit === pendingThreshold.value) {
    pendingThreshold = null;
    put('response', `Threshold confirmed at ${last.limit}%.`);
  }

  drawAll();
}

function createSimulatedReading(fill, limit, isFull) {
  const kg = +(fill * 0.0275).toFixed(3);

  return {
    fill,
    kg,
    cm: 30 - fill * 0.25,
    open: 0,
    tilt: 0,
    full: +isFull,
    limit,
    led: isFull ? 'red' : 'green',
    raw: Math.round(kg * 420500 + 5270),
    zero: 5270,
    factor: 420.5,
  };
}

function resetSession() {
  const previousClient = client;
  client = null;

  if (previousClient) {
    previousClient.end(true);
  }

  last = null;
  pendingThreshold = null;
  errorMessage = '';
  memoryStorageFailed = false;
  page = 0;
  records = [];

  put('response', '');
  $('value').value = 90;
  $('filter').value = '';
  $('pass').value = '';
}

function runDemo() {
  resetSession();
  demo = true;

  const fillValues = [
    21, 21, 23, 24, 24, 30, 31, 30, 32, 33, 38, 40, 40, 39, 42, 43,
    46, 46, 51, 52, 51, 52, 53, 57, 59, 60, 60, 65, 66, 65, 68,
  ];

  records = fillValues.map((fill, index) => ({
    ...createSimulatedReading(fill, 90, false),
    t: Date.now() - (30 - index) * 29000,
  }));

  last = records.at(-1);
  drawAll();
}


// ==============================
// MQTT commands and connection
// ==============================

function connectToMqtt(event) {
  event.preventDefault();

  const host = $('host').value.trim().toLowerCase();
  const validHost =
    /^[a-z0-9.-]+\.(emqxsl\.com|emqx\.cloud|emqx\.com)$/.test(host) &&
    !host.includes('..');

  if (!validHost) {
    put(
      'notice',
      'Enter the EMQX Serverless hostname without a port or https://'
    );
    return;
  }

  if (!window.mqtt) {
    put(
      'notice',
      'Missing vendor/mqtt.min.js. Extract the entire ZIP first.'
    );
    return;
  }

  const password = $('pass').value;
  const username = $('user').value.trim();

  resetSession();
  demo = false;
  storageKey = `binwise-v1:${host}`;

  saveStorage('binwise-host', host);

  records = restoreRecords();
  $('dialog').close();

  errorMessage = 'Connecting to EMQX…';
  drawAll();

  try {
    const mqttClient = mqtt.connect(
      `wss://${host}:8084/mqtt`,
      {
        username,
        password,
        clientId: `binweb_${Math.random().toString(36).slice(2, 12)}`,
        clean: true,
        protocolVersion: 4,
        reconnectPeriod: 5000,
        connectTimeout: 12000,
        resubscribe: false,
      }
    );

    client = mqttClient;

    const showConnectionError = (message) => {
      if (client === mqttClient) {
        errorMessage = message;
        last = null;
        drawAll();
      }
    };

    mqttClient.on('connect', () => {
      if (client !== mqttClient) {
        return;
      }

      showConnectionError('MQTT connected. Waiting for ESP32 readings…');

      const topics = ['sensors', 'status', 'alert'].map(
        (name) => DATA_TOPIC + name
      );

      mqttClient.subscribe(topics, { qos: 0 }, (subscribeError, grants) => {
        const refused =
          !grants || grants.some((grant) => grant.qos === 128);

        if (subscribeError || refused) {
          showConnectionError(
            'Subscription refused. Check dashboard permissions.'
          );
        }
      });
    });

    mqttClient.on('error', () => {
      showConnectionError(
        'MQTT error. Check the broker address and credentials.'
      );
    });

    mqttClient.on('close', () => {
      showConnectionError(
        'MQTT disconnected. Check network and credentials. Retrying…'
      );
    });

    mqttClient.on('message', (topic, data, packet) => {
      if (client !== mqttClient) {
        return;
      }

      if (
        topic === DATA_TOPIC + 'status' &&
        data.toString() === 'offline'
      ) {
        showConnectionError(
          'ESP32 is offline. Waiting for new readings.'
        );
        return;
      }

      // Sensor messages include current alarms; ignore retained alerts.
      if (
        topic !== DATA_TOPIC + 'sensors' ||
        packet.retain ||
        data.length > 1500
      ) {
        return;
      }

      try {
        const reading = JSON.parse(data.toString());

        if (!isValidReading(reading)) {
          throw new Error('Invalid sensor payload');
        }

        if (!last && !pendingThreshold) {
          $('value').value = reading.limit;
        }

        addReading(reading);
      } catch {
        showConnectionError(
          'Invalid sensor payload. Check the firmware.'
        );
      }
    });
  } catch {
    errorMessage = 'Could not open MQTT. Check the hostname.';
    drawAll();
  }
}

function applyThreshold(event) {
  event.preventDefault();

  const value = +$('value').value;

  if (
    !last ||
    pendingThreshold ||
    !Number.isInteger(value) ||
    value < 10 ||
    value > 100
  ) {
    return;
  }

  if (demo) {
    const isFull =
      last.fill >= value ||
      (last.full && last.fill > value - 5);

    addReading(createSimulatedReading(last.fill, value, isFull));
    put('response', 'Demo only. No command sent.');
    return;
  }

  if (!client?.connected) {
    return;
  }

  pendingThreshold = {
    value,
    until: Date.now() + 15000,
  };

  put('response', 'Waiting for ESP32 confirmation…');
  $('apply').disabled = true;

  client.publish(THRESHOLD_TOPIC, String(value), {
    qos: 0,
    retain: false,
  });
}


// ==============================
// Dashboard rendering
// ==============================

function renderMetric(id, unit) {
  put(id, last?.[id] ?? '—');

  if (last?.[id] != null) {
    const unitLabel = document.createElement('span');
    unitLabel.textContent = ` ${unit}`;
    $(id).append(unitLabel);
  }
}

function drawAll() {
  const reading = last;
  const warning = reading ? getAlerts(reading) : errorMessage;

  put('mode', demo ? 'Demo data' : reading ? 'Live' : 'Offline');
  $('mode').classList.toggle('live', !demo && !!reading);

  put(
    'connection',
    demo
      ? 'Connect MQTT'
      : client?.connected
        ? 'MQTT connected'
        : 'MQTT settings'
  );

  put(
    'stamp',
    reading ? `Updated ${formatTime(reading.t)}` : 'No live reading'
  );

  $('banner').hidden = !warning;
  put('banner', warning);

  put('fill', reading?.fill ?? '—');
  put('limit', withUnit(reading?.limit, '%'));

  put(
    'condition',
    !reading
      ? 'Unavailable'
      : reading.full
        ? 'Full'
        : warning
          ? 'Check sensors'
          : 'Normal'
  );

  $('condition').classList.toggle('warn', !!warning);

  $('fluid').style.transform =
    `translateY(${198 - 1.54 * (reading?.fill ?? 0)}px)`;

  $('fluid').style.visibility =
    reading?.fill ? 'visible' : 'hidden';

  $('cover').style.transform = reading?.open
    ? 'translateY(-14px)'
    : 'none';

  $('mark').setAttribute(
    'transform',
    `translate(0 ${198 - 1.54 * (reading?.limit ?? 90)})`
  );
  $('mark').style.visibility = reading ? 'visible' : 'hidden';

  renderMetric('kg', 'kg');
  renderMetric('cm', 'cm');

  put(
    'lid',
    reading ? (reading.open ? 'Open' : 'Closed') : '—'
  );

  put(
    'tilt',
    reading ? (reading.tilt ? 'Detected' : 'Clear') : '—'
  );

  put(
    'led',
    reading
      ? reading.led[0].toUpperCase() + reading.led.slice(1)
      : '—'
  );

  $('dot').style.background = LED_COLORS[reading?.led] || '#ccc';

  put(
    'alarm',
    reading
      ? reading.tilt || reading.full
        ? 'Pulsing'
        : 'Off'
      : '—'
  );

  put(
    'calibration',
    reading
      ? `Raw ADC: ${reading.raw ?? '—'}   ·   Tare: ${reading.zero}   ·   Factor: ${reading.factor} counts/g`
      : 'No reading available.'
  );

  $('apply').disabled = !reading || !!pendingThreshold;

  if (!$('response').textContent) {
    put(
      'response',
      demo
        ? 'Simulated controls only.'
        : '10–100% · Resets to 90% on reboot.'
    );
  }

  put(
    'storage',
    demo
      ? 'Simulation · No live data'
      : memoryStorageFailed
        ? 'Storage full or blocked · Session only'
        : 'Saved in this browser · Up to 18,000 readings'
  );

  $('export').disabled = !records.length;

  if ($('home').hidden) {
    drawTable();
  } else {
    drawChart();
  }
}


// ==============================
// Reading history table
// ==============================

function drawTable() {
  const filteredRecords = records
    .filter((reading) => !$('filter').value || getAlerts(reading))
    .reverse();

  const totalPages = Math.max(
    1,
    Math.ceil(filteredRecords.length / 12)
  );

  page = Math.min(totalPages - 1, page);

  put(
    'scope',
    demo
      ? 'Simulated readings only.'
      : 'Readings received in this browser while connected. Export CSV includes all stored readings.'
  );

  $('rows').replaceChildren();

  const pageRecords = filteredRecords.slice(page * 12, page * 12 + 12);

  for (const reading of pageRecords) {
    const row = $('rows').insertRow();

    const values = [
      formatDateTime(reading.t),
      withUnit(reading.fill, '%'),
      withUnit(reading.kg, ' kg'),
      withUnit(reading.cm, ' cm'),
      reading.open ? 'Open' : 'Closed',
      `${reading.limit}%`,
      getAlerts(reading) || 'Normal',
    ];

    for (const value of values) {
      row.insertCell().textContent = value;
    }
  }

  put(
    'page',
    filteredRecords.length
      ? `${page + 1} / ${totalPages}`
      : 'No readings'
  );

  $('prev').disabled = !page;
  $('next').disabled = page >= totalPages - 1;
}


// ==============================
// CSV export
// ==============================

function exportCsv() {
  const source = demo ? 'demo' : 'esp32';

  const rows = [
    ['source', 'timestamp_utc', ...FIELDS],
    ...records.map((reading) => [
      source,
      new Date(reading.t).toISOString(),
      ...FIELDS.map((field) => reading[field]),
    ]),
  ];

  const csv = rows
    .map((row) => row.join(','))
    .join('\r\n');

  const link = document.createElement('a');
  const file = new Blob([csv], { type: 'text/csv' });

  link.href = URL.createObjectURL(file);
  link.download = `Binwise-${source}-${Date.now()}.csv`;
  link.click();

  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
}


// ==============================
// Chart rendering and interaction
// ==============================

function drawChart() {
  if ($('home').hidden) {
    return;
  }

  const canvas = $('plot');
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const pixelRatio = window.devicePixelRatio || 1;

  canvas.width = width * pixelRatio;
  canvas.height = height * pixelRatio;

  const context = canvas.getContext('2d');
  context.scale(pixelRatio, pixelRatio);
  context.font = '12px Arial';
  context.fillStyle = '#697890';

  const endTime = Date.now();
  const startTime =
    endTime - Number($('range').value) * 1000;

  const visibleRecords = records.filter(
    (reading) => reading.t >= startTime && reading.t <= endTime
  );

  const isFillChart = chartField === 'fill';

  const maxValue = isFillChart
    ? 100
    : Math.max(
        1,
        Math.ceil(
          Math.max(
            ...visibleRecords.map((reading) =>
              Math.abs(reading.kg || 0)
            )
          ) * 2
        ) / 2
      );

  const minValue = isFillChart
    ? 0
    : Math.min(
        0,
        Math.floor(
          Math.min(
            ...visibleRecords.map((reading) => reading.kg || 0)
          )
        )
      );

  const left = isFillChart ? 43 : 55;
  const right = width - 22;
  const baseline = height - 28;

  const xPosition = (timestamp) =>
    left +
    ((right - left) * (timestamp - startTime)) /
      (endTime - startTime);

  const yPosition = (value) =>
    baseline -
    ((baseline - 10) * (value - minValue)) /
      (maxValue - minValue);

  put(
    'samples',
    `${visibleRecords.length} readings · ${isFillChart ? '%' : 'kg'}`
  );

  for (let index = 0; index <= 4; index++) {
    const value = minValue + (index * (maxValue - minValue)) / 4;
    const y = yPosition(value);

    context.fillText(
      `${+value.toFixed(2)}${isFillChart ? '%' : ''}`,
      1,
      y + 4
    );

    context.strokeStyle = '#e5eaf2';
    context.beginPath();
    context.moveTo(left, y);
    context.lineTo(right, y);
    context.stroke();
  }

  context.textAlign = 'center';

  const tickCount = width < 430 ? 3 : 5;

  for (let index = 0; index <= tickCount; index++) {
    const timestamp =
      startTime + ((endTime - startTime) * index) / tickCount;

    context.fillText(
      formatTime(timestamp).slice(0, 5),
      xPosition(timestamp),
      height - 5
    );
  }

  chartPoints = [];

  let segment = [];

  const gradient = context.createLinearGradient(0, 0, 0, baseline);
  gradient.addColorStop(0, '#3f79ff52');
  gradient.addColorStop(1, '#3f79ff04');

  function drawSegment() {
    if (!segment.length) {
      return;
    }

    context.beginPath();

    for (const point of segment) {
      context.lineTo(point.x, point.y);
    }

    context.strokeStyle = '#2a62ed';
    context.lineWidth = 2.5;
    context.lineJoin = 'round';
    context.stroke();

    const lastPoint = segment.at(-1);

    context.lineTo(lastPoint.x, baseline);
    context.lineTo(segment[0].x, baseline);
    context.closePath();
    context.fillStyle = gradient;
    context.fill();

    context.beginPath();
    context.arc(lastPoint.x, lastPoint.y, 4, 0, Math.PI * 2);
    context.fillStyle = '#2459dd';
    context.fill();

    segment = [];
  }

  for (const reading of visibleRecords) {
    const gapTooLarge =
      segment.length &&
      reading.t - segment.at(-1).t > (demo ? 35000 : 16000);

    if (reading[chartField] == null || gapTooLarge) {
      drawSegment();
    }

    if (reading[chartField] != null) {
      const point = {
        x: xPosition(reading.t),
        y: yPosition(reading[chartField]),
        value: reading[chartField],
        t: reading.t,
      };

      chartPoints.push(point);
      segment.push(point);
    }
  }

  drawSegment();
  $('tip').hidden = true;

  if (!chartPoints.length) {
    context.fillStyle = '#61718a';
    context.fillText(
      'No readings in this range',
      width / 2,
      baseline / 2
    );
  }
}

function showChartTip(event) {
  if (!chartPoints.length) {
    return;
  }

  const nearestPoint = chartPoints.reduce((nearest, point) =>
    Math.abs(point.x - event.offsetX) <
    Math.abs(nearest.x - event.offsetX)
      ? point
      : nearest
  );

  put(
    'tip',
    `${formatTime(nearestPoint.t)} · ${nearestPoint.value}${
      chartField === 'fill' ? '%' : ' kg'
    }`
  );

  $('tip').hidden = false;

  const tipLeft = Math.max(
    0,
    Math.min(
      nearestPoint.x - 50,
      $('plot').clientWidth - $('tip').offsetWidth
    )
  );

  $('tip').style.left = `${tipLeft}px`;
}

function switchChartField(field) {
  chartField = field;

  $('byFill').classList.toggle('active', field === 'fill');
  $('byKg').classList.toggle('active', field === 'kg');

  drawChart();
}


// ==============================
// Event handlers
// ==============================

$('demo').onclick = () => {
  $('dialog').close();
  runDemo();
};

$('connect').onclick = () => {
  put('notice', errorMessage);
  $('dialog').showModal();
};

$('close').onclick = () => {
  $('dialog').close();
};

$('dialog').onclose = () => {
  $('pass').value = '';
};

$('host').value = readStorage('binwise-host');
$('login').onsubmit = connectToMqtt;
$('setLimit').onsubmit = applyThreshold;

$('filter').onchange = () => {
  page = 0;
  drawTable();
};

$('prev').onclick = () => {
  page--;
  drawTable();
};

$('next').onclick = () => {
  page++;
  drawTable();
};

for (const id of ['overview', 'history']) {
  $(id).onclick = () => {
    const showHistory = id === 'history';

    $('overview').classList.toggle('active', !showHistory);
    $('history').classList.toggle('active', showHistory);

    $('home').hidden = showHistory;
    $('log').hidden = !showHistory;

    put('heading', showHistory ? 'History' : 'Smart Dustbin');
    drawAll();
  };
}

$('export').onclick = exportCsv;

$('plot').onpointermove = showChartTip;
$('plot').onpointerleave = () => {
  $('tip').hidden = true;
};

$('byFill').onclick = () => switchChartField('fill');
$('byKg').onclick = () => switchChartField('kg');

$('range').onchange = drawChart;

window.addEventListener('resize', drawChart);


// ==============================
// Connection and confirmation checks
// ==============================

setInterval(() => {
  if (demo) {
    return;
  }

  if (last && Date.now() - last.t > 16000) {
    last = null;
    errorMessage =
      'ESP32 readings stopped. Check the device and Wi-Fi.';
    drawAll();
  }

  if (pendingThreshold && Date.now() > pendingThreshold.until) {
    pendingThreshold = null;
    put('response', 'No confirmation. Check the ESP32.');
    drawAll();
  }
}, 1000);


// ==============================
// Start dashboard
// ==============================

runDemo();

requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    document.body.classList.add('animate');
  });
});