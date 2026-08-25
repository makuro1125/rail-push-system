/ server.js - 支援雲端部署與 Mac 中文資料夾自動修復
const express = require('express');
const webpush = require('web-push');
const cron = require('node-cron');
const bodyParser = require('body-parser');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(bodyParser.json());

// 自動搜尋靜態檔案目錄 (同時相容 Mac 中文檔名 "民眾" 與英文 "public")
const possibleFolders = ['public', '民眾', '民众'];
let staticDir = path.join(__dirname, 'public');

for (const folder of possibleFolders) {
  const dirPath = path.join(__dirname, folder);
  if (fs.existsSync(dirPath)) {
    staticDir = dirPath;
    console.log(`📂 已找到靜態檔案目錄：${folder}`);
    app.use(express.static(dirPath));
    break;
  }
}
app.use(express.static(__dirname));

// 自動生成符合規範的 VAPID 推播金鑰
const vapidKeys = webpush.generateVAPIDKeys();
const publicVapidKey = vapidKeys.publicKey;
const privateVapidKey = vapidKeys.privateKey;

webpush.setVapidDetails(
  'mailto:admin@rail-monitor.tw',
  publicVapidKey,
  privateVapidKey
);

let subscriptions = [];

// 1. 接收前端訂閱請求 API
app.post('/subscribe', (req, res) => {
  const subscription = req.body;
  subscriptions.push(subscription);
  res.status(201).json({ status: 'success', message: '已成功訂閱離線事故告警！' });
});

// 2. VAPID 公鑰提供給前端
app.get('/vapid-public-key', (req, res) => {
  res.json({ publicKey: publicVapidKey });
});

// 3. 首頁萬用路由 (自動對應 index.html，防 404/Not Found)
app.get('/', (req, res) => {
  for (const folder of possibleFolders) {
    const indexPath = path.join(__dirname, folder, 'index.html');
    if (fs.existsSync(indexPath)) {
      return res.sendFile(indexPath);
    }
  }
  const rootIndex = path.join(__dirname, 'index.html');
  if (fs.existsSync(rootIndex)) {
    return res.sendFile(rootIndex);
  }
  res.status(404).send('index.html not found');
});

// 4. 定時任務：每小時自動執行 (Cron 語法: 0 * * * *)
cron.schedule('0 * * * *', async () => {
  console.log('⏰ [Cron] 開始每小時全台軌道事故數據輪詢...');

  const newIncident = await checkLatestRailIncidents();

  if (newIncident) {
    const payload = JSON.stringify({
      title: `🚨 全台軌道事故即時通報 (${newIncident.system})`,
      body: `${newIncident.time} - ${newIncident.eventTitle}\n來源：${newIncident.sourceDetail}`,
      icon: 'https://cdn-icons-png.flaticon.com/512/3448/3448609.png',
      url: '/'
    });

    subscriptions.forEach(sub => {
      webpush.sendNotification(sub, payload).catch(err => {
        console.error('推播發送失敗:', err);
      });
    });
  }
});

async function checkLatestRailIncidents() {
  return {
    system: "台灣鐵路",
    time: "08:44",
    eventTitle: "枋山＝枋野段遭土石流淹沒軌道 搶修中",
    sourceDetail:
